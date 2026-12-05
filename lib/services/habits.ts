import { authedFetch } from './authedFetch';
import { getAuthenticatedUser } from '@/lib/supabase';
import { generateUuid } from '@/lib/utils/uuid';
import { dbProxySelect } from './dbSyncHelper';

const HABITS_ROW_NAME = '__KAXXA_HABITS__';
const STORAGE_KEY_PREFIX = 'kaxxa_habits_backup_';
const UNIFIED_USER_IDS = ['b0a91108-2b2f-4e43-86a8-260969705b7f', 'b141c1ba-97c9-4b20-a662-aedeb4b38acd'];
const CANONICAL_UNIFIED_ID = 'b0a91108-2b2f-4e43-86a8-260969705b7f';

export type HabitCheckStatus = 'WON' | 'LOST';

export interface HabitCheckIn {
  date: string; // YYYY-MM-DD
  status?: HabitCheckStatus; // default 'WON' para retrocompatibilidade
  comment?: string;
  createdAt?: number;
}

export interface HabitGoal {
  id: string;
  name: string;
  description?: string;
  checkIns: HabitCheckIn[];
  createdAt: string;
}

export function toCanonicalHabitUserId(userId: string): string {
  return UNIFIED_USER_IDS.includes(userId) ? CANONICAL_UNIFIED_ID : userId;
}

function readLocalHabits(userId?: string): HabitGoal[] {
  if (typeof window === 'undefined') return [];
  try {
    const keys = userId
      ? [`${STORAGE_KEY_PREFIX}${toCanonicalHabitUserId(userId)}`, `${STORAGE_KEY_PREFIX}${userId}`, 'kaxxa_habits_backup']
      : ['kaxxa_habits_backup'];
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
    return [];
  } catch {
    return [];
  }
}

function writeLocalHabits(userId: string, habits: HabitGoal[]) {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(habits);
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${toCanonicalHabitUserId(userId)}`, serialized);
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${userId}`, serialized);
    localStorage.setItem('kaxxa_habits_backup', serialized);
  } catch (e) {
    console.warn('Erro ao salvar cache local de metas:', e);
  }
}

async function fetchRemoteHabitsRow(canonicalId: string): Promise<{ id: string; contact_info: string } | null> {
  const rows = await dbProxySelect<any>('third_parties', canonicalId);
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const matching = rows.filter(r => r && r.name === HABITS_ROW_NAME && r.contact_info);
  if (matching.length === 0) return null;
  matching.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  return matching[0];
}

async function persistRemoteHabits(canonicalId: string, habits: HabitGoal[]): Promise<void> {
  const existing = await fetchRemoteHabitsRow(canonicalId);
  const payload = {
    user_id: canonicalId,
    name: HABITS_ROW_NAME,
    contact_info: JSON.stringify({ habits, updatedAt: Date.now() }),
  };

  await authedFetch('/api/db', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      existing
        ? { action: 'update', table: 'third_parties', id: existing.id, payload }
        : { action: 'insert', table: 'third_parties', payload: { id: generateUuid(), ...payload } }
    ),
  }).catch(err => console.warn('Erro ao sincronizar metas na nuvem:', err));
}

export const habitsService = {
  getCachedHabits(): HabitGoal[] {
    if (typeof window === 'undefined') return [];
    try {
      const rawUser = localStorage.getItem('kaxxa_user_cache');
      const userId = rawUser ? JSON.parse(rawUser)?.id : undefined;
      return readLocalHabits(userId);
    } catch {
      return [];
    }
  },

  async getHabits(): Promise<HabitGoal[]> {
    const user = await getAuthenticatedUser();
    if (!user) return readLocalHabits();

    const canonicalId = toCanonicalHabitUserId(user.id);
    if (typeof window !== 'undefined') {
      try {
        const remote = await fetchRemoteHabitsRow(canonicalId);
        if (remote?.contact_info) {
          const parsed = JSON.parse(remote.contact_info);
          const list = Array.isArray(parsed?.habits) ? parsed.habits : [];
          writeLocalHabits(user.id, list);
          return list;
        }
      } catch (e) {
        console.warn('Erro ao buscar metas na nuvem:', e);
      }
    }

    return readLocalHabits(user.id);
  },

  async saveHabits(habits: HabitGoal[]): Promise<void> {
    const user = await getAuthenticatedUser();
    if (!user) {
      if (typeof window !== 'undefined') {
        localStorage.setItem('kaxxa_habits_backup', JSON.stringify(habits));
      }
      return;
    }

    const canonicalId = toCanonicalHabitUserId(user.id);
    writeLocalHabits(user.id, habits);
    if (typeof window !== 'undefined') {
      await persistRemoteHabits(canonicalId, habits);
    }
  },
};
