import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  getClientIp,
  isTrustedOrigin,
  sanitizePlainTextField,
  safePublicError,
} from './_security.js';

export interface InvoicePayloadData {
  bookingCode: string;
  invoiceNumber: string;
  timestampMyt: string;
  createdAtIso: string;
  paymentGateway: string;
  paymentReference: string;
  paymentStatus: string;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
  vehiclePlateNumber: string;
  numberOfGuests: number;
  unitCode: string;
  homestayName: string;
  township: string;
  checkInDate: string;
  checkOutDate: string;
  checkInWindow: string;
  checkOutWindow: string;
  nights: number;
  roomTypeName: string;
  totalRoomPrice: number;
  depositAmount: number;
  balanceToCollect: number;
  ownerName: string;
  ownerPhone: string;
  qrVoucherCode: string;
}

const EPHEMERAL_INVOICE_SECRET = crypto.randomBytes(32);

function getInvoiceSigningKey(): Buffer {
  const explicitSecret = (process.env.INVOICE_SIGNING_SECRET || '').trim();
  if (explicitSecret.length >= 16) {
    return crypto.createHash('sha256').update(explicitSecret, 'utf8').digest();
  }
  const sharedServerSecret =
    (process.env.VAPID_PRIVATE_KEY || '').trim() ||
    (process.env.GEMINI_API_KEY || '').trim() ||
    (process.env.GROQ_API_KEY || '').trim() ||
    (process.env.TWILIO_AUTH_TOKEN || '').trim() ||
    (process.env.RESEND_API_KEY || '').trim();
  if (sharedServerSecret.length >= 16) {
    return crypto
      .createHmac('sha256', sharedServerSecret)
      .update('camgo-invoice-signing-v1', 'utf8')
      .digest();
  }
  return EPHEMERAL_INVOICE_SECRET;
}

export function resolveSafeRequestOrigin(req: VercelRequest): string {
  const protoHeader = Array.isArray(req.headers['x-forwarded-proto'])
    ? req.headers['x-forwarded-proto'][0]
    : req.headers['x-forwarded-proto'];
  const proto = protoHeader === 'http' ? 'http' : 'https';
  const hostHeader = Array.isArray(req.headers.host) ? req.headers.host[0] : req.headers.host;
  if (typeof hostHeader === 'string') {
    const cleanHost = hostHeader.trim();
    if (/^[a-z0-9.-]+(:\d{1,5})?$/i.test(cleanHost)) {
      const candidate = `${proto}://${cleanHost}`;
      if (isTrustedOrigin(candidate)) {
        return candidate;
      }
    }
  }
  return 'https://camgo.my';
}

function formatMytTimestamp(isoOrDate?: string): string {
  const dt = isoOrDate ? new Date(isoOrDate) : new Date();
  const validDt = Number.isNaN(dt.getTime()) ? new Date() : dt;
  const formatted = new Intl.DateTimeFormat('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(validDt);
  return `${formatted} (MYT / UTC+8)`;
}

function formatMalaysiaDigits(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `60${digits.slice(1)}`;
  if (digits.startsWith('1') && digits.length >= 9 && digits.length <= 10) return `60${digits}`;
  return digits;
}

function isSafeHttpsEndpoint(rawUrl?: string | null): URL | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function signInvoiceToken(payload: InvoicePayloadData): string {
  const compact = {
    b: payload.bookingCode,
    i: payload.invoiceNumber,
    t: payload.timestampMyt,
    c: payload.createdAtIso,
    g: payload.paymentGateway,
    r: payload.paymentReference,
    s: payload.paymentStatus,
    gn: payload.guestName,
    gp: payload.guestPhone,
    ge: payload.guestEmail,
    vp: payload.vehiclePlateNumber,
    ng: payload.numberOfGuests,
    uc: payload.unitCode,
    hn: payload.homestayName,
    tw: payload.township,
    ci: payload.checkInDate,
    co: payload.checkOutDate,
    cw: payload.checkInWindow,
    ow: payload.checkOutWindow,
    nt: payload.nights,
    rm: payload.roomTypeName,
    tp: payload.totalRoomPrice,
    dp: payload.depositAmount,
    bl: payload.balanceToCollect,
    on: payload.ownerName,
    op: payload.ownerPhone,
    qr: payload.qrVoucherCode,
  };
  const encoded = Buffer.from(JSON.stringify(compact), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getInvoiceSigningKey())
    .update(encoded, 'utf8')
    .digest('base64url');
  return `v1.${encoded}.${sig}`;
}

export function verifyInvoiceToken(token: string, expectedRef?: string): InvoicePayloadData | null {
  if (typeof token !== 'string' || !token.startsWith('v1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig || encoded.length > 16000) return null;

  const expectedSig = crypto
    .createHmac('sha256', getInvoiceSigningKey())
    .update(encoded, 'utf8')
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Record<string, any>;
    const bookingCode = sanitizePlainTextField(parsed.b, 60);
    if (!bookingCode) return null;
    const normalizedExpectedRef = expectedRef
      ? expectedRef.trim().replace(/\.pdf$/i, '').toUpperCase()
      : '';
    if (normalizedExpectedRef && normalizedExpectedRef !== bookingCode.toUpperCase()) {
      return null;
    }
    return {
      bookingCode,
      invoiceNumber: sanitizePlainTextField(parsed.i, 80) || `INV-${bookingCode}`,
      timestampMyt: sanitizePlainTextField(parsed.t, 80) || formatMytTimestamp(),
      createdAtIso: sanitizePlainTextField(parsed.c, 60) || new Date().toISOString(),
      paymentGateway: sanitizePlainTextField(parsed.g, 40) || 'BILLPLZ',
      paymentReference: sanitizePlainTextField(parsed.r, 100),
      paymentStatus: sanitizePlainTextField(parsed.s, 60) || 'PAID - RM 30.00 DEPOSIT',
      guestName: sanitizePlainTextField(parsed.gn, 100) || 'Guest',
      guestPhone: sanitizePlainTextField(parsed.gp, 40) || '-',
      guestEmail: sanitizePlainTextField(parsed.ge, 120),
      vehiclePlateNumber: sanitizePlainTextField(parsed.vp, 32).toUpperCase(),
      numberOfGuests: Math.max(1, Number(parsed.ng) || 1),
      unitCode: sanitizePlainTextField(parsed.uc, 60) || 'CH-1',
      homestayName: sanitizePlainTextField(parsed.hn, 140) || 'Verified Highland Homestay',
      township: sanitizePlainTextField(parsed.tw, 60) || 'Cameron Highlands',
      checkInDate: sanitizePlainTextField(parsed.ci, 30) || '-',
      checkOutDate: sanitizePlainTextField(parsed.co, 30) || '-',
      checkInWindow: sanitizePlainTextField(parsed.cw, 30) || '15:00',
      checkOutWindow: sanitizePlainTextField(parsed.ow, 30) || '12:00',
      nights: Math.max(1, Number(parsed.nt) || 1),
      roomTypeName: sanitizePlainTextField(parsed.rm, 140),
      totalRoomPrice: Math.max(0, Number(parsed.tp) || 0),
      depositAmount: Number.isFinite(Number(parsed.dp)) ? Number(parsed.dp) : 30,
      balanceToCollect: Math.max(0, Number(parsed.bl) || 0),
      ownerName: sanitizePlainTextField(parsed.on, 100) || 'Verified Host',
      ownerPhone: sanitizePlainTextField(parsed.op, 40) || '-',
      qrVoucherCode: sanitizePlainTextField(parsed.qr, 60) || bookingCode,
    };
  } catch {
    return null;
  }
}

export async function renderInvoicePdfBuffer(
  invoice: InvoicePayloadData,
  invoicePortalUrl: string
): Promise<Buffer> {
  let qrPngBuffer: Buffer | null = null;
  try {
    qrPngBuffer = await QRCode.toBuffer(invoicePortalUrl, {
      width: 180,
      margin: 1,
      color: { dark: '#064e3b', light: '#ffffff' },
    });
  } catch {
    qrPngBuffer = null;
  }

  return await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 44, bottom: 44, left: 48, right: 48 },
      info: {
        Title: `${invoice.invoiceNumber} — CamGo Deposit Invoice`,
        Author: 'CamGo (camgo.my)',
        Subject: `RM30.00 Deposit Invoice for Booking ${invoice.bookingCode}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    const pageWidth = doc.page.width - 96; // 499pt printable width

    // Header Banner
    doc.roundedRect(48, 42, pageWidth, 86, 12).fill('#064e3b');

    // Official CamGo Logo Mark (Vector Pine Peak + Emblem)
    doc.roundedRect(62, 56, 44, 44, 10).fill('#10b981');
    doc
      .save()
      .moveTo(72, 88)
      .lineTo(84, 65)
      .lineTo(96, 88)
      .closePath()
      .fill('#064e3b')
      .restore();
    doc.circle(84, 83, 3.5).fill('#ffffff');

    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(20)
      .text('CamGo', 118, 57, { continued: true })
      .fillColor('#a7f3d0')
      .fontSize(11)
      .text('  camgo.my', { baseline: 'alphabetic' });

    doc
      .fillColor('#d1fae5')
      .font('Helvetica')
      .fontSize(9.5)
      .text('Cameron Highlands Verified Stays · Official Deposit Invoice', 118, 84);

    // Right Header Invoice Pill
    doc.roundedRect(365, 55, 168, 58, 8).fill('#022c22');
    doc
      .fillColor('#34d399')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('OFFICIAL DEPOSIT INVOICE', 375, 63, { width: 148, align: 'right' });
    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text(invoice.invoiceNumber, 375, 76, { width: 148, align: 'right' });
    doc
      .fillColor('#6ee7b7')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(invoice.paymentStatus, 375, 95, { width: 148, align: 'right' });

    // Meta Strip
    let y = 144;
    doc.roundedRect(48, y, pageWidth, 56, 8).fillAndStroke('#f8fafc', '#cbd5e1');
    doc.fillColor('#475569').font('Helvetica-Bold').fontSize(8);
    doc.text('TRANSACTION TIMESTAMP', 62, y + 10);
    doc.text('PAYMENT METHOD', 260, y + 10);
    doc.text('BOOKING REFERENCE', 402, y + 10);

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5);
    doc.text(invoice.timestampMyt, 62, y + 24, { width: 185 });
    doc.text(
      `${invoice.paymentGateway.toUpperCase().replace(/_/g, ' ')}${
        invoice.paymentReference ? `\nRef: ${invoice.paymentReference}` : ''
      }`,
      260,
      y + 24,
      { width: 132 }
    );
    doc.fillColor('#047857').text(invoice.bookingCode, 402, y + 24, { width: 130 });

    // Two-Column Box: Guest Details + Stay & Host Details
    y += 72;
    const colGap = 14;
    const colW = (pageWidth - colGap) / 2;

    // Left: Guest Details
    doc.roundedRect(48, y, colW, 138, 10).fillAndStroke('#ffffff', '#cbd5e1');
    doc.roundedRect(48, y, colW, 26, 10).fill('#0f172a');
    doc
      .fillColor('#34d399')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('GUEST DETAILS', 60, y + 8);

    const drawField = (x: number, fy: number, label: string, val: string, w: number) => {
      doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(7.5).text(label.toUpperCase(), x, fy, { width: w });
      doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text(val || '-', x, fy + 9, { width: w });
    };

    drawField(60, y + 36, 'Full Name', invoice.guestName, colW - 24);
    drawField(60, y + 64, 'WhatsApp Number', invoice.guestPhone, colW - 24);
    drawField(60, y + 92, 'Vehicle Plate Number', invoice.vehiclePlateNumber || 'N/A', (colW - 28) / 2);
    drawField(
      60 + (colW - 28) / 2 + 8,
      y + 92,
      'Number of Guests',
      `${invoice.numberOfGuests} Guest${invoice.numberOfGuests > 1 ? 's' : ''}`,
      (colW - 28) / 2
    );

    // Right: Stay & Host Details (Unlocked upon Deposit)
    const rightX = 48 + colW + colGap;
    doc.roundedRect(rightX, y, colW, 138, 10).fillAndStroke('#ffffff', '#cbd5e1');
    doc.roundedRect(rightX, y, colW, 26, 10).fill('#0f172a');
    doc
      .fillColor('#34d399')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('STAY & HOST DETAILS (UNLOCKED)', rightX + 12, y + 8);

    drawField(rightX + 12, y + 36, 'Unit Code & Township', `${invoice.unitCode} · ${invoice.township}`, colW - 24);
    drawField(
      rightX + 12,
      y + 64,
      'Check-In / Check-Out',
      `${invoice.checkInDate} (${invoice.checkInWindow || '15:00'}) -> ${invoice.checkOutDate} (${invoice.checkOutWindow || '12:00'})`,
      colW - 24
    );
    drawField(
      rightX + 12,
      y + 96,
      'Verified Host Contact',
      `${invoice.ownerName} · ${invoice.ownerPhone}`,
      colW - 24
    );

    // Financial Breakdown Table
    y += 156;
    doc.roundedRect(48, y, pageWidth, 146, 10).fillAndStroke('#ecfdf5', '#10b981');
    doc.fillColor('#065f46').font('Helvetica-Bold').fontSize(9.5).text('DEPOSIT & PAYMENT SUMMARY', 62, y + 14);

    doc.moveTo(62, y + 32).lineTo(48 + pageWidth - 14, y + 32).strokeColor('#a7f3d0').stroke();

    const drawMoneyRow = (ry: number, label: string, amountText: string, highlightColor = '#0f172a', bold = false) => {
      doc
        .fillColor('#334155')
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(10)
        .text(label, 62, ry, { width: 320 });
      doc
        .fillColor(highlightColor)
        .font('Helvetica-Bold')
        .fontSize(bold ? 12 : 10.5)
        .text(amountText, 385, ry, { width: 146, align: 'right' });
    };

    drawMoneyRow(
      y + 44,
      `Total Stay Rate (${invoice.nights} night${invoice.nights > 1 ? 's' : ''} · ${invoice.homestayName})`,
      `RM ${invoice.totalRoomPrice.toFixed(2)}`
    );
    drawMoneyRow(
      y + 70,
      'CamGo Deposit Deducted (PAID - RM 30.00 DEPOSIT)',
      `- RM ${invoice.depositAmount.toFixed(2)}`,
      '#059669',
      true
    );

    doc.moveTo(62, y + 96).lineTo(48 + pageWidth - 14, y + 96).strokeColor('#6ee7b7').stroke();

    doc
      .fillColor('#92400e')
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('BALANCE PAYABLE TO HOST AT CHECK-IN', 62, y + 110, { width: 315 });
    doc
      .fillColor('#b45309')
      .font('Helvetica-Bold')
      .fontSize(15)
      .text(`RM ${invoice.balanceToCollect.toFixed(2)}`, 380, y + 107, { width: 151, align: 'right' });

    // QR Verification & Footer Notice
    y += 166;
    doc.roundedRect(48, y, pageWidth, 96, 10).fillAndStroke('#f8fafc', '#e2e8f0');
    if (qrPngBuffer) {
      doc.image(qrPngBuffer, 62, y + 12, { width: 72, height: 72 });
    }
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(10)
      .text('Check-In Verification & Deposit Guarantee', 148, y + 16);
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(8.8)
      .text(
        `Present this official CamGo invoice (${invoice.invoiceNumber}) and your vehicle plate (${invoice.vehiclePlateNumber || 'registered on arrival'}) at check-in.\n` +
          `Voucher Code: ${invoice.qrVoucherCode} · Nights: ${invoice.nights}\n` +
          `Verify online: ${invoicePortalUrl}`,
        148,
        y + 33,
        { width: pageWidth - 116 }
      );

    doc
      .fillColor('#64748b')
      .font('Helvetica')
      .fontSize(8)
      .text(
        'Generated automatically by CamGo (camgo.my) · Cameron Highlands Travel, Safety & Verified Homestay Directory',
        48,
        doc.page.height - 56,
        { width: pageWidth, align: 'center' }
      );

    doc.end();
  });
}

async function dispatchWhatsAppCloudMessage(
  apiUrl: URL,
  apiToken: string,
  recipientDigits: string,
  messageText: string,
  pdfUrl: string,
  invoiceFilename: string
): Promise<boolean> {
  if (!recipientDigits) return false;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const resp = await fetch(apiUrl.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: recipientDigits,
        type: 'document',
        document: {
          link: pdfUrl,
          filename: invoiceFilename,
          caption: messageText,
        },
        text: { body: messageText },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return resp.ok;
  } catch {
    return false;
  }
}

async function dispatchResendInvoiceEmail(
  recipientEmail: string,
  invoice: InvoicePayloadData,
  pdfBuffer: Buffer,
  invoicePortalUrl: string
): Promise<boolean> {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (!resendKey || !recipientEmail || !recipientEmail.includes('@')) return false;
  const fromEmail = (process.env.INVOICE_FROM_EMAIL || 'CamGo Bookings <bookings@camgo.my>').trim();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [recipientEmail],
        subject: `CamGo Official Deposit Invoice ${invoice.invoiceNumber} (${invoice.unitCode})`,
        text: [
          `Thank you for booking with CamGo (camgo.my)!`,
          ``,
          `Invoice Number: ${invoice.invoiceNumber}`,
          `Status: ${invoice.paymentStatus}`,
          `Timestamp: ${invoice.timestampMyt}`,
          `Property: ${invoice.homestayName} (${invoice.unitCode} · ${invoice.township})`,
          `Guest: ${invoice.guestName} · Vehicle: ${invoice.vehiclePlateNumber} · Guests: ${invoice.numberOfGuests}`,
          `Dates: ${invoice.checkInDate} (${invoice.checkInWindow}) -> ${invoice.checkOutDate} (${invoice.checkOutWindow})`,
          `Total Stay Rate: RM ${invoice.totalRoomPrice.toFixed(2)}`,
          `Deposit Deducted: RM ${invoice.depositAmount.toFixed(2)}`,
          `Balance Payable to Host at Check-In: RM ${invoice.balanceToCollect.toFixed(2)}`,
          `Host Contact (Unlocked): ${invoice.ownerName} (${invoice.ownerPhone})`,
          `View/Download Invoice: ${invoicePortalUrl}`,
        ].join('\n'),
        attachments: [
          {
            filename: `${invoice.invoiceNumber}.pdf`,
            content: pdfBuffer.toString('base64'),
          },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return resp.ok;
  } catch {
    return false;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyApiSecurityHeaders(req, res, 'GET,POST,OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // GET: Token-verified PDF stream (`GET /api/generate-invoice?ref=...&token=...`)
  if (req.method === 'GET') {
    const rl = checkRateLimit(`invoice-download:${getClientIp(req)}`, 40, 60_000);
    if (!rl.allowed) {
      return res.status(429).json({ success: false, error: 'Too many invoice requests.' });
    }
    const token = typeof req.query?.token === 'string' ? req.query.token.trim() : '';
    const ref =
      typeof req.query?.ref === 'string'
        ? req.query.ref.trim().replace(/\.pdf$/i, '')
        : undefined;
    const verified = verifyInvoiceToken(token, ref);
    if (!verified) {
      return res.status(403).json({ success: false, error: 'Invalid or expired invoice verification token.' });
    }
    try {
      const origin = resolveSafeRequestOrigin(req);
      const portalUrl = `${origin}/api/invoice/${encodeURIComponent(verified.bookingCode)}.pdf?token=${encodeURIComponent(token)}`;
      const pdfBuffer = await renderInvoicePdfBuffer(verified, portalUrl);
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
      console.error('[INVOICE STREAM ERROR]', err);
      return res.status(500).json({ success: false, error: safePublicError('Failed to render PDF invoice') });
    }
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const rl = checkRateLimit(`generate-invoice:${getClientIp(req)}`, 20, 60_000);
  if (!rl.allowed) {
    return res.status(429).json({ success: false, error: 'Too many invoice generation requests.' });
  }

  try {
    const rawBody = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const bookingCode = sanitizePlainTextField(rawBody.bookingCode, 60);
    if (!bookingCode) {
      return res.status(400).json({ success: false, error: 'bookingCode is required.' });
    }

    const createdAtIso = sanitizePlainTextField(rawBody.createdAt, 60) || new Date().toISOString();
    const totalRoomPrice = Math.max(0, Number(rawBody.totalRoomPrice) || 0);
    const depositAmount = Number.isFinite(Number(rawBody.depositAmount)) ? Number(rawBody.depositAmount) : 30;
    const balanceToCollect = Number.isFinite(Number(rawBody.balanceToCollect))
      ? Math.max(0, Number(rawBody.balanceToCollect))
      : Math.max(0, totalRoomPrice - depositAmount);

    const invoice: InvoicePayloadData = {
      bookingCode,
      invoiceNumber: `INV-${bookingCode}`,
      timestampMyt: formatMytTimestamp(createdAtIso),
      createdAtIso,
      paymentGateway: sanitizePlainTextField(rawBody.paymentGateway, 40) || 'billplz',
      paymentReference: sanitizePlainTextField(rawBody.paymentReference, 100),
      paymentStatus: 'PAID - RM 30.00 DEPOSIT',
      guestName: sanitizePlainTextField(rawBody.customerName || rawBody.guestName, 100) || 'Guest',
      guestPhone: sanitizePlainTextField(rawBody.customerPhone || rawBody.guestPhone, 40) || '-',
      guestEmail: sanitizePlainTextField(rawBody.customerEmail || rawBody.guestEmail, 120),
      vehiclePlateNumber: sanitizePlainTextField(rawBody.vehiclePlateNumber, 32).toUpperCase() || 'N/A',
      numberOfGuests: Math.max(1, Number(rawBody.numberOfGuests) || 1),
      unitCode: sanitizePlainTextField(rawBody.maskedTitle || rawBody.unitCode, 60) || 'CH-1',
      homestayName: sanitizePlainTextField(rawBody.homestayName, 140) || 'Verified Highland Stay',
      township: sanitizePlainTextField(rawBody.township, 60) || 'Cameron Highlands',
      checkInDate: sanitizePlainTextField(rawBody.checkInDate, 30) || '-',
      checkOutDate: sanitizePlainTextField(rawBody.checkOutDate, 30) || '-',
      checkInWindow: sanitizePlainTextField(rawBody.checkInWindow, 30) || '15:00',
      checkOutWindow: sanitizePlainTextField(rawBody.checkOutWindow, 30) || '12:00',
      nights: Math.max(1, Number(rawBody.nights) || 1),
      roomTypeName: sanitizePlainTextField(rawBody.roomTypeName, 140),
      totalRoomPrice,
      depositAmount,
      balanceToCollect,
      ownerName: sanitizePlainTextField(rawBody.ownerName, 100) || 'Verified Host',
      ownerPhone: sanitizePlainTextField(rawBody.ownerPhone, 40) || '-',
      qrVoucherCode: sanitizePlainTextField(rawBody.qrVoucherCode, 60) || bookingCode,
    };

    const invoiceToken = signInvoiceToken(invoice);
    const reqOrigin = resolveSafeRequestOrigin(req);
    const invoiceUrl = `${reqOrigin}/invoice/${encodeURIComponent(invoice.bookingCode)}?token=${encodeURIComponent(
      invoiceToken
    )}`;
    const pdfDownloadPath = `/api/invoice/${encodeURIComponent(
      invoice.bookingCode
    )}.pdf?token=${encodeURIComponent(invoiceToken)}`;
    const pdfDownloadUrl = `${reqOrigin}${pdfDownloadPath}`;

    const pdfBuffer = await renderInvoicePdfBuffer(invoice, pdfDownloadUrl);

    // Optional Automated WhatsApp Business API Delivery (Host + Guest)
    const waEndpoint = isSafeHttpsEndpoint(process.env.WHATSAPP_API_URL);
    const waToken = (process.env.WHATSAPP_API_TOKEN || '').trim();
    const whatsappApiConfigured = Boolean(waEndpoint && waToken);

    let hostDispatched = false;
    let guestDispatched = false;

    if (waEndpoint && waToken) {
      const hostDigits = formatMalaysiaDigits(invoice.ownerPhone);
      const guestDigits = formatMalaysiaDigits(invoice.guestPhone);

      const hostMessage = [
        `*CamGo Deposit Invoice ${invoice.invoiceNumber} (${invoice.bookingCode})*`,
        `Unit: ${invoice.unitCode} · ${invoice.homestayName} (${invoice.township})`,
        `Guest: ${invoice.guestName} (${invoice.guestPhone})`,
        `Vehicle Plate: ${invoice.vehiclePlateNumber} · Guests: ${invoice.numberOfGuests}`,
        `Dates: ${invoice.checkInDate} (${invoice.checkInWindow}) -> ${invoice.checkOutDate} (${invoice.checkOutWindow})`,
        `Status: ${invoice.paymentStatus}`,
        `Balance Payable at Check-In: RM ${invoice.balanceToCollect.toFixed(2)}`,
        `Invoice PDF: ${pdfDownloadUrl}`,
      ].join('\n');

      const guestMessage = [
        `*CamGo Official Booking & Invoice ${invoice.invoiceNumber}*`,
        `Status: ${invoice.paymentStatus}`,
        `Stay: ${invoice.homestayName} (${invoice.unitCode} · ${invoice.township})`,
        `Dates: ${invoice.checkInDate} (${invoice.checkInWindow}) -> ${invoice.checkOutDate} (${invoice.checkOutWindow})`,
        `Vehicle Plate: ${invoice.vehiclePlateNumber} · Guests: ${invoice.numberOfGuests}`,
        `Balance Payable to Host at Check-In: RM ${invoice.balanceToCollect.toFixed(2)}`,
        `Unlocked Host Contact: ${invoice.ownerName} (${invoice.ownerPhone})`,
        `Download Invoice PDF: ${pdfDownloadUrl}`,
      ].join('\n');

      [hostDispatched, guestDispatched] = await Promise.all([
        dispatchWhatsAppCloudMessage(
          waEndpoint,
          waToken,
          hostDigits,
          hostMessage,
          pdfDownloadUrl,
          `${invoice.invoiceNumber}.pdf`
        ),
        dispatchWhatsAppCloudMessage(
          waEndpoint,
          waToken,
          guestDigits,
          guestMessage,
          pdfDownloadUrl,
          `${invoice.invoiceNumber}.pdf`
        ),
      ]);
    }

    const emailDispatched = invoice.guestEmail
      ? await dispatchResendInvoiceEmail(invoice.guestEmail, invoice, pdfBuffer, pdfDownloadUrl)
      : false;

    return res.status(200).json({
      success: true,
      invoiceNumber: invoice.invoiceNumber,
      invoiceToken,
      invoiceUrl,
      pdfDownloadUrl,
      timestampMyt: invoice.timestampMyt,
      pdfBase64: pdfBuffer.toString('base64'),
      delivery: {
        whatsappApiConfigured,
        hostDispatched,
        guestDispatched,
        emailDispatched,
      },
    });
  } catch (err) {
    console.error('[GENERATE INVOICE ERROR]', err);
    return res.status(500).json({
      success: false,
      error: safePublicError('Failed to generate booking invoice'),
    });
  }
}
