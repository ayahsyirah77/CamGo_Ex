import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  CheckCircle2,
  QrCode,
  Radio,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { arrayUnion, doc, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { Language } from '../../types';
import {
  BuddyRole,
  PairedBuddyRecord,
  getPairedBuddies,
  removePairedBuddy,
  savePairedBuddy,
} from '../../utils/trailExtrasDb';

interface BarcodeDetectorResultLike {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<BarcodeDetectorResultLike[]>;
}

interface WindowWithBarcodeDetector extends Window {
  BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
}

export interface BuddyPairPayload {
  v: 1;
  sessionId: string;
  displayName: string;
  role: BuddyRole;
  trailId?: string;
  lat?: number | null;
  lng?: number | null;
  at: string;
}

export interface BuddyPairModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId: string;
  displayName: string;
  trailId?: string;
  currentLat?: number | null;
  currentLng?: number | null;
  hasRealGpsFix?: boolean;
  language: Language;
}

export const BuddyPairModal: React.FC<BuddyPairModalProps> = ({
  isOpen,
  onClose,
  sessionId,
  displayName,
  trailId,
  currentLat,
  currentLng,
  hasRealGpsFix = false,
  language,
}) => {
  const isBm = language === 'bm';
  const [role, setRole] = useState<BuddyRole>('Lead');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [buddies, setBuddies] = useState<PairedBuddyRecord[]>([]);
  const [manualInput, setManualInput] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [isRelaying, setIsRelaying] = useState<boolean>(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsScanning(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    void getPairedBuddies().then(setBuddies);
    return () => stopCamera();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !sessionId) return;
    const payload: BuddyPairPayload = {
      v: 1,
      sessionId,
      displayName: displayName || 'Hiker',
      role,
      trailId,
      lat: hasRealGpsFix ? currentLat ?? null : null,
      lng: hasRealGpsFix ? currentLng ?? null : null,
      at: new Date().toISOString(),
    };
    QRCode.toDataURL(JSON.stringify(payload), {
      width: 240,
      margin: 1,
      color: { dark: '#052e16', light: '#ecfdf5' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [isOpen, sessionId, displayName, role, trailId, currentLat, currentLng, hasRealGpsFix]);

  const parseAndSaveBuddy = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    try {
      let record: PairedBuddyRecord;
      if (trimmed.startsWith('{')) {
        const parsed = JSON.parse(trimmed) as Partial<BuddyPairPayload>;
        if (!parsed.sessionId || typeof parsed.sessionId !== 'string') {
          setStatusMsg(isBm ? 'Kod QR tidak sah.' : 'Invalid buddy QR payload.');
          return;
        }
        const safeRole: BuddyRole =
          parsed.role === 'Lead' || parsed.role === 'Sweep' || parsed.role === 'Solo'
            ? parsed.role
            : 'Lead';
        record = {
          sessionId: parsed.sessionId.trim(),
          displayName: (parsed.displayName || 'Trail Buddy').trim(),
          role: safeRole,
          trailId: parsed.trailId,
          pairedAt: new Date().toISOString(),
          lastKnownLat: typeof parsed.lat === 'number' ? parsed.lat : null,
          lastKnownLng: typeof parsed.lng === 'number' ? parsed.lng : null,
          lastKnownAt: parsed.at || new Date().toISOString(),
          relayStatus: 'local',
        };
      } else {
        // Quick manual fallback: "SESSIONID|Name|Role" or bare sessionId
        const [sid, name, r] = trimmed.split('|').map((s) => s.trim());
        if (!sid) return;
        const safeRole: BuddyRole =
          r === 'Lead' || r === 'Sweep' || r === 'Solo' ? r : 'Sweep';
        record = {
          sessionId: sid,
          displayName: name || sid.slice(0, 10),
          role: safeRole,
          trailId,
          pairedAt: new Date().toISOString(),
          lastKnownLat: hasRealGpsFix ? currentLat ?? null : null,
          lastKnownLng: hasRealGpsFix ? currentLng ?? null : null,
          lastKnownAt: new Date().toISOString(),
          relayStatus: 'local',
        };
      }

      const next = await savePairedBuddy(record);
      setBuddies(next);
      setManualInput('');
      setStatusMsg(
        isBm
          ? `Dipadankan dengan ${record.displayName} (${record.role})`
          : `Paired with ${record.displayName} (${record.role})`
      );
      stopCamera();
    } catch {
      setStatusMsg(isBm ? 'Gagal membaca kod rakan.' : 'Could not parse buddy code.');
    }
  };

  const startQrScan = async () => {
    const Detector = (window as WindowWithBarcodeDetector).BarcodeDetector;
    if (!Detector) {
      setStatusMsg(
        isBm
          ? 'Pengimbas kamera tidak disokong pelayar ini. Tampal kod sesi di bawah.'
          : 'Camera QR scanner not supported in this browser. Paste the buddy code below.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setIsScanning(true);
      const detector = new Detector({ formats: ['qr_code'] });
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);
      scanTimerRef.current = window.setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const hits = await detector.detect(videoRef.current);
          const first = hits?.[0]?.rawValue;
          if (first) {
            await parseAndSaveBuddy(first);
          }
        } catch {
          // Ignore single-frame detection errors
        }
      }, 500);
    } catch {
      setStatusMsg(
        isBm ? 'Akses kamera ditolak.' : 'Camera access denied.'
      );
      stopCamera();
    }
  };

  const handleBatchRelayToCloud = async () => {
    if (!buddies.length) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setStatusMsg(
        isBm
          ? 'Luar talian — isyarat rakan kekal disimpan dalam peranti sehingga sambungan pulih.'
          : 'Offline — buddy pings remain cached locally until signal recovers.'
      );
      return;
    }
    if (!db || !sessionId) {
      setStatusMsg(isBm ? 'Tiada sesi aktif untuk geganti.' : 'No active session to relay.');
      return;
    }
    setIsRelaying(true);
    try {
      const relayedAt = new Date().toISOString();
      const payload = buddies.map((b) => ({
        sessionId: b.sessionId,
        displayName: b.displayName,
        role: b.role,
        pairedAt: b.pairedAt,
        lastKnownLat: b.lastKnownLat ?? null,
        lastKnownLng: b.lastKnownLng ?? null,
        lastKnownAt: b.lastKnownAt ?? relayedAt,
        relayStatus: 'relayed' as const,
      }));
      await setDoc(
        doc(db, 'safety_sessions', sessionId),
        {
          buddyRelays: arrayUnion(...payload),
          updatedAt: relayedAt,
        },
        { merge: true }
      );
      const updated = buddies.map((b) => ({ ...b, relayStatus: 'relayed' as const }));
      for (const b of updated) {
        await savePairedBuddy(b);
      }
      setBuddies(updated);
      setStatusMsg(
        isBm
          ? `${updated.length} rekod rakan dihantar secara berkelompok.`
          : `Batch-relayed ${updated.length} buddy ping(s) to Firestore.`
      );
    } catch {
      setStatusMsg(
        isBm
          ? 'Gagal menghantar geganti sekarang. Disimpan luar talian.'
          : 'Relay deferred — buddy pings remain safely cached offline.'
      );
    } finally {
      setIsRelaying(false);
    }
  };

  if (!isOpen) return null;

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;

  return (
    <div className="fixed inset-0 z-[260] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#081713] border border-emerald-500/45 shadow-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-emerald-400 flex items-center gap-1.5">
              <QrCode className="w-3.5 h-3.5" />
              <span>{isBm ? 'Gandingan QR Rakan' : 'Offline QR Buddy Pair'}</span>
            </div>
            <h3 className="text-base font-black text-white">
              {isBm ? 'Segerak Lead & Sweep' : 'Sweep & Lead Sync'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 cursor-pointer"
            aria-label="Close buddy pair modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Role Selector */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0c1f1a] border border-[#1a3a31]">
          {(['Lead', 'Sweep', 'Solo'] as BuddyRole[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                role === r
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-emerald-100/65 hover:text-white'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        {/* Generated Offline QR Code */}
        <div className="rounded-2xl bg-emerald-50 p-3 flex flex-col items-center gap-2">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="Buddy sync QR code"
              className="w-44 h-44 rounded-lg"
            />
          ) : (
            <div className="w-44 h-44 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-900 text-xs font-bold">
              Generating QR...
            </div>
          )}
          <div className="text-center">
            <div className="text-xs font-black text-emerald-950">
              {displayName || 'Hiker'} · {role}
            </div>
            <div className="text-[10px] font-mono text-emerald-800">
              ID: {sessionId.slice(0, 14)}
            </div>
          </div>
        </div>

        {/* Scan / Pair Controls */}
        <div className="space-y-2">
          {isScanning ? (
            <div className="relative rounded-2xl overflow-hidden border border-emerald-400/50 bg-black">
              <video ref={videoRef} className="w-full h-44 object-cover" muted playsInline />
              <button
                type="button"
                onClick={stopCamera}
                className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-black/75 text-white text-[10px] font-bold cursor-pointer"
              >
                {isBm ? 'Henti' : 'Stop'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void startQrScan()}
              className="w-full min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>{isBm ? 'Imbas QR Rakan di Punca Laluan' : 'Scan Buddy QR at Trailhead'}</span>
            </button>
          )}

          <div className="flex gap-1.5">
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder={
                isBm ? 'Tampal JSON / ID|Nama|Peranan' : 'Paste QR JSON or ID|Name|Role'
              }
              className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-xs text-white placeholder:text-emerald-100/35 focus:outline-none focus:border-emerald-400"
            />
            <button
              type="button"
              onClick={() => void parseAndSaveBuddy(manualInput)}
              className="px-3 h-9 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              {isBm ? 'Tambah' : 'Pair'}
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="px-3 py-2 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-[11px] text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* Paired Buddy List */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-100/80">
            <span className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {isBm ? 'Rakan Dipadankan' : 'Paired Buddies'} ({buddies.length})
              </span>
            </span>
            {buddies.length > 0 && (
              <button
                type="button"
                disabled={isRelaying}
                onClick={() => void handleBatchRelayToCloud()}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                  isOnline
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-amber-500/20 border border-amber-400/50 text-amber-200'
                }`}
              >
                <Upload className="w-3 h-3" />
                <span>
                  {isRelaying
                    ? isBm
                      ? 'Menghantar...'
                      : 'Relaying...'
                    : isBm
                    ? 'Geganti Berkelompok'
                    : 'Batch Relay Pings'}
                </span>
              </button>
            )}
          </div>

          {buddies.length === 0 ? (
            <div className="rounded-xl bg-[#0c1f1a] border border-dashed border-[#1d3f35] p-3 text-center text-[11px] text-emerald-100/50">
              {isBm
                ? 'Belum ada rakan dipadankan. Imbas QR guide / rakan anda.'
                : 'No buddies paired yet. Scan your guide or sweep QR code.'}
            </div>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {buddies.map((b) => (
                <div
                  key={b.sessionId}
                  className="rounded-xl bg-[#0c1f1a] border border-[#1a3a31] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-bold text-white truncate">
                      <span>{b.displayName}</span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-mono">
                        {b.role}
                      </span>
                      {b.relayStatus === 'relayed' && (
                        <Radio className="w-3 h-3 text-sky-400 shrink-0" />
                      )}
                    </div>
                    <div className="text-[10px] font-mono text-emerald-100/50 truncate">
                      {b.sessionId}
                      {typeof b.lastKnownLat === 'number' && typeof b.lastKnownLng === 'number'
                        ? ` · ${b.lastKnownLat.toFixed(4)}, ${b.lastKnownLng.toFixed(4)}`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removePairedBuddy(b.sessionId).then(setBuddies)}
                    className="p-1.5 rounded-lg text-rose-300/70 hover:text-rose-300 hover:bg-rose-950/40 cursor-pointer shrink-0"
                    aria-label="Remove buddy"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
