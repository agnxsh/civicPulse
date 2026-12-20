'use client';

import { useEffect, useRef, useState } from 'react';
import {
  generateFictitiousKolkataName,
  type AuthProvidersConfig,
  type AuthSession,
} from '@civicpulse/shared';
import { Shuffle, Smartphone, ShieldCheck, UserRound, X } from 'lucide-react';
import { apiClient, saveStoredSession } from '@/lib/api';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (session: AuthSession) => void;
}

type AuthTab = 'guest' | 'otp' | 'oauth';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (opts: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
            use_fedcm_for_prompt?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              width?: number;
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill';
            },
          ) => void;
          prompt: (
            cb?: (notification: { isNotDisplayed: () => boolean; isSkippedMoment: () => boolean }) => void,
          ) => void;
        };
      };
    };
    AppleID?: {
      auth: {
        init: (opts: {
          clientId: string;
          scope: string;
          redirectURI: string;
          state: string;
          nonce: string;
          usePopup: boolean;
        }) => void;
        signIn: () => Promise<{
          authorization?: { id_token?: string; state?: string };
          user?: { email?: string; name?: { firstName?: string; lastName?: string } };
        }>;
      };
    };
  }
}

const scriptLoadPromises = new Map<string, Promise<void>>();

function loadExternalScript(src: string): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  const existing = scriptLoadPromises.get(src);
  if (existing) return existing;

  const promise = new Promise<void>((resolve, reject) => {
    const found = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (found) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptLoadPromises.delete(src);
      reject(new Error(`Failed to load SDK script: ${src}`));
    };
    document.head.appendChild(script);
  });

  scriptLoadPromises.set(src, promise);
  return promise;
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [tab, setTab] = useState<AuthTab>('guest');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<AuthProvidersConfig | null>(null);
  const [googleBtnReady, setGoogleBtnReady] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const [fictitiousName, setFictitiousName] = useState(() => generateFictitiousKolkataName());
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhone, setGuestPhone] = useState('');

  const [otpChannel, setOtpChannel] = useState<'phone' | 'email'>('phone');
  const [otpDestination, setOtpDestination] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpDisplayName, setOtpDisplayName] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    apiClient
      .getAuthProviders()
      .then((cfg) => setProviders(cfg))
      .catch(() => {});
  }, [open]);

  const googleClientId =
    providers?.google.webClientId || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || undefined;
  const appleClientId =
    providers?.apple.webClientId || process.env.NEXT_PUBLIC_APPLE_CLIENT_ID || undefined;

  // Dynamically load Google Identity Services SDK & render official button when OAuth tab opens
  useEffect(() => {
    if (!open || tab !== 'oauth' || !googleClientId) {
      setGoogleBtnReady(false);
      return;
    }
    let cancelled = false;
    loadExternalScript('https://accounts.google.com/gsi/client')
      .then(() => {
        if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          use_fedcm_for_prompt: false,
          callback: async (response) => {
            setBusy(true);
            setError(null);
            try {
              if (!response.credential) throw new Error('Google did not return an ID token.');
              const session = await apiClient.authWithGoogle({ idToken: response.credential });
              saveStoredSession(session);
              onAuthenticated(session);
              onClose();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Google login verification failed');
            } finally {
              setBusy(false);
            }
          },
        });
        googleBtnRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'filled_black',
          size: 'large',
          width: Math.min(360, googleBtnRef.current.clientWidth || 320),
          text: 'continue_with',
          shape: 'rectangular',
        });
        setGoogleBtnReady(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load Google Sign-In SDK');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, tab, googleClientId, onAuthenticated, onClose]);

  if (!open) return null;

  const finishAuth = (session: AuthSession) => {
    saveStoredSession(session);
    onAuthenticated(session);
    onClose();
  };

  const handleGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = await apiClient.authAsGuest({
        fictitiousName: fictitiousName.trim() || undefined,
        contactEmail: guestEmail.trim() || undefined,
        contactPhone: guestPhone.trim() || undefined,
      });
      finishAuth(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start guest session');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async () => {
    setBusy(true);
    setError(null);
    setDevOtpHint(null);
    try {
      const res = await apiClient.requestOtp({
        channel: otpChannel,
        destination: otpDestination.trim(),
      });
      setOtpRequested(true);
      if (res.devOtp) {
        setDevOtpHint(res.devOtp);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = await apiClient.verifyOtp({
        channel: otpChannel,
        destination: otpDestination.trim(),
        code: otpCode.trim(),
        displayName: otpDisplayName.trim() || undefined,
      });
      finishAuth(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleAppleSignIn = async () => {
    if (!appleClientId) {
      setError(
        'Sign in with Apple is not configured on the server yet (set APPLE_WEB_CLIENT_ID in Railway). Use Guest Alias or OTP right now.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await loadExternalScript(
        'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js',
      );
      if (!window.AppleID?.auth) {
        throw new Error('Apple Sign-In SDK did not initialize.');
      }
      const randomHex = () =>
        Array.from(crypto.getRandomValues(new Uint8Array(12)))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      window.AppleID.auth.init({
        clientId: appleClientId,
        scope: 'name email',
        redirectURI: window.location.origin,
        state: randomHex(),
        nonce: randomHex(),
        usePopup: true,
      });
      const res = await window.AppleID.auth.signIn();
      const identityToken = res.authorization?.id_token;
      if (!identityToken) throw new Error('Apple did not return an identity token.');
      const fullName = [res.user?.name?.firstName, res.user?.name?.lastName]
        .filter(Boolean)
        .join(' ');
      const session = await apiClient.authWithApple({
        identityToken,
        fullName: fullName || undefined,
        email: res.user?.email,
      });
      finishAuth(session);
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'error' in err
          ? String((err as { error?: unknown }).error)
          : err instanceof Error
            ? err.message
            : 'Apple sign-in failed';
      if (!/popup_closed_by_user|user_cancelled/i.test(msg)) {
        setError(`Apple Sign-In error: ${msg}`);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 p-3 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="cp-bezel max-h-[90dvh] w-full max-w-md overflow-y-auto border-2 border-amber-500 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6">
        <div className="mb-4 flex items-center justify-between border-b border-white/15 pb-3">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-[0.2em] text-white">
              IDENTITY // ACCESS PROTOCOL
            </h2>
            <p className="mt-0.5 text-[11px] text-amber-400">
              ANONYMOUS FICTITIOUS ALIAS OR VERIFIED OTP / GOOGLE / APPLE
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-red-500/70 p-1.5 text-red-400 hover:bg-red-600 hover:text-white"
            aria-label="Close authentication modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-5 grid grid-cols-3 border border-amber-500/50 bg-black p-1 text-[10px] font-bold uppercase tracking-wider">
          <button
            type="button"
            onClick={() => {
              setTab('guest');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1 py-2 ${
              tab === 'guest' ? 'bg-amber-500 text-black' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <UserRound className="h-3.5 w-3.5" />
            GUEST
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('otp');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1 py-2 ${
              tab === 'otp' ? 'bg-amber-500 text-black' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            OTP
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('oauth');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1 py-2 ${
              tab === 'oauth' ? 'bg-amber-500 text-black' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            OAUTH
          </button>
        </div>

        {error && (
          <div className="mb-4 break-words border border-red-500 bg-red-950/60 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        {tab === 'guest' && (
          <form onSubmit={handleGuestSubmit} className="space-y-3">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-amber-400">
                FICTITIOUS ALIAS (FOR KMC FORM)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={fictitiousName}
                  onChange={(e) => setFictitiousName(e.target.value)}
                  required
                  minLength={2}
                  className="min-w-0 flex-1 border border-white/30 bg-black px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setFictitiousName(generateFictitiousKolkataName())}
                  className="inline-flex shrink-0 items-center gap-1 border border-amber-500/70 bg-black px-3 py-2 text-[11px] font-bold uppercase text-amber-300 hover:bg-amber-500 hover:text-black"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  RAND
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  OPTIONAL EMAIL
                </label>
                <input
                  type="email"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="Optional"
                  className="w-full border border-white/25 bg-black px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  OPTIONAL PHONE
                </label>
                <input
                  type="tel"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="Optional"
                  className="w-full border border-white/25 bg-black px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full border-2 border-amber-400 bg-amber-500 py-2.5 text-xs font-extrabold uppercase tracking-widest text-black hover:border-white hover:bg-white disabled:opacity-50"
            >
              {busy ? 'INITIALIZING...' : 'PROCEED AS GUEST ALIAS'}
            </button>
          </form>
        )}

        {tab === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="space-y-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOtpChannel('phone')}
                className={`flex-1 border py-1.5 text-[11px] font-bold uppercase tracking-wider ${
                  otpChannel === 'phone'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-white/25 text-zinc-400'
                }`}
              >
                MOBILE SMS
              </button>
              <button
                type="button"
                onClick={() => setOtpChannel('email')}
                className={`flex-1 border py-1.5 text-[11px] font-bold uppercase tracking-wider ${
                  otpChannel === 'email'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-white/25 text-zinc-400'
                }`}
              >
                EMAIL OTP
              </button>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-amber-400">
                {otpChannel === 'phone' ? 'MOBILE (+91...)' : 'EMAIL ADDRESS'}
              </label>
              <div className="flex gap-2">
                <input
                  type={otpChannel === 'email' ? 'email' : 'tel'}
                  value={otpDestination}
                  onChange={(e) => setOtpDestination(e.target.value)}
                  required
                  placeholder={otpChannel === 'phone' ? '+919830012345' : 'you@example.com'}
                  className="min-w-0 flex-1 border border-white/30 bg-black px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleRequestOtp}
                  disabled={busy || otpDestination.trim().length < 5}
                  className="shrink-0 border border-red-500 bg-red-600 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-white hover:border-amber-400 hover:bg-amber-500 hover:text-black disabled:opacity-50"
                >
                  {otpRequested ? 'RESEND' : 'SEND'}
                </button>
              </div>
            </div>

            {devOtpHint && (
              <div className="flex flex-col gap-2 border-2 border-amber-400 bg-amber-500/15 px-3 py-2.5 text-xs text-amber-300 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-red-400">
                    LOCAL DEV MODE — NO REAL SMS SENT YET
                  </p>
                  <p className="mt-0.5">
                    USE OTP CODE: <strong className="text-sm text-white">{devOtpHint}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOtpCode(devOtpHint)}
                  className="min-h-[38px] w-full shrink-0 border border-amber-400 bg-amber-500 px-3 py-1.5 text-[11px] font-extrabold uppercase text-black hover:bg-white sm:w-auto"
                >
                  AUTO-FILL
                </button>
              </div>
            )}

            {otpRequested && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      6-DIGIT CODE
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      required
                      placeholder="123456"
                      className="w-full border border-white/30 bg-black px-3 py-2 text-sm tracking-widest text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      NAME (OPTIONAL)
                    </label>
                    <input
                      type="text"
                      value={otpDisplayName}
                      onChange={(e) => setOtpDisplayName(e.target.value)}
                      placeholder="Display name"
                      className="w-full border border-white/30 bg-black px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy || otpCode.trim().length !== 6}
                  className="w-full border-2 border-amber-400 bg-amber-500 py-2.5 text-xs font-extrabold uppercase tracking-widest text-black hover:border-white hover:bg-white disabled:opacity-50"
                >
                  {busy ? 'VERIFYING...' : 'VERIFY & AUTHENTICATE'}
                </button>
              </>
            )}
          </form>
        )}

        {tab === 'oauth' && (
          <div className="space-y-3">
            {googleClientId && (
              <div className="space-y-1.5">
                <div
                  ref={googleBtnRef}
                  className="flex min-h-[44px] w-full items-center justify-center border border-white/40 bg-black p-1"
                />
                {!googleBtnReady && (
                  <p className="text-center text-[10px] uppercase text-amber-400">
                    LOADING GOOGLE SIGN-IN...
                  </p>
                )}
              </div>
            )}

            {appleClientId && (
              <button
                type="button"
                onClick={handleAppleSignIn}
                disabled={busy}
                className="flex min-h-[44px] w-full items-center justify-center border-2 border-amber-500 bg-black py-2.5 text-xs font-extrabold uppercase tracking-widest text-amber-400 hover:bg-amber-500 hover:text-black disabled:opacity-50"
              >
                {busy ? 'CONNECTING APPLE...' : 'CONTINUE WITH APPLE'}
              </button>
            )}

            {!googleClientId && !appleClientId && (
              <div className="space-y-3 border border-amber-500/50 bg-black p-4 text-center">
                <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  GOOGLE &amp; APPLE SIGN-IN // COMING SOON
                </p>
                <p className="text-[11px] leading-relaxed text-zinc-300">
                  Use <strong className="text-white">GUEST ALIAS</strong> for instant anonymous
                  reporting or verify via <strong className="text-white">OTP</strong> right now.
                </p>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setTab('guest')}
                    className="min-h-[40px] border-2 border-amber-400 bg-amber-500 text-[11px] font-extrabold uppercase tracking-wider text-black hover:border-white hover:bg-white"
                  >
                    USE GUEST ALIAS
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('otp')}
                    className="min-h-[40px] border border-white/40 bg-black text-[11px] font-bold uppercase tracking-wider text-white hover:border-amber-400 hover:text-amber-300"
                  >
                    USE OTP LOGIN
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
