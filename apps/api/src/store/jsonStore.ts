import fs from 'node:fs/promises';
import path from 'node:path';
import type { GrievanceRecord, ResolutionStatus, UserProfile } from '@civicpulse/shared';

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
  private state: DatabaseShape = structuredClone(EMPTY_DB);
  private loaded = false;

  constructor(dataDir: string) {
    this.filePath = path.resolve(dataDir, 'civicpulse-db.json');
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      this.state = { ...structuredClone(EMPTY_DB), ...JSON.parse(raw) };
    } catch {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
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
    resolutionStatus: ResolutionStatus,
  ): Promise<GrievanceRecord | null> {
    await this.ensureLoaded();
    const record = this.state.grievances.find((g) => g.id === id);
    if (!record) return null;
    const now = new Date().toISOString();
    record.resolutionStatus = resolutionStatus;
    record.resolvedAt = resolutionStatus === 'resolved' ? now : undefined;
    record.updatedAt = now;
    await this.persist();
    return record;
  }

  async getGrievanceById(id: string): Promise<GrievanceRecord | null> {
    await this.ensureLoaded();
    return this.state.grievances.find((g) => g.id === id) ?? null;
  }
}
