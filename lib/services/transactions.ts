import { supabase, supabaseAdmin, getAuthenticatedUser } from '@/lib/supabase';
import { generateUuid, isValidUuid } from '@/lib/utils/uuid';
import { accountsService } from './accounts';
import { dbProxyInsert, dbProxyUpdate } from './dbSyncHelper';

const DELETED_TX_KEY = 'kaxxa_deleted_transaction_ids';

function getDeletedTxIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(DELETED_TX_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

function addDeletedTxId(id: string) {
  if (typeof window === 'undefined' || !id) return;
  try {
    const set = getDeletedTxIds();
    set.add(id);
    // Mantém os últimos 300 IDs deletados para não crescer indefinidamente
    const arr = Array.from(set).slice(-300);
    localStorage.setItem(DELETED_TX_KEY, JSON.stringify(arr));
  } catch {}
}

export interface DbTransaction {
  id: string;
  user_id: string;
  description: string;
  amount: number;
  date: string;
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER';
  account_id?: string;
  credit_card_id?: string;
  category_id?: string;
  category_name?: string;
  third_party_id?: string;
  third_party_name?: string;
  installments?: number;
  current_installment?: number;
  is_paid?: boolean;
  notes?: string;
  created_at?: string;
}

const STORAGE_KEY = 'kaxxa_transactions_backup';
const PENDING_SYNC_KEY = 'kaxxa_transactions_pending_sync';

function normalizeAccountId(accountId?: string | null): string | null {
  return accountId && accountId.trim() ? accountId : null;
}

function getPendingTransactionSyncQueue(userId: string): DbTransaction[] {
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

function savePendingTransactionSyncQueue(userId: string, items: DbTransaction[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${PENDING_SYNC_KEY}_${userId}`, JSON.stringify(items));
    localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(items));
  } catch (e) {
    console.error('Erro ao salvar fila de sincronização de transações:', e);
  }
}

async function syncPendingTransactionsToRemote(userId: string) {
  if (typeof window === 'undefined') return;

    const deletedIds = getDeletedTxIds();
    const pending = getPendingTransactionSyncQueue(userId).filter(item => item && !deletedIds.has(String(item.id)));
    if (!pending.length) {
      savePendingTransactionSyncQueue(userId, []);
      return;
    }

  const user = await getAuthenticatedUser();
  if (!user) return;

  const client = supabaseAdmin || supabase;
  const remaining: DbTransaction[] = [];

  for (const item of pending) {
    try {
      const payload = {
        id: isValidUuid(item.id) ? item.id : generateUuid(),
        user_id: user.id,
        description: item.description || 'Sem descrição',
        amount: Number(item.amount || 0),
        type: item.type || 'EXPENSE',
        category_id: isValidUuid(item.category_id) ? item.category_id : null,
        category_name: item.category_name || null,
        account_id: normalizeAccountId(item.account_id),
        credit_card_id: isValidUuid(item.credit_card_id) ? item.credit_card_id : null,
        third_party_id: isValidUuid(item.third_party_id) ? item.third_party_id : null,
        third_party_name: item.third_party_name || null,
        date: item.date || new Date().toISOString().split('T')[0],
        is_paid: item.is_paid !== undefined ? Boolean(item.is_paid) : true,
        notes: item.notes || null,
      };

      let syncedRow = null;
      const { data, error } = await client
        .from('transactions')
        .upsert(payload, { onConflict: 'id' })
        .select()
        .single();

      if (!error && data) {
        syncedRow = data;
      } else {
        syncedRow = await dbProxyInsert('transactions', payload);
      }

      if (syncedRow) {
        const currentLocal = getLocalTransactions(user.id);
        const saved = {
          ...syncedRow,
          amount: Number(syncedRow.amount || 0),
        } as DbTransaction;
        saveLocalTransactions(user.id, [saved, ...currentLocal.filter(t => t.id !== saved.id && !(t.description === saved.description && t.date === saved.date && Number(t.amount) === Number(saved.amount))) ]);
      } else {
        remaining.push(item);
      }
    } catch (e) {
      console.warn('Erro ao sincronizar transação pendente:', e);
      remaining.push(item);
    }
  }

  savePendingTransactionSyncQueue(userId, remaining);
}

function getLocalTransactions(userId: string): DbTransaction[] {
  if (typeof window === 'undefined') return [];
  try {
    const deletedIds = getDeletedTxIds();
    const itemsMap = new Map<string, DbTransaction>();
    const candidateKeys = [
      `${STORAGE_KEY}_${userId}`,
      STORAGE_KEY,
    ];

    for (const key of candidateKeys) {
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          const list = JSON.parse(raw);
          if (Array.isArray(list)) {
            for (const item of list) {
              if (item && item.id && !deletedIds.has(String(item.id)) && (item.description || item.amount)) {
                if (!itemsMap.has(String(item.id))) {
                  itemsMap.set(String(item.id), item);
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

function saveLocalTransactions(userId: string, items: DbTransaction[]) {
  if (typeof window === 'undefined') return;
  try {
    const deletedIds = getDeletedTxIds();
    const cleanItems = (items || []).filter(item => item && item.id && !deletedIds.has(String(item.id)));
    localStorage.setItem(`${STORAGE_KEY}_${userId}`, JSON.stringify(cleanItems));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanItems));
    // Limpa chaves legadas para impedir ressurreição de lançamentos excluídos
    localStorage.removeItem('mindfinance_transactions_backup');
    localStorage.removeItem('kaxxa_transactions');
    localStorage.removeItem(`${STORAGE_KEY}_usr_miguelguedes110_gmail_com`);
  } catch (e) {
    console.error('Erro ao salvar transações no localStorage:', e);
  }
}

export const transactionsService = {
  getCachedTransactions(): DbTransaction[] {
    if (typeof window === 'undefined') return [];
    try {
      const rawUser = localStorage.getItem('kaxxa_user_cache');
      const userId = rawUser ? JSON.parse(rawUser)?.id || 'default' : 'default';
      return getLocalTransactions(userId);
    } catch {
      return [];
    }
  },

  async fetchTransactions(limit = 100): Promise<DbTransaction[] | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from('transactions')
        .select('*')
        .eq('user_id', user.id)
        .order('date', { ascending: false })
        .limit(limit);

      if (!error && data !== null) {
        let rawList = [...data];

        await syncPendingTransactionsToRemote(user.id);

        if (rawList.length === 0 && typeof window !== 'undefined') {
          try {
            const response = await fetch('/api/db', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'select', table: 'transactions', filters: { user_id: user.id } })
            });
            const result = await response.json().catch(() => ({}));
            if (response.ok && Array.isArray(result.data) && result.data.length > 0) {
              rawList = result.data;
            }
          } catch (fallbackError) {
            console.warn('Erro ao consultar transações pela API:', fallbackError);
          }
        }

        const deletedIds = getDeletedTxIds();
        const formatted = rawList
          .filter(t => t && !deletedIds.has(String(t.id)))
          .map(t => ({
            ...t,
            amount: Number(t.amount || 0),
          })) as DbTransaction[];

        // Sincroniza transações criadas localmente pendentes que ainda não subiram para o Supabase
        const localItems = getLocalTransactions(user.id);
        const pendingLocal = localItems.filter(local =>
          !deletedIds.has(String(local.id)) &&
          (!isValidUuid(local.id) || local.id.startsWith('tx-')) &&
          !formatted.some(remote => (remote.description === local.description && remote.date === local.date && Number(remote.amount) === Number(local.amount)))
        );

        const uninsertedPending: DbTransaction[] = [];
        if (pendingLocal.length > 0) {
          for (const item of pendingLocal) {
            try {
              const { user_id, ...cleanItem } = item;
              const newUuid = isValidUuid(item.id) ? item.id : generateUuid();
              const payloadToSync = {
                id: newUuid,
                user_id: user.id,
                description: item.description || 'Sem descrição',
                amount: Number(item.amount || 0),
                type: item.type || 'EXPENSE',
                category_id: isValidUuid(item.category_id) ? item.category_id : null,
                category_name: item.category_name || null,
                account_id: normalizeAccountId(item.account_id),
                credit_card_id: isValidUuid(item.credit_card_id) ? item.credit_card_id : null,
                third_party_name: item.third_party_name || null,
                date: item.date || new Date().toISOString().split('T')[0],
                is_paid: item.is_paid !== undefined ? Boolean(item.is_paid) : true,
                notes: item.notes || null,
              };
              let syncedRow = null;
              const { data: inserted, error: insertErr } = await client
                .from('transactions')
                .insert(payloadToSync)
                .select()
                .single();
              if (inserted && !insertErr) {
                syncedRow = inserted;
              } else {
                syncedRow = await dbProxyInsert('transactions', payloadToSync);
              }
              if (syncedRow) {
                formatted.unshift({
                  ...item,
                  ...syncedRow,
                  amount: Number(syncedRow.amount || 0),
                } as DbTransaction);
              } else {
                uninsertedPending.push(item);
              }
            } catch (e) {
              console.warn('Erro ao sincronizar transação pendente para o Supabase:', e);
              uninsertedPending.push(item);
            }
          }
        }

        const mergedAll = [...formatted, ...uninsertedPending];
        saveLocalTransactions(user.id, mergedAll);
        return mergedAll;
      }
    } catch (err) {
      console.warn('Erro ao buscar transações do Supabase, usando backup local:', err);
    }

    const localItems = getLocalTransactions(user.id);
    if (typeof window !== 'undefined') {
      try {
        const response = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'select', table: 'transactions', filters: { user_id: user.id } })
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok && Array.isArray(result.data)) {
          return [...result.data, ...localItems.filter(local =>
            !result.data.some((remote: DbTransaction) => remote.id === local.id)
          )] as DbTransaction[];
        }
      } catch (fallbackError) {
        console.warn('Erro no fallback de leitura das transações:', fallbackError);
      }
    }
    return localItems;
  },

  async createTransaction(tx: Omit<DbTransaction, 'id' | 'user_id' | 'created_at'>): Promise<DbTransaction | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    // Usa UUID válido para inserção imediata no PostgreSQL/Supabase
    const validUuid = generateUuid();
    const fallbackLocalId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const newItem: DbTransaction = {
      ...tx,
      id: fallbackLocalId,
      user_id: user.id,
      created_at: new Date().toISOString(),
    };

    const payload = {
      id: validUuid,
      user_id: user.id,
      description: tx.description || 'Sem descrição',
      amount: Number(tx.amount || 0),
      type: tx.type || 'EXPENSE',
      category_id: isValidUuid(tx.category_id) ? tx.category_id : null,
      category_name: tx.category_name || null,
      account_id: normalizeAccountId(tx.account_id),
      credit_card_id: isValidUuid(tx.credit_card_id) ? tx.credit_card_id : null,
      third_party_name: tx.third_party_name || null,
      installments: tx.installments || 1,
      current_installment: tx.current_installment || 1,
      date: tx.date || new Date().toISOString().split('T')[0],
      is_paid: tx.is_paid !== undefined ? Boolean(tx.is_paid) : true,
      notes: tx.notes || null,
    };

    let insertedData = null;

    try {
      const { data, error } = await supabase
        .from('transactions')
        .insert(payload)
        .select()
        .single();

      if (!error && data) {
        insertedData = data;
      } else {
        if (supabaseAdmin) {
          const { data: adminData, error: adminErr } = await supabaseAdmin
            .from('transactions')
            .insert(payload)
            .select()
            .single();

          if (!adminErr && adminData) {
            insertedData = adminData;
          }
        }
      }
    } catch (err) {
      console.warn('Exceção ao cadastrar transação no Supabase, salvando localmente:', err);
    }

    if (!insertedData && typeof window !== 'undefined') {
      try {
        const response = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'insert',
            table: 'transactions',
            payload
          })
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok && result?.data) {
          insertedData = result.data;
        } else {
          console.error('Erro ao cadastrar transação pela API:', result?.error || response.statusText);
        }
      } catch (fallbackError) {
        console.error('Erro ao usar fallback da API para transação:', fallbackError);
      }
    }

    if (tx.account_id && tx.is_paid !== false) {
      const delta = tx.type === 'INCOME' ? Number(tx.amount) : -Number(tx.amount);
      await accountsService.updateBalance(tx.account_id, delta);
    }

    if (insertedData) {
      const saved = {
        ...insertedData,
        amount: Number(insertedData.amount || 0),
      } as DbTransaction;

      const currentLocal = getLocalTransactions(user.id);
      saveLocalTransactions(user.id, [saved, ...currentLocal.filter(t => t.id !== saved.id)]);
      return saved;
    }

    const currentLocal = getLocalTransactions(user.id);
    const updated = [newItem, ...currentLocal.filter(t => t.id !== newItem.id)];
    saveLocalTransactions(user.id, updated);
    savePendingTransactionSyncQueue(user.id, [newItem, ...getPendingTransactionSyncQueue(user.id).filter(t => t.id !== newItem.id)]);
    return newItem;
  },

  async updateTransaction(id: string, tx: Partial<Omit<DbTransaction, 'id' | 'user_id' | 'created_at'>>): Promise<DbTransaction | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    const client = supabaseAdmin || supabase;
    const { data: previous } = await client
      .from('transactions')
      .select('*')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle();

    const payload = {
      ...(tx.description !== undefined ? { description: tx.description } : {}),
      ...(tx.amount !== undefined ? { amount: Number(tx.amount) } : {}),
      ...(tx.date !== undefined ? { date: tx.date } : {}),
      ...(tx.type !== undefined ? { type: tx.type } : {}),
      ...(tx.account_id !== undefined ? { account_id: normalizeAccountId(tx.account_id) } : {}),
      ...(tx.category_name !== undefined ? { category_name: tx.category_name || null } : {}),
      ...(tx.category_id !== undefined ? { category_id: isValidUuid(tx.category_id) ? tx.category_id : null } : {}),
      ...(tx.third_party_name !== undefined ? { third_party_name: tx.third_party_name || null } : {}),
      ...(tx.is_paid !== undefined ? { is_paid: Boolean(tx.is_paid) } : {}),
      ...(tx.notes !== undefined ? { notes: tx.notes || null } : {}),
    };

    const { data, error } = await client
      .from('transactions')
      .update(payload)
      .eq('id', id)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error || !data) {
      const proxyOk = await dbProxyUpdate('transactions', id, payload);
      const currentLocal = getLocalTransactions(user.id);
      const baseItem = previous || currentLocal.find(item => item.id === id);
      if (!baseItem) return proxyOk ? ({ id, user_id: user.id, ...payload } as DbTransaction) : null;

      const updatedItem = {
        ...baseItem,
        ...tx,
        id,
        user_id: user.id,
        account_id: tx.account_id !== undefined ? normalizeAccountId(tx.account_id) : baseItem.account_id,
        amount: tx.amount !== undefined ? Number(tx.amount) : Number(baseItem.amount || 0),
      } as DbTransaction;
      saveLocalTransactions(user.id, currentLocal.map(item => item.id === id ? updatedItem : item));
      if (!proxyOk) {
        savePendingTransactionSyncQueue(user.id, [updatedItem, ...getPendingTransactionSyncQueue(user.id).filter(item => item.id !== id)]);
      }
      if (baseItem.account_id && baseItem.is_paid !== false) {
        await accountsService.updateBalance(baseItem.account_id, baseItem.type === 'INCOME' ? -Number(baseItem.amount || 0) : Number(baseItem.amount || 0));
      }
      if (updatedItem.account_id && updatedItem.is_paid !== false) {
        await accountsService.updateBalance(updatedItem.account_id, updatedItem.type === 'INCOME' ? Number(updatedItem.amount || 0) : -Number(updatedItem.amount || 0));
      }
      return updatedItem;
    }

    if (previous?.account_id && previous.is_paid !== false) {
      const previousDelta = previous.type === 'INCOME' ? -Number(previous.amount || 0) : Number(previous.amount || 0);
      await accountsService.updateBalance(previous.account_id, previousDelta);
    }
    if (data.account_id && data.is_paid !== false) {
      const nextDelta = data.type === 'INCOME' ? Number(data.amount || 0) : -Number(data.amount || 0);
      await accountsService.updateBalance(data.account_id, nextDelta);
    }

    const saved = { ...data, amount: Number(data.amount || 0) } as DbTransaction;
    const currentLocal = getLocalTransactions(user.id);
    saveLocalTransactions(user.id, currentLocal.map(item => item.id === id ? saved : item));
    return saved;
  },

  async deleteTransaction(id: string): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    // 1. Marca imediatamente como excluído e purga de todas as filas/caches locais
    addDeletedTxId(id);
    const currentLocal = getLocalTransactions(user.id);
    const localTx = currentLocal.find(t => String(t.id) === String(id));
    saveLocalTransactions(user.id, currentLocal.filter(t => String(t.id) !== String(id)));
    const pendingQueue = getPendingTransactionSyncQueue(user.id);
    savePendingTransactionSyncQueue(user.id, pendingQueue.filter(t => String(t.id) !== String(id)));

    const client = supabaseAdmin || supabase;

    // 2. Exclui imediatamente no servidor (/api/db) e no Supabase direto em paralelo
    try {
      const ops: Promise<any>[] = [];
      if (typeof window !== 'undefined' && isValidUuid(id)) {
        ops.push(
          fetch('/api/db', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'delete', table: 'transactions', id }),
          }).catch(() => null)
        );
      }
      if (isValidUuid(id)) {
        ops.push(
          Promise.resolve(
            client
              .from('transactions')
              .delete()
              .eq('id', id)
              .eq('user_id', user.id)
          ).catch(() => null)
        );
      }
      await Promise.all(ops);
    } catch {}

    // 3. Reverte o saldo da conta bancária vinculada
    if (localTx && localTx.account_id && localTx.is_paid !== false) {
      const revertDelta = localTx.type === 'INCOME' ? -Number(localTx.amount) : Number(localTx.amount);
      await accountsService.updateBalance(localTx.account_id, revertDelta);
    }

    return true;
  }
};
