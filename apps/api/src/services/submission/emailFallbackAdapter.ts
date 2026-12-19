import nodemailer from 'nodemailer';
import {
  buildFormalGrievanceEmail,
  type KmcPortalFormPayload,
  type SubmissionAttempt,
} from '@civicpulse/shared';
import type { AppConfig } from '../../config.js';

export interface EmailFallbackContext {
  trackingNumber: string;
  title: string;
  severity: string;
  isFictitious: boolean;
  payload: KmcPortalFormPayload;
  imageBase64: string;
  mimeType: string;
}

function stripDataUrlPrefix(input: string): string {
  const idx = input.indexOf('base64,');
  return idx >= 0 ? input.slice(idx + 'base64,'.length) : input;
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
    const imageBuffer = Buffer.from(stripDataUrlPrefix(ctx.imageBase64), 'base64');

    try {
      const transporter = nodemailer.createTransport({
        host: this.config.smtp.host,
        port: this.config.smtp.port,
        secure: this.config.smtp.secure,
        auth: this.config.smtp.user
          ? { user: this.config.smtp.user, pass: this.config.smtp.pass }
          : undefined,
      });

      const info = await transporter.sendMail({
        from: this.config.smtp.from,
        to: recipients.join(', '),
        replyTo:
          ctx.payload.emailId && !ctx.payload.emailId.endsWith('@civicpulse.in')
            ? ctx.payload.emailId
            : undefined,
        subject: formatted.subject,
        text: formatted.text,
        html: formatted.html,
        attachments: [
          {
            filename: `${ctx.trackingNumber}-evidence.${ext}`,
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
      return {
        channel: 'email_fallback',
        attemptedAt,
        success: false,
        target: recipients.join(', '),
        message: 'SMTP email fallback delivery failed.',
        fallbackReason: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
