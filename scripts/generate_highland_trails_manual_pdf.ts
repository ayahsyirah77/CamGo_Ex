import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';

interface FeatureRow {
  feature: string;
  purpose: string;
  offline: string;
  access: string;
}

const FEATURE_DIRECTORY: FeatureRow[] = [
  {
    feature: '01. Quick Trail Check-In (Free Safety Net)',
    purpose:
      'Registers hiker name, party size, trail route, emergency contact, and expected return duration in Guest Mode without requiring account login.',
    offline: 'Full (IndexedDB outbox auto-syncs on signal)',
    access: 'Entry Form -> Start Safe Check-In',
  },
  {
    feature: '02. Live Footprint Tracker Link',
    purpose:
      'Streams real-time hiker pin, altitude, device battery, signal bars, and breadcrumb trail to emergency contacts and CamGo Admin.',
    offline: 'Queued locally; pushes immediately on reconnect',
    access: 'Share Card (WhatsApp / SMS / Copy Link)',
  },
  {
    feature: '03. Interactive Topographic Map & Tile Cache',
    purpose:
      'Displays terrain contours, trailhead/peak markers, verified GPX paths, and lets hikers pre-cache map tiles before entering canopy cover.',
    offline: 'Full (CacheStorage tile cache + local GeoJSON)',
    access: 'Trail Map Canvas -> Tools -> Cache Map',
  },
  {
    feature: '04. GPS Breadcrumb Recorder & Quick Ping',
    purpose:
      'Drops movement waypoints every 8m when recording (25m passive while checked in) plus manual checkpoint pins at junctions or summits.',
    offline: 'Full (localStorage Black Box + IndexedDB)',
    access: 'HUD Bar -> Record & Quick Ping Now',
  },
  {
    feature: '05. Off-Route Geofence Alert',
    purpose:
      'Monitors perpendicular distance from the trail centerline and fires a directional bearing warning + chime if drift exceeds 45m for 2 consecutive readings.',
    offline: '100% Client-Side (Zero external API)',
    access: 'Automatic while Record is active',
  },
  {
    feature: '06. Retrace My Steps (Backtrack HUD)',
    purpose:
      'Reverses recorded breadcrumbs and rotates a live relative arrow pointing toward each sequential return waypoint back to the trailhead.',
    offline: '100% Client-Side (GPS + Magnetometer)',
    access: 'Tools -> Retrace My Steps (or Off-Route banner)',
  },
  {
    feature: '07. Turn-Around & Sunset Countdown',
    purpose:
      'Calculates safe latest turn-around clock before MYT dusk using remaining trailhead distance and vertical drop, chiming 30 minutes prior.',
    offline: '100% Offline (Cached daily MYT sunset)',
    access: 'Centered Telemetry Strip below HUD',
  },
  {
    feature: '08. Black Box OLED Survival Mode',
    purpose:
      'Switches UI to pure #000000 black, pauses map rendering, drops GPS polling to 90s intervals, and keeps Decimal/DMS coords + ICE medical card + SOS visible.',
    offline: '100% Offline (Auto-prompts below 15% battery)',
    access: 'Tools -> Survival Mode / Low-battery banner',
  },
  {
    feature: '09. One-Tap Smart SOS & Offline Outbox',
    purpose:
      'Dispatches emergency WhatsApp, native SMS, and backend alerts with live GPS precision, medical profile, and party telemetry.',
    offline: 'Queues in IndexedDB & triggers native SMS app',
    access: 'HUD Bar -> SOS / Survival Mode -> SOS',
  },
  {
    feature: '10. Overdue Check-Out & 5-Min Start Failsafes',
    purpose:
      'Automatically escalates missed check-out deadlines and reminds or notifies emergency contacts 5 minutes after starting a recorded trek.',
    offline: 'Prepares local SMS/WhatsApp payload + server relay',
    access: 'Automatic countdown monitor loop (1s tick)',
  },
  {
    feature: '11. Live Trail Compass (Dual Sensor)',
    purpose:
      'Renders a damped 360-degree compass rose from device magnetometer with automatic fallback to GPS movement course bearing.',
    offline: '100% Hardware / Client-Side',
    access: 'Map Top-Right Compass -> Tools -> Compass Dial',
  },
  {
    feature: '12. Dual-Mode Emergency Torch',
    purpose:
      'Engages hardware rear LED flashlight via MediaDevices constraints, falling back cleanly to a full-brightness white screen overlay.',
    offline: '100% Hardware / Client-Side',
    access: 'Tools -> Phone Torch',
  },
  {
    feature: '13. Sunrise, Sunset & Microclimate Advisory',
    purpose:
      'Displays Cameron Highlands MYT sunrise/sunset clocks, temperature, wind speed, rain risk severity, and trail condition warnings.',
    offline: 'Cached local forecast & sunset fallback',
    access: 'Tools -> Weather & Sun / Turn-Around strip',
  },
  {
    feature: '14. HSK Forestry Permit & MGP Guide Brief',
    purpose:
      'Summarizes Permanent Forest Reserve regulations (1:7 MGP guide ratio, ~60 daily quota) and links to registered guide booking.',
    offline: 'Built-in reference (external link needs data)',
    access: 'Check-In Form -> Permit HSK & MGP Capsule',
  },
];

const GETTING_STARTED_STEPS = [
  {
    num: 'STEP 01',
    title: 'Pre-Download Tiles & Verify Permits Before Departure',
    body:
      'Open Highland Trails while connected to stable 4G in town (Tanah Rata, Brinchang, or Simpang Pulai). Check the HSK Forestry Permit & Malim Gunung (MGP) requirements inside the check-in panel—mandatory for Gunung Irau, Gunung Siku, and jungle summits—and pre-cache map tiles via Tools -> Cache Map.',
  },
  {
    num: 'STEP 02',
    title: 'Complete the 30-Second Quick Trail Check-In',
    body:
      'Select your route under "Select Your Trail *" (or an [Admin Test] road route to verify live tracking). Expected Return Hours auto-fills from the route profile. Enter Hiker Name, Party Size, Emergency Contact Name, and Phone Number, then tap Start Safe Check-In.',
  },
  {
    num: 'STEP 03',
    title: 'Share Your Live Footprint Link Immediately',
    body:
      'Once the map unlocks, send the generated safety link via WhatsApp, SMS, or Copy Link. Anyone holding that token-protected URL (plus CamGo Admin) can monitor your live GPS beacon, elevation, battery level, and recorded breadcrumbs on an auto-following map.',
  },
  {
    num: 'STEP 04',
    title: 'Record Movement & Drop Quick Ping Checkpoints',
    body:
      'Tap Record on the map HUD to keep the screen awake and record high-resolution breadcrumbs every 8 meters (passive safety breadcrumbs also save every 25m after check-in). Tap Quick Ping Now at junctions, ridges, or summits to store durable checkpoints.',
  },
  {
    num: 'STEP 05',
    title: 'Use Active Safety Safeguards on the Trail',
    body:
      'Watch the centered Turn-Around By & Sunset strip so you begin descending with a 30-minute dusk margin. If the Off-Route Geofence alerts (>45m drift), follow its compass bearing or tap Retrace My Steps for breadcrumb backtracking. Below 15% battery, activate Black Box OLED Survival Mode.',
  },
  {
    num: 'STEP 06',
    title: 'Check Out Safely to Disarm Overdue Escalation',
    body:
      'Upon reaching the exit road or trailhead, tap "Check-Out / I\'m Safely Out" at the bottom of the map view. This closes your active safety session, disarms the overdue return timer, and clears temporary local session locks.',
  },
];

const SAFETY_GROUPS = [
  {
    index: '01',
    title: 'Forestry Permits & Licensed MGP Ratio',
    points: [
      'Permanent Forest Reserves (HSK) including Gunung Irau, Gunung Siku, Gunung Berembun, and Gunung Brinchang require valid Pahang Forestry permits.',
      'Respect the mandatory 1:7 Malim Gunung Perhutanan (MGP) licensed guide ratio and ~60 daily summit hiker cap.',
      'Declare accurate party size during Quick Trail Check-In so search-and-rescue teams know exact headcount.',
    ],
  },
  {
    index: '02',
    title: 'Mountain Weather & Early Canopy Dusk',
    points: [
      'Cameron Highlands ridges sit between 1,440m and 2,110m ASL; afternoon rain brings rapid windchill, hypothermia risk, and slick peat roots.',
      'Dense mossy forest canopies darken 30-45 minutes before official ~19:05 MYT sunset. Turn around at or before the Turn-Around By indicator.',
      'Carry a dedicated headlamp, waterproof shell, emergency thermal blanket, and whistle even on short 2-hour loops.',
    ],
  },
  {
    index: '03',
    title: 'Power Preservation & Zero-Signal Discipline',
    points: [
      'Deep valleys around Ringlet, Irau, and Blue Valley frequently drop mobile data. Rely on satellite GPS + offline IndexedDB storage, not cloud map loading.',
      'Below 15% battery, switch immediately to Black Box Survival Mode to halt map tile compositing and extend GPS fix life at 90-second intervals.',
      'Complete your Emergency Medical Card (blood type, severe allergies, medications) before starting—Survival Mode renders it high-contrast offline.',
    ],
  },
  {
    index: '04',
    title: 'Off-Route Recovery & Smart SOS Protocol',
    points: [
      'If the Off-Route Geofence triggers (>45m deviation), pause moving forward immediately. Orient with the cardinal bearing or launch Retrace My Steps.',
      'Reserve Smart SOS for genuine strandings, injuries, or medical emergencies; it transmits coordinates, altitude, and telemetry over WhatsApp, SMS, and Admin.',
      'Keep the group together near a clear ridge or opening when awaiting SAR signal handshake, and carry a power bank for cold mountain conditions.',
    ],
  },
];

const ARCHITECTURE_MATRIX = [
  {
    layer: 'Mapping Engine & Vector GeoJSON',
    tools: 'Leaflet 1.9 (L.Map), OpenTopoMap Tiles, OpenStreetMap, GeoJSON FeatureCollection',
    specs:
      'Renders terrain contour tiles (maxZoom: 17), 18 trail/corridor LineString vectors (Trails 1-15 + 3 Admin Test corridors), Point summit markers, animated L.divIcon GPS beacons, and ResizeObserver canvas invalidation.',
  },
  {
    layer: 'Routing, Geofencing & Backtrack',
    tools: 'Haversine (R = 6,371,000m), Forward Spherical Azimuth, Tangent-Plane Projection, Backtrack Queue',
    specs:
      'Haversine gates breadcrumb spacing (8m active / 25m passive / 50m cloud push). Local tangent-plane cos(lat) point-to-segment projection (t in [0,1]) fires >45m alerts after 2 fixes (<=25m reset) + haptic/Web Audio chime. Reversed queue prunes <15m behind and pops targets <=12m.',
  },
  {
    layer: 'Elevation & Turn-Around Solver',
    tools: 'Hardware GPS Altitude, Trail elevationProfile ASL, MYT (UTC+8) Dusk Clock Solver',
    specs:
      'Fuses pos.coords.altitude with stored trail elevation profiles. Anchored to MYT (default 19:05 offline), estimates return minutes via straight-line distance x 1.25 switchback factor at 2.2 km/h + 15 min per 300m descent + 30-min pre-dusk buffer.',
  },
  {
    layer: 'Offline Storage & Hybrid Dispatch',
    tools: 'IndexedDB, CacheStorage, localStorage Black Box, Wake Lock, Battery/Orientation/Torch APIs, Firestore',
    specs:
      'Persists telemetry in IndexedDB (camgo_trail_telemetry_db & backoff-retried offlineSosQueue up to 5 min), caches tiles in camgo-offline-vector-cache-v2, mirrors trails synchronously to localStorage, runs a 12s GPS watchdog, and dispatches via Firestore, WhatsApp, SMS & Twilio.',
  },
];

function buildHighlandTrailsManualPdf(): Promise<void> {
  return new Promise((resolve, reject) => {
    const outputPathPublic = path.join(process.cwd(), 'public', 'highland_trails_manual.pdf');
    const artifactsDir = '/.aistudio/artifacts/brain/d99581ac-10ac-49f6-a7f3-36d5664cd123';
    const outputPathArtifact = path.join(artifactsDir, 'highland_trails_manual.pdf');

    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 54, bottom: 54, left: 54, right: 54 },
      bufferPages: true,
      info: {
        Title: 'Highland Trails — Instruction Manual (CamGo)',
        Author: 'CamGo Cameron Highlands Safety & Trail Operations',
        Subject:
          'Purpose, Getting Started Guide, Feature Directory, Trail Safety Best Practices, and Technical Architecture',
        Keywords:
          'Cameron Highlands, Highland Trails, CamGo, Offline GPS, Geofencing, Backtrack, Survival Mode, Leaflet, IndexedDB',
      },
    });

    const writeStreamPublic = fs.createWriteStream(outputPathPublic);
    writeStreamPublic.on('error', reject);
    doc.pipe(writeStreamPublic);

    const colors = {
      ink: '#0f172a',
      slateDark: '#1e293b',
      slateMuted: '#475569',
      slateLight: '#f8fafc',
      border: '#cbd5e1',
      borderSoft: '#e2e8f0',
      emerald: '#059669',
      emeraldBright: '#10b981',
      emeraldBg: '#ecfdf5',
      emeraldBorder: '#a7f3d0',
      forestBanner: '#06281c',
      amber: '#b45309',
      amberBg: '#fffbeb',
      amberBorder: '#fde68a',
      sky: '#0369a1',
      skyBg: '#f0f9ff',
      skyBorder: '#bae6fd',
      white: '#ffffff',
    };

    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const margin = 54;
    const contentWidth = pageWidth - margin * 2; // 487.28 pt
    const maxBodyY = pageHeight - 64;

    const ensureSpace = (neededHeight: number) => {
      if (doc.y + neededHeight > maxBodyY) {
        doc.addPage();
        doc.y = 58;
      }
    };

    const addChapterBanner = (num: string, title: string, subtitle: string) => {
      doc.addPage();
      const topY = 54;
      doc.roundedRect(margin, topY, contentWidth, 50, 8).fill(colors.ink);
      doc.roundedRect(margin, topY, 6, 50, 3).fill(colors.emeraldBright);

      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor(colors.emeraldBright)
        .text(`SECTION ${num}  •  HIGHLAND TRAILS INSTRUCTION MANUAL`, margin + 18, topY + 10);

      doc
        .font('Helvetica-Bold')
        .fontSize(14.5)
        .fillColor(colors.white)
        .text(title, margin + 18, topY + 24, { width: contentWidth - 28 });

      doc
        .font('Helvetica-Oblique')
        .fontSize(9)
        .fillColor(colors.slateMuted)
        .text(subtitle, margin, topY + 60, { width: contentWidth });

      const ruleY = doc.y + 8;
      doc
        .strokeColor(colors.borderSoft)
        .lineWidth(1)
        .moveTo(margin, ruleY)
        .lineTo(margin + contentWidth, ruleY)
        .stroke();

      doc.y = ruleY + 14;
    };

    const addCallout = (
      tone: 'emerald' | 'amber' | 'sky',
      title: string,
      body: string
    ) => {
      const palette =
        tone === 'emerald'
          ? { bg: colors.emeraldBg, border: colors.emeraldBorder, accent: colors.emerald }
          : tone === 'amber'
            ? { bg: colors.amberBg, border: colors.amberBorder, accent: colors.amber }
            : { bg: colors.skyBg, border: colors.skyBorder, accent: colors.sky };

      doc.font('Helvetica').fontSize(8.8);
      const bodyHeight = doc.heightOfString(body, { width: contentWidth - 28, lineGap: 2 });
      const boxHeight = bodyHeight + 34;

      ensureSpace(boxHeight + 8);
      const boxY = doc.y;

      doc.roundedRect(margin, boxY, contentWidth, boxHeight, 6).fillAndStroke(palette.bg, palette.border);
      doc.roundedRect(margin, boxY, 5, boxHeight, 2).fill(palette.accent);

      doc
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .fillColor(palette.accent)
        .text(title, margin + 14, boxY + 9, { width: contentWidth - 28 });

      doc
        .font('Helvetica')
        .fontSize(8.8)
        .fillColor(colors.ink)
        .text(body, margin + 14, boxY + 23, { width: contentWidth - 28, lineGap: 2 });

      doc.y = boxY + boxHeight + 12;
    };

    const addDynamicTable = (
      headers: string[],
      rows: string[][],
      colWidths: number[],
      compact = false
    ) => {
      const padX = compact ? 6 : 7;
      const padY = compact ? 4 : 6;
      const cellFontSize = compact ? 7.5 : 8;
      const headerHeight = 22;

      const drawHeaderRow = (yPos: number) => {
        doc.rect(margin, yPos, contentWidth, headerHeight).fill(colors.slateDark);
        let x = margin;
        headers.forEach((h, idx) => {
          doc
            .font('Helvetica-Bold')
            .fontSize(8)
            .fillColor(colors.white)
            .text(h, x + padX, yPos + 6.5, { width: colWidths[idx] - padX * 2 });
          x += colWidths[idx];
        });
        return yPos + headerHeight;
      };

      ensureSpace(headerHeight + 40);
      let currentY = drawHeaderRow(doc.y);

      rows.forEach((row, rIdx) => {
        // Compute required dynamic height across all cells
        let maxTextHeight = 10;
        row.forEach((cell, cIdx) => {
          doc.font(cIdx === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(cellFontSize);
          const h = doc.heightOfString(cell, {
            width: colWidths[cIdx] - padX * 2,
            lineGap: compact ? 1.1 : 1.5,
          });
          if (h > maxTextHeight) maxTextHeight = h;
        });

        const rowHeight = Math.ceil(maxTextHeight + padY * 2);

        if (currentY + rowHeight > maxBodyY) {
          doc.addPage();
          currentY = drawHeaderRow(58);
        }

        const rowBg = rIdx % 2 === 0 ? colors.white : colors.slateLight;
        doc.rect(margin, currentY, contentWidth, rowHeight).fill(rowBg);
        doc
          .strokeColor(colors.borderSoft)
          .lineWidth(0.6)
          .rect(margin, currentY, contentWidth, rowHeight)
          .stroke();

        // Draw subtle vertical column dividers
        let divX = margin;
        for (let i = 0; i < colWidths.length - 1; i++) {
          divX += colWidths[i];
          doc
            .strokeColor(colors.borderSoft)
            .lineWidth(0.4)
            .moveTo(divX, currentY)
            .lineTo(divX, currentY + rowHeight)
            .stroke();
        }

        let colX = margin;
        row.forEach((cell, cIdx) => {
          const cellFont = cIdx === 0 ? 'Helvetica-Bold' : 'Helvetica';
          const cellColor = cIdx === 0 ? colors.ink : cIdx === 2 ? colors.sky : colors.slateDark;
          doc
            .font(cellFont)
            .fontSize(cellFontSize)
            .fillColor(cellColor)
            .text(cell, colX + padX, currentY + padY, {
              width: colWidths[cIdx] - padX * 2,
              lineGap: compact ? 1.1 : 1.5,
            });
          colX += colWidths[cIdx];
        });

        currentY += rowHeight;
      });

      doc.y = currentY + 12;
    };

    // =========================================================================
    // PAGE 1: COVER + WHY IT IS IMPORTANT & WHAT ITS PURPOSE IS
    // =========================================================================
    doc.rect(0, 0, pageWidth, 245).fill(colors.forestBanner);
    doc.rect(0, 240, pageWidth, 5).fill(colors.emeraldBright);
    doc.circle(pageWidth - 45, 55, 85).fillOpacity(0.07).fill(colors.white);
    doc.circle(pageWidth - 15, 165, 55).fillOpacity(0.05).fill(colors.white);
    doc.fillOpacity(1);

    doc.roundedRect(margin, 44, 180, 24, 5).fill('#064e3b');
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor(colors.emeraldBright)
      .text('CAMGO.MY  •  FIELD OPERATIONS MANUAL', margin + 10, 51);

    doc
      .font('Helvetica-Bold')
      .fontSize(26)
      .fillColor(colors.white)
      .text('Highland Trails', margin, 86, { width: contentWidth - 40 });

    doc
      .font('Helvetica-Bold')
      .fontSize(15)
      .fillColor('#a7f3d0')
      .text('Instruction Manual & Technical Reference', margin, 118, { width: contentWidth - 40 });

    doc
      .font('Helvetica')
      .fontSize(9.8)
      .fillColor('#e2e8f0')
      .text(
        'Offline-first trail navigation, real-time GPS footprint sharing, geofence drift alarms, turn-around dusk solvers, OLED survival black box, and emergency SOS dispatch engineered for Cameron Highlands.',
        margin,
        148,
        { width: contentWidth - 30, lineGap: 3 }
      );

    const compiledDate = new Date().toLocaleDateString('en-MY', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    doc
      .font('Helvetica')
      .fontSize(8.2)
      .fillColor('#94a3b8')
      .text(`Edition: CamGo Field Ops  |  Region: Cameron Highlands, Malaysia (UTC+8)  |  Generated: ${compiledDate}`, margin, 214);

    // Overview Cards directly on Page 1: Why It Is Important & Core Purpose
    doc.y = 268;
    doc
      .font('Helvetica-Bold')
      .fontSize(13)
      .fillColor(colors.ink)
      .text('Overview: Why Highland Trails Matters & Its Purpose', margin, doc.y);
    doc.moveDown(0.35);

    doc
      .font('Helvetica')
      .fontSize(9.3)
      .fillColor(colors.slateMuted)
      .text(
        'Cameron Highlands pairs dense mossy forests and steep 1,400m-2,110m ridge topography with sudden afternoon thunderstorms, early under-canopy dusk, and deep cellular dead zones. Standard online navigation apps routinely stall once mobile data drops—turning a wrong junction or delayed descent into a serious search-and-rescue delay.',
        margin,
        doc.y,
        { width: contentWidth, lineGap: 2.8 }
      );
    doc.moveDown(0.8);

    const cardWidth = (contentWidth - 12) / 2;
    const cardY = doc.y;
    const whyText =
      'Every smartphone retains satellite GPS reception even with zero cellular bars. Highland Trails pairs local hardware GPS, offline IndexedDB & CacheStorage persistence, and pre-cached topography so directional recovery, medical ICE data, and sunset turn-around cutoffs remain 100% operational inside deep jungle valleys.';
    const purposeText =
      'Its purpose is fourfold: (1) provide an instant 30-second Guest Safety Check-In with no login barrier, (2) stream live footprints to family and CamGo Admin, (3) protect hikers via >45m geofence, dusk turn-around, and <15% battery OLED Survival modes, and (4) guarantee zero alert loss via offline outbox auto-sync.';

    doc.font('Helvetica').fontSize(8.6);
    const hWhy = doc.heightOfString(whyText, { width: cardWidth - 24, lineGap: 2 });
    const hPurpose = doc.heightOfString(purposeText, { width: cardWidth - 24, lineGap: 2 });
    const cardHeight = Math.max(hWhy, hPurpose) + 40;

    // Left Card: Why Important
    doc.roundedRect(margin, cardY, cardWidth, cardHeight, 7).fillAndStroke(colors.emeraldBg, colors.emeraldBorder);
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor(colors.emerald)
      .text('Why It Is Important', margin + 12, cardY + 11, { width: cardWidth - 24 });
    doc
      .font('Helvetica')
      .fontSize(8.6)
      .fillColor(colors.ink)
      .text(whyText, margin + 12, cardY + 28, { width: cardWidth - 24, lineGap: 2 });

    // Right Card: What Its Purpose Is
    const rightX = margin + cardWidth + 12;
    doc.roundedRect(rightX, cardY, cardWidth, cardHeight, 7).fillAndStroke(colors.skyBg, colors.skyBorder);
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor(colors.sky)
      .text('What Its Purpose Is', rightX + 12, cardY + 11, { width: cardWidth - 24 });
    doc
      .font('Helvetica')
      .fontSize(8.6)
      .fillColor(colors.ink)
      .text(purposeText, rightX + 12, cardY + 28, { width: cardWidth - 24, lineGap: 2 });

    doc.y = cardY + cardHeight + 16;

    // Quick Contents Summary Box on Page 1
    const tocBoxY = doc.y;
    const tocItems = [
      ['01', 'Step-by-Step Getting Started Guide', 'Six-step field sequence from tile pre-caching to safe check-out'],
      ['02', 'Complete Feature Directory Table', 'Inventory of all 14 safety, navigation, and offline modules'],
      ['03', 'Trail Safety Best Practices', 'HSK forestry permits, 1:7 MGP guide rules, dusk, power & SOS discipline'],
      ['04', 'Technical Architecture, Algorithms & Tools', 'Leaflet/GeoJSON engines, geofence math, elevation solver & IndexedDB sync'],
    ];
    const tocHeight = 36 + tocItems.length * 24;
    doc.roundedRect(margin, tocBoxY, contentWidth, tocHeight, 7).fillAndStroke(colors.slateLight, colors.borderSoft);
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor(colors.ink)
      .text('Manual Contents', margin + 14, tocBoxY + 11);

    tocItems.forEach(([num, title, desc], idx) => {
      const rowY = tocBoxY + 32 + idx * 24;
      doc
        .font('Helvetica-Bold')
        .fontSize(8.8)
        .fillColor(colors.emerald)
        .text(num, margin + 14, rowY);
      doc
        .font('Helvetica-Bold')
        .fontSize(8.8)
        .fillColor(colors.ink)
        .text(title, margin + 36, rowY, { width: 200 });
      doc
        .font('Helvetica')
        .fontSize(8.2)
        .fillColor(colors.slateMuted)
        .text(desc, margin + 236, rowY, { width: contentWidth - 250 });
    });

    // =========================================================================
    // CHAPTER 01: STEP-BY-STEP GETTING STARTED GUIDE
    // =========================================================================
    addChapterBanner(
      '01',
      'Step-by-Step Getting Started Guide',
      'Follow this six-step operational workflow before entering the forest canopy through safe check-out.'
    );

    GETTING_STARTED_STEPS.forEach((step) => {
      doc.font('Helvetica').fontSize(8.8);
      const bodyH = doc.heightOfString(step.body, { width: contentWidth - 30, lineGap: 2.2 });
      const blockH = bodyH + 34;
      ensureSpace(blockH + 10);

      const boxY = doc.y;
      doc.roundedRect(margin, boxY, contentWidth, blockH, 6).fillAndStroke(colors.white, colors.borderSoft);
      doc.roundedRect(margin, boxY, 4, blockH, 2).fill(colors.emerald);

      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor(colors.emerald)
        .text(step.num, margin + 14, boxY + 9);

      doc
        .font('Helvetica-Bold')
        .fontSize(10.2)
        .fillColor(colors.ink)
        .text(step.title, margin + 62, boxY + 8, { width: contentWidth - 76 });

      doc
        .font('Helvetica')
        .fontSize(8.8)
        .fillColor(colors.slateDark)
        .text(step.body, margin + 14, boxY + 24, { width: contentWidth - 28, lineGap: 2.2 });

      doc.y = boxY + blockH + 10;
    });

    addCallout(
      'amber',
      'FIELD CHECKPOINT TIP: Admin Road Test Corridor',
      'To test live telemetry, WhatsApp/SMS tracking links, and Admin dashboard map updates before hiking, select "[Admin Test] Simpang Pulai to Kea Farm (FT185 / FT59 Road Route)" in the Select Your Trail dropdown.'
    );

    // =========================================================================
    // CHAPTER 02: COMPLETE FEATURE DIRECTORY TABLE
    // =========================================================================
    addChapterBanner(
      '02',
      'Complete Feature Directory Table',
      'Operational purpose, offline resilience level, and UI access location for all 14 Highland Trails modules.'
    );

    addDynamicTable(
      ['Feature / Module', 'Operational Purpose', 'Offline Support', 'Where to Access'],
      FEATURE_DIRECTORY.map((r) => [r.feature, r.purpose, r.offline, r.access]),
      [116, 198, 86, 87.28],
      true
    );

    // =========================================================================
    // CHAPTER 03: TRAIL SAFETY BEST PRACTICES
    // =========================================================================
    addChapterBanner(
      '03',
      'Trail Safety Best Practices',
      'Cameron Highlands forestry permit compliance, weather awareness, power preservation, and SAR discipline.'
    );

    SAFETY_GROUPS.forEach((group) => {
      // Calculate group card height
      let totalBulletsH = 0;
      doc.font('Helvetica').fontSize(8.7);
      group.points.forEach((pt) => {
        totalBulletsH += doc.heightOfString(pt, { width: contentWidth - 40, lineGap: 2 }) + 6;
      });
      const cardH = totalBulletsH + 38;
      ensureSpace(cardH + 10);

      const startY = doc.y;
      doc.roundedRect(margin, startY, contentWidth, cardH, 6).fillAndStroke(colors.slateLight, colors.borderSoft);

      doc
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .fillColor(colors.ink)
        .text(`${group.index}.  ${group.title}`, margin + 14, startY + 11, { width: contentWidth - 28 });

      doc
        .strokeColor(colors.borderSoft)
        .lineWidth(0.7)
        .moveTo(margin + 14, startY + 27)
        .lineTo(margin + contentWidth - 14, startY + 27)
        .stroke();

      let bulletY = startY + 34;
      group.points.forEach((pt) => {
        doc.circle(margin + 20, bulletY + 4, 2.2).fill(colors.emerald);
        doc
          .font('Helvetica')
          .fontSize(8.7)
          .fillColor(colors.slateDark)
          .text(pt, margin + 28, bulletY, { width: contentWidth - 42, lineGap: 2 });
        bulletY += doc.heightOfString(pt, { width: contentWidth - 42, lineGap: 2 }) + 6;
      });

      doc.y = startY + cardH + 10;
    });

    addCallout(
      'emerald',
      'CAMERON HIGHLANDS EMERGENCY CONTACTS',
      'National Emergency: 999  |  Hospital Sultanah Hajjah Kalsom (Tanah Rata): +605-491 1999  |  IPD Cameron Highlands Police HQ (Brinchang): +605-491 1222  |  Balai Bomba & Penyelamat (Tanah Rata): +605-491 1444'
    );

    // =========================================================================
    // CHAPTER 04: TECHNICAL ARCHITECTURE, ALGORITHMS, AND TOOLS
    // =========================================================================
    addChapterBanner(
      '04',
      'Technical Architecture, Algorithms, and Tools',
      'Client-side deterministic navigation math, mapping engines, elevation solvers, and zero-signal storage layers.'
    );

    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor(colors.slateMuted)
      .text(
        'Every core navigation calculation—geofencing, backtracking, turn-around deadline estimation, and telemetry persistence—executes directly inside the client browser without external routing API dependencies, guaranteeing deterministic responses under total cellular blackout.',
        margin,
        doc.y,
        { width: contentWidth, lineGap: 2.5 }
      );
    doc.moveDown(0.7);

    const pillars: Array<{ title: string; accent: string; bullets: string[] }> = [
      {
        title: 'A. Mapping Engines & Vector GeoJSON Overlays',
        accent: colors.emerald,
        bullets: [
          'Hiker Map Engine: Leaflet 1.9 (L.Map) backed by contour-rich OpenTopoMap raster tiles (maxZoom: 17) with an observed ResizeObserver invalidation loop across compact and fullscreen viewports.',
          'Emergency Contact Tracker: Streams remote hiker coordinates and trail traces onto OpenStreetMap raster tiles with auto-fit bounds and animated L.divIcon GPS beacons.',
          'Vector Trail Dataset: All 18 routes (Trails 1-15 plus 3 [Admin Test] road corridors) compile into GeoJSON FeatureCollections pairing LineString track paths with Point trailhead/summit markers.',
        ],
      },
      {
        title: 'B. Routing, Geofencing & Backtracking Algorithms',
        accent: colors.sky,
        bullets: [
          'Haversine Great-Circle Distance (Earth radius R = 6,371,000 m): Gates adaptive GPS breadcrumb sampling at 8m active recording, 25m passive safety mode, and 50m forced cloud sync.',
          'Perpendicular Point-to-Segment Projection: Projects hiker GPS onto a local tangent Cartesian plane scaled by cos(lat) and clamped t in [0, 1]. Drift >45m for 2 consecutive readings triggers haptic vibration ([300, 150, 300, 150, 600]) + Web Audio chime; returns clear at <=25m.',
          'Forward Spherical Azimuth & Backtrack State Machine: Reverses captured breadcrumbs, prunes redundant points <15m behind, pops return waypoints within 12m, and rotates a live relative arrow against magnetic compass heading.',
        ],
      },
      {
        title: 'C. Elevation Processing & Turn-Around Sunset Solver',
        accent: colors.amber,
        bullets: [
          'Altitude Fusion: Combines live hardware pos.coords.altitude telemetry with stored per-trail elevationProfile curves (ASL meters) when barometer/GPS altitude is unavailable.',
          'MYT (UTC+8) Turn-Around Model: Anchored to Malaysia Standard Time with a 19:05 MYT offline sunset fallback cached daily to localStorage.',
          'Descent Budget Formula: Required minutes = (straight-line return km x 1.25 switchback winding factor / 2.2 km/h) x 60 + 15 min per 300m vertical elevation drop + mandatory 30-minute pre-dusk buffer chime.',
        ],
      },
      {
        title: 'D. Offline Storage Tools, Device Telemetry & Hybrid Dispatch',
        accent: colors.ink,
        bullets: [
          'IndexedDB & CacheStorage: Stores pending check-ins and breadcrumbs in camgo_trail_telemetry_db (session_sync_queue & telemetry_state), queues failed SOS dispatches in offlineSosQueue with exponential backoff (capped at 5 min), and caches offline map tiles inside camgo-offline-vector-cache-v2.',
          'Black Box Mirror & 12s Watchdog: Synchronously mirrors breadcrumbs and session snapshots to localStorage on every GPS fix, maintains a 12-second stalled-GPS rebind watchdog + Screen Wake Lock.',
          'Hardware Sensors & Multi-Channel Relay: Reads Battery Status API, Network Information API, damped DeviceOrientationEvent compass azimuth, and MediaDevices torch LED; syncs live to Firestore safety_sessions while arming WhatsApp, native SMS deep links, and Twilio serverless relays.',
        ],
      },
    ];

    pillars.forEach((pillar) => {
      let bodyH = 0;
      doc.font('Helvetica').fontSize(8.5);
      pillar.bullets.forEach((b) => {
        bodyH += doc.heightOfString(b, { width: contentWidth - 40, lineGap: 1.8 }) + 5;
      });
      const boxH = bodyH + 34;
      ensureSpace(boxH + 8);

      const boxY = doc.y;
      doc.roundedRect(margin, boxY, contentWidth, boxH, 6).fillAndStroke(colors.white, colors.borderSoft);
      doc.roundedRect(margin, boxY, 4, boxH, 2).fill(pillar.accent);

      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor(pillar.accent)
        .text(pillar.title, margin + 14, boxY + 10, { width: contentWidth - 28 });

      let bY = boxY + 27;
      pillar.bullets.forEach((b) => {
        doc.circle(margin + 19, bY + 4, 2).fill(pillar.accent);
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor(colors.slateDark)
          .text(b, margin + 27, bY, { width: contentWidth - 41, lineGap: 1.8 });
        bY += doc.heightOfString(b, { width: contentWidth - 41, lineGap: 1.8 }) + 5;
      });

      doc.y = boxY + boxH + 9;
    });

    ensureSpace(150);
    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor(colors.ink)
      .text('Architecture & Tooling Reference Matrix', margin, doc.y);
    doc.moveDown(0.4);

    addDynamicTable(
      ['Subsystem Layer', 'Engines, Algorithms & Tools', 'Runtime Parameters & Role'],
      ARCHITECTURE_MATRIX.map((m) => [m.layer, m.tools, m.specs]),
      [110, 155, 222.28]
    );

    addCallout(
      'sky',
      'VERIFIED SAFETY MATH & TELEMETRY THRESHOLDS',
      'Earth Radius (Haversine): 6,371,000 m  |  Breadcrumb Gates: 8m active / 25m passive / 50m cloud push  |  Geofence Alarm: >45m (2 consecutive fixes) & <=25m reset  |  Backtrack Queue: prune <15m behind, pop <=12m reached  |  Turn-Around Pace: 2.2 km/h x 1.25 winding + 15m/300m drop + 30m dusk buffer (19:05 MYT fallback)  |  Survival Trigger: <15% battery -> 90s GPS polling  |  GPS Watchdog: 12s auto-rebind'
    );

    // =========================================================================
    // RUNNING HEADERS & PAGE NUMBERS ON ALL CONTENT PAGES
    // =========================================================================
    const totalPages = doc.bufferedPageRange().count;
    for (let i = 0; i < totalPages; i++) {
      doc.switchToPage(i);
      // Prevent pdfkit from spawning blank overflow pages while drawing headers/footers in margins
      const origBottomMargin = doc.page.margins.bottom;
      const origTopMargin = doc.page.margins.top;
      doc.page.margins.bottom = 0;
      doc.page.margins.top = 0;

      if (i === 0) {
        doc
          .font('Helvetica-Oblique')
          .fontSize(8)
          .fillColor(colors.slateMuted)
          .text(
            'CamGo Highland Trails  •  Downloadable Field Operations & Technical Manual (PDF)',
            margin,
            pageHeight - 36,
            { align: 'center', width: contentWidth, lineBreak: false }
          );
        doc.page.margins.bottom = origBottomMargin;
        doc.page.margins.top = origTopMargin;
        continue;
      }

      // Header
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor(colors.emerald)
        .text('CAMGO.MY', margin, 26, { lineBreak: false });
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(colors.slateMuted)
        .text('•  Highland Trails — Instruction Manual & Technical Architecture', margin + 48, 26, {
          lineBreak: false,
        });
      doc
        .strokeColor(colors.borderSoft)
        .lineWidth(0.5)
        .moveTo(margin, 38)
        .lineTo(margin + contentWidth, 38)
        .stroke();

      // Footer
      doc
        .strokeColor(colors.borderSoft)
        .lineWidth(0.5)
        .moveTo(margin, pageHeight - 40)
        .lineTo(margin + contentWidth, pageHeight - 40)
        .stroke();

      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(colors.slateMuted)
        .text('Offline-First Field Safety Manual  •  Emergency Dial 999', margin, pageHeight - 32, {
          lineBreak: false,
        });

      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor(colors.ink)
        .text(`Page ${i + 1} of ${totalPages}`, margin + contentWidth - 70, pageHeight - 32, {
          align: 'right',
          width: 70,
          lineBreak: false,
        });

      doc.page.margins.bottom = origBottomMargin;
      doc.page.margins.top = origTopMargin;
    }

    doc.end();

    writeStreamPublic.on('finish', () => {
      console.log(`[Highland Trails Manual PDF] Generated: ${outputPathPublic}`);
      try {
        fs.mkdirSync(artifactsDir, { recursive: true });
        fs.copyFileSync(outputPathPublic, outputPathArtifact);
        console.log(`[Highland Trails Manual PDF] Copied to artifacts: ${outputPathArtifact}`);
      } catch (err) {
        console.warn('[Highland Trails Manual PDF] Artifact copy warning:', err);
      }
      resolve();
    });
  });
}

buildHighlandTrailsManualPdf().catch((err) => {
  console.error('[Highland Trails Manual PDF] Failed:', err);
  process.exit(1);
});
