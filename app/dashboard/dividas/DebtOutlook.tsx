'use client';

import { useMemo } from 'react';

/*
  Linha do tempo das dívidas (só as suas): uma barra por dívida, do mês da 1ª parcela até o da última.
  O pedaço já pago fica em verde, uma linha marca "hoje" e cada barra diz quando a dívida acaba.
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

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_FULL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const label = (idx: number) => `${MONTHS[idx % 12]}/${String(Math.floor(idx / 12)).slice(2)}`;
const brl = (v: number, concealed: boolean) =>
  concealed ? '•••' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function DebtOutlook<D extends OutlookDebt>({ debts, concealed, onOpen }: { debts: D[]; concealed: boolean; onOpen?: (d: D) => void }) {
  const data = useMemo(() => {
    const now = new Date();
    const cur = now.getFullYear() * 12 + now.getMonth();
    const rows = debts
      .filter(d => d.status === 'ACTIVE' && !d.isThirdPartyResponsibility && d.monthlyPayment > 0 && d.totalInstallments > 0 && d.totalInstallments > d.paidInstallments)
      .map(d => {
        const [sy, sm] = (d.startDate || '').split('-').map(Number);
        const remaining = d.totalInstallments - d.paidInstallments;
        // Sem data de início: considera que a próxima parcela é a deste mês.
        const start = sy && sm ? sy * 12 + sm - 1 : cur - d.paidInstallments;
        const nextIdx = Math.max(cur, start + d.paidInstallments);
        const end = nextIdx + remaining - 1;
        return { d, start: Math.min(start, nextIdx - d.paidInstallments), paidUntil: nextIdx, end, remaining, future: start > cur };
      })
      .sort((a, b) => a.end - b.end);
    if (rows.length === 0) return null;
    const from = Math.min(cur, ...rows.map(r => r.start));
    const to = Math.max(cur + 6, ...rows.map(r => r.end)) + 1;
    const span = Math.max(1, to - from);
    const monthly = rows.filter(r => !r.future).reduce((t, r) => t + r.d.monthlyPayment, 0);
    const last = rows[rows.length - 1].end;
    // Marcas de ano no eixo (no máximo ~7).
    const firstYear = Math.ceil(from / 12);
    const lastYear = Math.floor(to / 12);
    const years = Array.from({ length: Math.max(0, lastYear - firstYear + 1) }, (_, i) => firstYear + i);
    const step = Math.max(1, Math.ceil(years.length / 7));
    return { cur, rows, from, span, monthly, last, years: years.filter((_, i) => i % step === 0) };
  }, [debts]);

  if (!data) {
    return <p className="py-10 text-center text-[14px] text-[var(--kaxxa-muted)]">Nenhuma dívida parcelada em aberto no seu nome.</p>;
  }

  const pos = (idx: number) => ((idx - data.from) / data.span) * 100;
  const today = pos(data.cur);

  return (
    <div className="space-y-4">
      <p className="text-[14px] text-[var(--kaxxa-muted)]">
        Hoje você paga <b className="text-[var(--kaxxa-ink)] tabular-nums">R$ {brl(data.monthly, concealed)}/mês</b> em parcelas ·
        livre de todas em <b className="text-[var(--kaxxa-ink)]">{MONTHS_FULL[data.last % 12]} de {Math.floor(data.last / 12)}</b>
      </p>

      <ul className="space-y-3.5">
        {data.rows.map(r => {
          const paidPct = (r.d.paidInstallments / r.d.totalInstallments) * 100;
          return (
            <li key={r.d.id}>
              <button type="button" onClick={() => onOpen?.(r.d)} className="w-full text-left group" title="Abrir dívida">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-[14.5px] font-medium text-[var(--kaxxa-ink)] group-hover:text-[var(--kaxxa-accent)]">{r.d.name}</span>
                    <span className="block text-[12.5px] text-[var(--kaxxa-muted)] tabular-nums">
                      R$ {brl(r.d.monthlyPayment, concealed)}/mês · {r.d.paidInstallments} de {r.d.totalInstallments} pagas
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[13px] font-semibold text-[var(--kaxxa-ink)]">{r.future ? `começa ${label(r.start)}` : `acaba ${label(r.end)}`}</span>
                    <span className="block text-[12px] text-[var(--kaxxa-muted)]">{r.future ? `acaba ${label(r.end)}` : `${r.remaining} ${r.remaining === 1 ? 'parcela' : 'parcelas'}`}</span>
                  </span>
                </div>
                <div className="relative mt-1.5 h-3 rounded-full bg-[var(--kx-track)]">
                  <span
                    className="absolute inset-y-0 rounded-full overflow-hidden"
                    style={{ left: `${pos(r.start)}%`, width: `${Math.max(1.5, pos(r.end + 1) - pos(r.start))}%`, background: 'color-mix(in srgb, var(--kx-cat-1) 30%, transparent)' }}
                  >
                    <span className="absolute inset-y-0 left-0" style={{ width: `${paidPct}%`, background: 'var(--kx-good)' }} />
                  </span>
                  <span className="absolute -top-1 -bottom-1 w-[2px] rounded-full bg-[var(--kaxxa-ink)] opacity-60" style={{ left: `${today}%` }} aria-hidden />
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      {/* Eixo do tempo */}
      <div className="relative h-5 text-[11.5px] text-[var(--kaxxa-muted)] tabular-nums" aria-hidden>
        {data.years.map(y => (
          <span key={y} className="absolute -translate-x-1/2" style={{ left: `${pos(y * 12)}%` }}>{y}</span>
        ))}
      </div>

      <div className="ov-legend">
        <span><i className="ov-sw" style={{ background: 'var(--kx-good)' }} />já pago</span>
        <span><i className="ov-sw" style={{ background: 'color-mix(in srgb, var(--kx-cat-1) 30%, transparent)' }} />falta pagar</span>
        <span><i className="ov-sw" style={{ background: 'var(--kaxxa-ink)', opacity: 0.6, width: 3 }} />hoje</span>
      </div>
    </div>
  );
}
