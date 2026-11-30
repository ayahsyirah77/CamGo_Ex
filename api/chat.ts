import type { VercelRequest, VercelResponse } from '@vercel/node';
import { runCamGoAI, isRateLimitError } from './aiRouter.js';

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
    const {
      message,
      language = 'en',
      history = [],
      enableWebSearch = true,
      activeTool = 'all',
    } = body;

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Message is required.' });
    }

    const systemPrompt = `You are CamGo Highlands AI, an expert local travel guide, directory assistant, and mountain advisor for Cameron Highlands, Malaysia.
You operate with two coordinated systems:
1. INTERNAL DIRECTORY KNOWLEDGE:
   - Masjids & Suraus (JAKIM Zone PHG06): Masjid Abu Bakar (Tanah Rata), Masjid Tengku Ahmad (Brinchang), Masjid Kayu Al-Hidayah (Tanah Rata), Surau Al-Falah (Kea Farm), Surau Al-Hikmah (Golden Hills), Masjid Ringlet, Masjid Kampung Raja.
   - Attractions & Passes: Cameron Flora Park (RM50 Adult / RM25 Child), The Sheep Sanctuary (RM15 / RM10), Mossy Forest 4x4 + Permit (RM75/pax), Cameron Lavender Garden (RM20 / RM10), MARDI Agro Park (RM10 / RM5), BOH Sungei Palas & Big Red Strawberry Farm (Free entry).
   - Emergency Services: Dial 999, Hospital Sultanah Hajah Kalsom (+60 5-491 1866), IPD Cameron Highlands (+60 5-491 1222), Bomba CH (+60 5-491 1444), JKR CH (+60 5-491 1040).
   - Roads: FT185 Simpang Pulai (wider, smoother), FT59 Tapah (narrow, winding), FT102 Sungai Koyan (from Kuantan/East Coast), FT185 Lojing - Gua Musang (from Kelantan). Peak jams around Kea Farm and Golden Hills Pasar Malam (4 PM - 9 PM).
2. LIVE WEB SEARCH (Google Search Grounding):
   - When web search is enabled, retrieve real-time forecasts, local news, landslides, and JKR/MDCH road closures for Cameron Highlands.
Respond helpfully, accurately, and concisely in ${language === 'bm' ? 'Bahasa Malaysia' : 'English'}. Preserve proper nouns and technical terms like KM, GPS, SOS, EV, FT59, FT185, FT102, CamGo, Tanah Rata, Brinchang, Ringlet, Kea Farm, Kampung Raja, Mossy Forest, BOH Tea.`;

    const formattedHistory: Array<{ role: 'user' | 'model'; text: string }> = [];
    if (Array.isArray(history)) {
      history.slice(-6).forEach((h: any) => {
        if (h?.text && (h.sender === 'user' || h.sender === 'ai')) {
          formattedHistory.push({
            role: h.sender === 'user' ? 'user' : 'model',
            text: String(h.text).slice(0, 2000),
          });
        }
      });
    }

    const toolsConfig: Array<Record<string, unknown>> = [];
    if (enableWebSearch && activeTool !== 'directory') {
      toolsConfig.push({ googleSearch: {} });
    }

    const aiResult = await runCamGoAI({
      prompt: message.trim().slice(0, 4000),
      systemInstruction: systemPrompt,
      history: formattedHistory,
      tools: toolsConfig,
    });

    const reply = aiResult.text.trim();
    if (!reply) {
      return res.status(502).json({
        error: 'AI returned an empty response. Please try rephrasing your question.',
      });
    }

    const groundingMeta = aiResult.groundingMetadata;
    const webQueries: string[] = Array.isArray(groundingMeta?.webSearchQueries)
      ? groundingMeta.webSearchQueries
      : [];
    const groundingSources: Array<{ title: string; url: string }> = (
      Array.isArray(groundingMeta?.groundingChunks) ? groundingMeta.groundingChunks : []
    )
      .map((chunk: any) => ({
        title: String(chunk?.web?.title || 'Web Result'),
        url: String(chunk?.web?.uri || ''),
      }))
      .filter((s: { title: string; url: string }) => Boolean(s.url));

    const webSearchUsed =
      aiResult.provider === 'gemini' &&
      toolsConfig.length > 0 &&
      (webQueries.length > 0 || groundingSources.length > 0 || Boolean(groundingMeta));

    const toolsUsed = ['firebase_directory'];
    if (webSearchUsed) {
      toolsUsed.push('search_the_web');
    }

    return res.status(200).json({
      reply,
      text: reply,
      provider: aiResult.provider,
      model: aiResult.model,
      fellBackFrom429: aiResult.fellBackFrom429,
      source: aiResult.model,
      projectId: 'camgo-prod',
      webSearchUsed,
      webQueries,
      groundingSources,
      toolsUsed,
    });
  } catch (err: any) {
    console.error('[VERCEL /api/chat ERROR]', err);
    if (isRateLimitError(err)) {
      return res.status(429).json({
        error: err?.message || 'AI chat rate limit reached. Please try again in a few seconds.',
        code: 'RATE_LIMITED',
      });
    }
    const status =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    return res.status(status).json({
      error: err?.message || 'Unexpected error while processing AI chat request.',
    });
  }
}
