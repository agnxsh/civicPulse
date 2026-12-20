import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AnalyzePhotoRequestSchema, KMC_BOROUGHS, KMC_DEPARTMENTS } from '@civicpulse/shared';
import { enrichKolkataLocation, searchKolkataLocations } from '../services/geocodingService.js';
import type { VisionReportService } from '../services/visionReportService.js';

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

    const analysis = await visionService.analyzePhoto(parsed.data);
    return reply.send(analysis);
  });
}
