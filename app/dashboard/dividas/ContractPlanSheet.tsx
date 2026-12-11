'use client';

import { useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { generateUuid } from '@/lib/utils/uuid';

/*
  Cadastro guiado de contrato com várias etapas de pagamento (imóvel na planta, consórcio etc.).
  Cada etapa vira uma dívida própria, ligada ao mesmo contrato: assim pagamentos, previsão do mês
  e reajuste (INCC/IPCA) funcionam como em qualquer outra dívida.
*/

export type ContractStage = {
  id: string;
  label: string;
  count: string;
  amount: string;
  firstDate: string; // AAAA-MM-DD (vazio = mês seguinte à entrega)
  phase: 'before' | 'after';
  adjust: boolean;
  rate: string; // % ao mês
  paid: string; // parcelas já pagas
};

export type ContractPlan = {
  id: string;
  name: string;
  builder: string;
  delivery: string; // AAAA-MM
  stages: ContractStage[];
};

type Preset = { label: string; hint: string; phase: 'before' | 'after'; count: string; adjust: boolean; rate: string };

const PRESETS: Preset[] = [
  { label: 'Entrada (ato)', hint: 'Pago na assinatura', phase: 'before', count: '1', adjust: false, rate: '' },
  { label: 'Mensais até as chaves', hint: 'Durante a obra', phase: 'before', count: '', adjust: true, rate: '0,30' },
  { label: 'Intermediária', hint: 'Parcela maior, data única', phase: 'before', count: '1', adjust: true, rate: '0,30' },
  { label: 'Financiamento do banco', hint: 'Depois das chaves', phase: 'after', count: '', adjust: false, rate: '' },
  { label: 'Parcela da construtora', hint: 'Depois das chaves', phase: 'after', count: '', adjust: true, rate: '0,40' },
  { label: 'Taxa / adimplência', hint: 'Taxas mensais do contrato', phase: 'before', count: '', adjust: false, rate: '' },
];

const num = (v: string) => {
  const s = String(v || '').trim();
  return parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) || 0;
};
const int = (v: string) => Math.max(0, parseInt(v || '0', 10) || 0);
const brl = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function newStage(p: Preset): ContractStage {
  return { id: generateUuid(), label: p.label, count: p.count, amount: '', firstDate: '', phase: p.phase, adjust: p.adjust, rate: p.rate, paid: '0' };
}

export function stageTotal(s: ContractStage) {
  return int(s.count) * num(s.amount);
}

export default function ContractPlanSheet({ onClose, onSave }: { onClose: () => void; onSave: (plan: ContractPlan) => Promise<void> }) {
  const [plan, setPlan] = useState<ContractPlan>(() => ({
    id: generateUuid(),
    name: '',
    builder: '',
    delivery: '',
    stages: [newStage(PRESETS[0]), newStage(PRESETS[1]), newStage(PRESETS[3])],
  }));
  const [saving, setSaving] = useState(false);

  const setStage = (id: string, patch: Partial<ContractStage>) =>
    setPlan(p => ({ ...p, stages: p.stages.map(s => (s.id === id ? { ...s, ...patch } : s)) }));

  const valid = plan.stages.filter(s => int(s.count) > 0 && num(s.amount) > 0);
  const totals = useMemo(() => {
    const before = valid.filter(s => s.phase === 'before').reduce((t, s) => t + stageTotal(s), 0);
    const after = valid.filter(s => s.phase === 'after').reduce((t, s) => t + stageTotal(s), 0);
    const paid = valid.reduce((t, s) => t + Math.min(int(s.paid), int(s.count)) * num(s.amount), 0);
    return { before, after, all: before + after, paid };
  }, [valid]);
  const canSave = plan.name.trim().length > 0 && valid.length > 0 && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave({ ...plan, stages: valid });
    } finally {
      setSaving(false);
    }
  };

  const section = (phase: 'before' | 'after') => {
    const list = plan.stages.filter(s => s.phase === phase);
    return (
      <div className="space-y-3">
        <div className="flex items-baseline justify-between">
          <p className="text-[15px] font-semibold text-[var(--kaxxa-ink)]">{phase === 'before' ? 'Antes das chaves' : 'Depois das chaves'}</p>
          <p className="text-[12.5px] tabular-nums text-[var(--kaxxa-muted)]">R$ {brl(phase === 'before' ? totals.before : totals.after)}</p>
        </div>
        {list.length === 0 && <p className="text-[13px] text-[var(--kaxxa-muted)]">Nenhuma etapa aqui.</p>}
        {list.map(s => {
          const isSingle = int(s.count) === 1;
          return (
            <div key={s.id} className="rounded-2xl border border-[var(--kaxxa-border)] p-3.5 space-y-2.5">
              <div className="flex items-center gap-2">
                <input className="kx-field !py-2 !text-[14.5px] font-semibold" value={s.label} onChange={e => setStage(s.id, { label: e.target.value })} aria-label="Nome da etapa" />
                <button type="button" aria-label={`Remover ${s.label}`} onClick={() => setPlan(p => ({ ...p, stages: p.stages.filter(x => x.id !== s.id) }))} className="kx-icon-btn shrink-0 text-[var(--kaxxa-muted)]">
                  <Trash2 size={16} />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <label className="text-[12px] text-[var(--kaxxa-muted)]">
                  Nº de parcelas
                  <input className="kx-field mt-1 tabular-nums" inputMode="numeric" placeholder="Ex.: 25" value={s.count} onChange={e => setStage(s.id, { count: e.target.value.replace(/\D/g, '') })} />
                </label>
                <label className="text-[12px] text-[var(--kaxxa-muted)]">
                  Valor {isSingle ? '' : 'de cada parcela'}
                  <input className="kx-field mt-1 tabular-nums" inputMode="decimal" placeholder="R$ 0,00" value={s.amount} onChange={e => setStage(s.id, { amount: e.target.value })} />
                </label>
                <label className="col-span-2 sm:col-span-1 text-[12px] text-[var(--kaxxa-muted)]">
                  {isSingle ? 'Data de pagamento' : '1º vencimento'}
                  <input className="kx-field mt-1" type="date" value={s.firstDate} onChange={e => setStage(s.id, { firstDate: e.target.value })} />
                </label>
              </div>
              {!s.firstDate && s.phase === 'after' && (
                <p className="text-[12px] text-[var(--kaxxa-muted)]">Sem data ainda? Começa no mês seguinte à entrega das chaves.</p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" aria-pressed={s.adjust} onClick={() => setStage(s.id, { adjust: !s.adjust, rate: s.rate || '0,30' })} className={`kx-catchip ${s.adjust ? 'is-on' : ''}`}>
                  {s.adjust ? '✓ ' : ''}Corrigida (INCC/IPCA)
                </button>
                {s.adjust && (
                  <label className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--kaxxa-muted)]">
                    ~
                    <input className="kx-field !w-[72px] !py-1.5 !px-2 text-center tabular-nums" inputMode="decimal" value={s.rate} onChange={e => setStage(s.id, { rate: e.target.value })} aria-label="Reajuste estimado ao mês" />
                    % ao mês
                  </label>
                )}
                {int(s.count) > 0 && (
                  <label className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--kaxxa-muted)] ml-auto">
                    Já paguei
                    <input className="kx-field !w-[56px] !py-1.5 !px-2 text-center tabular-nums" inputMode="numeric" value={s.paid} onChange={e => setStage(s.id, { paid: e.target.value.replace(/\D/g, '') })} aria-label="Parcelas já pagas" />
                    de {int(s.count)}
                  </label>
                )}
              </div>
              {stageTotal(s) > 0 && (
                <p className="text-[12.5px] tabular-nums text-[var(--kaxxa-muted)]">
                  {int(s.count)}× R$ {brl(num(s.amount))} = <b className="text-[var(--kaxxa-ink)]">R$ {brl(stageTotal(s))}</b>
                  {s.adjust ? ' + reajuste' : ''}
                </p>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="kx-sheet-backdrop" onClick={onClose}>
      <div className="kx-sheet" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Contrato com etapas">
        <div className="kx-sheet-grip" />
        <div className="flex items-center justify-between px-5 pt-3 pb-2">
          <div>
            <h2 className="text-[17px] font-semibold text-[var(--kaxxa-ink)]">Imóvel na planta / contrato com etapas</h2>
            <p className="text-[12.5px] text-[var(--kaxxa-muted)]">Copie as etapas do seu contrato. Cada uma é acompanhada separadamente.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="kx-icon-btn shrink-0"><X size={18} /></button>
        </div>

        <div className="kx-sheet-body">
          <div className="space-y-2">
            <p className="kx-sheet-label !mb-0">Contrato</p>
            <input className="kx-field" placeholder="Nome (ex.: Apê Reserva dos Colibris)" value={plan.name} onChange={e => setPlan({ ...plan, name: e.target.value })} autoFocus />
            <div className="grid grid-cols-2 gap-2">
              <input className="kx-field" placeholder="Construtora" value={plan.builder} onChange={e => setPlan({ ...plan, builder: e.target.value })} />
              <label className="text-[12px] text-[var(--kaxxa-muted)]">
                Entrega das chaves
                <input className="kx-field mt-1" type="month" value={plan.delivery} onChange={e => setPlan({ ...plan, delivery: e.target.value })} />
              </label>
            </div>
          </div>

          {section('before')}
          {section('after')}

          <div>
            <p className="kx-sheet-label">Adicionar etapa</p>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map(p => (
                <button key={p.label} type="button" onClick={() => setPlan(pl => ({ ...pl, stages: [...pl.stages, newStage(p)] }))} className="kx-catchip" title={p.hint}>
                  <Plus size={13} className="inline -mt-0.5 mr-0.5" />{p.label}
                </button>
              ))}
              <button type="button" onClick={() => setPlan(pl => ({ ...pl, stages: [...pl.stages, newStage({ label: 'Outra parcela', hint: '', phase: 'before', count: '', adjust: false, rate: '' })] }))} className="kx-catchip">
                <Plus size={13} className="inline -mt-0.5 mr-0.5" />Outra
              </button>
            </div>
            <p className="mt-2 text-[12px] text-[var(--kaxxa-muted)]">Etapa depois das chaves? Use “Financiamento” ou “Parcela da construtora”. Etapas com valor R$ 0 são ignoradas.</p>
          </div>

          {totals.all > 0 && (
            <div className="rounded-2xl bg-[var(--kaxxa-surface-muted)] p-4 grid grid-cols-2 gap-3 tabular-nums">
              <div><p className="text-[12px] text-[var(--kaxxa-muted)]">Antes das chaves</p><p className="text-[16px] font-semibold text-[var(--kaxxa-ink)]">R$ {brl(totals.before)}</p></div>
              <div><p className="text-[12px] text-[var(--kaxxa-muted)]">Depois das chaves</p><p className="text-[16px] font-semibold text-[var(--kaxxa-ink)]">R$ {brl(totals.after)}</p></div>
              <div><p className="text-[12px] text-[var(--kaxxa-muted)]">Total do contrato</p><p className="text-[18px] font-bold text-[var(--kaxxa-ink)]">R$ {brl(totals.all)}</p></div>
              <div><p className="text-[12px] text-[var(--kaxxa-muted)]">Já pago</p><p className="text-[16px] font-semibold" style={{ color: 'var(--kx-good)' }}>R$ {brl(totals.paid)}</p></div>
            </div>
          )}
        </div>

        <div className="kx-sheet-foot">
          <button type="button" onClick={save} disabled={!canSave} className="kx-sheet-save kaxxa-btn-primary disabled:opacity-40">
            {saving ? 'Salvando…' : `Salvar contrato · ${valid.length} ${valid.length === 1 ? 'etapa' : 'etapas'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
