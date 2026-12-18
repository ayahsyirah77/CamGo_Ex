import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Type } from '@google/genai';
import {
  runCamGoAI,
  stripBase64DataUrlPrefix,
  stripMarkdownCodeFences,
  isRateLimitError,
  extractHttpStatus,
} from './_aiRouter.js';
import { applyApiSecurityHeaders, checkRateLimit, getClientIp, safePublicError } from './_security.js';

const EXPENSE_CATEGORIES = [
  'Fuel & Toll',
  'Accommodation',
  'Food & Steamboat',
  'Farm & Attraction Tickets',
  'Taxi & Transport',
  'Produce & Souvenirs',
] as const;

type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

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

function normalizeExpenseCategory(rawCat: unknown, merchantHint = ''): ExpenseCategory {
  const catText = String(rawCat || '').trim().toLowerCase();
  const exact = EXPENSE_CATEGORIES.find((c) => c.toLowerCase() === catText);
  if (exact) return exact;

  const combined = `${catText} ${merchantHint.toLowerCase()}`;
  if (/petronas|shell|petron|caltex|bhp|tng|toll|plaza tol|plus|fuel|petrol|diesel|ron95|ron97/.test(combined)) {
    return 'Fuel & Toll';
  }
  if (/hotel|resort|homestay|chalet|inn|apartment|copthorne|zenith|strawberry park|heritage|lakehouse|stay/.test(combined)) {
    return 'Accommodation';
  }
  if (/ticket|entry|entrance|flora|mossy|sheep|lavender|butterfly|cactus|time tunnel|ticket|park|sanctuary/.test(combined)) {
    return 'Farm & Attraction Tickets';
  }
  if (/taxi|grab|bus|van|shuttle|scooter|motorbike|rental|transport|freesia/.test(combined)) {
    return 'Taxi & Transport';
  }
  if (/strawberry|tea|boh|bharat|honey|bee|souvenir|market|kea farm|pasar|keychain|jam|vegetable|corn|jagung/.test(combined)) {
    return 'Produce & Souvenirs';
  }
  return 'Food & Steamboat';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  applyApiSecurityHeaders(req, res, 'POST,OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const rl = checkRateLimit(`parse-receipt:${getClientIp(req)}`, 20, 60_000);
  if (!rl.allowed) {
    return res.status(429).json({
      ok: false,
      error: 'Too many receipt scan requests. Please wait briefly.',
      code: 'RATE_LIMITED',
    });
  }

  try {
    const body = parseJsonBody(req);
    const rawCandidate =
      (typeof body.imageBase64 === 'string' && body.imageBase64) ||
      (typeof body.base64Data === 'string' && body.base64Data) ||
      (typeof body.image === 'string' && body.image) ||
      '';
    const rawMimeType = String(body.mimeType || 'image/jpeg').trim();

    const { base64Data, detectedMimeType } = stripBase64DataUrlPrefix(rawCandidate.trim());
    if (!base64Data) {
      return res.status(400).json({ ok: false, error: 'Receipt or price-tag image data is required.' });
    }

    if (base64Data.length > 5 * 1024 * 1024) {
      return res.status(413).json({
        ok: false,
        error: 'Compressed image exceeds 5MB limit. Please capture a smaller photo.',
      });
    }

    const mimeType =
      detectedMimeType ||
      (/^image\/(jpeg|jpg|png|webp|gif)$/i.test(rawMimeType)
        ? rawMimeType === 'image/jpg'
          ? 'image/jpeg'
          : rawMimeType.toLowerCase()
        : 'image/jpeg');

    const systemInstruction = `You are CamGo's Malaysian Ringgit (RM) Receipt & Price-Tag OCR extractor for Cameron Highlands visitors.
Extract the merchant name, total payable amount in MYR (RM), and map it accurately to exactly one of these 6 categories:
- Fuel & Toll
- Accommodation
- Food & Steamboat
- Farm & Attraction Tickets
- Taxi & Transport
- Produce & Souvenirs
Never invent totals that are not visible. Return clean structured JSON.`;

    const prompt = `Read this Cameron Highlands receipt, stall bill, petrol/toll slip, ticket stub, or farm price-tag photo carefully.
1. Extract "merchant" (shop/stall/attraction/petrol station name; use concise clean title).
2. Extract "amountRm" (the final TOTAL numeric RM amount paid or shown on the price tag, as a positive number e.g. 48.50).
3. Classify into "category" using strictly one of:
   - "Fuel & Toll"
   - "Accommodation"
   - "Food & Steamboat"
   - "Farm & Attraction Tickets"
   - "Taxi & Transport"
   - "Produce & Souvenirs"
4. Provide a concise "itemSummary" (e.g. "2x Steamboat Set + Teh Tarik" or "2kg Fresh Strawberries") and numeric "confidence" between 0 and 1.`;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        merchant: {
          type: Type.STRING,
          description: 'Merchant, farm, stall, hotel, or station name.',
        },
        amountRm: {
          type: Type.NUMBER,
          description: 'Total amount in Malaysian Ringgit (RM).',
        },
        category: {
          type: Type.STRING,
          enum: [...EXPENSE_CATEGORIES],
          description: 'Exact expense category among the 6 allowed categories.',
        },
        itemSummary: {
          type: Type.STRING,
          description: 'Short description of purchased items or ticket.',
        },
        confidence: {
          type: Type.NUMBER,
          description: 'OCR extraction confidence between 0 and 1.',
        },
      },
      required: ['merchant', 'amountRm', 'category'],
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
      timeoutMs: 14000,
    });

    const parsed = extractJsonObject(aiResult.text || '');
    if (!parsed) {
      return res.status(502).json({
        ok: false,
        error: 'Could not read structured receipt fields from image.',
        code: 'INVALID_FORMAT',
      });
    }

    const merchant = String(parsed.merchant || 'Highland Merchant').trim().slice(0, 80) || 'Highland Merchant';
    const rawAmount = Number(parsed.amountRm);
    const amountRm = Number.isFinite(rawAmount) && rawAmount > 0 ? Number(rawAmount.toFixed(2)) : 0;
    const category = normalizeExpenseCategory(parsed.category, `${merchant} ${parsed.itemSummary || ''}`);
    const itemSummary = String(parsed.itemSummary || '').trim().slice(0, 120);
    const confidenceRaw = Number(parsed.confidence);
    const confidence = Number.isFinite(confidenceRaw)
      ? Math.max(0.1, Math.min(1, Number(confidenceRaw.toFixed(2))))
      : amountRm > 0
      ? 0.85
      : 0.45;

    return res.status(200).json({
      ok: true,
      merchant,
      amountRm,
      category,
      itemSummary,
      confidence,
      provider: aiResult.provider,
      model: aiResult.model,
    });
  } catch (err: any) {
    console.error('[API /api/parse-receipt ERROR]', err);
    if (isRateLimitError(err)) {
      return res.status(429).json({
        ok: false,
        error: 'Receipt OCR service is temporarily busy. Saved locally and will retry automatically.',
        code: 'RATE_LIMITED',
      });
    }
    const status = extractHttpStatus(err) || 502;
    return res.status(status).json({
      ok: false,
      error: safePublicError('Failed to parse receipt image.'),
      code: 'RECEIPT_OCR_ERROR',
    });
  }
}
