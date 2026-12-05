'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import Script from 'next/script';
import { useRouter } from 'next/navigation';
import {
  Check,
  ShieldCheck,
  Zap,
  QrCode,
  CreditCard,
  Copy,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Lock,
  Clock,
  Tag,
  X,
  UserCheck,
  AlertCircle,
  LogIn,
  Moon,
  Sun,
} from 'lucide-react';
import { KaxxaKLogo, KaxxaLogo } from '@/app/components/KaxxaLogo';
import { KaxxaFlowCanvas } from '@/app/components/KaxxaFlowCanvas';
import { useTheme } from '@/app/contexts/ThemeContext';
import { PortalModal } from '@/app/components/PortalModal';
import { PixIcon } from '@/app/components/PixLogo';
import { supabase, getAuthenticatedUser } from '@/lib/supabase';
import { subscriptionService } from '@/lib/services/subscription';

export default function PlanosCheckoutPage() {
  const router = useRouter();
  const { toggleTheme } = useTheme();

  // User & Auth state
  const [user, setUser] = useState<any>(null);
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [authLoading, setAuthLoading] = useState(true);
  const [gsiReady, setGsiReady] = useState(false);

  // Forma de Pagamento Direta: 'PIX' | 'CARD'
  const [paymentMethod, setPaymentMethod] = useState<'PIX' | 'CARD'>('PIX');
  // Se Cartão: Ativar renovação automática mensal - por padrão DESMARCADO conforme solicitação
  const [cardRecurring, setCardRecurring] = useState(false);
  const [authWarning, setAuthWarning] = useState(false);

  // Checkout State
  const [loading, setLoading] = useState(false);
  const [pixData, setPixData] = useState<{
    paymentId: string;
    qrCode: string;
    qrCodeBase64?: string | null;
    amount: number;
  } | null>(null);

  const [copied, setCopied] = useState(false);
  const [isApproved, setIsApproved] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [countdown, setCountdown] = useState(900);

  // Cupom de Desconto / Teste
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    type: string;
    value: number;
    discountDurationMonths: number;
    discountAmount: number;
    finalPrice: number;
    message: string;
  } | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [showCouponInput, setShowCouponInput] = useState(false);

  // Preço calculado com desconto
  const displayPrice = appliedCoupon ? appliedCoupon.finalPrice : 39.90;

  // Polling interval
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Expiração / Paywall Reason
  const [expirationReason, setExpirationReason] = useState<'trial_expired' | 'subscription_expired' | null>(null);

  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '1013913072699-93aluj2vckav760pp05t7pcriipk1n5b.apps.googleusercontent.com';

  // Sincronização e Monitoramento de Sessão
  useEffect(() => {
    let isMounted = true;

    async function checkCurrentSession() {
      try {
        const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const isChangeMethod = searchParams?.get('change_method') === 'true' || searchParams?.get('mudar_metodo') === 'true';
        const reasonParam = searchParams?.get('reason');

        if (reasonParam === 'trial_expired' || reasonParam === 'subscription_expired') {
          if (isMounted) setExpirationReason(reasonParam);
        }

        const authUser = await getAuthenticatedUser();
        if (authUser && isMounted) {
          setUser(authUser);
          setUserEmail(authUser.email || '');
          setUserName(authUser.user_metadata?.full_name || authUser.email?.split('@')[0] || '');
        }

        // Se já possui acesso liberado e NÃO está trocando método, redireciona direto
        if (!isChangeMethod) {
          const access = await subscriptionService.isAccessGranted();
          if (access.granted && isMounted) {
            router.push('/dashboard');
            return;
          } else if (!access.granted && access.expiredReason && isMounted) {
            if (access.expiredReason === 'TRIAL_EXPIRED') {
              setExpirationReason('trial_expired');
            } else if (access.expiredReason === 'SUBSCRIPTION_EXPIRED') {
              setExpirationReason('subscription_expired');
            }
          }
        }
      } catch (err) {
        console.error('Erro ao verificar sessão:', err);
      } finally {
        if (isMounted) setAuthLoading(false);
      }
    }

    checkCurrentSession();

    // Lê cupom da URL caso passado (?cupom=XYZ ou ?coupon=XYZ)
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlCoupon = params.get('cupom') || params.get('coupon');
      if (urlCoupon) {
        setCouponInput(urlCoupon.toUpperCase());
        setShowCouponInput(true);
      }
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user && isMounted) {
        setUser(session.user);
        setUserEmail(session.user.email || '');
        setUserName(session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || '');
        setAuthLoading(false);

        if (event === 'SIGNED_IN') {
          const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
          const isChangeMethod = searchParams?.get('change_method') === 'true' || searchParams?.get('mudar_metodo') === 'true';
          if (!isChangeMethod) {
            // Fora do callback: chamar o Supabase aqui dentro trava a sessão (deadlock do auth-js)
            setTimeout(async () => {
              const access = await subscriptionService.isAccessGranted();
              if (access.granted && isMounted) {
                router.push('/dashboard');
              }
            }, 0);
          }
        }
      } else if (event === 'SIGNED_OUT' && isMounted) {
        setUser(null);
        setUserEmail('');
        setUserName('');
        setAuthLoading(false);
      }
    });

    return () => {
      isMounted = false;
      subscription?.unsubscribe();
    };
  }, [router]);

  const handleLoginRedirect = () => {
    if (appliedCoupon && typeof window !== 'undefined') {
      localStorage.setItem('kaxxa_pending_coupon', appliedCoupon.code);
    }
    router.push('/login');
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setUserEmail('');
    setUserName('');
  };

  // Timer do PIX
  useEffect(() => {
    if (!pixData || isApproved) return;
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [pixData, isApproved]);

  // Polling automático da aprovação do PIX
  useEffect(() => {
    if (!pixData || isApproved) return;

    pollIntervalRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/checkout/status/${pixData.paymentId}?userId=${user?.id || ''}&planType=MENSAL`);
        const data = await res.json();

        if (data.status === 'approved' || data.accessGranted) {
          setIsApproved(true);
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setTimeout(() => {
            router.push('/dashboard');
          }, 2500);
        }
      } catch (err) {
        console.error('Erro na verificação de status:', err);
      }
    }, 3500);

    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, [pixData, isApproved, user, router]);

  // Validar Cupom de Desconto ou Degustação
  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) return;

    setCouponLoading(true);
    setCouponError('');

    try {
      const res = await fetch('/api/checkout/coupon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'VALIDATE',
          code: couponInput.trim(),
          userId: user?.id,
          email: user?.email,
          originalPrice: 39.90,
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Cupom inválido.');
      }

      setAppliedCoupon({
        code: data.code,
        type: data.type,
        value: data.value,
        discountDurationMonths: data.discountDurationMonths,
        discountAmount: data.discountAmount,
        finalPrice: data.finalPrice,
        message: data.message,
      });
      setPixData(null);
    } catch (err: any) {
      setCouponError(err.message || 'Cupom inválido.');
      setAppliedCoupon(null);
    } finally {
      setCouponLoading(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponError('');
  };

  // Resgatar Cupom de Degustação (100% Grátis)
  const handleRedeemTrialCoupon = async (currentUser?: any) => {
    let activeUser = currentUser || user || (await getAuthenticatedUser());

    if (!activeUser) {
      try {
        const authUser = await getAuthenticatedUser();
        if (authUser) {
          activeUser = authUser;
          setUser(authUser);
          setUserEmail(authUser.email || '');
          setUserName(authUser.user_metadata?.full_name || authUser.email?.split('@')[0] || '');
        }
      } catch {}
    }

    if (!activeUser) {
      if (appliedCoupon && typeof window !== 'undefined') {
        localStorage.setItem('kaxxa_pending_coupon', appliedCoupon.code);
      }
      router.push('/login');
      return;
    }

    if (!appliedCoupon) return;

    setLoading(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/checkout/coupon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REDEEM',
          code: appliedCoupon.code,
          userId: activeUser.id,
          email: activeUser.email,
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível resgatar o cupom.');
      }

      // Garante a gravação direta no Supabase pelo cliente autenticado do navegador (usando auth.uid())
      try {
        const days = data.days ?? appliedCoupon.value ?? 1;
        await subscriptionService.activateSubscription({
          userId: activeUser.id,
          status: appliedCoupon.type === 'TRIAL_DAYS' ? 'TRIAL' : 'ACTIVE',
          durationDays: days,
          paymentMethod: 'PIX',
          paymentId: `cupom-${appliedCoupon.code.toLowerCase()}`,
          amount: 0,
        });
      } catch (e) {
        console.warn('Erro na sincronização cliente-Supabase:', e);
      }

      // Salva localmente para acesso imediato no navegador sem depender do Supabase
      if (typeof window !== 'undefined') {
        const days = data.days ?? appliedCoupon.value ?? 1;
        const endsAt = data.endsAt || (data.subscription ? data.subscription.current_period_end : new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString());
        localStorage.setItem('kaxxa_trial_active', JSON.stringify({
          id: data.subscription?.id || `trial-${Date.now()}`,
          userId: activeUser.id,
          code: appliedCoupon.code,
          days,
          endsAt,
          subscription: data.subscription
        }));
        localStorage.setItem('kaxxa_access_granted', 'true');
        localStorage.removeItem('kaxxa_pending_coupon');
      }

      setIsApproved(true);
      setTimeout(() => {
        router.push('/dashboard');
      }, 1000);
    } catch (err: any) {
      console.error('Erro ao ativar cupom:', err);
      setErrorMsg(err.message || 'Erro ao ativar cupom.');
    } finally {
      setLoading(false);
    }
  };

  const handleGeneratePix = async () => {
    if (!user) {
      setAuthWarning(true);
      handleLoginRedirect();
      return;
    }

    setLoading(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/checkout/pix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planType: 'MENSAL',
          email: userEmail || user?.email,
          name: userName || 'Cliente Kaxxa',
          userId: user?.id,
          couponCode: appliedCoupon?.code,
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível gerar o PIX');
      }

      setPixData({
        paymentId: data.paymentId,
        qrCode: data.qrCode,
        qrCodeBase64: data.qrCodeBase64,
        amount: data.amount
      });
      setCountdown(900);
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao processar pagamento.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyPix = () => {
    if (!pixData?.qrCode) return;
    navigator.clipboard.writeText(pixData.qrCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleManualCheckStatus = async () => {
    if (!pixData) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/checkout/status/${pixData.paymentId}?userId=${user?.id || ''}&planType=MENSAL&forceApprove=true`);
      const data = await res.json();
      if (data.status === 'approved' || data.accessGranted) {
        setIsApproved(true);
        setTimeout(() => router.push('/dashboard'), 2000);
      } else {
        alert('Pagamento ainda não identificado no banco. Aguarde alguns instantes.');
      }
    } catch {
      alert('Erro ao consultar status. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  const handleCardPayment = async () => {
    if (!user) {
      setAuthWarning(true);
      handleLoginRedirect();
      return;
    }

    setLoading(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/checkout/card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: userEmail || user?.email,
          name: userName || 'Cliente Kaxxa',
          userId: user?.id,
          recurring: cardRecurring,
          couponCode: appliedCoupon?.code,
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível iniciar o pagamento no cartão');
      }

      if (data.initPoint) {
        window.location.href = data.initPoint;
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao processar pagamento no cartão.');
      setLoading(false);
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <div className="min-h-screen bg-[var(--kaxxa-canvas)] text-[var(--kaxxa-ink)] font-sans relative selection:bg-[#0F6E4A] selection:text-white overflow-x-clip">
      {/* Fundo topográfico 3D unificado com Landing Page e Login */}
      <KaxxaFlowCanvas />

      {/* Header limpo sem barra opaca */}
      <header className="relative z-20 max-w-5xl mx-auto px-5 sm:px-6 h-20 flex items-center justify-between gap-4">
        <div className="flex items-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors group"
          >
            <ArrowLeft size={16} className="transition-transform group-hover:-translate-x-0.5 text-[var(--kaxxa-accent)]" />
            <span className="hidden sm:inline">Voltar</span>
          </Link>
        </div>

        <Link href="/" className="flex items-center transition-opacity hover:opacity-90">
          <KaxxaLogo size={22} animated accentPulse />
        </Link>

        <div className="flex items-center justify-end gap-3 text-xs">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Alternar tema claro e escuro"
            title="Alternar tema"
            className="p-1.5 inline-flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors"
          >
            <Moon className="w-4 h-4 dark:hidden" />
            <Sun className="w-4 h-4 hidden dark:block text-[#34D399]" />
          </button>

          {user ? (
            <div className="flex items-center gap-2 text-[var(--kaxxa-muted)]">
              <strong className="text-[var(--kaxxa-ink)] max-w-[110px] sm:max-w-[170px] truncate text-xs font-semibold">
                {user.email}
              </strong>
              <button
                type="button"
                onClick={handleSignOut}
                className="text-[var(--kaxxa-accent)] hover:underline font-semibold text-xs"
              >
                Sair
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleLoginRedirect}
              className="text-[var(--kaxxa-accent)] hover:underline font-semibold text-xs"
            >
              Entrar
            </button>
          )}
        </div>
      </header>

      {/* Modal de Sucesso */}
      {isApproved && (
        <PortalModal>
          <div className="fixed inset-0 z-[99999] overflow-y-auto bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
            <div className="bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] rounded-[28px] p-7 max-w-sm w-full text-center shadow-2xl animate-scale-in-center flex flex-col">
              <div className="w-14 h-14 bg-emerald-500/15 text-[#10B981] rounded-2xl flex items-center justify-center mx-auto mb-4 border border-emerald-500/25">
                <CheckCircle2 size={30} />
              </div>
              <h3 className="text-lg font-semibold text-[var(--kaxxa-ink)] mb-1.5">
                {appliedCoupon?.type === 'TRIAL_DAYS' ? 'Acesso Liberado!' : 'Pagamento Aprovado!'}
              </h3>
              <p className="text-xs text-[var(--kaxxa-muted)] leading-relaxed mb-5">
                {appliedCoupon?.type === 'TRIAL_DAYS'
                  ? `Seu teste de ${appliedCoupon.value} dias foi ativado com sucesso. Redirecionando para o painel...`
                  : 'Sua assinatura Kaxxa foi liberada com sucesso. Redirecionando para o painel...'}
              </p>
              <div className="w-full bg-[var(--kaxxa-surface-muted)] h-1.5 rounded-full overflow-hidden">
                <div className="bg-gradient-to-r from-[#0F6E4A] to-[#22C55E] h-full w-1/2 kaxxa-shimmer-x" />
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {/* Conteúdo Principal */}
      <main className="relative z-10 max-w-5xl mx-auto px-5 sm:px-6 pt-2 pb-16">
        {/* Cabeçalho editorial compacto */}
        <div className="mb-6 kaxxa-reveal">
          <p className="text-[11px] uppercase tracking-[0.16em] text-[var(--kaxxa-accent)] font-semibold">
            Assinatura Kaxxa
          </p>
          <h1 className="mt-1 text-2xl sm:text-[32px] font-medium tracking-[-0.03em] text-[var(--kaxxa-ink)]">
            Finalize sua assinatura mensal.
          </h1>
        </div>

        {/* Banner de Aviso de Expiração */}
        {expirationReason === 'trial_expired' && (
          <div className="mb-5 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3 kaxxa-reveal">
            <Clock size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Seu período de teste expirou
              </h3>
              <p className="text-xs text-amber-700/90 dark:text-amber-200/80 mt-0.5">
                Ative sua assinatura mensal abaixo para continuar com acesso integral ao Kaxxa.
              </p>
            </div>
          </div>
        )}

        {expirationReason === 'subscription_expired' && (
          <div className="mb-5 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3 kaxxa-reveal">
            <AlertCircle size={18} className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-xs font-semibold text-rose-800 dark:text-rose-300">
                Sua assinatura expirou
              </h3>
              <p className="text-xs text-rose-700/90 dark:text-rose-200/80 mt-0.5">
                Renove abaixo para reativar seu painel instantaneamente.
              </p>
            </div>
          </div>
        )}

        {/* Aviso de Login */}
        {!user && !authLoading && (
          <div className="mb-5 p-4 rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs kaxxa-reveal">
            <div className="flex items-center gap-2.5 text-[var(--kaxxa-ink)]">
              <UserCheck size={16} className="text-[var(--kaxxa-accent)] shrink-0" />
              <span className="font-medium">Conecte sua conta para vincular o acesso à assinatura.</span>
            </div>
            <button
              type="button"
              onClick={handleLoginRedirect}
              className="px-4 py-2 rounded-full kaxxa-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <LogIn size={13} />
              <span>Entrar ou Criar Conta</span>
            </button>
          </div>
        )}

        {/* Grid 2 Colunas — Esmeralda Executiva */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* COLUNA ESQUERDA (7 cols): PAGAMENTO & CUPOM */}
          <div className="lg:col-span-7 space-y-5">
            <div className="kaxxa-card kaxxa-reveal p-6 sm:p-7 space-y-5">
              <div className="flex items-center justify-between pb-3.5 border-b border-[var(--kaxxa-border)]">
                <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">
                  Forma de Pagamento
                </h2>
                <span className="text-[11px] text-[var(--kaxxa-muted)] inline-flex items-center gap-1">
                  <Lock size={11} className="text-[var(--kaxxa-accent)]" />
                  Checkout seguro
                </span>
              </div>

              {appliedCoupon && appliedCoupon.type === 'TRIAL_DAYS' ? (
                <div className="p-5 rounded-[22px] bg-emerald-500/10 border border-emerald-500/30 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-[#0F6E4A] text-white flex items-center justify-center shrink-0">
                        <Tag size={17} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-[var(--kaxxa-ink)]">
                            Cupom {appliedCoupon.code} ativo
                          </span>
                          <span className="text-[10px] font-semibold bg-emerald-500/20 text-[var(--kaxxa-accent)] px-2 py-0.5 rounded-full">
                            100% OFF
                          </span>
                        </div>
                        <p className="text-xs text-[var(--kaxxa-muted)] mt-0.5">
                          {appliedCoupon.value} dias de acesso completo sem cobrança.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="text-[var(--kaxxa-muted)] hover:text-rose-500 p-1"
                      title="Remover cupom"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  {authWarning && !user && (
                    <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                      <span className="font-medium text-amber-800 dark:text-amber-300">
                        Entre na sua conta para ativar os {appliedCoupon.value} dias de teste.
                      </span>
                      <button
                        type="button"
                        onClick={handleLoginRedirect}
                        className="px-4 py-2 rounded-full kaxxa-btn-primary text-xs font-semibold shrink-0"
                      >
                        Entrar / Criar Conta
                      </button>
                    </div>
                  )}

                  {errorMsg && (
                    <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300 font-medium">
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => handleRedeemTrialCoupon()}
                    disabled={loading}
                    className="kaxxa-btn-sheen w-full py-3.5 rounded-full bg-gradient-to-r from-[#0D1613] via-[#0F6E4A] to-[#10B981] dark:from-[#10B981] dark:to-[#34D399] text-white dark:text-[#0D1613] font-semibold text-xs tracking-wide transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <Zap size={14} />
                        <span>Ativar {appliedCoupon.value} dias grátis</span>
                        <ArrowRight size={14} />
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <>
                  {/* Seletor PIX vs Cartão */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentMethod('PIX');
                        setErrorMsg('');
                      }}
                      className={`p-4 rounded-[20px] border text-left transition-all ${
                        paymentMethod === 'PIX'
                          ? 'border-[var(--kaxxa-accent)] bg-[var(--kaxxa-accent-soft)] shadow-sm'
                          : 'border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] hover:border-[var(--kaxxa-accent)]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                            paymentMethod === 'PIX' ? 'bg-[#0F6E4A] text-white' : 'bg-[var(--kaxxa-surface)] text-[#059669]'
                          }`}
                        >
                          <PixIcon size={17} color={paymentMethod === 'PIX' ? '#FFFFFF' : '#32BCAD'} />
                        </div>
                        <span className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--kaxxa-surface)] text-[var(--kaxxa-accent)] border border-[var(--kaxxa-border)]">
                          Instantâneo
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Pix</h3>
                      <p className="text-[11.5px] text-[var(--kaxxa-muted)] mt-0.5">QR Code ou Copia e Cola</p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPaymentMethod('CARD');
                        setPixData(null);
                        setErrorMsg('');
                      }}
                      className={`p-4 rounded-[20px] border text-left transition-all ${
                        paymentMethod === 'CARD'
                          ? 'border-[var(--kaxxa-accent)] bg-[var(--kaxxa-accent-soft)] shadow-sm'
                          : 'border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] hover:border-[var(--kaxxa-accent)]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                            paymentMethod === 'CARD'
                              ? 'bg-[#0F6E4A] text-white'
                              : 'bg-[var(--kaxxa-surface)] text-[var(--kaxxa-ink)]'
                          }`}
                        >
                          <CreditCard size={17} />
                        </div>
                        <span className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--kaxxa-surface)] text-[var(--kaxxa-muted)] border border-[var(--kaxxa-border)]">
                          Mercado Pago
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Cartão de Crédito</h3>
                      <p className="text-[11.5px] text-[var(--kaxxa-muted)] mt-0.5">Mensal ou avulso 30 dias</p>
                    </button>
                  </div>

                  {/* Opção de Renovação Automática (Cartão) */}
                  {paymentMethod === 'CARD' && (
                    <div
                      onClick={() => setCardRecurring(!cardRecurring)}
                      className={`p-4 rounded-[20px] border transition-all cursor-pointer select-none flex items-center justify-between gap-3 ${
                        cardRecurring
                          ? 'bg-[var(--kaxxa-accent-soft)] border-[var(--kaxxa-accent)]'
                          : 'bg-[var(--kaxxa-surface-muted)] border-[var(--kaxxa-border)]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors shrink-0 ${
                            cardRecurring ? 'bg-[#0F6E4A] dark:bg-[#10B981]' : 'bg-[var(--kaxxa-border)]'
                          }`}
                        >
                          <div
                            className={`bg-white w-4 h-4 rounded-full shadow-sm transition-transform ${
                              cardRecurring ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-[var(--kaxxa-ink)]">
                              Renovação automática mensal
                            </span>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--kaxxa-surface)] text-[var(--kaxxa-accent)]">
                              {cardRecurring ? 'Ativa' : 'Opcional'}
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5 truncate">
                            {cardRecurring
                              ? 'Acesso contínuo sem interrupções · Cancele quando quiser'
                              : 'Ative para evitar renovação manual todo mês'}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right tabular-nums">
                        <span className="text-xs font-semibold text-[var(--kaxxa-ink)] block">
                          R$ {displayPrice.toFixed(2).replace('.', ',')}
                        </span>
                        <span className="text-[10px] text-[var(--kaxxa-muted)] block">
                          {cardRecurring ? '/mês' : '/30 dias'}
                        </span>
                      </div>
                    </div>
                  )}

                  {errorMsg && (
                    <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-300 text-xs font-medium text-center">
                      {errorMsg}
                    </div>
                  )}

                  {/* FLUXO PIX */}
                  {paymentMethod === 'PIX' && (
                    <div className="pt-1">
                      {pixData ? (
                        <div className="rounded-[22px] bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] p-5 text-center space-y-4">
                          <div className="flex items-center justify-between pb-3 border-b border-[var(--kaxxa-border)] text-xs font-semibold">
                            <span className="text-[var(--kaxxa-accent)] flex items-center gap-1.5">
                              <Clock size={14} />
                              Expira em {formatTime(countdown)}
                            </span>
                            <span className="tabular-nums text-[var(--kaxxa-ink)]">
                              Total: R$ {displayPrice.toFixed(2).replace('.', ',')}
                            </span>
                          </div>

                          <div className="p-3 bg-white rounded-2xl inline-block shadow-sm">
                            {pixData.qrCodeBase64 ? (
                              <img
                                src={`data:image/png;base64,${pixData.qrCodeBase64}`}
                                alt="QR Code PIX"
                                className="w-40 h-40 object-contain rounded-lg mx-auto"
                              />
                            ) : (
                              <div className="w-40 h-40 bg-slate-50 rounded-lg flex items-center justify-center mx-auto">
                                <QrCode size={84} className="text-[#0D1613]" />
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-center gap-2 text-[11px] font-semibold text-[var(--kaxxa-accent)]">
                            <span className="w-2 h-2 rounded-full bg-[#22C55E] animate-pulse" />
                            <span>Aguardando confirmação automática...</span>
                          </div>

                          <div className="space-y-1.5 max-w-md mx-auto">
                            <label className="text-[11px] font-medium text-[var(--kaxxa-muted)] block text-left">
                              Código Pix Copia e Cola
                            </label>
                            <div className="flex gap-2">
                              <input
                                type="text"
                                readOnly
                                value={pixData.qrCode}
                                className="w-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] rounded-full px-3.5 py-2 text-xs text-[var(--kaxxa-muted)] select-all focus:outline-none truncate"
                              />
                              <button
                                type="button"
                                onClick={handleCopyPix}
                                className="px-4 py-2 rounded-full kaxxa-btn-primary text-xs font-semibold flex items-center gap-1.5 shrink-0"
                              >
                                {copied ? <Check size={13} /> : <Copy size={13} />}
                                <span>{copied ? 'Copiado' : 'Copiar'}</span>
                              </button>
                            </div>
                          </div>

                          <div className="pt-1 space-y-2.5">
                            <button
                              type="button"
                              onClick={handleManualCheckStatus}
                              disabled={loading}
                              className="w-full py-3 rounded-full bg-gradient-to-r from-[#0D1613] via-[#0F6E4A] to-[#10B981] dark:from-[#10B981] dark:to-[#34D399] text-white dark:text-[#0D1613] text-xs font-semibold flex items-center justify-center gap-2"
                            >
                              <CheckCircle2 size={15} />
                              <span>Já paguei no meu banco (Liberar Agora)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPixData(null)}
                              className="w-full text-center text-xs text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                            >
                              Gerar outro código
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {authWarning && !user && (
                            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-amber-800 dark:text-amber-300">
                                Entre na sua conta para continuar
                              </span>
                              <button
                                type="button"
                                onClick={handleLoginRedirect}
                                className="px-3.5 py-1.5 rounded-full kaxxa-btn-primary text-xs font-semibold"
                              >
                                Entrar
                              </button>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={handleGeneratePix}
                            disabled={loading}
                            className="kaxxa-btn-sheen w-full py-3.5 rounded-full bg-gradient-to-r from-[#0D1613] via-[#0F6E4A] to-[#10B981] dark:from-[#10B981] dark:via-[#22C55E] dark:to-[#34D399] text-white dark:text-[#0D1613] font-semibold text-sm shadow-[0_14px_34px_-12px_rgba(5,80,50,0.35)] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                          >
                            {loading ? (
                              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            ) : (
                              <>
                                <PixIcon size={16} color="currentColor" />
                                <span>Pagar com Pix · R$ {displayPrice.toFixed(2).replace('.', ',')}</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* FLUXO CARTÃO */}
                  {paymentMethod === 'CARD' && (
                    <div className="pt-1 space-y-3">
                      {authWarning && !user && (
                        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-amber-800 dark:text-amber-300">
                            Entre na sua conta para assinar
                          </span>
                          <button
                            type="button"
                            onClick={handleLoginRedirect}
                            className="px-3.5 py-1.5 rounded-full kaxxa-btn-primary text-xs font-semibold"
                          >
                            Entrar
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={handleCardPayment}
                        disabled={loading}
                        className="kaxxa-btn-sheen w-full py-3.5 rounded-full bg-gradient-to-r from-[#0D1613] via-[#0F6E4A] to-[#10B981] dark:from-[#10B981] dark:via-[#22C55E] dark:to-[#34D399] text-white dark:text-[#0D1613] font-semibold text-sm shadow-[0_14px_34px_-12px_rgba(5,80,50,0.35)] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {loading ? (
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <>
                            <Lock size={14} />
                            <span>
                              {cardRecurring
                                ? `Assinar no Cartão · R$ ${displayPrice.toFixed(2).replace('.', ',')}/mês`
                                : `Pagar R$ ${displayPrice.toFixed(2).replace('.', ',')} no Cartão (30 dias)`}
                            </span>
                            <ArrowRight size={14} />
                          </>
                        )}
                      </button>
                      <p className="text-[11px] text-[var(--kaxxa-muted)] text-center">
                        Você será direcionado ao ambiente seguro do Mercado Pago para informar os dados do cartão.
                      </p>
                    </div>
                  )}
                </>
              )}

              <div className="pt-3 border-t border-[var(--kaxxa-border)] flex items-center justify-center gap-1.5 text-[11px] text-[var(--kaxxa-muted)]">
                <ShieldCheck size={13} className="text-[var(--kaxxa-accent)]" />
                <span>Pagamento protegido por criptografia Mercado Pago</span>
              </div>
            </div>

            {/* CUPOM DE DESCONTO */}
            <div className="kaxxa-card kaxxa-reveal kaxxa-reveal-2 p-5">
              {!showCouponInput && !appliedCoupon ? (
                <button
                  type="button"
                  onClick={() => setShowCouponInput(true)}
                  className="text-xs text-[var(--kaxxa-accent)] hover:underline font-medium inline-flex items-center gap-1.5"
                >
                  <Tag size={14} />
                  <span>Possui um cupom de desconto ou degustação?</span>
                </button>
              ) : (
                <form onSubmit={handleApplyCoupon} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--kaxxa-ink)] flex items-center gap-1.5">
                      <Tag size={13} className="text-[var(--kaxxa-accent)]" />
                      Cupom Promocional
                    </span>
                    {!appliedCoupon && (
                      <button
                        type="button"
                        onClick={() => setShowCouponInput(false)}
                        className="text-[11px] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                      >
                        Fechar
                      </button>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Digite o código do cupom"
                      value={couponInput}
                      onChange={e => setCouponInput(e.target.value.toUpperCase())}
                      disabled={couponLoading || !!appliedCoupon}
                      className={`flex-1 text-xs px-4 py-2.5 border border-[var(--kaxxa-border)] rounded-full focus:outline-none focus:border-[var(--kaxxa-accent)] bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] ${
                        couponInput ? 'uppercase font-semibold tracking-wider' : ''
                      }`}
                    />
                    {appliedCoupon ? (
                      <button
                        type="button"
                        onClick={handleRemoveCoupon}
                        className="px-4 py-2.5 bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 rounded-full text-xs font-semibold transition-all"
                      >
                        Remover
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={couponLoading || !couponInput.trim()}
                        className="px-5 py-2.5 rounded-full kaxxa-btn-primary text-xs font-semibold disabled:opacity-50"
                      >
                        {couponLoading ? 'Validando...' : 'Aplicar'}
                      </button>
                    )}
                  </div>

                  {appliedCoupon && (
                    <p className="text-xs text-[var(--kaxxa-accent)] font-medium flex items-center gap-1.5">
                      <CheckCircle2 size={13} />
                      <span>{appliedCoupon.message}</span>
                    </p>
                  )}
                  {couponError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{couponError}</p>
                  )}
                </form>
              )}
            </div>
          </div>

          {/* COLUNA DIREITA (5 cols): RESUMO OBSIDIANA EXECUTIVO + GARANTIA */}
          <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-6">
            <div className="kaxxa-hero-card kaxxa-reveal kaxxa-reveal-2 p-6 text-white space-y-5">
              <div className="flex items-center justify-between pb-3.5 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <KaxxaKLogo size={20} fgColor="#F0F5F3" accentColor="#22C55E" />
                  <h2 className="text-sm font-semibold text-white">Resumo da Assinatura</h2>
                </div>
                <span className="text-[10.5px] px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-[#34D399] font-semibold">
                  Mensal
                </span>
              </div>

              <div className="space-y-3 text-xs">
                <div className="flex justify-between items-start gap-3">
                  <div>
                    <h3 className="font-semibold text-white text-sm">Kaxxa Completo</h3>
                    <p className="text-[11px] text-white/60 mt-0.5">
                      {appliedCoupon?.type === 'TRIAL_DAYS'
                        ? `Degustação de ${appliedCoupon.value} dias`
                        : paymentMethod === 'CARD' && cardRecurring
                        ? 'Assinatura mensal recorrente'
                        : '30 dias de acesso integral'}
                    </p>
                  </div>
                  <span className={`font-semibold tabular-nums ${appliedCoupon ? 'line-through text-white/40' : 'text-white'}`}>
                    R$ 39,90
                  </span>
                </div>

                {appliedCoupon && (
                  <div className="flex justify-between items-center text-[#34D399] text-xs font-semibold bg-emerald-500/15 px-3 py-2 rounded-xl border border-emerald-400/25">
                    <span className="flex items-center gap-1.5">
                      <Tag size={12} />
                      Cupom ({appliedCoupon.code})
                    </span>
                    <span className="tabular-nums">- R$ {appliedCoupon.discountAmount.toFixed(2).replace('.', ',')}</span>
                  </div>
                )}

                <div className="flex justify-between items-center text-white/65">
                  <span>Cancelamento</span>
                  <span className="font-semibold text-[#34D399]">Livre, sem multas</span>
                </div>

                <div className="pt-3.5 border-t border-white/10 flex justify-between items-baseline">
                  <span className="text-xs font-medium text-white/75">Total hoje</span>
                  <span className="text-2xl font-semibold text-white tabular-nums tracking-tight">
                    R$ {displayPrice.toFixed(2).replace('.', ',')}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 space-y-2 text-[11.5px] text-white/75">
                {[
                  'Contas, cartões e extratos ilimitados',
                  'Carteira de investimentos e terceiros',
                  'Ativação imediata após confirmação',
                ].map(feat => (
                  <div key={feat} className="flex items-center gap-2">
                    <Check size={13} className="text-[#34D399] shrink-0" />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="kaxxa-card kaxxa-reveal kaxxa-reveal-3 p-5 flex items-start gap-3">
              <div className="w-9 h-9 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0">
                <ShieldCheck size={17} />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-[var(--kaxxa-ink)]">Garantia de 7 dias</h3>
                <p className="text-[11.5px] text-[var(--kaxxa-muted)] mt-1 leading-relaxed">
                  Teste o Kaxxa sem risco. Se não gostar nos primeiros 7 dias, devolvemos 100% do valor diretamente pelo Mercado Pago.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
