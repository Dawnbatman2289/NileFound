/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Native <dialog> modal allowing item authors to edit open reports before claims are filed.
 * Mobile-safe 16px inputs (no iOS zoom), max={todayWat}, backdrop light-dismiss,
 * alias-aware location check, and synchronous double-submit ref guard.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { X, AlertTriangle, Save } from 'lucide-react';
import { CampusItem } from '../types/index.ts';
import {
  isListedLocation,
  NILE_LOCATION_GROUPS,
  NILE_LOCATIONS,
  OTHER_LOCATION_VALUE,
} from '../config/locations.ts';
import { getTodayWatIsoDate } from '../utils/dateFormatter.ts';
import { shouldCloseBackdropClick } from '../utils/modalFocus.ts';
import { detectPii } from '../utils/piiDetector.ts';
import type { EditableItemDetails } from '../services/firestore/items.ts';

interface EditItemModalProps {
  item: CampusItem | null;
  onClose: () => void;
  onSave: (itemId: string, updates: EditableItemDetails) => Promise<void>;
}

function toDateInputValue(raw?: string): string {
  if (!raw) return '';
  const match = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

const EDIT_FIELD =
  'w-full px-3.5 py-2.5 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#141311] text-[#1F1B16] dark:text-[#F5F1EA] text-base sm:text-sm';

export const EditItemModal: React.FC<EditItemModalProps> = ({ item, onClose, onSave }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const savingRef = useRef(false);
  const titleId = useId();
  const descId = useId();
  const todayWat = getTodayWatIsoDate();

  const isKnownLocation = Boolean(item && isListedLocation(item.location));
  const [title, setTitle] = useState(item?.title || '');
  const [description, setDescription] = useState(item?.description || '');
  const [selectedLocation, setSelectedLocation] = useState(
    item ? (isKnownLocation ? item.location : OTHER_LOCATION_VALUE) : NILE_LOCATIONS[0]
  );
  const [customLocation, setCustomLocation] = useState(item && !isKnownLocation ? item.location : '');
  const [locationDetails, setLocationDetails] = useState(item?.locationDetails || '');
  const [dateLostOrFound, setDateLostOrFound] = useState(() => toDateInputValue(item?.dateLostOrFound));
  const [brand, setBrand] = useState(item?.brand || '');
  const [color, setColor] = useState(item?.color || '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    const known = isListedLocation(item.location);
    setTitle(item.title);
    setDescription(item.description);
    setSelectedLocation(known ? item.location : OTHER_LOCATION_VALUE);
    setCustomLocation(known ? '' : item.location);
    setLocationDetails(item.locationDetails || '');
    setDateLostOrFound(toDateInputValue(item.dateLostOrFound));
    setBrand(item.brand || '');
    setColor(item.color || '');
    setError(null);
    savingRef.current = false;
  }, [item]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (item && !dialog.open) {
      dialog.showModal();
    } else if (!item && dialog.open) {
      dialog.close();
    }
  }, [item]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [item, onClose]);

  if (!item) return null;

  const resolvedLocation = selectedLocation === OTHER_LOCATION_VALUE ? customLocation.trim() : selectedLocation;
  const piiMatch = detectPii(`${title} ${description} ${resolvedLocation} ${locationDetails} ${brand} ${color}`);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || isSaving) return;
    setError(null);
    if (title.trim().length < 2) {
      setError('Enter a clear item title (at least 2 characters).');
      return;
    }
    if (resolvedLocation.length < 2) {
      setError('Select or enter a campus location.');
      return;
    }
    if (piiMatch.hasPii) {
      setError(piiMatch.errorMessage || 'Remove personal phone numbers, email addresses, or matric numbers before saving.');
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    try {
      await onSave(item.id, {
        title: title.trim(),
        description: description.trim(),
        location: resolvedLocation,
        locationDetails: locationDetails.trim() || undefined,
        dateLostOrFound: dateLostOrFound.trim() || undefined,
        brand: brand.trim(),
        color: color.trim(),
      });
      dialogRef.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update item details.');
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !isSaving) {
          e.preventDefault();
          dialogRef.current?.close();
        }
      }}
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === dialogRef.current;
      }}
      onClick={(e) => {
        const shouldClose = shouldCloseBackdropClick(e, pointerDownOnBackdropRef.current);
        pointerDownOnBackdropRef.current = false;
        if (shouldClose && !isSaving) dialogRef.current?.close();
      }}
      className="m-auto w-[min(94vw,540px)] max-h-[90dvh] overflow-y-auto rounded-[16px] border border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] p-0 shadow-2xl"
    >
      <div onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4 bg-[#FAF6EF] dark:bg-[#1E1C18] border-b border-[#C4BBAF] dark:border-[#3E3931]">
          <div>
            <h2 id={titleId} className="font-serif font-bold text-lg text-[#1F1B16] dark:text-[#F5F1EA]">
              Edit Item Report
            </h2>
            <p id={descId} className="text-xs text-[#5C554C] dark:text-[#A8A095] mt-0.5">
              Type, category, and custody location stay locked. Edits close once a claim is filed.
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => dialogRef.current?.close()}
            aria-label="Close edit dialog"
            className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[10px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#28241F] text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div role="alert" className="p-3 rounded-[10px] bg-[#FDF2F2] dark:bg-[#2B0E0E] border border-[#F87171]/50 text-[#9B1C1C] dark:text-[#F87171] text-sm">
              {error}
            </div>
          )}

          {piiMatch.hasPii && (
            <div role="status" className="p-3 rounded-[10px] bg-[#FEF7E9] dark:bg-[#2B210A] border border-[#E8A317]/40 text-[#7A5000] dark:text-[#F9CF7C] text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {piiMatch.errorMessage || 'Privacy check: avoid posting phone numbers, email addresses, or matric numbers in public item fields.'}
              </span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="edit-item-title" className="block text-sm font-semibold">
                Item Title
              </label>
              <span className="text-xs text-[#5C554C] dark:text-[#A8A095] tabular-nums">{title.length}/100</span>
            </div>
            <input
              id="edit-item-title"
              type="text"
              autoFocus
              required
              minLength={2}
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 100))}
              className={EDIT_FIELD}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="edit-item-description" className="block text-sm font-semibold">
                Description
              </label>
              <span className="text-xs text-[#5C554C] dark:text-[#A8A095] tabular-nums">{description.length}/1000</span>
            </div>
            <textarea
              id="edit-item-description"
              rows={4}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, 1000))}
              className="w-full px-3.5 py-2.5 rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#141311] text-[#1F1B16] dark:text-[#F5F1EA] text-base sm:text-sm"
            />
          </div>

          <div>
            <label htmlFor="edit-item-location" className="block text-sm font-semibold mb-1">
              Campus Location
            </label>
            <select
              id="edit-item-location"
              value={selectedLocation}
              onChange={(e) => setSelectedLocation(e.target.value)}
              className={EDIT_FIELD}
            >
              {NILE_LOCATION_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.entries.map((entry) => (
                    <option key={entry.id} value={entry.value}>
                      {entry.label}
                    </option>
                  ))}
                </optgroup>
              ))}
              <option value={OTHER_LOCATION_VALUE}>Other place on campus…</option>
            </select>
          </div>

          {selectedLocation === OTHER_LOCATION_VALUE && (
            <div>
              <label htmlFor="edit-item-custom-loc" className="block text-sm font-semibold mb-1">
                Specify Location
              </label>
              <input
                id="edit-item-custom-loc"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={customLocation}
                onChange={(e) => setCustomLocation(e.target.value.slice(0, 100))}
                placeholder="e.g. Beside Nile House stairs"
                className={EDIT_FIELD}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-item-loc-details" className="block text-sm font-semibold mb-1">
                Spot Details (Optional)
              </label>
              <input
                id="edit-item-loc-details"
                type="text"
                maxLength={160}
                value={locationDetails}
                onChange={(e) => setLocationDetails(e.target.value.slice(0, 160))}
                placeholder="e.g. Second floor reading table"
                className={EDIT_FIELD}
              />
            </div>

            <div>
              <label htmlFor="edit-item-date" className="block text-sm font-semibold mb-1">
                Date {item.type === 'found' ? 'Found' : 'Lost'}
              </label>
              <input
                id="edit-item-date"
                type="date"
                max={todayWat}
                value={dateLostOrFound}
                onChange={(e) => setDateLostOrFound(e.target.value)}
                className={EDIT_FIELD}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-item-brand" className="block text-sm font-semibold mb-1">
                Brand (Optional)
              </label>
              <input
                id="edit-item-brand"
                type="text"
                maxLength={40}
                value={brand}
                onChange={(e) => setBrand(e.target.value.slice(0, 40))}
                placeholder="e.g. Casio, HP, Anker"
                className={EDIT_FIELD}
              />
            </div>

            <div>
              <label htmlFor="edit-item-color" className="block text-sm font-semibold mb-1">
                Color (Optional)
              </label>
              <input
                id="edit-item-color"
                type="text"
                maxLength={32}
                value={color}
                onChange={(e) => setColor(e.target.value.slice(0, 32))}
                placeholder="e.g. Black, Silver, Blue"
                className={EDIT_FIELD}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-[#C4BBAF] dark:border-[#3E3931]">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => dialogRef.current?.close()}
              className="px-4 py-2 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#28241F] text-sm font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[44px] rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer btn-campus"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'Saving…' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
};
