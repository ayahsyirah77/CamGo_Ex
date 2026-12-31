import { auth } from '../lib/firebase';

const BUILTIN_ADMIN_EMAILS = [
  'ayahsyirah77@gmail.com',
  'asuypower7984@gmail.com',
];

function getEnvAdminEmails(): string[] {
  const raw =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_ADMIN_EMAILS === 'string'
      ? import.meta.env.VITE_ADMIN_EMAILS
      : '';
  return raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.includes('@'));
}

export function getAllowedAdminEmails(): string[] {
  return Array.from(new Set([...BUILTIN_ADMIN_EMAILS, ...getEnvAdminEmails()]));
}

/**
 * Strictly validates an email against an explicit administrator allowlist.
 * Never performs substring matching (e.g., `.includes('admin')`).
 */
export function isAllowedAdminEmail(email?: string | null): boolean {
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes('@')) return false;
  return getAllowedAdminEmails().includes(normalized);
}

const STRICT_ADMIN_ROLES = new Set(['admin', 'super_admin', 'superadmin']);

/**
 * Strictly checks whether a user profile belongs to an administrator account
 * (explicit admin role or allowlisted admin email). Never grants access to
 * guests, regular travelers, vendors, or non-admin guides.
 */
export function isStrictAdminUser(
  user?: { role?: string | null; email?: string | null } | null
): boolean {
  if (!user) return false;
  if (typeof user.role === 'string' && STRICT_ADMIN_ROLES.has(user.role.trim().toLowerCase())) {
    return true;
  }
  return isAllowedAdminEmail(user.email);
}

/**
 * Checks whether the current runtime is an AI Studio iframe preview host.
 */
export function isAIStudioPreviewOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host.includes('googleusercontent.com') || host.includes('aistudio');
}

/**
 * Retrieves the current Firebase ID token (when authenticated) for Bearer headers.
 */
export async function getFirebaseAuthHeaders(
  extraHeaders: Record<string, string> = {}
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };
  try {
    const currentFbUser = auth?.currentUser;
    if (currentFbUser) {
      const idToken = await currentFbUser.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    }
  } catch {
    // Non-fatal if user is browsing unauthenticated
  }
  return headers;
}
