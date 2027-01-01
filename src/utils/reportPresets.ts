/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure presets, reference-code generator, and initial-state builders for the
 * NileFound student report form and Officer Rapid Intake Desk (Found & Lost).
 */

import { HoldingLocation, IntakeChannel, ItemCategory, ItemType, ReportPrefill, UserRole } from '../types/index.ts';

export interface OfficerIntakePreset {
  id: string;
  label: string;
  type: ItemType;
  category: ItemCategory;
  title: string;
  holdingLocation: HoldingLocation;
  defaultChannel?: IntakeChannel;
  descriptionHint: string;
  verificationQuestion?: string;
}

export const OFFICER_INTAKE_PRESETS: OfficerIntakePreset[] = [
  // Found presets (desk custody intake)
  {
    id: 'gate_student_id',
    label: 'Student ID at Gate',
    type: 'found',
    category: 'student_id',
    title: 'A student ID card was found',
    holdingLocation: 'security_main_gate',
    defaultChannel: 'desk_walkin',
    descriptionHint: 'Student ID card handed in to Main Gate Security Post for collection.',
    verificationQuestion: 'What faculty and level are printed on the ID card?',
  },
  {
    id: 'gate_phone_tech',
    label: 'Phone / Tech Held',
    type: 'found',
    category: 'phone_tech',
    title: 'Phone or gadget held at Main Gate',
    holdingLocation: 'security_main_gate',
    defaultChannel: 'desk_walkin',
    descriptionHint: 'Electronic device handed in to campus security. Owner verification required.',
    verificationQuestion: 'What lock screen image or phone case detail identifies this device?',
  },
  {
    id: 'gate_keys',
    label: 'Keys at Security',
    type: 'found',
    category: 'keys',
    title: 'Set of keys held at Main Gate',
    holdingLocation: 'security_main_gate',
    defaultChannel: 'desk_walkin',
    descriptionHint: 'Key bunch logged at Main Gate Security Post.',
    verificationQuestion: 'What keyring tag or number of keys is on the bunch?',
  },
  {
    id: 'affairs_bag',
    label: 'Bag at Student Affairs',
    type: 'found',
    category: 'bag_backpack',
    title: 'Backpack or personal bag in desk custody',
    holdingLocation: 'student_affairs_office',
    defaultChannel: 'desk_walkin',
    descriptionHint: 'Bag handed in for safekeeping at the Student Affairs desk.',
    verificationQuestion: 'Name one notebook, book, or item inside the bag.',
  },
  {
    id: 'library_calculator',
    label: 'Calculator at Library',
    type: 'found',
    category: 'calculator',
    title: 'Scientific calculator at Library Desk',
    holdingLocation: 'library_desk',
    defaultChannel: 'desk_walkin',
    descriptionHint: 'Calculator found in the reading area and held at the Main Library front desk.',
    verificationQuestion: 'What model number or mark is on the calculator cover?',
  },
  {
    id: 'affairs_wallet',
    label: 'Wallet / Card Held',
    type: 'found',
    category: 'wallet_cards',
    title: 'Wallet or ATM card held at desk',
    holdingLocation: 'student_affairs_office',
    defaultChannel: 'desk_walkin',
    descriptionHint: 'Wallet or bank card handed in to campus desk. Verify contents privately before collection.',
    verificationQuestion: 'Describe the wallet color and one card or item inside.',
  },
  {
    id: 'gate_power_bank',
    label: 'Power Bank Held',
    type: 'found',
    category: 'power_bank',
    title: 'Power bank held at Main Gate',
    holdingLocation: 'security_main_gate',
    defaultChannel: 'desk_walkin',
    descriptionHint: 'Portable charger handed in to campus security desk.',
    verificationQuestion: 'What brand, capacity, or sticker identifies this power bank?',
  },

  // Lost presets (walk-in, phone, or WhatsApp officer logging)
  {
    id: 'lost_phone_walkin',
    label: 'Lost Phone (Walk-in)',
    type: 'lost',
    category: 'phone_tech',
    title: 'Missing phone or charger reported',
    holdingLocation: 'security_main_gate',
    defaultChannel: 'desk_walkin',
    descriptionHint: 'Walk-in lost device report logged by campus desk. Keep personal contact details in staff intake notes only.',
  },
  {
    id: 'lost_student_id',
    label: 'Lost Student ID',
    type: 'lost',
    category: 'student_id',
    title: 'Missing student ID card reported',
    holdingLocation: 'security_main_gate',
    defaultChannel: 'desk_walkin',
    descriptionHint: 'Student reported a missing ID card to campus desk. Check incoming ID drop-offs at Main Gate.',
  },
  {
    id: 'lost_calculator',
    label: 'Lost Calculator',
    type: 'lost',
    category: 'calculator',
    title: 'Missing scientific calculator reported',
    holdingLocation: 'library_desk',
    defaultChannel: 'phone',
    descriptionHint: 'Missing calculator reported after class or study session. Contact details stored privately.',
  },
  {
    id: 'lost_wallet_cards',
    label: 'Lost Wallet / Card',
    type: 'lost',
    category: 'wallet_cards',
    title: 'Missing wallet or ATM card reported',
    holdingLocation: 'student_affairs_office',
    defaultChannel: 'whatsapp',
    descriptionHint: 'Missing wallet or bank card logged via desk intake. Do not share card numbers publicly.',
  },
  {
    id: 'lost_keys',
    label: 'Lost Keys',
    type: 'lost',
    category: 'keys',
    title: 'Missing hostel or room keys reported',
    holdingLocation: 'security_main_gate',
    defaultChannel: 'desk_walkin',
    descriptionHint: 'Missing key bunch logged at desk. Notify owner privately if matched.',
  },
  {
    id: 'lost_power_bank',
    label: 'Lost Power Bank',
    type: 'lost',
    category: 'power_bank',
    title: 'Missing power bank reported',
    holdingLocation: 'security_main_gate',
    defaultChannel: 'whatsapp',
    descriptionHint: 'Missing portable charger reported to campus desk.',
  },
];

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a short human-readable reference tag matching `^NF-\d{4}-[A-Z0-9]{4}$` (<= 24 chars,
 * compatible with firestore.rules refCode check). Ambiguous chars (0/O/1/I) are omitted for print tags.
 */
export function generateRefCode(date: Date = new Date(), seed?: string): string {
  const year = Number.isNaN(date.getTime()) ? new Date().getUTCFullYear() : date.getUTCFullYear();
  let suffix = '';

  if (seed !== undefined && seed.length > 0) {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    for (let i = 0; i < 4; i += 1) {
      hash ^= hash >>> 13;
      hash = Math.imul(hash, 1274126177);
      suffix += REF_ALPHABET[(hash >>> 0) % REF_ALPHABET.length];
    }
  } else if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(4);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < 4; i += 1) {
      suffix += REF_ALPHABET[bytes[i] % REF_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < 4; i += 1) {
      suffix += REF_ALPHABET[Math.floor(Math.random() * REF_ALPHABET.length)];
    }
  }

  return `NF-${year}-${suffix}`;
}

export function resolveDefaultHoldingLocation(
  type: ItemType,
  category: ItemCategory | '',
  userRole?: UserRole | null,
  explicitHolding?: HoldingLocation
): HoldingLocation {
  if (type === 'found' && category === 'student_id') return 'security_main_gate';
  if (explicitHolding) return explicitHolding;
  if (type === 'found' && userRole === 'security') return 'security_main_gate';
  if (type === 'found' && userRole === 'staff') return 'faculty_officer';
  return 'finder_holding';
}

export function buildInitialReportFields(
  initialPrefill?: ReportPrefill | null,
  userRole?: UserRole | null
): {
  type: ItemType;
  category: ItemCategory | '';
  location: string;
  title: string;
  holdingLocation: HoldingLocation;
} {
  const defaultType: ItemType = initialPrefill?.type ?? (userRole === 'security' ? 'found' : 'lost');
  const category = initialPrefill?.category ?? '';
  const defaultLocation = initialPrefill?.location
    ?? (userRole === 'security' && !initialPrefill ? 'Main Campus Gate' : '');

  return {
    type: defaultType,
    category,
    location: defaultLocation,
    title: initialPrefill?.title ?? '',
    holdingLocation: resolveDefaultHoldingLocation(
      defaultType,
      category,
      userRole,
      initialPrefill?.holdingLocation
    ),
  };
}
