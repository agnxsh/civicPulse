import {
  CIVIC_JURISDICTIONS,
  KMC_DEPARTMENTS,
  findBoroughByWard,
  type CivicJurisdictionCode,
  type KmcDepartmentCode,
  type Severity,
} from '@civicpulse/shared';

export type BannerFormat = 'feed' | 'story';

export interface BannerShareInput {
  trackingNumber?: string;
  title: string;
  description?: string;
  departmentCode: KmcDepartmentCode;
  departmentName?: string;
  severity: Severity;
  wardNumber: number;
  boroughLabel?: string;
  locality?: string;
  jurisdictionCode?: CivicJurisdictionCode;
  authorityName?: string;
  latitude: number;
  longitude: number;
  createdAt?: string;
}

export interface GeneratedBanner {
  dataUrl: string;
  blob: Blob;
  file: File;
  width: number;
  height: number;
  approxLocation: string;
}

export function formatApproxLocation(input: BannerShareInput): string {
  const jurisdictionCode: CivicJurisdictionCode = input.jurisdictionCode ?? 'KMC';
  const jurisdiction = CIVIC_JURISDICTIONS[jurisdictionCode];
  const locality =
    input.locality?.replace(/^Ward\s*\d+\s*,?\s*/i, '').trim() || jurisdiction.regionLabel;
  const approxLat = input.latitude.toFixed(2);
  const approxLng = input.longitude.toFixed(2);

  if (jurisdictionCode === 'KMC') {
    const borough = input.boroughLabel || `Borough ${findBoroughByWard(input.wardNumber).roman}`;
    return `${locality}, Ward ${input.wardNumber} (${borough}), Kolkata (~${approxLat}°N, ${approxLng}°E)`;
  }

  return `${locality}, ${jurisdiction.regionLabel} (~${approxLat}°N, ${approxLng}°E)`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load photo for banner'));
    img.src = src;
  });
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.stroke();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.length > 0) {
    let last = lines[maxLines - 1];
    while (ctx.measureText(last).width > maxWidth && last.length > 4) {
      last = `${last.slice(0, -4)}...`;
    }
    lines[maxLines - 1] = last;
  }
  return lines;
}

export async function generateCivicPulseBanner(
  input: BannerShareInput,
  imageSource: string,
  format: BannerFormat = 'feed',
): Promise<GeneratedBanner> {
  const width = 1080;
  const height = format === 'story' ? 1920 : 1350;
  const approxLocation = formatApproxLocation(input);
  const jurisdictionCode: CivicJurisdictionCode = input.jurisdictionCode ?? 'KMC';
  const jurisdiction = CIVIC_JURISDICTIONS[jurisdictionCode];
  const deptName = input.departmentName || KMC_DEPARTMENTS[input.departmentCode].name;
  const headline = input.title.trim() || `Civic issue in ${jurisdiction.regionLabel}`;
  const areaPill =
    jurisdictionCode === 'KMC'
      ? `Ward ${input.wardNumber} · Kolkata`
      : jurisdiction.shortName;
  const dateLabel = new Date(input.createdAt || Date.now()).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  const SANS =
    '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  if (format === 'story') {
    // Full-bleed 9:16 vertical mobile Instagram Story (1080 x 1920)
    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(0, 0, width, height);

    try {
      const img = await loadImage(imageSource);
      const scale = Math.max(width / img.width, height / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      ctx.drawImage(img, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
    } catch {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, width, height);
    }

    // Soft top & bottom gradient scrims
    const topGrad = ctx.createLinearGradient(0, 0, 0, 380);
    topGrad.addColorStop(0, 'rgba(10, 10, 12, 0.8)');
    topGrad.addColorStop(1, 'rgba(10, 10, 12, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, width, 380);

    const botGrad = ctx.createLinearGradient(0, height - 680, 0, height);
    botGrad.addColorStop(0, 'rgba(10, 10, 12, 0)');
    botGrad.addColorStop(0.4, 'rgba(10, 10, 12, 0.65)');
    botGrad.addColorStop(1, 'rgba(10, 10, 12, 0.92)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, height - 680, width, 680);

    const marginX = 56;
    const innerW = width - marginX * 2;
    const safeTop = 172;
    const safeBottom = 196;

    // Minimal frosted top bar inside Story safe area
    ctx.fillStyle = 'rgba(14, 14, 18, 0.78)';
    fillRoundedRect(ctx, marginX, safeTop, innerW, 92, 24);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    strokeRoundedRect(ctx, marginX, safeTop, innerW, 92, 24);

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 32px ${SANS}`;
    ctx.fillText('CivicPulse', marginX + 28, safeTop + 57);

    // Amber area pill on right
    ctx.font = `700 22px ${SANS}`;
    const pillW = Math.min(440, ctx.measureText(areaPill).width + 44);
    ctx.fillStyle = '#f59e0b';
    fillRoundedRect(ctx, marginX + innerW - pillW - 20, safeTop + 22, pillW, 48, 24);
    ctx.fillStyle = '#09090b';
    ctx.textAlign = 'center';
    ctx.fillText(areaPill, marginX + innerW - pillW / 2 - 20, safeTop + 54);
    ctx.textAlign = 'left';

    // Clean frosted bottom card inside Story safe area
    const cardH = 316;
    const cardY = height - safeBottom - cardH;
    ctx.fillStyle = 'rgba(14, 14, 18, 0.86)';
    fillRoundedRect(ctx, marginX, cardY, innerW, cardH, 28);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    strokeRoundedRect(ctx, marginX, cardY, innerW, cardH, 28);

    // Department chip
    ctx.font = `700 20px ${SANS}`;
    const chipW = Math.min(innerW - 64, ctx.measureText(deptName).width + 36);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.2)';
    fillRoundedRect(ctx, marginX + 32, cardY + 28, chipW, 40, 20);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(deptName, marginX + 50, cardY + 55);

    // Headline
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 34px ${SANS}`;
    const headlineLines = wrapLines(ctx, headline, innerW - 64, 2);
    let cursorY = cardY + 114;
    for (const line of headlineLines) {
      ctx.fillText(line, marginX + 32, cursorY);
      cursorY += 44;
    }

    // Approx location
    ctx.fillStyle = '#d4d4d8';
    ctx.font = `600 22px ${SANS}`;
    const locLines = wrapLines(ctx, approxLocation, innerW - 64, 2);
    let locY = cardY + 216;
    for (const line of locLines) {
      ctx.fillText(line, marginX + 32, locY);
      locY += 30;
    }

    // Subtle footer line inside card
    ctx.fillStyle = '#a1a1aa';
    ctx.font = `600 18px ${SANS}`;
    ctx.fillText(input.trackingNumber ? `Ref ${input.trackingNumber}` : 'Greater Kolkata', marginX + 32, cardY + cardH - 22);
    ctx.textAlign = 'right';
    ctx.fillText(dateLabel, marginX + innerW - 32, cardY + cardH - 22);
    ctx.textAlign = 'left';

    const dataUrl = canvas.toDataURL('image/png');
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG'))), 'image/png');
    });
    const slug = input.trackingNumber || `ward${input.wardNumber}`;
    const file = new File([blob], `civicpulse-${slug}-story.png`, { type: 'image/png' });
    return { dataUrl, blob, file, width, height, approxLocation };
  }

  // 4:5 Post / WhatsApp clean minimal card (1080 x 1350)
  ctx.fillStyle = '#0f0f13';
  ctx.fillRect(0, 0, width, height);

  const pad = 48;
  const innerW = width - pad * 2;

  // Clean header
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 36px ${SANS}`;
  ctx.fillText('CivicPulse', pad, pad + 42);

  ctx.font = `700 22px ${SANS}`;
  const pillW = Math.min(440, ctx.measureText(areaPill).width + 44);
  ctx.fillStyle = '#f59e0b';
  fillRoundedRect(ctx, width - pad - pillW, pad + 6, pillW, 48, 24);
  ctx.fillStyle = '#09090b';
  ctx.textAlign = 'center';
  ctx.fillText(areaPill, width - pad - pillW / 2, pad + 38);
  ctx.textAlign = 'left';

  // Rounded photo frame
  const photoY = pad + 82;
  const photoH = 780;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, photoY, innerW, photoH, 28);
  ctx.clip();

  try {
    const img = await loadImage(imageSource);
    const scale = Math.max(innerW / img.width, photoH / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    ctx.drawImage(img, pad + (innerW - drawW) / 2, photoY + (photoH - drawH) / 2, drawW, drawH);
  } catch {
    ctx.fillStyle = '#18181b';
    ctx.fillRect(pad, photoY, innerW, photoH);
  }
  ctx.restore();

  // Bottom details card
  const infoY = photoY + photoH + 28;
  const infoH = height - pad - infoY;
  ctx.fillStyle = '#18181d';
  fillRoundedRect(ctx, pad, infoY, innerW, infoH, 28);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  strokeRoundedRect(ctx, pad, infoY, innerW, infoH, 28);

  ctx.font = `700 20px ${SANS}`;
  const chipW = Math.min(innerW - 64, ctx.measureText(deptName).width + 36);
  ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
  fillRoundedRect(ctx, pad + 32, infoY + 28, chipW, 40, 20);
  ctx.fillStyle = '#fbbf24';
  ctx.fillText(deptName, pad + 50, infoY + 55);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 34px ${SANS}`;
  const headlineLines = wrapLines(ctx, headline, innerW - 64, 2);
  let cursorY = infoY + 114;
  for (const line of headlineLines) {
    ctx.fillText(line, pad + 32, cursorY);
    cursorY += 44;
  }

  ctx.fillStyle = '#d4d4d8';
  ctx.font = `600 22px ${SANS}`;
  const locLines = wrapLines(ctx, approxLocation, innerW - 64, 2);
  let locY = infoY + 216;
  for (const line of locLines) {
    ctx.fillText(line, pad + 32, locY);
    locY += 32;
  }

  ctx.fillStyle = '#a1a1aa';
  ctx.font = `600 18px ${SANS}`;
  ctx.fillText(input.trackingNumber ? `Ref ${input.trackingNumber}` : 'Greater Kolkata', pad + 32, infoY + infoH - 26);
  ctx.textAlign = 'right';
  ctx.fillText(dateLabel, pad + innerW - 32, infoY + infoH - 26);
  ctx.textAlign = 'left';

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG'))), 'image/png');
  });
  const slug = input.trackingNumber || `ward${input.wardNumber}`;
  const file = new File([blob], `civicpulse-${slug}-feed.png`, { type: 'image/png' });

  return { dataUrl, blob, file, width, height, approxLocation };
}
