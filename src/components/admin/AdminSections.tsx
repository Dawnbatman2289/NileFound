import React, { lazy, Suspense, useRef } from 'react';
import { BarChart3, ShieldAlert, ShieldCheck, UserCheck, ScrollText } from 'lucide-react';
import { CampusItem, ClaimRecord, DemoPersonaOption, ItemIntakeRecord, ItemStatus, User } from '../../types/index.ts';
import { generateCampusAuditReport, isActiveCustodyItem } from '../../utils/admin.ts';
import type { useAdminPanel } from '../../hooks/useAdminPanel.ts';
import { ADMIN_ACCENT_TEXT, ADMIN_CARD } from './adminStyles.ts';
import type { PrintableSlipMode } from './PrintableSlipModal.tsx';

const ClaimsTab = lazy(() => import('./ClaimsTab.tsx').then((m) => ({ default: m.ClaimsTab })));
const CustodyTab = lazy(() => import('./CustodyTab.tsx').then((m) => ({ default: m.CustodyTab })));
const AllItemsTab = lazy(() => import('./AllItemsTab.tsx').then((m) => ({ default: m.AllItemsTab })));
const AnalyticsTab = lazy(() => import('./AnalyticsTab.tsx').then((m) => ({ default: m.AnalyticsTab })));
const AuditLogTab = lazy(() => import('./AuditLogTab.tsx').then((m) => ({ default: m.AuditLogTab })));
const RolesTab = lazy(() => import('./RolesTab.tsx').then((m) => ({ default: m.RolesTab })));
const PersonasTab = lazy(() => import('./PersonasTab.tsx').then((m) => ({ default: m.PersonasTab })));

export type DeskTab = 'claims' | 'custody' | 'all_items' | 'analytics' | 'audit_log' | 'roles' | 'personas';

export interface ServerCounts {
  pendingClaimsCount: number;
  custodyCount: number;
  awaitingCustodyCount?: number;
  totalReturned: number;
  totalFound: number;
  foundReturned: number;
  totalItems: number;
  isCapped?: Partial<Record<
    | 'totalItems'
    | 'totalFound'
    | 'foundReturned'
    | 'totalReturned'
    | 'custodyCount'
    | 'awaitingCustodyCount'
    | 'pendingClaimsCount',
    boolean
  >>;
  source?: 'count_query' | 'stats_doc';
}

export interface DeskKpiCard {
  label: string;
  value: string;
  color: string;
  sub: string;
  targetTab: DeskTab;
  statusPreset?: 'all' | ItemStatus;
}

export interface AdminTabHandlers {
  items: CampusItem[];
  claims?: ClaimRecord[];
  isDemoMode?: boolean;
  lowDataMode?: boolean;
  hasMoreItems?: boolean;
  isLoadingMoreItems?: boolean;
  onLoadMoreItems?: () => Promise<void> | void;
  onLoadAllItems?: () => Promise<CampusItem[] | null | void>;
  claimsError?: string | null;
  onRetryClaims?: () => void;
  hasMoreClaims?: boolean;
  isLoadingMoreClaims?: boolean;
  onLoadMoreClaims?: () => Promise<void> | void;
  onFetchClaimPrivateDetails?: (itemId: string, claimId: string) => Promise<void>;
  onUpdateItemStatus: (itemId: string, status: CampusItem['status']) => Promise<boolean> | void;
  onConfirmCustody?: (itemId: string) => Promise<boolean> | void;
  onDeleteItem?: (itemId: string) => Promise<boolean> | void;
  onApproveClaim: (claimId: string, itemId: string) => Promise<boolean> | void;
  onRejectClaim: (claimId: string) => Promise<boolean> | void;
  onOpenClaimChat?: (claim: ClaimRecord, item?: CampusItem) => void;
  onOpenAddFoundItem?: () => void;
  onOpenAddLostReport?: () => void;
  onOpenHandover?: (item: CampusItem, intake?: ItemIntakeRecord | null) => void;
  onPrintSlip?: (item: CampusItem, intake: ItemIntakeRecord | null, mode: PrintableSlipMode, claim?: ClaimRecord | null) => void;
  inventoryStatusPreset?: 'all' | ItemStatus;
  onInventoryStatusPresetApplied?: () => void;
  unreadChatClaimIds?: Set<string>;
  onSwitchPersona?: (user: User) => void;
  devPersonas?: DemoPersonaOption[];
}

function formatCapped(count: number, isCapped?: boolean): string {
  return isCapped ? `${count}+` : String(count);
}

export function buildDeskKpis(
  items: CampusItem[],
  claims: ClaimRecord[],
  custodyLen: number,
  pendingLen: number,
  sc: ServerCounts | null
): DeskKpiCard[] {
  const stats = generateCampusAuditReport(items, claims);
  const pendingTotal = sc ? sc.pendingClaimsCount : pendingLen;
  const custodyTotal = sc ? sc.custodyCount : custodyLen;
  const awaitingFallback = items.filter(
    (i) => isActiveCustodyItem(i) && i.type === 'found' && i.custodyStatus === 'awaiting_dropoff'
  ).length;
  const awaitingCustody = sc?.awaitingCustodyCount ?? awaitingFallback;
  const returnedTotal = sc ? sc.totalReturned : stats.totalReturned;
  const totalTracked = sc ? sc.totalItems : items.length;
  const returnRate = sc
    ? (sc.totalFound > 0 ? Math.min(100, Math.round((sc.foundReturned / sc.totalFound) * 100)) : 0)
    : stats.returnRate;

  const isFallback = !sc;
  const sliceSuffix = isFallback ? ' (loaded slice)' : '';

  return [
    {
      label: 'Pending Claims',
      value: formatCapped(pendingTotal, sc?.isCapped?.pendingClaimsCount),
      color: 'text-[#7A5000] dark:text-[#F9CF7C]',
      sub: `${pendingTotal === 0 ? 'Queue clear' : 'Awaiting review'}${sliceSuffix}`,
      targetTab: 'claims',
    },
    {
      label: 'Physical Custody',
      value: formatCapped(custodyTotal, sc?.isCapped?.custodyCount),
      color: ADMIN_ACCENT_TEXT,
      sub: `${awaitingCustody > 0 ? `${formatCapped(awaitingCustody, sc?.isCapped?.awaitingCustodyCount)} awaiting drop-off` : 'Active at desks'}${sliceSuffix}`,
      targetTab: 'custody',
    },
    {
      label: 'Reunited Items',
      value: formatCapped(returnedTotal, sc?.isCapped?.totalReturned),
      color: 'text-[#2F7D4F] dark:text-[#75CE9A]',
      sub: `${returnRate}% of found returned${sliceSuffix}`,
      targetTab: 'all_items',
      statusPreset: 'returned',
    },
    {
      label: 'Total Tracked',
      value: formatCapped(totalTracked, sc?.isCapped?.totalItems),
      color: 'text-[#1F1B16] dark:text-[#F5F1EA]',
      sub: sc ? (sc.isCapped?.totalItems ? 'Server capped at 50+' : 'Campus notices') : 'Loaded slice only',
      targetTab: 'all_items',
      statusPreset: 'all',
    },
  ];
}

export const RestrictedStaffView: React.FC<{ onNavigateToLogin: () => void }> = ({ onNavigateToLogin }) => (
  <div className={`max-w-md mx-auto my-12 p-8 text-center space-y-4 ${ADMIN_CARD}`}>
    <div className={`w-12 h-12 rounded-[10px] bg-[#FAF6EF] dark:bg-[#141311] ${ADMIN_ACCENT_TEXT} flex items-center justify-center mx-auto border border-[#C4BBAF] dark:border-[#3E3931]`}>
      <ShieldAlert className="w-6 h-6" />
    </div>
    <div className="space-y-1">
      <h1 className="font-serif font-bold text-base tracking-tight">Restricted Staff Area</h1>
      <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed">
        This desk is for the project owner and designated Nile University campus security personnel.
      </p>
    </div>
    <button type="button" onClick={onNavigateToLogin} className="bg-[#0F6E6E] text-white text-sm font-semibold px-5 py-2.5 rounded-[10px] hover:bg-[#0C5656] transition-colors min-h-[44px] cursor-pointer btn-campus shadow-xs">
      Sign In with Staff Account
    </button>
  </div>
);

const TAB_BASE =
  'py-3 px-3.5 font-medium border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap min-h-[44px] shrink-0 cursor-pointer text-sm focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0F6E6E]';
const TAB_ACTIVE = 'border-[#0F6E6E] dark:border-[#3BB5B5] text-[#0F6E6E] dark:text-[#3BB5B5] font-bold';
const TAB_IDLE = 'border-transparent text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA]';

export const AdminTabBar: React.FC<{
  activeTab: DeskTab;
  onSelectTab: (tab: DeskTab) => void;
  pendingCount: number;
  custodyCount: number;
  itemsCount: number;
  hasMoreItems?: boolean;
  isAdmin: boolean;
  canUsePersonaSimulation: boolean;
}> = ({ activeTab, onSelectTab, pendingCount, custodyCount, itemsCount, hasMoreItems = false, isAdmin, canUsePersonaSimulation }) => {
  const tabRefs = useRef<Partial<Record<DeskTab, HTMLButtonElement | null>>>({});

  const visibleTabs: DeskTab[] = [
    'claims',
    'custody',
    'all_items',
    'analytics',
    'audit_log',
    ...(isAdmin ? (['roles'] as const) : []),
    ...(canUsePersonaSimulation ? (['personas'] as const) : []),
  ];

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = visibleTabs.indexOf(activeTab);
    if (currentIndex === -1) return;

    let nextIndex = -1;
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % visibleTabs.length;
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + visibleTabs.length) % visibleTabs.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = visibleTabs.length - 1;
    else return;

    e.preventDefault();
    const nextTab = visibleTabs[nextIndex];
    onSelectTab(nextTab);
    const btn = tabRefs.current[nextTab];
    btn?.focus();
    btn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  const tabClass = (tab: DeskTab) => `${TAB_BASE} ${activeTab === tab ? TAB_ACTIVE : TAB_IDLE}`;

  const renderTabButton = (tab: DeskTab, content: React.ReactNode) => (
    <button
      key={tab}
      ref={(el) => {
        tabRefs.current[tab] = el;
      }}
      type="button"
      role="tab"
      id={`desk-tab-${tab}`}
      aria-selected={activeTab === tab}
      aria-controls={activeTab === tab ? `desk-panel-${tab}` : undefined}
      tabIndex={activeTab === tab ? 0 : -1}
      onClick={(e) => {
        onSelectTab(tab);
        e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }}
      className={tabClass(tab)}
    >
      {content}
    </button>
  );

  return (
    <div
      role="tablist"
      aria-label="Operations Desk sections"
      onKeyDown={handleKeyDown}
      className="flex border-b border-[#C4BBAF] dark:border-[#3E3931] gap-1.5 overflow-x-auto no-scrollbar -mx-3 px-3 sm:mx-0 sm:px-0"
    >
      {renderTabButton(
        'claims',
        <>
          <span>Claim Requests</span>
          <span className="bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C] text-xs px-2 py-0.5 rounded-full font-bold">{pendingCount}</span>
        </>
      )}
      {renderTabButton(
        'custody',
        <>
          <span>Custody Ledger</span>
          <span className="bg-[#FAF6EF] dark:bg-[#28241F] border border-[#C4BBAF] dark:border-[#3E3931] text-[#4A443C] dark:text-[#CEC7BB] text-xs px-2 py-0.5 rounded-full font-medium">{custodyCount}</span>
        </>
      )}
      {renderTabButton(
        'all_items',
        <span>All Items ({itemsCount}{hasMoreItems ? '+' : ''})</span>
      )}
      {renderTabButton(
        'analytics',
        <>
          <BarChart3 className={`w-4 h-4 ${ADMIN_ACCENT_TEXT}`} />
          <span>Analytics</span>
        </>
      )}
      {renderTabButton(
        'audit_log',
        <>
          <ScrollText className={`w-4 h-4 ${ADMIN_ACCENT_TEXT}`} />
          <span>Audit Log</span>
        </>
      )}
      {isAdmin &&
        renderTabButton(
          'roles',
          <>
            <UserCheck className={`w-4 h-4 ${ADMIN_ACCENT_TEXT}`} />
            <span>Staff Roles</span>
          </>
        )}
      {canUsePersonaSimulation &&
        renderTabButton(
          'personas',
          <>
            <ShieldCheck className={`w-4 h-4 ${ADMIN_ACCENT_TEXT}`} />
            <span>Test Personas</span>
          </>
        )}
    </div>
  );
};

export const AdminTabContent: React.FC<{
  activeTab: DeskTab;
  transitionClass?: string;
  handlers: AdminTabHandlers;
  currentUser: User;
  isAdmin: boolean;
  isSecurity: boolean;
  canUsePersonaSimulation: boolean;
  physicalCustodyItems: CampusItem[];
  pendingClaims: ClaimRecord[];
  allClaims: ClaimRecord[];
  desk: ReturnType<typeof useAdminPanel>;
}> = ({
  activeTab, transitionClass = 'tab-fade-in', handlers, currentUser, isAdmin, isSecurity, canUsePersonaSimulation,
  physicalCustodyItems, pendingClaims, allClaims, desk,
}) => (
  <Suspense fallback={<div className="p-6 text-sm text-[#5C554C] dark:text-[#A8A095]">Loading desk section…</div>}>
    <div
      key={activeTab}
      role="tabpanel"
      id={`desk-panel-${activeTab}`}
      aria-labelledby={`desk-tab-${activeTab}`}
      className={transitionClass}
    >
      {activeTab === 'claims' && (
        <ClaimsTab
          pendingClaims={pendingClaims}
          allClaims={allClaims}
          items={handlers.items}
          isAdmin={isAdmin}
          isDemoMode={Boolean(handlers.isDemoMode)}
          lowDataMode={Boolean(handlers.lowDataMode)}
          claimsError={handlers.claimsError ?? null}
          onRetryClaims={handlers.onRetryClaims}
          hasMoreClaims={Boolean(handlers.hasMoreClaims)}
          isLoadingMoreClaims={Boolean(handlers.isLoadingMoreClaims)}
          onLoadMoreClaims={handlers.onLoadMoreClaims}
          onFetchClaimPrivateDetails={handlers.onFetchClaimPrivateDetails}
          onCompareClaim={desk.compareClaim}
          onApproveClaim={handlers.onApproveClaim}
          onRejectClaim={handlers.onRejectClaim}
          onOpenClaimChat={handlers.onOpenClaimChat}
          onPrintPickupSlip={
            handlers.onPrintSlip
              ? (item, claim) => handlers.onPrintSlip!(item, null, 'claim_ticket', claim)
              : undefined
          }
          unreadChatClaimIds={handlers.unreadChatClaimIds}
          onSuccessNotice={desk.showNotification}
          onErrorNotice={desk.showError}
          onRefreshAudit={desk.refreshAuditCounts}
        />
      )}
      {activeTab === 'custody' && (
        <CustodyTab
          physicalCustodyItems={physicalCustodyItems}
          lowDataMode={Boolean(handlers.lowDataMode)}
          isDemoMode={Boolean(handlers.isDemoMode)}
          isLoadingCustody={desk.isLoadingCustody}
          onRefreshCustody={desk.refreshActiveCustodyItems}
          onSelectItem={desk.setSelectedItem}
          onOpenHandover={handlers.onOpenHandover}
          onPrintTag={
            handlers.onPrintSlip
              ? (item, intake) => handlers.onPrintSlip!(item, intake ?? null, 'intake_tag')
              : undefined
          }
          onUpdateItemStatus={handlers.onUpdateItemStatus}
          onConfirmCustody={handlers.onConfirmCustody}
          onOpenAddFoundItem={handlers.onOpenAddFoundItem}
          onOpenAddLostReport={handlers.onOpenAddLostReport}
          onSuccessNotice={desk.showNotification}
          onErrorNotice={desk.showError}
          onRefreshAudit={() => {
            desk.refreshAuditCounts();
            void desk.refreshActiveCustodyItems();
          }}
        />
      )}
      {activeTab === 'all_items' && (
        <AllItemsTab
          items={handlers.items}
          claims={allClaims}
          isAdmin={isAdmin}
          canInspect={isAdmin || isSecurity}
          hasMoreItems={Boolean(handlers.hasMoreItems)}
          isLoadingMoreItems={Boolean(handlers.isLoadingMoreItems)}
          initialStatusFilter={handlers.inventoryStatusPreset}
          onStatusFilterApplied={handlers.onInventoryStatusPresetApplied}
          onLoadMoreItems={handlers.onLoadMoreItems}
          onLoadAllItems={handlers.onLoadAllItems}
          onSelectItem={desk.setSelectedItem}
          onRequestDelete={desk.setPendingDelete}
          onPrintTag={
            handlers.onPrintSlip
              ? (item) => handlers.onPrintSlip!(item, null, 'intake_tag')
              : undefined
          }
          onUpdateItemStatus={handlers.onUpdateItemStatus}
          onDeleteItem={handlers.onDeleteItem}
          onSuccessNotice={desk.showNotification}
          onErrorNotice={desk.showError}
          onRefreshAudit={() => {
            desk.refreshAuditCounts();
            void desk.refreshActiveCustodyItems();
          }}
        />
      )}
      {activeTab === 'analytics' && (
        <AnalyticsTab
          items={handlers.items}
          claims={allClaims}
          serverCounts={desk.serverCounts}
          hasMoreItems={Boolean(handlers.hasMoreItems)}
          shiftHandoverSummary={desk.shiftHandoverSummary}
          onSuccessNotice={desk.showNotification}
        />
      )}
      {activeTab === 'audit_log' && (
        <AuditLogTab
          isDemoMode={Boolean(handlers.isDemoMode)}
          isAdmin={isAdmin}
          isSecurity={isSecurity}
        />
      )}
      {activeTab === 'roles' && isAdmin && (
        <RolesTab
          currentUserId={currentUser.id}
          currentUserEmail={currentUser.email}
          isAdmin={isAdmin}
          isMasterOwner={desk.isMasterOwner}
          isDemoMode={Boolean(handlers.isDemoMode)}
          onSuccessNotice={desk.showNotification}
          onErrorNotice={desk.showError}
        />
      )}
      {activeTab === 'personas' && canUsePersonaSimulation && (
        <PersonasTab
          devPersonas={handlers.devPersonas ?? []}
          onSwitchPersona={handlers.onSwitchPersona}
          onSuccessNotice={desk.showNotification}
        />
      )}
    </div>
  </Suspense>
);
