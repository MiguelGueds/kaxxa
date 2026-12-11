import { serverNow } from '@/lib/utils/serverClock';
import { createClient } from '@supabase/supabase-js';
import { clearMemorySubscriptions } from '@/lib/services/subscriptionMemory';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    supabaseUrl && 
    supabaseAnonKey && 
    !supabaseUrl.includes('seu-projeto') && 
    supabaseUrl.startsWith('http')
  );
};

// Cliente padrão do Supabase (opera no contexto do cliente/usuário)
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-key'
);

// Cliente administrativo do Supabase (para operações de backend no servidor)
export const supabaseAdmin = (typeof window === 'undefined' && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY))
  ? createClient(supabaseUrl || 'https://placeholder.supabase.co', process.env.SUPABASE_SERVICE_ROLE_KEY!)
  : null;


import { isValidUuid } from '@/lib/utils/uuid';

export function getCachedUser(): { id: string; email?: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('kaxxa_user_cache');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.id) {
        if (parsed.email?.toLowerCase().trim() === 'miguelguedes110@gmail.com') {
          parsed.id = 'b0a91108-2b2f-4e43-86a8-260969705b7f';
          localStorage.setItem('kaxxa_user_cache', JSON.stringify(parsed));
        }
        return parsed;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function clearUserLocalStorage() {
  if (typeof window === 'undefined') return;
  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && (k.startsWith('kaxxa_') || k.includes('mindfinance_') || k.includes('_backup'))) {
      // Preserva tokens de autenticação do supabase para não deslogar
      if (!k.startsWith('sb-') && !k.includes('auth-token')) {
        keysToRemove.push(k);
      }
    }
  }
  keysToRemove.forEach(k => localStorage.removeItem(k));
}

/** Promessa com prazo: evita que uma trava interna do Supabase congele a tela. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      v => { clearTimeout(timer); resolve(v); },
      e => { clearTimeout(timer); reject(e); },
    );
  });
}

/** Lê a sessão salva pelo Supabase direto do localStorage (sem passar pela trava do cliente). */
export function readStoredSession(): { access_token: string; expires_at?: number; user?: any } | null {
  if (typeof window === 'undefined') return null;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !/^sb-.+-auth-token$/.test(k)) continue;
      const parsed = JSON.parse(localStorage.getItem(k) || 'null');
      const s = parsed?.currentSession || parsed;
      if (s?.access_token) return s;
    }
  } catch {}
  return null;
}

/** Validade (exp, em segundos) gravada no próprio token pelo servidor. */
function jwtExp(token: string): number | null {
  try {
    const part = token.split('.')[1];
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof json.exp === 'number' ? json.exp : null;
  } catch {
    return null;
  }
}

/** O token ainda vale pela hora do servidor (não pelo relógio do computador)? */
function tokenStillValid(token?: string | null): boolean {
  if (!token) return false;
  const exp = jwtExp(token);
  return exp === null || exp - 60 > serverNow() / 1000;
}

/** Token de acesso válido para chamar as rotas internas; renova a sessão se estiver vencida. */
export async function getAccessToken(forceRefresh = false): Promise<string | null> {
  const stored = readStoredSession();
  if (!forceRefresh && tokenStillValid(stored?.access_token)) return stored!.access_token;
  if (!forceRefresh) {
    try {
      const { data } = await withTimeout(supabase.auth.getSession(), 5000);
      const s = data.session;
      if (tokenStillValid(s?.access_token)) return s!.access_token;
    } catch {}
  }
  try {
    const { data } = await withTimeout(supabase.auth.refreshSession(), 8000);
    if (data.session?.access_token) return data.session.access_token;
  } catch {}
  return stored?.access_token || null;
}

export async function getAuthenticatedUser() {
  if (!isSupabaseConfigured()) return getCachedUser() as any;
  try {
    let session: any = null;
    try {
      session = (await withTimeout(supabase.auth.getSession(), 5000)).data.session;
    } catch {
      session = readStoredSession();
    }
    if (session?.user) {
      // Cópia: nunca altera o objeto de sessão interno do Supabase
      const user = { ...session.user };
      
      // Se trocou de usuário no mesmo navegador, limpa o cache anterior para isolamento total
      const prev = getCachedUser();
      if (prev && prev.email && user.email && prev.email.toLowerCase().trim() !== user.email.toLowerCase().trim()) {
        clearUserLocalStorage();
      }

      if (user.email?.toLowerCase().trim() === 'miguelguedes110@gmail.com') {
        (user as any).id = 'b0a91108-2b2f-4e43-86a8-260969705b7f';
      }
      if (typeof window !== 'undefined') {
        localStorage.setItem('kaxxa_user_cache', JSON.stringify({ id: user.id, email: user.email }));
      }
      return user;
    }
    const fetched = await withTimeout(supabase.auth.getUser(), 6000).catch(() => null);
    const user = fetched?.data?.user ? { ...fetched.data.user } : null;
    if (user) {
      const prev = getCachedUser();
      if (prev && prev.email && user.email && prev.email.toLowerCase().trim() !== user.email.toLowerCase().trim()) {
        clearUserLocalStorage();
      }

      if (user.email?.toLowerCase().trim() === 'miguelguedes110@gmail.com') {
        (user as any).id = 'b0a91108-2b2f-4e43-86a8-260969705b7f';
      }
      if (typeof window !== 'undefined') {
        localStorage.setItem('kaxxa_user_cache', JSON.stringify({ id: user.id, email: user.email }));
      }
      return user;
    }
    return getCachedUser() as any;
  } catch {
    return getCachedUser() as any;
  }
}

export async function performGlobalSignOut() {
  clearMemorySubscriptions();
  if (typeof window !== 'undefined') {
    localStorage.removeItem('kaxxa_access_granted');
    localStorage.removeItem('kaxxa_trial_active');
    localStorage.removeItem('kaxxa_pending_coupon');
    localStorage.removeItem('kaxxa_user_cache');
    localStorage.removeItem('kaxxa_admin_coupons');
    
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('kaxxa_') || k.startsWith('sb-') || k.includes('auth') || k.includes('mindfinance_') || k.includes('_backup'))) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  }
  if (isSupabaseConfigured()) {
    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.error('SignOut error:', e);
    }
  }
}
