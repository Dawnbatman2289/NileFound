/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Firestore item queries, reporting writes, custody updates, and deletion.
 */

import {
  collection, doc, getDoc, getDocs, getCountFromServer, updateDoc, onSnapshot,
  query, orderBy, where, limit, startAfter, writeBatch, serverTimestamp, deleteField,
  Query, QueryDocumentSnapshot, DocumentData, Unsubscribe,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../../lib/firebase.ts';
import { CampusItem, ItemCategory, ItemType, User, UserRole } from '../../types/index.ts';
import { canUserModerate } from '../../utils/admin.ts';
import { normalizeNileEmail, resolveDisplayName } from '../../utils/authValidation.ts';
import { normalizeCustomLocation } from '../../config/locations.ts';
import { reportError } from '../../components/ErrorBoundary.tsx';
import {
  ITEMS, CLAIMS, ITEMS_PAGE_SIZE, CampusAuditCounts, ItemPage, ItemPrivateDetails,
  assertFirestoreReady, mapDocToCampusItem, toIsoString, withOfflineRetry,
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

const PUBLIC_PREVIEWS = 'publicPreviews';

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
  } catch {
    // Best-effort sync; legacy items without a publicPreview doc should never break status updates.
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

export async function fetchMatchCandidatesFromFirestore(
  targetType: ItemType,
  category: ItemCategory,
  maxResults = 20
): Promise<CampusItem[]> {
  try {
    assertFirestoreReady();
    const q = query(
      collection(db, ITEMS),
      where('type', '==', targetType),
      where('category', '==', category),
      where('status', '==', 'open'),
      orderBy('createdAt', 'desc'),
      limit(maxResults)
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

  const payload: Record<string, unknown> = {
    title: item.title.trim().slice(0, 100),
    type: item.type,
    category: item.category,
    description: item.description.trim().slice(0, 1000),
    location: normalizeCustomLocation(item.location),
    dateLostOrFound: item.dateLostOrFound.slice(0, 40),
    status: 'open',
    holdingLocation: resolvedHoldingLocation,
    custodyStatus: resolvedCustodyStatus,
    authorId: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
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
        title: item.title,
        type: item.type,
        category: item.category,
      }),
      location: normalizeCustomLocation(item.location),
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
    await updateDoc(doc(db, PUBLIC_PREVIEWS, itemId), { status, updatedAt: serverTimestamp() }).catch(() => {});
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
}

export async function updateItemDetailsInFirestore(
  itemId: string,
  updates: EditableItemDetails,
  meta?: { type: ItemType; category: ItemCategory }
): Promise<EditableItemDetails> {
  const cleanTitle = updates.title.trim().slice(0, 100);
  if (cleanTitle.length < 2) {
    throw new Error('Item title must be at least 2 characters.');
  }
  const cleanDescription = updates.description.trim().slice(0, 1000);
  const cleanLocation = normalizeCustomLocation(updates.location);
  const cleanLocationDetails = updates.locationDetails?.trim().slice(0, 160) || '';
  const cleanDate = updates.dateLostOrFound?.trim().slice(0, 40) || '';

  const payload: Record<string, unknown> = {
    title: cleanTitle,
    description: cleanDescription,
    location: cleanLocation,
    locationDetails: cleanLocationDetails ? cleanLocationDetails : deleteField(),
    ...(cleanDate ? { dateLostOrFound: cleanDate } : {}),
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
    }).catch(() => {});
    return {
      title: cleanTitle,
      description: cleanDescription,
      location: cleanLocation,
      locationDetails: cleanLocationDetails || undefined,
      ...(cleanDate ? { dateLostOrFound: cleanDate } : {}),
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

export async function fetchCampusAuditCounts(): Promise<CampusAuditCounts> {
  try {
    const [totalSnap, foundSnap, foundRetSnap, totalRetSnap, custodySnap, awaitingCustodySnap, pendingSnap] = await withOfflineRetry(() =>
      Promise.all([
        getCountFromServer(collection(db, ITEMS)),
        getCountFromServer(query(collection(db, ITEMS), where('type', '==', 'found'))),
        getCountFromServer(query(collection(db, ITEMS), where('type', '==', 'found'), where('status', '==', 'returned'))),
        getCountFromServer(query(collection(db, ITEMS), where('status', '==', 'returned'))),
        getCountFromServer(
          query(
            collection(db, ITEMS),
            where('holdingLocation', 'in', ['security_main_gate', 'student_affairs_office', 'library_desk', 'faculty_officer'])
          )
        ),
        getCountFromServer(
          query(
            collection(db, ITEMS),
            where('type', '==', 'found'),
            where('custodyStatus', '==', 'awaiting_dropoff')
          )
        ),
        getCountFromServer(query(collection(db, CLAIMS), where('status', '==', 'pending'))),
      ])
    );
    return {
      totalItems: totalSnap.data().count,
      totalFound: foundSnap.data().count,
      foundReturned: foundRetSnap.data().count,
      totalReturned: totalRetSnap.data().count,
      custodyCount: custodySnap.data().count,
      awaitingCustodyCount: awaitingCustodySnap.data().count,
      pendingClaimsCount: pendingSnap.data().count,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ITEMS);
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
  item?: Pick<CampusItem, 'type' | 'category' | 'imageUrl' | 'thumbUrl' | 'mediaCount'> & { authorId?: string };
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
    const secretRef = doc(db, ITEMS, itemId, 'secrets', 'verification');

    const hasLegacyMedia =
      !itemMeta ||
      (itemMeta.category !== 'student_id' &&
        (Boolean(itemMeta.mediaCount) || Boolean(itemMeta.thumbUrl)) &&
        !isValidStorageImageUrl(itemMeta.imageUrl));
    const candidateSubdocRefs = [
      privateDetailsRef,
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
        (isValidStorageImageUrl(itemMeta.imageUrl) || isValidStorageImageUrl(itemMeta.thumbUrl)));
    if (hasStoragePhotos) {
      const { deleteItemPhotosFromStorage } = await import('../storage/itemPhotos.ts');
      await deleteItemPhotosFromStorage(itemId, itemMeta?.authorId || (!isAdminUser ? uid : undefined));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${ITEMS}/${itemId}`);
  }
}
