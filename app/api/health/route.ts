import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/** Diagnóstico simples: diz apenas se as variáveis existem no servidor (nunca os valores). */
export async function GET() {
  let serviceRoleWorks = false;
  if (supabaseAdmin) {
    const { error } = await supabaseAdmin.from('transactions').select('id', { head: true, count: 'exact' });
    serviceRoleWorks = !error;
  }
  return NextResponse.json({
    supabaseUrl: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    anonKey: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    serviceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    serviceRoleWorks,
    vercelEnv: process.env.VERCEL_ENV || 'local',
  });
}
