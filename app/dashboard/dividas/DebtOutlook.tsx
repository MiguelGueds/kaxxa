'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { SERIES_PALETTE } from '../OverviewCharts';

/*
  Panorama das dívidas para os próximos meses, só as suas (sem as pagas por terceiros):
  - Parcelas por mês: barras empilhadas por dívida, mostrando quando cada uma acaba.
  - Saldo devedor: quanto ainda falta pagar no fim de cada mês, até zerar.
*/

export type OutlookDebt = {
  id: string;
  name: string;
  status: 'ACTIVE' | 'PAID_OFF';
  monthlyPayment: number;
  totalInstallments: number;
  paidInstallments: number;
  startDate: string;
  currentBalance: number;
  isThirdPartyResponsibility?: boolean;
};

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MONTHS_FULL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function useWidth(): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

const niceTop = (v: number) => {
  if (v <= 0) return 100;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / p / 0.5) * 0.5 * p;
};
const brl = (v: number, concealed: boolean, d = 2) =>
  concealed ? '•••' : v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const compact = (v: number, concealed: boolean) =>
  concealed ? '•••' : v >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : v.toFixed(0);

export default function DebtOutlook({ debts, concealed }: { debts: OutlookDebt[]; concealed: boolean }) {
  const [view, setView] = useState<'monthly' | 'balance'>('monthly');
  const [hover, setHover] = useState<number | null>(null);
  const [ref, W] = useWidth();

  const data = useMemo(() => {
    const now = new Date();
    const curIdx = now.getFullYear() * 12 + now.getMonth();
    const own = debts.filter(d => d.status === 'ACTIVE' && !d.isThirdPartyResponsibility && d.monthlyPayment > 0 && d.totalInstallments > 0 && d.totalInstallments > d.paidInstallments);
    const plans = own.map(d => {
      const [sy, sm] = (d.startDate || '').split('-').map(Number);
      const startIdx = sy && sm ? sy * 12 + sm - 1 : curIdx;
      const from = Math.max(0, startIdx - curIdx);
      const remaining = d.totalInstallments - d.paidInstallments;
      return { d, from, to: from + remaining - 1 };
    });
    const lastMonth = plans.reduce((m, p) => Math.max(m, p.to), 0);
    const n = Math.max(12, Math.min(48, lastMonth + 2));
    // As 5 maiores parcelas ganham cor própria; o resto vira "Outras".
    const ranked = [...plans].sort((a, b) => b.d.monthlyPayment - a.d.monthlyPayment);
    const named = ranked.slice(0, 5);
    const series = [
      ...named.map((p, i) => ({ key: p.d.id, label: p.d.name, color: SERIES_PALETTE[i % SERIES_PALETTE.length] })),
      ...(ranked.length > 5 ? [{ key: '__other', label: 'Outras', color: 'var(--kx-cat-other)' }] : []),
    ];
    const keyOf = (id: string) => (named.some(p => p.d.id === id) ? id : '__other');
    let balance = own.reduce((t, d) => t + d.currentBalance, 0);
    const points = Array.from({ length: n }, (_, i) => {
      const idx = curIdx + i;
      const by: Record<string, number> = {};
      let total = 0;
      plans.forEach(p => {
        if (i < p.from || i > p.to) return;
        const k = keyOf(p.d.id);
        by[k] = (by[k] || 0) + p.d.monthlyPayment;
        total += p.d.monthlyPayment;
      });
      balance = Math.max(0, balance - total);
      const ending = plans.filter(p => p.to === i).map(p => p.d.name);
      return { idx, y: Math.floor(idx / 12), m: idx % 12, by, total, balance, ending };
    });
    const startBalance = own.reduce((t, d) => t + d.currentBalance, 0);
    const payoff = plans.length ? points[Math.min(points.length - 1, lastMonth)] : null;
    return { points, series, startBalance, payoff, count: own.length };
  }, [debts]);

  if (data.count === 0) {
    return <p className="py-10 text-center text-[14px] text-[var(--kaxxa-muted)]">Nenhuma dívida parcelada em aberto no seu nome.</p>;
  }

  const { points, series } = data;
  const H = 240, L = 46, R = 10, T = 20, B = 30;
  const n = points.length;
  const slot = W > 0 ? (W - L - R) / n : 0;
  const bw = Math.max(4, Math.min(26, slot * 0.62));
  const cx = (i: number) => L + slot * i + slot / 2;
  const top = niceTop(view === 'monthly' ? Math.max(...points.map(p => p.total)) * 1.08 : Math.max(data.startBalance, 1) * 1.05);
  const y = (v: number) => T + ((top - v) / top) * (H - T - B);
  const labelEvery = n > 30 ? 6 : n > 18 ? 3 : 2;
  const hp = hover !== null ? points[hover] : null;
  const first = points[0];
  const in12 = points[Math.min(11, n - 1)];
  const balancePath = [`M${cx(0)},${y(data.startBalance)}`, ...points.map((p, i) => `L${cx(i)},${y(p.balance)}`)].join(' ');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13.5px] text-[var(--kaxxa-muted)]">
          {view === 'monthly' ? (
            <>Hoje: <b className="text-[var(--kaxxa-ink)]">R$ {brl(first.total, concealed)}/mês</b> · em {MONTHS[in12.m].toLowerCase()}/{String(in12.y).slice(2)}: <b className="text-[var(--kaxxa-ink)]">R$ {brl(in12.total, concealed)}/mês</b></>
          ) : (
            <>Livre das dívidas parceladas em <b className="text-[var(--kaxxa-ink)]">{data.payoff ? `${MONTHS_FULL[data.payoff.m]} de ${data.payoff.y}` : '—'}</b></>
          )}
        </p>
        <div className="ov-seg !rounded-full !p-1" role="group" aria-label="Tipo de gráfico">
          {([['monthly', 'Parcelas por mês'], ['balance', 'Saldo devedor']] as const).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className="!h-8 !px-3.5 !rounded-full !text-[13px]">{l}</button>
          ))}
        </div>
      </div>

      <div ref={ref} className="relative w-full" style={{ height: H }} onMouseLeave={() => setHover(null)}>
        {W > 0 && (
          <svg width={W} height={H} className="block overflow-visible" role="img" aria-label={view === 'monthly' ? 'Parcelas por mês nos próximos meses' : 'Saldo devedor nos próximos meses'}>
            {[0, top / 2, top].map(t => (
              <g key={t}>
                <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--kx-grid)' }} />
                <text x={L - 8} y={y(t) + 4} textAnchor="end" className="ov-ax">{compact(t, concealed)}</text>
              </g>
            ))}
            {view === 'monthly'
              ? points.map((p, i) => {
                  let acc = 0;
                  const segs = series.map(s => {
                    const from = acc;
                    acc += p.by[s.key] || 0;
                    return { s, from, to: acc };
                  }).filter(g => g.to > g.from);
                  return (
                    <g key={p.idx} style={{ opacity: hover !== null && hover !== i ? 0.45 : 1, transition: 'opacity .15s' }}>
                      {segs.map((g, j) => (
                        <rect key={g.s.key} x={cx(i) - bw / 2} y={y(g.to)} width={bw} height={Math.max(0, y(g.from) - y(g.to) - (j > 0 ? 1.5 : 0))} rx={j === segs.length - 1 ? 3 : 0} style={{ fill: g.s.color }} />
                      ))}
                      {p.ending.length > 0 && <circle cx={cx(i)} cy={y(p.total) - 7} r={3} style={{ fill: 'var(--kx-good)' }} />}
                    </g>
                  );
                })
              : (
                <>
                  <path d={`${balancePath} L${cx(n - 1)},${y(0)} L${cx(0)},${y(0)} Z`} style={{ fill: 'var(--kx-cat-1)', opacity: 0.1 }} />
                  <path d={balancePath} fill="none" strokeWidth={2.4} strokeLinejoin="round" style={{ stroke: 'var(--kx-cat-1)' }} />
                  {hover !== null && <circle cx={cx(hover)} cy={y(points[hover].balance)} r={4.5} style={{ fill: 'var(--kx-cat-1)' }} />}
                </>
              )}
            {points.map((p, i) =>
              i % labelEvery === 0 ? (
                <text key={p.idx} x={cx(i)} y={H - 10} textAnchor="middle" className="ov-ax">{p.m === 0 || i === 0 ? `${MONTHS[p.m]} ${String(p.y).slice(2)}` : MONTHS[p.m]}</text>
              ) : null
            )}
            <rect x={L} y={0} width={Math.max(0, W - L - R)} height={H} fill="transparent"
              onMouseMove={e => {
                const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                setHover(Math.max(0, Math.min(n - 1, Math.floor((e.clientX - box.left - L) / Math.max(slot, 1)))));
              }} />
          </svg>
        )}
        {hp && hover !== null && (
          <div className="ov-tip" style={{ left: Math.max(0, Math.min(W - 240, cx(hover) + 12)), top: 4 }}>
            <p className="ov-tip-h">{MONTHS_FULL[hp.m]} de {hp.y}</p>
            {view === 'monthly' ? (
              <>
                {series.map(s => (hp.by[s.key] || 0) > 0 && (
                  <p key={s.key}><span><i style={{ background: s.color }} />{s.label}</span><b>R$ {brl(hp.by[s.key], concealed)}</b></p>
                ))}
                <p><span><i style={{ background: 'var(--kaxxa-ink)' }} />Total do mês</span><b>R$ {brl(hp.total, concealed)}</b></p>
                {hp.ending.length > 0 && <p><span><i style={{ background: 'var(--kx-good)' }} />Última parcela</span><b>{hp.ending.join(', ')}</b></p>}
              </>
            ) : (
              <p><span><i style={{ background: 'var(--kx-cat-1)' }} />Ainda vai faltar</span><b>R$ {brl(hp.balance, concealed)}</b></p>
            )}
          </div>
        )}
      </div>

      {view === 'monthly' && (
        <div className="ov-legend">
          {series.map(s => <span key={s.key}><i className="ov-sw" style={{ background: s.color }} />{s.label}</span>)}
          <span><i className="ov-sw rounded-full" style={{ background: 'var(--kx-good)' }} />mês da última parcela</span>
        </div>
      )}
    </div>
  );
}
