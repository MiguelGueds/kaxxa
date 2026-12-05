import { getAccessToken } from '@/lib/supabase';

/**
 * fetch() que anexa o token da sessão do Supabase (Authorization: Bearer).
 * Use em toda chamada às rotas internas que leem/gravam dados do usuário (ex.: /api/db):
 * o servidor identifica o dono dos dados pelo token, nunca pelo user_id enviado no corpo.
 */
export async function authedFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  const token = await getAccessToken().catch(() => null);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}
