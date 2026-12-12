'use client';

import { MoneyInput } from '@/app/components/MoneyInput';
import { useMemo, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, Repeat, X } from 'lucide-react';
import { FixedCostItem, isFixedActiveIn, shiftMonthKey, fixedAmountFor } from '@/lib/services/fixedCosts';
import { generateUuid } from "@/lib/utils/uuid";
import type { CategoryPickerOption } from "@/app/components/CategoryPicker";
import { CategoryGrid } from "@/app/components/CategoryGrid";

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MONTHS_FULL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const brl = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const keyOf = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, '0')}`;
const monthName = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS_FULL[m - 1]} de ${y}`;
};

/** Data do vencimento dentro do mês (ajusta o dia 31 em meses curtos). */
function dueDateIso(key: string, day: number) {
  const [y, m] = key.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${key}-${String(Math.min(Math.max(1, day), last)).padStart(2, '0')}`;
}

interface Props {
  fixedCosts: FixedCostItem[];
  banks: { id: string; name: string }[];
  categories: CategoryPickerOption[];
  onSave: (next: FixedCostItem[]) => Promise<void>;
  onPay: (item: FixedCostItem, amount: number, monthKey: string, dateIso: string, accountId: string | null) => Promise<void>;
  onUnpay: (item: FixedCostItem, monthKey: string) => Promise<void>;
  /** Painel de receitas previstas (salário etc.) em vez de custos fixos. */
  income?: boolean;
  /** Abas acima do painel (contas fixas / receitas). */
  switcher?: ReactNode;
  /** Mês escolhido fora do painel (esconde a régua de meses). */
  monthKey?: string;
  /** Sem moldura de cartão (dentro de outro painel). */
  embedded?: boolean;
}

type Scope = "one" | "forward" | "all";
type Draft = { scope: Scope; id?: string; name: string; amount: string; dueDay: string; category: string; startMonth: string; endMonth: string; recurring: boolean };

export default function FixedCostsPanel({ fixedCosts, banks, categories, onSave, onPay, onUnpay, income = false, switcher, monthKey, embedded = false }: Props) {
  const T = income
    ? { title: 'Receitas previstas', add: 'Nova receita prevista', done: 'recebidas', doneOne: '✓ Recebido', act: 'Receber', empty: 'Nenhuma receita prevista em', name: 'Nome (ex.: Salário, Freela)', day: 'Dia do recebimento', valueLbl: 'Valor recebido', dateLbl: 'Data do recebimento', late: 'Atrasada', fix: 'Corrigir valor, data ou conta do recebimento' }
    : { title: 'Custos fixos', add: 'Novo custo fixo', done: 'pagos', doneOne: '✓ Pago', act: 'Pagar', empty: 'Nenhum custo fixo em', name: 'Nome (ex.: Aluguel, Energia)', day: 'Dia do vencimento', valueLbl: 'Valor pago', dateLbl: 'Data do pagamento', late: 'Atrasado', fix: 'Corrigir valor, data ou conta do pagamento' };
  const defaultCat = categories[0]?.name || (income ? 'Salário' : 'Moradia');
  const now = new Date();
  const todayKey = keyOf(now.getFullYear(), now.getMonth());
  const todayIso = now.toISOString().slice(0, 10);
  const [year, setYear] = useState(now.getFullYear());
  const [ownKey, setSelKey] = useState(todayKey);
  const selKey = monthKey ?? ownKey;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [paying, setPaying] = useState<{ id: string; amount: string; date: string; accountId: string } | null>(null);

  const monthTotals = useMemo(
    () =>
      MONTHS.map((_, m) => {
        const key = keyOf(year, m);
        let total = 0;
        let pending = 0;
        for (const fc of fixedCosts) {
          if (!isFixedActiveIn(fc, key)) continue;
          const paid = fc.paidMonths?.[key];
          total += paid ? paid.amount : fixedAmountFor(fc, key);
          if (!paid) pending += 1;
        }
        return { key, total, pending };
      }),
    [fixedCosts, year]
  );

  const rows = fixedCosts.filter(fc => isFixedActiveIn(fc, selKey)).sort((a, b) => a.dueDay - b.dueDay);
  const selTotal = rows.reduce((s, fc) => s + (fc.paidMonths?.[selKey]?.amount ?? fixedAmountFor(fc, selKey)), 0);
  const paidCount = rows.filter(fc => fc.paidMonths?.[selKey]).length;
  const ended = fixedCosts.filter(fc => fc.endMonth && fc.endMonth < selKey);

  const openNew = () =>
    setDraft({ scope: "all", name: "", amount: "", dueDay: "10", category: defaultCat, startMonth: selKey, endMonth: '', recurring: true });
  const openEdit = (fc: FixedCostItem) =>
    setDraft({
      scope: "one",
      id: fc.id,
      name: fc.name,
      amount: fixedAmountFor(fc, selKey).toFixed(2),
      dueDay: String(fc.dueDay),
      category: fc.category || '',
      startMonth: fc.startMonth || '',
      endMonth: fc.endMonth || '',
      recurring: !fc.endMonth,
    });

  const saveDraft = async () => {
    if (!draft) return;
    const amount = parseFloat(draft.amount.replace(',', '.')) || 0;
    if (!draft.name.trim() || amount <= 0) return;
    const fields = {
      name: draft.name.trim(),
      dueDay: Math.min(31, Math.max(1, parseInt(draft.dueDay, 10) || 10)),
      category: draft.category || defaultCat,
      startMonth: draft.startMonth || undefined,
      endMonth: draft.recurring || !draft.endMonth ? undefined : draft.endMonth,
    };
    let next: FixedCostItem[];
    if (!draft.id) {
      next = [...fixedCosts, { id: generateUuid(), paidMonths: {}, estimatedAmount: amount, ...fields, ...(income ? { kind: 'income' as const } : {}) }];
    } else {
      next = fixedCosts.map(fc => {
        if (fc.id !== draft.id) return fc;
        const base = { ...fc, ...fields };
        if (Math.abs(amount - fixedAmountFor(fc, selKey)) < 0.005) return base;
        if (draft.scope === 'one') {
          return { ...base, monthAmounts: { ...(fc.monthAmounts || {}), [selKey]: amount } };
        }
        if (draft.scope === 'forward') {
          const changes = Object.fromEntries(Object.entries(fc.amountChanges || {}).filter(([k]) => k < selKey));
          const singles = Object.fromEntries(Object.entries(fc.monthAmounts || {}).filter(([k]) => k < selKey));
          return { ...base, amountChanges: { ...changes, [selKey]: amount }, monthAmounts: singles };
        }
        return { ...base, estimatedAmount: amount, amountChanges: {}, monthAmounts: {} };
      });
    }
    setDraft(null);
    await onSave(next);
  };

  // Excluir como nas faturas: só este mês, deste mês em diante ou o custo inteiro.
  const removeCost = async (fc: FixedCostItem, scope: Scope) => {
    setRemoving(null);
    let next: FixedCostItem[];
    if (scope === 'one') {
      next = fixedCosts.map(x => (x.id === fc.id ? { ...x, skipMonths: Array.from(new Set([...(x.skipMonths || []), selKey])) } : x));
    } else if (scope === 'forward' && (!fc.startMonth || fc.startMonth < selKey)) {
      next = fixedCosts.map(x => (x.id === fc.id ? { ...x, endMonth: shiftMonthKey(selKey, -1) } : x));
    } else {
      next = fixedCosts.filter(x => x.id !== fc.id);
    }
    await onSave(next);
  };


  const undoPaid = (fc: FixedCostItem) => onUnpay(fc, selKey);

  const confirmPay = async (fc: FixedCostItem) => {
    if (!paying) return;
    const amount = parseFloat(paying.amount.replace(',', '.')) || 0;
    if (amount <= 0) return;
    setPaying(null);
    await onPay(fc, amount, selKey, paying.date || todayIso, paying.accountId || null);
  };

  const field = 'rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2.5 text-[14px] text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]';

  return (
    <section className={embedded ? 'space-y-2' : 'kaxxa-card p-4 sm:p-5 space-y-4'}>
      {switcher}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[16px] font-semibold text-[var(--kaxxa-ink)] capitalize">{embedded ? T.title : monthName(selKey)}</h3>
          <p className="text-[12.5px] text-[var(--kaxxa-muted)] tabular-nums">
            <strong className="text-[var(--kaxxa-ink)]">R$ {brl(selTotal)}</strong> · {paidCount}/{rows.length} {T.done}
          </p>
        </div>
        <button type="button" onClick={openNew} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full kaxxa-btn-primary text-[12.5px] font-medium">
          <Plus size={12} /> {embedded ? "Adicionar" : T.add}
        </button>
      </div>

      {/* Meses do ano, como nas faturas */}
      {!monthKey && (
      <div className="flex items-center gap-1.5">
        <button type="button" aria-label="Ano anterior" onClick={() => setYear(y => y - 1)} className="kx-icon-btn shrink-0"><ChevronLeft size={14} /></button>
        <div className="flex overflow-x-auto no-scrollbar gap-1 flex-1 sm:grid sm:grid-cols-12">
          {monthTotals.map((mt, m) => {
            const on = mt.key === selKey;
            const past = mt.key < todayKey;
            return (
              <button
                key={mt.key}
                type="button"
                aria-pressed={on}
                onClick={() => setSelKey(mt.key)}
                className={`shrink-0 min-w-[56px] sm:min-w-0 rounded-xl px-1 py-2 text-center transition-colors ${on ? 'bg-[var(--kaxxa-ink)] text-[var(--kaxxa-canvas)]' : 'hover:bg-[var(--kaxxa-surface-muted)]'}`}
              >
                <span className={`block text-[12.5px] font-medium ${on ? '' : mt.key === todayKey ? 'text-[var(--kaxxa-accent)]' : 'text-[var(--kaxxa-ink)]'}`}>
                  {MONTHS[m]}{m === 0 ? ` ${String(year).slice(2)}` : ''}
                </span>
                <span className={`block text-[11px] tabular-nums ${on ? 'opacity-80' : 'text-[var(--kaxxa-muted)]'}`}>
                  {mt.total > 0 ? `${(mt.total / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : '—'}
                </span>
                {past && mt.pending > 0 && !on && <span className="block mx-auto mt-0.5 w-1 h-1 rounded-full" style={{ background: 'var(--kx-warn)' }} />}
              </button>
            );
          })}
        </div>
        <button type="button" aria-label="Próximo ano" onClick={() => setYear(y => y + 1)} className="kx-icon-btn shrink-0"><ChevronRight size={14} /></button>
      </div>
      )}

      {draft && (
        <div className="rounded-2xl border border-[var(--kaxxa-border)] p-3 space-y-2">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <input className={`${field} col-span-2`} placeholder={T.name} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
            <MoneyInput className={field} placeholder="Valor (R$)" value={draft.amount} onChange={e => setDraft({ ...draft, amount: e.target.value })} />
            <input className={field} placeholder={T.day} type="number" min={1} max={31} value={draft.dueDay} onChange={e => setDraft({ ...draft, dueDay: e.target.value })} />
            <div className="col-span-2 sm:col-span-4">
              <CategoryGrid categories={categories} value={draft.category} onChange={name => setDraft({ ...draft, category: name })} />
            </div>

            <label className="flex flex-col gap-1 text-[12px] text-[var(--kaxxa-muted)]">
              Começa em
              <input className={field} type="month" value={draft.startMonth} onChange={e => setDraft({ ...draft, startMonth: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--kaxxa-muted)]">
              Termina em
              <input className={field} type="month" disabled={draft.recurring} value={draft.recurring ? '' : draft.endMonth} onChange={e => setDraft({ ...draft, endMonth: e.target.value })} />
            </label>
          </div>
          {draft.id && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Aplicar novo valor em">
              <span className="text-[12.5px] text-[var(--kaxxa-muted)] mr-1">Novo valor vale para:</span>
              {([
                ['one', `Só ${MONTHS[Number(selKey.slice(5)) - 1].toLowerCase()}`],
                ['forward', 'Deste mês em diante'],
                ['all', 'Todos os meses'],
              ] as [Scope, string][]).map(([s, label]) => (
                <button key={s} type="button" aria-pressed={draft.scope === s} onClick={() => setDraft({ ...draft, scope: s })} className={`kx-chip ${draft.scope === s ? 'is-on' : ''}`}>{label}</button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-[13px] text-[var(--kaxxa-ink)] cursor-pointer">
              <input type="checkbox" className="accent-emerald-600" checked={draft.recurring} onChange={e => setDraft({ ...draft, recurring: e.target.checked })} />
              Recorrente, sem data para acabar
            </label>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setDraft(null)} className="px-3 py-1.5 rounded-full text-[12.5px] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]">Cancelar</button>
              <button type="button" onClick={saveDraft} className="px-3 py-1.5 rounded-full text-[12.5px] font-medium kaxxa-btn-primary">{draft.id ? 'Salvar' : 'Adicionar'}</button>
            </div>
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="text-[13px] text-[var(--kaxxa-muted)] py-3">{T.empty} {monthName(selKey)}.</p>
      ) : (
        <ul className="divide-y divide-[var(--kaxxa-border)]">
          {rows.map(fc => {
            const paid = fc.paidMonths?.[selKey];
            const overdue = !paid && (selKey < todayKey || (selKey === todayKey && fc.dueDay < now.getDate()));
            const isPaying = paying?.id === fc.id;
            return (
              <li key={fc.id} className="py-3.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <div className="min-w-0">
                  <p className="text-[14.5px] font-medium text-[var(--kaxxa-ink)] truncate flex items-center gap-1.5">
                    {fc.name}
                    {!fc.endMonth && <Repeat size={11} className="text-[var(--kaxxa-muted)]" aria-label="Recorrente" />}
                  </p>
                  <p className="text-[12.5px] text-[var(--kaxxa-muted)] tabular-nums">
                    Dia {fc.dueDay} · {fc.category || 'Sem categoria'}
                    {fc.endMonth ? ` · até ${MONTHS[Number(fc.endMonth.slice(5)) - 1].toLowerCase()}/${fc.endMonth.slice(2, 4)}` : ' · todo mês'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  {isPaying ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <MoneyInput className={`${field} w-28 py-1.5`} value={paying.amount} onChange={e => setPaying({ ...paying, amount: e.target.value })} aria-label={T.valueLbl} />
                      <input className={`${field} py-1`} type="date" value={paying.date} onChange={e => setPaying({ ...paying, date: e.target.value })} aria-label={T.dateLbl} />
                      <select className={`${field} py-1 max-w-[140px]`} value={paying.accountId} onChange={e => setPaying({ ...paying, accountId: e.target.value })} aria-label="Conta">
                        {banks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </select>
                      <button type="button" onClick={() => confirmPay(fc)} className="px-3.5 py-1.5 rounded-full text-[12.5px] font-medium kaxxa-btn-primary">Confirmar</button>
                      <button type="button" aria-label="Cancelar" onClick={() => setPaying(null)} className="text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"><X size={12} /></button>
                    </div>
                  ) : paid ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setPaying({ id: fc.id, amount: paid.amount.toFixed(2), date: paid.paidAt || todayIso, accountId: banks[0]?.id || '' })}
                        className="px-3.5 py-1.5 rounded-full text-[12px] font-medium kaxxa-accent-bg-soft hover:opacity-80"
                        title={T.fix}
                      >
                        {T.doneOne} · R$ {brl(paid.amount)} <Pencil size={10} className="inline -mt-0.5 ml-0.5" />
                      </button>
                      <button type="button" onClick={() => undoPaid(fc)} className="text-[12px] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]" title="Apaga o lançamento do extrato e volta a ficar previsto">desfazer</button>
                    </>

                  ) : (
                    <>
                      <span className={`text-[12.5px] ${overdue ? 'text-[var(--kx-warn)]' : 'text-[var(--kaxxa-muted)]'}`}>{overdue ? T.late : 'Previsto'}</span>
                      <b className="text-[15px] font-semibold text-[var(--kaxxa-ink)]">R$ {brl(fixedAmountFor(fc, selKey))}</b>
                      <button
                        type="button"
                        onClick={() => setPaying({ id: fc.id, amount: fixedAmountFor(fc, selKey).toFixed(2), date: selKey === todayKey ? todayIso : dueDateIso(selKey, fc.dueDay), accountId: banks[0]?.id || '' })}
                        className="px-3.5 py-1.5 rounded-full text-[12.5px] font-medium kaxxa-btn-primary"
                      >
                        {T.act}
                      </button>
                    </>
                  )}
                  {!isPaying && (
                    <>
                      <button type="button" onClick={() => openEdit(fc)} className="p-1.5 text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]" title="Editar"><Pencil size={15} /></button>
                      <button type="button" onClick={() => setRemoving(removing === fc.id ? null : fc.id)} className="p-1.5 text-[var(--kaxxa-muted)] hover:text-rose-500" title="Excluir"><X size={17} /></button>
                    </>
                  )}
                </div>
                {removing === fc.id && (
                  <div className="w-full flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[12.5px] text-[var(--kaxxa-muted)] mr-1">Excluir {fc.name}:</span>
                    <button type="button" onClick={() => removeCost(fc, 'one')} className="kx-chip">Só {MONTHS[Number(selKey.slice(5)) - 1].toLowerCase()}</button>
                    <button type="button" onClick={() => removeCost(fc, 'forward')} className="kx-chip">Deste mês em diante</button>
                    <button type="button" onClick={() => removeCost(fc, 'all')} className="kx-chip !text-rose-500">Todos os meses</button>
                    <button type="button" onClick={() => setRemoving(null)} className="text-[12.5px] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] ml-1">cancelar</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {ended.length > 0 && (
        <p className="text-[12.5px] text-[var(--kaxxa-muted)]">Encerrados antes deste mês: {ended.map(fc => fc.name).join(', ')}</p>
      )}
    </section>
  );
}
