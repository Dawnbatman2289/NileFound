import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle, Eye, MessageSquare, Printer, XCircle } from 'lucide-react';
import { CampusItem, ClaimRecord } from '../../types/index.ts';
import { formatDateDDMMYYYY } from '../../utils/dateFormatter.ts';
import { formatHoldingLocationHint, formatHoldingLocationLabel } from '../../utils/labels.ts';
import { canStaffModerateItem } from '../../utils/admin.ts';
import { isValidDisplayImageUrl } from '../../utils/imageCompressor.ts';
import { buildItemShareUrl } from '../../utils/shareLinks.ts';
import type { ClaimComparisonResult } from '../../hooks/useAdminPanel.ts';
import { reportError } from '../ErrorBoundary.tsx';
import { ADMIN_ACCENT_TEXT, ADMIN_BTN_PRIMARY, ADMIN_BTN_SECONDARY, ADMIN_CARD, computeAnswerOverlap } from './adminStyles.ts';

type ClaimsSubTab = 'pending' | 'approved' | 'rejected';

interface ClaimsTabProps {
  pendingClaims: ClaimRecord[];
  allClaims?: ClaimRecord[];
  items: CampusItem[];
  isAdmin: boolean;
  isDemoMode: boolean;
  lowDataMode?: boolean;
  claimsError: string | null;
  onRetryClaims?: () => void;
  hasMoreClaims: boolean;
  isLoadingMoreClaims: boolean;
  onLoadMoreClaims?: () => Promise<void> | void;
  onFetchClaimPrivateDetails?: (itemId: string, claimId: string) => Promise<void>;
  onCompareClaim?: (itemId: string, claimId: string) => Promise<ClaimComparisonResult>;
  onApproveClaim: (claimId: string, itemId: string) => Promise<boolean> | void;
  onRejectClaim: (claimId: string) => Promise<boolean> | void;
  onOpenClaimChat?: (claim: ClaimRecord, item?: CampusItem) => void;
  onPrintPickupSlip?: (item: CampusItem, claim: ClaimRecord) => void;
  unreadChatClaimIds?: Set<string>;
  onSuccessNotice: (msg: string) => void;
  onErrorNotice: (msg: string) => void;
  onRefreshAudit: () => void;
}

function buildNeutralPickupWhatsAppUrl(claim: ClaimRecord, item?: CampusItem): string {
  const refLabel = item?.refCode ? ` (${item.refCode})` : '';
  const deskLabel = formatHoldingLocationLabel(item?.holdingLocation ?? claim.holdingLocation);
  const deskHint = formatHoldingLocationHint(item?.holdingLocation ?? claim.holdingLocation);
  const link = buildItemShareUrl(claim.itemId, 'https://nilefound.ai.studio');
  const text = [
    `NileFound Desk Update${refLabel}`,
    `Your claim for "${claim.itemTitle}" has been approved for pickup at ${deskLabel}.`,
    deskHint,
    'Please bring your valid Nile University Student or Staff ID card for verification.',
    `Status link: ${link}`,
  ].join('\n');
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export const ClaimsTab: React.FC<ClaimsTabProps> = ({
  pendingClaims,
  allClaims,
  items,
  isAdmin,
  isDemoMode,
  lowDataMode = false,
  claimsError,
  onRetryClaims,
  hasMoreClaims,
  isLoadingMoreClaims,
  onLoadMoreClaims,
  onFetchClaimPrivateDetails,
  onCompareClaim,
  onApproveClaim,
  onRejectClaim,
  onOpenClaimChat,
  onPrintPickupSlip,
  unreadChatClaimIds,
  onSuccessNotice,
  onErrorNotice,
  onRefreshAudit,
}) => {
  const [subTab, setSubTab] = useState<ClaimsSubTab>('pending');
  const [comparisons, setComparisons] = useState<Record<string, ClaimComparisonResult>>({});
  const [loadingCompareId, setLoadingCompareId] = useState<string | null>(null);
  const [busyClaimId, setBusyClaimId] = useState<string | null>(null);

  const sourceClaims = allClaims ?? pendingClaims;
  const counts = useMemo(
    () => ({
      pending: sourceClaims.filter((c) => c.status === 'pending').length,
      approved: sourceClaims.filter((c) => c.status === 'approved').length,
      rejected: sourceClaims.filter((c) => c.status === 'rejected').length,
    }),
    [sourceClaims]
  );

  const visibleClaims = useMemo(
    () => sourceClaims.filter((c) => c.status === subTab),
    [sourceClaims, subTab]
  );

  const handleCompare = async (claim: ClaimRecord) => {
    setLoadingCompareId(claim.id);
    try {
      if (onCompareClaim) {
        const result = await onCompareClaim(claim.itemId, claim.id);
        setComparisons((prev) => ({ ...prev, [claim.id]: result }));
      } else if (onFetchClaimPrivateDetails) {
        await onFetchClaimPrivateDetails(claim.itemId, claim.id);
      }
    } catch (err: unknown) {
      reportError('compareClaim failed', err);
      onErrorNotice(err instanceof Error ? err.message : 'Could not load claim and expected answer.');
    } finally {
      setLoadingCompareId(null);
    }
  };

  return (
    <div className="space-y-4">
      {claimsError && (
        <div role="alert" className="bg-[#FDF2F2] dark:bg-[#2B0E0E] border border-[#F87171]/50 text-[#9B1C1C] dark:text-[#F87171] p-4 rounded-[12px] text-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{claimsError}</span>
          </div>
          {onRetryClaims && (
            <button
              type="button"
              onClick={onRetryClaims}
              className="min-h-[44px] px-4 rounded-[10px] border border-[#F87171]/50 bg-white dark:bg-[#1E1C18] text-sm font-medium cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter claims by status">
        {([
          { id: 'pending', label: 'Pending', count: counts.pending },
          { id: 'approved', label: 'Approved / Awaiting Pickup', count: counts.approved },
          { id: 'rejected', label: 'Rejected', count: counts.rejected },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={subTab === tab.id}
            onClick={() => setSubTab(tab.id)}
            className={`min-h-[44px] px-3.5 py-2 rounded-[10px] text-xs font-semibold border transition-colors cursor-pointer ${
              subTab === tab.id
                ? 'bg-[#0F6E6E] text-white border-[#0F6E6E]'
                : 'bg-white dark:bg-[#1E1C18] text-[#4A443C] dark:text-[#CEC7BB] border-[#C4BBAF] dark:border-[#3E3931]'
            }`}
          >
            {tab.label} ({tab.count})
          </button>
        ))}
      </div>

      {visibleClaims.length === 0 ? (
        <div className={`${ADMIN_CARD} p-10 text-center space-y-2`}>
          <CheckCircle className={`w-10 h-10 mx-auto ${ADMIN_ACCENT_TEXT}`} />
          <h4 className="font-serif font-bold text-base">
            No {subTab === 'pending' ? 'pending' : subTab === 'approved' ? 'approved' : 'rejected'} claims
          </h4>
          <p className="text-sm text-[#5C554C] dark:text-[#A8A095]">
            {subTab === 'pending' ? 'All submitted claims on loaded pages have been processed.' : 'Claims matching this status on loaded pages appear here.'}
          </p>
        </div>
      ) : (
        visibleClaims.map((claim) => {
          const matchedItem = items.find((i) => i.id === claim.itemId);
          const effectiveHolding = matchedItem?.holdingLocation ?? claim.holdingLocation;
          // Fail-closed Security #15 check: never allow Security to moderate unknown or finder_holding items.
          const canModerate = canStaffModerateItem(isAdmin, effectiveHolding);
          const comparison = comparisons[claim.id];
          const isPrivateShown = Boolean(comparison || claim.privateLoaded || isDemoMode);
          const claimantName = comparison?.claimPrivate.claimantName || claim.claimantName;
          const claimantEmail = comparison?.claimPrivate.claimantEmail || claim.claimantEmail;
          const submittedAnswer = comparison?.claimPrivate.submittedAnswer || claim.submittedAnswer;
          const expectedAnswer = comparison?.itemPrivate.expectedAnswer || (isDemoMode ? matchedItem?.verificationAnswer : undefined);
          const overlap = computeAnswerOverlap(expectedAnswer, submittedAnswer);
          const isBusy = busyClaimId === claim.id;

          const thumb =
            !lowDataMode && matchedItem && matchedItem.category !== 'student_id'
              ? [matchedItem.thumbUrl, matchedItem.imageUrl, matchedItem.imageUrls?.[0]].find((u) => isValidDisplayImageUrl(u))
              : undefined;

          return (
            <article key={claim.id} className={`${ADMIN_CARD} p-5 space-y-4 hover:border-[#0F6E6E]/45 transition-colors`}>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#C4BBAF] dark:border-[#3E3931] pb-4">
                <div className="flex items-start gap-3 min-w-0">
                  {thumb && (
                    <img
                      src={thumb}
                      alt={claim.itemTitle}
                      width={56}
                      height={56}
                      loading="lazy"
                      className="w-14 h-14 aspect-square rounded-[10px] object-cover border border-[#C4BBAF] dark:border-[#3E3931] shrink-0 bg-[#FAF6EF] dark:bg-[#141311]"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-serif font-bold text-base">{claim.itemTitle}</span>
                      {matchedItem?.refCode && (
                        <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931]">
                          {matchedItem.refCode}
                        </span>
                      )}
                      <span
                        className={`text-xs font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${
                          claim.status === 'approved'
                            ? 'bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A] border-[#2F7D4F]/30'
                            : claim.status === 'rejected'
                              ? 'bg-[#FDF2F2] dark:bg-[#2B0E0E] text-[#9B1C1C] dark:text-[#F87171] border-[#F87171]/35'
                              : 'bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C] border-[#E8A317]/30'
                        }`}
                      >
                        {claim.status}
                      </span>
                    </div>
                    <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] mt-1">
                      {isPrivateShown ? (
                        <>
                          Claimed by <strong className="text-[#1F1B16] dark:text-[#F5F1EA]">{claimantName || 'Campus Member'}</strong>{' '}
                          {claimantEmail ? `(${claimantEmail}) ` : ''}on {formatDateDDMMYYYY(claim.createdAt)}
                        </>
                      ) : (
                        <>Submitted on {formatDateDDMMYYYY(claim.createdAt)} · Click Compare to load answer &amp; secret</>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {canModerate && !comparison && (onCompareClaim || onFetchClaimPrivateDetails) && (
                    <button
                      type="button"
                      disabled={loadingCompareId === claim.id || isBusy}
                      onClick={() => void handleCompare(claim)}
                      className={ADMIN_BTN_SECONDARY}
                    >
                      <Eye className={`w-4 h-4 ${ADMIN_ACCENT_TEXT}`} />
                      <span>{loadingCompareId === claim.id ? 'Loading…' : 'Compare Claim & Secret'}</span>
                    </button>
                  )}

                  {!canModerate ? (
                    <span className="text-xs text-[#5C554C] dark:text-[#A8A095] px-2.5 py-1.5 rounded-[8px] border border-[#C4BBAF] dark:border-[#3E3931]">
                      Held by finder — moderated by finder or Admin
                    </span>
                  ) : (
                    <>
                      {onOpenClaimChat && claim.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onOpenClaimChat(claim, matchedItem)}
                          className={ADMIN_BTN_SECONDARY}
                        >
                          <MessageSquare className={`w-4 h-4 ${ADMIN_ACCENT_TEXT}`} />
                          <span>Chat</span>
                          {unreadChatClaimIds?.has(claim.id) && (
                            <span className="bg-[#0F6E6E] text-white text-xs font-bold px-1.5 py-0.5 rounded-[6px] uppercase">
                              New
                            </span>
                          )}
                        </button>
                      )}

                      {claim.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyClaimId(claim.id);
                              try {
                                const ok = await onApproveClaim(claim.id, claim.itemId);
                                if (ok === false) return onErrorNotice('Could not approve claim. Check permissions and connection.');
                                onSuccessNotice(`Verified claim${isPrivateShown && claimantName ? ` for ${claimantName}` : ''}. Ready for handover.`);
                                onRefreshAudit();
                              } finally {
                                setBusyClaimId(null);
                              }
                            }}
                            className={ADMIN_BTN_PRIMARY}
                          >
                            <CheckCircle className="w-4 h-4" />
                            <span>{isBusy ? 'Processing…' : 'Approve'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyClaimId(claim.id);
                              try {
                                const ok = await onRejectClaim(claim.id);
                                if (ok === false) return onErrorNotice('Could not reject claim. Check permissions and connection.');
                                onSuccessNotice(`Rejected claim${isPrivateShown && claimantName ? ` from ${claimantName}` : ''}.`);
                                onRefreshAudit();
                              } finally {
                                setBusyClaimId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 bg-white dark:bg-[#28241F] hover:bg-[#FDF2F2] dark:hover:bg-[#2B0E0E] disabled:opacity-55 text-[#9B1C1C] dark:text-[#F87171] text-sm font-semibold px-3.5 py-2.5 rounded-[10px] border border-[#F87171]/50 transition-colors min-h-[44px] cursor-pointer btn-campus"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>Reject</span>
                          </button>
                        </>
                      )}

                      {claim.status === 'approved' && (
                        <>
                          <a
                            href={buildNeutralPickupWhatsAppUrl(claim, matchedItem)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={ADMIN_BTN_SECONDARY}
                          >
                            <MessageSquare className={`w-4 h-4 ${ADMIN_ACCENT_TEXT}`} />
                            <span>WhatsApp Pickup</span>
                          </a>
                          {onPrintPickupSlip && matchedItem && (
                            <button
                              type="button"
                              onClick={() => onPrintPickupSlip(matchedItem, claim)}
                              className={ADMIN_BTN_PRIMARY}
                            >
                              <Printer className="w-4 h-4" />
                              <span>Print Pickup Slip</span>
                            </button>
                          )}
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm bg-[#FAF6EF] dark:bg-[#141311] p-4 rounded-[10px] border border-[#C4BBAF] dark:border-[#3E3931]">
                <div className="space-y-2">
                  <div>
                    <span className="font-bold text-[#5C554C] dark:text-[#A8A095] block mb-1 uppercase tracking-wider text-xs">
                      Question &amp; Expected Answer
                    </span>
                    <p className="text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed">
                      {matchedItem?.verificationQuestion || 'No verification question set.'}
                    </p>
                  </div>
                  {canModerate && expectedAnswer !== undefined && (
                    <div className="bg-white dark:bg-[#1E1C18] p-3 rounded-[10px] border border-[#0F6E6E]/35">
                      <span className={`text-xs font-bold uppercase block mb-0.5 ${ADMIN_ACCENT_TEXT}`}>Expected Answer</span>
                      <p className="font-sans text-sm leading-relaxed text-[#1F1B16] dark:text-[#F5F1EA]">
                        {expectedAnswer || 'No private answer recorded.'}
                      </p>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-bold text-[#5C554C] dark:text-[#A8A095] uppercase tracking-wider text-xs">
                      Claimant Submitted Answer
                    </span>
                    {overlap && (
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                          overlap.matched.length === overlap.totalExpected
                            ? 'bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A]'
                            : overlap.matched.length > 0
                              ? 'bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C]'
                              : 'bg-[#FDF2F2] dark:bg-[#2B0E0E] text-[#9B1C1C] dark:text-[#F87171]'
                        }`}
                      >
                        {overlap.matched.length}/{overlap.totalExpected} terms overlap
                      </span>
                    )}
                  </div>
                  {isPrivateShown ? (
                    <>
                      <p className="bg-white dark:bg-[#1E1C18] p-3 rounded-[10px] border border-[#C4BBAF] dark:border-[#3E3931] font-sans text-sm leading-relaxed">
                        {submittedAnswer || 'No verification answer provided.'}
                      </p>
                      {overlap && overlap.matched.length > 0 && (
                        <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">
                          Matched cue terms: <strong className={ADMIN_ACCENT_TEXT}>{overlap.matched.join(', ')}</strong> (advisory only)
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="bg-white dark:bg-[#1E1C18] p-3 rounded-[10px] border border-[#C4BBAF] dark:border-[#3E3931] text-xs text-[#5C554C] dark:text-[#A8A095]">
                      Loaded on demand to save mobile data. Click &ldquo;Compare Claim &amp; Secret&rdquo; above.
                    </p>
                  )}
                </div>
              </div>
            </article>
          );
        })
      )}

      {hasMoreClaims && onLoadMoreClaims && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            disabled={isLoadingMoreClaims}
            onClick={onLoadMoreClaims}
            className={ADMIN_BTN_SECONDARY}
          >
            {isLoadingMoreClaims ? 'Loading more claims…' : 'Load more claims'}
          </button>
        </div>
      )}
    </div>
  );
};
