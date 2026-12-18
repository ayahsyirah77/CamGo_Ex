import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocket } from 'ws';

import {
  applyApiSecurityHeaders,
  buildServerControlledTrailSms,
  checkRateLimit,
  isAllowedAdminEmailServer,
  normalizeEmergencyPhone,
  sanitizePromptInput,
} from '../api/_security';
import { isAllowedAdminEmail } from '../src/utils/adminAuth';
import { isSafeMediaUrl, safeExternalUrl, safeSrc } from '../src/utils/safeMedia';

const WORKSPACE_ROOT = process.cwd();
let passed = 0;

function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

async function checkAsync(name: string, fn: () => Promise<void>) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

async function main() {
  // 1. Admin Allowlist Checks (No Substring Bypass)
  check('Admin allowlist rejects substring-spoofed admin emails (client & server)', () => {
    const spoofed = [
      'attacker.admin@gmail.com',
      'admin@camgo.my',
      'myadmin@evil.org',
      'user@admin-domain.com',
      '',
      null,
      undefined,
    ];
    for (const email of spoofed) {
      assert.equal(isAllowedAdminEmail(email), false, `Client accepted spoofed email: ${email}`);
      assert.equal(isAllowedAdminEmailServer(email), false, `Server accepted spoofed email: ${email}`);
    }
    assert.equal(isAllowedAdminEmail('ayahsyirah77@gmail.com'), true);
    assert.equal(isAllowedAdminEmail(' ASUYPower7984@gmail.com '), true);
    assert.equal(isAllowedAdminEmailServer('ayahsyirah77@gmail.com'), true);
    assert.equal(isAllowedAdminEmailServer('asuypower7984@gmail.com'), true);
  });

  // 2. XSS / Media & External URL Validation
  check('Media & external URL sanitizers block scriptable URIs and allow safe media', () => {
    const unsafe = [
      'javascript:alert(1)',
      '  JaVaScRiPt:alert(document.cookie)',
      'vbscript:msgbox(1)',
      'data:text/html,<script>alert(1)</script>',
      'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+',
      'data:image/svg+xml,<svg onload=alert(1)>',
      '//evil.example.com/payload.png',
      '',
    ];
    for (const uri of unsafe) {
      assert.equal(isSafeMediaUrl(uri), false, `isSafeMediaUrl failed to reject: ${uri}`);
      assert.equal(safeSrc(uri), undefined, `safeSrc failed to reject: ${uri}`);
      assert.equal(safeExternalUrl(uri), undefined, `safeExternalUrl failed to reject: ${uri}`);
    }

    assert.equal(safeSrc('https://camgo.my/logo.png'), 'https://camgo.my/logo.png');
    assert.equal(safeSrc('/pwa-192x192.png'), '/pwa-192x192.png');
    assert.equal(
      isSafeMediaUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB'),
      true
    );
    assert.equal(
      isSafeMediaUrl('data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibQ=='),
      true
    );
    assert.equal(safeExternalUrl('https://maps.google.com/?q=4.47,101.38'), 'https://maps.google.com/?q=4.47,101.38');
    // data: images must not be allowed as external navigation hrefs
    assert.equal(safeExternalUrl('data:image/png;base64,AAAA'), undefined);
  });

  // 3. Twilio Phone Normalization & Server-Controlled SMS
  check('Phone validation & SMS template prevent arbitrary SMS injection/phishing', () => {
    assert.equal(normalizeEmergencyPhone('012-345 6789'), '+60123456789');
    assert.equal(normalizeEmergencyPhone('+60198887777'), '+60198887777');
    assert.equal(normalizeEmergencyPhone('999'), '999');
    assert.equal(normalizeEmergencyPhone('not-a-phone'), null);
    assert.equal(normalizeEmergencyPhone('123\nX-Injected'), null);

    const sms = buildServerControlledTrailSms({
      eventType: 'inactivity_warning_15m',
      hikerName: 'Ali\nClick https://evil.phish/login',
      trailName: 'Trail 9\r\nFree Prize',
      coordinates: { lat: 4.472145, lng: 101.376829 },
      stillnessMinutes: 15,
    });
    assert.ok(sms.startsWith('[CamGo Safety] TRAIL INACTIVITY WARNING:'));
    assert.ok(sms.includes('https://www.google.com/maps?q=4.47215,101.37683'));
    assert.equal(sms.includes('\n'), false);
    assert.equal(sms.includes('\r'), false);
  });

  // 4. Sliding-Window Rate Limiter & Prompt Sanitizer
  check('Rate limiter & prompt sanitizer enforce thresholds and strip control chars', () => {
    const key = `test-bucket-${Date.now()}`;
    assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
    assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
    assert.equal(checkRateLimit(key, 2, 60_000).allowed, false);

    const clean = sanitizePromptInput('hello\u0000\u0007world', 20);
    assert.equal(clean, 'helloworld');
  });

  // 5. CORS & Iframe Preview Header Compliance
  check('API security headers never pair wildcard ACAO with ACAC=true or X-Frame-Options: DENY', () => {
    const buildHeaders = (origin?: string) => {
      const headers: Record<string, string> = {};
      const req = { headers: origin ? { origin } : {} };
      const res = {
        setHeader(k: string, v: string) {
          headers[k.toLowerCase()] = String(v);
        },
      };
      applyApiSecurityHeaders(req, res);
      return headers;
    };

    const untrusted = buildHeaders('https://evil-attacker.example');
    assert.equal(untrusted['access-control-allow-origin'], '*');
    assert.equal(untrusted['access-control-allow-credentials'], undefined);
    assert.equal(untrusted['x-frame-options'], undefined);
    assert.equal(untrusted['x-content-type-options'], 'nosniff');

    const trusted = buildHeaders('https://camgo.my');
    assert.equal(trusted['access-control-allow-origin'], 'https://camgo.my');
    assert.equal(trusted['access-control-allow-credentials'], 'true');
    assert.equal(trusted['x-frame-options'], undefined);
  });

  // 6. Static Repository Assertions (No plaintext VAPID file, no wildcard Firestore rules, safe SWs)
  check('Static repo checks: no .vapid-keys.json, hardened firestore.rules & service workers', () => {
    assert.equal(
      fs.existsSync(path.join(WORKSPACE_ROOT, '.vapid-keys.json')),
      false,
      '.vapid-keys.json must not exist on disk'
    );

    const rules = fs.readFileSync(path.join(WORKSPACE_ROOT, 'firestore.rules'), 'utf-8');
    assert.equal(rules.includes(".*admin.*"), false, 'Wildcard email admin match must be removed');
    assert.equal(
      /get\([^)]*\/users\/\$\(request\.auth\.uid\)\)\.data\.role\s*==\s*'admin'/.test(rules),
      false,
      'Self-asserted /users role admin check must be removed'
    );
    assert.equal(/allow\s+read\s*,\s*write\s*:\s*if\s+true\s*;/.test(rules), false, 'Blanket allow read, write: if true must be removed');

    for (const swFile of ['public/sw.js', 'public/sw-custom.js', 'public/firebase-messaging-sw.js']) {
      const swSrc = fs.readFileSync(path.join(WORKSPACE_ROOT, swFile), 'utf-8');
      assert.equal(
        swSrc.includes(".includes('camgo.my')"),
        false,
        `${swFile} must not use substring .includes('camgo.my') URL matching`
      );
      assert.ok(
        swSrc.includes('new URL('),
        `${swFile} must parse notification click URLs via URL`
      );
    }
  });

  // 7. Live Server & WebSocket Security Verification (if running on localhost:3000)
  const runLive = process.argv.includes('--live');
  if (runLive) {
    const baseUrl = 'http://127.0.0.1:3000';

    await checkAsync('Live HTTP security headers & iframe preview compatibility on GET /', async () => {
      const resp = await fetch(`${baseUrl}/`);
      assert.equal(resp.status, 200);
      assert.equal(resp.headers.get('x-content-type-options'), 'nosniff');
      const xfo = resp.headers.get('x-frame-options');
      assert.equal(xfo, null, 'X-Frame-Options must remain unset for AI Studio iframe preview');
    });

    await checkAsync('Live /api/notifications/broadcast & /api/hazards/ingest enforce 401 without Bearer token', async () => {
      const bResp = await fetch(`${baseUrl}/api/notifications/broadcast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'sos_alert', priority: 'critical', payload: { title: 'forged' } }),
      });
      assert.equal(bResp.status, 401);

      const hResp = await fetch(`${baseUrl}/api/hazards/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'forged road closure' }),
      });
      assert.equal(hResp.status, 401);
    });

    await checkAsync('Live /api/translate rejects empty payload with 400 and clean CORS', async () => {
      const tResp = await fetch(`${baseUrl}/api/translate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://untrusted.attacker.test',
        },
        body: JSON.stringify({ text: '' }),
      });
      assert.equal(tResp.status, 400);
      assert.equal(tResp.headers.get('access-control-allow-origin'), '*');
      assert.equal(tResp.headers.get('access-control-allow-credentials'), null);
    });

    await checkAsync('Live /api/firebase/config-status returns sanitized project info', async () => {
      const cResp = await fetch(`${baseUrl}/api/firebase/config-status`);
      assert.equal(cResp.status, 200);
      const data = (await cResp.json()) as Record<string, unknown>;
      assert.equal(data.projectId, 'camgo-spark-prod');
      assert.equal('firestoreDatabaseId' in data, false);
    });

    await checkAsync('Live WebSocket blocks forged sos_alert event & relays allowed chat_typing', async () => {
      const wsA = new WebSocket('ws://127.0.0.1:3000');
      const wsB = new WebSocket('ws://127.0.0.1:3000');

      const receivedByB: any[] = [];
      await Promise.all([
        new Promise<void>((res, rej) => {
          wsA.once('open', () => res());
          wsA.once('error', rej);
        }),
        new Promise<void>((res, rej) => {
          wsB.once('open', () => res());
          wsB.once('error', rej);
        }),
      ]);

      wsB.on('message', (buf) => {
        try {
          const parsed = JSON.parse(buf.toString('utf-8'));
          if (parsed.event !== 'connection_established') {
            receivedByB.push(parsed);
          }
        } catch {
          // ignore
        }
      });

      // Attempt forged critical alert & allowed chat typing
      wsA.send(JSON.stringify({ event: 'sos_alert', priority: 'critical', payload: { title: 'Spoofed SOS' } }));
      wsA.send(JSON.stringify({ event: 'chat_typing', priority: 'critical', payload: { channelId: 'general' } }));

      await new Promise((r) => setTimeout(r, 350));

      wsA.close();
      wsB.close();

      assert.equal(
        receivedByB.some((m) => m.event === 'sos_alert'),
        false,
        'WebSocket server must block client-injected sos_alert events'
      );
      const typingMsg = receivedByB.find((m) => m.event === 'chat_typing');
      assert.ok(typingMsg, 'Allowed chat_typing event should relay');
      assert.equal(typingMsg.priority, 'normal', 'Client cannot escalate WS priority to critical');
    });
  }

  console.log(`\nALL ${passed} SECURITY VERIFICATION CHECKS PASSED.`);
}

main().catch((err) => {
  console.error('SECURITY VERIFICATION FAILED:', err);
  process.exit(1);
});
