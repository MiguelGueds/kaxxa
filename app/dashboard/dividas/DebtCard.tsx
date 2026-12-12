'use client';

import { BankLogo } from '@/app/components/BankLogo';

/* Card de uma dívida: rosca com quanto já foi pago x quanto falta, e a próxima parcela. */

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
  isThirdPartyResponsibility?: boolean;
  thirdPartyDebtorName?: string;
};

const brl = (v: number, concealed: boolean, d = 2) =>
  concealed ? 'R$ •••' : `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })}`;

export function DebtRing({ paidPct, discPct, size = 92, children }: { paidPct: number; discPct: number; size?: number; children?: React.ReactNode }) {
  const stroke = 10;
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
        {paid > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${(paid / 100) * c} ${c}`} style={{ stroke: 'var(--kx-good)', transition: 'stroke-dasharray .6s' }} />
        )}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">{children}</div>
    </div>
  );
}

export default function DebtCard<D extends CardDebt>({ debt, concealed, next, onOpen, onPay }: {
  debt: D;
  concealed: boolean;
  next: { label: string; value: number } | null;
  onOpen: () => void;
  onPay: () => void;
}) {
  const done = debt.status === 'PAID_OFF' || debt.currentBalance <= 0;
  const base = Math.max(debt.originalAmount, debt.totalPaid + debt.totalDiscounts + Math.max(0, debt.currentBalance), 1);
  const paidPct = done ? 100 : (debt.totalPaid / base) * 100;
  const discPct = done ? 0 : (debt.totalDiscounts / base) * 100;
  const pct = Math.round(Math.min(100, paidPct + discPct));
  const flexible = !debt.totalInstallments || debt.totalInstallments <= 0;

  return (
    <div className="kaxxa-card p-4 sm:p-5 flex flex-col gap-4 cursor-pointer transition-shadow hover:shadow-md" onClick={onOpen} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && onOpen()}>
      <div className="flex items-center gap-2.5 min-w-0">
        <BankLogo name={debt.bank} size="sm" />
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold text-[var(--kaxxa-ink)]">{debt.name}</h3>
          <p className="truncate text-[12.5px] text-[var(--kaxxa-muted)]">
            {debt.bank}
            {debt.isThirdPartyResponsibility ? ` · paga por ${debt.thirdPartyDebtorName || 'outra pessoa'}` : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <DebtRing paidPct={paidPct} discPct={discPct}>
          <b className="text-[18px] font-semibold tabular-nums text-[var(--kaxxa-ink)]">{pct}%</b>
          <span className="text-[11px] text-[var(--kaxxa-muted)]">{done ? 'quitada' : 'pago'}</span>
        </DebtRing>
        <dl className="flex-1 min-w-0 space-y-1.5 text-[13px] tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-1.5 text-[var(--kaxxa-muted)]"><i className="h-2.5 w-2.5 rounded-full" style={{ background: 'var(--kx-good)' }} />Pago</dt>
            <dd className="font-semibold text-[var(--kaxxa-ink)]">{brl(debt.totalPaid, concealed, 0)}</dd>
          </div>
          {debt.totalDiscounts > 0 && (
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-[var(--kaxxa-muted)]"><i className="h-2.5 w-2.5 rounded-full" style={{ background: 'color-mix(in srgb, var(--kx-good) 45%, transparent)' }} />Desconto</dt>
              <dd className="font-semibold" style={{ color: 'var(--kx-good)' }}>{brl(debt.totalDiscounts, concealed, 0)}</dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-1.5 text-[var(--kaxxa-muted)]"><i className="h-2.5 w-2.5 rounded-full bg-[var(--kx-track)]" />Falta</dt>
            <dd className="text-[15px] font-bold text-[var(--kaxxa-ink)]">{brl(Math.max(0, debt.currentBalance), concealed, 0)}</dd>
          </div>
          {!flexible && <p className="text-[12px] text-[var(--kaxxa-muted)]">{debt.paidInstallments} de {debt.totalInstallments} parcelas</p>}
        </dl>
      </div>

      {!done ? (
        <div className="flex items-center justify-between gap-2 border-t border-[var(--kaxxa-border)] pt-3">
          <span className="min-w-0 text-[13px] text-[var(--kaxxa-muted)]">
            {next ? <>Próxima: <b className="text-[var(--kaxxa-ink)] capitalize">{next.label}</b> · <b className="text-[var(--kaxxa-ink)] tabular-nums">{brl(next.value, concealed)}</b></> : 'Pagamento livre'}
          </span>
          <button type="button" onClick={e => { e.stopPropagation(); onPay(); }} className="shrink-0 h-9 px-4 rounded-full kaxxa-btn-primary text-[13px] font-semibold">Pagar</button>
        </div>
      ) : (
        <p className="border-t border-[var(--kaxxa-border)] pt-3 text-[13px] font-semibold" style={{ color: 'var(--kx-good)' }}>✓ Dívida quitada</p>
      )}
    </div>
  );
}
