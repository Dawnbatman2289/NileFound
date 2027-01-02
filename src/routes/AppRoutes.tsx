/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Route views, status banners, dev persona bar, and lazy page rendering.
 */

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { FeedView } from '../components/FeedView.tsx';
import { getAppTabTransitionClass } from '../utils/chat.ts';
import { lazyWithRetry } from '../utils/lazyWithRetry.ts';
import { useAppContext } from '../providers/AppContext.tsx';

const AdminPanel = lazyWithRetry(() => import('../components/AdminPanel.tsx'), (m) => m.AdminPanel);
const MyActivityView = lazyWithRetry(() => import('../components/MyActivityView.tsx'), (m) => m.MyActivityView);
const PublicItemPreviewCard = lazyWithRetry(() => import('../components/PublicItemPreviewCard.tsx'), (m) => m.PublicItemPreviewCard);
const LoginPage = lazyWithRetry(() => import('../components/LoginPage.tsx'), (m) => m.LoginPage);

const FeedLoadingSkeleton: React.FC = () => (
  <div role="status" aria-live="polite" className="space-y-5">
    <span className="sr-only">Loading Nile University campus notice board…</span>
    <div className="rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] p-4 sm:p-5 skeleton-warm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-2 flex-1">
        <div className="h-5 w-48 rounded bg-[#EAE3D7] dark:bg-[#28241F]" />
        <div className="h-4 w-72 max-w-full rounded bg-[#F0EAE0] dark:bg-[#24211D]" />
      </div>
      <div className="h-11 w-32 rounded-[10px] bg-[#EAE3D7] dark:bg-[#28241F] shrink-0" />
    </div>
    <div className="rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] p-3.5 skeleton-warm flex gap-2">
      <div className="h-11 flex-1 rounded-[10px] bg-[#F0EAE0] dark:bg-[#24211D]" />
      <div className="h-11 w-28 sm:w-44 rounded-[10px] bg-[#EAE3D7] dark:bg-[#28241F] shrink-0" />
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      {[0, 1, 2].map((idx) => (
        <div
          key={idx}
          className="rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] overflow-hidden skeleton-warm"
        >
          <div className="h-40 bg-[#EAE3D7] dark:bg-[#28241F]" />
          <div className="p-4 space-y-3">
            <div className="h-4 w-24 rounded-full bg-[#F0EAE0] dark:bg-[#24211D]" />
            <div className="h-5 w-3/4 rounded bg-[#EAE3D7] dark:bg-[#28241F]" />
            <div className="h-4 w-full rounded bg-[#F0EAE0] dark:bg-[#24211D]" />
            <div className="h-11 w-full rounded-[10px] bg-[#EAE3D7] dark:bg-[#28241F]" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(target.isContentEditable || target.closest('[contenteditable="true"]'));
}

export const AppStatusBanners: React.FC = () => {
  const { authSession, handleResetAllDemoData } = useAppContext();

  return (
    <>
      {authSession.roleError && (
        <div
          role="alert"
          className="no-print bg-[#FDF2F2] dark:bg-[#2B0E0E] border-b border-[#F87171]/50 text-[#9B1C1C] dark:text-[#F87171] px-4 py-2.5 text-sm flex flex-wrap items-center justify-between gap-3"
        >
          <span>{authSession.roleError}</span>
          <button
            type="button"
            onClick={authSession.retryRoleCheck}
            className="min-h-[44px] px-3 rounded-[8px] border border-[#F87171]/50 bg-white dark:bg-[#1E1C18] text-xs font-semibold cursor-pointer"
          >
            Retry role check
          </button>
        </div>
      )}

      {authSession.logoutNotice && (
        <div
          role="status"
          className="no-print bg-[#FEF7E9] dark:bg-[#2B210A] border-b border-[#E8A317]/40 text-[#7A5000] dark:text-[#F9CF7C] px-4 py-2.5 text-sm"
        >
          {authSession.logoutNotice}
        </div>
      )}

      {import.meta.env.DEV && authSession.canUsePersonaSimulation && authSession.isSimulating && (
        <div className="no-print bg-[#FAF6EF] dark:bg-[#1E1C18] border-b border-[#C4BBAF] dark:border-[#3E3931] px-3 sm:px-4 py-2 text-sm shadow-xs">
          {/* Compact single-row persona bar on mobile (<sm) so feed items stay visible above the fold */}
          <div className="flex sm:hidden items-center gap-1.5">
            <label htmlFor="mobile-test-persona" className="sr-only">Switch test mode persona</label>
            <span className="w-2 h-2 rounded-full bg-[#E8A317] shrink-0" aria-hidden="true" />
            <select
              id="mobile-test-persona"
              value={authSession.currentUser?.id ?? ''}
              onChange={(e) => {
                const picked = authSession.devPersonas.find((p) => p.user.id === e.target.value);
                if (picked) authSession.handleSwitchPersona(picked.user);
              }}
              className="flex-1 min-w-0 min-h-[44px] px-2.5 py-1.5 rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#28241F] text-xs font-semibold text-[#1F1B16] dark:text-[#F5F1EA]"
            >
              {authSession.devPersonas.map((persona) => (
                <option key={persona.user.id} value={persona.user.id}>
                  Test: {persona.user.name.replace(/^Dr\.\s+/i, '').split(' ')[0]} · {persona.badge}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleResetAllDemoData}
              className="shrink-0 bg-white dark:bg-[#28241F] text-[#1F1B16] dark:text-[#F5F1EA] px-2.5 min-h-[44px] rounded-[10px] text-xs font-medium border border-[#857C70] dark:border-[#787065] cursor-pointer"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={authSession.handleExitSimulation}
              className="shrink-0 bg-[#0F6E6E] hover:bg-[#0C5656] text-white px-2.5 min-h-[44px] min-w-[44px] rounded-[10px] text-xs font-semibold cursor-pointer"
            >
              Exit
            </button>
          </div>

          {/* Full quick-switch buttons on tablet/desktop (sm+) */}
          <div className="hidden sm:flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#1F1B16] dark:text-[#F5F1EA]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#E8A317]" />
                Test Mode:
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {authSession.devPersonas.map((persona) => {
                  const isCurrent = authSession.currentUser?.id === persona.user.id;
                  return (
                    <button
                      key={persona.user.id}
                      type="button"
                      onClick={() => authSession.handleSwitchPersona(persona.user)}
                      aria-pressed={isCurrent}
                      className={`min-h-[44px] px-3 py-1.5 rounded-[10px] text-xs font-semibold border transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-[#0F6E6E] text-white border-[#0F6E6E]'
                          : 'bg-white dark:bg-[#28241F] text-[#1F1B16] dark:text-[#F5F1EA] border-[#C4BBAF] dark:border-[#3E3931] hover:border-[#0F6E6E]'
                      }`}
                    >
                      {persona.user.name.replace(/^Dr\.\s+/i, '').split(' ')[0]} · {persona.badge}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetAllDemoData}
                className="bg-white dark:bg-[#28241F] hover:bg-[#F5EFE4] dark:hover:bg-[#332E27] text-[#1F1B16] dark:text-[#F5F1EA] px-3 py-1.5 min-h-[44px] rounded-[10px] text-xs font-medium border border-[#857C70] dark:border-[#787065] transition-colors cursor-pointer btn-campus"
              >
                Reset Demo
              </button>
              <button
                type="button"
                onClick={authSession.handleExitSimulation}
                className="bg-[#0F6E6E] hover:bg-[#0C5656] text-white px-3.5 py-1.5 min-h-[44px] rounded-[10px] text-xs font-semibold transition-all cursor-pointer shadow-xs btn-campus"
              >
                Exit Test Mode
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const AppRoutes: React.FC = () => {
  const {
    activeTab,
    prevTab,
    setActiveTab,
    sharedItemId,
    showLoginForSharedItem,
    clearSharedItemId,
    lowDataMode,
    setLowDataMode,
    unreadChatClaimIds,
    authSession,
    notifState,
    itemsFeed,
    claimsState,
    openReportModal,
    isReportModalOpen,
    selectedItemForClaim,
    editingItem,
    setEditingItem,
    activeChatTarget,
    isPrivacyModalOpen,
    isCampusInfoOpen,
    setIsCampusInfoOpen,
    isCommandPaletteOpen,
    setIsCommandPaletteOpen,
    guideModalTab,
    showToast,
    handleClaimItem,
    handleFoundMatch,
    handleFetchHandoverContact,
    openClaimChat,
    navigateToLogin,
    handleAppLogout,
  } = useAppContext();

  const [isFeedDetailOpen, setIsFeedDetailOpen] = useState(false);

  const hasOpenModal = Boolean(
    isReportModalOpen ||
      selectedItemForClaim ||
      editingItem ||
      activeChatTarget ||
      isPrivacyModalOpen ||
      isCampusInfoOpen ||
      isCommandPaletteOpen ||
      guideModalTab ||
      isFeedDetailOpen
  );

  // Global keyboard shortcuts: Cmd/Ctrl+K (palette), / (focus search), N (report item).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
        return;
      }
      if (hasOpenModal || isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (e.key === '/') {
        if (activeTab !== 'feed') {
          setActiveTab('feed');
        }
        e.preventDefault();
        window.setTimeout(() => {
          const searchEl = document.getElementById('feed-search-input');
          searchEl?.focus();
        }, 20);
        return;
      }
      if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openReportModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, hasOpenModal, openReportModal, setActiveTab, setIsCommandPaletteOpen]);

  const handleOpenDefaultReport = useCallback(() => openReportModal(null), [openReportModal]);
  const handleToggleLowDataMode = useCallback(() => setLowDataMode((prev) => !prev), [setLowDataMode]);
  const handleOpenCampusInfo = useCallback(() => setIsCampusInfoOpen(true), [setIsCampusInfoOpen]);
  const handleOpenDeskReport = useCallback(
    () => openReportModal({ type: 'found', holdingLocation: 'security_main_gate', location: 'Main Campus Gate' }),
    [openReportModal]
  );
  const handleNavigateToFeed = useCallback(() => setActiveTab('feed'), [setActiveTab]);
  const { isSimulating, handleSwitchPersona, completeVerifiedSignIn } = authSession;
  const handleLogin = useCallback(
    (user: Parameters<typeof completeVerifiedSignIn>[0]) => {
      if (import.meta.env.DEV && user.id.startsWith('demo-') && isSimulating) {
        return handleSwitchPersona(user);
      }
      completeVerifiedSignIn(user);
      setActiveTab(user.role === 'admin' || user.role === 'security' ? 'admin' : 'feed');
    },
    [isSimulating, handleSwitchPersona, completeVerifiedSignIn, setActiveTab]
  );

  return (
    <>
      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 max-w-7xl w-full min-w-0 mx-auto px-3 py-3 sm:p-6 lg:p-8 pb-24 sm:pb-6 overflow-x-clip focus:outline-none"
      >
        {authSession.initializing ? (
          <FeedLoadingSkeleton />
        ) : sharedItemId && !authSession.currentUser && !showLoginForSharedItem ? (
          <Suspense fallback={<FeedLoadingSkeleton />}>
            <PublicItemPreviewCard
              itemId={sharedItemId}
              onSignInToView={navigateToLogin}
              onDismiss={clearSharedItemId}
            />
          </Suspense>
        ) : (
          <div key={activeTab} className={getAppTabTransitionClass(prevTab, activeTab)}>
            {activeTab === 'feed' && (
              <FeedView
                items={itemsFeed.mergedItems}
                claims={claimsState.claims}
                lowDataMode={lowDataMode}
                onToggleLowDataMode={handleToggleLowDataMode}
                onOpenCampusInfo={handleOpenCampusInfo}
                onShowToast={showToast}
                itemsError={itemsFeed.itemsError}
                onRetryLoadItems={itemsFeed.retryLoadItems}
                onClaimItem={handleClaimItem}
                onOpenReportModal={handleOpenDefaultReport}
                onFoundMatch={handleFoundMatch}
                onFetchHandoverContact={handleFetchHandoverContact}
                onFetchFullPhoto={itemsFeed.handleFetchFullPhoto}
                onFetchFullPhotos={itemsFeed.handleFetchFullPhotos}
                onFetchClaimPrivateDetails={claimsState.handleFetchClaimPrivateDetails}
                onApproveClaim={claimsState.handleApproveClaim}
                onRejectClaim={claimsState.handleRejectClaim}
                onUpdateItemStatus={itemsFeed.handleUpdateItemStatus}
                onOpenClaimChat={openClaimChat}
                unreadChatClaimIds={unreadChatClaimIds}
                currentUser={authSession.currentUser}
                isDemoMode={authSession.isDemoMode}
                onNavigateToLogin={navigateToLogin}
                onLoadMore={itemsFeed.handleLoadMoreItems}
                onLoadAll={itemsFeed.handleLoadAllItems}
                hasMoreItems={itemsFeed.hasMoreItems}
                isLoadingMoreItems={itemsFeed.isLoadingMoreItems}
                onDetailOpenChange={setIsFeedDetailOpen}
              />
            )}

            {activeTab === 'activity' && (
              <Suspense fallback={<div className="p-6 text-sm text-[#4A443C] dark:text-[#CEC7BB]">Loading your activity…</div>}>
                <MyActivityView
                  currentUser={authSession.currentUser}
                  isDemoMode={authSession.isDemoMode}
                  items={itemsFeed.mergedItems}
                  claims={claimsState.claims}
                  notifications={notifState.notifications}
                  unreadChatClaimIds={unreadChatClaimIds}
                  onNavigateToLogin={navigateToLogin}
                  onOpenReportModal={handleOpenDefaultReport}
                  onEditItem={(item) => setEditingItem(item)}
                  onUpdateItemStatus={itemsFeed.handleUpdateItemStatus}
                  onDeleteItem={itemsFeed.handleDeleteItem}
                  onWithdrawClaim={claimsState.handleWithdrawClaim}
                  onClaimItem={handleClaimItem}
                  onOpenClaimChat={openClaimChat}
                />
              </Suspense>
            )}

            {activeTab === 'admin' && (
              <Suspense fallback={<div className="p-6 text-sm text-[#4A443C] dark:text-[#CEC7BB]">Loading operations desk…</div>}>
                <AdminPanel
                  currentUser={authSession.currentUser}
                  items={itemsFeed.mergedItems}
                  claims={claimsState.claims}
                  isDemoMode={authSession.isDemoMode}
                  lowDataMode={lowDataMode}
                  hasMoreItems={itemsFeed.hasMoreItems}
                  claimsError={claimsState.claimsError}
                  onRetryClaims={claimsState.retryClaims}
                  hasMoreClaims={claimsState.hasMoreClaims}
                  isLoadingMoreClaims={claimsState.isLoadingMoreClaims}
                  onLoadMoreClaims={claimsState.handleLoadMoreClaims}
                  onFetchClaimPrivateDetails={claimsState.handleFetchClaimPrivateDetails}
                  onFetchFullPhoto={itemsFeed.handleFetchFullPhoto}
                  onFetchFullPhotos={itemsFeed.handleFetchFullPhotos}
                  onLoadAll={itemsFeed.handleLoadAllItems}
                  onUpdateItemStatus={itemsFeed.handleUpdateItemStatus}
                  onConfirmCustody={itemsFeed.handleConfirmCustody}
                  onDeleteItem={itemsFeed.handleDeleteItem}
                  onApproveClaim={claimsState.handleApproveClaim}
                  onRejectClaim={claimsState.handleRejectClaim}
                  onExpireOldItems={itemsFeed.handleExpireOldItems}
                  onOpenClaimChat={openClaimChat}
                  onOpenAddFoundItem={handleOpenDeskReport}
                  unreadChatClaimIds={unreadChatClaimIds}
                  onNavigateToLogin={navigateToLogin}
                  onSwitchPersona={authSession.canUsePersonaSimulation ? authSession.handleSwitchPersona : undefined}
                  devPersonas={authSession.devPersonas}
                />
              </Suspense>
            )}

            {activeTab === 'login' && (
              <Suspense fallback={<div className="p-6 text-sm text-[#4A443C] dark:text-[#CEC7BB]">Loading sign-in…</div>}>
                <LoginPage
                  currentUser={authSession.currentUser}
                  onLogin={handleLogin}
                  onLogout={handleAppLogout}
                  onNavigateToFeed={handleNavigateToFeed}
                  sessionAuthError={authSession.authError}
                  onClearSessionAuthError={authSession.clearAuthError}
                  devPersonas={authSession.devPersonas}
                  onSwitchDemoPersona={import.meta.env.DEV ? authSession.handleSwitchPersona : undefined}
                />
              </Suspense>
            )}
          </div>
        )}
      </main>

      {activeTab === 'feed' && !hasOpenModal && (
        <button
          type="button"
          onClick={handleOpenDefaultReport}
          className="no-print sm:hidden fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 min-h-12 px-5 bg-[#0F6E6E] hover:bg-[#0C5656] text-white rounded-[10px] shadow-lg font-semibold text-sm cursor-pointer btn-campus"
          aria-label="Report an item"
        >
          + Report
        </button>
      )}
    </>
  );
};
