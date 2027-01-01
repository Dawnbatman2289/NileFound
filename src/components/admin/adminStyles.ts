import type React from 'react';
import { formatDateDDMMYYYY } from '../../utils/dateFormatter.ts';

export const ADMIN_CARD =
  'bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] shadow-xs';

export const ADMIN_INPUT =
  'w-full text-base sm:text-sm px-3.5 py-2.5 rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#141311] text-[#1F1B16] dark:text-[#F5F1EA] placeholder:text-[#5C554C] dark:placeholder:text-[#A8A095] focus:border-[#0F6E6E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6E6E] min-h-[44px]';

export const ADMIN_SELECT =
  'w-full text-base sm:text-sm px-3 py-2.5 rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#141311] text-[#1F1B16] dark:text-[#F5F1EA] focus:border-[#0F6E6E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6E6E] min-h-[44px] cursor-pointer';

export const ADMIN_LABEL =
  'block text-xs font-semibold uppercase tracking-wide text-[#4A443C] dark:text-[#CEC7BB] mb-1.5';

export const ADMIN_ACCENT_TEXT = 'text-[#0F6E6E] dark:text-[#3BB5B5]';

export const ADMIN_BTN_PRIMARY =
  'inline-flex items-center justify-center gap-1.5 bg-[#0F6E6E] hover:bg-[#0C5656] disabled:opacity-55 text-white text-sm font-semibold px-4 py-2.5 rounded-[10px] transition-colors min-h-[44px] cursor-pointer btn-campus shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6E6E]';

export const ADMIN_BTN_AMBER =
  'inline-flex items-center justify-center gap-1.5 bg-[#E8A317] hover:bg-[#d69310] disabled:opacity-55 text-[#1F1B16] text-sm font-semibold px-4 py-2.5 rounded-[10px] transition-colors min-h-[44px] cursor-pointer btn-campus shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6E6E]';

export const ADMIN_BTN_SECONDARY =
  'inline-flex items-center justify-center gap-1.5 bg-white dark:bg-[#28241F] hover:bg-[#FAF6EF] dark:hover:bg-[#332E27] disabled:opacity-55 text-[#1F1B16] dark:text-[#F5F1EA] text-sm font-medium px-3.5 py-2.5 rounded-[10px] border border-[#857C70] dark:border-[#787065] transition-colors min-h-[44px] cursor-pointer btn-campus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6E6E]';

export const ADMIN_BTN_DANGER =
  'inline-flex items-center justify-center gap-1.5 bg-white dark:bg-[#28241F] hover:bg-[#FDF2F2] dark:hover:bg-[#2B0E0E] disabled:opacity-55 text-[#9B1C1C] dark:text-[#F87171] text-sm font-semibold px-3.5 py-2.5 rounded-[10px] border border-[#F87171]/55 transition-colors min-h-[44px] cursor-pointer btn-campus focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9B1C1C]';

/** Returns true when a pointer event landed strictly outside a native <dialog> box. */
export function isPointerOutsideDialog(
  e: React.PointerEvent<HTMLDialogElement>,
  dialog: HTMLDialogElement
): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    e.clientX < rect.left ||
    e.clientX > rect.right ||
    e.clientY < rect.top ||
    e.clientY > rect.bottom
  );
}

/** Formats an ISO timestamp strictly in West Africa Time (Africa/Lagos). */
export function formatWatDateTime(dateInput: string | number | Date | null | undefined): string {
  if (!dateInput) return 'Not recorded';
  try {
    const d = new Date(dateInput);
    if (Number.isNaN(d.getTime())) return String(dateInput);
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Lagos',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d) + ' WAT';
  } catch {
    return formatDateDDMMYYYY(dateInput);
  }
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'has', 'have', 'was', 'were',
  'are', 'its', 'inside', 'near', 'under', 'over', 'one', 'two', 'yes', 'none', 'item',
]);

function tokenizeCue(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2 && !STOPWORDS.has(w))
    )
  );
}

export interface AnswerOverlapResult {
  matched: string[];
  totalExpected: number;
}

/** Subtle advisory token overlap between expected and submitted claim answers (never auto-approves). */
export function computeAnswerOverlap(expected?: string, submitted?: string): AnswerOverlapResult | null {
  if (!expected?.trim() || !submitted?.trim()) return null;
  const expectedTokens = tokenizeCue(expected);
  if (expectedTokens.length === 0) return null;
  const submittedSet = new Set(tokenizeCue(submitted));
  const matched = expectedTokens.filter((tok) => submittedSet.has(tok));
  return { matched, totalExpected: expectedTokens.length };
}
