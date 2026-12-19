import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { CivicPulseClient, type AuthSession } from '@civicpulse/shared';

const SESSION_KEY = 'civicpulse_mobile_session_v1';

const DEFAULT_API_URL =
  Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000';

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL;

export async function loadStoredSession(): Promise<AuthSession | null> {
  try {
    const raw = await SecureStore.getItemAsync(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (new Date(parsed.expiresAt).getTime() <= Date.now()) {
      await SecureStore.deleteItemAsync(SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function persistSession(session: AuthSession | null): Promise<void> {
  if (!session) {
    await SecureStore.deleteItemAsync(SESSION_KEY).catch(() => {});
    return;
  }
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
}

export const mobileApiClient = new CivicPulseClient({
  baseUrl: API_BASE_URL,
  getToken: async () => (await loadStoredSession())?.token ?? null,
});
