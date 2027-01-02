/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Lazy modal portals and live notification toast rendering.
 */

import React, { Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, X } from 'lucide-react';
import { NotificationToast } from '../components/NotificationToast.tsx';
import { FeedDetailModal } from '../components/FeedDetailModal.tsx';
import { reportError } from '../components/ErrorBoundary.tsx';
import { useAppContext } from '../providers/AppContext.tsx';
import { lazyWithRetry } from '../utils/lazyWithRetry.ts';
import type { CampusItem } from '../types/index.ts';

const PrivacyModal = lazyWithRetry(() => import('../components/PrivacyModal.tsx'), (m) => m.PrivacyModal);
const GuideAndWhatsNewModal = lazyWithRetry(
  () => import('../components/GuideAndWhatsNewModal.tsx'),
  (m) => m.GuideAndWhatsNewModal
);
const ReportModal = lazyWithRetry(() => import('../components/ReportModal.tsx'), (m) => m.ReportModal);
const EditItemModal = lazyWithRetry(() => import('../components/EditItemModal.tsx'), (m) => m.EditItemModal);
const ClaimModal = lazyWithRetry(() => import('../components/ClaimModal.tsx'), (m) => m.ClaimModal);
const ClaimChatModal = lazyWithRetry(() => import('../components/ClaimChatModal.tsx'), (m) => m.ClaimChatModal);
const CommandPalette = lazyWithRetry(() => import('../components/CommandPalette.tsx'), (m) => m.CommandPalette);
const CampusInfoModal = lazyWithRetry(() => import('../components/CampusInfoCard.tsx'), (m) => m.CampusInfoModal);

interface ModalErrorBoundaryProps {
  modalName: string;
  onRecover: () => void;
  children: React.ReactNode;
}

class ModalErrorBoundary extends React.Component<ModalErrorBoundaryProps, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    reportError(`Lazy modal "${this.props.modalName}" failed to load`, error);
    this.props.onRecover();
  }

  render(): React.ReactNode {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export const AppModals: React.FC = () => {
  const {
    setActiveTab,
    sharedItemId,
    clearSharedItemId,
    lowDataMode,
    setLowDataMode,
    themeMode,
    setThemeMode,
    uiToast,
    showToast,
    dismissUiToast,
    isReportModalOpen,
    reportPrefill,
    openReportModal,
    closeReportModal,
    markDraftSaved,
    markDraftCleared,
    isPrivacyModalOpen,
    setIsPrivacyModalOpen,
    isCampusInfoOpen,
    setIsCampusInfoOpen,
    isCommandPaletteOpen,
    setIsCommandPaletteOpen,
    guideModalTab,
    openGuideModal,
    closeGuideModal,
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
    handleClaimItem,
    handleChatMessageSent,
    handleSelectNotificationItem,
  } = useAppContext();

  const [fetchedSharedItem, setFetchedSharedItem] = useState<CampusItem | null>(null);
  const [sharedItemError, setSharedItemError] = useState<'missing' | 'network' | null>(null);
  const [sharedRetryNonce, setSharedRetryNonce] = useState(0);
  const [sharedPhotoUrls, setSharedPhotoUrls] = useState<string[]>([]);
  const [loadingSharedPhoto, setLoadingSharedPhoto] = useState(false);
  const [sharedPhotoError, setSharedPhotoError] = useState<string | null>(null);

  const inMemorySharedItem = sharedItemId
    ? itemsFeed.mergedItems.find((it) => it.id === sharedItemId) || null
    : null;
  const resolvedSharedItem = authSession.currentUser ? inMemorySharedItem || fetchedSharedItem : null;

  useEffect(() => {
    if (!sharedItemId || !authSession.currentUser) {
      setFetchedSharedItem(null);
      setSharedItemError(null);
      return;
    }
    if (inMemorySharedItem) {
      setSharedItemError(null);
      return;
    }
    if (authSession.isDemoMode) {
      setFetchedSharedItem(null);
      setSharedItemError('missing');
      return;
    }
    let active = true;
    setSharedItemError(null);
    import('../services/firestore/items.ts')
      .then(({ fetchItemById }) => fetchItemById(sharedItemId))
      .then((item) => {
        if (!active) return;
        setFetchedSharedItem(item);
        setSharedItemError(item ? null : 'missing');
      })
      .catch(() => {
        if (!active) return;
        setFetchedSharedItem(null);
        setSharedItemError('network');
      });
    return () => {
      active = false;
    };
  }, [sharedItemId, authSession.currentUser, authSession.isDemoMode, inMemorySharedItem, sharedRetryNonce]);

  useEffect(() => {
    const hasPhoto = Boolean(
      resolvedSharedItem?.imageUrls?.length ||
      resolvedSharedItem?.imageUrl ||
      resolvedSharedItem?.thumbUrl ||
      resolvedSharedItem?.mediaCount
    );
    if (!resolvedSharedItem || lowDataMode || resolvedSharedItem.category === 'student_id' || !hasPhoto) {
      setSharedPhotoUrls([]);
      setLoadingSharedPhoto(false);
      setSharedPhotoError(null);
      return;
    }
    if (resolvedSharedItem.imageUrls && resolvedSharedItem.imageUrls.length > 0) {
      setSharedPhotoUrls(resolvedSharedItem.imageUrls);
      setLoadingSharedPhoto(false);
      setSharedPhotoError(null);
      return;
    }
    const fallbackList = resolvedSharedItem.imageUrl
      ? [resolvedSharedItem.imageUrl]
      : resolvedSharedItem.thumbUrl
      ? [resolvedSharedItem.thumbUrl]
      : [];
    if (authSession.isDemoMode) {
      setSharedPhotoUrls(fallbackList);
      setLoadingSharedPhoto(false);
      setSharedPhotoError(null);
      return;
    }
    let active = true;
    setLoadingSharedPhoto(true);
    setSharedPhotoError(null);
    itemsFeed
      .handleFetchFullPhotos(resolvedSharedItem.id)
      .then((urls) => {
        if (active) setSharedPhotoUrls(urls.length > 0 ? urls : fallbackList);
      })
      .catch((err) => {
        if (active) {
          setSharedPhotoError(err instanceof Error ? err.message : 'Could not load photos.');
          setSharedPhotoUrls(fallbackList);
        }
      })
      .finally(() => {
        if (active) setLoadingSharedPhoto(false);
      });
    return () => {
      active = false;
    };
  }, [resolvedSharedItem, lowDataMode, authSession.isDemoMode, itemsFeed.handleFetchFullPhotos]);

  const sharedExistingClaim = resolvedSharedItem && authSession.currentUser
    ? claimsState.claims.find(
        (c) => c.itemId === resolvedSharedItem.id && c.claimantId === authSession.currentUser?.id
      )
    : undefined;
  const canClaimSharedItem = Boolean(
    resolvedSharedItem &&
      authSession.currentUser &&
      resolvedSharedItem.type === 'found' &&
      (resolvedSharedItem.status === 'open' || resolvedSharedItem.status === 'claim_requested') &&
      resolvedSharedItem.custodyStatus !== 'awaiting_dropoff' &&
      resolvedSharedItem.authorId !== authSession.currentUser.id &&
      !sharedExistingClaim
  );
  const canResubmitSharedItem = Boolean(
    resolvedSharedItem &&
      sharedExistingClaim &&
      sharedExistingClaim.status === 'rejected' &&
      !sharedExistingClaim.resubmitted &&
      (resolvedSharedItem.status === 'open' || resolvedSharedItem.status === 'claim_requested') &&
      resolvedSharedItem.custodyStatus !== 'awaiting_dropoff'
  );

  return (
    <>
      {resolvedSharedItem && (
        <FeedDetailModal
          detailItem={resolvedSharedItem}
          allItems={itemsFeed.mergedItems}
          lowDataMode={lowDataMode}
          detailPhotoUrl={sharedPhotoUrls[0] ?? null}
          detailPhotoUrls={sharedPhotoUrls}
          isLoadingDetailPhoto={loadingSharedPhoto}
          detailPhotoError={sharedPhotoError}
          canClaim={canClaimSharedItem}
          existingClaimStatus={sharedExistingClaim?.status || null}
          canResubmitClaim={canResubmitSharedItem}
          onClaimItem={(item) => {
            clearSharedItemId();
            handleClaimItem(item);
          }}
          onClose={clearSharedItemId}
        />
      )}
      {!resolvedSharedItem && sharedItemError && authSession.currentUser &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 modal-backdrop-enter">
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="missing-shared-item-title"
              className="w-full max-w-md bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] p-5 shadow-xl space-y-4 modal-panel-enter"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-5 h-5 text-[#9B1C1C] dark:text-[#F87171] shrink-0 mt-0.5" />
                  <div>
                    <h2 id="missing-shared-item-title" className="font-serif font-bold text-base">
                      {sharedItemError === 'network' ? 'Could not load shared notice' : 'Shared notice not found'}
                    </h2>
                    <p className="text-sm text-[#4A443C] dark:text-[#CEC7BB] mt-1">
                      {sharedItemError === 'network'
                        ? 'A connection issue stopped this notice from loading. Check your internet and try again.'
                        : 'This campus notice is no longer available. It may have been deleted by the reporter.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearSharedItemId}
                  aria-label="Dismiss shared notice alert"
                  className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-[#5C554C] dark:text-[#A8A095] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {sharedItemError === 'network' && (
                  <button
                    type="button"
                    onClick={() => setSharedRetryNonce((n) => n + 1)}
                    className="px-4 py-2 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#28241F] text-sm font-medium cursor-pointer"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearSharedItemId}
                  className="px-4 py-2 min-h-[44px] rounded-[10px] bg-[#0F6E6E] hover:bg-[#0C5656] text-white text-sm font-semibold cursor-pointer btn-campus"
                >
                  Back to Campus Feed
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      {isReportModalOpen && (
        <ModalErrorBoundary
          modalName="ReportModal"
          onRecover={() => {
            closeReportModal();
            showToast('Could not load the report form. Check your connection and try again.', { tone: 'warning' });
          }}
        >
          <Suspense fallback={null}>
            <ReportModal
              isOpen={isReportModalOpen}
              onClose={closeReportModal}
              onSubmitItem={itemsFeed.handleAddItem}
              onDraftSaved={markDraftSaved}
              onDraftCleared={markDraftCleared}
              currentUser={authSession.currentUser}
              existingItems={itemsFeed.mergedItems}
              initialPrefill={reportPrefill}
              onOpenLogin={() => {
                closeReportModal();
                setActiveTab('login');
              }}
            />
          </Suspense>
        </ModalErrorBoundary>
      )}

      {editingItem && (
        <ModalErrorBoundary
          modalName="EditItemModal"
          onRecover={() => {
            setEditingItem(null);
            showToast('Could not load the edit dialog. Check your connection and try again.', { tone: 'warning' });
          }}
        >
          <Suspense fallback={null}>
            <EditItemModal
              item={editingItem}
              onClose={() => setEditingItem(null)}
              onSave={itemsFeed.handleEditItem}
            />
          </Suspense>
        </ModalErrorBoundary>
      )}

      {selectedItemForClaim && (
        <ModalErrorBoundary
          modalName="ClaimModal"
          onRecover={() => {
            setSelectedItemForClaim(null);
            showToast('Could not load the claim dialog. Check your connection and try again.', { tone: 'warning' });
          }}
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
        </ModalErrorBoundary>
      )}

      {activeChatTarget && (
        <ModalErrorBoundary
          modalName="ClaimChatModal"
          onRecover={() => {
            closeChatModal();
            showToast('Could not load handover chat. Check your connection and try again.', { tone: 'warning' });
          }}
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
        </ModalErrorBoundary>
      )}

      <NotificationToast
        notification={uiToast ? null : notifState.activeToast}
        uiToast={uiToast}
        onDismiss={uiToast ? dismissUiToast : notifState.dismissToast}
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
        <ModalErrorBoundary
          modalName="PrivacyModal"
          onRecover={() => {
            setIsPrivacyModalOpen(false);
            showToast('Could not load privacy details. Check your connection and try again.', { tone: 'warning' });
          }}
        >
          <Suspense fallback={null}>
            <PrivacyModal isOpen={isPrivacyModalOpen} onClose={() => setIsPrivacyModalOpen(false)} />
          </Suspense>
        </ModalErrorBoundary>
      )}

      {isCampusInfoOpen && (
        <ModalErrorBoundary
          modalName="CampusInfoModal"
          onRecover={() => {
            setIsCampusInfoOpen(false);
            showToast('Could not load campus desk info. Check your connection and try again.', { tone: 'warning' });
          }}
        >
          <Suspense fallback={null}>
            <CampusInfoModal isOpen={isCampusInfoOpen} onClose={() => setIsCampusInfoOpen(false)} />
          </Suspense>
        </ModalErrorBoundary>
      )}

      {isCommandPaletteOpen && (
        <ModalErrorBoundary
          modalName="CommandPalette"
          onRecover={() => {
            setIsCommandPaletteOpen(false);
            showToast('Could not load quick jump menu. Check your connection and try again.', { tone: 'warning' });
          }}
        >
          <Suspense fallback={null}>
            <CommandPalette
              isOpen={isCommandPaletteOpen}
              onClose={() => setIsCommandPaletteOpen(false)}
              canAccessAdmin={authSession.isPrivileged}
              isSignedIn={Boolean(authSession.currentUser)}
              themeMode={themeMode}
              lowDataMode={lowDataMode}
              onGoFeed={() => setActiveTab('feed')}
              onGoActivity={() => setActiveTab('activity')}
              onGoAdmin={() => setActiveTab('admin')}
              onReportLost={() => openReportModal({ type: 'lost' })}
              onReportFound={() => openReportModal({ type: 'found' })}
              onSetThemeMode={setThemeMode}
              onToggleLowData={() => setLowDataMode((prev) => !prev)}
              onOpenCampusInfo={() => setIsCampusInfoOpen(true)}
              onOpenGuide={() => openGuideModal()}
              onOpenPrivacy={() => setIsPrivacyModalOpen(true)}
            />
          </Suspense>
        </ModalErrorBoundary>
      )}

      {guideModalTab && (
        <ModalErrorBoundary
          modalName="GuideAndWhatsNewModal"
          onRecover={() => {
            closeGuideModal();
            showToast("Could not load the Guide & What's New dialog. Tap Guide to try again.", { tone: 'warning' });
          }}
        >
          <Suspense fallback={null}>
            <GuideAndWhatsNewModal
              isOpen={Boolean(guideModalTab)}
              initialTab={guideModalTab}
              onClose={closeGuideModal}
              onStartReport={authSession.currentUser ? () => openReportModal(null) : undefined}
            />
          </Suspense>
        </ModalErrorBoundary>
      )}
    </>
  );
};
