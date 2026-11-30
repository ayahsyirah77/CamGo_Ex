import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Type } from '@google/genai';
import { runCamGoAI, isRateLimitError } from '../aiRouter';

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
    const userInput = typeof body.userInput === 'string' ? body.userInput.trim() : '';

    if (!userInput) {
      return res.status(400).json({ error: 'userInput is required.' });
    }

    const aiResult = await runCamGoAI({
      prompt: `Extract Cameron Highlands geospatial intent from the following user query and return JSON with keys category, attributes (string[]), spatial_anchor, relation ("near" | "between" | "inside" | "unknown"): "${userInput.slice(0, 1000)}"`,
      systemInstruction:
        'You are a geospatial AI for Cameron Highlands. Extract location category, attributes, spatial_anchor township/landmark, and spatial relation.',
      jsonMode: true,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          category: { type: Type.STRING },
          attributes: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          spatial_anchor: { type: Type.STRING },
          relation: { type: Type.STRING },
        },
        required: ['category', 'attributes', 'spatial_anchor', 'relation'],
      },
    });

    const parsed = JSON.parse(aiResult.text || '{}');
    return res.status(200).json({
      ...parsed,
      provider: aiResult.provider,
      model: aiResult.model,
      fellBackFrom429: aiResult.fellBackFrom429,
    });
  } catch (err: any) {
    console.error('[VERCEL /api/ai/extract-spatial-intent ERROR]', err);
    if (isRateLimitError(err)) {
      return res.status(429).json({
        error: err?.message || 'AI spatial intent rate limit reached.',
        code: 'RATE_LIMITED',
      });
    }
    const status =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    return res.status(status).json({
      error: err?.message || 'Unexpected error during spatial intent extraction.',
    });
  }
}
