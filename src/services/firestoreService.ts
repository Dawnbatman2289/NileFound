/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Barrel re-export for NileFound Firestore domain modules.
 */

export type {
  UserRoleRecord,
  ItemPrivateDetails,
  ClaimPrivateDetails,
  ItemPage,
  ClaimsCursor,
  ClaimsPage,
  ClaimMessagesPage,
  RolesPage,
  CampusAuditCounts,
  CampusStats,
  ItemIntakeRecord,
} from './firestore/helpers.ts';

export {
  isConfiguredAdmin,
  fetchUserRole,
  assignUserRoleByEmail,
  revokeStaffRole,
  fetchRolesPage,
} from './firestore/roles.ts';

export {
  subscribeToRealtimeItems,
  fetchItemsPage,
  fetchActiveCustodyItems,
  fetchUserAuthoredItems,
  fetchItemsByIds,
  syncPublicPreviewStatus,
  fetchMatchCandidatesFromFirestore,
  fetchItemFullPhoto,
  fetchItemFullPhotos,
  saveItemToFirestore,
  fetchItemPrivateDetails,
  fetchApprovedHandoverContact,
  updateItemStatusInFirestore,
  updateItemDetailsInFirestore,
  confirmItemCustodyInFirestore,
  expireItemsInFirestore,
  expireItemsBatchWithAudit,
  fetchCampusAuditCounts,
  fetchCampusStatsDoc,
  syncCampusStatsDoc,
  deleteItemFromFirestore,
  type FetchCampusAuditCountsOptions,
  type SavedItemResult,
  type EditableItemDetails,
  type DeleteItemOptions,
} from './firestore/items.ts';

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
} from './firestore/intake.ts';

export {
  fetchClaimPrivateDetails,
  subscribeToRealtimeClaims,
  fetchMoreClaimsPage,
  saveClaimToFirestore,
  resubmitClaimInFirestore,
  updateClaimStatusInFirestore,
  withdrawClaimInFirestore,
} from './firestore/claims.ts';

export {
  sanitizeAuditSummary,
  recordAuditLog,
  fetchAuditLogsPage,
  fetchAuditLogs,
  type AuditLogsPage,
  type FetchAuditLogsOptions,
} from './firestore/auditLogs.ts';

export { syncUserProfile } from './firestore/profile.ts';

export {
  subscribeToRealtimeNotifications,
  saveNotificationToFirestore,
  markNotificationAsReadInFirestore,
  markNotificationsReadInFirestore,
} from './firestore/notifications.ts';

export {
  subscribeToClaimMessages,
  fetchOlderClaimMessages,
  sendClaimMessageToFirestore,
} from './firestore/chat.ts';
