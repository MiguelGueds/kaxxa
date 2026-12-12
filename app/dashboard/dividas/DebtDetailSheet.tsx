'use client';

import { useState } from 'react';
import { Pencil, Trash2, X, Check } from 'lucide-react';

/*
  Detalhe de uma dívida, pensado para quem não é da área: quanto falta, um botão para pagar
  a próxima parcela e a lista das parcelas mês a mês (paga, atrasada, próxima, futura).
*/

export type SheetPayment = {
  id: string;
  date: string;
  type: 'REGULAR' | 'EXTRAORDINARY';
  amountPaid: number;
  discountOrSavedInterest: number;
  installmentNumber?: number;
  installmentsCovered?: number;
  notes?: string;
};

export type SheetDebt = {
  id: string;
  name: string;
  bank: string;
  status: 'ACTIVE' | 'PAID_OFF';
  originalAmount: number;
  currentBalance: number;
  totalPaid: number;
  totalDiscounts: number;
  monthlyPayment: number;
  totalInstallments: number;
  paidInstallments: number;
  dueDay: number;
  startDate: string;
  amortizations: SheetPayment[];
};

type Props<D extends SheetDebt> = {
  debt: D;
  concealed: boolean;
  coveredMap: Map<number, SheetPayment>;
  expectedValue: (num: number) => number;
  dueLabelOf?: (num: number) => string;
  monthKeyOf: (num: number) => string; // AAAA-MM da parcela
  onClose: () => void;
  onPay: (opts: { type: 'REGULAR' | 'EXTRAORDINARY'; installmentNumber?: number }) => void;
  onEditPayment: (p: SheetPayment) => void;
  onDeletePayment: (p: SheetPayment) => void;
  onEdit: () => void;
  onDelete: () => void;
};

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const brl = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const monthLabel = (key: string) => (key ? `${MONTHS[Number(key.slice(5)) - 1]}/${key.slice(2, 4)}` : '');

export default function DebtDetailSheet<D extends SheetDebt>({ debt, concealed, coveredMap, expectedValue, dueLabelOf, monthKeyOf, onClose, onPay, onEditPayment, onDeletePayment, onEdit, onDelete }: Props<D>) {
  const [view, setView] = useState<'next' | 'paid' | 'all'>('next');
  const money = (v: number) => (concealed ? 'R$ •••' : `R$ ${brl(v)}`);
  const flexible = !debt.totalInstallments || debt.totalInstallments <= 0;
  const total = Math.max(1, debt.totalInstallments || 1);
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const done = debt.status === 'PAID_OFF' || debt.currentBalance <= 0;
  const settled = debt.originalAmount > 0 ? Math.min(100, ((debt.totalPaid + debt.totalDiscounts) / debt.originalAmount) * 100) : done ? 100 : 0;

  const rows = flexible
    ? []
    : Array.from({ length: total }, (_, i) => {
        const num = i + 1;
        const rec = coveredMap.get(num);
        const key = monthKeyOf(num);
        const status = (rec ? 'paid' : key && key < todayKey ? 'late' : 'future') as 'paid' | 'late' | 'next' | 'future';
        return { num, rec, key, status };
      });
  const firstOpen = rows.find(r => r.status !== 'paid');
  if (firstOpen && firstOpen.status === 'future') firstOpen.status = 'next';
  const lateCount = rows.filter(r => r.status === 'late').length;

  const visible =
    view === 'paid' ? rows.filter(r => r.status === 'paid').reverse() : view === 'next' ? rows.filter(r => r.status !== 'paid').slice(0, 12) : rows;

  const statusPill = (s: string) =>
    s === 'paid' ? (
      <span className="kx-pill is-good"><Check size={12} /> Paga</span>
    ) : s === 'late' ? (
      <span className="kx-pill is-warn">Atrasada</span>
    ) : s === 'next' ? (
      <span className="kx-pill is-accent">Próxima</span>
    ) : (
      <span className="kx-pill">A vencer</span>
    );

  return (
    <div className="kx-sheet-backdrop" style={{ zIndex: 99990 }} onClick={onClose}>
      <div className="kx-sheet !max-w-[620px]" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={debt.name}>
        <div className="kx-sheet-grip" />
        <div className="flex items-start justify-between gap-3 px-5 pt-3 pb-1">
          <div className="min-w-0">
            <h2 className="text-[18px] font-semibold text-[var(--kaxxa-ink)] truncate">{debt.name}</h2>
            <p className="text-[13px] text-[var(--kaxxa-muted)] truncate">
              {debt.bank}
              {!flexible && ` · ${debt.paidInstallments} de ${total} parcelas pagas · vence dia ${debt.dueDay}`}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="kx-icon-btn shrink-0"><X size={18} /></button>
        </div>

        <div className="kx-sheet-body">
          {/* Quanto falta */}
          <div className="rounded-2xl bg-[var(--kaxxa-surface-muted)] p-4 space-y-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[13px] text-[var(--kaxxa-muted)]">{done ? 'Dívida quitada' : 'Falta pagar'}</p>
                <p className="text-[28px] font-bold tracking-tight text-[var(--kaxxa-ink)] tabular-nums">{money(Math.max(0, debt.currentBalance))}</p>
              </div>
              <p className="text-[14px] font-semibold tabular-nums" style={{ color: 'var(--kx-good)' }}>{settled.toFixed(0)}% pago</p>
            </div>
            <div className="h-2.5 rounded-full bg-[var(--kaxxa-surface)] overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${settled}%`, background: 'var(--kx-good)' }} />
            </div>
            <div className="grid grid-cols-2 gap-3 text-[13px] tabular-nums">
              <div><p className="text-[var(--kaxxa-muted)]">Você já pagou</p><p className="text-[15px] font-semibold text-[var(--kaxxa-ink)]">{money(debt.totalPaid)}</p></div>
              <div><p className="text-[var(--kaxxa-muted)]">Economizou com descontos</p><p className="text-[15px] font-semibold" style={{ color: 'var(--kx-good)' }}>{money(debt.totalDiscounts)}</p></div>
            </div>
          </div>

          {/* Ação principal */}
          {!done && (
            <div className="grid gap-2">
              {firstOpen ? (
                <button type="button" onClick={() => onPay({ type: 'REGULAR', installmentNumber: firstOpen.num })} className="kx-sheet-save kaxxa-btn-primary">
                  Pagar parcela de {monthLabel(firstOpen.key) || `nº ${firstOpen.num}`} · {money(expectedValue(firstOpen.num))}
                </button>
              ) : (
                <button type="button" onClick={() => onPay({ type: 'EXTRAORDINARY' })} className="kx-sheet-save kaxxa-btn-primary">Registrar pagamento</button>
              )}
              <button type="button" onClick={() => onPay({ type: 'EXTRAORDINARY' })} className="h-11 rounded-full text-[14px] font-semibold text-[var(--kaxxa-ink)] bg-[var(--kaxxa-surface-muted)]">
                Pagar a mais / adiantar parcelas
              </button>
              {lateCount > 0 && (
                <p className="text-[13px] text-center" style={{ color: 'var(--kx-warn)' }}>
                  {lateCount} {lateCount === 1 ? 'parcela ficou' : 'parcelas ficaram'} sem pagamento registrado em meses passados.
                </p>
              )}
            </div>
          )}

          {/* Parcelas mês a mês */}
          {!flexible && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <p className="text-[15px] font-semibold text-[var(--kaxxa-ink)]">Parcelas</p>
                <div className="ov-seg !rounded-full !p-1" role="tablist" aria-label="Quais parcelas mostrar">
                  {([['next', 'A pagar'], ['paid', 'Pagas'], ['all', 'Todas']] as const).map(([k, label]) => (
                    <button key={k} type="button" role="tab" aria-selected={view === k} aria-pressed={view === k} onClick={() => setView(k)} className="!h-8 !px-3.5 !rounded-full !text-[13px]">{label}</button>
                  ))}
                </div>
              </div>
              {visible.length === 0 ? (
                <p className="py-6 text-center text-[14px] text-[var(--kaxxa-muted)]">{view === 'paid' ? 'Nenhuma parcela paga ainda.' : 'Nenhuma parcela em aberto.'}</p>
              ) : (
                <ul className="rounded-2xl border border-[var(--kaxxa-border)] divide-y divide-[var(--kaxxa-border)] overflow-hidden">
                  {visible.map(r => {
                    const unit = r.rec ? r.rec.amountPaid / Math.max(1, r.rec.installmentsCovered || 1) : expectedValue(r.num);
                    const disc = r.rec ? r.rec.discountOrSavedInterest / Math.max(1, r.rec.installmentsCovered || 1) : 0;
                    return (
                      <li key={r.num}>
                        <button
                          type="button"
                          onClick={() => (r.rec ? onEditPayment(r.rec) : onPay({ type: 'REGULAR', installmentNumber: r.num }))}
                          className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-[var(--kaxxa-surface-muted)]/70"
                        >
                          <span className="w-12 shrink-0 text-center">
                            <span className="block text-[15px] font-semibold capitalize text-[var(--kaxxa-ink)]">{r.key ? MONTHS[Number(r.key.slice(5)) - 1] : '—'}</span>
                            <span className="block text-[11.5px] text-[var(--kaxxa-muted)]">{r.key ? r.key.slice(0, 4) : ''}</span>
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="block text-[14px] text-[var(--kaxxa-ink)]">Parcela {r.num} de {total}</span>
                            <span className="block text-[12.5px] text-[var(--kaxxa-muted)] tabular-nums">
                              {r.rec ? `Pago em ${r.rec.date}${disc > 0 ? ` · economizou ${money(disc)}` : ''}` : `${dueLabelOf?.(r.num) ? `Vence ${dueLabelOf(r.num).slice(0, 5)} · ` : ''}toque para pagar`}
                            </span>
                          </span>
                          <span className="text-right shrink-0">
                            <span className="block text-[15px] font-semibold tabular-nums text-[var(--kaxxa-ink)]">{money(unit)}</span>
                            {statusPill(r.status)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {view === 'next' && rows.filter(r => r.status !== 'paid').length > 12 && (
                <button type="button" onClick={() => setView('all')} className="mt-2 w-full text-center text-[13.5px] font-medium text-[var(--kaxxa-accent)] py-2">Ver todas as {total} parcelas</button>
              )}
            </div>
          )}

          {/* Pagamentos registrados */}
          <div>
            <p className="text-[15px] font-semibold text-[var(--kaxxa-ink)] mb-2">Pagamentos registrados ({debt.amortizations.length})</p>
            {debt.amortizations.length === 0 ? (
              <p className="py-4 text-[14px] text-[var(--kaxxa-muted)]">Nenhum pagamento ainda.</p>
            ) : (
              <ul className="rounded-2xl border border-[var(--kaxxa-border)] divide-y divide-[var(--kaxxa-border)] overflow-hidden">
                {debt.amortizations.map(p => (
                  <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] text-[var(--kaxxa-ink)] truncate">
                        {p.type === 'REGULAR' ? 'Parcela do mês' : 'Pagamento a mais'}
                        {p.installmentNumber ? ` · nº ${p.installmentNumber}${(p.installmentsCovered || 1) > 1 ? ` (+${(p.installmentsCovered || 1) - 1})` : ''}` : ''}
                      </span>
                      <span className="block text-[12.5px] text-[var(--kaxxa-muted)] tabular-nums">
                        {p.date}
                        {p.discountOrSavedInterest > 0 ? ` · economizou ${money(p.discountOrSavedInterest)}` : ''}
                      </span>
                    </span>
                    <b className="text-[15px] font-semibold tabular-nums text-[var(--kaxxa-ink)]">{money(p.amountPaid)}</b>
                    <button type="button" onClick={() => onEditPayment(p)} aria-label="Editar pagamento" className="kx-icon-btn text-[var(--kaxxa-muted)]"><Pencil size={15} /></button>
                    <button type="button" onClick={() => onDeletePayment(p)} aria-label="Excluir pagamento" title="Excluir pagamento e devolver ao saldo" className="kx-icon-btn text-[var(--kaxxa-muted)] hover:text-rose-500"><Trash2 size={15} /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="kx-sheet-foot flex items-center justify-between gap-2">
          <button type="button" onClick={onEdit} className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-[13.5px] font-semibold bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)]"><Pencil size={14} /> Editar dívida</button>
          <button type="button" onClick={onDelete} className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-[13.5px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"><Trash2 size={14} /> Excluir</button>
        </div>
      </div>
    </div>
  );
}
