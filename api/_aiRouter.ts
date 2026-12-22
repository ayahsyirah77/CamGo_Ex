import type { VercelRequest, VercelResponse } from '@vercel/node';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export type CamGoAiProvider = 'gemini' | 'groq';

export interface CamGoAiRequest {
  prompt: string;
  systemInstruction?: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  imageBase64?: string;
  mimeType?: string;
  jsonMode?: boolean;
  responseSchema?: Record<string, any>;
  tools?: Array<Record<string, unknown>>;
  thinkingBudget?: number;
  thinkingLevel?: 'low' | 'medium' | 'high';
  useInteractions?: boolean;
  timeoutMs?: number;
}

export interface CamGoAiResponse {
  text: string;
  provider: CamGoAiProvider;
  model: string;
  fellBackFrom429: boolean;
  groundingMetadata?: any;
}

const GEMINI_PRIMARY_MODEL = 'gemini-3.8-flash';
const GEMINI_LITE_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const GROQ_TEXT_FALLBACK_MODEL = 'llama-3.3-70b-versatile';
const GROQ_VISION_FALLBACK_MODEL = 'qwen/qwen3.8-27b';
const GROQ_VISION_SECONDARY_MODEL = 'qwen/qwen3-vl-32b-instruct';
const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';

export function stripMarkdownCodeFences(raw: string): string {
  const trimmed = (raw || '').trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  return trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

export function stripBase64DataUrlPrefix(rawBase64: string): {
  base64Data: string;
  detectedMimeType?: string;
} {
  const trimmed = (rawBase64 || '').trim();
  const match = trimmed.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,([\s\S]+)$/i);
  if (match) {
    return {
      detectedMimeType: match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase(),
      base64Data: match[2].trim(),
    };
  }
  return {
    base64Data: trimmed.replace(/^data:[^;]+;base64,/i, '').trim(),
  };
}

/**
 * Extract only valid HTTP status codes (400..599) from an error object.
 * Deliberately ignores non-HTTP `err.code` values (e.g. Node string error codes or gRPC codes).
 */
export function extractHttpStatus(err: any): number {
  const candidates = [err?.status, err?.statusCode, err?.response?.status];
  for (const val of candidates) {
    if (typeof val === 'number' && Number.isInteger(val) && val >= 400 && val <= 599) {
      return val;
    }
    if (typeof val === 'string' && /^\d{3}$/.test(val.trim())) {
      const parsed = Number(val.trim());
      if (parsed >= 400 && parsed <= 599) {
        return parsed;
      }
    }
  }
  return 0;
}

export function isRateLimitError(err: any): boolean {
  const status = extractHttpStatus(err);
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    status === 429 ||
    err?.code === 'RATE_LIMITED' ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('quota')
  );
}

function isAuthError(err: any): { isAuth: boolean; status: 401 | 403 } {
  const status = extractHttpStatus(err);
  const msg = String(err?.message || err || '').toLowerCase();
  if (status === 401 || msg.includes('unauthorized') || msg.includes('invalid api key') || msg.includes('api_key_invalid')) {
    return { isAuth: true, status: 401 };
  }
  if (status === 403 || msg.includes('permission_denied') || msg.includes('forbidden')) {
    return { isAuth: true, status: 403 };
  }
  return { isAuth: false, status: 401 };
}

export function isRetryableOrFallbackError(err: any): boolean {
  if (isAuthError(err).isAuth) {
    return false;
  }
  if (isRateLimitError(err)) {
    return true;
  }
  const status = extractHttpStatus(err);
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    status === 404 ||
    status === 408 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    err?.name === 'AbortError' ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('not_found') ||
    msg.includes('not found') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('overloaded') ||
    msg.includes('empty response') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout')
  );
}

function normalizeAiError(err: any): Error & { status: number; code: string } {
  const auth = isAuthError(err);
  if (auth.isAuth) {
    return Object.assign(
      new Error(err?.message || 'AI provider authentication failed. Please verify API key configuration.'),
      { status: auth.status, code: auth.status === 403 ? 'PERMISSION_DENIED' : 'AUTH_ERROR' }
    );
  }
  if (isRateLimitError(err)) {
    return Object.assign(
      new Error(err?.message || 'AI translation/request rate limit reached (429).'),
      { status: 429, code: 'RATE_LIMITED' }
    );
  }
  const status = extractHttpStatus(err);
  const msg = String(err?.message || 'Upstream AI service unavailable.');
  const existingCode = typeof err?.code === 'string' && err.code.trim() ? err.code.trim() : '';

  if (status === 504 || err?.name === 'AbortError' || /timed out|timeout/i.test(msg)) {
    return Object.assign(new Error(msg), { status: 504, code: existingCode || 'TIMEOUT' });
  }
  if (status === 502 || /empty response|unreadable/i.test(msg)) {
    return Object.assign(new Error(msg), { status: 502, code: existingCode || 'UPSTREAM_ERROR' });
  }
  if (status === 503 || status === 0 || status >= 500) {
    return Object.assign(new Error(msg), { status: 503, code: existingCode || 'AI_UNAVAILABLE' });
  }
  return Object.assign(new Error(msg), { status, code: existingCode || 'AI_REQUEST_ERROR' });
}

function resolveThinkingLevel(model: string, req: CamGoAiRequest): ThinkingLevel | undefined {
  // Never pass ThinkingLevel.MINIMAL to gemini-3.1-flash-lite or gemini-4-*
  if (model === GEMINI_LITE_FALLBACK_MODEL) {
    if (req.thinkingLevel === 'high') return ThinkingLevel.MEDIUM;
    if (req.thinkingLevel === 'medium' || req.thinkingLevel === 'low') return ThinkingLevel.LOW;
    return undefined;
  }
  if (req.thinkingLevel === 'high') return ThinkingLevel.HIGH;
  if (req.thinkingLevel === 'medium') return ThinkingLevel.MEDIUM;
  if (req.thinkingLevel === 'low' || typeof req.thinkingBudget === 'number') {
    return ThinkingLevel.LOW;
  }
  return undefined;
}

function getEnvKey(name: 'GEMINI_API_KEY' | 'GROQ_API_KEY'): string {
  try {
    if (typeof process === 'undefined' || !process?.env) return '';
    const val = process.env[name] || process.env[`VITE_${name}`];
    return typeof val === 'string' ? val.trim() : '';
  } catch {
    return '';
  }
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  if (!apiKey) {
    throw Object.assign(
      new Error('AI service unavailable: GEMINI_API_KEY is not configured in environment variables.'),
      { status: 503, code: 'MISSING_GEMINI_KEY' }
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractGeminiResponseText(response: any): string {
  try {
    if (typeof response?.text === 'string' && response.text.trim()) {
      return response.text.trim();
    }
  } catch {
    // response.text getter can throw when candidates are safety-blocked or empty
  }
  const parts = response?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    const combined = parts
      .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
      .join('')
      .trim();
    if (combined) return combined;
  }
  return '';
}

async function withOptionalTimeout<T>(
  promiseFactory: (abortSignal?: AbortSignal) => Promise<T>,
  timeoutMs?: number
): Promise<T> {
  if (!timeoutMs || timeoutMs <= 0) {
    return promiseFactory(undefined);
  }
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promiseFactory(controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(
            Object.assign(new Error(`AI request timed out after ${timeoutMs}ms`), {
              status: 504,
              code: 'TIMEOUT',
            })
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function runGeminiMultimodal(
  ai: GoogleGenAI,
  model: string,
  req: CamGoAiRequest,
  base64Data: string,
  mimeType: string
): Promise<{ text: string; groundingMetadata?: any }> {
  const resolvedLevel = resolveThinkingLevel(model, req);

  const response = await withOptionalTimeout(
    (abortSignal) =>
      ai.models.generateContent({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text: req.prompt,
            },
          ],
        },
        config: {
          ...(abortSignal ? { abortSignal } : {}),
          ...(req.systemInstruction ? { systemInstruction: req.systemInstruction } : {}),
          ...(req.jsonMode ? { responseMimeType: 'application/json' } : {}),
          ...(req.responseSchema ? { responseSchema: req.responseSchema } : {}),
          ...(req.tools && req.tools.length > 0 ? { tools: req.tools } : {}),
          ...(resolvedLevel ? { thinkingConfig: { thinkingLevel: resolvedLevel } } : {}),
        },
      }),
    req.timeoutMs
  );

  const rawText = extractGeminiResponseText(response);
  if (!rawText) {
    throw Object.assign(new Error(`Gemini model ${model} returned an empty response.`), {
      status: 502,
      code: 'EMPTY_RESPONSE',
    });
  }

  return {
    text: req.jsonMode ? stripMarkdownCodeFences(rawText) : rawText,
    groundingMetadata: (response?.candidates?.[0] as any)?.groundingMetadata,
  };
}

async function runGeminiText(
  ai: GoogleGenAI,
  model: string,
  req: CamGoAiRequest
): Promise<{ text: string; groundingMetadata?: any }> {
  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  if (Array.isArray(req.history) && req.history.length > 0) {
    for (const item of req.history) {
      if (item?.text && (item.role === 'user' || item.role === 'model')) {
        contents.push({
          role: item.role,
          parts: [{ text: String(item.text) }],
        });
      }
    }
  }
  contents.push({
    role: 'user',
    parts: [{ text: req.prompt }],
  });

  const resolvedLevel = resolveThinkingLevel(model, req);

  const response = await withOptionalTimeout(
    (abortSignal) =>
      ai.models.generateContent({
        model,
        contents,
        config: {
          ...(abortSignal ? { abortSignal } : {}),
          ...(req.systemInstruction ? { systemInstruction: req.systemInstruction } : {}),
          ...(req.jsonMode ? { responseMimeType: 'application/json' } : {}),
          ...(req.responseSchema ? { responseSchema: req.responseSchema } : {}),
          ...(req.tools && req.tools.length > 0 ? { tools: req.tools } : {}),
          ...(resolvedLevel ? { thinkingConfig: { thinkingLevel: resolvedLevel } } : {}),
        },
      }),
    req.timeoutMs
  );

  const rawText = extractGeminiResponseText(response);
  if (!rawText) {
    throw Object.assign(new Error(`Gemini model ${model} returned an empty response.`), {
      status: 502,
      code: 'EMPTY_RESPONSE',
    });
  }

  return {
    text: req.jsonMode ? stripMarkdownCodeFences(rawText) : rawText,
    groundingMetadata: (response?.candidates?.[0] as any)?.groundingMetadata,
  };
}

async function executeGroqRequest(
  model: string,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: any }>,
  req: CamGoAiRequest,
  groqApiKey: string
): Promise<{ text: string; model: string }> {
  const payload: Record<string, any> = {
    model,
    messages,
    temperature: 0.2,
  };

  if (req.jsonMode) {
    payload.response_format = { type: 'json_object' };
  }

  const resp = await withOptionalTimeout(
    (abortSignal) =>
      fetch(GROQ_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${groqApiKey}`,
        },
        body: JSON.stringify(payload),
        signal: abortSignal,
      }),
    req.timeoutMs || 12000
  );

  const data: any = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const errMsg = data?.error?.message || `Groq fallback HTTP ${resp.status}`;
    throw Object.assign(new Error(errMsg), {
      status: resp.status,
      code: resp.status === 429 ? 'RATE_LIMITED' : 'GROQ_ERROR',
    });
  }

  const rawContent = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!rawContent) {
    throw Object.assign(new Error('Groq fallback returned an empty response.'), {
      status: 502,
      code: 'EMPTY_RESPONSE',
    });
  }

  return {
    text: req.jsonMode ? stripMarkdownCodeFences(rawContent) : rawContent,
    model,
  };
}

async function runGroqFallback(
  req: CamGoAiRequest,
  groqApiKey: string,
  vision?: { base64Data: string; mimeType: string }
): Promise<{ text: string; model: string }> {
  if (!groqApiKey) {
    throw Object.assign(
      new Error('Primary AI capacity temporarily busy and GROQ_API_KEY is not configured for fallback.'),
      { status: 503, code: 'MISSING_GROQ_KEY' }
    );
  }

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: any }> = [];
  if (req.systemInstruction) {
    messages.push({
      role: 'system',
      content: req.jsonMode
        ? `${req.systemInstruction}\n\nRespond strictly with valid JSON only (no markdown code fences).`
        : req.systemInstruction,
    });
  } else if (req.jsonMode) {
    messages.push({
      role: 'system',
      content: 'Respond strictly with a valid JSON object or array only.',
    });
  }

  if (!vision && Array.isArray(req.history) && req.history.length > 0) {
    for (const item of req.history) {
      if (item?.text) {
        messages.push({
          role: item.role === 'model' ? 'assistant' : 'user',
          content: String(item.text),
        });
      }
    }
  }

  if (vision) {
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: req.prompt },
        {
          type: 'image_url',
          image_url: {
            url: `data:${vision.mimeType};base64,${vision.base64Data}`,
          },
        },
      ],
    });
  } else {
    messages.push({
      role: 'user',
      content: req.prompt,
    });
  }

  if (!vision) {
    return executeGroqRequest(GROQ_TEXT_FALLBACK_MODEL, messages, req, groqApiKey);
  }

  try {
    return await executeGroqRequest(GROQ_VISION_FALLBACK_MODEL, messages, req, groqApiKey);
  } catch (err: any) {
    const status = extractHttpStatus(err);
    if (status === 404 || status === 400) {
      return executeGroqRequest(GROQ_VISION_SECONDARY_MODEL, messages, req, groqApiKey);
    }
    throw err;
  }
}

export async function runCamGoAI(req: CamGoAiRequest): Promise<CamGoAiResponse> {
  if (!req || typeof req.prompt !== 'string' || !req.prompt.trim()) {
    throw Object.assign(new Error('AI request requires a non-empty prompt.'), {
      status: 400,
      code: 'INVALID_PROMPT',
    });
  }

  const geminiKey = getEnvKey('GEMINI_API_KEY');
  const groqKey = getEnvKey('GROQ_API_KEY');
  const hasImage = Boolean(req.imageBase64 && req.imageBase64.trim());

  if (!geminiKey && !groqKey) {
    throw Object.assign(
      new Error('AI service unavailable: set GEMINI_API_KEY or GROQ_API_KEY in environment variables.'),
      { status: 503, code: 'NO_AI_PROVIDER' }
    );
  }

  if (hasImage) {
    const { base64Data, detectedMimeType } = stripBase64DataUrlPrefix(req.imageBase64 || '');
    if (!base64Data) {
      throw Object.assign(new Error('Image payload is empty or invalid base64.'), {
        status: 400,
        code: 'INVALID_IMAGE',
      });
    }

    const mimeType =
      detectedMimeType ||
      (req.mimeType && /^image\/(jpeg|jpg|png|webp|gif)$/i.test(req.mimeType)
        ? req.mimeType.toLowerCase() === 'image/jpg'
          ? 'image/jpeg'
          : req.mimeType.toLowerCase()
        : 'image/jpeg');

    if (geminiKey) {
      const ai = createGeminiClient(geminiKey);
      try {
        const primary = await runGeminiMultimodal(
          ai,
          GEMINI_PRIMARY_MODEL,
          req,
          base64Data,
          mimeType
        );
        return {
          text: primary.text,
          provider: 'gemini',
          model: GEMINI_PRIMARY_MODEL,
          fellBackFrom429: false,
          groundingMetadata: primary.groundingMetadata,
        };
      } catch (primaryErr: any) {
        if (!isRetryableOrFallbackError(primaryErr)) {
          throw normalizeAiError(primaryErr);
        }

        const primaryWas429 = isRateLimitError(primaryErr);
        try {
          const lite = await runGeminiMultimodal(
            ai,
            GEMINI_LITE_FALLBACK_MODEL,
            { ...req, useInteractions: false },
            base64Data,
            mimeType
          );
          return {
            text: lite.text,
            provider: 'gemini',
            model: GEMINI_LITE_FALLBACK_MODEL,
            fellBackFrom429: primaryWas429,
            groundingMetadata: lite.groundingMetadata,
          };
        } catch (liteErr: any) {
          const hadRateLimit = primaryWas429 || isRateLimitError(liteErr);
          if (groqKey && isRetryableOrFallbackError(liteErr)) {
            try {
              const groqVision = await runGroqFallback(req, groqKey, { base64Data, mimeType });
              return {
                text: groqVision.text,
                provider: 'groq',
                model: groqVision.model,
                fellBackFrom429: hadRateLimit,
              };
            } catch (groqErr: any) {
              console.error('[AI ROUTER DEBUG]', { primary: primaryErr?.message || primaryErr, lite: liteErr?.message || liteErr, groq: groqErr?.message || groqErr });
            const groqStatus = extractHttpStatus(groqErr);
              if (hadRateLimit && (groqStatus === 404 || groqStatus === 400 || isRateLimitError(groqErr))) {
                throw normalizeAiError(
                  Object.assign(
                    new Error('Translation quota is temporarily busy (429) and fallback provider was unavailable.'),
                    { status: 429, code: 'RATE_LIMITED' }
                  )
                );
              }
              throw normalizeAiError(groqErr);
            }
          }
          throw normalizeAiError(liteErr);
        }
      }
    }

    try {
      const groqVision = await runGroqFallback(req, groqKey, { base64Data, mimeType });
      return {
        text: groqVision.text,
        provider: 'groq',
        model: groqVision.model,
        fellBackFrom429: false,
      };
    } catch (groqErr: any) {
      throw normalizeAiError(groqErr);
    }
  }

  if (geminiKey) {
    const ai = createGeminiClient(geminiKey);
    try {
      const primary = await runGeminiText(ai, GEMINI_PRIMARY_MODEL, req);
      return {
        text: primary.text,
        provider: 'gemini',
        model: GEMINI_PRIMARY_MODEL,
        fellBackFrom429: false,
        groundingMetadata: primary.groundingMetadata,
      };
    } catch (primaryErr: any) {
      if (!isRetryableOrFallbackError(primaryErr)) {
        throw normalizeAiError(primaryErr);
      }

      const primaryWas429 = isRateLimitError(primaryErr);
      try {
        const lite = await runGeminiText(ai, GEMINI_LITE_FALLBACK_MODEL, req);
        return {
          text: lite.text,
          provider: 'gemini',
          model: GEMINI_LITE_FALLBACK_MODEL,
          fellBackFrom429: primaryWas429,
          groundingMetadata: lite.groundingMetadata,
        };
      } catch (liteErr: any) {
        const hadRateLimit = primaryWas429 || isRateLimitError(liteErr);
        if (groqKey && isRetryableOrFallbackError(liteErr)) {
          try {
            const groqText = await runGroqFallback(req, groqKey);
            return {
              text: groqText.text,
              provider: 'groq',
              model: groqText.model,
              fellBackFrom429: hadRateLimit,
            };
          } catch (groqErr: any) {
            console.error('[AI ROUTER DEBUG]', { primary: primaryErr?.message || primaryErr, lite: liteErr?.message || liteErr, groq: groqErr?.message || groqErr });
            const groqStatus = extractHttpStatus(groqErr);
            if (hadRateLimit && (groqStatus === 404 || groqStatus === 400 || isRateLimitError(groqErr))) {
              throw normalizeAiError(
                Object.assign(
                  new Error('Primary AI quota rate limit reached (429) and fallback provider was unavailable.'),
                  { status: 429, code: 'RATE_LIMITED' }
                )
              );
            }
            throw normalizeAiError(groqErr);
          }
        }
        throw normalizeAiError(liteErr);
      }
    }
  }

  try {
    const groqText = await runGroqFallback(req, groqKey);
    return {
      text: groqText.text,
      provider: 'groq',
      model: groqText.model,
      fellBackFrom429: false,
    };
  } catch (groqErr: any) {
    throw normalizeAiError(groqErr);
  }
}

export default function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(405).json({
    error: `Method ${req.method || 'UNKNOWN'} not allowed. aiRouter is an internal server module; use /api/translate, /api/chat, or /api/hazards.`,
  });
}