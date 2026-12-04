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
} from 'lucide-react';

import { useTheme } from '@/app/contexts/ThemeContext';
import { KaxxaLogo, KaxxaKLogo } from '@/app/components/KaxxaLogo';
import { subscriptionService, getTrialRemainingText } from '@/lib/services/subscription';
import { userProfileService } from '@/lib/services/userProfile';
import { syncCloudBidirectional, pullAllCloudDataToLocal } from '@/lib/services/cloudSync';
import { isAdminEmail } from '@/lib/admin';
import { CommandPalette } from '@/app/components/CommandPalette';
import { playClickSound, playPopSound } from '@/lib/utils/sound';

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
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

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

  const currentMonthYearLabel = new Date()
    .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
    .replace(/^./, s => s.toUpperCase());

  return (
    <div className="kaxxa-minimal-canvas relative min-h-screen w-full flex flex-col font-sans text-[var(--kaxxa-ink)] selection:bg-[var(--kaxxa-accent)] selection:text-white overflow-x-clip">
      {/* =========================================================================
          1. TOPBAR LIMPA BASE 01 v3 (LINHA ÚNICA EXECUTIVA)
      ========================================================================= */}
      <header className="relative z-30 w-full lg:pl-[82px] xl:pl-[218px] px-4 sm:px-6 lg:pr-7 pt-3.5 pb-1">
        <div className="w-full max-w-[1760px] mx-auto flex items-center justify-between gap-3">
          {/* ESQUERDA: Logo Oficial Kaxxa + Saudação + Mês */}
          <div className="flex items-center gap-2.5 text-[13px] text-[var(--kaxxa-muted)] min-w-0">
            <Link
              href="/dashboard"
              className="flex items-center shrink-0 hover:opacity-85 transition-opacity"
              title="kaxxa"
            >
              <KaxxaLogo size={21} accentPulse={false} />
            </Link>
            <span className="hidden sm:inline-block w-px h-[13px] bg-[var(--kaxxa-border-strong)] shrink-0" />
            <span className="hidden sm:inline font-medium text-[var(--kaxxa-ink)] truncate">
              Olá, {userInfo.name.split(' ')[0]}
            </span>
            <span className="hidden md:inline text-[var(--kaxxa-muted)] truncate">
              · {currentMonthYearLabel}
            </span>
          </div>

          {/* DIREITA: Busca + Ajustes + Privacidade + Tema + Avatar */}
          <div className="flex items-center gap-[7px] shrink-0">
            <button
              type="button"
              onClick={() => setIsCommandPaletteOpen(true)}
              className="hidden sm:flex items-center justify-between gap-2 w-44 lg:w-[198px] h-[33px] px-2.5 rounded-[10px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] text-xs text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
              title="Buscar no Kaxxa"
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <Search size={13} strokeWidth={1.8} />
                <span>Buscar…</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsCommandPaletteOpen(true)}
              className="sm:hidden w-[33px] h-[33px] rounded-[10px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] flex items-center justify-center text-[var(--kaxxa-ink)]"
              title="Pesquisar"
            >
              <Search size={14} />
            </button>

            {/* Dropdown Ajustes / Organização */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsMoreMenuOpen(prev => !prev);
                  setIsUserMenuOpen(false);
                }}
                className={`w-[33px] h-[33px] rounded-[10px] border flex items-center justify-center transition-all ${
                  isSettingsOrAdminActive
                    ? 'bg-[var(--kaxxa-ink)] text-[var(--kaxxa-canvas)] border-transparent'
                    : 'bg-[var(--kaxxa-surface)] border-[var(--kaxxa-border-strong)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                }`}
                title="Ajustes e Organização"
              >
                <Settings size={15} strokeWidth={1.7} />
              </button>

              {isMoreMenuOpen && (
                <div
                  className="absolute right-0 top-full mt-2 w-56 rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] shadow-xl p-1.5 z-50"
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

            {/* Botão Privacidade v3 */}
            <button
              type="button"
              onClick={togglePrivacy}
              className={`w-[33px] h-[33px] rounded-[10px] border flex items-center justify-center transition-all active:scale-95 ${
                isConcealed
                  ? 'bg-[var(--kaxxa-ink)] text-[var(--kaxxa-canvas)] border-transparent'
                  : 'bg-[var(--kaxxa-surface)] border-[var(--kaxxa-border-strong)] text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)]'
              }`}
              title={isConcealed ? 'Mostrar valores' : 'Ocultar valores'}
              aria-label={isConcealed ? 'Mostrar valores' : 'Ocultar valores'}
            >
              {isConcealed ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>

            {/* Botão Tema v3 */}
            <button
              type="button"
              onClick={toggleTheme}
              className="w-[33px] h-[33px] rounded-[10px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] flex items-center justify-center text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-all active:scale-95"
              title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
              aria-label={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
            >
              {theme === 'dark' ? (
                <Sun size={15} className="text-amber-400" />
              ) : (
                <Moon size={15} />
              )}
            </button>

            {/* Avatar Circular v3 com Anel Esmeralda Conic */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsUserMenuOpen(prev => !prev);
                  setIsMoreMenuOpen(false);
                }}
                className="w-[33px] h-[33px] rounded-full p-[2px] flex items-center justify-center transition-transform active:scale-95"
                style={{
                  background: 'conic-gradient(from 210deg, #0F6E4A, #10B981, #34D399, #0F6E4A)',
                }}
                title={userInfo.name}
              >
                <span className="w-full h-full rounded-full overflow-hidden bg-[#0B0D0C] text-white border-[1.5px] border-[var(--kaxxa-canvas)] flex items-center justify-center text-[11px] font-medium">
                  {userInfo.avatar ? (
                    <img src={userInfo.avatar} alt="Avatar" className="w-full h-full object-cover" />
                  ) : (
                    <span>{userInfo.name.slice(0, 2).toUpperCase()}</span>
                  )}
                </span>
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
          2. CONTEÚDO PRINCIPAL BASE 01 v3 (ALINHADO AO DOCK DE 52PX)
      ========================================================================= */}
      <main className="relative z-10 flex-1 w-full pb-24 lg:pb-8 lg:pl-[82px] xl:pl-[218px]">
        <div
          key={pathname}
          className="dashboard-content w-full max-w-[1760px] mx-auto px-4 sm:px-6 lg:pl-1.5 lg:pr-7 2xl:px-10 pt-2.5"
        >
          {children}
        </div>
      </main>

      {/* =========================================================================
          3. DOCK ESQUERDO BASE 01 v3 (52px COM MONOGRAMA k. + TRAÇO ESMERALDA ATIVO)
      ========================================================================= */}
      <nav
        aria-label="Navegação principal"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-24px)] lg:bottom-auto lg:left-4 lg:top-1/2 lg:-translate-y-1/2 lg:translate-x-0 lg:max-w-none xl:top-4 xl:bottom-4 xl:translate-y-0 xl:w-[190px]"
      >
        <div className="kaxxa-v3-dock rounded-[26px] px-2 py-1.5 lg:w-[52px] lg:px-0 lg:py-[9px] flex lg:flex-col items-center gap-1 lg:gap-[3px] overflow-x-auto lg:overflow-visible no-scrollbar xl:w-full xl:h-full xl:rounded-[22px] xl:px-3 xl:py-4 xl:items-stretch xl:gap-2">
          {/* Identidade Kaxxa no topo do menu expandido */}
          <Link
            href="/dashboard"
            aria-label="Início Kaxxa"
            className="hidden xl:flex w-full h-10 rounded-[11px] items-center gap-2 px-2 mb-2 shrink-0 hover:bg-white/5 transition-colors"
          >
            <span className="grid w-8 h-8 shrink-0 place-items-center rounded-[9px] bg-[#0B0E0D]">
              <KaxxaKLogo size={18} fgColor="#F3F5F3" accentColor="#22C55E" />
            </span>
            <span className="text-[11px] font-medium tracking-[0.12em] text-[var(--kaxxa-ink)]">KAXXA</span>
          </Link>

          {primaryNavItems.map(item => {
            const active = isItemActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={item.label}
                className={`group relative flex items-center justify-center gap-1.5 rounded-[12px] text-xs whitespace-nowrap transition-all shrink-0 ${
                  active
                    ? 'kaxxa-dock-active font-medium px-3 py-2 lg:w-9 lg:h-9 lg:p-0 xl:w-full xl:h-10 xl:px-3 xl:justify-start'
                    : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-border)] p-2 lg:w-9 lg:h-9 lg:p-0 xl:w-full xl:h-10 xl:px-3 xl:justify-start'
                }`}
              >
                {active && (
                  <span className="hidden lg:block absolute -left-2 top-1/2 -translate-y-1/2 w-[2.5px] h-[13px] rounded-full bg-[#10B981]" />
                )}
                <item.icon size={17} strokeWidth={active ? 1.9 : 1.7} className="shrink-0" />
                {active && <span className="lg:hidden">{item.label}</span>}
                <span className="hidden xl:inline text-[11px]">{item.label}</span>

                {/* Tooltip v3 */}
                <span className="hidden lg:flex xl:hidden items-center pointer-events-none absolute left-12 top-1/2 -translate-y-1/2 -translate-x-1 group-hover:translate-x-0 px-2.5 py-1 rounded-[8px] bg-[var(--kaxxa-ink)] text-[var(--kaxxa-canvas)] text-[11.5px] font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-all duration-150 shadow-lg z-50">
                  {item.label}
                </span>
              </Link>
            );
          })}

          <div className="hidden lg:block w-5 h-px bg-[var(--kaxxa-border-strong)] my-1 xl:w-full xl:my-2" />

            <div className="relative ml-1 lg:ml-0 lg:mt-0.5 shrink-0 xl:mt-auto xl:w-full">
            <button
              type="button"
              onClick={() => {
                playPopSound();
                setIsQuickCreateOpen(prev => !prev);
              }}
              aria-label="Criar novo"
              className={`group relative w-9 h-9 rounded-[12px] flex items-center justify-center transition-all duration-200 xl:w-full xl:h-10 xl:gap-2 ${
                isQuickCreateOpen
                  ? 'kaxxa-dock-active rotate-45 xl:rotate-0'
                  : 'bg-[#10B981] hover:bg-[#0F6E4A] text-white active:scale-95'
              }`}
            >
              <Plus size={17} strokeWidth={2.3} />
              <span className="hidden xl:inline text-[10px] font-medium">Nova movimentação</span>
              {!isQuickCreateOpen && (
                <span className="hidden lg:flex xl:hidden items-center pointer-events-none absolute left-12 top-1/2 -translate-y-1/2 -translate-x-1 group-hover:translate-x-0 px-2.5 py-1 rounded-[8px] bg-[var(--kaxxa-ink)] text-[11.5px] font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-all duration-150 shadow-lg z-50">
                  Criar novo
                </span>
              )}
            </button>
          </div>
        </div>

        {/* POPOVER "+ NOVO" ESTILO v3 */}
        {isQuickCreateOpen && (
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={() => setIsQuickCreateOpen(false)}
            />
            <div className="kaxxa-pop-in fixed bottom-20 left-1/2 -translate-x-1/2 lg:translate-x-0 lg:bottom-auto lg:left-[76px] xl:left-[208px] lg:top-1/2 lg:-translate-y-1/2 z-50 w-[232px] rounded-[16px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] shadow-2xl p-[7px] text-[var(--kaxxa-ink)]">
              <div className="px-3 py-1.5 flex items-center justify-between border-b border-[var(--kaxxa-border)] mb-1">
                <span className="text-[10.5px] uppercase tracking-[0.12em] kaxxa-accent-text font-medium">
                  Criar novo
                </span>
                <button
                  type="button"
                  onClick={() => setIsQuickCreateOpen(false)}
                  className="text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] p-0.5 rounded-full"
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
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left hover:bg-black/5 dark:hover:bg-white/10 active:scale-[0.98] transition-all group"
                  >
                    <span className="w-8 h-8 rounded-full bg-emerald-500/12 group-hover:bg-emerald-500/20 kaxxa-accent-text flex items-center justify-center shrink-0 transition-colors">
                      <opt.icon size={15} strokeWidth={1.8} />
                    </span>
                    <div className="min-w-0">
                      <span className="text-xs font-medium text-[var(--kaxxa-ink)] block leading-tight">
                        {opt.title}
                      </span>
                      <span className="text-[10.5px] text-[var(--kaxxa-muted)] block truncate">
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
