'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Flame,
  Gauge,
  Landmark,
  Layers,
  PieChart,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { accountsService, DbAccount } from '@/lib/services/accounts';
import { debtsService, DbDebt } from '@/lib/services/debts';
import { investmentsService, DbInvestment } from '@/lib/services/investments';
import { transactionsService, DbTransaction } from '@/lib/services/transactions';
import { cardsService, DbCard, DbCardExpense } from '@/lib/services/cards';
import { fixedCostsService, FixedCostItem, isFixedActiveIn, fixedAmountFor, isFixedIncome } from '@/lib/services/fixedCosts';
import { habitsService, HabitCheckStatus, HabitGoal } from '@/lib/services/habits';
import { usePrivacy } from '@/app/contexts/PrivacyContext';
import { KaxxaKLogo } from '@/app/components/KaxxaLogo';
import { PortalModal } from '@/app/components/PortalModal';
import { SpendingTimeline, SpendingPoint, FORECAST_SERIES, DailySpendChart, CategoryPie, ChartSkeleton, makeParentResolver } from './OverviewCharts';

// Já carregou os dados do servidor nesta sessão? (aí os gráficos aparecem na hora ao voltar)
let overviewFreshLoadedFor: string | null = null;
import { categoriesService } from '@/lib/services/categories';

// Agrupa subcategorias na categoria principal (definido quando as categorias carregam)
let parentResolver: ((name?: string | null) => string) | null = null;

type ChartViewMode = 'MONTHLY_FLOW' | 'MONTHLY_NET' | 'YEARLY_COMPARE';
type CategorySourceFilter = 'ALL' | 'CARDS' | 'ACCOUNTS';

const MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MONTH_FULL = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

// Paleta categórica validada (daltonismo, claro e escuro) — ver tokens --kx-cat-* em globals.css
const CATEGORY_PALETTE = [
  'var(--kx-cat-1)',
  'var(--kx-cat-2)',
  'var(--kx-cat-3)',
  'var(--kx-cat-4)',
  'var(--kx-cat-5)',
  'var(--kx-cat-6)',
];
const CATEGORY_OTHER = 'var(--kx-cat-other)';

const CARD_MATERIALS = [
  { cls: 'kaxxa-card-titanium', dot: '#1A1C1B' },
  { cls: 'kaxxa-card-forest', dot: '#0F6E4A' },
  { cls: 'kaxxa-card-ceramic', dot: '#DCDFD9' },
];

const formatCurrency = (value: number, concealed: boolean) =>
  concealed
    ? '•••••'
    : value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatCompact = (value: number, concealed: boolean) => {
  if (concealed) return '••••';
  const abs = Math.abs(value);
  const sign = value < 0 ? '−' : '';
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}M`;
  }
  if (abs >= 1_000) {
    return `${sign}${(abs / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k`;
  }
  return `${sign}${abs.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
};

function isInternalInvoicePayment(desc?: string, cat?: string): boolean {
  const combined = `${desc || ''} ${cat || ''}`.toLowerCase();
  return /pagamento de fatura|pagamento cart[aã]o|fatura cart[aã]o/.test(combined);
}

function isTransferEntry(desc?: string, cat?: string): boolean {
  const combined = `${desc || ''} ${cat || ''}`.toLowerCase();
  return /transfer[eê]ncia entre contas/.test(combined);
}

function normalizeCategoryName(raw?: string | null): string {
  const clean = (raw || '').trim();
  if (!clean) return 'Outros';
  if (parentResolver) return parentResolver(clean);
  if (clean.includes('/')) {
    return clean.split('/')[0].trim() || clean;
  }
  return clean;
}

// Despesa que conta no orçamento: sai da conta, é sua (não de terceiros), não é transferência nem pagamento de fatura (o cartão entra pelas compras).
function isCountableExpense(tx: DbTransaction): boolean {
  return (
    tx.type === 'EXPENSE' &&
    !tx.credit_card_id &&
    !tx.third_party_name &&
    !isTransferEntry(tx.description, tx.category_name) &&
    !isInternalInvoicePayment(tx.description, tx.category_name)
  );
}

function cardMonthOf(exp: DbCardExpense): string {
  return exp.invoice_month || (exp.date ? exp.date.slice(0, 7) : '');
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
    const t = 0.16;
    const cp1x = p1[0] + (p2[0] - p0[0]) * t;
    const cp1y = p1[1] + (p2[1] - p0[1]) * t;
    const cp2x = p2[0] - (p3[0] - p1[0]) * t;
    const cp2y = p2[1] - (p3[1] - p1[1]) * t;
    d += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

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

// Só devolve o snapshot em memória se ele for do usuário logado agora.
function ownSnap(): DashboardSnapshot | null {
  const uid = getCurrentCachedUserId();
  return memoryDashboardSnapshot && uid && memoryDashboardSnapshot.userId === uid ? memoryDashboardSnapshot : null;
}

// Datas de dívidas vêm como "dd/mm/aaaa" ou "aaaa-mm-dd": devolve "aaaa-mm".
function monthKeyOf(date?: string | null): string {
  if (!date) return '';
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(date);
  return br ? `${br[3]}-${br[2]}` : date.slice(0, 7);
}
const monthsDiff = (a: string, b: string) => { const [ya, ma] = a.split('-').map(Number); const [yb, mb] = b.split('-').map(Number); return (yb - ya) * 12 + (mb - ma); };

function debtStartKey(d: DbDebt): string {
  return monthKeyOf(d.start_date) || '0000-00';
}
/** A parcela do mês já foi paga (há um pagamento mensal registrado naquele mês)? */
function debtPaidIn(d: DbDebt, key: string): boolean {
  return (d.amortizations || []).some(a => a.type === 'REGULAR' && monthKeyOf(a.date) === key);
}

function readLiveServiceSnapshot(userId: string): DashboardSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const hasServiceCache = [
      `kaxxa_accounts_backup_${userId}`,
      `kaxxa_investments_backup_${userId}`,
      `kaxxa_debts_backup_${userId}`,
      `kaxxa_transactions_backup_${userId}`,
      `kaxxa_cards_backup_${userId}`,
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

export default function DashboardPage() {
  const { isConcealed } = usePrivacy();
  const [accounts, setAccounts] = useState<DbAccount[]>(() => ownSnap()?.accounts || []);
  const [debts, setDebts] = useState<DbDebt[]>(() => ownSnap()?.debts || []);
  const [investments, setInvestments] = useState<DbInvestment[]>(() => ownSnap()?.investments || []);
  const [transactions, setTransactions] = useState<DbTransaction[]>(() => ownSnap()?.transactions || []);
  const [cards, setCards] = useState<DbCard[]>(() => ownSnap()?.cards || []);
  const [cardExpenses, setCardExpenses] = useState<DbCardExpense[]>(
    () => ownSnap()?.cardExpenses || []
  );
  const [fixedCosts, setFixedCosts] = useState<FixedCostItem[]>(() =>
    typeof window !== 'undefined' ? fixedCostsService.getCachedFixedCosts() : []
  );
  const [habits, setHabits] = useState<HabitGoal[]>(() =>
    typeof window !== 'undefined' ? habitsService.getCachedHabits() : []
  );
  const [loading, setLoading] = useState(() => ownSnap() === null);

  // Máquina do Tempo Analítica (Ano + Mês específico ou 'ALL' para Ano Inteiro)
  const nowObj = useMemo(() => new Date(), []);
  const currentYear = nowObj.getFullYear();
  const currentMonthIdx = nowObj.getMonth(); // 0..11
  const currentMonthKey = `${currentYear}-${String(currentMonthIdx + 1).padStart(2, '0')}`;
  const todayIso = `${currentMonthKey}-${String(nowObj.getDate()).padStart(2, '0')}`;

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number | 'ALL'>(currentMonthIdx + 1); // 1..12 ou 'ALL'
  const [chartMode, setChartMode] = useState<ChartViewMode>('MONTHLY_FLOW');
  const [categorySource, setCategorySource] = useState<CategorySourceFilter>('ALL');

  const [hoveredMonthBar, setHoveredMonthBar] = useState<number | null>(null);
  const [hoveredCatIdx, setHoveredCatIdx] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [catVersion, setCatVersion] = useState(0);
  const [chartsReady, setChartsReady] = useState(() => !!overviewFreshLoadedFor && overviewFreshLoadedFor === getCurrentCachedUserId());
  useEffect(() => {
    categoriesService.fetchCategories().then(list => {
      if (list && list.length > 0) {
        parentResolver = makeParentResolver(list);
        setCatVersion(v => v + 1);
      }
    }).catch(() => {});
  }, []);
  const [txFilter, setTxFilter] = useState<'ALL' | 'INCOME' | 'EXPENSE'>('ALL');

  // Carteira Spatial 3D
  const [cardOrder, setCardOrder] = useState<number[]>([0, 1, 2]);
  const [allCardsMode, setAllCardsMode] = useState(false);

  // Modal exclusão
  const [deleteTxTarget, setDeleteTxTarget] = useState<DbTransaction | null>(null);
  const [deletingTx, setDeletingTx] = useState(false);
  const [deleteTxError, setDeleteTxError] = useState('');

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
                updatedAt: Date.now(),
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
        const [acc, dbt, inv, tx, crd, cExp, fCosts, hList] = await Promise.all([
          accountsService.fetchAccounts(),
          debtsService.fetchDebts(),
          investmentsService.fetchInvestments(),
          transactionsService.fetchTransactions(5000),
          cardsService.fetchCards(),
          cardsService.fetchCardExpenses(),
          fixedCostsService.getFixedCosts(),
          habitsService.getHabits(),
        ]);

        if (!active) return;

        const safeAccounts = acc ?? [];
        const safeDebts = dbt ?? [];
        const safeInvestments = inv ?? [];
        const safeTransactions = tx ?? [];
        const safeCards = crd ?? [];
        const safeCardExpenses = cExp ?? [];

        setAccounts(safeAccounts);
        setDebts(safeDebts);
        setInvestments(safeInvestments);
        setTransactions(safeTransactions);
        setCards(safeCards);
        setCardExpenses(safeCardExpenses);
        setFixedCosts(fCosts ?? []);
        setHabits(hList ?? []);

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
                transactions: safeTransactions.slice(0, 180),
                cardExpenses: safeCardExpenses.slice(0, 180),
              })
            );
          } catch {}
        }
      } finally {
        overviewFreshLoadedFor = getCurrentCachedUserId();
        if (active) {
          setLoading(false);
          setChartsReady(true);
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

  useEffect(() => {
    const visibleCount = Math.min(cards.length, 3);
    setCardOrder(Array.from({ length: visibleCount }, (_, i) => i));
  }, [cards.length]);

  // =========================================================================
  // CÁLCULO PATRIMONIAL CONSOLIDADO
  // =========================================================================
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

  // Investimentos com rendimento CDI Base 252 dias úteis
  const totalInvestments = useMemo(() => {
    const now = new Date();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const dailyBaseCdi = Number((Math.pow(1 + 14.15 / 100, 1 / 252) - 1).toFixed(8));

    return investments.reduce((sum, inv) => {
      const invested = Number(inv.invested_amount || 0);
      const current = Number(inv.current_value || invested || 0);
      const isFixed =
        inv.macro_type === 'FIXA' ||
        inv.category === 'CAIXINHA_PORQUINHO' ||
        inv.category === 'CDB_LCI_LCA' ||
        inv.category === 'TESOURO_DIRETO';

      if (!isFixed || current > invested || invested <= 0 || !inv.created_at) {
        return sum + current;
      }

      const m = inv.created_at.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!m) return sum + current;
      const cursor = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
      if (cursor.getTime() >= todayUtc) return sum + current;

      let bDays = 0;
      while (cursor.getTime() < todayUtc) {
        const dow = cursor.getUTCDay();
        if (dow !== 0 && dow !== 6) bDays++;
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }
      if (bDays <= 0) return sum + current;

      const rawRate = String(inv.rate_or_yield || '100% do CDI').toUpperCase();
      const cdiMatch = rawRate.match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:DO\s*)?CDI/i);
      const mult = cdiMatch ? parseFloat(cdiMatch[1].replace(',', '.')) / 100 : 1;
      return sum + invested * Math.pow(1 + dailyBaseCdi * mult, bDays);
    }, 0);
  }, [investments]);

  const totalDebts = useMemo(
    () =>
      debts
        .filter(d => d.status !== 'PAID_OFF' && !d.is_third_party_responsibility)
        .reduce((sum, debt) => sum + Number(debt.current_balance || 0), 0),
    [debts]
  );

  const monthlyDebtInstallments = useMemo(
    () =>
      debts
        .filter(d => d.status !== 'PAID_OFF' && !d.is_third_party_responsibility && Number(d.current_balance || 0) > 0)
        .reduce((sum, d) => sum + Number(d.monthly_payment || 0), 0),
    [debts]
  );

  // Competência selecionada para cartões (usa mês selecionado se for 1..12, ou mês atual se 'ALL')
  const activeFocusMonthKey =
    selectedMonth === 'ALL'
      ? currentMonthKey
      : `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

  const cardsWithMonthlySplit = useMemo(() => {
    return cards.map((card, idx) => {
      const monthItems = cardExpenses.filter(e => {
        if (e.credit_card_id !== card.id) return false;
        const m = e.invoice_month || (e.date ? e.date.slice(0, 7) : '');
        return m === activeFocusMonthKey;
      });

      const hasMonthItems = monthItems.length > 0;
      const titular = hasMonthItems
        ? monthItems.filter(e => !e.third_party_name).reduce((s, e) => s + Math.abs(Number(e.amount || 0)), 0)
        : activeFocusMonthKey === currentMonthKey
          ? Number(card.limit_used || 0)
          : 0;
      const terceiros = hasMonthItems
        ? monthItems.filter(e => Boolean(e.third_party_name)).reduce((s, e) => s + Math.abs(Number(e.amount || 0)), 0)
        : 0;
      const total = titular + terceiros;
      const mat = CARD_MATERIALS[idx % CARD_MATERIALS.length];

      return { card, titular, terceiros, total, mat };
    });
  }, [cards, cardExpenses, activeFocusMonthKey, currentMonthKey]);

  const totalCardUsed = useMemo(
    () => cardsWithMonthlySplit.reduce((s, c) => s + c.total, 0),
    [cardsWithMonthlySplit]
  );
  const totalCardTitular = useMemo(
    () => cardsWithMonthlySplit.reduce((s, c) => s + c.titular, 0),
    [cardsWithMonthlySplit]
  );
  const totalCardTerceiros = useMemo(
    () => cardsWithMonthlySplit.reduce((s, c) => s + c.terceiros, 0),
    [cardsWithMonthlySplit]
  );
  const totalCardLimit = useMemo(
    () => cards.reduce((s, c) => s + Number(c.credit_limit || 0), 0),
    [cards]
  );
  const remainingCardLimit = Math.max(0, totalCardLimit - totalCardUsed);

  const netWorth = reconciledAccountsTotal + totalInvestments - totalCardTitular - totalDebts;
  const grossAssets = Math.max(0, reconciledAccountsTotal) + Math.max(0, totalInvestments);
  const grossLiabilities = totalCardTitular + totalDebts;

  // =========================================================================
  // MOTOR ANALÍTICO MENSAL (12 MESES DO ANO SELECIONADO) & PLURIANUAL
  // =========================================================================
  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear - 1, currentYear, currentYear + 1]);
    transactions.forEach(t => {
      const y = Number((t.date || '').slice(0, 4));
      if (y >= 2020 && y <= 2035) years.add(y);
    });
    cardExpenses.forEach(e => {
      const m = e.invoice_month || (e.date ? e.date.slice(0, 7) : '');
      const y = Number(m.slice(0, 4));
      if (y >= 2020 && y <= 2035) years.add(y);
    });
    return Array.from(years).sort((a, b) => a - b);
  }, [transactions, cardExpenses, currentYear]);

  const monthlySeries = useMemo(() => {
    return Array.from({ length: 12 }, (_, idx) => {
      const mNum = idx + 1;
      const mKey = `${selectedYear}-${String(mNum).padStart(2, '0')}`;

      let income = 0;
      let accountOut = 0;

      for (const tx of transactions) {
        if (!tx.date || !tx.date.startsWith(mKey)) continue;
        if (tx.credit_card_id) continue;
        if (isTransferEntry(tx.description, tx.category_name)) continue;

        const amt = Math.abs(Number(tx.amount || 0));
        if (tx.type === 'INCOME') {
          income += amt;
        } else {
          // Evita contar duas vezes pagamento de fatura se já somamos os gastos do cartão na competência.
          // Gasto feito para terceiros não abate da sua receita.
          if (!isInternalInvoicePayment(tx.description, tx.category_name) && !tx.third_party_name) {
            accountOut += amt;
          }
        }
      }

      let cardOwnOut = 0;
      let cardThirdOut = 0;
      for (const exp of cardExpenses) {
        const expMonth = exp.invoice_month || (exp.date ? exp.date.slice(0, 7) : '');
        if (expMonth !== mKey) continue;
        const amt = Math.abs(Number(exp.amount || 0));
        if (exp.third_party_name) cardThirdOut += amt;
        else cardOwnOut += amt;
      }

      const totalOut = accountOut + cardOwnOut;
      const net = income - totalOut;
      const savingsRate = income > 0 ? (net / income) * 100 : 0;

      return {
        monthNum: mNum,
        key: mKey,
        label: MONTH_SHORT[idx],
        fullLabel: MONTH_FULL[idx],
        income,
        accountOut,
        cardOwnOut,
        cardThirdOut,
        totalOut,
        net,
        savingsRate,
        isCurrentRealMonth: selectedYear === currentYear && mNum === currentMonthIdx + 1,
      };
    });
  }, [transactions, cardExpenses, selectedYear, currentYear, currentMonthIdx]);

  // Comparativo Plurianual (Por Ano)
  const yearlyComparison = useMemo(() => {
    const targetYears = [selectedYear - 2, selectedYear - 1, selectedYear, selectedYear + 1].filter(
      y => y >= 2022 && y <= currentYear + 1
    );
    return targetYears.map(yr => {
      const prefix = `${yr}-`;
      let income = 0;
      let out = 0;

      for (const tx of transactions) {
        if (!tx.date || !tx.date.startsWith(prefix) || tx.credit_card_id) continue;
        if (isTransferEntry(tx.description, tx.category_name)) continue;
        const amt = Math.abs(Number(tx.amount || 0));
        if (tx.type === 'INCOME') income += amt;
        else if (!isInternalInvoicePayment(tx.description, tx.category_name)) out += amt;
      }

      for (const exp of cardExpenses) {
        const expMonth = exp.invoice_month || (exp.date ? exp.date.slice(0, 7) : '');
        if (!expMonth.startsWith(prefix) || exp.third_party_name) continue;
        out += Math.abs(Number(exp.amount || 0));
      }

      return {
        year: yr,
        income,
        out,
        net: income - out,
        savingsRate: income > 0 ? ((income - out) / income) * 100 : 0,
      };
    });
  }, [transactions, cardExpenses, selectedYear, currentYear]);

  // Totais do Período Selecionado (Mês específico ou Ano Inteiro)
  const activePeriodStats = useMemo(() => {
    if (selectedMonth === 'ALL') {
      const inc = monthlySeries.reduce((s, m) => s + m.income, 0);
      const out = monthlySeries.reduce((s, m) => s + m.totalOut, 0);
      const accOut = monthlySeries.reduce((s, m) => s + m.accountOut, 0);
      const crdOut = monthlySeries.reduce((s, m) => s + m.cardOwnOut, 0);
      const net = inc - out;
      return {
        title: `Ano de ${selectedYear}`,
        shortTitle: `${selectedYear}`,
        income: inc,
        totalOut: out,
        accountOut: accOut,
        cardOwnOut: crdOut,
        net,
        savingsRate: inc > 0 ? (net / inc) * 100 : 0,
        prevDiffPct: null as number | null,
      };
    }

    const cur = monthlySeries[selectedMonth - 1];
    const prev = selectedMonth > 1 ? monthlySeries[selectedMonth - 2] : null;
    const prevDiffPct =
      prev && prev.totalOut > 0 ? ((cur.totalOut - prev.totalOut) / prev.totalOut) * 100 : null;

    return {
      title: `${cur.fullLabel} de ${selectedYear}`,
      shortTitle: `${cur.label}/${String(selectedYear).slice(-2)}`,
      income: cur.income,
      totalOut: cur.totalOut,
      accountOut: cur.accountOut,
      cardOwnOut: cur.cardOwnOut,
      net: cur.net,
      savingsRate: cur.savingsRate,
      prevDiffPct,
    };
  }, [selectedMonth, selectedYear, monthlySeries]);

  // =========================================================================
  // ANÁLISE COMPLETA POR CATEGORIA (CONTA + CARTÕES + MÉDIA COMPARATIVA)
  // =========================================================================
  // Cor fixa por categoria (ranking do ano todo): a cor acompanha a categoria, não a posição no mês.
  const categoryColorMap = useMemo(() => {
    const totals = new Map<string, number>();
    const yrPrefix = `${selectedYear}-`;
    for (const tx of transactions) {
      if (!tx.date?.startsWith(yrPrefix) || tx.type !== 'EXPENSE' || tx.credit_card_id || tx.third_party_name) continue;
      if (isTransferEntry(tx.description, tx.category_name) || isInternalInvoicePayment(tx.description, tx.category_name)) continue;
      const c = normalizeCategoryName(tx.category_name);
      totals.set(c, (totals.get(c) || 0) + Math.abs(Number(tx.amount || 0)));
    }
    for (const exp of cardExpenses) {
      const m = exp.invoice_month || (exp.date ? exp.date.slice(0, 7) : '');
      if (!m.startsWith(yrPrefix) || exp.third_party_name) continue;
      const c = normalizeCategoryName(exp.category_name);
      totals.set(c, (totals.get(c) || 0) + Math.abs(Number(exp.amount || 0)));
    }
    const ranked = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]).map(([name]) => name);
    const map = new Map<string, string>();
    ranked.slice(0, CATEGORY_PALETTE.length).forEach((name, i) => map.set(name, CATEGORY_PALETTE[i]));
    return map;
  }, [transactions, cardExpenses, selectedYear, catVersion]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; amount: number; count: number; cardAmt: number; accAmt: number }>();
    const targetPrefix =
      selectedMonth === 'ALL'
        ? `${selectedYear}-`
        : `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

    if (categorySource === 'ALL' || categorySource === 'ACCOUNTS') {
      for (const tx of transactions) {
        if (!tx.date || !tx.date.startsWith(targetPrefix)) continue;
        if (tx.type !== 'EXPENSE' || tx.credit_card_id) continue;
        if (isTransferEntry(tx.description, tx.category_name)) continue;
        if (categorySource === 'ALL' && isInternalInvoicePayment(tx.description, tx.category_name)) continue;
        if (tx.third_party_name) continue;

        const cat = normalizeCategoryName(tx.category_name);
        const amt = Math.abs(Number(tx.amount || 0));
        const existing = map.get(cat) || { name: cat, amount: 0, count: 0, cardAmt: 0, accAmt: 0 };
        existing.amount += amt;
        existing.accAmt += amt;
        existing.count += 1;
        map.set(cat, existing);
      }
    }

    if (categorySource === 'ALL' || categorySource === 'CARDS') {
      for (const exp of cardExpenses) {
        const expMonth = exp.invoice_month || (exp.date ? exp.date.slice(0, 7) : '');
        if (!expMonth.startsWith(targetPrefix)) continue;
        if (exp.third_party_name) continue;

        const cat = normalizeCategoryName(exp.category_name);
        const amt = Math.abs(Number(exp.amount || 0));
        const existing = map.get(cat) || { name: cat, amount: 0, count: 0, cardAmt: 0, accAmt: 0 };
        existing.amount += amt;
        existing.cardAmt += amt;
        existing.count += 1;
        map.set(cat, existing);
      }
    }

    // Média mensal histórica do ano (para comparar se a categoria subiu ou caiu no mês selecionado)
    const activeMonthsInYear = Math.max(
      1,
      monthlySeries.filter(m => m.totalOut > 0 || m.income > 0).length
    );
    const annualCatTotals = new Map<string, number>();
    if (selectedMonth !== 'ALL') {
      const yrPrefix = `${selectedYear}-`;
      for (const tx of transactions) {
        if (!tx.date?.startsWith(yrPrefix) || tx.type !== 'EXPENSE' || tx.credit_card_id || tx.third_party_name)
          continue;
        if (isTransferEntry(tx.description, tx.category_name)) continue;
        if (categorySource === 'CARDS') continue;
        if (categorySource === 'ALL' && isInternalInvoicePayment(tx.description, tx.category_name)) continue;
        const c = normalizeCategoryName(tx.category_name);
        annualCatTotals.set(c, (annualCatTotals.get(c) || 0) + Math.abs(Number(tx.amount || 0)));
      }
      if (categorySource !== 'ACCOUNTS') {
        for (const exp of cardExpenses) {
          const m = exp.invoice_month || (exp.date ? exp.date.slice(0, 7) : '');
          if (!m.startsWith(yrPrefix) || exp.third_party_name) continue;
          const c = normalizeCategoryName(exp.category_name);
          annualCatTotals.set(c, (annualCatTotals.get(c) || 0) + Math.abs(Number(exp.amount || 0)));
        }
      }
    }

    const sorted = Array.from(map.values()).sort((a, b) => b.amount - a.amount);
    const grandTotal = sorted.reduce((s, c) => s + c.amount, 0);

    const topItems = sorted.slice(0, 6);
    const restItems = sorted.slice(6);
    if (restItems.length > 0) {
      topItems.push({
        name: `Outras (${restItems.length})`,
        amount: restItems.reduce((s, c) => s + c.amount, 0),
        count: restItems.reduce((s, c) => s + c.count, 0),
        cardAmt: restItems.reduce((s, c) => s + c.cardAmt, 0),
        accAmt: restItems.reduce((s, c) => s + c.accAmt, 0),
      });
    }

    return {
      total: grandTotal,
      items: topItems.map((item, idx) => {
        const pct = grandTotal > 0 ? (item.amount / grandTotal) * 100 : 0;
        const avgMonthly = (annualCatTotals.get(item.name) || 0) / activeMonthsInYear;
        const vsAvgPct =
          selectedMonth !== 'ALL' && avgMonthly > 10 ? ((item.amount - avgMonthly) / avgMonthly) * 100 : null;
        return {
          ...item,
          pct,
          vsAvgPct,
          color: categoryColorMap.get(item.name) || CATEGORY_OTHER,
        };
      }),
    };
  }, [transactions, cardExpenses, selectedYear, selectedMonth, categorySource, monthlySeries, categoryColorMap, catVersion]);

  // =========================================================================
  // 4 INDICATIVOS ESTRATÉGICOS DE TOMADA DE DECISÃO
  // =========================================================================
  const decisionMetrics = useMemo(() => {
    // Custos fixos provisionados ainda não pagos no mês foco
    const focusFixed = fixedCosts.filter(fc => !isFixedIncome(fc) && isFixedActiveIn(fc, activeFocusMonthKey));
    // Receitas previstas do mês foco que ainda não caíram na conta.
    const pendingIncome = fixedCosts
      .filter(fc => isFixedIncome(fc) && isFixedActiveIn(fc, activeFocusMonthKey) && !fc.paidMonths?.[activeFocusMonthKey])
      .reduce((sum, fc) => sum + fixedAmountFor(fc, activeFocusMonthKey), 0);
    const unpaidFixedCosts = focusFixed.reduce((sum, fc) => {
      const paid = fc.paidMonths?.[activeFocusMonthKey];
      return paid ? sum : sum + fixedAmountFor(fc, activeFocusMonthKey);
    }, 0);
    const totalProvisionedFixed = focusFixed.reduce(
      (sum, fc) => sum + Number(fc.paidMonths?.[activeFocusMonthKey]?.amount ?? fixedAmountFor(fc, activeFocusMonthKey)),
      0
    );

    // Média mensal de receitas e despesas (para estimativa sólida mesmo no dia 1 do mês)
    const populatedMonths = monthlySeries.filter(m => m.income > 0 || m.totalOut > 0);
    const avgMonthlyIncome =
      populatedMonths.length > 0
        ? populatedMonths.reduce((s, m) => s + m.income, 0) / populatedMonths.length
        : activePeriodStats.income;
    const avgMonthlyBurn =
      populatedMonths.length > 0
        ? populatedMonths.reduce((s, m) => s + m.totalOut, 0) / populatedMonths.length
        : Math.max(activePeriodStats.totalOut, totalProvisionedFixed + totalCardTitular + monthlyDebtInstallments);

    // 1. Safe-to-Spend por dia (Orçamento Diário Livre no mês)
    const daysInSelectedMonth =
      selectedMonth === 'ALL'
        ? 30
        : new Date(selectedYear, selectedMonth, 0).getDate();
    const isCurrentMonthView = selectedYear === currentYear && selectedMonth === currentMonthIdx + 1;
    const daysRemaining = isCurrentMonthView
      ? Math.max(1, daysInSelectedMonth - nowObj.getDate() + 1)
      : daysInSelectedMonth;

    const referenceIncome =
      selectedMonth === 'ALL'
        ? activePeriodStats.income
        : pendingIncome > 0
          ? activePeriodStats.income + pendingIncome
          : Math.max(activePeriodStats.income, avgMonthlyIncome);

    const committedRemaining =
      selectedMonth === 'ALL'
        ? activePeriodStats.totalOut
        : activePeriodStats.accountOut + totalCardTitular + unpaidFixedCosts + monthlyDebtInstallments;

    const freeMargin = referenceIncome - committedRemaining;
    const safePerDay =
      selectedMonth === 'ALL'
        ? freeMargin / 12
        : freeMargin / daysRemaining;

    // 2. Comprometimento da Renda (Custos Fixos + Fatura Própria + Parcelas Dívida / Renda)
    const fixedObligations = totalProvisionedFixed + totalCardTitular + monthlyDebtInstallments;
    const commitmentBase = Math.max(referenceIncome, 1);
    const commitmentPct = referenceIncome > 0 ? Math.min(999, (fixedObligations / commitmentBase) * 100) : 0;

    // 3. Reserva / Autonomia em meses (Runway)
    const liquidWealth = Math.max(0, reconciledAccountsTotal) + Math.max(0, totalInvestments);
    const monthlyCostRef = Math.max(avgMonthlyBurn, fixedObligations, 1);
    const runwayMonths = avgMonthlyBurn > 0 || fixedObligations > 0 ? liquidWealth / monthlyCostRef : 0;

    return {
      safePerDay,
      freeMargin,
      daysRemaining,
      isCurrentMonthView,
      unpaidFixedCosts,
      fixedObligations,
      commitmentPct,
      runwayMonths,
      avgMonthlyBurn,
      avgMonthlyIncome,
    };
  }, [
    fixedCosts,
    activeFocusMonthKey,
    monthlySeries,
    activePeriodStats,
    totalCardTitular,
    monthlyDebtInstallments,
    selectedMonth,
    selectedYear,
    currentYear,
    currentMonthIdx,
    nowObj,
    reconciledAccountsTotal,
    totalInvestments,
  ]);

  // Diagnóstico Inteligente — 3 Recomendações Práticas de Decisão
  const smartInsights = useMemo(() => {
    const list: {
      id: string;
      tone: 'green' | 'amber' | 'blue' | 'rose';
      title: string;
      body: string;
      ctaLabel: string;
      ctaHref: string;
    }[] = [];

    const topCat = categoryBreakdown.items[0];
    if (topCat && topCat.amount > 0) {
      const annualSaving15 = topCat.amount * 0.15 * (selectedMonth === 'ALL' ? 1 : 12);
      list.push({
        id: 'cat-focus',
        tone: topCat.pct > 38 ? 'amber' : 'blue',
        title: `Foco #1: ${topCat.name} (${topCat.pct.toFixed(0)}% dos gastos)`,
        body: `Representa R$ ${formatCurrency(topCat.amount, isConcealed)} no período. Reduzir 15% nessa categoria libera R$ ${formatCurrency(annualSaving15, isConcealed)} por ano para investir.`,
        ctaLabel: 'Analisar extrato',
        ctaHref: '/dashboard/transacoes',
      });
    } else {
      list.push({
        id: 'cat-empty',
        tone: 'blue',
        title: 'Categorize seus lançamentos',
        body: 'Registre gastos no extrato ou importe sua fatura de cartão para destravar o mapa de calor por categoria.',
        ctaLabel: 'Registrar agora',
        ctaHref: '/dashboard/transacoes?novo=1',
      });
    }

    if (totalCardTerceiros > 0) {
      const thirdShare = totalCardUsed > 0 ? Math.round((totalCardTerceiros / totalCardUsed) * 100) : 0;
      list.push({
        id: 'card-split',
        tone: 'amber',
        title: `${thirdShare}% da fatura é de terceiros`,
        body: `Dos R$ ${formatCurrency(totalCardUsed, isConcealed)} em faturas, R$ ${formatCurrency(totalCardTerceiros, isConcealed)} são compras de terceiros e R$ ${formatCurrency(totalCardTitular, isConcealed)} são realmente seus.`,
        ctaLabel: 'Cobrar terceiros',
        ctaHref: '/dashboard/terceiros',
      });
    } else if (totalCardLimit > 0) {
      const usedPct = Math.round((totalCardUsed / totalCardLimit) * 100);
      list.push({
        id: 'card-health',
        tone: usedPct > 60 ? 'amber' : 'green',
        title: usedPct > 60 ? `Limite de cartão em ${usedPct}%` : `Uso saudável dos cartões (${usedPct}%)`,
        body: `Fatura própria em R$ ${formatCurrency(totalCardTitular, isConcealed)} com R$ ${formatCurrency(remainingCardLimit, isConcealed)} de limite livre consolidado.`,
        ctaLabel: 'Ver faturas',
        ctaHref: '/dashboard/cartoes',
      });
    } else {
      list.push({
        id: 'card-setup',
        tone: 'green',
        title: 'Controle de faturas futuras',
        body: 'Cadastre seus cartões para separar compras próprias de terceiros e projetar parcelas dos próximos meses.',
        ctaLabel: 'Cadastrar cartão',
        ctaHref: '/dashboard/cartoes?novo=1',
      });
    }

    if (totalDebts > 0 && reconciledAccountsTotal > monthlyDebtInstallments * 2) {
      list.push({
        id: 'debt-action',
        tone: 'green',
        title: 'Oportunidade de amortização',
        body: `Você possui R$ ${formatCurrency(totalDebts, isConcealed)} em dívidas ativas e liquidez em conta. Antecipar parcelas com desconto reduz juros imediatamente.`,
        ctaLabel: 'Simular quitação',
        ctaHref: '/dashboard/dividas',
      });
    } else if (activePeriodStats.net > 0) {
      const suggestedAporte = activePeriodStats.net * 0.6;
      list.push({
        id: 'invest-action',
        tone: 'green',
        title: `Potencial de aporte: R$ ${formatCurrency(suggestedAporte, isConcealed)}`,
        body: `Seu resultado positivo de R$ ${formatCurrency(activePeriodStats.net, isConcealed)} permite direcionar 60% para sua Caixinha/CDB rendendo 100% do CDI.`,
        ctaLabel: 'Fazer aporte',
        ctaHref: '/dashboard/investimentos?novo=1',
      });
    } else {
      list.push({
        id: 'runway-action',
        tone: decisionMetrics.runwayMonths >= 6 ? 'green' : 'rose',
        title:
          decisionMetrics.runwayMonths >= 6
            ? `Reserva sólida (${decisionMetrics.runwayMonths.toFixed(1)} meses)`
            : `Construa sua reserva (${decisionMetrics.runwayMonths.toFixed(1)} de 6 meses)`,
        body:
          decisionMetrics.runwayMonths >= 6
            ? 'Sua liquidez já supera 6 meses do seu custo mensal. Você pode focar em ativos de maior retorno.'
            : 'Priorize acumular 6 meses do seu custo mensal em liquidez diária (Caixinha / Tesouro Selic).',
        ctaLabel: 'Ver carteira',
        ctaHref: '/dashboard/investimentos',
      });
    }

    return list;
  }, [
    categoryBreakdown,
    selectedMonth,
    isConcealed,
    totalCardTerceiros,
    totalCardUsed,
    totalCardTitular,
    totalCardLimit,
    remainingCardLimit,
    totalDebts,
    reconciledAccountsTotal,
    monthlyDebtInstallments,
    activePeriodStats.net,
    decisionMetrics.runwayMonths,
  ]);

  // Últimas transações filtradas (respeitando busca e competência selecionada)
  const filteredRecentTransactions = useMemo(() => {
    const q = query.trim().toLowerCase();
    const targetPrefix =
      selectedMonth === 'ALL'
        ? `${selectedYear}-`
        : `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

    const periodMatched = transactions.filter(tx => (tx.date || '').startsWith(targetPrefix));
    const sourceList = periodMatched.length > 0 || q ? periodMatched : transactions;

    return [...sourceList]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .filter(tx => {
        if (!q) return true;
        return (
          (tx.description || '').toLowerCase().includes(q) ||
          (tx.category_name || '').toLowerCase().includes(q) ||
          (tx.third_party_name || '').toLowerCase().includes(q)
        );
      })
      .slice(0, q ? 12 : 6);
  }, [transactions, query, selectedYear, selectedMonth]);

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
    setDeleteTxError('');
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
      setDeleteTxError((err as Error)?.message || 'Não foi possível excluir. Tente novamente.');
    } finally {
      setDeletingTx(false);
    }
  };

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

  // =========================================================================
  // APRESENTAÇÃO
  // =========================================================================
  const money = (v: number) => `R$ ${formatCurrency(Math.abs(v), isConcealed)}`;
  const signedMoney = (v: number) => `${v < 0 ? '−' : ''}R$ ${formatCurrency(Math.abs(v), isConcealed)}`;

  const isYearView = selectedMonth === 'ALL';
  const periodLabel = isYearView ? `Ano de ${selectedYear}` : `${MONTH_FULL[(selectedMonth as number) - 1]} de ${selectedYear}`;
  const goPrevPeriod = () => {
    if (isYearView) return setSelectedYear(y => y - 1);
    if (selectedMonth === 1) {
      setSelectedYear(y => y - 1);
      setSelectedMonth(12);
    } else setSelectedMonth((selectedMonth as number) - 1);
  };
  const goNextPeriod = () => {
    if (isYearView) return setSelectedYear(y => y + 1);
    if (selectedMonth === 12) {
      setSelectedYear(y => y + 1);
      setSelectedMonth(1);
    } else setSelectedMonth((selectedMonth as number) + 1);
  };
  const isOnCurrentMonth = !isYearView && selectedYear === currentYear && selectedMonth === currentMonthIdx + 1;

  // Escala do gráfico de fluxo (um único eixo, em R$)
  const flowMax = Math.max(1, ...monthlySeries.map(m => Math.max(m.income, m.totalOut)));
  const niceStep = (() => {
    const raw = flowMax / 3;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
  })();
  const flowTop = niceStep * Math.ceil(flowMax / niceStep);
  const flowTicks = [0, 1, 2, 3].map(i => (flowTop / 3) * i).filter(t => t <= flowTop + 0.01);
  const hasFlowData = monthlySeries.some(m => m.income > 0 || m.totalOut > 0);

  const commitmentTone =
    decisionMetrics.commitmentPct >= 80 ? 'danger' : decisionMetrics.commitmentPct >= 50 ? 'warn' : 'good';
  const runwayTone = decisionMetrics.runwayMonths >= 6 ? 'good' : decisionMetrics.runwayMonths >= 3 ? 'warn' : 'danger';
  const cardUsePct = totalCardLimit > 0 ? (totalCardUsed / totalCardLimit) * 100 : 0;
  const cardTone = cardUsePct >= 80 ? 'danger' : cardUsePct >= 50 ? 'warn' : 'good';
  const toneVar = (t: string) => (t === 'danger' ? 'var(--kx-danger)' : t === 'warn' ? 'var(--kx-warn)' : 'var(--kx-good)');
  const toneLabel = (t: string) => (t === 'danger' ? 'Atenção' : t === 'warn' ? 'Cuidado' : 'Saudável');

  const maxCategoryAmount = Math.max(1, ...categoryBreakdown.items.map(i => i.amount));
  const hovered = hoveredMonthBar !== null ? monthlySeries[hoveredMonthBar] : null;

  // =========================================================================
  // VISÃO GERAL v4 — despesas dos últimos 12 meses + previsto, dia a dia, contas a pagar
  // =========================================================================
  const spendingTimeline = useMemo<SpendingPoint[]>(() => {
    const activeDebts = debts.filter(d => !d.is_third_party_responsibility && d.status !== 'PAID_OFF' && Number(d.monthly_payment || 0) > 0);
    // O gráfico acompanha o mês escolhido no topo (em "ano todo", dezembro do ano ou o mês atual).
    const anchorMonthIdx =
      selectedMonth === 'ALL' ? (selectedYear === currentYear ? currentMonthIdx : 11) : selectedMonth - 1;
    const anchorKey = `${selectedYear}-${String(anchorMonthIdx + 1).padStart(2, '0')}`;
    return Array.from({ length: 13 }, (_, i) => {
      const ref = new Date(selectedYear, anchorMonthIdx + i - 6, 1);
      const m = ref.getMonth();
      const key = `${ref.getFullYear()}-${String(m + 1).padStart(2, '0')}`;
      const offset = (ref.getFullYear() - currentYear) * 12 + (m - currentMonthIdx);
      let statement = 0;
      const parts = { cards: 0, fixed: 0, debts: 0, scheduled: 0 };
      for (const tx of transactions) {
        if (!tx.date?.startsWith(key) || !isCountableExpense(tx)) continue;
        const amt = Math.abs(Number(tx.amount || 0));
        if (tx.date > todayIso || tx.is_paid === false) parts.scheduled += amt;
        else statement += amt;
      }
      for (const exp of cardExpenses) {
        if (cardMonthOf(exp) !== key || exp.third_party_name) continue;
        parts.cards += Math.abs(Number(exp.amount || 0));
      }
      if (offset >= 0) {
        for (const fc of fixedCosts) {
          if (!isFixedIncome(fc) && isFixedActiveIn(fc, key) && !fc.paidMonths?.[key]) parts.fixed += fixedAmountFor(fc, key);
        }
        for (const d of activeDebts) {
          if (key < debtStartKey(d) || debtPaidIn(d, key)) continue;
          const total = Number(d.total_installments || 0);
          const remaining = total - Number(d.paid_installments || 0);
          // Contrato que só começa no futuro (ex.: financiamento após as chaves): conta a partir do início.
          const start = debtStartKey(d);
          const anchor = start && start > currentMonthKey ? start : currentMonthKey;
          const rel = monthsDiff(anchor, key);
          if (total <= 0 || rel < remaining + (anchor === currentMonthKey && debtPaidIn(d, currentMonthKey) ? 1 : 0)) parts.debts += Number(d.monthly_payment || 0);
        }
      }
      // Fatura de mês passado ou atual já é gasto; nos meses seguintes ainda é compromisso.
      let cardsSpent = 0;
      if (offset <= 0) {
        cardsSpent = parts.cards;
        parts.cards = 0;
      }
      if (offset < 0) {
        statement += parts.scheduled;
        parts.scheduled = parts.fixed = parts.debts = 0;
      }
      const provisioned = parts.cards + parts.fixed + parts.debts + parts.scheduled;
      return {
        key,
        offset,
        realized: statement + cardsSpent,
        realizedParts: { statement, cards: cardsSpent },
        provisioned,
        parts,
        selected: key === anchorKey,
        label: m === 0 ? `Jan ${String(ref.getFullYear()).slice(2)}` : MONTH_SHORT[m],
        fullLabel: `${MONTH_FULL[m]} de ${ref.getFullYear()}`,
      };
    });
  }, [transactions, cardExpenses, fixedCosts, debts, currentYear, currentMonthIdx, currentMonthKey, todayIso, selectedYear, selectedMonth]);



  const dueThisMonth = useMemo(() => {
    const today = nowObj.getDate();
    const list: { id: string; day: number; name: string; sub: string; amount: number; overdue: boolean }[] = [];
    fixedCosts.forEach(fc => {
      if (isFixedIncome(fc) || !isFixedActiveIn(fc, currentMonthKey) || fc.paidMonths?.[currentMonthKey]) return;
      const day = Number(fc.dueDay || 1);
      list.push({ id: `fc-${fc.id}`, day, name: fc.name, sub: 'Conta fixa', amount: fixedAmountFor(fc, currentMonthKey), overdue: day < today });
    });
    cards.forEach(card => {
      const amount = cardExpenses
        .filter(e => e.credit_card_id === card.id && !e.third_party_name && cardMonthOf(e) === currentMonthKey)
        .reduce((s, e) => s + Math.abs(Number(e.amount || 0)), 0);
      const day = Number(card.due_day || 0);
      if (amount > 0 && day >= today) {
        list.push({ id: `cc-${card.id}`, day, name: `Fatura ${card.name}`, sub: card.last_digits ? `cartão final ${card.last_digits}` : 'Cartão', amount, overdue: false });
      }
    });
    debts
      .filter(d => d.status !== "PAID_OFF" && !d.is_third_party_responsibility && Number(d.monthly_payment || 0) > 0)
      .filter(d => debtStartKey(d) <= currentMonthKey && !debtPaidIn(d, currentMonthKey))
      .forEach(d => {
        const day = Number(d.due_day || 0);
        if (day >= today) list.push({ id: `db-${d.id}`, day, name: d.name, sub: 'Parcela de dívida', amount: Number(d.monthly_payment || 0), overdue: false });
      });
    transactions.forEach(tx => {
      if (!tx.date?.startsWith(currentMonthKey) || !isCountableExpense(tx)) return;
      if (!(tx.date > todayIso || tx.is_paid === false)) return;
      const day = Number(tx.date.slice(8, 10));
      list.push({ id: `tx-${tx.id}`, day, name: tx.description, sub: tx.category_name || 'Agendado', amount: Math.abs(Number(tx.amount || 0)), overdue: day < today });
    });
    return list.sort((a, b) => a.day - b.day);
  }, [fixedCosts, cards, cardExpenses, debts, transactions, currentMonthKey, todayIso, nowObj]);

  const daysInCurrentMonth = new Date(currentYear, currentMonthIdx + 1, 0).getDate();
  // Dia a dia acompanha o mês escolhido no topo ("ano todo" usa o mês atual).
  const dayMonthIdx = selectedMonth === 'ALL' ? currentMonthIdx : selectedMonth - 1;
  const dayYear = selectedMonth === 'ALL' ? currentYear : selectedYear;
  const dayMonthKey = `${dayYear}-${String(dayMonthIdx + 1).padStart(2, '0')}`;
  const dayIsCurrent = dayMonthKey === currentMonthKey;
  const daysInDayMonth = new Date(dayYear, dayMonthIdx + 1, 0).getDate();
  // Mês passado: todos os dias já aconteceram; mês futuro: nenhum.
  const dayToday = dayIsCurrent ? nowObj.getDate() : dayMonthKey < currentMonthKey ? daysInDayMonth + 1 : 0;
  const dailySpend = useMemo(() => {
    const arr = Array.from({ length: daysInDayMonth }, () => 0);
    for (const tx of transactions) {
      if (!tx.date?.startsWith(dayMonthKey) || tx.date > todayIso || tx.is_paid === false || !isCountableExpense(tx)) continue;
      arr[Number(tx.date.slice(8, 10)) - 1] += Math.abs(Number(tx.amount || 0));
    }
    for (const exp of cardExpenses) {
      if (!exp.date?.startsWith(dayMonthKey) || exp.third_party_name || exp.date > todayIso) continue;
      arr[Number(exp.date.slice(8, 10)) - 1] += Math.abs(Number(exp.amount || 0));
    }
    return arr;
  }, [transactions, cardExpenses, dayMonthKey, todayIso, daysInDayMonth]);


  const dueTotal = dueThisMonth.reduce((s, d) => s + d.amount, 0);
  const daysLeft = Math.max(1, daysInCurrentMonth - nowObj.getDate() + 1);
  const freePerDay = Math.max(0, (reconciledAccountsTotal - dueTotal) / daysLeft);
  const currentPoint = spendingTimeline.find(p => p.selected) || spendingTimeline.find(p => p.offset === 0);
  // Previsão do mês: receita (recebida + prevista) menos seus gastos (feitos + a pagar). Terceiros ficam de fora.
  const forecastKey = currentPoint?.key || currentMonthKey;
  const incomeReceived = transactions
    .filter(tx => tx.type === 'INCOME' && tx.date?.startsWith(forecastKey) && !tx.third_party_name && !isTransferEntry(tx.description, tx.category_name))
    .reduce((s, tx) => s + Math.abs(Number(tx.amount || 0)), 0);
  const incomePending = fixedCosts
    .filter(fc => isFixedIncome(fc) && isFixedActiveIn(fc, forecastKey) && !fc.paidMonths?.[forecastKey])
    .reduce((s, fc) => s + fixedAmountFor(fc, forecastKey), 0);
  const monthSpendTotal = (currentPoint?.realized || 0) + (currentPoint?.provisioned || 0);
  const monthLeftover = incomeReceived + incomePending - monthSpendTotal;
  const nextDue = dueThisMonth.find(d => !d.overdue);
  const overdueCount = dueThisMonth.filter(d => d.overdue).length;

  const recentFiltered = filteredRecentTransactions.filter(tx =>
    txFilter === 'ALL' ? true : txFilter === 'INCOME' ? tx.type === 'INCOME' : tx.type !== 'INCOME'
  );
  const accountNameOf = (tx: DbTransaction) =>
    (tx.credit_card_id && cards.find(c => c.id === tx.credit_card_id)?.name) ||
    (tx.account_id && accounts.find(a => a.id === tx.account_id)?.name) ||
    '—';
  const upCategories = categoryBreakdown.items.filter(i => i.vsAvgPct !== null && i.vsAvgPct >= 10);

  const moneyParts = (v: number) => {
    if (isConcealed) return <>R$ •••••</>;
    const [int, dec] = Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(',');
    return <>{v < 0 ? '−' : ''}R$ {int}<small>,{dec}</small></>;
  };
  const dayWord = (day: number) => {
    const diff = day - nowObj.getDate();
    return diff <= 0 ? 'hoje' : diff === 1 ? 'amanhã' : `em ${diff} dias`;
  };

  const walletCards = cardsWithMonthlySplit.slice(0, 3);
  const frontCard = walletCards[cardOrder[0] ?? 0];

  return (
    <div className="ov pb-16">
      {/* CELULAR: tela inicial simples — saldo, ações, atalhos, destaque do mês */}
      <div className="kxm-home mb-6">
        <Link href="/dashboard/transacoes" className="kxm-balance kxm-a-bal">
          <span className="min-w-0">
            <small>Saldo em contas</small>
            <b>{isConcealed ? 'R$ •••••' : money(reconciledAccountsTotal)}</b>
            <p>{accounts.length} {accounts.length === 1 ? 'conta' : 'contas'} · livre por dia {isConcealed ? '•••' : money(freePerDay)}</p>
          </span>
          <ChevronRight size={22} className="shrink-0 text-[var(--kaxxa-muted)]" />
        </Link>

        <div className="kxm-actions kxm-a-act">
          <Link href="/dashboard/transacoes?novo=1" className="kxm-pill"><Plus size={17} strokeWidth={2.4} />Lançar</Link>
          <Link href="/dashboard/consolidado" className="kxm-pill">Pagar</Link>
          <Link href="/dashboard/cartoes" className="kxm-pill">Cartões</Link>
        </div>

        <nav className="kxm-tiles kxm-a-til" aria-label="Atalhos">
          {[
            { href: '/dashboard/consolidado', icon: Layers, label: 'Contas do mês' },
            { href: '/dashboard/dividas', icon: Landmark, label: 'Dívidas' },
            { href: '/dashboard/investimentos', icon: TrendingUp, label: 'Investi­mentos' },
            { href: '/dashboard/terceiros', icon: Wallet, label: 'Terceiros' },
            { href: '/dashboard/calendario', icon: Calendar, label: 'Calendário' },
            { href: '/dashboard/metas', icon: Target, label: 'Hábitos' },
          ].map(t => (
            <Link key={t.href} href={t.href} className="kxm-tile">
              <t.icon size={24} strokeWidth={1.7} />
              <span>{t.label}</span>
            </Link>
          ))}
        </nav>

        <Link href="/dashboard/consolidado" className="kxm-hero kxm-a-hero">
          <small>A pagar até o fim do mês</small>
          <b>{isConcealed ? 'R$ •••' : money(dueTotal)}</b>
          <p>
            {dueThisMonth.length === 0
              ? 'Nada pendente este mês'
              : `${dueThisMonth.length} ${dueThisMonth.length === 1 ? 'conta' : 'contas'}${nextDue ? ` · próxima ${dayWord(nextDue.day)}` : ''}${overdueCount > 0 ? ` · ${overdueCount} atrasada${overdueCount > 1 ? 's' : ''}` : ''}`}
          </p>
          <span className="kxm-cta">Ver contas do mês <ArrowRight size={16} /></span>
        </Link>

        <section className="kxm-card kxm-a-month">
          <h3>{currentPoint?.fullLabel || MONTH_FULL[currentMonthIdx]}</h3>
          <dl className="kxm-stats">
            <div><dt>Receitas{incomePending > 0 ? ' (com previstas)' : ''}</dt><dd>{isConcealed ? '•••' : money(incomeReceived + incomePending)}</dd></div>
            <div><dt>Seus gastos no mês</dt><dd>{isConcealed ? '•••' : money(monthSpendTotal)}</dd></div>
            <div><dt>Gasto até agora</dt><dd>{isConcealed ? '•••' : money(currentPoint?.realized || 0)}</dd></div>
            <div><dt>Sobra prevista</dt><dd style={{ color: monthLeftover >= 0 ? 'var(--kx-good)' : 'var(--kx-warn)' }}>{isConcealed ? '•••' : money(monthLeftover)}</dd></div>
          </dl>
          {incomePending > 0 && <p className="mt-2 text-[12px] text-[var(--kaxxa-muted)]">Inclui {isConcealed ? '•••' : money(incomePending)} a receber. Gastos de terceiros não entram.</p>}
        </section>

        {dueThisMonth.length > 0 && (
          <section className="kxm-card kxm-a-due">
            <h3>Próximos vencimentos</h3>
            <ul className="kxm-due">
              {dueThisMonth.filter(d => !d.overdue).slice(0, 4).map(item => (
                <li key={item.id}>
                  <span className="d">{item.day}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-[var(--kaxxa-ink)]">{item.name}</span>
                    <small className="block truncate text-[12px] text-[var(--kaxxa-muted)]">{item.sub}</small>
                  </span>
                  <b className="font-semibold tabular-nums text-[var(--kaxxa-ink)]">{isConcealed ? '•••' : money(item.amount)}</b>
                </li>
              ))}
            </ul>
          </section>
        )}

        <h2 className="kxm-a-ana text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--kaxxa-muted)] pt-2">Análises</h2>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1 mb-6">

        <div className="ov-month">
          <button type="button" onClick={goPrevPeriod} aria-label="Mês anterior"><ChevronLeft size={15} /></button>
          <span>{periodLabel}</span>
          <button type="button" onClick={goNextPeriod} aria-label="Próximo mês"><ChevronRight size={15} /></button>
        </div>
        {!isOnCurrentMonth && (
          <button type="button" className="ov-btn" onClick={() => { setSelectedYear(currentYear); setSelectedMonth(currentMonthIdx + 1); }}>Hoje</button>
        )}
        <Link href="/dashboard/transacoes?novo=1" className="ov-primary hidden"><Plus size={15} />Lançar</Link>
      </div>

      {/* RESUMO */}
      <dl className="ov-sum hidden">
        <div>
          <dt>Disponível hoje</dt>
          <dd>{moneyParts(reconciledAccountsTotal)}</dd>
          <p>em {accounts.length} {accounts.length === 1 ? 'conta' : 'contas'}</p>
        </div>
        <div>
          <dt>Gasto em {(currentPoint?.fullLabel || MONTH_FULL[currentMonthIdx]).toLowerCase()}</dt>
          <dd>{moneyParts(currentPoint?.realized || 0)}</dd>
          <p>de {money((currentPoint?.realized || 0) + (currentPoint?.provisioned || 0))} {(currentPoint?.offset ?? 0) < 0 ? "no total" : "previstos no mês"}</p>
        </div>
        <div>
          <dt>A pagar até o fim do mês</dt>
          <dd>{moneyParts(dueTotal)}</dd>
          <p>
            {dueThisMonth.length} {dueThisMonth.length === 1 ? 'conta' : 'contas'}
            {nextDue ? ` · próxima ${dayWord(nextDue.day)}` : ''}
            {overdueCount > 0 ? ` · ${overdueCount} atrasada${overdueCount > 1 ? 's' : ''}` : ''}
          </p>
        </div>
        <div>
          <dt>Livre por dia</dt>
          <dd className="ov-pos">{moneyParts(freePerDay)}</dd>
          <p>pelos próximos {daysLeft} dias</p>
        </div>
      </dl>

      {/* DESPESAS POR MÊS + CARTÕES */}
      <div className="ov-row lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="ov-sec">
          <header className="ov-head">
            <h2>Despesas por mês</h2>
            <span>6 meses realizados · próximos 6 com o que já está previsto</span>
          </header>
          {chartsReady ? <SpendingTimeline points={spendingTimeline} concealed={isConcealed} /> : <ChartSkeleton height={280} />}
          <div className="ov-legend">
            <span><i className="ov-sw" style={{ background: 'var(--kaxxa-accent)' }} />Gasto realizado</span>
            {FORECAST_SERIES.map(s => (
              <span key={s.key}><i className="ov-sw" style={{ background: s.color, opacity: 0.55 }} />{s.label}</span>
            ))}
            <span><i className="ov-line" style={{ borderTopStyle: 'dotted', borderColor: 'var(--kaxxa-muted)' }} />Média dos últimos meses</span>
          </div>

        </section>

        <section className="ov-sec">
          <header className="ov-head">
            <h2>Cartões</h2>
            <Link href="/dashboard/cartoes" className="ov-link">Ver faturas</Link>
          </header>
          {walletCards.length === 0 ? (
            <div className="py-10 text-center">
              <CreditCard size={20} className="mx-auto text-[var(--kaxxa-muted)]" />
              <p className="text-[13px] text-[var(--kaxxa-muted)] mt-2">Cadastre um cartão para acompanhar faturas e limite.</p>
              <Link href="/dashboard/cartoes?novo=1" className="ov-link mt-2 inline-block">Cadastrar cartão</Link>
            </div>
          ) : (
            <>
              <div className="kaxxa-3d-stage relative h-[214px] mt-1">
                <div className="kaxxa-3d-stack absolute left-1/2 top-[56%]">
                  {walletCards.map((item, i) => {
                    const pos = cardOrder.indexOf(i);
                    return (
                      <div
                        key={item.card.id}
                        data-pos={pos < 0 ? 2 : pos}
                        onClick={() => setCardOrder([i, ...cardOrder.filter(x => x !== i)])}
                        className={`kaxxa-3d-card ${item.mat.cls} p-4 flex flex-col justify-between`}
                      >
                        <span className="kaxxa-card-sheen" />
                        <div className="flex items-center justify-between text-[12px] font-medium opacity-90">
                          <span className="truncate">{item.card.name}</span>
                          <span className="opacity-80">{item.card.brand || item.card.bank}</span>
                        </div>
                        <span className="text-[13px] tracking-[0.16em] opacity-85">•••• {item.card.last_digits || '0000'}</span>
                        <div className="flex items-end justify-between text-[11px] opacity-85">
                          <span>Fatura atual<b className="block text-[15px] font-medium opacity-100 tabular-nums">{money(item.titular)}</b></span>
                          <span>vence dia {item.card.due_day || '—'}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              {frontCard && (() => {
                const limit = Number(frontCard.card.credit_limit || 0);
                const used = frontCard.total;
                const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
                return (
                  <div className="mt-2">
                    <div className="flex justify-between text-[12.5px] text-[var(--kaxxa-muted)]">
                      <span>Limite usado</span>
                      <span className="tabular-nums">{pct.toFixed(0)}% de {money(limit)}</span>
                    </div>
                    <div className="ov-bar mt-1.5"><i style={{ width: `${pct}%`, background: pct >= 80 ? 'var(--kx-danger)' : pct >= 50 ? 'var(--kx-warn)' : 'var(--kaxxa-accent)' }} /></div>
                    <dl className="ov-kv mt-3">
                      <div><dt>Fecha dia</dt><dd>{frontCard.card.closing_day || '—'}</dd></div>
                      <div><dt>Vence dia</dt><dd>{frontCard.card.due_day || '—'}</dd></div>
                      {frontCard.terceiros > 0 && <div><dt>De terceiros</dt><dd>{money(frontCard.terceiros)}</dd></div>}
                      <div><dt>Disponível</dt><dd>{money(Math.max(0, limit - used))}</dd></div>
                    </dl>
                  </div>
                );
              })()}
            </>
          )}
        </section>
      </div>

      {/* DIA A DIA + CATEGORIAS */}
      <div className="ov-row lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className="ov-sec">
          <header className="ov-head">
            <h2>Dia a dia</h2>
            <span>quanto saiu em cada dia de {MONTH_FULL[dayMonthIdx].toLowerCase()}{dayIsCurrent ? " · barras claras = livre por dia" : ""}</span>
          </header>
          {!chartsReady ? <ChartSkeleton height={200} /> : <DailySpendChart
            days={dailySpend}
            today={dayToday}
            freePerDay={dayIsCurrent ? freePerDay : 0}
            dueDays={!dayIsCurrent ? [] : dueThisMonth.filter(d => !d.overdue).map(d => ({ day: d.day, name: d.name, amount: d.amount }))}
            monthLabel={MONTH_FULL[dayMonthIdx].toLowerCase()}
            concealed={isConcealed}
          />}
          <div className="ov-legend">
            <span><i className="ov-sw" style={{ background: 'var(--kaxxa-ink)', opacity: 0.78 }} />Gasto do dia</span>
            <span><i className="ov-sw" style={{ background: 'var(--kaxxa-accent)' }} />Hoje</span>
            <span><i className="ov-sw" style={{ background: 'var(--kaxxa-accent)', opacity: 0.25 }} />Livre por dia</span>
            <span><i className="ov-sw rounded-full" style={{ background: 'var(--kx-warn)', width: 7, height: 7 }} />Conta a vencer</span>
          </div>
        </section>

        <section className="ov-sec">
          <header className="ov-head">
            <h2>Gastos por categoria</h2>
          </header>
          {!chartsReady ? (
            <ChartSkeleton height={176} />
          ) : categoryBreakdown.items.length === 0 ? (
            <p className="text-[13px] text-[var(--kaxxa-muted)] py-8">Sem despesas categorizadas em {periodLabel.toLowerCase()}.</p>
          ) : (
            <>
              <div className="flex items-center gap-5 pt-1">
                <CategoryPie
                  items={categoryBreakdown.items}
                  total={categoryBreakdown.total}
                  mode="donut"
                  active={hoveredCatIdx}
                  onActive={setHoveredCatIdx}
                  concealed={isConcealed}
                  caption={periodLabel}
                />
                <ul className="flex-1 min-w-0" onMouseLeave={() => setHoveredCatIdx(null)}>
                  {categoryBreakdown.items.map((item, i) => (
                    <li
                      key={item.name}
                      onMouseEnter={() => setHoveredCatIdx(i)}
                      className={`ov-cat ${hoveredCatIdx === i ? 'is-on' : ''}`}
                    >
                      <i style={{ background: item.color }} />
                      <span className="truncate">{item.name}</span>
                      <span className="tabular-nums">{isConcealed ? '•••' : formatCompact(item.amount, false)}</span>
                      <span className="ov-muted tabular-nums">{item.pct.toFixed(0)}%</span>
                      <span className="ov-cat-bar"><b style={{ width: `${Math.max(2, item.pct)}%`, background: item.color }} /></span>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="ov-note">
                {upCategories.length > 0
                  ? <><span style={{ color: 'var(--kx-warn)' }}>●</span> {upCategories.slice(0, 2).map(c => `${c.name} ${Math.round(c.vsAvgPct || 0)}% acima`).join(' · ')} da média do ano</>
                  : 'Categorias dentro da média do ano.'}
              </p>
            </>
          )}
        </section>
      </div>

      {/* A PAGAR + MOVIMENTAÇÕES */}
      <div className="ov-row lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <section className="ov-sec">
          <header className="ov-head">
            <h2>A pagar este mês</h2>
            <Link href="/dashboard/configuracoes" className="ov-link">Contas fixas</Link>
          </header>
          {dueThisMonth.length === 0 ? (
            <p className="text-[13px] text-[var(--kaxxa-muted)] py-6">Nada pendente até o fim do mês.</p>
          ) : (
            <ul>
              {dueThisMonth.map(item => (
                <li key={item.id} className="ov-due">
                  <span className="ov-day"><b>{item.day}</b><small>{MONTH_SHORT[currentMonthIdx].toLowerCase()}</small></span>
                  <span className="min-w-0">
                    <span className="block truncate text-[var(--kaxxa-ink)]">{item.name}</span>
                    <small className="block truncate">{item.sub}</small>
                  </span>
                  <span className="text-right">
                    <span className="block tabular-nums text-[var(--kaxxa-ink)]">{money(item.amount)}</span>
                    <small className="block" style={{ color: item.overdue ? 'var(--kx-danger)' : item.day - nowObj.getDate() <= 5 ? 'var(--kx-warn)' : undefined }}>
                      {item.overdue ? 'atrasada' : dayWord(item.day)}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="ov-total"><span>Total a pagar</span><b className="tabular-nums">{money(dueTotal)}</b></div>
        </section>

        <section className="ov-sec">
          <header className="ov-head">
            <h2>Movimentações</h2>
            <div className="ov-seg ml-auto" role="group" aria-label="Filtrar movimentações">
              {(['ALL', 'INCOME', 'EXPENSE'] as const).map(f => (
                <button key={f} type="button" aria-pressed={txFilter === f} onClick={() => setTxFilter(f)}>
                  {f === 'ALL' ? 'Tudo' : f === 'INCOME' ? 'Entradas' : 'Saídas'}
                </button>
              ))}
            </div>
            <label className="ov-search">
              <Search size={13} />
              <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar" aria-label="Buscar movimentações" />
            </label>
          </header>
          {recentFiltered.length === 0 ? (
            <p className="text-[13px] text-[var(--kaxxa-muted)] py-6">Nenhuma movimentação {query ? 'encontrada' : 'neste período'}.</p>
          ) : (
            <table className="ov-table">
              <thead>
                <tr><th>Descrição</th><th>Categoria</th><th>Conta</th><th>Data</th><th className="text-right">Valor</th><th aria-label="Ações" /></tr>
              </thead>
              <tbody>
                {recentFiltered.map(tx => {
                  const income = tx.type === 'INCOME';
                  const color = categoryColorMap.get(normalizeCategoryName(tx.category_name)) || CATEGORY_OTHER;
                  return (
                    <tr key={tx.id} className="group">
                      <td className="truncate max-w-[220px] text-[var(--kaxxa-ink)]">{tx.description}</td>
                      <td><span className="ov-pill"><i style={{ background: income ? 'var(--kaxxa-accent)' : color }} />{tx.category_name || (income ? 'Receita' : 'Sem categoria')}</span></td>
                      <td className="ov-muted truncate max-w-[140px]">{accountNameOf(tx)}</td>
                      <td className="ov-muted whitespace-nowrap">{tx.date ? `${tx.date.slice(8, 10)}/${tx.date.slice(5, 7)}` : '—'}</td>
                      <td className={`text-right tabular-nums whitespace-nowrap ${income ? 'ov-pos' : ''}`}>{income ? '+' : '−'}{money(Number(tx.amount || 0))}</td>
                      <td className="w-8 text-right">
                        <button
                          type="button"
                          onClick={() => { setDeleteTxError(''); setDeleteTxTarget(tx); }}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-[var(--kaxxa-muted)] hover:text-[var(--kx-danger)] transition-opacity"
                          aria-label={`Excluir ${tx.description}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <Link href="/dashboard/transacoes" className="ov-link inline-flex items-center gap-1 mt-3">Extrato completo <ArrowRight size={13} /></Link>
        </section>
      </div>

      {/* MODAL DE EXCLUSÃO */}
      {deleteTxTarget && (
        <PortalModal>
          <div
            className="fixed inset-0 z-[99999] bg-black/50 flex items-center justify-center p-4"
            onClick={() => !deletingTx && setDeleteTxTarget(null)}
          >
            <div
              onClick={e => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              className="w-full max-w-sm rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] p-5 shadow-2xl space-y-4"
            >
              <div>
                <h3 className="text-[15px] font-semibold text-[var(--kaxxa-ink)]">Excluir lançamento?</h3>
                <p className="text-[13px] text-[var(--kaxxa-muted)] mt-1">
                  &ldquo;{deleteTxTarget.description}&rdquo; · R$ {formatCurrency(Math.abs(Number(deleteTxTarget.amount || 0)), false)}
                </p>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-2">Essa ação não pode ser desfeita.</p>
              </div>
              {deleteTxError && (
                <p role="alert" className="text-xs rounded-lg px-3 py-2" style={{ background: 'var(--kx-danger-soft)', color: 'var(--kx-danger)' }}>
                  {deleteTxError}
                </p>
              )}
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => handleConfirmDeleteTransaction('SINGLE')}
                  className="w-full h-9 rounded-lg text-white text-[13px] font-semibold disabled:opacity-60"
                  style={{ background: 'var(--kx-danger)' }}
                >
                  {deletingTx ? 'Excluindo…' : 'Excluir este lançamento'}
                </button>
                {relatedDeleteTransactions.length > 1 && (
                  <button
                    type="button"
                    disabled={deletingTx}
                    onClick={() => handleConfirmDeleteTransaction('ALL')}
                    className="w-full h-9 rounded-lg text-[13px] font-semibold disabled:opacity-60"
                    style={{ background: 'var(--kx-danger-soft)', color: 'var(--kx-danger)' }}
                  >
                    Excluir os {relatedDeleteTransactions.length} lançamentos iguais
                  </button>
                )}
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => setDeleteTxTarget(null)}
                  className="w-full h-9 rounded-lg bg-[var(--kaxxa-surface-muted)] text-[13px] font-medium text-[var(--kaxxa-ink)]"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
