import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  FileEdit,
  LayoutGrid,
  Mic,
  MicOff,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Trash2,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { Bill, CartLine, DineInOrder, Product } from '@/lib/types';
import { useShop, formatMoney } from '@/lib/shop-context';
import { printKot, printReceipt } from '@/lib/print-receipt';
import { checkout, type CheckoutPayload } from '@/lib/db';
import {
  allocateNextKotToken,
  collectCartKotTokens,
  saveBillCustomerNote,
  saveBillKotTokens,
} from '@/lib/pos-bill-config';
import {
  closeTableOrder,
  getDineInTableLabels,
  loadOpenTableOrders,
  saveTableOrder,
} from '@/lib/dine-in';
import { parseVoiceBillCommand } from '@/lib/voice-bill-parser';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionErrorEventLike {
  error: string;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const VOICE_EXAMPLES = [
  '2 Cotton Kurta 500',
  'Designer Saree 2000 offer 1600',
  '3 Shirts 600 10% discount',
  '2 Jeans 1200 and 1 T-Shirt 400',
  'Customer Rahul mobile 9876543210',
  'Payment UPI',
];

interface BillingProps {
  products: Product[];
  onSaleComplete: () => void;
  initialTable?: string | null;
  onInitialTableConsumed?: () => void;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatElapsedTime(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export default function Billing({
  products,
  onSaleComplete,
  initialTable,
  onInitialTableConsumed,
}: BillingProps) {
  const { shop } = useShop();
  const dineInEnabled = Boolean(shop?.dine_in_enabled);
  const tableLabels = useMemo(
    () => getDineInTableLabels(shop?.dine_in_tables),
    [shop?.dine_in_tables]
  );
  const [entryMode, setEntryMode] = useState<'tables' | 'catalog' | 'custom'>(() =>
    shop?.dine_in_enabled ? 'tables' : 'catalog'
  );
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [subCategory, setSubCategory] = useState('All');
  const [selectedVariantByGroup, setSelectedVariantByGroup] = useState<Record<string, string>>({});
  const [cart, setCart] = useState<CartLine[]>([]);
  const [openTableOrders, setOpenTableOrders] = useState<DineInOrder[]>([]);
  const [activeTable, setActiveTable] = useState<string | null>(null);
  const [guestCount, setGuestCount] = useState<number>(2);
  const [savingTable, setSavingTable] = useState(false);
  const [tableNotice, setTableNotice] = useState<string | null>(null);
  const [discount, setDiscount] = useState('');
  const [billOfferPrice, setBillOfferPrice] = useState('');
  const [billLastEdited, setBillLastEdited] = useState<'offer' | 'discount' | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [receiptNotes, setReceiptNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<Bill | null>(null);
  const [receiptKotItems, setReceiptKotItems] = useState<
    { product_name: string; quantity: number }[]
  >([]);
  const [receiptKotTokens, setReceiptKotTokens] = useState<string[]>([]);
  const kotAllowed = Boolean(shop?.kot_enabled);
  const [includeKot, setIncludeKot] = useState<boolean>(kotAllowed);
  const [kotNote, setKotNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIncludeKot(Boolean(shop?.kot_enabled));
  }, [shop?.kot_enabled]);

  useEffect(() => {
    if (!dineInEnabled) {
      setEntryMode((prev) => (prev === 'tables' ? 'catalog' : prev));
      setActiveTable(null);
      setOpenTableOrders([]);
      return;
    }
    if (!shop?.id) return;
    void loadOpenTableOrders(shop.id).then((orders) => {
      setOpenTableOrders(orders);
    });
  }, [dineInEnabled, shop?.id]);

  // Custom item billing state
  const [customName, setCustomName] = useState('');
  const [customQty, setCustomQty] = useState('1');
  const [customPrice, setCustomPrice] = useState('');
  const [customOfferPrice, setCustomOfferPrice] = useState('');
  const [customDiscountPct, setCustomDiscountPct] = useState('');
  const [customLastEdited, setCustomLastEdited] = useState<'offer' | 'discount' | null>(null);
  const [customError, setCustomError] = useState<string | null>(null);

  // Voice command custom bill state
  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceHandlerRef = useRef<(transcript: string) => void>(() => { });
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'en-US' | 'en-GB'>('en-IN');
  const [voiceInput, setVoiceInput] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [lastVoiceLineIds, setLastVoiceLineIds] = useState<string[]>([]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      recognitionRef.current = null;
    };
  }, []);

  const taxRatePct = shop?.tax_rate ?? 5;

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(products.map((p) => p.category))).sort()],
    [products]
  );

  const subCategories = useMemo(() => {
    const scoped =
      category === 'All' ? products : products.filter((p) => p.category === category);
    const list = Array.from(
      new Set(scoped.map((p) => p.sub_category).filter((v): v is string => Boolean(v)))
    ).sort();
    return list.length > 0 ? ['All', ...list] : [];
  }, [products, category]);

  const filtered = useMemo(
    () =>
      products.filter((p) => {
        const matchesCategory = category === 'All' || p.category === category;
        const matchesSubCategory =
          subCategory === 'All' || (p.sub_category ?? '') === subCategory;
        const q = search.trim().toLowerCase();
        const matchesSearch =
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.sub_category ?? '').toLowerCase().includes(q) ||
          (p.unit_label ?? '').toLowerCase().includes(q);
        return matchesCategory && matchesSubCategory && matchesSearch;
      }),
    [products, category, subCategory, search]
  );

  const productGroups = useMemo(() => {
    const SIZE_ORDER = ['xs', 's', 'm', 'l', 'xl', 'xxl', '3xl'];
    const map = new Map<string, { key: string; name: string; category: string; subCategory: string | null; variants: Product[] }>();

    for (const p of filtered) {
      const key = p.unit_label
        ? `${p.name.trim().toLowerCase()}|${p.category.trim().toLowerCase()}|${(p.sub_category ?? '').trim().toLowerCase()}`
        : `single-${p.id}`;
      const existing = map.get(key);
      if (existing) {
        existing.variants.push(p);
      } else {
        map.set(key, {
          key,
          name: p.name,
          category: p.category,
          subCategory: p.sub_category ?? null,
          variants: [p],
        });
      }
    }

    for (const group of map.values()) {
      if (group.variants.length > 1) {
        group.variants.sort((a, b) => {
          const ua = (a.unit_label ?? '').trim().toLowerCase();
          const ub = (b.unit_label ?? '').trim().toLowerCase();
          const ia = SIZE_ORDER.indexOf(ua);
          const ib = SIZE_ORDER.indexOf(ub);
          if (ia !== -1 && ib !== -1) return ia - ib;
          const na = parseFloat(ua);
          const nb = parseFloat(ub);
          if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
          return ua.localeCompare(ub);
        });
      }
    }

    return Array.from(map.values());
  }, [filtered]);

  const subtotal = cart.reduce((s, l) => s + l.price * l.quantity, 0);
  const usingBillOffer = billLastEdited === 'offer' && billOfferPrice.trim() !== '';
  const rawOfferNum = usingBillOffer
    ? Math.min(Math.max(parseFloat(billOfferPrice) || 0, 0), subtotal)
    : subtotal;
  const discountValue = usingBillOffer
    ? round2(Math.max(subtotal - rawOfferNum, 0))
    : round2(subtotal * (Math.min(Math.max(parseFloat(discount) || 0, 0), 100) / 100));
  const discountPct = usingBillOffer
    ? subtotal > 0
      ? round2((discountValue / subtotal) * 100)
      : 0
    : Math.min(Math.max(parseFloat(discount) || 0, 0), 100);
  const displayedBillOffer = usingBillOffer
    ? billOfferPrice
    : discountPct > 0 && subtotal > 0
      ? String(round2(subtotal - discountValue))
      : '';
  const displayedBillDiscount = usingBillOffer
    ? subtotal > 0
      ? String(discountPct)
      : '0'
    : discount;
  const offerSubtotal = round2(Math.max(subtotal - discountValue, 0));
  const tax = Math.round(offerSubtotal * (taxRatePct / 100) * 100) / 100;
  const total = Math.round((offerSubtotal + tax) * 100) / 100;

  function addToCart(product: Product) {
    setError(null);
    setCart((prev) => {
      const existing = prev.find((l) => l.product?.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) return prev;
        return prev.map((l) =>
          l.product?.id === product.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      if (product.stock <= 0) return prev;
      return [
        ...prev,
        {
          id: product.id,
          product,
          name: product.name,
          unitLabel: product.unit_label ?? null,
          price: product.price,
          quantity: 1,
          maxStock: product.stock,
        },
      ];
    });
  }

  function handleCustomPriceChange(raw: string) {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    setCustomPrice(cleaned);
    setCustomError(null);
    const p = parseFloat(cleaned);
    if (!Number.isFinite(p) || p <= 0) return;

    if (customLastEdited === 'discount' && customDiscountPct !== '') {
      const d = Math.min(Math.max(parseFloat(customDiscountPct) || 0, 0), 100);
      setCustomOfferPrice(String(round2(p * (1 - d / 100))));
    } else if (customLastEdited === 'offer' && customOfferPrice !== '') {
      const o = Math.max(parseFloat(customOfferPrice) || 0, 0);
      setCustomDiscountPct(o >= p ? '0' : String(round2(((p - o) / p) * 100)));
    }
  }

  function handleCustomOfferChange(raw: string) {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    setCustomLastEdited('offer');
    setCustomOfferPrice(cleaned);
    setCustomError(null);
    if (cleaned === '') {
      setCustomDiscountPct('');
      return;
    }
    const p = parseFloat(customPrice);
    const o = parseFloat(cleaned);
    if (Number.isFinite(p) && p > 0 && Number.isFinite(o) && o >= 0) {
      setCustomDiscountPct(o >= p ? '0' : String(round2(((p - o) / p) * 100)));
    }
  }

  function handleCustomDiscountChange(raw: string) {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const parsed = parseFloat(cleaned);
    const clampedStr = !isNaN(parsed) && parsed > 100 ? '100' : cleaned;
    setCustomLastEdited('discount');
    setCustomDiscountPct(clampedStr);
    setCustomError(null);
    if (clampedStr === '') {
      setCustomOfferPrice('');
      return;
    }
    const p = parseFloat(customPrice);
    const d = Math.min(Math.max(parseFloat(clampedStr) || 0, 0), 100);
    if (Number.isFinite(p) && p > 0) {
      setCustomOfferPrice(String(round2(p * (1 - d / 100))));
    }
  }

  function handleAddCustomItem(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = customName.trim();
    const qty = parseInt(customQty, 10);
    const origPrice = parseFloat(customPrice);
    const hasOffer = customOfferPrice.trim() !== '';
    const offerVal = hasOffer ? parseFloat(customOfferPrice) : origPrice;

    if (!cleanName) {
      setCustomError('Item name is required.');
      return;
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      setCustomError('Quantity must be at least 1.');
      return;
    }
    if (!Number.isFinite(origPrice) || origPrice <= 0) {
      setCustomError('Enter a valid item price.');
      return;
    }
    if (hasOffer && (!Number.isFinite(offerVal) || offerVal < 0 || offerVal > origPrice)) {
      setCustomError('Offer price must be between 0 and the original price.');
      return;
    }

    const effectivePrice = round2(hasOffer ? offerVal : origPrice);
    const pct =
      origPrice > effectivePrice
        ? round2(((origPrice - effectivePrice) / origPrice) * 100)
        : 0;

    setCart((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        product: null,
        name: cleanName,
        price: effectivePrice,
        originalPrice: origPrice > effectivePrice ? origPrice : undefined,
        discountPct: pct > 0 ? pct : undefined,
        quantity: qty,
        maxStock: null,
      },
    ]);

    setCustomName('');
    setCustomQty('1');
    setCustomPrice('');
    setCustomOfferPrice('');
    setCustomDiscountPct('');
    setCustomLastEdited(null);
    setCustomError(null);
    setError(null);
  }

  function changeQty(lineId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((l) => {
          if (l.id !== lineId) return l;
          const next = l.quantity + delta;
          if (l.maxStock !== null && next > l.maxStock) return l;
          const sent = l.kotSentQty ?? 0;
          return {
            ...l,
            quantity: next,
            kotSentQty: next < sent ? Math.max(0, next) : sent,
          };
        })
        .filter((l) => l.quantity > 0)
    );
  }

  function removeLine(lineId: string) {
    setCart((prev) => prev.filter((l) => l.id !== lineId));
  }

  const pendingKotItems = useMemo(
    () =>
      cart
        .map((l) => {
          const sent = Math.max(0, l.kotSentQty ?? 0);
          const delta = Math.max(0, l.quantity - sent);
          if (delta <= 0) return null;
          return {
            product_name: l.unitLabel ? `${l.name} (${l.unitLabel})` : l.name,
            quantity: delta,
          };
        })
        .filter((item): item is { product_name: string; quantity: number } => item !== null),
    [cart]
  );

  const pendingKotQty = useMemo(
    () => pendingKotItems.reduce((sum, item) => sum + item.quantity, 0),
    [pendingKotItems]
  );

  const hasPreviouslySentKot = useMemo(
    () => cart.some((l) => (l.kotSentQty ?? 0) > 0),
    [cart]
  );

  const cartKotTokens = useMemo(() => collectCartKotTokens(cart), [cart]);

  const orderByTable = useMemo(() => {
    const map = new Map<string, DineInOrder>();
    for (const o of openTableOrders) {
      map.set(o.table_label, o);
    }
    return map;
  }, [openTableOrders]);

  function resetSaleDraft() {
    setCart([]);
    setDiscount('');
    setBillOfferPrice('');
    setBillLastEdited(null);
    setCustomerName('');
    setCustomerPhone('');
    setPaymentMethod('Cash');
    setLastVoiceLineIds([]);
    setError(null);
    setTableNotice(null);
  }

  function applyTableSelection(tableLabel: string, sourceOrders: DineInOrder[]) {
    const existing = sourceOrders.find((o) => o.table_label === tableLabel);
    setActiveTable(tableLabel);
    setError(null);
    setTableNotice(null);
    setDiscount('');
    setBillOfferPrice('');
    setBillLastEdited(null);
    setLastVoiceLineIds([]);
    if (existing) {
      setCart(existing.items ?? []);
      setGuestCount(existing.guest_count || 2);
      setCustomerName(existing.customer_name || '');
      setCustomerPhone(existing.customer_phone || '');
      const rawNote = (existing.note ?? '').trim();
      setKotNote(
        rawNote && rawNote.toLowerCase() !== tableLabel.toLowerCase() ? rawNote : ''
      );
    } else {
      setCart([]);
      setGuestCount(2);
      setCustomerName('');
      setCustomerPhone('');
      setKotNote('');
    }
    setVoiceOpen(false);
    setEntryMode('catalog');
  }

  function handleSelectTable(tableLabel: string) {
    applyTableSelection(tableLabel, openTableOrders);
  }

  useEffect(() => {
    if (!initialTable || !dineInEnabled || !shop?.id) return;
    let cancelled = false;
    void loadOpenTableOrders(shop.id).then((orders) => {
      if (cancelled) return;
      setOpenTableOrders(orders);
      applyTableSelection(initialTable, orders);
      onInitialTableConsumed?.();
    });
    return () => {
      cancelled = true;
    };
  }, [initialTable, dineInEnabled, shop?.id, onInitialTableConsumed]);

  function handleLeaveTable() {
    setActiveTable(null);
    setGuestCount(2);
    setKotNote('');
    resetSaleDraft();
  }

  function handleSelectPickup() {
    if (activeTable) {
      handleLeaveTable();
    }
    setVoiceOpen(false);
    setEntryMode('catalog');
  }

  async function handleSaveTableOrder(alsoPrintKot = false) {
    if (!shop?.id || !activeTable || cart.length === 0 || savingTable) return;
    setSavingTable(true);
    setError(null);
    setTableNotice(null);
    const noteText = kotNote.trim() || activeTable;
    const latestKotItems = pendingKotItems;
    const shouldPrint = alsoPrintKot && kotAllowed && latestKotItems.length > 0;
    const allocatedToken = shouldPrint ? allocateNextKotToken(shop.id) : null;
    const nextCart = shouldPrint && allocatedToken
      ? cart.map((l) => {
        const sent = Math.max(0, l.kotSentQty ?? 0);
        const hasDelta = l.quantity - sent > 0;
        return {
          ...l,
          kotSentQty: l.quantity,
          kotTokens: hasDelta
            ? [...(l.kotTokens ?? []), allocatedToken]
            : l.kotTokens,
        };
      })
      : cart;

    const { order, error: saveErr } = await saveTableOrder({
      shopId: shop.id,
      tableLabel: activeTable,
      guestCount,
      customerName,
      customerPhone,
      note: noteText,
      items: nextCart,
    });
    setSavingTable(false);
    if (saveErr) {
      setError(saveErr);
      return;
    }
    setCart(nextCart);
    setOpenTableOrders((prev) => [
      order,
      ...prev.filter((o) => o.table_label !== activeTable),
    ]);
    if (alsoPrintKot && kotAllowed) {
      if (latestKotItems.length > 0 && allocatedToken) {
        const combinedNote = [kotNote.trim(), customerNotes.trim()]
          .filter(Boolean)
          .join(' · ');
        printKot({
          customerName,
          kotNote: combinedNote,
          items: latestKotItems,
          shop,
          tokenNo: allocatedToken,
          orderMode: 'dine-in',
          tableLabel: activeTable,
        });
        setTableNotice(
          `Saved ${activeTable} & printed KOT #${allocatedToken} (${pendingKotQty} item${pendingKotQty === 1 ? '' : 's'}).`
        );
      } else {
        setTableNotice(
          `Saved ${activeTable}. All current items were already sent to KOT.`
        );
      }
    } else {
      setTableNotice(`Saved order for ${activeTable}.`);
    }
  }

  async function handlePrintKotOnly(forceFull = false) {
    if (cart.length === 0 || !kotAllowed) return;
    const itemsToPrint = forceFull
      ? cart.map((l) => ({
        product_name: l.unitLabel ? `${l.name} (${l.unitLabel})` : l.name,
        quantity: l.quantity,
      }))
      : pendingKotItems;

    if (itemsToPrint.length === 0) return;

    const allocatedToken = allocateNextKotToken(shop?.id);
    const combinedNote = [kotNote.trim(), customerNotes.trim()]
      .filter(Boolean)
      .join(' · ');

    printKot({
      customerName,
      kotNote: combinedNote,
      items: itemsToPrint,
      shop,
      tokenNo: allocatedToken,
      orderMode: activeTable ? 'dine-in' : dineInEnabled ? 'pickup' : 'counter',
      tableLabel: activeTable,
    });

    const stampedCart = cart.map((l) => {
      const sent = Math.max(0, l.kotSentQty ?? 0);
      const shouldTag = forceFull || l.quantity - sent > 0;
      return {
        ...l,
        kotSentQty: l.quantity,
        kotTokens: shouldTag
          ? [...(l.kotTokens ?? []), allocatedToken]
          : l.kotTokens,
      };
    });
    setCart(stampedCart);

    if (activeTable && shop?.id) {
      const noteText = kotNote.trim() || activeTable;
      const { order } = await saveTableOrder({
        shopId: shop.id,
        tableLabel: activeTable,
        guestCount,
        customerName,
        customerPhone,
        note: noteText,
        items: stampedCart,
      });
      setOpenTableOrders((prev) => [
        order,
        ...prev.filter((o) => o.table_label !== activeTable),
      ]);
      setTableNotice(
        forceFull
          ? `Reprinted full KOT #${allocatedToken} for ${activeTable}.`
          : `Printed KOT #${allocatedToken} for latest ${itemsToPrint.reduce((s, i) => s + i.quantity, 0)} item(s).`
      );
    }
  }

  async function handleClearTableOrder(tableLabel: string) {
    if (!shop?.id) return;
    const errMsg = await closeTableOrder(shop.id, tableLabel, 'cancelled');
    if (errMsg) {
      setError(errMsg);
      return;
    }
    setOpenTableOrders((prev) => prev.filter((o) => o.table_label !== tableLabel));
    if (activeTable === tableLabel) {
      handleLeaveTable();
    }
  }

  async function handleCheckout() {
    if (cart.length === 0 || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const settledTable = activeTable;
      const effectiveCustomer = settledTable
        ? customerName.trim()
          ? `${customerName.trim()} (${settledTable})`
          : `${settledTable} (Dine-In)`
        : dineInEnabled
          ? customerName.trim()
            ? `${customerName.trim()} (Pickup)`
            : 'Pickup'
          : customerName;
      const payload: CheckoutPayload = {
        customerName: effectiveCustomer,
        customerPhone,
        discount: discountValue,
        taxRate: taxRatePct / 100,
        paymentMethod,
        currencySymbol: shop?.currency_symbol ?? '₹',
      };
      const priorTokens = collectCartKotTokens(cart);
      const pendingAtCheckout = pendingKotItems;
      const bill = await checkout(cart, payload, shop?.id);
      setReceiptKotItems(pendingAtCheckout);
      setReceiptKotTokens(priorTokens);
      if (priorTokens.length > 0) {
        saveBillKotTokens(bill.bill_number, priorTokens);
      }
      if (customerNotes.trim()) {
        saveBillCustomerNote(bill.bill_number, customerNotes);
      }
      setReceiptNotes(customerNotes.trim());
      if (settledTable && shop?.id) {
        await closeTableOrder(shop.id, settledTable, 'settled');
        setOpenTableOrders((prev) => prev.filter((o) => o.table_label !== settledTable));
        setActiveTable(null);
      }
      setReceipt(bill);
      setCart([]);
      setDiscount('');
      setBillOfferPrice('');
      setBillLastEdited(null);
      setCustomerName('');
      setCustomerPhone('');
      setCustomerNotes('');
      setPaymentMethod('Cash');
      setLastVoiceLineIds([]);
      setTableNotice(null);
      onSaleComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  function applyVoiceCommand(rawText: string) {
    const clean = rawText.trim();
    if (!clean) return;
    setVoiceError(null);
    const parsed = parseVoiceBillCommand(clean);
    const summaryParts: string[] = [];

    if (parsed.items.length > 0) {
      const addedLines: CartLine[] = parsed.items.map((item, idx) => {
        const unitPrice = item.offerPrice !== undefined ? item.offerPrice : item.price;
        return {
          id: `voice-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          product: null,
          name: item.name,
          price: unitPrice,
          originalPrice: item.price > unitPrice ? item.price : undefined,
          discountPct:
            item.discountPct && item.discountPct > 0 ? item.discountPct : undefined,
          quantity: item.quantity,
          maxStock: null,
        };
      });
      setCart((prev) => [...prev, ...addedLines]);
      setLastVoiceLineIds(addedLines.map((l) => l.id));
      setError(null);
      summaryParts.push(
        `Added ${addedLines
          .map((l) => `${l.quantity} × ${l.name} (${formatMoney(l.price, shop)})`)
          .join(', ')}`
      );
    }

    if (parsed.partialItem) {
      if (parsed.partialItem.name) setCustomName(parsed.partialItem.name);
      if (parsed.partialItem.quantity) setCustomQty(String(parsed.partialItem.quantity));
      if (parsed.partialItem.price !== undefined) {
        handleCustomPriceChange(String(parsed.partialItem.price));
      }
      if (parsed.partialItem.offerPrice !== undefined) {
        handleCustomOfferChange(String(parsed.partialItem.offerPrice));
      } else if (parsed.partialItem.discountPct !== undefined) {
        handleCustomDiscountChange(String(parsed.partialItem.discountPct));
      }
      summaryParts.push(
        parsed.partialItem.price === undefined
          ? `Filled "${parsed.partialItem.name || 'item'}" in form — add price`
          : 'Filled item form — review and add'
      );
    }

    if (parsed.customerName) {
      setCustomerName(parsed.customerName);
      summaryParts.push(`Customer: ${parsed.customerName}`);
    }
    if (parsed.customerPhone) {
      setCustomerPhone(parsed.customerPhone);
      summaryParts.push(`Phone: ${parsed.customerPhone}`);
    }
    if (parsed.paymentMethod) {
      setPaymentMethod(parsed.paymentMethod);
      summaryParts.push(`Payment: ${parsed.paymentMethod}`);
    }
    if (parsed.billOfferPrice !== undefined) {
      setBillLastEdited('offer');
      setBillOfferPrice(String(parsed.billOfferPrice));
      summaryParts.push(`Bill offer: ${formatMoney(parsed.billOfferPrice, shop)}`);
    } else if (parsed.billDiscountPct !== undefined) {
      setBillLastEdited('discount');
      setDiscount(String(parsed.billDiscountPct));
      summaryParts.push(`Bill discount: ${parsed.billDiscountPct}%`);
    }

    if (parsed.action === 'undo') {
      setCart((prev) => prev.slice(0, -1));
      setLastVoiceLineIds([]);
      summaryParts.push('Removed last item');
    } else if (parsed.action === 'clear') {
      setCart([]);
      setLastVoiceLineIds([]);
      summaryParts.push('Cleared bill');
    } else if (parsed.action === 'checkout') {
      if (cart.length > 0 || parsed.items.length > 0) {
        summaryParts.push('Generating bill...');
        if (parsed.items.length === 0) {
          void handleCheckout();
        }
      } else {
        setVoiceError('Add at least one item before saying "Generate bill".');
      }
    }

    if (summaryParts.length > 0) {
      setVoiceStatus(summaryParts.join(' · '));
    } else {
      setVoiceError(
        `Could not parse "${clean}". Try e.g. "2 Cotton Kurta 500" or "Saree 2000 offer 1600".`
      );
      setVoiceStatus(null);
    }
  }

  voiceHandlerRef.current = applyVoiceCommand;

  function stopVoiceListening() {
    recognitionRef.current?.stop();
    setListening(false);
    setInterimTranscript('');
  }

  function startVoiceListening() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError(
        'Voice microphone is not supported in this browser. Type your command below instead.'
      );
      return;
    }

    recognitionRef.current?.abort();
    const recognition = new Ctor();
    recognition.lang = voiceLang;
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const txt = res[0]?.transcript ?? '';
        if (res.isFinal) finalChunk += ` ${txt}`;
        else interim += txt;
      }
      setInterimTranscript(interim.trim());
      if (finalChunk.trim()) {
        const spoken = finalChunk.trim();
        setVoiceInput(spoken);
        setInterimTranscript('');
        voiceHandlerRef.current(spoken);
      }
    };

    recognition.onerror = (ev) => {
      setListening(false);
      setInterimTranscript('');
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        setVoiceError('Microphone access was denied. Allow mic permission in browser settings or type below.');
      } else if (ev.error === 'no-speech') {
        setVoiceError('No speech detected. Tap the mic and speak clearly.');
      } else if (ev.error !== 'aborted') {
        setVoiceError(`Voice recognition error (${ev.error}).`);
      }
    };

    recognition.onend = () => {
      setListening(false);
      setInterimTranscript('');
    };

    recognitionRef.current = recognition;
    setEntryMode('custom');
    setVoiceOpen(true);
    setVoiceError(null);
    setVoiceStatus('Listening... speak items like "2 Cotton Kurta 500"');
    setListening(true);
    try {
      recognition.start();
    } catch {
      setListening(false);
      setVoiceError('Could not start microphone. Please try again.');
    }
  }

  function handleUndoVoiceAdd() {
    if (lastVoiceLineIds.length === 0) return;
    const idSet = new Set(lastVoiceLineIds);
    setCart((prev) => prev.filter((l) => !idSet.has(l.id)));
    setLastVoiceLineIds([]);
    setVoiceStatus('Undid last voice addition.');
  }

  if (receipt) {
    return (
      <div className="flex justify-center py-8">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
          <div className="bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 p-6 text-center text-white">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center mb-3 shadow-lg shadow-emerald-500/20">
              <Check className="w-8 h-8" strokeWidth={3} />
            </div>
            <h2 className="text-xl font-semibold">Sale Complete</h2>
            <p className="text-emerald-300 text-sm mt-1">{receipt.bill_number}</p>
            {receipt.id.startsWith('offline-') && (
              <span className="inline-block mt-2 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-200 text-[11px] font-medium">
                Saved Offline &middot; Queued for Auto-Sync
              </span>
            )}
          </div>
          <div className="p-6 space-y-1 text-sm">
            {(shop?.gst_number || shop?.fssai_number) && (
              <>
                <div className="pb-2 space-y-1">
                  {shop?.gst_number && (
                    <div className="flex justify-between text-slate-500">
                      <span>GSTIN</span>
                      <span className="font-mono text-slate-700">{shop.gst_number}</span>
                    </div>
                  )}
                  {shop?.fssai_number && (
                    <div className="flex justify-between text-slate-500">
                      <span>FSSAI</span>
                      <span className="font-mono text-slate-700">{shop.fssai_number}</span>
                    </div>
                  )}
                </div>
                <div className="border-t border-dashed my-2" />
              </>
            )}
            <div className="flex justify-between text-slate-500">
              <span>Date</span>
              <span>{new Date(receipt.created_at).toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>Customer</span>
              <span>{receipt.customer_name}</span>
            </div>
            {receipt.customer_phone && (
              <div className="flex justify-between text-slate-500">
                <span>Phone</span>
                <span>{receipt.customer_phone}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-500">
              <span>Payment</span>
              <span>{receipt.payment_method}</span>
            </div>
            {receiptKotTokens.length > 0 && (
              <div className="flex justify-between text-slate-500">
                <span>KOT Token No.</span>
                <span className="font-semibold text-slate-800">
                  {receiptKotTokens.join(', ')}
                </span>
              </div>
            )}
            <div className="border-t border-dashed my-3" />
            {receipt.bill_items?.map((item, i) => (
              <div key={i} className="flex justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-slate-900">{item.product_name}</p>
                  <p className="text-xs text-slate-400">
                    {item.quantity} × {formatMoney(item.unit_price, shop)}
                  </p>
                </div>
                <span className="shrink-0">{formatMoney(item.line_total, shop)}</span>
              </div>
            ))}
            <div className="border-t border-dashed my-3" />
            <div className="flex justify-between text-slate-500">
              <span>Total Price</span>
              <span>{formatMoney(receipt.subtotal, shop)}</span>
            </div>
            {receipt.discount > 0 && (
              <>
                <div className="flex justify-between text-emerald-600">
                  <span>Discount</span>
                  <span>-{formatMoney(receipt.discount, shop)}</span>
                </div>
                <div className="flex justify-between text-slate-700 font-medium">
                  <span>Offer Price</span>
                  <span>{formatMoney(round2(receipt.subtotal - receipt.discount), shop)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between text-slate-500">
              <span>Tax ({taxRatePct}%)</span>
              <span>{formatMoney(receipt.tax, shop)}</span>
            </div>
            <div className="flex justify-between text-lg font-semibold text-slate-900 pt-2">
              <span>Total</span>
              <span>{formatMoney(receipt.total, shop)}</span>
            </div>
          </div>
          <div className="p-6 pt-0 space-y-2.5">
            {kotAllowed && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-2">
                <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-amber-900">
                    <UtensilsCrossed className="w-3.5 h-3.5 text-amber-700" />
                    Include KOT with POS Bill
                  </span>
                  <input
                    type="checkbox"
                    checked={includeKot}
                    onChange={(e) => setIncludeKot(e.target.checked)}
                    className="h-4 w-4 accent-emerald-600 rounded"
                  />
                </label>
                {includeKot && (
                  <input
                    value={kotNote}
                    onChange={(e) => setKotNote(e.target.value)}
                    placeholder="Optional Table / Kitchen note (e.g. Table 4, Less spicy)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-amber-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400/30"
                  />
                )}
              </div>
            )}
            <div className={kotAllowed ? 'grid grid-cols-2 gap-2.5' : 'flex'}>
              <button
                type="button"
                onClick={() => {
                  let finalTokens = receiptKotTokens;
                  let finalTokenNo: string | undefined;
                  if (kotAllowed && includeKot && receiptKotItems.length > 0) {
                    finalTokenNo = allocateNextKotToken(shop?.id);
                    finalTokens = Array.from(new Set([...receiptKotTokens, finalTokenNo]));
                    setReceiptKotTokens(finalTokens);
                    saveBillKotTokens(receipt.bill_number, finalTokens);
                    setReceiptKotItems([]);
                  }
                  printReceipt({
                    bill: receipt,
                    items: receipt.bill_items ?? [],
                    shop,
                    includeKot: Boolean(finalTokenNo),
                    kotNote,
                    kotItems: receiptKotItems,
                    kotTokens: finalTokens,
                    kotTokenNo: finalTokenNo,
                    customerNotes: receiptNotes,
                  });
                }}
                className="flex-1 py-3 px-3 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors inline-flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" />
                {kotAllowed && includeKot && receiptKotItems.length > 0
                  ? 'POS + KOT Print'
                  : 'POS Print (80mm)'}
              </button>
              {kotAllowed && (
                <button
                  type="button"
                  onClick={() => {
                    const tokenNo = allocateNextKotToken(shop?.id);
                    const nextTokens = Array.from(new Set([...receiptKotTokens, tokenNo]));
                    setReceiptKotTokens(nextTokens);
                    saveBillKotTokens(receipt.bill_number, nextTokens);
                    const itemsForKot =
                      receiptKotItems.length > 0
                        ? receiptKotItems
                        : (receipt.bill_items ?? []);
                    setReceiptKotItems([]);
                    printKot({
                      bill: receipt,
                      items: itemsForKot,
                      shop,
                      kotNote: [kotNote.trim(), receiptNotes].filter(Boolean).join(' · '),
                      tokenNo,
                    });
                  }}
                  className="py-3 px-3 rounded-xl bg-amber-500 text-slate-950 text-sm font-semibold hover:bg-amber-600 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <UtensilsCrossed className="w-4 h-4" /> KOT Only
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setKotNote('');
                setReceiptNotes('');
                setReceiptKotItems([]);
                setReceiptKotTokens([]);
                setReceipt(null);
              }}
              className="w-full py-3 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
            >
              New Sale
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Bar: Context/Search Left + Bold Large Mode Buttons Top Right */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          {entryMode === 'catalog' ? (
            <div className="relative max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search items by name or code..."
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 bg-white text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
              />
            </div>
          ) : entryMode === 'tables' && dineInEnabled ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold shadow-sm">
                Vacant: {Math.max(0, tableLabels.length - openTableOrders.length)}
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold shadow-sm">
                Occupied: {openTableOrders.length}
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          {dineInEnabled && (
            <button
              type="button"
              onClick={() => setEntryMode('tables')}
              className={`inline-flex items-center gap-2.5 px-5 py-3 rounded-xl text-sm font-bold shadow-sm hover:shadow-md transition-all ${entryMode === 'tables' || (entryMode === 'catalog' && activeTable !== null)
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-800 hover:border-slate-400'
                }`}
            >
              <LayoutGrid className="w-4 h-4 shrink-0" />
              <span>Dine-In</span>
              {openTableOrders.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-500 text-slate-950">
                  {openTableOrders.length}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleSelectPickup}
            className={`inline-flex items-center gap-2.5 px-5 py-3 rounded-xl text-sm font-bold shadow-sm hover:shadow-md transition-all ${entryMode === 'catalog' && activeTable === null
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-800 hover:border-slate-400'
              }`}
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span>Pickup</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setVoiceOpen(false);
              setEntryMode('custom');
            }}
            className={`inline-flex items-center gap-2.5 px-5 py-3 rounded-xl text-sm font-bold shadow-sm hover:shadow-md transition-all ${entryMode === 'custom' && !voiceOpen && !listening
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-800 hover:border-slate-400'
              }`}
          >
            <FileEdit className="w-4 h-4 shrink-0" />
            <span>Custom Bill</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEntryMode('custom');
              setVoiceOpen(true);
              if (speechSupported && !listening) startVoiceListening();
            }}
            className={`inline-flex items-center gap-2.5 px-5 py-3 rounded-xl text-sm font-bold shadow-sm hover:shadow-md transition-all ${listening
                ? 'bg-red-600 text-white animate-pulse'
                : entryMode === 'custom' && voiceOpen
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100'
              }`}
          >
            <Mic className="w-4 h-4 shrink-0" />
            <span>{listening ? 'Listening...' : 'Voice Bill'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-5 items-start">
        {/* Product picker / Dine-In tables / Custom billing */}
        <div className="min-w-0">

        {dineInEnabled && activeTable && entryMode !== 'tables' && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950 text-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-semibold">
                {activeTable}
              </span>
              <div className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                <span>Guests:</span>
                <button
                  type="button"
                  onClick={() => setGuestCount((g) => Math.max(1, g - 1))}
                  className="w-6 h-6 rounded-md bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                  aria-label="Decrease guest count"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="w-5 text-center font-semibold text-white">{guestCount}</span>
                <button
                  type="button"
                  onClick={() => setGuestCount((g) => Math.min(99, g + 1))}
                  className="w-6 h-6 rounded-md bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                  aria-label="Increase guest count"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEntryMode('tables')}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors"
              >
                All Tables
              </button>
              <button
                type="button"
                onClick={handleSelectPickup}
                className="px-2.5 py-1 rounded-lg border border-white/15 hover:bg-white/10 text-xs text-slate-300 hover:text-white transition-colors"
              >
                Switch to Pickup
              </button>
            </div>
          </div>
        )}

        {entryMode === 'tables' && dineInEnabled ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-3 rounded-2xl border border-slate-200">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Dine-In Floor Plan</h2>
                <p className="text-xs text-slate-500">
                  Tap a vacant table to start taking an order, or tap an occupied table to add items or settle the bill.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
                  Vacant: {Math.max(0, tableLabels.length - openTableOrders.length)}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                  Occupied: {openTableOrders.length}
                </span>
              </div>
            </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
                {tableLabels.map((label) => {
                  const order = orderByTable.get(label);
                  const isSelected = activeTable === label;
                  const itemCount =
                    order?.items.reduce((s, item) => s + (item.quantity || 0), 0) ?? 0;
                  const orderSubtotal =
                    order?.items.reduce((s, item) => s + item.price * item.quantity, 0) ?? 0;

                  return (
                    <div
                      key={label}
                      className={`aspect-square min-h-[160px] rounded-2xl border p-4 flex flex-col justify-between transition-all duration-200 shadow-md hover:shadow-xl hover:-translate-y-0.5 ${order
                        ? isSelected
                            ? 'bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white border-emerald-400 shadow-slate-900/30 ring-2 ring-emerald-500/30'
                            : 'bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white border-slate-800 hover:border-emerald-500/60 shadow-slate-900/20'
                        : isSelected
                            ? 'bg-emerald-50/70 border-emerald-500 text-slate-900 shadow-emerald-500/15 ring-2 ring-emerald-500/20'
                            : 'bg-white border-slate-200 hover:border-emerald-400 shadow-slate-200/80 text-slate-900'
                        }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectTable(label)}
                        className="text-left w-full flex-1 flex flex-col justify-between"
                      >
                          <div className="flex items-center justify-between gap-2 w-full">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide ${order
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                                : 'bg-slate-100 text-slate-500'
                                }`}
                            >
                              {order ? 'Occupied' : 'Vacant'}
                            </span>
                            {order && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                <Clock className="w-3 h-3" />
                                {formatElapsedTime(order.created_at)}
                              </span>
                            )}
                          </div>

                              <div className="my-auto py-1">
                                <p className="font-bold text-lg tracking-tight">{label}</p>
                                {order ? (
                                  <p className="text-sm font-bold text-emerald-300 mt-0.5">
                                    {formatMoney(orderSubtotal, shop)}
                                  </p>
                                ) : (
                                  <p className="text-xs text-slate-400 mt-0.5">Tap to start order</p>
                                )}
                                {order?.customer_name && (
                                  <p className="text-[11px] text-slate-400 truncate mt-0.5">
                                    {order.customer_name}
                                  </p>
                                )}
                              </div>

                              {order && (
                                <div className="flex items-center justify-between text-xs text-slate-300 w-full">
                                  <span className="inline-flex items-center gap-1">
                                    <Users className="w-3.5 h-3.5 text-emerald-400" />
                                    {order.guest_count} guests
                                  </span>
                                  <span className="text-[11px] text-slate-400">
                                    {itemCount} {itemCount === 1 ? 'item' : 'items'}
                                  </span>
                                </div>
                        )}
                            </button>

                              {order ? (
                                <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleSelectTable(label)}
                                    className="text-xs font-medium text-emerald-300 hover:text-emerald-200"
                                  >
                                    Open / Add →
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleClearTableOrder(label)}
                                    className="text-[11px] text-slate-400 hover:text-red-300 transition-colors"
                                    title="Cancel and clear table order"
                                  >
                                    Clear
                                  </button>
                                </div>
                              ) : (
                                <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-xs font-medium text-emerald-700">
                                  <span>Available</span>
                                  <span>Open →</span>
                                </div>
                              )}
                            </div>
                          );
                })}
                        </div>
                    </div>
                  ) : entryMode === 'custom' ? (
                <div className="space-y-4">
                  {/* Voice Command Custom Bill Assistant */}
                  <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                    <div className="px-5 py-3.5 bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950 text-white flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
                          <Sparkles className="w-4 h-4 text-emerald-300" />
                        </div>
                        <div>
                          <h2 className="text-sm font-semibold leading-tight">
                            Voice Command Custom Bill
                          </h2>
                          <p className="text-[11px] text-slate-300">
                            Speak items, prices, offer discounts, customer, or payment mode hands-free.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          aria-label="Voice recognition language"
                          value={voiceLang}
                          onChange={(e) => setVoiceLang(e.target.value as 'en-IN' | 'en-US' | 'en-GB')}
                          disabled={listening}
                          className="px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs text-white focus:outline-none"
                        >
                          <option value="en-IN" className="text-slate-900">English (India)</option>
                          <option value="en-US" className="text-slate-900">English (US)</option>
                          <option value="en-GB" className="text-slate-900">English (UK)</option>
                        </select>

                        <button
                          type="button"
                          onClick={listening ? stopVoiceListening : startVoiceListening}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${listening
                            ? 'bg-red-500 text-white hover:bg-red-600'
                            : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                            }`}
                        >
                          {listening ? (
                            <>
                              <MicOff className="w-3.5 h-3.5" /> Stop Mic
                            </>
                          ) : (
                            <>
                              <Mic className="w-3.5 h-3.5" /> Speak Command
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {(voiceOpen || listening || voiceInput || voiceStatus || voiceError) && (
                      <div className="p-4 sm:p-5 space-y-3">
                        {!speechSupported && (
                          <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                            Live microphone speech recognition is unavailable in this browser (supported in Chrome, Edge, and Safari). You can still type or dictate via your keyboard mic below.
                          </p>
                        )}

                        {listening && (
                          <div
                            aria-live="polite"
                            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700"
                          >
                            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping shrink-0" />
                            <span className="font-medium">
                              {interimTranscript || 'Listening... say e.g. "2 Cotton Kurta at 500 10% off"'}
                            </span>
                          </div>
                        )}

                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={voiceInput}
                            onChange={(e) => {
                              setVoiceInput(e.target.value);
                              if (voiceError) setVoiceError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                applyVoiceCommand(voiceInput);
                              }
                            }}
                            placeholder='Spoken or typed command (e.g. "2 Kurta 500 and 1 Jeans 1200 10% off")'
                            className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                          />
                          <button
                            type="button"
                            onClick={() => applyVoiceCommand(voiceInput)}
                            disabled={!voiceInput.trim()}
                            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 transition-colors shrink-0"
                          >
                            Add via Command
                          </button>
                        </div>

                        {voiceStatus && (
                          <div
                            role="status"
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800"
                          >
                            <span>{voiceStatus}</span>
                            {lastVoiceLineIds.length > 0 && (
                              <button
                                type="button"
                                onClick={handleUndoVoiceAdd}
                                className="inline-flex items-center gap-1 font-semibold text-emerald-900 hover:underline"
                              >
                                <RotateCcw className="w-3 h-3" /> Undo
                              </button>
                            )}
                          </div>
                        )}

                        {voiceError && (
                          <div
                            role="alert"
                            className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-xs text-red-600"
                          >
                            {voiceError}
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <p className="text-[11px] font-medium text-slate-400">
                            Sample commands (tap to run or speak):
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {VOICE_EXAMPLES.map((ex) => (
                              <button
                                key={ex}
                                type="button"
                                onClick={() => {
                                  setVoiceInput(ex);
                                  applyVoiceCommand(ex);
                                }}
                                className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-[11px] text-slate-700 transition-colors"
                              >
                                &ldquo;{ex}&rdquo;
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <form
                    onSubmit={handleAddCustomItem}
                    className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4"
                  >
                    <div>
                      <h2 className="font-semibold text-slate-900">Custom Item Billing</h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Enter item details below. Filling Offer Price auto-fills Discount %, and filling Discount % auto-calculates Offer Price.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="block sm:col-span-2">
                        <span className="block text-xs font-medium text-slate-500 mb-1.5">
                          Item name
                        </span>
                        <input
                          value={customName}
                          onChange={(e) => {
                            setCustomName(e.target.value);
                            if (customError) setCustomError(null);
                          }}
                          placeholder="e.g. Designer Kurta / Loose Rice 5 kg"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                        />
                      </label>

                      <label className="block">
                        <span className="block text-xs font-medium text-slate-500 mb-1.5">
                          Quantity
                        </span>
                        <input
                          value={customQty}
                          onChange={(e) => {
                            setCustomQty(e.target.value.replace(/[^0-9]/g, ''));
                            if (customError) setCustomError(null);
                          }}
                          inputMode="numeric"
                          placeholder="1"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="block">
                        <span className="block text-xs font-medium text-slate-500 mb-1.5">
                          Price (per unit)
                        </span>
                        <input
                          value={customPrice}
                          onChange={(e) => handleCustomPriceChange(e.target.value)}
                          inputMode="decimal"
                          placeholder="0.00"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                        />
                      </label>

                      <label className="block">
                        <span className="block text-xs font-medium text-slate-500 mb-1.5">
                          Offer price (per unit)
                        </span>
                        <input
                          value={customOfferPrice}
                          onChange={(e) => handleCustomOfferChange(e.target.value)}
                          inputMode="decimal"
                          placeholder="Optional"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                        />
                      </label>

                      <label className="block">
                        <span className="block text-xs font-medium text-slate-500 mb-1.5">
                          Discount (%)
                        </span>
                        <div className="relative">
                          <input
                            value={customDiscountPct}
                            onChange={(e) => handleCustomDiscountChange(e.target.value)}
                            inputMode="decimal"
                            placeholder="0"
                            className="w-full pl-3 pr-7 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                            %
                          </span>
                        </div>
                      </label>
                    </div>

                    {(() => {
                      const p = parseFloat(customPrice);
                      const q = parseInt(customQty, 10);
                      const hasOffer = customOfferPrice.trim() !== '';
                      const o = hasOffer ? parseFloat(customOfferPrice) : p;
                      if (!Number.isFinite(p) || p <= 0 || !Number.isInteger(q) || q <= 0) {
                        return null;
                      }
                      const unit = Number.isFinite(o) && o >= 0 ? o : p;
                      const lineTotal = round2(unit * q);
                      const saved = round2(Math.max(p - unit, 0) * q);
                      return (
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-slate-600">
                            Unit price: <strong className="text-slate-900">{formatMoney(unit, shop)}</strong>
                            {saved > 0 && (
                              <span className="ml-2 text-emerald-600 font-medium">
                                (Save {formatMoney(saved, shop)})
                              </span>
                            )}
                          </span>
                          <span className="text-sm font-semibold text-slate-900">
                            Line total: {formatMoney(lineTotal, shop)}
                          </span>
                        </div>
                      );
                    })()}

                    {customError && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs">
                        {customError}
                      </div>
                    )}

                    <button
                      type="submit"
                      className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2"
                    >
                      <Plus className="w-4 h-4" /> Add Item to Bill
                    </button>
                  </form>
                </div>
                ) : (
                <div className="grid grid-cols-1 md:grid-cols-[176px_1fr] gap-4 items-start">
                  {/* Left Categories Menu */}
                  <nav
                    aria-label="Product categories"
                    className="bg-white rounded-2xl border border-slate-200 p-2 md:sticky md:top-20 max-h-[calc(100vh-8rem)] overflow-y-auto"
                  >
                    <p className="px-2.5 pt-1 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Categories
                    </p>
                    <div className="flex flex-row md:flex-col flex-wrap md:flex-nowrap gap-1">
                      {categories.map((c) => {
                        const count =
                          c === 'All'
                            ? products.length
                            : products.filter((p) => p.category === c).length;
                        const active = category === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => {
                              setCategory(c);
                              setSubCategory('All');
                            }}
                            className={`md:w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium text-left transition-colors ${
                              active
                                ? 'bg-slate-900 text-white shadow-sm'
                                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                            }`}
                          >
                            <span className="truncate">{c}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                                active
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </nav>

                  {/* Sub-categories + Products Grid */}
                  <div className="min-w-0">
                    {subCategories.length > 0 && (
                      <div className="flex gap-1.5 mb-3 overflow-x-auto pb-1">
                        {subCategories.map((sc) => (
                          <button
                            key={sc}
                            onClick={() => setSubCategory(sc)}
                            className={`px-3 py-1 rounded-full text-xs whitespace-nowrap transition-colors ${subCategory === sc
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white border border-slate-200 text-slate-500 hover:border-slate-400'
                              }`}
                          >
                            {sc}
                          </button>
                        ))}
                      </div>
                    )}

                    {filtered.length === 0 ? (
                      <div className="bg-white rounded-2xl border border-slate-200 text-center py-16 text-slate-400">
                        <p>
                          {products.length === 0
                            ? 'No products in your inventory yet. Add products in the Inventory tab to start billing.'
                            : 'No products match your search.'}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 xl:grid-cols-3 gap-3">
                      {productGroups.map((group) => {
                        if (group.variants.length === 1) {
                          const p = group.variants[0];
                          const inCart = cart.find((l) => l.product?.id === p.id);
                          const out = p.stock <= 0;
                          return (
                            <button
                              key={p.id}
                              onClick={() => addToCart(p)}
                              disabled={out}
                              className={`text-left p-4 rounded-2xl border bg-white transition-all ${out
                                ? 'border-slate-200 opacity-50 cursor-not-allowed'
                                : 'border-slate-200 hover:border-slate-900 hover:shadow-md active:scale-[0.98]'
                                } ${inCart ? 'ring-2 ring-emerald-500 border-transparent' : ''}`}
                            >
                              <div className="flex items-start justify-between gap-2 mb-2">
                                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wide">
                                  {p.sub_category ? `${p.category} · ${p.sub_category}` : p.category}
                                </span>
                                {inCart && (
                                  <span className="w-5 h-5 rounded-full bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                                    {inCart.quantity}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="font-medium text-sm text-slate-900 leading-snug line-clamp-2">
                                  {p.name}
                                </p>
                                {p.unit_label && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium shrink-0">
                                    {p.unit_label}
                                  </span>
                                )}
                              </div>
                              <div className="mt-3 flex items-center justify-between">
                                <span className="font-semibold text-slate-900">
                                  {formatMoney(p.price, shop)}
                                </span>
                                <span
                                  className={`text-xs ${out
                                    ? 'text-red-500 font-medium'
                                    : p.stock <= p.low_stock_threshold
                                      ? 'text-amber-600 font-medium'
                                      : 'text-slate-400'
                                    }`}
                                >
                                  {out ? 'Out of stock' : `${p.stock} left`}
                                </span>
                              </div>
                            </button>
                          );
                        }

                        const activeId = selectedVariantByGroup[group.key];
                        const active =
                          group.variants.find((v) => v.id === activeId) ??
                          group.variants.find((v) => v.stock > 0) ??
                          group.variants[0];
                        const totalInCart = group.variants.reduce((sum, v) => {
                          const line = cart.find((l) => l.product?.id === v.id);
                          return sum + (line?.quantity ?? 0);
                        }, 0);
                        const out = active.stock <= 0;

                        return (
                          <div
                            key={group.key}
                            className={`p-4 rounded-2xl border bg-white flex flex-col justify-between transition-all ${totalInCart > 0
                              ? 'ring-2 ring-emerald-500 border-transparent'
                              : 'border-slate-200 hover:border-slate-400'
                              }`}
                          >
                            <div>
                              <div className="flex items-start justify-between gap-2 mb-2">
                                <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wide">
                                  {group.subCategory ? `${group.category} · ${group.subCategory}` : group.category}
                                </span>
                                {totalInCart > 0 && (
                                  <span className="w-5 h-5 rounded-full bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                                    {totalInCart}
                                  </span>
                                )}
                              </div>
                              <p className="font-medium text-sm text-slate-900 leading-snug line-clamp-2 mb-2.5">
                                {group.name}
                              </p>
                              <div className="flex flex-wrap gap-1.5 mb-3">
                                {group.variants.map((v) => {
                                  const isSelected = v.id === active.id;
                                  const vCart = cart.find((l) => l.product?.id === v.id)?.quantity ?? 0;
                                  return (
                                    <button
                                      key={v.id}
                                      type="button"
                                      onClick={() =>
                                        setSelectedVariantByGroup((prev) => ({
                                          ...prev,
                                          [group.key]: v.id,
                                        }))
                                      }
                                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${isSelected
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : v.stock <= 0
                                          ? 'bg-slate-50 text-slate-300 border-slate-200 line-through'
                                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                                        }`}
                                    >
                                      {v.unit_label}
                                      {vCart > 0 ? ` (${vCart})` : ''}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                              <div>
                                <p className="font-semibold text-sm text-slate-900">
                                  {formatMoney(active.price, shop)}
                                </p>
                                <p
                                  className={`text-[11px] ${out
                                    ? 'text-red-500 font-medium'
                                    : active.stock <= active.low_stock_threshold
                                      ? 'text-amber-600 font-medium'
                                      : 'text-slate-400'
                                    }`}
                                >
                                  {out ? 'Out of stock' : `${active.stock} left`}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => addToCart(active)}
                                disabled={out}
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                              >
                                + Add
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  </div>
                </div>
          )}
              </div>

              {/* Cart */}
              <div className="bg-white rounded-2xl border border-slate-200 flex flex-col h-fit lg:sticky lg:top-20 max-h-[calc(100vh-6rem)]">
                <div className="flex items-center gap-2 p-4 border-b border-slate-100">
                  <ShoppingCart className="w-5 h-5 text-slate-500" />
                  <h2 className="font-semibold text-slate-900">Current Sale</h2>
                  {activeTable ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                      {activeTable}
                    </span>
                  ) : dineInEnabled ? (
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold">
                      Pickup
                    </span>
                  ) : null}
                  {cart.length > 0 && (
                    <span className="ml-auto text-sm text-slate-400">
                      {cart.reduce((s, l) => s + l.quantity, 0)} items
                    </span>
                  )}
                </div>

                {cart.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center py-12 text-slate-300">
                    <ShoppingCart className="w-12 h-12 mb-3" />
                    <p className="text-sm text-slate-400">Tap products or add a custom item</p>
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                    {cart.map((l) => {
                      const sentQty = Math.max(0, l.kotSentQty ?? 0);
                      const newForKot = Math.max(0, l.quantity - sentQty);
                      return (
                        <div key={l.id} className="p-4 flex items-center gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-sm font-medium text-slate-900 truncate">
                                {l.name}
                                {l.unitLabel ? ` (${l.unitLabel})` : ''}
                              </p>
                              {kotAllowed && hasPreviouslySentKot && newForKot > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                                  +{newForKot} KOT
                                </span>
                              )}
                              {kotAllowed && sentQty > 0 && newForKot === 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-medium">
                                  KOT sent
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-400">
                              {formatMoney(l.price, shop)} each
                              {l.originalPrice && l.discountPct ? (
                                <span className="ml-1.5 text-emerald-600">
                                  (was {formatMoney(l.originalPrice, shop)}, {l.discountPct}% off)
                                </span>
                              ) : null}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => changeQty(l.id, -1)}
                              className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-7 text-center text-sm font-medium">{l.quantity}</span>
                            <button
                              onClick={() => changeQty(l.id, 1)}
                              disabled={l.maxStock !== null && l.quantity >= l.maxStock}
                              className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 disabled:opacity-30"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <span className="text-sm font-semibold w-16 text-right">
                              {formatMoney(l.price * l.quantity, shop)}
                            </span>
                            <button
                              onClick={() => removeLine(l.id)}
                              className="text-slate-300 hover:text-red-500 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="border-t border-slate-100 p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Customer name"
                      className="px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                    />
                    <input
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="Phone (optional)"
                      className="px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                    />
                  </div>
                  <input
                    value={customerNotes}
                    onChange={(e) => setCustomerNotes(e.target.value)}
                    placeholder="Customer notes on bill (optional)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <label className="block">
                      <span className="block text-[11px] text-slate-400 mb-1">Offer price</span>
                      <input
                        value={displayedBillOffer}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                          if (cleaned === '') {
                            setBillOfferPrice('');
                            setDiscount('');
                            setBillLastEdited(null);
                            return;
                          }
                          setBillLastEdited('offer');
                          setBillOfferPrice(cleaned);
                        }}
                        placeholder={subtotal > 0 ? String(round2(subtotal)) : '0.00'}
                        inputMode="decimal"
                        disabled={subtotal <= 0}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 disabled:bg-slate-50"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-[11px] text-slate-400 mb-1">Discount %</span>
                      <div className="relative">
                        <input
                          value={displayedBillDiscount}
                          onChange={(e) => {
                            const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                            if (cleaned === '') {
                              setDiscount('');
                              setBillOfferPrice('');
                              setBillLastEdited(null);
                              return;
                            }
                            const num = parseFloat(cleaned);
                            setBillLastEdited('discount');
                            setDiscount(!isNaN(num) && num > 100 ? '100' : cleaned);
                          }}
                          placeholder="0"
                          inputMode="decimal"
                          disabled={subtotal <= 0}
                          className="w-full pl-2.5 pr-6 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 disabled:bg-slate-50"
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                          %
                        </span>
                      </div>
                    </label>
                    <label className="block">
                      <span className="block text-[11px] text-slate-400 mb-1">Payment</span>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                      >
                        <option>Cash</option>
                        <option>Card</option>
                        <option>UPI</option>
                        <option>Other</option>
                      </select>
                    </label>
                  </div>

                  <div className="space-y-1.5 text-sm pt-1">
                    <div className="flex justify-between text-slate-500">
                      <span>Total Price</span>
                      <span>{formatMoney(subtotal, shop)}</span>
                    </div>
                    {discountValue > 0 && (
                      <>
                        <div className="flex justify-between text-emerald-600">
                          <span>Discount ({discountPct}%)</span>
                          <span>-{formatMoney(discountValue, shop)}</span>
                        </div>
                        <div className="flex justify-between text-slate-700 font-medium">
                          <span>Offer Price</span>
                          <span>{formatMoney(offerSubtotal, shop)}</span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between text-slate-500">
                      <span>Tax ({taxRatePct}%)</span>
                      <span>{formatMoney(tax, shop)}</span>
                    </div>
                    <div className="flex justify-between text-lg font-semibold text-slate-900 pt-1">
                      <span>Total</span>
                      <span>{formatMoney(total, shop)}</span>
                    </div>
                  </div>

                  {tableNotice && (
                    <div className="flex items-center gap-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                      <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                      {tableNotice}
                    </div>
                  )}

                  {error && (
                    <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 text-red-600 text-xs">
                      <X className="w-4 h-4 shrink-0 mt-0.5" />
                      {error}
                    </div>
                  )}

                  {kotAllowed && (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-[1fr_auto] gap-2">
                        <input
                          value={kotNote}
                          onChange={(e) => setKotNote(e.target.value)}
                          placeholder="Table / KOT note (optional)"
                          className="px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                        />
                        <button
                          type="button"
                          disabled={cart.length === 0 || pendingKotQty === 0}
                          onClick={() => void handlePrintKotOnly(false)}
                          className="px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-600 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5"
                          title={
                            pendingKotQty > 0
                              ? 'Print KOT for latest unsent items'
                              : 'All current items already sent to KOT'
                          }
                        >
                          <UtensilsCrossed className="w-3.5 h-3.5" />
                          {pendingKotQty > 0 ? `Print KOT (${pendingKotQty})` : 'KOT Sent'}
                        </button>
                      </div>
                      {hasPreviouslySentKot && (
                        <div className="flex items-center justify-between text-[11px] px-1">
                          <span className="text-slate-500">
                            {cartKotTokens.length > 0 && (
                              <strong className="text-slate-700 mr-1.5">
                                Tokens: {cartKotTokens.join(', ')} ·
                              </strong>
                            )}
                            {pendingKotQty > 0
                              ? `Next KOT: ${pendingKotQty} item${pendingKotQty === 1 ? '' : 's'}.`
                              : 'All sent to KOT.'}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handlePrintKotOnly(true)}
                            className="text-amber-700 hover:text-amber-800 font-medium underline shrink-0"
                          >
                            Reprint Full KOT
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {dineInEnabled && activeTable ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveTableOrder(false)}
                          disabled={cart.length === 0 || savingTable || submitting}
                          className="py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-1.5"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {savingTable ? 'Saving...' : 'Hold / Save Table'}
                        </button>
                        {kotAllowed ? (
                          <button
                            type="button"
                            onClick={() => void handleSaveTableOrder(true)}
                            disabled={cart.length === 0 || savingTable || submitting}
                            className="py-2.5 px-3 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-1.5"
                          >
                            <UtensilsCrossed className="w-3.5 h-3.5" />
                            {pendingKotQty > 0 ? `Save & KOT (${pendingKotQty})` : 'Save Table'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleClearTableOrder(activeTable)}
                            disabled={savingTable || submitting}
                            className="py-2.5 px-3 rounded-xl border border-slate-200 text-slate-600 text-xs font-medium hover:bg-slate-50 transition-colors"
                          >
                            Clear Table
                          </button>
                        )}
                      </div>
                      <button
                        onClick={handleCheckout}
                        disabled={cart.length === 0 || submitting}
                        className="w-full py-3 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        {submitting
                          ? 'Settling...'
                          : `Settle ${activeTable} · ${formatMoney(total, shop)}`}
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={handleCheckout}
                      disabled={cart.length === 0 || submitting}
                      className="w-full py-3 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      {submitting ? 'Processing...' : `Charge ${formatMoney(total, shop)}`}
                    </button>
                  )}
                </div>
              </div>
      </div>
    </div>
  );
}
