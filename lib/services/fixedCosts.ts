import { authedFetch } from './authedFetch';
import { getAuthenticatedUser } from '@/lib/supabase';
import { generateUuid } from '@/lib/utils/uuid';
import { dbProxySelect } from './dbSyncHelper';

const FIXED_COSTS_ROW_NAME = '__KAXXA_FIXED_COSTS__';
const STORAGE_KEY_PREFIX = 'kaxxa_fixed_costs_backup_';
const UNIFIED_USER_IDS = ['b0a91108-2b2f-4e43-86a8-260969705b7f', 'b141c1ba-97c9-4b20-a662-aedeb4b38acd'];
const CANONICAL_UNIFIED_ID = 'b0a91108-2b2f-4e43-86a8-260969705b7f';

export interface FixedCostItem {
  id: string;
  name: string;
  estimatedAmount: number;
  dueDay: number;
  category?: string;
  paidMonths: Record<string, { amount: number; paidAt: string; txId?: string }>;
  /** Primeiro mês (AAAA-MM) em que o custo vale. Sem valor = sempre valeu. */
  startMonth?: string;
  /** Último mês (AAAA-MM) em que o custo vale. Sem valor = segue todo mês. */
  endMonth?: string;
  /** Meses em que o custo foi excluído só naquele mês. */
  skipMonths?: string[];
  /** Valor diferente só naquele mês. */
  monthAmounts?: Record<string, number>;
  /** Novo valor a partir de um mês (vale até a próxima mudança). */
  amountChanges?: Record<string, number>;
  /** 'income' = receita prevista (salário etc.). Sem valor = custo fixo. */
  kind?: 'income';
}

/** É uma receita prevista (salário, aluguel recebido...) e não um custo fixo? */
export function isFixedIncome(fc: FixedCostItem): boolean {
  return fc.kind === 'income';
}

/** O custo fixo vale no mês informado (AAAA-MM)? */
export function isFixedActiveIn(fc: FixedCostItem, monthKey: string): boolean {
  if (fc.startMonth && monthKey < fc.startMonth) return false;
  if (fc.endMonth && monthKey > fc.endMonth) return false;
  if (fc.skipMonths?.includes(monthKey)) return false;
  return true;
}

/** Valor previsto do custo naquele mês, considerando ajustes do mês e mudanças de valor. */
export function fixedAmountFor(fc: FixedCostItem, monthKey: string): number {
  const single = fc.monthAmounts?.[monthKey];
  if (single !== undefined) return Number(single);
  const from = Object.keys(fc.amountChanges || {})
    .filter(k => k <= monthKey)
    .sort()
    .pop();
  return Number(from ? fc.amountChanges![from] : fc.estimatedAmount || 0);
}


export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function toCanonicalUserId(userId: string): string {
  return UNIFIED_USER_IDS.includes(userId) ? CANONICAL_UNIFIED_ID : userId;
}

function readLocalFixedCosts(userId?: string): FixedCostItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const keys = userId
      ? [`${STORAGE_KEY_PREFIX}${toCanonicalUserId(userId)}`, `${STORAGE_KEY_PREFIX}${userId}`, 'kaxxa_fixed_costs_backup']
      : ['kaxxa_fixed_costs_backup'];
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
    return [];
  } catch {
    return [];
  }
}

function writeLocalFixedCosts(userId: string, items: FixedCostItem[]) {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(items);
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${toCanonicalUserId(userId)}`, serialized);
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${userId}`, serialized);
    localStorage.setItem('kaxxa_fixed_costs_backup', serialized);
  } catch {}
}

async function fetchRemoteRow(canonicalId: string): Promise<{ id: string; contact_info: string } | null> {
  const rows = await dbProxySelect<any>('third_parties', canonicalId);
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const matching = rows.filter(r => r && r.name === FIXED_COSTS_ROW_NAME && r.contact_info);
  if (matching.length === 0) return null;
  matching.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  return matching[0];
}

async function persistRemote(canonicalId: string, items: FixedCostItem[]): Promise<void> {
  const existing = await fetchRemoteRow(canonicalId);
  const payload = {
    user_id: canonicalId,
    name: FIXED_COSTS_ROW_NAME,
    contact_info: JSON.stringify({ items, updatedAt: Date.now() }),
  };

  await authedFetch('/api/db', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      existing
        ? { action: 'update', table: 'third_parties', id: existing.id, payload }
        : { action: 'insert', table: 'third_parties', payload: { id: generateUuid(), ...payload } }
    ),
  }).catch(err => console.warn('Erro ao sincronizar custos fixos na nuvem:', err));
}

export const fixedCostsService = {
  getCachedFixedCosts(): FixedCostItem[] {
    if (typeof window === 'undefined') return [];
    try {
      const rawUser = localStorage.getItem('kaxxa_user_cache');
      const userId = rawUser ? JSON.parse(rawUser)?.id : undefined;
      return readLocalFixedCosts(userId);
    } catch {
      return [];
    }
  },

  async getFixedCosts(): Promise<FixedCostItem[]> {
    const user = await getAuthenticatedUser();
    if (!user) return readLocalFixedCosts();

    const canonicalId = toCanonicalUserId(user.id);
    if (typeof window !== 'undefined') {
      try {
        const remote = await fetchRemoteRow(canonicalId);
        if (remote?.contact_info) {
          const parsed = JSON.parse(remote.contact_info);
          const list = Array.isArray(parsed?.items) ? parsed.items : [];
          writeLocalFixedCosts(user.id, list);
          return list;
        }
      } catch (e) {
        console.warn('Erro ao buscar custos fixos na nuvem:', e);
      }
    }
    return readLocalFixedCosts(user.id);
  },

  async saveFixedCosts(items: FixedCostItem[]): Promise<void> {
    const user = await getAuthenticatedUser();
    if (!user) {
      if (typeof window !== 'undefined') {
        localStorage.setItem('kaxxa_fixed_costs_backup', JSON.stringify(items));
      }
      return;
    }

    const canonicalId = toCanonicalUserId(user.id);
    writeLocalFixedCosts(user.id, items);
    if (typeof window !== 'undefined') {
      await persistRemote(canonicalId, items);
    }
  },
};

type TxLike = { id: string | number; description?: string; name?: string; date?: string; rawDate?: string; amount: number };

/** O pagamento registrado no custo fixo é este lançamento? (pelo id ou, nos antigos, por nome, data e valor) */
export function isFixedPaymentTx(fc: FixedCostItem, paid: { amount: number; paidAt: string; txId?: string }, tx: TxLike): boolean {
  if (paid.txId) return String(tx.id) === String(paid.txId);
  const name = (tx.description ?? tx.name ?? '').trim().toLowerCase();
  const date = (tx.rawDate ?? tx.date ?? '').slice(0, 10);
  return name === fc.name.trim().toLowerCase() && date === paid.paidAt && Math.abs(Math.abs(Number(tx.amount)) - paid.amount) < 0.01;
}

/**
 * Tira dos custos fixos os pagamentos cujo lançamento não existe mais no extrato.
 * Devolve null se nada mudou.
 */
export function pruneOrphanFixedPayments(items: FixedCostItem[], txs: TxLike[]): FixedCostItem[] | null {
  let changed = false;
  // Só confere pagamentos dentro do período dos lançamentos carregados.
  const oldest = txs.reduce((m, tx) => { const d = (tx.rawDate ?? tx.date ?? "").slice(0, 10); return d && d < m ? d : m; }, "9999-99-99");
  const next = items.map(fc => {
    const entries = Object.entries(fc.paidMonths || {});
    const kept = entries.filter(([, paid]) => paid.paidAt < oldest || txs.some(tx => isFixedPaymentTx(fc, paid, tx)));
    if (kept.length === entries.length) return fc;
    changed = true;
    return { ...fc, paidMonths: Object.fromEntries(kept) };
  });
  return changed ? next : null;
}

/** Ao apagar um lançamento do extrato, o mês do custo fixo que ele pagava volta a ficar previsto. */
export async function unlinkFixedPayment(tx: TxLike): Promise<void> {
  const items = fixedCostsService.getCachedFixedCosts();
  let changed = false;
  const next = items.map(fc => {
    const entries = Object.entries(fc.paidMonths || {});
    const kept = entries.filter(([, paid]) => !isFixedPaymentTx(fc, paid, tx));
    if (kept.length === entries.length) return fc;
    changed = true;
    return { ...fc, paidMonths: Object.fromEntries(kept) };
  });
  if (changed) await fixedCostsService.saveFixedCosts(next);
}
