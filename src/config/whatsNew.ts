/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * First-time user onboarding guide & versioned "What's New" release notes.
 * To announce future features to returning users, add a new release at the top of
 * RELEASE_NOTES and bump CURRENT_RELEASE_VERSION.
 */

export const ONBOARDING_SEEN_KEY = 'nilefound_onboarding_seen_v1';
export const RELEASE_SEEN_KEY = 'nilefound_seen_release_v1';

const DEFAULT_FEEDBACK_URL =
  'https://github.com/Dawnbatman2289/NileFound/issues/new?title=%5BPilot+Feedback%5D+';

/** Validates an optional feedback URL so only https:// links are ever exposed in the UI. */
export function resolveSafeFeedbackUrl(raw?: string | null): string {
  const candidate = (raw ?? '').trim();
  if (!candidate) return DEFAULT_FEEDBACK_URL;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:' ? parsed.toString() : DEFAULT_FEEDBACK_URL;
  } catch {
    return DEFAULT_FEEDBACK_URL;
  }
}

/** Bump this string whenever you add a new entry to RELEASE_NOTES. */
export const CURRENT_RELEASE_VERSION = '2027.01.1';

/** Set VITE_FEEDBACK_URL in .env to point to a Google Form; falls back to GitHub Issues. */
export const PILOT_FEEDBACK_URL = resolveSafeFeedbackUrl(
  import.meta.env?.VITE_FEEDBACK_URL as string | undefined
);

export interface OnboardingStep {
  step: number;
  title: string;
  description: string;
  tip: string;
}

export interface ReleaseFeatureItem {
  title: string;
  badge: 'New' | 'Improved' | 'Security';
  summary: string;
  howToUse: string;
}

export interface ReleaseNote {
  version: string;
  date: string;
  headline: string;
  items: ReleaseFeatureItem[];
}

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    step: 1,
    title: 'Report Lost or Found Items',
    description:
      'Tap "Report Item" to post what you lost or found on campus. Attach up to 3 compressed photos (never photos of Student IDs) and pick the exact Nile University building.',
    tip: 'For found items, add a secret verification question only the real owner can answer.',
  },
  {
    step: 2,
    title: 'Claim, Verify & Track in My Activity',
    description:
      'Spot your missing item? Tap "Claim Item" and answer the verification question. Use the "My Activity" tab to edit open reports, withdraw a pending claim, or check claim status.',
    tip: 'Made a mistake on a pending claim? You can withdraw it and re-claim cleanly.',
  },
  {
    step: 3,
    title: 'Safe Campus Handover & WhatsApp Sharing',
    description:
      'Once a claim is active or approved, coordinate pickup in the private Handover Chat or at Campus Security / Student Affairs. Share any item link directly to campus WhatsApp groups.',
    tip: 'Shared links show a privacy-safe preview. Full details stay locked to verified @nileuniversity.edu.ng accounts.',
  },
];

export const RELEASE_NOTES: readonly ReleaseNote[] = [
  {
    version: CURRENT_RELEASE_VERSION,
    date: 'January 2027',
    headline: 'Mobile-First Redesign, Calm Motion & Offline Resilience',
    items: [
      {
        title: 'Cleaner Mobile Layout & Bottom Sheets',
        badge: 'Improved',
        summary: 'Redesigned navigation tabs, search and filter bars, item cards, and Operations Desk actions so everything fits 360px phones cleanly without clipping or horizontal scrolling.',
        howToUse: 'Open NileFound on your phone to browse item cards right away, tap any item for a bottom-sheet view, and use light or dark mode comfortably with one thumb.',
      },
      {
        title: 'Campus Illustrations & Smooth Transitions',
        badge: 'New',
        summary: 'Added bespoke campus notice-board illustrations across the header, onboarding guide, and empty states, plus gentle view transitions that honor reduced-motion settings.',
        howToUse: 'Browse tabs or open How to Use from the menu to see the updated visual guide.',
      },
      {
        title: 'Stronger Weak-Signal & Offline Recovery',
        badge: 'Improved',
        summary: 'Dialogs and tabs now automatically retry brief mobile-data drops without blanking your screen, and Firestore uses long polling for more reliable campus Wi-Fi sync.',
        howToUse: 'Keep browsing or drafting reports on spotty campus data. If a dialog cannot load offline, your current screen stays open safely.',
      },
    ],
  },
  {
    version: '2026.12.2',
    date: 'December 2026',
    headline: 'Verified Campus Map, Faster Matching & Officer Desk Tools',
    items: [
      {
        title: 'Verified Nile University Abuja Locations',
        badge: 'Improved',
        summary: 'Unified Block A to F aliases with Niger, Volta, Nile, Limpopo, Congo, and Ubangi buildings, separated off-campus Asokoro Hostel, and added Bamboo Food Court, White Nile Hostel, and more.',
        howToUse: 'Filter or report using either official building names or familiar block codes and matches stay linked.',
      },
      {
        title: 'Expanded Item Categories',
        badge: 'New',
        summary: 'Added dedicated categories for Wallets and ATM Cards, Water Bottles, Glasses and Watches, Earbuds, and Umbrellas.',
        howToUse: 'Choose the exact category when reporting or filtering items in the campus feed.',
      },
      {
        title: 'Officer Rapid Intake & Desk Handover',
        badge: 'New',
        summary: 'Staff can now log both Found and Lost desk reports with reference codes, private shelf locations, and direct handover receipts.',
        howToUse: 'Open Operations Desk to log walk-in, phone, or WhatsApp notices and print offline QR bag tags.',
      },
      {
        title: 'Hardened Privacy & Least-Privilege Security',
        badge: 'Security',
        summary: 'Scoped Campus Security reads strictly to desk-custody records, tightened Storage URL pinning, and improved phone and email scrubbing.',
        howToUse: 'All personal contact details remain protected inside verified campus accounts and staff-only custody records.',
      },
    ],
  },
  {
    version: '2026.12.1',
    date: 'December 2026',
    headline: 'Campus Pilot Launch Pack',
    items: [
      {
        title: 'My Activity Workspace',
        badge: 'New',
        summary: 'All your reports, outgoing claims, and active handover chats in one dedicated tab.',
        howToUse: 'Open "My Activity" in the top bar to switch between My Reports, My Claims, and Active Chats.',
      },
      {
        title: 'Edit Open Reports & Withdraw Claims',
        badge: 'New',
        summary: 'Fix typos on open reports before claims arrive, or withdraw a pending claim anytime.',
        howToUse: 'In "My Activity", tap Edit on any open report or Withdraw Claim on a pending claim.',
      },
      {
        title: 'Shareable Item Links & 1-Tap WhatsApp Share',
        badge: 'New',
        summary: 'Share clean /item/:id links straight to Nile University WhatsApp groups with privacy-safe previews.',
        howToUse: 'Open any item or go to My Reports and tap "Share on WhatsApp" or "Copy Link".',
      },
      {
        title: 'Multi-Photo Upload (Up to 3 Photos)',
        badge: 'New',
        summary: 'Attach up to 3 compressed angles per item and browse them in the item photo viewer.',
        howToUse: 'In "Report Item", select up to 3 photos, then use the arrows in item details to flip through them.',
      },
      {
        title: 'Immutable Campus Security Audit Log',
        badge: 'Security',
        summary: 'Operations Desk now records an append-only trail of custody confirmations, claim decisions, and handovers.',
        howToUse: 'Campus Security and Admins can inspect or export the CSV trail under Operations Desk -> Audit Log.',
      },
    ],
  },
];

export type AutoGuideMode = 'onboarding' | 'whats_new' | null;

/**
 * Determines whether to automatically open the Guide modal for a signed-in user:
 * - First-time user (no onboarding seen): opens 'onboarding'
 * - Returning user who hasn't seen CURRENT_RELEASE_VERSION: opens 'whats_new'
 * - Otherwise: returns null (do not interrupt)
 */
export function resolveAutoGuideMode(storage: {
  onboardingSeen: string | null;
  lastSeenRelease: string | null;
}): AutoGuideMode {
  if (storage.onboardingSeen !== 'true') {
    return 'onboarding';
  }
  if (storage.lastSeenRelease !== CURRENT_RELEASE_VERSION) {
    return 'whats_new';
  }
  return null;
}

/**
 * Picks the best initial tab when the user clicks the Guide button manually:
 * - First-time users still see 'onboarding' first
 * - Returning users with unseen release notes see 'whats_new'
 * - Up-to-date returning users open 'onboarding'
 */
export function resolveManualGuideTab(storage: {
  onboardingSeen: string | null;
  lastSeenRelease: string | null;
}): 'onboarding' | 'whats_new' {
  return resolveAutoGuideMode(storage) ?? 'onboarding';
}
