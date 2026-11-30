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

const GEMINI_PRIMARY_MODEL = 'gemini-4-hydrogen';
const GEMINI_LITE_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const GROQ_TEXT_FALLBACK_MODEL = 'openai/gpt-oss-20b';
const GROQ_VISION_FALLBACK_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';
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

export function isRateLimitError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    status === 429 ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('quota')
  );
}

export function isRetryableOrFallbackError(err: any): boolean {
  if (isRateLimitError(err)) return true;
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || '').toLowerCase();
  if (status === 401 || status === 403 || msg.includes('api_key_invalid') || msg.includes('permission_denied')) {
    return false;
  }
  return (
    status === 404 ||
    status === 408 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('not_found') ||
    msg.includes('not found') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('overloaded')
  );
}

function resolveThinkingLevel(model: string, req: CamGoAiRequest): ThinkingLevel | undefined {
  if (model === GEMINI_LITE_FALLBACK_MODEL) {
    // gemini-3.1-flash-lite defaults to MINIMAL latency and rejects nothing for MINIMAL/LOW
    return req.thinkingLevel === 'high' ? ThinkingLevel.MEDIUM : ThinkingLevel.MINIMAL;
  }
  if (req.thinkingLevel === 'high') return ThinkingLevel.HIGH;
  if (req.thinkingLevel === 'medium') return ThinkingLevel.MEDIUM;
  if (req.thinkingLevel === 'low' || typeof req.thinkingBudget === 'number') {
    return ThinkingLevel.LOW;
  }
  return undefined;
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw Object.assign(
      new Error('Server configuration error: GEMINI_API_KEY is not set in environment variables.'),
      { status: 500 }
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
          reject(Object.assign(new Error(`AI request timed out after ${timeoutMs}ms`), { status: 504 }));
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

  const rawText = (response.text || '').trim();
  return {
    text: req.jsonMode ? stripMarkdownCodeFences(rawText) : rawText,
    groundingMetadata: (response.candidates?.[0] as any)?.groundingMetadata,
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

  const rawText = (response.text || '').trim();
  return {
    text: req.jsonMode ? stripMarkdownCodeFences(rawText) : rawText,
    groundingMetadata: (response.candidates?.[0] as any)?.groundingMetadata,
  };
}

async function runGroqFallback(
  req: CamGoAiRequest,
  vision?: { base64Data: string; mimeType: string }
): Promise<{ text: string; model: string }> {
  const groqApiKey = process.env.GROQ_API_KEY?.trim();
  if (!groqApiKey) {
    throw Object.assign(
      new Error('Primary AI capacity temporarily busy and GROQ_API_KEY is not configured for fallback.'),
      { status: 503 }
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

  const model = vision ? GROQ_VISION_FALLBACK_MODEL : GROQ_TEXT_FALLBACK_MODEL;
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
      ...(resp.status === 429 ? { code: 'RATE_LIMITED' } : {}),
    });
  }

  const rawContent = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!rawContent) {
    throw Object.assign(new Error('Groq fallback returned an empty response.'), { status: 502 });
  }

  return {
    text: req.jsonMode ? stripMarkdownCodeFences(rawContent) : rawContent,
    model,
  };
}

/**
 * Centralized CamGo AI Router:
 * - Multimodal vision requests: gemini-4-hydrogen -> gemini-3.1-flash-lite -> Groq Vision (if GROQ_API_KEY configured)
 * - Text-only requests: gemini-4-hydrogen -> gemini-3.1-flash-lite -> Groq openai/gpt-oss-20b (if GROQ_API_KEY configured)
 */
export async function runCamGoAI(req: CamGoAiRequest): Promise<CamGoAiResponse> {
  const hasImage = Boolean(req.imageBase64 && req.imageBase64.trim());
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasGroqKey = Boolean(process.env.GROQ_API_KEY?.trim());

  if (hasImage) {
    const { base64Data, detectedMimeType } = stripBase64DataUrlPrefix(req.imageBase64 || '');
    const mimeType =
      detectedMimeType ||
      (req.mimeType && /^image\/(jpeg|jpg|png|webp|gif)$/i.test(req.mimeType)
        ? req.mimeType.toLowerCase() === 'image/jpg'
          ? 'image/jpeg'
          : req.mimeType.toLowerCase()
        : 'image/jpeg');

    if (hasGeminiKey) {
      const ai = createGeminiClient();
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
          throw primaryErr;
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
          if (hasGroqKey && isRetryableOrFallbackError(liteErr)) {
            const groqVision = await runGroqFallback(req, { base64Data, mimeType });
            return {
              text: groqVision.text,
              provider: 'groq',
              model: groqVision.model,
              fellBackFrom429: primaryWas429 || isRateLimitError(liteErr),
            };
          }
          throw liteErr;
        }
      }
    }

    if (hasGroqKey) {
      const groqVision = await runGroqFallback(req, { base64Data, mimeType });
      return {
        text: groqVision.text,
        provider: 'groq',
        model: groqVision.model,
        fellBackFrom429: false,
      };
    }

    createGeminiClient();
  }

  // Text-only request path: gemini-4-hydrogen -> gemini-3.1-flash-lite -> Groq openai/gpt-oss-20b
  if (hasGeminiKey) {
    const ai = createGeminiClient();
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
        throw primaryErr;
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
        if (hasGroqKey && isRetryableOrFallbackError(liteErr)) {
          const groqText = await runGroqFallback(req);
          return {
            text: groqText.text,
            provider: 'groq',
            model: groqText.model,
            fellBackFrom429: primaryWas429 || isRateLimitError(liteErr),
          };
        }
        throw liteErr;
      }
    }
  }

  if (hasGroqKey) {
    const groqText = await runGroqFallback(req);
    return {
      text: groqText.text,
      provider: 'groq',
      model: groqText.model,
      fellBackFrom429: false,
    };
  }

  createGeminiClient();
  throw Object.assign(new Error('No AI provider key configured.'), { status: 500 });
}

export default function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(405).json({
    error: `Method ${req.method || 'UNKNOWN'} not allowed. aiRouter is an internal server module; use /api/translate, /api/chat, or /api/hazards.`,
  });
}
