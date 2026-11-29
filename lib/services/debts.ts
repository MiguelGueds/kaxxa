import { supabase, supabaseAdmin, getAuthenticatedUser } from '@/lib/supabase';
import { generateUuid, isValidUuid } from '@/lib/utils/uuid';
import { dbProxyUpsert, dbProxyBatchUpsert, dbProxyUpdate, dbProxyInsert, dbProxySelect } from './dbSyncHelper';

export interface DbAmortization {
  id: string;
  debt_id: string;
  user_id: string;
  date: string;
  amount_paid: number;
  discount_or_saved_interest: number;
  type: 'REGULAR' | 'EXTRAORDINARY';
  notes?: string;
}

export interface DbDebt {
  id: string;
  user_id: string;
  name: string;
  bank: string;
  creditor_type: 'BANK' | 'PERSON';
  category: string;
  original_amount: number;
  current_balance: number;
  monthly_payment: number;
  total_paid: number;
  total_discounts: number;
  total_installments: number;
  paid_installments: number;
  interest_rate: string;
  interest_numeric: number;
  due_day: number;
  start_date?: string;
  estimated_end_date?: string;
  status: 'ACTIVE' | 'PAID_OFF';
  is_third_party_responsibility: boolean;
  third_party_debtor_name?: string;
  notes?: string;
  amortizations?: DbAmortization[];
}

const STORAGE_KEY = 'kaxxa_debts_backup';
const DELETED_DEBTS_KEY = 'kaxxa_deleted_debt_ids';

function getDeletedDebtIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(DELETED_DEBTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

function markDebtDeleted(id: string) {
  if (typeof window === 'undefined' || !id) return;
  try {
    const current = getDeletedDebtIds();
    current.add(String(id));
    localStorage.setItem(DELETED_DEBTS_KEY, JSON.stringify(Array.from(current).slice(-300)));
  } catch {}
}

function getLocalDebts(userId: string): DbDebt[] {
  if (typeof window === 'undefined') return [];
  try {
    const deletedIds = getDeletedDebtIds();
    const itemsMap = new Map<string, DbDebt>();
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
              if (item && item.id && item.name && !deletedIds.has(String(item.id))) {
                const dedupeKey = String(item.id);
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

function saveLocalDebts(userId: string, items: DbDebt[]) {
  if (typeof window === 'undefined') return;
  try {
    const deletedIds = getDeletedDebtIds();
    const cleanItems = (items || []).filter(i => i && i.id && !deletedIds.has(String(i.id)));
    localStorage.setItem(`${STORAGE_KEY}_${userId}`, JSON.stringify(cleanItems));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanItems));
    localStorage.removeItem('mindfinance_debts_backup');
    localStorage.removeItem('kaxxa_debts');
    localStorage.removeItem(`${STORAGE_KEY}_usr_miguelguedes110_gmail_com`);
  } catch (e) {
    console.error('Erro ao salvar dívidas no localStorage:', e);
  }
}

export const debtsService = {
  getCachedDebts(): DbDebt[] {
    if (typeof window === 'undefined') return [];
    try {
      const rawUser = localStorage.getItem('kaxxa_user_cache');
      const userId = rawUser ? JSON.parse(rawUser)?.id || 'default' : 'default';
      return getLocalDebts(userId);
    } catch {
      return [];
    }
  },

  async fetchDebts(): Promise<DbDebt[] | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from('debts')
        .select('*, amortizations(*)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (!error && data !== null) {
        let rawList = [...data];
        if (rawList.length === 0) {
          const proxyRows = await dbProxySelect('debts', user.id);
          if (proxyRows && proxyRows.length > 0) rawList = proxyRows;
        }

        const deletedIds = getDeletedDebtIds();
        const formatted = rawList
          .filter(debt => debt && !deletedIds.has(String(debt.id)))
          .map(debt => ({
            ...debt,
            original_amount: Number(debt.original_amount || 0),
            current_balance: Number(debt.current_balance || 0),
            monthly_payment: Number(debt.monthly_payment || 0),
            total_paid: Number(debt.total_paid || 0),
            total_discounts: Number(debt.total_discounts || 0),
            total_installments: Number(debt.total_installments || 0),
            paid_installments: Number(debt.paid_installments || 0),
            interest_numeric: Number(debt.interest_numeric || 0),
          })) as DbDebt[];

        const localItems = getLocalDebts(user.id);
        const pendingLocal = localItems.filter(local =>
          !deletedIds.has(String(local.id)) &&
          !formatted.some(remote => remote.id === local.id)
        );

        const uninsertedPending: DbDebt[] = [];
        if (pendingLocal.length > 0) {
          const payloads = pendingLocal.map(item => {
            const { user_id, amortizations, ...cleanItem } = item;
            const newUuid = isValidUuid(item.id) ? item.id : generateUuid();
            return {
              ...cleanItem,
              id: newUuid,
              user_id: user.id,
              monthly_payment: Number(cleanItem.monthly_payment || 0),
              original_amount: Number(cleanItem.original_amount || 0),
              current_balance: Number(cleanItem.current_balance || 0),
            };
          });
          const syncedRows = await dbProxyBatchUpsert('debts', payloads);
          if (syncedRows && syncedRows.length > 0) {
            const syncedIds = new Set(syncedRows.map((r: any) => String(r.id)));
            for (const row of syncedRows) {
              formatted.unshift({
                ...row,
                original_amount: Number(row.original_amount || 0),
                current_balance: Number(row.current_balance || 0),
                monthly_payment: Number(row.monthly_payment || 0),
                total_paid: Number(row.total_paid || 0),
                total_discounts: Number(row.total_discounts || 0),
                total_installments: Number(row.total_installments || 0),
                paid_installments: Number(row.paid_installments || 0),
                interest_numeric: Number(row.interest_numeric || 0),
              } as DbDebt);
            }
            for (let i = 0; i < pendingLocal.length; i++) {
              if (!syncedIds.has(String(payloads[i].id))) {
                uninsertedPending.push(pendingLocal[i]);
              }
            }
          } else {
            uninsertedPending.push(...pendingLocal);
          }
        }

        const mergedAll = [...formatted, ...uninsertedPending];
        saveLocalDebts(user.id, mergedAll);
        return mergedAll;
      }
    } catch (err) {
      console.warn('Erro ao buscar dívidas do Supabase, usando backup local:', err);
    }

    return getLocalDebts(user.id);
  },

  async createDebt(debtData: Omit<DbDebt, 'id' | 'user_id' | 'amortizations'>): Promise<DbDebt | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    const generatedId = generateUuid();
    const newItem: DbDebt = {
      ...debtData,
      id: generatedId,
      user_id: user.id,
    };

    const payload = {
      ...debtData,
      id: generatedId,
      user_id: user.id,
      monthly_payment: Number(debtData.monthly_payment || 0),
      original_amount: Number(debtData.original_amount || 0),
      current_balance: Number(debtData.current_balance || 0),
    };

    let insertedData: any = null;

    try {
      const { data, error } = await supabase
        .from('debts')
        .upsert(payload, { onConflict: 'id' })
        .select('*, amortizations(*)')
        .single();

      if (!error && data) {
        insertedData = data;
      } else {
        insertedData = await dbProxyUpsert('debts', payload);
      }
    } catch (err) {
      console.warn('Exceção ao cadastrar dívida no Supabase, tentando proxy /api/db:', err);
      insertedData = await dbProxyUpsert('debts', payload);
    }

    const saved: DbDebt = insertedData
      ? ({
          ...newItem,
          ...insertedData,
          original_amount: Number(insertedData.original_amount ?? newItem.original_amount),
          current_balance: Number(insertedData.current_balance ?? newItem.current_balance),
          monthly_payment: Number(insertedData.monthly_payment ?? newItem.monthly_payment),
        } as DbDebt)
      : newItem;

    const currentLocal = getLocalDebts(user.id);
    saveLocalDebts(user.id, [saved, ...currentLocal.filter(d => d.id !== saved.id)]);
    return saved;
  },

  async updateDebt(id: string, updates: Partial<DbDebt>): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    const currentLocal = getLocalDebts(user.id);
    saveLocalDebts(user.id, currentLocal.map(item => item.id === id ? { ...item, ...updates } : item));

    const client = supabaseAdmin || supabase;
    const { error } = await client
      .from('debts')
      .update(updates)
      .eq('id', id)
      .eq('user_id', user.id);

    if (!error) return true;
    return await dbProxyUpdate('debts', id, updates as Record<string, any>);
  },

  async deleteDebt(id: string): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    markDebtDeleted(id);
    const currentLocal = getLocalDebts(user.id);
    saveLocalDebts(user.id, currentLocal.filter(item => item.id !== id));

    try {
      if (typeof window !== 'undefined') {
        await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', table: 'debts', id }),
        });
      }
      const client = supabaseAdmin || supabase;
      await client
        .from('debts')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);
    } catch {}

    return true;
  },

  async addAmortization(debtId: string, amortData: {
    date: string;
    amountPaid: number;
    discountOrSavedInterest: number;
    type: 'REGULAR' | 'EXTRAORDINARY';
    notes?: string;
  }): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    const amortPayload = {
      id: generateUuid(),
      debt_id: debtId,
      user_id: user.id,
      date: amortData.date,
      amount_paid: amortData.amountPaid,
      discount_or_saved_interest: amortData.discountOrSavedInterest,
      type: amortData.type,
      notes: amortData.notes || '',
    };

    const client = supabaseAdmin || supabase;
    const { error: amortError } = await client
      .from('amortizations')
      .insert(amortPayload);

    if (amortError) {
      await dbProxyInsert('amortizations', amortPayload);
    }

    const currentLocal = getLocalDebts(user.id);
    const localDebt = currentLocal.find(d => d.id === debtId);
    const { data: remoteDebt } = await client
      .from('debts')
      .select('*')
      .eq('id', debtId)
      .eq('user_id', user.id)
      .single();

    const debt = remoteDebt || localDebt;
    if (!debt) return true;

    const newPaid = Number(debt.total_paid || 0) + Number(amortData.amountPaid);
    const newDiscounts = Number(debt.total_discounts || 0) + Number(amortData.discountOrSavedInterest);
    const reduction = Number(amortData.amountPaid) + Number(amortData.discountOrSavedInterest);
    const newBalance = Math.max(0, Number(debt.current_balance || 0) - reduction);
    const newPaidInstallments = Number(debt.paid_installments || 0) + (amortData.type === 'REGULAR' ? 1 : 0);
    const isPaidOff = newBalance <= 0;

    const debtUpdates = {
      current_balance: newBalance,
      total_paid: newPaid,
      total_discounts: newDiscounts,
      paid_installments: newPaidInstallments,
      status: (isPaidOff ? 'PAID_OFF' : debt.status) as 'ACTIVE' | 'PAID_OFF',
    };

    saveLocalDebts(
      user.id,
      currentLocal.map(d => (d.id === debtId ? { ...d, ...debtUpdates } : d))
    );

    const { error: updateErr } = await client
      .from('debts')
      .update(debtUpdates)
      .eq('id', debtId)
      .eq('user_id', user.id);

    if (updateErr) {
      await dbProxyUpdate('debts', debtId, debtUpdates);
    }

    return true;
  }
};
