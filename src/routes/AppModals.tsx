/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Lazy modal portals and live notification toast rendering.
 */

import React, { lazy, Suspense, useEffect, useState } from 'react';
import { NotificationToast } from '../components/NotificationToast.tsx';
import { useAppContext } from '../providers/AppContext.tsx';
import type { CampusItem } from '../types/index.ts';

const PrivacyModal = lazy(() => import('../components/PrivacyModal.tsx').then((m) => ({ default: m.PrivacyModal })));
const ReportModal = lazy(() => import('../components/ReportModal.tsx').then((m) => ({ default: m.ReportModal })));
const EditItemModal = lazy(() => import('../components/EditItemModal.tsx').then((m) => ({ default: m.EditItemModal })));
const ClaimModal = lazy(() => import('../components/ClaimModal.tsx').then((m) => ({ default: m.ClaimModal })));
const ClaimChatModal = lazy(() => import('../components/ClaimChatModal.tsx').then((m) => ({ default: m.ClaimChatModal })));
const FeedDetailModal = lazy(() => import('../components/FeedDetailModal.tsx').then((m) => ({ default: m.FeedDetailModal })));

export const AppModals: React.FC = () => {
  const {
    setActiveTab,
    sharedItemId,
    clearSharedItemId,
    lowDataMode,
    isReportModalOpen,
    reportPrefill,
    closeReportModal,
    markDraftSaved,
    markDraftCleared,
    isPrivacyModalOpen,
    setIsPrivacyModalOpen,
    selectedItemForClaim,
    setSelectedItemForClaim,
    editingItem,
    setEditingItem,
    activeChatTarget,
    closeChatModal,
    authSession,
    notifState,
    itemsFeed,
    claimsState,
    handleChatMessageSent,
    handleSelectNotificationItem,
  } = useAppContext();

  const [fetchedSharedItem, setFetchedSharedItem] = useState<CampusItem | null>(null);
  const [sharedPhotoUrl, setSharedPhotoUrl] = useState<string | null>(null);
  const [loadingSharedPhoto, setLoadingSharedPhoto] = useState(false);
  const [sharedPhotoError, setSharedPhotoError] = useState<string | null>(null);

  const inMemorySharedItem = sharedItemId
    ? itemsFeed.mergedItems.find((it) => it.id === sharedItemId) || null
    : null;
  const resolvedSharedItem = authSession.currentUser ? inMemorySharedItem || fetchedSharedItem : null;

  useEffect(() => {
    if (!sharedItemId || !authSession.currentUser || inMemorySharedItem) {
      if (!sharedItemId) setFetchedSharedItem(null);
      return;
    }
    let active = true;
    import('../services/firestore/items.ts')
      .then(({ fetchItemById }) => fetchItemById(sharedItemId))
      .then((item) => {
        if (active) setFetchedSharedItem(item);
      })
      .catch(() => {
        if (active) setFetchedSharedItem(null);
      });
    return () => {
      active = false;
    };
  }, [sharedItemId, authSession.currentUser, inMemorySharedItem]);

  useEffect(() => {
    if (!resolvedSharedItem || lowDataMode || resolvedSharedItem.category === 'student_id') {
      setSharedPhotoUrl(null);
      setLoadingSharedPhoto(false);
      setSharedPhotoError(null);
      return;
    }
    let active = true;
    setLoadingSharedPhoto(true);
    setSharedPhotoError(null);
    itemsFeed
      .handleFetchFullPhoto(resolvedSharedItem.id)
      .then((url) => {
        if (active) setSharedPhotoUrl(url);
      })
      .catch((err) => {
        if (active) setSharedPhotoError(err instanceof Error ? err.message : 'Could not load photo.');
      })
      .finally(() => {
        if (active) setLoadingSharedPhoto(false);
      });
    return () => {
      active = false;
    };
  }, [resolvedSharedItem, lowDataMode, itemsFeed.handleFetchFullPhoto]);

  return (
    <>
      {resolvedSharedItem && (
        <Suspense fallback={null}>
          <FeedDetailModal
            detailItem={resolvedSharedItem}
            lowDataMode={lowDataMode}
            detailPhotoUrl={sharedPhotoUrl}
            isLoadingDetailPhoto={loadingSharedPhoto}
            detailPhotoError={sharedPhotoError}
            onClose={clearSharedItemId}
          />
        </Suspense>
      )}
      {isReportModalOpen && (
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
      )}

      {editingItem && (
        <Suspense fallback={null}>
          <EditItemModal
            item={editingItem}
            onClose={() => setEditingItem(null)}
            onSave={itemsFeed.handleEditItem}
          />
        </Suspense>
      )}

      {selectedItemForClaim && (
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
      )}

      {activeChatTarget && (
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
        <Suspense fallback={null}>
          <PrivacyModal isOpen={isPrivacyModalOpen} onClose={() => setIsPrivacyModalOpen(false)} />
        </Suspense>
      )}
    </>
  );
};
