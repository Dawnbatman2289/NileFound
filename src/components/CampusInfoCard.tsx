/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Campus drop-off desks and pickup checklist card driven by HOLDING_LOCATION_META.
 */

import React, { useEffect, useId, useRef } from 'react';
import { Building2, CheckSquare, Clock, ShieldCheck, X } from 'lucide-react';
import { DESK_HOLDING_LOCATIONS } from '../types/index.ts';
import { HOLDING_LOCATION_META } from '../config/locations.ts';
import { shouldCloseBackdropClick } from '../utils/modalFocus.ts';

interface CampusInfoCardProps {
  compact?: boolean;
  collapsible?: boolean;
  defaultOpen?: boolean;
}

const PICKUP_CHECKLIST = [
  'Bring your Nile University Student or Staff ID card.',
  'Note the reference tag (e.g. NF-2026-XXXX) if shown on the notice.',
  'Be ready to answer the verification question or describe a hidden mark.',
  'Confirm current desk hours at the post before walking across campus.',
];

const CampusInfoBody: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className={compact ? 'space-y-3' : 'space-y-4'}>
    <div className={`grid grid-cols-1 ${compact ? 'gap-2' : 'sm:grid-cols-2 gap-2.5'}`}>
      {DESK_HOLDING_LOCATIONS.map((deskId) => {
        const meta = HOLDING_LOCATION_META[deskId];
        return (
          <div
            key={deskId}
            className="rounded-[10px] border border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#141311] p-3 space-y-1"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1F1B16] dark:text-[#F5F1EA]">
              <Building2 className="w-4 h-4 text-[var(--color-accent-ink)] shrink-0" />
              <span>{meta.label}</span>
            </div>
            <p className="text-xs text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed pl-6">
              {meta.buildingHint}
            </p>
          </div>
        );
      })}
    </div>

    <div className="rounded-[10px] border border-[#2F7D4F]/30 bg-[#EDF7F1] dark:bg-[#0E2417] p-3 space-y-2">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#1B5633] dark:text-[#75CE9A]">
        <CheckSquare className="w-4 h-4 shrink-0" />
        <span>Pickup &amp; Drop-off Checklist</span>
      </div>
      <ul className="space-y-1.5 text-xs text-[#1F1B16] dark:text-[#F5F1EA]">
        {PICKUP_CHECKLIST.map((line) => (
          <li key={line} className="flex items-start gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[#2F7D4F] dark:text-[#75CE9A] shrink-0 mt-0.5" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </div>

    <p className="flex items-center gap-1.5 text-xs text-[#5C554C] dark:text-[#A8A095]">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>Found student ID cards must be handed directly to Main Gate Security Post without photos.</span>
    </p>
  </div>
);

export const CampusInfoCard: React.FC<CampusInfoCardProps> = ({
  compact = false,
  collapsible = true,
  defaultOpen = false,
}) => {
  if (!collapsible) {
    return (
      <section
        aria-label="Campus drop-off desks and pickup checklist"
        className="rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] p-4 space-y-3"
      >
        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-[var(--color-accent-ink)] shrink-0" />
          <h2 className="font-serif font-bold text-sm text-[#1F1B16] dark:text-[#F5F1EA]">
            Campus Desks &amp; Pickup Checklist
          </h2>
        </div>
        <CampusInfoBody compact={compact} />
      </section>
    );
  }

  return (
    <details
      open={defaultOpen}
      className="group rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] overflow-hidden"
    >
      <summary className="list-none cursor-pointer px-4 py-3 min-h-[44px] flex items-center justify-between gap-2 text-sm font-semibold text-[#1F1B16] dark:text-[#F5F1EA] hover:bg-[#FAF6EF] dark:hover:bg-[#28241F] transition-colors">
        <span className="inline-flex items-center gap-2">
          <Building2 className="w-4 h-4 text-[var(--color-accent-ink)] shrink-0" />
          <span>Campus Desks &amp; Pickup Checklist</span>
        </span>
        <span className="text-xs font-medium text-[var(--color-accent-ink)] group-open:hidden">Show desks</span>
        <span className="text-xs font-medium text-[var(--color-accent-ink)] hidden group-open:inline">Hide</span>
      </summary>
      <div className="px-4 pb-4 pt-2 border-t border-[#C4BBAF]/60 dark:border-[#3E3931]">
        <CampusInfoBody compact={compact} />
      </div>
    </details>
  );
};

interface CampusInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CampusInfoModal: React.FC<CampusInfoModalProps> = ({ isOpen, onClose }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    else if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          dialogRef.current?.close();
        }
      }}
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === dialogRef.current;
      }}
      onClick={(e) => {
        const shouldClose = shouldCloseBackdropClick(e, pointerDownOnBackdropRef.current);
        pointerDownOnBackdropRef.current = false;
        if (shouldClose) dialogRef.current?.close();
      }}
      className="m-auto w-[min(94vw,560px)] max-h-[90dvh] overflow-y-auto rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] p-0 shadow-2xl"
    >
      <div onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4 bg-[#FAF6EF] dark:bg-[#141311] border-b border-[#C4BBAF] dark:border-[#3E3931]">
          <div>
            <h2 id={titleId} className="font-serif font-bold text-lg">
              Campus Desks &amp; Pickup Info
            </h2>
            <p id={descId} className="text-xs text-[#5C554C] dark:text-[#A8A095] mt-0.5">
              Where to drop off or collect items at Nile University of Nigeria, Abuja.
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close campus info"
            className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[10px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#28241F] text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <CampusInfoBody />
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="min-h-[44px] px-5 rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold cursor-pointer btn-campus"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
};
