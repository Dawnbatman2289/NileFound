/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Offline printable Bag Tag, Handover Receipt, and Claim Pickup Ticket modal.
 * Generates standards-compliant ISO/IEC 18004 QR SVG offline via src/utils/qrSvg.ts.
 * Zero PII is ever rendered on public bag tags (`intake_tag`).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Printer, ShieldCheck, X } from 'lucide-react';
import { CampusItem, ClaimRecord, ItemIntakeRecord } from '../../types/index.ts';
import { renderQrSvg } from '../../utils/qrSvg.ts';
import { buildItemShareUrl, getSanitizedPublicTitle } from '../../utils/shareLinks.ts';
import {
  formatCategoryLabel,
  formatHandoverMethodLabel,
  formatHoldingLocationHint,
  formatHoldingLocationLabel,
  formatIntakeChannelLabel,
} from '../../utils/labels.ts';
import { ADMIN_ACCENT_TEXT, ADMIN_BTN_PRIMARY, ADMIN_BTN_SECONDARY, ADMIN_CARD, formatWatDateTime, isPointerOutsideDialog } from './adminStyles.ts';

export type PrintableSlipMode = 'intake_tag' | 'handover_receipt' | 'claim_ticket';

interface PrintableSlipModalProps {
  mode: PrintableSlipMode;
  item: CampusItem;
  intake?: ItemIntakeRecord | null;
  claim?: ClaimRecord | null;
  onClose: () => void;
}

const PUBLIC_ORIGIN = 'https://nilefound.ai.studio';

export const PrintableSlipModal: React.FC<PrintableSlipModalProps> = ({
  mode,
  item,
  intake,
  claim,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pointerOutsideRef = useRef(false);
  const [includeShelfBin, setIncludeShelfBin] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // Already open in strict dev double-effect
      }
    }
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  const itemUrl = useMemo(() => buildItemShareUrl(item.id, PUBLIC_ORIGIN), [item.id]);
  const qr = useMemo(() => renderQrSvg(itemUrl, { ecLevel: 'M', quietZone: 2, fgColor: '#1F1B16', bgColor: '#FFFFFF' }), [itemUrl]);
  const qrViewBoxSize = qr.size + 4;

  const safeTitle = useMemo(
    () => getSanitizedPublicTitle({ title: item.title, type: item.type, category: item.category }),
    [item.title, item.type, item.category]
  );

  const headingLabel =
    mode === 'intake_tag'
      ? 'Printable Intake Tag'
      : mode === 'handover_receipt'
        ? 'Handover Release Receipt'
        : 'Claim Pickup Ticket';

  const refLabel = item.refCode || item.id.slice(0, 10).toUpperCase();
  const deskLabel = formatHoldingLocationLabel(item.holdingLocation);
  const deskHint = formatHoldingLocationHint(item.holdingLocation);
  const loggedAtText = formatWatDateTime(intake?.intakeAt || item.createdAt);
  const handedOverAtText = formatWatDateTime(intake?.handedOverAt || new Date().toISOString());

  const plainTextSummary = useMemo(() => {
    if (mode === 'intake_tag') {
      const lines = [
        `NileFound ${item.type === 'found' ? 'FOUND' : 'LOST'} TAG — ${refLabel}`,
        `Item: ${safeTitle}`,
        `Category: ${formatCategoryLabel(item.category)}`,
        `Campus Area: ${item.location}`,
        `Desk: ${deskLabel}`,
        `Logged: ${loggedAtText}`,
        ...(includeShelfBin && intake?.shelfBin ? [`Shelf/Bin (Staff copy): ${intake.shelfBin}`] : []),
        `Link: ${itemUrl}`,
      ];
      return lines.join('\n');
    }
    if (mode === 'handover_receipt') {
      const lines = [
        `NileFound HANDOVER RECEIPT — ${refLabel}`,
        `Item: ${safeTitle}`,
        `Desk: ${deskLabel}`,
        `Released: ${handedOverAtText}`,
        `Verification: ${formatHandoverMethodLabel(intake?.handoverMethod)}`,
        ...(intake?.collectorName ? [`Collector (Staff record): ${intake.collectorName}`] : []),
        ...(intake?.collectorIdRef ? [`ID Ref (Staff record): ${intake.collectorIdRef}`] : []),
        `Status Link: ${itemUrl}`,
      ];
      return lines.join('\n');
    }
    return [
      `NileFound PICKUP TICKET — ${refLabel}`,
      `Item: ${safeTitle}`,
      `Pickup Desk: ${deskLabel}`,
      `Note: ${deskHint}`,
      'Bring your valid Nile University Student or Staff ID card.',
      `Status Link: ${itemUrl}`,
    ].join('\n');
  }, [mode, item, refLabel, safeTitle, deskLabel, deskHint, loggedAtText, handedOverAtText, includeShelfBin, intake, itemUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plainTextSummary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="printable-slip-title"
      aria-describedby="printable-slip-desc"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        const dialog = dialogRef.current;
        pointerOutsideRef.current = dialog ? isPointerOutsideDialog(e, dialog) : false;
      }}
      onPointerUp={(e) => {
        const dialog = dialogRef.current;
        if (dialog && pointerOutsideRef.current && isPointerOutsideDialog(e, dialog)) {
          onClose();
        }
        pointerOutsideRef.current = false;
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-[460px] bg-transparent p-0 backdrop:bg-black/55 print:m-0 print:w-full print:max-w-[82mm] print:backdrop:bg-white"
    >
      <div className={`${ADMIN_CARD} overflow-hidden print:border print:border-black print:rounded-none print:shadow-none print:bg-white print:text-black`}>
        <div className="bg-[#FAF6EF] dark:bg-[#141311] px-5 py-4 border-b border-[#C4BBAF] dark:border-[#3E3931] flex items-center justify-between gap-3 print:hidden">
          <div>
            <h1 id="printable-slip-title" className="font-serif font-bold text-base">
              {headingLabel}
            </h1>
            <p id="printable-slip-desc" className="text-xs text-[#5C554C] dark:text-[#A8A095] mt-0.5">
              Sized for A6 cards or 80mm thermal slips. Works offline.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close printable slip"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[10px] text-[#5C554C] dark:text-[#A8A095] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0F6E6E]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 print:p-3 print:space-y-2.5">
          {mode === 'intake_tag' && intake?.shelfBin && (
            <label className="flex items-center gap-2.5 text-xs font-medium text-[#4A443C] dark:text-[#CEC7BB] bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] px-3 py-2.5 cursor-pointer print:hidden">
              <input
                type="checkbox"
                checked={includeShelfBin}
                onChange={(e) => setIncludeShelfBin(e.target.checked)}
                className="w-4 h-4 accent-[#0F6E6E]"
              />
              <span>
                Include staff-only shelf / bin (<strong className="font-mono">{intake.shelfBin}</strong>) — desk copy only
              </span>
            </label>
          )}

          {/* Printable slip card */}
          <div className="bg-white text-[#1F1B16] border-2 border-dashed border-[#857C70] rounded-[10px] p-4 space-y-3 print:border-solid print:border print:border-black print:rounded-none print:p-2.5">
            <div className="flex items-start justify-between gap-3 border-b border-[#C4BBAF] pb-3 print:border-black">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#0F6E6E] print:text-black flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>NileFound Campus Desk</span>
                </p>
                <p className="font-serif font-bold text-lg tracking-tight leading-tight mt-0.5">{refLabel}</p>
              </div>
              <span
                className={`text-xs font-mono font-bold uppercase px-2.5 py-1 rounded-[6px] border ${
                  mode === 'handover_receipt'
                    ? 'bg-[#E7F3F3] text-[#0F6E6E] border-[#0F6E6E]/40'
                    : item.type === 'found'
                      ? 'bg-[#EDF7F1] text-[#1B5633] border-[#2F7D4F]/40'
                      : 'bg-[#FEF7E9] text-[#7A5000] border-[#E8A317]/50'
                } print:bg-white print:text-black print:border-black`}
              >
                {mode === 'handover_receipt' ? 'RELEASED' : mode === 'claim_ticket' ? 'PICKUP' : item.type.toUpperCase()}
              </span>
            </div>

            <div className="grid grid-cols-[1fr_auto] gap-3 items-center">
              <div className="space-y-1.5 text-xs min-w-0">
                <p className="font-serif font-bold text-sm leading-snug break-words">{safeTitle}</p>
                <p>
                  <span className="text-[#5C554C] print:text-black">Category:</span>{' '}
                  <strong>{formatCategoryLabel(item.category)}</strong>
                </p>
                <p>
                  <span className="text-[#5C554C] print:text-black">Area:</span>{' '}
                  <strong>{item.location}</strong>
                </p>
                <p>
                  <span className="text-[#5C554C] print:text-black">Desk:</span>{' '}
                  <strong>{deskLabel}</strong>
                </p>
                {mode === 'intake_tag' && item.intakeChannel && item.intakeChannel !== 'student_post' && (
                  <p>
                    <span className="text-[#5C554C] print:text-black">Channel:</span>{' '}
                    <span>{formatIntakeChannelLabel(item.intakeChannel)}</span>
                  </p>
                )}
                <p>
                  <span className="text-[#5C554C] print:text-black">
                    {mode === 'handover_receipt' ? 'Released:' : 'Logged:'}
                  </span>{' '}
                  <span>{mode === 'handover_receipt' ? handedOverAtText : loggedAtText}</span>
                </p>
                {mode === 'intake_tag' && includeShelfBin && intake?.shelfBin && (
                  <p className="font-mono font-bold text-[#0F6E6E] print:text-black bg-[#E7F3F3] print:bg-white px-2 py-1 rounded border border-[#0F6E6E]/30 print:border-black">
                    BIN: {intake.shelfBin} (Staff copy only)
                  </p>
                )}
              </div>

              <div className="shrink-0 text-center">
                <div className="w-[88px] h-[88px] border border-[#C4BBAF] print:border-black p-1 bg-white rounded-[6px] mx-auto">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox={`0 0 ${qrViewBoxSize} ${qrViewBoxSize}`}
                    className="w-full h-full"
                    shapeRendering="crispEdges"
                    role="img"
                    aria-label={`QR code linking to NileFound item ${refLabel}`}
                  >
                    <rect width={qrViewBoxSize} height={qrViewBoxSize} fill="#FFFFFF" />
                    <path d={qr.path} fill="#1F1B16" />
                  </svg>
                </div>
                <span className="text-xs text-[#5C554C] print:text-black block mt-1">Scan status</span>
              </div>
            </div>

            {mode === 'handover_receipt' && (
              <div className="border-t border-[#C4BBAF] print:border-black pt-2.5 space-y-1.5 text-xs">
                <p>
                  <span className="text-[#5C554C] print:text-black">Verified via:</span>{' '}
                  <strong>{formatHandoverMethodLabel(intake?.handoverMethod)}</strong>
                </p>
                {intake?.collectorName && (
                  <p>
                    <span className="text-[#5C554C] print:text-black">Collected by (staff copy):</span>{' '}
                    <strong>{intake.collectorName}</strong>
                  </p>
                )}
                {intake?.collectorIdRef && (
                  <p>
                    <span className="text-[#5C554C] print:text-black">ID Reference:</span>{' '}
                    <strong className="font-mono">{intake.collectorIdRef}</strong>
                  </p>
                )}
                <div className="grid grid-cols-2 gap-4 pt-5 text-xs text-[#5C554C] print:text-black">
                  <div className="border-t border-[#857C70] print:border-black pt-1">Officer Signature</div>
                  <div className="border-t border-[#857C70] print:border-black pt-1">Collector Signature</div>
                </div>
              </div>
            )}

            {mode === 'claim_ticket' && (
              <div className="border-t border-[#C4BBAF] print:border-black pt-2.5 space-y-1 text-xs">
                {claim?.status === 'approved' && (
                  <p className="font-semibold text-[#1B5633] print:text-black">Claim verified — ready for pickup.</p>
                )}
                <p>{deskHint}</p>
                <p className="font-semibold">Bring your valid Nile University Student or Staff ID card.</p>
              </div>
            )}

            {mode === 'intake_tag' && (
              <p className="border-t border-[#C4BBAF] print:border-black pt-2 text-xs text-[#5C554C] print:text-black">
                Zero personal contact info printed on this tag. Scan QR or visit NileFound with your @nileuniversity.edu.ng email.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 print:hidden">
            <button
              type="button"
              autoFocus
              onClick={() => window.print()}
              className={`${ADMIN_BTN_PRIMARY} flex-1`}
            >
              <Printer className="w-4 h-4" />
              <span>Print Slip</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className={`${ADMIN_BTN_SECONDARY} flex-1`}
            >
              {copied ? <Check className={`w-4 h-4 ${ADMIN_ACCENT_TEXT}`} /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied' : 'Copy Text Summary'}</span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
};
