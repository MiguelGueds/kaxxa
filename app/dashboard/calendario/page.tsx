'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Cake,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  FolderKanban,
  Lightbulb,
  PartyPopper,
  Plane,
  Plus,
  Receipt,
  Repeat,
  Stethoscope,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  calendarService,
  CalendarEvent,
  CalendarEventType,
  CalendarRecurrence,
  nextOccurrence,
  occurrencesInRange,
  parseDay,
  toDayKey,
} from '@/lib/services/calendarEvents';
import { fixedCostsService, isFixedActiveIn, fixedAmountFor, isFixedIncome } from "@/lib/services/fixedCosts";
import { usePrivacy } from '@/app/contexts/PrivacyContext';

const TYPES: Record<CalendarEventType, { label: string; icon: LucideIcon; color: string; recurrence: CalendarRecurrence; multiDay?: boolean }> = {
  ANIVERSARIO: { label: 'Aniversário', icon: Cake, color: '#D4628E', recurrence: 'YEARLY' },
  COMEMORATIVA: { label: 'Data especial', icon: PartyPopper, color: '#D99A2B', recurrence: 'YEARLY' },
  FERIAS: { label: 'Férias', icon: Sun, color: '#2E9C72', recurrence: 'NONE', multiDay: true },
  VIAGEM: { label: 'Viagem', icon: Plane, color: '#3A7FC2', recurrence: 'NONE', multiDay: true },
  EXAME: { label: 'Exame / consulta', icon: Stethoscope, color: '#8A6AD6', recurrence: 'NONE' },
  COMPROMISSO: { label: 'Compromisso', icon: Clock, color: '#0F7A6B', recurrence: 'NONE' },
  PROJETO: { label: 'Projeto', icon: FolderKanban, color: '#5E6A65', recurrence: 'NONE', multiDay: true },
  IDEIA: { label: 'Ideia', icon: Lightbulb, color: '#B8901C', recurrence: 'NONE' },
};
const TYPE_KEYS = Object.keys(TYPES) as CalendarEventType[];
const WEEKDAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const RECURRENCE_LABEL: Record<CalendarRecurrence, string> = { NONE: 'Não repete', YEARLY: 'Todo ano', MONTHLY: 'Todo mês' };

type Occurrence = { event: CalendarEvent; start: Date; end: Date };
type Draft = Omit<CalendarEvent, 'id' | 'createdAt'> & { id?: string; createdAt?: string };

function newId() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `cal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function money(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function parseMoney(raw: string) {
  const text = raw.trim().replace(/[^\d.,]/g, '');
  const normalized = text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text;
  const value = Number(normalized);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function relativeDays(target: Date, today: Date) {
  const diff = Math.round((target.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return 'hoje';
  if (diff === 1) return 'amanhã';
  if (diff < 0) return 'em andamento';
  if (diff < 45) return `em ${diff} dias`;
  const months = Math.round(diff / 30);
  return `em ${months} ${months === 1 ? 'mês' : 'meses'}`;
}

function emptyDraft(date?: string, type: CalendarEventType = 'COMPROMISSO'): Draft {
  return { title: '', type, date, endDate: undefined, time: undefined, recurrence: TYPES[type].recurrence, budget: undefined, notes: '', done: false };
}

export default function CalendarioPage() {
  const { isConcealed } = usePrivacy();
  const today = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }, []);
  const [events, setEvents] = useState<CalendarEvent[]>(() => calendarService.getCachedEvents());
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [hidden, setHidden] = useState<Set<CalendarEventType>>(new Set());
  const [showBills, setShowBills] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [budgetText, setBudgetText] = useState('');
  const [selectedDay, setSelectedDay] = useState<string>(toDayKey(today));
  const [status, setStatus] = useState('');
  const fixedCosts = useMemo(() => fixedCostsService.getCachedFixedCosts(), []);

  useEffect(() => {
    let active = true;
    calendarService.getEvents().then(list => { if (active) setEvents(list); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('novo') === '1') {
      setDraft(emptyDraft(toDayKey(today)));
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [today]);

  const persist = (next: CalendarEvent[], message: string) => {
    setEvents(next);
    calendarService.saveEvents(next).then(cloud => {
      setStatus(cloud ? message : `${message} Salvo neste aparelho; a nuvem sincroniza quando a conexão voltar.`);
      window.setTimeout(() => setStatus(''), 3200);
    });
  };

  // Grade do mês: começa na segunda-feira.
  const gridDays = useMemo(() => {
    const first = new Date(cursor);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(first);
    start.setDate(first.getDate() - offset);
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  }, [cursor]);

  const visible = useMemo(() => events.filter(e => !hidden.has(e.type)), [events, hidden]);

  const occurrencesByDay = useMemo(() => {
    const map = new Map<string, Occurrence[]>();
    const from = gridDays[0];
    const to = gridDays[gridDays.length - 1];
    visible.forEach(event => {
      occurrencesInRange(event, from, to).forEach(({ start, end }) => {
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
          const key = toDayKey(d);
          if (!map.has(key)) map.set(key, []);
          map.get(key)!.push({ event, start, end });
        }
      });
    });
    return map;
  }, [visible, gridDays]);

  const billsByDay = useMemo(() => {
    const map = new Map<string, { name: string; amount: number }[]>();
    if (!showBills) return map;
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const lastDay = new Date(y, m + 1, 0).getDate();
    const monthKey = `${y}-${String(m + 1).padStart(2, "0")}`;
    fixedCosts.forEach(cost => {
      if (isFixedIncome(cost) || !isFixedActiveIn(cost, monthKey)) return;
      const key = toDayKey(new Date(y, m, Math.min(cost.dueDay || 1, lastDay)));
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push({ name: cost.name, amount: fixedAmountFor(cost, monthKey) });
    });
    return map;
  }, [fixedCosts, cursor, showBills]);

  const upcoming = useMemo(() => {
    return events
      .filter(e => e.date && !e.done)
      .map(e => ({ event: e, next: nextOccurrence(e, today) }))
      .filter((x): x is { event: CalendarEvent; next: { start: Date; end: Date } } => Boolean(x.next))
      .sort((a, b) => a.next.start.getTime() - b.next.start.getTime())
      .slice(0, 8);
  }, [events, today]);

  const undated = useMemo(() => events.filter(e => !e.date).sort((a, b) => Number(a.done) - Number(b.done)), [events]);

  const plannedThisMonth = useMemo(() => {
    const from = new Date(cursor);
    const to = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
    return events.reduce((sum, e) => sum + (e.budget && occurrencesInRange(e, from, to).length ? e.budget : 0), 0);
  }, [events, cursor]);

  const selectedItems = occurrencesByDay.get(selectedDay) || [];
  const selectedBills = billsByDay.get(selectedDay) || [];

  const openNew = (date?: string, type?: CalendarEventType) => {
    setDraft(emptyDraft(date, type));
    setBudgetText('');
  };
  const openEdit = (event: CalendarEvent) => {
    setDraft({ ...event });
    setBudgetText(event.budget ? event.budget.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
  };

  const saveDraft = (e: FormEvent) => {
    e.preventDefault();
    if (!draft || !draft.title.trim()) return;
    const meta = TYPES[draft.type];
    const clean: CalendarEvent = {
      id: draft.id || newId(),
      createdAt: draft.createdAt || new Date().toISOString(),
      title: draft.title.trim(),
      type: draft.type,
      date: draft.date || undefined,
      endDate: meta.multiDay && draft.endDate && draft.date && draft.endDate > draft.date ? draft.endDate : undefined,
      time: draft.time || undefined,
      recurrence: draft.date ? draft.recurrence : 'NONE',
      budget: parseMoney(budgetText),
      notes: draft.notes?.trim() || undefined,
      done: draft.done,
    };
    const exists = events.some(ev => ev.id === clean.id);
    persist(exists ? events.map(ev => (ev.id === clean.id ? clean : ev)) : [...events, clean], exists ? 'Evento atualizado.' : 'Evento criado.');
    if (clean.date) setSelectedDay(clean.date);
    setDraft(null);
  };

  const removeDraft = () => {
    if (!draft?.id) return;
    if (!window.confirm(`Excluir “${draft.title}”?`)) return;
    persist(events.filter(ev => ev.id !== draft.id), 'Evento excluído.');
    setDraft(null);
  };

  const toggleDone = (event: CalendarEvent) => persist(events.map(ev => (ev.id === event.id ? { ...ev, done: !ev.done } : ev)), event.done ? 'Reaberto.' : 'Marcado como feito.');

  const monthLabel = cursor.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const shift = (delta: number) => setCursor(c => new Date(c.getFullYear(), c.getMonth() + delta, 1));
  const inputCls = 'w-full h-9 rounded-lg border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] px-3 text-xs text-[var(--kaxxa-ink)] outline-none focus:border-[var(--kaxxa-accent)]';

  return (
    <div className="w-full pb-12 space-y-4">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="hidden lg:block text-xl sm:text-2xl font-semibold tracking-tight text-[var(--kaxxa-ink)]">Calendário</h1>
          <p className="text-xs text-[var(--kaxxa-muted)] mt-1">Aniversários, férias, viagens, exames, ideias e projetos — junto com as contas do mês.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center h-9 rounded-lg border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface)] px-1">
            <button type="button" onClick={() => shift(-1)} className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]" aria-label="Mês anterior"><ChevronLeft size={15} /></button>
            <span className="px-2 text-xs font-medium text-[var(--kaxxa-ink)] capitalize min-w-[118px] text-center">{monthLabel}</span>
            <button type="button" onClick={() => shift(1)} className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]" aria-label="Próximo mês"><ChevronRight size={15} /></button>
          </div>
          <button type="button" onClick={() => { setCursor(new Date(today.getFullYear(), today.getMonth(), 1)); setSelectedDay(toDayKey(today)); }} className="h-9 px-3 rounded-lg border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface)] text-xs text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]">Hoje</button>
          <button type="button" onClick={() => openNew(selectedDay)} className="h-9 px-3.5 rounded-lg kaxxa-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"><Plus size={14} /> Novo evento</button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1.5">
        {TYPE_KEYS.map(type => {
          const meta = TYPES[type];
          const off = hidden.has(type);
          return (
            <button key={type} type="button" onClick={() => setHidden(prev => { const next = new Set(prev); if (next.has(type)) next.delete(type); else next.add(type); return next; })}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-[11px] transition-colors ${off ? 'border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] opacity-60' : 'border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface)] text-[var(--kaxxa-ink)]'}`}>
              <span className="w-2 h-2 rounded-full" style={{ background: off ? 'transparent' : meta.color, boxShadow: off ? `inset 0 0 0 1px ${meta.color}` : undefined }} />{meta.label}
            </button>
          );
        })}
        <button type="button" onClick={() => setShowBills(v => !v)} className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border border-[var(--kaxxa-border)] text-[11px] ${showBills ? 'bg-[var(--kaxxa-surface)] text-[var(--kaxxa-ink)]' : 'text-[var(--kaxxa-muted)] opacity-60'}`}><Receipt size={12} /> Contas fixas</button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
        <section className="kaxxa-card p-3 sm:p-4">
          <div className="grid grid-cols-7 gap-1 mb-1">
            {WEEKDAYS.map(d => <span key={d} className="px-1.5 text-[11px] text-[var(--kaxxa-muted)]">{d}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {gridDays.map(day => {
              const key = toDayKey(day);
              const inMonth = day.getMonth() === cursor.getMonth();
              const isToday = key === toDayKey(today);
              const isSelected = key === selectedDay;
              const items = occurrencesByDay.get(key) || [];
              const bills = billsByDay.get(key) || [];
              return (
                <button key={key} type="button" onClick={() => setSelectedDay(key)} onDoubleClick={() => openNew(key)}
                  className={`group relative min-h-[92px] rounded-lg p-1.5 text-left flex flex-col gap-1 transition-colors border ${isSelected ? 'border-[var(--kaxxa-accent)] bg-[var(--kaxxa-accent)]/5' : 'border-transparent hover:bg-[var(--kaxxa-surface-muted)]'} ${inMonth ? '' : 'opacity-40'}`}>
                  <span className="flex items-center justify-between">
                    <span className={`text-xs tabular-nums w-6 h-6 rounded-full flex items-center justify-center ${isToday ? 'bg-[var(--kaxxa-ink)] text-[var(--kaxxa-surface)] font-semibold' : 'text-[var(--kaxxa-ink)]'}`}>{day.getDate()}</span>
                    <Plus size={12} className="opacity-0 group-hover:opacity-60 text-[var(--kaxxa-muted)]" onClick={e => { e.stopPropagation(); openNew(key); }} />
                  </span>
                  {items.slice(0, 3).map(({ event, start, end }) => {
                    const meta = TYPES[event.type];
                    const isStart = toDayKey(start) === key;
                    const isEnd = toDayKey(end) === key;
                    const span = start.getTime() !== end.getTime();
                    return (
                      <span key={event.id} onClick={e => { e.stopPropagation(); openEdit(event); }}
                        className={`truncate text-[10.5px] leading-[18px] px-1.5 cursor-pointer ${span ? `${isStart ? 'rounded-l-md' : ''} ${isEnd ? 'rounded-r-md' : ''}` : 'rounded-md'} ${event.done ? 'line-through opacity-60' : ''}`}
                        style={{ background: `color-mix(in srgb, ${meta.color} 16%, transparent)`, color: 'var(--kaxxa-ink)', boxShadow: isStart || !span ? `inset 2px 0 0 ${meta.color}` : undefined }}>
                        {isStart || !span || day.getDay() === 1 ? event.title : ' '}
                      </span>
                    );
                  })}
                  {items.length > 3 && <span className="text-[10px] text-[var(--kaxxa-muted)] px-1">+{items.length - 3} mais</span>}
                  {bills.length > 0 && <span className="mt-auto text-[10px] text-[var(--kaxxa-muted)] truncate px-1 flex items-center gap-1"><Receipt size={10} />{bills.length === 1 ? bills[0].name : `${bills.length} contas`}</span>}
                </button>
              );
            })}
          </div>
          <p className="text-[10px] text-[var(--kaxxa-muted)] mt-2 px-1">Clique num dia para ver os detalhes · clique duas vezes para criar um evento nele.</p>
        </section>

        <aside className="space-y-4">
          <section className="kaxxa-card p-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)] capitalize">{parseDay(selectedDay).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
              <button type="button" onClick={() => openNew(selectedDay)} className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]" aria-label="Novo evento neste dia"><Plus size={14} /></button>
            </div>
            {selectedItems.length === 0 && selectedBills.length === 0 ? (
              <p className="text-xs text-[var(--kaxxa-muted)] py-2">Nada marcado. <button type="button" onClick={() => openNew(selectedDay)} className="kaxxa-accent-text font-medium">Adicionar algo</button></p>
            ) : (
              <ul className="space-y-1.5">
                {selectedItems.map(({ event }) => {
                  const meta = TYPES[event.type];
                  const Icon = meta.icon;
                  return (
                    <li key={event.id}>
                      <button type="button" onClick={() => openEdit(event)} className="w-full flex items-start gap-2.5 text-left rounded-lg p-2 hover:bg-[var(--kaxxa-surface-muted)]">
                        <span className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style={{ background: `color-mix(in srgb, ${meta.color} 16%, transparent)`, color: meta.color }}><Icon size={14} /></span>
                        <span className="min-w-0 flex-1">
                          <span className={`block text-xs font-medium text-[var(--kaxxa-ink)] ${event.done ? 'line-through opacity-60' : ''}`}>{event.title}</span>
                          <span className="block text-[11px] text-[var(--kaxxa-muted)]">{meta.label}{event.time ? ` · ${event.time}` : ''}{event.recurrence !== 'NONE' ? ` · ${RECURRENCE_LABEL[event.recurrence].toLowerCase()}` : ''}{event.budget ? ` · ${isConcealed ? '••••' : money(event.budget)}` : ''}</span>
                          {event.notes && <span className="block text-[11px] text-[var(--kaxxa-muted)] mt-0.5 line-clamp-2">{event.notes}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
                {selectedBills.map(bill => (
                  <li key={bill.name} className="flex items-center gap-2.5 p-2 text-xs">
                    <span className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]"><Receipt size={14} /></span>
                    <span className="flex-1 text-[var(--kaxxa-ink)]">{bill.name}<span className="block text-[11px] text-[var(--kaxxa-muted)]">Conta fixa</span></span>
                    <span className="tabular-nums text-[var(--kaxxa-ink)]">{isConcealed ? '••••' : money(bill.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="kaxxa-card p-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Próximos</h2>
              {plannedThisMonth > 0 && <span className="text-[11px] text-[var(--kaxxa-muted)]">previsto no mês: <b className="font-medium text-[var(--kaxxa-ink)] tabular-nums">{isConcealed ? '••••' : money(plannedThisMonth)}</b></span>}
            </div>
            {upcoming.length === 0 ? (
              <p className="text-xs text-[var(--kaxxa-muted)] py-2">Cadastre aniversários e datas importantes para vê-los aqui com antecedência.</p>
            ) : (
              <ul>
                {upcoming.map(({ event, next }) => {
                  const meta = TYPES[event.type];
                  const age = event.type === 'ANIVERSARIO' && event.date ? next.start.getFullYear() - parseDay(event.date).getFullYear() : 0;
                  return (
                    <li key={event.id} className="border-t first:border-t-0 border-[var(--kaxxa-border)]">
                      <button type="button" onClick={() => { setCursor(new Date(next.start.getFullYear(), next.start.getMonth(), 1)); setSelectedDay(toDayKey(next.start)); }} className="w-full flex items-center gap-2.5 py-2 text-left">
                        <span className="w-9 text-center shrink-0 leading-tight"><b className="block text-sm font-semibold text-[var(--kaxxa-ink)] tabular-nums">{next.start.getDate()}</b><span className="text-[10px] text-[var(--kaxxa-muted)]">{next.start.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</span></span>
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: meta.color }} />
                        <span className="min-w-0 flex-1"><span className="block text-xs text-[var(--kaxxa-ink)] truncate">{event.title}</span><span className="block text-[11px] text-[var(--kaxxa-muted)]">{meta.label}{age > 0 ? ` · faz ${age} anos` : ''}</span></span>
                        <span className="text-[11px] text-[var(--kaxxa-muted)] shrink-0">{relativeDays(next.start, today)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="kaxxa-card p-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Ideias e projetos sem data</h2>
              <button type="button" onClick={() => openNew(undefined, 'IDEIA')} className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]" aria-label="Nova ideia"><Plus size={14} /></button>
            </div>
            {undated.length === 0 ? (
              <p className="text-xs text-[var(--kaxxa-muted)] py-2">Guarde aqui ideias e projetos que ainda não têm data.</p>
            ) : (
              <ul className="space-y-0.5">
                {undated.map(event => {
                  const meta = TYPES[event.type];
                  return (
                    <li key={event.id} className="flex items-center gap-2 group">
                      <button type="button" onClick={() => toggleDone(event)} aria-label={event.done ? 'Reabrir' : 'Marcar como feito'} className="w-4 h-4 rounded border shrink-0 flex items-center justify-center" style={{ borderColor: meta.color, background: event.done ? meta.color : 'transparent' }}>{event.done && <Check size={10} className="text-white" strokeWidth={3} />}</button>
                      <button type="button" onClick={() => openEdit(event)} className={`flex-1 text-left text-xs py-1.5 truncate ${event.done ? 'line-through text-[var(--kaxxa-muted)]' : 'text-[var(--kaxxa-ink)]'}`}>{event.title}</button>
                      <span className="text-[10px] text-[var(--kaxxa-muted)]">{meta.label}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {draft && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 backdrop-blur-[2px] p-3" onClick={() => setDraft(null)}>
          <form onSubmit={saveDraft} onClick={e => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)] flex items-center gap-2"><CalendarDays size={15} className="kaxxa-accent-text" />{draft.id ? 'Editar evento' : 'Novo evento'}</h3>
              <button type="button" onClick={() => setDraft(null)} className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]" aria-label="Fechar"><X size={15} /></button>
            </div>

            <input autoFocus value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder="Ex.: Aniversário da Ana, Férias em Floripa, Exame de sangue" className={`${inputCls} h-10 text-sm`} />

            <div className="flex flex-wrap gap-1.5">
              {TYPE_KEYS.map(type => {
                const meta = TYPES[type];
                const Icon = meta.icon;
                const on = draft.type === type;
                return (
                  <button key={type} type="button" onClick={() => setDraft({ ...draft, type, recurrence: draft.id ? draft.recurrence : meta.recurrence })}
                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-[11px] border transition-colors ${on ? 'text-[var(--kaxxa-ink)] font-medium' : 'border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'}`}
                    style={on ? { borderColor: meta.color, background: `color-mix(in srgb, ${meta.color} 14%, transparent)` } : undefined}>
                    <Icon size={12} style={{ color: meta.color }} />{meta.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label><span className="block text-[11px] text-[var(--kaxxa-muted)] mb-1">{TYPES[draft.type].multiDay ? 'Início' : 'Data'} {draft.type === 'IDEIA' || draft.type === 'PROJETO' ? '(opcional)' : ''}</span><input type="date" value={draft.date || ''} onChange={e => setDraft({ ...draft, date: e.target.value || undefined })} className={inputCls} /></label>
              {TYPES[draft.type].multiDay
                ? <label><span className="block text-[11px] text-[var(--kaxxa-muted)] mb-1">Fim</span><input type="date" value={draft.endDate || ''} min={draft.date} onChange={e => setDraft({ ...draft, endDate: e.target.value || undefined })} className={inputCls} /></label>
                : <label><span className="block text-[11px] text-[var(--kaxxa-muted)] mb-1">Horário (opcional)</span><input type="time" value={draft.time || ''} onChange={e => setDraft({ ...draft, time: e.target.value || undefined })} className={inputCls} /></label>}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label><span className="block text-[11px] text-[var(--kaxxa-muted)] mb-1 flex items-center gap-1"><Repeat size={11} /> Repetir</span>
                <select value={draft.recurrence} disabled={!draft.date} onChange={e => setDraft({ ...draft, recurrence: e.target.value as CalendarRecurrence })} className={inputCls}>
                  {(Object.keys(RECURRENCE_LABEL) as CalendarRecurrence[]).map(r => <option key={r} value={r}>{RECURRENCE_LABEL[r]}</option>)}
                </select>
              </label>
              <label><span className="block text-[11px] text-[var(--kaxxa-muted)] mb-1">Custo previsto (opcional)</span><input type="text" inputMode="decimal" value={budgetText} onChange={e => setBudgetText(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="R$ 0,00" className={`${inputCls} tabular-nums`} /></label>
            </div>
            {draft.type === 'ANIVERSARIO' && <p className="text-[11px] text-[var(--kaxxa-muted)] -mt-1">Use o ano de nascimento na data para ver a idade que a pessoa vai fazer.</p>}

            <textarea value={draft.notes || ''} onChange={e => setDraft({ ...draft, notes: e.target.value })} rows={2} placeholder="Anotações (presente, local, documentos, ideias…)" className={`${inputCls} h-auto py-2 resize-none`} />

            <div className="flex items-center gap-2 pt-1">
              {draft.id && <button type="button" onClick={removeDraft} className="h-9 px-3 rounded-lg text-xs text-rose-500 hover:bg-rose-500/8 inline-flex items-center gap-1.5"><Trash2 size={13} /> Excluir</button>}
              <button type="button" onClick={() => setDraft(null)} className="ml-auto h-9 px-3 rounded-lg text-xs text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]">Cancelar</button>
              <button type="submit" disabled={!draft.title.trim()} className="h-9 px-4 rounded-lg kaxxa-btn-primary text-xs font-semibold disabled:opacity-50">Salvar</button>
            </div>
          </form>
        </div>
      )}

      {status && <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[var(--kaxxa-dark)] text-white text-xs shadow-xl">{status}</div>}
    </div>
  );
}
