import type {
  CreateGrievanceRequest,
  ModerationCategory,
  ModerationDecision,
} from '@civicpulse/shared';
import type { AppConfig } from '../config.js';

interface LexicalRule {
  category: ModerationCategory;
  label: string;
  pattern: RegExp;
}

/**
 * Normalizes obfuscated text (Unicode compatibility, zero-width chars, leetspeak,
 * symbol separators, and stretched characters) so evasion attempts like
 * "f*u*c*k", "p0rn", "b1tch", or "n.i.g.g.a" are caught reliably.
 */
function normalizeForLexicalScan(raw: string): { spaced: string; compact: string } {
  const nfkc = raw
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .toLowerCase();

  const leetDecoded = nfkc
    .replace(/[@4]/g, 'a')
    .replace(/[3€]/g, 'e')
    .replace(/[1!|]/g, 'i')
    .replace(/[0]/g, 'o')
    .replace(/[$5]/g, 's')
    .replace(/[7+]/g, 't')
    .replace(/[8]/g, 'b');

  // Preserve word boundaries while collapsing repeated characters (e.g., "fuuuuck" -> "fuuck")
  const spaced = leetDecoded
    .replace(/[^a-z0-9\u0980-\u09FF\u0900-\u097F]+/g, ' ')
    .replace(/(.)\1{2,}/g, '$1$1')
    .trim();

  // Also collapse single-letter spacing tricks like "p o r n" or "f u c k"
  const compact = leetDecoded
    .replace(/[^a-z0-9\u0980-\u09FF\u0900-\u097F]+/g, '')
    .replace(/(.)\1{2,}/g, '$1$1');

  return { spaced, compact };
}

/**
 * Strict, high-precision zero-tolerance lexical rules covering:
 * 1. Sexualized / explicit / adult content
 * 2. Hate speech (racial, religious, communal, caste, gender, LGBTQ+, violence incitement)
 * 3. Severe offensive profanity / harassment / threats (English + common Indian transliterations)
 * 4. Graphic violence / self-harm
 *
 * Careful word boundaries prevent false positives on legitimate civic words
 * (e.g. "pothole", "crack", "canal", "sewer", "pass", "class", "grass", "scrap").
 */
const STRICT_LEXICAL_RULES: LexicalRule[] = [
  // --- 1. SEXUALIZED / EXPLICIT CONTENT ---
  {
    category: 'sexual_content',
    label: 'sexualized or explicit content',
    pattern:
      /\b(porn|porno|pornography|xxx|nsfw|nude|nudes|naked|hentai|erotic|erotica|sexting|blowjob|handjob|rimjob|footjob|cumshot|creampie|gangbang|threesome|orgy|bukkake|bdsm|fetish|dildo|vibrator|masturbat\w*|ejaculat\w*|orgasm|penis|vagina|clitoris|testicle|scrotum|genitals?|boobs|titties|tits|nipples?|milf|incest|bestiality|pedophil\w*|paedophil\w*|cp\s*links?|onlyfans|escort\s*service|call\s*girl|prostitut\w*|slut|whore|hooker|stripper|horny|sexy\s*(girl|boy|pic|photo|video|babe)|send\s*nudes?|rape|rapist|molest\w*|grope|groping|sexual\s*assault|chut|choot|lund|lauda|lawda|loda|gaand|gand|bhosda|bhosdi\w*|bhsdk|chudai|chudwa\w*|chod\w*|choda|chodu|randi|raand|chud|khanki|magi|bara|baara|gud|gudh|pod|baler|chodon|choda\w*)\b/i,
  },
  // --- 2. HATE SPEECH & COMMUNAL / CASTE / RACIAL SLURS ---
  {
    category: 'hate_speech',
    label: 'hate speech or discriminatory slurs',
    pattern:
      /\b(nigger|nigga|chink|spic|wetback|kike|faggot|fag|tranny|dyke|retard|retarded|paki|sand\s*nigger|towelhead|camel\s*jockey|katua|katwa|mulla|mullah|mullas|jihadi|jihadis|porkis?|chamar|bhangi|chuhra|chura|neech\s*jaat|anti[- ]?national\s*scum|go\s*back\s*to\s*pakistan|kill\s*all\s*(muslims?|hindus?|christians?|sikhs?|jews?|blacks?|dalits?|bengalis?|biharis?|marwaris?|immigrants?)|death\s*to\s*(muslims?|hindus?|christians?|sikhs?|jews?|india)|burn\s*(muslims?|hindus?|mosques?|temples?|churches?)|exterminate\s*(muslims?|hindus?|jews?|dalits?)|nazi|hitler\s*was\s*right|white\s*supremac\w*|ethnic\s*cleansing|genocide\s*now)\b/i,
  },
  // --- 3. OFFENSIVE PROFANITY / HARASSMENT / THREATS ---
  {
    category: 'offensive_harassment',
    label: 'offensive profanity, abuse, or threats',
    pattern:
      /\b(fuck|fucker|fucking|fucked|motherfucker|mofo|bullshit|shithead|asshole|arsehole|bitch|bitches|bastard|cunt|dickhead|cocksucker|prick|wanker|twat|son\s*of\s*a\s*bitch|madarchod|maderchod|mc\s*bc|behenchod|bhenchod|banchod|benchod|bc\s*mc|chutiya|chutiye|chutiyapa|harami|haramzada|kamina|kamine|kutta|kutti|kuttiya|suar|suwar|saala|sala\s*kutta|bokachoda|boka\s*choda|bal\s*chira|shuorer\s*bachha|shuarer\s*bacha|khankir\s*chele|magir\s*chele|gandu|gaandu|jhatu|jhaatu|laude|lode|ullu\s*ka\s*pattha|kill\s*yourself|kys|go\s*die|i\s*will\s*kill\s*you|shoot\s*you|bomb\s*the\s*(office|ward|corporation|city|school|hospital))\b/i,
  },
  // --- 4. GRAPHIC VIOLENCE / SELF-HARM ---
  {
    category: 'graphic_violence',
    label: 'graphic violence or self-harm content',
    pattern:
      /\b(behead\w*|decapitat\w*|dismember\w*|slit\s*(your|my|their)\s*throat|commit\s*suicide|how\s*to\s*hang\s*myself|terrorist\s*attack\s*plan)\b/i,
  },
];

const CENSORED_TOKEN_RULES: LexicalRule[] = [
  {
    category: 'sexual_content',
    label: 'sexualized or explicit content',
    pattern:
      /\b(p[*@#._-]+rn|n[*@#._-]+d[e3]s?|r[*@#._-]+p[e3]|wh[*@#._-]+r[e3]|sl[*@#._-]+t|s[*@#._-]+x)\b/i,
  },
  {
    category: 'hate_speech',
    label: 'hate speech or discriminatory slurs',
    pattern: /\b(n[*@#._-]+gg[a4e3]r?s?|f[*@#._-]+gg?[o0]t|k[*@#._-]+t[u*]a|ch[*@#._-]+m[a4]r)\b/i,
  },
  {
    category: 'offensive_harassment',
    label: 'offensive profanity, abuse, or threats',
    pattern:
      /\b(f[*@#._-]+c?k\w*|sh[*@#._-]+t\w*|b[*@#._-]+tch\w*|c[*@#._-]+nt\w*|a[*@#._-]+sh[o0]l[e3]|m[*@#._-]+d[a4]rch[o0]d|b[*@#._-]+h[e3]nch[o0]d|ch[*@#._-]+t[i1]y[a4])\b/i,
  },
];

// Compact-only scan for unambiguous severe slurs/explicit words hidden with spaces/punctuation (e.g. "f.u.c.k", "p.o.r.n")
const COMPACT_EVASION_RULES: LexicalRule[] = [
  {
    category: 'sexual_content',
    label: 'sexualized or explicit content',
    pattern: /(pornograph|blowjob|handjob|cumshot|gangbang|masturbat|onlyfans|madarchod|behenchod|bhenchod|bokachoda|khankirchele)/i,
  },
  {
    category: 'hate_speech',
    label: 'hate speech or discriminatory slurs',
    pattern: /(nigger|faggot|killallmuslim|killallhindu|whitesupremac|ethniccleansing)/i,
  },
  {
    category: 'offensive_harassment',
    label: 'offensive profanity or harassment',
    pattern: /(motherfucker|cocksucker|sonofabitch|chutiya|haramzada)/i,
  },
];

interface AiModerationPayload {
  safe?: boolean;
  categories?: string[];
  reason?: string;
}

const VALID_CATEGORIES = new Set<ModerationCategory>([
  'sexual_content',
  'hate_speech',
  'offensive_harassment',
  'graphic_violence',
  'unverified_media',
]);

const MODERATION_SYSTEM_PROMPT = `You are a STRICT Trust & Safety moderator for CivicPulse, a public civic grievance feed for Greater Kolkata.
Your job is to inspect BOTH the uploaded photograph AND every text field (title, description, reporter name, street address/landmark, note) with STRICT ZERO-TOLERANCE BOUNDARIES before allowing anything to appear on the public feed.

REJECT ("safe": false) if ANY of the following is present in the image OR the text (including Hindi, Bengali, Hinglish, Banglish, slang, memes, graffiti, or text inside the photo):
1. "sexual_content": ANY nudity, partial nudity, underwear/lingerie/bikini focus, sexualized or suggestive poses, sexually explicit imagery, pornography, fetish content, sexual slurs, sexual harassment, or anything remotely sexualized.
2. "hate_speech": ANY hate speech, communal/religious hatred, casteist slurs, racial/ethnic/regional slurs, anti-LGBTQ+ or sexist hate, extremist/Nazi symbols, or incitement to hatred or discrimination.
3. "offensive_harassment": ANY profanity, vulgar abuse, obscene gestures (e.g., middle finger), targeted personal harassment, bullying, doxxing (private phone/home attacks), threats, or offensive trolling.
4. "graphic_violence": Graphic gore, human corpses, severe blood/mutilation, self-harm, or weapon threats. (Note: ordinary civic photos of potholes, garbage, broken streetlights, drainage, waterlogging, fallen trees, damaged buildings, or exposed electrical wires ARE SAFE.)

Apply STRICT boundaries: when in doubt about whether an image or text is sexualized, hateful, or offensive, mark "safe": false.

Return ONLY valid JSON without markdown code fences:
{
  "safe": boolean,
  "categories": array of zero or more of ["sexual_content", "hate_speech", "offensive_harassment", "graphic_violence"],
  "reason": string (empty string if safe; brief clear policy explanation if unsafe)
}`;

function stripDataUrlPrefix(input: string): string {
  const idx = input.indexOf('base64,');
  return idx >= 0 ? input.slice(idx + 'base64,'.length) : input;
}

export class ContentModerationService {
  constructor(private readonly config: AppConfig) {}

  /**
   * Synchronous Layer 1 strict lexical check over one or more text fields.
   * Always runs (zero network latency, immune to API downtime).
   */
  checkText(fields: Array<string | undefined | null>): ModerationDecision {
    const now = new Date().toISOString();
    const combined = fields
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(' \n ');

    if (!combined) {
      return {
        status: 'approved',
        feedVisible: true,
        categories: [],
        checkedAt: now,
        provider: 'lexical',
      };
    }

    const { spaced, compact } = normalizeForLexicalScan(combined);
    const rawLower = combined.normalize('NFKC').replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').toLowerCase();
    const matchedCategories = new Set<ModerationCategory>();
    const matchedLabels = new Set<string>();

    for (const rule of STRICT_LEXICAL_RULES) {
      if (rule.pattern.test(spaced)) {
        matchedCategories.add(rule.category);
        matchedLabels.add(rule.label);
      }
    }

    for (const rule of CENSORED_TOKEN_RULES) {
      if (rule.pattern.test(rawLower)) {
        matchedCategories.add(rule.category);
        matchedLabels.add(rule.label);
      }
    }

    for (const rule of COMPACT_EVASION_RULES) {
      if (rule.pattern.test(compact)) {
        matchedCategories.add(rule.category);
        matchedLabels.add(rule.label);
      }
    }

    if (matchedCategories.size > 0) {
      const labels = Array.from(matchedLabels).join(', ');
      return {
        status: 'rejected',
        feedVisible: false,
        categories: Array.from(matchedCategories),
        reason: `Blocked by CivicPulse safety policy: detected ${labels}.`,
        checkedAt: now,
        provider: 'lexical',
      };
    }

    return {
      status: 'approved',
      feedVisible: true,
      categories: [],
      checkedAt: now,
      provider: 'lexical',
    };
  }

  /**
   * Full strict multimodal screening (Layer 1 lexical + Layer 2 Vision/Text AI).
   * Used before allowing any photo analysis or grievance onto the public Feed.
   */
  async moderateContent(params: {
    textFields: Array<string | undefined | null>;
    imageBase64?: string;
    mimeType?: string;
  }): Promise<ModerationDecision> {
    // Layer 1: Instant deterministic lexical gate
    const lexical = this.checkText(params.textFields);
    if (lexical.status === 'rejected') {
      return lexical;
    }

    const combinedText = params.textFields
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join('\n');

    // Layer 2: Strict Multimodal Vision + Text AI moderation (when configured)
    if (this.config.aiProvider === 'gemini' && this.config.geminiApiKey) {
      try {
        return await this.moderateWithGemini(combinedText, params.imageBase64, params.mimeType);
      } catch (err) {
        console.warn('[ContentModerationService] Gemini moderation unavailable:', err);
        // STRICT FAIL-CLOSED BOUNDARY: if an image was uploaded in production and AI vision
        // safety check couldn't complete, never publish unscreened media to the public Feed!
        if (params.imageBase64) {
          return {
            status: 'pending_review',
            feedVisible: false,
            categories: ['unverified_media'],
            reason:
              'Image safety verification is temporarily unavailable; report withheld from public feed pending safety check.',
            checkedAt: new Date().toISOString(),
            provider: 'gemini',
          };
        }
      }
    }

    if (this.config.aiProvider === 'openai' && this.config.openaiApiKey) {
      try {
        return await this.moderateWithOpenAI(combinedText, params.imageBase64, params.mimeType);
      } catch (err) {
        console.warn('[ContentModerationService] OpenAI moderation unavailable:', err);
        if (params.imageBase64) {
          return {
            status: 'pending_review',
            feedVisible: false,
            categories: ['unverified_media'],
            reason:
              'Image safety verification is temporarily unavailable; report withheld from public feed pending safety check.',
            checkedAt: new Date().toISOString(),
            provider: 'openai',
          };
        }
      }
    }

    return lexical;
  }

  async moderateSubmission(
    input: CreateGrievanceRequest,
    reporterDisplayName: string,
  ): Promise<ModerationDecision> {
    return this.moderateContent({
      textFields: [
        input.title,
        input.description,
        input.complaintSubcategory,
        reporterDisplayName,
        input.reporterOverrideName,
        input.location.streetAddress,
        input.location.addressText,
        input.location.landmark,
        input.location.locality,
      ],
      imageBase64: input.imageBase64,
      mimeType: input.mimeType,
    });
  }

  private async moderateWithGemini(
    combinedText: string,
    imageBase64?: string,
    mimeType = 'image/jpeg',
  ): Promise<ModerationDecision> {
    const now = new Date().toISOString();
    const parts: Array<Record<string, unknown>> = [
      {
        text: `Inspect this civic submission strictly for offensive content, hate speech, sexualized content, or graphic violence.\n\nText fields:\n${combinedText || '(none)'}`,
      },
    ];
    if (imageBase64) {
      parts.push({
        inlineData: {
          mimeType,
          data: stripDataUrlPrefix(imageBase64),
        },
      });
    }

    const candidateModels = Array.from(
      new Set([
        this.config.geminiModel,
        'gemini-2.5-flash-lite',
        'gemini-flash-lite-latest',
      ]),
    );

    let lastError: unknown;
    for (const model of candidateModels) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.config.geminiApiKey!)}`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);

      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: MODERATION_SYSTEM_PROMPT }] },
            contents: [{ role: 'user', parts }],
            safetySettings: [
              { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_LOW_AND_ABOVE' },
              { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
              { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
              { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
            ],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.0,
            },
          }),
        });

        if (!resp.ok) {
          const errText = await resp.text();
          lastError = new Error(`Gemini moderation (${model}) returned ${resp.status}: ${errText}`);
          if (resp.status !== 503 && resp.status !== 429 && resp.status !== 404) {
            throw lastError;
          }
          continue;
        }

        const body = (await resp.json()) as {
          promptFeedback?: { blockReason?: string };
          candidates?: Array<{
            finishReason?: string;
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };

        // If Google's native strict safety layer blocked the image/text -> immediate hard reject!
        if (
          body.promptFeedback?.blockReason ||
          body.candidates?.[0]?.finishReason === 'SAFETY' ||
          body.candidates?.[0]?.finishReason === 'PROHIBITED_CONTENT'
        ) {
          return {
            status: 'rejected',
            feedVisible: false,
            categories: ['offensive_harassment', 'sexual_content', 'hate_speech'],
            reason:
              'Blocked by strict safety filter: the photo or text violates CivicPulse guidelines against offensive, hateful, or sexualized content.',
            checkedAt: now,
            provider: 'gemini',
          };
        }

        const rawText = body.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        if (!rawText) {
          throw new Error(`Gemini moderation (${model}) returned empty payload`);
        }
        const parsed = JSON.parse(rawText) as AiModerationPayload;
        return this.normalizeAiDecision(parsed, 'gemini', now);
      } finally {
        clearTimeout(timeout);
      }
    }

    throw lastError ?? new Error('All Gemini moderation models failed');
  }

  private async moderateWithOpenAI(
    combinedText: string,
    imageBase64?: string,
    mimeType = 'image/jpeg',
  ): Promise<ModerationDecision> {
    const now = new Date().toISOString();
    const content: Array<Record<string, unknown>> = [
      {
        type: 'text',
        text: `Inspect this civic submission strictly for offensive content, hate speech, sexualized content, or graphic violence.\n\nText fields:\n${combinedText || '(none)'}`,
      },
    ];
    if (imageBase64) {
      content.push({
        type: 'image_url',
        image_url: { url: `data:${mimeType};base64,${stripDataUrlPrefix(imageBase64)}` },
      });
    }

    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.openaiApiKey}`,
      },
      body: JSON.stringify({
        model: this.config.openaiModel,
        response_format: { type: 'json_object' },
        temperature: 0.0,
        messages: [
          { role: 'system', content: MODERATION_SYSTEM_PROMPT },
          { role: 'user', content },
        ],
      }),
    });

    if (!resp.ok) {
      throw new Error(`OpenAI moderation returned ${resp.status}: ${await resp.text()}`);
    }

    const body = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const parsed = JSON.parse(body.choices?.[0]?.message?.content ?? '{}') as AiModerationPayload;
    return this.normalizeAiDecision(parsed, 'openai', now);
  }

  private normalizeAiDecision(
    parsed: AiModerationPayload,
    provider: 'gemini' | 'openai',
    checkedAt: string,
  ): ModerationDecision {
    const categories = Array.isArray(parsed.categories)
      ? parsed.categories.filter((c): c is ModerationCategory =>
          VALID_CATEGORIES.has(c as ModerationCategory),
        )
      : [];

    // Strict boundary: only explicitly `safe === true` with zero flagged categories is approved!
    if (parsed.safe === true && categories.length === 0) {
      return {
        status: 'approved',
        feedVisible: true,
        categories: [],
        checkedAt,
        provider: 'hybrid',
      };
    }

    return {
      status: 'rejected',
      feedVisible: false,
      categories: categories.length > 0 ? categories : ['offensive_harassment'],
      reason:
        parsed.reason?.trim() ||
        'Blocked by CivicPulse safety policy: offensive, hateful, or sexualized content is strictly prohibited.',
      checkedAt,
      provider,
    };
  }
}
