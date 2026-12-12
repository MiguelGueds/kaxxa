'use client';

import { authedFetch } from '@/lib/services/authedFetch';
import { useState, useEffect, useRef, Suspense } from 'react';
import { PortalModal } from '@/app/components/PortalModal';
import { 
  UserCircle2, 
  X, 
  AlertCircle, 
  User,
  ShieldCheck,
  Camera,
  CheckCircle2,
  Calendar,
  RefreshCw,
  HelpCircle,
  ExternalLink,
  MessageSquare,
  AlertTriangle,
  Ticket,
  Copy,
  Check,
  Sparkles,
  Share2,
  KeyRound,
  CreditCard,
  ZoomIn,
  ZoomOut,
  Move,
  Crop,
  LogOut
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase, performGlobalSignOut } from '@/lib/supabase';
import { subscriptionService, DbSubscription, getTrialRemainingText } from '@/lib/services/subscription';
import { userProfileService } from '@/lib/services/userProfile';
import { isAdminEmail } from '@/lib/admin';

function MinhaContaContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<'PERFIL' | 'ASSINATURA'>('PERFIL');
  
  // Shared States
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // --- PERFIL STATE ---
  const [userId, setUserId] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userName, setUserName] = useState('');
  const [userPhone, setUserPhone] = useState('');
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- ASSINATURA STATE ---
  const [subscription, setSubscription] = useState<DbSubscription | null>(null);
  const [loadingSub, setLoadingSub] = useState(true);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isRefundModalOpen, setIsRefundModalOpen] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [refundPixKey, setRefundPixKey] = useState('');

  // --- EXCLUIR DADOS STATE ---
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeletingData, setIsDeletingData] = useState(false);

  // --- CROP IMAGE MODAL STATE ---
  const [isCropModalOpen, setIsCropModalOpen] = useState(false);
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [cropScale, setCropScale] = useState(1);
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 });
  const [isDraggingCrop, setIsDraggingCrop] = useState(false);
  const [dragStartPos, setDragStartPos] = useState({ x: 0, y: 0 });
  const cropImageRef = useRef<HTMLImageElement>(null);

  const isAdmin = isAdminEmail(userEmail);

  // Cálculo de Recorrência x Dias Restantes de Teste
  const isCreditCardRecurring = subscription?.payment_method === 'CREDIT_CARD' && subscription?.status === 'ACTIVE' && (subscription?.amount || 0) > 0;
  
  const getDaysRemaining = (endDateStr?: string) => {
    if (!endDateStr) return 0;
    const end = new Date(endDateStr).getTime();
    const now = Date.now();
    return Math.max(0, Math.ceil((end - now) / (1000 * 60 * 60 * 24)));
  };

  const daysRemaining = getDaysRemaining(subscription?.current_period_end);

  useEffect(() => {
    fetchData();
  }, []);

  // Sincroniza a aba a partir da URL (?tab=perfil, ?tab=assinatura)
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (!tabParam) return;
    const t = tabParam.toLowerCase();
    if (t === 'assinatura') {
      setActiveTab('ASSINATURA');
    } else {
      setActiveTab('PERFIL');
    }
  }, [searchParams]);

  const handleSelectTab = (newTab: 'PERFIL' | 'ASSINATURA') => {
    setActiveTab(newTab);
    router.replace(`/dashboard/minha-conta?tab=${newTab.toLowerCase()}`, { scroll: false });
  };

  const fetchData = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    
    // Perfil
    const u = session.user;
    setUserId(u.id);
    setUserEmail(u.email || '');
    setUserName(u.user_metadata?.full_name || u.email?.split('@')[0] || '');
    setUserPhone(u.user_metadata?.phone || '');

    // Carrega avatar local primeiro
    const localProfile = userProfileService.getLocalProfile(u.id);
    if (localProfile?.avatar !== undefined) {
      setUserAvatar(localProfile.avatar);
    } else {
      setUserAvatar(u.user_metadata?.avatar_url || null);
    }

    // Busca perfil na nuvem para sincronização cross-device (celular <-> notebook)
    userProfileService.getProfile(u.id).then(cloudProfile => {
      if (cloudProfile) {
        if (cloudProfile.avatar !== undefined) setUserAvatar(cloudProfile.avatar);
        if (cloudProfile.name) setUserName(cloudProfile.name);
        if (cloudProfile.phone) setUserPhone(cloudProfile.phone);
      }
    });

    // Assinatura
    try {
      const sub = await subscriptionService.getSubscription();
      setSubscription(sub);
    } catch (e) {
      console.error('Erro ao buscar assinatura:', e);
    } finally {
      setLoadingSub(false);
    }
  };

  const resetMessages = () => { setErrorMsg(''); setSuccessMsg(''); };

  // --- PERFIL HANDLERS ---
  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('A imagem selecionada deve ter no máximo 5MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setCropImageSrc(reader.result as string);
      setCropScale(1);
      setCropOffset({ x: 0, y: 0 });
      setIsCropModalOpen(true);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleConfirmCrop = async () => {
    if (!cropImageSrc || !cropImageRef.current) return;

    const img = cropImageRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');

    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 160, 160);

    const viewportSize = 240;
    const outputSize = 160;
    const ratio = outputSize / viewportSize;

    const baseDim = Math.max(img.naturalWidth, img.naturalHeight);
    const drawWidth = (img.naturalWidth / baseDim) * viewportSize * cropScale;
    const drawHeight = (img.naturalHeight / baseDim) * viewportSize * cropScale;
    const drawX = ((viewportSize - drawWidth) / 2 + cropOffset.x) * ratio;
    const drawY = ((viewportSize - drawHeight) / 2 + cropOffset.y) * ratio;

    ctx.drawImage(img, drawX, drawY, drawWidth * ratio, drawHeight * ratio);

    const compressedBase64 = canvas.toDataURL('image/jpeg', 0.75);
    setUserAvatar(compressedBase64);
    setIsCropModalOpen(false);
    setCropImageSrc(null);
    resetMessages();

    // 1. Grava no localStorage imediatamente para resposta visual instantânea
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('kaxxa_user_avatar', compressedBase64);
        if (userId) {
          localStorage.setItem(`kaxxa_user_avatar_${userId}`, compressedBase64);
        }
        window.dispatchEvent(new CustomEvent('kaxxa_avatar_updated', { detail: compressedBase64 }));
      } catch (e) {
        console.warn('Erro ao salvar avatar no localStorage:', e);
      }
    }

    // 2. Sincroniza diretamente com Supabase Auth
    // 3. Aguarda a confirmação da persistência remota
    const effectiveUserId = userId || 'b0a91108-2b2f-4e43-86a8-260969705b7f';
    try {
      await userProfileService.saveProfile(effectiveUserId, {
        avatar: compressedBase64,
        name: userName,
        phone: userPhone
      });
      setSuccessMsg('Foto de perfil atualizada com sucesso!');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível confirmar o salvamento da foto na nuvem.');
    }
  };

  const handleRemoveAvatar = async () => {
    setUserAvatar(null);
    setSuccessMsg('Foto de perfil removida.');

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('kaxxa_user_avatar', 'none');
        if (userId) {
          localStorage.setItem(`kaxxa_user_avatar_${userId}`, 'none');
        }
        window.dispatchEvent(new CustomEvent('kaxxa_avatar_updated', { detail: null }));
      } catch (e) {
        console.warn('Erro ao remover avatar no localStorage:', e);
      }
    }

    supabase.auth.updateUser({
      data: { avatar_url: null }
    }).catch(err => console.warn('Erro ao remover avatar no Supabase Auth:', err));

    const effectiveUserId = userId || 'b0a91108-2b2f-4e43-86a8-260969705b7f';
    userProfileService.saveProfile(effectiveUserId, {
      avatar: null,
      name: userName,
      phone: userPhone
    }).catch(err => console.warn('Erro ao remover avatar na nuvem:', err));
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    resetMessages();

    try {
      const effectiveUserId = userId || 'b0a91108-2b2f-4e43-86a8-260969705b7f';
      
      // Atualiza Supabase Auth diretamente
      // A foto NÃO vai para o Auth: ela entra no token de login e, grande, faz o Supabase recusar tudo (erro 431).
      // Ela fica no perfil (nuvem + cache local).
      await supabase.auth.updateUser({
        data: {
          full_name: userName,
          phone: userPhone
        }
      });

      // Salva no perfil
      await userProfileService.saveProfile(effectiveUserId, {
        avatar: userAvatar,
        name: userName,
        phone: userPhone
      });

      setSuccessMsg('Perfil atualizado com sucesso!');
    } catch (err: any) {
      console.warn('Erro ao atualizar perfil:', err);
      setErrorMsg(err?.message || 'Não foi possível salvar o perfil na nuvem. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteAllUserData = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'CONFIRMAR') return;
    setIsDeletingData(true);
    resetMessages();

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user || !session.access_token) {
        throw new Error('Sessão expirada. Faça login novamente.');
      }

      // 1. Tenta rota dedicada /api/user/reset-data
      let serverDeleted = false;
      let serverErrorDetail = '';

      try {
        const res = await fetch('/api/user/reset-data', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
        });
        const rawText = await res.text();
        let data: any = null;
        try {
          data = rawText ? JSON.parse(rawText) : null;
        } catch {
          data = null;
        }
        if (res.ok && data?.success) {
          serverDeleted = true;
        } else {
          serverErrorDetail = data?.error || `HTTP ${res.status}`;
        }
      } catch (e: any) {
        serverErrorDetail = e?.message || 'Falha de rede';
      }

      // 2. Fallback garantido via /api/db (já ativo em produção) caso a rota dedicada falhe
      if (!serverDeleted) {
        const tables = [
          'transactions',
          'amortizations',
          'third_party_debts',
          'investments',
          'debts',
          'third_parties',
          'credit_cards',
          'accounts',
          'categories',
        ];
        const targetUid =
          session.user.email?.toLowerCase().trim() === 'miguelguedes110@gmail.com'
            ? 'b0a91108-2b2f-4e43-86a8-260969705b7f'
            : session.user.id;

        let deletedAnyOrClean = false;
        for (const table of tables) {
          try {
            const selRes = await authedFetch('/api/db', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'select', table, filters: { user_id: targetUid } }),
            });
            if (selRes.ok) {
              const selJson = await selRes.json();
              const rows: any[] = Array.isArray(selJson?.data) ? selJson.data : [];
              deletedAnyOrClean = true;
              for (const row of rows) {
                if (row?.id) {
                  await authedFetch('/api/db', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'delete', table, id: row.id }),
                  });
                }
              }
            }
          } catch {}
        }

        if (!deletedAnyOrClean) {
          throw new Error(`Não foi possível limpar os dados (${serverErrorDetail || 'erro no servidor'}).`);
        }
      }

      // 3. Limpa 100% dos caches financeiros locais no navegador
      if (typeof window !== 'undefined') {
        const keysToKeep = new Set([
          'kaxxa_theme',
          'kaxxa_access_granted',
          'kaxxa_user_cache',
          'kaxxa_trial_active',
          'kaxxa_privacy',
        ]);
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (!key) continue;
          if (key.startsWith('sb-')) continue;
          if (key.startsWith('kaxxa_user_avatar')) continue;
          if (keysToKeep.has(key)) continue;
          keysToRemove.push(key);
        }
        keysToRemove.forEach((k) => localStorage.removeItem(k));
        window.dispatchEvent(new Event('kaxxa_refresh_data'));
        setDeleteConfirmText('');
        setIsDeleteModalOpen(false);
        window.location.href = '/dashboard';
        return;
      }

      setSuccessMsg('Todos os seus dados financeiros foram excluídos com sucesso!');
      setDeleteConfirmText('');
      setIsDeleteModalOpen(false);
      router.push('/dashboard');
      router.refresh();
    } catch (err: any) {
      console.error('Erro ao excluir dados do usuário:', err);
      setErrorMsg(err?.message || 'Erro ao excluir dados.');
    } finally {
      setIsDeletingData(false);
    }
  };

  // --- ASSINATURA HANDLERS ---
  const handleCancelRecurring = async () => {
    setIsSubmitting(true);
    resetMessages();

    try {
      if (userId) {
        await supabase
          .from('subscriptions')
          .update({ 
            status: 'CANCELED',
            updated_at: new Date().toISOString()
          })
          .eq('user_id', userId);

        setSubscription(prev => prev ? { ...prev, status: 'CANCELED' } : null);
        setSuccessMsg('Renovação automática cancelada. Seu acesso permanecerá ativo até o fim do ciclo atual.');
        setIsCancelModalOpen(false);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao cancelar renovação.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const getDaysSinceCreated = () => {
    if (!subscription) return 999;
    if (!subscription.created_at) return 1;
    const created = new Date(subscription.created_at).getTime();
    if (isNaN(created)) return 1;
    const now = Date.now();
    return Math.max(0, Math.floor((now - created) / (1000 * 60 * 60 * 24)));
  };
  const isWithin7Days = getDaysSinceCreated() <= 7;

  const handleRequestRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isWithin7Days) {
      setErrorMsg('O prazo de garantia de 7 dias expirou para esta assinatura.');
      setIsRefundModalOpen(false);
      return;
    }
    setIsSubmitting(true);
    resetMessages();

    try {
      const res = await fetch('/api/subscriptions/refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: refundReason,
          pixKey: refundPixKey
        })
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erro ao registrar solicitação de reembolso.');
      }

      setSubscription(prev => prev ? { ...prev, status: 'CANCELED' } : null);
      setSuccessMsg('Solicitação de cancelamento e estorno registrada! O reembolso será processado em até 24h úteis.');
      setIsRefundModalOpen(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao solicitar reembolso.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isTrialAccount =
    subscription?.status === 'TRIAL' || (subscription?.amount === 0 && !isAdminEmail(userEmail));

  return (
    <div className="w-full space-y-4 pb-12">
      {/* Barra Compacta Base 01 v3 com Seletor Segmentado */}
      <header className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--kaxxa-muted)]">
            Gerencie seus dados pessoais, foto de perfil, assinatura e segurança da conta.
          </p>
          <button
            type="button"
            onClick={async () => {
              await performGlobalSignOut();
              window.location.replace('/login');
            }}
            className="sm:hidden shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-300 text-[13px] font-semibold"
          >
            <LogOut size={15} /> Sair
          </button>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
        <button
          type="button"
          onClick={async () => {
            await performGlobalSignOut();
            window.location.replace('/login');
          }}
          className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-300 text-[13px] font-semibold hover:bg-rose-500/20"
        >
          <LogOut size={15} /> Sair da conta
        </button>
        <div className="kaxxa-v3-seg">
          <button
            type="button"
            onClick={() => handleSelectTab('PERFIL')}
            className={`kaxxa-v3-seg-btn inline-flex items-center gap-1.5 ${
              activeTab === 'PERFIL' ? 'kaxxa-v3-seg-btn-active' : ''
            }`}
          >
            <User size={13} />
            <span>Meu perfil</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('ASSINATURA')}
            className={`kaxxa-v3-seg-btn inline-flex items-center gap-1.5 ${
              activeTab === 'ASSINATURA' ? 'kaxxa-v3-seg-btn-active' : ''
            }`}
          >
            <ShieldCheck size={13} />
            <span>Assinatura</span>
          </button>
        </div>
        </div>
      </header>

      {/* =========================================================================
          ABA 1: MEU PERFIL (GRID EXECUTIVO EM 2 COLUNAS BASE 01 v3)
      ========================================================================= */}
      {activeTab === 'PERFIL' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 kaxxa-reveal">
          {/* Coluna Esquerda (4 cols): Card de Identidade Base 01 v3 + Zona de Perigo */}
          <div className="lg:col-span-4 space-y-4">
            <div className="kaxxa-card p-6 flex flex-col items-center text-center gap-3.5">
              <div className="relative group">
                <div className="w-24 h-24 rounded-full overflow-hidden bg-gradient-to-br from-[#0F6E4A] to-[#22C55E] text-white flex items-center justify-center font-medium text-2xl ring-4 ring-[var(--kaxxa-surface-muted)] shadow-sm">
                  {userAvatar ? (
                    <img src={userAvatar} alt="Avatar" className="w-full h-full object-cover" />
                  ) : (
                    <span>{userName ? userName[0].toUpperCase() : userEmail ? userEmail[0].toUpperCase() : 'K'}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute inset-0 bg-black/50 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Alterar foto"
                >
                  <Camera size={20} />
                </button>
              </div>

              <div className="space-y-0.5 min-w-0 w-full">
                <h2 className="text-base font-medium text-[var(--kaxxa-ink)] truncate">{userName || 'Usuário Kaxxa'}</h2>
                <p className="text-xs text-[var(--kaxxa-muted)] truncate">{userEmail}</p>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-[8px] ${
                  isAdmin
                    ? 'kaxxa-accent-bg-soft'
                    : isTrialAccount
                      ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                      : 'kaxxa-accent-bg-soft'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                {isAdmin ? 'Admin Master' : isTrialAccount ? 'Período teste' : 'Acesso Pro'}
              </span>

              <div className="flex items-center gap-2 pt-1.5 w-full">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 py-2 px-3 rounded-[10px] bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border-strong)] hover:border-[var(--kaxxa-accent)] text-[var(--kaxxa-ink)] text-xs font-medium transition-colors"
                >
                  Alterar foto
                </button>
                {userAvatar && (
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    className="py-2 px-3 rounded-[10px] bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-medium transition-colors"
                  >
                    Remover
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[var(--kaxxa-muted)]">PNG, JPG ou GIF até 5MB.</p>
              <input
                type="file"
                ref={fileInputRef}
                accept="image/*"
                onChange={handleAvatarUpload}
                className="hidden"
              />
            </div>

            {/* Zona de Perigo Isolada */}
            <div className="kaxxa-card p-5 space-y-3 border border-rose-500/20">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                  <AlertTriangle size={15} />
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-[var(--kaxxa-ink)]">Zona de perigo</h3>
                  <p className="text-[11px] text-[var(--kaxxa-muted)]">Ação irreversível</p>
                </div>
              </div>
              <p className="text-xs text-[var(--kaxxa-muted)] leading-relaxed">
                Apaga permanentemente todas as suas contas bancárias, cartões, lançamentos, dívidas e investimentos.
              </p>
              <button
                type="button"
                onClick={() => {
                  setDeleteConfirmText('');
                  setErrorMsg('');
                  setIsDeleteModalOpen(true);
                }}
                className="w-full py-2.5 px-4 rounded-full bg-rose-500/10 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white text-xs font-semibold transition-all flex items-center justify-center gap-1.5"
              >
                <AlertTriangle size={13} />
                <span>Excluir meus dados permanentemente</span>
              </button>
            </div>
          </div>

          {/* Coluna Direita (8 cols): Formulário Dados Pessoais */}
          <div className="lg:col-span-8">
            <div className="kaxxa-card p-6 sm:p-8 space-y-6">
              <div className="border-b border-[var(--kaxxa-border)] pb-4">
                <h2 className="text-base font-semibold text-[var(--kaxxa-ink)]">Informações pessoais</h2>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-0.5">
                  Mantenha seu nome e telefone atualizados para sua conta e notificações.
                </p>
              </div>

              <Alerts error={errorMsg} success={successMsg} />

              <form onSubmit={handleSaveProfile} className="space-y-5">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-[var(--kaxxa-muted)]">E-mail da conta</label>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full kaxxa-accent-bg-soft">
                      <Check size={11} /> Verificado
                    </span>
                  </div>
                  <input
                    type="email"
                    readOnly
                    value={userEmail}
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-muted)] cursor-not-allowed select-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Nome completo</label>
                    <input
                      type="text"
                      required
                      value={userName}
                      onChange={e => setUserName(e.target.value)}
                      placeholder="Seu nome completo"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                      Telefone / WhatsApp
                    </label>
                    <input
                      type="tel"
                      value={userPhone}
                      onChange={e => setUserPhone(e.target.value)}
                      placeholder="(DDD) 99999-9999"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] transition-colors"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-[var(--kaxxa-border)] flex justify-end">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-6 py-2.5 rounded-full text-xs font-semibold kaxxa-btn-primary shadow-sm disabled:opacity-50"
                  >
                    {isSubmitting ? 'Salvando...' : 'Salvar alterações'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          ABA 2: ASSINATURA (HERO CARD + CARDS DE DETALHES)
      ========================================================================= */}
      {activeTab === 'ASSINATURA' && (
        <div className="space-y-5 kaxxa-reveal">
          <Alerts error={errorMsg} success={successMsg} />

          {loadingSub ? (
            <div className="kaxxa-card p-8 flex items-center gap-3 text-xs text-[var(--kaxxa-muted)]">
              <div className="w-4 h-4 rounded-full border-2 border-[var(--kaxxa-border)] border-t-[var(--kaxxa-accent)] animate-spin" />
              <span>Carregando detalhes da sua assinatura...</span>
            </div>
          ) : isAdmin ? (
            <div className="space-y-4">
              <div className="kaxxa-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-[8px] kaxxa-accent-bg-soft">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                    Master Developer · Vitalício
                  </span>
                  <h2 className="text-xl sm:text-2xl font-light text-[var(--kaxxa-ink)] tracking-tight pt-1">{userEmail}</h2>
                  <p className="text-xs text-[var(--kaxxa-muted)]">
                    Acesso completo administrativo e de desenvolvimento ao ecossistema Kaxxa.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => router.push('/dashboard/admin')}
                  className="inline-flex items-center justify-center gap-2 px-4 h-[34px] rounded-[10px] kaxxa-btn-primary text-xs font-medium shrink-0"
                >
                  <ShieldCheck size={14} />
                  <span>Ir para Gestão</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="kaxxa-card p-5 space-y-1">
                  <span className="text-xs text-[var(--kaxxa-muted)]">Cobrança</span>
                  <p className="text-base font-medium kaxxa-accent-text">Isento permanente</p>
                </div>
                <div className="kaxxa-card p-5 space-y-1">
                  <span className="text-xs text-[var(--kaxxa-muted)]">Permissões</span>
                  <p className="text-base font-medium text-[var(--kaxxa-ink)]">Acesso total de sistema</p>
                </div>
                <div className="kaxxa-card p-5 space-y-1">
                  <span className="text-xs text-[var(--kaxxa-muted)]">Validade</span>
                  <p className="text-base font-medium text-[var(--kaxxa-ink)]">Ativo indefinidamente</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Card Principal do Plano (Base 01 v3) */}
              <div className="kaxxa-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="space-y-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-[8px] ${
                      isCreditCardRecurring
                        ? 'kaxxa-accent-bg-soft'
                        : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-current" />
                    {isCreditCardRecurring
                      ? 'Plano Pro ativo'
                      : subscription?.status === 'CANCELED'
                        ? 'Cancelamento agendado'
                        : getTrialRemainingText(subscription?.current_period_end).text}
                  </span>
                  <h2 className="text-2xl font-light text-[var(--kaxxa-ink)] tracking-tight">Kaxxa Pro</h2>
                  <p className="text-xs text-[var(--kaxxa-muted)] max-w-md">
                    Acesso completo a contas, faturas, investimentos, dívidas e acertos com terceiros.
                  </p>
                </div>

                <div className="flex flex-col sm:items-end gap-3">
                  <div className="text-left sm:text-right">
                    <span className="text-3xl font-light text-[var(--kaxxa-ink)] tabular-nums">R$ 39,90</span>
                    <span className="text-xs text-[var(--kaxxa-muted)] ml-1">/ mês</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => router.push('/planos?change_method=true')}
                      className="inline-flex items-center gap-1.5 px-3.5 h-[32px] rounded-[10px] bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border-strong)] hover:border-[var(--kaxxa-accent)] text-[var(--kaxxa-ink)] text-xs font-medium transition-colors"
                    >
                      <RefreshCw size={13} />
                      <span>Mudar método</span>
                    </button>

                    {subscription?.status === 'ACTIVE' && subscription?.payment_method === 'CREDIT_CARD' && (
                      <button
                        type="button"
                        onClick={() => setIsCancelModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 h-[32px] rounded-[10px] bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-medium transition-colors"
                      >
                        <X size={13} />
                        <span>Cancelar renovação</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 3 Cards de Detalhes da Assinatura */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="kaxxa-card p-5 space-y-2">
                  <span className="text-xs text-[var(--kaxxa-muted)] flex items-center gap-1.5">
                    <CreditCard size={13} className="kaxxa-accent-text" />
                    Forma de pagamento
                  </span>
                  <p className="text-sm font-semibold text-[var(--kaxxa-ink)]">
                    {subscription?.payment_method === 'PIX'
                      ? 'PIX (Mensal avulso)'
                      : 'Cartão de crédito (Recorrente)'}
                  </p>
                </div>

                <div className="kaxxa-card p-5 space-y-2">
                  <span className="text-xs text-[var(--kaxxa-muted)] flex items-center gap-1.5">
                    <Calendar size={13} className="kaxxa-accent-text" />
                    Próxima renovação
                  </span>
                  <p className="text-sm font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                    {subscription?.current_period_end
                      ? new Date(subscription.current_period_end).toLocaleDateString('pt-BR')
                      : 'Ativo por 30 dias'}
                  </p>
                </div>

                <div className="kaxxa-card p-5 space-y-2">
                  <span className="text-xs text-[var(--kaxxa-muted)] flex items-center gap-1.5">
                    <Sparkles size={13} className="kaxxa-accent-text" />
                    Ciclo atual
                  </span>
                  <p className="text-sm font-semibold text-[var(--kaxxa-ink)]">
                    {subscription?.status === 'CANCELED'
                      ? 'Acesso mantido até o fim do ciclo'
                      : subscription?.payment_method === 'PIX'
                        ? 'Cobrança avulsa sem renovação automática'
                        : 'Renovação automática mensal'}
                  </p>
                </div>
              </div>

              {isWithin7Days && subscription?.status === 'ACTIVE' && (
                <div className="text-center pt-2">
                  <button
                    type="button"
                    onClick={() => setIsRefundModalOpen(true)}
                    className="text-xs text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:underline transition-colors"
                  >
                    Solicitar estorno / reembolso da assinatura (garantia de 7 dias)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* --- MODAL CANCELAR RENOVAÇÃO --- */}
      {isCancelModalOpen && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 flex items-center justify-center p-4"
            onClick={() => setIsCancelModalOpen(false)}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-md rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl overflow-hidden flex flex-col max-h-[88dvh] my-auto kaxxa-reveal"
            >
              <div className="px-6 py-5 border-b border-[var(--kaxxa-border)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                    <AlertTriangle size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-[var(--kaxxa-ink)]">Cancelar renovação?</h3>
                    <p className="text-xs text-[var(--kaxxa-muted)]">Sua assinatura não será renovada no próximo ciclo</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCancelModalOpen(false)}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-6">
                <p className="text-xs text-[var(--kaxxa-muted)] leading-relaxed p-4 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                  Ao confirmar o cancelamento, você continuará com acesso completo ao Kaxxa até o final do período pago atual. Nenhuma cobrança futura será realizada.
                </p>
              </div>

              <div className="px-6 py-4 border-t border-[var(--kaxxa-border)] flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsCancelModalOpen(false)}
                  className="flex-1 py-2.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-xs font-semibold text-[var(--kaxxa-ink)] hover:opacity-85 transition-opacity"
                >
                  Manter assinatura
                </button>
                <button
                  type="button"
                  onClick={handleCancelRecurring}
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
                >
                  {isSubmitting ? 'Cancelando...' : 'Confirmar cancelamento'}
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {/* --- MODAL REEMBOLSO --- */}
      {isRefundModalOpen && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 flex items-center justify-center p-4"
            onClick={() => setIsRefundModalOpen(false)}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-md rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl overflow-hidden flex flex-col max-h-[88dvh] my-auto kaxxa-reveal"
            >
              <div className="px-6 py-5 border-b border-[var(--kaxxa-border)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
                    <ShieldCheck size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-[var(--kaxxa-ink)]">Solicitar estorno</h3>
                    <p className="text-xs text-[var(--kaxxa-muted)]">Garantia incondicional de 7 dias</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRefundModalOpen(false)}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleRequestRefund} className="flex flex-col flex-1 min-h-0">
                <div className="p-6 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                      Motivo da solicitação
                    </label>
                    <textarea
                      required
                      value={refundReason}
                      onChange={e => setRefundReason(e.target.value)}
                      placeholder="Conte-nos brevemente o motivo..."
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] p-3.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)] resize-none h-24"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                      Chave PIX para estorno
                    </label>
                    <input
                      type="text"
                      required
                      value={refundPixKey}
                      onChange={e => setRefundPixKey(e.target.value)}
                      placeholder="CPF, e-mail, telefone ou chave aleatória"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-[var(--kaxxa-border)] flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsRefundModalOpen(false)}
                    className="flex-1 py-2.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-xs font-semibold text-[var(--kaxxa-ink)] hover:opacity-85 transition-opacity"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 py-2.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
                  >
                    {isSubmitting ? 'Enviando...' : 'Enviar solicitação'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </PortalModal>
      )}

      {/* --- MODAL EXCLUSÃO DEFINITIVA DE DADOS --- */}
      {isDeleteModalOpen && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 flex items-center justify-center p-4"
            onClick={() => setIsDeleteModalOpen(false)}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-md rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl overflow-hidden flex flex-col max-h-[88dvh] my-auto kaxxa-reveal"
            >
              <div className="px-6 py-5 border-b border-[var(--kaxxa-border)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                    <AlertTriangle size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-[var(--kaxxa-ink)]">Excluir todos os dados</h3>
                    <p className="text-xs text-[var(--kaxxa-muted)]">Ação permanente e irreversível</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDeleteModalOpen(false)}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-6 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
                <p className="p-4 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-medium leading-relaxed">
                  Todos os seus lançamentos, contas bancárias, cartões, dívidas, terceiros e investimentos serão apagados permanentemente do Kaxxa.
                </p>

                <div className="space-y-2">
                  <label className="block text-xs text-[var(--kaxxa-muted)]">
                    Digite <strong className="text-rose-600 dark:text-rose-400">CONFIRMAR</strong> para continuar:
                  </label>
                  <input
                    type="text"
                    value={deleteConfirmText}
                    onChange={e => setDeleteConfirmText(e.target.value.toUpperCase())}
                    placeholder="CONFIRMAR"
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] focus:border-rose-500 px-4 py-3 text-sm font-semibold text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] outline-none uppercase"
                  />
                </div>

                {errorMsg && (
                  <div className="p-3.5 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-medium">
                    {errorMsg}
                  </div>
                )}
              </div>

              <div className="px-6 py-4 border-t border-[var(--kaxxa-border)] flex gap-2.5">
                <button
                  type="button"
                  disabled={isDeletingData}
                  onClick={() => setIsDeleteModalOpen(false)}
                  className="flex-1 py-2.5 px-4 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] text-xs font-semibold hover:opacity-85 transition-opacity disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deleteConfirmText.trim().toUpperCase() !== 'CONFIRMAR' || isDeletingData}
                  onClick={handleDeleteAllUserData}
                  className="flex-1 py-2.5 px-4 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-semibold transition-all shadow-sm flex items-center justify-center gap-2"
                >
                  {isDeletingData ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Excluindo...</span>
                    </>
                  ) : (
                    <span>Excluir definitivamente</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {/* --- MODAL AJUSTAR / CORTAR FOTO DE PERFIL --- */}
      {isCropModalOpen && cropImageSrc && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 flex items-center justify-center p-4"
            onClick={() => {
              setIsCropModalOpen(false);
              setCropImageSrc(null);
            }}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-sm rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl overflow-hidden flex flex-col max-h-[88dvh] my-auto kaxxa-reveal"
            >
              <div className="px-6 py-5 border-b border-[var(--kaxxa-border)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0">
                    <Crop size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Ajustar foto de perfil</h3>
                    <p className="text-[11px] text-[var(--kaxxa-muted)]">Arraste ou use o zoom para enquadrar</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsCropModalOpen(false);
                    setCropImageSrc(null);
                  }}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-6 space-y-5">
                <div
                  className="relative w-[240px] h-[240px] mx-auto rounded-3xl overflow-hidden bg-[#0D1613] border-2 border-[var(--kaxxa-accent)] cursor-grab active:cursor-grabbing select-none"
                  onMouseDown={e => {
                    setIsDraggingCrop(true);
                    setDragStartPos({ x: e.clientX - cropOffset.x, y: e.clientY - cropOffset.y });
                  }}
                  onMouseMove={e => {
                    if (!isDraggingCrop) return;
                    setCropOffset({
                      x: e.clientX - dragStartPos.x,
                      y: e.clientY - dragStartPos.y,
                    });
                  }}
                  onMouseUp={() => setIsDraggingCrop(false)}
                  onMouseLeave={() => setIsDraggingCrop(false)}
                  onTouchStart={e => {
                    if (e.touches.length === 1) {
                      setIsDraggingCrop(true);
                      setDragStartPos({
                        x: e.touches[0].clientX - cropOffset.x,
                        y: e.touches[0].clientY - cropOffset.y,
                      });
                    }
                  }}
                  onTouchMove={e => {
                    if (!isDraggingCrop || e.touches.length !== 1) return;
                    setCropOffset({
                      x: e.touches[0].clientX - dragStartPos.x,
                      y: e.touches[0].clientY - dragStartPos.y,
                    });
                  }}
                  onTouchEnd={() => setIsDraggingCrop(false)}
                >
                  <div
                    className="absolute inset-0 flex items-center justify-center pointer-events-none"
                    style={{
                      transform: `translate(${cropOffset.x}px, ${cropOffset.y}px) scale(${cropScale})`,
                      transition: isDraggingCrop ? 'none' : 'transform 0.1s ease-out',
                    }}
                  >
                    <img
                      ref={cropImageRef}
                      src={cropImageSrc}
                      alt="Crop Preview"
                      className="max-w-full max-h-full object-contain pointer-events-none"
                    />
                  </div>
                  <div className="absolute inset-0 border-2 border-white/70 rounded-3xl pointer-events-none" />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-[var(--kaxxa-muted)]">
                    <span className="flex items-center gap-1">
                      <ZoomOut size={13} /> Zoom
                    </span>
                    <span className="tabular-nums">{cropScale.toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min="0.8"
                    max="3"
                    step="0.05"
                    value={cropScale}
                    onChange={e => setCropScale(parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-[var(--kaxxa-surface-muted)] rounded-lg appearance-none cursor-pointer accent-[#0F6E4A]"
                  />
                </div>
              </div>

              <div className="px-6 py-4 border-t border-[var(--kaxxa-border)] flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsCropModalOpen(false);
                    setCropImageSrc(null);
                  }}
                  className="flex-1 py-2.5 px-4 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] text-xs font-semibold hover:opacity-85 transition-opacity"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCrop}
                  className="flex-1 py-2.5 px-4 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm"
                >
                  Salvar foto
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}

function Alerts({ error, success }: { error?: string; success?: string }) {
  if (!error && !success) return null;
  return (
    <div className="space-y-2">
      {error && (
        <div className="p-3.5 bg-rose-500/10 rounded-2xl flex items-center gap-2 text-rose-600 dark:text-rose-400 text-xs font-medium">
          <AlertCircle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="p-3.5 kaxxa-accent-bg-soft rounded-2xl flex items-center gap-2 text-xs font-medium">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{success}</span>
        </div>
      )}
    </div>
  );
}

export default function MinhaContaPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 flex items-center justify-center">
          <div className="w-6 h-6 rounded-full border-2 border-[var(--kaxxa-border)] border-t-[var(--kaxxa-accent)] animate-spin" />
        </div>
      }
    >
      <MinhaContaContent />
    </Suspense>
  );
}

