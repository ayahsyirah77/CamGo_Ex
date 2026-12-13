import type { VercelRequest, VercelResponse } from "@vercel/node";

const CORRIDORS = [
  { id: "ft59-tapah-ringlet", name: "FT59 Tapah - Ringlet", lat: 4.274, lon: 101.324 },
  { id: "ft185-simpang-pulai", name: "FT185 Simpang Pulai - Cameron Highlands", lat: 4.545, lon: 101.258 },
  { id: "ft185-lojing", name: "FT185 Lojing - Gua Musang", lat: 4.655, lon: 101.445 },
  { id: "ft102-sg-koyan", name: "FT102 Sungai Koyan - Ringlet", lat: 4.414, lon: 101.384 },
  { id: "town-tr-bc-kf", name: "Tanah Rata - Brinchang - Kea Farm", lat: 4.495, lon: 101.387 }
];

async function fetchTomTomCorridor(corridor: { id: string; name: string; lat: number; lon: number }, apiKey: string) {
  const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point=${corridor.lat},${corridor.lon}&unit=KMPH&key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`TomTom status ${res.status}`);
  }
  const data = await res.json();
  const flow = data?.flowSegmentData ?? {};
  const currentSpeed = Number(flow.currentSpeed ?? 42);
  const freeFlowSpeed = Number(flow.freeFlowSpeed ?? 55);
  const ratio = freeFlowSpeed > 0 ? currentSpeed / freeFlowSpeed : 0.8;
  const status = ratio >= 0.8 ? "smooth" : ratio >= 0.5 ? "moderate" : "congested";

  return {
    id: corridor.id,
    name: corridor.name,
    status,
    currentSpeedKmh: currentSpeed,
    freeFlowSpeedKmh: freeFlowSpeed,
    confidence: Number(flow.confidence ?? 0.85),
    source: "tomtom"
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body =
    typeof req.body === "string" && req.body.trim().length > 0
      ? (() => {
          try {
            return JSON.parse(req.body);
          } catch {
            return {};
          }
        })()
      : (req.body ?? {});

  const requestedIds = Array.isArray(body?.corridors) ? body.corridors : null;
  const targetCorridors = requestedIds
    ? CORRIDORS.filter((c) => requestedIds.includes(c.id))
    : CORRIDORS;

  const apiKey = process.env.TOMTOM_API_KEY || process.env.VITE_TOMTOM_API_KEY || "";

  const items = await Promise.all(
    targetCorridors.map(async (corridor) => {
      if (apiKey) {
        try {
          return await fetchTomTomCorridor(corridor, apiKey);
        } catch {
          // Fall through to safe fallback below
        }
      }
      return {
        id: corridor.id,
        name: corridor.name,
        status: "smooth",
        currentSpeedKmh: 45,
        freeFlowSpeedKmh: 55,
        confidence: 0.5,
        source: "fallback"
      };
    })
  );

  return res.status(200).json({
    ok: true,
    updatedAt: new Date().toISOString(),
    corridors: items
  });
}

