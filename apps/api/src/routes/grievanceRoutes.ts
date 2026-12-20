import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { CreateGrievanceRequestSchema } from '@civicpulse/shared';
import type { AppConfig } from '../config.js';
import type { AuthService } from '../services/authService.js';
import type { GrievanceSubmissionPipeline } from '../services/submission/submissionPipeline.js';
import type { JsonStore } from '../store/jsonStore.js';

export async function registerGrievanceRoutes(
  app: FastifyInstance,
  config: AppConfig,
  authService: AuthService,
  pipeline: GrievanceSubmissionPipeline,
  store: JsonStore,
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

    const record = await pipeline.submit(parsed.data, user, requestOrigin);
    await store.saveGrievance(record);

    if (ephemeralGuestSession) {
      reply.header('X-CivicPulse-Guest-Token', ephemeralGuestSession.token);
    }

    return reply.status(201).send(record);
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
