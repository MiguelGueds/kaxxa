'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Check,
  CreditCard,
  Moon,
  ShieldCheck,
  Sun,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { KaxxaKLogo, KaxxaLogo } from './components/KaxxaLogo';
import { KaxxaFlowCanvas } from './components/KaxxaFlowCanvas';
import { useTheme } from './contexts/ThemeContext';

type FocusView = 'caixa' | 'investimentos' | 'cartoes';

const VIEW_ORDER: FocusView[] = ['caixa', 'investimentos', 'cartoes'];

interface ViewDataset {
  label: string;
  subtitle: string;
  amount: number;
  deltaNumber: number;
  deltaPrefix: string;
  deltaSuffix: string;
  allocationLabel: string;
  allocationPct: number;
  bars: { m: string; h: number; v: string }[];
  curve: string;
  entries: { name: string; meta: string; amount: number; prefix: string; positive?: boolean }[];
}

const VIEWS: Record<FocusView, ViewDataset> = {
  caixa: {
    label: 'Caixa',
    subtitle: 'Saldo consolidado das suas contas',
    amount: 48920,
    deltaNumber: 18.4,
    deltaPrefix: '+',
    deltaSuffix: '% no mês',
    allocationLabel: 'Margem livre no mês',
    allocationPct: 72,
    bars: [
      { m: 'Out', h: 42, v: 'R$ 26.400' },
      { m: 'Nov', h: 55, v: 'R$ 31.800' },
      { m: 'Dez', h: 63, v: 'R$ 35.900' },
      { m: 'Jan', h: 58, v: 'R$ 34.200' },
      { m: 'Fev', h: 78, v: 'R$ 41.300' },
      { m: 'Mar', h: 96, v: 'R$ 48.920' },
    ],
    curve: 'M 14 78 C 68 68, 124 54, 178 50 C 232 46, 286 24, 344 10',
    entries: [
      { name: 'Pix Recebido · Consultoria', meta: 'Conta Principal · Hoje', amount: 4800, prefix: '+ R$ ', positive: true },
      { name: 'Aporte Reserva Liquidez', meta: 'CDI 102% · Ontem', amount: 2500, prefix: '+ R$ ', positive: true },
      { name: 'Repasse de Terceiros', meta: 'Separado do saldo real', amount: 1200, prefix: 'R$ ' },
    ],
  },
  investimentos: {
    label: 'Investimentos',
    subtitle: 'Patrimônio aplicado e evolução mensal',
    amount: 142650,
    deltaNumber: 1.32,
    deltaPrefix: '+',
    deltaSuffix: '% CDI',
    allocationLabel: 'Liquidez imediata (D+0)',
    allocationPct: 64,
    bars: [
      { m: 'Out', h: 54, v: 'R$ 112.000' },
      { m: 'Nov', h: 63, v: 'R$ 118.400' },
      { m: 'Dez', h: 71, v: 'R$ 124.900' },
      { m: 'Jan', h: 80, v: 'R$ 131.200' },
      { m: 'Fev', h: 88, v: 'R$ 136.800' },
      { m: 'Mar', h: 98, v: 'R$ 142.650' },
    ],
    curve: 'M 14 74 C 74 64, 134 52, 194 40 C 254 28, 304 18, 344 8',
    entries: [
      { name: 'Tesouro Selic 2029', meta: 'Liquidez diária', amount: 64200, prefix: 'R$ ', positive: true },
      { name: 'CDB 105% CDI', meta: 'Rendimento mensal', amount: 42850, prefix: 'R$ ', positive: true },
      { name: 'FIIs & Dividendos', meta: 'Renda recorrente', amount: 23400, prefix: 'R$ ', positive: true },
    ],
  },
  cartoes: {
    label: 'Cartões',
    subtitle: 'Faturas abertas e parcelas futuras',
    amount: 4180,
    deltaNumber: 34,
    deltaPrefix: '',
    deltaSuffix: '% do limite',
    allocationLabel: 'Limite disponível livre',
    allocationPct: 66,
    bars: [
      { m: 'Mar', h: 84, v: 'R$ 4.180' },
      { m: 'Abr', h: 64, v: 'R$ 3.240' },
      { m: 'Mai', h: 48, v: 'R$ 2.390' },
      { m: 'Jun', h: 34, v: 'R$ 1.680' },
      { m: 'Jul', h: 24, v: 'R$ 1.240' },
      { m: 'Ago', h: 16, v: 'R$ 890' },
    ],
    curve: 'M 14 20 C 76 34, 138 50, 200 62 C 258 72, 304 78, 344 82',
    entries: [
      { name: 'Cartão Black Principal', meta: 'Vencimento dia 10', amount: 2940, prefix: 'R$ ' },
      { name: 'Cartão Virtual Assinaturas', meta: 'Recorrências mapeadas', amount: 1240, prefix: 'R$ ' },
      { name: 'Cashback creditado', meta: 'Abatido nesta fatura', amount: 64.5, prefix: '+ R$ ', positive: true },
    ],
  },
};

const PILLARS = [
  {
    num: '01',
    icon: Wallet,
    title: 'Caixa & Extrato',
    desc: 'Registre ou importe lançamentos bancários e controle entradas, saídas e saldos por conta sem planilhas.',
    metricLabel: 'Entradas do ciclo',
    metricA: { value: 19400, prefix: '+ R$ ', decimals: 2 },
    metricB: { value: 48920, prefix: 'R$ ', decimals: 2 },
  },
  {
    num: '02',
    icon: TrendingUp,
    title: 'Investimentos',
    desc: 'Acompanhe aportes, reservas de liquidez e evolução patrimonial lado a lado com o seu caixa mensal.',
    metricLabel: 'Patrimônio consolidado',
    metricA: { value: 142650, prefix: 'R$ ', decimals: 2 },
    metricB: { value: 14910, prefix: '+ R$ ', decimals: 2 },
  },
  {
    num: '03',
    icon: CreditCard,
    title: 'Faturas & Dívidas',
    desc: 'Organize limites de cartões, parcelas futuras e compromissos mensais antes do vencimento.',
    metricLabel: 'Limite disponível',
    metricA: { value: 12320, prefix: 'R$ ', decimals: 2 },
    metricB: { value: 4180, prefix: 'R$ ', decimals: 2 },
  },
  {
    num: '04',
    icon: ShieldCheck,
    title: 'Gestão de Terceiros',
    desc: 'Separe reembolsos e valores que não pertencem a você para enxergar o saldo líquido real do seu caixa.',
    metricLabel: 'Separado do saldo real',
    metricA: { value: 1200, prefix: 'R$ ', decimals: 2 },
    metricB: { value: 3450, prefix: 'R$ ', decimals: 2 },
  },
];

function formatNumberBR(value: number, decimals = 2) {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Contador numérico animado com easing cúbico.
 * Suporta iniciar do zero ao entrar na tela (`animateOnMount`) e transitar
 * suavemente sempre que `value` muda.
 */
function AnimatedNumber({
  value,
  prefix = '',
  suffix = '',
  decimals = 2,
  animateOnMount = false,
}: {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  animateOnMount?: boolean;
}) {
  const [display, setDisplay] = useState(animateOnMount ? 0 : value);
  const previousRef = useRef(animateOnMount ? 0 : value);

  useEffect(() => {
    const startValue = previousRef.current;
    const diff = value - startValue;
    if (diff === 0) return;

    let frameId = 0;
    const duration = 680;
    const startTime = performance.now();

    const step = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(startValue + diff * eased);
      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      } else {
        previousRef.current = value;
      }
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [value]);

  return (
    <span className="font-luxury-num">
      {prefix}
      {formatNumberBR(display, decimals)}
      {suffix}
    </span>
  );
}

function ScrollReveal({
  children,
  className = '',
  delay = 0,
  onVisible,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  onVisible?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          onVisible?.();
          observer.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [onVisible]);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`kaxxa-scroll-item ${visible ? 'is-visible' : ''} ${className}`}
    >
      {children}
    </div>
  );
}

export default function LandingPage() {
  const { toggleTheme } = useTheme();
  const [introPhase, setIntroPhase] = useState<'draw' | 'exit' | 'done'>('draw');
  const [activeView, setActiveView] = useState<FocusView>('caixa');
  const [paused, setPaused] = useState(false);
  const [hoveredBar, setHoveredBar] = useState<number | null>(null);
  const [pillarAlt, setPillarAlt] = useState(false);
  const [pillarsVisible, setPillarsVisible] = useState(false);

  const [introMounted, setIntroMounted] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setIntroPhase('done');
      return;
    }
    setIntroMounted(true);
    const exitTimer = setTimeout(() => setIntroPhase('exit'), 1450);
    const doneTimer = setTimeout(() => setIntroPhase('done'), 2020);
    return () => {
      clearTimeout(exitTimer);
      clearTimeout(doneTimer);
    };
  }, []);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setActiveView((prev) => VIEW_ORDER[(VIEW_ORDER.indexOf(prev) + 1) % VIEW_ORDER.length]);
    }, 4600);
    return () => clearInterval(timer);
  }, [paused]);

  // Alterna suavemente os números dos pilares editoriais para dar vida financeira
  useEffect(() => {
    if (!pillarsVisible) return;
    const timer = setInterval(() => {
      setPillarAlt((prev) => !prev);
    }, 4200);
    return () => clearInterval(timer);
  }, [pillarsVisible]);

  const current = VIEWS[activeView];
  const activeIndex = VIEW_ORDER.indexOf(activeView);

  return (
    <div className="min-h-screen bg-[var(--kaxxa-canvas)] text-[var(--kaxxa-ink)] relative overflow-x-clip selection:bg-[#0F6E4A] selection:text-white">
      {/* ENTRADA COREOGRAFADA COM ANIMAÇÃO DA LOGO KAXXA (FLUXO S NO XX) */}
      {introPhase !== 'done' && (
        <div
          onClick={() => setIntroPhase('done')}
          className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--kaxxa-canvas)] transition-all duration-[560ms] ease-[cubic-bezier(0.76,0,0.24,1)] ${
            introPhase === 'exit' ? '-translate-y-full opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'
          }`}
        >
          <div className="relative flex flex-col items-center gap-5">
            <KaxxaLogo key={introMounted ? 'kaxxa-intro-play' : 'kaxxa-intro-init'} size={52} animated />
            <div className="w-32 h-[2px] rounded-full bg-[var(--kaxxa-border)] overflow-hidden">
              <div
                key={introMounted ? 'bar-play' : 'bar-init'}
                className="h-full bg-gradient-to-r from-[#0F6E4A] via-[#10B981] to-[#34D399]"
                style={{
                  animation: 'kaxxaTabProgress 1350ms cubic-bezier(0.22, 1, 0.36, 1) forwards',
                  transformOrigin: 'left center',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* FUNDO ANIMADO 60FPS (BASE NEUTRA + SILHUETA FINANCEIRA + ONDAS PRATA & ESMERALDA) */}
      <KaxxaFlowCanvas />

      {/* HEADER TOTALMENTE TRANSPARENTE (SEM FUNDO) */}
      <header className="relative z-40 bg-transparent">
        <div className="max-w-5xl mx-auto px-5 sm:px-6 h-20 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center shrink-0 focus:outline-none">
            <KaxxaLogo size={20} accentPulse />
          </Link>

          <nav className="hidden md:flex items-center gap-7" aria-label="Navegação principal">
            <a
              href="#painel"
              className="text-[13px] font-medium text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors"
            >
              Painel
            </a>
            <a
              href="#recursos"
              className="text-[13px] font-medium text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors"
            >
              Recursos
            </a>
            <a
              href="#plano"
              className="text-[13px] font-medium text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors"
            >
              Plano
            </a>
          </nav>

          <div className="flex items-center gap-3 sm:gap-4">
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

            <Link
              href="/login"
              className="hidden sm:inline-block text-[13px] font-medium text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors"
            >
              Entrar
            </Link>

            <Link
              href="/planos"
              className="kaxxa-btn-sheen group inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-semibold bg-gradient-to-r from-[#0F6E4A] to-[#10B981] hover:from-[#0C5A3C] hover:to-[#0F6E4A] dark:from-[#10B981] dark:to-[#22C55E] text-white dark:text-[#05140C] transition-all"
            >
              <span>Começar</span>
              <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10 max-w-5xl mx-auto px-5 sm:px-6">
        {/* =====================================================================
            1. PRIMEIRA TELA — FRASE CENTRALIZADA LIMPA
        ===================================================================== */}
        <section className="relative min-h-[calc(100vh-80px)] flex flex-col items-center justify-center py-10 text-center">
          <div className="relative z-10 max-w-3xl mx-auto flex flex-col items-center">
            {/* Frase principal centralizada */}
            <h1 className="text-[40px] sm:text-[56px] lg:text-[66px] font-medium tracking-[-0.04em] leading-[1.12] text-[var(--kaxxa-ink)]">
              <span className="block overflow-hidden pb-1">
                <span className="kaxxa-line-rise">Todo o seu caixa,</span>
              </span>
              <span className="block overflow-hidden pb-3 -mt-1">
                <span className="kaxxa-line-rise-2 kaxxa-gradient-text pb-1">
                  organizado com clareza.
                </span>
              </span>
            </h1>

            <p className="mt-4 max-w-[490px] mx-auto text-[15.5px] sm:text-[17px] leading-[1.6] text-[var(--kaxxa-muted)] kaxxa-stage-in kaxxa-stage-d1">
              Reúna contas, cartões, investimentos, dívidas e valores de terceiros no Kaxxa para enxergar exatamente o que é seu.
            </p>

            {/* Ações principais em pílula */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5 kaxxa-stage-in kaxxa-stage-d2">
              <Link
                href="/planos"
                className="kaxxa-btn-sheen group inline-flex items-center gap-2 px-7 py-3.5 rounded-full text-[14px] font-semibold bg-gradient-to-r from-[#09140F] via-[#0F6E4A] to-[#10B981] dark:from-[#10B981] dark:via-[#22C55E] dark:to-[#34D399] text-white dark:text-[#05140C] shadow-[0_16px_38px_-12px_rgba(16,185,129,0.55)] transition-all hover:scale-[1.015]"
              >
                <span>Começar agora</span>
                <ArrowUpRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center px-6 py-3.5 rounded-full text-[14px] font-medium text-[var(--kaxxa-ink)] border border-[var(--kaxxa-border)] hover:border-[var(--kaxxa-accent)] transition-colors"
              >
                Entrar na conta
              </Link>
            </div>
          </div>

          {/* Indicador animado convidando a descer */}
          <a
            href="#painel"
            aria-label="Ver painel abaixo"
            className="absolute bottom-7 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-accent)] transition-colors kaxxa-stage-in kaxxa-stage-d3"
          >
            <span>Explorar</span>
            <span className="relative w-[1.5px] h-8 rounded-full bg-[var(--kaxxa-border)] overflow-hidden">
              <span className="absolute inset-x-0 top-0 h-4 bg-gradient-to-b from-transparent via-[#10B981] to-[#34D399] kaxxa-scroll-drop" />
            </span>
          </a>
        </section>

        {/* =====================================================================
            2. VISÃO INTERATIVA SEM CARDS — LIMPA, DIRETA E COM NÚMEROS VIVOS
        ===================================================================== */}
        <section id="painel" className="pt-8 pb-12 sm:pt-12 sm:pb-16">
          <ScrollReveal>
            <div onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
              {/* Linha superior animada do ciclo */}
              <div aria-hidden="true" className="relative h-[1.5px] w-full bg-[var(--kaxxa-border)] overflow-hidden mb-8">
                {!paused ? (
                  <div
                    key={`prog-${activeView}`}
                    className="h-full w-full bg-gradient-to-r from-[#0F6E4A] via-[#10B981] to-[#34D399] kaxxa-tab-progress"
                    style={{ animationDuration: '4.6s' }}
                  />
                ) : (
                  <div className="h-full w-1/3 bg-gradient-to-r from-transparent via-[#10B981] to-transparent kaxxa-shimmer-x" />
                )}
              </div>

              {/* Cabeçalho limpo + seletor deslizante */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5 pb-8 border-b border-[var(--kaxxa-border)]">
                <div>
                  <p className="text-[11.5px] uppercase tracking-[0.16em] text-[var(--kaxxa-accent)] font-semibold">
                    {current.label}
                  </p>
                  <p className="mt-2 text-[36px] sm:text-[44px] font-medium tracking-[-0.04em] text-[var(--kaxxa-ink)] leading-none">
                    <AnimatedNumber value={current.amount} prefix="R$ " decimals={2} animateOnMount />
                  </p>
                  <p className="mt-2 text-[13px] text-[var(--kaxxa-muted)]">{current.subtitle}</p>
                </div>

                <div className="flex flex-col sm:items-end gap-3">
                  <div className="relative grid grid-cols-3 p-1 rounded-full border border-[var(--kaxxa-border)] w-full sm:w-[300px]">
                    <span
                      aria-hidden="true"
                      style={{ transform: `translateX(${activeIndex * 100}%)` }}
                      className="absolute top-1 bottom-1 left-1 w-[calc(33.333%-2.6px)] rounded-full bg-[#09140F] dark:bg-[#10B981] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
                    />
                    {VIEW_ORDER.map((key) => {
                      const active = activeView === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setActiveView(key);
                            setPaused(true);
                            setHoveredBar(null);
                          }}
                          className={`relative z-10 py-1.5 text-[12px] font-medium text-center transition-colors ${
                            active
                              ? 'text-[#F3F5F3] dark:text-[#05140C] font-semibold'
                              : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                          }`}
                        >
                          {VIEWS[key].label}
                        </button>
                      );
                    })}
                  </div>

                  <span className="text-[12.5px] font-semibold text-[var(--kaxxa-accent)]">
                    {hoveredBar !== null ? (
                      <span className="font-luxury-num">
                        {current.bars[hoveredBar].m} · {current.bars[hoveredBar].v}
                      </span>
                    ) : (
                      <AnimatedNumber
                        value={current.deltaNumber}
                        prefix={current.deltaPrefix}
                        suffix={current.deltaSuffix}
                        decimals={current.deltaNumber % 1 === 0 ? 0 : 2}
                      />
                    )}
                  </span>
                </div>
              </div>

              {/* Gráfico + Extrato diretamente sobre a página (sem caixas pesadas) */}
              <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-end">
                {/* Gráfico 7 cols */}
                <div className="lg:col-span-7">
                  <div key={`viz-${activeView}`} className="relative h-[165px] flex flex-col justify-end">
                    <svg
                      viewBox="0 0 360 92"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-x-0 top-0 h-[126px] w-full overflow-visible"
                      aria-hidden="true"
                    >
                      <path
                        d={current.curve}
                        fill="none"
                        stroke="#10B981"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        className="kaxxa-curve-draw"
                      />
                      <circle r="3.5" fill="#22C55E">
                        <animateMotion dur="3.4s" repeatCount="indefinite" path={current.curve} />
                      </circle>
                    </svg>

                    <div className="relative z-10 grid grid-cols-6 gap-3 sm:gap-4 items-end h-[132px] pt-3">
                      {current.bars.map((bar, idx) => {
                        const isLast = idx === current.bars.length - 1;
                        const isHovered = hoveredBar === idx;
                        return (
                          <button
                            key={bar.m}
                            type="button"
                            onMouseEnter={() => setHoveredBar(idx)}
                            onMouseLeave={() => setHoveredBar(null)}
                            className="group flex flex-col items-center justify-end h-full focus:outline-none"
                          >
                            <div className="w-full h-full flex items-end">
                              <div
                                style={{ height: `${bar.h}%`, animationDelay: `${idx * 55}ms` }}
                                className={`w-full rounded-t-2xl kaxxa-bar-grow transition-all duration-200 ${
                                  isHovered || (hoveredBar === null && isLast)
                                    ? 'bg-gradient-to-t from-[#0F6E4A] to-[#22C55E] shadow-[0_8px_22px_-6px_rgba(16,185,129,0.5)]'
                                    : 'bg-[#0F6E4A]/15 dark:bg-emerald-400/15 group-hover:bg-[#10B981]/40'
                                }`}
                              />
                            </div>
                            <span className="mt-2 text-[11.5px] font-medium text-[var(--kaxxa-muted)] group-hover:text-[var(--kaxxa-ink)]">
                              {bar.m}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Lista limpa separada por linhas finas 5 cols */}
                <div className="lg:col-span-5 flex flex-col justify-between gap-6">
                  <div key={`entries-${activeView}`} className="divide-y divide-[var(--kaxxa-border)]">
                    {current.entries.map((item, idx) => (
                      <div
                        key={item.name}
                        style={{ animationDelay: `${idx * 65}ms` }}
                        className="kaxxa-reveal flex items-center justify-between gap-3 py-3 first:pt-0"
                      >
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-medium text-[var(--kaxxa-ink)] truncate">
                            {item.name}
                          </p>
                          <p className="text-[11.5px] text-[var(--kaxxa-muted)] truncate">{item.meta}</p>
                        </div>
                        <span
                          className={`text-[13.5px] font-semibold shrink-0 ${
                            item.positive ? 'text-[var(--kaxxa-accent)]' : 'text-[var(--kaxxa-ink)]'
                          }`}
                        >
                          <AnimatedNumber value={item.amount} prefix={item.prefix} decimals={2} animateOnMount />
                        </span>
                      </div>
                    ))}
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[12px] mb-2">
                      <span className="text-[var(--kaxxa-muted)]">{current.allocationLabel}</span>
                      <span className="font-semibold text-[var(--kaxxa-accent)]">
                        <AnimatedNumber value={current.allocationPct} suffix="%" decimals={0} animateOnMount />
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--kaxxa-border)] overflow-hidden">
                      <div
                        style={{ width: `${current.allocationPct}%` }}
                        className="h-full rounded-full bg-gradient-to-r from-[#0F6E4A] to-[#22C55E] transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </ScrollReveal>
        </section>

        {/* =====================================================================
            3. PILARES SEM BORDA E SEM FUNDO + LOGO COMPLETA KAXXA
        ===================================================================== */}
        <section id="recursos" className="py-10 sm:py-14">
          <ScrollReveal onVisible={() => setPillarsVisible(true)}>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <p className="text-[11.5px] uppercase tracking-[0.16em] text-[var(--kaxxa-accent)] font-semibold">
                  Estrutura do Kaxxa
                </p>
                <h2 className="mt-1.5 text-[26px] sm:text-[32px] font-medium tracking-[-0.03em] text-[var(--kaxxa-ink)]">
                  Cada frente financeira no seu lugar.
                </h2>
              </div>
              <KaxxaLogo size={20} accentPulse />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-10">
              {PILLARS.map((item) => {
                const Icon = item.icon;
                const activeMetric = pillarAlt ? item.metricB : item.metricA;
                return (
                  <div
                    key={item.num}
                    className="group relative pt-6 border-t border-[var(--kaxxa-border)] transition-colors"
                  >
                    {/* Linha esmeralda animada no hover */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-[1px] left-0 h-[1.5px] w-0 bg-gradient-to-r from-[#0F6E4A] to-[#22C55E] transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:w-full"
                    />

                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <span className="text-[12px] font-semibold text-[var(--kaxxa-accent)] font-luxury-num">
                          {item.num}
                        </span>
                        <Icon className="w-4 h-4 text-[var(--kaxxa-muted)] group-hover:text-[var(--kaxxa-accent)] transition-colors" />
                        <h3 className="text-[18px] font-medium tracking-[-0.02em] text-[var(--kaxxa-ink)]">
                          {item.title}
                        </h3>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-[14px] font-semibold text-[var(--kaxxa-accent)]">
                          <AnimatedNumber
                            value={pillarsVisible ? activeMetric.value : 0}
                            prefix={activeMetric.prefix}
                            decimals={activeMetric.decimals}
                          />
                        </p>
                        <p className="text-[10.5px] text-[var(--kaxxa-muted)]">{item.metricLabel}</p>
                      </div>
                    </div>

                    <p className="mt-3 text-[14px] leading-relaxed text-[var(--kaxxa-muted)] max-w-md">
                      {item.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </ScrollReveal>
        </section>

        {/* =====================================================================
            4. ASSINATURA MENSAL — EDITORIAL, LIMPA E ARREDONDADA
        ===================================================================== */}
        <section id="plano" className="py-10 sm:py-14">
          <ScrollReveal>
            <div className="border-t border-[var(--kaxxa-border)] pt-10 sm:pt-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div className="max-w-xl">
                <div className="flex items-center gap-2.5 mb-3">
                  <KaxxaKLogo size={18} />
                  <span className="text-[11.5px] uppercase tracking-[0.16em] text-[var(--kaxxa-accent)] font-semibold">
                    Assinatura mensal
                  </span>
                </div>

                <h2 className="text-[26px] sm:text-[32px] font-medium tracking-[-0.03em] text-[var(--kaxxa-ink)] leading-tight">
                  Todo o Kaxxa liberado em uma assinatura mensal.
                </h2>

                <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-[13.5px] text-[var(--kaxxa-muted)]">
                  {[
                    'Contas e cartões ilimitados',
                    'Investimentos, faturas e terceiros',
                    'Pagamento via Pix ou Cartão',
                    'Garantia de 7 dias · Cancele quando quiser',
                  ].map((item) => (
                    <span key={item} className="inline-flex items-center gap-2">
                      <Check className="w-4 h-4 text-[var(--kaxxa-accent)] shrink-0" />
                      <span>{item}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4 shrink-0">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[42px] font-medium tracking-[-0.04em] text-[var(--kaxxa-ink)] leading-none">
                    <AnimatedNumber value={39.9} prefix="R$ " decimals={2} animateOnMount />
                  </span>
                  <span className="text-[14px] text-[var(--kaxxa-muted)]">/mês</span>
                </div>

                <Link
                  href="/planos"
                  className="kaxxa-btn-sheen group inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full text-[14px] font-semibold bg-gradient-to-r from-[#09140F] via-[#0F6E4A] to-[#10B981] dark:from-[#10B981] dark:via-[#22C55E] dark:to-[#34D399] text-white dark:text-[#05140C] shadow-[0_16px_36px_-12px_rgba(16,185,129,0.5)] transition-all hover:scale-[1.015]"
                >
                  <span>Ativar meu Kaxxa</span>
                  <ArrowUpRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>
              </div>
            </div>
          </ScrollReveal>
        </section>
      </main>

      {/* FOOTER EM 1 LINHA */}
      <footer className="relative z-10 border-t border-[var(--kaxxa-border)] mt-6">
        <div className="max-w-5xl mx-auto px-5 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <KaxxaLogo size={16} />
            <span className="text-[12px] text-[var(--kaxxa-muted)]">
              © 2026 Kaxxa. Controle financeiro inteligente.
            </span>
          </div>
          <div className="flex items-center gap-5 text-[12.5px] text-[var(--kaxxa-muted)]">
            <Link href="/login" className="hover:text-[var(--kaxxa-ink)] transition-colors">
              Entrar
            </Link>
            <Link href="/planos" className="hover:text-[var(--kaxxa-ink)] transition-colors">
              Plano
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
