/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Native <dialog> modal allowing item authors to edit open reports before claims are filed.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { X, AlertTriangle, Save } from 'lucide-react';
import { CampusItem } from '../types/index.ts';
import { NILE_LOCATION_GROUPS, NILE_LOCATIONS, OTHER_LOCATION_VALUE } from '../config/locations.ts';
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

export const EditItemModal: React.FC<EditItemModalProps> = ({ item, onClose, onSave }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const isKnownLocation = Boolean(item && NILE_LOCATIONS.includes(item.location));

  const [title, setTitle] = useState(item?.title || '');
  const [description, setDescription] = useState(item?.description || '');
  const [selectedLocation, setSelectedLocation] = useState(
    item ? (isKnownLocation ? item.location : OTHER_LOCATION_VALUE) : NILE_LOCATIONS[0]
  );
  const [customLocation, setCustomLocation] = useState(item && !isKnownLocation ? item.location : '');
  const [locationDetails, setLocationDetails] = useState(item?.locationDetails || '');
  const [dateLostOrFound, setDateLostOrFound] = useState(() => toDateInputValue(item?.dateLostOrFound));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    const known = NILE_LOCATIONS.includes(item.location);
    setTitle(item.title);
    setDescription(item.description);
    setSelectedLocation(known ? item.location : OTHER_LOCATION_VALUE);
    setCustomLocation(known ? '' : item.location);
    setLocationDetails(item.locationDetails || '');
    setDateLostOrFound(toDateInputValue(item.dateLostOrFound));
    setError(null);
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
  }, [onClose]);

  if (!item) return null;

  const resolvedLocation = selectedLocation === OTHER_LOCATION_VALUE ? customLocation.trim() : selectedLocation;
  const piiMatch = detectPii(`${title} ${description} ${resolvedLocation} ${locationDetails}`);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
    setIsSaving(true);
    try {
      await onSave(item.id, {
        title: title.trim(),
        description: description.trim(),
        location: resolvedLocation,
        locationDetails: locationDetails.trim() || undefined,
        dateLostOrFound: dateLostOrFound.trim() || undefined,
      });
      dialogRef.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update item details.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="m-auto w-[min(94vw,540px)] max-h-[90dvh] overflow-y-auto rounded-[16px] border border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] p-0 shadow-2xl"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4 bg-[#FAF6EF] dark:bg-[#1E1C18] border-b border-[#C4BBAF] dark:border-[#3E3931]">
        <div>
          <h2 id={titleId} className="font-serif font-bold text-lg text-[#1F1B16] dark:text-[#F5F1EA]">
            Edit Item Report
          </h2>
          <p className="text-xs text-[#5C554C] dark:text-[#A8A095] mt-0.5">
            Type, category, and custody location stay locked. Edits close once a claim is filed.
          </p>
        </div>
        <button
          type="button"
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
          <label htmlFor="edit-item-title" className="block text-sm font-semibold mb-1">
            Item Title
          </label>
          <input
            id="edit-item-title"
            type="text"
            autoFocus
            required
            minLength={2}
            maxLength={100}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3.5 py-2.5 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#141311] text-sm"
          />
        </div>

        <div>
          <label htmlFor="edit-item-description" className="block text-sm font-semibold mb-1">
            Description
          </label>
          <textarea
            id="edit-item-description"
            rows={4}
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#141311] text-sm"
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
            className="w-full px-3.5 py-2.5 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#141311] text-sm"
          >
            {NILE_LOCATION_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.locations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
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
              onChange={(e) => setCustomLocation(e.target.value)}
              placeholder="e.g. Beside Block C stairs"
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#141311] text-sm"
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
              onChange={(e) => setLocationDetails(e.target.value)}
              placeholder="e.g. Second floor reading table"
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#141311] text-sm"
            />
          </div>

          <div>
            <label htmlFor="edit-item-date" className="block text-sm font-semibold mb-1">
              Date {item.type === 'found' ? 'Found' : 'Lost'}
            </label>
            <input
              id="edit-item-date"
              type="date"
              value={dateLostOrFound}
              onChange={(e) => setDateLostOrFound(e.target.value)}
              className="w-full px-3.5 py-2.5 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#141311] text-sm"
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
    </dialog>
  );
};
