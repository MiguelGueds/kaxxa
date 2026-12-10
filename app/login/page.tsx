'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowUpRight, Eye, EyeOff, Lock, Mail, Moon, ShieldCheck, Sun, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { supabase, getCachedUser, clearUserLocalStorage } from '@/lib/supabase';

// Se outra conta usou este navegador, apaga os dados locais dela antes de entrar.
function resetIfOtherUser(email?: string | null) {
  const prev = getCachedUser();
  if (prev && (prev.email || '').toLowerCase().trim() !== (email || '').toLowerCase().trim()) clearUserLocalStorage();
}
import { KaxxaKLogo, KaxxaLogo } from '@/app/components/KaxxaLogo';
import { KaxxaFlowCanvas } from '@/app/components/KaxxaFlowCanvas';
import { useTheme } from '@/app/contexts/ThemeContext';

export default function LoginPage() {
  const router = useRouter();
  const { toggleTheme } = useTheme();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);

  // Redireciona caso já esteja autenticado
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        const pendingCoupon = typeof window !== 'undefined' ? localStorage.getItem('kaxxa_pending_coupon') : null;
        if (pendingCoupon) {
          router.push(`/planos?cupom=${encodeURIComponent(pendingCoupon)}`);
        } else {
          router.push('/dashboard');
        }
      }
    });
  }, [router]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isSignUp && !name.trim()) {
      setErrorMsg('Por favor, informe seu nome completo.');
      return;
    }

    if (!email || !password) {
      setErrorMsg('Por favor, informe seu e-mail e sua senha.');
      return;
    }

    if (password.length < 6) {
      setErrorMsg('A senha precisa ter no mínimo 6 caracteres.');
      return;
    }

    try {
      setLoading(true);
      setErrorMsg('');
      setSuccessMsg('');

      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: name.trim(),
              name: name.trim(),
            },
          },
        });

        if (error) throw error;

        if (data.session?.user) {
          if (typeof window !== 'undefined') {
            resetIfOtherUser(data.session.user.email);
            localStorage.setItem(
              'kaxxa_user_cache',
              JSON.stringify({ id: data.session.user.id, email: data.session.user.email })
            );
          }
          const pendingCoupon = typeof window !== 'undefined' ? localStorage.getItem('kaxxa_pending_coupon') : null;
          if (pendingCoupon) {
            router.push(`/planos?cupom=${encodeURIComponent(pendingCoupon)}`);
          } else {
            router.push('/dashboard');
          }
        } else if (data.user) {
          setSuccessMsg('Conta criada com sucesso! Faça login com seu e-mail e senha.');
          setIsSignUp(false);
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) throw error;

        if (data.session?.user) {
          if (typeof window !== 'undefined') {
            resetIfOtherUser(data.session.user.email);
            localStorage.setItem(
              'kaxxa_user_cache',
              JSON.stringify({ id: data.session.user.id, email: data.session.user.email })
            );
          }
          const pendingCoupon = typeof window !== 'undefined' ? localStorage.getItem('kaxxa_pending_coupon') : null;
          if (pendingCoupon) {
            router.push(`/planos?cupom=${encodeURIComponent(pendingCoupon)}`);
          } else {
            router.push('/dashboard');
          }
        }
      }
    } catch (err: any) {
      console.error('Auth Error:', err);
      if (err.message?.includes('Email signups are disabled')) {
        setErrorMsg('O cadastro de novos usuários precisa ser ativado no Supabase (Authentication > Providers > Email).');
      } else if (err.message?.includes('Invalid login credentials')) {
        setErrorMsg('E-mail ou senha incorretos. Verifique seus dados.');
      } else if (err.message?.includes('User already registered')) {
        setErrorMsg('Este e-mail já está cadastrado. Faça login com suas credenciais.');
      } else {
        setErrorMsg(err.message || 'Erro ao realizar autenticação.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--kaxxa-canvas)] text-[var(--kaxxa-ink)] relative flex flex-col justify-between overflow-hidden selection:bg-[#0F6E4A] selection:text-white">
      {/* FUNDO ANIMADO 60FPS EM CANVAS (SEDA ESMERALDA LIMPA NO CLARO E ESCURO) */}
      <KaxxaFlowCanvas />

      {/* BARRA SUPERIOR MINIMALISTA SEM FUNDO */}
      <header className="relative z-20 w-full max-w-5xl mx-auto px-5 sm:px-6 pt-5 flex items-center justify-between bg-transparent">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors group"
        >
          <ArrowLeft className="w-4 h-4 text-[var(--kaxxa-accent)] transition-transform group-hover:-translate-x-0.5" />
          <span>Voltar ao início</span>
        </Link>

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
      </header>

      {/* CONTAINER CENTRAL SPLIT ARREDONDADO NO PADRÃO DO SISTEMA */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6 py-8">
        <div className="w-full max-w-[900px] rounded-[28px] overflow-hidden border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface)] shadow-[0_32px_85px_-28px_rgba(6,15,10,0.42)] dark:shadow-[0_32px_85px_-24px_rgba(0,0,0,0.82)] grid grid-cols-1 lg:grid-cols-12 kaxxa-stage-in">
          {/* ESQUERDA: PAINEL OBSIDIANA ESTRIADO (DESKTOP) */}
          <div className="hidden lg:flex lg:col-span-5 bg-[#07100B] text-[#F0F5F3] p-9 flex-col justify-between relative overflow-hidden border-r border-white/[0.06]">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 kaxxa-fluted-rays opacity-60" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 left-1/2 -translate-x-1/2 w-72 h-52 rounded-full blur-[80px] opacity-40"
              style={{ background: 'radial-gradient(circle, #22C55E 0%, transparent 72%)' }}
            />

            {/* Logo L8 animada no topo */}
            <div className="relative">
              <KaxxaLogo size={22} textColor="text-[#F0F5F3]" animated accentPulse />
            </div>

            {/* Centro editorial + Ícone BR2 */}
            <div className="relative my-8">
              <div className="relative w-11 h-11 rounded-xl bg-[#0F2219] border border-emerald-400/25 flex items-center justify-center mb-6">
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-xl border border-[#22C55E]/35 kaxxa-pulse-ring"
                />
                <KaxxaKLogo size={24} fgColor="#F0F5F3" accentColor="#22C55E" animated />
              </div>

              <h2 className="text-[27px] font-medium tracking-[-0.035em] leading-[1.12] text-[#F0F5F3]">
                Seu caixa organizado.
                <br />
                <span className="text-[#34D399]">Acesso imediato.</span>
              </h2>
              <p className="mt-3 text-[13.5px] leading-relaxed text-[#9BB2A6]">
                Contas, cartões, investimentos, dívidas e valores de terceiros organizados em um só painel.
              </p>
            </div>

            {/* Rodapé do painel obsidiana */}
            <div className="relative rounded-xl bg-[#0D1B14]/90 border border-white/[0.08] p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#34D399] font-semibold">
                  Ambiente seguro
                </p>
                <p className="text-[12px] text-[#CBE2D5] mt-0.5">Criptografia direta · LGPD</p>
              </div>
              <div className="flex items-end gap-1 h-7" aria-hidden="true">
                {[42, 68, 56, 86, 100].map((h, i) => (
                  <span
                    key={i}
                    style={{ height: `${h}%`, animationDelay: `${i * 75}ms` }}
                    className="w-1.5 rounded-t-sm bg-gradient-to-t from-[#0F6E4A] to-[#22C55E] kaxxa-bar-grow"
                  />
                ))}
              </div>
            </div>
          </div>

          {/* DIREITA: FORMULÁRIO DE AUTENTICAÇÃO */}
          <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-center">
            {/* Cabeçalho mobile */}
            <div className="flex flex-col items-center lg:hidden mb-6">
              <div className="w-12 h-12 rounded-2xl bg-[#0D1613] border border-emerald-400/20 flex items-center justify-center mb-3">
                <KaxxaKLogo size={26} fgColor="#F0F5F3" accentColor="#22C55E" animated />
              </div>
              <KaxxaLogo size={22} animated />
            </div>

            {/* Título */}
            <div className="text-center lg:text-left mb-6">
              <h1 className="text-[24px] sm:text-[26px] font-semibold tracking-[-0.03em] text-[var(--kaxxa-ink)]">
                {isSignUp ? 'Crie sua conta no Kaxxa' : 'Entrar na sua conta'}
              </h1>
              <p className="mt-1.5 text-[13.5px] text-[var(--kaxxa-muted)]">
                {isSignUp
                  ? 'Preencha seus dados para liberar seu painel financeiro.'
                  : 'Informe suas credenciais para acessar seu caixa.'}
              </p>
            </div>

            {/* Alternador Entrar vs Criar Conta */}
            <div className="grid grid-cols-2 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] p-1 mb-6">
              <button
                type="button"
                onClick={() => {
                  setIsSignUp(false);
                  setErrorMsg('');
                  setSuccessMsg('');
                }}
                className={`py-2 rounded-full text-[13px] font-semibold transition-all ${
                  !isSignUp
                    ? 'bg-[var(--kaxxa-surface)] text-[var(--kaxxa-ink)] shadow-sm'
                    : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                }`}
              >
                Entrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsSignUp(true);
                  setErrorMsg('');
                  setSuccessMsg('');
                }}
                className={`py-2 rounded-full text-[13px] font-semibold transition-all ${
                  isSignUp
                    ? 'bg-[var(--kaxxa-surface)] text-[var(--kaxxa-ink)] shadow-sm'
                    : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                }`}
              >
                Criar Conta
              </button>
            </div>

            {errorMsg && (
              <div className="mb-5 p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-300 text-[12.5px] text-center font-medium kaxxa-reveal">
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div className="mb-5 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[12.5px] text-center font-medium kaxxa-reveal">
                {successMsg}
              </div>
            )}

            {/* Formulário */}
            <form onSubmit={handleAuth} className="space-y-4">
              {isSignUp && (
                <div className="kaxxa-reveal">
                  <label className="block text-[12.5px] font-medium text-[var(--kaxxa-ink)] mb-1.5">
                    Nome
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--kaxxa-muted)]" />
                    <input
                      type="text"
                      required={isSignUp}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Seu nome completo"
                      className="w-full pl-10 pr-4 py-3 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[13.5px] text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] transition-colors"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[12.5px] font-medium text-[var(--kaxxa-ink)] mb-1.5">
                  E-mail
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--kaxxa-muted)]" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seuemail@exemplo.com"
                    className="w-full pl-10 pr-4 py-3 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[13.5px] text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-medium text-[var(--kaxxa-ink)] mb-1.5">
                  Senha
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--kaxxa-muted)]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Sua senha"
                    className="w-full pl-10 pr-11 py-3 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[13.5px] text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="kaxxa-btn-sheen group w-full py-3.5 px-5 rounded-full font-semibold text-[14px] bg-gradient-to-r from-[#0D1613] via-[#0F6E4A] to-[#10B981] dark:from-[#10B981] dark:via-[#22C55E] dark:to-[#34D399] text-white dark:text-[#0D1613] flex items-center justify-center gap-2 disabled:opacity-50 mt-2 shadow-[0_12px_26px_-10px_rgba(5,80,50,0.34)] transition-all"
              >
                {loading ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <span>{isSignUp ? 'Criar minha conta' : 'Entrar no Kaxxa'}</span>
                    <ArrowUpRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </>
                )}
              </button>
            </form>

            {/* Rodapé do formulário */}
            <div className="mt-6 pt-5 border-t border-[var(--kaxxa-border)] flex flex-col sm:flex-row items-center justify-between gap-2 text-[12px] text-[var(--kaxxa-muted)]">
              <div className="flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-[var(--kaxxa-accent)]" />
                <span>Acesso criptografado LGPD</span>
              </div>
              <Link href="/planos" className="font-medium text-[var(--kaxxa-accent)] hover:underline">
                Conhecer plano completo
              </Link>
            </div>
          </div>
        </div>
      </main>

      {/* Espaçador sutil inferior */}
      <footer className="relative z-10 py-4 text-center text-[11.5px] text-[var(--kaxxa-muted)]">
        © 2026 Kaxxa. Controle financeiro inteligente.
      </footer>
    </div>
  );
}
