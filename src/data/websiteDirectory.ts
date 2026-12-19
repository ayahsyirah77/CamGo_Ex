/**
 * CamGo Highlands Website Knowledge Directory & Local Search Index
 * Single source of truth for Cameron Highlands places, masjids/surau, attractions,
 * tickets, traffic, emergency services, and township facilities.
 */

export interface DirectoryItem {
  id: string;
  name: string;
  nameBm: string;
  township: string;
  category: string;
  description: string;
  descriptionBm: string;
  location: string;
  contact?: string;
  operatingHours?: string;
  highlights?: string[];
  tags: string[];
}

export const CAMGO_MASJID_SURAU_DIRECTORY: DirectoryItem[] = [];

export const CAMGO_ATTRACTIONS_DIRECTORY: DirectoryItem[] = [
  {
    id: 'cameron-flora-park',
    name: 'Cameron Flora Park',
    nameBm: 'Taman Bunga Cameron Flora Park',
    township: 'Kea Farm',
    category: 'attraction',
    description: 'Fairytale floral paradise with tiered pink floral staircases, indoor glass garden pavilions, picnic platforms, and tea garden.',
    descriptionBm: 'Taman bunga berteres dengan tangga bunga merah jambu memukau, astaka kaca, sudut berkelah dan kafe teh.',
    location: 'Lot 191, Kea Farm, 39100 Brinchang, Pahang',
    contact: '+60 19-338 2999',
    operatingHours: '09:00 AM - 07:00 PM daily',
    highlights: ['Ticket RM 50 Adult / RM 25 Child (bookable on CamGo Tickets tab)', 'Pink Staircase photos', 'Indoor Floral Conservatory'],
    tags: ['flora park', 'kea farm', 'taman bunga', 'photo spot', 'ticket', 'tiket']
  },
  {
    id: 'boh-sungei-palas',
    name: 'BOH Sungei Palas Tea Centre',
    nameBm: 'Pusat Teh BOH Sungei Palas',
    township: 'Brinchang',
    category: 'attraction',
    description: 'Iconic cantilevered tea café jutting out over rolling emerald tea hills. Factory tours, fresh scones, tea tasting, and visitor surau.',
    descriptionBm: 'Kafe anjung tinjau ikonik tergantung di atas lembah bukit teh hijau. Lawatan kilang teh, skon panas, dan surau disediakan.',
    location: 'Sungei Palas Tea Estate, Brinchang',
    contact: '+60 5-496 2096',
    operatingHours: '08:30 AM - 04:30 PM (Closed Mondays)',
    highlights: ['Free admission to factory & viewing deck', 'Surau on site', 'Narrow access road: drive cautiously or take 4x4'],
    tags: ['boh tea', 'sungei palas', 'ladang teh', 'scones', 'brinchang', 'surau']
  },
  {
    id: 'mossy-forest',
    name: 'Mossy Forest Nature Reserve (Gunung Brinchang)',
    nameBm: 'Hutan Lumut Mossy Forest',
    township: 'Brinchang',
    category: 'attraction',
    description: 'Ancient high-altitude cloud forest at 2,032m elevation carpeted in lush mosses, orchids, and pitcher plants. Features a 200m elevated boardwalk.',
    descriptionBm: 'Hutan awan purba di puncak 2,032m diselaputi lumut tebal, periuk kera dan orkid liar. Dilengkapi titian kayu 200m.',
    location: 'Gunung Brinchang summit road',
    operatingHours: '09:00 AM - 04:00 PM daily (subject to weather)',
    highlights: ['Forestry permit required (Jabatan Perhutanan Negeri Pahang)', 'Strictly 4x4 access recommended', '4x4 Tour + Permit package RM 75 on CamGo'],
    tags: ['mossy forest', 'hutan lumut', 'gunung brinchang', 'permit', '4x4', 'nature']
  },
  {
    id: 'sheep-sanctuary',
    name: 'The Sheep Sanctuary',
    nameBm: 'The Sheep Sanctuary Kea Farm',
    township: 'Kea Farm',
    category: 'attraction',
    description: 'Petting farm where visitors can hand-feed gentle imported fluffy sheep and alpaca-style animals with mountain vegetable valley views.',
    descriptionBm: 'Ladang mesra keluarga di mana pelawat boleh memberi makan biri-biri gebu import dengan latar belakang lembah Kea Farm.',
    location: 'Next to Kea Farm market, Brinchang',
    operatingHours: '09:00 AM - 05:30 PM daily',
    highlights: ['Ticket RM 15 Adult / RM 10 Child (includes food box)', 'Family and kids favorite', 'Located directly at Kea Farm'],
    tags: ['sheep sanctuary', 'kea farm', 'biri-biri', 'haiwan', 'kanak-kanak', 'ticket']
  },
  {
    id: 'lavender-garden',
    name: 'Cameron Lavender Garden',
    nameBm: 'Taman Lavender Cameron (Tringkap)',
    township: 'Tringkap',
    category: 'attraction',
    description: 'Vibrant landscaped floral hills featuring lavender varieties, camellias, Japanese gardens, strawberry soft-serve ice cream, and souvenir shops.',
    descriptionBm: 'Taman bunga berteres menampilkan pelbagai lavender ungu, taman Jepun, ais krim strawberi dan kedai cenderamata.',
    location: 'Main Road Tringkap, 39600 Cameron Highlands',
    operatingHours: '09:00 AM - 06:00 PM daily',
    highlights: ['Ticket RM 20 Adult / RM 10 Child', 'Lavender soft serve ice cream', 'Direct highway access on FT59'],
    tags: ['lavender garden', 'tringkap', 'bunga lavender', 'ais krim', 'ticket']
  },
  {
    id: 'big-red-strawberry',
    name: 'Big Red Strawberry Farm (Cactus Valley)',
    nameBm: 'Big Red Strawberry Farm Brinchang',
    township: 'Brinchang',
    category: 'attraction',
    description: 'Massive greenhouse farm nestled against Brinchang hills. Free admission, hydroponic strawberry rows, fresh waffles, and indoor surau.',
    descriptionBm: 'Ladang rumah hijau bertingkat di lereng bukit Brinchang. Masuk percuma, pokok strawberi hidroponik, wafel panas, dan surau disediakan.',
    location: 'Brinchang town, near Cactus Valley',
    operatingHours: '08:30 AM - 06:00 PM daily',
    highlights: ['Free admission', 'Covered greenhouse (good for rainy days)', 'Surau available on site', 'Fresh strawberry desserts'],
    tags: ['big red strawberry', 'brinchang', 'percuma', 'free entry', 'strawberry waffles', 'surau']
  }
];

export const CAMGO_EMERGENCY_DIRECTORY: DirectoryItem[] = [
  {
    id: 'hospital-kalsom-tanah-rata',
    name: 'Hospital Sultanah Hajah Kalsom (24H Emergency & Clinic)',
    nameBm: 'Hospital Sultanah Hajah Kalsom Tanah Rata (Kecemasan 24 Jam)',
    township: 'Tanah Rata',
    category: 'emergency',
    description: 'Main general public hospital with 24-hour accident & emergency (A&E) trauma unit, ambulance fleet, radiology, and inpatient wards.',
    descriptionBm: 'Hospital awam utama dengan unit kecemasan & kemalangan 24 jam, armada ambulans, farmasi dan wad rawatan.',
    location: 'Jalan Besar, 39000 Tanah Rata, Cameron Highlands',
    contact: '+60 5-491 1866 (Emergency 24H) / Dial 999',
    operatingHours: '24 Hours Daily',
    highlights: ['24H Emergency Hotline: +60 5-491 1866', 'Ambulance service available', 'Pharmacy & OPD on site'],
    tags: ['hospital', 'kecemasan', 'tanah rata', 'doktor', 'ubat', 'emergency', 'ambulance', '999']
  },
  {
    id: 'balai-polis-brinchang-tanah-rata',
    name: 'Polis Daerah Cameron Highlands (IPD & Balai Brinchang / Tanah Rata)',
    nameBm: 'Ibu Pejabat Polis Daerah Cameron Highlands',
    township: 'Tanah Rata & Brinchang',
    category: 'emergency',
    description: 'Royal Malaysia Police (PDRM) Cameron Highlands district command and township police stations for accidents, missing persons, crime reports, and road assistance.',
    descriptionBm: 'Polis Diraja Malaysia (PDRM) IPD Cameron Highlands, Balai Polis Brinchang dan Balai Polis Tanah Rata untuk laporan kemalangan, bantuan jalan raya dan keselamatan.',
    location: 'IPD Tanah Rata & Balai Polis Brinchang Main Street',
    contact: 'Balai Polis Brinchang: +60 5-491 1222 / IPD Tanah Rata: +60 5-491 1222 / 999',
    operatingHours: '24 Hours Daily',
    highlights: ['Balai Polis Brinchang: +60 5-491 1222', 'Balai Polis Ringlet: +60 5-495 1222', 'Balai Polis Kg Raja: +60 5-496 1222'],
    tags: ['polis', 'police', 'balai polis', 'brinchang', 'tanah rata', 'kemalangan', 'accident', '999']
  },
  {
    id: 'jkr-cameron-highlands',
    name: 'JKR Daerah Cameron Highlands (Slope & Road Disaster Control)',
    nameBm: 'JKR Daerah Cameron Highlands (Bencana Cerun & Jalan Raya)',
    township: 'Tanah Rata',
    category: 'emergency',
    description: 'Public Works Department handling Federal Route 59 & 185 landslide clearances, fallen tree removal, slope stability monitoring, and eBencana disaster alerts.',
    descriptionBm: 'Jabatan Kerja Raya mengendalikan pembersihan tanah runtuh FT59 & FT185, pokok tumbang, pemantauan sensor cerun dan amaran eBencana.',
    location: 'Tanah Rata District Complex',
    contact: '+60 5-491 1040 / Hotline eBencana: 05-491 1040',
    operatingHours: '24H Disaster Monitoring Operations',
    highlights: ['Roadside breakdown & landslide reports', 'Hotline: +60 5-491 1040', 'eBencana real-time verification'],
    tags: ['jkr', 'jalan runtuh', 'tanah runtuh', 'road closure', 'landslide', 'ft59', 'ft185']
  },
  {
    id: 'bomba-penyelamat-ch',
    name: 'Balai Bomba & Penyelamat Cameron Highlands',
    nameBm: 'Balai Bomba dan Penyelamat Cameron Highlands',
    township: 'Tanah Rata',
    category: 'emergency',
    description: 'Fire and rescue services specialized in jungle search-and-rescue (SAR), mountain vehicle extraction, and emergency assistance.',
    descriptionBm: 'Perkhidmatan bomba dan penyelamat terlatih dalam operasi mencari dan menyelamat (SAR) hutan, kemalangan cerun, dan kebakaran.',
    location: 'Jalan Besar, Tanah Rata',
    contact: '+60 5-491 1444 / Dial 999',
    operatingHours: '24 Hours Daily',
    highlights: ['SAR Mountain Search Team', 'Fire & Vehicle Rescue: +60 5-491 1444', 'Dial 999'],
    tags: ['bomba', 'rescue', 'sesat hutan', 'sar', 'kebakaran', '999']
  }
];

export const CAMGO_TICKETS_DIRECTORY = [
  {
    name: 'Cameron Flora Park',
    price: 'RM 50 (Adult), RM 25 (Child 4-12 yo)',
    notes: 'Includes shuttle transfer from Flora Park valley pickup point to top plateau.'
  },
  {
    name: 'The Sheep Sanctuary (Kea Farm)',
    price: 'RM 15 (Adult), RM 10 (Child), Free (< 3 yo)',
    notes: 'Includes complimentary animal food container for hand-feeding sheep.'
  },
  {
    name: 'Mossy Forest Guided 4x4 Jeep Safari & State Permit',
    price: 'RM 75 / pax (includes Pahang Forestry Department permit + return 4x4 transfer)',
    notes: 'Mandatory state forestry permit included; pick-up available in Brinchang.'
  },
  {
    name: 'Cameron Lavender Garden',
    price: 'RM 20 (Adult), RM 10 (Child)',
    notes: 'Walk-in or pre-book. Complimentary parking at front entrance.'
  },
  {
    name: 'MARDI Agro Technology Park',
    price: 'RM 10 (Adult), RM 5 (Child)',
    notes: 'Agricultural research garden, English gardens, butterfly pavilion, and surau.'
  }
];

/**
 * Searches the CamGo website directory and builds rich grounded answers.
 */
export function searchCamgoWebsite(query: string, language: 'en' | 'bm' = 'en'): {
  found: boolean;
  category: string;
  response: string;
  contextText: string;
} {
  const q = (query || '').toLowerCase().trim();

  // 1. MASJID / SURAU / PRAYER / SOLAT / JUMAAT
  if (
    q.includes('masjid') ||
    q.includes('surau') ||
    q.includes('solat') ||
    q.includes('prayer') ||
    q.includes('mosque') ||
    q.includes('jumaat') ||
    q.includes('sembahyang') ||
    q.includes('wuduk') ||
    q.includes('kiblat') ||
    q.includes('subuh') ||
    q.includes('maghrib')
  ) {
    let response = '';
    if (language === 'bm') {
      response = 'Senarai masjid dan surau diuruskan terus oleh admin CamGo. Sila buka tab Direktori → Masjid & Surau untuk melihat rekod terkini dan waktu solat langsung JAKIM PHG06.';
    } else {
      response = 'Mosque and prayer hall listings are managed directly by the CamGo admin. Please open the Directory → Mosques & Prayer Halls section to view the latest records and live JAKIM PHG06 prayer times.';
    }

    return { found: true, category: 'masjid_surau', response, contextText: '' };
  }

  // 2. TICKETS & PRICES & BOOKINGS
  if (
    q.includes('ticket') ||
    q.includes('tiket') ||
    q.includes('harga') ||
    q.includes('price') ||
    q.includes('fee') ||
    q.includes('tambang') ||
    q.includes('masuk') ||
    q.includes('admission')
  ) {
    let response = '';
    if (language === 'bm') {
      response = `Senarai Harga Tiket & Pas Tarikan Cameron Highlands (Boleh Ditempah di Portal CamGo):

1. **Cameron Flora Park (Kea Farm)**
   • Harga: RM 50 (Dewasa), RM 25 (Kanak-kanak 4-12 tahun)
   • Termasuk pengangkutan ulang-alik van ke kawasan puncak bunga.

2. **The Sheep Sanctuary (Kea Farm)**
   • Harga: RM 15 (Dewasa), RM 10 (Kanak-kanak), Percuma (< 3 tahun)
   • Termasuk bekas makanan biri-biri percuma untuk aktiviti memberi makan.

3. **Pakej Mossy Forest 4x4 Safari & Permit Rasmi**
   • Harga: RM 75 / seorang
   • Termasuk permit Jabatan Perhutanan Negeri Pahang & pengangkutan Land Rover 4x4 pergi-balik dari Brinchang.

4. **Cameron Lavender Garden (Tringkap)**
   • Harga: RM 20 (Dewasa), RM 10 (Kanak-kanak)
   • Terkenal dengan ais krim lavender dan taman berteres.

5. **Taman Eko Agro MARDI (Tanah Rata)**
   • Harga: RM 10 (Dewasa), RM 5 (Kanak-kanak)

Anda boleh meneliti maklumat tiket dan membuat tempahan terus melalui menu **"Tickets & Passes"** di portal CamGo!`;
    } else {
      response = `Attraction Ticket Prices & Passes for Cameron Highlands (Available on CamGo):

1. **Cameron Flora Park (Kea Farm)**
   • Rate: RM 50 (Adult), RM 25 (Child 4-12 yo)
   • Includes valley shuttle van transfer up to the hilltop floral pavilions.

2. **The Sheep Sanctuary (Kea Farm)**
   • Rate: RM 15 (Adult), RM 10 (Child), Free for toddlers under 3
   • Includes complimentary sheep feed box.

3. **Mossy Forest Guided 4x4 Safari + Official Forestry Permit**
   • Rate: RM 75 / person
   • Includes mandatory Pahang Forestry Department permit and return 4x4 Land Rover transport from Brinchang.

4. **Cameron Lavender Garden (Tringkap)**
   • Rate: RM 20 (Adult), RM 10 (Child)
   • Home of lavender soft-serve ice cream and floral terraces.

5. **MARDI Agro Technology Park (Tanah Rata)**
   • Rate: RM 10 (Adult), RM 5 (Child)

You can explore these tickets and check availability right inside the CamGo **"Tickets & Passes"** section!`;
    }

    const contextText = CAMGO_TICKETS_DIRECTORY.map((t) => `${t.name}: ${t.price}. Notes: ${t.notes}`).join('\n');
    return { found: true, category: 'tickets', response, contextText };
  }

  // 3. EMERGENCY, POLICE, HOSPITAL, BREAKDOWN, ACCIDENT
  if (
    q.includes('hospital') ||
    q.includes('klinik') ||
    q.includes('clinic') ||
    q.includes('doctor') ||
    q.includes('doktor') ||
    q.includes('police') ||
    q.includes('polis') ||
    q.includes('bomba') ||
    q.includes('emergency') ||
    q.includes('kecemasan') ||
    q.includes('rosak') ||
    q.includes('breakdown') ||
    q.includes('kemalangan') ||
    q.includes('accident') ||
    q.includes('sos') ||
    q.includes('jkr')
  ) {
    let response = '';
    if (language === 'bm') {
      response = `Talian Bantuan & Kecemasan Cameron Highlands (CamGo SOS Direct):

• **Kecemasan Am Malaysia**: Hubungi **999**
• **Hospital Sultanah Hajah Kalsom (Tanah Rata - Kecemasan 24 Jam)**: **+60 5-491 1866**
• **Ibu Pejabat Polis Daerah Cameron Highlands**: **+60 5-491 1222**
• **Balai Polis Brinchang**: **+60 5-491 2222**
• **Balai Polis Ringlet**: **+60 5-495 1222**
• **Balai Polis Kampung Raja**: **+60 5-496 1222**
• **Balai Bomba & Penyelamat Cameron Highlands**: **+60 5-491 1444**
• **JKR Cameron Highlands (Bencana Jalan & Cerun)**: **+60 5-491 1040**
• **Majlis Daerah Cameron Highlands (MDCH)**: **+60 5-491 1455**

Tip: Anda juga boleh menekan butang **"SOS Emergency Dispatch"** merah di skrin CamGo untuk menghantar koordinat GPS kecemasan langsung berserta pautan Google Maps kepada pihak bantuan!`;
    } else {
      response = `Cameron Highlands Emergency Hotlines & Assistance (CamGo SOS Direct):

• **National Emergency Service**: Call **999**
• **Hospital Sultanah Hajah Kalsom (Tanah Rata - 24H Emergency)**: **+60 5-491 1866**
• **District Police Headquarters (IPD Tanah Rata)**: **+60 5-491 1222**
• **Brinchang Police Station**: **+60 5-491 2222**
• **Ringlet Police Station**: **+60 5-495 1222**
• **Kampung Raja Police Station**: **+60 5-496 1222**
• **Fire & Rescue Department (Bomba CH)**: **+60 5-491 1444**
• **JKR Cameron Highlands (Roadworks & Landslides)**: **+60 5-491 1040**
• **MDCH Municipal Council**: **+60 5-491 1455**

Safety Tip: You can also activate the red **"SOS Emergency Dispatch"** beacon on CamGo to automatically broadcast your exact GPS coordinates and Google Maps pin to rescue responders!`;
    }

    const contextText = CAMGO_EMERGENCY_DIRECTORY.map(
      (e) => `${e.name} (${e.township}): Phone ${e.contact}. Location: ${e.location}. ${e.description}`
    ).join('\n');

    return { found: true, category: 'emergency', response, contextText };
  }

  // 4. ATTRACTIONS & SIGHTSEEING
  if (
    q.includes('attraction') ||
    q.includes('tempat menarik') ||
    q.includes('lawat') ||
    q.includes('visit') ||
    q.includes('flora park') ||
    q.includes('sheep') ||
    q.includes('boh') ||
    q.includes('teh') ||
    q.includes('tea') ||
    q.includes('lavender')
  ) {
    const contextText = CAMGO_ATTRACTIONS_DIRECTORY.map(
      (a) => `${a.name} (${a.township}): ${a.description}. Hours: ${a.operatingHours}. Highlights: ${a.highlights?.join(', ')}`
    ).join('\n');
    return { found: true, category: 'attractions', response: '', contextText };
  }

  // 5. FOOD, DINING, NASI LEMAK, SAMBAL STRAWBERRY, STEAMBOAT, CAFES
  if (
    q.includes('nasi lemak') ||
    q.includes('sambal strawberry') ||
    q.includes('strawberry sambal') ||
    q.includes('makan') ||
    q.includes('food') ||
    q.includes('dining') ||
    q.includes('cafe') ||
    q.includes('steamboat') ||
    q.includes('restoran')
  ) {
    let response = '';
    if (language === 'bm') {
      response = `Pandunci Makanan & Destinasi Best di Cameron Highlands (Termasuk Nasi Lemak Sambal Strawberi & Steamboat):\n• **Nasi Lemak Sambal Strawberi & Kafe Highlands**: Boleh didapati di kafe-kafe warisan Tanah Rata dan restoran agrotourism tempatan seperti Raju's Hill Strawberry Farm dan kafe Agro MARDI yang menyajikan sambal tumis pedas manis beraroma buah strawberi segar.\n• **Steamboat Arang & Tom Yam**: Water Crest Valley (Tringkap) dan Highland Steamboat Cheese & Grill (Tanah Rata).\n• **Scones & Teh Panas**: BOH Sungei Palas Tea Centre dan Cameron Valley Tea House.\nSila semak direktori makanan CamGo untuk senarai lengkap restoran halal dan kafe istimewa!`;
    } else {
      response = `Cameron Highlands Dining & Local Delicacies Guide (Including Strawberry Sambal Nasi Lemak & Steamboat):\n• **Nasi Lemak with Strawberry Sambal & Highlands Cafes**: Served at specialty heritage cafes in Tanah Rata and farm-to-table spots like Raju's Hill Strawberry Farm and MARDI Agro Park cafe featuring signature sweet-spicy chili sambal infused with fresh local highland strawberries.\n• **Charcoal Steamboat & Tom Yam**: Water Crest Valley (Tringkap) and Highland Steamboat Cheese & Grill (Tanah Rata).\n• **Fresh Scones & Afternoon Tea**: BOH Sungei Palas Tea Centre and Cameron Valley Tea House.\nExplore our Food & Dining directory tab for complete halal and specialty restaurant recommendations!`;
    }
    return { found: true, category: 'food', response, contextText: response };
  }

  return { found: false, category: 'general', response: '', contextText: '' };
}
