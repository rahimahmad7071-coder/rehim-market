import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  serverTimestamp,
} from 'firebase/firestore';
import {
  Banknote,
  Building,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  Loader2,
  Send,
  Smartphone,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  buildFirestoreErrorInfo,
  db,
  OperationType,
} from '../lib/firebase';
import {
  formatDateTime,
  formatINR,
  formatMonthYearLabel,
  getCurrentMonthYear,
  PAYMENT_MODES,
  type PaymentMode,
  type RentSubmission,
  type TenantPortalData,
} from '../types/portal';
import { downloadOfficialReceiptPdf } from '../utils/pdfReceipt';

interface RentPaymentSectionProps {
  user: User;
  portal: TenantPortalData;
  phone10: string;
  submissions: RentSubmission[];
  preselectedMonth: { monthYear: string; amount: number; triggerId: number } | null;
}

const MODE_ICONS: Record<PaymentMode, React.ReactNode> = {
  'UPI / Online': <Smartphone className="w-4 h-4 shrink-0" />,
  Cash: <Banknote className="w-4 h-4 shrink-0" />,
  'Bank Transfer': <Building className="w-4 h-4 shrink-0" />,
  Cheque: <Wallet className="w-4 h-4 shrink-0" />,
};

export function RentPaymentSection({
  user,
  portal,
  phone10,
  submissions,
  preselectedMonth,
}: RentPaymentSectionProps) {
  const currentMonthYear = useMemo(() => getCurrentMonthYear(), []);

  const unpaidOptions = useMemo(
    () =>
      portal.monthSummaries
        .filter((m) => m.remainingBalance > 0)
        .sort((a, b) => a.monthYear.localeCompare(b.monthYear)),
    [portal.monthSummaries]
  );

  // Determine default initial month & amount
  const initialDefaultMonth = useMemo(() => {
    const currentSummary = portal.monthSummaries.find(
      (m) => m.monthYear === currentMonthYear
    );
    if (currentSummary && currentSummary.remainingBalance > 0) {
      return {
        monthYear: currentMonthYear,
        amount: currentSummary.remainingBalance,
      };
    }
    if (unpaidOptions.length > 0) {
      return {
        monthYear: unpaidOptions[0].monthYear,
        amount: unpaidOptions[0].remainingBalance,
      };
    }
    return {
      monthYear: currentMonthYear,
      amount: portal.monthlyRent > 0 ? portal.monthlyRent : 0,
    };
  }, [currentMonthYear, portal.monthSummaries, portal.monthlyRent, unpaidOptions]);

  const [tenantName, setTenantName] = useState(portal.tenantName);
  const [monthYear, setMonthYear] = useState(initialDefaultMonth.monthYear);
  const [amountInput, setAmountInput] = useState(
    initialDefaultMonth.amount > 0 ? String(initialDefaultMonth.amount) : ''
  );
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI / Online');
  const [transactionRef, setTransactionRef] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [trackedSubmissionId, setTrackedSubmissionId] = useState<string | null>(null);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());

  // Sync tenantName if portal reloads and user hasn't modified it
  useEffect(() => {
    setTenantName((prev) => (prev.trim() === '' ? portal.tenantName : prev));
  }, [portal.tenantName]);

  // Apply 1-tap "Pay This Balance" prefill from left/top panel
  useEffect(() => {
    if (!preselectedMonth) return;
    setMonthYear(preselectedMonth.monthYear);
    setAmountInput(String(preselectedMonth.amount));
    setSubmitError(null);
  }, [preselectedMonth]);

  // Identify the active live submission to display in the Live Status Tracker
  const portalSubmissions = useMemo(
    () =>
      submissions
        .filter((s) => s.portalId === portal.portalId)
        .sort(
          (a, b) =>
            (b.createdAtMillis || b.updatedAtMillis || b.approvedAtMillis) -
            (a.createdAtMillis || a.updatedAtMillis || a.approvedAtMillis)
        ),
    [submissions, portal.portalId]
  );

  const trackedSubmission = useMemo(() => {
    if (trackedSubmissionId) {
      const exact = portalSubmissions.find((s) => s.id === trackedSubmissionId);
      if (exact) return exact;
    }
    const visible = portalSubmissions.find((s) => !dismissedIds.has(s.id));
    return visible || null;
  }, [portalSubmissions, trackedSubmissionId, dismissedIds]);

  const selectedMonthSummary = useMemo(
    () => portal.monthSummaries.find((m) => m.monthYear === monthYear),
    [portal.monthSummaries, monthYear]
  );

  const handleQuickMonthSelect = (targetMonthYear: string, suggestedAmount: number) => {
    setMonthYear(targetMonthYear);
    if (suggestedAmount > 0) {
      setAmountInput(String(suggestedAmount));
    }
    setSubmitError(null);
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const trimmedName = tenantName.trim();
    if (!trimmedName) {
      setSubmitError('Please enter your tenant name.');
      return;
    }

    if (!/^\d{4}-\d{2}$/.test(monthYear.trim())) {
      setSubmitError('Please select a valid rent month (YYYY-MM).');
      return;
    }

    const parsedAmount = Number(amountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setSubmitError('Please enter a valid payment amount greater than ₹0.');
      return;
    }

    setSubmitting(true);
    const submissionsPath = `markets/${portal.marketId}/rent_submissions`;
    try {
      const docRef = await addDoc(collection(db, 'markets', portal.marketId, 'rent_submissions'), {
        marketId: portal.marketId,
        portalId: portal.portalId,
        submitterUid: user.uid,
        tenantLocalId: portal.tenantLocalId,
        tenantName: trimmedName,
        shopNumber: portal.shopNumber,
        phoneLast4: portal.phoneLast4 || phone10.slice(-4),
        monthYear: monthYear.trim(),
        amountPaid: parsedAmount,
        paymentMode,
        transactionRef: transactionRef.trim(),
        notes: notes.trim(),
        status: 'PENDING',
        receiptNumber: '',
        reviewNote: '',
        approvedAtMillis: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setTrackedSubmissionId(docRef.id);
      setTransactionRef('');
      setNotes('');
    } catch (err) {
      const info = buildFirestoreErrorInfo(err, OperationType.CREATE, submissionsPath);
      console.error('Rent submission error:', JSON.stringify(info));
      setSubmitError(
        'Could not submit your rent payment. Please check your connection and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadSubmissionPdf = (sub: RentSubmission) => {
    downloadOfficialReceiptPdf({
      marketName: portal.marketName,
      landlordName: portal.landlordName,
      receiptNumber: sub.receiptNumber || `APPROVED-${sub.monthYear}`,
      shopNumber: sub.shopNumber || portal.shopNumber,
      tenantName: sub.tenantName || portal.tenantName,
      phoneLast4: sub.phoneLast4 || portal.phoneLast4,
      monthYear: sub.monthYear,
      amountPaid: sub.amountPaid,
      paymentMode: sub.paymentMode,
      transactionRef: sub.transactionRef,
      notes: sub.notes,
      approvedAtMillis: sub.approvedAtMillis || sub.updatedAtMillis || Date.now(),
    });
  };

  return (
    <div className="space-y-5">
      {/* LIVE STATUS TRACKER ("DONE" BADGE + PDF DOWNLOAD) */}
      {trackedSubmission && (
        <section
          aria-live="polite"
          className={`rounded-3xl backdrop-blur-md border p-5 sm:p-6 shadow-sm transition-colors ${
            trackedSubmission.status === 'APPROVED'
              ? 'bg-emerald-50/95 border-emerald-200'
              : trackedSubmission.status === 'REJECTED'
              ? 'bg-red-50/95 border-red-200'
              : 'bg-blue-50/90 border-blue-200'
          }`}
        >
          {trackedSubmission.status === 'PENDING' && (
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-blue-700 text-white flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900">
                      ⏳ Waiting for {portal.landlordName}&apos;s Approval
                    </h2>
                    <p className="mt-0.5 text-xs sm:text-sm text-slate-600">
                      Keep this page open — your official receipt will appear here as soon as it is approved.
                    </p>
                  </div>
                </div>
                <Loader2 className="w-5 h-5 text-blue-700 animate-spin shrink-0 mt-1" />
              </div>

              <div className="mt-4 pt-3.5 border-t border-blue-200/70 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block">Rent Month</span>
                  <span className="font-semibold text-slate-900">
                    {formatMonthYearLabel(trackedSubmission.monthYear)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Amount</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {formatINR(trackedSubmission.amountPaid)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Mode</span>
                  <span className="font-semibold text-slate-900">
                    {trackedSubmission.paymentMode}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">UTR / Ref</span>
                  <span className="font-mono text-slate-800 truncate block">
                    {trackedSubmission.transactionRef || '—'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {trackedSubmission.status === 'APPROVED' && (
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-emerald-800 uppercase tracking-wider">
                      ✅ DONE / APPROVED
                    </p>
                    <h2 className="text-lg sm:text-xl font-extrabold text-emerald-950 mt-0.5">
                      Payment Approved by {portal.landlordName}
                    </h2>
                    <p className="mt-1 text-xs sm:text-sm text-emerald-800">
                      Official Receipt Number:{' '}
                      <strong className="font-mono text-emerald-950">
                        {trackedSubmission.receiptNumber || 'Verified'}
                      </strong>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleDownloadSubmissionPdf(trackedSubmission)}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Official PDF Receipt</span>
                </button>
              </div>

              <div className="mt-4 pt-3.5 border-t border-emerald-200/80 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-emerald-700 block">Rent Month</span>
                  <span className="font-semibold text-emerald-950">
                    {formatMonthYearLabel(trackedSubmission.monthYear)}
                  </span>
                </div>
                <div>
                  <span className="text-emerald-700 block">Approved Amount</span>
                  <span className="font-mono font-bold text-emerald-950 tabular-nums">
                    {formatINR(trackedSubmission.amountPaid)}
                  </span>
                </div>
                <div>
                  <span className="text-emerald-700 block">Payment Mode</span>
                  <span className="font-semibold text-emerald-950">
                    {trackedSubmission.paymentMode}
                  </span>
                </div>
                <div>
                  <span className="text-emerald-700 block">Approved On</span>
                  <span className="font-medium text-emerald-950">
                    {formatDateTime(
                      trackedSubmission.approvedAtMillis || trackedSubmission.updatedAtMillis
                    )}
                  </span>
                </div>
              </div>
            </div>
          )}

          {trackedSubmission.status === 'REJECTED' && (
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-red-600 text-white flex items-center justify-center shrink-0">
                    <XCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-red-900">
                      Submission Needs Attention
                    </h2>
                    <p className="mt-0.5 text-sm text-red-800">
                      {trackedSubmission.reviewNote ||
                        'Your landlord requested a correction or could not verify this entry.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDismissedIds((prev) => new Set(prev).add(trackedSubmission.id));
                    if (trackedSubmissionId === trackedSubmission.id) {
                      setTrackedSubmissionId(null);
                    }
                  }}
                  className="text-xs font-semibold text-red-700 hover:underline whitespace-nowrap shrink-0"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* SIMPLE RENT PAYMENT FORM */}
      <section
        id="payment-form"
        className="rounded-3xl bg-white/85 backdrop-blur-md border border-white shadow-sm p-5 sm:p-7"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-amber-700">
              Direct Submission to {portal.landlordName}
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight mt-0.5">
              Submit Rent Payment
            </h2>
          </div>
          <span className="font-mono text-xs font-semibold text-blue-700 whitespace-nowrap pt-1">
            Shop {portal.shopNumber}
          </span>
        </div>

        <form onSubmit={handleSubmitPayment} className="mt-5 space-y-5">
          {/* 1. Tenant Name */}
          <div>
            <label htmlFor="pay-tenant-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Tenant Name
            </label>
            <input
              id="pay-tenant-name"
              type="text"
              value={tenantName}
              onChange={(e) => setTenantName(e.target.value)}
              placeholder="Confirm tenant name"
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              required
            />
          </div>

          {/* 2. Easy Month & Balance Selector */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="pay-month-year" className="block text-xs font-semibold text-slate-700">
                Select Rent Month & Balance
              </label>
              <span className="text-xs text-slate-500">
                {formatMonthYearLabel(monthYear)}
              </span>
            </div>

            {/* Quick-pick segmented options for Current Month + Unpaid Past Months */}
            <div className="flex flex-wrap gap-2 mb-2.5">
              <button
                type="button"
                onClick={() => {
                  const currentSum = portal.monthSummaries.find(
                    (m) => m.monthYear === currentMonthYear
                  );
                  const suggested =
                    currentSum && currentSum.remainingBalance > 0
                      ? currentSum.remainingBalance
                      : portal.monthlyRent;
                  handleQuickMonthSelect(currentMonthYear, suggested);
                }}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                  monthYear === currentMonthYear
                    ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Current Month ({formatMonthYearLabel(currentMonthYear)})
              </button>

              {unpaidOptions
                .filter((u) => u.monthYear !== currentMonthYear)
                .map((u) => (
                  <button
                    key={u.monthYear}
                    type="button"
                    onClick={() => handleQuickMonthSelect(u.monthYear, u.remainingBalance)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap tabular-nums ${
                      monthYear === u.monthYear
                        ? 'bg-red-600 text-white border-red-600 shadow-xs'
                        : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                    }`}
                  >
                    {formatMonthYearLabel(u.monthYear)} · Due {formatINR(u.remainingBalance)}
                  </button>
                ))}
            </div>

            <input
              id="pay-month-year"
              type="month"
              value={monthYear}
              onChange={(e) => {
                const nextMonth = e.target.value;
                setMonthYear(nextMonth);
                const match = portal.monthSummaries.find((m) => m.monthYear === nextMonth);
                if (match && match.remainingBalance > 0) {
                  setAmountInput(String(match.remainingBalance));
                } else if (portal.monthlyRent > 0) {
                  setAmountInput(String(portal.monthlyRent));
                }
              }}
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              required
            />
          </div>

          {/* 3. Amount Paid (₹) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="pay-amount" className="block text-xs font-semibold text-slate-700">
                Amount Paid (₹)
              </label>
              <div className="flex items-center gap-2">
                {selectedMonthSummary && selectedMonthSummary.remainingBalance > 0 && (
                  <button
                    type="button"
                    onClick={() => setAmountInput(String(selectedMonthSummary.remainingBalance))}
                    className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
                  >
                    Fill Due ({formatINR(selectedMonthSummary.remainingBalance)})
                  </button>
                )}
                {portal.monthlyRent > 0 &&
                  (!selectedMonthSummary ||
                    selectedMonthSummary.remainingBalance !== portal.monthlyRent) && (
                    <button
                      type="button"
                      onClick={() => setAmountInput(String(portal.monthlyRent))}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap"
                    >
                      Full Rent ({formatINR(portal.monthlyRent)})
                    </button>
                  )}
              </div>
            </div>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono font-bold text-slate-500 text-base">
                ₹
              </span>
              <input
                id="pay-amount"
                type="number"
                inputMode="decimal"
                min="1"
                step="any"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0"
                className="w-full min-h-[48px] pl-8 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-lg font-mono font-bold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                required
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Supports full monthly rent or partial balance payment.
            </p>
          </div>

          {/* 4. Payment Mode */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              Payment Mode
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              {PAYMENT_MODES.map((mode) => {
                const active = paymentMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPaymentMode(mode)}
                    className={`min-h-[46px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                      active
                        ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {MODE_ICONS[mode]}
                    <span className="truncate">{mode}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Optional UTR / Transaction Reference & Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pay-utr" className="block text-xs font-semibold text-slate-700 mb-1.5">
                UTR / Transaction Ref <span className="font-normal text-slate-400">(Optional)</span>
              </label>
              <input
                id="pay-utr"
                type="text"
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                placeholder="e.g. 432198765432"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="pay-note" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Note <span className="font-normal text-slate-400">(Optional)</span>
              </label>
              <input
                id="pay-note"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Paid via UPI"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          {submitError && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">
              {submitError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[50px] px-6 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.99] text-white text-sm sm:text-base font-bold flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Submitting Payment...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>Submit Payment for Approval</span>
              </>
            )}
          </button>
        </form>
      </section>

      {/* RECENT SUBMISSIONS TRACKER LIST (if multiple submissions exist) */}
      {portalSubmissions.length > 1 && (
        <section className="rounded-3xl bg-white/80 backdrop-blur-md border border-white shadow-sm p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-blue-700 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900">
              Recent Portal Submissions
            </h3>
          </div>
          <div className="mt-3 divide-y divide-slate-200/70">
            {portalSubmissions.slice(0, 5).map((sub) => (
              <div
                key={sub.id}
                className="py-3 first:pt-1 last:pb-1 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900">
                    {formatMonthYearLabel(sub.monthYear)}
                  </span>
                  <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {formatINR(sub.amountPaid)}
                  </span>
                  <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                  <span className="text-slate-600">{sub.paymentMode}</span>
                </div>

                {sub.status === 'APPROVED' ? (
                  <button
                    type="button"
                    onClick={() => handleDownloadSubmissionPdf(sub)}
                    className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>DONE · PDF</span>
                  </button>
                ) : sub.status === 'REJECTED' ? (
                  <span className="font-semibold text-red-700">Declined</span>
                ) : (
                  <span className="font-semibold text-blue-700">⏳ Pending</span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
