import { authedFetch } from './authedFetch';
import { supabase, supabaseAdmin, getAuthenticatedUser } from '@/lib/supabase';
import { secureDeleteRow } from './secureDelete';
import { generateUuid, isValidUuid } from '@/lib/utils/uuid';
import { transactionsService } from './transactions';
import { dbProxyUpsert, dbProxyBatchUpsert, dbProxySelect, dbProxyUpdate, packNotesWithMeta, unpackNotesWithMeta } from './dbSyncHelper';
import { applyCardMeta, saveCardMeta, syncCardMetaFromCloud } from './cardMeta';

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
  invoice_month?: string;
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
      return applyCardMeta(getLocalCards(userId));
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
        return filtered.map(e => {
          const unpacked = unpackNotesWithMeta((e as any).notes);
          const invMonth =
            typeof (e as any).invoice_month === 'string' && /^\d{4}-\d{2}$/.test((e as any).invoice_month)
              ? (e as any).invoice_month
              : typeof unpacked.meta?.invoice_month === 'string' && /^\d{4}-\d{2}$/.test(unpacked.meta.invoice_month)
                ? unpacked.meta.invoice_month
                : undefined;
          return {
            id: e.id,
            credit_card_id: e.credit_card_id!,
            description: e.description,
            amount: Number(e.amount || 0),
            date: e.date,
            invoice_month: invMonth,
            category_name: e.category_name,
            installments: e.installments || 1,
            current_installment: e.current_installment || 1,
            third_party_name: e.third_party_name,
          };
        });
      }
    } catch {
      return [];
    }
    return [];
  },

  async fetchCards(): Promise<DbCard[] | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    if (typeof window !== 'undefined') {
      try {
        const proxyRows = await dbProxySelect<any>('credit_cards', user.id);
        if (proxyRows !== null) {
          await syncCardMetaFromCloud(user.id);
          const formatted = applyCardMeta(proxyRows
            .map(c => ({
              ...c,
              credit_limit: Number(c.credit_limit || 0),
              limit_used: Number(c.limit_used || 0),
            }))
            .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR')) as DbCard[]);
          saveLocalCards(user.id, formatted);
          return formatted;
        }
      } catch (err) {
        console.warn('Erro ao buscar cartões via /api/db:', err);
      }
    }

    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from('credit_cards')
        .select('*')
        .eq('user_id', user.id)
        .order('name', { ascending: true });

      if (!error && data !== null) {
        const formatted = applyCardMeta(data.map(c => ({
          ...c,
          credit_limit: Number(c.credit_limit || 0),
          limit_used: Number(c.limit_used || 0),
        })) as DbCard[]);
        saveLocalCards(user.id, formatted);
        return formatted;
      }
    } catch (err) {
      console.warn('Erro ao buscar cartões do Supabase, usando backup local:', err);
    }

    return applyCardMeta(getLocalCards(user.id));
  },

  /** Edita nome, limite, fechamento, vencimento e final do cartão. */
  async updateCard(id: string, updates: { name?: string; credit_limit?: number; closing_day?: number; due_day?: number; last_digits?: string }): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    const { last_digits, ...dbFields } = updates;
    const currentLocal = getLocalCards(user.id);
    saveLocalCards(user.id, currentLocal.map(c => (c.id === id ? { ...c, ...dbFields, ...(last_digits ? { last_digits } : {}) } : c)));

    if (last_digits) await saveCardMeta(user.id, id, { last_digits });
    if (Object.keys(dbFields).length === 0 || !isValidUuid(id)) return true;

    try {
      const res = await authedFetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update', table: 'credit_cards', id, payload: dbFields }),
      });
      return res.ok;
    } catch (err) {
      console.warn('Erro ao atualizar cartão na nuvem:', err);
      return false;
    }
  },

  /** Atualiza final, banco, bandeira ou cor de um cartão (guardados à parte da tabela). */
  async updateCardDetails(id: string, details: { last_digits?: string; bank?: string; brand?: string; color?: string }): Promise<void> {
    const user = await getAuthenticatedUser();
    if (!user) return;
    const currentLocal = getLocalCards(user.id);
    saveLocalCards(user.id, currentLocal.map(c => (c.id === id ? { ...c, ...details } : c)));
    await saveCardMeta(user.id, id, details);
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
        const res = await authedFetch('/api/db', {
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
      // A tabela não guarda final/banco/bandeira/cor: mantém o que foi digitado e salva à parte
      const saved = {
        ...insertedData,
        bank: insertedData.bank || card.bank,
        brand: insertedData.brand || card.brand,
        last_digits: insertedData.last_digits && insertedData.last_digits !== '0000' ? insertedData.last_digits : card.last_digits,
        color: insertedData.color || card.color,
        credit_limit: Number(insertedData.credit_limit || 0),
        limit_used: Number(insertedData.limit_used || 0),
      } as DbCard;
      await saveCardMeta(user.id, saved.id, { last_digits: card.last_digits, bank: card.bank, brand: card.brand, color: card.color });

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

    await secureDeleteRow('credit_cards', id);

    return true;
  },

  async fetchCardExpenses(cardId?: string): Promise<DbCardExpense[] | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    let rawRows: any[] = [];
    if (typeof window !== 'undefined') {
      const proxyRows = await dbProxySelect('transactions', user.id);
      if (proxyRows !== null) {
        rawRows = proxyRows
          .filter((r: any) => Boolean(r.credit_card_id) && (!cardId || r.credit_card_id === cardId))
          .sort((a: any, b: any) => String(b.date || '').localeCompare(String(a.date || '')));
        return rawRows.map(e => {
          const { meta } = unpackNotesWithMeta(e.notes);
          return {
            ...e,
            amount: Number(e.amount || 0),
            invoice_month: e.invoice_month || meta.invoice_month || undefined,
            category_name: e.category_name || meta.category_name || undefined,
            third_party_name: e.third_party_name || meta.third_party_name || undefined,
          };
        }) as DbCardExpense[];
      }
    }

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
      if (!error && Array.isArray(data)) {
        rawRows = data;
      }
    } catch (err) {
      console.warn('Erro ao buscar despesas do cartão diretamente:', err);
    }

    return rawRows.map(e => {
      const { meta } = unpackNotesWithMeta(e.notes);
      return {
        ...e,
        amount: Number(e.amount || 0),
        invoice_month: e.invoice_month || meta.invoice_month || undefined,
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
    invoice_month?: string;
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
        invoice_month: expense.invoice_month,
      }),
      is_paid: true,
    };

    let insertedData: any = null;

    if (typeof window !== 'undefined') {
      insertedData = await dbProxyUpsert('transactions', payload);
    }

    if (!insertedData) {
      try {
        const client = supabaseAdmin || supabase;
        const { data, error } = await client
          .from('transactions')
          .insert(payload)
          .select()
          .single();
        if (!error && data) insertedData = data;
      } catch (err) {
        console.warn('Erro ao inserir despesa do cartão no Supabase:', err);
      }
    }

    if (insertedData) {
      const { meta } = unpackNotesWithMeta(insertedData.notes);
      return {
        ...insertedData,
        credit_card_id: insertedData.credit_card_id || expense.credit_card_id,
        amount: Number(insertedData.amount || 0),
        invoice_month: insertedData.invoice_month || meta.invoice_month || expense.invoice_month,
        category_name: insertedData.category_name || meta.category_name || expense.category_name,
        third_party_name: insertedData.third_party_name || meta.third_party_name || expense.third_party_name,
      } as DbCardExpense;
    }

    return null;
  },

  async createCardExpenseBatch(expenses: Array<{
    credit_card_id: string;
    description: string;
    amount: number;
    date: string;
    invoice_month?: string;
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
        invoice_month: e.invoice_month,
      }),
      is_paid: true,
    }));

    if (typeof window !== 'undefined') {
      const batchSaved = await dbProxyBatchUpsert<any>('transactions', rows);
      if (batchSaved && batchSaved.length > 0) {
        return batchSaved.map((r: any) => {
          const { meta } = unpackNotesWithMeta(r.notes);
          return {
            ...r,
            amount: Number(r.amount || 0),
            invoice_month: r.invoice_month || meta.invoice_month || undefined,
            category_name: r.category_name || meta.category_name || undefined,
            third_party_name: r.third_party_name || meta.third_party_name || undefined,
          };
        }) as DbCardExpense[];
      }
    }

    const client = supabaseAdmin || supabase;
    const { data, error } = await client
      .from('transactions')
      .insert(rows)
      .select();

    if (!error && Array.isArray(data) && data.length > 0) {
      return data.map((d: any) => {
        const { meta } = unpackNotesWithMeta(d.notes);
        return {
          ...d,
          amount: Number(d.amount || 0),
          invoice_month: d.invoice_month || meta.invoice_month || undefined,
          category_name: d.category_name || meta.category_name || undefined,
          third_party_name: d.third_party_name || meta.third_party_name || undefined,
        };
      }) as DbCardExpense[];
    }

    console.error('Erro ao registrar lote de despesas no cartão:', error);
    return null;
  },

  async updateCardExpense(id: string, expense: {
    credit_card_id?: string;
    description?: string;
    amount?: number;
    date?: string;
    invoice_month?: string;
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
    if (
      expense.category_name !== undefined ||
      expense.third_party_name !== undefined ||
      expense.invoice_month !== undefined
    ) {
      updatePayload.notes = packNotesWithMeta(null, {
        category_name: expense.category_name,
        third_party_name: expense.third_party_name,
        invoice_month: expense.invoice_month,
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
    return transactionsService.deleteTransaction(id);
  }
};
