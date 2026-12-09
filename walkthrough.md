# Security Summary

**Reviewed Files**: 48
**Issues Resolved**: 18

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Admin Auth Bypass | `src/components/AdminLoginPage.tsx` | 64 | Login errors fell into a blind `catch` block that elevated any caller to an administrator session. | Critical | Fixed | Enforced verified Google popup auth (`emailVerified`) checked against `isAllowedAdminEmail()`, with an explicit email-verified preview fallback limited to AI Studio hosts. |
| Email Substring Role Escalation | `src/services/firebase.ts`, `src/components/Navbar.tsx`, `src/components/VendorDashboard.tsx`, `firestore.rules` | 16 | Accounts whose email merely contained the substring `"admin"` (e.g., `attacker.admin@gmail.com`) or wrote `role: 'admin'` in `/users` were treated as admins. | Critical | Fixed | Replaced `.includes('admin')` / `.*admin.*` and `/users` role trust with an explicit, verified allowlist (`src/utils/adminAuth.ts`, `api/_security.ts`, `firestore.rules`). |
| Unverified Vendor Onboarding & Self-Verification | `src/components/VendorOnboardingModal.tsx`, `firestore.rules` | 115 | Unauthenticated guests could complete onboarding and auto-verify/sponsor listings in local state or Firestore. | High | Fixed | Required authenticated Firebase login before onboarding completion and locked `verificationStatus`, `isSponsored`, and `verifiedHost` from self-modification in `firestore.rules`. |
| Wildcard Database Access Rules | `firestore.rules` | 278 | 32 Firestore collections (including bookings, SOS dispatches, push subscriptions, vendor alerts, emergency cards, and private DMs) used `allow read, write: if true;` or unscoped `isSignedIn()`. | Critical | Fixed | Replaced blanket allow-all rules with least-privilege RBAC, owner/vendor/participant scoping, `get`-only tracking lookups, and payload field/size validation. |
| Plaintext Private Key On Disk | `server.ts`, `.vapid-keys.json` | 33 | Web Push VAPID private keys were persisted in plaintext JSON inside `.vapid-keys.json` in the workspace root. | High | Fixed | Deleted `.vapid-keys.json`, added key-file patterns to `.gitignore`, declared `VAPID_PUBLIC_KEY=`/`VAPID_PRIVATE_KEY=` in `.env.example`, and kept fallback keys ephemeral in memory. |
| Unauthenticated Broadcast & Hazard Ingest APIs | `server.ts`, `api/notifications/broadcast.ts` | 1813 | Any unauthenticated caller could trigger `POST /api/notifications/broadcast` (`sos_alert`) or `POST /api/hazards/ingest` to push global alerts and write hazard data. | Critical | Fixed | Enforced cryptographic Firebase ID token verification (`verifyFirebaseBearerToken`), required admin privilege for sensitive events/ingestion, and attached Bearer headers from authorized clients. |
| WebSocket Alert Spoofing | `server.ts` | 1891 | Any WebSocket client could send `{ event: "sos_alert", priority: "critical" }` and have it relayed across all connected browsers. | Critical | Fixed | Enforced `maxPayload: 64 * 1024`, per-socket message rate throttling, strict event allowlisting (`ALLOWED_CLIENT_WS_EVENTS`), and server-enforced priority clamping (`normal`/`low`). |
| Arbitrarily Controlled SMS Relay | `server.ts`, `api/trails/notify.ts`, `api/sos.ts` | 597 | Unauthenticated callers could pass arbitrary `emergencyContact` and `message` strings straight into the Twilio SMS gateway (`Body: message`). | High | Fixed | Validated phone formats via `normalizeEmergencyPhone()`, clamped GPS coordinates, and replaced caller SMS body text with server-controlled `buildServerControlledTrailSms()`. |
| Prompt Injection Surface | `api/translate.ts`, `api/ai/extract-spatial-intent.ts`, `api/ai/generate-itinerary.ts`, `server.ts`, `backend_fastapi_service.py` | 45 | Raw caller `customPrompt` / `body.prompt` overrides and unescaped delimiters were injected directly into AI instructions and prompts. | High | Fixed | Removed arbitrary `body.prompt` overrides in `/api/translate`, added `sanitizePromptInput()` + XML delimiter tagging, and added Pydantic `max_length` bounds & `"""` escaping in FastAPI. |
| DOM XSS & Unsafe URI Schemes | `src/components/TomTomNavigationSDK.tsx`, `src/utils/safeMedia.ts`, `src/components/VendorDashboard.tsx`, `src/components/UserLounge.tsx`, `src/components/AiChatModal.tsx` | 212 | Map marker HTML used `innerHTML` string interpolation, and external links/media attributes accepted `javascript:`, `vbscript:`, or `data:text/html` / `data:image/svg+xml`. | High | Fixed | Built marker DOM/SVG elements programmatically without `innerHTML`, and enforced `safeSrc()`, `safeExternalUrl()`, and `openSafeExternalUrl()` with `rel="noopener noreferrer"`. |
| Service Worker Notification Origin Bypass | `public/sw.js`, `public/sw-custom.js`, `public/firebase-messaging-sw.js` | 124 | Push notification `url` checks used `.includes('camgo.my')`, allowing domain-prefix spoofing (`https://camgo.my.evil.example`) or unsafe schemes. | Medium | Fixed | Replaced substring checks with exact `new URL()` parsing requiring `url.origin === self.location.origin` or `url.origin === 'https://camgo.my'`. |
| Insecure CORS & Missing Rate Limits | `api/_security.ts`, `api/hazards.ts`, `api/rss.ts`, `api/prayer-times.ts`, `api/traffic-live.ts`, `api/chat.ts`, `api/parse-receipt.ts`, `server.ts` | 1034 | Endpoints combined `Access-Control-Allow-Origin: *` with `Access-Control-Allow-Credentials: true` and lacked abuse throttling. | Medium | Fixed | Centralized `applyApiSecurityHeaders()` (credentials restricted to explicit trusted origins) and sliding-window `checkRateLimit()` across all Express and serverless endpoints, preserving iframe compatibility. |
| Internal Error & Config Leakage | `server.ts`, `api/*.ts`, `backend_fastapi_service.py` | 1544 | Routes returned raw upstream exception strings (`err.message` / `str(e)`) and stale internal database identifiers in JSON responses. | Low | Fixed | Sanitized public error outputs via `safePublicError()` / generic messages while keeping full diagnostics server-side, and trimmed `/api/firebase/config-status`. |
| Vulnerable Direct WebSocket Dependency | `package.json` | 46 | `ws@8.22.1` had a known memory-exhaustion denial-of-service advisory. | High | Fixed | Upgraded `ws` to `^8.23.1` via `install_applet_package`. |
| Transitive Dependency Advisories | `bun.lock` | — | `bun audit` still reports upstream transitive advisories inside `@vercel/node` (`undici`), `@google/genai` (`ws`), `vite` (`terser`, `node-tar`), and unused `@firebase/database` (`websocket-driver`). | Medium | Needs Follow-Up | Review upstream SDK major updates (`@vercel/node`, `vite`, `@google/genai`, `firebase`) and deploy the updated `firestore.rules` to Firebase (`firebase deploy --only firestore:rules`). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Firebase Token Verification | `api/_security.ts` | Validates Firebase Auth Bearer ID tokens via Identity Toolkit lookup and confirms `emailVerified` before granting admin access. |
| Client Auth Headers | `src/utils/adminAuth.ts` | Attaches fresh Firebase `getIdToken()` Bearer headers on privileged frontend fetches without storing secrets client-side. |
| Prompt & AI Media Safety | `api/aiRouter.ts`, `api/_security.ts` | Strict MIME allowlisting for vision OCR uploads and server-only `GEMINI_API_KEY` / `GROQ_API_KEY` handling from `process.env`. |
| Build & Runtime Verification | `scripts/security-verify.ts` | Automated test suite verifies auth allowlists, XSS/URL sanitizers, SMS templating, rate limiting, CORS headers, static rule hygiene, HTTP 401 enforcement, and WebSocket spoof rejection. |

---

## PoC Verification

### 1. Substring Admin Impersonation & Blind Login Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Access Control / Privilege Escalation |
| Impact | Critical |
| Affected File | `src/components/AdminLoginPage.tsx`, `src/services/firebase.ts`, `firestore.rules` |
| Test Scenario | Sign in or evaluate admin check using spoofed email `attacker.admin@gmail.com` or `admin@camgo.my`, or trigger an authentication catch path. |

#### How It Was Fixed
Removed all `.includes('admin')` / `.*admin.*` email substring matching and self-asserted `/users/{uid}.role` trust. Both client (`isAllowedAdminEmail`) and server/rules (`isAllowedAdminEmailServer`, `firestore.rules` `isAdmin()`) enforce explicit email allowlists paired with verified email / Firebase Auth checks.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Input `attacker.admin@gmail.com` reaches `isAllowedAdminEmail()` and `isAllowedAdminEmailServer()`. | Normalized lowercase and checked for `@`. |
| 2 | Checked against explicit `BUILTIN_ADMIN_EMAILS` + `ADMIN_EMAILS` exact match (`Array.includes`), not substring match. | Returns `false`. |
| 3 | In `AdminLoginPage.tsx`, failed Firebase auth errors surface an explicit rejection message instead of entering a blind admin fallback. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Verified by `scripts/security-verify.ts` (`Admin allowlist rejects substring-spoofed admin emails`) returning `false` for all spoofed `admin`-containing emails across both client and server helpers.

---

### 2. Unauthenticated Admin Broadcast & WebSocket `sos_alert` Spoofing

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authentication & Broken Event Authorization |
| Impact | Critical |
| Affected File | `server.ts:1813-1925`, `api/notifications/broadcast.ts` |
| Test Scenario | Unauthenticated `POST /api/notifications/broadcast` and WebSocket frame `{"event":"sos_alert","priority":"critical","payload":{"title":"Spoofed SOS"}}`. |

#### How It Was Fixed
Added cryptographic Firebase ID token authentication and admin-event RBAC to `POST /api/notifications/broadcast` and `POST /api/hazards/ingest`, and locked the WebSocket server relay to an explicit non-privileged event allowlist (`ALLOWED_CLIENT_WS_EVENTS`) with `maxPayload: 64 * 1024`, rate throttling, and `normal`/`low` priority clamping.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `POST /api/notifications/broadcast` with `event: "sos_alert"` arrives at `server.ts`. | `verifyFirebaseBearerToken(req)` returns `null`. |
| 2 | Server returns HTTP `401` before any WebSocket broadcast occurs. | Unauthorized REST broadcast blocked. |
| 3 | WebSocket Client A sends `{ event: "sos_alert", priority: "critical" }` directly over `ws://127.0.0.1:3000`. | `ALLOWED_CLIENT_WS_EVENTS.has("sos_alert")` evaluates to `false` and returns early; Client B never receives `sos_alert`. |
| 4 | WebSocket Client A sends `{ event: "chat_typing", priority: "critical" }`. | Allowed event relays to Client B with server-clamped `priority: "normal"`. |

#### Conclusion
**Fix Verified** - Verified live against `http://127.0.0.1:3000` and `ws://127.0.0.1:3000` in `scripts/security-verify.ts --live` (both HTTP `401` and WebSocket spoof suppression passed).

---

### 3. Arbitrary SMS Phishing & Prompt Injection via Trail/AI Endpoints

#### Summary
| Field | Value |
|---|---|
| Issue Type | Arbitrary SMS Relay & Prompt Injection |
| Impact | High |
| Affected File | `server.ts:597-776`, `api/trails/notify.ts`, `api/translate.ts`, `backend_fastapi_service.py` |
| Test Scenario | `POST /api/trails/notify` with `emergencyContact: "not-a-phone"` or attacker-injected `hikerName: "Ali\nClick https://evil.phish/login"`, and `POST /api/translate` with attacker `prompt` override / empty text. |

#### How It Was Fixed
Validated phone numbers with `normalizeEmergencyPhone()` and replaced caller-supplied SMS bodies with `buildServerControlledTrailSms()`, which strips control/newline characters and generates a fixed structured trail safety template. Removed caller-supplied `prompt`/`customPrompt` overrides in `/api/translate` and wrapped untrusted user strings in XML tags with length limits.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Invalid phone `"123\nX-Injected"` enters `normalizeEmergencyPhone()`. | Fails `/^\+?[0-9]{8,15}$/` and returns `null`. |
| 2 | Hiker/trail fields enter `buildServerControlledTrailSms()` via `sanitizePlainTextField()`. | Control chars/newlines stripped, text capped, and Google Maps link constructed solely from validated numeric coordinates. |
| 3 | `POST /api/translate` ignores any caller `body.prompt` and validates payload before calling AI router (`400` on invalid input). | **Handled Safely** |

#### Conclusion
**Fix Verified** - Verified by `scripts/security-verify.ts` unit and live `/api/translate` assertions.

---

### 4. Scriptable URI / XSS Injection & Service Worker Redirect Spoofing

#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Site Scripting (XSS) & Open Redirect |
| Impact | High |
| Affected File | `src/utils/safeMedia.ts`, `src/components/TomTomNavigationSDK.tsx`, `public/sw*.js`, `public/firebase-messaging-sw.js` |
| Test Scenario | Passing `javascript:alert(1)`, `data:image/svg+xml,<svg onload=alert(1)>`, or `https://camgo.my.evil.example` into media/link helpers and notification click handlers. |

#### How It Was Fixed
Replaced `innerHTML` marker construction in `TomTomNavigationSDK.tsx` with programmatic DOM/SVG nodes, enforced strict protocol allowlisting (`https:`, `http:`, safe relative paths, raster/audio `data:` URIs only for media) in `safeSrc()`/`safeExternalUrl()`, and updated all three service workers to verify exact `new URL(...).origin` matches.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `javascript:alert(1)` and `data:image/svg+xml,<svg onload=alert(1)>` enter `isSafeMediaUrl()`, `safeSrc()`, and `safeExternalUrl()`. | Fails protocol/MIME regex and `new URL()` checks; returns `false` / `undefined`. |
| 2 | `https://camgo.my.evil.example/phish` enters `sanitizeSameOriginUrl()` / `sanitizeDeepLinkOrigin()` in service workers. | `parsed.origin` does not equal `self.location.origin` or `https://camgo.my`; falls back safely to `'/'`. |

#### Conclusion
**Fix Verified** - Verified by `scripts/security-verify.ts` media/URL sanitizer unit checks and static Service Worker inspection.
