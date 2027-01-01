/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Privacy Policy Modal for NileFound
 * Accurate explanation of data collection, 60-day visual expiry, and user/staff deletion.
 */

import React, { useEffect, useRef } from 'react';
import { X, ShieldCheck, Clock, Trash2, Database, MessageSquare } from 'lucide-react';
import { ITEM_EXPIRY_DAYS } from '../config/catalog.ts';
import { shouldCloseBackdropClick, trapFocusOnTab } from '../utils/modalFocus.ts';

interface PrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PrivacyModal: React.FC<PrivacyModalProps> = ({ isOpen, onClose }) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => dialogRef.current?.focus(), 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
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
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 overflow-y-auto modal-backdrop-enter"
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const shouldClose = shouldCloseBackdropClick(e, pointerDownOnBackdropRef.current);
        pointerDownOnBackdropRef.current = false;
        if (shouldClose) onCloseRef.current();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] rounded-[12px] shadow-xl max-h-[90dvh] overflow-hidden border border-[#C4BBAF] dark:border-[#3E3931] flex flex-col min-w-0 outline-none modal-panel-enter"
      >
        <div className="bg-[#FAF6EF] dark:bg-[#141311] px-6 py-4 border-b border-[#C4BBAF] dark:border-[#3E3931] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[var(--color-accent-ink)]" />
            <h2 id="privacy-modal-title" className="font-serif font-bold text-base tracking-tight text-[#1F1B16] dark:text-[#F5F1EA]">
              Privacy &amp; Data Practices
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#5C554C] dark:text-[#A8A095] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] transition-colors p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[10px] cursor-pointer"
            aria-label="Close privacy dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 text-sm text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed min-h-0 flex-1 overflow-y-auto">
          <p className="font-medium text-[#1F1B16] dark:text-[#F5F1EA]">
            NileFound is built for Nile University students and staff. We do not track devices, sell data, or use advertising cookies.
          </p>

          <div className="border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-4 bg-[#FAF6EF] dark:bg-[#141311] space-y-2">
            <div className="flex items-center gap-2 font-semibold text-[var(--color-accent-ink)] text-sm">
              <Database className="w-4 h-4 shrink-0" />
              <span>What data is collected</span>
            </div>
            <ul className="list-disc list-inside space-y-1.5 pl-1 text-[#4A443C] dark:text-[#CEC7BB]">
              <li><strong className="text-[#1F1B16] dark:text-[#F5F1EA]">Item descriptions:</strong> category, optional brand/color, description, and campus location.</li>
              <li><strong className="text-[#1F1B16] dark:text-[#F5F1EA]">No public contact details:</strong> phone numbers, matric numbers, and emails are blocked from public listings.</li>
              <li><strong className="text-[#1F1B16] dark:text-[#F5F1EA]">Found Student ID cards:</strong> names and matric numbers are blocked, and ID card photos are disabled in both the app and security rules.</li>
              <li><strong className="text-[#1F1B16] dark:text-[#F5F1EA]">Verification &amp; desk records:</strong> private claim answers and officer intake records are stored in protected Firestore subcollections accessible only to authorised reviewers.</li>
              <li><strong className="text-[#1F1B16] dark:text-[#F5F1EA]">Device-only preferences:</strong> theme mode, Low-Data mode, saved filter Watchlist presets, and unfinished report drafts stay solely in your browser storage.</li>
            </ul>
          </div>

          <div className="border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-4 bg-[#FAF6EF] dark:bg-[#141311] space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-[var(--color-accent-ink)] text-sm">
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span>Handover chat</span>
            </div>
            <p className="text-[#4A443C] dark:text-[#CEC7BB]">
              Only the claimant, the finder, campus admins, and desk security (for items handed in at a campus desk) can read messages in a claim thread. Other students cannot read your chat.
            </p>
            <p className="text-[#4A443C] dark:text-[#CEC7BB]">
              Chat threads become read-only once a claim is closed or the item is marked returned or expired, and messages are cleaned up when an item is deleted from the Operations Desk.
            </p>
          </div>

          <div className="border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-4 bg-[#FAF6EF] dark:bg-[#141311] space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-[var(--color-accent-ink)] text-sm">
              <Clock className="w-4 h-4 shrink-0" />
              <span>Retention and {ITEM_EXPIRY_DAYS}-day expiry</span>
            </div>
            <p className="text-[#4A443C] dark:text-[#CEC7BB]">
              Unclaimed notices older than <strong className="text-[#1F1B16] dark:text-[#F5F1EA]">{ITEM_EXPIRY_DAYS} days</strong> are marked as expired in the feed. Campus administrators review and remove resolved or expired records from the Operations Desk.
            </p>
          </div>

          <div className="border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-4 bg-[#FAF6EF] dark:bg-[#141311] space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-[var(--color-accent-ink)] text-sm">
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>Managing or deleting your notice</span>
            </div>
            <p className="text-[#4A443C] dark:text-[#CEC7BB]">
              You can edit open notices, mark items returned, withdraw pending claims, or delete eligible reports yourself inside <strong className="text-[#1F1B16] dark:text-[#F5F1EA]">My Activity</strong>.
            </p>
            <ul className="list-disc list-inside space-y-1 pl-1 text-[#4A443C] dark:text-[#CEC7BB]">
              <li>Found items held by a campus desk, or already verified/returned, are locked from self-deletion to protect handover records.</li>
              <li>To request removal of a desk-managed notice, speak to the duty officer at Main Gate Security Post or verify the current Student Services desk contact on campus.</li>
            </ul>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="bg-[#0F6E6E] hover:bg-[#0C5656] text-white font-medium px-6 py-2.5 min-h-[44px] rounded-[10px] text-sm transition-colors shadow-xs cursor-pointer btn-campus"
            >
              Understood
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
