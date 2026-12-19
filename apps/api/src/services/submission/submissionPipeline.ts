import crypto from 'node:crypto';
import {
  buildKmcPortalPayload,
  buildKmcWhatsAppLink,
  resolveAuthorityEmails,
  type CreateGrievanceRequest,
  type GrievanceRecord,
  type GrievanceStatus,
  type SubmissionAttempt,
  type UserProfile,
} from '@civicpulse/shared';
import type { AppConfig } from '../../config.js';
import { enrichKolkataLocation } from '../geocodingService.js';
import { EmailFallbackAdapter } from './emailFallbackAdapter.js';
import { KmcPortalAdapter } from './portalAdapter.js';

export class GrievanceSubmissionPipeline {
  private readonly portalAdapter: KmcPortalAdapter;
  private readonly emailAdapter: EmailFallbackAdapter;

  constructor(private readonly config: AppConfig) {
    this.portalAdapter = new KmcPortalAdapter(config);
    this.emailAdapter = new EmailFallbackAdapter(config);
  }

  async submit(input: CreateGrievanceRequest, user: UserProfile): Promise<GrievanceRecord> {
    const now = new Date().toISOString();
    const id = `grv_${crypto.randomUUID()}`;
    const shortCode = crypto.randomBytes(3).toString('hex').toUpperCase();
    const trackingNumber = `KOL-${new Date().getFullYear()}-${shortCode}`;

    const enrichedLocation = await enrichKolkataLocation(input.location);
    const enrichedInput: CreateGrievanceRequest = {
      ...input,
      location: enrichedLocation,
    };

    const kmcPayload = buildKmcPortalPayload(enrichedInput, user);
    const authorityEmails = resolveAuthorityEmails(input.departmentCode, kmcPayload.wardNo);
    const whatsappDeepLink = buildKmcWhatsAppLink(trackingNumber, kmcPayload, input.title);
    const isFictitious = user.isFictitiousName || Boolean(input.reporterOverrideName?.trim());

    const attempts: SubmissionAttempt[] = [];
    let status: GrievanceStatus = 'needs_manual_action';

    // Step 1: Try Kolkata civic portal adapter first (unless user/config requested email directly)
    const shouldAttemptPortal =
      !input.preferEmailFallback && this.config.submissionMode !== 'email_only';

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
      kmcPayload,
      authorityEmails,
      whatsappDeepLink,
      attempts,
    };
  }
}
