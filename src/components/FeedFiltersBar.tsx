/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Semantic <search> filter bar with collapsible mobile filters, quick-tap pills,
 * sort selector, saved Watchlist presets (localStorage), and alias-aware location picker.
 */

import React, { useMemo, useState } from 'react';
import { Bookmark, BookmarkPlus, Filter, Search, X } from 'lucide-react';
import { CampusItem, ItemType } from '../types/index.ts';
import { CATEGORIES, ITEM_EXPIRY_DAYS } from '../config/catalog.ts';
import { NILE_LOCATION_GROUPS, OTHER_LOCATION_FILTER_VALUE } from '../config/locations.ts';
import type { FeedSortOption, FeedStatusFilter } from '../utils/feedFilters.ts';
import { runWithViewTransition } from '../utils/viewTransitions.ts';

export interface WatchlistPreset {
  id: string;
  label: string;
  type: 'all' | ItemType;
  category: string;
  location: string;
  dateRange: 'all' | '24h' | '7d';
  searchTerm: string;
  lastSavedAt: number;
}

interface FeedFiltersBarProps {
  displayableItems: CampusItem[];
  foundCount: number;
  lostCount: number;
  searchTerm: string;
  selectedType: 'all' | ItemType;
  selectedCategory: string;
  selectedStatus: FeedStatusFilter;
  selectedDateRange: 'all' | '24h' | '7d';
  selectedLocation: string;
  selectedSort?: FeedSortOption;
  watchlists?: WatchlistPreset[];
  hasActiveFilters?: boolean;
  onSearchChange: (val: string) => void;
  onTypeChange: (val: 'all' | ItemType) => void;
  onCategoryChange: (val: string) => void;
  onStatusChange: (val: FeedStatusFilter) => void;
  onDateRangeChange: (val: 'all' | '24h' | '7d') => void;
  onLocationChange: (val: string) => void;
  onSortChange?: (val: FeedSortOption) => void;
  onApplyQuickPreset?: (preset: {
    type?: 'all' | ItemType;
    category?: string;
    location?: string;
    dateRange?: 'all' | '24h' | '7d';
    status?: FeedStatusFilter;
    searchTerm?: string;
  }) => void;
  onSaveWatchlist?: () => void;
  onApplyWatchlist?: (preset: WatchlistPreset) => void;
  onRemoveWatchlist?: (id: string) => void;
}

const FILTER_SELECT =
  'w-full text-base sm:text-sm px-3 py-2 rounded-[10px] border border-[#857C70] dark:border-[#787065] focus:border-[#0F6E6E] bg-white dark:bg-[#141311] text-[#1F1B16] dark:text-[#F5F1EA] min-h-[44px] cursor-pointer';

export const FeedFiltersBar: React.FC<FeedFiltersBarProps> = ({
  displayableItems,
  foundCount,
  lostCount,
  searchTerm,
  selectedType,
  selectedCategory,
  selectedStatus,
  selectedDateRange,
  selectedLocation,
  selectedSort = 'newest',
  watchlists = [],
  hasActiveFilters = false,
  onSearchChange,
  onTypeChange,
  onCategoryChange,
  onStatusChange,
  onDateRangeChange,
  onLocationChange,
  onSortChange,
  onApplyQuickPreset,
  onSaveWatchlist,
  onApplyWatchlist,
  onRemoveWatchlist,
}) => {
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of displayableItems) {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    return counts;
  }, [displayableItems]);

  const activeAdvancedFilterCount = [
    selectedCategory !== 'all',
    selectedStatus !== 'all',
    selectedDateRange !== 'all',
    selectedLocation !== 'all',
    selectedSort !== 'newest',
  ].filter(Boolean).length;

  const isPillAll =
    selectedType === 'all' &&
    selectedCategory === 'all' &&
    selectedLocation === 'all' &&
    selectedDateRange === 'all' &&
    selectedStatus === 'all' &&
    !searchTerm.trim();

  const quickPills: Array<{
    id: string;
    label: string;
    active: boolean;
    apply: () => void;
  }> = [
    {
      id: 'all',
      label: 'All',
      active: isPillAll,
      apply: () =>
        onApplyQuickPreset
          ? onApplyQuickPreset({ type: 'all', category: 'all', location: 'all', dateRange: 'all', status: 'all', searchTerm: '' })
          : onTypeChange('all'),
    },
    {
      id: 'found_today',
      label: 'Found Today',
      active: selectedType === 'found' && selectedDateRange === '24h',
      apply: () =>
        onApplyQuickPreset
          ? onApplyQuickPreset({ type: 'found', category: 'all', location: 'all', dateRange: '24h', status: 'active' })
          : (onTypeChange('found'), onDateRangeChange('24h')),
    },
    {
      id: 'student_ids',
      label: 'Student IDs',
      active: selectedCategory === 'student_id',
      apply: () => onCategoryChange(selectedCategory === 'student_id' ? 'all' : 'student_id'),
    },
    {
      id: 'phones',
      label: 'Phones / Tech',
      active: selectedCategory === 'phone_tech',
      apply: () => onCategoryChange(selectedCategory === 'phone_tech' ? 'all' : 'phone_tech'),
    },
    {
      id: 'keys',
      label: 'Keys',
      active: selectedCategory === 'keys',
      apply: () => onCategoryChange(selectedCategory === 'keys' ? 'all' : 'keys'),
    },
    {
      id: 'calculators',
      label: 'Calculators',
      active: selectedCategory === 'calculator',
      apply: () => onCategoryChange(selectedCategory === 'calculator' ? 'all' : 'calculator'),
    },
    {
      id: 'main_gate',
      label: 'At Main Gate',
      active: selectedLocation === 'Main Campus Gate',
      apply: () => onLocationChange(selectedLocation === 'Main Campus Gate' ? 'all' : 'Main Campus Gate'),
    },
  ];

  const countNewSince = (preset: WatchlistPreset): number => {
    return displayableItems.filter((it) => {
      if (new Date(it.createdAt).getTime() <= preset.lastSavedAt) return false;
      if (preset.type !== 'all' && it.type !== preset.type) return false;
      if (preset.category !== 'all' && it.category !== preset.category) return false;
      if (preset.location !== 'all' && it.location !== preset.location) return false;
      if (preset.searchTerm && !`${it.title} ${it.description} ${it.location}`.toLowerCase().includes(preset.searchTerm.toLowerCase())) {
        return false;
      }
      return true;
    }).length;
  };

  return (
    <search
      aria-label="Search and filter campus notices"
      className="block bg-white dark:bg-[#1E1C18] rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] p-3 sm:p-4 space-y-2.5 sm:space-y-3 shadow-[var(--shadow-card)]"
    >
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 min-w-0">
            <label htmlFor="feed-search-input" className="sr-only">Search notices</label>
            <Search className="w-4 h-4 text-[#5C554C] dark:text-[#A8A095] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              id="feed-search-input"
              type="search"
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search items or places"
              autoComplete="off"
              className="w-full text-base sm:text-sm pl-9 pr-10 md:pr-14 py-2.5 rounded-[10px] border border-[#857C70] dark:border-[#787065] focus:border-[#0F6E6E] bg-[#FAF6EF]/60 dark:bg-[#141311] text-[#1F1B16] dark:text-[#F5F1EA] placeholder:text-[#5C554C] dark:placeholder:text-[#A8A095] transition-colors min-h-[44px]"
            />
            {!searchTerm && (
              <kbd
                aria-hidden="true"
                className="hidden md:inline-flex items-center px-1.5 py-0.5 text-xs font-sans text-[#5C554C] dark:text-[#A8A095] bg-white dark:bg-[#1E1C18] border border-[#C4BBAF] dark:border-[#3E3931] rounded absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              >
                /
              </kbd>
            )}
            {searchTerm && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 text-[#5C554C] dark:text-[#A8A095] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] p-2 min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            aria-expanded={mobileFiltersOpen}
            aria-controls="feed-advanced-filters"
            className={`sm:hidden inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] min-w-[44px] rounded-[10px] border text-xs font-semibold cursor-pointer shrink-0 transition-colors btn-campus ${
              mobileFiltersOpen || activeAdvancedFilterCount > 0
                ? 'border-[#0F6E6E]/60 bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[var(--color-accent-ink)]'
                : 'border-[#857C70] dark:border-[#787065] bg-[#FAF6EF] dark:bg-[#141311] text-[#1F1B16] dark:text-[#F5F1EA]'
            }`}
          >
            <Filter className="w-4 h-4 shrink-0" />
            <span>Filters</span>
            {activeAdvancedFilterCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#0F6E6E] text-white text-xs font-bold inline-flex items-center justify-center tabular-nums">
                {activeAdvancedFilterCount}
              </span>
            )}
          </button>
        </div>

        <div
          role="group"
          aria-label="Filter by notice type"
          className="w-full sm:w-auto grid grid-cols-3 sm:flex bg-[#FAF6EF] dark:bg-[#141311] p-1 rounded-[10px] border border-[#857C70] dark:border-[#787065] gap-1 shrink-0"
        >
          <button
            type="button"
            aria-pressed={selectedType === 'all'}
            onClick={() => runWithViewTransition(() => onTypeChange('all'))}
            className={`px-2 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-[8px] transition-colors min-h-[44px] sm:min-h-[40px] cursor-pointer text-center whitespace-nowrap tabular-nums ${
              selectedType === 'all'
                ? 'bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] border border-[#857C70] dark:border-[#787065] shadow-xs font-semibold'
                : 'text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA]'
            }`}
          >
            All ({displayableItems.length})
          </button>
          <button
            type="button"
            aria-pressed={selectedType === 'found'}
            onClick={() => runWithViewTransition(() => onTypeChange('found'))}
            className={`px-2 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-[8px] transition-colors min-h-[44px] sm:min-h-[40px] cursor-pointer text-center whitespace-nowrap tabular-nums ${
              selectedType === 'found'
                ? 'bg-[#2F7D4F] text-white shadow-xs font-semibold'
                : 'text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA]'
            }`}
          >
            Found ({foundCount})
          </button>
          <button
            type="button"
            aria-pressed={selectedType === 'lost'}
            onClick={() => runWithViewTransition(() => onTypeChange('lost'))}
            className={`px-2 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-[8px] transition-colors min-h-[44px] sm:min-h-[40px] cursor-pointer text-center whitespace-nowrap tabular-nums ${
              selectedType === 'lost'
                ? 'bg-[#E8A317] text-[#1F1B16] font-semibold shadow-xs'
                : 'text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA]'
            }`}
          >
            Lost ({lostCount})
          </button>
        </div>
      </div>

      {/* Quick-tap filter chips (edge-to-edge swipeable on mobile, 44px touch targets) */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x snap-proximity -mx-3 px-3 sm:mx-0 sm:px-0"
        role="group"
        aria-label="Quick filters"
      >
        {quickPills.map((pill) => (
          <button
            key={pill.id}
            type="button"
            aria-pressed={pill.active}
            onClick={() => runWithViewTransition(pill.apply)}
            className={`snap-start shrink-0 inline-flex items-center justify-center px-3 min-h-[44px] min-w-[44px] rounded-[10px] text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              pill.active
                ? 'bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[var(--color-accent-ink)] border-[#0F6E6E]/50 font-semibold'
                : 'bg-[#FAF6EF] dark:bg-[#141311] text-[#4A443C] dark:text-[#CEC7BB] border-[#C4BBAF] dark:border-[#3E3931] hover:border-[#857C70]'
            }`}
          >
            {pill.label}
          </button>
        ))}

        {onSaveWatchlist && hasActiveFilters && watchlists.length < 3 && (
          <button
            type="button"
            onClick={onSaveWatchlist}
            className="snap-start shrink-0 sm:ml-auto inline-flex items-center gap-1 px-3 min-h-[44px] rounded-[10px] text-xs font-semibold border border-dashed border-[#0F6E6E]/50 text-[var(--color-accent-ink)] hover:bg-[#E7F3F3]/60 dark:hover:bg-[#0D2D2D]/60 cursor-pointer whitespace-nowrap"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>Save Preset</span>
          </button>
        )}
      </div>

      {/* Saved Watchlist Presets (localStorage, Spark $0) */}
      {watchlists.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
          <span className="inline-flex items-center gap-1 text-[#5C554C] dark:text-[#A8A095] font-medium mr-1">
            <Bookmark className="w-3.5 h-3.5" />
            <span>Saved:</span>
          </span>
          {watchlists.map((preset) => {
            const newCount = countNewSince(preset);
            return (
              <span
                key={preset.id}
                className="inline-flex items-center rounded-[10px] border border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#141311] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => runWithViewTransition(() => onApplyWatchlist?.(preset))}
                  className="px-2.5 min-h-[44px] text-xs font-medium text-[#1F1B16] dark:text-[#F5F1EA] hover:text-[var(--color-accent-ink)] cursor-pointer inline-flex items-center gap-1.5"
                >
                  <span>{preset.label}</span>
                  {newCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#E8A317] text-[#1F1B16] font-bold tabular-nums">
                      +{newCount}
                    </span>
                  )}
                </button>
                {onRemoveWatchlist && (
                  <button
                    type="button"
                    aria-label={`Remove saved preset ${preset.label}`}
                    onClick={() => onRemoveWatchlist(preset.id)}
                    className="px-2.5 min-h-[44px] inline-flex items-center justify-center text-[#5C554C] dark:text-[#A8A095] hover:text-[#9B1C1C] dark:hover:text-[#F87171] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}

      {/* Collapsible on <sm, inline grid on sm+ */}
      <div
        id="feed-advanced-filters"
        className={`${mobileFiltersOpen ? 'grid tab-fade-in' : 'hidden'} sm:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-[#C4BBAF]/80 dark:border-[#3E3931]`}
      >
        <div>
          <label htmlFor="filter-category" className="block text-xs font-semibold text-[#4A443C] dark:text-[#CEC7BB] mb-1">
            Category
          </label>
          <select id="filter-category" value={selectedCategory} onChange={(e) => onCategoryChange(e.target.value)} className={FILTER_SELECT}>
            <option value="all">All Categories ({displayableItems.length})</option>
            {CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>{cat.label} ({categoryCounts.get(cat.id) ?? 0})</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="filter-status" className="block text-xs font-semibold text-[#4A443C] dark:text-[#CEC7BB] mb-1">
            Status
          </label>
          <select id="filter-status" value={selectedStatus} onChange={(e) => onStatusChange(e.target.value as FeedStatusFilter)} className={FILTER_SELECT}>
            <option value="all">All Statuses</option>
            <option value="active">Open</option>
            <option value="claimed">Claim Pending</option>
            <option value="resolved">Returned</option>
            <option value="expired">Expired (&gt;{ITEM_EXPIRY_DAYS} days)</option>
          </select>
        </div>
        <div>
          <label htmlFor="filter-date" className="block text-xs font-semibold text-[#4A443C] dark:text-[#CEC7BB] mb-1">
            Date Range
          </label>
          <select id="filter-date" value={selectedDateRange} onChange={(e) => onDateRangeChange(e.target.value as 'all' | '24h' | '7d')} className={FILTER_SELECT}>
            <option value="all">All Time</option>
            <option value="24h">Last 24 Hours</option>
            <option value="7d">Last 7 Days</option>
          </select>
        </div>
        <div>
          <label htmlFor="filter-location" className="block text-xs font-semibold text-[#4A443C] dark:text-[#CEC7BB] mb-1">
            Campus Location
          </label>
          <select id="filter-location" value={selectedLocation} onChange={(e) => onLocationChange(e.target.value)} className={FILTER_SELECT}>
            <option value="all">All Campus Locations</option>
            {NILE_LOCATION_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.entries.map((entry) => (
                  <option key={entry.id} value={entry.value}>{entry.label}</option>
                ))}
              </optgroup>
            ))}
            <option value={OTHER_LOCATION_FILTER_VALUE}>Other places (typed by reporter)</option>
          </select>
        </div>
        <div>
          <label htmlFor="filter-sort" className="block text-xs font-semibold text-[#4A443C] dark:text-[#CEC7BB] mb-1">
            Sort By
          </label>
          <select
            id="filter-sort"
            value={selectedSort}
            onChange={(e) => onSortChange?.(e.target.value as FeedSortOption)}
            className={FILTER_SELECT}
          >
            <option value="newest">Newest Posted</option>
            <option value="date_desc">Date Lost / Found</option>
            <option value="desk_first">Desk Custody First</option>
            <option value="urgent">Urgent (IDs, Tech, Keys)</option>
          </select>
        </div>
      </div>
    </search>
  );
};
