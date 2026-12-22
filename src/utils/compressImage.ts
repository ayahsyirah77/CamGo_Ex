/**
 * Client-Side WebP Image Compressor
 * Resizes images proportionally to maxWidth (default 800px) and encodes as WebP (default quality 0.7).
 */

export interface CompressImageOptions {
  maxWidth?: number;
  quality?: number;
}

const DEFAULT_MAX_WIDTH = 800;
const DEFAULT_QUALITY = 0.7;

async function loadImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => {
        try {
          bitmap.close();
        } catch {
          // ignore close errors
        }
      },
    };
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode image file for compression.'));
    };
    img.src = objectUrl;
  });
}

export async function compressImageToWebP(
  inputFile: File,
  options: CompressImageOptions = {}
): Promise<Blob> {
  if (!inputFile || !inputFile.type.startsWith('image/')) {
    throw new Error('Selected file is not a valid image.');
  }

  const maxWidth =
    typeof options.maxWidth === 'number' && options.maxWidth > 0
      ? options.maxWidth
      : DEFAULT_MAX_WIDTH;
  const quality =
    typeof options.quality === 'number' && options.quality > 0 && options.quality <= 1
      ? options.quality
      : DEFAULT_QUALITY;

  const { source, width, height, cleanup } = await loadImageSource(inputFile);
  try {
    if (!width || !height) {
      throw new Error('Unable to read image dimensions.');
    }

    const scale = width > maxWidth ? maxWidth / width : 1;
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }

    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/webp', quality);
    });

    if (!blob) {
      throw new Error('Failed to encode compressed WebP image.');
    }

    return blob;
  } finally {
    cleanup();
  }
}
