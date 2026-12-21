import {
  BudgetBreakdown,
  DirectoryCategory,
  DirectoryItem,
  HighwayRoute,
  ItineraryStop,
  LiveAlert,
  PartyComposition,
  PerStopTicketSubtotal,
  TaxiSegment,
  TicketMatrixPricing,
} from '../types/camgoSync';
import { FarmTicket, Place } from '../types';
import { parseRmPriceValue } from '../data/farmTicketsData';

function roundMyr(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function clampNonNegativeInt(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

export function calculateTicketSubtotal(
  stop: Pick<ItineraryStop, 'hasEntranceFee' | 'pricing'>,
  party: PartyComposition
): number {
  if (!stop.hasEntranceFee || !stop.pricing) {
    return 0;
  }
  const tier = stop.pricing[party.citizenship] || stop.pricing.mykad;
  if (!tier) return 0;

  const adults = clampNonNegativeInt(party.adults);
  const children = clampNonNegativeInt(party.children);
  const seniors = clampNonNegativeInt(party.seniors);

  const total =
    adults * (Number(tier.adult) || 0) +
    children * (Number(tier.child) || 0) +
    seniors * (Number(tier.senior) || 0);

  return roundMyr(Math.max(0, total));
}

export function recalculateBudget(
  stops: ItineraryStop[],
  party: PartyComposition,
  taxiSegments: TaxiSegment[]
): BudgetBreakdown {
  const perStopTickets: PerStopTicketSubtotal[] = stops.map((stop) => ({
    stopId: stop.id,
    name: stop.name,
    subtotalMyr: calculateTicketSubtotal(stop, party),
  }));

  const ticketTotalMyr = roundMyr(
    perStopTickets.reduce((sum, entry) => sum + entry.subtotalMyr, 0)
  );

  const taxiTotalMyr = roundMyr(
    taxiSegments.reduce((sum, seg) => sum + Math.max(0, Number(seg.estimatedFareMyr) || 0), 0)
  );

  const grandTotalMyr = roundMyr(ticketTotalMyr + taxiTotalMyr);

  return {
    ticketTotalMyr,
    taxiTotalMyr,
    grandTotalMyr,
    perStopTickets,
    updatedAt: new Date().toISOString(),
  };
}

export function mapAlertsToStops(
  stops: ItineraryStop[],
  alerts: LiveAlert[]
): ItineraryStop[] {
  const activeByRoute = new Map<HighwayRoute, string[]>();

  alerts.forEach((alert) => {
    if (!alert.active) return;
    const existing = activeByRoute.get(alert.route) || [];
    if (!existing.includes(alert.id)) {
      existing.push(alert.id);
    }
    activeByRoute.set(alert.route, existing);
  });

  return stops.map((stop) => {
    const matched = activeByRoute.get(stop.route) || [];
    return {
      ...stop,
      affectedAlertIds: [...matched],
    };
  });
}

export function inferHighwayRoute(text?: string, township?: string): HighwayRoute {
  const haystack = `${text || ''} ${township || ''}`.toLowerCase();
  if (
    haystack.includes('ft185') ||
    haystack.includes('ft 185') ||
    haystack.includes('simpang pulai') ||
    haystack.includes('kampung raja') ||
    haystack.includes('kg raja') ||
    haystack.includes('kuala terla') ||
    haystack.includes('blue valley')
  ) {
    return 'FT185';
  }
  if (
    haystack.includes('ft102') ||
    haystack.includes('ft 102') ||
    haystack.includes('sungai koyan') ||
    haystack.includes('sg koyan') ||
    haystack.includes('bertam valley') ||
    haystack.includes('pos betau')
  ) {
    return 'FT102';
  }
  if (
    haystack.includes('ft59') ||
    haystack.includes('ft 59') ||
    haystack.includes('tapah') ||
    haystack.includes('ringlet') ||
    haystack.includes('habu') ||
    haystack.includes('tanah rata') ||
    haystack.includes('brinchang') ||
    haystack.includes('kea farm') ||
    haystack.includes('tringkap')
  ) {
    return 'FT59';
  }
  return 'LOCAL';
}

function mapPlaceCategoryToDirectoryCategory(rawCategory?: string): DirectoryCategory {
  const cat = (rawCategory || '').toLowerCase();
  if (cat.includes('masjid') || cat.includes('mosque') || cat.includes('surau') || cat.includes('prayer')) {
    return 'mosque';
  }
  if (cat.includes('homestay') || cat.includes('hotel') || cat.includes('stay') || cat.includes('accommodation')) {
    return 'homestay';
  }
  if (cat.includes('food') || cat.includes('cafe') || cat.includes('restaurant') || cat.includes('eat') || cat.includes('steamboat')) {
    return 'restaurant';
  }
  if (cat.includes('park') || cat.includes('ev')) {
    return 'parking';
  }
  if (cat.includes('trail') || cat.includes('hike') || cat.includes('forest')) {
    return 'trail';
  }
  return 'attraction';
}

export function buildPricingFromFarmTicket(ticket: FarmTicket): TicketMatrixPricing | undefined {
  const mykadAdult = parseRmPriceValue(ticket.adultPriceCitizen ?? ticket.adultPrice ?? ticket.adultPriceRm);
  const mykadChild = parseRmPriceValue(ticket.childPriceCitizen ?? ticket.childPrice ?? ticket.childPriceRm);
  const mykadSenior = parseRmPriceValue(
    ticket.seniorPriceCitizen ?? ticket.seniorPrice ?? ticket.seniorPriceRm
  );

  const foreignAdultRaw = parseRmPriceValue(ticket.adultPriceNonCitizen);
  const foreignChildRaw = parseRmPriceValue(ticket.childPriceNonCitizen);
  const foreignSeniorRaw = parseRmPriceValue(ticket.seniorPriceNonCitizen);

  if (
    ticket.freeAdmission &&
    mykadAdult === 0 &&
    mykadChild === 0 &&
    mykadSenior === 0 &&
    foreignAdultRaw === 0
  ) {
    return undefined;
  }

  const notes = String(ticket.notesAndCitizenshipTiers || '');
  const foreignMatch = notes.match(/(?:non[-\s]?citizen|foreigner|tourist|warga asing)[^0-9]{0,20}(?:rm\s*)?(\d+(?:\.\d{1,2})?)/i);
  const foreignerAdult =
    foreignAdultRaw > 0
      ? foreignAdultRaw
      : foreignMatch
        ? Number(foreignMatch[1])
        : mykadAdult;
  const foreignRatio = mykadAdult > 0 ? foreignerAdult / mykadAdult : 1;

  const resolvedMykadSenior = mykadSenior > 0 ? mykadSenior : mykadChild > 0 ? mykadChild : mykadAdult;
  const resolvedForeignChild =
    foreignChildRaw > 0 ? foreignChildRaw : mykadChild > 0 ? mykadChild * foreignRatio : 0;
  const resolvedForeignSenior =
    foreignSeniorRaw > 0
      ? foreignSeniorRaw
      : mykadSenior > 0
        ? mykadSenior * foreignRatio
        : resolvedForeignChild > 0
          ? resolvedForeignChild
          : foreignerAdult;

  return {
    mykad: {
      adult: roundMyr(mykadAdult),
      child: roundMyr(mykadChild),
      senior: roundMyr(resolvedMykadSenior),
    },
    foreigner: {
      adult: roundMyr(foreignerAdult),
      child: roundMyr(resolvedForeignChild),
      senior: roundMyr(resolvedForeignSenior),
    },
  };
}

export function farmTicketToDirectoryItem(ticket: FarmTicket): DirectoryItem {
  const pricing = buildPricingFromFarmTicket(ticket);
  const hasEntranceFee = Boolean(!ticket.freeAdmission && pricing);
  const lat = Number(ticket.lat ?? 4.4716);
  const lng = Number(ticket.lng ?? 101.3767);

  return {
    id: ticket.id,
    name: ticket.attraction || ticket.name || 'Highland Attraction',
    category: 'attraction',
    route: inferHighwayRoute(ticket.detailedLocation, ticket.township),
    coords: {
      lat: Number.isFinite(lat) ? lat : 4.4716,
      lng: Number.isFinite(lng) ? lng : 101.3767,
    },
    hasEntranceFee,
    ...(pricing ? { pricing } : {}),
  };
}

export function placeToDirectoryItem(
  place: Place,
  matchedTicket?: FarmTicket
): DirectoryItem {
  const lat = Number(place.coordinates?.lat ?? 4.4716);
  const lng = Number(place.coordinates?.lng ?? 101.3767);
  const pricing = matchedTicket ? buildPricingFromFarmTicket(matchedTicket) : undefined;

  return {
    id: place.id,
    name: place.name,
    category: mapPlaceCategoryToDirectoryCategory(place.category),
    route: inferHighwayRoute(place.location, place.township),
    coords: {
      lat: Number.isFinite(lat) ? lat : 4.4716,
      lng: Number.isFinite(lng) ? lng : 101.3767,
    },
    hasEntranceFee: Boolean(pricing && !matchedTicket?.freeAdmission),
    ...(pricing ? { pricing } : {}),
  };
}

export function getPartyTotalPax(party: PartyComposition): number {
  return (
    clampNonNegativeInt(party.adults) +
    clampNonNegativeInt(party.children) +
    clampNonNegativeInt(party.seniors)
  );
}
