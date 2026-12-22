/**
 * Ephemeral Chat Image Upload Helper
 * STRICTLY restricted to allowed ephemeral chat rooms ('live-traffic', 'weather').
 * Do NOT import into non-chat, listing, or profile components.
 */
import { auth } from '../lib/firebase';
import { compressImageToWebP } from './compressImage';

export const ALLOWED_CHAT_MEDIA_ROOMS = new Set<string>(['live-traffic', 'weather']);

export type AllowedChatMediaRoom = 'live-traffic' | 'weather';

export function isAllowedChatMediaRoom(roomId?: string | null): roomId is AllowedChatMediaRoom {
  if (!roomId || typeof roomId !== 'string') return false;
  return ALLOWED_CHAT_MEDIA_ROOMS.has(roomId.trim());
}

export interface UploadChatImageResult {
  publicUrl: string;
  viewerUrl: string;
  expiresInSeconds: number;
}

export class ChatImageUploadError extends Error {
  public readonly status: number;
  public readonly retryAfterSeconds?: number;

  constructor(message: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ChatImageUploadError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to read compressed image data.'));
        return;
      }
      const cleaned = result.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      resolve(cleaned);
    };
    reader.onerror = () => reject(new Error('Failed to convert compressed image to base64.'));
    reader.readAsDataURL(blob);
  });
}

export async function uploadChatImage(
  file: File,
  roomId: string,
  options?: { name?: string }
): Promise<UploadChatImageResult> {
  if (!isAllowedChatMediaRoom(roomId)) {
    throw new ChatImageUploadError(
      'Image uploads are restricted to live-traffic and weather rooms only.',
      403
    );
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new ChatImageUploadError(
      'Please sign in to upload photos in live chat rooms.',
      401
    );
  }

  const idToken = await currentUser.getIdToken();
  const webpBlob = await compressImageToWebP(file, { maxWidth: 800, quality: 0.7 });
  const imageBase64 = await blobToBase64(webpBlob);

  const safeName =
    (options?.name || file.name.replace(/\.[^.]+$/, '') || `chat_${roomId}`)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 60);

  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      purpose: 'chat-media',
      roomId,
      imageBase64,
      name: safeName,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    publicUrl?: string;
    viewerUrl?: string;
    expiresInSeconds?: number;
    error?: string;
    retryAfterSeconds?: number;
  };

  if (!response.ok) {
    if (response.status === 401) {
      throw new ChatImageUploadError(
        payload.error || 'Please sign in again to upload photos.',
        401
      );
    }
    if (response.status === 429) {
      const waitSecs =
        typeof payload.retryAfterSeconds === 'number' && payload.retryAfterSeconds > 0
          ? payload.retryAfterSeconds
          : 300;
      throw new ChatImageUploadError(
        payload.error || `Please wait ${waitSecs}s before uploading another photo.`,
        429,
        waitSecs
      );
    }
    if (response.status === 413) {
      throw new ChatImageUploadError(
        payload.error || 'Compressed image is still too large to upload.',
        413
      );
    }
    if (response.status === 403) {
      throw new ChatImageUploadError(
        payload.error || 'Photo uploads are not allowed in this room.',
        403
      );
    }
    throw new ChatImageUploadError(
      payload.error || `Image upload failed (HTTP ${response.status}).`,
      response.status
    );
  }

  if (!payload.publicUrl) {
    throw new ChatImageUploadError('Upload succeeded without returning an image URL.', 502);
  }

  return {
    publicUrl: payload.publicUrl,
    viewerUrl: payload.viewerUrl || payload.publicUrl,
    expiresInSeconds:
      typeof payload.expiresInSeconds === 'number' ? payload.expiresInSeconds : 172_800,
  };
}
