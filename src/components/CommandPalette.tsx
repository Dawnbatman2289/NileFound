/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Lightweight native <dialog> Cmd/Ctrl+K command palette for fast keyboard navigation.
 */

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Building2,
  ClipboardList,
  Compass,
  KeyRound,
  Monitor,
  Moon,
  Plus,
  Search,
  Shield,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import type { ThemeMode } from '../types/index.ts';
import { shouldCloseBackdropClick } from '../utils/modalFocus.ts';

interface CommandAction {
  id: string;
  label: string;
  description: string;
  group: 'Navigate' | 'Report' | 'Preferences' | 'Help';
  keywords: string;
  icon: React.ReactNode;
  active?: boolean;
  onSelect: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  canAccessAdmin: boolean;
  isSignedIn: boolean;
  themeMode: ThemeMode;
  lowDataMode: boolean;
  onGoFeed: () => void;
  onGoActivity: () => void;
  onGoAdmin: () => void;
  onReportLost: () => void;
  onReportFound: () => void;
  onSetThemeMode: (mode: ThemeMode) => void;
  onToggleLowData: () => void;
  onOpenCampusInfo: () => void;
  onOpenGuide: () => void;
  onOpenPrivacy: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  canAccessAdmin,
  isSignedIn,
  themeMode,
  lowDataMode,
  onGoFeed,
  onGoActivity,
  onGoAdmin,
  onReportLost,
  onReportFound,
  onSetThemeMode,
  onToggleLowData,
  onOpenCampusInfo,
  onOpenGuide,
  onOpenPrivacy,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      setQuery('');
      setActiveIndex(0);
      dialog.showModal();
      window.setTimeout(() => inputRef.current?.focus(), 0);
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [isOpen]);

  const actions = useMemo<CommandAction[]>(() => {
    const list: CommandAction[] = [
      {
        id: 'go-feed',
        label: 'Campus Feed',
        description: 'Browse all lost and found notices',
        group: 'Navigate',
        keywords: 'home browse search feed notices',
        icon: <Search className="w-4 h-4" />,
        onSelect: onGoFeed,
      },
      ...(isSignedIn
        ? [
            {
              id: 'go-activity',
              label: 'My Activity',
              description: 'Manage your reports, claims, and chats',
              group: 'Navigate' as const,
              keywords: 'reports claims chats tickets activity',
              icon: <ClipboardList className="w-4 h-4" />,
              onSelect: onGoActivity,
            },
          ]
        : []),
      ...(canAccessAdmin
        ? [
            {
              id: 'go-admin',
              label: 'Operations Desk',
              description: 'Review custody items, claims, and logs',
              group: 'Navigate' as const,
              keywords: 'admin security officer desk custody claims',
              icon: <KeyRound className="w-4 h-4" />,
              onSelect: onGoAdmin,
            },
          ]
        : []),
      {
        id: 'report-lost',
        label: 'Report Lost Item',
        description: 'Post a missing item notice on campus',
        group: 'Report',
        keywords: 'new lost missing report post',
        icon: <Plus className="w-4 h-4 text-[#7A5000] dark:text-[#F9CF7C]" />,
        onSelect: onReportLost,
      },
      {
        id: 'report-found',
        label: 'Report Found Item',
        description: 'Post an item you found for its owner',
        group: 'Report',
        keywords: 'new found report post desk',
        icon: <Plus className="w-4 h-4 text-[#1B5633] dark:text-[#75CE9A]" />,
        onSelect: onReportFound,
      },
      {
        id: 'theme-system',
        label: 'Theme: Follow System',
        description: 'Match your device appearance automatically',
        group: 'Preferences',
        keywords: 'theme dark light system auto appearance',
        icon: <Monitor className="w-4 h-4" />,
        active: themeMode === 'system',
        onSelect: () => onSetThemeMode('system'),
      },
      {
        id: 'theme-light',
        label: 'Theme: Light',
        description: 'Warm paper notice board theme',
        group: 'Preferences',
        keywords: 'theme light paper bright appearance',
        icon: <Sun className="w-4 h-4" />,
        active: themeMode === 'light',
        onSelect: () => onSetThemeMode('light'),
      },
      {
        id: 'theme-dark',
        label: 'Theme: Dark',
        description: 'High-contrast charcoal night theme',
        group: 'Preferences',
        keywords: 'theme dark night appearance',
        icon: <Moon className="w-4 h-4" />,
        active: themeMode === 'dark',
        onSelect: () => onSetThemeMode('dark'),
      },
      {
        id: 'toggle-low-data',
        label: lowDataMode ? 'Turn Off Low-Data Mode' : 'Turn On Low-Data Mode',
        description: lowDataMode ? 'Show feed photos again' : 'Hide photos to save mobile data',
        group: 'Preferences',
        keywords: 'data photos bandwidth saver low',
        icon: <Zap className="w-4 h-4" />,
        active: lowDataMode,
        onSelect: onToggleLowData,
      },
      {
        id: 'campus-info',
        label: 'Campus Desks & Pickup Checklist',
        description: 'Main Gate, Student Affairs, Library & Faculty desks',
        group: 'Help',
        keywords: 'desk office hours pickup checklist locations',
        icon: <Building2 className="w-4 h-4" />,
        onSelect: onOpenCampusInfo,
      },
      {
        id: 'guide',
        label: "How to Use & What's New",
        description: 'Quick guide and latest improvements',
        group: 'Help',
        keywords: 'help guide tutorial whats new',
        icon: <Compass className="w-4 h-4" />,
        onSelect: onOpenGuide,
      },
      {
        id: 'privacy',
        label: 'Privacy & Data Practices',
        description: 'How NileFound protects student details',
        group: 'Help',
        keywords: 'privacy security delete retention',
        icon: <Shield className="w-4 h-4" />,
        onSelect: onOpenPrivacy,
      },
    ];
    return list;
  }, [
    isSignedIn,
    canAccessAdmin,
    themeMode,
    lowDataMode,
    onGoFeed,
    onGoActivity,
    onGoAdmin,
    onReportLost,
    onReportFound,
    onSetThemeMode,
    onToggleLowData,
    onOpenCampusInfo,
    onOpenGuide,
    onOpenPrivacy,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.keywords.includes(q) ||
        a.group.toLowerCase().includes(q)
    );
  }, [actions, query]);

  const safeActiveIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  const runAction = (action: CommandAction | undefined) => {
    if (!action) return;
    dialogRef.current?.close();
    action.onSelect();
  };

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          dialogRef.current?.close();
        }
      }}
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === dialogRef.current;
      }}
      onClick={(e) => {
        const shouldClose = shouldCloseBackdropClick(e, pointerDownOnBackdropRef.current);
        pointerDownOnBackdropRef.current = false;
        if (shouldClose) dialogRef.current?.close();
      }}
      className="m-auto mt-[10vh] w-[min(94vw,520px)] max-h-[75dvh] rounded-[14px] border border-[#C4BBAF] dark:border-[#3E3931] bg-white dark:bg-[#1E1C18] text-[#1F1B16] dark:text-[#F5F1EA] p-0 shadow-2xl overflow-hidden"
    >
      <div onClick={(e) => e.stopPropagation()} className="flex flex-col max-h-[75dvh]">
        <h2 id={titleId} className="sr-only">Quick jump command palette</h2>
        <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#141311] focus-within:ring-2 focus-within:ring-inset focus-within:ring-[#0F6E6E] dark:focus-within:ring-[#3BB5B5]">
          <Search className="w-4 h-4 text-[#5C554C] dark:text-[#A8A095] shrink-0" />
          <label htmlFor="command-palette-input" className="sr-only">Jump to page or action</label>
          <input
            ref={inputRef}
            id="command-palette-input"
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-listbox"
            aria-activedescendant={filtered[safeActiveIndex] ? `cmd-opt-${filtered[safeActiveIndex].id}` : undefined}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((prev) => (filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                runAction(filtered[safeActiveIndex]);
              }
            }}
            placeholder="Jump to a screen, report an item, or change theme…"
            autoComplete="off"
            spellCheck={false}
            className="flex-1 min-w-0 bg-transparent border-0 text-base sm:text-sm py-1.5 text-[#1F1B16] dark:text-[#F5F1EA] placeholder:text-[#5C554C] dark:placeholder:text-[#A8A095] focus:outline-none focus:shadow-none"
          />
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close quick jump"
            className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-[8px] text-[#5C554C] dark:text-[#A8A095] hover:text-[#1F1B16] dark:hover:text-[#F5F1EA] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          id="command-palette-listbox"
          className="flex-1 overflow-y-auto p-2 space-y-0.5"
          role="listbox"
          aria-label="Quick actions"
        >
          {filtered.length === 0 ? (
            <p className="py-8 px-4 text-center text-sm text-[#5C554C] dark:text-[#A8A095]">
              No matching commands for &ldquo;{query}&rdquo;.
            </p>
          ) : (
            filtered.map((action, idx) => {
              const isSelected = idx === safeActiveIndex;
              return (
                <button
                  key={action.id}
                  id={`cmd-opt-${action.id}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => runAction(action)}
                  className={`w-full text-left px-3 py-2.5 min-h-[44px] rounded-[10px] flex items-center gap-3 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#E7F3F3] dark:bg-[#0D2D2D] text-[#0F6E6E] dark:text-[#3BB5B5]'
                      : 'text-[#1F1B16] dark:text-[#F5F1EA] hover:bg-[#FAF6EF] dark:hover:bg-[#28241F]'
                  }`}
                >
                  <span className="shrink-0 opacity-90">{action.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold truncate">{action.label}</span>
                    <span className="block text-xs text-[#5C554C] dark:text-[#A8A095] truncate">
                      {action.description}
                    </span>
                  </span>
                  {action.active && (
                    <span className="shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full bg-[#0F6E6E] text-white">
                      On
                    </span>
                  )}
                  <span className="hidden sm:inline shrink-0 text-xs text-[#5C554C] dark:text-[#A8A095]">
                    {action.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[#C4BBAF] dark:border-[#3E3931] bg-[#FAF6EF] dark:bg-[#141311] text-xs text-[#5C554C] dark:text-[#A8A095] flex items-center justify-between gap-2">
          <span>Use ↑↓ and Enter to jump</span>
          <span>Esc to close</span>
        </div>
      </div>
    </dialog>
  );
};
