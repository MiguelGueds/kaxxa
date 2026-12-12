'use client';

import { MoneyInput } from '@/app/components/MoneyInput';
import { PageHero } from '@/app/components/PageHero';
import Link from 'next/link';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Trash2, ArrowUpRight, Check, X } from 'lucide-react';
import { usePrivacy } from '@/app/contexts/PrivacyContext';
import { cardsService, DbCard, DbCardExpense } from '@/lib/services/cards';
import { debtsService, DbDebt } from '@/lib/services/debts';
import { transactionsService, DbTransaction } from '@/lib/services/transactions';
import { fixedCostsService, FixedCostItem, isFixedActiveIn, fixedAmountFor, pruneOrphanFixedPayments, isFixedIncome } from '@/lib/services/fixedCosts';
import { ChartSkeleton, Breakdown, toSlices } from '../OverviewCharts';

/* Consolidado: tudo o que sai no mês, por origem (faturas, contas do extrato e dívidas). */

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MONTHS_FULL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

type Source = 'cards' | 'statement' | 'debts';
const SOURCES: { key: Source; label: string; color: string; href: string; link?: string }[] = [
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
        const pruned = t && t.length ? pruneOrphanFixedPayments(f ?? [], t) : null;
        if (pruned) fixedCostsService.saveFixedCosts(pruned).catch(() => {});
        setFixedCosts(pruned ?? f ?? []);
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
        bills.push({ id: `cc-${card.id}`, source: 'cards', day: Number(card.due_day || 1), name: `Fatura ${card.name}`, sub: 'Cartão de crédito', amount, paid });
      }

      // Contas do extrato: custos fixos do mês + lançamentos agendados da conta corrente.
      for (const fc of fixedCosts) {
        if (isFixedIncome(fc) || !isFixedActiveIn(fc, key)) continue;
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
        const total = Number(d.total_installments || 0);
        const paidCount = Number(d.paid_installments || 0);
        // Com mês da 1ª parcela: a parcela do mês é contada a partir dele (igual à tela de dívidas).
        // Só usa o mês da 1ª parcela se ele bate com as parcelas pagas (senão, cálculo a partir de hoje).
        const [ty, tm] = todayKey.split('-').map(Number);
        const [s0y, s0m] = (start || '0-0').split('-').map(Number);
        const aligned = (s0y * 12 + s0m + paidCount) <= (ty * 12 + tm + 2);
        if (start && total > 0 && aligned) {
          const [sy, sm2] = start.split('-').map(Number);
          const [ky, km] = key.split('-').map(Number);
          const num = (ky - sy) * 12 + (km - sm2) + 1;
          if (num < 1 || num > total) continue;
          const covered = paidRegular || num <= paidCount;
          if (!covered && d.status === 'PAID_OFF') continue;
          const startDay = Number((d.start_date || '').slice(8, 10)) || 0;
          bills.push({
            id: `db-${d.id}`,
            source: 'debts',
            day: Number(d.due_day || startDay || 1),
            name: d.name,
            sub: `${d.bank || 'parcela'} · ${num}/${total}`,
            amount: paidRegular && paidAmount > 0 ? paidAmount : Number(d.monthly_payment || 0),
            paid: covered,
          });
          continue;
        }
        let due = false;
        if (paidRegular) due = true;
        else if (d.status !== 'PAID_OFF' && offset >= 0) {
          const remaining = total - paidCount;
          const curPaid = (d.amortizations || []).some(a => a.type === 'REGULAR' && monthKeyOf(a.date) === todayKey);
          // Contrato que só começa no futuro (ex.: financiamento após as chaves): conta a partir do início.
          const anchor = start && start > todayKey ? start : todayKey;
          const [ay, am] = anchor.split('-').map(Number);
          const [ky, km] = key.split('-').map(Number);
          const rel = (ky - ay) * 12 + (km - am);
          due = total <= 0 || rel < remaining + (anchor === todayKey && curPaid ? 1 : 0);
        }
        if (!due) continue;
        const inst = Number(d.total_installments || 0);
        bills.push({
          id: `db-${d.id}`,
          source: 'debts',
          day: Number(d.due_day || 1),
          name: d.name,
          sub: inst > 0 ? `${d.bank || 'parcela'} · ${Math.min(inst, Number(d.paid_installments || 0) + (paidRegular ? 0 : Math.max(0, start && start > todayKey ? (Number(key.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(key.slice(5)) - Number(start.slice(5)) : offset) + 1))}/${inst}` : d.bank || 'parcela',
          amount: paidRegular && paidAmount > 0 ? paidAmount : Number(d.monthly_payment || 0),
          paid: paidRegular,
        });
      }
      return bills.sort((a, b) => a.day - b.day);
    };
  }, [cards, invoices, transactions, fixedCosts, debts, todayKey, todayIso]);

  /* ---------------------------------------------------------------- dados derivados */
  const incomeOf = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== 'INCOME' || !tx.date || tx.third_party_name || isTransfer(tx)) continue;
      const k = tx.date.slice(0, 7);
      map.set(k, (map.get(k) || 0) + Math.abs(Number(tx.amount || 0)));
    }
    return map;
  }, [transactions]);

  // Renda de referência: a do mês, ou a média dos 3 meses anteriores com renda.
  const incomeRef = (key: string) => {
    const own = incomeOf.get(key) || 0;
    // Receitas previstas (salário etc.) ainda não recebidas no mês somam à renda já recebida.
    const toReceive = fixedCosts
      .filter(fc => isFixedIncome(fc) && isFixedActiveIn(fc, key) && !fc.paidMonths?.[key])
      .reduce((s, fc) => s + fixedAmountFor(fc, key), 0);
    if (toReceive > 0) return { value: own + toReceive, label: 'renda prevista' };
    if (own > 0 && key <= todayKey) return { value: own, label: 'renda do mês' };
    const prev = [1, 2, 3, 4, 5, 6].map(i => incomeOf.get(shiftKey(key > todayKey ? todayKey : key, -i)) || 0).filter(v => v > 0).slice(0, 3);
    const avg = prev.length ? prev.reduce((s, v) => s + v, 0) / prev.length : 0;
    return { value: avg, label: 'média de renda' };
  };

  const summarize = (key: string) => {
    const list = billsFor(key);
    const by = { cards: 0, statement: 0, debts: 0 } as Record<Source, number>;
    list.forEach(b => (by[b.source] += b.amount));
    return { key, list, by, total: by.cards + by.statement + by.debts };
  };

  const timeline = useMemo(() => Array.from({ length: 13 }, (_, i) => summarize(shiftKey(selKey, i - 6))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [billsFor, selKey]);
  const cur = timeline[6];
  const prev = timeline[5];
  const bills = cur.list;
  const total = cur.total;
  const paidTotal = bills.filter(b => b.paid).reduce((s, b) => s + b.amount, 0);
  const isOverdue = (b: Bill) => !b.paid && (selKey < todayKey || (selKey === todayKey && b.day < now.getDate()));
  const overdue = bills.filter(isOverdue);
  const nextBill = bills.find(b => !b.paid && !isOverdue(b));
  const income = incomeRef(selKey);
  const incomePct = income.value > 0 ? (total / income.value) * 100 : null;
  const delta = prev.total > 0 ? ((total - prev.total) / prev.total) * 100 : null;

  const [sy, sm] = selKey.split('-').map(Number);
  const selLabel = `${MONTHS_FULL[sm - 1]} de ${sy}`;
  const money = (v: number, digits = 2) =>
    isConcealed ? 'R$ •••' : `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

  // Só o que é seu: gastos de terceiros (cartão ou conta) ficam fora das análises.
  const ownSpendIn = (key: string) => {
    const entries: { name: string; amount: number }[] = [];
    for (const tx of transactions) {
      if (!tx.date?.startsWith(key) || tx.type !== 'EXPENSE' || tx.credit_card_id || tx.third_party_name) continue;
      if (isInvoicePayment(tx) || isTransfer(tx)) continue;
      entries.push({ name: tx.category_name || 'Sem categoria', amount: Math.abs(Number(tx.amount || 0)) });
    }
    for (const e of expenses) {
      const m = e.invoice_month || (e.date ? e.date.slice(0, 7) : '');
      if (m !== key || e.third_party_name) continue;
      entries.push({ name: e.category_name || 'Cartão (sem categoria)', amount: Math.abs(Number(e.amount || 0)) });
    }
    return entries;
  };
  const monthCats = (() => {
    const entries = ownSpendIn(selKey);
    // Contas fixas ainda não pagas e parcelas de dívidas do mês também entram (previsto).
    for (const fc of fixedCosts) {
      if (isFixedIncome(fc) || !isFixedActiveIn(fc, selKey) || fc.paidMonths?.[selKey]) continue;
      entries.push({ name: fc.category || 'Contas fixas', amount: fixedAmountFor(fc, selKey) });
    }
    const debtTotal = bills.filter(b => b.source === 'debts').reduce((t, b) => t + b.amount, 0);
    if (debtTotal > 0) entries.push({ name: 'Parcelas de dívidas', amount: debtTotal });
    return toSlices(entries, 7);
  })();
  const spendBars = Array.from({ length: 13 }, (_, i) => {
    const key = shiftKey(selKey, i - 6);
    const forecast = key > todayKey;
    return { key, forecast, value: forecast ? summarize(key).total : ownSpendIn(key).reduce((t, e) => t + e.amount, 0) };
  });

  // Editar / excluir direto da lista: contas fixas e agendados aqui mesmo; faturas e dívidas na página delas.
  const [editing, setEditing] = useState<{ id: string; amount: string; date: string } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const saveFixed = async (next: FixedCostItem[]) => {
    setFixedCosts(next);
    await fixedCostsService.saveFixedCosts(next);
    window.dispatchEvent(new Event('kaxxa_refresh_data'));
  };
  const parseMoney = (v: string) => {
    const t = v.trim();
    return parseFloat(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t) || 0;
  };
  const saveEdit = async (b: Bill) => {
    if (!editing) return;
    const amount = parseMoney(editing.amount);
    if (amount <= 0) return;
    if (b.id.startsWith('fc-')) {
      const id = b.id.slice(3);
      await saveFixed(fixedCosts.map(fc => (fc.id === id ? { ...fc, monthAmounts: { ...(fc.monthAmounts || {}), [selKey]: amount } } : fc)));
    } else if (b.id.startsWith('tx-')) {
      const id = b.id.slice(3);
      const date = editing.date || undefined;
      setTransactions(prev => prev.map(t => (String(t.id) === id ? { ...t, amount, ...(date ? { date } : {}) } : t)));
      await transactionsService.updateTransaction(id, { amount, ...(date ? { date } : {}) });
      window.dispatchEvent(new Event('kaxxa_refresh_data'));
    }
    setEditing(null);
  };
  const removeBill = async (b: Bill, scope: 'one' | 'all') => {
    if (b.id.startsWith('fc-')) {
      const id = b.id.slice(3);
      await saveFixed(
        scope === 'all'
          ? fixedCosts.filter(fc => fc.id !== id)
          : fixedCosts.map(fc => (fc.id === id ? { ...fc, skipMonths: Array.from(new Set([...(fc.skipMonths || []), selKey])) } : fc))
      );
    } else if (b.id.startsWith('tx-')) {
      const id = b.id.slice(3);
      setTransactions(prev => prev.filter(t => String(t.id) !== id));
      await transactionsService.deleteTransaction(id);
      window.dispatchEvent(new Event('kaxxa_refresh_data'));
    }
    setRemoving(null);
  };

  const [srcFilter, setSrcFilter] = useState<Source | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'paid'>('all');
  const tableRows = bills.filter(b => (srcFilter === 'all' || b.source === srcFilter) && (statusFilter === 'all' || (statusFilter === 'paid' ? b.paid : !b.paid)));

  return (
    <div className="w-full pb-12">
      {(() => {
        const inc = income.value;
        const open = Math.max(0, total - paidTotal);
        const left = inc - total;
        const base = Math.max(inc, total, 1);
        const lateTotal = overdue.reduce((t, b) => t + b.amount, 0);
        return (
          <>
            <PageHero
              title="Contas do mês"
              label={inc > 0 ? `Sobra de ${selLabel} depois das contas` : `Contas de ${selLabel}`}
              value={!ready ? '—' : inc > 0 ? <span style={{ color: left >= 0 ? undefined : 'var(--kx-warn)' }}>{left < 0 ? '−' : ''}{money(Math.abs(left))}</span> : money(total)}
              sub={inc > 0 ? `Receita ${money(inc, 0)} − contas ${money(total, 0)} · ${bills.length} contas` : `${bills.length} contas · cadastre sua receita prevista no Extrato`}
              extra={
                <div className="mt-3 inline-flex items-center gap-1 rounded-full border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface)] p-1">
                  <button type="button" aria-label="Mês anterior" onClick={() => setSelKey(k => shiftKey(k, -1))} className="kx-icon-btn"><ChevronLeft size={15} /></button>
                  <span className="min-w-[140px] text-center text-[13.5px] font-medium capitalize text-[var(--kaxxa-ink)]">{selLabel}</span>
                  <button type="button" aria-label="Próximo mês" onClick={() => setSelKey(k => shiftKey(k, 1))} className="kx-icon-btn"><ChevronRight size={15} /></button>
                  {selKey !== todayKey && <button type="button" className="px-3 text-[12.5px] font-medium text-[var(--kaxxa-accent)]" onClick={() => setSelKey(todayKey)}>Hoje</button>}
                </div>
              }
              stats={[
                { label: inc > 0 ? `Receita (${income.label})` : 'Receita', value: ready ? (inc > 0 ? money(inc, 0) : '—') : '—', tone: 'good' },
                { label: 'Contas do mês', value: ready ? money(total, 0) : '—' },
                { label: 'Já pago', value: ready ? money(paidTotal, 0) : '—', tone: 'good' },
                { label: overdue.length > 0 ? `Falta pagar · ${overdue.length} atrasada${overdue.length > 1 ? 's' : ''}` : 'Falta pagar', value: ready ? money(open, 0) : '—', tone: lateTotal > 0 ? 'warn' : undefined },
              ]}
            />

            {/* Receita x contas: a régua da receita do mês */}
            <section className="ov-sec">
              <header className="ov-head"><h2>Receita x contas</h2><span>{inc > 0 ? (incomePct !== null ? `suas contas levam ${incomePct.toFixed(0)}% da receita` : '') : 'sem receita registrada neste mês'}</span></header>
              {!ready ? <ChartSkeleton height={90} /> : (
                <div className="space-y-3">
                  <div className="flex h-5 w-full gap-[2px] overflow-hidden rounded-full bg-[var(--kx-track)]">
                    {paidTotal > 0 && <span title="Já pago" style={{ width: `${(paidTotal / base) * 100}%`, background: 'var(--kx-good)' }} />}
                    {open > 0 && <span title="Falta pagar" style={{ width: `${(open / base) * 100}%`, background: lateTotal > 0 ? 'var(--kx-warn)' : 'var(--kx-cat-1)' }} />}
                    {left > 0 && <span title="Sobra" style={{ width: `${(left / base) * 100}%`, background: 'color-mix(in srgb, var(--kx-good) 22%, transparent)' }} />}
                  </div>
                  <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[13px] tabular-nums">
                    <div><dt className="flex items-center gap-1.5 text-[var(--kaxxa-muted)]"><i className="h-2.5 w-2.5 rounded-full" style={{ background: 'var(--kx-good)' }} />Já pago</dt><dd className="text-[15px] font-semibold text-[var(--kaxxa-ink)]">{money(paidTotal)}</dd></div>
                    <div><dt className="flex items-center gap-1.5 text-[var(--kaxxa-muted)]"><i className="h-2.5 w-2.5 rounded-full" style={{ background: lateTotal > 0 ? 'var(--kx-warn)' : 'var(--kx-cat-1)' }} />Falta pagar</dt><dd className="text-[15px] font-semibold text-[var(--kaxxa-ink)]">{money(open)}</dd></div>
                    <div><dt className="flex items-center gap-1.5 text-[var(--kaxxa-muted)]"><i className="h-2.5 w-2.5 rounded-full" style={{ background: 'color-mix(in srgb, var(--kx-good) 40%, transparent)' }} />{left >= 0 ? 'Sobra' : 'Faltando'}</dt><dd className="text-[15px] font-semibold" style={{ color: left >= 0 ? 'var(--kx-good)' : 'var(--kx-warn)' }}>{inc > 0 ? money(Math.abs(left)) : '—'}</dd></div>
                    <div><dt className="text-[var(--kaxxa-muted)]">Receita do mês</dt><dd className="text-[15px] font-semibold text-[var(--kaxxa-ink)]">{inc > 0 ? money(inc) : '—'}</dd></div>
                  </dl>
                  {inc > 0 && left < 0 && <p className="text-[13px]" style={{ color: 'var(--kx-warn)' }}>As contas deste mês passam da sua receita em {money(Math.abs(left))}.</p>}
                </div>
              )}
            </section>

            <section className="ov-sec">
              <header className="ov-head"><h2>Receita x contas mês a mês</h2><span>barras = contas · traço verde = receita · toque num mês para abrir</span></header>
              {!ready ? <ChartSkeleton height={280} /> : (
                <IncomeBills
                  points={timeline.map(pt => ({ key: pt.key, by: pt.by, total: pt.total, income: incomeRef(pt.key).value }))}
                  todayKey={todayKey}
                  selKey={selKey}
                  onSelect={setSelKey}
                  concealed={isConcealed}
                />
              )}
              <div className="ov-legend">
                {SOURCES.map(src => <span key={src.key}><i className="ov-sw" style={{ background: src.color }} />{src.label}</span>)}
                <span><i className="ov-sw" style={{ background: 'var(--kx-good)', height: 3 }} />Receita</span>
                <span>mais claro = previsto</span>
              </div>
            </section>

            <div className="ov-row lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <section className="ov-sec">
                <header className="ov-head"><h2>Para onde vai a receita</h2><span>{selLabel}</span></header>
                {!ready ? <ChartSkeleton height={180} /> : (
                  <Breakdown
                    items={[
                      ...SOURCES.filter(src => cur.by[src.key] > 0).map(src => ({ name: src.label, amount: cur.by[src.key], pct: (cur.by[src.key] / base) * 100, color: src.color })),
                      ...(left > 0 ? [{ name: 'Sobra', amount: left, pct: (left / base) * 100, color: 'var(--kx-good)' }] : []),
                    ]}
                    total={inc > 0 ? Math.max(inc, total) : total}
                    concealed={isConcealed}
                    caption={inc > 0 ? 'receita' : 'contas'}
                    emptyText="Nada para mostrar neste mês."
                  />
                )}
              </section>
              <section className="ov-sec">
                <header className="ov-head"><h2>Gastos por categoria</h2><span>seus gastos de {MONTHS_FULL[sm - 1]}, sem terceiros</span></header>
                {!ready ? <ChartSkeleton height={180} /> : (
                  <Breakdown items={monthCats.items} total={monthCats.total} concealed={isConcealed} caption="no mês" emptyText="Nenhum gasto neste mês." />
                )}
              </section>
            </div>
          </>
        );
      })()}

      <section className="ov-sec">
        <header className="ov-head"><h2>Seus gastos mês a mês</h2><span>6 meses antes e 6 depois · só seus · futuro = o que já está comprometido</span></header>
        {!ready ? <ChartSkeleton height={240} /> : <SpendBars points={spendBars} selKey={selKey} todayKey={todayKey} onSelect={setSelKey} concealed={isConcealed} />}
        <div className="ov-legend">
          <span><i className="ov-sw" style={{ background: 'var(--kx-cat-1)' }} />Gasto</span>
          <span><i className="ov-sw" style={{ background: 'color-mix(in srgb, var(--kx-cat-1) 30%, transparent)', outline: '1px dashed var(--kx-cat-1)' }} />Previsto</span>
          <span><i className="ov-line" style={{ borderTopStyle: 'dashed', borderColor: 'var(--kaxxa-muted)' }} />Média dos meses passados</span>
        </div>
      </section>

      {/* Tabela */}
      <section className="ov-sec">
        <header className="ov-head">
          <h2>Contas de {MONTHS_FULL[sm - 1]}</h2>
          <div className="ov-seg ml-auto" role="group" aria-label="Origem">
            {([['all', 'Todas'], ...SOURCES.map(s => [s.key, s.label])] as [Source | 'all', string][]).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={srcFilter === k} onClick={() => setSrcFilter(k)}>{l}</button>
            ))}
          </div>
          <div className="ov-seg" role="group" aria-label="Situação">
            {([['all', 'Todas'], ['open', 'Em aberto'], ['paid', 'Pagas']] as ['all' | 'open' | 'paid', string][]).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={statusFilter === k} onClick={() => setStatusFilter(k)}>{l}</button>
            ))}
          </div>
        </header>
        {!ready ? <ChartSkeleton height={200} /> : tableRows.length === 0 ? (
          <p className="py-6 text-[13px] text-[var(--kaxxa-muted)]">Nenhuma conta com esse filtro.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-[11.5px] text-[var(--kaxxa-muted)]">
                  <th className="py-2 pr-3 font-normal">Dia</th>
                  <th className="py-2 pr-3 font-normal">Conta</th>
                  <th className="py-2 pr-3 font-normal">Origem</th>
                  <th className="py-2 pr-3 font-normal">Situação</th>
                  <th className="py-2 text-right font-normal">Valor</th>
                  <th className="py-2 w-[76px]"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {tableRows.map(b => {
                  const src = SOURCES.find(s => s.key === b.source)!;
                  const late = isOverdue(b);
                  return (
                    <Fragment key={b.id}>
                    <tr className="border-t border-[var(--kaxxa-border)]">
                      <td className="py-2.5 pr-3 tabular-nums text-[var(--kaxxa-muted)]">{String(b.day).padStart(2, '0')}</td>
                      <td className="py-2.5 pr-3">
                        <span className="block text-[var(--kaxxa-ink)]">{b.name}</span>
                        <small className="text-[11px] text-[var(--kaxxa-muted)]">{b.sub}</small>
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-[var(--kaxxa-muted)]">
                        <i className="mr-2 inline-block h-2 w-2 rounded-[2px] align-middle" style={{ background: src.color }} />{src.label}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <span className={`kx-chip ${b.paid ? 'kx-chip-good' : late ? 'kx-chip-warn' : ''}`} style={!b.paid && !late ? { background: 'var(--kaxxa-surface-muted)', color: 'var(--kaxxa-muted)' } : undefined}>
                          {b.paid ? '✓ Pago' : late ? '⚠ Atrasado' : '○ A pagar'}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-medium tabular-nums text-[var(--kaxxa-ink)]">
                        {editing?.id === b.id ? (
                          <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <MoneyInput autoFocus value={editing.amount} onChange={e => setEditing({ ...editing, amount: e.target.value })} onKeyDown={e => e.key === 'Enter' && saveEdit(b)} aria-label="Novo valor" className="kx-field !w-[110px] !py-1.5 !px-2.5 text-right" />
                            {b.id.startsWith('tx-') && <input type="date" value={editing.date} onChange={e => setEditing({ ...editing, date: e.target.value })} aria-label="Nova data" className="kx-field !w-auto !py-1.5 !px-2.5" />}
                          </span>
                        ) : money(b.amount)}
                      </td>
                      <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                        {editing?.id === b.id ? (
                          <>
                            <button type="button" onClick={() => saveEdit(b)} aria-label="Salvar" className="kx-icon-btn" style={{ color: 'var(--kx-good)' }}><Check size={16} /></button>
                            <button type="button" onClick={() => setEditing(null)} aria-label="Cancelar" className="kx-icon-btn"><X size={16} /></button>
                          </>
                        ) : b.id.startsWith('fc-') || b.id.startsWith('tx-') ? (
                          <>
                            <button type="button" title={b.id.startsWith('fc-') ? 'Editar valor deste mês' : 'Editar lançamento'} aria-label={`Editar ${b.name}`} disabled={b.paid && b.id.startsWith('fc-')} onClick={() => { setRemoving(null); setEditing({ id: b.id, amount: b.amount.toFixed(2).replace('.', ','), date: b.id.startsWith('tx-') ? String(transactions.find(t => String(t.id) === b.id.slice(3))?.date || '').slice(0, 10) : '' }); }} className="kx-icon-btn text-[var(--kaxxa-muted)] disabled:opacity-30"><Pencil size={15} /></button>
                            <button type="button" title="Excluir" aria-label={`Excluir ${b.name}`} onClick={() => { setEditing(null); setRemoving(removing === b.id ? null : b.id); }} className="kx-icon-btn text-[var(--kaxxa-muted)] hover:text-rose-500"><Trash2 size={15} /></button>
                          </>
                        ) : (
                          <Link href={b.source === 'cards' ? '/dashboard/cartoes' : '/dashboard/dividas'} title={b.source === 'cards' ? 'Abrir fatura para editar' : 'Abrir dívida para editar'} className="kx-icon-btn text-[var(--kaxxa-muted)]"><ArrowUpRight size={16} /></Link>
                        )}
                      </td>
                    </tr>
                    {removing === b.id && (
                      <tr>
                        <td colSpan={6} className="pb-3">
                          <div className="flex flex-wrap items-center justify-end gap-1.5 text-[12.5px]">
                            <span className="text-[var(--kaxxa-muted)] mr-1">Excluir {b.name}{b.paid && b.id.startsWith('fc-') ? ' (o pagamento já lançado no extrato continua lá)' : ''}:</span>
                            {b.id.startsWith('fc-') ? (
                              <>
                                <button type="button" onClick={() => removeBill(b, 'one')} className="kx-chip">Só este mês</button>
                                <button type="button" onClick={() => removeBill(b, 'all')} className="kx-chip !text-rose-500">Todos os meses</button>
                              </>
                            ) : (
                              <button type="button" onClick={() => removeBill(b, 'one')} className="kx-chip !text-rose-500">Excluir lançamento</button>
                            )}
                            <button type="button" onClick={() => setRemoving(null)} className="text-[var(--kaxxa-muted)] ml-1">cancelar</button>
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-[var(--kaxxa-border-strong)]">
                  <td colSpan={4} className="py-2.5 text-[12px] text-[var(--kaxxa-muted)]">{tableRows.length} contas</td>
                  <td className="py-2.5 text-right font-semibold tabular-nums text-[var(--kaxxa-ink)]">{money(tableRows.reduce((s, b) => s + b.amount, 0))}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/* ================================================================ gráficos */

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

const compact = (v: number, concealed: boolean) =>
  concealed ? '•••' : Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: v >= 10000 ? 0 : 1 })}k` : v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const full = (v: number, concealed: boolean) => (concealed ? '•••' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function niceTop(max: number) {
  if (max <= 0) return 1000;
  const raw = max / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  return step * Math.ceil(max / step);
}

/** Barra empilhada com topo arredondado (4px) e base reta, como manda a especificação. */
function topRounded(x: number, y: number, w: number, h: number, r = 4) {
  if (h <= 0) return '';
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

function IncomeBills({ points, todayKey, selKey, onSelect, concealed }: {
  points: { key: string; by: Record<Source, number>; total: number; income: number }[];
  todayKey: string;
  selKey: string;
  onSelect: (k: string) => void;
  concealed: boolean;
}) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const H = 290, L = 46, R = 8, T = 30, B = 30;
  const n = points.length;
  const top = niceTop(Math.max(1, ...points.map(p => Math.max(p.total, p.income))) * 1.12);
  const slot = W > 0 ? (W - L - R) / n : 0;
  const bw = Math.max(10, Math.min(32, slot * 0.56));
  const cx = (i: number) => L + slot * i + slot / 2;
  const y = (v: number) => T + ((top - v) / top) * (H - T - B);
  const hp = hover !== null ? points[hover] : null;
  const showAll = slot >= 46;
  return (
    <div ref={ref} className="relative w-full" style={{ height: H }} onMouseLeave={() => setHover(null)}>
      {W > 0 && (
        <svg width={W} height={H} className="block overflow-visible" role="img" aria-label="Receita e contas de cada mês">
          {[0, top / 2, top].map(t => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--kx-grid)' }} />
              <text x={L - 10} y={y(t) + 4} textAnchor="end" className="ov-ax">{compact(t, concealed)}</text>
            </g>
          ))}
          {points.map((p, i) => {
            const [py, pm] = p.key.split('-').map(Number);
            const future = p.key > todayKey;
            const sel = p.key === selKey;
            const left = p.income - p.total;
            let acc = 0;
            const segs = SOURCES.map(src => { const from = acc; acc += p.by[src.key]; return { src, from, to: acc }; }).filter(g => g.to > g.from);
            return (
              <g key={p.key} style={{ opacity: hover !== null && hover !== i ? 0.45 : 1, transition: 'opacity .15s', cursor: 'pointer' }}>
                {sel && <rect x={L + slot * i + 1} y={T - 24} width={slot - 2} height={H - T - B + 24} rx={8} style={{ fill: 'var(--kaxxa-ink)', opacity: 0.05 }} />}
                {segs.map((g, j) => {
                  const y1 = y(g.to);
                  const h = Math.max(0, y(g.from) - y1 - (j > 0 ? 2 : 0));
                  const x = cx(i) - bw / 2;
                  const style = { fill: g.src.color, opacity: future ? 0.5 : 1 };
                  return j === segs.length - 1 ? <path key={g.src.key} d={topRounded(x, y1, bw, h)} style={style} /> : <rect key={g.src.key} x={x} y={y1} width={bw} height={h} style={style} />;
                })}
                {p.income > 0 && (
                  <line x1={cx(i) - Math.min(slot * 0.42, bw / 2 + 8)} x2={cx(i) + Math.min(slot * 0.42, bw / 2 + 8)} y1={y(p.income)} y2={y(p.income)} strokeWidth={3} strokeLinecap="round" style={{ stroke: 'var(--kx-good)' }} />
                )}
                {p.income > 0 && (showAll || sel || hover === i) && (
                  <text x={cx(i)} y={Math.min(y(p.income), y(p.total)) - 8} textAnchor="middle" className="ov-val" style={{ fill: left >= 0 ? 'var(--kx-good)' : 'var(--kx-warn)' }}>
                    {left >= 0 ? '+' : '−'}{compact(Math.abs(left), concealed)}
                  </text>
                )}
                <text x={cx(i)} y={H - 12} textAnchor="middle" className={sel ? 'ov-ax-strong' : 'ov-ax'}>{pm === 1 ? `Jan ${String(py).slice(2)}` : MONTHS[pm - 1]}</text>
                {p.key === todayKey && <circle cx={cx(i)} cy={H - 3} r={2.5} style={{ fill: 'var(--kaxxa-accent)' }} />}
              </g>
            );
          })}
          <rect x={L} y={0} width={Math.max(0, W - L - R)} height={H} fill="transparent" style={{ cursor: 'pointer' }}
            onMouseMove={e => {
              const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
              setHover(Math.max(0, Math.min(n - 1, Math.floor((e.clientX - box.left - L) / Math.max(slot, 1)))));
            }}
            onClick={() => hover !== null && onSelect(points[hover].key)} />
        </svg>
      )}
      {hp && hover !== null && (
        <div className="ov-tip" style={{ left: Math.max(0, Math.min(W - 230, cx(hover) + bw / 2 + 10)), top: 4 }}>
          <p className="ov-tip-h">{MONTHS_FULL[Number(hp.key.slice(5)) - 1]} de {hp.key.slice(0, 4)}{hp.key > todayKey ? ' · previsto' : ''}</p>
          <p><span><i style={{ background: 'var(--kx-good)' }} />Receita</span><b>{hp.income > 0 ? `R$ ${full(hp.income, concealed)}` : '—'}</b></p>
          {SOURCES.map(src => hp.by[src.key] > 0 && <p key={src.key}><span><i style={{ background: src.color }} />{src.label}</span><b>R$ {full(hp.by[src.key], concealed)}</b></p>)}
          <p><span><i style={{ background: 'var(--kaxxa-ink)' }} />Contas</span><b>R$ {full(hp.total, concealed)}</b></p>
          {hp.income > 0 && <p><span><i style={{ background: hp.income - hp.total >= 0 ? 'var(--kx-good)' : 'var(--kx-warn)' }} />{hp.income - hp.total >= 0 ? 'Sobra' : 'Falta'}</span><b>R$ {full(Math.abs(hp.income - hp.total), concealed)}</b></p>}
        </div>
      )}
    </div>
  );
}

function SpendBars({ points, selKey, todayKey, onSelect, concealed }: {
  points: { key: string; value: number; forecast: boolean }[];
  selKey: string;
  todayKey: string;
  onSelect: (k: string) => void;
  concealed: boolean;
}) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const H = 250, L = 46, R = 8, T = 26, B = 30;
  const n = points.length;
  const top = niceTop(Math.max(1, ...points.map(p => p.value)) * 1.12);
  const slot = W > 0 ? (W - L - R) / n : 0;
  const bw = Math.max(10, Math.min(30, slot * 0.56));
  const cx = (i: number) => L + slot * i + slot / 2;
  const y = (v: number) => T + ((top - v) / top) * (H - T - B);
  const past = points.filter(p => !p.forecast && p.key < todayKey && p.value > 0);
  const avg = past.length ? past.reduce((t, p) => t + p.value, 0) / past.length : 0;
  const maxIdx = points.reduce((m, p, i) => (p.value > points[m].value ? i : m), 0);
  const hp = hover !== null ? points[hover] : null;
  return (
    <div ref={ref} className="relative w-full" style={{ height: H }} onMouseLeave={() => setHover(null)}>
      {W > 0 && (
        <svg width={W} height={H} className="block overflow-visible" role="img" aria-label="Seus gastos, 6 meses antes e 6 depois">
          {[0, top / 2, top].map(t => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--kx-grid)' }} />
              <text x={L - 10} y={y(t) + 4} textAnchor="end" className="ov-ax">{compact(t, concealed)}</text>
            </g>
          ))}
          {points.map((p, i) => {
            const [py, pm] = p.key.split('-').map(Number);
            const sel = p.key === selKey;
            const h = Math.max(0, y(0) - y(p.value));
            return (
              <g key={p.key} style={{ opacity: hover !== null && hover !== i ? 0.45 : 1, transition: 'opacity .15s', cursor: 'pointer' }}>
                {sel && <rect x={L + slot * i + 1} y={T - 20} width={slot - 2} height={H - T - B + 20} rx={8} style={{ fill: 'var(--kaxxa-ink)', opacity: 0.05 }} />}
                {h > 0 && (
                  <path d={topRounded(cx(i) - bw / 2, y(p.value), bw, h)}
                    style={p.forecast
                      ? { fill: 'color-mix(in srgb, var(--kx-cat-1) 28%, transparent)', stroke: 'var(--kx-cat-1)', strokeDasharray: '3 3', strokeWidth: 1 }
                      : { fill: 'var(--kx-cat-1)' }} />
                )}
                {(sel || i === maxIdx || hover === i) && p.value > 0 && (
                  <text x={cx(i)} y={y(p.value) - 7} textAnchor="middle" className="ov-val">{compact(p.value, concealed)}</text>
                )}
                <text x={cx(i)} y={H - 12} textAnchor="middle" className={sel ? 'ov-ax-strong' : 'ov-ax'}>{pm === 1 ? `Jan ${String(py).slice(2)}` : MONTHS[pm - 1]}</text>
                {p.key === todayKey && <circle cx={cx(i)} cy={H - 3} r={2.5} style={{ fill: 'var(--kaxxa-accent)' }} />}
              </g>
            );
          })}
          {avg > 0 && (
            <g pointerEvents="none">
              <line x1={L} x2={W - R} y1={y(avg)} y2={y(avg)} strokeDasharray="4 4" style={{ stroke: 'var(--kaxxa-muted)' }} />
              <text x={W - R} y={y(avg) - 6} textAnchor="end" className="ov-ax">média {compact(avg, concealed)}</text>
            </g>
          )}
          <rect x={L} y={0} width={Math.max(0, W - L - R)} height={H} fill="transparent" style={{ cursor: 'pointer' }}
            onMouseMove={e => {
              const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
              setHover(Math.max(0, Math.min(n - 1, Math.floor((e.clientX - box.left - L) / Math.max(slot, 1)))));
            }}
            onClick={() => hover !== null && onSelect(points[hover].key)} />
        </svg>
      )}
      {hp && hover !== null && (
        <div className="ov-tip" style={{ left: Math.max(0, Math.min(W - 210, cx(hover) + bw / 2 + 10)), top: 4 }}>
          <p className="ov-tip-h">{MONTHS_FULL[Number(hp.key.slice(5)) - 1]} de {hp.key.slice(0, 4)}</p>
          <p><span><i style={{ background: 'var(--kx-cat-1)' }} />{hp.forecast ? 'Já comprometido' : hp.key === todayKey ? 'Gasto até agora' : 'Gasto'}</span><b>R$ {full(hp.value, concealed)}</b></p>
          {avg > 0 && <p><span><i style={{ background: 'var(--kaxxa-muted)' }} />{hp.value >= avg ? 'Acima da média' : 'Abaixo da média'}</span><b>R$ {full(Math.abs(hp.value - avg), concealed)}</b></p>}
        </div>
      )}
    </div>
  );
}
