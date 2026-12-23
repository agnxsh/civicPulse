import type { CivicJurisdictionCode, KmcDepartmentCode } from './types.js';

export interface CivicJurisdictionInfo {
  code: CivicJurisdictionCode;
  shortName: string;
  name: string;
  regionLabel: string;
  portalUrl: string;
  secondaryPortalUrl?: string;
  emails: string[];
  helpline?: string;
  whatsappNumber?: string;
  whatsappDisplay?: string;
  officeAddress: string;
  hasWards: boolean;
  maxWard?: number;
}

export const CIVIC_JURISDICTIONS: Record<CivicJurisdictionCode, CivicJurisdictionInfo> = {
  KMC: {
    code: 'KMC',
    shortName: 'Kolkata (KMC)',
    name: 'Kolkata Municipal Corporation (KMC)',
    regionLabel: 'Kolkata',
    portalUrl: 'https://kmc.wb.gov.in',
    secondaryPortalUrl: 'https://www.kmcgov.in',
    emails: ['mc@kmcgov.in'],
    helpline: '1800-345-3375',
    whatsappNumber: '918335988888',
    whatsappDisplay: '+91 83359 88888',
    officeAddress: '5, S.N. Banerjee Road, Kolkata - 700013',
    hasWards: true,
    maxWard: 144,
  },
  BMC: {
    code: 'BMC',
    shortName: 'Bidhannagar (BMC)',
    name: 'Bidhannagar Municipal Corporation (BMC)',
    regionLabel: 'Bidhannagar / Salt Lake',
    portalUrl: 'https://bmcwbgov.in',
    secondaryPortalUrl: 'https://wbgrievance.gov.in',
    emails: ['bidhannagar.corporation@gmail.com'],
    helpline: '06292234126',
    whatsappNumber: '916292234126',
    whatsappDisplay: '+91 62922 34126',
    officeAddress: 'Poura Bhawan, FD-415A, Sector III, Salt Lake, Kolkata - 700106',
    hasWards: true,
    maxWard: 41,
  },
  NKDA: {
    code: 'NKDA',
    shortName: 'New Town (NKDA)',
    name: 'New Town Kolkata Development Authority (NKDA)',
    regionLabel: 'New Town',
    portalUrl: 'https://www.nkdamar.org',
    secondaryPortalUrl: 'https://wbgrievance.gov.in',
    emails: ['helpdesk@nkda.in', 'support@nkda.in'],
    helpline: '1800-345-1571',
    officeAddress: '03, Major Arterial Road, New Town, Kolkata - 700156',
    hasWards: false,
  },
  HMC: {
    code: 'HMC',
    shortName: 'Howrah (HMC / DM)',
    name: 'Howrah Municipal Corporation (HMC) & Howrah District',
    regionLabel: 'Howrah',
    portalUrl: 'https://www.myhmc.in',
    secondaryPortalUrl: 'https://howrah.gov.in',
    emails: ['citizen.care@myhmc.in', 'grievance.hmc@gmail.com', 'dm-how-wb@nic.in'],
    helpline: '1800-121-500000',
    whatsappNumber: '916292232868',
    whatsappDisplay: '+91 62922 32868',
    officeAddress: '4, Mahatma Gandhi Road, Howrah - 711101',
    hasWards: true,
    maxWard: 66,
  },
  NORTH_24_PGS: {
    code: 'NORTH_24_PGS',
    shortName: 'North 24 Parganas',
    name: 'North 24 Parganas District Administration',
    regionLabel: 'North 24 Parganas',
    portalUrl: 'https://north24parganas.gov.in',
    secondaryPortalUrl: 'https://wbgrievance.gov.in',
    emails: ['dm-bar-wb@nic.in'],
    helpline: '033-2584-6200',
    officeAddress: 'Office of the District Magistrate, Barasat, North 24 Parganas - 700124',
    hasWards: false,
  },
  SOUTH_24_PGS: {
    code: 'SOUTH_24_PGS',
    shortName: 'South 24 Parganas',
    name: 'South 24 Parganas District Administration',
    regionLabel: 'South 24 Parganas',
    portalUrl: 'https://s24pgs.gov.in',
    secondaryPortalUrl: 'https://wbgrievance.gov.in',
    emails: ['dm-ali@nic.in', 'gens24pgs@gmail.com'],
    helpline: '033-2479-3713',
    officeAddress: 'Office of the District Magistrate, Alipore, South 24 Parganas - 700027',
    hasWards: false,
  },
};

export interface KmcBoroughInfo {
  number: number;
  roman: string;
  wards: number[];
  officeAddress: string;
  civilEngineerEmail: string;
  buildingEngineerEmail?: string;
}

export interface KmcDepartmentInfo {
  code: KmcDepartmentCode;
  name: string;
  kmcPortalLabel: string;
  authority: 'KMC' | 'Kolkata Police' | 'CESC / WBSEDCL';
  primaryEmail: string;
  subcategories: string[];
  keywords: string[];
}

export const KOLKATA_CIVIC_CONTACTS = {
  kmcMainPortal: 'https://www.kmcgov.in',
  kmcGrievancePortal: 'https://kmc.wb.gov.in',
  kmcMunicipalCommissionerEmail: 'mc@kmcgov.in',
  kmcWhatsAppHelpdesk: '918335988888',
  kmcWhatsAppDisplay: '+91 83359 88888',
  kmcWhatsAppChatbot: '+91 83359 99111',
  kmcTollFreeHelpline: '1800-345-3375',
  kmcCallCentre: '033-2226-9909',
  kmcControlRoom24x7: '033-2286-1212',
} as const;

export const KMC_BOROUGHS: KmcBoroughInfo[] = [
  {
    number: 1,
    roman: 'I',
    wards: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    officeAddress: '10, B.T. Road, Kolkata - 700002',
    civilEngineerEmail: 'eec_bri@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_1@kmcgov.in',
  },
  {
    number: 2,
    roman: 'II',
    wards: [10, 11, 12, 15, 16, 17, 18, 19, 20],
    officeAddress: '79, Bidhan Sarani, Kolkata - 700006',
    civilEngineerEmail: 'eec_brii@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_2@kmcgov.in',
  },
  {
    number: 3,
    roman: 'III',
    wards: [13, 14, 29, 30, 31, 32, 33, 34, 35],
    officeAddress: '109, Narkeldanga Main Road, Kolkata - 700054',
    civilEngineerEmail: 'eec_briii@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_3@kmcgov.in',
  },
  {
    number: 4,
    roman: 'IV',
    wards: [21, 22, 23, 24, 25, 26, 27, 28, 38, 39],
    officeAddress: '213B, C.R. Avenue, Kolkata - 700006',
    civilEngineerEmail: 'eec_briv@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_4@kmcgov.in',
  },
  {
    number: 5,
    roman: 'V',
    wards: [36, 37, 40, 41, 42, 43, 44, 45, 48, 49, 50],
    officeAddress: '22, Surya Sen Street, Kolkata - 700012',
    civilEngineerEmail: 'eec_brv@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_5@kmcgov.in',
  },
  {
    number: 6,
    roman: 'VI',
    wards: [46, 47, 51, 52, 53, 54, 55, 60, 61, 62],
    officeAddress: '5, S.N. Banerjee Road / 1, Hogg Street, Kolkata - 700013',
    civilEngineerEmail: 'eec_brvi@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_6@kmcgov.in',
  },
  {
    number: 7,
    roman: 'VII',
    wards: [56, 57, 58, 59, 63, 64, 65, 66, 67],
    officeAddress: '9/1A, A.J.C. Bose Road, Kolkata - 700017',
    civilEngineerEmail: 'eec_brvii@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_7@kmcgov.in',
  },
  {
    number: 8,
    roman: 'VIII',
    wards: [68, 69, 70, 72, 83, 84, 85, 86, 87, 88, 90],
    officeAddress: '172/5, Rashbehari Avenue, Kolkata - 700029',
    civilEngineerEmail: 'eec_brviii@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_8@kmcgov.in',
  },
  {
    number: 9,
    roman: 'IX',
    wards: [71, 73, 74, 75, 76, 77, 78, 79, 80, 82],
    officeAddress: '11, Belvedere Road, Kolkata - 700027',
    civilEngineerEmail: 'eec_brix@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_9@kmcgov.in',
  },
  {
    number: 10,
    roman: 'X',
    wards: [81, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100],
    officeAddress: '28, Prince Anwar Shah Road, Kolkata - 700033',
    civilEngineerEmail: 'eec_brx@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_10@kmcgov.in',
  },
  {
    number: 11,
    roman: 'XI',
    wards: [103, 104, 110, 111, 112, 113, 114],
    officeAddress: 'Baghajatin Market Complex, Kolkata - 700086',
    civilEngineerEmail: 'eec_brxi@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_11@kmcgov.in',
  },
  {
    number: 12,
    roman: 'XII',
    wards: [101, 102, 105, 106, 107, 108, 109],
    officeAddress: 'Santoshpur Market Complex, Kolkata - 700075',
    civilEngineerEmail: 'eec_brxii@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_12@kmcgov.in',
  },
  {
    number: 13,
    roman: 'XIII',
    wards: [115, 116, 117, 118, 119, 120, 122],
    officeAddress: '516, Diamond Harbour Road, Kolkata - 700034',
    civilEngineerEmail: 'eec_brxiii@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_13@kmcgov.in',
  },
  {
    number: 14,
    roman: 'XIV',
    wards: [121, 127, 128, 129, 130, 131, 132],
    officeAddress: '516, Diamond Harbour Road, Kolkata - 700034',
    civilEngineerEmail: 'eec_brxiv@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_14@kmcgov.in',
  },
  {
    number: 15,
    roman: 'XV',
    wards: [133, 134, 135, 136, 137, 138, 139, 140, 141],
    officeAddress: 'E/3, Circular Garden Reach Road, Kolkata - 700024',
    civilEngineerEmail: 'eec_brxv@kmcgov.in',
    buildingEngineerEmail: 'ee_bldg_15@kmcgov.in',
  },
  {
    number: 16,
    roman: 'XVI',
    wards: [123, 124, 125, 126, 142, 143, 144],
    officeAddress: 'Diamond Park, Joka, Kolkata - 700104',
    civilEngineerEmail: 'eec_brxvi@kmcgov.in',
  },
];

export const KMC_DEPARTMENTS: Record<KmcDepartmentCode, KmcDepartmentInfo> = {
  SWM: {
    code: 'SWM',
    name: 'Solid Waste Management',
    kmcPortalLabel: 'Solid Waste Management (SWM)',
    authority: 'KMC',
    primaryEmail: 'mc@kmcgov.in',
    subcategories: [
      'Overflowing Garbage Vat / Compactor',
      'Irregular Door-to-Door Waste Collection',
      'Roadside Dumping / Unswept Street',
      'Dead Animal / Carcass Removal',
    ],
    keywords: ['garbage', 'trash', 'waste', 'dump', 'rubbish', 'litter', 'vat', 'bin', 'carcass'],
  },
  ROADS: {
    code: 'ROADS',
    name: 'Civil Engineering & Roads',
    kmcPortalLabel: 'Roads / Civil Engineering',
    authority: 'KMC',
    primaryEmail: 'mc@kmcgov.in',
    subcategories: [
      'Pothole / Damaged Carriageway',
      'Broken Footpath / Pavement Tiles',
      'Road Cave-in / Subsidence',
      'Construction Debris Blocking Road',
    ],
    keywords: ['pothole', 'road', 'asphalt', 'crack', 'footpath', 'pavement', 'crater', 'debris'],
  },
  DRAINAGE: {
    code: 'DRAINAGE',
    name: 'Sewerage & Drainage',
    kmcPortalLabel: 'Sewerage & Drainage',
    authority: 'KMC',
    primaryEmail: 'mc@kmcgov.in',
    subcategories: [
      'Waterlogging / Stagnant Street Water',
      'Blocked Gully Pit / Roadside Drain',
      'Open or Broken Manhole Cover',
      'Overflowing Sewer Line',
    ],
    keywords: ['drain', 'manhole', 'sewer', 'waterlogging', 'flood', 'stagnant', 'gully', 'clogged'],
  },
  WATER: {
    code: 'WATER',
    name: 'Water Supply',
    kmcPortalLabel: 'Water Supply',
    authority: 'KMC',
    primaryEmail: 'mc@kmcgov.in',
    subcategories: [
      'Burst / Leaking Water Pipeline',
      'Contaminated / Muddy Drinking Water',
      'Low Water Pressure / No Supply',
      'Damaged Roadside Standpost / Tubewell',
    ],
    keywords: ['water', 'pipe', 'leak', 'burst', 'tap', 'supply', 'tubewell', 'drinking'],
  },
  LIGHTING: {
    code: 'LIGHTING',
    name: 'Lighting Department',
    kmcPortalLabel: 'Lighting',
    authority: 'KMC',
    primaryEmail: 'mc@kmcgov.in',
    subcategories: [
      'Non-Functional Streetlight',
      'Exposed / Sparking Lamp Post Wiring',
      'Leaning or Damaged Light Pole',
      'Dark Stretch / Missing Streetlight',
    ],
    keywords: ['light', 'streetlight', 'lamp', 'pole', 'dark', 'bulb', 'led'],
  },
  BUILDING: {
    code: 'BUILDING',
    name: 'Building Department',
    kmcPortalLabel: 'Building',
    authority: 'KMC',
    primaryEmail: 'dg_bldg@kmcgov.in',
    subcategories: [
      'Dilapidated / Unsafe Structure',
      'Suspected Unauthorized Construction',
      'Falling Masonry / Structural Hazard',
    ],
    keywords: ['building', 'wall', 'collapse', 'unsafe', 'illegal construction', 'crack', 'balcony'],
  },
  HEALTH: {
    code: 'HEALTH',
    name: 'Health & Vector Control',
    kmcPortalLabel: 'Health',
    authority: 'KMC',
    primaryEmail: 'mc@kmcgov.in',
    subcategories: [
      'Mosquito Breeding / Stagnant Water Source',
      'Public Sanitation Hazard',
      'Fogging / Larvicide Spray Request',
    ],
    keywords: ['mosquito', 'dengue', 'malaria', 'sanitation', 'hygiene', 'breeding', 'toilet'],
  },
  PARKS: {
    code: 'PARKS',
    name: 'Parks & Squares',
    kmcPortalLabel: 'Parks & Squares',
    authority: 'KMC',
    primaryEmail: 'mc@kmcgov.in',
    subcategories: [
      'Fallen Tree / Hazardous Hanging Branch',
      'Damaged Park Fence or Equipment',
      'Overgrown Public Park',
    ],
    keywords: ['tree', 'branch', 'park', 'garden', 'fallen', 'bench'],
  },
  TRAFFIC: {
    code: 'TRAFFIC',
    name: 'Traffic & Road Safety',
    kmcPortalLabel: 'Traffic / Road Obstruction',
    authority: 'Kolkata Police',
    primaryEmail: 'mc@kmcgov.in',
    subcategories: [
      'Malfunctioning Traffic Signal',
      'Illegal Parking Blocking Carriageway',
      'Damaged Signage / Pedestrian Crossing',
    ],
    keywords: ['traffic', 'signal', 'parking', 'encroachment', 'zebra', 'jam'],
  },
  POWER: {
    code: 'POWER',
    name: 'Electrical & Overhead Cables',
    kmcPortalLabel: 'Electrical Hazard',
    authority: 'CESC / WBSEDCL',
    primaryEmail: 'mc@kmcgov.in',
    subcategories: [
      'Low-Hanging / Tangled Overhead Cables',
      'Open Feeder Pillar / Transformer Hazard',
      'Sparking Electric Line',
    ],
    keywords: ['wire', 'cable', 'electric', 'transformer', 'spark', 'feeder', 'pillar'],
  },
};

interface KolkataLocalityAnchor {
  name: string;
  wardNumber: number;
  lat: number;
  lng: number;
  pincode: string;
}

/**
 * Representative Kolkata neighborhood anchors used for fast offline ward
 * estimation when a polygon GIS lookup is not configured.
 */
export const KOLKATA_LOCALITY_ANCHORS: KolkataLocalityAnchor[] = [
  { name: 'Shyambazar', wardNumber: 11, lat: 22.6013, lng: 88.3736, pincode: '700004' },
  { name: 'Ultadanga', wardNumber: 14, lat: 22.5937, lng: 88.3897, pincode: '700067' },
  { name: 'Girish Park / Burrabazar', wardNumber: 25, lat: 22.5867, lng: 88.3627, pincode: '700007' },
  { name: 'Kankurgachi / Phoolbagan', wardNumber: 31, lat: 22.5768, lng: 88.3917, pincode: '700054' },
  { name: 'College Street / Sealdah', wardNumber: 40, lat: 22.5736, lng: 88.3646, pincode: '700012' },
  { name: 'Esplanade / Dharmatala', wardNumber: 46, lat: 22.5656, lng: 88.3516, pincode: '700013' },
  { name: 'Park Street / Camac Street', wardNumber: 63, lat: 22.5513, lng: 88.3526, pincode: '700016' },
  { name: 'Ballygunge / Gariahat', wardNumber: 68, lat: 22.5218, lng: 88.3665, pincode: '700019' },
  { name: 'Bhowanipore / Hazra', wardNumber: 73, lat: 22.5312, lng: 88.3469, pincode: '700025' },
  { name: 'Alipore / Chetla', wardNumber: 74, lat: 22.5256, lng: 88.3324, pincode: '700027' },
  { name: 'Tollygunge / Lake Gardens', wardNumber: 93, lat: 22.5015, lng: 88.3519, pincode: '700033' },
  { name: 'Jadavpur / Dhakuria', wardNumber: 96, lat: 22.4989, lng: 88.3714, pincode: '700032' },
  { name: 'Garia / Baghajatin', wardNumber: 103, lat: 22.4744, lng: 88.3782, pincode: '700086' },
  { name: 'Kasba / Ruby / Santoshpur', wardNumber: 107, lat: 22.5146, lng: 88.3965, pincode: '700107' },
  { name: 'Behala / New Alipore', wardNumber: 119, lat: 22.4998, lng: 88.3168, pincode: '700034' },
  { name: 'Garden Reach / Kidderpore', wardNumber: 134, lat: 22.5378, lng: 88.3037, pincode: '700023' },
  { name: 'Joka / Thakurpukur', wardNumber: 144, lat: 22.4519, lng: 88.3029, pincode: '700104' },
];

export function findBoroughByWard(wardNumber: number): KmcBoroughInfo {
  const match = KMC_BOROUGHS.find((b) => b.wards.includes(wardNumber));
  return match ?? KMC_BOROUGHS[5]; // Default to Borough VI (Central / KMC HQ)
}

export function estimateKolkataWardFromCoords(
  latitude: number,
  longitude: number,
): { wardNumber: number; borough: KmcBoroughInfo; locality: string; pincode: string } {
  let nearest = KOLKATA_LOCALITY_ANCHORS[5]; // Esplanade fallback
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (const anchor of KOLKATA_LOCALITY_ANCHORS) {
    const dLat = latitude - anchor.lat;
    const dLng = longitude - anchor.lng;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      nearest = anchor;
    }
  }

  return {
    wardNumber: nearest.wardNumber,
    borough: findBoroughByWard(nearest.wardNumber),
    locality: nearest.name,
    pincode: nearest.pincode,
  };
}

const NKDA_PINS = new Set(['700156', '700157', '700135', '700160', '700161', '700163']);
const BMC_PINS = new Set([
  '700055', '700059', '700064', '700089', '700091', '700097', '700098',
  '700101', '700102', '700105', '700106', '700136', '700159',
]);

export function detectCivicJurisdiction(params: {
  latitude: number;
  longitude: number;
  withinKmcLimits?: boolean;
  addressText?: string;
  locality?: string;
  pincode?: string;
}): CivicJurisdictionCode {
  if (params.withinKmcLimits) {
    return 'KMC';
  }

  const hay = `${params.locality ?? ''} ${params.addressText ?? ''}`.toLowerCase();
  const pin = params.pincode?.trim();

  if (
    /\b(howrah|haora|shibpur|sibpur|bally|liluah|belur|salkia|santragachi|andul|uluberia|domjur|bator|kadamtala|ramrajatala|dasnagar|tikiapara|ghusuri|nabanna|mandirtala|shalimar|sankrail|amta|bagnan)\b/i.test(
      hay,
    ) ||
    (pin && /^711\d{3}$/.test(pin)) ||
    (params.latitude >= 22.45 &&
      params.latitude <= 22.74 &&
      params.longitude >= 87.85 &&
      params.longitude <= 88.348)
  ) {
    return 'HMC';
  }

  if (
    /\b(new\s*town|nkda|action\s*area|eco\s*park|biswa\s*bangla|shapoorji|hidco|unitech|technopolis|dlf\s*it\s*park)\b/i.test(
      hay,
    ) ||
    (pin && NKDA_PINS.has(pin)) ||
    (params.latitude >= 22.555 &&
      params.latitude <= 22.628 &&
      params.longitude >= 88.444 &&
      params.longitude <= 88.53)
  ) {
    return 'NKDA';
  }

  if (
    /\b(bidhannagar|salt\s*lake|sector\s*(?:i|ii|iii|iv|v|1|2|3|4|5)\b|baguiati|kestopur|keshtopur|lake\s*town|bangur|dum\s*dum\s*park|chinar\s*park|teghoria|kaikhali|rajarhat[\s-]*gopalpur|narayanpur|karunamoyee|webel)\b/i.test(
      hay,
    ) ||
    (pin && BMC_PINS.has(pin)) ||
    (params.latitude >= 22.56 &&
      params.latitude <= 22.632 &&
      params.longitude >= 88.396 &&
      params.longitude < 88.444)
  ) {
    return 'BMC';
  }

  if (
    /\b(south\s*24\s*parganas|s24pgs|sonarpur|rajpur|baruipur|maheshtala|budge\s*budge|pujali|narendrapur|kamalgazi|batanagar|amtala|diamond\s*harbour|jaynagar|canning|kakdwip|bishnupur|falta|bhangar|sagar)\b/i.test(
      hay,
    ) ||
    (pin && /^(700137|700138|700139|70014\d|70015[0-5]|7433\d\d|7435\d\d|7436\d\d)$/.test(pin)) ||
    (params.latitude < 22.49 && params.longitude >= 88.08 && params.longitude <= 89.05)
  ) {
    return 'SOUTH_24_PGS';
  }

  if (
    /\b(north\s*24\s*parganas|n24pgs|barasat|barrackpore|dum\s*dum|madhyamgram|kamarhati|panihati|khardah|titagarh|baranagar|habra|basirhat|bangaon|sodepur|agarpara|belghoria|dunlop|naihati|kanchrapara|halisahar|bhatpara|garulia|ashoknagar|nagerbazar|airport|rajarhat|baduria|taki)\b/i.test(
      hay,
    ) ||
    (pin &&
      /^(700028|700030|700051|700052|700056|700058|700065|700074|700077|700079|700080|700081|700083|700090|700108|700109|70011\d|70012\d|70013[0-4]|7431\d\d|7432\d\d|7434\d\d)$/.test(
        pin,
      )) ||
    (params.latitude >= 22.58 && params.longitude >= 88.34 && params.longitude <= 89.15)
  ) {
    return 'NORTH_24_PGS';
  }

  return 'KMC';
}

export function resolveAuthorityEmails(
  departmentCode: KmcDepartmentCode,
  wardNumber: number,
  jurisdictionCode: CivicJurisdictionCode = 'KMC',
): string[] {
  if (jurisdictionCode !== 'KMC') {
    return [...CIVIC_JURISDICTIONS[jurisdictionCode].emails];
  }

  const borough = findBoroughByWard(wardNumber);
  const dept = KMC_DEPARTMENTS[departmentCode];
  const emails = new Set<string>([KOLKATA_CIVIC_CONTACTS.kmcMunicipalCommissionerEmail]);

  if (dept.primaryEmail) {
    emails.add(dept.primaryEmail);
  }
  if (departmentCode === 'BUILDING' && borough.buildingEngineerEmail) {
    emails.add(borough.buildingEngineerEmail);
  } else {
    emails.add(borough.civilEngineerEmail);
  }

  return Array.from(emails);
}

export const DEPARTMENT_SLA_HOURS: Record<KmcDepartmentCode, number> = {
  POWER: 24,
  WATER: 48,
  SWM: 48,
  DRAINAGE: 72,
  LIGHTING: 72,
  HEALTH: 72,
  TRAFFIC: 72,
  PARKS: 96,
  ROADS: 120,
  BUILDING: 168,
};

export function getSlaHoursForDepartment(
  departmentCode: KmcDepartmentCode,
  severity?: 'low' | 'medium' | 'high' | 'critical',
): number {
  const base = DEPARTMENT_SLA_HOURS[departmentCode] ?? 72;
  if (severity === 'critical') return Math.min(base, 24);
  if (severity === 'high') return Math.min(base, 72);
  return base;
}
