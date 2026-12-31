import { createContext, useContext } from 'react';
import type { DesktopUpdateCheckResult } from '@/lib/app-downloads';
import type { PosBillConfig, Shop } from '@/lib/types';

export interface ShopUpdateValues {
  currency_code: string;
  currency_symbol: string;
  tax_rate: number;
  gst_number: string | null;
  fssai_number: string | null;
  kot_enabled: boolean;
  pos_font_size: number;
  dine_in_enabled: boolean;
  dine_in_tables: number;
  pos_bill_config: PosBillConfig;
}

export interface ShopContextValue {
  shop: Shop | null;
  loading: boolean;
  userEmail: string | null;
  revenueUnlocked: boolean;
  setRevenueUnlocked: (unlocked: boolean) => void;
  refreshShop: () => Promise<void>;
  updateShop: (values: ShopUpdateValues) => Promise<string | null>;
  signOut: () => Promise<void>;
  isOnline: boolean;
  pendingOfflineCount: number;
  syncingOffline: boolean;
  syncOfflineNow: () => Promise<void>;
  desktopUpdate: DesktopUpdateCheckResult | null;
  desktopUpdateBusy: boolean;
  desktopUpdateProgress: number | null;
  desktopUpdateMessage: string | null;
  checkDesktopUpdateNow: () => Promise<void>;
  installDesktopUpdateNow: () => Promise<void>;
  dismissDesktopUpdate: () => void;
}

export const ShopContext = createContext<ShopContextValue>({
  shop: null,
  loading: true,
  userEmail: null,
  revenueUnlocked: false,
  setRevenueUnlocked: () => { },
  refreshShop: async () => { },
  updateShop: async () => null,
  signOut: async () => { },
  isOnline: true,
  pendingOfflineCount: 0,
  syncingOffline: false,
  syncOfflineNow: async () => { },
  desktopUpdate: null,
  desktopUpdateBusy: false,
  desktopUpdateProgress: null,
  desktopUpdateMessage: null,
  checkDesktopUpdateNow: async () => { },
  installDesktopUpdateNow: async () => { },
  dismissDesktopUpdate: () => { },
});

export function useShop() {
  return useContext(ShopContext);
}

export function formatMoney(value: number, shop: Shop | null): string {
  const symbol = shop?.currency_symbol ?? '₹';
  return `${symbol}${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
