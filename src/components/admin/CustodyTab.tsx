import React, { useMemo, useState } from 'react';
import { Archive, CheckCircle, MapPin, Plus, Printer, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { CampusItem, DESK_HOLDING_LOCATIONS, HoldingLocation, ItemIntakeRecord } from '../../types/index.ts';
import { formatDateDDMMYYYY, formatRelativeTime } from '../../utils/dateFormatter.ts';
import { formatHoldingLocationShort, formatItemStatusLabel } from '../../utils/labels.ts';
import { isActiveCustodyItem } from '../../utils/admin.ts';
import { isValidDisplayImageUrl } from '../../utils/imageCompressor.ts';
import { fetchItemIntake } from '../../services/firestore/intake.ts';
import {
  ADMIN_ACCENT_TEXT,
  ADMIN_BTN_AMBER,
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_SECONDARY,
  ADMIN_CARD,
  ADMIN_INPUT,
} from './adminStyles.ts';

type DeskFilter = 'all' | HoldingLocation;
type CustodyStatusFilter = 'all' | 'awaiting_dropoff' | 'in_custody' | 'verified';

interface CustodyTabProps {
  physicalCustodyItems: CampusItem[];
  lowDataMode?: boolean;
  isDemoMode?: boolean;
  isLoadingCustody?: boolean;
  onRefreshCustody?: () => Promise<unknown> | void;
  onSelectItem?: (item: CampusItem) => void;
  onOpenHandover?: (item: CampusItem, intake?: ItemIntakeRecord | null) => void;
  onPrintTag?: (item: CampusItem, intake?: ItemIntakeRecord | null) => void;
  onConfirmCustody?: (itemId: string) => Promise<boolean> | void;
  onUpdateItemStatus: (itemId: string, status: CampusItem['status']) => Promise<boolean> | void;
  onOpenAddFoundItem?: () => void;
  onOpenAddLostReport?: () => void;
  onSuccessNotice: (msg: string) => void;
  onErrorNotice: (msg: string) => void;
  onRefreshAudit: () => void;
}

export const CustodyTab: React.FC<CustodyTabProps> = ({
  physicalCustodyItems,
  lowDataMode = false,
  isDemoMode = false,
  isLoadingCustody = false,
  onRefreshCustody,
  onSelectItem,
  onOpenHandover,
  onPrintTag,
  onConfirmCustody,
  onUpdateItemStatus,
  onOpenAddFoundItem,
  onOpenAddLostReport,
  onSuccessNotice,
  onErrorNotice,
  onRefreshAudit,
}) => {
  const [deskFilter, setDeskFilter] = useState<DeskFilter>('all');
  const [statusFilter, setStatusFilter] = useState<CustodyStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [intakeCache, setIntakeCache] = useState<Record<string, ItemIntakeRecord | null>>({});
  const [loadingIntakeId, setLoadingIntakeId] = useState<string | null>(null);

  // Strictly enforce active custody (excludes returned & expired)
  const activeItems = useMemo(
    () => physicalCustodyItems.filter(isActiveCustodyItem),
    [physicalCustodyItems]
  );

  const deskCounts = useMemo(() => {
    const map: Record<string, number> = { all: activeItems.length };
    for (const d of DESK_HOLDING_LOCATIONS) map[d] = 0;
    for (const item of activeItems) {
      map[item.holdingLocation] = (map[item.holdingLocation] ?? 0) + 1;
    }
    return map;
  }, [activeItems]);

  const statusCounts = useMemo(() => {
    let awaiting = 0;
    let inCustody = 0;
    let verified = 0;
    for (const item of activeItems) {
      if (deskFilter !== 'all' && item.holdingLocation !== deskFilter) continue;
      if (item.status === 'verified') verified += 1;
      else if (item.type === 'found' && item.custodyStatus === 'awaiting_dropoff') awaiting += 1;
      else inCustody += 1;
    }
    return { awaiting, inCustody, verified };
  }, [activeItems, deskFilter]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeItems.filter((item) => {
      if (deskFilter !== 'all' && item.holdingLocation !== deskFilter) return false;
      const isAwaiting = item.type === 'found' && item.custodyStatus === 'awaiting_dropoff';
      if (statusFilter === 'awaiting_dropoff' && !isAwaiting) return false;
      if (statusFilter === 'verified' && item.status !== 'verified') return false;
      if (statusFilter === 'in_custody' && (isAwaiting || item.status === 'verified')) return false;

      if (q) {
        const hay = `${item.refCode ?? ''} ${item.title} ${item.location} ${item.brand ?? ''} ${item.color ?? ''} ${intakeCache[item.id]?.shelfBin ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeItems, deskFilter, statusFilter, searchQuery, intakeCache]);

  const loadIntakeBin = async (itemId: string) => {
    if (isDemoMode) {
      setIntakeCache((prev) => ({
        ...prev,
        [itemId]: { loggedByUid: 'demo', shelfBin: 'Demo Shelf A1', updatedAt: new Date().toISOString() },
      }));
      return;
    }
    setLoadingIntakeId(itemId);
    try {
      const record = await fetchItemIntake(itemId);
      setIntakeCache((prev) => ({ ...prev, [itemId]: record }));
    } catch {
      onErrorNotice('Could not load staff shelf/bin record.');
    } finally {
      setLoadingIntakeId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${ADMIN_CARD} p-5 flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <h2 className="font-serif font-bold text-base">Gate &amp; Office Custody Ledger</h2>
          <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] mt-0.5">
            Active physical items held at campus desks (excludes returned &amp; expired).
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-xs bg-[#E7F3F3] dark:bg-[#0D2D2D] ${ADMIN_ACCENT_TEXT} border border-[#0F6E6E]/30 font-mono font-bold px-3 py-1.5 rounded-full shrink-0`}>
            {activeItems.length} Active Held
          </span>
          {onRefreshCustody && (
            <button
              type="button"
              disabled={isLoadingCustody}
              onClick={() => void onRefreshCustody()}
              className={ADMIN_BTN_SECONDARY}
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingCustody ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          )}
          {onOpenAddFoundItem && (
            <button type="button" onClick={onOpenAddFoundItem} className={ADMIN_BTN_PRIMARY}>
              <Plus className="w-4 h-4" />
              <span>Log Found</span>
            </button>
          )}
          {onOpenAddLostReport && (
            <button type="button" onClick={onOpenAddLostReport} className={ADMIN_BTN_AMBER}>
              <Plus className="w-4 h-4" />
              <span>Log Lost</span>
            </button>
          )}
        </div>
      </div>

      {/* Desk tabs + status chips + search */}
      <div className={`${ADMIN_CARD} p-4 space-y-3`}>
        <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar" role="group" aria-label="Filter by campus desk">
          <button
            type="button"
            aria-pressed={deskFilter === 'all'}
            onClick={() => setDeskFilter('all')}
            className={`min-h-[44px] px-3 py-1.5 rounded-[10px] text-xs font-semibold border whitespace-nowrap cursor-pointer ${
              deskFilter === 'all'
                ? 'bg-[#0F6E6E] text-white border-[#0F6E6E]'
                : 'bg-white dark:bg-[#141311] text-[#4A443C] dark:text-[#CEC7BB] border-[#C4BBAF] dark:border-[#3E3931]'
            }`}
          >
            All Desks ({deskCounts.all})
          </button>
          {DESK_HOLDING_LOCATIONS.map((desk) => (
            <button
              key={desk}
              type="button"
              aria-pressed={deskFilter === desk}
              onClick={() => setDeskFilter(desk)}
              className={`min-h-[44px] px-3 py-1.5 rounded-[10px] text-xs font-semibold border whitespace-nowrap cursor-pointer ${
                deskFilter === desk
                  ? 'bg-[#0F6E6E] text-white border-[#0F6E6E]'
                  : 'bg-white dark:bg-[#141311] text-[#4A443C] dark:text-[#CEC7BB] border-[#C4BBAF] dark:border-[#3E3931]'
              }`}
            >
              {formatHoldingLocationShort(desk)} ({deskCounts[desk] ?? 0})
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by custody status">
            {([
              { id: 'all', label: 'All Active' },
              { id: 'awaiting_dropoff', label: `Awaiting Drop-off (${statusCounts.awaiting})` },
              { id: 'in_custody', label: `In Custody (${statusCounts.inCustody})` },
              { id: 'verified', label: `Ready for Pickup (${statusCounts.verified})` },
            ] as const).map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={statusFilter === chip.id}
                onClick={() => setStatusFilter(chip.id)}
                className={`min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-medium border cursor-pointer ${
                  statusFilter === chip.id
                    ? 'bg-[#E7F3F3] dark:bg-[#0D2D2D] border-[#0F6E6E] dark:border-[#3BB5B5] text-[#0F6E6E] dark:text-[#3BB5B5] font-bold'
                    : 'bg-white dark:bg-[#141311] border-[#C4BBAF] dark:border-[#3E3931] text-[#4A443C] dark:text-[#CEC7BB]'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <search className="relative sm:w-64" aria-label="Search custody items">
            <Search className="w-4 h-4 text-[#5C554C] dark:text-[#A8A095] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tag code or title…"
              aria-label="Search custody ledger by tag or title"
              className={`${ADMIN_INPUT} pl-9`}
            />
          </search>
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className={`${ADMIN_CARD} p-10 text-center space-y-3`}>
          <MapPin className={`w-9 h-9 mx-auto ${ADMIN_ACCENT_TEXT}`} />
          <h3 className="font-serif font-bold text-base">
            {activeItems.length === 0 ? 'No active items held at campus desks' : 'No custody items match this filter'}
          </h3>
          <p className="text-sm text-[#5C554C] dark:text-[#A8A095]">
            Found and lost desk items logged at Main Gate, Library, Student Affairs, or Faculty offices appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredItems.map((item) => {
            const awaitingDropoff = item.type === 'found' && item.custodyStatus === 'awaiting_dropoff';
            const thumb =
              !lowDataMode && item.category !== 'student_id'
                ? [item.thumbUrl, item.imageUrl, item.imageUrls?.[0]].find((u) => isValidDisplayImageUrl(u))
                : undefined;
            const cachedIntake = Object.prototype.hasOwnProperty.call(intakeCache, item.id)
              ? intakeCache[item.id]
              : undefined;
            const isBusy = busyId === item.id;

            return (
              <article key={item.id} className={`${ADMIN_CARD} p-4 sm:p-5 space-y-3 hover:border-[#0F6E6E]/50 transition-colors flex flex-col`}>
                <div className="flex items-start gap-3">
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={item.title}
                      width={64}
                      height={64}
                      loading="lazy"
                      className="w-16 h-16 aspect-square rounded-[10px] object-cover border border-[#C4BBAF] dark:border-[#3E3931] shrink-0 bg-[#FAF6EF] dark:bg-[#141311]"
                    />
                  ) : (
                    <div className="w-16 h-16 aspect-square rounded-[10px] border border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#141311] flex items-center justify-center shrink-0 text-[#5C554C] dark:text-[#A8A095]">
                      <Archive className="w-5 h-5" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.refCode && (
                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931]">
                          {item.refCode}
                        </span>
                      )}
                      {awaitingDropoff ? (
                        <span className="text-xs bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C] border border-[#E8A317]/40 px-2 py-0.5 rounded-[8px] font-semibold">
                          Awaiting Drop-off
                        </span>
                      ) : item.status === 'verified' ? (
                        <span className="text-xs bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[#0F6E6E] dark:text-[#3BB5B5] border border-[#0F6E6E]/35 px-2 py-0.5 rounded-[8px] font-semibold">
                          Ready for Pickup
                        </span>
                      ) : (
                        <span className="text-xs bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A] border border-[#2F7D4F]/30 px-2 py-0.5 rounded-[8px] font-semibold">
                          In Custody
                        </span>
                      )}
                      <span className={`text-xs bg-[#FAF6EF] dark:bg-[#141311] ${ADMIN_ACCENT_TEXT} border border-[#0F6E6E]/30 px-2 py-0.5 rounded-[8px] font-semibold`}>
                        {formatHoldingLocationShort(item.holdingLocation)}
                      </span>
                    </div>

                    {onSelectItem ? (
                      <h3 className="font-serif font-bold text-sm">
                        <button
                          type="button"
                          onClick={() => onSelectItem(item)}
                          className="text-left hover:underline cursor-pointer flex items-center min-h-[44px] -my-2"
                        >
                          {item.title}
                        </button>
                      </h3>
                    ) : (
                      <h3 className="font-serif font-bold text-sm">{item.title}</h3>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C554C] dark:text-[#A8A095]">
                      <span>{formatItemStatusLabel(item.status)}</span>
                      {cachedIntake?.shelfBin ? (
                        <span className="font-mono font-bold px-2 py-0.5 rounded bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[#0F6E6E] dark:text-[#3BB5B5]">
                          Bin: {cachedIntake.shelfBin}
                        </span>
                      ) : cachedIntake === null ? (
                        <span className="italic">No bin recorded</span>
                      ) : (
                        <button
                          type="button"
                          disabled={loadingIntakeId === item.id}
                          onClick={() => void loadIntakeBin(item.id)}
                          className={`underline font-medium cursor-pointer inline-flex items-center min-h-[44px] -my-2 ${ADMIN_ACCENT_TEXT}`}
                        >
                          {loadingIntakeId === item.id ? 'Checking bin…' : 'Show shelf/bin'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-[#4A443C] dark:text-[#CEC7BB] line-clamp-2 leading-relaxed">
                  {item.description}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C554C] dark:text-[#A8A095] pt-2 border-t border-[#C4BBAF] dark:border-[#3E3931]">
                  <span className="flex items-center gap-1 min-w-0 truncate">
                    <MapPin className={`w-3.5 h-3.5 shrink-0 ${ADMIN_ACCENT_TEXT}`} />
                    <span className="truncate">{item.location}</span>
                  </span>
                  <span className="shrink-0">
                    {formatDateDDMMYYYY(item.dateLostOrFound)} · {formatRelativeTime(item.createdAt)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 mt-auto pt-1">
                  {awaitingDropoff && onConfirmCustody && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyId(item.id);
                        try {
                          const ok = await onConfirmCustody(item.id);
                          if (ok === false) return onErrorNotice('Could not confirm drop-off custody.');
                          onSuccessNotice(`Confirmed physical custody for "${item.title}".`);
                          onRefreshAudit();
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className={`${ADMIN_BTN_AMBER} flex-1`}
                    >
                      <CheckCircle className="w-4 h-4" />
                      <span>{isBusy ? 'Confirming…' : 'Confirm Drop-off'}</span>
                    </button>
                  )}
                  {onOpenHandover && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onOpenHandover(item, cachedIntake)}
                      className={`${ADMIN_BTN_PRIMARY} flex-1`}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Handover</span>
                    </button>
                  )}
                  {!onOpenHandover && item.status === 'verified' && !awaitingDropoff && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyId(item.id);
                        try {
                          const ok = await onUpdateItemStatus(item.id, 'returned');
                          if (ok === false) return onErrorNotice('Could not mark handover returned.');
                          onSuccessNotice(`Confirmed physical handover for "${item.title}".`);
                          onRefreshAudit();
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className={`${ADMIN_BTN_PRIMARY} flex-1`}
                    >
                      Mark Returned
                    </button>
                  )}
                  {onPrintTag && (
                    <button
                      type="button"
                      onClick={() => onPrintTag(item, cachedIntake)}
                      className={ADMIN_BTN_SECONDARY}
                    >
                      <Printer className="w-4 h-4" />
                      <span>Print Tag</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
