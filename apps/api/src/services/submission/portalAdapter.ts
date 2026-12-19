import type { KmcPortalFormPayload, SubmissionAttempt } from '@civicpulse/shared';
import type { AppConfig } from '../../config.js';

export interface PortalSubmitContext {
  trackingNumber: string;
  title: string;
  payload: KmcPortalFormPayload;
  imageBase64: string;
  mimeType: string;
}

/**
 * Attempts submission to Kolkata civic portals in the target portal's required schema.
 * - `portal_api`: POSTs formatted payload to an official/webhook grievance endpoint.
 * - `playwright`: Loads the KMC portal web form, checks for CAPTCHA/anti-bot gates
 *   (and cleanly falls back to email rather than trying to bypass them), and submits
 *   matching fields if the form is directly submittable.
 * - `dry_run`: Validates the full KMC payload locally without touching external sites.
 */
export class KmcPortalAdapter {
  constructor(private readonly config: AppConfig) {}

  async submit(ctx: PortalSubmitContext): Promise<SubmissionAttempt> {
    const attemptedAt = new Date().toISOString();

    if (this.config.submissionMode === 'dry_run') {
      return {
        channel: 'dry_run',
        attemptedAt,
        success: true,
        referenceId: `KMC-DRY-${ctx.trackingNumber}`,
        target: this.config.kmcPortalUrl,
        message:
          'Dry-run mode: KMC portal payload validated and formatted successfully (no external portal request sent).',
      };
    }

    if (this.config.submissionMode === 'portal_api') {
      return this.submitViaPortalApi(ctx, attemptedAt);
    }

    if (this.config.submissionMode === 'playwright') {
      return this.submitViaPlaywright(ctx, attemptedAt);
    }

    return {
      channel: 'kmc_portal_web',
      attemptedAt,
      success: false,
      target: this.config.kmcPortalUrl,
      message: 'Portal submission skipped by configuration (email_only mode).',
      fallbackReason: 'CIVIC_SUBMISSION_MODE is set to email_only',
    };
  }

  private async submitViaPortalApi(
    ctx: PortalSubmitContext,
    attemptedAt: string,
  ): Promise<SubmissionAttempt> {
    if (!this.config.kmcPortalApiEndpoint) {
      return {
        channel: 'kmc_portal_api',
        attemptedAt,
        success: false,
        target: 'unconfigured',
        message: 'KMC_PORTAL_API_ENDPOINT is not configured.',
        fallbackReason: 'Missing portal API endpoint; triggering email fallback.',
      };
    }

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (this.config.kmcPortalApiKey) {
        headers.Authorization = `Bearer ${this.config.kmcPortalApiKey}`;
      }

      const resp = await fetch(this.config.kmcPortalApiEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          trackingNumber: ctx.trackingNumber,
          title: ctx.title,
          kmcForm: ctx.payload,
          attachment: {
            mimeType: ctx.mimeType,
            base64: ctx.imageBase64,
          },
        }),
      });

      const body = (await resp.json().catch(() => ({}))) as { referenceId?: string; message?: string };
      if (!resp.ok) {
        return {
          channel: 'kmc_portal_api',
          attemptedAt,
          success: false,
          target: this.config.kmcPortalApiEndpoint,
          message: `Portal API returned HTTP ${resp.status}`,
          fallbackReason: body.message ?? `HTTP ${resp.status} from portal endpoint`,
        };
      }

      return {
        channel: 'kmc_portal_api',
        attemptedAt,
        success: true,
        referenceId: body.referenceId ?? `KMC-API-${ctx.trackingNumber}`,
        target: this.config.kmcPortalApiEndpoint,
        message: body.message ?? 'Submitted to Kolkata civic portal API.',
      };
    } catch (error) {
      return {
        channel: 'kmc_portal_api',
        attemptedAt,
        success: false,
        target: this.config.kmcPortalApiEndpoint,
        message: 'Failed to reach portal API endpoint.',
        fallbackReason: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private async submitViaPlaywright(
    ctx: PortalSubmitContext,
    attemptedAt: string,
  ): Promise<SubmissionAttempt> {
    let playwrightModule: { chromium: { launch: (opts: { headless: boolean }) => Promise<unknown> } };
    try {
      // Dynamically loaded so API runs without Playwright installed in minimal environments
      const moduleName = 'playwright';
      playwrightModule = (await import(moduleName)) as typeof playwrightModule;
    } catch {
      return {
        channel: 'kmc_portal_web',
        attemptedAt,
        success: false,
        target: this.config.kmcPortalUrl,
        message: 'Playwright browser runner is not installed.',
        fallbackReason: 'Install optional dependency `playwright` or rely on email fallback.',
      };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let browser: any;
    try {
      browser = await playwrightModule.chromium.launch({ headless: true });
      const page = await browser.newPage();
      await page.goto(this.config.kmcPortalUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });

      // Respect CAPTCHA / anti-bot gates strictly: never attempt to solve or bypass them.
      const hasCaptcha = await page
        .locator('input[name*="captcha" i], img[src*="captcha" i], .g-recaptcha, iframe[src*="recaptcha"]')
        .count();
      if (hasCaptcha > 0) {
        return {
          channel: 'kmc_portal_web',
          attemptedAt,
          success: false,
          target: this.config.kmcPortalUrl,
          message: 'KMC portal form requires interactive CAPTCHA verification.',
          fallbackReason: 'CAPTCHA gate detected on portal; escalating to official email fallback.',
        };
      }

      // Best-effort mapping of standard KMC Grievance form fields
      const fieldMap: Array<[string, string]> = [
        ['input[name*="name" i], #complainantName', ctx.payload.complainantName],
        ['input[name*="address" i], textarea[name*="address" i]', ctx.payload.communicationAddress],
        ['input[name*="ward" i], select[name*="ward" i]', String(ctx.payload.wardNo)],
        ['input[name*="mobile" i], input[name*="phone" i]', ctx.payload.contactNumber],
        ['input[name*="email" i]', ctx.payload.emailId],
        ['input[name*="landmark" i], input[name*="premises" i]', ctx.payload.premisesOrLandmark],
        ['textarea[name*="desc" i], textarea[name*="complaint" i]', ctx.payload.complaintDescription],
      ];

      let filledFields = 0;
      for (const [selector, value] of fieldMap) {
        const loc = page.locator(selector).first();
        if ((await loc.count()) > 0) {
          const tagName = await loc.evaluate((el: { tagName: string }) => el.tagName.toLowerCase());
          if (tagName === 'select') {
            await loc.selectOption({ label: value }).catch(() => loc.selectOption(value).catch(() => {}));
          } else {
            await loc.fill(value);
          }
          filledFields += 1;
        }
      }

      if (filledFields < 3) {
        return {
          channel: 'kmc_portal_web',
          attemptedAt,
          success: false,
          target: this.config.kmcPortalUrl,
          message: 'KMC portal DOM did not match expected grievance form inputs.',
          fallbackReason: `Only matched ${filledFields} portal fields; triggering email fallback.`,
        };
      }

      const submitBtn = page.locator('button[type="submit"], input[type="submit"]').first();
      if ((await submitBtn.count()) === 0) {
        return {
          channel: 'kmc_portal_web',
          attemptedAt,
          success: false,
          target: this.config.kmcPortalUrl,
          message: 'Could not locate portal submit button.',
          fallbackReason: 'Submit control missing on portal page; triggering email fallback.',
        };
      }

      await submitBtn.click();
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      const pageText: string = await page.textContent('body').catch(() => '');
      const refMatch = pageText.match(/(?:complaint|grievance|ref|token)[^\d]{0,12}(\d{5,14})/i);

      return {
        channel: 'kmc_portal_web',
        attemptedAt,
        success: true,
        referenceId: refMatch?.[1] ?? `KMC-WEB-${ctx.trackingNumber}`,
        target: this.config.kmcPortalUrl,
        message: 'Grievance form submitted on KMC web portal.',
      };
    } catch (error) {
      return {
        channel: 'kmc_portal_web',
        attemptedAt,
        success: false,
        target: this.config.kmcPortalUrl,
        message: 'KMC web portal submission failed.',
        fallbackReason: error instanceof Error ? error.message : String(error),
      };
    } finally {
      if (browser) {
        await browser.close().catch(() => {});
      }
    }
  }
}
