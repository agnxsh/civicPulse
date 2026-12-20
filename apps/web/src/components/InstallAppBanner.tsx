'use client';

import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const INSTALL_MODAL_SEEN_KEY = 'civicpulse_install_modal_seen_v1';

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
      // Open first-visit Add to Home Screen dialog cleanly right after mount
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 p-3 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="cp-bezel w-full max-w-md border-2 border-amber-500 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-white/15 pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden border border-amber-500/80 bg-[#050507]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icon-192.png?v=2"
                alt="CivicPulse app icon"
                className="h-full w-full object-cover"
              />
            </div>
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-[0.16em] text-white">
                ADD TO HOME SCREEN
              </h2>
              <p className="mt-0.5 text-[10px] uppercase tracking-wider text-amber-400">
                INSTALL CIVICPULSE KOLKATA APP
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissModal}
            className="border border-red-500/70 p-1.5 text-red-400 hover:bg-red-600 hover:text-white"
            aria-label="Close install dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-zinc-300">
          Install <strong className="text-white">CivicPulse Kolkata</strong> directly from your
          browser for a full-screen app icon, instant camera access, and one-tap civic reporting—no
          App Store download required.
        </p>

        {deferredPrompt ? (
          <div className="mt-4 space-y-2.5">
            <button
              type="button"
              onClick={() => void handleNativeInstall()}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 border-2 border-amber-400 bg-amber-500 text-xs font-extrabold uppercase tracking-widest text-black hover:border-white hover:bg-white"
            >
              <Download className="h-4 w-4" />
              INSTALL APP NOW
            </button>
            <button
              type="button"
              onClick={dismissModal}
              className="min-h-[42px] w-full border border-white/30 bg-black text-[11px] font-bold uppercase tracking-wider text-zinc-300 hover:border-amber-400 hover:text-white"
            >
              CONTINUE IN BROWSER
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="space-y-2 border border-amber-500/50 bg-black p-3.5 text-xs text-zinc-200">
              {isIos ? (
                <>
                  <p className="flex items-center gap-2">
                    <span className="border border-amber-400 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                      01
                    </span>
                    <span>
                      Tap Safari&apos;s{' '}
                      <strong className="inline-flex items-center gap-1 text-white">
                        Share <Share className="h-3.5 w-3.5 text-amber-400" />
                      </strong>{' '}
                      button at the bottom.
                    </span>
                  </p>
                  <p className="flex items-center gap-2">
                    <span className="border border-red-500 bg-red-600/20 px-1.5 py-0.5 text-[10px] font-bold text-red-300">
                      02
                    </span>
                    <span>
                      Tap <strong className="text-white">&ldquo;Add to Home Screen&rdquo;</strong>{' '}
                      &rarr; <strong className="text-amber-400">Add</strong>.
                    </span>
                  </p>
                </>
              ) : (
                <>
                  <p className="flex items-center gap-2">
                    <span className="border border-amber-400 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                      01
                    </span>
                    <span>
                      Open your browser menu (<strong className="text-white">⋮</strong> or{' '}
                      <strong className="text-white">Share</strong>).
                    </span>
                  </p>
                  <p className="flex items-center gap-2">
                    <span className="border border-red-500 bg-red-600/20 px-1.5 py-0.5 text-[10px] font-bold text-red-300">
                      02
                    </span>
                    <span>
                      Tap <strong className="text-white">&ldquo;Install app&rdquo;</strong> or{' '}
                      <strong className="text-amber-400">&ldquo;Add to Home Screen&rdquo;</strong>.
                    </span>
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={dismissModal}
              className="min-h-[44px] w-full border-2 border-amber-400 bg-amber-500 text-xs font-extrabold uppercase tracking-widest text-black hover:border-white hover:bg-white"
            >
              GOT IT — CONTINUE
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
