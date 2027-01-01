/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ItemType = 'lost' | 'found';

export type ItemCategory =
  | 'student_id'
  | 'phone_tech'
  | 'power_bank'
  | 'calculator'
  | 'flash_drive'
  | 'keys'
  | 'bag_backpack'
  | 'lab_coat_clothing'
  | 'books_notes'
  | 'wallet_cards'
  | 'water_bottle'
  | 'glasses_watch'
  | 'earbuds_audio'
  | 'umbrella'
  | 'other';

export type ItemStatus =
  | 'open'
  | 'claim_requested'
  | 'verified'
  | 'returned'
  | 'expired';

export type HoldingLocation =
  | 'finder_holding'
  | 'security_main_gate'
  | 'student_affairs_office'
  | 'faculty_officer'
  | 'library_desk';

/** The 4 physical campus custody desks (excludes peer-to-peer finder_holding). */
export const DESK_HOLDING_LOCATIONS: readonly HoldingLocation[] = [
  'security_main_gate',
  'student_affairs_office',
  'faculty_officer',
  'library_desk',
] as const;

export type IntakeChannel =
  | 'student_post'
  | 'desk_walkin'
  | 'phone'
  | 'whatsapp'
  | 'email'
  | 'patrol';

export type HandoverMethod =
  | 'student_id'
  | 'staff_id'
  | 'verification_question'
  | 'serial_match'
  | 'other';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface CampusItem {
  id: string;
  type: ItemType;
  title: string;
  category: ItemCategory;
  description: string;
  location: string;
  locationDetails?: string;
  dateLostOrFound: string; // ISO date string
  status: ItemStatus;
  persistedStatus?: ItemStatus; // Client-only tracking of stored Firestore status before read-time expiry
  holdingLocation: HoldingLocation;
  custodyStatus?: 'awaiting_dropoff' | 'confirmed';
  authorId?: string;
  thumbUrl?: string; // Firebase Storage thumbnail HTTPS URL or legacy inline feed thumbnail
  imageUrl?: string; // Firebase Storage primary full-photo HTTPS URL or legacy preview
  imageUrls?: string[]; // Up to 3 Firebase Storage full-photo HTTPS URLs
  mediaCount?: number; // Number of lazy-loaded Firestore fallback photo subdocs (1 to 3)
  photoFile?: File; // transient client-only compressed primary File uploaded to Cloud Storage on submit
  photoFiles?: File[]; // transient client-only compressed Files (up to 3) uploaded to Cloud Storage on submit
  thumbFile?: File; // transient client-only compressed thumbnail File uploaded to Cloud Storage on submit
  isSensitiveId?: boolean; // If true, photos are blurred/partial
  // Hidden verification question set by finder
  verificationQuestion?: string;
  verificationAnswer?: string; // stored privately in secrets/verification subcollection
  // Optional non-PII Officer Rapid Intake fields (never store shelfBin or walk-in contact here)
  refCode?: string;
  intakeChannel?: IntakeChannel;
  brand?: string;
  color?: string;
  // Contact & privacy
  anonymousContactChannel?: 'whatsapp_relay' | 'security_desk';
  reportedByEmailDomain?: string; // e.g. "nileuniversity.edu.ng"
  createdAt: string;
}

/** Staff-only subdoc stored at /items/{itemId}/private/intake (all 16 fields from firestore.rules). */
export interface ItemIntakeRecord {
  shelfBin?: string;
  intakeAt?: string;
  loggedByUid: string;
  finderName?: string;
  finderContact?: string;
  finderAnonymous?: boolean;
  ownerName?: string;
  ownerMatricOrStaffId?: string;
  ownerContact?: string;
  staffNotes?: string;
  handoverMethod?: HandoverMethod;
  collectorName?: string;
  collectorIdRef?: string;
  handedOverByUid?: string;
  handedOverAt?: string;
  updatedAt: string;
}

export interface MatchScoreResult {
  score: number; // 0 - 100
  reasons: string[];
  isLikelyMatch: boolean;
  isDuplicateCandidate: boolean;
}

export interface FieldInterviewQuestion {
  id: string;
  target: 'student' | 'security' | 'finder' | 'student_affairs';
  question: string;
  objective: string;
  sampleResponses?: string[];
}

export interface ReportPrefill {
  type?: ItemType;
  title?: string;
  category?: ItemCategory;
  location?: string;
  holdingLocation?: HoldingLocation;
}

export type UserRole = 'student' | 'staff' | 'security' | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  matricNumber?: string;
  department?: string;
  isAdmin?: boolean;
}

export interface ClaimRecord {
  id: string;
  itemId: string;
  itemTitle: string;
  claimantName: string;
  claimantEmail: string;
  claimantId?: string;
  finderId?: string;
  holdingLocation?: HoldingLocation;
  submittedAnswer: string;
  privateLoaded?: boolean;
  status: 'pending' | 'approved' | 'rejected';
  resubmitted?: boolean;
  createdAt: string;
}

export type NotificationType =
  | 'claim_received'
  | 'claim_approved'
  | 'claim_rejected'
  | 'chat_message'
  | 'match_alert'
  | 'item_returned'
  | 'custody_confirmed';

export interface CampusNotification {
  id: string;
  recipientUid: string; // user UID or 'admin'
  fromUid: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  itemId?: string;
  claimId?: string;
  sourceItemId?: string;
  linkTab?: 'feed' | 'admin';
  itemTitle?: string;
}

export type ChatSenderRole = 'Finder' | 'Claimant' | 'Campus Security' | 'Admin';

export interface ClaimMessage {
  id: string;
  claimId: string;
  senderId: string;
  senderRole: ChatSenderRole;
  text: string;
  createdAt: string;
}

export interface DemoPersonaOption {
  badge: string;
  initial: string;
  badgeClass: string;
  buttonLabel: string;
  description: string;
  user: User;
}

/**
 * Legacy 6-action audit enum kept for backwards compatibility with AuditLogTab.tsx.
 * M4 will migrate AuditLogTab.tsx to the full 10-action `AuditAction` union below.
 */
export type AuditLogAction =
  | 'custody_confirmed'
  | 'claim_approved'
  | 'claim_rejected'
  | 'item_returned'
  | 'item_deleted'
  | 'role_changed';

/** Full 10-action audit log enum matching firestore.rules. */
export type AuditAction =
  | AuditLogAction
  | 'item_logged'
  | 'item_edited'
  | 'items_expired'
  | 'direct_handover';

/** The 9 audit actions readable by Campus Security (excludes role_changed). */
export const SECURITY_AUDIT_ACTIONS: readonly AuditAction[] = [
  'custody_confirmed',
  'claim_approved',
  'claim_rejected',
  'item_returned',
  'item_deleted',
  'item_logged',
  'item_edited',
  'items_expired',
  'direct_handover',
] as const;

export type AuditLogTargetType = 'item' | 'claim' | 'role';

export interface AuditLogEntry {
  id: string;
  action: AuditLogAction;
  actorId: string;
  actorRole: UserRole;
  targetType: AuditLogTargetType;
  targetId: string;
  summary: string;
  createdAt: string;
}

/** Extended audit log record supporting all 10 actions from firestore.rules. */
export interface AuditLogRecord extends Omit<AuditLogEntry, 'action'> {
  action: AuditAction;
}

/** Admin-synced summary snapshot stored at /stats/campus. */
export interface CampusStats {
  totalItems: number;
  totalFound: number;
  foundReturned: number;
  totalReturned: number;
  custodyCount: number;
  awaitingCustodyCount: number;
  pendingClaimsCount: number;
  updatedAt: string;
  updatedByUid: string;
}

export interface CampusAuditCounts {
  totalItems: number;
  totalFound: number;
  foundReturned: number;
  totalReturned: number;
  custodyCount: number;
  awaitingCustodyCount: number;
  pendingClaimsCount: number;
  /** Per-metric flag set to true when the capped limit(50) count query reached 50 (display as "50+"). */
  isCapped?: Partial<Record<
    | 'totalItems'
    | 'totalFound'
    | 'foundReturned'
    | 'totalReturned'
    | 'custodyCount'
    | 'awaitingCustodyCount'
    | 'pendingClaimsCount',
    boolean
  >>;
  source?: 'count_query' | 'stats_doc';
}

