import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  CIVIC_JURISDICTIONS,
  CreateGrievanceRequestSchema,
  UpdateResolutionRequestSchema,
  type GrievanceRecord,
  type PublicFeedItem,
} from '@civicpulse/shared';
import type { AppConfig } from '../config.js';
import type { AuthService } from '../services/authService.js';
import type { ContentModerationService } from '../services/contentModerationService.js';
import type { GrievanceSubmissionPipeline } from '../services/submission/submissionPipeline.js';
import type { JsonStore } from '../store/jsonStore.js';

function toPublicFeedItem(record: GrievanceRecord): PublicFeedItem {
  const jCode = record.jurisdictionCode ?? record.location.jurisdictionCode ?? 'KMC';
  const jInfo = CIVIC_JURISDICTIONS[jCode];
  return {
    id: record.id,
    trackingNumber: record.trackingNumber,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    status: record.status,
    resolutionStatus: record.resolutionStatus ?? 'unresolved',
    resolvedAt: record.resolvedAt,
    reporterDisplayName: record.reporterDisplayName,
    isFictitiousReporter: record.isFictitiousReporter,
    title: record.title,
    description: record.description,
    departmentCode: record.departmentCode,
    departmentName: record.kmcPayload.departmentName,
    complaintSubcategory: record.complaintSubcategory,
    severity: record.severity,
    location: record.location,
    jurisdictionCode: jCode,
    jurisdictionName: record.jurisdictionName ?? jInfo.name,
    officialPortalUrl: record.officialPortalUrl ?? jInfo.portalUrl,
    photoUrl: record.photoUrl,
    imagePreviewDataUrl: record.imagePreviewDataUrl,
    whatsappDeepLink: record.whatsappDeepLink,
  };
}

export async function registerGrievanceRoutes(
  app: FastifyInstance,
  config: AppConfig,
  authService: AuthService,
  pipeline: GrievanceSubmissionPipeline,
  store: JsonStore,
  moderationService: ContentModerationService,
) {
  app.post('/api/v1/grievances', async (request, reply) => {
    const parsed = CreateGrievanceRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid grievance submission payload',
        issues: parsed.error.issues,
      });
    }

    let user = await authService.verifyBearerToken(request.headers.authorization);
    const candidateDisplayName =
      parsed.data.reporterOverrideName?.trim() || user?.displayName || 'Citizen Reporter';

    // Strict content moderation gate BEFORE persisting, publishing to Feed, or emailing authorities
    const moderation = await moderationService.moderateSubmission(
      parsed.data,
      candidateDisplayName,
    );
    if (moderation.status === 'rejected') {
      return reply.status(422).send({
        error:
          moderation.reason ||
          'Report blocked: offensive language, hate speech, and sexualized content are strictly prohibited.',
        moderation,
      });
    }

    let ephemeralGuestSession;
    if (!user) {
      ephemeralGuestSession = await authService.createGuestSession({
        fictitiousName: parsed.data.reporterOverrideName,
        contactEmail: parsed.data.reporterContactEmail,
        contactPhone: parsed.data.reporterContactPhone,
      });
      user = ephemeralGuestSession.user;
    }

    const forwardedProto = request.headers['x-forwarded-proto'];
    const forwardedHost = request.headers['x-forwarded-host'] || request.headers.host;
    const proto = Array.isArray(forwardedProto) ? forwardedProto[0] : (forwardedProto || 'https');
    const host = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
    const requestOrigin = config.publicBaseUrl || (host ? `${proto}://${host}` : undefined);

    const record = await pipeline.submit(parsed.data, user, requestOrigin, moderation);
    await store.saveGrievance(record);

    if (ephemeralGuestSession) {
      reply.header('X-CivicPulse-Guest-Token', ephemeralGuestSession.token);
    }

    return reply.status(201).send(record);
  });

  app.get('/api/v1/feed', async (request, reply) => {
    const query = (request.query ?? {}) as { limit?: string; filter?: string };
    const limit = Math.max(1, Math.min(100, Number.parseInt(query.limit ?? '50', 10) || 50));
    const filter = query.filter === 'resolved' || query.filter === 'unresolved' ? query.filter : 'all';

    const all = await store.listAllGrievances(200);
    // Strict defense-in-depth feed filter: never surface rejected, pending_review, hidden, or lexically unsafe records
    const safeRecords = all.filter((record) => {
      if (record.feedVisible === false) return false;
      if (record.moderationStatus === 'rejected' || record.moderationStatus === 'pending_review') {
        return false;
      }
      const lexicalCheck = moderationService.checkText([
        record.title,
        record.description,
        record.complaintSubcategory,
        record.reporterDisplayName,
        record.location.streetAddress,
        record.location.addressText,
        record.location.landmark,
        record.location.locality,
      ]);
      return lexicalCheck.status === 'approved';
    });

    const feedAll = safeRecords.map(toPublicFeedItem);
    const resolvedCount = feedAll.filter((item) => item.resolutionStatus === 'resolved').length;
    const unresolvedCount = feedAll.length - resolvedCount;

    const filtered =
      filter === 'resolved'
        ? feedAll.filter((item) => item.resolutionStatus === 'resolved')
        : filter === 'unresolved'
          ? feedAll.filter((item) => item.resolutionStatus !== 'resolved')
          : feedAll;

    return reply.send({
      items: filtered.slice(0, limit),
      total: feedAll.length,
      resolvedCount,
      unresolvedCount,
    });
  });

  app.patch('/api/v1/grievances/:id/resolution', async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = UpdateResolutionRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid resolution status payload',
        issues: parsed.error.issues,
      });
    }
    const updated = await store.updateGrievanceResolution(id, parsed.data.resolutionStatus);
    if (!updated) {
      return reply.status(404).send({ error: 'Report not found' });
    }
    return reply.send({ item: toPublicFeedItem(updated) });
  });

  app.get('/api/v1/grievances', async (request, reply) => {
    const user = await authService.verifyBearerToken(request.headers.authorization);
    if (!user) {
      return reply.status(401).send({ error: 'Authentication required to list your grievances' });
    }
    const items = await store.listGrievancesByUser(user.id);
    return reply.send({ items });
  });

  app.get('/api/v1/grievances/:id', async (request, reply) => {
    const user = await authService.verifyBearerToken(request.headers.authorization);
    if (!user) {
      return reply.status(401).send({ error: 'Authentication required' });
    }
    const { id } = request.params as { id: string };
    const record = await store.getGrievanceById(id);
    if (!record || record.userId !== user.id) {
      return reply.status(404).send({ error: 'Grievance not found' });
    }
    return reply.send(record);
  });

  // Public evidence photo endpoint so WhatsApp & KMC officials can view/preview the captured photo
  app.get('/api/v1/grievances/:id/photo', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!/^grv_[a-f0-9-]+$/i.test(id)) {
      return reply.status(400).send({ error: 'Invalid grievance ID' });
    }
    const existing = await store.getGrievanceById(id);
    if (
      existing &&
      (existing.feedVisible === false ||
        existing.moderationStatus === 'rejected' ||
        existing.moderationStatus === 'pending_review')
    ) {
      return reply.status(404).send({ error: 'Photo evidence is not publicly available' });
    }
    const photosDir = path.resolve(config.dataDir, 'photos');
    for (const [ext, mime] of [
      ['jpg', 'image/jpeg'],
      ['png', 'image/png'],
      ['webp', 'image/webp'],
    ] as const) {
      const candidate = path.join(photosDir, `${id}.${ext}`);
      try {
        const bytes = await fs.readFile(candidate);
        reply.header('Content-Type', mime);
        reply.header('Cache-Control', 'public, max-age=86400');
        return reply.send(bytes);
      } catch {
        // try next extension
      }
    }
    return reply.status(404).send({ error: 'Photo evidence not found' });
  });
}
