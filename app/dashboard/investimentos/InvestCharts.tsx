'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Breakdown, toSlices, SERIES_PALETTE } from '../OverviewCharts';

/* Análise da carteira: evolução do patrimônio, rentabilidade x CDI/IPCA, alocação e proventos. */

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MONTHS_FULL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Cor fixa por classe (a cor segue a classe, não a posição). */
const CLASS_ORDER = ['TESOURO', 'RENDA_FIXA', 'FIIS', 'ACOES', 'EXTERIOR', 'CRIPTO'] as const;
export type ClassKey = (typeof CLASS_ORDER)[number];
const CLASS_LABEL: Record<ClassKey, string> = {
  TESOURO: 'Tesouro Direto',
  RENDA_FIXA: 'Renda fixa',
  FIIS: 'FIIs',
  ACOES: 'Ações',
  EXTERIOR: 'Exterior e ETFs',
  CRIPTO: 'Cripto',
};

export interface ChartAsset {
  name: string;
  institution: string;
  classKey: ClassKey;
  invested: number;
  balance: number;
  createdAt?: string;
}

interface Props {
  assets: ChartAsset[];
  /** Patrimônio e aplicado no fim de cada um dos últimos 12 meses (o último é hoje). */
  history: { label: string; equity: number; applied: number }[];
  /** Proventos recebidos (lançamentos de dividendos, JCP, rendimentos), com data. */
  dividends: { date: string; amount: number }[];
  cdi: number;
  ipca: number;
  concealed: boolean;
}

const brl = (v: number, concealed: boolean, digits = 2) =>
  concealed ? 'R$ •••' : `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
const compact = (v: number, concealed: boolean) =>
  concealed ? '•••' : Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: Math.abs(v) >= 10000 ? 0 : 1 })}k` : v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const pct = (v: number, digits = 2) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(digits).replace('.', ',')}%`;

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(e => setW(Math.round(e[0].contentRect.width)));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function niceTop(max: number) {
  if (max <= 0) return 100;
  const raw = max / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  return step * Math.ceil(max / step);
}

function topRounded(x: number, y: number, w: number, h: number, r = 4) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

function Card({ title, sub, right, children, className = '' }: { title: string; sub?: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`kaxxa-card p-4 sm:p-5 ${className}`}>
      <header className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <h2 className="text-[15px] font-semibold text-[var(--kaxxa-ink)]">{title}</h2>
          {sub && <p className="text-[12px] text-[var(--kaxxa-muted)] mt-0.5">{sub}</p>}
        </div>
        {right}
      </header>
      {children}
    </section>
  );
}

export default function InvestCharts({ assets, history, dividends, cdi, ipca, concealed }: Props) {
  const [allocBy, setAllocBy] = useState<'class' | 'asset' | 'inst'>('class');
  if (assets.length === 0) return null;

  const invested = assets.reduce((t, a) => t + a.invested, 0);
  const balance = assets.reduce((t, a) => t + a.balance, 0);
  const gain = balance - invested;
  const ret = invested > 0 ? (gain / invested) * 100 : 0;

  // Mesmo período para comparar: prazo médio das aplicações, ponderado pelo valor aplicado.
  const now = Date.now();
  const weightedDays = invested > 0
    ? assets.reduce((t, a) => t + a.invested * Math.max(0, (now - (a.createdAt ? new Date(a.createdAt).getTime() : now)) / 86400000), 0) / invested
    : 0;
  const years = weightedDays / 365;
  const cdiRet = (Math.pow(1 + cdi / 100, years) - 1) * 100;
  const ipcaRet = (Math.pow(1 + ipca / 100, years) - 1) * 100;
  const pctOfCdi = cdiRet > 0.01 ? (ret / cdiRet) * 100 : null;
  const periodLabel = weightedDays < 45 ? `${Math.max(1, Math.round(weightedDays))} dias` : weightedDays < 730 ? `${Math.round(weightedDays / 30.4)} meses` : `${(weightedDays / 365).toFixed(1).replace('.', ',')} anos`;

  // Alocação
  const byClass = (() => {
    const sums = new Map<ClassKey, number>();
    assets.forEach(a => sums.set(a.classKey, (sums.get(a.classKey) || 0) + a.balance));
    const total = Array.from(sums.values()).reduce((t, v) => t + v, 0);
    const items = CLASS_ORDER.map((k, i) => ({ name: CLASS_LABEL[k], amount: sums.get(k) || 0, pct: total ? ((sums.get(k) || 0) / total) * 100 : 0, color: SERIES_PALETTE[i % SERIES_PALETTE.length] }))
      .filter(i => i.amount > 0)
      .sort((a, b) => b.amount - a.amount);
    return { items, total };
  })();
  const byAsset = toSlices(assets.map(a => ({ name: a.name, amount: a.balance })), 6);
  const byInst = toSlices(assets.map(a => ({ name: a.institution || 'Sem instituição', amount: a.balance })), 5);
  const alloc = allocBy === 'class' ? byClass : allocBy === 'asset' ? byAsset : byInst;

  // Proventos dos últimos 12 meses
  const today = new Date();
  const divMonths = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth() - 11 + i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const value = dividends.filter(x => x.date.slice(0, 7) === key).reduce((t, x) => t + x.amount, 0);
    return { key, label: MONTHS[d.getMonth()], full: `${MONTHS_FULL[d.getMonth()]} de ${d.getFullYear()}`, value };
  });
  const div12 = divMonths.reduce((t, m) => t + m.value, 0);
  const divActive = divMonths.filter(m => m.value > 0).length;
  const yieldOnCost = invested > 0 ? (div12 / invested) * 100 : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
      {/* Evolução do patrimônio */}
      <Card className="lg:col-span-12" title="Evolução do patrimônio" sub="Fim de cada mês, nos últimos 12 meses: quanto você aplicou e quanto a carteira ganhou em cima disso">
        <div className="kx-inv-kpis mb-4">
          <div><span>Patrimônio</span><b>{brl(balance, concealed)}</b></div>
          <div><span>Valor aplicado</span><b>{brl(invested, concealed)}</b></div>
          <div><span>Ganho de capital</span><b style={{ color: gain >= 0 ? 'var(--kx-good)' : 'var(--kx-warn)' }}>{gain >= 0 ? '+' : '−'}{brl(Math.abs(gain), concealed)}</b></div>
          <div><span>Rentabilidade</span><b style={{ color: ret >= 0 ? 'var(--kx-good)' : 'var(--kx-warn)' }}>{ret >= 0 ? '▲' : '▼'} {pct(ret)}</b></div>
        </div>
        <EquityColumns history={history} concealed={concealed} />
        <div className="ov-legend">
          <span><i className="ov-sw" style={{ background: 'var(--kx-cat-1)' }} />Valor aplicado</span>
          <span><i className="ov-sw" style={{ background: 'var(--kx-cat-2)' }} />Ganho de capital</span>
          <span><i className="ov-sw" style={{ background: 'transparent', outline: '1.5px dashed var(--kx-warn)' }} />Perda</span>
        </div>
      </Card>

      {/* Alocação */}
      <Card
        className="lg:col-span-7"
        title="Alocação da carteira"
        sub="Como o seu patrimônio está dividido hoje"
        right={
          <div className="ov-seg" role="group" aria-label="Agrupar por">
            {([['class', 'Classe'], ['asset', 'Ativo'], ['inst', 'Instituição']] as const).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={allocBy === k} onClick={() => setAllocBy(k)}>{l}</button>
            ))}
          </div>
        }
      >
        <Breakdown items={alloc.items} total={alloc.total} concealed={concealed} caption="patrimônio" emptyText="Nenhuma aplicação." />
      </Card>

      {/* Rentabilidade x CDI x IPCA */}
      <Card className="lg:col-span-5" title="Rentabilidade x CDI e IPCA" sub={`No mesmo período: ${periodLabel}, o prazo médio das suas aplicações`}>
        {pctOfCdi !== null && (
          <p className="kx-inv-cdi">
            <b style={{ color: pctOfCdi >= 100 ? 'var(--kx-good)' : 'var(--kx-warn)' }}>{concealed ? '•••' : `${pctOfCdi.toFixed(0)}%`}</b>
            <span>do CDI{pctOfCdi >= 100 ? ' · acima do CDI' : ' · abaixo do CDI'}</span>
          </p>
        )}
        <ul className="kx-inv-bench">
          {[
            { name: 'Sua carteira', v: ret, color: 'var(--kx-cat-1)', strong: true },
            { name: `CDI (${cdi.toFixed(2).replace('.', ',')}% a.a.)`, v: cdiRet, color: 'var(--kx-cat-3)' },
            { name: `IPCA (${ipca.toFixed(2).replace('.', ',')}% em 12m)`, v: ipcaRet, color: 'var(--kx-cat-5)' },
          ].map((r, _, arr) => {
            const max = Math.max(0.01, ...arr.map(x => Math.abs(x.v)));
            return (
              <li key={r.name} className={r.strong ? 'is-strong' : ''}>
                <span className="kx-inv-bench-name"><i style={{ background: r.color }} />{r.name}</span>
                <span className="kx-inv-bench-track"><span style={{ width: `${(Math.abs(r.v) / max) * 100}%`, background: r.v < 0 ? 'var(--kx-warn)' : r.color }} /></span>
                <b>{concealed && r.strong ? '•••' : pct(r.v)}</b>
              </li>
            );
          })}
        </ul>
        <p className="text-[11.5px] text-[var(--kaxxa-muted)] mt-3 leading-snug">
          {ret - ipcaRet >= 0
            ? `Ganho real (acima da inflação): ${pct(ret - ipcaRet)} no período.`
            : `A carteira ficou ${pct(ret - ipcaRet).replace('−', '')} abaixo da inflação no período.`}
        </p>
      </Card>

      {/* Proventos */}
      <Card
        className="lg:col-span-12"
        title="Proventos recebidos"
        sub="Dividendos, JCP e rendimentos lançados no extrato, mês a mês"
      >
        <div className="kx-inv-kpis mb-4">
          <div><span>Últimos 12 meses</span><b>{brl(div12, concealed)}</b></div>
          <div><span>Média por mês</span><b>{brl(div12 / 12, concealed)}</b></div>
          <div><span>Meses com proventos</span><b>{divActive} de 12</b></div>
          <div><span>Yield on cost (12m)</span><b>{concealed ? '•••' : `${yieldOnCost.toFixed(2).replace('.', ',')}%`}</b></div>
        </div>
        {div12 <= 0 ? (
          <p className="text-[13px] text-[var(--kaxxa-muted)] py-6">Nenhum provento lançado nos últimos 12 meses. Lance os recebimentos no Extrato com a categoria &quot;Dividendos&quot; ou &quot;Rendimentos&quot; para acompanhar aqui.</p>
        ) : (
          <DividendColumns months={divMonths} concealed={concealed} />
        )}
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------- colunas: aplicado + ganho */
function EquityColumns({ history, concealed }: { history: { label: string; equity: number; applied: number }[]; concealed: boolean }) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const H = 250, L = 50, R = 8, T = 22, B = 28;
  const n = history.length;
  const top = niceTop(Math.max(1, ...history.map(h => Math.max(h.equity, h.applied))) * 1.08);
  const slot = W > 0 ? (W - L - R) / n : 0;
  const bw = Math.max(10, Math.min(34, slot * 0.58));
  const cx = (i: number) => L + slot * i + slot / 2;
  const y = (v: number) => T + ((top - v) / top) * (H - T - B);
  const hp = hover !== null ? history[hover] : null;
  return (
    <div ref={ref} className="relative w-full" style={{ height: H }} onMouseLeave={() => setHover(null)}>
      {W > 0 && (
        <svg width={W} height={H} className="block overflow-visible" role="img" aria-label="Evolução do patrimônio nos últimos 12 meses">
          {[0, top / 2, top].map(t => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--kx-grid)' }} />
              <text x={L - 10} y={y(t) + 4} textAnchor="end" className="ov-ax">{compact(t, concealed)}</text>
            </g>
          ))}
          {history.map((h, i) => {
            const base = Math.min(h.applied, h.equity);
            const diff = h.equity - h.applied;
            const x = cx(i) - bw / 2;
            const last = i === n - 1;
            return (
              <g key={h.label} style={{ opacity: hover !== null && hover !== i ? 0.45 : 1, transition: 'opacity .15s' }}>
                {base > 0 && (diff > 0
                  ? <rect x={x} y={y(base)} width={bw} height={Math.max(0, y(0) - y(base))} style={{ fill: 'var(--kx-cat-1)' }} />
                  : <path d={topRounded(x, y(base), bw, Math.max(0, y(0) - y(base)))} style={{ fill: 'var(--kx-cat-1)' }} />)}
                {diff > 0 && <path d={topRounded(x, y(h.equity), bw, Math.max(0, y(base) - y(h.equity) - 2))} style={{ fill: 'var(--kx-cat-2)' }} />}
                {diff < 0 && <rect x={x + 0.75} y={y(h.applied)} width={bw - 1.5} height={Math.max(0, y(h.equity) - y(h.applied) - 2)} rx={3} fill="none" strokeDasharray="3 3" strokeWidth={1.5} style={{ stroke: 'var(--kx-warn)' }} />}
                {(last || hover === i) && h.equity > 0 && (
                  <text x={cx(i)} y={y(Math.max(h.equity, h.applied)) - 7} textAnchor="middle" className="ov-val">{compact(h.equity, concealed)}</text>
                )}
                <text x={cx(i)} y={H - 8} textAnchor="middle" className={last ? 'ov-ax-strong' : 'ov-ax'}>{last ? 'Hoje' : h.label.slice(0, 3)}</text>
              </g>
            );
          })}
          <rect x={L} y={0} width={Math.max(0, W - L - R)} height={H} fill="transparent"
            onMouseMove={e => {
              const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
              setHover(Math.max(0, Math.min(n - 1, Math.floor((e.clientX - box.left - L) / Math.max(slot, 1)))));
            }} />
        </svg>
      )}
      {hp && hover !== null && (
        <div className="ov-tip" style={{ left: Math.max(0, Math.min(W - 220, cx(hover) + bw / 2 + 10)), top: 4 }}>
          <p className="ov-tip-h">{hover === n - 1 ? 'Hoje' : hp.label}</p>
          <p><span><i style={{ background: 'var(--kx-cat-1)' }} />Aplicado</span><b>{brl(hp.applied, concealed)}</b></p>
          <p><span><i style={{ background: hp.equity >= hp.applied ? 'var(--kx-cat-2)' : 'var(--kx-warn)' }} />{hp.equity >= hp.applied ? 'Ganho' : 'Perda'}</span><b>{brl(Math.abs(hp.equity - hp.applied), concealed)}</b></p>
          <p><span><i style={{ background: 'var(--kaxxa-ink)' }} />Patrimônio</span><b>{brl(hp.equity, concealed)}</b></p>
          {hp.applied > 0 && <p><span>Rentabilidade</span><b>{pct(((hp.equity - hp.applied) / hp.applied) * 100)}</b></p>}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- colunas: proventos por mês */
function DividendColumns({ months, concealed }: { months: { key: string; label: string; full: string; value: number }[]; concealed: boolean }) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const H = 200, L = 50, R = 8, T = 22, B = 28;
  const n = months.length;
  const top = niceTop(Math.max(1, ...months.map(m => m.value)) * 1.1);
  const slot = W > 0 ? (W - L - R) / n : 0;
  const bw = Math.max(10, Math.min(30, slot * 0.56));
  const cx = (i: number) => L + slot * i + slot / 2;
  const y = (v: number) => T + ((top - v) / top) * (H - T - B);
  const avg = months.reduce((t, m) => t + m.value, 0) / n;
  const best = months.reduce((b, m, i) => (m.value > months[b].value ? i : b), 0);
  const hp = hover !== null ? months[hover] : null;
  return (
    <div ref={ref} className="relative w-full" style={{ height: H }} onMouseLeave={() => setHover(null)}>
      {W > 0 && (
        <svg width={W} height={H} className="block overflow-visible" role="img" aria-label="Proventos recebidos nos últimos 12 meses">
          {[0, top / 2, top].map(t => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--kx-grid)' }} />
              <text x={L - 10} y={y(t) + 4} textAnchor="end" className="ov-ax">{compact(t, concealed)}</text>
            </g>
          ))}
          {months.map((m, i) => (
            <g key={m.key} style={{ opacity: hover !== null && hover !== i ? 0.45 : 1, transition: 'opacity .15s' }}>
              {m.value > 0 && <path d={topRounded(cx(i) - bw / 2, y(m.value), bw, Math.max(0, y(0) - y(m.value)))} style={{ fill: 'var(--kx-cat-3)' }} />}
              {(i === best || hover === i) && m.value > 0 && <text x={cx(i)} y={y(m.value) - 7} textAnchor="middle" className="ov-val">{compact(m.value, concealed)}</text>}
              <text x={cx(i)} y={H - 8} textAnchor="middle" className={i === n - 1 ? 'ov-ax-strong' : 'ov-ax'}>{m.label}</text>
            </g>
          ))}
          {avg > 0 && (
            <g pointerEvents="none">
              <line x1={L} x2={W - R} y1={y(avg)} y2={y(avg)} strokeDasharray="4 4" style={{ stroke: 'var(--kaxxa-muted)' }} />
              <text x={W - R} y={y(avg) - 6} textAnchor="end" className="ov-ax">média {compact(avg, concealed)}</text>
            </g>
          )}
          <rect x={L} y={0} width={Math.max(0, W - L - R)} height={H} fill="transparent"
            onMouseMove={e => {
              const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
              setHover(Math.max(0, Math.min(n - 1, Math.floor((e.clientX - box.left - L) / Math.max(slot, 1)))));
            }} />
        </svg>
      )}
      {hp && hover !== null && (
        <div className="ov-tip" style={{ left: Math.max(0, Math.min(W - 200, cx(hover) + bw / 2 + 10)), top: 4 }}>
          <p className="ov-tip-h" style={{ textTransform: 'capitalize' }}>{hp.full}</p>
          <p><span><i style={{ background: 'var(--kx-cat-3)' }} />Proventos</span><b>{brl(hp.value, concealed)}</b></p>
        </div>
      )}
    </div>
  );
}
