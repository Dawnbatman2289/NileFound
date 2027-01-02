/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Personal "My Activity" workspace:
 * - TTL-cached authored items (fewer Firestore reads on tab switch)
 * - Desk-custody / verified / returned found item delete lock (matches M1 HIGH #3)
 * - Item thumbnails, Active Chats last-message preview, Possible Match pill
 * - Printable Claim Pickup Ticket using pure-TS offline SVG QR (qrSvg.ts)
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
  Sparkles,
  Printer,
  Lock,
  X,
} from 'lucide-react';
import { CampusItem, CampusNotification, ClaimRecord, User } from '../types/index.ts';
import { formatRelativeTime } from '../utils/dateFormatter.ts';
import { isClaimChatWritable } from '../utils/chat.ts';
import { isValidDisplayImageUrl } from '../utils/imageCompressor.ts';
import {
  formatCategoryLabel,
  formatHoldingLocationHint,
  formatHoldingLocationLabel,
  formatItemStatusLabel,
} from '../utils/labels.ts';
import { findMatchingItems } from '../utils/matching.ts';
import { shouldCloseBackdropClick } from '../utils/modalFocus.ts';
import { renderQrSvgDataUri } from '../utils/qrSvg.ts';
import { buildItemShareUrl, buildWhatsAppHandoverFollowUpUrl } from '../utils/shareLinks.ts';
import { runWithViewTransition } from '../utils/viewTransitions.ts';
import { fetchItemsByIds, fetchUserAuthoredItems } from '../services/firestore/items.ts';
import { EmptyBoardMotionGraphic } from './CampusMotionGraphics.tsx';
import { CategoryIcon } from './CategoryIcon.tsx';
import { ShareItemButtons } from './ShareItemButtons.tsx';

type ActivitySection = 'reports' | 'claims' | 'chats';

interface MyActivityViewProps {
  currentUser: User | null;
  isDemoMode: boolean;
  items: CampusItem[];
  claims: ClaimRecord[];
  notifications?: CampusNotification[];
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

const AUTHORED_CACHE_TTL_MS = 60_000;
const authoredItemsCache = new Map<string, { fetchedAt: number; items: CampusItem[] }>();

const STATUS_BADGE: Record<CampusItem['status'], string> = {
  open: 'bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A] border-[#2F7D4F]/30',
  claim_requested: 'bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C] border-[#E8A317]/35',
  verified: 'bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[var(--color-accent-ink)] border-[#0F6E6E]/30',
  returned: 'bg-[#F5EFE4] dark:bg-[#28241F] text-[#4A443C] dark:text-[#CEC7BB] border-[#857C70]/40',
  expired: 'bg-[#FDF2F2] dark:bg-[#2B0E0E] text-[#9B1C1C] dark:text-[#F87171] border-[#F87171]/35',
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

const ItemThumb: React.FC<{ item?: CampusItem; title: string }> = ({ item, title }) => {
  const [failed, setFailed] = useState(false);
  const src =
    item && item.category !== 'student_id' ? item.thumbUrl || item.imageUrl : undefined;
  const valid = Boolean(src && !failed && isValidDisplayImageUrl(src));

  if (valid && src) {
    return (
      <img
        src={src}
        alt={title}
        width={48}
        height={48}
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-12 h-12 rounded-[8px] object-cover border border-[#C4BBAF] dark:border-[#3E3931] shrink-0 bg-[#FAF6EF] dark:bg-[#141311]"
      />
    );
  }
  return (
    <div className="w-12 h-12 rounded-[8px] border border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#141311] text-[var(--color-accent-ink)] flex items-center justify-center shrink-0">
      <CategoryIcon category={item?.category ?? 'other'} className="w-5 h-5" />
    </div>
  );
};

export const MyActivityView: React.FC<MyActivityViewProps> = ({
  currentUser,
  isDemoMode,
  items,
  claims,
  notifications = [],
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
  const [ticketTarget, setTicketTarget] = useState<{ claim: ClaimRecord; item?: CampusItem } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [extraItems, setExtraItems] = useState<CampusItem[]>([]);
  const [isLoadingExtra, setIsLoadingExtra] = useState(false);

  const confirmDialogRef = useRef<HTMLDialogElement>(null);
  const ticketDialogRef = useRef<HTMLDialogElement>(null);
  const confirmPointerBackdropRef = useRef(false);
  const ticketPointerBackdropRef = useRef(false);
  const confirmTitleId = useId();
  const confirmDescId = useId();
  const ticketTitleId = useId();
  const fetchedClaimItemIdsRef = useRef<Set<string>>(new Set());
  const tabRefs = useRef<Record<ActivitySection, HTMLButtonElement | null>>({
    reports: null,
    claims: null,
    chats: null,
  });

  const uid = currentUser?.id;

  // Fetch all reports authored by this user with short TTL caching to cut redundant reads on tab switch.
  useEffect(() => {
    fetchedClaimItemIdsRef.current.clear();
    if (!uid || isDemoMode) {
      setExtraItems([]);
      setIsLoadingExtra(false);
      return;
    }

    const cached = authoredItemsCache.get(uid);
    if (cached && Date.now() - cached.fetchedAt < AUTHORED_CACHE_TTL_MS) {
      setExtraItems(cached.items);
      setIsLoadingExtra(false);
      return;
    }

    let cancelled = false;
    setIsLoadingExtra(true);
    fetchUserAuthoredItems(uid)
      .then((authored) => {
        if (cancelled) return;
        authoredItemsCache.set(uid, { fetchedAt: Date.now(), items: authored });
        setExtraItems((prev) => {
          const map = new Map<string, CampusItem>();
          prev.forEach((it) => map.set(it.id, it));
          authored.forEach((it) => map.set(it.id, it));
          return Array.from(map.values());
        });
      })
      .catch(() => {
        // Feed items still render as fallback; service already logs error.
      })
      .finally(() => {
        if (!cancelled) setIsLoadingExtra(false);
      });

    return () => {
      cancelled = true;
    };
  }, [uid, isDemoMode]);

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
        // Non-blocking fallback.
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

  useEffect(() => {
    const dialog = ticketDialogRef.current;
    if (!dialog) return;
    if (ticketTarget && !dialog.open) {
      dialog.showModal();
    } else if (!ticketTarget && dialog.open) {
      dialog.close();
    }
  }, [ticketTarget]);

  useEffect(() => {
    const dialog = ticketDialogRef.current;
    if (!dialog) return;
    const onClose = () => {
      dialog.returnValue = '';
      setTicketTarget(null);
    };
    dialog.addEventListener('close', onClose);
    return () => dialog.removeEventListener('close', onClose);
  }, []);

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

  const lastChatNotifByClaimId = useMemo(() => {
    const map = new Map<string, CampusNotification>();
    for (const n of notifications) {
      if (n.type !== 'chat_message' || !n.claimId) continue;
      const existing = map.get(n.claimId);
      if (!existing || new Date(n.createdAt).getTime() > new Date(existing.createdAt).getTime()) {
        map.set(n.claimId, n);
      }
    }
    return map;
  }, [notifications]);

  const possibleMatchCountByReport = useMemo(() => {
    const map = new Map<string, number>();
    const openPool = mergedItems.filter((it) => it.status === 'open');
    if (openPool.length < 2) return map;
    for (const rep of myReports) {
      if (rep.status !== 'open') continue;
      const matches = findMatchingItems(rep, openPool, { limit: 3 });
      if (matches.length > 0) map.set(rep.id, matches.length);
    }
    return map;
  }, [mergedItems, myReports]);

  const activeChats = useMemo(() => {
    if (!uid) return [];
    return claims.filter((c) => {
      const isParticipant = c.claimantId === uid || c.finderId === uid;
      if (!isParticipant) return false;
      const item = itemsById.get(c.itemId);
      return isClaimChatWritable(c.status, item?.status);
    });
  }, [claims, uid, itemsById]);

  const ticketQrUri = useMemo(() => {
    if (!ticketTarget) return '';
    try {
      return renderQrSvgDataUri(buildItemShareUrl(ticketTarget.claim.itemId), { ecLevel: 'M', quietZone: 2 });
    } catch {
      return '';
    }
  }, [ticketTarget]);

  if (!currentUser) {
    return (
      <section className="max-w-lg mx-auto my-10 p-6 rounded-[16px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] text-center space-y-4">
        <h1 className="font-serif font-bold text-xl">Sign in to view your activity</h1>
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
      runWithViewTransition(() => setSection(next), { focusTarget: () => tabRefs.current[next] });
    }
  };

  const handleMarkReturned = async (itemId: string) => {
    setActionError(null);
    setBusyItemId(itemId);
    try {
      const ok = await onUpdateItemStatus(itemId, 'returned');
      if (ok) {
        if (uid) authoredItemsCache.delete(uid);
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
          if (uid) authoredItemsCache.delete(uid);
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
    <section className="space-y-4 sm:space-y-5">
      <div className="space-y-1 no-print">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-serif font-bold text-xl sm:text-2xl text-[#1F1B16] dark:text-[#F5F1EA]">My Activity</h1>
          <button
            type="button"
            onClick={onOpenReportModal}
            className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 min-h-[44px] shrink-0 rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-xs sm:text-sm font-semibold cursor-pointer btn-campus"
          >
            <Plus className="w-4 h-4" />
            <span>New Report</span>
          </button>
        </div>
        <p className="text-sm text-[#5C554C] dark:text-[#A8A095]">
          Manage your posted notices, pending ownership claims, pickup tickets, and handover chats.
        </p>
      </div>

      {actionError && (
        <div
          role="alert"
          className="no-print p-3 rounded-[10px] bg-[#FDF2F2] dark:bg-[#2B0E0E] border border-[#F87171]/50 text-[#9B1C1C] dark:text-[#F87171] text-sm"
        >
          {actionError}
        </div>
      )}

      <div
        role="tablist"
        aria-label="My Activity sections"
        className="no-print grid grid-cols-3 sm:flex sm:gap-2 border-b border-[#C4BBAF] dark:border-[#3E3931]"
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
              aria-controls={selected ? `activity-panel-${tab.id}` : undefined}
              tabIndex={selected ? 0 : -1}
              onClick={() => runWithViewTransition(() => setSection(tab.id))}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`relative inline-flex items-center justify-center sm:justify-start gap-1 sm:gap-2 px-1.5 sm:px-3.5 py-2.5 min-h-[44px] text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                selected
                  ? 'text-[var(--color-accent-ink)] font-semibold after:content-[""] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-[#0F6E6E] dark:after:border-[#3BB5B5]'
                  : 'text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA]'
              }`}
            >
              {tab.icon}
              <span>
                <span className="hidden sm:inline">{tab.prefix}</span>
                {tab.shortLabel}
              </span>
              <span className="px-1.5 sm:px-2 py-0.5 text-xs rounded-full bg-[#F5EFE4] dark:bg-[#28241F] text-[#4A443C] dark:text-[#CEC7BB]">
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Panel 1: My Reports */}
      {section === 'reports' && (
        <div
          id="activity-panel-reports"
          role="tabpanel"
          aria-labelledby="activity-tab-reports"
          className="space-y-3 no-print"
        >
          {isLoadingExtra && myReports.length === 0 ? (
            <div role="status" aria-label="Loading your reports" className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-[14px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] space-y-3 skeleton-warm"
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
            <div className="p-8 text-center rounded-[14px] border border-dashed border-[#C4BBAF] dark:border-[#3E3931] bg-white/70 dark:bg-[#1E1C18]/70 space-y-3">
              <EmptyBoardMotionGraphic />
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
                const matchCount = possibleMatchCountByReport.get(item.id) ?? 0;
                const canEdit = item.status === 'open';
                const canMarkReturned =
                  (item.type === 'lost' && item.status !== 'returned') ||
                  (item.type === 'found' && item.holdingLocation === 'finder_holding' && item.status === 'verified');
                // Match M1 HIGH #3 rule: block owner deletion on desk-custody or verified/returned found items.
                const isDeleteLocked =
                  item.type === 'found' &&
                  (item.holdingLocation !== 'finder_holding' || item.status === 'verified' || item.status === 'returned');
                const isUpdatingThis = busyItemId === item.id;

                return (
                  <article
                    key={item.id}
                    className="p-4 rounded-[14px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] flex flex-col justify-between gap-3 shadow-[var(--shadow-card)]"
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className={item.type === 'lost' ? 'stamp-lost' : 'stamp-found'}>
                            {item.type === 'lost' ? 'Lost' : 'Found'}
                          </span>
                          <span className="text-xs text-[#5C554C] dark:text-[#A8A095]">
                            {formatCategoryLabel(item.category)}
                          </span>
                        </div>
                        <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${STATUS_BADGE[item.status]}`}>
                          {formatItemStatusLabel(item.status)}
                        </span>
                      </div>

                      <div className="flex items-start gap-3">
                        <ItemThumb item={item} title={item.title} />
                        <div className="min-w-0 flex-1 space-y-1">
                          <h2 className="font-serif font-bold text-base text-[#1F1B16] dark:text-[#F5F1EA] leading-snug">
                            {item.type === 'found' && item.category === 'student_id' ? 'A student ID card was found' : item.title}
                          </h2>
                          {item.description && (
                            <p className="text-xs text-[#4A443C] dark:text-[#CEC7BB] line-clamp-2">
                              {item.description}
                            </p>
                          )}
                        </div>
                      </div>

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
                        {matchCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF7E9] dark:bg-[#2B210A] border border-[#E8A317]/35 font-semibold text-[#7A5000] dark:text-[#F9CF7C]">
                            <Sparkles className="w-3 h-3" />
                            {matchCount} Possible Match{matchCount > 1 ? 'es' : ''}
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
                          Editing locked ({formatItemStatusLabel(item.status)})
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

                      {isDeleteLocked ? (
                        <span className="ml-auto inline-flex items-center gap-1 text-xs text-[#5C554C] dark:text-[#A8A095]">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Managed by campus desk</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ kind: 'delete', item })}
                          className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-[10px] border border-[#F87171]/40 text-[#9B1C1C] dark:text-[#F87171] hover:bg-[#FDF2F2] dark:hover:bg-[#2B0E0E] text-xs font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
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

      {/* Panel 2: My Claims */}
      {section === 'claims' && (
        <div
          id="activity-panel-claims"
          role="tabpanel"
          aria-labelledby="activity-tab-claims"
          className="space-y-3 no-print"
        >
          {myOutgoingClaims.length === 0 ? (
            <div className="p-8 text-center rounded-[14px] border border-dashed border-[#C4BBAF] dark:border-[#3E3931] bg-white/70 dark:bg-[#1E1C18]/70 space-y-3">
              <EmptyBoardMotionGraphic />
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
                    className="p-4 rounded-[14px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] flex flex-col justify-between gap-3 shadow-[var(--shadow-card)]"
                  >
                    <div className="flex items-start gap-3">
                      <ItemThumb item={item} title={claim.itemTitle} />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h2 className="font-serif font-bold text-base text-[#1F1B16] dark:text-[#F5F1EA] leading-snug">
                            {claim.itemTitle}
                          </h2>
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
                        {(item?.holdingLocation || claim.holdingLocation) && (
                          <p className="text-xs text-[#4A443C] dark:text-[#CEC7BB]">
                            Desk: {formatHoldingLocationLabel(item?.holdingLocation ?? claim.holdingLocation)}
                          </p>
                        )}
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
                        <>
                          <button
                            type="button"
                            onClick={() => setTicketTarget({ claim, item })}
                            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-[10px] border border-[#0F6E6E]/40 bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[var(--color-accent-ink)] text-xs font-semibold cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Pickup Ticket</span>
                          </button>
                          <a
                            href={buildWhatsAppHandoverFollowUpUrl(claim.itemTitle, claim.itemId)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-[10px] bg-[#25D366]/15 hover:bg-[#25D366]/25 text-[#1B5633] dark:text-[#75CE9A] border border-[#2F7D4F]/30 text-xs font-semibold"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        </>
                      )}

                      {canResubmit && item && (
                        <button
                          type="button"
                          onClick={() => onClaimItem(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-[10px] border border-[#0F6E6E]/40 text-[var(--color-accent-ink)] text-xs font-semibold cursor-pointer"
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
        <div
          id="activity-panel-chats"
          role="tabpanel"
          aria-labelledby="activity-tab-chats"
          className="space-y-3 no-print"
        >
          {activeChats.length === 0 ? (
            <div className="p-8 text-center rounded-[14px] border border-dashed border-[#C4BBAF] dark:border-[#3E3931] bg-white/70 dark:bg-[#1E1C18]/70 space-y-3">
              <EmptyBoardMotionGraphic />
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
                const latestChatNotif = lastChatNotifByClaimId.get(claim.id);
                return (
                  <div
                    key={claim.id}
                    className="p-4 rounded-[14px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] flex flex-wrap items-center justify-between gap-3 shadow-[var(--shadow-card)]"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <ItemThumb item={item} title={claim.itemTitle} />
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-serif font-bold text-base truncate">{claim.itemTitle}</h2>
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${CLAIM_BADGE[claim.status]}`}>
                            {CLAIM_STATUS_LABEL[claim.status]}
                          </span>
                        </div>
                        <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">{roleLabel}</p>
                        <p className="text-xs text-[#4A443C] dark:text-[#CEC7BB] truncate">
                          {latestChatNotif
                            ? `${latestChatNotif.message} · ${formatRelativeTime(latestChatNotif.createdAt)}`
                            : `Claim opened ${formatRelativeTime(claim.createdAt)}`}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenClaimChat(claim, item)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[44px] rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold cursor-pointer btn-campus shrink-0"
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

      {/* Printable Claim Pickup Ticket Dialog (pure-TS offline SVG QR) */}
      <dialog
        ref={ticketDialogRef}
        aria-labelledby={ticketTitleId}
        onPointerDown={(e) => {
          ticketPointerBackdropRef.current = e.target === ticketDialogRef.current;
        }}
        onClick={(e) => {
          const shouldClose = shouldCloseBackdropClick(e, ticketPointerBackdropRef.current);
          ticketPointerBackdropRef.current = false;
          if (shouldClose) ticketDialogRef.current?.close();
        }}
        className="m-auto w-[min(92vw,420px)] rounded-[16px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] p-0 shadow-2xl"
      >
        {ticketTarget && (
          <div onClick={(e) => e.stopPropagation()} className="print-sheet p-5 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-[#C4BBAF] dark:border-[#3E3931] pb-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-accent-ink)]">
                  NileFound · Claim Pickup Ticket
                </p>
                <h2 id={ticketTitleId} className="font-serif font-bold text-lg mt-0.5">
                  {ticketTarget.claim.itemTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => ticketDialogRef.current?.close()}
                aria-label="Close pickup ticket"
                className="no-print p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[10px] text-[#5C554C] dark:text-[#A8A095] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-center bg-white p-3 rounded-[10px] border border-[#C4BBAF]">
              {ticketQrUri ? (
                <img
                  src={ticketQrUri}
                  alt={`QR code for item ${ticketTarget.claim.itemId}`}
                  width={168}
                  height={168}
                  className="w-42 h-42"
                />
              ) : (
                <p className="text-xs text-[#5C554C]">QR unavailable offline</p>
              )}
            </div>

            <div className="space-y-1.5 text-sm">
              {ticketTarget.item?.refCode && (
                <p>
                  Tag / Reference: <strong className="font-mono">{ticketTarget.item.refCode}</strong>
                </p>
              )}
              <p>
                Pickup Desk:{' '}
                <strong>{formatHoldingLocationLabel(ticketTarget.item?.holdingLocation ?? ticketTarget.claim.holdingLocation)}</strong>
              </p>
              <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">
                {formatHoldingLocationHint(ticketTarget.item?.holdingLocation ?? ticketTarget.claim.holdingLocation)}
              </p>
              <p className="text-xs text-[#4A443C] dark:text-[#CEC7BB] pt-1 border-t border-[#E6DFD3] dark:border-[#2E2A24]">
                Claimant: <strong>{currentUser.name}</strong> · Bring your Nile University Student or Staff ID for desk verification.
              </p>
            </div>

            <div className="no-print flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => ticketDialogRef.current?.close()}
                className="px-4 py-2 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#28241F] text-sm font-medium cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold cursor-pointer btn-campus"
              >
                <Printer className="w-4 h-4" />
                <span>Print Ticket</span>
              </button>
            </div>
          </div>
        )}
      </dialog>

      {/* Native <dialog role="alertdialog"> confirmation for destructive Withdraw / Delete actions */}
      <dialog
        ref={confirmDialogRef}
        role="alertdialog"
        aria-labelledby={confirmTitleId}
        aria-describedby={confirmDescId}
        onPointerDown={(e) => {
          confirmPointerBackdropRef.current = e.target === confirmDialogRef.current;
        }}
        onClick={(e) => {
          const shouldClose = shouldCloseBackdropClick(e, confirmPointerBackdropRef.current);
          confirmPointerBackdropRef.current = false;
          if (shouldClose && !isBusy) confirmDialogRef.current?.close();
        }}
        className="m-auto w-[min(92vw,420px)] rounded-[16px] border border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] p-5 shadow-2xl no-print"
      >
        {confirmAction && (
          <div onClick={(e) => e.stopPropagation()} className="space-y-4">
            <h2 id={confirmTitleId} className="font-serif font-bold text-lg">
              {confirmAction.kind === 'withdraw' ? 'Withdraw this pending claim?' : 'Delete this item report?'}
            </h2>
            <p id={confirmDescId} className="text-sm text-[#4A443C] dark:text-[#CEC7BB]">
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
