export async function dbProxySelect<T = any>(
  table: string,
  userId: string
): Promise<T[] | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await fetch('/api/db', {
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
    const res = await fetch('/api/db', {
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

export async function dbProxyUpdate(
  table: string,
  id: string,
  payload: Record<string, any>
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const res = await fetch('/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update', table, id, payload }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
