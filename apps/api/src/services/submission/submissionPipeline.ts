import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  CIVIC_JURISDICTIONS,
  buildKmcMailtoLink,
  buildKmcPortalPayload,
  buildKmcWhatsAppLink,
  buildKmcWhatsAppMessage,
  resolveAuthorityEmails,
  type CivicJurisdictionCode,
  type CreateGrievanceRequest,
  type GrievanceRecord,
  type GrievanceStatus,
  type ModerationDecision,
  type SubmissionAttempt,
  type UserProfile,
} from '@civicpulse/shared';
import type { AppConfig } from '../../config.js';
import { enrichKolkataLocation } from '../geocodingService.js';
import { EmailFallbackAdapter } from './emailFallbackAdapter.js';
import { KmcPortalAdapter } from './portalAdapter.js';

function stripDataUrlPrefix(input: string): string {
  const idx = input.indexOf('base64,');
  return idx >= 0 ? input.slice(idx + 'base64,'.length) : input;
}

export class GrievanceSubmissionPipeline {
  private readonly portalAdapter: KmcPortalAdapter;
  private readonly emailAdapter: EmailFallbackAdapter;

  constructor(private readonly config: AppConfig) {
    this.portalAdapter = new KmcPortalAdapter(config);
    this.emailAdapter = new EmailFallbackAdapter(config);
  }

  private async persistEvidencePhoto(
    id: string,
    imageBase64: string,
    mimeType: string,
  ): Promise<void> {
    const photosDir = path.resolve(this.config.dataDir, 'photos');
    await fs.mkdir(photosDir, { recursive: true });
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const filePath = path.join(photosDir, `${id}.${ext}`);
    const buffer = Buffer.from(stripDataUrlPrefix(imageBase64), 'base64');
    await fs.writeFile(filePath, buffer);
  }

  async submit(
    input: CreateGrievanceRequest,
    user: UserProfile,
    requestOrigin?: string,
    moderation?: ModerationDecision,
  ): Promise<GrievanceRecord> {
    const now = new Date().toISOString();
    const id = `grv_${crypto.randomUUID()}`;
    const shortCode = crypto.randomBytes(3).toString('hex').toUpperCase();
    const trackingNumber = `KOL-${new Date().getFullYear()}-${shortCode}`;

    const isFeedVisible = moderation ? moderation.feedVisible : true;

    // Save photo to disk only when content passed safety screening
    if (isFeedVisible) {
      await this.persistEvidencePhoto(id, input.imageBase64, input.mimeType).catch(() => {});
    }

    const origin = (requestOrigin || this.config.publicBaseUrl || '').replace(/\/+$/, '');
    const photoUrl = isFeedVisible && origin ? `${origin}/api/v1/grievances/${id}/photo` : undefined;

    const enrichedLocation = await enrichKolkataLocation(input.location);
    const enrichedInput: CreateGrievanceRequest = {
      ...input,
      location: enrichedLocation,
    };

    const kmcPayload = buildKmcPortalPayload(enrichedInput, user);
    const jurisdictionCode: CivicJurisdictionCode =
      enrichedLocation.jurisdictionCode ?? kmcPayload.jurisdictionCode ?? 'KMC';
    const jurisdiction = CIVIC_JURISDICTIONS[jurisdictionCode];
    const authorityEmails = resolveAuthorityEmails(
      input.departmentCode,
      kmcPayload.wardNo,
      jurisdictionCode,
    );
    const isFictitious = user.isFictitiousName || Boolean(input.reporterOverrideName?.trim());
    const whatsappMessage = buildKmcWhatsAppMessage(trackingNumber, kmcPayload, input.title, photoUrl);
    const whatsappDeepLink = buildKmcWhatsAppLink(trackingNumber, kmcPayload, input.title, photoUrl);
    const mailtoFallbackUrl = buildKmcMailtoLink(
      trackingNumber,
      kmcPayload,
      input.title,
      input.severity,
      isFictitious,
      photoUrl,
    );

    const attempts: SubmissionAttempt[] = [];
    let status: GrievanceStatus = 'needs_manual_action';

    // Step 1: Try KMC portal adapter for KMC reports (for BMC/NKDA/North & South 24 Pgs, dispatch via their official email + portal link)
    const shouldAttemptPortal =
      jurisdictionCode === 'KMC' &&
      !input.preferEmailFallback &&
      this.config.submissionMode !== 'email_only';

    if (shouldAttemptPortal) {
      const portalAttempt = await this.portalAdapter.submit({
        trackingNumber,
        title: input.title,
        payload: kmcPayload,
        imageBase64: input.imageBase64,
        mimeType: input.mimeType,
      });
      attempts.push(portalAttempt);

      if (portalAttempt.success) {
        status =
          portalAttempt.channel === 'dry_run' ? 'simulated_dry_run' : 'submitted_portal';
      }
    }

    // Step 2: Worst-case automatic email fallback if portal failed or was skipped
    if (status === 'needs_manual_action') {
      if (this.config.submissionMode === 'dry_run' && input.preferEmailFallback) {
        attempts.push({
          channel: 'dry_run',
          attemptedAt: new Date().toISOString(),
          success: true,
          referenceId: `MAIL-DRY-${trackingNumber}`,
          target: authorityEmails.join(', '),
          message:
            'Dry-run mode: Formal KMC fallback email with attached photo composed (SMTP delivery skipped in dry_run).',
        });
        status = 'simulated_dry_run';
      } else {
        const emailAttempt = await this.emailAdapter.send({
          trackingNumber,
          title: input.title,
          severity: input.severity,
          isFictitious,
          payload: kmcPayload,
          imageBase64: input.imageBase64,
          mimeType: input.mimeType,
          photoUrl,
        });
        attempts.push(emailAttempt);

        if (emailAttempt.success) {
          status = 'submitted_email_fallback';
        }
      }
    }

    const previewPrefix = input.imageBase64.startsWith('data:')
      ? input.imageBase64
      : `data:${input.mimeType};base64,${input.imageBase64}`;

    return {
      id,
      trackingNumber,
      createdAt: now,
      updatedAt: now,
      status,
      resolutionStatus: 'unresolved',
      moderationStatus: moderation?.status ?? 'approved',
      feedVisible: isFeedVisible,
      moderationReason: moderation?.reason,
      moderationCategories: moderation?.categories,
      userId: user.id,
      reporterDisplayName: kmcPayload.complainantName,
      reporterAuthProvider: user.provider,
      isFictitiousReporter: isFictitious,
      title: input.title,
      description: input.description,
      departmentCode: input.departmentCode,
      complaintSubcategory: input.complaintSubcategory,
      severity: input.severity,
      location: enrichedLocation,
      imagePreviewDataUrl: previewPrefix.length <= 250_000 ? previewPrefix : undefined,
      photoUrl,
      kmcPayload,
      jurisdictionCode,
      jurisdictionName: jurisdiction.name,
      officialPortalUrl: jurisdiction.portalUrl,
      authorityEmails,
      whatsappMessage,
      whatsappDeepLink,
      mailtoFallbackUrl,
      attempts,
    };
  }
}
