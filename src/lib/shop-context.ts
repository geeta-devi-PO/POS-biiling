import { createContext, useContext } from 'react';
import type { Shop, ShopType } from '@/lib/types';

export interface ShopUpdateValues {
  name: string;
  shop_type: ShopType;
  phone: string | null;
  address: string | null;
  currency_code: string;
  currency_symbol: string;
  tax_rate: number;
  gst_number: string | null;
  fssai_number: string | null;
}

export interface ShopContextValue {
  shop: Shop | null;
  loading: boolean;
  refreshShop: () => Promise<void>;
  updateShop: (values: ShopUpdateValues) => Promise<string | null>;
  signOut: () => Promise<void>;
}

export const ShopContext = createContext<ShopContextValue>({
  shop: null,
  loading: true,
  refreshShop: async () => {},
  updateShop: async () => null,
  signOut: async () => {},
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
