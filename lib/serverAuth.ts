import { createClient } from '@supabase/supabase-js';
import { isAdminEmail } from '@/lib/admin';

/**
 * Usuário autenticado da requisição, verificado pelo token (Authorization: Bearer) no Supabase.
 * Use apenas em rotas de servidor. Nunca confie em user_id/e-mail vindos do corpo ou de cabeçalhos.
 */
export async function getRequestUser(req: Request): Promise<{ id: string; email: string | null } | null> {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  try {
    const client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || '',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user) return null;
    return { id: data.user.id, email: data.user.email || null };
  } catch {
    return null;
  }
}

/** Retorna o usuário se for administrador; senão null. */
export async function getRequestAdmin(req: Request) {
  const user = await getRequestUser(req);
  return user && isAdminEmail(user.email) ? user : null;
}
