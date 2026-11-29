import { supabase, supabaseAdmin, getAuthenticatedUser } from '@/lib/supabase';
import { generateUuid, isValidUuid } from '@/lib/utils/uuid';
import { transactionsService } from './transactions';
import { dbProxyUpsert, dbProxySelect, dbProxyUpdate, packNotesWithMeta, unpackNotesWithMeta } from './dbSyncHelper';

export interface DbCard {
  id: string;
  user_id: string;
  name: string;
  bank: string;
  brand: string;
  last_digits: string;
  credit_limit: number;
  limit_used: number;
  closing_day: number;
  due_day: number;
  color?: string;
  account_id?: string;
  created_at?: string;
}

export interface DbCardExpense {
  id: string;
  credit_card_id: string;
  description: string;
  amount: number;
  date: string;
  category_name?: string;
  installments?: number;
  current_installment?: number;
  third_party_name?: string;
}

const STORAGE_KEY = 'kaxxa_cards_backup';

function getLocalCards(userId: string): DbCard[] {
  if (typeof window === 'undefined') return [];
  try {
    const itemsMap = new Map<string, DbCard>();
    const candidateKeys = [
      `${STORAGE_KEY}_${userId}`,
      STORAGE_KEY,
      `${STORAGE_KEY}_usr_miguelguedes110_gmail_com`,
      'mindfinance_cards_backup',
      'kaxxa_cards',
    ];

    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('kaxxa_cards') || k.includes('cards_backup') || k.includes('cartao') || k.includes('cartões'))) {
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

function saveLocalCards(userId: string, items: DbCard[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${STORAGE_KEY}_${userId}`, JSON.stringify(items));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch (e) {
    console.error('Erro ao salvar cartões no localStorage:', e);
  }
}

export const cardsService = {
  getCachedCards(): DbCard[] {
    if (typeof window === 'undefined') return [];
    try {
      const rawUser = localStorage.getItem('kaxxa_user_cache');
      const userId = rawUser ? JSON.parse(rawUser)?.id || 'default' : 'default';
      return getLocalCards(userId);
    } catch {
      return [];
    }
  },

  getCachedCardExpenses(cardId?: string): DbCardExpense[] {
    if (typeof window === 'undefined') return [];
    try {
      const cachedTxs = transactionsService.getCachedTransactions();
      if (cachedTxs && cachedTxs.length > 0) {
        let filtered = cachedTxs.filter(t => !!t.credit_card_id);
        if (cardId) {
          filtered = filtered.filter(t => t.credit_card_id === cardId);
        }
        return filtered.map(e => ({
          id: e.id,
          credit_card_id: e.credit_card_id!,
          description: e.description,
          amount: Number(e.amount || 0),
          date: e.date,
          category_name: e.category_name,
          installments: e.installments || 1,
          current_installment: e.current_installment || 1,
          third_party_name: e.third_party_name,
        }));
      }
    } catch {
      return [];
    }
    return [];
  },

  async fetchCards(): Promise<DbCard[] | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from('credit_cards')
        .select('*')
        .eq('user_id', user.id)
        .order('name', { ascending: true });

      if (!error && data !== null) {
        let rawList = [...data];
        if (rawList.length === 0) {
          const proxyRows = await dbProxySelect('credit_cards', user.id);
          if (proxyRows && proxyRows.length > 0) rawList = proxyRows;
        }

        const formatted = rawList.map(c => ({
          ...c,
          credit_limit: Number(c.credit_limit || 0),
          limit_used: Number(c.limit_used || 0),
        })) as DbCard[];

        const localItems = getLocalCards(user.id);
        const pendingLocal = localItems.filter(local =>
          !formatted.some(remote => remote.id === local.id || remote.name.toLowerCase() === local.name.toLowerCase())
        );

        const uninsertedPending: DbCard[] = [];
        if (pendingLocal.length > 0) {
          for (const item of pendingLocal) {
            try {
              const { user_id, ...cleanItem } = item;
              const newUuid = isValidUuid(item.id) ? item.id : generateUuid();
              const payloadToSync = {
                id: newUuid,
                user_id: user.id,
                name: cleanItem.name,
                credit_limit: Number(cleanItem.credit_limit || 0),
                closing_day: Number(cleanItem.closing_day || 5),
                due_day: Number(cleanItem.due_day || 12),
              };
              let syncedRow = null;
              const { data: inserted, error: insertErr } = await client
                .from('credit_cards')
                .upsert(payloadToSync, { onConflict: 'id' })
                .select()
                .single();
              if (inserted && !insertErr) {
                syncedRow = inserted;
              } else {
                syncedRow = await dbProxyUpsert('credit_cards', payloadToSync);
              }
              if (syncedRow) {
                formatted.unshift({
                  ...cleanItem,
                  ...syncedRow,
                  credit_limit: Number(cleanItem.credit_limit || 0),
                  limit_used: Number(cleanItem.limit_used || 0),
                } as DbCard);
              } else {
                uninsertedPending.push(item);
              }
            } catch (e) {
              console.warn('Erro ao sincronizar cartão pendente para o Supabase:', e);
              uninsertedPending.push(item);
            }
          }
        }

        const mergedAll = [...formatted, ...uninsertedPending];
        saveLocalCards(user.id, mergedAll);
        return mergedAll;
      }
    } catch (err) {
      console.warn('Erro ao buscar cartões do Supabase, usando backup local:', err);
    }

    return getLocalCards(user.id);
  },

  async createCard(card: {
    name: string;
    bank: string;
    brand: string;
    last_digits: string;
    credit_limit: number;
    closing_day: number;
    due_day: number;
    color?: string;
  }): Promise<DbCard | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    // Usa UUID válido para o insert no Supabase funcionar na primeira tentativa
    const generatedId = generateUuid();
    const fallbackLocalItem: DbCard = {
      ...card,
      id: `crd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      user_id: user.id,
      limit_used: 0,
      created_at: new Date().toISOString(),
    };

    const payload = {
      id: generatedId,
      user_id: user.id,
      name: card.name,
      credit_limit: Number(card.credit_limit || 0),
      closing_day: Number(card.closing_day || 5),
      due_day: Number(card.due_day || 12),
    };

    let insertedData = null;

    try {
      const { data, error } = await supabase
        .from('credit_cards')
        .insert(payload)
        .select()
        .single();

      if (!error && data) {
        insertedData = data;
      } else if (supabaseAdmin) {
        const { data: adminData, error: adminErr } = await supabaseAdmin
          .from('credit_cards')
          .insert(payload)
          .select()
          .single();

        if (!adminErr && adminData) {
          insertedData = adminData;
        }
      }
    } catch (err) {
      console.warn('Exceção direta ao cadastrar cartão no Supabase, tentando rota do servidor:', err);
    }

    if (!insertedData && typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'insert', table: 'credit_cards', payload }),
        });
        if (res.ok) {
          const resJson = await res.json();
          if (resJson.data) insertedData = resJson.data;
        }
      } catch (proxyErr) {
        console.warn('Erro no proxy de cartões:', proxyErr);
      }
    }

    if (insertedData) {
      const saved = {
        ...insertedData,
        credit_limit: Number(insertedData.credit_limit || 0),
        limit_used: Number(insertedData.limit_used || 0),
      } as DbCard;

      const currentLocal = getLocalCards(user.id);
      saveLocalCards(user.id, [saved, ...currentLocal.filter(c => c.id !== saved.id)]);
      return saved;
    }

    const currentLocal = getLocalCards(user.id);
    const updated = [fallbackLocalItem, ...currentLocal.filter(c => c.id !== fallbackLocalItem.id)];
    saveLocalCards(user.id, updated);
    return fallbackLocalItem;
  },

  async deleteCard(id: string): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    const currentLocal = getLocalCards(user.id);
    saveLocalCards(user.id, currentLocal.filter(c => c.id !== id));

    try {
      if (typeof window !== 'undefined') {
        await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', table: 'credit_cards', id }),
        });
      }
      const client = supabaseAdmin || supabase;
      await client
        .from('credit_cards')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);
    } catch {}

    return true;
  },

  async fetchCardExpenses(cardId?: string): Promise<DbCardExpense[] | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    let rawRows: any[] = [];
    try {
      const client = supabaseAdmin || supabase;
      let query = client
        .from('transactions')
        .select('id, credit_card_id, description, amount, date, installments, current_installment, notes')
        .eq('user_id', user.id)
        .not('credit_card_id', 'is', null)
        .order('date', { ascending: false });

      if (cardId) {
        query = query.eq('credit_card_id', cardId);
      }

      const { data, error } = await query;
      if (!error && Array.isArray(data) && data.length > 0) {
        rawRows = data;
      }
    } catch (err) {
      console.warn('Erro ao buscar despesas do cartão diretamente:', err);
    }

    if (rawRows.length === 0) {
      const proxyRows = await dbProxySelect('transactions', user.id);
      if (proxyRows && proxyRows.length > 0) {
        rawRows = proxyRows
          .filter((r: any) => Boolean(r.credit_card_id) && (!cardId || r.credit_card_id === cardId))
          .sort((a: any, b: any) => String(b.date || '').localeCompare(String(a.date || '')));
      }
    }

    return rawRows.map(e => {
      const { meta } = unpackNotesWithMeta(e.notes);
      return {
        ...e,
        amount: Number(e.amount || 0),
        category_name: e.category_name || meta.category_name || undefined,
        third_party_name: e.third_party_name || meta.third_party_name || undefined,
      };
    }) as DbCardExpense[];
  },

  async createCardExpense(expense: {
    credit_card_id: string;
    description: string;
    amount: number;
    date: string;
    category_name?: string;
    installments?: number;
    current_installment?: number;
    third_party_name?: string;
  }): Promise<DbCardExpense | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    const payload = {
      id: generateUuid(),
      user_id: user.id,
      credit_card_id: expense.credit_card_id,
      description: expense.description,
      amount: Number(expense.amount || 0),
      date: expense.date,
      type: 'EXPENSE',
      installments: expense.installments || 1,
      current_installment: expense.current_installment || 1,
      notes: packNotesWithMeta(null, {
        category_name: expense.category_name,
        third_party_name: expense.third_party_name,
      }),
      is_paid: true,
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
      } else if (supabaseAdmin) {
        const { data: adminData } = await supabaseAdmin
          .from('transactions')
          .insert(payload)
          .select()
          .single();

        if (adminData) insertedData = adminData;
      }
    } catch (err) {
      console.warn('Erro ao inserir despesa do cartão no Supabase:', err);
    }

    if (insertedData) {
      return {
        ...insertedData,
        amount: Number(insertedData.amount || 0),
      } as DbCardExpense;
    }

    const fallback = await transactionsService.createTransaction({
      description: expense.description,
      amount: Number(expense.amount || 0),
      date: expense.date,
      type: 'EXPENSE',
      credit_card_id: expense.credit_card_id,
      category_name: expense.category_name,
      third_party_name: expense.third_party_name,
      installments: expense.installments || 1,
      current_installment: expense.current_installment || 1,
      is_paid: true,
    });

    return fallback ? {
      id: fallback.id,
      credit_card_id: expense.credit_card_id,
      description: fallback.description,
      amount: Number(fallback.amount || 0),
      date: fallback.date,
      category_name: fallback.category_name,
      installments: fallback.installments,
      current_installment: fallback.current_installment,
      third_party_name: fallback.third_party_name,
    } : null;
  },

  async createCardExpenseBatch(expenses: Array<{
    credit_card_id: string;
    description: string;
    amount: number;
    date: string;
    category_name?: string;
    installments?: number;
    current_installment?: number;
    third_party_name?: string;
  }>): Promise<DbCardExpense[] | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    const rows = expenses.map(e => ({
      id: generateUuid(),
      user_id: user.id,
      credit_card_id: e.credit_card_id,
      description: e.description,
      amount: Number(e.amount || 0),
      date: e.date,
      type: 'EXPENSE',
      installments: e.installments || 1,
      current_installment: e.current_installment || 1,
      notes: packNotesWithMeta(null, {
        category_name: e.category_name,
        third_party_name: e.third_party_name,
      }),
      is_paid: true,
    }));

    const client = supabaseAdmin || supabase;
    const { data, error } = await client
      .from('transactions')
      .insert(rows)
      .select();

    if (error) {
      console.error('Erro ao registrar lote de despesas no cartão:', error);
      const fallback = await Promise.all(expenses.map(expense => transactionsService.createTransaction({
        description: expense.description,
        amount: Number(expense.amount || 0),
        date: expense.date,
        type: 'EXPENSE',
        credit_card_id: expense.credit_card_id,
        category_name: expense.category_name,
        third_party_name: expense.third_party_name,
        installments: expense.installments || 1,
        current_installment: expense.current_installment || 1,
        is_paid: true,
      })));

      return fallback.filter(Boolean).map(item => ({
        id: item!.id,
        credit_card_id: item!.credit_card_id!,
        description: item!.description,
        amount: Number(item!.amount || 0),
        date: item!.date,
        category_name: item!.category_name,
        installments: item!.installments,
        current_installment: item!.current_installment,
        third_party_name: item!.third_party_name,
      }));
    }

    return (data || []).map(d => ({
      ...d,
      amount: Number(d.amount || 0),
    })) as DbCardExpense[];
  },

  async updateCardExpense(id: string, expense: {
    credit_card_id?: string;
    description?: string;
    amount?: number;
    date?: string;
    category_name?: string;
    third_party_name?: string;
  }): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    const updatePayload: Record<string, any> = {
      ...(expense.credit_card_id !== undefined ? { credit_card_id: expense.credit_card_id } : {}),
      ...(expense.description !== undefined ? { description: expense.description } : {}),
      ...(expense.amount !== undefined ? { amount: Number(expense.amount) } : {}),
      ...(expense.date !== undefined ? { date: expense.date } : {}),
      updated_at: new Date().toISOString(),
    };
    if (expense.category_name !== undefined || expense.third_party_name !== undefined) {
      updatePayload.notes = packNotesWithMeta(null, {
        category_name: expense.category_name,
        third_party_name: expense.third_party_name,
      });
    }

    try {
      const client = supabaseAdmin || supabase;
      const { error } = await client
        .from('transactions')
        .update(updatePayload)
        .eq('id', id)
        .eq('user_id', user.id);

      if (!error) return true;
    } catch {}

    return dbProxyUpdate('transactions', id, updatePayload);
  },

  async deleteCardExpense(id: string): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    try {
      if (typeof window !== 'undefined') {
        await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', table: 'transactions', id }),
        });
      }
      const client = supabaseAdmin || supabase;
      await client
        .from('transactions')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);
    } catch {}

    return true;
  }
};
