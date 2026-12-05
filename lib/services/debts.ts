import { authedFetch } from './authedFetch';
import { supabase, supabaseAdmin, getAuthenticatedUser } from '@/lib/supabase';
import { secureDeleteRow } from './secureDelete';
import { generateUuid, isValidUuid } from '@/lib/utils/uuid';
import { dbProxyUpsert, dbProxyBatchUpsert, dbProxyUpdate, dbProxyInsert, dbProxySelect, packNotesWithMeta, unpackNotesWithMeta } from './dbSyncHelper';

export interface DbAmortization {
  id: string;
  debt_id: string;
  user_id: string;
  date: string;
  amount_paid: number;
  interest_paid?: number;
  discount_or_saved_interest: number;
  type: 'REGULAR' | 'EXTRAORDINARY';
  installment_number?: number;
  installments_covered?: number;
  original_installment_value?: number;
  notes?: string;
}

function mapAmortizationRow(raw: any): DbAmortization {
  const { cleanNotes, meta } = unpackNotesWithMeta(raw?.notes);
  return {
    id: raw.id,
    debt_id: raw.debt_id,
    user_id: raw.user_id,
    date: raw.date,
    amount_paid: Number(raw.amount_paid || 0),
    interest_paid: Number(raw.interest_paid ?? meta.interest_paid ?? 0),
    discount_or_saved_interest: Number(raw.discount_or_saved_interest || 0),
    type: raw.type === 'REGULAR' ? 'REGULAR' : 'EXTRAORDINARY',
    installment_number:
      raw.installment_number !== undefined
        ? Number(raw.installment_number)
        : meta.installment_number !== undefined
          ? Number(meta.installment_number)
          : undefined,
    installments_covered:
      raw.installments_covered !== undefined
        ? Number(raw.installments_covered)
        : meta.installments_covered !== undefined
          ? Number(meta.installments_covered)
          : undefined,
    original_installment_value:
      raw.original_installment_value !== undefined
        ? Number(raw.original_installment_value)
        : meta.original_installment_value !== undefined
          ? Number(meta.original_installment_value)
          : undefined,
    notes: cleanNotes,
  };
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

    const deletedIds = getDeletedDebtIds();
    const mapRow = (debt: any) => ({
      ...debt,
      original_amount: Number(debt.original_amount || 0),
      current_balance: Number(debt.current_balance || 0),
      monthly_payment: Number(debt.monthly_payment || 0),
      total_paid: Number(debt.total_paid || 0),
      total_discounts: Number(debt.total_discounts || 0),
      total_installments: Number(debt.total_installments || 0),
      paid_installments: Number(debt.paid_installments || 0),
      interest_numeric: Number(debt.interest_numeric || 0),
      amortizations: Array.isArray(debt.amortizations) ? debt.amortizations.map(mapAmortizationRow) : [],
    }) as DbDebt;

    if (typeof window !== 'undefined') {
      try {
        const proxyRows = await dbProxySelect<any>('debts', user.id);
        if (proxyRows !== null) {
          const formatted = proxyRows
            .filter(debt => debt && debt.id && !deletedIds.has(String(debt.id)))
            .map(mapRow);
          saveLocalDebts(user.id, formatted);
          return formatted;
        }
      } catch (err) {
        console.warn('Erro ao buscar dívidas via /api/db:', err);
      }
    }

    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from('debts')
        .select('*, amortizations(*)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (!error && data !== null) {
        const formatted = data
          .filter(debt => debt && debt.id && !deletedIds.has(String(debt.id)))
          .map(mapRow);
        saveLocalDebts(user.id, formatted);
        return formatted;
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

    await secureDeleteRow('debts', id);

    return true;
  },

  async addAmortization(debtId: string, amortData: {
    date: string;
    amountPaid: number;
    interestPaid?: number;
    discountOrSavedInterest: number;
    type: 'REGULAR' | 'EXTRAORDINARY';
    installmentsPaid?: number;
    installmentNumber?: number;
    originalInstallmentValue?: number;
    notes?: string;
  }): Promise<DbAmortization | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    const instIncrement =
      amortData.installmentsPaid !== undefined
        ? Math.max(0, Number(amortData.installmentsPaid || 0))
        : amortData.type === 'REGULAR'
          ? 1
          : 0;

    const packedNotes =
      packNotesWithMeta(amortData.notes || '', {
        installment_number: amortData.installmentNumber,
        installments_covered: instIncrement > 0 ? instIncrement : undefined,
        original_installment_value: amortData.originalInstallmentValue,
        interest_paid: amortData.interestPaid,
      }) || '';

    const amortDbPayload = {
      id: generateUuid(),
      debt_id: debtId,
      user_id: user.id,
      date: amortData.date,
      amount_paid: Number(amortData.amountPaid || 0),
      discount_or_saved_interest: Number(amortData.discountOrSavedInterest || 0),
      type: amortData.type,
      notes: packedNotes,
    };

    const amortClientObj: DbAmortization = {
      ...amortDbPayload,
      interest_paid: Number(amortData.interestPaid || 0),
      installment_number: amortData.installmentNumber,
      installments_covered: instIncrement > 0 ? instIncrement : undefined,
      original_installment_value: amortData.originalInstallmentValue,
      notes: amortData.notes || '',
    };

    const currentLocal = getLocalDebts(user.id);
    let debt: any = currentLocal.find(d => d.id === debtId);
    if (!debt && typeof window !== 'undefined') {
      const remoteRows = await dbProxySelect<any>('debts', user.id);
      debt = remoteRows?.find(d => String(d.id) === String(debtId));
    }

    let debtUpdates: Record<string, any> | null = null;
    if (debt) {
      const newPaid = Number(debt.total_paid || 0) + Number(amortData.amountPaid || 0);
      const newDiscounts = Number(debt.total_discounts || 0) + Number(amortData.discountOrSavedInterest || 0);
      const reduction = Number(amortData.amountPaid || 0) + Number(amortData.discountOrSavedInterest || 0);
      const newBalance = Math.max(0, Number(debt.current_balance || 0) - reduction);
      const totalInst = Number(debt.total_installments || 0);
      const rawPaidInst = Number(debt.paid_installments || 0) + instIncrement;
      const newPaidInstallments = totalInst > 0 ? Math.min(totalInst, rawPaidInst) : rawPaidInst;
      const isPaidOff = newBalance <= 0;

      debtUpdates = {
        current_balance: newBalance,
        total_paid: newPaid,
        total_discounts: newDiscounts,
        paid_installments: newPaidInstallments,
        status: (isPaidOff ? 'PAID_OFF' : debt.status) as 'ACTIVE' | 'PAID_OFF',
      };

      saveLocalDebts(
        user.id,
        currentLocal.map(d =>
          d.id === debtId
            ? {
                ...d,
                ...debtUpdates,
                amortizations: [amortClientObj, ...(d.amortizations || [])],
              }
            : d
        )
      );
    }

    if (typeof window !== 'undefined') {
      await Promise.all([
        dbProxyInsert('amortizations', amortDbPayload),
        debtUpdates ? dbProxyUpdate('debts', debtId, debtUpdates) : Promise.resolve(true),
      ]);
      return amortClientObj;
    }

    const client = supabaseAdmin || supabase;
    await Promise.all([
      client.from('amortizations').insert(amortDbPayload),
      debtUpdates
        ? client.from('debts').update(debtUpdates).eq('id', debtId).eq('user_id', user.id)
        : Promise.resolve(null),
    ]);

    return amortClientObj;
  },

  async updateAmortization(
    debtId: string,
    amortId: string,
    updates: {
      date: string;
      amountPaid: number;
      interestPaid?: number;
      discountOrSavedInterest: number;
      type: 'REGULAR' | 'EXTRAORDINARY';
      installmentNumber?: number;
      installmentsCovered?: number;
      originalInstallmentValue?: number;
      notes?: string;
    }
  ): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    const currentLocal = getLocalDebts(user.id);
    let debt: any = currentLocal.find(d => d.id === debtId);
    if (!debt && typeof window !== 'undefined') {
      const remoteRows = await dbProxySelect<any>('debts', user.id);
      debt = remoteRows?.find(d => String(d.id) === String(debtId));
    }

    const oldAmort = (debt?.amortizations || []).find((a: any) => String(a.id) === String(amortId));
    const oldPaid = Number(oldAmort?.amount_paid || 0);
    const oldDisc = Number(oldAmort?.discount_or_saved_interest || 0);
    const newPaid = Number(updates.amountPaid || 0);
    const newDisc = Number(updates.discountOrSavedInterest || 0);

    const deltaPaid = newPaid - oldPaid;
    const deltaDisc = newDisc - oldDisc;
    const deltaTotal = deltaPaid + deltaDisc;

    const packedNotes =
      packNotesWithMeta(updates.notes || '', {
        installment_number: updates.installmentNumber,
        installments_covered: updates.installmentsCovered,
        original_installment_value: updates.originalInstallmentValue,
        interest_paid: updates.interestPaid,
      }) || '';

    const amortDbUpdates = {
      date: updates.date,
      amount_paid: newPaid,
      discount_or_saved_interest: newDisc,
      type: updates.type,
      notes: packedNotes,
    };

    const amortClientUpdates: Partial<DbAmortization> = {
      ...amortDbUpdates,
      interest_paid: Number(updates.interestPaid || 0),
      installment_number: updates.installmentNumber,
      installments_covered: updates.installmentsCovered,
      original_installment_value: updates.originalInstallmentValue,
      notes: updates.notes || '',
    };

    let debtUpdates: Record<string, any> | null = null;
    if (debt) {
      const nextPaid = Math.max(0, Number(debt.total_paid || 0) + deltaPaid);
      const nextDiscounts = Math.max(0, Number(debt.total_discounts || 0) + deltaDisc);
      const nextBalance = Math.max(0, Number(debt.current_balance || 0) - deltaTotal);
      debtUpdates = {
        current_balance: nextBalance,
        total_paid: nextPaid,
        total_discounts: nextDiscounts,
        status: nextBalance <= 0 ? 'PAID_OFF' : 'ACTIVE',
      };

      saveLocalDebts(
        user.id,
        currentLocal.map(d =>
          d.id === debtId
            ? {
                ...d,
                ...debtUpdates,
                amortizations: (d.amortizations || []).map(a =>
                  String(a.id) === String(amortId) ? { ...a, ...amortClientUpdates } : a
                ),
              }
            : d
        )
      );
    }

    if (typeof window !== 'undefined') {
      await Promise.all([
        dbProxyUpdate('amortizations', amortId, amortDbUpdates),
        debtUpdates ? dbProxyUpdate('debts', debtId, debtUpdates) : Promise.resolve(true),
      ]);
      return true;
    }

    return true;
  },

  async deleteAmortization(debtId: string, amortId: string): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    const currentLocal = getLocalDebts(user.id);
    let debt: any = currentLocal.find(d => d.id === debtId);
    if (!debt && typeof window !== 'undefined') {
      const remoteRows = await dbProxySelect<any>('debts', user.id);
      debt = remoteRows?.find(d => String(d.id) === String(debtId));
    }

    const oldRaw = (debt?.amortizations || []).find((a: any) => String(a.id) === String(amortId));
    const oldAmort = oldRaw ? mapAmortizationRow(oldRaw) : null;
    const oldPaid = Number(oldAmort?.amount_paid || 0);
    const oldDisc = Number(oldAmort?.discount_or_saved_interest || 0);
    const oldCovered = oldAmort?.installments_covered ?? (oldAmort?.type === 'REGULAR' ? 1 : 0);

    let debtUpdates: Record<string, any> | null = null;
    if (debt && oldAmort) {
      const nextPaid = Math.max(0, Number(debt.total_paid || 0) - oldPaid);
      const nextDiscounts = Math.max(0, Number(debt.total_discounts || 0) - oldDisc);
      const nextBalance = Math.min(
        Number(debt.original_amount || 0) || Number(debt.current_balance || 0) + oldPaid + oldDisc,
        Number(debt.current_balance || 0) + oldPaid + oldDisc
      );
      const nextPaidInst = Math.max(0, Number(debt.paid_installments || 0) - oldCovered);

      debtUpdates = {
        current_balance: nextBalance,
        total_paid: nextPaid,
        total_discounts: nextDiscounts,
        paid_installments: nextPaidInst,
        status: nextBalance <= 0 ? 'PAID_OFF' : 'ACTIVE',
      };

      saveLocalDebts(
        user.id,
        currentLocal.map(d =>
          d.id === debtId
            ? {
                ...d,
                ...debtUpdates,
                amortizations: (d.amortizations || []).filter(a => String(a.id) !== String(amortId)),
              }
            : d
        )
      );
    }

    if (typeof window !== 'undefined') {
      await Promise.all([
        authedFetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', table: 'amortizations', id: amortId }),
        }).catch(() => null),
        debtUpdates ? dbProxyUpdate('debts', debtId, debtUpdates) : Promise.resolve(true),
      ]);
      return true;
    }

    return true;
  }
};
