'use client';

import { BankLogo } from '@/app/components/BankLogo';

/* Card compacto de uma dívida: rosca de pago x falta, saldo em destaque e a próxima parcela. */

export type CardDebt = {
  id: string;
  name: string;
  bank: string;
  status: 'ACTIVE' | 'PAID_OFF';
  originalAmount: number;
  currentBalance: number;
  totalPaid: number;
  totalDiscounts: number;
  totalInstallments: number;
  paidInstallments: number;
  monthlyPayment: number;
  isThirdPartyResponsibility?: boolean;
  thirdPartyDebtorName?: string;
};

const brl = (v: number, concealed: boolean, d = 2) =>
  concealed ? 'R$ •••' : `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })}`;

export function DebtRing({ paidPct, discPct, size = 64, stroke = 7, children }: { paidPct: number; discPct: number; size?: number; stroke?: number; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const paid = Math.max(0, Math.min(100, paidPct));
  const disc = Math.max(0, Math.min(100 - paid, discPct));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} style={{ stroke: 'var(--kx-track)' }} />
        {disc > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${(disc / 100) * c} ${c}`} strokeDashoffset={-(paid / 100) * c}
            style={{ stroke: 'color-mix(in srgb, var(--kx-good) 45%, transparent)' }} />
        )}
        {paid > 0.5 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${(paid / 100) * c} ${c}`} style={{ stroke: 'var(--kx-good)', transition: 'stroke-dasharray .6s' }} />
        )}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">{children}</div>
    </div>
  );
}

export default function DebtCard<D extends CardDebt>({ debt, concealed, next, startsOn, onOpen, onPay }: {
  debt: D;
  concealed: boolean;
  next: { label: string; value: number } | null;
  /** Mês em que a dívida começa, quando ainda não começou (ex.: "Jan/2029"). */
  startsOn?: string;
  onOpen: () => void;
  onPay: () => void;
}) {
  const done = debt.status === 'PAID_OFF' || debt.currentBalance <= 0;
  const base = Math.max(debt.originalAmount, debt.totalPaid + debt.totalDiscounts + Math.max(0, debt.currentBalance), 1);
  const paidPct = done ? 100 : (debt.totalPaid / base) * 100;
  const discPct = done ? 0 : (debt.totalDiscounts / base) * 100;
  const pct = Math.round(Math.min(100, paidPct + discPct));
  const flexible = !debt.totalInstallments || debt.totalInstallments <= 0;
  const later = Boolean(startsOn);

  return (
    <div
      className={`kx-debtcard ${later ? 'is-later' : ''} ${done ? 'is-done' : ''}`}
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === 'Enter' && onOpen()}
    >
      <div className="flex items-center gap-3">
        <DebtRing paidPct={paidPct} discPct={discPct}>
          <b className="text-[14px] font-semibold tabular-nums text-[var(--kaxxa-ink)]">{pct}%</b>
        </DebtRing>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <BankLogo name={debt.bank} size="sm" />
            <h3 className="truncate text-[14.5px] font-semibold text-[var(--kaxxa-ink)]">{debt.name}</h3>
          </div>
          <p className="mt-1 text-[20px] font-bold tracking-[-0.02em] tabular-nums text-[var(--kaxxa-ink)] leading-tight">
            {brl(Math.max(0, debt.currentBalance), concealed, 0)}
          </p>
          <p className="text-[12px] text-[var(--kaxxa-muted)] truncate tabular-nums">
            {done
              ? 'quitada'
              : later
                ? `${debt.totalInstallments}x de ${brl(debt.monthlyPayment, concealed)}`
                : `falta · pago ${brl(debt.totalPaid, concealed, 0)}${debt.totalDiscounts > 0 ? ` · economia ${brl(debt.totalDiscounts, concealed, 0)}` : ''}`}
          </p>
        </div>
      </div>

      <div className="kx-debtcard-foot">
        {done ? (
          <span className="text-[12.5px] font-semibold" style={{ color: 'var(--kx-good)' }}>✓ Dívida quitada</span>
        ) : later ? (
          <span className="kx-pill">Começa {startsOn?.toLowerCase()}</span>
        ) : (
          <>
            <span className="min-w-0 truncate text-[12.5px] text-[var(--kaxxa-muted)]">
              {next ? <>{!flexible && `${debt.paidInstallments}/${debt.totalInstallments} · `}próx. <b className="text-[var(--kaxxa-ink)]">{next.label}</b> · <b className="text-[var(--kaxxa-ink)] tabular-nums">{brl(next.value, concealed)}</b></> : 'Pagamento livre'}
            </span>
            <button type="button" onClick={e => { e.stopPropagation(); onPay(); }} className="shrink-0 h-8 px-3.5 rounded-full kaxxa-btn-primary text-[12.5px] font-semibold">Pagar</button>
          </>
        )}
        {debt.isThirdPartyResponsibility && <span className="kx-pill">paga por {debt.thirdPartyDebtorName || 'outra pessoa'}</span>}
      </div>
    </div>
  );
}
