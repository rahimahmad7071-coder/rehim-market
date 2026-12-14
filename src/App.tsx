import { useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { ShieldAlert } from 'lucide-react';
import {
  auth,
  buildFirestoreErrorInfo,
  db,
  googleProvider,
  OperationType,
} from './lib/firebase';
import {
  parsePortalParamsFromSearch,
  type PortalLinkParams,
} from './lib/portalCrypto';
import {
  normalizePortalData,
  normalizeSubmission,
  type RentSubmission,
  type TenantPortalData,
} from './types/portal';
import { PortalHeader } from './components/PortalHeader';
import { PortalAccessGate } from './components/PortalAccessGate';
import { RentHistoryPanel } from './components/RentHistoryPanel';
import { RentPaymentSection } from './components/RentPaymentSection';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const [linkParams, setLinkParams] = useState<PortalLinkParams>(() =>
    parsePortalParamsFromSearch(window.location.search)
  );

  const [verifiedPortal, setVerifiedPortal] = useState<TenantPortalData | null>(null);
  const [verifiedPhone10, setVerifiedPhone10] = useState<string>('');
  const [submissions, setSubmissions] = useState<RentSubmission[]>([]);
  const [listenerError, setListenerError] = useState<string | null>(null);

  const [preselectedMonth, setPreselectedMonth] = useState<{
    monthYear: string;
    amount: number;
    triggerId: number;
  } | null>(null);

  // Auth Readiness Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
      if (!nextUser) {
        setVerifiedPortal(null);
        setVerifiedPhone10('');
        setSubmissions([]);
        setListenerError(null);
      }
    });
    return unsubscribe;
  }, []);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-blocked') {
        setAuthError(
          'Pop-up was blocked by Chrome. Please allow pop-ups for this site and tap Sign in with Google again.'
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthError('Sign-in was cancelled. Please tap Sign in with Google to continue.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'This domain is not yet authorized in Firebase Authentication settings. Please contact Rahim Ahmad.'
        );
      } else {
        setAuthError('Unable to sign in with Google right now. Please try again.');
      }
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut(auth);
      setVerifiedPortal(null);
      setVerifiedPhone10('');
      setSubmissions([]);
      setListenerError(null);
    } finally {
      setSigningOut(false);
    }
  };

  const handleUpdateLinkParams = (next: PortalLinkParams) => {
    setLinkParams(next);
    if (next.marketId && next.secretCode) {
      const url = new URL(window.location.href);
      url.searchParams.set('market', next.marketId);
      url.searchParams.set('code', next.secretCode);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const portalId = verifiedPortal?.portalId || '';
  const marketId = verifiedPortal?.marketId || '';
  const uid = user?.uid || '';

  // Real-time listener on single verified tenant_portals/{portalId} document
  useEffect(() => {
    if (authLoading || !uid || !marketId || !portalId) return;

    const portalPath = `markets/${marketId}/tenant_portals/${portalId}`;
    const portalRef = doc(db, 'markets', marketId, 'tenant_portals', portalId);

    const unsubscribe = onSnapshot(
      portalRef,
      (snap) => {
        if (!snap.exists()) {
          setListenerError('This tenant portal is no longer available.');
          setVerifiedPortal(null);
          return;
        }
        const normalized = normalizePortalData(
          portalId,
          marketId,
          snap.data() as Record<string, unknown>
        );
        if (!normalized.portalEnabled || (normalized.boundUid && normalized.boundUid !== uid)) {
          setListenerError('Access Denied — Registered Haroon Market phone number required');
          setVerifiedPortal(null);
          return;
        }
        setListenerError(null);
        setVerifiedPortal(normalized);
      },
      (error) => {
        const info = buildFirestoreErrorInfo(error, OperationType.GET, portalPath);
        console.error('Portal snapshot error:', JSON.stringify(info));
        setListenerError('Live updates paused due to a permission or network issue.');
      }
    );

    return unsubscribe;
  }, [authLoading, uid, marketId, portalId]);

  // Real-time listener on rent_submissions where submitterUid == user.uid
  useEffect(() => {
    if (authLoading || !uid || !marketId || !portalId) return;

    const submissionsPath = `markets/${marketId}/rent_submissions`;
    const submissionsQuery = query(
      collection(db, 'markets', marketId, 'rent_submissions'),
      where('submitterUid', '==', uid),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      submissionsQuery,
      (snapshot) => {
        const items = snapshot.docs.map((d) =>
          normalizeSubmission(d.id, d.data() as Record<string, unknown>)
        );
        setSubmissions(items);
      },
      (error) => {
        const info = buildFirestoreErrorInfo(error, OperationType.LIST, submissionsPath);
        console.error('Submissions snapshot error:', JSON.stringify(info));
      }
    );

    return unsubscribe;
  }, [authLoading, uid, marketId, portalId]);

  const handleSelectBalanceToPay = (monthYear: string, amount: number) => {
    setPreselectedMonth({
      monthYear,
      amount,
      triggerId: Date.now(),
    });
    const formEl = document.getElementById('payment-form');
    if (formEl) {
      formEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <PortalHeader user={user} onSignOut={handleSignOut} signingOut={signingOut} />

      <main className="flex-1">
        {!user || !verifiedPortal ? (
          <>
            {listenerError && (
              <div className="max-w-lg mx-auto px-4 pt-4">
                <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-800 flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{listenerError}</span>
                </div>
              </div>
            )}
            <PortalAccessGate
              user={user}
              authLoading={authLoading}
              onGoogleSignIn={handleGoogleSignIn}
              onSignOut={handleSignOut}
              authError={authError}
              linkParams={linkParams}
              onUpdateLinkParams={handleUpdateLinkParams}
              onPortalVerified={(portal, phone10) => {
                setListenerError(null);
                setVerifiedPhone10(phone10);
                setVerifiedPortal(portal);
              }}
            />
          </>
        ) : (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
            {listenerError && (
              <div className="mb-5 rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs sm:text-sm text-amber-900 flex items-center gap-2.5">
                <ShieldAlert className="w-4 h-4 shrink-0 text-amber-700" />
                <span>{listenerError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* LEFT / TOP SIDE — Read-Only Rent Status & History Panel */}
              <div className="lg:col-span-5">
                <RentHistoryPanel
                  portal={verifiedPortal}
                  onSelectBalanceToPay={handleSelectBalanceToPay}
                />
              </div>

              {/* RIGHT / MAIN SECTION — Live Status Tracker & Simple Rent Payment Form */}
              <div className="lg:col-span-7">
                <RentPaymentSection
                  user={user}
                  portal={verifiedPortal}
                  phone10={verifiedPhone10}
                  submissions={submissions}
                  preselectedMonth={preselectedMonth}
                />
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="py-5 px-4 text-center text-xs text-slate-500">
        Haroon Market · Private Tenant Rent Portal · Landlord: Rahim Ahmad
      </footer>
    </div>
  );
}
