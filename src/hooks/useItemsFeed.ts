/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Realtime campus feed items subscription, pagination, matching alerts, and status actions.
 */

import React, { useReducer, useEffect, useCallback, useMemo, useRef } from 'react';
import type { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { CampusItem, User } from '../types/index.ts';
import { ITEM_EXPIRY_DAYS } from '../config/catalog.ts';
import {
  canUserModerate,
  expireOldItems,
  findItemsNeedingExpiryPersistence,
  markItemsPersistedExpired,
  resolveAuditActorRole,
} from '../utils/admin.ts';
import { findMatchingItems, isWithinMatchingWindow } from '../utils/matching.ts';
import { encodePhotosForFirestoreFallback } from '../utils/imageCompressor.ts';
import { readJson, safeSetStorage } from '../utils/storage.ts';
import { reportError } from '../components/ErrorBoundary.tsx';
import { auth } from '../lib/firebaseAuth.ts';
import type { DispatchNotificationFn } from './useNotifications.ts';
import { itemsFeedReducer, patchCampusItemList, type ItemsFeedState } from './reducers.ts';
import { attachAsyncSubscription } from '../utils/subscriptionLifecycle.ts';

interface UseItemsFeedOptions {
  isDemoMode: boolean;
  currentUser: User | null;
  lowDataMode: boolean;
  dispatchNotification: DispatchNotificationFn;
  onItemSubmitted?: () => void;
  onItemDeleted?: (itemId: string) => void;
}

function buildInitialFeedState(isDemoMode: boolean): ItemsFeedState {
  return {
    items: import.meta.env.DEV && isDemoMode ? readJson<CampusItem[]>('nilefound_demo_items_v1', []) : [],
    olderItems: [],
    itemsCursor: undefined,
    hasMoreItems: false,
    isLoadingMoreItems: false,
    itemsError: null,
    itemsRetryNonce: 0,
  };
}

function dispatchMatchNotifications(
  newItem: CampusItem,
  finalItemId: string,
  fromUid: string,
  matchPool: CampusItem[],
  dispatchNotification: DispatchNotificationFn
): void {
  const scoredMatches = findMatchingItems({ ...newItem, id: finalItemId }, matchPool, { limit: 3 });

  if (newItem.type === 'found') {
    scoredMatches.forEach(({ item: lostItem }) => {
      if (lostItem.authorId && lostItem.authorId !== fromUid) {
        dispatchNotification({
          recipientUid: lostItem.authorId,
          fromUid,
          type: 'match_alert',
          title: `Possible match: ${lostItem.title}`,
          message: `A found item reported at ${newItem.location} matches your notice.`,
          itemId: lostItem.id,
          sourceItemId: finalItemId,
        });
      }
    });
    return;
  }

  if (scoredMatches.length > 0) {
    const topFound = scoredMatches[0].item;
    dispatchNotification({
      recipientUid: fromUid,
      fromUid,
      type: 'match_alert',
      title: `Possible match found: ${newItem.title}`,
      message: `A matching ${newItem.category.replace(/_/g, ' ')} was reported at ${topFound.location}. Check the feed to claim it.`,
      itemId: topFound.id,
    });
  }
}

export function useItemsFeed({
  isDemoMode,
  currentUser,
  lowDataMode,
  dispatchNotification,
  onItemSubmitted,
  onItemDeleted,
}: UseItemsFeedOptions) {
  const [state, dispatch] = useReducer(itemsFeedReducer, isDemoMode, buildInitialFeedState);
  const hasPaginatedRef = useRef(false);
  const hasSeededOrMutatedDemoRef = useRef(false);

  const setItems = useCallback<React.Dispatch<React.SetStateAction<CampusItem[]>>>((updater) => {
    hasSeededOrMutatedDemoRef.current = true;
    dispatch({ type: 'SET_ITEMS', updater });
  }, []);

  const setOlderItems = useCallback<React.Dispatch<React.SetStateAction<CampusItem[]>>>((updater) => {
    dispatch({ type: 'SET_OLDER_ITEMS', updater });
  }, []);

  const patchFeedItem = useCallback((itemId: string, patch: Partial<CampusItem>) => {
    setItems((prev) => patchCampusItemList(prev, itemId, patch));
    setOlderItems((prev) => patchCampusItemList(prev, itemId, patch));
  }, [setItems, setOlderItems]);

  const mergedItems = useMemo(() => {
    if (state.olderItems.length === 0) return state.items;
    const seen = new Set(state.items.map((it) => it.id));
    return [...state.items, ...state.olderItems.filter((it) => !seen.has(it.id))];
  }, [state.items, state.olderItems]);

  const recentMatchPool = useMemo(() => {
    const nowMs = Date.now();
    return mergedItems.filter((it) => it.status === 'open' && isWithinMatchingWindow(it, nowMs));
  }, [mergedItems]);

  const mergedItemsRef = useRef(mergedItems);
  const recentMatchPoolRef = useRef(recentMatchPool);
  const currentUserRef = useRef(currentUser);
  useEffect(() => { mergedItemsRef.current = mergedItems; }, [mergedItems]);
  useEffect(() => { recentMatchPoolRef.current = recentMatchPool; }, [recentMatchPool]);
  useEffect(() => { currentUserRef.current = currentUser; }, [currentUser]);

  useEffect(() => {
    if (!import.meta.env.DEV || !isDemoMode) return;
    if (state.items.length === 0 && !hasSeededOrMutatedDemoRef.current) return;
    safeSetStorage('nilefound_demo_items_v1', JSON.stringify(state.items));
  }, [state.items, isDemoMode]);

  const userId = currentUser?.id;

  useEffect(() => {
    if (isDemoMode || !userId || !auth.currentUser?.emailVerified) return;
    hasPaginatedRef.current = false;
    dispatch({ type: 'RESET_LISTENER' });
    return attachAsyncSubscription(
      async (isActive) => {
        const { subscribeToRealtimeItems } = await import('../services/firestore/items.ts');
        if (!isActive()) return () => {};
        return subscribeToRealtimeItems(
          25,
          (liveItems, hasMore, lastDoc) => {
            if (!isActive()) return;
            dispatch({
              type: 'LIVE_ITEMS_RECEIVED',
              items: liveItems,
              hasMore,
              cursor: lastDoc,
              preservePagination: hasPaginatedRef.current,
            });
          },
          (err) => {
            if (!isActive()) return;
            reportError('subscribeToRealtimeItems failed', err);
            dispatch({ type: 'SET_ERROR', error: 'Could not load campus notices. Check your connection and try again.' });
          }
        );
      },
      (err) => {
        reportError('Load Firestore items module failed', err);
        dispatch({ type: 'SET_ERROR', error: 'Could not load campus notices. Check your connection and try again.' });
      }
    );
  }, [isDemoMode, userId, state.itemsRetryNonce]);

  const handleLoadMoreItems = useCallback(async () => {
    if (isDemoMode || state.isLoadingMoreItems || !state.hasMoreItems || !state.itemsCursor) return;
    dispatch({ type: 'START_LOAD_MORE' });
    try {
      const { fetchItemsPage } = await import('../services/firestore/items.ts');
      const page = await fetchItemsPage(state.itemsCursor);
      hasPaginatedRef.current = true;
      dispatch({
        type: 'APPEND_OLDER_ITEMS',
        items: page.items,
        hasMore: page.hasMore,
        cursor: page.nextCursor,
      });
    } catch (err: unknown) {
      reportError('handleLoadMoreItems failed', err);
      dispatch({ type: 'SET_ERROR', error: err instanceof Error ? err.message : 'Could not load more notices.' });
    }
  }, [isDemoMode, state.isLoadingMoreItems, state.hasMoreItems, state.itemsCursor]);

  const handleLoadAllItems = useCallback(async (): Promise<CampusItem[] | null> => {
    const baseItems = mergedItemsRef.current;
    if (isDemoMode || !state.hasMoreItems || !state.itemsCursor) return baseItems;
    if (state.isLoadingMoreItems) return null;
    dispatch({ type: 'START_LOAD_MORE' });
    try {
      const { fetchItemsPage } = await import('../services/firestore/items.ts');
      let cursor: QueryDocumentSnapshot<DocumentData> | undefined = state.itemsCursor;
      let more = true;
      let pages = 0;
      const accumulated: CampusItem[] = [];
      while (more && cursor && pages < 25) {
        const page = await fetchItemsPage(cursor);
        accumulated.push(...page.items);
        cursor = page.nextCursor;
        more = page.hasMore;
        pages += 1;
      }
      hasPaginatedRef.current = true;
      dispatch({ type: 'APPEND_OLDER_ITEMS', items: accumulated, hasMore: more, cursor });
      const latestItems = mergedItemsRef.current;
      const seen = new Set(latestItems.map((it) => it.id));
      return [...latestItems, ...accumulated.filter((it) => !seen.has(it.id))];
    } catch (err: unknown) {
      reportError('handleLoadAllItems failed', err);
      dispatch({ type: 'SET_ERROR', error: err instanceof Error ? err.message : 'Could not load remaining notices.' });
      return null;
    }
  }, [isDemoMode, state.isLoadingMoreItems, state.hasMoreItems, state.itemsCursor]);

  const handleFetchFullPhoto = useCallback(
    async (itemId: string) => {
      const existing = mergedItemsRef.current.find((it) => it.id === itemId);
      const { fetchItemFullPhoto } = await import('../services/firestore/items.ts');
      return fetchItemFullPhoto(itemId, lowDataMode, existing?.imageUrl);
    },
    [lowDataMode]
  );

  const handleFetchFullPhotos = useCallback(
    async (itemId: string): Promise<string[]> => {
      const existing = mergedItemsRef.current.find((it) => it.id === itemId);
      const { fetchItemFullPhotos } = await import('../services/firestore/items.ts');
      return fetchItemFullPhotos(
        itemId,
        lowDataMode,
        existing?.imageUrls,
        existing?.imageUrl,
        existing?.mediaCount
      );
    },
    [lowDataMode]
  );

  const handleAddItem = useCallback(
    async (newItem: CampusItem): Promise<boolean> => {
      let finalItemId = newItem.id;
      const activeUser = currentUserRef.current;
      const { photoFile, photoFiles, thumbFile, ...cleanBase } = newItem;
      const resolvedAuthorId = cleanBase.authorId || auth.currentUser?.uid || activeUser?.id;
      if (isDemoMode) {
        const files = (photoFiles && photoFiles.length > 0 ? photoFiles : photoFile ? [photoFile] : []).slice(0, 3);
        let demoImageUrls: string[] = [];
        let demoThumbUrl = cleanBase.thumbUrl;
        if (files.length > 0) {
          const encoded = await encodePhotosForFirestoreFallback(files, thumbFile);
          demoImageUrls = encoded.mediaDataUrls;
          demoThumbUrl = encoded.thumbUrl ?? demoImageUrls[0];
        }
        const demoImageUrl = demoImageUrls[0] ?? cleanBase.imageUrl;
        setItems((prev) => [
          {
            ...cleanBase,
            authorId: resolvedAuthorId,
            persistedStatus: cleanBase.status,
            imageUrl: demoImageUrl,
            imageUrls: demoImageUrls.length > 0 ? demoImageUrls : undefined,
            thumbUrl: demoThumbUrl ?? demoImageUrl,
            mediaCount: demoImageUrls.length > 0 ? demoImageUrls.length : undefined,
          },
          ...prev,
        ]);
      } else {
        const { saveItemToFirestore } = await import('../services/firestore/items.ts');
        const saved = await saveItemToFirestore(newItem, activeUser);
        finalItemId = saved.id;
        setItems((prev) => [
          {
            ...cleanBase,
            id: saved.id,
            authorId: resolvedAuthorId,
            persistedStatus: 'open',
            imageUrl: saved.imageUrl,
            imageUrls: saved.imageUrls,
            thumbUrl: saved.thumbUrl,
            mediaCount: saved.mediaCount,
          },
          ...prev,
        ]);
      }
      onItemSubmitted?.();

      const fromUid = auth.currentUser?.uid || activeUser?.id || 'student';
      const oppositeType = newItem.type === 'found' ? 'lost' : 'found';
      const localPool = recentMatchPoolRef.current.filter((it) => it.type === oppositeType);
      void (async () => {
        let matchPool = localPool;
        if (!isDemoMode) {
          try {
            const { fetchMatchCandidatesFromFirestore } = await import('../services/firestore/items.ts');
            matchPool = await fetchMatchCandidatesFromFirestore(oppositeType, newItem.category);
          } catch (err) {
            reportError('fetchMatchCandidatesFromFirestore failed', err);
          }
        }
        dispatchMatchNotifications(newItem, finalItemId, fromUid, matchPool, dispatchNotification);
      })();
      return true;
    },
    [isDemoMode, setItems, dispatchNotification, onItemSubmitted]
  );

  const handleUpdateItemStatus = useCallback(
    async (itemId: string, status: CampusItem['status']): Promise<boolean> => {
      try {
        const fromUid = auth.currentUser?.uid || currentUserRef.current?.id || 'admin';
        const actorRole = resolveAuditActorRole(currentUserRef.current);
        if (!isDemoMode) {
          const { updateItemStatusInFirestore } = await import('../services/firestore/items.ts');
          await updateItemStatusInFirestore(itemId, status);
        }
        patchFeedItem(itemId, { status, persistedStatus: status });
        if (status === 'returned') {
          const target = mergedItemsRef.current.find((i) => i.id === itemId);
          if (!isDemoMode) {
            import('../services/firestore/auditLogs.ts')
              .then(({ recordAuditLog }) =>
                recordAuditLog({
                  docId: `item_returned_${itemId}`,
                  action: 'item_returned',
                  actorRole,
                  targetType: 'item',
                  targetId: itemId,
                  summary: `Marked item "${target?.title || itemId}" as returned.`,
                })
              )
              .catch(() => {});
          }
          if (target?.authorId) {
            dispatchNotification({
              recipientUid: target.authorId,
              fromUid,
              type: 'item_returned',
              title: `Item returned: ${target.title}`,
              message: `"${target.title}" was handed over and marked returned.`,
              itemId: target.id,
            });
          }
        }
        return true;
      } catch (err) {
        reportError('handleUpdateItemStatus failed', err);
        dispatch({ type: 'SET_ERROR', error: 'Could not update item status. Check your connection and try again.' });
        return false;
      }
    },
    [isDemoMode, patchFeedItem, dispatchNotification]
  );

  const handleConfirmCustody = useCallback(
    async (itemId: string): Promise<boolean> => {
      try {
        const fromUid = auth.currentUser?.uid || currentUserRef.current?.id || 'security';
        const actorRole = resolveAuditActorRole(currentUserRef.current);
        if (!isDemoMode) {
          const { confirmItemCustodyInFirestore } = await import('../services/firestore/items.ts');
          await confirmItemCustodyInFirestore(itemId);
        }
        patchFeedItem(itemId, { custodyStatus: 'confirmed' });
        const target = mergedItemsRef.current.find((i) => i.id === itemId);
        if (!isDemoMode) {
          import('../services/firestore/auditLogs.ts')
            .then(({ recordAuditLog }) =>
              recordAuditLog({
                action: 'custody_confirmed',
                actorRole,
                targetType: 'item',
                targetId: itemId,
                summary: `Confirmed physical desk custody for "${target?.title || itemId}".`,
              })
            )
            .catch(() => {});
        }
        if (target?.authorId && target.authorId !== fromUid) {
          dispatchNotification({
            recipientUid: target.authorId,
            fromUid,
            type: 'custody_confirmed',
            title: 'Drop-off confirmed',
            message: 'Campus desk confirmed physical custody of your found item.',
            itemId: target.id,
          });
        }
        return true;
      } catch (err) {
        reportError('handleConfirmCustody failed', err);
        dispatch({ type: 'SET_ERROR', error: 'Could not confirm drop-off custody. Check your permissions and connection.' });
        return false;
      }
    },
    [isDemoMode, patchFeedItem, dispatchNotification]
  );

  const handleDeleteItem = useCallback(
    async (itemId: string): Promise<boolean> => {
      try {
        const target = mergedItemsRef.current.find((i) => i.id === itemId);
        const actorRole = resolveAuditActorRole(currentUserRef.current);
        if (!isDemoMode) {
          const { deleteItemFromFirestore } = await import('../services/firestore/items.ts');
          await deleteItemFromFirestore(itemId, {
            isAdmin: canUserModerate(currentUserRef.current),
            item: target,
            auditLog: {
              actorRole,
              summary: `Deleted item notice "${target?.title || itemId}".`,
            },
          });
        }
        setItems((prev) => prev.filter((it) => it.id !== itemId));
        setOlderItems((prev) => prev.filter((it) => it.id !== itemId));
        onItemDeleted?.(itemId);
        return true;
      } catch (err) {
        reportError('handleDeleteItem failed', err);
        dispatch({ type: 'SET_ERROR', error: 'Could not delete item. Check your connection and try again.' });
        return false;
      }
    },
    [isDemoMode, setItems, setOlderItems, onItemDeleted]
  );

  const handleExpireOldItems = useCallback(async (): Promise<boolean> => {
    try {
      const nextItems = expireOldItems(state.items, ITEM_EXPIRY_DAYS);
      const nextOlder = expireOldItems(state.olderItems, ITEM_EXPIRY_DAYS);
      const expiredIds = [
        ...findItemsNeedingExpiryPersistence(state.items, nextItems),
        ...findItemsNeedingExpiryPersistence(state.olderItems, nextOlder),
      ];
      if (!isDemoMode && expiredIds.length > 0) {
        const { expireItemsInFirestore } = await import('../services/firestore/items.ts');
        await expireItemsInFirestore(expiredIds);
      }
      const persistedSet = new Set(expiredIds);
      setItems(markItemsPersistedExpired(nextItems, persistedSet));
      setOlderItems(markItemsPersistedExpired(nextOlder, persistedSet));
      return true;
    } catch (err) {
      reportError('handleExpireOldItems failed', err);
      return false;
    }
  }, [state.items, state.olderItems, isDemoMode, setItems, setOlderItems]);

  const handleEditItem = useCallback(
    async (
      itemId: string,
      updates: {
        title: string;
        description: string;
        location: string;
        locationDetails?: string;
        dateLostOrFound?: string;
      }
    ): Promise<void> => {
      const target = mergedItemsRef.current.find((i) => i.id === itemId);
      if (target && target.status !== 'open') {
        throw new Error('Items can only be edited while they are open with no active claims.');
      }
      if (isDemoMode) {
        patchFeedItem(itemId, {
          title: updates.title.trim().slice(0, 100),
          description: updates.description.trim().slice(0, 1000),
          location: updates.location.trim().slice(0, 100),
          locationDetails: updates.locationDetails?.trim().slice(0, 160) || undefined,
          ...(updates.dateLostOrFound ? { dateLostOrFound: updates.dateLostOrFound.trim().slice(0, 40) } : {}),
        });
        return;
      }
      const { updateItemDetailsInFirestore } = await import('../services/firestore/items.ts');
      const saved = await updateItemDetailsInFirestore(
        itemId,
        updates,
        target ? { type: target.type, category: target.category } : undefined
      );
      patchFeedItem(itemId, saved);
    },
    [isDemoMode, patchFeedItem]
  );

  const clearItems = useCallback(() => dispatch({ type: 'CLEAR_ITEMS' }), []);
  const retryLoadItems = useCallback(() => dispatch({ type: 'RETRY_ITEMS' }), []);

  return useMemo(
    () => ({
      items: state.items,
      setItems,
      setOlderItems,
      mergedItems,
      hasMoreItems: state.hasMoreItems,
      isLoadingMoreItems: state.isLoadingMoreItems,
      itemsError: state.itemsError,
      retryLoadItems,
      handleLoadMoreItems,
      handleLoadAllItems,
      handleFetchFullPhoto,
      handleFetchFullPhotos,
      handleAddItem,
      handleEditItem,
      handleUpdateItemStatus,
      handleConfirmCustody,
      handleDeleteItem,
      handleExpireOldItems,
      clearItems,
    }),
    [
      state.items,
      state.hasMoreItems,
      state.isLoadingMoreItems,
      state.itemsError,
      setItems,
      setOlderItems,
      mergedItems,
      retryLoadItems,
      handleLoadMoreItems,
      handleLoadAllItems,
      handleFetchFullPhoto,
      handleFetchFullPhotos,
      handleAddItem,
      handleEditItem,
      handleUpdateItemStatus,
      handleConfirmCustody,
      handleDeleteItem,
      handleExpireOldItems,
      clearItems,
    ]
  );
}
