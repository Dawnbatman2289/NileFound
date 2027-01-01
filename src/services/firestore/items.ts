/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Firestore item queries, reporting writes, custody updates, and deletion.
 */

import {
  collection, doc, getDoc, getDocs, getCountFromServer, setDoc, updateDoc, onSnapshot,
  query, orderBy, where, limit, startAfter, writeBatch, serverTimestamp, deleteField,
  Query, QueryDocumentSnapshot, DocumentData, Unsubscribe,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../../lib/firebase.ts';
import {
  CampusItem,
  CampusStats,
  DESK_HOLDING_LOCATIONS,
  ItemCategory,
  ItemType,
  User,
  UserRole,
} from '../../types/index.ts';
import { canUserModerate } from '../../utils/admin.ts';
import { normalizeNileEmail, resolveDisplayName } from '../../utils/authValidation.ts';
import { normalizeCustomLocation } from '../../config/locations.ts';
import { reportError } from '../../components/ErrorBoundary.tsx';
import {
  AUDIT_LOGS,
  ITEMS,
  CLAIMS,
  STATS,
  ITEMS_PAGE_SIZE,
  CampusAuditCounts,
  ItemPage,
  ItemPrivateDetails,
  assertFirestoreReady,
  mapDocToCampusItem,
  toIsoString,
  withOfflineRetry,
} from './helpers.ts';
import { fetchUserRole } from './roles.ts';
import {
  encodePhotosForFirestoreFallback,
  FALLBACK_MEDIA_DOC_IDS,
  isValidStorageImageUrl,
} from '../../utils/imageCompressor.ts';
import { planItemDeleteBatches } from '../../utils/claimDecision.ts';
import { getSanitizedPublicTitle } from '../../utils/shareLinks.ts';
import { sanitizeAuditSummary } from './auditLogs.ts';

export {
  createOfficerItemWithIntake,
  fetchItemIntake,
  saveItemIntake,
  editDeskItemWithAudit,
  recordDirectHandover,
  type OfficerIntakeFields,
  type CreateOfficerItemParams,
  type CreateOfficerItemResult,
  type DeskItemSafeEditParams,
  type DirectHandoverParams,
} from './intake.ts';

const PUBLIC_PREVIEWS = 'publicPreviews';
const ACTIVE_CUSTODY_STATUSES = ['open', 'claim_requested', 'verified'] as const;
const COUNT_CAP = 50;

export interface PublicItemPreview {
  itemId: string;
  type: ItemType;
  category: ItemCategory;
  title: string;
  location: string;
  status: CampusItem['status'];
  holdingLocation: CampusItem['holdingLocation'];
  createdAt: string;
  updatedAt: string;
}

export async function fetchPublicPreviewById(itemId: string): Promise<PublicItemPreview | null> {
  try {
    assertFirestoreReady();
    const snap = await withOfflineRetry(() => getDoc(doc(db, PUBLIC_PREVIEWS, itemId)));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      itemId: d.itemId || snap.id,
      type: d.type === 'found' ? 'found' : 'lost',
      category: d.category || 'other',
      title: d.title || 'Campus Notice',
      location: d.location || 'Nile University Campus',
      status: d.status || 'open',
      holdingLocation: d.holdingLocation || 'finder_holding',
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    };
  } catch (error) {
    reportError(`fetchPublicPreviewById(${itemId})`, error);
    return null;
  }
}

export async function fetchItemById(itemId: string): Promise<CampusItem | null> {
  try {
    assertFirestoreReady();
    const snap = await withOfflineRetry(() => getDoc(doc(db, ITEMS, itemId)));
    if (!snap.exists()) return null;
    return mapDocToCampusItem(snap);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${ITEMS}/${itemId}`);
  }
}

export async function fetchUserAuthoredItems(authorId: string, maxResults = 50): Promise<CampusItem[]> {
  if (!authorId) return [];
  try {
    assertFirestoreReady();
    const safeLimit = Math.min(Math.max(1, maxResults), 50);
    const q = query(
      collection(db, ITEMS),
      where('authorId', '==', authorId),
      orderBy('createdAt', 'desc'),
      limit(safeLimit)
    );
    const snap = await withOfflineRetry(() => getDocs(q));
    return snap.docs.map(mapDocToCampusItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ITEMS);
  }
}

export async function fetchItemsByIds(itemIds: string[]): Promise<CampusItem[]> {
  const uniqueIds = Array.from(new Set(itemIds.filter(Boolean))).slice(0, 50);
  if (uniqueIds.length === 0) return [];
  try {
    assertFirestoreReady();
    const results = await Promise.allSettled(
      uniqueIds.map((id) => withOfflineRetry(() => getDoc(doc(db, ITEMS, id))))
    );
    const items: CampusItem[] = [];
    for (const res of results) {
      if (res.status === 'fulfilled' && res.value.exists()) {
        items.push(mapDocToCampusItem(res.value));
      }
    }
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, ITEMS);
  }
}

function isIgnorablePreviewSyncError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return code === 'not-found' || msg.includes('not-found') || msg.includes('No document to update');
}

export async function syncPublicPreviewStatus(
  itemId: string,
  status: CampusItem['status']
): Promise<void> {
  if (!itemId || !db) return;
  try {
    await updateDoc(doc(db, PUBLIC_PREVIEWS, itemId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // Legacy items may lack a publicPreview doc; surface all other failures for diagnostics.
    if (!isIgnorablePreviewSyncError(error)) {
      reportError(`syncPublicPreviewStatus(${itemId})`, error);
    }
  }
}

let storageUnavailableForSession = false;

export function subscribeToRealtimeItems(
  pageLimit: number,
  onSuccess: (items: CampusItem[], hasMore: boolean, lastDoc?: QueryDocumentSnapshot<DocumentData>) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!db) {
    onError?.(new Error('Firestore service is unavailable right now.'));
    return () => {};
  }
  const safeLimit = Math.min(Math.max(1, pageLimit), 49);
  try {
    const q = query(collection(db, ITEMS), orderBy('createdAt', 'desc'), limit(safeLimit + 1));
    return onSnapshot(
      q,
      (snapshot) => {
        const hasMore = snapshot.docs.length > safeLimit;
        const pageDocs = snapshot.docs.slice(0, safeLimit);
        onSuccess(pageDocs.map(mapDocToCampusItem), hasMore, hasMore ? pageDocs.at(-1) : undefined);
      },
      (error) => {
        reportError('subscribeToRealtimeItems', error);
        onError?.(error);
      }
    );
  } catch (error) {
    reportError('subscribeToRealtimeItems(init)', error);
    onError?.(error instanceof Error ? error : new Error('Could not start items feed listener.'));
    return () => {};
  }
}

export async function fetchItemsPage(cursor?: QueryDocumentSnapshot<DocumentData>): Promise<ItemPage> {
  try {
    assertFirestoreReady();
    const q = query(
      collection(db, ITEMS),
      orderBy('createdAt', 'desc'),
      limit(ITEMS_PAGE_SIZE + 1),
      ...(cursor ? [startAfter(cursor)] : [])
    );
    const snapshot = await withOfflineRetry(() => getDocs(q));
    const hasMore = snapshot.docs.length > ITEMS_PAGE_SIZE;
    const pageDocs = snapshot.docs.slice(0, ITEMS_PAGE_SIZE);
    return {
      items: pageDocs.map(mapDocToCampusItem),
      nextCursor: hasMore ? pageDocs.at(-1) : undefined,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ITEMS);
  }
}

export async function fetchActiveCustodyItems(maxResults = 50): Promise<CampusItem[]> {
  try {
    assertFirestoreReady();
    const safeLimit = Math.min(Math.max(1, maxResults), COUNT_CAP);
    const q = query(
      collection(db, ITEMS),
      where('holdingLocation', 'in', [...DESK_HOLDING_LOCATIONS]),
      where('status', 'in', [...ACTIVE_CUSTODY_STATUSES]),
      orderBy('createdAt', 'desc'),
      limit(safeLimit)
    );
    const snapshot = await withOfflineRetry(() => getDocs(q));
    return snapshot.docs.map(mapDocToCampusItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ITEMS);
  }
}

export async function fetchMatchCandidatesFromFirestore(
  targetType: ItemType,
  category: ItemCategory,
  maxResults = 20
): Promise<CampusItem[]> {
  try {
    assertFirestoreReady();
    const safeLimit = Math.min(Math.max(1, maxResults), COUNT_CAP);
    const q = query(
      collection(db, ITEMS),
      where('type', '==', targetType),
      where('category', '==', category),
      where('status', '==', 'open'),
      orderBy('createdAt', 'desc'),
      limit(safeLimit)
    );
    const snapshot = await withOfflineRetry(() => getDocs(q));
    return snapshot.docs.map(mapDocToCampusItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ITEMS);
  }
}

export async function fetchItemFullPhotos(
  itemId: string,
  lowDataMode = false,
  existingImageUrls?: string[],
  existingImageUrl?: string,
  mediaCount?: number
): Promise<string[]> {
  if (lowDataMode) return [];
  const validStorageList = (existingImageUrls ?? [])
    .filter((u) => isValidStorageImageUrl(u))
    .slice(0, FALLBACK_MEDIA_DOC_IDS.length);
  if (validStorageList.length > 0) {
    return validStorageList;
  }
  if (existingImageUrl && isValidStorageImageUrl(existingImageUrl)) {
    return [existingImageUrl];
  }

  const slotCount = Math.min(FALLBACK_MEDIA_DOC_IDS.length, Math.max(1, mediaCount || 1));
  const slots = FALLBACK_MEDIA_DOC_IDS.slice(0, slotCount);
  try {
    const snaps = await Promise.all(
      slots.map((slotId) => withOfflineRetry(() => getDoc(doc(db, ITEMS, itemId, 'media', slotId))))
    );
    const urls: string[] = [];
    for (const snap of snaps) {
      if (snap.exists()) {
        const dataUrl = snap.data().dataUrl;
        if (typeof dataUrl === 'string' && dataUrl.length > 0) {
          urls.push(dataUrl);
        }
      }
    }
    return urls;
  } catch (error) {
    reportError(`fetchItemFullPhotos(${itemId})`, error);
    throw new Error('Could not load full photo. Check your connection and try again.');
  }
}

export async function fetchItemFullPhoto(
  itemId: string,
  lowDataMode = false,
  existingImageUrl?: string
): Promise<string | null> {
  const photos = await fetchItemFullPhotos(itemId, lowDataMode, undefined, existingImageUrl, 1);
  return photos[0] ?? null;
}

export interface SavedItemResult {
  id: string;
  imageUrl?: string;
  imageUrls?: string[];
  thumbUrl?: string;
  mediaCount?: number;
}

export async function saveItemToFirestore(item: CampusItem, user?: User | null): Promise<SavedItemResult> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !fbUser.email) {
    throw new Error('You must be signed in with a verified Nile account to report an item.');
  }

  const uid = fbUser.uid;
  const email = normalizeNileEmail(fbUser.email);
  const name = resolveDisplayName(fbUser.displayName, email);
  const isStudentId = item.category === 'student_id';
  const resolvedHoldingLocation = isStudentId && item.type === 'found' ? 'security_main_gate' : item.holdingLocation;
  const isDeskFound = item.type === 'found' && resolvedHoldingLocation !== 'finder_holding';
  const isPrivilegedOfficer = canUserModerate(user);
  const resolvedCustodyStatus: CampusItem['custodyStatus'] =
    isDeskFound && !isPrivilegedOfficer ? 'awaiting_dropoff' : 'confirmed';

  const itemRef = doc(collection(db, ITEMS));
  const photoFilesToUpload = (
    item.photoFiles && item.photoFiles.length > 0
      ? item.photoFiles
      : item.photoFile
        ? [item.photoFile]
        : []
  ).slice(0, FALLBACK_MEDIA_DOC_IDS.length);

  let uploaded: {
    imageUrl?: string;
    imageUrls?: string[];
    thumbUrl?: string;
    mediaDataUrls: string[];
    uploadedPaths: string[];
  } = {
    imageUrl: !isStudentId && isValidStorageImageUrl(item.imageUrl) ? item.imageUrl : undefined,
    imageUrls:
      !isStudentId && Array.isArray(item.imageUrls)
        ? item.imageUrls.filter((u) => isValidStorageImageUrl(u)).slice(0, 3)
        : undefined,
    thumbUrl: !isStudentId && isValidStorageImageUrl(item.thumbUrl) ? item.thumbUrl : undefined,
    mediaDataUrls: [],
    uploadedPaths: [],
  };

  if (!isStudentId && (photoFilesToUpload.length > 0 || item.thumbFile)) {
    const saveFallback = async () => {
      // Save up to 3 compressed photos in separate lazy-loaded media subdocs (full, full_1, full_2)
      // so feed list docs remain lightweight while all 3 photos work on Firebase Starter Tier.
      const fallback = await encodePhotosForFirestoreFallback(photoFilesToUpload, item.thumbFile);
      return {
        imageUrl: undefined,
        imageUrls: undefined,
        thumbUrl: fallback.thumbUrl,
        mediaDataUrls: fallback.mediaDataUrls,
        uploadedPaths: [] as string[],
      };
    };

    if (storageUnavailableForSession) {
      uploaded = await saveFallback();
    } else {
      const storageMod = await import('../storage/itemPhotos.ts');
      try {
        const res = await storageMod.uploadItemPhotosToStorage({
          itemId: itemRef.id,
          authorId: uid,
          photoFiles: photoFilesToUpload,
          thumbFile: item.thumbFile,
        });
        uploaded = { ...res, mediaDataUrls: [] };
      } catch (uploadError: unknown) {
        if (!storageMod.isStorageUnavailableError(uploadError)) {
          throw uploadError;
        }
        storageUnavailableForSession = true;
        console.warn('[NileFound] Cloud Storage unavailable; saving compressed photos in Firestore:', uploadError);
        uploaded = await saveFallback();
      }
    }
  }

  const safeTitle =
    isStudentId && item.type === 'found'
      ? 'A student ID card was found'
      : item.title.replace(/@/g, '').trim().slice(0, 100);
  const safeLocation = normalizeCustomLocation(item.location).replace(/@/g, '').trim().slice(0, 100);
  const safeBrand = item.brand ? item.brand.replace(/@/g, '').trim().slice(0, 40) : '';
  const safeColor = item.color ? item.color.replace(/@/g, '').trim().slice(0, 32) : '';
  const safeRefCode = item.refCode
    ? item.refCode.trim().toUpperCase().replace(/[^A-Z0-9-]+/g, '').slice(0, 24)
    : '';

  const payload: Record<string, unknown> = {
    title: safeTitle,
    type: item.type,
    category: item.category,
    description: item.description.trim().slice(0, 1000),
    location: safeLocation,
    dateLostOrFound: item.dateLostOrFound.slice(0, 40),
    status: 'open',
    holdingLocation: resolvedHoldingLocation,
    custodyStatus: resolvedCustodyStatus,
    authorId: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...(safeRefCode && isPrivilegedOfficer ? { refCode: safeRefCode } : {}),
    ...(item.intakeChannel && (item.intakeChannel === 'student_post' || isPrivilegedOfficer)
      ? { intakeChannel: item.intakeChannel }
      : {}),
    ...(safeBrand ? { brand: safeBrand } : {}),
    ...(safeColor ? { color: safeColor } : {}),
    ...(item.locationDetails?.trim() && { locationDetails: item.locationDetails.trim().slice(0, 160) }),
    ...(!isStudentId && uploaded.thumbUrl && { thumbUrl: uploaded.thumbUrl }),
    ...(!isStudentId && uploaded.imageUrl && { imageUrl: uploaded.imageUrl }),
    ...(!isStudentId && uploaded.imageUrls && uploaded.imageUrls.length > 0 && { imageUrls: uploaded.imageUrls }),
    ...(!isStudentId && uploaded.mediaDataUrls.length > 0 && { mediaCount: uploaded.mediaDataUrls.length }),
    ...(item.verificationQuestion?.trim() && { verificationQuestion: item.verificationQuestion.trim().slice(0, 300) }),
    ...((isStudentId || item.isSensitiveId !== undefined) && { isSensitiveId: isStudentId ? true : item.isSensitiveId }),
  };

  try {
    const batch = writeBatch(db);
    batch.set(itemRef, payload);
    batch.set(doc(db, PUBLIC_PREVIEWS, itemRef.id), {
      itemId: itemRef.id,
      type: item.type,
      category: item.category,
      title: getSanitizedPublicTitle({
        title: safeTitle,
        type: item.type,
        category: item.category,
      }),
      location: safeLocation,
      status: 'open',
      holdingLocation: resolvedHoldingLocation,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, ITEMS, itemRef.id, 'private', 'details'), {
      itemId: itemRef.id,
      authorId: uid,
      authorName: name.slice(0, 100),
      authorEmail: email.slice(0, 100),
      createdAt: serverTimestamp(),
    });
    if (!isStudentId && uploaded.mediaDataUrls.length > 0) {
      uploaded.mediaDataUrls.forEach((dataUrl, idx) => {
        const slotId = FALLBACK_MEDIA_DOC_IDS[idx];
        if (!slotId) return;
        batch.set(doc(db, ITEMS, itemRef.id, 'media', slotId), {
          itemId: itemRef.id,
          authorId: uid,
          dataUrl,
          createdAt: serverTimestamp(),
        });
      });
    }
    if (item.verificationAnswer && item.type === 'found') {
      batch.set(doc(db, ITEMS, itemRef.id, 'secrets', 'verification'), {
        itemId: itemRef.id,
        authorId: uid,
        expectedAnswer: item.verificationAnswer.slice(0, 500),
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return {
      id: itemRef.id,
      imageUrl: uploaded.imageUrl,
      imageUrls: uploaded.imageUrls,
      thumbUrl: uploaded.thumbUrl,
      mediaCount: uploaded.mediaDataUrls.length > 0 ? uploaded.mediaDataUrls.length : undefined,
    };
  } catch (error) {
    if (uploaded.uploadedPaths.length > 0) {
      const { cleanupStoragePaths } = await import('../storage/itemPhotos.ts');
      await cleanupStoragePaths(uploaded.uploadedPaths);
    }
    handleFirestoreError(error, OperationType.CREATE, ITEMS);
  }
}

export async function fetchItemPrivateDetails(itemId: string): Promise<ItemPrivateDetails> {
  try {
    const [privateResult, secretResult] = await Promise.allSettled([
      withOfflineRetry(() => getDoc(doc(db, ITEMS, itemId, 'private', 'details'))),
      withOfflineRetry(() => getDoc(doc(db, ITEMS, itemId, 'secrets', 'verification'))),
    ]);

    if (privateResult.status === 'rejected') {
      throw privateResult.reason;
    }

    if (secretResult.status === 'rejected') {
      const err = secretResult.reason;
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (!code.includes('permission-denied')) {
        throw err;
      }
    }

    const privateSnap = privateResult.value;
    const secretSnap = secretResult.status === 'fulfilled' ? secretResult.value : null;

    return {
      authorName: privateSnap.exists() ? privateSnap.data().authorName : undefined,
      authorEmail: privateSnap.exists() ? privateSnap.data().authorEmail : undefined,
      expectedAnswer: secretSnap?.exists() ? secretSnap.data().expectedAnswer : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${ITEMS}/${itemId}/private`);
  }
}

export async function fetchApprovedHandoverContact(itemId: string): Promise<{ authorName?: string; authorEmail?: string } | null> {
  try {
    const snap = await withOfflineRetry(() => getDoc(doc(db, ITEMS, itemId, 'private', 'details')));
    if (!snap.exists()) return null;
    return {
      authorName: snap.data().authorName,
      authorEmail: snap.data().authorEmail,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${ITEMS}/${itemId}/private/details`);
  }
}

export async function updateItemStatusInFirestore(itemId: string, status: CampusItem['status']): Promise<void> {
  try {
    assertFirestoreReady();
    await updateDoc(doc(db, ITEMS, itemId), { status, updatedAt: serverTimestamp() });
    await updateDoc(doc(db, PUBLIC_PREVIEWS, itemId), { status, updatedAt: serverTimestamp() }).catch((err) => {
      if (!isIgnorablePreviewSyncError(err)) {
        reportError(`updateItemStatusInFirestore preview sync(${itemId})`, err);
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ITEMS}/${itemId}`);
  }
}

export interface EditableItemDetails {
  title: string;
  description: string;
  location: string;
  locationDetails?: string;
  dateLostOrFound?: string;
  brand?: string;
  color?: string;
}

export async function updateItemDetailsInFirestore(
  itemId: string,
  updates: EditableItemDetails,
  meta?: { type: ItemType; category: ItemCategory }
): Promise<EditableItemDetails> {
  const cleanTitle = updates.title.replace(/@/g, '').trim().slice(0, 100);
  if (cleanTitle.length < 2) {
    throw new Error('Item title must be at least 2 characters.');
  }
  const cleanDescription = updates.description.trim().slice(0, 1000);
  const cleanLocation = normalizeCustomLocation(updates.location).replace(/@/g, '').trim().slice(0, 100);
  if (cleanLocation.length < 2) {
    throw new Error('Campus location must be at least 2 characters.');
  }
  const cleanLocationDetails = updates.locationDetails?.trim().slice(0, 160) || '';
  const cleanDate = updates.dateLostOrFound?.trim().slice(0, 40) || '';
  const cleanBrand = updates.brand !== undefined ? updates.brand.replace(/@/g, '').trim().slice(0, 40) : undefined;
  const cleanColor = updates.color !== undefined ? updates.color.replace(/@/g, '').trim().slice(0, 32) : undefined;

  const payload: Record<string, unknown> = {
    title: cleanTitle,
    description: cleanDescription,
    location: cleanLocation,
    locationDetails: cleanLocationDetails ? cleanLocationDetails : deleteField(),
    ...(cleanDate ? { dateLostOrFound: cleanDate } : {}),
    ...(cleanBrand !== undefined ? { brand: cleanBrand.length >= 1 ? cleanBrand : deleteField() } : {}),
    ...(cleanColor !== undefined ? { color: cleanColor.length >= 1 ? cleanColor : deleteField() } : {}),
    updatedAt: serverTimestamp(),
  };

  try {
    assertFirestoreReady();
    await updateDoc(doc(db, ITEMS, itemId), payload);
    const publicTitle = meta
      ? getSanitizedPublicTitle({ title: cleanTitle, type: meta.type, category: meta.category })
      : cleanTitle;
    await updateDoc(doc(db, PUBLIC_PREVIEWS, itemId), {
      ...(meta?.category === 'student_id' ? {} : { title: publicTitle }),
      location: cleanLocation,
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      if (!isIgnorablePreviewSyncError(err)) {
        reportError(`updateItemDetailsInFirestore preview sync(${itemId})`, err);
      }
    });
    return {
      title: cleanTitle,
      description: cleanDescription,
      location: cleanLocation,
      locationDetails: cleanLocationDetails || undefined,
      ...(cleanDate ? { dateLostOrFound: cleanDate } : {}),
      ...(cleanBrand !== undefined ? { brand: cleanBrand || undefined } : {}),
      ...(cleanColor !== undefined ? { color: cleanColor || undefined } : {}),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ITEMS}/${itemId}`);
  }
}

export async function confirmItemCustodyInFirestore(itemId: string): Promise<void> {
  try {
    assertFirestoreReady();
    await updateDoc(doc(db, ITEMS, itemId), { custodyStatus: 'confirmed', updatedAt: serverTimestamp() });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ITEMS}/${itemId}`);
  }
}

export async function expireItemsInFirestore(itemIds: string[]): Promise<void> {
  if (itemIds.length === 0) return;
  try {
    assertFirestoreReady();
    for (let i = 0; i < itemIds.length; i += 450) {
      const batch = writeBatch(db);
      itemIds.slice(i, i + 450).forEach((id) => {
        batch.update(doc(db, ITEMS, id), { status: 'expired', updatedAt: serverTimestamp() });
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, ITEMS);
  }
}

/**
 * Admin-only batch expiry that also appends an immutable `items_expired` audit log entry.
 */
export async function expireItemsBatchWithAudit(
  itemIds: string[],
  actorRole: UserRole = 'admin',
  summary?: string
): Promise<number> {
  if (itemIds.length === 0) return 0;
  const uid = auth.currentUser?.uid;
  try {
    assertFirestoreReady();
    const todayKey = new Date().toISOString().slice(0, 10).replace(/-/g, '_');
    const uniqueIds = Array.from(new Set(itemIds.filter(Boolean)));
    for (let i = 0; i < uniqueIds.length; i += 449) {
      const chunk = uniqueIds.slice(i, i + 449);
      const batch = writeBatch(db);
      chunk.forEach((id) => {
        batch.update(doc(db, ITEMS, id), { status: 'expired', updatedAt: serverTimestamp() });
      });
      if (i === 0 && uid) {
        const suffix = Math.random().toString(36).slice(2, 6);
        batch.set(doc(db, AUDIT_LOGS, `items_expired_${todayKey}_${suffix}`), {
          action: 'items_expired',
          actorId: uid,
          actorRole,
          targetType: 'item',
          targetId: `batch_${todayKey}`,
          summary: sanitizeAuditSummary(summary || `Expired ${uniqueIds.length} inactive campus notices.`),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    return uniqueIds.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, ITEMS);
  }
}

export interface FetchCampusAuditCountsOptions {
  isAdmin?: boolean;
  isSecurity?: boolean;
}

/**
 * Fetches capped (limit 50) server counts matching firestore.rules `request.query.limit <= 50`.
 * Excludes `returned` and `expired` from active custody / awaiting drop-off counts.
 * Marks `isCapped[metric] = true` when a count hits 50 so UI can show "50+" honestly.
 */
export async function fetchCampusAuditCounts(
  options: FetchCampusAuditCountsOptions = {}
): Promise<CampusAuditCounts> {
  const isSecurityOnly = Boolean(options.isSecurity && !options.isAdmin);
  try {
    const [totalSnap, foundSnap, foundRetSnap, totalRetSnap, custodySnap, awaitingCustodySnap, pendingSnap] =
      await withOfflineRetry(() =>
        Promise.all([
          getCountFromServer(query(collection(db, ITEMS), limit(COUNT_CAP))),
          getCountFromServer(query(collection(db, ITEMS), where('type', '==', 'found'), limit(COUNT_CAP))),
          getCountFromServer(
            query(collection(db, ITEMS), where('type', '==', 'found'), where('status', '==', 'returned'), limit(COUNT_CAP))
          ),
          getCountFromServer(query(collection(db, ITEMS), where('status', '==', 'returned'), limit(COUNT_CAP))),
          getCountFromServer(
            query(
              collection(db, ITEMS),
              where('holdingLocation', 'in', [...DESK_HOLDING_LOCATIONS]),
              where('status', 'in', [...ACTIVE_CUSTODY_STATUSES]),
              limit(COUNT_CAP)
            )
          ),
          // Uses composite index (status ASC, custodyStatus ASC); only found desk items ever set awaiting_dropoff.
          getCountFromServer(
            query(
              collection(db, ITEMS),
              where('custodyStatus', '==', 'awaiting_dropoff'),
              where('status', 'in', [...ACTIVE_CUSTODY_STATUSES]),
              limit(COUNT_CAP)
            )
          ),
          isSecurityOnly
            ? getCountFromServer(
                query(
                  collection(db, CLAIMS),
                  where('holdingLocation', 'in', [...DESK_HOLDING_LOCATIONS]),
                  where('status', '==', 'pending'),
                  limit(COUNT_CAP)
                )
              )
            : getCountFromServer(query(collection(db, CLAIMS), where('status', '==', 'pending'), limit(COUNT_CAP))),
        ])
      );

    const totalItems = totalSnap.data().count;
    const totalFound = foundSnap.data().count;
    const foundReturned = foundRetSnap.data().count;
    const totalReturned = totalRetSnap.data().count;
    const custodyCount = custodySnap.data().count;
    const awaitingCustodyCount = awaitingCustodySnap.data().count;
    const pendingClaimsCount = pendingSnap.data().count;

    return {
      totalItems,
      totalFound,
      foundReturned,
      totalReturned,
      custodyCount,
      awaitingCustodyCount,
      pendingClaimsCount,
      isCapped: {
        totalItems: totalItems >= COUNT_CAP,
        totalFound: totalFound >= COUNT_CAP,
        foundReturned: foundReturned >= COUNT_CAP,
        totalReturned: totalReturned >= COUNT_CAP,
        custodyCount: custodyCount >= COUNT_CAP,
        awaitingCustodyCount: awaitingCustodyCount >= COUNT_CAP,
        pendingClaimsCount: pendingClaimsCount >= COUNT_CAP,
      },
      source: 'count_query',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ITEMS);
  }
}

/** Optional historical exact summary doc (/stats/campus), readable by staff/admin only. */
export async function fetchCampusStatsDoc(): Promise<CampusStats | null> {
  try {
    assertFirestoreReady();
    const snap = await withOfflineRetry(() => getDoc(doc(db, STATS, 'campus')));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      totalItems: Number(d.totalItems) || 0,
      totalFound: Number(d.totalFound) || 0,
      foundReturned: Number(d.foundReturned) || 0,
      totalReturned: Number(d.totalReturned) || 0,
      custodyCount: Number(d.custodyCount) || 0,
      awaitingCustodyCount: Number(d.awaitingCustodyCount) || 0,
      pendingClaimsCount: Number(d.pendingClaimsCount) || 0,
      updatedAt: toIsoString(d.updatedAt),
      updatedByUid: String(d.updatedByUid || ''),
    };
  } catch (error) {
    reportError('fetchCampusStatsDoc failed', error);
    return null;
  }
}

/** Admin-only write to update the optional /stats/campus snapshot document. */
export async function syncCampusStatsDoc(
  counts: Omit<CampusAuditCounts, 'isCapped' | 'source'>
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Admin sign-in required to update campus stats.');
  const clampInt = (n: number) => Math.max(0, Math.min(1_000_000, Math.trunc(n)));
  try {
    assertFirestoreReady();
    await setDoc(doc(db, STATS, 'campus'), {
      totalItems: clampInt(counts.totalItems),
      totalFound: clampInt(counts.totalFound),
      foundReturned: clampInt(counts.foundReturned),
      totalReturned: clampInt(counts.totalReturned),
      custodyCount: clampInt(counts.custodyCount),
      awaitingCustodyCount: clampInt(counts.awaitingCustodyCount),
      pendingClaimsCount: clampInt(counts.pendingClaimsCount),
      updatedAt: serverTimestamp(),
      updatedByUid: uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${STATS}/campus`);
  }
}

async function fetchAllPaginatedDocs(baseQuery: Query<DocumentData>): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const docs: QueryDocumentSnapshot<DocumentData>[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | undefined;
  while (true) {
    const snap = await getDocs(
      cursor ? query(baseQuery, startAfter(cursor), limit(50)) : query(baseQuery, limit(50))
    );
    if (snap.empty) break;
    docs.push(...snap.docs);
    if (snap.docs.length < 50) break;
    cursor = snap.docs[snap.docs.length - 1];
  }
  return docs;
}

export interface DeleteItemOptions {
  isAdmin?: boolean;
  item?: Pick<CampusItem, 'type' | 'category' | 'imageUrl' | 'imageUrls' | 'thumbUrl' | 'mediaCount'> & { authorId?: string };
  auditLog?: {
    actorRole: UserRole;
    summary: string;
  };
}

export async function deleteItemFromFirestore(itemId: string, options?: DeleteItemOptions): Promise<void> {
  try {
    assertFirestoreReady();
    const uid = auth.currentUser?.uid;
    const isAdminUser = options?.isAdmin !== undefined ? options.isAdmin : Boolean(uid && (await fetchUserRole(uid)) === 'admin');
    if (!isAdminUser && !uid) {
      throw new Error('You must be signed in to delete this item.');
    }

    const itemRef = doc(db, ITEMS, itemId);
    let itemMeta = options?.item;
    if (!itemMeta) {
      const itemSnap = await getDoc(itemRef);
      if (itemSnap.exists()) {
        const d = itemSnap.data();
        itemMeta = {
          type: d.type,
          category: d.category,
          imageUrl: d.imageUrl,
          imageUrls: Array.isArray(d.imageUrls)
            ? d.imageUrls.filter((u: unknown): u is string => typeof u === 'string' && u.length > 0).slice(0, 3)
            : undefined,
          thumbUrl: d.thumbUrl,
          mediaCount: typeof d.mediaCount === 'number' ? d.mediaCount : undefined,
          authorId: typeof d.authorId === 'string' ? d.authorId : undefined,
        };
      }
    }

    const isFoundItem = !itemMeta || itemMeta.type === 'found';
    const claimsQuery = isAdminUser
      ? query(collection(db, CLAIMS), where('itemId', '==', itemId))
      : query(collection(db, CLAIMS), where('itemId', '==', itemId), where('finderId', '==', uid));

    const [privateClaimsDocs, claimsDocs] = isFoundItem
      ? await Promise.all([
          fetchAllPaginatedDocs(query(collection(db, ITEMS, itemId, 'privateClaims'))),
          fetchAllPaginatedDocs(claimsQuery),
        ])
      : [[], []];

    const claimGroups = await Promise.all(
      claimsDocs.map(async (claimDoc) => {
        const msgDocs = await fetchAllPaginatedDocs(query(collection(db, CLAIMS, claimDoc.id, 'messages')));
        const ownMessageRefs: ReturnType<typeof doc>[] = [];
        const otherMessageRefs: ReturnType<typeof doc>[] = [];
        for (const msgDoc of msgDocs) {
          if (isAdminUser || (uid && msgDoc.data().senderId === uid)) {
            ownMessageRefs.push(msgDoc.ref);
          } else {
            otherMessageRefs.push(msgDoc.ref);
          }
        }
        return { claimRef: claimDoc.ref, ownMessageRefs, otherMessageRefs };
      })
    );

    const mediaRefs = FALLBACK_MEDIA_DOC_IDS.map((slotId) => doc(db, ITEMS, itemId, 'media', slotId));
    const privateDetailsRef = doc(db, ITEMS, itemId, 'private', 'details');
    const privateIntakeRef = doc(db, ITEMS, itemId, 'private', 'intake');
    const secretRef = doc(db, ITEMS, itemId, 'secrets', 'verification');

    const hasLegacyMedia =
      !itemMeta ||
      (itemMeta.category !== 'student_id' &&
        (Boolean(itemMeta.mediaCount) || Boolean(itemMeta.thumbUrl)) &&
        !isValidStorageImageUrl(itemMeta.imageUrl) &&
        !(itemMeta.imageUrls && itemMeta.imageUrls.some((u) => isValidStorageImageUrl(u))));
    const candidateSubdocRefs = [
      privateDetailsRef,
      ...(isAdminUser ? [privateIntakeRef] : []),
      ...(isFoundItem ? [secretRef] : []),
      ...(hasLegacyMedia ? mediaRefs : []),
    ];

    let subdocRefs = candidateSubdocRefs;
    if (!isAdminUser) {
      const subdocSnaps = await Promise.all(candidateSubdocRefs.map((ref) => getDoc(ref)));
      subdocRefs = subdocSnaps
        .filter((snap) => snap.exists() && snap.data()?.authorId === uid)
        .map((snap) => snap.ref);
    }

    const publicPreviewRef = doc(db, PUBLIC_PREVIEWS, itemId);
    const batches = planItemDeleteBatches(
      claimGroups,
      [...subdocRefs, ...privateClaimsDocs.map((d) => d.ref), publicPreviewRef, itemRef]
    );
    for (let i = 0; i < batches.length; i += 1) {
      const refsChunk = batches[i];
      const batch = writeBatch(db);
      refsChunk.forEach((ref) => batch.delete(ref));
      // Write the immutable item_deleted audit log atomically in the batch that deletes itemRef.
      if (i === batches.length - 1 && options?.auditLog && uid) {
        batch.set(doc(db, 'auditLogs', `item_deleted_${itemId}`), {
          action: 'item_deleted',
          actorId: uid,
          actorRole: options.auditLog.actorRole,
          targetType: 'item',
          targetId: itemId.slice(0, 128),
          summary: sanitizeAuditSummary(options.auditLog.summary),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    const hasStoragePhotos =
      !itemMeta ||
      (itemMeta.category !== 'student_id' &&
        (isValidStorageImageUrl(itemMeta.imageUrl) ||
          isValidStorageImageUrl(itemMeta.thumbUrl) ||
          Boolean(itemMeta.imageUrls && itemMeta.imageUrls.some((u) => isValidStorageImageUrl(u)))));
    if (hasStoragePhotos) {
      const { deleteItemPhotosFromStorage } = await import('../storage/itemPhotos.ts');
      await deleteItemPhotosFromStorage(itemId, itemMeta?.authorId || (!isAdminUser ? uid : undefined));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${ITEMS}/${itemId}`);
  }
}
