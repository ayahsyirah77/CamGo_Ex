import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Calendar,
  Car,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Lock,
  MapPin,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { AccommodationBooking, Township } from '../types';
import { downloadOfficialInvoicePdf } from '../utils/invoiceGenerator';

interface VerifiedInvoiceData {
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

interface VerifiedInvoiceViewProps {
  bookingRef: string;
  token: string;
  onBackToHome: () => void;
}

export const VerifiedInvoiceView: React.FC<VerifiedInvoiceViewProps> = ({
  bookingRef,
  token,
  onBackToHome,
}) => {
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [invoice, setInvoice] = useState<VerifiedInvoiceData | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);

  const serverPdfUrl = useMemo(() => {
    const cleanRef = bookingRef.trim().replace(/\.pdf$/i, '');
    const safeRef = encodeURIComponent(cleanRef);
    const safeToken = encodeURIComponent(token.trim());
    return `/api/invoice/${safeRef}.pdf?token=${safeToken}`;
  }, [bookingRef, token]);

  useEffect(() => {
    let active = true;

    async function loadVerifiedInvoice() {
      if (!bookingRef.trim() || !token.trim()) {
        if (active) {
          setErrorMessage('Missing or invalid invoice verification link parameters.');
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      setErrorMessage('');
      try {
        const resp = await fetch(`${serverPdfUrl}&format=json`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        const data = await resp.json().catch(() => null);
        if (!active) return;

        if (!resp.ok || !data?.success || !data?.invoice) {
          setErrorMessage(
            data?.error || 'This invoice verification link is invalid, altered, or expired.'
          );
          setInvoice(null);
        } else {
          setInvoice(data.invoice as VerifiedInvoiceData);
        }
      } catch {
        if (!active) return;
        setErrorMessage('Unable to verify invoice right now. Please check your connection and retry.');
        setInvoice(null);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadVerifiedInvoice();
    return () => {
      active = false;
    };
  }, [bookingRef, token, serverPdfUrl]);

  useEffect(() => {
    let active = true;
    if (!invoice) {
      setQrDataUrl('');
      return;
    }

    const portalUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${serverPdfUrl}`
        : `https://camgo.my${serverPdfUrl}`;

    QRCode.toDataURL(portalUrl, {
      width: 180,
      margin: 1,
      color: { dark: '#064e3b', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [invoice, serverPdfUrl]);

  const handleDownloadClientPdf = async () => {
    if (!invoice) return;
    setIsDownloadingPdf(true);
    try {
      const normalizedGateway = invoice.paymentGateway.toLowerCase();
      const safeGateway: AccommodationBooking['paymentGateway'] =
        normalizedGateway === 'toyyibpay'
          ? 'toyyibpay'
          : normalizedGateway === 'stripe'
          ? 'stripe'
          : normalizedGateway === 'duitnow_qr' || normalizedGateway === 'duitnow qr'
          ? 'duitnow_qr'
          : 'billplz';

      const bookingPayload: AccommodationBooking = {
        id: invoice.bookingCode,
        bookingCode: invoice.bookingCode,
        homestayId: invoice.unitCode,
        homestayName: invoice.homestayName,
        maskedTitle: invoice.unitCode,
        township: (invoice.township || 'Tanah Rata') as Township,
        checkInDate: invoice.checkInDate,
        checkOutDate: invoice.checkOutDate,
        nights: invoice.nights,
        roomTypeName: invoice.roomTypeName,
        customerName: invoice.guestName,
        customerPhone: invoice.guestPhone,
        customerEmail: invoice.guestEmail || undefined,
        vehiclePlateNumber: invoice.vehiclePlateNumber,
        numberOfGuests: invoice.numberOfGuests,
        totalRoomPrice: invoice.totalRoomPrice,
        depositAmount: invoice.depositAmount,
        balanceToCollect: invoice.balanceToCollect,
        bookingType: 'instant',
        status: 'confirmed',
        depositPaymentStatus: 'paid',
        paymentGateway: safeGateway,
        paymentReference: invoice.paymentReference || undefined,
        ownerName: invoice.ownerName,
        ownerPhone: invoice.ownerPhone,
        isUnlocked: true,
        qrVoucherCode: invoice.qrVoucherCode,
        bundledPerks: [],
        whatsappStatus: 'sent',
        invoiceNumber: invoice.invoiceNumber,
        invoiceToken: token,
        invoiceUrl:
          typeof window !== 'undefined'
            ? `${window.location.origin}${serverPdfUrl}`
            : `https://camgo.my${serverPdfUrl}`,
        createdAt: invoice.createdAtIso,
      };

      await downloadOfficialInvoicePdf({
        booking: bookingPayload,
        checkInWindow: invoice.checkInWindow || '15:00',
        checkOutWindow: invoice.checkOutWindow || '12:00',
      });
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 flex flex-col font-sans px-4 py-6 sm:py-10">
      <div className="max-w-3xl w-full mx-auto space-y-5">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-200 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-emerald-400" />
            Back to CamGo
          </button>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-[11px] font-bold text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5" />
            camgo.my Verified Portal
          </div>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="bg-stone-900 border border-stone-800 rounded-2xl p-8 flex flex-col items-center justify-center text-center gap-3 shadow-2xl">
            <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
            <p className="text-sm font-bold text-stone-200">
              Verifying Official CamGo Deposit Invoice...
            </p>
            <p className="text-xs text-stone-400">
              Validating cryptographic signature for {bookingRef}
            </p>
          </div>
        )}

        {/* Error State */}
        {!loading && errorMessage && (
          <div className="bg-stone-900 border border-rose-500/30 rounded-2xl p-7 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6 text-rose-400" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-extrabold text-white">Invoice Verification Failed</h1>
              <p className="text-xs text-stone-400 max-w-md mx-auto leading-relaxed">
                {errorMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-extrabold text-xs transition-colors cursor-pointer"
            >
              Return to CamGo Directory
            </button>
          </div>
        )}

        {/* Verified Invoice Card */}
        {!loading && invoice && (
          <div className="bg-stone-900 border border-emerald-500/30 rounded-3xl overflow-hidden shadow-2xl">
            {/* Header Banner */}
            <div className="bg-gradient-to-r from-emerald-950 via-stone-900 to-emerald-950/80 border-b border-emerald-500/20 px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500 flex items-center justify-center shadow-lg shadow-emerald-950/50 shrink-0">
                  <FileText className="w-6 h-6 text-stone-950" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xl font-black tracking-tight text-white">CamGo</span>
                    <span className="text-xs font-bold text-emerald-400">camgo.my</span>
                  </div>
                  <p className="text-[11px] text-emerald-200/80 font-medium">
                    Cameron Highlands Verified Stays · Official Deposit Invoice
                  </p>
                </div>
              </div>

              <div className="sm:text-right space-y-1">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-extrabold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {invoice.paymentStatus || 'PAID - RM 30.00 DEPOSIT'}
                </div>
                <p className="text-sm font-mono font-black text-white">{invoice.invoiceNumber}</p>
              </div>
            </div>

            <div className="p-6 space-y-5">
              {/* Meta Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-stone-950/70 border border-stone-800 rounded-2xl p-4">
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                    Transaction Timestamp
                  </span>
                  <span className="text-xs font-semibold text-stone-200 mt-0.5 block">
                    {invoice.timestampMyt}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                    Payment Method
                  </span>
                  <span className="text-xs font-semibold text-stone-200 mt-0.5 block">
                    {invoice.paymentGateway.replace(/_/g, ' ')}
                    {invoice.paymentReference ? ` (${invoice.paymentReference})` : ''}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                    Booking Ref
                  </span>
                  <span className="text-xs font-mono font-extrabold text-emerald-400 mt-0.5 block">
                    {invoice.bookingCode}
                  </span>
                </div>
              </div>

              {/* Guest + Stay/Host Details */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-stone-950/60 border border-stone-800 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                    <Users className="w-4 h-4" />
                    Guest Details
                  </div>
                  <div className="space-y-2 text-xs">
                    <div>
                      <span className="text-stone-500 block text-[10px] uppercase font-bold">
                        Full Name
                      </span>
                      <span className="text-stone-100 font-bold">{invoice.guestName}</span>
                    </div>
                    <div>
                      <span className="text-stone-500 block text-[10px] uppercase font-bold">
                        WhatsApp Number
                      </span>
                      <span className="text-stone-200 font-semibold">{invoice.guestPhone}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div className="bg-stone-900 border border-stone-800 rounded-xl p-2.5">
                        <span className="text-stone-500 flex items-center gap-1 text-[10px] uppercase font-bold">
                          <Car className="w-3 h-3 text-emerald-400" />
                          Vehicle Plate
                        </span>
                        <span className="text-stone-100 font-mono font-extrabold text-xs mt-0.5 block">
                          {invoice.vehiclePlateNumber || 'N/A'}
                        </span>
                      </div>
                      <div className="bg-stone-900 border border-stone-800 rounded-xl p-2.5">
                        <span className="text-stone-500 flex items-center gap-1 text-[10px] uppercase font-bold">
                          <Users className="w-3 h-3 text-emerald-400" />
                          Guests
                        </span>
                        <span className="text-stone-100 font-extrabold text-xs mt-0.5 block">
                          {invoice.numberOfGuests} Guest{invoice.numberOfGuests > 1 ? 's' : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-stone-950/60 border border-stone-800 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                    <Lock className="w-4 h-4" />
                    Stay &amp; Unlocked Host Details
                  </div>
                  <div className="space-y-2 text-xs">
                    <div>
                      <span className="text-stone-500 block text-[10px] uppercase font-bold">
                        Unit Code &amp; Township
                      </span>
                      <span className="text-stone-100 font-bold flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-emerald-300">{invoice.unitCode}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-emerald-400" />
                          {invoice.township}
                        </span>
                      </span>
                      <span className="text-[11px] text-stone-400 block mt-0.5">
                        {invoice.homestayName}
                        {invoice.roomTypeName ? ` (${invoice.roomTypeName})` : ''}
                      </span>
                    </div>
                    <div>
                      <span className="text-stone-500 flex items-center gap-1 text-[10px] uppercase font-bold">
                        <Calendar className="w-3 h-3 text-emerald-400" />
                        Check-In &amp; Check-Out ({invoice.nights} night
                        {invoice.nights > 1 ? 's' : ''})
                      </span>
                      <span className="text-stone-200 font-semibold block mt-0.5">
                        {invoice.checkInDate} ({invoice.checkInWindow}) &rarr; {invoice.checkOutDate}{' '}
                        ({invoice.checkOutWindow})
                      </span>
                    </div>
                    <div className="bg-emerald-950/40 border border-emerald-500/25 rounded-xl p-2.5">
                      <span className="text-emerald-300/80 flex items-center gap-1 text-[10px] uppercase font-bold">
                        <Phone className="w-3 h-3" />
                        Unlocked Host Contact
                      </span>
                      <span className="text-white font-bold block mt-0.5">
                        {invoice.ownerName} · {invoice.ownerPhone}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Financial Breakdown */}
              <div className="bg-emerald-950/35 border border-emerald-500/30 rounded-2xl p-4 sm:p-5 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-stone-300">
                  <span>
                    Total Stay Rate ({invoice.nights} night{invoice.nights > 1 ? 's' : ''})
                  </span>
                  <span className="font-bold text-white">
                    RM {Number(invoice.totalRoomPrice || 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-emerald-300">
                  <span>RM30.00 Deposit Deducted ({invoice.paymentStatus})</span>
                  <span className="font-bold">
                    - RM {Number(invoice.depositAmount || 30).toFixed(2)}
                  </span>
                </div>
                <div className="border-t border-emerald-500/25 pt-2.5 flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-amber-300">
                    Balance Payable to Host at Check-In
                  </span>
                  <span className="text-xl font-black text-amber-300">
                    RM {Number(invoice.balanceToCollect || 0).toFixed(2)}
                  </span>
                </div>
              </div>

              {/* QR & Actions */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-stone-950/70 border border-stone-800 rounded-2xl p-4">
                <div className="flex items-center gap-3.5">
                  {qrDataUrl && (
                    <div className="bg-white p-1.5 rounded-xl shrink-0">
                      <img
                        src={qrDataUrl}
                        alt={`Verification QR for ${invoice.invoiceNumber}`}
                        className="w-16 h-16 block"
                      />
                    </div>
                  )}
                  <div className="space-y-1 text-xs">
                    <p className="font-bold text-stone-200">Check-In Verification Voucher</p>
                    <p className="text-stone-400">
                      Voucher Code:{' '}
                      <span className="font-mono font-bold text-emerald-400">
                        {invoice.qrVoucherCode}
                      </span>
                    </p>
                    <p className="text-[11px] text-stone-500">
                      Present this invoice and vehicle plate ({invoice.vehiclePlateNumber || 'N/A'})
                      to your host upon check-in.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadClientPdf}
                    disabled={isDownloadingPdf}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-extrabold text-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isDownloadingPdf ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    Download Official PDF Invoice
                  </button>
                  <a
                    href={serverPdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 font-bold text-xs transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    View PDF
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
