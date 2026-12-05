import { authedFetch } from './authedFetch';
import { getAuthenticatedUser } from '@/lib/supabase';
import { generateUuid } from '@/lib/utils/uuid';
import { dbProxySelect } from './dbSyncHelper';

// Mesmo padrão de Custos fixos e Hábitos: um registro interno em third_parties guarda o JSON.
const CALENDAR_ROW_NAME = '__KAXXA_CALENDAR__';
const STORAGE_KEY_PREFIX = 'kaxxa_calendar_backup_';
const UNIFIED_USER_IDS = ['b0a91108-2b2f-4e43-86a8-260969705b7f', 'b141c1ba-97c9-4b20-a662-aedeb4b38acd'];
const CANONICAL_UNIFIED_ID = 'b0a91108-2b2f-4e43-86a8-260969705b7f';

export type CalendarEventType =
  | 'ANIVERSARIO'
  | 'FERIAS'
  | 'COMEMORATIVA'
  | 'VIAGEM'
  | 'EXAME'
  | 'COMPROMISSO'
  | 'PROJETO'
  | 'IDEIA';

export type CalendarRecurrence = 'NONE' | 'YEARLY' | 'MONTHLY';

export interface CalendarEvent {
  id: string;
  title: string;
  type: CalendarEventType;
  /** YYYY-MM-DD. Vazio para ideias e projetos ainda sem data. */
  date?: string;
  /** YYYY-MM-DD, para férias e viagens que duram vários dias. */
  endDate?: string;
  /** HH:MM */
  time?: string;
  recurrence: CalendarRecurrence;
  /** Custo previsto (viagem, presente, exame…), para planejar o dinheiro. */
  budget?: number;
  notes?: string;
  done?: boolean;
  createdAt: string;
}

function toCanonicalUserId(userId: string): string {
  return UNIFIED_USER_IDS.includes(userId) ? CANONICAL_UNIFIED_ID : userId;
}

function readLocal(userId?: string): CalendarEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const keys = userId
      ? [`${STORAGE_KEY_PREFIX}${toCanonicalUserId(userId)}`, `${STORAGE_KEY_PREFIX}${userId}`, 'kaxxa_calendar_backup']
      : ['kaxxa_calendar_backup'];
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

function writeLocal(userId: string, events: CalendarEvent[]) {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(events);
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${toCanonicalUserId(userId)}`, serialized);
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${userId}`, serialized);
    localStorage.setItem('kaxxa_calendar_backup', serialized);
  } catch {}
}

async function fetchRemoteRow(canonicalId: string): Promise<{ id: string; contact_info: string } | null> {
  const rows = await dbProxySelect<any>('third_parties', canonicalId);
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const matching = rows.filter(r => r && r.name === CALENDAR_ROW_NAME && r.contact_info);
  if (matching.length === 0) return null;
  matching.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  return matching[0];
}

async function persistRemote(canonicalId: string, events: CalendarEvent[]): Promise<boolean> {
  const existing = await fetchRemoteRow(canonicalId);
  const payload = {
    user_id: canonicalId,
    name: CALENDAR_ROW_NAME,
    contact_info: JSON.stringify({ events, updatedAt: Date.now() }),
  };
  try {
    const response = await authedFetch('/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        existing
          ? { action: 'update', table: 'third_parties', id: existing.id, payload }
          : { action: 'insert', table: 'third_parties', payload: { id: generateUuid(), ...payload } }
      ),
    });
    return response.ok;
  } catch (err) {
    console.warn('Erro ao sincronizar calendário na nuvem:', err);
    return false;
  }
}

export const calendarService = {
  getCachedEvents(): CalendarEvent[] {
    if (typeof window === 'undefined') return [];
    try {
      const rawUser = localStorage.getItem('kaxxa_user_cache');
      const userId = rawUser ? JSON.parse(rawUser)?.id : undefined;
      return readLocal(userId);
    } catch {
      return [];
    }
  },

  async getEvents(): Promise<CalendarEvent[]> {
    const user = await getAuthenticatedUser();
    if (!user) return readLocal();
    try {
      const remote = await fetchRemoteRow(toCanonicalUserId(user.id));
      if (remote?.contact_info) {
        const parsed = JSON.parse(remote.contact_info);
        const list: CalendarEvent[] = Array.isArray(parsed?.events) ? parsed.events : [];
        writeLocal(user.id, list);
        return list;
      }
    } catch (e) {
      console.warn('Erro ao buscar calendário na nuvem:', e);
    }
    return readLocal(user.id);
  },

  /** Salva localmente na hora e devolve se a nuvem também confirmou. */
  async saveEvents(events: CalendarEvent[]): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) {
      if (typeof window !== 'undefined') localStorage.setItem('kaxxa_calendar_backup', JSON.stringify(events));
      return false;
    }
    writeLocal(user.id, events);
    return persistRemote(toCanonicalUserId(user.id), events);
  },
};

/* ---------- Datas e recorrência ---------- */

export function parseDay(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function toDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function daysBetween(a: Date, b: Date) {
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/**
 * Todas as ocorrências de um evento que tocam [from, to] (inclusive).
 * Cada ocorrência traz o dia inicial e final (para eventos de vários dias).
 */
export function occurrencesInRange(event: CalendarEvent, from: Date, to: Date): { start: Date; end: Date }[] {
  if (!event.date) return [];
  const base = parseDay(event.date);
  const length = event.endDate ? Math.max(0, daysBetween(base, parseDay(event.endDate))) : 0;
  const make = (start: Date) => {
    const end = new Date(start);
    end.setDate(end.getDate() + length);
    return { start, end };
  };
  const touches = (o: { start: Date; end: Date }) => o.end >= from && o.start <= to;

  if (event.recurrence === 'NONE') {
    const o = make(base);
    return touches(o) ? [o] : [];
  }

  const result: { start: Date; end: Date }[] = [];
  if (event.recurrence === 'YEARLY') {
    for (let year = from.getFullYear() - 1; year <= to.getFullYear(); year++) {
      if (year < base.getFullYear()) continue;
      const o = make(new Date(year, base.getMonth(), base.getDate()));
      if (touches(o)) result.push(o);
    }
  } else {
    const cursor = new Date(from.getFullYear(), from.getMonth() - 1, 1);
    while (cursor <= to) {
      const lastDay = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
      const start = new Date(cursor.getFullYear(), cursor.getMonth(), Math.min(base.getDate(), lastDay));
      if (start >= base) {
        const o = make(start);
        if (touches(o)) result.push(o);
      }
      cursor.setMonth(cursor.getMonth() + 1);
    }
  }
  return result;
}

/** Próxima ocorrência a partir de hoje (ou a atual, se estiver em andamento). */
export function nextOccurrence(event: CalendarEvent, today: Date): { start: Date; end: Date } | null {
  const horizon = new Date(today);
  horizon.setFullYear(horizon.getFullYear() + 2);
  return occurrencesInRange(event, today, horizon)[0] || null;
}
