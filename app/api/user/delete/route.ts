import { NextResponse } from 'next/server';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/**
 * POST /api/user/delete
 *
 * Única porta de exclusão de dados do usuário.
 * - Valida o JWT da sessão (Authorization: Bearer <token>).
 * - Usa a Service Role quando disponível (ignora RLS); senão usa o cliente autenticado do próprio usuário.
 * - Sempre restringe a exclusão aos IDs do usuário logado.
 * - Remove/desvincula registros filhos antes do pai, para não esbarrar em chaves estrangeiras.
 * - Retorna quantos registros foram realmente apagados (delete "silencioso" de 0 linhas vira aviso).
 *
 * Body:
 *   { table: string, id: string }   → exclui um item
 *   { scope: DataCleanupScope }     → limpeza seletiva de um grupo
 */

const UNIFIED_USER_IDS = [
  'b0a91108-2b2f-4e43-86a8-260969705b7f',
  'b141c1ba-97c9-4b20-a662-aedeb4b38acd',
];
const UNIFIED_EMAIL = 'miguelguedes110@gmail.com';

const SINGLE_DELETE_TABLES = new Set([
  'transactions',
  'accounts',
  'credit_cards',
  'categories',
  'investments',
  'debts',
  'third_parties',
  'third_party_debts',
  'shopping_lists',
]);

const SCOPES = new Set([
  'ACCOUNT_DATA',
  'CARD_DATA',
  'TRANSACTIONS',
  'INVESTMENTS',
  'CATEGORIES',
  'PEOPLE',
  'SHOPPING_LISTS',
  'HABITS',
  'DEBTS',
]);

type Ctx = { db: SupabaseClient; ids: string[] };

function isMissingTable(msg: string) {
  return msg.includes('does not exist') || msg.includes('Could not find the table') || msg.includes('schema cache');
}

function isMissingColumn(msg: string) {
  return msg.includes('column') && (msg.includes('does not exist') || msg.includes('Could not find'));
}

/** Apaga linhas do usuário com filtros extras; retorna quantas saíram. Ignora tabelas inexistentes. */
async function del(
  ctx: Ctx,
  table: string,
  apply?: (q: any) => any
): Promise<number> {
  let q: any = ctx.db.from(table).delete().in('user_id', ctx.ids);
  if (apply) q = apply(q);
  const { data, error } = await q.select('id');
  if (error) {
    const msg = String(error.message || '');
    if (isMissingTable(msg)) return 0;
    throw new Error(`${table}: ${msg}`);
  }
  return Array.isArray(data) ? data.length : 0;
}

/** Zera uma coluna de vínculo (ex.: third_party_id) nas linhas do usuário. */
async function unlink(ctx: Ctx, table: string, column: string, apply?: (q: any) => any) {
  let q: any = ctx.db.from(table).update({ [column]: null }).in('user_id', ctx.ids);
  if (apply) q = apply(q);
  const { error } = await q;
  if (error) {
    const msg = String(error.message || '');
    if (isMissingTable(msg) || isMissingColumn(msg)) return;
    throw new Error(`${table}: ${msg}`);
  }
}

async function deleteSingle(ctx: Ctx, table: string, id: string): Promise<number> {
  switch (table) {
    case 'accounts':
      // Lançamentos da conta saem junto (mesma regra da limpeza seletiva); cartões apenas desvinculam.
      await del(ctx, 'transactions', q => q.eq('account_id', id));
      await unlink(ctx, 'credit_cards', 'account_id', q => q.eq('account_id', id));
      await unlink(ctx, 'investments', 'account_id', q => q.eq('account_id', id));
      break;
    case 'credit_cards':
      await del(ctx, 'transactions', q => q.eq('credit_card_id', id));
      await del(ctx, 'card_expenses', q => q.eq('card_id', id)).catch(() => 0);
      break;
    case 'categories': {
      // Subcategorias e vínculos nos lançamentos
      const { data: children } = await ctx.db
        .from('categories')
        .select('id')
        .in('user_id', ctx.ids)
        .eq('parent_id', id);
      const allIds = [id, ...((children || []) as { id: string }[]).map(c => c.id)];
      await unlink(ctx, 'transactions', 'category_id', q => q.in('category_id', allIds));
      await del(ctx, 'categories', q => q.eq('parent_id', id));
      break;
    }
    case 'third_parties':
      await unlink(ctx, 'transactions', 'third_party_id', q => q.eq('third_party_id', id));
      break;
    case 'debts':
      await del(ctx, 'amortizations', q => q.eq('debt_id', id));
      break;
    case 'transactions':
      await unlink(ctx, 'shopping_lists', 'transaction_id', q => q.eq('transaction_id', id));
      break;
  }
  return del(ctx, table, q => q.eq('id', id));
}

async function deleteScope(ctx: Ctx, scope: string): Promise<number> {
  let total = 0;
  switch (scope) {
    case 'ACCOUNT_DATA':
      await unlink(ctx, 'shopping_lists', 'transaction_id');
      total += await del(ctx, 'transactions', q => q.not('account_id', 'is', null));
      await unlink(ctx, 'credit_cards', 'account_id');
      await unlink(ctx, 'investments', 'account_id');
      total += await del(ctx, 'accounts');
      break;
    case 'CARD_DATA':
      await unlink(ctx, 'shopping_lists', 'transaction_id');
      total += await del(ctx, 'transactions', q => q.not('credit_card_id', 'is', null));
      total += await del(ctx, 'card_expenses').catch(() => 0);
      total += await del(ctx, 'credit_cards');
      break;
    case 'TRANSACTIONS':
      await unlink(ctx, 'shopping_lists', 'transaction_id');
      total += await del(ctx, 'transactions');
      break;
    case 'INVESTMENTS':
      total += await del(ctx, 'investments');
      break;
    case 'CATEGORIES':
      await unlink(ctx, 'transactions', 'category_id');
      // Filhas antes das mães
      total += await del(ctx, 'categories', q => q.not('parent_id', 'is', null));
      total += await del(ctx, 'categories');
      break;
    case 'PEOPLE':
      await unlink(ctx, 'transactions', 'third_party_id');
      total += await del(ctx, 'third_party_debts');
      // Linhas internas (__KAXXA_HABITS__, __KAXXA_FIXED_COSTS__, __KAXXA_CALENDAR__, perfil…) não são pessoas.
      total += await del(ctx, 'third_parties', q => q.not('name', 'like', '__KAXXA%'));
      break;
    case 'DEBTS':
      total += await del(ctx, 'amortizations');
      total += await del(ctx, 'debts');
      break;
    case 'SHOPPING_LISTS':
      total += await del(ctx, 'shopping_lists');
      break;
    case 'HABITS':
      total += await del(ctx, 'third_parties', q => q.eq('name', '__KAXXA_HABITS__'));
      break;
  }
  return total;
}

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();

    if (!token) {
      return NextResponse.json({ error: 'Sessão expirada. Entre novamente para excluir.' }, { status: 401 });
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: { user }, error: authError } = await userClient.auth.getUser(token);
    if (authError || !user) {
      return NextResponse.json({ error: 'Não foi possível validar sua sessão. Entre novamente.' }, { status: 401 });
    }

    const isUnified =
      user.email?.toLowerCase().trim() === UNIFIED_EMAIL || UNIFIED_USER_IDS.includes(user.id);
    const ids = isUnified ? Array.from(new Set([user.id, ...UNIFIED_USER_IDS])) : [user.id];

    // Sem Service Role, a exclusão depende das políticas RLS do Supabase (user_id = auth.uid()).
    const ctx: Ctx = { db: (supabaseAdmin as SupabaseClient | null) || userClient, ids };

    const body = await req.json().catch(() => ({}));
    const table = typeof body.table === 'string' ? body.table : '';
    const id = typeof body.id === 'string' ? body.id : '';
    const scope = typeof body.scope === 'string' ? body.scope : '';

    let deleted = 0;
    if (scope) {
      if (!SCOPES.has(scope)) {
        return NextResponse.json({ error: 'Grupo de limpeza inválido.' }, { status: 400 });
      }
      deleted = await deleteScope(ctx, scope);
    } else {
      if (!SINGLE_DELETE_TABLES.has(table) || !id) {
        return NextResponse.json({ error: 'Item inválido para exclusão.' }, { status: 400 });
      }
      deleted = await deleteSingle(ctx, table, id);
    }

    return NextResponse.json({
      success: true,
      deleted,
      usingServiceRole: Boolean(supabaseAdmin),
    });
  } catch (err: any) {
    console.error('Erro em /api/user/delete:', err);
    return NextResponse.json(
      { error: err?.message || 'Erro interno ao excluir.' },
      { status: 500 }
    );
  }
}
