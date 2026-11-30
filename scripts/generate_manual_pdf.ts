import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';

function buildManualPdf() {
  const outputPathPublic = path.join(process.cwd(), 'public', 'camgo_user_manual.pdf');
  const outputPathRoot = path.join(process.cwd(), 'camgo_user_manual.pdf');
  const artifactsDir = '/.aistudio/artifacts/brain/dcffcebb-3413-4fd0-aee5-9deeaa13ee61';
  const outputPathArtifact = path.join(artifactsDir, 'camgo_user_manual.pdf');

  // Create PDF Document (A4 size: 595.28 x 841.89 points)
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 54, bottom: 54, left: 54, right: 54 },
    bufferPages: true,
    info: {
      Title: 'CamGo (camgo.my) — Official Visitor & User Manual',
      Author: 'CamGo Regional Travel & Safety Portal (Cameron Highlands, Malaysia)',
      Subject: 'Comprehensive User Guide, Navigation Engine, Offline SOS & Travel Manual',
      Keywords: 'Cameron Highlands, CamGo, Travel, Navigation, Offline SOS, PWA, Incident Reporting, Homestay',
    },
  });

  const writeStreamPublic = fs.createWriteStream(outputPathPublic);
  doc.pipe(writeStreamPublic);

  const colors = {
    forestDark: '#0f172a',
    emeraldPrimary: '#059669',
    emeraldLight: '#10b981',
    emeraldBg: '#ecfdf5',
    emeraldBorder: '#a7f3d0',
    slateDark: '#1e293b',
    slateMedium: '#475569',
    slateLight: '#f8fafc',
    slateBorder: '#e2e8f0',
    amberWarning: '#d97706',
    amberBg: '#fffbeb',
    amberBorder: '#fde68a',
    roseAlert: '#dc2626',
    roseBg: '#fef2f2',
    roseBorder: '#fecaca',
    blueInfo: '#0284c7',
    blueBg: '#f0f9ff',
    blueBorder: '#bae6fd',
    white: '#ffffff',
  };

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const contentWidth = pageWidth - 108; // 487.28 pt

  // ==========================================
  // PAGE 1: COVER PAGE
  // ==========================================
  
  // Background gradient banner on top
  doc.rect(0, 0, pageWidth, 280).fill('#092e20');
  
  // Decorative geometric accents
  doc.rect(0, 274, pageWidth, 6).fill(colors.emeraldLight);
  doc.circle(pageWidth - 60, 60, 100).fillOpacity(0.08).fill('#ffffff');
  doc.circle(pageWidth - 30, 180, 70).fillOpacity(0.06).fill('#ffffff');
  doc.fillOpacity(1.0);

  // App Badge & Brand
  doc.roundedRect(54, 45, 140, 26, 6).fill('#04472f');
  doc.fontSize(11).font('Helvetica-Bold').fillColor(colors.emeraldLight)
     .text('CAMGO.MY • OFFICIAL', 64, 52);

  // Main Title
  doc.fontSize(28).font('Helvetica-Bold').fillColor(colors.white)
     .text('CamGo Visitor Manual', 54, 90, { width: contentWidth - 40 });
  
  doc.fontSize(14).font('Helvetica').fillColor('#9ae6b4')
     .text('Comprehensive Official Travel, Navigation & Emergency User Guide', 54, 128, { width: contentWidth - 40 });

  doc.fontSize(10).font('Helvetica').fillColor('#e2e8f0')
     .text('A Progressive Web Application (PWA) built specifically for Cameron Highlands, Malaysia. Featuring Zero-Signal Offline Emergency SOS, Real-Time Leaflet Navigation with Bahasa Malaysia (ms-MY) TTS, Community Incident Reporting, and Verified Homestay Anti-Bypass Booking.', 54, 155, { width: contentWidth - 60, lineGap: 3 });

  // Metadata Card on Cover
  const metaY = 310;
  doc.roundedRect(54, metaY, contentWidth, 135, 10).fillAndStroke(colors.slateLight, colors.slateBorder);
  
  doc.fontSize(11.5).font('Helvetica-Bold').fillColor(colors.forestDark)
     .text('Document Metadata & System Overview', 74, metaY + 14);
  
  const metaItems = [
    { label: 'Application Platform:', val: 'CamGo Regional Travel & Safety Portal (PWA)' },
    { label: 'Target Region:', val: 'Cameron Highlands (9 Townships: Tanah Rata to Blue Valley)' },
    { label: 'Core Framework:', val: 'React 19 + TypeScript + Vite + Tailwind CSS + Leaflet' },
    { label: 'Offline Resilience:', val: 'IndexedDB Local Queue + Background Sync API' },
    { label: 'Voice Localization:', val: 'Bahasa Malaysia (ms-MY) Neural & Native Speech Engines' },
    { label: 'Last Compilation:', val: new Date().toLocaleDateString('en-MY', { day: 'numeric', month: 'long', year: 'numeric' }) },
  ];

  metaItems.forEach((item, idx) => {
    const rowY = metaY + 36 + idx * 15;
    doc.fontSize(9).font('Helvetica-Bold').fillColor(colors.slateMedium).text(item.label, 74, rowY, { width: 150 });
    doc.fontSize(9).font('Helvetica').fillColor(colors.forestDark).text(item.val, 220, rowY, { width: contentWidth - 180 });
  });

  // Table of Contents Preview Cards (Public Visitor Chapters 01 to 10)
  const tocY = 470;
  doc.fontSize(13.5).font('Helvetica-Bold').fillColor(colors.forestDark).text('Manual Chapters & Features', 54, tocY);

  const chapters = [
    { num: '01', title: 'System Access & PWA Installation', desc: 'Mobile install, offline cache & multilingual toggle' },
    { num: '02', title: 'Interactive Map & Turn-by-Turn Navigation', desc: 'Topography, 9 townships, 3D Driver HUD & ms-MY audio' },
    { num: '03', title: 'Community Incident Reporting & Live Marquee', desc: 'Precise GPS sharing, photo evidence & consensus voting' },
    { num: '04', title: 'Zero-Signal Offline SOS & Emergency Services', desc: 'IndexedDB queue, background sync & emergency directory' },
    { num: '05', title: 'Accommodation Anti-Bypass & Homestay Booking', desc: 'Pay-to-Reveal deposit engine & check-in QR pass' },
    { num: '06', title: 'Township Portals, Amenities & Directories', desc: 'Clinics, mechanics, prayer times & smart parking / EV' },
    { num: '07', title: 'Offline Trail & Hiking Engine', desc: 'Trail 1-14 profiles, difficulty ratings & offline maps' },
    { num: '08', title: 'Community Chat Lounge & Walkie-Talkie PTT', desc: 'Real-time multi-channel chat & driver convoy audio' },
    { num: '09', title: 'Vendor Onboarding & Business Directory', desc: 'Business listings, operational badges & services' },
    { num: '10', title: 'Emergency Quick Reference & FAQs', desc: 'Emergency hotlines, hospital contacts & troubleshooting' },
  ];

  chapters.forEach((chap, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cardX = 54 + col * (contentWidth / 2 + 5);
    const cardY = tocY + 22 + row * 52;
    const cardW = contentWidth / 2 - 5;

    doc.roundedRect(cardX, cardY, cardW, 46, 6).fillAndStroke(colors.white, colors.slateBorder);
    doc.roundedRect(cardX, cardY, 26, 46, 6).fill(colors.emeraldBg);
    doc.fontSize(10).font('Helvetica-Bold').fillColor(colors.emeraldPrimary).text(chap.num, cardX + 5, cardY + 16);
    doc.fontSize(9).font('Helvetica-Bold').fillColor(colors.forestDark).text(chap.title, cardX + 32, cardY + 8, { width: cardW - 36, lineBreak: false });
    doc.fontSize(7.5).font('Helvetica').fillColor(colors.slateMedium).text(chap.desc, cardX + 32, cardY + 24, { width: cardW - 36, lineBreak: false });
  });

  // Footer on cover
  doc.fontSize(8.5).font('Helvetica-Oblique').fillColor(colors.slateMedium)
     .text('Produced exclusively for visitors, tourists, and travelers exploring Cameron Highlands.', 54, 765, { align: 'center', width: contentWidth });

  // ==========================================
  // HELPER FUNCTIONS FOR CHAPTERS
  // ==========================================
  function addChapterHeader(chapterNum: string, title: string, subtitle: string) {
    doc.addPage();
    
    // Top Chapter Banner
    doc.roundedRect(54, 54, contentWidth, 48, 8).fill(colors.forestDark);
    doc.roundedRect(54, 54, 8, 48, 4).fill(colors.emeraldLight);

    doc.fontSize(9).font('Helvetica-Bold').fillColor(colors.emeraldLight)
       .text(`CHAPTER ${chapterNum} • VISITOR MANUAL`, 74, 64);
    doc.fontSize(14).font('Helvetica-Bold').fillColor(colors.white)
       .text(title, 74, 78, { width: contentWidth - 30 });

    doc.fontSize(9.5).font('Helvetica-Oblique').fillColor(colors.slateMedium)
       .text(subtitle, 54, 110, { width: contentWidth });

    doc.strokeColor(colors.slateBorder).lineWidth(1)
       .moveTo(54, 128).lineTo(54 + contentWidth, 128).stroke();
    
    doc.y = 138;
  }

  function addSubSection(heading: string, paragraphs: string[], items?: string[]) {
    if (doc.y > 680) doc.addPage();

    doc.moveDown(0.5);
    doc.fontSize(11.5).font('Helvetica-Bold').fillColor(colors.forestDark).text(heading);
    doc.moveDown(0.3);

    paragraphs.forEach((p) => {
      doc.fontSize(9).font('Helvetica').fillColor(colors.slateMedium).text(p, {
        width: contentWidth,
        lineGap: 2.5,
        align: 'justify',
      });
      doc.moveDown(0.3);
    });

    if (items && items.length > 0) {
      items.forEach((item) => {
        if (doc.y > 720) doc.addPage();
        doc.circle(62, doc.y + 4, 2.5).fill(colors.emeraldPrimary);
        doc.fontSize(8.8).font('Helvetica').fillColor(colors.forestDark).text(item, 72, doc.y, {
          width: contentWidth - 20,
          lineGap: 2,
        });
        doc.moveDown(0.2);
      });
    }
  }

  function addCalloutBox(type: 'tip' | 'warning' | 'alert' | 'info', title: string, text: string) {
    if (doc.y > 670) doc.addPage();
    doc.moveDown(0.4);

    let bg = colors.slateLight;
    let border = colors.slateBorder;
    let titleColor = colors.forestDark;

    if (type === 'tip') {
      bg = colors.emeraldBg;
      border = colors.emeraldBorder;
      titleColor = colors.emeraldPrimary;
    } else if (type === 'warning') {
      bg = colors.amberBg;
      border = colors.amberBorder;
      titleColor = colors.amberWarning;
    } else if (type === 'alert') {
      bg = colors.roseBg;
      border = colors.roseBorder;
      titleColor = colors.roseAlert;
    } else if (type === 'info') {
      bg = colors.blueBg;
      border = colors.blueBorder;
      titleColor = colors.blueInfo;
    }

    const boxY = doc.y;
    const boxWidth = contentWidth;
    
    doc.fontSize(8.5).font('Helvetica');
    const textHeight = doc.heightOfString(text, { width: boxWidth - 30 });
    const boxHeight = textHeight + 32;

    doc.roundedRect(54, boxY, boxWidth, boxHeight, 6).fillAndStroke(bg, border);
    doc.roundedRect(54, boxY, 5, boxHeight, 2).fill(titleColor);

    doc.fontSize(9.5).font('Helvetica-Bold').fillColor(titleColor)
       .text(title, 68, boxY + 8, { width: boxWidth - 30 });
    
    doc.fontSize(8.5).font('Helvetica').fillColor(colors.forestDark)
       .text(text, 68, boxY + 22, { width: boxWidth - 30, lineGap: 2 });

    doc.y = boxY + boxHeight + 10;
  }

  function addTable(headers: string[], rows: string[][], colWidths: number[]) {
    if (doc.y > 640) doc.addPage();
    doc.moveDown(0.4);

    const startX = 54;
    let currentY = doc.y;
    const rowHeight = 22;

    // Header
    doc.rect(startX, currentY, contentWidth, rowHeight).fill('#1e293b');
    let xOffset = startX;
    headers.forEach((h, idx) => {
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor(colors.white)
         .text(h, xOffset + 6, currentY + 6, { width: colWidths[idx] - 12 });
      xOffset += colWidths[idx];
    });

    currentY += rowHeight;

    // Rows
    rows.forEach((row, rIdx) => {
      if (currentY > 740) {
        doc.addPage();
        currentY = 54;
      }
      const isEven = rIdx % 2 === 0;
      doc.rect(startX, currentY, contentWidth, rowHeight).fill(isEven ? colors.white : colors.slateLight);
      doc.rect(startX, currentY, contentWidth, rowHeight).stroke(colors.slateBorder);

      let colX = startX;
      row.forEach((cell, cIdx) => {
        doc.fontSize(8).font('Helvetica').fillColor(colors.forestDark)
           .text(cell, colX + 6, currentY + 6, { width: colWidths[cIdx] - 12, lineBreak: false });
        colX += colWidths[cIdx];
      });

      currentY += rowHeight;
    });

    doc.y = currentY + 10;
  }

  // ==========================================
  // CHAPTER 1: SYSTEM ACCESS & PWA INSTALLATION
  // ==========================================
  addChapterHeader(
    '01',
    'System Access, Progressive Web App (PWA) & Offline Setup',
    'Installing CamGo on mobile and desktop devices for flawless zero-signal field operation.'
  );

  addSubSection(
    '1.1 Overview & Architecture',
    [
      'CamGo (camgo.my) is engineered as a zero-dependency Progressive Web Application (PWA). Unlike native store apps requiring hefty downloads, CamGo launches instantaneously in any modern browser (Chrome, Safari, Edge, Firefox) while delivering native-grade offline caching, background synchronization, and full-screen display.',
      'Because cellular reception frequently deteriorates between Ringlet and Blue Valley, the application automatically populates local cache assets upon first boot. This allows critical features—such as offline emergency SOS, trail guides, homestay vouchers, and cached topography maps—to remain functional without cellular or Wi-Fi connectivity.',
    ]
  );

  addSubSection(
    '1.2 Installation Instructions (Add to Home Screen)',
    [
      'To experience CamGo in native standalone mode with full hardware sensor access (GPS, device compass, audio engine), follow the platform-specific steps below:',
    ],
    [
      'iOS Safari: Tap the "Share" icon (square with arrow) at the bottom of the screen, scroll down, and tap "Add to Home Screen" (+). Confirm the name "CamGo" and tap "Add".',
      'Android Google Chrome: Tap the top right menu (three vertical dots) or tap the prominent "Install CamGo App" banner at the top of the interface. Select "Install".',
      'Desktop (Windows / macOS / Linux Chrome & Edge): Click the install monitor icon located on the right side of the URL omnibox to create a desktop standalone window.',
    ]
  );

  addCalloutBox(
    'tip',
    'PRO TIP: First Boot Cache Warm-up',
    'Open CamGo while connected to high-speed hotel or cafe Wi-Fi before embarking on mountain treks. The service worker will automatically pre-cache offline map tiles, 9-township emergency directory, and local trail databases.'
  );

  addSubSection(
    '1.3 Language & Localization Settings',
    [
      'CamGo natively supports English (EN) and Bahasa Malaysia (BM). Users can instantly toggle between languages via the globe selector on the top navigation bar or mobile settings menu.',
      'Localization encompasses map place descriptions, highland safety advisories, prayer times, turn-by-turn navigation audio prompts, and emergency reporting drawers.',
    ]
  );

  // ==========================================
  // CHAPTER 2: INTERACTIVE MAP & NAVIGATION
  // ==========================================
  addChapterHeader(
    '02',
    'Interactive Map & Turn-by-Turn Mountain Navigation',
    'Highland terrain mapping, 9-township elevation corridors, TomTom traffic flow, and BM voice audio.'
  );

  addSubSection(
    '2.1 Highland Leaflet Map Controls & Topography',
    [
      'The core of CamGo is an interactive Leaflet mapping engine optimized for winding mountain corridors. Unlike generic flat maps, CamGo visualizes elevation contours, narrow bypass routes, and real-time choke points across the Cameron Highlands plateau.',
      'Key Interactive Controls available on the map interface include:',
    ],
    [
      'Township Hub Quick Jumps: Instant camera centering across all 9 administrative townships (Tanah Rata, Brinchang, Kea Farm, Ringlet, Kampung Raja, Tringkap, Kuala Terla, Bertam Valley, and Blue Valley) with elevation tags.',
      'Layer Mode Switcher: Seamlessly toggle between High-Contrast Dark Mode (night navigation), Detailed Mountain Terrain, and Satellite Aerial Hybrid tiles.',
      'Multi-Category Points of Interest (POI): Filter verified attractions, restaurants, steamboats, night markets, public toilets, petrol stations, and suraus with live open/closed status badges.',
    ]
  );

  addTable(
    ['Township Hub', 'Avg Elevation', 'Key Corridors & Choke Points', 'Characteristics'],
    [
      ['Kea Farm', '1,610 m', 'FT 59 Market Stretch', 'Agro-tourism center, extreme holiday congestion'],
      ['Brinchang', '1,540 m', 'Centum / Golden Hills Bypass', 'Commercial hub, night markets, hotels'],
      ['Tanah Rata', '1,440 m', 'Main Federal Route 59', 'Administrative center, hospitals, banks, bus terminal'],
      ['Ringlet', '1,135 m', 'Jalan Tapah (FT 59) Entrance', 'Southern gateway, agricultural nurseries, dam access'],
      ['Kampung Raja', '1,280 m', 'Simpang Pulai (FT 185) Link', 'Northern highland logistics, vegetable wholesale hub'],
    ],
    [100, 75, 160, 152]
  );

  addSubSection(
    '2.2 Turn-by-Turn Audio Navigation & True Bahasa Malaysia (ms-MY) TTS',
    [
      'CamGo features an intelligent speech synthesis and route-guidance engine engineered to prevent common speech synthesis failures on local Malaysian roads. Most mobile browsers mistakenly default to Indonesian (id-ID) or English when reading Malay text, garbling local town and route names.',
      'CamGo resolves this via a multi-tier audio localization module:',
    ],
    [
      'Strict Voice Matcher: Inspects the device speech synthesis profiles and isolates verified "ms-MY" or regional "ms" voices while strictly rejecting Indonesian "id" profiles.',
      'Navigation Text Normalization Utility: Expands driving abbreviations in real-time before sending payloads to speech engines (e.g. converting "KM" to "Kilometer", "Jln" to "Jalan", "Simp." to "Simpang", and "Bt." to "Bukit"). Local highland landmarks such as "Kea Farm" are phonetically tuned to avoid awkward automated pronunciation.',
      'Voice Missing Banner: If a device lacks a native Malaysian voice pack, CamGo presents a non-intrusive prompt ("Perlukan Suara Panduan BM?") guiding users to enable high-quality local speech synthesis in phone settings.',
      '3D Driver Cockpit Mode: Tap the steering wheel icon to enter full-screen navigation HUD mode with real-time speed calculation, heading compass, and upcoming manoeuvre display.',
    ]
  );

  addCalloutBox(
    'info',
    'TomTom Traffic Flow & Congestion Engine',
    'CamGo integrates TomTom live flow segments for Federal Route 59 (Tapah-Ringlet) and Federal Route 185 (Simpang Pulai). Color-coded polyline segments (Green = Smooth, Yellow = Heavy, Red/Purple = Severe Crawl) update dynamically to calculate realistic winding travel times.'
  );

  // ==========================================
  // CHAPTER 3: COMMUNITY INCIDENT REPORTING
  // ==========================================
  addChapterHeader(
    '03',
    'Community Incident Reporting & Live Broadcast Ticker',
    'Crowdsourced hazard reporting, precise GPS coordinate capture, photo evidence, and peer consensus.'
  );

  addSubSection(
    '3.1 Reporting an Incident on Cameron Roads',
    [
      'Highland weather and terrain frequently cause sudden tree falls, landslides, flash puddles, and heavy holiday gridlocks. CamGo empowers drivers and local residents to broadcast verified alerts to the community within seconds.',
      'How to Submit a Report via the Community Reporting Modal:',
    ],
    [
      'Step 1 — Open the Form: Tap the prominent "Report Incident" button in the map tools menu or the "+" button on the left of the bottom ticker banner.',
      'Step 2 — Select Hazard Category: Choose from Landslide (Tanah Runtuh), Accident (Kemalangan), Fallen Tree (Pokok Tumbang), Roadblock (Sekatan Trafik), Flood/Puddle (Takungan Air), or General Hazard.',
      'Step 3 — Severity & Title: Assign a severity level (Low, Moderate, High, Critical) and enter a clear title (e.g., "Pokok Tumbang di Pos Slim KM 34").',
      'Step 4 — Precise GPS Coordinates: Tap "Guna GPS Semasa" (Get Current GPS) to auto-fill high-accuracy device coordinates, or manually adjust latitude and longitude inputs.',
      'Step 5 — Visual Evidence (Multimedia Upload): Click the camera box to attach a compressed photograph of the incident from your camera roll or live shutter.',
      'Step 6 — Submit for Review: Tap "Hantar untuk Semakan". Reports are reviewed and broadcasted in real-time by community moderators.',
    ]
  );

  addSubSection(
    '3.2 Live Rolling Marquee Ticker Banner',
    [
      'Approved community announcements and active hazard alerts stream continuously across the bottom rolling marquee ticker (positioned strictly above the mobile sticky navigation bar).',
      'Features of the Smart Ticker:',
    ],
    [
      'Continuous Infinite Loop: Smoothly scrolls approved reports with road names and severity indicators without consuming unnecessary GPU/battery power.',
      'Hover & Touch Pause: Simply hold or hover your finger over any notice to immediately pause the animation and read extended details.',
      'Independent Action Barrier: Touching or reading the scrolling text will never accidentally open the submission modal, safeguarding user focus.',
    ]
  );

  addSubSection(
    '3.3 Peer-Driven Consensus Voting ("Still There" vs "Cleared")',
    [
      'To prevent outdated hazard markers from cluttering the map once road authorities (JKR/PDRM) clear an obstruction, CamGo implements peer-driven consensus verification:',
    ],
    [
      'Still There (+1): Drivers passing the incident can confirm it is ongoing, bumping its verified community score.',
      'Cleared (-1): Once travelers observe that the obstruction has been removed, they tap "Cleared".',
      'Automatic Expiry Threshold: When an incident accumulates 3 "Cleared" votes, its status automatically transitions to "cleared" in Firestore and its pin drops off the public map seamlessly.',
    ]
  );

  // ==========================================
  // CHAPTER 4: OFFLINE EMERGENCY SOS
  // ==========================================
  addChapterHeader(
    '04',
    'Zero-Signal Offline SOS & Emergency Dispatch',
    'IndexedDB local queues, Service Worker Background Sync API, and highland emergency directory.'
  );

  addSubSection(
    '4.1 The Remote Valley Zero-Signal Dilemma',
    [
      'Large sections of the Tringkap to Kuala Terla agricultural belt and deep hiking trails (e.g., Trail 1 to Gunung Brinchang, Mossy Forest trails) have zero cellular reception. In traditional web applications, pressing an emergency button with no signal produces a network error and loses the distress request.',
      'CamGo solves this through an architectural stack combining native IndexedDB storage, Service Worker Background Sync, and exponential backoff retry queues.',
    ]
  );

  addCalloutBox(
    'alert',
    'HOW OFFLINE SOS SAFEGUARDS TRAVELERS',
    'When you trigger an emergency SOS in a zero-reception valley: CamGo caches your exact GPS latitude/longitude, timestamp, and medical payload into local IndexedDB and registers a background sync event. The second your device picks up even a single bar of cellular or Wi-Fi signal, the background service worker auto-transmits the SOS payload to the server without requiring you to keep the app open.'
  );

  addSubSection(
    '4.2 Triggering an SOS Emergency',
    [
      'Follow these steps in an emergency event:',
    ],
    [
      '1. Tap the bright red "SOS" button situated on the sticky bottom navigation bar or floating emergency widget.',
      '2. Select the emergency classification: Medical Rescue (Kecemasan Perubatan), Vehicle Breakdown / Towing (Kerosakan Kenderaan), or Search & Rescue (Sesat di Hutan).',
      '3. Verify your location snapshot. If offline, the interface displays: "Offline Mode: SOS saved locally. Auto-transmitting when signal returns."',
      '4. An audible alert confirmation confirms your beacon is active. Emergency dialers (999, Cameron Highlands Hospital, Tanah Rata Police) are accessible with one tap.',
    ]
  );

  addSubSection(
    '4.3 Digital Medical Emergency Card',
    [
      'Within the User Dashboard, travelers can pre-fill vital health parameters: Blood Group, Severe Allergies (e.g. Penicillin, Bee stings), Chronic Conditions (Asthma, Diabetes), and Primary Emergency Contact numbers. This card is rendered offline and can be presented directly to paramedics at Sultanah Hajjah Kalsom Hospital Tanah Rata.',
    ]
  );

  // ==========================================
  // CHAPTER 5: ACCOMMODATION ANTI-BYPASS
  // ==========================================
  addChapterHeader(
    '05',
    'Verified Homestays & "Pay-to-Reveal" Booking Engine',
    'Platform protection, RM30 deposit lock-in, dynamic QR voucher, and cash-at-door settlement.'
  );

  addSubSection(
    '5.1 The Anti-Bypass Problem & Mechanism',
    [
      'In Cameron Highlands, direct booking bypass is rampant: travelers find a homestay online, search the owner phone number or exact building, and transact privately to evade platform booking fees. This leaves guests vulnerable to unverified fake homestay scams.',
      'CamGo solves this with its proprietary "Pay-to-Reveal" architecture:',
    ],
    [
      'Pre-Payment Masking: Public listings show area codes and proximity descriptors (e.g., "CH-24: Luxury 3BR Apartment - 400m to Kea Farm") without displaying the exact unit number, street address, or host direct phone number.',
      'Fixed RM30 Deposit: Guests select travel dates and pay a modest RM30 booking lock-in deposit via Billplz / ToyyibPay FPX or Stripe cards.',
      'Post-Payment Instant Reveal: Upon deposit confirmation, the system dynamically unlocks the exact building address, host direct WhatsApp link, and a digital QR check-in voucher.',
      'Door Balance Collection: The guest pays the remaining balance (e.g. RM190 of a RM220 stay) directly to the host upon key handover via cash or DuitNow QR. This guarantees immediate host cash-flow and zero commission friction.',
    ]
  );

  addSubSection(
    '5.2 How Guests Book a Homestay Step-by-Step',
    [
      '1. Open "Verified Stays" from the top navigation or mobile home cards.',
      '2. Filter by Township (Kea Farm, Tanah Rata, Brinchang), guest capacity, bedrooms, or budget.',
      '3. Review high-resolution interior photos, verified host badges, and bundled perks (e.g. Free Strawberry passes, reserved parking bays).',
      '4. Click "Lock-in Stay (RM30 Deposit)" and complete the fast FPX payment.',
      '5. Save your unlocked Check-In Pass containing full address, parking lot number, and host WhatsApp button.',
    ]
  );

  // ==========================================
  // CHAPTER 6: TOWNSHIPS, DIRECTORIES & SERVICES
  // ==========================================
  addChapterHeader(
    '06',
    'Township Portals, Amenities, Solat & Utilities',
    'Detailed township micro-portals, public amenities, solat prayer times, smart parking & EV hubs.'
  );

  addSubSection(
    '6.1 Township Micro-Portals',
    [
      'Cameron Highlands spans over 712 square kilometers across diverse elevations. CamGo provides individual micro-portals for all 9 recognized settlements with specific local services:',
    ],
    [
      'Tanah Rata: District administrative offices, Pejabat Tanah & Daerah, Post Office, Sultanah Hajjah Kalsom Hospital, and national banks (Maybank, CIMB, Agrobank, BSN).',
      'Brinchang: Tourism hub, Pasar Malam Golden Hills shuttle connection, steamboat alleys, police headquarters, and pharmacy centers.',
      'Kea Farm: The highest market community (1,610 m), strawberry harvesting farms, and Butterfly Garden.',
      'Ringlet & Bertam Valley: Vegetable wholesale markets, nursery supplies, cooking gas distributors, and southern tow truck stations.',
      'Kampung Raja & Blue Valley: Northern gateway connecting Perak and Kelantan (Lojing Highway), commercial auto-repair garages.',
    ]
  );

  addSubSection(
    '6.2 Prayer Times & Masjid / Surau Directory',
    [
      'CamGo features an accurate local Islamic prayer time engine tuned specifically to the JAKIM Cameron Highlands prayer zone (PHG05). The system calculates precise daily times for Subuh, Syuruk, Zohor, Asar, Maghrib, and Isyak.',
      'The Masjid & Surau Modal provides directions to verified prayer facilities across the plateau, distinguishing between Friday congregational Masjids (Masjid Abu Bakar Tanah Rata, Masjid Kayu Kea Farm) and localized musollas in commercial plazas.',
    ]
  );

  addSubSection(
    '6.3 Smart Parking & EV Charging Stations',
    [
      'Parking scarcity is one of the most frustrating aspects of highland holidays. CamGo features real-time parking status monitoring for major municipal and private lots (MDCH Tanah Rata Multistorey, Kea Farm Market Complex, Brinchang Square).',
      'Electric Vehicle (EV) drivers can locate AC Type 2 (7kW - 22kW) and DC Fast Charging hubs (Gentari, ChargEV, JomCharge) with live operational status and plug availability.',
    ]
  );

  // ==========================================
  // CHAPTER 7: OFFLINE TRAIL & HIKING ENGINE
  // ==========================================
  addChapterHeader(
    '07',
    'Offline Trail & Highland Hiking Engine',
    'Trail 1-14 profiles, difficulty ratings, GPS waypoints, elevation charts, and forestry safety.'
  );

  addSubSection(
    '7.1 Cameron Highlands Hiking Network',
    [
      'Cameron Highlands possesses a historic network of jungle trekking trails established during the colonial era. However, trails vary wildly in condition—ranging from easy family strolls to grueling, unmarked technical ridges prone to landslides and sudden fog.',
      'CamGo incorporates an offline-capable Trail Engine accessible via the bottom menu ("Trails"):',
    ],
    [
      'Trail 1 (Gunung Brinchang via Brinchang Town): High endurance climb to 2,031m summit. Steep and muddy.',
      'Trail 4 (Parit Falls): Leisure family walk connecting Tanah Rata to Forestry Park.',
      'Trail 6 (Bharat Tea Valley): Scenic plantation views descending into tea estates.',
      'Trail 10 (Gunung Jasar): Panoramic ridge walk with views towards Perak border.',
      'Mossy Forest Boardwalk: Interpretive boardwalk through ancient cloud forest biome (permit required).',
    ]
  );

  addCalloutBox(
    'warning',
    'FORESTRY PERMITS & TRAIL CLOSURES',
    'Certain trails require a permanent permit from the Pahang State Forestry Department (Jabatan Perhutanan Negeri Pahang). Check the live status badge on CamGo before departing: during monsoon season (November to January), high-risk ridge trails are flagged "CLOSED" for public safety.'
  );

  // ==========================================
  // CHAPTER 8: COMMUNITY CHAT & WALKIE-TALKIE
  // ==========================================
  addChapterHeader(
    '08',
    'Community Chat Lounge & Push-to-Talk (PTT) Radio',
    'Real-time topic channels, tourist-guide direct messaging, and convoy virtual walkie-talkie.'
  );

  addSubSection(
    '8.1 Multi-Channel Live Chat Lounge',
    [
      'CamGo connects travelers and locals through a real-time messaging engine built on Firebase Firestore. Users sign in seamlessly with Google Authentication or guest profiles to participate in focused discussions:',
    ],
    [
      '#general: Casual conversation, welcome greetings, and local weather inquiries.',
      '#traffic-updates: Real-time traffic jam reports from drivers currently on FT59 and FT185.',
      '#foodies: Recommendations for steamboats, hidden bakeries, organic farm cafes, and halal dining.',
      '#hikers-trails: Mountain conditions, trail buddy matching, and wildlife sighting alerts.',
      '#buy-sell: Local marketplace for farm-fresh produce, handcrafted souvenirs, and classifieds.',
    ]
  );

  addSubSection(
    '8.2 Virtual Push-to-Talk (PTT) Walkie-Talkie',
    [
      'For groups traveling in multi-vehicle road trip convoys, typing messages while driving mountain curves is dangerous. CamGo offers a virtual Walkie-Talkie feature utilizing WebRTC audio streaming:',
    ],
    [
      'Select or create a unique convoy radio channel (e.g. "Convoy-Kea-01").',
      'Press and hold the microphone button to transmit instant audio to all vehicles tuned to that channel.',
      'Audio plays automatically through the phone speaker or car Bluetooth system with crisp clarity.',
    ]
  );

  // ==========================================
  // CHAPTER 9: VENDOR ONBOARDING & DIRECTORY
  // ==========================================
  addChapterHeader(
    '09',
    'Vendor Onboarding & Business Directory',
    'Discovering verified highland vendors, strawberry farms, restaurants, and accommodation.'
  );

  addSubSection(
    '9.1 Exploring Verified Highland Vendors',
    [
      'CamGo maintains a comprehensive directory of verified highland businesses across Cameron Highlands. Every listing features real-time operational status (Open/Closed), DIY strawberry harvest availability, parking capacity badges, and direct WhatsApp contact buttons.',
      'Categories include F&B Dining & Steamboats, Agrotourism Farms, Verified Homestays & Resorts, Transport & Car Rentals, Health & Wellness, and Souvenir Outlets.',
    ]
  );

  addSubSection(
    '9.2 Vendor Portal Overview for Business Owners',
    [
      'Local business owners can register their establishment on CamGo to broadcast real-time status updates to thousands of visitors. Business profiles allow updating operating hours, pricing menus, and direct booking management.',
    ]
  );

  // ==========================================
  // CHAPTER 10: EMERGENCY QUICK REFERENCE & FAQS
  // ==========================================
  addChapterHeader(
    '10',
    'Emergency Quick Reference, FAQs & Safety Guidelines',
    'Emergency contacts, troubleshooting speech synthesis, cache resets, and highland safety rules.'
  );

  addSubSection(
    '10.1 Highland Emergency Telephone Numbers',
    [
      'Save these critical numbers into your mobile device before heading up the mountain:',
    ]
  );

  addTable(
    ['Agency / Service', 'Location', 'Telephone Number', 'Notes'],
    [
      ['National Emergency Hotline', 'Nationwide', '999', 'Police, Ambulance, Fire dispatch'],
      ['Sultanah Hajjah Kalsom Hospital', 'Tanah Rata', '+605-491 1999', '24-hour Emergency Department'],
      ['Ibu Pejabat Polis Daerah (IPD)', 'Brinchang', '+605-491 1222', 'Cameron Highlands Police HQ'],
      ['Balai Bomba & Penyelamat', 'Tanah Rata', '+605-491 1444', 'Fire & Jungle Search and Rescue'],
      ['Civil Defence (APM)', 'Tanah Rata', '+605-491 2991', 'Disaster & flood relief operations'],
      ['JKR Cameron Highlands', 'Tanah Rata', '+605-491 1040', 'Federal road maintenance & landslide status'],
    ],
    [140, 95, 120, 132]
  );

  addSubSection(
    '10.2 Frequently Asked Questions (FAQ)',
    [
      'Q: Why is my turn-by-turn navigation audio silent?',
      'A: Check that your phone media volume is unmuted and tap the "Sound" icon on the map. On iOS devices, ensure the hardware Ring/Silent switch is set to Ring. You can also tap "Perlukan Suara Panduan BM?" to configure the speech engine.',
      'Q: Does the offline SOS work if my phone battery dies?',
      'A: No. Always travel with a charged power bank in cold highland temperatures, as cold weather drains lithium batteries faster.',
      'Q: How do I clear cached data if new updates are published?',
      'A: Go to Settings in CamGo and tap "Sync with Cloud" or refresh the PWA twice while connected to Wi-Fi. The service worker will update automatically in the background.',
    ]
  );

  // ==========================================
  // NUMBER PAGES & RUNNING HEADERS
  // ==========================================
  const totalPages = doc.bufferedPageRange().count;

  for (let i = 0; i < totalPages; i++) {
    doc.switchToPage(i);

    // Skip running header/footer on cover page (page 0)
    if (i === 0) continue;

    // Running Header
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor('#059669')
       .text('CAMGO.MY', 54, 30);
    doc.fontSize(7.5).font('Helvetica').fillColor('#64748b')
       .text('• Cameron Highlands Regional Visitor & Travel Manual', 105, 30);

    doc.strokeColor('#e2e8f0').lineWidth(0.5)
       .moveTo(54, 42).lineTo(54 + contentWidth, 42).stroke();

    // Running Footer
    doc.strokeColor('#e2e8f0').lineWidth(0.5)
       .moveTo(54, pageHeight - 40).lineTo(54 + contentWidth, pageHeight - 40).stroke();

    doc.fontSize(7.5).font('Helvetica').fillColor('#64748b')
       .text('CamGo PWA • Emergency SOS • Navigation Engine • Visitor Guide', 54, pageHeight - 32);

    doc.fontSize(7.5).font('Helvetica-Bold').fillColor('#0f172a')
       .text(`Page ${i + 1} of ${totalPages}`, 54 + contentWidth - 65, pageHeight - 32, { align: 'right', width: 65 });
  }

  doc.end();

  writeStreamPublic.on('finish', () => {
    console.log(`[Manual PDF] Successfully generated PDF at: ${outputPathPublic}`);
    
    // Also copy to root and artifacts
    try {
      fs.copyFileSync(outputPathPublic, outputPathRoot);
      console.log(`[Manual PDF] Copied to root: ${outputPathRoot}`);
      
      if (fs.existsSync(artifactsDir)) {
        fs.copyFileSync(outputPathPublic, outputPathArtifact);
        console.log(`[Manual PDF] Copied to artifacts: ${outputPathArtifact}`);
      }
    } catch (err) {
      console.warn('[Manual PDF] Copy notice:', err);
    }
  });
}

buildManualPdf();
