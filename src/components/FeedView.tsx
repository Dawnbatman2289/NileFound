/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NileFound Campus Feed
 * Compact warm notice-board hero with view-level <h1>, quick-tap filters,
 * saved localStorage watchlists, Undo reset toast, Low-Data inline toggle,
 * possible-match indicators, and LCP-prioritized card rendering.
 */

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { LogIn, AlertTriangle, RotateCcw, Building2, Zap } from 'lucide-react';
import { CampusItem, ClaimRecord, ItemType, User } from '../types/index.ts';
import { filterCampusItems, FeedSortOption, FeedStatusFilter } from '../utils/feedFilters.ts';
import { formatCategoryLabel } from '../utils/labels.ts';
import { findMatchingItems } from '../utils/matching.ts';
import type { ToastOptions } from '../providers/AppContext.tsx';
import { reportError } from './ErrorBoundary.tsx';
import { EmptyBoardMotionGraphic, NoticeBoardHeroGraphic } from './CampusMotionGraphics.tsx';
import { ItemCard } from './ItemCard.tsx';
import { FeedFiltersBar, type WatchlistPreset } from './FeedFiltersBar.tsx';
import { FeedDetailModal } from './FeedDetailModal.tsx';

const WATCHLIST_STORAGE_KEY = 'nilefound_watchlist_v1';

interface FeedViewProps {
  items: CampusItem[];
  claims?: ClaimRecord[];
  lowDataMode: boolean;
  onToggleLowDataMode?: () => void;
  onOpenCampusInfo?: () => void;
  onShowToast?: (message: string, opts?: ToastOptions) => void;
  itemsError?: string | null;
  onRetryLoadItems?: () => void;
  onClaimItem: (item: CampusItem) => void;
  onOpenReportModal: () => void;
  onFoundMatch?: (lostItem: CampusItem) => void;
  onFetchHandoverContact?: (itemId: string) => Promise<{ authorName?: string; authorEmail?: string } | null>;
  onFetchFullPhoto?: (itemId: string) => Promise<string | null>;
  onFetchFullPhotos?: (itemId: string) => Promise<string[]>;
  onFetchClaimPrivateDetails?: (itemId: string, claimId: string) => Promise<void>;
  onApproveClaim?: (claimId: string, itemId: string) => Promise<boolean> | void;
  onRejectClaim?: (claimId: string) => Promise<boolean> | void;
  onUpdateItemStatus?: (itemId: string, status: CampusItem['status']) => Promise<boolean> | void;
  onOpenClaimChat?: (claim: ClaimRecord, item: CampusItem) => void;
  unreadChatClaimIds?: Set<string>;
  currentUser?: User | null;
  isDemoMode?: boolean;
  onNavigateToLogin?: () => void;
  onLoadMore?: () => void;
  onLoadAll?: () => void;
  hasMoreItems?: boolean;
  isLoadingMoreItems?: boolean;
  onDetailOpenChange?: (open: boolean) => void;
}

const FeedEmptyState: React.FC<{
  selectedType: 'all' | ItemType;
  onResetFilters: () => void;
  onOpenReportModal: () => void;
}> = ({ selectedType, onResetFilters, onOpenReportModal }) => (
  <div className="text-center py-12 bg-white dark:bg-[#1E1C18] rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] space-y-4 p-6 sm:p-8 max-w-md mx-auto shadow-[var(--shadow-card)]">
    <EmptyBoardMotionGraphic />
    <div className="space-y-1">
      <h2 className="font-serif font-bold text-[#1F1B16] dark:text-[#F5F1EA] text-base">No matching notices on this page</h2>
      <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] max-w-sm mx-auto leading-relaxed">
        {selectedType === 'found'
          ? "Found someone's calculator, student ID, keys, or phone on campus? Hand it to Student Affairs or Main Gate Security, then post it here."
          : 'Try resetting your filters, loading more notices below, or reporting a new item.'}
      </p>
    </div>
    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
      <button type="button" onClick={onResetFilters} className="bg-white dark:bg-[#28241F] hover:bg-[#F5EFE4] dark:hover:bg-[#332E27] text-[#1F1B16] dark:text-[#F5F1EA] text-sm font-medium px-4 py-2.5 rounded-[10px] border border-[#857C70] dark:border-[#787065] transition-colors min-h-[44px] cursor-pointer btn-campus">
        Reset Filters
      </button>
      <button type="button" onClick={onOpenReportModal} className="bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-medium px-5 py-2.5 rounded-[10px] transition-colors min-h-[44px] cursor-pointer btn-campus shadow-xs">
        Report an Item
      </button>
    </div>
  </div>
);

const FeedHeroBanner: React.FC<{
  showSignIn: boolean;
  foundCount: number;
  lostCount: number;
  onNavigateToLogin?: () => void;
  onOpenReportModal: () => void;
  onOpenCampusInfo?: () => void;
}> = ({ showSignIn, foundCount, lostCount, onNavigateToLogin, onOpenReportModal, onOpenCampusInfo }) => (
  <div className="hero-board border border-[#C4BBAF] dark:border-[#3E3931] rounded-[12px] px-3.5 py-3 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
    <div className="flex items-center gap-4 min-w-0">
      <div className="hidden md:flex shrink-0">
        <NoticeBoardHeroGraphic />
      </div>
      <div className="space-y-1 min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-serif font-bold text-base sm:text-xl text-[#1F1B16] dark:text-[#F5F1EA] leading-snug">
            Campus Lost &amp; Found
          </h1>
          {onOpenCampusInfo && (
            <button
              type="button"
              onClick={onOpenCampusInfo}
              className="sm:hidden inline-flex items-center gap-1.5 bg-[#FAF6EF] dark:bg-[#141311] text-[#1F1B16] dark:text-[#F5F1EA] text-xs font-medium px-2.5 rounded-[10px] border border-[#C4BBAF] dark:border-[#3E3931] min-h-[44px] cursor-pointer shrink-0 btn-campus"
            >
              <Building2 className="w-3.5 h-3.5 text-[var(--color-accent-ink)]" aria-hidden="true" />
              <span>Desks</span>
            </button>
          )}
        </div>
        <p className="text-xs sm:text-sm text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed">
          Drop found items at Main Gate Security or Student Affairs, then post a notice here.
        </p>
        {(foundCount > 0 || lostCount > 0) && (
          <p className="text-xs text-[#5C554C] dark:text-[#A8A095] font-medium tabular-nums">
            <span className="text-[#1B5633] dark:text-[#75CE9A] font-semibold">{foundCount} found</span>
            <span aria-hidden="true" className="mx-1.5">·</span>
            <span className="text-[#7A5000] dark:text-[#F9CF7C] font-semibold">{lostCount} lost</span>
            <span aria-hidden="true" className="mx-1.5">·</span>
            <span>Verified @nileuniversity.edu.ng</span>
          </p>
        )}
      </div>
    </div>
    <div className={`${showSignIn ? 'flex' : 'hidden sm:flex'} flex-wrap items-center gap-2 shrink-0`}>
      {onOpenCampusInfo && (
        <button
          type="button"
          onClick={onOpenCampusInfo}
          className="hidden sm:inline-flex items-center gap-1.5 bg-[#FAF6EF] dark:bg-[#141311] hover:bg-[#F5EFE4] dark:hover:bg-[#28241F] text-[#1F1B16] dark:text-[#F5F1EA] text-xs sm:text-sm font-medium px-3 py-2 rounded-[10px] border border-[#C4BBAF] dark:border-[#3E3931] transition-colors min-h-[44px] cursor-pointer btn-campus"
        >
          <Building2 className="w-4 h-4 text-[var(--color-accent-ink)]" aria-hidden="true" />
          <span>Desks</span>
        </button>
      )}
      {showSignIn && onNavigateToLogin && (
        <button
          type="button"
          onClick={onNavigateToLogin}
          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 bg-white dark:bg-[#28241F] hover:bg-[#F5EFE4] dark:hover:bg-[#332E27] text-[#1F1B16] dark:text-[#F5F1EA] text-xs sm:text-sm font-medium px-3.5 py-2 rounded-[10px] border border-[#857C70] dark:border-[#787065] transition-colors min-h-[44px] cursor-pointer btn-campus"
        >
          <LogIn className="w-4 h-4 text-[#4A443C] dark:text-[#CEC7BB]" aria-hidden="true" />
          <span>Sign In</span>
        </button>
      )}
      <button
        type="button"
        onClick={onOpenReportModal}
        className="hidden sm:inline-flex items-center gap-1.5 bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-xs sm:text-sm font-semibold px-4 py-2 rounded-[10px] transition-colors min-h-[44px] cursor-pointer btn-campus shadow-xs"
      >
        <span>Post a Notice</span>
      </button>
    </div>
  </div>
);

interface ItemClaimContext {
  myApprovedClaim?: ClaimRecord;
  myPendingClaim?: ClaimRecord;
  myRejectedClaim?: ClaimRecord;
  approvedFinderClaim?: ClaimRecord;
  pendingFinderClaims: ClaimRecord[];
}

const EMPTY_CLAIMS: ClaimRecord[] = [];
const EMPTY_ITEM_CLAIM_CONTEXT: ItemClaimContext = { pendingFinderClaims: EMPTY_CLAIMS };

function buildClaimContextMap(
  claims: ClaimRecord[],
  items: CampusItem[],
  currentUserId?: string
): Map<string, ItemClaimContext> {
  const map = new Map<string, ItemClaimContext>();
  if (!currentUserId || claims.length === 0) return map;

  const authoredItemIds = new Set<string>();
  for (const item of items) {
    if (item.authorId === currentUserId) authoredItemIds.add(item.id);
  }

  for (const claim of claims) {
    const isClaimant = claim.claimantId === currentUserId;
    const isAuthor = authoredItemIds.has(claim.itemId);
    if (!isClaimant && !isAuthor) continue;

    let ctx = map.get(claim.itemId);
    if (!ctx) {
      ctx = { pendingFinderClaims: EMPTY_CLAIMS };
      map.set(claim.itemId, ctx);
    }

    if (isClaimant) {
      if (claim.status === 'approved' && !ctx.myApprovedClaim) ctx.myApprovedClaim = claim;
      else if (claim.status === 'pending' && !ctx.myPendingClaim) ctx.myPendingClaim = claim;
      else if (claim.status === 'rejected' && !ctx.myRejectedClaim) ctx.myRejectedClaim = claim;
    }

    if (isAuthor) {
      if (claim.status === 'approved' && !ctx.approvedFinderClaim) ctx.approvedFinderClaim = claim;
      else if (claim.status === 'pending') {
        if (ctx.pendingFinderClaims === EMPTY_CLAIMS) ctx.pendingFinderClaims = [claim];
        else ctx.pendingFinderClaims.push(claim);
      }
    }
  }
  return map;
}

function readSavedWatchlists(): WatchlistPreset[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry): entry is WatchlistPreset => Boolean(entry && typeof entry === 'object' && 'id' in entry && 'label' in entry))
      .slice(0, 3);
  } catch {
    return [];
  }
}

export const FeedView: React.FC<FeedViewProps> = ({
  items,
  claims = [],
  lowDataMode,
  onToggleLowDataMode,
  onOpenCampusInfo,
  onShowToast,
  itemsError,
  onRetryLoadItems,
  onClaimItem,
  onOpenReportModal,
  onFoundMatch,
  onFetchHandoverContact,
  onFetchFullPhoto,
  onFetchFullPhotos,
  onFetchClaimPrivateDetails,
  onApproveClaim,
  onRejectClaim,
  onUpdateItemStatus,
  onOpenClaimChat,
  unreadChatClaimIds,
  currentUser,
  isDemoMode,
  onNavigateToLogin,
  onLoadMore,
  onLoadAll,
  hasMoreItems = false,
  isLoadingMoreItems = false,
  onDetailOpenChange,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | ItemType>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedLocation, setSelectedLocation] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<FeedStatusFilter>('all');
  const [selectedDateRange, setSelectedDateRange] = useState<'all' | '24h' | '7d'>('all');
  const [selectedSort, setSelectedSort] = useState<FeedSortOption>('newest');
  const [watchlists, setWatchlists] = useState<WatchlistPreset[]>(readSavedWatchlists);
  const [includeDemoSeed, setIncludeDemoSeed] = useState(false);
  const [demoSeedItems, setDemoSeedItems] = useState<CampusItem[]>([]);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [handoverContacts, setHandoverContacts] = useState<Record<string, { authorName?: string; authorEmail?: string } | null>>({});
  const [handoverErrors, setHandoverErrors] = useState<Record<string, string>>({});
  const [loadingHandoverId, setLoadingHandoverId] = useState<string | null>(null);
  const [detailItem, setDetailItem] = useState<CampusItem | null>(null);
  const [detailPhotoUrls, setDetailPhotoUrls] = useState<string[]>([]);
  const [isLoadingDetailPhoto, setIsLoadingDetailPhoto] = useState(false);
  const [detailPhotoError, setDetailPhotoError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchTerm), 250);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('nilefound_feed_filters');
      if (!saved) return;
      const state = JSON.parse(saved) as {
        category?: string;
        location?: string;
        type?: 'all' | ItemType;
        sortBy?: FeedSortOption;
      };
      setSelectedCategory(state.category || 'all');
      setSelectedLocation(state.location || 'all');
      setSelectedType(state.type || 'all');
      if (state.sortBy) setSelectedSort(state.sortBy);
    } catch (err) {
      reportError('Restore feed filters failed', err);
      try {
        sessionStorage.removeItem('nilefound_feed_filters');
      } catch (rmErr) {
        reportError('Clear corrupt feed filters failed', rmErr);
      }
    }
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        'nilefound_feed_filters',
        JSON.stringify({ category: selectedCategory, location: selectedLocation, type: selectedType, sortBy: selectedSort })
      );
    } catch (err) {
      reportError('Save feed filters failed', err);
    }
  }, [selectedCategory, selectedLocation, selectedType, selectedSort]);

  const persistWatchlists = (next: WatchlistPreset[]) => {
    setWatchlists(next);
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(next));
    } catch (err) {
      reportError('Save watchlist presets failed', err);
    }
  };

  const isAdmin = currentUser?.role === 'admin' || currentUser?.isAdmin;
  const canShowSampleToggle = Boolean(import.meta.env.DEV && isAdmin);

  useEffect(() => {
    if (import.meta.env.DEV && includeDemoSeed && canShowSampleToggle) {
      import('../data/mockItems.ts')
        .then((m) => setDemoSeedItems(m.DEMO_ITEMS))
        .catch((err) => {
          reportError('Load sample feed items failed', err);
          setDemoSeedItems([]);
        });
      return;
    }
    setDemoSeedItems([]);
  }, [includeDemoSeed, canShowSampleToggle]);

  const displayableItems = useMemo(() => {
    if (!includeDemoSeed || !canShowSampleToggle || demoSeedItems.length === 0) return items;
    const existingIds = new Set(items.map((it) => it.id));
    return [...items, ...demoSeedItems.filter((demo) => !existingIds.has(demo.id))];
  }, [items, includeDemoSeed, canShowSampleToggle, demoSeedItems]);

  const activeDetailItem = useMemo(
    () => (detailItem ? displayableItems.find((it) => it.id === detailItem.id) ?? detailItem : null),
    [detailItem, displayableItems]
  );
  const activeDetailItemRef = useRef(activeDetailItem);
  useEffect(() => {
    activeDetailItemRef.current = activeDetailItem;
  }, [activeDetailItem]);

  const detailItemId = activeDetailItem?.id ?? null;

  useEffect(() => {
    onDetailOpenChange?.(Boolean(detailItemId));
    return () => {
      onDetailOpenChange?.(false);
    };
  }, [detailItemId, onDetailOpenChange]);

  useEffect(() => {
    const current = activeDetailItemRef.current;
    if (!detailItemId || !current || lowDataMode || current.category === 'student_id') {
      setDetailPhotoUrls([]);
      setDetailPhotoError(null);
      setIsLoadingDetailPhoto(false);
      return;
    }
    if (current.imageUrls && current.imageUrls.length > 0) {
      setDetailPhotoUrls(current.imageUrls);
      setDetailPhotoError(null);
      setIsLoadingDetailPhoto(false);
      return;
    }
    const fallbackList = current.imageUrl
      ? [current.imageUrl]
      : current.thumbUrl
      ? [current.thumbUrl]
      : [];
    const needsFetch =
      !isDemoMode &&
      Boolean(current.thumbUrl || current.mediaCount) &&
      (!current.imageUrl || (current.mediaCount ?? 0) > 1) &&
      Boolean(onFetchFullPhotos || onFetchFullPhoto);
    if (!needsFetch) {
      setDetailPhotoUrls(fallbackList);
      setDetailPhotoError(null);
      setIsLoadingDetailPhoto(false);
      return;
    }

    let cancelled = false;
    setIsLoadingDetailPhoto(true);
    setDetailPhotoError(null);
    const fetcher = onFetchFullPhotos
      ? onFetchFullPhotos(detailItemId)
      : onFetchFullPhoto!(detailItemId).then((url) => (url ? [url] : []));
    fetcher
      .then((urls) => {
        if (!cancelled) setDetailPhotoUrls(urls.length > 0 ? urls : fallbackList);
      })
      .catch((err) => {
        if (!cancelled) {
          reportError('Fetch detail full photo failed', err);
          setDetailPhotoError('Could not load full photos. Showing preview.');
          setDetailPhotoUrls(fallbackList);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDetailPhoto(false);
      });
    return () => {
      cancelled = true;
    };
  }, [detailItemId, lowDataMode, onFetchFullPhoto, onFetchFullPhotos, isDemoMode]);

  const handleRequestHandoverContact = useCallback(async (itemId: string) => {
    if (!onFetchHandoverContact) return;
    setLoadingHandoverId(itemId);
    setHandoverErrors((prev) => {
      if (!prev[itemId]) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    try {
      const info = await onFetchHandoverContact(itemId);
      setHandoverContacts((prev) => ({ ...prev, [itemId]: info }));
    } catch (err) {
      reportError('Fetch handover contact failed', err);
      setHandoverErrors((prev) => ({
        ...prev,
        [itemId]: 'Could not load handover contact. Check your connection and try again.',
      }));
      setHandoverContacts((prev) => ({ ...prev, [itemId]: null }));
    } finally {
      setLoadingHandoverId(null);
    }
  }, [onFetchHandoverContact]);

  const resetFilters = useCallback(() => {
    const prev = {
      searchTerm,
      type: selectedType,
      category: selectedCategory,
      location: selectedLocation,
      status: selectedStatus,
      dateRange: selectedDateRange,
      sortBy: selectedSort,
    };
    const hadAny = Boolean(
      prev.searchTerm ||
        prev.type !== 'all' ||
        prev.category !== 'all' ||
        prev.location !== 'all' ||
        prev.status !== 'all' ||
        prev.dateRange !== 'all' ||
        prev.sortBy !== 'newest'
    );
    setSearchTerm('');
    setSelectedCategory('all');
    setSelectedLocation('all');
    setSelectedType('all');
    setSelectedStatus('all');
    setSelectedDateRange('all');
    setSelectedSort('newest');

    if (hadAny && onShowToast) {
      onShowToast('Filters cleared.', {
        title: 'Reset Filters',
        tone: 'info',
        actionLabel: 'Undo',
        onAction: () => {
          setSearchTerm(prev.searchTerm);
          setSelectedType(prev.type);
          setSelectedCategory(prev.category);
          setSelectedLocation(prev.location);
          setSelectedStatus(prev.status);
          setSelectedDateRange(prev.dateRange);
          setSelectedSort(prev.sortBy);
        },
      });
    }
  }, [searchTerm, selectedType, selectedCategory, selectedLocation, selectedStatus, selectedDateRange, selectedSort, onShowToast]);

  const handleSaveWatchlist = () => {
    if (watchlists.length >= 3) return;
    const parts: string[] = [];
    if (selectedType !== 'all') parts.push(selectedType === 'lost' ? 'Lost' : 'Found');
    if (selectedCategory !== 'all') parts.push(formatCategoryLabel(selectedCategory).split(' / ')[0]);
    if (selectedLocation !== 'all') parts.push(selectedLocation.split(' (')[0]);
    if (searchTerm.trim()) parts.push(`"${searchTerm.trim().slice(0, 14)}"`);
    const label = parts.join(' · ') || 'Saved filter';
    const nextPreset: WatchlistPreset = {
      id: `wl-${Date.now()}`,
      label,
      type: selectedType,
      category: selectedCategory,
      location: selectedLocation,
      dateRange: selectedDateRange,
      searchTerm: searchTerm.trim(),
      lastSavedAt: Date.now(),
    };
    persistWatchlists([...watchlists, nextPreset]);
    onShowToast?.(`Saved watchlist "${label}" on this device.`, { title: 'Preset saved', tone: 'success' });
  };

  const handleApplyWatchlist = (preset: WatchlistPreset) => {
    setSelectedType(preset.type);
    setSelectedCategory(preset.category);
    setSelectedLocation(preset.location);
    setSelectedDateRange(preset.dateRange);
    setSearchTerm(preset.searchTerm);
    setSelectedStatus('all');
    persistWatchlists(watchlists.map((w) => (w.id === preset.id ? { ...w, lastSavedAt: Date.now() } : w)));
  };

  const filteredItems = useMemo(
    () =>
      filterCampusItems(displayableItems, {
        searchTerm: debouncedSearch,
        type: selectedType,
        category: selectedCategory,
        location: selectedLocation,
        status: selectedStatus,
        dateRange: selectedDateRange,
        sortBy: selectedSort,
      }),
    [displayableItems, selectedType, selectedCategory, selectedLocation, selectedStatus, selectedDateRange, selectedSort, debouncedSearch]
  );

  const { lostCount, foundCount } = useMemo(() => {
    let lost = 0;
    let found = 0;
    for (const it of displayableItems) {
      if (it.type === 'lost') lost += 1;
      else if (it.type === 'found') found += 1;
    }
    return { lostCount: lost, foundCount: found };
  }, [displayableItems]);

  const matchCountsByItem = useMemo(() => {
    const map = new Map<string, number>();
    const openItems = displayableItems.filter((it) => it.status === 'open');
    if (openItems.length < 2) return map;
    for (const it of filteredItems) {
      if (it.status !== 'open') continue;
      const matches = findMatchingItems(it, openItems, { limit: 3 });
      if (matches.length > 0) map.set(it.id, matches.length);
    }
    return map;
  }, [displayableItems, filteredItems]);

  const claimContextByItem = useMemo(
    () => buildClaimContextMap(claims, filteredItems, currentUser?.id),
    [claims, filteredItems, currentUser?.id]
  );

  const hasActiveFilters = [
    searchTerm,
    selectedCategory !== 'all',
    selectedLocation !== 'all',
    selectedType !== 'all',
    selectedStatus !== 'all',
    selectedDateRange !== 'all',
    selectedSort !== 'newest',
  ].some(Boolean);

  return (
    <div className="space-y-3 sm:space-y-5">
      <FeedHeroBanner
        showSignIn={!currentUser}
        foundCount={foundCount}
        lostCount={lostCount}
        onNavigateToLogin={onNavigateToLogin}
        onOpenReportModal={onOpenReportModal}
        onOpenCampusInfo={onOpenCampusInfo}
      />

      {itemsError && (
        <div role="alert" className="bg-[#FDF2F2] dark:bg-[#2B0E0E] border border-[#F87171]/50 text-[#9B1C1C] dark:text-[#F87171] p-4 rounded-[12px] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{itemsError}</span>
          </div>
          {onRetryLoadItems && (
            <button type="button" onClick={onRetryLoadItems} className="min-h-[44px] px-4 bg-white dark:bg-[#1E1C18] text-[#9B1C1C] dark:text-[#F87171] border border-[#F87171]/50 rounded-[10px] text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer">
              <RotateCcw className="w-4 h-4" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      <FeedFiltersBar
        displayableItems={displayableItems}
        foundCount={foundCount}
        lostCount={lostCount}
        searchTerm={searchTerm}
        selectedType={selectedType}
        selectedCategory={selectedCategory}
        selectedStatus={selectedStatus}
        selectedDateRange={selectedDateRange}
        selectedLocation={selectedLocation}
        selectedSort={selectedSort}
        watchlists={watchlists}
        hasActiveFilters={hasActiveFilters}
        onSearchChange={setSearchTerm}
        onTypeChange={setSelectedType}
        onCategoryChange={setSelectedCategory}
        onStatusChange={setSelectedStatus}
        onDateRangeChange={setSelectedDateRange}
        onLocationChange={setSelectedLocation}
        onSortChange={setSelectedSort}
        onApplyQuickPreset={(preset) => {
          if (preset.type !== undefined) setSelectedType(preset.type);
          if (preset.category !== undefined) setSelectedCategory(preset.category);
          if (preset.location !== undefined) setSelectedLocation(preset.location);
          if (preset.dateRange !== undefined) setSelectedDateRange(preset.dateRange);
          if (preset.status !== undefined) setSelectedStatus(preset.status);
          if (preset.searchTerm !== undefined) setSearchTerm(preset.searchTerm);
        }}
        onSaveWatchlist={handleSaveWatchlist}
        onApplyWatchlist={handleApplyWatchlist}
        onRemoveWatchlist={(id) => persistWatchlists(watchlists.filter((w) => w.id !== id))}
      />

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between text-sm text-[#5C554C] dark:text-[#A8A095] px-1 gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <span>Showing <strong className="text-[#1F1B16] dark:text-[#F5F1EA]">{filteredItems.length}</strong> items</span>
            {canShowSampleToggle && (
              <button
                type="button"
                onClick={() => setIncludeDemoSeed(!includeDemoSeed)}
                className={`text-sm px-3 py-1 min-h-[44px] rounded-[10px] border transition-colors cursor-pointer btn-campus ${
                  includeDemoSeed
                    ? 'bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] border-[#857C70] dark:border-[#787065]'
                    : 'bg-[#FAF6EF] dark:bg-[#141311] text-[#5C554C] dark:text-[#A8A095] border-[#C4BBAF] dark:border-[#3E3931]'
                }`}
              >
                {includeDemoSeed ? 'Sample Data Included' : '+ Show Sample Data'}
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-sm font-semibold text-[var(--color-accent-ink)] hover:underline min-h-[44px] px-1 cursor-pointer"
              >
                Reset All Filters
              </button>
            )}
            {lowDataMode && (
              <span className="inline-flex items-center gap-2 text-[var(--color-accent-ink)] bg-[#E7F3F3] dark:bg-[#0D2D2D] px-3 py-1 rounded-[10px] text-xs font-medium border border-[#0F6E6E]/25 min-h-[44px]">
                <Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Low-Data: Photos hidden</span>
                {onToggleLowDataMode && (
                  <button
                    type="button"
                    onClick={onToggleLowDataMode}
                    className="underline font-bold cursor-pointer min-h-[36px] px-1"
                  >
                    Show photos
                  </button>
                )}
              </span>
            )}
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <FeedEmptyState selectedType={selectedType} onResetFilters={resetFilters} onOpenReportModal={onOpenReportModal} />
        ) : (
          <div className="feed-grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {filteredItems.map((item, idx) => {
              const claimCtx = claimContextByItem.get(item.id) ?? EMPTY_ITEM_CLAIM_CONTEXT;
              return (
                <ItemCard
                  key={item.id}
                  item={item}
                  lowDataMode={lowDataMode}
                  isLcpCandidate={idx === 0}
                  isAboveFold={idx < 2}
                  possibleMatchCount={matchCountsByItem.get(item.id) ?? 0}
                  currentUser={currentUser}
                  isDemoMode={isDemoMode}
                  myApprovedClaim={claimCtx.myApprovedClaim}
                  myPendingClaim={claimCtx.myPendingClaim}
                  myRejectedClaim={claimCtx.myRejectedClaim}
                  approvedFinderClaim={claimCtx.approvedFinderClaim}
                  pendingFinderClaims={claimCtx.pendingFinderClaims}
                  unreadChatClaimIds={unreadChatClaimIds}
                  handoverInfo={handoverContacts[item.id]}
                  handoverError={handoverErrors[item.id]}
                  isLoadingHandover={loadingHandoverId === item.id}
                  onSelectDetail={setDetailItem}
                  onClaimItem={onClaimItem}
                  onOpenReportModal={onOpenReportModal}
                  onFoundMatch={onFoundMatch}
                  onRequestHandoverContact={onFetchHandoverContact ? handleRequestHandoverContact : undefined}
                  onFetchClaimPrivateDetails={onFetchClaimPrivateDetails}
                  onApproveClaim={onApproveClaim}
                  onRejectClaim={onRejectClaim}
                  onUpdateItemStatus={onUpdateItemStatus}
                  onOpenClaimChat={onOpenClaimChat}
                />
              );
            })}
          </div>
        )}

        {onLoadMore && hasMoreItems && (
          <div className="flex flex-wrap justify-center gap-3 pt-5">
            <button type="button" onClick={onLoadMore} disabled={isLoadingMoreItems} className="min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#1E1C18] hover:bg-[#FAF6EF] dark:hover:bg-[#28241F] px-5 text-sm font-medium text-[#1F1B16] dark:text-[#F5F1EA] disabled:opacity-60 cursor-pointer btn-campus">
              {isLoadingMoreItems ? 'Loading more…' : 'Load more notices'}
            </button>
            {debouncedSearch.trim() && onLoadAll && !isDemoMode && (
              <button type="button" onClick={onLoadAll} disabled={isLoadingMoreItems} className="min-h-[44px] rounded-[10px] border border-[#0F6E6E]/40 bg-[#E7F3F3] dark:bg-[#0D2D2D] px-5 text-sm font-medium text-[var(--color-accent-ink)] disabled:opacity-60 cursor-pointer btn-campus">
                Load older notices to search all
              </button>
            )}
          </div>
        )}
      </div>

      {activeDetailItem && (
        <FeedDetailModal
          detailItem={activeDetailItem}
          allItems={displayableItems}
          lowDataMode={lowDataMode}
          detailPhotoUrl={detailPhotoUrls[0] ?? null}
          detailPhotoUrls={detailPhotoUrls}
          isLoadingDetailPhoto={isLoadingDetailPhoto}
          detailPhotoError={detailPhotoError}
          onClose={() => setDetailItem(null)}
        />
      )}
    </div>
  );
};
