import { supabase } from '@/lib/supabase';

type DeleteRequest = { table: string; id: string } | { scope: string };

/**
 * Envia a exclusão para /api/user/delete com o token da sessão.
 * O servidor valida o usuário e só apaga dados dele. Lança erro com mensagem amigável se falhar.
 * Retorna quantos registros foram apagados no banco.
 */
export async function secureDelete(request: DeleteRequest): Promise<number> {
  if (typeof window === 'undefined') throw new Error('Exclusão disponível apenas no navegador.');

  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Sua sessão expirou. Entre novamente para excluir.');

  const res = await fetch('/api/user/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(request),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || `Não foi possível excluir (erro ${res.status}). Tente novamente.`);
  }
  return Number(json.deleted || 0);
}

/** Exclui um item; ids locais (não-UUID) não existem no banco e são ignorados. */
export async function secureDeleteRow(table: string, id: string): Promise<number> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))) return 0;
  return secureDelete({ table, id });
}
