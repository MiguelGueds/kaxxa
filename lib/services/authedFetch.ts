import { getAccessToken } from '@/lib/supabase';
import { syncServerClock } from '@/lib/utils/serverClock';

/**
 * fetch() que anexa o token da sessão do Supabase (Authorization: Bearer).
 * Use em toda chamada às rotas internas que leem/gravam dados do usuário (ex.: /api/db):
 * o servidor identifica o dono dos dados pelo token, nunca pelo user_id enviado no corpo.
 * Se o servidor recusar o token (ex.: relógio do computador errado), renova a sessão e tenta de novo uma vez.
 */
export async function authedFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const send = async (forceRefresh: boolean) => {
    const headers = new Headers(init.headers || {});
    const token = await getAccessToken(forceRefresh).catch(() => null);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch(input, { ...init, headers });
    syncServerClock(res.headers.get('date'));
    return res;
  };
  const res = await send(false);
  if (res.status !== 401) return res;
  return send(true);
}
