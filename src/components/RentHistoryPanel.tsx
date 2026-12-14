import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  ReceiptIndianRupee,
  Store,
} from 'lucide-react';
import {
  formatDateOnly,
  formatDateTime,
  formatINR,
  formatMonthYearLabel,
  formatOrdinalDay,
  type ApprovedReceipt,
  type MonthSummary,
  type TenantPortalData,
} from '../types/portal';
import { downloadOfficialReceiptPdf } from '../utils/pdfReceipt';

interface RentHistoryPanelProps {
  portal: TenantPortalData;
  onSelectBalanceToPay: (monthYear: string, amount: number) => void;
}

export function RentHistoryPanel({
  portal,
  onSelectBalanceToPay,
}: RentHistoryPanelProps) {
  const unpaidMonths: MonthSummary[] = portal.monthSummaries
    .filter((m) => m.remainingBalance > 0)
    .sort((a, b) => a.monthYear.localeCompare(b.monthYear));

  // Build timeline combining approved receipts + paid month summaries without an explicit receipt entry
  const receiptMonths = new Set(
    portal.receipts.map((r) => `${r.monthYear}:${r.receiptNumber || ''}`)
  );

  const paidMonthFallbacks = portal.monthSummaries.filter((m) => {
    if (m.paidAmount <= 0) return false;
    const hasMatchingReceipt = portal.receipts.some(
      (r) => r.monthYear === m.monthYear && Math.abs(r.amountPaid - m.paidAmount) < 1
    );
    if (hasMatchingReceipt) return false;
    return !receiptMonths.has(`${m.monthYear}:${m.receiptNumber || ''}`);
  });

  const handleDownloadReceipt = (receipt: ApprovedReceipt) => {
    downloadOfficialReceiptPdf({
      marketName: portal.marketName,
      landlordName: portal.landlordName,
      receiptNumber: receipt.receiptNumber,
      shopNumber: receipt.shopNumber || portal.shopNumber,
      tenantName: receipt.tenantName || portal.tenantName,
      phoneLast4: receipt.phoneLast4 || portal.phoneLast4,
      monthYear: receipt.monthYear,
      amountPaid: receipt.amountPaid,
      paymentMode: receipt.paymentMode,
      transactionRef: receipt.transactionRef,
      notes: receipt.notes,
      approvedAtMillis: receipt.approvedAtMillis,
    });
  };

  const hasPendingBalance = portal.totalPendingAllTime > 0;

  return (
    <aside aria-label="Read-Only Rent Status and History" className="space-y-5">
      {/* 1. Shop Badge & Tenant Header */}
      <section className="rounded-3xl bg-white/80 backdrop-blur-md border border-white shadow-sm p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-blue-700 text-white text-xs font-bold tracking-wide shadow-xs">
              <Store className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono">
                {portal.shopNumber ? `Shop ${portal.shopNumber}` : 'Shop Portal'}
              </span>
            </div>
            <h1 className="mt-3 text-xl sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
              {portal.tenantName}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-slate-600">
              <span className="font-mono tabular-nums text-slate-700">
                {portal.phoneLast4 ? `••••${portal.phoneLast4}` : 'Verified Mobile'}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                Monthly Rent:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {formatINR(portal.monthlyRent)}
                </strong>
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                Due {formatOrdinalDay(portal.dueDay)} monthly
              </span>
            </div>
          </div>

          <div
            title="Verified landlord records are read-only"
            className="hidden sm:flex items-center gap-1 text-[11px] font-semibold text-slate-500 shrink-0 pt-1"
          >
            <Lock className="w-3.5 h-3.5 text-amber-600" />
            <span>Read-Only</span>
          </div>
        </div>

        <div className="mt-4 pt-3.5 border-t border-slate-200/70 flex items-center justify-between text-xs text-slate-500">
          <span>
            {portal.marketName} · Landlord:{' '}
            <strong className="font-semibold text-amber-700">{portal.landlordName}</strong>
          </span>
          <span className="sm:hidden inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <Lock className="w-3 h-3 text-amber-600" />
            Read-Only
          </span>
        </div>
      </section>

      {/* 2. Summary Cards: Total Paid (Green) & Previous Pending / Remaining Rent (Red) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-emerald-50/90 backdrop-blur-md border border-emerald-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-800">
              Total Paid
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="mt-2 text-2xl sm:text-[26px] font-extrabold text-emerald-900 font-mono tabular-nums tracking-tight">
            {formatINR(portal.totalPaidAllTime)}
          </p>
          <p className="mt-1 text-xs text-emerald-700">
            Verified payments to date
          </p>
        </div>

        <div
          className={`rounded-2xl backdrop-blur-md border p-5 shadow-xs ${
            hasPendingBalance
              ? 'bg-red-50/90 border-red-200/80'
              : 'bg-white/80 border-slate-200/80'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-semibold ${
                hasPendingBalance ? 'text-red-800' : 'text-slate-600'
              }`}
            >
              Previous Pending / Remaining Rent
            </span>
            <AlertCircle
              className={`w-4 h-4 shrink-0 ${
                hasPendingBalance ? 'text-red-600' : 'text-emerald-600'
              }`}
            />
          </div>
          <p
            className={`mt-2 text-2xl sm:text-[26px] font-extrabold font-mono tabular-nums tracking-tight ${
              hasPendingBalance ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {formatINR(portal.totalPendingAllTime)}
          </p>
          <p
            className={`mt-1 text-xs ${
              hasPendingBalance ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {hasPendingBalance
              ? `${unpaidMonths.length} ${unpaidMonths.length === 1 ? 'month' : 'months'} with balance due`
              : 'No pending rent dues'}
          </p>
        </div>
      </section>

      {/* 3. Unpaid / Pending Months Highlight List */}
      <section className="rounded-3xl bg-white/80 backdrop-blur-md border border-white shadow-sm p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-red-600 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">
              Unpaid / Pending Months
            </h2>
          </div>
          {unpaidMonths.length > 0 && (
            <span className="text-xs font-semibold text-red-700 font-mono tabular-nums">
              {unpaidMonths.length} due
            </span>
          )}
        </div>

        {unpaidMonths.length === 0 ? (
          <div className="mt-4 rounded-2xl bg-emerald-50/70 border border-emerald-100 p-4 flex items-center gap-3 text-sm text-emerald-800">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>All recorded rent months are fully paid.</span>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-200/70">
            {unpaidMonths.map((item) => {
              const isPartial = item.paidAmount > 0;
              return (
                <div
                  key={item.monthYear}
                  className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {formatMonthYearLabel(item.monthYear)}
                      </span>
                      <span className="text-xs font-medium text-red-700">
                        · {isPartial ? 'Partial Paid' : 'Unpaid'}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 tabular-nums">
                      <span>
                        Balance:{' '}
                        <strong className="font-mono text-red-700">
                          {formatINR(item.remainingBalance)}
                        </strong>
                      </span>
                      {item.rentAmount > 0 && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span>
                            Rent {formatINR(item.rentAmount)}
                          </span>
                        </>
                      )}
                      {isPartial && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-emerald-700">
                            Paid {formatINR(item.paidAmount)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectBalanceToPay(item.monthYear, item.remainingBalance)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 shadow-xs"
                  >
                    <span>Pay This Balance</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Previous Payment History Read-Only Timeline */}
      <section className="rounded-3xl bg-white/80 backdrop-blur-md border border-white shadow-sm p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ReceiptIndianRupee className="w-4 h-4 text-blue-700 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">
              Previous Payment History
            </h2>
          </div>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {portal.receipts.length + paidMonthFallbacks.length} records
          </span>
        </div>

        {portal.receipts.length === 0 && paidMonthFallbacks.length === 0 ? (
          <div className="mt-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 p-5 text-center">
            <FileText className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="mt-2 text-sm font-medium text-slate-700">
              No past approved receipts yet
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Once Rahim Ahmad approves your payment, your official receipt appears here.
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-200/70">
            {portal.receipts.map((receipt) => (
              <div
                key={`${receipt.id}-${receipt.receiptNumber}`}
                className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-sm font-bold text-slate-900">
                      {formatMonthYearLabel(receipt.monthYear)}
                    </span>
                    <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                      {formatINR(receipt.amountPaid)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                    <span>{formatDateTime(receipt.approvedAtMillis)}</span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>{receipt.paymentMode}</span>
                    {receipt.receiptNumber && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-mono text-slate-800 font-medium">
                          #{receipt.receiptNumber}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleDownloadReceipt(receipt)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF Receipt</span>
                </button>
              </div>
            ))}

            {paidMonthFallbacks.map((summary) => (
              <div
                key={`summary-${summary.monthYear}`}
                className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-sm font-bold text-slate-900">
                      {formatMonthYearLabel(summary.monthYear)}
                    </span>
                    <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                      {formatINR(summary.paidAmount)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                    <span>
                      {summary.lastPaidAtMillis
                        ? formatDateOnly(summary.lastPaidAtMillis)
                        : 'Recorded in ledger'}
                    </span>
                    {summary.paymentMode && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span>{summary.paymentMode}</span>
                      </>
                    )}
                    {summary.receiptNumber && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-mono text-slate-800">
                          #{summary.receiptNumber}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                  {summary.status === 'PARTIAL' ? 'Partial Paid' : 'Paid'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </aside>
  );
}
