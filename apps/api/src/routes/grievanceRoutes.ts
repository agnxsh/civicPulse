import type { FastifyInstance } from 'fastify';
import { CreateGrievanceRequestSchema } from '@civicpulse/shared';
import type { AuthService } from '../services/authService.js';
import type { GrievanceSubmissionPipeline } from '../services/submission/submissionPipeline.js';
import type { JsonStore } from '../store/jsonStore.js';

export async function registerGrievanceRoutes(
  app: FastifyInstance,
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

    // Allow authenticated users OR seamless instant guest submission with fictitious name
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

    const record = await pipeline.submit(parsed.data, user);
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
}
