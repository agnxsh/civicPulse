import {
  findBoroughByWard,
  type GeoLocation,
} from '@civicpulse/shared';
import { lookupExactKmcWard } from './kmcWardLookup.js';

interface NominatimAddress {
  house_number?: string;
  building?: string;
  amenity?: string;
  shop?: string;
  office?: string;
  tourism?: string;
  leisure?: string;
  railway?: string;
  public_building?: string;
  road?: string;
  pedestrian?: string;
  footway?: string;
  residential?: string;
  neighbourhood?: string;
  quarter?: string;
  suburb?: string;
  city_district?: string;
  city?: string;
  town?: string;
  postcode?: string;
}

interface NominatimResponse {
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: NominatimAddress;
}

function extractOsmWardNumber(addr?: NominatimAddress): number | undefined {
  if (!addr) return undefined;
  const fields = [addr.quarter, addr.suburb, addr.city_district, addr.neighbourhood];
  for (const value of fields) {
    if (!value) continue;
    const match = value.match(/\bward\s*(?:no\.?\s*)?(\d{1,3})\b/i);
    if (match) {
      const num = Number.parseInt(match[1], 10);
      if (num >= 1 && num <= 144) return num;
    }
  }
  return undefined;
}

function formatPremisesAndLandmark(
  data: NominatimResponse,
  wardNumber: number,
  withinKmcLimits: boolean,
): { landmark: string; locality: string; addressText: string; pincode?: string } {
  const addr = data.address ?? {};
  const poi =
    data.name ||
    addr.amenity ||
    addr.building ||
    addr.shop ||
    addr.office ||
    addr.tourism ||
    addr.leisure ||
    addr.railway ||
    addr.public_building;

  const road = addr.road || addr.pedestrian || addr.footway || addr.residential;
  const rawLocality =
    addr.neighbourhood ||
    addr.suburb ||
    addr.quarter ||
    addr.city_district ||
    addr.city ||
    addr.town ||
    'Kolkata';
  // Avoid duplicating "Ward 68" inside locality string if we already display ward separately
  const locality = rawLocality.replace(/^Ward\s*\d+\s*,?\s*/i, '').trim() || 'Kolkata';
  const pincode = addr.postcode && /^\d{6}$/.test(addr.postcode) ? addr.postcode : undefined;

  const premisesParts: string[] = [];
  if (addr.house_number && road) {
    premisesParts.push(`${addr.house_number}, ${road}`);
  } else if (poi && road && poi.toLowerCase() !== road.toLowerCase()) {
    premisesParts.push(`Near ${poi}, ${road}`);
  } else if (poi) {
    premisesParts.push(`Near ${poi}`);
  } else if (road) {
    premisesParts.push(road);
  }

  if (locality && !premisesParts.some((p) => p.toLowerCase().includes(locality.toLowerCase()))) {
    premisesParts.push(locality);
  }

  const landmark =
    premisesParts.join(', ') ||
    data.display_name?.split(',').slice(0, 3).join(',').trim() ||
    `Near ${locality}, Ward ${wardNumber}`;

  const addressParts = [
    landmark,
    withinKmcLimits ? `Ward ${wardNumber}, Kolkata` : addr.city || addr.town || 'Kolkata',
    pincode ? `West Bengal - ${pincode}` : 'West Bengal',
  ].filter(Boolean);

  return {
    landmark,
    locality,
    addressText: data.display_name || addressParts.join(', '),
    pincode,
  };
}

/**
 * Resolves exact KMC Ward (1-144) via polygon point-in-polygon geometry AND fetches
 * premises/street/landmark details via OpenStreetMap Nominatim (zoom=18).
 */
export async function enrichKolkataLocation(raw?: GeoLocation): Promise<GeoLocation> {
  const latitude = raw?.latitude ?? 22.5656;
  const longitude = raw?.longitude ?? 88.3516;

  const polyMatch = lookupExactKmcWard(latitude, longitude);
  let nominatimData: NominatimResponse | null = null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'CivicPulseKolkata/0.1 (https://github.com/civicpulse-kolkata)',
        'Accept-Language': 'en',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (resp.ok) {
      nominatimData = (await resp.json()) as NominatimResponse;
    }
  } catch {
    // Network unreachable or Nominatim throttled; continue with exact ward polygon match.
  }

  const osmWard = extractOsmWardNumber(nominatimData?.address);
  let wardNumber: number;
  let wardMatchSource: GeoLocation['wardMatchSource'];

  if (raw?.wardNumber) {
    wardNumber = raw.wardNumber;
    wardMatchSource = raw.wardMatchSource ?? 'manual';
  } else if (polyMatch.source === 'polygon') {
    wardNumber = polyMatch.wardNumber;
    wardMatchSource = 'polygon';
  } else if (osmWard) {
    wardNumber = osmWard;
    wardMatchSource = 'osm_tag';
  } else {
    wardNumber = polyMatch.wardNumber;
    wardMatchSource = 'nearest_ward';
  }

  const borough = findBoroughByWard(wardNumber);
  const formatted = nominatimData
    ? formatPremisesAndLandmark(nominatimData, wardNumber, polyMatch.withinKmcLimits)
    : null;

  const locality = raw?.locality || formatted?.locality || `Ward ${wardNumber}, Kolkata`;
  const pincode = raw?.pincode || formatted?.pincode;
  const landmark =
    raw?.landmark ||
    formatted?.landmark ||
    `Ward ${wardNumber}, Borough ${borough.roman}, Kolkata (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`;
  const addressText =
    raw?.addressText ||
    formatted?.addressText ||
    `${landmark}${pincode ? ` - ${pincode}` : ''}`;

  return {
    latitude,
    longitude,
    accuracyMeters: raw?.accuracyMeters,
    addressText,
    landmark,
    locality,
    pincode,
    wardNumber,
    boroughRoman: borough.roman,
    wardMatchSource,
    withinKmcLimits: polyMatch.withinKmcLimits,
  };
}

/**
 * Forward-geocodes a Kolkata street/landmark query (helpful when browser GPS is
 * blocked over HTTP or when reporting an issue from a saved photo).
 */
export async function searchKolkataLocations(query: string): Promise<GeoLocation[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  const searchQuery = /kolkata|calcutta/i.test(trimmed) ? trimmed : `${trimmed}, Kolkata, West Bengal`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(searchQuery)}&addressdetails=1&limit=5&countrycodes=in`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'CivicPulseKolkata/0.1 (https://github.com/civicpulse-kolkata)',
        'Accept-Language': 'en',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!resp.ok) return [];

    const items = (await resp.json()) as NominatimResponse[];
    return items
      .filter((item) => item.lat && item.lon)
      .map((item) => {
        const lat = Number.parseFloat(item.lat!);
        const lng = Number.parseFloat(item.lon!);
        const polyMatch = lookupExactKmcWard(lat, lng);
        const osmWard = extractOsmWardNumber(item.address);
        const wardNumber = polyMatch.source === 'polygon' ? polyMatch.wardNumber : (osmWard ?? polyMatch.wardNumber);
        const borough = findBoroughByWard(wardNumber);
        const formatted = formatPremisesAndLandmark(item, wardNumber, polyMatch.withinKmcLimits);
        return {
          latitude: lat,
          longitude: lng,
          addressText: formatted.addressText,
          landmark: formatted.landmark,
          locality: formatted.locality,
          pincode: formatted.pincode,
          wardNumber,
          boroughRoman: borough.roman,
          wardMatchSource: polyMatch.source === 'polygon' ? 'polygon' : osmWard ? 'osm_tag' : 'nearest_ward',
          withinKmcLimits: polyMatch.withinKmcLimits,
        };
      });
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
