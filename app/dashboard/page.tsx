'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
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
import { fixedCostsService, FixedCostItem } from '@/lib/services/fixedCosts';
import { habitsService, HabitCheckStatus, HabitGoal } from '@/lib/services/habits';
import { usePrivacy } from '@/app/contexts/PrivacyContext';
import { KaxxaKLogo } from '@/app/components/KaxxaLogo';
import { PortalModal } from '@/app/components/PortalModal';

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

const CATEGORY_PALETTE = [
  '#10B981', // Emerald
  '#3B82F6', // Sapphire
  '#F59E0B', // Amber
  '#8B5CF6', // Violet
  '#F43F5E', // Coral Rose
  '#06B6D4', // Cyan
  '#EC4899', // Pink
  '#64748B', // Slate
];

const CARD_MATERIALS = [
  { cls: 'kaxxa-card-titanium', dot: '#1A1C1B' },
  { cls: 'kaxxa-card-emerald', dot: '#0F6E4A' },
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
  if (clean.includes('/')) {
    return clean.split('/')[0].trim() || clean;
  }
  return clean;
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
          transactionsService.fetchTransactions(400),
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
          // Evita contar duas vezes pagamento de fatura se já somamos os gastos do cartão na competência
          if (!isInternalInvoicePayment(tx.description, tx.category_name)) {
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
          color: CATEGORY_PALETTE[idx % CATEGORY_PALETTE.length],
        };
      }),
    };
  }, [transactions, cardExpenses, selectedYear, selectedMonth, categorySource, monthlySeries]);

  // =========================================================================
  // 4 INDICATIVOS ESTRATÉGICOS DE TOMADA DE DECISÃO
  // =========================================================================
  const decisionMetrics = useMemo(() => {
    // Custos fixos provisionados ainda não pagos no mês foco
    const unpaidFixedCosts = fixedCosts.reduce((sum, fc) => {
      const paid = fc.paidMonths?.[activeFocusMonthKey];
      return paid ? sum : sum + Number(fc.estimatedAmount || 0);
    }, 0);
    const totalProvisionedFixed = fixedCosts.reduce(
      (sum, fc) => sum + Number(fc.paidMonths?.[activeFocusMonthKey]?.amount ?? fc.estimatedAmount ?? 0),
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
      tone: 'emerald' | 'amber' | 'blue' | 'rose';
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
        tone: usedPct > 60 ? 'amber' : 'emerald',
        title: usedPct > 60 ? `Limite de cartão em ${usedPct}%` : `Uso saudável dos cartões (${usedPct}%)`,
        body: `Fatura própria em R$ ${formatCurrency(totalCardTitular, isConcealed)} com R$ ${formatCurrency(remainingCardLimit, isConcealed)} de limite livre consolidado.`,
        ctaLabel: 'Ver faturas',
        ctaHref: '/dashboard/cartoes',
      });
    } else {
      list.push({
        id: 'card-setup',
        tone: 'emerald',
        title: 'Controle de faturas futuras',
        body: 'Cadastre seus cartões para separar compras próprias de terceiros e projetar parcelas dos próximos meses.',
        ctaLabel: 'Cadastrar cartão',
        ctaHref: '/dashboard/cartoes?novo=1',
      });
    }

    if (totalDebts > 0 && reconciledAccountsTotal > monthlyDebtInstallments * 2) {
      list.push({
        id: 'debt-action',
        tone: 'emerald',
        title: 'Oportunidade de amortização',
        body: `Você possui R$ ${formatCurrency(totalDebts, isConcealed)} em dívidas ativas e liquidez em conta. Antecipar parcelas com desconto reduz juros imediatamente.`,
        ctaLabel: 'Simular quitação',
        ctaHref: '/dashboard/dividas',
      });
    } else if (activePeriodStats.net > 0) {
      const suggestedAporte = activePeriodStats.net * 0.6;
      list.push({
        id: 'invest-action',
        tone: 'emerald',
        title: `Potencial de aporte: R$ ${formatCurrency(suggestedAporte, isConcealed)}`,
        body: `Seu resultado positivo de R$ ${formatCurrency(activePeriodStats.net, isConcealed)} permite direcionar 60% para sua Caixinha/CDB rendendo 100% do CDI.`,
        ctaLabel: 'Fazer aporte',
        ctaHref: '/dashboard/investimentos?novo=1',
      });
    } else {
      list.push({
        id: 'runway-action',
        tone: decisionMetrics.runwayMonths >= 6 ? 'emerald' : 'rose',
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
  const selectedCardData = stackCards[cardOrder[0]] || cardsWithMonthlySplit[0] || null;

  const netWorthSign = netWorth < 0 ? '−' : '';
  const netWorthAbsStr = isConcealed
    ? '•••••'
    : Math.abs(netWorth).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const [nwIntPart, nwCentsPart] = isConcealed ? ['•••••', ''] : netWorthAbsStr.split(',');

  return (
    <div className="space-y-5 pb-10">
      <section className="kaxxa-page-intro flex flex-wrap items-end justify-between gap-4 pt-2 pb-1">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[.16em] kaxxa-accent-text">
            <Sparkles size={13} /> Inteligência financeira
          </div>
          <h1 className="mt-1.5 text-[30px] sm:text-[36px] leading-tight font-semibold tracking-[-.045em] text-[var(--kaxxa-ink)]">Visão geral</h1>
          <p className="mt-1 text-sm text-[var(--kaxxa-muted)]">Seu patrimônio, seu mês e as decisões que vêm pela frente.</p>
        </div>
        <Link href="/dashboard/transacoes?novo=1" className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--kaxxa-accent)] px-4 text-sm font-semibold text-white shadow-sm hover:brightness-105">
          <Plus size={16} /> Novo lançamento
        </Link>
      </section>
      {/* =========================================================================
          BARRA SUPERIOR DE COMANDO TEMPORAL (ANO + MESES ORGANIZADOS)
      ========================================================================= */}
      <section className="kaxxa-spring-in kaxxa-card p-3 sm:p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center justify-between sm:justify-start gap-2.5 shrink-0">
          {/* Seletor de Ano */}
          <div className="inline-flex items-center gap-1 h-9 px-1.5 rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border-strong)]">
            <button
              type="button"
              onClick={() => setSelectedYear(y => y - 1)}
              className="w-6 h-6 rounded-lg flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface)] transition-colors"
              aria-label="Ano anterior"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="px-2 text-xs font-bold text-[var(--kaxxa-ink)] tabular-nums flex items-center gap-1.5">
              <Calendar size={13} className="kaxxa-accent-text" />
              {selectedYear}
            </span>
            <button
              type="button"
              onClick={() => setSelectedYear(y => y + 1)}
              className="w-6 h-6 rounded-lg flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface)] transition-colors"
              aria-label="Próximo ano"
            >
              <ChevronRight size={14} />
            </button>
          </div>

          <div className="hidden sm:block h-5 w-px bg-[var(--kaxxa-border)]" />

          <div className="text-xs text-[var(--kaxxa-muted)]">
            Exibindo: <strong className="font-semibold text-[var(--kaxxa-ink)]">{activePeriodStats.title}</strong>
          </div>
        </div>

        {/* Régua de Meses Interativa (Ano todo + Jan..Dez) */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5 xl:pb-0">
          <button
            type="button"
            onClick={() => setSelectedMonth('ALL')}
            className={`px-3 h-8 rounded-lg text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
              selectedMonth === 'ALL'
                ? 'bg-[var(--kaxxa-ink)] text-[var(--kaxxa-canvas)] shadow-xs'
                : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]'
            }`}
          >
            Ano todo
          </button>

          {monthlySeries.map(m => {
            const isSelected = selectedMonth === m.monthNum;
            const hasActivity = m.income > 0 || m.totalOut > 0;
            return (
              <button
                key={m.monthNum}
                type="button"
                onClick={() => setSelectedMonth(m.monthNum)}
                className={`relative px-2.5 h-8 rounded-lg text-xs font-medium whitespace-nowrap transition-all shrink-0 ${
                  isSelected
                    ? 'bg-[#10B981] text-white font-semibold shadow-xs'
                    : m.isCurrentRealMonth
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold'
                      : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]'
                }`}
              >
                {m.label}
                {hasActivity && !isSelected && (
                  <span
                    className={`block mx-auto mt-0.5 w-1 h-1 rounded-full ${
                      m.net >= 0 ? 'bg-emerald-500' : 'bg-rose-400'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {loading && (
        <div className="flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)]">
          <div className="w-6 h-6 rounded-lg bg-[#09140F] flex items-center justify-center shrink-0">
            <KaxxaKLogo size={14} fgColor="#F3F5F3" accentColor="#22C55E" animated />
          </div>
          <span className="text-xs text-[var(--kaxxa-muted)]">Sincronizando seus indicadores financeiros…</span>
        </div>
      )}

      {/* =========================================================================
          FAIXA 1 — PATRIMÔNIO LÍQUIDO HERO + 4 INDICATIVOS DE TOMADA DE DECISÃO
      ========================================================================= */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* HERO PATRIMONIAL (5 COLUNAS) */}
        <div className="xl:col-span-5 kaxxa-wealth-hero kaxxa-spring-in kaxxa-delay-1 p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="relative z-10">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-medium text-emerald-100/75">
                <Layers size={14} className="text-[#34D399]" />
                Patrimônio líquido consolidado
              </span>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums border ${
                  activePeriodStats.net >= 0
                    ? 'bg-emerald-400/15 text-[#6EE7B7] border-emerald-400/25'
                    : 'bg-rose-500/20 text-rose-300 border-rose-400/25'
                }`}
              >
                {activePeriodStats.net >= 0 ? '↗ +' : '↘ −'}R${' '}
                {formatCurrency(Math.abs(activePeriodStats.net), isConcealed)} ({activePeriodStats.shortTitle})
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-1 tabular-nums">
              <span className="text-sm font-medium text-emerald-100/60 mr-1">{netWorthSign}R$</span>
              <span className="text-4xl sm:text-[42px] font-semibold tracking-[-0.04em] text-white leading-none">
                {loading ? '...' : nwIntPart}
              </span>
              {!loading && nwCentsPart && (
                <span className="text-lg font-normal text-emerald-100/55">,{nwCentsPart}</span>
              )}
            </div>

            {/* Barra proporcional Ativos × Obrigações */}
            <div className="mt-4 space-y-1.5">
              <div className="flex justify-between text-[11px] text-emerald-100/65 tabular-nums">
                <span>Ativos: R$ {formatCurrency(grossAssets, isConcealed)}</span>
                <span>Passivos: R$ {formatCurrency(grossLiabilities, isConcealed)}</span>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden flex gap-0.5 p-[1px]">
                {(() => {
                  const sumAll = Math.max(grossAssets + grossLiabilities, 1);
                  const accW = Math.max(0, (Math.max(0, reconciledAccountsTotal) / sumAll) * 100);
                  const invW = Math.max(0, (Math.max(0, totalInvestments) / sumAll) * 100);
                  const liabW = Math.max(0, (grossLiabilities / sumAll) * 100);
                  return (
                    <>
                      {accW > 0 && (
                        <div className="h-full rounded-full bg-[#34D399]" style={{ width: `${accW}%` }} title="Em contas" />
                      )}
                      {invW > 0 && (
                        <div className="h-full rounded-full bg-[#3B82F6]" style={{ width: `${invW}%` }} title="Investido" />
                      )}
                      {liabW > 0 && (
                        <div className="h-full rounded-full bg-rose-400/85" style={{ width: `${liabW}%` }} title="Faturas + Dívidas" />
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          </div>

          {/* 4 Blocos Clicáveis de Composição */}
          <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-white/10">
            <Link
              href="/dashboard/transacoes"
              className="rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.07] p-2.5 transition-colors min-w-0"
            >
              <span className="text-[10.5px] text-emerald-100/60 block truncate">Em contas</span>
              <strong className="text-xs sm:text-[13px] font-semibold text-white tabular-nums block truncate mt-0.5">
                R$ {formatCompact(reconciledAccountsTotal, isConcealed)}
              </strong>
            </Link>

            <Link
              href="/dashboard/investimentos"
              className="rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.07] p-2.5 transition-colors min-w-0"
            >
              <span className="text-[10.5px] text-emerald-100/60 block truncate">Investido</span>
              <strong className="text-xs sm:text-[13px] font-semibold text-[#6EE7B7] tabular-nums block truncate mt-0.5">
                R$ {formatCompact(totalInvestments, isConcealed)}
              </strong>
            </Link>

            <Link
              href="/dashboard/cartoes"
              className="rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.07] p-2.5 transition-colors min-w-0"
            >
              <span className="text-[10.5px] text-emerald-100/60 block truncate">Fatura própria</span>
              <strong className="text-xs sm:text-[13px] font-semibold text-amber-300 tabular-nums block truncate mt-0.5">
                R$ {formatCompact(totalCardTitular, isConcealed)}
              </strong>
            </Link>

            <Link
              href="/dashboard/dividas"
              className="rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.07] p-2.5 transition-colors min-w-0"
            >
              <span className="text-[10.5px] text-emerald-100/60 block truncate">Dívidas</span>
              <strong className="text-xs sm:text-[13px] font-semibold text-rose-300 tabular-nums block truncate mt-0.5">
                R$ {formatCompact(totalDebts, isConcealed)}
              </strong>
            </Link>
          </div>
        </div>

        {/* 4 INDICATIVOS DE TOMADA DE DECISÃO (7 COLUNAS · GRID 2x2) */}
        <div className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5 kaxxa-spring-in kaxxa-delay-2">
          {/* Indicativo 1: Orçamento Diário Livre (Safe-to-Spend) */}
          <div className="kaxxa-card kaxxa-card-interactive p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Gauge size={16} />
                </span>
                <div>
                  <h3 className="text-xs font-semibold text-[var(--kaxxa-ink)]">
                    {selectedMonth === 'ALL' ? 'Folga Média Mensal' : 'Livre para gastar / dia'}
                  </h3>
                  <p className="text-[11px] text-[var(--kaxxa-muted)]">
                    {selectedMonth === 'ALL'
                      ? 'Sobra média por mês no ano'
                      : decisionMetrics.isCurrentMonthView
                        ? `Nos próximos ${decisionMetrics.daysRemaining} dias do mês`
                        : 'Média diária após compromissos'}
                  </p>
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                  decisionMetrics.safePerDay > 30
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : decisionMetrics.safePerDay >= 0
                      ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                      : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                }`}
              >
                {decisionMetrics.safePerDay > 30
                  ? 'Confortável'
                  : decisionMetrics.safePerDay >= 0
                    ? 'No limite'
                    : 'Acima da meta'}
              </span>
            </div>

            <div>
              <div
                className={`text-2xl sm:text-[26px] font-semibold tracking-[-0.03em] tabular-nums ${
                  decisionMetrics.safePerDay >= 0 ? 'text-[var(--kaxxa-ink)]' : 'text-rose-500'
                }`}
              >
                {decisionMetrics.safePerDay < 0 ? '−' : ''}R${' '}
                {formatCurrency(Math.abs(decisionMetrics.safePerDay), isConcealed)}
                <span className="text-xs font-normal text-[var(--kaxxa-muted)] ml-1">
                  /{selectedMonth === 'ALL' ? 'mês' : 'dia'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--kaxxa-muted)] mt-1 tabular-nums">
                Margem livre após faturas e fixos:{' '}
                <strong className="font-semibold text-[var(--kaxxa-ink)]">
                  {decisionMetrics.freeMargin < 0 ? '−' : '+'}R${' '}
                  {formatCurrency(Math.abs(decisionMetrics.freeMargin), isConcealed)}
                </strong>
              </p>
            </div>
          </div>

          {/* Indicativo 2: Taxa de Poupança (Savings Rate) */}
          <div className="kaxxa-card kaxxa-card-interactive p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <TrendingUp size={16} />
                </span>
                <div>
                  <h3 className="text-xs font-semibold text-[var(--kaxxa-ink)]">Taxa de poupança</h3>
                  <p className="text-[11px] text-[var(--kaxxa-muted)]">Quanto da receita você reteve</p>
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold tabular-nums ${
                  activePeriodStats.savingsRate >= 20
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : activePeriodStats.savingsRate >= 0
                      ? 'bg-blue-500/12 text-blue-700 dark:text-blue-300'
                      : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                }`}
              >
                Meta ideal: 20%+
              </span>
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span
                  className={`text-2xl sm:text-[26px] font-semibold tracking-[-0.03em] tabular-nums ${
                    activePeriodStats.savingsRate >= 0 ? 'text-[var(--kaxxa-ink)]' : 'text-rose-500'
                  }`}
                >
                  {activePeriodStats.income > 0 ? `${activePeriodStats.savingsRate.toFixed(1)}%` : '0,0%'}
                </span>
                <span className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
                  Entradas: R$ {formatCompact(activePeriodStats.income, isConcealed)}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden mt-2">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    activePeriodStats.savingsRate >= 20
                      ? 'bg-[#10B981]'
                      : activePeriodStats.savingsRate >= 0
                        ? 'bg-[#3B82F6]'
                        : 'bg-rose-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(4, Math.abs(activePeriodStats.savingsRate)))}%` }}
                />
              </div>
            </div>
          </div>

          {/* Indicativo 3: Comprometimento da Renda (Custos Fixos + Faturas + Parcelas) */}
          <div className="kaxxa-card kaxxa-card-interactive p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Flame size={16} />
                </span>
                <div>
                  <h3 className="text-xs font-semibold text-[var(--kaxxa-ink)]">Comprometimento fixo</h3>
                  <p className="text-[11px] text-[var(--kaxxa-muted)]">Fixos + fatura própria + dívidas</p>
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                  decisionMetrics.commitmentPct <= 55
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : decisionMetrics.commitmentPct <= 75
                      ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                      : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                }`}
              >
                {decisionMetrics.commitmentPct <= 55
                  ? 'Saudável'
                  : decisionMetrics.commitmentPct <= 75
                    ? 'Atenção'
                    : 'Pressão alta'}
              </span>
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl sm:text-[26px] font-semibold tracking-[-0.03em] text-[var(--kaxxa-ink)] tabular-nums">
                  {decisionMetrics.commitmentPct.toFixed(0)}%
                </span>
                <span className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
                  R$ {formatCurrency(decisionMetrics.fixedObligations, isConcealed)}/mês
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden mt-2">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    decisionMetrics.commitmentPct <= 55
                      ? 'bg-[#10B981]'
                      : decisionMetrics.commitmentPct <= 75
                        ? 'bg-[#F59E0B]'
                        : 'bg-rose-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(4, decisionMetrics.commitmentPct))}%` }}
                />
              </div>
            </div>
          </div>

          {/* Indicativo 4: Autonomia Financeira / Reserva (Runway) */}
          <div className="kaxxa-card kaxxa-card-interactive p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-violet-500/12 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                  <ShieldCheck size={16} />
                </span>
                <div>
                  <h3 className="text-xs font-semibold text-[var(--kaxxa-ink)]">Autonomia financeira</h3>
                  <p className="text-[11px] text-[var(--kaxxa-muted)]">Tempo coberto pela sua liquidez</p>
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                  decisionMetrics.runwayMonths >= 6
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : decisionMetrics.runwayMonths >= 3
                      ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                      : 'bg-violet-500/12 text-violet-700 dark:text-violet-300'
                }`}
              >
                Meta: 6 meses
              </span>
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl sm:text-[26px] font-semibold tracking-[-0.03em] text-[var(--kaxxa-ink)] tabular-nums">
                  {decisionMetrics.runwayMonths.toFixed(1)}{' '}
                  <span className="text-xs font-normal text-[var(--kaxxa-muted)]">meses</span>
                </span>
                <span className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
                  Custo médio: R$ {formatCompact(decisionMetrics.avgMonthlyBurn, isConcealed)}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden mt-2">
                <div
                  className="h-full rounded-full bg-[#8B5CF6] transition-all duration-500"
                  style={{ width: `${Math.min(100, (decisionMetrics.runwayMonths / 6) * 100)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          FAIXA 2 — GRÁFICOS ANALÍTICOS (MÊS × ANO + GASTOS POR CATEGORIA)
      ========================================================================= */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch kaxxa-spring-in kaxxa-delay-3">
        {/* ESQUERDA (7 COLUNAS): EVOLUÇÃO MENSAL (JAN..DEZ) & COMPARATIVO POR ANO */}
        <div className="xl:col-span-7 kaxxa-card p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Activity size={15} className="kaxxa-accent-text" />
                <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">
                  {chartMode === 'YEARLY_COMPARE'
                    ? 'Comparativo plurianual (Receitas × Gastos)'
                    : chartMode === 'MONTHLY_NET'
                      ? `Resultado líquido mês a mês · ${selectedYear}`
                      : `Fluxo anual mês a mês · ${selectedYear}`}
                </h2>
              </div>
              <p className="text-xs text-[var(--kaxxa-muted)] mt-0.5">
                {chartMode === 'YEARLY_COMPARE'
                  ? 'Evolução consolidada ano a ano (clique em um ano para inspecionar)'
                  : 'Clique em qualquer barra de mês para filtrar os indicadores e categorias ao lado'}
              </p>
            </div>

            <div className="kaxxa-v3-seg self-start sm:self-auto">
              {(
                [
                  ['MONTHLY_FLOW', '12 Meses'],
                  ['MONTHLY_NET', 'Saldo'],
                  ['YEARLY_COMPARE', 'Por Ano'],
                ] as [ChartViewMode, string][]
              ).map(([mKey, lbl]) => (
                <button
                  key={mKey}
                  type="button"
                  onClick={() => setChartMode(mKey)}
                  className={`kaxxa-v3-seg-btn ${chartMode === mKey ? 'kaxxa-v3-seg-btn-active' : ''}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Legenda rápida + Totais */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-xs tabular-nums">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-[var(--kaxxa-muted)]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" />
                Entradas:{' '}
                <strong className="font-semibold text-[var(--kaxxa-ink)]">
                  R$ {formatCurrency(activePeriodStats.income, isConcealed)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--kaxxa-muted)]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#F43F5E]" />
                Gastos (Conta + Cartão):{' '}
                <strong className="font-semibold text-[var(--kaxxa-ink)]">
                  R$ {formatCurrency(activePeriodStats.totalOut, isConcealed)}
                </strong>
              </span>
            </div>
            <span
              className={`font-semibold ${
                activePeriodStats.net >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
              }`}
            >
              Saldo: {activePeriodStats.net >= 0 ? '+' : '−'}R${' '}
              {formatCurrency(Math.abs(activePeriodStats.net), isConcealed)}
            </span>
          </div>

          {/* Área Gráfica SVG sem distorção */}
          {chartMode === 'YEARLY_COMPARE' ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              {yearlyComparison.map(yr => {
                const maxYr = Math.max(...yearlyComparison.flatMap(x => [x.income, x.out]), 1);
                const incPct = Math.max(6, (yr.income / maxYr) * 100);
                const outPct = Math.max(6, (yr.out / maxYr) * 100);
                const isSelectedYr = yr.year === selectedYear;

                return (
                  <button
                    key={yr.year}
                    type="button"
                    onClick={() => {
                      setSelectedYear(yr.year);
                      setSelectedMonth('ALL');
                    }}
                    className={`p-3.5 rounded-2xl border text-left flex flex-col justify-between gap-3 transition-all ${
                      isSelectedYr
                        ? 'border-[#10B981] bg-emerald-500/[0.06] shadow-xs'
                        : 'border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] hover:border-[var(--kaxxa-border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-[var(--kaxxa-ink)] tabular-nums">{yr.year}</span>
                      <span
                        className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                          yr.net >= 0
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {yr.savingsRate.toFixed(0)}%
                      </span>
                    </div>

                    <div className="h-28 flex items-end justify-center gap-3 px-2">
                      <div className="flex-1 h-full flex flex-col justify-end items-center gap-1">
                        <div
                          className="w-full max-w-[26px] rounded-t-lg bg-[#10B981] transition-all duration-500"
                          style={{ height: `${incPct}%` }}
                        />
                        <span className="text-[9.5px] text-[var(--kaxxa-muted)]">Ent.</span>
                      </div>
                      <div className="flex-1 h-full flex flex-col justify-end items-center gap-1">
                        <div
                          className="w-full max-w-[26px] rounded-t-lg bg-[#F43F5E]/85 transition-all duration-500"
                          style={{ height: `${outPct}%` }}
                        />
                        <span className="text-[9.5px] text-[var(--kaxxa-muted)]">Saí.</span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[var(--kaxxa-border)] text-[11px] space-y-0.5 tabular-nums">
                      <div className="flex justify-between text-[var(--kaxxa-muted)]">
                        <span>Receita</span>
                        <strong className="text-[var(--kaxxa-ink)]">R$ {formatCompact(yr.income, isConcealed)}</strong>
                      </div>
                      <div className="flex justify-between text-[var(--kaxxa-muted)]">
                        <span>Gastos</span>
                        <strong className="text-[var(--kaxxa-ink)]">R$ {formatCompact(yr.out, isConcealed)}</strong>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            (() => {
              const W = 680;
              const H = 224;
              const padL = 46;
              const padR = 14;
              const padT = 16;
              const padB = 30;
              const plotW = W - padL - padR;
              const plotH = H - padT - padB;
              const colW = plotW / 12;

              const hoveredData = hoveredMonthBar !== null ? monthlySeries[hoveredMonthBar] : null;

              if (chartMode === 'MONTHLY_NET') {
                const maxAbs = Math.max(...monthlySeries.map(m => Math.abs(m.net)), 100);
                const zeroY = padT + plotH / 2;

                return (
                  <div className="relative" onMouseLeave={() => setHoveredMonthBar(null)}>
                    {hoveredData && (
                      <div className="absolute -top-2 right-2 z-20 px-3 py-2 rounded-xl bg-[#0D1713] text-white text-[11px] shadow-xl border border-white/10 pointer-events-none tabular-nums">
                        <div className="font-semibold text-[#34D399]">
                          {hoveredData.fullLabel} {selectedYear}
                        </div>
                        <div>
                          Saldo líquido: {hoveredData.net >= 0 ? '+' : '−'}R${' '}
                          {formatCurrency(Math.abs(hoveredData.net), isConcealed)}
                        </div>
                      </div>
                    )}

                    <svg
                      viewBox={`0 0 ${W} ${H}`}
                      className={`w-full h-auto max-h-[236px] select-none ${isConcealed ? 'blur-xs opacity-60' : ''}`}
                    >
                      <line x1={padL} x2={W - padR} y1={padT} y2={padT} stroke="var(--kaxxa-border)" strokeDasharray="3 3" />
                      <line x1={padL} x2={W - padR} y1={zeroY} y2={zeroY} stroke="var(--kaxxa-border-strong)" />
                      <line
                        x1={padL}
                        x2={W - padR}
                        y1={padT + plotH}
                        y2={padT + plotH}
                        stroke="var(--kaxxa-border)"
                        strokeDasharray="3 3"
                      />

                      <text x={4} y={padT + 4} fontSize="10" fill="var(--kaxxa-muted)" className="font-mono">
                        +{formatCompact(maxAbs, false)}
                      </text>
                      <text x={4} y={zeroY + 3} fontSize="10" fill="var(--kaxxa-muted)" className="font-mono">
                        0
                      </text>
                      <text x={4} y={padT + plotH} fontSize="10" fill="var(--kaxxa-muted)" className="font-mono">
                        −{formatCompact(maxAbs, false)}
                      </text>

                      {monthlySeries.map((m, idx) => {
                        const cx = padL + idx * colW + colW / 2;
                        const barH = Math.max(3, (Math.abs(m.net) / maxAbs) * (plotH / 2 - 6));
                        const y = m.net >= 0 ? zeroY - barH : zeroY;
                        const isSelected = selectedMonth === m.monthNum;

                        return (
                          <g
                            key={m.key}
                            className="cursor-pointer"
                            onMouseEnter={() => setHoveredMonthBar(idx)}
                            onClick={() =>
                              setSelectedMonth(prev => (prev === m.monthNum ? 'ALL' : m.monthNum))
                            }
                          >
                            <rect x={padL + idx * colW} y={padT} width={colW} height={plotH + padB} fill="transparent" />
                            {isSelected && (
                              <rect
                                x={padL + idx * colW + 3}
                                y={padT}
                                width={colW - 6}
                                height={plotH}
                                rx={8}
                                fill="var(--kaxxa-accent-soft)"
                              />
                            )}
                            <rect
                              x={cx - 10}
                              y={y}
                              width={20}
                              height={barH}
                              rx={5}
                              fill={m.net >= 0 ? '#10B981' : '#F43F5E'}
                              className="kaxxa-bar-rise"
                            />
                            <text
                              x={cx}
                              y={H - 8}
                              textAnchor="middle"
                              fontSize="10.5"
                              fontWeight={isSelected ? '700' : '500'}
                              fill={isSelected ? 'var(--kaxxa-accent)' : 'var(--kaxxa-muted)'}
                            >
                              {m.label}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                );
              }

              // MODO PADRÃO: 12 MESES ENTRADAS × SAÍDAS + LINHA DE TENDÊNCIA
              const maxVal = Math.max(...monthlySeries.flatMap(m => [m.income, m.totalOut]), 100);
              const netPts: [number, number][] = monthlySeries.map((m, idx) => {
                const cx = padL + idx * colW + colW / 2;
                const clamped = Math.max(0, m.income);
                const y = padT + (1 - clamped / maxVal) * plotH;
                return [cx, y];
              });
              const trendPath = buildSmoothSvgPath(netPts);

              return (
                <div className="relative" onMouseLeave={() => setHoveredMonthBar(null)}>
                  {hoveredData && (
                    <div className="absolute -top-2 right-2 z-20 px-3.5 py-2.5 rounded-xl bg-[#0D1713] text-white text-[11px] shadow-xl border border-white/10 pointer-events-none space-y-1 tabular-nums">
                      <div className="font-semibold text-[#34D399] flex items-center justify-between gap-4">
                        <span>
                          {hoveredData.fullLabel} {selectedYear}
                        </span>
                        <span>{hoveredData.savingsRate.toFixed(0)}% poupado</span>
                      </div>
                      <div className="flex justify-between gap-4 text-white/80">
                        <span>Entradas:</span>
                        <strong className="text-[#6EE7B7]">+R$ {formatCurrency(hoveredData.income, isConcealed)}</strong>
                      </div>
                      <div className="flex justify-between gap-4 text-white/80">
                        <span>Conta / PIX:</span>
                        <strong>−R$ {formatCurrency(hoveredData.accountOut, isConcealed)}</strong>
                      </div>
                      <div className="flex justify-between gap-4 text-white/80">
                        <span>Cartões (titular):</span>
                        <strong className="text-amber-300">−R$ {formatCurrency(hoveredData.cardOwnOut, isConcealed)}</strong>
                      </div>
                    </div>
                  )}

                  <svg
                    viewBox={`0 0 ${W} ${H}`}
                    className={`w-full h-auto max-h-[236px] select-none ${isConcealed ? 'blur-xs opacity-60' : ''}`}
                  >
                    {[0, 0.5, 1].map(step => {
                      const y = padT + (1 - step) * plotH;
                      return (
                        <g key={step}>
                          <line
                            x1={padL}
                            x2={W - padR}
                            y1={y}
                            y2={y}
                            stroke="var(--kaxxa-border)"
                            strokeDasharray={step === 0 ? undefined : '3 3'}
                          />
                          <text x={4} y={y + 3} fontSize="10" fill="var(--kaxxa-muted)" className="font-mono">
                            {formatCompact(maxVal * step, false)}
                          </text>
                        </g>
                      );
                    })}

                    {monthlySeries.map((m, idx) => {
                      const cx = padL + idx * colW + colW / 2;
                      const incH = m.income > 0 ? Math.max(4, (m.income / maxVal) * plotH) : 2;
                      const outH = m.totalOut > 0 ? Math.max(4, (m.totalOut / maxVal) * plotH) : 2;
                      const isSelected = selectedMonth === m.monthNum;
                      const isHovered = hoveredMonthBar === idx;

                      return (
                        <g
                          key={m.key}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredMonthBar(idx)}
                          onClick={() =>
                            setSelectedMonth(prev => (prev === m.monthNum ? 'ALL' : m.monthNum))
                          }
                        >
                          <rect x={padL + idx * colW} y={padT} width={colW} height={plotH + padB} fill="transparent" />

                          {(isSelected || isHovered) && (
                            <rect
                              x={padL + idx * colW + 3}
                              y={padT}
                              width={colW - 6}
                              height={plotH}
                              rx={8}
                              fill={isSelected ? 'var(--kaxxa-accent-soft)' : 'var(--kaxxa-border)'}
                            />
                          )}

                          {/* Barra Entradas */}
                          <rect
                            x={cx - 11}
                            y={padT + plotH - incH}
                            width={10}
                            height={incH}
                            rx={3.5}
                            fill="#10B981"
                            opacity={m.income > 0 ? 1 : 0.22}
                            className="kaxxa-bar-rise"
                          />

                          {/* Barra Saídas (Conta + Cartão) */}
                          <rect
                            x={cx + 1}
                            y={padT + plotH - outH}
                            width={10}
                            height={outH}
                            rx={3.5}
                            fill="#F43F5E"
                            opacity={m.totalOut > 0 ? 0.88 : 0.22}
                            className="kaxxa-bar-rise"
                          />

                          <text
                            x={cx}
                            y={H - 8}
                            textAnchor="middle"
                            fontSize="10.5"
                            fontWeight={isSelected ? '700' : '500'}
                            fill={isSelected ? 'var(--kaxxa-accent)' : 'var(--kaxxa-muted)'}
                          >
                            {m.label}
                          </text>
                        </g>
                      );
                    })}

                    {/* Linha sutil conectando a evolução de entradas */}
                    <path
                      d={trendPath}
                      fill="none"
                      stroke="#10B981"
                      strokeOpacity="0.35"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              );
            })()
          )}
        </div>

        {/* DIREITA (5 COLUNAS): GASTOS POR CATEGORIA (DONUT 1:1 + RANKING COMPARATIVO) */}
        <div className="xl:col-span-5 kaxxa-card p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <PieChart size={15} className="kaxxa-accent-text" />
                <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Gastos por categoria</h2>
              </div>
              <p className="text-xs text-[var(--kaxxa-muted)] mt-0.5">{activePeriodStats.title}</p>
            </div>

            <div className="kaxxa-v3-seg">
              {(
                [
                  ['ALL', 'Tudo'],
                  ['CARDS', 'Cartões'],
                  ['ACCOUNTS', 'Conta'],
                ] as [CategorySourceFilter, string][]
              ).map(([srcKey, lbl]) => (
                <button
                  key={srcKey}
                  type="button"
                  onClick={() => setCategorySource(srcKey)}
                  className={`kaxxa-v3-seg-btn ${categorySource === srcKey ? 'kaxxa-v3-seg-btn-active' : ''}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {categoryBreakdown.items.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 gap-2">
              <div className="w-11 h-11 rounded-2xl bg-[var(--kaxxa-surface-muted)] flex items-center justify-center text-[var(--kaxxa-muted)]">
                <PieChart size={20} />
              </div>
              <p className="text-xs font-semibold text-[var(--kaxxa-ink)]">
                Sem gastos registrados em {activePeriodStats.title}
              </p>
              <p className="text-[11px] text-[var(--kaxxa-muted)] max-w-xs">
                Selecione outro mês na barra acima ou lance uma despesa para visualizar a distribuição por categoria.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-[152px_1fr] gap-4 items-center my-auto">
              {/* Donut Ring 1:1 sem distorção */}
              {(() => {
                const size = 152;
                const r = 56;
                const circ = 2 * Math.PI * r;
                let cumulativeOffset = 0;
                const activeSlice =
                  hoveredCatIdx !== null ? categoryBreakdown.items[hoveredCatIdx] : null;

                return (
                  <div className="relative w-[152px] h-[152px] mx-auto shrink-0">
                    <svg
                      viewBox={`0 0 ${size} ${size}`}
                      className={`w-full h-full -rotate-90 ${isConcealed ? 'blur-xs opacity-65' : ''}`}
                    >
                      <circle
                        cx={size / 2}
                        cy={size / 2}
                        r={r}
                        fill="none"
                        stroke="var(--kaxxa-surface-muted)"
                        strokeWidth={16}
                      />
                      {categoryBreakdown.items.map((cat, idx) => {
                        const segLen = Math.max(2, (cat.pct / 100) * circ - 2.5);
                        const dashArray = `${segLen} ${Math.max(0, circ - segLen)}`;
                        const dashOffset = -cumulativeOffset;
                        cumulativeOffset += (cat.pct / 100) * circ;
                        const isHovered = hoveredCatIdx === idx;

                        return (
                          <circle
                            key={cat.name}
                            cx={size / 2}
                            cy={size / 2}
                            r={r}
                            fill="none"
                            stroke={cat.color}
                            strokeWidth={isHovered ? 20 : 15}
                            strokeDasharray={dashArray}
                            strokeDashoffset={dashOffset}
                            strokeLinecap="butt"
                            opacity={hoveredCatIdx === null || isHovered ? 1 : 0.35}
                            className="kaxxa-donut-seg cursor-pointer"
                            onMouseEnter={() => setHoveredCatIdx(idx)}
                            onMouseLeave={() => setHoveredCatIdx(null)}
                          />
                        );
                      })}
                    </svg>

                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
                      <span className="text-[10px] text-[var(--kaxxa-muted)] truncate max-w-[96px]">
                        {activeSlice ? activeSlice.name : 'Total gasto'}
                      </span>
                      <strong className="text-xs sm:text-[13px] font-bold text-[var(--kaxxa-ink)] tabular-nums mt-0.5">
                        R$ {formatCompact(activeSlice ? activeSlice.amount : categoryBreakdown.total, isConcealed)}
                      </strong>
                      {activeSlice && (
                        <span className="text-[10px] font-semibold tabular-nums" style={{ color: activeSlice.color }}>
                          {activeSlice.pct.toFixed(1)}%
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Ranking Detalhado com Barras e Comparativo vs Média */}
              <div className="space-y-2.5 min-w-0">
                {categoryBreakdown.items.map((cat, idx) => {
                  const isHovered = hoveredCatIdx === idx;
                  return (
                    <div
                      key={cat.name}
                      onMouseEnter={() => setHoveredCatIdx(idx)}
                      onMouseLeave={() => setHoveredCatIdx(null)}
                      className={`p-1.5 rounded-xl transition-colors cursor-default ${
                        isHovered ? 'bg-[var(--kaxxa-surface-muted)]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          <span className="font-medium text-[var(--kaxxa-ink)] truncate">{cat.name}</span>
                        </span>

                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          {cat.vsAvgPct !== null && Math.abs(cat.vsAvgPct) >= 5 && (
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                                cat.vsAvgPct > 0
                                  ? 'bg-rose-500/10 text-rose-500'
                                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              }`}
                              title="Comparação com sua média mensal no ano"
                            >
                              {cat.vsAvgPct > 0 ? '↑' : '↓'}
                              {Math.abs(cat.vsAvgPct).toFixed(0)}%
                            </span>
                          )}
                          <span className="text-[11px] text-[var(--kaxxa-muted)]">{cat.pct.toFixed(0)}%</span>
                          <strong className="font-semibold text-[var(--kaxxa-ink)]">
                            R$ {formatCurrency(cat.amount, isConcealed)}
                          </strong>
                        </div>
                      </div>

                      <div className="w-full h-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden mt-1.5">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.max(3, cat.pct)}%`,
                            backgroundColor: cat.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* =========================================================================
          FAIXA 3 — DIAGNÓSTICO INTELIGENTE DE DECISÃO (3 RECOMENDAÇÕES REAIS)
      ========================================================================= */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-3.5 kaxxa-spring-in kaxxa-delay-4">
        {smartInsights.map(insight => {
          const badgeStyle =
            insight.tone === 'emerald'
              ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
              : insight.tone === 'amber'
                ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                : insight.tone === 'rose'
                  ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                  : 'bg-blue-500/12 text-blue-600 dark:text-blue-400';

          return (
            <div
              key={insight.id}
              className="kaxxa-card kaxxa-card-interactive p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${badgeStyle}`}>
                    <Sparkles size={14} />
                  </span>
                  <h3 className="text-xs font-semibold text-[var(--kaxxa-ink)] leading-snug">{insight.title}</h3>
                </div>
                <p className="text-xs text-[var(--kaxxa-muted)] leading-relaxed">{insight.body}</p>
              </div>

              <Link
                href={insight.ctaHref}
                className="inline-flex items-center gap-1 text-xs font-semibold kaxxa-accent-text hover:underline self-start"
              >
                <span>{insight.ctaLabel}</span>
                <ArrowRight size={13} />
              </Link>
            </div>
          );
        })}
      </section>

      {/* =========================================================================
          FAIXA 4 — OPERAÇÃO ORGANIZADA: CARTEIRA 3D + AGENDA/METAS + MOVIMENTAÇÕES
      ========================================================================= */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* 1. CARTEIRA SPATIAL 3D DE CARTÕES (5 COLUNAS) */}
        <div className="xl:col-span-5 kaxxa-card overflow-hidden flex flex-col justify-between">
          {cards.length === 0 ? (
            <div className="p-6 flex-1 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[var(--kaxxa-surface-muted)] flex items-center justify-center text-[var(--kaxxa-muted)]">
                <CreditCard size={20} />
              </div>
              <div>
                <p className="text-xs font-semibold text-[var(--kaxxa-ink)]">Nenhum cartão cadastrado</p>
                <p className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5">
                  Cadastre seus cartões para acompanhar limite livre e faturas aqui.
                </p>
              </div>
              <Link
                href="/dashboard/cartoes?novo=1"
                className="px-4 py-2 rounded-xl kaxxa-btn-primary text-xs font-semibold"
              >
                + Cadastrar cartão
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_196px] h-full">
              <div className="p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--kaxxa-ink)]">Carteira de cartões</span>
                  <span className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
                    Livre:{' '}
                    <strong className="font-semibold text-[var(--kaxxa-ink)]">
                      R$ {formatCompact(remainingCardLimit, isConcealed)}
                    </strong>
                  </span>
                </div>

                <div
                  className="kaxxa-3d-stage relative flex-1 min-h-[178px]"
                  onMouseMove={handleStageMouseMove}
                  onMouseLeave={handleStageMouseLeave}
                >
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
                                <div className="text-xs font-semibold tracking-[-0.01em] truncate">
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
                              <div className="font-mono text-[11px] tracking-[0.06em] opacity-95 tabular-nums">
                                R$ {formatCurrency(item.total, isConcealed)}
                              </div>
                              <div className="flex">
                                <span className="w-[16px] h-[16px] rounded-full border border-current opacity-75" />
                                <span className="w-[16px] h-[16px] rounded-full border border-current opacity-45 bg-current -ml-[6px]" />
                              </div>
                            </div>
                          </div>
                          <div className="kaxxa-card-sheen" />
                        </div>
                      );
                    })}
                  </div>
                </div>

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
                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] border transition-all ${
                          isSelected
                            ? 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] border-[var(--kaxxa-border-strong)] font-semibold'
                            : 'border-transparent text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2 rounded-[2px] shrink-0"
                          style={{ background: item.mat.dot }}
                        />
                        <span className="max-w-[68px] truncate">{item.card.name}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setAllCardsMode(true)}
                    className={`px-2 py-1 rounded-lg text-[11px] border transition-all ${
                      allCardsMode
                        ? 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] border-[var(--kaxxa-border-strong)] font-semibold'
                        : 'border-transparent text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    Todos ({cards.length})
                  </button>
                </div>
              </div>

              <aside className="border-t sm:border-t-0 sm:border-l border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] p-4 flex flex-col justify-between gap-3">
                {allCardsMode || !selectedCardData ? (
                  <>
                    <div>
                      <div className="text-xs font-semibold text-[var(--kaxxa-ink)]">Consolidado</div>
                      <div className="text-[10.5px] text-[var(--kaxxa-muted)] mt-0.5">
                        {cards.length} {cards.length === 1 ? 'cartão' : 'cartões'} em {activePeriodStats.shortTitle}
                      </div>
                      <div className="mt-2.5 text-xl font-semibold tracking-[-0.03em] text-[var(--kaxxa-ink)] tabular-nums">
                        R$ {formatCurrency(totalCardUsed, isConcealed)}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[var(--kaxxa-border)] space-y-1.5 text-[11px] tabular-nums">
                      <div className="flex justify-between text-[var(--kaxxa-muted)]">
                        <span>Sua parte</span>
                        <strong className="font-semibold text-[var(--kaxxa-ink)]">
                          R$ {formatCurrency(totalCardTitular, isConcealed)}
                        </strong>
                      </div>
                      <div className="flex justify-between text-[var(--kaxxa-muted)]">
                        <span>Terceiros</span>
                        <strong className="font-semibold text-[var(--kaxxa-ink)]">
                          {totalCardTerceiros > 0 ? `R$ ${formatCurrency(totalCardTerceiros, isConcealed)}` : '—'}
                        </strong>
                      </div>
                    </div>

                    <Link
                      href="/dashboard/cartoes"
                      className="w-full h-8 rounded-xl kaxxa-btn-primary text-xs font-semibold flex items-center justify-center"
                    >
                      Abrir faturas
                    </Link>
                  </>
                ) : (
                  <>
                    <div>
                      <div className="text-xs font-semibold text-[var(--kaxxa-ink)] truncate">
                        {selectedCardData.card.name}
                      </div>
                      <div className="text-[10.5px] text-[var(--kaxxa-muted)] mt-0.5">
                        Vence dia {String(selectedCardData.card.due_day || 10).padStart(2, '0')}
                      </div>
                      <div className="mt-2.5 text-xl font-semibold tracking-[-0.03em] text-[var(--kaxxa-ink)] tabular-nums">
                        R$ {formatCurrency(selectedCardData.total, isConcealed)}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[var(--kaxxa-border)] space-y-1.5 text-[11px] tabular-nums">
                      <div className="flex justify-between text-[var(--kaxxa-muted)]">
                        <span>Sua parte</span>
                        <strong className="font-semibold text-[var(--kaxxa-ink)]">
                          R$ {formatCurrency(selectedCardData.titular, isConcealed)}
                        </strong>
                      </div>
                      <div className="flex justify-between text-[var(--kaxxa-muted)]">
                        <span>Terceiros</span>
                        <strong className="font-semibold text-[var(--kaxxa-ink)]">
                          {selectedCardData.terceiros > 0
                            ? `R$ ${formatCurrency(selectedCardData.terceiros, isConcealed)}`
                            : '—'}
                        </strong>
                      </div>
                    </div>

                    <Link
                      href="/dashboard/cartoes"
                      className="w-full h-8 rounded-xl kaxxa-btn-primary text-xs font-semibold flex items-center justify-center"
                    >
                      Ver fatura
                    </Link>
                  </>
                )}
              </aside>
            </div>
          )}
        </div>

        {/* 2. CUSTOS FIXOS DO MÊS & METAS DE HOJE (3 COLUNAS) */}
        <div className="xl:col-span-3 kaxxa-card p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-[var(--kaxxa-ink)]">Custos fixos &amp; Metas</h2>
              <Link href="/dashboard/metas" className="text-[11px] font-medium kaxxa-accent-text hover:underline">
                Gerenciar
              </Link>
            </div>

            {/* Custos fixos provisionados */}
            <div className="space-y-1.5">
              <span className="text-[10.5px] uppercase tracking-[0.1em] text-[var(--kaxxa-muted)] font-semibold block">
                Compromissos fixos ({activePeriodStats.shortTitle})
              </span>
              {fixedCosts.length === 0 ? (
                <p className="text-[11px] text-[var(--kaxxa-muted)] py-1">
                  Nenhum custo fixo provisionado no extrato.
                </p>
              ) : (
                fixedCosts.slice(0, 3).map(fc => {
                  const isPaid = Boolean(fc.paidMonths?.[activeFocusMonthKey]);
                  return (
                    <div
                      key={fc.id}
                      className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-xl bg-[var(--kaxxa-surface-muted)] text-xs tabular-nums"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-[var(--kaxxa-ink)] block truncate">{fc.name}</span>
                        <span className="text-[10px] text-[var(--kaxxa-muted)]">Dia {fc.dueDay}</span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-semibold text-[var(--kaxxa-ink)] block">
                          R$ {formatCurrency(fc.estimatedAmount, isConcealed)}
                        </span>
                        <span
                          className={`text-[10px] font-semibold ${
                            isPaid ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {isPaid ? '✓ Pago' : 'Pendente'}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Metas / Hábitos de hoje */}
            <div className="space-y-1.5 pt-2 border-t border-[var(--kaxxa-border)]">
              <span className="text-[10.5px] uppercase tracking-[0.1em] text-[var(--kaxxa-muted)] font-semibold block">
                Check-in de metas hoje
              </span>
              {habits.length === 0 ? (
                <Link
                  href="/dashboard/metas?novo=1"
                  className="inline-flex items-center gap-1.5 text-xs font-medium kaxxa-accent-text hover:underline py-1"
                >
                  <Target size={13} />
                  <span>Criar primeira meta diária</span>
                </Link>
              ) : (
                habits.slice(0, 3).map(h => {
                  const todayCheck = h.checkIns.find(c => c.date === todayIso);
                  const st = todayCheck ? todayCheck.status || 'WON' : null;
                  return (
                    <div
                      key={h.id}
                      className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-xl bg-[var(--kaxxa-surface-muted)] text-xs"
                    >
                      <span className="font-medium text-[var(--kaxxa-ink)] truncate">{h.name}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleTodayHabit(h.id, 'WON')}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors ${
                            st === 'WON'
                              ? 'bg-[#10B981] text-white'
                              : 'bg-[var(--kaxxa-surface)] text-[var(--kaxxa-muted)] hover:text-emerald-600'
                          }`}
                        >
                          Venci
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleTodayHabit(h.id, 'LOST')}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors ${
                            st === 'LOST'
                              ? 'bg-rose-500 text-white'
                              : 'bg-[var(--kaxxa-surface)] text-[var(--kaxxa-muted)] hover:text-rose-500'
                          }`}
                        >
                          Perdi
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* 3. ÚLTIMAS MOVIMENTAÇÕES DO PERÍODO (4 COLUNAS) */}
        <div className="xl:col-span-4 kaxxa-card p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[var(--kaxxa-ink)]">Movimentações</h2>
            <Link href="/dashboard/transacoes" className="text-[11px] font-medium kaxxa-accent-text hover:underline">
              Extrato completo →
            </Link>
          </div>

          <div className="relative">
            <Search
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Filtrar lançamentos..."
              className="w-full h-8 rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] pl-8 pr-3 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
            />
          </div>

          <div className="flex-1 divide-y divide-[var(--kaxxa-border)]">
            {filteredRecentTransactions.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--kaxxa-muted)]">
                Nenhuma movimentação encontrada.
              </div>
            ) : (
              filteredRecentTransactions.map(tx => {
                const isInc = tx.type === 'INCOME';
                const dateFormatted = tx.date
                  ? new Date(`${tx.date.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR', {
                      day: '2-digit',
                      month: 'short',
                    })
                  : '';

                return (
                  <div
                    key={tx.id}
                    className="py-2.5 flex items-center justify-between gap-2.5 group text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          isInc
                            ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                            : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]'
                        }`}
                      >
                        {isInc ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--kaxxa-ink)] truncate">{tx.description}</p>
                        <p className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">
                          {normalizeCategoryName(tx.category_name)} · {dateFormatted}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                      <strong
                        className={`font-semibold ${
                          isInc ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--kaxxa-ink)]'
                        }`}
                      >
                        {isInc ? '+' : '−'}R$ {formatCurrency(Math.abs(Number(tx.amount || 0)), isConcealed)}
                      </strong>
                      <button
                        type="button"
                        onClick={() => setDeleteTxTarget(tx)}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-[var(--kaxxa-muted)] hover:text-rose-500 transition-all"
                        title="Excluir lançamento"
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
      </section>

      {/* MODAL DE EXCLUSÃO RÁPIDA */}
      {deleteTxTarget && (
        <PortalModal>
          <div
            className="fixed inset-0 z-[99999] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => !deletingTx && setDeleteTxTarget(null)}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] p-5 shadow-2xl space-y-4"
            >
              <div>
                <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Excluir lançamento?</h3>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-1">
                  &ldquo;{deleteTxTarget.description}&rdquo; — R${' '}
                  {formatCurrency(Math.abs(Number(deleteTxTarget.amount || 0)), false)}
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => handleConfirmDeleteTransaction('SINGLE')}
                  className="w-full py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold transition-colors"
                >
                  {deletingTx ? 'Excluindo...' : 'Excluir este lançamento'}
                </button>
                {relatedDeleteTransactions.length > 1 && (
                  <button
                    type="button"
                    disabled={deletingTx}
                    onClick={() => handleConfirmDeleteTransaction('ALL')}
                    className="w-full py-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold transition-colors"
                  >
                    Excluir todos os {relatedDeleteTransactions.length} iguais
                  </button>
                )}
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => setDeleteTxTarget(null)}
                  className="w-full py-2 rounded-xl bg-[var(--kaxxa-surface-muted)] text-xs font-medium text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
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


