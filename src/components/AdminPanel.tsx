/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NileFound Operations & Custody Desk
 * Backwards-compatible with existing AppRoutes.tsx props while unlocking Officer Rapid Intake Desk
 * (Found & Lost), Direct Desk Handover, Printable Offline QR Slips, Analytics, and confirmed batch expiry.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  Download,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import {
  CampusItem,
  ClaimRecord,
  DemoPersonaOption,
  ItemIntakeRecord,
  ItemStatus,
  ItemType,
  User,
} from '../types/index.ts';
import { ITEM_EXPIRY_DAYS } from '../config/catalog.ts';
import { useAppContext } from '../providers/AppContext.tsx';
import { useAdminPanel } from '../hooks/useAdminPanel.ts';
import { getDeskTabTransitionClass } from '../utils/chat.ts';
import { isActiveCustodyItem } from '../utils/admin.ts';
import {
  ADMIN_ACCENT_TEXT,
  ADMIN_BTN_AMBER,
  ADMIN_BTN_PRIMARY,
  ADMIN_BTN_SECONDARY,
  ADMIN_CARD,
  isPointerOutsideDialog,
} from './admin/adminStyles.ts';
import { DeleteConfirmModal } from './admin/DeleteConfirmModal.tsx';
import { ItemDetailModal } from './admin/ItemDetailModal.tsx';
import { OfficerIntakeModal } from './admin/OfficerIntakeModal.tsx';
import { PrintableSlipModal, type PrintableSlipMode } from './admin/PrintableSlipModal.tsx';
import { DirectHandoverModal } from './admin/DirectHandoverModal.tsx';
import {
  DeskTab,
  buildDeskKpis,
  RestrictedStaffView,
  AdminTabBar,
  AdminTabContent,
} from './admin/AdminSections.tsx';

interface AdminPanelProps {
  currentUser: User | null;
  items: CampusItem[];
  claims: ClaimRecord[];
  isDemoMode?: boolean;
  lowDataMode?: boolean;
  hasMoreItems?: boolean;
  claimsError?: string | null;
  onRetryClaims?: () => void;
  hasMoreClaims?: boolean;
  isLoadingMoreClaims?: boolean;
  onLoadMoreClaims?: () => Promise<void> | void;
  onFetchClaimPrivateDetails?: (itemId: string, claimId: string) => Promise<void>;
  onFetchFullPhoto?: (itemId: string) => Promise<string | null>;
  onFetchFullPhotos?: (itemId: string) => Promise<string[]>;
  onLoadAll?: () => Promise<CampusItem[] | null | void>;
  onUpdateItemStatus: (itemId: string, status: CampusItem['status']) => Promise<boolean> | void;
  onConfirmCustody?: (itemId: string) => Promise<boolean> | void;
  onDeleteItem: (itemId: string) => Promise<boolean> | void;
  onApproveClaim: (claimId: string, itemId: string) => Promise<boolean> | void;
  onRejectClaim: (claimId: string) => Promise<boolean> | void;
  onExpireOldItems: () => Promise<boolean> | void;
  onOpenClaimChat?: (claim: ClaimRecord, item?: CampusItem) => void;
  onOpenAddFoundItem?: () => void;
  onOpenOfficerIntake?: (initialType: 'found' | 'lost') => void;
  unreadChatClaimIds?: Set<string>;
  onNavigateToLogin: () => void;
  onSwitchPersona?: (user: User) => void;
  devPersonas?: DemoPersonaOption[];
}

export const AdminPanel: React.FC<AdminPanelProps> = (props) => {
  const {
    currentUser,
    items,
    claims,
    onUpdateItemStatus,
    onDeleteItem,
    onApproveClaim,
    onRejectClaim,
    onNavigateToLogin,
  } = props;

  const { itemsFeed } = useAppContext();

  const [activeTab, setActiveTab] = useState<DeskTab>('claims');
  const [prevTab, setPrevTab] = useState<DeskTab>('claims');
  const [inventoryStatusPreset, setInventoryStatusPreset] = useState<'all' | ItemStatus | undefined>(undefined);

  // New M4 modals state
  const [intakeModalType, setIntakeModalType] = useState<ItemType | null>(null);
  const [handoverTarget, setHandoverTarget] = useState<{ item: CampusItem; intake?: ItemIntakeRecord | null } | null>(null);
  const [slipTarget, setSlipTarget] = useState<{
    mode: PrintableSlipMode;
    item: CampusItem;
    intake?: ItemIntakeRecord | null;
    claim?: ClaimRecord | null;
  } | null>(null);

  // Auto-expire confirmation modal state
  const [expireConfirmCount, setExpireConfirmCount] = useState<number | null>(null);
  const [isExpiring, setIsExpiring] = useState(false);
  const expireDialogRef = useRef<HTMLDialogElement>(null);
  const expireCancelBtnRef = useRef<HTMLButtonElement>(null);
  const expirePointerOutsideRef = useRef(false);

  const handleSelectDeskTab = (next: DeskTab) => {
    setPrevTab(activeTab);
    setActiveTab(next);
  };

  const isAdmin = currentUser?.role === 'admin' || Boolean(currentUser?.isAdmin);
  const isSecurity = currentUser?.role === 'security';
  const canUsePersonaSimulation = Boolean(
    import.meta.env.DEV && props.onSwitchPersona && (props.devPersonas?.length ?? 0) > 0
  );

  const desk = useAdminPanel({
    currentUser,
    items,
    claims,
    isAdmin,
    isSecurity,
    isDemoMode: Boolean(props.isDemoMode),
    lowDataMode: Boolean(props.lowDataMode),
    hasMoreItems: Boolean(props.hasMoreItems ?? itemsFeed.hasMoreItems),
    onFetchFullPhoto: props.onFetchFullPhoto,
    onFetchFullPhotos: props.onFetchFullPhotos,
    onLoadAll: props.onLoadAll ?? itemsFeed.handleLoadAllItems,
  });

  // Load ALL active desk-custody items on mount so Security/Admin officers bypass the 25-item blind spot
  useEffect(() => {
    if (isAdmin || isSecurity) {
      void desk.refreshActiveCustodyItems();
    }
    // Intentionally triggered when staff role/demo mode changes; refreshActiveCustodyItems is memoized
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, isSecurity, props.isDemoMode]);

  // Open/close auto-expire confirmation alertdialog
  useEffect(() => {
    const dialog = expireDialogRef.current;
    if (!dialog) return;
    if (expireConfirmCount !== null) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          // Strict dev double mount guard
        }
      }
      const timer = window.setTimeout(() => expireCancelBtnRef.current?.focus(), 10);
      return () => window.clearTimeout(timer);
    }
    if (dialog.open) dialog.close();
    return undefined;
  }, [expireConfirmCount]);

  // Merge activeCustodyItems (up to 50 desk items from Firestore) with loaded items, deduped by id.
  // Exclude anything whose latest local state is returned or expired.
  const physicalCustodyItems = useMemo(() => {
    const latestById = new Map<string, CampusItem>();
    for (const item of items) latestById.set(item.id, item);

    const merged = new Map<string, CampusItem>();
    for (const item of desk.activeCustodyItems) {
      const latest = latestById.get(item.id) ?? item;
      if (isActiveCustodyItem(latest)) merged.set(latest.id, latest);
    }
    for (const item of items) {
      if (isActiveCustodyItem(item) && !merged.has(item.id)) {
        merged.set(item.id, item);
      }
    }
    return [...merged.values()].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [desk.activeCustodyItems, items]);

  if (!(isAdmin || isSecurity || canUsePersonaSimulation) || !currentUser) {
    return <RestrictedStaffView onNavigateToLogin={onNavigateToLogin} />;
  }

  const pendingClaims = claims.filter((c) => c.status === 'pending');
  const kpis = buildDeskKpis(items, claims, physicalCustodyItems.length, pendingClaims.length, desk.serverCounts);
  const roleLabel = desk.isMasterOwner ? 'Project Owner' : isAdmin ? 'Campus Administrator' : 'Security Officer';

  const openOfficerIntake = (initialType: ItemType) => {
    if (props.onOpenOfficerIntake) {
      props.onOpenOfficerIntake(initialType);
    }
    setIntakeModalType(initialType);
  };

  const handleCopyShiftHandover = async () => {
    try {
      await navigator.clipboard.writeText(desk.shiftHandoverSummary);
      desk.showNotification('Shift handover summary copied (WhatsApp-ready, zero PII).');
    } catch {
      handleSelectDeskTab('analytics');
      desk.showNotification('Opened Analytics tab. Copy the shift handover summary box.');
    }
  };

  const handleOpenExpireConfirm = () => {
    const count = itemsFeed.countExpirableItems();
    if (count === 0) {
      desk.showNotification(`No loaded open notices are older than ${ITEM_EXPIRY_DAYS} days.`);
      return;
    }
    setExpireConfirmCount(count);
  };

  const handleConfirmExpireBatch = async () => {
    setIsExpiring(true);
    try {
      const result = await itemsFeed.handleExpireOldItemsWithCount();
      setExpireConfirmCount(null);
      if (!result.ok) {
        desk.showError('Could not expire old items. Check your permissions and connection.');
        return;
      }
      desk.showNotification(
        `Expired ${result.expiredCount} open ${result.expiredCount === 1 ? 'notice' : 'notices'} older than ${ITEM_EXPIRY_DAYS} days (logged to Audit Log).`
      );
      desk.refreshAuditCounts();
      void desk.refreshActiveCustodyItems();
    } finally {
      setIsExpiring(false);
    }
  };

  const combinedHandlers = {
    ...props,
    claims,
    hasMoreItems: Boolean(props.hasMoreItems ?? itemsFeed.hasMoreItems),
    isLoadingMoreItems: itemsFeed.isLoadingMoreItems,
    onLoadMoreItems: itemsFeed.handleLoadMoreItems,
    onLoadAllItems: props.onLoadAll ?? itemsFeed.handleLoadAllItems,
    onOpenAddFoundItem: () => openOfficerIntake('found'),
    onOpenAddLostReport: () => openOfficerIntake('lost'),
    onOpenHandover: (item: CampusItem, intake?: ItemIntakeRecord | null) => {
      setHandoverTarget({ item, intake: intake ?? null });
    },
    onPrintSlip: (
      item: CampusItem,
      intake: ItemIntakeRecord | null,
      mode: PrintableSlipMode,
      claim?: ClaimRecord | null
    ) => {
      setSlipTarget({ item, intake, mode, claim: claim ?? null });
    },
    inventoryStatusPreset,
    onInventoryStatusPresetApplied: () => setInventoryStatusPreset(undefined),
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className={`${ADMIN_CARD} p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5`}>
        <div className="space-y-1.5">
          <span className={`inline-flex items-center gap-1 bg-[#E7F3F3] dark:bg-[#0D2D2D] ${ADMIN_ACCENT_TEXT} font-semibold text-xs px-2.5 py-0.5 rounded-[8px] border border-[#0F6E6E]/25`}>
            <ShieldCheck className="w-3.5 h-3.5" />
            {roleLabel}
          </span>
          <h1 className="font-serif text-lg sm:text-2xl font-bold tracking-tight">
            NileFound Operations &amp; Custody Desk
          </h1>
          <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] max-w-xl leading-relaxed">
            Log walk-in found or lost reports with printable QR tags, review claims side-by-side, record direct desk handovers, and track custody across campus.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto shrink-0">
          <button
            type="button"
            onClick={() => openOfficerIntake('found')}
            className={`${ADMIN_BTN_PRIMARY} !px-2.5 sm:!px-4 !text-xs sm:!text-sm`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Log Found Item</span>
          </button>

          <button
            type="button"
            onClick={() => openOfficerIntake('lost')}
            className={`${ADMIN_BTN_AMBER} !px-2.5 sm:!px-4 !text-xs sm:!text-sm`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Log Lost Report</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyShiftHandover()}
            className={`${ADMIN_BTN_SECONDARY} !px-2.5 sm:!px-3.5 !text-xs sm:!text-sm`}
          >
            <Copy className={`w-4 h-4 shrink-0 ${ADMIN_ACCENT_TEXT}`} />
            <span>Shift Handover</span>
          </button>

          <button
            type="button"
            disabled={desk.isExportingCsv}
            onClick={() => void desk.exportAuditLogCsv()}
            className={`${ADMIN_BTN_SECONDARY} !px-2.5 sm:!px-3.5 !text-xs sm:!text-sm`}
          >
            <Download className={`w-4 h-4 shrink-0 ${ADMIN_ACCENT_TEXT}`} />
            <span>{desk.isExportingCsv ? 'Exporting…' : 'Export CSV'}</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={handleOpenExpireConfirm}
              className={`${ADMIN_BTN_SECONDARY} col-span-2 sm:col-span-1 !px-3 sm:!px-3.5 !text-xs sm:!text-sm`}
            >
              <Archive className="w-4 h-4 shrink-0 text-[#5C554C] dark:text-[#A8A095]" />
              <span>Auto-Expire (&gt;{ITEM_EXPIRY_DAYS}d)</span>
            </button>
          )}
        </div>
      </div>

      {desk.actionNotice && (
        <div role="status" className="bg-[#EDF7F1] dark:bg-[#0E2417] border border-[#2F7D4F]/35 text-[#1B5633] dark:text-[#75CE9A] text-sm p-3.5 rounded-[10px] flex items-center gap-2.5 shadow-xs">
          <Check className="w-4 h-4 text-[#2F7D4F] shrink-0" />
          <span>{desk.actionNotice}</span>
        </div>
      )}

      {desk.actionError && (
        <div role="alert" className="bg-[#FDF2F2] dark:bg-[#2B0E0E] border border-[#F87171]/50 text-[#9B1C1C] dark:text-[#F87171] text-sm p-3.5 rounded-[10px] flex items-center gap-2.5 shadow-xs">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{desk.actionError}</span>
        </div>
      )}

      {/* Clickable KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => {
              if (kpi.statusPreset) setInventoryStatusPreset(kpi.statusPreset);
              handleSelectDeskTab(kpi.targetTab);
            }}
            className={`${ADMIN_CARD} p-3.5 sm:p-5 text-left hover:border-[#0F6E6E]/60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6E6E]`}
          >
            <span className="text-xs sm:text-sm font-medium text-[#5C554C] dark:text-[#A8A095] block">{kpi.label}</span>
            <div className={`text-2xl sm:text-3xl font-serif font-bold tabular-nums mt-1 ${kpi.color}`}>{kpi.value}</div>
            <span className="text-xs text-[#5C554C] dark:text-[#A8A095] mt-0.5 block leading-snug">{kpi.sub}</span>
          </button>
        ))}
      </div>

      <AdminTabBar
        activeTab={activeTab}
        onSelectTab={handleSelectDeskTab}
        pendingCount={pendingClaims.length}
        custodyCount={physicalCustodyItems.length}
        itemsCount={items.length}
        hasMoreItems={Boolean(props.hasMoreItems ?? itemsFeed.hasMoreItems)}
        isAdmin={isAdmin}
        canUsePersonaSimulation={canUsePersonaSimulation}
      />

      <DeleteConfirmModal
        pendingDelete={desk.pendingDelete}
        dialogRef={desk.deleteDialogRef}
        onCancel={() => desk.setPendingDelete(null)}
        onConfirmDelete={async (target) => {
          desk.setPendingDelete(null);
          const ok = await onDeleteItem(target.id);
          if (ok === false) return desk.showError(`Could not remove "${target.title}". Check permissions and connection.`);
          desk.setSelectedItem(null);
          desk.showNotification(`Removed item "${target.title}".`);
          desk.refreshAuditCounts();
          void desk.refreshActiveCustodyItems();
        }}
      />

      <AdminTabContent
        activeTab={activeTab}
        transitionClass={getDeskTabTransitionClass(prevTab, activeTab)}
        handlers={combinedHandlers}
        currentUser={currentUser}
        isAdmin={isAdmin}
        isSecurity={isSecurity}
        canUsePersonaSimulation={canUsePersonaSimulation}
        physicalCustodyItems={physicalCustodyItems}
        pendingClaims={pendingClaims}
        allClaims={claims}
        desk={desk}
      />

      {/* Item Detail Modal */}
      {desk.selectedItem && (isAdmin || isSecurity) && (
        <ItemDetailModal
          selectedItem={desk.selectedItem}
          claims={claims}
          isAdmin={isAdmin}
          isDemoMode={Boolean(props.isDemoMode)}
          lowDataMode={Boolean(props.lowDataMode)}
          selectedItemPhoto={desk.selectedItemPhoto}
          selectedItemPhotos={desk.selectedItemPhotos}
          isLoadingItemPhoto={desk.isLoadingItemPhoto}
          privateDetails={desk.privateDetails}
          isLoadingPrivate={desk.isLoadingPrivate}
          dialogRef={desk.detailDialogRef}
          onClose={() => desk.setSelectedItem(null)}
          onUpdateSelectedItem={desk.setSelectedItem}
          onRequestDelete={desk.setPendingDelete}
          onFetchClaimPrivateDetails={props.onFetchClaimPrivateDetails}
          onEditDeskItem={itemsFeed.handleEditDeskItem}
          onOpenHandover={(item, intake) => {
            desk.setSelectedItem(null);
            setHandoverTarget({ item, intake: intake ?? null });
          }}
          onPrintSlip={(item, intake, mode) => {
            setSlipTarget({ item, intake, mode });
          }}
          onApproveClaim={onApproveClaim}
          onRejectClaim={onRejectClaim}
          onUpdateItemStatus={onUpdateItemStatus}
          onOpenClaimChat={props.onOpenClaimChat}
          unreadChatClaimIds={props.unreadChatClaimIds}
          onSuccessNotice={desk.showNotification}
          onErrorNotice={desk.showError}
          onRefreshAudit={() => {
            desk.refreshAuditCounts();
            void desk.refreshActiveCustodyItems();
          }}
        />
      )}

      {/* Officer Rapid Intake Desk Modal */}
      {intakeModalType !== null && (isAdmin || isSecurity) && (
        <OfficerIntakeModal
          initialType={intakeModalType}
          items={items}
          isDemoMode={Boolean(props.isDemoMode)}
          onCreateOfficerItem={itemsFeed.handleOfficerCreateItem}
          onInspectMatch={(matchedItem) => {
            setIntakeModalType(null);
            desk.setSelectedItem(matchedItem);
          }}
          onSavedAndPrint={(savedItem, intakeRecord) => {
            setIntakeModalType(null);
            desk.refreshAuditCounts();
            void desk.refreshActiveCustodyItems();
            setSlipTarget({ mode: 'intake_tag', item: savedItem, intake: intakeRecord });
          }}
          onSavedKeepOpen={() => {
            desk.refreshAuditCounts();
            void desk.refreshActiveCustodyItems();
          }}
          onClose={() => setIntakeModalType(null)}
          onSuccessNotice={desk.showNotification}
          onErrorNotice={desk.showError}
        />
      )}

      {/* Direct Desk Handover Modal */}
      {handoverTarget && (isAdmin || isSecurity) && (
        <DirectHandoverModal
          item={handoverTarget.item}
          existingIntake={handoverTarget.intake}
          isAdmin={isAdmin}
          isDemoMode={Boolean(props.isDemoMode)}
          onDirectHandover={itemsFeed.handleDirectHandover}
          onUpdateItemStatus={onUpdateItemStatus}
          onClose={() => setHandoverTarget(null)}
          onCompleted={(updatedItem, receiptIntake, openReceipt) => {
            setHandoverTarget(null);
            desk.refreshAuditCounts();
            void desk.refreshActiveCustodyItems();
            if (openReceipt) {
              setSlipTarget({ mode: 'handover_receipt', item: updatedItem, intake: receiptIntake });
            }
          }}
          onSuccessNotice={desk.showNotification}
          onErrorNotice={desk.showError}
        />
      )}

      {/* Printable Bag Tag / Handover Receipt / Pickup Ticket Modal */}
      {slipTarget && (
        <PrintableSlipModal
          mode={slipTarget.mode}
          item={slipTarget.item}
          intake={slipTarget.intake}
          claim={slipTarget.claim}
          onClose={() => setSlipTarget(null)}
        />
      )}

      {/* Auto-Expire Batch Confirmation Dialog */}
      <dialog
        ref={expireDialogRef}
        role="alertdialog"
        {...({ closedby: 'any' } as Record<string, string>)}
        aria-labelledby="expire-confirm-title"
        aria-describedby="expire-confirm-desc"
        onCancel={(e) => {
          e.preventDefault();
          if (!isExpiring) setExpireConfirmCount(null);
        }}
        onPointerDown={(e) => {
          const dialog = expireDialogRef.current;
          expirePointerOutsideRef.current = dialog ? isPointerOutsideDialog(e, dialog) : false;
        }}
        onPointerUp={(e) => {
          const dialog = expireDialogRef.current;
          if (!isExpiring && dialog && expirePointerOutsideRef.current && isPointerOutsideDialog(e, dialog)) {
            setExpireConfirmCount(null);
          }
          expirePointerOutsideRef.current = false;
        }}
        className="m-auto w-[calc(100%-1.5rem)] max-w-[460px] bg-transparent p-0 backdrop:bg-black/55"
      >
        {expireConfirmCount !== null && (
          <div className={`p-5 sm:p-6 shadow-xl ${ADMIN_CARD}`}>
            <h2 id="expire-confirm-title" className="font-serif text-base font-bold">
              Expire {expireConfirmCount} old {expireConfirmCount === 1 ? 'notice' : 'notices'}?
            </h2>
            <p id="expire-confirm-desc" className="mt-2 text-sm text-[#4A443C] dark:text-[#CEC7BB] leading-relaxed">
              This will mark <strong>{expireConfirmCount}</strong> open {expireConfirmCount === 1 ? 'notice' : 'notices'} older than {ITEM_EXPIRY_DAYS} days as Expired and record an immutable <code className="font-mono text-xs">items_expired</code> entry in the Audit Log.
              {itemsFeed.hasMoreItems && (
                <span className="block mt-2 text-xs text-[#7A5000] dark:text-[#F9CF7C]">
                  Note: Only currently loaded notices ({items.length}) were checked. Use &ldquo;Load all&rdquo; in All Items first if you want to check older server pages.
                </span>
              )}
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                ref={expireCancelBtnRef}
                type="button"
                autoFocus
                disabled={isExpiring}
                onClick={() => setExpireConfirmCount(null)}
                className={ADMIN_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isExpiring}
                onClick={() => void handleConfirmExpireBatch()}
                className={ADMIN_BTN_PRIMARY}
              >
                <Archive className="w-4 h-4" />
                <span>{isExpiring ? 'Expiring…' : `Expire ${expireConfirmCount} Items`}</span>
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
};
