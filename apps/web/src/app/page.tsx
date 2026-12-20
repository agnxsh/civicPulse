'use client';

import { useEffect, useState } from 'react';
import type { AuthSession, GrievanceRecord } from '@civicpulse/shared';
import { Camera, History, LogOut, ShieldAlert, Terminal, UserCheck } from 'lucide-react';
import { AuthModal } from '@/components/AuthModal';
import { GrievanceWorkflow } from '@/components/GrievanceWorkflow';
import { InstallAppBanner } from '@/components/InstallAppBanner';
import { ReportHistory } from '@/components/ReportHistory';
import { apiClient, getStoredSession, saveStoredSession } from '@/lib/api';

export default function HomePage() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'report' | 'history'>('report');
  const [history, setHistory] = useState<GrievanceRecord[]>([]);

  useEffect(() => {
    const stored = getStoredSession();
    if (stored) {
      setSession(stored);
      apiClient
        .listMyGrievances()
        .then((res) => setHistory(res.items))
        .catch(() => {});
    }
  }, []);

  const handleAuthenticated = (nextSession: AuthSession) => {
    setSession(nextSession);
    apiClient
      .listMyGrievances()
      .then((res) => setHistory(res.items))
      .catch(() => {});
  };

  const handleSignOut = () => {
    saveStoredSession(null);
    setSession(null);
    setHistory([]);
  };

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <header className="sticky top-0 z-30 border-b-2 border-amber-500/70 bg-[#07070a]/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-3.5 py-3 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center border-2 border-red-500 bg-amber-500/10 text-amber-400 sm:h-10 sm:w-10">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="whitespace-nowrap text-xs font-extrabold uppercase tracking-[0.08em] text-white sm:text-sm sm:tracking-[0.16em]">
                  CIVICPULSE<span className="hidden sm:inline"> // KOL</span>
                </h1>
                <span className="shrink-0 border border-red-500 bg-red-600/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-red-400">
                  LIVE
                </span>
              </div>
              <p className="mt-0.5 whitespace-nowrap text-[9px] uppercase tracking-[0.06em] text-amber-400/90 sm:text-[10px] sm:tracking-[0.14em]">
                KOLKATA KMC // 144 WARDS
              </p>
            </div>
          </div>

          {session ? (
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 border border-amber-500/70 bg-black px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white hover:bg-amber-500 hover:text-black sm:px-3 sm:text-[11px]"
              >
                <UserCheck className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="max-w-[76px] truncate sm:max-w-[130px]">{session.user.displayName}</span>
                <span className="hidden border border-white/30 px-1 text-[9px] text-amber-300 sm:inline">
                  {session.user.provider}
                </span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex min-h-[38px] min-w-[38px] items-center justify-center border border-red-500/60 bg-red-950/30 p-1.5 text-red-400 hover:bg-red-600 hover:text-white"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="min-h-[38px] shrink-0 whitespace-nowrap border-2 border-amber-400 bg-amber-500 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-black transition hover:border-white hover:bg-white sm:px-3.5 sm:tracking-widest"
            >
              AUTH<span className="hidden sm:inline"> // GUEST</span>
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-5 sm:px-6 sm:py-7">
        <InstallAppBanner />

        <div className="mb-5 grid grid-cols-2 gap-1 border border-amber-500/60 bg-black p-1">
          <button
            type="button"
            onClick={() => setActiveTab('report')}
            className={`flex min-h-[44px] items-center justify-center gap-2 py-2.5 text-[11px] font-bold uppercase tracking-wider transition sm:text-xs sm:tracking-widest ${
              activeTab === 'report'
                ? 'bg-amber-500 text-black'
                : 'text-zinc-300 hover:bg-zinc-900 hover:text-amber-400'
            }`}
          >
            <Camera className="h-4 w-4" />
            [01] SNAP
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex min-h-[44px] items-center justify-center gap-2 py-2.5 text-[11px] font-bold uppercase tracking-wider transition sm:text-xs sm:tracking-widest ${
              activeTab === 'history'
                ? 'bg-red-600 text-white'
                : 'text-zinc-300 hover:bg-zinc-900 hover:text-red-400'
            }`}
          >
            <History className="h-4 w-4" />
            [02] LOGS ({history.length})
          </button>
        </div>

        {activeTab === 'report' ? (
          <GrievanceWorkflow
            session={session}
            onRequireAuth={() => setAuthModalOpen(true)}
            onSubmitted={(record) => setHistory((prev) => [record, ...prev])}
          />
        ) : (
          <ReportHistory items={history} />
        )}
      </main>

      <footer className="mt-8 border-t border-amber-500/40 bg-black/95 px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6">
        <div className="mx-auto flex max-w-3xl flex-col items-center justify-between gap-2.5 text-center sm:flex-row">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.16em] text-zinc-400">
            <Terminal className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>KMC 144-WARD CIVIC NODE</span>
          </div>
          <p className="text-xs font-bold tracking-wider text-white">
            Made with love in 🇮🇳 by <span className="text-amber-400">Torsion Labs</span>.
          </p>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
