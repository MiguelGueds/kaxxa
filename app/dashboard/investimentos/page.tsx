'use client';

import { useState, useMemo, useEffect, useRef, ReactNode } from 'react';
import { PortalModal } from '@/app/components/PortalModal';
import { investmentsService } from '@/lib/services/investments';
import { transactionsService } from '@/lib/services/transactions';
import { generateUuid } from '@/lib/utils/uuid';
import { parseB3PortfolioFile, B3ImportCandidate } from '@/lib/utils/b3Importer';
import type { MarketIndicatorsResponse, TreasuryBondInfo } from '@/app/api/market/route';
import {
  TrendingUp,
  Plus,
  Activity,
  X,
  Search,
  Sparkles,
  Trash2,
  Landmark,
  Building2,
  Shield,
  Coins,
  Pencil,
  Calendar,
  ArrowUpDown,
  Upload,
  Target,
  RefreshCw,
  CheckCircle2,
  FileSpreadsheet,
  SlidersHorizontal,
  ArrowUpRight,
  PiggyBank,
} from 'lucide-react';
import { usePrivacy } from '@/app/contexts/PrivacyContext';
import { BankLogo } from '@/app/components/BankLogo';

const ASSET_DATABASE: Record<string, string[]> = {
  Ações: [
    'PETR4 - Petrobras PN', 'PETR3 - Petrobras ON', 'VALE3 - Vale ON', 'ITUB4 - Itaú Unibanco PN',
    'BBDC4 - Bradesco PN', 'BBAS3 - Banco do Brasil ON', 'SANB11 - Banco Santander Unit', 'BPAC11 - BTG Pactual Unit',
    'ITSA4 - Itaúsa PN', 'B3SA3 - B3 S.A.', 'BBSE3 - BB Seguridade ON', 'CXSE3 - Caixa Seguridade ON',
    'PSSA3 - Porto Seguro ON', 'TAEE11 - Taesa Unit', 'EGIE3 - Engie Brasil ON', 'ELET3 - Eletrobras ON',
    'CPFE3 - CPFL Energia ON', 'CMIG4 - Cemig PN', 'CPLE6 - Copel PNB', 'EQTL3 - Equatorial ON',
    'SBSP3 - Sabesp ON', 'SAPR11 - Sanepar Unit', 'WEGE3 - WEG ON', 'ABEV3 - Ambev ON',
    'RENT3 - Localiza ON', 'SUZB3 - Suzano ON', 'KLBN11 - Klabin Unit', 'GGBR4 - Gerdau PN',
    'PRIO3 - Prio ON', 'EMBR3 - Embraer ON', 'LREN3 - Lojas Renner ON', 'RADL3 - Raia Drogasil ON',
    'TOTS3 - Totvs ON', 'JBSS3 - JBS ON', 'RDOR3 - Rede D\'Or ON', 'MULT3 - Multiplan ON',
  ],
  FIIs: [
    'MXRF11 - Maxi Renda', 'HGLG11 - CSHG Logística', 'XPML11 - XP Malls', 'BTLG11 - BTG Logística',
    'VISC11 - Vinci Shopping', 'KNRI11 - Kinea Renda', 'IRDM11 - Iridium Recebíveis', 'CPTS11 - Capitânia Securities',
    'VILG11 - Vinci Logística', 'HGRU11 - CSHG Renda Urbana', 'XPLG11 - XP Log', 'KNCR11 - Kinea Rendimentos',
    'KNHY11 - Kinea High Yield', 'TGAR11 - TG Ativo Real', 'VGIR11 - Valora RE III', 'HGCR11 - CSHG Recebíveis',
    'PVBI11 - VBI Prime Properties', 'KNSC11 - Kinea Securities', 'TRXF11 - TRX Real Estate', 'ALZR11 - Alianza Trust',
    'KNCA11 - Kinea Crédito Agro', 'RURA11 - Itaú Asset Rural', 'RZTR11 - Riza Terrax',
  ],
  ETFs: [
    'BOVA11 - iShares Ibovespa', 'IVVB11 - iShares S&P 500', 'SMAL11 - iShares Small Cap',
    'WRLD11 - Investo MSCI World', 'DIVO11 - It Now IDIV Dividendos', 'SPXI11 - It Now S&P 500',
    'NASD11 - Trend Nasdaq 100', 'HASH11 - Hashdex Nasdaq Crypto', 'GOLD11 - Trend Ouro',
    'B5P211 - It Now IMA-B5 P2', 'IMAB11 - It Now IMA-B', 'LFTB11 - Investo Tesouro Selic',
  ],
  BDRs: [
    'AAPL34 - Apple Inc', 'MSFT34 - Microsoft Corp', 'GOGL34 - Alphabet (Google)', 'AMZO34 - Amazon',
    'TSLA34 - Tesla Inc', 'NVDC34 - NVIDIA Corp', 'META34 - Meta Platforms', 'NFLX34 - Netflix',
    'BERK34 - Berkshire Hathaway', 'ROXO34 - Nu Holdings', 'MELI34 - MercadoLibre', 'VISA34 - Visa Inc',
  ],
  Stocks: [
    'AAPL - Apple Inc', 'MSFT - Microsoft', 'GOOGL - Alphabet', 'AMZN - Amazon', 'NVDA - NVIDIA',
    'META - Meta Platforms', 'TSLA - Tesla', 'BRK.B - Berkshire Hathaway', 'KO - Coca-Cola',
    'V - Visa', 'MA - Mastercard', 'NU - Nu Holdings', 'MELI - MercadoLibre', 'VOO - Vanguard S&P 500',
    'QQQ - Invesco Nasdaq 100', 'VNQ - Vanguard Real Estate',
  ],
  Criptomoedas: [
    'BTC - Bitcoin', 'ETH - Ethereum', 'SOL - Solana', 'USDT - Tether USD',
    'BNB - Binance Coin', 'XRP - Ripple', 'ADA - Cardano', 'LINK - Chainlink',
  ],
};

export type AssetCategory =
  | 'CAIXINHA_PORQUINHO'
  | 'TESOURO_DIRETO'
  | 'CDB_LCI_LCA'
  | 'ACOES'
  | 'FIIS'
  | 'BDRS_STOCKS'
  | 'CRIPTO'
  | 'ETFS';

export interface InvestmentItem {
  id: string;
  macroType: 'FIXA' | 'VARIAVEL';
  category: AssetCategory;
  name: string;
  ticker?: string;
  institution: string;
  rateOrYield?: string;
  liquidity?: 'DIARIA' | 'D+1' | 'VENCIMENTO';
  dueDate?: string;
  quantity?: number;
  averagePrice?: number;
  currentPrice?: number;
  totalInvested: number;
  currentBalance: number;
  monthlyEstimatedYield?: number;
  totalDividendsReceived?: number;
  isFgcProtected?: boolean;
  createdAt?: string;
}

type AllocationTarget = {
  TESOURO: number;
  RENDA_FIXA: number;
  FIIS: number;
  ACOES: number;
  EXTERIOR: number;
  CRIPTO: number;
};

const DEFAULT_TARGETS: AllocationTarget = {
  TESOURO: 25,
  RENDA_FIXA: 30,
  FIIS: 15,
  ACOES: 15,
  EXTERIOR: 10,
  CRIPTO: 5,
};

const DEFAULT_MARKET: MarketIndicatorsResponse = {
  selic: 14.25,
  cdi: 14.15,
  ipca12m: 4.85,
  usdBrl: 5.75,
  updatedAt: '',
  source: 'fallback',
  treasuryBonds: [],
};

function notifyDashboardRefresh() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('kaxxa_refresh_data'));
  }
}

function isTaxExemptFixedIncome(name: string, rateOrYield?: string): boolean {
  const combined = `${name} ${rateOrYield || ''}`.toUpperCase();
  return (
    /\b(LCI|LCA|CRI|CRA|POUPANCA|POUPANÇA|ISENTO|ISENTA)\b/.test(combined) ||
    combined.includes('DEBENTURE INCENTIVADA') ||
    combined.includes('DEBÊNTURE INCENTIVADA')
  );
}

function getRegressiveIrRate(daysElapsed: number): number {
  if (daysElapsed <= 180) return 0.225;
  if (daysElapsed <= 360) return 0.20;
  if (daysElapsed <= 720) return 0.175;
  return 0.15;
}

function calculateFixedIncomeReal(
  amount: number,
  rateOrYield: string = '100% do CDI',
  market: MarketIndicatorsResponse,
  createdAt?: string,
  name: string = ''
) {
  const raw = (rateOrYield || '').trim().toUpperCase();
  let annualRate = market.cdi;

  const cdiMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:DO\s*)?CDI/i);
  const selicPlusMatch = raw.match(/SELIC\s*\+\s*(\d+(?:[.,]\d+)?)\s*%/i);
  const ipcaPlusMatch = raw.match(/IPCA\s*\+\s*(\d+(?:[.,]\d+)?)\s*%/i);

  if (cdiMatch) {
    const pct = parseFloat(cdiMatch[1].replace(',', '.'));
    annualRate = (pct / 100) * market.cdi;
  } else if (selicPlusMatch) {
    const spread = parseFloat(selicPlusMatch[1].replace(',', '.'));
    annualRate = market.selic + spread;
  } else if (raw.includes('SELIC')) {
    annualRate = market.selic;
  } else if (ipcaPlusMatch) {
    const spread = parseFloat(ipcaPlusMatch[1].replace(',', '.'));
    annualRate = market.ipca12m + spread;
  } else {
    const genericMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*%/i);
    if (genericMatch) {
      annualRate = parseFloat(genericMatch[1].replace(',', '.'));
    }
  }

  const monthlyRate = Math.pow(1 + annualRate / 100, 1 / 12) - 1;
  const monthlyGain = amount * monthlyRate;
  const yearlyGain = amount * (annualRate / 100);

  let daysElapsed = 0;
  let accruedGross = 0;
  if (createdAt) {
    const createdTime = new Date(createdAt).getTime();
    if (!isNaN(createdTime) && createdTime <= Date.now()) {
      daysElapsed = Math.max(0, Math.floor((Date.now() - createdTime) / (1000 * 60 * 60 * 24)));
      if (daysElapsed > 0) {
        accruedGross = amount * (Math.pow(1 + annualRate / 100, daysElapsed / 365) - 1);
      }
    }
  }

  const taxExempt = isTaxExemptFixedIncome(name, rateOrYield);
  const irRate = taxExempt ? 0 : getRegressiveIrRate(daysElapsed);
  const estimatedTax = accruedGross * irRate;
  const accruedNet = Math.max(0, accruedGross - estimatedTax);

  return {
    annualRate,
    monthlyRatePct: monthlyRate * 100,
    monthlyGain,
    yearlyGain,
    daysElapsed,
    accruedGross,
    accruedNet,
    estimatedTax,
    irRate,
    taxExempt,
  };
}

function getCategoryLabel(cat: AssetCategory): string {
  switch (cat) {
    case 'TESOURO_DIRETO':
      return 'Tesouro Direto';
    case 'CAIXINHA_PORQUINHO':
      return 'Caixinha / Reserva';
    case 'CDB_LCI_LCA':
      return 'Renda Fixa';
    case 'FIIS':
      return 'FIIs';
    case 'ACOES':
      return 'Ações B3';
    case 'BDRS_STOCKS':
      return 'Exterior / BDRs';
    case 'ETFS':
      return 'ETFs';
    case 'CRIPTO':
      return 'Cripto';
  }
}

export default function InvestimentosPage() {
  const { isConcealed } = usePrivacy();

  // Indicadores de mercado reais (BCB + Tesouro Direto)
  const [market, setMarket] = useState<MarketIndicatorsResponse>(DEFAULT_MARKET);
  const [loadingMarket, setLoadingMarket] = useState(true);
  const [refreshingQuotes, setRefreshingQuotes] = useState(false);

  // Carteira de investimentos (hidratação 0ms via cache)
  const [investments, setInvestments] = useState<InvestmentItem[]>(() => {
    if (typeof window === 'undefined') return [];
    const cached = investmentsService.getCachedInvestments();
    if (!cached || cached.length === 0) return [];
    return cached.map(i => ({
      id: i.id,
      macroType: i.macro_type as 'FIXA' | 'VARIAVEL',
      category: i.category as AssetCategory,
      name: i.name,
      ticker: i.ticker,
      institution: i.institution || '',
      rateOrYield: i.rate_or_yield,
      liquidity: (i.liquidity as any) || 'DIARIA',
      dueDate: i.due_date,
      quantity: Number(i.quantity || 0),
      averagePrice: Number(i.average_price || 0),
      currentPrice: i.quantity && i.quantity > 0 ? Number(i.current_value || 0) / Number(i.quantity) : Number(i.average_price || 0),
      totalInvested: Number(i.invested_amount || 0),
      currentBalance: Number(i.current_value || i.invested_amount || 0),
      totalDividendsReceived: Number(i.total_dividends_received || 0),
      isFgcProtected: i.category === 'CDB_LCI_LCA' || i.category === 'CAIXINHA_PORQUINHO',
      createdAt: i.created_at,
    }));
  });

  const [transactionDividends, setTransactionDividends] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    try {
      const cached = transactionsService.getCachedTransactions();
      return (cached || [])
        .filter(
          t =>
            t.type === 'INCOME' &&
            ((t.category_name && /dividendo|dividend|rendimento|jcp|provento|lucro|bonifica/i.test(t.category_name)) ||
              (t.description && /dividendo|dividend|rendimento|jcp|provento|lucro|bonifica/i.test(t.description)))
        )
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);
    } catch {
      return 0;
    }
  });

  // Navegação principal
  const [activeView, setActiveView] = useState<'CARTEIRA' | 'TESOURO' | 'METAS' | 'LANCAMENTOS'>('CARTEIRA');
  const [classFilter, setClassFilter] = useState<
    'ALL' | 'TESOURO' | 'RENDA_FIXA' | 'FIIS' | 'ACOES' | 'EXTERIOR' | 'CRIPTO'
  >('ALL');
  const [treasuryFilter, setTreasuryFilter] = useState<'ALL' | TreasuryBondInfo['category']>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [historyDateSortOrder, setHistoryDateSortOrder] = useState<'desc' | 'asc'>('desc');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Metas de alocação (persistidas em localStorage)
  const [allocationTargets, setAllocationTargets] = useState<AllocationTarget>(() => {
    if (typeof window === 'undefined') return DEFAULT_TARGETS;
    try {
      const raw = localStorage.getItem('kaxxa_invest_targets');
      if (raw) return { ...DEFAULT_TARGETS, ...JSON.parse(raw) };
    } catch {}
    return DEFAULT_TARGETS;
  });
  const [isTargetsModalOpen, setIsTargetsModalOpen] = useState(false);
  const [draftTargets, setDraftTargets] = useState<AllocationTarget>(allocationTargets);

  // Modal Novo Aporte / Edição (3 abas: TESOURO | FIXA | VARIAVEL)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'TESOURO' | 'FIXA' | 'VARIAVEL'>('TESOURO');
  const [editingInvestment, setEditingInvestment] = useState<InvestmentItem | null>(null);

  // Form Tesouro Direto
  const [tdSelectedCode, setTdSelectedCode] = useState('');
  const [tdName, setTdName] = useState('');
  const [tdRate, setTdRate] = useState('');
  const [tdDueDate, setTdDueDate] = useState('');
  const [tdUnitPrice, setTdUnitPrice] = useState('');
  const [tdAmount, setTdAmount] = useState('');
  const [tdInstitution, setTdInstitution] = useState('');

  // Form Renda Fixa
  const [rfSubtype, setRfSubtype] = useState<'CAIXINHA_PORQUINHO' | 'CDB' | 'LCI_LCA' | 'CRI_CRA'>('CDB');
  const [rfName, setRfName] = useState('');
  const [rfInstitution, setRfInstitution] = useState('');
  const [rfRate, setRfRate] = useState('100% do CDI');
  const [rfLiquidity, setRfLiquidity] = useState<'DIARIA' | 'D+1' | 'VENCIMENTO'>('DIARIA');
  const [rfDueDate, setRfDueDate] = useState('');
  const [rfAmount, setRfAmount] = useState('');

  // Form Renda Variável
  const [rvCategory, setRvCategory] = useState<'Ações' | 'FIIs' | 'ETFs' | 'BDRs' | 'Stocks' | 'Criptomoedas'>('Ações');
  const [rvSearchTicker, setRvSearchTicker] = useState('');
  const [rvInstitution, setRvInstitution] = useState('');
  const [rvQuantity, setRvQuantity] = useState('');
  const [rvPrice, setRvPrice] = useState('');
  const [rvCurrentPrice, setRvCurrentPrice] = useState('');
  const [rvDividends, setRvDividends] = useState('');
  const [rvYieldRate, setRvYieldRate] = useState('');
  const [fetchingQuote, setFetchingQuote] = useState(false);
  const [liveQuoteInfo, setLiveQuoteInfo] = useState<{ price: number; name: string } | null>(null);
  const [aporteDate, setAporteDate] = useState(() => new Date().toISOString().split('T')[0]);

  // Modal Importador B3
  const [isB3ModalOpen, setIsB3ModalOpen] = useState(false);
  const [b3Step, setB3Step] = useState<1 | 2>(1);
  const [b3Candidates, setB3Candidates] = useState<B3ImportCandidate[]>([]);
  const [b3FileName, setB3FileName] = useState('');
  const [b3Parsing, setB3Parsing] = useState(false);
  const [b3Error, setB3Error] = useState('');
  const [b3Importing, setB3Importing] = useState(false);
  const b3FileInputRef = useRef<HTMLInputElement>(null);

  // Modal Excluir
  const [deleteCandidate, setDeleteCandidate] = useState<InvestmentItem | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4000);
  };

  // Carrega indicadores BCB + Tesouro Direto
  useEffect(() => {
    let active = true;
    fetch('/api/market')
      .then(res => (res.ok ? res.json() : null))
      .then((data: MarketIndicatorsResponse | null) => {
        if (active && data) {
          setMarket(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingMarket(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Carrega carteira e atualiza cotações ao vivo
  const syncQuotesForList = async (items: InvestmentItem[]) => {
    const varTickers = Array.from(
      new Set(items.filter(i => i.macroType === 'VARIAVEL' && i.ticker).map(i => i.ticker!))
    );
    if (varTickers.length === 0) return items;

    try {
      const res = await fetch(`/api/quote?tickers=${encodeURIComponent(varTickers.join(','))}`);
      if (!res.ok) return items;
      const { quotes } = await res.json();
      if (!quotes || Object.keys(quotes).length === 0) return items;

      return items.map(item => {
        if (item.macroType === 'VARIAVEL' && item.ticker && quotes[item.ticker] > 0) {
          const livePrice = Number(quotes[item.ticker]);
          const qty = item.quantity || 1;
          return {
            ...item,
            currentPrice: livePrice,
            currentBalance: Number((qty * livePrice).toFixed(2)),
          };
        }
        return item;
      });
    } catch {
      return items;
    }
  };

  useEffect(() => {
    let active = true;
    async function loadPortfolio() {
      try {
        const [dbInvs, dbTxs] = await Promise.all([
          investmentsService.fetchInvestments(),
          transactionsService.fetchTransactions(250),
        ]);
        if (!active) return;

        if (dbTxs && dbTxs.length > 0) {
          const txDiv = dbTxs
            .filter(
              t =>
                t.type === 'INCOME' &&
                ((t.category_name && /dividendo|dividend|rendimento|jcp|provento|lucro|bonifica/i.test(t.category_name)) ||
                  (t.description && /dividendo|dividend|rendimento|jcp|provento|lucro|bonifica/i.test(t.description)))
            )
            .reduce((sum, t) => sum + Number(t.amount || 0), 0);
          setTransactionDividends(txDiv);
        }

        if (dbInvs) {
          const mapped: InvestmentItem[] = dbInvs.map(i => ({
            id: i.id,
            macroType: i.macro_type as 'FIXA' | 'VARIAVEL',
            category: i.category as AssetCategory,
            name: i.name,
            ticker: i.ticker,
            institution: i.institution || '',
            rateOrYield: i.rate_or_yield,
            liquidity: (i.liquidity as any) || 'DIARIA',
            dueDate: i.due_date,
            quantity: Number(i.quantity || 0),
            averagePrice: Number(i.average_price || 0),
            currentPrice:
              i.quantity && i.quantity > 0 ? Number(i.current_value || 0) / Number(i.quantity) : Number(i.average_price || 0),
            totalInvested: Number(i.invested_amount || 0),
            currentBalance: Number(i.current_value || i.invested_amount || 0),
            totalDividendsReceived: Number(i.total_dividends_received || 0),
            isFgcProtected: i.category === 'CDB_LCI_LCA' || i.category === 'CAIXINHA_PORQUINHO',
            createdAt: i.created_at,
          }));
          setInvestments(mapped);

          const withQuotes = await syncQuotesForList(mapped);
          if (active) setInvestments(withQuotes);
        }
      } catch (e) {
        console.error('Erro ao carregar investimentos:', e);
      }
    }
    loadPortfolio();
    return () => {
      active = false;
    };
  }, []);

  const handleManualRefreshQuotes = async () => {
    setRefreshingQuotes(true);
    try {
      const updated = await syncQuotesForList(investments);
      setInvestments(updated);
      showToast('Cotações de mercado atualizadas.');
    } finally {
      setRefreshingQuotes(false);
    }
  };

  const formatCurrency = (val: number) => {
    if (isConcealed) return '•••••';
    return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // Enriquecimento da carteira com cálculo real (CDI/Selic/IPCA do BCB + IR Regressivo)
  const enrichedInvestments = useMemo(() => {
    return investments.map(item => {
      if (item.macroType === 'FIXA') {
        const calc = calculateFixedIncomeReal(
          item.totalInvested,
          item.rateOrYield || (item.category === 'TESOURO_DIRETO' ? '100% SELIC' : '100% do CDI'),
          market,
          item.createdAt,
          item.name
        );
        const grossBalance =
          item.currentBalance > item.totalInvested ? item.currentBalance : item.totalInvested + calc.accruedGross;
        const grossProfit = Math.max(0, grossBalance - item.totalInvested);
        const estimatedTax = calc.taxExempt ? 0 : grossProfit * calc.irRate;
        const netBalance = grossBalance - estimatedTax;
        return {
          ...item,
          effectiveBalance: grossBalance,
          netBalance,
          estimatedTax,
          irRate: calc.irRate,
          taxExempt: calc.taxExempt,
          monthlyEst: calc.monthlyGain,
          annualRate: calc.annualRate,
        };
      }

      const estMonthlyDiv =
        item.category === 'FIIS'
          ? item.currentBalance * 0.0085
          : item.category === 'ACOES'
            ? item.currentBalance * 0.0055
            : 0;

      return {
        ...item,
        effectiveBalance: item.currentBalance,
        netBalance: item.currentBalance,
        estimatedTax: 0,
        irRate: 0,
        taxExempt: item.category === 'FIIS',
        monthlyEst: estMonthlyDiv,
        annualRate: item.totalInvested > 0 ? ((item.currentBalance - item.totalInvested) / item.totalInvested) * 100 : 0,
      };
    });
  }, [investments, market]);

  // Totais Globais
  const totalInvestedGlobal = useMemo(
    () => enrichedInvestments.reduce((sum, i) => sum + i.totalInvested, 0),
    [enrichedInvestments]
  );
  const currentBalanceGlobal = useMemo(
    () => enrichedInvestments.reduce((sum, i) => sum + i.effectiveBalance, 0),
    [enrichedInvestments]
  );
  const totalNetBalance = useMemo(
    () => enrichedInvestments.reduce((sum, i) => sum + i.netBalance, 0),
    [enrichedInvestments]
  );
  const totalEstimatedTax = useMemo(
    () => enrichedInvestments.reduce((sum, i) => sum + i.estimatedTax, 0),
    [enrichedInvestments]
  );
  const totalMonthlyEstimatedIncome = useMemo(
    () => enrichedInvestments.reduce((sum, i) => sum + i.monthlyEst, 0),
    [enrichedInvestments]
  );
  const taxExemptCount = useMemo(
    () => enrichedInvestments.filter(i => i.taxExempt).length,
    [enrichedInvestments]
  );

  const dividendsReceivedTotal = useMemo(() => {
    const fromAssets = enrichedInvestments.reduce((acc, i) => acc + (i.totalDividendsReceived || 0), 0);
    return fromAssets + Math.max(0, transactionDividends - fromAssets);
  }, [enrichedInvestments, transactionDividends]);

  const capitalGainTotal = currentBalanceGlobal - totalInvestedGlobal;
  const totalProfitConsolidated = capitalGainTotal + dividendsReceivedTotal;
  const profitPctTotal = totalInvestedGlobal > 0 ? (totalProfitConsolidated / totalInvestedGlobal) * 100 : 0;
  const yieldOnCostPct =
    totalInvestedGlobal > 0 ? ((totalMonthlyEstimatedIncome * 12) / totalInvestedGlobal) * 100 : 0;

  // Comparativo anualizado estimado vs CDI
  const estimatedPortfolioAnnualRate = useMemo(() => {
    if (currentBalanceGlobal <= 0) return 0;
    const weighted = enrichedInvestments.reduce((acc, i) => {
      const weight = i.effectiveBalance / currentBalanceGlobal;
      const rate = i.macroType === 'FIXA' ? i.annualRate : Math.max(0, i.annualRate);
      return acc + weight * rate;
    }, 0);
    return weighted;
  }, [enrichedInvestments, currentBalanceGlobal]);

  const pctOfCdi = market.cdi > 0 && currentBalanceGlobal > 0 ? (estimatedPortfolioAnnualRate / market.cdi) * 100 : 0;

  // Subtotais por classe (6 classes oficiais)
  const classTotals = useMemo(() => {
    const sums = {
      TESOURO: 0,
      RENDA_FIXA: 0,
      FIIS: 0,
      ACOES: 0,
      EXTERIOR: 0,
      CRIPTO: 0,
    };
    enrichedInvestments.forEach(i => {
      if (i.category === 'TESOURO_DIRETO') sums.TESOURO += i.effectiveBalance;
      else if (i.macroType === 'FIXA') sums.RENDA_FIXA += i.effectiveBalance;
      else if (i.category === 'FIIS') sums.FIIS += i.effectiveBalance;
      else if (i.category === 'ACOES') sums.ACOES += i.effectiveBalance;
      else if (i.category === 'BDRS_STOCKS' || i.category === 'ETFS') sums.EXTERIOR += i.effectiveBalance;
      else if (i.category === 'CRIPTO') sums.CRIPTO += i.effectiveBalance;
    });
    return sums;
  }, [enrichedInvestments]);

  // Consolidação por ativo/ticker
  const consolidatedAssets = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        ticker?: string;
        name: string;
        category: AssetCategory;
        macroType: 'FIXA' | 'VARIAVEL';
        institutions: Set<string>;
        totalQuantity: number;
        totalInvested: number;
        currentBalance: number;
        netBalance: number;
        estimatedTax: number;
        taxExempt: boolean;
        rateOrYield?: string;
        dueDate?: string;
        totalDividends: number;
        latestPrice: number;
        monthlyEst: number;
        items: InvestmentItem[];
      }
    >();

    enrichedInvestments.forEach(item => {
      const key = `${item.category}::${(item.ticker || item.name).trim().toUpperCase()}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          ticker: item.ticker,
          name: item.name,
          category: item.category,
          macroType: item.macroType,
          institutions: new Set([item.institution || 'Carteira']),
          totalQuantity: item.quantity || 0,
          totalInvested: item.totalInvested,
          currentBalance: item.effectiveBalance,
          netBalance: item.netBalance,
          estimatedTax: item.estimatedTax,
          taxExempt: item.taxExempt,
          rateOrYield: item.rateOrYield,
          dueDate: item.dueDate,
          totalDividends: item.totalDividendsReceived || 0,
          latestPrice: item.currentPrice || item.averagePrice || 0,
          monthlyEst: item.monthlyEst,
          items: [item],
        });
      } else {
        const ref = map.get(key)!;
        if (item.institution) ref.institutions.add(item.institution);
        ref.totalQuantity += item.quantity || 0;
        ref.totalInvested += item.totalInvested;
        ref.currentBalance += item.effectiveBalance;
        ref.netBalance += item.netBalance;
        ref.estimatedTax += item.estimatedTax;
        ref.totalDividends += item.totalDividendsReceived || 0;
        ref.monthlyEst += item.monthlyEst;
        if (item.currentPrice) ref.latestPrice = item.currentPrice;
        ref.items.push(item);
      }
    });

    return Array.from(map.values())
      .map(data => {
        const profit = data.currentBalance - data.totalInvested;
        const profitPct = data.totalInvested > 0 ? (profit / data.totalInvested) * 100 : 0;
        const portfolioPct = currentBalanceGlobal > 0 ? (data.currentBalance / currentBalanceGlobal) * 100 : 0;
        const averagePrice = data.totalQuantity > 0 ? data.totalInvested / data.totalQuantity : 0;
        return {
          ...data,
          institutionsList: Array.from(data.institutions).filter(Boolean),
          averagePrice,
          profit,
          profitPct,
          portfolioPct,
        };
      })
      .sort((a, b) => b.currentBalance - a.currentBalance);
  }, [enrichedInvestments, currentBalanceGlobal]);

  const filteredConsolidated = useMemo(() => {
    return consolidatedAssets.filter(asset => {
      if (classFilter === 'TESOURO' && asset.category !== 'TESOURO_DIRETO') return false;
      if (classFilter === 'RENDA_FIXA' && !(asset.macroType === 'FIXA' && asset.category !== 'TESOURO_DIRETO'))
        return false;
      if (classFilter === 'FIIS' && asset.category !== 'FIIS') return false;
      if (classFilter === 'ACOES' && asset.category !== 'ACOES') return false;
      if (classFilter === 'EXTERIOR' && asset.category !== 'BDRS_STOCKS' && asset.category !== 'ETFS') return false;
      if (classFilter === 'CRIPTO' && asset.category !== 'CRIPTO') return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (
          asset.name.toLowerCase().includes(q) ||
          (asset.ticker && asset.ticker.toLowerCase().includes(q)) ||
          asset.institutionsList.some(inst => inst.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [consolidatedAssets, classFilter, searchQuery]);

  // Títulos do Tesouro Direto filtrados na aba dedicada
  const filteredTreasuryCatalog = useMemo(() => {
    return market.treasuryBonds.filter(b => {
      if (treasuryFilter !== 'ALL' && b.category !== treasuryFilter) return false;
      if (searchQuery.trim()) {
        return b.name.toLowerCase().includes(searchQuery.toLowerCase().trim());
      }
      return true;
    });
  }, [market.treasuryBonds, treasuryFilter, searchQuery]);

  const myTreasuryAssets = useMemo(
    () => consolidatedAssets.filter(a => a.category === 'TESOURO_DIRETO'),
    [consolidatedAssets]
  );

  // Rebalanceamento (Atual vs Meta)
  const rebalanceRows = useMemo(() => {
    const defs: { key: keyof AllocationTarget; label: string; current: number }[] = [
      { key: 'TESOURO', label: 'Tesouro Direto', current: classTotals.TESOURO },
      { key: 'RENDA_FIXA', label: 'Renda Fixa & Caixinhas', current: classTotals.RENDA_FIXA },
      { key: 'FIIS', label: 'Fundos Imobiliários', current: classTotals.FIIS },
      { key: 'ACOES', label: 'Ações B3', current: classTotals.ACOES },
      { key: 'EXTERIOR', label: 'Exterior & ETFs', current: classTotals.EXTERIOR },
      { key: 'CRIPTO', label: 'Criptomoedas', current: classTotals.CRIPTO },
    ];

    return defs.map(d => {
      const targetPct = allocationTargets[d.key] || 0;
      const currentPct = currentBalanceGlobal > 0 ? (d.current / currentBalanceGlobal) * 100 : 0;
      const targetAmount = (currentBalanceGlobal * targetPct) / 100;
      const diffAmount = targetAmount - d.current;
      const diffPct = targetPct - currentPct;
      return { ...d, targetPct, currentPct, targetAmount, diffAmount, diffPct };
    });
  }, [classTotals, allocationTargets, currentBalanceGlobal]);

  const topRebalanceSuggestion = useMemo(() => {
    const sorted = [...rebalanceRows].sort((a, b) => b.diffPct - a.diffPct);
    return sorted[0] && sorted[0].diffPct > 0.5 ? sorted[0] : null;
  }, [rebalanceRows]);

  // Histórico de aportes dos últimos 12 meses
  const historyAportes = useMemo(() => {
    const monthsNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const now = new Date();
    const list: { label: string; key: string; total: number }[] = [];

    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const key = `${y}-${String(m + 1).padStart(2, '0')}`;
      const total = investments
        .filter(inv => {
          if (!inv.createdAt) return false;
          const dt = new Date(inv.createdAt);
          return dt.getFullYear() === y && dt.getMonth() === m;
        })
        .reduce((sum, inv) => sum + inv.totalInvested, 0);
      list.push({ label: monthsNames[m], key, total });
    }
    return list;
  }, [investments]);

  const maxMonthlyAporte = useMemo(() => Math.max(...historyAportes.map(h => h.total), 1), [historyAportes]);

  // Lista de lançamentos individuais
  const sortedEntries = useMemo(() => {
    return investments
      .filter(item => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase().trim();
        return (
          item.name.toLowerCase().includes(q) ||
          (item.ticker && item.ticker.toLowerCase().includes(q)) ||
          item.institution.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return historyDateSortOrder === 'desc' ? tb - ta : ta - tb;
      });
  }, [investments, searchQuery, historyDateSortOrder]);

  // Autocomplete Renda Variável
  const filteredAutocomplete = useMemo(() => {
    const list = ASSET_DATABASE[rvCategory] || [];
    if (!rvSearchTicker.trim()) return list.slice(0, 10);
    const q = rvSearchTicker.toLowerCase().trim();
    return list.filter(a => a.toLowerCase().includes(q)).slice(0, 10);
  }, [rvCategory, rvSearchTicker]);

  // Cotação ao vivo no modal RV
  const fetchQuoteForTicker = async (ticker: string) => {
    const clean = ticker.split(' - ')[0].trim().toUpperCase();
    if (!clean || clean.length < 2) return;
    setFetchingQuote(true);
    try {
      const res = await fetch(`/api/quote?ticker=${encodeURIComponent(clean)}`);
      if (res.ok) {
        const data = await res.json();
        if (data?.price > 0) {
          setLiveQuoteInfo({ price: data.price, name: data.name });
          setRvCurrentPrice(String(data.price));
          if (!rvPrice) setRvPrice(String(data.price));
        }
      }
    } catch {} finally {
      setFetchingQuote(false);
    }
  };

  // Handlers de abertura de modal
  const handleSelectTreasuryBond = (bond: TreasuryBondInfo) => {
    setTdSelectedCode(bond.code);
    setTdName(bond.name);
    setTdRate(bond.rateLabel);
    setTdDueDate(bond.maturityDate);
    setTdUnitPrice(String(bond.unitPrice));
  };

  const handleOpenNewInvestment = (initialTab: 'TESOURO' | 'FIXA' | 'VARIAVEL' = 'TESOURO', preselectedBond?: TreasuryBondInfo) => {
    setEditingInvestment(null);
    setModalTab(initialTab);
    setAporteDate(new Date().toISOString().split('T')[0]);

    const bond = preselectedBond || market.treasuryBonds[0];
    if (bond) {
      handleSelectTreasuryBond(bond);
    } else {
      setTdSelectedCode('');
      setTdName('Tesouro Selic 2028');
      setTdRate(`SELIC + 0,06% a.a.`);
      setTdDueDate('01/03/2028');
      setTdUnitPrice('');
    }
    setTdAmount('');
    setTdInstitution('');

    setRfSubtype('CDB');
    setRfName('');
    setRfInstitution('');
    setRfRate('100% do CDI');
    setRfLiquidity('DIARIA');
    setRfDueDate('');
    setRfAmount('');

    setRvCategory('Ações');
    setRvSearchTicker('');
    setRvInstitution('');
    setRvQuantity('');
    setRvPrice('');
    setRvCurrentPrice('');
    setRvDividends('');
    setRvYieldRate('');
    setLiveQuoteInfo(null);

    setIsModalOpen(true);
  };

  const handleEditInvestment = (item: InvestmentItem) => {
    setEditingInvestment(item);
    setAporteDate(item.createdAt ? item.createdAt.split('T')[0] : new Date().toISOString().split('T')[0]);

    if (item.category === 'TESOURO_DIRETO') {
      setModalTab('TESOURO');
      setTdSelectedCode('');
      setTdName(item.name);
      setTdRate(item.rateOrYield || '100% SELIC');
      setTdDueDate(item.dueDate || '');
      setTdUnitPrice(item.averagePrice ? String(item.averagePrice) : '');
      setTdAmount(String(item.totalInvested));
      setTdInstitution(item.institution || '');
    } else if (item.macroType === 'FIXA') {
      setModalTab('FIXA');
      const isExempt = isTaxExemptFixedIncome(item.name, item.rateOrYield);
      setRfSubtype(
        item.category === 'CAIXINHA_PORQUINHO'
          ? 'CAIXINHA_PORQUINHO'
          : isExempt
            ? 'LCI_LCA'
            : 'CDB'
      );
      setRfName(item.name);
      setRfInstitution(item.institution || '');
      setRfRate(item.rateOrYield || '100% do CDI');
      setRfLiquidity(item.liquidity || 'DIARIA');
      setRfDueDate(item.dueDate || '');
      setRfAmount(String(item.totalInvested));
    } else {
      setModalTab('VARIAVEL');
      let cat: typeof rvCategory = 'Ações';
      if (item.category === 'FIIS') cat = 'FIIs';
      else if (item.category === 'ETFS') cat = 'ETFs';
      else if (item.category === 'CRIPTO') cat = 'Criptomoedas';
      else if (item.category === 'BDRS_STOCKS') cat = item.ticker && !/\d$/.test(item.ticker) ? 'Stocks' : 'BDRs';
      setRvCategory(cat);
      setRvSearchTicker(item.ticker ? `${item.ticker} - ${item.name}` : item.name);
      setRvInstitution(item.institution || '');
      setRvQuantity(item.quantity ? String(item.quantity) : '1');
      setRvPrice(item.averagePrice ? String(item.averagePrice) : '');
      setRvCurrentPrice(item.currentPrice ? String(item.currentPrice) : '');
      setRvDividends(item.totalDividendsReceived ? String(item.totalDividendsReceived) : '');
      setRvYieldRate(item.rateOrYield || '');
    }

    setIsModalOpen(true);
  };

  // Salvar Aporte (Tesouro | Renda Fixa | Renda Variável)
  const handleSaveInvestment = async () => {
    const selectedIsoDate = aporteDate ? new Date(`${aporteDate}T12:00:00Z`).toISOString() : new Date().toISOString();

    if (modalTab === 'TESOURO') {
      const amt = parseFloat(tdAmount.replace(',', '.')) || 0;
      const pu = parseFloat(tdUnitPrice.replace(',', '.')) || 0;
      if (!tdName.trim() || amt <= 0) return;

      const qty = pu > 0 ? Number((amt / pu).toFixed(4)) : 1;
      const avgP = pu > 0 ? pu : amt;

      if (editingInvestment) {
        await investmentsService.updateInvestment(editingInvestment.id, {
          category: 'TESOURO_DIRETO',
          name: tdName.trim(),
          institution: tdInstitution.trim() || 'Tesouro Nacional',
          rate_or_yield: tdRate || 'SELIC',
          liquidity: 'D+1',
          due_date: tdDueDate || 'No vencimento',
          quantity: qty,
          average_price: avgP,
          invested_amount: amt,
          current_value: amt,
          created_at: selectedIsoDate,
        });
        setInvestments(prev =>
          prev.map(inv =>
            inv.id === editingInvestment.id
              ? {
                  ...inv,
                  category: 'TESOURO_DIRETO',
                  macroType: 'FIXA',
                  name: tdName.trim(),
                  institution: tdInstitution.trim() || 'Tesouro Nacional',
                  rateOrYield: tdRate || 'SELIC',
                  liquidity: 'D+1',
                  dueDate: tdDueDate || 'No vencimento',
                  quantity: qty,
                  averagePrice: avgP,
                  currentPrice: avgP,
                  totalInvested: amt,
                  currentBalance: amt,
                  createdAt: selectedIsoDate,
                }
              : inv
          )
        );
      } else {
        const created = await investmentsService.createInvestment({
          macro_type: 'FIXA',
          category: 'TESOURO_DIRETO',
          name: tdName.trim(),
          institution: tdInstitution.trim() || 'Tesouro Nacional',
          rate_or_yield: tdRate || 'SELIC',
          liquidity: 'D+1',
          due_date: tdDueDate || 'No vencimento',
          quantity: qty,
          average_price: avgP,
          invested_amount: amt,
          current_value: amt,
          profitability_pct: 0,
          created_at: selectedIsoDate,
        });

        const newItem: InvestmentItem = {
          id: created?.id || generateUuid(),
          macroType: 'FIXA',
          category: 'TESOURO_DIRETO',
          name: tdName.trim(),
          institution: tdInstitution.trim() || 'Tesouro Nacional',
          rateOrYield: tdRate || 'SELIC',
          liquidity: 'D+1',
          dueDate: tdDueDate || 'No vencimento',
          quantity: qty,
          averagePrice: avgP,
          currentPrice: avgP,
          totalInvested: amt,
          currentBalance: amt,
          totalDividendsReceived: 0,
          isFgcProtected: false,
          createdAt: created?.created_at || selectedIsoDate,
        };
        setInvestments(prev => [newItem, ...prev]);
      }

      notifyDashboardRefresh();
      setIsModalOpen(false);
      showToast(editingInvestment ? 'Título atualizado com sucesso.' : 'Título do Tesouro Direto adicionado.');
      return;
    }

    if (modalTab === 'FIXA') {
      const amt = parseFloat(rfAmount.replace(',', '.')) || 0;
      if (!rfName.trim() || amt <= 0) return;

      const finalCategory: AssetCategory = rfSubtype === 'CAIXINHA_PORQUINHO' ? 'CAIXINHA_PORQUINHO' : 'CDB_LCI_LCA';
      const normalizedRate =
        rfSubtype === 'LCI_LCA' && !/isent/i.test(rfRate) ? `${rfRate.trim()} (Isento IR)` : rfRate.trim() || '100% do CDI';
      const dueStr = rfLiquidity === 'DIARIA' ? 'Liquidez diária (D+0)' : rfDueDate.trim() || 'No vencimento';

      if (editingInvestment) {
        await investmentsService.updateInvestment(editingInvestment.id, {
          category: finalCategory,
          name: rfName.trim(),
          institution: rfInstitution.trim(),
          rate_or_yield: normalizedRate,
          liquidity: rfLiquidity,
          due_date: dueStr,
          invested_amount: amt,
          current_value: amt,
          created_at: selectedIsoDate,
        });
        setInvestments(prev =>
          prev.map(inv =>
            inv.id === editingInvestment.id
              ? {
                  ...inv,
                  category: finalCategory,
                  macroType: 'FIXA',
                  name: rfName.trim(),
                  institution: rfInstitution.trim(),
                  rateOrYield: normalizedRate,
                  liquidity: rfLiquidity,
                  dueDate: dueStr,
                  totalInvested: amt,
                  currentBalance: amt,
                  createdAt: selectedIsoDate,
                }
              : inv
          )
        );
      } else {
        const created = await investmentsService.createInvestment({
          macro_type: 'FIXA',
          category: finalCategory,
          name: rfName.trim(),
          institution: rfInstitution.trim(),
          rate_or_yield: normalizedRate,
          liquidity: rfLiquidity,
          due_date: dueStr,
          quantity: 1,
          average_price: amt,
          invested_amount: amt,
          current_value: amt,
          profitability_pct: 0,
          created_at: selectedIsoDate,
        });

        const newItem: InvestmentItem = {
          id: created?.id || generateUuid(),
          macroType: 'FIXA',
          category: finalCategory,
          name: rfName.trim(),
          institution: rfInstitution.trim(),
          rateOrYield: normalizedRate,
          liquidity: rfLiquidity,
          dueDate: dueStr,
          quantity: 1,
          averagePrice: amt,
          currentPrice: amt,
          totalInvested: amt,
          currentBalance: amt,
          totalDividendsReceived: 0,
          isFgcProtected: rfSubtype !== 'CRI_CRA',
          createdAt: created?.created_at || selectedIsoDate,
        };
        setInvestments(prev => [newItem, ...prev]);
      }

      notifyDashboardRefresh();
      setIsModalOpen(false);
      showToast(editingInvestment ? 'Aplicação atualizada.' : 'Aplicação de Renda Fixa adicionada.');
      return;
    }

    // RENDA VARIÁVEL
    const q = parseFloat(rvQuantity.replace(',', '.')) || 0;
    const p = parseFloat(rvPrice.replace(',', '.')) || 0;
    const cp = parseFloat(rvCurrentPrice.replace(',', '.')) || (liveQuoteInfo?.price ? liveQuoteInfo.price : p);
    const divRec = parseFloat(rvDividends.replace(',', '.')) || 0;

    if (!rvSearchTicker.trim() || q <= 0 || p <= 0) return;

    const tickerSymbol = rvSearchTicker.split(' - ')[0].trim().toUpperCase();
    const assetFullName = rvSearchTicker.split(' - ')[1]?.trim() || liveQuoteInfo?.name || tickerSymbol;
    const totalInv = Number((q * p).toFixed(2));
    const curBal = Number((q * cp).toFixed(2));
    const profitPct = totalInv > 0 ? ((curBal - totalInv) / totalInv) * 100 : 0;

    let cat: AssetCategory = 'ACOES';
    if (rvCategory === 'FIIs') cat = 'FIIS';
    else if (rvCategory === 'ETFs') cat = 'ETFS';
    else if (rvCategory === 'BDRs' || rvCategory === 'Stocks') cat = 'BDRS_STOCKS';
    else if (rvCategory === 'Criptomoedas') cat = 'CRIPTO';

    if (editingInvestment) {
      await investmentsService.updateInvestment(editingInvestment.id, {
        category: cat,
        name: assetFullName,
        ticker: tickerSymbol,
        institution: rvInstitution.trim(),
        rate_or_yield: rvYieldRate || undefined,
        quantity: q,
        average_price: p,
        invested_amount: totalInv,
        current_value: curBal,
        profitability_pct: profitPct,
        total_dividends_received: divRec,
        created_at: selectedIsoDate,
      });

      setInvestments(prev =>
        prev.map(inv =>
          inv.id === editingInvestment.id
            ? {
                ...inv,
                macroType: 'VARIAVEL',
                category: cat,
                name: assetFullName,
                ticker: tickerSymbol,
                institution: rvInstitution.trim(),
                rateOrYield: rvYieldRate || undefined,
                quantity: q,
                averagePrice: p,
                currentPrice: cp,
                totalInvested: totalInv,
                currentBalance: curBal,
                totalDividendsReceived: divRec,
                createdAt: selectedIsoDate,
              }
            : inv
        )
      );
    } else {
      const created = await investmentsService.createInvestment({
        macro_type: 'VARIAVEL',
        category: cat,
        name: assetFullName,
        ticker: tickerSymbol,
        institution: rvInstitution.trim(),
        rate_or_yield: rvYieldRate || undefined,
        quantity: q,
        average_price: p,
        invested_amount: totalInv,
        current_value: curBal,
        profitability_pct: profitPct,
        total_dividends_received: divRec,
        created_at: selectedIsoDate,
      });

      const newItem: InvestmentItem = {
        id: created?.id || generateUuid(),
        macroType: 'VARIAVEL',
        category: cat,
        name: assetFullName,
        ticker: tickerSymbol,
        institution: rvInstitution.trim(),
        rateOrYield: rvYieldRate || undefined,
        quantity: q,
        averagePrice: p,
        currentPrice: cp,
        totalInvested: totalInv,
        currentBalance: curBal,
        totalDividendsReceived: divRec,
        createdAt: created?.created_at || selectedIsoDate,
      };
      setInvestments(prev => [newItem, ...prev]);
    }

    notifyDashboardRefresh();
    setIsModalOpen(false);
    showToast(editingInvestment ? 'Ativo atualizado.' : `${tickerSymbol} adicionado à carteira.`);
  };

  // Excluir
  const handleConfirmDelete = async () => {
    if (!deleteCandidate) return;
    await investmentsService.deleteInvestment(deleteCandidate.id);
    setInvestments(prev => prev.filter(i => i.id !== deleteCandidate.id));
    setDeleteCandidate(null);
    notifyDashboardRefresh();
    showToast('Ativo removido da carteira.');
  };

  // Importador B3 (.xlsx / .csv)
  const handleProcessB3File = async (file: File) => {
    setB3Parsing(true);
    setB3Error('');
    setB3FileName(file.name);
    try {
      const parsed = await parseB3PortfolioFile(file);
      if (parsed.length === 0) {
        setB3Error(
          'Nenhum ativo reconhecido neste arquivo. Baixe o relatório "Posição Consolidada" em Excel (.xlsx) na Área do Investidor da B3.'
        );
      } else {
        setB3Candidates(parsed);
        setB3Step(2);
      }
    } catch (err) {
      console.error('Erro ao ler planilha B3:', err);
      setB3Error('Não foi possível ler o arquivo. Verifique se é um arquivo .xlsx, .xls ou .csv válido.');
    } finally {
      setB3Parsing(false);
    }
  };

  const handleConfirmB3Import = async () => {
    const selected = b3Candidates.filter(c => c.checked);
    if (selected.length === 0) return;

    setB3Importing(true);
    try {
      const createdItems: InvestmentItem[] = [];
      const nowIso = new Date().toISOString();

      for (const item of selected) {
        const created = await investmentsService.createInvestment({
          macro_type: item.macroType,
          category: item.category,
          name: item.name,
          ticker: item.ticker,
          institution: item.institution,
          rate_or_yield: item.rateOrYield,
          liquidity: item.category === 'TESOURO_DIRETO' ? 'D+1' : 'DIARIA',
          due_date: item.dueDate,
          quantity: item.quantity,
          average_price: item.averagePrice,
          invested_amount: item.totalInvested,
          current_value: item.currentBalance,
          profitability_pct:
            item.totalInvested > 0 ? ((item.currentBalance - item.totalInvested) / item.totalInvested) * 100 : 0,
          created_at: nowIso,
        });

        createdItems.push({
          id: created?.id || generateUuid(),
          macroType: item.macroType,
          category: item.category,
          name: item.name,
          ticker: item.ticker,
          institution: item.institution,
          rateOrYield: item.rateOrYield,
          liquidity: item.category === 'TESOURO_DIRETO' ? 'D+1' : 'DIARIA',
          dueDate: item.dueDate,
          quantity: item.quantity,
          averagePrice: item.averagePrice,
          currentPrice: item.currentPrice,
          totalInvested: item.totalInvested,
          currentBalance: item.currentBalance,
          totalDividendsReceived: 0,
          isFgcProtected: item.category === 'CDB_LCI_LCA' || item.category === 'CAIXINHA_PORQUINHO',
          createdAt: created?.created_at || nowIso,
        });
      }

      setInvestments(prev => [...createdItems, ...prev]);
      notifyDashboardRefresh();
      setIsB3ModalOpen(false);
      setB3Step(1);
      setB3Candidates([]);
      showToast(`${createdItems.length} ativos importados da B3 com sucesso!`);
    } finally {
      setB3Importing(false);
    }
  };

  // Salvar Metas de Alocação
  const draftTargetsSum =
    draftTargets.TESOURO +
    draftTargets.RENDA_FIXA +
    draftTargets.FIIS +
    draftTargets.ACOES +
    draftTargets.EXTERIOR +
    draftTargets.CRIPTO;

  const handleSaveTargets = () => {
    if (draftTargetsSum !== 100) return;
    setAllocationTargets(draftTargets);
    try {
      localStorage.setItem('kaxxa_invest_targets', JSON.stringify(draftTargets));
    } catch {}
    setIsTargetsModalOpen(false);
    showToast('Metas de alocação atualizadas.');
  };

  // Preview de rendimento dentro do modal Tesouro / Renda Fixa
  const modalPreviewFixed = useMemo(() => {
    if (modalTab === 'TESOURO') {
      const amt = parseFloat(tdAmount.replace(',', '.')) || 0;
      if (amt <= 0) return null;
      return calculateFixedIncomeReal(amt, tdRate || 'SELIC', market, undefined, tdName);
    }
    if (modalTab === 'FIXA') {
      const amt = parseFloat(rfAmount.replace(',', '.')) || 0;
      if (amt <= 0) return null;
      const rateStr = rfSubtype === 'LCI_LCA' ? `${rfRate} Isento` : rfRate;
      return calculateFixedIncomeReal(amt, rateStr, market, undefined, rfName);
    }
    return null;
  }, [modalTab, tdAmount, tdRate, tdName, rfAmount, rfRate, rfSubtype, rfName, market]);

  return (
    <div className="w-full pb-14 space-y-6 font-sans">
      {/* =========================================================================
          1. CABEÇALHO EDITORIAL + FAIXA DE TAXAS OFICIAIS DO BANCO CENTRAL
      ========================================================================= */}
      <header className="kaxxa-reveal flex flex-col lg:flex-row lg:items-end justify-between gap-4 pt-1">
        <div>
          <h1 className="text-3xl sm:text-[36px] font-semibold tracking-[-0.03em] text-[var(--kaxxa-ink)] leading-tight">
            Investimentos
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" />
              Selic <strong className="text-[var(--kaxxa-ink)]">{market.selic.toFixed(2).replace('.', ',')}%</strong>
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)]">
              CDI <strong className="text-[var(--kaxxa-ink)]">{market.cdi.toFixed(2).replace('.', ',')}%</strong>
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)]">
              IPCA 12m <strong className="text-[var(--kaxxa-ink)]">{market.ipca12m.toFixed(2).replace('.', ',')}%</strong>
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)]">
              USD <strong className="text-[var(--kaxxa-ink)]">R$ {market.usdBrl.toFixed(2).replace('.', ',')}</strong>
            </span>
            {loadingMarket && <span className="text-[10.5px] opacity-60">Sincronizando BCB...</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleManualRefreshQuotes}
            disabled={refreshingQuotes}
            className="kaxxa-pill-bar w-9 h-9 rounded-full flex items-center justify-center text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
            title="Atualizar cotações ao vivo"
          >
            <RefreshCw size={14} className={refreshingQuotes ? 'animate-spin' : ''} />
          </button>

          <button
            type="button"
            onClick={() => {
              setB3Step(1);
              setB3Error('');
              setIsB3ModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full kaxxa-pill-bar text-xs font-semibold text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
          >
            <Upload size={13} className="kaxxa-accent-text" />
            <span>Importar B3</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDraftTargets(allocationTargets);
              setIsTargetsModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full kaxxa-pill-bar text-xs font-semibold text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
          >
            <Target size={13} className="kaxxa-accent-text" />
            <span>Metas</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenNewInvestment('TESOURO')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm"
          >
            <Plus size={14} strokeWidth={2.2} />
            <span>Novo aporte</span>
          </button>
        </div>
      </header>

      {/* TOAST */}
      {toastMsg && (
        <div className="kaxxa-reveal px-4 py-3 rounded-2xl kaxxa-accent-bg-soft border border-[var(--kaxxa-border)] flex items-center justify-between text-xs font-medium">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 size={15} />
            <span>{toastMsg}</span>
          </span>
          <button type="button" onClick={() => setToastMsg(null)} className="opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* =========================================================================
          2. 4 KPI CARDS EXECUTIVOS
      ========================================================================= */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1 — HERO OBSIDIAN */}
        <div className="kaxxa-hero-card kaxxa-reveal kaxxa-reveal-1 p-5 sm:p-6 flex flex-col justify-between min-h-[156px]">
          <div className="flex items-center justify-between gap-2 text-xs text-white/65 font-medium">
            <span className="flex items-center gap-2">
              <TrendingUp size={14} className="text-[var(--kaxxa-accent-bright)]" />
              <span>Patrimônio investido</span>
            </span>
            {totalInvestedGlobal > 0 && (
              <span
                className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                  totalProfitConsolidated >= 0 ? 'bg-[#22C55E]/20 text-[#34D399]' : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {totalProfitConsolidated >= 0 ? '+' : ''}
                {profitPctTotal.toFixed(1)}%
              </span>
            )}
          </div>

          <div className="my-2.5 text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] text-white tabular-nums leading-none">
            R$ {formatCurrency(currentBalanceGlobal)}
          </div>

          <div className="flex items-end justify-between gap-2">
            <span className="text-[11px] text-white/55 tabular-nums truncate">
              Aplicado: R$ {formatCurrency(totalInvestedGlobal)}
            </span>
            <svg viewBox="0 0 64 22" className="w-16 h-6 shrink-0 overflow-visible">
              <path
                d="M2 18 L14 14 L26 15 L38 9 L50 10 L62 3"
                fill="none"
                stroke="var(--kaxxa-accent-bright)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>

        {/* Card 2 — VALOR LÍQUIDO PÓS-IR */}
        <div className="kaxxa-card kaxxa-reveal kaxxa-reveal-2 p-5 sm:p-6 flex flex-col justify-between min-h-[156px]">
          <div className="flex items-center gap-2 text-xs text-[var(--kaxxa-muted)] font-medium">
            <Shield size={14} className="kaxxa-accent-text" />
            <span>Valor líquido (pós-IR)</span>
          </div>

          <div className="my-2.5 text-2xl sm:text-[26px] font-semibold tracking-[-0.025em] text-[var(--kaxxa-ink)] tabular-nums leading-none">
            R$ {formatCurrency(totalNetBalance)}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] tabular-nums">
              IR est.: R$ {formatCurrency(totalEstimatedTax)}
            </span>
            {taxExemptCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium kaxxa-accent-bg-soft">
                {taxExemptCount} isentos
              </span>
            )}
          </div>
        </div>

        {/* Card 3 — RENDA PASSIVA / PROVENTOS */}
        <div className="kaxxa-card kaxxa-reveal kaxxa-reveal-3 p-5 sm:p-6 flex flex-col justify-between min-h-[156px]">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--kaxxa-muted)] font-medium">
            <span className="flex items-center gap-1.5">
              <Coins size={14} className="kaxxa-accent-text" />
              <span>Rendimento mensal est.</span>
            </span>
            {yieldOnCostPct > 0 && (
              <span className="text-[10.5px] font-semibold kaxxa-accent-text tabular-nums">
                {yieldOnCostPct.toFixed(1)}% a.a.
              </span>
            )}
          </div>

          <div className="my-2.5 text-2xl sm:text-[26px] font-semibold tracking-[-0.025em] kaxxa-accent-text tabular-nums leading-none">
            +R$ {formatCurrency(totalMonthlyEstimatedIncome)}
          </div>

          <span className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
            Proventos recebidos: <strong className="text-[var(--kaxxa-ink)]">R$ {formatCurrency(dividendsReceivedTotal)}</strong>
          </span>
        </div>

        {/* Card 4 — COMPARATIVO VS CDI */}
        <div className="kaxxa-card kaxxa-reveal kaxxa-reveal-4 p-5 sm:p-6 flex flex-col justify-between min-h-[156px]">
          <div className="flex items-center gap-2 text-xs text-[var(--kaxxa-muted)] font-medium">
            <Activity size={14} className="kaxxa-accent-text" />
            <span>Carteira vs CDI</span>
          </div>

          <div className="my-2.5 text-2xl sm:text-[26px] font-semibold tracking-[-0.025em] text-[var(--kaxxa-ink)] tabular-nums leading-none">
            {currentBalanceGlobal > 0 ? `${pctOfCdi.toFixed(0)}% do CDI` : '—'}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] font-medium">
              {consolidatedAssets.length} {consolidatedAssets.length === 1 ? 'ativo' : 'ativos'}
            </span>
            <span>CDI real {market.cdi.toFixed(2).replace('.', ',')}%</span>
          </div>
        </div>
      </section>

      {/* =========================================================================
          3. SELETOR DE VISÕES EM CÁPSULA + BUSCA
      ========================================================================= */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="kaxxa-pill-bar rounded-full p-1 inline-flex items-center gap-0.5 self-start overflow-x-auto max-w-full">
          {(
            [
              ['CARTEIRA', 'Carteira'],
              ['TESOURO', 'Tesouro Direto'],
              ['METAS', 'Metas & Proventos'],
              ['LANCAMENTOS', 'Lançamentos'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveView(key)}
              className={`px-4 py-1.5 rounded-full text-xs whitespace-nowrap transition-all ${
                activeView === key
                  ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white font-semibold'
                  : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] font-medium'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {(activeView === 'CARTEIRA' || activeView === 'TESOURO' || activeView === 'LANCAMENTOS') && (
          <div className="relative w-full md:w-64">
            <Search
              size={14}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={activeView === 'TESOURO' ? 'Buscar título do Tesouro...' : 'Buscar ativo, ticker ou banco...'}
              className="w-full rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] pl-9 pr-8 py-2 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
              >
                <X size={13} />
              </button>
            )}
          </div>
        )}
      </section>

      {/* =========================================================================
          VISÃO 1: CARTEIRA CONSOLIDADA
      ========================================================================= */}
      {activeView === 'CARTEIRA' && (
        <section className="space-y-4 kaxxa-reveal">
          {/* Chips de Classe */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['ALL', 'Todas as classes', currentBalanceGlobal],
                ['TESOURO', 'Tesouro Direto', classTotals.TESOURO],
                ['RENDA_FIXA', 'Renda Fixa', classTotals.RENDA_FIXA],
                ['FIIS', 'FIIs', classTotals.FIIS],
                ['ACOES', 'Ações B3', classTotals.ACOES],
                ['EXTERIOR', 'Exterior & ETFs', classTotals.EXTERIOR],
                ['CRIPTO', 'Cripto', classTotals.CRIPTO],
              ] as const
            ).map(([key, label, totalVal]) => {
              const active = classFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setClassFilter(key)}
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs border transition-all ${
                    active
                      ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white border-transparent font-semibold'
                      : 'bg-[var(--kaxxa-surface)] border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] font-medium'
                  }`}
                >
                  <span>{label}</span>
                  {totalVal > 0 && (
                    <span className={`text-[10.5px] tabular-nums ${active ? 'text-white/80' : 'text-[var(--kaxxa-muted)]'}`}>
                      R$ {formatCurrency(totalVal)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {filteredConsolidated.length === 0 ? (
            <div className="kaxxa-card p-12 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center mx-auto">
                <Landmark size={22} />
              </div>
              <div>
                <h3 className="text-base font-semibold text-[var(--kaxxa-ink)]">
                  {investments.length === 0
                    ? 'Sua carteira de investimentos está vazia'
                    : 'Nenhum ativo encontrado para este filtro'}
                </h3>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-1 max-w-md mx-auto">
                  {investments.length === 0
                    ? 'Adicione títulos do Tesouro Direto, CDBs, Ações ou FIIs — ou importe sua Posição Consolidada direto da B3 em segundos.'
                    : 'Limpe a busca ou selecione outra classe de ativos.'}
                </p>
              </div>
              {investments.length === 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setB3Step(1);
                      setIsB3ModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full kaxxa-pill-bar text-xs font-semibold text-[var(--kaxxa-ink)]"
                  >
                    <Upload size={13} className="kaxxa-accent-text" />
                    <span>Importar planilha da B3</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenNewInvestment('TESOURO')}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm"
                  >
                    <Plus size={14} />
                    <span>Novo aporte</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="kaxxa-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] text-[11px] font-semibold text-[var(--kaxxa-muted)]">
                      <th className="py-3.5 px-5">Ativo</th>
                      <th className="py-3.5 px-4">Classe</th>
                      <th className="py-3.5 px-4">Taxa / Preço</th>
                      <th className="py-3.5 px-4 text-right">Aplicado</th>
                      <th className="py-3.5 px-4 text-right">Saldo atual</th>
                      <th className="py-3.5 px-4 text-right">Resultado</th>
                      <th className="py-3.5 px-4 text-right">Peso</th>
                      <th className="py-3.5 px-5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--kaxxa-border)]">
                    {filteredConsolidated.map(asset => {
                      const primaryItem = asset.items[0];
                      return (
                        <tr key={asset.key} className="hover:bg-[var(--kaxxa-surface-muted)] transition-colors group">
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] flex items-center justify-center shrink-0">
                                {asset.category === 'TESOURO_DIRETO' ? (
                                  <Landmark size={15} className="kaxxa-accent-text" />
                                ) : asset.macroType === 'FIXA' ? (
                                  <BankLogo name={asset.institutionsList[0] || asset.name} size="xs" />
                                ) : (
                                  <span className="text-[10.5px] font-semibold kaxxa-accent-text">
                                    {(asset.ticker || asset.name).slice(0, 4)}
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-[var(--kaxxa-ink)] truncate">
                                    {asset.ticker ? `${asset.ticker}` : asset.name}
                                  </span>
                                  {asset.taxExempt && (
                                    <span className="text-[9.5px] px-1.5 py-0.5 rounded-full kaxxa-accent-bg-soft font-semibold shrink-0">
                                      Isento IR
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[var(--kaxxa-muted)] truncate">
                                  {asset.ticker ? `${asset.name} · ` : ''}
                                  {asset.institutionsList[0] || 'Carteira'}
                                  {asset.dueDate ? ` · Venc. ${asset.dueDate}` : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="px-2.5 py-1 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] text-[10.5px] font-medium">
                              {getCategoryLabel(asset.category)}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-[var(--kaxxa-muted)] whitespace-nowrap tabular-nums">
                            {asset.macroType === 'FIXA' ? (
                              <span>{asset.rateOrYield || '100% do CDI'}</span>
                            ) : (
                              <span>
                                {asset.totalQuantity.toLocaleString('pt-BR', { maximumFractionDigits: 4 })} un · R${' '}
                                {formatCurrency(asset.latestPrice)}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right text-[var(--kaxxa-muted)] whitespace-nowrap tabular-nums">
                            R$ {formatCurrency(asset.totalInvested)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-semibold text-[var(--kaxxa-ink)] whitespace-nowrap tabular-nums">
                            R$ {formatCurrency(asset.currentBalance)}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                            <span
                              className={`font-semibold ${
                                asset.profit >= 0 ? 'kaxxa-accent-text' : 'text-rose-500'
                              }`}
                            >
                              {asset.profit >= 0 ? '+' : ''}
                              {asset.profitPct.toFixed(1)}%
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right text-[var(--kaxxa-muted)] whitespace-nowrap tabular-nums">
                            {asset.portfolioPct.toFixed(1)}%
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleEditInvestment(primaryItem)}
                                className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface)] transition-colors"
                                title="Editar ativo"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteCandidate(primaryItem)}
                                className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                                title="Excluir ativo"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* =========================================================================
          VISÃO 2: TESOURO DIRETO (CARTEIRA + CATÁLOGO OFICIAL DO DIA)
      ========================================================================= */}
      {activeView === 'TESOURO' && (
        <section className="space-y-5 kaxxa-reveal">
          {/* Meus Títulos Públicos */}
          {myTreasuryAssets.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Seus títulos públicos</h2>
                <span className="text-xs font-semibold kaxxa-accent-text tabular-nums">
                  Total: R$ {formatCurrency(classTotals.TESOURO)}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {myTreasuryAssets.map(asset => (
                  <div key={asset.key} className="kaxxa-card p-5 flex flex-col justify-between gap-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0">
                          <Landmark size={17} />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)] truncate">{asset.name}</h3>
                          <p className="text-xs text-[var(--kaxxa-muted)] truncate">
                            {asset.rateOrYield} · Venc. {asset.dueDate || '—'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleEditInvestment(asset.items[0])}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]"
                      >
                        <Pencil size={13} />
                      </button>
                    </div>

                    <div className="pt-3 border-t border-[var(--kaxxa-border)] flex items-baseline justify-between gap-2 tabular-nums">
                      <div>
                        <span className="text-[11px] text-[var(--kaxxa-muted)] block">Saldo atualizado</span>
                        <span className="text-lg font-semibold text-[var(--kaxxa-ink)]">
                          R$ {formatCurrency(asset.currentBalance)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] text-[var(--kaxxa-muted)] block">Líquido pós-IR</span>
                        <span className="text-xs font-semibold kaxxa-accent-text">
                          R$ {formatCurrency(asset.netBalance)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Catálogo Oficial de Títulos do Tesouro Direto */}
          <div className="kaxxa-card overflow-hidden">
            <div className="p-5 border-b border-[var(--kaxxa-border)] flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">
                  Títulos do Tesouro Direto disponíveis
                </h2>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-0.5">
                  Taxas calibradas com Selic ({market.selic.toFixed(2).replace('.', ',')}%) e IPCA (
                  {market.ipca12m.toFixed(2).replace('.', ',')}%) · Clique em Aportar para registrar em 1 clique
                </p>
              </div>

              <div className="kaxxa-pill-bar rounded-full p-1 inline-flex items-center gap-0.5 self-start overflow-x-auto max-w-full">
                {(
                  [
                    ['ALL', 'Todos'],
                    ['SELIC', 'Selic'],
                    ['IPCA', 'IPCA+'],
                    ['PREFIXADO', 'Prefixado'],
                    ['RENDA_MAIS', 'RendA+'],
                    ['EDUCA_MAIS', 'Educa+'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTreasuryFilter(key)}
                    className={`px-3 py-1 rounded-full text-xs whitespace-nowrap transition-all ${
                      treasuryFilter === key
                        ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white font-semibold'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] font-medium'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] text-[11px] font-semibold text-[var(--kaxxa-muted)]">
                    <th className="py-3.5 px-5">Título público</th>
                    <th className="py-3.5 px-4">Rentabilidade anual</th>
                    <th className="py-3.5 px-4">Vencimento</th>
                    <th className="py-3.5 px-4 text-right">Preço unitário</th>
                    <th className="py-3.5 px-4 text-right">Invest. mínimo</th>
                    <th className="py-3.5 px-5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--kaxxa-border)]">
                  {filteredTreasuryCatalog.map(bond => (
                    <tr key={bond.code} className="hover:bg-[var(--kaxxa-surface-muted)] transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-2.5">
                          <span className="w-2 h-2 rounded-full bg-[var(--kaxxa-accent)] shrink-0" />
                          <div>
                            <span className="font-semibold text-[var(--kaxxa-ink)] block">{bond.name}</span>
                            <span className="text-[10.5px] text-[var(--kaxxa-muted)]">
                              {bond.category === 'SELIC'
                                ? 'Reserva e liquidez D+1'
                                : bond.category === 'IPCA'
                                  ? 'Proteção contra inflação'
                                  : bond.category === 'RENDA_MAIS'
                                    ? 'Aposentadoria complementar'
                                    : bond.category === 'EDUCA_MAIS'
                                      ? 'Planejamento educacional'
                                      : 'Taxa travada até o vencimento'}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-semibold kaxxa-accent-text whitespace-nowrap tabular-nums">
                        {bond.rateLabel}
                      </td>
                      <td className="py-3.5 px-4 text-[var(--kaxxa-muted)] whitespace-nowrap tabular-nums">
                        {bond.maturityDate}
                      </td>
                      <td className="py-3.5 px-4 text-right font-medium text-[var(--kaxxa-ink)] whitespace-nowrap tabular-nums">
                        R$ {formatCurrency(bond.unitPrice)}
                      </td>
                      <td className="py-3.5 px-4 text-right text-[var(--kaxxa-muted)] whitespace-nowrap tabular-nums">
                        R$ {formatCurrency(bond.minInvestment)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenNewInvestment('TESOURO', bond)}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full kaxxa-btn-primary text-[11px] font-semibold"
                        >
                          <Plus size={12} />
                          <span>Aportar</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* =========================================================================
          VISÃO 3: METAS DE ALOCAÇÃO (REBALANCEAMENTO) & PROVENTOS
      ========================================================================= */}
      {activeView === 'METAS' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 kaxxa-reveal">
          {/* Coluna Esquerda (7 cols): Rebalanceamento Inteligente */}
          <div className="lg:col-span-7 kaxxa-card p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Metas de alocação & rebalanceamento</h2>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-0.5">
                  Compare sua carteira atual com o percentual ideal por classe
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDraftTargets(allocationTargets);
                  setIsTargetsModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] hover:bg-[var(--kaxxa-accent-soft)] text-xs font-semibold text-[var(--kaxxa-ink)] transition-colors"
              >
                <SlidersHorizontal size={12} />
                <span>Ajustar metas</span>
              </button>
            </div>

            {topRebalanceSuggestion && currentBalanceGlobal > 0 && (
              <div className="p-4 rounded-2xl kaxxa-accent-bg-soft border border-[var(--kaxxa-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider block">
                    Sugestão para o próximo aporte
                  </span>
                  <p className="text-xs text-[var(--kaxxa-ink)] font-medium">
                    <strong>{topRebalanceSuggestion.label}</strong> está{' '}
                    <strong className="tabular-nums">{topRebalanceSuggestion.diffPct.toFixed(1)} p.p.</strong> abaixo da
                    sua meta ({topRebalanceSuggestion.currentPct.toFixed(1)}% atual vs {topRebalanceSuggestion.targetPct}%
                    ideal).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleOpenNewInvestment(
                      topRebalanceSuggestion.key === 'TESOURO'
                        ? 'TESOURO'
                        : topRebalanceSuggestion.key === 'RENDA_FIXA'
                          ? 'FIXA'
                          : 'VARIAVEL'
                    )
                  }
                  className="inline-flex items-center gap-1 px-4 py-2 rounded-full kaxxa-btn-primary text-xs font-semibold shrink-0"
                >
                  <span>Aportar</span>
                  <ArrowUpRight size={13} />
                </button>
              </div>
            )}

            <div className="space-y-4">
              {rebalanceRows.map(row => {
                const isUnder = row.diffPct > 0.5;
                return (
                  <div key={row.key} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-[var(--kaxxa-ink)]">{row.label}</span>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="text-[var(--kaxxa-muted)]">
                          Atual <strong className="text-[var(--kaxxa-ink)]">{row.currentPct.toFixed(1)}%</strong>
                        </span>
                        <span className="text-[var(--kaxxa-muted)]">Meta {row.targetPct}%</span>
                        <span
                          className={`text-[11px] font-semibold min-w-[74px] text-right ${
                            isUnder ? 'kaxxa-accent-text' : 'text-[var(--kaxxa-muted)]'
                          }`}
                        >
                          {row.diffAmount > 1
                            ? `+R$ ${formatCurrency(row.diffAmount)}`
                            : row.diffAmount < -1
                              ? `Acima`
                              : 'Na meta'}
                        </span>
                      </div>
                    </div>

                    <div className="relative w-full h-2 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#0F6E4A] to-[#22C55E] transition-all duration-500"
                        style={{ width: `${Math.min(100, row.currentPct)}%` }}
                      />
                      {row.targetPct > 0 && row.targetPct < 100 && (
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-[var(--kaxxa-ink)] opacity-60"
                          style={{ left: `${row.targetPct}%` }}
                          title={`Meta: ${row.targetPct}%`}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Coluna Direita (5 cols): Aportes dos Últimos 12 Meses + Proventos */}
          <div className="lg:col-span-5 space-y-5">
            <div className="kaxxa-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Ritmo de aportes (12 meses)</h2>
                  <p className="text-xs text-[var(--kaxxa-muted)]">Evolução mensal do capital investido</p>
                </div>
                <Calendar size={15} className="text-[var(--kaxxa-muted)]" />
              </div>

              <div className="grid grid-cols-12 gap-1.5 items-end h-32 pt-3">
                {historyAportes.map(slot => {
                  const pct = slot.total > 0 ? Math.max(14, (slot.total / maxMonthlyAporte) * 100) : 8;
                  return (
                    <div
                      key={slot.key}
                      className="flex flex-col items-center gap-1.5 h-full justify-end group"
                      title={`${slot.label}: R$ ${formatCurrency(slot.total)}`}
                    >
                      <div className="w-full flex-1 flex items-end justify-center">
                        <div
                          className={`w-full max-w-[14px] rounded-full transition-all ${
                            slot.total > 0
                              ? 'bg-gradient-to-t from-[#0F6E4A] to-[#22C55E]'
                              : 'bg-[var(--kaxxa-surface-muted)]'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[9.5px] text-[var(--kaxxa-muted)]">{slot.label[0]}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="kaxxa-hero-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-white/65 font-medium">Projeção de renda passiva anual</span>
                <Sparkles size={15} className="text-[#34D399]" />
              </div>
              <div className="text-2xl sm:text-3xl font-semibold text-white tabular-nums leading-none">
                R$ {formatCurrency(totalMonthlyEstimatedIncome * 12)}
              </div>
              <div className="pt-3 border-t border-white/10 grid grid-cols-2 gap-3 text-xs tabular-nums">
                <div>
                  <span className="text-white/55 block text-[11px]">Média mensal</span>
                  <strong className="text-[#34D399]">R$ {formatCurrency(totalMonthlyEstimatedIncome)}</strong>
                </div>
                <div>
                  <span className="text-white/55 block text-[11px]">Dividendos acumulados</span>
                  <strong className="text-white">R$ {formatCurrency(dividendsReceivedTotal)}</strong>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =========================================================================
          VISÃO 4: EXTRATO DE LANÇAMENTOS
      ========================================================================= */}
      {activeView === 'LANCAMENTOS' && (
        <section className="kaxxa-card overflow-hidden kaxxa-reveal">
          <div className="p-4 sm:p-5 border-b border-[var(--kaxxa-border)] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Histórico de aportes</h2>
              <p className="text-xs text-[var(--kaxxa-muted)] tabular-nums">
                {sortedEntries.length} {sortedEntries.length === 1 ? 'registro' : 'registros'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setHistoryDateSortOrder(prev => (prev === 'desc' ? 'asc' : 'desc'))}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-xs font-semibold text-[var(--kaxxa-ink)]"
            >
              <ArrowUpDown size={13} />
              <span>{historyDateSortOrder === 'desc' ? 'Mais recentes' : 'Mais antigos'}</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] text-[11px] font-semibold text-[var(--kaxxa-muted)]">
                  <th className="py-3.5 px-5">Data</th>
                  <th className="py-3.5 px-4">Ativo</th>
                  <th className="py-3.5 px-4">Classe</th>
                  <th className="py-3.5 px-4">Instituição</th>
                  <th className="py-3.5 px-4 text-right">Valor aplicado</th>
                  <th className="py-3.5 px-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--kaxxa-border)]">
                {sortedEntries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-10 text-[var(--kaxxa-muted)]">
                      Nenhum aporte registrado ainda.
                    </td>
                  </tr>
                ) : (
                  sortedEntries.map(item => (
                    <tr key={item.id} className="hover:bg-[var(--kaxxa-surface-muted)] transition-colors">
                      <td className="py-3.5 px-5 text-[var(--kaxxa-muted)] tabular-nums whitespace-nowrap">
                        {item.createdAt ? new Date(item.createdAt).toLocaleDateString('pt-BR') : '—'}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-[var(--kaxxa-ink)]">
                        {item.ticker ? `${item.ticker} · ${item.name}` : item.name}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="px-2.5 py-0.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[10.5px] font-medium text-[var(--kaxxa-ink)]">
                          {getCategoryLabel(item.category)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-[var(--kaxxa-muted)]">{item.institution || '—'}</td>
                      <td className="py-3.5 px-4 text-right font-semibold text-[var(--kaxxa-ink)] tabular-nums whitespace-nowrap">
                        R$ {formatCurrency(item.totalInvested)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditInvestment(item)}
                            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface)]"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteCandidate(item)}
                            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* =========================================================================
          MODAL 1: NOVO APORTE / EDITAR (TESOURO DIRETO | RENDA FIXA | VARIÁVEL)
      ========================================================================= */}
      {isModalOpen && (
        <InvestModalShell
          title={editingInvestment ? 'Editar investimento' : 'Novo aporte'}
          subtitle="Registre Tesouro Direto, Renda Fixa ou Renda Variável"
          icon={<TrendingUp size={17} />}
          maxWidth="max-w-lg"
          onClose={() => setIsModalOpen(false)}
          footer={
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2.5 rounded-full text-xs font-semibold text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveInvestment}
                className="px-5 py-2.5 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm"
              >
                {editingInvestment ? 'Salvar alterações' : 'Confirmar aporte'}
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            {/* Abas do Modal */}
            {!editingInvestment && (
              <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                {(
                  [
                    ['TESOURO', 'Tesouro Direto'],
                    ['FIXA', 'Renda Fixa'],
                    ['VARIAVEL', 'Renda Variável'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setModalTab(key)}
                    className={`py-2 px-2 rounded-full text-xs font-semibold transition-all ${
                      modalTab === key
                        ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* === ABA TESOURO DIRETO === */}
            {modalTab === 'TESOURO' && (
              <div className="space-y-4">
                {market.treasuryBonds.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                      Escolha o título oficial do Tesouro
                    </label>
                    <select
                      value={tdSelectedCode}
                      onChange={e => {
                        const found = market.treasuryBonds.find(b => b.code === e.target.value);
                        if (found) handleSelectTreasuryBond(found);
                      }}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    >
                      <option value="">Selecionar título do catálogo...</option>
                      {market.treasuryBonds.map(b => (
                        <option key={b.code} value={b.code}>
                          {b.name} — {b.rateLabel} (Venc. {b.maturityDate})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Nome do título</label>
                  <input
                    type="text"
                    value={tdName}
                    onChange={e => setTdName(e.target.value)}
                    placeholder="Ex: Tesouro IPCA+ 2035"
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Taxa contratada</label>
                    <input
                      type="text"
                      value={tdRate}
                      onChange={e => setTdRate(e.target.value)}
                      placeholder="Ex: IPCA + 7,15% a.a."
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Vencimento</label>
                    <input
                      type="text"
                      value={tdDueDate}
                      onChange={e => setTdDueDate(e.target.value)}
                      placeholder="Ex: 15/05/2035"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                      Valor investido (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={tdAmount}
                      onChange={e => setTdAmount(e.target.value)}
                      placeholder="0,00"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-accent)] px-4 py-2.5 text-sm font-semibold kaxxa-accent-text focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Data da compra</label>
                    <input
                      type="date"
                      value={aporteDate}
                      onChange={e => setAporteDate(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                    Corretora / Banco (opcional)
                  </label>
                  <input
                    type="text"
                    value={tdInstitution}
                    onChange={e => setTdInstitution(e.target.value)}
                    placeholder="Ex: Nubank, XP, BTG, Inter..."
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                  />
                </div>
              </div>
            )}

            {/* === ABA RENDA FIXA === */}
            {modalTab === 'FIXA' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      ['CAIXINHA_PORQUINHO', 'Caixinha'],
                      ['CDB', 'CDB'],
                      ['LCI_LCA', 'LCI / LCA'],
                      ['CRI_CRA', 'CRI / CRA'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setRfSubtype(key);
                        if (key === 'LCI_LCA') setRfRate('95% do CDI');
                        else if (key === 'CAIXINHA_PORQUINHO') setRfRate('100% do CDI');
                      }}
                      className={`py-2 px-2 rounded-2xl text-xs font-semibold border transition-all ${
                        rfSubtype === key
                          ? 'border-[var(--kaxxa-accent)] kaxxa-accent-bg-soft'
                          : 'border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Nome do título</label>
                    <input
                      type="text"
                      value={rfName}
                      onChange={e => setRfName(e.target.value)}
                      placeholder={rfSubtype === 'CAIXINHA_PORQUINHO' ? 'Ex: Reserva de emergência' : 'Ex: CDB Banco Inter 110%'}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Instituição</label>
                    <input
                      type="text"
                      value={rfInstitution}
                      onChange={e => setRfInstitution(e.target.value)}
                      placeholder="Ex: Nubank, Itaú, Inter..."
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Rentabilidade</label>
                  <input
                    type="text"
                    value={rfRate}
                    onChange={e => setRfRate(e.target.value)}
                    placeholder="Ex: 110% do CDI, IPCA + 6,5%..."
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {['100% do CDI', '110% do CDI', '95% do CDI', 'IPCA + 6,5% a.a.', '13,5% a.a.'].map(preset => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setRfRate(preset)}
                        className="px-2.5 py-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[11px] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                      Valor investido (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={rfAmount}
                      onChange={e => setRfAmount(e.target.value)}
                      placeholder="0,00"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-accent)] px-4 py-2.5 text-sm font-semibold kaxxa-accent-text focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Data do aporte</label>
                    <input
                      type="date"
                      value={aporteDate}
                      onChange={e => setAporteDate(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Liquidez</label>
                    <select
                      value={rfLiquidity}
                      onChange={e => setRfLiquidity(e.target.value as any)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    >
                      <option value="DIARIA">Diária (D+0)</option>
                      <option value="D+1">D+1 útil</option>
                      <option value="VENCIMENTO">No vencimento</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                      Vencimento (opcional)
                    </label>
                    <input
                      type="text"
                      value={rfDueDate}
                      onChange={e => setRfDueDate(e.target.value)}
                      placeholder="Ex: 20/12/2028"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Preview de rendimento real (Tesouro & Renda Fixa) */}
            {modalPreviewFixed && (modalTab === 'TESOURO' || modalTab === 'FIXA') && (
              <div className="p-4 rounded-2xl kaxxa-accent-bg-soft border border-[var(--kaxxa-border)] grid grid-cols-3 gap-2 text-center tabular-nums">
                <div>
                  <span className="text-[10.5px] opacity-80 block">Taxa efetiva</span>
                  <strong className="text-xs">{modalPreviewFixed.annualRate.toFixed(2)}% a.a.</strong>
                </div>
                <div>
                  <span className="text-[10.5px] opacity-80 block">Est. mensal</span>
                  <strong className="text-xs">+R$ {formatCurrency(modalPreviewFixed.monthlyGain)}</strong>
                </div>
                <div>
                  <span className="text-[10.5px] opacity-80 block">Tributação</span>
                  <strong className="text-xs">
                    {modalPreviewFixed.taxExempt ? 'Isento de IR' : 'IR regressivo'}
                  </strong>
                </div>
              </div>
            )}

            {/* === ABA RENDA VARIÁVEL === */}
            {modalTab === 'VARIAVEL' && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {(['Ações', 'FIIs', 'ETFs', 'BDRs', 'Stocks', 'Criptomoedas'] as const).map(cat => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setRvCategory(cat);
                        setRvSearchTicker('');
                        setLiveQuoteInfo(null);
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                        rvCategory === cat
                          ? 'border-[var(--kaxxa-accent)] kaxxa-accent-bg-soft'
                          : 'border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-[var(--kaxxa-muted)]">Ticker / Ativo</label>
                    {fetchingQuote && <span className="text-[11px] kaxxa-accent-text">Buscando cotação...</span>}
                    {liveQuoteInfo && !fetchingQuote && (
                      <span className="text-[11px] kaxxa-accent-text font-semibold tabular-nums">
                        Cotação ao vivo: R$ {formatCurrency(liveQuoteInfo.price)}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={rvSearchTicker}
                    onChange={e => setRvSearchTicker(e.target.value)}
                    onBlur={() => fetchQuoteForTicker(rvSearchTicker)}
                    placeholder="Ex: PETR4, MXRF11, IVVB11, AAPL, BTC..."
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                  />
                  {filteredAutocomplete.length > 0 && !rvSearchTicker.includes(' - ') && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {filteredAutocomplete.slice(0, 6).map(item => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => {
                            setRvSearchTicker(item);
                            fetchQuoteForTicker(item);
                          }}
                          className="px-2.5 py-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[11px] text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
                        >
                          {item.split(' - ')[0]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Quantidade</label>
                    <input
                      type="number"
                      step="any"
                      value={rvQuantity}
                      onChange={e => setRvQuantity(e.target.value)}
                      placeholder="10"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Preço médio</label>
                    <input
                      type="number"
                      step="0.01"
                      value={rvPrice}
                      onChange={e => setRvPrice(e.target.value)}
                      placeholder="0,00"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Cotação atual</label>
                    <input
                      type="number"
                      step="0.01"
                      value={rvCurrentPrice}
                      onChange={e => setRvCurrentPrice(e.target.value)}
                      placeholder="Auto"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-accent)] px-3.5 py-2.5 text-sm font-semibold kaxxa-accent-text focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Corretora</label>
                    <input
                      type="text"
                      value={rvInstitution}
                      onChange={e => setRvInstitution(e.target.value)}
                      placeholder="Ex: XP, BTG, Clear"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-sm text-[var(--kaxxa-ink)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                      Proventos (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={rvDividends}
                      onChange={e => setRvDividends(e.target.value)}
                      placeholder="0,00"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-sm text-[var(--kaxxa-ink)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Data</label>
                    <input
                      type="date"
                      value={aporteDate}
                      onChange={e => setAporteDate(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-sm text-[var(--kaxxa-ink)]"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </InvestModalShell>
      )}

      {/* =========================================================================
          MODAL 2: IMPORTAR POSIÇÃO CONSOLIDADA DA B3 (.XLSX / .CSV)
      ========================================================================= */}
      {isB3ModalOpen && (
        <InvestModalShell
          title="Importar posição da B3"
          subtitle="Traga Tesouro Direto, Renda Fixa, Ações, FIIs, ETFs e BDRs em 1 clique"
          icon={<Upload size={17} />}
          maxWidth="max-w-2xl"
          onClose={() => {
            setIsB3ModalOpen(false);
            setB3Step(1);
          }}
          footer={
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-[var(--kaxxa-muted)]">
                {b3Step === 2
                  ? `${b3Candidates.filter(c => c.checked).length} de ${b3Candidates.length} ativos selecionados`
                  : 'Arquivos .xlsx, .xls ou .csv'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (b3Step === 2) {
                      setB3Step(1);
                    } else {
                      setIsB3ModalOpen(false);
                    }
                  }}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]"
                >
                  {b3Step === 2 ? 'Voltar' : 'Cancelar'}
                </button>
                {b3Step === 2 && (
                  <button
                    type="button"
                    disabled={b3Importing || b3Candidates.filter(c => c.checked).length === 0}
                    onClick={handleConfirmB3Import}
                    className="px-5 py-2.5 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm disabled:opacity-40"
                  >
                    {b3Importing
                      ? 'Importando...'
                      : `Importar ${b3Candidates.filter(c => c.checked).length} ativos`}
                  </button>
                )}
              </div>
            </div>
          }
        >
          <input
            type="file"
            ref={b3FileInputRef}
            accept=".xlsx,.xls,.csv"
            onChange={e => {
              if (e.target.files?.[0]) handleProcessB3File(e.target.files[0]);
            }}
            className="hidden"
          />

          {b3Step === 1 ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] space-y-1">
                  <span className="text-[10.5px] font-semibold kaxxa-accent-text">Passo 1</span>
                  <p className="font-semibold text-[var(--kaxxa-ink)]">Acesse a Área do Investidor</p>
                  <p className="text-[11px] text-[var(--kaxxa-muted)]">Entre em investidor.b3.com.br com seu CPF.</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] space-y-1">
                  <span className="text-[10.5px] font-semibold kaxxa-accent-text">Passo 2</span>
                  <p className="font-semibold text-[var(--kaxxa-ink)]">Baixe Posição Consolidada</p>
                  <p className="text-[11px] text-[var(--kaxxa-muted)]">Em Relatórios → Posição → Exportar em Excel (.xlsx).</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] space-y-1">
                  <span className="text-[10.5px] font-semibold kaxxa-accent-text">Passo 3</span>
                  <p className="font-semibold text-[var(--kaxxa-ink)]">Arraste para o Kaxxa</p>
                  <p className="text-[11px] text-[var(--kaxxa-muted)]">Reconhecemos todas as abas automaticamente.</p>
                </div>
              </div>

              {b3Error && (
                <div className="p-3.5 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-medium">
                  {b3Error}
                </div>
              )}

              <div
                onClick={() => b3FileInputRef.current?.click()}
                onDragOver={e => e.preventDefault()}
                onDrop={e => {
                  e.preventDefault();
                  if (e.dataTransfer.files?.[0]) handleProcessB3File(e.dataTransfer.files[0]);
                }}
                className="border-2 border-dashed border-[var(--kaxxa-border)] hover:border-[var(--kaxxa-accent)] rounded-3xl p-8 text-center cursor-pointer transition-all bg-[var(--kaxxa-surface-muted)] group"
              >
                <div className="w-12 h-12 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center mx-auto mb-3 group-hover:scale-105 transition-transform">
                  <FileSpreadsheet size={22} />
                </div>
                <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)]">
                  {b3Parsing ? 'Lendo abas da planilha...' : 'Clique ou arraste sua planilha da B3'}
                </h3>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-1 mb-4">
                  Processamento 100% privado no seu navegador · Suporta .xlsx, .xls e .csv
                </p>
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    b3FileInputRef.current?.click();
                  }}
                  className="px-5 py-2.5 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm"
                >
                  Selecionar arquivo
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] flex items-center justify-between text-xs">
                <div>
                  <strong className="text-[var(--kaxxa-ink)]">{b3Candidates.length} ativos detectados</strong>
                  <span className="text-[var(--kaxxa-muted)] ml-1.5">({b3FileName})</span>
                </div>
                <span className="font-semibold kaxxa-accent-text tabular-nums">
                  Total R${' '}
                  {formatCurrency(
                    b3Candidates.filter(c => c.checked).reduce((s, c) => s + c.currentBalance, 0)
                  )}
                </span>
              </div>

              <div className="space-y-2 max-h-[50vh] overflow-y-auto custom-scrollbar pr-1">
                {b3Candidates.map(item => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={() =>
                          setB3Candidates(prev =>
                            prev.map(p => (p.id === item.id ? { ...p, checked: !p.checked } : p))
                          )
                        }
                        className="rounded accent-[#0F6E4A] w-4 h-4 shrink-0 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[var(--kaxxa-ink)] truncate">
                            {item.ticker ? `${item.ticker} · ${item.name}` : item.name}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full kaxxa-accent-bg-soft font-semibold shrink-0">
                            {getCategoryLabel(item.category)}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--kaxxa-muted)] truncate mt-0.5 tabular-nums">
                          {item.institution} · Qtd: {item.quantity}
                          {item.dueDate ? ` · Venc. ${item.dueDate}` : ''}
                        </p>
                      </div>
                    </div>

                    <span className="text-xs font-semibold text-[var(--kaxxa-ink)] tabular-nums shrink-0">
                      R$ {formatCurrency(item.currentBalance)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </InvestModalShell>
      )}

      {/* =========================================================================
          MODAL 3: CONFIGURAR METAS DE ALOCAÇÃO
      ========================================================================= */}
      {isTargetsModalOpen && (
        <InvestModalShell
          title="Metas de alocação"
          subtitle="Defina o percentual ideal de cada classe (soma = 100%)"
          icon={<Target size={17} />}
          maxWidth="max-w-md"
          onClose={() => setIsTargetsModalOpen(false)}
          footer={
            <div className="flex items-center justify-between gap-3">
              <span
                className={`text-xs font-semibold tabular-nums ${
                  draftTargetsSum === 100 ? 'kaxxa-accent-text' : 'text-rose-500'
                }`}
              >
                Soma atual: {draftTargetsSum}%
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsTargetsModalOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-semibold text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={draftTargetsSum !== 100}
                  onClick={handleSaveTargets}
                  className="px-5 py-2 rounded-full kaxxa-btn-primary text-xs font-semibold disabled:opacity-40"
                >
                  Salvar metas
                </button>
              </div>
            </div>
          }
        >
          <div className="space-y-3.5">
            {(
              [
                ['TESOURO', 'Tesouro Direto'],
                ['RENDA_FIXA', 'Renda Fixa & Caixinhas'],
                ['FIIS', 'Fundos Imobiliários (FIIs)'],
                ['ACOES', 'Ações B3'],
                ['EXTERIOR', 'Exterior & ETFs'],
                ['CRIPTO', 'Criptomoedas'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--kaxxa-ink)]">{label}</span>
                  <span className="font-semibold kaxxa-accent-text tabular-nums">{draftTargets[key]}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={draftTargets[key]}
                  onChange={e =>
                    setDraftTargets(prev => ({
                      ...prev,
                      [key]: parseInt(e.target.value, 10) || 0,
                    }))
                  }
                  className="w-full h-1.5 rounded-lg appearance-none bg-[var(--kaxxa-surface-muted)] cursor-pointer accent-[#0F6E4A]"
                />
              </div>
            ))}
          </div>
        </InvestModalShell>
      )}

      {/* =========================================================================
          MODAL 4: CONFIRMAR EXCLUSÃO
      ========================================================================= */}
      {deleteCandidate && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#09140F]/65 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setDeleteCandidate(null)}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-sm rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl p-6 text-center space-y-5 my-auto kaxxa-reveal"
            >
              <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
                <Trash2 size={20} />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-[var(--kaxxa-ink)]">Remover ativo</h3>
                <p className="text-xs text-[var(--kaxxa-muted)] leading-relaxed">
                  Deseja remover{' '}
                  <strong className="text-[var(--kaxxa-ink)]">
                    {deleteCandidate.ticker || deleteCandidate.name}
                  </strong>{' '}
                  da sua carteira?
                </p>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeleteCandidate(null)}
                  className="flex-1 py-2.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] text-xs font-semibold hover:opacity-85"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="flex-1 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm"
                >
                  Remover
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}

function InvestModalShell({
  title,
  subtitle,
  icon,
  maxWidth = 'max-w-md',
  footer,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: ReactNode;
  maxWidth?: string;
  footer?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <PortalModal>
      <div
        className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#09140F]/65 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
        onClick={onClose}
      >
        <div
          onClick={e => e.stopPropagation()}
          className={`w-full ${maxWidth} rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden m-auto kaxxa-reveal shrink-0`}
        >
          <div className="px-6 py-5 border-b border-[var(--kaxxa-border)] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0">
                {icon}
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight text-[var(--kaxxa-ink)] truncate">{title}</h2>
                {subtitle && <p className="text-xs text-[var(--kaxxa-muted)] truncate mt-0.5">{subtitle}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors shrink-0"
              aria-label="Fechar"
            >
              <X size={16} />
            </button>
          </div>

          <div className="p-6 overflow-y-auto flex-1 custom-scrollbar">{children}</div>

          {footer && <div className="px-6 py-4 border-t border-[var(--kaxxa-border)] shrink-0">{footer}</div>}
        </div>
      </div>
    </PortalModal>
  );
}
