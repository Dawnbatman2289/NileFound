/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NileFound Admin and Access Control Logic
 * Pure functions for role-based moderation, status lifecycles, and audit reporting.
 */

import { User, CampusItem, ClaimRecord, UserRole } from '../types/index.ts';
import { ITEM_EXPIRY_DAYS, MASTER_ADMIN_UID } from '../config/catalog.ts';

export function isMasterAdminUser(uid?: string | null): boolean {
  return uid === MASTER_ADMIN_UID;
}

/**
 * Checks whether a user has administrative or security officer moderation rights.
 */
export function canUserModerate(user?: User | null): boolean {
  if (!user) return false;
  return user.role === 'admin' || user.role === 'security' || user.isAdmin === true;
}

export function getRoleDisplayLabel(role?: UserRole | null, isAdmin?: boolean): string {
  if (role === 'admin' || isAdmin) return 'Admin';
  if (role === 'security') return 'Security';
  if (role === 'staff') return 'Staff';
  return 'Student';
}

export function resolveAuditActorRole(user?: Pick<User, 'role' | 'isAdmin'> | null): UserRole {
  if (!user) return 'student';
  if (user.role === 'admin' || user.isAdmin === true) return 'admin';
  if (user.role === 'security') return 'security';
  if (user.role === 'staff') return 'staff';
  return 'student';
}

export function getDefaultDepartmentForRole(role?: UserRole | null): string {
  if (role === 'admin') return 'University Administration';
  if (role === 'security') return 'Campus Security & Safety';
  if (role === 'staff') return 'Academic & Administrative Staff';
  return 'Nile University Member';
}

export function canStaffModerateItem(
  isAdmin: boolean,
  holdingLocation?: CampusItem['holdingLocation']
): boolean {
  return isAdmin || holdingLocation !== 'finder_holding';
}

export function canFinderManageItemClaims(
  holdingLocation: CampusItem['holdingLocation'] | undefined,
  currentUser?: User | null
): boolean {
  return holdingLocation === 'finder_holding' || canUserModerate(currentUser);
}

/**
 * Flags items that have been inactive or past the expiry window (e.g., 60 days).
 */
export function expireOldItems(items: CampusItem[], daysThreshold = ITEM_EXPIRY_DAYS, referenceDate = new Date()): CampusItem[] {
  const refTime = referenceDate.getTime();
  const thresholdMs = daysThreshold * 24 * 60 * 60 * 1000;

  return items.map((item) => {
    if (item.status === 'returned' || item.status === 'verified' || item.status === 'claim_requested' || item.status === 'expired') {
      return item;
    }
    const itemTime = new Date(item.createdAt).getTime();
    if (!isNaN(itemTime) && (refTime - itemTime) > thresholdMs) {
      return { ...item, status: 'expired' };
    }
    return item;
  });
}

/**
 * Returns IDs of items whose expired status still needs to be written to Firestore.
 */
export function findItemsNeedingExpiryPersistence(prevItems: CampusItem[], nextItems: CampusItem[]): string[] {
  const prevById = new Map(prevItems.map((it) => [it.id, it]));
  return nextItems
    .filter((it) => {
      if (it.status !== 'expired') return false;
      const prev = prevById.get(it.id);
      return (prev?.persistedStatus ?? prev?.status) !== 'expired';
    })
    .map((it) => it.id);
}

export function markItemsPersistedExpired(items: CampusItem[], expiredIds: Set<string>): CampusItem[] {
  if (expiredIds.size === 0) return items;
  return items.map((it) => (expiredIds.has(it.id) ? { ...it, persistedStatus: 'expired' } : it));
}

/**
 * Aggregates statistics for the Student Affairs & Security audit log.
 */
export function generateCampusAuditReport(items: CampusItem[], claims: ClaimRecord[]) {
  const totalFound = items.filter(i => i.type === 'found').length;
  const totalLost = items.filter(i => i.type === 'lost').length;
  const totalReturned = items.filter(i => i.status === 'returned').length;
  const foundReturned = items.filter(i => i.type === 'found' && i.status === 'returned').length;
  const heldAtGate = items.filter(i => i.holdingLocation === 'security_main_gate' && i.status !== 'returned').length;
  const heldAtStudentAffairs = items.filter(i => i.holdingLocation === 'student_affairs_office' && i.status !== 'returned').length;

  const returnRate = totalFound > 0 ? Math.min(100, Math.round((foundReturned / totalFound) * 100)) : 0;
  const pendingClaims = claims.filter(c => c.status === 'pending').length;

  return {
    totalItems: items.length,
    totalFound,
    totalLost,
    totalReturned,
    heldAtGate,
    heldAtStudentAffairs,
    returnRate,
    pendingClaims
  };
}
