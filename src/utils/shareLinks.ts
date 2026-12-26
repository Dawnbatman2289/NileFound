/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure helpers for shareable /item/:id deep links, sanitized public preview titles,
 * and 1-tap WhatsApp share URLs (strictly PII-free).
 */

import { CampusItem, ItemCategory, ItemType } from '../types/index.ts';

const VALID_ITEM_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function parseItemIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/item\/([a-zA-Z0-9_-]{1,128})\/?$/);
  return match ? match[1] : null;
}

export function buildItemShareUrl(itemId: string, origin?: string): string {
  if (!VALID_ITEM_ID_RE.test(itemId)) return origin || '/';
  const resolvedOrigin =
    origin || (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  return `${resolvedOrigin}/item/${encodeURIComponent(itemId)}`;
}

export function getSanitizedPublicTitle(params: {
  title: string;
  type: ItemType;
  category: ItemCategory;
}): string {
  if (params.category === 'student_id') {
    return params.type === 'found'
      ? 'A student ID card was found'
      : 'A student ID card was reported lost';
  }
  return params.title.trim().slice(0, 100);
}

export function buildWhatsAppItemShareUrl(
  item: Pick<CampusItem, 'id' | 'title' | 'type' | 'category' | 'location'>,
  origin?: string
): string {
  const safeTitle = getSanitizedPublicTitle(item);
  const label = item.type === 'found' ? 'Found on campus' : 'Lost on campus';
  const shareUrl = buildItemShareUrl(item.id, origin);
  const text = `${label} (NileFound): ${safeTitle} near ${item.location}.\nView or claim with your @nileuniversity.edu.ng email:\n${shareUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildWhatsAppHandoverFollowUpUrl(
  itemTitle: string,
  itemId: string,
  origin?: string
): string {
  const shareUrl = buildItemShareUrl(itemId, origin);
  const text = `Hi! Following up on our approved NileFound handover for "${itemTitle.slice(0, 80)}". Let's coordinate pickup in the NileFound handover chat: ${shareUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
