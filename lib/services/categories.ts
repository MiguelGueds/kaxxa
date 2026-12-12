import { authedFetch } from './authedFetch';
import { supabase, getAuthenticatedUser } from '@/lib/supabase';
import { secureDeleteRow } from './secureDelete';
import { addDefaultCategories } from './defaultCategories';

let seeding: Promise<void> | null = null;

/** Conta nova sem nenhuma categoria recebe as sugeridas uma única vez. */
async function seedForNewUser(user: { id: string; created_at?: string }): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const flag = `kaxxa_default_categories_${user.id}`;
  if (localStorage.getItem(flag)) return false;
  const created = user.created_at ? new Date(user.created_at).getTime() : 0;
  const isNew = created > 0 && Date.now() - created < 30 * 86400000;
  localStorage.setItem(flag, '1');
  if (!isNew) return false;
  if (!seeding) seeding = addDefaultCategories([]).then(() => undefined).finally(() => { seeding = null; });
  await seeding;
  return true;
}

export interface DbCategory {
  id: string;
  user_id: string;
  name: string;
  type: 'INCOME' | 'EXPENSE';
  parent_id?: string | null;
  color?: string;
  icon?: string;
  created_at?: string;
}

export const categoriesService = {
  async fetchCategories(): Promise<DbCategory[] | null> {
    const list = await this.loadCategories();
    if (list && list.length === 0) {
      const user = await getAuthenticatedUser();
      if (user && (await seedForNewUser(user as { id: string; created_at?: string }))) return this.loadCategories();
    }
    return list;
  },

  async loadCategories(): Promise<DbCategory[] | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .eq('user_id', user.id)
      .order('name', { ascending: true });

    if (!error && data && data.length > 0) return data as DbCategory[];

    if (typeof window !== 'undefined') {
      try {
        const response = await authedFetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'select',
            table: 'categories',
            filters: { user_id: user.id }
          })
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok && Array.isArray(result.data)) {
          return result.data as DbCategory[];
        }
      } catch (fallbackError) {
        console.error('Erro ao buscar categorias pelo fallback:', fallbackError);
      }
    }

    if (error) console.error('Erro ao buscar categorias:', error);
    return data as DbCategory[] | null;
  },

  async createCategory(cat: {
    name: string;
    type: 'INCOME' | 'EXPENSE';
    parent_id?: string | null;
    color?: string;
    icon?: string;
  }): Promise<DbCategory | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    const { data, error } = await supabase
      .from('categories')
      .insert({
        ...cat,
        user_id: user.id,
      })
      .select()
      .single();

    if (error) {
      console.error('Erro ao cadastrar categoria:', error);
      throw error;
    }

    return data as DbCategory;
  },

  async deleteCategory(id: string): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    await secureDeleteRow('categories', id);
    return true;
  }
};

