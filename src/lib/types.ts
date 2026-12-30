export type ShopType = 'restaurant' | 'grocery' | 'garments' | 'general';

export type ShopStatus = 'active' | 'hold' | 'revoked';

export type ChangeRequestStatus = 'pending' | 'approved' | 'rejected';

export type DpdpRequestType = 'withdrawal' | 'erasure' | 'grievance' | 'access';

export type DpdpRequestStatus = 'open' | 'in_review' | 'resolved';

export interface DpdpRequest {
  id: string;
  shop_id: string;
  owner_id: string;
  request_type: DpdpRequestType;
  details: string | null;
  status: DpdpRequestStatus;
  admin_response: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface AdminDpdpRequest extends DpdpRequest {
  shop_name: string;
  owner_email: string | null;
}

export interface ShopChangeRequest {
  id: string;
  shop_id: string;
  owner_id: string;
  requested_phone: string | null;
  requested_address: string | null;
  reason: string | null;
  status: ChangeRequestStatus;
  admin_note: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface AdminChangeRequest {
  id: string;
  shop_id: string;
  shop_name: string;
  owner_email: string | null;
  current_phone: string | null;
  current_address: string | null;
  requested_phone: string | null;
  requested_address: string | null;
  reason: string | null;
  status: ChangeRequestStatus;
  admin_note: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface Product {
  id: string;
  shop_id: string | null;
  name: string;
  sku: string;
  category: string;
  sub_category?: string | null;
  unit_label?: string | null;
  price: number;
  cost: number;
  stock: number;
  low_stock_threshold: number;
  created_at: string;
  updated_at: string;
}

export interface BillItem {
  id?: string;
  bill_id?: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface Bill {
  id: string;
  shop_id: string | null;
  bill_number: string;
  customer_name: string;
  customer_phone: string | null;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  payment_method: string;
  created_at: string;
  bill_items?: BillItem[];
}

export interface CartLine {
  id: string;
  product: Product | null;
  name: string;
  unitLabel?: string | null;
  price: number;
  originalPrice?: number;
  discountPct?: number;
  quantity: number;
  maxStock: number | null;
  kotSentQty?: number;
  kotTokens?: string[];
}

export interface Shop {
  id: string;
  owner_id: string;
  name: string;
  shop_type?: ShopType;
  phone?: string | null;
  address?: string | null;
  currency_code: string;
  currency_symbol: string;
  tax_rate: number;
  gst_number?: string | null;
  fssai_number?: string | null;
  kot_enabled?: boolean;
  pos_font_size?: number | null;
  dine_in_enabled?: boolean;
  dine_in_tables?: number | null;
  pos_bill_config?: PosBillConfig | null;
  status?: ShopStatus;
  status_reason?: string | null;
  status_updated_at?: string | null;
  terms_accepted?: boolean;
  terms_version?: string | null;
  privacy_version?: string | null;
  terms_accepted_at?: string | null;
  created_at: string;
}

export interface AdminShopSummary {
  id: string;
  owner_id: string;
  owner_email: string | null;
  name: string;
  shop_type: string | null;
  phone: string | null;
  address: string | null;
  gst_number: string | null;
  fssai_number: string | null;
  currency_code: string;
  currency_symbol: string;
  tax_rate: number;
  status: ShopStatus;
  status_reason: string | null;
  status_updated_at: string | null;
  terms_accepted?: boolean;
  terms_version?: string | null;
  privacy_version?: string | null;
  terms_accepted_at?: string | null;
  created_at: string;
  product_count: number;
  bill_count: number;
  total_revenue: number;
  last_bill_at: string | null;
}

export interface PosBillConfig {
  cashier_name: string;
  footer_message: string;
  footer_tagline: string;
  show_address: boolean;
  show_phone: boolean;
  show_customer_name: boolean;
  show_date_time: boolean;
  show_order_type: boolean;
  show_cashier: boolean;
  show_bill_no: boolean;
  show_token_no: boolean;
  show_total_qty: boolean;
  show_tax_discount: boolean;
  show_customer_notes: boolean;
  show_gst: boolean;
  show_fssai: boolean;
  show_footer_message: boolean;
}

export type DineInOrderStatus = 'open' | 'settled' | 'cancelled';

export interface DineInOrder {
  id: string;
  shop_id: string;
  table_label: string;
  guest_count: number;
  customer_name: string;
  customer_phone: string;
  note: string;
  items: CartLine[];
  status: DineInOrderStatus;
  created_at: string;
  updated_at: string;
}

export type AppDownloadPlatform = 'android' | 'desktop' | 'ios';

export interface AppDownload {
  id: string;
  platform: AppDownloadPlatform;
  title: string;
  subtitle: string | null;
  download_url: string | null;
  version: string | null;
  file_size: string | null;
  release_notes: string | null;
  is_active: boolean;
  sort_order: number;
  updated_at: string;
  updated_by?: string | null;
}

export interface PublicPlatformStats {
  total_clients: number;
  bills_per_day: number;
  total_bills: number;
}
