import { authedFetch } from './authedFetch';
export async function dbProxySelect<T = any>(
  table: string,
  userId: string
): Promise<T[] | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await authedFetch('/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'select', table, filters: { user_id: userId } }),
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    return Array.isArray(json?.data) ? (json.data as T[]) : null;
  } catch {
    return null;
  }
}

export async function dbProxyInsert<T = any>(
  table: string,
  payload: Record<string, any>
): Promise<T | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await authedFetch('/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'insert', table, payload }),
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    return json?.data ? (json.data as T) : null;
  } catch {
    return null;
  }
}

export async function dbProxyUpsert<T = any>(
  table: string,
  payload: Record<string, any>
): Promise<T | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await authedFetch('/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'upsert', table, payload }),
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    return json?.data ? (json.data as T) : null;
  } catch {
    return null;
  }
}

export async function dbProxyBatchUpsert<T = any>(
  table: string,
  rows: Record<string, any>[]
): Promise<T[] | null> {
  if (typeof window === 'undefined' || !Array.isArray(rows) || rows.length === 0) return [];
  try {
    const res = await authedFetch('/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'batch_upsert', table, rows }),
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    return Array.isArray(json?.data) ? (json.data as T[]) : null;
  } catch {
    return null;
  }
}

export async function dbProxyUpdate(
  table: string,
  id: string,
  payload: Record<string, any>
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const res = await authedFetch('/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update', table, id, payload }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Codifica metadados opcionais (ex.: category_name, third_party_name, paid_amount)
 * dentro da coluna `notes` sem perder as anotações visíveis do usuário.
 */
const META_PREFIX = '__KAXXA_META__:';

export function packNotesWithMeta(
  userNotes: string | undefined | null,
  meta: Record<string, any>
): string | null {
  const cleanMeta: Record<string, any> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v !== undefined && v !== null && v !== '') cleanMeta[k] = v;
  }
  const { cleanNotes } = unpackNotesWithMeta(userNotes);
  const hasMeta = Object.keys(cleanMeta).length > 0;
  if (!hasMeta && !cleanNotes) return null;
  if (!hasMeta) return cleanNotes || null;
  const metaLine = `${META_PREFIX}${JSON.stringify(cleanMeta)}`;
  return cleanNotes ? `${cleanNotes}\n${metaLine}` : metaLine;
}

export function unpackNotesWithMeta(
  rawNotes: string | undefined | null
): { cleanNotes: string | undefined; meta: Record<string, any> } {
  if (!rawNotes || typeof rawNotes !== 'string') {
    return { cleanNotes: undefined, meta: {} };
  }
  const idx = rawNotes.lastIndexOf(META_PREFIX);
  if (idx === -1) {
    return { cleanNotes: rawNotes.trim() || undefined, meta: {} };
  }
  const textPart = rawNotes.slice(0, idx).trim();
  const jsonPart = rawNotes.slice(idx + META_PREFIX.length).trim();
  try {
    const parsed = JSON.parse(jsonPart);
    return {
      cleanNotes: textPart || undefined,
      meta: parsed && typeof parsed === 'object' ? parsed : {},
    };
  } catch {
    return { cleanNotes: rawNotes.trim() || undefined, meta: {} };
  }
}
