/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NileFound Claim Modal
 * Layout: Accessible verification question prompt, claimant contact fields, and confirmation screen.
 * Main Action: Submit verification response to claim a found item.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ShieldCheck, Lock, AlertCircle, MessageCircle, X, CheckCircle2, UserCheck } from 'lucide-react';
import { CampusItem, ClaimRecord, User } from '../types/index.ts';
import { validateNileEmail } from '../utils/authValidation.ts';
import { formatHoldingLocationHint, formatHoldingLocationLabel } from '../utils/labels.ts';
import { shouldCloseBackdropClick, trapFocusOnTab } from '../utils/modalFocus.ts';

interface ClaimModalProps {
  item: CampusItem | null;
  currentUser?: User | null;
  existingClaim?: ClaimRecord;
  onClose: () => void;
  onSuccessClaim: (claim: ClaimRecord) => Promise<void> | void;
  onResubmitClaim?: (claim: ClaimRecord, updatedAnswer: string) => Promise<void> | void;
}

const INPUT_CLASS =
  'w-full text-base sm:text-sm px-3.5 py-2.5 rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] placeholder:text-[#5C554C] dark:placeholder:text-[#A8A095] focus:border-[#0F6E6E] min-h-[44px]';

export const ClaimModal: React.FC<ClaimModalProps> = ({
  item,
  currentUser,
  existingClaim,
  onClose,
  onSuccessClaim,
  onResubmitClaim,
}) => {
  const [claimantName, setClaimantName] = useState(currentUser?.name || '');
  const [claimantEmail, setClaimantEmail] = useState(currentUser?.email || '');
  const [verificationAnswer, setVerificationAnswer] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const submittingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const isDirtyRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const isDirty = Boolean(!isSubmitted && verificationAnswer.trim().length > 0);
  isDirtyRef.current = isDirty;

  const requestClose = useCallback(() => {
    if (isDirtyRef.current) {
      setShowDiscardConfirm(true);
      return;
    }
    setShowDiscardConfirm(false);
    onCloseRef.current();
  }, []);

  const itemId = item?.id ?? null;

  useEffect(() => {
    if (!itemId) return;
    setIsSubmitted(false);
    setErrorMsg('');
    setShowDiscardConfirm(false);
    setVerificationAnswer('');
    submittingRef.current = false;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => dialogRef.current?.focus(), 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        requestClose();
        return;
      }
      trapFocusOnTab(e, dialogRef.current);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [itemId, requestClose]);

  useEffect(() => {
    if (!itemId) return;
    if (currentUser?.name) setClaimantName(currentUser.name);
    if (currentUser?.email) setClaimantEmail(currentUser.email);
  }, [itemId, currentUser?.name, currentUser?.email]);

  if (!item) return null;

  const hasVerifiedIdentity = Boolean(currentUser?.name && currentUser?.email);
  const isRetryEligible = Boolean(
    existingClaim &&
      existingClaim.status === 'rejected' &&
      !existingClaim.resubmitted &&
      (item.status === 'open' || item.status === 'claim_requested')
  );
  const isBlockedExisting = Boolean(existingClaim) && !isRetryEligible;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || isSubmitting || isBlockedExisting) return;

    const sanitizedName = (currentUser?.name || claimantName).trim().slice(0, 100);
    const sanitizedEmail = (currentUser?.email || claimantEmail).trim().toLowerCase().slice(0, 100);
    const sanitizedAnswer = verificationAnswer.trim().slice(0, 500);

    if (!sanitizedName || !sanitizedEmail) {
      setErrorMsg('Please enter your full name and Nile University email.');
      return;
    }
    if (!validateNileEmail(sanitizedEmail)) {
      setErrorMsg('Use your Nile University email address (@nileuniversity.edu.ng).');
      return;
    }
    if (item.verificationQuestion && !sanitizedAnswer) {
      setErrorMsg('Please answer the finder’s secret verification question.');
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setErrorMsg('');

    const displayTitle = item.type === 'found' && item.category === 'student_id'
      ? 'A student ID card was found'
      : item.title;

    const newClaim: ClaimRecord = {
      id: `claim-${Date.now()}`,
      itemId: item.id,
      itemTitle: displayTitle,
      holdingLocation: item.holdingLocation,
      claimantName: sanitizedName,
      claimantEmail: sanitizedEmail,
      submittedAnswer: sanitizedAnswer,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    try {
      if (isRetryEligible && existingClaim && onResubmitClaim) {
        await onResubmitClaim(existingClaim, sanitizedAnswer);
      } else {
        await onSuccessClaim(newClaim);
      }
      setIsSubmitted(true);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save your claim to the database. Please try again.');
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 overflow-y-auto modal-backdrop-enter"
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const shouldClose = shouldCloseBackdropClick(e, pointerDownOnBackdropRef.current);
        pointerDownOnBackdropRef.current = false;
        if (shouldClose) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="claim-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] rounded-[12px] shadow-xl max-h-[90dvh] overflow-hidden border border-[#C4BBAF] dark:border-[#3E3931] flex flex-col min-w-0 outline-none modal-panel-enter"
      >
        <div className="bg-[#FAF6EF] dark:bg-[#141311] px-6 py-4 border-b border-[#C4BBAF] dark:border-[#3E3931] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[var(--color-accent-ink)]" />
            <h2 id="claim-modal-title" className="font-serif font-bold text-base tracking-tight text-[#1F1B16] dark:text-[#F5F1EA]">
              Claim Ownership Verification
            </h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="text-[#5C554C] dark:text-[#A8A095] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] transition-colors p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[10px] cursor-pointer"
            aria-label="Close claim dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {showDiscardConfirm && !isSubmitted && (
          <div
            role="alertdialog"
            aria-labelledby="claim-discard-title"
            className="mx-5 mt-4 bg-[#FEF7E9] dark:bg-[#2B210A] border border-[#E8A317]/40 rounded-[10px] p-3.5 text-sm space-y-2.5"
          >
            <p id="claim-discard-title" className="font-semibold text-[#7A5000] dark:text-[#F9CF7C]">
              Discard your typed claim answer?
            </p>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowDiscardConfirm(false)}
                className="min-h-[44px] px-3 py-1.5 rounded-[8px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#1E1C18] text-xs font-medium cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowDiscardConfirm(false);
                  onCloseRef.current();
                }}
                className="min-h-[44px] px-3 py-1.5 rounded-[8px] bg-[#9B1C1C] text-white text-xs font-semibold cursor-pointer"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        <div className="p-5 sm:p-6 w-full max-w-md mx-auto min-h-0 flex-1 overflow-y-auto">
          {!isSubmitted ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-3.5 text-sm text-[#4A443C] dark:text-[#CEC7BB] space-y-0.5">
                <p className="text-xs font-semibold text-[var(--color-accent-ink)]">Item being claimed</p>
                <p className="font-serif font-bold text-base text-[#1F1B16] dark:text-[#F5F1EA]">
                  {item.type === 'found' && item.category === 'student_id' ? 'A student ID card was found' : item.title}
                </p>
                <p className="text-[#5C554C] dark:text-[#A8A095] text-xs">
                  Found at: {item.location} · Held at: {formatHoldingLocationLabel(item.holdingLocation)}
                </p>
              </div>

              {item.verificationQuestion && (
                <div className="bg-[#E7F3F3]/60 dark:bg-[#0D2D2D]/70 border border-[#0F6E6E]/35 rounded-[10px] p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-[var(--color-accent-ink)] font-semibold text-sm">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Ownership Verification Challenge</span>
                  </div>
                  <p className="text-sm text-[#1F1B16] dark:text-[#F5F1EA] font-semibold leading-relaxed">
                    &ldquo;{item.verificationQuestion}&rdquo;
                  </p>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label htmlFor="claim-verification-answer" className="block text-xs font-medium text-[#4A443C] dark:text-[#CEC7BB]">
                        Your answer (private — only finder &amp; desk staff see this)
                      </label>
                      <span className="text-xs text-[#5C554C] dark:text-[#A8A095] tabular-nums">
                        {verificationAnswer.length}/500
                      </span>
                    </div>
                    <input
                      id="claim-verification-answer"
                      type="text"
                      maxLength={500}
                      value={verificationAnswer}
                      onChange={(e) => setVerificationAnswer(e.target.value.slice(0, 500))}
                      aria-describedby="claim-answer-hint"
                      placeholder="e.g. Pink sticker on back, serial ends with 402..."
                      className={INPUT_CLASS}
                      required
                    />
                  </div>
                  <p id="claim-answer-hint" className="text-xs text-[#5C554C] dark:text-[#A8A095]">
                    Share a specific detail only the real owner knows.
                  </p>
                </div>
              )}

              {hasVerifiedIdentity && currentUser ? (
                <div className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] px-3.5 py-2.5 flex items-center gap-2.5 text-xs">
                  <UserCheck className="w-4 h-4 text-[var(--color-accent-ink)] shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1F1B16] dark:text-[#F5F1EA] truncate">
                      Claiming as {currentUser.name}
                    </p>
                    <p className="text-[#5C554C] dark:text-[#A8A095] truncate">
                      {currentUser.email} · Verified Nile account
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 pt-1">
                  <div>
                    <label htmlFor="claimant-full-name" className="block text-sm font-medium text-[#4A443C] dark:text-[#CEC7BB] mb-1.5">
                      Your Full Name
                    </label>
                    <input
                      id="claimant-full-name"
                      type="text"
                      maxLength={100}
                      value={claimantName}
                      onChange={(e) => setClaimantName(e.target.value)}
                      placeholder="e.g. Ibrahim Abubakar"
                      className={INPUT_CLASS}
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="claimant-email" className="block text-sm font-medium text-[#4A443C] dark:text-[#CEC7BB] mb-1.5">
                      Student Email (@nileuniversity.edu.ng)
                    </label>
                    <input
                      id="claimant-email"
                      type="email"
                      maxLength={100}
                      value={claimantEmail}
                      onChange={(e) => setClaimantEmail(e.target.value)}
                      placeholder="student.name@nileuniversity.edu.ng"
                      className={INPUT_CLASS}
                      required
                    />
                    <p className="text-xs text-[#5C554C] dark:text-[#A8A095] mt-1">
                      Contact details are never displayed on the public feed.
                    </p>
                  </div>
                </div>
              )}

              {existingClaim && (
                <div role="status" className="text-sm text-[#7A5000] dark:text-[#F9CF7C] bg-[#FEF7E9] dark:bg-[#2B210A] p-3 rounded-[10px] border border-[#E8A317]/40">
                  {isRetryEligible
                    ? 'Your first claim was rejected. You can submit one final updated verification answer.'
                    : existingClaim.status === 'rejected' && existingClaim.resubmitted
                      ? 'Your final resubmitted claim was rejected. Visit Student Affairs or Main Gate Security if needed.'
                      : `You already have a ${existingClaim.status} claim on this item. Check your notices or feed card for updates.`}
                </div>
              )}

              {errorMsg && (
                <div role="alert" className="flex items-center gap-2 text-sm text-[#9B1C1C] dark:text-[#F87171] bg-[#FDF2F2] dark:bg-[#2B0E0E] p-3 rounded-[10px] border border-[#F87171]/50">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={requestClose}
                  className="w-1/2 py-2.5 text-sm font-medium text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] bg-white dark:bg-[#28241F] rounded-[10px] border border-[#857C70] dark:border-[#787065] transition-colors min-h-[44px] cursor-pointer btn-campus"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || isBlockedExisting}
                  className="w-1/2 py-2.5 text-sm font-semibold text-white bg-[#0F6E6E] hover:bg-[#0C5656] disabled:opacity-50 rounded-[10px] shadow-xs transition-colors flex items-center justify-center gap-1.5 min-h-[44px] cursor-pointer btn-campus active:scale-98"
                >
                  {isSubmitting
                    ? 'Submitting...'
                    : isRetryEligible
                      ? 'Submit Final Retry'
                      : isBlockedExisting
                        ? 'Claim Already Filed'
                        : 'Submit Claim'}
                </button>
              </div>
            </form>
          ) : (
            <div className="text-center py-5 space-y-5">
              <div className="w-14 h-14 bg-[#EDF7F1] dark:bg-[#0E2417] border border-[#2F7D4F]/30 text-[#2F7D4F] dark:text-[#75CE9A] rounded-[10px] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h3 className="font-serif font-bold text-[#1F1B16] dark:text-[#F5F1EA] text-lg tracking-tight">
                  Claim Logged
                </h3>
                <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed">
                  Your verification answer was sent to the reviewer ({formatHoldingLocationLabel(item.holdingLocation)}).
                </p>
              </div>

              <div className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-4 text-sm text-[#4A443C] dark:text-[#CEC7BB] space-y-2 text-left">
                <div className="flex items-center gap-2 font-medium text-[var(--color-accent-ink)]">
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>Next Step: Handover Verification</span>
                </div>
                <p className="text-xs text-[#5C554C] dark:text-[#A8A095] leading-relaxed">
                  Once approved, check My Activity for your handover chat and pickup ticket. {formatHoldingLocationHint(item.holdingLocation)}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 bg-[#0F6E6E] hover:bg-[#0C5656] text-white rounded-[10px] text-sm font-semibold min-h-[44px] cursor-pointer btn-campus shadow-xs"
              >
                Close &amp; Return to Feed
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
