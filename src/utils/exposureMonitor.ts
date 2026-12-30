/**
 * Thermal & Hypothermia Exposure Timer for Cameron Highlands ridges.
 * Combines active hike duration with cached ridge ambient temperature, wind speed,
 * and active precipitation to flag prolonged wet-wind chill exposure (>45 min).
 */

export type ExposureLevel = 'low' | 'moderate' | 'elevated' | 'critical';

export interface ExposureInput {
  activeDurationMinutes: number;
  tempC?: number | null;
  windSpeedKmh?: number | null;
  precipitationMmH?: number | null;
  rainProbabilityPct?: number | null;
}

export interface ExposureStatus {
  level: ExposureLevel;
  score: number; // 0-100
  effectiveChillC: number;
  isWetOrWindyCold: boolean;
  shouldRemindShell: boolean;
  thresholdMinutes: number;
  labelEn: string;
  labelBm: string;
  reminderEn: string;
  reminderBm: string;
}

export const ELEVATED_EXPOSURE_REMINDER_MINUTES = 45;

/**
 * Estimates effective perceived temperature with wet-wind evaporative chill penalty.
 */
export function evaluateThermalExposure(input: ExposureInput): ExposureStatus {
  const durationMin = Math.max(0, Math.round(input.activeDurationMinutes || 0));
  const temp = typeof input.tempC === 'number' && Number.isFinite(input.tempC) ? input.tempC : 18;
  const wind =
    typeof input.windSpeedKmh === 'number' && Number.isFinite(input.windSpeedKmh)
      ? Math.max(0, input.windSpeedKmh)
      : 10;
  const precip =
    typeof input.precipitationMmH === 'number' && Number.isFinite(input.precipitationMmH)
      ? Math.max(0, input.precipitationMmH)
      : 0;
  const rainActive = precip >= 0.2 || (input.rainProbabilityPct ?? 0) >= 65;

  // Simplified highland wet-wind chill adjustment
  const windPenalty = wind >= 10 ? Math.min(6, (wind - 8) * 0.22) : 0;
  const rainPenalty = precip >= 1 ? 3.0 : rainActive ? 1.8 : 0;
  const effectiveChillC = Number((temp - windPenalty - rainPenalty).toFixed(1));

  const isCold = temp <= 16;
  const isWindy = wind >= 15;
  const isWetOrWindyCold = (isCold && isWindy) || (isCold && rainActive) || (rainActive && isWindy);

  let baseRisk = 10;
  if (temp <= 13) baseRisk += 40;
  else if (temp <= 16) baseRisk += 25;
  else if (temp <= 18) baseRisk += 10;

  if (wind >= 25) baseRisk += 25;
  else if (wind >= 15) baseRisk += 15;

  if (precip >= 1.5) baseRisk += 25;
  else if (rainActive) baseRisk += 15;

  // Time multiplier builds risk as exposure passes 30 / 45 / 90 minutes
  const timeFactor =
    durationMin >= 90 ? 1.25 : durationMin >= ELEVATED_EXPOSURE_REMINDER_MINUTES ? 1.05 : 0.72;
  const score = Math.max(5, Math.min(100, Math.round(baseRisk * timeFactor)));

  const shouldRemindShell =
    durationMin >= ELEVATED_EXPOSURE_REMINDER_MINUTES && (isWetOrWindyCold || score >= 50);

  if (score >= 78 && durationMin >= 30) {
    return {
      level: 'critical',
      score,
      effectiveChillC,
      isWetOrWindyCold,
      shouldRemindShell: true,
      thresholdMinutes: ELEVATED_EXPOSURE_REMINDER_MINUTES,
      labelEn: 'High Chill Risk',
      labelBm: 'Risiko Sejuk Tinggi',
      reminderEn:
        'Prolonged cold/wet wind exposure. Put on waterproof shell, insulate core, eat warm snack & consider descending.',
      reminderBm:
        'Pendedahan angin sejuk/basah berpanjangan. Pakai jaket kalis air, jaga haba badan & pertimbang turun.',
    };
  }

  if (isWetOrWindyCold || score >= 48) {
    return {
      level: 'elevated',
      score,
      effectiveChillC,
      isWetOrWindyCold,
      shouldRemindShell,
      thresholdMinutes: ELEVATED_EXPOSURE_REMINDER_MINUTES,
      labelEn: 'Elevated Exposure',
      labelBm: 'Pendedahan Meningkat',
      reminderEn:
        'Put on a windbreaker / rain shell and sip water regularly to prevent chill fatigue.',
      reminderBm:
        'Pakai jaket angin / baju hujan dan minum air secukupnya untuk elak keletihan sejuk.',
    };
  }

  if (score >= 28 || temp <= 17) {
    return {
      level: 'moderate',
      score,
      effectiveChillC,
      isWetOrWindyCold,
      shouldRemindShell: false,
      thresholdMinutes: ELEVATED_EXPOSURE_REMINDER_MINUTES,
      labelEn: 'Cool Highland',
      labelBm: 'Sejuk Tanah Tinggi',
      reminderEn: 'Comfortable while moving; carry a light layer for ridge stops.',
      reminderBm: 'Selesa semasa bergerak; bawa lapisan nipis ketika berehat di permatang.',
    };
  }

  return {
    level: 'low',
    score,
    effectiveChillC,
    isWetOrWindyCold,
    shouldRemindShell: false,
    thresholdMinutes: ELEVATED_EXPOSURE_REMINDER_MINUTES,
    labelEn: 'Low Exposure',
    labelBm: 'Pendedahan Rendah',
    reminderEn: 'Thermal conditions are mild. Stay hydrated.',
    reminderBm: 'Keadaan suhu stabil. Kekal terhidrat.',
  };
}
