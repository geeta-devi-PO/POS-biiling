import { useEffect, useState } from 'react';
import { MessageCircle, Printer, Send } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Bill, BillItem, Shop } from '@/lib/types';
import { printReceipt } from '@/lib/print-receipt';
import { getWhatsAppBillUrl, normalizeWhatsAppPhone } from '@/lib/whatsapp-bill';

interface BillActionsProps {
  bill: Bill;
  items: BillItem[];
  shop: Shop | null;
  disabled?: boolean;
  printButtonClassName?: string;
  onPhoneSaved?: (phone: string) => void;
}

export default function BillActions({
  bill,
  items,
  shop,
  disabled = false,
  printButtonClassName = 'bg-slate-900 text-white hover:bg-slate-800',
  onPhoneSaved,
}: BillActionsProps) {
  const [askPhone, setAskPhone] = useState(false);
  const [phoneInput, setPhoneInput] = useState(bill.customer_phone ?? '');
  const [phoneError, setPhoneError] = useState<string | null>(null);

  useEffect(() => {
    setAskPhone(false);
    setPhoneInput(bill.customer_phone ?? '');
    setPhoneError(null);
  }, [bill.id, bill.customer_phone]);

  function openWhatsApp(phone?: string) {
    const url = getWhatsAppBillUrl({ bill, items, shop, phoneOverride: phone });
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function handleWhatsAppClick() {
    if (bill.customer_phone && normalizeWhatsAppPhone(bill.customer_phone, shop?.currency_code)) {
      openWhatsApp(bill.customer_phone);
      return;
    }
    setPhoneError(null);
    setAskPhone((prev) => !prev);
  }

  async function handleSendWithPhone(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = phoneInput.trim();
    const normalized = normalizeWhatsAppPhone(trimmed, shop?.currency_code);
    if (!normalized || normalized.length < 7) {
      setPhoneError('Enter a valid WhatsApp number (with country code or 10-digit mobile).');
      return;
    }
    setPhoneError(null);
    openWhatsApp(trimmed);
    setAskPhone(false);

    if (trimmed !== (bill.customer_phone ?? '')) {
      const { error } = await supabase
        .from('bills')
        .update({ customer_phone: trimmed })
        .eq('id', bill.id);
      if (!error) {
        onPhoneSaved?.(trimmed);
      }
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={() => printReceipt({ bill, items, shop })}
          disabled={disabled}
          className={`flex-1 py-2.5 px-3 rounded-xl text-sm font-medium disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 ${printButtonClassName}`}
        >
          <Printer className="w-4 h-4" /> Print Bill
        </button>
        <button
          type="button"
          onClick={handleWhatsAppClick}
          disabled={disabled}
          className="flex-1 py-2.5 px-3 rounded-xl border border-emerald-600 bg-emerald-50 text-emerald-700 text-sm font-medium hover:bg-emerald-100 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
        >
          <MessageCircle className="w-4 h-4" /> WhatsApp
        </button>
      </div>

      {askPhone && (
        <form
          onSubmit={handleSendWithPhone}
          className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2"
        >
          <label className="block">
            <span className="block text-xs font-medium text-slate-600 mb-1">
              Customer WhatsApp number
            </span>
            <div className="flex gap-2">
              <input
                type="tel"
                inputMode="tel"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  if (phoneError) setPhoneError(null);
                }}
                placeholder="e.g. 9876543210"
                className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                autoFocus
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 inline-flex items-center gap-1.5 shrink-0"
              >
                <Send className="w-3.5 h-3.5" /> Send
              </button>
            </div>
          </label>
          {phoneError && <p className="text-xs text-red-600">{phoneError}</p>}
          <button
            type="button"
            onClick={() => {
              setAskPhone(false);
              openWhatsApp('');
            }}
            className="text-xs text-slate-500 hover:text-slate-900 underline"
          >
            Or open WhatsApp and pick contact manually
          </button>
        </form>
      )}
    </div>
  );
}

