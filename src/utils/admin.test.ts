/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canFinderManageItemClaims,
  canStaffModerateItem,
  canUserModerate,
  expireOldItems,
  findItemsNeedingExpiryPersistence,
  generateCampusAuditReport,
  getDefaultDepartmentForRole,
  getRoleDisplayLabel,
  isMasterAdminUser,
  markItemsPersistedExpired,
} from './admin.ts';
import { MASTER_ADMIN_UID } from '../config/catalog.ts';
import { User, CampusItem, ClaimRecord } from '../types/index.ts';

test('canUserModerate allows admin and security, denies student and staff, and recognizes master UID', () => {
  const studentUser: User = {
    id: 'u1',
    name: 'Chidera Eze',
    email: 'chidera@nileuniversity.edu.ng',
    role: 'student'
  };
  const staffUser: User = {
    id: 'u4',
    name: 'Dr. Ngozi Okafor',
    email: 'n.okafor@nileuniversity.edu.ng',
    role: 'staff'
  };
  const adminUser: User = {
    id: 'u2',
    name: 'Campus Administrator',
    email: 'admin@nileuniversity.edu.ng',
    role: 'admin',
    isAdmin: true
  };
  const securityUser: User = {
    id: 'u3',
    name: 'Officer Musa',
    email: 'security.gate@nileuniversity.edu.ng',
    role: 'security'
  };

  assert.equal(canUserModerate(studentUser), false);
  assert.equal(canUserModerate(staffUser), false);
  assert.equal(canUserModerate(adminUser), true);
  assert.equal(canUserModerate(securityUser), true);
  assert.equal(canUserModerate(null), false);
  assert.equal(getRoleDisplayLabel('staff'), 'Staff');
  assert.equal(getRoleDisplayLabel('security'), 'Security');
  assert.equal(getDefaultDepartmentForRole('staff'), 'Academic & Administrative Staff');
  assert.equal(isMasterAdminUser(MASTER_ADMIN_UID), true);
  assert.equal(isMasterAdminUser('u2'), false);
  assert.equal(isMasterAdminUser(null), false);
});

test('expireOldItems marks posts older than threshold as expired', () => {
  const now = new Date('2026-10-24T12:00:00Z');
  const items: CampusItem[] = [
    {
      id: 'recent',
      type: 'found',
      title: 'Oraimo Charger',
      category: 'phone_tech',
      description: 'Found yesterday',
      location: 'Block C',
      dateLostOrFound: '2026-10-23',
      status: 'open',
      holdingLocation: 'finder_holding',
      createdAt: '2026-10-23T10:00:00Z'
    },
    {
      id: 'old-item',
      type: 'found',
      title: 'Old Notebook',
      category: 'books_notes',
      description: 'Found 70 days ago',
      location: 'Library',
      dateLostOrFound: '2026-08-01',
      status: 'open',
      holdingLocation: 'security_main_gate',
      createdAt: '2026-08-01T10:00:00Z'
    }
  ];

  const updated = expireOldItems(items, 60, now);
  assert.equal(updated.find(i => i.id === 'recent')?.status, 'open');
  assert.equal(updated.find(i => i.id === 'old-item')?.status, 'expired');
});

test('expireOldItems preserves claim_requested, verified, and returned items older than 60 days', () => {
  const now = new Date('2026-10-24T12:00:00Z');
  const base: Omit<CampusItem, 'id' | 'status'> = {
    type: 'found',
    title: 'Lab Coat',
    category: 'other',
    description: 'Found 90 days ago',
    location: 'Ubangi House',
    dateLostOrFound: '2026-07-01',
    holdingLocation: 'security_main_gate',
    createdAt: '2026-07-01T10:00:00Z',
  };
  const items: CampusItem[] = [
    { ...base, id: 'open-old', status: 'open' },
    { ...base, id: 'requested-old', status: 'claim_requested' },
    { ...base, id: 'verified-old', status: 'verified' },
    { ...base, id: 'returned-old', status: 'returned' },
  ];

  const updated = expireOldItems(items, 60, now);
  assert.equal(updated.find(i => i.id === 'open-old')?.status, 'expired');
  assert.equal(updated.find(i => i.id === 'requested-old')?.status, 'claim_requested');
  assert.equal(updated.find(i => i.id === 'verified-old')?.status, 'verified');
  assert.equal(updated.find(i => i.id === 'returned-old')?.status, 'returned');
});

test('generateCampusAuditReport computes metrics accurately', () => {
  const items: CampusItem[] = [
    {
      id: '1',
      type: 'found',
      title: 'ID Card',
      category: 'student_id',
      description: 'Found at gate',
      location: 'Main Gate',
      dateLostOrFound: '2026-10-20',
      status: 'returned',
      holdingLocation: 'security_main_gate',
      createdAt: '2026-10-20T10:00:00Z'
    },
    {
      id: '2',
      type: 'found',
      title: 'Keys',
      category: 'keys',
      description: 'Hostel keys',
      location: 'Hostel A',
      dateLostOrFound: '2026-10-22',
      status: 'open',
      holdingLocation: 'security_main_gate',
      createdAt: '2026-10-22T10:00:00Z'
    }
  ];

  const claims: ClaimRecord[] = [
    {
      id: 'c1',
      itemId: '2',
      itemTitle: 'Keys',
      claimantName: 'Tunde',
      claimantEmail: 'tunde@nileuniversity.edu.ng',
      submittedAnswer: 'Room 12B',
      status: 'pending',
      createdAt: '2026-10-23T10:00:00Z'
    }
  ];

  const report = generateCampusAuditReport(items, claims);
  assert.equal(report.totalItems, 2);
  assert.equal(report.totalFound, 2);
  assert.equal(report.totalReturned, 1);
  assert.equal(report.heldAtGate, 1);
  assert.equal(report.returnRate, 50);
  assert.equal(report.pendingClaims, 1);
});

test('generateCampusAuditReport bounds returnRate to [0, 100] when lost items are also returned', () => {
  const items: CampusItem[] = [
    {
      id: 'f1',
      type: 'found',
      title: 'ID Card',
      category: 'student_id',
      description: 'Found at gate',
      location: 'Main Gate',
      dateLostOrFound: '2026-10-20',
      status: 'returned',
      holdingLocation: 'security_main_gate',
      createdAt: '2026-10-20T10:00:00Z'
    },
    {
      id: 'l1',
      type: 'lost',
      title: 'Blue Bottle',
      category: 'other',
      description: 'Recovered by owner',
      location: 'Library',
      dateLostOrFound: '2026-10-21',
      status: 'returned',
      holdingLocation: 'finder_holding',
      createdAt: '2026-10-21T10:00:00Z'
    }
  ];

  const report = generateCampusAuditReport(items, []);
  assert.equal(report.totalFound, 1);
  assert.equal(report.totalLost, 1);
  assert.equal(report.totalReturned, 2);
  assert.equal(report.returnRate, 100);
});

test('canStaffModerateItem restricts Security from finder_holding while allowing Admin and desk items', () => {
  assert.equal(canStaffModerateItem(false, 'finder_holding'), false);
  assert.equal(canStaffModerateItem(false, 'security_main_gate'), true);
  assert.equal(canStaffModerateItem(true, 'finder_holding'), true);
});

test('canFinderManageItemClaims restricts regular finders from managing desk-held items', () => {
  const student: User = {
    id: 'u-student',
    name: 'Aisha Bello',
    email: 'aisha@nileuniversity.edu.ng',
    role: 'student',
  };
  const security: User = {
    id: 'u-sec',
    name: 'Tunde Ade',
    email: 'tunde@nileuniversity.edu.ng',
    role: 'security',
  };
  assert.equal(canFinderManageItemClaims('finder_holding', student), true);
  assert.equal(canFinderManageItemClaims('security_main_gate', student), false);
  assert.equal(canFinderManageItemClaims('library_desk', student), false);
  assert.equal(canFinderManageItemClaims('security_main_gate', security), true);
});

test('findItemsNeedingExpiryPersistence detects items expired on read whose persistedStatus is still open', () => {
  const prevItems: CampusItem[] = [
    {
      id: 'read-expired',
      type: 'found',
      title: 'Blue Pen',
      category: 'other',
      description: 'Found 75 days ago',
      location: 'Block A',
      dateLostOrFound: '2026-08-01',
      status: 'expired',
      persistedStatus: 'open',
      holdingLocation: 'finder_holding',
      createdAt: '2026-08-01T10:00:00Z',
    },
    {
      id: 'already-persisted',
      type: 'found',
      title: 'Old Bottle',
      category: 'other',
      description: 'Already expired in Firestore',
      location: 'Block B',
      dateLostOrFound: '2026-07-01',
      status: 'expired',
      persistedStatus: 'expired',
      holdingLocation: 'finder_holding',
      createdAt: '2026-07-01T10:00:00Z',
    },
  ];

  const nextItems = expireOldItems(prevItems, 60, new Date('2026-10-24T12:00:00Z'));
  const toPersist = findItemsNeedingExpiryPersistence(prevItems, nextItems);
  assert.deepEqual(toPersist, ['read-expired']);

  const marked = markItemsPersistedExpired(nextItems, new Set(toPersist));
  assert.equal(marked[0].persistedStatus, 'expired');
  assert.deepEqual(findItemsNeedingExpiryPersistence(marked, marked), []);
});

test('canStaffModerateItem fails closed for Security when holdingLocation is undefined', () => {
  assert.equal(canStaffModerateItem(false, undefined), false);
  assert.equal(canStaffModerateItem(true, undefined), true);
});

test('generateCampusAuditReport excludes returned and expired items from active desk custody counts', () => {
  const items: CampusItem[] = [
    {
      id: 'g-open', type: 'found', title: 'Keys', category: 'keys', description: '', location: 'Main Campus Gate',
      dateLostOrFound: '2026-12-01', status: 'open', holdingLocation: 'security_main_gate', createdAt: '2026-12-01T10:00:00Z',
    },
    {
      id: 'g-ret', type: 'found', title: 'ID', category: 'student_id', description: '', location: 'Main Campus Gate',
      dateLostOrFound: '2026-12-01', status: 'returned', holdingLocation: 'security_main_gate', createdAt: '2026-12-01T10:00:00Z',
    },
    {
      id: 'g-exp', type: 'found', title: 'Bottle', category: 'water_bottle', description: '', location: 'Main Campus Gate',
      dateLostOrFound: '2026-09-01', status: 'expired', holdingLocation: 'security_main_gate', createdAt: '2026-09-01T10:00:00Z',
    },
    {
      id: 'sa-exp', type: 'found', title: 'Umbrella', category: 'umbrella', description: '', location: 'Student Centre',
      dateLostOrFound: '2026-09-01', status: 'expired', holdingLocation: 'student_affairs_office', createdAt: '2026-09-01T10:00:00Z',
    },
  ];
  const report = generateCampusAuditReport(items, []);
  assert.equal(report.heldAtGate, 1);
  assert.equal(report.heldAtStudentAffairs, 0);
});

test('computeCampusAnalytics groups building aliases, computes aging buckets, and buildShiftHandoverSummary stays PII-free', async () => {
  const { computeCampusAnalytics, buildShiftHandoverSummary } = await import('./admin.ts');
  const nowMs = new Date('2026-12-31T12:00:00Z').getTime();
  const items: CampusItem[] = [
    {
      id: '1', type: 'found', title: 'Calc', category: 'calculator', description: '', location: 'Block A',
      dateLostOrFound: '2026-12-20', status: 'open', holdingLocation: 'security_main_gate',
      custodyStatus: 'confirmed', createdAt: '2026-12-20T12:00:00Z', // 11 days old (>7d)
    },
    {
      id: '2', type: 'found', title: 'Phone', category: 'phone_tech', description: '', location: 'Niger House',
      dateLostOrFound: '2026-12-10', status: 'verified', holdingLocation: 'library_desk',
      custodyStatus: 'confirmed', createdAt: '2026-12-10T12:00:00Z', // 21 days old (>14d)
    },
    {
      id: '3', type: 'found', title: 'Bottle', category: 'water_bottle', description: '', location: 'Main Campus Gate',
      dateLostOrFound: '2026-11-25', status: 'open', holdingLocation: 'student_affairs_office',
      custodyStatus: 'awaiting_dropoff', createdAt: '2026-11-25T12:00:00Z', // 36 days old (>30d)
    },
    {
      id: '4', type: 'found', title: 'Keys', category: 'keys', description: '', location: 'Niger House',
      dateLostOrFound: '2026-12-29', status: 'returned', holdingLocation: 'security_main_gate',
      createdAt: '2026-12-29T12:00:00Z', // 2 days
    },
  ];
  const analytics = computeCampusAnalytics(items, [], nowMs);
  assert.equal(analytics.activeCustodyTotal, 3);
  assert.equal(analytics.awaitingDropoffTotal, 1);
  assert.equal(analytics.unclaimedAging.over7Days, 3);
  assert.equal(analytics.unclaimedAging.over14Days, 2);
  assert.equal(analytics.unclaimedAging.over30Days, 1);
  assert.equal(analytics.medianDaysToReturn, 2.5);
  // Block A + Niger House + Niger House merged into a single hotspot count of 3!
  assert.equal(analytics.buildingHotspots[0].location, 'Niger House');
  assert.equal(analytics.buildingHotspots[0].count, 3);

  const summary = buildShiftHandoverSummary(items, 4, 'Main Gate', new Date(nowMs));
  assert.ok(summary.includes('Active custody items: 3'));
  assert.ok(summary.includes('Awaiting drop-off: 1'));
  assert.ok(summary.includes('Verified / ready for pickup: 1'));
  assert.ok(summary.includes('Pending claims to review: 4'));
  assert.ok(!summary.includes('@'));
});

