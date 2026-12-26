/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Reusable 1-tap WhatsApp share and Copy Link controls for campus items (PII-free).
 */

import React, { useState } from 'react';
import { Share2, Link2, Check } from 'lucide-react';
import { CampusItem } from '../types/index.ts';
import { buildItemShareUrl, buildWhatsAppItemShareUrl } from '../utils/shareLinks.ts';

interface ShareItemButtonsProps {
  item: Pick<CampusItem, 'id' | 'title' | 'type' | 'category' | 'location'>;
  compact?: boolean;
}

export const ShareItemButtons: React.FC<ShareItemButtonsProps> = ({ item, compact = false }) => {
  const [copied, setCopied] = useState(false);

  const whatsappHref = buildWhatsAppItemShareUrl(item);
  const shareUrl = buildItemShareUrl(item.id);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const sizeClass = compact
    ? 'px-2.5 py-1.5 min-h-[40px] text-xs'
    : 'px-3.5 py-2 min-h-[44px] text-xs sm:text-sm';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-1.5 ${sizeClass} rounded-[10px] bg-[#25D366]/15 hover:bg-[#25D366]/25 text-[#1B5633] dark:text-[#75CE9A] border border-[#2F7D4F]/30 font-semibold transition-colors`}
      >
        <Share2 className="w-3.5 h-3.5" />
        <span>Share on WhatsApp</span>
      </a>

      <button
        type="button"
        onClick={() => void handleCopy()}
        className={`inline-flex items-center gap-1.5 ${sizeClass} rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#28241F] text-[#1F1B16] dark:text-[#F5F1EA] hover:bg-[#F5EFE4] dark:hover:bg-[#332E27] font-medium transition-colors cursor-pointer`}
      >
        {copied ? <Check className="w-3.5 h-3.5 text-[#2F7D4F]" /> : <Link2 className="w-3.5 h-3.5" />}
        <span>{copied ? 'Link Copied' : 'Copy Link'}</span>
      </button>
    </div>
  );
};
