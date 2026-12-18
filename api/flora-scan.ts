import crypto from 'crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { GoogleGenAI, Type } from '@google/genai';
import { applyApiSecurityHeaders, checkRateLimit, getClientIp, safePublicError } from './_security.js';
import { runCamGoAI, stripBase64DataUrlPrefix, stripMarkdownCodeFences } from './aiRouter.js';

export type FloraLocale = 'en' | 'ms-MY';

export interface FloraLocationPayload {
  lat?: number;
  lng?: number;
  trailLabel?: string;
}

export interface FloraScanResultPayload {
  isPlantDetected: boolean;
  commonNameEn: string;
  commonNameMs: string;
  scientificName: string;
  family: string;
  confidence: 'High' | 'Medium' | 'Low';
  toxicity: 'safe' | 'caution' | 'toxic' | 'unknown';
  toxicityNotes: string;
  description: string;
  originStatus: string;
  habitat: string;
  conservationNote: string;
  gbifKey?: number;
  gbifCanonicalName?: string;
  databaseMatchSource?: string;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = /^image\/(jpeg|jpg|png|webp|gif)$/i;

const RATE_LIMIT_MAX_REQUESTS = 12;
const RATE_LIMIT_WINDOW_MS = 60_000;

const HANDLER_BUDGET_MS = 18_500;
const GEMINI_CALL_TIMEOUT_MS = 13_500;
const PLANTNET_TIMEOUT_MS = 4_500;
const GBIF_TIMEOUT_MS = 3_500;

const FLORA_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_FLORA_CACHE_ENTRIES = 250;

interface CachedFloraEntry {
  model: string;
  result: FloraScanResultPayload;
  expiresAt: number;
}

const floraResponseCache = new Map<string, CachedFloraEntry>();

function buildFloraCacheKey(imageBytes: Buffer, locale: FloraLocale): string {
  const hash = crypto.createHash('sha256').update(imageBytes).digest('hex');
  return `${hash}:${locale}`;
}

function getCachedFloraScan(cacheKey: string): CachedFloraEntry | null {
  const entry = floraResponseCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    floraResponseCache.delete(cacheKey);
    return null;
  }
  // Refresh LRU order
  floraResponseCache.delete(cacheKey);
  floraResponseCache.set(cacheKey, entry);
  return entry;
}

function setCachedFloraScan(cacheKey: string, model: string, result: FloraScanResultPayload): void {
  // Never cache non-plant detections or low-confidence/uncertain identifications
  if (!result.isPlantDetected || result.confidence === 'Low') {
    return;
  }
  const now = Date.now();
  // Purge expired entries opportunistically
  for (const [key, item] of floraResponseCache.entries()) {
    if (now > item.expiresAt) {
      floraResponseCache.delete(key);
    }
  }
  if (floraResponseCache.size >= MAX_FLORA_CACHE_ENTRIES) {
    const oldestKey = floraResponseCache.keys().next().value;
    if (oldestKey) {
      floraResponseCache.delete(oldestKey);
    }
  }
  floraResponseCache.set(cacheKey, {
    model,
    result,
    expiresAt: now + FLORA_CACHE_TTL_MS,
  });
}

class FloraApiError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;

  constructor(message: string, status = 500, code = 'INTERNAL_ERROR', retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function runWithTimeout<T>(
  work: Promise<T>,
  timeoutMs: number,
  onTimeout?: () => void,
  timeoutMessage = 'Upstream AI identification timed out.'
): Promise<T> {
  const safeMs = Math.max(500, timeoutMs);
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      work,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          if (onTimeout) {
            try {
              onTimeout();
            } catch {
              // ignore cleanup errors
            }
          }
          reject(new FloraApiError(timeoutMessage, 504, 'UPSTREAM_TIMEOUT', 15));
        }, safeMs);
      }),
    ]);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

interface ParsedFloraRequest {
  imageBase64: string;
  mimeType: string;
  locale: FloraLocale;
  location?: FloraLocationPayload;
}

async function readRawRequestBuffer(req: VercelRequest): Promise<Buffer> {
  if (Buffer.isBuffer((req as any).body)) {
    return (req as any).body;
  }
  if (typeof (req as any).body === 'string') {
    return Buffer.from((req as any).body, 'latin1');
  }
  if ((req as any).readableEnded || (req as any).complete) {
    return Buffer.alloc(0);
  }
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    const timeout = setTimeout(() => {
      cleanup();
      resolve(Buffer.concat(chunks));
    }, 10000);
    const cleanup = () => {
      clearTimeout(timeout);
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
    };
    const onData = (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > MAX_UPLOAD_BYTES + 256 * 1024) {
        cleanup();
        reject(Object.assign(new Error('Uploaded image exceeds 5MB limit.'), { status: 413 }));
        return;
      }
      chunks.push(buf);
    };
    const onEnd = () => {
      cleanup();
      resolve(Buffer.concat(chunks));
    };
    const onError = (err: unknown) => {
      cleanup();
      reject(err);
    };
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
  });
}

function parseMultipartFormDataBuffer(
  rawBuffer: Buffer,
  contentType: string
): ParsedFloraRequest | null {
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  const boundary = boundaryMatch?.[1] || boundaryMatch?.[2];
  if (!boundary) return null;

  const delimiter = Buffer.from(`--${boundary}`);
  const parts: Array<{ headers: string; body: Buffer }> = [];

  let offset = rawBuffer.indexOf(delimiter);
  if (offset === -1) return null;

  while (offset !== -1) {
    const partStart = offset + delimiter.length;
    if (rawBuffer.slice(partStart, partStart + 2).toString('utf8') === '--') {
      break;
    }
    const afterCrlf =
      rawBuffer[partStart] === 13 && rawBuffer[partStart + 1] === 10
        ? partStart + 2
        : partStart;
    const nextDelimiterIdx = rawBuffer.indexOf(delimiter, afterCrlf);
    if (nextDelimiterIdx === -1) break;

    const partSlice = rawBuffer.slice(afterCrlf, nextDelimiterIdx);
    const headerEnd = partSlice.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd !== -1) {
      const headers = partSlice.slice(0, headerEnd).toString('utf8');
      let body = partSlice.slice(headerEnd + 4);
      if (body.length >= 2 && body[body.length - 2] === 13 && body[body.length - 1] === 10) {
        body = body.slice(0, body.length - 2);
      }
      parts.push({ headers, body });
    }
    offset = nextDelimiterIdx;
  }

  let imageBase64 = '';
  let mimeType = 'image/jpeg';
  let locale: FloraLocale = 'en';
  let location: FloraLocationPayload | undefined;

  for (const part of parts) {
    const nameMatch = part.headers.match(/name="([^"]+)"/i);
    const fieldName = nameMatch?.[1] || '';

    if (fieldName === 'image') {
      const ctMatch = part.headers.match(/content-type:\s*([^\r\n;]+)/i);
      const candidateMime = ctMatch?.[1]?.trim().toLowerCase() || 'image/jpeg';
      mimeType = candidateMime === 'image/jpg' ? 'image/jpeg' : candidateMime;
      imageBase64 = part.body.toString('base64');
    } else if (fieldName === 'locale') {
      const val = part.body.toString('utf8').trim();
      locale = val === 'ms-MY' || val === 'bm' ? 'ms-MY' : 'en';
    } else if (fieldName === 'location') {
      const rawLoc = part.body.toString('utf8').trim();
      if (rawLoc) {
        try {
          const parsedLoc = JSON.parse(rawLoc);
          if (parsedLoc && typeof parsedLoc === 'object') {
            location = {
              lat: typeof parsedLoc.lat === 'number' ? parsedLoc.lat : undefined,
              lng: typeof parsedLoc.lng === 'number' ? parsedLoc.lng : undefined,
              trailLabel:
                typeof parsedLoc.trailLabel === 'string'
                  ? parsedLoc.trailLabel.slice(0, 120)
                  : undefined,
            };
          }
        } catch {
          // ignore malformed optional location JSON
        }
      }
    }
  }

  if (!imageBase64) return null;
  return { imageBase64, mimeType, locale, location };
}

async function parseIncomingFloraRequest(req: VercelRequest): Promise<ParsedFloraRequest> {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();

  if (contentType.includes('multipart/form-data')) {
    const rawBuffer = await readRawRequestBuffer(req);
    const parsed = parseMultipartFormDataBuffer(rawBuffer, String(req.headers['content-type'] || ''));
    if (!parsed || !parsed.imageBase64) {
      throw new FloraApiError('Image file field "image" is required.', 400, 'INVALID_IMAGE');
    }
    return parsed;
  }

  let body: any = (req as any).body;
  if (body === undefined) {
    const rawBuffer = await readRawRequestBuffer(req);
    if (rawBuffer.length > 0) {
      try {
        body = JSON.parse(rawBuffer.toString('utf8'));
      } catch {
        body = {};
      }
    }
  } else if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }

  const rawCandidate =
    (typeof body?.imageBase64 === 'string' && body.imageBase64) ||
    (typeof body?.image === 'string' && body.image) ||
    '';
  const { base64Data, detectedMimeType } = stripBase64DataUrlPrefix(rawCandidate);
  if (!base64Data) {
    throw new FloraApiError('Plant image data is required.', 400, 'INVALID_IMAGE');
  }

  const rawMime = String(body?.mimeType || 'image/jpeg').trim().toLowerCase();
  const mimeType =
    detectedMimeType || (ALLOWED_IMAGE_MIME.test(rawMime) ? (rawMime === 'image/jpg' ? 'image/jpeg' : rawMime) : 'image/jpeg');

  const locale: FloraLocale = body?.locale === 'ms-MY' || body?.locale === 'bm' ? 'ms-MY' : 'en';
  const loc = body?.location && typeof body.location === 'object' ? body.location : undefined;

  return {
    imageBase64: base64Data,
    mimeType,
    locale,
    location: loc
      ? {
          lat: typeof loc.lat === 'number' ? loc.lat : undefined,
          lng: typeof loc.lng === 'number' ? loc.lng : undefined,
          trailLabel: typeof loc.trailLabel === 'string' ? loc.trailLabel.slice(0, 120) : undefined,
        }
      : undefined,
  };
}

async function lookupGbifTaxonomy(
  scientificName: string,
  timeoutMs = GBIF_TIMEOUT_MS
): Promise<{
  gbifKey?: number;
  canonicalName?: string;
  family?: string;
}> {
  const cleanName = scientificName.trim();
  if (!cleanName || /^unknown|unidentified|not applicable|n\/a$/i.test(cleanName)) {
    return {};
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(500, timeoutMs));
  try {
    const resp = await fetch(
      `https://api.gbif.org/v1/species/match?name=${encodeURIComponent(cleanName)}&kingdom=Plantae`,
      {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      }
    );
    if (!resp.ok) return {};
    const data: any = await resp.json();
    if (data && data.matchType && data.matchType !== 'NONE' && typeof data.usageKey === 'number') {
      return {
        gbifKey: data.usageKey,
        canonicalName: typeof data.canonicalName === 'string' ? data.canonicalName : undefined,
        family: typeof data.family === 'string' ? data.family : undefined,
      };
    }
    return {};
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

async function lookupPlantNetOptional(
  imageBytes: Buffer,
  mimeType: string,
  timeoutMs = PLANTNET_TIMEOUT_MS
): Promise<{ scientificName?: string; family?: string; commonNames?: string[]; score?: number } | null> {
  const plantNetKey = process.env.PLANTNET_API_KEY?.trim();
  if (!plantNetKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(500, timeoutMs));
  try {
    const blob = new Blob([new Uint8Array(imageBytes)], { type: mimeType });
    const form = new FormData();
    form.append('images', blob, 'flora-scan.jpg');
    form.append('organs', 'auto');

    const resp = await fetch(
      `https://my-api.plantnet.org/v2/identify/all?api-key=${encodeURIComponent(plantNetKey)}&lang=en`,
      {
        method: 'POST',
        body: form,
        signal: controller.signal,
      }
    );
    if (!resp.ok) return null;
    const data: any = await resp.json();
    const top = Array.isArray(data?.results) ? data.results[0] : null;
    if (!top?.species?.scientificNameWithoutAuthor) return null;
    return {
      scientificName: String(top.species.scientificNameWithoutAuthor),
      family: top.species.family?.scientificNameWithoutAuthor
        ? String(top.species.family.scientificNameWithoutAuthor)
        : undefined,
      commonNames: Array.isArray(top.species.commonNames) ? top.species.commonNames : [],
      score: typeof top.score === 'number' ? top.score : undefined,
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      console.warn('[Flora Scan] Pl@ntNet API timed out; continuing with Gemini Vision.');
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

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

function normalizeConfidence(raw: unknown): 'High' | 'Medium' | 'Low' {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'high' || val === 'tinggi') return 'High';
  if (val === 'medium' || val === 'sederhana') return 'Medium';
  return 'Low';
}

function normalizeToxicity(raw: unknown): 'safe' | 'caution' | 'toxic' | 'unknown' {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'safe' || val === 'non-toxic' || val === 'selamat') return 'safe';
  if (val === 'caution' || val === 'irritant' || val === 'berjaga') return 'caution';
  if (val === 'toxic' || val === 'poisonous' || val === 'beracun') return 'toxic';
  return 'unknown';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  applyApiSecurityHeaders(req, res, 'POST,OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({
      ok: false,
      error: 'Method not allowed. Use POST.',
      code: 'METHOD_NOT_ALLOWED',
    });
  }

  const clientIp = getClientIp(req);
  const rl = checkRateLimit(`flora-scan:${clientIp}`, RATE_LIMIT_MAX_REQUESTS, RATE_LIMIT_WINDOW_MS);
  if (!rl.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    res.setHeader('Retry-After', String(retryAfterSeconds));
    return res.status(429).json({
      ok: false,
      error: 'Too many scan requests',
      code: 'RATE_LIMITED',
      retryAfterSeconds,
    });
  }

  const handlerDeadlineAt = Date.now() + HANDLER_BUDGET_MS;
  const getRemainingBudgetMs = () => Math.max(1000, handlerDeadlineAt - Date.now());

  try {
    const parsedReq = await parseIncomingFloraRequest(req);
    if (!ALLOWED_IMAGE_MIME.test(parsedReq.mimeType)) {
      return res.status(415).json({
        ok: false,
        error: 'Unsupported image format. Use JPEG, PNG, or WebP.',
        code: 'UNSUPPORTED_MEDIA_TYPE',
      });
    }

    const imageBytes = Buffer.from(parsedReq.imageBase64, 'base64');
    if (imageBytes.length === 0) {
      return res.status(400).json({
        ok: false,
        error: 'Uploaded image payload is empty.',
        code: 'INVALID_IMAGE',
      });
    }
    if (imageBytes.length > MAX_UPLOAD_BYTES) {
      return res.status(413).json({
        ok: false,
        error: 'Compressed photo exceeds 5MB limit.',
        code: 'PAYLOAD_TOO_LARGE',
      });
    }

    const isMs = parsedReq.locale === 'ms-MY';

    // Check deterministic SHA-256 + locale response cache before spending AI/Pl@ntNet quota
    const cacheKey = buildFloraCacheKey(imageBytes, parsedReq.locale);
    const cachedHit = getCachedFloraScan(cacheKey);
    if (cachedHit) {
      res.setHeader('X-Flora-Cache', 'HIT');
      return res.status(200).json({
        ok: true,
        model: cachedHit.model,
        cache: 'HIT',
        result: cachedHit.result,
      });
    }
    res.setHeader('X-Flora-Cache', 'MISS');

    const locationContext = parsedReq.location?.trailLabel
      ? `Trail/Location note: ${parsedReq.location.trailLabel}`
      : parsedReq.location?.lat && parsedReq.location?.lng
      ? `Coordinates: ${parsedReq.location.lat.toFixed(4)}, ${parsedReq.location.lng.toFixed(4)} (Cameron Highlands)`
      : 'Location: Cameron Highlands, Malaysia (1,100m–2,032m montane & highland agro ecosystem)';

    // Run optional Pl@ntNet cross-check in parallel with a strict bounded timeout (never blocks Gemini on timeout)
    const plantNetPromise = lookupPlantNetOptional(
      imageBytes,
      parsedReq.mimeType,
      Math.min(PLANTNET_TIMEOUT_MS, getRemainingBudgetMs())
    );

    const systemInstruction = `You are CamGo AI Flora Scanner, an expert Malaysian highland and tropical botanist specialized in Cameron Highlands (Mossy Forest, Gunung Brinchang, Tanah Rata trails, montane orchids, pitcher plants/Nepenthes, Rhododendron, tree ferns, bryophytes, ornamental gardens, and roadside flora).
Analyze the provided photo carefully and accurately:
- If the photo is NOT a plant, flower, leaf, moss, or fungus (or is far too blurry/dark to identify any botanical specimen), set "isPlantDetected" to false, "confidence" to "Low", "toxicity" to "unknown", and clearly explain what is needed (a closer, well-lit photo of leaves or flowers).
- Never guess wildly or misidentify hazardous lookalikes as edible/safe. If uncertain about toxicity, use "caution" or "unknown".
- When "locale" is "ms-MY", write toxicityNotes, description, originStatus, habitat, and conservationNote in natural Bahasa Malaysia (Malaysia standard, NOT Indonesian terms like "anda bisa" or "karena").
- Always provide BOTH "commonNameEn" (English common name) and "commonNameMs" (Malay common name).
- Keep conservation reminders accurate for Cameron Highlands forest reserves (do not pick wild orchids, pitcher plants, or mossy forest flora).`;

    const promptText = `Identify the plant, flower, fern, or leaf in this photo.
${locationContext}
Output language for narrative fields: ${isMs ? 'Bahasa Malaysia (ms-MY)' : 'English (en)'}.
Return valid JSON matching the requested schema.`;

    const jsonSchema = {
      type: Type.OBJECT,
      properties: {
        isPlantDetected: { type: Type.BOOLEAN },
        commonNameEn: { type: Type.STRING },
        commonNameMs: { type: Type.STRING },
        scientificName: { type: Type.STRING },
        family: { type: Type.STRING },
        confidence: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
        toxicity: { type: Type.STRING, enum: ['safe', 'caution', 'toxic', 'unknown'] },
        toxicityNotes: { type: Type.STRING },
        description: { type: Type.STRING },
        originStatus: { type: Type.STRING },
        habitat: { type: Type.STRING },
        conservationNote: { type: Type.STRING },
      },
      required: [
        'isPlantDetected',
        'commonNameEn',
        'commonNameMs',
        'scientificName',
        'family',
        'confidence',
        'toxicity',
        'toxicityNotes',
        'description',
        'originStatus',
        'habitat',
        'conservationNote',
      ],
    };

    let rawAiText = '';
    let providerLabel = 'gemini';
    let modelUsed = 'gemini-3.5-flash-lite';

    const geminiKey = process.env.GEMINI_API_KEY?.trim() || process.env.VITE_GEMINI_API_KEY?.trim() || '';

    if (geminiKey) {
      const interactionAbort = new AbortController();
      try {
        const ai = new GoogleGenAI({
          apiKey: geminiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const geminiTimeoutMs = Math.min(GEMINI_CALL_TIMEOUT_MS, getRemainingBudgetMs());
        const interaction = await runWithTimeout(
          ai.interactions.create(
            {
              model: 'gemini-3.5-flash-lite',
              store: false,
              system_instruction: systemInstruction,
              input: [
                { type: 'text', text: promptText },
                {
                  type: 'image',
                  data: parsedReq.imageBase64,
                  mime_type: parsedReq.mimeType as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif',
                },
              ],
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: jsonSchema,
              },
              generation_config: {
                thinking_level: 'minimal',
              },
            },
            { signal: interactionAbort.signal }
          ),
          geminiTimeoutMs,
          () => interactionAbort.abort(),
          isMs
            ? 'Masa menunggu imbasan AI tamat. Foto disimpan untuk percubaan semula automatik.'
            : 'Flora Vision request timed out. Scan queued for automatic retry.'
        );
        rawAiText = String(interaction.output_text ?? '').trim();
      } catch (interactionErr: any) {
        if (interactionErr instanceof FloraApiError && interactionErr.code === 'UPSTREAM_TIMEOUT') {
          throw interactionErr;
        }
        console.warn('[Flora Scan] Interactions API fallback to runCamGoAI:', interactionErr);
      }
    }

    if (!rawAiText) {
      const fallbackBudgetMs = Math.min(12_000, getRemainingBudgetMs());
      if (fallbackBudgetMs <= 1200) {
        throw new FloraApiError(
          isMs
            ? 'Masa menunggu imbasan AI tamat. Sila cuba sebentar lagi.'
            : 'Flora Vision request exceeded time budget. Please retry.',
          504,
          'UPSTREAM_TIMEOUT',
          15
        );
      }
      const fallback = await runWithTimeout(
        runCamGoAI({
          prompt: promptText,
          systemInstruction,
          imageBase64: parsedReq.imageBase64,
          mimeType: parsedReq.mimeType,
          jsonMode: true,
          responseSchema: jsonSchema,
          thinkingLevel: 'low',
          timeoutMs: fallbackBudgetMs,
        }),
        fallbackBudgetMs,
        undefined,
        isMs
          ? 'Masa menunggu perkhidmatan AI tamat. Foto disimpan untuk percubaan semula.'
          : 'Flora identification provider timed out. Scan queued for retry.'
      );
      rawAiText = fallback.text;
      providerLabel = fallback.provider;
      modelUsed = fallback.model;
    }

    const parsedAi = extractJsonObject(rawAiText);
    if (!parsedAi) {
      return res.status(502).json({
        ok: false,
        error: isMs
          ? 'Tidak dapat membaca keputusan imbasan flora. Sila cuba lagi dengan gambar lebih jelas.'
          : 'Could not parse structured botanical identification from image. Please try a clearer photo.',
        code: 'AI_PARSE_ERROR',
        retryAfterSeconds: 10,
      });
    }

    const plantNetMatch = await plantNetPromise;
    const isPlantDetected = parsedAi.isPlantDetected !== false;

    let scientificName = String(parsedAi.scientificName || '').trim() || 'Unidentified specimen';
    if (
      isPlantDetected &&
      plantNetMatch?.scientificName &&
      (normalizeConfidence(parsedAi.confidence) === 'Low' || !parsedAi.scientificName)
    ) {
      scientificName = plantNetMatch.scientificName;
    }

    const gbifMatch =
      isPlantDetected && getRemainingBudgetMs() > 1500
        ? await lookupGbifTaxonomy(scientificName, Math.min(GBIF_TIMEOUT_MS, getRemainingBudgetMs()))
        : {};

    const result: FloraScanResultPayload = {
      isPlantDetected,
      commonNameEn:
        String(parsedAi.commonNameEn || '').trim() ||
        (isPlantDetected ? 'Unidentified Highland Plant' : 'No Plant Detected'),
      commonNameMs:
        String(parsedAi.commonNameMs || '').trim() ||
        (isPlantDetected ? 'Tumbuhan Tanah Tinggi Tidak Dikenal Pasti' : 'Tiada Tumbuhan Dikesan'),
      scientificName: gbifMatch.canonicalName || scientificName,
      family: String(parsedAi.family || gbifMatch.family || plantNetMatch?.family || 'Unknown').trim(),
      confidence: isPlantDetected ? normalizeConfidence(parsedAi.confidence) : 'Low',
      toxicity: isPlantDetected ? normalizeToxicity(parsedAi.toxicity) : 'unknown',
      toxicityNotes:
        String(parsedAi.toxicityNotes || '').trim() ||
        (isMs
          ? 'Status ketoksikan belum dapat disahkan. Elakkan menyentuh atau memakan tumbuhan liar.'
          : 'Toxicity could not be fully verified. Avoid touching sap or ingesting wild plants.'),
      description:
        String(parsedAi.description || '').trim() ||
        (isMs
          ? 'Sila ambil gambar daun atau bunga yang lebih dekat dan jelas dalam pencahayaan mencukupi.'
          : 'Please capture a sharper close-up photo of the leaves, stem, or flowers in good lighting.'),
      originStatus:
        String(parsedAi.originStatus || '').trim() ||
        (isMs ? 'Tidak diketahui' : 'Unknown origin'),
      habitat:
        String(parsedAi.habitat || '').trim() ||
        (isMs ? 'Ekosistem Tanah Tinggi Cameron Highlands' : 'Cameron Highlands ecosystem'),
      conservationNote:
        String(parsedAi.conservationNote || '').trim() ||
        (isMs
          ? 'Hutan Simpan Cameron Highlands: Dilarang memetik, mencabut atau merosakkan flora liar.'
          : 'Cameron Highlands Forest Reserve: Do not pick, uproot, or disturb wild highland flora.'),
      ...(gbifMatch.gbifKey ? { gbifKey: gbifMatch.gbifKey } : {}),
      ...(gbifMatch.canonicalName ? { gbifCanonicalName: gbifMatch.canonicalName } : {}),
      databaseMatchSource: [
        providerLabel === 'gemini' ? 'Gemini Vision' : 'CamGo Vision',
        gbifMatch.gbifKey ? 'GBIF Taxonomy' : null,
        plantNetMatch?.scientificName ? 'Pl@ntNet' : null,
      ]
        .filter(Boolean)
        .join(' + '),
    };

    // Only caches valid, non-low-confidence plant identifications
    setCachedFloraScan(cacheKey, modelUsed, result);

    return res.status(200).json({
      ok: true,
      model: modelUsed,
      cache: 'MISS',
      result,
    });
  } catch (err: any) {
    console.error('[API /api/flora-scan ERROR]', err);
    const rawStatus = Number(err?.status);
    // Never forward upstream 404 (e.g. model endpoint 404) as an HTTP 404 route-missing error
    const status =
      rawStatus === 404
        ? 502
        : rawStatus >= 400 && rawStatus < 600
        ? rawStatus
        : 500;
    const code =
      typeof err?.code === 'string' && err.code
        ? err.code
        : status === 504 || status === 408
        ? 'UPSTREAM_TIMEOUT'
        : status === 429
        ? 'RATE_LIMITED'
        : status >= 400 && status < 500
        ? 'INVALID_REQUEST'
        : 'INTERNAL_ERROR';
    const retryAfterSeconds =
      typeof err?.retryAfterSeconds === 'number' && err.retryAfterSeconds > 0
        ? err.retryAfterSeconds
        : status === 504 || status === 408
        ? 15
        : undefined;
    if (retryAfterSeconds) {
      res.setHeader('Retry-After', String(retryAfterSeconds));
    }
    return res.status(status).json({
      ok: false,
      error: safePublicError(err?.message || 'Failed to analyze flora photo.'),
      code,
      ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
    });
  }
}
