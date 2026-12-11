import { NextResponse } from 'next/server';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const UNIFIED_USER_IDS = ['b0a91108-2b2f-4e43-86a8-260969705b7f', 'b141c1ba-97c9-4b20-a662-aedeb4b38acd'];
const UNIFIED_EMAIL = 'miguelguedes110@gmail.com';

/**
 * GET /api/subscription/status
 * Fonte única do status da assinatura: valida o token da sessão e lê, no servidor,
 * a linha com o maior prazo entre todos os ids do usuário (sem depender de RLS no navegador).
 */
export async function GET(req: Request) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return NextResponse.json({ error: 'no_session' }, { status: 401 });

  const userClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '', {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await userClient.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: 'invalid_session' }, { status: 401 });

  const isUnified = user.email?.toLowerCase().trim() === UNIFIED_EMAIL || UNIFIED_USER_IDS.includes(user.id);
  const ids = isUnified ? Array.from(new Set([user.id, ...UNIFIED_USER_IDS])) : [user.id];
  const db = (supabaseAdmin as SupabaseClient | null) || userClient;

  const { data, error } = await db
    .from('subscriptions')
    .select('*')
    .in('user_id', ids)
    .order('current_period_end', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ subscription: data || null, serverTime: Date.now() });
}
