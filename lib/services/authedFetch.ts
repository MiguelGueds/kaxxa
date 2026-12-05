import { supabase } from '@/lib/supabase';

/**
 * fetch() que anexa o token da sessão do Supabase (Authorization: Bearer).
 * Use em toda chamada às rotas internas que leem/gravam dados do usuário (ex.: /api/db):
 * o servidor identifica o dono dos dados pelo token, nunca pelo user_id enviado no corpo.
 */
export async function authedFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) headers.set('Authorization', `Bearer ${session.access_token}`);
  } catch {
    // Sem sessão: o servidor responde 401 e os serviços seguem com o cache local.
  }
  return fetch(input, { ...init, headers });
}
