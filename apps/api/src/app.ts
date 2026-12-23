import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import { loadConfig, type AppConfig } from './config.js';
import { registerAuthRoutes } from './routes/authRoutes.js';
import { registerGrievanceRoutes } from './routes/grievanceRoutes.js';
import { registerReportRoutes } from './routes/reportRoutes.js';
import { AuthService } from './services/authService.js';
import { ContentModerationService } from './services/contentModerationService.js';
import { GrievanceSubmissionPipeline } from './services/submission/submissionPipeline.js';
import { VisionReportService } from './services/visionReportService.js';
import { VoiceTranscriptionService } from './services/voiceTranscriptionService.js';
import { JsonStore } from './store/jsonStore.js';

export async function buildApp(overrideConfig?: Partial<AppConfig>) {
  const config: AppConfig = { ...loadConfig(), ...overrideConfig };
  const app = Fastify({
    logger: config.nodeEnv !== 'test',
    bodyLimit: 15 * 1024 * 1024, // 15MB for high-resolution camera captures
  });

  await app.register(cors, {
    origin: config.nodeEnv === 'development' ? true : (config.corsOrigins.length > 0 ? config.corsOrigins : true),
    credentials: true,
  });

  await app.register(multipart, {
    limits: { fileSize: 12 * 1024 * 1024 },
  });

  const store = new JsonStore(config.dataDir, { seedHistorical: config.nodeEnv !== 'test' });
  const authService = new AuthService(config, store);
  const moderationService = new ContentModerationService(config);
  const visionService = new VisionReportService(config);
  const voiceService = new VoiceTranscriptionService(config);
  const pipeline = new GrievanceSubmissionPipeline(config);

  app.get('/health', async () => ({
    ok: true,
    service: 'civicly-api',
    submissionMode: config.submissionMode,
    aiProvider: config.aiProvider,
  }));

  await registerAuthRoutes(app, authService, moderationService);
  await registerReportRoutes(app, visionService, moderationService, voiceService, store);
  await registerGrievanceRoutes(
    app,
    config,
    authService,
    pipeline,
    store,
    moderationService,
    visionService,
  );

  return app;
}
