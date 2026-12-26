/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Limited, PII-free public preview card for signed-out visitors opening a shared /item/:id link.
 */

import React, { useEffect, useState } from 'react';
import { MapPin, Clock, Lock, ArrowRight, ArrowLeft } from 'lucide-react';
import { CATEGORIES } from '../config/catalog.ts';
import { formatRelativeTime } from '../utils/dateFormatter.ts';
import type { PublicItemPreview } from '../services/firestore/items.ts';

const CATEGORY_LABEL_MAP = new Map<string, string>(CATEGORIES.map((c) => [c.id, c.label]));
const HOLDING_LABELS: Record<PublicItemPreview['holdingLocation'], string> = {
  finder_holding: 'With Finder on campus',
  security_main_gate: 'Main Gate Security Post',
  student_affairs_office: 'Student Affairs Office',
  faculty_officer: 'Faculty Officer Desk',
  library_desk: 'Nile Main Library Desk',
};

const PREVIEW_STATUS_LABEL: Record<PublicItemPreview['status'], string> = {
  open: 'Open',
  claim_requested: 'Claim Pending',
  verified: 'Verified',
  returned: 'Returned',
  expired: 'Expired',
};

const PREVIEW_STATUS_BADGE: Record<PublicItemPreview['status'], string> = {
  open: 'bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A] border-[#2F7D4F]/30',
  claim_requested: 'bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C] border-[#E8A317]/35',
  verified: 'bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[#0F6E6E] dark:text-[#199595] border-[#0F6E6E]/30',
  returned: 'bg-[#F5EFE4] dark:bg-[#28241F] text-[#4A443C] dark:text-[#CEC7BB] border-[#857C70]/40',
  expired: 'bg-[#FDF2F2] dark:bg-[#2B0E0E] text-[#9B1C1C] dark:text-[#F87171] border-[#F87171]/35',
};

interface PublicItemPreviewCardProps {
  itemId: string;
  onSignInToView: () => void;
  onDismiss: () => void;
}

export const PublicItemPreviewCard: React.FC<PublicItemPreviewCardProps> = ({
  itemId,
  onSignInToView,
  onDismiss,
}) => {
  const [preview, setPreview] = useState<PublicItemPreview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    import('../services/firestore/items.ts')
      .then(({ fetchPublicPreviewById }) => fetchPublicPreviewById(itemId))
      .then((res) => {
        if (active) setPreview(res);
      })
      .catch(() => {
        if (active) setPreview(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [itemId]);

  const isClosed = preview?.status === 'returned' || preview?.status === 'expired';

  return (
    <section
      aria-label="Shared campus item preview"
      className="max-w-xl mx-auto my-8 p-6 rounded-[16px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] shadow-sm space-y-5"
    >
      {loading ? (
        <div role="status" aria-live="polite" className="space-y-4">
          <span className="sr-only">Loading shared notice preview</span>
          <div className="flex items-center justify-between gap-2">
            <div className="h-6 w-24 rounded-[8px] bg-[#E6DFD3] dark:bg-[#2E2A24] animate-pulse" />
            <div className="h-6 w-28 rounded-full bg-[#E6DFD3] dark:bg-[#2E2A24] animate-pulse" />
          </div>
          <div className="space-y-2.5">
            <div className="h-7 w-3/4 rounded-[8px] bg-[#E6DFD3] dark:bg-[#2E2A24] animate-pulse" />
            <div className="h-4 w-2/3 rounded-[8px] bg-[#F0EAE0] dark:bg-[#28241F] animate-pulse" />
          </div>
          <div className="h-16 w-full rounded-[12px] bg-[#F5EFE4] dark:bg-[#141311] animate-pulse" />
        </div>
      ) : preview ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={preview.type === 'lost' ? 'stamp-lost' : 'stamp-found'}>
                {preview.type === 'lost' ? 'Lost Item' : 'Found Item'}
              </span>
              <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${PREVIEW_STATUS_BADGE[preview.status]}`}>
                {PREVIEW_STATUS_LABEL[preview.status]}
              </span>
            </div>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full border border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#28241F] text-[#4A443C] dark:text-[#CEC7BB]">
              {CATEGORY_LABEL_MAP.get(preview.category) || 'Campus Item'}
            </span>
          </div>

          <div className="space-y-2">
            <h2 className="font-serif font-bold text-2xl text-[#1F1B16] dark:text-[#F5F1EA]">
              {preview.title}
            </h2>
            <div className="flex flex-wrap items-center gap-4 text-sm text-[#5C554C] dark:text-[#A8A095]">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#0F6E6E] dark:text-[#199595]" />
                {preview.location}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-4 h-4" />
                {formatRelativeTime(preview.createdAt)}
              </span>
            </div>
            {preview.type === 'found' && (
              <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">
                Custody: {HOLDING_LABELS[preview.holdingLocation] || 'On campus'}
              </p>
            )}
          </div>

          {isClosed && (
            <div
              role="status"
              className="p-3.5 rounded-[12px] bg-[#FEF7E9] dark:bg-[#2B210A] border border-[#E8A317]/40 text-xs text-[#7A5000] dark:text-[#F9CF7C]"
            >
              {preview.status === 'returned'
                ? 'This item has already been returned to its owner and is closed for claims.'
                : 'This campus notice has expired and is no longer active.'}
            </div>
          )}

          <div className="p-3.5 rounded-[12px] bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] flex items-start gap-2.5 text-xs text-[#4A443C] dark:text-[#CEC7BB]">
            <Lock className="w-4 h-4 text-[#0F6E6E] dark:text-[#199595] shrink-0 mt-0.5" />
            <span>
              To protect campus privacy, photos, full descriptions, and claim verification are only visible after signing in with a verified <strong>@nileuniversity.edu.ng</strong> account.
            </span>
          </div>
        </>
      ) : (
        <div className="space-y-3 text-center py-2">
          <div className="w-11 h-11 rounded-full bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[#0F6E6E] dark:text-[#199595] flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="font-serif font-bold text-xl">Shared NileFound Notice</h2>
          <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB]">
            Sign in with your verified <strong>@nileuniversity.edu.ng</strong> email address to view this campus notice and submit a claim.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E6DFD3] dark:border-[#2E2A24]">
        <button
          type="button"
          onClick={onDismiss}
          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#28241F] text-sm font-medium cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Campus Board</span>
        </button>

        <button
          type="button"
          onClick={onSignInToView}
          className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[44px] rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold cursor-pointer btn-campus"
        >
          <span>{isClosed ? 'Sign in to view notice' : 'Sign in to view full item'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </section>
  );
};
