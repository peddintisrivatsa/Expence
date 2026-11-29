import type React from 'react';
import { Banknote, Building2, CreditCard, Landmark, Smartphone } from 'lucide-react';
import type { AccountType } from '../types/finance';

export interface AccountVisual {
  icon: React.ComponentType<{ className?: string }>;
  iconTileClass: string;
  barClass: string;
  cardGradientClass: string;
  glowClass: string;
}

export function getAccountVisual(type: AccountType): AccountVisual {
  switch (type) {
    case 'Savings':
      return {
        icon: Landmark,
        iconTileClass:
          'bg-indigo-500/15 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-200',
        barClass: 'bg-gradient-to-r from-indigo-500 to-emerald-400',
        cardGradientClass:
          'from-indigo-600/95 via-indigo-700/90 to-emerald-600/90 dark:from-indigo-600/80 dark:via-indigo-900/85 dark:to-emerald-700/80',
        glowClass: 'bg-emerald-300/30',
      };
    case 'Current':
      return {
        icon: Building2,
        iconTileClass: 'bg-sky-500/15 text-sky-700 dark:bg-sky-400/20 dark:text-sky-200',
        barClass: 'bg-gradient-to-r from-sky-500 to-indigo-500',
        cardGradientClass:
          'from-sky-600/95 via-blue-700/90 to-indigo-700/90 dark:from-sky-600/80 dark:via-blue-900/85 dark:to-indigo-800/80',
        glowClass: 'bg-cyan-300/30',
      };
    case 'Wallet':
      return {
        icon: Smartphone,
        iconTileClass:
          'bg-violet-500/15 text-violet-700 dark:bg-violet-400/20 dark:text-violet-200',
        barClass: 'bg-gradient-to-r from-violet-500 to-fuchsia-500',
        cardGradientClass:
          'from-violet-600/95 via-purple-700/90 to-fuchsia-600/90 dark:from-violet-600/80 dark:via-purple-900/85 dark:to-fuchsia-700/80',
        glowClass: 'bg-pink-300/30',
      };
    case 'Cash':
      return {
        icon: Banknote,
        iconTileClass:
          'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-200',
        barClass: 'bg-gradient-to-r from-emerald-500 to-amber-400',
        cardGradientClass:
          'from-emerald-600/95 via-teal-700/90 to-amber-600/85 dark:from-emerald-600/80 dark:via-teal-900/85 dark:to-amber-700/75',
        glowClass: 'bg-amber-300/30',
      };
    case 'Credit card':
      return {
        icon: CreditCard,
        iconTileClass: 'bg-rose-500/15 text-rose-700 dark:bg-rose-400/20 dark:text-rose-200',
        barClass: 'bg-gradient-to-r from-rose-500 to-indigo-500',
        cardGradientClass:
          'from-rose-600/95 via-pink-700/90 to-indigo-800/90 dark:from-rose-600/80 dark:via-pink-900/85 dark:to-indigo-900/85',
        glowClass: 'bg-rose-300/30',
      };
  }
}
