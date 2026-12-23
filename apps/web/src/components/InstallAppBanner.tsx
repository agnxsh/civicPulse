'use client';

import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const INSTALL_MODAL_SEEN_KEY = 'civicly_install_modal_seen_v1';

export function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [isStandalone, setIsStandalone] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);
    if (standalone) return;

    const ua = window.navigator.userAgent;
    setIsIos(/iPhone|iPad|iPod/i.test(ua));

    let timer: ReturnType<typeof setTimeout> | undefined;
    const alreadySeen = window.localStorage.getItem(INSTALL_MODAL_SEEN_KEY) === '1';
    if (!alreadySeen) {
      timer = setTimeout(() => setModalOpen(true), 450);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsStandalone(true);
      setModalOpen(false);
      setDeferredPrompt(null);
      window.localStorage.setItem(INSTALL_MODAL_SEEN_KEY, '1');
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const dismissModal = () => {
    setModalOpen(false);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(INSTALL_MODAL_SEEN_KEY, '1');
    }
  };

  const handleNativeInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setIsStandalone(true);
    }
    setDeferredPrompt(null);
    dismissModal();
  };

  if (isStandalone || !modalOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="cp-card w-full max-w-md p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-zinc-200 bg-[#0e1210] shadow-sm dark:border-zinc-700">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icon-192.png?v=2"
                alt="Civicly"
                className="h-full w-full object-cover"
              />
            </div>
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-zinc-900 dark:text-white">
                Add to Home Screen
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Install Civicly for quick access
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissModal}
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
          Add Civicly to your home screen for full-screen reporting and one-tap camera access—no
          App Store download needed.
        </p>

        {deferredPrompt ? (
          <div className="mt-5 space-y-2">
            <button
              type="button"
              onClick={() => void handleNativeInstall()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950 shadow-sm transition hover:bg-emerald-400"
            >
              <Download className="h-4 w-4" />
              Install app
            </button>
            <button
              type="button"
              onClick={dismissModal}
              className="min-h-[40px] w-full rounded-xl text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
            >
              Not now
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="space-y-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-200">
              {isIos ? (
                <>
                  <p className="flex items-center gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-[11px] font-bold text-zinc-950">
                      1
                    </span>
                    <span>
                      Tap Safari&apos;s{' '}
                      <strong className="inline-flex items-center gap-1 font-bold text-zinc-900 dark:text-white">
                        Share <Share className="h-3.5 w-3.5 text-emerald-500" />
                      </strong>{' '}
                      button.
                    </span>
                  </p>
                  <p className="flex items-center gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-[11px] font-bold text-zinc-950">
                      2
                    </span>
                    <span>
                      Tap <strong className="font-bold text-zinc-900 dark:text-white">Add to Home Screen</strong>.
                    </span>
                  </p>
                </>
              ) : (
                <>
                  <p className="flex items-center gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-[11px] font-bold text-zinc-950">
                      1
                    </span>
                    <span>
                      Open your browser menu (<strong className="font-bold">⋮</strong> or{' '}
                      <strong className="font-bold">Share</strong>).
                    </span>
                  </p>
                  <p className="flex items-center gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-[11px] font-bold text-zinc-950">
                      2
                    </span>
                    <span>
                      Tap <strong className="font-bold text-zinc-900 dark:text-white">Install app</strong> or{' '}
                      <strong className="font-bold text-zinc-900 dark:text-white">Add to Home Screen</strong>.
                    </span>
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={dismissModal}
              className="min-h-[44px] w-full rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950 shadow-sm transition hover:bg-emerald-400"
            >
              Got it
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
