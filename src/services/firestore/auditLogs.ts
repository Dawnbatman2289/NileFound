/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Append-only Campus Security & Admin audit log service.
 * Records moderation, custody, handover, deletion, and role changes without PII.
 */

import {
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth } from '../../lib/firebase.ts';
import { AuditLogAction, AuditLogEntry, AuditLogTargetType, UserRole } from '../../types/index.ts';
import { reportError } from '../../components/ErrorBoundary.tsx';
import { assertFirestoreReady, toIsoString, withOfflineRetry } from './helpers.ts';

const AUDIT_LOGS = 'auditLogs';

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
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || !db) return;
  const targetId = params.targetId.trim().slice(0, 128);
  if (!targetId) return;

  try {
    await addDoc(collection(db, AUDIT_LOGS), {
      action: params.action,
      actorId: uid,
      actorRole: params.actorRole,
      targetType: params.targetType,
      targetId,
      summary: sanitizeAuditSummary(params.summary),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    reportError(`recordAuditLog(${params.action})`, error);
  }
}

export async function fetchAuditLogs(maxResults = 50): Promise<AuditLogEntry[]> {
  assertFirestoreReady();
  const safeLimit = Math.min(Math.max(1, maxResults), 50);
  const q = query(collection(db, AUDIT_LOGS), orderBy('createdAt', 'desc'), limit(safeLimit));
  const snap = await withOfflineRetry(() => getDocs(q));
  return snap.docs.map((docSnap) => {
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
  });
}
