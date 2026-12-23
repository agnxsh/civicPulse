'use client';

import { useEffect, useRef, useState } from 'react';
import {
  generateFictitiousKolkataName,
  type AuthProvidersConfig,
  type AuthSession,
} from '@civicly/shared';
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
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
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
              setError(err instanceof Error ? err.message : 'Google login failed');
            } finally {
              setBusy(false);
            }
          },
        });
        googleBtnRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'outline',
          size: 'large',
          width: Math.min(360, googleBtnRef.current.clientWidth || 320),
          text: 'continue_with',
          shape: 'pill',
        });
        setGoogleBtnReady(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load Google Sign-In');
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
      setError(err instanceof Error ? err.message : 'Could not start guest session');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async () => {
    setBusy(true);
    setError(null);
    setOtpNotice(null);
    setDevOtpHint(null);
    try {
      const res = await apiClient.requestOtp({
        channel: otpChannel,
        destination: otpDestination.trim(),
      });
      setOtpRequested(true);
      if (res.devOtp) {
        setDevOtpHint(res.devOtp);
      } else {
        setOtpNotice(
          otpChannel === 'phone'
            ? `6-digit SMS code sent to ${otpDestination.trim()}.`
            : `6-digit verification code sent to ${otpDestination.trim()}.`,
        );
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
      setError('Sign in with Apple is not enabled yet. Use Guest or OTP.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await loadExternalScript(
        'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js',
      );
      if (!window.AppleID?.auth) {
        throw new Error('Apple Sign-In did not initialize.');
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="cp-card max-h-[90dvh] w-full max-w-md overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-zinc-900 dark:text-white">
              Sign in
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Continue anonymously as a guest or verify with OTP
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-5 grid grid-cols-3 gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 text-xs font-semibold dark:border-zinc-800 dark:bg-zinc-950">
          <button
            type="button"
            onClick={() => {
              setTab('guest');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
              tab === 'guest'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-emerald-500 dark:text-zinc-950'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <UserRound className="h-3.5 w-3.5" />
            Guest
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('otp');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
              tab === 'otp'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-emerald-500 dark:text-zinc-950'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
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
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
              tab === 'oauth'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-emerald-500 dark:text-zinc-950'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Social
          </button>
        </div>

        {error && (
          <div className="mb-4 break-words rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {tab === 'guest' && (
          <form onSubmit={handleGuestSubmit} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                Guest name
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={fictitiousName}
                  onChange={(e) => setFictitiousName(e.target.value)}
                  required
                  minLength={2}
                  className="cp-input flex-1"
                />
                <button
                  type="button"
                  onClick={() => setFictitiousName(generateFictitiousKolkataName())}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 transition hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  <Shuffle className="h-3.5 w-3.5 text-emerald-500" />
                  Random
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  Email (optional)
                </label>
                <input
                  type="email"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="Optional"
                  className="cp-input"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  Phone (optional)
                </label>
                <input
                  type="tel"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="Optional"
                  className="cp-input"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-zinc-950 shadow-sm transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {busy ? 'Signing in...' : 'Continue as guest'}
            </button>
          </form>
        )}

        {tab === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setOtpChannel('phone')}
                className={`rounded-xl border py-2 text-xs font-semibold transition ${
                  otpChannel === 'phone'
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-zinc-200 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400'
                }`}
              >
                Mobile SMS
              </button>
              <button
                type="button"
                onClick={() => setOtpChannel('email')}
                className={`rounded-xl border py-2 text-xs font-semibold transition ${
                  otpChannel === 'email'
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-zinc-200 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400'
                }`}
              >
                Email OTP
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                {otpChannel === 'phone' ? 'Mobile number' : 'Email address'}
              </label>
              <div className="flex gap-2">
                  <input
                  type={otpChannel === 'email' ? 'email' : 'tel'}
                  value={otpDestination}
                  onChange={(e) => setOtpDestination(e.target.value)}
                  required
                  placeholder={otpChannel === 'phone' ? '9830012345 or +919830012345' : 'you@example.com'}
                  className="cp-input flex-1"
                />
                <button
                  type="button"
                  onClick={handleRequestOtp}
                  disabled={busy || otpDestination.trim().length < 5}
                  className="shrink-0 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  {otpRequested ? 'Resend' : 'Send OTP'}
                </button>
              </div>
            </div>

            {otpNotice && (
              <div className="rounded-xl bg-emerald-500/15 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                {otpNotice}
              </div>
            )}

            {devOtpHint && (
              <div className="flex flex-col gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                <p className="text-zinc-800 dark:text-zinc-200">
                  OTP code: <strong className="text-sm font-extrabold">{devOtpHint}</strong>
                </p>
                <button
                  type="button"
                  onClick={() => setOtpCode(devOtpHint)}
                  className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                >
                  Fill code
                </button>
              </div>
            )}

            {otpRequested && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                      6-digit code
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      required
                      placeholder="123456"
                      className="cp-input tracking-widest"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                      Name (optional)
                    </label>
                    <input
                      type="text"
                      value={otpDisplayName}
                      onChange={(e) => setOtpDisplayName(e.target.value)}
                      placeholder="Your name"
                      className="cp-input"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy || otpCode.trim().length !== 6}
                  className="min-h-[44px] w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-zinc-950 shadow-sm transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  {busy ? 'Verifying...' : 'Verify & sign in'}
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
                  className="flex min-h-[44px] w-full items-center justify-center"
                />
                {!googleBtnReady && (
                  <p className="text-center text-xs text-zinc-500">Loading Google Sign-In...</p>
                )}
              </div>
            )}

            {appleClientId && (
              <button
                type="button"
                onClick={handleAppleSignIn}
                disabled={busy}
                className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-zinc-900 py-2.5 text-sm font-bold text-white transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950"
              >
                {busy ? 'Connecting...' : 'Continue with Apple'}
              </button>
            )}

            {!googleClientId && !appleClientId && (
              <div className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-center dark:border-zinc-800 dark:bg-zinc-900/60">
                <p className="text-sm font-bold text-zinc-900 dark:text-white">
                  Google &amp; Apple sign-in coming soon
                </p>
                <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Continue with a guest name or sign in via OTP right now.
                </p>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setTab('guest')}
                    className="min-h-[40px] rounded-xl bg-emerald-500 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                  >
                    Use guest
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('otp')}
                    className="min-h-[40px] rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-800 hover:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    Use OTP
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
