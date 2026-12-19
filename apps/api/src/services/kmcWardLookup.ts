import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBoroughByWard, type KmcBoroughInfo } from '@civicpulse/shared';

interface KmcWardPolygonEntry {
  ward: number;
  bbox: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
  centroid: [number, number]; // [lng, lat]
  polygons: number[][][][]; // MultiPolygon: array of polygons, each array of rings ([outer, ...holes])
}

let cachedWards: KmcWardPolygonEntry[] | null = null;

function loadKmcWardPolygons(): KmcWardPolygonEntry[] {
  if (cachedWards) return cachedWards;

  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, '../data/kmc-wards.json'),
    path.resolve(currentDir, '../../src/data/kmc-wards.json'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      cachedWards = JSON.parse(fs.readFileSync(candidate, 'utf8')) as KmcWardPolygonEntry[];
      return cachedWards;
    }
  }

  cachedWards = [];
  return cachedWards;
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi || Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lng: number, lat: number, rings: number[][][]): boolean {
  if (rings.length === 0 || !pointInRing(lng, lat, rings[0])) {
    return false;
  }
  // Check interior holes
  for (let i = 1; i < rings.length; i += 1) {
    if (pointInRing(lng, lat, rings[i])) {
      return false;
    }
  }
  return true;
}

export interface KmcWardLookupResult {
  wardNumber: number;
  borough: KmcBoroughInfo;
  withinKmcLimits: boolean;
  source: 'polygon' | 'nearest_ward';
  distanceKm: number;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Exact point-in-polygon lookup across all 144 KMC Ward polygons.
 * Falls back to the nearest KMC ward centroid if the coordinate lies just
 * outside KMC municipal boundaries (e.g. Salt Lake / Howrah / Dum Dum).
 */
export function lookupExactKmcWard(latitude: number, longitude: number): KmcWardLookupResult {
  const wards = loadKmcWardPolygons();

  for (const entry of wards) {
    const [minLng, minLat, maxLng, maxLat] = entry.bbox;
    if (longitude < minLng || longitude > maxLng || latitude < minLat || latitude > maxLat) {
      continue;
    }
    for (const poly of entry.polygons) {
      if (pointInPolygon(longitude, latitude, poly)) {
        return {
          wardNumber: entry.ward,
          borough: findBoroughByWard(entry.ward),
          withinKmcLimits: true,
          source: 'polygon',
          distanceKm: 0,
        };
      }
    }
  }

  // Fallback: nearest KMC ward centroid
  let nearestWard = 46;
  let bestDistKm = Number.POSITIVE_INFINITY;
  for (const entry of wards) {
    const d = haversineKm(latitude, longitude, entry.centroid[1], entry.centroid[0]);
    if (d < bestDistKm) {
      bestDistKm = d;
      nearestWard = entry.ward;
    }
  }

  return {
    wardNumber: nearestWard,
    borough: findBoroughByWard(nearestWard),
    withinKmcLimits: bestDistKm <= 0.35,
    source: 'nearest_ward',
    distanceKm: Number(bestDistKm.toFixed(2)),
  };
}
