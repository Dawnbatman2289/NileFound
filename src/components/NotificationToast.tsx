/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Bottom-anchored toast supporting realtime notifications, UI tones, Undo actions,
 * and automatic pause on hover/focus.
 */

import React, { useEffect, useRef, useState } from 'react';
import { X, ExternalLink, RotateCcw } from 'lucide-react';
import { CampusNotification } from '../types/index.ts';
import { formatRelativeTime } from '../utils/dateFormatter.ts';
import type { UiToast } from '../providers/AppContext.tsx';

interface NotificationToastProps {
  notification: CampusNotification | null;
  uiToast?: UiToast | null;
  onDismiss: () => void;
  onView: (notification: CampusNotification) => void;
}

const AUTO_DISMISS_MS = 7000;

const TONE_BADGE: Record<NonNullable<UiToast['tone']>, string> = {
  info: 'bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[var(--color-accent-ink)] border-[#0F6E6E]/25',
  success: 'bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A] border-[#2F7D4F]/30',
  warning: 'bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C] border-[#E8A317]/40',
  error: 'bg-[#FDF2F2] dark:bg-[#2B0E0E] text-[#9B1C1C] dark:text-[#F87171] border-[#F87171]/40',
};

const TONE_LABEL: Record<NonNullable<UiToast['tone']>, string> = {
  info: 'Update',
  success: 'Done',
  warning: 'Heads up',
  error: 'Action needed',
};

export const NotificationToast: React.FC<NotificationToastProps> = ({
  notification,
  uiToast = null,
  onDismiss,
  onView,
}) => {
  const [paused, setPaused] = useState(false);
  const onDismissRef = useRef(onDismiss);
  const remainingRef = useRef(AUTO_DISMISS_MS);
  const startedAtRef = useRef(0);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const activeId = uiToast?.id ?? notification?.id ?? null;

  useEffect(() => {
    if (!activeId) return;
    remainingRef.current = AUTO_DISMISS_MS;
    setPaused(false);
  }, [activeId]);

  useEffect(() => {
    if (!activeId || paused) return;
    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      onDismissRef.current();
    }, Math.max(400, remainingRef.current));
    return () => {
      window.clearTimeout(timer);
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(400, remainingRef.current - elapsed);
    };
  }, [activeId, paused]);

  if (!activeId) return null;

  const isUi = Boolean(uiToast);
  const tone: NonNullable<UiToast['tone']> = uiToast?.tone ?? 'info';
  const badgeText = uiToast
    ? uiToast.title || TONE_LABEL[tone]
    : notification?.type === 'chat_message'
      ? 'Handover Chat'
      : 'Campus Update';
  const heading = uiToast ? uiToast.title || '' : notification?.title || '';
  const body = uiToast ? uiToast.message : notification?.message || '';
  const timestamp = uiToast ? uiToast.createdAt : notification?.createdAt;

  return (
    <div
      className="no-print fixed left-3 right-3 bottom-[max(4.75rem,calc(env(safe-area-inset-bottom)+4.25rem))] sm:bottom-5 sm:left-auto sm:right-5 z-50 sm:w-full sm:max-w-sm toast-enter"
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] shadow-xl p-3.5 sm:p-4 flex gap-3 relative overflow-hidden">
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-sans font-semibold px-2 py-0.5 rounded-[10px] border ${TONE_BADGE[tone]}`}>
              {badgeText}
            </span>
            <button
              type="button"
              onClick={onDismiss}
              className="text-[#5C554C] dark:text-[#A8A095] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] p-2 -mr-1 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[10px] cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!isUi && heading && (
            <h5 className="font-serif font-bold text-sm text-[#1F1B16] dark:text-[#F5F1EA] leading-snug">
              {heading}
            </h5>
          )}

          <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] line-clamp-2 leading-relaxed">
            {body}
          </p>

          <div className="pt-0.5 flex items-center justify-between gap-2">
            {uiToast?.actionLabel && uiToast.onAction ? (
              <button
                type="button"
                onClick={() => {
                  const fn = uiToast.onAction;
                  onDismiss();
                  fn?.();
                }}
                className="text-sm font-semibold text-[var(--color-accent-ink)] hover:underline inline-flex items-center gap-1.5 min-h-[44px] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{uiToast.actionLabel}</span>
              </button>
            ) : notification ? (
              <button
                type="button"
                onClick={() => {
                  onView(notification);
                  onDismiss();
                }}
                className="text-sm font-semibold text-[var(--color-accent-ink)] hover:underline inline-flex items-center gap-1 min-h-[44px] cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>View details</span>
              </button>
            ) : (
              <span />
            )}
            <span className="text-xs text-[#5C554C] dark:text-[#A8A095]">
              {formatRelativeTime(timestamp) || 'Just now'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
