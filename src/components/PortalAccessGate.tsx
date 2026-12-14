import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Building2,
  KeyRound,
  Link2,
  Loader2,
  Phone,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  computePortalId,
  normalizePhone10,
  parsePortalLinkInput,
  type PortalLinkParams,
} from '../lib/portalCrypto';
import {
  doc,
  getDoc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  buildFirestoreErrorInfo,
  db,
  OperationType,
} from '../lib/firebase';
import { normalizePortalData, type TenantPortalData } from '../types/portal';

interface PortalAccessGateProps {
  user: User | null;
  authLoading: boolean;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  authError: string | null;
  linkParams: PortalLinkParams;
  onUpdateLinkParams: (next: PortalLinkParams) => void;
  onPortalVerified: (portal: TenantPortalData, phone10: string) => void;
}

export function PortalAccessGate({
  user,
  authLoading,
  onGoogleSignIn,
  onSignOut,
  authError,
  linkParams,
  onUpdateLinkParams,
  onPortalVerified,
}: PortalAccessGateProps) {
  const [signingIn, setSigningIn] = useState(false);

  // Manual link paste fallback state
  const [pastedLink, setPastedLink] = useState('');
  const [manualMarketId, setManualMarketId] = useState(linkParams.marketId);
  const [manualCode, setManualCode] = useState(linkParams.secretCode);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [editingLink, setEditingLink] = useState(false);

  // Phone verification state
  const [phoneInput, setPhoneInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [accessDetail, setAccessDetail] = useState<string | null>(null);

  const hasValidLink = Boolean(linkParams.marketId && linkParams.secretCode) && !editingLink;

  const handleSignInClick = async () => {
    setSigningIn(true);
    try {
      await onGoogleSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  const handleLinkPasteChange = (value: string) => {
    setPastedLink(value);
    setLinkError(null);
    const parsed = parsePortalLinkInput(value);
    if (parsed) {
      setManualMarketId(parsed.marketId);
      setManualCode(parsed.secretCode);
    }
  };

  const handleSaveManualLink = (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError(null);

    if (pastedLink.trim()) {
      const parsed = parsePortalLinkInput(pastedLink);
      if (parsed) {
        onUpdateLinkParams(parsed);
        setEditingLink(false);
        setAccessError(null);
        setAccessDetail(null);
        return;
      }
    }

    const m = manualMarketId.trim();
    const c = manualCode.trim();
    if (!m || !c) {
      setLinkError('Please paste the full Haroon Market portal link or enter both Market ID and Secret Code.');
      return;
    }

    onUpdateLinkParams({ marketId: m, secretCode: c });
    setEditingLink(false);
    setAccessError(null);
    setAccessDetail(null);
  };

  const handleVerifyPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setAccessError(null);
    setAccessDetail(null);

    const phone10 = normalizePhone10(phoneInput);
    if (!phone10) {
      setAccessError('Please enter your valid 10-digit registered mobile number.');
      return;
    }

    setVerifying(true);
    try {
      const portalId = await computePortalId(
        linkParams.marketId,
        linkParams.secretCode,
        phone10
      );
      const portalPath = `markets/${linkParams.marketId}/tenant_portals/${portalId}`;
      const portalRef = doc(
        db,
        'markets',
        linkParams.marketId,
        'tenant_portals',
        portalId
      );

      let snap;
      try {
        snap = await getDoc(portalRef);
      } catch (err) {
        const info = buildFirestoreErrorInfo(err, OperationType.GET, portalPath);
        console.error('Portal verification read failed:', JSON.stringify(info));
        setAccessError('Access Denied — Registered Haroon Market phone number required');
        setAccessDetail('Please check your registered 10-digit mobile number and portal link, then try again.');
        return;
      }

      if (!snap.exists()) {
        setAccessError('Access Denied — Registered Haroon Market phone number required');
        setAccessDetail('No active tenant record matched that 10-digit mobile number for this portal link.');
        return;
      }

      const rawData = snap.data() as Record<string, unknown>;
      const portalData = normalizePortalData(portalId, linkParams.marketId, rawData);

      if (!portalData.portalEnabled) {
        setAccessError('Access Denied — Registered Haroon Market phone number required');
        setAccessDetail('This tenant portal access is currently disabled by the landlord.');
        return;
      }

      if (portalData.boundUid && portalData.boundUid !== user.uid) {
        setAccessError('Access Denied — Registered Haroon Market phone number required');
        setAccessDetail(
          'This shop portal is already linked to a different Google account. Please sign in with your previously linked Google account or contact Rahim Ahmad.'
        );
        return;
      }

      // Claim boundUid if currently null / absent
      if (!portalData.boundUid) {
        try {
          await updateDoc(portalRef, {
            boundUid: user.uid,
            boundEmail: user.email || '',
            updatedAt: serverTimestamp(),
          });
          portalData.boundUid = user.uid;
          portalData.boundEmail = user.email || '';
        } catch (err) {
          const info = buildFirestoreErrorInfo(err, OperationType.UPDATE, portalPath);
          console.error('Portal claim update failed:', JSON.stringify(info));
          setAccessError('Access Denied — Registered Haroon Market phone number required');
          setAccessDetail('Unable to bind this Google account to the tenant portal. Please contact Rahim Ahmad.');
          return;
        }
      }

      onPortalVerified(portalData, phone10);
    } finally {
      setVerifying(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl bg-white/80 backdrop-blur-md border border-white/80 shadow-sm p-8 text-center">
          <Loader2 className="w-8 h-8 text-blue-700 animate-spin mx-auto" />
          <p className="mt-3 text-sm font-medium text-slate-600">
            Checking Google Sign-In session...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-lg w-full rounded-3xl bg-white/85 backdrop-blur-md border border-white shadow-sm p-6 sm:p-8">
        {/* Emblem + Title */}
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-blue-700 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-amber-700">
              Private Tenant Rent Portal · Landlord: Rahim Ahmad
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
              Haroon Market
            </h1>
          </div>
        </div>

        {/* Step 1: Google Sign-In Required */}
        {!user && (
          <div className="mt-6 pt-6 border-t border-slate-200/80">
            <h2 className="text-base font-bold text-slate-900">
              Sign in with Google to continue
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              To protect your rent ledger and official receipts, please verify your identity with Google Sign-In first, then enter your registered 10-digit mobile number.
            </p>

            {authError && (
              <div className="mt-4 rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleSignInClick}
              disabled={signingIn}
              className="mt-5 w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm flex items-center justify-center gap-3 shadow-sm transition-colors disabled:opacity-60"
            >
              {signingIn ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Opening Google Sign-In...</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#FFFFFF"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                  <span>Sign in with Google</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Step 2A: Signed in, need link parameters (manual fallback) */}
        {user && !hasValidLink && (
          <form onSubmit={handleSaveManualLink} className="mt-6 pt-6 border-t border-slate-200/80 space-y-4">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
              <span className="truncate">
                Signed in as <strong className="text-slate-900">{user.email}</strong>
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="text-blue-700 font-semibold hover:underline whitespace-nowrap shrink-0"
              >
                Switch account
              </button>
            </div>

            <div>
              <h2 className="text-base font-bold text-slate-900">
                Open your Haroon Market Portal Link
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Paste the private portal link shared by Rahim Ahmad, or enter your Market ID and Access Code below.
              </p>
            </div>

            <div>
              <label htmlFor="portal-link-paste" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Paste Shared Portal URL
              </label>
              <div className="relative">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="portal-link-paste"
                  type="text"
                  value={pastedLink}
                  onChange={(e) => handleLinkPasteChange(e.target.value)}
                  placeholder="https://...?market=...&code=..."
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="manual-market" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Market ID
                </label>
                <input
                  id="manual-market"
                  type="text"
                  value={manualMarketId}
                  onChange={(e) => {
                    setManualMarketId(e.target.value);
                    setLinkError(null);
                  }}
                  placeholder="Market ID"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="manual-code" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Secret Code
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="manual-code"
                    type="text"
                    value={manualCode}
                    onChange={(e) => {
                      setManualCode(e.target.value);
                      setLinkError(null);
                    }}
                    placeholder="Secret code"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </div>
            </div>

            {linkError && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                {linkError}
              </div>
            )}

            <div className="flex items-center gap-3 pt-1">
              <button
                type="submit"
                className="flex-1 min-h-[46px] px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors"
              >
                Continue to Verification
              </button>
              {linkParams.marketId && linkParams.secretCode && (
                <button
                  type="button"
                  onClick={() => setEditingLink(false)}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        )}

        {/* Step 2B: Signed in + Link params ready -> Ask ONLY for registered 10-digit mobile number */}
        {user && hasValidLink && (
          <form onSubmit={handleVerifyPhone} className="mt-6 pt-6 border-t border-slate-200/80 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="truncate max-w-[240px]">{user.email}</span>
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setManualMarketId(linkParams.marketId);
                    setManualCode(linkParams.secretCode);
                    setEditingLink(true);
                  }}
                  className="text-slate-600 font-medium hover:text-slate-900 hover:underline whitespace-nowrap"
                >
                  Change link
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-blue-700 font-semibold hover:underline whitespace-nowrap"
                >
                  Switch account
                </button>
              </div>
            </div>

            <div>
              <h2 className="text-base font-bold text-slate-900">
                Verify Your Registered Mobile Number
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Enter your 10-digit mobile number registered with Haroon Market to unlock your shop&apos;s rent portal.
              </p>
            </div>

            <div>
              <label htmlFor="tenant-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Registered 10-Digit Mobile Number
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="tenant-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value);
                    if (accessError) {
                      setAccessError(null);
                      setAccessDetail(null);
                    }
                  }}
                  placeholder="e.g. 9876543210"
                  className="w-full min-h-[48px] pl-10 pr-4 py-3 rounded-xl border border-slate-200 bg-white text-base font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  required
                />
              </div>
            </div>

            {accessError && (
              <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-sm text-red-800 space-y-1">
                <div className="flex items-start gap-2.5 font-bold text-red-700">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{accessError}</span>
                </div>
                {accessDetail && (
                  <p className="text-xs text-red-700/90 pl-6 leading-relaxed">
                    {accessDetail}
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={verifying}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-60"
            >
              {verifying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying Tenant Record...</span>
                </>
              ) : (
                <span>Unlock My Rent Portal</span>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
