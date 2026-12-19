import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { AuthSession, GrievanceRecord } from '@civicpulse/shared';
import { loadStoredSession, mobileApiClient } from './lib/api';
import { AuthScreen } from './screens/AuthScreen';
import { CaptureReportScreen } from './screens/CaptureReportScreen';
import { HistoryScreen } from './screens/HistoryScreen';

type Tab = 'capture' | 'history' | 'account';
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export default function App() {
  const [tab, setTab] = useState<Tab>('capture');
  const [session, setSession] = useState<AuthSession | null>(null);
  const [history, setHistory] = useState<GrievanceRecord[]>([]);

  useEffect(() => {
    loadStoredSession().then((stored) => {
      if (stored) {
        setSession(stored);
        mobileApiClient
          .listMyGrievances()
          .then((res) => setHistory(res.items))
          .catch(() => {});
      }
    });
  }, []);

  const handleSessionChange = (next: AuthSession | null) => {
    setSession(next);
    if (next) {
      mobileApiClient
        .listMyGrievances()
        .then((res) => setHistory(res.items))
        .catch(() => {});
    } else {
      setHistory([]);
    }
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="light" />
        <View style={styles.header}>
          <View>
            <View style={styles.titleRow}>
              <Text style={styles.headerTitle}>CIVICPULSE // KOL</Text>
              <Text style={styles.liveTag}>LIVE</Text>
            </View>
            <Text style={styles.headerSub}>
              {session
                ? `${session.user.displayName.toUpperCase()} [${session.user.provider.toUpperCase()}]`
                : 'GUEST ALIAS READY // KMC 144-WARD'}
            </Text>
          </View>
          <Pressable style={styles.identityBtn} onPress={() => setTab('account')}>
            <Text style={styles.identityBtnText}>{session ? 'ID' : 'AUTH'}</Text>
          </Pressable>
        </View>

        <View style={styles.body}>
          {tab === 'capture' && (
            <CaptureReportScreen
              session={session}
              onSubmitted={(record) => setHistory((prev) => [record, ...prev])}
            />
          )}
          {tab === 'history' && <HistoryScreen items={history} />}
          {tab === 'account' && (
            <AuthScreen session={session} onSessionChange={handleSessionChange} />
          )}
        </View>

        <View style={styles.tabBar}>
          {(
            [
              ['capture', '[01] SNAP'],
              ['history', `[02] LOGS (${history.length})`],
              ['account', '[03] AUTH'],
            ] as const
          ).map(([id, label]) => (
            <Pressable
              key={id}
              onPress={() => setTab(id)}
              style={[
                styles.tabItem,
                tab === id && (id === 'history' ? styles.tabItemRed : styles.tabItemAmber),
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  tab === id && (id === 'history' ? styles.tabTextWhite : styles.tabTextBlack),
                ]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            Made with love in 🇮🇳 by <Text style={styles.footerBrand}>Torsion Labs</Text>.
          </Text>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#050507' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#09090d',
    borderBottomWidth: 2,
    borderBottomColor: '#f59e0b',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ffffff',
    fontFamily: MONO,
    letterSpacing: 1.5,
  },
  liveTag: {
    borderWidth: 1,
    borderColor: '#ef4444',
    backgroundColor: '#450a0a',
    color: '#fca5a5',
    fontSize: 9,
    fontWeight: '800',
    fontFamily: MONO,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  headerSub: { fontSize: 10, color: '#fbbf24', fontFamily: MONO, marginTop: 2 },
  identityBtn: {
    backgroundColor: '#f59e0b',
    borderWidth: 1,
    borderColor: '#ffffff',
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  identityBtnText: {
    color: '#000000',
    fontSize: 11,
    fontWeight: '800',
    fontFamily: MONO,
    letterSpacing: 1,
  },
  body: { flex: 1, backgroundColor: '#050507' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#09090d',
    borderTopWidth: 1,
    borderTopColor: '#f59e0b',
    padding: 6,
    gap: 6,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#27272a',
    backgroundColor: '#050507',
  },
  tabItemAmber: { backgroundColor: '#f59e0b', borderColor: '#fbbf24' },
  tabItemRed: { backgroundColor: '#dc2626', borderColor: '#ef4444' },
  tabText: { fontSize: 11, fontWeight: '700', color: '#d4d4d8', fontFamily: MONO },
  tabTextBlack: { color: '#000000', fontWeight: '800' },
  tabTextWhite: { color: '#ffffff', fontWeight: '800' },
  footer: {
    backgroundColor: '#000000',
    borderTopWidth: 1,
    borderTopColor: '#27272a',
    paddingVertical: 6,
    alignItems: 'center',
  },
  footerText: { fontSize: 10, color: '#ffffff', fontFamily: MONO },
  footerBrand: { color: '#fbbf24', fontWeight: '800' },
});
