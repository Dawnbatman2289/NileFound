/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NileFound Item Reporting Modal
 * Includes live opposite-type match & duplicate nudges, brand/color metadata,
 * synchronous double-submit guard, draft flushing, and photo drop/rotate/cover controls.
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Sparkles, X } from 'lucide-react';
import { CampusItem, HoldingLocation, ItemCategory, ReportPrefill, User } from '../types/index.ts';
import { isListedLocation, normalizeCustomLocation } from '../config/locations.ts';
import { getTodayWatIsoDate, formatDateDDMMYYYY } from '../utils/dateFormatter.ts';
import {
  compressImageFile,
  type CompressionResult,
  isSupportedImageFile,
  MAX_CANVAS_BOUND,
  rotateImageFile90,
} from '../utils/imageCompressor.ts';
import { findDuplicateCandidates, findLiveMatches } from '../utils/matching.ts';
import { resolveDefaultHoldingLocation } from '../utils/reportPresets.ts';
import { shouldCloseBackdropClick, trapFocusOnTab } from '../utils/modalFocus.ts';
import { useReportDraft, validateReportInputs } from '../hooks/useReportDraft.ts';
import { FoundVerificationSection } from './report/FoundVerificationSection.tsx';
import { PhotoUploadSection } from './report/PhotoUploadSection.tsx';
import { ReportDiscardConfirm } from './report/ReportDiscardConfirm.tsx';
import { ReportIdentityBanner } from './report/ReportIdentityBanner.tsx';
import { ReportDetailsFields } from './report/ReportDetailsFields.tsx';
import { ReportLocationFields } from './report/ReportLocationFields.tsx';
import { ReportModalFooter } from './report/ReportModalFooter.tsx';

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitItem: (item: CampusItem) => Promise<boolean> | void;
  onDraftSaved: () => void;
  onDraftCleared?: () => void;
  currentUser?: User | null;
  existingItems?: CampusItem[];
  onOpenLogin?: () => void;
  initialPrefill?: ReportPrefill | null;
}

const FIELD_INPUT =
  'w-full text-base sm:text-sm px-3.5 py-2.5 rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#141311] text-[#1F1B16] dark:text-[#F5F1EA] placeholder:text-[#5C554C] dark:placeholder:text-[#A8A095] focus:border-[#0F6E6E] min-h-[44px]';

const PICKER_RETURN_GUARD_MS = 700;

export const ReportModal: React.FC<ReportModalProps> = ({
  isOpen,
  onClose,
  onSubmitItem,
  onDraftSaved,
  onDraftCleared,
  currentUser,
  existingItems = [],
  onOpenLogin,
  initialPrefill,
}) => {
  const todayWat = getTodayWatIsoDate();
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [photoOverrides, setPhotoOverrides] = useState<CompressionResult[] | null>(null);
  const [rotatingIndex, setRotatingIndex] = useState<number | null>(null);
  const [isLocalCompressing, setIsLocalCompressing] = useState(false);
  const [localPhotoNotice, setLocalPhotoNotice] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const customLocationRef = useRef<HTMLInputElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const pickerActiveRef = useRef(false);
  const pickerReturnedAtRef = useRef(0);
  const submittingRef = useRef(false);
  const extraBlobUrlsRef = useRef<Set<string>>(new Set());
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const draft = useReportDraft({ isOpen, initialPrefill, userRole: currentUser?.role, onDraftSaved, onDraftCleared });
  const isOfficer = currentUser?.role === 'security' || currentUser?.role === 'admin' || Boolean(currentUser?.isAdmin);

  const activePhotos = photoOverrides ?? draft.compressionResults;
  const activeCoverPhoto = activePhotos[0] ?? null;

  const revokeExtraBlobs = useCallback(() => {
    extraBlobUrlsRef.current.forEach((url) => {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    });
    extraBlobUrlsRef.current.clear();
  }, []);

  useEffect(() => {
    if (isOpen) {
      setPhotoOverrides(null);
      setLocalPhotoNotice(null);
      setRotatingIndex(null);
    } else {
      revokeExtraBlobs();
      setPhotoOverrides(null);
    }
  }, [isOpen, revokeExtraBlobs]);

  useEffect(() => {
    return () => revokeExtraBlobs();
  }, [revokeExtraBlobs]);

  useEffect(() => {
    if (draft.compressionResults.length === 0) {
      setPhotoOverrides(null);
    }
  }, [draft.compressionResults.length]);

  const isDirtyRef = useRef(draft.isDirty);
  const isCompressingRef = useRef(draft.isCompressing || isLocalCompressing);
  const flushDraftRef = useRef(draft.flushDraftSave);
  useEffect(() => {
    isDirtyRef.current = draft.isDirty || Boolean(photoOverrides?.length);
    isCompressingRef.current = draft.isCompressing || isLocalCompressing;
    flushDraftRef.current = draft.flushDraftSave;
  }, [draft.isDirty, draft.isCompressing, isLocalCompressing, photoOverrides, draft.flushDraftSave]);

  const isPickerGuardActive = () =>
    pickerActiveRef.current || Date.now() - pickerReturnedAtRef.current < PICKER_RETURN_GUARD_MS;

  const requestClose = useCallback((source: 'backdrop' | 'escape' | 'button') => {
    if (source !== 'button' && (isPickerGuardActive() || isCompressingRef.current)) {
      return;
    }
    flushDraftRef.current();
    if (isDirtyRef.current) {
      setShowDiscardConfirm(true);
      return;
    }
    onCloseRef.current();
  }, []);

  useEffect(() => {
    if (isOpen) {
      setSaveNotice(null);
      setShowDiscardConfirm(false);
      pickerActiveRef.current = false;
      pickerReturnedAtRef.current = 0;
    }
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => dialogRef.current?.focus(), 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        requestClose('escape');
        return;
      }
      trapFocusOnTab(e, dialogRef.current);
    };
    const onWindowReturn = () => {
      if (pickerActiveRef.current) {
        pickerActiveRef.current = false;
        pickerReturnedAtRef.current = Date.now();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('focus', onWindowReturn);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('focus', onWindowReturn);
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen, requestClose]);

  const liveMatches = useMemo(() => {
    if (existingItems.length === 0 || (!draft.category && draft.title.trim().length < 3)) return [];
    return findLiveMatches(
      {
        type: draft.reportType,
        category: draft.category,
        title: draft.title,
        description: draft.description,
        location: draft.location,
        brand: draft.brand,
        color: draft.color,
        dateLostOrFound: draft.dateLostOrFound,
      },
      existingItems,
      3
    );
  }, [existingItems, draft.reportType, draft.category, draft.title, draft.description, draft.location, draft.brand, draft.color, draft.dateLostOrFound]);

  const duplicateCandidates = useMemo(() => {
    if (existingItems.length === 0 || !draft.category || !draft.location.trim()) return [];
    return findDuplicateCandidates(
      {
        type: draft.reportType,
        category: draft.category,
        title: draft.title,
        description: draft.description,
        location: draft.location,
        brand: draft.brand,
        color: draft.color,
        dateLostOrFound: draft.dateLostOrFound,
      },
      existingItems,
      2
    );
  }, [existingItems, draft.reportType, draft.category, draft.title, draft.description, draft.location, draft.brand, draft.color, draft.dateLostOrFound]);

  const handleDropFiles = async (files: File[]) => {
    if (draft.category === 'student_id') return;
    const base = [...activePhotos];
    const remaining = Math.max(0, 3 - base.length);
    if (remaining === 0) {
      setLocalPhotoNotice('Only 3 photos allowed. Remove one to add another.');
      return;
    }
    const chosen = files.slice(0, remaining);
    for (const file of chosen) {
      if (!isSupportedImageFile(file)) {
        draft.setFormError({ heading: 'Unsupported image file', detail: 'Choose JPEG, PNG, or WebP images under 5MB each.' });
        return;
      }
    }
    setIsLocalCompressing(true);
    setLocalPhotoNotice(null);
    draft.setFormError(null);
    try {
      const batch: CompressionResult[] = [];
      for (const file of chosen) {
        const res = await compressImageFile(file, MAX_CANVAS_BOUND, 0.72);
        if (res.previewUrl.startsWith('blob:')) extraBlobUrlsRef.current.add(res.previewUrl);
        batch.push(res);
      }
      setPhotoOverrides([...base, ...batch].slice(0, 3));
      if (files.length > remaining) setLocalPhotoNotice('Only 3 photos allowed. Kept the first 3 photos.');
    } catch (err) {
      draft.setFormError({
        heading: 'Photo could not be attached',
        detail: err instanceof Error ? err.message : 'Try a smaller JPEG, PNG, or WebP image.',
      });
    } finally {
      setIsLocalCompressing(false);
    }
  };

  const handleSetCoverPhoto = (index: number) => {
    const list = [...activePhotos];
    if (index <= 0 || index >= list.length) return;
    const [picked] = list.splice(index, 1);
    list.unshift(picked);
    setPhotoOverrides(list);
  };

  const handleRotatePhotoAt = async (index: number) => {
    const target = activePhotos[index];
    if (!target || rotatingIndex !== null) return;
    setRotatingIndex(index);
    setLocalPhotoNotice(null);
    try {
      const rotatedFile = await rotateImageFile90(target.file);
      const compressed = await compressImageFile(rotatedFile, MAX_CANVAS_BOUND, 0.72);
      if (compressed.previewUrl.startsWith('blob:')) extraBlobUrlsRef.current.add(compressed.previewUrl);
      const next = [...activePhotos];
      const oldUrl = next[index].previewUrl;
      next[index] = compressed;
      if (extraBlobUrlsRef.current.has(oldUrl)) {
        URL.revokeObjectURL(oldUrl);
        extraBlobUrlsRef.current.delete(oldUrl);
      }
      setPhotoOverrides(next);
    } catch (err) {
      draft.setFormError({
        heading: 'Could not rotate photo',
        detail: err instanceof Error ? err.message : 'Please try rotating again or pick another photo.',
      });
    } finally {
      setRotatingIndex(null);
    }
  };

  const handleRemovePhotoAt = (index: number) => {
    if (photoOverrides) {
      const removed = photoOverrides[index];
      if (removed && extraBlobUrlsRef.current.has(removed.previewUrl)) {
        URL.revokeObjectURL(removed.previewUrl);
        extraBlobUrlsRef.current.delete(removed.previewUrl);
      }
      const next = photoOverrides.filter((_, idx) => idx !== index);
      setPhotoOverrides(next.length > 0 ? next : []);
      if (next.length === 0) draft.setCompressionResult(null);
    } else {
      draft.removePhotoAt(index);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    draft.setFormError(null);

    const validationError = validateReportInputs({
      category: draft.category,
      location: draft.location,
      title: draft.title,
      locationDetails: draft.locationDetails,
      description: draft.description,
      verificationQuestion: draft.verificationQuestion,
      locationIsOther: draft.locationIsOther,
    });
    if (validationError) {
      draft.setFormError(validationError);
      return;
    }

    const effectiveHoldingLocation: HoldingLocation = draft.isFoundStudentId
      ? 'security_main_gate'
      : draft.reportType === 'found'
      ? draft.holdingLocation
      : 'finder_holding';
    const effectiveCustodyStatus: CampusItem['custodyStatus'] =
      draft.reportType === 'found' && effectiveHoldingLocation !== 'finder_holding' && !isOfficer
        ? 'awaiting_dropoff'
        : 'confirmed';

    const newItem: CampusItem = {
      id: `item-${Date.now()}`,
      type: draft.reportType,
      title: draft.title.trim(),
      category: draft.category as ItemCategory,
      description: draft.description.trim(),
      location: draft.locationIsOther || !isListedLocation(draft.location) ? normalizeCustomLocation(draft.location) : draft.location,
      locationDetails: draft.locationDetails.trim() || undefined,
      brand: !draft.isFoundStudentId && draft.brand.trim() ? draft.brand.trim().slice(0, 40) : undefined,
      color: !draft.isFoundStudentId && draft.color.trim() ? draft.color.trim().slice(0, 32) : undefined,
      dateLostOrFound: draft.dateLostOrFound,
      status: 'open',
      holdingLocation: effectiveHoldingLocation,
      custodyStatus: effectiveCustodyStatus,
      photoFile: draft.category === 'student_id' ? undefined : activeCoverPhoto?.file,
      photoFiles: draft.category === 'student_id' ? undefined : activePhotos.map((r) => r.file),
      thumbFile: draft.category === 'student_id' ? undefined : activeCoverPhoto?.thumbFile,
      isSensitiveId: draft.category === 'student_id',
      verificationQuestion: draft.reportType === 'found' && draft.verificationQuestion.trim() ? draft.verificationQuestion.trim() : undefined,
      verificationAnswer: draft.reportType === 'found' && draft.verificationAnswer.trim() ? draft.verificationAnswer.trim() : undefined,
      reportedByEmailDomain: 'nileuniversity.edu.ng',
      createdAt: new Date().toISOString(),
    };

    if (!currentUser) {
      draft.saveDraftLocally(undefined, { immediate: true });
      onOpenLogin?.();
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const saved = await onSubmitItem(newItem);
      if (saved === false) {
        draft.setFormError({ heading: 'Could not publish notice', detail: 'Could not save report to campus database. Your draft is preserved.' });
        return;
      }
      revokeExtraBlobs();
      setPhotoOverrides(null);
      draft.clearDraft(false);
      onCloseRef.current();
    } catch (err: unknown) {
      draft.setFormError({
        heading: 'Could not publish notice',
        detail: err instanceof Error ? err.message : 'Could not save report to campus database. Your draft is saved.',
      });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55 overflow-y-auto modal-backdrop-enter"
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const allowBackdrop = shouldCloseBackdropClick(e, pointerDownOnBackdropRef.current);
        pointerDownOnBackdropRef.current = false;
        if (allowBackdrop) requestClose('backdrop');
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[520px] bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] rounded-t-[16px] sm:rounded-[12px] shadow-xl max-h-[92dvh] sm:max-h-[90dvh] overflow-hidden border border-b-0 sm:border-b border-[#C4BBAF] dark:border-[#3E3931] flex flex-col min-w-0 outline-none modal-panel-enter"
      >
        <div className="bg-[#FAF6EF] dark:bg-[#141311] px-4 sm:px-6 py-3 sm:py-4 border-b border-[#C4BBAF] dark:border-[#3E3931] flex items-center justify-between gap-2">
          <h2 id="report-modal-title" className="font-serif font-bold text-base tracking-tight text-[#1F1B16] dark:text-[#F5F1EA]">
            Report an Item on Campus
          </h2>
          <button
            type="button"
            onClick={() => requestClose('button')}
            className="text-[#5C554C] dark:text-[#A8A095] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] transition-colors p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[10px] cursor-pointer"
            aria-label="Close report dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {showDiscardConfirm && (
          <ReportDiscardConfirm
            onKeepEditing={() => setShowDiscardConfirm(false)}
            onConfirmClose={() => {
              draft.flushDraftSave();
              setShowDiscardConfirm(false);
              onCloseRef.current();
            }}
          />
        )}

        <form
          onSubmit={handleSubmit}
          onBlur={() => draft.flushDraftSave()}
          className="p-4 sm:p-6 space-y-4 min-h-0 flex-1 overflow-y-auto"
        >
          <ReportIdentityBanner
            currentUser={currentUser}
            isOfficer={isOfficer}
            isSigningIn={isSigningIn}
            hasRestoredDraft={draft.hasRestoredDraft}
            saveNotice={saveNotice}
            formError={draft.formError}
            onStartSignIn={() => {
              setIsSigningIn(true);
              try {
                draft.saveDraftLocally(undefined, { immediate: true });
                onOpenLogin?.();
              } finally {
                setIsSigningIn(false);
              }
            }}
            onClearDraft={() => {
              revokeExtraBlobs();
              setPhotoOverrides(null);
              draft.clearDraft(true);
            }}
            onApplyPreset={draft.applyOfficerPreset}
          />

          <ReportDetailsFields
            reportType={draft.reportType}
            category={draft.category}
            title={draft.title}
            description={draft.description}
            brand={draft.brand}
            color={draft.color}
            isFoundStudentId={draft.isFoundStudentId}
            fieldClass={FIELD_INPUT}
            onSelectLost={() => {
              draft.setReportType('lost');
              draft.saveDraftLocally({ reportType: 'lost' });
            }}
            onSelectFound={() => {
              const nextHolding = resolveDefaultHoldingLocation(
                'found',
                draft.category,
                currentUser?.role,
                draft.holdingLocation === 'finder_holding' ? undefined : draft.holdingLocation
              );
              draft.setReportType('found');
              draft.setHoldingLocation(nextHolding);
              draft.saveDraftLocally({ reportType: 'found', holdingLocation: nextHolding });
            }}
            onChangeCategory={(v) => {
              draft.setCategory(v);
              draft.saveDraftLocally({ category: v });
            }}
            onChangeTitle={(v) => {
              draft.setTitle(v);
              draft.setFormError(null);
              draft.saveDraftLocally({ title: v });
            }}
            onChangeDescription={(v) => {
              draft.setDescription(v);
              draft.setFormError(null);
              draft.saveDraftLocally({ description: v });
            }}
            onChangeBrand={(v) => {
              draft.setBrand(v);
              draft.saveDraftLocally({ brand: v });
            }}
            onChangeColor={(v) => {
              draft.setColor(v);
              draft.saveDraftLocally({ color: v });
            }}
          />

          <ReportLocationFields
            reportType={draft.reportType}
            location={draft.location}
            locationIsOther={draft.locationIsOther}
            locationDetails={draft.locationDetails}
            dateLostOrFound={draft.dateLostOrFound}
            todayWat={todayWat}
            fieldClass={FIELD_INPUT}
            customLocationRef={customLocationRef}
            onSelectOtherLocation={(clearSaved) => {
              draft.selectOtherLocation();
              if (clearSaved) draft.saveDraftLocally({ location: '' });
            }}
            onSelectListedLocation={(value) => {
              draft.selectListedLocation(value);
              draft.saveDraftLocally({ location: value });
            }}
            onChangeCustomLocation={(value) => {
              draft.setLocation(value);
              draft.setFormError(null);
              draft.saveDraftLocally({ location: value });
            }}
            onChangeDate={(value) => {
              draft.setDateLostOrFound(value);
              draft.saveDraftLocally({ dateLostOrFound: value });
            }}
            onChangeLocationDetails={(value) => {
              draft.setLocationDetails(value);
              draft.saveDraftLocally({ locationDetails: value });
            }}
          />

          {/* Live Duplicate Nudge (same-type, score >= 85) */}
          {duplicateCandidates.length > 0 && (
            <div role="status" className="rounded-[10px] border border-[#E8A317]/45 bg-[#FEF7E9] dark:bg-[#2B210A] p-3 space-y-1.5">
              <p className="text-xs font-semibold text-[#7A5000] dark:text-[#F9CF7C] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Possible duplicate notice already posted</span>
              </p>
              <ul className="space-y-1 text-xs text-[#4A443C] dark:text-[#CEC7BB]">
                {duplicateCandidates.map((dup) => (
                  <li key={dup.item.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      <strong>{dup.item.title}</strong> · {dup.item.location} ({formatDateDDMMYYYY(dup.item.dateLostOrFound)})
                    </span>
                    <span className="shrink-0 font-mono text-[#7A5000] dark:text-[#F9CF7C]">{dup.result.score}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Live Possible Matches (opposite-type) */}
          {liveMatches.length > 0 && (
            <div role="status" className="rounded-[10px] border border-[#0F6E6E]/35 bg-[#E7F3F3] dark:bg-[#0D2D2D] p-3 space-y-1.5">
              <p className="text-xs font-semibold text-[var(--color-accent-ink)] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  {liveMatches.length} possible {draft.reportType === 'lost' ? 'found' : 'lost'} match{liveMatches.length > 1 ? 'es' : ''} already on the board!
                </span>
              </p>
              <ul className="space-y-1 text-xs text-[#1F1B16] dark:text-[#F5F1EA]">
                {liveMatches.map((m) => (
                  <li key={m.item.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      <strong>
                        {m.item.type === 'found' && m.item.category === 'student_id' ? 'A student ID card was found' : m.item.title}
                      </strong>{' '}
                      · {m.item.location}
                    </span>
                    <span className="shrink-0 font-mono text-[var(--color-accent-ink)]">{m.result.score}%</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-[#4A443C] dark:text-[#CEC7BB]">
                Check the Campus Feed before posting. Your item may already be listed.
              </p>
            </div>
          )}

          {draft.reportType === 'found' && (
            <FoundVerificationSection
              isFoundStudentId={draft.isFoundStudentId}
              verificationQuestion={draft.verificationQuestion}
              verificationAnswer={draft.verificationAnswer}
              holdingLocation={draft.holdingLocation}
              fieldClass={FIELD_INPUT}
              onChangeQuestion={(v) => {
                draft.setVerificationQuestion(v);
                draft.saveDraftLocally({ verificationQuestion: v });
              }}
              onChangeAnswer={draft.setVerificationAnswer}
              onChangeHoldingLocation={(v) => {
                draft.setHoldingLocation(v);
                draft.saveDraftLocally({ holdingLocation: v });
              }}
            />
          )}

          <PhotoUploadSection
            isFoundStudentId={draft.isFoundStudentId}
            isStudentId={draft.category === 'student_id'}
            isCompressing={draft.isCompressing || isLocalCompressing}
            compressionProgress={draft.compressionProgress}
            compressionResult={activeCoverPhoto}
            compressionResults={activePhotos}
            photoNotice={localPhotoNotice || draft.photoNotice}
            fileInputRef={fileInputRef}
            rotatingIndex={rotatingIndex}
            onImageChange={(e) => {
              if (photoOverrides && e.target.files) {
                void handleDropFiles(Array.from(e.target.files));
                e.target.value = '';
                return;
              }
              void draft.handleImageChange(e);
            }}
            onDropFiles={(files) => void handleDropFiles(files)}
            onRotatePhotoAt={(idx) => void handleRotatePhotoAt(idx)}
            onSetCoverPhoto={handleSetCoverPhoto}
            onRemoveImage={() => {
              revokeExtraBlobs();
              setPhotoOverrides(null);
              draft.setCompressionResult(null);
              if (fileInputRef.current) fileInputRef.current.value = '';
            }}
            onRemovePhotoAt={handleRemovePhotoAt}
            onPickerOpen={() => {
              pickerActiveRef.current = true;
            }}
            onPickerCancel={() => {
              pickerActiveRef.current = false;
              pickerReturnedAtRef.current = Date.now();
            }}
            onInvalidPreview={(message) => {
              draft.setFormError({ heading: 'Photo could not be previewed', detail: message });
            }}
          />

          <ReportModalFooter
            reportType={draft.reportType}
            currentUser={currentUser}
            isSubmitting={isSubmitting}
            isCompressing={draft.isCompressing || isLocalCompressing || rotatingIndex !== null}
            isSigningIn={isSigningIn}
            onSaveDraft={() => {
              draft.saveDraftLocally(undefined, { immediate: true });
              setSaveNotice('Draft saved locally (without private verification answer).');
              if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
              saveTimerRef.current = window.setTimeout(() => setSaveNotice(null), 3000);
            }}
            onCancel={() => requestClose('button')}
          />
        </form>
      </div>
    </div>,
    document.body
  );
};
