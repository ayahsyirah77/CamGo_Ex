// src/utils/imageCompression.ts

export interface CompressImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  maxDataUrlBytes?: number;
}

const readFileAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

const canvasToBlob = (
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> =>
  new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });

/**
 * Compresses an uploaded image file (JPG, PNG, WEBP) client-side so it uploads fast
 * to Firebase Storage and remains compact enough for Firestore settings if Storage falls back.
 */
export async function compressBackgroundImageFile(
  file: File,
  options: CompressImageOptions = {}
): Promise<File> {
  const {
    maxWidth = 1440,
    maxHeight = 960,
    quality = 0.8,
    maxDataUrlBytes = 320 * 1024,
  } = options;

  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!file.type.startsWith('image/') && !allowedTypes.includes(file.type.toLowerCase())) {
    throw new Error('Please upload a valid JPG, PNG, or WEBP image file.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);

  return await new Promise<File>((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Could not decode the selected image.'));
    img.onload = async () => {
      try {
        const scale = Math.min(
          1,
          maxWidth / Math.max(1, img.width),
          maxHeight / Math.max(1, img.height)
        );
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);

        // Try WebP first (great compression & preserves crispness), fallback to JPEG
        const outputMime = 'image/webp';
        let currentQuality = quality;
        let blob = await canvasToBlob(canvas, outputMime, currentQuality);

        if (!blob || blob.type !== outputMime) {
          blob = await canvasToBlob(canvas, 'image/jpeg', currentQuality);
        }

        // Iteratively step down quality if needed so Firestore doc size stays well under 1MB
        const activeMime = blob?.type || 'image/jpeg';
        while (blob && blob.size > maxDataUrlBytes * 0.72 && currentQuality > 0.42) {
          currentQuality = Math.max(0.4, currentQuality - 0.12);
          blob = await canvasToBlob(canvas, activeMime, currentQuality);
        }

        if (!blob) {
          resolve(file);
          return;
        }

        const ext = activeMime.includes('webp') ? 'webp' : 'jpg';
        const cleanBase = file.name.replace(/\.[^.]+$/, '') || 'background';
        resolve(new File([blob], `${cleanBase}.${ext}`, { type: activeMime }));
      } catch {
        resolve(file);
      }
    };
    img.src = rawDataUrl;
  });
}

/**
 * Compresses an uploaded DuitNow / Payment QR image on an HTML canvas (max 400x400px,
 * crisp white background, strictly < 150KB Base64 data URL) for Firestore doc storage.
 */
export async function compressQrCodeImageFile(file: File): Promise<string> {
  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
  if (!allowedTypes.includes(file.type.toLowerCase())) {
    throw new Error('Please upload a valid PNG, JPG, WebP, or GIF QR code image.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const MAX_BYTES = 148 * 1024; // Strictly under 150KB budget

  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Could not decode the uploaded QR code image.'));
    img.onload = () => {
      try {
        const maxDim = 400;
        const scale = Math.min(1, maxDim / Math.max(1, img.width, img.height));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable for QR compression.'));
          return;
        }

        // Paint crisp white background so transparent PNG QR codes always stay scannable
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);

        // Prefer PNG if compact enough for ultra-sharp QR modules, otherwise WebP/JPEG under 148KB
        const pngDataUrl = canvas.toDataURL('image/png');
        if (pngDataUrl.length <= MAX_BYTES) {
          resolve(pngDataUrl);
          return;
        }

        for (const mime of ['image/webp', 'image/jpeg']) {
          for (const q of [0.9, 0.82, 0.72, 0.62, 0.5]) {
            const candidate = canvas.toDataURL(mime, q);
            if (candidate.startsWith(`data:${mime}`) && candidate.length <= MAX_BYTES) {
              resolve(candidate);
              return;
            }
          }
        }

        resolve(canvas.toDataURL('image/jpeg', 0.45));
      } catch {
        reject(new Error('Failed to compress QR code image.'));
      }
    };
    img.src = rawDataUrl;
  });
}

/**
 * Compresses a classified/job posting photo to a compact Base64 Data URL (< 140KB)
 * so up to 5 uploaded images fit comfortably inside Firestore and localStorage limits.
 */
export async function compressClassifiedImageFile(file: File): Promise<string> {
  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
  const lowerType = (file.type || '').toLowerCase();
  if (!lowerType.startsWith('image/') && !allowedTypes.includes(lowerType)) {
    throw new Error('Please upload a valid JPG, PNG, WebP, or GIF image file.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const MAX_BYTES = 140 * 1024;

  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Could not decode the selected image.'));
    img.onload = () => {
      try {
        const maxDim = 960;
        const scale = Math.min(1, maxDim / Math.max(1, img.width, img.height));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable for image compression.'));
          return;
        }

        ctx.fillStyle = '#1c1917';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);

        for (const mime of ['image/webp', 'image/jpeg']) {
          for (const q of [0.84, 0.72, 0.6, 0.48]) {
            const candidate = canvas.toDataURL(mime, q);
            if (candidate.startsWith(`data:${mime}`) && candidate.length <= MAX_BYTES) {
              resolve(candidate);
              return;
            }
          }
        }

        const smallestCanvas = document.createElement('canvas');
        const fallbackScale = Math.min(1, 640 / Math.max(1, img.width, img.height));
        smallestCanvas.width = Math.max(1, Math.round(img.width * fallbackScale));
        smallestCanvas.height = Math.max(1, Math.round(img.height * fallbackScale));
        const sCtx = smallestCanvas.getContext('2d');
        if (sCtx) {
          sCtx.fillStyle = '#1c1917';
          sCtx.fillRect(0, 0, smallestCanvas.width, smallestCanvas.height);
          sCtx.drawImage(img, 0, 0, smallestCanvas.width, smallestCanvas.height);
          resolve(smallestCanvas.toDataURL('image/jpeg', 0.65));
          return;
        }

        resolve(canvas.toDataURL('image/jpeg', 0.45));
      } catch {
        reject(new Error('Failed to compress selected image.'));
      }
    };
    img.src = rawDataUrl;
  });
}
