import { supabase, supabaseAdmin, getAuthenticatedUser } from '@/lib/supabase';
import { generateUuid, isValidUuid } from '@/lib/utils/uuid';
import { dbProxyUpsert, dbProxySelect, dbProxyUpdate, packNotesWithMeta, unpackNotesWithMeta } from './dbSyncHelper';

function mapDbThirdPartyDebtRow(d: any): DbThirdPartyDebt {
  const { cleanNotes, meta } = unpackNotesWithMeta(d?.notes);
  const totalAmount = Number(d?.total_amount || 0);
  const paidAmount =
    d?.paid_amount !== undefined && d?.paid_amount !== null
      ? Number(d.paid_amount)
      : meta.paid_amount !== undefined
        ? Number(meta.paid_amount)
        : d?.status === 'PAID'
          ? totalAmount
          : 0;
  return {
    ...d,
    total_amount: totalAmount,
    paid_amount: paidAmount,
    installments_total: Number(d?.installments_total ?? d?.installments ?? 1),
    current_installment: Number(d?.current_installment || 0),
    notes: cleanNotes,
  } as DbThirdPartyDebt;
}

function buildDbThirdPartyDebtPayload(userId: string, id: string, debt: Partial<DbThirdPartyDebt>) {
  const total = Number(debt.total_amount || 0);
  const inst = Math.max(1, Number(debt.installments_total || 1));
  const monthly = Number((total / inst).toFixed(2));
  return {
    id,
    user_id: userId,
    person_name: debt.person_name || 'Terceiro',
    description: debt.description || 'Acerto',
    origin_type: debt.origin_type || 'CARD',
    origin_bank_or_card: debt.origin_bank_or_card || null,
    total_amount: total,
    monthly_amount: monthly,
    installments: inst,
    current_installment: Number(debt.current_installment || 0),
    due_date: debt.due_date || null,
    status: debt.status || 'PENDING',
    notes: packNotesWithMeta(debt.notes, {
      paid_amount: Number(debt.paid_amount || 0),
    }),
  };
}

export interface ThirdPartyPerson {
  id: string;
  name: string;
  phone?: string;
  avatar_url?: string;
}

function parseContactInfo(raw?: string | null): { phone?: string; avatar_url?: string } {
  if (!raw || typeof raw !== 'string') return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      return {
        phone: typeof parsed.phone === 'string' && parsed.phone.trim() ? parsed.phone.trim() : undefined,
        avatar_url:
          typeof parsed.avatar_url === 'string' && parsed.avatar_url.trim()
            ? parsed.avatar_url.trim()
            : typeof parsed.avatar === 'string' && parsed.avatar.trim()
              ? parsed.avatar.trim()
              : undefined,
      };
    } catch {
      return {};
    }
  }
  return { phone: trimmed };
}

function serializeContactInfo(phone?: string, avatarUrl?: string | null): string | null {
  const cleanPhone = phone?.trim() || undefined;
  const cleanAvatar = avatarUrl?.trim() || undefined;
  if (!cleanPhone && !cleanAvatar) return null;
  return JSON.stringify({
    ...(cleanPhone ? { phone: cleanPhone } : {}),
    ...(cleanAvatar ? { avatar_url: cleanAvatar } : {}),
  });
}

function mapPersonRow(row: any): ThirdPartyPerson {
  const info = parseContactInfo(row?.contact_info);
  return {
    id: row.id,
    name: row.name,
    phone: row.phone || info.phone,
    avatar_url: row.avatar_url || info.avatar_url,
  };
}

export async function compressAvatarImage(file: File, maxSize = 240): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Erro ao ler a imagem.'));
    reader.onload = evt => {
      const dataUrl = evt.target?.result as string;
      if (!dataUrl) {
        reject(new Error('Imagem inválida.'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        try {
          const side = Math.min(img.width, img.height);
          const sx = (img.width - side) / 2;
          const sy = (img.height - side) / 2;
          const targetSize = Math.min(maxSize, side || maxSize);
          const canvas = document.createElement('canvas');
          canvas.width = targetSize;
          canvas.height = targetSize;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export interface DbThirdPartyDebt {
  id: string;
  user_id: string;
  person_name: string;
  description: string;
  origin_type: 'CARD' | 'ACCOUNT' | 'ASSET_SALE';
  origin_bank_or_card?: string;
  total_amount: number;
  paid_amount: number;
  installments_total: number;
  current_installment: number;
  due_date?: string;
  status: 'PENDING' | 'PARTIAL' | 'PAID';
  notes?: string;
  created_at?: string;
}

const STORAGE_KEY = 'kaxxa_third_party_debts_backup';

function getLocalDebts(userId: string): DbThirdPartyDebt[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY}_${userId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalDebts(userId: string, items: DbThirdPartyDebt[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${STORAGE_KEY}_${userId}`, JSON.stringify(items));
  } catch (e) {
    console.error('Erro ao salvar débitos no localStorage:', e);
  }
}

export const thirdPartiesService = {
  getCachedDebts(): DbThirdPartyDebt[] {
    if (typeof window === 'undefined') return [];
    try {
      const rawUser = localStorage.getItem('kaxxa_user_cache');
      if (!rawUser) return [];
      const user = JSON.parse(rawUser);
      if (!user || !user.id) return [];
      return getLocalDebts(user.id);
    } catch {
      return [];
    }
  },

  async fetchDebts(): Promise<DbThirdPartyDebt[] | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from('third_party_debts')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (!error && data !== null) {
        let rawList = [...data];
        if (rawList.length === 0) {
          const proxyRows = await dbProxySelect('third_party_debts', user.id);
          if (proxyRows && proxyRows.length > 0) rawList = proxyRows;
        }

        const formatted = rawList.map(d => mapDbThirdPartyDebtRow(d));

        // Sincroniza QUALQUER débito local que ainda não subiu para o Supabase
        const localItems = getLocalDebts(user.id);
        const pendingLocal = localItems.filter(local => 
          !formatted.some(remote => remote.id === local.id || (remote.person_name === local.person_name && remote.description === local.description))
        );

        const uninsertedPending: DbThirdPartyDebt[] = [];
        if (pendingLocal.length > 0) {
          for (const item of pendingLocal) {
            try {
              const payloadToSync = buildDbThirdPartyDebtPayload(
                user.id,
                isValidUuid(item.id) ? item.id : generateUuid(),
                item
              );
              let syncedRow = null;
              const { data: inserted, error: insertErr } = await client
                .from('third_party_debts')
                .upsert(payloadToSync, { onConflict: 'id' })
                .select()
                .single();
              if (inserted && !insertErr) {
                syncedRow = inserted;
              } else {
                syncedRow = await dbProxyUpsert('third_party_debts', payloadToSync);
              }
              if (syncedRow) {
                formatted.unshift(mapDbThirdPartyDebtRow(syncedRow));
              } else {
                uninsertedPending.push(item);
              }
            } catch (e) {
              console.warn('Erro ao sincronizar débito de terceiro para o Supabase:', e);
              uninsertedPending.push(item);
            }
          }
        }

        const mergedAll = [...formatted, ...uninsertedPending];
        saveLocalDebts(user.id, mergedAll);
        return mergedAll;
      }
    } catch (err) {
      console.warn('Supabase indisponível para busca de débitos, usando backup local:', err);
    }

    const localData = getLocalDebts(user.id);
    return localData;
  },

  async createDebt(debt: Omit<DbThirdPartyDebt, 'id' | 'user_id' | 'created_at'>): Promise<DbThirdPartyDebt | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    const validUuid = generateUuid();
    const newItem: DbThirdPartyDebt = {
      ...debt,
      id: 'tp-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
      user_id: user.id,
      created_at: new Date().toISOString(),
    };

    const payload = buildDbThirdPartyDebtPayload(user.id, validUuid, debt);

    let insertedData = null;

    try {
      const { data, error } = await supabase
        .from('third_party_debts')
        .insert(payload)
        .select()
        .single();

      if (!error && data) {
        insertedData = data;
      } else if (supabaseAdmin) {
        const { data: adminData } = await supabaseAdmin
          .from('third_party_debts')
          .insert(payload)
          .select()
          .single();

        if (adminData) insertedData = adminData;
      }
    } catch (err) {
      console.warn('Erro ao inserir débito no Supabase, tentando proxy /api/db:', err);
    }

    if (!insertedData) {
      insertedData = await dbProxyUpsert('third_party_debts', payload);
    }

    if (insertedData) {
      const saved = mapDbThirdPartyDebtRow(insertedData);

      const currentLocal = getLocalDebts(user.id);
      saveLocalDebts(user.id, [saved, ...currentLocal.filter(d => d.id !== saved.id)]);
      return saved;
    }

    const currentLocal = getLocalDebts(user.id);
    const updated = [newItem, ...currentLocal.filter(d => d.id !== newItem.id)];
    saveLocalDebts(user.id, updated);
    return newItem;
  },

  async updateDebt(id: string, updates: Partial<DbThirdPartyDebt>): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    const currentLocal = getLocalDebts(user.id);
    const existing = currentLocal.find(item => item.id === id);
    const updatedLocal = currentLocal.map(item => item.id === id ? { ...item, ...updates } : item);
    saveLocalDebts(user.id, updatedLocal);

    const dbUpdates: Record<string, any> = {
      ...(updates.person_name !== undefined ? { person_name: updates.person_name } : {}),
      ...(updates.description !== undefined ? { description: updates.description } : {}),
      ...(updates.origin_type !== undefined ? { origin_type: updates.origin_type } : {}),
      ...(updates.origin_bank_or_card !== undefined ? { origin_bank_or_card: updates.origin_bank_or_card } : {}),
      ...(updates.total_amount !== undefined ? { total_amount: Number(updates.total_amount) } : {}),
      ...(updates.installments_total !== undefined ? { installments: Number(updates.installments_total) } : {}),
      ...(updates.current_installment !== undefined ? { current_installment: Number(updates.current_installment) } : {}),
      ...(updates.due_date !== undefined ? { due_date: updates.due_date } : {}),
      ...(updates.status !== undefined ? { status: updates.status } : {}),
    };
    if (updates.notes !== undefined || updates.paid_amount !== undefined) {
      dbUpdates.notes = packNotesWithMeta(updates.notes ?? existing?.notes, {
        paid_amount: updates.paid_amount ?? existing?.paid_amount ?? 0,
      });
    }

    try {
      const client = supabaseAdmin || supabase;
      const { error } = await client
        .from('third_party_debts')
        .update(dbUpdates)
        .eq('id', id)
        .eq('user_id', user.id);

      if (!error) return true;
    } catch {}

    await dbProxyUpdate('third_party_debts', id, dbUpdates);
    return true;
  },

  async deleteDebt(id: string): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    const currentLocal = getLocalDebts(user.id);
    const updatedLocal = currentLocal.filter(item => item.id !== id);
    saveLocalDebts(user.id, updatedLocal);

    try {
      const client = supabaseAdmin || supabase;
      const { error } = await client
        .from('third_party_debts')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);

      return !error;
    } catch {
      return true;
    }
  },

  getCachedPeople(): ThirdPartyPerson[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem('kaxxa_third_parties_backup');
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list)
        ? list
            .filter((p: any) => p && p.name && !p.name.startsWith('__'))
            .map((p: any) => mapPersonRow(p))
        : [];
    } catch {
      return [];
    }
  },

  async fetchPeople(): Promise<ThirdPartyPerson[]> {
    const user = await getAuthenticatedUser();
    if (!user) return this.getCachedPeople();

    const cachedPeople = this.getCachedPeople();
    const cachedMap = new Map(cachedPeople.map(p => [p.id, p]));
    const mergeWithCache = (rows: ThirdPartyPerson[]) =>
      rows.map(p => {
        const cached = cachedMap.get(p.id) || cachedPeople.find(c => c.name.toLowerCase() === p.name.toLowerCase());
        return {
          ...p,
          phone: p.phone || cached?.phone,
          avatar_url: p.avatar_url || cached?.avatar_url,
        };
      });

    // 1. Tenta Supabase direto
    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from('third_parties')
        .select('id, name, contact_info')
        .eq('user_id', user.id)
        .order('name', { ascending: true });

      if (!error && data && data.length > 0) {
        const cleanData = mergeWithCache(
          data.filter((p: any) => p?.name && !p.name.startsWith('__')).map((p: any) => mapPersonRow(p))
        );
        if (typeof window !== 'undefined') {
          localStorage.setItem('kaxxa_third_parties_backup', JSON.stringify(cleanData));
        }
        return cleanData;
      }
    } catch (err) {
      console.warn('Supabase direto falhou para terceiros, tentando /api/db:', err);
    }

    // 2. Fallback via /api/db do mesmo domínio (à prova de adblock / falhas cliente)
    if (typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'select', table: 'third_parties', filters: { user_id: user.id } }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.data && Array.isArray(json.data) && json.data.length > 0) {
            const cleanList = mergeWithCache(
              json.data
                .filter((p: any) => p?.name && !p.name.startsWith('__'))
                .map((p: any) => mapPersonRow(p))
            );
            localStorage.setItem('kaxxa_third_parties_backup', JSON.stringify(cleanList));
            return cleanList;
          }
        }
      } catch (proxyErr) {
        console.warn('Fallback /api/db para terceiros falhou:', proxyErr);
      }
    }

    return cachedPeople;
  },

  async createPerson(
    name: string,
    options?: { phone?: string; avatar_url?: string }
  ): Promise<ThirdPartyPerson | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    const newId = generateUuid();
    const cleanName = name.trim();
    const contactInfo = serializeContactInfo(options?.phone, options?.avatar_url);
    const payload: Record<string, any> = {
      id: newId,
      user_id: user.id,
      name: cleanName,
      ...(contactInfo ? { contact_info: contactInfo } : {}),
    };
    let savedPerson: ThirdPartyPerson | null = null;

    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from('third_parties')
        .insert(payload)
        .select('id, name, contact_info')
        .single();

      if (!error && data) {
        savedPerson = mapPersonRow(data);
      }
    } catch (err) {
      console.warn('Supabase direto falhou ao criar terceiro:', err);
    }

    if (!savedPerson && typeof window !== 'undefined') {
      try {
        const res = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'insert', table: 'third_parties', payload }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.data) {
            savedPerson = mapPersonRow(json.data);
          }
        }
      } catch (proxyErr) {
        console.warn('Fallback /api/db ao criar terceiro falhou:', proxyErr);
      }
    }

    const finalPerson: ThirdPartyPerson = {
      id: savedPerson?.id || newId,
      name: savedPerson?.name || cleanName,
      phone: savedPerson?.phone || options?.phone?.trim() || undefined,
      avatar_url: savedPerson?.avatar_url || options?.avatar_url?.trim() || undefined,
    };

    if (typeof window !== 'undefined') {
      const current = this.getCachedPeople();
      const updated = [
        ...current.filter(p => p.id !== finalPerson.id && p.name.toLowerCase() !== finalPerson.name.toLowerCase()),
        finalPerson,
      ];
      localStorage.setItem('kaxxa_third_parties_backup', JSON.stringify(updated));
    }
    return finalPerson;
  },

  async updatePerson(
    id: string,
    updates: { name?: string; phone?: string; avatar_url?: string | null }
  ): Promise<ThirdPartyPerson | null> {
    const user = await getAuthenticatedUser();
    if (!user) return null;

    const current = this.getCachedPeople();
    const existing = current.find(p => p.id === id);
    const nextName = (updates.name ?? existing?.name ?? '').trim();
    const nextPhone = updates.phone !== undefined ? updates.phone.trim() || undefined : existing?.phone;
    const nextAvatar =
      updates.avatar_url === null
        ? undefined
        : updates.avatar_url !== undefined
          ? updates.avatar_url.trim() || undefined
          : existing?.avatar_url;

    const contactInfo = serializeContactInfo(nextPhone, nextAvatar);
    const payload: Record<string, any> = {
      ...(nextName ? { name: nextName } : {}),
      contact_info: contactInfo,
    };

    let updatedRemotely = false;
    try {
      const client = supabaseAdmin || supabase;
      const { error } = await client
        .from('third_parties')
        .update(payload)
        .eq('id', id)
        .eq('user_id', user.id);
      if (!error) updatedRemotely = true;
    } catch (err) {
      console.warn('Supabase direto falhou ao atualizar pessoa:', err);
    }

    if (!updatedRemotely && typeof window !== 'undefined') {
      try {
        await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'update', table: 'third_parties', id, payload }),
        });
      } catch (proxyErr) {
        console.warn('Fallback /api/db ao atualizar pessoa falhou:', proxyErr);
      }
    }

    const updatedPerson: ThirdPartyPerson = {
      id,
      name: nextName || existing?.name || 'Pessoa',
      phone: nextPhone,
      avatar_url: nextAvatar,
    };

    if (typeof window !== 'undefined') {
      const nextList = current.some(p => p.id === id)
        ? current.map(p => (p.id === id ? updatedPerson : p))
        : [...current, updatedPerson];
      localStorage.setItem('kaxxa_third_parties_backup', JSON.stringify(nextList));
    }

    return updatedPerson;
  },

  async upsertPersonAvatarByName(name: string, avatarUrl: string | null): Promise<ThirdPartyPerson | null> {
    const cleanName = name.trim();
    if (!cleanName) return null;
    const people = await this.fetchPeople();
    const existing = people.find(p => p.name.trim().toLowerCase() === cleanName.toLowerCase());
    if (existing) {
      return this.updatePerson(existing.id, { avatar_url: avatarUrl });
    }
    return this.createPerson(cleanName, { avatar_url: avatarUrl || undefined });
  },

  async deletePerson(id: string): Promise<boolean> {
    const user = await getAuthenticatedUser();
    if (!user) return false;

    if (typeof window !== 'undefined') {
      const current = this.getCachedPeople();
      localStorage.setItem('kaxxa_third_parties_backup', JSON.stringify(current.filter(p => p.id !== id)));
    }

    try {
      if (typeof window !== 'undefined') {
        await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', table: 'third_parties', id }),
        });
      }
      const client = supabaseAdmin || supabase;
      await client
        .from('third_parties')
        .delete()
        .eq('id', id);
    } catch {}

    return true;
  }
};
