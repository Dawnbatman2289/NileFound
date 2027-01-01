/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Officer Rapid Intake Desk & Direct Desk Handover Firestore operations.
 * Implements strict atomic batches matching M1/M1-R2 firestore.rules:
 * - /items/{itemId} (non-PII fields only: refCode, intakeChannel, brand, color)
 * - /items/{itemId}/private/intake (staff-only shelfBin, walk-in contact, handover receipt)
 * - /publicPreviews/{itemId} (sanitized preview sync)
 * - /auditLogs/item_logged_<itemId>, item_edited_*, direct_handover_<itemId>
 */

import {
  collection,
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../../lib/firebase.ts';
import {
  CampusItem,
  HandoverMethod,
  IntakeChannel,
  ItemCategory,
  ItemIntakeRecord,
  ItemType,
  UserRole,
} from '../../types/index.ts';
import { normalizeNileEmail, resolveDisplayName } from '../../utils/authValidation.ts';
import { normalizeCustomLocation } from '../../config/locations.ts';
import {
  encodePhotosForFirestoreFallback,
  FALLBACK_MEDIA_DOC_IDS,
  isValidStorageImageUrl,
} from '../../utils/imageCompressor.ts';
import { getSanitizedPublicTitle } from '../../utils/shareLinks.ts';
import { generateRefCode } from '../../utils/reportPresets.ts';
import { sanitizeAuditSummary } from './auditLogs.ts';
import {
  AUDIT_LOGS,
  ITEMS,
  assertFirestoreReady,
  mapDocToItemIntake,
  withOfflineRetry,
} from './helpers.ts';

const PUBLIC_PREVIEWS = 'publicPreviews';

function sanitizeRefCode(raw?: string): string {
  const cleaned = (raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '')
    .slice(0, 24);
  return cleaned || generateRefCode();
}

function stripAtSign(raw: string, maxLen: number): string {
  return raw.replace(/@/g, '').trim().slice(0, maxLen);
}

function makeEditAuditLogId(itemId: string): string {
  const rand =
    typeof globalThis.crypto?.getRandomValues === 'function'
      ? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('')
      : Math.random().toString(36).slice(2, 10);
  return `item_edited_${itemId}_${rand}`.slice(0, 128);
}

export interface OfficerIntakeFields {
  shelfBin?: string;
  finderName?: string;
  finderContact?: string;
  finderAnonymous?: boolean;
  ownerName?: string;
  ownerMatricOrStaffId?: string;
  ownerContact?: string;
  staffNotes?: string;
}

export interface CreateOfficerItemParams {
  item: Omit<CampusItem, 'id' | 'status' | 'createdAt'> & { id?: string; createdAt?: string };
  intake?: OfficerIntakeFields;
  actorRole: UserRole;
  intakeChannel?: IntakeChannel;
}

export interface CreateOfficerItemResult {
  id: string;
  refCode: string;
  imageUrl?: string;
  imageUrls?: string[];
  thumbUrl?: string;
  mediaCount?: number;
}

/**
 * Atomically logs a Found or Lost desk report across items, publicPreviews, private/details,
 * staff-only private/intake, optional secrets/verification, and auditLogs/item_logged_<itemId>.
 */
export async function createOfficerItemWithIntake(
  params: CreateOfficerItemParams
): Promise<CreateOfficerItemResult> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !fbUser.email) {
    throw new Error('You must be signed in with a verified staff account to log desk items.');
  }
  assertFirestoreReady();

  const uid = fbUser.uid;
  const email = normalizeNileEmail(fbUser.email);
  const officerName = resolveDisplayName(fbUser.displayName, email);
  const { item, intake, actorRole } = params;

  const isStudentId = item.category === 'student_id';
  const isFoundStudentId = item.type === 'found' && isStudentId;
  const resolvedHoldingLocation = isFoundStudentId ? 'security_main_gate' : item.holdingLocation;
  const resolvedChannel: IntakeChannel = params.intakeChannel ?? item.intakeChannel ?? 'desk_walkin';
  const refCode = sanitizeRefCode(item.refCode);
  const safeTitle = isFoundStudentId
    ? 'A student ID card was found'
    : stripAtSign(item.title, 100);
  const safeLocation = stripAtSign(normalizeCustomLocation(item.location), 100);
  const safeBrand = item.brand ? stripAtSign(item.brand, 40) : '';
  const safeColor = item.color ? stripAtSign(item.color, 32) : '';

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
    const storageMod = await import('../storage/itemPhotos.ts');
    try {
      const res = await storageMod.uploadItemPhotosToStorage({
        itemId: itemRef.id,
        authorId: uid,
        photoFiles: photoFilesToUpload,
        thumbFile: item.thumbFile,
      });
      uploaded = { ...res, mediaDataUrls: [] };
    } catch (uploadError) {
      if (!storageMod.isStorageUnavailableError(uploadError)) {
        throw uploadError;
      }
      const fallback = await encodePhotosForFirestoreFallback(photoFilesToUpload, item.thumbFile);
      uploaded = {
        imageUrl: undefined,
        imageUrls: undefined,
        thumbUrl: fallback.thumbUrl,
        mediaDataUrls: fallback.mediaDataUrls,
        uploadedPaths: [],
      };
    }
  }

  const itemPayload: Record<string, unknown> = {
    title: safeTitle,
    type: item.type,
    category: item.category,
    description: item.description.trim().slice(0, 1000),
    location: safeLocation,
    dateLostOrFound: item.dateLostOrFound.slice(0, 40),
    status: 'open',
    holdingLocation: resolvedHoldingLocation,
    custodyStatus: 'confirmed',
    authorId: uid,
    refCode,
    intakeChannel: resolvedChannel,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...(safeBrand ? { brand: safeBrand } : {}),
    ...(safeColor ? { color: safeColor } : {}),
    ...(item.locationDetails?.trim() ? { locationDetails: item.locationDetails.trim().slice(0, 160) } : {}),
    ...(!isStudentId && uploaded.thumbUrl ? { thumbUrl: uploaded.thumbUrl } : {}),
    ...(!isStudentId && uploaded.imageUrl ? { imageUrl: uploaded.imageUrl } : {}),
    ...(!isStudentId && uploaded.imageUrls && uploaded.imageUrls.length > 0 ? { imageUrls: uploaded.imageUrls } : {}),
    ...(!isStudentId && uploaded.mediaDataUrls.length > 0 ? { mediaCount: uploaded.mediaDataUrls.length } : {}),
    ...(item.verificationQuestion?.trim() ? { verificationQuestion: item.verificationQuestion.trim().slice(0, 300) } : {}),
    ...((isStudentId || item.isSensitiveId !== undefined) ? { isSensitiveId: isStudentId ? true : item.isSensitiveId } : {}),
  };

  const intakePayload: Record<string, unknown> = {
    loggedByUid: uid,
    intakeAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...(intake?.shelfBin?.trim() ? { shelfBin: intake.shelfBin.trim().slice(0, 40) } : {}),
    ...(intake?.finderName?.trim() ? { finderName: intake.finderName.trim().slice(0, 80) } : {}),
    ...(intake?.finderContact?.trim() ? { finderContact: intake.finderContact.trim().slice(0, 100) } : {}),
    ...(intake?.finderAnonymous !== undefined ? { finderAnonymous: Boolean(intake.finderAnonymous) } : {}),
    ...(intake?.ownerName?.trim() ? { ownerName: intake.ownerName.trim().slice(0, 80) } : {}),
    ...(intake?.ownerMatricOrStaffId?.trim()
      ? { ownerMatricOrStaffId: intake.ownerMatricOrStaffId.trim().slice(0, 40) }
      : {}),
    ...(intake?.ownerContact?.trim() ? { ownerContact: intake.ownerContact.trim().slice(0, 100) } : {}),
    ...(intake?.staffNotes?.trim() ? { staffNotes: intake.staffNotes.trim().slice(0, 500) } : {}),
  };

  try {
    const batch = writeBatch(db);
    batch.set(itemRef, itemPayload);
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
      authorName: officerName.slice(0, 100),
      authorEmail: email.slice(0, 100),
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, ITEMS, itemRef.id, 'private', 'intake'), intakePayload);
    batch.set(doc(db, AUDIT_LOGS, `item_logged_${itemRef.id}`), {
      action: 'item_logged',
      actorId: uid,
      actorRole,
      targetType: 'item',
      targetId: itemRef.id,
      summary: sanitizeAuditSummary(
        `Logged ${item.type} desk report ${refCode} (${safeTitle}).`
      ),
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
    if (item.verificationAnswer?.trim() && item.type === 'found') {
      batch.set(doc(db, ITEMS, itemRef.id, 'secrets', 'verification'), {
        itemId: itemRef.id,
        authorId: uid,
        expectedAnswer: item.verificationAnswer.trim().slice(0, 500),
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return {
      id: itemRef.id,
      refCode,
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

/** Reads the staff-only `/items/{itemId}/private/intake` record. */
export async function fetchItemIntake(itemId: string): Promise<ItemIntakeRecord | null> {
  if (!itemId) return null;
  try {
    assertFirestoreReady();
    const snap = await withOfflineRetry(() => getDoc(doc(db, ITEMS, itemId, 'private', 'intake')));
    if (!snap.exists()) return null;
    return mapDocToItemIntake(snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${ITEMS}/${itemId}/private/intake`);
  }
}

/** Creates or updates `/items/{itemId}/private/intake` while preserving immutable audit fields. */
export async function saveItemIntake(
  itemId: string,
  patch: Partial<
    Pick<
      ItemIntakeRecord,
      | 'shelfBin'
      | 'finderName'
      | 'finderContact'
      | 'finderAnonymous'
      | 'ownerName'
      | 'ownerMatricOrStaffId'
      | 'ownerContact'
      | 'staffNotes'
    >
  >
): Promise<ItemIntakeRecord> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in as staff to update intake records.');
  try {
    assertFirestoreReady();
    const ref = doc(db, ITEMS, itemId, 'private', 'intake');
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : undefined;

    const cleanedPatch: Record<string, unknown> = {
      ...(patch.shelfBin !== undefined ? { shelfBin: patch.shelfBin.trim().slice(0, 40) } : {}),
      ...(patch.finderName !== undefined ? { finderName: patch.finderName.trim().slice(0, 80) } : {}),
      ...(patch.finderContact !== undefined ? { finderContact: patch.finderContact.trim().slice(0, 100) } : {}),
      ...(patch.finderAnonymous !== undefined ? { finderAnonymous: Boolean(patch.finderAnonymous) } : {}),
      ...(patch.ownerName !== undefined ? { ownerName: patch.ownerName.trim().slice(0, 80) } : {}),
      ...(patch.ownerMatricOrStaffId !== undefined
        ? { ownerMatricOrStaffId: patch.ownerMatricOrStaffId.trim().slice(0, 40) }
        : {}),
      ...(patch.ownerContact !== undefined ? { ownerContact: patch.ownerContact.trim().slice(0, 100) } : {}),
      ...(patch.staffNotes !== undefined ? { staffNotes: patch.staffNotes.trim().slice(0, 500) } : {}),
    };

    const nextDoc: Record<string, unknown> = {
      ...(existingData ?? {}),
      ...cleanedPatch,
      loggedByUid: existingData?.loggedByUid || uid,
      updatedAt: serverTimestamp(),
      ...(!existingData?.intakeAt ? { intakeAt: serverTimestamp() } : {}),
    };

    const batch = writeBatch(db);
    batch.set(ref, nextDoc);
    await batch.commit();
    return mapDocToItemIntake(nextDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${ITEMS}/${itemId}/private/intake`);
  }
}

export interface DeskItemSafeEditParams {
  itemId: string;
  actorRole: UserRole;
  updates: {
    title?: string;
    description?: string;
    location?: string;
    locationDetails?: string;
    refCode?: string;
    brand?: string;
    color?: string;
  };
  meta: {
    type: ItemType;
    category: ItemCategory;
    prevTitle: string;
    prevLocation: string;
  };
  summary?: string;
}

/**
 * Atomically applies a safe metadata edit on an active desk-held item, syncs publicPreviews
 * when title/location changes, and writes an `item_edited` audit log.
 */
export async function editDeskItemWithAudit(params: DeskItemSafeEditParams): Promise<Partial<CampusItem>> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in as staff to edit desk items.');
  assertFirestoreReady();

  const { itemId, actorRole, updates, meta } = params;
  const isFoundStudentId = meta.type === 'found' && meta.category === 'student_id';

  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const clientPatch: Partial<CampusItem> = {};

  if (updates.title !== undefined) {
    const cleanTitle = isFoundStudentId ? 'A student ID card was found' : stripAtSign(updates.title, 100);
    if (cleanTitle.length >= 2) {
      patch.title = cleanTitle;
      clientPatch.title = cleanTitle;
    }
  }
  if (updates.description !== undefined) {
    const cleanDesc = updates.description.trim().slice(0, 1000);
    patch.description = cleanDesc;
    clientPatch.description = cleanDesc;
  }
  if (updates.location !== undefined) {
    const cleanLoc = stripAtSign(normalizeCustomLocation(updates.location), 100);
    if (cleanLoc.length >= 2) {
      patch.location = cleanLoc;
      clientPatch.location = cleanLoc;
    }
  }
  if (updates.locationDetails !== undefined) {
    const cleanDetails = updates.locationDetails.trim().slice(0, 160);
    patch.locationDetails = cleanDetails;
    clientPatch.locationDetails = cleanDetails || undefined;
  }
  if (updates.refCode !== undefined && updates.refCode.trim()) {
    const cleanRef = sanitizeRefCode(updates.refCode);
    patch.refCode = cleanRef;
    clientPatch.refCode = cleanRef;
  }
  if (updates.brand !== undefined) {
    const cleanBrand = stripAtSign(updates.brand, 40);
    if (cleanBrand.length >= 1) {
      patch.brand = cleanBrand;
      clientPatch.brand = cleanBrand;
    } else {
      patch.brand = deleteField();
      clientPatch.brand = undefined;
    }
  }
  if (updates.color !== undefined) {
    const cleanColor = stripAtSign(updates.color, 32);
    if (cleanColor.length >= 1) {
      patch.color = cleanColor;
      clientPatch.color = cleanColor;
    } else {
      patch.color = deleteField();
      clientPatch.color = undefined;
    }
  }

  try {
    const previewRef = doc(db, PUBLIC_PREVIEWS, itemId);
    const titleChanged = clientPatch.title !== undefined && clientPatch.title !== meta.prevTitle;
    const locChanged = clientPatch.location !== undefined && clientPatch.location !== meta.prevLocation;
    const needsPreviewSync = titleChanged || locChanged;
    const previewSnap = needsPreviewSync ? await getDoc(previewRef) : null;

    const batch = writeBatch(db);
    batch.update(doc(db, ITEMS, itemId), patch);
    if (previewSnap?.exists()) {
      const previewPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (titleChanged && clientPatch.title) {
        previewPatch.title = getSanitizedPublicTitle({
          title: clientPatch.title,
          type: meta.type,
          category: meta.category,
        });
      }
      if (locChanged && clientPatch.location) {
        previewPatch.location = clientPatch.location;
      }
      batch.update(previewRef, previewPatch);
    }
    batch.set(doc(db, AUDIT_LOGS, makeEditAuditLogId(itemId)), {
      action: 'item_edited',
      actorId: uid,
      actorRole,
      targetType: 'item',
      targetId: itemId,
      summary: sanitizeAuditSummary(
        params.summary || `Updated metadata for desk item "${clientPatch.title || meta.prevTitle}".`
      ),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return clientPatch;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ITEMS}/${itemId}`);
  }
}

export interface DirectHandoverParams {
  itemId: string;
  itemTitle: string;
  actorRole: UserRole;
  handoverMethod: HandoverMethod;
  collectorName: string;
  collectorIdRef?: string;
  staffNotes?: string;
}

/**
 * Atomically records a Direct Desk Handover (M1-R2 contract):
 * - Sets items/{itemId}: status='returned', custodyStatus='confirmed', pendingClaimCount=0 (if present), updatedAt
 * - Updates/creates items/{itemId}/private/intake with handover receipt
 * - Syncs publicPreviews/{itemId}.status='returned' when the preview doc exists
 * - Writes auditLogs/direct_handover_<itemId>
 */
export async function recordDirectHandover(params: DirectHandoverParams): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('You must be signed in as staff to complete a desk handover.');
  assertFirestoreReady();

  const { itemId, itemTitle, actorRole, handoverMethod, collectorName, collectorIdRef, staffNotes } = params;
  const cleanCollector = collectorName.trim().slice(0, 80);
  if (cleanCollector.length < 2) {
    throw new Error('Enter the collector name before completing handover.');
  }

  try {
    const itemRef = doc(db, ITEMS, itemId);
    const intakeRef = doc(db, ITEMS, itemId, 'private', 'intake');
    const previewRef = doc(db, PUBLIC_PREVIEWS, itemId);
    const [itemSnap, intakeSnap, previewSnap] = await Promise.all([
      getDoc(itemRef),
      getDoc(intakeRef),
      getDoc(previewRef),
    ]);

    if (!itemSnap.exists()) {
      throw new Error('Item record no longer exists.');
    }
    const itemData = itemSnap.data();
    const status = String(itemData.status || '');
    if (status === 'returned') {
      throw new Error('This item has already been returned.');
    }
    if (status !== 'open' && status !== 'claim_requested') {
      throw new Error('Direct desk handover only applies to open or claim-requested items. Use Mark Returned for verified claims.');
    }

    const itemPatch: Record<string, unknown> = {
      status: 'returned',
      custodyStatus: 'confirmed',
      updatedAt: serverTimestamp(),
      ...('pendingClaimCount' in itemData ? { pendingClaimCount: 0 } : {}),
    };

    const existingIntake = intakeSnap.exists() ? intakeSnap.data() : undefined;
    const intakeDoc: Record<string, unknown> = {
      ...(existingIntake ?? {}),
      loggedByUid: existingIntake?.loggedByUid || uid,
      ...(!existingIntake?.intakeAt ? { intakeAt: serverTimestamp() } : {}),
      handoverMethod,
      collectorName: cleanCollector,
      ...(collectorIdRef?.trim() ? { collectorIdRef: collectorIdRef.trim().slice(0, 40) } : {}),
      ...(staffNotes?.trim() ? { staffNotes: staffNotes.trim().slice(0, 500) } : {}),
      handedOverByUid: existingIntake?.handedOverByUid || uid,
      handedOverAt: existingIntake?.handedOverAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.update(itemRef, itemPatch);
    batch.set(intakeRef, intakeDoc);
    if (previewSnap.exists()) {
      batch.update(previewRef, {
        status: 'returned',
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, AUDIT_LOGS, `direct_handover_${itemId}`), {
      action: 'direct_handover',
      actorId: uid,
      actorRole,
      targetType: 'item',
      targetId: itemId,
      summary: sanitizeAuditSummary(
        `Direct desk handover completed for "${stripAtSign(itemTitle, 100)}" (${handoverMethod.replace(/_/g, ' ')}).`
      ),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ITEMS}/${itemId}`);
  }
}
