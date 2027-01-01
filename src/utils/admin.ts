/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NileFound Admin, Access Control, Campus Analytics & Shift Handover Logic
 * Pure functions for role-based moderation, status lifecycles, analytics, and audit reporting.
 */

import { User, CampusItem, ClaimRecord, UserRole, DESK_HOLDING_LOCATIONS } from '../types/index.ts';
import { ITEM_EXPIRY_DAYS, MASTER_ADMIN_UID } from '../config/catalog.ts';
import { resolveLocationEntry } from '../config/locations.ts';
import { formatCategoryLabel, formatHoldingLocationShort } from './labels.ts';
import { formatDateDDMMYYYY } from './dateFormatter.ts';

const ACTIVE_STATUSES: ReadonlySet<CampusItem['status']> = new Set([
  'open',
  'claim_requested',
  'verified',
]);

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
  return isAdmin || Boolean(holdingLocation && holdingLocation !== 'finder_holding');
}

export function canFinderManageItemClaims(
  holdingLocation: CampusItem['holdingLocation'] | undefined,
  currentUser?: User | null
): boolean {
  return holdingLocation === 'finder_holding' || canUserModerate(currentUser);
}

/** True when an item is physically in active desk custody (excludes returned & expired). */
export function isActiveCustodyItem(item: Pick<CampusItem, 'holdingLocation' | 'status'>): boolean {
  return item.holdingLocation !== 'finder_holding' && ACTIVE_STATUSES.has(item.status);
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
 * Returned and expired items are excluded from active desk custody counts.
 */
export function generateCampusAuditReport(items: CampusItem[], claims: ClaimRecord[]) {
  const totalFound = items.filter((i) => i.type === 'found').length;
  const totalLost = items.filter((i) => i.type === 'lost').length;
  const totalReturned = items.filter((i) => i.status === 'returned').length;
  const foundReturned = items.filter((i) => i.type === 'found' && i.status === 'returned').length;
  const heldAtGate = items.filter(
    (i) => i.holdingLocation === 'security_main_gate' && ACTIVE_STATUSES.has(i.status)
  ).length;
  const heldAtStudentAffairs = items.filter(
    (i) => i.holdingLocation === 'student_affairs_office' && ACTIVE_STATUSES.has(i.status)
  ).length;

  const returnRate = totalFound > 0 ? Math.min(100, Math.round((foundReturned / totalFound) * 100)) : 0;
  const pendingClaims = claims.filter((c) => c.status === 'pending').length;

  return {
    totalItems: items.length,
    totalFound,
    totalLost,
    totalReturned,
    heldAtGate,
    heldAtStudentAffairs,
    returnRate,
    pendingClaims,
  };
}

export interface CategoryReturnStat {
  category: string;
  label: string;
  foundCount: number;
  returnedCount: number;
  returnRate: number;
}

export interface BuildingHotspotStat {
  location: string;
  count: number;
}

export interface AgingBuckets {
  over7Days: number;
  over14Days: number;
  over30Days: number;
}

export interface CampusAnalytics {
  categoryStats: CategoryReturnStat[];
  buildingHotspots: BuildingHotspotStat[];
  unclaimedAging: AgingBuckets;
  medianDaysToReturn: number | null;
  activeCustodyTotal: number;
  awaitingDropoffTotal: number;
  pendingClaimsTotal: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Computes pure Spark-$0 campus analytics for CSS bar charts inside AnalyticsTab.
 */
export function computeCampusAnalytics(
  items: CampusItem[],
  claims: ClaimRecord[],
  nowMs = Date.now()
): CampusAnalytics {
  const catMap = new Map<string, { found: number; returned: number }>();
  const locMap = new Map<string, { label: string; count: number }>();
  const returnDurationsDays: number[] = [];
  const unclaimedAging: AgingBuckets = { over7Days: 0, over14Days: 0, over30Days: 0 };

  let activeCustodyTotal = 0;
  let awaitingDropoffTotal = 0;

  for (const item of items) {
    if (isActiveCustodyItem(item)) {
      activeCustodyTotal += 1;
      if (item.type === 'found' && item.custodyStatus === 'awaiting_dropoff') {
        awaitingDropoffTotal += 1;
      }
    }

    if (item.type === 'found') {
      const catBucket = catMap.get(item.category) ?? { found: 0, returned: 0 };
      catBucket.found += 1;
      if (item.status === 'returned') catBucket.returned += 1;
      catMap.set(item.category, catBucket);
    }

    // Group aliases under their canonical building value for accurate hotspot bars.
    const entry = resolveLocationEntry(item.location);
    const canonical = entry ? entry.value : item.location.trim();
    if (canonical) {
      const locKey = entry ? entry.id : canonical.toLowerCase();
      const locBucket = locMap.get(locKey) ?? { label: canonical, count: 0 };
      locBucket.count += 1;
      locMap.set(locKey, locBucket);
    }

    const createdMs = new Date(item.createdAt).getTime();
    if (!Number.isNaN(createdMs) && ACTIVE_STATUSES.has(item.status) && item.type === 'found') {
      const ageDays = (nowMs - createdMs) / DAY_MS;
      if (ageDays > 30) unclaimedAging.over30Days += 1;
      if (ageDays > 14) unclaimedAging.over14Days += 1;
      if (ageDays > 7) unclaimedAging.over7Days += 1;
    }

    if (item.status === 'returned' && !Number.isNaN(createdMs)) {
      const eventMs = new Date(item.dateLostOrFound).getTime();
      const startMs = !Number.isNaN(eventMs) && eventMs <= createdMs ? eventMs : createdMs;
      const days = Math.max(0, (nowMs - startMs) / DAY_MS);
      if (Number.isFinite(days)) returnDurationsDays.push(days);
    }
  }

  const categoryStats: CategoryReturnStat[] = [...catMap.entries()]
    .map(([category, counts]) => ({
      category,
      label: formatCategoryLabel(category),
      foundCount: counts.found,
      returnedCount: counts.returned,
      returnRate: counts.found > 0 ? Math.min(100, Math.round((counts.returned / counts.found) * 100)) : 0,
    }))
    .sort((a, b) => b.foundCount - a.foundCount || b.returnRate - a.returnRate);

  const buildingHotspots: BuildingHotspotStat[] = [...locMap.values()]
    .map((entry) => ({ location: entry.label, count: entry.count }))
    .sort((a, b) => b.count - a.count || a.location.localeCompare(b.location))
    .slice(0, 6);

  let medianDaysToReturn: number | null = null;
  if (returnDurationsDays.length > 0) {
    returnDurationsDays.sort((a, b) => a - b);
    const mid = Math.floor(returnDurationsDays.length / 2);
    const raw =
      returnDurationsDays.length % 2 === 0
        ? (returnDurationsDays[mid - 1] + returnDurationsDays[mid]) / 2
        : returnDurationsDays[mid];
    medianDaysToReturn = Math.round(raw * 10) / 10;
  }

  const pendingClaimsTotal = claims.filter((c) => c.status === 'pending').length;

  return {
    categoryStats,
    buildingHotspots,
    unclaimedAging,
    medianDaysToReturn,
    activeCustodyTotal,
    awaitingDropoffTotal,
    pendingClaimsTotal,
  };
}

/**
 * Generates a WhatsApp-ready, strictly PII-free shift handover summary for outgoing/incoming officers.
 */
export function buildShiftHandoverSummary(
  items: CampusItem[],
  pendingClaimsCount: number,
  deskLabel = 'All Campus Desks',
  now: Date = new Date()
): string {
  const activeDeskItems = items.filter(isActiveCustodyItem);
  const awaitingDropoff = activeDeskItems.filter(
    (i) => i.type === 'found' && i.custodyStatus === 'awaiting_dropoff'
  ).length;
  const readyForPickup = activeDeskItems.filter((i) => i.status === 'verified').length;
  const openLost = items.filter((i) => i.type === 'lost' && i.status === 'open').length;

  const deskLines = DESK_HOLDING_LOCATIONS.map((desk) => {
    const count = activeDeskItems.filter((i) => i.holdingLocation === desk).length;
    return `- ${formatHoldingLocationShort(desk)}: ${count}`;
  });

  return [
    `NileFound Shift Handover (${formatDateDDMMYYYY(now)})`,
    `Desk scope: ${deskLabel}`,
    `Active custody items: ${activeDeskItems.length}`,
    `Awaiting drop-off: ${awaitingDropoff}`,
    `Verified / ready for pickup: ${readyForPickup}`,
    `Pending claims to review: ${pendingClaimsCount}`,
    `Open lost reports: ${openLost}`,
    'By desk:',
    ...deskLines,
    'Reminder: Verify Nile ID card before releasing items. No personal contact info shared here.',
  ].join('\n');
}
