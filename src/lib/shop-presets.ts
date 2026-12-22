import type { ShopType } from '@/lib/types';

export interface ShopTypePreset {
  id: ShopType;
  label: string;
  nameLabel: string;
  namePlaceholder: string;
  categoryLabel: string;
  categoryPlaceholder: string;
  categories: string[];
  subCategoryLabel: string;
  subCategoryPlaceholder: string;
  subCategories: string[];
  unitLabel: string;
  unitPlaceholder: string;
  units: string[];
}

export const SHOP_TYPE_PRESETS: Record<ShopType, ShopTypePreset> = {
  grocery: {
    id: 'grocery',
    label: 'Grocery / Kirana',
    nameLabel: 'Grocery store name',
    namePlaceholder: 'e.g. FreshMart Superstore',
    categoryLabel: 'Category',
    categoryPlaceholder: 'e.g. Grains & Rice',
    categories: [
      'Grains & Rice',
      'Flour & Pulses',
      'Oil & Ghee',
      'Spices & Masala',
      'Dairy & Eggs',
      'Snacks & Beverages',
      'Personal & Home',
    ],
    subCategoryLabel: 'Sub-category (optional)',
    subCategoryPlaceholder: 'e.g. Loose, Packaged, Organic',
    subCategories: ['Loose', 'Packaged', 'Organic', 'Branded'],
    unitLabel: 'Quantity / Weight (1 unit)',
    unitPlaceholder: 'e.g. 1 kg, 10 kg, 500 g, 1 L',
    units: [
      '100 g',
      '250 g',
      '500 g',
      '1 kg',
      '2 kg',
      '5 kg',
      '10 kg',
      '25 kg',
      '250 ml',
      '500 ml',
      '1 L',
      '1 pc',
      '1 pack',
      '1 dozen',
    ],
  },
  garments: {
    id: 'garments',
    label: 'Garments / Apparel',
    nameLabel: 'Garments shop name',
    namePlaceholder: 'e.g. TrendWear Fashion',
    categoryLabel: 'Item Category',
    categoryPlaceholder: 'e.g. Ladies, Gents, Children',
    categories: ['Ladies', 'Gents', 'Children'],
    subCategoryLabel: 'Sub-category',
    subCategoryPlaceholder: 'e.g. T-Shirt, Jeans, Shirt',
    subCategories: [
      'T-Shirt',
      'Jeans',
      'Shirt',
      'Trousers',
      'Kurta',
      'Saree',
      'Dress',
      'Tops',
      'Jacket',
      'Kids Wear',
    ],
    unitLabel: 'Size (1 unit)',
    unitPlaceholder: 'e.g. S, M, L, XL or 30, 32, 34',
    units: [
      'XS',
      'S',
      'M',
      'L',
      'XL',
      'XXL',
      '28',
      '30',
      '32',
      '34',
      '36',
      '38',
      '40',
      'Free Size',
    ],
  },
  restaurant: {
    id: 'restaurant',
    label: 'Restaurant / Cafe',
    nameLabel: 'Restaurant name',
    namePlaceholder: 'e.g. Spice Garden Kitchen',
    categoryLabel: 'Category',
    categoryPlaceholder: 'e.g. Starters, Main Course',
    categories: ['Starters', 'Main Course', 'Breads', 'Rice & Biryani', 'Beverages', 'Desserts'],
    subCategoryLabel: 'Sub-category (optional)',
    subCategoryPlaceholder: 'e.g. Veg, Non-Veg, Jain',
    subCategories: ['Veg', 'Non-Veg', 'Beverage', 'Combo'],
    unitLabel: 'Portion / Size (1 unit)',
    unitPlaceholder: 'e.g. Full, Half, Plate, 250 ml',
    units: ['Full', 'Half', 'Plate', 'Regular', 'Large', '1 pc', '250 ml', '500 ml'],
  },
  general: {
    id: 'general',
    label: 'General Retail',
    nameLabel: 'Shop name',
    namePlaceholder: 'e.g. City Mart',
    categoryLabel: 'Category',
    categoryPlaceholder: 'e.g. General',
    categories: ['General', 'Electronics', 'Stationery', 'Accessories', 'Home'],
    subCategoryLabel: 'Sub-category (optional)',
    subCategoryPlaceholder: 'e.g. Standard, Premium',
    subCategories: [],
    unitLabel: 'Size / Measurement (1 unit)',
    unitPlaceholder: 'e.g. 1 pc, 1 pack, M, L',
    units: ['1 pc', '1 pack', '1 box', 'S', 'M', 'L', 'XL'],
  },
};

export const SHOP_TYPE_LIST: ShopTypePreset[] = [
  SHOP_TYPE_PRESETS.grocery,
  SHOP_TYPE_PRESETS.garments,
  SHOP_TYPE_PRESETS.restaurant,
  SHOP_TYPE_PRESETS.general,
];

export function normalizeShopType(value?: string | null): ShopType {
  if (value === 'grocery' || value === 'garments' || value === 'restaurant' || value === 'general') {
    return value;
  }
  return 'restaurant';
}

export function getShopPreset(value?: string | null): ShopTypePreset {
  return SHOP_TYPE_PRESETS[normalizeShopType(value)];
}

