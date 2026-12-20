import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import {
  generateFictitiousKolkataName,
  type AuthProvidersConfig,
  type AuthSession,
} from '@civicpulse/shared';
import { mobileApiClient, persistSession } from '../lib/api';

WebBrowser.maybeCompleteAuthSession();
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

interface AuthScreenProps {
  session: AuthSession | null;
  onSessionChange: (session: AuthSession | null) => void;
}

export function AuthScreen({ session, onSessionChange }: AuthScreenProps) {
  const [mode, setMode] = useState<'guest' | 'otp' | 'oauth'>('guest');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<AuthProvidersConfig | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);

  const [fictitiousName, setFictitiousName] = useState(() => generateFictitiousKolkataName());
  const [guestPhone, setGuestPhone] = useState('');

  const [otpChannel, setOtpChannel] = useState<'phone' | 'email'>('phone');
  const [otpDestination, setOtpDestination] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);

  useEffect(() => {
    mobileApiClient
      .getAuthProviders()
      .then((cfg) => setProviders(cfg))
      .catch(() => {});

    if (Platform.OS === 'ios') {
      AppleAuthentication.isAvailableAsync()
        .then((avail) => setAppleAvailable(avail))
        .catch(() => setAppleAvailable(false));
    }
  }, []);

  const webClientId =
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || providers?.google.webClientId;
  const iosClientId =
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || providers?.google.iosClientId || webClientId;
  const androidClientId =
    process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
    providers?.google.androidClientId ||
    webClientId;
  const googleConfigured = Boolean(webClientId || iosClientId || androidClientId);

  const [googleRequest, googleResponse, promptGoogleAsync] = Google.useIdTokenAuthRequest({
    webClientId: webClientId || 'unconfigured',
    iosClientId: iosClientId || 'unconfigured',
    androidClientId: androidClientId || 'unconfigured',
  });

  useEffect(() => {
    if (!googleResponse) return;
    if (googleResponse.type === 'success') {
      const idToken = googleResponse.params?.id_token;
      if (!idToken) {
        setError('Google did not return an ID token.');
        return;
      }
      setBusy(true);
      setError(null);
      mobileApiClient
        .authWithGoogle({ idToken })
        .then(async (next) => {
          await persistSession(next);
          onSessionChange(next);
        })
        .catch((err) => setError(err instanceof Error ? err.message : 'Google login failed'))
        .finally(() => setBusy(false));
    } else if (googleResponse.type === 'error') {
      setError(googleResponse.error?.message || 'Google OAuth error — check Client ID setup.');
    }
  }, [googleResponse, onSessionChange]);

  const handleGuestContinue = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await mobileApiClient.authAsGuest({
        fictitiousName: fictitiousName.trim() || undefined,
        contactPhone: guestPhone.trim() || undefined,
      });
      await persistSession(next);
      onSessionChange(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start guest session');
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async () => {
    setBusy(true);
    setError(null);
    setDevOtp(null);
    try {
      const res = await mobileApiClient.requestOtp({
        channel: otpChannel,
        destination: otpDestination.trim(),
      });
      setOtpSent(true);
      if (res.devOtp) setDevOtp(res.devOtp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP send failed');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await mobileApiClient.verifyOtp({
        channel: otpChannel,
        destination: otpDestination.trim(),
        code: otpCode.trim(),
      });
      await persistSession(next);
      onSessionChange(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleAppleSignIn = async () => {
    setBusy(true);
    setError(null);
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential.identityToken) {
        throw new Error('Apple did not return an identity token');
      }
      const fullName = [credential.fullName?.givenName, credential.fullName?.familyName]
        .filter(Boolean)
        .join(' ');
      const next = await mobileApiClient.authWithApple({
        identityToken: credential.identityToken,
        fullName: fullName || undefined,
        email: credential.email ?? undefined,
      });
      await persistSession(next);
      onSessionChange(next);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code !== 'ERR_REQUEST_CANCELED') {
        setError(err instanceof Error ? err.message : 'Apple sign-in failed');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    await persistSession(null);
    onSessionChange(null);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>IDENTITY // ACCESS PROTOCOL</Text>
      <Text style={styles.subtext}>
        ANONYMOUS FICTITIOUS ALIAS OR VERIFIED OTP / GOOGLE / APPLE
      </Text>

      {session && (
        <View style={styles.activeCard}>
          <Text style={styles.activeLabel}>ACTIVE SESSION [{session.user.provider.toUpperCase()}]</Text>
          <Text style={styles.activeName}>{session.user.displayName}</Text>
          {session.user.isFictitiousName && (
            <Text style={styles.activeMeta}>FICTITIOUS GUEST ALIAS ACTIVE</Text>
          )}
          <Pressable style={styles.signOutBtn} onPress={handleSignOut}>
            <Text style={styles.signOutText}>TERMINATE SESSION / SWITCH ID</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.segmentRow}>
        {(['guest', 'otp', 'oauth'] as const).map((tab) => (
          <Pressable
            key={tab}
            onPress={() => {
              setMode(tab);
              setError(null);
            }}
            style={[styles.segmentBtn, mode === tab && styles.segmentBtnActive]}
          >
            <Text style={[styles.segmentText, mode === tab && styles.segmentTextActive]}>
              {tab === 'guest' ? 'GUEST' : tab === 'otp' ? 'OTP' : 'OAUTH'}
            </Text>
          </Pressable>
        ))}
      </View>

      {error && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {mode === 'guest' && (
        <View style={styles.card}>
          <Text style={styles.label}>FICTITIOUS ALIAS</Text>
          <View style={styles.row}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={fictitiousName}
              onChangeText={setFictitiousName}
              placeholder="e.g. Sohini Banerjee"
              placeholderTextColor="#71717a"
            />
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => setFictitiousName(generateFictitiousKolkataName())}
            >
              <Text style={styles.secondaryBtnText}>RAND</Text>
            </Pressable>
          </View>
          <Text style={styles.label}>OPTIONAL PHONE</Text>
          <TextInput
            style={styles.input}
            value={guestPhone}
            onChangeText={setGuestPhone}
            placeholder="Optional (+91...)"
            placeholderTextColor="#71717a"
            keyboardType="phone-pad"
          />
          <Pressable style={styles.amberBtn} onPress={handleGuestContinue} disabled={busy}>
            {busy ? (
              <ActivityIndicator color="#000" />
            ) : (
              <Text style={styles.amberBtnText}>PROCEED AS GUEST ALIAS</Text>
            )}
          </Pressable>
        </View>
      )}

      {mode === 'otp' && (
        <View style={styles.card}>
          <View style={styles.row}>
            <Pressable
              style={[styles.chip, otpChannel === 'phone' && styles.chipActive]}
              onPress={() => setOtpChannel('phone')}
            >
              <Text style={otpChannel === 'phone' ? styles.chipTextActive : styles.chipText}>
                MOBILE SMS
              </Text>
            </Pressable>
            <Pressable
              style={[styles.chip, otpChannel === 'email' && styles.chipActive]}
              onPress={() => setOtpChannel('email')}
            >
              <Text style={otpChannel === 'email' ? styles.chipTextActive : styles.chipText}>
                EMAIL OTP
              </Text>
            </Pressable>
          </View>

          <Text style={styles.label}>
            {otpChannel === 'phone' ? 'MOBILE NUMBER (+91...)' : 'EMAIL ADDRESS'}
          </Text>
          <TextInput
            style={styles.input}
            value={otpDestination}
            onChangeText={setOtpDestination}
            placeholder={otpChannel === 'phone' ? '+919830012345' : 'citizen@example.com'}
            placeholderTextColor="#71717a"
            keyboardType={otpChannel === 'phone' ? 'phone-pad' : 'email-address'}
            autoCapitalize="none"
          />

          <Pressable style={styles.redBtn} onPress={handleSendOtp} disabled={busy}>
            <Text style={styles.redBtnText}>{otpSent ? 'RESEND OTP' : 'TRANSMIT 6-DIGIT OTP'}</Text>
          </Pressable>

          {devOtp && (
            <Pressable style={styles.devOtpBox} onPress={() => setOtpCode(devOtp)}>
              <Text style={styles.devOtpWarn}>LOCAL DEV MODE — NO REAL SMS SENT YET</Text>
              <Text style={styles.devOtpText}>OTP CODE: {devOtp} (TAP TO AUTO-FILL)</Text>
            </Pressable>
          )}

          {otpSent && (
            <>
              <Text style={styles.label}>6-DIGIT VERIFICATION CODE</Text>
              <TextInput
                style={styles.input}
                value={otpCode}
                onChangeText={setOtpCode}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="123456"
                placeholderTextColor="#71717a"
              />
              <Pressable style={styles.amberBtn} onPress={handleVerifyOtp} disabled={busy}>
                <Text style={styles.amberBtnText}>VERIFY &amp; AUTHENTICATE</Text>
              </Pressable>
            </>
          )}
        </View>
      )}

      {mode === 'oauth' && (
        <View style={styles.card}>
          {googleConfigured ? (
            <Pressable
              style={styles.whiteBtn}
              disabled={!googleRequest || busy}
              onPress={() => void promptGoogleAsync()}
            >
              <Text style={styles.whiteBtnText}>CONTINUE WITH GOOGLE</Text>
            </Pressable>
          ) : (
            <View style={styles.devOtpBox}>
              <Text style={styles.devOtpWarn}>GOOGLE SIGN-IN // NEEDS CLIENT ID</Text>
              <Text style={styles.helperText}>
                Configure GOOGLE_WEB_CLIENT_ID / GOOGLE_IOS_CLIENT_ID on Railway to activate Google
                OAuth.
              </Text>
            </View>
          )}

          {Platform.OS === 'ios' && appleAvailable ? (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
              cornerRadius={0}
              style={{ width: '100%', height: 48, marginTop: 10 }}
              onPress={handleAppleSignIn}
            />
          ) : (
            <Text style={styles.helperText}>
              {Platform.OS === 'ios'
                ? 'SIGN IN WITH APPLE REQUIRES AN EAS DEV/APP STORE BUILD (NOT GENERIC EXPO GO).'
                : 'NATIVE SIGN IN WITH APPLE APPEARS AUTOMATICALLY ON IOS DEVICES.'}
            </Text>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 12 },
  heading: {
    fontSize: 16,
    fontWeight: '800',
    color: '#ffffff',
    fontFamily: MONO,
    letterSpacing: 1.5,
  },
  subtext: { fontSize: 11, color: '#fbbf24', fontFamily: MONO },
  activeCard: {
    backgroundColor: '#0a0a0e',
    borderColor: '#f59e0b',
    borderWidth: 2,
    padding: 14,
  },
  activeLabel: { fontSize: 10, fontWeight: '800', color: '#fbbf24', fontFamily: MONO },
  activeName: { fontSize: 16, fontWeight: '800', color: '#ffffff', marginTop: 3, fontFamily: MONO },
  activeMeta: { fontSize: 11, color: '#a1a1aa', marginTop: 2, fontFamily: MONO },
  signOutBtn: { marginTop: 10 },
  signOutText: { fontSize: 11, fontWeight: '800', color: '#ef4444', fontFamily: MONO },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#f59e0b',
    padding: 3,
    gap: 3,
  },
  segmentBtn: { flex: 1, paddingVertical: 8, alignItems: 'center' },
  segmentBtnActive: { backgroundColor: '#f59e0b' },
  segmentText: { fontSize: 11, fontWeight: '700', color: '#a1a1aa', fontFamily: MONO },
  segmentTextActive: { color: '#000000', fontWeight: '800' },
  card: {
    backgroundColor: '#0a0a0e',
    borderWidth: 1,
    borderColor: '#f59e0b',
    padding: 14,
    gap: 10,
  },
  label: { fontSize: 10, fontWeight: '700', color: '#fbbf24', fontFamily: MONO },
  input: {
    borderWidth: 1,
    borderColor: '#52525b',
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontSize: 13,
    color: '#ffffff',
    backgroundColor: '#000000',
    fontFamily: MONO,
  },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  amberBtn: {
    backgroundColor: '#f59e0b',
    borderWidth: 2,
    borderColor: '#ffffff',
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  amberBtnText: { color: '#000000', fontWeight: '800', fontSize: 12, fontFamily: MONO },
  redBtn: {
    backgroundColor: '#dc2626',
    borderWidth: 1,
    borderColor: '#ef4444',
    paddingVertical: 11,
    alignItems: 'center',
  },
  redBtnText: { color: '#ffffff', fontWeight: '800', fontSize: 11, fontFamily: MONO },
  whiteBtn: {
    backgroundColor: '#ffffff',
    borderWidth: 2,
    borderColor: '#f59e0b',
    paddingVertical: 13,
    alignItems: 'center',
  },
  whiteBtnText: { color: '#000000', fontWeight: '800', fontSize: 12, fontFamily: MONO },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: '#f59e0b',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#000000',
  },
  secondaryBtnText: { color: '#fbbf24', fontWeight: '700', fontSize: 11, fontFamily: MONO },
  chip: {
    flex: 1,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#52525b',
    alignItems: 'center',
    backgroundColor: '#000000',
  },
  chipActive: { borderColor: '#f59e0b', backgroundColor: '#f59e0b' },
  chipText: { fontSize: 11, color: '#d4d4d8', fontWeight: '700', fontFamily: MONO },
  chipTextActive: { fontSize: 11, color: '#000000', fontWeight: '800', fontFamily: MONO },
  devOtpBox: {
    borderWidth: 1,
    borderColor: '#f59e0b',
    backgroundColor: '#1a1204',
    padding: 10,
    gap: 4,
  },
  devOtpWarn: { fontSize: 10, fontWeight: '800', color: '#ef4444', fontFamily: MONO },
  devOtpText: { fontSize: 12, fontWeight: '800', color: '#fbbf24', fontFamily: MONO },
  helperText: { fontSize: 11, color: '#a1a1aa', marginTop: 4, fontFamily: MONO },
  errorBox: {
    backgroundColor: '#450a0a',
    borderColor: '#ef4444',
    borderWidth: 1,
    padding: 10,
  },
  errorText: { fontSize: 11, color: '#fca5a5', fontFamily: MONO },
});
