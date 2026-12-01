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
} from 'lucide-react';

import { useTheme } from '@/app/contexts/ThemeContext';
import { KaxxaLogo } from '@/app/components/KaxxaLogo';
import { subscriptionService, getTrialRemainingText } from '@/lib/services/subscription';
import { userProfileService } from '@/lib/services/userProfile';
import { syncCloudBidirectional, pullAllCloudDataToLocal } from '@/lib/services/cloudSync';
import { isAdminEmail } from '@/lib/admin';
import { CommandPalette } from '@/app/components/CommandPalette';

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const { isConcealed, togglePrivacy } = usePrivacy();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('kaxxa_sidebar_collapsed') === '1';
    } catch {
      return false;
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
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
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
    <div className="relative min-h-screen w-full kaxxa-minimal-canvas flex font-sans text-[var(--kaxxa-ink)] selection:bg-[var(--kaxxa-accent)] selection:text-white overflow-x-clip">
      {/* =========================================================================
          0. SIDEBAR LATERAL EXECUTIVA RECOLHÍVEL (DESKTOP — ESTILO ORBIT / FEESPLIT)
      ========================================================================= */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 sticky top-0 h-screen bg-[var(--kaxxa-surface)] border-r border-[var(--kaxxa-border)] z-30 select-none transition-[width] duration-150 ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[236px]'
        }`}
      >
        {/* Topo: Logo + Botão Recolher + Busca (sem legenda K) */}
        <div className="px-3 pt-4 pb-3 space-y-3">
          <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between px-1'} gap-2`}>
            {!sidebarCollapsed && (
              <Link
                href="/dashboard"
                className="flex items-center transition-opacity hover:opacity-85 min-w-0"
                title="kaxxa"
              >
                <KaxxaLogo size={21} accentPulse={false} />
              </Link>
            )}
            <button
              type="button"
              onClick={toggleSidebar}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors shrink-0"
              title={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
              aria-label={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsCommandPaletteOpen(true)}
            title="Buscar"
            className={`w-full flex items-center ${
              sidebarCollapsed ? 'justify-center px-0 py-2' : 'gap-2 px-3 py-2'
            } rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-xs text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors`}
          >
            <Search size={13} className="shrink-0" />
            {!sidebarCollapsed && <span>Buscar...</span>}
          </button>
        </div>

        {/* Navegação agrupada */}
        <div className="flex-1 overflow-y-auto px-2.5 py-1 space-y-4 custom-scrollbar">
          <div>
            {!sidebarCollapsed && (
              <span className="px-2.5 pb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--kaxxa-muted)]">
                Menu
              </span>
            )}
            <nav className="space-y-0.5">
              {primaryNavItems.map(item => {
                const active = isItemActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    className={`relative flex items-center ${
                      sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'gap-2.5 px-2.5 py-2'
                    } rounded-xl text-[13px] transition-colors ${
                      active
                        ? 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] font-semibold'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] font-medium'
                    }`}
                  >
                    {active && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full bg-[#10B981]" />
                    )}
                    <item.icon
                      size={15}
                      strokeWidth={active ? 2 : 1.7}
                      className={active ? 'text-[#10B981] shrink-0' : 'shrink-0'}
                    />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className={sidebarCollapsed ? 'pt-2 border-t border-[var(--kaxxa-border)]' : ''}>
            {!sidebarCollapsed && (
              <span className="px-2.5 pb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--kaxxa-muted)]">
                Organização
              </span>
            )}
            <nav className="space-y-0.5">
              {settingsNavItems.map(sub => {
                const active = isItemActive(sub.href);
                return (
                  <Link
                    key={sub.href}
                    href={sub.href}
                    title={sub.label}
                    className={`relative flex items-center ${
                      sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'gap-2.5 px-2.5 py-2'
                    } rounded-xl text-[13px] transition-colors ${
                      active
                        ? 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] font-semibold'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] font-medium'
                    }`}
                  >
                    {active && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full bg-[#10B981]" />
                    )}
                    <sub.icon size={15} strokeWidth={active ? 2 : 1.7} className={active ? 'text-[#10B981] shrink-0' : 'shrink-0'} />
                    {!sidebarCollapsed && <span className="truncate">{sub.label}</span>}
                  </Link>
                );
              })}
            </nav>
          </div>

          {adminNavItems.length > 0 && (
            <div className={sidebarCollapsed ? 'pt-2 border-t border-[var(--kaxxa-border)]' : ''}>
              {!sidebarCollapsed && (
                <span className="px-2.5 pb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] kaxxa-accent-text">
                  Administração
                </span>
              )}
              <nav className="space-y-0.5">
                {adminNavItems.map(adm => {
                  const active = isItemActive(adm.href);
                  return (
                    <Link
                      key={adm.href}
                      href={adm.href}
                      title={adm.label}
                      className={`relative flex items-center ${
                        sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between gap-2 px-2.5 py-2'
                      } rounded-xl text-[13px] transition-colors ${
                        active
                          ? 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] font-semibold'
                          : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <adm.icon size={15} className="text-[#10B981] shrink-0" />
                        {!sidebarCollapsed && <span className="truncate">{adm.label}</span>}
                      </span>
                      {!sidebarCollapsed && adm.badge && (
                        <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded-full bg-[#10B981]/15 text-[#10B981]">
                          {adm.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>
          )}
        </div>

        {/* Rodapé da Sidebar: Dark Mode Switch + Perfil */}
        <div className="p-2.5 border-t border-[var(--kaxxa-border)] space-y-2">
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
            className={`w-full flex items-center ${
              sidebarCollapsed ? 'justify-center px-0 py-2' : 'justify-between px-2.5 py-2'
            } rounded-xl text-xs text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors`}
          >
            <span className="flex items-center gap-2 font-medium">
              {theme === 'dark' ? <Moon size={14} /> : <Sun size={14} />}
              {!sidebarCollapsed && <span>Modo escuro</span>}
            </span>
            {!sidebarCollapsed && (
              <span
                className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors ${
                  theme === 'dark' ? 'bg-[#10B981] justify-end' : 'bg-[var(--kaxxa-border)] justify-start'
                }`}
              >
                <span className="w-3.5 h-3.5 rounded-full bg-white block" />
              </span>
            )}
          </button>

          <Link
            href="/dashboard/minha-conta"
            title={userInfo.name}
            className={`flex items-center ${
              sidebarCollapsed ? 'justify-center px-0 py-1.5' : 'gap-2.5 px-2 py-1.5'
            } rounded-xl hover:bg-[var(--kaxxa-surface-muted)] transition-colors`}
          >
            {userInfo.avatar ? (
              <img src={userInfo.avatar} alt={userInfo.name} className="w-7 h-7 rounded-full object-cover shrink-0" />
            ) : (
              <div className="w-7 h-7 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] flex items-center justify-center text-[11px] font-bold text-[var(--kaxxa-ink)] shrink-0">
                {userInfo.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <span className="text-xs font-semibold text-[var(--kaxxa-ink)] block truncate">{userInfo.name}</span>
                <span className="text-[10.5px] text-[var(--kaxxa-muted)] block truncate">
                  {userInfo.email || 'Minha conta'}
                </span>
              </div>
            )}
          </Link>
        </div>
      </aside>

      {/* COLUNA PRINCIPAL (TOPBAR LIMPA + CONTEÚDO) */}
      <div className="flex-1 flex flex-col min-w-0">
      {/* =========================================================================
          1. BARRA SUPERIOR COMPACTA
      ========================================================================= */}
      <header className="sticky top-0 z-20 w-full px-4 sm:px-6 lg:px-8 h-14 border-b border-[var(--kaxxa-border)] bg-[var(--kaxxa-canvas)]/90 flex items-center">
        <div className="w-full max-w-[1380px] mx-auto flex items-center justify-between gap-3">
          {/* ESQUERDA: Logo no mobile, busca minimalista "Buscar no Kaxxa..." no desktop */}
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/dashboard"
              className="lg:hidden flex items-center shrink-0"
              title="kaxxa"
            >
              <KaxxaLogo size={22} accentPulse={false} />
            </Link>
            <button
              type="button"
              onClick={() => setIsCommandPaletteOpen(true)}
              className="hidden lg:flex items-center gap-2.5 w-64 px-3.5 py-1.5 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] text-xs text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:border-[#2DD4BF]/30 transition-colors"
            >
              <Search size={13} strokeWidth={1.6} />
              <span className="font-light">Buscar no Kaxxa...</span>
            </button>
          </div>

          {/* DIREITA: Busca mobile + Tema mobile + Privacidade + Avatar + Botão "+ Novo" */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsCommandPaletteOpen(true)}
              className="lg:hidden kaxxa-pill-bar w-9 h-9 rounded-full flex items-center justify-center text-[var(--kaxxa-ink)]"
              title="Pesquisar"
              aria-label="Pesquisar"
            >
              <Search size={15} />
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

            {/* Botão Principal Pill "+ Novo" */}
            <Link
              href="/dashboard/transacoes"
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold kaxxa-btn-primary shadow-sm"
            >
              <Plus size={14} strokeWidth={2.3} />
              <span>Novo</span>
            </Link>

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
          2. CONTEÚDO PRINCIPAL (FULL-WIDTH EDITORIAL COM TRANSIÇÃO DE ROTA)
      ========================================================================= */}
      <main className="relative z-10 flex-1 w-full pb-24 lg:pb-10">
        <div
          key={pathname}
          className="dashboard-content w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5"
        >
          {children}
        </div>
      </main>
      </div>

      {/* =========================================================================
          3. DOCK FLUTUANTE MOBILE EM CÁPSULA
      ========================================================================= */}
      <nav className="lg:hidden fixed bottom-3 inset-x-3 z-40 h-14 rounded-full kaxxa-pill-bar flex items-center justify-around px-2">
        {primaryNavItems.slice(0, 4).map(item => {
          const active = isItemActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-1.5 py-2 px-3 rounded-full text-[11px] transition-all ${
                active
                  ? 'nav-pill-luxury-active font-semibold'
                  : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
              }`}
            >
              <item.icon size={16} strokeWidth={active ? 2.1 : 1.75} />
              {active && <span>{item.label.split(' ')[0]}</span>}
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex items-center justify-center p-2.5 rounded-full text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
          aria-label="Mais opções"
        >
          <Menu size={17} />
        </button>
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
