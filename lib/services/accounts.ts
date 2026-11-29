import { supabase, supabaseAdmin, getAuthenticatedUser } from '@/lib/supabase';
import { generateUuid, isValidUuid } from '@/lib/utils/uuid';
import { dbProxyInsert, dbProxySelect } from './dbSyncHelper';

export interface DbAccount {
  id: string;
  user_id: string;
  name: string;
  type: string;
  balance: number;
  initial_balance: number;
  color?: string;
  created_at?: string;
}

const STORAGE_KEY = 'kaxxa_accounts_backup';
const PENDING_SYNC_KEY = 'kaxxa_accounts_pending_sync';

function getPendingAccountSyncQueue(userId: string): DbAccount[] {
  if (typeof window === 'undefined') return [];
  try {
    const keys = [`${PENDING_SYNC_KEY}_${userId}`, PENDING_SYNC_KEY];
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter(Boolean);
    }
    return [];
  } catch {
    return [];
  }
}

function savePendingAccountSyncQueue(userId: string, items: DbAccount[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${PENDING_SYNC_KEY}_${userId}`, JSON.stringify(items));
    localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(items));
  } catch (e) {
    console.error('Erro ao salvar fila de sincronização de contas:', e);
  }
}

async function syncPendingAccountsToRemote(userId: string) {
  if (typeof window === 'undefined') return;

  const pending = getPendingAccountSyncQueue(userId);
  if (!pending.length) return;

  const user = await getAuthenticatedUser();
  if (!user) return;

  const client = supabaseAdmin || supabase;
  const remaining: DbAccount[] = [];

  for (const item of pending) {
    try {
      const payload = {
        id: isValidUuid(item.id) ? item.id : generateUuid(),
        user_id: user.id,
        name: item.name,
        type: item.type,
        balance: Number(item.balance ?? item.initial_balance ?? 0),
        initial_balance: Number(item.initial_balance ?? item.balance ?? 0),
      };

      let syncedRow = null;
      const { data, error } = await client
        .from('accounts')
        .upsert(payload, { onConflict: 'id' })
        .select()
        .single();

      if (!error && data) {
        syncedRow = data;
      } else {
        syncedRow = await dbProxyInsert('accounts', payload);
      }

      if (syncedRow) {
        const currentLocal = getLocalAccounts(user.id);
        const saved = {
          ...syncedRow,
          balance: Number(syncedRow.balance ?? syncedRow.initial_balance ?? 0),
          initial_balance: Number(syncedRow.initial_balance ?? 0),
          color: item.color || '#0F6E4A',
        } as DbAccount;
        saveLocalAccounts(user.id, [saved, ...currentLocal.filter(a => a.id !== saved.id && a.name.toLowerCase() !== saved.name.toLowerCase())]);
      } else {
        remaining.push(item);
      }
    } catch (e) {
      console.warn('Erro ao sincronizar conta pendente:', e);
      remaining.push(item);
    }
  }

  savePendingAccountSyncQueue(userId, remaining);
}

function getLocalAccounts(userId: string): DbAccount[] {
  if (typeof window === 'undefined') return [];
  try {
    const itemsMap = new Map<string, DbAccount>();
    const candidateKeys = [
      `${STORAGE_KEY}_${userId}`,
      STORAGE_KEY,
    ];

    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('kaxxa_accounts') || k.includes('accounts_backup') || k.includes('contas'))) {
        if (!candidateKeys.includes(k)) candidateKeys.push(k);
      }
    }

    for (const key of candidateKeys) {
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          const list = JSON.parse(raw);
          if (Array.isArray(list)) {
            for (const item of list) {
              if (item && item.name) {
                const dedupeKey = (item.name || '').trim().toLowerCase();
                // Purga qualquer conta de teste deletada
                if (dedupeKey.includes('conta teste') || dedupeKey === 'teste') continue;
                if (!itemsMap.has(dedupeKey)) {
                  itemsMap.set(dedupeKey, item);
                }
              }
            }
          }
        }
      } catch {}
    }

    return Array.from(itemsMap.values());
  } catch {
    return [];
  }
}

function saveLocalAccounts(userId: string, items: DbAccount[]) {
  if (typeof window === 'undefined') return;
  try {
    const cleanItems = items.filter(i => {
      const n = (i.name || '').toLowerCase();
      return !n.includes('conta teste') && n !== 'teste';
    });
    localStorage.setItem(`${STORAGE_KEY}_${userId}`, JSON.stringify(cleanItems));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanItems));
    localStorage.removeItem('mindfinance_accounts_backup');
    localStorage.removeItem('kaxxa_accounts');
    localStorage.removeItem(`${STORAGE_KEY}_usr_miguelguedes110_gmail_com`);
  } catch (e) {
    console.error('Erro ao salvar contas no localStorage:', e);
  }
}

export const accountsService = {
  getCachedAccounts(): DbAccount[] {
    if (typeof window === 'undefined') return [];
    try {
      const rawUser = localStorage.getItem('kaxxa_user_cache');
      const userId = rawUser ? JSON.parse(rawUser)?.id || 'default' : 'default';
      return getLocalAccounts(userId);
    } catch {
      return [];
    }
  },

  async fetchAccounts(): Promise<DbAccount[] | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from('accounts')
        .select('*')
        .eq('user_id', user.id)
        .order('name', { ascending: true });

      if (!error && data !== null) {
        let rawList = [...data];
        if (rawList.length === 0) {
          const proxyRows = await dbProxySelect('accounts', user.id);
          if (proxyRows && proxyRows.length > 0) rawList = proxyRows;
        }

        const formatted = rawList.map(acc => ({
          ...acc,
          balance: Number(acc.balance ?? acc.initial_balance ?? 0),
          initial_balance: Number(acc.initial_balance ?? 0),
        })) as DbAccount[];

        await syncPendingAccountsToRemote(user.id);

        // Sincroniza contas criadas localmente pendentes que ainda não subiram para o Supabase
        const localItems = getLocalAccounts(user.id);
        const pendingLocal = localItems.filter(local =>
          (!isValidUuid(local.id) || local.id.startsWith('acc-')) &&
          !formatted.some(remote => remote.name.toLowerCase() === local.name.toLowerCase())
        );

        const uninsertedPending: DbAccount[] = [];
        if (pendingLocal.length > 0) {
          for (const item of pendingLocal) {
            try {
              const { user_id, ...cleanItem } = item;
              const newUuid = isValidUuid(item.id) ? item.id : generateUuid();
              const payloadToSync = {
                id: newUuid,
                user_id: user.id,
                name: cleanItem.name,
                type: cleanItem.type,
                balance: Number(cleanItem.balance ?? cleanItem.initial_balance ?? 0),
                initial_balance: Number(cleanItem.initial_balance ?? cleanItem.balance ?? 0),
              };
              let syncedRow = null;
              const { data: inserted, error: insertErr } = await client
                .from('accounts')
                .insert(payloadToSync)
                .select()
                .single();
              if (inserted && !insertErr) {
                syncedRow = inserted;
              } else {
                syncedRow = await dbProxyInsert('accounts', payloadToSync);
              }
              if (syncedRow) {
                formatted.unshift({
                  ...syncedRow,
                  balance: Number(syncedRow.balance ?? syncedRow.initial_balance ?? 0),
                  initial_balance: Number(syncedRow.initial_balance ?? 0),
                  color: cleanItem.color || '#0F6E4A',
                } as DbAccount);
              } else {
                uninsertedPending.push(item);
              }
            } catch (e) {
              console.warn('Erro ao sincronizar conta pendente para o Supabase:', e);
              uninsertedPending.push(item);
            }
          }
        }

        const mergedAll = [...formatted, ...uninsertedPending];
        saveLocalAccounts(user.id, mergedAll);
        return mergedAll;
      }
    } catch (err) {
      console.warn('Erro ao buscar contas do Supabase, tentando proxy /api/db:', err);
    }

    // Fallback via /api/db do mesmo domínio (à prova de adblock / falhas cliente)
    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'select', table: 'accounts', filters: { user_id: user.id } }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.data && Array.isArray(json.data)) {
            const formatted = json.data.map((acc: any) => ({
              ...acc,
              balance: Number(acc.balance ?? acc.initial_balance ?? 0),
              initial_balance: Number(acc.initial_balance ?? 0),
            })) as DbAccount[];
            saveLocalAccounts(user.id, formatted);
            return formatted;
          }
        }
      } catch (proxyErr) {
        console.warn('Fallback /api/db para accounts falhou:', proxyErr);
      }
    }

    return getLocalAccounts(user.id);
  },

  async createAccount(acc: { name: string; type: string; balance: number; color?: string }): Promise<DbAccount | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    // Usa UUID válido para inserção imediata no PostgreSQL/Supabase
    const validUuid = generateUuid();
    const fallbackLocalId = `acc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const newItem: DbAccount = {
      id: fallbackLocalId,
      user_id: user.id,
      name: acc.name,
      type: acc.type,
      balance: acc.balance,
      initial_balance: acc.balance,
      color: acc.color,
      created_at: new Date().toISOString(),
    };

    const payload = {
      id: validUuid,
      user_id: user.id,
      name: acc.name,
      type: acc.type,
      balance: Number(acc.balance || 0),
      initial_balance: acc.balance,
    };

    try {
      let insertedData = null;

      try {
        const { data, error } = await supabase
          .from('accounts')
          .insert(payload)
          .select()
          .single();

        if (!error && data) {
          insertedData = data;
        } else if (supabaseAdmin) {
          const { data: adminData, error: adminErr } = await supabaseAdmin
            .from('accounts')
            .insert(payload)
            .select()
            .single();

          if (!adminErr && adminData) {
            insertedData = adminData;
          }
        }
      } catch (err) {
        console.warn('Supabase direto falhou para contas, tentando rota do servidor:', err);
      }

      if (!insertedData && typeof window !== 'undefined') {
        try {
          const res = await fetch('/api/db', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'insert', table: 'accounts', payload }),
          });
          if (res.ok) {
            const resJson = await res.json();
            if (resJson.data) insertedData = resJson.data;
          }
        } catch (proxyErr) {
          console.warn('Erro no proxy de contas:', proxyErr);
        }
      }

      if (insertedData) {
        const saved = {
          ...insertedData,
          balance: Number(insertedData.balance ?? insertedData.initial_balance ?? 0),
          initial_balance: Number(insertedData.initial_balance ?? 0),
        } as DbAccount;

        const currentLocal = getLocalAccounts(user.id);
        saveLocalAccounts(user.id, [saved, ...currentLocal.filter(a => a.id !== saved.id)]);
        return saved;
      }
    } catch (err) {
      console.warn('Exceção ao cadastrar conta no Supabase, salvando localmente:', err);
    }

    const currentLocal = getLocalAccounts(user.id);
    const updated = [newItem, ...currentLocal.filter(a => a.id !== newItem.id)];
    saveLocalAccounts(user.id, updated);
    savePendingAccountSyncQueue(user.id, [newItem, ...getPendingAccountSyncQueue(user.id).filter(a => a.id !== newItem.id)]);
    return newItem;
  },

  async updateBalance(id: string, deltaAmount: number): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    const currentLocal = getLocalAccounts(user.id);
    const localAccount = currentLocal.find(account => account.id === id);
    const client = supabaseAdmin || supabase;
    const { data: acc } = await client
      .from('accounts')
      .select('*')
      .eq('id', id)
      .eq('user_id', user.id)
      .single();

    const currentBal = Number(acc?.balance ?? acc?.initial_balance ?? localAccount?.balance ?? 0);
    const newBalance = currentBal + deltaAmount;
    let updated = false;

    if (acc) {
      const { error } = await client
        .from('accounts')
        .update({ balance: newBalance, initial_balance: newBalance })
        .eq('id', id)
        .eq('user_id', user.id);
      updated = !error;
    }

    if (!updated && typeof window !== 'undefined') {
      try {
        const response = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update',
            table: 'accounts',
            id,
            payload: { balance: newBalance, initial_balance: newBalance, user_id: user.id }
          })
        });
        updated = response.ok;
      } catch (error) {
        console.warn('Erro ao atualizar saldo pela API:', error);
      }
    }

    if (localAccount) {
      const nextAccounts = currentLocal.map(account => account.id === id
        ? { ...account, balance: newBalance, initial_balance: newBalance }
        : account);
      saveLocalAccounts(user.id, nextAccounts);
      if (!updated) {
        const queued = nextAccounts.find(account => account.id === id);
        if (queued) {
          savePendingAccountSyncQueue(user.id, [queued, ...getPendingAccountSyncQueue(user.id).filter(account => account.id !== id)]);
        }
      }
      updated = true;
    }

    return updated;
  },

  async deleteAccount(id: string): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    const currentLocal = getLocalAccounts(user.id);
    saveLocalAccounts(user.id, currentLocal.filter(a => a.id !== id));

    try {
      if (typeof window !== 'undefined') {
        await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', table: 'accounts', id }),
        });
      }
      const client = supabaseAdmin || supabase;
      await client
        .from('accounts')
        .delete()
        .eq('id', id);
    } catch {}

    return true;
  },

  async updateAccount(id: string, updates: { name?: string; type?: string; balance?: number; color?: string }): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    const currentLocal = getLocalAccounts(user.id);
    const updated = currentLocal.map(a => a.id === id ? { 
      ...a, 
      ...updates, 
      balance: updates.balance !== undefined ? updates.balance : a.balance, 
      initial_balance: updates.balance !== undefined ? updates.balance : a.initial_balance 
    } : a);
    saveLocalAccounts(user.id, updated);

    const payload: any = {};
    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.type !== undefined) payload.type = updates.type;
    if (updates.balance !== undefined) {
      payload.balance = updates.balance;
      payload.initial_balance = updates.balance;
    }
    if (updates.color !== undefined) payload.color = updates.color;

    let updatedDb = false;
    try {
      const client = supabaseAdmin || supabase;
      const { error } = await client
        .from('accounts')
        .update(payload)
        .eq('id', id);
      if (!error) updatedDb = true;
    } catch {}

    if (!updatedDb && typeof window !== 'undefined') {
      try {
        await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'update', table: 'accounts', id, payload }),
        });
      } catch {}
    }

    return true;
  }
};
