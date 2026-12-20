import { ArStampTarget } from '../config/arTargets';

function sanitizeHex(color?: string): string {
  if (typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color.trim())) {
    return color.trim();
  }
  if (typeof color === 'string' && /^#[0-9a-fA-F]{3}$/.test(color.trim())) {
    const c = color.trim();
    return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  }
  return '#10b981';
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        break;
      }
    }
  }
  lines.push(current);

  if (lines.length === maxLines && words.length > 0) {
    let last = lines[maxLines - 1];
    while (ctx.measureText(last).width > maxWidth && last.length > 3) {
      last = `${last.slice(0, -2)}…`;
    }
    lines[maxLines - 1] = last;
  }

  return lines;
}

function loadCorsImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => {
      reject(new Error('Image load timeout'));
    }, 6000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('Image blocked or unreachable'));
    };
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawGeometricCenterMotif(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  variant: number,
  accent: string
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Outer high-contrast square-diamond ring for strong MindAR corner features
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.round(radius * 0.08);
  ctx.strokeRect(-radius * 0.92, -radius * 0.92, radius * 1.84, radius * 1.84);

  const shapeMode = variant % 3;
  if (shapeMode === 0) {
    // Bold nested triangles + asymmetric mountain peaks (Mossy Forest / Index 0)
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.78);
    ctx.lineTo(radius * 0.76, radius * 0.56);
    ctx.lineTo(-radius * 0.76, radius * 0.56);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#050a08';
    ctx.beginPath();
    ctx.moveTo(-radius * 0.14, -radius * 0.34);
    ctx.lineTo(radius * 0.38, radius * 0.44);
    ctx.lineTo(-radius * 0.54, radius * 0.44);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(radius * 0.28, -radius * 0.62);
    ctx.lineTo(radius * 0.68, -radius * 0.22);
    ctx.lineTo(radius * 0.28, -radius * 0.04);
    ctx.closePath();
    ctx.fill();

    ctx.fillRect(-radius * 0.72, -radius * 0.72, radius * 0.26, radius * 0.26);
  } else if (shapeMode === 1) {
    // Sharp rotated diamond + terrace bars (BOH Tea / Index 1)
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.8);
    ctx.lineTo(radius * 0.8, 0);
    ctx.lineTo(0, radius * 0.8);
    ctx.lineTo(-radius * 0.8, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#050a08';
    ctx.fillRect(-radius * 0.54, -radius * 0.14, radius * 1.08, radius * 0.24);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-radius * 0.34, -radius * 0.46, radius * 0.68, radius * 0.16);
    ctx.fillRect(-radius * 0.42, radius * 0.24, radius * 0.84, radius * 0.16);

    ctx.fillStyle = '#050a08';
    ctx.beginPath();
    ctx.moveTo(radius * 0.54, -radius * 0.78);
    ctx.lineTo(radius * 0.8, -radius * 0.78);
    ctx.lineTo(radius * 0.8, -radius * 0.52);
    ctx.closePath();
    ctx.fill();
  } else {
    // Bold hexagon + checkerboard corner pips (KHM Strawberries / Index 2)
    ctx.fillStyle = accent;
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const angle = (Math.PI / 3) * i - Math.PI / 6;
      const px = Math.cos(angle) * radius * 0.78;
      const py = Math.sin(angle) * radius * 0.78;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#050a08';
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.42);
    ctx.lineTo(radius * 0.42, 0);
    ctx.lineTo(0, radius * 0.42);
    ctx.lineTo(-radius * 0.42, 0);
    ctx.closePath();
    ctx.fill();

    // High-contrast asymmetric tracking pips
    ctx.fillStyle = '#ffffff';
    const pip = radius * 0.18;
    ctx.fillRect(-radius * 0.76, -radius * 0.76, pip, pip);
    ctx.fillRect(radius * 0.76 - pip, -radius * 0.76, pip, pip);
    ctx.fillRect(-radius * 0.76, radius * 0.76 - pip, pip, pip);
    ctx.fillStyle = accent;
    ctx.fillRect(radius * 0.76 - pip, radius * 0.76 - pip, pip, pip);
  }

  ctx.restore();
}

export function getMarkerBadgeText(card: ArStampTarget): string {
  if (card.badgeLabel && card.badgeLabel.trim()) {
    return card.badgeLabel.trim().toUpperCase();
  }
  return card.isTestMode ? `TEST ${card.targetIndex}` : `STAMP ${card.targetIndex}`;
}

export function getMarkerSubtitleText(card: ArStampTarget): string {
  if (card.subtitle && card.subtitle.trim()) {
    return card.subtitle.trim();
  }
  return card.isTestMode ? 'Test Mode — No Passport Save' : 'CamGo AR Stamp';
}

export function getMarkerAccent(card: ArStampTarget): string {
  return sanitizeHex(card.accentColor || card.labelColor);
}

export async function renderMarkerCardToCanvas(
  card: ArStampTarget,
  size = 800
): Promise<{ canvas: HTMLCanvasElement; usedFallback: boolean }> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable.');
  }

  const accent = getMarkerAccent(card);
  const badgeText = getMarkerBadgeText(card);
  const subtitle = getMarkerSubtitleText(card);
  const seed = hashSeed(`${card.targetIndex}-${card.stampId}`);
  let usedFallback = false;

  // High-contrast crisp white outer margin for reliable print/screen framing
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const outerPad = Math.round(size * 0.035);
  const innerSize = size - outerPad * 2;
  ctx.fillStyle = '#050a08';
  ctx.fillRect(outerPad, outerPad, innerSize, innerSize);

  // Subtle dark geometric corner grid texture for additional MindAR feature points
  const cell = Math.round(size * 0.028);
  ctx.fillStyle = '#12221c';
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      if (((row * 7 + col * 13 + seed) % 3) === 0) {
        ctx.fillRect(
          outerPad + Math.round(size * 0.02) + col * cell,
          outerPad + Math.round(size * 0.16) + row * cell,
          cell - 3,
          cell - 3
        );
        ctx.fillRect(
          size - outerPad - Math.round(size * 0.02) - (col + 1) * cell,
          size - outerPad - Math.round(size * 0.18) - (row + 1) * cell,
          cell - 3,
          cell - 3
        );
      }
    }
  }

  // Sharp L-bracket fiducial corners (asymmetric top-left accent block)
  const bLen = Math.round(size * 0.12);
  const bThick = Math.round(size * 0.024);
  const bOff = outerPad + Math.round(size * 0.025);

  ctx.fillStyle = accent;
  // Top-left L
  ctx.fillRect(bOff, bOff, bLen, bThick);
  ctx.fillRect(bOff, bOff, bThick, bLen);
  ctx.fillRect(bOff + bThick + 8, bOff + bThick + 8, Math.round(size * 0.042), Math.round(size * 0.042));

  // Other 3 corners crisp white L-brackets
  ctx.fillStyle = '#ffffff';
  // Top-right
  ctx.fillRect(size - bOff - bLen, bOff, bLen, bThick);
  ctx.fillRect(size - bOff - bThick, bOff, bThick, bLen);
  // Bottom-left
  ctx.fillRect(bOff, size - bOff - bThick, bLen, bThick);
  ctx.fillRect(bOff, size - bOff - bLen, bThick, bLen);
  // Bottom-right
  ctx.fillRect(size - bOff - bLen, size - bOff - bThick, bLen, bThick);
  ctx.fillRect(size - bOff - bThick, size - bOff - bLen, bThick, bLen);

  // Header Badge Pill (sharp high-contrast rectangle)
  const pillW = Math.round(size * 0.34);
  const pillH = Math.round(size * 0.088);
  const pillX = Math.round((size - pillW) / 2);
  const pillY = outerPad + Math.round(size * 0.045);
  ctx.fillStyle = accent;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 10);
  ctx.fill();

  ctx.fillStyle = '#040806';
  ctx.font = `900 ${Math.round(size * 0.044)}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, size / 2, pillY + pillH / 2 + 1);

  // Center Marker Area (Custom image with CORS-safe fallback OR bold geometric motif)
  const centerY = Math.round(size * 0.44);
  const boxSize = Math.round(size * 0.42);
  const customUrl = card.imageUrl?.trim();

  let drewCustom = false;
  if (customUrl) {
    try {
      const img = await loadCorsImage(customUrl);
      const bx = Math.round((size - boxSize) / 2);
      const by = centerY - Math.round(boxSize / 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx - 10, by - 10, boxSize + 20, boxSize + 20);
      ctx.drawImage(img, bx, by, boxSize, boxSize);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 8;
      ctx.strokeRect(bx - 10, by - 10, boxSize + 20, boxSize + 20);
      drewCustom = true;
    } catch {
      usedFallback = true;
      drewCustom = false;
    }
  }

  if (!drewCustom) {
    drawGeometricCenterMotif(ctx, size / 2, centerY, Math.round(size * 0.21), card.targetIndex, accent);
  }

  // Unique asymmetric barcode strip above text for instant MindAR discrimination
  const stripY = Math.round(size * 0.675);
  const stripW = Math.round(size * 0.56);
  const stripX = Math.round((size - stripW) / 2);
  const bars = 16;
  const barW = Math.floor(stripW / bars);
  for (let i = 0; i < bars; i += 1) {
    const bit = ((seed >> (i % 24)) ^ (card.targetIndex + i * 3)) & 1;
    ctx.fillStyle = bit === 1 ? '#ffffff' : i % 3 === 0 ? accent : '#1f332c';
    ctx.fillRect(stripX + i * barW, stripY, barW - 3, Math.round(size * 0.022));
  }

  // Primary English title
  const maxTextW = Math.round(size * 0.8);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(size * 0.056)}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const titleLines = wrapCanvasText(ctx, card.placeName || card.stampId, maxTextW, 2);
  let textY = Math.round(size * 0.725);
  titleLines.forEach((line) => {
    ctx.fillText(line, size / 2, textY);
    textY += Math.round(size * 0.06);
  });

  // Subtitle + Target Index footer
  ctx.fillStyle = accent;
  ctx.font = `700 ${Math.round(size * 0.028)}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  ctx.fillText(subtitle.toUpperCase(), size / 2, Math.min(textY + 4, Math.round(size * 0.855)));

  ctx.fillStyle = '#9ca3af';
  ctx.font = `700 ${Math.round(size * 0.022)}px ui-monospace, SFMono-Regular, monospace`;
  ctx.fillText(
    `CAMGO.MY · TARGET #${card.targetIndex} · ${card.stampId}`,
    size / 2,
    size - outerPad - Math.round(size * 0.058)
  );

  return { canvas, usedFallback };
}

export async function downloadMarkerCardPng(
  card: ArStampTarget,
  size = 800
): Promise<{ usedFallback: boolean }> {
  const { canvas, usedFallback } = await renderMarkerCardToCanvas(card, size);
  const safeId = card.stampId.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase() || 'marker';
  const filename = `camgo-ar-target-${card.targetIndex}-${safeId}.png`;

  await new Promise<void>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Could not generate PNG file.'));
        return;
      }
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      resolve();
    }, 'image/png');
  });

  return { usedFallback };
}
