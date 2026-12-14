import { Building2, LogOut } from 'lucide-react';
import type { User } from 'firebase/auth';

interface PortalHeaderProps {
  user: User | null;
  onSignOut: () => void;
  signingOut?: boolean;
}

export function PortalHeader({ user, onSignOut, signingOut = false }: PortalHeaderProps) {
  return (
    <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-blue-700 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Building2 className="w-4 h-4" />
          </div>
          <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Haroon Market
          </span>
        </div>

        {user ? (
          <div className="flex items-center gap-3 shrink-0 min-w-0">
            <span className="hidden sm:inline text-xs font-medium text-slate-500 truncate max-w-[200px]">
              {user.email}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              disabled={signingOut}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white/90 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{signingOut ? 'Signing out...' : 'Sign Out'}</span>
            </button>
          </div>
        ) : (
          <span className="text-xs font-medium text-amber-700 whitespace-nowrap shrink-0">
            Landlord · Rahim Ahmad
          </span>
        )}
      </div>
    </header>
  );
}
