/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Append-only Campus Security & Admin audit log service.
 * Records moderation, custody, handover, deletion, and role changes without PII.
 */

import {
  collection,
  doc,
  addDoc,
  setDoc,
  getDocs,
  query,
  orderBy,
  limit,
  startAfter,
  serverTimestamp,
  QueryDocumentSnapshot,
  DocumentData,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../../lib/firebase.ts';
import { AuditLogAction, AuditLogEntry, AuditLogTargetType, UserRole } from '../../types/index.ts';
import { reportError } from '../../components/ErrorBoundary.tsx';
import { assertFirestoreReady, toIsoString, withOfflineRetry } from './helpers.ts';

const AUDIT_LOGS = 'auditLogs';

export interface AuditLogsPage {
  logs: AuditLogEntry[];
  hasMore: boolean;
  nextCursor?: QueryDocumentSnapshot<DocumentData>;
}

export function sanitizeAuditSummary(raw: string): string {
  const cleaned = raw
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted]')
    .replace(/@/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
  return cleaned.length >= 2 ? cleaned : 'Campus moderation action';
}

export async function recordAuditLog(params: {
  action: AuditLogAction;
  actorRole: UserRole;
  targetType: AuditLogTargetType;
  targetId: string;
  summary: string;
  docId?: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || !db) return;
  const targetId = params.targetId.trim().slice(0, 128);
  if (!targetId) return;

  const payload = {
    action: params.action,
    actorId: uid,
    actorRole: params.actorRole,
    targetType: params.targetType,
    targetId,
    summary: sanitizeAuditSummary(params.summary),
    createdAt: serverTimestamp(),
  };

  try {
    if (params.docId) {
      await setDoc(doc(db, AUDIT_LOGS, params.docId.slice(0, 128)), payload);
    } else {
      await addDoc(collection(db, AUDIT_LOGS), payload);
    }
  } catch (error) {
    reportError(`recordAuditLog(${params.action})`, error);
  }
}

function mapAuditDoc(docSnap: QueryDocumentSnapshot<DocumentData>): AuditLogEntry {
  const d = docSnap.data();
  return {
    id: docSnap.id,
    action: (d.action || 'item_returned') as AuditLogAction,
    actorId: String(d.actorId || ''),
    actorRole: (d.actorRole || 'student') as UserRole,
    targetType: (d.targetType || 'item') as AuditLogTargetType,
    targetId: String(d.targetId || ''),
    summary: String(d.summary || ''),
    createdAt: toIsoString(d.createdAt),
  };
}

export async function fetchAuditLogsPage(
  cursor?: QueryDocumentSnapshot<DocumentData>,
  pageSize = 25
): Promise<AuditLogsPage> {
  try {
    assertFirestoreReady();
    const safeLimit = Math.min(Math.max(1, pageSize), 49);
    const q = query(
      collection(db, AUDIT_LOGS),
      orderBy('createdAt', 'desc'),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(safeLimit + 1)
    );
    const snap = await withOfflineRetry(() => getDocs(q));
    const hasMore = snap.docs.length > safeLimit;
    const pageDocs = snap.docs.slice(0, safeLimit);
    return {
      logs: pageDocs.map(mapAuditDoc),
      hasMore,
      nextCursor: hasMore ? pageDocs.at(-1) : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, AUDIT_LOGS);
  }
}

export async function fetchAuditLogs(maxResults = 50): Promise<AuditLogEntry[]> {
  const page = await fetchAuditLogsPage(undefined, Math.min(Math.max(1, maxResults), 49));
  return page.logs;
}
