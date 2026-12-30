/**
 * 24-Hour Rainfall "Trail Mud & Landslide Risk" evaluator for Cameron Highlands trails.
 * Pure client-side logic weighting steep clay/root corridors slightly higher.
 */

export type MudRiskTier = 'LOW' | 'CAUTION' | 'HIGH';

export interface TrailMudRiskResult {
  tier: MudRiskTier;
  rawRainfallMm: number;
  weightedRainfallMm: number;
  weightFactor: number;
  isSteepClayTrail: boolean;
  labelEn: string;
  labelBm: string;
  shortLabelEn: string;
  shortLabelBm: string;
  adviceEn: string;
  adviceBm: string;
  badgeClasses: string;
  dotColorClass: string;
}

const STEEP_CLAY_KEYWORDS = [
  'trail 10',
  'trail-10',
  'jasar',
  'coral hill',
  'sungai pauh',
  'sg pauh',
  'trail 14',
  'trail-14',
  'irau',
  'trail 1:',
  'trail-1',
  'brinchang',
  'trail 7',
  'trail-7',
  'trail 8',
  'trail-8',
];

export function getTrailClayWeight(trailIdOrName?: string | null): {
  weight: number;
  isSteepClay: boolean;
} {
  if (!trailIdOrName) return { weight: 1.0, isSteepClay: false };
  const lower = trailIdOrName.toLowerCase();
  const isTrail10OrPauh =
    lower.includes('trail 10') ||
    lower.includes('trail-10') ||
    lower.includes('jasar') ||
    lower.includes('sungai pauh') ||
    lower.includes('sg pauh');
  if (isTrail10OrPauh) {
    return { weight: 1.25, isSteepClay: true };
  }
  const matched = STEEP_CLAY_KEYWORDS.some((kw) => lower.includes(kw));
  return {
    weight: matched ? 1.15 : 1.0,
    isSteepClay: matched,
  };
}

/**
 * Computes trail-specific mud/slip/landslide risk tier from 24h cumulative precipitation (mm).
 * Thresholds:
 * - LOW: < 10 mm
 * - CAUTION / WASPADA: 10–25 mm
 * - HIGH MUD/SLIP RISK / RISIKO LUMPUR TINGGI: > 25 mm
 */
export function evaluateTrailMudRisk(
  rainfall24hMm: number | null | undefined,
  trailIdOrName?: string | null
): TrailMudRiskResult {
  const raw =
    typeof rainfall24hMm === 'number' && Number.isFinite(rainfall24hMm)
      ? Math.max(0, Number(rainfall24hMm.toFixed(1)))
      : 0;
  const { weight, isSteepClay } = getTrailClayWeight(trailIdOrName);
  const weighted = Number((raw * weight).toFixed(1));

  if (weighted > 25) {
    return {
      tier: 'HIGH',
      rawRainfallMm: raw,
      weightedRainfallMm: weighted,
      weightFactor: weight,
      isSteepClayTrail: isSteepClay,
      labelEn: 'HIGH MUD/SLIP RISK',
      labelBm: 'RISIKO LUMPUR TINGGI',
      shortLabelEn: 'HIGH MUD',
      shortLabelBm: 'LUMPUR TINGGI',
      adviceEn: isSteepClay
        ? 'Steep clay slope saturated. High slip & small landslip risk — consider postponing.'
        : 'Heavy 24h rain saturation. Expect deep mud, slippery roots & flash runoff.',
      adviceBm: isSteepClay
        ? 'Cerun tanah liat curam tepu air. Risiko gelincir & tanah runtuh kecil tinggi — tangguhkan jika perlu.'
        : 'Hujan 24j lebat. Jangka lumpur dalam, akar licin & aliran air deras.',
      badgeClasses: 'bg-rose-500/20 border-rose-400/60 text-rose-200',
      dotColorClass: 'bg-rose-500',
    };
  }

  if (weighted >= 10) {
    return {
      tier: 'CAUTION',
      rawRainfallMm: raw,
      weightedRainfallMm: weighted,
      weightFactor: weight,
      isSteepClayTrail: isSteepClay,
      labelEn: 'CAUTION · MUDDY',
      labelBm: 'WASPADA · LICIN',
      shortLabelEn: 'CAUTION',
      shortLabelBm: 'WASPADA',
      adviceEn: isSteepClay
        ? 'Steep clay sections slick after recent rainfall. Grippy footwear & poles advised.'
        : 'Moderate rainfall in past 24h. Watch for slick wooden steps and exposed roots.',
      adviceBm: isSteepClay
        ? 'Bahagian tanah liat curam licin selepas hujan. Gunakan kasut bercengkam kuat.'
        : 'Hujan sederhana 24j lepas. Berhati-hati di tangga kayu & akar licin.',
      badgeClasses: 'bg-amber-500/20 border-amber-400/60 text-amber-200',
      dotColorClass: 'bg-amber-400',
    };
  }

  return {
    tier: 'LOW',
    rawRainfallMm: raw,
    weightedRainfallMm: weighted,
    weightFactor: weight,
    isSteepClayTrail: isSteepClay,
    labelEn: 'LOW SLIP RISK',
    labelBm: 'RISIKO RENDAH',
    shortLabelEn: 'LOW',
    shortLabelBm: 'RENDAH',
    adviceEn: 'Minimal 24h rainfall. Generally firm footing with damp montane shade.',
    adviceBm: 'Hujan 24j minimum. Permukaan denai umumnya stabil dan selamat.',
    badgeClasses: 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200',
    dotColorClass: 'bg-emerald-400',
  };
}
