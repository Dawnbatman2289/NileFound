/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Static campus item catalog categories and proximity clusters.
 * Kept separate from dev-only demo items so production builds never bundle demo records.
 */

import { CAMPUS_LOCATIONS, type CampusZone } from './locations.ts';

export const ITEM_EXPIRY_DAYS = 60;
export const MASTER_ADMIN_UID = 'nFdIhTjOOqMqMG4y1KIT550Qf5m1';

/**
 * Derived dynamically from `CAMPUS_LOCATIONS` (excluding off-campus sites like Asokoro Hostel)
 * so there is a single source of truth with zero split-cluster drift.
 */
export const CAMPUS_CLUSTERS: Record<string, string[]> = (() => {
  const map: Partial<Record<CampusZone, Set<string>>> = {};
  for (const entry of CAMPUS_LOCATIONS) {
    if (entry.offCampus) continue;
    for (const zone of entry.clusters) {
      let bucket = map[zone];
      if (!bucket) {
        bucket = new Set<string>();
        map[zone] = bucket;
      }
      bucket.add(entry.value);
      for (const alias of entry.aliases) bucket.add(alias);
    }
  }
  const result: Record<string, string[]> = {};
  for (const [zone, values] of Object.entries(map)) {
    if (values && values.size > 0) result[zone] = [...values];
  }
  return result;
})();

export const CATEGORIES = [
  { id: 'student_id', label: 'Student ID Card', icon: 'CreditCard', sensitive: true },
  { id: 'phone_tech', label: 'Phone / Laptop / Charger', icon: 'Smartphone', sensitive: false },
  { id: 'earbuds_audio', label: 'Earbuds / Headphones', icon: 'Headphones', sensitive: false },
  { id: 'power_bank', label: 'Power Bank', icon: 'BatteryCharging', sensitive: false },
  { id: 'calculator', label: 'Scientific Calculator (Casio)', icon: 'Calculator', sensitive: false },
  { id: 'flash_drive', label: 'Flash Drive / Hard Drive', icon: 'HardDrive', sensitive: false },
  { id: 'wallet_cards', label: 'Wallet / Purse / ATM Card', icon: 'Wallet', sensitive: false },
  { id: 'keys', label: 'Hostel / Padlock Keys', icon: 'Key', sensitive: false },
  { id: 'bag_backpack', label: 'Bag / Backpack', icon: 'Briefcase', sensitive: false },
  { id: 'water_bottle', label: 'Water Bottle / Flask', icon: 'CupSoda', sensitive: false },
  { id: 'glasses_watch', label: 'Glasses / Watch / Jewelry', icon: 'Watch', sensitive: false },
  { id: 'umbrella', label: 'Umbrella', icon: 'Umbrella', sensitive: false },
  { id: 'lab_coat_clothing', label: 'Lab Coat / Jacket', icon: 'Shirt', sensitive: false },
  { id: 'books_notes', label: 'Textbook / Lecture Notes', icon: 'BookOpen', sensitive: false },
  { id: 'other', label: 'Other Item', icon: 'Package', sensitive: false },
] as const;
