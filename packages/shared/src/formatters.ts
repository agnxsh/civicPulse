import {
  CIVIC_JURISDICTIONS,
  KMC_DEPARTMENTS,
  KOLKATA_CIVIC_CONTACTS,
  findBoroughByWard,
  getSlaHoursForDepartment,
  resolveAuthorityEmails,
} from './kolkataDirectory.js';
import type {
  CivicJurisdictionCode,
  CreateGrievanceRequest,
  KmcDepartmentCode,
  KmcPortalFormPayload,
  ResolutionStatus,
  Severity,
  UserProfile,
} from './types.js';

export function buildKmcPortalPayload(
  input: CreateGrievanceRequest,
  user: UserProfile,
): KmcPortalFormPayload {
  const jurisdictionCode: CivicJurisdictionCode = input.location.jurisdictionCode ?? 'KMC';
  const jurisdiction = CIVIC_JURISDICTIONS[jurisdictionCode];
  const wardNo = input.location.wardNumber ?? 46;
  const borough = findBoroughByWard(wardNo);
  const dept = KMC_DEPARTMENTS[input.departmentCode];

  const complainantName =
    input.reporterOverrideName?.trim() || user.displayName || 'Citizen Reporter';
  const contactNumber = input.reporterContactPhone || user.phone || 'Not Provided (Guest)';
  const emailId = input.reporterContactEmail || user.email || 'anonymous-citizen@civicly.in';

  const landmark =
    input.location.landmark ||
    input.location.streetAddress ||
    input.location.addressText ||
    `${input.location.locality ?? jurisdiction.regionLabel} (${input.location.latitude.toFixed(5)}, ${input.location.longitude.toFixed(5)})`;

  const communicationAddress =
    input.location.streetAddress ||
    input.location.addressText ||
    (jurisdictionCode === 'KMC'
      ? `Ward ${wardNo}, Borough ${borough.roman}, ${input.location.locality ?? 'Kolkata'}${input.location.pincode ? ` - ${input.location.pincode}` : ''}`
      : `${input.location.locality ?? jurisdiction.regionLabel}, ${jurisdiction.name}${input.location.pincode ? ` - ${input.location.pincode}` : ''}`);

  return {
    complainantName,
    communicationAddress,
    wardNo,
    borough: jurisdictionCode === 'KMC' ? `Borough ${borough.roman}` : jurisdiction.regionLabel,
    contactNumber,
    emailId,
    departmentCode: input.departmentCode,
    departmentName: dept.kmcPortalLabel,
    complaintCategory: input.complaintSubcategory,
    premisesOrLandmark: landmark,
    complaintDescription: input.description,
    latitude: input.location.latitude,
    longitude: input.location.longitude,
    photoAttached: Boolean(input.imageBase64),
    jurisdictionCode,
    jurisdictionName: jurisdiction.name,
    officialPortalUrl: jurisdiction.portalUrl,
  };
}

export interface FormattedGrievanceEmail {
  to: string[];
  subject: string;
  text: string;
  html: string;
}

export function buildFormalGrievanceEmail(
  trackingNumber: string,
  payload: KmcPortalFormPayload,
  title: string,
  severity: string,
  isFictitious: boolean,
): FormattedGrievanceEmail {
  const jurisdictionCode: CivicJurisdictionCode = payload.jurisdictionCode ?? 'KMC';
  const jurisdiction = CIVIC_JURISDICTIONS[jurisdictionCode];
  const borough = findBoroughByWard(payload.wardNo);
  const to = resolveAuthorityEmails(payload.departmentCode, payload.wardNo, jurisdictionCode);
  const mapsUrl =
    payload.latitude !== undefined && payload.longitude !== undefined
      ? `https://www.google.com/maps?q=${payload.latitude},${payload.longitude}`
      : 'Not available';

  const areaTag =
    jurisdictionCode === 'KMC'
      ? `Ward ${payload.wardNo}`
      : jurisdictionCode === 'BMC'
        ? `Bidhannagar Ward ${payload.wardNo}`
        : jurisdictionCode === 'HMC'
          ? `Howrah Ward ${payload.wardNo}`
          : jurisdiction.shortName;
  const addressee =
    jurisdictionCode === 'KMC'
      ? `The Municipal Commissioner / Executive Engineer (${payload.borough}),`
      : jurisdictionCode === 'BMC' || jurisdictionCode === 'HMC'
        ? 'The Commissioner / Grievance Redressal Cell,'
        : jurisdictionCode === 'NKDA'
          ? 'The Chairman / Helpdesk Officer,'
          : 'The District Magistrate / Public Grievance Cell,';
  const officeAddress =
    jurisdictionCode === 'KMC' ? borough.officeAddress : jurisdiction.officeAddress;

  const subject = `[Civic Grievance | ${areaTag} | ${payload.departmentName}] ${title} (Ref: ${trackingNumber})`;

  const text = [
    'To,',
    addressee,
    jurisdiction.name,
    officeAddress,
    '',
    `Subject: ${subject}`,
    '',
    'Respected Sir/Madam,',
    '',
    'Please register the following civic grievance captured on-site via Civicly:',
    '',
    `Reference ID: ${trackingNumber}`,
    `Authority: ${jurisdiction.name}`,
    `Severity: ${severity.toUpperCase()}`,
    `Department: ${payload.departmentName}`,
    `Category: ${payload.complaintCategory}`,
    jurisdiction.hasWards
      ? `Ward / Area: Ward ${payload.wardNo} (${payload.borough})`
      : `Area: ${payload.borough}`,
    `Street Address: ${payload.communicationAddress}`,
    `Location / Landmark: ${payload.premisesOrLandmark}`,
    `GPS Coordinates: ${payload.latitude?.toFixed(6) ?? 'N/A'}, ${payload.longitude?.toFixed(6) ?? 'N/A'}`,
    `Google Maps Link: ${mapsUrl}`,
    '',
    'Problem Report:',
    payload.complaintDescription,
    '',
    'Complainant Details:',
    `Name: ${payload.complainantName}${isFictitious ? ' (Filed via Guest Alias)' : ''}`,
    `Address: ${payload.communicationAddress}`,
    `Phone: ${payload.contactNumber}`,
    `Email: ${payload.emailId}`,
    '',
    'Photographic evidence captured at the site is attached to this email.',
    'Kindly initiate necessary inspection and remedial action at the earliest.',
    '',
    'Submitted via Civicly',
  ].join('\n');

  const escapeHtml = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; max-width: 680px; line-height: 1.5;">
      <div style="background: #0f172a; color: #ffffff; padding: 16px 20px; border-radius: 8px 8px 0 0;">
        <h2 style="margin: 0; font-size: 18px;">${escapeHtml(jurisdiction.name)} — Civic Grievance</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #cbd5e1;">Reference: ${escapeHtml(trackingNumber)} &bull; ${escapeHtml(areaTag)}</p>
      </div>
      <div style="border: 1px solid #e2e8f0; border-top: none; padding: 20px; border-radius: 0 0 8px 8px;">
        <p style="margin-top: 0;"><strong>Issue:</strong> ${escapeHtml(title)}</p>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc; width: 34%;"><strong>Authority</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(jurisdiction.name)}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Department</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(payload.departmentName)}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Category</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(payload.complaintCategory)}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Priority</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(severity.toUpperCase())}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Area / Ward</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(jurisdiction.hasWards ? `Ward ${payload.wardNo} (${payload.borough})` : payload.borough)}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Street Address</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(payload.communicationAddress)}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Landmark</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(payload.premisesOrLandmark)}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>GPS Map</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;"><a href="${escapeHtml(mapsUrl)}">${escapeHtml(mapsUrl)}</a></td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Complainant</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(payload.complainantName)}${isFictitious ? ' <em>(Guest Alias)</em>' : ''}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Contact</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(payload.contactNumber)} / ${escapeHtml(payload.emailId)}</td></tr>
        </table>
        <h3 style="font-size: 15px; margin-bottom: 8px;">Description</h3>
        <p style="white-space: pre-line; background: #f8fafc; padding: 12px; border-radius: 6px; border: 1px solid #e2e8f0;">${escapeHtml(payload.complaintDescription)}</p>
        <p style="font-size: 12px; color: #64748b; margin-top: 16px;">On-site photographic evidence is attached. Office: ${escapeHtml(officeAddress)}.</p>
      </div>
    </div>
  `.trim();

  return { to, subject, text, html };
}

export function buildKmcWhatsAppMessage(
  trackingNumber: string,
  payload: KmcPortalFormPayload,
  title: string,
  photoUrl?: string,
): string {
  const jurisdictionCode: CivicJurisdictionCode = payload.jurisdictionCode ?? 'KMC';
  const jurisdiction = CIVIC_JURISDICTIONS[jurisdictionCode];
  const hasCoords = payload.latitude !== undefined && payload.longitude !== undefined;
  const coordsText = hasCoords
    ? `${payload.latitude!.toFixed(6)}, ${payload.longitude!.toFixed(6)}`
    : 'Not available';
  const mapsUrl = hasCoords
    ? `https://maps.google.com/?q=${payload.latitude!.toFixed(6)},${payload.longitude!.toFixed(6)}`
    : '';

  return [
    `*${jurisdiction.shortName} Grievance (${trackingNumber})*`,
    `Issue: ${title}`,
    `Department: ${payload.departmentName} - ${payload.complaintCategory}`,
    jurisdiction.hasWards
      ? `Ward: Ward ${payload.wardNo} (${payload.borough})`
      : `Authority: ${jurisdiction.name}`,
    `Street Address: ${payload.communicationAddress}`,
    `Landmark: ${payload.premisesOrLandmark}`,
    `GPS Coordinates: ${coordsText}`,
    mapsUrl ? `Google Maps: ${mapsUrl}` : '',
    photoUrl ? `Photo Evidence: ${photoUrl}` : '',
    `Details: ${payload.complaintDescription}`,
    `Reported by: ${payload.complainantName}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildKmcWhatsAppLink(
  trackingNumber: string,
  payload: KmcPortalFormPayload,
  title: string,
  photoUrl?: string,
): string {
  const jurisdictionCode: CivicJurisdictionCode = payload.jurisdictionCode ?? 'KMC';
  const jurisdiction = CIVIC_JURISDICTIONS[jurisdictionCode];
  const body = buildKmcWhatsAppMessage(trackingNumber, payload, title, photoUrl);
  if (jurisdiction.whatsappNumber) {
    return `https://wa.me/${jurisdiction.whatsappNumber}?text=${encodeURIComponent(body)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(body)}`;
}

export function buildKmcMailtoLink(
  trackingNumber: string,
  payload: KmcPortalFormPayload,
  title: string,
  severity: string,
  isFictitious: boolean,
  photoUrl?: string,
): string {
  const email = buildFormalGrievanceEmail(trackingNumber, payload, title, severity, isFictitious);
  const bodyWithPhoto = photoUrl
    ? `${email.text}\n\nOnline Photo Evidence: ${photoUrl}`
    : email.text;
  return `mailto:${email.to.join(',')}?subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(bodyWithPhoto)}`;
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function computeSlaInfo(
  createdAt: string,
  departmentCode: KmcDepartmentCode,
  severity: Severity,
  resolutionStatus: ResolutionStatus = 'unresolved',
): { slaHours: number; elapsedHours: number; slaBreached: boolean } {
  const slaHours = getSlaHoursForDepartment(departmentCode, severity);
  const createdMs = new Date(createdAt).getTime();
  const elapsedHours = Number.isNaN(createdMs)
    ? 0
    : Math.max(0, Math.round((Date.now() - createdMs) / 3600000));
  const slaBreached = resolutionStatus !== 'resolved' && elapsedHours > slaHours;
  return { slaHours, elapsedHours, slaBreached };
}

export function buildSlaEscalationEmail(params: {
  trackingNumber: string;
  createdAt: string;
  title: string;
  severity: Severity;
  endorsementCount: number;
  elapsedHours: number;
  slaHours: number;
  payload: KmcPortalFormPayload;
}): FormattedGrievanceEmail {
  const jurisdictionCode: CivicJurisdictionCode = params.payload.jurisdictionCode ?? 'KMC';
  const jurisdiction = CIVIC_JURISDICTIONS[jurisdictionCode];
  const to = resolveAuthorityEmails(params.payload.departmentCode, params.payload.wardNo, jurisdictionCode);
  const subject = `[SLA ESCALATION - ${params.elapsedHours}h OVERDUE] ${params.trackingNumber}: ${params.title}`;
  const mapsUrl =
    params.payload.latitude !== undefined && params.payload.longitude !== undefined
      ? `https://www.google.com/maps?q=${params.payload.latitude},${params.payload.longitude}`
      : 'Not available';

  const text = [
    `URGENT SLA ESCALATION REMINDER`,
    `Reference Tracking ID: ${params.trackingNumber}`,
    `Original Filing Date: ${new Date(params.createdAt).toLocaleString('en-IN')}`,
    `Elapsed Time: ${params.elapsedHours} hours (Target SLA: ${params.slaHours} hours)`,
    `Affected Citizens / Endorsements: ${params.endorsementCount}`,
    ``,
    `Respected Municipal Commissioner / Executive Engineer (${jurisdiction.shortName}),`,
    ``,
    `The civic grievance "${params.title}" (${params.payload.departmentName}, ${params.payload.complaintCategory}) in ${params.payload.borough}, Ward ${params.payload.wardNo} remains UNRESOLVED beyond the ${params.slaHours}-hour service-level target.`,
    ``,
    `Location: ${params.payload.premisesOrLandmark}`,
    `Address: ${params.payload.communicationAddress}`,
    `Google Maps: ${mapsUrl}`,
    `Severity: ${params.severity.toUpperCase()}`,
    ``,
    `Description: ${params.payload.complaintDescription}`,
    ``,
    `Kindly prioritize immediate field inspection and update the status.`,
  ].join('\n');

  const html = `<div style="font-family:sans-serif;line-height:1.5">
    <h2 style="color:#b91c1c">SLA Escalation Reminder (${params.trackingNumber})</h2>
    <p><strong>Elapsed:</strong> ${params.elapsedHours}h (Target SLA: ${params.slaHours}h) &bull; <strong>Citizens Affected:</strong> ${params.endorsementCount}</p>
    <p><strong>Issue:</strong> ${params.title}</p>
    <p><strong>Department:</strong> ${params.payload.departmentName} (${params.payload.complaintCategory})</p>
    <p><strong>Location:</strong> ${params.payload.premisesOrLandmark} &mdash; ${params.payload.communicationAddress}</p>
    <p><strong>Maps:</strong> <a href="${mapsUrl}">${mapsUrl}</a></p>
    <p>${params.payload.complaintDescription}</p>
  </div>`;

  return { to, subject, text, html };
}

export function buildRtiDraftText(params: {
  trackingNumber: string;
  createdAt: string;
  title: string;
  elapsedHours: number;
  endorsementCount: number;
  payload: KmcPortalFormPayload;
}): string {
  const jurisdictionCode: CivicJurisdictionCode = params.payload.jurisdictionCode ?? 'KMC';
  const jurisdiction = CIVIC_JURISDICTIONS[jurisdictionCode];
  return [
    `APPLICATION UNDER RIGHT TO INFORMATION ACT, 2005 (SECTION 6(1))`,
    ``,
    `To,`,
    `The State Public Information Officer (SPIO),`,
    `${jurisdiction.name}`,
    `${jurisdiction.officeAddress}`,
    ``,
    `Subject: Status, inspection log, and action taken on Civic Grievance ${params.trackingNumber}`,
    ``,
    `Sir/Madam,`,
    `1. A formal civic grievance (${params.trackingNumber}) regarding "${params.title}" at ${params.payload.premisesOrLandmark} (Ward ${params.payload.wardNo}, ${params.payload.borough}) was submitted on ${new Date(params.createdAt).toLocaleDateString('en-IN')}.`,
    `2. As of today, ${params.elapsedHours} hours have elapsed without resolution, affecting ${params.endorsementCount} local citizen(s).`,
    ``,
    `Kindly provide the following information under Section 6(1) of the RTI Act, 2005:`,
    `a) Name and designation of the Junior/Executive Engineer assigned to inspect this grievance.`,
    `b) Copies of any field inspection reports, work orders, or contractor estimates prepared for this location.`,
    `c) Reasons for delay beyond the departmental citizen charter timeline and expected date of completion.`,
    ``,
    `Applicant Name: ${params.payload.complainantName}`,
    `Contact: ${params.payload.emailId}`,
  ].join('\n');
}
