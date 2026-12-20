import React, { useEffect, useState } from 'react';
import { ArStampTarget } from '../config/arTargets';
import {
  getMarkerAccent,
  getMarkerBadgeText,
  getMarkerSubtitleText,
} from '../utils/arMarkerCanvas';

interface ArMarkerCardPreviewProps {
  card: ArStampTarget;
  className?: string;
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
}

export const ArMarkerCardPreview: React.FC<ArMarkerCardPreviewProps> = ({
  card,
  className = '',
}) => {
  const accent = getMarkerAccent(card);
  const badgeText = getMarkerBadgeText(card);
  const subtitle = getMarkerSubtitleText(card);
  const seed = hashSeed(`${card.targetIndex}-${card.stampId}`);
  const shapeMode = card.targetIndex % 3;

  const customUrl = card.imageUrl?.trim() || '';
  const [imgFailed, setImgFailed] = useState<boolean>(false);

  useEffect(() => {
    setImgFailed(false);
  }, [customUrl]);

  const showCustomImage = Boolean(customUrl && !imgFailed);

  const cornerBlocks: Array<{ x: number; y: number }> = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      if ((row * 7 + col * 13 + seed) % 3 === 0) {
        cornerBlocks.push({ x: 22 + col * 10, y: 66 + row * 10 });
        cornerBlocks.push({ x: 356 - col * 10, y: 294 - row * 10 });
      }
    }
  }

  const bars: Array<{ x: number; fill: string }> = [];
  for (let i = 0; i < 16; i += 1) {
    const bit = ((seed >> (i % 24)) ^ (card.targetIndex + i * 3)) & 1;
    bars.push({
      x: 88 + i * 14,
      fill: bit === 1 ? '#ffffff' : i % 3 === 0 ? accent : '#1f332c',
    });
  }

  return (
    <div
      className={`relative aspect-square w-full overflow-hidden rounded-xl border border-white/15 bg-white shadow-inner ${className}`}
    >
      <svg
        viewBox="0 0 400 400"
        className="h-full w-full block"
        role="img"
        aria-label={`${badgeText} ${card.placeName}`}
      >
        {/* High-contrast crisp white outer margin */}
        <rect x="0" y="0" width="400" height="400" fill="#ffffff" />
        {/* Deep obsidian inner field */}
        <rect x="14" y="14" width="372" height="372" fill="#050a08" />

        {/* Subtle geometric corner texture */}
        {cornerBlocks.map((b, i) => (
          <rect
            key={`cb-${i}`}
            x={b.x}
            y={b.y}
            width="8"
            height="8"
            fill="#12221c"
          />
        ))}

        {/* Sharp fiducial L-brackets (top-left accented & asymmetric) */}
        <g>
          <rect x="24" y="24" width="48" height="10" fill={accent} />
          <rect x="24" y="24" width="10" height="48" fill={accent} />
          <rect x="38" y="38" width="16" height="16" fill={accent} />

          <rect x="328" y="24" width="48" height="10" fill="#ffffff" />
          <rect x="366" y="24" width="10" height="48" fill="#ffffff" />

          <rect x="24" y="366" width="48" height="10" fill="#ffffff" />
          <rect x="24" y="328" width="10" height="48" fill="#ffffff" />

          <rect x="328" y="366" width="48" height="10" fill="#ffffff" />
          <rect x="366" y="328" width="10" height="48" fill="#ffffff" />
        </g>

        {/* Bold header badge */}
        <rect x="132" y="32" width="136" height="34" rx="5" fill={accent} />
        <text
          x="200"
          y="50"
          textAnchor="middle"
          dominantBaseline="central"
          fill="#040806"
          fontSize="18"
          fontWeight="900"
          fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
        >
          {badgeText.slice(0, 12)}
        </text>

        {/* High-contrast geometric center motif (shown when no custom image or on fallback) */}
        {!showCustomImage && (
          <g transform="translate(200, 176)">
            <rect
              x="-76"
              y="-76"
              width="152"
              height="152"
              fill="none"
              stroke="#ffffff"
              strokeWidth="6"
            />

            {shapeMode === 0 && (
              <>
                <polygon points="0,-64 62,46 -62,46" fill={accent} />
                <polygon points="-12,-28 30,36 -44,36" fill="#050a08" />
                <polygon points="24,-52 56,-18 24,-4" fill="#ffffff" />
                <rect x="-58" y="-58" width="22" height="22" fill="#ffffff" />
              </>
            )}

            {shapeMode === 1 && (
              <>
                <polygon points="0,-66 66,0 0,66 -66,0" fill={accent} />
                <rect x="-44" y="-12" width="88" height="20" fill="#050a08" />
                <rect x="-28" y="-38" width="56" height="14" fill="#ffffff" />
                <rect x="-34" y="20" width="68" height="14" fill="#ffffff" />
                <polygon points="44,-64 66,-64 66,-42" fill="#050a08" />
              </>
            )}

            {shapeMode === 2 && (
              <>
                <polygon
                  points="56,-32 56,32 0,64 -56,32 -56,-32 0,-64"
                  fill={accent}
                />
                <polygon points="0,-34 34,0 0,34 -34,0" fill="#050a08" />
                <rect x="-62" y="-62" width="16" height="16" fill="#ffffff" />
                <rect x="46" y="-62" width="16" height="16" fill="#ffffff" />
                <rect x="-62" y="46" width="16" height="16" fill="#ffffff" />
                <rect x="46" y="46" width="16" height="16" fill={accent} />
              </>
            )}
          </g>
        )}

        {/* Asymmetric barcode strip */}
        <g>
          {bars.map((bar, i) => (
            <rect
              key={`bar-${i}`}
              x={bar.x}
              y="270"
              width="11"
              height="9"
              fill={bar.fill}
            />
          ))}
        </g>

        {/* Bold label & subtitle */}
        <text
          x="200"
          y="306"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="21"
          fontWeight="900"
          fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
        >
          {(card.placeName || card.stampId).slice(0, 24)}
        </text>

        <text
          x="200"
          y="330"
          textAnchor="middle"
          fill={accent}
          fontSize="11"
          fontWeight="800"
          letterSpacing="0.8"
          fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
        >
          {subtitle.toUpperCase().slice(0, 34)}
        </text>

        <text
          x="200"
          y="362"
          textAnchor="middle"
          fill="#9ca3af"
          fontSize="9.5"
          fontWeight="700"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {`CAMGO.MY · TARGET #${card.targetIndex} · ${card.stampId}`.slice(0, 44)}
        </text>
      </svg>

      {showCustomImage && (
        <div className="pointer-events-none absolute left-1/2 top-[44%] h-[42%] w-[42%] -translate-x-1/2 -translate-y-1/2 bg-white p-1 border-2" style={{ borderColor: accent }}>
          <img
            src={customUrl}
            alt={card.placeName}
            crossOrigin="anonymous"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        </div>
      )}
    </div>
  );
};
