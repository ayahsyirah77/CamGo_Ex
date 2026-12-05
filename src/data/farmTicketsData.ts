import { FarmTicket, OperatingHours, Township } from '../types';

export const TICKET_MAIN_CATEGORIES = [
  'Floral & Gardens',
  'Tea Plantations',
  'Animal Farms',
  'Museums & Indoor',
  'Forest & Trails',
  'Markets & Temples',
] as const;

export const TICKET_SUB_CATEGORIES_BY_MAIN: Record<string, string[]> = {
  'Floral & Gardens': ['Flower Park', 'Agro Park', 'Strawberry Farm', 'Cactus & Nursery'],
  'Tea Plantations': ['Tea Estate', 'Tea Factory & Café'],
  'Animal Farms': ['Petting Zoo', 'Bee Farm', 'Butterfly Garden'],
  'Museums & Indoor': ['Heritage Museum', 'Art & 3D Gallery'],
  'Forest & Trails': ['Eco Park', 'Jungle Trail & Waterfall'],
  'Markets & Temples': ['Morning Market', 'Night Market', 'Temple & Shrine'],
};

export const ALL_TICKET_SUB_CATEGORIES = [
  'Flower Park',
  'Agro Park',
  'Strawberry Farm',
  'Tea Estate',
  'Petting Zoo',
  'Eco Park',
  'Heritage Museum',
  'Butterfly Garden',
  'Bee Farm',
  'Cactus & Nursery',
  'Morning Market',
  'Temple & Shrine',
] as const;

export const TICKET_TOWNSHIP_CENTERS: Record<string, { lat: number; lng: number }> = {
  Ringlet: { lat: 4.4143, lng: 101.3831 },
  Habu: { lat: 4.4426, lng: 101.3894 },
  'Tanah Rata': { lat: 4.4721, lng: 101.3772 },
  Brinchang: { lat: 4.4926, lng: 101.3887 },
  'Kea Farm': { lat: 4.5028, lng: 101.4081 },
  Tringkap: { lat: 4.5348, lng: 101.4056 },
  'Kuala Terla': { lat: 4.5441, lng: 101.4162 },
  'Kg Raja': { lat: 4.5653, lng: 101.4108 },
  'Kampung Raja': { lat: 4.5653, lng: 101.4108 },
  'Lembah Bertam': { lat: 4.4178, lng: 101.3941 },
  'Blue Valley': { lat: 4.5812, lng: 101.4255 },
};

export const FARM_TICKETS_OFFLINE_CACHE_KEY = 'camgo_farm_tickets_22_cache_v1';

export function parseRmPriceValue(price: string | number | undefined): number {
  if (typeof price === 'number' && Number.isFinite(price)) return Math.max(0, price);
  if (!price) return 0;
  const text = String(price).trim();
  if (/^free$/i.test(text) || /^free\b/i.test(text) || /^rm\s*0(\.0+)?$/i.test(text)) return 0;
  const matches = text.match(/RM\s*(\d+(?:\.\d+)?)/i) || text.match(/(\d+(?:\.\d+)?)/);
  if (!matches) return 0;
  const parsed = Number.parseFloat(matches[1]);
  return Number.isFinite(parsed) ? parsed : 0;
}

const DEFAULT_HOURS: OperatingHours = {
  from: '09:00',
  to: '18:00',
  isOpen: true,
};

export function normalizeFarmTicket(raw: Partial<FarmTicket> & Record<string, any>): FarmTicket {
  const township = (raw.township || 'Brinchang') as Township | string;
  const center = TICKET_TOWNSHIP_CENTERS[String(township)] || { lat: 4.4926, lng: 101.3887 };

  const attraction = String(raw.attraction || raw.name || 'Cameron Highlands Attraction').trim();
  const detailedLocation = String(
    raw.detailedLocation || raw.location || `${township}, Cameron Highlands, Pahang`
  ).trim();

  const rawLat = Number(raw.lat);
  const rawLng = Number(raw.lng);
  const lat = Number.isFinite(rawLat) && rawLat !== 0 ? rawLat : center.lat;
  const lng = Number.isFinite(rawLng) && rawLng !== 0 ? rawLng : center.lng;

  const freeAdmission = Boolean(
    raw.freeAdmission !== undefined ? raw.freeAdmission : raw.isFree
  );

  const adultPriceCitizen =
    raw.adultPriceCitizen !== undefined && raw.adultPriceCitizen !== ''
      ? raw.adultPriceCitizen
      : raw.adultPrice !== undefined && raw.adultPrice !== ''
      ? raw.adultPrice
      : freeAdmission
      ? 'Free'
      : 'RM0';

  const adultPriceNonCitizen =
    raw.adultPriceNonCitizen !== undefined && raw.adultPriceNonCitizen !== ''
      ? raw.adultPriceNonCitizen
      : freeAdmission
      ? 'Free'
      : adultPriceCitizen;

  const childPriceCitizen =
    raw.childPriceCitizen !== undefined && raw.childPriceCitizen !== ''
      ? raw.childPriceCitizen
      : raw.childPrice !== undefined && raw.childPrice !== ''
      ? raw.childPrice
      : freeAdmission
      ? 'Free'
      : 'RM0';

  const childPriceNonCitizen =
    raw.childPriceNonCitizen !== undefined && raw.childPriceNonCitizen !== ''
      ? raw.childPriceNonCitizen
      : freeAdmission
      ? 'Free'
      : childPriceCitizen;

  const seniorPriceCitizen =
    raw.seniorPriceCitizen !== undefined && raw.seniorPriceCitizen !== ''
      ? raw.seniorPriceCitizen
      : raw.seniorPrice !== undefined && raw.seniorPrice !== ''
      ? raw.seniorPrice
      : freeAdmission
      ? 'Free'
      : 'RM0';

  const seniorPriceNonCitizen =
    raw.seniorPriceNonCitizen !== undefined && raw.seniorPriceNonCitizen !== ''
      ? raw.seniorPriceNonCitizen
      : freeAdmission
      ? 'Free'
      : seniorPriceCitizen;

  const adultPrice = String(adultPriceCitizen);
  const childPrice = String(childPriceCitizen);
  const seniorPrice = String(seniorPriceCitizen);

  const notesAndCitizenshipTiers = String(
    raw.notesAndCitizenshipTiers || raw.description || ''
  ).trim();

  const mainCategory = String(raw.mainCategory || raw.category || 'Floral & Gardens')
    .replace('travel_tourism', 'Floral & Gardens')
    .trim();

  const subCategory = String(raw.subCategory || 'Flower Park')
    .replace('attractions_sightseeing', 'Flower Park')
    .replace('agrotourism_farms', 'Agro Park')
    .replace('outdoor_adventure', 'Eco Park')
    .trim();

  const adultPriceRm =
    typeof raw.adultPriceRm === 'number' ? raw.adultPriceRm : parseRmPriceValue(adultPriceCitizen);
  const childPriceRm =
    typeof raw.childPriceRm === 'number' ? raw.childPriceRm : parseRmPriceValue(childPriceCitizen);
  const seniorPriceRm =
    typeof raw.seniorPriceRm === 'number' ? raw.seniorPriceRm : parseRmPriceValue(seniorPriceCitizen);

  return {
    id: String(raw.id || `ticket-${attraction.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`),
    attraction,
    detailedLocation,
    lat: Number(lat.toFixed(5)),
    lng: Number(lng.toFixed(5)),
    township,
    mainCategory,
    subCategory,
    freeAdmission,
    adultPriceCitizen,
    adultPriceNonCitizen,
    childPriceCitizen,
    childPriceNonCitizen,
    seniorPriceCitizen,
    seniorPriceNonCitizen,
    notesAndCitizenshipTiers,
    // Compatibility aliases
    name: attraction,
    location: detailedLocation,
    isFree: freeAdmission,
    adultPrice,
    childPrice,
    seniorPrice,
    adultPriceRm,
    childPriceRm,
    seniorPriceRm,
    operatingHours: raw.operatingHours || DEFAULT_HOURS,
    inclusions: Array.isArray(raw.inclusions) ? raw.inclusions : [],
    description: notesAndCitizenshipTiers || raw.description || '',
    category: mainCategory,
    imageUrl: raw.imageUrl,
    updatedAt: raw.updatedAt,
  };
}

// Complete 22-Attraction Cameron Highlands Ticket Dataset (Offline-Ready)
export const POPULAR_FARM_TICKETS: FarmTicket[] = [
  normalizeFarmTicket({
    id: 'cameron-flora-park',
    attraction: 'Cameron Highlands Flora Park',
    detailedLocation: 'Lot 191, Jalan Kea Farm, 39100 Brinchang (Hilltop above Kea Farm)',
    lat: 4.5042,
    lng: 101.4095,
    township: 'Kea Farm',
    mainCategory: 'Floral & Gardens',
    subCategory: 'Flower Park',
    freeAdmission: false,
    adultPriceCitizen: 'RM50',
    adultPriceNonCitizen: 'RM50',
    childPriceCitizen: 'RM10',
    childPriceNonCitizen: 'RM10',
    seniorPriceCitizen: 'RM40',
    seniorPriceNonCitizen: 'RM40',
    notesAndCitizenshipTiers:
      'Same flat rate for MyKad & Non-Citizens. Children 4–11 yrs RM10; under 4 free.',
    operatingHours: { from: '09:30', to: '19:00', isOpen: true },
    inclusions: ['Flower Terraces', 'Hobbiton Photo Zones', 'Garden Picnic Deck', 'Shuttle Transfer'],
  }),
  normalizeFarmTicket({
    id: 'agro-market-flower-park',
    attraction: 'Agro Market (Flower Park)',
    detailedLocation: 'Jalan Gunung Brinchang, Kea Farm, 39100 Brinchang',
    lat: 4.5015,
    lng: 101.4072,
    township: 'Kea Farm',
    mainCategory: 'Floral & Gardens',
    subCategory: 'Flower Park',
    freeAdmission: false,
    adultPriceCitizen: 'RM25',
    adultPriceNonCitizen: 'RM25',
    childPriceCitizen: 'RM10',
    childPriceNonCitizen: 'RM10',
    seniorPriceCitizen: 'RM25',
    seniorPriceNonCitizen: 'RM25',
    notesAndCitizenshipTiers:
      "Under 3 free. Farmers' Market area & parking are FREE. Flat rate for all visitors.",
    operatingHours: { from: '08:30', to: '18:30', isOpen: true },
    inclusions: ['Themed Floral Park', 'Bird Aviary', 'Santorini Photo Deck', 'Free Market & Parking'],
  }),
  normalizeFarmTicket({
    id: 'cameron-lavender-garden',
    attraction: 'Cameron Lavender Garden',
    detailedLocation: 'Taman Tringkap, 59km Jalan Kuala Terla–Brinchang, 39100 Tringkap',
    lat: 4.5348,
    lng: 101.4056,
    township: 'Tringkap',
    mainCategory: 'Floral & Gardens',
    subCategory: 'Flower Park',
    freeAdmission: false,
    adultPriceCitizen: 'RM20',
    adultPriceNonCitizen: 'RM20',
    childPriceCitizen: 'RM10',
    childPriceNonCitizen: 'RM10',
    seniorPriceCitizen: 'RM20',
    seniorPriceNonCitizen: 'RM20',
    notesAndCitizenshipTiers:
      'Under 5 free. Flat rate for MyKad & Non-Citizens.',
    operatingHours: { from: '09:00', to: '18:00', isOpen: true },
    inclusions: ['Lavender Terraces', 'Daisy Hill', 'Mini Carousel & Props', 'Souvenir & Ice Cream'],
  }),
  normalizeFarmTicket({
    id: 'mardi-agro-technology-park',
    attraction: 'MARDI Agro Technology Park',
    detailedLocation: 'Jalan Persiaran Dayang Endah, Taman Agro Teknologi MARDI, 39000 Tanah Rata',
    lat: 4.4697,
    lng: 101.3854,
    township: 'Tanah Rata',
    mainCategory: 'Floral & Gardens',
    subCategory: 'Agro Park',
    freeAdmission: false,
    adultPriceCitizen: 'RM5',
    adultPriceNonCitizen: 'RM30',
    childPriceCitizen: 'RM2.50',
    childPriceNonCitizen: 'RM25',
    seniorPriceCitizen: 'RM2.50',
    seniorPriceNonCitizen: 'RM30',
    notesAndCitizenshipTiers: 'Tiered MyKad vs Non-Citizen rates. Closed Mondays & lunch break 12:45 PM – 2:00 PM.',
    operatingHours: {
      from: '08:30',
      to: '16:45',
      isOpen: true,
      weeklySchedule: [
        { day: 'Monday', isOpen: false, from: '08:30', to: '16:45' },
        { day: 'Tuesday', isOpen: true, from: '08:30', to: '16:45' },
        { day: 'Wednesday', isOpen: true, from: '08:30', to: '16:45' },
        { day: 'Thursday', isOpen: true, from: '08:30', to: '16:45' },
        { day: 'Friday', isOpen: true, from: '08:30', to: '16:45' },
        { day: 'Saturday', isOpen: true, from: '08:30', to: '16:45' },
        { day: 'Sunday', isOpen: true, from: '08:30', to: '16:45' },
      ],
    },
    inclusions: ['English Rose Garden', 'Hydroponic Greenhouses', 'Heritage Tea Plot', 'Fruit Nursery'],
  }),
  normalizeFarmTicket({
    id: 'boh-sungei-palas-tea-centre',
    attraction: 'BOH Sungei Palas Tea Centre',
    detailedLocation: 'Jalan Gunung Brinchang, Sungai Palas, 39100 Brinchang',
    lat: 4.5156,
    lng: 101.4147,
    township: 'Brinchang',
    mainCategory: 'Tea Plantations',
    subCategory: 'Tea Estate',
    freeAdmission: true,
    adultPriceCitizen: 'Free',
    adultPriceNonCitizen: 'Free',
    childPriceCitizen: 'Free',
    childPriceNonCitizen: 'Free',
    seniorPriceCitizen: 'Free',
    seniorPriceNonCitizen: 'Free',
    notesAndCitizenshipTiers:
      'General garden, gallery & café entry is FREE. Closed Mondays (except school/public holidays).',
    operatingHours: {
      from: '08:30',
      to: '16:30',
      isOpen: true,
      weeklySchedule: [
        { day: 'Monday', isOpen: false, from: '08:30', to: '16:30' },
        { day: 'Tuesday', isOpen: true, from: '08:30', to: '16:30' },
        { day: 'Wednesday', isOpen: true, from: '08:30', to: '16:30' },
        { day: 'Thursday', isOpen: true, from: '08:30', to: '16:30' },
        { day: 'Friday', isOpen: true, from: '08:30', to: '16:30' },
        { day: 'Saturday', isOpen: true, from: '08:30', to: '16:30' },
        { day: 'Sunday', isOpen: true, from: '08:30', to: '16:30' },
      ],
    },
    inclusions: ['Cliffside Café Balcony', 'Tea Factory Viewing Gallery', 'Plantation Walk'],
  }),
  normalizeFarmTicket({
    id: 'cameron-valley-tea-bharat',
    attraction: 'Cameron Valley Tea (Bharat)',
    detailedLocation: 'Batu 34, Jalan Besar (FT59 Tanah Rata–Ringlet), 39000 Tanah Rata',
    lat: 4.4552,
    lng: 101.3688,
    township: 'Tanah Rata',
    mainCategory: 'Tea Plantations',
    subCategory: 'Tea Estate',
    freeAdmission: false,
    adultPriceCitizen: 'RM4',
    adultPriceNonCitizen: 'RM4',
    childPriceCitizen: 'Free',
    childPriceNonCitizen: 'Free',
    seniorPriceCitizen: 'RM4',
    seniorPriceNonCitizen: 'RM4',
    notesAndCitizenshipTiers:
      'RM4 walk-in valley pass (optional RM20 buggy ride). Same rate for MyKad & Non-Citizens.',
    operatingHours: { from: '08:30', to: '18:00', isOpen: true },
    inclusions: ['Tea Valley Trail', 'Waterfall Access (Buggy)', 'Tea House Terrace'],
  }),
  normalizeFarmTicket({
    id: 'the-sheep-sanctuary',
    attraction: 'The Sheep Sanctuary',
    detailedLocation: 'Pasar Pagi Kea Farm, Jalan Besar Kea Farm, 39100 Brinchang',
    lat: 4.5028,
    lng: 101.4081,
    township: 'Kea Farm',
    mainCategory: 'Animal Farms',
    subCategory: 'Petting Zoo',
    freeAdmission: false,
    adultPriceCitizen: 'RM12',
    adultPriceNonCitizen: 'RM12',
    childPriceCitizen: 'RM7',
    childPriceNonCitizen: 'RM7',
    seniorPriceCitizen: 'RM12',
    seniorPriceNonCitizen: 'RM12',
    notesAndCitizenshipTiers: 'Includes 1 feed box. Under 3 free. Same flat rate for MyKad & Non-Citizens.',
    operatingHours: { from: '09:00', to: '17:30', isOpen: true },
    inclusions: ['1x Feed Box Included', 'Sheep Petting Pen', 'Alpaca Photo Deck'],
  }),
  normalizeFarmTicket({
    id: 'mossy-forest-eco-park',
    attraction: 'Mossy Forest Eco Park',
    detailedLocation: 'Gunung Brinchang Summit Road, 39100 Brinchang (2,032m ASL)',
    lat: 4.5245,
    lng: 101.3812,
    township: 'Brinchang',
    mainCategory: 'Forest & Trails',
    subCategory: 'Eco Park',
    freeAdmission: false,
    adultPriceCitizen: 'RM10',
    adultPriceNonCitizen: 'RM30',
    childPriceCitizen: 'RM5',
    childPriceNonCitizen: 'RM15',
    seniorPriceCitizen: 'RM5',
    seniorPriceNonCitizen: 'RM30',
    notesAndCitizenshipTiers:
      'Tiered entry: MyKad RM10 Adult / RM5 Child & Senior; Non-Citizen RM30 Adult & Senior / RM15 Child. Excludes 4WD Land Rover transport.',
    operatingHours: { from: '08:00', to: '16:00', isOpen: true },
    inclusions: ['Cloud Forest Boardwalk', 'Canopy Viewing Tower', 'Forestry Permit'],
  }),
  normalizeFarmTicket({
    id: 'big-red-strawberry-farm',
    attraction: 'Big Red Strawberry Farm',
    detailedLocation: 'Brinchang Hilltop (above Star Regency Hotel), 39100 Brinchang',
    lat: 4.4926,
    lng: 101.3887,
    township: 'Brinchang',
    mainCategory: 'Floral & Gardens',
    subCategory: 'Strawberry Farm',
    freeAdmission: true,
    adultPriceCitizen: 'Free',
    adultPriceNonCitizen: 'Free',
    childPriceCitizen: 'Free',
    childPriceNonCitizen: 'Free',
    seniorPriceCitizen: 'Free',
    seniorPriceNonCitizen: 'Free',
    notesAndCitizenshipTiers:
      'Free entry; pay only for self-picking strawberries by weight or café items.',
    operatingHours: { from: '09:00', to: '18:00', isOpen: true },
    inclusions: ['Free Farm Admission', 'Hydroponic Lettuce & Cactus Walk', 'Strawberry Café'],
  }),
  normalizeFarmTicket({
    id: 'time-tunnel-museum',
    attraction: 'Time Tunnel Museum',
    detailedLocation: 'UT/MR/F-255, Jalan Sungai Burong (Kok Lim Strawberry Farm complex), 39100 Brinchang',
    lat: 4.4962,
    lng: 101.3948,
    township: 'Brinchang',
    mainCategory: 'Museums & Indoor',
    subCategory: 'Heritage Museum',
    freeAdmission: false,
    adultPriceCitizen: 'RM8',
    adultPriceNonCitizen: 'RM8',
    childPriceCitizen: 'RM6',
    childPriceNonCitizen: 'RM6',
    seniorPriceCitizen: 'RM8',
    seniorPriceNonCitizen: 'RM8',
    notesAndCitizenshipTiers: 'Flat rate for MyKad & Non-Citizens.',
    operatingHours: { from: '09:00', to: '18:00', isOpen: true },
    inclusions: ['Cameron Memorabilia Galleries', 'Jim Thompson Exhibit', 'Vintage Kopitiam Set'],
  }),
  normalizeFarmTicket({
    id: 'cactus-valley',
    attraction: 'Cactus Valley',
    detailedLocation: 'Pekan Brinchang (Hilltop beside Big Red), 39100 Brinchang',
    lat: 4.4932,
    lng: 101.3865,
    township: 'Brinchang',
    mainCategory: 'Floral & Gardens',
    subCategory: 'Cactus & Nursery',
    freeAdmission: false,
    adultPriceCitizen: 'RM10',
    adultPriceNonCitizen: 'RM10',
    childPriceCitizen: 'RM5',
    childPriceNonCitizen: 'RM5',
    seniorPriceCitizen: 'RM10',
    seniorPriceNonCitizen: 'RM10',
    notesAndCitizenshipTiers: 'Flat rate for MyKad & Non-Citizens.',
    operatingHours: { from: '08:00', to: '18:00', isOpen: true },
    inclusions: ['60-Year Giant Cacti', 'Ornamental Succulents', 'Covered Greenhouses'],
  }),
  normalizeFarmTicket({
    id: 'or-garden-cameron',
    attraction: 'O&R Garden',
    detailedLocation: 'Brinchang / Kea Farm Corridor, 39100 Brinchang',
    lat: 4.4992,
    lng: 101.4018,
    township: 'Kea Farm',
    mainCategory: 'Floral & Gardens',
    subCategory: 'Flower Park',
    freeAdmission: false,
    adultPriceCitizen: 'RM25',
    adultPriceNonCitizen: 'RM25',
    childPriceCitizen: 'RM15',
    childPriceNonCitizen: 'RM15',
    seniorPriceCitizen: 'RM25',
    seniorPriceNonCitizen: 'RM25',
    notesAndCitizenshipTiers: 'Flat rate for MyKad & Non-Citizens.',
    operatingHours: { from: '09:00', to: '18:00', isOpen: true },
    inclusions: ['Orchid & Rose Conservatory', 'Terraced Garden Views'],
  }),
  normalizeFarmTicket({
    id: 'zoomania-butterfly-farm',
    attraction: 'ZooMania Butterfly Farm',
    detailedLocation: 'Batu 43, Jalan Besar Kea Farm, 39100 Brinchang',
    lat: 4.5059,
    lng: 101.4106,
    township: 'Kea Farm',
    mainCategory: 'Animal Farms',
    subCategory: 'Butterfly Garden',
    freeAdmission: false,
    adultPriceCitizen: 'RM15',
    adultPriceNonCitizen: 'RM15',
    childPriceCitizen: 'RM8',
    childPriceNonCitizen: 'RM8',
    seniorPriceCitizen: 'RM15',
    seniorPriceNonCitizen: 'RM15',
    notesAndCitizenshipTiers: 'Flat rate for MyKad & Non-Citizens. Includes butterfly enclosure & reptile house.',
    operatingHours: { from: '09:00', to: '18:00', isOpen: true },
    inclusions: ['Rajah Brooke Birdwing Sanctuary', 'Reptile & Insectarium', 'Mini Petting Corner'],
  }),
  normalizeFarmTicket({
    id: 'boh-tea-plantation-habu',
    attraction: 'BOH Tea Plantation (Habu)',
    detailedLocation: 'Jalan Boh, Ringlet / Habu, 39200 Cameron Highlands',
    lat: 4.4426,
    lng: 101.3894,
    township: 'Habu',
    mainCategory: 'Tea Plantations',
    subCategory: 'Tea Estate',
    freeAdmission: true,
    adultPriceCitizen: 'Free',
    adultPriceNonCitizen: 'Free',
    childPriceCitizen: 'Free',
    childPriceNonCitizen: 'Free',
    seniorPriceCitizen: 'Free',
    seniorPriceNonCitizen: 'Free',
    notesAndCitizenshipTiers: 'Original 1929 BOH Estate. Free admission to plantation grounds & tea shop.',
    operatingHours: { from: '09:00', to: '16:30', isOpen: true },
    inclusions: ['Heritage Factory Tour', 'Tea Tasting Shop', 'Scenic Estate Drive'],
  }),
  normalizeFarmTicket({
    id: 'rajus-hill-strawberry-farm',
    attraction: "Raju's Hill Strawberry Farm",
    detailedLocation: 'Jalan Kea Farm (Opposite Copthorne Hotel), 39100 Brinchang',
    lat: 4.5034,
    lng: 101.4073,
    township: 'Kea Farm',
    mainCategory: 'Floral & Gardens',
    subCategory: 'Strawberry Farm',
    freeAdmission: true,
    adultPriceCitizen: 'Free',
    adultPriceNonCitizen: 'Free',
    childPriceCitizen: 'Free',
    childPriceNonCitizen: 'Free',
    seniorPriceCitizen: 'Free',
    seniorPriceNonCitizen: 'Free',
    notesAndCitizenshipTiers: 'Free entry; optional pay-by-weight strawberry self-picking.',
    operatingHours: { from: '08:30', to: '18:30', isOpen: true },
    inclusions: ['Free Farm Admission', 'Strawberry Café', 'Organic Vegetable Plots'],
  }),
  normalizeFarmTicket({
    id: 'ee-feng-gu-bee-farm',
    attraction: 'Ee Feng Gu Honey Bee Farm',
    detailedLocation: '75, Batu 43, Green Cow, Kea Farm, 39100 Brinchang',
    lat: 4.5072,
    lng: 101.4122,
    township: 'Kea Farm',
    mainCategory: 'Animal Farms',
    subCategory: 'Bee Farm',
    freeAdmission: true,
    adultPriceCitizen: 'Free',
    adultPriceNonCitizen: 'Free',
    childPriceCitizen: 'Free',
    childPriceNonCitizen: 'Free',
    seniorPriceCitizen: 'Free',
    seniorPriceNonCitizen: 'Free',
    notesAndCitizenshipTiers: 'Free admission to apiary walk, wishing maze, and raw highland honey tasting.',
    operatingHours: { from: '08:00', to: '19:00', isOpen: true },
    inclusions: ['Apiary Bee Hives Walk', 'Honey Tasting Hall', 'Green Cow Garden Maze'],
  }),
  normalizeFarmTicket({
    id: 'cameron-highlands-rose-centre',
    attraction: 'Cameron Highlands Rose Centre',
    detailedLocation: 'Kea Farm Valley Slope, 39100 Brinchang',
    lat: 4.5046,
    lng: 101.4055,
    township: 'Kea Farm',
    mainCategory: 'Floral & Gardens',
    subCategory: 'Flower Park',
    freeAdmission: false,
    adultPriceCitizen: 'RM8',
    adultPriceNonCitizen: 'RM8',
    childPriceCitizen: 'RM5',
    childPriceNonCitizen: 'RM5',
    seniorPriceCitizen: 'RM8',
    seniorPriceNonCitizen: 'RM8',
    notesAndCitizenshipTiers: 'Flat rate for MyKad & Non-Citizens across all hillside rose terraces.',
    operatingHours: { from: '08:30', to: '18:00', isOpen: true },
    inclusions: ['Hilltop Rose Terraces', 'Valley Lookout Point', 'Bonsai Garden'],
  }),
  normalizeFarmTicket({
    id: 'rose-valley-tringkap',
    attraction: 'Rose Valley Tringkap',
    detailedLocation: 'Tringkap Valley Road, 39100 Tringkap',
    lat: 4.5138,
    lng: 101.4241,
    township: 'Tringkap',
    mainCategory: 'Floral & Gardens',
    subCategory: 'Flower Park',
    freeAdmission: false,
    adultPriceCitizen: 'RM10',
    adultPriceNonCitizen: 'RM10',
    childPriceCitizen: 'RM5',
    childPriceNonCitizen: 'RM5',
    seniorPriceCitizen: 'RM10',
    seniorPriceNonCitizen: 'RM10',
    notesAndCitizenshipTiers: 'Flat rate for MyKad & Non-Citizens. Over 450 rose varieties.',
    operatingHours: { from: '08:30', to: '18:00', isOpen: true },
    inclusions: ['450+ Rose Varieties', 'Floral Walkways'],
  }),
  normalizeFarmTicket({
    id: 'kea-farm-agro-market',
    attraction: 'Kea Farm Morning Agro Market',
    detailedLocation: 'Jalan Kea Farm, 39100 Brinchang',
    lat: 4.5045,
    lng: 101.4079,
    township: 'Kea Farm',
    mainCategory: 'Markets & Temples',
    subCategory: 'Morning Market',
    freeAdmission: true,
    adultPriceCitizen: 'Free',
    adultPriceNonCitizen: 'Free',
    childPriceCitizen: 'Free',
    childPriceNonCitizen: 'Free',
    seniorPriceCitizen: 'Free',
    seniorPriceNonCitizen: 'Free',
    notesAndCitizenshipTiers: 'Free open-air highland market street; pay only for produce & snacks.',
    operatingHours: { from: '08:00', to: '18:00', isOpen: true },
    inclusions: ['Pearl Sweet Corn', 'Strawberries & Vegetables', 'Highland Street Snacks'],
  }),
  normalizeFarmTicket({
    id: 'robinson-falls-trail',
    attraction: 'Robinson Falls & Trail 9',
    detailedLocation: 'Jalan Persiaran Dayang Endah, 39000 Tanah Rata',
    lat: 4.4631,
    lng: 101.3866,
    township: 'Tanah Rata',
    mainCategory: 'Forest & Trails',
    subCategory: 'Jungle Trail & Waterfall',
    freeAdmission: true,
    adultPriceCitizen: 'Free',
    adultPriceNonCitizen: 'Free',
    childPriceCitizen: 'Free',
    childPriceNonCitizen: 'Free',
    seniorPriceCitizen: 'Free',
    seniorPriceNonCitizen: 'Free',
    notesAndCitizenshipTiers: 'Free public rainforest waterfall trail; wear grippy footwear.',
    operatingHours: { from: '07:00', to: '17:30', isOpen: true },
    inclusions: ['Cascading Waterfall', 'Trail 9 Forest Walk'],
  }),
  normalizeFarmTicket({
    id: 'parit-falls-recreation-park',
    attraction: 'Parit Waterfall & Trail 4',
    detailedLocation: 'Taman Rekreasi Air Terjun Parit, 39000 Tanah Rata',
    lat: 4.4775,
    lng: 101.3849,
    township: 'Tanah Rata',
    mainCategory: 'Forest & Trails',
    subCategory: 'Jungle Trail & Waterfall',
    freeAdmission: true,
    adultPriceCitizen: 'Free',
    adultPriceNonCitizen: 'Free',
    childPriceCitizen: 'Free',
    childPriceNonCitizen: 'Free',
    seniorPriceCitizen: 'Free',
    seniorPriceNonCitizen: 'Free',
    notesAndCitizenshipTiers: 'Free entry forest canopy walk near Century Pines Resort.',
    operatingHours: { from: '07:30', to: '18:00', isOpen: true },
    inclusions: ['Suspension Bridge Walk', 'Parit Stream Cascade'],
  }),
  normalizeFarmTicket({
    id: 'sam-poh-temple-brinchang',
    attraction: 'Sam Poh Temple Brinchang',
    detailedLocation: 'Jalan Pecah Batu, 39100 Brinchang',
    lat: 4.4875,
    lng: 101.3911,
    township: 'Brinchang',
    mainCategory: 'Markets & Temples',
    subCategory: 'Temple & Shrine',
    freeAdmission: true,
    adultPriceCitizen: 'Free',
    adultPriceNonCitizen: 'Free',
    childPriceCitizen: 'Free',
    childPriceNonCitizen: 'Free',
    seniorPriceCitizen: 'Free',
    seniorPriceNonCitizen: 'Free',
    notesAndCitizenshipTiers: 'Free hillside Buddhist temple overlooking Brinchang valley.',
    operatingHours: { from: '08:00', to: '18:00', isOpen: true },
    inclusions: ['Hilltop Temple Courtyard', 'Valley Panorama'],
  }),
];

export interface AttractionRateCalculationInput {
  paxCount: number;
  citizenshipTier?: 'mykad' | 'non_citizen' | 'mixed';
  adults?: number;
  children?: number;
  seniors?: number;
}

export interface AttractionRateCalculationResult {
  totalRm: number;
  isFreeEntry: boolean;
  isTieredRate: boolean;
  perAdultRm: number;
  perChildRm: number;
  perSeniorRm: number;
  breakdownLabel: string;
}

export function cacheFarmTicketsOffline(tickets: FarmTicket[]): void {
  if (typeof window === 'undefined' || !Array.isArray(tickets) || tickets.length === 0) return;
  try {
    localStorage.setItem(FARM_TICKETS_OFFLINE_CACHE_KEY, JSON.stringify(tickets));
  } catch {
    // ignore storage limits
  }
}

export function getOfflineCachedFarmTickets(): FarmTicket[] {
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(FARM_TICKETS_OFFLINE_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length >= 10) {
          return parsed.map((item) => normalizeFarmTicket(item));
        }
      }
    } catch {}
  }
  return POPULAR_FARM_TICKETS;
}

export function matchFarmTicketByName(
  placeName: string,
  tickets: FarmTicket[] = POPULAR_FARM_TICKETS
): FarmTicket | null {
  const q = String(placeName || '').trim().toLowerCase();
  if (!q) return null;

  // Merge cloud/passed tickets with full 22-attraction baseline so nothing is ever missing
  const mergedMap = new Map<string, FarmTicket>();
  for (const t of POPULAR_FARM_TICKETS) {
    mergedMap.set(t.attraction.toLowerCase(), t);
  }
  for (const t of tickets) {
    const norm = normalizeFarmTicket(t);
    mergedMap.set(norm.attraction.toLowerCase(), norm);
  }
  const pool = Array.from(mergedMap.values());

  const exact = pool.find(
    (t) =>
      t.attraction.toLowerCase() === q ||
      t.id.toLowerCase() === q ||
      t.name.toLowerCase() === q
  );
  if (exact) return exact;

  // Smart fuzzy aliases for common CamGo directory names
  const cleanTokens = q
    .replace(/cameron highlands|cameron|the |nature reserve|eco park|boardwalk|trail/gi, '')
    .trim();

  return (
    pool.find((t) => {
      const target = t.attraction.toLowerCase();
      return (
        target.includes(q) ||
        q.includes(target) ||
        (cleanTokens.length >= 4 && target.includes(cleanTokens))
      );
    }) || null
  );
}

export function calculateAttractionTicketEstimate(
  ticket: FarmTicket,
  party: AttractionRateCalculationInput
): AttractionRateCalculationResult {
  const paxCount = Math.max(1, Math.round(party.paxCount || 1));
  const tier = party.citizenshipTier || 'mykad';

  if (ticket.freeAdmission || ticket.isFree) {
    return {
      totalRm: 0,
      isFreeEntry: true,
      isTieredRate: false,
      perAdultRm: 0,
      perChildRm: 0,
      perSeniorRm: 0,
      breakdownLabel: 'Free Entry',
    };
  }

  const adultMyKad = parseRmPriceValue(ticket.adultPriceCitizen);
  const adultNon = parseRmPriceValue(ticket.adultPriceNonCitizen);
  const childMyKad = parseRmPriceValue(ticket.childPriceCitizen);
  const childNon = parseRmPriceValue(ticket.childPriceNonCitizen);
  const seniorMyKad = parseRmPriceValue(ticket.seniorPriceCitizen);
  const seniorNon = parseRmPriceValue(ticket.seniorPriceNonCitizen);

  const isTieredRate =
    adultMyKad !== adultNon || childMyKad !== childNon || seniorMyKad !== seniorNon;

  const perAdultRm =
    tier === 'non_citizen'
      ? adultNon
      : tier === 'mixed'
      ? Number(((adultMyKad + adultNon) / 2).toFixed(2))
      : adultMyKad;

  const perChildRm =
    tier === 'non_citizen'
      ? childNon
      : tier === 'mixed'
      ? Number(((childMyKad + childNon) / 2).toFixed(2))
      : childMyKad;

  const perSeniorRm =
    tier === 'non_citizen'
      ? seniorNon
      : tier === 'mixed'
      ? Number(((seniorMyKad + seniorNon) / 2).toFixed(2))
      : seniorMyKad;

  let adults = Number(party.adults ?? paxCount);
  let children = Number(party.children ?? 0);
  let seniors = Number(party.seniors ?? 0);

  if (adults + children + seniors !== paxCount || adults < 0 || children < 0 || seniors < 0) {
    adults = paxCount;
    children = 0;
    seniors = 0;
  }

  const totalRm = Number((adults * perAdultRm + children * perChildRm + seniors * perSeniorRm).toFixed(2));
  const isFreeEntry = totalRm === 0;

  const parts: string[] = [];
  if (adults > 0) parts.push(`${adults} Adult × RM${perAdultRm}`);
  if (children > 0) parts.push(`${children} Child × RM${perChildRm}`);
  if (seniors > 0) parts.push(`${seniors} Senior × RM${perSeniorRm}`);

  return {
    totalRm,
    isFreeEntry,
    isTieredRate,
    perAdultRm,
    perChildRm,
    perSeniorRm,
    breakdownLabel: parts.join(' + ') || `${paxCount} Pax`,
  };
}
