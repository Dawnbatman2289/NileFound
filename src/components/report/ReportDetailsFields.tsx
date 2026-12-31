/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Report type switch (aria-pressed), category selector, title, description,
 * optional brand/color fields, maxLength counters, and inline live PII warnings.
 */

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { ItemCategory, ItemType } from '../../types/index.ts';
import { CATEGORIES } from '../../config/catalog.ts';
import { detectPii } from '../../utils/piiDetector.ts';

interface ReportDetailsFieldsProps {
  reportType: ItemType;
  category: ItemCategory | '';
  title: string;
  description: string;
  brand?: string;
  color?: string;
  isFoundStudentId: boolean;
  fieldClass: string;
  onSelectLost: () => void;
  onSelectFound: () => void;
  onChangeCategory: (category: ItemCategory) => void;
  onChangeTitle: (title: string) => void;
  onChangeDescription: (description: string) => void;
  onChangeBrand?: (brand: string) => void;
  onChangeColor?: (color: string) => void;
}

const TITLE_MAX = 100;
const DESC_MAX = 1000;

export const ReportDetailsFields: React.FC<ReportDetailsFieldsProps> = ({
  reportType,
  category,
  title,
  description,
  brand = '',
  color = '',
  isFoundStudentId,
  fieldClass,
  onSelectLost,
  onSelectFound,
  onChangeCategory,
  onChangeTitle,
  onChangeDescription,
  onChangeBrand,
  onChangeColor,
}) => {
  const titlePii = title.trim() ? detectPii(title) : { hasPii: false, errorMessage: undefined };
  const descPii = description.trim() ? detectPii(description) : { hasPii: false, errorMessage: undefined };
  const brandPii = brand.trim() ? detectPii(brand) : { hasPii: false, errorMessage: undefined };

  return (
    <>
      <div
        role="group"
        aria-label="Report type"
        className="grid grid-cols-2 gap-2 bg-[#FAF6EF] dark:bg-[#141311] p-1.5 rounded-[10px] border border-[#857C70] dark:border-[#787065]"
      >
        <button
          type="button"
          aria-pressed={reportType === 'lost'}
          onClick={onSelectLost}
          className={`py-2 text-sm font-semibold rounded-[10px] transition-colors min-h-[44px] cursor-pointer btn-campus ${
            reportType === 'lost'
              ? 'bg-[#E8A317] text-[#1F1B16] shadow-xs'
              : 'text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA]'
          }`}
        >
          I Lost Something
        </button>
        <button
          type="button"
          aria-pressed={reportType === 'found'}
          onClick={onSelectFound}
          className={`py-2 text-sm font-semibold rounded-[10px] transition-colors min-h-[44px] cursor-pointer btn-campus ${
            reportType === 'found'
              ? 'bg-[#2F7D4F] text-white shadow-xs'
              : 'text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA]'
          }`}
        >
          I Found Something
        </button>
      </div>

      <div>
        <label htmlFor="report-category" className="block text-sm font-medium text-[#4A443C] dark:text-[#CEC7BB] mb-1.5">
          Item Category <span className="text-[var(--color-accent-ink)]">*</span>
        </label>
        <select
          id="report-category"
          required
          value={category}
          onChange={(e) => onChangeCategory(e.target.value as ItemCategory)}
          className={`${fieldClass} pr-8 cursor-pointer`}
        >
          <option value="" disabled>Select an item category...</option>
          {CATEGORIES.map((cat) => (
            <option key={cat.id} value={cat.id}>{cat.label}</option>
          ))}
        </select>
      </div>

      {isFoundStudentId && (
        <div className="bg-[#FEF7E9] dark:bg-[#2B210A] border border-[#E8A317]/40 p-3.5 rounded-[10px] space-y-1">
          <div className="flex items-center gap-2 text-[#7A5000] dark:text-[#F9CF7C] font-semibold text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Found Student ID Card Protocol</span>
          </div>
          <p className="text-sm text-[#7A5000] dark:text-[#F9CF7C] leading-relaxed">
            Do not type the student&apos;s name or matric number into any field. Hand the physical card to the Main Gate Security Post immediately.
          </p>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label htmlFor="report-title" className="block text-sm font-medium text-[#4A443C] dark:text-[#CEC7BB]">
            Item Title <span className="text-[var(--color-accent-ink)]">*</span>
          </label>
          <span className="text-xs text-[#5C554C] dark:text-[#A8A095] tabular-nums">
            {title.length}/{TITLE_MAX}
          </span>
        </div>
        <input
          id="report-title"
          type="text"
          maxLength={TITLE_MAX}
          value={title}
          onChange={(e) => onChangeTitle(e.target.value.slice(0, TITLE_MAX))}
          aria-invalid={titlePii.hasPii ? true : undefined}
          aria-describedby={titlePii.hasPii ? 'report-title-pii-warning' : undefined}
          placeholder={
            isFoundStudentId
              ? 'A student ID card was found'
              : reportType === 'lost'
                ? 'e.g. Casio fx-991EX Calculator with red sticker'
                : 'e.g. Black Anker 20,000mAh Power Bank'
          }
          className={`${fieldClass} ${titlePii.hasPii ? 'border-[#E8A317]' : ''}`}
          required
        />
        {titlePii.hasPii && (
          <p
            id="report-title-pii-warning"
            role="status"
            className="mt-1.5 text-xs font-medium text-[#7A5000] dark:text-[#F9CF7C] flex items-start gap-1.5"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{titlePii.errorMessage || 'Remove phone numbers, emails, or matric numbers from the title.'}</span>
          </p>
        )}
      </div>

      {!isFoundStudentId && (onChangeBrand || onChangeColor) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {onChangeBrand && (
            <div>
              <label htmlFor="report-brand" className="block text-xs font-medium text-[#4A443C] dark:text-[#CEC7BB] mb-1">
                Brand / Model <span className="text-[#5C554C] dark:text-[#A8A095] font-normal">(optional)</span>
              </label>
              <input
                id="report-brand"
                type="text"
                maxLength={40}
                value={brand}
                onChange={(e) => onChangeBrand(e.target.value.slice(0, 40))}
                aria-invalid={brandPii.hasPii ? true : undefined}
                placeholder="e.g. Casio, Samsung, Oraimo"
                className={fieldClass}
              />
            </div>
          )}
          {onChangeColor && (
            <div>
              <label htmlFor="report-color" className="block text-xs font-medium text-[#4A443C] dark:text-[#CEC7BB] mb-1">
                Color <span className="text-[#5C554C] dark:text-[#A8A095] font-normal">(optional)</span>
              </label>
              <input
                id="report-color"
                type="text"
                maxLength={32}
                value={color}
                onChange={(e) => onChangeColor(e.target.value.slice(0, 32))}
                placeholder="e.g. Black, Navy Blue"
                className={fieldClass}
              />
            </div>
          )}
        </div>
      )}

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
          <label htmlFor="report-description" className="block text-sm font-medium text-[#4A443C] dark:text-[#CEC7BB]">
            Detailed Description <span className="text-[var(--color-accent-ink)]">*</span>
          </label>
          <span className="text-xs text-[#5C554C] dark:text-[#A8A095] tabular-nums">
            No phone/matric · {description.length}/{DESC_MAX}
          </span>
        </div>
        <textarea
          id="report-description"
          rows={3}
          maxLength={DESC_MAX}
          value={description}
          onChange={(e) => onChangeDescription(e.target.value.slice(0, DESC_MAX))}
          aria-invalid={descPii.hasPii ? true : undefined}
          aria-describedby={descPii.hasPii ? 'report-description-pii-warning' : 'report-description-help'}
          placeholder={
            reportType === 'lost'
              ? 'Describe physical condition, stickers, case color, where you last had it...'
              : isFoundStudentId
                ? 'Describe where on campus it was found. Do not type names or matric numbers.'
                : 'Describe general color, model, and location found without revealing private marks.'
          }
          className={`w-full text-base sm:text-sm px-3.5 py-2.5 rounded-[10px] border bg-white dark:bg-[#141311] text-[#1F1B16] dark:text-[#F5F1EA] placeholder:text-[#5C554C] dark:placeholder:text-[#A8A095] focus:border-[#0F6E6E] ${
            descPii.hasPii ? 'border-[#E8A317]' : 'border-[#857C70] dark:border-[#787065]'
          }`}
          required
        />
        {descPii.hasPii ? (
          <p
            id="report-description-pii-warning"
            role="status"
            className="mt-1.5 text-xs font-medium text-[#7A5000] dark:text-[#F9CF7C] flex items-start gap-1.5"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{descPii.errorMessage || 'Privacy warning: remove phone numbers, emails, or matric numbers before posting.'}</span>
          </p>
        ) : (
          <p id="report-description-help" className="mt-1 text-xs text-[#5C554C] dark:text-[#A8A095]">
            Keep private details (serial numbers, lock screen wallpaper) for the verification question.
          </p>
        )}
      </div>
    </>
  );
};
