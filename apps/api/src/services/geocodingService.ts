import {
  CIVIC_JURISDICTIONS,
  detectCivicJurisdiction,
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
  state?: string;
  postcode?: string;
}

interface NominatimResponse {
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: NominatimAddress;
}

interface PhotonResponse {
  features?: Array<{
    properties?: {
      name?: string;
      housenumber?: string;
      street?: string;
      district?: string;
      locality?: string;
      city?: string;
      state?: string;
      postcode?: string;
    };
  }>;
}

interface BigDataCloudResponse {
  locality?: string;
  city?: string;
  principalSubdivision?: string;
  postcode?: string;
  localityInfo?: {
    informative?: Array<{ name?: string; description?: string; order?: number }>;
  };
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

function dedupeJoin(parts: Array<string | undefined>): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out.join(', ');
}

function formatPremisesAndStreetAddress(
  data: NominatimResponse,
  wardNumber: number,
  withinKmcLimits: boolean,
): { streetAddress: string; landmark: string; locality: string; addressText: string; pincode?: string } {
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
  const locality = rawLocality.replace(/^Ward\s*\d+\s*,?\s*/i, '').trim() || 'Kolkata';
  const city = addr.city || addr.town || 'Kolkata';
  const state = addr.state || 'West Bengal';
  const pincode = addr.postcode && /^\d{6}$/.test(addr.postcode) ? addr.postcode : undefined;

  const streetLine =
    addr.house_number && road
      ? `${addr.house_number}, ${road}`
      : road || (poi && poi.toLowerCase() !== locality.toLowerCase() ? poi : undefined);

  const landmark =
    dedupeJoin([
      poi && (!road || poi.toLowerCase() !== road.toLowerCase()) ? `Near ${poi}` : undefined,
      addr.house_number && road ? `${addr.house_number}, ${road}` : road,
      locality,
    ]) ||
    data.display_name?.split(',').slice(0, 3).join(',').trim() ||
    `Near ${locality}, Ward ${wardNumber}`;

  const streetAddress =
    dedupeJoin([
      streetLine,
      poi && streetLine && !streetLine.toLowerCase().includes(poi.toLowerCase()) ? poi : undefined,
      locality,
      withinKmcLimits ? `Ward ${wardNumber}` : undefined,
      city,
      pincode ? `${state} ${pincode}` : state,
    ]) ||
    data.display_name ||
    `${landmark}, ${city}`;

  return {
    streetAddress,
    landmark,
    locality,
    addressText: data.display_name || streetAddress,
    pincode,
  };
}

async function fetchNominatimReverse(lat: number, lng: number): Promise<NominatimResponse | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'CivicPulseKolkata/0.2 (https://github.com/agnxsh/civicPulse)',
        'Accept-Language': 'en',
      },
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    return (await resp.json()) as NominatimResponse;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchPhotonReverse(lat: number, lng: number): Promise<NominatimResponse | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=en`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'CivicPulseKolkata/0.2' },
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as PhotonResponse;
    const props = data.features?.[0]?.properties;
    if (!props) return null;
    return {
      name: props.name,
      address: {
        house_number: props.housenumber,
        road: props.street,
        suburb: props.district || props.locality,
        city: props.city || 'Kolkata',
        state: props.state || 'West Bengal',
        postcode: props.postcode,
      },
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchBigDataCloudReverse(lat: number, lng: number): Promise<NominatimResponse | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`;
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return null;
    const data = (await resp.json()) as BigDataCloudResponse;
    return {
      address: {
        suburb: data.locality,
        city: data.city || 'Kolkata',
        state: data.principalSubdivision || 'West Bengal',
        postcode: data.postcode,
      },
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Resolves exact KMC Ward (1-144) via polygon point-in-polygon geometry AND resolves
 * exact street-level address via Nominatim -> Photon -> BigDataCloud fallback chain,
 * preserving native OS street address details when supplied by iOS/Android clients.
 */
export async function enrichKolkataLocation(raw?: GeoLocation): Promise<GeoLocation> {
  const latitude = raw?.latitude ?? 22.5656;
  const longitude = raw?.longitude ?? 88.3516;

  const polyMatch = lookupExactKmcWard(latitude, longitude);
  let reverseData = await fetchNominatimReverse(latitude, longitude);

  // If Nominatim failed or returned no street/road name, try Photon for exact street name
  if (!reverseData || (!reverseData.address?.road && !reverseData.address?.house_number)) {
    const photon = await fetchPhotonReverse(latitude, longitude);
    if (photon) {
      reverseData = reverseData
        ? {
            ...reverseData,
            name: reverseData.name || photon.name,
            address: {
              ...photon.address,
              ...reverseData.address,
              road: reverseData.address?.road || photon.address?.road,
              house_number: reverseData.address?.house_number || photon.address?.house_number,
            },
          }
        : photon;
    }
  }

  if (!reverseData) {
    reverseData = await fetchBigDataCloudReverse(latitude, longitude);
  }

  const osmWard = extractOsmWardNumber(reverseData?.address);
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
  const formatted = reverseData
    ? formatPremisesAndStreetAddress(reverseData, wardNumber, polyMatch.withinKmcLimits)
    : null;

  const locality = raw?.locality || formatted?.locality || `Ward ${wardNumber}, Kolkata`;
  const pincode = raw?.pincode || formatted?.pincode;
  const streetAddress =
    raw?.streetAddress ||
    formatted?.streetAddress ||
    `Ward ${wardNumber}, Borough ${borough.roman}, ${locality}${pincode ? ` - ${pincode}` : ''}`;
  const landmark =
    raw?.landmark ||
    formatted?.landmark ||
    streetAddress;
  const addressText =
    raw?.addressText ||
    formatted?.addressText ||
    streetAddress;

  const jurisdictionCode =
    raw?.jurisdictionCode ??
    detectCivicJurisdiction({
      latitude,
      longitude,
      withinKmcLimits: polyMatch.withinKmcLimits,
      addressText,
      locality,
      pincode,
    });
  const jurisdiction = CIVIC_JURISDICTIONS[jurisdictionCode];

  return {
    latitude,
    longitude,
    accuracyMeters: raw?.accuracyMeters,
    streetAddress,
    addressText,
    landmark,
    locality,
    pincode,
    wardNumber,
    boroughRoman: borough.roman,
    wardMatchSource,
    withinKmcLimits: polyMatch.withinKmcLimits,
    jurisdictionCode,
    jurisdictionName: jurisdiction.name,
  };
}

/**
 * Forward-geocodes a Greater Kolkata (KMC, Bidhannagar, New Town, North/South 24 Parganas) street/landmark query.
 */
export async function searchKolkataLocations(query: string): Promise<GeoLocation[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  const hasRegion =
    /kolkata|calcutta|salt\s*lake|bidhannagar|new\s*town|howrah|haora|shibpur|bally|liluah|belur|santragachi|uluberia|24\s*parganas|barasat|barrackpore|dum\s*dum|sonarpur|baruipur|maheshtala|budge\s*budge|west\s*bengal/i.test(
      trimmed,
    );
  const searchQuery = hasRegion
    ? `${trimmed}, West Bengal`
    : `${trimmed}, Kolkata, West Bengal`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(searchQuery)}&addressdetails=1&limit=5&countrycodes=in`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'CivicPulseKolkata/0.2 (https://github.com/agnxsh/civicPulse)',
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
        const wardNumber =
          polyMatch.source === 'polygon' ? polyMatch.wardNumber : (osmWard ?? polyMatch.wardNumber);
        const borough = findBoroughByWard(wardNumber);
        const formatted = formatPremisesAndStreetAddress(item, wardNumber, polyMatch.withinKmcLimits);
        const jurisdictionCode = detectCivicJurisdiction({
          latitude: lat,
          longitude: lng,
          withinKmcLimits: polyMatch.withinKmcLimits,
          addressText: formatted.addressText,
          locality: formatted.locality,
          pincode: formatted.pincode,
        });
        const jurisdiction = CIVIC_JURISDICTIONS[jurisdictionCode];
        return {
          latitude: lat,
          longitude: lng,
          streetAddress: formatted.streetAddress,
          addressText: formatted.addressText,
          landmark: formatted.landmark,
          locality: formatted.locality,
          pincode: formatted.pincode,
          wardNumber,
          boroughRoman: borough.roman,
          wardMatchSource:
            polyMatch.source === 'polygon' ? 'polygon' : osmWard ? 'osm_tag' : 'nearest_ward',
          withinKmcLimits: polyMatch.withinKmcLimits,
          jurisdictionCode,
          jurisdictionName: jurisdiction.name,
        };
      });
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
