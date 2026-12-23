import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  AnalyzePhotoRequestSchema,
  KMC_BOROUGHS,
  KMC_DEPARTMENTS,
  TranscribeVoiceRequestSchema,
} from '@civicly/shared';
import { enrichKolkataLocation, searchKolkataLocations } from '../services/geocodingService.js';
import type { ContentModerationService } from '../services/contentModerationService.js';
import type { VisionReportService } from '../services/visionReportService.js';
import type { VoiceTranscriptionService } from '../services/voiceTranscriptionService.js';
import type { JsonStore } from '../store/jsonStore.js';

const ResolveLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().nonnegative().optional(),
  streetAddress: z.string().max(300).optional(),
  addressText: z.string().max(400).optional(),
  landmark: z.string().max(200).optional(),
  locality: z.string().max(120).optional(),
  pincode: z.string().regex(/^\d{6}$/).optional(),
});

export async function registerReportRoutes(
  app: FastifyInstance,
  visionService: VisionReportService,
  moderationService: ContentModerationService,
  voiceService: VoiceTranscriptionService,
  store: JsonStore,
) {
  app.get('/api/v1/kolkata/directory', async () => {
    return {
      departments: Object.values(KMC_DEPARTMENTS),
      boroughs: KMC_BOROUGHS,
    };
  });

  app.post('/api/v1/location/resolve', async (request, reply) => {
    const parsed = ResolveLocationSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid GPS coordinates',
        issues: parsed.error.issues,
      });
    }
    const resolved = await enrichKolkataLocation(parsed.data);
    return reply.send(resolved);
  });

  app.get('/api/v1/location/search', async (request, reply) => {
    const { q } = request.query as { q?: string };
    if (!q || q.trim().length < 3) {
      return reply.status(400).send({ error: 'Query `q` must be at least 3 characters' });
    }
    const results = await searchKolkataLocations(q);
    return reply.send({ results });
  });

  app.post('/api/v1/reports/analyze', async (request, reply) => {
    const parsed = AnalyzePhotoRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid photo analysis request',
        issues: parsed.error.issues,
      });
    }

    const modCheck = await moderationService.moderateContent({
      textFields: [
        parsed.data.userNote,
        parsed.data.location?.streetAddress,
        parsed.data.location?.landmark,
        parsed.data.location?.locality,
      ],
      imageBase64: parsed.data.imageBase64,
      mimeType: parsed.data.mimeType,
    });
    if (modCheck.status === 'rejected') {
      return reply.status(422).send({
        error:
          modCheck.reason ||
          'This photo or note violates Civicly safety guidelines and cannot be uploaded.',
        moderation: modCheck,
      });
    }

    const analysis = await visionService.analyzePhoto(parsed.data);

    // Spatial clustering: check if nearby unresolved reports exist for the same department
    if (parsed.data.location && analysis.problemDetected) {
      const nearby = await store.findNearbyGrievances({
        latitude: parsed.data.location.latitude,
        longitude: parsed.data.location.longitude,
        radiusMeters: 100,
        departmentCode: analysis.departmentCode,
      });
      if (nearby.length > 0) {
        analysis.nearbyDuplicates = nearby;
      }
    }

    return reply.send(analysis);
  });

  app.post('/api/v1/reports/transcribe-voice', async (request, reply) => {
    const parsed = TranscribeVoiceRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid voice transcription request',
        issues: parsed.error.issues,
      });
    }

    const result = await voiceService.transcribe(parsed.data);
    const modCheck = moderationService.checkText([result.transcript, result.formalEnglishText]);
    if (modCheck.status === 'rejected') {
      return reply.status(422).send({
        error: modCheck.reason || 'Voice note violates Civicly safety guidelines.',
      });
    }

    return reply.send(result);
  });
}
