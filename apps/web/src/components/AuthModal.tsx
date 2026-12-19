'use client';

import { useState } from 'react';
import {
  generateFictitiousKolkataName,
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
          initialize: (opts: { client_id: string; callback: (resp: { credential?: string }) => void }) => void;
          prompt: () => void;
        };
      };
    };
    AppleID?: {
      auth: {
        init: (opts: { clientId: string; scope: string; redirectURI: string; usePopup: boolean }) => void;
        signIn: () => Promise<{
          authorization?: { id_token?: string };
          user?: { email?: string; name?: { firstName?: string; lastName?: string } };
        }>;
      };
    };
  }
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [tab, setTab] = useState<AuthTab>('guest');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fictitiousName, setFictitiousName] = useState(() => generateFictitiousKolkataName());
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhone, setGuestPhone] = useState('');

  const [otpChannel, setOtpChannel] = useState<'phone' | 'email'>('phone');
  const [otpDestination, setOtpDestination] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpDisplayName, setOtpDisplayName] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);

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

  const handleGoogleSignIn = async () => {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId || !window.google?.accounts?.id) {
      setError(
        'Google Sign-In requires NEXT_PUBLIC_GOOGLE_CLIENT_ID. Use Guest Alias or OTP immediately.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: async (response) => {
        try {
          if (!response.credential) throw new Error('No Google ID token returned.');
          const session = await apiClient.authWithGoogle({ idToken: response.credential });
          finishAuth(session);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Google login failed');
        } finally {
          setBusy(false);
        }
      },
    });
    window.google.accounts.id.prompt();
  };

  const handleAppleSignIn = async () => {
    const clientId = process.env.NEXT_PUBLIC_APPLE_CLIENT_ID;
    if (!clientId || !window.AppleID?.auth) {
      setError(
        'Sign in with Apple requires NEXT_PUBLIC_APPLE_CLIENT_ID (or native iOS app). Use Guest Alias or OTP immediately.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      window.AppleID.auth.init({
        clientId,
        scope: 'name email',
        redirectURI: window.location.origin,
        usePopup: true,
      });
      const res = await window.AppleID.auth.signIn();
      const identityToken = res.authorization?.id_token;
      if (!identityToken) throw new Error('No Apple identity token returned.');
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
      setError(err instanceof Error ? err.message : 'Apple sign-in cancelled or failed');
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
          <div className="mb-4 border border-red-500 bg-red-950/60 px-3 py-2 text-xs text-red-200">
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
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={busy}
              className="flex w-full items-center justify-center border-2 border-white bg-white py-2.5 text-xs font-extrabold uppercase tracking-widest text-black hover:border-amber-400 hover:bg-amber-400 disabled:opacity-50"
            >
              CONTINUE WITH GOOGLE
            </button>
            <button
              type="button"
              onClick={handleAppleSignIn}
              disabled={busy}
              className="flex w-full items-center justify-center border-2 border-amber-500 bg-black py-2.5 text-xs font-extrabold uppercase tracking-widest text-amber-400 hover:bg-amber-500 hover:text-black disabled:opacity-50"
            >
              CONTINUE WITH APPLE
            </button>
            <p className="text-center text-[10px] uppercase tracking-wider text-zinc-500">
              TOKENS VERIFIED AGAINST GOOGLE &amp; APPLE JWKS
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
