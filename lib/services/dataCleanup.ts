import { getAuthenticatedUser, supabase } from '@/lib/supabase';
import { toCanonicalHabitUserId } from '@/lib/services/habits';

export type DataCleanupScope =
  | 'ACCOUNT_DATA'
  | 'CARD_DATA'
  | 'TRANSACTIONS'
  | 'INVESTMENTS'
  | 'CATEGORIES'
  | 'PEOPLE'
  | 'SHOPPING_LISTS'
  | 'HABITS';

async function deleteOwnedRows(table: string, userId: string, column?: string) {
  let query = supabase.from(table).delete().eq('user_id', userId);
  if (column) query = query.not(column, 'is', null);
  const { error } = await query;
  if (error) throw new Error(error.message || `Não foi possível limpar ${table}.`);
}

function clearLocalGroup(userId: string, group: DataCleanupScope) {
  if (typeof window === 'undefined') return;

  const cachePrefixes: Record<DataCleanupScope, string[]> = {
    ACCOUNT_DATA: ['kaxxa_accounts_backup', 'kaxxa_accounts', 'kaxxa_transactions_backup', 'kaxxa_transactions', 'kaxxa_pending_account_sync'],
    CARD_DATA: ['kaxxa_cards_backup', 'kaxxa_cards', 'kaxxa_transactions_backup', 'kaxxa_transactions'],
    TRANSACTIONS: ['kaxxa_transactions_backup', 'kaxxa_transactions', 'kaxxa_pending_transaction_sync'],
    INVESTMENTS: ['kaxxa_investments_backup', 'kaxxa_investments', 'kaxxa_deleted_investment_ids'],
    CATEGORIES: ['kaxxa_categories_cache'],
    PEOPLE: ['kaxxa_third_parties_backup', 'kaxxa_third_party_debts_backup'],
    SHOPPING_LISTS: ['kaxxa_shopping_lists'],
    HABITS: ['kaxxa_habits_backup'],
  };

  const canonicalUserId = toCanonicalHabitUserId(userId);
  const userSuffixes = [userId, canonicalUserId, `usr_${userId}`, `usr_${canonicalUserId}`];
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key) continue;
    const matches = cachePrefixes[group].some(prefix =>
      key === prefix || userSuffixes.some(suffix => key === `${prefix}_${suffix}`)
    );
    if (matches) keys.push(key);
  }
  keys.forEach(key => localStorage.removeItem(key));
}

export async function clearFinancialData(scope: DataCleanupScope): Promise<void> {
  const user = await getAuthenticatedUser();
  if (!user?.id) throw new Error('Entre na sua conta novamente para apagar esses dados.');
  const userId = String(user.id);

  switch (scope) {
    case 'ACCOUNT_DATA':
      await deleteOwnedRows('transactions', userId, 'account_id');
      await deleteOwnedRows('accounts', userId);
      break;
    case 'CARD_DATA':
      await deleteOwnedRows('transactions', userId, 'credit_card_id');
      await deleteOwnedRows('credit_cards', userId);
      break;
    case 'TRANSACTIONS':
      await deleteOwnedRows('transactions', userId);
      break;
    case 'INVESTMENTS':
      await deleteOwnedRows('investments', userId);
      break;
    case 'CATEGORIES':
      await deleteOwnedRows('categories', userId);
      break;
    case 'PEOPLE': {
      const { error: unlinkError } = await supabase
        .from('transactions')
        .update({ third_party_id: null })
        .eq('user_id', userId)
        .not('third_party_id', 'is', null);
      if (unlinkError) throw new Error(unlinkError.message || 'Não foi possível desvincular as pessoas dos lançamentos.');
      await deleteOwnedRows('third_party_debts', userId);
      await deleteOwnedRows('third_parties', userId);
      break;
    }
    case 'SHOPPING_LISTS':
      await deleteOwnedRows('shopping_lists', userId);
      break;
    case 'HABITS': {
      const { error } = await supabase
        .from('third_parties')
        .delete()
        .eq('user_id', toCanonicalHabitUserId(userId))
        .eq('name', '__KAXXA_HABITS__');
      if (error) throw new Error(error.message || 'Não foi possível limpar os check-ins de hábitos.');
      break;
    }
  }

  clearLocalGroup(userId, scope);
  window.dispatchEvent(new Event('kaxxa_refresh_data'));
}
