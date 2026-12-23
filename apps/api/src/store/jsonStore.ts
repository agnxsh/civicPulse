import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  haversineMeters,
  type GrievanceEndorsement,
  type GrievanceRecord,
  type KmcDepartmentCode,
  type NearbyDuplicateMatch,
  type ResolutionProof,
  type ResolutionStatus,
  type UserProfile,
} from '@civicly/shared';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const HISTORICAL_SEED_PATH = path.resolve(MODULE_DIR, '../data/historical-grievances.json');

export interface OtpChallengeRecord {
  channel: 'phone' | 'email';
  destination: string;
  codeHash: string;
  expiresAt: string;
  attempts: number;
}

interface DatabaseShape {
  users: Record<string, UserProfile>;
  otpChallenges: Record<string, OtpChallengeRecord>;
  grievances: GrievanceRecord[];
}

const EMPTY_DB: DatabaseShape = {
  users: {},
  otpChallenges: {},
  grievances: [],
};

/**
 * Lightweight atomic JSON store for zero-config local execution.
 * Swap with the Prisma/PostgreSQL schema in `prisma/schema.prisma` for multi-instance production.
 */
export class JsonStore {
  private readonly filePath: string;
  private readonly seedHistorical: boolean;
  private state: DatabaseShape = structuredClone(EMPTY_DB);
  private loaded = false;

  constructor(dataDir: string, options?: { seedHistorical?: boolean }) {
    this.filePath = path.resolve(dataDir, 'civicly-db.json');
    this.seedHistorical = options?.seedHistorical ?? false;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    let needsPersist = false;
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      this.state = { ...structuredClone(EMPTY_DB), ...JSON.parse(raw) };
    } catch {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      needsPersist = true;
    }

    if (this.seedHistorical) {
      try {
        const seedRaw = await fs.readFile(HISTORICAL_SEED_PATH, 'utf8');
        const seedRecords = JSON.parse(seedRaw) as GrievanceRecord[];
        const existingIds = new Set(this.state.grievances.map((g) => g.id));
        let added = false;
        for (const rec of seedRecords) {
          if (!existingIds.has(rec.id)) {
            this.state.grievances.push(rec);
            existingIds.add(rec.id);
            added = true;
          }
        }
        if (added) {
          this.state.grievances.sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
          );
          needsPersist = true;
        }
      } catch {
        // Optional historical seed file not present
      }
    }

    if (needsPersist) {
      await this.persist();
    }
    this.loaded = true;
  }

  private async persist(): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
    await fs.rename(tmpPath, this.filePath);
  }

  async upsertUser(user: UserProfile): Promise<UserProfile> {
    await this.ensureLoaded();
    this.state.users[user.id] = user;
    await this.persist();
    return user;
  }

  async getUserById(id: string): Promise<UserProfile | null> {
    await this.ensureLoaded();
    return this.state.users[id] ?? null;
  }

  async findUserByContact(channel: 'phone' | 'email', destination: string): Promise<UserProfile | null> {
    await this.ensureLoaded();
    const norm = destination.trim().toLowerCase();
    for (const user of Object.values(this.state.users)) {
      if (channel === 'email' && user.email?.toLowerCase() === norm) return user;
      if (channel === 'phone' && user.phone?.toLowerCase() === norm) return user;
    }
    return null;
  }

  async saveOtpChallenge(key: string, record: OtpChallengeRecord): Promise<void> {
    await this.ensureLoaded();
    this.state.otpChallenges[key] = record;
    await this.persist();
  }

  async getOtpChallenge(key: string): Promise<OtpChallengeRecord | null> {
    await this.ensureLoaded();
    return this.state.otpChallenges[key] ?? null;
  }

  async deleteOtpChallenge(key: string): Promise<void> {
    await this.ensureLoaded();
    delete this.state.otpChallenges[key];
    await this.persist();
  }

  async saveGrievance(record: GrievanceRecord): Promise<GrievanceRecord> {
    await this.ensureLoaded();
    const idx = this.state.grievances.findIndex((g) => g.id === record.id);
    if (idx >= 0) {
      this.state.grievances[idx] = record;
    } else {
      this.state.grievances.unshift(record);
    }
    await this.persist();
    return record;
  }

  async listGrievancesByUser(userId: string): Promise<GrievanceRecord[]> {
    await this.ensureLoaded();
    return this.state.grievances.filter((g) => g.userId === userId);
  }

  async listAllGrievances(limit = 50): Promise<GrievanceRecord[]> {
    await this.ensureLoaded();
    return this.state.grievances.slice(0, Math.max(1, Math.min(200, limit)));
  }

  async updateGrievanceResolution(
    id: string,
    opts: {
      resolutionStatus: ResolutionStatus;
      resolutionProof?: ResolutionProof;
      confirmUserId?: string;
    },
  ): Promise<GrievanceRecord | null> {
    await this.ensureLoaded();
    const record = this.state.grievances.find((g) => g.id === id);
    if (!record) return null;
    const now = new Date().toISOString();

    if (opts.resolutionProof) {
      record.resolutionProof = opts.resolutionProof;
    }

    if (opts.confirmUserId) {
      const confirmed = new Set(record.confirmedByUserIds ?? []);
      confirmed.add(opts.confirmUserId);
      record.confirmedByUserIds = Array.from(confirmed);
      record.communityConfirmations = confirmed.size;
      if (confirmed.size >= 2) {
        record.resolutionStatus = 'resolved';
        record.resolvedAt = now;
      } else {
        record.resolutionStatus = opts.resolutionStatus;
      }
    } else {
      record.resolutionStatus = opts.resolutionStatus;
      record.resolvedAt = opts.resolutionStatus === 'resolved' ? now : undefined;
      if (opts.resolutionStatus === 'unresolved') {
        record.confirmedByUserIds = [];
        record.communityConfirmations = 0;
      }
    }

    record.updatedAt = now;
    await this.persist();
    return record;
  }

  async findNearbyGrievances(params: {
    latitude: number;
    longitude: number;
    radiusMeters?: number;
    departmentCode?: KmcDepartmentCode;
  }): Promise<NearbyDuplicateMatch[]> {
    await this.ensureLoaded();
    const radius = Math.max(10, Math.min(2000, params.radiusMeters ?? 100));
    const matches: NearbyDuplicateMatch[] = [];

    for (const rec of this.state.grievances) {
      if (rec.feedVisible === false || rec.moderationStatus === 'rejected') continue;
      if (rec.resolutionStatus === 'resolved') continue;
      if (params.departmentCode && rec.departmentCode !== params.departmentCode) continue;

      const distanceMeters = haversineMeters(
        params.latitude,
        params.longitude,
        rec.location.latitude,
        rec.location.longitude,
      );
      if (distanceMeters <= radius) {
        matches.push({
          id: rec.id,
          trackingNumber: rec.trackingNumber,
          title: rec.title,
          departmentCode: rec.departmentCode,
          severity: rec.severity,
          resolutionStatus: rec.resolutionStatus ?? 'unresolved',
          distanceMeters,
          endorsementCount: rec.endorsementCount ?? 1,
          createdAt: rec.createdAt,
          photoUrl: rec.photoUrl,
          imagePreviewDataUrl: rec.imagePreviewDataUrl,
          landmark: rec.location.landmark || rec.location.locality,
        });
      }
    }

    return matches.sort((a, b) => a.distanceMeters - b.distanceMeters).slice(0, 10);
  }

  async endorseGrievance(
    id: string,
    endorsement: GrievanceEndorsement,
  ): Promise<{ record: GrievanceRecord | null; alreadyEndorsed: boolean }> {
    await this.ensureLoaded();
    const record = this.state.grievances.find((g) => g.id === id);
    if (!record) return { record: null, alreadyEndorsed: false };

    const endorsedSet = new Set(record.endorsedByUserIds ?? [record.userId]);
    if (endorsedSet.has(endorsement.userId)) {
      return { record, alreadyEndorsed: true };
    }

    endorsedSet.add(endorsement.userId);
    record.endorsedByUserIds = Array.from(endorsedSet);
    record.endorsements = [...(record.endorsements ?? []), endorsement];
    record.endorsementCount = endorsedSet.size;

    // Urgency multiplier: bump severity when many citizens endorse the same issue
    if (record.endorsementCount >= 10 && record.severity !== 'critical') {
      record.severity = 'critical';
    } else if (record.endorsementCount >= 5 && (record.severity === 'low' || record.severity === 'medium')) {
      record.severity = 'high';
    }

    record.updatedAt = new Date().toISOString();
    await this.persist();
    return { record, alreadyEndorsed: false };
  }

  async recordEscalation(id: string): Promise<GrievanceRecord | null> {
    await this.ensureLoaded();
    const record = this.state.grievances.find((g) => g.id === id);
    if (!record) return null;
    const now = new Date().toISOString();
    record.escalationCount = (record.escalationCount ?? 0) + 1;
    record.lastEscalatedAt = now;
    record.updatedAt = now;
    await this.persist();
    return record;
  }

  async getGrievanceById(id: string): Promise<GrievanceRecord | null> {
    await this.ensureLoaded();
    return this.state.grievances.find((g) => g.id === id) ?? null;
  }
}
