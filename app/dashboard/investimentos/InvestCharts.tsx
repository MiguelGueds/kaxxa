'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Breakdown, toSlices } from '../OverviewCharts';

/* Análises da carteira: avanço do patrimônio, de onde ele vem, instituições e rendimento por ativo. */

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export interface ChartAsset {
  name: string;
  institution: string;
  invested: number;
  balance: number;
  dividends: number;
}

interface Props {
  assets: ChartAsset[];
  /** Patrimônio no fim de cada um dos últimos 12 meses (o último é hoje). */
  history: { label: string; equity: number; applied: number }[];
  avgAporte: number;
  monthlyYield: number;
  concealed: boolean;
  /** Card extra que entra na linha das roscas (composição por classe). */
  children?: React.ReactNode;
}

const brl = (v: number, concealed: boolean, digits = 2) =>
  concealed ? 'R$ •••' : `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
const compact = (v: number, concealed: boolean) =>
  concealed ? '•••' : Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: Math.abs(v) >= 10000 ? 0 : 1 })}k` : v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });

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
  if (max <= 0) return 1000;
  const raw = max / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  return step * Math.ceil(max / step);
}

export default function InvestCharts({ assets, history, avgAporte, monthlyYield, concealed, children }: Props) {
  const invested = assets.reduce((t, a) => t + a.invested, 0);
  const balance = assets.reduce((t, a) => t + a.balance, 0);
  const dividends = assets.reduce((t, a) => t + a.dividends, 0);
  const gain = balance - invested;

  // Avanço: média de crescimento por mês nos últimos 12 meses e projeção para os próximos 12.
  const first = history.find(h => h.equity > 0);
  const months = first ? history.length - 1 - history.indexOf(first) : 0;
  const avgAdvance = first && months > 0 ? (balance - first.equity) / months : 0;
  const rate = balance > 0 ? monthlyYield / balance : 0;
  const now = new Date();
  const projection: { label: string; withAporte: number; onlyYield: number }[] = [];
  let a = balance;
  let b = balance;
  for (let i = 1; i <= 12; i++) {
    a = a * (1 + rate) + avgAporte;
    b = b * (1 + rate);
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    projection.push({ label: `${MONTHS[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`, withAporte: a, onlyYield: b });
  }

  const origin = [
    { name: 'Você aplicou', amount: invested, pct: 0, color: 'var(--kx-cat-1)' },
    ...(gain > 0 ? [{ name: 'Rendimento', amount: gain, pct: 0, color: 'var(--kx-cat-2)' }] : []),
    ...(dividends > 0 ? [{ name: 'Proventos recebidos', amount: dividends, pct: 0, color: 'var(--kx-cat-3)' }] : []),
  ].filter(i => i.amount > 0);
  const originTotal = origin.reduce((t, i) => t + i.amount, 0);
  origin.forEach(i => (i.pct = originTotal ? (i.amount / originTotal) * 100 : 0));

  const byInstitution = toSlices(assets.map(x => ({ name: x.institution || 'Sem instituição', amount: x.balance })), 5);

  const perAsset = assets
    .filter(x => x.invested > 0)
    .map(x => ({ name: x.name, gain: x.balance - x.invested, pct: ((x.balance - x.invested) / x.invested) * 100 }))
    .filter(x => Math.abs(x.gain) >= 0.01)
    .sort((x, y) => y.gain - x.gain);
  const shown = perAsset.length > 8 ? [...perAsset.slice(0, 5), ...perAsset.slice(-3)] : perAsset;
  const maxAbs = Math.max(1, ...shown.map(x => Math.abs(x.gain)));

  if (assets.length === 0) return null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
      <div className="lg:col-span-12 kaxxa-card p-4 sm:p-5 space-y-4">
        <header className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Avanço do patrimônio</h2>
            <p className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5">Últimos 12 meses e projeção dos próximos 12, mantendo o rendimento atual e o seu aporte médio</p>
          </div>
        </header>
        <div className="kx-inv-kpis">
          <div><span>Avanço médio por mês</span><b style={{ color: avgAdvance >= 0 ? 'var(--kx-good)' : 'var(--kx-warn)' }}>{avgAdvance >= 0 ? '+' : '−'}{brl(Math.abs(avgAdvance), concealed)}</b></div>
          <div><span>Aporte médio por mês</span><b>{brl(avgAporte, concealed)}</b></div>
          <div><span>Rendimento estimado por mês</span><b>{brl(monthlyYield, concealed)}</b></div>
          <div><span>Em 12 meses (com aportes)</span><b>{brl(projection[11]?.withAporte || balance, concealed, 0)}</b></div>
        </div>
        <AdvanceChart history={history} projection={projection} concealed={concealed} />
        <div className="ov-legend">
          <span><i className="ov-line" style={{ borderColor: 'var(--kx-cat-1)', borderTopWidth: 2 }} />Patrimônio</span>
          <span><i className="ov-line" style={{ borderColor: 'var(--kaxxa-muted)', borderTopStyle: 'dashed' }} />Total aplicado</span>
          <span><i className="ov-line" style={{ borderColor: 'var(--kx-cat-1)', borderTopStyle: 'dashed', borderTopWidth: 2 }} />Projeção com aportes</span>
          <span><i className="ov-line" style={{ borderColor: 'var(--kx-cat-2)', borderTopStyle: 'dotted', borderTopWidth: 2 }} />Projeção só rendendo</span>
        </div>
      </div>

      {children}

      <div className="lg:col-span-4 kaxxa-card p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">De onde vem seu patrimônio</h2>
        <p className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5 mb-2">
          {gain >= 0 ? `Para cada R$ 100 aplicados, a carteira já rendeu R$ ${concealed ? '•••' : invested > 0 ? ((gain / invested) * 100).toFixed(2).replace('.', ',') : '0'}` : `A carteira está ${brl(Math.abs(gain), concealed)} abaixo do que você aplicou`}
        </p>
        <Breakdown items={origin} total={originTotal} concealed={concealed} caption="patrimônio" emptyText="Nada aplicado ainda." />
      </div>

      <div className="lg:col-span-4 kaxxa-card p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Patrimônio por instituição</h2>
        <p className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5 mb-2">Onde o seu dinheiro está guardado</p>
        <Breakdown items={byInstitution.items} total={byInstitution.total} concealed={concealed} caption="investido" emptyText="Nenhuma aplicação." />
      </div>

      <div className="lg:col-span-12 kaxxa-card p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Rendimento por ativo</h2>
        <p className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5 mb-3">
          Quanto cada aplicação ganhou ou perdeu desde a compra{perAsset.length > 8 ? ' · os 5 que mais renderam e os 3 piores' : ''}
        </p>
        {shown.length === 0 ? (
          <p className="text-[13px] text-[var(--kaxxa-muted)] py-4">Ainda sem rendimento registrado.</p>
        ) : (
          <ul className="kx-inv-gains">
            {shown.map(x => {
              const up = x.gain >= 0;
              const w = (Math.abs(x.gain) / maxAbs) * 50;
              return (
                <li key={x.name}>
                  <span className="kx-inv-gains-name" title={x.name}>{x.name}</span>
                  <span className="kx-inv-gains-track" aria-hidden="true">
                    <i className="kx-inv-gains-mid" />
                    <i className="kx-inv-gains-bar" style={{ width: `${w}%`, left: up ? '50%' : `${50 - w}%`, background: up ? 'var(--kx-good)' : 'var(--kx-warn)', borderRadius: up ? '0 4px 4px 0' : '4px 0 0 4px' }} />
                  </span>
                  <span className="kx-inv-gains-val">
                    <b>{up ? '▲ +' : '▼ −'}{brl(Math.abs(x.gain), concealed)}</b>
                    <small>{up ? '+' : '−'}{Math.abs(x.pct).toFixed(2).replace('.', ',')}%</small>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function AdvanceChart({ history, projection, concealed }: {
  history: { label: string; equity: number; applied: number }[];
  projection: { label: string; withAporte: number; onlyYield: number }[];
  concealed: boolean;
}) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const H = 240, L = 50, R = 12, T = 16, B = 28;
  const pts = [
    ...history.map(h => ({ label: h.label, equity: h.equity as number | null, applied: h.applied as number | null, withAporte: null as number | null, onlyYield: null as number | null })),
    ...projection.map(p => ({ label: p.label, equity: null, applied: null, withAporte: p.withAporte, onlyYield: p.onlyYield })),
  ];
  const todayIdx = history.length - 1;
  // A projeção parte do ponto de hoje.
  if (pts[todayIdx]) { pts[todayIdx].withAporte = pts[todayIdx].equity; pts[todayIdx].onlyYield = pts[todayIdx].equity; }
  const n = pts.length;
  const top = niceTop(Math.max(1, ...pts.flatMap(p => [p.equity || 0, p.applied || 0, p.withAporte || 0])) * 1.08);
  const x = (i: number) => L + (i / Math.max(1, n - 1)) * (W - L - R);
  const y = (v: number) => T + ((top - v) / top) * (H - T - B);
  const path = (key: 'equity' | 'applied' | 'withAporte' | 'onlyYield') =>
    pts.map((p, i) => (p[key] === null ? null : `${x(i)},${y(p[key] as number)}`)).filter(Boolean).map((s, i) => `${i ? 'L' : 'M'}${s}`).join(' ');
  const area = (() => {
    const hp = pts.slice(0, todayIdx + 1);
    if (!hp.length) return '';
    return `${path('equity')} L${x(todayIdx)},${y(0)} L${x(0)},${y(0)} Z`;
  })();
  const hp = hover !== null ? pts[hover] : null;
  const step = n > 16 ? (W < 560 ? 4 : 2) : 1;

  return (
    <div ref={ref} className="relative w-full" style={{ height: H }} onMouseLeave={() => setHover(null)}>
      {W > 0 && (
        <svg width={W} height={H} className="block overflow-visible" role="img" aria-label="Patrimônio nos últimos 12 meses e projeção dos próximos 12">
          {[0, top / 2, top].map(t => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--kx-grid)' }} />
              <text x={L - 10} y={y(t) + 4} textAnchor="end" className="ov-ax">{compact(t, concealed)}</text>
            </g>
          ))}
          <rect x={x(todayIdx)} y={T} width={Math.max(0, W - R - x(todayIdx))} height={H - T - B} style={{ fill: 'var(--kaxxa-ink)', opacity: 0.03 }} />
          <text x={x(todayIdx) + 8} y={T + 12} className="ov-ax">projeção</text>
          <path d={area} style={{ fill: 'var(--kx-cat-1)', opacity: 0.1 }} />
          <path d={path('applied')} fill="none" strokeWidth={1.5} strokeDasharray="4 4" style={{ stroke: 'var(--kaxxa-muted)' }} />
          <path d={path('onlyYield')} fill="none" strokeWidth={2} strokeDasharray="2 4" strokeLinecap="round" style={{ stroke: 'var(--kx-cat-2)' }} />
          <path d={path('withAporte')} fill="none" strokeWidth={2} strokeDasharray="6 4" style={{ stroke: 'var(--kx-cat-1)' }} />
          <path d={path('equity')} fill="none" strokeWidth={2} strokeLinejoin="round" style={{ stroke: 'var(--kx-cat-1)' }} />
          <circle cx={x(todayIdx)} cy={y(pts[todayIdx]?.equity || 0)} r={4.5} strokeWidth={2} style={{ fill: 'var(--kx-cat-1)', stroke: 'var(--kaxxa-surface)' }} />
          {pts.map((p, i) => (i % step === 0 || i === todayIdx) && (
            <text key={p.label} x={x(i)} y={H - 8} textAnchor="middle" className={i === todayIdx ? 'ov-ax-strong' : 'ov-ax'}>{i === todayIdx ? 'Hoje' : p.label}</text>
          ))}
          {hp && hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} style={{ stroke: 'var(--kaxxa-border-strong, var(--kaxxa-border))' }} />
              {(['equity', 'withAporte', 'onlyYield'] as const).map(k => hp[k] !== null && (
                <circle key={k} cx={x(hover)} cy={y(hp[k] as number)} r={4} strokeWidth={2} style={{ fill: k === 'onlyYield' ? 'var(--kx-cat-2)' : 'var(--kx-cat-1)', stroke: 'var(--kaxxa-surface)' }} />
              ))}
            </g>
          )}
          <rect x={L} y={0} width={Math.max(0, W - L - R)} height={H} fill="transparent"
            onMouseMove={e => {
              const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
              const rel = (e.clientX - box.left - L) / Math.max(1, W - L - R);
              setHover(Math.max(0, Math.min(n - 1, Math.round(rel * (n - 1)))));
            }} />
        </svg>
      )}
      {hp && hover !== null && (
        <div className="ov-tip" style={{ left: Math.max(0, Math.min(W - 220, x(hover) + 12)), top: 4 }}>
          <p className="ov-tip-h">{hover === todayIdx ? 'Hoje' : hp.label}{hover > todayIdx ? ' · projeção' : ''}</p>
          {hp.equity !== null && <p><span><i style={{ background: 'var(--kx-cat-1)' }} />Patrimônio</span><b>{brl(hp.equity, concealed)}</b></p>}
          {hp.applied !== null && <p><span><i style={{ background: 'var(--kaxxa-muted)' }} />Aplicado</span><b>{brl(hp.applied, concealed)}</b></p>}
          {hover > todayIdx && hp.withAporte !== null && <p><span><i style={{ background: 'var(--kx-cat-1)' }} />Com aportes</span><b>{brl(hp.withAporte, concealed)}</b></p>}
          {hover > todayIdx && hp.onlyYield !== null && <p><span><i style={{ background: 'var(--kx-cat-2)' }} />Só rendendo</span><b>{brl(hp.onlyYield, concealed)}</b></p>}
        </div>
      )}
    </div>
  );
}
