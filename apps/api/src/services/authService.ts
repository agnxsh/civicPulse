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

  private resolveActiveSmsProvider():
    | 'twilio_verify'
    | '2factor'
    | 'msg91'
    | 'fast2sms'
    | 'twilio_sms'
    | 'brevo_sms'
    | null {
    if (
      this.config.twilio.accountSid &&
      this.config.twilio.authToken &&
      this.config.twilio.verifyServiceSid
    ) {
      return 'twilio_verify';
    }
    if (this.config.twoFactor.apiKey) {
      return '2factor';
    }
    if (this.config.msg91.authKey && this.config.msg91.templateId) {
      return 'msg91';
    }
    if (this.config.fast2sms.apiKey) {
      return 'fast2sms';
    }
    if (
      this.config.twilio.accountSid &&
      this.config.twilio.authToken &&
      this.config.twilio.fromNumber
    ) {
      return 'twilio_sms';
    }
    if (this.config.brevoApiKey && this.config.brevoSms.enabled) {
      return 'brevo_sms';
    }
    return null;
  }

  private normalizeDestination(channel: 'phone' | 'email', raw: string): string {
    const trimmed = raw.trim();
    if (channel === 'email') {
      return trimmed.toLowerCase();
    }
    const digitsOnly = trimmed.replace(/[^\d+]/g, '');
    if (/^\+\d{10,15}$/.test(digitsOnly)) {
      return digitsOnly;
    }
    const pureDigits = digitsOnly.replace(/\D/g, '');
    if (/^[6-9]\d{9}$/.test(pureDigits)) {
      return `+91${pureDigits}`;
    }
    if (/^0[6-9]\d{9}$/.test(pureDigits)) {
      return `+91${pureDigits.slice(1)}`;
    }
    if (/^91[6-9]\d{9}$/.test(pureDigits)) {
      return `+${pureDigits}`;
    }
    throw new Error('Enter a valid 10-digit Indian mobile number (e.g. 9830012345 or +919830012345).');
  }

  getProvidersConfig(): AuthProvidersConfig {
    const smsProvider = this.resolveActiveSmsProvider();
    return {
      guest: { enabled: true },
      otp: {
        enabled: true,
        deliveryMode: this.config.otpDeliveryMode,
        smsConfigured: Boolean(smsProvider),
        smsProvider: smsProvider ?? undefined,
        emailConfigured: Boolean(this.config.brevoApiKey || this.config.smtp.user),
      },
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

  private async sendPhoneSmsOtp(
    provider: NonNullable<ReturnType<AuthService['resolveActiveSmsProvider']>>,
    e164Phone: string,
    code: string,
  ): Promise<void> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const digitsNoPlus = e164Phone.replace(/^\+/, '');
    const localIndian10 = digitsNoPlus.startsWith('91') && digitsNoPlus.length === 12
      ? digitsNoPlus.slice(2)
      : digitsNoPlus;

    try {
      if (provider === 'twilio_verify') {
        const basicAuth = Buffer.from(
          `${this.config.twilio.accountSid}:${this.config.twilio.authToken}`,
        ).toString('base64');
        const body = new URLSearchParams({ To: e164Phone, Channel: 'sms' });
        const resp = await fetch(
          `https://verify.twilio.com/v2/Services/${this.config.twilio.verifyServiceSid}/Verifications`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${basicAuth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body,
            signal: controller.signal,
          },
        );
        if (!resp.ok) {
          const errBody = await resp.text().catch(() => '');
          throw new Error(`Twilio Verify failed (HTTP ${resp.status}): ${errBody.slice(0, 140)}`);
        }
        return;
      }

      if (provider === '2factor') {
        const templateSuffix = this.config.twoFactor.templateName
          ? `/${encodeURIComponent(this.config.twoFactor.templateName)}`
          : '';
        const url = `https://2factor.in/API/V1/${encodeURIComponent(this.config.twoFactor.apiKey!)}/SMS/${encodeURIComponent(e164Phone)}/${code}${templateSuffix}`;
        const resp = await fetch(url, { signal: controller.signal });
        const data = (await resp.json().catch(() => ({}))) as { Status?: string; Details?: string };
        if (!resp.ok || data.Status !== 'Success') {
          throw new Error(`2Factor SMS OTP failed: ${data.Details || `HTTP ${resp.status}`}`);
        }
        return;
      }

      if (provider === 'msg91') {
        const resp = await fetch('https://control.msg91.com/api/v5/otp', {
          method: 'POST',
          headers: {
            authkey: this.config.msg91.authKey!,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            template_id: this.config.msg91.templateId,
            mobile: digitsNoPlus,
            otp: code,
            otp_expiry: 5,
          }),
          signal: controller.signal,
        });
        const data = (await resp.json().catch(() => ({}))) as { type?: string; message?: string };
        if (!resp.ok || data.type === 'error') {
          throw new Error(`MSG91 OTP failed: ${data.message || `HTTP ${resp.status}`}`);
        }
        return;
      }

      if (provider === 'fast2sms') {
        const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
          method: 'POST',
          headers: {
            authorization: this.config.fast2sms.apiKey!,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            route: 'otp',
            variables_values: code,
            numbers: localIndian10,
          }),
          signal: controller.signal,
        });
        const data = (await resp.json().catch(() => ({}))) as { return?: boolean; message?: string | string[] };
        if (!resp.ok || data.return === false) {
          const msg = Array.isArray(data.message) ? data.message.join(', ') : data.message;
          throw new Error(`Fast2SMS OTP failed: ${msg || `HTTP ${resp.status}`}`);
        }
        return;
      }

      if (provider === 'twilio_sms') {
        const basicAuth = Buffer.from(
          `${this.config.twilio.accountSid}:${this.config.twilio.authToken}`,
        ).toString('base64');
        const body = new URLSearchParams({
          To: e164Phone,
          From: this.config.twilio.fromNumber!,
          Body: `CivicPulse OTP: ${code} (valid for 5 minutes).`,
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
            signal: controller.signal,
          },
        );
        if (!resp.ok) {
          const errBody = await resp.text().catch(() => '');
          throw new Error(`Twilio SMS failed (HTTP ${resp.status}): ${errBody.slice(0, 140)}`);
        }
        return;
      }

      if (provider === 'brevo_sms') {
        const resp = await fetch('https://api.brevo.com/v3/transactionalSMS/sms', {
          method: 'POST',
          headers: {
            'api-key': this.config.brevoApiKey!,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            type: 'transactional',
            sender: this.config.brevoSms.sender.slice(0, 11),
            recipient: digitsNoPlus,
            content: `Your CivicPulse verification code is ${code}. Valid for 5 minutes.`,
          }),
          signal: controller.signal,
        });
        if (!resp.ok) {
          const errBody = await resp.text().catch(() => '');
          throw new Error(`Brevo SMS failed (HTTP ${resp.status}): ${errBody.slice(0, 140)}`);
        }
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  async requestOtp(input: OtpRequest): Promise<{ sent: boolean; expiresInSeconds: number; devOtp?: string }> {
    const destination = this.normalizeDestination(input.channel, input.destination);
    const code = String(crypto.randomInt(100000, 999999));
    const key = `${input.channel}:${destination}`;
    const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000).toISOString();

    if (input.channel === 'phone') {
      const smsProvider = this.resolveActiveSmsProvider();
      if (smsProvider) {
        await this.sendPhoneSmsOtp(smsProvider, destination, code);
        await this.store.saveOtpChallenge(key, {
          channel: input.channel,
          destination,
          codeHash:
            smsProvider === 'twilio_verify'
              ? 'TWILIO_VERIFY_MANAGED'
              : this.hashOtp(destination, code),
          expiresAt,
          attempts: 0,
        });
        return {
          sent: true,
          expiresInSeconds: OTP_TTL_SECONDS,
        };
      }

      if (this.config.nodeEnv === 'production') {
        throw new Error(
          'Phone SMS OTP needs an SMS gateway key on the server (set TWO_FACTOR_API_KEY, TWILIO_VERIFY_SERVICE_SID, MSG91_AUTH_KEY, or FAST2SMS_API_KEY). Use Guest or Email OTP for now.',
        );
      }

      await this.store.saveOtpChallenge(key, {
        channel: input.channel,
        destination,
        codeHash: this.hashOtp(destination, code),
        expiresAt,
        attempts: 0,
      });
      console.log(`[CivicPulse OTP] phone -> ${destination} : ${code}`);
      return {
        sent: true,
        expiresInSeconds: OTP_TTL_SECONDS,
        devOtp: code,
      };
    }

    // Email OTP channel
    await this.store.saveOtpChallenge(key, {
      channel: input.channel,
      destination,
      codeHash: this.hashOtp(destination, code),
      expiresAt,
      attempts: 0,
    });

    if (this.config.brevoApiKey) {
      const match = this.config.smtp.from.match(/^\s*"?([^"<]+?)"?\s*<([^>]+)>\s*$/);
      const sender = match
        ? { name: match[1].trim(), email: match[2].trim() }
        : { name: 'CivicPulse', email: this.config.smtp.from.trim() };
      const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': this.config.brevoApiKey,
        },
        body: JSON.stringify({
          sender,
          to: [{ email: destination }],
          subject: 'Your CivicPulse Login OTP',
          textContent: `Your 6-digit CivicPulse verification code is ${code}. It expires in 5 minutes.`,
        }),
      });
      if (!resp.ok) {
        throw new Error(`Email OTP delivery failed with HTTP ${resp.status}`);
      }
    } else if (this.config.otpDeliveryMode === 'smtp') {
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
          to: destination,
          subject: 'Your CivicPulse Login OTP',
          text: `Your 6-digit CivicPulse verification code is ${code}. It expires in 5 minutes.`,
        });
      } catch (err) {
        if (this.config.nodeEnv === 'production') {
          throw new Error(
            'Cloud host blocked SMTP port 587 for Email OTP. Add BREVO_API_KEY in Railway for instant HTTPS email OTP.',
          );
        }
        console.warn('[CivicPulse OTP] SMTP failed in non-prod; using devOtp:', err);
      }
    } else {
      console.log(`[CivicPulse OTP] email -> ${destination} : ${code}`);
    }

    return {
      sent: true,
      expiresInSeconds: OTP_TTL_SECONDS,
      ...(this.config.nodeEnv !== 'production' ? { devOtp: code } : {}),
    };
  }

  async verifyOtp(input: OtpVerify): Promise<AuthSession> {
    const destination = this.normalizeDestination(input.channel, input.destination);
    const key = `${input.channel}:${destination}`;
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

    let valid = false;
    if (challenge.codeHash === 'TWILIO_VERIFY_MANAGED' && this.config.twilio.verifyServiceSid) {
      const basicAuth = Buffer.from(
        `${this.config.twilio.accountSid}:${this.config.twilio.authToken}`,
      ).toString('base64');
      const body = new URLSearchParams({ To: destination, Code: input.code.trim() });
      const resp = await fetch(
        `https://verify.twilio.com/v2/Services/${this.config.twilio.verifyServiceSid}/VerificationCheck`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body,
        },
      );
      const data = (await resp.json().catch(() => ({}))) as { status?: string };
      valid = resp.ok && data.status === 'approved';
    } else {
      const expectedHash = this.hashOtp(destination, input.code.trim());
      valid = crypto.timingSafeEqual(
        Buffer.from(challenge.codeHash),
        Buffer.from(expectedHash),
      );
    }

    if (!valid) {
      challenge.attempts += 1;
      await this.store.saveOtpChallenge(key, challenge);
      throw new Error('Invalid 6-digit OTP code.');
    }

    await this.store.deleteOtpChallenge(key);

    const existing = await this.store.findUserByContact(input.channel, destination);
    const user: UserProfile = existing ?? {
      id: `otp_${crypto.randomUUID()}`,
      provider: 'otp',
      displayName:
        input.displayName?.trim() ||
        (input.channel === 'email'
          ? destination.split('@')[0]
          : `Citizen ${destination.slice(-4)}`),
      isFictitiousName: false,
      email: input.channel === 'email' ? destination : undefined,
      phone: input.channel === 'phone' ? destination : undefined,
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
