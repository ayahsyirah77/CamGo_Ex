import { ValueAddedBundlesConfig } from '../types';

export interface ValueAddedBundleCatalogItem {
  id: 'strawberry_passes' | 'guaranteed_parking' | 'traffic_jam_map' | 'steamboat_rebate';
  emoji: string;
  title: string;
  subtitle: string;
  badgeLabel: string;
}

export const VALUE_ADDED_BUNDLE_CATALOG: ValueAddedBundleCatalogItem[] = [
  {
    id: 'strawberry_passes',
    emoji: '🍓',
    title: 'Free Strawberry Passes',
    subtitle: '2x Farm harvest entry vouchers',
    badgeLabel: '🍓 Free Strawberry Passes',
  },
  {
    id: 'guaranteed_parking',
    emoji: '🅿️',
    title: 'Guaranteed Parking',
    subtitle: 'Kea Farm dedicated slot reservation',
    badgeLabel: '🅿️ Guaranteed Kea Farm Parking',
  },
  {
    id: 'traffic_jam_map',
    emoji: '🗺️',
    title: 'Traffic Jam Map',
    subtitle: 'CamGo Live bypass routes on FT 59',
    badgeLabel: '🗺️ CamGo Live Traffic Map',
  },
  {
    id: 'steamboat_rebate',
    emoji: '🍲',
    title: 'Steamboat Dining Cash',
    subtitle: 'RM10 local partner cash rebate',
    badgeLabel: '🍲 RM10 Steamboat Rebate',
  },
];

export const createDefaultValueAddedBundlesConfig = (): ValueAddedBundlesConfig => ({
  revealOnStaysCard: false,
  items: {
    strawberry_passes: false,
    guaranteed_parking: false,
    traffic_jam_map: false,
    steamboat_rebate: false,
  },
});

export function resolveValueAddedBundlesConfig(
  cfg?: ValueAddedBundlesConfig | null
): ValueAddedBundlesConfig {
  const defaults = createDefaultValueAddedBundlesConfig();
  if (!cfg) return defaults;

  const items: Record<string, boolean> = { ...defaults.items };
  for (const item of VALUE_ADDED_BUNDLE_CATALOG) {
    items[item.id] = Boolean(cfg.items?.[item.id]);
  }

  return {
    revealOnStaysCard: Boolean(cfg.revealOnStaysCard),
    items,
  };
}

export function getRevealedBundledPerks(
  cfg?: ValueAddedBundlesConfig | null
): string[] {
  const resolved = resolveValueAddedBundlesConfig(cfg);
  if (!resolved.revealOnStaysCard) return [];
  return VALUE_ADDED_BUNDLE_CATALOG.filter((item) => Boolean(resolved.items[item.id])).map(
    (item) => item.badgeLabel
  );
}

export function countRevealedBundleItems(
  cfg?: ValueAddedBundlesConfig | null
): number {
  const resolved = resolveValueAddedBundlesConfig(cfg);
  return VALUE_ADDED_BUNDLE_CATALOG.filter((item) => Boolean(resolved.items[item.id])).length;
}
