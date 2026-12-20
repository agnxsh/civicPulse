import 'dotenv/config';

export type AiProvider = 'gemini' | 'openai' | 'heuristic';
export type SubmissionMode = 'portal_api' | 'playwright' | 'email_only' | 'dry_run';
export type OtpDeliveryMode = 'console' | 'smtp' | 'twilio' | 'sms';

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  jwtSecret: string;
  corsOrigins: string[];
  dataDir: string;
  aiProvider: AiProvider;
  geminiApiKey?: string;
  geminiModel: string;
  openaiApiKey?: string;
  openaiModel: string;
  submissionMode: SubmissionMode;
  kmcPortalUrl: string;
  kmcPortalApiEndpoint?: string;
  kmcPortalApiKey?: string;
  publicBaseUrl?: string;
  brevoApiKey?: string;
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    user?: string;
    pass?: string;
    from: string;
    overrideTo?: string;
  };
  otpDeliveryMode: OtpDeliveryMode;
  twilio: {
    accountSid?: string;
    authToken?: string;
    fromNumber?: string;
    verifyServiceSid?: string;
  };
  twoFactor: {
    apiKey?: string;
    templateName?: string;
  };
  msg91: {
    authKey?: string;
    templateId?: string;
  };
  fast2sms: {
    apiKey?: string;
  };
  brevoSms: {
    enabled: boolean;
    sender: string;
  };
  googleClientIds: string[];
  googleWebClientId?: string;
  googleIosClientId?: string;
  googleAndroidClientId?: string;
  appleClientIds: string[];
  appleWebClientId?: string;
  appleIosBundleId?: string;
}

function splitCsv(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function loadConfig(): AppConfig {
  const aiProvider = (process.env.AI_PROVIDER ?? 'gemini') as AiProvider;
  const submissionMode = (process.env.CIVIC_SUBMISSION_MODE ?? 'dry_run') as SubmissionMode;
  const otpDeliveryMode = (process.env.OTP_DELIVERY_MODE ?? 'console') as OtpDeliveryMode;

  return {
    port: Number(process.env.PORT ?? 4000),
    host: process.env.HOST ?? '0.0.0.0',
    nodeEnv: process.env.NODE_ENV ?? 'development',
    jwtSecret: process.env.JWT_SECRET ?? 'dev-insecure-civicpulse-secret-change-me',
    corsOrigins: splitCsv(process.env.CORS_ORIGINS ?? 'http://localhost:3000,http://localhost:8081'),
    dataDir: process.env.DATA_DIR ?? './data',
    aiProvider,
    geminiApiKey: process.env.GEMINI_API_KEY || undefined,
    geminiModel: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
    openaiApiKey: process.env.OPENAI_API_KEY || undefined,
    openaiModel: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
    submissionMode,
    kmcPortalUrl:
      process.env.KMC_PORTAL_URL ?? 'https://www.kmcgov.in/KMCPortal/jsp/GrievanceEntry.jsp',
    kmcPortalApiEndpoint: process.env.KMC_PORTAL_API_ENDPOINT || undefined,
    kmcPortalApiKey: process.env.KMC_PORTAL_API_KEY || undefined,
    publicBaseUrl:
      process.env.PUBLIC_BASE_URL?.trim() ||
      (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : undefined),
    brevoApiKey: process.env.BREVO_API_KEY?.trim() || undefined,
    smtp: {
      host: process.env.SMTP_HOST ?? 'localhost',
      port: Number(process.env.SMTP_PORT ?? 1025),
      secure: process.env.SMTP_SECURE === 'true',
      user: process.env.SMTP_USER || undefined,
      pass: process.env.SMTP_PASS || undefined,
      from: process.env.SMTP_FROM ?? 'CivicPulse Kolkata <reports@civicpulse.local>',
      overrideTo: process.env.SMTP_FALLBACK_OVERRIDE_TO || undefined,
    },
    otpDeliveryMode,
    twilio: {
      accountSid: process.env.TWILIO_ACCOUNT_SID?.trim() || undefined,
      authToken: process.env.TWILIO_AUTH_TOKEN?.trim() || undefined,
      fromNumber: process.env.TWILIO_FROM_NUMBER?.trim() || undefined,
      verifyServiceSid: process.env.TWILIO_VERIFY_SERVICE_SID?.trim() || undefined,
    },
    twoFactor: {
      apiKey: process.env.TWO_FACTOR_API_KEY?.trim() || undefined,
      templateName: process.env.TWO_FACTOR_TEMPLATE_NAME?.trim() || undefined,
    },
    msg91: {
      authKey: process.env.MSG91_AUTH_KEY?.trim() || undefined,
      templateId: process.env.MSG91_TEMPLATE_ID?.trim() || undefined,
    },
    fast2sms: {
      apiKey: process.env.FAST2SMS_API_KEY?.trim() || undefined,
    },
    brevoSms: {
      enabled: process.env.BREVO_SMS_ENABLED === 'true',
      sender: process.env.BREVO_SMS_SENDER?.trim() || 'CivicPls',
    },
    googleClientIds: Array.from(
      new Set([
        ...splitCsv(process.env.GOOGLE_CLIENT_IDS),
        ...(process.env.GOOGLE_WEB_CLIENT_ID ? [process.env.GOOGLE_WEB_CLIENT_ID.trim()] : []),
        ...(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ? [process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID.trim()] : []),
        ...(process.env.GOOGLE_IOS_CLIENT_ID ? [process.env.GOOGLE_IOS_CLIENT_ID.trim()] : []),
        ...(process.env.GOOGLE_ANDROID_CLIENT_ID ? [process.env.GOOGLE_ANDROID_CLIENT_ID.trim()] : []),
      ]),
    ),
    googleWebClientId:
      process.env.GOOGLE_WEB_CLIENT_ID?.trim() ||
      process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ||
      splitCsv(process.env.GOOGLE_CLIENT_IDS)[0] ||
      undefined,
    googleIosClientId: process.env.GOOGLE_IOS_CLIENT_ID?.trim() || undefined,
    googleAndroidClientId: process.env.GOOGLE_ANDROID_CLIENT_ID?.trim() || undefined,
    appleClientIds: Array.from(
      new Set([
        ...splitCsv(process.env.APPLE_CLIENT_IDS),
        ...(process.env.APPLE_WEB_CLIENT_ID ? [process.env.APPLE_WEB_CLIENT_ID.trim()] : []),
        ...(process.env.NEXT_PUBLIC_APPLE_CLIENT_ID ? [process.env.NEXT_PUBLIC_APPLE_CLIENT_ID.trim()] : []),
      ]),
    ),
    appleWebClientId:
      process.env.APPLE_WEB_CLIENT_ID?.trim() ||
      process.env.NEXT_PUBLIC_APPLE_CLIENT_ID?.trim() ||
      splitCsv(process.env.APPLE_CLIENT_IDS).find((id) => id.includes('web')) ||
      splitCsv(process.env.APPLE_CLIENT_IDS)[0] ||
      undefined,
    appleIosBundleId: process.env.APPLE_IOS_BUNDLE_ID?.trim() || 'com.civicpulse.kolkata',
  };
}
