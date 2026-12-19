import { CivicPulseClient, type AuthSession } from '@civicpulse/shared';

const SESSION_STORAGE_KEY = 'civicpulse_kolkata_session_v1';

export function getStoredSession(): AuthSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (new Date(parsed.expiresAt).getTime() <= Date.now()) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: AuthSession | null): void {
  if (typeof window === 'undefined') return;
  if (!session) {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    return;
  }
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

function resolveWebApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    // Use same-origin Next.js proxy (/api/* -> API server) so HTTPS tunnels & LAN work with zero CORS issues
    return '';
  }
  return process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000';
}

export const apiClient = new CivicPulseClient({
  baseUrl: resolveWebApiBaseUrl(),
  getToken: () => getStoredSession()?.token ?? null,
});
