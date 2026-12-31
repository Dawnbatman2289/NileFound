/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Client-side asynchronous Canvas image compression utility for NileFound.
 * Bounds target dimensions (<= 1024px) before allocating canvas memory, yields
 * between heavy operations to keep mobile UI responsive, and outputs compact
 * JPEG Blobs ready for Firebase Cloud Storage upload.
 */

export interface CompressionResult {
  file: File;
  thumbFile: File;
  previewUrl: string;
  originalSizeKb: number;
  compressedSizeKb: number;
  thumbSizeBytes: number;
  reductionPercentage: number;
}

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_CANVAS_BOUND = 1024;
export const MAX_STORAGE_PHOTO_BYTES = 100 * 1024;
export const MAX_STORAGE_THUMB_BYTES = 24 * 1024;
export const MAX_FIRESTORE_DATA_URL_CHARS = 135000;
export const MAX_THUMB_DATA_URL_CHARS = 4096;
export const FALLBACK_MEDIA_DOC_IDS = ['full', 'full_1', 'full_2'] as const;

const VALID_IMAGE_DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]{16,}$/;
const VALID_STORAGE_HTTPS_URL_RE =
  /^https:\/\/(?:firebasestorage\.googleapis\.com\/v0\/b\/kempt-coyote-nc70r\.(?:firebasestorage\.app|appspot\.com)\/o\/|storage\.googleapis\.com\/kempt-coyote-nc70r\.(?:firebasestorage\.app|appspot\.com)\/)[^\s]+$/i;
const VALID_BLOB_PREVIEW_URL_RE = /^blob:[^\s]+$/i;

export function isValidImageDataUrl(src?: string | null): src is string {
  return typeof src === 'string' && VALID_IMAGE_DATA_URL_RE.test(src.trim());
}

export function isValidStorageImageUrl(src?: string | null): src is string {
  return typeof src === 'string' && VALID_STORAGE_HTTPS_URL_RE.test(src.trim());
}

export function isValidDisplayImageUrl(src?: string | null): src is string {
  if (typeof src !== 'string') return false;
  const trimmed = src.trim();
  return (
    VALID_IMAGE_DATA_URL_RE.test(trimmed) ||
    VALID_STORAGE_HTTPS_URL_RE.test(trimmed) ||
    VALID_BLOB_PREVIEW_URL_RE.test(trimmed)
  );
}

export function isSupportedImageFile(file: { type: string; size: number }): boolean {
  return ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase()) && file.size > 0 && file.size <= MAX_UPLOAD_BYTES;
}

/**
 * Computes scaled width and height BEFORE creating a <canvas> so mobile browsers
 * never allocate full 12MP–48MP backing stores in memory.
 */
export function calculateScaledDimensions(
  origWidth: number,
  origHeight: number,
  maxBound = MAX_CANVAS_BOUND
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(origWidth));
  const safeH = Math.max(1, Math.round(origHeight));
  const clampedBound = Math.max(1, Math.min(Math.round(maxBound), MAX_CANVAS_BOUND));

  if (safeW <= clampedBound && safeH <= clampedBound) {
    return { width: safeW, height: safeH };
  }
  const scale = clampedBound / Math.max(safeW, safeH);
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

interface DecodedImageHandle {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function decodeImageOnce(file: File): Promise<DecodedImageHandle> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close(),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      release: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

let cachedPreferredMime: 'image/webp' | 'image/jpeg' | null = null;

async function encodeCanvasBlob(
  canvas: HTMLCanvasElement,
  mime: 'image/webp' | 'image/jpeg',
  quality: number
): Promise<Blob> {
  return await new Promise<Blob>((resolve, reject) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(
        (blob) => {
          if (blob && blob.size > 0) {
            resolve(blob);
            return;
          }
          reject(new Error(`Could not encode image to ${mime}.`));
        },
        mime,
        quality
      );
      return;
    }
    const dataUrl = canvas.toDataURL(mime, quality);
    const base64 = dataUrl.split(',')[1] || '';
    if (!base64) {
      reject(new Error(`Could not encode image to ${mime}.`));
      return;
    }
    const headerMime = dataUrl.startsWith('data:image/webp;') ? 'image/webp' : 'image/jpeg';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    resolve(new Blob([bytes], { type: headerMime }));
  });
}

async function resolvePreferredImageMime(): Promise<'image/webp' | 'image/jpeg'> {
  if (cachedPreferredMime) return cachedPreferredMime;
  if (typeof document === 'undefined') return 'image/jpeg';
  const probe = document.createElement('canvas');
  probe.width = 4;
  probe.height = 4;
  try {
    const blob = await encodeCanvasBlob(probe, 'image/webp', 0.72);
    cachedPreferredMime = blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  } catch {
    cachedPreferredMime = 'image/jpeg';
  } finally {
    probe.width = 0;
    probe.height = 0;
  }
  return cachedPreferredMime;
}

async function renderCanvasToEncodedBlob(
  source: CanvasImageSource,
  targetWidth: number,
  targetHeight: number,
  quality: number,
  mime: 'image/webp' | 'image/jpeg' = 'image/jpeg'
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize image compressor on this browser.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

    const blob = await encodeCanvasBlob(canvas, mime, quality);
    if (mime === 'image/webp' && blob.type !== 'image/webp') {
      return await encodeCanvasBlob(canvas, 'image/jpeg', quality);
    }
    return blob;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function renderCanvasToJpegBlob(
  source: CanvasImageSource,
  targetWidth: number,
  targetHeight: number,
  quality: number
): Promise<Blob> {
  return renderCanvasToEncodedBlob(source, targetWidth, targetHeight, quality, 'image/jpeg');
}

function extensionForMime(mime: string): 'webp' | 'jpg' {
  return mime === 'image/webp' ? 'webp' : 'jpg';
}

/** Rotates an image file 90 degrees clockwise and returns a freshly encoded File. */
export async function rotateImageFile90(file: File): Promise<File> {
  if (!isSupportedImageFile(file)) {
    throw new Error('Choose a JPEG, PNG, or WebP photo under 5MB.');
  }
  const decoded = await decodeImageOnce(file);
  try {
    const { width, height } = calculateScaledDimensions(decoded.width, decoded.height, MAX_CANVAS_BOUND);
    const canvas = document.createElement('canvas');
    // Swap canvas dimensions for 90-degree rotation.
    canvas.width = height;
    canvas.height = width;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not initialize image rotation on this browser.');
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(decoded.source, -width / 2, -height / 2, width, height);

      const targetMime = await resolvePreferredImageMime();
      const blob = await encodeCanvasBlob(canvas, targetMime, 0.78);
      const finalMime = blob.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
      return new File([blob], `${baseName}.${extensionForMime(finalMime)}`, { type: finalMime });
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    decoded.release();
  }
}

export async function compressImageFile(
  file: File,
  maxWidth = MAX_CANVAS_BOUND,
  initialQuality = 0.72,
  onProgress?: (percent: number) => void
): Promise<CompressionResult> {
  if (!isSupportedImageFile(file)) {
    throw new Error('Choose a JPEG, PNG, or WebP photo under 5MB.');
  }

  onProgress?.(10);
  const originalSizeKb = Math.round(file.size / 1024);
  const [decoded, preferredMime] = await Promise.all([
    decodeImageOnce(file),
    resolvePreferredImageMime(),
  ]);

  try {
    if (decoded.width <= 0 || decoded.height <= 0) {
      throw new Error('Selected image appears empty or corrupted. Choose a different photo.');
    }
    onProgress?.(30);
    await yieldToMainThread();

    const boundedMax = Math.min(maxWidth, MAX_CANVAS_BOUND);
    const fullAttempts = [
      { maxDim: boundedMax, quality: initialQuality },
      { maxDim: Math.min(boundedMax, 800), quality: 0.6 },
      { maxDim: Math.min(boundedMax, 600), quality: 0.46 },
    ];

    let fullBlob: Blob | null = null;
    for (const attempt of fullAttempts) {
      const { width, height } = calculateScaledDimensions(decoded.width, decoded.height, attempt.maxDim);
      const candidate = await renderCanvasToEncodedBlob(
        decoded.source,
        width,
        height,
        attempt.quality,
        preferredMime
      );
      fullBlob = candidate;
      if (candidate.size <= MAX_STORAGE_PHOTO_BYTES) {
        break;
      }
      await yieldToMainThread();
    }

    if (!fullBlob || fullBlob.size === 0 || fullBlob.size > MAX_STORAGE_PHOTO_BYTES * 2) {
      throw new Error('Photo could not be compressed under size limits. Try a smaller image.');
    }

    onProgress?.(65);
    await yieldToMainThread();

    const fullMime = fullBlob.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
    const compressedFile = new File([fullBlob], `${baseName}.${extensionForMime(fullMime)}`, { type: fullMime });

    const thumbAttempts = [
      { maxDim: 320, quality: 0.56 },
      { maxDim: 220, quality: 0.44 },
    ];
    let thumbBlob: Blob | null = null;
    for (const attempt of thumbAttempts) {
      const { width, height } = calculateScaledDimensions(decoded.width, decoded.height, attempt.maxDim);
      const candidate = await renderCanvasToEncodedBlob(
        decoded.source,
        width,
        height,
        attempt.quality,
        fullMime
      );
      thumbBlob = candidate;
      if (candidate.size <= MAX_STORAGE_THUMB_BYTES) {
        break;
      }
      await yieldToMainThread();
    }

    if (!thumbBlob || thumbBlob.size === 0) {
      throw new Error('Could not generate a compact feed thumbnail. Try a simpler image.');
    }

    const thumbMime = thumbBlob.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const thumbFile = new File([thumbBlob], `${baseName}-thumb.${extensionForMime(thumbMime)}`, { type: thumbMime });
    const previewUrl = URL.createObjectURL(compressedFile);
    onProgress?.(100);

    const compressedSizeKb = Math.max(1, Math.round(compressedFile.size / 1024));
    const reductionPercentage =
      originalSizeKb > 0
        ? Math.max(0, Math.round(((originalSizeKb - compressedSizeKb) / originalSizeKb) * 100))
        : 0;

    return {
      file: compressedFile,
      thumbFile,
      previewUrl,
      originalSizeKb,
      compressedSizeKb,
      thumbSizeBytes: thumbFile.size,
      reductionPercentage,
    };
  } finally {
    decoded.release();
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && isValidImageDataUrl(reader.result)) {
        resolve(reader.result);
      } else {
        reject(new Error('Could not encode photo for saving. Try a smaller image.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read photo data. Try selecting it again.'));
    reader.readAsDataURL(blob);
  });
}

async function encodeDataUrlWithinLimit(
  file: File,
  maxChars: number,
  attempts: Array<{ maxDim: number; quality: number }>
): Promise<string> {
  const direct = await blobToDataUrl(file);
  if (direct.length <= maxChars) {
    return direct;
  }

  const decoded = await decodeImageOnce(file);
  try {
    let last = direct;
    for (const attempt of attempts) {
      const { width, height } = calculateScaledDimensions(decoded.width, decoded.height, attempt.maxDim);
      const blob = await renderCanvasToJpegBlob(decoded.source, width, height, attempt.quality);
      last = await blobToDataUrl(blob);
      if (last.length <= maxChars) {
        return last;
      }
      await yieldToMainThread();
    }
    throw new Error('Photo too large to save right now. Try a smaller one or post without a photo.');
  } finally {
    decoded.release();
  }
}

export async function encodePhotoForFirestoreFallback(
  photoFile?: File,
  thumbFile?: File
): Promise<{ thumbUrl?: string; mediaDataUrl?: string }> {
  const { thumbUrl, mediaDataUrls } = await encodePhotosForFirestoreFallback(
    photoFile ? [photoFile] : [],
    thumbFile
  );
  return { thumbUrl, mediaDataUrl: mediaDataUrls[0] };
}

export async function encodePhotosForFirestoreFallback(
  photoFiles: File[],
  thumbFile?: File
): Promise<{ thumbUrl?: string; mediaDataUrls: string[] }> {
  const files = photoFiles.slice(0, FALLBACK_MEDIA_DOC_IDS.length);
  const mediaDataUrls: string[] = [];

  for (const file of files) {
    const encoded = await encodeDataUrlWithinLimit(file, MAX_FIRESTORE_DATA_URL_CHARS, [
      { maxDim: 800, quality: 0.56 },
      { maxDim: 640, quality: 0.48 },
      { maxDim: 480, quality: 0.42 },
      { maxDim: 360, quality: 0.36 },
    ]);
    mediaDataUrls.push(encoded);
  }

  const thumbSource = thumbFile || files[0];
  const thumbUrl = thumbSource
    ? await encodeDataUrlWithinLimit(thumbSource, MAX_THUMB_DATA_URL_CHARS, [
        { maxDim: 140, quality: 0.45 },
        { maxDim: 112, quality: 0.38 },
        { maxDim: 88, quality: 0.32 },
        { maxDim: 64, quality: 0.28 },
      ])
    : undefined;

  return { thumbUrl, mediaDataUrls };
}
