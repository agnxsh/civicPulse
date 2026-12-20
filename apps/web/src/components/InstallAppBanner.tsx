'use client';

import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [isStandalone, setIsStandalone] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Register PWA Service Worker so Android Chrome enables native 1-tap Install App
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const ua = window.navigator.userAgent;
    const iosDevice = /iPhone|iPad|iPod/i.test(ua);
    setIsIos(iosDevice);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsStandalone(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isStandalone || dismissed) return null;
  if (!deferredPrompt && !isIos) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsStandalone(true);
      }
      setDeferredPrompt(null);
      return;
    }
    if (isIos) {
      setShowIosGuide((prev) => !prev);
    }
  };

  return (
    <div className="mb-4 border border-amber-500/70 bg-black p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-400">
            INSTALL CIVICPULSE APP
          </p>
          <p className="mt-0.5 text-[10px] text-zinc-300">
            {deferredPrompt
              ? 'ADD FULL-SCREEN APP ICON DIRECTLY FROM YOUR BROWSER.'
              : 'ADD TO IPHONE HOME SCREEN FOR FULL-SCREEN APP EXPERIENCE.'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleInstallClick()}
            className="inline-flex min-h-[36px] items-center gap-1.5 border border-amber-400 bg-amber-500 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-black hover:border-white hover:bg-white"
          >
            {deferredPrompt ? <Download className="h-3.5 w-3.5" /> : <Share className="h-3.5 w-3.5" />}
            {deferredPrompt ? 'INSTALL' : 'HOW TO ADD'}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="flex h-9 w-9 items-center justify-center border border-white/25 text-zinc-400 hover:border-red-500 hover:text-red-400"
            aria-label="Dismiss install banner"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {showIosGuide && isIos && (
        <div className="mt-3 space-y-1.5 border-t border-amber-500/30 pt-2.5 text-[11px] text-zinc-200">
          <p>
            <strong className="text-amber-400">STEP 1:</strong> Tap Safari&apos;s{' '}
            <strong className="text-white">Share (↑)</strong> button at the bottom of your screen.
          </p>
          <p>
            <strong className="text-amber-400">STEP 2:</strong> Scroll down and tap{' '}
            <strong className="text-white">&ldquo;Add to Home Screen&rdquo;</strong> &rarr;{' '}
            <strong className="text-white">Add</strong>.
          </p>
        </div>
      )}
    </div>
  );
}
