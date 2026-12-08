export type PriceValue = number | string | null | undefined;

export function hasPriceValue(val: PriceValue): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val === 'number') return Number.isFinite(val) && val > 0;
  return String(val).trim().length > 0;
}

export function normalizePriceInput(val: PriceValue): number | string | undefined {
  if (val === null || val === undefined) return undefined;
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? val : undefined;
  }
  const trimmed = String(val).trim();
  if (!trimmed) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    return Number.isFinite(num) && num > 0 ? num : undefined;
  }
  return trimmed;
}

export function parseRateValue(val: PriceValue): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return Number.isFinite(val) && val > 0 ? val : 0;
  const trimmed = String(val).trim();
  if (!trimmed) return 0;
  const match = trimmed.match(/\d+(?:,\d{3})*(?:\.\d+)?/);
  if (!match) return 0;
  const num = Number(match[0].replace(/,/g, ''));
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function isPriceRangeText(val: PriceValue): boolean {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  return !/^\d+(?:\.\d+)?$/.test(trimmed);
}

export function formatPriceDisplay(val: PriceValue): string {
  if (!hasPriceValue(val)) return '—';
  if (typeof val === 'number') return `RM ${val}`;
  const trimmed = String(val).trim();
  if (!trimmed) return '—';
  if (/^rm\b/i.test(trimmed)) {
    return trimmed.replace(/^rm\s*/i, 'RM ');
  }
  return `RM ${trimmed}`;
}
