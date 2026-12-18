import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  getClientIp,
  safePublicError,
} from './_security.js';
import {
  renderInvoicePdfBuffer,
  resolveSafeRequestOrigin,
  verifyInvoiceToken,
} from './_generate-invoice.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyApiSecurityHeaders(req, res, 'GET,OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const rl = checkRateLimit(`invoice-fetch:${getClientIp(req)}`, 40, 60_000);
  if (!rl.allowed) {
    return res.status(429).json({ success: false, error: 'Too many invoice requests.' });
  }

  const token = typeof req.query?.token === 'string' ? req.query.token.trim() : '';
  const rawQueryRef =
    typeof req.query?.bookingRef === 'string'
      ? req.query.bookingRef.trim()
      : typeof req.query?.ref === 'string'
      ? req.query.ref.trim()
      : undefined;
  const queryRef = rawQueryRef ? rawQueryRef.replace(/\.pdf$/i, '') : undefined;

  const verified = verifyInvoiceToken(token, queryRef);
  if (!verified) {
    return res.status(403).json({ success: false, error: 'Invalid or expired invoice verification token.' });
  }

  if (req.query?.format === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json({ success: true, invoice: verified });
  }

  try {
    const origin = resolveSafeRequestOrigin(req);
    const pdfDirectUrl = `${origin}/api/invoice/${encodeURIComponent(verified.bookingCode)}.pdf?token=${encodeURIComponent(token)}`;
    const pdfBuffer = await renderInvoicePdfBuffer(verified, pdfDirectUrl);
    const isAttachment = req.query?.download === '1' || req.query?.download === 'true';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${isAttachment ? 'attachment' : 'inline'}; filename="${verified.invoiceNumber}.pdf"`
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return res.status(200).send(pdfBuffer);
  } catch (err) {
    console.error('[INVOICE PDF ROUTE ERROR]', err);
    return res.status(500).json({ success: false, error: safePublicError('Failed to render invoice PDF') });
  }
}
