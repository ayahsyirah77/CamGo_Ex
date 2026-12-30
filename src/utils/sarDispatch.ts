/**
 * Pure client-side bilingual (EN / BM) SAR Radio Dispatch Script & WhatsApp helper
 * for Bomba (JBPM), PDRM, and APM emergency coordination in Cameron Highlands.
 * Zero backend / serverless dependency.
 */

export type SarDispatchLang = 'en' | 'ms';

export interface SarDispatchInput {
  sessionId: string;
  status: string;
  trailName: string;
  lat: number;
  lng: number;
  elevationM?: number | null;
  accuracyM?: number | null;
  lastFixTimeMyt: string;
  minutesSinceFix: number;
  hikerName: string;
  partySize: number;
  entryPoint?: string | null;
  expectedReturnMyt?: string | null;
  phone?: string | null;
  emergencyContact?: string | null;
  batteryPct?: number | null;
  survivalMode?: boolean;
  alertNote?: string | null;
  checklistSummary?: string | null;
}

/**
 * Converts decimal degrees into standard radio DMS format, e.g.:
 * toDMS(4.529111, true) -> 4°31'44.8"N
 * toDMS(101.365028, false) -> 101°21'54.1"E
 */
export function toDMS(deg: number, isLat: boolean): string {
  if (!Number.isFinite(deg)) return isLat ? 'N/A N' : 'N/A E';
  const dir = isLat ? (deg >= 0 ? 'N' : 'S') : deg >= 0 ? 'E' : 'W';
  const abs = Math.abs(deg);
  let d = Math.floor(abs);
  const minFloat = (abs - d) * 60;
  let m = Math.floor(minFloat);
  let s = (minFloat - m) * 60;

  if (s >= 59.95) {
    s = 0;
    m += 1;
  }
  if (m >= 60) {
    m = 0;
    d += 1;
  }

  return `${d}°${String(m).padStart(2, '0')}'${s.toFixed(1)}"${dir}`;
}

function formatRadioStatus(rawStatus: string, lang: SarDispatchLang): string {
  const s = (rawStatus || '').trim().toLowerCase();
  if (s === 'sos' || s === 'auto_fall' || s === 'auto_immobilized') {
    return lang === 'ms' ? 'SOS AKTIF' : 'SOS ACTIVE';
  }
  if (s === 'overdue' || s === 'lost') {
    return lang === 'ms' ? 'HILANG / LEWAT KEMBALI' : 'OVERDUE';
  }
  if (s === 'resting') {
    return lang === 'ms' ? 'BERHENTI REHAT' : 'RESTING';
  }
  if (s === 'weak' || s === 'off_trail') {
    return lang === 'ms' ? 'ISYARAT LEMAH / TERKELUAR LALUAN' : 'WEAK SIGNAL / OFF-TRAIL';
  }
  return lang === 'ms' ? 'PEMANTAUAN AKTIF' : 'ACTIVE MONITORING';
}

/**
 * Generates a clean, plain-text, uppercase-tagged radio dispatch script
 * (no emojis, no markdown) suitable for Bomba (JBPM), PDRM, APM, SMS, or WhatsApp.
 */
export function buildSarDispatchScript(
  d: SarDispatchInput,
  lang: SarDispatchLang = 'ms'
): string {
  const statusLabel = formatRadioStatus(d.status, lang);
  const latOk = Number.isFinite(d.lat);
  const lngOk = Number.isFinite(d.lng);
  const dmsCoords =
    latOk && lngOk ? `${toDMS(d.lat, true)} ${toDMS(d.lng, false)}` : 'N/A';
  const decimalCoords =
    latOk && lngOk ? `${d.lat.toFixed(6)}, ${d.lng.toFixed(6)}` : 'N/A';
  const elevationPart =
    typeof d.elevationM === 'number' && Number.isFinite(d.elevationM)
      ? ` | ${Math.round(d.elevationM)}M ASL`
      : '';
  const accuracyPart =
    typeof d.accuracyM === 'number' && Number.isFinite(d.accuracyM)
      ? `+/-${Math.round(d.accuracyM)}m`
      : 'N/A';
  const fixAgeMins = Math.max(0, Math.round(Number.isFinite(d.minutesSinceFix) ? d.minutesSinceFix : 0));
  const fixAgeText = lang === 'ms' ? `${fixAgeMins}m lepas` : `${fixAgeMins}m ago`;

  const batteryText =
    typeof d.batteryPct === 'number' && Number.isFinite(d.batteryPct)
      ? `${Math.round(d.batteryPct)}%`
      : 'N/A';
  const survivalFlag = d.survivalMode
    ? lang === 'ms'
      ? ' | Mod Penjimatan ON'
      : ' | Survival Mode ON'
    : '';

  const entryPoint = (d.entryPoint || '').trim() || 'N/A';
  const expectedReturn = (d.expectedReturnMyt || '').trim() || 'N/A';
  const phone = (d.phone || '').trim() || 'N/A';
  const emergencyContact = (d.emergencyContact || '').trim() || 'N/A';
  const trailName = (d.trailName || '').trim() || 'Cameron Highlands Trail';
  const hikerName = (d.hikerName || '').trim() || 'Hiker';
  const partySize = Math.max(1, Math.round(Number(d.partySize) || 1));
  const lastFixTime = (d.lastFixTimeMyt || '').trim() || 'N/A';
  const alertNote = (d.alertNote || '').trim();
  const trackUrl = `https://www.camgo.my/?track=${encodeURIComponent(d.sessionId)}`;

  if (lang === 'ms') {
    const lines = [
      `LAPORAN SAR CAMGO - ${statusLabel}`,
      `SESI: ${d.sessionId}`,
      `LALUAN: ${trailName}`,
      `KOORDINAT DMS: ${dmsCoords}`,
      `KOORDINAT DD: ${decimalCoords}${elevationPart}`,
      `KETEPATAN GPS: ${accuracyPart} | MASA FIX: ${lastFixTime} (${fixAgeText})`,
      `PENDAKI: ${hikerName} (${partySize} ORG)`,
      `PINTU MASUK: ${entryPoint}`,
      `JANGKA KEMBALI (ETA): ${expectedReturn}`,
      `TELEFON PENDAKI: ${phone}`,
      `WARIS (ICE): ${emergencyContact}`,
      `BATERI: ${batteryText}${survivalFlag}`,
    ];
    if (d.checklistSummary && d.checklistSummary.trim()) {
      lines.push(`KELENGKAPAN & PERMIT: ${d.checklistSummary.trim()}`);
    }
    if (alertNote) {
      lines.push(`NOTA AMARAN: ${alertNote}`);
    }
    lines.push(`JEJAK LANGSUNG: ${trackUrl}`);
    lines.push(`AGENSI: JBPM / PDRM / APM CAMERON HIGHLANDS`);
    return lines.join('\n');
  }

  const lines = [
    `CAMGO SAR DISPATCH - ${statusLabel}`,
    `SESSION: ${d.sessionId}`,
    `TRAIL: ${trailName}`,
    `DMS COORDS: ${dmsCoords}`,
    `DECIMAL COORDS: ${decimalCoords}${elevationPart}`,
    `GPS ACCURACY: ${accuracyPart} | LAST FIX: ${lastFixTime} (${fixAgeText})`,
    `HIKER: ${hikerName} (${partySize} PAX)`,
    `ENTRY POINT: ${entryPoint}`,
    `EXPECTED RETURN (ETA): ${expectedReturn}`,
    `HIKER PHONE: ${phone}`,
    `EMERGENCY CONTACT (ICE): ${emergencyContact}`,
    `BATTERY: ${batteryText}${survivalFlag}`,
  ];
  if (d.checklistSummary && d.checklistSummary.trim()) {
    lines.push(`PERMIT & GEAR: ${d.checklistSummary.trim()}`);
  }
  if (alertNote) {
    lines.push(`ALERT NOTE: ${alertNote}`);
  }
  lines.push(`LIVE TRACK: ${trackUrl}`);
  lines.push(`AGENCIES: JBPM / PDRM / APM CAMERON HIGHLANDS`);
  return lines.join('\n');
}

/**
 * Builds a wa.me deep link pre-filled with the plain-text SAR radio dispatch script.
 * Strips all non-digits from recipientPhone if provided.
 */
export function buildSarWhatsAppUrl(
  d: SarDispatchInput,
  lang: SarDispatchLang = 'ms',
  recipientPhone?: string
): string {
  const cleaned = recipientPhone ? recipientPhone.replace(/\D/g, '') : '';
  const text = encodeURIComponent(buildSarDispatchScript(d, lang));
  return `https://wa.me/${cleaned}?text=${text}`;
}
