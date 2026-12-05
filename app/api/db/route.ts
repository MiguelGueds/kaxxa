import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const TABLE_COLUMNS: Record<string, Set<string>> = {
  accounts: new Set(['id', 'user_id', 'name', 'type', 'initial_balance', 'created_at', 'updated_at']),
  credit_cards: new Set(['id', 'user_id', 'name', 'credit_limit', 'closing_day', 'due_day', 'account_id', 'created_at', 'updated_at']),
  transactions: new Set([
    'id', 'user_id', 'description', 'amount', 'date', 'type',
    'account_id', 'credit_card_id', 'category_id', 'third_party_id',
    'installments', 'current_installment', 'is_paid', 'notes',
    'created_at', 'updated_at',
  ]),
  investments: new Set([
    'id', 'user_id', 'macro_type', 'category', 'name', 'ticker', 'institution',
    'rate_or_yield', 'liquidity', 'due_date', 'quantity', 'average_price',
    'invested_amount', 'current_value', 'profitability_pct', 'account_id',
    'notes', 'created_at', 'updated_at',
  ]),
  shopping_lists: new Set([
    'id', 'user_id', 'name', 'kind', 'store', 'budget', 'status', 'items',
    'purchased_at', 'transaction_id', 'created_at', 'updated_at',
  ]),
  debts: new Set([
    'id', 'user_id', 'name', 'bank', 'creditor_type', 'category',
    'original_amount', 'current_balance', 'monthly_payment', 'total_paid',
    'total_discounts', 'total_installments', 'paid_installments',
    'interest_rate', 'interest_numeric', 'due_day', 'start_date',
    'estimated_end_date', 'status', 'is_third_party_responsibility',
    'third_party_debtor_name', 'notes', 'created_at', 'updated_at',
  ]),
  amortizations: new Set(['id', 'debt_id', 'user_id', 'date', 'amount_paid', 'discount_or_saved_interest', 'type', 'notes', 'created_at']),
  third_parties: new Set(['id', 'user_id', 'name', 'contact_info', 'created_at', 'updated_at']),
  third_party_debts: new Set([
    'id', 'user_id', 'person_name', 'description', 'origin_type',
    'origin_bank_or_card', 'total_amount', 'monthly_amount', 'installments',
    'current_installment', 'due_day', 'due_date', 'status', 'notes',
    'created_at', 'updated_at',
  ]),
  categories: new Set(['id', 'user_id', 'name', 'type', 'parent_id', 'color', 'created_at', 'updated_at']),
  subscriptions: new Set(['id', 'user_id', 'status', 'plan_type', 'payment_method', 'payment_id', 'amount', 'current_period_end', 'created_at', 'updated_at']),
};

const ALLOWED_TABLES = new Set(Object.keys(TABLE_COLUMNS));
const UNIFIED_USER_IDS = ['b0a91108-2b2f-4e43-86a8-260969705b7f', 'b141c1ba-97c9-4b20-a662-aedeb4b38acd'];
const CANONICAL_UNIFIED_ID = 'b0a91108-2b2f-4e43-86a8-260969705b7f';
const UNIFIED_EMAIL = 'miguelguedes110@gmail.com';

// Tabelas que o cliente só pode LER por aqui (assinatura é gravada apenas por rotas de pagamento/admin).
const READ_ONLY_TABLES = new Set(['subscriptions']);

type Requester = { canonicalId: string; ids: string[]; client: any };

/**
 * Identifica quem está chamando a partir do token da sessão (Authorization: Bearer).
 * Toda leitura/escrita fica restrita aos dados desse usuário — o user_id enviado pelo
 * navegador nunca é confiado.
 */
async function resolveRequester(req: Request): Promise<Requester | null> {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await userClient.auth.getUser(token);
  const user = data?.user;
  if (error || !user) return null;

  const isUnified = user.email?.toLowerCase().trim() === UNIFIED_EMAIL || UNIFIED_USER_IDS.includes(user.id);
  return {
    canonicalId: isUnified ? CANONICAL_UNIFIED_ID : user.id,
    ids: isUnified ? Array.from(new Set([user.id, ...UNIFIED_USER_IDS])) : [user.id],
    // Sem Service Role, usa o cliente do próprio usuário (RLS do Supabase continua valendo).
    client: supabaseAdmin || userClient,
  };
}

/** Garante que nenhum dos ids informados pertence a outro usuário (evita sequestro via upsert). */
async function assertOwnership(client: any, table: string, ids: string[], owner: Requester): Promise<boolean> {
  const clean = ids.filter(Boolean);
  if (clean.length === 0) return true;
  const { data, error } = await client.from(table).select('id, user_id').in('id', clean);
  if (error) return false;
  return (data || []).every((row: any) => owner.ids.includes(String(row.user_id)));
}

function sanitizePayload(table: string, payload: any, ownerId: string): Record<string, any> {
  if (!payload || typeof payload !== 'object') return payload;
  const allowed = TABLE_COLUMNS[table];
  const out: Record<string, any> = {};

  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) continue;
    if (allowed && !allowed.has(key)) continue;
    out[key] = value;
  }

  // O dono do registro é sempre o usuário autenticado, nunca o valor enviado pelo navegador.
  if (allowed?.has('user_id')) out.user_id = ownerId;

  return out;
}

// Nunca anula credit_card_id nem account_id (evita compra de cartão virar lançamento órfão sem fatura)
const FK_COLUMNS = ['category_id', 'third_party_id', 'parent_id'];

function stripViolatedFk(row: Record<string, any>, error: any): Record<string, any> | null {
  if (!error || error.code !== '23503') return null;
  const msg = `${error.message || ''} ${error.details || ''}`.toLowerCase();
  const next = { ...row };
  let changed = false;
  for (const col of FK_COLUMNS) {
    if (next[col] != null && msg.includes(col)) {
      next[col] = null;
      changed = true;
    }
  }
  return changed ? next : null;
}

async function safeUpsertOne(client: any, table: string, row: Record<string, any>) {
  let current = { ...row };
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, error } = await client.from(table).upsert(current, { onConflict: 'id' }).select().single();
    if (!error) return { data, error: null };
    const cleaned = stripViolatedFk(current, error);
    if (!cleaned) return { data: null, error };
    current = cleaned;
  }
  return { data: null, error: { message: 'FK retry limit exceeded' } };
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action, table, payload, rows, id } = body;

    const owner = await resolveRequester(req);
    if (!owner) {
      return NextResponse.json({ error: 'Sessão inválida ou expirada. Entre novamente.' }, { status: 401 });
    }
    const client = owner.client;

    // Leitura consolidada de todas as tabelas em 1 única requisição paralela (~150ms)
    if (action === 'select_all') {
      const targetId = owner.canonicalId;

      const [accounts, credit_cards, transactions, investments, debts, third_parties, third_party_debts, categories] =
        await Promise.all([
          client.from('accounts').select('*').eq('user_id', targetId).order('name', { ascending: true }),
          client.from('credit_cards').select('*').eq('user_id', targetId).order('name', { ascending: true }),
          client.from('transactions').select('*').eq('user_id', targetId).order('date', { ascending: false }).limit(500),
          client.from('investments').select('*').eq('user_id', targetId).order('created_at', { ascending: false }),
          client.from('debts').select('*, amortizations(*)').eq('user_id', targetId).order('created_at', { ascending: false }),
          client.from('third_parties').select('*').eq('user_id', targetId).order('name', { ascending: true }),
          client.from('third_party_debts').select('*').eq('user_id', targetId).order('created_at', { ascending: false }),
          client.from('categories').select('*').eq('user_id', targetId).order('name', { ascending: true }),
        ]);

      return NextResponse.json({
        success: true,
        data: {
          accounts: accounts.data || [],
          credit_cards: credit_cards.data || [],
          transactions: transactions.data || [],
          investments: investments.data || [],
          debts: debts.data || [],
          third_parties: third_parties.data || [],
          third_party_debts: third_party_debts.data || [],
          categories: categories.data || [],
        },
      });
    }

    if (!table || !ALLOWED_TABLES.has(table)) {
      return NextResponse.json({ error: 'Tabela inválida ou não permitida.' }, { status: 400 });
    }

    const isWrite = action !== 'select';
    if (isWrite && READ_ONLY_TABLES.has(table)) {
      return NextResponse.json({ error: 'Operação não permitida.' }, { status: 403 });
    }

    const safePayload = sanitizePayload(table, payload, owner.canonicalId);

    if ((action === 'insert' || action === 'upsert') && safePayload?.id) {
      if (!(await assertOwnership(client, table, [String(safePayload.id)], owner))) {
        return NextResponse.json({ error: 'Registro pertence a outro usuário.' }, { status: 403 });
      }
    }

    if (action === 'insert') {
      const { data, error } = await safeUpsertOne(client, table, safePayload);
      if (error) {
        return NextResponse.json({ error: error.message, details: error }, { status: 400 });
      }
      return NextResponse.json({ success: true, data });
    }

    if (action === 'upsert') {
      const { data, error } = await safeUpsertOne(client, table, safePayload);
      if (error) {
        return NextResponse.json({ error: error.message, details: error }, { status: 400 });
      }
      return NextResponse.json({ success: true, data });
    }

    if (action === 'batch_upsert') {
      const list = Array.isArray(rows) ? rows.map(r => sanitizePayload(table, r, owner.canonicalId)).filter(Boolean) : [];
      if (list.length === 0) {
        return NextResponse.json({ success: true, data: [] });
      }
      if (!(await assertOwnership(client, table, list.map(r => String(r.id || '')), owner))) {
        return NextResponse.json({ error: 'Um ou mais registros pertencem a outro usuário.' }, { status: 403 });
      }
      const { data, error } = await client.from(table).upsert(list, { onConflict: 'id' }).select();
      if (!error) {
        return NextResponse.json({ success: true, data: data || [] });
      }
      // Se o lote falhou por FK em algum item específico (ex.: cartão/conta removida), grava item a item com limpeza de FK órfã
      const savedRows: any[] = [];
      for (const item of list) {
        const res = await safeUpsertOne(client, table, item);
        if (res.data) savedRows.push(res.data);
      }
      return NextResponse.json({ success: true, data: savedRows, partial: savedRows.length < list.length });
    }

    if (action === 'update') {
      if (!id) {
        return NextResponse.json({ error: 'ID é obrigatório para atualização.' }, { status: 400 });
      }
      const { data, error } = await client.from(table).update(safePayload).eq('id', id).in('user_id', owner.ids).select();
      if (error) {
        return NextResponse.json({ error: error.message, details: error }, { status: 400 });
      }
      return NextResponse.json({ success: true, data });
    }

    if (action === 'delete') {
      if (!id) {
        return NextResponse.json({ error: 'ID é obrigatório para exclusão.' }, { status: 400 });
      }
      const { error } = await client.from(table).delete().eq('id', id).in('user_id', owner.ids);
      if (error) {
        return NextResponse.json({ error: error.message, details: error }, { status: 400 });
      }
      return NextResponse.json({ success: true });
    }

    if (action === 'select') {
      const selectCols = table === 'debts' ? '*, amortizations(*)' : '*';
      let query = client.from(table).select(selectCols);
      query = query.eq('user_id', owner.canonicalId);
      const { data, error } = await query;
      if (error) {
        return NextResponse.json({ error: error.message, details: error }, { status: 400 });
      }
      return NextResponse.json({ success: true, data });
    }

    return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 });
  } catch (err: any) {
    console.error('Erro na rota /api/db:', err);
    return NextResponse.json({ error: err.message || 'Erro interno do servidor.' }, { status: 500 });
  }
}
