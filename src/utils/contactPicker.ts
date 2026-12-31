export interface SavedEmergencyContact {
  name: string;
  phone: string;
  usedAt: string;
}

export type PickedContactStatus =
  | 'picked'
  | 'cancelled'
  | 'unsupported'
  | 'blocked'
  | 'empty';

export interface PickedContactResult {
  status: PickedContactStatus;
  name?: string;
  phones: string[];
}

export const TRAIL_CONTACTS_STORAGE_KEY = 'camgo_trail_contacts_v1';
const MAX_SAVED_CONTACTS = 8;

interface NavigatorContactsLike {
  select: (
    properties: Array<'name' | 'tel' | 'email' | 'address' | 'icon'>,
    options?: { multiple?: boolean }
  ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
  getProperties?: () => Promise<string[]>;
}

function getContactsApi(): NavigatorContactsLike | null {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return null;
  }
  if (!('contacts' in navigator) || !('ContactsManager' in window)) {
    return null;
  }
  const api = (navigator as Navigator & { contacts?: NavigatorContactsLike }).contacts;
  if (!api || typeof api.select !== 'function') {
    return null;
  }
  return api;
}

/**
 * Strips spaces, dashes, brackets, and invisible Unicode direction marks
 * while preserving a single leading '+' for international/country codes.
 */
export function normalizeContactPhone(raw: string): string {
  if (typeof raw !== 'string') return '';
  // Remove invisible bidi/zero-width marks commonly embedded in mobile address books
  const cleaned = raw.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '').trim();
  if (!cleaned) return '';
  const hasLeadingPlus = cleaned.startsWith('+');
  const digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';
  return hasLeadingPlus ? `+${digits}` : digits;
}

/**
 * Checks whether the Contact Picker API is available and supports 'tel'.
 */
export async function isContactPickerSupported(): Promise<boolean> {
  const api = getContactsApi();
  if (!api) return false;
  if (typeof api.getProperties === 'function') {
    try {
      const props = await api.getProperties();
      if (Array.isArray(props) && props.length > 0) {
        return props.includes('tel');
      }
    } catch {
      // Some browsers throw in restricted contexts; fall through to runtime check on click
      return true;
    }
  }
  return true;
}

/**
 * Opens the native Contact Picker API (must be called directly from a user gesture).
 * Handles user cancellations silently and reports blocked/unsupported contexts cleanly.
 */
export async function pickEmergencyContact(): Promise<PickedContactResult> {
  const supported = await isContactPickerSupported();
  const api = getContactsApi();
  if (!supported || !api) {
    return { status: 'unsupported', phones: [] };
  }

  try {
    const selected = await api.select(['name', 'tel'], { multiple: false });
    if (!Array.isArray(selected) || selected.length === 0) {
      return { status: 'cancelled', phones: [] };
    }

    const first = selected[0];
    const name = Array.isArray(first?.name)
      ? first.name.find((n) => typeof n === 'string' && n.trim().length > 0)?.trim()
      : undefined;

    const seen = new Set<string>();
    const phones: string[] = [];
    if (Array.isArray(first?.tel)) {
      for (const rawTel of first.tel) {
        const normalized = normalizeContactPhone(rawTel);
        const digitCount = normalized.replace(/\D/g, '').length;
        if (digitCount < 6 || seen.has(normalized)) continue;
        seen.add(normalized);
        phones.push(normalized);
      }
    }

    if (phones.length === 0) {
      return { status: 'empty', name, phones: [] };
    }

    return { status: 'picked', name, phones };
  } catch (err) {
    const errName = err instanceof Error ? err.name : '';
    if (errName === 'AbortError') {
      return { status: 'cancelled', phones: [] };
    }
    if (
      errName === 'SecurityError' ||
      errName === 'InvalidStateError' ||
      errName === 'NotSupportedError' ||
      errName === 'NotAllowedError'
    ) {
      return { status: 'blocked', phones: [] };
    }
    return { status: 'blocked', phones: [] };
  }
}

export function loadSavedTrailContacts(): SavedEmergencyContact[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(TRAIL_CONTACTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedEmergencyContact =>
          Boolean(item) &&
          typeof item.phone === 'string' &&
          normalizeContactPhone(item.phone).replace(/\D/g, '').length >= 6
      )
      .slice(0, MAX_SAVED_CONTACTS);
  } catch {
    return [];
  }
}

function writeSavedTrailContacts(list: SavedEmergencyContact[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      TRAIL_CONTACTS_STORAGE_KEY,
      JSON.stringify(list.slice(0, MAX_SAVED_CONTACTS))
    );
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function saveTrailContact(name: string, phone: string): SavedEmergencyContact[] {
  const normalizedPhone = normalizeContactPhone(phone);
  const digitsKey = normalizedPhone.replace(/\D/g, '');
  if (digitsKey.length < 6) return loadSavedTrailContacts();

  const existing = loadSavedTrailContacts();
  const next: SavedEmergencyContact[] = [
    {
      name: name.trim(),
      phone: normalizedPhone,
      usedAt: new Date().toISOString(),
    },
    ...existing.filter((item) => normalizeContactPhone(item.phone).replace(/\D/g, '') !== digitsKey),
  ].slice(0, MAX_SAVED_CONTACTS);

  writeSavedTrailContacts(next);
  return next;
}

export function removeSavedTrailContact(phone: string): SavedEmergencyContact[] {
  const digitsKey = normalizeContactPhone(phone).replace(/\D/g, '');
  const next = loadSavedTrailContacts().filter(
    (item) => normalizeContactPhone(item.phone).replace(/\D/g, '') !== digitsKey
  );
  writeSavedTrailContacts(next);
  return next;
}
