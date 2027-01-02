/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Walk-in Direct Desk Handover checklist modal.
 * Records collector identity verification strictly inside /items/{itemId}/private/intake
 * and atomically marks open/claim_requested desk items returned with direct_handover audit log.
 */

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle, ShieldCheck, X } from 'lucide-react';
import { CampusItem, HandoverMethod, ItemIntakeRecord } from '../../types/index.ts';
import { formatHandoverMethodLabel, formatHoldingLocationLabel } from '../../utils/labels.ts';
import { saveItemIntake } from '../../services/firestore/intake.ts';
import {
  ADMIN_ACCENT_TEXT,
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_SECONDARY,
  ADMIN_CARD,
  ADMIN_INPUT,
  ADMIN_LABEL,
  isPointerOutsideDialog,
} from './adminStyles.ts';

interface DirectHandoverModalProps {
  item: CampusItem;
  existingIntake?: ItemIntakeRecord | null;
  isAdmin: boolean;
  isDemoMode?: boolean;
  onDirectHandover: (params: {
    itemId: string;
    itemTitle: string;
    handoverMethod: HandoverMethod;
    collectorName: string;
    collectorIdRef?: string;
    staffNotes?: string;
  }) => Promise<boolean>;
  onUpdateItemStatus: (itemId: string, status: CampusItem['status']) => Promise<boolean> | void;
  onClose: () => void;
  onCompleted: (updatedItem: CampusItem, receiptIntake: ItemIntakeRecord, openReceipt: boolean) => void;
  onSuccessNotice: (msg: string) => void;
  onErrorNotice: (msg: string) => void;
}

const HANDOVER_METHODS: readonly HandoverMethod[] = [
  'student_id',
  'staff_id',
  'verification_question',
  'serial_match',
  'other',
];

export const DirectHandoverModal: React.FC<DirectHandoverModalProps> = ({
  item,
  existingIntake,
  isAdmin,
  isDemoMode = false,
  onDirectHandover,
  onUpdateItemStatus,
  onClose,
  onCompleted,
  onSuccessNotice,
  onErrorNotice,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pointerOutsideRef = useRef(false);
  const submittingRef = useRef(false);

  const [handoverMethod, setHandoverMethod] = useState<HandoverMethod>('student_id');
  const [collectorName, setCollectorName] = useState(existingIntake?.ownerName ?? '');
  const [collectorIdRef, setCollectorIdRef] = useState(existingIntake?.ownerMatricOrStaffId ?? '');
  const [staffNotes, setStaffNotes] = useState(existingIntake?.staffNotes ?? '');
  const [confirmedIdentity, setConfirmedIdentity] = useState(false);
  const [printAfter, setPrintAfter] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // Ignore strict double-invoke
      }
    }
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  const isDeskItem = item.holdingLocation !== 'finder_holding';
  const usesDirectHandoverBatch = isDeskItem && (item.status === 'open' || item.status === 'claim_requested');
  const canComplete = isAdmin || (isDeskItem && (item.status === 'open' || item.status === 'claim_requested' || item.status === 'verified'));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setErrorMsg(null);

    const cleanName = collectorName.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Enter the full name of the person collecting this item.');
      return;
    }
    if (!confirmedIdentity) {
      setErrorMsg('Confirm the identity verification checklist before releasing this item.');
      return;
    }
    if (!canComplete) {
      setErrorMsg('You do not have permission to complete handover for this item.');
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const cleanIdRef = collectorIdRef.trim().slice(0, 40) || undefined;
      const cleanNotes = staffNotes.trim().slice(0, 500) || undefined;
      let ok = false;

      if (usesDirectHandoverBatch) {
        ok = await onDirectHandover({
          itemId: item.id,
          itemTitle: item.title,
          handoverMethod,
          collectorName: cleanName.slice(0, 80),
          collectorIdRef: cleanIdRef,
          staffNotes: cleanNotes,
        });
      } else {
        // Verified or admin finder_holding release: transition via standard status update + staff note
        const statusRes = await onUpdateItemStatus(item.id, 'returned');
        ok = statusRes !== false;
        if (ok && !isDemoMode) {
          const noteSummary = [
            `Released via ${formatHandoverMethodLabel(handoverMethod)} to ${cleanName.slice(0, 80)}`,
            cleanIdRef ? `(ID ref: ${cleanIdRef})` : '',
            cleanNotes ? `Notes: ${cleanNotes}` : '',
          ]
            .filter(Boolean)
            .join('. ')
            .slice(0, 500);
          await saveItemIntake(item.id, { staffNotes: noteSummary }).catch(() => {
            // Item status update succeeded; note save is non-fatal
          });
        }
      }

      if (!ok) {
        const msg = 'Could not complete handover. Check item status, permissions, and connection.';
        setErrorMsg(msg);
        onErrorNotice(msg);
        return;
      }

      const nowIso = new Date().toISOString();
      const updatedItem: CampusItem = {
        ...item,
        status: 'returned',
        persistedStatus: 'returned',
        custodyStatus: 'confirmed',
      };
      const receiptIntake: ItemIntakeRecord = {
        loggedByUid: existingIntake?.loggedByUid ?? 'staff',
        intakeAt: existingIntake?.intakeAt ?? item.createdAt,
        shelfBin: existingIntake?.shelfBin,
        handoverMethod,
        collectorName: cleanName.slice(0, 80),
        collectorIdRef: cleanIdRef,
        staffNotes: cleanNotes,
        handedOverAt: nowIso,
        updatedAt: nowIso,
      };
      onSuccessNotice(`Handover completed for "${item.title}". Marked Returned.`);
      onCompleted(updatedItem, receiptIntake, printAfter);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not complete handover.';
      setErrorMsg(msg);
      onErrorNotice(msg);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="direct-handover-title"
      aria-describedby="direct-handover-desc"
      onCancel={(e) => {
        e.preventDefault();
        if (!isSubmitting) onClose();
      }}
      onPointerDown={(e) => {
        const dialog = dialogRef.current;
        pointerOutsideRef.current = dialog ? isPointerOutsideDialog(e, dialog) : false;
      }}
      onPointerUp={(e) => {
        const dialog = dialogRef.current;
        if (!isSubmitting && dialog && pointerOutsideRef.current && isPointerOutsideDialog(e, dialog)) {
          onClose();
        }
        pointerOutsideRef.current = false;
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-[540px] bg-transparent p-0 backdrop:bg-black/55"
    >
      <div className={`${ADMIN_CARD} overflow-hidden max-h-[92dvh] flex flex-col`}>
        <div className="bg-[#FAF6EF] dark:bg-[#141311] px-5 py-4 border-b border-[#C4BBAF] dark:border-[#3E3931] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 id="direct-handover-title" className="font-serif font-bold text-base flex items-center gap-2">
              <ShieldCheck className={`w-4 h-4 shrink-0 ${ADMIN_ACCENT_TEXT}`} />
              <span>Direct Desk Handover</span>
            </h2>
            <p id="direct-handover-desc" className="text-xs text-[#5C554C] dark:text-[#A8A095] mt-0.5 truncate">
              {item.refCode ? `${item.refCode} · ` : ''}{item.title} · {formatHoldingLocationLabel(item.holdingLocation)}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close handover modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[10px] text-[#5C554C] dark:text-[#A8A095] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4 overflow-y-auto flex-1 text-sm">
          {!isDeskItem && (
            <div className="p-3 rounded-[10px] bg-[#FEF7E9] dark:bg-[#2B210A] border border-[#E8A317]/40 text-[#7A5000] dark:text-[#F9CF7C] text-xs">
              This item is currently held with the finder (not a campus desk). Only Administrators may mark it returned.
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="p-3 rounded-[10px] bg-[#FDF2F2] dark:bg-[#2B0E0E] border border-[#F87171]/50 text-[#9B1C1C] dark:text-[#F87171] text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <fieldset className="space-y-2">
            <legend className={ADMIN_LABEL}>Identity Verification Method *</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {HANDOVER_METHODS.map((method) => {
                const selected = handoverMethod === method;
                return (
                  <label
                    key={method}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] border min-h-[44px] cursor-pointer transition-colors text-xs font-medium ${
                      selected
                        ? 'bg-[#E7F3F3] dark:bg-[#0D2D2D] border-[#0F6E6E] dark:border-[#3BB5B5] text-[#0F6E6E] dark:text-[#3BB5B5]'
                        : 'bg-white dark:bg-[#141311] border-[#C4BBAF] dark:border-[#3E3931] text-[#1F1B16] dark:text-[#F5F1EA]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="handoverMethod"
                      value={method}
                      checked={selected}
                      onChange={() => setHandoverMethod(method)}
                      className="accent-[#0F6E6E]"
                    />
                    <span>{formatHandoverMethodLabel(method)}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#0F6E6E]/30 rounded-[10px] p-4 space-y-3">
            <p className={`text-xs font-bold uppercase tracking-wide ${ADMIN_ACCENT_TEXT}`}>
              Staff-Only Collector Record (Hidden from Public Feed)
            </p>
            <div>
              <label htmlFor="handover-collector-name" className={ADMIN_LABEL}>
                Collector Full Name *
              </label>
              <input
                id="handover-collector-name"
                type="text"
                required
                maxLength={80}
                value={collectorName}
                onChange={(e) => setCollectorName(e.target.value)}
                placeholder="Name as shown on ID card"
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label htmlFor="handover-collector-id" className={ADMIN_LABEL}>
                Matric / Staff ID Ref (optional)
              </label>
              <input
                id="handover-collector-id"
                type="text"
                maxLength={40}
                value={collectorIdRef}
                onChange={(e) => setCollectorIdRef(e.target.value)}
                placeholder="e.g. 23/ENG/0142 or last 4 digits"
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label htmlFor="handover-notes" className={ADMIN_LABEL}>
                Officer Notes (optional)
              </label>
              <textarea
                id="handover-notes"
                rows={2}
                maxLength={500}
                value={staffNotes}
                onChange={(e) => setStaffNotes(e.target.value)}
                placeholder="Condition checked, accessories returned, witnesses..."
                className={ADMIN_INPUT}
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs font-medium text-[#1F1B16] dark:text-[#F5F1EA] cursor-pointer min-h-[44px] py-1">
            <input
              type="checkbox"
              checked={confirmedIdentity}
              onChange={(e) => setConfirmedIdentity(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#0F6E6E] shrink-0"
            />
            <span>I visually confirmed the collector&apos;s identity and proof of ownership before releasing this item.</span>
          </label>

          <label className="flex items-center gap-2.5 text-xs text-[#4A443C] dark:text-[#CEC7BB] cursor-pointer">
            <input
              type="checkbox"
              checked={printAfter}
              onChange={(e) => setPrintAfter(e.target.checked)}
              className="w-4 h-4 accent-[#0F6E6E] shrink-0"
            />
            <span>Open printable handover receipt after saving</span>
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#C4BBAF] dark:border-[#3E3931]">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className={ADMIN_BTN_SECONDARY}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !canComplete}
              className={ADMIN_BTN_PRIMARY}
            >
              <CheckCircle className="w-4 h-4" />
              <span>{isSubmitting ? 'Recording handover…' : 'Complete Handover'}</span>
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
};
