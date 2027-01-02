/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Officer Rapid Intake Desk Modal for logging BOTH Found (desk hand-in)
 * and Lost (walk-in / phone / WhatsApp / email / patrol) items.
 *
 * Privacy isolation:
 * - Public `/items/{id}` receives ONLY non-PII metadata (+ optional refCode, intakeChannel, brand, color).
 * - Staff-only `/items/{id}/private/intake` receives shelfBin, walk-in finder/owner contact, and staffNotes.
 * - Found Student ID cards strictly enforce security_main_gate custody and block photos.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  BookOpen,
  Briefcase,
  Calculator,
  Camera,
  Check,
  CreditCard,
  CupSoda,
  HardDrive,
  Headphones,
  Key,
  Package,
  Printer,
  RefreshCw,
  RotateCw,
  Shirt,
  Smartphone,
  Sparkles,
  Trash2,
  Umbrella,
  Upload,
  Wallet,
  Watch,
  X,
} from 'lucide-react';
import {
  CampusItem,
  DESK_HOLDING_LOCATIONS,
  HoldingLocation,
  IntakeChannel,
  ItemCategory,
  ItemIntakeRecord,
  ItemType,
} from '../../types/index.ts';
import { CATEGORIES } from '../../config/catalog.ts';
import {
  isListedLocation,
  NILE_LOCATION_GROUPS,
  normalizeCustomLocation,
  OTHER_LOCATION_LABEL,
  OTHER_LOCATION_VALUE,
} from '../../config/locations.ts';
import {
  generateRefCode,
  OFFICER_INTAKE_PRESETS,
  type OfficerIntakePreset,
} from '../../utils/reportPresets.ts';
import {
  formatHoldingLocationShort,
  formatIntakeChannelLabel,
  formatCategoryLabel,
} from '../../utils/labels.ts';
import {
  loadStickyOfficerDefaults,
  saveStickyOfficerDefaults,
} from '../../hooks/useReportDraft.ts';
import { getTodayWatIsoDate } from '../../utils/dateFormatter.ts';
import { detectPii } from '../../utils/piiDetector.ts';
import {
  compressImageFile,
  isSupportedImageFile,
  rotateImageFile90,
} from '../../utils/imageCompressor.ts';
import {
  findDuplicateCandidates,
  findLiveMatches,
  type RankedItemMatch,
} from '../../utils/matching.ts';
import { fetchMatchCandidatesFromFirestore } from '../../services/firestore/items.ts';
import type { OfficerIntakeFields } from '../../services/firestore/intake.ts';
import {
  ADMIN_ACCENT_TEXT,
  ADMIN_BTN_AMBER,
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_SECONDARY,
  ADMIN_CARD,
  ADMIN_INPUT,
  ADMIN_LABEL,
  ADMIN_SELECT,
  isPointerOutsideDialog,
} from './adminStyles.ts';

interface OfficerIntakeModalProps {
  initialType: ItemType;
  items: CampusItem[];
  isDemoMode?: boolean;
  onCreateOfficerItem: (params: {
    item: Omit<CampusItem, 'id' | 'status' | 'createdAt'> & { id?: string; createdAt?: string };
    intake?: OfficerIntakeFields;
    intakeChannel?: IntakeChannel;
  }) => Promise<CampusItem>;
  onInspectMatch?: (item: CampusItem) => void;
  onSavedAndPrint: (savedItem: CampusItem, intakeRecord: ItemIntakeRecord) => void;
  onSavedKeepOpen?: (savedItem: CampusItem) => void;
  onClose: () => void;
  onSuccessNotice: (msg: string) => void;
  onErrorNotice: (msg: string) => void;
}

interface AttachedPhoto {
  id: string;
  originalFile: File;
  file: File;
  thumbFile: File;
  previewUrl: string;
}

const OFFICER_CHANNELS: readonly IntakeChannel[] = [
  'desk_walkin',
  'phone',
  'whatsapp',
  'email',
  'patrol',
];

const QUICK_COLORS: readonly string[] = [
  'Black',
  'White',
  'Silver',
  'Blue',
  'Red',
  'Green',
  'Gold',
  'Brown',
];

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  CreditCard,
  Smartphone,
  Headphones,
  BatteryCharging,
  Calculator,
  HardDrive,
  Wallet,
  Key,
  Briefcase,
  CupSoda,
  Watch,
  Umbrella,
  Shirt,
  BookOpen,
  Package,
};

function getCurrentWatTimeHHMM(): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Lagos',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(11, 16);
  }
}

function resolveCreatedAtIso(dateStr: string, timeStr: string): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : getTodayWatIsoDate();
  const safeTime = /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : getCurrentWatTimeHHMM();
  // West Africa Time is UTC+1 year-round (no DST)
  const parsed = new Date(`${safeDate}T${safeTime}:00+01:00`);
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString();
  return parsed.toISOString();
}

export const OfficerIntakeModal: React.FC<OfficerIntakeModalProps> = ({
  initialType,
  items,
  isDemoMode = false,
  onCreateOfficerItem,
  onInspectMatch,
  onSavedAndPrint,
  onSavedKeepOpen,
  onClose,
  onSuccessNotice,
  onErrorNotice,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const pointerOutsideRef = useRef(false);
  const submittingRef = useRef(false);
  const remoteCandidatesCacheRef = useRef<Map<string, CampusItem[]>>(new Map());
  const photosRef = useRef<AttachedPhoto[]>([]);

  const stickyDefaults = useMemo(() => loadStickyOfficerDefaults(), []);
  const todayWat = useMemo(() => getTodayWatIsoDate(), []);

  const initialDesk: HoldingLocation =
    stickyDefaults.holdingLocation && DESK_HOLDING_LOCATIONS.includes(stickyDefaults.holdingLocation)
      ? stickyDefaults.holdingLocation
      : 'security_main_gate';

  const initialChannel: IntakeChannel =
    stickyDefaults.intakeChannel && OFFICER_CHANNELS.includes(stickyDefaults.intakeChannel)
      ? stickyDefaults.intakeChannel
      : 'desk_walkin';

  const initialLoc = stickyDefaults.location && isListedLocation(stickyDefaults.location)
    ? stickyDefaults.location
    : '';

  const [itemType, setItemType] = useState<ItemType>(initialType);
  const [holdingLocation, setHoldingLocation] = useState<HoldingLocation>(initialDesk);
  const [intakeChannel, setIntakeChannel] = useState<IntakeChannel>(initialChannel);
  const [refCode, setRefCode] = useState<string>(() => generateRefCode());
  const [category, setCategory] = useState<ItemCategory | ''>('phone_tech');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [shelfBin, setShelfBin] = useState('');
  const [locationSelect, setLocationSelect] = useState<string>(initialLoc || 'Main Campus Gate');
  const [customLocationText, setCustomLocationText] = useState('');
  const [locationDetails, setLocationDetails] = useState('');
  const [dateLostOrFound, setDateLostOrFound] = useState<string>(todayWat);
  const [intakeTime, setIntakeTime] = useState<string>(() => getCurrentWatTimeHHMM());
  const [verificationQuestion, setVerificationQuestion] = useState('');
  const [verificationAnswer, setVerificationAnswer] = useState('');

  // Staff-only private intake contact fields (NEVER written to /items)
  const [finderAnonymous, setFinderAnonymous] = useState(false);
  const [finderName, setFinderName] = useState('');
  const [finderContact, setFinderContact] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerMatricOrStaffId, setOwnerMatricOrStaffId] = useState('');
  const [ownerContact, setOwnerContact] = useState('');
  const [staffNotes, setStaffNotes] = useState('');

  // Photos (Found mode, non-student_id)
  const [photos, setPhotos] = useState<AttachedPhoto[]>([]);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);

  // Validation & feedback
  const [formError, setFormError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [remoteCandidates, setRemoteCandidates] = useState<CampusItem[]>([]);
  const [mobileMatchesExpanded, setMobileMatchesExpanded] = useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);

  const isFoundStudentId = itemType === 'found' && category === 'student_id';
  const effectiveHoldingLocation: HoldingLocation = isFoundStudentId
    ? 'security_main_gate'
    : holdingLocation;
  const effectiveTitle = isFoundStudentId ? 'A student ID card was found' : title;
  const resolvedLocation = locationSelect === OTHER_LOCATION_VALUE
    ? normalizeCustomLocation(customLocationText)
    : locationSelect;

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // Open native modal dialog once mounted & clean up blob URLs on unmount
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // Strict dev double mount guard
      }
    }
    const focusTimer = window.setTimeout(() => titleInputRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(focusTimer);
      photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      if (dialog.open) dialog.close();
    };
  }, []);

  // Persist sticky officer desk/channel/location
  useEffect(() => {
    if (!isFoundStudentId) {
      saveStickyOfficerDefaults({
        holdingLocation: effectiveHoldingLocation,
        intakeChannel,
        location: locationSelect !== OTHER_LOCATION_VALUE && locationSelect ? locationSelect : undefined,
      });
    }
  }, [effectiveHoldingLocation, intakeChannel, locationSelect, isFoundStudentId]);

  // Drop attached photos if officer switches to Found Student ID
  useEffect(() => {
    if (isFoundStudentId && photos.length > 0) {
      photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setPhotos([]);
    }
  }, [isFoundStudentId, photos]);

  // Fetch bounded opposite-type match candidates from Firestore when (type, category) changes
  useEffect(() => {
    if (isDemoMode || !category) {
      setRemoteCandidates([]);
      return;
    }
    const oppositeType: ItemType = itemType === 'found' ? 'lost' : 'found';
    const cacheKey = `${oppositeType}:${category}`;
    const cached = remoteCandidatesCacheRef.current.get(cacheKey);
    if (cached) {
      setRemoteCandidates(cached);
      return;
    }
    let cancelled = false;
    fetchMatchCandidatesFromFirestore(oppositeType, category, 25)
      .then((list) => {
        if (cancelled) return;
        remoteCandidatesCacheRef.current.set(cacheKey, list);
        setRemoteCandidates(list);
      })
      .catch(() => {
        if (!cancelled) setRemoteCandidates([]);
      });
    return () => {
      cancelled = true;
    };
  }, [itemType, category, isDemoMode]);

  // Debounced live matching draft
  const [debouncedDraft, setDebouncedDraft] = useState({
    title: effectiveTitle,
    description,
    location: resolvedLocation,
    brand,
    color,
    category,
    type: itemType,
    dateLostOrFound,
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedDraft({
        title: effectiveTitle,
        description,
        location: resolvedLocation,
        brand,
        color,
        category,
        type: itemType,
        dateLostOrFound,
      });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [effectiveTitle, description, resolvedLocation, brand, color, category, itemType, dateLostOrFound]);

  const matchPool = useMemo(() => {
    const map = new Map<string, CampusItem>();
    for (const item of items) map.set(item.id, item);
    for (const item of remoteCandidates) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return [...map.values()];
  }, [items, remoteCandidates]);

  const liveMatches: RankedItemMatch[] = useMemo(() => {
    if (!debouncedDraft.category && !debouncedDraft.title.trim()) return [];
    return findLiveMatches(debouncedDraft, matchPool, 4);
  }, [debouncedDraft, matchPool]);

  const duplicateMatches: RankedItemMatch[] = useMemo(() => {
    if (!debouncedDraft.category || !debouncedDraft.title.trim()) return [];
    return findDuplicateCandidates(debouncedDraft, matchPool, 2);
  }, [debouncedDraft, matchPool]);

  // Live inline PII warning on public fields only
  const publicPiiWarning = useMemo(() => {
    const checks = [
      { label: 'Title', value: effectiveTitle },
      { label: 'Description', value: description },
      { label: 'Brand', value: brand },
      { label: 'Specific Spot', value: locationDetails },
      ...(locationSelect === OTHER_LOCATION_VALUE ? [{ label: 'Location', value: customLocationText }] : []),
    ];
    for (const check of checks) {
      if (!check.value.trim()) continue;
      const result = detectPii(check.value);
      if (result.hasPii) return `${check.label}: ${result.errorMessage}`;
      if (check.label !== 'Description' && check.label !== 'Specific Spot' && check.value.includes('@')) {
        return `${check.label}: Do not include "@" symbols or email addresses in public fields.`;
      }
    }
    return null;
  }, [effectiveTitle, description, brand, locationDetails, locationSelect, customLocationText]);

  const filteredPresets = useMemo(
    () => OFFICER_INTAKE_PRESETS.filter((p) => p.type === itemType),
    [itemType]
  );

  const applyPreset = (preset: OfficerIntakePreset) => {
    setCategory(preset.category);
    if (!(preset.type === 'found' && preset.category === 'student_id')) {
      setTitle(preset.title);
    }
    setDescription(preset.descriptionHint);
    if (preset.verificationQuestion) setVerificationQuestion(preset.verificationQuestion);
    if (preset.defaultChannel) setIntakeChannel(preset.defaultChannel);
    if (preset.category === 'student_id' && preset.type === 'found') {
      setHoldingLocation('security_main_gate');
    } else {
      setHoldingLocation(preset.holdingLocation);
    }
    setFormError(null);
  };

  const addPhotoFiles = useCallback(async (rawFiles: File[]) => {
    if (isFoundStudentId || itemType !== 'found') return;
    const valid = rawFiles.filter((f) => isSupportedImageFile(f));
    if (valid.length === 0) {
      setFormError('Choose a JPEG, PNG, or WebP photo under 5MB.');
      return;
    }
    const availableSlots = Math.max(0, 3 - photosRef.current.length);
    if (availableSlots === 0) {
      setFormError('Maximum 3 photos per item. Remove one to add another.');
      return;
    }
    setIsProcessingPhoto(true);
    setFormError(null);
    try {
      const additions: AttachedPhoto[] = [];
      for (const file of valid.slice(0, availableSlots)) {
        const compressed = await compressImageFile(file);
        additions.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          originalFile: file,
          file: compressed.file,
          thumbFile: compressed.thumbFile,
          previewUrl: compressed.previewUrl,
        });
      }
      setPhotos((prev) => [...prev, ...additions].slice(0, 3));
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Could not process image file.');
    } finally {
      setIsProcessingPhoto(false);
    }
  }, [isFoundStudentId, itemType]);

  const handleRotatePhoto = async (photoId: string) => {
    const target = photos.find((p) => p.id === photoId);
    if (!target) return;
    setIsProcessingPhoto(true);
    setFormError(null);
    try {
      const rotated = await rotateImageFile90(target.file);
      const compressed = await compressImageFile(rotated);
      setPhotos((prev) =>
        prev.map((p) => {
          if (p.id !== photoId) return p;
          URL.revokeObjectURL(p.previewUrl);
          return {
            ...p,
            file: compressed.file,
            thumbFile: compressed.thumbFile,
            previewUrl: compressed.previewUrl,
          };
        })
      );
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Could not rotate photo.');
    } finally {
      setIsProcessingPhoto(false);
    }
  };

  const handleRemovePhoto = (photoId: string) => {
    setPhotos((prev) => {
      const found = prev.find((p) => p.id === photoId);
      if (found) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((p) => p.id !== photoId);
    });
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDialogElement>) => {
    if (isFoundStudentId || itemType !== 'found') return;
    const clipboardItems = e.clipboardData?.items;
    if (!clipboardItems) return;
    const pastedImages: File[] = [];
    for (const entry of Array.from(clipboardItems)) {
      if (entry.type.startsWith('image/')) {
        const f = entry.getAsFile();
        if (f) pastedImages.push(f);
      }
    }
    if (pastedImages.length > 0) {
      e.preventDefault();
      void addPhotoFiles(pastedImages);
    }
  };

  const isDirty = Boolean(title.trim() || description.trim() || brand.trim() || shelfBin.trim() || finderName.trim() || ownerName.trim() || photos.length > 0);

  const requestClose = () => {
    if (isSubmitting) return;
    if (isDirty && !confirmCloseOpen) {
      setConfirmCloseOpen(true);
      return;
    }
    onClose();
  };

  const resetForNextItem = () => {
    setTitle('');
    setDescription('');
    setBrand('');
    setColor('');
    setShelfBin('');
    setLocationDetails('');
    setCustomLocationText('');
    setVerificationQuestion('');
    setVerificationAnswer('');
    setFinderAnonymous(false);
    setFinderName('');
    setFinderContact('');
    setOwnerName('');
    setOwnerMatricOrStaffId('');
    setOwnerContact('');
    setStaffNotes('');
    setRefCode(generateRefCode());
    setIntakeTime(getCurrentWatTimeHHMM());
    setPhotos((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      return [];
    });
    setFormError(null);
    setConfirmCloseOpen(false);
    window.setTimeout(() => titleInputRef.current?.focus(), 20);
  };

  const handleSave = async (afterSave: 'print' | 'another') => {
    if (submittingRef.current) return;
    setFormError(null);
    setSavedBanner(null);

    if (!category) {
      setFormError('Select an item category.');
      return;
    }
    const cleanTitle = effectiveTitle.trim();
    if (cleanTitle.length < 2) {
      setFormError('Enter a clear item title (at least 2 characters).');
      titleInputRef.current?.focus();
      return;
    }
    if (resolvedLocation.length < 2) {
      setFormError('Select a campus location or type a place (at least 2 characters).');
      return;
    }
    if (publicPiiWarning) {
      setFormError(publicPiiWarning);
      return;
    }
    if (itemType === 'found' && !isFoundStudentId && description.trim().length < 4) {
      setFormError('Add a short description so the owner can recognize the item.');
      return;
    }

    const cleanRef = (refCode.trim().toUpperCase().replace(/[^A-Z0-9-]+/g, '').slice(0, 24)) || generateRefCode();
    const cleanDesc =
      description.trim().slice(0, 1000) ||
      (isFoundStudentId
        ? 'Student ID card handed in to Main Gate Security Post for collection.'
        : `${formatCategoryLabel(category)} reported ${itemType} at ${resolvedLocation}.`);

    const intakePayload: OfficerIntakeFields = {
      ...(shelfBin.trim() ? { shelfBin: shelfBin.trim().slice(0, 40) } : {}),
      ...(itemType === 'found'
        ? {
            finderAnonymous,
            ...(!finderAnonymous && finderName.trim() ? { finderName: finderName.trim().slice(0, 80) } : {}),
            ...(!finderAnonymous && finderContact.trim() ? { finderContact: finderContact.trim().slice(0, 100) } : {}),
          }
        : {
            ...(ownerName.trim() ? { ownerName: ownerName.trim().slice(0, 80) } : {}),
            ...(ownerMatricOrStaffId.trim() ? { ownerMatricOrStaffId: ownerMatricOrStaffId.trim().slice(0, 40) } : {}),
            ...(ownerContact.trim() ? { ownerContact: ownerContact.trim().slice(0, 100) } : {}),
          }),
      ...(staffNotes.trim() ? { staffNotes: staffNotes.trim().slice(0, 500) } : {}),
    };

    const createdAtIso = resolveCreatedAtIso(dateLostOrFound, intakeTime);

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const savedItem = await onCreateOfficerItem({
        item: {
          type: itemType,
          category,
          title: cleanTitle.slice(0, 100),
          description: cleanDesc,
          location: resolvedLocation.slice(0, 100),
          locationDetails: locationDetails.trim().slice(0, 160) || undefined,
          dateLostOrFound: dateLostOrFound || todayWat,
          holdingLocation: effectiveHoldingLocation,
          custodyStatus: 'confirmed',
          refCode: cleanRef,
          intakeChannel,
          brand: brand.trim().slice(0, 40) || undefined,
          color: color.trim().slice(0, 32) || undefined,
          isSensitiveId: isFoundStudentId,
          verificationQuestion: itemType === 'found' ? verificationQuestion.trim().slice(0, 300) || undefined : undefined,
          verificationAnswer: itemType === 'found' ? verificationAnswer.trim().slice(0, 500) || undefined : undefined,
          photoFiles: !isFoundStudentId && itemType === 'found' ? photos.map((p) => p.file) : undefined,
          thumbFile: !isFoundStudentId && itemType === 'found' ? photos[0]?.thumbFile : undefined,
          createdAt: createdAtIso,
        },
        intake: intakePayload,
        intakeChannel,
      });

      const savedIntakeRecord: ItemIntakeRecord = {
        ...intakePayload,
        loggedByUid: 'staff',
        intakeAt: createdAtIso,
        updatedAt: new Date().toISOString(),
      };

      onSuccessNotice(`Logged ${itemType} desk report ${savedItem.refCode || cleanRef}.`);

      if (afterSave === 'print') {
        onSavedAndPrint(savedItem, savedIntakeRecord);
      } else {
        onSavedKeepOpen?.(savedItem);
        setSavedBanner(`Saved ${savedItem.refCode || cleanRef} ("${savedItem.title}"). Ready for next item!`);
        resetForNextItem();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not save desk intake record.';
      setFormError(msg);
      onErrorNotice(msg);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const renderMatchPanel = () => (
    <aside aria-label="Live match suggestions" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-serif font-bold text-sm flex items-center gap-1.5">
          <Sparkles className={`w-4 h-4 ${ADMIN_ACCENT_TEXT}`} />
          <span>
            {itemType === 'lost' ? 'Matching Found Items' : 'Waiting Lost Reports'}
          </span>
        </h3>
        <span className="text-xs font-mono text-[#5C554C] dark:text-[#A8A095]">
          {liveMatches.length} {liveMatches.length === 1 ? 'hit' : 'hits'}
        </span>
      </div>

      {duplicateMatches.length > 0 && (
        <div role="status" className="p-3 rounded-[10px] bg-[#FEF7E9] dark:bg-[#2B210A] border border-[#E8A317]/45 text-xs text-[#7A5000] dark:text-[#F9CF7C] space-y-1">
          <p className="font-bold">Possible duplicate already logged</p>
          {duplicateMatches.map((dup) => (
            <div key={dup.item.id} className="flex items-center justify-between gap-2">
              <span className="truncate">{dup.item.refCode ? `${dup.item.refCode} · ` : ''}{dup.item.title} ({dup.result.score}%)</span>
              {onInspectMatch && (
                <button
                  type="button"
                  onClick={() => onInspectMatch(dup.item)}
                  className="underline font-semibold shrink-0 cursor-pointer"
                >
                  Inspect
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {liveMatches.length === 0 ? (
        <div className="p-4 rounded-[10px] bg-[#FAF6EF] dark:bg-[#141311] border border-dashed border-[#C4BBAF] dark:border-[#3E3931] text-xs text-[#5C554C] dark:text-[#A8A095] leading-relaxed">
          {itemType === 'lost'
            ? 'Start picking a category, building, or typing a title to instantly check if this item is already sitting on a campus desk shelf.'
            : 'As you log this found item, matching student lost reports will appear here automatically.'}
        </div>
      ) : (
        <ul className="space-y-2.5">
          {liveMatches.map((match) => {
            const onShelf = match.item.type === 'found' && match.item.holdingLocation !== 'finder_holding' && match.item.status !== 'returned' && match.item.status !== 'expired';
            return (
              <li
                key={match.item.id}
                className="p-3 rounded-[10px] bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] space-y-1.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-serif font-bold text-sm leading-snug">{match.item.title}</span>
                  <span className="font-mono font-bold px-2 py-0.5 rounded-full bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[#0F6E6E] dark:text-[#3BB5B5] shrink-0">
                    {match.result.score}%
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onShelf && (
                    <span className="px-2 py-0.5 rounded-full bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A] font-bold">
                      On Shelf Now!
                    </span>
                  )}
                  {match.item.refCode && (
                    <span className="font-mono px-1.5 py-0.5 rounded bg-white dark:bg-[#1E1C18] border border-[#C4BBAF] dark:border-[#3E3931]">
                      {match.item.refCode}
                    </span>
                  )}
                  <span className="text-[#5C554C] dark:text-[#A8A095]">
                    {formatHoldingLocationShort(match.item.holdingLocation)}
                  </span>
                </div>
                <p className="text-[#4A443C] dark:text-[#CEC7BB] truncate">{match.item.location}</p>
                {match.result.reasons.length > 0 && (
                  <p className="text-[#5C554C] dark:text-[#A8A095] line-clamp-2">
                    {match.result.reasons.slice(0, 2).join(' · ')}
                  </p>
                )}
                {onInspectMatch && (
                  <button
                    type="button"
                    onClick={() => onInspectMatch(match.item)}
                    className={`min-h-[36px] text-xs font-semibold underline cursor-pointer ${ADMIN_ACCENT_TEXT}`}
                  >
                    Inspect potential match
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="officer-intake-title"
      aria-describedby="officer-intake-desc"
      onPaste={handlePaste}
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onPointerDown={(e) => {
        const dialog = dialogRef.current;
        pointerOutsideRef.current = dialog ? isPointerOutsideDialog(e, dialog) : false;
      }}
      onPointerUp={(e) => {
        const dialog = dialogRef.current;
        if (dialog && pointerOutsideRef.current && isPointerOutsideDialog(e, dialog)) {
          requestClose();
        }
        pointerOutsideRef.current = false;
      }}
      className="m-auto w-[calc(100%-1rem)] max-w-[1120px] bg-transparent p-0 backdrop:bg-black/60"
    >
      <div className={`${ADMIN_CARD} max-h-[94dvh] flex flex-col overflow-hidden shadow-2xl`}>
        {/* Sticky modal header */}
        <div className="bg-[#FAF6EF] dark:bg-[#141311] px-4 sm:px-6 py-3.5 border-b border-[#C4BBAF] dark:border-[#3E3931] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 id="officer-intake-title" className="font-serif font-bold text-lg tracking-tight">
              Rapid Officer Intake Desk
            </h2>
            <p id="officer-intake-desc" className="text-xs text-[#5C554C] dark:text-[#A8A095]">
              Fast desk logging for found hand-ins and walk-in, phone, or WhatsApp lost reports.
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close intake desk"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[10px] text-[#5C554C] dark:text-[#A8A095] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Unsaved close prompt */}
        {confirmCloseOpen && (
          <div role="alert" className="px-4 sm:px-6 py-3 bg-[#FEF7E9] dark:bg-[#2B210A] border-b border-[#E8A317]/40 flex flex-wrap items-center justify-between gap-2 text-xs text-[#7A5000] dark:text-[#F9CF7C]">
            <span className="font-semibold">You have unsaved intake details. Discard this entry?</span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setConfirmCloseOpen(false)} className="min-h-[44px] px-3.5 rounded-[8px] border border-[#7A5000]/40 bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] font-medium cursor-pointer">
                Keep Editing
              </button>
              <button type="button" onClick={onClose} className="min-h-[44px] px-3.5 rounded-[8px] bg-[#9B1C1C] text-white font-semibold cursor-pointer">
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Body: 2-column on desktop, stacked on mobile */}
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-[1fr_340px]">
          <div className="p-4 sm:p-6 space-y-5 lg:border-r border-[#C4BBAF] dark:border-[#3E3931]">
            {savedBanner && (
              <div role="status" className="p-3 rounded-[10px] bg-[#EDF7F1] dark:bg-[#0E2417] border border-[#2F7D4F]/40 text-xs text-[#1B5633] dark:text-[#75CE9A] flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{savedBanner}</span>
              </div>
            )}

            {formError && (
              <div role="alert" className="p-3 rounded-[10px] bg-[#FDF2F2] dark:bg-[#2B0E0E] border border-[#F87171]/50 text-xs text-[#9B1C1C] dark:text-[#F87171] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Mobile live matches accordion */}
            <div className="lg:hidden">
              <button
                type="button"
                aria-expanded={mobileMatchesExpanded}
                onClick={() => setMobileMatchesExpanded((prev) => !prev)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-[10px] border border-[#0F6E6E]/40 bg-[#E7F3F3] dark:bg-[#0D2D2D] flex items-center justify-between text-xs font-semibold text-[#0F6E6E] dark:text-[#3BB5B5] cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  Live Matches ({liveMatches.length})
                  {liveMatches.some((m) => m.item.type === 'found' && m.item.holdingLocation !== 'finder_holding') && ' · On Shelf!'}
                </span>
                <span>{mobileMatchesExpanded ? 'Hide' : 'Show'}</span>
              </button>
              {mobileMatchesExpanded && (
                <div className="mt-2 p-3 rounded-[10px] border border-[#C4BBAF] dark:border-[#3E3931]">
                  {renderMatchPanel()}
                </div>
              )}
            </div>

            {/* Mode Switcher: Found vs Lost */}
            <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Intake report type">
              <button
                type="button"
                aria-pressed={itemType === 'found'}
                onClick={() => {
                  setItemType('found');
                  setFormError(null);
                }}
                className={`min-h-[48px] px-3 py-2.5 rounded-[10px] border-2 text-sm font-bold transition-colors cursor-pointer ${
                  itemType === 'found'
                    ? 'bg-[#0F6E6E] border-[#0F6E6E] text-white'
                    : 'bg-white dark:bg-[#141311] border-[#C4BBAF] dark:border-[#3E3931] text-[#1F1B16] dark:text-[#F5F1EA]'
                }`}
              >
                Found (Desk Hand-in)
              </button>
              <button
                type="button"
                aria-pressed={itemType === 'lost'}
                onClick={() => {
                  setItemType('lost');
                  setFormError(null);
                }}
                className={`min-h-[48px] px-3 py-2.5 rounded-[10px] border-2 text-sm font-bold transition-colors cursor-pointer ${
                  itemType === 'lost'
                    ? 'bg-[#E8A317] border-[#E8A317] text-[#1F1B16]'
                    : 'bg-white dark:bg-[#141311] border-[#C4BBAF] dark:border-[#3E3931] text-[#1F1B16] dark:text-[#F5F1EA]'
                }`}
              >
                Lost (Walk-in / Call)
              </button>
            </div>

            {/* 1-Tap Officer Presets */}
            <div className="space-y-2">
              <span className={ADMIN_LABEL}>1-Tap Presets ({itemType === 'found' ? 'Found' : 'Lost'})</span>
              <div className="flex flex-wrap gap-1.5">
                {filteredPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="min-h-[38px] px-3 py-1.5 rounded-full text-xs font-medium border border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#141311] hover:border-[#0F6E6E] hover:text-[#0F6E6E] dark:hover:text-[#3BB5B5] transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Desk, Ref Code, Intake Channel */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="intake-ref-code" className={ADMIN_LABEL}>Tag Ref Code</label>
                <div className="flex gap-1.5">
                  <input
                    id="intake-ref-code"
                    type="text"
                    maxLength={24}
                    value={refCode}
                    onChange={(e) => setRefCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
                    className={`${ADMIN_INPUT} font-mono uppercase`}
                  />
                  <button
                    type="button"
                    title="Generate new tag code"
                    aria-label="Generate new tag code"
                    onClick={() => setRefCode(generateRefCode())}
                    className="min-h-[44px] min-w-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] flex items-center justify-center cursor-pointer hover:bg-[#FAF6EF] dark:hover:bg-[#28241F]"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="intake-desk" className={ADMIN_LABEL}>
                  Active Desk {isFoundStudentId && '(Locked)'}
                </label>
                <select
                  id="intake-desk"
                  value={effectiveHoldingLocation}
                  disabled={isFoundStudentId}
                  onChange={(e) => setHoldingLocation(e.target.value as HoldingLocation)}
                  className={ADMIN_SELECT}
                >
                  {DESK_HOLDING_LOCATIONS.map((deskId) => (
                    <option key={deskId} value={deskId}>
                      {formatHoldingLocationShort(deskId)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="intake-channel" className={ADMIN_LABEL}>Intake Channel</label>
                <select
                  id="intake-channel"
                  value={intakeChannel}
                  onChange={(e) => setIntakeChannel(e.target.value as IntakeChannel)}
                  className={ADMIN_SELECT}
                >
                  {OFFICER_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {formatIntakeChannelLabel(ch)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Category Quick-Pick Icon Chips (all 15) */}
            <div className="space-y-2">
              <span className={ADMIN_LABEL}>Category *</span>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5" role="group" aria-label="Select item category">
                {CATEGORIES.map((cat) => {
                  const IconComp = CATEGORY_ICONS[cat.icon] ?? Package;
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setCategory(cat.id);
                        if (itemType === 'found' && cat.id === 'student_id') {
                          setHoldingLocation('security_main_gate');
                        }
                      }}
                      className={`min-h-[44px] px-2.5 py-2 rounded-[10px] border text-left flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#E7F3F3] dark:bg-[#0D2D2D] border-[#0F6E6E] dark:border-[#3BB5B5] text-[#0F6E6E] dark:text-[#3BB5B5] font-bold'
                          : 'bg-white dark:bg-[#141311] border-[#C4BBAF] dark:border-[#3E3931] text-[#1F1B16] dark:text-[#F5F1EA] hover:border-[#0F6E6E]/60'
                      }`}
                    >
                      <IconComp className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{cat.label.split(' (')[0]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Public Title, Brand, Color */}
            <div className="space-y-3">
              <div>
                <label htmlFor="intake-title" className={ADMIN_LABEL}>
                  Public Title * {isFoundStudentId && '(Auto-locked for privacy)'}
                </label>
                <input
                  ref={titleInputRef}
                  id="intake-title"
                  type="text"
                  required
                  maxLength={100}
                  disabled={isFoundStudentId}
                  value={effectiveTitle}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setFormError(null);
                  }}
                  placeholder={itemType === 'found' ? 'e.g. Black Casio FX-991EX calculator' : 'e.g. Missing navy Lenovo backpack'}
                  className={ADMIN_INPUT}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="intake-brand" className={ADMIN_LABEL}>Brand / Model (optional)</label>
                  <input
                    id="intake-brand"
                    type="text"
                    maxLength={40}
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="e.g. Samsung, Casio, Oraimo"
                    className={ADMIN_INPUT}
                  />
                </div>
                <div>
                  <label htmlFor="intake-color" className={ADMIN_LABEL}>Color (optional)</label>
                  <input
                    id="intake-color"
                    type="text"
                    maxLength={32}
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="e.g. Matte black"
                    className={ADMIN_INPUT}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5" aria-label="Quick color chips">
                {QUICK_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={color.toLowerCase() === c.toLowerCase()}
                    onClick={() => setColor(color.toLowerCase() === c.toLowerCase() ? '' : c)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-full text-xs border cursor-pointer ${
                      color.toLowerCase() === c.toLowerCase()
                        ? 'bg-[#0F6E6E] text-white border-[#0F6E6E]'
                        : 'bg-white dark:bg-[#141311] border-[#C4BBAF] dark:border-[#3E3931] text-[#4A443C] dark:text-[#CEC7BB]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            {/* Campus Location, Spot, Date & Time */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="intake-location" className={ADMIN_LABEL}>Campus Location *</label>
                <select
                  id="intake-location"
                  value={locationSelect}
                  onChange={(e) => setLocationSelect(e.target.value)}
                  className={ADMIN_SELECT}
                >
                  <option value="">Select verified campus place…</option>
                  {NILE_LOCATION_GROUPS.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.entries.map((entry) => (
                        <option key={entry.id} value={entry.value}>
                          {entry.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  <option value={OTHER_LOCATION_VALUE}>{OTHER_LOCATION_LABEL}</option>
                </select>
                {locationSelect === OTHER_LOCATION_VALUE && (
                  <input
                    type="text"
                    maxLength={100}
                    value={customLocationText}
                    onChange={(e) => setCustomLocationText(e.target.value)}
                    placeholder="Type building or area name"
                    aria-label="Custom campus location"
                    className={`${ADMIN_INPUT} mt-2`}
                  />
                )}
              </div>

              <div>
                <label htmlFor="intake-spot" className={ADMIN_LABEL}>Specific Spot (optional)</label>
                <input
                  id="intake-spot"
                  type="text"
                  maxLength={160}
                  value={locationDetails}
                  onChange={(e) => setLocationDetails(e.target.value)}
                  placeholder="e.g. Front desk, Room 204, bench 3"
                  className={ADMIN_INPUT}
                />
              </div>

              <div>
                <label htmlFor="intake-date" className={ADMIN_LABEL}>Date {itemType === 'found' ? 'Found' : 'Lost'} *</label>
                <input
                  id="intake-date"
                  type="date"
                  max={todayWat}
                  value={dateLostOrFound}
                  onChange={(e) => setDateLostOrFound(e.target.value)}
                  className={ADMIN_INPUT}
                />
              </div>

              <div>
                <label htmlFor="intake-time" className={ADMIN_LABEL}>Intake Time (WAT)</label>
                <input
                  id="intake-time"
                  type="time"
                  value={intakeTime}
                  onChange={(e) => setIntakeTime(e.target.value)}
                  className={ADMIN_INPUT}
                />
              </div>
            </div>

            {/* Public description & PII warning */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="intake-description" className="text-xs font-semibold uppercase tracking-wide text-[#4A443C] dark:text-[#CEC7BB]">
                  Public Description {itemType === 'found' && !isFoundStudentId ? '*' : '(optional)'}
                </label>
                <span className="text-xs text-[#5C554C] dark:text-[#A8A095] font-mono">{description.length}/1000</span>
              </div>
              <textarea
                id="intake-description"
                rows={2}
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Visible condition and details (NO phone numbers, emails, or matric numbers here!)"
                className={ADMIN_INPUT}
              />
              {publicPiiWarning && (
                <p role="alert" className="mt-1.5 text-xs font-medium text-[#9B1C1C] dark:text-[#F87171]">
                  {publicPiiWarning}
                </p>
              )}
            </div>

            {/* Verification Q/A (Found mode) */}
            {itemType === 'found' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="intake-ver-q" className={ADMIN_LABEL}>Verification Question (optional)</label>
                  <input
                    id="intake-ver-q"
                    type="text"
                    maxLength={300}
                    value={verificationQuestion}
                    onChange={(e) => setVerificationQuestion(e.target.value)}
                    placeholder="e.g. Lock screen or sticker detail?"
                    className={ADMIN_INPUT}
                  />
                </div>
                <div>
                  <label htmlFor="intake-ver-a" className={ADMIN_LABEL}>Expected Answer (secret)</label>
                  <input
                    id="intake-ver-a"
                    type="text"
                    maxLength={500}
                    value={verificationAnswer}
                    onChange={(e) => setVerificationAnswer(e.target.value)}
                    placeholder="Stored privately in secrets"
                    className={ADMIN_INPUT}
                  />
                </div>
              </div>
            )}

            {/* Media capture (Found mode only, hard-blocked for student_id) */}
            {itemType === 'found' && (
              <div className="space-y-2.5">
                <span className={ADMIN_LABEL}>Photos (up to 3 · paste or drag-and-drop supported)</span>
                {isFoundStudentId ? (
                  <div className="p-3 rounded-[10px] bg-[#FEF7E9] dark:bg-[#2B210A] border border-[#E8A317]/40 text-xs text-[#7A5000] dark:text-[#F9CF7C]">
                    Photos are blocked for found Student ID cards to protect student privacy.
                  </div>
                ) : (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingPhoto(true);
                    }}
                    onDragLeave={() => setIsDraggingPhoto(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingPhoto(false);
                      void addPhotoFiles(Array.from(e.dataTransfer.files));
                    }}
                    className={`p-3.5 rounded-[10px] border-2 border-dashed transition-colors ${
                      isDraggingPhoto
                        ? 'border-[#0F6E6E] bg-[#E7F3F3] dark:bg-[#0D2D2D]'
                        : 'border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF]/60 dark:bg-[#141311]'
                    }`}
                  >
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      aria-label="Take item photo with camera"
                      tabIndex={-1}
                      className="sr-only"
                      onChange={(e) => {
                        const list = e.target.files ? Array.from(e.target.files) : [];
                        e.target.value = '';
                        void addPhotoFiles(list);
                      }}
                    />
                    <input
                      ref={uploadInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      aria-label="Upload item photos"
                      tabIndex={-1}
                      className="sr-only"
                      onChange={(e) => {
                        const list = e.target.files ? Array.from(e.target.files) : [];
                        e.target.value = '';
                        void addPhotoFiles(list);
                      }}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isProcessingPhoto || photos.length >= 3}
                        onClick={() => cameraInputRef.current?.click()}
                        className={ADMIN_BTN_PRIMARY}
                      >
                        <Camera className="w-4 h-4" />
                        <span>Take Photo</span>
                      </button>
                      <button
                        type="button"
                        disabled={isProcessingPhoto || photos.length >= 3}
                        onClick={() => uploadInputRef.current?.click()}
                        className={ADMIN_BTN_SECONDARY}
                      >
                        <Upload className="w-4 h-4" />
                        <span>Upload Photos ({photos.length}/3)</span>
                      </button>
                      {isProcessingPhoto && (
                        <span className="text-xs text-[#5C554C] dark:text-[#A8A095]">Compressing…</span>
                      )}
                    </div>
                    {photos.length > 0 && (
                      <div className="grid grid-cols-3 gap-2.5 mt-3">
                        {photos.map((photo, idx) => (
                          <div key={photo.id} className="relative rounded-[8px] overflow-hidden border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18]">
                            <img src={photo.previewUrl} alt={`Attached intake photo ${idx + 1}`} className="w-full h-24 object-cover" />
                            <div className="flex items-center justify-between p-1 gap-1 bg-white/95 dark:bg-[#1E1C18]/95">
                              <button
                                type="button"
                                onClick={() => void handleRotatePhoto(photo.id)}
                                aria-label={`Rotate photo ${idx + 1} 90 degrees`}
                                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded text-[#0F6E6E] dark:text-[#3BB5B5] hover:bg-[#E7F3F3] dark:hover:bg-[#0D2D2D] cursor-pointer"
                              >
                                <RotateCw className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemovePhoto(photo.id)}
                                aria-label={`Remove photo ${idx + 1}`}
                                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded text-[#9B1C1C] dark:text-[#F87171] hover:bg-[#FDF2F2] dark:hover:bg-[#2B0E0E] cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Staff-only Private Intake Record */}
            <section className="rounded-[12px] border border-[#0F6E6E]/40 bg-[#E7F3F3]/45 dark:bg-[#0D2D2D]/45 p-4 space-y-3" aria-labelledby="private-intake-heading">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="private-intake-heading" className={`text-xs font-bold uppercase tracking-wide ${ADMIN_ACCENT_TEXT}`}>
                  Staff-Only Intake Record (Hidden from Public Feed)
                </h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-white dark:bg-[#1E1C18] border border-[#0F6E6E]/30 text-[#0F6E6E] dark:text-[#3BB5B5] font-medium">
                  private/intake
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="intake-shelf-bin" className={ADMIN_LABEL}>
                    Shelf / Bin / Envelope (Staff-only)
                  </label>
                  <input
                    id="intake-shelf-bin"
                    type="text"
                    maxLength={40}
                    value={shelfBin}
                    onChange={(e) => setShelfBin(e.target.value)}
                    placeholder="e.g. Shelf B2, Envelope #14"
                    className={ADMIN_INPUT}
                  />
                </div>
                <div>
                  <label htmlFor="intake-staff-notes" className={ADMIN_LABEL}>
                    Internal Staff Notes
                  </label>
                  <input
                    id="intake-staff-notes"
                    type="text"
                    maxLength={500}
                    value={staffNotes}
                    onChange={(e) => setStaffNotes(e.target.value)}
                    placeholder="Condition, cracked screen, follow-up"
                    className={ADMIN_INPUT}
                  />
                </div>
              </div>

              {itemType === 'found' ? (
                <div className="space-y-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer min-h-[36px]">
                    <input
                      type="checkbox"
                      checked={finderAnonymous}
                      onChange={(e) => setFinderAnonymous(e.target.checked)}
                      className="w-4 h-4 accent-[#0F6E6E]"
                    />
                    <span>Anonymous Finder (do not record finder contact)</span>
                  </label>
                  {!finderAnonymous && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="intake-finder-name" className={ADMIN_LABEL}>Finder Name (optional)</label>
                        <input
                          id="intake-finder-name"
                          type="text"
                          maxLength={80}
                          value={finderName}
                          onChange={(e) => setFinderName(e.target.value)}
                          placeholder="Full name"
                          className={ADMIN_INPUT}
                        />
                      </div>
                      <div>
                        <label htmlFor="intake-finder-contact" className={ADMIN_LABEL}>Finder Phone / Email (optional)</label>
                        <input
                          id="intake-finder-contact"
                          type="text"
                          maxLength={100}
                          value={finderContact}
                          onChange={(e) => setFinderContact(e.target.value)}
                          placeholder="Phone or campus email"
                          className={ADMIN_INPUT}
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div>
                    <label htmlFor="intake-owner-name" className={ADMIN_LABEL}>Owner Name (optional)</label>
                    <input
                      id="intake-owner-name"
                      type="text"
                      maxLength={80}
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Student or staff name"
                      className={ADMIN_INPUT}
                    />
                  </div>
                  <div>
                    <label htmlFor="intake-owner-matric" className={ADMIN_LABEL}>Matric / Staff ID (staff-only)</label>
                    <input
                      id="intake-owner-matric"
                      type="text"
                      maxLength={40}
                      value={ownerMatricOrStaffId}
                      onChange={(e) => setOwnerMatricOrStaffId(e.target.value)}
                      placeholder="Optional ID reference"
                      className={ADMIN_INPUT}
                    />
                  </div>
                  <div>
                    <label htmlFor="intake-owner-contact" className={ADMIN_LABEL}>Owner Phone / Email</label>
                    <input
                      id="intake-owner-contact"
                      type="text"
                      maxLength={100}
                      value={ownerContact}
                      onChange={(e) => setOwnerContact(e.target.value)}
                      placeholder="WhatsApp or Nile email"
                      className={ADMIN_INPUT}
                    />
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Desktop sticky right column: live matches */}
          <div className="hidden lg:block p-5 bg-[#FAF6EF]/50 dark:bg-[#141311]/50 overflow-y-auto">
            {renderMatchPanel()}
          </div>
        </div>

        {/* Sticky Footer Submit Bar */}
        <div className="bg-[#FAF6EF] dark:bg-[#141311] px-4 sm:px-6 py-3.5 border-t border-[#C4BBAF] dark:border-[#3E3931] flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={requestClose}
            className={ADMIN_BTN_SECONDARY}
          >
            Cancel
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting || isProcessingPhoto}
              onClick={() => void handleSave('another')}
              className={itemType === 'lost' ? ADMIN_BTN_AMBER : ADMIN_BTN_SECONDARY}
            >
              <Check className="w-4 h-4" />
              <span>{isSubmitting ? 'Saving…' : 'Save & Log Another'}</span>
            </button>
            <button
              type="button"
              disabled={isSubmitting || isProcessingPhoto}
              onClick={() => void handleSave('print')}
              className={ADMIN_BTN_PRIMARY}
            >
              <Printer className="w-4 h-4" />
              <span>{isSubmitting ? 'Saving…' : 'Save & Print Tag / Receipt'}</span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
};
