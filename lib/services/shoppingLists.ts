import { supabase, supabaseAdmin, getAuthenticatedUser } from '@/lib/supabase';
import { generateUuid } from '@/lib/utils/uuid';
import { dbProxySelect, dbProxyUpsert } from './dbSyncHelper';

export type ShoppingListKind = 'FEIRA' | 'MERCADO' | 'FARMACIA' | 'OUTROS';
export type ShoppingListStatus = 'ACTIVE' | 'COMPLETED';

export interface ShoppingListItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  category: string;
  unitPrice?: number;
  note?: string;
  checked: boolean;
}

export interface ShoppingList {
  id: string;
  user_id: string;
  name: string;
  kind: ShoppingListKind;
  store: string;
  budget?: number;
  status: ShoppingListStatus;
  items: ShoppingListItem[];
  purchased_at?: string;
  transaction_id?: string;
  created_at: string;
  updated_at: string;
}

const STORAGE_KEY = 'kaxxa_shopping_lists';

function localKey(userId: string) {
  return `${STORAGE_KEY}_${userId}`;
}

function readLocal(userId: string): ShoppingList[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(localKey(userId)) || (userId === 'default' ? localStorage.getItem(STORAGE_KEY) : null);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(userId: string, lists: ShoppingList[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(localKey(userId), JSON.stringify(lists));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lists));
  } catch (error) {
    console.error('Erro ao salvar listas de compras localmente:', error);
  }
}

function normalizeList(raw: any, userId: string): ShoppingList {
  return {
    ...raw,
    user_id: String(raw?.user_id || userId),
    kind: (raw?.kind || 'MERCADO') as ShoppingListKind,
    store: String(raw?.store || ''),
    budget: raw?.budget === null || raw?.budget === undefined ? undefined : Number(raw.budget),
    status: raw?.status === 'COMPLETED' ? 'COMPLETED' : 'ACTIVE',
    items: Array.isArray(raw?.items) ? raw.items : [],
    created_at: raw?.created_at || new Date().toISOString(),
    updated_at: raw?.updated_at || new Date().toISOString(),
  } as ShoppingList;
}

export const shoppingListsService = {
  getCachedLists(): ShoppingList[] {
    if (typeof window === 'undefined') return [];
    try {
      const user = JSON.parse(localStorage.getItem('kaxxa_user_cache') || '{}');
      return readLocal(String(user?.id || 'default'));
    } catch {
      return readLocal('default');
    }
  },

  async fetchLists(): Promise<{ lists: ShoppingList[]; cloudAvailable: boolean }> {
    const cachedLists = this.getCachedLists();
    const user = await getAuthenticatedUser();
    if (!user) return { lists: cachedLists, cloudAvailable: false };

    const client = supabaseAdmin || supabase;
    let cloudRows: any[] | null = null;
    try {
      const { data, error } = await client
        .from('shopping_lists')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false });
      if (!error && Array.isArray(data)) cloudRows = data;
    } catch {}

    if (!cloudRows) {
      try {
        const rows = await dbProxySelect<any>('shopping_lists', user.id);
        if (Array.isArray(rows)) cloudRows = rows;
      } catch {}
    }

    if (!cloudRows) return { lists: cachedLists, cloudAvailable: false };

    const cloudLists = cloudRows.map(row => normalizeList(row, user.id));
    const cloudIds = new Set(cloudLists.map(list => list.id));
    const localOnly = readLocal(user.id).filter(list => !cloudIds.has(list.id));
    const lists = [...cloudLists, ...localOnly].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    writeLocal(user.id, lists);

    // A migração do cache acontece em segundo plano; ela não segura a tela de compras.
    if (localOnly.length > 0) {
      void (async () => {
        try {
          const { error } = await client.from('shopping_lists').upsert(localOnly, { onConflict: 'id' });
          if (!error) return;
        } catch {}
        await Promise.all(localOnly.map(list =>
          dbProxyUpsert('shopping_lists', list as unknown as Record<string, any>).catch(() => false)
        ));
      })();
    }

    return { lists, cloudAvailable: true };
  },

  async saveList(input: Omit<ShoppingList, 'id' | 'user_id' | 'created_at'> & Partial<Pick<ShoppingList, 'id' | 'user_id' | 'created_at'>>): Promise<{ list: ShoppingList; cloudSaved: boolean }> {
    const user = await getAuthenticatedUser();
    const userId = user?.id || input.user_id || 'default';
    const localLists = readLocal(userId);
    const existing = input.id ? localLists.find(list => list.id === input.id) : undefined;
    const now = new Date().toISOString();
    const list = normalizeList({
      ...input,
      id: input.id || generateUuid(),
      user_id: userId,
      created_at: input.created_at || existing?.created_at || now,
      updated_at: now,
    }, userId);

    writeLocal(userId, [list, ...localLists.filter(item => item.id !== list.id)]);
    if (!user) return { list, cloudSaved: false };

    const client = supabaseAdmin || supabase;
    const { error } = await client.from('shopping_lists').upsert(list, { onConflict: 'id' });
    if (!error) return { list, cloudSaved: true };

    const proxySaved = await dbProxyUpsert('shopping_lists', list as unknown as Record<string, any>);
    return { list, cloudSaved: Boolean(proxySaved) };
  },

  async deleteList(id: string): Promise<void> {
    const user = await getAuthenticatedUser();
    const userId = user?.id || 'default';
    writeLocal(userId, readLocal(userId).filter(list => list.id !== id));
    if (!user) return;
    const client = supabaseAdmin || supabase;
    const { error } = await client.from('shopping_lists').delete().eq('id', id).eq('user_id', user.id);
    if (error && typeof window !== 'undefined') {
      await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', table: 'shopping_lists', id }),
      }).catch(() => null);
    }
  },
};
