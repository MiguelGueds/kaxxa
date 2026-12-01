'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { PrivacyProvider, usePrivacy } from '@/app/contexts/PrivacyContext';
import { supabase, performGlobalSignOut } from '@/lib/supabase';
import {
  Search,
  ChevronDown,
  ChevronRight,
  Menu,
  LayoutDashboard,
  Wallet,
  TrendingUp,
  CreditCard,
  Landmark,
  Settings,
  LogOut,
  Users,
  Eye,
  EyeOff,
  ShieldCheck,
  Ticket,
  UserCircle2,
  Tag,
  Sun,
  Moon,
  Plus,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Target,
  Image as ImageIcon,
  Volume2,
  VolumeX,
} from 'lucide-react';

import { useTheme } from '@/app/contexts/ThemeContext';
import { KaxxaLogo, KaxxaKLogo } from '@/app/components/KaxxaLogo';
import { subscriptionService, getTrialRemainingText } from '@/lib/services/subscription';
import { userProfileService } from '@/lib/services/userProfile';
import { syncCloudBidirectional, pullAllCloudDataToLocal } from '@/lib/services/cloudSync';
import { isAdminEmail } from '@/lib/admin';
import { CommandPalette } from '@/app/components/CommandPalette';
import {
  isSoundEnabled,
  setSoundEnabled,
  playClickSound,
  playPopSound,
  playSuccessSound,
} from '@/lib/utils/sound';

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const { isConcealed, togglePrivacy } = usePrivacy();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = localStorage.getItem('kaxxa_sidebar_collapsed');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const toggleSidebar = () => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem('kaxxa_sidebar_collapsed', next ? '1' : '0');
      } catch {}
      return next;
    });
  };
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isQuickCreateOpen, setIsQuickCreateOpen] = useState(false);
  const [soundOn, setSoundOn] = useState<boolean>(true);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  useEffect(() => {
    setSoundOn(isSoundEnabled());
  }, []);

  // Som tátil + ondulação esmeralda suave em cada clique de botão/link do sistema
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest('button, a, [role="button"]');
      if (!interactive) return;

      playClickSound();

      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const ripple = document.createElement('span');
        ripple.className = 'kaxxa-click-ripple';
        ripple.style.left = `${e.clientX}px`;
        ripple.style.top = `${e.clientY}px`;
        document.body.appendChild(ripple);
        window.setTimeout(() => ripple.remove(), 440);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) playSuccessSound();
  };
  const [userInfo, setUserInfo] = useState<{ name: string; email: string; avatar: string | null }>({
    name: 'Minha Conta',
    email: '',
    avatar: null,
  });

  useEffect(() => {
    const resolveAvatar = (userId?: string, metadataUrl?: string | null): string | null => {
      if (typeof window === 'undefined') return metadataUrl || null;
      const global = localStorage.getItem('kaxxa_user_avatar');
      if (global && global !== 'none') return global;
      if (userId) {
        const byId = localStorage.getItem(`kaxxa_user_avatar_${userId}`);
        if (byId && byId !== 'none') return byId;
      }
      if (global === 'none') return null;
      return metadataUrl || null;
    };

    const handleAvatarUpdate = (e: any) => {
      setUserInfo(prev => ({ ...prev, avatar: e.detail ?? null }));
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key && e.key.startsWith('kaxxa_user_avatar')) {
        const val = e.newValue;
        setUserInfo(prev => ({ ...prev, avatar: !val || val === 'none' ? null : val }));
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('kaxxa_avatar_updated', handleAvatarUpdate);
      window.addEventListener('storage', handleStorageChange);
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        const initialAvatar = resolveAvatar(session.user.id, session.user.user_metadata?.avatar_url);
        setUserInfo({
          name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'Minha Conta',
          email: session.user.email || '',
          avatar: initialAvatar,
        });

        userProfileService.getProfile(session.user.id).then(profile => {
          if (profile) {
            if (profile.avatar !== undefined) {
              setUserInfo(prev => ({ ...prev, avatar: profile.avatar || null }));
            }
            if (profile.name) {
              setUserInfo(prev => ({ ...prev, name: profile.name! }));
            }
          }
        });
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        const initialAvatar = resolveAvatar(session.user.id, session.user.user_metadata?.avatar_url);
        setUserInfo({
          name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'Minha Conta',
          email: session.user.email || '',
          avatar: initialAvatar,
        });

        userProfileService.getProfile(session.user.id).then(profile => {
          if (profile) {
            if (profile.avatar !== undefined) {
              setUserInfo(prev => ({ ...prev, avatar: profile.avatar || null }));
            }
            if (profile.name) {
              setUserInfo(prev => ({ ...prev, name: profile.name! }));
            }
          }
        });
      }
    });

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('kaxxa_avatar_updated', handleAvatarUpdate);
        window.removeEventListener('storage', handleStorageChange);
      }
      subscription?.unsubscribe();
    };
  }, []);

  const [accessGranted, setAccessGranted] = useState<boolean | null>(null);
  const [subInfo, setSubInfo] = useState<{ isRecurringPro: boolean; daysRemaining: number; periodEnd?: string }>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem('kaxxa_sub_info_cache');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && typeof parsed.daysRemaining === 'number') {
            return parsed;
          }
        }
      } catch {}
    }
    return {
      isRecurringPro: false,
      daysRemaining: 0,
    };
  });

  useEffect(() => {
    let isMounted = true;

    if (typeof window !== 'undefined' && localStorage.getItem('kaxxa_access_granted') === 'true') {
      setAccessGranted(true);
    }

    if (isAdminEmail(userInfo.email)) {
      setAccessGranted(true);
      setSubInfo(prev => ({ ...prev, isRecurringPro: true }));
      return;
    }

    if (typeof window !== 'undefined') {
      try {
        const localTrial = localStorage.getItem('kaxxa_trial_active');
        if (localTrial) {
          const parsed = JSON.parse(localTrial);
          const endsAt = parsed.endsAt || parsed.subscription?.current_period_end;
          if (endsAt && new Date(endsAt).getTime() <= Date.now()) {
            localStorage.removeItem('kaxxa_trial_active');
            localStorage.removeItem('kaxxa_access_granted');
            setAccessGranted(false);
            router.replace('/planos?expired=trial');
            return;
          }
        }
      } catch {}
    }

    async function checkSubscription() {
      try {
        const { granted, subscription, expiredReason } = await subscriptionService.isAccessGranted();
        if (!granted && !isAdminEmail(userInfo.email)) {
          if (isMounted) setAccessGranted(false);
          if (typeof window !== 'undefined') {
            localStorage.removeItem('kaxxa_access_granted');
          }
          if (expiredReason === 'TRIAL_EXPIRED') {
            router.replace('/planos?expired=trial');
          } else {
            router.replace('/planos');
          }
          return;
        }
        if (subscription) {
          const isCreditCardPro =
            subscription.payment_method === 'CREDIT_CARD' &&
            subscription.status === 'ACTIVE' &&
            (subscription.amount || 0) > 0;
          let remaining = 0;
          if (subscription.current_period_end) {
            const end = new Date(subscription.current_period_end).getTime();
            remaining = Math.max(0, Math.ceil((end - Date.now()) / (1000 * 60 * 60 * 24)));
          }
          if (isMounted) {
            const nextSub = {
              isRecurringPro: isCreditCardPro || isAdminEmail(userInfo.email),
              daysRemaining: remaining,
              periodEnd: subscription.current_period_end,
            };
            setSubInfo(nextSub);
            if (typeof window !== 'undefined') {
              try {
                localStorage.setItem('kaxxa_sub_info_cache', JSON.stringify(nextSub));
              } catch {}
            }
          }
        }
        if (isMounted) {
          setAccessGranted(true);
          if (typeof window !== 'undefined') {
            localStorage.setItem('kaxxa_access_granted', 'true');
          }
        }
      } catch (err) {
        console.error('Erro ao verificar permissão:', err);
        if (!isAdminEmail(userInfo.email)) {
          if (isMounted) setAccessGranted(false);
          router.replace('/planos');
        } else if (isMounted) {
          setAccessGranted(true);
          if (typeof window !== 'undefined') {
            localStorage.setItem('kaxxa_access_granted', 'true');
          }
        }
      }
    }
    checkSubscription();

    return () => {
      isMounted = false;
    };
  }, [userInfo.email, router]);

  useEffect(() => {
    setIsUserMenuOpen(false);
    setIsMoreMenuOpen(false);
    setIsQuickCreateOpen(false);
    setMobileMenuOpen(false);
  }, [pathname, searchParams]);

  // Sincronização em tempo real (nuvem = fonte única de verdade) ao abrir, ao voltar para a aba/app e a cada 20s enquanto visível
  useEffect(() => {
    if (accessGranted !== true) return;

    pullAllCloudDataToLocal(true);

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        pullAllCloudDataToLocal(true);
      }
    };
    const handleFocus = () => {
      pullAllCloudDataToLocal(false);
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        pullAllCloudDataToLocal(false);
      }
    }, 20_000);

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleFocus);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleFocus);
    };
  }, [accessGranted]);

  const isAdmin = isAdminEmail(userInfo.email);

  const primaryNavItems = [
    { href: '/dashboard', icon: LayoutDashboard, label: 'Visão Geral' },
    { href: '/dashboard/transacoes', icon: Wallet, label: 'Extrato' },
    { href: '/dashboard/investimentos', icon: TrendingUp, label: 'Investimentos' },
    { href: '/dashboard/cartoes', icon: CreditCard, label: 'Faturas' },
    { href: '/dashboard/terceiros', icon: Users, label: 'Terceiros' },
    { href: '/dashboard/dividas', icon: Landmark, label: 'Dívidas' },
    { href: '/dashboard/metas', icon: Target, label: 'Metas' },
  ];

  const settingsNavItems = [
    { href: '/dashboard/configuracoes?tab=contas', icon: Landmark, label: 'Contas bancárias' },
    { href: '/dashboard/configuracoes?tab=cartoes', icon: CreditCard, label: 'Cartões' },
    { href: '/dashboard/configuracoes?tab=categorias', icon: Tag, label: 'Categorias' },
    { href: '/dashboard/configuracoes?tab=terceiros', icon: Users, label: 'Pessoas' },
  ];

  const adminNavItems = isAdmin
    ? [
        { href: '/dashboard/admin', icon: ShieldCheck, label: 'Gestão de Usuários', badge: 'Admin' },
        { href: '/dashboard/admin/cupons', icon: Ticket, label: 'Cupons de Desconto' },
        { href: '/dashboard/admin/logos', icon: ImageIcon, label: 'Logos de Bancos' },
      ]
    : [];

  const isItemActive = (href: string) => {
    const [targetPath, targetQuery] = href.split('?');
    if (targetPath !== pathname) return false;

    if (pathname === '/dashboard/configuracoes') {
      const activeTab = searchParams.get('tab')?.toLowerCase() || 'contas';
      const targetTab = targetQuery ? new URLSearchParams(targetQuery).get('tab')?.toLowerCase() : 'contas';
      return activeTab === targetTab;
    }

    if (targetQuery) {
      return searchParams.toString() === targetQuery;
    }

    return true;
  };

  const isSettingsOrAdminActive = pathname === '/dashboard/configuracoes' || pathname?.startsWith('/dashboard/admin');

  if (accessGranted !== true) {
    return (
      <div className="fixed inset-0 z-50 bg-luxury-atmosphere flex flex-col items-center justify-center gap-5">
        <KaxxaLogo size={42} animated accentPulse />
        <div className="w-36 h-[2px] rounded-full bg-[var(--kaxxa-border)] overflow-hidden">
          <div className="h-full w-1/2 bg-gradient-to-r from-transparent via-[#10B981] to-[#34D399] kaxxa-shimmer-x" />
        </div>
        <span className="text-[11.5px] font-medium text-[var(--kaxxa-muted)]">
          Preparando seu painel...
        </span>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen w-full bg-[var(--kaxxa-canvas)] flex flex-col font-sans text-[var(--kaxxa-ink)] selection:bg-[var(--kaxxa-accent)] selection:text-white overflow-x-clip">
      {/* =========================================================================
          1. TOPBAR MINIMALISTA (NAV D — MARCA À ESQUERDA + BUSCA & AJUSTES À DIREITA)
      ========================================================================= */}
      <header className="sticky top-0 z-30 w-full px-4 sm:px-6 lg:px-8 h-14 border-b border-[var(--kaxxa-border)] bg-[var(--kaxxa-canvas)] flex items-center">
        <div className="w-full max-w-[1380px] mx-auto flex items-center justify-between gap-3">
          {/* ESQUERDA: Logo Kaxxa */}
          <Link
            href="/dashboard"
            className="flex items-center shrink-0 transition-opacity hover:opacity-85"
            title="kaxxa"
          >
            <KaxxaLogo size={22} accentPulse={false} />
          </Link>

          {/* DIREITA: Busca + Ajustes Dropdown + Tema + Privacidade + Avatar */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsCommandPaletteOpen(true)}
              className="hidden sm:flex items-center gap-2 w-52 lg:w-64 px-3.5 py-1.5 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] text-xs text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
              title="Buscar no Kaxxa"
            >
              <Search size={13} strokeWidth={1.6} />
              <span>Buscar no Kaxxa...</span>
            </button>

            <button
              type="button"
              onClick={() => setIsCommandPaletteOpen(true)}
              className="sm:hidden w-9 h-9 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] flex items-center justify-center text-[var(--kaxxa-ink)]"
              title="Pesquisar"
            >
              <Search size={15} />
            </button>

            {/* Dropdown Ajustes / Organização */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsMoreMenuOpen(prev => !prev);
                  setIsUserMenuOpen(false);
                }}
                className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors ${
                  isSettingsOrAdminActive
                    ? 'bg-[var(--kaxxa-dark)] text-white border-transparent'
                    : 'bg-[var(--kaxxa-surface)] border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                }`}
                title="Ajustes e Organização"
              >
                <Settings size={15} strokeWidth={1.7} />
              </button>

              {isMoreMenuOpen && (
                <div
                  className="absolute right-0 top-full mt-2 w-56 rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-xl p-1.5 z-50"
                  onMouseLeave={() => setIsMoreMenuOpen(false)}
                >
                  <span className="px-2.5 py-1 block text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--kaxxa-muted)]">
                    Organização
                  </span>
                  {settingsNavItems.map(sub => {
                    const active = isItemActive(sub.href);
                    return (
                      <Link
                        key={sub.href}
                        href={sub.href}
                        onClick={() => setIsMoreMenuOpen(false)}
                        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs transition-colors ${
                          active
                            ? 'kaxxa-accent-bg-soft font-medium'
                            : 'text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]'
                        }`}
                      >
                        <sub.icon size={14} className={active ? 'kaxxa-accent-text' : 'text-[var(--kaxxa-muted)]'} />
                        <span>{sub.label}</span>
                      </Link>
                    );
                  })}
                  {adminNavItems.length > 0 && (
                    <div className="mt-1 pt-1 border-t border-[var(--kaxxa-border)]">
                      <span className="px-2.5 py-1 block text-[10px] font-medium uppercase tracking-[0.12em] kaxxa-accent-text">
                        Administração
                      </span>
                      {adminNavItems.map(adm => (
                        <Link
                          key={adm.href}
                          href={adm.href}
                          onClick={() => setIsMoreMenuOpen(false)}
                          className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]"
                        >
                          <adm.icon size={14} className="kaxxa-accent-text" />
                          <span>{adm.label}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Botão Som Circular */}
            <button
              type="button"
              onClick={handleToggleSound}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                soundOn
                  ? 'kaxxa-pill-bar text-[var(--kaxxa-ink)] hover:scale-105'
                  : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]'
              }`}
              title={soundOn ? 'Desativar sons de clique' : 'Ativar sons de clique'}
              aria-label={soundOn ? 'Desativar sons' : 'Ativar sons'}
            >
              {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>

            {/* Botão Tema Circular */}
            <button
              type="button"
              onClick={toggleTheme}
              className="kaxxa-pill-bar w-9 h-9 rounded-full flex items-center justify-center text-[var(--kaxxa-ink)] hover:scale-105 transition-transform active:scale-95"
              title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
              aria-label={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
            >
              {theme === 'dark' ? (
                <Sun size={15} className="text-amber-400" />
              ) : (
                <Moon size={15} />
              )}
            </button>

            {/* Botão Privacidade Circular */}
            <button
              type="button"
              onClick={togglePrivacy}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                isConcealed
                  ? 'bg-[var(--kaxxa-dark)] text-white shadow-sm'
                  : 'kaxxa-pill-bar text-[var(--kaxxa-ink)] hover:scale-105'
              }`}
              title={isConcealed ? 'Mostrar valores' : 'Ocultar valores'}
              aria-label={isConcealed ? 'Mostrar valores' : 'Ocultar valores'}
            >
              {isConcealed ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>

            {/* Avatar Circular com Dropdown da Conta */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsUserMenuOpen(prev => !prev);
                  setIsMoreMenuOpen(false);
                }}
                className="w-9 h-9 rounded-full overflow-hidden bg-[var(--kaxxa-dark)] text-white flex items-center justify-center text-xs font-semibold shadow-sm hover:ring-2 hover:ring-[var(--kaxxa-accent)]/35 transition-all active:scale-95"
                title={userInfo.name}
              >
                {userInfo.avatar ? (
                  <img src={userInfo.avatar} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  <span>{userInfo.name.slice(0, 2).toUpperCase()}</span>
                )}
              </button>

              {isUserMenuOpen && (
                <div
                  className="absolute right-0 top-full mt-2.5 w-64 rounded-[22px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-xl p-2 z-50 kaxxa-reveal"
                  onMouseLeave={() => setIsUserMenuOpen(false)}
                >
                  <div className="px-3 py-2.5 border-b border-[var(--kaxxa-border)] mb-1">
                    <p className="text-xs font-semibold text-[var(--kaxxa-ink)] truncate">{userInfo.name}</p>
                    <p className="text-[11px] text-[var(--kaxxa-muted)] truncate">{userInfo.email}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold kaxxa-accent-bg-soft">
                        {isAdmin ? 'Admin Master' : subInfo.isRecurringPro ? 'Plano Pro' : getTrialRemainingText(subInfo.periodEnd).text}
                      </span>
                      <Link
                        href="/dashboard/minha-conta?tab=assinatura"
                        onClick={() => setIsUserMenuOpen(false)}
                        className="text-[11px] font-medium kaxxa-accent-text hover:underline"
                      >
                        Assinatura
                      </Link>
                    </div>
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <Link
                      href="/dashboard/minha-conta"
                      onClick={() => setIsUserMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors font-medium"
                    >
                      <UserCircle2 size={14} className="kaxxa-accent-text" />
                      <span>Minha Conta</span>
                    </Link>

                    {isAdmin && (
                      <>
                        <Link
                          href="/dashboard/admin"
                          onClick={() => setIsUserMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors font-medium"
                        >
                          <ShieldCheck size={14} className="kaxxa-accent-text" />
                          <span>Gestão de Usuários</span>
                        </Link>
                        <Link
                          href="/dashboard/admin/cupons"
                          onClick={() => setIsUserMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors font-medium"
                        >
                          <Ticket size={14} className="kaxxa-accent-text" />
                          <span>Cupons de Desconto</span>
                        </Link>
                      </>
                    )}

                    <div className="my-1 border-t border-[var(--kaxxa-border)]" />

                    <button
                      type="button"
                      onClick={async e => {
                        e.preventDefault();
                        await performGlobalSignOut();
                        router.push('/login');
                      }}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors w-full text-left font-medium"
                    >
                      <LogOut size={14} />
                      <span>Sair da Conta</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Menu Hambúrguer Mobile */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden kaxxa-pill-bar w-9 h-9 rounded-full flex items-center justify-center text-[var(--kaxxa-ink)]"
              aria-label="Abrir menu"
            >
              <Menu size={16} />
            </button>
          </div>
        </div>
      </header>

      {/* =========================================================================
          2. CONTEÚDO PRINCIPAL (ESPAÇAMENTO LATERAL PARA DOCK ESQUERDO NO DESKTOP)
      ========================================================================= */}
      <main className="relative z-10 flex-1 w-full pb-24 lg:pb-12 lg:pl-[76px]">
        <div
          key={pathname}
          className="dashboard-content w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5"
        >
          {children}
        </div>
      </main>

      {/* =========================================================================
          3. DOCK SUSPENSO OBSIDIAN (LATERAL ESQUERDA NO DESKTOP COM TOOLTIP HOVER / BASE NO MOBILE)
      ========================================================================= */}
      <nav
        aria-label="Navegação principal"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-24px)] lg:bottom-auto lg:left-4 lg:top-1/2 lg:-translate-y-1/2 lg:translate-x-0 lg:max-w-none"
      >
        <div className="bg-[#111312] border border-white/10 shadow-[0_18px_38px_-12px_rgba(0,0,0,0.55)] rounded-full px-2 py-1.5 lg:px-1.5 lg:py-2 flex lg:flex-col items-center gap-1 lg:gap-1.5 overflow-x-auto lg:overflow-visible no-scrollbar">
          {primaryNavItems.map(item => {
            const active = isItemActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={item.label}
                className={`group relative flex items-center justify-center gap-1.5 rounded-full text-xs whitespace-nowrap transition-all shrink-0 ${
                  active
                    ? 'bg-white text-[#111312] font-semibold px-3.5 py-2 lg:w-10 lg:h-10 lg:p-0 shadow-sm'
                    : 'text-zinc-400 hover:text-white hover:bg-white/10 p-2 sm:px-2.5 sm:py-2 lg:w-10 lg:h-10 lg:p-0'
                }`}
              >
                <item.icon size={16} strokeWidth={active ? 2 : 1.65} className="shrink-0" />
                {active && <span className="lg:hidden">{item.label}</span>}

                {/* Tooltip flutuante com nome completo da página no hover (Desktop) */}
                <span className="hidden lg:flex items-center pointer-events-none absolute left-full ml-3 px-3 py-1.5 rounded-full bg-[#111312] text-white text-xs font-medium border border-white/12 shadow-xl whitespace-nowrap opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 z-50">
                  {item.label}
                </span>
              </Link>
            );
          })}

          <div className="hidden lg:block w-5 h-px bg-white/10 my-0.5" />

          <div className="relative ml-1 lg:ml-0 shrink-0">
            <button
              type="button"
              onClick={() => {
                playPopSound();
                setIsQuickCreateOpen(prev => !prev);
              }}
              aria-label="Novo lançamento"
              className={`group relative w-8 h-8 lg:w-10 lg:h-10 rounded-full text-white flex items-center justify-center transition-all duration-200 ${
                isQuickCreateOpen
                  ? 'bg-white text-[#111312] rotate-45 shadow-md'
                  : 'bg-[#10B981] hover:bg-[#0F6E4A] hover:scale-105 active:scale-95'
              }`}
            >
              <Plus size={16} strokeWidth={2.3} className={isQuickCreateOpen ? 'text-[#111312]' : 'text-white'} />
              {!isQuickCreateOpen && (
                <span className="hidden lg:flex items-center pointer-events-none absolute left-full ml-3 px-3 py-1.5 rounded-full bg-[#111312] text-emerald-300 text-xs font-medium border border-emerald-500/25 shadow-xl whitespace-nowrap opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 z-50">
                  Novo lançamento
                </span>
              )}
            </button>
          </div>
        </div>

        {/* MENU RÁPIDO "+ NOVO" FLUTUANTE (ESCOLHER FATURA, GASTO, DÍVIDA, INVESTIMENTO OU META) */}
        {isQuickCreateOpen && (
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={() => setIsQuickCreateOpen(false)}
            />
            <div className="kaxxa-pop-in fixed bottom-20 left-1/2 -translate-x-1/2 lg:translate-x-0 lg:bottom-auto lg:left-[74px] lg:top-1/2 lg:-translate-y-1/2 z-50 w-64 rounded-2xl bg-[#111312] border border-white/12 shadow-[0_24px_54px_-14px_rgba(0,0,0,0.7)] p-2 text-white">
              <div className="px-3 py-1.5 flex items-center justify-between border-b border-white/10 mb-1">
                <span className="text-[10.5px] uppercase tracking-[0.12em] text-emerald-400 font-medium">
                  Criar novo
                </span>
                <button
                  type="button"
                  onClick={() => setIsQuickCreateOpen(false)}
                  className="text-zinc-400 hover:text-white p-0.5 rounded-full"
                  aria-label="Fechar menu"
                >
                  <X size={13} />
                </button>
              </div>
              <div className="flex flex-col gap-0.5">
                {[
                  {
                    href: '/dashboard/transacoes?novo=1',
                    icon: Wallet,
                    title: 'Novo gasto ou receita',
                    sub: 'Lançar no saldo e extrato',
                  },
                  {
                    href: '/dashboard/cartoes?novo=1',
                    icon: CreditCard,
                    title: 'Nova compra na fatura',
                    sub: 'Adicionar em um cartão',
                  },
                  {
                    href: '/dashboard/dividas?novo=1',
                    icon: Landmark,
                    title: 'Nova dívida / financ.',
                    sub: 'Parcelas ou empréstimo',
                  },
                  {
                    href: '/dashboard/investimentos?novo=1',
                    icon: TrendingUp,
                    title: 'Novo investimento',
                    sub: 'Renda fixa, caixinha ou ação',
                  },
                  {
                    href: '/dashboard/metas?novo=1',
                    icon: Target,
                    title: 'Nova meta / hábito',
                    sub: 'Acompanhamento mensal',
                  },
                ].map(opt => (
                  <button
                    key={opt.href}
                    type="button"
                    onClick={() => {
                      playPopSound();
                      setIsQuickCreateOpen(false);
                      const [targetPath] = opt.href.split('?');
                      if (pathname === targetPath) {
                        window.dispatchEvent(new CustomEvent('kaxxa_quick_create', { detail: targetPath }));
                      } else {
                        router.push(opt.href);
                      }
                    }}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left hover:bg-white/10 active:scale-[0.98] transition-all group"
                  >
                    <span className="w-8 h-8 rounded-full bg-white/[0.06] group-hover:bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 transition-colors">
                      <opt.icon size={15} strokeWidth={1.8} />
                    </span>
                    <div className="min-w-0">
                      <span className="text-xs font-medium text-white block leading-tight">
                        {opt.title}
                      </span>
                      <span className="text-[10.5px] text-zinc-400 block truncate">
                        {opt.sub}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </nav>

      {/* =========================================================================
          4. DRAWER MOBILE
      ========================================================================= */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="absolute inset-y-0 right-0 max-w-[300px] w-full bg-[var(--kaxxa-surface)] border-l border-[var(--kaxxa-border)] shadow-2xl p-5 flex flex-col justify-between z-10 overflow-y-auto">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[var(--kaxxa-border)] mb-4">
                <span className="text-sm font-semibold text-[var(--kaxxa-ink)]">Menu Kaxxa</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-full text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]"
                  aria-label="Fechar menu"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-5">
                <div>
                  <h4 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--kaxxa-muted)] px-2 mb-1.5">
                    Navegação
                  </h4>
                  <div className="flex flex-col gap-1">
                    {primaryNavItems.map(item => {
                      const active = isItemActive(item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setMobileMenuOpen(false)}
                          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-full text-xs transition-colors ${
                            active ? 'nav-pill-luxury-active font-semibold' : 'nav-pill-luxury-inactive font-medium'
                          }`}
                        >
                          <item.icon size={15} />
                          <span>{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h4 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--kaxxa-muted)] px-2 mb-1.5">
                    Organização
                  </h4>
                  <div className="flex flex-col gap-1">
                    {settingsNavItems.map(sub => {
                      const active = isItemActive(sub.href);
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          onClick={() => setMobileMenuOpen(false)}
                          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-full text-xs transition-colors ${
                            active ? 'nav-pill-luxury-active font-semibold' : 'nav-pill-luxury-inactive font-medium'
                          }`}
                        >
                          <sub.icon size={15} />
                          <span>{sub.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>

                {adminNavItems.length > 0 && (
                  <div>
                    <h4 className="text-[10px] font-semibold uppercase tracking-[0.12em] kaxxa-accent-text px-2 mb-1.5">
                      Administração
                    </h4>
                    <div className="flex flex-col gap-1">
                      {adminNavItems.map(adm => {
                        const active = isItemActive(adm.href);
                        return (
                          <Link
                            key={adm.href}
                            href={adm.href}
                            onClick={() => setMobileMenuOpen(false)}
                            className={`flex items-center justify-between px-3 py-2.5 rounded-full text-xs transition-colors ${
                              active ? 'nav-pill-luxury-active font-semibold' : 'nav-pill-luxury-inactive font-medium'
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              <adm.icon size={15} />
                              <span>{adm.label}</span>
                            </span>
                            <ChevronRight size={13} className="opacity-50" />
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--kaxxa-border)] mt-4">
              <button
                type="button"
                onClick={async e => {
                  e.preventDefault();
                  await performGlobalSignOut();
                  router.push('/login');
                }}
                className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-full bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-xs font-semibold"
              >
                <LogOut size={14} />
                <span>Sair da Conta</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Busca Global (acionada somente pela lupa) */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        userEmail={userInfo.email}
      />
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <PrivacyProvider>
      <Suspense
        fallback={
          <div className="fixed inset-0 z-50 bg-luxury-atmosphere flex flex-col items-center justify-center gap-3">
            <KaxxaLogo size={34} />
            <div className="w-5 h-5 border-2 border-[var(--kaxxa-accent)]/25 border-t-[var(--kaxxa-accent)] rounded-full animate-spin" />
          </div>
        }
      >
        <DashboardLayoutContent>{children}</DashboardLayoutContent>
      </Suspense>
    </PrivacyProvider>
  );
}
