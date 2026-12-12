'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Breakdown, toSlices, SERIES_PALETTE } from '../OverviewCharts';

/* Análise da carteira: evolução do patrimônio (linhas), alocação e aportes mês a mês. */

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
const CLASS_COLOR = Object.fromEntries(CLASS_ORDER.map((k, i) => [k, SERIES_PALETTE[i % SERIES_PALETTE.length]])) as Record<ClassKey, string>;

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

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export default function InvestCharts({ assets, history, concealed }: Props) {
  const [allocBy, setAllocBy] = useState<'class' | 'asset' | 'inst'>('class');
  const thisYear = new Date().getFullYear();
  const [aportePeriod, setAportePeriod] = useState<'12m' | number>('12m');
  if (assets.length === 0) return null;

  const invested = assets.reduce((t, a) => t + a.invested, 0);
  const balance = assets.reduce((t, a) => t + a.balance, 0);
  const gain = balance - invested;
  const ret = invested > 0 ? (gain / invested) * 100 : 0;
  const first = history.find(h => h.equity > 0);
  const grew12 = first ? balance - first.equity : 0;

  // Alocação
  const byClass = (() => {
    const sums = new Map<ClassKey, number>();
    assets.forEach(a => sums.set(a.classKey, (sums.get(a.classKey) || 0) + a.balance));
    const total = Array.from(sums.values()).reduce((t, v) => t + v, 0);
    const items = CLASS_ORDER.map(k => ({ name: CLASS_LABEL[k], amount: sums.get(k) || 0, pct: total ? ((sums.get(k) || 0) / total) * 100 : 0, color: CLASS_COLOR[k] }))
      .filter(i => i.amount > 0)
      .sort((a, b) => b.amount - a.amount);
    return { items, total };
  })();
  const byAsset = toSlices(assets.map(a => ({ name: a.name, amount: a.balance })), 6);
  const byInst = toSlices(assets.map(a => ({ name: a.institution || 'Sem instituição', amount: a.balance })), 5);
  const alloc = allocBy === 'class' ? byClass : allocBy === 'asset' ? byAsset : byInst;

  // Aportes: cada aplicação registrada entra no mês em que foi feita, separada por classe.
  const years = Array.from(new Set(assets.filter(a => a.createdAt).map(a => new Date(a.createdAt as string).getFullYear())))
    .filter(y => y <= thisYear)
    .sort((a, b) => b - a)
    .slice(0, 3);
  const today = new Date();
  const periodMonths = Array.from({ length: 12 }, (_, i) =>
    aportePeriod === '12m' ? new Date(today.getFullYear(), today.getMonth() - 11 + i, 1) : new Date(aportePeriod, i, 1)
  );
  const aporteMonths = periodMonths.map(d => {
    const key = monthKey(d);
    const by = {} as Record<ClassKey, number>;
    let count = 0;
    assets.forEach(a => {
      if (!a.createdAt || monthKey(new Date(a.createdAt)) !== key || a.invested <= 0) return;
      by[a.classKey] = (by[a.classKey] || 0) + a.invested;
      count++;
    });
    const total = Object.values(by).reduce((t, v) => t + v, 0);
    return { key, label: MONTHS[d.getMonth()], full: `${MONTHS_FULL[d.getMonth()]} de ${d.getFullYear()}`, by, total, count, future: key > monthKey(today) };
  });
  const aporteTotal = aporteMonths.reduce((t, m) => t + m.total, 0);
  const elapsed = aporteMonths.filter(m => !m.future).length || 1;
  const aporteAvg = aporteTotal / elapsed;
  const activeMonths = aporteMonths.filter(m => m.total > 0).length;
  const best = aporteMonths.reduce((b, m) => (m.total > b.total ? m : b), aporteMonths[0]);
  const curMonth = aporteMonths.find(m => m.key === monthKey(today));
  const aporteClasses = CLASS_ORDER.filter(k => aporteMonths.some(m => (m.by[k] || 0) > 0));
  const classTotals = aporteClasses.map(k => ({ k, v: aporteMonths.reduce((t, m) => t + (m.by[k] || 0), 0) })).sort((a, b) => b.v - a.v);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
      {/* Evolução do patrimônio */}
      <Card className="lg:col-span-8" title="Evolução do patrimônio" sub="Patrimônio e valor aplicado no fim de cada mês, nos últimos 12 meses">
        <div className="kx-inv-kpis mb-4">
          <div><span>Patrimônio</span><b>{brl(balance, concealed)}</b></div>
          <div><span>Valor aplicado</span><b>{brl(invested, concealed)}</b></div>
          <div><span>Ganho de capital</span><b style={{ color: gain >= 0 ? 'var(--kx-good)' : 'var(--kx-warn)' }}>{gain >= 0 ? '+' : '−'}{brl(Math.abs(gain), concealed)}</b></div>
          <div><span>Rentabilidade</span><b style={{ color: ret >= 0 ? 'var(--kx-good)' : 'var(--kx-warn)' }}>{ret >= 0 ? '▲' : '▼'} {pct(ret)}</b></div>
        </div>
        <EquityLines history={history} concealed={concealed} />
        <div className="ov-legend">
          <span><i className="ov-line" style={{ borderColor: 'var(--kx-cat-1)', borderTopWidth: 2 }} />Patrimônio</span>
          <span><i className="ov-line" style={{ borderColor: 'var(--kaxxa-muted)', borderTopStyle: 'dashed', borderTopWidth: 2 }} />Valor aplicado</span>
          <span>A área entre as linhas é o ganho · em 12 meses o patrimônio {grew12 >= 0 ? 'cresceu' : 'caiu'} {brl(Math.abs(grew12), concealed, 0)}</span>
        </div>
      </Card>

      {/* Alocação */}
      <Card
        className="lg:col-span-4"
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

      {/* Aportes mês a mês */}
      <Card
        className="lg:col-span-12"
        title="Aportes mês a mês"
        sub="Quanto você investiu em cada mês e em quais classes"
        right={
          <div className="ov-seg" role="group" aria-label="Período">
            <button type="button" aria-pressed={aportePeriod === '12m'} onClick={() => setAportePeriod('12m')}>12 meses</button>
            {years.map(y => (
              <button key={y} type="button" aria-pressed={aportePeriod === y} onClick={() => setAportePeriod(y)}>{y}</button>
            ))}
          </div>
        }
      >
        <div className="kx-inv-kpis mb-4">
          <div><span>Total aportado</span><b>{brl(aporteTotal, concealed)}</b></div>
          <div><span>Média por mês</span><b>{brl(aporteAvg, concealed)}</b></div>
          <div><span>Maior mês</span><b>{best && best.total > 0 ? `${best.label} · ${brl(best.total, concealed, 0)}` : '—'}</b></div>
          <div><span>Meses com aporte</span><b>{activeMonths} de {elapsed}</b></div>
        </div>
        {aporteTotal <= 0 ? (
          <p className="text-[13px] text-[var(--kaxxa-muted)] py-6">Nenhum aporte neste período.</p>
        ) : (
          <>
            <AporteColumns months={aporteMonths} classes={aporteClasses} avg={aporteAvg} concealed={concealed} />
            <div className="ov-legend">
              {aporteClasses.map(k => <span key={k}><i className="ov-sw" style={{ background: CLASS_COLOR[k] }} />{CLASS_LABEL[k]}</span>)}
              <span><i className="ov-line" style={{ borderTopStyle: 'dashed', borderColor: 'var(--kaxxa-muted)' }} />Média por mês</span>
            </div>
            <div className="kx-inv-aporte-foot">
              {curMonth && aportePeriod === '12m' && (
                <p>
                  <b>Este mês:</b> {brl(curMonth.total, concealed)}
                  {aporteAvg > 0 && (
                    <span style={{ color: curMonth.total >= aporteAvg ? 'var(--kx-good)' : 'var(--kaxxa-muted)' }}>
                      {' '}· {curMonth.total >= aporteAvg ? `${brl(curMonth.total - aporteAvg, concealed, 0)} acima da média` : `faltam ${brl(aporteAvg - curMonth.total, concealed, 0)} para chegar na média`}
                    </span>
                  )}
                </p>
              )}
              <p>
                <b>Para onde foi:</b>{' '}
                {classTotals.map((c, i) => (
                  <span key={c.k}>{i > 0 ? ' · ' : ''}{CLASS_LABEL[c.k]} {aporteTotal > 0 ? `${((c.v / aporteTotal) * 100).toFixed(0)}%` : ''}</span>
                ))}
              </p>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------- linhas: patrimônio x aplicado */
function EquityLines({ history, concealed }: { history: { label: string; equity: number; applied: number }[]; concealed: boolean }) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const H = 250, L = 50, R = 56, T = 16, B = 28;
  const n = history.length;
  const max = Math.max(1, ...history.map(h => Math.max(h.equity, h.applied)));
  const minV = Math.min(...history.map(h => Math.min(h.equity, h.applied)).filter(v => v > 0), max);
  // Linhas não precisam partir do zero: o eixo começa um pouco abaixo do menor valor para a variação aparecer.
  const lo = Math.max(0, minV - (max - minV) * 0.6 - max * 0.02);
  const step = Math.max(1, niceTop(Math.max(1, max - lo)) / 3);
  const floor = Math.floor(lo / step) * step;
  const top = floor + Math.max(1, Math.ceil((max * 1.02 - floor) / step)) * step;
  const x = (i: number) => L + (i / Math.max(1, n - 1)) * (W - L - R);
  const y = (v: number) => T + ((top - v) / Math.max(1, top - floor)) * (H - T - B);
  const line = (key: 'equity' | 'applied') => history.map((h, i) => `${i ? 'L' : 'M'}${x(i)},${y(Math.max(floor, h[key]))}`).join(' ');
  const gainArea = `${line('equity')} ${history.map((h, i) => `L${x(n - 1 - i)},${y(Math.max(floor, history[n - 1 - i].applied))}`).join(' ')} Z`;
  const ticks = [floor, floor + (top - floor) / 2, top];
  const hp = hover !== null ? history[hover] : null;
  const last = history[n - 1];
  return (
    <div ref={ref} className="relative w-full" style={{ height: H }} onMouseLeave={() => setHover(null)}>
      {W > 0 && n > 1 && (
        <svg width={W} height={H} className="block overflow-visible" role="img" aria-label="Patrimônio e valor aplicado nos últimos 12 meses">
          {ticks.map(t => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--kx-grid)' }} />
              <text x={L - 10} y={y(t) + 4} textAnchor="end" className="ov-ax">{compact(t, concealed)}</text>
            </g>
          ))}
          <path d={gainArea} style={{ fill: 'var(--kx-cat-1)', opacity: 0.12 }} />
          <path d={line('applied')} fill="none" strokeWidth={2} strokeDasharray="5 4" style={{ stroke: 'var(--kaxxa-muted)' }} />
          <path d={line('equity')} fill="none" strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" style={{ stroke: 'var(--kx-cat-1)' }} />
          <circle cx={x(n - 1)} cy={y(last.equity)} r={4.5} strokeWidth={2} style={{ fill: 'var(--kx-cat-1)', stroke: 'var(--kaxxa-surface)' }} />
          <text x={x(n - 1) + 8} y={y(last.equity) + 4} className="ov-val">{compact(last.equity, concealed)}</text>
          {Math.abs(y(last.applied) - y(last.equity)) > 14 && (
            <text x={x(n - 1) + 8} y={y(last.applied) + 4} className="ov-ax">{compact(last.applied, concealed)}</text>
          )}
          {history.map((h, i) => (i % (W < 560 ? 2 : 1) === 0 || i === n - 1) && (
            <text key={h.label} x={x(i)} y={H - 8} textAnchor="middle" className={i === n - 1 ? 'ov-ax-strong' : 'ov-ax'}>{i === n - 1 ? 'Hoje' : h.label.slice(0, 3)}</text>
          ))}
          {hp && hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} style={{ stroke: 'var(--kaxxa-border-strong, var(--kaxxa-border))' }} />
              <circle cx={x(hover)} cy={y(hp.applied)} r={4} strokeWidth={2} style={{ fill: 'var(--kaxxa-muted)', stroke: 'var(--kaxxa-surface)' }} />
              <circle cx={x(hover)} cy={y(hp.equity)} r={4.5} strokeWidth={2} style={{ fill: 'var(--kx-cat-1)', stroke: 'var(--kaxxa-surface)' }} />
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
          <p className="ov-tip-h">{hover === n - 1 ? 'Hoje' : hp.label}</p>
          <p><span><i style={{ background: 'var(--kx-cat-1)' }} />Patrimônio</span><b>{brl(hp.equity, concealed)}</b></p>
          <p><span><i style={{ background: 'var(--kaxxa-muted)' }} />Aplicado</span><b>{brl(hp.applied, concealed)}</b></p>
          <p><span>{hp.equity >= hp.applied ? 'Ganho' : 'Perda'}</span><b>{brl(Math.abs(hp.equity - hp.applied), concealed)}{hp.applied > 0 ? ` (${pct(((hp.equity - hp.applied) / hp.applied) * 100)})` : ''}</b></p>
          {hover > 0 && <p><span>Variação no mês</span><b>{hp.equity - history[hover - 1].equity >= 0 ? '+' : '−'}{brl(Math.abs(hp.equity - history[hover - 1].equity), concealed)}</b></p>}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- colunas empilhadas: aportes por classe */
function AporteColumns({ months, classes, avg, concealed }: {
  months: { key: string; label: string; full: string; by: Record<ClassKey, number>; total: number; count: number; future: boolean }[];
  classes: ClassKey[];
  avg: number;
  concealed: boolean;
}) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const H = 240, L = 50, R = 8, T = 22, B = 28;
  const n = months.length;
  const top = niceTop(Math.max(1, ...months.map(m => m.total)) * 1.1);
  const slot = W > 0 ? (W - L - R) / n : 0;
  const bw = Math.max(10, Math.min(34, slot * 0.58));
  const cx = (i: number) => L + slot * i + slot / 2;
  const y = (v: number) => T + ((top - v) / top) * (H - T - B);
  const hp = hover !== null ? months[hover] : null;
  return (
    <div ref={ref} className="relative w-full" style={{ height: H }} onMouseLeave={() => setHover(null)}>
      {W > 0 && (
        <svg width={W} height={H} className="block overflow-visible" role="img" aria-label="Aportes por mês, separados por classe">
          {[0, top / 2, top].map(t => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--kx-grid)' }} />
              <text x={L - 10} y={y(t) + 4} textAnchor="end" className="ov-ax">{compact(t, concealed)}</text>
            </g>
          ))}
          {months.map((m, i) => {
            let acc = 0;
            const segs = classes.map(k => { const from = acc; acc += m.by[k] || 0; return { k, from, to: acc }; }).filter(s => s.to > s.from);
            return (
              <g key={m.key} style={{ opacity: hover !== null && hover !== i ? 0.45 : m.future ? 0.35 : 1, transition: 'opacity .15s' }}>
                {segs.map((s, j) => {
                  const x = cx(i) - bw / 2;
                  const y1 = y(s.to);
                  const h = Math.max(0, y(s.from) - y1 - (j > 0 ? 2 : 0));
                  return j === segs.length - 1
                    ? <path key={s.k} d={topRounded(x, y1, bw, h)} style={{ fill: CLASS_COLOR[s.k] }} />
                    : <rect key={s.k} x={x} y={y1} width={bw} height={h} style={{ fill: CLASS_COLOR[s.k] }} />;
                })}
                {m.total > 0 && (hover === i || m.total >= Math.max(...months.map(z => z.total))) && (
                  <text x={cx(i)} y={y(m.total) - 7} textAnchor="middle" className="ov-val">{compact(m.total, concealed)}</text>
                )}
                <text x={cx(i)} y={H - 8} textAnchor="middle" className="ov-ax">{m.label}</text>
              </g>
            );
          })}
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
        <div className="ov-tip" style={{ left: Math.max(0, Math.min(W - 220, cx(hover) + bw / 2 + 10)), top: 4 }}>
          <p className="ov-tip-h" style={{ textTransform: 'capitalize' }}>{hp.full}</p>
          {hp.total <= 0 ? <p><span>Sem aportes</span><b>—</b></p> : (
            <>
              {classes.filter(k => (hp.by[k] || 0) > 0).map(k => (
                <p key={k}><span><i style={{ background: CLASS_COLOR[k] }} />{CLASS_LABEL[k]}</span><b>{brl(hp.by[k], concealed)}</b></p>
              ))}
              <p><span>Total · {hp.count} {hp.count === 1 ? 'aporte' : 'aportes'}</span><b>{brl(hp.total, concealed)}</b></p>
              {avg > 0 && <p><span>{hp.total >= avg ? 'Acima da média' : 'Abaixo da média'}</span><b>{brl(Math.abs(hp.total - avg), concealed)}</b></p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
