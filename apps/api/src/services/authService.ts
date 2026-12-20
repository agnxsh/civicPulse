import crypto from 'node:crypto';
import { SignJWT, createRemoteJWKSet, jwtVerify } from 'jose';
import nodemailer from 'nodemailer';
import {
  generateFictitiousKolkataName,
  type AppleAuthRequest,
  type AuthProvidersConfig,
  type AuthSession,
  type GoogleAuthRequest,
  type GuestAuthRequest,
  type OtpRequest,
  type OtpVerify,
  type UserProfile,
} from '@civicpulse/shared';
import type { AppConfig } from '../config.js';
import type { JsonStore } from '../store/jsonStore.js';

const GOOGLE_JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const APPLE_JWKS = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
const OTP_TTL_SECONDS = 300; // 5 minutes

export class AuthService {
  private readonly secretKey: Uint8Array;

  constructor(
    private readonly config: AppConfig,
    private readonly store: JsonStore,
  ) {
    this.secretKey = new TextEncoder().encode(config.jwtSecret);
  }

  getProvidersConfig(): AuthProvidersConfig {
    return {
      guest: { enabled: true },
      otp: { enabled: true, deliveryMode: this.config.otpDeliveryMode },
      google: {
        enabled: Boolean(this.config.googleWebClientId || this.config.googleClientIds.length > 0),
        webClientId: this.config.googleWebClientId,
        iosClientId: this.config.googleIosClientId,
        androidClientId: this.config.googleAndroidClientId,
      },
      apple: {
        enabled: Boolean(this.config.appleWebClientId || this.config.appleClientIds.length > 0),
        webClientId: this.config.appleWebClientId,
        iosBundleId: this.config.appleIosBundleId,
      },
    };
  }

  private async issueSession(user: UserProfile): Promise<AuthSession> {
    const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
    const token = await new SignJWT({
      sub: user.id,
      provider: user.provider,
      displayName: user.displayName,
      isFictitiousName: user.isFictitiousName,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
      .sign(this.secretKey);

    return { token, expiresAt, user };
  }

  async verifyBearerToken(authHeader?: string): Promise<UserProfile | null> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) return null;

    try {
      const { payload } = await jwtVerify(token, this.secretKey);
      if (!payload.sub) return null;
      return await this.store.getUserById(payload.sub);
    } catch {
      return null;
    }
  }

  async createGuestSession(input: GuestAuthRequest): Promise<AuthSession> {
    const chosenName = input.fictitiousName?.trim() || generateFictitiousKolkataName();
    const user: UserProfile = {
      id: `guest_${crypto.randomUUID()}`,
      provider: 'guest',
      displayName: chosenName,
      isFictitiousName: true,
      email: input.contactEmail,
      phone: input.contactPhone,
      createdAt: new Date().toISOString(),
    };
    await this.store.upsertUser(user);
    return this.issueSession(user);
  }

  private hashOtp(destination: string, code: string): string {
    return crypto
      .createHmac('sha256', this.config.jwtSecret)
      .update(`${destination.trim().toLowerCase()}:${code}`)
      .digest('hex');
  }

  async requestOtp(input: OtpRequest): Promise<{ sent: boolean; expiresInSeconds: number; devOtp?: string }> {
    const code = String(crypto.randomInt(100000, 999999));
    const key = `${input.channel}:${input.destination.trim().toLowerCase()}`;
    const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000).toISOString();

    await this.store.saveOtpChallenge(key, {
      channel: input.channel,
      destination: input.destination.trim(),
      codeHash: this.hashOtp(input.destination, code),
      expiresAt,
      attempts: 0,
    });

    if (this.config.otpDeliveryMode === 'smtp' && input.channel === 'email') {
      if (this.config.brevoApiKey) {
        const match = this.config.smtp.from.match(/^\s*"?([^"<]+?)"?\s*<([^>]+)>\s*$/);
        const sender = match
          ? { name: match[1].trim(), email: match[2].trim() }
          : { name: 'CivicPulse Kolkata', email: this.config.smtp.from.trim() };
        const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'api-key': this.config.brevoApiKey,
          },
          body: JSON.stringify({
            sender,
            to: [{ email: input.destination }],
            subject: 'Your CivicPulse Kolkata Login OTP',
            textContent: `Your 6-digit CivicPulse Kolkata verification code is ${code}. It expires in 5 minutes.`,
          }),
        });
        if (!resp.ok) {
          throw new Error(`Brevo Email OTP failed with HTTP ${resp.status}`);
        }
      } else {
        const transporter = nodemailer.createTransport({
          host: this.config.smtp.host,
          port: this.config.smtp.port,
          secure: this.config.smtp.secure,
          connectionTimeout: 5500,
          greetingTimeout: 5500,
          socketTimeout: 7500,
          auth: this.config.smtp.user
            ? { user: this.config.smtp.user, pass: this.config.smtp.pass }
            : undefined,
        });
        try {
          await transporter.sendMail({
            from: this.config.smtp.from,
            to: input.destination,
            subject: 'Your CivicPulse Kolkata Login OTP',
            text: `Your 6-digit CivicPulse Kolkata verification code is ${code}. It expires in 5 minutes.`,
          });
        } catch (err) {
          if (this.config.nodeEnv === 'production') {
            throw err;
          }
          console.warn('[CivicPulse OTP] SMTP blocked/failed in non-prod; falling back to devOtp:', err);
        }
      }
    } else if (
      this.config.otpDeliveryMode === 'twilio' &&
      input.channel === 'phone' &&
      this.config.twilio.accountSid &&
      this.config.twilio.authToken &&
      this.config.twilio.fromNumber
    ) {
      const basicAuth = Buffer.from(
        `${this.config.twilio.accountSid}:${this.config.twilio.authToken}`,
      ).toString('base64');
      const e164Phone = /^\d{10}$/.test(input.destination.trim())
        ? `+91${input.destination.trim()}`
        : input.destination.trim();
      const body = new URLSearchParams({
        To: e164Phone,
        From: this.config.twilio.fromNumber,
        Body: `CivicPulse Kolkata OTP: ${code} (valid for 5 minutes).`,
      });
      const resp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${this.config.twilio.accountSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body,
        },
      );
      if (!resp.ok) {
        throw new Error(`Twilio OTP delivery failed with status ${resp.status}`);
      }
    } else {
      console.log(`[CivicPulse OTP] ${input.channel} -> ${input.destination} : ${code}`);
    }

    return {
      sent: true,
      expiresInSeconds: OTP_TTL_SECONDS,
      ...(this.config.nodeEnv !== 'production' ? { devOtp: code } : {}),
    };
  }

  async verifyOtp(input: OtpVerify): Promise<AuthSession> {
    const key = `${input.channel}:${input.destination.trim().toLowerCase()}`;
    const challenge = await this.store.getOtpChallenge(key);
    if (!challenge) {
      throw new Error('OTP challenge not found or expired. Please request a new code.');
    }
    if (new Date(challenge.expiresAt).getTime() < Date.now()) {
      await this.store.deleteOtpChallenge(key);
      throw new Error('OTP has expired. Please request a new code.');
    }
    if (challenge.attempts >= 5) {
      await this.store.deleteOtpChallenge(key);
      throw new Error('Too many failed OTP attempts. Please request a new code.');
    }

    const expectedHash = this.hashOtp(input.destination, input.code);
    const valid = crypto.timingSafeEqual(
      Buffer.from(challenge.codeHash),
      Buffer.from(expectedHash),
    );
    if (!valid) {
      challenge.attempts += 1;
      await this.store.saveOtpChallenge(key, challenge);
      throw new Error('Invalid 6-digit OTP code.');
    }

    await this.store.deleteOtpChallenge(key);

    const existing = await this.store.findUserByContact(input.channel, input.destination);
    const user: UserProfile = existing ?? {
      id: `otp_${crypto.randomUUID()}`,
      provider: 'otp',
      displayName:
        input.displayName?.trim() ||
        (input.channel === 'email'
          ? input.destination.split('@')[0]
          : `Citizen ${input.destination.slice(-4)}`),
      isFictitiousName: false,
      email: input.channel === 'email' ? input.destination : undefined,
      phone: input.channel === 'phone' ? input.destination : undefined,
      createdAt: new Date().toISOString(),
    };

    if (input.displayName?.trim()) {
      user.displayName = input.displayName.trim();
    }

    await this.store.upsertUser(user);
    return this.issueSession(user);
  }

  async authenticateGoogle(input: GoogleAuthRequest): Promise<AuthSession> {
    const verifyOptions: { issuer: string[]; audience?: string[] } = {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
    };
    if (this.config.googleClientIds.length > 0) {
      verifyOptions.audience = this.config.googleClientIds;
    }

    const { payload } = await jwtVerify(input.idToken, GOOGLE_JWKS, verifyOptions);
    if (!payload.sub) {
      throw new Error('Invalid Google ID token: missing subject.');
    }

    const userId = `google_${payload.sub}`;
    const existing = await this.store.getUserById(userId);
    const user: UserProfile = {
      id: userId,
      provider: 'google',
      displayName:
        typeof payload.name === 'string' && payload.name.trim()
          ? payload.name.trim()
          : existing?.displayName || 'Google Citizen',
      isFictitiousName: false,
      email: typeof payload.email === 'string' ? payload.email : existing?.email,
      avatarUrl: typeof payload.picture === 'string' ? payload.picture : existing?.avatarUrl,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };

    await this.store.upsertUser(user);
    return this.issueSession(user);
  }

  async authenticateApple(input: AppleAuthRequest): Promise<AuthSession> {
    const verifyOptions: { issuer: string; audience?: string[] } = {
      issuer: 'https://appleid.apple.com',
    };
    if (this.config.appleClientIds.length > 0) {
      verifyOptions.audience = this.config.appleClientIds;
    }

    const { payload } = await jwtVerify(input.identityToken, APPLE_JWKS, verifyOptions);
    if (!payload.sub) {
      throw new Error('Invalid Apple identity token: missing subject.');
    }

    const userId = `apple_${payload.sub}`;
    const existing = await this.store.getUserById(userId);
    const email =
      input.email || (typeof payload.email === 'string' ? payload.email : existing?.email);

    const user: UserProfile = {
      id: userId,
      provider: 'apple',
      displayName:
        input.fullName?.trim() ||
        existing?.displayName ||
        (email ? email.split('@')[0] : 'Apple Citizen'),
      isFictitiousName: false,
      email,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };

    await this.store.upsertUser(user);
    return this.issueSession(user);
  }
}
