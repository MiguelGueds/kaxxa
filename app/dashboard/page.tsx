'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { accountsService, DbAccount } from '@/lib/services/accounts';
import { debtsService, DbDebt } from '@/lib/services/debts';
import { investmentsService, DbInvestment } from '@/lib/services/investments';
import { transactionsService, DbTransaction } from '@/lib/services/transactions';
import { cardsService, DbCard, DbCardExpense } from '@/lib/services/cards';
import { fixedCostsService, FixedCostItem } from '@/lib/services/fixedCosts';
import { habitsService, HabitCheckStatus, HabitGoal } from '@/lib/services/habits';
import { usePrivacy } from '@/app/contexts/PrivacyContext';
import { KaxxaKLogo } from '@/app/components/KaxxaLogo';

type PeriodFilter = 'month' | '6m' | 'year';

const formatCurrency = (value: number, concealed: boolean) =>
  concealed
    ? '•••••'
    : value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatCompactK = (value: number, concealed: boolean) => {
  if (concealed) return '••••';
  if (Math.abs(value) >= 1000) {
    return `${(value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k`;
  }
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
};

const MONTH_LABELS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

type DashboardSnapshot = {
  userId: string;
  accounts: DbAccount[];
  debts: DbDebt[];
  investments: DbInvestment[];
  transactions: DbTransaction[];
  cards: DbCard[];
  cardExpenses: DbCardExpense[];
  updatedAt: number;
};

let memoryDashboardSnapshot: DashboardSnapshot | null = null;

function getCurrentCachedUserId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('kaxxa_user_cache');
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.id || null;
  } catch {
    return null;
  }
}

function readLiveServiceSnapshot(userId: string): DashboardSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const hasServiceCache = [
      `kaxxa_accounts_backup_${userId}`,
      'kaxxa_accounts_backup',
      `kaxxa_investments_backup_${userId}`,
      'kaxxa_investments_backup',
      `kaxxa_debts_backup_${userId}`,
      'kaxxa_debts_backup',
      `kaxxa_transactions_backup_${userId}`,
      'kaxxa_transactions_backup',
      `kaxxa_cards_backup_${userId}`,
      'kaxxa_cards_backup',
    ].some(k => localStorage.getItem(k) !== null);

    if (!hasServiceCache) return null;

    return {
      userId,
      accounts: accountsService.getCachedAccounts() || [],
      debts: debtsService.getCachedDebts() || [],
      investments: investmentsService.getCachedInvestments() || [],
      transactions: transactionsService.getCachedTransactions() || [],
      cards: cardsService.getCachedCards() || [],
      cardExpenses: cardsService.getCachedCardExpenses() || [],
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

function buildSmoothSvgPath(pts: [number, number][]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const t = 0.18;
    const cp1x = p1[0] + (p2[0] - p0[0]) * t;
    const cp1y = p1[1] + (p2[1] - p0[1]) * t;
    const cp2x = p2[0] - (p3[0] - p1[0]) * t;
    const cp2y = p2[1] - (p3[1] - p1[1]) * t;
    d += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

const CARD_MATERIALS = [
  { cls: 'kaxxa-card-titanium', dot: '#1A1C1B' },
  { cls: 'kaxxa-card-emerald', dot: '#0F6E4A' },
  { cls: 'kaxxa-card-ceramic', dot: '#DCDFD9' },
];

export default function DashboardPage() {
  const { isConcealed } = usePrivacy();
  const [accounts, setAccounts] = useState<DbAccount[]>(() => memoryDashboardSnapshot?.accounts || []);
  const [debts, setDebts] = useState<DbDebt[]>(() => memoryDashboardSnapshot?.debts || []);
  const [investments, setInvestments] = useState<DbInvestment[]>(() => memoryDashboardSnapshot?.investments || []);
  const [transactions, setTransactions] = useState<DbTransaction[]>(() => memoryDashboardSnapshot?.transactions || []);
  const [cards, setCards] = useState<DbCard[]>(() => memoryDashboardSnapshot?.cards || []);
  const [cardExpenses, setCardExpenses] = useState<DbCardExpense[]>(
    () => memoryDashboardSnapshot?.cardExpenses || []
  );
  const [fixedCosts, setFixedCosts] = useState<FixedCostItem[]>(() =>
    typeof window !== 'undefined' ? fixedCostsService.getCachedFixedCosts() : []
  );
  const [habits, setHabits] = useState<HabitGoal[]>(() =>
    typeof window !== 'undefined' ? habitsService.getCachedHabits() : []
  );
  const [loading, setLoading] = useState(() => memoryDashboardSnapshot === null);

  const [period, setPeriod] = useState<PeriodFilter>('6m');
  const [query, setQuery] = useState('');
  const [hoveredBucketIdx, setHoveredBucketIdx] = useState<number | null>(null);
  const [hoveredCatIdx, setHoveredCatIdx] = useState<number | null>(null);

  // Carteira Spatial 3D
  const [cardOrder, setCardOrder] = useState<number[]>([0, 1, 2]);
  const [allCardsMode, setAllCardsMode] = useState(false);
  const stackRef = useRef<HTMLDivElement>(null);

  // Modal exclusão
  const [deleteTxTarget, setDeleteTxTarget] = useState<DbTransaction | null>(null);
  const [deletingTx, setDeletingTx] = useState(false);

  useEffect(() => {
    let active = true;
    const currentUserId = getCurrentCachedUserId();
    const cacheKey = currentUserId ? `kaxxa_dash_snap_${currentUserId}` : null;

    if (memoryDashboardSnapshot && currentUserId && memoryDashboardSnapshot.userId !== currentUserId) {
      memoryDashboardSnapshot = null;
    }

    if (currentUserId) {
      const liveLocal = readLiveServiceSnapshot(currentUserId);
      if (liveLocal) {
        memoryDashboardSnapshot = liveLocal;
        setAccounts(liveLocal.accounts);
        setDebts(liveLocal.debts);
        setInvestments(liveLocal.investments);
        setTransactions(liveLocal.transactions);
        setCards(liveLocal.cards);
        setCardExpenses(liveLocal.cardExpenses);
        setLoading(false);
      } else if (!memoryDashboardSnapshot && cacheKey) {
        try {
          const snapRaw = localStorage.getItem(cacheKey);
          if (snapRaw) {
            const snap = JSON.parse(snapRaw);
            if (snap && Array.isArray(snap.accounts)) {
              const hydrated: DashboardSnapshot = {
                userId: currentUserId,
                accounts: snap.accounts || [],
                debts: snap.debts || [],
                investments: snap.investments || [],
                transactions: snap.transactions || [],
                cards: snap.cards || [],
                cardExpenses: snap.cardExpenses || [],
                updatedAt: typeof snap.updatedAt === 'number' ? snap.updatedAt : 0,
              };
              memoryDashboardSnapshot = hydrated;
              setAccounts(hydrated.accounts);
              setDebts(hydrated.debts);
              setInvestments(hydrated.investments);
              setTransactions(hydrated.transactions);
              setCards(hydrated.cards);
              setCardExpenses(hydrated.cardExpenses);
              setLoading(false);
            }
          }
        } catch {}
      }
    }

    const load = async () => {
      try {
        const [
          nextAccounts,
          nextDebts,
          nextInvestments,
          nextTransactions,
          nextCards,
          nextCardExpenses,
          nextFixedCosts,
          nextHabits,
        ] = await Promise.all([
          accountsService.fetchAccounts(),
          debtsService.fetchDebts(),
          investmentsService.fetchInvestments(),
          transactionsService.fetchTransactions(250),
          cardsService.fetchCards(),
          cardsService.fetchCardExpenses(),
          fixedCostsService.getFixedCosts(),
          habitsService.getHabits(),
        ]);
        if (!active) return;

        const safeAccounts = nextAccounts || [];
        const safeDebts = nextDebts || [];
        const safeInvestments = nextInvestments || [];
        const safeTransactions = nextTransactions || [];
        const safeCards = nextCards || [];
        const safeCardExpenses = nextCardExpenses || [];

        setAccounts(safeAccounts);
        setDebts(safeDebts);
        setInvestments(safeInvestments);
        setTransactions(safeTransactions);
        setCards(safeCards);
        setCardExpenses(safeCardExpenses);
        setFixedCosts(nextFixedCosts || []);
        setHabits(nextHabits || []);

        const freshUserId = getCurrentCachedUserId();
        if (freshUserId) {
          const nextSnap: DashboardSnapshot = {
            userId: freshUserId,
            accounts: safeAccounts,
            debts: safeDebts,
            investments: safeInvestments,
            transactions: safeTransactions,
            cards: safeCards,
            cardExpenses: safeCardExpenses,
            updatedAt: Date.now(),
          };
          memoryDashboardSnapshot = nextSnap;
          try {
            localStorage.setItem(
              `kaxxa_dash_snap_${freshUserId}`,
              JSON.stringify({
                ...nextSnap,
                transactions: safeTransactions.slice(0, 120),
                cardExpenses: safeCardExpenses.slice(0, 120),
              })
            );
          } catch {}
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    load();

    const handleSilentRefresh = () => {
      const uid = getCurrentCachedUserId();
      if (uid) {
        const live = readLiveServiceSnapshot(uid);
        if (live && active) {
          memoryDashboardSnapshot = live;
          setAccounts(live.accounts);
          setDebts(live.debts);
          setInvestments(live.investments);
          setTransactions(live.transactions);
          setCards(live.cards);
          setCardExpenses(live.cardExpenses);
        }
      }
      load();
    };

    window.addEventListener('kaxxa_refresh_data', handleSilentRefresh);
    return () => {
      active = false;
      window.removeEventListener('kaxxa_refresh_data', handleSilentRefresh);
    };
  }, []);

  // Sincroniza índices da pilha 3D com a quantidade real de cartões (máx 3 visíveis na pilha)
  useEffect(() => {
    const visibleCount = Math.min(cards.length, 3);
    setCardOrder(Array.from({ length: visibleCount }, (_, i) => i));
  }, [cards.length]);

  const accountBalance = (account: DbAccount) => {
    const storedBalance = Number(account.balance ?? 0);
    if (storedBalance !== 0) return storedBalance;
    const initialBalance = Number(account.initial_balance ?? 0);
    const linkedMovement = transactions
      .filter(tx => tx.account_id === account.id && tx.is_paid !== false)
      .reduce((sum, tx) => sum + (tx.type === 'INCOME' ? 1 : -1) * Math.abs(Number(tx.amount || 0)), 0);
    return initialBalance + linkedMovement;
  };

  const reconciledAccountsTotal = useMemo(
    () => accounts.reduce((sum, account) => sum + accountBalance(account), 0),
    [accounts, transactions]
  );

  const totalInvestments = useMemo(
    () => investments.reduce((sum, inv) => sum + Number(inv.current_value || inv.invested_amount || 0), 0),
    [investments]
  );

  const totalDebts = useMemo(
    () => debts.reduce((sum, debt) => sum + Number(debt.current_balance || 0), 0),
    [debts]
  );

  const nowObj = useMemo(() => new Date(), []);
  const currentMonthKey = `${nowObj.getFullYear()}-${String(nowObj.getMonth() + 1).padStart(2, '0')}`;
  const todayIso = `${currentMonthKey}-${String(nowObj.getDate()).padStart(2, '0')}`;

  // Faturas por cartão no mês atual (com divisão Titular vs Terceiros)
  const cardsWithMonthlySplit = useMemo(() => {
    return cards.map((card, idx) => {
      const monthItems = cardExpenses.filter(e => {
        if (e.credit_card_id !== card.id) return false;
        const m = e.invoice_month || (e.date ? e.date.slice(0, 7) : '');
        return m === currentMonthKey;
      });

      const hasMonthItems = monthItems.length > 0;
      const titular = hasMonthItems
        ? monthItems.filter(e => !e.third_party_name).reduce((s, e) => s + Math.abs(Number(e.amount || 0)), 0)
        : Number(card.limit_used || 0);
      const terceiros = hasMonthItems
        ? monthItems.filter(e => Boolean(e.third_party_name)).reduce((s, e) => s + Math.abs(Number(e.amount || 0)), 0)
        : 0;
      const total = titular + terceiros;
      const mat = CARD_MATERIALS[idx % CARD_MATERIALS.length];

      return {
        card,
        titular,
        terceiros,
        total,
        mat,
      };
    });
  }, [cards, cardExpenses, currentMonthKey]);

  const totalCardUsed = useMemo(() => {
    const fromSplit = cardsWithMonthlySplit.reduce((s, c) => s + c.total, 0);
    if (fromSplit > 0) return fromSplit;
    return cards.reduce((s, c) => s + Number(c.limit_used || 0), 0);
  }, [cardsWithMonthlySplit, cards]);

  const totalCardTitular = useMemo(
    () => cardsWithMonthlySplit.reduce((s, c) => s + c.titular, 0),
    [cardsWithMonthlySplit]
  );
  const totalCardTerceiros = useMemo(
    () => cardsWithMonthlySplit.reduce((s, c) => s + c.terceiros, 0),
    [cardsWithMonthlySplit]
  );
  const totalCardLimit = useMemo(
    () => cards.reduce((sum, card) => sum + Number(card.credit_limit || 0), 0),
    [cards]
  );
  const remainingCardLimit = Math.max(totalCardLimit - totalCardUsed, 0);

  const netWorth = reconciledAccountsTotal + totalInvestments - totalDebts;
  const totalAssets = Math.max(reconciledAccountsTotal + totalInvestments, 0);
  const investSharePct = totalAssets > 0 ? Math.round((totalInvestments / totalAssets) * 100) : 0;

  // Partes inteira e centavos do Patrimônio Líquido (estilo Base 01 v3)
  const netWorthFormattedParts = useMemo(() => {
    if (isConcealed) return { sign: '', intPart: '•••••', centsPart: '' };
    const sign = netWorth < 0 ? '−' : '';
    const [intPart, centsPart] = Math.abs(netWorth)
      .toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      .split(',');
    return { sign, intPart, centsPart: `,${centsPart}` };
  }, [netWorth, isConcealed]);

  // Fluxo de caixa por período
  const flowData = useMemo(() => {
    const now = new Date();
    const buckets: { key: string; label: string; income: number; expense: number; isCurrent: boolean }[] = [];

    if (period === 'month') {
      const currentMonth = now.getMonth();
      const currentYear = now.getFullYear();
      const weeks = [
        { key: 'w1', label: 'Sem 1', start: 1, end: 7 },
        { key: 'w2', label: 'Sem 2', start: 8, end: 14 },
        { key: 'w3', label: 'Sem 3', start: 15, end: 21 },
        { key: 'w4', label: 'Sem 4', start: 22, end: 31 },
      ];
      for (const week of weeks) {
        const weekTxs = transactions.filter(tx => {
          const d = new Date(`${tx.date}T12:00:00`);
          return (
            d.getFullYear() === currentYear &&
            d.getMonth() === currentMonth &&
            d.getDate() >= week.start &&
            d.getDate() <= week.end
          );
        });
        const income = weekTxs
          .filter(tx => tx.type === 'INCOME')
          .reduce((s, tx) => s + Math.abs(Number(tx.amount || 0)), 0);
        const expense = weekTxs
          .filter(tx => tx.type === 'EXPENSE')
          .reduce((s, tx) => s + Math.abs(Number(tx.amount || 0)), 0);
        const currentDay = now.getDate();
        buckets.push({
          key: week.key,
          label: week.label,
          income,
          expense,
          isCurrent: currentDay >= week.start && currentDay <= week.end,
        });
      }
    } else {
      const count = period === '6m' ? 6 : 12;
      for (let i = count - 1; i >= 0; i--) {
        const ref = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const m = ref.getMonth();
        const y = ref.getFullYear();
        const monthTxs = transactions.filter(tx => {
          const d = new Date(`${tx.date}T12:00:00`);
          return d.getFullYear() === y && d.getMonth() === m;
        });
        const income = monthTxs
          .filter(tx => tx.type === 'INCOME')
          .reduce((s, tx) => s + Math.abs(Number(tx.amount || 0)), 0);
        const expense = monthTxs
          .filter(tx => tx.type === 'EXPENSE')
          .reduce((s, tx) => s + Math.abs(Number(tx.amount || 0)), 0);
        buckets.push({
          key: `${y}-${m}`,
          label: MONTH_LABELS[m],
          income,
          expense,
          isCurrent: i === 0,
        });
      }
    }

    return buckets;
  }, [transactions, period]);

  const periodTotals = useMemo(() => {
    const income = flowData.reduce((s, b) => s + b.income, 0);
    const expense = flowData.reduce((s, b) => s + b.expense, 0);
    return { income, expense, net: income - expense };
  }, [flowData]);

  // Gastos por Categoria do mês atual (Donut v3)
  const categoryBreakdown = useMemo(() => {
    const now = new Date();
    const curMonth = now.getMonth();
    const curYear = now.getFullYear();
    const map = new Map<string, number>();

    for (const tx of transactions) {
      if (tx.type !== 'EXPENSE') continue;
      const d = new Date(`${tx.date}T12:00:00`);
      if (d.getFullYear() !== curYear || d.getMonth() !== curMonth) continue;
      const cat = (tx.category_name || 'Outros').trim() || 'Outros';
      map.set(cat, (map.get(cat) || 0) + Math.abs(Number(tx.amount || 0)));
    }

    const sorted = Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
    const total = sorted.reduce((s, [, v]) => s + v, 0);
    const top3 = sorted.slice(0, 3);
    const restSum = sorted.slice(3).reduce((s, [, v]) => s + v, 0);
    const finalEntries = restSum > 0 ? [...top3, ['Outros', restSum] as [string, number]] : top3;

    const palette = ['#0F6E4A', '#10B981', 'var(--kaxxa-ink)', '#A1A8A4'];
    return {
      total,
      slices: finalEntries.map(([label, amount], idx) => ({
        label,
        amount,
        pct: total > 0 ? amount / total : 0,
        pctRound: total > 0 ? Math.round((amount / total) * 100) : 0,
        color: palette[idx % palette.length],
      })),
    };
  }, [transactions]);

  // Consolidado do Mês (Custos fixos + Faturas + Dívidas)
  const consolidatedData = useMemo(() => {
    const fixedTotal = fixedCosts.reduce((sum, item) => {
      const paidEntry = item.paidMonths?.[currentMonthKey];
      return sum + Number(paidEntry ? paidEntry.amount : item.estimatedAmount || 0);
    }, 0);
    const fixedPaid = fixedCosts.reduce((sum, item) => {
      const paidEntry = item.paidMonths?.[currentMonthKey];
      return sum + Number(paidEntry ? paidEntry.amount : 0);
    }, 0);

    const activeDebtsMonthly = debts
      .filter(d => {
        if (d.status !== 'ACTIVE') return false;
        if (d.start_date && /^\d{4}-\d{2}/.test(d.start_date)) {
          const [y, m] = d.start_date.split('-').map(Number);
          if (y > nowObj.getFullYear() || (y === nowObj.getFullYear() && m > nowObj.getMonth() + 1)) return false;
        }
        return Number(d.monthly_payment || 0) > 0;
      })
      .reduce((sum, d) => sum + Number(d.monthly_payment || 0), 0);

    const total = fixedTotal + totalCardUsed + activeDebtsMonthly;
    const paidApprox = fixedPaid;
    const remaining = Math.max(0, total - paidApprox);
    const paidPct = total > 0 ? Math.min(100, Math.round((paidApprox / total) * 100)) : 100;

    return {
      fixedTotal,
      cardsTotal: totalCardUsed,
      debtsTotal: activeDebtsMonthly,
      total,
      remaining,
      paidPct,
    };
  }, [fixedCosts, currentMonthKey, debts, nowObj, totalCardUsed]);

  const visibleTransactions = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return transactions
      .filter(tx => {
        if (normalized && !tx.description.toLowerCase().includes(normalized)) return false;
        return true;
      })
      .slice(0, normalized ? 12 : 4);
  }, [transactions, query]);

  const relatedDeleteTransactions = useMemo(() => {
    if (!deleteTxTarget) return [];
    const targetDesc = deleteTxTarget.description.trim().toLowerCase();
    const targetCard = deleteTxTarget.credit_card_id || '';
    return transactions.filter(
      tx =>
        tx.description.trim().toLowerCase() === targetDesc &&
        tx.type === deleteTxTarget.type &&
        (tx.credit_card_id || '') === targetCard
    );
  }, [deleteTxTarget, transactions]);

  const handleConfirmDeleteTransaction = async (mode: 'SINGLE' | 'ALL') => {
    if (!deleteTxTarget || deletingTx) return;
    setDeletingTx(true);
    try {
      const idsToDelete =
        mode === 'ALL' && relatedDeleteTransactions.length > 1
          ? relatedDeleteTransactions.map(t => t.id)
          : [deleteTxTarget.id];

      await Promise.all(idsToDelete.map(id => transactionsService.deleteTransaction(id)));

      const idSet = new Set(idsToDelete);
      setTransactions(prev => prev.filter(t => !idSet.has(t.id)));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('kaxxa_refresh_data'));
      }
      setDeleteTxTarget(null);
    } catch (err) {
      console.error('Erro ao excluir lançamento da Visão Geral:', err);
    } finally {
      setDeletingTx(false);
    }
  };

  // Marca Venci / Perdi de hoje direto na Visão Geral
  const handleToggleTodayHabit = async (habitId: string, status: HabitCheckStatus) => {
    const nextHabits = habits.map(h => {
      if (h.id !== habitId) return h;
      const existing = h.checkIns.find(c => c.date === todayIso);
      const currentStatus: HabitCheckStatus | null = existing ? existing.status || 'WON' : null;
      const nextCheckIns = h.checkIns.filter(c => c.date !== todayIso);
      if (currentStatus !== status) {
        nextCheckIns.push({ date: todayIso, status, createdAt: Date.now() });
      }
      return { ...h, checkIns: nextCheckIns };
    });
    setHabits(nextHabits);
    await habitsService.saveHabits(nextHabits);
  };

  // Tilt 3D da pilha de cartões
  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = stackRef.current;
    if (!el) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty('--ty', `${(x * 8).toFixed(1)}deg`);
    el.style.setProperty('--tx', `${(-y * 6).toFixed(1)}deg`);
    el.style.setProperty('--mx', `${(30 + x * 80).toFixed(0)}%`);
  };

  const handleStageMouseLeave = () => {
    const el = stackRef.current;
    if (!el) return;
    el.style.setProperty('--ty', '0deg');
    el.style.setProperty('--tx', '0deg');
  };

  const stackCards = cardsWithMonthlySplit.slice(0, 3);
  const selectedCardData =
    stackCards[cardOrder[0]] || cardsWithMonthlySplit[0] || null;

  return (
    <div className="dashboard-overview space-y-3.5 pb-6">
      {/* Indicador leve de carregamento na 1ª visita */}
      {loading && (
        <div className="flex items-center justify-between gap-3 px-4 py-2 rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)]">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-lg bg-[#09140F] flex items-center justify-center shrink-0">
              <KaxxaKLogo size={14} fgColor="#F3F5F3" accentColor="#22C55E" animated />
            </div>
            <span className="text-xs text-[var(--kaxxa-muted)]">Sincronizando seus dados…</span>
          </div>
        </div>
      )}

      {/* =========================================================================
          FAIXA 1 — HERO EM 2 BLOCOS (PATRIMÔNIO COM 4 SALDOS + CARTEIRA SPATIAL 3D)
      ========================================================================= */}
      <section className="grid grid-cols-1 xl:grid-cols-[1fr_1fr] 2xl:grid-cols-[1fr_1.08fr] gap-3.5 items-stretch">
        {/* BLOCO ESQUERDO: PATRIMÔNIO LÍQUIDO + 4 SALDOS INTEGRADOS NA RÉGUA */}
        <div className="kaxxa-card p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-[var(--kaxxa-muted)]">
                <span>Patrimônio líquido</span>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium kaxxa-accent-bg-soft tabular-nums">
                  {investSharePct}% investido
                </span>
              </div>

              {/* Seletor de Período v3 */}
              <div className="inline-flex p-0.5 rounded-[9px] bg-[var(--kaxxa-border)] border border-[var(--kaxxa-border)]">
                {(
                  [
                    ['month', 'Mês'],
                    ['6m', '6M'],
                    ['year', '12M'],
                  ] as [PeriodFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPeriod(key)}
                    className={`px-2.5 py-1 text-[11px] rounded-[7px] font-medium transition-all ${
                      period === key
                        ? 'bg-[var(--kaxxa-surface)] text-[var(--kaxxa-ink)] shadow-2xs'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-2 flex items-end justify-between gap-4">
              <div>
                <div className="text-[36px] sm:text-[40px] 2xl:text-[44px] font-normal tracking-[-0.035em] leading-none text-[var(--kaxxa-ink)] tabular-nums">
                  {netWorthFormattedParts.sign}
                  <span className="text-[0.46em] text-[var(--kaxxa-muted)] mr-1.5 align-[0.65em] font-normal">
                    R$
                  </span>
                  <span>{loading ? '...' : netWorthFormattedParts.intPart}</span>
                  <span className="text-[0.46em] text-[var(--kaxxa-muted)] align-[0.65em] font-normal">
                    {loading ? '' : netWorthFormattedParts.centsPart}
                  </span>
                </div>
                <p className="mt-2 text-xs text-[var(--kaxxa-muted)] tabular-nums">
                  Resultado no período:{' '}
                  <strong
                    className={
                      periodTotals.net >= 0
                        ? 'kaxxa-accent-text font-medium'
                        : 'text-rose-500 font-medium'
                    }
                  >
                    {periodTotals.net >= 0 ? '+' : '−'} R${' '}
                    {formatCurrency(Math.abs(periodTotals.net), isConcealed)}
                  </strong>
                </p>
              </div>

              {/* Sparkline suave lateral */}
              {(() => {
                const vals =
                  flowData.length >= 2
                    ? flowData.map(b => b.income - b.expense)
                    : [0, 1];
                const w = 136;
                const h = 44;
                const pad = 4;
                const min = Math.min(...vals);
                const max = Math.max(...vals);
                const span = Math.max(max - min, 1);
                const pts: [number, number][] = vals.map((v, i) => [
                  (i / Math.max(vals.length - 1, 1)) * w,
                  pad + (1 - (v - min) / span) * (h - pad * 2),
                ]);
                const path = buildSmoothSvgPath(pts);
                const last = pts[pts.length - 1];

                return (
                  <div
                    className={`hidden sm:block w-[136px] h-[44px] shrink-0 ${
                      isConcealed ? 'blur-xs opacity-50' : ''
                    }`}
                  >
                    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full overflow-visible">
                      <defs>
                        <linearGradient id="v3Spark" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                          <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      <path d={`${path} L${w},${h} L0,${h}Z`} fill="url(#v3Spark)" />
                      <path
                        d={path}
                        fill="none"
                        stroke="#10B981"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                      <circle cx={last[0]} cy={last[1]} r="3" fill="#10B981" />
                    </svg>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Régua única com os 4 saldos principais (sem cards duplicados!) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-[var(--kaxxa-border)] border border-[var(--kaxxa-border)] rounded-[13px] overflow-hidden">
            <Link
              href="/dashboard/transacoes"
              className="bg-[var(--kaxxa-surface-muted)] hover:bg-[var(--kaxxa-surface)] px-3 py-2.5 flex flex-col gap-0.5 transition-colors min-w-0"
            >
              <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Em contas</span>
              <strong className="text-sm font-medium tracking-[-0.02em] text-[var(--kaxxa-ink)] tabular-nums truncate">
                R$ {formatCurrency(reconciledAccountsTotal, isConcealed)}
              </strong>
            </Link>

            <Link
              href="/dashboard/investimentos"
              className="bg-[var(--kaxxa-surface-muted)] hover:bg-[var(--kaxxa-surface)] px-3 py-2.5 flex flex-col gap-0.5 transition-colors min-w-0"
            >
              <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Investido</span>
              <strong className="text-sm font-medium tracking-[-0.02em] text-[#10B981] tabular-nums truncate">
                R$ {formatCurrency(totalInvestments, isConcealed)}
              </strong>
            </Link>

            <Link
              href="/dashboard/cartoes"
              className="bg-[var(--kaxxa-surface-muted)] hover:bg-[var(--kaxxa-surface)] px-3 py-2.5 flex flex-col gap-0.5 transition-colors min-w-0"
            >
              <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Faturas</span>
              <strong className="text-sm font-medium tracking-[-0.02em] text-[var(--kaxxa-ink)] tabular-nums truncate">
                R$ {formatCurrency(totalCardUsed, isConcealed)}
              </strong>
            </Link>

            <Link
              href="/dashboard/dividas"
              className="bg-[var(--kaxxa-surface-muted)] hover:bg-[var(--kaxxa-surface)] px-3 py-2.5 flex flex-col gap-0.5 transition-colors min-w-0"
            >
              <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Dívidas</span>
              <strong className="text-sm font-medium tracking-[-0.02em] text-[var(--kaxxa-ink)] tabular-nums truncate">
                R$ {formatCurrency(totalDebts, isConcealed)}
              </strong>
            </Link>
          </div>
        </div>

        {/* BLOCO DIREITO: CARTEIRA SPATIAL 3D + INSPETOR LIMPO */}
        <div className="kaxxa-card overflow-hidden grid grid-cols-1 sm:grid-cols-[1fr_224px] min-h-[248px]">
          {cards.length === 0 ? (
            <div className="sm:col-span-2 p-6 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[var(--kaxxa-surface-muted)] flex items-center justify-center text-[var(--kaxxa-muted)]">
                <CreditCard size={18} />
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--kaxxa-ink)]">Nenhum cartão cadastrado</p>
                <p className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5">
                  Cadastre seus cartões para visualizar a pilha 3D e faturas aqui.
                </p>
              </div>
              <Link
                href="/dashboard/configuracoes?tab=cartoes"
                className="px-3.5 py-1.5 rounded-[9px] bg-[var(--kaxxa-ink)] text-[var(--kaxxa-canvas)] text-xs font-medium"
              >
                + Cadastrar cartão
              </Link>
            </div>
          ) : (
            <>
              {/* Palco 3D dos Cartões */}
              <div className="flex flex-col justify-between p-3.5 pb-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[var(--kaxxa-ink)]">Meus cartões</span>
                  <span className="text-[11.5px] text-[var(--kaxxa-muted)] tabular-nums">
                    Livre:{' '}
                    <strong className="font-medium text-[var(--kaxxa-ink)]">
                      R$ {formatCurrency(remainingCardLimit, isConcealed)}
                    </strong>
                  </span>
                </div>

                <div
                  className="kaxxa-3d-stage relative flex-1 min-h-[176px]"
                  onMouseMove={handleStageMouseMove}
                  onMouseLeave={handleStageMouseLeave}
                >
                  <div className="pointer-events-none absolute left-1/2 top-[82%] w-60 h-8 -ml-30 rounded-full bg-black/15 dark:bg-black/60 blur-xs" />
                  <div ref={stackRef} className="kaxxa-3d-stack absolute left-1/2 top-[58%] w-0 h-0">
                    {stackCards.map((item, idx) => {
                      const pos = cardOrder.indexOf(idx);
                      const safePos = pos >= 0 ? pos : idx;
                      return (
                        <div
                          key={item.card.id}
                          data-pos={safePos}
                          onClick={() => {
                            setAllCardsMode(false);
                            setCardOrder([idx, ...cardOrder.filter(x => x !== idx)]);
                          }}
                          className={`kaxxa-3d-card ${item.mat.cls}`}
                        >
                          <div className="absolute inset-0 p-3.5 flex flex-col justify-between">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-medium tracking-[-0.01em] truncate">
                                  {item.card.name}
                                </div>
                                <div className="text-[8.5px] tracking-[0.14em] uppercase opacity-60 mt-0.5 font-mono">
                                  •••• {item.card.last_digits || '0000'}
                                </div>
                              </div>
                              <svg className="w-7 h-5 shrink-0" viewBox="0 0 42 32">
                                <rect
                                  x="0.5"
                                  y="0.5"
                                  width="41"
                                  height="31"
                                  rx="6"
                                  fill="#D8C694"
                                  stroke="rgba(0,0,0,0.2)"
                                />
                              </svg>
                            </div>

                            <div className="flex items-end justify-between gap-2">
                              <div className="font-mono text-[11px] tracking-[0.06em] opacity-90 tabular-nums">
                                R$ {formatCurrency(item.total, isConcealed)}
                              </div>
                              <div className="flex">
                                <span className="w-[18px] h-[18px] rounded-full border border-current opacity-75" />
                                <span className="w-[18px] h-[18px] rounded-full border border-current opacity-45 bg-current -ml-[7px]" />
                              </div>
                            </div>
                          </div>
                          <div className="kaxxa-card-sheen" />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Abas inferiores dos cartões + Todos */}
                <div className="flex flex-wrap items-center justify-center gap-1">
                  {stackCards.map((item, idx) => {
                    const isSelected = !allCardsMode && cardOrder[0] === idx;
                    return (
                      <button
                        key={item.card.id}
                        type="button"
                        onClick={() => {
                          setAllCardsMode(false);
                          setCardOrder([idx, ...cardOrder.filter(x => x !== idx)]);
                        }}
                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-[8px] text-[11px] border transition-all ${
                          isSelected
                            ? 'bg-[var(--kaxxa-surface)] text-[var(--kaxxa-ink)] border-[var(--kaxxa-border-strong)] font-medium'
                            : 'border-transparent text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                        }`}
                      >
                        <span
                          className="w-3 h-2 rounded-[2.5px] shrink-0 border border-black/10"
                          style={{ background: item.mat.dot }}
                        />
                        <span className="max-w-[74px] truncate">{item.card.name}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setAllCardsMode(true)}
                    className={`px-2 py-1 rounded-[8px] text-[11px] border transition-all ${
                      allCardsMode
                        ? 'bg-[var(--kaxxa-surface)] text-[var(--kaxxa-ink)] border-[var(--kaxxa-border-strong)] font-medium'
                        : 'border-transparent text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    Todos ({cards.length})
                  </button>
                </div>
              </div>

              {/* Detalhe limpo do cartão selecionado (ou Todos) */}
              <aside className="border-t sm:border-t-0 sm:border-l border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] p-4 flex flex-col justify-between gap-3">
                {allCardsMode || !selectedCardData ? (
                  <>
                    <div>
                      <div className="text-xs font-medium text-[var(--kaxxa-ink)]">Todos os cartões</div>
                      <div className="text-[10.5px] text-[var(--kaxxa-muted)] mt-0.5">
                        Consolidado de {cards.length} {cards.length === 1 ? 'cartão' : 'cartões'}
                      </div>
                      <div className="mt-2 text-[22px] font-light tracking-[-0.035em] text-[var(--kaxxa-ink)] tabular-nums">
                        R$ {formatCurrency(totalCardUsed, isConcealed)}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[var(--kaxxa-border)] space-y-1.5 text-[11.5px] tabular-nums">
                      <div className="flex justify-between text-[var(--kaxxa-muted)]">
                        <span>Sua parte</span>
                        <strong className="font-medium text-[var(--kaxxa-ink)]">
                          R$ {formatCurrency(totalCardTitular, isConcealed)}
                        </strong>
                      </div>
                      <div className="flex justify-between text-[var(--kaxxa-muted)]">
                        <span>Terceiros</span>
                        <strong className="font-medium text-[var(--kaxxa-ink)]">
                          {totalCardTerceiros > 0
                            ? `R$ ${formatCurrency(totalCardTerceiros, isConcealed)}`
                            : '—'}
                        </strong>
                      </div>
                    </div>

                    <Link
                      href="/dashboard/cartoes"
                      className="w-full h-[30px] rounded-[9px] bg-[var(--kaxxa-ink)] text-[var(--kaxxa-canvas)] text-[11.5px] font-medium flex items-center justify-center hover:opacity-90 transition-opacity"
                    >
                      Ver consolidado
                    </Link>
                  </>
                ) : (
                  <>
                    <div>
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[var(--kaxxa-ink)] truncate">
                            {selectedCardData.card.name}
                          </div>
                          <div className="text-[10.5px] text-[var(--kaxxa-muted)] mt-0.5">
                            Vence dia {String(selectedCardData.card.due_day || 10).padStart(2, '0')}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/12 text-amber-600 dark:text-amber-400 shrink-0">
                          Dia {String(selectedCardData.card.due_day || 10).padStart(2, '0')}
                        </span>
                      </div>
                      <div className="mt-2 text-[22px] font-light tracking-[-0.035em] text-[var(--kaxxa-ink)] tabular-nums">
                        R$ {formatCurrency(selectedCardData.total, isConcealed)}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[var(--kaxxa-border)] space-y-1.5 text-[11.5px] tabular-nums">
                      <div className="flex justify-between text-[var(--kaxxa-muted)]">
                        <span>Sua parte</span>
                        <strong className="font-medium text-[var(--kaxxa-ink)]">
                          R$ {formatCurrency(selectedCardData.titular, isConcealed)}
                        </strong>
                      </div>
                      <div className="flex justify-between text-[var(--kaxxa-muted)]">
                        <span>Terceiros</span>
                        <strong className="font-medium text-[var(--kaxxa-ink)]">
                          {selectedCardData.terceiros > 0
                            ? `R$ ${formatCurrency(selectedCardData.terceiros, isConcealed)}`
                            : '—'}
                        </strong>
                      </div>
                    </div>

                    <Link
                      href="/dashboard/cartoes"
                      className="w-full h-[30px] rounded-[9px] bg-[var(--kaxxa-ink)] text-[var(--kaxxa-canvas)] text-[11.5px] font-medium flex items-center justify-center hover:opacity-90 transition-opacity"
                    >
                      Ver fatura
                    </Link>
                  </>
                )}
              </aside>
            </>
          )}
        </div>
      </section>

      {/* =========================================================================
          FAIXA 2 — 3 CARDS ORGANIZADOS (FLUXO DE CAIXA + GASTOS POR CATEGORIA + CONSOLIDADO)
      ========================================================================= */}
      <section className="dashboard-analytics grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[1.2fr_.9fr_.9fr] 2xl:grid-cols-[1.35fr_1fr_1fr] gap-3.5 items-stretch">
        {/* 1. FLUXO DE CAIXA */}
        <div className="kaxxa-card kaxxa-card-interactive p-4 sm:px-[18px] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[var(--kaxxa-ink)]">Fluxo de caixa</span>
            <div className="flex items-center gap-3 text-[11.5px] tabular-nums">
              <span className="inline-flex items-center gap-1.5 text-[var(--kaxxa-muted)]">
                <span className="w-[7px] h-[7px] rounded-full bg-[#10B981]" />
                <strong className="font-medium text-[var(--kaxxa-ink)]">
                  +R$ {formatCompactK(periodTotals.income, isConcealed)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--kaxxa-muted)]">
                <span className="w-[7px] h-[7px] rounded-full bg-[var(--kaxxa-ink)]" />
                <strong className="font-medium text-[var(--kaxxa-ink)]">
                  −R$ {formatCompactK(periodTotals.expense, isConcealed)}
                </strong>
              </span>
            </div>
          </div>

          {(() => {
            const pts =
              flowData.length >= 2
                ? flowData
                : [
                    { key: 'a', label: '', income: 0, expense: 0, isCurrent: false },
                    { key: 'b', label: '', income: 0, expense: 0, isCurrent: true },
                  ];
            const W = 500;
            const H = 146;
            const L = 42;
            const R = 8;
            const T = 10;
            const B = 22;
            const maxVal = Math.max(...pts.flatMap(b => [b.income, b.expense]), 1);
            const X = (i: number) => L + (i * (W - L - R)) / Math.max(pts.length - 1, 1);
            const Y = (v: number) => T + (1 - v / maxVal) * (H - T - B);

            const pi: [number, number][] = pts.map((b, i) => [X(i), Y(b.income)]);
            const po: [number, number][] = pts.map((b, i) => [X(i), Y(b.expense)]);
            const incPath = buildSmoothSvgPath(pi);
            const expPath = buildSmoothSvgPath(po);
            const activeBucket = hoveredBucketIdx !== null ? pts[hoveredBucketIdx] : null;

            return (
              <div className="relative" onMouseLeave={() => setHoveredBucketIdx(null)}>
                {activeBucket && hoveredBucketIdx !== null && (
                  <div className="absolute -top-1 right-1 z-10 px-2.5 py-1 rounded-[9px] bg-[var(--kaxxa-ink)] text-[var(--kaxxa-canvas)] text-[11px] tabular-nums pointer-events-none shadow-md">
                    <strong>{activeBucket.label}</strong> · +R${' '}
                    {formatCurrency(activeBucket.income, isConcealed)} / −R${' '}
                    {formatCurrency(activeBucket.expense, isConcealed)}
                  </div>
                )}

                <svg
                  viewBox={`0 0 ${W} ${H}`}
                  preserveAspectRatio="none"
                  className={`dashboard-flow-chart w-full h-[156px] 2xl:h-[190px] overflow-visible ${
                    isConcealed ? 'blur-xs opacity-55' : ''
                  }`}
                >
                  <defs>
                    <linearGradient id="v3FlowInc" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
                      <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                    </linearGradient>
                  </defs>

                  {[0.33, 0.66, 1].map(step => {
                    const y = T + (1 - step) * (H - T - B);
                    return (
                      <g key={step}>
                        <line
                          x1={L}
                          x2={W - R}
                          y1={y}
                          y2={y}
                          stroke="var(--kaxxa-border)"
                          strokeDasharray="2 4"
                        />
                        <text
                          x={L - 6}
                          y={y - 3}
                          textAnchor="end"
                          fontSize="9"
                          fill="var(--kaxxa-muted)"
                        >
                          {formatCompactK(maxVal * step, isConcealed)}
                        </text>
                      </g>
                    );
                  })}

                  <path
                    d={`${incPath} L${X(pts.length - 1)},${Y(0)} L${X(0)},${Y(0)}Z`}
                    fill="url(#v3FlowInc)"
                  />
                  <path
                    d={expPath}
                    fill="none"
                    stroke="var(--kaxxa-muted)"
                    strokeOpacity="0.7"
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d={incPath}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />

                  {hoveredBucketIdx !== null && (
                    <>
                      <line
                        x1={X(hoveredBucketIdx)}
                        x2={X(hoveredBucketIdx)}
                        y1={T}
                        y2={H - B}
                        stroke="var(--kaxxa-ink)"
                        strokeOpacity="0.22"
                        strokeDasharray="3 3"
                      />
                      <circle
                        cx={pi[hoveredBucketIdx][0]}
                        cy={pi[hoveredBucketIdx][1]}
                        r="4"
                        fill="var(--kaxxa-surface)"
                        stroke="#10B981"
                        strokeWidth="2"
                      />
                    </>
                  )}

                  {pts.map((b, i) => {
                    const slotW = (W - L - R) / Math.max(pts.length, 1);
                    return (
                      <g key={b.key}>
                        <text
                          x={X(i)}
                          y={H - 4}
                          textAnchor="middle"
                          fontSize="10"
                          fill="var(--kaxxa-muted)"
                        >
                          {b.label}
                        </text>
                        <rect
                          x={Math.max(0, X(i) - slotW / 2)}
                          y={0}
                          width={slotW}
                          height={H}
                          fill="transparent"
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredBucketIdx(i)}
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>
            );
          })()}
        </div>

        {/* 2. GASTOS POR CATEGORIA (DONUT LIMPO) */}
        <div className="kaxxa-card kaxxa-card-interactive p-4 sm:px-[18px] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[var(--kaxxa-ink)]">Gastos por categoria</span>
            <span className="px-2 py-0.5 rounded-full border border-[var(--kaxxa-border-strong)] text-[10.5px] text-[var(--kaxxa-muted)] tabular-nums">
              R$ {formatCurrency(categoryBreakdown.total, isConcealed)}
            </span>
          </div>

          {categoryBreakdown.slices.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--kaxxa-muted)]">
              Sem despesas registradas neste mês.
            </div>
          ) : (
            (() => {
              const S = 112;
              const sw = 12;
              const R = (S - sw) / 2 - 3;
              const C = 2 * Math.PI * R;
              const gap = 2.5;
              let acc = 0;
              const focused =
                hoveredCatIdx !== null ? categoryBreakdown.slices[hoveredCatIdx] : null;

              return (
                <div
                  className="flex items-center gap-3.5"
                  onMouseLeave={() => setHoveredCatIdx(null)}
                >
                  <div className="dashboard-category-ring relative w-[126px] h-[126px] xl:w-[146px] xl:h-[146px] shrink-0">
                    <svg viewBox={`0 0 ${S} ${S}`} className="w-full h-full -rotate-90">
                      <circle
                        cx={S / 2}
                        cy={S / 2}
                        r={R}
                        fill="none"
                        stroke="var(--kaxxa-border)"
                        strokeWidth={sw}
                      />
                      {categoryBreakdown.slices.map((s, idx) => {
                        const len = Math.max(0, s.pct * C - gap);
                        const offset = -acc * C;
                        acc += s.pct;
                        return (
                          <circle
                            key={s.label}
                            cx={S / 2}
                            cy={S / 2}
                            r={R}
                            fill="none"
                            stroke={s.color}
                            strokeWidth={sw}
                            strokeDasharray={`${len} ${C - len}`}
                            strokeDashoffset={offset}
                            opacity={hoveredCatIdx === null || hoveredCatIdx === idx ? 1 : 0.3}
                            className="transition-opacity duration-150 cursor-pointer"
                            onMouseEnter={() => setHoveredCatIdx(idx)}
                          />
                        );
                      })}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
                      <span className="text-[9.5px] text-[var(--kaxxa-muted)] truncate max-w-[96px]">
                        {focused ? focused.label : 'Total no mês'}
                      </span>
                      <strong className="text-[13.5px] font-medium text-[var(--kaxxa-ink)] tabular-nums mt-0.5">
                        {focused
                          ? isConcealed
                            ? '••••'
                            : `R$ ${Math.round(focused.amount).toLocaleString('pt-BR')}`
                          : isConcealed
                            ? '••••'
                            : `R$ ${Math.round(categoryBreakdown.total).toLocaleString('pt-BR')}`}
                      </strong>
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    {categoryBreakdown.slices.map((s, idx) => (
                      <div
                        key={s.label}
                        onMouseEnter={() => setHoveredCatIdx(idx)}
                        className={`grid grid-cols-[7px_1fr_auto] items-center gap-2 text-[11.5px] px-1.5 py-1 rounded-[7px] cursor-pointer transition-colors ${
                          hoveredCatIdx === idx ? 'bg-[var(--kaxxa-border)]' : ''
                        }`}
                      >
                        <span
                          className="w-[7px] h-[7px] rounded-[2px]"
                          style={{ background: s.color }}
                        />
                        <span className="text-[var(--kaxxa-ink)] truncate">{s.label}</span>
                        <strong className="font-medium text-[var(--kaxxa-ink)] tabular-nums">
                          {s.pctRound}%
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()
          )}
        </div>

        {/* 3. CONSOLIDADO DO MÊS */}
        <div className="kaxxa-card kaxxa-card-interactive p-4 sm:px-[18px] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[var(--kaxxa-ink)]">Consolidado do mês</span>
            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium kaxxa-accent-bg-soft tabular-nums">
              {consolidatedData.paidPct}% pago
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <div className="text-[24px] font-normal tracking-[-0.025em] text-[var(--kaxxa-ink)] tabular-nums">
              R$ {formatCurrency(consolidatedData.total, isConcealed)}
            </div>
            {consolidatedData.remaining > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-amber-500/12 text-amber-600 dark:text-amber-400 tabular-nums">
                Falta R$ {formatCompactK(consolidatedData.remaining, isConcealed)}
              </span>
            )}
          </div>

          <div className="flex h-2 gap-[2.5px] rounded-full overflow-hidden bg-[var(--kaxxa-surface-muted)]">
            {consolidatedData.fixedTotal > 0 && (
              <span
                className="h-full rounded-[3px] bg-[var(--kaxxa-ink)]"
                style={{ flex: consolidatedData.fixedTotal }}
              />
            )}
            {consolidatedData.cardsTotal > 0 && (
              <span
                className="h-full rounded-[3px] bg-[#10B981]"
                style={{ flex: consolidatedData.cardsTotal }}
              />
            )}
            {consolidatedData.debtsTotal > 0 && (
              <span
                className="h-full rounded-[3px] bg-[#A1A8A4]"
                style={{ flex: consolidatedData.debtsTotal }}
              />
            )}
          </div>

          <div className="space-y-1.5 text-[11.5px] tabular-nums">
            <Link
              href="/dashboard/transacoes"
              className="flex items-center justify-between pt-1.5 border-t border-[var(--kaxxa-border)] hover:text-[var(--kaxxa-accent)] transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 text-[var(--kaxxa-muted)]">
                <span className="w-1.5 h-1.5 rounded-[2px] bg-[var(--kaxxa-ink)]" />
                Custos fixos
              </span>
              <strong className="font-medium text-[var(--kaxxa-ink)]">
                R$ {formatCurrency(consolidatedData.fixedTotal, isConcealed)}
              </strong>
            </Link>

            <Link
              href="/dashboard/cartoes"
              className="flex items-center justify-between pt-1.5 border-t border-[var(--kaxxa-border)] hover:text-[var(--kaxxa-accent)] transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 text-[var(--kaxxa-muted)]">
                <span className="w-1.5 h-1.5 rounded-[2px] bg-[#10B981]" />
                Faturas (titular + terc.)
              </span>
              <strong className="font-medium text-[var(--kaxxa-ink)]">
                R$ {formatCurrency(consolidatedData.cardsTotal, isConcealed)}
              </strong>
            </Link>

            <Link
              href="/dashboard/dividas"
              className="flex items-center justify-between pt-1.5 border-t border-[var(--kaxxa-border)] hover:text-[var(--kaxxa-accent)] transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 text-[var(--kaxxa-muted)]">
                <span className="w-1.5 h-1.5 rounded-[2px] bg-[#A1A8A4]" />
                Parcelas de dívidas
              </span>
              <strong className="font-medium text-[var(--kaxxa-ink)]">
                R$ {formatCurrency(consolidatedData.debtsTotal, isConcealed)}
              </strong>
            </Link>
          </div>
        </div>
      </section>

      {/* =========================================================================
          FAIXA 3 — RODAPÉ ORGANIZADO EM 2 COLUNAS (MOVIMENTAÇÕES + METAS DO MÊS)
      ========================================================================= */}
      <section className="dashboard-activity-row grid grid-cols-1 xl:grid-cols-[1.35fr_1fr] 2xl:grid-cols-[1.45fr_1fr] gap-3.5 items-stretch">
        {/* ESQUERDA: ÚLTIMAS MOVIMENTAÇÕES */}
        <div className="kaxxa-card p-4 sm:px-[18px] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--kaxxa-ink)]">Últimas movimentações</span>
            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-xs">
                <Search size={11.5} className="text-[var(--kaxxa-muted)] shrink-0" />
                <input
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Filtrar…"
                  className="w-24 sm:w-28 bg-transparent outline-none text-[11.5px] text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)]"
                />
              </div>
              <Link
                href="/dashboard/transacoes"
                className="text-[11.5px] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors whitespace-nowrap"
              >
                Ver extrato →
              </Link>
            </div>
          </div>

          <div className="divide-y divide-[var(--kaxxa-border)]">
            {visibleTransactions.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--kaxxa-muted)]">
                Nenhuma movimentação encontrada.
              </div>
            ) : (
              visibleTransactions.map(tx => {
                const isIncome = tx.type === 'INCOME';
                const isCardTx = Boolean(tx.credit_card_id);
                const linkedCard = isCardTx ? cards.find(c => c.id === tx.credit_card_id) : null;
                const sourceLabel = isCardTx
                  ? linkedCard?.name || 'Cartão'
                  : accounts.find(a => a.id === tx.account_id)?.name || 'Conta';

                return (
                  <div
                    key={tx.id}
                    className="py-2 flex items-center justify-between gap-3 group text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-[9px] flex items-center justify-center shrink-0 ${
                          isIncome
                            ? 'kaxxa-accent-bg-soft'
                            : 'bg-[var(--kaxxa-border)] text-[var(--kaxxa-ink)]'
                        }`}
                      >
                        {isIncome ? (
                          <ArrowDownLeft size={13.5} />
                        ) : isCardTx ? (
                          <CreditCard size={13.5} />
                        ) : (
                          <ArrowUpRight size={13.5} />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--kaxxa-ink)] truncate">
                          {tx.description}
                        </div>
                        <div className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">
                          {new Date(`${tx.date}T12:00:00`).toLocaleDateString('pt-BR')} · {sourceLabel}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <span
                        className={`font-medium ${
                          isIncome ? 'kaxxa-accent-text' : 'text-[var(--kaxxa-ink)]'
                        }`}
                      >
                        {isIncome ? '+' : '−'} R${' '}
                        {formatCurrency(Math.abs(Number(tx.amount || 0)), isConcealed)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDeleteTxTarget(tx)}
                        title="Excluir lançamento"
                        className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--kaxxa-muted)] opacity-0 group-hover:opacity-100 hover:text-rose-500 hover:bg-rose-500/10 transition-all"
                      >
                        <Trash2 size={12.5} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* DIREITA: METAS DO MÊS (BARRA LIMPA + VENCI / PERDI HOJE) */}
        <div className="kaxxa-card p-4 sm:px-[18px] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[var(--kaxxa-ink)]">Metas do mês</span>
            <Link
              href="/dashboard/metas"
              className="text-[11.5px] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors"
            >
              Ver todas →
            </Link>
          </div>

          {habits.length === 0 ? (
            <div className="py-5 flex flex-col items-center justify-center text-center gap-2">
              <p className="text-xs text-[var(--kaxxa-muted)]">Nenhuma meta de hábito criada ainda.</p>
              <Link
                href="/dashboard/metas?novo=1"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[8px] bg-[var(--kaxxa-ink)] text-[var(--kaxxa-canvas)] text-[11.5px] font-medium"
              >
                <Plus size={12} />
                <span>Criar meta</span>
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[var(--kaxxa-border)]">
              {habits.slice(0, 3).map(h => {
                const monthChecks = h.checkIns.filter(c => c.date.startsWith(currentMonthKey));
                const wonCount = monthChecks.filter(c => (c.status || 'WON') === 'WON').length;
                const totalMarked = monthChecks.length;
                const pct = totalMarked > 0 ? Math.round((wonCount / totalMarked) * 100) : 0;
                const todayEntry = h.checkIns.find(c => c.date === todayIso);
                const todayStatus: HabitCheckStatus | null = todayEntry
                  ? todayEntry.status || 'WON'
                  : null;

                return (
                  <div
                    key={h.id}
                    className="py-2.5 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between text-xs mb-1.5 gap-2">
                        <strong className="font-medium text-[var(--kaxxa-ink)] truncate">
                          {h.name}
                        </strong>
                        <span className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums shrink-0">
                          {pct}% no mês
                        </span>
                      </div>
                      <div className="h-[5px] rounded-full bg-[var(--kaxxa-border-strong)] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            todayStatus === 'LOST' ? 'bg-rose-500' : 'bg-[#10B981]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleTodayHabit(h.id, 'WON')}
                        className={`px-2 py-1 rounded-[7px] text-[10.5px] font-medium border transition-all ${
                          todayStatus === 'WON'
                            ? 'kaxxa-accent-bg-soft border-transparent'
                            : 'border-[var(--kaxxa-border-strong)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                        }`}
                      >
                        Venci
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleTodayHabit(h.id, 'LOST')}
                        className={`px-2 py-1 rounded-[7px] text-[10.5px] font-medium border transition-all ${
                          todayStatus === 'LOST'
                            ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-transparent'
                            : 'border-[var(--kaxxa-border-strong)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                        }`}
                      >
                        Perdi
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Modal de confirmação de exclusão de lançamento */}
      {deleteTxTarget && (
        <div
          className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !deletingTx && setDeleteTxTarget(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm rounded-[22px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] shadow-2xl p-5 space-y-4 text-center"
          >
            <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
              <Trash2 size={18} />
            </div>

            <div className="space-y-1">
              <h3 className="text-sm font-medium text-[var(--kaxxa-ink)]">Excluir lançamento</h3>
              <p className="text-xs text-[var(--kaxxa-muted)] leading-relaxed">
                Deseja remover{' '}
                <strong className="text-[var(--kaxxa-ink)]">{deleteTxTarget.description}</strong> (R${' '}
                {formatCurrency(Math.abs(Number(deleteTxTarget.amount || 0)), false)})?
              </p>
              {relatedDeleteTransactions.length > 1 && (
                <p className="mt-2 px-3 py-2 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-medium">
                  Encontramos <strong>{relatedDeleteTransactions.length} lançamentos/parcelas</strong> com
                  este mesmo nome.
                </p>
              )}
            </div>

            {relatedDeleteTransactions.length > 1 ? (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => handleConfirmDeleteTransaction('ALL')}
                  className="w-full py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-medium text-xs transition-colors"
                >
                  {deletingTx
                    ? 'Excluindo...'
                    : `Excluir todos (${relatedDeleteTransactions.length} parcelas)`}
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={deletingTx}
                    onClick={() => setDeleteTxTarget(null)}
                    className="flex-1 py-2 rounded-xl bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] font-medium text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={deletingTx}
                    onClick={() => handleConfirmDeleteTransaction('SINGLE')}
                    className="flex-1 py-2 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-400 font-medium text-xs"
                  >
                    Só este
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => setDeleteTxTarget(null)}
                  className="flex-1 py-2 rounded-xl bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] font-medium text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => handleConfirmDeleteTransaction('SINGLE')}
                  className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-medium text-xs"
                >
                  {deletingTx ? 'Excluindo...' : 'Excluir'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
