import {
  KMC_DEPARTMENTS,
  KOLKATA_CIVIC_CONTACTS,
  findBoroughByWard,
  resolveAuthorityEmails,
} from './kolkataDirectory.js';
import type {
  CreateGrievanceRequest,
  KmcPortalFormPayload,
  UserProfile,
} from './types.js';

export function buildKmcPortalPayload(
  input: CreateGrievanceRequest,
  user: UserProfile,
): KmcPortalFormPayload {
  const wardNo = input.location.wardNumber ?? 46;
  const borough = findBoroughByWard(wardNo);
  const dept = KMC_DEPARTMENTS[input.departmentCode];

  const complainantName =
    input.reporterOverrideName?.trim() || user.displayName || 'Citizen Reporter';
  const contactNumber = input.reporterContactPhone || user.phone || 'Not Provided (Guest)';
  const emailId = input.reporterContactEmail || user.email || 'anonymous-citizen@civicpulse.in';

  const landmark =
    input.location.landmark ||
    input.location.streetAddress ||
    input.location.addressText ||
    `${input.location.locality ?? 'Kolkata'} (${input.location.latitude.toFixed(5)}, ${input.location.longitude.toFixed(5)})`;

  const communicationAddress =
    input.location.streetAddress ||
    input.location.addressText ||
    `Ward ${wardNo}, Borough ${borough.roman}, ${input.location.locality ?? 'Kolkata'}${input.location.pincode ? ` - ${input.location.pincode}` : ''}`;

  return {
    complainantName,
    communicationAddress,
    wardNo,
    borough: `Borough ${borough.roman}`,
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
  const borough = findBoroughByWard(payload.wardNo);
  const to = resolveAuthorityEmails(payload.departmentCode, payload.wardNo);
  const mapsUrl =
    payload.latitude !== undefined && payload.longitude !== undefined
      ? `https://www.google.com/maps?q=${payload.latitude},${payload.longitude}`
      : 'Not available';

  const subject = `[Civic Grievance | Ward ${payload.wardNo} | ${payload.departmentName}] ${title} (Ref: ${trackingNumber})`;

  const text = [
    'To,',
    `The Municipal Commissioner / Executive Engineer (${payload.borough}),`,
    'Kolkata Municipal Corporation (KMC)',
    borough.officeAddress,
    '',
    `Subject: ${subject}`,
    '',
    'Respected Sir/Madam,',
    '',
    'Please register the following civic grievance captured on-site via CivicPulse Kolkata:',
    '',
    `Reference ID: ${trackingNumber}`,
    `Severity: ${severity.toUpperCase()}`,
    `Department: ${payload.departmentName}`,
    `Category: ${payload.complaintCategory}`,
    `Ward No.: ${payload.wardNo} (${payload.borough})`,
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
    'Submitted via CivicPulse Kolkata',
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
        <h2 style="margin: 0; font-size: 18px;">Kolkata Civic Grievance Report</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #cbd5e1;">Reference: ${escapeHtml(trackingNumber)} &bull; Ward ${payload.wardNo} (${escapeHtml(payload.borough)})</p>
      </div>
      <div style="border: 1px solid #e2e8f0; border-top: none; padding: 20px; border-radius: 0 0 8px 8px;">
        <p style="margin-top: 0;"><strong>Issue:</strong> ${escapeHtml(title)}</p>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc; width: 34%;"><strong>Department</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(payload.departmentName)}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Category</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(payload.complaintCategory)}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Severity</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(severity.toUpperCase())}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Ward / Borough</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">Ward ${payload.wardNo} (${escapeHtml(payload.borough)})</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Location / Landmark</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(payload.premisesOrLandmark)}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>GPS Map</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;"><a href="${escapeHtml(mapsUrl)}">${escapeHtml(mapsUrl)}</a></td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Complainant</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(payload.complainantName)}${isFictitious ? ' <em>(Guest Alias)</em>' : ''}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #f8fafc;"><strong>Contact</strong></td><td style="padding: 6px 8px; border: 1px solid #e2e8f0;">${escapeHtml(payload.contactNumber)} / ${escapeHtml(payload.emailId)}</td></tr>
        </table>
        <h3 style="font-size: 15px; margin-bottom: 8px;">Detailed Description</h3>
        <p style="white-space: pre-line; background: #f8fafc; padding: 12px; border-radius: 6px; border: 1px solid #e2e8f0;">${escapeHtml(payload.complaintDescription)}</p>
        <p style="font-size: 12px; color: #64748b; margin-top: 16px;">On-site photographic evidence is attached to this email. Borough office: ${escapeHtml(borough.officeAddress)}.</p>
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
  const hasCoords = payload.latitude !== undefined && payload.longitude !== undefined;
  const coordsText = hasCoords
    ? `${payload.latitude!.toFixed(6)}, ${payload.longitude!.toFixed(6)}`
    : 'Not available';
  const mapsUrl = hasCoords
    ? `https://maps.google.com/?q=${payload.latitude!.toFixed(6)},${payload.longitude!.toFixed(6)}`
    : '';

  return [
    `*KMC Civic Grievance (${trackingNumber})*`,
    `Issue: ${title}`,
    `Department: ${payload.departmentName} - ${payload.complaintCategory}`,
    `KMC Ward: Ward ${payload.wardNo} (${payload.borough})`,
    `Street Address: ${payload.communicationAddress}`,
    `Landmark / Premises: ${payload.premisesOrLandmark}`,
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
  const body = buildKmcWhatsAppMessage(trackingNumber, payload, title, photoUrl);
  return `https://wa.me/${KOLKATA_CIVIC_CONTACTS.kmcWhatsAppHelpdesk}?text=${encodeURIComponent(body)}`;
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
