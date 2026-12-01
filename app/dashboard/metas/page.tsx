'use client';

import { useState, useMemo, useEffect } from 'react';
import {
  Target,
  Plus,
  Check,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Pencil,
  Trash2,
  X,
  Dumbbell,
  HeartPulse,
  Wallet,
  BookOpen,
  Sparkles,
  CheckCheck,
  Calendar,
} from 'lucide-react';
import { PortalModal } from '@/app/components/PortalModal';
import { habitsService, HabitGoal, HabitCategory } from '@/lib/services/habits';
import { generateUuid } from '@/lib/utils/uuid';

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const CATEGORY_META: Record<HabitCategory, { label: string; icon: any }> = {
  TREINO: { label: 'Treino / Esporte', icon: Dumbbell },
  SAUDE: { label: 'Saúde / Bem-estar', icon: HeartPulse },
  FINANCAS: { label: 'Finanças', icon: Wallet },
  ESTUDOS: { label: 'Estudos / Leitura', icon: BookOpen },
  ROTINA: { label: 'Rotina diária', icon: Sparkles },
  OUTRO: { label: 'Pessoal', icon: Target },
};

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function MetasPage() {
  const [habits, setHabits] = useState<HabitGoal[]>(() => {
    if (typeof window === 'undefined') return [];
    return habitsService.getCachedHabits();
  });

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1); // 1..12

  // Modal Criar / Editar Meta
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<HabitGoal | null>(null);
  const [goalName, setGoalName] = useState('');
  const [goalCategory, setGoalCategory] = useState<HabitCategory>('TREINO');
  const [goalTarget, setGoalTarget] = useState('20');

  // Modal Check-in com Comentário
  const [checkModalTarget, setCheckModalTarget] = useState<{ habit: HabitGoal; dateIso: string } | null>(null);
  const [checkComment, setCheckComment] = useState('');
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});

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
    return () => {
      active = false;
      window.removeEventListener('kaxxa_refresh_data', onRefresh);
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
    await habitsService.saveHabits(next);
  };

  const openNewGoal = () => {
    setEditingGoal(null);
    setGoalName('');
    setGoalCategory('TREINO');
    setGoalTarget('20');
    setIsGoalModalOpen(true);
  };

  const openEditGoal = (h: HabitGoal) => {
    setEditingGoal(h);
    setGoalName(h.name);
    setGoalCategory(h.category);
    setGoalTarget(String(h.monthlyTarget));
    setIsGoalModalOpen(true);
  };

  const handleSaveGoal = async () => {
    const cleanName = goalName.trim();
    const target = Math.max(1, Math.min(31, parseInt(goalTarget, 10) || 1));
    if (!cleanName) return;

    if (editingGoal) {
      const next = habits.map(h =>
        h.id === editingGoal.id
          ? { ...h, name: cleanName, category: goalCategory, monthlyTarget: target }
          : h
      );
      await persist(next);
    } else {
      const newHabit: HabitGoal = {
        id: generateUuid(),
        name: cleanName,
        category: goalCategory,
        monthlyTarget: target,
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
    setCheckComment(existing?.comment || '');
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
        checkIns: [{ date: dateIso, comment: cleanComment, createdAt: Date.now() }, ...others].sort((a, b) =>
          b.date.localeCompare(a.date)
        ),
      };
    });
    await persist(next);
    setCheckModalTarget(null);
    setCheckComment('');
  };

  const handleRemoveCheckIn = async (habitId: string, dateIso: string) => {
    const next = habits.map(h =>
      h.id === habitId ? { ...h, checkIns: h.checkIns.filter(c => c.date !== dateIso) } : h
    );
    await persist(next);
    setCheckModalTarget(null);
  };

  const handleQuickToggleToday = async (habit: HabitGoal) => {
    const hasToday = habit.checkIns.some(c => c.date === todayIso);
    if (hasToday) {
      await handleRemoveCheckIn(habit.id, todayIso);
    } else {
      const next = habits.map(h =>
        h.id === habit.id
          ? {
              ...h,
              checkIns: [{ date: todayIso, createdAt: Date.now() }, ...h.checkIns].sort((a, b) =>
                b.date.localeCompare(a.date)
              ),
            }
          : h
      );
      await persist(next);
    }
  };

  // KPIs do mês selecionado
  const stats = useMemo(() => {
    if (habits.length === 0) {
      return { avgPct: 0, completedCount: 0, totalChecks: 0, doneToday: 0 };
    }
    let pctSum = 0;
    let completedCount = 0;
    let totalChecks = 0;
    let doneToday = 0;

    for (const h of habits) {
      const monthChecks = h.checkIns.filter(c => c.date.startsWith(monthKey));
      const count = monthChecks.length;
      const pct = Math.min(100, (count / Math.max(1, h.monthlyTarget)) * 100);
      pctSum += pct;
      if (count >= h.monthlyTarget) completedCount++;
      totalChecks += count;
      if (h.checkIns.some(c => c.date === todayIso)) doneToday++;
    }

    return {
      avgPct: Math.round(pctSum / habits.length),
      completedCount,
      totalChecks,
      doneToday,
    };
  }, [habits, monthKey, todayIso]);

  return (
    <div className="space-y-6 pb-8">
      {/* Cabeçalho minimalista */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pt-2">
        <div>
          <span className="block w-6 h-[2px] rounded-full bg-[var(--kaxxa-accent)] mb-2.5" />
          <h1 className="text-3xl sm:text-[34px] font-normal tracking-[-0.025em] text-[var(--kaxxa-ink)] leading-tight">
            Metas &amp; Hábitos
          </h1>
          <p className="mt-1 text-xs sm:text-[13px] text-[var(--kaxxa-muted)]">
            Controle mensal de disciplina com check-ins diários e comentários
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Seletor de Mês */}
          <div className="inline-flex items-center gap-1 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] px-2 py-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="text-xs font-medium text-[var(--kaxxa-ink)] px-2 min-w-[116px] text-center">
              {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]"
            >
              <ChevronRight size={14} />
            </button>
          </div>

          <button
            type="button"
            onClick={openNewGoal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium kaxxa-btn-primary"
          >
            <Plus size={14} />
            <span>Nova meta</span>
          </button>
        </div>
      </header>

      {/* Faixa minimalista de 4 KPIs (Preto & Branco + Verde complemento) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-y-4 lg:gap-y-0 lg:divide-x divide-[var(--kaxxa-border)] py-3 border-y border-[var(--kaxxa-border)]">
        <div className="lg:pr-6">
          <span className="text-[11.5px] text-[var(--kaxxa-muted)] block">Meta mensal atingida</span>
          <span className="mt-0.5 text-2xl font-normal text-[var(--kaxxa-ink)] tabular-nums block">
            {stats.avgPct}%
          </span>
          <span className="text-[11px] kaxxa-accent-text block mt-0.5">Média das suas metas</span>
        </div>

        <div className="lg:px-6">
          <span className="text-[11.5px] text-[var(--kaxxa-muted)] block">Metas batidas</span>
          <span className="mt-0.5 text-2xl font-normal text-[var(--kaxxa-ink)] tabular-nums block">
            {stats.completedCount}/{habits.length}
          </span>
          <span className="text-[11px] text-[var(--kaxxa-muted)] block mt-0.5">100% cumpridas no mês</span>
        </div>

        <div className="lg:px-6">
          <span className="text-[11.5px] text-[var(--kaxxa-muted)] block">Check-ins no mês</span>
          <span className="mt-0.5 text-2xl font-normal text-[var(--kaxxa-ink)] tabular-nums block">
            {stats.totalChecks}
          </span>
          <span className="text-[11px] text-[var(--kaxxa-muted)] block mt-0.5">Registros em {MONTH_NAMES[selectedMonth - 1]}</span>
        </div>

        <div className="lg:pl-6">
          <span className="text-[11.5px] text-[var(--kaxxa-muted)] block">Concluídas hoje</span>
          <span className="mt-0.5 text-2xl font-normal text-[var(--kaxxa-ink)] tabular-nums block">
            {stats.doneToday}/{habits.length}
          </span>
          <span className="text-[11px] text-[var(--kaxxa-muted)] block mt-0.5">Progresso do dia</span>
        </div>
      </section>

      {/* Lista de Metas / Hábitos */}
      {habits.length === 0 ? (
        <div className="kaxxa-card p-10 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[var(--kaxxa-surface-muted)] flex items-center justify-center mx-auto text-[var(--kaxxa-accent)]">
            <Target size={20} />
          </div>
          <div>
            <h3 className="text-sm font-medium text-[var(--kaxxa-ink)]">Nenhuma meta cadastrada ainda</h3>
            <p className="text-xs text-[var(--kaxxa-muted)] mt-1 max-w-sm mx-auto">
              Crie metas como Academia (20x/mês), Caminhada (15x/mês) ou Leitura e marque seus check-ins diários com comentários.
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
            const count = monthChecks.length;
            const pct = Math.min(100, Math.round((count / Math.max(1, habit.monthlyTarget)) * 100));
            const isGoalMet = count >= habit.monthlyTarget;
            const doneToday = habit.checkIns.some(c => c.date === todayIso);
            const commentsCount = monthChecks.filter(c => c.comment).length;
            const CatIcon = CATEGORY_META[habit.category]?.icon || Target;
            const showComments = Boolean(expandedComments[habit.id]);

            return (
              <div key={habit.id} className="kaxxa-card p-5 space-y-4">
                {/* Topo da Meta */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[var(--kaxxa-surface-muted)] flex items-center justify-center text-[var(--kaxxa-accent)] shrink-0">
                      <CatIcon size={16} strokeWidth={1.7} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-medium text-[var(--kaxxa-ink)] truncate">{habit.name}</h3>
                      <span className="text-[11px] text-[var(--kaxxa-muted)] block">
                        {CATEGORY_META[habit.category]?.label} · Meta: {habit.monthlyTarget}x/mês
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleQuickToggleToday(habit)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-medium transition-colors ${
                        doneToday
                          ? 'bg-[#0F6E4A] dark:bg-[#10B981] text-white'
                          : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-accent-soft)] hover:text-[var(--kaxxa-accent)]'
                      }`}
                    >
                      <Check size={12} />
                      <span>{doneToday ? 'Feito hoje' : 'Marcar hoje'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditGoal(habit)}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]"
                      title="Editar meta"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteGoal(habit.id)}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10"
                      title="Excluir meta"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* Progresso */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-[var(--kaxxa-muted)]">
                      <strong className="text-[var(--kaxxa-ink)] font-medium">{count}</strong> de {habit.monthlyTarget} no mês
                    </span>
                    <span className={`font-medium ${isGoalMet ? 'kaxxa-accent-text' : 'text-[var(--kaxxa-ink)]'}`}>
                      {isGoalMet ? '✓ Meta batida · 100%' : `${pct}%`}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0F6E4A] dark:bg-[#10B981] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Grade compacta de dias do mês (clique em qualquer dia para marcar / comentar) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10.5px] text-[var(--kaxxa-muted)] flex items-center gap-1">
                      <Calendar size={10.5} />
                      Clique em um dia para marcar ou comentar
                    </span>
                    {commentsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandedComments(prev => ({ ...prev, [habit.id]: !prev[habit.id] }))}
                        className="text-[10.5px] font-medium kaxxa-accent-text hover:underline inline-flex items-center gap-1"
                      >
                        <MessageSquare size={10.5} />
                        {showComments ? 'Ocultar notas' : `${commentsCount} ${commentsCount === 1 ? 'nota' : 'notas'}`}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-10 sm:grid-cols-11 gap-1">
                    {Array.from({ length: daysInMonth }, (_, idx) => {
                      const day = idx + 1;
                      const dateIso = `${monthKey}-${String(day).padStart(2, '0')}`;
                      const check = checkMap.get(dateIso);
                      const isToday = dateIso === todayIso;

                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => openCheckInModal(habit, dateIso)}
                          title={
                            check
                              ? `${day}/${selectedMonth}: Feito${check.comment ? ` — ${check.comment}` : ''}`
                              : `Marcar dia ${day}/${selectedMonth}`
                          }
                          className={`relative h-7 rounded-lg text-[10.5px] font-medium tabular-nums flex items-center justify-center transition-colors ${
                            check
                              ? 'bg-[#0F6E4A] dark:bg-[#10B981] text-white'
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

                {/* Notas / Comentários do mês */}
                {showComments && commentsCount > 0 && (
                  <div className="pt-2.5 border-t border-[var(--kaxxa-border)] space-y-1.5 max-h-36 overflow-y-auto custom-scrollbar">
                    {monthChecks
                      .filter(c => c.comment)
                      .map(c => (
                        <div
                          key={c.date}
                          onClick={() => openCheckInModal(habit, c.date)}
                          className="flex items-start justify-between gap-2 text-xs py-1 px-2 rounded-lg hover:bg-[var(--kaxxa-surface-muted)] cursor-pointer"
                        >
                          <span className="text-[var(--kaxxa-muted)] tabular-nums shrink-0">
                            {c.date.split('-').reverse().slice(0, 2).join('/')}
                          </span>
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

      {/* MODAL 1: CRIAR / EDITAR META */}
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
                  {editingGoal ? 'Editar meta' : 'Nova meta mensal'}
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
                    Nome da meta / hábito
                  </label>
                  <input
                    type="text"
                    value={goalName}
                    onChange={e => setGoalName(e.target.value)}
                    placeholder="Ex: Academia, Caminhada 5km, Leitura..."
                    className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--kaxxa-muted)] mb-1">Categoria</label>
                    <select
                      value={goalCategory}
                      onChange={e => setGoalCategory(e.target.value as HabitCategory)}
                      className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    >
                      {(Object.keys(CATEGORY_META) as HabitCategory[]).map(k => (
                        <option key={k} value={k}>
                          {CATEGORY_META[k].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--kaxxa-muted)] mb-1">
                      Meta no mês (dias/vezes)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={goalTarget}
                      onChange={e => setGoalTarget(e.target.value)}
                      placeholder="20"
                      className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs font-medium text-[var(--kaxxa-ink)] tabular-nums focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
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

      {/* MODAL 2: CHECK-IN COM COMENTÁRIO */}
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

                <div className="p-5 space-y-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--kaxxa-muted)] mb-1">
                      Comentário (opcional)
                    </label>
                    <textarea
                      rows={3}
                      value={checkComment}
                      onChange={e => setCheckComment(e.target.value)}
                      placeholder="Ex: Treino de perna 50min, caminhei 5km..."
                      className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] resize-none"
                    />
                  </div>
                </div>

                <div className="px-5 py-3 border-t border-[var(--kaxxa-border)] flex items-center justify-between gap-2">
                  {alreadyChecked ? (
                    <button
                      type="button"
                      onClick={() => handleRemoveCheckIn(habit.id, dateIso)}
                      className="px-3 py-1.5 rounded-full text-xs text-rose-500 hover:bg-rose-500/10 font-medium"
                    >
                      Desmarcar dia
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
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium kaxxa-btn-primary"
                    >
                      <CheckCheck size={13} />
                      <span>{alreadyChecked ? 'Salvar nota' : 'Marcar feito'}</span>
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
