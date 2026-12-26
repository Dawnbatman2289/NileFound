import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, CheckCircle, ChevronLeft, ChevronRight, Clock, Mail, MapPin, MessageSquare, ShieldCheck, Tag, Trash2, User as UserIcon, X } from 'lucide-react';
import { CampusItem, ClaimRecord } from '../../types/index.ts';
import { formatDateDDMMYYYY } from '../../utils/dateFormatter.ts';
import { isValidDisplayImageUrl } from '../../utils/imageCompressor.ts';
import { shouldCloseBackdropClick } from '../../utils/modalFocus.ts';
import type { ItemPrivateDetails } from '../../services/firestore/helpers.ts';
import { canStaffModerateItem } from '../../utils/admin.ts';
import { reportError } from '../ErrorBoundary.tsx';
import { ADMIN_CARD } from './adminStyles.ts';

interface ItemDetailModalProps {
  selectedItem: CampusItem;
  claims: ClaimRecord[];
  isAdmin: boolean;
  isDemoMode?: boolean;
  lowDataMode: boolean;
  selectedItemPhoto: string | null;
  selectedItemPhotos?: string[];
  isLoadingItemPhoto: boolean;
  privateDetails: ItemPrivateDetails;
  isLoadingPrivate: boolean;
  dialogRef: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onUpdateSelectedItem: (updated: CampusItem) => void;
  onRequestDelete: (item: CampusItem) => void;
  onFetchClaimPrivateDetails?: (itemId: string, claimId: string) => Promise<void>;
  onApproveClaim: (claimId: string, itemId: string) => Promise<boolean> | void;
  onRejectClaim: (claimId: string) => Promise<boolean> | void;
  onUpdateItemStatus: (itemId: string, status: CampusItem['status']) => Promise<boolean> | void;
  onOpenClaimChat?: (claim: ClaimRecord, item: CampusItem) => void;
  unreadChatClaimIds?: Set<string>;
  onSuccessNotice: (msg: string) => void;
  onErrorNotice: (msg: string) => void;
  onRefreshAudit: () => void;
}

export const ItemDetailModal: React.FC<ItemDetailModalProps> = ({
  selectedItem,
  claims,
  isAdmin,
  isDemoMode = false,
  lowDataMode,
  selectedItemPhoto,
  selectedItemPhotos,
  isLoadingItemPhoto,
  privateDetails,
  isLoadingPrivate,
  dialogRef,
  onClose,
  onUpdateSelectedItem,
  onRequestDelete,
  onFetchClaimPrivateDetails,
  onApproveClaim,
  onRejectClaim,
  onUpdateItemStatus,
  onOpenClaimChat,
  unreadChatClaimIds,
  onSuccessNotice,
  onErrorNotice,
  onRefreshAudit,
}) => {
  const [loadingClaimId, setLoadingClaimId] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const pointerDownOnBackdropRef = useRef(false);
  const itemClaims = claims.filter((c) => c.itemId === selectedItem.id);
  const canModerate = canStaffModerateItem(isAdmin, selectedItem.holdingLocation);

  const galleryUrls = useMemo(() => {
    if (selectedItem.category === 'student_id') return [];
    const fromItem = (selectedItem.imageUrls ?? []).filter((u) => isValidDisplayImageUrl(u));
    if (fromItem.length > 0) return fromItem.slice(0, 3);
    const fromFetched = (selectedItemPhotos ?? []).filter((u) => isValidDisplayImageUrl(u));
    if (fromFetched.length > 0) return fromFetched.slice(0, 3);
    if (selectedItemPhoto && isValidDisplayImageUrl(selectedItemPhoto)) return [selectedItemPhoto];
    return [];
  }, [selectedItem.category, selectedItem.imageUrls, selectedItemPhotos, selectedItemPhoto]);

  const safeIndex = galleryUrls.length > 0 ? Math.min(photoIndex, galleryUrls.length - 1) : 0;
  const activePhotoUrl = galleryUrls[safeIndex] || null;

  useEffect(() => {
    setPhotoIndex(0);
    setImgFailed(false);
  }, [selectedItem.id]);

  useEffect(() => {
    setImgFailed(false);
  }, [activePhotoUrl]);

  const hasValidPhoto = Boolean(
    activePhotoUrl &&
    !imgFailed &&
    isValidDisplayImageUrl(activePhotoUrl)
  );

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/55 overflow-y-auto modal-backdrop-enter"
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const shouldClose = shouldCloseBackdropClick(e, pointerDownOnBackdropRef.current);
        pointerDownOnBackdropRef.current = false;
        if (shouldClose) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-item-modal-title"
        className={`w-full max-w-[672px] shadow-xl max-h-[90dvh] overflow-hidden flex flex-col min-w-0 outline-none modal-panel-enter ${ADMIN_CARD}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#FAF6EF] dark:bg-[#141311] px-5 sm:px-6 py-4 border-b border-[#C4BBAF] dark:border-[#3E3931] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={selectedItem.type === 'found' ? 'stamp-found' : 'stamp-lost'}>{selectedItem.type}</span>
            <h3 id="admin-item-modal-title" className="font-serif font-bold text-base truncate">{selectedItem.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#5C554C] dark:text-[#A8A095] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[10px] cursor-pointer"
            aria-label="Close item details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 min-h-0 flex-1 overflow-y-auto text-sm">
          {selectedItem.category === 'student_id' ? null : lowDataMode ? (
            <div className="bg-[#E7F3F3] dark:bg-[#0D2D2D] border border-[#0F6E6E]/25 text-[#0F6E6E] dark:text-[#199595] rounded-[10px] p-3 text-sm">
              Low-Data mode active. Full photo download skipped.
            </div>
          ) : isLoadingItemPhoto && galleryUrls.length === 0 ? (
            <div
              role="status"
              aria-live="polite"
              className="h-44 rounded-[10px] bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] p-4 flex flex-col justify-between animate-pulse"
            >
              <div className="h-28 rounded-[8px] bg-[#EAE3D7] dark:bg-[#28241F]" />
              <div className="h-3 w-28 rounded bg-[#EAE3D7] dark:bg-[#28241F]" />
              <span className="sr-only">Loading full-resolution photo</span>
            </div>
          ) : hasValidPhoto && activePhotoUrl ? (
            <div className="relative rounded-[10px] overflow-hidden bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931]">
              <img
                src={activePhotoUrl}
                alt={`${selectedItem.title}${galleryUrls.length > 1 ? ` (photo ${safeIndex + 1} of ${galleryUrls.length})` : ''}`}
                className="w-full max-h-96 object-contain mx-auto"
                loading="lazy"
                decoding="async"
                width={640}
                height={360}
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
          ) : null}

          <div className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-4 space-y-1.5">
            <span className="text-xs font-medium uppercase text-[#5C554C] dark:text-[#A8A095]">Full Description</span>
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{selectedItem.description}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { icon: Tag, label: 'Category', value: selectedItem.category },
              { icon: MapPin, label: 'Campus Location', value: selectedItem.location },
              { icon: Calendar, label: 'Date Lost / Found', value: formatDateDDMMYYYY(selectedItem.dateLostOrFound) },
              { icon: ShieldCheck, label: 'Held-At Location', value: selectedItem.holdingLocation },
            ].map(({ icon: Icon, label, value }) => (
              <div key={label} className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-3.5 space-y-1">
                <span className="text-xs uppercase text-[#5C554C] dark:text-[#A8A095] flex items-center gap-1 font-medium">
                  <Icon className="w-3.5 h-3.5 text-[#0F6E6E] dark:text-[#199595]" /> {label}
                </span>
                <p className="font-semibold">{value}</p>
              </div>
            ))}
            <div className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-3.5 space-y-1">
              <span className="text-xs uppercase text-[#5C554C] dark:text-[#A8A095] font-medium">Status</span>
              <p className="font-semibold text-[#0F6E6E] dark:text-[#199595] uppercase">{selectedItem.status}</p>
            </div>
            <div className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-3.5 space-y-1">
              <span className="text-xs uppercase text-[#5C554C] dark:text-[#A8A095] flex items-center gap-1 font-medium">
                <Clock className="w-3.5 h-3.5 text-[#0F6E6E] dark:text-[#199595]" /> Created Time
              </span>
              <p className="font-mono text-xs">{new Date(selectedItem.createdAt).toLocaleString('en-GB')}</p>
            </div>
          </div>

          <div className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#0F6E6E]/35 rounded-[10px] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-[#0F6E6E] dark:text-[#199595]">
                Staff-Only Reporter &amp; Verification Details
              </span>
              {isLoadingPrivate && <span className="text-xs text-[#5C554C] dark:text-[#A8A095]">Loading...</span>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <span className="text-xs text-[#5C554C] dark:text-[#A8A095] flex items-center gap-1"><UserIcon className="w-3.5 h-3.5" /> Reporter Name</span>
                <p className="font-semibold mt-0.5">{privateDetails.authorName || 'Not recorded'}</p>
              </div>
              <div>
                <span className="text-xs text-[#5C554C] dark:text-[#A8A095] flex items-center gap-1"><Mail className="w-3.5 h-3.5" /> Reporter Email</span>
                <p className="font-mono text-xs mt-0.5 break-all">{privateDetails.authorEmail || 'Not recorded'}</p>
              </div>
            </div>
            {selectedItem.verificationQuestion && (
              <div className="pt-2 border-t border-[#C4BBAF] dark:border-[#3E3931] space-y-1">
                <p className="text-[#4A443C] dark:text-[#CEC7BB]">
                  <strong className="text-[#1F1B16] dark:text-[#F5F1EA]">Verification Question:</strong> {selectedItem.verificationQuestion}
                </p>
                <p className="text-[#0F6E6E] dark:text-[#199595]">
                  <strong>Expected Answer:</strong>{' '}
                  {privateDetails.expectedAnswer || (canModerate ? 'Not recorded' : 'Restricted to finder or Admin')}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <h4 className="font-serif font-bold text-sm">Ownership Claims ({itemClaims.length})</h4>
            {itemClaims.length === 0 ? (
              <p className="text-[#5C554C] dark:text-[#A8A095] bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-3.5">
                No claims submitted for this item yet.
              </p>
            ) : (
              itemClaims.map((claim) => (
                <div key={claim.id} className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <span className="font-semibold">{claim.claimantName}</span>
                      {claim.claimantEmail && <span className="text-[#5C554C] dark:text-[#A8A095] ml-2 font-mono text-xs">({claim.claimantEmail})</span>}
                    </div>
                    <span className="text-xs font-semibold uppercase px-2 py-0.5 rounded-[10px] bg-white dark:bg-[#1E1C18] border border-[#C4BBAF] dark:border-[#3E3931] text-[#0F6E6E] dark:text-[#199595]">
                      {claim.status}
                    </span>
                  </div>
                  {claim.privateLoaded || isDemoMode ? (
                    <p className="text-[#4A443C] dark:text-[#CEC7BB]">
                      <strong className="text-[#1F1B16] dark:text-[#F5F1EA]">Submitted Answer:</strong> {claim.submittedAnswer || 'None provided'}
                    </p>
                  ) : onFetchClaimPrivateDetails ? (
                    <button
                      type="button"
                      disabled={loadingClaimId === claim.id}
                      onClick={async () => {
                        setLoadingClaimId(claim.id);
                        try {
                          await onFetchClaimPrivateDetails(selectedItem.id, claim.id);
                        } catch (err) {
                          reportError('Load claimant private details failed', err);
                          onErrorNotice('Could not load claimant contact details.');
                        } finally {
                          setLoadingClaimId(null);
                        }
                      }}
                      className="min-h-[44px] px-3 rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#1E1C18] text-xs font-medium text-[#0F6E6E] dark:text-[#199595] cursor-pointer"
                    >
                      {loadingClaimId === claim.id ? 'Loading details…' : 'Inspect Claimant & Answer'}
                    </button>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {onOpenClaimChat && (isAdmin || selectedItem.holdingLocation !== 'finder_holding') && claim.status !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => onOpenClaimChat(claim, selectedItem)}
                        className="bg-white dark:bg-[#28241F] hover:bg-[#FAF6EF] text-[#0F6E6E] dark:text-[#199595] border border-[#0F6E6E]/40 font-medium px-3 py-2 min-h-[44px] rounded-[10px] text-sm inline-flex items-center gap-1.5 cursor-pointer btn-campus"
                      >
                        <MessageSquare className="w-4 h-4" />
                        <span>Handover Chat</span>
                        {unreadChatClaimIds?.has(claim.id) && (
                          <span className="bg-[#0F6E6E] text-white text-xs font-bold px-1.5 py-0.5 rounded-[6px] uppercase">
                            New
                          </span>
                        )}
                      </button>
                    )}
                    {claim.status === 'pending' &&
                      (canModerate ? (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await onApproveClaim(claim.id, selectedItem.id);
                              if (ok === false) return onErrorNotice('Could not approve claim. Check permissions and try again.');
                              onSuccessNotice(`Verified claim for ${selectedItem.title}.`);
                              onRefreshAudit();
                            }}
                            className="bg-[#0F6E6E] hover:bg-[#0C5656] text-white font-medium px-3 py-2 min-h-[44px] rounded-[10px] text-sm cursor-pointer btn-campus shadow-xs"
                          >
                            Approve for Handover
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await onRejectClaim(claim.id);
                              if (ok === false) return onErrorNotice('Could not reject claim. Check permissions and try again.');
                              onSuccessNotice('Rejected claim.');
                              onRefreshAudit();
                            }}
                            className="bg-white dark:bg-[#28241F] hover:bg-[#FAF6EF] text-[#9B1C1C] dark:text-[#F87171] border border-[#F87171]/50 font-medium px-3 py-2 min-h-[44px] rounded-[10px] text-sm cursor-pointer btn-campus"
                          >
                            Reject
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-[#5C554C] dark:text-[#A8A095]">
                          Held by finder. Moderated by finder or Admin.
                        </span>
                      ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-[#FAF6EF] dark:bg-[#141311] px-5 sm:px-6 py-4 border-t border-[#C4BBAF] dark:border-[#3E3931] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={async () => {
              const ok = await onUpdateItemStatus(selectedItem.id, 'returned');
              if (ok === false) return onErrorNotice('Could not confirm handover. Check permissions and try again.');
              onUpdateSelectedItem({ ...selectedItem, status: 'returned' });
              onSuccessNotice(`Confirmed handover and marked "${selectedItem.title}" as Returned.`);
              onRefreshAudit();
            }}
            disabled={
              selectedItem.status === 'returned' ||
              (!isAdmin && (selectedItem.holdingLocation === 'finder_holding' || selectedItem.status !== 'verified'))
            }
            className="bg-[#0F6E6E] hover:bg-[#0C5656] disabled:opacity-50 text-white font-medium px-4 py-2.5 rounded-[10px] text-sm flex items-center gap-2 cursor-pointer min-h-[44px] btn-campus shadow-xs"
          >
            <CheckCircle className="w-4 h-4" />
            <span>{selectedItem.status === 'returned' ? 'Returned' : 'Confirm Handover (Mark Returned)'}</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onRequestDelete(selectedItem)}
              className="bg-white dark:bg-[#28241F] hover:bg-rose-50 dark:hover:bg-rose-950/20 text-[#9B1C1C] dark:text-[#F87171] border border-[#F87171]/50 font-medium px-4 py-2.5 rounded-[10px] text-sm flex items-center gap-2 cursor-pointer min-h-[44px] btn-campus"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete</span>
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
