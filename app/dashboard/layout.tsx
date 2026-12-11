'use client';

import { serverNow } from '@/lib/utils/serverClock';
import { useState, useEffect, useRef, Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { PrivacyProvider, usePrivacy } from '@/app/contexts/PrivacyContext';
import { supabase, performGlobalSignOut } from '@/lib/supabase';
import {
  ChevronRight,
  Layers,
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
  ShoppingBasket,
  CalendarDays,
} from 'lucide-react';

import { useTheme } from '@/app/contexts/ThemeContext';
import { KaxxaLogo, KaxxaKLogo } from '@/app/components/KaxxaLogo';
import { subscriptionService, getTrialRemainingText } from '@/lib/services/subscription';
import { userProfileService } from '@/lib/services/userProfile';
import { pullAllCloudDataToLocal } from '@/lib/services/cloudSync';
import { isAdminEmail } from '@/lib/admin';
import { playPageSound, playUiSound, soundForElement, unlockAudio } from '@/lib/utils/sound';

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
      const saved = localStorage.getItem('kaxxa_horizon_sidebar_collapsed');
      return saved === '1';
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem('kaxxa_horizon_sidebar_collapsed', next ? '1' : '0');
      } catch {}
      return next;
    });
  };

  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isQuickCreateOpen, setIsQuickCreateOpen] = useState(false);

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

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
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
            remaining = Math.max(0, Math.ceil((end - serverNow()) / (1000 * 60 * 60 * 24)));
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

  // Sincronização em tempo real com a nuvem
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

  // Sons: clique em qualquer botão/link e um sopro suave ao trocar de página
  useEffect(() => {
    const findClickable = (start: HTMLElement | null): Element | null => {
      if (!start) return null;
      const direct = start.closest('button, a, [role="button"], [role="tab"], [role="switch"], [role="menuitem"], [role="option"], select, summary, input[type="checkbox"], input[type="radio"], label');
      if (direct) return direct;
      // Linhas e cartões clicáveis feitos com <div onClick>: reconhece pelo cursor de mão
      let el: HTMLElement | null = start;
      for (let i = 0; el && i < 5; i++, el = el.parentElement) {
        if (window.getComputedStyle(el).cursor === 'pointer') return el;
      }
      return null;
    };
    const handlePointerDown = (e: PointerEvent) => {
      unlockAudio();
      if (e.button !== 0) return;
      const interactive = findClickable(e.target as HTMLElement | null);
      if (!interactive || (interactive as HTMLButtonElement).disabled || interactive.getAttribute('aria-disabled') === 'true') return;
      playUiSound(soundForElement(interactive));
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const ripple = document.createElement('span');
        ripple.className = 'kaxxa-click-ripple';
        ripple.style.left = `${e.clientX}px`;
        ripple.style.top = `${e.clientY}px`;
        document.body.appendChild(ripple);
        window.setTimeout(() => ripple.remove(), 440);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      unlockAudio();
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const el = document.activeElement as HTMLElement | null;
      if (el && el.matches('button, a, [role="button"], [role="tab"], select, input[type="checkbox"], input[type="radio"]')) {
        playUiSound(soundForElement(el));
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const lastPathRef = useRef(pathname);
  useEffect(() => {
    if (lastPathRef.current !== pathname) {
      lastPathRef.current = pathname;
      playPageSound();
    }
  }, [pathname]);

  const isAdmin = isAdminEmail(userInfo.email);

  const navGroups = [
    { title: "Visão geral", icon: LayoutDashboard, items: [
      { href: "/dashboard", icon: LayoutDashboard, label: "Visão geral" },
    ] },
    { title: "Contas", icon: Wallet, items: [
      { href: "/dashboard/consolidado", icon: Layers, label: "Consolidado do mês", short: "Consolidado" },
      { href: "/dashboard/transacoes", icon: Wallet, label: "Extrato e contas", short: "Extrato" },
      { href: "/dashboard/cartoes", icon: CreditCard, label: "Cartões e faturas", short: "Cartões" },
    ] },
    { title: "Patrimônio", icon: TrendingUp, items: [
      { href: "/dashboard/investimentos", icon: TrendingUp, label: "Investimentos" },
    ] },
    { title: "Pendências", icon: Landmark, items: [
      { href: "/dashboard/dividas", icon: Landmark, label: "Dívidas" },
      { href: "/dashboard/terceiros", icon: Users, label: "Terceiros" },
    ] },
    { title: "Rotina", icon: CalendarDays, items: [
      { href: "/dashboard/compras", icon: ShoppingBasket, label: "Listas", short: "Listas" },
      { href: "/dashboard/calendario", icon: CalendarDays, label: "Calendário" },
      { href: "/dashboard/metas", icon: Target, label: "Hábitos", short: "Hábitos" },
    ] },
  ];

  const primaryNavItems = navGroups.flatMap(g => g.items);

  const settingsNavItems = [
    { href: '/dashboard/configuracoes?tab=contas', icon: Landmark, label: 'Contas bancárias' },
    { href: '/dashboard/configuracoes?tab=cartoes', icon: CreditCard, label: 'Cartões' },
    { href: '/dashboard/configuracoes?tab=categorias', icon: Tag, label: 'Categorias' },
    { href: '/dashboard/configuracoes?tab=terceiros', icon: Users, label: 'Pessoas' },
  ];

  const adminNavItems = isAdmin
    ? [
        { href: '/dashboard/admin', icon: ShieldCheck, label: 'Gestão de Usuários' },
        { href: '/dashboard/admin/cupons', icon: Ticket, label: 'Cupons de Desconto' },
        { href: '/dashboard/admin/logos', icon: ImageIcon, label: 'Logos de Bancos' },
      ]
    : [];

  const quickCreateOptions = [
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
      href: '/dashboard/investimentos?novo=1',
      icon: TrendingUp,
      title: 'Novo investimento',
      sub: 'Renda fixa, caixinha ou ação',
    },
    {
      href: '/dashboard/dividas?novo=1',
      icon: Landmark,
      title: 'Nova dívida / financ.',
      sub: 'Parcelas ou empréstimo',
    },
    {
      href: '/dashboard/compras?novo=1',
      icon: ShoppingBasket,
      title: 'Nova lista de compras',
      sub: 'Feira, mercado ou farmácia',
    },
    {
      href: '/dashboard/metas?novo=1',
      icon: Target,
      title: 'Nova meta / hábito',
      sub: 'Acompanhamento mensal',
    },
  ];

  const isItemActive = (href: string) => {
    const [targetPath, targetQuery] = href.split('?');
    if (targetPath !== pathname) return false;

    if (pathname === '/dashboard/configuracoes' && targetQuery) {
      const activeTab = searchParams.get('tab')?.toLowerCase() || 'contas';
      const targetTab = new URLSearchParams(targetQuery).get('tab')?.toLowerCase() || 'contas';
      return activeTab === targetTab;
    }

    if (targetQuery) {
      return searchParams.toString() === targetQuery;
    }

    return true;
  };

  const currentPageTitle = (() => {
    if (pathname === '/dashboard') return 'Visão geral';
    if (pathname === "/dashboard/consolidado") return "Consolidado do mês";
    if (pathname === '/dashboard/transacoes') return 'Extrato e contas';
    if (pathname === '/dashboard/cartoes') return 'Cartões e faturas';
    if (pathname === '/dashboard/investimentos') return 'Investimentos';
    if (pathname === '/dashboard/dividas') return 'Dívidas';
    if (pathname === '/dashboard/terceiros') return 'Terceiros';
    if (pathname === '/dashboard/compras') return 'Listas';
    if (pathname === '/dashboard/calendario') return 'Calendário';
    if (pathname === '/dashboard/metas') return 'Hábitos';
    if (pathname === '/dashboard/configuracoes') return 'Configurações';
    if (pathname === '/dashboard/minha-conta') return 'Minha conta';
    if (pathname?.startsWith('/dashboard/admin')) return 'Administração';
    return 'Painel';
  })();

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
    <div className="kaxxa-dashboard-shell relative min-h-screen w-full flex flex-col font-sans text-[var(--kaxxa-ink)] selection:bg-[var(--kaxxa-accent)] selection:text-white overflow-x-clip">
      {/* =========================================================================
          1. NAVEGAÇÃO LATERAL KAXXA (EXPANSÍVEL 264px <-> 76px)
      ========================================================================= */}
      <aside
        aria-label="Navegação principal"
        className={`hidden lg:flex fixed inset-y-0 left-0 z-40 flex-col justify-between kaxxa-os-sidebar transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarCollapsed ? 'w-[64px]' : 'w-[212px]'
        }`}
      >
        {/* TOPO DA SIDEBAR: LOGO OFICIAL + BOTÃO RECOLHER + CTA RÁPIDO */}
        <div className="flex flex-col gap-3 p-3.5">
          <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between px-1.5'} h-10`}>
            <Link
              href="/dashboard"
              className="flex items-center gap-2.5 hover:opacity-90 transition-opacity"
              title="Kaxxa — Visão Geral"
            >
              {sidebarCollapsed ? (
                <span className="w-9 h-9 rounded-xl bg-[#E7F4EC] dark:bg-white/[0.06] border border-[#CEE9D9] dark:border-[var(--kaxxa-border)] flex items-center justify-center">
                  <KaxxaKLogo size={20} fgColor={theme === 'dark' ? '#F0F5F3' : '#0D1613'} accentColor={theme === 'dark' ? '#34D399' : '#059669'} />
                </span>
              ) : (
                <KaxxaLogo size={24} textColor="text-[var(--kaxxa-ink)]" accentPulse={false} />
              )}
            </Link>

            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={toggleSidebar}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
                title="Recolher menu lateral"
              >
                <PanelLeftClose size={15} />
              </button>
            )}
          </div>

          {sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              className="mx-auto w-9 h-7 rounded-lg flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
              title="Expandir menu lateral"
            >
              <PanelLeftOpen size={15} />
            </button>
          )}

          {/* BOTÃO PRINCIPAL "+ NOVO LANÇAMENTO" */}
        </div>

        {/* SEÇÕES ORGANIZADAS DE NAVEGAÇÃO */}
          <nav className="flex-1 overflow-y-auto no-scrollbar px-3.5 py-2 space-y-5">
          {navGroups.map(group => (
            <div key={group.title} className="space-y-1">
              {!sidebarCollapsed && group.title !== 'Visão geral' && (
                <span className="kx-side-title">
                  {group.title}
                </span>
              )}
              {group.items.map(item => {
                const active = isItemActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={sidebarCollapsed ? item.label : undefined}
                    className={`group kaxxa-os-nav-item ${active ? 'kaxxa-os-nav-item-active' : ''} ${
                      sidebarCollapsed ? 'justify-center px-0' : ''
                    }`}
                  >
                    <item.icon
                      size={17}
                      strokeWidth={active ? 2.1 : 1.75}
                      className={`shrink-0 transition-colors ${
                        active ? 'text-[var(--kaxxa-accent)]' : 'text-[var(--kaxxa-muted)] group-hover:text-[var(--kaxxa-ink)]'
                      }`}
                    />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}

                    {sidebarCollapsed && (
                      <span className="pointer-events-none absolute left-[60px] top-1/2 -translate-y-1/2 px-2.5 py-1.5 rounded-lg bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] text-[var(--kaxxa-ink)] text-xs font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity shadow-xl z-50">
                        {item.label}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}

          {adminNavItems.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-[var(--kaxxa-border)]">
              {!sidebarCollapsed && (
                <span className="block px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--kaxxa-muted)]/75">
                  Administração
                </span>
              )}
              {adminNavItems.map(adm => {
                const active = isItemActive(adm.href);
                return (
                  <Link
                    key={adm.href}
                    href={adm.href}
                    title={sidebarCollapsed ? adm.label : undefined}
                    className={`group kaxxa-os-nav-item ${active ? 'kaxxa-os-nav-item-active' : ''} ${
                      sidebarCollapsed ? 'justify-center px-0' : ''
                    }`}
                  >
                    <adm.icon
                      size={16}
                      className={`shrink-0 ${active ? 'text-[var(--kaxxa-accent)]' : 'text-[var(--kaxxa-muted)] group-hover:text-[var(--kaxxa-ink)]'}`}
                    />
                    {!sidebarCollapsed && <span className="truncate">{adm.label}</span>}
                  </Link>
                );
              })}
            </div>
          )}
        </nav>

        {/* RODAPÉ DA SIDEBAR: CONTA DO USUÁRIO */}
        <div className="p-3 border-t border-[var(--kaxxa-border)]">
          <div className={`flex items-center gap-0.5 mb-2 ${sidebarCollapsed ? 'flex-col' : 'px-1'}`}>
            <button
              type="button"
              onClick={togglePrivacy}
              aria-pressed={isConcealed}
              className="kx-icon-btn"
              title={isConcealed ? 'Mostrar valores' : 'Ocultar valores'}
            >
              {isConcealed ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="kx-icon-btn"
              title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <Link href="/dashboard/configuracoes" className="kx-icon-btn" title="Configurações e cadastros">
              <Settings size={16} />
            </Link>
            <button
              type="button"
              onClick={async () => {
                await performGlobalSignOut();
                window.location.replace('/login');
              }}
              className={`kx-icon-btn hover:!text-[var(--kx-danger)] ${sidebarCollapsed ? '' : 'ml-auto'}`}
              title="Sair da conta"
            >
              <LogOut size={16} />
            </button>
          </div>
          <Link
            href="/dashboard/minha-conta"
            className={`flex items-center gap-2.5 p-2 rounded-xl hover:bg-[var(--kaxxa-surface-muted)] transition-colors ${
              sidebarCollapsed ? 'justify-center' : ''
            }`}
            title="Minha Conta e Assinatura"
          >
            <span className="w-8 h-8 rounded-full overflow-hidden bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              {userInfo.avatar ? (
                <img src={userInfo.avatar} alt="" className="w-full h-full object-cover" />
              ) : (
                <UserCircle2 size={18} />
              )}
            </span>

            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[var(--kaxxa-ink)] truncate leading-tight">{userInfo.name}</p>
                <p className="text-[10.5px] text-[var(--kaxxa-muted)] truncate mt-0.5">
                  {isAdmin
                    ? 'Admin Master'
                    : subInfo.isRecurringPro
                      ? 'Plano Pro Ativo'
                      : getTrialRemainingText(subInfo.periodEnd).text}
                </p>
              </div>
            )}
          </Link>
        </div>
      </aside>

      {/* POPOVER GLOBAL "+ NOVO LANÇAMENTO" */}
      {isQuickCreateOpen && (
        <>
          <div className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[1px]" onClick={() => setIsQuickCreateOpen(false)} />
          <div
            className={`kaxxa-pop-in fixed z-50 w-[272px] rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] shadow-2xl p-2 text-[var(--kaxxa-ink)] bottom-20 left-1/2 -translate-x-1/2 lg:bottom-auto lg:translate-x-0 lg:top-[60px] lg:left-auto lg:right-8`}
          >
            <div className="px-3 py-2 flex items-center justify-between border-b border-[var(--kaxxa-border)] mb-1">
              <span className="text-[11px] uppercase tracking-[0.12em] kaxxa-accent-text font-semibold">
                Lançamento rápido
              </span>
              <button
                type="button"
                onClick={() => setIsQuickCreateOpen(false)}
                className="text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] p-0.5 rounded-full"
                aria-label="Fechar menu"
              >
                <X size={14} />
              </button>
            </div>
            <div className="flex flex-col gap-0.5">
              {quickCreateOptions.map(opt => (
                <button
                  key={opt.href}
                  type="button"
                  onClick={() => {
                    setIsQuickCreateOpen(false);
                    const [targetPath] = opt.href.split('?');
                    if (pathname === targetPath) {
                      window.dispatchEvent(new CustomEvent('kaxxa_quick_create', { detail: targetPath }));
                    } else {
                      router.push(opt.href);
                    }
                  }}
                  className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left hover:bg-[var(--kaxxa-surface-muted)] active:scale-[0.98] transition-all group"
                >
                  <span className="w-8 h-8 rounded-xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0">
                    <opt.icon size={15} strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-[var(--kaxxa-ink)] block leading-tight">
                      {opt.title}
                    </span>
                    <span className="text-[11px] text-[var(--kaxxa-muted)] block truncate mt-0.5">
                      {opt.sub}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* =========================================================================
          2. TOPBAR DE COMANDO FIXA (STICKY GLASS)
      ========================================================================= */}
      <header
        className={`lg:hidden sticky top-0 z-30 w-full kaxxa-os-topbar transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${sidebarCollapsed ? 'lg:pl-[64px]' : 'lg:pl-[212px]'}`}
      >
        <div className="kaxxa-topbar-inner flex items-center justify-between gap-3">
          {/* ESQUERDA: logo + navegação principal (no celular, a navegação fica na barra inferior) */}
          <div className="flex items-center gap-5 min-w-0 flex-1">
            <Link href="/dashboard" className="flex items-center shrink-0 lg:hidden" title="Kaxxa — Visão geral">
              <KaxxaLogo size={21} accentPulse={false} />
            </Link>
            <nav aria-label="Navegação principal" className="kx-topnav hidden">
              {navGroups.map(group => {
                const active = group.items.some(i => isItemActive(i.href));
                const multi = group.items.length > 1;
                if (multi && active) {
                  return (
                    <div key={group.title} className="kx-navgroup is-open" role="group" aria-label={group.title}>
                      <group.icon size={14} strokeWidth={2} />
                      <span className="kx-navgroup-title">{group.title}</span>
                      <span className="kx-navgroup-tabs">
                        {group.items.map(item => (
                          <Link key={item.href} href={item.href} aria-current={isItemActive(item.href) ? "page" : undefined}>
                            {("short" in item && item.short) || item.label}
                          </Link>
                        ))}
                      </span>
                    </div>
                  );
                }
                return (
                  <div key={group.title} className="kx-navgroup">
                    <Link href={group.items[0].href} aria-current={active ? "page" : undefined}>
                      <group.icon size={14} strokeWidth={active ? 2 : 1.7} />
                      <span>{group.title}</span>
                    </Link>
                    {multi && (
                      <div className="kx-navmenu">
                        {group.items.map(item => (
                          <Link key={item.href} href={item.href}>
                            <item.icon size={14} strokeWidth={1.7} />
                            <span>{item.label}</span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {adminNavItems.length > 0 && (
                <Link href={adminNavItems[0].href} aria-current={pathname.startsWith('/dashboard/admin') ? 'page' : undefined} title="Administração">
                  <ShieldCheck size={14} strokeWidth={1.7} />
                  <span>Admin</span>
                </Link>
              )}
            </nav>
            <h1 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--kaxxa-ink)] truncate">
              {currentPageTitle}
            </h1>
          </div>

          {/* DIREITA: Cadastros + Privacidade + Tema + Avatar */}
          <div className="flex items-center gap-1 shrink-0 lg:hidden">
            {/* Ocultar valores */}
            <button
              type="button"
              onClick={togglePrivacy}
              aria-pressed={isConcealed}
              className="kx-icon-btn"
              title={isConcealed ? 'Mostrar valores' : 'Ocultar valores'}
            >
              {isConcealed ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>

            {/* Tema */}
            <button
              type="button"
              onClick={toggleTheme}
              className="kx-icon-btn"
              title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            {/* Configurações */}
            <Link href="/dashboard/configuracoes" className="kx-icon-btn hidden sm:inline-flex" title="Configurações e cadastros">
              <Settings size={17} />
            </Link>

            <span className="mx-1.5 h-5 w-px bg-[var(--kaxxa-border)] hidden sm:block" />


            {/* Menu Usuário */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsUserMenuOpen(prev => !prev);
                  setIsMoreMenuOpen(false);
                }}
                className="w-8 h-8 rounded-full p-[1px] flex items-center justify-center transition-transform active:scale-95"
                style={{
                  background: 'var(--kaxxa-border-strong)',
                }}
                title={userInfo.name}
              >
                <span className="w-full h-full rounded-full overflow-hidden bg-[var(--kaxxa-accent)] text-white dark:text-[#06140E] border-[1.5px] border-[var(--kaxxa-canvas)] flex items-center justify-center text-[11px] font-semibold">
                  {userInfo.avatar ? (
                    <img src={userInfo.avatar} alt="Avatar" className="w-full h-full object-cover" />
                  ) : (
                    <span>{userInfo.name.slice(0, 2).toUpperCase()}</span>
                  )}
                </span>
              </button>

              {isUserMenuOpen && (
                <div
                  className="absolute right-0 top-full mt-2 w-64 rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] shadow-xl p-2 z-50 kaxxa-reveal"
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

                    <div className="my-1 border-t border-[var(--kaxxa-border)]" />

                    <button
                      type="button"
                      onClick={async e => {
                        e.preventDefault();
                        await performGlobalSignOut();
                        window.location.replace('/login');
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
          </div>
        </div>
      </header>

      {/* =========================================================================
          3. CONTEÚDO PRINCIPAL ALINHADO À SIDEBAR
      ========================================================================= */}
      <main
        className={`relative z-10 flex-1 w-full pb-24 lg:pb-10 transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${sidebarCollapsed ? 'lg:pl-[64px]' : 'lg:pl-[212px]'}`}
      >
        <div
          key={pathname}
          className="dashboard-content w-full max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 lg:pt-8"
        >
          {!['/dashboard', '/dashboard/calendario', '/dashboard/compras'].includes(pathname) && !pathname.startsWith('/dashboard/admin') && (
            <h1 className="kx-page-title hidden lg:block">{currentPageTitle}</h1>
          )}
          {children}
        </div>
      </main>

      {/* =========================================================================
          4. BARRA INFERIOR MOBILE ESTILO APP NATIVO (< 1024px)
      ========================================================================= */}
      <nav
        aria-label="Navegação mobile"
        className="kaxxa-mobile-nav lg:hidden fixed bottom-3 inset-x-3 z-40 rounded-2xl px-2 py-1.5 flex items-center justify-around"
      >
        <Link
          href="/dashboard"
          className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-medium ${
            pathname === '/dashboard' ? 'kaxxa-mobile-nav-active' : ''
          }`}
        >
          <LayoutDashboard size={17} />
          <span>Visão</span>
        </Link>

        <Link
          href="/dashboard/transacoes"
          className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-medium ${
            pathname === '/dashboard/transacoes' ? 'kaxxa-mobile-nav-active' : ''
          }`}
        >
          <Wallet size={17} />
          <span>Extrato</span>
        </Link>

        <button
          type="button"
          onClick={() => {
            setIsQuickCreateOpen(prev => !prev);
          }}
          className="kaxxa-mobile-nav-create w-11 h-11 -mt-5 rounded-2xl flex items-center justify-center"
          aria-label="Novo lançamento"
        >
          <Plus size={20} strokeWidth={2.5} />
        </button>

        <Link
          href="/dashboard/cartoes"
          className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-medium ${
            pathname === '/dashboard/cartoes' ? 'kaxxa-mobile-nav-active' : ''
          }`}
        >
          <CreditCard size={17} />
          <span>Faturas</span>
        </Link>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-medium text-[var(--kaxxa-muted)]"
        >
          <Menu size={17} />
          <span>Menu</span>
        </button>
      </nav>

      {/* DRAWER COMPLETO MOBILE */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={() => setMobileMenuOpen(false)} />
          <div className="absolute inset-y-0 right-0 max-w-[300px] w-full kaxxa-os-sidebar kaxxa-os-drawer shadow-2xl p-5 flex flex-col justify-between z-10 overflow-y-auto">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[var(--kaxxa-border)] mb-4">
                <KaxxaLogo size={22} textColor="text-[var(--kaxxa-ink)]" accentPulse={false} />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-xl text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]"
                  aria-label="Fechar menu"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-5">
                {navGroups.map(group => (
                  <div key={group.title}>
                    <h4 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--kaxxa-muted)] px-2 mb-1.5">
                      {group.title}
                    </h4>
                    <div className="flex flex-col gap-1">
                      {group.items.map(item => {
                        const active = isItemActive(item.href);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setMobileMenuOpen(false)}
                            className={`kaxxa-os-nav-item ${active ? 'kaxxa-os-nav-item-active' : ''}`}
                          >
                            <item.icon size={16} className={active ? 'text-[var(--kaxxa-accent)]' : 'text-[var(--kaxxa-muted)]'} />
                            <span>{item.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div>
                  <h4 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--kaxxa-muted)] px-2 mb-1.5">
                    Cadastros
                  </h4>
                  <div className="flex flex-col gap-1">
                    {settingsNavItems.map(sub => {
                      const active = isItemActive(sub.href);
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          onClick={() => setMobileMenuOpen(false)}
                          className={`kaxxa-os-nav-item ${active ? 'kaxxa-os-nav-item-active' : ''}`}
                        >
                          <sub.icon size={16} className={active ? 'text-[var(--kaxxa-accent)]' : 'text-[var(--kaxxa-muted)]'} />
                          <span>{sub.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>

                {adminNavItems.length > 0 && (
                  <div>
                    <h4 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--kaxxa-accent)] px-2 mb-1.5">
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
                            className={`kaxxa-os-nav-item justify-between ${active ? 'kaxxa-os-nav-item-active' : ''}`}
                          >
                            <span className="flex items-center gap-2.5">
                              <adm.icon size={16} />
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
                  window.location.replace('/login');
                }}
                className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-semibold hover:bg-rose-500/25 transition-colors"
              >
                <LogOut size={14} />
                <span>Sair da Conta</span>
              </button>
            </div>
          </div>
        </div>
      )}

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
