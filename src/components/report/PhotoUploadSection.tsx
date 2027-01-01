/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Multi-photo uploader with drag-and-drop zone, mobile Take Photo (capture="environment"),
 * Rotate 90° action, and Set as Cover reordering.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle, Lock, RotateCw, Star, Upload } from 'lucide-react';
import { isValidDisplayImageUrl, type CompressionResult } from '../../utils/imageCompressor.ts';

interface PhotoUploadSectionProps {
  isFoundStudentId: boolean;
  isStudentId?: boolean;
  isCompressing: boolean;
  compressionProgress?: number;
  compressionResult: CompressionResult | null;
  compressionResults?: CompressionResult[];
  photoNotice?: string | null;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onImageChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onDropFiles?: (files: File[]) => void;
  onRotatePhotoAt?: (index: number) => void;
  onSetCoverPhoto?: (index: number) => void;
  rotatingIndex?: number | null;
  onRemoveImage: () => void;
  onRemovePhotoAt?: (index: number) => void;
  onPickerOpen?: () => void;
  onPickerCancel?: () => void;
  onInvalidPreview?: (message: string) => void;
}

export const PhotoUploadSection: React.FC<PhotoUploadSectionProps> = ({
  isFoundStudentId,
  isStudentId = false,
  isCompressing,
  compressionProgress = 0,
  compressionResult,
  compressionResults,
  photoNotice,
  fileInputRef,
  onImageChange,
  onDropFiles,
  onRotatePhotoAt,
  onSetCoverPhoto,
  rotatingIndex = null,
  onRemoveImage,
  onRemovePhotoAt,
  onPickerOpen,
  onPickerCancel,
  onInvalidPreview,
}) => {
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set());
  const [isDragging, setIsDragging] = useState(false);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const pickerPendingRef = useRef(false);
  const cancelTimerRef = useRef<number | null>(null);
  const onPickerCancelRef = useRef(onPickerCancel);

  const activePhotos = compressionResults ?? (compressionResult ? [compressionResult] : []);

  useEffect(() => {
    onPickerCancelRef.current = onPickerCancel;
  }, [onPickerCancel]);

  useEffect(() => {
    setFailedUrls(new Set());
  }, [activePhotos.length]);

  useEffect(() => {
    const input = fileInputRef.current;
    if (!input) return;

    const handleNativeCancel = () => {
      if (!pickerPendingRef.current) return;
      pickerPendingRef.current = false;
      if (cancelTimerRef.current) {
        window.clearTimeout(cancelTimerRef.current);
        cancelTimerRef.current = null;
      }
      onPickerCancelRef.current?.();
    };

    const handleWindowFocusReturn = () => {
      if (!pickerPendingRef.current) return;
      if (cancelTimerRef.current) window.clearTimeout(cancelTimerRef.current);
      cancelTimerRef.current = window.setTimeout(() => {
        if (!pickerPendingRef.current) return;
        const hasChosenFile = Boolean(fileInputRef.current?.files?.length || cameraInputRef.current?.files?.length);
        pickerPendingRef.current = false;
        if (!hasChosenFile) {
          onPickerCancelRef.current?.();
        }
      }, 280);
    };

    input.addEventListener('cancel', handleNativeCancel);
    window.addEventListener('focus', handleWindowFocusReturn);
    return () => {
      input.removeEventListener('cancel', handleNativeCancel);
      window.removeEventListener('focus', handleWindowFocusReturn);
      if (cancelTimerRef.current) window.clearTimeout(cancelTimerRef.current);
    };
  }, [fileInputRef, isFoundStudentId, isStudentId]);

  if (isFoundStudentId || isStudentId) {
    return (
      <div className="border border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#141311] rounded-[10px] p-4 text-center text-sm text-[#4A443C] dark:text-[#CEC7BB]">
        <Lock className="w-5 h-5 text-[#5C554C] dark:text-[#A8A095] mx-auto mb-1.5" />
        <p className="font-medium text-[#1F1B16] dark:text-[#F5F1EA]">Photos of student ID cards are prohibited.</p>
        <p className="text-sm text-[#5C554C] dark:text-[#A8A095] mt-0.5">
          {isFoundStudentId
            ? 'Hand the physical ID card to the Main Gate Security Post.'
            : 'ID card photos contain personal details and cannot be uploaded.'}
        </p>
      </div>
    );
  }

  const canAddMore = activePhotos.length < 3;

  const handleOpenPicker = (mode: 'gallery' | 'camera') => {
    if (isCompressing || !canAddMore) return;
    pickerPendingRef.current = true;
    onPickerOpen?.();
    if (mode === 'camera') cameraInputRef.current?.click();
    else fileInputRef.current?.click();
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    pickerPendingRef.current = false;
    if (cancelTimerRef.current) {
      window.clearTimeout(cancelTimerRef.current);
      cancelTimerRef.current = null;
    }
    if (!e.target.files || e.target.files.length === 0) {
      e.target.value = '';
      onPickerCancelRef.current?.();
      return;
    }
    onImageChange(e);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isCompressing && canAddMore) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (isCompressing || !canAddMore) return;
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
    if (files.length > 0 && onDropFiles) {
      onDropFiles(files);
    }
  };

  const handleRemoveAt = (idx: number) => {
    if (onRemovePhotoAt) {
      onRemovePhotoAt(idx);
    } else {
      onRemoveImage();
    }
    triggerButtonRef.current?.focus();
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`border border-dashed rounded-[10px] p-4 text-center transition-colors ${
        isDragging
          ? 'border-[#0F6E6E] bg-[#E7F3F3]/60 dark:bg-[#0D2D2D]/60'
          : 'border-[#857C70] dark:border-[#787065] hover:border-[#0F6E6E] bg-[#FAF6EF]/40 dark:bg-[#141311]/40'
      }`}
    >
      <input
        ref={fileInputRef}
        id="report-photo-upload"
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/*"
        onChange={handleFileInputChange}
        tabIndex={-1}
        aria-hidden="true"
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        id="report-photo-camera"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileInputChange}
        tabIndex={-1}
        aria-hidden="true"
        className="hidden"
      />

      <div className="space-y-2.5">
        <div className="space-y-1">
          <p className="text-sm font-medium text-[#1F1B16] dark:text-[#F5F1EA]">
            {activePhotos.length === 0
              ? 'Attach Photos (Optional, up to 3)'
              : canAddMore
                ? `Add Another Photo (${activePhotos.length}/3)`
                : 'Maximum 3 Photos Attached'}
          </p>
          <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">
            {isDragging ? 'Drop photos here to attach' : 'Drag & drop here, take a photo, or pick from gallery. Compressed on device.'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleOpenPicker('camera')}
            disabled={isCompressing || !canAddMore}
            className="min-h-[44px] px-3 py-2 rounded-[10px] border border-[#0F6E6E]/40 bg-white dark:bg-[#1E1C18] hover:bg-[#E7F3F3] dark:hover:bg-[#0D2D2D] text-xs font-semibold text-[var(--color-accent-ink)] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 btn-campus"
          >
            <Camera className="w-4 h-4 shrink-0" />
            <span>Take Photo</span>
          </button>
          <button
            ref={triggerButtonRef}
            type="button"
            onClick={() => handleOpenPicker('gallery')}
            disabled={isCompressing || !canAddMore}
            className="min-h-[44px] px-3 py-2 rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#1E1C18] hover:bg-[#F5EFE4] dark:hover:bg-[#28241F] text-xs font-semibold text-[#1F1B16] dark:text-[#F5F1EA] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 btn-campus"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Gallery</span>
          </button>
        </div>
      </div>

      {isCompressing && (
        <p role="status" className="text-sm text-[var(--color-accent-ink)] font-medium mt-2.5">
          Compressing photo in device memory{compressionProgress > 0 ? ` (${compressionProgress}%)` : ''}...
        </p>
      )}

      {photoNotice && (
        <p role="status" className="mt-2.5 text-xs font-medium text-[#7A5000] dark:text-[#F9CF7C] bg-[#FEF7E9] dark:bg-[#2B210A] border border-[#E8A317]/35 rounded-[8px] px-3 py-2 text-left">
          {photoNotice}
        </p>
      )}

      {activePhotos.length > 0 && (
        <div className="mt-3 space-y-2">
          {activePhotos.map((photo, idx) => {
            const validPreviewUrl =
              isValidDisplayImageUrl(photo.previewUrl) && !failedUrls.has(photo.previewUrl)
                ? photo.previewUrl
                : null;
            if (!validPreviewUrl) return null;
            const isRotatingThis = rotatingIndex === idx;
            return (
              <div
                key={photo.previewUrl}
                className="bg-white dark:bg-[#1E1C18] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-2.5 text-sm text-[#1F1B16] dark:text-[#F5F1EA] text-left space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <img
                      src={validPreviewUrl}
                      alt={`Uploaded item preview ${idx + 1}`}
                      className="w-12 h-12 object-cover rounded-[8px] border border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#141311] shrink-0"
                      loading="eager"
                      decoding="async"
                      width={48}
                      height={48}
                      onLoad={(e) => {
                        if (e.currentTarget.naturalWidth === 0) {
                          setFailedUrls((prev) => new Set(prev).add(photo.previewUrl));
                          handleRemoveAt(idx);
                          onInvalidPreview?.('Selected image could not be displayed. Choose a different photo.');
                        }
                      }}
                      onError={() => {
                        setFailedUrls((prev) => new Set(prev).add(photo.previewUrl));
                        handleRemoveAt(idx);
                        onInvalidPreview?.('Selected image could not be displayed. Choose a different photo.');
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold block text-sm truncate">
                        Photo {idx + 1}{idx === 0 ? ' (Cover)' : ''} · {photo.compressedSizeKb} KB
                      </span>
                      <span className="text-xs text-[#5C554C] dark:text-[#A8A095] block truncate">
                        From {photo.originalSizeKb} KB (-{photo.reductionPercentage}%)
                      </span>
                    </div>
                  </div>
                  <CheckCircle className="hidden sm:block w-5 h-5 text-[#2F7D4F] shrink-0" aria-hidden="true" />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#C4BBAF]/50 dark:border-[#3E3931]/60">
                  {idx > 0 && onSetCoverPhoto && (
                    <button
                      type="button"
                      disabled={isCompressing || isRotatingThis}
                      onClick={() => onSetCoverPhoto(idx)}
                      className="min-h-[40px] px-2.5 rounded-[8px] border border-[#C4BBAF] dark:border-[#3E3931] text-xs font-medium text-[#1F1B16] dark:text-[#F5F1EA] hover:border-[#0F6E6E] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Star className="w-3.5 h-3.5 text-[#E8A317]" />
                      <span>Set as Cover</span>
                    </button>
                  )}
                  {onRotatePhotoAt && (
                    <button
                      type="button"
                      disabled={isCompressing || isRotatingThis}
                      onClick={() => onRotatePhotoAt(idx)}
                      className="min-h-[40px] px-2.5 rounded-[8px] border border-[#C4BBAF] dark:border-[#3E3931] text-xs font-medium text-[#1F1B16] dark:text-[#F5F1EA] hover:border-[#0F6E6E] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCw className={`w-3.5 h-3.5 ${isRotatingThis ? 'animate-spin' : ''}`} />
                      <span>{isRotatingThis ? 'Rotating…' : 'Rotate 90°'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isRotatingThis}
                    onClick={() => handleRemoveAt(idx)}
                    className="ml-auto text-xs font-semibold text-[#9B1C1C] dark:text-[#F87171] hover:underline min-h-[40px] px-2.5 cursor-pointer disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
