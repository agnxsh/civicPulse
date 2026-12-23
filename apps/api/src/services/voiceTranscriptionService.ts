import type { TranscribeVoiceRequest, TranscribeVoiceResult } from '@civicly/shared';
import type { AppConfig } from '../config.js';

function stripDataUrlPrefix(input: string): string {
  const idx = input.indexOf('base64,');
  return idx >= 0 ? input.slice(idx + 'base64,'.length) : input;
}

export class VoiceTranscriptionService {
  constructor(private readonly config: AppConfig) {}

  async transcribe(input: TranscribeVoiceRequest): Promise<TranscribeVoiceResult> {
    const cleanBase64 = stripDataUrlPrefix(input.audioBase64);

    if (this.config.aiProvider === 'gemini' && this.config.geminiApiKey) {
      try {
        const langDesc =
          input.languageHint === 'bn'
            ? 'Bengali (বাংলা)'
            : input.languageHint === 'hi'
              ? 'Hindi (हिन्दी)'
              : input.languageHint === 'en'
                ? 'English'
                : 'Bengali, Hindi, or English';

        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${this.config.geminiModel}:generateContent?key=${encodeURIComponent(this.config.geminiApiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `Listen to this citizen civic grievance voice note (likely in ${langDesc}) from Kolkata.
Return strict JSON with keys:
- transcript: exact transcription in original script/language
- formalEnglishText: formal 2-3 sentence English civic complaint suitable for Kolkata Municipal Corporation
- formalBengaliText: formal 1-2 sentence Bengali (বাংলা) summary
- detectedLanguage: e.g. "bn", "hi", or "en"`,
                    },
                    {
                      inlineData: {
                        mimeType: input.mimeType || 'audio/webm',
                        data: cleanBase64,
                      },
                    },
                  ],
                },
              ],
              generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
            }),
          },
        );
        if (resp.ok) {
          const body = (await resp.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const parsed = JSON.parse(body.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}') as Partial<TranscribeVoiceResult>;
          if (parsed.formalEnglishText) {
            return {
              transcript: parsed.transcript || parsed.formalEnglishText,
              formalEnglishText: parsed.formalEnglishText,
              formalBengaliText: parsed.formalBengaliText,
              detectedLanguage: parsed.detectedLanguage || input.languageHint,
              provider: 'gemini',
            };
          }
        }
      } catch {
        // fall through to heuristic
      }
    }

    if (this.config.aiProvider === 'openai' && this.config.openaiApiKey) {
      try {
        const audioBytes = Buffer.from(cleanBase64, 'base64');
        const ext = input.mimeType.includes('mp4') ? 'mp4' : input.mimeType.includes('wav') ? 'wav' : 'webm';
        const form = new FormData();
        form.append('file', new Blob([audioBytes], { type: input.mimeType }), `voice.${ext}`);
        form.append('model', 'whisper-1');
        if (input.languageHint !== 'auto') {
          form.append('language', input.languageHint);
        }

        const whisperResp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.config.openaiApiKey}` },
          body: form,
        });
        if (whisperResp.ok) {
          const wData = (await whisperResp.json()) as { text?: string };
          const transcript = wData.text?.trim() || '';
          if (transcript) {
            return {
              transcript,
              formalEnglishText: `Citizen voice report: ${transcript}`,
              detectedLanguage: input.languageHint === 'auto' ? 'en' : input.languageHint,
              provider: 'openai',
            };
          }
        }
      } catch {
        // fall through to heuristic
      }
    }

    const hintLabel =
      input.languageHint === 'bn' ? 'Bengali' : input.languageHint === 'hi' ? 'Hindi' : 'English';
    return {
      transcript: `[${hintLabel} voice note attached — ${Math.max(1, Math.round((cleanBase64.length * 0.75) / 1024))} KB]`,
      formalEnglishText:
        'Citizen submitted a voice note describing the civic hazard at this location. Kindly inspect and resolve at the earliest.',
      formalBengaliText:
        'নাগরিক এই স্থানের নাগরিক সমস্যাটি সম্পর্কে ভয়েস নোটের মাধ্যমে অভিযোগ জানিয়েছেন। অনুগ্রহ করে দ্রুত পরিদর্শন ও সমাধান করুন।',
      detectedLanguage: input.languageHint === 'auto' ? 'bn' : input.languageHint,
      provider: 'heuristic',
    };
  }
}
