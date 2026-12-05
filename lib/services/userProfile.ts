import { authedFetch } from './authedFetch';
import { supabase } from '@/lib/supabase';
import { generateUuid } from '@/lib/utils/uuid';
import { dbProxySelect } from './dbSyncHelper';

const UNIFIED_USER_IDS = ['b0a91108-2b2f-4e43-86a8-260969705b7f', 'b141c1ba-97c9-4b20-a662-aedeb4b38acd'];
const CANONICAL_UNIFIED_ID = 'b0a91108-2b2f-4e43-86a8-260969705b7f';
const PROFILE_KEY_PREFIX = 'kaxxa_user_profile_';
const PROFILE_ROW_NAME = '__KAXXA_USER_PROFILE__';

export interface UserProfileData {
  avatar?: string | null;
  name?: string;
  phone?: string;
  updatedAt?: number;
}

function toCanonicalUserId(userId: string): string {
  return UNIFIED_USER_IDS.includes(userId) ? CANONICAL_UNIFIED_ID : userId;
}

function writeLocalProfileCache(userId: string, profile: UserProfileData) {
  if (typeof window === 'undefined') return;
  try {
    const canonicalId = toCanonicalUserId(userId);
    const serialized = JSON.stringify(profile);
    localStorage.setItem(`${PROFILE_KEY_PREFIX}${userId}`, serialized);
    localStorage.setItem(`${PROFILE_KEY_PREFIX}${canonicalId}`, serialized);
    localStorage.setItem('kaxxa_user_profile', serialized);

    if (profile.avatar) {
      localStorage.setItem(`kaxxa_user_avatar_${userId}`, profile.avatar);
      localStorage.setItem(`kaxxa_user_avatar_${canonicalId}`, profile.avatar);
      localStorage.setItem('kaxxa_user_avatar', profile.avatar);
    } else if (profile.avatar === null) {
      localStorage.setItem(`kaxxa_user_avatar_${userId}`, 'none');
      localStorage.setItem(`kaxxa_user_avatar_${canonicalId}`, 'none');
      localStorage.setItem('kaxxa_user_avatar', 'none');
    }

    if (profile.avatar !== undefined) {
      window.dispatchEvent(new CustomEvent('kaxxa_avatar_updated', { detail: profile.avatar || null }));
    }
  } catch (e) {
    console.warn('Erro ao gravar cache local de perfil:', e);
  }
}

async function fetchRemoteProfileRow(canonicalId: string): Promise<{ id: string; contact_info: string; updated_at?: string } | null> {
  const rows = await dbProxySelect<any>('third_parties', canonicalId);
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const profileRows = rows.filter(r => r && r.name === PROFILE_ROW_NAME && r.contact_info);
  if (profileRows.length === 0) return null;
  profileRows.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  return profileRows[0];
}

async function saveRemoteProfileRow(canonicalId: string, data: UserProfileData): Promise<void> {
  const existingRow = await fetchRemoteProfileRow(canonicalId);
  let merged: UserProfileData = { ...data, updatedAt: Date.now() };
  if (existingRow?.contact_info) {
    try {
      const prev = JSON.parse(existingRow.contact_info) as UserProfileData;
      merged = {
        ...prev,
        ...data,
        updatedAt: Date.now(),
      };
    } catch {}
  }

  const payload = {
    user_id: canonicalId,
    name: PROFILE_ROW_NAME,
    contact_info: JSON.stringify(merged),
  };

  const res = await authedFetch('/api/db', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      existingRow?.id
        ? { action: 'update', table: 'third_parties', id: existingRow.id, payload }
        : { action: 'insert', table: 'third_parties', payload: { id: generateUuid(), ...payload } }
    ),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Falha ao salvar perfil na nuvem: ${res.status} ${errText}`);
  }
}

export const userProfileService = {
  getLocalProfile(userId?: string): UserProfileData | null {
    if (typeof window === 'undefined') return null;
    try {
      if (userId) {
        const canonicalId = toCanonicalUserId(userId);
        const raw =
          localStorage.getItem(`${PROFILE_KEY_PREFIX}${canonicalId}`) ||
          localStorage.getItem(`${PROFILE_KEY_PREFIX}${userId}`);
        if (raw) return JSON.parse(raw);
      }
      const genericRaw = localStorage.getItem('kaxxa_user_profile');
      if (genericRaw) return JSON.parse(genericRaw);

      const oldAvatar = userId
        ? localStorage.getItem(`kaxxa_user_avatar_${toCanonicalUserId(userId)}`) ||
          localStorage.getItem(`kaxxa_user_avatar_${userId}`) ||
          localStorage.getItem('kaxxa_user_avatar')
        : localStorage.getItem('kaxxa_user_avatar');
      if (oldAvatar && oldAvatar !== 'none') {
        return { avatar: oldAvatar };
      }
      return null;
    } catch {
      return null;
    }
  },

  async getProfile(userId: string): Promise<UserProfileData | null> {
    const canonicalId = toCanonicalUserId(userId);
    const local = this.getLocalProfile(userId);

    try {
      // 1. Fonte canônica na nuvem (via /api/db, 100% imune a RLS e consistente entre celular e PC)
      const remoteRow = await fetchRemoteProfileRow(canonicalId);
      if (remoteRow?.contact_info) {
        const remoteProfile = JSON.parse(remoteRow.contact_info) as UserProfileData;
        writeLocalProfileCache(userId, remoteProfile);
        return remoteProfile;
      }

      // 2. Fallback: metadata atualizado do Supabase Auth (e promove automaticamente para third_parties)
      const { data: authData } = await supabase.auth.getUser();
      const metadata = authData?.user?.user_metadata;
      if (metadata?.avatar_url || metadata?.full_name || metadata?.phone) {
        const profileFromMetadata: UserProfileData = {
          avatar: metadata.avatar_url ?? local?.avatar ?? null,
          name: metadata.full_name ?? local?.name,
          phone: metadata.phone ?? local?.phone,
          updatedAt: Date.now(),
        };
        writeLocalProfileCache(userId, profileFromMetadata);
        // Promove para a tabela canônica para que todos os dispositivos leiam a mesma fonte
        saveRemoteProfileRow(canonicalId, profileFromMetadata).catch(() => {});
        return profileFromMetadata;
      }
    } catch (e) {
      console.warn('Erro ao carregar perfil remoto do Supabase:', e);
    }

    return local;
  },

  async saveProfile(userId: string, data: UserProfileData): Promise<void> {
    const canonicalId = toCanonicalUserId(userId);

    // 1. Atualiza localStorage + dispara evento global na hora
    writeLocalProfileCache(userId, { ...data, updatedAt: Date.now() });

    // 2. Grava na fonte canônica na nuvem via /api/db (garante sincronia instantânea celular <-> notebook)
    await saveRemoteProfileRow(canonicalId, data);

    // 3. Atualiza metadata do Auth em segundo plano (sem travar nem falhar se o avatar for grande)
    try {
      const updatePayload: Record<string, any> = {};
      if (data.name !== undefined) updatePayload.full_name = data.name;
      if (data.phone !== undefined) updatePayload.phone = data.phone;
      // Foto só vai ao Auth se for um link curto (nunca imagem embutida): ela entra no token e,
      // grande, faz o Supabase recusar as requisições com erro 431.
      if (data.avatar === null || (typeof data.avatar === 'string' && !data.avatar.startsWith('data:') && data.avatar.length <= 500)) {
        updatePayload.avatar_url = data.avatar;
      }
      if (Object.keys(updatePayload).length > 0) {
        await supabase.auth.updateUser({ data: updatePayload });
      }
    } catch (e) {
      console.warn('Aviso ao sincronizar metadata do Supabase Auth:', e);
    }
  },
};
