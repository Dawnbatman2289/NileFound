import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { CampusItem, ClaimRecord, User } from '../types/index.ts';
import { formatDateDDMMYYYY } from '../utils/dateFormatter.ts';
import { downloadCsvWithBom, sanitizeCsvCell } from '../utils/csv.ts';
import {
  fetchItemPrivateDetails,
  fetchCampusAuditCounts,
  fetchActiveCustodyItems,
} from '../services/firestore/items.ts';
import { fetchClaimPrivateDetails } from '../services/firestore/claims.ts';
import type { ItemPrivateDetails, CampusAuditCounts, ClaimPrivateDetails } from '../services/firestore/helpers.ts';
import { buildShiftHandoverSummary, isMasterAdminUser } from '../utils/admin.ts';
import { trapFocusOnTab } from '../utils/modalFocus.ts';
import { reportError } from '../components/ErrorBoundary.tsx';

export interface ClaimComparisonResult {
  claimPrivate: ClaimPrivateDetails;
  itemPrivate: ItemPrivateDetails;
}

interface UseAdminPanelOptions {
  currentUser: User | null;
  items: CampusItem[];
  claims?: ClaimRecord[];
  isAdmin: boolean;
  isSecurity: boolean;
  isDemoMode: boolean;
  lowDataMode: boolean;
  hasMoreItems: boolean;
  onFetchFullPhoto?: (itemId: string) => Promise<string | null>;
  onFetchFullPhotos?: (itemId: string) => Promise<string[]>;
  onLoadAll?: () => Promise<CampusItem[] | null | void>;
}

export function useAdminPanel({
  currentUser,
  items,
  claims = [],
  isAdmin,
  isSecurity,
  isDemoMode,
  lowDataMode,
  hasMoreItems,
  onFetchFullPhoto,
  onFetchFullPhotos,
  onLoadAll,
}: UseAdminPanelOptions) {
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<CampusItem | null>(null);
  const [selectedItemPhotos, setSelectedItemPhotos] = useState<string[]>([]);
  const [isLoadingItemPhoto, setIsLoadingItemPhoto] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<CampusItem | null>(null);
  const [privateDetails, setPrivateDetails] = useState<ItemPrivateDetails>({});
  const [isLoadingPrivate, setIsLoadingPrivate] = useState(false);
  const [serverCounts, setServerCounts] = useState<CampusAuditCounts | null>(null);
  const [activeCustodyItems, setActiveCustodyItems] = useState<CampusItem[]>([]);
  const [isLoadingCustody, setIsLoadingCustody] = useState(false);
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const isMasterOwner = !isDemoMode && isAdmin && isMasterAdminUser(currentUser?.id);

  const activeSelectedItem = useMemo(
    () => (selectedItem ? items.find((i) => i.id === selectedItem.id) ?? selectedItem : null),
    [selectedItem, items]
  );

  const deleteDialogRef = useRef<HTMLDivElement>(null);
  const detailDialogRef = useRef<HTMLDivElement>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);
  const activeSelectedItemRef = useRef(activeSelectedItem);
  const hasPendingDeleteRef = useRef(Boolean(pendingDelete));

  useEffect(() => {
    activeSelectedItemRef.current = activeSelectedItem;
  }, [activeSelectedItem]);

  useEffect(() => {
    hasPendingDeleteRef.current = Boolean(pendingDelete);
  }, [pendingDelete]);

  const clearNoticeTimer = () => {
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
  };
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearNoticeTimer();
    };
  }, []);

  const showNotification = useCallback((msg: string) => {
    clearNoticeTimer();
    setActionError(null);
    setActionNotice(msg);
    noticeTimerRef.current = window.setTimeout(() => setActionNotice(null), 4000);
  }, []);

  const showError = useCallback((msg: string) => {
    clearNoticeTimer();
    setActionNotice(null);
    setActionError(msg);
    noticeTimerRef.current = window.setTimeout(() => setActionError(null), 5000);
  }, []);

  const refreshAuditCounts = useCallback(() => {
    if (isDemoMode || !currentUser || !(isAdmin || isSecurity)) {
      setServerCounts(null);
      return;
    }
    fetchCampusAuditCounts({ isAdmin, isSecurity })
      .then((counts) => {
        if (isMountedRef.current) setServerCounts(counts);
      })
      .catch((err) => {
        if (isMountedRef.current) reportError('fetchCampusAuditCounts failed', err);
      });
  }, [isDemoMode, currentUser, isAdmin, isSecurity]);

  const refreshActiveCustodyItems = useCallback(async (): Promise<CampusItem[]> => {
    if (isDemoMode || !currentUser || !(isAdmin || isSecurity)) {
      const localActive = items.filter(
        (i) => i.holdingLocation !== 'finder_holding' && (i.status === 'open' || i.status === 'claim_requested' || i.status === 'verified')
      );
      setActiveCustodyItems(localActive);
      return localActive;
    }
    setIsLoadingCustody(true);
    try {
      const list = await fetchActiveCustodyItems(50);
      if (isMountedRef.current) setActiveCustodyItems(list);
      return list;
    } catch (err) {
      reportError('fetchActiveCustodyItems failed', err);
      return [];
    } finally {
      if (isMountedRef.current) setIsLoadingCustody(false);
    }
  }, [isDemoMode, currentUser, isAdmin, isSecurity, items]);

  /** Loads claim private answer and item expected secret answer in parallel (1 roundtrip). */
  const compareClaim = useCallback(
    async (itemId: string, claimId: string): Promise<ClaimComparisonResult> => {
      if (isDemoMode) {
        const claim = claims.find((c) => c.id === claimId);
        const item = items.find((i) => i.id === itemId);
        return {
          claimPrivate: {
            claimantName: claim?.claimantName || 'Demo Claimant',
            claimantEmail: claim?.claimantEmail || 'Recorded in live account',
            submittedAnswer: claim?.submittedAnswer || 'No answer provided.',
          },
          itemPrivate: {
            authorName: 'Campus Demo Reporter',
            authorEmail: 'Recorded in live account',
            expectedAnswer: item?.verificationAnswer || 'Demo verification answer',
          },
        };
      }
      const [claimPrivate, itemPrivate] = await Promise.all([
        fetchClaimPrivateDetails(itemId, claimId),
        fetchItemPrivateDetails(itemId),
      ]);
      return { claimPrivate, itemPrivate };
    },
    [isDemoMode, claims, items]
  );

  useEffect(() => { refreshAuditCounts(); }, [refreshAuditCounts]);

  const pendingDeleteId = pendingDelete?.id ?? null;
  const selectedItemId = activeSelectedItem?.id ?? null;

  useEffect(() => {
    if (!pendingDeleteId && !selectedItemId) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const activeDialog = pendingDeleteId ? deleteDialogRef.current : detailDialogRef.current;
    const focusTimer = window.setTimeout(() => activeDialog?.focus(), 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (hasPendingDeleteRef.current) setPendingDelete(null);
        else setSelectedItem(null);
        return;
      }
      trapFocusOnTab(e, hasPendingDeleteRef.current ? deleteDialogRef.current : detailDialogRef.current);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus?.();
    };
  }, [pendingDeleteId, selectedItemId]);

  useEffect(() => {
    const current = activeSelectedItemRef.current;
    if (!selectedItemId || !current) {
      setPrivateDetails({});
      setSelectedItemPhotos([]);
      setIsLoadingItemPhoto(false);
      return;
    }
    let cancelled = false;
    if (isDemoMode) {
      setIsLoadingPrivate(false);
      setPrivateDetails({
        authorName: 'Campus Demo Reporter',
        authorEmail: 'Recorded in live campus account',
        expectedAnswer: current.verificationAnswer || 'Demo verification answer',
      });
    } else {
      setIsLoadingPrivate(true);
      fetchItemPrivateDetails(selectedItemId)
        .then((d) => { if (!cancelled) setPrivateDetails(d); })
        .catch((err) => {
          reportError('fetchItemPrivateDetails failed', err);
          if (!cancelled) setPrivateDetails({});
        })
        .finally(() => { if (!cancelled) setIsLoadingPrivate(false); });
    }

    const fallbackList = current.imageUrl
      ? [current.imageUrl]
      : current.thumbUrl
      ? [current.thumbUrl]
      : [];

    if (lowDataMode || current.category === 'student_id') {
      setSelectedItemPhotos([]);
      setIsLoadingItemPhoto(false);
    } else if (current.imageUrls && current.imageUrls.length > 0) {
      setSelectedItemPhotos(current.imageUrls);
      setIsLoadingItemPhoto(false);
    } else if (!isDemoMode && (current.thumbUrl || current.mediaCount) && (onFetchFullPhotos || onFetchFullPhoto)) {
      const needsMultiFetch = !current.imageUrl || (current.mediaCount ?? 0) > 1;
      if (!needsMultiFetch) {
        setSelectedItemPhotos(fallbackList);
        setIsLoadingItemPhoto(false);
      } else {
        setIsLoadingItemPhoto(true);
        const fetcher = onFetchFullPhotos
          ? onFetchFullPhotos(selectedItemId)
          : onFetchFullPhoto!(selectedItemId).then((url) => (url ? [url] : []));
        fetcher
          .then((urls) => {
            if (!cancelled) setSelectedItemPhotos(urls.length > 0 ? urls : fallbackList);
          })
          .catch((err) => {
            reportError('Admin fetch full photo failed', err);
            if (!cancelled) setSelectedItemPhotos(fallbackList);
          })
          .finally(() => { if (!cancelled) setIsLoadingItemPhoto(false); });
      }
    } else {
      setSelectedItemPhotos(fallbackList);
      setIsLoadingItemPhoto(false);
    }
    return () => { cancelled = true; };
  }, [selectedItemId, lowDataMode, onFetchFullPhoto, onFetchFullPhotos, isDemoMode]);

  const shiftHandoverSummary = useMemo(() => {
    const sourceItems = activeCustodyItems.length > 0 ? activeCustodyItems : items;
    const pendingCount = serverCounts?.pendingClaimsCount ?? claims.filter((c) => c.status === 'pending').length;
    return buildShiftHandoverSummary(sourceItems, pendingCount);
  }, [activeCustodyItems, items, serverCounts, claims]);

  const exportAuditLogCsv = useCallback(async () => {
    setIsExportingCsv(true);
    try {
      let exportItems = items;
      if (hasMoreItems && onLoadAll) {
        const loaded = await onLoadAll();
        if (loaded === null) {
          showError('Could not complete full audit export. Please try again.');
          return;
        }
        if (Array.isArray(loaded)) {
          exportItems = loaded;
        }
      }
      const headers = ['ID', 'Ref Code', 'Type', 'Title', 'Category', 'Location', 'Holding Desk', 'Status', 'Date Reported'];
      const rows = exportItems.map((i) => [
        sanitizeCsvCell(i.id),
        sanitizeCsvCell(i.refCode ?? ''),
        sanitizeCsvCell(i.type),
        sanitizeCsvCell(i.title),
        sanitizeCsvCell(i.category),
        sanitizeCsvCell(`${i.location}${i.locationDetails ? ` - ${i.locationDetails}` : ''}`),
        sanitizeCsvCell(i.holdingLocation),
        sanitizeCsvCell(i.status),
        sanitizeCsvCell(formatDateDDMMYYYY(i.dateLostOrFound)),
      ]);
      const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
      downloadCsvWithBom(`nilefound_campus_audit_${new Date().toISOString().split('T')[0]}.csv`, csvContent);
      showNotification(`Exported ${exportItems.length} records to CSV.`);
    } catch (err) {
      reportError('exportAuditLogCsv failed', err);
      showError('Could not complete full audit export. Please try again.');
    } finally {
      setIsExportingCsv(false);
    }
  }, [hasMoreItems, onLoadAll, items, showNotification, showError]);

  return {
    actionNotice, actionError,
    selectedItem: activeSelectedItem, setSelectedItem,
    selectedItemPhoto: selectedItemPhotos[0] ?? null,
    selectedItemPhotos,
    isLoadingItemPhoto,
    pendingDelete, setPendingDelete,
    privateDetails, isLoadingPrivate,
    serverCounts, isExportingCsv, isMasterOwner,
    activeCustodyItems, isLoadingCustody, refreshActiveCustodyItems,
    compareClaim,
    shiftHandoverSummary,
    deleteDialogRef, detailDialogRef,
    showNotification, showError, refreshAuditCounts, exportAuditLogCsv,
  };
}
