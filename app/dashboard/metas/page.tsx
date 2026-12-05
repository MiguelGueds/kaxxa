'use client';

import { useState, useMemo, useEffect } from 'react';
import {
  Target,
  Plus,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Pencil,
  Trash2,
  Calendar,
} from 'lucide-react';
import { PortalModal } from '@/app/components/PortalModal';
import { habitsService, HabitGoal, HabitCheckStatus } from '@/lib/services/habits';
import { generateUuid } from '@/lib/utils/uuid';

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentStreak(checkIns: HabitGoal['checkIns'], todayIso: string): number {
  const wins = new Set(checkIns.filter(check => (check.status || 'WON') === 'WON').map(check => check.date));
  let cursor = new Date(`${todayIso}T12:00:00`);
  if (!wins.has(todayIso)) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (wins.has(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`)) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export default function MetasPage() {
  const [habits, setHabits] = useState<HabitGoal[]>(() => {
    if (typeof window === 'undefined') return [];
    return habitsService.getCachedHabits();
  });

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);

  // Modal Criar / Editar Meta (apenas Título + Descrição)
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<HabitGoal | null>(null);
  const [goalName, setGoalName] = useState('');
  const [goalDescription, setGoalDescription] = useState('');

  // Modal Check-in (Venci / Perdi + Comentário)
  const [checkModalTarget, setCheckModalTarget] = useState<{ habit: HabitGoal; dateIso: string } | null>(null);
  const [checkStatus, setCheckStatus] = useState<HabitCheckStatus>('WON');
  const [checkComment, setCheckComment] = useState('');
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    habitsService.getHabits().then(list => {
      if (active) setHabits(list);
    });
    const onRefresh = () => {
      habitsService.getHabits().then(list => {
        if (active) setHabits(list);
      });
    };
    window.addEventListener('kaxxa_refresh_data', onRefresh);
    const params = new URLSearchParams(window.location.search);
    if (params.get('novo') === '1') {
      setEditingGoal(null);
      setGoalName('');
      setGoalDescription('');
      setIsGoalModalOpen(true);
      window.history.replaceState({}, '', window.location.pathname);
    }
    const onQuickCreate = (e: Event) => {
      if ((e as CustomEvent<string>).detail === '/dashboard/metas') {
        setEditingGoal(null);
        setGoalName('');
        setGoalDescription('');
        setIsGoalModalOpen(true);
      }
    };
    window.addEventListener('kaxxa_quick_create', onQuickCreate);
    return () => {
      active = false;
      window.removeEventListener('kaxxa_refresh_data', onRefresh);
      window.removeEventListener('kaxxa_quick_create', onQuickCreate);
    };
  }, []);

  const monthKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
  const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
  const todayIso = getTodayIso();

  const shiftMonth = (delta: number) => {
    const d = new Date(selectedYear, selectedMonth - 1 + delta, 1);
    setSelectedYear(d.getFullYear());
    setSelectedMonth(d.getMonth() + 1);
  };

  const persist = async (next: HabitGoal[]) => {
    setHabits(next);
    setSaving(true);
    try {
      await habitsService.saveHabits(next);
    } finally {
      setSaving(false);
    }
  };

  const openNewGoal = () => {
    setEditingGoal(null);
    setGoalName('');
    setGoalDescription('');
    setIsGoalModalOpen(true);
  };

  const openEditGoal = (h: HabitGoal) => {
    setEditingGoal(h);
    setGoalName(h.name);
    setGoalDescription(h.description || '');
    setIsGoalModalOpen(true);
  };

  const handleSaveGoal = async () => {
    const cleanName = goalName.trim();
    if (!cleanName) return;

    if (editingGoal) {
      const next = habits.map(h =>
        h.id === editingGoal.id
          ? { ...h, name: cleanName, description: goalDescription.trim() || undefined }
          : h
      );
      await persist(next);
    } else {
      const newHabit: HabitGoal = {
        id: generateUuid(),
        name: cleanName,
        description: goalDescription.trim() || undefined,
        checkIns: [],
        createdAt: new Date().toISOString(),
      };
      await persist([newHabit, ...habits]);
    }
    setIsGoalModalOpen(false);
    setEditingGoal(null);
  };

  const handleDeleteGoal = async (id: string) => {
    await persist(habits.filter(h => h.id !== id));
  };

  const openCheckInModal = (habit: HabitGoal, dateIso: string) => {
    const existing = habit.checkIns.find(c => c.date === dateIso);
    setCheckModalTarget({ habit, dateIso });
    setCheckStatus(existing?.status === 'LOST' ? 'LOST' : 'WON');
    setCheckComment(existing?.comment || '');
  };

  const handleQuickMarkToday = async (habit: HabitGoal, status: HabitCheckStatus) => {
    const existing = habit.checkIns.find(c => c.date === todayIso);
    if (existing && (existing.status || 'WON') === status) {
      // Clicar novamente no mesmo status desmarca o dia
      await persist(
        habits.map(h => (h.id === habit.id ? { ...h, checkIns: h.checkIns.filter(c => c.date !== todayIso) } : h))
      );
      return;
    }
    const next = habits.map(h => {
      if (h.id !== habit.id) return h;
      const others = h.checkIns.filter(c => c.date !== todayIso);
      return {
        ...h,
        checkIns: [{ date: todayIso, status, comment: existing?.comment, createdAt: Date.now() }, ...others].sort(
          (a, b) => b.date.localeCompare(a.date)
        ),
      };
    });
    await persist(next);
  };

  const handleToggleCheckIn = async (habit: HabitGoal, dateIso: string) => {
    const existing = habit.checkIns.find(check => check.date === dateIso);
    const next = habits.map(item => {
      if (item.id !== habit.id) return item;
      if (existing && (existing.status || 'WON') === 'WON') {
        return { ...item, checkIns: item.checkIns.filter(check => check.date !== dateIso) };
      }
      const others = item.checkIns.filter(check => check.date !== dateIso);
      return {
        ...item,
        checkIns: [{ date: dateIso, status: 'WON' as const, comment: existing?.comment, createdAt: Date.now() }, ...others].sort((a, b) => b.date.localeCompare(a.date)),
      };
    });
    await persist(next);
  };

  const handleConfirmCheckIn = async () => {
    if (!checkModalTarget) return;
    const { habit, dateIso } = checkModalTarget;
    const cleanComment = checkComment.trim() || undefined;
    const next = habits.map(h => {
      if (h.id !== habit.id) return h;
      const others = h.checkIns.filter(c => c.date !== dateIso);
      return {
        ...h,
        checkIns: [{ date: dateIso, status: checkStatus, comment: cleanComment, createdAt: Date.now() }, ...others].sort(
          (a, b) => b.date.localeCompare(a.date)
        ),
      };
    });
    await persist(next);
    setCheckModalTarget(null);
    setCheckComment('');
  };

  const handleRemoveCheckIn = async (habitId: string, dateIso: string) => {
    await persist(
      habits.map(h => (h.id === habitId ? { ...h, checkIns: h.checkIns.filter(c => c.date !== dateIso) } : h))
    );
    setCheckModalTarget(null);
  };

  // Estatísticas globais do mês
  const stats = useMemo(() => {
    let won = 0;
    let lost = 0;
    let wonToday = 0;

    for (const h of habits) {
      const monthChecks = h.checkIns.filter(c => c.date.startsWith(monthKey));
      for (const c of monthChecks) {
        if ((c.status || 'WON') === 'LOST') lost++;
        else won++;
      }
      const todayCheck = h.checkIns.find(c => c.date === todayIso);
      if (todayCheck && (todayCheck.status || 'WON') === 'WON') wonToday++;
    }

    const total = won + lost;
    const winRate = total > 0 ? Math.round((won / total) * 100) : 0;
    return { won, lost, total, winRate, wonToday };
  }, [habits, monthKey, todayIso]);

  // Gráficos: vitórias/derrotas por dia do mês e aproveitamento de cada meta
  const dailyChecks = useMemo(() => {
    const days = new Date(selectedYear, selectedMonth, 0).getDate();
    const arr = Array.from({ length: days }, (_, i) => ({ day: i + 1, won: 0, lost: 0 }));
    for (const h of habits) {
      for (const c of h.checkIns) {
        if (!c.date.startsWith(monthKey)) continue;
        const d = parseInt(c.date.slice(8, 10), 10);
        if (!arr[d - 1]) continue;
        if ((c.status || 'WON') === 'LOST') arr[d - 1].lost++;
        else arr[d - 1].won++;
      }
    }
    return arr;
  }, [habits, monthKey, selectedYear, selectedMonth]);
  const dailyPeak = Math.max(1, habits.length, ...dailyChecks.map(d => d.won + d.lost));

  const habitRates = useMemo(() => habits.map(h => {
    const checks = h.checkIns.filter(c => c.date.startsWith(monthKey));
    const won = checks.filter(c => (c.status || 'WON') !== 'LOST').length;
    const lost = checks.length - won;
    return { id: h.id, name: h.name, won, lost, rate: checks.length ? Math.round((won / checks.length) * 100) : 0 };
  }).sort((a, b) => b.won - a.won), [habits, monthKey]);

  return (
    <div className="space-y-3.5 pb-8">
      {/* Barra compacta Base 01 v3 */}
      <header className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-[var(--kaxxa-muted)]">
          Toque em um dia para marcar ou desfazer uma vitória. Use os botões para registrar hoje e adicione notas quando precisar.
        </p>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-0.5 h-[32px] px-1 rounded-[10px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)]">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="w-6 h-6 rounded-[7px] flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="text-xs font-medium text-[var(--kaxxa-ink)] px-2 min-w-[112px] text-center tabular-nums">
              {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="w-6 h-6 rounded-[7px] flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]"
            >
              <ChevronRight size={14} />
            </button>
          </div>

          <button
            type="button"
            onClick={openNewGoal}
            className="inline-flex items-center gap-1.5 px-3.5 h-[32px] rounded-[10px] text-xs font-medium kaxxa-btn-primary"
          >
            <Plus size={13} strokeWidth={2.2} />
            <span>Nova meta</span>
          </button>
          {saving && <span className="text-[10px] text-[var(--kaxxa-muted)]" role="status">Salvando…</span>}
        </div>
      </header>

      {habits.length > 0 && (
        <div className="kx-analytics">
          <section className="ov-sec">
            <header className="ov-head">
              <h2>Vitórias por dia</h2>
              <span>{stats.won} vitórias e {stats.lost} derrotas em {MONTH_NAMES[selectedMonth - 1].toLowerCase()}</span>
            </header>
            <div className="kx-days" role="img" aria-label="Vitórias e derrotas por dia do mês">
              {dailyChecks.map(d => (
                <div key={d.day} className="kx-days-col" title={`Dia ${d.day}: ${d.won} vitórias, ${d.lost} derrotas`}>
                  <div className="kx-days-bar">
                    <i style={{ height: `${(d.lost / dailyPeak) * 100}%`, background: 'var(--kx-danger)', opacity: 0.75 }} />
                    <i style={{ height: `${(d.won / dailyPeak) * 100}%`, background: 'var(--kaxxa-accent)' }} />
                  </div>
                  <span>{d.day === 1 || d.day % 5 === 0 ? d.day : ''}</span>
                </div>
              ))}
            </div>
            <div className="ov-legend">
              <span><i className="ov-sw" style={{ background: 'var(--kaxxa-accent)' }} />Vitória</span>
              <span><i className="ov-sw" style={{ background: 'var(--kx-danger)', opacity: 0.75 }} />Derrota</span>
            </div>
          </section>
          <section className="ov-sec">
            <header className="ov-head"><h2>Aproveitamento por meta</h2><span>{stats.winRate}% no mês</span></header>
            <ul className="kx-bars">
              {habitRates.map(h => (
                <li key={h.id}>
                  <div className="kx-bars-row"><span className="truncate">{h.name}</span><b className="tabular-nums">{h.rate}%</b></div>
                  <div className="kx-bars-track"><i style={{ width: `${h.rate}%`, background: h.rate >= 70 ? 'var(--kaxxa-accent)' : h.rate >= 40 ? 'var(--kx-warn)' : 'var(--kx-danger)' }} /></div>
                  <small>{h.won} vitórias · {h.lost} derrotas</small>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {/* Card Base 01 v3 com Régua Integrada de 4 KPIs */}
      <section className="kaxxa-card p-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[var(--kaxxa-border)] border border-[var(--kaxxa-border)] rounded-[13px] overflow-hidden">
          <div className="bg-[var(--kaxxa-surface-muted)] px-4 py-3 flex flex-col gap-0.5">
            <span className="text-[11px] text-[var(--kaxxa-muted)]">Aproveitamento</span>
            <span className="text-2xl font-light text-[var(--kaxxa-ink)] tabular-nums">
              {stats.winRate}%
            </span>
            <span className="text-[10.5px] kaxxa-accent-text">Taxa de vitórias no mês</span>
          </div>

          <div className="bg-[var(--kaxxa-surface-muted)] px-4 py-3 flex flex-col gap-0.5">
            <span className="text-[11px] text-[var(--kaxxa-muted)]">Venci</span>
            <span className="text-2xl font-light text-[#10B981] tabular-nums">
              {stats.won}
            </span>
            <span className="text-[10.5px] text-[var(--kaxxa-muted)]">Dias cumpridos</span>
          </div>

          <div className="bg-[var(--kaxxa-surface-muted)] px-4 py-3 flex flex-col gap-0.5">
            <span className="text-[11px] text-[var(--kaxxa-muted)]">Perdi</span>
            <span className="text-2xl font-light text-rose-500 tabular-nums">
              {stats.lost}
            </span>
            <span className="text-[10.5px] text-[var(--kaxxa-muted)]">Dias perdidos</span>
          </div>

          <div className="bg-[var(--kaxxa-surface-muted)] px-4 py-3 flex flex-col gap-0.5">
            <span className="text-[11px] text-[var(--kaxxa-muted)]">Hoje</span>
            <span className="text-2xl font-light text-[var(--kaxxa-ink)] tabular-nums">
              {stats.wonToday}/{habits.length}
            </span>
            <span className="text-[10.5px] text-[var(--kaxxa-muted)]">Vitórias de hoje</span>
          </div>
        </div>
      </section>

      {/* Lista de Metas / Hábitos */}
      {habits.length === 0 ? (
        <div className="kaxxa-card p-10 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[var(--kaxxa-surface-muted)] flex items-center justify-center mx-auto text-[var(--kaxxa-accent)]">
            <Target size={20} strokeWidth={1.6} />
          </div>
          <div>
            <h3 className="text-sm font-medium text-[var(--kaxxa-ink)]">Nenhuma meta cadastrada</h3>
            <p className="text-xs text-[var(--kaxxa-muted)] mt-1 max-w-sm mx-auto">
              Crie seus hábitos (ex.: Academia, Caminhada, Sem açúcar) e marque cada dia como <strong>Venci</strong> ou <strong>Perdi</strong> com comentários.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewGoal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium kaxxa-btn-primary"
          >
            <Plus size={13} />
            <span>Criar primeira meta</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {habits.map(habit => {
            const monthChecks = habit.checkIns.filter(c => c.date.startsWith(monthKey));
            const checkMap = new Map(monthChecks.map(c => [c.date, c]));
            const wonCount = monthChecks.filter(c => (c.status || 'WON') === 'WON').length;
            const lostCount = monthChecks.filter(c => c.status === 'LOST').length;
            const markedCount = wonCount + lostCount;
            const winPct = markedCount > 0 ? Math.round((wonCount / markedCount) * 100) : 0;
            const lostPct = markedCount > 0 ? 100 - winPct : 0;
            const todayCheck = habit.checkIns.find(c => c.date === todayIso);
            const todayStatus = todayCheck ? todayCheck.status || 'WON' : null;
            const notesCount = monthChecks.filter(c => c.comment).length;
            const showNotes = Boolean(expandedNotes[habit.id]);

            return (
              <div key={habit.id} className="kaxxa-card p-5 space-y-4">
                {/* Topo: Título + Descrição + Botões Venci / Perdi Hoje */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-[15px] font-medium text-[var(--kaxxa-ink)] truncate">{habit.name}</h3>
                      <span className="px-2 py-0.5 rounded-full kaxxa-accent-bg-soft kaxxa-accent-text text-[10px] font-semibold tabular-nums">{getCurrentStreak(habit.checkIns, todayIso)} dias seguidos</span>
                    </div>
                    {habit.description && (
                      <p className="text-xs text-[var(--kaxxa-muted)] mt-0.5 line-clamp-2">{habit.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleQuickMarkToday(habit, 'WON')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                        todayStatus === 'WON'
                          ? 'bg-[#0F6E4A] dark:bg-[#10B981] text-white'
                          : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] hover:text-[#10B981]'
                      }`}
                    >
                      <Check size={11} />
                      <span>Venci</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickMarkToday(habit, 'LOST')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                        todayStatus === 'LOST'
                          ? 'bg-rose-600 text-white'
                          : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] hover:text-rose-500'
                      }`}
                    >
                      <X size={11} />
                      <span>Perdi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditGoal(habit)}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]"
                      title="Editar"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteGoal(habit.id)}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10"
                      title="Excluir"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* Barra dupla: Verde (Venci) vs Vermelho (Perdi) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px] tabular-nums">
                    <div className="flex items-center gap-3">
                      <span className="kaxxa-accent-text font-medium">{wonCount} venci</span>
                      <span className="text-rose-500 font-medium">{lostCount} perdi</span>
                    </div>
                    <span className="font-medium text-[var(--kaxxa-ink)]">
                      {markedCount > 0 ? `${winPct}% aproveitamento` : 'Sem registros no mês'}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden flex">
                    {wonCount > 0 && (
                      <div
                        className="h-full bg-[#0F6E4A] dark:bg-[#10B981] transition-all duration-300"
                        style={{ width: `${winPct}%` }}
                      />
                    )}
                    {lostCount > 0 && (
                      <div
                        className="h-full bg-rose-500 transition-all duration-300"
                        style={{ width: `${lostPct}%` }}
                      />
                    )}
                  </div>
                </div>

                {/* Grade mensal de dias (Verde = Venci, Vermelho = Perdi, Clique = Editar/Comentar) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10.5px] text-[var(--kaxxa-muted)] flex items-center gap-1">
                      <Calendar size={10.5} />
                      Toque para marcar Venci · duplo clique para registrar perda ou nota
                    </span>
                    {notesCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandedNotes(prev => ({ ...prev, [habit.id]: !prev[habit.id] }))}
                        className="text-[10.5px] font-medium kaxxa-accent-text hover:underline inline-flex items-center gap-1"
                      >
                        <MessageSquare size={10.5} />
                        {showNotes ? 'Ocultar notas' : `${notesCount} ${notesCount === 1 ? 'nota' : 'notas'}`}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-10 sm:grid-cols-11 gap-1">
                    {Array.from({ length: daysInMonth }, (_, idx) => {
                      const day = idx + 1;
                      const dateIso = `${monthKey}-${String(day).padStart(2, '0')}`;
                      const check = checkMap.get(dateIso);
                      const status = check ? check.status || 'WON' : null;
                      const isToday = dateIso === todayIso;

                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => handleToggleCheckIn(habit, dateIso)}
                          onDoubleClick={() => openCheckInModal(habit, dateIso)}
                          title={
                            status === 'WON'
                              ? `${day}/${selectedMonth}: Venci${check?.comment ? ` — ${check.comment}` : ''}`
                              : status === 'LOST'
                                ? `${day}/${selectedMonth}: Perdi${check?.comment ? ` — ${check.comment}` : ''}`
                                : `Marcar dia ${day}/${selectedMonth}`
                          }
                          className={`relative h-7 rounded-lg text-[10.5px] font-medium tabular-nums flex items-center justify-center transition-colors ${
                            status === 'WON'
                              ? 'bg-[#0F6E4A] dark:bg-[#10B981] text-white'
                              : status === 'LOST'
                                ? 'bg-rose-600 text-white'
                                : isToday
                                  ? 'bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-ink)] text-[var(--kaxxa-ink)]'
                                  : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                          }`}
                        >
                          {day}
                          {check?.comment && (
                            <span className="absolute top-0.5 right-0.5 w-1 h-1 rounded-full bg-white" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Comentários / Notas do mês */}
                {showNotes && notesCount > 0 && (
                  <div className="pt-2.5 border-t border-[var(--kaxxa-border)] space-y-1.5 max-h-36 overflow-y-auto custom-scrollbar">
                    {monthChecks
                      .filter(c => c.comment)
                      .map(c => (
                        <div
                          key={c.date}
                          onClick={() => openCheckInModal(habit, c.date)}
                          className="flex items-start justify-between gap-2 text-xs py-1 px-2 rounded-lg hover:bg-[var(--kaxxa-surface-muted)] cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                c.status === 'LOST' ? 'bg-rose-500' : 'bg-[#10B981]'
                              }`}
                            />
                            <span className="text-[var(--kaxxa-muted)] tabular-nums">
                              {c.date.split('-').reverse().slice(0, 2).join('/')}
                            </span>
                          </div>
                          <span className="text-[var(--kaxxa-ink)] flex-1">{c.comment}</span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL 1: CRIAR / EDITAR META (APENAS TÍTULO E DESCRIÇÃO) */}
      {isGoalModalOpen && (
        <PortalModal>
          <div
            className="fixed inset-0 z-[99999] bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setIsGoalModalOpen(false)}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] overflow-hidden shadow-2xl"
            >
              <div className="px-5 py-3.5 border-b border-[var(--kaxxa-border)] flex items-center justify-between">
                <h2 className="text-sm font-medium text-[var(--kaxxa-ink)]">
                  {editingGoal ? 'Editar meta' : 'Nova meta de hábito'}
                </h2>
                <button
                  type="button"
                  onClick={() => setIsGoalModalOpen(false)}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="p-5 space-y-3.5">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--kaxxa-muted)] mb-1">
                    Título da meta
                  </label>
                  <input
                    type="text"
                    value={goalName}
                    onChange={e => setGoalName(e.target.value)}
                    placeholder="Ex: Academia, Caminhada, Ler 20 páginas..."
                    className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--kaxxa-muted)] mb-1">
                    Descrição (opcional)
                  </label>
                  <textarea
                    rows={3}
                    value={goalDescription}
                    onChange={e => setGoalDescription(e.target.value)}
                    placeholder="Ex: Treinar pelo menos 45 minutos ou caminhar 5km..."
                    className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] resize-none"
                  />
                </div>
              </div>

              <div className="px-5 py-3 border-t border-[var(--kaxxa-border)] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsGoalModalOpen(false)}
                  className="px-4 py-1.5 rounded-full text-xs text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveGoal}
                  className="px-4 py-1.5 rounded-full text-xs font-medium kaxxa-btn-primary"
                >
                  {editingGoal ? 'Salvar' : 'Criar meta'}
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {/* MODAL 2: MARCAR VENCI / PERDI + COMENTÁRIO */}
      {checkModalTarget && (() => {
        const { habit, dateIso } = checkModalTarget;
        const alreadyChecked = habit.checkIns.some(c => c.date === dateIso);
        const brDate = dateIso.split('-').reverse().join('/');
        return (
          <PortalModal>
            <div
              className="fixed inset-0 z-[99999] bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-4"
              onClick={() => setCheckModalTarget(null)}
            >
              <div
                onClick={e => e.stopPropagation()}
                className="w-full max-w-sm rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] overflow-hidden shadow-2xl"
              >
                <div className="px-5 py-3.5 border-b border-[var(--kaxxa-border)] flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-medium text-[var(--kaxxa-ink)]">{habit.name}</h2>
                    <p className="text-[11px] text-[var(--kaxxa-muted)]">Dia {brDate}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCheckModalTarget(null)}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                  >
                    <X size={15} />
                  </button>
                </div>

                <div className="p-5 space-y-3.5">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCheckStatus('WON')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 border transition-colors ${
                        checkStatus === 'WON'
                          ? 'bg-[#0F6E4A] dark:bg-[#10B981] border-transparent text-white'
                          : 'bg-[var(--kaxxa-surface-muted)] border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                      }`}
                    >
                      <Check size={14} />
                      <span>Venci</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCheckStatus('LOST')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 border transition-colors ${
                        checkStatus === 'LOST'
                          ? 'bg-rose-600 border-transparent text-white'
                          : 'bg-[var(--kaxxa-surface-muted)] border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] hover:text-rose-500'
                      }`}
                    >
                      <X size={14} />
                      <span>Perdi</span>
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--kaxxa-muted)] mb-1">
                      Comentário (opcional)
                    </label>
                    <textarea
                      rows={3}
                      value={checkComment}
                      onChange={e => setCheckComment(e.target.value)}
                      placeholder="Ex: Treino de perna 50min, ou motivo de ter perdido..."
                      className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] resize-none"
                    />
                  </div>
                </div>

                <div className="px-5 py-3 border-t border-[var(--kaxxa-border)] flex items-center justify-between gap-2">
                  {alreadyChecked ? (
                    <button
                      type="button"
                      onClick={() => handleRemoveCheckIn(habit.id, dateIso)}
                      className="px-3 py-1.5 rounded-full text-xs text-[var(--kaxxa-muted)] hover:text-rose-500 font-medium"
                    >
                      Limpar dia
                    </button>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCheckModalTarget(null)}
                      className="px-3 py-1.5 rounded-full text-xs text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmCheckIn}
                      className={`px-4 py-1.5 rounded-full text-xs font-medium text-white ${
                        checkStatus === 'LOST' ? 'bg-rose-600 hover:bg-rose-700' : 'kaxxa-btn-primary'
                      }`}
                    >
                      Salvar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </PortalModal>
        );
      })()}
    </div>
  );
}
