/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Personal "My Activity" workspace showing the signed-in user's reports, claims, and active chats.
 */

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Hand,
  MessageSquare,
  Pencil,
  Trash2,
  CheckCircle2,
  MapPin,
  Clock,
  RotateCcw,
  Plus,
  ShieldCheck,
  Share2,
} from 'lucide-react';
import { CampusItem, ClaimRecord, User } from '../types/index.ts';
import { formatRelativeTime } from '../utils/dateFormatter.ts';
import { isClaimChatWritable } from '../utils/chat.ts';
import { buildWhatsAppHandoverFollowUpUrl } from '../utils/shareLinks.ts';
import { fetchItemsByIds, fetchUserAuthoredItems } from '../services/firestore/items.ts';
import { ShareItemButtons } from './ShareItemButtons.tsx';

type ActivitySection = 'reports' | 'claims' | 'chats';

interface MyActivityViewProps {
  currentUser: User | null;
  isDemoMode: boolean;
  items: CampusItem[];
  claims: ClaimRecord[];
  unreadChatClaimIds: Set<string>;
  onNavigateToLogin: () => void;
  onOpenReportModal: () => void;
  onEditItem: (item: CampusItem) => void;
  onUpdateItemStatus: (itemId: string, status: CampusItem['status']) => Promise<boolean>;
  onDeleteItem: (itemId: string) => Promise<boolean>;
  onWithdrawClaim: (claimId: string, itemId: string) => Promise<boolean>;
  onClaimItem: (item: CampusItem) => void;
  onOpenClaimChat: (claim: ClaimRecord, item?: CampusItem) => void;
}

const STATUS_BADGE: Record<CampusItem['status'], string> = {
  open: 'bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A] border-[#2F7D4F]/30',
  claim_requested: 'bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C] border-[#E8A317]/35',
  verified: 'bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[#0F6E6E] dark:text-[#199595] border-[#0F6E6E]/30',
  returned: 'bg-[#F5EFE4] dark:bg-[#28241F] text-[#4A443C] dark:text-[#CEC7BB] border-[#857C70]/40',
  expired: 'bg-[#FDF2F2] dark:bg-[#2B0E0E] text-[#9B1C1C] dark:text-[#F87171] border-[#F87171]/35',
};

const ITEM_STATUS_LABEL: Record<CampusItem['status'], string> = {
  open: 'Open',
  claim_requested: 'Claim Pending',
  verified: 'Verified',
  returned: 'Returned',
  expired: 'Expired',
};

const CLAIM_BADGE: Record<ClaimRecord['status'], string> = {
  pending: 'bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C] border-[#E8A317]/35',
  approved: 'bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A] border-[#2F7D4F]/35',
  rejected: 'bg-[#FDF2F2] dark:bg-[#2B0E0E] text-[#9B1C1C] dark:text-[#F87171] border-[#F87171]/35',
};

const CLAIM_STATUS_LABEL: Record<ClaimRecord['status'], string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

export const MyActivityView: React.FC<MyActivityViewProps> = ({
  currentUser,
  isDemoMode,
  items,
  claims,
  unreadChatClaimIds,
  onNavigateToLogin,
  onOpenReportModal,
  onEditItem,
  onUpdateItemStatus,
  onDeleteItem,
  onWithdrawClaim,
  onClaimItem,
  onOpenClaimChat,
}) => {
  const [section, setSection] = useState<ActivitySection>('reports');
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'withdraw'; claim: ClaimRecord }
    | { kind: 'delete'; item: CampusItem }
    | null
  >(null);
  const [isBusy, setIsBusy] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [extraItems, setExtraItems] = useState<CampusItem[]>([]);
  const [isLoadingExtra, setIsLoadingExtra] = useState(false);

  const confirmDialogRef = useRef<HTMLDialogElement>(null);
  const confirmTitleId = useId();
  const fetchedClaimItemIdsRef = useRef<Set<string>>(new Set());
  const tabRefs = useRef<Record<ActivitySection, HTMLButtonElement | null>>({
    reports: null,
    claims: null,
    chats: null,
  });

  const uid = currentUser?.id;

  // Fetch all reports authored by this user so older reports beyond the first feed page appear here.
  useEffect(() => {
    fetchedClaimItemIdsRef.current.clear();
    setExtraItems([]);
    if (!uid || isDemoMode) {
      setIsLoadingExtra(false);
      return;
    }

    let cancelled = false;
    setIsLoadingExtra(true);
    fetchUserAuthoredItems(uid)
      .then((authored) => {
        if (cancelled) return;
        setExtraItems((prev) => {
          const map = new Map<string, CampusItem>();
          prev.forEach((it) => map.set(it.id, it));
          authored.forEach((it) => map.set(it.id, it));
          return Array.from(map.values());
        });
      })
      .catch(() => {
        // Feed items still render as a fallback; errors are already logged by the service.
      })
      .finally(() => {
        if (!cancelled) setIsLoadingExtra(false);
      });

    return () => {
      cancelled = true;
    };
  }, [uid, isDemoMode]);

  // Fetch items referenced by the user's claims if they have aged off the first feed page.
  const knownItemIds = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => set.add(it.id));
    extraItems.forEach((it) => set.add(it.id));
    return set;
  }, [items, extraItems]);

  const missingClaimItemIdsKey = useMemo(() => {
    if (!uid || isDemoMode) return '';
    const missing: string[] = [];
    for (const c of claims) {
      if (
        (c.claimantId === uid || c.finderId === uid) &&
        !knownItemIds.has(c.itemId) &&
        !fetchedClaimItemIdsRef.current.has(c.itemId)
      ) {
        missing.push(c.itemId);
      }
    }
    return Array.from(new Set(missing)).sort().join(',');
  }, [claims, uid, isDemoMode, knownItemIds]);

  useEffect(() => {
    if (!missingClaimItemIdsKey || !uid || isDemoMode) return;
    const ids = missingClaimItemIdsKey.split(',').filter(Boolean);
    ids.forEach((id) => fetchedClaimItemIdsRef.current.add(id));

    let cancelled = false;
    fetchItemsByIds(ids)
      .then((fetched) => {
        if (cancelled || fetched.length === 0) return;
        setExtraItems((prev) => {
          const map = new Map<string, CampusItem>();
          prev.forEach((it) => map.set(it.id, it));
          fetched.forEach((it) => map.set(it.id, it));
          return Array.from(map.values());
        });
      })
      .catch(() => {
        // Non-blocking fallback; claim cards still render with claim.itemTitle.
      });

    return () => {
      cancelled = true;
    };
  }, [missingClaimItemIdsKey, uid, isDemoMode]);

  useEffect(() => {
    const dialog = confirmDialogRef.current;
    if (!dialog) return;
    if (confirmAction && !dialog.open) {
      setConfirmError(null);
      dialog.showModal();
    } else if (!confirmAction && dialog.open) {
      dialog.close();
    }
  }, [confirmAction]);

  useEffect(() => {
    const dialog = confirmDialogRef.current;
    if (!dialog) return;
    const onClose = () => {
      dialog.returnValue = '';
      setConfirmAction(null);
      setConfirmError(null);
    };
    dialog.addEventListener('close', onClose);
    return () => dialog.removeEventListener('close', onClose);
  }, []);

  // Merge live feed items with supplemental user/claimed items (live items win on ID conflict).
  const mergedItems = useMemo(() => {
    const map = new Map<string, CampusItem>();
    extraItems.forEach((it) => map.set(it.id, it));
    items.forEach((it) => map.set(it.id, it));
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [items, extraItems]);

  const myReports = useMemo(
    () => (uid ? mergedItems.filter((it) => it.authorId === uid) : []),
    [mergedItems, uid]
  );

  const myOutgoingClaims = useMemo(
    () => (uid ? claims.filter((c) => c.claimantId === uid) : []),
    [claims, uid]
  );

  const itemsById = useMemo(() => new Map(mergedItems.map((it) => [it.id, it])), [mergedItems]);

  const activeChats = useMemo(() => {
    if (!uid) return [];
    return claims.filter((c) => {
      const isParticipant = c.claimantId === uid || c.finderId === uid;
      if (!isParticipant) return false;
      const item = itemsById.get(c.itemId);
      return isClaimChatWritable(c.status, item?.status);
    });
  }, [claims, uid, itemsById]);

  if (!currentUser) {
    return (
      <section className="max-w-lg mx-auto my-10 p-6 rounded-[16px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] text-center space-y-4">
        <h2 className="font-serif font-bold text-xl">Sign in to view your activity</h2>
        <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB]">
          Track your lost and found reports, manage pending claims, and open handover chats in one place.
        </p>
        <button
          type="button"
          onClick={onNavigateToLogin}
          className="px-5 py-2.5 min-h-[44px] rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold cursor-pointer btn-campus"
        >
          Sign in with Nile University email
        </button>
      </section>
    );
  }

  const tabs: Array<{
    id: ActivitySection;
    prefix: string;
    shortLabel: string;
    count: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'reports',
      prefix: 'My ',
      shortLabel: 'Reports',
      count: myReports.length,
      icon: <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />,
    },
    {
      id: 'claims',
      prefix: 'My ',
      shortLabel: 'Claims',
      count: myOutgoingClaims.length,
      icon: <Hand className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />,
    },
    {
      id: 'chats',
      prefix: 'Active ',
      shortLabel: 'Chats',
      count: activeChats.length,
      icon: <MessageSquare className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />,
    },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const order: ActivitySection[] = ['reports', 'claims', 'chats'];
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % order.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + order.length) % order.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = order.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const next = order[nextIdx];
      setSection(next);
      tabRefs.current[next]?.focus();
    }
  };

  const handleMarkReturned = async (itemId: string) => {
    setActionError(null);
    setBusyItemId(itemId);
    try {
      const ok = await onUpdateItemStatus(itemId, 'returned');
      if (ok) {
        setExtraItems((prev) => prev.map((it) => (it.id === itemId ? { ...it, status: 'returned' } : it)));
      } else {
        setActionError('Could not mark this item as returned. Check your connection and try again.');
      }
    } finally {
      setBusyItemId(null);
    }
  };

  const handleConfirmProceed = async () => {
    if (!confirmAction) return;
    setIsBusy(true);
    setConfirmError(null);
    try {
      const ok =
        confirmAction.kind === 'withdraw'
          ? await onWithdrawClaim(confirmAction.claim.id, confirmAction.claim.itemId)
          : await onDeleteItem(confirmAction.item.id);
      if (ok) {
        if (confirmAction.kind === 'delete') {
          const deletedId = confirmAction.item.id;
          setExtraItems((prev) => prev.filter((it) => it.id !== deletedId));
        }
        confirmDialogRef.current?.close();
      } else {
        setConfirmError('Could not complete this action. Check your connection and try again.');
      }
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif font-bold text-2xl text-[#1F1B16] dark:text-[#F5F1EA]">My Activity</h2>
          <p className="text-sm text-[#5C554C] dark:text-[#A8A095]">
            Manage your posted notices, pending ownership claims, and handover chats.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenReportModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold cursor-pointer btn-campus"
        >
          <Plus className="w-4 h-4" />
          <span>New Report</span>
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-3 rounded-[10px] bg-[#FDF2F2] dark:bg-[#2B0E0E] border border-[#F87171]/50 text-[#9B1C1C] dark:text-[#F87171] text-sm"
        >
          {actionError}
        </div>
      )}

      {/* Accessible tablist sized to fit 360px screens without horizontal clipping */}
      <div
        role="tablist"
        aria-label="My Activity sections"
        className="grid grid-cols-3 sm:flex sm:gap-2 border-b border-[#C4BBAF] dark:border-[#3E3931]"
      >
        {tabs.map((tab, idx) => {
          const selected = section === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              id={`activity-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => setSection(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`relative inline-flex items-center justify-center sm:justify-start gap-1 sm:gap-2 px-1.5 sm:px-3.5 py-2.5 min-h-[44px] text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                selected
                  ? 'text-[#0F6E6E] dark:text-[#199595] font-semibold after:content-[""] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-[#0F6E6E] dark:after:border-[#199595]'
                  : 'text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA]'
              }`}
            >
              {tab.icon}
              <span>
                <span className="hidden sm:inline">{tab.prefix}</span>
                {tab.shortLabel}
              </span>
              <span className="px-1.5 sm:px-2 py-0.5 text-[11px] sm:text-xs rounded-full bg-[#F5EFE4] dark:bg-[#28241F] text-[#4A443C] dark:text-[#CEC7BB]">
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Panel 1: My Reports */}
      {section === 'reports' && (
        <div role="tabpanel" aria-labelledby="activity-tab-reports" className="space-y-3">
          {isLoadingExtra && myReports.length === 0 ? (
            <div role="status" aria-label="Loading your reports" className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-[14px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] space-y-3 animate-pulse"
                >
                  <div className="flex justify-between">
                    <div className="h-5 w-16 rounded bg-[#E6DFD3] dark:bg-[#2E2A24]" />
                    <div className="h-5 w-20 rounded-full bg-[#E6DFD3] dark:bg-[#2E2A24]" />
                  </div>
                  <div className="h-5 w-3/4 rounded bg-[#E6DFD3] dark:bg-[#2E2A24]" />
                  <div className="h-4 w-full rounded bg-[#EFE9DF] dark:bg-[#28241F]" />
                  <div className="h-10 w-full rounded-[10px] bg-[#EFE9DF] dark:bg-[#28241F]" />
                </div>
              ))}
            </div>
          ) : myReports.length === 0 ? (
            <div className="p-8 text-center rounded-[14px] border border-dashed border-[#C4BBAF] dark:border-[#3E3931] bg-white/70 dark:bg-[#1E1C18]/70 space-y-2">
              <p className="font-medium text-sm">You haven&apos;t posted any lost or found reports yet.</p>
              <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">
                Post a found item or missing-item alert to help reunite campus belongings.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myReports.map((item) => {
                const incomingClaims = claims.filter((c) => c.itemId === item.id);
                const pendingIncoming = incomingClaims.filter((c) => c.status === 'pending').length;
                const canEdit = item.status === 'open';
                const canMarkReturned =
                  (item.type === 'lost' && item.status !== 'returned') ||
                  (item.type === 'found' && item.holdingLocation === 'finder_holding' && item.status === 'verified');
                const isUpdatingThis = busyItemId === item.id;

                return (
                  <article
                    key={item.id}
                    className="p-4 rounded-[14px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] flex flex-col justify-between gap-3 shadow-2xs"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={item.type === 'lost' ? 'stamp-lost' : 'stamp-found'}>
                          {item.type === 'lost' ? 'Lost' : 'Found'}
                        </span>
                        <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${STATUS_BADGE[item.status]}`}>
                          {ITEM_STATUS_LABEL[item.status]}
                        </span>
                      </div>

                      <h3 className="font-serif font-bold text-base text-[#1F1B16] dark:text-[#F5F1EA]">
                        {item.title}
                      </h3>

                      {item.description && (
                        <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] line-clamp-2">
                          {item.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#5C554C] dark:text-[#A8A095]">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {item.location}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {formatRelativeTime(item.createdAt)}
                        </span>
                        {pendingIncoming > 0 && (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#7A5000] dark:text-[#F9CF7C]">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            {pendingIncoming} pending claim{pendingIncoming > 1 ? 's' : ''}
                          </span>
                        )}
                      </div>

                      <ShareItemButtons item={item} compact />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E6DFD3] dark:border-[#2E2A24]">
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => onEditItem(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-[#FAF6EF] dark:bg-[#28241F] text-xs font-semibold cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                      ) : (
                        <span className="text-xs text-[#5C554C] dark:text-[#A8A095]">
                          Editing locked ({ITEM_STATUS_LABEL[item.status]})
                        </span>
                      )}

                      {canMarkReturned && (
                        <button
                          type="button"
                          disabled={isUpdatingThis}
                          onClick={() => void handleMarkReturned(item.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-[10px] bg-[#2F7D4F] hover:bg-[#256540] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isUpdatingThis ? 'Saving...' : 'Mark Returned'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setConfirmAction({ kind: 'delete', item })}
                        className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-[10px] border border-[#F87171]/40 text-[#9B1C1C] dark:text-[#F87171] hover:bg-[#FDF2F2] dark:hover:bg-[#2B0E0E] text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Panel 2: My Claims */}
      {section === 'claims' && (
        <div role="tabpanel" aria-labelledby="activity-tab-claims" className="space-y-3">
          {myOutgoingClaims.length === 0 ? (
            <div className="p-8 text-center rounded-[14px] border border-dashed border-[#C4BBAF] dark:border-[#3E3931] bg-white/70 dark:bg-[#1E1C18]/70 space-y-2">
              <p className="font-medium text-sm">You haven&apos;t submitted any ownership claims yet.</p>
              <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">
                Browse the Campus Feed to claim a found item that belongs to you.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myOutgoingClaims.map((claim) => {
                const item = itemsById.get(claim.itemId);
                const canChat = isClaimChatWritable(claim.status, item?.status);
                const hasUnread = unreadChatClaimIds.has(claim.id);
                const canResubmit = claim.status === 'rejected' && !claim.resubmitted && Boolean(item);

                return (
                  <article
                    key={claim.id}
                    className="p-4 rounded-[14px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] flex flex-col justify-between gap-3 shadow-2xs"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-serif font-bold text-base text-[#1F1B16] dark:text-[#F5F1EA]">
                          {claim.itemTitle}
                        </h3>
                        <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${CLAIM_BADGE[claim.status]}`}>
                          {CLAIM_STATUS_LABEL[claim.status]}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#5C554C] dark:text-[#A8A095]">
                        {item?.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            {item.location}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          Submitted {formatRelativeTime(claim.createdAt)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E6DFD3] dark:border-[#2E2A24]">
                      {canChat && (
                        <button
                          type="button"
                          onClick={() => onOpenClaimChat(claim, item)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-xs font-semibold cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Handover Chat</span>
                          {hasUnread && <span className="w-2 h-2 rounded-full bg-[#E8A317]" aria-label="Unread messages" />}
                        </button>
                      )}

                      {claim.status === 'approved' && (
                        <a
                          href={buildWhatsAppHandoverFollowUpUrl(claim.itemTitle, claim.itemId)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-[10px] bg-[#25D366]/15 hover:bg-[#25D366]/25 text-[#1B5633] dark:text-[#75CE9A] border border-[#2F7D4F]/30 text-xs font-semibold"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>WhatsApp Follow-Up</span>
                        </a>
                      )}

                      {canResubmit && item && (
                        <button
                          type="button"
                          onClick={() => onClaimItem(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-[10px] border border-[#0F6E6E]/40 text-[#0F6E6E] dark:text-[#199595] text-xs font-semibold cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Resubmit Answer</span>
                        </button>
                      )}

                      {claim.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ kind: 'withdraw', claim })}
                          className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-[10px] border border-[#F87171]/40 text-[#9B1C1C] dark:text-[#F87171] hover:bg-[#FDF2F2] dark:hover:bg-[#2B0E0E] text-xs font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Withdraw Claim</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Panel 3: Active Chats */}
      {section === 'chats' && (
        <div role="tabpanel" aria-labelledby="activity-tab-chats" className="space-y-3">
          {activeChats.length === 0 ? (
            <div className="p-8 text-center rounded-[14px] border border-dashed border-[#C4BBAF] dark:border-[#3E3931] bg-white/70 dark:bg-[#1E1C18]/70 space-y-2">
              <p className="font-medium text-sm">No active handover chats right now.</p>
              <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">
                Chats open automatically when a claim is pending or approved on one of your items.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {activeChats.map((claim) => {
                const item = itemsById.get(claim.itemId);
                const roleLabel = claim.claimantId === uid ? 'You are the claimant' : 'You reported this item';
                const hasUnread = unreadChatClaimIds.has(claim.id);
                return (
                  <div
                    key={claim.id}
                    className="p-4 rounded-[14px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-serif font-bold text-base truncate">{claim.itemTitle}</h3>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${CLAIM_BADGE[claim.status]}`}>
                          {CLAIM_STATUS_LABEL[claim.status]}
                        </span>
                      </div>
                      <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">{roleLabel}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenClaimChat(claim, item)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold cursor-pointer btn-campus"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>Open Chat</span>
                      {hasUnread && <span className="w-2.5 h-2.5 rounded-full bg-[#E8A317]" aria-label="Unread messages" />}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Native <dialog> confirmation for destructive Withdraw / Delete actions */}
      <dialog
        ref={confirmDialogRef}
        aria-labelledby={confirmTitleId}
        className="m-auto w-[min(92vw,420px)] rounded-[16px] border border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] p-5 shadow-2xl"
      >
        {confirmAction && (
          <div className="space-y-4">
            <h2 id={confirmTitleId} className="font-serif font-bold text-lg">
              {confirmAction.kind === 'withdraw' ? 'Withdraw this pending claim?' : 'Delete this item report?'}
            </h2>
            <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB]">
              {confirmAction.kind === 'withdraw'
                ? `Your pending claim on "${confirmAction.claim.itemTitle}" and its private verification answer will be removed. You can file a new claim later if needed.`
                : `This permanently removes "${confirmAction.item.title}" and any associated claim records from NileFound.`}
            </p>
            {confirmError && (
              <div
                role="alert"
                className="p-3 rounded-[10px] bg-[#FDF2F2] dark:bg-[#2B0E0E] border border-[#F87171]/50 text-[#9B1C1C] dark:text-[#F87171] text-xs"
              >
                {confirmError}
              </div>
            )}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                autoFocus
                disabled={isBusy}
                onClick={() => confirmDialogRef.current?.close()}
                className="px-4 py-2 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#28241F] text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleConfirmProceed()}
                className="px-4 py-2 min-h-[44px] rounded-[10px] bg-[#9B1C1C] hover:bg-[#7F1D1D] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {isBusy
                  ? 'Working...'
                  : confirmAction.kind === 'withdraw'
                    ? 'Withdraw Claim'
                    : 'Delete Report'}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
};
