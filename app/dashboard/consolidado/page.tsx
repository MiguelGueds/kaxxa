'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { usePrivacy } from '@/app/contexts/PrivacyContext';
import { cardsService, DbCard, DbCardExpense } from '@/lib/services/cards';
import { debtsService, DbDebt } from '@/lib/services/debts';
import { transactionsService, DbTransaction } from '@/lib/services/transactions';
import { fixedCostsService, FixedCostItem, isFixedActiveIn, fixedAmountFor } from '@/lib/services/fixedCosts';
import { ChartSkeleton } from '../OverviewCharts';

/* Consolidado: tudo o que sai no mês, por origem (faturas, contas do extrato e dívidas). */

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MONTHS_FULL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

type Source = 'cards' | 'statement' | 'debts';
const SOURCES: { key: Source; label: string; color: string; href: string; link: string }[] = [
  { key: 'cards', label: 'Faturas', color: 'var(--kx-cat-1)', href: '/dashboard/cartoes', link: 'Ver faturas' },
  { key: 'statement', label: 'Contas do extrato', color: 'var(--kx-cat-3)', href: '/dashboard/transacoes', link: 'Ver extrato' },
  { key: 'debts', label: 'Dívidas', color: 'var(--kx-cat-2)', href: '/dashboard/dividas', link: 'Ver dívidas' },
];

interface Bill {
  id: string;
  source: Source;
  day: number;
  name: string;
  sub: string;
  amount: number;
  paid: boolean;
}

const keyOf = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, '0')}`;
const shiftKey = (key: string, delta: number) => {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return keyOf(d.getFullYear(), d.getMonth());
};
const monthDiff = (a: string, b: string) => {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (ay - by) * 12 + (am - bm);
};
/** Datas de dívidas vêm como "dd/mm/aaaa" ou "aaaa-mm-dd": devolve "aaaa-mm". */
const monthKeyOf = (date?: string | null) => {
  if (!date) return '';
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(date);
  return br ? `${br[3]}-${br[2]}` : date.slice(0, 7);
};
const isInvoicePayment = (tx: DbTransaction) => /pagamento de fatura|pagamento cart[aã]o|fatura cart[aã]o/i.test(`${tx.description} ${tx.category_name || ''}`);
const isTransfer = (tx: DbTransaction) => /transfer[eê]ncia/i.test(`${tx.description} ${tx.category_name || ''}`);

/** Compras do cartão + parcelas futuras ainda não lançadas, cada uma no mês da sua fatura. */
function invoiceItems(expenses: DbCardExpense[]) {
  const seen = new Set<string>();
  const out: { cardId: string; month: string; amount: number }[] = [];
  for (const e of expenses) {
    if (e.third_party_name) continue;
    const month = e.invoice_month || (e.date ? e.date.slice(0, 7) : '');
    if (!month) continue;
    seen.add(`${e.credit_card_id}::${e.description.trim().toLowerCase()}::${month}`);
    out.push({ cardId: e.credit_card_id, month, amount: Math.abs(Number(e.amount || 0)) });
  }
  for (const e of expenses) {
    const total = Number(e.installments || 0);
    const cur = Number(e.current_installment || 0);
    const month = e.invoice_month || (e.date ? e.date.slice(0, 7) : '');
    if (e.third_party_name || total <= 1 || !cur || cur >= total || !month) continue;
    for (let step = 1; step <= total - cur; step++) {
      const m = shiftKey(month, step);
      const k = `${e.credit_card_id}::${e.description.trim().toLowerCase()}::${m}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ cardId: e.credit_card_id, month: m, amount: Math.abs(Number(e.amount || 0)) });
    }
  }
  return out;
}

export default function ConsolidadoPage() {
  const { isConcealed } = usePrivacy();
  const now = new Date();
  const todayKey = keyOf(now.getFullYear(), now.getMonth());
  const todayIso = now.toISOString().slice(0, 10);
  const [year, setYear] = useState(now.getFullYear());
  const [selKey, setSelKey] = useState(todayKey);
  const [ready, setReady] = useState(false);
  const [cards, setCards] = useState<DbCard[]>([]);
  const [expenses, setExpenses] = useState<DbCardExpense[]>([]);
  const [debts, setDebts] = useState<DbDebt[]>([]);
  const [transactions, setTransactions] = useState<DbTransaction[]>([]);
  const [fixedCosts, setFixedCosts] = useState<FixedCostItem[]>([]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [c, e, d, t, f] = await Promise.all([
          cardsService.fetchCards(),
          cardsService.fetchCardExpenses(),
          debtsService.fetchDebts(),
          transactionsService.fetchTransactions(5000),
          fixedCostsService.getFixedCosts(),
        ]);
        if (!active) return;
        setCards(c ?? []);
        setExpenses(e ?? []);
        setDebts(d ?? []);
        setTransactions(t ?? []);
        setFixedCosts(f ?? []);
      } finally {
        if (active) setReady(true);
      }
    };
    load();
    window.addEventListener('kaxxa_refresh_data', load);
    return () => {
      active = false;
      window.removeEventListener('kaxxa_refresh_data', load);
    };
  }, []);

  const invoices = useMemo(() => invoiceItems(expenses), [expenses]);

  const billsFor = useMemo(() => {
    return (key: string): Bill[] => {
      const bills: Bill[] = [];
      const offset = monthDiff(key, todayKey);

      // Faturas: total de cada cartão no mês; paga se houve "Pagamento de fatura" desse cartão no mês.
      for (const card of cards) {
        const amount = invoices.filter(i => i.cardId === card.id && i.month === key).reduce((s, i) => s + i.amount, 0);
        if (amount <= 0) continue;
        const paid = transactions.some(tx => tx.date?.startsWith(key) && isInvoicePayment(tx) && tx.description.toLowerCase().includes(card.name.toLowerCase()));
        bills.push({ id: `cc-${card.id}`, source: 'cards', day: Number(card.due_day || 1), name: `Fatura ${card.name}`, sub: card.last_digits ? `final ${card.last_digits}` : 'Cartão de crédito', amount, paid });
      }

      // Contas do extrato: custos fixos do mês + lançamentos agendados da conta corrente.
      for (const fc of fixedCosts) {
        if (!isFixedActiveIn(fc, key)) continue;
        const paid = fc.paidMonths?.[key];
        bills.push({ id: `fc-${fc.id}`, source: 'statement', day: fc.dueDay, name: fc.name, sub: fc.endMonth ? `custo fixo até ${MONTHS[Number(fc.endMonth.slice(5)) - 1].toLowerCase()}/${fc.endMonth.slice(2, 4)}` : 'custo fixo recorrente', amount: paid ? paid.amount : fixedAmountFor(fc, key), paid: Boolean(paid) });
      }
      for (const tx of transactions) {
        if (!tx.date?.startsWith(key) || tx.type !== 'EXPENSE' || tx.credit_card_id || tx.third_party_name) continue;
        if (isInvoicePayment(tx) || isTransfer(tx)) continue;
        const scheduled = tx.is_paid === false || tx.date > todayIso;
        if (!scheduled) continue;
        bills.push({ id: `tx-${tx.id}`, source: 'statement', day: Number(tx.date.slice(8, 10)), name: tx.description, sub: tx.category_name || 'agendado', amount: Math.abs(Number(tx.amount || 0)), paid: false });
      }

      // Dívidas: parcela do mês enquanto houver parcelas; paga se há pagamento mensal registrado no mês.
      for (const d of debts) {
        if (d.is_third_party_responsibility || Number(d.monthly_payment || 0) <= 0) continue;
        const payments = (d.amortizations || []).filter(a => monthKeyOf(a.date) === key);
        const paidAmount = payments.reduce((s, a) => s + Number(a.amount_paid || 0), 0);
        const paidRegular = payments.some(a => a.type === 'REGULAR');
        const start = monthKeyOf(d.start_date);
        if (start && key < start) continue;
        let due = false;
        if (paidRegular) due = true;
        else if (d.status !== 'PAID_OFF' && offset >= 0) {
          const total = Number(d.total_installments || 0);
          const remaining = total - Number(d.paid_installments || 0);
          const curPaid = (d.amortizations || []).some(a => a.type === 'REGULAR' && monthKeyOf(a.date) === todayKey);
          due = total <= 0 || offset < remaining + (curPaid ? 1 : 0);
        }
        if (!due) continue;
        const inst = Number(d.total_installments || 0);
        bills.push({
          id: `db-${d.id}`,
          source: 'debts',
          day: Number(d.due_day || 1),
          name: d.name,
          sub: inst > 0 ? `${d.bank || 'parcela'} · ${Math.min(inst, Number(d.paid_installments || 0) + (paidRegular ? 0 : Math.max(0, offset) + 1))}/${inst}` : d.bank || 'parcela',
          amount: paidRegular && paidAmount > 0 ? paidAmount : Number(d.monthly_payment || 0),
          paid: paidRegular,
        });
      }
      return bills.sort((a, b) => a.day - b.day);
    };
  }, [cards, invoices, transactions, fixedCosts, debts, todayKey, todayIso]);

  const yearSummary = useMemo(
    () =>
      MONTHS.map((_, m) => {
        const key = keyOf(year, m);
        const bills = billsFor(key);
        const by = { cards: 0, statement: 0, debts: 0 } as Record<Source, number>;
        bills.forEach(b => (by[b.source] += b.amount));
        return { key, by, total: bills.reduce((s, b) => s + b.amount, 0), open: bills.filter(b => !b.paid).length };
      }),
    [billsFor, year]
  );
  const yearMax = Math.max(1, ...yearSummary.map(m => m.total));

  const bills = useMemo(() => billsFor(selKey), [billsFor, selKey]);
  const total = bills.reduce((s, b) => s + b.amount, 0);
  const paidTotal = bills.filter(b => b.paid).reduce((s, b) => s + b.amount, 0);
  const isPastMonth = selKey < todayKey;
  const isOverdue = (b: Bill) => !b.paid && (isPastMonth || (selKey === todayKey && b.day < now.getDate()));
  const nextBill = bills.find(b => !b.paid && !isOverdue(b));
  const overdueCount = bills.filter(isOverdue).length;
  const bySource = SOURCES.map(s => ({ ...s, items: bills.filter(b => b.source === s.key) }));

  const money = (v: number) => (isConcealed ? 'R$ •••' : `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  const [sy, sm] = selKey.split('-').map(Number);
  const selLabel = `${MONTHS_FULL[sm - 1]} de ${sy}`;

  return (
    <div className="w-full pb-12 space-y-6">

      {/* Meses do ano: total a pagar por mês, dividido por origem */}
      <section className="ov-sec">
        <div className="flex items-center gap-1.5">
          <button type="button" aria-label="Ano anterior" onClick={() => setYear(y => y - 1)} className="kx-icon-btn shrink-0"><ChevronLeft size={14} /></button>
          {!ready ? (
            <div className="flex-1"><ChartSkeleton height={96} /></div>
          ) : (
            <div className="grid grid-cols-6 sm:grid-cols-12 gap-1 flex-1">
              {yearSummary.map((mt, m) => {
                const on = mt.key === selKey;
                return (
                  <button
                    key={mt.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSelKey(mt.key)}
                    className={`rounded-xl px-1 pt-1.5 pb-2 text-center transition-colors ${on ? 'bg-[var(--kaxxa-surface-muted)] ring-1 ring-[var(--kaxxa-border-strong)]' : 'hover:bg-[var(--kaxxa-surface-muted)]'}`}
                  >
                    <span className="mx-auto flex h-12 w-3 flex-col-reverse overflow-hidden rounded-[3px] bg-[var(--kx-track)]">
                      {SOURCES.map(s => (
                        <span key={s.key} style={{ height: `${(mt.by[s.key] / yearMax) * 100}%`, background: s.color, opacity: mt.key < todayKey ? 0.55 : 1 }} />
                      ))}
                    </span>
                    <span className={`mt-1.5 block text-[11px] font-medium ${mt.key === todayKey ? 'text-[var(--kaxxa-accent)]' : 'text-[var(--kaxxa-ink)]'}`}>
                      {MONTHS[m]}{m === 0 ? ` ${String(year).slice(2)}` : ''}
                    </span>
                    <span className="block text-[10px] tabular-nums text-[var(--kaxxa-muted)]">
                      {isConcealed ? '•••' : mt.total > 0 ? `${(mt.total / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : '—'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <button type="button" aria-label="Próximo ano" onClick={() => setYear(y => y + 1)} className="kx-icon-btn shrink-0"><ChevronRight size={14} /></button>
        </div>
        <div className="ov-legend">
          {SOURCES.map(s => <span key={s.key}><i className="ov-sw" style={{ background: s.color }} />{s.label}</span>)}
        </div>
      </section>

      {/* Resumo do mês escolhido */}
      <dl className="ov-sum">
        <div>
          <dt>Total de {selLabel}</dt>
          <dd>{money(total)}</dd>
          <p>{bills.length} {bills.length === 1 ? 'conta' : 'contas'}</p>
        </div>
        <div>
          <dt>Já pago</dt>
          <dd className="ov-pos">{money(paidTotal)}</dd>
          <p>{total > 0 ? `${Math.round((paidTotal / total) * 100)}% do mês` : '—'}</p>
        </div>
        <div>
          <dt>Falta pagar</dt>
          <dd>{money(total - paidTotal)}</dd>
          <p>{overdueCount > 0 ? `${overdueCount} atrasada${overdueCount > 1 ? 's' : ''}` : 'nada atrasado'}</p>
        </div>
        <div>
          <dt>Próximo vencimento</dt>
          <dd className="!text-[20px]">{nextBill ? `dia ${nextBill.day}` : '—'}</dd>
          <p className="truncate">{nextBill ? `${nextBill.name} · ${money(nextBill.amount)}` : 'sem contas em aberto'}</p>
        </div>
      </dl>

      {total > 0 && (
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--kx-track)]" aria-hidden>
          {SOURCES.map(s => {
            const v = bills.filter(b => b.source === s.key).reduce((acc, b) => acc + b.amount, 0);
            return <span key={s.key} style={{ width: `${(v / total) * 100}%`, background: s.color }} />;
          })}
        </div>
      )}

      {/* Listas por origem */}
      {!ready ? (
        <ChartSkeleton height={240} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {bySource.map(group => {
            const sum = group.items.reduce((s, b) => s + b.amount, 0);
            return (
              <section key={group.key} className="ov-sec">
                <header className="ov-head">
                  <h2 className="flex items-center gap-2"><i className="inline-block h-2 w-2 rounded-[2px]" style={{ background: group.color }} />{group.label}</h2>
                  <span className="tabular-nums">{money(sum)}</span>
                </header>
                {group.items.length === 0 ? (
                  <p className="py-4 text-[13px] text-[var(--kaxxa-muted)]">Nada em {MONTHS_FULL[sm - 1]}.</p>
                ) : (
                  <ul>
                    {group.items.map(b => (
                      <li key={b.id} className="ov-due">
                        <span className="ov-day"><b>{b.day}</b><small>{MONTHS[sm - 1].toLowerCase()}</small></span>
                        <span className="min-w-0">
                          <span className="block truncate text-[var(--kaxxa-ink)]">{b.name}</span>
                          <small className="block truncate">{b.sub}</small>
                        </span>
                        <span className="text-right">
                          <b className="block font-medium tabular-nums text-[var(--kaxxa-ink)]">{money(b.amount)}</b>
                          <small className={b.paid ? 'text-[var(--kx-good)]' : isOverdue(b) ? 'text-[var(--kx-warn)]' : 'text-[var(--kaxxa-muted)]'}>
                            {b.paid ? 'pago' : isOverdue(b) ? 'atrasado' : 'a pagar'}
                          </small>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <Link href={group.href} className="ov-link mt-2 inline-block">{group.link} →</Link>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
