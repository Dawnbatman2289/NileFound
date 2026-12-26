import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import { CampusItem } from '../types/index.ts';
import { formatDateDDMMYYYY } from '../utils/dateFormatter.ts';
import { isValidDisplayImageUrl } from '../utils/imageCompressor.ts';
import { shouldCloseBackdropClick, trapFocusOnTab } from '../utils/modalFocus.ts';
import { ShareItemButtons } from './ShareItemButtons.tsx';

interface FeedDetailModalProps {
  detailItem: CampusItem;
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
  const onCloseRef = useRef(onClose);
  const [imgFailed, setImgFailed] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);

  const galleryUrls = useMemo(() => {
    if (detailItem.category === 'student_id') return [];
    const fromItem = (detailItem.imageUrls ?? []).filter((u) => isValidDisplayImageUrl(u));
    if (fromItem.length > 0) return fromItem.slice(0, 3);
    const fromFetched = (detailPhotoUrls ?? []).filter((u) => isValidDisplayImageUrl(u));
    if (fromFetched.length > 0) return fromFetched.slice(0, 3);
    if (detailPhotoUrl && isValidDisplayImageUrl(detailPhotoUrl)) return [detailPhotoUrl];
    return [];
  }, [detailItem.category, detailItem.imageUrls, detailPhotoUrls, detailPhotoUrl]);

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

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-5 overflow-y-auto modal-backdrop-enter"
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
        className="w-full max-w-lg bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] shadow-xl overflow-hidden flex flex-col max-h-[90dvh] outline-none modal-panel-enter"
      >
        <div className="bg-[#FAF6EF] dark:bg-[#141311] px-5 py-4 border-b border-[#C4BBAF] dark:border-[#3E3931] flex items-center justify-between gap-3">
          <h3 id="feed-detail-title" className="font-serif font-bold text-base truncate">
            {detailItem.type === 'found' && detailItem.category === 'student_id' ? 'A student ID card was found' : detailItem.title}
          </h3>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-[#5C554C] dark:text-[#A8A095] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] cursor-pointer"
            aria-label="Close item details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-sm">
          {detailItem.category === 'student_id' ? null : lowDataMode ? (
            <div className="bg-[#E7F3F3] dark:bg-[#0D2D2D] border border-[#0F6E6E]/25 text-[#0F6E6E] dark:text-[#199595] rounded-[10px] p-3 text-sm">
              Low-Data mode is enabled. Full photos are skipped to save mobile data.
            </div>
          ) : isLoadingDetailPhoto && galleryUrls.length === 0 ? (
            <div
              role="status"
              aria-live="polite"
              className="h-56 rounded-[10px] bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] p-4 flex flex-col justify-between animate-pulse"
            >
              <div className="h-36 rounded-[8px] bg-[#EAE3D7] dark:bg-[#28241F]" />
              <div className="flex items-center justify-between gap-3">
                <div className="h-3 w-32 rounded bg-[#EAE3D7] dark:bg-[#28241F]" />
                <div className="h-3 w-12 rounded bg-[#EAE3D7] dark:bg-[#28241F]" />
              </div>
              <span className="sr-only">Loading full-resolution photo</span>
            </div>
          ) : hasValidPhoto && activePhotoUrl ? (
            <div className="space-y-1">
              <div className="relative rounded-[10px] overflow-hidden bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931]">
                <img
                  src={activePhotoUrl}
                  alt={`${detailItem.title}${galleryUrls.length > 1 ? ` (photo ${safeIndex + 1} of ${galleryUrls.length})` : ''}`}
                  loading="lazy"
                  decoding="async"
                  className="w-full max-h-96 object-contain mx-auto"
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
                      className="absolute left-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-black/60 text-white hover:bg-black/80 flex items-center justify-center cursor-pointer"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next photo"
                      onClick={() => setPhotoIndex((prev) => (prev + 1) % galleryUrls.length)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-black/60 text-white hover:bg-black/80 flex items-center justify-center cursor-pointer"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                    <span className="absolute bottom-2 right-2 px-2.5 py-0.5 rounded-full bg-black/65 text-white text-xs font-semibold">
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
                            ? 'w-6 bg-[#0F6E6E] dark:bg-[#199595]'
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
            {detailItem.type === 'found' && detailItem.category === 'student_id'
              ? `Found in the vicinity of ${detailItem.location}. Handed to campus security for safekeeping.`
              : detailItem.description}
          </p>

          <div className="text-xs text-[#5C554C] dark:text-[#A8A095] space-y-1 pt-2 border-t border-[#C4BBAF] dark:border-[#3E3931]">
            <p>Location: {detailItem.location}{detailItem.locationDetails ? ` - ${detailItem.locationDetails}` : ''}</p>
            <p>Date: {formatDateDDMMYYYY(detailItem.dateLostOrFound)}</p>
          </div>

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
                  Your claim status: <strong className="capitalize text-[#0F6E6E] dark:text-[#199595]">{existingClaimStatus}</strong>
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
