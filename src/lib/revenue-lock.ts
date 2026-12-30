import { supabase } from '@/lib/supabase';

function storageKey(shopId: string): string {
  return `pos_revenue_lock_hash_${shopId}`;
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Simple fallback if SubtleCrypto is unavailable in non-secure context
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16);
}

export function hasCustomRevenuePasscode(shopId?: string | null): boolean {
  if (!shopId) return false;
  try {
    return Boolean(localStorage.getItem(storageKey(shopId)));
  } catch {
    return false;
  }
}

export async function setCustomRevenuePasscode(
  shopId: string,
  passcode: string | null
): Promise<void> {
  try {
    if (!passcode || !passcode.trim()) {
      localStorage.removeItem(storageKey(shopId));
      return;
    }
    const hash = await sha256Hex(`${shopId}:${passcode}`);
    localStorage.setItem(storageKey(shopId), hash);
  } catch {
    // Ignore storage errors
  }
}

export async function verifyRevenuePassword(params: {
  password: string;
  userEmail: string | null;
  shopId?: string | null;
}): Promise<{ ok: boolean; error: string | null }> {
  const { password, userEmail, shopId } = params;
  if (!password) {
    return { ok: false, error: 'Please enter your password.' };
  }

  // Check custom sales/reports passcode if configured for this shop
  if (shopId) {
    try {
      const savedHash = localStorage.getItem(storageKey(shopId));
      if (savedHash) {
        const candidateHash = await sha256Hex(`${shopId}:${password}`);
        if (candidateHash === savedHash) {
          return { ok: true, error: null };
        }
      }
    } catch {
      // Ignore storage errors and fall through to account verification
    }
  }

  // Verify against the signed-in shop owner's Business Buddy account password
  if (!userEmail) {
    return { ok: false, error: 'Signed-in owner email not found. Please sign in again.' };
  }

  const { error } = await supabase.auth.signInWithPassword({
    email: userEmail,
    password,
  });

  if (error) {
    return { ok: false, error: 'Incorrect password. Please try again.' };
  }

  return { ok: true, error: null };
}

