import { authedFetch } from './authedFetch';
import { generateUuid } from '@/lib/utils/uuid';
import { dbProxySelect } from './dbSyncHelper';

/**
 * Detalhes do cartão que a tabela credit_cards não guarda (final, banco, bandeira, cor).
 * Ficam num registro-sentinela em third_parties, como perfil e calendário, e no localStorage.
 */
const META_ROW_NAME = '__KAXXA_CARD_META__';
const LOCAL_KEY = 'kaxxa_card_meta';
const CANONICAL_UNIFIED_ID = 'b0a91108-2b2f-4e43-86a8-260969705b7f';
const UNIFIED_USER_IDS = [CANONICAL_UNIFIED_ID, 'b141c1ba-97c9-4b20-a662-aedeb4b38acd'];

export interface CardMeta {
  last_digits?: string;
  bank?: string;
  brand?: string;
  color?: string;
}

type MetaMap = Record<string, CardMeta>;

const canonical = (userId: string) => (UNIFIED_USER_IDS.includes(userId) ? CANONICAL_UNIFIED_ID : userId);

export function readCardMeta(): MetaMap {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCardMeta(map: MetaMap) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(map));
  } catch {}
}

const clean = (meta: CardMeta): CardMeta => {
  const out: CardMeta = {};
  if (meta.last_digits && /^\d{4}$/.test(meta.last_digits) && meta.last_digits !== '0000') out.last_digits = meta.last_digits;
  if (meta.bank) out.bank = meta.bank;
  if (meta.brand) out.brand = meta.brand;
  if (meta.color) out.color = meta.color;
  return out;
};

/** Preenche nos cartões o que estiver faltando (o banco nunca sobrescreve um valor real). */
export function applyCardMeta<T extends { id: string; last_digits?: string; bank?: string; brand?: string; color?: string }>(cards: T[]): T[] {
  const map = readCardMeta();
  return cards.map(card => {
    const meta = map[card.id];
    if (!meta) return card;
    return {
      ...card,
      last_digits: card.last_digits && card.last_digits !== '0000' ? card.last_digits : meta.last_digits || card.last_digits,
      bank: card.bank || meta.bank,
      brand: card.brand || meta.brand,
      color: card.color || meta.color,
    };
  });
}

async function fetchRemote(userId: string): Promise<{ id: string; map: MetaMap } | null> {
  const rows = await dbProxySelect<any>('third_parties', canonical(userId));
  if (!Array.isArray(rows)) return null;
  const row = rows
    .filter(r => r && r.name === META_ROW_NAME && r.contact_info)
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))[0];
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.contact_info);
    return { id: row.id, map: parsed?.cards || {} };
  } catch {
    return { id: row.id, map: {} };
  }
}

/** Traz da nuvem e junta com o local (o local vence em conflito, pois é o mais recente neste aparelho). */
export async function syncCardMetaFromCloud(userId: string): Promise<MetaMap> {
  try {
    const remote = await fetchRemote(userId);
    if (remote) {
      const merged = { ...remote.map, ...readCardMeta() };
      writeCardMeta(merged);
      return merged;
    }
  } catch {}
  return readCardMeta();
}

/** Grava os detalhes de um cartão no aparelho e na nuvem. */
export async function saveCardMeta(userId: string, cardId: string, meta: CardMeta): Promise<void> {
  const map = readCardMeta();
  map[cardId] = { ...(map[cardId] || {}), ...clean(meta) };
  writeCardMeta(map);
  try {
    const remote = await fetchRemote(userId);
    const merged = { ...(remote?.map || {}), ...map };
    const payload = {
      user_id: canonical(userId),
      name: META_ROW_NAME,
      contact_info: JSON.stringify({ cards: merged, updatedAt: Date.now() }),
    };
    await authedFetch('/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        remote
          ? { action: 'update', table: 'third_parties', id: remote.id, payload }
          : { action: 'insert', table: 'third_parties', payload: { id: generateUuid(), ...payload } }
      ),
    });
  } catch (err) {
    console.warn('Não foi possível salvar os detalhes do cartão na nuvem:', err);
  }
}
