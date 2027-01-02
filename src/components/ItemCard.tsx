/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Campus Notice Card with category icon, recency badge, refCode pill,
 * possible match indicator, 1-tap share row, and LCP-aware media loading.
 */

import React, { memo, useState } from 'react';
import { MapPin, Calendar, Lock, MessageSquare, Sparkles } from 'lucide-react';
import { CampusItem, ClaimRecord, User } from '../types/index.ts';
import { canFinderManageItemClaims } from '../utils/admin.ts';
import { formatDateDDMMYYYY, formatRelativeTime } from '../utils/dateFormatter.ts';
import { formatCategoryLabel, formatHoldingLocationLabel } from '../utils/labels.ts';
import { reportError } from './ErrorBoundary.tsx';
import { CategoryIcon } from './CategoryIcon.tsx';
import { ShareItemButtons } from './ShareItemButtons.tsx';
import {
  getClaimButtonState,
  ItemCardMedia,
  ApprovedHandoverBanner,
  FinderApprovedHandoverBanner,
  FinderClaimReviewCard,
  ItemCardAction,
} from './ItemCardSections.tsx';

interface ItemCardProps {
  item: CampusItem;
  lowDataMode: boolean;
  isLcpCandidate?: boolean;
  isAboveFold?: boolean;
  possibleMatchCount?: number;
  currentUser?: User | null;
  isDemoMode?: boolean;
  myApprovedClaim?: ClaimRecord;
  myPendingClaim?: ClaimRecord;
  myRejectedClaim?: ClaimRecord;
  approvedFinderClaim?: ClaimRecord;
  pendingFinderClaims: ClaimRecord[];
  unreadChatClaimIds?: Set<string>;
  handoverInfo?: { authorName?: string; authorEmail?: string } | null;
  handoverError?: string;
  isLoadingHandover: boolean;
  onSelectDetail: (item: CampusItem) => void;
  onClaimItem: (item: CampusItem) => void;
  onOpenReportModal: () => void;
  onFoundMatch?: (lostItem: CampusItem) => void;
  onRequestHandoverContact?: (itemId: string) => void;
  onFetchClaimPrivateDetails?: (itemId: string, claimId: string) => Promise<void>;
  onApproveClaim?: (claimId: string, itemId: string) => Promise<boolean> | void;
  onRejectClaim?: (claimId: string) => Promise<boolean> | void;
  onUpdateItemStatus?: (itemId: string, status: CampusItem['status']) => Promise<boolean> | void;
  onOpenClaimChat?: (claim: ClaimRecord, item: CampusItem) => void;
}

export const ItemCard: React.FC<ItemCardProps> = memo(({
  item,
  lowDataMode,
  isLcpCandidate = false,
  isAboveFold = false,
  possibleMatchCount = 0,
  currentUser,
  isDemoMode,
  myApprovedClaim,
  myPendingClaim,
  myRejectedClaim,
  approvedFinderClaim,
  pendingFinderClaims,
  unreadChatClaimIds,
  handoverInfo,
  handoverError,
  isLoadingHandover,
  onSelectDetail,
  onClaimItem,
  onOpenReportModal,
  onFoundMatch,
  onRequestHandoverContact,
  onFetchClaimPrivateDetails,
  onApproveClaim,
  onRejectClaim,
  onUpdateItemStatus,
  onOpenClaimChat,
}) => {
  const [loadingClaimId, setLoadingClaimId] = useState<string | null>(null);
  const [cardActionError, setCardActionError] = useState<string | null>(null);

  const isFound = item.type === 'found';
  const isReturned = item.status === 'returned';
  const isFoundIdCard = isFound && item.category === 'student_id';
  const displayTitle = isFoundIdCard ? 'A student ID card was found' : item.title;
  const previewPhoto = isFoundIdCard ? undefined : (item.thumbUrl || item.imageUrl);
  const claimState = getClaimButtonState(item, currentUser?.id, myPendingClaim, myApprovedClaim, myRejectedClaim);
  const canManageFinderClaims = canFinderManageItemClaims(item.holdingLocation, currentUser);

  const createdMs = new Date(item.createdAt).getTime();
  const isToday = !Number.isNaN(createdMs) && Date.now() - createdMs < 24 * 60 * 60 * 1000;
  const relativeRecency = formatRelativeTime(item.createdAt);

  const handleLoadClaimPrivate = async (claimId: string) => {
    if (!onFetchClaimPrivateDetails) return;
    setLoadingClaimId(claimId);
    setCardActionError(null);
    try {
      await onFetchClaimPrivateDetails(item.id, claimId);
    } catch (err) {
      reportError('Load claim private details failed', err);
      setCardActionError('Could not load claim verification answer.');
    } finally {
      setLoadingClaimId(null);
    }
  };

  return (
    <article
      id={`item-${item.id}`}
      className={`notice-card ${isFound ? 'notice-card-found' : 'notice-card-lost'} ${isLcpCandidate || isAboveFold ? 'notice-card-lcp' : ''} flex flex-col justify-between overflow-hidden hover:-translate-y-0.5 ${isReturned ? 'opacity-75' : ''}`}
    >
      <div>
        <ItemCardMedia
          item={item}
          isFound={isFound}
          isFoundIdCard={isFoundIdCard}
          displayTitle={displayTitle}
          previewPhoto={previewPhoto}
          lowDataMode={lowDataMode}
          isLcpCandidate={isLcpCandidate}
          isAboveFold={isAboveFold}
          onSelectDetail={onSelectDetail}
        />

        <div className="p-3.5 sm:p-4 space-y-2.5">
          {/* Unboxed scannable metadata row (category, recency, refCode) */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C554C] dark:text-[#A8A095]">
            <span className="inline-flex items-center gap-1 text-[#4A443C] dark:text-[#CEC7BB] font-medium">
              <CategoryIcon category={item.category} className="w-3.5 h-3.5 text-[var(--color-accent-ink)] shrink-0" />
              <span>{formatCategoryLabel(item.category)}</span>
            </span>

            {(isToday && item.status === 'open') || relativeRecency ? (
              <>
                <span aria-hidden="true">·</span>
                {isToday && item.status === 'open' ? (
                  <span
                    className={`font-semibold ${
                      isFound
                        ? 'text-[#1B5633] dark:text-[#75CE9A]'
                        : 'text-[#7A5000] dark:text-[#F9CF7C]'
                    }`}
                  >
                    {isFound ? 'Found today' : 'Posted today'}
                  </span>
                ) : (
                  <span>{relativeRecency}</span>
                )}
              </>
            ) : null}

            {item.refCode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[#4A443C] dark:text-[#CEC7BB]">
                  {item.refCode}
                </span>
              </>
            )}
          </div>

          <div>
            <h2 className="font-serif font-bold text-base text-[#1F1B16] dark:text-[#F5F1EA] leading-snug">
              <button
                type="button"
                onClick={() => onSelectDetail(item)}
                className="flex items-center w-full text-left min-h-[44px] py-1 -my-1.5 hover:text-[var(--color-accent-ink)] transition-colors cursor-pointer"
              >
                {displayTitle}
              </button>
            </h2>
            <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] line-clamp-2 mt-1 leading-relaxed">
              {isFoundIdCard ? `Found in the vicinity of ${item.location}. Handed to campus security for safekeeping.` : item.description}
            </p>
            {(item.brand || item.color) && !isFoundIdCard && (
              <p className="text-xs text-[#5C554C] dark:text-[#A8A095] mt-1">
                {[item.brand, item.color].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>

          <div className="space-y-1 text-sm text-[#5C554C] dark:text-[#A8A095] pt-2 border-t border-[#C4BBAF]/70 dark:border-[#3E3931]">
            <div className="flex items-center gap-1.5 text-[#4A443C] dark:text-[#CEC7BB]">
              <MapPin className="w-4 h-4 text-[var(--color-accent-ink)] shrink-0" aria-hidden="true" />
              <span className="font-medium truncate">{item.location}{item.locationDetails ? ` - ${item.locationDetails}` : ''}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isFound ? 'Found' : 'Reported'}: {formatDateDDMMYYYY(item.dateLostOrFound)}</span>
            </div>
          </div>

          {isFound && (
            <div className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF]/80 dark:border-[#3E3931] rounded-[10px] px-3 py-2 text-xs flex items-center justify-between gap-2 text-[#4A443C] dark:text-[#CEC7BB]">
              <span className="text-[#5C554C] dark:text-[#A8A095] shrink-0">Held at</span>
              <span className="font-semibold text-[#1F1B16] dark:text-[#F5F1EA] text-right">
                {formatHoldingLocationLabel(isFoundIdCard ? 'security_main_gate' : item.holdingLocation)}
                {item.holdingLocation !== 'finder_holding' && item.custodyStatus === 'awaiting_dropoff' && (
                  <span className="block text-xs font-semibold text-[#7A5000] dark:text-[#F9CF7C]">Awaiting Desk Drop-off</span>
                )}
              </span>
            </div>
          )}

          {possibleMatchCount > 0 && item.status === 'open' && (
            <button
              type="button"
              onClick={() => onSelectDetail(item)}
              className="w-full text-left text-xs text-[#7A5000] dark:text-[#F9CF7C] bg-[#FEF7E9] dark:bg-[#2B210A] border border-[#E8A317]/35 px-3 py-2 min-h-[44px] rounded-[10px] flex items-center gap-1.5 font-semibold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{possibleMatchCount} possible {isFound ? 'lost' : 'found'} match{possibleMatchCount > 1 ? 'es' : ''} on the board</span>
            </button>
          )}

          {isFound && item.verificationQuestion && (
            <p className="text-xs text-[var(--color-accent-ink)] flex items-center gap-1.5 font-medium pt-0.5">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Ownership verification required to claim</span>
            </p>
          )}
        </div>
      </div>

      <div className="p-3.5 bg-[#FAF6EF]/50 dark:bg-[#141311]/50 border-t border-[#C4BBAF] dark:border-[#3E3931] space-y-2.5">
        {myApprovedClaim && (
          <ApprovedHandoverBanner
            item={item}
            handoverInfo={handoverInfo}
            handoverError={handoverError}
            isLoadingHandover={isLoadingHandover}
            hasUnreadChat={unreadChatClaimIds?.has(myApprovedClaim.id)}
            onRequestHandoverContact={onRequestHandoverContact}
            onOpenChat={onOpenClaimChat ? () => onOpenClaimChat(myApprovedClaim, item) : undefined}
          />
        )}

        {approvedFinderClaim && (
          <FinderApprovedHandoverBanner
            item={item}
            claim={approvedFinderClaim}
            isDemoMode={isDemoMode}
            hasUnreadChat={unreadChatClaimIds?.has(approvedFinderClaim.id)}
            onOpenChat={onOpenClaimChat ? () => onOpenClaimChat(approvedFinderClaim, item) : undefined}
            onMarkReturned={
              onUpdateItemStatus && canManageFinderClaims
                ? async () => {
                    setCardActionError(null);
                    const ok = await onUpdateItemStatus(item.id, 'returned');
                    if (ok === false) setCardActionError('Could not confirm handover. Try again.');
                  }
                : undefined
            }
          />
        )}

        {myPendingClaim && onOpenClaimChat && item.status !== 'returned' && item.status !== 'expired' && (
          <button
            type="button"
            onClick={() => onOpenClaimChat(myPendingClaim, item)}
            className="w-full min-h-[44px] bg-white dark:bg-[#1E1C18] hover:bg-[#FAF6EF] dark:hover:bg-[#28241F] text-[var(--color-accent-ink)] border border-[#0F6E6E]/40 rounded-[10px] font-semibold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer btn-campus"
          >
            <MessageSquare className="w-4 h-4" aria-hidden="true" />
            <span>Message Finder / Desk</span>
            {unreadChatClaimIds?.has(myPendingClaim.id) && (
              <span className="bg-[#E8A317] text-[#1F1B16] text-xs font-bold px-2 py-0.5 rounded-full">
                New
              </span>
            )}
          </button>
        )}

        {pendingFinderClaims.map((fc) => (
          <FinderClaimReviewCard
            key={fc.id}
            claim={fc}
            itemId={item.id}
            isDeskHeld={item.holdingLocation !== 'finder_holding'}
            isDemoMode={isDemoMode}
            hasUnreadChat={unreadChatClaimIds?.has(fc.id)}
            loadingClaimId={loadingClaimId}
            onLoadPrivate={handleLoadClaimPrivate}
            onApproveClaim={canManageFinderClaims ? onApproveClaim : undefined}
            onRejectClaim={canManageFinderClaims ? onRejectClaim : undefined}
            onOpenChat={onOpenClaimChat ? (claimRecord) => onOpenClaimChat(claimRecord, item) : undefined}
            onActionError={setCardActionError}
          />
        ))}

        {cardActionError && item.authorId === currentUser?.id && (
          <p role="alert" className="text-xs text-[#9B1C1C] dark:text-[#F87171]">{cardActionError}</p>
        )}

        <ItemCardAction
          item={item}
          isFound={isFound}
          isReturned={isReturned}
          isAuthor={Boolean(currentUser && item.authorId === currentUser.id)}
          claimState={claimState}
          onClaimItem={onClaimItem}
          onUpdateItemStatus={onUpdateItemStatus}
          onFoundMatch={onFoundMatch}
          onOpenReportModal={onOpenReportModal}
        />

        <div className="pt-1 border-t border-[#C4BBAF]/50 dark:border-[#3E3931]/70 flex items-center justify-between gap-2">
          <ShareItemButtons item={item} compact />
        </div>
      </div>
    </article>
  );
});

ItemCard.displayName = 'ItemCard';
