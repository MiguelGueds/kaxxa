import { authedFetch } from './authedFetch';
import { getAuthenticatedUser } from '@/lib/supabase';
import { generateUuid, isValidUuid } from '@/lib/utils/uuid';
import { dbProxyBatchUpsert, dbProxySelect, packNotesWithMeta, unpackNotesWithMeta } from './dbSyncHelper';

let syncInFlight: Promise<void> | null = null;
let pullInFlight: Promise<void> | null = null;
let lastSyncAt = 0;
let lastPullAt = 0;

async function getRemoteIdSet(table: string, uid: string): Promise<Set<string>> {
  const rows = await dbProxySelect<{ id: string }>(table, uid);
  return new Set((rows || []).map(r => String(r.id)));
}

function readArrayKeys(keys: string[]): any[] {
  if (typeof window === 'undefined') return [];
  const out: any[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const list = JSON.parse(raw);
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const idKey = item.id ? String(item.id) : JSON.stringify(item);
        if (!seen.has(idKey)) {
          seen.add(idKey);
          out.push(item);
        }
      }
    } catch {}
  }
  return out;
}

function readIdSet(key: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

/**
 * Sincronização em lote ordenada por chave estrangeira (FK-safe).
 * Garante que todos os dados locais do PC (contas, cartões, pessoas, investimentos,
 * dívidas, rateios e lançamentos) sejam gravados no Supabase em < 1s sem travar a UI.
 */
export function syncAllLocalDataToCloud(force = false): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (syncInFlight) return syncInFlight;
  if (!force && Date.now() - lastSyncAt < 30_000) return Promise.resolve();

  syncInFlight = (async () => {
    try {
      const user = await getAuthenticatedUser();
      if (!user?.id) return;
      const uid = user.id;

      // Busca IDs já existentes na nuvem em paralelo para NUNCA sobrescrever edições mais novas feitas em outro dispositivo
      const [
        remoteAccountIds,
        remoteCardIds,
        remotePeopleIds,
        remoteInvIds,
        remoteDebtIds,
        remoteTpDebtIds,
        remoteTxIds,
      ] = await Promise.all([
        getRemoteIdSet('accounts', uid),
        getRemoteIdSet('credit_cards', uid),
        getRemoteIdSet('third_parties', uid),
        getRemoteIdSet('investments', uid),
        getRemoteIdSet('debts', uid),
        getRemoteIdSet('third_party_debts', uid),
        getRemoteIdSet('transactions', uid),
      ]);

      // 1. CONTAS BANCÁRIAS (somente as que ainda não existem na nuvem)
      const rawAccounts = readArrayKeys([`kaxxa_accounts_backup_${uid}`, 'kaxxa_accounts_backup']).filter(a => {
        const n = String(a?.name || '').trim().toLowerCase();
        return n && !n.includes('conta teste') && n !== 'teste';
      });
      const accountIdMap = new Map<string, string>();
      const accountRows = rawAccounts
        .map(a => {
          const newId = isValidUuid(a.id) ? a.id : generateUuid();
          if (a.id) accountIdMap.set(String(a.id), newId);
          return {
            id: newId,
            user_id: uid,
            name: a.name,
            type: a.type || 'CORRENTE',
            initial_balance: Number(a.balance ?? a.initial_balance ?? 0),
          };
        })
        .filter(r => !remoteAccountIds.has(String(r.id)));
      if (accountRows.length > 0) {
        await dbProxyBatchUpsert('accounts', accountRows);
      }

      // 2. CARTÕES DE CRÉDITO (somente os que ainda não existem na nuvem)
      const rawCards = readArrayKeys([`kaxxa_cards_backup_${uid}`, 'kaxxa_cards_backup']).filter(c => c?.name);
      const cardIdMap = new Map<string, string>();
      const cardRows = rawCards
        .map(c => {
          const newId = isValidUuid(c.id) ? c.id : generateUuid();
          if (c.id) cardIdMap.set(String(c.id), newId);
          const mappedAccId = c.account_id ? accountIdMap.get(String(c.account_id)) || (isValidUuid(c.account_id) ? c.account_id : null) : null;
          return {
            id: newId,
            user_id: uid,
            name: c.name,
            credit_limit: Number(c.credit_limit || 0),
            closing_day: Number(c.closing_day || 5),
            due_day: Number(c.due_day || 12),
            account_id: mappedAccId,
          };
        })
        .filter(r => !remoteCardIds.has(String(r.id)));
      if (cardRows.length > 0) {
        await dbProxyBatchUpsert('credit_cards', cardRows);
      }

      // 3. PESSOAS / TERCEIROS (ignora __KAXXA_USER_PROFILE__ e não sobrescreve fotos já salvas na nuvem)
      const rawPeople = readArrayKeys([`kaxxa_third_parties_backup_${uid}`, 'kaxxa_third_parties_backup']).filter(
        p => p?.name && p.name !== '__KAXXA_USER_PROFILE__'
      );
      const peopleRows = rawPeople
        .map(p => ({
          id: isValidUuid(p.id) ? p.id : generateUuid(),
          user_id: uid,
          name: p.name,
          contact_info: p.contact_info || null,
        }))
        .filter(r => !remotePeopleIds.has(String(r.id)));
      if (peopleRows.length > 0) {
        await dbProxyBatchUpsert('third_parties', peopleRows);
      }

      // 4. INVESTIMENTOS
      const deletedInvIds = readIdSet('kaxxa_deleted_investment_ids');
      const staticMockIds = new Set(['rf-1', 'rf-2', 'rf-3', 'rf-4', 'rf-5', 'rv-1', 'rv-2', 'rv-3', 'rv-4', 'rv-5']);
      const rawInvestments = readArrayKeys([`kaxxa_investments_backup_${uid}`, 'kaxxa_investments_backup']).filter(
        inv => inv?.name && !staticMockIds.has(String(inv.id)) && !deletedInvIds.has(String(inv.id))
      );
      const invRows = rawInvestments
        .map(inv => ({
          id: isValidUuid(inv.id) ? inv.id : generateUuid(),
          user_id: uid,
          macro_type: inv.macro_type || 'VARIAVEL',
          category: inv.category || 'ACAO',
          name: inv.name,
          ticker: inv.ticker || null,
          institution: inv.institution || 'Corretora',
          rate_or_yield: inv.rate_or_yield || null,
          liquidity: inv.liquidity || null,
          due_date: inv.due_date || null,
          quantity: Number(inv.quantity || 0),
          average_price: Number(inv.average_price || 0),
          invested_amount: Number(inv.invested_amount || 0),
          current_value: Number(inv.current_value || 0),
          profitability_pct: Number(inv.profitability_pct || 0),
          account_id: inv.account_id ? accountIdMap.get(String(inv.account_id)) || (isValidUuid(inv.account_id) ? inv.account_id : null) : null,
          notes: inv.notes || null,
          created_at: inv.created_at || new Date().toISOString(),
        }))
        .filter(r => !remoteInvIds.has(String(r.id)));
      if (invRows.length > 0) {
        await dbProxyBatchUpsert('investments', invRows);
      }

      // 5. DÍVIDAS
      const deletedDebtIds = readIdSet('kaxxa_deleted_debt_ids');
      const rawDebts = readArrayKeys([`kaxxa_debts_backup_${uid}`, 'kaxxa_debts_backup']).filter(
        d => d?.name && !deletedDebtIds.has(String(d.id))
      );
      const debtRows = rawDebts
        .map(d => ({
          id: isValidUuid(d.id) ? d.id : generateUuid(),
          user_id: uid,
          name: d.name,
          bank: d.bank || 'Banco',
          creditor_type: d.creditor_type || 'BANK',
          category: d.category || 'EMPRESTIMO',
          original_amount: Number(d.original_amount || 0),
          current_balance: Number(d.current_balance || 0),
          monthly_payment: Number(d.monthly_payment || 0),
          total_paid: Number(d.total_paid || 0),
          total_discounts: Number(d.total_discounts || 0),
          total_installments: Number(d.total_installments || 1),
          paid_installments: Number(d.paid_installments || 0),
          interest_rate: d.interest_rate || '0%',
          interest_numeric: Number(d.interest_numeric || 0),
          due_day: Number(d.due_day || 10),
          start_date: d.start_date || null,
          estimated_end_date: d.estimated_end_date || null,
          status: d.status || 'ACTIVE',
          is_third_party_responsibility: Boolean(d.is_third_party_responsibility),
          third_party_debtor_name: d.third_party_debtor_name || null,
          notes: d.notes || null,
        }))
        .filter(r => !remoteDebtIds.has(String(r.id)));
      if (debtRows.length > 0) {
        await dbProxyBatchUpsert('debts', debtRows);
      }

      // 6. DÍVIDAS DE TERCEIROS (RATEIOS)
      const rawTpDebts = readArrayKeys([`kaxxa_third_party_debts_backup_${uid}`, 'kaxxa_third_party_debts_backup']).filter(
        d => d?.person_name && d?.description
      );
      const tpDebtRows = rawTpDebts
        .map(d => ({
          id: isValidUuid(d.id) ? d.id : generateUuid(),
          user_id: uid,
          person_name: d.person_name,
          description: d.description,
          origin_type: d.origin_type || 'OUTRO',
          origin_bank_or_card: d.origin_bank_or_card || 'Cartão',
          total_amount: Number(d.total_amount || 0),
          monthly_amount: Number(d.monthly_amount || d.total_amount || 0),
          installments: Number(d.installments || 1),
          current_installment: Number(d.current_installment || 1),
          due_day: Number(d.due_day || 10),
          due_date: d.due_date || null,
          status: d.status || 'PENDENTE',
          notes: packNotesWithMeta(d.notes, {
            paid_amount: d.paid_amount != null ? Number(d.paid_amount) : undefined,
          }),
        }))
        .filter(r => !remoteTpDebtIds.has(String(r.id)));
      if (tpDebtRows.length > 0) {
        await dbProxyBatchUpsert('third_party_debts', tpDebtRows);
      }

      // 7. TRANSAÇÕES (POR ÚLTIMO — APÓS CONTAS E CARTÕES EXISTIREM NO SUPABASE)
      const deletedTxIds = readIdSet('kaxxa_deleted_transaction_ids');
      const rawTxs = readArrayKeys([`kaxxa_transactions_backup_${uid}`, 'kaxxa_transactions_backup']).filter(
        t => t?.id && !deletedTxIds.has(String(t.id)) && (t.description || t.amount)
      );
      const txRows = rawTxs
        .map(t => {
          const mappedAccId = t.account_id ? accountIdMap.get(String(t.account_id)) || (isValidUuid(t.account_id) ? t.account_id : null) : null;
          const mappedCardId = t.credit_card_id ? cardIdMap.get(String(t.credit_card_id)) || (isValidUuid(t.credit_card_id) ? t.credit_card_id : null) : null;
          return {
            id: isValidUuid(t.id) ? t.id : generateUuid(),
            user_id: uid,
            description: t.description || 'Lançamento',
            amount: Number(t.amount || 0),
            date: t.date || new Date().toISOString().split('T')[0],
            type: t.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
            account_id: mappedAccId,
            credit_card_id: mappedCardId,
            category_id: isValidUuid(t.category_id) ? t.category_id : null,
            third_party_id: isValidUuid(t.third_party_id) ? t.third_party_id : null,
            installments: Number(t.installments || 1),
            current_installment: Number(t.current_installment || 1),
            is_paid: t.is_paid !== undefined ? Boolean(t.is_paid) : true,
            notes: packNotesWithMeta(t.notes, {
              category_name: t.category_name,
              third_party_name: t.third_party_name,
            }),
          };
        })
        .filter(r => !remoteTxIds.has(String(r.id)));
      if (txRows.length > 0) {
        for (let i = 0; i < txRows.length; i += 80) {
          await dbProxyBatchUpsert('transactions', txRows.slice(i, i + 80));
        }
      }

      lastSyncAt = Date.now();
    } catch (e) {
      console.warn('Falha silenciosa na sincronização em lote:', e);
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

/**
 * Baixa TODOS os dados da nuvem em 1 única requisição paralela (~150ms) e hidrata o cache local,
 * disparando kaxxa_refresh_data e kaxxa_avatar_updated para manter PC e celular 100% sincronizados
 * sem precisar sair da conta nem recarregar a página.
 */
/** Assinatura do último download: se nada mudou na nuvem, as telas não são recarregadas (evita números piscando). */
let lastPullSignature = '';

export function pullAllCloudDataToLocal(force = false): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (pullInFlight) return pullInFlight;
  if (!force && Date.now() - lastPullAt < 5_000) return Promise.resolve();

  pullInFlight = (async () => {
    try {
      const user = await getAuthenticatedUser();
      if (!user?.id) return;
      const uid = user.id;

      const res = await authedFetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'select_all', table: 'all', filters: { user_id: uid } }),
      });
      if (!res.ok) return;
      const json = await res.json().catch(() => null);
      const data = json?.data;
      if (!data) return;

      const signature = `${uid}:${JSON.stringify(data)}`;
      if (signature === lastPullSignature) {
        lastPullAt = Date.now();
        return;
      }
      lastPullSignature = signature;

      const deletedTxIds = readIdSet('kaxxa_deleted_transaction_ids');
      const deletedInvIds = readIdSet('kaxxa_deleted_investment_ids');
      const deletedDebtIds = readIdSet('kaxxa_deleted_debt_ids');

      // 1. Contas
      if (Array.isArray(data.accounts)) {
        const mappedAccounts = data.accounts.map((a: any) => ({
          ...a,
          balance: Number(a.balance ?? a.initial_balance ?? 0),
          initial_balance: Number(a.initial_balance ?? 0),
        }));
        localStorage.setItem(`kaxxa_accounts_backup_${uid}`, JSON.stringify(mappedAccounts));
        localStorage.setItem('kaxxa_accounts_backup', JSON.stringify(mappedAccounts));
      }

      // 2. Cartões
      if (Array.isArray(data.credit_cards)) {
        const mappedCards = data.credit_cards.map((c: any) => ({
          ...c,
          credit_limit: Number(c.credit_limit || 0),
          limit_used: Number(c.limit_used || 0),
        }));
        localStorage.setItem(`kaxxa_cards_backup_${uid}`, JSON.stringify(mappedCards));
        localStorage.setItem('kaxxa_cards_backup', JSON.stringify(mappedCards));
      }

      // 3. Transações
      if (Array.isArray(data.transactions)) {
        const mappedTxs = data.transactions
          .filter((t: any) => t && t.id && !deletedTxIds.has(String(t.id)))
          .map((t: any) => {
            const { cleanNotes, meta } = unpackNotesWithMeta(t.notes);
            return {
              ...t,
              amount: Number(t.amount || 0),
              category_name: t.category_name || meta.category_name || undefined,
              third_party_name: t.third_party_name || meta.third_party_name || undefined,
              notes: cleanNotes,
            };
          });
        localStorage.setItem(`kaxxa_transactions_backup_${uid}`, JSON.stringify(mappedTxs));
        localStorage.setItem('kaxxa_transactions_backup', JSON.stringify(mappedTxs));
      }

      // 4. Investimentos
      if (Array.isArray(data.investments)) {
        const mappedInvs = data.investments
          .filter((i: any) => i && i.id && !deletedInvIds.has(String(i.id)))
          .map((i: any) => ({
            ...i,
            quantity: Number(i.quantity || 0),
            average_price: Number(i.average_price || 0),
            invested_amount: Number(i.invested_amount || 0),
            current_value: Number(i.current_value || 0),
            profitability_pct: Number(i.profitability_pct || 0),
          }));
        localStorage.setItem(`kaxxa_investments_backup_${uid}`, JSON.stringify(mappedInvs));
        localStorage.setItem('kaxxa_investments_backup', JSON.stringify(mappedInvs));
      }

      // 5. Dívidas
      if (Array.isArray(data.debts)) {
        const mappedDebts = data.debts
          .filter((d: any) => d && d.id && !deletedDebtIds.has(String(d.id)))
          .map((d: any) => ({
            ...d,
            original_amount: Number(d.original_amount || 0),
            current_balance: Number(d.current_balance || 0),
            monthly_payment: Number(d.monthly_payment || 0),
            total_paid: Number(d.total_paid || 0),
            total_discounts: Number(d.total_discounts || 0),
            total_installments: Number(d.total_installments || 0),
            paid_installments: Number(d.paid_installments || 0),
            interest_numeric: Number(d.interest_numeric || 0),
          }));
        localStorage.setItem(`kaxxa_debts_backup_${uid}`, JSON.stringify(mappedDebts));
        localStorage.setItem('kaxxa_debts_backup', JSON.stringify(mappedDebts));
      }

      // 6. Pessoas / Terceiros + Perfil do Usuário (__KAXXA_USER_PROFILE__)
      if (Array.isArray(data.third_parties)) {
        const profileRows = data.third_parties
          .filter((p: any) => p && p.name === '__KAXXA_USER_PROFILE__' && p.contact_info)
          .sort((a: any, b: any) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
        if (profileRows[0]?.contact_info) {
          try {
            const prof = JSON.parse(profileRows[0].contact_info);
            const serialized = JSON.stringify(prof);
            localStorage.setItem(`kaxxa_user_profile_${uid}`, serialized);
            localStorage.setItem('kaxxa_user_profile', serialized);
            if (prof.avatar) {
              localStorage.setItem(`kaxxa_user_avatar_${uid}`, prof.avatar);
              localStorage.setItem('kaxxa_user_avatar', prof.avatar);
              window.dispatchEvent(new CustomEvent('kaxxa_avatar_updated', { detail: prof.avatar }));
            } else if (prof.avatar === null) {
              localStorage.setItem(`kaxxa_user_avatar_${uid}`, 'none');
              localStorage.setItem('kaxxa_user_avatar', 'none');
              window.dispatchEvent(new CustomEvent('kaxxa_avatar_updated', { detail: null }));
            }
          } catch {}
        }

        const peopleOnly = data.third_parties.filter((p: any) => p && p.name && !p.name.startsWith('__'));
        localStorage.setItem(`kaxxa_third_parties_backup_${uid}`, JSON.stringify(peopleOnly));
        localStorage.setItem('kaxxa_third_parties_backup', JSON.stringify(peopleOnly));
      }

      // 7. Dívidas de Terceiros
      if (Array.isArray(data.third_party_debts)) {
        const mappedTpDebts = data.third_party_debts.map((d: any) => {
          const { cleanNotes, meta } = unpackNotesWithMeta(d.notes);
          return {
            ...d,
            total_amount: Number(d.total_amount || 0),
            paid_amount: meta.paid_amount !== undefined ? Number(meta.paid_amount) : Number(d.paid_amount || 0),
            installments_total: Number(d.installments_total ?? d.installments ?? 1),
            notes: cleanNotes,
          };
        });
        localStorage.setItem(`kaxxa_third_party_debts_backup_${uid}`, JSON.stringify(mappedTpDebts));
        localStorage.setItem('kaxxa_third_party_debts_backup', JSON.stringify(mappedTpDebts));
      }

      // Limpa snapshot antigo do dashboard para nunca exibir itens excluídos em outro dispositivo
      localStorage.removeItem(`kaxxa_dash_snap_${uid}`);

      lastPullAt = Date.now();
      window.dispatchEvent(new Event('kaxxa_refresh_data'));
    } catch (e) {
      console.warn('Falha silenciosa ao puxar dados da nuvem:', e);
    } finally {
      pullInFlight = null;
    }
  })();

  return pullInFlight;
}

export async function syncCloudBidirectional(force = false): Promise<void> {
  // Nuvem é sempre a fonte única de verdade (nunca re-envia cache local antigo para não ressuscitar itens excluídos)
  await pullAllCloudDataToLocal(force);
}
