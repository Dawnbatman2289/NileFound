/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NileFound Campus Feed
 */

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { LogIn, PackageSearch, AlertTriangle, RotateCcw } from 'lucide-react';
import { CampusItem, ClaimRecord, ItemType, User } from '../types/index.ts';
import { filterCampusItems, FeedStatusFilter } from '../utils/feedFilters.ts';
import { reportError } from './ErrorBoundary.tsx';
import { ItemCard } from './ItemCard.tsx';
import { FeedFiltersBar } from './FeedFiltersBar.tsx';
import { FeedDetailModal } from './FeedDetailModal.tsx';

interface FeedViewProps {
  items: CampusItem[];
  claims?: ClaimRecord[];
  lowDataMode: boolean;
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
}

const FeedEmptyState: React.FC<{
  selectedType: 'all' | ItemType;
  onResetFilters: () => void;
  onOpenReportModal: () => void;
}> = ({ selectedType, onResetFilters, onOpenReportModal }) => (
  <div className="text-center py-12 bg-white dark:bg-[#1E1C18] rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] space-y-4 p-6 sm:p-8 max-w-md mx-auto shadow-xs">
    <div className="w-14 h-14 bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] text-[#0F6E6E] dark:text-[#199595] rounded-[10px] flex items-center justify-center mx-auto">
      <PackageSearch className="w-7 h-7" />
    </div>
    <div className="space-y-1">
      <h3 className="font-serif font-bold text-[#1F1B16] dark:text-[#F5F1EA] text-base">No matching notices on this page</h3>
      <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] max-w-sm mx-auto leading-relaxed">
        {selectedType === 'found'
          ? "Found someone's calculator, student ID, keys, or phone on campus? Hand it to Student Affairs, then post it here."
          : 'Try resetting your filters, loading more notices below, or reporting a new item.'}
      </p>
    </div>
    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
      <button type="button" onClick={onResetFilters} className="bg-white dark:bg-[#28241F] hover:bg-[#F5EFE4] dark:hover:bg-[#332E27] text-[#1F1B16] dark:text-[#F5F1EA] text-sm font-medium px-4 py-2.5 rounded-[10px] border border-[#857C70] dark:border-[#787065] transition-colors min-h-[44px] cursor-pointer btn-campus">Reset Filters</button>
      <button type="button" onClick={onOpenReportModal} className="bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-medium px-5 py-2.5 rounded-[10px] transition-colors min-h-[44px] cursor-pointer btn-campus shadow-xs">Report an Item</button>
    </div>
  </div>
);

const FeedHeroBanner: React.FC<{
  showSignIn: boolean;
  onNavigateToLogin?: () => void;
  onOpenReportModal: () => void;
}> = ({ showSignIn, onNavigateToLogin, onOpenReportModal }) => (
  <div className="bg-white dark:bg-[#1E1C18] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[12px] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(31,27,22,0.03),0_8px_24px_rgba(31,27,22,0.035)]">
    <div className="space-y-1">
      <p className="font-serif font-bold text-base text-[#1F1B16] dark:text-[#F5F1EA]">Lost your calculator? Someone may have handed it in.</p>
      <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed">Found something? Hand it to Student Affairs or Main Gate Security, then post it here.</p>
    </div>
    <div className="flex items-center gap-2.5 shrink-0">
      {showSignIn && onNavigateToLogin && (
        <button type="button" onClick={onNavigateToLogin} className="inline-flex items-center gap-1.5 bg-white dark:bg-[#28241F] hover:bg-[#F5EFE4] dark:hover:bg-[#332E27] text-[#1F1B16] dark:text-[#F5F1EA] text-sm font-medium px-3.5 py-2 rounded-[10px] border border-[#857C70] dark:border-[#787065] transition-colors min-h-[44px] cursor-pointer btn-campus">
          <LogIn className="w-4 h-4 text-[#4A443C] dark:text-[#CEC7BB]" />
          <span>Sign In</span>
        </button>
      )}
      <button type="button" onClick={onOpenReportModal} className="inline-flex items-center gap-1.5 bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-medium px-4 py-2 rounded-[10px] transition-colors min-h-[44px] cursor-pointer btn-campus shadow-xs">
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

export const FeedView: React.FC<FeedViewProps> = ({
  items, claims = [], lowDataMode, itemsError, onRetryLoadItems, onClaimItem, onOpenReportModal, onFoundMatch,
  onFetchHandoverContact, onFetchFullPhoto, onFetchFullPhotos, onFetchClaimPrivateDetails, onApproveClaim, onRejectClaim, onUpdateItemStatus,
  onOpenClaimChat, unreadChatClaimIds, currentUser, isDemoMode, onNavigateToLogin, onLoadMore, onLoadAll, hasMoreItems = false, isLoadingMoreItems = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | ItemType>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedLocation, setSelectedLocation] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<FeedStatusFilter>('all');
  const [selectedDateRange, setSelectedDateRange] = useState<'all' | '24h' | '7d'>('all');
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
      const state = JSON.parse(saved);
      setSelectedCategory(state.category || 'all');
      setSelectedLocation(state.location || 'all');
      setSelectedType(state.type || 'all');
    } catch (err) {
      reportError('Restore feed filters failed', err);
      try { sessionStorage.removeItem('nilefound_feed_filters'); } catch (rmErr) { reportError('Clear corrupt feed filters failed', rmErr); }
    }
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem('nilefound_feed_filters', JSON.stringify({ category: selectedCategory, location: selectedLocation, type: selectedType }));
    } catch (err) {
      reportError('Save feed filters failed', err);
    }
  }, [selectedCategory, selectedLocation, selectedType]);

  const isAdmin = currentUser?.role === 'admin' || currentUser?.isAdmin;
  const canShowSampleToggle = Boolean(import.meta.env.DEV && isAdmin);

  useEffect(() => {
    if (import.meta.env.DEV && includeDemoSeed && canShowSampleToggle) {
      import('../data/mockItems.ts')
        .then((m) => setDemoSeedItems(m.DEMO_ITEMS))
        .catch((err) => { reportError('Load sample feed items failed', err); setDemoSeedItems([]); });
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
      .finally(() => { if (!cancelled) setIsLoadingDetailPhoto(false); });
    return () => { cancelled = true; };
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

  const resetFilters = () => {
    setSearchTerm('');
    setSelectedCategory('all');
    setSelectedLocation('all');
    setSelectedType('all');
    setSelectedStatus('all');
    setSelectedDateRange('all');
  };


  const filteredItems = useMemo(
    () => filterCampusItems(displayableItems, { searchTerm: debouncedSearch, type: selectedType, category: selectedCategory, location: selectedLocation, status: selectedStatus, dateRange: selectedDateRange }),
    [displayableItems, selectedType, selectedCategory, selectedLocation, selectedStatus, selectedDateRange, debouncedSearch]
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

  const claimContextByItem = useMemo(
    () => buildClaimContextMap(claims, filteredItems, currentUser?.id),
    [claims, filteredItems, currentUser?.id]
  );

  const hasActiveFilters = [searchTerm, selectedCategory !== 'all', selectedLocation !== 'all', selectedType !== 'all', selectedStatus !== 'all', selectedDateRange !== 'all'].some(Boolean);

  return (
    <div className="space-y-7">
      <FeedHeroBanner
        showSignIn={!currentUser}
        onNavigateToLogin={onNavigateToLogin}
        onOpenReportModal={onOpenReportModal}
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
        onSearchChange={setSearchTerm}
        onTypeChange={setSelectedType}
        onCategoryChange={setSelectedCategory}
        onStatusChange={setSelectedStatus}
        onDateRangeChange={setSelectedDateRange}
        onLocationChange={setSelectedLocation}
      />

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between text-sm text-[#5C554C] dark:text-[#A8A095] px-1 gap-2">
          <div className="flex items-center gap-3">
            <span>Showing <strong className="text-[#1F1B16] dark:text-[#F5F1EA]">{filteredItems.length}</strong> items</span>
            {canShowSampleToggle && (
              <button type="button" onClick={() => setIncludeDemoSeed(!includeDemoSeed)} className={`text-sm px-3 py-1 min-h-[44px] rounded-[10px] border transition-colors cursor-pointer btn-campus ${includeDemoSeed ? 'bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] border-[#857C70] dark:border-[#787065]' : 'bg-[#FAF6EF] dark:bg-[#141311] text-[#5C554C] dark:text-[#A8A095] border-[#C4BBAF] dark:border-[#3E3931]'}`}>
                {includeDemoSeed ? 'Sample Data Included' : '+ Show Sample Data'}
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            {hasActiveFilters && <button type="button" onClick={resetFilters} className="text-sm font-medium text-[#0F6E6E] dark:text-[#199595] hover:underline min-h-[44px] cursor-pointer">Reset All Filters</button>}
            {lowDataMode && <span className="text-[#0F6E6E] dark:text-[#199595] bg-[#E7F3F3] dark:bg-[#0D2D2D] px-2.5 py-1 rounded-[10px] text-xs font-medium border border-[#0F6E6E]/25">Low-Data: Photos hidden</span>}
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <FeedEmptyState selectedType={selectedType} onResetFilters={resetFilters} onOpenReportModal={onOpenReportModal} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredItems.map((item) => {
              const claimCtx = claimContextByItem.get(item.id) ?? EMPTY_ITEM_CLAIM_CONTEXT;
              return (
                <ItemCard
                  key={item.id}
                  item={item}
                  lowDataMode={lowDataMode}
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
              <button type="button" onClick={onLoadAll} disabled={isLoadingMoreItems} className="min-h-[44px] rounded-[10px] border border-[#0F6E6E]/40 bg-[#E7F3F3] dark:bg-[#0D2D2D] px-5 text-sm font-medium text-[#0F6E6E] dark:text-[#199595] disabled:opacity-60 cursor-pointer btn-campus">
                Load older notices to search all
              </button>
            )}
          </div>
        )}
      </div>

      {activeDetailItem && (
        <FeedDetailModal
          detailItem={activeDetailItem}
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
