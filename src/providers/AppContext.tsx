/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Application state provider coordinating auth session, realtime feed, claims,
 * notifications, offline/low-data preferences, and modal orchestration.
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from 'react';
import type { AppTab } from '../components/Navbar.tsx';
import { reportError, UNHANDLED_REJECTION_TOAST_EVENT } from '../components/ErrorBoundary.tsx';
import { CampusItem, ClaimRecord, ReportPrefill, ThemeMode } from '../types/index.ts';
import { useAuthSession } from '../hooks/useAuthSession.ts';
import { useNotifications } from '../hooks/useNotifications.ts';
import { useItemsFeed } from '../hooks/useItemsFeed.ts';
import { useClaims } from '../hooks/useClaims.ts';
import { safeRemoveStorage, safeSetStorage } from '../utils/storage.ts';
import {
  getUnreadChatClaimIds,
  resolveChatNotificationRecipient,
  shouldSendChatNotification,
} from '../utils/chat.ts';
import { parseItemIdFromPath } from '../utils/shareLinks.ts';
import type { GuideModalTab } from '../components/GuideAndWhatsNewModal.tsx';
import {
  CURRENT_RELEASE_VERSION,
  ONBOARDING_SEEN_KEY,
  RELEASE_SEEN_KEY,
  resolveAutoGuideMode,
  resolveManualGuideTab,
} from '../config/whatsNew.ts';

export interface ToastOptions {
  title?: string;
  tone?: 'info' | 'success' | 'warning' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

export interface UiToast extends ToastOptions {
  id: string;
  message: string;
  createdAt: string;
}

const THEME_STORAGE_KEY = 'nilefound_theme';

function readStoredThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark') return raw;
    return 'system';
  } catch (err) {
    reportError('Read theme preference failed', err);
    return 'system';
  }
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function applyThemeToDocument(mode: ThemeMode, isDark: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  root.dataset.theme = mode;
  root.style.colorScheme = isDark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', mode === 'system' ? 'light dark' : mode);
  }
}

function consumeInitialShortcut(): 'report-lost' | 'report-found' | 'my-activity' | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const action = params.get('action');
  const tab = params.get('tab');
  let shortcut: 'report-lost' | 'report-found' | 'my-activity' | null = null;
  if (action === 'report-lost') shortcut = 'report-lost';
  else if (action === 'report-found') shortcut = 'report-found';
  else if (tab === 'my-activity') shortcut = 'my-activity';
  if (!shortcut) return null;

  params.delete('action');
  params.delete('tab');
  const nextSearch = params.toString();
  const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
  window.history.replaceState(null, '', nextUrl);
  return shortcut;
}

export interface AppContextValue {
  activeTab: AppTab;
  prevTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  sharedItemId: string | null;
  showLoginForSharedItem: boolean;
  clearSharedItemId: () => void;
  isOnline: boolean;
  lowDataMode: boolean;
  setLowDataMode: React.Dispatch<React.SetStateAction<boolean>>;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  showToast: (message: string, opts?: ToastOptions) => void;
  uiToast: UiToast | null;
  dismissUiToast: () => void;
  savedDraftCount: number;
  markDraftSaved: () => void;
  markDraftCleared: () => void;
  isReportModalOpen: boolean;
  reportPrefill: ReportPrefill | null;
  openReportModal: (prefill?: ReportPrefill | null) => void;
  closeReportModal: () => void;
  isPrivacyModalOpen: boolean;
  setIsPrivacyModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isCampusInfoOpen: boolean;
  setIsCampusInfoOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isCommandPaletteOpen: boolean;
  setIsCommandPaletteOpen: React.Dispatch<React.SetStateAction<boolean>>;
  guideModalTab: GuideModalTab | null;
  openGuideModal: (tab?: GuideModalTab) => void;
  closeGuideModal: () => void;
  hasUnseenWhatsNew: boolean;
  selectedItemForClaim: CampusItem | null;
  setSelectedItemForClaim: React.Dispatch<React.SetStateAction<CampusItem | null>>;
  editingItem: CampusItem | null;
  setEditingItem: React.Dispatch<React.SetStateAction<CampusItem | null>>;
  activeChatTarget: { claim: ClaimRecord; item?: CampusItem } | null;
  closeChatModal: () => void;
  openClaimChat: (claim: ClaimRecord, item?: CampusItem) => void;
  unreadChatClaimIds: Set<string>;
  pendingClaimsCount: number;
  authSession: ReturnType<typeof useAuthSession>;
  notifState: ReturnType<typeof useNotifications>;
  itemsFeed: ReturnType<typeof useItemsFeed>;
  claimsState: ReturnType<typeof useClaims>;
  handleSetDemoMode: (enabled: boolean) => void;
  handleResetAllDemoData: () => Promise<void>;
  handleAppLogout: () => Promise<void>;
  handleSelectNotificationItem: (itemId?: string, type?: string, claimId?: string) => void;
  handleClaimItem: (item: CampusItem) => void;
  handleFoundMatch: (lostItem: CampusItem) => void;
  handleFetchHandoverContact: (itemId: string) => Promise<{ authorName?: string; authorEmail?: string } | null>;
  handleChatMessageSent: (claim: ClaimRecord, item?: CampusItem) => void;
  navigateToLogin: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTabState] = useState<AppTab>('feed');
  const prevTabRef = useRef<AppTab>('feed');
  const launchedShortcutRef = useRef(false);
  const setActiveTab = useCallback((nextTab: AppTab) => {
    setActiveTabState((curr) => {
      prevTabRef.current = curr;
      return nextTab;
    });
  }, []);

  const [sharedItemId, setSharedItemId] = useState<string | null>(() =>
    typeof window !== 'undefined' ? parseItemIdFromPath(window.location.pathname) : null
  );
  const [showLoginForSharedItem, setShowLoginForSharedItem] = useState(false);

  const clearSharedItemId = useCallback(() => {
    setSharedItemId(null);
    setShowLoginForSharedItem(false);
    if (typeof window !== 'undefined' && parseItemIdFromPath(window.location.pathname)) {
      window.history.replaceState(null, '', '/');
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setSharedItemId(parseItemIdFromPath(window.location.pathname));
      setShowLoginForSharedItem(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [lowDataMode, setLowDataMode] = useState(() => {
    try {
      return localStorage.getItem('nilefound_low_data') === 'true';
    } catch (err) {
      reportError('Read low-data preference failed', err);
      return false;
    }
  });
  const [themeMode, setThemeModeState] = useState<ThemeMode>(readStoredThemeMode);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(getSystemPrefersDark);
  const isDarkMode = themeMode === 'system' ? systemPrefersDark : themeMode === 'dark';

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
    if (mode === 'system') {
      safeRemoveStorage(THEME_STORAGE_KEY);
    } else {
      safeSetStorage(THEME_STORAGE_KEY, mode);
    }
  }, []);

  const [uiToast, setUiToast] = useState<UiToast | null>(null);
  const showToast = useCallback((message: string, opts?: ToastOptions) => {
    setUiToast({
      id: `ui-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      message,
      title: opts?.title,
      tone: opts?.tone ?? 'info',
      actionLabel: opts?.actionLabel,
      onAction: opts?.onAction,
      createdAt: new Date().toISOString(),
    });
  }, []);
  const dismissUiToast = useCallback(() => setUiToast(null), []);

  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportPrefill, setReportPrefill] = useState<ReportPrefill | null>(null);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
  const [isCampusInfoOpen, setIsCampusInfoOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [guideModalTab, setGuideModalTab] = useState<GuideModalTab | null>(null);
  const [hasUnseenWhatsNew, setHasUnseenWhatsNew] = useState<boolean>(() => {
    try {
      return localStorage.getItem(RELEASE_SEEN_KEY) !== CURRENT_RELEASE_VERSION;
    } catch {
      return false;
    }
  });
  const hasAutoPromptedGuideRef = useRef(false);
  const openGuideModal = useCallback((tab?: GuideModalTab) => {
    if (tab) {
      setGuideModalTab(tab);
      return;
    }
    try {
      setGuideModalTab(
        resolveManualGuideTab({
          onboardingSeen: localStorage.getItem(ONBOARDING_SEEN_KEY),
          lastSeenRelease: localStorage.getItem(RELEASE_SEEN_KEY),
        })
      );
    } catch {
      setGuideModalTab('onboarding');
    }
  }, []);
  const closeGuideModal = useCallback(() => {
    setGuideModalTab(null);
    safeSetStorage(ONBOARDING_SEEN_KEY, 'true');
    safeSetStorage(RELEASE_SEEN_KEY, CURRENT_RELEASE_VERSION);
    setHasUnseenWhatsNew(false);
  }, []);
  const [selectedItemForClaim, setSelectedItemForClaim] = useState<CampusItem | null>(null);
  const [editingItem, setEditingItem] = useState<CampusItem | null>(null);
  const [activeChatTarget, setActiveChatTarget] = useState<{ claim: ClaimRecord; item?: CampusItem } | null>(null);
  const [savedDraftCount, setSavedDraftCount] = useState(0);
  const lastChatNotifSentRef = useRef<Record<string, number>>({});

  const sessionHooksRef = useRef<{
    seedDemo: (demoItems: CampusItem[], demoClaims: ClaimRecord[]) => void;
    clearAll: () => void;
    removeItemClaims: (itemId: string) => void;
  }>({ seedDemo: () => {}, clearAll: () => {}, removeItemClaims: () => {} });

  const authSession = useAuthSession({
    activeTab,
    setActiveTab,
    onSeedDemoData: useCallback((demoItems, demoClaims) => sessionHooksRef.current.seedDemo(demoItems, demoClaims), []),
    onResetSessionData: useCallback(() => sessionHooksRef.current.clearAll(), []),
  });

  const notifState = useNotifications({
    isDemoMode: authSession.isDemoMode,
    currentUser: authSession.currentUser,
    isPrivileged: authSession.isPrivileged,
  });

  const itemsFeed = useItemsFeed({
    isDemoMode: authSession.isDemoMode,
    currentUser: authSession.currentUser,
    lowDataMode,
    dispatchNotification: notifState.dispatchNotification,
    onItemSubmitted: useCallback(() => setSavedDraftCount(0), []),
    onItemDeleted: useCallback((itemId: string) => sessionHooksRef.current.removeItemClaims(itemId), []),
  });

  const claimsState = useClaims({
    isDemoMode: authSession.isDemoMode,
    currentUser: authSession.currentUser,
    items: itemsFeed.mergedItems,
    setItems: itemsFeed.setItems,
    setOlderItems: itemsFeed.setOlderItems,
    dispatchNotification: notifState.dispatchNotification,
  });

  const { setItems: setFeedItems, clearItems: clearFeedItems } = itemsFeed;
  const { setClaims, clearClaims, removeClaimsForItem } = claimsState;
  const { clearNotifications, dispatchNotification, markClaimChatNotificationsRead } = notifState;

  useEffect(() => {
    sessionHooksRef.current = {
      seedDemo: (demoItems, demoClaims) => {
        setFeedItems(demoItems);
        setClaims(demoClaims);
      },
      clearAll: () => {
        clearFeedItems();
        clearClaims();
        clearNotifications();
        setSavedDraftCount(0);
      },
      removeItemClaims: removeClaimsForItem,
    };
  }, [setFeedItems, setClaims, clearFeedItems, clearClaims, clearNotifications, removeClaimsForItem]);

  useEffect(() => {
    applyThemeToDocument(themeMode, isDarkMode);
  }, [themeMode, isDarkMode]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => {
      // Never remove an explicit user override when OS appearance changes.
      setSystemPrefersDark(event.matches);
    };
    mq.addEventListener('change', onChange);
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) {
        setThemeModeState(readStoredThemeMode());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      mq.removeEventListener('change', onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    const onUnhandledToast = (event: Event) => {
      const detail = (event as CustomEvent<{
        title?: string;
        message?: string;
        tone?: ToastOptions['tone'];
        actionLabel?: string;
        actionType?: string;
      }>).detail;
      if (!detail?.message) return;
      showToast(detail.message, {
        title: detail.title,
        tone: detail.tone ?? 'warning',
        actionLabel: detail.actionLabel,
        onAction: detail.actionType === 'reload' ? () => window.location.reload() : undefined,
      });
    };
    window.addEventListener(UNHANDLED_REJECTION_TOAST_EVENT, onUnhandledToast);
    return () => window.removeEventListener(UNHANDLED_REJECTION_TOAST_EVENT, onUnhandledToast);
  }, [showToast]);

  useEffect(() => {
    safeSetStorage('nilefound_low_data', String(lowDataMode));
  }, [lowDataMode]);

  useEffect(() => {
    const shortcut = consumeInitialShortcut();
    if (shortcut) {
      launchedShortcutRef.current = true;
      if (shortcut === 'report-lost') {
        setReportPrefill({ type: 'lost' });
        setIsReportModalOpen(true);
      } else if (shortcut === 'report-found') {
        setReportPrefill({ type: 'found' });
        setIsReportModalOpen(true);
      } else if (shortcut === 'my-activity') {
        setActiveTab('activity');
      }
    }
  }, [setActiveTab]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    try {
      if (localStorage.getItem('nilefound_report_draft_v1')) setSavedDraftCount(1);
    } catch (err) {
      reportError('Read draft count failed', err);
    }
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const unreadChatClaimIds = useMemo(
    () => getUnreadChatClaimIds(notifState.notifications, authSession.currentUser?.id, authSession.isPrivileged),
    [notifState.notifications, authSession.currentUser?.id, authSession.isPrivileged]
  );

  const pendingClaimsCount = useMemo(
    () => claimsState.claims.filter((c) => c.status === 'pending').length,
    [claimsState.claims]
  );

  const activeChatClaimId = activeChatTarget?.claim.id;
  useEffect(() => {
    if (activeChatClaimId) {
      markClaimChatNotificationsRead(activeChatClaimId);
    }
  }, [activeChatClaimId, markClaimChatNotificationsRead]);

  const handleResetAllDemoData = useCallback(async () => {
    lastChatNotifSentRef.current = {};
    clearNotifications();
    if (import.meta.env.DEV) {
      await import('../components/ClaimChatModal.tsx')
        .then((m) => m.resetDemoChatThreads())
        .catch((err) => reportError('Reset chat threads failed', err));
    }
    await authSession.handleResetDemoData();
  }, [clearNotifications, authSession]);

  const { handleLogout, setIsDemoMode, handleExitSimulation } = authSession;
  const handleAppLogout = useCallback(async () => {
    lastChatNotifSentRef.current = {};
    if (import.meta.env.DEV) {
      await import('../components/ClaimChatModal.tsx')
        .then((m) => m.resetDemoChatThreads())
        .catch((err) => reportError('Reset demo chat threads on logout failed', err));
    }
    await handleLogout();
  }, [handleLogout]);

  const claimsListRef = useRef(claimsState.claims);
  const mergedItemsRef = useRef(itemsFeed.mergedItems);
  useEffect(() => {
    claimsListRef.current = claimsState.claims;
  }, [claimsState.claims]);
  useEffect(() => {
    mergedItemsRef.current = itemsFeed.mergedItems;
  }, [itemsFeed.mergedItems]);

  const handleSelectNotificationItem = useCallback((itemId?: string, type?: string, claimId?: string) => {
    if (type === 'chat_message' && claimId) {
      const targetClaim = claimsListRef.current.find((c) => c.id === claimId);
      if (targetClaim) {
        const targetItem = mergedItemsRef.current.find((i) => i.id === (itemId || targetClaim.itemId));
        setActiveChatTarget({ claim: targetClaim, item: targetItem });
        return;
      }
    }
    if (type === 'claim_received' && authSession.isPrivileged) {
      setActiveTab('admin');
      return;
    }
    if (!itemId) return;
    setActiveTab('feed');
    setTimeout(() => {
      const el = document.getElementById(`item-${itemId}`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-[#0F6E6E]');
      setTimeout(() => el.classList.remove('ring-2', 'ring-[#0F6E6E]'), 3000);
    }, 150);
  }, [authSession.isPrivileged, setActiveTab]);

  const openReportModal = useCallback((prefill: ReportPrefill | null = null) => {
    setReportPrefill(prefill);
    setIsReportModalOpen(true);
  }, []);

  const closeReportModal = useCallback(() => {
    setIsReportModalOpen(false);
    setReportPrefill(null);
  }, []);

  const handleClaimItem = useCallback(
    (item: CampusItem) => {
      if (authSession.currentUser) setSelectedItemForClaim(item);
      else setActiveTab('login');
    },
    [authSession.currentUser, setActiveTab]
  );

  const handleFoundMatch = useCallback((lostItem: CampusItem) => {
    openReportModal({ type: 'found', category: lostItem.category, location: lostItem.location, title: lostItem.title });
  }, [openReportModal]);

  const handleFetchHandoverContact = useCallback(
    (itemId: string) =>
      authSession.isDemoMode
        ? Promise.resolve({ authorName: 'Finder', authorEmail: 'finder@nileuniversity.edu.ng' })
        : import('../services/firestore/items.ts').then((m) => m.fetchApprovedHandoverContact(itemId)),
    [authSession.isDemoMode]
  );

  const openClaimChat = useCallback((claim: ClaimRecord, item?: CampusItem) => {
    setActiveChatTarget({ claim, item });
  }, []);

  const closeChatModal = useCallback(() => setActiveChatTarget(null), []);
  const navigateToLogin = useCallback(() => {
    setShowLoginForSharedItem(true);
    setActiveTab('login');
  }, [setActiveTab]);
  const toggleDarkMode = useCallback(() => {
    const nextIsDark = !isDarkMode;
    const osDark = getSystemPrefersDark();
    // MWG 2-state toggle: revert to 'system' when matching OS preference, else pin explicit override.
    setThemeMode(nextIsDark === osDark ? 'system' : nextIsDark ? 'dark' : 'light');
  }, [isDarkMode, setThemeMode]);
  const markDraftSaved = useCallback(() => setSavedDraftCount(1), []);
  const markDraftCleared = useCallback(() => setSavedDraftCount(0), []);

  const handleSetDemoMode = useCallback(
    (enabled: boolean) => (enabled ? setIsDemoMode(true) : handleExitSimulation()),
    [setIsDemoMode, handleExitSimulation]
  );

  const handleChatMessageSent = useCallback(
    (claim: ClaimRecord, item?: CampusItem) => {
      const senderId = authSession.currentUser?.id;
      if (!senderId) return;
      const recipientUid = resolveChatNotificationRecipient(claim, senderId, item?.holdingLocation);
      if (!recipientUid) return;
      const key = `${claim.id}:${senderId}:${recipientUid}`;
      const now = Date.now();
      if (!shouldSendChatNotification(lastChatNotifSentRef.current[key], now)) return;
      lastChatNotifSentRef.current[key] = now;
      dispatchNotification({
        recipientUid,
        fromUid: senderId,
        type: 'chat_message',
        title: 'New handover message',
        message: 'You have a new message in your item handover chat.',
        itemId: claim.itemId,
        claimId: claim.id,
      });
    },
    [authSession.currentUser?.id, dispatchNotification]
  );

  useEffect(() => {
    if (
      !authSession.currentUser ||
      authSession.initializing ||
      sharedItemId ||
      launchedShortcutRef.current ||
      hasAutoPromptedGuideRef.current
    ) {
      return;
    }
    hasAutoPromptedGuideRef.current = true;
    try {
      const mode = resolveAutoGuideMode({
        onboardingSeen: localStorage.getItem(ONBOARDING_SEEN_KEY),
        lastSeenRelease: localStorage.getItem(RELEASE_SEEN_KEY),
      });
      if (mode) {
        setGuideModalTab(mode);
      }
    } catch {
      // Ignore storage read failures in private/restricted browsers.
    }
  }, [authSession.currentUser, authSession.initializing, sharedItemId]);

  const value = useMemo<AppContextValue>(
    () => ({
      activeTab,
      prevTab: prevTabRef.current,
      setActiveTab,
      sharedItemId,
      showLoginForSharedItem,
      clearSharedItemId,
      isOnline,
      lowDataMode,
      setLowDataMode,
      themeMode,
      setThemeMode,
      isDarkMode,
      toggleDarkMode,
      showToast,
      uiToast,
      dismissUiToast,
      savedDraftCount,
      markDraftSaved,
      markDraftCleared,
      isReportModalOpen,
      reportPrefill,
      openReportModal,
      closeReportModal,
      isPrivacyModalOpen,
      setIsPrivacyModalOpen,
      isCampusInfoOpen,
      setIsCampusInfoOpen,
      isCommandPaletteOpen,
      setIsCommandPaletteOpen,
      guideModalTab,
      openGuideModal,
      closeGuideModal,
      hasUnseenWhatsNew,
      selectedItemForClaim,
      setSelectedItemForClaim,
      editingItem,
      setEditingItem,
      activeChatTarget,
      closeChatModal,
      openClaimChat,
      unreadChatClaimIds,
      pendingClaimsCount,
      authSession,
      notifState,
      itemsFeed,
      claimsState,
      handleSetDemoMode,
      handleResetAllDemoData,
      handleAppLogout,
      handleSelectNotificationItem,
      handleClaimItem,
      handleFoundMatch,
      handleFetchHandoverContact,
      handleChatMessageSent,
      navigateToLogin,
    }),
    [
      activeTab, setActiveTab, sharedItemId, showLoginForSharedItem, clearSharedItemId, isOnline, lowDataMode,
      themeMode, setThemeMode, isDarkMode, toggleDarkMode, showToast, uiToast, dismissUiToast,
      savedDraftCount, markDraftSaved, markDraftCleared, isReportModalOpen, reportPrefill,
      openReportModal, closeReportModal, isPrivacyModalOpen, isCampusInfoOpen, isCommandPaletteOpen,
      guideModalTab, openGuideModal, closeGuideModal, hasUnseenWhatsNew,
      selectedItemForClaim, editingItem,
      activeChatTarget, closeChatModal, openClaimChat, unreadChatClaimIds, pendingClaimsCount,
      authSession, notifState, itemsFeed, claimsState, handleSetDemoMode,
      handleResetAllDemoData, handleAppLogout, handleSelectNotificationItem, handleClaimItem,
      handleFoundMatch, handleFetchHandoverContact, handleChatMessageSent, navigateToLogin,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used inside AppProvider.');
  }
  return ctx;
}
