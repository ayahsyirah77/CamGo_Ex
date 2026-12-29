import fs from 'fs';
import path from 'path';
import { Type } from '@google/genai';
import { runCamGoAI, stripBase64DataUrlPrefix } from '../api/_aiRouter';

export type HazardCategory =
  | 'landslide'
  | 'accident'
  | 'roadblock'
  | 'fallen_tree'
  | 'flood';

export type HazardSeverity = 'low' | 'moderate' | 'high' | 'critical';

export interface IngestHazardInput {
  text?: string;
  imageBase64?: string;
  mimeType?: string;
  source?: string;
  sourceChannel?: string;
  autoSyncFirestore?: boolean;
}

export interface CamgoHazardPayload {
  id: string;
  title: string;
  titleBm: string;
  description: string;
  descriptionBm: string;
  type: HazardCategory;
  severity: HazardSeverity;
  location: string;
  corridor: string;
  milestoneKm: number | null;
  lat: number;
  lng: number;
  source: string;
  sourceChannel?: string;
  rawText: string;
  status: 'active';
  stillThereVotes: number;
  clearedVotes: number;
  isProvisional: false;
  extractionMethod: 'gemini_multimodal' | 'deterministic_nlp_fallback';
  timestamp: string;
  updatedAt: string;
}

export interface IngestHazardResult {
  success: boolean;
  document: CamgoHazardPayload;
  firestoreSynced: boolean;
  firestoreDocPath: string;
  firestoreError?: string;
}

// Cameron Highlands geographical bounds
const CH_BOUNDS = {
  minLat: 4.20,
  maxLat: 4.65,
  minLng: 101.22,
  maxLng: 101.56,
  defaultLat: 4.4734,
  defaultLng: 101.3787,
};

// Ordered milestone waypoints along Federal Route 59 (Tapah -> Ringlet -> Tanah Rata -> Brinchang -> Kg Raja)
const FT59_MILESTONES: Array<{ km: number; lat: number; lng: number; label: string }> = [
  { km: 14, lat: 4.2280, lng: 101.2890, label: 'Kuala Woh / Batu 9 (FT59)' },
  { km: 22, lat: 4.2690, lng: 101.3070, label: 'Batu 14 Orang Asli Settlement (FT59)' },
  { km: 30, lat: 4.3040, lng: 101.3185, label: 'Batu 19 Approach (FT59)' },
  { km: 35, lat: 4.3260, lng: 101.3260, label: 'Lata Iskandar Waterfall (FT59)' },
  { km: 43, lat: 4.3652, lng: 101.3484, label: 'KM 43 Jalan Tapahâ€“Ringlet (FT59)' },
  { km: 48, lat: 4.3895, lng: 101.3665, label: 'Lembah Bertam Approach (FT59)' },
  { km: 55, lat: 4.4147, lng: 101.3820, label: 'Ringlet Town (FT59)' },
  { km: 60, lat: 4.4425, lng: 101.3792, label: 'Habu / Cameron Valley (FT59)' },
  { km: 66, lat: 4.4715, lng: 101.3805, label: 'Tanah Rata Town (FT59)' },
];

// Ordered milestone waypoints along Federal Route 185 (Simpang Pulai -> Pos Slim -> Blue Valley -> Kg Raja)
const FT185_MILESTONES: Array<{ km: number; lat: number; lng: number; label: string }> = [
  { km: 18, lat: 4.5852, lng: 101.2680, label: 'Pos Slim (FT185)' },
  { km: 28, lat: 4.5820, lng: 101.3120, label: 'Pos Terisu / Perakâ€“Pahang Border (FT185)' },
  { km: 38, lat: 4.5888, lng: 101.4215, label: 'Blue Valley (FT185)' },
  { km: 44, lat: 4.5683, lng: 101.4087, label: 'Kampung Raja (FT185)' },
];

// Ordered milestone waypoints along Federal Route 102 (Ringlet -> Pos Betau -> Sg Koyan)
const FT102_MILESTONES: Array<{ km: number; lat: number; lng: number; label: string }> = [
  { km: 8, lat: 4.4178, lng: 101.3985, label: 'Bertam Valley (FT102)' },
  { km: 22, lat: 4.3510, lng: 101.5280, label: 'Pos Betau / Sg Koyan Corridor (FT102)' },
];

const LANDMARK_GEO_INDEX: Array<{
  keywords: string[];
  lat: number;
  lng: number;
  corridor: string;
  normalizedLabel: string;
}> = [
  {
    keywords: ['kea farm', 'flora park', 'sheep sanctuary', 'raju hill', 'copthorne'],
    lat: 4.5028,
    lng: 101.4072,
    corridor: 'central_highlands',
    normalizedLabel: 'Kea Farm Agro Stretch, Brinchang',
  },
  {
    keywords: ['boh', 'sungei palas', 'sungai palas', 'ladang teh boh'],
    lat: 4.5162,
    lng: 101.4165,
    corridor: 'interior_farm',
    normalizedLabel: 'BOH Sungei Palas Estate Road',
  },
  {
    keywords: ['mossy forest', 'gunung brinchang', 'mount brinchang'],
    lat: 4.5198,
    lng: 101.3826,
    corridor: 'interior_farm',
    normalizedLabel: 'Gunung Brinchang / Mossy Forest Access',
  },
  {
    keywords: ['golden hills', 'pasar malam', 'barrington', 'sungai ruil', 'sg ruil'],
    lat: 4.4815,
    lng: 101.3755,
    corridor: 'central_highlands',
    normalizedLabel: 'Golden Hills / Sungai Ruil Corridor',
  },
  {
    keywords: ['brinchang', 'cactus point', 'big red', 'taman sedia', 'time tunnel'],
    lat: 4.4905,
    lng: 101.3892,
    corridor: 'central_highlands',
    normalizedLabel: 'Pekan Brinchang Main Corridor',
  },
  {
    keywords: ['tanah rata', 'hospital', 'mardi', 'parit falls', 'camellia'],
    lat: 4.4715,
    lng: 101.3805,
    corridor: 'central_highlands',
    normalizedLabel: 'Tanah Rata Town Center',
  },
  {
    keywords: ['bharat', 'cameron valley tea'],
    lat: 4.4465,
    lng: 101.3702,
    corridor: 'tapah_ft59',
    normalizedLabel: 'Cameron Valley / Bharat Tea Stretch',
  },
  {
    keywords: ['lata iskandar'],
    lat: 4.3260,
    lng: 101.3260,
    corridor: 'tapah_ft59',
    normalizedLabel: 'Lata Iskandar (FT59 Tapahâ€“Ringlet)',
  },
  {
    keywords: ['habu'],
    lat: 4.4425,
    lng: 101.3792,
    corridor: 'tapah_ft59',
    normalizedLabel: 'Habu Corridor (FT59)',
  },
  {
    keywords: ['ringlet'],
    lat: 4.4147,
    lng: 101.3820,
    corridor: 'tapah_ft59',
    normalizedLabel: 'Ringlet Town (FT59 / FT102)',
  },
  {
    keywords: ['bertam valley', 'lembah bertam'],
    lat: 4.4178,
    lng: 101.3985,
    corridor: 'sungai_koyan_ft102',
    normalizedLabel: 'Lembah Bertam / FT102 Corridor',
  },
  {
    keywords: ['pos betau', 'sungai koyan', 'sg koyan', 'ft102', 'ft 102'],
    lat: 4.3510,
    lng: 101.5280,
    corridor: 'sungai_koyan_ft102',
    normalizedLabel: 'Jalan Ringlet â€“ Sungai Koyan (FT102)',
  },
  {
    keywords: ['tringkap', 'lavender'],
    lat: 4.5126,
    lng: 101.4258,
    corridor: 'central_highlands',
    normalizedLabel: 'Tringkap Main Road',
  },
  {
    keywords: ['kuala terla'],
    lat: 4.5458,
    lng: 101.4172,
    corridor: 'simpang_pulai_ft185',
    normalizedLabel: 'Kuala Terla Stretch',
  },
  {
    keywords: ['kampung raja', 'kg raja'],
    lat: 4.5683,
    lng: 101.4087,
    corridor: 'simpang_pulai_ft185',
    normalizedLabel: 'Kampung Raja (FT185)',
  },
  {
    keywords: ['blue valley'],
    lat: 4.5888,
    lng: 101.4215,
    corridor: 'simpang_pulai_ft185',
    normalizedLabel: 'Blue Valley Interchange (FT185)',
  },
  {
    keywords: ['pos slim', 'simpang pulai', 'ft185', 'ft 185', 'lojing'],
    lat: 4.5820,
    lng: 101.3120,
    corridor: 'simpang_pulai_ft185',
    normalizedLabel: 'Jalan Simpang Pulai â€“ Cameron Highlands (FT185)',
  },
  {
    keywords: ['tapah', 'ft59', 'ft059', 'ft 59'],
    lat: 4.3652,
    lng: 101.3484,
    corridor: 'tapah_ft59',
    normalizedLabel: 'Jalan Tapah â€“ Ringlet (FT59)',
  },
];

function clampCoordinate(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Number(Math.min(max, Math.max(min, val)).toFixed(6));
}

function interpolateMilestones(
  milestones: Array<{ km: number; lat: number; lng: number; label: string }>,
  km: number
): { lat: number; lng: number; label: string } {
  if (km <= milestones[0].km) return milestones[0];
  const last = milestones[milestones.length - 1];
  if (km >= last.km) return last;

  for (let i = 0; i < milestones.length - 1; i++) {
    const a = milestones[i];
    const b = milestones[i + 1];
    if (km >= a.km && km <= b.km) {
      const span = b.km - a.km || 1;
      const t = (km - a.km) / span;
      return {
        lat: Number((a.lat + (b.lat - a.lat) * t).toFixed(6)),
        lng: Number((a.lng + (b.lng - a.lng) * t).toFixed(6)),
        label: Math.abs(km - a.km) <= Math.abs(b.km - km) ? a.label : b.label,
      };
    }
  }
  return milestones[0];
}

export function extractMilestoneKm(text: string): number | null {
  const kmMatch = text.match(/(?:\bkm|\bseksyen|\bsec\.?|\bbatu)\s*[:#-]?\s*(\d+(?:\.\d+)?)/i);
  if (kmMatch) {
    const num = Number(kmMatch[1]);
    if (Number.isFinite(num) && num > 0 && num < 150) {
      return num;
    }
  }
  return null;
}

export function normalizeCameronHazardLocation(
  locationText: string,
  milestoneKm?: number | null,
  rawContext = '',
  geminiCoords?: { lat?: number; lng?: number }
): {
  lat: number;
  lng: number;
  corridor: string;
  normalizedLocation: string;
  milestoneKm: number | null;
} {
  const combined = `${locationText} ${rawContext}`.toLowerCase();
  const parsedKm =
    typeof milestoneKm === 'number' && Number.isFinite(milestoneKm) && milestoneKm > 0
      ? milestoneKm
      : extractMilestoneKm(combined);

  // Route-milestone priority matching
  if (
    combined.includes('tapah') ||
    combined.includes('ft59') ||
    combined.includes('ft059') ||
    combined.includes('ft 59') ||
    combined.includes('lata iskandar')
  ) {
    if (parsedKm !== null) {
      const pt = interpolateMilestones(FT59_MILESTONES, parsedKm);
      return {
        lat: pt.lat,
        lng: pt.lng,
        corridor: 'tapah_ft59',
        normalizedLocation: locationText?.trim() || `KM ${parsedKm} ${pt.label}`,
        milestoneKm: parsedKm,
      };
    }
  }

  if (
    combined.includes('simpang pulai') ||
    combined.includes('ft185') ||
    combined.includes('ft 185') ||
    combined.includes('pos slim')
  ) {
    if (parsedKm !== null) {
      const pt = interpolateMilestones(FT185_MILESTONES, parsedKm);
      return {
        lat: pt.lat,
        lng: pt.lng,
        corridor: 'simpang_pulai_ft185',
        normalizedLocation: locationText?.trim() || `KM ${parsedKm} ${pt.label}`,
        milestoneKm: parsedKm,
      };
    }
  }

  if (
    combined.includes('sungai koyan') ||
    combined.includes('sg koyan') ||
    combined.includes('ft102') ||
    combined.includes('ft 102') ||
    combined.includes('pos betau')
  ) {
    if (parsedKm !== null) {
      const pt = interpolateMilestones(FT102_MILESTONES, parsedKm);
      return {
        lat: pt.lat,
        lng: pt.lng,
        corridor: 'sungai_koyan_ft102',
        normalizedLocation: locationText?.trim() || `KM ${parsedKm} ${pt.label}`,
        milestoneKm: parsedKm,
      };
    }
  }

  // Exact landmark lookup
  for (const entry of LANDMARK_GEO_INDEX) {
    if (entry.keywords.some((kw) => combined.includes(kw))) {
      return {
        lat: entry.lat,
        lng: entry.lng,
        corridor: entry.corridor,
        normalizedLocation: locationText?.trim() || entry.normalizedLabel,
        milestoneKm: parsedKm,
      };
    }
  }

  // Validate Gemini estimated coordinates if within Cameron Highlands bounds
  if (
    geminiCoords &&
    typeof geminiCoords.lat === 'number' &&
    typeof geminiCoords.lng === 'number' &&
    geminiCoords.lat >= CH_BOUNDS.minLat &&
    geminiCoords.lat <= CH_BOUNDS.maxLat &&
    geminiCoords.lng >= CH_BOUNDS.minLng &&
    geminiCoords.lng <= CH_BOUNDS.maxLng
  ) {
    return {
      lat: clampCoordinate(geminiCoords.lat, CH_BOUNDS.minLat, CH_BOUNDS.maxLat, CH_BOUNDS.defaultLat),
      lng: clampCoordinate(geminiCoords.lng, CH_BOUNDS.minLng, CH_BOUNDS.maxLng, CH_BOUNDS.defaultLng),
      corridor: 'central_highlands',
      normalizedLocation: locationText?.trim() || 'Cameron Highlands',
      milestoneKm: parsedKm,
    };
  }

  return {
    lat: CH_BOUNDS.defaultLat,
    lng: CH_BOUNDS.defaultLng,
    corridor: 'central_highlands',
    normalizedLocation: locationText?.trim() || 'Cameron Highlands Central Corridor',
    milestoneKm: parsedKm,
  };
}

function deterministicParseHazard(rawText: string, source: string): {
  title: string;
  titleBm: string;
  description: string;
  descriptionBm: string;
  type: HazardCategory;
  severity: HazardSeverity;
  location: string;
  milestoneKm: number | null;
} {
  const lower = rawText.toLowerCase();
  let type: HazardCategory = 'landslide';
  let severity: HazardSeverity = 'high';
  let titleEn = 'Highland Road Hazard Alert';
  let titleBm = 'Amaran Bahaya Jalan Tanah Tinggi';

  if (lower.includes('pokok tumbang') || lower.includes('fallen tree') || lower.includes('dahan')) {
    type = 'fallen_tree';
    severity = 'high';
    titleEn = 'Fallen Tree Blocking Carriageway';
    titleBm = 'Pokok Tumbang Menghalang Laluan';
  } else if (lower.includes('kemalangan') || lower.includes('accident') || lower.includes('langgar') || lower.includes('terbabas')) {
    type = 'accident';
    severity = 'high';
    titleEn = 'Road Accident Reported';
    titleBm = 'Kemalangan Jalan Raya Dilaporkan';
  } else if (lower.includes('sekatan') || lower.includes('roadblock') || lower.includes('sjr') || lower.includes('op lancar') || lower.includes('tutup')) {
    type = 'roadblock';
    severity = 'moderate';
    titleEn = 'Roadblock / Traffic Control Active';
    titleBm = 'Sekatan Jalan Raya / Kawalan Trafik';
  } else if (lower.includes('banjir') || lower.includes('flood') || lower.includes('air naik') || lower.includes('kilat')) {
    type = 'flood';
    severity = 'high';
    titleEn = 'Flash Flood / Waterlogging Alert';
    titleBm = 'Amaran Banjir Kilat / Air Bertakung';
  } else if (lower.includes('tanah runtuh') || lower.includes('cerun') || lower.includes('landslide') || lower.includes('batu jatuh')) {
    type = 'landslide';
    severity = 'critical';
    titleEn = 'Landslide / Slope Failure Alert';
    titleBm = 'Amaran Tanah Runtuh / Runtuhan Cerun';
  }

  const km = extractMilestoneKm(rawText);
  const geo = normalizeCameronHazardLocation(rawText, km, rawText);
  const shortLoc = geo.normalizedLocation;

  return {
    title: km ? `${titleEn} (KM ${km})` : `${titleEn} - ${shortLoc}`,
    titleBm: km ? `${titleBm} (KM ${km})` : `${titleBm} - ${shortLoc}`,
    description: `${rawText.trim()} (Normalized from ${source}). Drive cautiously and verify with peer driver consensus.`,
    descriptionBm: `${rawText.trim()} (Diselaraskan dari ${source}). Pandu berhati-hati dan semak pengesahan pemandu.`,
    type,
    severity,
    location: shortLoc,
    milestoneKm: km,
  };
}

function getFirebaseConfigSafe(): { projectId: string; apiKey: string; firestoreDatabaseId?: string } | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    }
  } catch {
    // ignore
  }
  return null;
}

function toFirestoreFields(docObj: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(docObj)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string') {
      fields[k] = { stringValue: v };
    } else if (typeof v === 'boolean') {
      fields[k] = { booleanValue: v };
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      if (Number.isInteger(v) && (k === 'stillThereVotes' || k === 'clearedVotes')) {
        fields[k] = { integerValue: String(v) };
      } else {
        fields[k] = { doubleValue: v };
      }
    }
  }
  return fields;
}

export async function syncHazardToFirestore(
  hazard: CamgoHazardPayload
): Promise<{ synced: boolean; docPath: string; error?: string }> {
  const cfg = getFirebaseConfigSafe();
  const docPath = `camgo_hazards/${hazard.id}`;
  if (!cfg?.projectId || !cfg?.apiKey) {
    return { synced: false, docPath, error: 'Missing firebase-applet-config.json' };
  }

  const databaseId = cfg.firestoreDatabaseId || '(default)';
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents/camgo_hazards?documentId=${encodeURIComponent(
    hazard.id
  )}&key=${encodeURIComponent(cfg.apiKey)}`;

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: toFirestoreFields(hazard),
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      return {
        synced: false,
        docPath,
        error: `Firestore REST ${resp.status}: ${errText.slice(0, 180)}`,
      };
    }

    return { synced: true, docPath };
  } catch (err: any) {
    return { synced: false, docPath, error: err?.message || 'Network error syncing Firestore' };
  }
}

function normalizeHazardType(rawType?: string): HazardCategory {
  const t = String(rawType || '').toLowerCase().trim();
  if (t === 'landslide') return 'landslide';
  if (t === 'accident') return 'accident';
  if (t === 'roadblock') return 'roadblock';
  if (t === 'fallen_tree') return 'fallen_tree';
  if (t === 'flood') return 'flood';
  if (t.includes('tree') || t.includes('pokok')) return 'fallen_tree';
  if (t.includes('accident') || t.includes('kemalangan')) return 'accident';
  if (t.includes('block') || t.includes('sjr') || t.includes('closure')) return 'roadblock';
  if (t.includes('flood') || t.includes('banjir')) return 'flood';
  return 'landslide';
}

function normalizeSeverity(rawSev?: string): HazardSeverity {
  const s = String(rawSev || '').toLowerCase().trim();
  if (s === 'critical' || s === 'high' || s === 'moderate' || s === 'low') return s;
  return 'high';
}

export async function processAndIngestHazard(
  input: IngestHazardInput
): Promise<IngestHazardResult> {
  const rawText = (input.text || '').trim();
  const source = (input.source || (input.imageBase64 ? 'OCR Infographic / Screenshot' : 'Telegram / JKR / PDRM Feed')).trim();

  if (!rawText && !input.imageBase64) {
    throw new Error('Provide either raw alert text or an image infographic payload.');
  }

  let extractionMethod: 'gemini_multimodal' | 'deterministic_nlp_fallback' = 'deterministic_nlp_fallback';
  let extracted: any = null;

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    try {
      const promptText = `You are a Cameron Highlands, Malaysia traffic & disaster geospatial extraction engine for camgo.my.
Analyze the provided Bahasa Malaysia or English traffic/hazard alert (from Telegram traffic channels, JKR, PDRM, or an uploaded infographic screenshot).
Extract structured fields strictly matching the JSON schema:
- Assign hazardType as one of: landslide, accident, roadblock, fallen_tree, flood.
- Estimate accurate lat (around 4.20 to 4.65) and lng (around 101.22 to 101.56) within Cameron Highlands based on road names (FT59 Tapah-Ringlet, FT185 Simpang Pulai-Kg Raja, FT102 Sg Koyan) and landmarks (Kea Farm, Brinchang, Tanah Rata, Ringlet, Lata Iskandar, Tringkap, Habu, Boh Sg Palas).
- Extract numeric milestoneKm if KM or Seksyen is mentioned (e.g., KM 43 -> 43), otherwise null.
- Provide clear titles and summaries in both English and Bahasa Malaysia.

Source hint: ${source}
${rawText ? `Alert text:\n"""${rawText}"""` : 'Extract all incident details and text directly from the attached infographic image.'}`;

      let imageBase64: string | undefined;
      let mimeType: string | undefined;
      if (input.imageBase64) {
        const stripped = stripBase64DataUrlPrefix(input.imageBase64);
        imageBase64 = stripped.base64Data;
        mimeType = stripped.detectedMimeType || input.mimeType || 'image/jpeg';
      }

      const aiResult = await runCamGoAI({
        prompt: promptText,
        imageBase64,
        mimeType,
        jsonMode: true,
        timeoutMs: 6500,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            titleBm: { type: Type.STRING },
            description: { type: Type.STRING },
            descriptionBm: { type: Type.STRING },
            hazardType: {
              type: Type.STRING,
              enum: ['landslide', 'accident', 'roadblock', 'fallen_tree', 'flood'],
            },
            severity: {
              type: Type.STRING,
              enum: ['low', 'moderate', 'high', 'critical'],
            },
            locationName: { type: Type.STRING },
            milestoneKm: { type: Type.NUMBER, nullable: true },
            lat: { type: Type.NUMBER },
            lng: { type: Type.NUMBER },
          },
          required: ['title', 'titleBm', 'description', 'hazardType', 'severity', 'locationName', 'lat', 'lng'],
        },
      });

      const parsed = JSON.parse(aiResult.text || '{}');
      if (parsed && parsed.title && parsed.locationName) {
        extracted = parsed;
        extractionMethod = 'gemini_multimodal';
      }
    } catch (err: any) {
      console.warn('[HazardIngestion] AI router extraction fallback triggered:', err?.message || err);
    }
  }

  const fallback = deterministicParseHazard(rawText || 'Cameron Highlands Traffic Alert Infographic', source);
  const locationText = String(extracted?.locationName || fallback.location);
  const normalizedGeo = normalizeCameronHazardLocation(
    locationText,
    extracted?.milestoneKm ?? fallback.milestoneKm,
    `${rawText} ${extracted?.description || ''}`,
    extracted ? { lat: Number(extracted.lat), lng: Number(extracted.lng) } : undefined
  );

  const nowIso = new Date().toISOString();
  const id = `camgo-haz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const document: CamgoHazardPayload = {
    id,
    title: String(extracted?.title || fallback.title),
    titleBm: String(extracted?.titleBm || fallback.titleBm),
    description: String(extracted?.description || fallback.description),
    descriptionBm: String(extracted?.descriptionBm || fallback.descriptionBm),
    type: normalizeHazardType(extracted?.hazardType || fallback.type),
    severity: normalizeSeverity(extracted?.severity || fallback.severity),
    location: normalizedGeo.normalizedLocation,
    corridor: normalizedGeo.corridor,
    milestoneKm: normalizedGeo.milestoneKm,
    lat: normalizedGeo.lat,
    lng: normalizedGeo.lng,
    source,
    ...(input.sourceChannel ? { sourceChannel: input.sourceChannel } : {}),
    rawText: rawText || '[Multimodal Infographic OCR]',
    status: 'active',
    stillThereVotes: 0,
    clearedVotes: 0,
    isProvisional: false,
    extractionMethod,
    timestamp: nowIso,
    updatedAt: nowIso,
  };

  let firestoreSynced = false;
  let firestoreDocPath = `camgo_hazards/${document.id}`;
  let firestoreError: string | undefined;

  if (input.autoSyncFirestore !== false) {
    const syncRes = await syncHazardToFirestore(document);
    firestoreSynced = syncRes.synced;
    firestoreDocPath = syncRes.docPath;
    firestoreError = syncRes.error;
  }

  return {
    success: true,
    document,
    firestoreSynced,
    firestoreDocPath,
    ...(firestoreError ? { firestoreError } : {}),
  };
}
