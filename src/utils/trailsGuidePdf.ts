/**
 * Client-side, offline-ready A4 PDF generator for:
 * "CamGo Highland Trails — Field Guide & Technical Reference"
 *
 * Uses dynamic `import('jspdf')` so the main bundle stays lean and export works
 * 100% offline with zero server requests or serverless quota usage.
 *
 * NOTE: Standard jsPDF Helvetica supports WinAnsi/Latin-1 only. Keep all copy
 * free of emojis and exotic Unicode symbols so every viewer prints crisply.
 */

type Rgb = [number, number, number];

const COLORS = {
  forest: [6, 59, 44] as Rgb, // #063B2C
  emerald: [16, 185, 129] as Rgb, // #10B981
  emeraldSoft: [236, 253, 245] as Rgb, // #ECFDF5
  teal: [15, 118, 110] as Rgb, // #0F766E
  ink: [15, 23, 42] as Rgb, // #0F172A
  body: [51, 65, 85] as Rgb, // #334155
  muted: [100, 116, 139] as Rgb, // #64748B
  border: [203, 213, 225] as Rgb, // #CBD5E1
  rowAlt: [248, 250, 252] as Rgb, // #F8FAFC
  amberBg: [255, 251, 235] as Rgb, // #FFFBEB
  amberBorder: [217, 119, 6] as Rgb, // #D97706
  amberText: [146, 64, 14] as Rgb, // #92400E
  roseBg: [255, 241, 242] as Rgb, // #FFF1F2
  roseBorder: [225, 29, 72] as Rgb, // #E11D48
  roseText: [159, 18, 57] as Rgb, // #9F1239
  white: [255, 255, 255] as Rgb,
};

const PAGE = {
  w: 210,
  h: 297,
  marginX: 15,
  topY: 22,
  bottomY: 280,
};

const CONTENT_W = PAGE.w - PAGE.marginX * 2;

export interface TrailsGuidePdfOptions {
  language?: 'en' | 'bm';
  filename?: string;
}

interface TocEntry {
  number: string;
  title: string;
  subtitle: string;
  page: number;
}

export async function exportHighlandTrailsGuidePdf(
  options: TrailsGuidePdfOptions = {}
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const generatedAt = new Date().toLocaleString('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  const docLanguageLabel = options.language === 'bm' ? 'EN / BM Bilingual Edition (PDF in EN)' : 'English Edition';

  let y = PAGE.topY;
  const tocEntries: TocEntry[] = [];

  const setFill = (c: Rgb) => doc.setFillColor(c[0], c[1], c[2]);
  const setDraw = (c: Rgb) => doc.setDrawColor(c[0], c[1], c[2]);
  const setText = (c: Rgb) => doc.setTextColor(c[0], c[1], c[2]);

  const ensureSpace = (needed: number) => {
    if (y + needed > PAGE.bottomY) {
      doc.addPage();
      y = PAGE.topY;
    }
  };

  const addSectionHeader = (number: string, title: string, subtitle: string) => {
    if (y > PAGE.topY + 12) {
      doc.addPage();
      y = PAGE.topY;
    }
    const startPage = doc.getNumberOfPages();
    tocEntries.push({ number, title, subtitle, page: startPage });

    setFill(COLORS.emeraldSoft);
    setDraw(COLORS.emerald);
    doc.setLineWidth(0.35);
    doc.roundedRect(PAGE.marginX, y, CONTENT_W, 16, 2, 2, 'FD');

    setFill(COLORS.forest);
    doc.rect(PAGE.marginX, y, 2.8, 16, 'F');

    setText(COLORS.teal);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(`SECTION ${number}`, PAGE.marginX + 6.5, y + 5.6);

    setText(COLORS.forest);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(title, PAGE.marginX + 6.5, y + 11.4);

    setText(COLORS.muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(subtitle, PAGE.w - PAGE.marginX - 4, y + 11.2, { align: 'right' });

    y += 22;
  };

  const addSubHeading = (text: string) => {
    ensureSpace(12);
    setText(COLORS.forest);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(text, PAGE.marginX, y);
    y += 1.6;
    setDraw(COLORS.emerald);
    doc.setLineWidth(0.35);
    doc.line(PAGE.marginX, y, PAGE.marginX + 26, y);
    y += 4.8;
  };

  const addParagraph = (text: string, size = 9, color: Rgb = COLORS.body, gap = 2.6) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(size);
    setText(color);
    const lines = doc.splitTextToSize(text, CONTENT_W) as string[];
    for (const line of lines) {
      ensureSpace(4.8);
      doc.text(line, PAGE.marginX, y);
      y += size * 0.46 + 0.5;
    }
    y += gap;
  };

  const addBullets = (items: string[], size = 8.6) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(size);
    const lineH = size * 0.46 + 0.4;
    for (const item of items) {
      const lines = doc.splitTextToSize(item, CONTENT_W - 6) as string[];
      ensureSpace(lines.length * lineH + 1.5);
      setFill(COLORS.emerald);
      doc.circle(PAGE.marginX + 1.8, y - 1.1, 0.75, 'F');
      setText(COLORS.body);
      for (const line of lines) {
        doc.text(line, PAGE.marginX + 4.8, y);
        y += lineH;
      }
      y += 0.9;
    }
    y += 1.8;
  };

  const addCallout = (
    title: string,
    body: string,
    tone: 'emerald' | 'amber' | 'rose' = 'emerald'
  ) => {
    const bg =
      tone === 'amber' ? COLORS.amberBg : tone === 'rose' ? COLORS.roseBg : COLORS.emeraldSoft;
    const border =
      tone === 'amber'
        ? COLORS.amberBorder
        : tone === 'rose'
          ? COLORS.roseBorder
          : COLORS.emerald;
    const heading =
      tone === 'amber' ? COLORS.amberText : tone === 'rose' ? COLORS.roseText : COLORS.forest;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    const bodyLines = doc.splitTextToSize(body, CONTENT_W - 10) as string[];
    const boxH = 8.5 + bodyLines.length * 4.0 + 3;
    ensureSpace(boxH + 3);

    setFill(bg);
    setDraw(border);
    doc.setLineWidth(0.3);
    doc.roundedRect(PAGE.marginX, y, CONTENT_W, boxH, 1.8, 1.8, 'FD');
    setFill(border);
    doc.rect(PAGE.marginX, y, 2, boxH, 'F');

    setText(heading);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.text(title, PAGE.marginX + 5.5, y + 5.4);

    setText(COLORS.body);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    let ty = y + 9.8;
    for (const line of bodyLines) {
      doc.text(line, PAGE.marginX + 5.5, ty);
      ty += 4.0;
    }

    y += boxH + 4;
  };

  const drawTable = (
    headers: string[],
    widths: number[],
    rows: string[][],
    optionsTbl: { fontSize?: number; headerBg?: Rgb } = {}
  ) => {
    const fontSize = optionsTbl.fontSize ?? 7.7;
    const lineH = fontSize * 0.45 + 0.65;
    const padX = 2.2;
    const padY = 2.1;
    const headerH = 7.2;

    const drawHeader = () => {
      setFill(optionsTbl.headerBg ?? COLORS.forest);
      doc.rect(PAGE.marginX, y, CONTENT_W, headerH, 'F');
      setText(COLORS.white);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(fontSize);
      let x = PAGE.marginX;
      headers.forEach((h, i) => {
        doc.text(h, x + padX, y + 4.8);
        x += widths[i];
      });
      y += headerH;
    };

    ensureSpace(headerH + 10);
    drawHeader();

    rows.forEach((row, rowIdx) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(fontSize);
      const cellLines = row.map((cell, i) =>
        doc.splitTextToSize(cell, Math.max(8, widths[i] - padX * 2)) as string[]
      );
      const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
      const rowH = maxLines * lineH + padY * 2 - 0.5;

      if (y + rowH > PAGE.bottomY) {
        doc.addPage();
        y = PAGE.topY;
        drawHeader();
      }

      if (rowIdx % 2 === 1) {
        setFill(COLORS.rowAlt);
        doc.rect(PAGE.marginX, y, CONTENT_W, rowH, 'F');
      }

      setDraw(COLORS.border);
      doc.setLineWidth(0.18);
      doc.line(PAGE.marginX, y + rowH, PAGE.marginX + CONTENT_W, y + rowH);

      let x = PAGE.marginX;
      cellLines.forEach((lines, i) => {
        if (i === 0) {
          doc.setFont('helvetica', 'bold');
          setText(COLORS.ink);
        } else {
          doc.setFont('helvetica', 'normal');
          setText(COLORS.body);
        }
        let ty = y + padY + fontSize * 0.34;
        lines.forEach((line) => {
          doc.text(line, x + padX, ty);
          ty += lineH;
        });
        x += widths[i];
      });

      y += rowH;
    });

    // Subtle outer border bottom already drawn; add vertical spacing
    y += 4.5;
  };

  // =========================================================================
  // COVER PAGE (Page 1)
  // =========================================================================
  setFill(COLORS.forest);
  doc.rect(0, 0, PAGE.w, 128, 'F');

  // Subtle emerald accent band
  setFill(COLORS.emerald);
  doc.rect(0, 128, PAGE.w, 3, 'F');

  // Decorative vector contour lines on cover
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.3);
  doc.circle(182, 34, 38, 'S');
  doc.circle(182, 34, 27, 'S');
  doc.circle(182, 34, 16, 'S');

  // Mountain Emblem Badge
  setFill(COLORS.emerald);
  doc.roundedRect(PAGE.marginX, 24, 16, 16, 3, 3, 'F');
  setFill(COLORS.forest);
  doc.triangle(
    PAGE.marginX + 3,
    36,
    PAGE.marginX + 8.5,
    27,
    PAGE.marginX + 13.5,
    36,
    'F'
  );
  setFill(COLORS.white);
  doc.triangle(
    PAGE.marginX + 6.9,
    30,
    PAGE.marginX + 8.5,
    27,
    PAGE.marginX + 10.1,
    30,
    'F'
  );

  setText(COLORS.white);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('CAMGO.MY', PAGE.marginX + 20, 31.5);
  setText([167, 243, 208]);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Cameron Highlands Digital Companion', PAGE.marginX + 20, 36.8);

  // Pill label
  setFill([10, 82, 61]);
  setDraw(COLORS.emerald);
  doc.setLineWidth(0.35);
  doc.roundedRect(PAGE.marginX, 55, 76, 7, 3.5, 3.5, 'FD');
  setText([167, 243, 208]);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text('OFFICIAL FIELD GUIDE & TECHNICAL REF', PAGE.marginX + 4, 59.7);

  // Cover Title
  setText(COLORS.white);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.text('CamGo Highland Trails', PAGE.marginX, 78);
  doc.setFontSize(16.5);
  setText([167, 243, 208]);
  doc.text('Field Guide & Technical Reference', PAGE.marginX, 88);

  // Subtitle
  setText([226, 232, 240]);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.2);
  const coverSub = doc.splitTextToSize(
    'Complete offline-first hiking safety manual, control reference, architecture documentation, threshold tables, and emergency coordination guide for Cameron Highlands, Pahang.',
    148
  ) as string[];
  let cy = 100;
  coverSub.forEach((line) => {
    doc.text(line, PAGE.marginX, cy);
    cy += 5.3;
  });

  // Cover Metadata Cards
  const metaY = 148;
  const metaItems = [
    ['SCOPE', 'Cameron Highlands (FT 59 / FT 185)', 'Gunung Irau, Brinchang, Berembun, Jasar & Trails'],
    ['AUDIENCE', 'Hikers, Malim Gunung & SAR', 'Solo trekkers, guides, admins, Bomba / PDRM / APM'],
    ['EDITION', 'Offline-First PWA Reference', 'Client-side A4 PDF — no internet required'],
    ['GENERATED', `${generatedAt} MYT`, docLanguageLabel],
  ];

  const cardW = (CONTENT_W - 6) / 2;
  metaItems.forEach((item, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = PAGE.marginX + col * (cardW + 6);
    const cardY = metaY + row * 28;
    setFill(COLORS.rowAlt);
    setDraw(COLORS.border);
    doc.setLineWidth(0.28);
    doc.roundedRect(cx, cardY, cardW, 22, 2, 2, 'FD');

    setText(COLORS.teal);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.text(item[0], cx + 4.5, cardY + 6.2);

    setText(COLORS.ink);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(item[1], cx + 4.5, cardY + 12.4);

    setText(COLORS.muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.7);
    doc.text(item[2], cx + 4.5, cardY + 17.6);
  });

  // Cover What's Inside Overview
  const boxTop = 212;
  setFill(COLORS.emeraldSoft);
  setDraw(COLORS.emerald);
  doc.setLineWidth(0.3);
  doc.roundedRect(PAGE.marginX, boxTop, CONTENT_W, 42, 2.5, 2.5, 'FD');

  setText(COLORS.forest);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('DOCUMENT CONTENTS AT A GLANCE', PAGE.marginX + 6, boxTop + 7.5);

  const glanceItems = [
    '01. Introduction, Mission & Target Users',
    '02. Tools, Libraries & Hardware Stack',
    '03. Complete Button, Tool & Feature Reference',
    '04. Step-by-Step Operating Instructions',
    '05. Technology, Offline & Quota Architecture',
    '06. Safety Thresholds & Escalation Flow',
    '07. Emergency Contacts, Permits & Troubleshooting',
  ];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  setText(COLORS.body);
  glanceItems.forEach((line, i) => {
    const col = i < 4 ? 0 : 1;
    const row = i < 4 ? i : i - 4;
    doc.text(line, PAGE.marginX + 6 + col * 90, boxTop + 15.5 + row * 6);
  });

  // Cover Bottom Emergency Strip
  setFill(COLORS.roseBg);
  setDraw(COLORS.roseBorder);
  doc.setLineWidth(0.35);
  doc.roundedRect(PAGE.marginX, 264, CONTENT_W, 18, 2, 2, 'FD');
  setText(COLORS.roseText);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('MALAYSIA EMERGENCY (24/7): DIAL 999 (MERS)', PAGE.marginX + 5.5, 271.5);
  setText(COLORS.body);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.9);
  doc.text(
    'PDRM (Police)  |  BOMBA / JBPM (Fire & Rescue)  |  APM (Civil Defence)  |  HSK Permit mandatory for Forest Reserves',
    PAGE.marginX + 5.5,
    277.3
  );

  // =========================================================================
  // TABLE OF CONTENTS PLACEHOLDER (Page 2)
  // =========================================================================
  doc.addPage();
  const tocPage = doc.getNumberOfPages();

  // =========================================================================
  // SECTION 1 — INTRODUCTION
  // =========================================================================
  doc.addPage();
  y = PAGE.topY;
  addSectionHeader(
    '01',
    'Introduction',
    'Purpose, Users & Highland Scope'
  );

  addParagraph(
    'CamGo Highland Trails (camgo.my) is an offline-first hiking safety, trail navigation, group coordination, and Search-and-Rescue (SAR) support suite built specifically for the rugged montane terrain of Cameron Highlands, Pahang. Steep clay ridges, sudden cloud-forest mist, and wide cellular dead zones inside Permanent Forest Reserves (Hutan Simpanan Kekal / HSK) make conventional online-only map apps unreliable. CamGo addresses this by persisting check-in records, GPS breadcrumbs, hazard pins, and emergency scripts locally on the device and synchronizing cleanly whenever signal returns.'
  );

  addSubHeading('1.1 Core Purpose & Safety Goals');
  addBullets([
    'Ensure hikers always depart with a structured Safety Passport, expected return ETA, and verifiable emergency contact link before losing cellular coverage.',
    'Keep group members oriented using Find My Party live beacons, shared Meetup Pins, and one-tap status pings even on intermittent mountain signal.',
    'Detect potential emergencies automatically using fall-impact acceleration checks, stillness monitoring, rest-stop overdue reminders, and battery conservation thresholds.',
    'Give Malim Gunung, CamGo trail admins, and Malaysian rescue agencies (JBPM/Bomba, PDRM, APM) crisp DMS coordinates, elevation, battery telemetry, and bilingual EN/BM radio scripts.',
  ]);

  addSubHeading('1.2 Target Users');
  drawTable(
    ['User Group', 'Primary Role in CamGo Highland Trails', 'Key Modules Used'],
    [36, 84, 60],
    [
      [
        'Hikers & Trekkers',
        'Register pre-hike safety check-in, follow offline topo maps, log rest stops, share live location with family, and trigger SOS or SMS fallback if injured or lost.',
        'Quick Check-In, Active HUD, Pre-Hike Checklist, Party Beacon, Summary Card',
      ],
      [
        'Malim Gunung (MGP)',
        'Coordinate licensed guide groups (up to 7 hikers per guide in HSK reserves), monitor Meetup Pins and regroup pings, and brief responders with radio-ready coordinates.',
        'Find My Party, Meetup Pin, Junction Waypoints, SAR Handoff Script (BM/EN)',
      ],
      [
        'Trail Admins',
        'Oversee active safety sessions from the Trail Monitor Command dashboard, watch ridge weather and 24h mud risk advisories, and triage weak-signal or overdue hikers.',
        'Trail Monitor Dashboard, Live Ridge Weather, Ops Report, Overdue Watchdog',
      ],
      [
        'SAR Responders',
        'Receive read-only tracking links (?track=sessionId) or plain-text DMS radio dispatches detailing last fix time, elevation, GPS accuracy, party size, and battery.',
        'Emergency Contact Tracker, SAR Dispatch Card (EN/BM), Google Maps Link',
      ],
    ]
  );

  addSubHeading('1.3 Geographic Scope — Cameron Highlands');
  addParagraph(
    'The suite covers primary hiking trails and high-altitude ridges accessible along FT 59 (Tapah-Tanah Rata-Brinchang) and FT 185 (Simpang Pulai-Lojing), referencing peak ridge coordinates for elevation-aware weather and risk advisories rather than town-center readings:'
  );
  drawTable(
    ['Peak / Trail Area', 'Approx. Elevation', 'Environment & Operational Notes'],
    [52, 32, 96],
    [
      [
        'Gunung Irau (Trail 14)',
        '2,110 m',
        'Highest peak in Cameron Highlands. Mossy forest, steep roots, heavy mud. HSK permit & MGP guide strictly required past boardwalk.',
      ],
      [
        'Gunung Brinchang',
        '2,032 m',
        'Exposed ridge microclimate with rapid fog, wind chill, and high rainfall runoff affecting Mossy Forest approaches.',
      ],
      [
        'Gunung Berembun (Trails 3 & 5)',
        '1,840 m',
        'Popular multi-junction ridge route near Tanah Rata; prone to canopy GPS drift and afternoon rain.',
      ],
      [
        'Gunung Jasar & Trail 10',
        '1,696 m',
        'Steep clay slopes near Tanah Rata; weighted higher in 24-hour rainfall mud/landslide risk evaluation.',
      ],
      [
        'Robinson Falls / Trail 9 & Sungai Pauh',
        '1,450 - 1,550 m',
        'Lower-altitude loops and approaches vulnerable to slick mud after heavy highland precipitation.',
      ],
    ]
  );

  // =========================================================================
  // SECTION 2 — TOOLS, LIBRARIES & STACK USED
  // =========================================================================
  addSectionHeader(
    '02',
    'Tools, Libraries & Stack',
    'Software, APIs & Hardware Sensors'
  );

  addParagraph(
    'CamGo Highland Trails is engineered to run on free-tier cloud infrastructure (Firebase Spark + Vercel Hobby) while moving heavy safety timers, GPS filtering, canvas rendering, and PDF generation strictly to the client device.'
  );

  drawTable(
    ['Layer', 'Tool / Library / API', 'Role in Highland Trails'],
    [34, 52, 94],
    [
      [
        'UI Framework',
        'React 19 + TypeScript',
        'Component architecture, strongly typed safety sessions, custom hooks for fall detection, battery survival, and wake lock.',
      ],
      [
        'Build & Styling',
        'Vite 8 + Tailwind CSS v4',
        'Fast SPA bundling, responsive mobile-first dark command aesthetic, print-safe layouts, and Lucide vector iconography.',
      ],
      [
        'PWA & Offline',
        'vite-plugin-pwa + Workbox',
        'Service worker registration (autoUpdate), runtime tile caching, and imported background scripts (sw-custom.js, sw-sos-sync.js).',
      ],
      [
        'Maps & Layers',
        'Leaflet 1.9 + Topo/Satellite',
        'Interactive trail and command maps using OpenTopoMap, OpenStreetMap, Esri World Imagery satellite, and Carto layers.',
      ],
      [
        'Ridge Weather',
        'Open-Meteo API (keyless)',
        'Client-side elevation-aware ridge weather (temp, feels-like, wind, gusts, humidity, visibility, pressure, 24h past rainfall).',
      ],
      [
        'Cloud Database',
        'Firebase Firestore (Spark)',
        'Real-time safety_sessions sync, party beacons, trail_condition_pins, and token-secured read-only ?track= views.',
      ],
      [
        'Local Storage',
        'IndexedDB (idb v8) + localStorage',
        'Offline queues for slim GPS breadcrumbs, condition pins, buddy relays, checklists, junctions, and instant reload recovery.',
      ],
      [
        'Location API',
        'Geolocation watchPosition',
        'Continuous high-accuracy latitude, longitude, altitude, heading, and accuracy sampling with drift/spike filtering.',
      ],
      [
        'Motion Sensors',
        'DeviceMotion & Orientation',
        'Acceleration spike (>2.8g) fall detection, 30s post-impact stillness analysis, and live magnetic compass dial.',
      ],
      [
        'Power & Screen',
        'Screen Wake Lock + Battery API',
        'Keeps screen active during recorded hikes; monitors charge percentage to trigger OLED Survival Mode at <=20% / <=10%.',
      ],
      [
        'Alerts & Signals',
        'Torch API + Web Audio + Vibrate',
        'MediaStreamTrack LED flashlight/Morse SOS strobe, iOS white-screen beacon fallback, warning chimes, and haptic cues.',
      ],
      [
        'Export & QR',
        'jsPDF 4.2 + qrcode + Canvas',
        'Offline A4 PDF Field Guide (this document), buddy pairing QR codes, and 1080x1920 / 1080x1080 PNG hike summary cards.',
      ],
      [
        'Watchdog Cron',
        'api/hazards.ts?type=watchdog',
        'Zero-extra-function Vercel route invoked every 10-15 min by free external cron (cron-job.org) to monitor overdue sessions.',
      ],
    ],
    { fontSize: 7.5 }
  );

  // =========================================================================
  // SECTION 3 — COMPLETE BUTTON, TOOL & FEATURE REFERENCE
  // =========================================================================
  addSectionHeader(
    '03',
    'Button, Tool & Feature Reference',
    'Every Control & Offline Capability'
  );

  addParagraph(
    'The table below lists every interactive button, toggle, badge, and modal control across the hiker tracker, Find My Party beacons, and Admin Trail Monitor Command dashboard.'
  );

  drawTable(
    ['Control / Feature', 'Location / Icon', 'What It Does', 'Offline'],
    [39, 31, 88, 22],
    [
      [
        'Start Safe Check-In',
        'Passport View / Shield',
        'Creates session record, selects trail & expected return ETA, opens WhatsApp pre-filled link, and arms 5-min start failsafe.',
        'Queued',
      ],
      [
        'Pre-Hike Checklist',
        'Check-In / Checklist',
        'Interactive EN/BM gear & readiness check (water, shell, light, powerbank, permit). Summary injects into SAR radio script.',
        'Yes (IDB)',
      ],
      [
        'Pause / Resume Hike',
        'Active HUD / Pause-Play',
        'Pauses active breadcrumb recording without closing the session; resuming adds a clean segment break against teleport spikes.',
        'Yes',
      ],
      [
        'Check-Out Safely',
        'Active HUD / Check',
        'Synchronously stops watchPosition and all overdue/inactivity timers, marks session completed, and clears active alert banners.',
        'Queued',
      ],
      [
        'Quick Ping',
        'Active HUD / Pin',
        'Logs a timestamped GPS coordinate, elevation, and accuracy mark at summits or junctions into offline storage and cloud queue.',
        'Queued',
      ],
      [
        'Safe Rest Stop Timer',
        'Active HUD / Coffee',
        'Sets a rest window with +15 min extend button. Auto-resumes on >30m movement and gives a gentle reminder 2 min after expiry.',
        'Yes',
      ],
      [
        'Inactivity Selector',
        'Active HUD / Timer Pill',
        'Cycles Smart Inactivity alert threshold between 10, 15, and 30 minutes of zero detected movement.',
        'Yes',
      ],
      [
        'Fall / Stillness Alert',
        'Auto Overlay / Alert',
        'Monitors >2.8g impact spikes followed by 30s stillness, then triggers a 45s audible/haptic countdown before auto-SOS.',
        'Yes',
      ],
      [
        'Battery Survival Mode',
        'HUD / Battery Icon',
        'Manual or auto (<=20% / <=10%) OLED black-box mode that pauses map animations and widens cloud sync to 90s intervals.',
        'Yes',
      ],
      [
        'Torch / Morse SOS',
        'Safety Tools / Flashlight',
        'Drives hardware LED flashlight or Morse SOS strobe; automatically falls back to pure-white/pulsing Screen Beacon on iOS Safari.',
        'Yes',
      ],
      [
        'Elevation Profile Bar',
        'Active HUD / Chart',
        'Displays live ascent/descent sparkline, current ridge elevation, and progress along the selected Cameron Highlands trail.',
        'Yes',
      ],
      [
        'Safe Return Clock',
        'Active HUD / Sunset',
        'Client-side NOAA solar calculation at 4.47N, 101.38E showing local sunset time and 45-min turnaround buffer countdown.',
        'Yes',
      ],
      [
        'Junction Waypoints',
        'Trail View / Signpost',
        'Shows key trail junctions, compass bearings, and local reference notes cached in IndexedDB for zero-signal navigation.',
        'Yes (IDB)',
      ],
      [
        'Trail Condition Pin',
        'Floating FAB / 4 Icons',
        'Drops community hazard pins (mud, fallen tree, washout, fog) queued locally and batch-flushed via arrayUnion when online.',
        'Queued',
      ],
      [
        'Buddy Pair (QR)',
        'Safety Tools / QR',
        'Generates a pairing QR code and scans a partner code via BarcodeDetector (with manual paste) for batched buddy relay pings.',
        'Queued',
      ],
      [
        'Find My Party Beacon',
        'Dock / Users Icon',
        'Live group map using a short share code or ?beacon= link, showing member distances, bearings, and staleness indicators.',
        'Cached',
      ],
      [
        'Meetup Pin',
        'Party Map / Flag',
        'Drops a shared rendezvous coordinate and countdown card visible to all beacon members with one-tap map placement.',
        'Queued',
      ],
      [
        'Party Status Pings',
        'Party Bar / Quick Pills',
        'One-tap broadcasts (OK, Rest, Regroup, Low Battery, SOS) persisted locally while offline and flushed when reconnected.',
        'Queued',
      ],
      [
        'Live Share Link',
        'Active HUD / Share',
        'Copies/shares token-secured read-only ?track=<sessionId> URL showing live GPS, altitude, battery, and breadcrumb trail.',
        'Link Ready',
      ],
      [
        'Smart SOS & SMS',
        'HUD / Red SOS Button',
        'Fires priority SOS state with 1-tap WhatsApp and offline sms: URI fallback containing DMS coordinates, altitude & map link.',
        'SMS Ready',
      ],
      [
        'Hike Summary Card',
        'Check-Out / Image',
        'Renders shareable 1080x1920 (Story) or 1080x1080 (Square) PNG stats card client-side via HTML5 Canvas and Web Share API.',
        'Yes',
      ],
      [
        'SAR Handoff & BM Toggle',
        'Command / Radio Icon',
        'Builds plain-text EN or Bahasa Malaysia radio dispatch script (DMS, accuracy, ETA, checklist summary) with 1-tap copy/share.',
        'Yes',
      ],
      [
        'Trail Monitor Command',
        'Admin / Radar Icon',
        'Admin & Guide console with 6-card Live Ridge Weather, mud risk banner, filter pills (SOS/Overdue/Weak/Low Bat), & Ops Report.',
        'Online',
      ],
      [
        'Overdue Watchdog',
        'Serverless / Cron',
        'Automated check on api/hazards.ts?type=watchdog every 10-15 min flagging hikers past expected return ETA without check-out.',
        'Server',
      ],
      [
        'Download PDF Guide',
        'Header & Check-In / PDF',
        'Generates this A4 portrait Field Guide & Technical Reference completely client-side via jsPDF for offline printing/reading.',
        'Yes',
      ],
    ],
    { fontSize: 7.1 }
  );

  // =========================================================================
  // SECTION 4 — STEP-BY-STEP INSTRUCTIONS ON HOW TO USE
  // =========================================================================
  addSectionHeader(
    '04',
    'Step-by-Step Instructions',
    'Field Operating Procedures'
  );

  addSubHeading('4.1 Pre-Hike Setup (At Town / Trailhead with Signal)');
  addBullets([
    'Open CamGo Highland Trails on Wi-Fi or 4G/5G and pan across your planned trail in Map View so OpenTopoMap and satellite tiles cache locally for 30 days.',
    'Grant Location permission set to "While Using the App" with Precise Location enabled. Avoid battery savers that kill GPS polling.',
    'On iOS Safari (iOS 13+), tap the sensor permission prompt to allow DeviceMotionEvent and DeviceOrientationEvent so fall detection and the compass dial function.',
    'Screen Wake Lock activates automatically while recording an active hike. On iOS devices where Wake Lock may pause during Low Power Mode or app switching, keep the screen dimmed inside your pack/pouch (avoid locking the phone) or enable Guided Access if continuous HUD display is desired.',
    'Complete the Pre-Hike Safety Checklist (water, rain shell, headlamp, powerbank, whistle, HSK permit confirmation). Items automatically populate the SAR Radio Script.',
  ]);

  addSubHeading('4.2 Starting & Pausing a Trail');
  addBullets([
    'Step 1: Select your trail (e.g., Gunung Irau, Gunung Brinchang, Gunung Berembun, Trail 10) and enter your name, party size, entry point, and Emergency Contact mobile number.',
    'Step 2: Set your realistic expected return time (ETA). Cross-check the Safe Return Clock (sunset minus 45-min turnaround buffer).',
    'Step 3: Tap "Start Safe Check-In". CamGo registers your session, opens a pre-filled WhatsApp message containing your live ?track= link, and arms the 5-minute start failsafe.',
    'Step 4: Send the WhatsApp or SMS message immediately to cancel the 5-minute failsafe reminder.',
    'To pause recording (e.g., during lunch at a hut), tap Pause. Tap Resume before walking; CamGo inserts a segment break so GPS jump distance is never miscounted.',
  ]);

  addSubHeading('4.3 Using Rest Stop Timer, Status Pings & Party Beacons');
  addBullets([
    'Tap "Rest Stop" to start a break countdown and pause movement alerts. Tap "+15 min" to extend. Walking more than 30m from the anchor coordinate automatically resumes hike tracking.',
    'Open "Find My Party" to create a group code or join via QR/code. Drop a Meetup Pin on the map so separated hikers see direction and countdown distance.',
    'Use one-tap Party Status Pings (OK, Resting, Regroup, Low Battery, SOS) to communicate quickly when voice calls fail on spotty mountain signals.',
    'Pair a hiking buddy via QR (Buddy Pair) to queue mutual relay pings locally in IndexedDB and flush them in one batched Firestore write when either phone regains coverage.',
  ]);

  addSubHeading('4.4 Triggering SOS & Offline SMS Fallback');
  addBullets([
    'Press and hold or tap the red Smart SOS button if injured, lost, or facing severe weather. Confirming triggers an audible alarm, logs an SOS event, and opens WhatsApp/SMS templates.',
    'Zero Data? Choose "Send SMS Fallback" (native sms: URI). Standard SMS travels over basic GSM towers even when 4G/LTE mobile data fails completely.',
    'Include the DMS coordinates displayed on the SOS card (e.g., 4deg 31\' 44.8" N 101deg 21\' 54.1" E) plus elevation and remaining battery percentage.',
    'Activate the Torch / Morse SOS Strobe after dark or in thick moss-forest mist. On iPhones without web torch control, the Screen Beacon switches to high-contrast white/pulsing strobe.',
  ]);

  addSubHeading('4.5 Sharing Live Tracking with Family & Guides');
  addBullets([
    'Tap "Share Live Link" in the active HUD to copy your token-secured ?track=<sessionId> URL.',
    'Emergency contacts opening the link see your latest known GPS breadcrumb trail, timestamp in MYT, altitude, phone battery, and 1-tap Google Maps directions.',
    'Authorized Malim Gunung guides and CamGo admins can monitor the same session from Trail Monitor Command and copy the EN or Bahasa Malaysia radio script with one tap.',
  ]);

  addSubHeading('4.6 Ending & Saving a Hike');
  addBullets([
    'When safely off the trailhead, tap "Check-Out / I\'m Safely Out". This immediately halts watchPosition, disarms all overdue and inactivity timers, and notifies your tracker as Completed.',
    'Ensure queued breadcrumbs flush while signal is active. Export your Hike Summary Card (1080x1920 Story or 1080x1080 Square PNG) to share or archive your distance and ascent stats.',
  ]);

  // =========================================================================
  // SECTION 5 — TECHNOLOGY & ARCHITECTURE FEATURES
  // =========================================================================
  addSectionHeader(
    '05',
    'Technology & Architecture',
    'Offline-First Design & Quota Efficiency'
  );

  addSubHeading('5.1 Offline-First Persistence & Reload Recovery');
  addParagraph(
    'CamGo stores active tracking state in two complementary browser layers: localStorage holds the lightweight session checkpoint so an accidental page refresh or OS tab kill resumes the hike immediately, while IndexedDB (idb v8, including camgo_highland_trails_extras_v1) queues GPS breadcrumbs, pre-hike checklists, cached junction waypoints, paired buddy records, and trail condition pins until connectivity recovers.'
  );

  addSubHeading('5.2 Canopy GPS Drift & Multipath Spike Filtering');
  addParagraph(
    'Under wet mossy-forest canopy, raw smartphone GPS fixes occasionally jump tens or hundreds of meters in a second. CamGo applies multi-stage filtering before appending a breadcrumb or adding to total distance:'
  );
  addBullets([
    'Teleport / Spike Rejection: Rejects fixes where implied speed exceeds 5.56 m/s (20 km/h) with displacement >15m inside a <300s window (bypassed cleanly on initial fix or post-pause segment resume).',
    'Accuracy Gate: Only treats movement fixes as high-confidence when accuracy is <=25m (or null if platform omits accuracy).',
    'Displacement Filter: Logs movement breadcrumbs at >=15m displacement while recording (25m passive tracking), or >=6m after >=20s elapsed.',
    'Stationary Heartbeat: Emits a single breadcrumb every 150 seconds (2.5 min) while resting so the live map confirms the session is still alive without bloating Firestore.',
  ]);

  addSubHeading('5.3 Haversine Distance & Forward Bearing Formula');
  addParagraph(
    'All breadcrumb distance totals, rest-stop >30m auto-resume triggers, retrace distances, and nearest-landmark lookups compute great-circle distance client-side with Earth radius R = 6,371,000 m:'
  );
  addCallout(
    'GREAT-CIRCLE FORMULA (HAVERSINE)',
    'a = sin^2(dLat / 2) + cos(lat1) * cos(lat2) * sin^2(dLon / 2)  |  c = 2 * atan2(sqrt(a), sqrt(1 - a))  |  distance (m) = 6,371,000 * c.  Forward compass bearing uses atan2(sin(dLon)*cos(lat2), cos(lat1)*sin(lat2) - sin(lat1)*cos(lat2)*cos(dLon)) normalized to 0-360 deg.',
    'emerald'
  );

  addSubHeading('5.4 Firestore Spark Quota Efficiency (arrayUnion Batch Sync)');
  addParagraph(
    'To stay well inside the Firebase Spark free tier daily write quota, CamGo NEVER writes raw 1-second GPS pings directly to Firestore. Instead, slim breadcrumbs, community trail condition pins, and buddy relay entries accumulate locally in IndexedDB and flush in batched single-document writes using Firestore arrayUnion when navigator.onLine recovers. Active session heartbeat updates are throttled to once every 30 seconds in normal mode and once every 90 seconds in OLED Battery Survival Mode.'
  );

  addSubHeading('5.5 PWA Caching & Background Sync Strategy');
  drawTable(
    ['Resource Pattern', 'Workbox Strategy', 'Limits & TTL', 'Purpose'],
    [54, 28, 36, 62],
    [
      [
        'App Shell (JS, CSS, HTML)',
        'Precache (autoUpdate)',
        'Up to 4 MB/file',
        'Instant offline app launch with skipWaiting & clientsClaim.',
      ],
      [
        'OpenTopoMap / OSM / Esri / Carto',
        'CacheFirst',
        '2,000 tiles / 30 days',
        'Full trail maps stay viewable inside zero-signal forest zones.',
      ],
      [
        'Leaflet CDN Assets',
        'CacheFirst',
        '50 entries / 90 days',
        'Keeps map controls & marker assets functional offline.',
      ],
      [
        'Google Fonts',
        'CacheFirst',
        '30 entries / 365 days',
        'Consistent typography with zero network wait.',
      ],
      [
        'Background Scripts',
        'importScripts',
        'sw-custom + sw-sos-sync',
        'Offline sync hooks; /api/ and *.pdf excluded from fallback.',
      ],
    ],
    { fontSize: 7.4 }
  );

  // =========================================================================
  // SECTION 6 — SAFETY THRESHOLDS & ESCALATION FLOW
  // =========================================================================
  addSectionHeader(
    '06',
    'Safety Thresholds & Escalation',
    'Automated Triggers, Timers & Fallbacks'
  );

  addParagraph(
    'Every automated safeguard inside CamGo Highland Trails operates on explicit, deterministic client-side timers (plus the zero-cost serverless Overdue Watchdog) so alerts remain predictable in the field.'
  );

  drawTable(
    ['Safety Trigger', 'Threshold / Window', 'Countdown / Repeat', 'Automated Action & Fallback'],
    [39, 35, 32, 74],
    [
      [
        '5-Min Start Failsafe',
        'Check-In started without WhatsApp/SMS confirmation',
        '5 min after start',
        'Reminds hiker to send live ?track= link; prepares emergency alert message if unconfirmed.',
      ],
      [
        'Smart Inactivity Monitor',
        'Zero motion for 10, 15, or 30 min (user selectable)',
        'Checked every 15s',
        'Launches 45s Dead-Man\'s Switch countdown with chime & haptic vibration before escalating.',
      ],
      [
        'Rest Stop Auto-Resume',
        '>30 m Haversine movement from rest anchor',
        'Immediate on GPS fix',
        'Automatically exits Rest mode, logs rest_resumed event, and resumes breadcrumb recording.',
      ],
      [
        'Rest Stop Overdue',
        'Active rest passes target restUntil timestamp',
        '2 min (120s) grace',
        'Flags rest expired state and gently reminds hiker to resume or extend (+15 min).',
      ],
      [
        'Fall / Impact Detection',
        'Acceleration spike >2.8g + stillness check',
        '30s stillness check',
        'Cancels automatically if steady movement resumes; otherwise escalates to 45s countdown.',
      ],
      [
        'Dead-Man\'s Countdown',
        'Confirmed fall or inactivity event',
        '45s haptic + chime',
        'Allows 1-tap "I\'m OK" cancel; if unanswered, activates SOS state & SMS/WhatsApp payload.',
      ],
      [
        'Battery Warning Tier',
        'Battery <=20% (not charging)',
        'One-shot callback',
        'Prompts/enables OLED Survival Mode, warns if Torch is active, prepares low-battery alert.',
      ],
      [
        'Battery Critical Tier',
        'Battery <=10% (<=5% Party)',
        'Sync slowed to 90s',
        'Last-gasp session telemetry push & OLED black-box mode. Party beacon sends auto-ping at <=5%.',
      ],
      [
        'Overdue Check-Out / ETA',
        'Past expected return time without check-out',
        'Cron every 10-15 min',
        'Client displays red Overdue banner + SMS/WhatsApp. Server watchdog (api/hazards.ts) flags overdue.',
      ],
    ],
    { fontSize: 7.3 }
  );

  addSubHeading('6.1 Visual Escalation Flow');
  ensureSpace(46);

  const flowY = y + 2;
  const steps = [
    { label: '1. DETECT', detail: '>2.8g / Still / ETA', color: COLORS.teal },
    { label: '2. VERIFY', detail: '30s Stillness Check', color: COLORS.amberBorder },
    { label: '3. WARN', detail: '45s Haptic + Chime', color: [234, 88, 12] as Rgb },
    { label: '4. ESCALATE', detail: 'SOS + SMS + Watchdog', color: COLORS.roseBorder },
  ];
  const boxW = 39.5;
  const gapW = 7.3;

  steps.forEach((st, idx) => {
    const bx = PAGE.marginX + idx * (boxW + gapW);
    setFill(st.color);
    doc.roundedRect(bx, flowY, boxW, 20, 2.2, 2.2, 'F');
    setText(COLORS.white);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text(st.label, bx + boxW / 2, flowY + 8, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.text(st.detail, bx + boxW / 2, flowY + 14, { align: 'center' });

    if (idx < steps.length - 1) {
      const ax = bx + boxW + 1.2;
      const ay = flowY + 10;
      setDraw(COLORS.muted);
      doc.setLineWidth(0.5);
      doc.line(ax, ay, ax + gapW - 2.4, ay);
      setFill(COLORS.muted);
      doc.triangle(ax + gapW - 2.0, ay, ax + gapW - 4.1, ay - 1.5, ax + gapW - 4.1, ay + 1.5, 'F');
    }
  });

  // Cancel branch note
  setFill(COLORS.emeraldSoft);
  setDraw(COLORS.emerald);
  doc.setLineWidth(0.28);
  doc.roundedRect(PAGE.marginX, flowY + 25, CONTENT_W, 11, 1.8, 1.8, 'FD');
  setText(COLORS.forest);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.9);
  doc.text(
    'FALSE-ALARM SAFETY EXIT: Moving steadily during the 30s check OR tapping "I\'m OK" during the 45s countdown resets the monitor immediately.',
    PAGE.marginX + CONTENT_W / 2,
    flowY + 31.8,
    { align: 'center' }
  );
  y = flowY + 42;

  // =========================================================================
  // SECTION 7 — EMERGENCY CONTACTS & COMPLIANCE NOTES
  // =========================================================================
  addSectionHeader(
    '07',
    'Emergency Contacts & Compliance',
    'Malaysia Agencies, HSK Permits & Fixes'
  );

  addSubHeading('7.1 Official Malaysia Emergency Services');
  drawTable(
    ['Agency / Service', 'Contact / Channel', 'When to Contact'],
    [48, 42, 90],
    [
      [
        'MERS 999 (National Emergency)',
        'Dial 999 (24/7)',
        'Primary free dispatch number for ALL life-threatening emergencies — connects PDRM, BOMBA, APM, and medical.',
      ],
      [
        'PDRM (Polis Diraja Malaysia)',
        'Via 999 / Local IPD Tanah Rata',
        'Missing person reports, overdue hiker formal lodgement, trailhead police check-in confirmation.',
      ],
      [
        'BOMBA / JBPM (Fire & Rescue)',
        'Via 999 / Nearest Station',
        'Technical mountain Search & Rescue (SAR), cliff/ravine extraction, injured hiker evacuation.',
      ],
      [
        'APM (Civil Defence Force)',
        'Via 999 / Local Office',
        'Landslide support, severe weather response, logistics & joint rescue operations.',
      ],
      [
        'PMGCH (Malim Gunung Assoc.)',
        'Facebook: PMGCH Official',
        'Licensed Cameron Highlands mountain guides (MGP) for permit guidance and group escort.',
      ],
    ]
  );

  addCallout(
    'PERMANENT FOREST RESERVE (HSK) PERMIT & MALIM GUNUNG (MGP) REMINDER',
    'Under Pahang State Forestry Department regulations, entering trails inside Permanent Forest Reserves (Hutan Simpanan Kekal / HSK) in Cameron Highlands requires an official Forestry Permit. For high-altitude peaks such as Gunung Irau (Trail 14, strictly enforced past the boardwalk), a registered Malim Gunung Perhutanan (MGP) guide is mandatory (maximum 7 hikers per licensed MGP). CamGo supports safety coordination and does NOT replace official permits or licensed guides.',
    'amber'
  );

  addSubHeading('7.2 Quick Field Troubleshooting');
  drawTable(
    ['Issue Observed', 'Likely Cause', 'Recommended Fix'],
    [46, 52, 82],
    [
      [
        'GPS accuracy >50m or drifting',
        'Dense wet canopy, cloud cover, or indoor/valley multipath.',
        'Step briefly into a ridge clearing; verify Precise Location is ON. CamGo auto-rejects >20 km/h spikes.',
      ],
      [
        'No fall/compass response on iOS',
        'iOS 13+ blocks DeviceMotion/Orientation until tapped.',
        'Open Safety Passport and tap the sensor permission prompt. Grant access inside Safari.',
      ],
      [
        'Screen keeps dimming / locking',
        'iOS Low Power Mode or switching tabs pauses Wake Lock.',
        'Disable Low Power Mode or keep Safari open and dimmed in a pouch; carry a powerbank.',
      ],
      [
        'Queued pins not appearing online',
        'Device offline or weak mountain edge signal.',
        'Pins remain safe in IndexedDB and auto-flush via arrayUnion once stable signal resumes.',
      ],
      [
        'Rapid battery drain in cold mist',
        'Cold temps + bright screen + continuous GPS.',
        'Enable OLED Battery Survival Mode manually (auto triggers at <=20%) and turn off torch.',
      ],
      [
        'Accidentally closed browser tab',
        'OS memory reclaim or stray tap.',
        'Reopen CamGo Highland Trails; localStorage checkpoint restores active session automatically.',
      ],
    ],
    { fontSize: 7.4 }
  );

  // Printable Pre-Departure Field Sign-Off Box
  ensureSpace(34);
  setFill(COLORS.rowAlt);
  setDraw(COLORS.forest);
  doc.setLineWidth(0.35);
  doc.roundedRect(PAGE.marginX, y, CONTENT_W, 30, 2, 2, 'FD');

  setText(COLORS.forest);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text('PRINTABLE PRE-DEPARTURE FIELD RECORD (OPTIONAL COPY FOR VEHICLE / CONTACT)', PAGE.marginX + 5, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  setText(COLORS.body);
  doc.text('Hiker / Lead Name: _________________________________', PAGE.marginX + 5, y + 13.5);
  doc.text('Party Size: _________', PAGE.marginX + 125, y + 13.5);
  doc.text('Trail & Entry Point: _________________________________', PAGE.marginX + 5, y + 20.5);
  doc.text('ETA (MYT): __________', PAGE.marginX + 125, y + 20.5);
  doc.text('Emergency Contact: _________________________________', PAGE.marginX + 5, y + 27);
  doc.text('HSK Permit #: _______', PAGE.marginX + 125, y + 27);

  // =========================================================================
  // FILL TABLE OF CONTENTS (Page 2) WITH EXACT RECORDED PAGE NUMBERS
  // =========================================================================
  doc.setPage(tocPage);
  y = PAGE.topY;

  setText(COLORS.teal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('NAVIGATION', PAGE.marginX, y + 2);
  setText(COLORS.forest);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.text('Table of Contents', PAGE.marginX, y + 10);
  setDraw(COLORS.emerald);
  doc.setLineWidth(0.7);
  doc.line(PAGE.marginX, y + 13.5, PAGE.marginX + 42, y + 13.5);
  y += 24;

  tocEntries.forEach((entry) => {
    setFill(COLORS.emeraldSoft);
    doc.roundedRect(PAGE.marginX, y - 5.2, 10.5, 7.6, 1.5, 1.5, 'F');
    setText(COLORS.forest);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(entry.number, PAGE.marginX + 5.25, y - 0.1, { align: 'center' });

    setText(COLORS.ink);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(entry.title, PAGE.marginX + 14, y - 0.1);

    // Dot leader
    const titleW = doc.getTextWidth(entry.title);
    const pageStr = `${entry.page}`;
    const pageW = doc.getTextWidth(pageStr);
    const leaderStart = PAGE.marginX + 14 + titleW + 3;
    const leaderEnd = PAGE.w - PAGE.marginX - pageW - 3;
    if (leaderEnd > leaderStart) {
      setText(COLORS.border);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      let dx = leaderStart;
      while (dx < leaderEnd) {
        doc.text('.', dx, y - 0.1);
        dx += 2.2;
      }
    }

    setText(COLORS.forest);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(pageStr, PAGE.w - PAGE.marginX, y - 0.1, { align: 'right' });

    setText(COLORS.muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.text(entry.subtitle, PAGE.marginX + 14, y + 5.2);

    setDraw(COLORS.border);
    doc.setLineWidth(0.16);
    doc.line(PAGE.marginX, y + 9, PAGE.w - PAGE.marginX, y + 9);
    y += 16.5;
  });

  // Note card below TOC
  y += 10;
  addCallout(
    'HOW TO USE THIS GUIDE OFFLINE',
    'This PDF was generated directly on your device with zero server uploads or bandwidth costs. Save it to your Files / Books app or print it double-sided on A4 paper before heading into Cameron Highlands Permanent Forest Reserves (HSK). Always verify current weather, trail closures, and permit validity before departure.',
    'emerald'
  );

  // =========================================================================
  // RUNNING HEADERS & FOOTERS ON ALL PAGES EXCEPT COVER
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 2; p <= totalPages; p++) {
    doc.setPage(p);

    // Header
    setDraw(COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(PAGE.marginX, 14.5, PAGE.w - PAGE.marginX, 14.5);
    setText(COLORS.forest);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('CAMGO HIGHLAND TRAILS', PAGE.marginX, 12.2);
    setText(COLORS.muted);
    doc.setFont('helvetica', 'normal');
    doc.text('Field Guide & Technical Reference', PAGE.w - PAGE.marginX, 12.2, { align: 'right' });

    // Footer
    setDraw(COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(PAGE.marginX, 286, PAGE.w - PAGE.marginX, 286);
    setText(COLORS.muted);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text('camgo.my  |  Offline-Ready A4 Field Guide  |  Emergency: 999 (MERS)', PAGE.marginX, 290.5);
    setText(COLORS.forest);
    doc.setFont('helvetica', 'bold');
    doc.text(`Page ${p} of ${totalPages}`, PAGE.w - PAGE.marginX, 290.5, { align: 'right' });
  }

  doc.save(
    options.filename || 'CamGo-Highland-Trails-Field-Guide-and-Technical-Reference.pdf'
  );
}
