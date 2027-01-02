/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NileFound Slim Navbar & Header
 * Compact single-row mobile bar (<12% viewport height), semantic nav aria-current,
 * tri-state theme control, and accessible overflow actions popover on narrow screens.
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  WifiOff,
  Zap,
  Search,
  Plus,
  KeyRound,
  User as UserIcon,
  Bell,
  Sun,
  Moon,
  Monitor,
  LogOut,
  ClipboardList,
  HelpCircle,
  MoreVertical,
  Building2,
} from 'lucide-react';
import { User, CampusNotification, ThemeMode } from '../types/index.ts';
import { runWithViewTransition } from '../utils/viewTransitions.ts';
import { BrandStampMark } from './CampusMotionGraphics.tsx';
import { NotificationDropdown } from './NotificationDropdown.tsx';

export type AppTab = 'feed' | 'activity' | 'admin' | 'login';

interface NavbarProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  isOnline: boolean;
  lowDataMode: boolean;
  setLowDataMode: (val: boolean) => void;
  isDemoMode: boolean;
  setIsDemoMode: (val: boolean) => void;
  onOpenReportModal: () => void;
  savedDraftCount: number;
  currentUser: User | null;
  pendingClaimsCount: number;
  notifications?: CampusNotification[];
  onMarkAllAsRead?: () => void;
  onMarkAsRead?: (id: string) => void;
  onSelectNotificationItem?: (itemId?: string, type?: string, claimId?: string) => void;
  themeMode?: ThemeMode;
  onSetThemeMode?: (mode: ThemeMode) => void;
  isDarkMode?: boolean;
  onToggleDarkMode?: () => void;
  onLogout?: () => void;
  onOpenGuide?: () => void;
  onOpenCampusInfo?: () => void;
  onOpenCommandPalette?: () => void;
  hasUnseenWhatsNew?: boolean;
}

const NavbarNotifications: React.FC<{
  unreadCount: number;
  notifications: CampusNotification[];
  onMarkAllAsRead: () => void;
  onMarkAsRead: (id: string) => void;
  onSelectNotificationItem?: (itemId?: string, type?: string, claimId?: string) => void;
}> = ({ unreadCount, notifications, onMarkAllAsRead, onMarkAsRead, onSelectNotificationItem }) => {
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const bellButtonRef = useRef<HTMLButtonElement>(null);
  const closeNotifDropdown = useCallback(() => setIsNotifOpen(false), []);

  return (
    <div className="relative">
      <button
        ref={bellButtonRef}
        type="button"
        onClick={() => setIsNotifOpen((prev) => !prev)}
        className="relative p-2 bg-white dark:bg-[#1E1C18] text-[#4A443C] dark:text-[#CEC7BB] hover:text-[var(--color-accent-ink)] rounded-[10px] border border-[#857C70] dark:border-[#787065] transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center btn-campus"
        title="Campus Notifications"
        aria-label={`Campus Notifications (${unreadCount} unread)`}
        aria-expanded={isNotifOpen}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-[#E8A317] text-[#1F1B16] text-xs font-bold font-sans min-w-[20px] h-5 px-1 rounded-full flex items-center justify-center shadow-xs">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      <NotificationDropdown
        isOpen={isNotifOpen}
        onClose={closeNotifDropdown}
        triggerRef={bellButtonRef}
        notifications={notifications}
        onMarkAllAsRead={onMarkAllAsRead}
        onMarkAsRead={onMarkAsRead}
        onSelectItem={(itemId, type, claimId) => onSelectNotificationItem?.(itemId, type, claimId)}
      />
    </div>
  );
};

const THEME_OPTIONS: ReadonlyArray<{ mode: ThemeMode; label: string; icon: React.ReactNode }> = [
  { mode: 'system', label: 'System', icon: <Monitor className="w-3.5 h-3.5" /> },
  { mode: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" /> },
  { mode: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" /> },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  isOnline,
  lowDataMode,
  setLowDataMode,
  onOpenReportModal,
  savedDraftCount,
  currentUser,
  pendingClaimsCount,
  notifications = [],
  onMarkAllAsRead = () => {},
  onMarkAsRead = () => {},
  onSelectNotificationItem,
  themeMode = 'system',
  onSetThemeMode,
  isDarkMode = false,
  onToggleDarkMode,
  onLogout,
  onOpenGuide,
  onOpenCampusInfo,
  onOpenCommandPalette,
  hasUnseenWhatsNew = false,
}) => {
  const [isOverflowOpen, setIsOverflowOpen] = useState(false);
  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false);
  const overflowBtnRef = useRef<HTMLButtonElement>(null);
  const overflowPanelRef = useRef<HTMLDivElement>(null);
  const themeBtnRef = useRef<HTMLButtonElement>(null);
  const themePanelRef = useRef<HTMLDivElement>(null);

  const isAdmin = Boolean(currentUser?.role === 'admin' || currentUser?.isAdmin);
  const isSecurity = currentUser?.role === 'security';
  const canAccessAdmin = isAdmin || isSecurity;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const closeOverflow = useCallback((restoreFocus = false) => {
    setIsOverflowOpen(false);
    if (restoreFocus) overflowBtnRef.current?.focus();
  }, []);

  const closeThemeMenu = useCallback((restoreFocus = false) => {
    setIsThemeMenuOpen(false);
    if (restoreFocus) themeBtnRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!isOverflowOpen) return;
    const onPointer = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (overflowBtnRef.current?.contains(target) || overflowPanelRef.current?.contains(target)) return;
      closeOverflow(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeOverflow(true);
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('touchstart', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('touchstart', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOverflowOpen, closeOverflow]);

  useEffect(() => {
    if (!isThemeMenuOpen) return;
    const onPointer = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (themeBtnRef.current?.contains(target) || themePanelRef.current?.contains(target)) return;
      closeThemeMenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeThemeMenu(true);
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('touchstart', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('touchstart', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [isThemeMenuOpen, closeThemeMenu]);

  const applyTheme = (mode: ThemeMode) => {
    if (onSetThemeMode) {
      onSetThemeMode(mode);
    } else if (onToggleDarkMode && ((mode === 'dark') !== isDarkMode)) {
      onToggleDarkMode();
    }
  };

  return (
    <header className="no-print sticky top-0 z-30 bg-[#FAF6EF]/95 dark:bg-[#141311]/95 backdrop-blur-sm border-b border-[#C4BBAF] dark:border-[#3E3931] text-[#1F1B16] dark:text-[#F5F1EA] shadow-[0_1px_0_rgba(31,27,22,0.03),0_8px_24px_rgba(31,27,22,0.04)] transition-colors">
      {/* Compact single primary row (52px mobile / 60px desktop, never wraps) */}
      <div className="max-w-7xl mx-auto px-3 sm:px-4 h-[52px] sm:h-[60px] flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => runWithViewTransition(() => setActiveTab('feed'))}
            className="flex items-center gap-2 min-h-[44px] text-left cursor-pointer rounded-[8px] pr-1"
            aria-label="NileFound Campus Board home"
          >
            <BrandStampMark />
            <span className="font-serif font-bold text-lg sm:text-xl leading-none tracking-tight text-[#1F1B16] dark:text-[#F5F1EA] whitespace-nowrap">
              NileFound
            </span>
          </button>
          <span className="hidden md:inline bg-[#F5EFE4] dark:bg-[#28241F] text-[#4A443C] dark:text-[#CEC7BB] border border-[#857C70] dark:border-[#787065] text-xs font-sans font-medium px-2 py-0.5 rounded-[10px] tracking-wide whitespace-nowrap">
            Campus Board
          </span>
          <span className="hidden xl:inline text-sm text-[#5C554C] dark:text-[#A8A095] border-l border-[#C4BBAF] dark:border-[#3E3931] pl-3 whitespace-nowrap">
            Nile University of Nigeria
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="hidden md:inline-flex items-center gap-2 px-3 min-h-[44px] rounded-[10px] border border-[#857C70] dark:border-[#787065] bg-white dark:bg-[#1E1C18] hover:border-[var(--color-accent-ink)] text-xs font-medium text-[#4A443C] dark:text-[#CEC7BB] cursor-pointer btn-campus"
              aria-label="Open quick jump palette"
              title="Quick jump (Ctrl/Cmd+K)"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Quick jump</span>
              <kbd className="font-sans text-xs px-1.5 py-0.5 rounded bg-[#FAF6EF] dark:bg-[#141311] border border-[#C4BBAF] dark:border-[#3E3931]">
                ⌘K
              </kbd>
            </button>
          )}

          {onOpenGuide && (
            <button
              type="button"
              onClick={onOpenGuide}
              className="hidden sm:flex relative p-2.5 bg-white dark:bg-[#1E1C18] text-[#4A443C] dark:text-[#CEC7BB] hover:text-[var(--color-accent-ink)] rounded-[10px] border border-[#857C70] dark:border-[#787065] transition-colors cursor-pointer min-h-[44px] min-w-[44px] items-center justify-center btn-campus"
              title="How to use NileFound & What's New"
              aria-label="How to use NileFound and What's New"
            >
              <HelpCircle className="w-4 h-4" />
              {hasUnseenWhatsNew && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#E8A317] ring-2 ring-[#FAF6EF] dark:ring-[#141311]" />
              )}
            </button>
          )}

          {(onSetThemeMode || onToggleDarkMode) && (
            <div className="relative hidden sm:block">
              <button
                ref={themeBtnRef}
                type="button"
                onClick={() => setIsThemeMenuOpen((prev) => !prev)}
                className="p-2.5 bg-white dark:bg-[#1E1C18] text-[#4A443C] dark:text-[#CEC7BB] hover:text-[var(--color-accent-ink)] rounded-[10px] border border-[#857C70] dark:border-[#787065] transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center btn-campus"
                title={`Theme: ${themeMode}`}
                aria-label={`Appearance settings (current: ${themeMode})`}
                aria-expanded={isThemeMenuOpen}
              >
                {themeMode === 'system' ? (
                  <Monitor className="w-4 h-4" />
                ) : isDarkMode ? (
                  <Sun className="w-4 h-4 text-[#F0B336]" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>
              {isThemeMenuOpen && (
                <div
                  ref={themePanelRef}
                  role="region"
                  aria-label="Theme options"
                  className="dropdown-origin-tr absolute right-0 top-full mt-2 w-44 rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] shadow-lg p-1.5 z-50 space-y-0.5"
                >
                  {THEME_OPTIONS.map((opt) => (
                    <button
                      key={opt.mode}
                      type="button"
                      aria-pressed={themeMode === opt.mode}
                      onClick={() => {
                        applyTheme(opt.mode);
                        closeThemeMenu(true);
                      }}
                      className={`w-full min-h-[44px] px-3 rounded-[8px] flex items-center gap-2 text-sm font-medium cursor-pointer transition-colors ${
                        themeMode === opt.mode
                          ? 'bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[var(--color-accent-ink)] font-semibold'
                          : 'text-[#1F1B16] dark:text-[#F5F1EA] hover:bg-[#FAF6EF] dark:hover:bg-[#28241F]'
                      }`}
                    >
                      {opt.icon}
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {currentUser && (
            <NavbarNotifications
              unreadCount={unreadCount}
              notifications={notifications}
              onMarkAllAsRead={onMarkAllAsRead}
              onMarkAsRead={onMarkAsRead}
              onSelectNotificationItem={onSelectNotificationItem}
            />
          )}

          <button
            type="button"
            onClick={() => setLowDataMode(!lowDataMode)}
            aria-pressed={lowDataMode}
            aria-label={`Low-Data mode: ${lowDataMode ? 'ON' : 'OFF'}`}
            className={`hidden sm:flex items-center gap-1.5 px-2.5 lg:px-3 py-2 rounded-[10px] text-sm font-medium border transition-colors cursor-pointer min-h-[44px] min-w-[44px] justify-center btn-campus ${
              lowDataMode
                ? 'bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[var(--color-accent-ink)] border-[#0F6E6E]/50'
                : 'bg-white dark:bg-[#1E1C18] text-[#4A443C] dark:text-[#CEC7BB] border-[#857C70] dark:border-[#787065] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA]'
            }`}
            title="Saves mobile data by hiding photos"
          >
            <Zap className="w-4 h-4 text-[var(--color-accent-ink)] shrink-0" />
            <span className="hidden xl:inline">Low-Data:</span>
            <span>{lowDataMode ? 'ON' : 'OFF'}</span>
          </button>

          <div className="hidden lg:flex items-center text-sm text-[#5C554C] dark:text-[#A8A095]">
            {isOnline ? (
              <span className="flex items-center gap-1.5 text-[#4A443C] dark:text-[#CEC7BB]" title="Connected to campus network">
                <span className="w-2 h-2 rounded-full bg-[#2F7D4F]" />
                <span>Online</span>
              </span>
            ) : (
              <span className="flex items-center gap-1 text-[#7A5000] dark:text-[#F9CF7C] font-medium" title="Offline - drafts saved locally">
                <WifiOff className="w-4 h-4" />
                <span>Offline</span>
              </span>
            )}
          </div>

          {!currentUser ? (
            <button
              type="button"
              onClick={() => runWithViewTransition(() => setActiveTab('login'))}
              className="flex items-center gap-1.5 bg-white dark:bg-[#1E1C18] hover:bg-[#F5EFE4] dark:hover:bg-[#28241F] text-[#1F1B16] dark:text-[#F5F1EA] px-3 sm:px-3.5 py-2 rounded-[10px] text-sm font-medium border border-[#857C70] dark:border-[#787065] transition-colors min-h-[44px] cursor-pointer btn-campus whitespace-nowrap"
            >
              <UserIcon className="w-4 h-4 text-[#4A443C] dark:text-[#CEC7BB]" />
              <span>Sign In</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => runWithViewTransition(() => setActiveTab(canAccessAdmin ? 'admin' : 'activity'))}
                className="flex items-center gap-2 bg-white dark:bg-[#1E1C18] hover:bg-[#F5EFE4] dark:hover:bg-[#28241F] text-[#1F1B16] dark:text-[#F5F1EA] px-2 sm:px-3 py-1.5 rounded-[10px] text-sm font-medium border border-[#857C70] dark:border-[#787065] transition-colors min-h-[44px] min-w-[44px] justify-center cursor-pointer btn-campus"
                title={canAccessAdmin ? 'Open Operations Desk' : 'View My Activity'}
                aria-label={canAccessAdmin ? `Account ${currentUser.name} — Open Operations Desk` : `Account ${currentUser.name} — View My Activity`}
              >
                <span className="w-6 h-6 rounded-full bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[var(--color-accent-ink)] font-bold flex items-center justify-center text-xs border border-[#0F6E6E]/25">
                  {currentUser.name.charAt(0).toUpperCase()}
                </span>
                <span className="max-w-[96px] truncate hidden md:inline">{currentUser.name}</span>
                {(isAdmin || isSecurity || currentUser.role === 'staff') && (
                  <span
                    className={`text-xs font-bold px-1.5 py-0.5 rounded-[10px] border hidden md:inline ${
                      currentUser.role === 'staff'
                        ? 'bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C] border-[#E8A317]/35'
                        : 'bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[var(--color-accent-ink)] border-[#0F6E6E]/30'
                    }`}
                  >
                    {isAdmin ? 'Admin' : isSecurity ? 'Security' : 'Staff'}
                  </span>
                )}
              </button>

              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="hidden sm:flex items-center gap-1.5 bg-white dark:bg-[#1E1C18] hover:bg-[#FDF2F2] dark:hover:bg-[#2B0E0E] text-[#4A443C] hover:text-[#9B1C1C] dark:text-[#CEC7BB] dark:hover:text-[#F87171] px-2.5 lg:px-3 py-2 rounded-[10px] text-sm font-medium border border-[#857C70] dark:border-[#787065] hover:border-[#F87171]/50 transition-colors min-h-[44px] min-w-[44px] justify-center cursor-pointer btn-campus"
                  title="Sign out of your account"
                  aria-label="Log Out"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden lg:inline">Log Out</span>
                </button>
              )}
            </div>
          )}

          {/* Mobile overflow actions button (keeps top row <=52px and single-line on 320px) */}
          <div className="relative sm:hidden">
            <button
              ref={overflowBtnRef}
              type="button"
              onClick={() => setIsOverflowOpen((prev) => !prev)}
              aria-expanded={isOverflowOpen}
              aria-label="More options"
              className="relative p-2 bg-white dark:bg-[#1E1C18] text-[#4A443C] dark:text-[#CEC7BB] rounded-[10px] border border-[#857C70] dark:border-[#787065] min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer btn-campus"
            >
              <MoreVertical className="w-4 h-4" />
              {hasUnseenWhatsNew && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#E8A317]" />
              )}
            </button>

            {isOverflowOpen && (
              <div
                ref={overflowPanelRef}
                role="region"
                aria-label="Quick settings and options"
                className="dropdown-origin-tr fixed right-3 top-[58px] w-64 max-w-[calc(100vw-24px)] rounded-[12px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] shadow-xl p-2 z-50 space-y-2"
              >
                {!isOnline && (
                  <div className="px-2.5 py-1.5 rounded-[8px] bg-[#FEF7E9] dark:bg-[#2B210A] text-[#7A5000] dark:text-[#F9CF7C] text-xs font-medium flex items-center gap-2">
                    <WifiOff className="w-3.5 h-3.5 shrink-0" />
                    <span>Offline — drafts saved locally</span>
                  </div>
                )}

                <div className="px-1.5 space-y-1">
                  <p className="text-xs font-semibold text-[#5C554C] dark:text-[#A8A095] px-1">Theme</p>
                  <div className="grid grid-cols-3 gap-1 bg-[#FAF6EF] dark:bg-[#141311] p-1 rounded-[10px] border border-[#C4BBAF] dark:border-[#3E3931]">
                    {THEME_OPTIONS.map((opt) => (
                      <button
                        key={opt.mode}
                        type="button"
                        aria-pressed={themeMode === opt.mode}
                        onClick={() => applyTheme(opt.mode)}
                        className={`min-h-[40px] rounded-[8px] text-xs font-medium flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                          themeMode === opt.mode
                            ? 'bg-white dark:bg-[#1E1C18] text-[var(--color-accent-ink)] border border-[#0F6E6E]/40 font-semibold'
                            : 'text-[#4A443C] dark:text-[#CEC7BB]'
                        }`}
                      >
                        {opt.icon}
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border-t border-[#C4BBAF]/60 dark:border-[#3E3931] pt-1 space-y-0.5">
                  <button
                    type="button"
                    aria-pressed={lowDataMode}
                    onClick={() => {
                      setLowDataMode(!lowDataMode);
                      closeOverflow(false);
                    }}
                    className="w-full min-h-[44px] px-2.5 rounded-[8px] flex items-center justify-between gap-2 text-sm text-[#1F1B16] dark:text-[#F5F1EA] hover:bg-[#FAF6EF] dark:hover:bg-[#28241F] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Zap className="w-4 h-4 text-[var(--color-accent-ink)]" />
                      <span>Low-Data Mode</span>
                    </span>
                    <span className="text-xs font-semibold text-[var(--color-accent-ink)]">
                      {lowDataMode ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  {onOpenCommandPalette && (
                    <button
                      type="button"
                      onClick={() => {
                        closeOverflow(false);
                        onOpenCommandPalette();
                      }}
                      className="w-full min-h-[44px] px-2.5 rounded-[8px] flex items-center gap-2 text-sm text-[#1F1B16] dark:text-[#F5F1EA] hover:bg-[#FAF6EF] dark:hover:bg-[#28241F] cursor-pointer"
                    >
                      <Search className="w-4 h-4 text-[#5C554C] dark:text-[#A8A095]" />
                      <span>Quick Jump</span>
                    </button>
                  )}

                  {onOpenCampusInfo && (
                    <button
                      type="button"
                      onClick={() => {
                        closeOverflow(false);
                        onOpenCampusInfo();
                      }}
                      className="w-full min-h-[44px] px-2.5 rounded-[8px] flex items-center gap-2 text-sm text-[#1F1B16] dark:text-[#F5F1EA] hover:bg-[#FAF6EF] dark:hover:bg-[#28241F] cursor-pointer"
                    >
                      <Building2 className="w-4 h-4 text-[#5C554C] dark:text-[#A8A095]" />
                      <span>Campus Desks &amp; Info</span>
                    </button>
                  )}

                  {onOpenGuide && (
                    <button
                      type="button"
                      onClick={() => {
                        closeOverflow(false);
                        onOpenGuide();
                      }}
                      className="w-full min-h-[44px] px-2.5 rounded-[8px] flex items-center justify-between gap-2 text-sm text-[#1F1B16] dark:text-[#F5F1EA] hover:bg-[#FAF6EF] dark:hover:bg-[#28241F] cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <HelpCircle className="w-4 h-4 text-[#5C554C] dark:text-[#A8A095]" />
                        <span>Guide &amp; What&apos;s New</span>
                      </span>
                      {hasUnseenWhatsNew && (
                        <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full bg-[#E8A317] text-[#1F1B16]">
                          New
                        </span>
                      )}
                    </button>
                  )}

                  {currentUser && onLogout && (
                    <button
                      type="button"
                      onClick={() => {
                        closeOverflow(false);
                        onLogout();
                      }}
                      className="w-full min-h-[44px] px-2.5 rounded-[8px] flex items-center gap-2 text-sm text-[#9B1C1C] dark:text-[#F87171] hover:bg-[#FDF2F2] dark:hover:bg-[#2B0E0E] cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Log Out</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenReportModal}
            className="hidden sm:inline-flex items-center gap-2 bg-[#0F6E6E] hover:bg-[#0C5656] text-white font-medium text-sm px-4 py-2 rounded-[10px] shadow-xs transition-colors min-h-[44px] cursor-pointer btn-campus active:scale-98 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Report Item</span>
            {savedDraftCount > 0 && (
              <span className="bg-[#0C5656] text-white text-xs px-1.5 py-0.5 rounded font-sans font-medium">
                1 draft
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Single compact primary nav row (44px) */}
      <nav aria-label="Primary navigation" className="max-w-7xl mx-auto px-3 sm:px-4 h-11 flex gap-4 sm:gap-5 overflow-x-auto text-sm border-t border-[#C4BBAF]/80 dark:border-[#3E3931]">
        <button
          type="button"
          onClick={() => runWithViewTransition(() => setActiveTab('feed'))}
          aria-current={activeTab === 'feed' ? 'page' : undefined}
          className={`relative flex items-center gap-1.5 font-medium whitespace-nowrap transition-colors min-h-[44px] cursor-pointer ${
            activeTab === 'feed'
              ? 'text-[var(--color-accent-ink)] font-bold'
              : 'text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA]'
          }`}
        >
          <Search className="w-4 h-4 shrink-0" />
          <span>Campus Feed</span>
          {activeTab === 'feed' && (
            <span aria-hidden="true" className="nav-active-indicator absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-[#0F6E6E] dark:bg-[#3BB5B5]" />
          )}
        </button>

        {currentUser && (
          <button
            type="button"
            onClick={() => runWithViewTransition(() => setActiveTab('activity'))}
            aria-current={activeTab === 'activity' ? 'page' : undefined}
            className={`relative flex items-center gap-1.5 font-medium whitespace-nowrap transition-colors min-h-[44px] cursor-pointer ${
              activeTab === 'activity'
                ? 'text-[var(--color-accent-ink)] font-bold'
                : 'text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA]'
            }`}
          >
            <ClipboardList className="w-4 h-4 shrink-0" />
            <span>My Activity</span>
            {activeTab === 'activity' && (
              <span aria-hidden="true" className="nav-active-indicator absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-[#0F6E6E] dark:bg-[#3BB5B5]" />
            )}
          </button>
        )}

        {canAccessAdmin && (
          <button
            type="button"
            onClick={() => runWithViewTransition(() => setActiveTab('admin'))}
            aria-current={activeTab === 'admin' ? 'page' : undefined}
            className={`relative flex items-center gap-1.5 font-medium whitespace-nowrap transition-colors min-h-[44px] cursor-pointer ${
              activeTab === 'admin'
                ? 'text-[var(--color-accent-ink)] font-bold'
                : 'text-[#4A443C] dark:text-[#CEC7BB] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA]'
            }`}
          >
            <KeyRound className="w-4 h-4 text-[var(--color-accent-ink)] shrink-0" />
            <span>Operations Desk</span>
            {pendingClaimsCount > 0 && (
              <span className="bg-[#E8A317] text-[#1F1B16] font-sans text-xs px-2 py-0.5 rounded-full font-bold ml-0.5">
                {pendingClaimsCount}
              </span>
            )}
            {activeTab === 'admin' && (
              <span aria-hidden="true" className="nav-active-indicator absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-[#0F6E6E] dark:bg-[#3BB5B5]" />
            )}
          </button>
        )}
      </nav>
    </header>
  );
};
