import React from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { GrievanceRecord } from '@civicpulse/shared';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

interface HistoryScreenProps {
  items: GrievanceRecord[];
}

export function HistoryScreen({ items }: HistoryScreenProps) {
  if (items.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyTitle}>NO TRANSMISSIONS LOGGED</Text>
        <Text style={styles.emptyBody}>
          CAPTURE A CIVIC ISSUE FROM [01] SNAP TO FILE YOUR FIRST KOLKATA GRIEVANCE.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {items.map((item) => (
        <View key={item.id} style={styles.card}>
          <View style={styles.headerRow}>
            <Text style={styles.ref}>{item.trackingNumber}</Text>
            <Text style={styles.badge}>{item.status.replace(/_/g, ' ')}</Text>
          </View>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.street}>
            {item.location.streetAddress || item.kmcPayload.communicationAddress}
          </Text>
          <Text style={styles.meta}>
            GPS: {item.location.latitude.toFixed(5)}, {item.location.longitude.toFixed(5)} // WARD{' '}
            {item.kmcPayload.wardNo} ({item.kmcPayload.borough})
          </Text>
          <Text style={styles.meta}>ALIAS: {item.reporterDisplayName}</Text>
          <Pressable
            style={styles.waBtn}
            onPress={() => void Linking.openURL(item.whatsappDeepLink)}
          >
            <Text style={styles.waBtnText}>RELAY TO KMC WHATSAPP (PHOTO + GPS)</Text>
          </Pressable>
          {item.mailtoFallbackUrl && (
            <Pressable
              style={styles.mailBtn}
              onPress={() => void Linking.openURL(item.mailtoFallbackUrl!)}
            >
              <Text style={styles.mailBtnText}>SEND VIA EMAIL APP</Text>
            </Pressable>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 12 },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 8 },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: '#fbbf24', fontFamily: MONO },
  emptyBody: { fontSize: 11, color: '#a1a1aa', textAlign: 'center', fontFamily: MONO },
  card: {
    backgroundColor: '#0a0a0e',
    padding: 14,
    borderWidth: 1,
    borderColor: '#f59e0b',
    gap: 4,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ref: { fontSize: 12, fontWeight: '800', color: '#fbbf24', fontFamily: MONO },
  badge: {
    fontSize: 9,
    fontWeight: '800',
    color: '#fca5a5',
    backgroundColor: '#450a0a',
    borderWidth: 1,
    borderColor: '#ef4444',
    paddingHorizontal: 6,
    paddingVertical: 2,
    textTransform: 'uppercase',
    fontFamily: MONO,
  },
  title: { fontSize: 14, fontWeight: '700', color: '#ffffff', marginTop: 3, fontFamily: MONO },
  street: { fontSize: 11, color: '#fbbf24', fontFamily: MONO },
  meta: { fontSize: 10, color: '#a1a1aa', fontFamily: MONO },
  waBtn: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#f59e0b',
    backgroundColor: '#000000',
    paddingVertical: 9,
    alignItems: 'center',
  },
  waBtnText: { fontSize: 11, fontWeight: '800', color: '#fbbf24', fontFamily: MONO },
  mailBtn: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: '#ef4444',
    backgroundColor: '#450a0a',
    paddingVertical: 8,
    alignItems: 'center',
  },
  mailBtnText: { fontSize: 10, fontWeight: '800', color: '#fca5a5', fontFamily: MONO },
});
