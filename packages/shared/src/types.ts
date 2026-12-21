import { z } from 'zod';

// ---------------------------------------------------------------------------
// Authentication & Reporter Identity
// ---------------------------------------------------------------------------

export const AuthProviderSchema = z.enum(['guest', 'otp', 'google', 'apple']);
export type AuthProvider = z.infer<typeof AuthProviderSchema>;

export const UserProfileSchema = z.object({
  id: z.string(),
  provider: AuthProviderSchema,
  displayName: z.string().min(2).max(80),
  isFictitiousName: z.boolean().default(false),
  email: z.string().email().optional(),
  phone: z.string().min(8).max(20).optional(),
  avatarUrl: z.string().url().optional(),
  createdAt: z.string(),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const AuthSessionSchema = z.object({
  token: z.string(),
  expiresAt: z.string(),
  user: UserProfileSchema,
});
export type AuthSession = z.infer<typeof AuthSessionSchema>;

export const GuestAuthRequestSchema = z.object({
  fictitiousName: z.string().trim().min(2).max(80).optional(),
  contactEmail: z.string().email().optional(),
  contactPhone: z.string().trim().min(10).max(15).optional(),
});
export type GuestAuthRequest = z.infer<typeof GuestAuthRequestSchema>;

export const OtpRequestSchema = z.object({
  channel: z.enum(['phone', 'email']),
  destination: z.string().trim().min(5).max(120),
});
export type OtpRequest = z.infer<typeof OtpRequestSchema>;

export const OtpVerifySchema = z.object({
  channel: z.enum(['phone', 'email']),
  destination: z.string().trim().min(5).max(120),
  code: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
  displayName: z.string().trim().min(2).max(80).optional(),
});
export type OtpVerify = z.infer<typeof OtpVerifySchema>;

export const GoogleAuthRequestSchema = z.object({
  idToken: z.string().min(10),
});
export type GoogleAuthRequest = z.infer<typeof GoogleAuthRequestSchema>;

export const AppleAuthRequestSchema = z.object({
  identityToken: z.string().min(10),
  fullName: z.string().trim().min(1).max(80).optional(),
  email: z.string().email().optional(),
});
export type AppleAuthRequest = z.infer<typeof AppleAuthRequestSchema>;

// ---------------------------------------------------------------------------
// Civic Departments & Severity
// ---------------------------------------------------------------------------

export const KmcDepartmentCodeSchema = z.enum([
  'SWM',      // Solid Waste Management (garbage, carcass, sweeping)
  'ROADS',    // Civil Engineering / Roads & Footpaths
  'DRAINAGE', // Sewerage & Drainage / Waterlogging
  'WATER',    // Water Supply / Pipe Leakage
  'LIGHTING', // Street Lighting
  'BUILDING', // Unsafe / Unauthorized Construction
  'HEALTH',   // Vector Control (Dengue/Malaria) & Sanitation
  'PARKS',    // Parks & Squares / Fallen Trees
  'TRAFFIC',  // Kolkata Police Traffic / Signals / Encroachment
  'POWER',    // CESC / WBSEDCL Hazardous Wiring / Outages
]);
export type KmcDepartmentCode = z.infer<typeof KmcDepartmentCodeSchema>;

export const CivicJurisdictionCodeSchema = z.enum([
  'KMC',
  'BMC',
  'NKDA',
  'HMC',
  'NORTH_24_PGS',
  'SOUTH_24_PGS',
]);
export type CivicJurisdictionCode = z.infer<typeof CivicJurisdictionCodeSchema>;

export const SeveritySchema = z.enum(['low', 'medium', 'high', 'critical']);
export type Severity = z.infer<typeof SeveritySchema>;

export const GeoLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().nonnegative().optional(),
  streetAddress: z.string().max(300).optional(),
  addressText: z.string().max(400).optional(),
  landmark: z.string().max(200).optional(),
  locality: z.string().max(120).optional(),
  pincode: z.string().regex(/^\d{6}$/).optional(),
  wardNumber: z.number().int().min(1).max(144).optional(),
  boroughRoman: z.string().max(8).optional(),
  wardMatchSource: z.enum(['polygon', 'osm_tag', 'nearest_ward', 'manual']).optional(),
  withinKmcLimits: z.boolean().optional(),
  jurisdictionCode: CivicJurisdictionCodeSchema.optional(),
  jurisdictionName: z.string().max(120).optional(),
});
export type GeoLocation = z.infer<typeof GeoLocationSchema>;

export const AuthProvidersConfigSchema = z.object({
  guest: z.object({ enabled: z.boolean() }),
  otp: z.object({
    enabled: z.boolean(),
    deliveryMode: z.string(),
    smsConfigured: z.boolean().optional(),
    smsProvider: z.string().optional(),
    emailConfigured: z.boolean().optional(),
  }),
  google: z.object({
    enabled: z.boolean(),
    webClientId: z.string().optional(),
    iosClientId: z.string().optional(),
    androidClientId: z.string().optional(),
  }),
  apple: z.object({
    enabled: z.boolean(),
    webClientId: z.string().optional(),
    iosBundleId: z.string().optional(),
  }),
});
export type AuthProvidersConfig = z.infer<typeof AuthProvidersConfigSchema>;

// ---------------------------------------------------------------------------
// Photo Analysis (Vision AI -> Auto-Generated Report Draft)
// ---------------------------------------------------------------------------

export const AnalyzePhotoRequestSchema = z.object({
  imageBase64: z.string().min(50, 'Captured image payload is required'),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).default('image/jpeg'),
  location: GeoLocationSchema.optional(),
  userNote: z.string().max(500).optional(),
});
export type AnalyzePhotoRequest = z.infer<typeof AnalyzePhotoRequestSchema>;

export const AiAnalysisResultSchema = z.object({
  problemDetected: z.boolean().default(true),
  noProblemMessage: z.string().max(300).optional(),
  title: z.string().max(140),
  summary: z.string().max(2000),
  departmentCode: KmcDepartmentCodeSchema,
  complaintSubcategory: z.string().min(2).max(100),
  severity: SeveritySchema,
  confidence: z.number().min(0).max(1),
  detectedObjects: z.array(z.string()).default([]),
  recommendedAction: z.string().max(500),
  suggestedLocation: GeoLocationSchema.optional(),
  aiProviderUsed: z.enum(['gemini', 'openai', 'heuristic']),
  needsIssueSelection: z.boolean().optional(),
});
export type AiAnalysisResult = z.infer<typeof AiAnalysisResultSchema>;

// ---------------------------------------------------------------------------
// KMC Portal Schema & Grievance Submission Pipeline
// ---------------------------------------------------------------------------

export const KmcPortalFormPayloadSchema = z.object({
  complainantName: z.string().min(2).max(80),
  communicationAddress: z.string().min(4).max(300),
  wardNo: z.number().int().min(1).max(144),
  borough: z.string(),
  contactNumber: z.string().max(20),
  emailId: z.string().max(120),
  departmentCode: KmcDepartmentCodeSchema,
  departmentName: z.string(),
  complaintCategory: z.string(),
  premisesOrLandmark: z.string().min(3).max(240),
  complaintDescription: z.string().min(20).max(3000),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  photoAttached: z.boolean(),
  jurisdictionCode: CivicJurisdictionCodeSchema.optional(),
  jurisdictionName: z.string().max(120).optional(),
  officialPortalUrl: z.string().url().optional(),
});
export type KmcPortalFormPayload = z.infer<typeof KmcPortalFormPayloadSchema>;

export const SubmissionChannelSchema = z.enum([
  'kmc_portal_api',
  'kmc_portal_web',
  'email_fallback',
  'dry_run',
]);
export type SubmissionChannel = z.infer<typeof SubmissionChannelSchema>;

export const SubmissionAttemptSchema = z.object({
  channel: SubmissionChannelSchema,
  attemptedAt: z.string(),
  success: z.boolean(),
  referenceId: z.string().optional(),
  target: z.string(),
  message: z.string(),
  fallbackReason: z.string().optional(),
});
export type SubmissionAttempt = z.infer<typeof SubmissionAttemptSchema>;

export const CreateGrievanceRequestSchema = z.object({
  title: z.string().trim().min(5).max(140),
  description: z.string().trim().min(20).max(3000),
  departmentCode: KmcDepartmentCodeSchema,
  complaintSubcategory: z.string().trim().min(2).max(100),
  severity: SeveritySchema,
  location: GeoLocationSchema,
  imageBase64: z.string().min(50),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).default('image/jpeg'),
  reporterOverrideName: z.string().trim().min(2).max(80).optional(),
  reporterContactEmail: z.string().email().optional(),
  reporterContactPhone: z.string().trim().min(10).max(15).optional(),
  preferEmailFallback: z.boolean().default(false),
});
export type CreateGrievanceRequest = z.infer<typeof CreateGrievanceRequestSchema>;

export const GrievanceStatusSchema = z.enum([
  'submitted_portal',
  'submitted_email_fallback',
  'simulated_dry_run',
  'needs_manual_action',
]);
export type GrievanceStatus = z.infer<typeof GrievanceStatusSchema>;

export const ResolutionStatusSchema = z.enum(['unresolved', 'in_progress', 'resolved']);
export type ResolutionStatus = z.infer<typeof ResolutionStatusSchema>;

export const ModerationStatusSchema = z.enum(['approved', 'rejected', 'pending_review']);
export type ModerationStatus = z.infer<typeof ModerationStatusSchema>;

export const ModerationCategorySchema = z.enum([
  'sexual_content',
  'hate_speech',
  'offensive_harassment',
  'graphic_violence',
  'unverified_media',
]);
export type ModerationCategory = z.infer<typeof ModerationCategorySchema>;

export const ModerationDecisionSchema = z.object({
  status: ModerationStatusSchema,
  feedVisible: z.boolean(),
  categories: z.array(ModerationCategorySchema).default([]),
  reason: z.string().max(400).optional(),
  checkedAt: z.string(),
  provider: z.enum(['lexical', 'gemini', 'openai', 'hybrid']),
});
export type ModerationDecision = z.infer<typeof ModerationDecisionSchema>;

export const UpdateResolutionRequestSchema = z.object({
  resolutionStatus: ResolutionStatusSchema,
});
export type UpdateResolutionRequest = z.infer<typeof UpdateResolutionRequestSchema>;

export const GrievanceRecordSchema = z.object({
  id: z.string(),
  trackingNumber: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  status: GrievanceStatusSchema,
  resolutionStatus: ResolutionStatusSchema.optional(),
  resolvedAt: z.string().optional(),
  moderationStatus: ModerationStatusSchema.optional(),
  feedVisible: z.boolean().optional(),
  moderationReason: z.string().max(400).optional(),
  moderationCategories: z.array(ModerationCategorySchema).optional(),
  userId: z.string(),
  reporterDisplayName: z.string(),
  reporterAuthProvider: AuthProviderSchema,
  isFictitiousReporter: z.boolean(),
  title: z.string(),
  description: z.string(),
  departmentCode: KmcDepartmentCodeSchema,
  complaintSubcategory: z.string(),
  severity: SeveritySchema,
  location: GeoLocationSchema,
  imagePreviewDataUrl: z.string().optional(),
  photoUrl: z.string().url().optional(),
  kmcPayload: KmcPortalFormPayloadSchema,
  jurisdictionCode: CivicJurisdictionCodeSchema.optional(),
  jurisdictionName: z.string().max(120).optional(),
  officialPortalUrl: z.string().url().optional(),
  authorityEmails: z.array(z.string().email()),
  whatsappMessage: z.string().optional(),
  whatsappDeepLink: z.string().url(),
  mailtoFallbackUrl: z.string().optional(),
  attempts: z.array(SubmissionAttemptSchema),
});
export type GrievanceRecord = z.infer<typeof GrievanceRecordSchema>;

export const PublicFeedItemSchema = z.object({
  id: z.string(),
  trackingNumber: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  status: GrievanceStatusSchema,
  resolutionStatus: ResolutionStatusSchema,
  resolvedAt: z.string().optional(),
  reporterDisplayName: z.string(),
  isFictitiousReporter: z.boolean(),
  title: z.string(),
  description: z.string(),
  departmentCode: KmcDepartmentCodeSchema,
  departmentName: z.string(),
  complaintSubcategory: z.string(),
  severity: SeveritySchema,
  location: GeoLocationSchema,
  jurisdictionCode: CivicJurisdictionCodeSchema.optional(),
  jurisdictionName: z.string().optional(),
  officialPortalUrl: z.string().url().optional(),
  photoUrl: z.string().url().optional(),
  imagePreviewDataUrl: z.string().optional(),
  whatsappDeepLink: z.string().url(),
});
export type PublicFeedItem = z.infer<typeof PublicFeedItemSchema>;
