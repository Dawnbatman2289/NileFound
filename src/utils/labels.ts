/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared human-readable label formatters for NileFound enums.
 * Eliminates raw enum strings (e.g. `security_main_gate`, `claim_requested`) in UI.
 */

import {
  AuditAction,
  HandoverMethod,
  HoldingLocation,
  IntakeChannel,
  ItemCategory,
  ItemStatus,
} from '../types/index.ts';
import { CATEGORIES } from '../config/catalog.ts';
import { HOLDING_LOCATION_META } from '../config/locations.ts';

const CATEGORY_LABELS: ReadonlyMap<string, string> = new Map(
  CATEGORIES.map((c) => [c.id, c.label])
);

const ITEM_STATUS_LABELS: Record<ItemStatus, string> = {
  open: 'Open',
  claim_requested: 'Claim Requested',
  verified: 'Verified — Ready for Pickup',
  returned: 'Returned',
  expired: 'Expired',
};

const INTAKE_CHANNEL_LABELS: Record<IntakeChannel, string> = {
  student_post: 'Student Self-Post',
  desk_walkin: 'Desk Walk-in',
  phone: 'Phone Call',
  whatsapp: 'WhatsApp Message',
  email: 'Email',
  patrol: 'Campus Patrol',
};

const HANDOVER_METHOD_LABELS: Record<HandoverMethod, string> = {
  student_id: 'Nile Student ID Checked',
  staff_id: 'Staff ID Checked',
  verification_question: 'Verification Question Matched',
  serial_match: 'Serial / IMEI Matched',
  other: 'Other Verified Proof',
};

const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  custody_confirmed: 'Custody Confirmed',
  claim_approved: 'Claim Approved',
  claim_rejected: 'Claim Rejected',
  item_returned: 'Item Returned',
  item_deleted: 'Item Deleted',
  role_changed: 'Role Changed',
  item_logged: 'Item Logged',
  item_edited: 'Item Edited',
  items_expired: 'Items Expired',
  direct_handover: 'Direct Handover',
};

function humanizeFallback(value: string): string {
  const cleaned = value.trim().replace(/[_-]+/g, ' ');
  if (!cleaned) return 'Unknown';
  return cleaned.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

export function formatHoldingLocationLabel(holding?: HoldingLocation | string | null): string {
  if (!holding) return 'Campus Desk';
  const meta = HOLDING_LOCATION_META[holding as HoldingLocation];
  return meta ? meta.label : humanizeFallback(holding);
}

export function formatHoldingLocationShort(holding?: HoldingLocation | string | null): string {
  if (!holding) return 'Desk';
  const meta = HOLDING_LOCATION_META[holding as HoldingLocation];
  return meta ? meta.shortLabel : humanizeFallback(holding);
}

export function formatHoldingLocationHint(holding?: HoldingLocation | string | null): string {
  if (!holding) return 'Confirm current desk hours before visiting.';
  const meta = HOLDING_LOCATION_META[holding as HoldingLocation];
  return meta ? meta.buildingHint : 'Confirm current desk hours before visiting.';
}

export function formatCategoryLabel(category?: ItemCategory | string | null): string {
  if (!category) return 'Other Item';
  return CATEGORY_LABELS.get(category) ?? humanizeFallback(category);
}

export function formatItemStatusLabel(status?: ItemStatus | string | null): string {
  if (!status) return 'Open';
  return ITEM_STATUS_LABELS[status as ItemStatus] ?? humanizeFallback(status);
}

export function formatIntakeChannelLabel(channel?: IntakeChannel | string | null): string {
  if (!channel) return 'Student Self-Post';
  return INTAKE_CHANNEL_LABELS[channel as IntakeChannel] ?? humanizeFallback(channel);
}

export function formatHandoverMethodLabel(method?: HandoverMethod | string | null): string {
  if (!method) return 'Verified at Desk';
  return HANDOVER_METHOD_LABELS[method as HandoverMethod] ?? humanizeFallback(method);
}

export function formatAuditActionLabel(action?: AuditAction | string | null): string {
  if (!action) return 'Moderation Action';
  return AUDIT_ACTION_LABELS[action as AuditAction] ?? humanizeFallback(action);
}
