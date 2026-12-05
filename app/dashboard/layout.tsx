'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { PrivacyProvider, usePrivacy } from '@/app/contexts/PrivacyContext';
import { supabase, performGlobalSignOut } from '@/lib/supabase';
import {
  Search,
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
  ShoppingBasket,
} from 'lucide-react';

import { useTheme } from '@/app/contexts/ThemeContext';
import { KaxxaLogo, KaxxaKLogo } from '@/app/components/KaxxaLogo';
import { subscriptionService, getTrialRemainingText } from '@/lib/services/subscription';
import { userProfileService } from '@/lib/services/userProfile';
import { pullAllCloudDataToLocal } from '@/lib/services/cloudSync';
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
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  // Atalho global Ctrl+K / Cmd+K para busca instantânea
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Som tátil sutil + micro-ondulação esmeralda em cada clique interativo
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

  const isAdmin = isAdminEmail(userInfo.email);

  const navGroups = [
    {
      title: 'Inteligência & Fluxo',
      items: [
        { href: '/dashboard', icon: LayoutDashboard, label: 'Visão Geral' },
        { href: '/dashboard/transacoes', icon: Wallet, label: 'Extrato & Contas' },
        { href: '/dashboard/cartoes', icon: CreditCard, label: 'Faturas & Cartões' },
      ],
    },
    {
      title: 'Patrimônio & Passivo',
      items: [
        { href: '/dashboard/investimentos', icon: TrendingUp, label: 'Investimentos' },
        { href: '/dashboard/dividas', icon: Landmark, label: 'Dívidas' },
        { href: '/dashboard/terceiros', icon: Users, label: 'Terceiros' },
      ],
    },
    {
      title: 'Planejamento & Base',
      items: [
        { href: '/dashboard/compras', icon: ShoppingBasket, label: 'Listas de Compras' },
        { href: '/dashboard/metas', icon: Target, label: 'Metas & Hábitos' },
        { href: '/dashboard/configuracoes', icon: Settings, label: 'Configurações' },
      ],
    },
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
    if (pathname === '/dashboard') return 'Visão Geral & Decisões';
    if (pathname === '/dashboard/transacoes') return 'Extrato & Contas';
    if (pathname === '/dashboard/cartoes') return 'Faturas & Cartões';
    if (pathname === '/dashboard/investimentos') return 'Investimentos';
    if (pathname === '/dashboard/dividas') return 'Dívidas & Financiamentos';
    if (pathname === '/dashboard/terceiros') return 'Acertos com Terceiros';
    if (pathname === '/dashboard/compras') return 'Listas de Compras';
    if (pathname === '/dashboard/metas') return 'Metas & Hábitos';
    if (pathname === '/dashboard/configuracoes') return 'Configurações & Cadastros';
    if (pathname === '/dashboard/minha-conta') return 'Minha Conta';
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
    <div className="kaxxa-minimal-canvas relative min-h-screen w-full flex flex-col font-sans text-[var(--kaxxa-ink)] selection:bg-[var(--kaxxa-accent)] selection:text-white overflow-x-clip">
      {/* =========================================================================
          1. SIDEBAR EXECUTIVA KAXXA HORIZON OS (EXPANSÍVEL 248px <-> 76px)
      ========================================================================= */}
      <aside
        aria-label="Navegação principal"
        className={`hidden lg:flex fixed inset-y-0 left-0 z-40 flex-col justify-between kaxxa-os-sidebar transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[248px]'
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
                <span className="w-9 h-9 rounded-xl bg-[#E5F5EB] dark:bg-white/[0.06] border border-[#D4EBDD] dark:border-white/10 flex items-center justify-center">
                  <KaxxaKLogo size={20} fgColor={theme === 'dark' ? '#F2F7F5' : '#14221B'} accentColor={theme === 'dark' ? '#34D399' : '#087C54'} />
                </span>
              ) : (
                <KaxxaLogo size={24} textColor={theme === 'dark' ? 'text-[#F2F7F5]' : 'text-[#14221B]'} accentPulse={false} />
              )}
            </Link>

            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={toggleSidebar}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#75857B] dark:text-white/45 hover:text-[#087C54] dark:hover:text-white hover:bg-[#EDF7F1] dark:hover:bg-white/10 transition-colors"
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
              className="mx-auto w-9 h-7 rounded-lg flex items-center justify-center text-[#75857B] dark:text-white/45 hover:text-[#087C54] dark:hover:text-white hover:bg-[#EDF7F1] dark:hover:bg-white/10 transition-colors"
              title="Expandir menu lateral"
            >
              <PanelLeftOpen size={15} />
            </button>
          )}

          {/* BOTÃO PRINCIPAL "+ NOVO LANÇAMENTO" */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                playPopSound();
                setIsQuickCreateOpen(prev => !prev);
              }}
              className={`w-full h-10 rounded-xl kaxxa-btn-primary font-semibold text-xs flex items-center justify-center gap-2 transition-all ${
                sidebarCollapsed ? 'px-0' : 'px-3.5'
              }`}
              title="Novo lançamento rápido"
            >
              <Plus
                size={16}
                strokeWidth={2.4}
                className={`transition-transform duration-200 ${isQuickCreateOpen ? 'rotate-45' : ''}`}
              />
              {!sidebarCollapsed && <span>Novo lançamento</span>}
            </button>
          </div>
        </div>

        {/* SEÇÕES ORGANIZADAS DE NAVEGAÇÃO */}
        <nav className="flex-1 overflow-y-auto no-scrollbar px-3 py-1 space-y-5">
          {navGroups.map(group => (
            <div key={group.title} className="space-y-1">
              {!sidebarCollapsed && (
                <span className="block px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#91A097] dark:text-white/35">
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
                        active ? 'text-[#087C54] dark:text-[#34D399]' : 'text-[#82928A] dark:text-white/55 group-hover:text-[#087C54] dark:group-hover:text-white/90'
                      }`}
                    />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}

                    {sidebarCollapsed && (
                      <span className="pointer-events-none absolute left-[68px] top-1/2 -translate-y-1/2 px-2.5 py-1.5 rounded-lg bg-[#0D1713] border border-white/10 text-white text-xs font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity shadow-xl z-50">
                        {item.label}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}

          {adminNavItems.length > 0 && (
            <div className="space-y-1 pt-2 border-t border-[#E7ECE9] dark:border-white/[0.07]">
              {!sidebarCollapsed && (
                <span className="block px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#087C54]/80 dark:text-[#34D399]/80">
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
                      className={`shrink-0 ${active ? 'text-[#087C54] dark:text-[#34D399]' : 'text-[#82928A] dark:text-white/55 group-hover:text-[#087C54] dark:group-hover:text-white'}`}
                    />
                    {!sidebarCollapsed && <span className="truncate">{adm.label}</span>}
                  </Link>
                );
              })}
            </div>
          )}
        </nav>

        {/* RODAPÉ DA SIDEBAR: CONTA DO USUÁRIO */}
        <div className="p-3 border-t border-[#E7ECE9] dark:border-white/[0.07]">
          <Link
            href="/dashboard/minha-conta"
            className={`flex items-center gap-2.5 p-2 rounded-xl hover:bg-[#EDF7F1] dark:hover:bg-white/[0.06] transition-colors ${
              sidebarCollapsed ? 'justify-center' : ''
            }`}
            title="Minha Conta e Assinatura"
          >
            <span className="w-8 h-8 rounded-full overflow-hidden bg-gradient-to-br from-[#0F6E4A] to-[#10B981] text-white flex items-center justify-center text-xs font-semibold shrink-0 ring-2 ring-[#E3EEE7] dark:ring-white/10">
              {userInfo.avatar ? (
                <img src={userInfo.avatar} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                <span>{userInfo.name.slice(0, 2).toUpperCase()}</span>
              )}
            </span>

            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#14221B] dark:text-white truncate leading-tight">{userInfo.name}</p>
                <p className="text-[10.5px] text-[#087C54] dark:text-[#34D399] truncate mt-0.5">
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
            className={`kaxxa-pop-in fixed z-50 w-[272px] rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] shadow-2xl p-2 text-[var(--kaxxa-ink)] bottom-20 left-1/2 -translate-x-1/2 lg:bottom-auto lg:translate-x-0 lg:top-[108px] ${
              sidebarCollapsed ? 'lg:left-[86px]' : 'lg:left-[258px]'
            }`}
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
                    playPopSound();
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
        className={`sticky top-0 z-30 w-full kaxxa-os-topbar transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[248px]'
        }`}
      >
        <div className="w-full max-w-[1720px] mx-auto h-[58px] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          {/* ESQUERDA: Logo Mobile + Breadcrumb da Página + Status Ao Vivo */}
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/dashboard" className="lg:hidden flex items-center shrink-0 mr-1">
              <KaxxaLogo size={21} accentPulse={false} />
            </Link>

            <div className="flex items-center gap-2 text-xs sm:text-[13px] min-w-0">
              <span className="hidden sm:inline text-[var(--kaxxa-muted)]">Kaxxa</span>
              <span className="hidden sm:inline text-[var(--kaxxa-muted)] opacity-45">/</span>
              <span className="font-semibold text-[var(--kaxxa-ink)] truncate">{currentPageTitle}</span>
            </div>

            <span className="hidden md:inline-flex items-center gap-1.5 ml-2 px-2 py-0.5 rounded-full bg-emerald-500/10 text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Sincronizado
            </span>
          </div>

          {/* DIREITA: Busca (Ctrl+K) + Atalhos de Cadastros + Privacidade + Tema + Avatar */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsCommandPaletteOpen(true)}
              className="hidden sm:flex items-center justify-between gap-3 w-48 md:w-60 h-9 px-3 rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] text-xs text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors shadow-2xs"
              title="Buscar no Kaxxa (Ctrl + K)"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search size={13.5} strokeWidth={1.9} />
                <span>Buscar páginas ou ações…</span>
              </span>
              <kbd className="hidden md:inline-block px-1.5 py-0.5 text-[10px] font-mono rounded-md bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)]">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setIsCommandPaletteOpen(true)}
              className="sm:hidden w-9 h-9 rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] flex items-center justify-center text-[var(--kaxxa-ink)]"
              title="Pesquisar"
            >
              <Search size={15} />
            </button>

            {/* Atalhos Rápidos de Cadastros */}
            <div className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => {
                  setIsMoreMenuOpen(prev => !prev);
                  setIsUserMenuOpen(false);
                }}
                className="h-9 px-2.5 rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] text-xs font-medium text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] flex items-center gap-1.5 transition-colors"
                title="Cadastros e Organização"
              >
                <Settings size={14} />
                <span className="hidden xl:inline">Cadastros</span>
              </button>

              {isMoreMenuOpen && (
                <div
                  className="absolute right-0 top-full mt-2 w-56 rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] shadow-xl p-1.5 z-50"
                  onMouseLeave={() => setIsMoreMenuOpen(false)}
                >
                  <span className="px-2.5 py-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--kaxxa-muted)]">
                    Cadastros rápidos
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
                            ? 'kaxxa-accent-bg-soft font-semibold'
                            : 'text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]'
                        }`}
                      >
                        <sub.icon size={14} className={active ? 'kaxxa-accent-text' : 'text-[var(--kaxxa-muted)]'} />
                        <span>{sub.label}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Privacidade */}
            <button
              type="button"
              onClick={togglePrivacy}
              className={`h-9 px-2.5 rounded-xl border flex items-center gap-1.5 text-xs font-medium transition-all ${
                isConcealed
                  ? 'bg-[var(--kaxxa-ink)] text-[var(--kaxxa-canvas)] border-transparent'
                  : 'bg-[var(--kaxxa-surface)] border-[var(--kaxxa-border-strong)] text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)]'
              }`}
              title={isConcealed ? 'Mostrar valores' : 'Ocultar valores'}
            >
              {isConcealed ? <EyeOff size={14} /> : <Eye size={14} />}
              <span className="hidden xl:inline">{isConcealed ? 'Oculto' : 'Visível'}</span>
            </button>

            {/* Tema Claro / Escuro */}
            <button
              type="button"
              onClick={toggleTheme}
              className="w-9 h-9 rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] flex items-center justify-center text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-all"
              title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
            >
              {theme === 'dark' ? <Sun size={15} className="text-amber-400" /> : <Moon size={15} />}
            </button>

            {/* Menu Usuário */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsUserMenuOpen(prev => !prev);
                  setIsMoreMenuOpen(false);
                }}
                className="w-9 h-9 rounded-full p-[2px] flex items-center justify-center transition-transform active:scale-95"
                style={{
                  background: 'conic-gradient(from 210deg, #059669, #10B981, #34D399, #059669)',
                }}
                title={userInfo.name}
              >
                <span className="w-full h-full rounded-full overflow-hidden bg-[#0D1713] text-white border-[1.5px] border-[var(--kaxxa-canvas)] flex items-center justify-center text-[11px] font-semibold">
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
          </div>
        </div>
      </header>

      {/* =========================================================================
          3. CONTEÚDO PRINCIPAL ALINHADO À SIDEBAR
      ========================================================================= */}
      <main
        className={`relative z-10 flex-1 w-full pb-24 lg:pb-10 transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[248px]'
        }`}
      >
        <div
          key={pathname}
          className="dashboard-content w-full max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 pt-5"
        >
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
            playPopSound();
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
              <div className="flex items-center justify-between pb-4 border-b border-white/10 mb-4">
                <KaxxaLogo size={22} textColor="text-[#F2F7F5]" accentPulse={false} />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-xl text-white/60 hover:text-white hover:bg-white/10"
                  aria-label="Fechar menu"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-5">
                {navGroups.map(group => (
                  <div key={group.title}>
                    <h4 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40 px-2 mb-1.5">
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
                            <item.icon size={16} className={active ? 'text-[#34D399]' : 'text-white/60'} />
                            <span>{item.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div>
                  <h4 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40 px-2 mb-1.5">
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
                          <sub.icon size={16} className={active ? 'text-[#34D399]' : 'text-white/60'} />
                          <span>{sub.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>

                {adminNavItems.length > 0 && (
                  <div>
                    <h4 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#34D399] px-2 mb-1.5">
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

            <div className="pt-4 border-t border-white/10 mt-4">
              <button
                type="button"
                onClick={async e => {
                  e.preventDefault();
                  await performGlobalSignOut();
                  router.push('/login');
                }}
                className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-rose-500/15 text-rose-300 text-xs font-semibold hover:bg-rose-500/25 transition-colors"
              >
                <LogOut size={14} />
                <span>Sair da Conta</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Busca Global (Ctrl+K ou Lupa) */}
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
