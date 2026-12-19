import type { KmcDepartmentCode } from './types.js';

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

export function resolveAuthorityEmails(
  departmentCode: KmcDepartmentCode,
  wardNumber: number,
): string[] {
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
