/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NileFound - Root application shell composing AppProvider, Navbar, routes, and modals.
 */

import React from 'react';
import { Navbar } from './components/Navbar.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AppProvider, useAppContext } from './providers/AppContext.tsx';
import { AppStatusBanners, AppRoutes } from './routes/AppRoutes.tsx';
import { AppModals } from './routes/AppModals.tsx';
import { PILOT_FEEDBACK_URL } from './config/whatsNew.ts';

const AppShell: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    isOnline,
    lowDataMode,
    setLowDataMode,
    themeMode,
    setThemeMode,
    isDarkMode,
    toggleDarkMode,
    savedDraftCount,
    pendingClaimsCount,
    authSession,
    notifState,
    openReportModal,
    handleSetDemoMode,
    handleAppLogout,
    handleSelectNotificationItem,
    setIsPrivacyModalOpen,
    setIsCampusInfoOpen,
    setIsCommandPaletteOpen,
    openGuideModal,
    hasUnseenWhatsNew,
  } = useAppContext();

  return (
    <div className="min-h-screen bg-[var(--color-paper)] text-[var(--color-ink)] flex flex-col font-sans selection:bg-[#0F6E6E] selection:text-white transition-colors duration-150">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2.5 focus:min-h-[44px] focus:inline-flex focus:items-center focus:rounded-[10px] focus:bg-[#0F6E6E] focus:text-white focus:text-sm focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isOnline={isOnline}
        lowDataMode={lowDataMode}
        setLowDataMode={setLowDataMode}
        isDemoMode={authSession.isDemoMode}
        setIsDemoMode={handleSetDemoMode}
        onOpenReportModal={() => openReportModal(null)}
        savedDraftCount={savedDraftCount}
        currentUser={authSession.currentUser}
        pendingClaimsCount={pendingClaimsCount}
        notifications={notifState.notifications}
        onMarkAllAsRead={notifState.markAllAsRead}
        onMarkAsRead={notifState.markAsRead}
        onSelectNotificationItem={handleSelectNotificationItem}
        themeMode={themeMode}
        onSetThemeMode={setThemeMode}
        isDarkMode={isDarkMode}
        onToggleDarkMode={toggleDarkMode}
        onLogout={handleAppLogout}
        onOpenGuide={() => openGuideModal()}
        onOpenCampusInfo={() => setIsCampusInfoOpen(true)}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        hasUnseenWhatsNew={hasUnseenWhatsNew}
      />

      <AppStatusBanners />
      <AppRoutes />
      <AppModals />

      <footer className="no-print bg-transparent border-t border-[#C4BBAF] dark:border-[#3E3931] mt-16 py-8 px-4 text-sm text-[#5C554C] dark:text-[#A8A095]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <span className="font-serif font-bold text-sm text-[#1F1B16] dark:text-[#F5F1EA] tracking-tight">NileFound</span>
            <span aria-hidden="true">•</span>
            <span>Nile University of Nigeria, Abuja</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm">
            <button
              type="button"
              onClick={() => setIsCampusInfoOpen(true)}
              className="text-[var(--color-accent-ink)] hover:underline font-medium min-h-[44px] cursor-pointer"
            >
              Campus Desks
            </button>
            <span aria-hidden="true">•</span>
            <button
              type="button"
              onClick={() => setIsPrivacyModalOpen(true)}
              className="text-[var(--color-accent-ink)] hover:underline font-medium min-h-[44px] cursor-pointer"
            >
              Built with privacy in mind
            </button>
            <span aria-hidden="true">•</span>
            <a
              href={PILOT_FEEDBACK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--color-accent-ink)] hover:underline font-medium inline-flex items-center min-h-[44px]"
            >
              Send Feedback
            </a>
            <span aria-hidden="true">•</span>
            <span>Student notice board</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
