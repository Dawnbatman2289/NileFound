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

const PHOTO_SLOT_NAMES = ['photo.jpg', 'photo_1.jpg', 'photo_2.jpg'] as const;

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
  const metadata = {
    contentType: 'image/jpeg',
    cacheControl: 'private, max-age=3600',
    customMetadata: { authorId },
  };
  const uploadedPaths: string[] = [];

  try {
    const imageUrls: string[] = [];
    let thumbUrl: string | undefined;

    for (let i = 0; i < filesToUpload.length; i += 1) {
      const slotName = PHOTO_SLOT_NAMES[i];
      const photoPath = `items/${authorId}/${itemId}/${slotName}`;
      const photoRef = ref(storage, photoPath);
      await uploadBytes(photoRef, filesToUpload[i], metadata);
      uploadedPaths.push(photoPath);
      imageUrls.push(await getDownloadURL(photoRef));
    }

    const imageUrl = imageUrls[0];

    if (thumbFile) {
      const thumbPath = `items/${authorId}/${itemId}/thumb.jpg`;
      const thumbRef = ref(storage, thumbPath);
      await uploadBytes(thumbRef, thumbFile, metadata);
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
          ...PHOTO_SLOT_NAMES.map((name) => `items/${authorId}/${itemId}/${name}`),
          `items/${authorId}/${itemId}/thumb.jpg`,
        ]
      : []),
    `items/${itemId}/photo.jpg`,
    `items/${itemId}/thumb.jpg`,
  ];
  await cleanupStoragePaths(paths);
}
