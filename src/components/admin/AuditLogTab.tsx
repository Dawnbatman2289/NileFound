/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Read-only Campus Security & Admin Audit Log tab with true server-side action filtering
 * across all 10 AuditAction entries and BOM-prefixed CSV export.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { RefreshCw, Download, ShieldCheck, Clock } from 'lucide-react';
import { AuditAction, AuditLogRecord } from '../../types/index.ts';
import { formatRelativeTime } from '../../utils/dateFormatter.ts';
import { formatAuditActionLabel } from '../../utils/labels.ts';
import { downloadCsvWithBom, sanitizeCsvCell } from '../../utils/csv.ts';
import { ADMIN_ACCENT_TEXT, ADMIN_CARD, formatWatDateTime } from './adminStyles.ts';

interface AuditLogTabProps {
  isDemoMode: boolean;
  isAdmin?: boolean;
  isSecurity?: boolean;
}

const ACTION_BADGE: Record<AuditAction, string> = {
  custody_confirmed: 'bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[#0F6E6E] dark:text-[#3BB5B5] border-[#0F6E6E]/30',
  claim_approved: 'bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A] border-[#2F7D4F]/30',
  claim_rejected: 'bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C] border-[#E8A317]/35',
  item_returned: 'bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A] border-[#2F7D4F]/30',
  item_deleted: 'bg-[#FDF2F2] dark:bg-[#2B0E0E] text-[#9B1C1C] dark:text-[#F87171] border-[#F87171]/35',
  role_changed: 'bg-[#F5EFE4] dark:bg-[#28241F] text-[#4A443C] dark:text-[#CEC7BB] border-[#857C70]/40',
  item_logged: 'bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[#0F6E6E] dark:text-[#3BB5B5] border-[#0F6E6E]/30',
  item_edited: 'bg-[#F5EFE4] dark:bg-[#28241F] text-[#4A443C] dark:text-[#CEC7BB] border-[#857C70]/40',
  items_expired: 'bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C] border-[#E8A317]/35',
  direct_handover: 'bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A] border-[#2F7D4F]/30',
};

const ALL_FILTER_OPTIONS: ReadonlyArray<{ id: 'all' | AuditAction; label: string; adminOnly?: boolean }> = [
  { id: 'all', label: 'All' },
  { id: 'item_logged', label: 'Logged' },
  { id: 'item_edited', label: 'Edited' },
  { id: 'custody_confirmed', label: 'Custody' },
  { id: 'direct_handover', label: 'Direct Handover' },
  { id: 'claim_approved', label: 'Approved' },
  { id: 'claim_rejected', label: 'Rejected' },
  { id: 'item_returned', label: 'Returned' },
  { id: 'items_expired', label: 'Expired' },
  { id: 'item_deleted', label: 'Deleted' },
  { id: 'role_changed', label: 'Roles', adminOnly: true },
];

export const AuditLogTab: React.FC<AuditLogTabProps> = ({
  isDemoMode,
  isAdmin = true,
  isSecurity = false,
}) => {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | undefined>(undefined);
  const [hasMore, setHasMore] = useState(false);
  const [filter, setFilter] = useState<'all' | AuditAction>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isExportingMore, setIsExportingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleFilterOptions = useMemo(
    () => ALL_FILTER_OPTIONS.filter((opt) => !opt.adminOnly || isAdmin),
    [isAdmin]
  );

  const loadLogs = useCallback(async (activeFilter: 'all' | AuditAction = filter) => {
    if (isDemoMode) {
      setLogs([]);
      setCursor(undefined);
      setHasMore(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const { fetchAuditLogsPage } = await import('../../services/firestore/auditLogs.ts');
      const page = await fetchAuditLogsPage(undefined, 25, {
        isAdmin,
        isSecurity,
        actionFilter: activeFilter === 'all' ? undefined : activeFilter,
      });
      setLogs(page.logs as AuditLogRecord[]);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch {
      setError('Could not load the audit log. Check your connection and try again.');
    } finally {
      setIsLoading(false);
    }
  }, [isDemoMode, isAdmin, isSecurity, filter]);

  const loadMoreLogs = useCallback(async () => {
    if (isDemoMode || isLoadingMore || !hasMore || !cursor) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const { fetchAuditLogsPage } = await import('../../services/firestore/auditLogs.ts');
      const page = await fetchAuditLogsPage(cursor, 25, {
        isAdmin,
        isSecurity,
        actionFilter: filter === 'all' ? undefined : filter,
      });
      setLogs((prev) => {
        const seen = new Set(prev.map((entry) => entry.id));
        return [...prev, ...(page.logs as AuditLogRecord[]).filter((entry) => !seen.has(entry.id))];
      });
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch {
      setError('Could not load older audit entries. Check your connection and try again.');
    } finally {
      setIsLoadingMore(false);
    }
  }, [isDemoMode, isLoadingMore, hasMore, cursor, isAdmin, isSecurity, filter]);

  useEffect(() => {
    void loadLogs(filter);
  }, [loadLogs, filter]);

  const writeCsv = (entries: AuditLogRecord[]) => {
    const header = ['Timestamp (WAT)', 'Action', 'Actor Role', 'Actor UID', 'Target Type', 'Target ID', 'Summary'];
    const rows = entries.map((entry) => [
      formatWatDateTime(entry.createdAt),
      formatAuditActionLabel(entry.action),
      entry.actorRole,
      entry.actorId,
      entry.targetType,
      entry.targetId,
      entry.summary,
    ]);
    const csv = [header, ...rows].map((row) => row.map((cell) => sanitizeCsvCell(String(cell ?? ''))).join(',')).join('\n');
    downloadCsvWithBom(`nilefound-audit-log-${filter}-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  const handleLoadMoreAndExport = async () => {
    if (isDemoMode || isExportingMore) return;
    setIsExportingMore(true);
    setError(null);
    try {
      const { fetchAuditLogsPage } = await import('../../services/firestore/auditLogs.ts');
      const seen = new Set(logs.map((entry) => entry.id));
      const collected = [...logs];
      let nextCursor = cursor;
      let more = hasMore;
      let pages = 0;

      while (more && nextCursor && pages < 5) {
        const page = await fetchAuditLogsPage(nextCursor, 45, {
          isAdmin,
          isSecurity,
          actionFilter: filter === 'all' ? undefined : filter,
        });
        for (const entry of page.logs as AuditLogRecord[]) {
          if (!seen.has(entry.id)) {
            seen.add(entry.id);
            collected.push(entry);
          }
        }
        nextCursor = page.nextCursor;
        more = page.hasMore;
        pages += 1;
      }

      setLogs(collected);
      setCursor(nextCursor);
      setHasMore(more);
      writeCsv(collected);
    } catch {
      setError('Could not finish loading older entries for export.');
    } finally {
      setIsExportingMore(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${ADMIN_CARD} p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3`}>
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className={`w-4 h-4 ${ADMIN_ACCENT_TEXT}`} />
            <h2 className="font-serif font-bold text-base">Immutable Campus Audit Log</h2>
          </div>
          <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">
            Server-filtered append-only ledger covering intake, edits, custody, handovers, claims, expiry, deletions{isAdmin ? ', and role changes' : ''}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void loadLogs(filter)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#28241F] text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            disabled={logs.length === 0}
            onClick={() => writeCsv(logs)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-[10px] border border-[#0F6E6E]/45 bg-white dark:bg-[#28241F] text-[#0F6E6E] dark:text-[#3BB5B5] disabled:opacity-50 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export loaded ({logs.length})</span>
          </button>
          {hasMore && (
            <button
              type="button"
              disabled={isExportingMore}
              onClick={() => void handleLoadMoreAndExport()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingMore ? 'Exporting…' : 'Load more & export'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter audit log by action">
        {visibleFilterOptions.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={filter === opt.id}
            onClick={() => setFilter(opt.id)}
            className={`px-3 py-2 min-h-[44px] min-w-[44px] rounded-[10px] text-xs font-semibold border transition-colors cursor-pointer ${
              filter === opt.id
                ? 'bg-[#0F6E6E] text-white border-[#0F6E6E]'
                : 'bg-white dark:bg-[#1E1C18] text-[#4A443C] dark:text-[#CEC7BB] border-[#C4BBAF] dark:border-[#3E3931]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-[10px] bg-[#FDF2F2] dark:bg-[#2B0E0E] border border-[#F87171]/50 text-[#9B1C1C] dark:text-[#F87171] text-sm">
          {error}
        </div>
      )}

      {isDemoMode ? (
        <div className={`${ADMIN_CARD} p-8 text-center text-sm text-[#5C554C] dark:text-[#A8A095]`}>
          Audit logs are recorded live in Firestore outside Test Mode.
        </div>
      ) : isLoading ? (
        <div role="status" aria-live="polite" className="space-y-2.5">
          {[0, 1, 2].map((slot) => (
            <div key={slot} className={`${ADMIN_CARD} p-4 space-y-2.5 animate-pulse`}>
              <div className="flex items-center gap-2">
                <div className="h-5 w-24 rounded-full bg-[#EAE3D7] dark:bg-[#28241F]" />
                <div className="h-4 w-16 rounded bg-[#EAE3D7] dark:bg-[#28241F]" />
              </div>
              <div className="h-4 w-3/4 rounded bg-[#EAE3D7] dark:bg-[#28241F]" />
            </div>
          ))}
          <span className="sr-only">Loading audit log entries</span>
        </div>
      ) : logs.length === 0 ? (
        <div className={`${ADMIN_CARD} p-8 text-center text-sm text-[#5C554C] dark:text-[#A8A095]`}>
          No audit entries found on the server for &ldquo;{filter === 'all' ? 'All Actions' : formatAuditActionLabel(filter)}&rdquo;.
        </div>
      ) : (
        <div className="space-y-2.5">
          {logs.map((entry) => (
            <article key={entry.id} className={`${ADMIN_CARD} p-4 flex flex-wrap items-start justify-between gap-3`}>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${ACTION_BADGE[entry.action] ?? ACTION_BADGE.item_edited}`}>
                    {formatAuditActionLabel(entry.action)}
                  </span>
                  <span className="text-xs font-medium text-[#5C554C] dark:text-[#A8A095] capitalize">
                    by {entry.actorRole}
                  </span>
                  <span className="text-xs text-[#5C554C] dark:text-[#A8A095] font-mono">
                    {entry.targetType}:{entry.targetId.slice(0, 14)}
                  </span>
                </div>
                <p className="text-sm text-[#1F1B16] dark:text-[#F5F1EA] break-words">{entry.summary}</p>
              </div>
              <span
                title={formatWatDateTime(entry.createdAt)}
                className="inline-flex items-center gap-1 text-xs text-[#5C554C] dark:text-[#A8A095] shrink-0"
              >
                <Clock className="w-3.5 h-3.5" />
                {formatRelativeTime(entry.createdAt)}
              </span>
            </article>
          ))}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={() => void loadMoreLogs()}
                className="min-h-[44px] px-5 py-2 rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#1E1C18] hover:bg-[#FAF6EF] dark:hover:bg-[#28241F] text-sm font-medium text-[#1F1B16] dark:text-[#F5F1EA] disabled:opacity-60 cursor-pointer btn-campus"
              >
                {isLoadingMore ? 'Loading older entries…' : 'Load more entries'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
