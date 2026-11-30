/**
 * Vercel Serverless Function: /api/rss
 * Fetches official Google News Malaysia RSS feeds for Cameron Highlands / Simpang Pulai /
 * Gua Musang / Lojing road closures, accidents, and landslides directly from the backend
 * (eliminating browser CORS proxy failures) with 5-minute edge caching.
 */

const GOOGLE_NEWS_RSS_SOURCES = [
  {
    lang: 'ms',
    url: 'https://news.google.com/rss/search?q=(tanah+runtuh+OR+kemalangan+OR+jalan+tutup+OR+lencongan+OR+pokok+tumbang)+(Sungai+Koyan+OR+Simpang+Pulai+OR+Lojing+OR+Gua+Musang+OR+Tapah+OR+Cameron+Highlands)&hl=ms&gl=MY&ceid=MY:ms',
  },
  {
    lang: 'en',
    url: 'https://news.google.com/rss/search?q=(landslide+OR+accident+OR+road+closure+OR+fallen+tree)+(Sungai+Koyan+OR+Simpang+Pulai+OR+Lojing+OR+Gua+Musang+OR+Tapah+OR+Cameron+Highlands)&hl=en-MY&gl=MY&ceid=MY:en',
  },
] as const;

export interface RssFeedEntry {
  title: string;
  link: string;
  pubDate: string;
  source: string;
  lang: 'ms' | 'en';
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function parseRssXmlEntries(xmlText: string, lang: 'ms' | 'en'): RssFeedEntry[] {
  const entries: RssFeedEntry[] = [];
  if (!xmlText || !xmlText.includes('<item')) return entries;

  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xmlText)) !== null) {
    const block = match[1];
    const extractTag = (tag: string) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      if (!m) return '';
      const raw = m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
      return decodeXmlEntities(raw);
    };
    const title = extractTag('title');
    if (title) {
      entries.push({
        title,
        link: extractTag('link'),
        pubDate: extractTag('pubDate'),
        source: extractTag('source') || 'Google News Malaysia',
        lang,
      });
    }
  }
  return entries;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({ error: `Method ${req.method || 'UNKNOWN'} not allowed. Use GET.` });
  }

  try {
    const requestedLang = String(req.query?.lang || 'all').toLowerCase();
    const requestedFormat = String(req.query?.format || 'json').toLowerCase();

    const selectedSources =
      requestedLang === 'ms'
        ? GOOGLE_NEWS_RSS_SOURCES.filter((s) => s.lang === 'ms')
        : requestedLang === 'en'
        ? GOOGLE_NEWS_RSS_SOURCES.filter((s) => s.lang === 'en')
        : [...GOOGLE_NEWS_RSS_SOURCES];

    const feedResults = await Promise.all(
      selectedSources.map(async (src) => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);
        try {
          const upstream = await fetch(src.url, {
            method: 'GET',
            headers: {
              'User-Agent': 'CamGo-RSS-Reader/1.0 (+https://www.camgo.my)',
              Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
            },
            signal: controller.signal,
          });
          if (!upstream.ok) {
            throw new Error(`Google News RSS HTTP ${upstream.status}`);
          }
          const xml = await upstream.text();
          return {
            lang: src.lang,
            xml,
            entries: parseRssXmlEntries(xml, src.lang),
            error: null as string | null,
          };
        } catch (err: any) {
          return {
            lang: src.lang,
            xml: '',
            entries: [] as RssFeedEntry[],
            error: err?.message || 'Failed to fetch RSS feed',
          };
        } finally {
          clearTimeout(timeoutId);
        }
      })
    );

    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=60');

    if (requestedFormat === 'xml') {
      const firstValidXml = feedResults.find((r) => r.xml)?.xml;
      if (!firstValidXml) {
        return res.status(502).json({
          error: feedResults.map((r) => r.error).filter(Boolean).join('; ') || 'No RSS XML available',
        });
      }
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      return res.status(200).send(firstValidXml);
    }

    const entries = feedResults.flatMap((r) => r.entries);
    const errors = feedResults.map((r) => r.error).filter(Boolean);

    if (entries.length === 0 && errors.length === feedResults.length) {
      return res.status(502).json({
        success: false,
        error: errors.join('; '),
        entries: [],
      });
    }

    return res.status(200).json({
      success: true,
      fetchedAt: new Date().toISOString(),
      count: entries.length,
      entries,
      warnings: errors.length > 0 ? errors : undefined,
    });
  } catch (err: any) {
    console.error('[VERCEL /api/rss ERROR]', err);
    return res.status(500).json({
      success: false,
      error: err?.message || 'Unexpected RSS proxy failure',
    });
  }
}
