import { supabase } from '@/lib/supabase';

export interface CustomBankLogo {
  slug: string;
  name: string;
  keywords: string[];
  imageUrl: string;
  updatedAt: string;
}

const STORAGE_CACHE_KEY = 'kaxxa_custom_bank_logos_v1';
const EVENT_NAME = 'kaxxa_bank_logos_updated';

let memoryLogos: CustomBankLogo[] | null = null;
let inflightFetch: Promise<CustomBankLogo[]> | null = null;

function readLocalCache(): CustomBankLogo[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalCache(logos: CustomBankLogo[]) {
  memoryLogos = logos;
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(logos));
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: logos }));
  } catch {}
}

export function getCachedCustomBankLogos(): CustomBankLogo[] {
  if (memoryLogos !== null) return memoryLogos;
  const local = readLocalCache();
  if (local.length > 0) {
    memoryLogos = local;
    return local;
  }
  return [];
}

export function subscribeCustomBankLogos(cb: (logos: CustomBankLogo[]) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<CustomBankLogo[]>).detail;
    if (Array.isArray(detail)) cb(detail);
  };
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}

export async function fetchCustomBankLogos(force = false): Promise<CustomBankLogo[]> {
  if (!force && memoryLogos !== null && memoryLogos.length > 0) {
    return memoryLogos;
  }
  if (!force && inflightFetch) {
    return inflightFetch;
  }

  inflightFetch = (async () => {
    try {
      const res = await fetch('/api/bank-logos', { cache: 'no-store' });
      if (!res.ok) return getCachedCustomBankLogos();
      const data = await res.json();
      const logos = Array.isArray(data?.logos) ? (data.logos as CustomBankLogo[]) : [];
      writeLocalCache(logos);
      return logos;
    } catch {
      return getCachedCustomBankLogos();
    } finally {
      inflightFetch = null;
    }
  })();

  return inflightFetch;
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) {
      headers['Authorization'] = `Bearer ${session.access_token}`;
    }
    if (session?.user?.email) {
      headers['x-user-email'] = session.user.email;
    }
  } catch {}
  return headers;
}

export async function uploadCustomBankLogo(payload: {
  name: string;
  keywords: string[];
  imageDataUrl: string;
}): Promise<{ logos: CustomBankLogo[]; error?: string }> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/bank-logos', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { logos: getCachedCustomBankLogos(), error: data?.error || 'Erro ao enviar logo.' };
  }
  const logos = Array.isArray(data?.logos) ? (data.logos as CustomBankLogo[]) : [];
  writeLocalCache(logos);
  return { logos };
}

export async function deleteCustomBankLogo(slug: string): Promise<{ logos: CustomBankLogo[]; error?: string }> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch(`/api/bank-logos?slug=${encodeURIComponent(slug)}`, {
    method: 'DELETE',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { logos: getCachedCustomBankLogos(), error: data?.error || 'Erro ao remover logo.' };
  }
  const logos = Array.isArray(data?.logos) ? (data.logos as CustomBankLogo[]) : [];
  writeLocalCache(logos);
  return { logos };
}

function normalizeText(value: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function findMatchingCustomLogo(
  rawName: string,
  logos: CustomBankLogo[]
): CustomBankLogo | null {
  if (!rawName || !logos.length) return null;
  const target = normalizeText(rawName);
  const compactTarget = target.replace(/[^a-z0-9]/g, '');
  if (!target) return null;

  for (const logo of logos) {
    const slugNorm = normalizeText(logo.slug);
    const nameNorm = normalizeText(logo.name);
    if (slugNorm && (target.includes(slugNorm) || compactTarget.includes(slugNorm))) {
      return logo;
    }
    if (nameNorm && target.includes(nameNorm)) {
      return logo;
    }
    if (Array.isArray(logo.keywords)) {
      for (const kw of logo.keywords) {
        const kwNorm = normalizeText(kw);
        if (kwNorm && target.includes(kwNorm)) {
          return logo;
        }
      }
    }
  }
  return null;
}
