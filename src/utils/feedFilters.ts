import { CampusItem, DESK_HOLDING_LOCATIONS, ItemType } from '../types/index.ts';
import {
  getLocationSearchText,
  isCustomLocation,
  OTHER_LOCATION_FILTER_VALUE,
  resolveLocationEntry,
} from '../config/locations.ts';

export type FeedStatusFilter = 'all' | 'active' | 'claimed' | 'resolved' | 'expired';
export type FeedDateFilter = 'all' | '24h' | '7d';
export type FeedSortOption = 'newest' | 'date_desc' | 'desk_first' | 'urgent';

export interface FeedFilterOptions {
  searchTerm?: string;
  type?: 'all' | ItemType;
  category?: string;
  location?: string;
  status?: FeedStatusFilter;
  dateRange?: FeedDateFilter;
  sortBy?: FeedSortOption;
  now?: number;
}

const STATUS_LABELS = new Map<FeedStatusFilter, ReadonlyArray<CampusItem['status']>>([
  ['active', ['open']],
  ['claimed', ['claim_requested', 'verified']],
  ['resolved', ['returned']],
  ['expired', ['expired']],
]);

const DESK_SET: ReadonlySet<string> = new Set(DESK_HOLDING_LOCATIONS);
const URGENT_CATEGORIES: ReadonlySet<string> = new Set([
  'student_id',
  'phone_tech',
  'wallet_cards',
  'keys',
]);

function matchesStatusFilter(
  itemStatus: CampusItem['status'],
  statusFilter: FeedStatusFilter | undefined,
  hasSearch: boolean
): boolean {
  if (!statusFilter || statusFilter === 'all') {
    return hasSearch || itemStatus !== 'expired';
  }
  const allowed = STATUS_LABELS.get(statusFilter);
  return allowed ? allowed.includes(itemStatus) : true;
}

function getDateLimitMs(dateRange: FeedDateFilter | undefined): number | null {
  if (dateRange === '24h') return 24 * 60 * 60 * 1000;
  if (dateRange === '7d') return 7 * 24 * 60 * 60 * 1000;
  return null;
}

function matchesLocationFilter(itemLocation: string, selectedLocation: string): boolean {
  if (selectedLocation === OTHER_LOCATION_FILTER_VALUE) {
    return isCustomLocation(itemLocation);
  }
  if (itemLocation === selectedLocation) return true;
  const selectedEntry = resolveLocationEntry(selectedLocation);
  if (!selectedEntry) return false;
  const itemEntry = resolveLocationEntry(itemLocation);
  return itemEntry?.id === selectedEntry.id;
}

function matchesSearchTerm(item: CampusItem, search: string): boolean {
  if (!search) return true;
  const title = item.type === 'found' && item.category === 'student_id'
    ? 'a student id card was found'
    : item.title.toLowerCase();
  const locationText = getLocationSearchText(item.location);
  const searchable = [
    title,
    item.description,
    locationText,
    item.locationDetails ?? '',
    item.refCode ?? '',
    item.brand ?? '',
    item.color ?? '',
  ]
    .join(' ')
    .toLowerCase();
  return searchable.includes(search);
}

function toTimestampMs(value?: string): number {
  if (!value) return 0;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

function sortCampusItems(items: CampusItem[], sortBy: FeedSortOption): CampusItem[] {
  const copy = [...items];
  switch (sortBy) {
    case 'newest':
      return copy.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
    case 'date_desc':
      return copy.sort(
        (a, b) =>
          toTimestampMs(b.dateLostOrFound) - toTimestampMs(a.dateLostOrFound) ||
          toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
      );
    case 'desk_first':
      return copy.sort((a, b) => {
        const aDesk = DESK_SET.has(a.holdingLocation) ? 1 : 0;
        const bDesk = DESK_SET.has(b.holdingLocation) ? 1 : 0;
        if (bDesk !== aDesk) return bDesk - aDesk;
        return toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      });
    case 'urgent':
      return copy.sort((a, b) => {
        const aUrgent = URGENT_CATEGORIES.has(a.category) && (a.status === 'open' || a.status === 'claim_requested') ? 1 : 0;
        const bUrgent = URGENT_CATEGORIES.has(b.category) && (b.status === 'open' || b.status === 'claim_requested') ? 1 : 0;
        if (bUrgent !== aUrgent) return bUrgent - aUrgent;
        return toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      });
    default:
      return copy;
  }
}

export function filterCampusItems(items: CampusItem[], options: FeedFilterOptions = {}): CampusItem[] {
  const search = options.searchTerm?.trim().toLowerCase() ?? '';
  const now = options.now ?? Date.now();
  const dateLimit = getDateLimitMs(options.dateRange);

  const filtered = items.filter((item) => {
    if (options.type && options.type !== 'all' && item.type !== options.type) return false;
    if (options.category && options.category !== 'all' && item.category !== options.category) return false;
    if (options.location && options.location !== 'all' && !matchesLocationFilter(item.location, options.location)) {
      return false;
    }
    if (!matchesStatusFilter(item.status, options.status, Boolean(search))) return false;
    if (dateLimit !== null) {
      const createdMs = new Date(item.createdAt).getTime();
      const age = now - createdMs;
      if (Number.isNaN(createdMs) || age < 0 || age > dateLimit) return false;
    }
    return matchesSearchTerm(item, search);
  });

  return options.sortBy ? sortCampusItems(filtered, options.sortBy) : filtered;
}
