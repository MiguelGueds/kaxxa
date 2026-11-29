import { NextResponse } from 'next/server';
import { supabase, supabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const UNIFIED_USER_IDS = [
  'b0a91108-2b2f-4e43-86a8-260969705b7f',
  'b141c1ba-97c9-4b20-a662-aedeb4b38acd',
];

// Ordem estrita filho -> pai para respeitar chaves estrangeiras (FKs) no PostgreSQL
const FINANCIAL_TABLES_IN_ORDER = [
  'transactions',
  'card_expenses',
  'amortizations',
  'third_party_debts',
  'investments',
  'debts',
  'third_parties',
  'credit_cards',
  'accounts',
  'categories',
] as const;

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();

    if (!token) {
      return NextResponse.json({ error: 'Sessão inválida. Faça login novamente.' }, { status: 401 });
    }

    const client = supabaseAdmin || supabase;
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json({ error: 'Não foi possível autenticar sua sessão.' }, { status: 401 });
    }

    const targetIds = UNIFIED_USER_IDS.includes(user.id)
      ? Array.from(new Set([user.id, ...UNIFIED_USER_IDS]))
      : [user.id];

    const deletedTables: string[] = [];
    const warnings: string[] = [];

    for (const table of FINANCIAL_TABLES_IN_ORDER) {
      const { error } = await client.from(table).delete().in('user_id', targetIds);
      if (error) {
        // Ignora apenas tabela opcional inexistente no schema (ex: card_expenses se consolidado em transactions)
        const msg = String(error.message || '');
        if (msg.includes('does not exist') || msg.includes('Could not find the table')) {
          continue;
        }
        warnings.push(`${table}: ${msg}`);
      } else {
        deletedTables.push(table);
      }
    }

    if (warnings.length > 0 && deletedTables.length === 0) {
      return NextResponse.json(
        { error: `Não foi possível excluir os dados: ${warnings.join('; ')}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      deletedTables,
      warnings,
    });
  } catch (err: any) {
    console.error('Erro em /api/user/reset-data:', err);
    return NextResponse.json(
      { error: err?.message || 'Erro interno ao excluir seus dados.' },
      { status: 500 }
    );
  }
}
