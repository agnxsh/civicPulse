import nodemailer from 'nodemailer';
import {
  buildFormalGrievanceEmail,
  type KmcPortalFormPayload,
  type SubmissionAttempt,
} from '@civicly/shared';
import type { AppConfig } from '../../config.js';

export interface EmailFallbackContext {
  trackingNumber: string;
  title: string;
  severity: string;
  isFictitious: boolean;
  payload: KmcPortalFormPayload;
  imageBase64: string;
  mimeType: string;
  photoUrl?: string;
}

function stripDataUrlPrefix(input: string): string {
  const idx = input.indexOf('base64,');
  return idx >= 0 ? input.slice(idx + 'base64,'.length) : input;
}

function parseSender(fromHeader: string): { name: string; email: string } {
  const match = fromHeader.match(/^\s*"?([^"<]+?)"?\s*<([^>]+)>\s*$/);
  if (match) {
    return { name: match[1].trim(), email: match[2].trim() };
  }
  return { name: 'Civicly Kolkata', email: fromHeader.trim() };
}

export class EmailFallbackAdapter {
  constructor(private readonly config: AppConfig) {}

  async send(ctx: EmailFallbackContext): Promise<SubmissionAttempt> {
    const attemptedAt = new Date().toISOString();
    const formatted = buildFormalGrievanceEmail(
      ctx.trackingNumber,
      ctx.payload,
      ctx.title,
      ctx.severity,
      ctx.isFictitious,
    );

    const recipients = this.config.smtp.overrideTo
      ? [this.config.smtp.overrideTo]
      : formatted.to;

    const ext = ctx.mimeType === 'image/png' ? 'png' : ctx.mimeType === 'image/webp' ? 'webp' : 'jpg';
    const cleanBase64 = stripDataUrlPrefix(ctx.imageBase64);
    const filename = `${ctx.trackingNumber}-evidence.${ext}`;

    // Primary HTTP email transport: Brevo Transactional REST API over HTTPS (port 443 — never blocked on Railway/cloud hosts!)
    if (this.config.brevoApiKey) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const sender = parseSender(this.config.smtp.from);
        const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'api-key': this.config.brevoApiKey,
          },
          signal: controller.signal,
          body: JSON.stringify({
            sender,
            to: recipients.map((email) => ({ email })),
            subject: formatted.subject,
            textContent: formatted.text,
            htmlContent: formatted.html,
            attachment: [{ name: filename, content: cleanBase64 }],
          }),
        });
        clearTimeout(timeout);
        const body = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
        if (resp.ok) {
          return {
            channel: 'email_fallback',
            attemptedAt,
            success: true,
            referenceId: body.messageId || `BREVO-${ctx.trackingNumber}`,
            target: recipients.join(', '),
            message: `Formal grievance email with photo evidence delivered via Brevo HTTPS API to ${recipients.join(', ')}.`,
          };
        }
        return {
          channel: 'email_fallback',
          attemptedAt,
          success: false,
          target: recipients.join(', '),
          message: `Brevo HTTPS email API returned HTTP ${resp.status}.`,
          fallbackReason: body.message || `HTTP ${resp.status}`,
        };
      } catch (error) {
        clearTimeout(timeout);
        return {
          channel: 'email_fallback',
          attemptedAt,
          success: false,
          target: recipients.join(', '),
          message: 'Brevo HTTPS email API request failed.',
          fallbackReason: error instanceof Error ? error.message : String(error),
        };
      }
    }

    // Fallback raw SMTP with strict short timeouts so requests NEVER hang for 60s on hosts that block port 587
    const imageBuffer = Buffer.from(cleanBase64, 'base64');
    try {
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

      const info = await transporter.sendMail({
        from: this.config.smtp.from,
        to: recipients.join(', '),
        replyTo:
          ctx.payload.emailId && !ctx.payload.emailId.endsWith('@civicly.in')
            ? ctx.payload.emailId
            : undefined,
        subject: formatted.subject,
        text: formatted.text,
        html: formatted.html,
        attachments: [
          {
            filename,
            content: imageBuffer,
            contentType: ctx.mimeType,
          },
        ],
      });

      return {
        channel: 'email_fallback',
        attemptedAt,
        success: true,
        referenceId: info.messageId || `MAIL-${ctx.trackingNumber}`,
        target: recipients.join(', '),
        message: `Formal grievance email with photo evidence sent to ${recipients.join(', ')}.`,
      };
    } catch (error) {
      const rawMsg = error instanceof Error ? error.message : String(error);
      const isPortBlocked = /timeout|ETIMEDOUT|ECONNREFUSED/i.test(rawMsg);
      return {
        channel: 'email_fallback',
        attemptedAt,
        success: false,
        target: recipients.join(', '),
        message: isPortBlocked
          ? 'Cloud host blocked outbound SMTP port 587. Report saved with tracking ID — use WhatsApp or 1-tap Email App button below (or add BREVO_API_KEY for instant HTTPS email).'
          : 'SMTP email fallback delivery failed.',
        fallbackReason: rawMsg,
      };
    }
  }

  async sendCustomEmail(params: {
    to: string[];
    subject: string;
    text: string;
    html: string;
    referenceTag: string;
  }): Promise<SubmissionAttempt> {
    const attemptedAt = new Date().toISOString();
    const recipients = this.config.smtp.overrideTo
      ? [this.config.smtp.overrideTo]
      : params.to;

    if (this.config.submissionMode === 'dry_run') {
      return {
        channel: 'dry_run',
        attemptedAt,
        success: true,
        referenceId: `DRY-ESC-${params.referenceTag}`,
        target: recipients.join(', '),
        message: `Dry-run SLA escalation logged for ${recipients.join(', ')}.`,
      };
    }

    if (this.config.brevoApiKey) {
      try {
        const sender = parseSender(this.config.smtp.from);
        const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'api-key': this.config.brevoApiKey,
          },
          body: JSON.stringify({
            sender,
            to: recipients.map((email) => ({ email })),
            subject: params.subject,
            textContent: params.text,
            htmlContent: params.html,
          }),
        });
        if (resp.ok) {
          return {
            channel: 'email_fallback',
            attemptedAt,
            success: true,
            referenceId: `BREVO-ESC-${params.referenceTag}`,
            target: recipients.join(', '),
            message: `SLA escalation email delivered via Brevo to ${recipients.join(', ')}.`,
          };
        }
      } catch {
        // fall through to SMTP
      }
    }

    try {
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
      const info = await transporter.sendMail({
        from: this.config.smtp.from,
        to: recipients.join(', '),
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      return {
        channel: 'email_fallback',
        attemptedAt,
        success: true,
        referenceId: info.messageId || `MAIL-ESC-${params.referenceTag}`,
        target: recipients.join(', '),
        message: `SLA escalation email sent to ${recipients.join(', ')}.`,
      };
    } catch (error) {
      return {
        channel: 'email_fallback',
        attemptedAt,
        success: false,
        target: recipients.join(', '),
        message: 'SLA escalation email delivery failed; use the RTI / Commissioner mailto draft.',
        fallbackReason: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
