import { KMC_DEPARTMENTS, findBoroughByWard, type KmcDepartmentCode, type Severity } from '@civicpulse/shared';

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

/**
 * Formats a privacy-safe approximate Kolkata location for public social sharing
 * (locality + KMC Ward/Borough + ~1 km rounded coordinates, hiding exact house numbers).
 */
export function formatApproxLocation(input: BannerShareInput): string {
  const borough = input.boroughLabel || `Borough ${findBoroughByWard(input.wardNumber).roman}`;
  const locality =
    input.locality?.replace(/^Ward\s*\d+\s*,?\s*/i, '').trim() || borough;
  const ward = `Ward ${input.wardNumber} (${borough})`;
  const approxLat = input.latitude.toFixed(2);
  const approxLng = input.longitude.toFixed(2);
  return `${locality}, ${ward}, Kolkata (~${approxLat}°N, ${approxLng}°E)`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load evidence photo for banner'));
    img.src = src;
  });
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
  const borough = input.boroughLabel || `Borough ${findBoroughByWard(input.wardNumber).roman}`;
  const deptName = input.departmentName || KMC_DEPARTMENTS[input.departmentCode].kmcPortalLabel;
  const headline = input.title.trim() || `Civic Issue Spotted in Ward ${input.wardNumber}`;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  const MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  if (format === 'story') {
    // True full-bleed 9:16 vertical mobile Instagram Story (1080 x 1920)
    // with safe-area Cypherpunk HUD overlays so the photo fills the mobile story loader edge-to-edge.
    ctx.fillStyle = '#050507';
    ctx.fillRect(0, 0, width, height);

    try {
      const img = await loadImage(imageSource);
      const scale = Math.max(width / img.width, height / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const drawX = (width - drawW) / 2;
      const drawY = (height - drawH) / 2;
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
    } catch {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#f59e0b';
      ctx.font = `700 26px ${MONO}`;
      ctx.fillText('EVIDENCE IMAGE ATTACHED', 80, height / 2);
    }

    // Subtle top & bottom dark vignettes so overlays stay legible without hiding the photo
    const topGrad = ctx.createLinearGradient(0, 0, 0, 420);
    topGrad.addColorStop(0, 'rgba(5, 5, 7, 0.88)');
    topGrad.addColorStop(0.65, 'rgba(5, 5, 7, 0.45)');
    topGrad.addColorStop(1, 'rgba(5, 5, 7, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, width, 420);

    const botGrad = ctx.createLinearGradient(0, height - 720, 0, height);
    botGrad.addColorStop(0, 'rgba(5, 5, 7, 0)');
    botGrad.addColorStop(0.35, 'rgba(5, 5, 7, 0.62)');
    botGrad.addColorStop(1, 'rgba(5, 5, 7, 0.94)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, height - 720, width, 720);

    // Instagram Story / vertical mobile Story safe-zone Cypherpunk corner brackets
    const padX = 44;
    const safeTop = 164;
    const safeBottom = 188;
    const drawCorner = (x: number, y: number, dx: number, dy: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x, y + dy * 40);
      ctx.lineTo(x, y);
      ctx.lineTo(x + dx * 40, y);
      ctx.stroke();
    };
    drawCorner(padX, safeTop, 1, 1, '#ef4444');
    drawCorner(width - padX, safeTop, -1, 1, '#ef4444');
    drawCorner(padX, height - safeBottom, 1, -1, '#f59e0b');
    drawCorner(width - padX, height - safeBottom, -1, -1, '#f59e0b');

    const innerX = padX + 16;
    const innerW = width - innerX * 2;

    // Top compact HUD header inside IG Story safe area
    const headerY = safeTop + 16;
    const headerH = 114;
    ctx.fillStyle = 'rgba(7, 7, 11, 0.82)';
    ctx.fillRect(innerX, headerY, innerW, headerH);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(innerX, headerY, innerW, headerH);

    ctx.fillStyle = '#dc2626';
    ctx.fillRect(innerX + 22, headerY + 18, 166, 32);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 17px ${MONO}`;
    ctx.fillText('● CIVIC ALERT', innerX + 36, headerY + 40);

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 34px ${MONO}`;
    ctx.fillText('CIVICPULSE', innerX + 22, headerY + 94);
    ctx.fillStyle = '#f59e0b';
    ctx.fillText(' // KOLKATA', innerX + 246, headerY + 94);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#f59e0b';
    ctx.font = `800 20px ${MONO}`;
    ctx.fillText(`WARD ${input.wardNumber} · ${borough.toUpperCase()}`, innerX + innerW - 22, headerY + 46);
    ctx.fillStyle = '#e4e4e7';
    ctx.font = `700 17px ${MONO}`;
    ctx.fillText(
      input.trackingNumber ? `REF: ${input.trackingNumber}` : 'CITIZEN SPOTLIGHT',
      innerX + innerW - 22,
      headerY + 86,
    );
    ctx.textAlign = 'left';

    // Bottom compact telemetry card inside IG Story safe area
    const footerStripH = 54;
    const infoBodyH = 290;
    const cardTotalH = infoBodyH + footerStripH;
    const cardY = height - safeBottom - 16 - cardTotalH;

    // Severity + Department stamp above card
    const stampText = `${input.severity.toUpperCase()} // ${deptName.toUpperCase()}`;
    ctx.font = `800 19px ${MONO}`;
    const stampW = Math.min(innerW, ctx.measureText(stampText).width + 36);
    ctx.fillStyle = input.severity === 'critical' || input.severity === 'high' ? '#dc2626' : '#f59e0b';
    ctx.fillRect(innerX, cardY - 54, stampW, 42);
    ctx.fillStyle = input.severity === 'critical' || input.severity === 'high' ? '#ffffff' : '#000000';
    ctx.fillText(stampText, innerX + 18, cardY - 26);

    // Telemetry card body
    ctx.fillStyle = 'rgba(7, 7, 11, 0.88)';
    ctx.fillRect(innerX, cardY, innerW, infoBodyH);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(innerX, cardY, innerW, infoBodyH);

    ctx.fillStyle = '#ef4444';
    ctx.fillRect(innerX, cardY, 8, infoBodyH);

    ctx.fillStyle = '#f59e0b';
    ctx.font = `800 17px ${MONO}`;
    ctx.fillText(input.trackingNumber ? 'REPORTED ISSUE' : 'SPOTTED CIVIC ISSUE', innerX + 28, cardY + 36);

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 31px ${MONO}`;
    const headlineLines = wrapLines(ctx, headline, innerW - 56, 2);
    let cursorY = cardY + 80;
    for (const line of headlineLines) {
      ctx.fillText(line, innerX + 28, cursorY);
      cursorY += 40;
    }

    const divY = cardY + 158;
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(innerX + 28, divY);
    ctx.lineTo(innerX + innerW - 28, divY);
    ctx.stroke();

    ctx.fillStyle = '#f59e0b';
    ctx.font = `800 17px ${MONO}`;
    ctx.fillText('APPROX LOCATION', innerX + 28, divY + 34);

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 23px ${MONO}`;
    const locLines = wrapLines(ctx, approxLocation, innerW - 56, 2);
    let locY = divY + 70;
    for (const line of locLines) {
      ctx.fillText(line, innerX + 28, locY);
      locY += 32;
    }

    // Integrated amber bottom branding strip
    const stripY = cardY + infoBodyH;
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(innerX, stripY, innerW, footerStripH);

    ctx.fillStyle = '#000000';
    ctx.font = `800 20px ${MONO}`;
    ctx.fillText('CIVICPULSE KOLKATA', innerX + 24, stripY + 34);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#000000';
    ctx.font = `700 17px ${MONO}`;
    ctx.fillText(
      new Date(input.createdAt || Date.now()).toLocaleDateString('en-IN'),
      innerX + innerW - 24,
      stripY + 34,
    );
    ctx.textAlign = 'left';

    const dataUrl = canvas.toDataURL('image/png');
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode banner PNG'))), 'image/png');
    });
    const slug = input.trackingNumber || `ward${input.wardNumber}`;
    const file = new File([blob], `civicpulse-${slug}-story.png`, {
      type: 'image/png',
    });

    return { dataUrl, blob, file, width, height, approxLocation };
  }

  // 1. Obsidian background + subtle amber cypherpunk grid (4:5 Feed / WhatsApp layout)
  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(245, 158, 11, 0.07)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // 2. Sharp outer amber bezel + red corner brackets
  const pad = 34;
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 4;
  ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);

  const drawCorner = (x: number, y: number, dx: number, dy: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(x, y + dy * 48);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * 48, y);
    ctx.stroke();
  };
  drawCorner(pad, pad, 1, 1, '#ef4444');
  drawCorner(width - pad, pad, -1, 1, '#ef4444');
  drawCorner(pad, height - pad, 1, -1, '#f59e0b');
  drawCorner(width - pad, height - pad, -1, -1, '#f59e0b');

  // 3. Top Cypherpunk Header Banner
  const innerX = pad + 32;
  const innerW = width - innerX * 2;
  const headerY = pad + 28;
  const headerH = 128;

  ctx.fillStyle = '#0b0b10';
  ctx.fillRect(innerX, headerY, innerW, headerH);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
  ctx.lineWidth = 2;
  ctx.strokeRect(innerX, headerY, innerW, headerH);

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(innerX + 24, headerY + 22, 168, 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 18px ${MONO}`;
  ctx.fillText('● CIVIC ALERT', innerX + 38, headerY + 45);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 38px ${MONO}`;
  ctx.fillText('CIVICPULSE', innerX + 24, headerY + 104);
  ctx.fillStyle = '#f59e0b';
  ctx.fillText(' // KOLKATA', innerX + 272, headerY + 104);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#f59e0b';
  ctx.font = `800 22px ${MONO}`;
  ctx.fillText(`WARD ${input.wardNumber} · ${borough.toUpperCase()}`, innerX + innerW - 24, headerY + 52);
  ctx.fillStyle = '#e4e4e7';
  ctx.font = `700 18px ${MONO}`;
  ctx.fillText(
    input.trackingNumber ? `REF: ${input.trackingNumber}` : 'CITIZEN SPOTLIGHT',
    innerX + innerW - 24,
    headerY + 96,
  );
  ctx.textAlign = 'left';

  // 4. Evidence Photo Frame (center-cropped cover)
  const photoY = headerY + headerH + 28;
  const photoH = format === 'story' ? 1020 : 660;

  ctx.fillStyle = '#000000';
  ctx.fillRect(innerX, photoY, innerW, photoH);

  try {
    const img = await loadImage(imageSource);
    const scale = Math.max(innerW / img.width, photoH / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const drawX = innerX + (innerW - drawW) / 2;
    const drawY = photoY + (photoH - drawH) / 2;

    ctx.save();
    ctx.beginPath();
    ctx.rect(innerX, photoY, innerW, photoH);
    ctx.clip();
    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    const grad = ctx.createLinearGradient(0, photoY + photoH - 130, 0, photoY + photoH);
    grad.addColorStop(0, 'rgba(5, 5, 7, 0)');
    grad.addColorStop(1, 'rgba(5, 5, 7, 0.85)');
    ctx.fillStyle = grad;
    ctx.fillRect(innerX, photoY + photoH - 130, innerW, 130);
    ctx.restore();
  } catch {
    ctx.fillStyle = '#18181b';
    ctx.fillRect(innerX, photoY, innerW, photoH);
    ctx.fillStyle = '#f59e0b';
    ctx.font = `700 24px ${MONO}`;
    ctx.fillText('EVIDENCE IMAGE ATTACHED', innerX + 36, photoY + photoH / 2);
  }

  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  ctx.strokeRect(innerX, photoY, innerW, photoH);

  const stampText = `${input.severity.toUpperCase()} // ${deptName.toUpperCase()}`;
  ctx.font = `800 20px ${MONO}`;
  const stampW = Math.min(innerW - 40, ctx.measureText(stampText).width + 36);
  ctx.fillStyle = input.severity === 'critical' || input.severity === 'high' ? '#dc2626' : '#f59e0b';
  ctx.fillRect(innerX + 20, photoY + photoH - 64, stampW, 44);
  ctx.fillStyle = input.severity === 'critical' || input.severity === 'high' ? '#ffffff' : '#000000';
  ctx.fillText(stampText, innerX + 38, photoY + photoH - 35);

  // 5. Problem Headline & Approx Location Telemetry Panel
  const infoY = photoY + photoH + 26;
  const footerH = 86;
  const infoH = height - pad - 24 - footerH - 20 - infoY;

  ctx.fillStyle = '#0b0b10';
  ctx.fillRect(innerX, infoY, innerW, infoH);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = 2;
  ctx.strokeRect(innerX, infoY, innerW, infoH);

  ctx.fillStyle = '#ef4444';
  ctx.fillRect(innerX, infoY, 8, infoH);

  ctx.fillStyle = '#f59e0b';
  ctx.font = `800 18px ${MONO}`;
  ctx.fillText(input.trackingNumber ? 'REPORTED ISSUE' : 'SPOTTED CIVIC ISSUE', innerX + 32, infoY + 40);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${format === 'story' ? 34 : 30}px ${MONO}`;
  const headlineLines = wrapLines(ctx, headline, innerW - 64, format === 'story' ? 3 : 2);
  let cursorY = infoY + (format === 'story' ? 88 : 82);
  for (const line of headlineLines) {
    ctx.fillText(line, innerX + 32, cursorY);
    cursorY += format === 'story' ? 44 : 40;
  }

  const divY = cursorY + 8;
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.4)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(innerX + 32, divY);
  ctx.lineTo(innerX + innerW - 32, divY);
  ctx.stroke();

  ctx.fillStyle = '#f59e0b';
  ctx.font = `800 18px ${MONO}`;
  ctx.fillText('APPROX LOCATION (PRIVACY-SAFE)', innerX + 32, divY + 38);

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 24px ${MONO}`;
  const locLines = wrapLines(ctx, approxLocation, innerW - 64, 2);
  let locY = divY + 76;
  for (const line of locLines) {
    ctx.fillText(line, innerX + 32, locY);
    locY += 34;
  }

  // 6. Bottom Branding Strip
  const footerY = height - pad - 24 - footerH;
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(innerX, footerY, innerW, footerH);

  ctx.fillStyle = '#000000';
  ctx.font = `800 22px ${MONO}`;
  ctx.fillText('CIVICPULSE KOLKATA', innerX + 26, footerY + 52);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#000000';
  ctx.font = `700 18px ${MONO}`;
  ctx.fillText(
    new Date(input.createdAt || Date.now()).toLocaleDateString('en-IN'),
    innerX + innerW - 26,
    footerY + 51,
  );
  ctx.textAlign = 'left';

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode banner PNG'))), 'image/png');
  });
  const slug = input.trackingNumber || `ward${input.wardNumber}`;
  const file = new File([blob], `civicpulse-${slug}-${format}.png`, {
    type: 'image/png',
  });

  return { dataUrl, blob, file, width, height, approxLocation };
}
