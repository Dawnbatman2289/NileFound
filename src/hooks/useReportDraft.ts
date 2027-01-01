import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  HoldingLocation,
  IntakeChannel,
  ItemCategory,
  ItemType,
  ReportPrefill,
  UserRole,
} from '../types/index.ts';
import { detectPii } from '../utils/piiDetector.ts';
import {
  compressImageFile,
  CompressionResult,
  isSupportedImageFile,
  MAX_CANVAS_BOUND,
} from '../utils/imageCompressor.ts';
import { getTodayWatIsoDate } from '../utils/dateFormatter.ts';
import { buildInitialReportFields, OfficerIntakePreset, resolveDefaultHoldingLocation } from '../utils/reportPresets.ts';
import { reportError } from '../components/ErrorBoundary.tsx';
import { isListedLocation, MIN_CUSTOM_LOCATION_LENGTH, normalizeCustomLocation } from '../config/locations.ts';

const DRAFT_STORAGE_KEY = 'nilefound_report_draft_v1';
const OFFICER_DEFAULTS_STORAGE_KEY = 'nilefound_officer_defaults_v1';
const DRAFT_SAVE_DEBOUNCE_MS = 300;

export interface StickyOfficerDefaults {
  holdingLocation?: HoldingLocation;
  location?: string;
  intakeChannel?: IntakeChannel;
}

export function loadStickyOfficerDefaults(): StickyOfficerDefaults {
  try {
    const raw = localStorage.getItem(OFFICER_DEFAULTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StickyOfficerDefaults;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function saveStickyOfficerDefaults(defaults: StickyOfficerDefaults): void {
  try {
    localStorage.setItem(OFFICER_DEFAULTS_STORAGE_KEY, JSON.stringify(defaults));
  } catch (err) {
    reportError('Save sticky officer defaults failed', err);
  }
}

interface UseReportDraftOptions {
  isOpen: boolean;
  initialPrefill?: ReportPrefill | null;
  userRole?: UserRole | null;
  onDraftSaved: () => void;
  onDraftCleared?: () => void;
}

export interface ReportFormError {
  heading: string;
  detail: string;
}

export function validateReportInputs(fields: {
  category: ItemCategory | '';
  location: string;
  title: string;
  locationDetails: string;
  description: string;
  verificationQuestion: string;
  /** True when the reporter chose "Other place" and typed the location. */
  locationIsOther?: boolean;
}): ReportFormError | null {
  if (!fields.category) {
    return { heading: 'Missing item category', detail: 'Select an item category before continuing.' };
  }
  const customLocation = normalizeCustomLocation(fields.location);
  const isCustom = Boolean(fields.locationIsOther) || (customLocation.length > 0 && !isListedLocation(fields.location));
  if (!fields.location.trim() && !isCustom) {
    return { heading: 'Missing campus location', detail: 'Select where the item was lost or found.' };
  }
  if (isCustom && customLocation.length < MIN_CUSTOM_LOCATION_LENGTH) {
    return {
      heading: 'Tell us where it was',
      detail: 'Type the building or place (at least 2 characters), or pick one from the list.',
    };
  }
  const piiChecks: Array<{ text: string; fallback: string }> = [
    ...(isCustom ? [{ text: customLocation, fallback: 'Remove personal details from the place name.' }] : []),
    { text: fields.title, fallback: 'Remove personal details before submitting.' },
    { text: fields.locationDetails, fallback: 'Remove personal details from Specific Spot.' },
    { text: fields.description, fallback: 'Remove personal details before submitting.' },
    { text: fields.verificationQuestion, fallback: 'Remove personal details before submitting.' },
  ];
  for (const check of piiChecks) {
    if (!check.text.trim()) continue;
    const result = detectPii(check.text);
    if (result.hasPii) {
      return { heading: 'Personal details detected', detail: result.errorMessage || check.fallback };
    }
  }
  return null;
}

type DraftPayload = {
  reportType: ItemType;
  title: string;
  category: ItemCategory | '';
  location: string;
  locationDetails: string;
  description: string;
  dateLostOrFound: string;
  holdingLocation: HoldingLocation;
  verificationQuestion: string;
  refCode?: string;
  brand?: string;
  color?: string;
  intakeChannel?: IntakeChannel;
};

export function useReportDraft({ isOpen, initialPrefill, userRole, onDraftSaved, onDraftCleared }: UseReportDraftOptions) {
  const [reportType, setReportType] = useState<ItemType>('lost');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory | ''>('');
  const [location, setLocation] = useState<string>('');
  // True after the reporter picks "Other place". The text typed in `location` is the place name.
  const [otherLocationChosen, setOtherLocationChosen] = useState(false);
  const [locationDetails, setLocationDetails] = useState('');
  const [description, setDescription] = useState('');
  const [dateLostOrFound, setDateLostOrFound] = useState(() => getTodayWatIsoDate());
  const [holdingLocation, setHoldingLocation] = useState<HoldingLocation>('finder_holding');
  const [verificationQuestion, setVerificationQuestion] = useState('');
  const [verificationAnswer, setVerificationAnswer] = useState('');
  const [refCode, setRefCode] = useState('');
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [intakeChannel, setIntakeChannel] = useState<IntakeChannel>('student_post');
  const [compressionResults, setCompressionResultsState] = useState<CompressionResult[]>([]);
  const [isCompressing, setIsCompressing] = useState(false);
  const [compressionProgress, setCompressionProgress] = useState(0);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const [formError, setFormError] = useState<ReportFormError | null>(null);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);

  const previewUrlsRef = useRef<string[]>([]);
  const compressionCountRef = useRef(0);
  const draftSaveTimerRef = useRef<number | null>(null);
  const pendingDraftRef = useRef<DraftPayload | null>(null);

  const flushDraftSave = useCallback(() => {
    if (draftSaveTimerRef.current !== null) {
      window.clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }
    const payload = pendingDraftRef.current;
    if (!payload) return;
    pendingDraftRef.current = null;
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
      onDraftSavedRef.current();
    } catch (err) {
      reportError('Save report draft failed', err);
    }
  }, []);

  const setCompressionResults = useCallback((next: CompressionResult[]) => {
    const nextUrls = new Set(next.map((r) => r.previewUrl));
    previewUrlsRef.current.forEach((url) => {
      if (!nextUrls.has(url) && url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    });
    previewUrlsRef.current = next.map((r) => r.previewUrl);
    compressionCountRef.current = next.length;
    setCompressionResultsState(next);
  }, []);

  const setCompressionResult = useCallback(
    (next: CompressionResult | null) => {
      setPhotoNotice(null);
      setCompressionResults(next ? [next] : []);
    },
    [setCompressionResults]
  );

  const removePhotoAt = useCallback(
    (index: number) => {
      setPhotoNotice(null);
      setCompressionResultsState((prev) => {
        const removed = prev[index];
        if (removed?.previewUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(removed.previewUrl);
        }
        const next = prev.filter((_, idx) => idx !== index);
        previewUrlsRef.current = next.map((r) => r.previewUrl);
        compressionCountRef.current = next.length;
        return next;
      });
    },
    []
  );

  const compressionResult = compressionResults[0] ?? null;

  useEffect(() => {
    return () => {
      if (draftSaveTimerRef.current !== null) {
        window.clearTimeout(draftSaveTimerRef.current);
        draftSaveTimerRef.current = null;
      }
      if (pendingDraftRef.current) {
        try {
          localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(pendingDraftRef.current));
        } catch {
          // ignore unload storage errors
        }
        pendingDraftRef.current = null;
      }
      previewUrlsRef.current.forEach((url) => {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      });
      previewUrlsRef.current = [];
    };
  }, []);

  const wasOpenRef = useRef(false);
  const onDraftSavedRef = useRef(onDraftSaved);
  const onDraftClearedRef = useRef(onDraftCleared);
  const userRoleRef = useRef(userRole);
  useEffect(() => {
    onDraftSavedRef.current = onDraftSaved;
    onDraftClearedRef.current = onDraftCleared;
    userRoleRef.current = userRole;
  }, [onDraftSaved, onDraftCleared, userRole]);

  const isStudentId = category === 'student_id';
  const isFoundStudentId = reportType === 'found' && isStudentId;

  const resetEmptyFields = useCallback((prefill?: ReportPrefill | null) => {
    const isOfficer = userRoleRef.current === 'security' || userRoleRef.current === 'admin';
    const sticky = isOfficer ? loadStickyOfficerDefaults() : {};
    const defaults = buildInitialReportFields(
      prefill ?? (sticky.holdingLocation || sticky.location ? {
        holdingLocation: sticky.holdingLocation,
        location: sticky.location,
      } : null),
      userRoleRef.current
    );
    setReportType(defaults.type);
    setCategory(defaults.category);
    setLocation(defaults.location);
    setOtherLocationChosen(Boolean(defaults.location) && !isListedLocation(defaults.location));
    setTitle(defaults.title);
    setLocationDetails('');
    setDescription('');
    setDateLostOrFound(getTodayWatIsoDate());
    setHoldingLocation(defaults.holdingLocation);
    setVerificationQuestion('');
    setVerificationAnswer('');
    setRefCode('');
    setBrand('');
    setColor('');
    setIntakeChannel(isOfficer ? (sticky.intakeChannel ?? 'desk_walkin') : 'student_post');
    setCompressionResult(null);
  }, [setCompressionResult]);

  useEffect(() => {
    if (isFoundStudentId) {
      setHoldingLocation('security_main_gate');
    }
    if (isStudentId) {
      setCompressionResult(null);
    }
  }, [isFoundStudentId, isStudentId, setCompressionResult]);

  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) {
        flushDraftSave();
      }
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setFormError(null);
    setPhotoNotice(null);
    if (initialPrefill) {
      resetEmptyFields(initialPrefill);
      setHasRestoredDraft(false);
      return;
    }
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<DraftPayload>;
        if (parsed.title || parsed.description || parsed.category || parsed.location) {
          setReportType(parsed.reportType || (userRoleRef.current === 'security' ? 'found' : 'lost'));
          setTitle(parsed.title || '');
          setCategory(parsed.category || '');
          setLocation(parsed.location || '');
          setOtherLocationChosen(Boolean(parsed.location) && !isListedLocation(parsed.location));
          setLocationDetails(parsed.locationDetails || '');
          setDescription(parsed.description || '');
          setDateLostOrFound(parsed.dateLostOrFound || getTodayWatIsoDate());
          setHoldingLocation(
            parsed.holdingLocation ||
              resolveDefaultHoldingLocation(parsed.reportType || 'lost', parsed.category || '', userRoleRef.current)
          );
          setVerificationQuestion(parsed.verificationQuestion || '');
          // Security rule: never persist or restore secret verification answers from localStorage.
          setVerificationAnswer('');
          setRefCode(parsed.refCode || '');
          setBrand(parsed.brand || '');
          setColor(parsed.color || '');
          setIntakeChannel(parsed.intakeChannel || 'student_post');
          setCompressionResult(null);
          setHasRestoredDraft(true);
          return;
        }
      }
    } catch (err) {
      reportError('Restore report draft failed', err);
    }
    resetEmptyFields(null);
    setHasRestoredDraft(false);
  }, [isOpen, initialPrefill, resetEmptyFields, flushDraftSave, setCompressionResult]);

  const saveDraftLocally = useCallback(
    (overrides?: Partial<DraftPayload>, options?: { immediate?: boolean }) => {
      const draftData: DraftPayload = {
        reportType: overrides?.reportType ?? reportType,
        title: overrides?.title ?? title,
        category: overrides?.category ?? category,
        location: overrides?.location ?? location,
        locationDetails: overrides?.locationDetails ?? locationDetails,
        description: overrides?.description ?? description,
        dateLostOrFound: overrides?.dateLostOrFound ?? dateLostOrFound,
        holdingLocation: overrides?.holdingLocation ?? holdingLocation,
        verificationQuestion: overrides?.verificationQuestion ?? verificationQuestion,
        ...(overrides?.refCode ?? refCode ? { refCode: overrides?.refCode ?? refCode } : {}),
        ...(overrides?.brand ?? brand ? { brand: overrides?.brand ?? brand } : {}),
        ...(overrides?.color ?? color ? { color: overrides?.color ?? color } : {}),
        ...(overrides?.intakeChannel ?? intakeChannel ? { intakeChannel: overrides?.intakeChannel ?? intakeChannel } : {}),
      };
      pendingDraftRef.current = draftData;

      if (options?.immediate) {
        flushDraftSave();
        return;
      }

      if (draftSaveTimerRef.current !== null) {
        window.clearTimeout(draftSaveTimerRef.current);
      }
      draftSaveTimerRef.current = window.setTimeout(() => {
        draftSaveTimerRef.current = null;
        flushDraftSave();
      }, DRAFT_SAVE_DEBOUNCE_MS);
    },
    [
      reportType,
      title,
      category,
      location,
      locationDetails,
      description,
      dateLostOrFound,
      holdingLocation,
      verificationQuestion,
      refCode,
      brand,
      color,
      intakeChannel,
      flushDraftSave,
    ]
  );

  const clearDraft = useCallback((resetFields = false) => {
    if (draftSaveTimerRef.current !== null) {
      window.clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }
    pendingDraftRef.current = null;
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch (err) {
      reportError('Clear draft storage failed', err);
    }
    setHasRestoredDraft(false);
    onDraftClearedRef.current?.();
    if (resetFields) resetEmptyFields();
  }, [resetEmptyFields]);

  const handleImageChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      e.target.value = '';
      if (files.length === 0 || isStudentId) return;
      const remainingSlots = Math.max(0, 3 - compressionCountRef.current);
      if (remainingSlots === 0) {
        setPhotoNotice('Only 3 photos allowed. Remove one to add another.');
        return;
      }
      const trimmedCount = Math.max(0, files.length - remainingSlots);
      const chosen = files.slice(0, remainingSlots);
      for (const file of chosen) {
        if (!isSupportedImageFile(file)) {
          setFormError({ heading: 'Unsupported image file', detail: 'Choose JPEG, PNG, or WebP images no larger than 5MB each.' });
          return;
        }
      }
      try {
        setIsCompressing(true);
        setCompressionProgress(0);
        setFormError(null);
        setPhotoNotice(null);
        const compressedBatch: CompressionResult[] = [];
        for (let i = 0; i < chosen.length; i += 1) {
          const result = await compressImageFile(chosen[i], MAX_CANVAS_BOUND, 0.72, (pct) => {
            const overall = Math.round(((i + pct / 100) / chosen.length) * 100);
            setCompressionProgress(overall);
          });
          compressedBatch.push(result);
        }
        setCompressionResultsState((prev) => {
          const combined = [...prev, ...compressedBatch];
          const kept = combined.slice(0, 3);
          const overflow = combined.slice(3);
          overflow.forEach((item) => {
            if (item.previewUrl.startsWith('blob:')) {
              URL.revokeObjectURL(item.previewUrl);
            }
          });
          previewUrlsRef.current = kept.map((r) => r.previewUrl);
          compressionCountRef.current = kept.length;
          return kept;
        });
        if (trimmedCount > 0) {
          setPhotoNotice('Only 3 photos allowed. Kept the first 3 photos.');
        }
      } catch (err: unknown) {
        setFormError({
          heading: 'Photo could not be attached',
          detail: err instanceof Error ? err.message : 'Photo too large. Try a smaller JPEG, PNG, or WebP file.',
        });
      } finally {
        setIsCompressing(false);
        setCompressionProgress(0);
      }
    },
    [isStudentId]
  );

  const selectListedLocation = useCallback((value: string) => {
    setOtherLocationChosen(false);
    setLocation(value);
  }, []);

  const selectOtherLocation = useCallback(() => {
    setOtherLocationChosen(true);
    // Start empty so the reporter types the place; a listed value must not linger in the text box.
    setLocation((prev) => (isListedLocation(prev) ? '' : prev));
  }, []);

  // Typing a listed place name by hand snaps back to the normal list entry.
  const locationIsOther = otherLocationChosen && !isListedLocation(location);

  const applyOfficerPreset = useCallback((preset: OfficerIntakePreset) => {
    // Use neutral verified campus locations (avoid unverified Student Affairs = Nile House claim).
    const defaultLoc =
      preset.holdingLocation === 'student_affairs_office'
        ? 'Student Centre'
        : preset.holdingLocation === 'library_desk'
          ? 'Nile Main Library'
          : 'Main Campus Gate';
    setReportType(preset.type);
    setCategory(preset.category);
    setTitle(preset.title);
    setLocation((prev) => {
      const next = prev || defaultLoc;
      if (!prev) setOtherLocationChosen(false);
      return next;
    });
    setDescription((prev) => prev.trim() || preset.descriptionHint);
    setHoldingLocation(preset.holdingLocation);
    if (preset.defaultChannel) {
      setIntakeChannel(preset.defaultChannel);
    }
    if (preset.verificationQuestion) {
      setVerificationQuestion(preset.verificationQuestion);
    }
    if (preset.category === 'student_id') {
      setCompressionResult(null);
    }
    setFormError(null);
  }, [setCompressionResult]);

  const isDirty = Boolean(
    title.trim() ||
    description.trim() ||
    locationDetails.trim() ||
    verificationQuestion.trim() ||
    verificationAnswer.trim() ||
    brand.trim() ||
    color.trim() ||
    compressionResults.length > 0 ||
    category !== '' ||
    location !== '' ||
    locationIsOther
  );

  return {
    reportType, setReportType,
    title, setTitle,
    category, setCategory,
    location, setLocation,
    locationIsOther, selectListedLocation, selectOtherLocation,
    locationDetails, setLocationDetails,
    description, setDescription,
    dateLostOrFound, setDateLostOrFound,
    holdingLocation, setHoldingLocation,
    verificationQuestion, setVerificationQuestion,
    verificationAnswer, setVerificationAnswer,
    refCode, setRefCode,
    brand, setBrand,
    color, setColor,
    intakeChannel, setIntakeChannel,
    compressionResult, setCompressionResult,
    compressionResults, removePhotoAt,
    isCompressing,
    compressionProgress,
    photoNotice,
    hasRestoredDraft,
    formError, setFormError,
    isFoundStudentId,
    isDirty,
    saveDraftLocally,
    flushDraftSave,
    clearDraft,
    handleImageChange,
    applyOfficerPreset,
  };
}
