/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Lazy modal portals and live notification toast rendering.
 */

import React, { Suspense } from 'react';
import { NotificationToast } from '../components/NotificationToast.tsx';
import { SectionErrorBoundary } from '../components/ErrorBoundary.tsx';
import { lazyWithRetry } from '../utils/lazyWithRetry.ts';
import { useAppContext } from '../providers/AppContext.tsx';

const PrivacyModal = lazyWithRetry(() => import('../components/PrivacyModal.tsx'), (m) => m.PrivacyModal);
const ReportModal = lazyWithRetry(() => import('../components/ReportModal.tsx'), (m) => m.ReportModal);
const ClaimModal = lazyWithRetry(() => import('../components/ClaimModal.tsx'), (m) => m.ClaimModal);
const ClaimChatModal = lazyWithRetry(() => import('../components/ClaimChatModal.tsx'), (m) => m.ClaimChatModal);

export const AppModals: React.FC = () => {
  const {
    setActiveTab,
    isReportModalOpen,
    reportPrefill,
    closeReportModal,
    markDraftSaved,
    markDraftCleared,
    isPrivacyModalOpen,
    setIsPrivacyModalOpen,
    selectedItemForClaim,
    setSelectedItemForClaim,
    activeChatTarget,
    closeChatModal,
    authSession,
    notifState,
    itemsFeed,
    claimsState,
    handleChatMessageSent,
    handleSelectNotificationItem,
  } = useAppContext();

  return (
    <>
      {isReportModalOpen && (
        <SectionErrorBoundary
          resetKey={isReportModalOpen}
          sectionLabel="the report form"
          resetLabel="Close"
          onReset={closeReportModal}
        >
          <Suspense fallback={null}>
            <ReportModal
              isOpen={isReportModalOpen}
              onClose={closeReportModal}
              onSubmitItem={itemsFeed.handleAddItem}
              onDraftSaved={markDraftSaved}
              onDraftCleared={markDraftCleared}
              currentUser={authSession.currentUser}
              initialPrefill={reportPrefill}
              onOpenLogin={() => {
                closeReportModal();
                setActiveTab('login');
              }}
            />
          </Suspense>
        </SectionErrorBoundary>
      )}

      {selectedItemForClaim && (
        <SectionErrorBoundary
          resetKey={selectedItemForClaim.id}
          sectionLabel="the claim form"
          resetLabel="Close"
          onReset={() => setSelectedItemForClaim(null)}
        >
          <Suspense fallback={null}>
            <ClaimModal
              item={selectedItemForClaim}
              currentUser={authSession.currentUser}
              existingClaim={claimsState.claims.find(
                (c) => c.itemId === selectedItemForClaim.id && c.claimantId === authSession.currentUser?.id
              )}
              onClose={() => setSelectedItemForClaim(null)}
              onSuccessClaim={claimsState.handleClaimSuccess}
              onResubmitClaim={claimsState.handleResubmitClaim}
            />
          </Suspense>
        </SectionErrorBoundary>
      )}

      {activeChatTarget && (
        <SectionErrorBoundary
          resetKey={activeChatTarget.claim.id}
          sectionLabel="handover chat"
          resetLabel="Close"
          onReset={closeChatModal}
        >
          <Suspense fallback={null}>
            <ClaimChatModal
              claim={claimsState.claims.find((c) => c.id === activeChatTarget.claim.id) || activeChatTarget.claim}
              item={itemsFeed.mergedItems.find((i) => i.id === activeChatTarget.claim.itemId) || activeChatTarget.item}
              currentUser={authSession.currentUser}
              isDemoMode={authSession.isDemoMode}
              onMessageSent={handleChatMessageSent}
              onClose={closeChatModal}
            />
          </Suspense>
        </SectionErrorBoundary>
      )}

      <NotificationToast
        notification={notifState.activeToast}
        onDismiss={notifState.dismissToast}
        onView={(notif) => {
          if (notif.type === 'chat_message' && notif.claimId) {
            handleSelectNotificationItem(notif.itemId, notif.type, notif.claimId);
            return;
          }
          if (notif.linkTab === 'admin' && authSession.isPrivileged) {
            setActiveTab('admin');
            return;
          }
          handleSelectNotificationItem(notif.itemId, notif.type, notif.claimId);
        }}
      />

      {isPrivacyModalOpen && (
        <SectionErrorBoundary
          resetKey={isPrivacyModalOpen}
          sectionLabel="privacy notice"
          resetLabel="Close"
          onReset={() => setIsPrivacyModalOpen(false)}
        >
          <Suspense fallback={null}>
            <PrivacyModal isOpen={isPrivacyModalOpen} onClose={() => setIsPrivacyModalOpen(false)} />
          </Suspense>
        </SectionErrorBoundary>
      )}
    </>
  );
};
