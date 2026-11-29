import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const UNIFIED_USER_IDS = [
  'b0a91108-2b2f-4e43-86a8-260969705b7f',
  'b141c1ba-97c9-4b20-a662-aedeb4b38acd',
];

// Ordem estrita filho -> pai para respeitar FKs no PostgreSQL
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
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();

    if (!token) {
      return NextResponse.json({ error: 'Sessão inválida. Faça login novamente.' }, { status: 401 });
    }

    // Cliente autenticado com o JWT do próprio usuário (funciona com RLS mesmo sem SERVICE_ROLE_KEY)
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json(
        { error: authError?.message || 'Não foi possível validar sua sessão.' },
        { status: 401 }
      );
    }

    const isMiguel =
      user.email?.toLowerCase().trim() === 'miguelguedes110@gmail.com' ||
      UNIFIED_USER_IDS.includes(user.id);

    const targetIds = isMiguel
      ? Array.from(new Set([user.id, ...UNIFIED_USER_IDS]))
      : [user.id];

    const primaryClient = supabaseAdmin || userClient;
    const deletedTables: string[] = [];
    const errors: string[] = [];

    for (const table of FINANCIAL_TABLES_IN_ORDER) {
      // Tenta primeiro com primaryClient (Service Role se disponível)
      let { error } = await primaryClient.from(table).delete().in('user_id', targetIds);

      // Se deu erro e estávamos usando supabaseAdmin, tenta com userClient autenticado (ou vice-versa)
      if (error && primaryClient !== userClient) {
        const retry = await userClient.from(table).delete().in('user_id', targetIds);
        error = retry.error;
      }

      if (error) {
        const msg = String(error.message || '');
        if (
          msg.includes('does not exist') ||
          msg.includes('Could not find the table') ||
          msg.includes('schema cache')
        ) {
          continue;
        }
        errors.push(`${table}: ${msg}`);
      } else {
        deletedTables.push(table);
      }
    }

    if (deletedTables.length === 0 && errors.length > 0) {
      return NextResponse.json(
        { error: `Erro ao excluir tabelas: ${errors.join(' | ')}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      deletedTables,
      warnings: errors,
    });
  } catch (err: any) {
    console.error('Erro em /api/user/reset-data:', err);
    return NextResponse.json(
      { error: err?.message || 'Erro interno ao excluir seus dados.' },
      { status: 500 }
    );
  }
}
