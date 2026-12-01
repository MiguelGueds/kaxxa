'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  CreditCard,
  Landmark,
  Plus,
  Search,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { accountsService, DbAccount } from '@/lib/services/accounts';
import { debtsService, DbDebt } from '@/lib/services/debts';
import { investmentsService, DbInvestment } from '@/lib/services/investments';
import { transactionsService, DbTransaction } from '@/lib/services/transactions';
import { cardsService, DbCard } from '@/lib/services/cards';
import { fixedCostsService, FixedCostItem } from '@/lib/services/fixedCosts';
import { usePrivacy } from '@/app/contexts/PrivacyContext';
import { BankLogo } from '@/app/components/BankLogo';
import { KaxxaKLogo } from '@/app/components/KaxxaLogo';

type PeriodFilter = 'month' | '6m' | 'year';
type TxTypeFilter = 'ALL' | 'INCOME' | 'EXPENSE';

const formatCurrency = (value: number, concealed: boolean) =>
  concealed
    ? '•••••'
    : value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const MONTH_LABELS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

type DashboardSnapshot = {
  userId: string;
  accounts: DbAccount[];
  debts: DbDebt[];
  investments: DbInvestment[];
  transactions: DbTransaction[];
  cards: DbCard[];
  updatedAt: number;
};

// Cache em memória da sessão atual para troca de abas instantânea (0ms, sem piscar "Atualizando...")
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
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export default function DashboardPage() {
  const { isConcealed } = usePrivacy();
  const [accounts, setAccounts] = useState<DbAccount[]>(() => memoryDashboardSnapshot?.accounts || []);
  const [debts, setDebts] = useState<DbDebt[]>(() => memoryDashboardSnapshot?.debts || []);
  const [investments, setInvestments] = useState<DbInvestment[]>(() => memoryDashboardSnapshot?.investments || []);
  const [transactions, setTransactions] = useState<DbTransaction[]>(() => memoryDashboardSnapshot?.transactions || []);
  const [cards, setCards] = useState<DbCard[]>(() => memoryDashboardSnapshot?.cards || []);
  const [fixedCosts, setFixedCosts] = useState<FixedCostItem[]>(() =>
    typeof window !== 'undefined' ? fixedCostsService.getCachedFixedCosts() : []
  );
  const [loading, setLoading] = useState(() => memoryDashboardSnapshot === null);

  const [period, setPeriod] = useState<PeriodFilter>('6m');
  const [txFilter, setTxFilter] = useState<TxTypeFilter>('ALL');
  const [chartMode, setChartMode] = useState<'area' | 'bars'>('area');
  const [query, setQuery] = useState('');
  const [hoveredBucketKey, setHoveredBucketKey] = useState<string | null>(null);
  const [activeDonutKey, setActiveDonutKey] = useState<string | null>(null);
  const [deleteTxTarget, setDeleteTxTarget] = useState<DbTransaction | null>(null);
  const [deletingTx, setDeletingTx] = useState(false);

  useEffect(() => {
    let active = true;

    const currentUserId = getCurrentCachedUserId();
    const cacheKey = currentUserId ? `kaxxa_dash_snap_${currentUserId}` : null;

    // Se trocou de usuário, descarta o snapshot em memória do usuário anterior
    if (memoryDashboardSnapshot && currentUserId && memoryDashboardSnapshot.userId !== currentUserId) {
      memoryDashboardSnapshot = null;
    }

    // 1. Hidratação INSTANTÂNEA (0ms) direto dos caches vivos dos serviços (reflete na hora novos investimentos, contas, cartões, dívidas e lançamentos)
    if (currentUserId) {
      const liveLocal = readLiveServiceSnapshot(currentUserId);
      if (liveLocal) {
        memoryDashboardSnapshot = liveLocal;
        setAccounts(liveLocal.accounts);
        setDebts(liveLocal.debts);
        setInvestments(liveLocal.investments);
        setTransactions(liveLocal.transactions);
        setCards(liveLocal.cards);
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
                updatedAt: typeof snap.updatedAt === 'number' ? snap.updatedAt : 0,
              };
              memoryDashboardSnapshot = hydrated;
              setAccounts(hydrated.accounts);
              setDebts(hydrated.debts);
              setInvestments(hydrated.investments);
              setTransactions(hydrated.transactions);
              setCards(hydrated.cards);
              setLoading(false);
            }
          }
        } catch {}
      }
    }

    // 2. Revalidação silenciosa com o Supabase em segundo plano (sem bloqueio de 20s e sem banner "Atualizando...")
    const load = async () => {
      try {
        const [nextAccounts, nextDebts, nextInvestments, nextTransactions, nextCards, nextFixedCosts] = await Promise.all([
          accountsService.fetchAccounts(),
          debtsService.fetchDebts(),
          investmentsService.fetchInvestments(),
          transactionsService.fetchTransactions(250),
          cardsService.fetchCards(),
          fixedCostsService.getFixedCosts(),
        ]);
        if (!active) return;
        const safeAccounts = nextAccounts || [];
        const safeDebts = nextDebts || [];
        const safeInvestments = nextInvestments || [];
        const safeTransactions = nextTransactions || [];
        const safeCards = nextCards || [];
        const now = Date.now();

        setAccounts(safeAccounts);
        setDebts(safeDebts);
        setInvestments(safeInvestments);
        setTransactions(safeTransactions);
        setCards(safeCards);
        setFixedCosts(nextFixedCosts || []);

        const freshUserId = getCurrentCachedUserId();
        if (freshUserId) {
          const nextSnap: DashboardSnapshot = {
            userId: freshUserId,
            accounts: safeAccounts,
            debts: safeDebts,
            investments: safeInvestments,
            transactions: safeTransactions,
            cards: safeCards,
            updatedAt: now,
          };
          memoryDashboardSnapshot = nextSnap;
          try {
            localStorage.setItem(
              `kaxxa_dash_snap_${freshUserId}`,
              JSON.stringify({
                ...nextSnap,
                transactions: safeTransactions.slice(0, 120),
              })
            );
          } catch {}
        }
      } finally {
        if (active) {
          setLoading(false);
        }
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

  const todayFormatted = useMemo(() => {
    const raw = new Date().toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, []);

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

  const totalCardLimit = useMemo(
    () => cards.reduce((sum, card) => sum + Number(card.credit_limit || 0), 0),
    [cards]
  );

  const totalCardUsed = useMemo(
    () => cards.reduce((sum, card) => sum + Number(card.limit_used || 0), 0),
    [cards]
  );

  const remainingCardLimit = Math.max(totalCardLimit - totalCardUsed, 0);
  const pendingTxCount = useMemo(() => transactions.filter(tx => tx.is_paid === false).length, [transactions]);
  const netWorth = reconciledAccountsTotal + totalInvestments - totalDebts;
  const totalAssets = Math.max(reconciledAccountsTotal + totalInvestments, 0);
  const investSharePct = totalAssets > 0 ? Math.round((totalInvestments / totalAssets) * 100) : 0;

  const portfolioSlices = useMemo(() => {
    let rf = 0;
    let rv = 0;
    let td = 0;
    for (const inv of investments) {
      const val = Math.max(Number(inv.current_value || inv.invested_amount || 0), 0);
      if (val <= 0) continue;
      const catLower = `${inv.category || ''} ${inv.name || ''}`.toLowerCase();
      if (inv.macro_type === 'VARIAVEL') {
        rv += val;
      } else if (catLower.includes('tesouro')) {
        td += val;
      } else {
        rf += val;
      }
    }
    const cash = Math.max(reconciledAccountsTotal, 0);
    const total = rf + rv + td + cash;
    const raw = [
      { key: 'RF', label: 'Renda Fixa', value: rf, color: '#10B981' },
      { key: 'RV', label: 'Ações & FIIs', value: rv, color: 'var(--kaxxa-ink)' },
      { key: 'TD', label: 'Tesouro Direto', value: td, color: '#71717A' },
      { key: 'CASH', label: 'Saldo em Contas', value: cash, color: '#A1A1AA' },
    ];
    return raw.map(item => ({
      ...item,
      pct: total > 0 ? Math.round((item.value / total) * 100) : 0,
      exactPct: total > 0 ? (item.value / total) * 100 : 0,
    }));
  }, [investments, reconciledAccountsTotal]);

  const topExpenseCategories = useMemo(() => {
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

    const total = Array.from(map.values()).reduce((s, v) => s + v, 0);
    return {
      total,
      items: Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([label, amount]) => ({
          label,
          amount,
          pct: total > 0 ? Math.round((amount / total) * 100) : 0,
        })),
    };
  }, [transactions]);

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

  const maxBarValue = useMemo(() => Math.max(...flowData.flatMap(b => [b.income, b.expense]), 1), [flowData]);

  const visibleTransactions = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return transactions
      .filter(tx => {
        if (txFilter !== 'ALL' && tx.type !== txFilter) return false;
        if (normalized && !tx.description.toLowerCase().includes(normalized)) return false;
        return true;
      })
      .slice(0, normalized ? 20 : 6);
  }, [transactions, query, txFilter]);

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
      setTransactions(prev => {
        const nextTxs = prev.filter(t => !idSet.has(t.id));
        const currentUserId = getCurrentCachedUserId();
        if (memoryDashboardSnapshot) {
          memoryDashboardSnapshot = {
            ...memoryDashboardSnapshot,
            transactions: nextTxs,
            updatedAt: Date.now(),
          };
        }
        if (currentUserId && memoryDashboardSnapshot) {
          try {
            localStorage.setItem(
              `kaxxa_dash_snap_${currentUserId}`,
              JSON.stringify({
                ...memoryDashboardSnapshot,
                transactions: nextTxs.slice(0, 120),
              })
            );
          } catch {}
        }
        return nextTxs;
      });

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

  return (
    <div className="space-y-4 pb-8">
      {/* Indicador refinado de carregamento Kaxxa (exibido apenas na 1ª carga sem cache) */}
      {loading && (
        <div className="kaxxa-reveal flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-xl bg-[#09140F] flex items-center justify-center shrink-0">
              <KaxxaKLogo size={16} fgColor="#F3F5F3" accentColor="#22C55E" animated />
            </div>
            <div>
              <p className="text-xs font-semibold text-[var(--kaxxa-ink)] leading-none">
                Carregando seu painel financeiro...
              </p>
              <p className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5">
                Consolidando contas, cartões e investimentos
              </p>
            </div>
          </div>
          <div className="w-24 sm:w-32 h-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden shrink-0">
            <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#0F6E4A] via-[#10B981] to-[#34D399] kaxxa-shimmer-x" />
          </div>
        </div>
      )}

      {/* =========================================================================
          1. CABEÇALHO EDITORIAL SWISS 02
      ========================================================================= */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pt-1">
        <div>
          <span className="block w-6 h-[2px] rounded-full bg-[var(--kaxxa-accent)] mb-2" />
          <h1 className="text-2xl sm:text-[30px] font-normal tracking-[-0.025em] text-[var(--kaxxa-ink)] leading-tight">
            Visão Geral
          </h1>
          <p className="mt-1 text-xs text-[var(--kaxxa-muted)]">
            {todayFormatted} · {accounts.length} {accounts.length === 1 ? 'conta ativa' : 'contas ativas'} ·{' '}
            <span className="text-[var(--kaxxa-ink)] font-medium">
              {pendingTxCount} {pendingTxCount === 1 ? 'pendente' : 'pendentes'}
            </span>
          </p>
        </div>

        {/* Seletor de Período Minimalista */}
        <div className="inline-flex items-center gap-4">
          {(
            [
              ['month', 'Mês'],
              ['6m', '6m'],
              ['year', '12m'],
            ] as [PeriodFilter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPeriod(key)}
              className={`pb-1 text-xs transition-colors border-b-2 ${
                period === key
                  ? 'border-[var(--kaxxa-accent)] text-[var(--kaxxa-ink)] font-medium'
                  : 'border-transparent text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* =========================================================================
          2. HERO BENTO EXECUTIVO (PATRIMÔNIO OBSIDIAN + DONUT INTERATIVO)
      ========================================================================= */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* ESQUERDA (7 COLUNAS): CARD HERO OBSIDIAN COM SPARKLINE DE EVOLUÇÃO */}
        <div className="lg:col-span-7 kaxxa-hero-card p-6 sm:p-7 flex flex-col justify-between gap-6 relative overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] uppercase tracking-[0.14em] text-white/55">
                  Patrimônio líquido
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-emerald-500/15 text-emerald-300 tabular-nums">
                  ↗ {investSharePct}% investido
                </span>
              </div>
              <div className="mt-2 text-3xl sm:text-[42px] font-normal tracking-[-0.03em] text-white leading-none tabular-nums">
                {loading ? '...' : `R$ ${formatCurrency(netWorth, isConcealed)}`}
              </div>
              <p className="mt-2 text-xs text-white/50 tabular-nums">
                Saldo líquido no período:{' '}
                <span className={periodTotals.net >= 0 ? 'text-emerald-300 font-medium' : 'text-rose-300 font-medium'}>
                  {periodTotals.net >= 0 ? '+' : '−'} R$ {formatCurrency(Math.abs(periodTotals.net), isConcealed)}
                </span>
              </p>
            </div>

            {/* Mini gráfico SVG de tendência do fluxo (sparkline esmeralda) */}
            {(() => {
              const pts = flowData.length >= 2 ? flowData : [
                { key: 'a', label: '', income: 0, expense: 0, isCurrent: false },
                { key: 'b', label: '', income: 0, expense: 0, isCurrent: true },
              ];
              const values = pts.map(b => Math.max(b.income - b.expense, 0));
              const maxV = Math.max(...values, 1);
              const w = 168;
              const h = 54;
              const pad = 6;
              const coords = values.map((v, i) => ({
                x: pad + (i / Math.max(values.length - 1, 1)) * (w - pad * 2),
                y: h - pad - (v / maxV) * (h - pad * 2),
              }));
              const lineD = coords
                .map((p, i) => {
                  if (i === 0) return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
                  const prev = coords[i - 1];
                  const cx = ((prev.x + p.x) / 2).toFixed(1);
                  return `C ${cx} ${prev.y.toFixed(1)}, ${cx} ${p.y.toFixed(1)}, ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
                })
                .join(' ');
              const areaD = `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${h} L ${coords[0].x.toFixed(1)} ${h} Z`;
              const last = coords[coords.length - 1];

              return (
                <div className="shrink-0 hidden sm:flex flex-col items-end">
                  <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible">
                    <defs>
                      <linearGradient id="heroSparkFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10B981" stopOpacity="0.32" />
                        <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path d={areaD} fill="url(#heroSparkFill)" />
                    <path d={lineD} fill="none" stroke="#10B981" strokeWidth="2" strokeLinecap="round" />
                    <circle cx={last.x} cy={last.y} r="3.5" fill="#22C55E" />
                    <circle cx={last.x} cy={last.y} r="7" fill="#22C55E" fillOpacity="0.22" />
                  </svg>
                  <span className="text-[10px] text-white/40 mt-1">
                    Tendência · {period === 'month' ? 'mês atual' : period === '6m' ? 'últimos 6 meses' : '12 meses'}
                  </span>
                </div>
              );
            })()}
          </div>

          {/* Faixa inferior de 4 KPIs dentro do Hero */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-white/10">
            <Link
              href="/dashboard/transacoes"
              className="group rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] px-3.5 py-2.5 transition-colors min-w-0"
            >
              <span className="text-[10.5px] text-white/55 flex items-center gap-1.5">
                <Landmark size={12} strokeWidth={1.7} className="text-emerald-400 shrink-0" />
                Saldo contas
              </span>
              <div className="mt-1 text-sm sm:text-[15px] font-normal text-white group-hover:text-emerald-300 transition-colors tabular-nums truncate">
                {loading ? '...' : `R$ ${formatCurrency(reconciledAccountsTotal, isConcealed)}`}
              </div>
            </Link>

            <Link
              href="/dashboard/investimentos"
              className="group rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] px-3.5 py-2.5 transition-colors min-w-0"
            >
              <span className="text-[10.5px] text-white/55 flex items-center gap-1.5">
                <TrendingUp size={12} strokeWidth={1.7} className="text-emerald-400 shrink-0" />
                Investimentos
              </span>
              <div className="mt-1 text-sm sm:text-[15px] font-normal text-white group-hover:text-emerald-300 transition-colors tabular-nums truncate">
                {loading ? '...' : `R$ ${formatCurrency(totalInvestments, isConcealed)}`}
              </div>
            </Link>

            <Link
              href="/dashboard/cartoes"
              className="group rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] px-3.5 py-2.5 transition-colors min-w-0"
            >
              <span className="text-[10.5px] text-white/55 flex items-center gap-1.5">
                <CreditCard size={12} strokeWidth={1.7} className="text-emerald-400 shrink-0" />
                Faturas abertas
              </span>
              <div className="mt-1 text-sm sm:text-[15px] font-normal text-white group-hover:text-emerald-300 transition-colors tabular-nums truncate">
                {loading ? '...' : `R$ ${formatCurrency(totalCardUsed, isConcealed)}`}
              </div>
            </Link>

            <Link
              href="/dashboard/dividas"
              className="group rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] px-3.5 py-2.5 transition-colors min-w-0"
            >
              <span className="text-[10.5px] text-white/55 flex items-center gap-1.5">
                <Wallet size={12} strokeWidth={1.7} className="text-white/50 shrink-0" />
                Dívidas totais
              </span>
              <div className="mt-1 text-sm sm:text-[15px] font-normal text-white group-hover:text-emerald-300 transition-colors tabular-nums truncate">
                {loading ? '...' : `R$ ${formatCurrency(totalDebts, isConcealed)}`}
              </div>
            </Link>
          </div>
        </div>

        {/* DIREITA (5 COLUNAS): CARD ELEVADO DE ALOCAÇÃO DE ATIVOS (DONUT INTERATIVO) */}
        <div className="lg:col-span-5 kaxxa-card p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] uppercase tracking-[0.12em] text-[var(--kaxxa-muted)] block">
                Alocação de ativos
              </span>
              <span className="text-xs text-[var(--kaxxa-ink)] font-medium tabular-nums">
                Total bruto: R$ {formatCurrency(totalAssets, isConcealed)}
              </span>
            </div>
            <Link
              href="/dashboard/investimentos"
              className="text-[11px] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-accent)] transition-colors inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--kaxxa-surface-muted)]"
            >
              <span>Carteira</span>
              <ChevronRight size={12} />
            </Link>
          </div>

          {(() => {
            const radius = 52;
            const circumference = 2 * Math.PI * radius;
            const nonZero = portfolioSlices.filter(s => s.value > 0);
            const defaultSlice =
              nonZero.reduce((best, cur) => (cur.value > best.value ? cur : best), nonZero[0]) ||
              portfolioSlices[0];
            const focused =
              portfolioSlices.find(s => s.key === activeDonutKey) || defaultSlice;

            let cumulativePct = 0;

            return (
              <div className="flex flex-col sm:flex-row items-center gap-5">
                {/* SVG Donut */}
                <div className="relative w-[136px] h-[136px] shrink-0">
                  <svg viewBox="0 0 136 136" className="w-full h-full -rotate-90">
                    <circle
                      cx="68"
                      cy="68"
                      r={radius}
                      fill="none"
                      stroke="var(--kaxxa-border)"
                      strokeWidth="13"
                    />
                    {nonZero.map(slice => {
                      const dash = (slice.exactPct / 100) * circumference;
                      const offset = -(cumulativePct / 100) * circumference;
                      cumulativePct += slice.exactPct;
                      const isFocused = focused?.key === slice.key;
                      return (
                        <circle
                          key={slice.key}
                          cx="68"
                          cy="68"
                          r={radius}
                          fill="none"
                          stroke={slice.color}
                          strokeWidth={isFocused ? 15 : 12}
                          strokeDasharray={`${Math.max(dash - 1.5, 0)} ${circumference}`}
                          strokeDashoffset={offset}
                          className="transition-all duration-200 cursor-pointer"
                          opacity={activeDonutKey && !isFocused ? 0.35 : 1}
                          onMouseEnter={() => setActiveDonutKey(slice.key)}
                          onMouseLeave={() => setActiveDonutKey(null)}
                        />
                      );
                    })}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
                    <span className="text-xl font-medium text-[var(--kaxxa-ink)] leading-none tabular-nums">
                      {totalAssets > 0 ? `${focused?.pct ?? 0}%` : '0%'}
                    </span>
                    <span className="text-[10px] text-[var(--kaxxa-muted)] mt-1 truncate max-w-[90px]">
                      {focused?.label || 'Sem ativos'}
                    </span>
                  </div>
                </div>

                {/* Legenda interativa com mini barra */}
                <div className="flex-1 w-full space-y-2">
                  {portfolioSlices.map(slice => {
                    const isFocused = focused?.key === slice.key;
                    return (
                      <button
                        key={slice.key}
                        type="button"
                        onMouseEnter={() => setActiveDonutKey(slice.key)}
                        onMouseLeave={() => setActiveDonutKey(null)}
                        className={`w-full px-2.5 py-1.5 rounded-xl text-left transition-colors ${
                          isFocused ? 'bg-[var(--kaxxa-surface-muted)]' : 'hover:bg-[var(--kaxxa-surface-muted)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: slice.color }}
                            />
                            <span className="text-xs text-[var(--kaxxa-ink)] truncate">
                              {slice.label}
                            </span>
                          </span>
                          <span className="text-xs text-[var(--kaxxa-muted)] tabular-nums shrink-0">
                            <strong className="font-medium text-[var(--kaxxa-ink)]">
                              R$ {formatCurrency(slice.value, isConcealed)}
                            </strong>{' '}
                            <span className="text-[10.5px]">({slice.pct}%)</span>
                          </span>
                        </div>
                        <div className="mt-1 h-1 w-full rounded-full bg-[var(--kaxxa-border)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${slice.pct}%`, backgroundColor: slice.color }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      </section>

      {/* =========================================================================
          2B. LINHA BENTO DE 3 CARDS (CONSOLIDADO + GASTOS POR CATEGORIA + CARTÕES)
      ========================================================================= */}
      {(() => {
        const nowObj = new Date();
        const currentMonthKey = `${nowObj.getFullYear()}-${String(nowObj.getMonth() + 1).padStart(2, '0')}`;
        const fixedCostsMonthly = fixedCosts.reduce((sum, item) => {
          const paidEntry = item.paidMonths?.[currentMonthKey];
          return sum + Number(paidEntry ? paidEntry.amount : item.estimatedAmount || 0);
        }, 0);
        const fixedCostsPaidCount = fixedCosts.filter(item => Boolean(item.paidMonths?.[currentMonthKey])).length;

        const activeDebtsList = debts.filter(d => {
          if (d.status !== 'ACTIVE') return false;
          if (d.start_date && /^\d{4}-\d{2}/.test(d.start_date)) {
            const [y, m] = d.start_date.split('-').map(Number);
            if (y > nowObj.getFullYear() || (y === nowObj.getFullYear() && m > nowObj.getMonth() + 1)) return false;
          }
          return true;
        });

        const activeDebtsMonthly = activeDebtsList.reduce(
          (sum, d) => sum + Math.max(Number(d.monthly_payment || 0), 0),
          0
        );

        const consolidatedMonthTotal = fixedCostsMonthly + totalCardUsed + activeDebtsMonthly;
        const pctFixed = consolidatedMonthTotal > 0 ? (fixedCostsMonthly / consolidatedMonthTotal) * 100 : 0;
        const pctCards = consolidatedMonthTotal > 0 ? (totalCardUsed / consolidatedMonthTotal) * 100 : 0;
        const pctDebts = consolidatedMonthTotal > 0 ? (activeDebtsMonthly / consolidatedMonthTotal) * 100 : 0;
        const cardUsagePct = totalCardLimit > 0 ? Math.min(Math.round((totalCardUsed / totalCardLimit) * 100), 100) : 0;

        return (
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
            {/* CARD 1: CONSOLIDADO PREVISTO DO MÊS */}
            <div className="kaxxa-card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-[0.12em] text-[var(--kaxxa-muted)]">
                    Consolidado do mês
                  </span>
                  <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]">
                    Previsto
                  </span>
                </div>
                <div className="mt-1.5 text-2xl font-normal text-[var(--kaxxa-ink)] tabular-nums">
                  R$ {formatCurrency(consolidatedMonthTotal, isConcealed)}
                </div>

                {/* Barra segmentada 3 partes */}
                <div className="mt-3.5 h-2 w-full rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden flex gap-[2px]">
                  {pctFixed > 0 && (
                    <div className="h-full bg-[#10B981] rounded-l-full" style={{ width: `${pctFixed}%` }} />
                  )}
                  {pctCards > 0 && (
                    <div className="h-full bg-[var(--kaxxa-ink)]" style={{ width: `${pctCards}%` }} />
                  )}
                  {pctDebts > 0 && (
                    <div className="h-full bg-zinc-400 rounded-r-full" style={{ width: `${pctDebts}%` }} />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                <Link
                  href="/dashboard/transacoes"
                  className="group rounded-xl bg-[var(--kaxxa-surface-muted)] p-2.5 hover:ring-1 hover:ring-[var(--kaxxa-accent)] transition-all"
                >
                  <span className="text-[10px] text-[var(--kaxxa-muted)] flex items-center gap-1 group-hover:text-[var(--kaxxa-accent)]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                    Fixos ({fixedCostsPaidCount}/{fixedCosts.length})
                  </span>
                  <span className="text-xs font-medium text-[var(--kaxxa-ink)] block mt-0.5 truncate">
                    R$ {formatCurrency(fixedCostsMonthly, isConcealed)}
                  </span>
                </Link>
                <Link
                  href="/dashboard/cartoes"
                  className="group rounded-xl bg-[var(--kaxxa-surface-muted)] p-2.5 hover:ring-1 hover:ring-[var(--kaxxa-accent)] transition-all"
                >
                  <span className="text-[10px] text-[var(--kaxxa-muted)] flex items-center gap-1 group-hover:text-[var(--kaxxa-accent)]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--kaxxa-ink)]" />
                    Faturas
                  </span>
                  <span className="text-xs font-medium text-[var(--kaxxa-ink)] block mt-0.5 truncate">
                    R$ {formatCurrency(totalCardUsed, isConcealed)}
                  </span>
                </Link>
                <Link
                  href="/dashboard/dividas"
                  className="group rounded-xl bg-[var(--kaxxa-surface-muted)] p-2.5 hover:ring-1 hover:ring-[var(--kaxxa-accent)] transition-all"
                >
                  <span className="text-[10px] text-[var(--kaxxa-muted)] flex items-center gap-1 group-hover:text-[var(--kaxxa-accent)]">
                    <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
                    Dívidas
                  </span>
                  <span className="text-xs font-medium text-[var(--kaxxa-ink)] block mt-0.5 truncate">
                    R$ {formatCurrency(activeDebtsMonthly, isConcealed)}
                  </span>
                </Link>
              </div>
            </div>

            {/* CARD 2: RAIO-X DE GASTOS POR CATEGORIA (MÊS ATUAL) */}
            <div className="kaxxa-card p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] uppercase tracking-[0.12em] text-[var(--kaxxa-muted)] block">
                    Gastos por categoria
                  </span>
                  <span className="text-xs text-[var(--kaxxa-ink)] font-medium tabular-nums">
                    R$ {formatCurrency(topExpenseCategories.total, isConcealed)} neste mês
                  </span>
                </div>
                <Link
                  href="/dashboard/transacoes"
                  className="text-[11px] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-accent)] inline-flex items-center gap-0.5"
                >
                  <span>Extrato</span>
                  <ChevronRight size={12} />
                </Link>
              </div>

              {topExpenseCategories.items.length === 0 ? (
                <div className="py-5 text-center text-xs text-[var(--kaxxa-muted)] rounded-xl bg-[var(--kaxxa-surface-muted)]">
                  Sem despesas registradas neste mês.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {topExpenseCategories.items.map((cat, idx) => (
                    <div key={cat.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="text-[var(--kaxxa-ink)] truncate">{cat.label}</span>
                        <span className="text-[var(--kaxxa-muted)] tabular-nums shrink-0">
                          <strong className="font-medium text-[var(--kaxxa-ink)]">
                            R$ {formatCurrency(cat.amount, isConcealed)}
                          </strong>{' '}
                          <span className="text-[10.5px]">({cat.pct}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(cat.pct, 4)}%`,
                            backgroundColor:
                              idx === 0
                                ? '#10B981'
                                : idx === 1
                                ? 'var(--kaxxa-ink)'
                                : idx === 2
                                ? '#71717A'
                                : '#A1A1AA',
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* CARD 3: CARTÕES & PARCELAS ATIVAS */}
            <div className="kaxxa-card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-[0.12em] text-[var(--kaxxa-muted)]">
                    Cartões & Parcelas
                  </span>
                  <Link
                    href="/dashboard/cartoes"
                    className="text-[11px] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-accent)] inline-flex items-center gap-0.5"
                  >
                    <span>{cards.length} {cards.length === 1 ? 'cartão' : 'cartões'}</span>
                    <ChevronRight size={12} />
                  </Link>
                </div>
                <div className="mt-1.5 text-2xl font-normal text-[var(--kaxxa-ink)] tabular-nums">
                  R$ {formatCurrency(remainingCardLimit, isConcealed)}
                  <span className="text-xs text-[var(--kaxxa-muted)] font-normal ml-1.5">limite livre</span>
                </div>

                <div className="mt-2.5">
                  <div className="flex items-center justify-between text-[10.5px] text-[var(--kaxxa-muted)] mb-1 tabular-nums">
                    <span>Usado: R$ {formatCurrency(totalCardUsed, isConcealed)}</span>
                    <span>{cardUsagePct}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--kaxxa-accent)] transition-all"
                      style={{ width: `${cardUsagePct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--kaxxa-border)] space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px] uppercase tracking-[0.08em] text-[var(--kaxxa-muted)]">
                  <span>Parcelas ativas</span>
                  <Link href="/dashboard/dividas" className="hover:text-[var(--kaxxa-accent)]">
                    Ver todas
                  </Link>
                </div>
                {activeDebtsList.slice(0, 2).map(d => (
                  <Link
                    key={d.id}
                    href="/dashboard/dividas"
                    className="flex items-center justify-between text-xs hover:text-[var(--kaxxa-accent)] transition-colors"
                  >
                    <span className="text-[var(--kaxxa-muted)] truncate pr-2">{d.name}</span>
                    <span className="font-medium text-[var(--kaxxa-ink)] tabular-nums shrink-0">
                      R$ {formatCurrency(Number(d.monthly_payment || 0), isConcealed)}/mês
                    </span>
                  </Link>
                ))}
                {activeDebtsList.length === 0 && (
                  <span className="text-xs text-[var(--kaxxa-muted)]">
                    Nenhuma parcela ativa neste mês.
                  </span>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {/* =========================================================================
          3. GRID ASSIMÉTRICO PRINCIPAL (FLUXO + RESUMO DO MÊS)
      ========================================================================= */}
      <section className="grid grid-cols-1 lg:grid-cols-[1.78fr_1fr] gap-5 items-stretch">
        {/* PAINEL ESQUERDO: FLUXO DE CAIXA + ÚLTIMAS MOVIMENTAÇÕES */}
        <div className="kaxxa-card p-5 flex flex-col justify-between gap-5">
          {/* Topo com traço vertical verde */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="w-[2px] h-4 rounded-full bg-[var(--kaxxa-accent)] mt-1 shrink-0" />
                <div>
                  <h2 className="text-[15px] font-medium text-[var(--kaxxa-ink)]">Fluxo de caixa</h2>
                  <p className="text-[11.5px] text-[var(--kaxxa-muted)] mt-0.5">
                    Entradas, saídas e últimos lançamentos sincronizados
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {/* Pílula Segmentada (como "Everyone | Mine" na referência) */}
                <div className="inline-flex items-center p-1 rounded-full bg-[var(--kaxxa-surface-muted)] text-xs">
                  {(
                    [
                      ['ALL', 'Todas'],
                      ['INCOME', 'Entradas'],
                      ['EXPENSE', 'Saídas'],
                    ] as [TxTypeFilter, string][]
                  ).map(([type, label]) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setTxFilter(type)}
                      className={`px-3 py-1 rounded-full font-medium transition-all ${
                        txFilter === type
                          ? 'bg-[var(--kaxxa-surface)] text-[var(--kaxxa-ink)] shadow-xs font-semibold'
                          : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <Link
                  href="/dashboard/transacoes"
                  className="w-8 h-8 rounded-full bg-[var(--kaxxa-surface-muted)] hover:bg-[var(--kaxxa-dark)] hover:text-white text-[var(--kaxxa-ink)] flex items-center justify-center transition-colors"
                  title="Ver extrato completo"
                >
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>

            {/* Gráfico Interativo de Fluxo de Caixa (Curva de Área Suave ou Barras) */}
            <div className="mt-5 rounded-[20px] bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 text-[var(--kaxxa-muted)]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
                    Entradas:{' '}
                    <strong className="text-[var(--kaxxa-ink)] tabular-nums">
                      R$ {formatCurrency(periodTotals.income, isConcealed)}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[var(--kaxxa-muted)]">
                    <span className="w-2.5 h-2.5 rounded-full bg-zinc-400" />
                    Saídas:{' '}
                    <strong className="text-[var(--kaxxa-ink)] tabular-nums">
                      R$ {formatCurrency(periodTotals.expense, isConcealed)}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] font-medium kaxxa-accent-text tabular-nums">
                    Saldo: {periodTotals.net >= 0 ? '+' : '−'} R$ {formatCurrency(Math.abs(periodTotals.net), isConcealed)}
                  </span>
                  <div className="inline-flex items-center p-0.5 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => setChartMode('area')}
                      className={`px-2.5 py-0.5 rounded-full transition-colors ${
                        chartMode === 'area'
                          ? 'bg-[var(--kaxxa-dark)] text-white font-medium'
                          : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                      }`}
                    >
                      Curva
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartMode('bars')}
                      className={`px-2.5 py-0.5 rounded-full transition-colors ${
                        chartMode === 'bars'
                          ? 'bg-[var(--kaxxa-dark)] text-white font-medium'
                          : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                      }`}
                    >
                      Barras
                    </button>
                  </div>
                </div>
              </div>

              {chartMode === 'area' ? (
                (() => {
                  const pts = flowData.length >= 2 ? flowData : [
                    { key: 's1', label: '', income: 0, expense: 0, isCurrent: false },
                    { key: 's2', label: '', income: 0, expense: 0, isCurrent: true },
                  ];
                  const W = 600;
                  const H = 160;
                  const padX = 18;
                  const padTop = 16;
                  const padBottom = 10;
                  const usableH = H - padTop - padBottom;
                  const ceiling = Math.max(maxBarValue, 1);

                  const toCoords = (vals: number[]) =>
                    vals.map((v, i) => ({
                      x: padX + (i / Math.max(vals.length - 1, 1)) * (W - padX * 2),
                      y: padTop + usableH - (v / ceiling) * usableH,
                    }));

                  const buildCurve = (coords: { x: number; y: number }[]) =>
                    coords
                      .map((p, i) => {
                        if (i === 0) return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
                        const prev = coords[i - 1];
                        const cx = ((prev.x + p.x) / 2).toFixed(1);
                        return `C ${cx} ${prev.y.toFixed(1)}, ${cx} ${p.y.toFixed(1)}, ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
                      })
                      .join(' ');

                  const incCoords = toCoords(pts.map(b => b.income));
                  const expCoords = toCoords(pts.map(b => b.expense));
                  const incPath = buildCurve(incCoords);
                  const expPath = buildCurve(expCoords);
                  const incArea = `${incPath} L ${incCoords[incCoords.length - 1].x.toFixed(1)} ${H} L ${incCoords[0].x.toFixed(1)} ${H} Z`;
                  const expArea = `${expPath} L ${expCoords[expCoords.length - 1].x.toFixed(1)} ${H} L ${expCoords[0].x.toFixed(1)} ${H} Z`;

                  const activeIdx = hoveredBucketKey
                    ? pts.findIndex(b => b.key === hoveredBucketKey)
                    : -1;
                  const activeBucket = activeIdx >= 0 ? pts[activeIdx] : null;

                  return (
                    <div className="relative">
                      {activeBucket && activeIdx >= 0 && (
                        <div className="absolute -top-2 right-2 z-20 rounded-xl bg-[var(--kaxxa-dark)] text-white px-3 py-1.5 text-[10.5px] shadow-lg pointer-events-none flex items-center gap-3">
                          <span className="font-medium text-white/80">{activeBucket.label}</span>
                          <span className="tabular-nums text-emerald-300">
                            + R$ {formatCurrency(activeBucket.income, isConcealed)}
                          </span>
                          <span className="tabular-nums text-white/70">
                            − R$ {formatCurrency(activeBucket.expense, isConcealed)}
                          </span>
                        </div>
                      )}

                      <svg
                        viewBox={`0 0 ${W} ${H}`}
                        className="w-full h-40 overflow-visible"
                        preserveAspectRatio="none"
                      >
                        <defs>
                          <linearGradient id="kaxxaIncArea" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
                            <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
                          </linearGradient>
                          <linearGradient id="kaxxaExpArea" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#71717A" stopOpacity="0.16" />
                            <stop offset="100%" stopColor="#71717A" stopOpacity="0" />
                          </linearGradient>
                        </defs>

                        {/* Linhas de grade horizontais sutis */}
                        {[0.25, 0.5, 0.75, 1].map(step => {
                          const y = padTop + usableH * (1 - step);
                          return (
                            <line
                              key={step}
                              x1={padX}
                              x2={W - padX}
                              y1={y}
                              y2={y}
                              stroke="var(--kaxxa-border)"
                              strokeDasharray="3 4"
                            />
                          );
                        })}

                        <path d={expArea} fill="url(#kaxxaExpArea)" />
                        <path d={incArea} fill="url(#kaxxaIncArea)" />
                        <path d={expPath} fill="none" stroke="#86918B" strokeWidth="1.75" strokeLinecap="round" />
                        <path d={incPath} fill="none" stroke="#10B981" strokeWidth="2.25" strokeLinecap="round" />

                        {/* Crosshair e pontos no hover */}
                        {activeIdx >= 0 && (
                          <>
                            <line
                              x1={incCoords[activeIdx].x}
                              x2={incCoords[activeIdx].x}
                              y1={padTop}
                              y2={H}
                              stroke="var(--kaxxa-accent)"
                              strokeOpacity="0.35"
                              strokeDasharray="3 3"
                            />
                            <circle cx={expCoords[activeIdx].x} cy={expCoords[activeIdx].y} r="3.5" fill="#86918B" />
                            <circle cx={incCoords[activeIdx].x} cy={incCoords[activeIdx].y} r="4.5" fill="#10B981" />
                          </>
                        )}

                        {/* Zonas interativas invisíveis para hover suave */}
                        {pts.map((b, i) => {
                          const slotW = (W - padX * 2) / Math.max(pts.length, 1);
                          const rx = Math.max(incCoords[i].x - slotW / 2, 0);
                          return (
                            <rect
                              key={b.key}
                              x={rx}
                              y={0}
                              width={slotW}
                              height={H}
                              fill="transparent"
                              className="cursor-pointer"
                              onMouseEnter={() => setHoveredBucketKey(b.key)}
                              onMouseLeave={() => setHoveredBucketKey(null)}
                            />
                          );
                        })}
                      </svg>

                      <div className="flex items-center justify-between px-2 pt-2">
                        {pts.map(bucket => (
                          <span
                            key={bucket.key}
                            className={`text-[11px] ${
                              bucket.isCurrent || hoveredBucketKey === bucket.key
                                ? 'font-medium text-[var(--kaxxa-ink)]'
                                : 'text-[var(--kaxxa-muted)]'
                            }`}
                          >
                            {bucket.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="flex h-40 items-end gap-2 sm:gap-3 pt-2">
                  {flowData.map(bucket => {
                    const incomeHeight =
                      bucket.income > 0 ? Math.max(10, Math.round((bucket.income / maxBarValue) * 116)) : 5;
                    const expenseHeight =
                      bucket.expense > 0 ? Math.max(10, Math.round((bucket.expense / maxBarValue) * 116)) : 5;
                    const isHovered = hoveredBucketKey === bucket.key;

                    return (
                      <div
                        key={bucket.key}
                        onMouseEnter={() => setHoveredBucketKey(bucket.key)}
                        onMouseLeave={() => setHoveredBucketKey(null)}
                        className="relative flex-1 flex flex-col items-center gap-2 group cursor-default"
                      >
                        {isHovered && (
                          <div className="absolute -top-12 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-2xl bg-[var(--kaxxa-dark)] text-white px-3 py-1.5 text-[10.5px] shadow-xl pointer-events-none">
                            <div className="font-semibold">{bucket.label}</div>
                            <div className="tabular-nums text-emerald-300">
                              + R$ {formatCurrency(bucket.income, isConcealed)}
                            </div>
                            <div className="tabular-nums text-white/70">
                              − R$ {formatCurrency(bucket.expense, isConcealed)}
                            </div>
                          </div>
                        )}

                        <div className="flex items-end justify-center gap-1 h-[120px] w-full">
                          <div
                            className={`w-2.5 sm:w-3.5 rounded-full transition-all duration-300 ${
                              bucket.isCurrent || isHovered
                                ? 'bg-[var(--kaxxa-accent)]'
                                : 'bg-[var(--kaxxa-accent)]/35 group-hover:bg-[var(--kaxxa-accent)]/75'
                            }`}
                            style={{ height: `${incomeHeight}px` }}
                          />
                          <div
                            className={`w-2.5 sm:w-3.5 rounded-full transition-all duration-300 ${
                              isHovered
                                ? 'bg-[var(--kaxxa-dark)]/70 dark:bg-white/55'
                                : 'bg-[var(--kaxxa-ink)]/15 group-hover:bg-[var(--kaxxa-ink)]/35'
                            }`}
                            style={{ height: `${expenseHeight}px` }}
                          />
                        </div>

                        <span
                          className={`text-[11px] ${
                            bucket.isCurrent
                              ? 'font-semibold text-[var(--kaxxa-ink)]'
                              : 'text-[var(--kaxxa-muted)]'
                          }`}
                        >
                          {bucket.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Lista Limpa de Últimas Movimentações */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--kaxxa-ink)]">Lançamentos recentes</span>
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-xs">
                <Search size={12.5} className="text-[var(--kaxxa-muted)] shrink-0" />
                <input
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Filtrar extrato..."
                  className="w-28 sm:w-36 bg-transparent outline-none text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)]"
                />
              </div>
            </div>

            <div className="divide-y divide-[var(--kaxxa-border)]">
              {loading ? (
                <div className="py-10 flex flex-col items-center justify-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-[#09140F] flex items-center justify-center">
                    <KaxxaKLogo size={18} fgColor="#F3F5F3" accentColor="#22C55E" animated />
                  </div>
                  <div className="w-32 h-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden">
                    <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#0F6E4A] via-[#10B981] to-[#34D399] kaxxa-shimmer-x" />
                  </div>
                  <span className="text-xs text-[var(--kaxxa-muted)]">Buscando movimentações...</span>
                </div>
              ) : visibleTransactions.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--kaxxa-muted)]">
                  Nenhuma movimentação encontrada para este filtro.
                </div>
              ) : (
                visibleTransactions.map(tx => {
                  const isIncome = tx.type === 'INCOME';
                  const isCardTx = Boolean(tx.credit_card_id);
                  const linkedCard = isCardTx ? cards.find(c => c.id === tx.credit_card_id) : null;
                  const sourceLabel = isCardTx
                    ? `Cartão · ${linkedCard?.name || 'Cartão removido'}`
                    : accounts.find(a => a.id === tx.account_id)?.name || 'Conta';
                  const installmentLabel =
                    (tx.installments || 1) > 1
                      ? ` · ${tx.current_installment || 1}/${tx.installments}`
                      : '';

                  return (
                    <div
                      key={tx.id}
                      className="py-3 flex items-center justify-between gap-3 group hover:px-2 -mx-2 px-2 rounded-2xl hover:bg-[var(--kaxxa-surface-muted)] transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                            isIncome
                              ? 'kaxxa-accent-bg-soft'
                              : isCardTx
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)]'
                          }`}
                        >
                          {isIncome ? (
                            <ArrowDownLeft size={14} />
                          ) : isCardTx ? (
                            <CreditCard size={14} />
                          ) : (
                            <ArrowUpRight size={14} />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[var(--kaxxa-ink)] truncate">{tx.description}</p>
                          <p className="text-[11px] text-[var(--kaxxa-muted)] truncate">
                            {sourceLabel} · {new Date(`${tx.date}T12:00:00`).toLocaleDateString('pt-BR')}
                            {installmentLabel}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                        <span
                          className={`hidden sm:inline-flex px-2.5 py-0.5 rounded-full text-[10.5px] font-medium ${
                            tx.is_paid === false
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]'
                          }`}
                        >
                          {tx.is_paid === false ? 'Pendente' : 'Pago'}
                        </span>
                        <span
                          className={`text-xs font-semibold tabular-nums ${
                            isIncome ? 'kaxxa-accent-text' : 'text-[var(--kaxxa-ink)]'
                          }`}
                        >
                          {isIncome ? '+' : '−'} R$ {formatCurrency(Math.abs(Number(tx.amount || 0)), isConcealed)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setDeleteTxTarget(tx)}
                          title="Excluir lançamento"
                          aria-label={`Excluir ${tx.description}`}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] opacity-75 sm:opacity-40 sm:group-hover:opacity-100 hover:text-rose-500 hover:bg-rose-500/10 transition-all"
                        >
                          <Trash2 size={13.5} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* PAINEL DIREITO ESCURO (EXATAMENTE COMO "Next up" NA REFERÊNCIA) */}
        <aside className="kaxxa-dark-card kaxxa-reveal kaxxa-reveal-4 p-6 sm:p-7 flex flex-col justify-between gap-6">
          <div className="space-y-5">
            {/* Cabeçalho do Painel Escuro */}
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-semibold text-white">Resumo & Contas</h2>
                <p className="text-xs text-white/50 mt-0.5">Sua posição financeira hoje</p>
              </div>
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--kaxxa-accent-bright)] shadow-[0_0_12px_var(--kaxxa-accent-bright)] mt-1" />
            </div>

            {/* Card Interno Elevado de Destaque (como "Library massing review" na referência) */}
            <div className="kaxxa-dark-inner p-5 space-y-4">
              <div>
                <span className="text-[11px] text-white/55 font-medium">Saldo líquido do período</span>
                <h3 className="mt-1 text-2xl font-semibold text-white tracking-tight tabular-nums">
                  {periodTotals.net >= 0 ? '+' : '−'} R$ {formatCurrency(Math.abs(periodTotals.net), isConcealed)}
                </h3>
                <p className="mt-1 text-[11px] text-white/50 tabular-nums">
                  Entradas R$ {formatCurrency(periodTotals.income, isConcealed)} · Dívidas R${' '}
                  {formatCurrency(totalDebts, isConcealed)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                {/* Avatares empilhados das contas */}
                <div className="flex items-center -space-x-2">
                  {accounts.slice(0, 3).map(acc => (
                    <div
                      key={acc.id}
                      className="w-8 h-8 rounded-full bg-white/10 ring-2 ring-[#161D18] flex items-center justify-center overflow-hidden"
                      title={acc.name}
                    >
                      <BankLogo name={acc.name} size="sm" />
                    </div>
                  ))}
                  {accounts.length === 0 && (
                    <span className="text-[11px] text-white/50">Sem contas</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    href="/dashboard/configuracoes?tab=contas"
                    className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-[11px] font-medium text-white/85 transition-colors"
                  >
                    + Conta
                  </Link>
                  <Link
                    href="/dashboard/transacoes"
                    className="px-4 py-1.5 rounded-full bg-white hover:bg-white/90 text-[#0D110E] text-xs font-semibold transition-all active:scale-95"
                  >
                    Abrir
                  </Link>
                </div>
              </div>
            </div>

            {/* Lista Escura Inferior (como "After that" na referência) */}
            <div className="space-y-1">
              <span className="text-[11px] text-white/45 font-medium block mb-2">Suas contas & acessos</span>

              {accounts.slice(0, 4).map(account => {
                const balance = accountBalance(account);
                return (
                  <Link
                    key={account.id}
                    href="/dashboard/transacoes"
                    className="group flex items-center justify-between gap-3 py-3 border-b border-white/[0.07] hover:pl-1 transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-xs font-mono text-white/45 tabular-nums w-16 shrink-0 truncate">
                        {account.type === 'SAVINGS' ? 'Poup.' : 'Conta'}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{account.name}</p>
                        <p className="text-[11px] text-white/50 tabular-nums">
                          R$ {formatCurrency(balance, isConcealed)}
                        </p>
                      </div>
                    </div>
                    <ChevronRight
                      size={14}
                      className="text-white/35 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
                    />
                  </Link>
                );
              })}

              <Link
                href="/dashboard/dividas"
                className="group flex items-center justify-between gap-3 py-3 border-b border-white/[0.07] hover:pl-1 transition-all"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-xs font-mono text-white/45 w-16 shrink-0">Dívidas</span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">Passivos ativos</p>
                    <p className="text-[11px] text-white/50 tabular-nums">
                      R$ {formatCurrency(totalDebts, isConcealed)} · {debts.length} contratos
                    </p>
                  </div>
                </div>
                <ChevronRight
                  size={14}
                  className="text-white/35 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
                />
              </Link>

              <Link
                href="/dashboard/terceiros"
                className="group flex items-center justify-between gap-3 py-3 hover:pl-1 transition-all"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-xs font-mono text-white/45 w-16 shrink-0">Rateios</span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white">Acertos com terceiros</p>
                    <p className="text-[11px] text-white/50">Controlar valores a receber e pagar</p>
                  </div>
                </div>
                <ChevronRight
                  size={14}
                  className="text-white/35 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
                />
              </Link>
            </div>
          </div>
        </aside>
      </section>

      {/* Modal de confirmação de exclusão de lançamento direto da Visão Geral */}
      {deleteTxTarget && (
        <div
          className="fixed inset-0 z-[9999] bg-[#09140F]/70 flex items-center justify-center p-4"
          onClick={() => !deletingTx && setDeleteTxTarget(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl p-6 space-y-4 text-center kaxxa-reveal"
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
              <Trash2 size={20} />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-semibold text-[var(--kaxxa-ink)]">Excluir lançamento</h3>
              <p className="text-xs text-[var(--kaxxa-muted)] leading-relaxed">
                Deseja remover{' '}
                <strong className="text-[var(--kaxxa-ink)]">{deleteTxTarget.description}</strong> (R${' '}
                {formatCurrency(Math.abs(Number(deleteTxTarget.amount || 0)), false)} em{' '}
                {new Date(`${deleteTxTarget.date}T12:00:00`).toLocaleDateString('pt-BR')})?
              </p>
              {relatedDeleteTransactions.length > 1 && (
                <p className="mt-2 px-3 py-2 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-medium leading-snug">
                  Encontramos <strong>{relatedDeleteTransactions.length} lançamentos/parcelas</strong> com
                  este mesmo nome. Você pode remover apenas este ou limpar todos de uma vez.
                </p>
              )}
            </div>

            {relatedDeleteTransactions.length > 1 ? (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => handleConfirmDeleteTransaction('ALL')}
                  className="w-full py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold text-xs shadow-sm transition-colors"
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
                    className="flex-1 py-2.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] font-semibold text-xs hover:opacity-85 transition-opacity"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={deletingTx}
                    onClick={() => handleConfirmDeleteTransaction('SINGLE')}
                    className="flex-1 py-2.5 rounded-full border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 font-semibold text-xs transition-colors"
                  >
                    Só este
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => setDeleteTxTarget(null)}
                  className="flex-1 py-2.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] font-semibold text-xs hover:opacity-85 transition-opacity"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => handleConfirmDeleteTransaction('SINGLE')}
                  className="flex-1 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold text-xs shadow-sm transition-colors"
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
