/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Modular sections for ItemCard: LCP-aware media, handover banners,
 * desk-safe claim review with in-flight action locks, and primary CTA.
 */

import React, { useEffect, useState } from 'react';
import { Shield, Mail, Image as ImageIcon, ShieldCheck, MessageSquare, Building2 } from 'lucide-react';
import { CampusItem, ClaimRecord } from '../types/index.ts';
import { isValidDisplayImageUrl } from '../utils/imageCompressor.ts';
import {
  formatHoldingLocationHint,
  formatHoldingLocationLabel,
  formatItemStatusLabel,
} from '../utils/labels.ts';

export function getClaimButtonState(
  item: CampusItem,
  currentUserId: string | undefined,
  myPendingClaim?: ClaimRecord,
  myApprovedClaim?: ClaimRecord,
  myRejectedClaim?: ClaimRecord
): { disabled: boolean; label: string } {
  const isOwner = item.authorId === currentUserId;
  const awaitingDropoff =
    item.type === 'found' &&
    item.holdingLocation !== 'finder_holding' &&
    item.custodyStatus === 'awaiting_dropoff';
  const canRetryRejected = Boolean(
    myRejectedClaim && !myRejectedClaim.resubmitted && !awaitingDropoff && (item.status === 'open' || item.status === 'claim_requested')
  );
  const blockedRejected = Boolean(myRejectedClaim) && !canRetryRejected;

  const disabled = item.status === 'returned' || item.status === 'verified' || item.status === 'expired'
    || awaitingDropoff || Boolean(myPendingClaim) || Boolean(myApprovedClaim) || blockedRejected || isOwner;

  if (item.status === 'returned') return { disabled, label: 'Item Reunited' };
  if (item.status === 'verified') return { disabled, label: 'Verified, Awaiting Handover' };
  if (item.status === 'expired') return { disabled, label: 'Notice Expired' };
  if (awaitingDropoff) return { disabled, label: 'Awaiting Desk Drop-off' };
  if (myApprovedClaim) return { disabled, label: 'Claim Approved' };
  if (myPendingClaim) return { disabled, label: 'Claim Submitted' };
  if (canRetryRejected) return { disabled: false, label: 'Retry Claim (1 left)' };
  if (blockedRejected) return { disabled: true, label: 'Claim Rejected (Final)' };
  if (isOwner) return { disabled, label: 'Your Found Post' };
  return { disabled, label: 'This is Mine (Claim)' };
}

export const ItemCardMedia: React.FC<{
  item: CampusItem;
  isFound: boolean;
  isFoundIdCard: boolean;
  displayTitle: string;
  previewPhoto?: string;
  lowDataMode: boolean;
  isLcpCandidate?: boolean;
  isAboveFold?: boolean;
  onSelectDetail: (item: CampusItem) => void;
}> = ({
  item,
  isFound,
  isFoundIdCard,
  displayTitle,
  previewPhoto,
  lowDataMode,
  isLcpCandidate = false,
  isAboveFold = false,
  onSelectDetail,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(isLcpCandidate);

  useEffect(() => {
    setImgFailed(false);
    setImgLoaded(isLcpCandidate);
  }, [previewPhoto, isLcpCandidate]);

  const hasValidPreview = Boolean(
    previewPhoto &&
    !imgFailed &&
    isValidDisplayImageUrl(previewPhoto)
  );

  if (isFoundIdCard) {
    return (
      <div className="p-3.5 bg-[#FAF6EF] dark:bg-[#141311] border-b border-[#C4BBAF] dark:border-[#3E3931] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm text-[#4A443C] dark:text-[#CEC7BB] min-w-0">
          <Shield className="w-4 h-4 text-[var(--color-accent-ink)] shrink-0" aria-hidden="true" />
          <span className="font-medium truncate">Student ID Record</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="stamp-found">Found</span>
          <button
            type="button"
            onClick={() => onSelectDetail(item)}
            className="min-h-[44px] min-w-[44px] px-2.5 inline-flex items-center justify-center rounded-[8px] border border-[#0F6E6E]/35 bg-white dark:bg-[#1E1C18] text-xs font-semibold text-[var(--color-accent-ink)] hover:bg-[#E7F3F3] dark:hover:bg-[#0D2D2D] cursor-pointer"
          >
            Details
          </button>
        </div>
      </div>
    );
  }

  if (hasValidPreview && previewPhoto && !lowDataMode) {
    const eagerLoad = isLcpCandidate || isAboveFold;
    return (
      <div className="group h-44 sm:h-48 w-full overflow-hidden bg-[#FAF6EF] dark:bg-[#141311] border-b border-[#C4BBAF] dark:border-[#3E3931] relative">
        <button
          type="button"
          onClick={() => onSelectDetail(item)}
          className="w-full h-full block cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--color-accent-ink)] focus-visible:outline-offset-[-3px]"
          aria-label={`View full details and photo for ${displayTitle}`}
        >
          <img
            src={previewPhoto}
            alt={item.title}
            className={`w-full h-full object-cover transition-[transform,opacity] duration-300 ease-out group-hover:scale-[1.02] ${
              isLcpCandidate || imgLoaded ? 'opacity-100' : 'opacity-0'
            }`}
            loading={eagerLoad ? 'eager' : 'lazy'}
            fetchPriority={isLcpCandidate ? 'high' : undefined}
            decoding="async"
            width={640}
            height={360}
            onLoad={(e) => {
              if (e.currentTarget.naturalWidth === 0) setImgFailed(true);
              else setImgLoaded(true);
            }}
            onError={() => setImgFailed(true)}
          />
        </button>
        <div className="absolute top-2.5 left-2.5 pointer-events-none">
          <span className={isFound ? 'stamp-found' : 'stamp-lost'}>{isFound ? 'Found' : 'Lost'}</span>
        </div>
        <button
          type="button"
          onClick={() => onSelectDetail(item)}
          className="absolute bottom-2 right-2 bg-black/70 hover:bg-black/85 text-white text-xs font-medium px-3 min-h-[44px] min-w-[44px] rounded-[10px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
          <span>View photo</span>
        </button>
      </div>
    );
  }

  return (
    <div className="p-3 bg-[#FAF6EF]/60 dark:bg-[#141311] border-b border-[#C4BBAF] dark:border-[#3E3931] flex items-center justify-between gap-2">
      <span className={isFound ? 'stamp-found' : 'stamp-lost'}>{isFound ? 'Found' : 'Lost'}</span>
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-[#5C554C] dark:text-[#A8A095]">
          {formatItemStatusLabel(item.status)}
        </span>
        <button
          type="button"
          onClick={() => onSelectDetail(item)}
          className="min-h-[44px] min-w-[44px] px-2.5 inline-flex items-center justify-center rounded-[8px] text-xs font-semibold text-[var(--color-accent-ink)] underline cursor-pointer"
        >
          Details
        </button>
      </div>
    </div>
  );
};

export const ApprovedHandoverBanner: React.FC<{
  item: CampusItem;
  handoverInfo?: { authorName?: string; authorEmail?: string } | null;
  handoverError?: string;
  isLoadingHandover: boolean;
  hasUnreadChat?: boolean;
  onRequestHandoverContact?: (itemId: string) => void;
  onOpenChat?: () => void;
}> = ({ item, handoverInfo, handoverError, isLoadingHandover, hasUnreadChat, onRequestHandoverContact, onOpenChat }) => {
  const isDeskCustody = item.holdingLocation !== 'finder_holding';

  return (
    <div className="bg-[#EDF7F1] dark:bg-[#0E2417] border border-[#2F7D4F]/30 rounded-[10px] p-3 text-sm space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="font-semibold text-[#1B5633] dark:text-[#75CE9A]">Claim Approved</span>
        {!isDeskCustody && !handoverInfo && onRequestHandoverContact && (
          <button
            type="button"
            disabled={isLoadingHandover}
            onClick={() => onRequestHandoverContact(item.id)}
            className="text-sm font-semibold text-[var(--color-accent-ink)] underline cursor-pointer min-h-[44px] px-1 disabled:opacity-60"
          >
            {isLoadingHandover ? 'Loading…' : 'View handover contact'}
          </button>
        )}
      </div>

      {isDeskCustody ? (
        <div className="text-xs text-[#1F1B16] dark:text-[#F5F1EA] space-y-1">
          <div className="flex items-center gap-1.5 font-semibold">
            <Building2 className="w-4 h-4 text-[var(--color-accent-ink)] shrink-0" aria-hidden="true" />
            <span>Collect from {formatHoldingLocationLabel(item.holdingLocation)}</span>
          </div>
          <p className="text-[#4A443C] dark:text-[#CEC7BB] pl-5">
            {formatHoldingLocationHint(item.holdingLocation)} Bring your Nile University Student/Staff ID.
          </p>
        </div>
      ) : (
        <>
          {handoverError && (
            <p role="alert" className="text-xs text-[#9B1C1C] dark:text-[#F87171]">
              {handoverError}
            </p>
          )}
          {handoverInfo && (
            <div className="text-[#1F1B16] dark:text-[#F5F1EA] flex items-center gap-1.5 flex-wrap">
              <Mail className="w-4 h-4 text-[var(--color-accent-ink)] shrink-0" aria-hidden="true" />
              <span>{handoverInfo.authorName || 'Finder'}:</span>
              {handoverInfo.authorEmail ? (
                <a href={`mailto:${handoverInfo.authorEmail}`} className="font-mono underline text-[var(--color-accent-ink)] break-all">
                  {handoverInfo.authorEmail}
                </a>
              ) : (
                <span>Coordinate handover in the chat below.</span>
              )}
            </div>
          )}
        </>
      )}

      {onOpenChat && item.status !== 'returned' && item.status !== 'expired' && (
        <button
          type="button"
          onClick={onOpenChat}
          className="w-full min-h-[44px] bg-white dark:bg-[#1E1C18] hover:bg-[#FAF6EF] dark:hover:bg-[#28241F] text-[var(--color-accent-ink)] border border-[#0F6E6E]/40 rounded-[10px] font-semibold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer btn-campus"
        >
          <MessageSquare className="w-4 h-4" aria-hidden="true" />
          <span>Open Handover Chat</span>
          {hasUnreadChat && (
            <span className="bg-[#E8A317] text-[#1F1B16] text-xs font-bold px-2 py-0.5 rounded-full">
              New
            </span>
          )}
        </button>
      )}
    </div>
  );
};

export const FinderApprovedHandoverBanner: React.FC<{
  item: CampusItem;
  claim: ClaimRecord;
  isDemoMode?: boolean;
  hasUnreadChat?: boolean;
  onOpenChat?: () => void;
  onMarkReturned?: () => Promise<void> | void;
}> = ({ item, claim, isDemoMode, hasUnreadChat, onOpenChat, onMarkReturned }) => {
  const [isBusy, setIsBusy] = useState(false);

  return (
    <div className="bg-[#EDF7F1] dark:bg-[#0E2417] border border-[#2F7D4F]/30 rounded-[10px] p-3 text-sm space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="font-semibold text-[#1B5633] dark:text-[#75CE9A]">
          {claim.privateLoaded || isDemoMode ? `Approved for ${claim.claimantName}` : 'Claim Approved for Handover'}
        </span>
      </div>
      {onOpenChat && item.status !== 'returned' && item.status !== 'expired' && (
        <button
          type="button"
          onClick={onOpenChat}
          className="w-full min-h-[44px] bg-white dark:bg-[#1E1C18] hover:bg-[#FAF6EF] dark:hover:bg-[#28241F] text-[var(--color-accent-ink)] border border-[#0F6E6E]/40 rounded-[10px] font-semibold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer btn-campus"
        >
          <MessageSquare className="w-4 h-4" aria-hidden="true" />
          <span>Open Handover Chat</span>
          {hasUnreadChat && (
            <span className="bg-[#E8A317] text-[#1F1B16] text-xs font-bold px-2 py-0.5 rounded-full">
              New
            </span>
          )}
        </button>
      )}
      {onMarkReturned && item.status !== 'returned' ? (
        <button
          type="button"
          disabled={isBusy}
          onClick={async () => {
            if (isBusy) return;
            setIsBusy(true);
            try {
              await onMarkReturned();
            } finally {
              setIsBusy(false);
            }
          }}
          className="w-full min-h-[44px] bg-[#0F6E6E] hover:bg-[#0C5656] disabled:opacity-60 text-white rounded-[10px] font-semibold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer btn-campus"
        >
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          <span>{isBusy ? 'Confirming…' : 'Confirm Handover (Mark Returned)'}</span>
        </button>
      ) : (
        item.status !== 'returned' &&
        item.holdingLocation !== 'finder_holding' && (
          <p className="text-xs text-[#1B5633] dark:text-[#75CE9A]">
            Campus desk will confirm handover at pickup.
          </p>
        )
      )}
    </div>
  );
};

export const FinderClaimReviewCard: React.FC<{
  claim: ClaimRecord;
  itemId: string;
  isDeskHeld?: boolean;
  isDemoMode?: boolean;
  hasUnreadChat?: boolean;
  loadingClaimId: string | null;
  onLoadPrivate: (claimId: string) => void;
  onApproveClaim?: (claimId: string, itemId: string) => Promise<boolean> | void;
  onRejectClaim?: (claimId: string) => Promise<boolean> | void;
  onOpenChat?: (claim: ClaimRecord) => void;
  onActionError: (msg: string | null) => void;
}> = ({
  claim,
  itemId,
  isDeskHeld,
  isDemoMode,
  hasUnreadChat,
  loadingClaimId,
  onLoadPrivate,
  onApproveClaim,
  onRejectClaim,
  onOpenChat,
  onActionError,
}) => {
  const [busyAction, setBusyAction] = useState<'approve' | 'reject' | null>(null);
  const showDetails = claim.privateLoaded || isDemoMode;

  return (
    <div className="bg-[#FEF7E9] dark:bg-[#2B210A] border border-[#E8A317]/40 rounded-[10px] p-3 text-sm space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="font-semibold text-[#7A5000] dark:text-[#F9CF7C]">
          {showDetails ? `Claim from ${claim.claimantName}` : 'Pending ownership claim'}
        </p>
        <div className="flex items-center gap-2">
          {!showDetails && (
            <button
              type="button"
              disabled={loadingClaimId === claim.id}
              onClick={() => onLoadPrivate(claim.id)}
              className="text-xs font-semibold text-[var(--color-accent-ink)] underline cursor-pointer min-h-[44px] px-2 inline-flex items-center disabled:opacity-60"
            >
              {loadingClaimId === claim.id ? 'Loading…' : 'Review answer'}
            </button>
          )}
          {onOpenChat && (
            <button
              type="button"
              onClick={() => onOpenChat(claim)}
              className="text-xs font-semibold text-[var(--color-accent-ink)] bg-white dark:bg-[#1E1C18] border border-[#0F6E6E]/35 rounded-[8px] px-2.5 min-h-[44px] inline-flex items-center gap-1 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Chat</span>
              {hasUnreadChat && (
                <span className="bg-[#E8A317] text-[#1F1B16] text-xs font-bold px-1.5 py-0.5 rounded-full">
                  New
                </span>
              )}
            </button>
          )}
        </div>
      </div>
      {showDetails && (
        <p className="text-[#4A443C] dark:text-[#CEC7BB]">Answer: {claim.submittedAnswer || 'None provided'}</p>
      )}
      {onApproveClaim && onRejectClaim ? (
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={async () => {
              if (busyAction !== null) return;
              setBusyAction('approve');
              onActionError(null);
              try {
                const ok = await onApproveClaim(claim.id, itemId);
                if (ok === false) onActionError('Could not approve claim. Check your connection and try again.');
              } finally {
                setBusyAction(null);
              }
            }}
            className="flex-1 min-h-[44px] bg-[#0F6E6E] hover:bg-[#0C5656] disabled:opacity-60 text-white rounded-[10px] font-medium cursor-pointer"
          >
            {busyAction === 'approve' ? 'Approving…' : 'Approve'}
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={async () => {
              if (busyAction !== null) return;
              setBusyAction('reject');
              onActionError(null);
              try {
                const ok = await onRejectClaim(claim.id);
                if (ok === false) onActionError('Could not reject claim. Check your connection and try again.');
              } finally {
                setBusyAction(null);
              }
            }}
            className="flex-1 min-h-[44px] bg-white dark:bg-[#1E1C18] disabled:opacity-60 text-[#9B1C1C] dark:text-[#F87171] border border-[#F87171]/50 rounded-[10px] font-medium cursor-pointer"
          >
            {busyAction === 'reject' ? 'Rejecting…' : 'Reject'}
          </button>
        </div>
      ) : (
        isDeskHeld && (
          <p className="text-xs text-[#7A5000] dark:text-[#F9CF7C]">
            Campus desk reviews claims for dropped-off items.
          </p>
        )
      )}
    </div>
  );
};

export const ItemCardAction: React.FC<{
  item: CampusItem;
  isFound: boolean;
  isReturned: boolean;
  isAuthor: boolean;
  claimState: { disabled: boolean; label: string };
  onClaimItem: (item: CampusItem) => void;
  onUpdateItemStatus?: (itemId: string, status: CampusItem['status']) => Promise<boolean> | void;
  onFoundMatch?: (lostItem: CampusItem) => void;
  onOpenReportModal: () => void;
}> = ({
  item,
  isFound,
  isReturned,
  isAuthor,
  claimState,
  onClaimItem,
  onUpdateItemStatus,
  onFoundMatch,
  onOpenReportModal,
}) => {
  const [isUpdating, setIsUpdating] = useState(false);

  if (isFound) {
    return (
      <button
        type="button"
        onClick={() => onClaimItem(item)}
        disabled={claimState.disabled}
        className={`w-full py-2.5 px-4 rounded-[10px] text-sm font-medium transition-colors flex items-center justify-center gap-2 min-h-[44px] cursor-pointer btn-campus ${
          claimState.disabled
            ? 'bg-[#EDE7DC] dark:bg-[#2E2A24] text-[#5C554C] dark:text-[#A8A095] cursor-not-allowed'
            : 'bg-[#0F6E6E] hover:bg-[#0C5656] text-white active:scale-98 shadow-xs'
        }`}
      >
        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
        <span>{claimState.label}</span>
      </button>
    );
  }
  if (isAuthor && onUpdateItemStatus) {
    const label = isReturned ? 'Item Marked Found' : item.status === 'expired' ? 'Renew Lost Notice' : 'Mark as Found / Returned';
    return (
      <button
        type="button"
        disabled={isReturned || isUpdating}
        onClick={async () => {
          if (isUpdating) return;
          setIsUpdating(true);
          try {
            await onUpdateItemStatus(item.id, item.status === 'expired' ? 'open' : 'returned');
          } finally {
            setIsUpdating(false);
          }
        }}
        className="w-full text-center py-2 px-3 text-sm text-[var(--color-accent-ink)] bg-[#E7F3F3] dark:bg-[#0D2D2D] hover:bg-[#D5EBEB] dark:hover:bg-[#123B3B] rounded-[10px] border border-[#0F6E6E]/30 min-h-[44px] flex items-center justify-center font-semibold cursor-pointer disabled:opacity-60 transition-colors"
      >
        {isUpdating ? 'Updating…' : label}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => (onFoundMatch ? onFoundMatch(item) : onOpenReportModal())}
      disabled={isReturned || item.status === 'expired'}
      className="w-full text-center py-2 px-3 text-sm text-[#7A5000] dark:text-[#F9CF7C] bg-[#FEF7E9] dark:bg-[#2B210A] hover:bg-[#FCEEC9] dark:hover:bg-[#3A2B0D] rounded-[10px] border border-[#E8A317]/40 min-h-[44px] flex items-center justify-center font-semibold cursor-pointer disabled:opacity-60 transition-colors"
    >
      {isReturned ? 'Item Returned' : 'I Found This (Post Match)'}
    </button>
  );
};
