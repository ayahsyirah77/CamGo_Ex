import { HazardAlert } from '../types';
import { db } from '../lib/firebase';
import { collection, doc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { CAMGO_HAZARDS_COLLECTION, isStaleBatu22FullClosure } from './camgoHazardsService';
import { isHazardAlertExpired24h } from '../utils/highlandLogic';
import {
  HAZARD_MIN_REFRESH_INTERVAL_MS,
  isServerHazardApiRateLimited,
  isServerHazardApiSkipped,
  markServerHazardApiRateLimited,
  markServerHazardApiSkipped,
  parseRetryAfterMs,
  resetServerHazardApiSkipped,
} from './webHazardFetcher';

export interface AgencyInfo {
  id: 'PDRM' | 'JKR' | 'MDCH';
  name: string;
  shortName: string;
  badge: string;
  jurisdiction: string;
  facebookUrl: string;
  portalUrl: string;
  hotline: string;
  hotlineLabel: string;
  status: string;
}

export const OFFICIAL_AGENCIES: AgencyInfo[] = [
  {
    id: 'PDRM',
    name: 'Polis Daerah Cameron Highlands (PDRM)',
    shortName: 'PDRM Cameron Highlands',
    badge: 'PDRM / IPD Cameron Highlands',
    jurisdiction: 'Traffic Advisories, Roadblocks (SJR), Public Notices & Security Alerts',
    facebookUrl: 'https://www.facebook.com/PolisDaerahCameronHighlands',
    portalUrl: 'https://www.rmp.gov.my',
    hotline: '+60 5-491 1222',
    hotlineLabel: 'Bilik Gerakan IPD Cameron Highlands',
    status: '24/7 Live Patrol',
  },
  {
    id: 'JKR',
    name: 'Jabatan Kerja Raya Daerah Cameron Highlands',
    shortName: 'JKR Cameron Highlands',
    badge: 'JKR eBencana & Cerun',
    jurisdiction: 'Federal Routes (FT059, FT185, FT102), Slope Safety & Landslides',
    facebookUrl: 'https://www.facebook.com/JKRDaerahCameronHighlands',
    portalUrl: 'https://bencanaalam.jkr.gov.my',
    hotline: '+60 5-491 1040',
    hotlineLabel: 'Bilik Gerakan Bencana JKR',
    status: 'Operational 24/7',
  },
  {
    id: 'MDCH',
    name: 'Majlis Daerah Cameron Highlands',
    shortName: 'MDCH Cameron Highlands',
    badge: 'MDCH Perbandaran',
    jurisdiction: 'Municipal Areas, Pasar Malam, Urban Walkways, Trees & Drainage',
    facebookUrl: 'https://www.facebook.com/mdcameronhighlands',
    portalUrl: 'https://mdcameron.gov.my',
    hotline: '+60 5-491 1455',
    hotlineLabel: 'Talian Penguatkuasa MDCH',
    status: 'Operational',
  },
];

async function safeFetchJson<T = any>(
  url: string,
  init?: RequestInit
): Promise<T | null> {
  if (isServerHazardApiSkipped() || isServerHazardApiRateLimited()) {
    return null;
  }
  try {
    const resp = await fetch(url, init);
    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok) {
      if (resp.status === 429) {
        markServerHazardApiRateLimited(parseRetryAfterMs(resp.headers.get('retry-after')));
        return null;
      }
      if (resp.status === 404) {
        markServerHazardApiSkipped();
      }
      return null;
    }
    if (!contentType.includes('application/json')) {
      markServerHazardApiSkipped();
      return null;
    }
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

function mapRawHazardToAlert(item: any): HazardAlert {
  const sourceStr = String(item?.sourceName || item?.source || 'JKR / Malaysian News');
  const lowerSrc = sourceStr.toLowerCase();
  const agency: 'PDRM' | 'JKR' | 'MDCH' = lowerSrc.includes('pdrm') || lowerSrc.includes('polis')
    ? 'PDRM'
    : lowerSrc.includes('mdch') || lowerSrc.includes('majlis')
    ? 'MDCH'
    : 'JKR';

  const rawSeverity = String(item?.severity || 'moderate').toLowerCase();
  const severity: HazardAlert['severity'] =
    rawSeverity === 'critical'
      ? 'critical'
      : rawSeverity === 'high'
      ? 'high'
      : rawSeverity === 'advisory' || rawSeverity === 'low'
      ? 'low'
      : 'moderate';

  const rawType = String(item?.hazardType || item?.type || 'hazard').toLowerCase().trim();
  const type: HazardAlert['type'] =
    rawType === 'accident'
      ? 'accident'
      : rawType === 'landslide'
      ? 'landslide'
      : rawType === 'flash_flood' || rawType === 'flood'
      ? 'flood'
      : rawType === 'fallen_tree'
      ? 'fallen_tree'
      : rawType === 'flood_or_fallen_tree'
      ? 'flood_or_fallen_tree'
      : rawType === 'road_closure' || rawType === 'closure' || rawType === 'roadblock'
      ? 'road_closure'
      : rawType === 'roadwork'
      ? 'roadwork'
      : 'hazard';

  const nowIso = new Date().toISOString();
  const reportedAt = String(item?.reportedAt || item?.createdAt || item?.timestamp || nowIso);

  const rawLat = Number(item?.lat);
  const rawLng = Number(item?.lng);
  const hasCoords = Number.isFinite(rawLat) && Number.isFinite(rawLng) && rawLat !== 0 && rawLng !== 0;

  const isWebGrounding = item?.extractionMethod === 'web_search_grounding';
  const isRssFallback = item?.extractionMethod === 'google_news_rss_fallback';
  const sourceType: HazardAlert['sourceType'] = isWebGrounding
    ? 'google_search_grounding'
    : isRssFallback
    ? 'web_scraper'
    : 'ebencana_portal';

  const parsedTs = Date.parse(reportedAt);
  const formattedReportedTime = Number.isFinite(parsedTs)
    ? new Date(parsedTs).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Live • Feed Synced';

  return {
    id: String(item?.id || `web-hazard-${Date.now()}`),
    title: String(item?.titleEn || item?.title || 'Road Advisory'),
    titleBm: String(item?.titleMs || item?.titleBm || item?.title || 'Makluman Laluan'),
    location: String(item?.landmark || item?.location || 'Cameron Highlands'),
    roadRoute: String(item?.routeCode || item?.roadRoute || item?.corridor || 'FT185 / FT059'),
    corridorStatus: item?.corridorStatus || item?.laneState,
    laneState: item?.laneState || item?.corridorStatus,
    severity,
    type,
    status: String(item?.passableStatus || item?.status || 'Active Advisory'),
    description: String(item?.summaryEn || item?.description || item?.summary || ''),
    descriptionBm: String(item?.summaryMs || item?.descriptionBm || item?.summary || ''),
    actionTaken: String(item?.alternativeRoute || item?.actionTaken || 'Monitor JKR / PDRM traffic control updates.'),
    actionTakenBm: String(item?.actionTakenBm || item?.alternativeRoute || 'Pantau makluman terkini JKR / PDRM.'),
    agency,
    agencyName: sourceStr,
    source: sourceStr,
    sourceType,
    sourceUrl: String(item?.sourceUrl || 'https://bencanaalam.jkr.gov.my'),
    referenceNo: String(item?.id || 'CAMGO-FEED'),
    agencyHotline: agency === 'PDRM' ? '+60 5-491 1222' : agency === 'MDCH' ? '+60 5-491 1455' : '+60 5-491 1040',
    isVerifiedAgency: true,
    isContinuous: Boolean(item?.isContinuous || item?.isPersistent || item?.expiresAt === 'never'),
    isPersistent: Boolean(item?.isPersistent || item?.isContinuous || item?.expiresAt === 'never'),
    createdAt: typeof item?.createdAt === 'string' ? item.createdAt : reportedAt,
    expiresAt: item?.expiresAt,
    reportedTime: formattedReportedTime,
    reportedAt,
    lastVerified: nowIso,
    timestamp: reportedAt,
    lat: hasCoords ? rawLat : undefined,
    lng: hasCoords ? rawLng : undefined,
  };
}

class HazardFeedService {
  private lastSyncTime: Date | null = null;
  private isSyncing = false;
  private inFlightFeedPromise: Promise<HazardAlert[]> | null = null;

  public getLastSyncTime(): Date | null {
    if (this.lastSyncTime) return this.lastSyncTime;
    const stored = localStorage.getItem('camgo_hazards_last_sync');
    if (stored) {
      try {
        this.lastSyncTime = new Date(stored);
        return this.lastSyncTime;
      } catch {
        return null;
      }
    }
    return null;
  }

  public getAgencies(): AgencyInfo[] {
    return OFFICIAL_AGENCIES;
  }

  private async readFirestoreFallbackAlerts(): Promise<HazardAlert[]> {
    if (db) {
      try {
        const snap = await getDocs(
          query(collection(db, CAMGO_HAZARDS_COLLECTION), where('status', '==', 'active'))
        ).catch(() => null);
        if (snap && !snap.empty) {
          const validDocs = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as any) }))
            .filter(
              (item) =>
                !isStaleBatu22FullClosure(item) && !isHazardAlertExpired24h(item)
            );
          if (validDocs.length > 0) {
            return validDocs.map((item) => mapRawHazardToAlert(item));
          }
        }
      } catch {
        // silent fallback to verified defaults below
      }
    }
    return this.getDefaultVerifiedFeeds();
  }

  /**
   * Fetch live official feed via consolidated /api/hazards?type=feed endpoint
   */
  public async fetchLiveFeed(forceRefresh = false): Promise<HazardAlert[]> {
    if (!forceRefresh) {
      const lastSync = this.getLastSyncTime();
      if (lastSync && Date.now() - lastSync.getTime() < HAZARD_MIN_REFRESH_INTERVAL_MS) {
        try {
          const cachedRaw = localStorage.getItem('camgo_hazards');
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw) as HazardAlert[];
            if (Array.isArray(cached) && cached.length > 0) {
              return cached.filter((item) => !isHazardAlertExpired24h(item));
            }
          }
        } catch {
          // ignore cache parse errors and fall through
        }
      }
      if (this.inFlightFeedPromise) {
        return this.inFlightFeedPromise;
      }
    }

    if (isServerHazardApiRateLimited()) {
      return this.readFirestoreFallbackAlerts();
    }

    if (forceRefresh) {
      resetServerHazardApiSkipped();
    }

    const requestPromise = (async () => {
      const data = await safeFetchJson<{ ok?: boolean; hazards?: any[]; alerts?: HazardAlert[] }>(
        `/api/hazards?type=feed${forceRefresh ? '&force=true' : ''}`,
        { headers: { Accept: 'application/json' } }
      );

    const rawAlerts: HazardAlert[] =
      Array.isArray(data?.alerts) && data.alerts.length > 0
        ? data.alerts
        : Array.isArray(data?.hazards) && data.hazards.length > 0
        ? data.hazards.map(mapRawHazardToAlert)
        : [];
    const resolvedAlerts = rawAlerts.filter((item) => !isHazardAlertExpired24h(item));

    if (resolvedAlerts.length > 0) {
      localStorage.setItem('camgo_hazards', JSON.stringify(resolvedAlerts));
      const syncStamp = new Date();
      this.lastSyncTime = syncStamp;
      localStorage.setItem('camgo_hazards_last_sync', syncStamp.toISOString());
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('hazard-alerts-updated', { detail: resolvedAlerts }));
      }
      return resolvedAlerts;
    }

    if (data?.ok) {
      // Live feed returned zero active (within 24h or continuous) incidents
      const baseline = await this.readFirestoreFallbackAlerts();
      localStorage.setItem('camgo_hazards', JSON.stringify(baseline));
      const syncStamp = new Date();
      this.lastSyncTime = syncStamp;
      localStorage.setItem('camgo_hazards_last_sync', syncStamp.toISOString());
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('hazard-alerts-updated', { detail: baseline }));
      }
      return baseline;
    }

      return this.readFirestoreFallbackAlerts();
    })();

    if (!forceRefresh) {
      this.inFlightFeedPromise = requestPromise.finally(() => {
        this.inFlightFeedPromise = null;
      });
      return this.inFlightFeedPromise;
    }
    return requestPromise;
  }

  /**
   * Synchronize live official notice & hazard feeds via /api/hazards?type=feed.
   * Updates Firestore collection 'hazard_alerts' and localStorage, then dispatches an event.
   */
  public async syncFeeds(agency?: 'PDRM' | 'JKR' | 'MDCH'): Promise<{
    success: boolean;
    alerts: HazardAlert[];
    error?: string;
  }> {
    if (this.isSyncing) {
      return { success: false, alerts: [], error: 'Sync already in progress' };
    }
    if (isServerHazardApiRateLimited()) {
      const cached = await this.readFirestoreFallbackAlerts();
      return {
        success: false,
        alerts: agency ? cached.filter((a) => a.agency === agency) : cached,
        error: 'Rate limit active (HTTP 429 backoff)',
      };
    }

    this.isSyncing = true;
    try {
      resetServerHazardApiSkipped();
      let fetchedAlerts: HazardAlert[] = [];

      // Request updated feed from consolidated /api/hazards?type=feed endpoint
      const feedData = await safeFetchJson<{ ok?: boolean; hazards?: any[]; alerts?: HazardAlert[] }>(
        '/api/hazards?type=feed&force=true',
        { headers: { Accept: 'application/json' } }
      );

      if (Array.isArray(feedData?.alerts) && feedData.alerts.length > 0) {
        fetchedAlerts = feedData.alerts.filter((a) => !isHazardAlertExpired24h(a));
      } else if (Array.isArray(feedData?.hazards) && feedData.hazards.length > 0) {
        fetchedAlerts = feedData.hazards.map(mapRawHazardToAlert).filter((a) => !isHazardAlertExpired24h(a));
      }

      // If API returned zero active incidents or is unavailable, read Firestore camgo_hazards or neutral baseline notices
      if (fetchedAlerts.length === 0) {
        fetchedAlerts = await this.readFirestoreFallbackAlerts();
      }

      // Filter by agency if requested
      if (agency) {
        fetchedAlerts = fetchedAlerts.filter((a) => a.agency === agency);
      }

      // 2. Persist to localStorage
      localStorage.setItem('camgo_hazards', JSON.stringify(fetchedAlerts));
      const syncStamp = new Date();
      this.lastSyncTime = syncStamp;
      localStorage.setItem('camgo_hazards_last_sync', syncStamp.toISOString());

      // 3. Persist directly to Firestore collection 'hazard_alerts'
      if (db) {
        try {
          for (const alert of fetchedAlerts) {
            const cleanAlert = Object.fromEntries(
              Object.entries(alert).filter(([_, v]) => v !== undefined)
            );
            await setDoc(doc(db, 'hazard_alerts', alert.id), cleanAlert, { merge: true });
          }
          console.log(`[HazardFeedService] Successfully synced ${fetchedAlerts.length} alerts to Firestore`);
        } catch (fsErr) {
          console.warn('[HazardFeedService] Firestore cloud sync note:', fsErr);
        }
      }

      // 4. Notify all UI listeners
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('hazard-alerts-updated', { detail: fetchedAlerts })
        );
      }

      return {
        success: true,
        alerts: fetchedAlerts,
      };
    } catch (err: any) {
      console.error('[HazardFeedService] Error during hazard feed sync:', err);
      return {
        success: false,
        alerts: [],
        error: err.message || 'Failed to sync hazard feeds',
      };
    } finally {
      this.isSyncing = false;
    }
  }

  /**
   * Neutral baseline agency monitoring registers (only shown when zero active incidents exist in live feed / Firestore)
   */
  private getDefaultVerifiedFeeds(): HazardAlert[] {
    const now = new Date();
    return [
      {
        id: 'pdrm-ipd-ch-monitor',
        title: 'IPD Cameron Highlands (PDRM) 24/7 District Patrol',
        titleBm: 'Rondaan 24 Jam IPD Cameron Highlands (PDRM)',
        location: 'Cameron Highlands District (Tanah Rata, Brinchang, Ringlet & Kea Farm)',
        roadRoute: 'FT059 / FT185 / FT102 District Patrols',
        severity: 'low',
        type: 'hazard',
        status: '24/7 Active Patrol',
        description:
          'PDRM Cameron Highlands maintains continuous patrol across district roads. No verified police roadblocks or closures in the baseline cache.',
        descriptionBm:
          'PDRM Cameron Highlands menjalankan rondaan 24 jam di jalan utama daerah. Tiada sekatan atau penutupan polis direkodkan dalam cache asas.',
        actionTaken: 'Tap Refresh Alerts to query live web and news dispatches, or call +60 5-491 1222.',
        actionTakenBm: 'Tekan Muat Semula Amaran untuk menyemak berita terkini atau hubungi +60 5-491 1222.',
        agency: 'PDRM',
        agencyName: 'PDRM • IPD Cameron Highlands',
        source: 'Polis Daerah Cameron Highlands (PDRM)',
        sourceType: 'pdrm_portal',
        sourceUrl: 'https://www.facebook.com/PolisDaerahCameronHighlands',
        referenceNo: 'CH-MONITOR-PDRM',
        agencyHotline: '+60 5-491 1222',
        isVerifiedAgency: true,
        reportedTime: '24/7 Baseline Monitoring',
        reportedAt: 'Standby',
        lastVerified: now.toISOString(),
        timestamp: now.toISOString(),
        lat: 4.4721,
        lng: 101.3766,
      },
      {
        id: 'jkr-ch-corridor-monitor',
        title: 'JKR Federal Route Slope & Corridor Watch (FT59 / FT185 / FT102)',
        titleBm: 'Pemantauan Cerun & Jalan Persekutuan JKR (FT59 / FT185 / FT102)',
        location: 'Sg. Koyan, Simpang Pulai, Lojing, Gua Musang & Tapah Gateways',
        roadRoute: 'FT59 / FT185 / FT102',
        severity: 'low',
        type: 'roadwork',
        status: '24/7 Monitoring',
        description:
          'No active static JKR hazard is hardcoded. Live landslides, closures, and slope advisories appear here directly from 72-hour web search, Google News RSS, and community pins.',
        descriptionBm:
          'Tiada amaran statik JKR dipaparkan. Laporan tanah runtuh, penutupan jalan dan cerun disegerak terus daripada carian web 72 jam, RSS berita dan pin komuniti.',
        actionTaken: 'Verify weather and corridor status before evening departures.',
        actionTakenBm: 'Semak cuaca dan status koridor sebelum perjalanan waktu petang.',
        agency: 'JKR',
        agencyName: 'JKR Daerah Cameron Highlands (eBencana)',
        source: 'JKR Cameron Highlands • eBencana',
        sourceType: 'ebencana_portal',
        sourceUrl: 'https://bencanaalam.jkr.gov.my',
        referenceNo: 'CH-MONITOR-JKR',
        agencyHotline: '+60 5-491 1040',
        isVerifiedAgency: true,
        reportedTime: '24/7 Baseline Monitoring',
        reportedAt: 'Standby',
        lastVerified: now.toISOString(),
        timestamp: now.toISOString(),
        lat: 4.4721,
        lng: 101.3766,
      },
      {
        id: 'mdch-municipal-monitor',
        title: 'MDCH Municipal Town & Weekend Market Advisory',
        titleBm: 'Nasihat Trafik Bandar & Pasar Hujung Minggu MDCH',
        location: 'Tanah Rata, Brinchang & Kea Farm Town Centres',
        roadRoute: 'Central Spine FT59',
        severity: 'low',
        type: 'hazard',
        status: '24/7 Monitoring',
        description:
          'Baseline municipal status for Tanah Rata, Brinchang, Tapak Bazar MDCH Kea Farm Night Market (Fri–Sat evenings), and Kea Farm bottleneck hours.',
        descriptionBm:
          'Status perbandaran asas bagi Tanah Rata, Brinchang, Pasar Malam Tapak Bazar MDCH Kea Farm (malam Jumaat–Sabtu) dan waktu sesak Kea Farm.',
        actionTaken: 'Check live updates before driving through Brinchang–Kea Farm at midday.',
        actionTakenBm: 'Semak status trafik sebelum melalui Brinchang–Kea Farm pada tengah hari.',
        agency: 'MDCH',
        agencyName: 'Majlis Daerah Cameron Highlands (MDCH)',
        source: 'Portal Rasmi MDCH (mdcameron.gov.my)',
        sourceType: 'mdch_portal',
        sourceUrl: 'https://mdcameron.gov.my',
        referenceNo: 'CH-MONITOR-MDCH',
        agencyHotline: '+60 5-491 1455',
        isVerifiedAgency: true,
        reportedTime: '24/7 Baseline Monitoring',
        reportedAt: 'Standby',
        lastVerified: now.toISOString(),
        timestamp: now.toISOString(),
        lat: 4.491,
        lng: 101.374,
      },
    ];
  }
}

export const hazardFeedService = new HazardFeedService();
