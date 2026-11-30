import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Type } from '@google/genai';
import {
  runCamGoAI,
  stripBase64DataUrlPrefix,
  stripMarkdownCodeFences,
  isRateLimitError,
} from './aiRouter.js';

function parseJsonBody(req: VercelRequest): Record<string, any> {
  let body: any = req?.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  return body && typeof body === 'object' ? body : {};
}

const ALLOWED_LANGUAGES = new Set([
  'English',
  'Bahasa Melayu',
  'Mandarin',
  'Tamil',
  'Japanese',
  'Korean',
]);

function extractJsonObject(raw: string): Record<string, any> | null {
  const cleaned = stripMarkdownCodeFences(raw);
  if (!cleaned) return null;
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        return parsed && typeof parsed === 'object' ? parsed : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function clampCoord(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(1000, Math.round(num)));
}

export interface TranslatedTextRegion {
  original: string;
  translated: string;
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: `Method ${req.method || 'UNKNOWN'} not allowed. Use POST.` });
  }

  try {
    const body = parseJsonBody(req);
    const imageObj =
      body.image && typeof body.image === 'object' ? (body.image as Record<string, any>) : null;
    const rawImageCandidate =
      (typeof body.imageBase64 === 'string' && body.imageBase64) ||
      (typeof body.base64Data === 'string' && body.base64Data) ||
      (typeof body.image === 'string' && body.image) ||
      (typeof imageObj?.base64Data === 'string' && imageObj.base64Data) ||
      (typeof imageObj?.imageBase64 === 'string' && imageObj.imageBase64) ||
      (typeof imageObj?.data === 'string' && imageObj.data) ||
      '';
    const rawBase64 = rawImageCandidate.trim();

    const rawMimeType = String(
      body.mimeType || imageObj?.mimeType || 'image/jpeg'
    ).trim();
    const rawTargetLang = String(
      body.targetLang || body.targetLanguage || 'English'
    ).trim();
    const customPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const scanMode = body.mode === 'live' ? 'live' : 'photo';

    const targetLanguage = ALLOWED_LANGUAGES.has(rawTargetLang) ? rawTargetLang : 'English';

    // Strip optional data URL prefix if present
    const { base64Data, detectedMimeType } = stripBase64DataUrlPrefix(rawBase64);
    if (!base64Data) {
      return res.status(400).json({ ok: false, error: 'Image data is required for translation.' });
    }

    // Reject oversized payloads (> ~6MB base64)
    if (base64Data.length > 6 * 1024 * 1024) {
      return res.status(413).json({
        ok: false,
        error: 'Compressed image is still too large. Please choose a smaller photo.',
      });
    }

    const mimeType =
      detectedMimeType ||
      (/^image\/(jpeg|jpg|png|webp|gif)$/i.test(rawMimeType)
        ? rawMimeType === 'image/jpg'
          ? 'image/jpeg'
          : rawMimeType
        : 'image/jpeg');

    const systemInstruction = `You are CamGo's real-time AI Menu, Signboard & Trail Notice Translator for travelers visiting Cameron Highlands, Malaysia.
Always return accurate JSON matching the requested schema. Never store or invent text that is not visible in the image.`;

    const prompt = `${
      customPrompt ? `Additional caller instruction: ${customPrompt}\n\n` : ''
    }Analyze this ${scanMode === 'live' ? 'live camera viewfinder frame' : 'photo'} carefully:
1. Determine if there is readable text (menu items, prices, stall signboard, road sign, forestry/trail warning, shop notice). Set "hasText" to false if the frame only shows scenery, blur, or no readable text.
2. Extract ALL visible text cleanly into "originalText" (preserving RM prices and lines) and identify the primary source language(s) in "detectedLanguage".
3. Translate all extracted text naturally and accurately into ${targetLanguage} in "translatedText".
4. Populate "regions" with bounding-box overlays for each main text block or menu line (up to 16 regions) so the app can render translated text directly on top of the original text on screen:
   - Use normalized 0-1000 image coordinates: ymin (top), xmin (left), ymax (bottom), xmax (right).
   - Keep each region's "translated" text concise and natural in ${targetLanguage} so it fits cleanly over the original text box.
5. Add brief, helpful local Malaysian / Cameron Highlands context notes in "contextNotes" ONLY when local dishes or signs appear (e.g., Nasi Lemak, Steamboat, Teh Tarik, Char Kuey Teow, Roti Canai, Halal notice, Tanah Runtuh, Kawasan Larangan, Hutan Simpan). Otherwise return an empty array [].`;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        hasText: {
          type: Type.BOOLEAN,
          description: 'True if readable text was detected in the image; false otherwise.',
        },
        detectedLanguage: {
          type: Type.STRING,
          description: 'Detected source language(s) of the visible text.',
        },
        summary: {
          type: Type.STRING,
          description: `Short 1-sentence summary in ${targetLanguage} of what the menu or sign shows.`,
        },
        originalText: {
          type: Type.STRING,
          description: 'All visible text extracted from the image with line breaks preserved.',
        },
        translatedText: {
          type: Type.STRING,
          description: `Accurate translation of the extracted text in ${targetLanguage}.`,
        },
        regions: {
          type: Type.ARRAY,
          description: 'Detected text regions with normalized 0-1000 bounding boxes for direct AR overlay.',
          items: {
            type: Type.OBJECT,
            properties: {
              original: { type: Type.STRING, description: 'Original text in this bounding box.' },
              translated: {
                type: Type.STRING,
                description: `Concise ${targetLanguage} translation to overlay directly over this region.`,
              },
              ymin: { type: Type.INTEGER, description: 'Top coordinate (0-1000).' },
              xmin: { type: Type.INTEGER, description: 'Left coordinate (0-1000).' },
              ymax: { type: Type.INTEGER, description: 'Bottom coordinate (0-1000).' },
              xmax: { type: Type.INTEGER, description: 'Right coordinate (0-1000).' },
            },
          },
        },
        contextNotes: {
          type: Type.ARRAY,
          description: 'Brief Malaysian / Cameron Highlands cultural, dish, or trail safety notes.',
          items: {
            type: Type.OBJECT,
            properties: {
              term: { type: Type.STRING, description: 'Local dish, term, or warning phrase.' },
              note: { type: Type.STRING, description: `Brief explanation in ${targetLanguage}.` },
            },
          },
        },
      },
    };

    const aiResult = await runCamGoAI({
      prompt,
      systemInstruction,
      imageBase64: base64Data,
      mimeType,
      jsonMode: true,
      responseSchema,
      thinkingLevel: 'low',
      useInteractions: false,
      timeoutMs: scanMode === 'live' ? 9500 : 15000,
    });

    const parsed = extractJsonObject(aiResult.text);
    if (!parsed) {
      return res.status(502).json({
        error: 'The translator returned an unreadable format. Please hold steady and try again.',
        code: 'INVALID_FORMAT',
      });
    }

    const regions: TranslatedTextRegion[] = Array.isArray(parsed.regions)
      ? parsed.regions
          .filter((r: any) => r && typeof r.translated === 'string' && r.translated.trim())
          .map((r: any) => {
            const ymin = clampCoord(r.ymin);
            const xmin = clampCoord(r.xmin);
            const ymax = Math.max(ymin + 18, clampCoord(r.ymax));
            const xmax = Math.max(xmin + 24, clampCoord(r.xmax));
            return {
              original: String(r.original || '').trim(),
              translated: String(r.translated || '').trim(),
              ymin,
              xmin,
              ymax: Math.min(1000, ymax),
              xmax: Math.min(1000, xmax),
            };
          })
          .filter((r: TranslatedTextRegion) => r.ymax > r.ymin && r.xmax > r.xmin)
          .slice(0, 16)
      : [];

    const contextNotes = Array.isArray(parsed.contextNotes)
      ? parsed.contextNotes
          .filter((item: any) => item && (item.term || item.note))
          .map((item: any) => ({
            term: String(item.term || '').trim(),
            note: String(item.note || '').trim(),
          }))
          .slice(0, 6)
      : [];

    const originalText = String(parsed.originalText || '').trim();
    const translatedText = String(parsed.translatedText || '').trim();
    const hasText =
      typeof parsed.hasText === 'boolean'
        ? parsed.hasText
        : Boolean(originalText || translatedText || regions.length > 0);

    return res.status(200).json({
      ok: true,
      text: aiResult.text,
      provider: aiResult.provider,
      model: aiResult.model,
      fellBackFrom429: aiResult.fellBackFrom429,
      targetLanguage,
      hasText,
      detectedLanguage: String(parsed.detectedLanguage || 'Detected Text').trim(),
      summary: String(parsed.summary || '').trim(),
      originalText,
      translatedText,
      regions,
      contextNotes,
    });
  } catch (err: any) {
    console.error('[VERCEL /api/translate ERROR]', err);
    if (isRateLimitError(err)) {
      return res.status(429).json({
        error: 'Translation quota is temporarily busy. Cooling down briefly before next scan...',
        code: 'RATE_LIMITED',
      });
    }

    const rawStatus = Number(err?.status || err?.code || 0);
    const msg = String(err?.message || '');
    const isBusy =
      rawStatus === 503 ||
      rawStatus === 504 ||
      /503|unavailable|high demand|overloaded|timed out/i.test(msg);
    const status = rawStatus >= 400 && rawStatus < 600 ? rawStatus : isBusy ? 503 : 500;
    return res.status(status).json({
      error: isBusy
        ? 'AI translation service is briefly busy. Retrying automatically...'
        : msg || 'Unexpected error while translating image.',
      ...(isBusy ? { code: 'MODEL_BUSY' } : {}),
    });
  }
}
