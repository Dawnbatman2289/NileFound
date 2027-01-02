/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Reusable 1-tap WhatsApp share and Copy Link controls for campus items (PII-free).
 */

import React, { useEffect, useRef, useState } from 'react';
import { Share2, Link2, Check, AlertCircle } from 'lucide-react';
import { CampusItem } from '../types/index.ts';
import { buildItemShareUrl, buildWhatsAppItemShareUrl } from '../utils/shareLinks.ts';

interface ShareItemButtonsProps {
  item: Pick<CampusItem, 'id' | 'title' | 'type' | 'category' | 'location'>;
  compact?: boolean;
}

type CopyStatus = 'idle' | 'copied' | 'failed';

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy for browsers without clipboard permission.
    }
  }

  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return ok;
}

export const ShareItemButtons: React.FC<ShareItemButtonsProps> = ({ item, compact = false }) => {
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const whatsappHref = buildWhatsAppItemShareUrl(item);
  const shareUrl = buildItemShareUrl(item.id);

  const handleCopy = async () => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    const ok = await copyTextToClipboard(shareUrl);
    setCopyStatus(ok ? 'copied' : 'failed');
    resetTimerRef.current = window.setTimeout(() => {
      setCopyStatus('idle');
      resetTimerRef.current = null;
    }, 2200);
  };

  const sizeClass = compact
    ? 'px-3 py-2 min-h-[44px] text-xs'
    : 'px-3.5 py-2 min-h-[44px] text-xs sm:text-sm';

  return (
    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Share ${item.title} on WhatsApp`}
        className={`inline-flex items-center justify-center gap-1.5 ${sizeClass} rounded-[10px] bg-[#25D366]/15 hover:bg-[#25D366]/25 text-[#1B5633] dark:text-[#75CE9A] border border-[#2F7D4F]/30 font-semibold transition-colors whitespace-nowrap`}
      >
        <Share2 className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'WhatsApp' : 'Share on WhatsApp'}</span>
      </a>

      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={`Copy link for ${item.title}`}
        className={`inline-flex items-center justify-center gap-1.5 ${sizeClass} rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#28241F] text-[#1F1B16] dark:text-[#F5F1EA] hover:bg-[#F5EFE4] dark:hover:bg-[#332E27] font-medium transition-colors cursor-pointer whitespace-nowrap`}
      >
        {copyStatus === 'copied' ? (
          <Check className="w-3.5 h-3.5 text-[#2F7D4F] dark:text-[#75CE9A] shrink-0" />
        ) : copyStatus === 'failed' ? (
          <AlertCircle className="w-3.5 h-3.5 text-[#9B1C1C] dark:text-[#F87171] shrink-0" />
        ) : (
          <Link2 className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>
          {copyStatus === 'copied'
            ? 'Copied'
            : copyStatus === 'failed'
              ? 'Failed'
              : compact ? 'Copy' : 'Copy Link'}
        </span>
      </button>
    </div>
  );
};
