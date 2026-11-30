import type { VercelRequest, VercelResponse } from '@vercel/node';

interface NormalizedPrayerPayload {
  ok: boolean;
  zone: string;
  region: string;
  date: string;
  hijri: string | null;
  bearing: string;
  source: string;
  fetchedAt: string;
  prayerTimes: {
    imsak: string;
    subuh: string;
    syuruk: string;
    dhuha: string;
    zohor: string;
    asar: string;
    maghrib: string;
    isyak: string;
  };
}

function getMalaysiaDateKey(): { dateKey: string; dayOfMonth: number } {
  const nowKl = new Date(
    new Date().toLocaleString('en-US', { timeZone: 'Asia/Kuala_Lumpur' })
  );
  const year = nowKl.getFullYear();
  const month = String(nowKl.getMonth() + 1).padStart(2, '0');
  const day = String(nowKl.getDate()).padStart(2, '0');
  return {
    dateKey: `${year}-${month}-${day}`,
    dayOfMonth: nowKl.getDate(),
  };
}

function formatHhMm(raw: unknown, fallback: string): string {
  if (!raw) return fallback;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const d = new Date(raw * 1000);
    return d.toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Kuala_Lumpur',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  const m = String(raw).match(/(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : fallback;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({ ok: false, error: `Method ${req.method || 'UNKNOWN'} not allowed. Use GET.` });
  }

  const rawZone = typeof req.query?.zone === 'string' ? req.query.zone.trim().toUpperCase() : '';
  const zone = /^[A-Z]{3}\d{2}$/.test(rawZone) ? rawZone : 'PHG04';
  const { dateKey, dayOfMonth } = getMalaysiaDateKey();

  const regionLabel =
    zone === 'PHG06'
      ? 'Cameron Highlands, Genting Highlands, Bukit Fraser (Pahang)'
      : 'Cameron Highlands / Pahang Highland Zone (' + zone + ')';

  // 1. Primary: Official JAKIM e-Solat API
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);
    const resp = await fetch(
      `https://www.e-solat.gov.my/index.php?r=esolatApi/takwimsolat&period=today&zone=${encodeURIComponent(zone)}`,
      {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CamGo-Highlands-Guide/1.0',
        },
      }
    );
    clearTimeout(timeoutId);

    if (resp.ok) {
      const json: any = await resp.json();
      const item = Array.isArray(json?.prayerTime) ? json.prayerTime[0] : null;
      if (item) {
        const payload: NormalizedPrayerPayload = {
          ok: true,
          zone,
          region: regionLabel,
          date: dateKey,
          hijri: item.hijri ? String(item.hijri) : null,
          bearing: String(json?.bearing || '291° 55′ 59″')
            .replace(/&#176;|&deg;/g, '°')
            .replace(/&#8242;|&prime;/g, '′')
            .replace(/&#8243;|&Prime;/g, '″'),
          source: 'JAKIM e-Solat',
          fetchedAt: new Date().toISOString(),
          prayerTimes: {
            imsak: formatHhMm(item.imsak, '05:40'),
            subuh: formatHhMm(item.fajr, '05:50'),
            syuruk: formatHhMm(item.syuruk, '06:56'),
            dhuha: formatHhMm(item.dhuha, '07:21'),
            zohor: formatHhMm(item.dhuhr, '13:02'),
            asar: formatHhMm(item.asr, '16:23'),
            maghrib: formatHhMm(item.maghrib, '19:03'),
            isyak: formatHhMm(item.isha, '20:11'),
          },
        };
        return res.status(200).json(payload);
      }
    }
  } catch {
    // Fall through to WaktuSolat fallback
  }

  // 2. Secondary mirror: WaktuSolat API
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);
    const resp2 = await fetch(`https://api.waktusolat.app/v2/solat/${encodeURIComponent(zone)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timeoutId);

    if (resp2.ok) {
      const json2: any = await resp2.json();
      const todayEntry = Array.isArray(json2?.prayers)
        ? json2.prayers.find((p: any) => Number(p.day) === dayOfMonth) || json2.prayers[0]
        : null;

      if (todayEntry) {
        const subuhVal = formatHhMm(todayEntry.fajr, '05:50');
        const payload: NormalizedPrayerPayload = {
          ok: true,
          zone,
          region: regionLabel,
          date: dateKey,
          hijri: todayEntry.hijri ? String(todayEntry.hijri) : null,
          bearing: '291° 55′ 59″',
          source: `WaktuSolat ${zone}`,
          fetchedAt: new Date().toISOString(),
          prayerTimes: {
            imsak: subuhVal,
            subuh: subuhVal,
            syuruk: formatHhMm(todayEntry.syuruk, '06:56'),
            dhuha: '07:21',
            zohor: formatHhMm(todayEntry.dhuhr, '13:02'),
            asar: formatHhMm(todayEntry.asr, '16:23'),
            maghrib: formatHhMm(todayEntry.maghrib, '19:03'),
            isyak: formatHhMm(todayEntry.isha, '20:11'),
          },
        };
        return res.status(200).json(payload);
      }
    }
  } catch {
    // Fall through to highland baseline
  }

  // 3. Guaranteed offline-safe highland baseline
  const fallbackPayload: NormalizedPrayerPayload = {
    ok: true,
    zone,
    region: regionLabel,
    date: dateKey,
    hijri: null,
    bearing: '291° 55′ 59″',
    source: `Highland Baseline ${zone}`,
    fetchedAt: new Date().toISOString(),
    prayerTimes: {
      imsak: '05:40',
      subuh: '05:50',
      syuruk: '06:56',
      dhuha: '07:21',
      zohor: '13:02',
      asar: '16:23',
      maghrib: '19:03',
      isyak: '20:11',
    },
  };
  return res.status(200).json(fallbackPayload);
}
