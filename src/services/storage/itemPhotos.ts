/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Firebase Cloud Storage upload and cleanup helpers for campus item photos.
 */

import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { app } from '../../lib/firebaseAuth.ts';

export interface UploadedItemPhotos {
  imageUrl?: string;
  imageUrls?: string[];
  thumbUrl?: string;
  uploadedPaths: string[];
}

const PHOTO_SLOT_BASES = ['photo', 'photo_1', 'photo_2'] as const;
const CLEANUP_EXTS = ['jpg', 'webp', 'png'] as const;

export function normalizeUploadMime(mimeType: string): 'image/jpeg' | 'image/png' | 'image/webp' {
  const lower = mimeType.trim().toLowerCase();
  if (lower === 'image/webp') return 'image/webp';
  if (lower === 'image/png') return 'image/png';
  return 'image/jpeg';
}

function resolveUploadExt(mimeType: string): 'jpg' | 'png' | 'webp' {
  const normalized = normalizeUploadMime(mimeType);
  if (normalized === 'image/webp') return 'webp';
  if (normalized === 'image/png') return 'png';
  return 'jpg';
}

function isObjectNotFoundError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  return code === 'storage/object-not-found';
}

const STORAGE_UNAVAILABLE_CODES = new Set([
  'storage/unknown',
  'storage/bucket-not-found',
  'storage/project-not-found',
  'storage/retry-limit-exceeded',
]);

export function isStorageUnavailableError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  if (STORAGE_UNAVAILABLE_CODES.has(code)) return true;
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    msg.includes('storage/unknown') ||
    msg.includes('storage/bucket-not-found') ||
    msg.includes('storage/project-not-found') ||
    msg.includes('storage/retry-limit-exceeded')
  );
}

export async function uploadItemPhotosToStorage(params: {
  itemId: string;
  authorId: string;
  photoFile?: File;
  photoFiles?: File[];
  thumbFile?: File;
}): Promise<UploadedItemPhotos> {
  const { itemId, authorId, photoFile, photoFiles, thumbFile } = params;
  const filesToUpload = (photoFiles && photoFiles.length > 0 ? photoFiles : photoFile ? [photoFile] : []).slice(0, 3);
  if (filesToUpload.length === 0 && !thumbFile) {
    return { uploadedPaths: [] };
  }

  const storage = getStorage(app);
  const uploadedPaths: string[] = [];

  try {
    const imageUrls: string[] = [];
    let thumbUrl: string | undefined;

    for (let i = 0; i < filesToUpload.length; i += 1) {
      const file = filesToUpload[i];
      const contentType = normalizeUploadMime(file.type);
      const slotName = `${PHOTO_SLOT_BASES[i]}.${resolveUploadExt(contentType)}`;
      const photoPath = `items/${authorId}/${itemId}/${slotName}`;
      const photoRef = ref(storage, photoPath);
      await uploadBytes(photoRef, file, {
        contentType,
        cacheControl: 'private, max-age=604800',
        customMetadata: { authorId },
      });
      uploadedPaths.push(photoPath);
      imageUrls.push(await getDownloadURL(photoRef));
    }

    const imageUrl = imageUrls[0];

    if (thumbFile) {
      const thumbContentType = normalizeUploadMime(thumbFile.type);
      const thumbPath = `items/${authorId}/${itemId}/thumb.${resolveUploadExt(thumbContentType)}`;
      const thumbRef = ref(storage, thumbPath);
      await uploadBytes(thumbRef, thumbFile, {
        contentType: thumbContentType,
        cacheControl: 'private, max-age=604800',
        customMetadata: { authorId },
      });
      uploadedPaths.push(thumbPath);
      thumbUrl = await getDownloadURL(thumbRef);
    } else if (imageUrl) {
      thumbUrl = imageUrl;
    }

    return {
      imageUrl,
      imageUrls: imageUrls.length > 0 ? imageUrls : undefined,
      thumbUrl,
      uploadedPaths,
    };
  } catch (error) {
    if (uploadedPaths.length > 0) {
      await cleanupStoragePaths(uploadedPaths);
    }
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    const wrapped = new Error(
      error instanceof Error && error.message
        ? `Could not upload item photo: ${error.message}`
        : 'Could not upload item photo to campus storage. Check your connection and try again.'
    ) as Error & { code?: string };
    if (code) {
      wrapped.code = code;
    }
    throw wrapped;
  }
}

export async function cleanupStoragePaths(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const storage = getStorage(app);
  await Promise.allSettled(
    paths.map(async (path) => {
      try {
        await deleteObject(ref(storage, path));
      } catch (err) {
        if (!isObjectNotFoundError(err)) {
          console.warn(`[NileFound] Storage cleanup skipped for ${path}:`, err);
        }
      }
    })
  );
}

export async function deleteItemPhotosFromStorage(itemId: string, authorId?: string): Promise<void> {
  const paths = [
    ...(authorId
      ? [
          ...PHOTO_SLOT_BASES.flatMap((base) =>
            CLEANUP_EXTS.map((ext) => `items/${authorId}/${itemId}/${base}.${ext}`)
          ),
          ...CLEANUP_EXTS.map((ext) => `items/${authorId}/${itemId}/thumb.${ext}`),
        ]
      : []),
    `items/${itemId}/photo.jpg`,
    `items/${itemId}/thumb.jpg`,
  ];
  await cleanupStoragePaths(paths);
}
