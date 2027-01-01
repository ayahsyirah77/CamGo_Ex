/**
 * QA Demo Trail Sessions & Replay Fixtures (Strictly Admin-Only, In-Memory Only)
 *
 * Provides realistic sample completed tracks for:
 *  1. Kea Farm -> Corina
 *  2. Corina -> Kea Farm
 *  3. Kea Farm -> Tanah Rata
 *
 * Never written into production Firestore collections unless an admin explicitly
 * triggers an action; toggling simulation inside TrailMonitorDashboard keeps
 * production hiker records 100% clean.
 */

import { TrailSafetySession } from './trailSafetyService';
import type { TrailMotionEventRecord, TrailPingRecord } from './trailTrackingStore';

export interface DemoArchiveTrackBundle {
  session: TrailSafetySession;
  pings: TrailPingRecord[];
  motionEvents: TrailMotionEventRecord[];
}

function buildInterpolatedWaypoints(
  coords: [number, number][],
  alts: number[],
  startMs: number,
  stepSec: number,
  opts?: { gapAtIndex?: number; gapExtraSec?: number; weakAtIndex?: number }
): {
  breadcrumbs: NonNullable<TrailSafetySession['breadcrumbs']>;
  pings: TrailPingRecord[];
} {
  const breadcrumbs: NonNullable<TrailSafetySession['breadcrumbs']> = [];
  const pings: TrailPingRecord[] = [];
  let cursorMs = startMs;

  for (let i = 0; i < coords.length; i += 1) {
    if (opts?.gapAtIndex === i && opts.gapExtraSec) {
      cursorMs += opts.gapExtraSec * 1000;
    } else if (i > 0) {
      cursorMs += stepSec * 1000;
    }

    const [lat, lng] = coords[i];
    const alt = alts[i] ?? alts[alts.length - 1] ?? 1500;
    const isWeak = opts?.weakAtIndex === i;
    const acc = isWeak ? 68 : 10 + (i % 4) * 3;
    const speed = i === 0 || i === coords.length - 1 ? 0.8 : 1.15;
    const prev = i > 0 ? coords[i - 1] : null;
    const heading = prev
      ? Math.round(((Math.atan2(lng - prev[1], lat - prev[0]) * 180) / Math.PI + 360) % 360)
      : 0;
    const iso = new Date(cursorMs).toISOString();

    breadcrumbs.push({
      lat,
      lng,
      altitude: alt,
      accuracy: acc,
      timestamp: iso,
      time: new Date(cursorMs).toLocaleTimeString('en-MY', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      ...(opts?.gapAtIndex === i ? { segmentBreak: true, note: 'Signal recovered after offline gap' } : {}),
    });

    pings.push({
      id: `demo-ping-${startMs.toString(36)}-${i}`,
      sessionId: '',
      lat,
      lng,
      accuracy: acc,
      altitude: alt,
      speed,
      heading,
      recordedAt: iso,
      recordedAtMs: cursorMs,
      source: opts?.gapAtIndex === i ? 'cached' : 'gps',
      batteryPercent: Math.max(48, 92 - i * 4),
      isOnline: opts?.gapAtIndex !== i,
    });
  }

  return { breadcrumbs, pings };
}

export function buildAdminDemoArchiveBundles(nowMs: number = Date.now()): DemoArchiveTrackBundle[] {
  const oneDayMs = 24 * 60 * 60 * 1000;

  // 1. Kea Farm -> Corina (includes simulated weak signal + offline gap + extreme slip alert)
  const kfCorinaStart = nowMs - 2 * oneDayMs - 40 * 60 * 1000;
  const kfCorinaCoords: [number, number][] = [
    [4.5041, 101.4073],
    [4.5068, 101.4136],
    [4.5094, 101.4192],
    [4.5126, 101.4258],
    [4.5201, 101.4234],
    [4.5278, 101.4216],
    [4.5361, 101.4201],
    [4.5442, 101.4188],
    [4.5512, 101.4179],
    [4.5579, 101.4172],
  ];
  const kfCorinaAlts = [1615, 1580, 1535, 1490, 1475, 1460, 1448, 1435, 1428, 1420];
  const kfCorinaTrack = buildInterpolatedWaypoints(kfCorinaCoords, kfCorinaAlts, kfCorinaStart, 180, {
    gapAtIndex: 5,
    gapExtraSec: 420,
    weakAtIndex: 4,
  });
  const kfCorinaId = 'demo-qa-kea-farm-corina';
  kfCorinaTrack.pings.forEach((p) => {
    p.sessionId = kfCorinaId;
  });
  const kfCorinaEndIso = kfCorinaTrack.breadcrumbs[kfCorinaTrack.breadcrumbs.length - 1].timestamp;
  const kfCorinaArrivalPt = kfCorinaTrack.breadcrumbs[kfCorinaTrack.breadcrumbs.length - 2];

  const kfCorinaEvents: TrailMotionEventRecord[] = [
    {
      id: 'demo-ev-slip-1',
      sessionId: kfCorinaId,
      type: 'extreme_slip',
      magnitude: 17.8,
      timestamp: kfCorinaTrack.breadcrumbs[3].timestamp,
      timestampMs: Date.parse(kfCorinaTrack.breadcrumbs[3].timestamp),
      acked: true,
      lat: kfCorinaTrack.breadcrumbs[3].lat,
      lng: kfCorinaTrack.breadcrumbs[3].lng,
      note: 'QA Demo: Wet roadside slip near Tringkap junction (acknowledged)',
    },
    {
      id: 'demo-ev-resumed-1',
      sessionId: kfCorinaId,
      type: 'resumed',
      magnitude: 1.4,
      timestamp: kfCorinaTrack.breadcrumbs[4].timestamp,
      timestampMs: Date.parse(kfCorinaTrack.breadcrumbs[4].timestamp),
      acked: true,
      lat: kfCorinaTrack.breadcrumbs[4].lat,
      lng: kfCorinaTrack.breadcrumbs[4].lng,
      note: 'QA Demo: Movement resumed normally',
    },
  ];

  // 2. Corina -> Kea Farm (Clean southbound return, zero incidents)
  const corinaKfStart = nowMs - 1 * oneDayMs - 30 * 60 * 1000;
  const corinaKfCoords: [number, number][] = [
    [4.5579, 101.4172],
    [4.5512, 101.4179],
    [4.5442, 101.4188],
    [4.5361, 101.4201],
    [4.5278, 101.4216],
    [4.5201, 101.4234],
    [4.5126, 101.4258],
    [4.5094, 101.4192],
    [4.5041, 101.4073],
  ];
  const corinaKfAlts = [1420, 1428, 1435, 1448, 1460, 1475, 1490, 1540, 1615];
  const corinaKfTrack = buildInterpolatedWaypoints(corinaKfCoords, corinaKfAlts, corinaKfStart, 175);
  const corinaKfId = 'demo-qa-corina-kea-farm';
  corinaKfTrack.pings.forEach((p) => {
    p.sessionId = corinaKfId;
  });
  const corinaKfEndIso = corinaKfTrack.breadcrumbs[corinaKfTrack.breadcrumbs.length - 1].timestamp;

  // 3. Kea Farm -> Tanah Rata (Simulated 5-min inactivity prompt + safe checkout)
  const kfTrStart = nowMs - 4 * 60 * 60 * 1000;
  const kfTrCoords: [number, number][] = [
    [4.5041, 101.4073],
    [4.5011, 101.3996],
    [4.4962, 101.3931],
    [4.4926, 101.3879],
    [4.4872, 101.3851],
    [4.4828, 101.3832],
    [4.4774, 101.3802],
    [4.4718, 101.3766],
  ];
  const kfTrAlts = [1615, 1595, 1572, 1550, 1518, 1495, 1465, 1440];
  const kfTrTrack = buildInterpolatedWaypoints(kfTrCoords, kfTrAlts, kfTrStart, 150);
  const kfTrId = 'demo-qa-kea-farm-tanah-rata';
  kfTrTrack.pings.forEach((p) => {
    p.sessionId = kfTrId;
  });
  const kfTrEndIso = kfTrTrack.breadcrumbs[kfTrTrack.breadcrumbs.length - 1].timestamp;

  const kfTrEvents: TrailMotionEventRecord[] = [
    {
      id: 'demo-ev-inact-1',
      sessionId: kfTrId,
      type: 'inactivity_prompt',
      magnitude: 0,
      timestamp: kfTrTrack.breadcrumbs[3].timestamp,
      timestampMs: Date.parse(kfTrTrack.breadcrumbs[3].timestamp),
      acked: true,
      lat: kfTrTrack.breadcrumbs[3].lat,
      lng: kfTrTrack.breadcrumbs[3].lng,
      note: 'QA Demo: 5-minute check-in prompt answered "I\'m Okay"',
    },
  ];

  return [
    {
      session: {
        id: kfCorinaId,
        uid: 'demo-qa-admin',
        trackingToken: 'demo-qa-token-kf-corina',
        userEmail: 'qa-demo@camgo.local',
        coordSource: 'live_gps',
        hikerName: 'QA Demo · Amirul (Lead)',
        hikerPhone: '+60120000101',
        trailId: 'admin-demo-kea-farm-corina',
        trailName: '[Admin Demo] Kea Farm to Corina (Kampung Raja)',
        groupSize: 2,
        emergencyContactName: 'Ops Desk QA',
        emergencyContact: '+60120000999',
        emergencyContactPhone: '+60120000999',
        expectedHours: 1,
        status: 'completed',
        isActive: false,
        startedAt: new Date(kfCorinaStart).toISOString(),
        expectedReturnAt: new Date(kfCorinaStart + 3600 * 1000).toISOString(),
        currentEta: new Date(kfCorinaStart + 30 * 60 * 1000).toISOString(),
        checkedOutAt: kfCorinaEndIso,
        completedAt: kfCorinaEndIso,
        updatedAt: kfCorinaEndIso,
        lastUpdatedAt: kfCorinaEndIso,
        lastPingAt: kfCorinaEndIso,
        lastKnownLat: 4.5579,
        lastKnownLng: 101.4172,
        lastKnownCoords: '4.557900, 101.417200',
        currentAltitude: 1420,
        totalDistanceMeters: 8800,
        elevationGainM: 120,
        elapsedRecordingSec: Math.round((Date.parse(kfCorinaEndIso) - kfCorinaStart) / 1000),
        breadcrumbs: kfCorinaTrack.breadcrumbs,
        telemetry: {
          batteryPercent: 58,
          isCharging: false,
          batterySupported: true,
          isOnline: true,
          connectionType: 'cellular',
          effectiveType: '4g',
          downlinkMbps: 12,
          rttMs: 65,
          signalLevel: 'strong',
          signalLabel: '4G (QA Demo)',
          signalLabelBm: '4G (Demo QA)',
          signalBars: 3,
          gpsAccuracy: 12,
          updatedAt: kfCorinaEndIso,
        },
        arrivalRecord: {
          lat: kfCorinaArrivalPt.lat,
          lng: kfCorinaArrivalPt.lng,
          altitude: kfCorinaArrivalPt.altitude,
          accuracy: 12,
          arrivedAt: kfCorinaArrivalPt.timestamp,
          destinationName: 'Taman Desa Corina',
          outboundPingCount: kfCorinaTrack.breadcrumbs.length - 1,
          outboundDistanceMeters: 8200,
          outboundTrack: kfCorinaTrack.breadcrumbs.slice(0, -1),
        },
        checkoutBeacon: {
          lat: 4.5579,
          lng: 101.4172,
          altitude: 1420,
          accuracy: 10,
          batteryPercent: 58,
          isOnline: true,
          status: 'safe_checkout',
          recordedAt: kfCorinaEndIso,
        },
        alertFlags: {
          hardDrop: false,
          extremeSlip: true,
          preAlert: false,
          inactivityPrompt: false,
          offTrail: false,
          weakSignal: true,
          offlineCritical: false,
        },
      },
      pings: kfCorinaTrack.pings,
      motionEvents: kfCorinaEvents,
    },
    {
      session: {
        id: corinaKfId,
        uid: 'demo-qa-admin',
        trackingToken: 'demo-qa-token-corina-kf',
        userEmail: 'qa-demo@camgo.local',
        coordSource: 'live_gps',
        hikerName: 'QA Demo · Siti Nur',
        hikerPhone: '+60120000102',
        trailId: 'admin-demo-corina-kea-farm',
        trailName: '[Admin Demo] Corina to Kea Farm',
        groupSize: 1,
        emergencyContactName: 'Ops Desk QA',
        emergencyContact: '+60120000999',
        emergencyContactPhone: '+60120000999',
        expectedHours: 1,
        status: 'completed',
        isActive: false,
        startedAt: new Date(corinaKfStart).toISOString(),
        expectedReturnAt: new Date(corinaKfStart + 3600 * 1000).toISOString(),
        returnEta: new Date(corinaKfStart + 25 * 60 * 1000).toISOString(),
        checkedOutAt: corinaKfEndIso,
        completedAt: corinaKfEndIso,
        updatedAt: corinaKfEndIso,
        lastUpdatedAt: corinaKfEndIso,
        lastPingAt: corinaKfEndIso,
        lastKnownLat: 4.5041,
        lastKnownLng: 101.4073,
        lastKnownCoords: '4.504100, 101.407300',
        currentAltitude: 1615,
        totalDistanceMeters: 8800,
        elevationGainM: 215,
        elapsedRecordingSec: Math.round((Date.parse(corinaKfEndIso) - corinaKfStart) / 1000),
        breadcrumbs: corinaKfTrack.breadcrumbs,
        telemetry: {
          batteryPercent: 74,
          isCharging: false,
          batterySupported: true,
          isOnline: true,
          connectionType: 'cellular',
          effectiveType: '4g',
          downlinkMbps: 18,
          rttMs: 48,
          signalLevel: 'strong',
          signalLabel: '4G Strong (QA Demo)',
          signalLabelBm: '4G Kuat (Demo QA)',
          signalBars: 4,
          gpsAccuracy: 10,
          updatedAt: corinaKfEndIso,
        },
        arrivalRecord: {
          lat: 4.5041,
          lng: 101.4073,
          altitude: 1615,
          accuracy: 10,
          arrivedAt: corinaKfEndIso,
          destinationName: 'Kea Farm Market',
          outboundPingCount: corinaKfTrack.breadcrumbs.length,
          outboundDistanceMeters: 8800,
          outboundTrack: corinaKfTrack.breadcrumbs,
        },
        checkoutBeacon: {
          lat: 4.5041,
          lng: 101.4073,
          altitude: 1615,
          accuracy: 9,
          batteryPercent: 74,
          isOnline: true,
          status: 'safe_checkout',
          recordedAt: corinaKfEndIso,
        },
      },
      pings: corinaKfTrack.pings,
      motionEvents: [],
    },
    {
      session: {
        id: kfTrId,
        uid: 'demo-qa-admin',
        trackingToken: 'demo-qa-token-kf-tr',
        userEmail: 'qa-demo@camgo.local',
        coordSource: 'live_gps',
        hikerName: 'QA Demo · Raj Kumar',
        hikerPhone: '+60120000103',
        trailId: 'admin-demo-kea-farm-tanah-rata',
        trailName: '[Admin Demo] Kea Farm to Tanah Rata',
        groupSize: 3,
        emergencyContactName: 'Ops Desk QA',
        emergencyContact: '+60120000999',
        emergencyContactPhone: '+60120000999',
        expectedHours: 1,
        status: 'completed',
        isActive: false,
        startedAt: new Date(kfTrStart).toISOString(),
        expectedReturnAt: new Date(kfTrStart + 3600 * 1000).toISOString(),
        currentEta: new Date(kfTrStart + 20 * 60 * 1000).toISOString(),
        checkedOutAt: kfTrEndIso,
        completedAt: kfTrEndIso,
        updatedAt: kfTrEndIso,
        lastUpdatedAt: kfTrEndIso,
        lastPingAt: kfTrEndIso,
        lastKnownLat: 4.4718,
        lastKnownLng: 101.3766,
        lastKnownCoords: '4.471800, 101.376600',
        currentAltitude: 1440,
        totalDistanceMeters: 6400,
        elevationGainM: 85,
        elapsedRecordingSec: Math.round((Date.parse(kfTrEndIso) - kfTrStart) / 1000),
        breadcrumbs: kfTrTrack.breadcrumbs,
        telemetry: {
          batteryPercent: 66,
          isCharging: false,
          batterySupported: true,
          isOnline: true,
          connectionType: 'cellular',
          effectiveType: '4g',
          downlinkMbps: 15,
          rttMs: 52,
          signalLevel: 'strong',
          signalLabel: '4G (QA Demo)',
          signalLabelBm: '4G (Demo QA)',
          signalBars: 3,
          gpsAccuracy: 11,
          updatedAt: kfTrEndIso,
        },
        arrivalRecord: {
          lat: 4.4718,
          lng: 101.3766,
          altitude: 1440,
          accuracy: 11,
          arrivedAt: kfTrEndIso,
          destinationName: 'Tanah Rata Town Center',
          outboundPingCount: kfTrTrack.breadcrumbs.length,
          outboundDistanceMeters: 6400,
          outboundTrack: kfTrTrack.breadcrumbs,
        },
        checkoutBeacon: {
          lat: 4.4718,
          lng: 101.3766,
          altitude: 1440,
          accuracy: 10,
          batteryPercent: 66,
          isOnline: true,
          status: 'safe_checkout',
          recordedAt: kfTrEndIso,
        },
        alertFlags: {
          hardDrop: false,
          extremeSlip: false,
          preAlert: false,
          inactivityPrompt: true,
          offTrail: false,
          weakSignal: false,
          offlineCritical: false,
        },
      },
      pings: kfTrTrack.pings,
      motionEvents: kfTrEvents,
    },
  ];
}
