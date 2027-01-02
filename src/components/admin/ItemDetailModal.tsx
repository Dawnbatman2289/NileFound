import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Mail,
  MapPin,
  MessageSquare,
  Printer,
  ShieldCheck,
  Tag,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { CampusItem, ClaimRecord, ItemIntakeRecord } from '../../types/index.ts';
import { formatDateDDMMYYYY } from '../../utils/dateFormatter.ts';
import {
  formatCategoryLabel,
  formatHandoverMethodLabel,
  formatHoldingLocationLabel,
  formatIntakeChannelLabel,
  formatItemStatusLabel,
} from '../../utils/labels.ts';
import { isValidDisplayImageUrl } from '../../utils/imageCompressor.ts';
import { isListedLocation, NILE_LOCATION_GROUPS, OTHER_LOCATION_LABEL, OTHER_LOCATION_VALUE } from '../../config/locations.ts';
import type { ItemPrivateDetails } from '../../services/firestore/helpers.ts';
import { fetchItemIntake, saveItemIntake } from '../../services/firestore/intake.ts';
import { canStaffModerateItem } from '../../utils/admin.ts';
import { reportError } from '../ErrorBoundary.tsx';
import {
  ADMIN_ACCENT_TEXT,
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_SECONDARY,
  ADMIN_CARD,
  ADMIN_INPUT,
  ADMIN_LABEL,
  ADMIN_SELECT,
  formatWatDateTime,
  isPointerOutsideDialog,
} from './adminStyles.ts';
import type { PrintableSlipMode } from './PrintableSlipModal.tsx';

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
  dialogRef?: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onUpdateSelectedItem: (updated: CampusItem) => void;
  onRequestDelete: (item: CampusItem) => void;
  onFetchClaimPrivateDetails?: (itemId: string, claimId: string) => Promise<void>;
  onEditDeskItem?: (
    itemId: string,
    updates: {
      title?: string;
      description?: string;
      location?: string;
      locationDetails?: string;
      refCode?: string;
      brand?: string;
      color?: string;
    }
  ) => Promise<void>;
  onOpenHandover?: (item: CampusItem, intake?: ItemIntakeRecord | null) => void;
  onPrintSlip?: (item: CampusItem, intake: ItemIntakeRecord | null, mode: PrintableSlipMode) => void;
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
  onClose,
  onUpdateSelectedItem,
  onRequestDelete,
  onFetchClaimPrivateDetails,
  onEditDeskItem,
  onOpenHandover,
  onPrintSlip,
  onApproveClaim,
  onRejectClaim,
  onUpdateItemStatus,
  onOpenClaimChat,
  unreadChatClaimIds,
  onSuccessNotice,
  onErrorNotice,
  onRefreshAudit,
}) => {
  const nativeDialogRef = useRef<HTMLDialogElement>(null);
  const pointerOutsideRef = useRef(false);

  const [loadingClaimId, setLoadingClaimId] = useState<string | null>(null);
  const [busyClaimId, setBusyClaimId] = useState<string | null>(null);
  const [isReturning, setIsReturning] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);

  // Staff-only private/intake record
  const [intakeRecord, setIntakeRecord] = useState<ItemIntakeRecord | null>(null);
  const [isLoadingIntake, setIsLoadingIntake] = useState(false);
  const [isEditingIntake, setIsEditingIntake] = useState(false);
  const [isSavingIntake, setIsSavingIntake] = useState(false);
  const [intakeShelfBin, setIntakeShelfBin] = useState('');
  const [intakeFinderName, setIntakeFinderName] = useState('');
  const [intakeFinderContact, setIntakeFinderContact] = useState('');
  const [intakeOwnerName, setIntakeOwnerName] = useState('');
  const [intakeOwnerMatric, setIntakeOwnerMatric] = useState('');
  const [intakeOwnerContact, setIntakeOwnerContact] = useState('');
  const [intakeStaffNotes, setIntakeStaffNotes] = useState('');

  // Safe metadata editing (editDeskItemWithAudit)
  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [isSavingMeta, setIsSavingMeta] = useState(false);
  const [metaTitle, setMetaTitle] = useState(selectedItem.title);
  const [metaDescription, setMetaDescription] = useState(selectedItem.description);
  const [metaLocationSelect, setMetaLocationSelect] = useState(
    isListedLocation(selectedItem.location) ? selectedItem.location : OTHER_LOCATION_VALUE
  );
  const [metaCustomLocation, setMetaCustomLocation] = useState(
    isListedLocation(selectedItem.location) ? '' : selectedItem.location
  );
  const [metaLocationDetails, setMetaLocationDetails] = useState(selectedItem.locationDetails ?? '');
  const [metaRefCode, setMetaRefCode] = useState(selectedItem.refCode ?? '');
  const [metaBrand, setMetaBrand] = useState(selectedItem.brand ?? '');
  const [metaColor, setMetaColor] = useState(selectedItem.color ?? '');

  const itemClaims = claims.filter((c) => c.itemId === selectedItem.id);
  const canModerate = canStaffModerateItem(isAdmin, selectedItem.holdingLocation);
  const isFoundStudentId = selectedItem.type === 'found' && selectedItem.category === 'student_id';
  const canEditMetadata = Boolean(onEditDeskItem && (isAdmin || (canModerate && selectedItem.status !== 'returned')));
  const canAccessIntake = canModerate || (selectedItem.intakeChannel !== undefined && selectedItem.intakeChannel !== 'student_post');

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
    const dialog = nativeDialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // Strict dev double-mount guard
      }
    }
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    setPhotoIndex(0);
    setImgFailed(false);
    setIsEditingMeta(false);
    setIsEditingIntake(false);
    setMetaTitle(selectedItem.title);
    setMetaDescription(selectedItem.description);
    setMetaLocationSelect(isListedLocation(selectedItem.location) ? selectedItem.location : OTHER_LOCATION_VALUE);
    setMetaCustomLocation(isListedLocation(selectedItem.location) ? '' : selectedItem.location);
    setMetaLocationDetails(selectedItem.locationDetails ?? '');
    setMetaRefCode(selectedItem.refCode ?? '');
    setMetaBrand(selectedItem.brand ?? '');
    setMetaColor(selectedItem.color ?? '');
  }, [selectedItem]);

  useEffect(() => {
    setImgFailed(false);
  }, [activePhotoUrl]);

  // Load staff-only private/intake record
  useEffect(() => {
    if (!canAccessIntake) {
      setIntakeRecord(null);
      return;
    }
    if (isDemoMode) {
      const demo: ItemIntakeRecord = {
        loggedByUid: 'demo',
        shelfBin: selectedItem.holdingLocation !== 'finder_holding' ? 'Demo Shelf B1' : undefined,
        staffNotes: 'Demo mode intake record.',
        updatedAt: selectedItem.createdAt,
      };
      setIntakeRecord(demo);
      setIntakeShelfBin(demo.shelfBin ?? '');
      setIntakeStaffNotes(demo.staffNotes ?? '');
      return;
    }
    let cancelled = false;
    setIsLoadingIntake(true);
    fetchItemIntake(selectedItem.id)
      .then((rec) => {
        if (cancelled) return;
        setIntakeRecord(rec);
        setIntakeShelfBin(rec?.shelfBin ?? '');
        setIntakeFinderName(rec?.finderName ?? '');
        setIntakeFinderContact(rec?.finderContact ?? '');
        setIntakeOwnerName(rec?.ownerName ?? '');
        setIntakeOwnerMatric(rec?.ownerMatricOrStaffId ?? '');
        setIntakeOwnerContact(rec?.ownerContact ?? '');
        setIntakeStaffNotes(rec?.staffNotes ?? '');
      })
      .catch((err) => {
        reportError('fetchItemIntake in detail modal failed', err);
        if (!cancelled) setIntakeRecord(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingIntake(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedItem.id, selectedItem.holdingLocation, selectedItem.createdAt, canAccessIntake, isDemoMode]);

  const hasValidPhoto = Boolean(activePhotoUrl && !imgFailed && isValidDisplayImageUrl(activePhotoUrl));

  const handleSaveIntake = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingIntake(true);
    try {
      const patch = {
        shelfBin: intakeShelfBin,
        finderName: intakeFinderName,
        finderContact: intakeFinderContact,
        ownerName: intakeOwnerName,
        ownerMatricOrStaffId: intakeOwnerMatric,
        ownerContact: intakeOwnerContact,
        staffNotes: intakeStaffNotes,
      };
      if (isDemoMode) {
        setIntakeRecord({
          ...(intakeRecord ?? { loggedByUid: 'demo', updatedAt: new Date().toISOString() }),
          ...patch,
          updatedAt: new Date().toISOString(),
        });
      } else {
        const updated = await saveItemIntake(selectedItem.id, patch);
        setIntakeRecord(updated);
      }
      setIsEditingIntake(false);
      onSuccessNotice('Saved private staff intake notes & shelf/bin.');
    } catch (err: unknown) {
      reportError('saveItemIntake failed', err);
      onErrorNotice(err instanceof Error ? err.message : 'Could not save intake record.');
    } finally {
      setIsSavingIntake(false);
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onEditDeskItem) return;
    const resolvedLocation = metaLocationSelect === OTHER_LOCATION_VALUE ? metaCustomLocation.trim() : metaLocationSelect;
    if (resolvedLocation.length < 2) {
      onErrorNotice('Select or enter a valid campus location.');
      return;
    }
    setIsSavingMeta(true);
    try {
      const updates = {
        title: isFoundStudentId ? 'A student ID card was found' : metaTitle.trim(),
        description: metaDescription.trim(),
        location: resolvedLocation,
        locationDetails: metaLocationDetails.trim(),
        refCode: metaRefCode.trim() || undefined,
        brand: metaBrand.trim() || undefined,
        color: metaColor.trim() || undefined,
      };
      await onEditDeskItem(selectedItem.id, updates);
      onUpdateSelectedItem({
        ...selectedItem,
        title: updates.title,
        description: updates.description,
        location: updates.location,
        locationDetails: updates.locationDetails || undefined,
        refCode: updates.refCode ?? selectedItem.refCode,
        brand: updates.brand ?? selectedItem.brand,
        color: updates.color ?? selectedItem.color,
      });
      setIsEditingMeta(false);
      onSuccessNotice(`Saved edits for "${updates.title}".`);
      onRefreshAudit();
    } catch (err: unknown) {
      reportError('editDeskItemWithAudit failed', err);
      onErrorNotice(err instanceof Error ? err.message : 'Could not save metadata changes.');
    } finally {
      setIsSavingMeta(false);
    }
  };

  return (
    <dialog
      ref={nativeDialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="admin-item-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        const dialog = nativeDialogRef.current;
        pointerOutsideRef.current = dialog ? isPointerOutsideDialog(e, dialog) : false;
      }}
      onPointerUp={(e) => {
        const dialog = nativeDialogRef.current;
        if (dialog && pointerOutsideRef.current && isPointerOutsideDialog(e, dialog)) {
          onClose();
        }
        pointerOutsideRef.current = false;
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-[740px] bg-transparent p-0 backdrop:bg-black/60"
    >
      <div className={`shadow-2xl max-h-[92dvh] overflow-hidden flex flex-col min-w-0 ${ADMIN_CARD}`}>
        <div className="bg-[#FAF6EF] dark:bg-[#141311] px-5 sm:px-6 py-4 border-b border-[#C4BBAF] dark:border-[#3E3931] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <span className={selectedItem.type === 'found' ? 'stamp-found' : 'stamp-lost'}>{selectedItem.type}</span>
            {selectedItem.refCode && (
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-white dark:bg-[#1E1C18] border border-[#C4BBAF] dark:border-[#3E3931]">
                {selectedItem.refCode}
              </span>
            )}
            <h2 id="admin-item-modal-title" className="font-serif font-bold text-base truncate">
              {selectedItem.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#5C554C] dark:text-[#A8A095] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[10px] cursor-pointer shrink-0"
            aria-label="Close item details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 min-h-0 flex-1 overflow-y-auto text-sm">
          {/* Photo gallery with eager LCP priority & CLS-safe aspect box */}
          {selectedItem.category === 'student_id' ? null : lowDataMode ? (
            <div className={`bg-[#E7F3F3] dark:bg-[#0D2D2D] border border-[#0F6E6E]/25 ${ADMIN_ACCENT_TEXT} rounded-[10px] p-3 text-sm`}>
              Low-Data mode active. Full photo download skipped.
            </div>
          ) : isLoadingItemPhoto && galleryUrls.length === 0 ? (
            <div
              role="status"
              aria-live="polite"
              className="aspect-[16/10] max-h-80 w-full rounded-[10px] bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] p-4 flex flex-col justify-between animate-pulse"
            >
              <div className="flex-1 rounded-[8px] bg-[#EAE3D7] dark:bg-[#28241F]" />
              <span className="sr-only">Loading full-resolution photo</span>
            </div>
          ) : hasValidPhoto && activePhotoUrl ? (
            <div className="relative aspect-[16/10] max-h-96 w-full rounded-[10px] overflow-hidden bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] flex items-center justify-center">
              <img
                src={activePhotoUrl}
                alt={`${selectedItem.title}${galleryUrls.length > 1 ? ` (photo ${safeIndex + 1} of ${galleryUrls.length})` : ''}`}
                className="w-full h-full object-contain"
                loading="eager"
                fetchPriority="high"
                decoding="async"
                width={640}
                height={400}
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
                  <span aria-live="polite" className="absolute bottom-2 right-2 px-2.5 py-0.5 rounded-full bg-black/65 text-white text-xs font-semibold">
                    {safeIndex + 1} / {galleryUrls.length}
                  </span>
                </>
              )}
            </div>
          ) : null}

          {/* Safe metadata edit form */}
          {isEditingMeta ? (
            <form onSubmit={(e) => void handleSaveMeta(e)} className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#0F6E6E]/40 rounded-[10px] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className={`text-xs font-bold uppercase tracking-wide ${ADMIN_ACCENT_TEXT}`}>Edit Desk Item Metadata</h3>
                <button type="button" onClick={() => setIsEditingMeta(false)} className="text-xs underline cursor-pointer min-h-[44px] px-2">
                  Cancel
                </button>
              </div>
              <div>
                <label htmlFor="meta-title" className={ADMIN_LABEL}>Title {isFoundStudentId && '(Locked)'}</label>
                <input
                  id="meta-title"
                  type="text"
                  maxLength={100}
                  disabled={isFoundStudentId}
                  value={isFoundStudentId ? 'A student ID card was found' : metaTitle}
                  onChange={(e) => setMetaTitle(e.target.value)}
                  className={ADMIN_INPUT}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="meta-ref" className={ADMIN_LABEL}>Tag Ref Code</label>
                  <input id="meta-ref" type="text" maxLength={24} value={metaRefCode} onChange={(e) => setMetaRefCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))} className={`${ADMIN_INPUT} font-mono`} />
                </div>
                <div>
                  <label htmlFor="meta-brand" className={ADMIN_LABEL}>Brand</label>
                  <input id="meta-brand" type="text" maxLength={40} value={metaBrand} onChange={(e) => setMetaBrand(e.target.value)} className={ADMIN_INPUT} />
                </div>
                <div>
                  <label htmlFor="meta-color" className={ADMIN_LABEL}>Color</label>
                  <input id="meta-color" type="text" maxLength={32} value={metaColor} onChange={(e) => setMetaColor(e.target.value)} className={ADMIN_INPUT} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="meta-loc" className={ADMIN_LABEL}>Location</label>
                  <select id="meta-loc" value={metaLocationSelect} onChange={(e) => setMetaLocationSelect(e.target.value)} className={ADMIN_SELECT}>
                    {NILE_LOCATION_GROUPS.map((g) => (
                      <optgroup key={g.label} label={g.label}>
                        {g.entries.map((entry) => (
                          <option key={entry.id} value={entry.value}>{entry.label}</option>
                        ))}
                      </optgroup>
                    ))}
                    <option value={OTHER_LOCATION_VALUE}>{OTHER_LOCATION_LABEL}</option>
                  </select>
                  {metaLocationSelect === OTHER_LOCATION_VALUE && (
                    <input type="text" maxLength={100} value={metaCustomLocation} onChange={(e) => setMetaCustomLocation(e.target.value)} className={`${ADMIN_INPUT} mt-2`} placeholder="Custom location" />
                  )}
                </div>
                <div>
                  <label htmlFor="meta-spot" className={ADMIN_LABEL}>Specific Spot</label>
                  <input id="meta-spot" type="text" maxLength={160} value={metaLocationDetails} onChange={(e) => setMetaLocationDetails(e.target.value)} className={ADMIN_INPUT} />
                </div>
              </div>
              <div>
                <label htmlFor="meta-desc" className={ADMIN_LABEL}>Description</label>
                <textarea id="meta-desc" rows={3} maxLength={1000} value={metaDescription} onChange={(e) => setMetaDescription(e.target.value)} className={ADMIN_INPUT} />
              </div>
              <div className="flex justify-end gap-2">
                <button type="submit" disabled={isSavingMeta} className={ADMIN_BTN_PRIMARY}>
                  <Check className="w-4 h-4" />
                  <span>{isSavingMeta ? 'Saving…' : 'Save Metadata'}</span>
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium uppercase text-[#5C554C] dark:text-[#A8A095]">Full Description</span>
                  {canEditMetadata && (
                    <button type="button" onClick={() => setIsEditingMeta(true)} className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline cursor-pointer ${ADMIN_ACCENT_TEXT}`}>
                      <Edit3 className="w-3.5 h-3.5" /> Edit Item Details
                    </button>
                  )}
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{selectedItem.description}</p>
                {(selectedItem.brand || selectedItem.color) && (
                  <p className="text-xs text-[#5C554C] dark:text-[#A8A095] pt-1">
                    {selectedItem.brand && <span><strong>Brand:</strong> {selectedItem.brand}</span>}
                    {selectedItem.brand && selectedItem.color && ' · '}
                    {selectedItem.color && <span><strong>Color:</strong> {selectedItem.color}</span>}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { icon: Tag, label: 'Category', value: formatCategoryLabel(selectedItem.category) },
                  { icon: MapPin, label: 'Campus Location', value: `${selectedItem.location}${selectedItem.locationDetails ? ` (${selectedItem.locationDetails})` : ''}` },
                  { icon: Calendar, label: 'Date Lost / Found', value: formatDateDDMMYYYY(selectedItem.dateLostOrFound) },
                  { icon: ShieldCheck, label: 'Held-At Desk', value: formatHoldingLocationLabel(selectedItem.holdingLocation) },
                ].map(({ icon: Icon, label, value }) => (
                  <div key={label} className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-3.5 space-y-1">
                    <span className="text-xs uppercase text-[#5C554C] dark:text-[#A8A095] flex items-center gap-1 font-medium">
                      <Icon className={`w-3.5 h-3.5 ${ADMIN_ACCENT_TEXT}`} /> {label}
                    </span>
                    <p className="font-semibold break-words">{value}</p>
                  </div>
                ))}
                <div className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-3.5 space-y-1">
                  <span className="text-xs uppercase text-[#5C554C] dark:text-[#A8A095] font-medium">Status &amp; Channel</span>
                  <p className={`font-semibold ${ADMIN_ACCENT_TEXT}`}>{formatItemStatusLabel(selectedItem.status)}</p>
                  {selectedItem.intakeChannel && (
                    <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">{formatIntakeChannelLabel(selectedItem.intakeChannel)}</p>
                  )}
                </div>
                <div className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-3.5 space-y-1">
                  <span className="text-xs uppercase text-[#5C554C] dark:text-[#A8A095] flex items-center gap-1 font-medium">
                    <Clock className={`w-3.5 h-3.5 ${ADMIN_ACCENT_TEXT}`} /> Logged Time (WAT)
                  </span>
                  <p className="font-mono text-xs">{formatWatDateTime(selectedItem.createdAt)}</p>
                </div>
              </div>
            </>
          )}

          {/* Staff-Only private/intake Panel */}
          {canAccessIntake && (
            <div className="bg-[#E7F3F3]/45 dark:bg-[#0D2D2D]/45 border border-[#0F6E6E]/40 rounded-[10px] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`text-xs font-bold uppercase ${ADMIN_ACCENT_TEXT}`}>
                  Staff-Only Intake, Shelf/Bin &amp; Handover Record
                </span>
                <div className="flex items-center gap-2">
                  {isLoadingIntake && <span className="text-xs text-[#5C554C] dark:text-[#A8A095]">Loading…</span>}
                  {!isEditingIntake && (
                    <button type="button" onClick={() => setIsEditingIntake(true)} className={`text-xs font-semibold underline cursor-pointer ${ADMIN_ACCENT_TEXT}`}>
                      {intakeRecord ? 'Edit Bin / Notes' : 'Add Bin / Notes'}
                    </button>
                  )}
                </div>
              </div>

              {isEditingIntake ? (
                <form onSubmit={(e) => void handleSaveIntake(e)} className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="detail-bin" className={ADMIN_LABEL}>Shelf / Bin / Envelope</label>
                      <input id="detail-bin" type="text" maxLength={40} value={intakeShelfBin} onChange={(e) => setIntakeShelfBin(e.target.value)} className={ADMIN_INPUT} placeholder="e.g. Shelf B2" />
                    </div>
                    <div>
                      <label htmlFor="detail-notes" className={ADMIN_LABEL}>Staff Notes</label>
                      <input id="detail-notes" type="text" maxLength={500} value={intakeStaffNotes} onChange={(e) => setIntakeStaffNotes(e.target.value)} className={ADMIN_INPUT} />
                    </div>
                  </div>
                  {selectedItem.type === 'found' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input type="text" maxLength={80} value={intakeFinderName} onChange={(e) => setIntakeFinderName(e.target.value)} placeholder="Finder name" aria-label="Finder name" className={ADMIN_INPUT} />
                      <input type="text" maxLength={100} value={intakeFinderContact} onChange={(e) => setIntakeFinderContact(e.target.value)} placeholder="Finder contact" aria-label="Finder contact" className={ADMIN_INPUT} />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input type="text" maxLength={80} value={intakeOwnerName} onChange={(e) => setIntakeOwnerName(e.target.value)} placeholder="Owner name" aria-label="Owner name" className={ADMIN_INPUT} />
                      <input type="text" maxLength={40} value={intakeOwnerMatric} onChange={(e) => setIntakeOwnerMatric(e.target.value)} placeholder="Matric / Staff ID" aria-label="Owner matric or staff ID" className={ADMIN_INPUT} />
                      <input type="text" maxLength={100} value={intakeOwnerContact} onChange={(e) => setIntakeOwnerContact(e.target.value)} placeholder="Owner contact" aria-label="Owner contact" className={ADMIN_INPUT} />
                    </div>
                  )}
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setIsEditingIntake(false)} className={ADMIN_BTN_SECONDARY}>Cancel</button>
                    <button type="submit" disabled={isSavingIntake} className={ADMIN_BTN_PRIMARY}>
                      {isSavingIntake ? 'Saving…' : 'Save Private Record'}
                    </button>
                  </div>
                </form>
              ) : intakeRecord ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <span className="text-[#5C554C] dark:text-[#A8A095] block">Shelf / Bin</span>
                    <strong className="font-mono">{intakeRecord.shelfBin || 'Not assigned'}</strong>
                  </div>
                  {intakeRecord.finderAnonymous ? (
                    <div>
                      <span className="text-[#5C554C] dark:text-[#A8A095] block">Finder</span>
                      <strong>Anonymous finder</strong>
                    </div>
                  ) : (intakeRecord.finderName || intakeRecord.finderContact) ? (
                    <div>
                      <span className="text-[#5C554C] dark:text-[#A8A095] block">Finder (staff-only)</span>
                      <strong>{[intakeRecord.finderName, intakeRecord.finderContact].filter(Boolean).join(' · ')}</strong>
                    </div>
                  ) : null}
                  {(intakeRecord.ownerName || intakeRecord.ownerMatricOrStaffId || intakeRecord.ownerContact) && (
                    <div className="sm:col-span-2">
                      <span className="text-[#5C554C] dark:text-[#A8A095] block">Owner Walk-in Contact (staff-only)</span>
                      <strong>{[intakeRecord.ownerName, intakeRecord.ownerMatricOrStaffId, intakeRecord.ownerContact].filter(Boolean).join(' · ')}</strong>
                    </div>
                  )}
                  {intakeRecord.collectorName && (
                    <div className="sm:col-span-2 pt-2 border-t border-[#0F6E6E]/25">
                      <span className="text-[#5C554C] dark:text-[#A8A095] block">Handover Receipt</span>
                      <strong>
                        Released to {intakeRecord.collectorName}
                        {intakeRecord.collectorIdRef ? ` (${intakeRecord.collectorIdRef})` : ''} · {formatHandoverMethodLabel(intakeRecord.handoverMethod)}
                        {intakeRecord.handedOverAt ? ` · ${formatWatDateTime(intakeRecord.handedOverAt)}` : ''}
                      </strong>
                    </div>
                  )}
                  {intakeRecord.staffNotes && (
                    <div className="sm:col-span-2">
                      <span className="text-[#5C554C] dark:text-[#A8A095] block">Staff Notes</span>
                      <p className="text-[#1F1B16] dark:text-[#F5F1EA]">{intakeRecord.staffNotes}</p>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">No private intake/bin notes recorded yet.</p>
              )}
            </div>
          )}

          {/* Reporter & Verification */}
          <div className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#0F6E6E]/35 rounded-[10px] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className={`text-xs font-bold uppercase ${ADMIN_ACCENT_TEXT}`}>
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
                <p className={ADMIN_ACCENT_TEXT}>
                  <strong>Expected Answer:</strong>{' '}
                  {privateDetails.expectedAnswer || (canModerate ? 'Not recorded' : 'Restricted to finder or Admin')}
                </p>
              </div>
            )}
          </div>

          {/* Ownership Claims */}
          <div className="space-y-2.5">
            <h3 className="font-serif font-bold text-sm">Ownership Claims ({itemClaims.length})</h3>
            {itemClaims.length === 0 ? (
              <p className="text-[#5C554C] dark:text-[#A8A095] bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-3.5">
                No claims submitted for this item yet.
              </p>
            ) : (
              itemClaims.map((claim) => {
                const isBusy = busyClaimId === claim.id;
                return (
                  <div key={claim.id} className="bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <span className="font-semibold">{claim.claimantName}</span>
                        {claim.claimantEmail && <span className="text-[#5C554C] dark:text-[#A8A095] ml-2 font-mono text-xs">({claim.claimantEmail})</span>}
                      </div>
                      <span className={`text-xs font-semibold uppercase px-2 py-0.5 rounded-[10px] bg-white dark:bg-[#1E1C18] border border-[#C4BBAF] dark:border-[#3E3931] ${ADMIN_ACCENT_TEXT}`}>
                        {claim.status}
                      </span>
                    </div>
                    {claim.privateLoaded || isDemoMode ? (
                      <p className="text-[#4A443C] dark:text-[#CEC7BB] font-sans">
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
                        className={`min-h-[44px] px-3 rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#1E1C18] text-xs font-medium ${ADMIN_ACCENT_TEXT} cursor-pointer`}
                      >
                        {loadingClaimId === claim.id ? 'Loading details…' : 'Inspect Claimant & Answer'}
                      </button>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {onOpenClaimChat && canModerate && claim.status !== 'rejected' && (
                        <button type="button" onClick={() => onOpenClaimChat(claim, selectedItem)} className={ADMIN_BTN_SECONDARY}>
                          <MessageSquare className={`w-4 h-4 ${ADMIN_ACCENT_TEXT}`} />
                          <span>Handover Chat</span>
                          {unreadChatClaimIds?.has(claim.id) && (
                            <span className="bg-[#0F6E6E] text-white text-xs font-bold px-1.5 py-0.5 rounded-[6px] uppercase">New</span>
                          )}
                        </button>
                      )}
                      {claim.status === 'pending' &&
                        (canModerate ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setBusyClaimId(claim.id);
                                try {
                                  const ok = await onApproveClaim(claim.id, selectedItem.id);
                                  if (ok === false) return onErrorNotice('Could not approve claim.');
                                  onSuccessNotice(`Verified claim for ${selectedItem.title}.`);
                                  onRefreshAudit();
                                } finally {
                                  setBusyClaimId(null);
                                }
                              }}
                              className={ADMIN_BTN_PRIMARY}
                            >
                              {isBusy ? 'Approving…' : 'Approve for Handover'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setBusyClaimId(claim.id);
                                try {
                                  const ok = await onRejectClaim(claim.id);
                                  if (ok === false) return onErrorNotice('Could not reject claim.');
                                  onSuccessNotice('Rejected claim.');
                                  onRefreshAudit();
                                } finally {
                                  setBusyClaimId(null);
                                }
                              }}
                              className="bg-white dark:bg-[#28241F] hover:bg-[#FAF6EF] disabled:opacity-55 text-[#9B1C1C] dark:text-[#F87171] border border-[#F87171]/50 font-medium px-3 py-2 min-h-[44px] rounded-[10px] text-sm cursor-pointer btn-campus"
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
                );
              })
            )}
          </div>
        </div>

        {/* Action footer */}
        <div className="bg-[#FAF6EF] dark:bg-[#141311] px-5 sm:px-6 py-4 border-t border-[#C4BBAF] dark:border-[#3E3931] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {onOpenHandover && selectedItem.status !== 'returned' && selectedItem.status !== 'expired' && (isAdmin || selectedItem.holdingLocation !== 'finder_holding') ? (
              <button
                type="button"
                onClick={() => onOpenHandover(selectedItem, intakeRecord)}
                className={ADMIN_BTN_PRIMARY}
              >
                <CheckCircle className="w-4 h-4" />
                <span>Direct Desk Handover</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  setIsReturning(true);
                  try {
                    const ok = await onUpdateItemStatus(selectedItem.id, 'returned');
                    if (ok === false) return onErrorNotice('Could not confirm handover.');
                    onUpdateSelectedItem({ ...selectedItem, status: 'returned' });
                    onSuccessNotice(`Marked "${selectedItem.title}" as Returned.`);
                    onRefreshAudit();
                  } finally {
                    setIsReturning(false);
                  }
                }}
                disabled={
                  isReturning ||
                  selectedItem.status === 'returned' ||
                  (!isAdmin && (selectedItem.holdingLocation === 'finder_holding' || selectedItem.status !== 'verified'))
                }
                className={ADMIN_BTN_PRIMARY}
              >
                <CheckCircle className="w-4 h-4" />
                <span>{selectedItem.status === 'returned' ? 'Returned' : isReturning ? 'Updating…' : 'Mark Returned'}</span>
              </button>
            )}

            {onPrintSlip && (
              <button
                type="button"
                onClick={() => onPrintSlip(selectedItem, intakeRecord, selectedItem.status === 'returned' ? 'handover_receipt' : 'intake_tag')}
                className={ADMIN_BTN_SECONDARY}
              >
                <Printer className="w-4 h-4" />
                <span>{selectedItem.status === 'returned' ? 'Print Receipt' : 'Print Tag'}</span>
              </button>
            )}
          </div>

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
    </dialog>
  );
};
