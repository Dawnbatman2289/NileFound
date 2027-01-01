/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared category icon mapper covering all 15 NileFound item categories.
 */

import React from 'react';
import {
  CreditCard,
  Smartphone,
  Headphones,
  BatteryCharging,
  Calculator,
  HardDrive,
  Wallet,
  Key,
  Briefcase,
  CupSoda,
  Watch,
  Umbrella,
  Shirt,
  BookOpen,
  Package,
} from 'lucide-react';
import type { ItemCategory } from '../types/index.ts';

interface CategoryIconProps {
  category: ItemCategory | string;
  className?: string;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({ category, className = 'w-4 h-4' }) => {
  switch (category) {
    case 'student_id':
      return <CreditCard className={className} aria-hidden="true" />;
    case 'phone_tech':
      return <Smartphone className={className} aria-hidden="true" />;
    case 'earbuds_audio':
      return <Headphones className={className} aria-hidden="true" />;
    case 'power_bank':
      return <BatteryCharging className={className} aria-hidden="true" />;
    case 'calculator':
      return <Calculator className={className} aria-hidden="true" />;
    case 'flash_drive':
      return <HardDrive className={className} aria-hidden="true" />;
    case 'wallet_cards':
      return <Wallet className={className} aria-hidden="true" />;
    case 'keys':
      return <Key className={className} aria-hidden="true" />;
    case 'bag_backpack':
      return <Briefcase className={className} aria-hidden="true" />;
    case 'water_bottle':
      return <CupSoda className={className} aria-hidden="true" />;
    case 'glasses_watch':
      return <Watch className={className} aria-hidden="true" />;
    case 'umbrella':
      return <Umbrella className={className} aria-hidden="true" />;
    case 'lab_coat_clothing':
      return <Shirt className={className} aria-hidden="true" />;
    case 'books_notes':
      return <BookOpen className={className} aria-hidden="true" />;
    default:
      return <Package className={className} aria-hidden="true" />;
  }
};
