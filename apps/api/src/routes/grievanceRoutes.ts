import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  CIVIC_JURISDICTIONS,
  CreateGrievanceRequestSchema,
  EndorseGrievanceRequestSchema,
  KMC_DEPARTMENTS,
  UpdateResolutionRequestSchema,
  buildRtiDraftText,
  buildSlaEscalationEmail,
  computeSlaInfo,
  getSlaHoursForDepartment,
  type DepartmentScorecardItem,
  type GrievanceRecord,
  type HotspotCluster,
  type KmcDepartmentCode,
  type PublicFeedItem,
  type ScorecardsResponse,
  type WardScorecardItem,
} from '@civicly/shared';
import type { AppConfig } from '../config.js';
import type { AuthService } from '../services/authService.js';
import type { ContentModerationService } from '../services/contentModerationService.js';
import { EmailFallbackAdapter } from '../services/submission/emailFallbackAdapter.js';
import type { GrievanceSubmissionPipeline } from '../services/submission/submissionPipeline.js';
import type { VisionReportService } from '../services/visionReportService.js';
import type { JsonStore } from '../store/jsonStore.js';

function stripDataUrlPrefix(input: string): string {
  const idx = input.indexOf('base64,');
  return idx >= 0 ? input.slice(idx + 'base64,'.length) : input;
}

function getRequestOrigin(
  request: { headers: Record<string, string | string[] | undefined> },
  config: AppConfig,
): string | undefined {
  const forwardedProto = request.headers['x-forwarded-proto'];
  const forwardedHost = request.headers['x-forwarded-host'] || request.headers.host;
  const proto = Array.isArray(forwardedProto) ? forwardedProto[0] : (forwardedProto || 'https');
  const host = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
  return config.publicBaseUrl || (host ? `${proto}://${host}` : undefined);
}

function toPublicFeedItem(record: GrievanceRecord): PublicFeedItem {
  const jCode = record.jurisdictionCode ?? record.location.jurisdictionCode ?? 'KMC';
  const jInfo = CIVIC_JURISDICTIONS[jCode];
  const resStatus = record.resolutionStatus ?? 'unresolved';
  const sla = computeSlaInfo(record.createdAt, record.departmentCode, record.severity, resStatus);
  return {
    id: record.id,
    trackingNumber: record.trackingNumber,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    status: record.status,
    resolutionStatus: resStatus,
    resolvedAt: record.resolvedAt,
    resolutionProof: record.resolutionProof,
    communityConfirmations: record.communityConfirmations ?? 0,
    endorsementCount: record.endorsementCount ?? 1,
    slaHours: sla.slaHours,
    slaBreached: sla.slaBreached,
    escalationCount: record.escalationCount ?? 0,
    lastEscalatedAt: record.lastEscalatedAt,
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
  visionService: VisionReportService,
) {
  const emailAdapter = new EmailFallbackAdapter(config);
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
      reply.header('X-Civicly-Guest-Token', ephemeralGuestSession.token);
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

  app.get('/api/v1/grievances/nearby', async (request, reply) => {
    const query = (request.query ?? {}) as {
      lat?: string;
      lng?: string;
      departmentCode?: string;
      radiusMeters?: string;
    };
    const lat = Number(query.lat);
    const lng = Number(query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return reply.status(400).send({ error: 'Valid numeric `lat` and `lng` query params are required' });
    }
    const radiusMeters = query.radiusMeters ? Number(query.radiusMeters) : 100;
    const dept = query.departmentCode && query.departmentCode in KMC_DEPARTMENTS
      ? (query.departmentCode as KmcDepartmentCode)
      : undefined;
    const matches = await store.findNearbyGrievances({
      latitude: lat,
      longitude: lng,
      radiusMeters: Number.isFinite(radiusMeters) ? radiusMeters : 100,
      departmentCode: dept,
    });
    return reply.send({ matches });
  });

  app.post('/api/v1/grievances/:id/endorse', async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = EndorseGrievanceRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid endorsement payload', issues: parsed.error.issues });
    }

    let user = await authService.verifyBearerToken(request.headers.authorization);
    if (!user) {
      const guest = await authService.createGuestSession({
        fictitiousName: parsed.data.reporterOverrideName,
      });
      user = guest.user;
      reply.header('X-Civicly-Guest-Token', guest.token);
    }

    if (parsed.data.note || parsed.data.imageBase64) {
      const mod = await moderationService.moderateContent({
        textFields: [parsed.data.note],
        imageBase64: parsed.data.imageBase64,
        mimeType: parsed.data.mimeType,
      });
      if (mod.status === 'rejected') {
        return reply.status(422).send({
          error: mod.reason || 'Endorsement blocked by safety guidelines.',
        });
      }
    }

    const { record, alreadyEndorsed } = await store.endorseGrievance(id, {
      userId: user.id,
      displayName: parsed.data.reporterOverrideName?.trim() || user.displayName,
      createdAt: new Date().toISOString(),
      note: parsed.data.note,
      hasPhoto: Boolean(parsed.data.imageBase64),
    });

    if (!record) {
      return reply.status(404).send({ error: 'Report not found' });
    }

    return reply.send({ item: toPublicFeedItem(record), alreadyEndorsed });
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

    const existing = await store.getGrievanceById(id);
    if (!existing) {
      return reply.status(404).send({ error: 'Report not found' });
    }

    let user = await authService.verifyBearerToken(request.headers.authorization);
    if (!user) {
      const guest = await authService.createGuestSession({});
      user = guest.user;
      reply.header('X-Civicly-Guest-Token', guest.token);
    }

    const action =
      parsed.data.action ??
      (parsed.data.resolutionStatus === 'unresolved'
        ? 'reopen'
        : parsed.data.afterImageBase64
          ? 'submit_proof'
          : undefined);

    if (action === 'reopen' || parsed.data.resolutionStatus === 'unresolved') {
      const updated = await store.updateGrievanceResolution(id, {
        resolutionStatus: 'unresolved',
      });
      return reply.send({ item: toPublicFeedItem(updated!) });
    }

    if (action === 'confirm_resolved') {
      const updated = await store.updateGrievanceResolution(id, {
        resolutionStatus: 'in_progress',
        confirmUserId: user.id,
      });
      return reply.send({ item: toPublicFeedItem(updated!) });
    }

    if (!parsed.data.afterImageBase64) {
      return reply.status(400).send({
        error: 'Please upload an After photo proof or use community confirmation (2 neighbors required).',
      });
    }

    const mod = await moderationService.moderateContent({
      textFields: [parsed.data.note],
      imageBase64: parsed.data.afterImageBase64,
      mimeType: parsed.data.mimeType,
    });
    if (mod.status === 'rejected') {
      return reply.status(422).send({
        error: mod.reason || 'After photo violates Civicly safety guidelines.',
      });
    }

    const verification = await visionService.verifyResolutionPhoto({
      imageBase64: parsed.data.afterImageBase64,
      mimeType: parsed.data.mimeType,
      originalTitle: existing.title,
      departmentCode: existing.departmentCode,
      note: parsed.data.note,
    });

    const photosDir = path.resolve(config.dataDir, 'photos');
    await fs.mkdir(photosDir, { recursive: true });
    const ext =
      parsed.data.mimeType === 'image/png'
        ? 'png'
        : parsed.data.mimeType === 'image/webp'
          ? 'webp'
          : 'jpg';
    await fs.writeFile(
      path.join(photosDir, `${id}-after.${ext}`),
      Buffer.from(stripDataUrlPrefix(parsed.data.afterImageBase64), 'base64'),
    );

    const origin = getRequestOrigin(request, config)?.replace(/\/+$/, '');
    const afterPhotoUrl = origin ? `${origin}/api/v1/grievances/${id}/after-photo` : undefined;

    const updated = await store.updateGrievanceResolution(id, {
      resolutionStatus: verification.cleared ? 'resolved' : 'in_progress',
      resolutionProof: {
        submittedByUserId: user.id,
        submittedByName: user.displayName,
        submittedAt: new Date().toISOString(),
        afterPhotoUrl,
        afterImagePreviewDataUrl: parsed.data.afterImageBase64.startsWith('data:')
          ? parsed.data.afterImageBase64
          : `data:${parsed.data.mimeType};base64,${parsed.data.afterImageBase64}`,
        note: parsed.data.note,
        aiVerifiedCleared: verification.cleared,
        aiVerificationReason: verification.reason,
      },
    });

    return reply.send({ item: toPublicFeedItem(updated!) });
  });

  app.get('/api/v1/grievances/:id/after-photo', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!/^grv_[a-f0-9-]+$/i.test(id)) {
      return reply.status(400).send({ error: 'Invalid grievance ID' });
    }
    const photosDir = path.resolve(config.dataDir, 'photos');
    for (const [ext, mime] of [
      ['jpg', 'image/jpeg'],
      ['png', 'image/png'],
      ['webp', 'image/webp'],
    ] as const) {
      const candidate = path.join(photosDir, `${id}-after.${ext}`);
      try {
        const bytes = await fs.readFile(candidate);
        reply.header('Content-Type', mime);
        reply.header('Cache-Control', 'public, max-age=86400');
        return reply.send(bytes);
      } catch {
        // try next extension
      }
    }
    return reply.status(404).send({ error: 'After photo evidence not found' });
  });

  app.get('/api/v1/scorecards', async (_request, reply) => {
    const all = await store.listAllGrievances(200);
    const visible = all.filter(
      (r) =>
        r.feedVisible !== false &&
        r.moderationStatus !== 'rejected' &&
        r.moderationStatus !== 'pending_review',
    );

    const wardMap = new Map<
      string,
      {
        item: WardScorecardItem;
        latSum: number;
        lngSum: number;
        resHoursSum: number;
        resHoursCount: number;
      }
    >();
    const deptMap = new Map<
      KmcDepartmentCode,
      { item: DepartmentScorecardItem; resHoursSum: number; resHoursCount: number }
    >();

    for (const code of Object.keys(KMC_DEPARTMENTS) as KmcDepartmentCode[]) {
      deptMap.set(code, {
        item: {
          departmentCode: code,
          departmentName: KMC_DEPARTMENTS[code].name,
          total: 0,
          resolved: 0,
          unresolved: 0,
          avgResolutionHours: null,
          slaHours: getSlaHoursForDepartment(code),
        },
        resHoursSum: 0,
        resHoursCount: 0,
      });
    }

    let totalResolved = 0;
    let totalEndorsements = 0;
    let globalResHoursSum = 0;
    let globalResHoursCount = 0;
    let slaBreachedCount = 0;
    const hotspots: HotspotCluster[] = [];

    for (const rec of visible) {
      const jCode = rec.jurisdictionCode ?? rec.location.jurisdictionCode ?? 'KMC';
      const jInfo = CIVIC_JURISDICTIONS[jCode];
      const resStatus = rec.resolutionStatus ?? 'unresolved';
      const endorsements = rec.endorsementCount ?? 1;
      const sla = computeSlaInfo(rec.createdAt, rec.departmentCode, rec.severity, resStatus);

      totalEndorsements += endorsements;
      if (sla.slaBreached) slaBreachedCount += 1;

      let resHours: number | null = null;
      if (resStatus === 'resolved' && rec.resolvedAt) {
        totalResolved += 1;
        const diff = new Date(rec.resolvedAt).getTime() - new Date(rec.createdAt).getTime();
        if (Number.isFinite(diff) && diff >= 0) {
          resHours = Math.round((diff / 3600000) * 10) / 10;
          globalResHoursSum += resHours;
          globalResHoursCount += 1;
        }
      }

      const wardKey = rec.location.wardNumber
        ? `${jCode}:W${rec.location.wardNumber}`
        : `${jCode}:AREA`;
      let wardEntry = wardMap.get(wardKey);
      if (!wardEntry) {
        wardEntry = {
          item: {
            key: wardKey,
            jurisdictionCode: jCode,
            jurisdictionName: jInfo.shortName,
            wardNumber: rec.location.wardNumber,
            boroughRoman: rec.location.boroughRoman,
            total: 0,
            resolved: 0,
            inProgress: 0,
            unresolved: 0,
            endorsements: 0,
            avgResolutionHours: null,
            slaBreachedCount: 0,
            centerLat: rec.location.latitude,
            centerLng: rec.location.longitude,
          },
          latSum: 0,
          lngSum: 0,
          resHoursSum: 0,
          resHoursCount: 0,
        };
        wardMap.set(wardKey, wardEntry);
      }

      wardEntry.item.total += 1;
      wardEntry.item.endorsements += endorsements;
      if (resStatus === 'resolved') wardEntry.item.resolved += 1;
      else if (resStatus === 'in_progress') wardEntry.item.inProgress += 1;
      else wardEntry.item.unresolved += 1;
      if (sla.slaBreached) wardEntry.item.slaBreachedCount += 1;
      wardEntry.latSum += rec.location.latitude;
      wardEntry.lngSum += rec.location.longitude;
      if (resHours !== null) {
        wardEntry.resHoursSum += resHours;
        wardEntry.resHoursCount += 1;
      }

      const dEntry = deptMap.get(rec.departmentCode);
      if (dEntry) {
        dEntry.item.total += 1;
        if (resStatus === 'resolved') dEntry.item.resolved += 1;
        else dEntry.item.unresolved += 1;
        if (resHours !== null) {
          dEntry.resHoursSum += resHours;
          dEntry.resHoursCount += 1;
        }
      }

      const sevWeight =
        rec.severity === 'critical' ? 4 : rec.severity === 'high' ? 3 : rec.severity === 'medium' ? 2 : 1;
      hotspots.push({
        id: rec.id,
        title: rec.title,
        departmentCode: rec.departmentCode,
        severity: rec.severity,
        resolutionStatus: resStatus,
        latitude: rec.location.latitude,
        longitude: rec.location.longitude,
        wardNumber: rec.location.wardNumber,
        boroughRoman: rec.location.boroughRoman,
        jurisdictionCode: jCode,
        weight: resStatus === 'resolved' ? 0.4 : sevWeight + Math.min(5, endorsements - 1),
        endorsementCount: endorsements,
      });
    }

    const wards = Array.from(wardMap.values())
      .map((entry) => ({
        ...entry.item,
        centerLat: entry.latSum / entry.item.total,
        centerLng: entry.lngSum / entry.item.total,
        avgResolutionHours:
          entry.resHoursCount > 0
            ? Math.round((entry.resHoursSum / entry.resHoursCount) * 10) / 10
            : null,
      }))
      .sort((a, b) => b.unresolved - a.unresolved || b.total - a.total);

    const departments = Array.from(deptMap.values())
      .map((entry) => ({
        ...entry.item,
        avgResolutionHours:
          entry.resHoursCount > 0
            ? Math.round((entry.resHoursSum / entry.resHoursCount) * 10) / 10
            : null,
      }))
      .filter((d) => d.total > 0)
      .sort((a, b) => b.total - a.total);

    const response: ScorecardsResponse = {
      generatedAt: new Date().toISOString(),
      summary: {
        totalReports: visible.length,
        resolvedReports: totalResolved,
        unresolvedReports: visible.length - totalResolved,
        totalEndorsements,
        avgResolutionHours:
          globalResHoursCount > 0
            ? Math.round((globalResHoursSum / globalResHoursCount) * 10) / 10
            : null,
        slaBreachedCount,
      },
      wards,
      departments,
      hotspots,
    };

    return reply.send(response);
  });

  app.post('/api/v1/grievances/:id/escalate', async (request, reply) => {
    const { id } = request.params as { id: string };
    const record = await store.getGrievanceById(id);
    if (!record) {
      return reply.status(404).send({ error: 'Report not found' });
    }

    const sla = computeSlaInfo(
      record.createdAt,
      record.departmentCode,
      record.severity,
      record.resolutionStatus ?? 'unresolved',
    );
    const endorsements = record.endorsementCount ?? 1;
    const email = buildSlaEscalationEmail({
      trackingNumber: record.trackingNumber,
      createdAt: record.createdAt,
      title: record.title,
      severity: record.severity,
      endorsementCount: endorsements,
      elapsedHours: sla.elapsedHours,
      slaHours: sla.slaHours,
      payload: record.kmcPayload,
    });

    const emailAttempt = await emailAdapter.sendCustomEmail({
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
      referenceTag: record.trackingNumber,
    });

    const updated = await store.recordEscalation(id);
    const rtiDraftText = buildRtiDraftText({
      trackingNumber: record.trackingNumber,
      createdAt: record.createdAt,
      title: record.title,
      elapsedHours: sla.elapsedHours,
      endorsementCount: endorsements,
      payload: record.kmcPayload,
    });

    const commissionerMailtoUrl = `mailto:${email.to.join(',')}?subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(email.text)}`;

    return reply.send({
      grievanceId: id,
      trackingNumber: record.trackingNumber,
      escalationCount: updated?.escalationCount ?? 1,
      lastEscalatedAt: updated?.lastEscalatedAt ?? new Date().toISOString(),
      emailAttempt,
      rtiDraftText,
      commissionerMailtoUrl,
    });
  });

  app.post('/api/v1/sla/check', async (_request, reply) => {
    const all = await store.listAllGrievances(200);
    const escalatedIds: string[] = [];
    const nowMs = Date.now();

    for (const rec of all) {
      if (rec.resolutionStatus === 'resolved') continue;
      if (rec.severity !== 'high' && rec.severity !== 'critical') continue;

      const sla = computeSlaInfo(rec.createdAt, rec.departmentCode, rec.severity, 'unresolved');
      if (!sla.slaBreached) continue;

      if (rec.lastEscalatedAt) {
        const sinceLast = nowMs - new Date(rec.lastEscalatedAt).getTime();
        if (sinceLast < 24 * 3600 * 1000) continue;
      }

      const email = buildSlaEscalationEmail({
        trackingNumber: rec.trackingNumber,
        createdAt: rec.createdAt,
        title: rec.title,
        severity: rec.severity,
        endorsementCount: rec.endorsementCount ?? 1,
        elapsedHours: sla.elapsedHours,
        slaHours: sla.slaHours,
        payload: rec.kmcPayload,
      });

      await emailAdapter.sendCustomEmail({
        to: email.to,
        subject: email.subject,
        text: email.text,
        html: email.html,
        referenceTag: rec.trackingNumber,
      });
      await store.recordEscalation(rec.id);
      escalatedIds.push(rec.id);
    }

    return reply.send({
      checked: all.length,
      escalatedCount: escalatedIds.length,
      escalatedIds,
    });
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
