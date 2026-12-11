'use client';

import { useEffect, useRef, useState } from 'react';

/* Gráficos da Visão geral. Tudo em SVG desenhado na largura real do contêiner
   (texto nítido, sem esticar), com cores vindas dos tokens do tema. */

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => setWidth(Math.round(entries[0].contentRect.width)));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * Anima suavemente de um conjunto de valores para o próximo (e cresce do zero na 1ª vez),
 * para os gráficos não "pularem" quando os dados reais chegam depois do cache.
 */
function useTweened(values: number[], ms = 650): number[] {
  const key = values.map(v => Math.round(v * 100)).join(',');
  const [current, setCurrent] = useState<number[]>(() => values.map(() => 0));
  const fromRef = useRef<number[]>(current);
  useEffect(() => {
    const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      fromRef.current = values;
      setCurrent(values);
      return;
    }
    const from = fromRef.current.length === values.length ? fromRef.current : values.map(() => 0);
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const next = values.map((v, i) => from[i] + (v - from[i]) * e);
      fromRef.current = next;
      setCurrent(next);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ms]);
  return current.length === values.length ? current : values;
}

const fmt = (v: number, concealed: boolean, digits = 0) =>
  concealed ? '•••' : v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

const compact = (v: number, concealed: boolean) => {
  if (concealed) return '•••';
  if (Math.abs(v) >= 1000) return `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: v >= 10000 ? 0 : 1 })}k`;
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
};

function smooth(pts: [number, number][]) {
  if (pts.length === 0) return '';
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i - 1] || pts[i];
    const b = pts[i];
    const c = pts[i + 1];
    const e = pts[i + 2] || c;
    d += `C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)},${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)},${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0].toFixed(1)},${c[1].toFixed(1)}`;
  }
  return d;
}

function niceTop(max: number) {
  if (max <= 0) return 1000;
  const raw = max / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  return step * Math.ceil(max / step);
}

/* -------------------------------------------------------------------------- */
/* 1. Despesas por mês: 6 meses realizados + mês atual + 6 meses previstos      */
/* -------------------------------------------------------------------------- */
export interface ForecastParts {
  cards: number;
  fixed: number;
  debts: number;
  scheduled: number;
}

export interface SpendingPoint {
  key: string;
  label: string;
  fullLabel: string;
  realized: number;
  provisioned: number;
  parts?: ForecastParts;
  /** Origem do que já foi gasto: lançamentos do extrato e faturas de cartão. */
  realizedParts?: { statement: number; cards: number };
  /** Mês escolhido no seletor do topo. */
  selected?: boolean;
  offset: number; // 0 = mês atual, negativo = passado, positivo = futuro
}

export const FORECAST_SERIES: { key: keyof ForecastParts; label: string; color: string }[] = [
  { key: 'cards', label: 'Faturas', color: 'var(--kx-cat-1)' },
  { key: 'fixed', label: 'Custos fixos', color: 'var(--kx-cat-3)' },
  { key: 'debts', label: 'Parcelas de dívidas', color: 'var(--kx-cat-2)' },
  { key: 'scheduled', label: 'Agendados', color: 'var(--kx-prov)' },
];

export function SpendingTimeline({ points: rawPoints, concealed, scheduledLabel }: { points: SpendingPoint[]; concealed: boolean; scheduledLabel?: string }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const keys = FORECAST_SERIES.map(s => s.key);
  // Sem detalhamento, todo o previsto entra como uma única parte.
  const target = rawPoints.map(p => (p.parts ? p : { ...p, parts: { cards: 0, fixed: 0, debts: 0, scheduled: p.provisioned } }));
  const flat = target.flatMap(p => [p.realized, ...keys.map(k => p.parts?.[k] || 0)]);
  const tw = useTweened(flat);
  const stride = keys.length + 1;
  const [hover, setHover] = useState<number | null>(null);
  const H = 280;
  const L = 44;
  const R = 8;
  const T = 26;
  const B = 28;
  const n = target.length;
  const total = (p: SpendingPoint) => p.realized + p.provisioned;
  const past = target.filter(p => p.offset < 0 && p.realized > 0);
  const avg = past.length ? past.reduce((s, p) => s + p.realized, 0) / past.length : 0;
  const top = niceTop(Math.max(avg, ...target.map(total)) * 1.1);
  const slot = (W - L - R) / Math.max(1, n);
  const barW = Math.max(8, Math.min(34, slot * 0.56));
  const cx = (i: number) => L + slot * i + slot / 2;
  const y = (v: number) => T + ((top - v) / top) * (H - T - B);
  const ticks = [0, top / 3, (2 * top) / 3, top];
  const curIdx = target.findIndex(p => p.offset === 0);
  const hp = hover !== null ? target[hover] : null;

  return (
    <div ref={ref} className="relative w-full" style={{ height: H }} onMouseLeave={() => setHover(null)}>
      {W > 0 && (
        <svg width={W} height={H} className="block overflow-visible">
          {ticks.map(t => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--kx-grid)' }} />
              <text x={L - 10} y={y(t) + 4} textAnchor="end" className="ov-ax">{compact(t, concealed)}</text>
            </g>
          ))}
          {curIdx >= 0 && (
            <rect x={L + slot * (curIdx + 1)} y={T - 18} width={slot * (n - curIdx - 1)} height={H - B - T + 18} style={{ fill: 'var(--kaxxa-ink)', opacity: 0.025 }} />
          )}
          {target.map((p, i) => {
            const realizedV = tw[i * stride] ?? p.realized;
            let acc = realizedV;
            const segs = keys.map((k, j) => {
              const v = tw[i * stride + 1 + j] ?? (p.parts?.[k] || 0);
              const seg = { k, from: acc, to: acc + v, color: FORECAST_SERIES[j].color };
              acc += v;
              return seg;
            });
            const sum = total(p);
            const cur = p.offset === 0;
            const dim = hover !== null && hover !== i;
            return (
              <g key={p.key} style={{ opacity: dim ? 0.45 : 1, transition: 'opacity .15s' }}>
                {realizedV > 0 && (
                  <rect x={cx(i) - barW / 2} y={y(realizedV)} width={barW} height={Math.max(0, y(0) - y(realizedV))} rx={3} style={{ fill: 'var(--kaxxa-accent)' }} />
                )}
                {segs.map(s => s.to - s.from > 0.5 && (
                  <rect key={s.k} x={cx(i) - barW / 2} y={y(s.to)} width={barW} height={Math.max(0, y(s.from) - y(s.to) - 1)} rx={3} style={{ fill: s.color, opacity: 0.55 }} />
                ))}
                {sum > 0 && (
                  <text x={cx(i)} y={y(acc) - 7} textAnchor="middle" className={p.offset >= 0 ? 'ov-val' : 'ov-ax'}>{compact(sum, concealed)}</text>
                )}
                <text x={cx(i)} y={H - 8} textAnchor="middle" className={cur || p.selected ? "ov-ax-strong" : "ov-ax"}>{cur ? "Hoje" : p.label}</text>
                {p.selected && !cur && <line x1={cx(i) - barW / 2} x2={cx(i) + barW / 2} y1={H - 3} y2={H - 3} style={{ stroke: "var(--kaxxa-ink)", strokeWidth: 1.5 }} />}
              </g>
            );
          })}
          {avg > 0 && (
            <g pointerEvents="none">
              <line x1={L} x2={W - R} y1={y(avg)} y2={y(avg)} style={{ stroke: 'var(--kaxxa-muted)' }} strokeDasharray="1 4" strokeLinecap="round" />
              <text x={W - R} y={y(avg) - 6} textAnchor="end" className="ov-ax">média {compact(avg, concealed)}</text>
            </g>
          )}
          <rect
            x={L}
            y={0}
            width={Math.max(0, W - L - R)}
            height={H}
            fill="transparent"
            onMouseMove={e => {
              const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
              const i = Math.floor((e.clientX - box.left - L) / slot);
              setHover(Math.max(0, Math.min(n - 1, i)));
            }}
          />
        </svg>
      )}
      {hp && hover !== null && (
        <div className="ov-tip" style={{ left: Math.max(0, Math.min(W - 240, cx(hover) + barW / 2 + 10)), top: 6 }}>
          <p className="ov-tip-h">{hp.fullLabel} · {hp.offset < 0 ? 'realizado' : hp.offset === 0 ? 'mês atual' : 'previsto'}</p>
          {hp.realizedParts ? (
            <>
              {hp.realizedParts.statement > 0 && <p><span><i style={{ background: "var(--kaxxa-accent)" }} />Extrato</span><b>R$ {fmt(hp.realizedParts.statement, concealed, 2)}</b></p>}
              {hp.realizedParts.cards > 0 && <p><span><i style={{ background: "var(--kaxxa-accent)", opacity: 0.6 }} />Faturas de cartão</span><b>R$ {fmt(hp.realizedParts.cards, concealed, 2)}</b></p>}
            </>
          ) : hp.realized > 0 && <p><span><i style={{ background: 'var(--kaxxa-accent)' }} />{hp.offset <= 0 ? 'Gasto' : 'Já lançado'}</span><b>R$ {fmt(hp.realized, concealed, 2)}</b></p>}
          {FORECAST_SERIES.map(s => (hp.parts?.[s.key] || 0) > 0 && (
            <p key={s.key}><span><i style={{ background: s.color }} />{s.key === "scheduled" && scheduledLabel ? scheduledLabel : s.label}</span><b>R$ {fmt(hp.parts![s.key], concealed, 2)}</b></p>
          ))}
          {hp.offset >= 0 && <p><span><i style={{ background: 'var(--kaxxa-ink)' }} />Total do mês</span><b>R$ {fmt(total(hp), concealed, 2)}</b></p>}
          {hp.offset < 0 && avg > 0 && <p><span><i style={{ background: 'var(--kaxxa-muted)' }} />Contra a média</span><b>{hp.realized >= avg ? '+' : '−'}R$ {fmt(Math.abs(hp.realized - avg), concealed)}</b></p>}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Dia a dia: gasto de cada dia e o livre por dia daqui pra frente          */
/* -------------------------------------------------------------------------- */
export function DailySpendChart({ days: targetDays, today, freePerDay, dueDays, monthLabel, concealed }: {
  days: number[];
  today: number;
  freePerDay: number;
  dueDays: { day: number; name: string; amount: number }[];
  monthLabel: string;
  concealed: boolean;
}) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const days = useTweened(targetDays);
  const H = 200;
  const L = 40;
  const T = 24;
  const B = 22;
  const n = days.length;
  const top = niceTop(Math.max(freePerDay > 0 ? freePerDay * 1.3 : 0, ...targetDays) || 100);
  const slot = (W - L) / Math.max(1, n);
  const bw = Math.min(14, slot * 0.58);
  const x = (d: number) => L + (d - 0.5) * slot;
  const y = (v: number) => T + ((top - Math.min(v, top)) / top) * (H - T - B);
  const hd = hover;
  const due = (d: number) => dueDays.filter(b => b.day === d);

  return (
    <div ref={ref} className="relative w-full" style={{ height: H }} onMouseLeave={() => setHover(null)}>
      {W > 0 && (
        <svg width={W} height={H} className="block overflow-visible">
          {[0, top / 2, top].map(t => (
            <g key={t}>
              <line x1={L} x2={W} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--kx-grid)' }} />
              <text x={L - 8} y={y(t) + 4} textAnchor="end" className="ov-ax">{compact(t, concealed)}</text>
            </g>
          ))}
          {days.map((v, i) => {
            const d = i + 1;
            if (d > today) {
              return (
                <g key={d}>
                  {freePerDay > 0 && <rect x={x(d) - bw / 2} y={y(freePerDay)} width={bw} height={y(0) - y(freePerDay)} rx={2.5} style={{ fill: 'var(--kaxxa-accent)', opacity: 0.13 }} />}
                  {due(d).length > 0 && <circle cx={x(d)} cy={(freePerDay > 0 ? y(freePerDay) : y(0)) - 8} r={3} style={{ fill: 'var(--kx-warn)' }} />}
                </g>
              );
            }
            const h = Math.max(v > 0 ? 2 : 0, y(0) - y(v));
            return <rect key={d} x={x(d) - bw / 2} y={y(0) - h} width={bw} height={h} rx={2.5} style={{ fill: d === today ? 'var(--kaxxa-accent)' : 'var(--kaxxa-ink)', opacity: d === today ? 1 : 0.78 }} />;
          })}
          {freePerDay > 0 && today < n && (
            <g>
              <line x1={x(today + 1) - bw} x2={W} y1={y(freePerDay)} y2={y(freePerDay)} style={{ stroke: 'var(--kaxxa-accent)' }} strokeDasharray="3 4" />
              <text x={W} y={y(freePerDay) - 16} textAnchor="end" className="ov-val" style={{ fill: 'var(--kaxxa-accent)' }}>R$ {fmt(freePerDay, concealed)} livres por dia</text>
            </g>
          )}
          {[1, 5, 10, 15, 20, 25, n].map(d => (Math.abs(d - today) > 1 ? <text key={d} x={x(d)} y={H - 5} textAnchor="middle" className="ov-ax">{d}</text> : null))}
          <text x={x(today)} y={H - 5} textAnchor="middle" className="ov-ax-strong">hoje</text>
          <rect
            x={L}
            y={0}
            width={W - L}
            height={H}
            fill="transparent"
            onMouseMove={e => {
              const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
              setHover(Math.max(1, Math.min(n, Math.ceil((e.clientX - box.left - L) / slot))));
            }}
          />
        </svg>
      )}
      {hd !== null && (
        <div className="ov-tip" style={{ left: Math.min(W - 230, x(hd) + 12), top: 0 }}>
          <p className="ov-tip-h">{hd} de {monthLabel}{hd > today ? ' · à frente' : ''}</p>
          {hd <= today
            ? <p><span>Gasto no dia</span><b>R$ {fmt(targetDays[hd - 1], concealed, 2)}</b></p>
            : freePerDay > 0 && <p><span>Livre para gastar</span><b>R$ {fmt(freePerDay, concealed, 2)}</b></p>}
          {due(hd).map(b => <p key={b.name}><span><i style={{ background: 'var(--kx-warn)' }} />{b.name}</span><b>−R$ {fmt(b.amount, concealed, 2)}</b></p>)}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Categorias: rosca ou pizza, ligada à lista                               */
/* -------------------------------------------------------------------------- */
export interface CategorySlice {
  name: string;
  amount: number;
  pct: number;
  color: string;
}

function arc(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number) {
  const p = (r: number, a: number) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = p(r1, a0);
  const [x1, y1] = p(r1, a1);
  if (r0 <= 0) return `M${cx},${cy}L${x0},${y0}A${r1},${r1} 0 ${large} 1 ${x1},${y1}Z`;
  const [x2, y2] = p(r0, a1);
  const [x3, y3] = p(r0, a0);
  return `M${x0},${y0}A${r1},${r1} 0 ${large} 1 ${x1},${y1}L${x2},${y2}A${r0},${r0} 0 ${large} 0 ${x3},${y3}Z`;
}

export function CategoryPie({ items, total, mode, active, onActive, concealed, caption }: {
  items: CategorySlice[];
  total: number;
  mode: 'donut' | 'pie';
  active: number | null;
  onActive: (i: number | null) => void;
  concealed: boolean;
  caption: string;
}) {
  const amts = useTweened(items.map(it => it.amount));
  const amtSum = amts.reduce((s, v) => s + v, 0);
  const size = 176;
  const c = size / 2;
  const r1 = c - 8;
  const r0 = mode === 'donut' ? r1 - 22 : 0;
  let a = -Math.PI / 2;
  const single = items.length === 1;
  const focus = active !== null ? items[active] : null;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} onMouseLeave={() => onActive(null)}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="overflow-visible">
        {total <= 0 && <circle cx={c} cy={c} r={mode === 'donut' ? (r0 + r1) / 2 : r1} style={{ fill: mode === 'pie' ? 'var(--kx-track)' : 'none', stroke: 'var(--kx-track)', strokeWidth: mode === 'donut' ? 22 : 0 }} />}
        {items.map((it, i) => {
          const sweep = ((amts[i] ?? it.amount) / Math.max(amtSum || total, 1)) * Math.PI * 2;
          const a0 = a;
          const a1 = a + sweep;
          a = a1;
          const mid = (a0 + a1) / 2;
          const off = active === i ? 5 : 0;
          const gap = mode === 'donut' && !single ? 0.012 : 0;
          const d = single
            ? arc(c, c, r0, r1, -Math.PI / 2, Math.PI * 1.4999)
            : arc(c, c, r0, r1, a0 + gap, a1 - gap);
          return (
            <path
              key={it.name}
              d={d}
              onMouseEnter={() => onActive(i)}
              style={{
                fill: it.color,
                stroke: mode === 'pie' ? 'var(--kaxxa-canvas)' : 'none',
                strokeWidth: 1.5,
                transform: `translate(${Math.cos(mid) * off}px, ${Math.sin(mid) * off}px)`,
                opacity: active === null || active === i ? 1 : 0.4,
                transition: 'transform .18s, opacity .18s',
                cursor: 'pointer',
              }}
            />
          );
        })}
      </svg>
      {mode === 'donut' && (
        <div className="absolute inset-0 grid place-content-center text-center pointer-events-none">
          <span className="text-[11px] text-[var(--kaxxa-muted)]">{focus ? focus.name : caption}</span>
          <b className="text-[17px] font-medium tracking-[-0.02em] text-[var(--kaxxa-ink)] tabular-nums">R$ {fmt(focus ? focus.amount : total, concealed)}</b>
          {focus && <span className="text-[11px] text-[var(--kaxxa-muted)]">{focus.pct.toFixed(0)}% do total</span>}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Peças reutilizáveis para as páginas internas                            */
/* -------------------------------------------------------------------------- */
export const SERIES_PALETTE = [
  'var(--kx-cat-1)', 'var(--kx-cat-2)', 'var(--kx-cat-3)',
  'var(--kx-cat-4)', 'var(--kx-cat-5)', 'var(--kx-cat-6)',
];

/** Agrupa valores por nome, ordena, limita a `max` fatias (resto vira "Outros"). */
export function toSlices(entries: { name: string; amount: number }[], max = 6): { items: CategorySlice[]; total: number } {
  const map = new Map<string, number>();
  entries.forEach(e => { if (e.amount > 0) map.set(e.name || 'Sem categoria', (map.get(e.name || 'Sem categoria') || 0) + e.amount); });
  const ranked = Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  const total = ranked.reduce((s, [, v]) => s + v, 0);
  const head = ranked.slice(0, max);
  const rest = ranked.slice(max).reduce((s, [, v]) => s + v, 0);
  const items: CategorySlice[] = head.map(([name, amount], i) => ({ name, amount, pct: total ? (amount / total) * 100 : 0, color: SERIES_PALETTE[i % SERIES_PALETTE.length] }));
  if (rest > 0) items.push({ name: 'Outros', amount: rest, pct: total ? (rest / total) * 100 : 0, color: 'var(--kx-cat-other)' });
  return { items, total };
}

/** Rosca + lista lado a lado, com destaque sincronizado. */
export function Breakdown({ items, total, concealed, caption, emptyText }: {
  items: CategorySlice[];
  total: number;
  concealed: boolean;
  caption: string;
  emptyText: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  if (items.length === 0) return <p className="text-[13px] text-[var(--kaxxa-muted)] py-8">{emptyText}</p>;
  return (
    <div className="flex items-center gap-5 pt-1">
      <CategoryPie items={items} total={total} mode="donut" active={active} onActive={setActive} concealed={concealed} caption={caption} />
      <ul className="flex-1 min-w-0" onMouseLeave={() => setActive(null)}>
        {items.map((it, i) => (
          <li key={it.name} onMouseEnter={() => setActive(i)} className={`ov-cat ${active === i ? 'is-on' : ''}`}>
            <i style={{ background: it.color }} />
            <span className="truncate">{it.name}</span>
            <span className="tabular-nums">{compact(it.amount, concealed)}</span>
            <span className="ov-muted tabular-nums">{it.pct.toFixed(0)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Entradas x saídas por mês (barras pareadas) com linha de saldo do mês. */
export interface FlowPoint { key: string; label: string; fullLabel: string; income: number; expense: number; current?: boolean }

export function MonthlyFlow({ points: target, concealed, incomeLabel = 'Entradas', expenseLabel = 'Saídas' }: {
  points: FlowPoint[];
  concealed: boolean;
  incomeLabel?: string;
  expenseLabel?: string;
}) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const tw = useTweened(target.flatMap(p => [p.income, p.expense]));
  const points = target.map((p, i) => ({ ...p, income: tw[2 * i] ?? p.income, expense: tw[2 * i + 1] ?? p.expense }));
  const H = 240, L = 44, T = 16, B = 24;
  const n = points.length;
  const top = niceTop(Math.max(1, ...target.map(p => Math.max(p.income, p.expense))));
  const slot = (W - L) / Math.max(1, n);
  const bw = Math.min(12, slot * 0.26);
  const cx = (i: number) => L + (i + 0.5) * slot;
  const y = (v: number) => T + ((top - Math.max(0, Math.min(v, top))) / top) * (H - T - B);
  const net: [number, number][] = points.map((p, i) => [cx(i), y(Math.max(0, p.income - p.expense))]);
  const hp = hover !== null ? target[hover] : null;
  return (
    <div ref={ref} className="relative w-full" style={{ height: H }} onMouseLeave={() => setHover(null)}>
      {W > 0 && (
        <svg width={W} height={H} className="block overflow-visible">
          {[0, top / 2, top].map(t => (
            <g key={t}>
              <line x1={L} x2={W} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--kx-grid)' }} />
              <text x={L - 8} y={y(t) + 4} textAnchor="end" className="ov-ax">{compact(t, concealed)}</text>
            </g>
          ))}
          {hover !== null && <rect x={L + hover * slot} y={T - 6} width={slot} height={H - T - B + 6} rx={6} style={{ fill: 'var(--kaxxa-surface-muted)' }} />}
          {points.map((p, i) => {
            const hi = Math.max(p.income > 0 ? 2 : 0, y(0) - y(p.income));
            const he = Math.max(p.expense > 0 ? 2 : 0, y(0) - y(p.expense));
            return (
              <g key={p.key}>
                <rect x={cx(i) - bw - 1.5} y={y(0) - hi} width={bw} height={hi} rx={2.5} style={{ fill: 'var(--kaxxa-accent)' }} />
                <rect x={cx(i) + 1.5} y={y(0) - he} width={bw} height={he} rx={2.5} style={{ fill: 'var(--kaxxa-ink)', opacity: 0.72 }} />
                <text x={cx(i)} y={H - 6} textAnchor="middle" className={p.current ? 'ov-ax-strong' : 'ov-ax'}>{p.label}</text>
              </g>
            );
          })}
          {n > 1 && <path d={smooth(net)} fill="none" style={{ stroke: 'var(--kx-warn)' }} strokeWidth={1.5} strokeDasharray="3 3" />}
          <rect x={L} y={0} width={Math.max(0, W - L)} height={H} fill="transparent"
            onMouseMove={e => {
              const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
              setHover(Math.max(0, Math.min(n - 1, Math.floor((e.clientX - box.left - L) / slot))));
            }} />
        </svg>
      )}
      {hp && hover !== null && (
        <div className="ov-tip" style={{ left: Math.max(0, Math.min(W - 220, cx(hover) + 14)), top: 0 }}>
          <p className="ov-tip-h">{hp.fullLabel}</p>
          <p><span><i style={{ background: 'var(--kaxxa-accent)' }} />{incomeLabel}</span><b>R$ {fmt(hp.income, concealed, 2)}</b></p>
          <p><span><i style={{ background: 'var(--kaxxa-ink)', opacity: 0.72 }} />{expenseLabel}</span><b>R$ {fmt(hp.expense, concealed, 2)}</b></p>
          <p><span><i style={{ background: 'var(--kx-warn)' }} />Saldo</span><b>{hp.income - hp.expense < 0 ? '−' : ''}R$ {fmt(Math.abs(hp.income - hp.expense), concealed, 2)}</b></p>
        </div>
      )}
    </div>
  );
}

/** Lista de barras horizontais (uso de limite, saldo por conta, por pessoa...). */
export function BarList({ items, concealed, emptyText }: {
  items: { key: string; label: string; value: number; max?: number; color?: string; note?: string }[];
  concealed: boolean;
  emptyText: string;
}) {
  if (items.length === 0) return <p className="text-[13px] text-[var(--kaxxa-muted)] py-6">{emptyText}</p>;
  const peak = Math.max(1, ...items.map(i => i.max ?? i.value));
  return (
    <ul className="kx-bars">
      {items.map(it => {
        const base = it.max ?? peak;
        const pct = base > 0 ? Math.min(100, (Math.max(0, it.value) / base) * 100) : 0;
        return (
          <li key={it.key}>
            <div className="kx-bars-row">
              <span className="truncate">{it.label}</span>
              <b className="tabular-nums">R$ {fmt(it.value, concealed, 2)}</b>
            </div>
            <div className="kx-bars-track"><i style={{ width: `${pct}%`, background: it.color || 'var(--kaxxa-accent)' }} /></div>
            {it.note && <small>{it.note}</small>}
          </li>
        );
      })}
    </ul>
  );
}

/** Converte o nome de uma subcategoria no nome da categoria principal (para gráficos consolidados). */
export function makeParentResolver(cats: { id: string; name: string; parentId?: string | null; parent_id?: string | null }[]) {
  const byId = new Map(cats.map(c => [c.id, c]));
  const map = new Map<string, string>();
  cats.forEach(c => {
    const pid = c.parentId ?? c.parent_id;
    const parent = pid ? byId.get(pid) : undefined;
    map.set(c.name.trim().toLowerCase(), parent ? parent.name : c.name);
  });
  return (name?: string | null): string => {
    const raw = (name || '').trim();
    if (!raw) return 'Sem categoria';
    const base = raw.includes('/') ? raw.split('/')[0].trim() || raw : raw;
    return map.get(raw.toLowerCase()) || map.get(base.toLowerCase()) || base;
  };
}

/** Espaço reservado enquanto os dados do servidor chegam (evita mostrar valores provisórios). */
export function ChartSkeleton({ height }: { height: number }) {
  return (
    <div className="kx-chart-skel" style={{ height }} aria-busy="true" aria-label="Carregando gráfico">
      <span />
    </div>
  );
}
