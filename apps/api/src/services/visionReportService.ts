import {
  KMC_DEPARTMENTS,
  type AiAnalysisResult,
  type AnalyzePhotoRequest,
  type KmcDepartmentCode,
  type Severity,
} from '@civicly/shared';
import type { AppConfig } from '../config.js';
import { enrichKolkataLocation } from './geocodingService.js';

interface RawAiPayload {
  problemDetected?: boolean;
  noProblemMessage?: string;
  title?: string;
  summary?: string;
  departmentCode?: string;
  complaintSubcategory?: string;
  severity?: string;
  confidence?: number;
  detectedObjects?: string[];
  recommendedAction?: string;
}

const VALID_DEPARTMENTS = new Set<string>(Object.keys(KMC_DEPARTMENTS));
const VALID_SEVERITIES = new Set<string>(['low', 'medium', 'high', 'critical']);

const NO_PROBLEM_DEFAULT_MESSAGE =
  "Everything looks fine — there's no civic problem detected in this photo. Please enter the details manually if you still want to report an issue.";

const SYSTEM_PROMPT = `You are a senior civic infrastructure inspector for the Kolkata Municipal Corporation (KMC) and Kolkata civic authorities.
Carefully inspect the user-captured photograph along with the exact resolved Kolkata premises/landmark and optional citizen note.
Be strictly honest and faithful to what is ACTUALLY visible in the image—never hallucinate garbage, potholes, waterlogging, or damage that is not clearly visible.
If the photo looks completely normal / clean / indoor / unrelated to any civic issue, set "problemDetected": false.

Return strict JSON with these exact keys:
- problemDetected: boolean (true ONLY if an actual civic infrastructure, sanitation, water, drainage, streetlight, road, tree, building, traffic, or electrical hazard is visible; false if everything looks fine)
- noProblemMessage: string (required when problemDetected is false: a brief polite notice saying everything looks fine and asking the user to enter things manually)
- title: string (when problemDetected is true: 10-120 chars specific headline stating the exact visible defect and the resolved street/landmark, e.g. "Deep pothole on Rashbehari Avenue near Kalighat Metro"; when problemDetected is false: "")
- summary: string (when problemDetected is true: 2-4 formal sentences describing the visible defect, impact, and urgency; when problemDetected is false: "")
- departmentCode: one of ["SWM","ROADS","DRAINAGE","WATER","LIGHTING","BUILDING","HEALTH","PARKS","TRAFFIC","POWER"]
- complaintSubcategory: string (specific category matching KMC complaint types)
- severity: one of ["low","medium","high","critical"]
- confidence: number between 0 and 1
- detectedObjects: array of short visual evidence tags directly observed in the image
- recommendedAction: string (one actionable instruction for the assigned KMC borough team)
Return ONLY valid JSON without markdown code fences.`;

function stripDataUrlPrefix(input: string): string {
  const idx = input.indexOf('base64,');
  return idx >= 0 ? input.slice(idx + 'base64,'.length) : input;
}

function normalizeAiOutput(
  raw: RawAiPayload,
  provider: 'gemini' | 'openai' | 'heuristic',
  location: Awaited<ReturnType<typeof enrichKolkataLocation>>,
  needsIssueSelection = false,
): AiAnalysisResult {
  const problemDetected = raw.problemDetected !== false;
  const departmentCode = (
    raw.departmentCode && VALID_DEPARTMENTS.has(raw.departmentCode.toUpperCase())
      ? raw.departmentCode.toUpperCase()
      : 'ROADS'
  ) as KmcDepartmentCode;

  const dept = KMC_DEPARTMENTS[departmentCode];
  const severity = (
    raw.severity && VALID_SEVERITIES.has(raw.severity.toLowerCase())
      ? raw.severity.toLowerCase()
      : 'medium'
  ) as Severity;

  const placeLabel = location.landmark || location.locality || 'Kolkata';

  if (!problemDetected) {
    return {
      problemDetected: false,
      noProblemMessage: raw.noProblemMessage?.trim() || NO_PROBLEM_DEFAULT_MESSAGE,
      title: '',
      summary: '',
      departmentCode,
      complaintSubcategory: raw.complaintSubcategory?.trim() || dept.subcategories[0],
      severity: 'low',
      confidence:
        typeof raw.confidence === 'number' && raw.confidence >= 0 && raw.confidence <= 1
          ? raw.confidence
          : 0.9,
      detectedObjects: Array.isArray(raw.detectedObjects)
        ? raw.detectedObjects.map(String).slice(0, 8)
        : [],
      recommendedAction: 'No automatic issue detected; awaiting manual citizen entry.',
      suggestedLocation: location,
      aiProviderUsed: provider,
      needsIssueSelection: true,
    };
  }

  return {
    problemDetected: true,
    title:
      raw.title && raw.title.trim().length >= 5
        ? raw.title.trim().slice(0, 140)
        : `${dept.subcategories[0]} at ${placeLabel}`,
    summary:
      raw.summary && raw.summary.trim().length >= 20
        ? raw.summary.trim().slice(0, 2000)
        : `On-site photographic evidence submitted for a ${dept.name.toLowerCase()} issue at ${placeLabel} (Ward ${location.wardNumber}, Borough ${location.boroughRoman}). Prompt field inspection and corrective action by KMC personnel is requested.`,
    departmentCode,
    complaintSubcategory: raw.complaintSubcategory?.trim() || dept.subcategories[0],
    severity,
    confidence:
      typeof raw.confidence === 'number' && raw.confidence >= 0 && raw.confidence <= 1
        ? raw.confidence
        : 0.82,
    detectedObjects: Array.isArray(raw.detectedObjects)
      ? raw.detectedObjects.map(String).slice(0, 8)
      : [dept.name],
    recommendedAction:
      raw.recommendedAction?.trim() ||
      `Dispatch Borough ${location.boroughRoman} ${dept.name} inspection crew to Ward ${location.wardNumber}.`,
    suggestedLocation: location,
    aiProviderUsed: provider,
    needsIssueSelection,
  };
}

interface HeuristicMatch {
  departmentCode: KmcDepartmentCode;
  subcategory: string;
  severity: Severity;
  headlinePrefix: string;
}

const HEURISTIC_RULES: Array<{ pattern: RegExp; match: HeuristicMatch }> = [
  {
    pattern: /\b(pothole|crater|broken road|damaged road|asphalt|footpath|pavement|cave.?in|debris)\b/i,
    match: {
      departmentCode: 'ROADS',
      subcategory: 'Pothole / Damaged Carriageway',
      severity: 'high',
      headlinePrefix: 'Damaged road / pothole hazard',
    },
  },
  {
    pattern: /\b(garbage|trash|waste|dump|rubbish|litter|vat|dustbin|bin|carcass|sweeping)\b/i,
    match: {
      departmentCode: 'SWM',
      subcategory: 'Overflowing Garbage Vat / Compactor',
      severity: 'medium',
      headlinePrefix: 'Unattended garbage accumulation',
    },
  },
  {
    pattern: /\b(waterlog|flood|drain|manhole|sewer|gully|stagnant|clogged|overflowing drain)\b/i,
    match: {
      departmentCode: 'DRAINAGE',
      subcategory: 'Blocked Gully Pit / Roadside Drain',
      severity: 'high',
      headlinePrefix: 'Drainage blockage / waterlogging',
    },
  },
  {
    pattern: /\b(water pipe|pipe leak|burst pipe|drinking water|muddy water|tap|standpost|tubewell|no water)\b/i,
    match: {
      departmentCode: 'WATER',
      subcategory: 'Burst / Leaking Water Pipeline',
      severity: 'high',
      headlinePrefix: 'Water pipeline leakage / supply issue',
    },
  },
  {
    pattern: /\b(street\s*light|lamp\s*post|dark street|broken light|light pole|bulb|led)\b/i,
    match: {
      departmentCode: 'LIGHTING',
      subcategory: 'Non-Functional Streetlight',
      severity: 'medium',
      headlinePrefix: 'Non-functional streetlight',
    },
  },
  {
    pattern: /\b(wire|cable|transformer|spark|feeder pillar|electric pole|shock|exposed wire)\b/i,
    match: {
      departmentCode: 'POWER',
      subcategory: 'Low-Hanging / Tangled Overhead Cables',
      severity: 'critical',
      headlinePrefix: 'Hazardous exposed electrical wiring / cable',
    },
  },
  {
    pattern: /\b(fallen tree|tree branch|uprooted|park|garden)\b/i,
    match: {
      departmentCode: 'PARKS',
      subcategory: 'Fallen Tree / Hazardous Hanging Branch',
      severity: 'high',
      headlinePrefix: 'Fallen tree / hazardous branch',
    },
  },
  {
    pattern: /\b(illegal construction|unauthorized|dilapidated|unsafe building|collaps|cracked wall)\b/i,
    match: {
      departmentCode: 'BUILDING',
      subcategory: 'Dilapidated / Unsafe Structure',
      severity: 'critical',
      headlinePrefix: 'Unsafe / unauthorized building structure',
    },
  },
  {
    pattern: /\b(mosquito|dengue|malaria|fogging|sanitation|public toilet)\b/i,
    match: {
      departmentCode: 'HEALTH',
      subcategory: 'Mosquito Breeding / Stagnant Water Source',
      severity: 'high',
      headlinePrefix: 'Public health & vector breeding hazard',
    },
  },
  {
    pattern: /\b(traffic|signal|illegal parking|encroachment|zebra crossing|signage)\b/i,
    match: {
      departmentCode: 'TRAFFIC',
      subcategory: 'Malfunctioning Traffic Signal',
      severity: 'medium',
      headlinePrefix: 'Traffic & road safety obstruction',
    },
  },
];

function capitalizeFirst(str: string): string {
  const trimmed = str.trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function heuristicAnalyze(
  input: AnalyzePhotoRequest,
  location: Awaited<ReturnType<typeof enrichKolkataLocation>>,
): AiAnalysisResult {
  const note = input.userNote?.trim() ?? '';
  const placeLabel = location.landmark || location.locality || 'Kolkata';
  const wardText = `Ward ${location.wardNumber} (Borough ${location.boroughRoman})`;

  let matched: HeuristicMatch | null = null;
  if (note) {
    for (const rule of HEURISTIC_RULES) {
      if (rule.pattern.test(note)) {
        matched = rule.match;
        break;
      }
    }
  }

  if (note) {
    const chosen: HeuristicMatch = matched ?? {
      departmentCode: 'ROADS',
      subcategory: KMC_DEPARTMENTS.ROADS.subcategories[0],
      severity: 'medium',
      headlinePrefix: capitalizeFirst(note.replace(/[.!?]+$/, '')),
    };
    const dept = KMC_DEPARTMENTS[chosen.departmentCode];
    const cleanNote = capitalizeFirst(note.replace(/[.!?]+$/, ''));
    const title =
      cleanNote.length <= 75
        ? `${cleanNote} — ${placeLabel}`.slice(0, 140)
        : `${chosen.headlinePrefix} at ${placeLabel}`.slice(0, 140);

    return normalizeAiOutput(
      {
        problemDetected: true,
        title,
        summary: `On-site photographic evidence has been captured at ${placeLabel}, ${wardText}. Reported issue: ${cleanNote}. The condition requires timely inspection and remedial action by the ${dept.name} team to ensure public safety and civic upkeep.`,
        departmentCode: chosen.departmentCode,
        complaintSubcategory: chosen.subcategory,
        severity: chosen.severity,
        confidence: 0.72,
        detectedObjects: [chosen.subcategory, placeLabel],
        recommendedAction: `Dispatch Borough ${location.boroughRoman} ${dept.name} team to inspect ${placeLabel} (Ward ${location.wardNumber}).`,
      },
      'heuristic',
      location,
      false,
    );
  }

  // Without a Vision AI key or user note, never guess a false civic problem.
  return normalizeAiOutput(
    {
      problemDetected: false,
      noProblemMessage:
        "Everything looks fine — no problem was automatically detected in this photo. Please pick an issue below or enter the details manually.",
      departmentCode: 'ROADS',
      complaintSubcategory: KMC_DEPARTMENTS.ROADS.subcategories[0],
      severity: 'low',
      confidence: 0.5,
      detectedObjects: [],
    },
    'heuristic',
    location,
    true,
  );
}

export class VisionReportService {
  constructor(private readonly config: AppConfig) {}

  async analyzePhoto(input: AnalyzePhotoRequest): Promise<AiAnalysisResult> {
    const location = await enrichKolkataLocation(input.location);
    const cleanBase64 = stripDataUrlPrefix(input.imageBase64);

    if (this.config.aiProvider === 'gemini' && this.config.geminiApiKey) {
      try {
        return await this.analyzeWithGemini(cleanBase64, input.mimeType, input.userNote, location);
      } catch (err) {
        console.warn('[VisionReportService] Gemini failed, falling back to heuristic:', err);
      }
    }

    if (this.config.aiProvider === 'openai' && this.config.openaiApiKey) {
      try {
        return await this.analyzeWithOpenAI(cleanBase64, input.mimeType, input.userNote, location);
      } catch (err) {
        console.warn('[VisionReportService] OpenAI failed, falling back to heuristic:', err);
      }
    }

    return heuristicAnalyze(input, location);
  }

  private async analyzeWithGemini(
    cleanBase64: string,
    mimeType: string,
    userNote: string | undefined,
    location: Awaited<ReturnType<typeof enrichKolkataLocation>>,
  ): Promise<AiAnalysisResult> {
    const contextPrompt = `Resolved site premises/landmark: ${location.landmark}. Full address: ${location.addressText ?? location.locality}. KMC Ward ${location.wardNumber}, Borough ${location.boroughRoman}.${userNote ? ` Citizen note: ${userNote}` : ''}`;

    const candidateModels = Array.from(
      new Set([
        this.config.geminiModel,
        'gemini-3.5-flash-lite',
        'gemini-flash-lite-latest',
        'gemini-3.1-flash-lite',
      ]),
    );

    let lastError: unknown;
    for (const model of candidateModels) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.config.geminiApiKey!)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [
            {
              role: 'user',
              parts: [
                { text: contextPrompt },
                { inlineData: { mimeType, data: cleanBase64 } },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        }),
      });

      if (resp.ok) {
        const body = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText = body.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
        const parsed = JSON.parse(rawText) as RawAiPayload;
        return normalizeAiOutput(parsed, 'gemini', location, false);
      }

      const errText = await resp.text();
      lastError = new Error(`Gemini (${model}) returned ${resp.status}: ${errText}`);
      // Retry next candidate model on transient overload / deprecation
      if (resp.status !== 503 && resp.status !== 429 && resp.status !== 404) {
        throw lastError;
      }
    }

    throw lastError ?? new Error('All Gemini vision models failed');
  }

  private async analyzeWithOpenAI(
    cleanBase64: string,
    mimeType: string,
    userNote: string | undefined,
    location: Awaited<ReturnType<typeof enrichKolkataLocation>>,
  ): Promise<AiAnalysisResult> {
    const contextPrompt = `Resolved site premises/landmark: ${location.landmark}. Full address: ${location.addressText ?? location.locality}. KMC Ward ${location.wardNumber}, Borough ${location.boroughRoman}.${userNote ? ` Citizen note: ${userNote}` : ''}`;

    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.openaiApiKey}`,
      },
      body: JSON.stringify({
        model: this.config.openaiModel,
        response_format: { type: 'json_object' },
        temperature: 0.2,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: contextPrompt },
              {
                type: 'image_url',
                image_url: { url: `data:${mimeType};base64,${cleanBase64}` },
              },
            ],
          },
        ],
      }),
    });

    if (!resp.ok) {
      throw new Error(`OpenAI API returned ${resp.status}: ${await resp.text()}`);
    }

    const body = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawText = body.choices?.[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(rawText) as RawAiPayload;
    return normalizeAiOutput(parsed, 'openai', location, false);
  }

  async verifyResolutionPhoto(params: {
    imageBase64: string;
    mimeType: string;
    originalTitle: string;
    departmentCode: KmcDepartmentCode;
    note?: string;
  }): Promise<{ cleared: boolean; reason: string; provider: 'gemini' | 'openai' | 'heuristic' }> {
    const cleanBase64 = stripDataUrlPrefix(params.imageBase64);
    const prompt = `You are verifying a civic "After" resolution photograph for Kolkata Municipal Corporation.
Original grievance: "${params.originalTitle}" (Department: ${params.departmentCode}).
${params.note ? `Citizen note: ${params.note}` : ''}
Inspect the photo and return strict JSON: {"cleared": boolean, "reason": "one short sentence"}
Set cleared=true if the hazard appears repaired/cleaned/resolved, or cleared=false if the same civic defect is clearly still present.`;

    if (this.config.aiProvider === 'gemini' && this.config.geminiApiKey) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${this.config.geminiModel}:generateContent?key=${encodeURIComponent(this.config.geminiApiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: prompt },
                    { inlineData: { mimeType: params.mimeType, data: cleanBase64 } },
                  ],
                },
              ],
              generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
            }),
          },
        );
        if (resp.ok) {
          const body = (await resp.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const parsed = JSON.parse(body.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}') as {
            cleared?: boolean;
            reason?: string;
          };
          return {
            cleared: parsed.cleared !== false,
            reason: parsed.reason?.trim() || 'Vision AI verified the follow-up photograph.',
            provider: 'gemini',
          };
        }
      } catch {
        // fall through to heuristic
      }
    }

    if (this.config.aiProvider === 'openai' && this.config.openaiApiKey) {
      try {
        const resp = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.config.openaiApiKey}`,
          },
          body: JSON.stringify({
            model: this.config.openaiModel,
            response_format: { type: 'json_object' },
            temperature: 0.1,
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: prompt },
                  { type: 'image_url', image_url: { url: `data:${params.mimeType};base64,${cleanBase64}` } },
                ],
              },
            ],
          }),
        });
        if (resp.ok) {
          const body = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
          const parsed = JSON.parse(body.choices?.[0]?.message?.content ?? '{}') as {
            cleared?: boolean;
            reason?: string;
          };
          return {
            cleared: parsed.cleared !== false,
            reason: parsed.reason?.trim() || 'Vision AI verified the follow-up photograph.',
            provider: 'openai',
          };
        }
      } catch {
        // fall through to heuristic
      }
    }

    const stillBroken = Boolean(params.note && /\b(still|not fixed|broken|pending|dirty)\b/i.test(params.note));
    return {
      cleared: !stillBroken,
      reason: stillBroken
        ? 'Follow-up note indicates the issue is still not fully resolved.'
        : 'After-photo evidence attached and logged for civic resolution.',
      provider: 'heuristic',
    };
  }
}
