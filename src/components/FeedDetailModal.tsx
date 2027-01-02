/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Item detail modal with eager/high-priority photo, CLS-safe aspect container,
 * aria-live carousel indicator, touch swipe gesture, neutral desk labels, and match count.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight, Sparkles, Building2 } from 'lucide-react';
import { CampusItem } from '../types/index.ts';
import { formatDateDDMMYYYY, formatRelativeTime } from '../utils/dateFormatter.ts';
import { isValidDisplayImageUrl } from '../utils/imageCompressor.ts';
import {
  formatCategoryLabel,
  formatHoldingLocationHint,
  formatHoldingLocationLabel,
  formatItemStatusLabel,
} from '../utils/labels.ts';
import { findMatchingItems } from '../utils/matching.ts';
import { shouldCloseBackdropClick, trapFocusOnTab } from '../utils/modalFocus.ts';
import { CategoryIcon } from './CategoryIcon.tsx';
import { ShareItemButtons } from './ShareItemButtons.tsx';

interface FeedDetailModalProps {
  detailItem: CampusItem;
  allItems?: CampusItem[];
  lowDataMode: boolean;
  detailPhotoUrl: string | null;
  detailPhotoUrls?: string[];
  isLoadingDetailPhoto: boolean;
  detailPhotoError: string | null;
  canClaim?: boolean;
  existingClaimStatus?: 'pending' | 'approved' | 'rejected' | null;
  canResubmitClaim?: boolean;
  onClaimItem?: (item: CampusItem) => void;
  onClose: () => void;
}

export const FeedDetailModal: React.FC<FeedDetailModalProps> = ({
  detailItem,
  allItems = [],
  lowDataMode,
  detailPhotoUrl,
  detailPhotoUrls,
  isLoadingDetailPhoto,
  detailPhotoError,
  canClaim = false,
  existingClaimStatus = null,
  canResubmitClaim = false,
  onClaimItem,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const touchStartXRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  const [imgFailed, setImgFailed] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);

  const isFoundIdCard = detailItem.type === 'found' && detailItem.category === 'student_id';

  const galleryUrls = useMemo(() => {
    if (detailItem.category === 'student_id') return [];
    const fromItem = (detailItem.imageUrls ?? []).filter((u) => isValidDisplayImageUrl(u));
    if (fromItem.length > 0) return fromItem.slice(0, 3);
    const fromFetched = (detailPhotoUrls ?? []).filter((u) => isValidDisplayImageUrl(u));
    if (fromFetched.length > 0) return fromFetched.slice(0, 3);
    if (detailPhotoUrl && isValidDisplayImageUrl(detailPhotoUrl)) return [detailPhotoUrl];
    return [];
  }, [detailItem.category, detailItem.imageUrls, detailPhotoUrls, detailPhotoUrl]);

  const possibleMatches = useMemo(() => {
    if (allItems.length === 0 || detailItem.status !== 'open') return [];
    return findMatchingItems(detailItem, allItems, { limit: 3 });
  }, [detailItem, allItems]);

  const galleryCountRef = useRef(galleryUrls.length);
  useEffect(() => {
    galleryCountRef.current = galleryUrls.length;
  }, [galleryUrls.length]);

  const safeIndex = galleryUrls.length > 0 ? Math.min(photoIndex, galleryUrls.length - 1) : 0;
  const activePhotoUrl = galleryUrls[safeIndex] || null;

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    setPhotoIndex(0);
    setImgFailed(false);
  }, [detailItem.id]);

  useEffect(() => {
    setImgFailed(false);
  }, [activePhotoUrl]);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => dialogRef.current?.focus(), 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (galleryCountRef.current > 1 && e.key === 'ArrowLeft') {
        e.preventDefault();
        setPhotoIndex((prev) => (prev - 1 + galleryCountRef.current) % galleryCountRef.current);
        return;
      }
      if (galleryCountRef.current > 1 && e.key === 'ArrowRight') {
        e.preventDefault();
        setPhotoIndex((prev) => (prev + 1) % galleryCountRef.current);
        return;
      }
      trapFocusOnTab(e, dialogRef.current);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus?.();
    };
  }, [detailItem.id]);

  const hasValidPhoto = Boolean(activePhotoUrl && !imgFailed && isValidDisplayImageUrl(activePhotoUrl));

  const handleTouchStart = (e: React.TouchEvent) => {
    if (galleryUrls.length < 2) return;
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (galleryUrls.length < 2 || touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX;
    if (typeof endX !== 'number') return;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) < 45) return;
    if (delta < 0) {
      setPhotoIndex((prev) => (prev + 1) % galleryUrls.length);
    } else {
      setPhotoIndex((prev) => (prev - 1 + galleryUrls.length) % galleryUrls.length);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-5 overflow-y-auto modal-backdrop-enter"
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
        aria-labelledby="feed-detail-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] rounded-t-[16px] sm:rounded-[12px] border border-b-0 sm:border-b border-[#C4BBAF] dark:border-[#3E3931] shadow-xl overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[90dvh] outline-none modal-panel-enter"
      >
        <div className="bg-[#FAF6EF] dark:bg-[#141311] px-4 py-3 sm:px-5 sm:py-3.5 border-b border-[#C4BBAF] dark:border-[#3E3931] flex items-start justify-between gap-3">
          <h2 id="feed-detail-title" className="font-serif font-bold text-base leading-snug line-clamp-2 pt-1.5">
            {isFoundIdCard ? 'A student ID card was found' : detailItem.title}
          </h2>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            className="p-2 min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center text-[#5C554C] dark:text-[#A8A095] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] cursor-pointer rounded-[10px]"
            aria-label="Close item details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto text-sm">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-[#4A443C] dark:text-[#CEC7BB]">
            <span className={detailItem.type === 'found' ? 'stamp-found' : 'stamp-lost'}>
              {detailItem.type === 'found' ? 'Found' : 'Lost'}
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-[#1F1B16] dark:text-[#F5F1EA]">
              <CategoryIcon category={detailItem.category} className="w-3.5 h-3.5 text-[var(--color-accent-ink)]" />
              <span>{formatCategoryLabel(detailItem.category)}</span>
            </span>
            <span aria-hidden="true" className="text-[#857C70]">·</span>
            <span className="font-medium">
              {formatItemStatusLabel(detailItem.status)}
            </span>
            {detailItem.refCode && (
              <>
                <span aria-hidden="true" className="text-[#857C70]">·</span>
                <span className="font-mono text-[#5C554C] dark:text-[#A8A095]">
                  {detailItem.refCode}
                </span>
              </>
            )}
          </div>

          {detailItem.category === 'student_id' ? null : lowDataMode ? (
            <div className="bg-[#E7F3F3] dark:bg-[#0D2D2D] border border-[#0F6E6E]/25 text-[var(--color-accent-ink)] rounded-[10px] p-3 text-sm">
              Low-Data mode is enabled. Full photos are skipped to save mobile data.
            </div>
          ) : isLoadingDetailPhoto && galleryUrls.length === 0 ? (
            <div
              role="status"
              aria-live="polite"
              className="aspect-[4/3] max-h-96 w-full rounded-[10px] bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] p-4 flex flex-col justify-between animate-pulse"
            >
              <div className="flex-1 rounded-[8px] bg-[#EAE3D7] dark:bg-[#28241F]" />
              <span className="sr-only">Loading full-resolution photo</span>
            </div>
          ) : hasValidPhoto && activePhotoUrl ? (
            <div className="space-y-1">
              <div
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                className="relative aspect-[4/3] max-h-96 w-full rounded-[10px] overflow-hidden bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] flex items-center justify-center"
              >
                <img
                  src={activePhotoUrl}
                  alt={`${detailItem.title}${galleryUrls.length > 1 ? ` (photo ${safeIndex + 1} of ${galleryUrls.length})` : ''}`}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  width={800}
                  height={600}
                  className="w-full h-full object-contain"
                  onLoad={(e) => {
                    if (e.currentTarget.naturalWidth === 0) setImgFailed(true);
                  }}
                  onError={() => setImgFailed(true)}
                />
                {galleryUrls.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Previous photo"
                      onClick={() => setPhotoIndex((prev) => (prev - 1 + galleryUrls.length) % galleryUrls.length)}
                      className="absolute left-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-black/65 text-white hover:bg-black/85 flex items-center justify-center cursor-pointer"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next photo"
                      onClick={() => setPhotoIndex((prev) => (prev + 1) % galleryUrls.length)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-black/65 text-white hover:bg-black/85 flex items-center justify-center cursor-pointer"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                    <span
                      aria-live="polite"
                      className="absolute bottom-2 right-2 px-2.5 py-0.5 rounded-full bg-black/70 text-white text-xs font-semibold"
                    >
                      <span className="sr-only">Photo </span>
                      {safeIndex + 1} / {galleryUrls.length}
                    </span>
                  </>
                )}
              </div>
              {galleryUrls.length > 1 && (
                <div className="flex items-center justify-center gap-0.5" role="group" aria-label="Photo selector">
                  {galleryUrls.map((url, idx) => (
                    <button
                      key={`${idx}-${url.slice(0, 32)}`}
                      type="button"
                      aria-label={`Show photo ${idx + 1}`}
                      aria-pressed={idx === safeIndex}
                      onClick={() => setPhotoIndex(idx)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
                    >
                      <span
                        className={`block h-2.5 rounded-full transition-all ${
                          idx === safeIndex
                            ? 'w-6 bg-[#0F6E6E] dark:bg-[#3BB5B5]'
                            : 'w-2.5 bg-[#C4BBAF] dark:bg-[#3E3931]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {detailPhotoError && (
            <p role="alert" className="text-xs text-[#9B1C1C] dark:text-[#F87171]">{detailPhotoError}</p>
          )}

          <p className="text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed whitespace-pre-wrap">
            {isFoundIdCard
              ? `Found in the vicinity of ${detailItem.location}. Handed to campus security for safekeeping.`
              : detailItem.description}
          </p>

          {(detailItem.brand || detailItem.color) && !isFoundIdCard && (
            <div className="flex flex-wrap gap-2 text-xs">
              {detailItem.brand && (
                <span className="px-2.5 py-1 rounded-[8px] bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931]">
                  Brand: <strong>{detailItem.brand}</strong>
                </span>
              )}
              {detailItem.color && (
                <span className="px-2.5 py-1 rounded-[8px] bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931]">
                  Color: <strong>{detailItem.color}</strong>
                </span>
              )}
            </div>
          )}

          <div className="text-xs text-[#5C554C] dark:text-[#A8A095] space-y-1.5 pt-2 border-t border-[#C4BBAF] dark:border-[#3E3931]">
            <p>Location: <strong className="text-[#1F1B16] dark:text-[#F5F1EA]">{detailItem.location}</strong>{detailItem.locationDetails ? ` - ${detailItem.locationDetails}` : ''}</p>
            <p>Date: {formatDateDDMMYYYY(detailItem.dateLostOrFound)} · Posted {formatRelativeTime(detailItem.createdAt)}</p>
            {detailItem.type === 'found' && (
              <div className="flex items-start gap-1.5 pt-1 text-[#4A443C] dark:text-[#CEC7BB]">
                <Building2 className="w-4 h-4 text-[var(--color-accent-ink)] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <span className="font-semibold text-[#1F1B16] dark:text-[#F5F1EA]">
                    {formatHoldingLocationLabel(isFoundIdCard ? 'security_main_gate' : detailItem.holdingLocation)}
                  </span>
                  <span className="block text-xs text-[#5C554C] dark:text-[#A8A095]">
                    {formatHoldingLocationHint(isFoundIdCard ? 'security_main_gate' : detailItem.holdingLocation)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {possibleMatches.length > 0 && (
            <div className="rounded-[10px] border border-[#E8A317]/40 bg-[#FEF7E9] dark:bg-[#2B210A] p-3 space-y-1.5">
              <p className="text-xs font-semibold text-[#7A5000] dark:text-[#F9CF7C] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{possibleMatches.length} possible matching {detailItem.type === 'found' ? 'lost' : 'found'} notice{possibleMatches.length > 1 ? 's' : ''}</span>
              </p>
              <ul className="space-y-1 text-xs text-[#4A443C] dark:text-[#CEC7BB]">
                {possibleMatches.map((m) => (
                  <li key={m.item.id} className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">
                      {m.item.type === 'found' && m.item.category === 'student_id' ? 'A student ID card was found' : m.item.title} · {m.item.location}
                    </span>
                    <span className="shrink-0 font-mono text-[#7A5000] dark:text-[#F9CF7C]">{m.result.score}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {onClaimItem && (canClaim || canResubmitClaim || existingClaimStatus) && (
            <div className="pt-2 border-t border-[#C4BBAF] dark:border-[#3E3931] flex flex-wrap items-center justify-between gap-2">
              {canClaim ? (
                <button
                  type="button"
                  onClick={() => onClaimItem(detailItem)}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold cursor-pointer btn-campus"
                >
                  Claim This Item
                </button>
              ) : canResubmitClaim ? (
                <button
                  type="button"
                  onClick={() => onClaimItem(detailItem)}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold cursor-pointer btn-campus"
                >
                  Resubmit Claim Answer
                </button>
              ) : existingClaimStatus ? (
                <span className="text-xs font-medium text-[#4A443C] dark:text-[#CEC7BB]">
                  Your claim status: <strong className="capitalize text-[var(--color-accent-ink)]">{existingClaimStatus}</strong>
                </span>
              ) : null}
            </div>
          )}

          <div className="pt-2 border-t border-[#C4BBAF] dark:border-[#3E3931]">
            <ShareItemButtons item={detailItem} />
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
