import * as FileSystem from 'expo-file-system/legacy';
import type { GeoLocation, KmcDepartmentCode, Severity } from '@civicly/shared';

export interface MobileOfflineReport {
  id: string;
  createdAt: string;
  imageBase64: string;
  location?: GeoLocation;
  title?: string;
  description?: string;
  departmentCode?: KmcDepartmentCode;
  complaintSubcategory?: string;
  severity?: Severity;
}

const QUEUE_FILE = `${FileSystem.documentDirectory ?? ''}civicly-offline-queue.json`;

export async function listMobileOfflineQueue(): Promise<MobileOfflineReport[]> {
  if (!FileSystem.documentDirectory) return [];
  try {
    const info = await FileSystem.getInfoAsync(QUEUE_FILE);
    if (!info.exists) return [];
    const raw = await FileSystem.readAsStringAsync(QUEUE_FILE);
    return JSON.parse(raw) as MobileOfflineReport[];
  } catch {
    return [];
  }
}

export async function enqueueMobileOfflineReport(
  item: Omit<MobileOfflineReport, 'id' | 'createdAt'>,
): Promise<MobileOfflineReport> {
  const existing = await listMobileOfflineQueue();
  const next: MobileOfflineReport = {
    ...item,
    id: `mob_off_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  };
  if (FileSystem.documentDirectory) {
    await FileSystem.writeAsStringAsync(QUEUE_FILE, JSON.stringify([next, ...existing]));
  }
  return next;
}

export async function removeMobileOfflineReport(id: string): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  const existing = await listMobileOfflineQueue();
  const filtered = existing.filter((item) => item.id !== id);
  await FileSystem.writeAsStringAsync(QUEUE_FILE, JSON.stringify(filtered));
}
