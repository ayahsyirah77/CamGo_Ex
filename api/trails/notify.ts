/**
 * Vercel Serverless Function: /api/trails/notify
 * Handles Quick Trail Check-In, 5-Min Auto-Start, and 15m/30m Inactivity notifications.
 */
import {
  applyApiSecurityHeaders,
  buildServerControlledTrailSms,
  checkRateLimit,
  getClientIp,
  normalizeEmergencyPhone,
  safePublicError,
  sanitizePlainTextField,
} from '../_security.js';

export default async function handler(req: any, res: any) {
  applyApiSecurityHeaders(req, res, 'POST,OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ success: false, error: 'Method not allowed. Use POST.' });
  }

  const rl = checkRateLimit(`trails-notify:${getClientIp(req)}`, 12, 60_000);
  if (!rl.allowed) {
    return res.status(429).json({ success: false, error: 'Too many trail notifications. Please wait before retrying.' });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }
    const {
      sessionId,
      eventType,
      hikerName,
      trailName,
      emergencyContact,
      coordinates,
      stillnessMinutes,
    } = body || {};

    const cleanSessionId = sanitizePlainTextField(sessionId, 128) || null;
    const cleanEventType = sanitizePlainTextField(eventType || 'trail_checkin_started', 48);
    const validatedPhone = normalizeEmergencyPhone(emergencyContact);
    const smsBody = buildServerControlledTrailSms({
      eventType: cleanEventType,
      hikerName,
      trailName,
      coordinates,
      stillnessMinutes,
    });

    let channel = 'Cloud Trail Alert + Live Footprint Tracker';
    let realSmsDelivered = false;

    const twilioSid = process.env.TWILIO_ACCOUNT_SID;
    const twilioAuth = process.env.TWILIO_AUTH_TOKEN;
    const twilioFrom = process.env.TWILIO_PHONE_NUMBER;

    if (twilioSid && twilioAuth && twilioFrom && validatedPhone) {
      try {
        const authHeader =
          'Basic ' + Buffer.from(`${twilioSid}:${twilioAuth}`).toString('base64');
        const twilioResp = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: authHeader,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({
              To: validatedPhone,
              From: twilioFrom,
              Body: smsBody,
            }).toString(),
          }
        );
        if (twilioResp.ok) {
          channel = 'Live Twilio Carrier SMS Gateway';
          realSmsDelivered = true;
        }
      } catch (twilioErr) {
        console.warn('[API TRAIL NOTIFY] Twilio notice:', twilioErr);
      }
    }

    return res.status(200).json({
      success: true,
      channel,
      realSmsDelivered,
      sessionId: cleanSessionId,
      eventType: cleanEventType,
    });
  } catch (err: any) {
    console.error('[API TRAIL NOTIFY ERROR]', err);
    return res.status(500).json({
      success: false,
      error: safePublicError('Trail notify failure'),
    });
  }
}
