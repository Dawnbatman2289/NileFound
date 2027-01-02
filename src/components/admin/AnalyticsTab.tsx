/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure CSS horizontal-bar Spark ($0) Analytics & Shift Handover Summary tab.
 * Zero charting library dependencies.
 */

import React, { useMemo, useState } from 'react';
import { BarChart3, Check, Clock, Copy, MapPin, MessageSquare, PackageCheck } from 'lucide-react';
import { CampusItem, ClaimRecord } from '../../types/index.ts';
import { computeCampusAnalytics, isActiveCustodyItem } from '../../utils/admin.ts';
import type { ServerCounts } from './AdminSections.tsx';
import { ADMIN_ACCENT_TEXT, ADMIN_BTN_PRIMARY, ADMIN_BTN_SECONDARY, ADMIN_CARD } from './adminStyles.ts';

interface AnalyticsTabProps {
  items: CampusItem[];
  claims: ClaimRecord[];
  serverCounts: ServerCounts | null;
  hasMoreItems: boolean;
  shiftHandoverSummary: string;
  onSuccessNotice: (msg: string) => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const AnalyticsTab: React.FC<AnalyticsTabProps> = ({
  items,
  claims,
  serverCounts,
  hasMoreItems,
  shiftHandoverSummary,
  onSuccessNotice,
}) => {
  const [copied, setCopied] = useState(false);

  const analytics = useMemo(() => computeCampusAnalytics(items, claims), [items, claims]);

  // Mutually exclusive unclaimed aging buckets for found open/claim_requested/verified items
  const agingBuckets = useMemo(() => {
    const nowMs = Date.now();
    let days0to7 = 0;
    let days8to14 = 0;
    let days15to30 = 0;
    let days30plus = 0;

    for (const item of items) {
      if (item.type !== 'found') continue;
      if (item.status === 'returned' || item.status === 'expired') continue;
      const createdMs = new Date(item.createdAt).getTime();
      if (Number.isNaN(createdMs)) continue;
      const ageDays = Math.max(0, (nowMs - createdMs) / DAY_MS);
      if (ageDays > 30) days30plus += 1;
      else if (ageDays > 14) days15to30 += 1;
      else if (ageDays > 7) days8to14 += 1;
      else days0to7 += 1;
    }

    const total = days0to7 + days8to14 + days15to30 + days30plus;
    return [
      { label: '0–7 days', count: days0to7, barClass: 'bg-[#2F7D4F]', note: 'Fresh' },
      { label: '8–14 days', count: days8to14, barClass: 'bg-[#0F6E6E]', note: 'Follow up' },
      { label: '15–30 days', count: days15to30, barClass: 'bg-[#E8A317]', note: 'Aging' },
      { label: '30+ days', count: days30plus, barClass: 'bg-[#9B1C1C]', note: 'Review / expire' },
    ].map((b) => ({
      ...b,
      pct: total > 0 ? Math.round((b.count / total) * 100) : 0,
    }));
  }, [items]);

  const totalFound = serverCounts ? serverCounts.totalFound : items.filter((i) => i.type === 'found').length;
  const foundReturned = serverCounts
    ? serverCounts.foundReturned
    : items.filter((i) => i.type === 'found' && i.status === 'returned').length;
  const overallReturnRate = totalFound > 0 ? Math.min(100, Math.round((foundReturned / totalFound) * 100)) : 0;
  const maxHotspot = Math.max(1, ...analytics.buildingHotspots.map((b) => b.count));
  const activeCustodyCount = serverCounts ? serverCounts.custodyCount : items.filter(isActiveCustodyItem).length;

  const formatMetric = (count: number, capped?: boolean) => (capped ? `${count}+` : String(count));

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(shiftHandoverSummary);
      setCopied(true);
      onSuccessNotice('Shift handover summary copied (no personal info included).');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      onSuccessNotice('Select and copy the shift handover summary box below.');
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shiftHandoverSummary)}`;

  return (
    <div className="space-y-5">
      <div className={`${ADMIN_CARD} p-5 flex flex-wrap items-center justify-between gap-3`}>
        <div className="space-y-0.5">
          <h2 className="font-serif font-bold text-base flex items-center gap-2">
            <BarChart3 className={`w-4 h-4 ${ADMIN_ACCENT_TEXT}`} />
            <span>Campus Desk Analytics</span>
          </h2>
          <p className="text-xs text-[#5C554C] dark:text-[#A8A095]">
            {hasMoreItems
              ? `Category, hotspot, and aging charts reflect ${items.length} loaded notices (Load more in Inventory for deeper trends).`
              : `Computed locally from ${items.length} loaded campus notices, with zero extra cloud cost.`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className={`${ADMIN_CARD} p-4`}>
          <span className="text-xs font-medium text-[#5C554C] dark:text-[#A8A095]">Return Rate</span>
          <div className="font-serif text-2xl sm:text-3xl font-bold text-[#2F7D4F] dark:text-[#75CE9A] mt-1">
            {overallReturnRate}%
          </div>
          <span className="text-xs text-[#5C554C] dark:text-[#A8A095]">
            {formatMetric(foundReturned, serverCounts?.isCapped?.foundReturned)} / {formatMetric(totalFound, serverCounts?.isCapped?.totalFound)} found
          </span>
        </div>

        <div className={`${ADMIN_CARD} p-4`}>
          <span className="text-xs font-medium text-[#5C554C] dark:text-[#A8A095] flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> Median Turnaround
          </span>
          <div className={`font-serif text-2xl sm:text-3xl font-bold mt-1 ${ADMIN_ACCENT_TEXT}`}>
            {analytics.medianDaysToReturn !== null ? `${analytics.medianDaysToReturn}d` : '—'}
          </div>
          <span className="text-xs text-[#5C554C] dark:text-[#A8A095]">
            {analytics.medianDaysToReturn !== null ? 'Loaded returned items' : 'No returns yet'}
          </span>
        </div>

        <div className={`${ADMIN_CARD} p-4`}>
          <span className="text-xs font-medium text-[#5C554C] dark:text-[#A8A095] flex items-center gap-1">
            <PackageCheck className="w-3.5 h-3.5" /> Active Custody
          </span>
          <div className={`font-serif text-2xl sm:text-3xl font-bold mt-1 ${ADMIN_ACCENT_TEXT}`}>
            {formatMetric(activeCustodyCount, serverCounts?.isCapped?.custodyCount)}
          </div>
          <span className="text-xs text-[#5C554C] dark:text-[#A8A095]">Excludes returned/expired</span>
        </div>

        <div className={`${ADMIN_CARD} p-4`}>
          <span className="text-xs font-medium text-[#5C554C] dark:text-[#A8A095]">Unclaimed &gt;30d</span>
          <div className={`font-serif text-2xl sm:text-3xl font-bold mt-1 ${analytics.unclaimedAging.over30Days > 0 ? 'text-[#9B1C1C] dark:text-[#F87171]' : 'text-[#1F1B16] dark:text-[#F5F1EA]'}`}>
            {analytics.unclaimedAging.over30Days}
          </div>
          <span className="text-xs text-[#5C554C] dark:text-[#A8A095]">
            {analytics.unclaimedAging.over14Days} over 14d · {analytics.unclaimedAging.over7Days} over 7d
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Return Rate by Category */}
        <section className={`${ADMIN_CARD} p-5 space-y-3.5`} aria-labelledby="analytics-cat-title">
          <h3 id="analytics-cat-title" className="font-serif font-bold text-sm">
            Return Rate by Category
          </h3>
          {analytics.categoryStats.length === 0 ? (
            <p className="text-sm text-[#5C554C] dark:text-[#A8A095]">No found items logged yet to calculate category rates.</p>
          ) : (
            <ul className="space-y-3">
              {analytics.categoryStats.slice(0, 8).map((cat) => (
                <li key={cat.category} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium truncate">{cat.label}</span>
                    <span className="text-[#5C554C] dark:text-[#A8A095] shrink-0 font-mono">
                      {cat.returnedCount}/{cat.foundCount} ({cat.returnRate}%)
                    </span>
                  </div>
                  <div
                    role="img"
                    aria-label={`${cat.label}: ${cat.returnRate}% returned (${cat.returnedCount} of ${cat.foundCount})`}
                    className="h-2.5 w-full rounded-full bg-[#EAE3D7] dark:bg-[#28241F] overflow-hidden"
                  >
                    <div
                      className="h-full rounded-full bg-[#0F6E6E] dark:bg-[#3BB5B5] transition-all"
                      style={{ width: `${Math.max(cat.returnRate, cat.foundCount > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Top Campus Loss Hotspots */}
        <section className={`${ADMIN_CARD} p-5 space-y-3.5`} aria-labelledby="analytics-hotspot-title">
          <h3 id="analytics-hotspot-title" className="font-serif font-bold text-sm flex items-center gap-1.5">
            <MapPin className={`w-4 h-4 ${ADMIN_ACCENT_TEXT}`} />
            <span>Top Campus Hotspots (Alias-Merged)</span>
          </h3>
          {analytics.buildingHotspots.length === 0 ? (
            <p className="text-sm text-[#5C554C] dark:text-[#A8A095]">No campus location records loaded yet.</p>
          ) : (
            <ul className="space-y-3">
              {analytics.buildingHotspots.map((spot) => {
                const widthPct = Math.round((spot.count / maxHotspot) * 100);
                return (
                  <li key={spot.location} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium truncate">{spot.location}</span>
                      <span className="text-[#5C554C] dark:text-[#A8A095] shrink-0 font-mono">
                        {spot.count} {spot.count === 1 ? 'report' : 'reports'}
                      </span>
                    </div>
                    <div
                      role="img"
                      aria-label={`${spot.location}: ${spot.count} reports`}
                      className="h-2.5 w-full rounded-full bg-[#EAE3D7] dark:bg-[#28241F] overflow-hidden"
                    >
                      <div
                        className="h-full rounded-full bg-[#E8A317] transition-all"
                        style={{ width: `${Math.max(widthPct, 6)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Unclaimed Aging Buckets */}
        <section className={`${ADMIN_CARD} p-5 space-y-3.5`} aria-labelledby="analytics-aging-title">
          <h3 id="analytics-aging-title" className="font-serif font-bold text-sm">
            Unclaimed Found-Item Aging Buckets
          </h3>
          <ul className="space-y-3">
            {agingBuckets.map((bucket) => (
              <li key={bucket.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium">
                    {bucket.label} <span className="text-[#5C554C] dark:text-[#A8A095]">· {bucket.note}</span>
                  </span>
                  <span className="font-mono text-[#5C554C] dark:text-[#A8A095]">
                    {bucket.count} ({bucket.pct}%)
                  </span>
                </div>
                <div
                  role="img"
                  aria-label={`${bucket.label}: ${bucket.count} items (${bucket.pct}%)`}
                  className="h-2.5 w-full rounded-full bg-[#EAE3D7] dark:bg-[#28241F] overflow-hidden"
                >
                  <div
                    className={`h-full rounded-full ${bucket.barClass} transition-all`}
                    style={{ width: `${bucket.count > 0 ? Math.max(bucket.pct, 5) : 0}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* WhatsApp-ready Shift Handover Summary */}
        <section className={`${ADMIN_CARD} p-5 space-y-3`} aria-labelledby="shift-handover-title">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 id="shift-handover-title" className="font-serif font-bold text-sm">
              Shift Handover Summary (Zero PII)
            </h3>
            <span className="text-xs px-2 py-0.5 rounded-full bg-[#EDF7F1] dark:bg-[#0E2417] text-[#1B5633] dark:text-[#75CE9A] font-medium">
              WhatsApp-ready
            </span>
          </div>
          <pre className="whitespace-pre-wrap text-xs leading-relaxed font-sans bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931] rounded-[10px] p-3.5 text-[#1F1B16] dark:text-[#F5F1EA]">
            {shiftHandoverSummary}
          </pre>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void handleCopySummary()} className={ADMIN_BTN_PRIMARY}>
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied!' : 'Copy Summary'}</span>
            </button>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={ADMIN_BTN_SECONDARY}
            >
              <MessageSquare className="w-4 h-4" />
              <span>Share via WhatsApp</span>
            </a>
          </div>
        </section>
      </div>
    </div>
  );
};
