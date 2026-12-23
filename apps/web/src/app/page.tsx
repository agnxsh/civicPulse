'use client';

import { useEffect, useState } from 'react';
import type { AuthSession, GrievanceRecord } from '@civicly/shared';
import { BarChart3, Camera, Clock, LogOut, Newspaper, User } from 'lucide-react';
import { AuthModal } from '@/components/AuthModal';
import { GrievanceWorkflow } from '@/components/GrievanceWorkflow';
import { InstallAppBanner } from '@/components/InstallAppBanner';
import { PublicFeed } from '@/components/PublicFeed';
import { ReportHistory } from '@/components/ReportHistory';
import { ScorecardsView } from '@/components/ScorecardsView';
import { ThemeToggle } from '@/components/ThemeProvider';
import { apiClient, getStoredSession, saveStoredSession } from '@/lib/api';

export default function HomePage() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'report' | 'feed' | 'scorecards' | 'history'>('report');
  const [history, setHistory] = useState<GrievanceRecord[]>([]);
  const [feedRefreshSignal, setFeedRefreshSignal] = useState(0);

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
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur-md dark:border-zinc-800/80 dark:bg-[#0e1210]/90">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-3.5 py-3 sm:px-6">
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-zinc-200 bg-[#0e1210] shadow-sm dark:border-zinc-800">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icon-192.png?v=2"
                alt="Civicly"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="shrink-0">
              <h1 className="whitespace-nowrap text-[15px] font-extrabold leading-tight tracking-tight text-zinc-900 dark:text-white sm:text-base">
                Civicly
              </h1>
              <p className="whitespace-nowrap text-[11px] font-medium leading-tight text-zinc-500 dark:text-zinc-400">
                Greater Kolkata
              </p>
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle />

            {session ? (
              <div className="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex min-h-[34px] max-w-[112px] items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-semibold text-zinc-800 transition hover:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 sm:max-w-[160px] sm:px-3"
                >
                  <User className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  <span className="truncate">{session.user.displayName}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-500 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:text-white sm:h-9 sm:w-9"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[34px] shrink-0 whitespace-nowrap rounded-full bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-zinc-950 shadow-sm transition hover:bg-emerald-400 active:scale-[0.98] sm:min-h-[36px] sm:px-4"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-5 sm:px-6 sm:py-6">
        <InstallAppBanner />

        <div className="mb-5 grid grid-cols-4 gap-1 rounded-2xl border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900/90">
          <button
            type="button"
            onClick={() => setActiveTab('report')}
            className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition sm:text-sm ${
              activeTab === 'report'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-emerald-500 dark:text-zinc-950'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <Camera className="h-4 w-4 shrink-0" />
            Report
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('feed')}
            className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition sm:text-sm ${
              activeTab === 'feed'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-emerald-500 dark:text-zinc-950'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <Newspaper className="h-4 w-4 shrink-0" />
            Feed
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('scorecards')}
            className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition sm:text-sm ${
              activeTab === 'scorecards'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-emerald-500 dark:text-zinc-950'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <BarChart3 className="h-4 w-4 shrink-0" />
            <span className="truncate">Map</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition sm:text-sm ${
              activeTab === 'history'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-emerald-500 dark:text-zinc-950'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <Clock className="h-4 w-4 shrink-0" />
            <span className="truncate">
              Mine{history.length > 0 ? ` (${history.length})` : ''}
            </span>
          </button>
        </div>

        {activeTab === 'report' ? (
          <GrievanceWorkflow
            session={session}
            onRequireAuth={() => setAuthModalOpen(true)}
            onSubmitted={(record) => {
              setHistory((prev) => [record, ...prev]);
              setFeedRefreshSignal((n) => n + 1);
            }}
          />
        ) : activeTab === 'feed' ? (
          <PublicFeed refreshSignal={feedRefreshSignal} />
        ) : activeTab === 'scorecards' ? (
          <ScorecardsView />
        ) : (
          <ReportHistory items={history} />
        )}
      </main>

      <footer className="mt-8 border-t border-zinc-200/80 bg-white/80 px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] dark:border-zinc-800/80 dark:bg-[#0e1210]/80 sm:px-6">
        <div className="mx-auto flex max-w-2xl items-center justify-center text-center">
          <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">Torsion Labs</p>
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
