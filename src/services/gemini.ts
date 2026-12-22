import { Place, PlaceReview, ItineraryPlan, WeatherData } from '../types';
import { searchCamgoWebsite } from '../data/websiteDirectory';
import { buildRankedDirectoryPayload, rankDirectoryPlaces } from '../utils/directoryRatings';
import { rankPlacesByBayesianScore } from './ratingsService';
import {
  formatRankedPlacesForCamgoAi,
  prioritizeEntriesForQuery,
} from '../utils/camgoAiContext';
import { weatherService } from './weather';
import { firebaseService } from './firebase';

export interface TrafficAnalysisResult {
  condition: 'smooth' | 'moderate' | 'heavy';
  summary: string;
  summaryBm: string;
  delayEstimate: string;
  peakWindow: string;
  suggestedAlternativeRoute?: string;
  suggestedAlternativePlace?: string;
  tips: string[];
}

export interface AiChatResult {
  text: string;
  source: string;
  webSearchUsed: boolean;
  webQueries?: string[];
  groundingSources?: Array<{ title: string; url: string }>;
  toolsUsed: string[];
  error?: string;
}

const WEATHER_CONTEXT_TTL_MS = 5 * 60 * 1000;
let cachedWeatherData: { items: WeatherData[]; fetchedAt: number } | null = null;

function formatWeatherForCamgoAi(weatherList: WeatherData[], language: 'en' | 'bm'): string {
  if (!Array.isArray(weatherList) || weatherList.length === 0) return '';
  const isBm = language === 'bm';
  const mytNow = new Date().toLocaleString('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const priorityTownships = new Set([
    'Tanah Rata',
    'Brinchang',
    'Kea Farm',
    'Ringlet',
    'Kampung Raja',
  ]);
  const selected = weatherList.filter((w) => priorityTownships.has(w.township));
  const items = selected.length > 0 ? selected : weatherList.slice(0, 5);

  const currentLines = items.map((w) => {
    const cond = isBm ? w.conditionBm || w.condition : w.condition;
    return `- ${w.township} (${w.elevation}): ${w.temp}°C (feels ${w.feelsLike}°C), ${cond}, Rain prob ${w.rainfallProbability}%, Humidity ${w.humidity}%, Wind ${w.windSpeed} km/h`;
  });

  const main =
    weatherList.find((w) => w.township === 'Tanah Rata') ||
    weatherList.find((w) => w.township === 'Brinchang') ||
    weatherList[0];
  const forecastLines = (main?.forecast || []).slice(0, 5).map((d) => {
    const dayLabel = isBm ? d.dayBm || d.day : d.day;
    const cond = isBm ? d.conditionBm || d.condition : d.condition;
    return `  ${dayLabel}: ${d.tempLow}–${d.tempHigh}°C, ${cond}`;
  });

  const parts = [
    `Live Open-Meteo Weather for Cameron Highlands (as of ${mytNow} MYT):`,
    ...currentLines,
  ];
  if (forecastLines.length > 0) {
    parts.push(`5-Day Forecast (${main.township}):`, ...forecastLines);
  }
  return parts.join('\n');
}

async function getLiveWeatherContextForChat(language: 'en' | 'bm'): Promise<string> {
  if (cachedWeatherData && Date.now() - cachedWeatherData.fetchedAt < WEATHER_CONTEXT_TTL_MS) {
    return formatWeatherForCamgoAi(cachedWeatherData.items, language);
  }
  try {
    const timeoutPromise = new Promise<WeatherData[]>((resolve) =>
      setTimeout(() => resolve([]), 2500)
    );
    const liveWeather = await Promise.race([weatherService.fetchLiveWeather(), timeoutPromise]);
    if (Array.isArray(liveWeather) && liveWeather.length > 0) {
      cachedWeatherData = { items: liveWeather, fetchedAt: Date.now() };
      return formatWeatherForCamgoAi(liveWeather, language);
    }
  } catch (err) {
    console.warn('[GeminiService] Could not fetch live weather for chat context:', err);
  }
  return cachedWeatherData ? formatWeatherForCamgoAi(cachedWeatherData.items, language) : '';
}

class GeminiHighlandService {
  /**
   * AI Traffic & Route Analyzer for Selected Place
   */
  public async analyzePlaceTraffic(place: Place): Promise<TrafficAnalysisResult> {
    const isKeaFarm = place.township === 'Kea Farm' || place.location.toLowerCase().includes('kea farm');
    const isBrinchang = place.township === 'Brinchang';
    const isMossy = place.id.includes('mossy') || place.name.toLowerCase().includes('mossy');
    const isSungeiPalas = place.id.includes('boh') || place.name.toLowerCase().includes('palas');

    // Deterministic highland traffic condition calculation
    if (isKeaFarm || isMossy || isSungeiPalas) {
      return {
        condition: 'heavy',
        summary: `Federal Route 59 bottleneck near ${place.name}. High concentration of market shoppers, vegetable trucks, and tour coaches causing stop-and-go delays.`,
        summaryBm: `Kesesakan di FT59 berdekatan ${place.name}. Kehadiran bas persiaran dan pengunjung pasar menyebabkan kelewatan 25 - 40 minit.`,
        delayEstimate: '25 - 45 mins',
        peakWindow: '10:30 AM - 4:30 PM (Peak on Weekends & School Holidays)',
        suggestedAlternativeRoute:
          'No parallel paved bypass exists between Brinchang and Kea Farm (do NOT use Sungai Palas BOH estate tracks as a through-route). For Tanah Rata ↔ Brinchang only, light vehicles can divert via Jalan Sungai Ruil / Golden Hills. For highland entry from the north, use Simpang Pulai (FT185).',
        suggestedAlternativePlace:
          isSungeiPalas
            ? 'Cameron Valley Tea House 1 or 2 (along Route 59 Tanah Rata) which offers effortless highway parking and lush tea terraces without the single-lane climb.'
            : 'Big Red Strawberry Farm in Brinchang or agro markets in Ringlet/Tringkap with direct parking.',
        tips: [
          'Arrive before 9:00 AM or after 5:00 PM to bypass the main crush.',
          'Use Waze or Google Maps to monitor Simpang Pulai vs Tapah approaches.',
          'Prepare small cash or Touch n Go for parking kiosks.',
        ],
      };
    } else if (isBrinchang) {
      return {
        condition: 'moderate',
        summary: `Moderate traffic along Brinchang town center and Kea Farm approach. Note: Pasar Malam has relocated from Golden Hills to Tapak Bazar MDCH Kea Farm (Fri–Sat evenings).`,
        summaryBm: `Trafik sederhana di pekan Brinchang dan laluan Kea Farm. Nota: Pasar Malam telah dipindahkan dari Golden Hills ke Tapak Bazar MDCH Kea Farm (malam Jumaat–Sabtu).`,
        delayEstimate: '10 - 20 mins',
        peakWindow: '4:30 PM - 8:30 PM (Night Market Hours)',
        suggestedAlternativeRoute:
          'Utilize the Sungai Ruil bypass link road between Tanah Rata and Brinchang (light vehicles only) to avoid Brinchang town center congestion.',
        suggestedAlternativePlace:
          'Tanah Rata heritage zone cafes or cafes in Ringlet if seeking peaceful dining without crowds.',
        tips: [
          'Arrive before 4:30 PM for Tapak Bazar MDCH Kea Farm (Pasar Malam) parking.',
          'Walkable distances between central Brinchang attractions.',
        ],
      };
    } else {
      return {
        condition: 'smooth',
        summary: `Traffic to ${place.name} in ${place.township} is currently flowing smoothly with normal highland speeds (40 - 60 km/h).`,
        summaryBm: `Perjalanan ke ${place.name} di ${place.township} berjalan lancar pada kelajuan biasa tanah tinggi.`,
        delayEstimate: '0 - 5 mins delay',
        peakWindow: 'Generally clear; mild rush during school run (1:00 PM - 2:00 PM)',
        suggestedAlternativeRoute: 'Main highway route is optimal.',
        suggestedAlternativePlace: 'Enjoy your visit, ample parking is generally available on site.',
        tips: [
          'Winding mountain roads: maintain steady gear and turn on headlights during mist.',
          'Enjoy the scenic roadside vegetable terraces!',
        ],
      };
    }
  }

  /**
   * AI Predictive Crowd & Traffic Density Forecaster
   */
  public async predictBottleneck(dayPlan: any): Promise<string> {
    try {
      const response = await fetch('/api/ai/predict-bottleneck', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayPlan }),
      });
      if (response.ok && (response.headers.get('content-type') || '').includes('application/json')) {
        const data = await response.json();
        return data.prediction || 'Traffic condition normal.';
      }
    } catch (e) {
      console.warn('[GeminiService] predictBottleneck fetch error:', e);
    }
    return 'Traffic condition normal.';
  }

  /**
   * AI Incident Traffic Flow & Detour Forecaster
   */
  public async predictIncidentFlow(
    hazard: {
      title: string;
      type: string;
      severity: string;
      location: string;
      description?: string;
      lat: number;
      lng: number;
    },
    algoPrediction: {
      affectedCorridor: string;
      predictedSpeedKmh: number;
      predictedDelayMins: number;
      congestionSpreadKm: number;
      flowTrend: string;
      recommendedBypass: string;
      summary: string;
      summaryBm: string;
    },
    language: 'en' | 'bm' = 'en'
  ): Promise<{ forecast: string; isAiEnhanced: boolean }> {
    const fallback = language === 'bm' ? algoPrediction.summaryBm : algoPrediction.summary;
    try {
      const response = await fetch('/api/ai/predict-bottleneck', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dayPlan: {
            mode: 'incident_traffic_flow_prediction',
            language,
            currentLocalTime: new Date().toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' }),
            incident: {
              title: hazard.title,
              type: hazard.type,
              severity: hazard.severity,
              location: hazard.location,
              coordinates: [hazard.lat, hazard.lng],
              description: hazard.description,
            },
            telemetryBaseline: {
              affectedCorridor: algoPrediction.affectedCorridor,
              predictedSpeedKmh: algoPrediction.predictedSpeedKmh,
              predictedDelayMins: algoPrediction.predictedDelayMins,
              congestionSpreadKm: algoPrediction.congestionSpreadKm,
              flowTrend: algoPrediction.flowTrend,
              recommendedBypass: algoPrediction.recommendedBypass,
            },
            networkTopologyRules: {
              spine: 'Single-spine linear bottleneck FT59 (Ringlet <-> Tanah Rata <-> Brinchang <-> Kea Farm)',
              upstreamFeeders: ['Simpang Pulai FT185', 'Gua Musang/Lojing FT185', 'Tapah FT59', 'Sungai Koyan FT102'],
              prohibitedSuggestions: ['Fake parallel highways', 'Agricultural dirt tracks', 'Habu bypass', 'BOH Sungai Palas estate road as through-route'],
            },
            instruction:
              language === 'bm'
                ? 'Berikan ramalan ringkas (maksimum 2-3 ayat) dalam Bahasa Malaysia tentang aliran trafik, tempoh kesesakan dan laluan sah FT59/FT185/FT102 atau Golden Hills (kenderaan ringan sahaja).'
                : 'Provide a concise 2-3 sentence traffic flow prediction, clearance expectation, and real paved detour or town waiting recommendation without inventing fake bypasses.',
          },
        }),
      });
      if (response.ok && (response.headers.get('content-type') || '').includes('application/json')) {
        const data = await response.json();
        const text = String(data?.prediction || '').trim();
        if (
          text &&
          text !== 'Traffic condition normal.' &&
          text !== 'Traffic prediction currently unavailable.'
        ) {
          return { forecast: text, isAiEnhanced: true };
        }
      }
    } catch (e) {
      console.warn('[GeminiService] predictIncidentFlow warning:', e);
    }
    return { forecast: fallback, isAiEnhanced: false };
  }

  /**
   * Unified AI Itinerary Analysis (Traffic, Budget, Weather)
   */
  public async analyzeItinerary(plan: ItineraryPlan, weather: 'Clear' | 'Rainy'): Promise<{ traffic: string, budget: string, weather: string | null }> {
    try {
      const response = await fetch('/api/ai/analyze-itinerary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, weather }),
      });
      if (response.ok && (response.headers.get('content-type') || '').includes('application/json')) {
        const data = await response.json();
        if (data && (data.traffic || data.budget)) {
          return data;
        }
      }
    } catch (e) {
      console.warn('[GeminiService] analyzeItinerary fetch error:', e);
    }

    return {
      traffic: 'Federal Route 59 smooth. Allow 20 minutes buffer near Kea Farm midday.',
      budget: `Budget (${plan.budget} ${plan.currency}) is within comfortable range for key highland stops.`,
      weather: weather === 'Rainy' ? 'Indoor suggestions: Time Tunnel Museum, Strawberry Valley tea house.' : null
    };
  }

  /**
   * AI Budget & Expense Optimizer
   */
  public async analyzeBudget(plan: any, budget: number): Promise<string> {
    try {
      const response = await fetch('/api/ai/analyze-budget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, budget }),
      });
      if (response.ok && (response.headers.get('content-type') || '').includes('application/json')) {
        const data = await response.json();
        return data.analysis || 'Budget analysis within normal parameters.';
      }
    } catch (e) {
      console.warn('[GeminiService] analyzeBudget fetch error:', e);
    }
    return 'Budget analysis within normal parameters.';
  }

  /**
   * AI Chat Companion for Cameron Highlands questions (Server-Side Proxy)
   * Supports both Internal Firebase Directory query and Google Search Grounding for live web queries
   */
  public async askHighlandsAi(
    question: string,
    language: 'en' | 'bm' = 'en',
    history: Array<{ sender: 'ai' | 'user'; text: string }> = [],
    options?: {
      enableWebSearch?: boolean;
      activeTool?: 'all' | 'directory' | 'web';
      directoryPlaces?: Place[];
      reviewsResolver?: (place: Place) => PlaceReview[];
      weatherContext?: string;
    }
  ): Promise<AiChatResult> {
    const enableWebSearch = options?.enableWebSearch ?? true;
    const activeTool = options?.activeTool ?? 'all';
    const providedPlaces = Array.isArray(options?.directoryPlaces) ? options.directoryPlaces : [];
    const directoryPlaces =
      providedPlaces.length > 0 ? providedPlaces : firebaseService.getPlaces();
    const reviewsResolver =
      options?.reviewsResolver ||
      ((place: Place) => firebaseService.getPlaceReviews(place.id, place));
    const placeById = new Map<string, Place>(
      directoryPlaces.map((place) => [place.id, place])
    );
    const fullRankedDirectory = buildRankedDirectoryPayload(
      directoryPlaces,
      reviewsResolver,
      Math.max(directoryPlaces.length, 40)
    );
    const prioritizedDirectory = prioritizeEntriesForQuery(
      fullRankedDirectory,
      question,
      (entry) => {
        const orig = placeById.get(entry.id) as (Place & { summary?: string; address?: string; subcategory?: string }) | undefined;
        return orig || entry;
      }
    );
    const rankedDirectory = prioritizedDirectory.slice(0, 40);
    const bayesianRanked = rankPlacesByBayesianScore(
      fullRankedDirectory.map((entry) => {
        const orig = placeById.get(entry.id) as (Place & { summary?: string; address?: string; subcategory?: string }) | undefined;
        return {
          id: entry.id,
          name: entry.name,
          nameBm: orig?.nameBm,
          summary: orig?.summary,
          description: orig?.description || entry.description,
          descriptionBm: orig?.descriptionBm,
          category: orig?.category || entry.category,
          subCategory: orig?.subCategory || entry.subCategory,
          subcategory: orig?.subcategory,
          township: orig?.township || entry.township,
          address: orig?.address,
          location: orig?.location,
          tags: orig?.tags,
          averageRating: entry.averageRating,
          ratingCount: entry.reviewsCount,
        };
      }),
      { minVotes: 10 }
    );
    const camgoAiContextBlock = formatRankedPlacesForCamgoAi(bayesianRanked, {
      limit: 20,
      lang: language,
      lowVolumeThreshold: 3,
      userQuery: question,
    });
    const providedWeatherContext =
      typeof options?.weatherContext === 'string' ? options.weatherContext.trim() : '';
    const weatherContext =
      providedWeatherContext || (await getLiveWeatherContextForChat(language));
    let serverErrorDetail: string | undefined;

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: question,
          language,
          history: history.slice(-6),
          enableWebSearch,
          activeTool,
          rankedDirectory,
          directoryContext: camgoAiContextBlock,
          weatherContext,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? await res.json().catch(() => null)
        : null;

      if (res.ok && data?.reply) {
        return {
          text: data.reply,
          source: data.model || data.source || 'gemini-3.8-flash',
          webSearchUsed: Boolean(data.webSearchUsed),
          webQueries: data.webQueries || [],
          groundingSources: data.groundingSources || [],
          toolsUsed:
            data.toolsUsed ||
            (data.webSearchUsed ? ['firebase_directory', 'search_the_web'] : ['firebase_directory']),
        };
      }

      serverErrorDetail =
        data?.error ||
        `HTTP ${res.status} (${res.statusText || 'Request failed'})`;
      console.warn('[GeminiService] /api/chat returned error:', serverErrorDetail);
    } catch (err: any) {
      serverErrorDetail = err?.message || 'Network request to /api/chat failed';
      console.warn('[GeminiService] Server /api/chat error:', err);
    }

    // Deterministic ranked directory fallback using verified admin-created places & real reviews
    const q = question.toLowerCase();
    const isRecommendationQuery =
      /\b(best|top|recommend|suggest|where|visit|eat|food|cafe|restaurant|stay|hotel|homestay|attraction|farm|place|places|rating|ratings|review|reviews|highest|popular|listed|new|directory|masjid|surau|mosque|prayer|terbaik|cadang|cadangan|makan|lawat|tempat|penginapan|ulasan|penarafan)\b/i.test(
        q
      );

    if (isRecommendationQuery) {
      const ranked = rankDirectoryPlaces(directoryPlaces, options?.reviewsResolver);
      if (ranked.length === 0) {
        return {
          text:
            language === 'bm'
              ? 'Buat masa ini tiada tempat yang telah ditambah oleh pentadbir dalam Direktori CamGo lagi. Sila semak semula selepas entri baharu ditambah.'
              : 'There are currently no admin-added places in the CamGo Directory yet. Please check back once verified listings are published.',
          source: 'directory_ranker',
          webSearchUsed: false,
          toolsUsed: ['firebase_directory'],
          error: serverErrorDetail,
        };
      }

      const categoryFilter = (() => {
        if (/\b(masjid|surau|mosque|prayer|solat)\b/i.test(q)) {
          return (p: Place) =>
            p.category === 'masjid_surau' ||
            p.subCategory === 'masjid_surau' ||
            p.subCategory === 'jumaat_masjid' ||
            p.subCategory === 'other_surau' ||
            /\b(masjid|surau|mosque|musolla)\b/i.test(`${p.name} ${p.description}`);
        }
        if (/\b(eat|food|cafe|restaurant|dining|makan|kafe|restoran)\b/i.test(q)) {
          return (p: Place) =>
            p.category === 'food' ||
            /\b(food|dining|cafe|restaurant|bakery|steamboat|tea|eat|makan|kafe|restoran|fb_)\b/i.test(
              `${p.subCategory} ${p.name} ${p.description}`
            );
        }
        if (/\b(stay|hotel|homestay|resort|chalet|penginapan)\b/i.test(q)) {
          return (p: Place) =>
            p.category === 'accommodation' ||
            /\b(hotel|homestay|resort|chalet|stay|villa|inn|apartment|guesthouse|camping)\b/i.test(
              `${p.subCategory} ${p.name}`
            );
        }
        if (/\b(farm|strawberry|tea|garden|visit|attraction|lawat|tarikan)\b/i.test(q)) {
          return (p: Place) =>
            p.category === 'attraction' ||
            p.category === 'travel_tourism' ||
            p.subCategory === 'agrotourism_farms' ||
            p.subCategory === 'agritourism_plantations' ||
            p.subCategory === 'attractions_sightseeing' ||
            p.subCategory === 'outdoor_adventure' ||
            p.subCategory === 'floral_sanctuary' ||
            p.subCategory === 'culture_history';
        }
        return null;
      })();

      const matching = categoryFilter ? ranked.filter((item) => categoryFilter(item.place)) : ranked;
      const listToUse = matching.slice(0, 8);

      if (listToUse.length === 0) {
        return {
          text:
            language === 'bm'
              ? 'Tiada tempat yang sepadan ditemui dalam Direktori CamGo buat masa ini.'
              : 'No matching admin-listed places were found in the CamGo Directory for that request yet.',
          source: 'directory_ranker',
          webSearchUsed: false,
          toolsUsed: ['firebase_directory'],
          error: serverErrorDetail,
        };
      }

      const lines = listToUse.map(({ place, stats }, idx) => {
        const highlight =
          stats.highlights.length > 0
            ? stats.highlights[0]
            : stats.reviewsCount === 0
              ? language === 'bm'
                ? 'Baru disenaraikan — belum ada ulasan pengguna yang disahkan lagi.'
                : 'Newly listed in the CamGo Directory — no verified user reviews submitted yet.'
              : `${place.township || 'Cameron Highlands'} · ${place.subCategory || place.category}.`;

        if (stats.reviewsCount === 0) {
          return `${idx + 1}. **${place.name}** — Newly Listed (0 reviews)\n   - *Highlight:* ${highlight}`;
        }

        const confidenceNote =
          stats.confidenceLabel === 'Low Review Count' ? ' · Low Review Count' : '';
        const reviewWord = stats.reviewsCount === 1 ? 'review' : 'reviews';
        return `${idx + 1}. **${place.name}** — ⭐ ${stats.averageRating.toFixed(1)}/5 (${stats.reviewsCount} ${reviewWord}${confidenceNote})\n   - *Highlight:* ${highlight}`;
      });

      const intro =
        language === 'bm'
          ? 'Berikut ialah cadangan teratas daripada Direktori CamGo (disusun mengikut Skor Berwajaran: purata bintang, jumlah ulasan & ulasan terkini):'
          : 'Here are the top matching places from the CamGo Directory (ranked by Weighted Score factoring average rating, review volume, and recency):';

      return {
        text: `${intro}\n\n${lines.join('\n\n')}`,
        source: 'directory_ranker',
        webSearchUsed: false,
        toolsUsed: ['firebase_directory'],
        error: serverErrorDetail,
      };
    }

    // Knowledge Engine Fallback when a local directory answer matches (emergency hotlines, tickets)
    const siteSearch = searchCamgoWebsite(question, language);
    if (siteSearch.found && siteSearch.response) {
      return {
        text: siteSearch.response,
        source: 'knowledge_engine',
        webSearchUsed: false,
        toolsUsed: ['firebase_directory'],
        error: serverErrorDetail,
      };
    }

    const diagnosticLabel = serverErrorDetail || 'Unknown API failure';
    return {
      text:
        language === 'bm'
          ? `Perkhidmatan AI tidak dapat menjawab buat masa ini (${diagnosticLabel}).`
          : `AI service could not complete this request (${diagnosticLabel}).`,
      source: 'error_diagnostic',
      webSearchUsed: false,
      toolsUsed: ['firebase_directory'],
      error: diagnosticLabel,
    };
  }

  /**
   * AI Spatial Intent Extraction
   */
  public async parseSpatialIntent(userInput: string) {
    try {
      const response = await fetch('/api/ai/extract-spatial-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userInput }),
      });
      if (response.ok && (response.headers.get('content-type') || '').includes('application/json')) {
        return await response.json();
      }
    } catch (err) {
      console.warn('[GeminiService] Spatial intent extraction error:', err);
    }
    return null;
  }

  /**
   * Smart Highland Itinerary Generator (Microclimate + Spine + Pasar Malam + Rain-Pivot + Corridor Hazards)
   */
  public async generateSmartItinerary(params: {
    startDate: string;
    numDays: number;
    entryCorridor: import('../types').CorridorGateway;
    exitCorridor: import('../types').CorridorGateway;
    departureTime: string;
    travelerMode: import('../types').TravelerMode;
    weatherSummary: string;
    activeHazards: Array<{
      title: string;
      corridor: string;
      severity: string;
      delayMinutes?: number;
      alternativeRoute?: string;
      status?: string;
    }>;
    liveTrafficAlerts?: Array<{
      roadName?: string;
      route?: string;
      location?: string;
      status?: string;
      delayMinutes?: number;
      message?: string;
      alternativeRoute?: string;
    }>;
    places: Place[];
  }): Promise<{
    plan: ItineraryPlan;
    source: 'ai' | 'offline_engine';
    model?: string;
  }> {
    const {
      buildDeterministicSmartItinerary,
      enforceHighlandDomainRules,
      TOWN_COORDS_LOOKUP,
    } = await import('../utils/highlandItineraryEngine');

    const condensedPlaces = params.places.slice(0, 36).map((p) => ({
      name: p.name,
      township: p.township,
      category: p.subCategory || p.category,
      coordinates: p.coordinates,
      elevation: p.elevation,
    }));

    try {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        const response = await fetch('/api/ai/generate-itinerary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...params,
            places: condensedPlaces,
          }),
        });

        const ct = (response.headers.get('content-type') || '').toLowerCase();
        if (response.ok && ct.includes('application/json')) {
          const data = await response.json();
          if (data?.ok && data?.plan && Array.isArray(data.plan.days) && data.plan.days.length > 0) {
            const sanitizedDays = data.plan.days.map((d: any, dayIdx: number) => ({
              dayNumber: Number(d.dayNumber) || dayIdx + 1,
              title: String(d.title || `Day ${dayIdx + 1}`),
              date: typeof d.date === 'string' ? d.date : undefined,
              activities: Array.isArray(d.activities)
                ? d.activities.map((a: any, actIdx: number) => {
                    const town = (a.township in TOWN_COORDS_LOOKUP
                      ? a.township
                      : 'Tanah Rata') as import('../types').Township;
                    const fallbackCoord = TOWN_COORDS_LOOKUP[town];
                    const lat = Number(a?.coordinates?.lat);
                    const lng = Number(a?.coordinates?.lng);
                    const matchedPlace = params.places.find(
                      (p) => p.name.toLowerCase() === String(a.title || '').toLowerCase()
                    );
                    return {
                      id: `act-${Date.now()}-${dayIdx}-${actIdx}-${Math.random().toString(36).slice(2, 6)}`,
                      placeId: matchedPlace?.id,
                      title: String(a.title || 'Highland Stop'),
                      township: town,
                      timeSlot: String(a.timeSlot || '09:00 AM'),
                      coordinates: {
                        lat: Number.isFinite(lat) && lat > 4.0 && lat < 4.8 ? lat : matchedPlace?.coordinates?.lat || fallbackCoord.lat,
                        lng: Number.isFinite(lng) && lng > 101.0 && lng < 101.8 ? lng : matchedPlace?.coordinates?.lng || fallbackCoord.lng,
                      },
                      elevation: a.elevation || matchedPlace?.elevation,
                      imageUrl: matchedPlace?.imageUrl,
                      estimatedCost: Number.isFinite(Number(a.estimatedCost)) ? Number(a.estimatedCost) : 20,
                      openingHours: typeof a.openingHours === 'string' ? a.openingHours : undefined,
                      isOutdoor: typeof a.isOutdoor === 'boolean' ? a.isOutdoor : undefined,
                      isHighElevationTrail:
                        typeof a.isHighElevationTrail === 'boolean' ? a.isHighElevationTrail : undefined,
                      notes: typeof a.notes === 'string' ? a.notes : undefined,
                      rainyDayAlternative: a.rainyDayAlternative?.title
                        ? {
                            title: String(a.rainyDayAlternative.title),
                            township: (a.rainyDayAlternative.township in TOWN_COORDS_LOOKUP
                              ? a.rainyDayAlternative.township
                              : town) as import('../types').Township,
                            coordinates: a.rainyDayAlternative.coordinates?.lat
                              ? a.rainyDayAlternative.coordinates
                              : TOWN_COORDS_LOOKUP[town],
                            estimatedCost: Number(a.rainyDayAlternative.estimatedCost) || 15,
                            openingHours: a.rainyDayAlternative.openingHours || '09:00 AM – 05:30 PM',
                            reason: String(a.rainyDayAlternative.reason || 'Sheltered indoor alternative'),
                          }
                        : undefined,
                    };
                  })
                : [],
            }));

            const enforced = enforceHighlandDomainRules(sanitizedDays, {
              startDate: params.startDate,
              entryCorridor: params.entryCorridor,
              exitCorridor: params.exitCorridor,
              departureTime: params.departureTime,
              travelerMode: params.travelerMode,
              activeHazards: params.activeHazards,
              liveTrafficAlerts: params.liveTrafficAlerts,
            });

            const aiDisruptions: NonNullable<ItineraryPlan['disruptionAdvisories']> = Array.isArray(
              data.plan.disruptionAdvisories
            )
              ? data.plan.disruptionAdvisories
                  .filter((item: any) => item?.incidentTitle && item?.saferAlternativeRoute)
                  .map((item: any) => ({
                    corridor: String(item.corridor || 'Cameron Highlands Corridor'),
                    incidentTitle: String(item.incidentTitle),
                    severity:
                      item.severity === 'critical'
                        ? 'critical'
                        : item.severity === 'high'
                          ? 'high'
                          : 'moderate',
                    delayEstimate: String(item.delayEstimate || '+20–35 mins est. delay'),
                    saferAlternativeRoute: String(item.saferAlternativeRoute),
                    saferAlternativeAttraction: item.saferAlternativeAttraction
                      ? String(item.saferAlternativeAttraction)
                      : undefined,
                    advisoryText: String(
                      item.advisoryText || `${item.incidentTitle} (${item.delayEstimate || 'Delay likely'}).`
                    ),
                  }))
              : [];

            const mergedDisruptions = [...aiDisruptions];
            enforced.disruptionAdvisories.forEach((d) => {
              const dup = mergedDisruptions.some(
                (existing) =>
                  existing.corridor.toLowerCase() === d.corridor.toLowerCase() ||
                  existing.incidentTitle.toLowerCase().slice(0, 24) === d.incidentTitle.toLowerCase().slice(0, 24)
              );
              if (!dup) mergedDisruptions.push(d);
            });

            return {
              plan: {
                id: `itinerary-ai-${Date.now()}`,
                title: String(data.plan.title || 'CamGo Smart Highland Itinerary'),
                days: enforced.days,
                updatedAt: new Date().toISOString(),
                budget: 250 * params.numDays,
                currency: 'MYR',
                startDate: params.startDate,
                numDays: params.numDays,
                travelerMode: params.travelerMode,
                entryCorridor: params.entryCorridor,
                exitCorridor: params.exitCorridor,
                departureTime: params.departureTime,
                safetyAdvisories: enforced.safetyAdvisories,
                disruptionAdvisories: mergedDisruptions,
              },
              source: 'ai',
              model: data.model,
            };
          }
        }
      }
    } catch (err) {
      console.warn('[GeminiService] AI itinerary generation fell back to highland domain engine:', err);
    }

    const fallbackPlan = buildDeterministicSmartItinerary(params);
    return {
      plan: fallbackPlan,
      source: 'offline_engine',
    };
  }
}

export const geminiService = new GeminiHighlandService();
