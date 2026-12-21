import type { FastifyInstance } from 'fastify';
import {
  AppleAuthRequestSchema,
  GoogleAuthRequestSchema,
  GuestAuthRequestSchema,
  OtpRequestSchema,
  OtpVerifySchema,
  generateFictitiousKolkataName,
} from '@civicpulse/shared';
import type { AuthService } from '../services/authService.js';
import type { ContentModerationService } from '../services/contentModerationService.js';

export async function registerAuthRoutes(
  app: FastifyInstance,
  authService: AuthService,
  moderationService: ContentModerationService,
) {
  app.get('/api/v1/auth/providers', async () => {
    return authService.getProvidersConfig();
  });

  app.get('/api/v1/auth/fictitious-name', async () => {
    return { name: generateFictitiousKolkataName() };
  });

  app.post('/api/v1/auth/guest', async (request, reply) => {
    const parsed = GuestAuthRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid guest login payload', issues: parsed.error.issues });
    }
    if (parsed.data.fictitiousName) {
      const nameCheck = moderationService.checkText([parsed.data.fictitiousName]);
      if (nameCheck.status === 'rejected') {
        return reply.status(422).send({
          error: nameCheck.reason || 'Display name violates CivicPulse community safety guidelines.',
          moderation: nameCheck,
        });
      }
    }
    const session = await authService.createGuestSession(parsed.data);
    return reply.status(201).send(session);
  });

  app.post('/api/v1/auth/otp/request', async (request, reply) => {
    const parsed = OtpRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid OTP request payload', issues: parsed.error.issues });
    }
    try {
      const result = await authService.requestOtp(parsed.data);
      return reply.send(result);
    } catch (err) {
      return reply.status(502).send({ error: err instanceof Error ? err.message : 'OTP delivery failed' });
    }
  });

  app.post('/api/v1/auth/otp/verify', async (request, reply) => {
    const parsed = OtpVerifySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid OTP verification payload', issues: parsed.error.issues });
    }
    if (parsed.data.displayName) {
      const nameCheck = moderationService.checkText([parsed.data.displayName]);
      if (nameCheck.status === 'rejected') {
        return reply.status(422).send({
          error: nameCheck.reason || 'Display name violates CivicPulse community safety guidelines.',
          moderation: nameCheck,
        });
      }
    }
    try {
      const session = await authService.verifyOtp(parsed.data);
      return reply.send(session);
    } catch (err) {
      return reply.status(401).send({ error: err instanceof Error ? err.message : 'OTP verification failed' });
    }
  });

  app.post('/api/v1/auth/google', async (request, reply) => {
    const parsed = GoogleAuthRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Missing or invalid Google idToken', issues: parsed.error.issues });
    }
    try {
      const session = await authService.authenticateGoogle(parsed.data);
      return reply.send(session);
    } catch (err) {
      return reply.status(401).send({ error: err instanceof Error ? err.message : 'Google authentication failed' });
    }
  });

  app.post('/api/v1/auth/apple', async (request, reply) => {
    const parsed = AppleAuthRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Missing or invalid Apple identityToken', issues: parsed.error.issues });
    }
    try {
      const session = await authService.authenticateApple(parsed.data);
      return reply.send(session);
    } catch (err) {
      return reply.status(401).send({ error: err instanceof Error ? err.message : 'Apple authentication failed' });
    }
  });

  app.get('/api/v1/auth/me', async (request, reply) => {
    const user = await authService.verifyBearerToken(request.headers.authorization);
    if (!user) {
      return reply.status(401).send({ error: 'Not authenticated' });
    }
    return reply.send({ user });
  });
}
