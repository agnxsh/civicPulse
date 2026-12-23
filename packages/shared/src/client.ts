import type {
  AiAnalysisResult,
  AnalyzePhotoRequest,
  AppleAuthRequest,
  AuthProvidersConfig,
  AuthSession,
  CreateGrievanceRequest,
  EndorseGrievanceRequest,
  GeoLocation,
  GoogleAuthRequest,
  GrievanceRecord,
  GuestAuthRequest,
  NearbyDuplicateMatch,
  OtpRequest,
  OtpVerify,
  PublicFeedItem,
  ResolutionStatus,
  ScorecardsResponse,
  SlaEscalationResponse,
  TranscribeVoiceRequest,
  TranscribeVoiceResult,
  UpdateResolutionRequest,
  UserProfile,
} from './types.js';

export interface CiviclyClientOptions {
  baseUrl: string;
  getToken?: () => string | null | undefined | Promise<string | null | undefined>;
}

export class CiviclyApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'CiviclyApiError';
  }
}

export class CiviclyClient {
  private readonly baseUrl: string;
  private readonly getToken?: CiviclyClientOptions['getToken'];

  constructor(options: CiviclyClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.getToken = options.getToken;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await this.getToken?.();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const errorText =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error?: unknown }).error)
          : '';
      const msg = errorText || `Request failed with status ${response.status}`;
      throw new CiviclyApiError(response.status, msg, data);
    }

    return data as T;
  }

  // --- Auth ---

  getAuthProviders(): Promise<AuthProvidersConfig> {
    return this.request<AuthProvidersConfig>('/api/v1/auth/providers', { method: 'GET' });
  }

  authAsGuest(input: GuestAuthRequest): Promise<AuthSession> {
    return this.request<AuthSession>('/api/v1/auth/guest', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  requestOtp(input: OtpRequest): Promise<{ sent: boolean; expiresInSeconds: number; devOtp?: string }> {
    return this.request('/api/v1/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  verifyOtp(input: OtpVerify): Promise<AuthSession> {
    return this.request<AuthSession>('/api/v1/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  authWithGoogle(input: GoogleAuthRequest): Promise<AuthSession> {
    return this.request<AuthSession>('/api/v1/auth/google', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  authWithApple(input: AppleAuthRequest): Promise<AuthSession> {
    return this.request<AuthSession>('/api/v1/auth/apple', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getMe(): Promise<{ user: UserProfile }> {
    return this.request('/api/v1/auth/me', { method: 'GET' });
  }

  // --- Vision AI Report Generation ---

  analyzePhoto(input: AnalyzePhotoRequest): Promise<AiAnalysisResult> {
    return this.request<AiAnalysisResult>('/api/v1/reports/analyze', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  // --- Kolkata Location & Exact KMC Ward Resolution ---

  resolveLocation(input: {
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
    streetAddress?: string;
    addressText?: string;
    landmark?: string;
    locality?: string;
    pincode?: string;
  }): Promise<GeoLocation> {
    return this.request('/api/v1/location/resolve', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  searchLocation(query: string): Promise<{ results: Array<GeoLocation> }> {
    return this.request(`/api/v1/location/search?q=${encodeURIComponent(query)}`, {
      method: 'GET',
    });
  }

  // --- Grievances ---

  submitGrievance(input: CreateGrievanceRequest): Promise<GrievanceRecord> {
    return this.request<GrievanceRecord>('/api/v1/grievances', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  listMyGrievances(): Promise<{ items: GrievanceRecord[] }> {
    return this.request('/api/v1/grievances', { method: 'GET' });
  }

  getGrievance(id: string): Promise<GrievanceRecord> {
    return this.request<GrievanceRecord>(`/api/v1/grievances/${encodeURIComponent(id)}`, {
      method: 'GET',
    });
  }

  listPublicFeed(opts?: {
    limit?: number;
    filter?: 'all' | 'unresolved' | 'resolved';
  }): Promise<{
    items: PublicFeedItem[];
    total: number;
    resolvedCount: number;
    unresolvedCount: number;
  }> {
    const params = new URLSearchParams();
    if (opts?.limit) params.set('limit', String(opts.limit));
    if (opts?.filter && opts.filter !== 'all') params.set('filter', opts.filter);
    const qs = params.toString();
    return this.request(`/api/v1/feed${qs ? `?${qs}` : ''}`, { method: 'GET' });
  }

  updateResolutionStatus(
    id: string,
    resolutionStatusOrPayload: ResolutionStatus | UpdateResolutionRequest,
  ): Promise<{ item: PublicFeedItem }> {
    const payload: UpdateResolutionRequest =
      typeof resolutionStatusOrPayload === 'string'
        ? { resolutionStatus: resolutionStatusOrPayload, mimeType: 'image/jpeg' }
        : resolutionStatusOrPayload;
    return this.request(`/api/v1/grievances/${encodeURIComponent(id)}/resolution`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  findNearbyGrievances(params: {
    lat: number;
    lng: number;
    departmentCode?: string;
    radiusMeters?: number;
  }): Promise<{ matches: NearbyDuplicateMatch[] }> {
    const qs = new URLSearchParams({
      lat: String(params.lat),
      lng: String(params.lng),
    });
    if (params.departmentCode) qs.set('departmentCode', params.departmentCode);
    if (params.radiusMeters) qs.set('radiusMeters', String(params.radiusMeters));
    return this.request(`/api/v1/grievances/nearby?${qs.toString()}`, { method: 'GET' });
  }

  endorseGrievance(
    id: string,
    input: EndorseGrievanceRequest = { mimeType: 'image/jpeg' },
  ): Promise<{ item: PublicFeedItem; alreadyEndorsed?: boolean }> {
    return this.request(`/api/v1/grievances/${encodeURIComponent(id)}/endorse`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  getScorecards(): Promise<ScorecardsResponse> {
    return this.request<ScorecardsResponse>('/api/v1/scorecards', { method: 'GET' });
  }

  escalateGrievance(id: string): Promise<SlaEscalationResponse> {
    return this.request<SlaEscalationResponse>(`/api/v1/grievances/${encodeURIComponent(id)}/escalate`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  transcribeVoice(input: TranscribeVoiceRequest): Promise<TranscribeVoiceResult> {
    return this.request<TranscribeVoiceResult>('/api/v1/reports/transcribe-voice', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }
}
