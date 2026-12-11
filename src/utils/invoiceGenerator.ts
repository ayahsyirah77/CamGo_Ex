import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { AccommodationBooking } from '../types';

export interface InvoiceDispatchDeliveryStatus {
  whatsappApiConfigured: boolean;
  hostDispatched: boolean;
  guestDispatched: boolean;
  emailDispatched: boolean;
}

export interface GeneratedInvoiceResult {
  invoiceNumber: string;
  invoiceToken: string;
  invoiceUrl: string;
  pdfDownloadUrl: string;
  timestampMyt: string;
  pdfBase64?: string;
  delivery: InvoiceDispatchDeliveryStatus;
}

function resolveClientOrigin(): string {
  if (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)) {
    return window.location.origin;
  }
  return 'https://camgo.my';
}

function toAbsoluteUrl(rawOrPath: string, origin: string): string {
  if (/^https?:\/\//i.test(rawOrPath)) return rawOrPath;
  if (rawOrPath.startsWith('/')) return `${origin}${rawOrPath}`;
  return `${origin}/${rawOrPath}`;
}

export function formatMalaysiaTimestamp(isoOrDate?: string): string {
  const dt = isoOrDate ? new Date(isoOrDate) : new Date();
  const valid = Number.isNaN(dt.getTime()) ? new Date() : dt;
  const formatted = new Intl.DateTimeFormat('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(valid);
  return `${formatted} (MYT / UTC+8)`;
}

function createClientFallbackToken(bookingCode: string): string {
  const arr = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i += 1) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `cg-${bookingCode.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase()}-${hex}`;
}

export async function generateAndDispatchBookingInvoice(params: {
  booking: AccommodationBooking;
  checkInWindow?: string;
  checkOutWindow?: string;
}): Promise<GeneratedInvoiceResult> {
  const { booking, checkInWindow = '15:00', checkOutWindow = '12:00' } = params;
  const origin = resolveClientOrigin();
  const fallbackNumber = `INV-${booking.bookingCode}`;
  const fallbackToken = createClientFallbackToken(booking.bookingCode);
  const fallbackUrl = `${origin}/invoice/${encodeURIComponent(
    booking.bookingCode
  )}?token=${encodeURIComponent(fallbackToken)}`;
  const fallbackPdfUrl = `${origin}/api/invoice/${encodeURIComponent(
    booking.bookingCode
  )}.pdf?token=${encodeURIComponent(fallbackToken)}`;

  try {
    const resp = await fetch('/api/generate-invoice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookingCode: booking.bookingCode,
        createdAt: booking.createdAt,
        paymentGateway: booking.paymentGateway,
        paymentReference: booking.paymentReference || '',
        customerName: booking.customerName,
        customerPhone: booking.customerPhone,
        customerEmail: booking.customerEmail || '',
        vehiclePlateNumber: booking.vehiclePlateNumber || '',
        numberOfGuests: booking.numberOfGuests || 1,
        maskedTitle: booking.maskedTitle,
        unitCode: booking.maskedTitle,
        homestayName: booking.homestayName,
        township: booking.township || 'Cameron Highlands',
        checkInDate: booking.checkInDate,
        checkOutDate: booking.checkOutDate,
        checkInWindow,
        checkOutWindow,
        nights: booking.nights,
        roomTypeName: booking.roomTypeName || '',
        totalRoomPrice: booking.totalRoomPrice,
        depositAmount: booking.depositAmount,
        balanceToCollect: booking.balanceToCollect,
        ownerName: booking.ownerName,
        ownerPhone: booking.ownerPhone,
        qrVoucherCode: booking.qrVoucherCode,
      }),
    });

    if (resp.ok) {
      const data = await resp.json();
      if (data?.success && data?.invoiceToken) {
        const directPdfPath = `/api/invoice/${encodeURIComponent(
          booking.bookingCode
        )}.pdf?token=${encodeURIComponent(data.invoiceToken)}`;
        const resolvedPdfUrl = toAbsoluteUrl(data.pdfDownloadUrl || directPdfPath, origin);
        const resolvedPortalUrl = toAbsoluteUrl(
          data.invoiceUrl ||
            `/invoice/${encodeURIComponent(booking.bookingCode)}?token=${encodeURIComponent(
              data.invoiceToken
            )}`,
          origin
        );
        return {
          invoiceNumber: data.invoiceNumber || fallbackNumber,
          invoiceToken: data.invoiceToken,
          invoiceUrl: resolvedPortalUrl,
          pdfDownloadUrl: resolvedPdfUrl,
          timestampMyt: data.timestampMyt || formatMalaysiaTimestamp(booking.createdAt),
          pdfBase64: typeof data.pdfBase64 === 'string' ? data.pdfBase64 : undefined,
          delivery: {
            whatsappApiConfigured: Boolean(data.delivery?.whatsappApiConfigured),
            hostDispatched: Boolean(data.delivery?.hostDispatched),
            guestDispatched: Boolean(data.delivery?.guestDispatched),
            emailDispatched: Boolean(data.delivery?.emailDispatched),
          },
        };
      }
    }
  } catch (err) {
    console.warn('Invoice API unavailable, using client PDF invoice fallback:', err);
  }

  return {
    invoiceNumber: fallbackNumber,
    invoiceToken: fallbackToken,
    invoiceUrl: fallbackUrl,
    pdfDownloadUrl: fallbackPdfUrl,
    timestampMyt: formatMalaysiaTimestamp(booking.createdAt),
    delivery: {
      whatsappApiConfigured: false,
      hostDispatched: false,
      guestDispatched: false,
      emailDispatched: false,
    },
  };
}

export async function downloadOfficialInvoicePdf(params: {
  booking: AccommodationBooking;
  checkInWindow?: string;
  checkOutWindow?: string;
  pdfBase64?: string;
}): Promise<void> {
  const { booking, checkInWindow = '15:00', checkOutWindow = '12:00', pdfBase64 } = params;
  const invoiceNo = booking.invoiceNumber || `INV-${booking.bookingCode}`;
  const filename = `${invoiceNo}.pdf`;

  if (pdfBase64) {
    try {
      const bytes = atob(pdfBase64);
      const arr = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i += 1) {
        arr[i] = bytes.charCodeAt(i);
      }
      const blob = new Blob([arr], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return;
    } catch {
      // Fallback cleanly to jsPDF generation below
    }
  }

  // Client jsPDF generator (with official CamGo brand mark & complete breakdown)
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const printableW = pageWidth - 88;
  const invoiceUrl =
    booking.invoiceUrl ||
    `${resolveClientOrigin()}/api/invoice/${encodeURIComponent(booking.bookingCode)}.pdf`;

  // Header Bar
  doc.setFillColor(6, 78, 59);
  doc.roundedRect(44, 38, printableW, 82, 10, 10, 'F');

  // CamGo Brand Logo Mark
  doc.setFillColor(16, 185, 129);
  doc.roundedRect(58, 52, 42, 42, 8, 8, 'F');
  doc.setFillColor(6, 78, 59);
  doc.triangle(68, 84, 79, 60, 90, 84, 'F');
  doc.setFillColor(255, 255, 255);
  doc.circle(79, 78, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.text('CamGo', 112, 72);
  doc.setFontSize(10.5);
  doc.setTextColor(167, 243, 208);
  doc.text('camgo.my', 186, 72);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(209, 250, 229);
  doc.text('Cameron Highlands Verified Stays · Official Deposit Invoice', 112, 90);

  // Invoice Pill
  doc.setFillColor(2, 44, 34);
  doc.roundedRect(printableW - 134, 49, 166, 58, 7, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(52, 211, 153);
  doc.text('OFFICIAL DEPOSIT INVOICE', printableW + 22, 63, { align: 'right' });
  doc.setFontSize(11.5);
  doc.setTextColor(255, 255, 255);
  doc.text(invoiceNo, printableW + 22, 79, { align: 'right' });
  doc.setFontSize(8);
  doc.setTextColor(110, 231, 183);
  doc.text('PAID - RM 30.00 DEPOSIT', printableW + 22, 95, { align: 'right' });

  // Meta Strip
  let y = 136;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(44, y, printableW, 54, 8, 8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('TRANSACTION TIMESTAMP', 58, y + 16);
  doc.text('PAYMENT METHOD', 260, y + 16);
  doc.text('BOOKING REF', 402, y + 16);

  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(formatMalaysiaTimestamp(booking.createdAt), 58, y + 33);
  doc.text(
    `${(booking.paymentGateway || 'billplz').toUpperCase().replace(/_/g, ' ')}${
      booking.paymentReference ? ` (${booking.paymentReference})` : ''
    }`,
    260,
    y + 33
  );
  doc.setTextColor(4, 120, 87);
  doc.text(booking.bookingCode, 402, y + 33);

  // Two Columns: Guest Details + Stay & Host Details
  y += 68;
  const gap = 14;
  const colW = (printableW - gap) / 2;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(44, y, colW, 140, 8, 8, 'FD');
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(44, y, colW, 25, 8, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(52, 211, 153);
  doc.text('GUEST DETAILS', 56, y + 16);

  const drawKv = (x: number, fy: number, lbl: string, val: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(lbl.toUpperCase(), x, fy);
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(val || '-', x, fy + 11, { maxWidth: colW - 24 });
  };

  drawKv(56, y + 40, 'Full Name', booking.customerName);
  drawKv(56, y + 70, 'WhatsApp Number', booking.customerPhone);
  drawKv(56, y + 100, 'Vehicle Plate Number', (booking.vehiclePlateNumber || 'N/A').toUpperCase());
  drawKv(
    56 + colW / 2,
    y + 100,
    'Number of Guests',
    `${booking.numberOfGuests || 1} Guest${(booking.numberOfGuests || 1) > 1 ? 's' : ''}`
  );

  // Right Column
  const rx = 44 + colW + gap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(rx, y, colW, 140, 8, 8, 'FD');
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(rx, y, colW, 25, 8, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(52, 211, 153);
  doc.text('STAY & HOST DETAILS (UNLOCKED)', rx + 12, y + 16);

  drawKv(rx + 12, y + 40, 'Unit Code & Township', `${booking.maskedTitle} · ${booking.township || 'Cameron Highlands'}`);
  drawKv(
    rx + 12,
    y + 70,
    'Check-In & Check-Out',
    `${booking.checkInDate} (${checkInWindow}) -> ${booking.checkOutDate} (${checkOutWindow})`
  );
  drawKv(rx + 12, y + 104, 'Unlocked Host Contact', `${booking.ownerName} · ${booking.ownerPhone}`);

  // Financial Breakdown
  y += 156;
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.roundedRect(44, y, printableW, 132, 8, 8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(6, 95, 70);
  doc.text('DEPOSIT & PAYMENT SUMMARY', 58, y + 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Total Stay Rate (${booking.nights} night${booking.nights > 1 ? 's' : ''} · ${booking.homestayName})`,
    58,
    y + 48
  );
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`RM ${Number(booking.totalRoomPrice || 0).toFixed(2)}`, printableW + 30, y + 48, { align: 'right' });

  doc.setTextColor(51, 65, 85);
  doc.text('RM30.00 Deposit Deducted (PAID - RM 30.00 DEPOSIT)', 58, y + 72);
  doc.setTextColor(5, 150, 105);
  doc.text(`- RM ${Number(booking.depositAmount || 30).toFixed(2)}`, printableW + 30, y + 72, { align: 'right' });

  doc.setDrawColor(110, 231, 183);
  doc.line(58, y + 88, printableW + 30, y + 88);

  doc.setFontSize(11);
  doc.setTextColor(146, 64, 14);
  doc.text('BALANCE PAYABLE TO HOST AT CHECK-IN', 58, y + 112);
  doc.setFontSize(14);
  doc.setTextColor(180, 83, 9);
  doc.text(`RM ${Number(booking.balanceToCollect || 0).toFixed(2)}`, printableW + 30, y + 112, { align: 'right' });

  // QR Verification Box
  y += 148;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(44, y, printableW, 92, 8, 8, 'FD');

  try {
    const qrDataUrl = await QRCode.toDataURL(invoiceUrl, {
      width: 160,
      margin: 1,
      color: { dark: '#064e3b', light: '#ffffff' },
    });
    doc.addImage(qrDataUrl, 'PNG', 56, y + 12, 68, 68);
  } catch {
    // skip QR embed if canvas unavailable
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Check-In Verification & Lock-In Voucher', 136, y + 24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Present this invoice (${invoiceNo}) and vehicle plate ${(booking.vehiclePlateNumber || 'N/A').toUpperCase()} upon check-in.`,
    136,
    y + 42,
    { maxWidth: printableW - 108 }
  );
  doc.text(`Voucher Code: ${booking.qrVoucherCode}`, 136, y + 60);
  doc.setFontSize(7.5);
  doc.text(invoiceUrl, 136, y + 74, { maxWidth: printableW - 108 });

  doc.save(filename);
}
