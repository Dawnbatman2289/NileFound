import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckSquare, Printer, Search, Trash2, X } from 'lucide-react';
import { CampusItem, ClaimRecord, HoldingLocation, ItemCategory, ItemStatus, ItemType } from '../../types/index.ts';
import { CATEGORIES } from '../../config/catalog.ts';
import { getUnlistedLocationCounts, HOLDING_LOCATION_META } from '../../config/locations.ts';
import { formatCategoryLabel, formatHoldingLocationShort, formatItemStatusLabel } from '../../utils/labels.ts';
import { formatDateDDMMYYYY, formatRelativeTime } from '../../utils/dateFormatter.ts';
import {
  ADMIN_ACCENT_TEXT,
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_SECONDARY,
  ADMIN_CARD,
  ADMIN_INPUT,
  ADMIN_SELECT,
  isPointerOutsideDialog,
} from './adminStyles.ts';

type SortMode = 'newest' | 'oldest' | 'expiring_soon' | 'most_claims';
type AgingFilter = 'all' | 'over7' | 'over14' | 'over30';

interface AllItemsTabProps {
  items: CampusItem[];
  claims?: ClaimRecord[];
  isAdmin: boolean;
  canInspect: boolean;
  hasMoreItems?: boolean;
  isLoadingMoreItems?: boolean;
  initialStatusFilter?: 'all' | ItemStatus;
  onStatusFilterApplied?: () => void;
  onLoadMoreItems?: () => Promise<void> | void;
  onLoadAllItems?: () => Promise<CampusItem[] | null | void>;
  onSelectItem: (item: CampusItem) => void;
  onRequestDelete: (item: CampusItem) => void;
  onPrintTag?: (item: CampusItem) => void;
  onUpdateItemStatus: (itemId: string, status: CampusItem['status']) => Promise<boolean> | void;
  onDeleteItem?: (itemId: string) => Promise<boolean> | void;
  onSuccessNotice: (msg: string) => void;
  onErrorNotice: (msg: string) => void;
  onRefreshAudit: () => void;
}

type PendingConfirmAction =
  | { kind: 'single_status'; item: CampusItem; nextStatus: ItemStatus }
  | { kind: 'batch_status'; ids: string[]; nextStatus: ItemStatus }
  | { kind: 'batch_delete'; ids: string[] };

const DAY_MS = 24 * 60 * 60 * 1000;

export const AllItemsTab: React.FC<AllItemsTabProps> = ({
  items,
  claims = [],
  isAdmin,
  canInspect,
  hasMoreItems = false,
  isLoadingMoreItems = false,
  initialStatusFilter,
  onStatusFilterApplied,
  onLoadMoreItems,
  onLoadAllItems,
  onSelectItem,
  onRequestDelete,
  onPrintTag,
  onUpdateItemStatus,
  onDeleteItem,
  onSuccessNotice,
  onErrorNotice,
  onRefreshAudit,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ItemType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ItemStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ItemCategory>('all');
  const [deskFilter, setDeskFilter] = useState<'all' | HoldingLocation>('all');
  const [agingFilter, setAgingFilter] = useState<AgingFilter>('all');
  const [unlistedFilter, setUnlistedFilter] = useState<string>('');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [busyRowIds, setBusyRowIds] = useState<Set<string>>(() => new Set());
  const [isLoadingAll, setIsLoadingAll] = useState(false);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);

  const confirmDialogRef = useRef<HTMLDialogElement>(null);
  const cancelConfirmBtnRef = useRef<HTMLButtonElement>(null);
  const pointerOutsideRef = useRef(false);

  useEffect(() => {
    if (initialStatusFilter) {
      setStatusFilter(initialStatusFilter);
      onStatusFilterApplied?.();
    }
  }, [initialStatusFilter, onStatusFilterApplied]);

  useEffect(() => {
    const dialog = confirmDialogRef.current;
    if (!dialog) return;
    if (pendingConfirm) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          // Strict mode guard
        }
      }
      const timer = window.setTimeout(() => cancelConfirmBtnRef.current?.focus(), 10);
      return () => window.clearTimeout(timer);
    }
    if (dialog.open) dialog.close();
    return undefined;
  }, [pendingConfirm]);

  const unlistedPlaces = useMemo(() => getUnlistedLocationCounts(items).slice(0, 10), [items]);

  const pendingClaimsByItemId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of claims) {
      if (c.status === 'pending') {
        counts.set(c.itemId, (counts.get(c.itemId) ?? 0) + 1);
      }
    }
    return counts;
  }, [claims]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const unlistedLower = unlistedFilter.trim().toLowerCase();
    const nowMs = Date.now();

    const filtered = items.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (deskFilter !== 'all' && item.holdingLocation !== deskFilter) return false;
      if (unlistedLower && item.location.trim().toLowerCase() !== unlistedLower) return false;

      if (agingFilter !== 'all') {
        const ageDays = (nowMs - new Date(item.createdAt).getTime()) / DAY_MS;
        if (Number.isNaN(ageDays)) return false;
        if (agingFilter === 'over7' && ageDays <= 7) return false;
        if (agingFilter === 'over14' && ageDays <= 14) return false;
        if (agingFilter === 'over30' && ageDays <= 30) return false;
      }

      if (q) {
        const haystack = [
          item.title,
          item.refCode ?? '',
          item.location,
          item.locationDetails ?? '',
          item.brand ?? '',
          item.color ?? '',
          item.description,
          formatCategoryLabel(item.category),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return filtered.sort((a, b) => {
      if (sortMode === 'oldest') {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sortMode === 'expiring_soon') {
        const aOpen = a.status === 'open' ? 0 : 1;
        const bOpen = b.status === 'open' ? 0 : 1;
        if (aOpen !== bOpen) return aOpen - bOpen;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sortMode === 'most_claims') {
        const diff = (pendingClaimsByItemId.get(b.id) ?? 0) - (pendingClaimsByItemId.get(a.id) ?? 0);
        if (diff !== 0) return diff;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [items, searchQuery, typeFilter, statusFilter, categoryFilter, deskFilter, agingFilter, unlistedFilter, sortMode, pendingClaimsByItemId]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
    typeFilter !== 'all' ||
    statusFilter !== 'all' ||
    categoryFilter !== 'all' ||
    deskFilter !== 'all' ||
    agingFilter !== 'all' ||
    unlistedFilter
  );

  const clearAllFilters = () => {
    setSearchQuery('');
    setTypeFilter('all');
    setStatusFilter('all');
    setCategoryFilter('all');
    setDeskFilter('all');
    setAgingFilter('all');
    setUnlistedFilter('');
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const visibleIds = useMemo(() => filteredItems.map((i) => i.id), [filteredItems]);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const applySingleStatus = async (item: CampusItem, nextStatus: ItemStatus) => {
    setBusyRowIds((prev) => new Set(prev).add(item.id));
    try {
      const ok = await onUpdateItemStatus(item.id, nextStatus);
      if (ok === false) {
        onErrorNotice(`Could not update status for "${item.title}".`);
        return;
      }
      onSuccessNotice(`Updated "${item.title}" to ${formatItemStatusLabel(nextStatus)}.`);
      onRefreshAudit();
    } finally {
      setBusyRowIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  };

  const handleStatusChangeRequest = (item: CampusItem, nextStatus: ItemStatus) => {
    if (nextStatus === item.status) return;
    if (nextStatus === 'returned' || nextStatus === 'expired') {
      setPendingConfirm({ kind: 'single_status', item, nextStatus });
      return;
    }
    void applySingleStatus(item, nextStatus);
  };

  const executeConfirmedAction = async () => {
    const action = pendingConfirm;
    if (!action) return;
    setPendingConfirm(null);

    if (action.kind === 'single_status') {
      await applySingleStatus(action.item, action.nextStatus);
      return;
    }

    setIsBatchRunning(true);
    try {
      let okCount = 0;
      let failCount = 0;
      if (action.kind === 'batch_status') {
        for (const id of action.ids) {
          const ok = await onUpdateItemStatus(id, action.nextStatus);
          if (ok === false) failCount += 1;
          else okCount += 1;
        }
        onSuccessNotice(
          `Updated ${okCount} ${okCount === 1 ? 'item' : 'items'} to ${formatItemStatusLabel(action.nextStatus)}${failCount > 0 ? ` (${failCount} failed)` : ''}.`
        );
      } else if (action.kind === 'batch_delete' && onDeleteItem) {
        for (const id of action.ids) {
          const ok = await onDeleteItem(id);
          if (ok === false) failCount += 1;
          else okCount += 1;
        }
        onSuccessNotice(
          `Deleted ${okCount} ${okCount === 1 ? 'item' : 'items'}${failCount > 0 ? ` (${failCount} failed)` : ''}.`
        );
      }
      setSelectedIds(new Set());
      onRefreshAudit();
    } finally {
      setIsBatchRunning(false);
    }
  };

  const selectedArray = useMemo(() => [...selectedIds].filter((id) => items.some((i) => i.id === id)), [selectedIds, items]);

  const confirmCopy = useMemo(() => {
    if (!pendingConfirm) return null;
    if (pendingConfirm.kind === 'single_status') {
      return {
        title: `Mark item as ${formatItemStatusLabel(pendingConfirm.nextStatus)}?`,
        body: `Update "${pendingConfirm.item.title}" to ${formatItemStatusLabel(pendingConfirm.nextStatus)}. This changes visibility and custody tracking immediately.`,
        cta: `Mark ${formatItemStatusLabel(pendingConfirm.nextStatus)}`,
        danger: pendingConfirm.nextStatus === 'expired',
      };
    }
    if (pendingConfirm.kind === 'batch_status') {
      return {
        title: `Update ${pendingConfirm.ids.length} selected items?`,
        body: `Mark ${pendingConfirm.ids.length} selected campus ${pendingConfirm.ids.length === 1 ? 'notice' : 'notices'} as ${formatItemStatusLabel(pendingConfirm.nextStatus)}.`,
        cta: `Mark ${pendingConfirm.ids.length} ${formatItemStatusLabel(pendingConfirm.nextStatus)}`,
        danger: pendingConfirm.nextStatus === 'expired',
      };
    }
    return {
      title: `Delete ${pendingConfirm.ids.length} selected items?`,
      body: `This permanently removes ${pendingConfirm.ids.length} selected ${pendingConfirm.ids.length === 1 ? 'item' : 'items'} along with claims and private records. This cannot be undone.`,
      cta: `Delete ${pendingConfirm.ids.length} Items`,
      danger: true,
    };
  }, [pendingConfirm]);

  return (
    <div className={`${ADMIN_CARD} overflow-hidden`}>
      <div className="p-5 border-b border-[#C4BBAF] dark:border-[#3E3931] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif font-bold text-base">Master Inventory Control</h3>
          <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] mt-0.5">
            Search, filter, batch-manage, and inspect all loaded campus notices.
          </p>
        </div>
        <span className="text-xs text-[#5C554C] dark:text-[#A8A095] font-mono">
          Showing {filteredItems.length} of {items.length}{hasMoreItems ? '+' : ''}
        </span>
      </div>

      {/* Filter & Search Bar */}
      <search aria-label="Search and filter inventory" className="p-4 sm:p-5 border-b border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF]/55 dark:bg-[#141311]/55 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#5C554C] dark:text-[#A8A095] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, ref code, building, brand, color…"
              aria-label="Search inventory items"
              className={`${ADMIN_INPUT} pl-9`}
            />
          </div>
          {hasActiveFilters && (
            <button type="button" onClick={clearAllFilters} className={ADMIN_BTN_SECONDARY}>
              <X className="w-4 h-4" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <select aria-label="Filter by type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | ItemType)} className={ADMIN_SELECT}>
            <option value="all">All Types</option>
            <option value="found">Found</option>
            <option value="lost">Lost</option>
          </select>

          <select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | ItemStatus)} className={ADMIN_SELECT}>
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="claim_requested">Claim Requested</option>
            <option value="verified">Verified</option>
            <option value="returned">Returned</option>
            <option value="expired">Expired</option>
          </select>

          <select aria-label="Filter by category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value as 'all' | ItemCategory)} className={ADMIN_SELECT}>
            <option value="all">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>

          <select aria-label="Filter by holding desk" value={deskFilter} onChange={(e) => setDeskFilter(e.target.value as 'all' | HoldingLocation)} className={ADMIN_SELECT}>
            <option value="all">All Locations</option>
            {(Object.keys(HOLDING_LOCATION_META) as HoldingLocation[]).map((key) => (
              <option key={key} value={key}>{HOLDING_LOCATION_META[key].shortLabel}</option>
            ))}
          </select>

          <select aria-label="Filter by aging" value={agingFilter} onChange={(e) => setAgingFilter(e.target.value as AgingFilter)} className={ADMIN_SELECT}>
            <option value="all">Any Age</option>
            <option value="over7">&gt; 7 days old</option>
            <option value="over14">&gt; 14 days old</option>
            <option value="over30">&gt; 30 days old</option>
          </select>

          <select aria-label="Sort inventory" value={sortMode} onChange={(e) => setSortMode(e.target.value as SortMode)} className={ADMIN_SELECT}>
            <option value="newest">Sort: Newest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="expiring_soon">Sort: Expiring Soon</option>
            <option value="most_claims">Sort: Most Claims</option>
          </select>
        </div>
      </search>

      {/* Clickable Unlisted Places Chips */}
      {unlistedPlaces.length > 0 && (
        <div className="px-5 py-3 border-b border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#141311]">
          <p className="text-xs font-semibold text-[#4A443C] dark:text-[#CEC7BB] mb-2">
            Unlisted places typed under &quot;Other&quot; — click a chip to filter:
          </p>
          <div className="flex flex-wrap gap-2">
            {unlistedPlaces.map((place) => {
              const active = unlistedFilter.toLowerCase() === place.location.toLowerCase();
              return (
                <button
                  key={place.location}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setUnlistedFilter(active ? '' : place.location)}
                  className={`min-h-[34px] text-xs px-2.5 py-1 rounded-full border transition-colors cursor-pointer max-w-full break-words ${
                    active
                      ? 'bg-[#0F6E6E] text-white border-[#0F6E6E] font-semibold'
                      : 'border-[#857C70] dark:border-[#787065] text-[#1F1B16] dark:text-[#F5F1EA] hover:border-[#0F6E6E]'
                  }`}
                >
                  {place.location} <span className="font-mono opacity-80">x{place.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Batch Actions Bar (Admin only) */}
      {isAdmin && selectedArray.length > 0 && (
        <div role="region" aria-label="Batch actions" className="px-5 py-3 bg-[#E7F3F3] dark:bg-[#0D2D2D] border-b border-[#0F6E6E]/35 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <span className={`font-bold flex items-center gap-1.5 ${ADMIN_ACCENT_TEXT}`}>
            <CheckSquare className="w-4 h-4" />
            {selectedArray.length} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBatchRunning}
              onClick={() => setPendingConfirm({ kind: 'batch_status', ids: selectedArray, nextStatus: 'returned' })}
              className="min-h-[44px] px-3.5 rounded-[8px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white font-semibold cursor-pointer disabled:opacity-55"
            >
              Mark Returned
            </button>
            <button
              type="button"
              disabled={isBatchRunning}
              onClick={() => setPendingConfirm({ kind: 'batch_status', ids: selectedArray, nextStatus: 'expired' })}
              className="min-h-[44px] px-3.5 rounded-[8px] bg-white dark:bg-[#1E1C18] border border-[#857C70] dark:border-[#787065] font-semibold cursor-pointer disabled:opacity-55"
            >
              Mark Expired
            </button>
            {onDeleteItem && (
              <button
                type="button"
                disabled={isBatchRunning}
                onClick={() => setPendingConfirm({ kind: 'batch_delete', ids: selectedArray })}
                className="min-h-[44px] px-3.5 rounded-[8px] bg-[#9B1C1C] hover:bg-[#7F1D1D] text-white font-semibold cursor-pointer disabled:opacity-55"
              >
                Delete Selected
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="min-h-[44px] px-3 underline font-medium cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {filteredItems.length === 0 ? (
        <div className="p-10 text-center space-y-2 text-sm text-[#5C554C] dark:text-[#A8A095]">
          <p>No items match the current search and filters.</p>
          {hasActiveFilters && (
            <button type="button" onClick={clearAllFilters} className={`underline font-semibold cursor-pointer ${ADMIN_ACCENT_TEXT}`}>
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop semantic table */}
          <div tabIndex={0} role="region" aria-label="Campus inventory table" className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[#FAF6EF] dark:bg-[#141311] border-b border-[#C4BBAF] dark:border-[#3E3931] text-xs uppercase tracking-wider text-[#5C554C] dark:text-[#A8A095]">
                <tr>
                  {isAdmin && (
                    <th scope="col" className="p-3 w-10">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        aria-label="Select all visible items"
                        className="w-4 h-4 accent-[#0F6E6E]"
                      />
                    </th>
                  )}
                  <th scope="col" className="p-3 font-semibold">Item / Tag</th>
                  <th scope="col" className="p-3 font-semibold">Category &amp; Area</th>
                  <th scope="col" className="p-3 font-semibold">Desk</th>
                  <th scope="col" className="p-3 font-semibold">Logged</th>
                  <th scope="col" className="p-3 font-semibold">Status</th>
                  <th scope="col" className="p-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C4BBAF] dark:divide-[#3E3931]">
                {filteredItems.map((item) => {
                  const isBusy = busyRowIds.has(item.id);
                  const pendingCount = pendingClaimsByItemId.get(item.id) ?? 0;
                  return (
                    <tr key={item.id} className="hover:bg-[#FAF6EF]/60 dark:hover:bg-[#141311]/55 transition-colors">
                      {isAdmin && (
                        <td className="p-3 align-top">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(item.id)}
                            onChange={() => toggleSelected(item.id)}
                            aria-label={`Select ${item.title}`}
                            className="w-4 h-4 accent-[#0F6E6E] mt-1"
                          />
                        </td>
                      )}
                      <td className="p-3 align-top max-w-[260px]">
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <span
                            className={`text-xs font-mono font-bold px-2 py-0.5 rounded uppercase ${
                              item.type === 'found'
                                ? 'bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A]'
                                : 'bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C]'
                            }`}
                          >
                            {item.type}
                          </span>
                          {item.refCode && (
                            <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931]">
                              {item.refCode}
                            </span>
                          )}
                          {pendingCount > 0 && (
                            <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C]">
                              {pendingCount} claim{pendingCount === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                        {canInspect ? (
                          <button
                            type="button"
                            onClick={() => onSelectItem(item)}
                            className="text-left font-serif font-bold text-sm hover:underline cursor-pointer block"
                          >
                            {item.title}
                          </button>
                        ) : (
                          <span className="font-serif font-bold text-sm">{item.title}</span>
                        )}
                      </td>
                      <td className="p-3 align-top text-xs">
                        <p className="font-medium text-[#1F1B16] dark:text-[#F5F1EA]">{formatCategoryLabel(item.category)}</p>
                        <p className="text-[#5C554C] dark:text-[#A8A095] mt-0.5">{item.location}</p>
                      </td>
                      <td className="p-3 align-top text-xs font-medium whitespace-nowrap">
                        {formatHoldingLocationShort(item.holdingLocation)}
                      </td>
                      <td className="p-3 align-top text-xs text-[#5C554C] dark:text-[#A8A095] whitespace-nowrap">
                        <p>{formatRelativeTime(item.createdAt)}</p>
                        <p className="font-mono">{formatDateDDMMYYYY(item.dateLostOrFound)}</p>
                      </td>
                      <td className="p-3 align-top">
                        {isAdmin ? (
                          <select
                            aria-label={`Status for ${item.title}`}
                            value={item.status}
                            disabled={isBusy || isBatchRunning}
                            onChange={(e) => handleStatusChangeRequest(item, e.target.value as ItemStatus)}
                            className="bg-white dark:bg-[#141311] text-[#1F1B16] dark:text-[#F5F1EA] border border-[#857C70] dark:border-[#787065] rounded-[8px] px-2.5 py-1.5 text-xs min-h-[40px] cursor-pointer disabled:opacity-55"
                          >
                            <option value="open">Open</option>
                            <option value="claim_requested">Claim Requested</option>
                            <option value="verified">Verified</option>
                            <option value="returned">Returned</option>
                            <option value="expired">Expired</option>
                          </select>
                        ) : (
                          <span className="inline-block text-xs font-medium text-[#1F1B16] dark:text-[#F5F1EA] px-2.5 py-1 border border-[#C4BBAF] dark:border-[#3E3931] rounded-[8px]">
                            {formatItemStatusLabel(item.status)}
                          </span>
                        )}
                      </td>
                      <td className="p-3 align-top">
                        <div className="flex items-center justify-end gap-1">
                          {onPrintTag && (
                            <button
                              type="button"
                              onClick={() => onPrintTag(item)}
                              aria-label={`Print tag for ${item.title}`}
                              title="Print tag"
                              className="min-h-[40px] min-w-[40px] rounded-[8px] flex items-center justify-center text-[#5C554C] dark:text-[#A8A095] hover:text-[#0F6E6E] dark:hover:text-[#3BB5B5] cursor-pointer"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                          )}
                          {!isAdmin && item.holdingLocation !== 'finder_holding' && item.status === 'verified' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setPendingConfirm({ kind: 'single_status', item, nextStatus: 'returned' })}
                              className="min-h-[40px] px-3 rounded-[8px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-xs font-semibold cursor-pointer disabled:opacity-55"
                            >
                              Return
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              disabled={isBusy || isBatchRunning}
                              onClick={() => onRequestDelete(item)}
                              aria-label={`Delete ${item.title}`}
                              title="Delete item"
                              className="min-h-[40px] min-w-[40px] rounded-[8px] flex items-center justify-center text-[#5C554C] dark:text-[#A8A095] hover:text-[#9B1C1C] dark:hover:text-[#F87171] cursor-pointer disabled:opacity-55"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile card layout */}
          <div className="md:hidden divide-y divide-[#C4BBAF] dark:divide-[#3E3931]">
            {filteredItems.map((item) => {
              const isBusy = busyRowIds.has(item.id);
              const pendingCount = pendingClaimsByItemId.get(item.id) ?? 0;
              return (
                <div key={item.id} className="p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    {isAdmin && (
                      <input
                        type="checkbox"
                        checked={selectedIds.has(item.id)}
                        onChange={() => toggleSelected(item.id)}
                        aria-label={`Select ${item.title}`}
                        className="w-4 h-4 accent-[#0F6E6E] mt-1 shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-xs font-mono font-bold px-2 py-0.5 rounded uppercase ${
                            item.type === 'found'
                              ? 'bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A]'
                              : 'bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C]'
                          }`}
                        >
                          {item.type}
                        </span>
                        {item.refCode && (
                          <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931]">
                            {item.refCode}
                          </span>
                        )}
                        {pendingCount > 0 && (
                          <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C]">
                            {pendingCount} claim{pendingCount === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                      {canInspect ? (
                        <button
                          type="button"
                          onClick={() => onSelectItem(item)}
                          className="text-left font-serif font-bold text-base cursor-pointer block"
                        >
                          {item.title}
                        </button>
                      ) : (
                        <p className="font-serif font-bold text-base">{item.title}</p>
                      )}
                      <p className="text-xs text-[#4A443C] dark:text-[#CEC7BB]">
                        {formatCategoryLabel(item.category)} · {item.location}
                      </p>
                      <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">
                        {formatHoldingLocationShort(item.holdingLocation)} · {formatItemStatusLabel(item.status)} · {formatRelativeTime(item.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {isAdmin ? (
                      <select
                        aria-label={`Status for ${item.title}`}
                        value={item.status}
                        disabled={isBusy || isBatchRunning}
                        onChange={(e) => handleStatusChangeRequest(item, e.target.value as ItemStatus)}
                        className={`${ADMIN_SELECT} flex-1 min-w-[140px]`}
                      >
                        <option value="open">Open</option>
                        <option value="claim_requested">Claim Requested</option>
                        <option value="verified">Verified</option>
                        <option value="returned">Returned</option>
                        <option value="expired">Expired</option>
                      </select>
                    ) : null}
                    {onPrintTag && (
                      <button
                        type="button"
                        onClick={() => onPrintTag(item)}
                        className={ADMIN_BTN_SECONDARY}
                      >
                        <Printer className="w-4 h-4" />
                        <span>Tag</span>
                      </button>
                    )}
                    {isAdmin && (
                      <button
                        type="button"
                        disabled={isBusy || isBatchRunning}
                        onClick={() => onRequestDelete(item)}
                        aria-label={`Delete ${item.title}`}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[10px] border border-[#F87171]/50 text-[#9B1C1C] dark:text-[#F87171] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Pagination breaking the 25-item blind spot */}
      {hasMoreItems && (onLoadMoreItems || onLoadAllItems) && (
        <div className="p-4 border-t border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF]/50 dark:bg-[#141311]/50 flex flex-wrap items-center justify-center gap-2.5">
          {onLoadMoreItems && (
            <button
              type="button"
              disabled={isLoadingMoreItems || isLoadingAll}
              onClick={() => void onLoadMoreItems()}
              className={ADMIN_BTN_SECONDARY}
            >
              {isLoadingMoreItems ? 'Loading more…' : 'Load more items'}
            </button>
          )}
          {onLoadAllItems && (
            <button
              type="button"
              disabled={isLoadingMoreItems || isLoadingAll}
              onClick={async () => {
                setIsLoadingAll(true);
                try {
                  await onLoadAllItems();
                } finally {
                  setIsLoadingAll(false);
                }
              }}
              className={ADMIN_BTN_PRIMARY}
            >
              {isLoadingAll ? 'Loading up to 150…' : 'Load all (capped)'}
            </button>
          )}
        </div>
      )}

      {/* Destructive status / batch confirmation alertdialog */}
      <dialog
        ref={confirmDialogRef}
        role="alertdialog"
        {...({ closedby: 'any' } as Record<string, string>)}
        aria-labelledby="inventory-confirm-title"
        aria-describedby="inventory-confirm-desc"
        onCancel={(e) => {
          e.preventDefault();
          setPendingConfirm(null);
        }}
        onPointerDown={(e) => {
          const dialog = confirmDialogRef.current;
          pointerOutsideRef.current = dialog ? isPointerOutsideDialog(e, dialog) : false;
        }}
        onPointerUp={(e) => {
          const dialog = confirmDialogRef.current;
          if (dialog && pointerOutsideRef.current && isPointerOutsideDialog(e, dialog)) {
            setPendingConfirm(null);
          }
          pointerOutsideRef.current = false;
        }}
        className="m-auto w-[calc(100%-1.5rem)] max-w-[440px] bg-transparent p-0 backdrop:bg-black/55"
      >
        {confirmCopy && (
          <div className={`p-5 sm:p-6 shadow-xl ${ADMIN_CARD}`}>
            <h1 id="inventory-confirm-title" className="font-serif text-base font-bold">
              {confirmCopy.title}
            </h1>
            <p id="inventory-confirm-desc" className="mt-2 text-sm text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed">
              {confirmCopy.body}
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                ref={cancelConfirmBtnRef}
                type="button"
                autoFocus
                onClick={() => setPendingConfirm(null)}
                className={ADMIN_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                className={`min-h-[44px] rounded-[10px] px-4 text-sm font-semibold text-white cursor-pointer ${
                  confirmCopy.danger ? 'bg-[#9B1C1C] hover:bg-[#7F1D1D]' : 'bg-[#0F6E6E] hover:bg-[#0C5656]'
                }`}
              >
                {confirmCopy.cta}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
};
