import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ShieldAlert, X } from 'lucide-react';

export const PLATFORM_DISCLAIMER_SHORT_TEXT =
  'CamGo provides live traffic, weather, hazard alerts, AI insights, and vendor listings for informational purposes only; real-time road conditions, trail safety, and bookings remain the responsibility of official authorities and respective vendors.';

export interface PlatformDisclaimerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const DISCLAIMER_SECTIONS: Array<{ title: string; body: string }> = [
  {
    title: '1. General Information & Accuracy',
    body: 'CamGo (camgo.my) provides travel, navigation, local directory, weather, and community information for Cameron Highlands, Pahang on an "as is" and "as available" basis. While we strive to keep listings, operating hours, rates, and local advisories accurate, we do not guarantee that all information is complete, current, or error-free. Always verify critical details directly with the business, vendor, or local authorities.',
  },
  {
    title: '2. Live Traffic, Road Conditions & Hazard Alerts',
    body: 'Traffic status, estimated travel times, and hazard alerts (including routes along FT59, FT185, and FT102) are generated from third-party routing providers, public feeds, news/RSS sources, and community updates. Due to signal delays, sudden landslides, roadworks, or localized congestion in highland terrain, map indicators (e.g., Smooth, Moderate, Heavy) may not reflect real-time ground conditions. Drivers must follow road signs, weather warnings, and instructions from PDRM, JKR, and local authorities—never rely solely on the app while driving.',
  },
  {
    title: '3. Micro-Weather, Hiking Trails & Outdoor Safety',
    body: 'Weather forecasts, rainfall alerts, and Highland Trail guides (including Gunung Irau, Gunung Siku, Gunung Jasar, and Trails 1–14) are for informational planning only. Mountain weather in Cameron Highlands can change rapidly. Visitors are responsible for checking official Forestry Department (Jabatan Perhutanan) permits, trail closures, and personal preparedness before entering any forest reserve. CamGo is not liable for injuries, getting lost, or property loss during outdoor activities.',
  },
  {
    title: '4. AI-Powered Tools (Chat, Flora Scanner, Translator & Itinerary)',
    body: 'CamGo features AI-assisted tools—including the AI chat assistant, itinerary generator, AI menu/signboard translator, and AI flora scanner. AI outputs may contain inaccuracies, misidentifications, or outdated suggestions. Do not consume, touch, or use any plant identified by the AI flora scanner without independent expert verification.',
  },
  {
    title: '5. Verified Homestays, Bookings & Third-Party Vendors',
    body: 'CamGo acts as a discovery and booking coordination platform connecting guests with independent homestay hosts, accommodation operators, and local vendors. Unless explicitly stated otherwise, CamGo does not own, manage, or inspect these properties or services. Availability calendars, iCal sync states, DuitNow RM30 deposit QR codes, and pricing tiers are maintained by the respective vendors. Any booking disputes, cancellations, refunds, or service issues must be resolved directly between the guest and the vendor.',
  },
  {
    title: '6. External Links & Third-Party Services',
    body: 'CamGo integrates third-party services (including mapping, routing, payment gateways, and external vendor websites). We are not responsible for the content, uptime, privacy practices, or policies of external websites or services.',
  },
  {
    title: '7. Limitation of Liability',
    body: 'By using CamGo, you agree that CamGo, its operators, and contributors shall not be held liable for any direct, indirect, incidental, or consequential loss, delay, injury, or damage arising from your reliance on information, alerts, AI outputs, or third-party vendor services accessed through the platform.',
  },
];

export const PlatformDisclaimerModal: React.FC<PlatformDisclaimerModalProps> = ({
  isOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="platform-disclaimer-title"
        className="w-full max-w-2xl max-h-[88dvh] bg-stone-950 border border-white/15 rounded-2xl shadow-2xl text-stone-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 px-4 sm:px-6 py-4 bg-stone-950/95 border-b border-white/10 backdrop-blur-sm">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="mt-0.5 p-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="platform-disclaimer-title"
                className="text-sm sm:text-base font-bold text-white leading-snug"
              >
                CamGo (camgo.my) Platform Disclaimer
              </h2>
              <p className="text-[11px] sm:text-xs text-stone-400 mt-0.5">
                Last Updated: December 22, 2026
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close disclaimer"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-stone-300 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-4 text-xs sm:text-[13px] leading-relaxed">
          {DISCLAIMER_SECTIONS.map((section) => (
            <section key={section.title} className="space-y-1">
              <h3 className="font-bold text-white text-xs sm:text-[13px]">
                {section.title}
              </h3>
              <p className="text-stone-300">{section.body}</p>
            </section>
          ))}

          {/* Callout / Short Summary Box */}
          <div className="mt-2 p-3.5 rounded-xl bg-emerald-950/35 border border-emerald-500/30 text-emerald-100 text-[11px] sm:text-xs leading-relaxed">
            &ldquo;{PLATFORM_DISCLAIMER_SHORT_TEXT}&rdquo;
          </div>
        </div>

        {/* Sticky Bottom Button */}
        <div className="sticky bottom-0 z-10 px-4 sm:px-6 py-3 bg-stone-950/95 border-t border-white/10 backdrop-blur-sm">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs sm:text-sm font-bold transition-colors cursor-pointer shadow-sm"
          >
            I Understand / Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
