'use client';

import { PageHero } from '@/app/components/PageHero';
import { useState, useMemo, useEffect, useRef, ReactNode } from 'react';
import { PortalModal } from '@/app/components/PortalModal';
import { investmentsService } from '@/lib/services/investments';
import { packNotesWithMeta, unpackNotesWithMeta } from '@/lib/services/dbSyncHelper';
import { transactionsService } from '@/lib/services/transactions';
import { generateUuid } from '@/lib/utils/uuid';
import { parseB3PortfolioFile, B3ImportCandidate } from '@/lib/utils/b3Importer';
import type { MarketIndicatorsResponse, TreasuryBondInfo } from '@/app/api/market/route';
import {
  TrendingUp,
  TrendingDown,
  Plus,
  Activity,
  X,
  Search,
  Sparkles,
  Trash2,
  Landmark,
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
  ChevronLeft,
  ChevronRight,
  PieChart,
  BarChart3,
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

// Units de Ações brasileiras (terminam em 11 mas NÃO são FIIs!)
const KNOWN_STOCK_UNITS = new Set([
  'TAEE11', 'SANB11', 'KLBN11', 'BPAC11', 'SAPR11', 'IGTI11', 'ALUP11',
  'ENGI11', 'SULA11', 'BIDI11', 'RNEW11', 'PPLA11', 'VAMO11', 'UNIT11',
]);

const KNOWN_ETFS = new Set([
  'BOVA11', 'IVVB11', 'SMAL11', 'HASH11', 'QBTC11', 'QETH11', 'GOLD11',
  'XINA11', 'NASD11', 'SPXI11', 'WRLD11', 'DIVO11', 'NDIV11', 'B5P211',
  'IMAB11', 'LFTB11', 'IRFM11', 'FIXA11', 'BOVV11', 'BOVB11', 'FIND11',
]);

const KNOWN_CRYPTO = new Set(['BTC', 'ETH', 'SOL', 'USDT', 'BNB', 'XRP', 'ADA', 'AVAX', 'LINK', 'DOGE', 'POL', 'DOT', 'NEAR']);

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
  currentValueManual?: boolean;
  monthlyEstimatedYield?: number;
  totalDividendsReceived?: number;
  isFgcProtected?: boolean;
  goalAmount?: number;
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

const MONTH_LABELS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function notifyDashboardRefresh() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('kaxxa_refresh_data'));
  }
}

/**
 * Corrige automaticamente classificações inconsistentes (ex: ações terminadas em 3/4/5/6 ou Units 11
 * como TAEE11/KLBN11/SANB11/BPAC11/SAPR11 que foram salvas por engano como FIIS).
 */
function resolveCorrectAssetCategory(
  rawCategory: string,
  macroType: 'FIXA' | 'VARIAVEL',
  ticker?: string,
  name?: string
): { macroType: 'FIXA' | 'VARIAVEL'; category: AssetCategory } {
  const cleanTicker = (ticker || '').trim().toUpperCase().replace(/F$/, '');
  const upperName = (name || '').trim().toUpperCase();

  if (macroType === 'FIXA' || rawCategory === 'TESOURO_DIRETO' || rawCategory === 'CAIXINHA_PORQUINHO' || rawCategory === 'CDB_LCI_LCA') {
    if (upperName.includes('TESOURO') || rawCategory === 'TESOURO_DIRETO') {
      return { macroType: 'FIXA', category: 'TESOURO_DIRETO' };
    }
    if (rawCategory === 'CAIXINHA_PORQUINHO' || upperName.includes('CAIXINHA') || upperName.includes('PORQUINHO')) {
      return { macroType: 'FIXA', category: 'CAIXINHA_PORQUINHO' };
    }
    return { macroType: 'FIXA', category: 'CDB_LCI_LCA' };
  }

  if (cleanTicker) {
    if (KNOWN_CRYPTO.has(cleanTicker)) return { macroType: 'VARIAVEL', category: 'CRIPTO' };
    if (KNOWN_ETFS.has(cleanTicker)) return { macroType: 'VARIAVEL', category: 'ETFS' };
    if (KNOWN_STOCK_UNITS.has(cleanTicker)) return { macroType: 'VARIAVEL', category: 'ACOES' };
    if (/(34|35|39)$/.test(cleanTicker)) return { macroType: 'VARIAVEL', category: 'BDRS_STOCKS' };
    // Ações brasileiras terminam em 3, 4, 5 ou 6 (ex: PETR4, VALE3, ITUB4, CPLE6, USIM5) -> nunca são FIIs!
    if (/^[A-Z]{4}[3456]$/.test(cleanTicker)) return { macroType: 'VARIAVEL', category: 'ACOES' };
  }

  const valid: AssetCategory[] = [
    'CAIXINHA_PORQUINHO',
    'TESOURO_DIRETO',
    'CDB_LCI_LCA',
    'ACOES',
    'FIIS',
    'BDRS_STOCKS',
    'CRIPTO',
    'ETFS',
  ];
  const fallbackCat = valid.includes(rawCategory as AssetCategory) ? (rawCategory as AssetCategory) : 'ACOES';
  return { macroType: 'VARIAVEL', category: fallbackCat };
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

// Feriados nacionais ANBIMA (fixos + móveis via algoritmo de Páscoa) para contagem exata de Dias Úteis (Base 252)
const FIXED_BR_HOLIDAYS = new Set([
  '01-01', // Confraternização Universal
  '04-21', // Tiradentes
  '05-01', // Dia do Trabalho
  '09-07', // Independência
  '10-12', // Nossa Sra. Aparecida
  '11-02', // Finados
  '11-15', // Proclamação da República
  '11-20', // Dia Nacional de Zumbi e da Consciência Negra
  '12-25', // Natal
]);

const movableHolidayCache = new Map<number, Set<string>>();

function getMovableBrHolidays(year: number): Set<string> {
  const cached = movableHolidayCache.get(year);
  if (cached) return cached;

  // Algoritmo de Meeus/Jones/Butcher para domingo de Páscoa
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;

  const easter = new Date(Date.UTC(year, month - 1, day));
  const addDaysKey = (offset: number) => {
    const dt = new Date(easter.getTime() + offset * 86400000);
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${mm}-${dd}`;
  };

  // Segunda e Terça de Carnaval (-48, -47), Sexta-Feira Santa (-2) e Corpus Christi (+60)
  const set = new Set<string>([addDaysKey(-48), addDaysKey(-47), addDaysKey(-2), addDaysKey(60)]);
  movableHolidayCache.set(year, set);
  return set;
}

function countAnbimaBusinessDays(createdAt?: string): { businessDays: number; calendarDays: number } {
  if (!createdAt) return { businessDays: 0, calendarDays: 0 };
  const datePart = createdAt.slice(0, 10);
  const match = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  let startUtc: Date;
  if (match) {
    startUtc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  } else {
    const parsed = new Date(createdAt);
    if (isNaN(parsed.getTime())) return { businessDays: 0, calendarDays: 0 };
    startUtc = new Date(Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()));
  }

  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  if (startUtc.getTime() >= todayUtc.getTime()) {
    return { businessDays: 0, calendarDays: 0 };
  }

  const calendarDays = Math.max(0, Math.round((todayUtc.getTime() - startUtc.getTime()) / 86400000));
  let businessDays = 0;
  const cursor = new Date(startUtc.getTime());

  while (cursor.getTime() < todayUtc.getTime()) {
    const dow = cursor.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      const y = cursor.getUTCFullYear();
      const mm = String(cursor.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(cursor.getUTCDate()).padStart(2, '0');
      const key = `${mm}-${dd}`;
      if (!FIXED_BR_HOLIDAYS.has(key) && !getMovableBrHolidays(y).has(key)) {
        businessDays++;
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return { businessDays, calendarDays };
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
  let cdiMultiplier: number | null = null;

  const cdiMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:DO\s*)?CDI/i);
  const selicPlusMatch = raw.match(/SELIC\s*\+\s*(\d+(?:[.,]\d+)?)\s*%/i);
  const ipcaPlusMatch = raw.match(/IPCA\s*\+\s*(\d+(?:[.,]\d+)?)\s*%/i);

  if (cdiMatch) {
    const pct = parseFloat(cdiMatch[1].replace(',', '.'));
    cdiMultiplier = pct / 100;
    // Metodologia oficial B3/CETIP: fator diário DI (8 casas decimais em Base 252) × percentual contratado
    const dailyBaseCdi = Number((Math.pow(1 + market.cdi / 100, 1 / 252) - 1).toFixed(8));
    annualRate = (Math.pow(1 + dailyBaseCdi * cdiMultiplier, 252) - 1) * 100;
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
    } else {
      cdiMultiplier = 1;
    }
  }

  // Mês padrão ANBIMA = 21 dias úteis sobre Base 252
  const monthlyRate = Math.pow(1 + annualRate / 100, 21 / 252) - 1;
  const monthlyGain = amount * monthlyRate;

  const { businessDays, calendarDays } = countAnbimaBusinessDays(createdAt);
  let accruedGross = 0;

  if (businessDays > 0) {
    if (cdiMultiplier !== null) {
      const dailyBaseCdi = Number((Math.pow(1 + market.cdi / 100, 1 / 252) - 1).toFixed(8));
      const dailyEffective = dailyBaseCdi * cdiMultiplier;
      accruedGross = amount * (Math.pow(1 + dailyEffective, businessDays) - 1);
    } else {
      accruedGross = amount * (Math.pow(1 + annualRate / 100, businessDays / 252) - 1);
    }
  }

  // Tabela regressiva da Receita Federal usa dias corridos (calendarDays)
  const taxExempt = isTaxExemptFixedIncome(name, rateOrYield);
  const irRate = taxExempt ? 0 : getRegressiveIrRate(calendarDays);
  const estimatedTax = accruedGross * irRate;
  const accruedNet = Math.max(0, accruedGross - estimatedTax);

  return {
    annualRate,
    monthlyGain,
    daysElapsed: calendarDays,
    businessDays,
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

function mapDbToItem(i: any): InvestmentItem {
  const resolved = resolveCorrectAssetCategory(i.category, i.macro_type, i.ticker, i.name);
  const qty = Number(i.quantity || 0);
  const invested = Number(i.invested_amount || 0);
  const current = Number(i.current_value || invested || 0);
  const { meta } = unpackNotesWithMeta(i.notes);
  const goalAmount = Number(meta?.goal_amount || 0);
  return {
    id: i.id,
    macroType: resolved.macroType,
    category: resolved.category,
    name: i.name,
    ticker: i.ticker,
    institution: i.institution || '',
    rateOrYield: i.rate_or_yield,
    liquidity: (i.liquidity as any) || 'DIARIA',
    dueDate: i.due_date,
    quantity: qty,
    averagePrice: Number(i.average_price || (qty > 0 ? invested / qty : invested)),
    currentPrice: qty > 0 ? current / qty : Number(i.average_price || current),
    totalInvested: invested,
    currentBalance: current,
    currentValueManual: Boolean(meta?.current_value_manual) || Math.abs(current - invested) > 0.009,
    totalDividendsReceived: Number(i.total_dividends_received || 0),
    isFgcProtected: resolved.category === 'CDB_LCI_LCA' || resolved.category === 'CAIXINHA_PORQUINHO',
    goalAmount: goalAmount > 0 ? goalAmount : undefined,
    createdAt: i.created_at,
  };
}

export default function InvestimentosPage() {
  const { isConcealed } = usePrivacy();

  // Indicadores de mercado reais (BCB + Tesouro Direto)
  const [market, setMarket] = useState<MarketIndicatorsResponse>(DEFAULT_MARKET);
  const [loadingMarket, setLoadingMarket] = useState(true);
  const [refreshingQuotes, setRefreshingQuotes] = useState(false);

  // Carteira de investimentos (hidratação 0ms via cache com auto-correção de classes)
  const [investments, setInvestments] = useState<InvestmentItem[]>(() => {
    if (typeof window === 'undefined') return [];
    const cached = investmentsService.getCachedInvestments();
    if (!cached || cached.length === 0) return [];
    return cached.map(mapDbToItem);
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

  // Navegação limpa: apenas Carteira | Metas & Proventos | Lançamentos
  const [activeView, setActiveView] = useState<'CARTEIRA' | 'METAS' | 'LANCAMENTOS'>('CARTEIRA');
  const [classFilter, setClassFilter] = useState<
    'ALL' | 'TESOURO' | 'RENDA_FIXA' | 'FIIS' | 'ACOES' | 'EXTERIOR' | 'CRIPTO'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [historyDateSortOrder, setHistoryDateSortOrder] = useState<'desc' | 'asc'>('desc');
  const [selectedAporteYear, setSelectedAporteYear] = useState(() => new Date().getFullYear());
  const [hoveredEvolutionIdx, setHoveredEvolutionIdx] = useState<number | null>(null);
  const [hoveredAporteIdx, setHoveredAporteIdx] = useState<number | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [inspectAssetKey, setInspectAssetKey] = useState<string | null>(null);
  const [linkedCofrinhoKey, setLinkedCofrinhoKey] = useState<string | null>(null);

  // Metas de alocação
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
  const [modalTab, setModalTab] = useState<'TESOURO' | 'FIXA' | 'VARIAVEL'>('VARIAVEL');
  const [editingInvestment, setEditingInvestment] = useState<InvestmentItem | null>(null);

  // Form Tesouro Direto (catálogo ao vivo exclusivamente aqui dentro de Novo Aporte!)
  const [tdCategoryFilter, setTdCategoryFilter] = useState<'ALL' | TreasuryBondInfo['category']>('ALL');
  const [tdSearch, setTdSearch] = useState('');
  const [tdSelectedCode, setTdSelectedCode] = useState('');
  const [tdName, setTdName] = useState('');
  const [tdRate, setTdRate] = useState('');
  const [tdDueDate, setTdDueDate] = useState('');
  const [tdUnitPrice, setTdUnitPrice] = useState('');
  const [tdAmount, setTdAmount] = useState('');
  const [tdCurrentValue, setTdCurrentValue] = useState('');
  const [tdInstitution, setTdInstitution] = useState('');

  // Form Renda Fixa
  const [rfSubtype, setRfSubtype] = useState<'CAIXINHA_PORQUINHO' | 'CDB' | 'LCI_LCA' | 'CRI_CRA'>('CDB');
  const [rfName, setRfName] = useState('');
  const [rfInstitution, setRfInstitution] = useState('');
  const [rfRate, setRfRate] = useState('100% do CDI');
  const [rfLiquidity, setRfLiquidity] = useState<'DIARIA' | 'D+1' | 'VENCIMENTO'>('DIARIA');
  const [rfDueDate, setRfDueDate] = useState('');
  const [rfAmount, setRfAmount] = useState('');
  const [rfCurrentGross, setRfCurrentGross] = useState('');
  const [rfGoalAmount, setRfGoalAmount] = useState('');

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
        if (active && data) setMarket(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingMarket(false);
      });
    return () => {
      active = false;
    };
  }, []);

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
          const mapped: InvestmentItem[] = dbInvs.map(mapDbToItem);
          setInvestments(mapped);

          // Corrige silenciosamente no banco qualquer ativo que estava classificado errado (ex: ação em FIIS)
          dbInvs.forEach((raw, idx) => {
            const fixed = mapped[idx];
            if (fixed && raw.category !== fixed.category) {
              investmentsService.updateInvestment(raw.id, { category: fixed.category }).catch(() => {});
            }
          });

          const withQuotes = await syncQuotesForList(mapped);
          if (active) setInvestments(withQuotes);
        }
      } catch (e) {
        console.error('Erro ao carregar investimentos:', e);
      }
    }
    loadPortfolio();
    const handleRefresh = () => {
      loadPortfolio();
    };
    window.addEventListener('kaxxa_refresh_data', handleRefresh);
    return () => {
      active = false;
      window.removeEventListener('kaxxa_refresh_data', handleRefresh);
    };
  }, []);

  const handleManualRefreshQuotes = async () => {
    setRefreshingQuotes(true);
    try {
      const updated = await syncQuotesForList(investments);
      setInvestments(updated);
      showToast('Cotações atualizadas em tempo real.');
    } finally {
      setRefreshingQuotes(false);
    }
  };

  const formatCurrency = (val: number) => {
    if (isConcealed) return '•••••';
    return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // Enriquecimento da carteira com cálculo real + IR Regressivo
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
        const hasManualCurrentValue = Boolean(item.currentValueManual) || Math.abs(item.currentBalance - item.totalInvested) > 0.009;
        const grossBalance = hasManualCurrentValue ? item.currentBalance : item.totalInvested + calc.accruedGross;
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

  const dividendsReceivedTotal = useMemo(() => {
    const fromAssets = enrichedInvestments.reduce((acc, i) => acc + (i.totalDividendsReceived || 0), 0);
    return fromAssets + Math.max(0, transactionDividends - fromAssets);
  }, [enrichedInvestments, transactionDividends]);

  // Variação de Patrimônio (Valor Atual - Valor Aplicado) -> mostra claramente queda ou alta!
  const capitalGainTotal = currentBalanceGlobal - totalInvestedGlobal;
  const capitalGainPct = totalInvestedGlobal > 0 ? (capitalGainTotal / totalInvestedGlobal) * 100 : 0;
  const isPortfolioDown = capitalGainTotal < -0.01;

  // Subtotais por classe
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

  // Dados para Gráfico 1: Evolução do Patrimônio (12 meses — Patrimônio vs Total Aplicado)
  const equityEvolutionSeries = useMemo(() => {
    const now = new Date();
    const series: { label: string; applied: number; equity: number; diff: number }[] = [];

    for (let i = 11; i >= 0; i--) {
      const refEnd = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59);
      const label = `${MONTH_LABELS[refEnd.getMonth()]}/${String(refEnd.getFullYear()).slice(-2)}`;

      let appliedCum = 0;
      let equityCum = 0;

      enrichedInvestments.forEach(item => {
        const created = item.createdAt ? new Date(item.createdAt) : new Date(0);
        if (created <= refEnd) {
          appliedCum += item.totalInvested;
          if (i === 0) {
            equityCum += item.effectiveBalance;
          } else {
            // Interpolação linear realista entre valor aplicado na compra e valor atual hoje
            const totalSpan = Math.max(1, now.getTime() - created.getTime());
            const elapsed = Math.max(0, Math.min(totalSpan, refEnd.getTime() - created.getTime()));
            const ratio = elapsed / totalSpan;
            const estVal = item.totalInvested + (item.effectiveBalance - item.totalInvested) * ratio;
            equityCum += estVal;
          }
        }
      });

      series.push({
        label,
        applied: Number(appliedCum.toFixed(2)),
        equity: Number(equityCum.toFixed(2)),
        diff: Number((equityCum - appliedCum).toFixed(2)),
      });
    }

    return series;
  }, [enrichedInvestments]);

  const evolutionSvg = useMemo(() => {
    const w = 640;
    const h = 150;
    const padX = 18;
    const padY = 18;
    const maxVal = Math.max(...equityEvolutionSeries.flatMap(s => [s.equity, s.applied]), 1);

    const pts = equityEvolutionSeries.map((s, idx) => {
      const x = padX + (idx / Math.max(1, equityEvolutionSeries.length - 1)) * (w - padX * 2);
      const yEquity = h - padY - (s.equity / maxVal) * (h - padY * 2);
      const yApplied = h - padY - (s.applied / maxVal) * (h - padY * 2);
      return { x, yEquity, yApplied, ...s };
    });

    const equityLine = pts.reduce((acc, p, i) => (i === 0 ? `M ${p.x},${p.yEquity}` : `${acc} L ${p.x},${p.yEquity}`), '');
    const appliedLine = pts.reduce((acc, p, i) => (i === 0 ? `M ${p.x},${p.yApplied}` : `${acc} L ${p.x},${p.yApplied}`), '');
    const equityArea = `${equityLine} L ${pts[pts.length - 1].x},${h - padY} L ${pts[0].x},${h - padY} Z`;

    return { w, h, padX, padY, pts, equityLine, appliedLine, equityArea };
  }, [equityEvolutionSeries]);

  // Dados para Gráfico 2: Aportes feitos no ano selecionado (Jan–Dez)
  const annualAportesData = useMemo(() => {
    const FULL_MONTH_NAMES = [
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
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();

    const rawMonths = MONTH_LABELS.map((label, monthIdx) => {
      const monthItems = investments.filter(inv => {
        if (!inv.createdAt) return false;
        const dt = new Date(inv.createdAt);
        return dt.getFullYear() === selectedAporteYear && dt.getMonth() === monthIdx;
      });
      const total = monthItems.reduce((sum, inv) => sum + inv.totalInvested, 0);
      return {
        label,
        fullName: FULL_MONTH_NAMES[monthIdx],
        monthIdx,
        total,
        count: monthItems.length,
        isCurrentMonth: selectedAporteYear === curYear && monthIdx === curMonth,
      };
    });

    const yearTotal = rawMonths.reduce((s, m) => s + m.total, 0);
    const activeMonths = rawMonths.filter(m => m.total > 0).length;
    const avgMonthly = activeMonths > 0 ? yearTotal / activeMonths : 0;
    const maxMonth = Math.max(...rawMonths.map(m => m.total), 1);

    let bestMonthIdx = -1;
    let bestVal = 0;
    rawMonths.forEach((m, idx) => {
      if (m.total > bestVal) {
        bestVal = m.total;
        bestMonthIdx = idx;
      }
    });

    const months = rawMonths.map((m, idx) => ({
      ...m,
      sharePct: yearTotal > 0 ? (m.total / yearTotal) * 100 : 0,
      isBest: idx === bestMonthIdx && m.total > 0,
    }));

    const bestMonth = bestMonthIdx >= 0 ? months[bestMonthIdx] : null;
    const avgLinePct = maxMonth > 0 && avgMonthly > 0 ? Math.min(96, Math.max(8, (avgMonthly / maxMonth) * 100)) : 0;

    return { months, yearTotal, activeMonths, avgMonthly, maxMonth, bestMonth, avgLinePct };
  }, [investments, selectedAporteYear]);

  // Dados para Gráfico 3: Donut de Composição da Carteira
  const compositionDonut = useMemo(() => {
    const items: { key: 'TESOURO' | 'RENDA_FIXA' | 'FIIS' | 'ACOES' | 'EXTERIOR' | 'CRIPTO'; label: string; value: number; color: string }[] = [
      { key: 'TESOURO', label: 'Tesouro Direto', value: classTotals.TESOURO, color: '#064E3B' },
      { key: 'RENDA_FIXA', label: 'Renda Fixa', value: classTotals.RENDA_FIXA, color: '#0F6E4A' },
      { key: 'FIIS', label: 'FIIs', value: classTotals.FIIS, color: '#10B981' },
      { key: 'ACOES', label: 'Ações B3', value: classTotals.ACOES, color: '#22C55E' },
      { key: 'EXTERIOR', label: 'Exterior & ETFs', value: classTotals.EXTERIOR, color: '#6EE7B7' },
      { key: 'CRIPTO', label: 'Cripto', value: classTotals.CRIPTO, color: '#F59E0B' },
    ];

    const total = currentBalanceGlobal || 1;
    let accPct = 0;
    return items
      .filter(i => i.value > 0)
      .map(i => {
        const pct = (i.value / total) * 100;
        const dashOffset = -accPct;
        accPct += pct;
        return {
          ...i,
          pct,
          dashArray: `${pct} ${Math.max(0, 100 - pct)}`,
          dashOffset,
        };
      });
  }, [classTotals, currentBalanceGlobal]);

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
        goalAmount: number;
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
          goalAmount: Number(item.goalAmount || 0),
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
        if (item.goalAmount && item.goalAmount > ref.goalAmount) ref.goalAmount = item.goalAmount;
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

  const filteredAutocomplete = useMemo(() => {
    const list = ASSET_DATABASE[rvCategory] || [];
    if (!rvSearchTicker.trim()) return list.slice(0, 10);
    const q = rvSearchTicker.toLowerCase().trim();
    return list.filter(a => a.toLowerCase().includes(q)).slice(0, 10);
  }, [rvCategory, rvSearchTicker]);

  // Catálogo do Tesouro Direto filtrado DENTRO do modal Novo Aporte
  const modalTreasuryBonds = useMemo(() => {
    const q = tdSearch.trim().toLowerCase();
    return market.treasuryBonds.filter(b => {
      if (tdCategoryFilter !== 'ALL' && b.category !== tdCategoryFilter) return false;
      if (q && !b.name.toLowerCase().includes(q) && !b.maturityDate.includes(q)) return false;
      return true;
    });
  }, [market.treasuryBonds, tdCategoryFilter, tdSearch]);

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

  const handleSelectTreasuryBond = (bond: TreasuryBondInfo) => {
    setTdSelectedCode(bond.code);
    setTdName(bond.name);
    setTdRate(bond.rateLabel);
    setTdDueDate(bond.maturityDate);
    setTdUnitPrice(String(bond.unitPrice));
  };

  const handleOpenNewInvestment = (initialTab: 'TESOURO' | 'FIXA' | 'VARIAVEL' = 'VARIAVEL') => {
    setEditingInvestment(null);
    setModalTab(initialTab);
    setTdCategoryFilter('ALL');
    setTdSearch('');
    setAporteDate(new Date().toISOString().split('T')[0]);

    const bond = market.treasuryBonds[0];
    if (bond) {
      handleSelectTreasuryBond(bond);
    } else {
      setTdSelectedCode('');
      setTdName('Tesouro Selic 2028');
      setTdRate('SELIC + 0,06% a.a.');
      setTdDueDate('01/03/2028');
      setTdUnitPrice('');
    }
    setTdAmount('');
    setTdCurrentValue('');
    setTdInstitution('');

    setRfSubtype('CDB');
    setRfName('');
    setRfInstitution('');
    setRfRate('100% do CDI');
    setRfLiquidity('DIARIA');
    setRfDueDate('');
    setRfAmount('');
    setRfCurrentGross('');
    setRfGoalAmount('');
    setLinkedCofrinhoKey(null);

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

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('novo') === '1') {
      handleOpenNewInvestment('VARIAVEL');
      window.history.replaceState({}, '', window.location.pathname);
    }
    const onQuickCreate = (e: Event) => {
      if ((e as CustomEvent<string>).detail === '/dashboard/investimentos') {
        handleOpenNewInvestment('VARIAVEL');
      }
    };
    window.addEventListener('kaxxa_quick_create', onQuickCreate);
    return () => window.removeEventListener('kaxxa_quick_create', onQuickCreate);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      setTdCurrentValue(
        Math.abs(item.currentBalance - item.totalInvested) > 0.009 ? String(item.currentBalance) : ''
      );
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
      setRfCurrentGross(item.currentBalance > item.totalInvested ? String(item.currentBalance) : '');
      setRfGoalAmount(item.goalAmount ? String(item.goalAmount) : '');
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

  const handleSaveInvestment = async () => {
    const selectedIsoDate = aporteDate ? new Date(`${aporteDate}T12:00:00Z`).toISOString() : new Date().toISOString();

    if (modalTab === 'TESOURO') {
      const amt = parseFloat(tdAmount.replace(',', '.')) || 0;
      const pu = parseFloat(tdUnitPrice.replace(',', '.')) || 0;
      const manualCurrent = parseFloat(tdCurrentValue.replace(',', '.')) || 0;
      const storedCurrent = manualCurrent > 0 ? Number(manualCurrent.toFixed(2)) : amt;
      const currentValueNotes = packNotesWithMeta('', {
        current_value_manual: manualCurrent > 0,
        goal_amount: editingInvestment?.goalAmount,
      });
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
          current_value: storedCurrent,
          notes: currentValueNotes || '',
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
                  currentBalance: storedCurrent,
                  currentValueManual: manualCurrent > 0,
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
          current_value: storedCurrent,
          notes: currentValueNotes || '',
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
          currentBalance: storedCurrent,
          currentValueManual: manualCurrent > 0,
          totalDividendsReceived: 0,
          isFgcProtected: false,
          createdAt: created?.created_at || selectedIsoDate,
        };
        setInvestments(prev => [newItem, ...prev]);
      }

      notifyDashboardRefresh();
      setIsModalOpen(false);
      showToast(editingInvestment ? 'Título atualizado.' : 'Título do Tesouro Direto adicionado.');
      return;
    }

    if (modalTab === 'FIXA') {
      const amt = parseFloat(rfAmount.replace(',', '.')) || 0;
      if (!rfName.trim() || amt <= 0) return;

      const finalCategory: AssetCategory = rfSubtype === 'CAIXINHA_PORQUINHO' ? 'CAIXINHA_PORQUINHO' : 'CDB_LCI_LCA';
      const normalizedRate =
        rfSubtype === 'LCI_LCA' && !/isent/i.test(rfRate)
          ? `${rfRate.trim()} (Isento IR)`
          : rfRate.trim() || '100% do CDI';
      const dueStr = rfLiquidity === 'DIARIA' ? 'Liquidez diária (D+0)' : rfDueDate.trim() || 'No vencimento';
      const manualGross = parseFloat(rfCurrentGross.replace(',', '.')) || 0;
      const effectiveStoredGross = manualGross > amt ? Number(manualGross.toFixed(2)) : amt;
      const goalVal = Math.max(0, parseFloat(rfGoalAmount.replace(',', '.')) || 0);
      const packedNotes = packNotesWithMeta('', {
        goal_amount: goalVal > 0 ? goalVal : undefined,
      });

      if (editingInvestment) {
        await investmentsService.updateInvestment(editingInvestment.id, {
          category: finalCategory,
          name: rfName.trim(),
          institution: rfInstitution.trim(),
          rate_or_yield: normalizedRate,
          liquidity: rfLiquidity,
          due_date: dueStr,
          invested_amount: amt,
          current_value: effectiveStoredGross,
          notes: packedNotes || '',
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
                  currentBalance: effectiveStoredGross,
                  goalAmount: goalVal > 0 ? goalVal : undefined,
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
          current_value: effectiveStoredGross,
          profitability_pct: amt > 0 ? ((effectiveStoredGross - amt) / amt) * 100 : 0,
          notes: packedNotes || '',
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
          currentPrice: effectiveStoredGross,
          totalInvested: amt,
          currentBalance: effectiveStoredGross,
          totalDividendsReceived: 0,
          isFgcProtected: rfSubtype !== 'CRI_CRA',
          goalAmount: goalVal > 0 ? goalVal : undefined,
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

    let rawCat: AssetCategory = 'ACOES';
    if (rvCategory === 'FIIs') rawCat = 'FIIS';
    else if (rvCategory === 'ETFs') rawCat = 'ETFS';
    else if (rvCategory === 'BDRs' || rvCategory === 'Stocks') rawCat = 'BDRS_STOCKS';
    else if (rvCategory === 'Criptomoedas') rawCat = 'CRIPTO';

    const { category: finalCat } = resolveCorrectAssetCategory(rawCat, 'VARIAVEL', tickerSymbol, assetFullName);

    if (editingInvestment) {
      await investmentsService.updateInvestment(editingInvestment.id, {
        category: finalCat,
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
                category: finalCat,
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
        category: finalCat,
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
        category: finalCat,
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

  const handleConfirmDelete = async () => {
    if (!deleteCandidate) return;
    await investmentsService.deleteInvestment(deleteCandidate.id);
    setInvestments(prev => prev.filter(i => i.id !== deleteCandidate.id));
    setDeleteCandidate(null);
    notifyDashboardRefresh();
    showToast('Ativo removido da carteira.');
  };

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
        const resolved = resolveCorrectAssetCategory(item.category, item.macroType, item.ticker, item.name);
        const created = await investmentsService.createInvestment({
          macro_type: resolved.macroType,
          category: resolved.category,
          name: item.name,
          ticker: item.ticker,
          institution: item.institution,
          rate_or_yield: item.rateOrYield,
          liquidity: resolved.category === 'TESOURO_DIRETO' ? 'D+1' : 'DIARIA',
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
          macroType: resolved.macroType,
          category: resolved.category,
          name: item.name,
          ticker: item.ticker,
          institution: item.institution,
          rateOrYield: item.rateOrYield,
          liquidity: resolved.category === 'TESOURO_DIRETO' ? 'D+1' : 'DIARIA',
          dueDate: item.dueDate,
          quantity: item.quantity,
          averagePrice: item.averagePrice,
          currentPrice: item.currentPrice,
          totalInvested: item.totalInvested,
          currentBalance: item.currentBalance,
          totalDividendsReceived: 0,
          isFgcProtected: resolved.category === 'CDB_LCI_LCA' || resolved.category === 'CAIXINHA_PORQUINHO',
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
    <div className="w-full pb-12 space-y-3.5 font-sans">
      <PageHero
        title="Investimentos"
        label="Patrimônio investido hoje"
        value={`R$ ${formatCurrency(currentBalanceGlobal)}`}
        sub={`${enrichedInvestments.length} ${enrichedInvestments.length === 1 ? 'aplicação' : 'aplicações'}`}
        actions={[{ label: 'Investir', icon: Plus, onClick: () => handleOpenNewInvestment() }]}
        stats={[
          { label: 'Total aplicado', value: `R$ ${formatCurrency(totalInvestedGlobal)}` },
          { label: 'Rendimento', value: `R$ ${formatCurrency(currentBalanceGlobal - totalInvestedGlobal)}`, tone: currentBalanceGlobal >= totalInvestedGlobal ? 'good' : 'warn' },
          { label: 'Renda estimada por mês', value: `R$ ${formatCurrency(totalMonthlyEstimatedIncome)}`, tone: 'good' },
          { label: 'Imposto estimado', value: `R$ ${formatCurrency(totalEstimatedTax)}` },
        ]}
      />

      {/* =========================================================================
          1. BARRA COMPACTA BASE 01 v3 + TAXAS OFICIAIS DO BANCO CENTRAL
      ========================================================================= */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" />
            Selic <strong className="font-medium text-[var(--kaxxa-ink)]">{market.selic.toFixed(2).replace('.', ',')}%</strong>
          </span>
          <span className="px-2.5 py-1 rounded-[8px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)]">
            CDI <strong className="font-medium text-[var(--kaxxa-ink)]">{market.cdi.toFixed(2).replace('.', ',')}%</strong>
          </span>
          <span className="px-2.5 py-1 rounded-[8px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)]">
            IPCA 12m <strong className="font-medium text-[var(--kaxxa-ink)]">{market.ipca12m.toFixed(2).replace('.', ',')}%</strong>
          </span>
          <span className="px-2.5 py-1 rounded-[8px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)]">
            USD <strong className="font-medium text-[var(--kaxxa-ink)]">R$ {market.usdBrl.toFixed(2).replace('.', ',')}</strong>
          </span>
          {loadingMarket && <span className="text-[10.5px] opacity-60">Sincronizando BCB...</span>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleManualRefreshQuotes}
            disabled={refreshingQuotes}
            className="w-[32px] h-[32px] rounded-[10px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] flex items-center justify-center text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
            title="Atualizar cotações ao vivo"
          >
            <RefreshCw size={13} className={refreshingQuotes ? 'animate-spin' : ''} />
          </button>

          <button
            type="button"
            onClick={() => {
              setB3Step(1);
              setB3Error('');
              setIsB3ModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 h-[32px] rounded-[10px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] text-xs font-medium text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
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
            className="inline-flex items-center gap-1.5 px-3 h-[32px] rounded-[10px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] text-xs font-medium text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
          >
            <Target size={13} className="kaxxa-accent-text" />
            <span>Metas</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenNewInvestment('VARIAVEL')}
            className="inline-flex items-center gap-1.5 px-3.5 h-[32px] rounded-[10px] kaxxa-btn-primary text-xs font-medium"
          >
            <Plus size={13} strokeWidth={2.2} />
            <span>Novo aporte</span>
          </button>
        </div>
      </header>

      {/* TOAST */}
      {toastMsg && (
        <div className="kaxxa-reveal px-4 py-3 rounded-[14px] kaxxa-accent-bg-soft border border-[var(--kaxxa-border)] flex items-center justify-between text-xs font-medium">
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
          2. FAIXA 1 BASE 01 v3: PATRIMÔNIO INVESTIDO + RÉGUA INTEGRADA DE 4 KPIs
      ========================================================================= */}
      <section className="kaxxa-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--kaxxa-muted)]">Patrimônio investido</span>
              {totalInvestedGlobal > 0 && (
                <span
                  className={`inline-flex items-center gap-1 text-[10.5px] font-medium px-2 py-0.5 rounded-[7px] tabular-nums ${
                    isPortfolioDown ? 'bg-rose-500/10 text-rose-500' : 'kaxxa-accent-bg-soft'
                  }`}
                >
                  {isPortfolioDown ? '▼' : '▲'} {capitalGainPct >= 0 ? '+' : ''}
                  {capitalGainPct.toFixed(2)}%
                </span>
              )}
            </div>

            <div className="mt-2 text-[34px] sm:text-[40px] font-light tracking-[-0.045em] text-[var(--kaxxa-ink)] tabular-nums leading-none">
              <span className="text-[0.46em] text-[var(--kaxxa-muted)] mr-1.5 align-[0.62em] font-normal">R$</span>
              <span>{formatCurrency(currentBalanceGlobal)}</span>
            </div>
          </div>

          <p className="text-xs text-[var(--kaxxa-muted)] tabular-nums">
            Proventos acumulados:{' '}
            <strong className="font-medium text-[var(--kaxxa-ink)]">R$ {formatCurrency(dividendsReceivedTotal)}</strong>
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[var(--kaxxa-border)] border border-[var(--kaxxa-border)] rounded-[13px] overflow-hidden">
          <div className="bg-[var(--kaxxa-surface-muted)] px-3.5 py-2.5 flex flex-col gap-0.5 min-w-0">
            <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Total aplicado</span>
            <strong className="text-sm font-medium text-[var(--kaxxa-ink)] tabular-nums truncate">
              R$ {formatCurrency(totalInvestedGlobal)}
            </strong>
          </div>

          <div className="bg-[var(--kaxxa-surface-muted)] px-3.5 py-2.5 flex flex-col gap-0.5 min-w-0">
            <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Variação patrimonial</span>
            <strong
              className={`text-sm font-medium tabular-nums truncate ${
                isPortfolioDown ? 'text-rose-500' : 'text-[#10B981]'
              }`}
            >
              {capitalGainTotal >= 0 ? '+' : '−'}R$ {formatCurrency(Math.abs(capitalGainTotal))}
            </strong>
          </div>

          <div className="bg-[var(--kaxxa-surface-muted)] px-3.5 py-2.5 flex flex-col gap-0.5 min-w-0">
            <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Líquido estimado (pós-IR)</span>
            <strong className="text-sm font-medium text-[var(--kaxxa-ink)] tabular-nums truncate">
              R$ {formatCurrency(totalNetBalance)}
            </strong>
          </div>

          <div className="bg-[var(--kaxxa-surface-muted)] px-3.5 py-2.5 flex flex-col gap-0.5 min-w-0">
            <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Renda mensal est.</span>
            <strong className="text-sm font-medium text-[#10B981] tabular-nums truncate">
              +R$ {formatCurrency(totalMonthlyEstimatedIncome)}
            </strong>
          </div>
        </div>
      </section>

      {/* =========================================================================
          3. SELETOR DE VISÕES BASE 01 v3 (CARTEIRA | METAS & PROVENTOS | LANÇAMENTOS)
      ========================================================================= */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="kaxxa-v3-seg self-start overflow-x-auto max-w-full">
          {(
            [
              ['CARTEIRA', 'Carteira'],
              ['METAS', 'Metas & Proventos'],
              ['LANCAMENTOS', 'Lançamentos'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveView(key)}
              className={`kaxxa-v3-seg-btn ${activeView === key ? 'kaxxa-v3-seg-btn-active' : ''}`}
            >
              {label}
            </button>
          ))}
        </div>

        {(activeView === 'CARTEIRA' || activeView === 'LANCAMENTOS') && (
          <div className="relative w-full md:w-64">
            <Search
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Buscar ativo, ticker ou banco..."
              className="w-full h-[32px] rounded-[9px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] pl-8 pr-7 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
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
          VISÃO 1: CARTEIRA + 3 GRÁFICOS EXECUTIVOS
      ========================================================================= */}
      {activeView === 'CARTEIRA' && (
        <section className="space-y-5 kaxxa-reveal">
          {/* BLOCO DE GRÁFICOS EXECUTIVOS: LINHA 1 (EVOLUÇÃO + COMPOSIÇÃO) & LINHA 2 (APORTES NO ANO EM DESTAQUE) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            {/* Gráfico 1 (8 cols): Evolução do Patrimônio vs Valor Aplicado (12 meses) */}
            <div className="lg:col-span-8 kaxxa-card p-4 sm:p-5 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)] flex items-center gap-1.5">
                    <Activity size={14} className="kaxxa-accent-text" />
                    <span>Evolução do patrimônio</span>
                  </h2>
                  <p className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5">
                    Valor atual vs total aplicado nos últimos 12 meses
                  </p>
                </div>
                {(() => {
                  const pt =
                    hoveredEvolutionIdx !== null
                      ? evolutionSvg.pts[hoveredEvolutionIdx]
                      : evolutionSvg.pts[evolutionSvg.pts.length - 1];
                  if (!pt) return null;
                  const down = pt.diff < -0.01;
                  return (
                    <div className="text-right tabular-nums">
                      <span className="text-[10.5px] text-[var(--kaxxa-muted)] block">{pt.label}</span>
                      <span className={`text-sm font-semibold ${down ? 'text-rose-500' : 'kaxxa-accent-text'}`}>
                        R$ {formatCurrency(pt.equity)}
                      </span>
                    </div>
                  );
                })()}
              </div>

              <div className="w-full">
                <svg viewBox={`0 0 ${evolutionSvg.w} ${evolutionSvg.h}`} className="w-full h-40 overflow-visible">
                  <defs>
                    <linearGradient id="kaxxaEquityArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={isPortfolioDown ? '#F43F5E' : '#10B981'} stopOpacity="0.22" />
                      <stop offset="100%" stopColor={isPortfolioDown ? '#F43F5E' : '#10B981'} stopOpacity="0" />
                    </linearGradient>
                  </defs>

                  <line
                    x1={evolutionSvg.padX}
                    y1={evolutionSvg.padY}
                    x2={evolutionSvg.w - evolutionSvg.padX}
                    y2={evolutionSvg.padY}
                    stroke="var(--kaxxa-border)"
                    strokeDasharray="3 4"
                  />
                  <line
                    x1={evolutionSvg.padX}
                    y1={evolutionSvg.h / 2}
                    x2={evolutionSvg.w - evolutionSvg.padX}
                    y2={evolutionSvg.h / 2}
                    stroke="var(--kaxxa-border)"
                    strokeDasharray="3 4"
                  />
                  <line
                    x1={evolutionSvg.padX}
                    y1={evolutionSvg.h - evolutionSvg.padY}
                    x2={evolutionSvg.w - evolutionSvg.padX}
                    y2={evolutionSvg.h - evolutionSvg.padY}
                    stroke="var(--kaxxa-border)"
                  />

                  <path d={evolutionSvg.equityArea} fill="url(#kaxxaEquityArea)" />

                  {/* Linha tracejada: Total Aplicado */}
                  <path
                    d={evolutionSvg.appliedLine}
                    fill="none"
                    stroke="var(--kaxxa-muted)"
                    strokeWidth="1.6"
                    strokeDasharray="4 4"
                    strokeLinecap="round"
                  />

                  {/* Linha principal: Patrimônio Atual */}
                  <path
                    d={evolutionSvg.equityLine}
                    fill="none"
                    stroke={isPortfolioDown ? '#F43F5E' : '#10B981'}
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {evolutionSvg.pts.map((pt, idx) => {
                    const hovered = hoveredEvolutionIdx === idx;
                    return (
                      <g
                        key={pt.label}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredEvolutionIdx(idx)}
                        onMouseLeave={() => setHoveredEvolutionIdx(null)}
                      >
                        <circle cx={pt.x} cy={pt.yEquity} r="14" fill="transparent" />
                        <circle
                          cx={pt.x}
                          cy={pt.yEquity}
                          r={hovered || idx === evolutionSvg.pts.length - 1 ? 4.5 : 2.5}
                          fill="var(--kaxxa-surface)"
                          stroke={pt.diff < -0.01 ? '#F43F5E' : '#10B981'}
                          strokeWidth="2"
                        />
                        <text
                          x={pt.x}
                          y={evolutionSvg.h - 2}
                          textAnchor="middle"
                          fill={hovered ? 'var(--kaxxa-ink)' : 'var(--kaxxa-muted)'}
                          fontSize="9.5"
                          fontWeight={hovered ? '600' : '400'}
                        >
                          {pt.label.split('/')[0]}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[var(--kaxxa-muted)] pt-2 border-t border-[var(--kaxxa-border)]">
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={`w-2.5 h-0.5 rounded-full ${isPortfolioDown ? 'bg-rose-500' : 'bg-[#10B981]'}`}
                    />
                    Patrimônio
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 border-t border-dashed border-[var(--kaxxa-muted)]" />
                    Aplicado
                  </span>
                </div>
                {hoveredEvolutionIdx !== null && evolutionSvg.pts[hoveredEvolutionIdx] && (
                  <span className="tabular-nums">
                    Aplicado <strong className="text-[var(--kaxxa-ink)]">R$ {formatCurrency(evolutionSvg.pts[hoveredEvolutionIdx].applied)}</strong>
                  </span>
                )}
              </div>
            </div>

            {/* Gráfico 2 (4 cols): Composição por Classe (Donut) */}
            <div className="lg:col-span-4 kaxxa-card p-4 sm:p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)] flex items-center gap-1.5">
                  <PieChart size={14} className="kaxxa-accent-text" />
                  <span>Composição</span>
                </h2>
                <span className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
                  {consolidatedAssets.length} {consolidatedAssets.length === 1 ? 'ativo' : 'ativos'}
                </span>
              </div>

              {compositionDonut.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-xs text-[var(--kaxxa-muted)] py-6">
                  Sem ativos ainda
                </div>
              ) : (
                <div className="flex items-center gap-4">
                  <svg viewBox="0 0 36 36" className="w-28 h-28 -rotate-90 shrink-0">
                    <circle
                      cx="18"
                      cy="18"
                      r="14"
                      fill="none"
                      stroke="var(--kaxxa-surface-muted)"
                      strokeWidth="4.2"
                    />
                    {compositionDonut.map(seg => (
                      <circle
                        key={seg.key}
                        cx="18"
                        cy="18"
                        r="14"
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="4.2"
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        pathLength={100}
                        className="cursor-pointer transition-opacity hover:opacity-80"
                        onClick={() => setClassFilter(classFilter === seg.key ? 'ALL' : seg.key)}
                      />
                    ))}
                  </svg>

                  <div className="space-y-1.5 flex-1 min-w-0">
                    {compositionDonut.slice(0, 6).map(seg => (
                      <button
                        key={seg.key}
                        type="button"
                        onClick={() => setClassFilter(classFilter === seg.key ? 'ALL' : seg.key)}
                        className="w-full flex items-center justify-between gap-1.5 text-[11px] text-left group"
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                          <span className="text-[var(--kaxxa-muted)] group-hover:text-[var(--kaxxa-ink)] truncate">
                            {seg.label}
                          </span>
                        </span>
                        <span className="font-semibold text-[var(--kaxxa-ink)] tabular-nums shrink-0">
                          {seg.pct.toFixed(0)}%
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="text-[11px] text-[var(--kaxxa-muted)] pt-2 border-t border-[var(--kaxxa-border)]">
                Clique em uma classe para filtrar a tabela
              </div>
            </div>

            {/* Gráfico 3 (12 cols — LARGURA TOTAL): Aportes em YYYY com Jan–Dez completos, linha de média e KPIs */}
            <div className="lg:col-span-12 kaxxa-card p-4 sm:p-5 flex flex-col gap-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)] flex items-center gap-1.5">
                    <BarChart3 size={15} className="kaxxa-accent-text" />
                    <span>Aportes em {selectedAporteYear}</span>
                  </h2>
                  <p className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5">
                    Distribuição mensal de novos investimentos de Janeiro a Dezembro com linha de média mensal
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Resumo rápido do ano em pílulas compactas */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                    <span className="px-3 py-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)]">
                      Total:{' '}
                      <strong className="text-[var(--kaxxa-ink)]">
                        R$ {formatCurrency(annualAportesData.yearTotal)}
                      </strong>
                    </span>
                    <span className="px-3 py-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)]">
                      Média:{' '}
                      <strong className="kaxxa-accent-text">
                        R$ {formatCurrency(annualAportesData.avgMonthly)}
                      </strong>
                    </span>
                    {annualAportesData.bestMonth && (
                      <span className="hidden sm:inline-flex px-3 py-1.5 rounded-full kaxxa-accent-bg-soft font-medium">
                        Pico: {annualAportesData.bestMonth.label} · R$ {formatCurrency(annualAportesData.bestMonth.total)}
                      </span>
                    )}
                    <span className="px-2.5 py-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)]">
                      <strong className="text-[var(--kaxxa-ink)]">{annualAportesData.activeMonths}/12</strong> meses
                    </span>
                  </div>

                  {/* Seletor de Ano */}
                  <div className="inline-flex items-center gap-1 rounded-full bg-[var(--kaxxa-surface-muted)] p-0.5 border border-[var(--kaxxa-border)]">
                    <button
                      type="button"
                      onClick={() => setSelectedAporteYear(y => y - 1)}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface)] transition-colors"
                      aria-label="Ano anterior"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <span className="text-xs font-semibold text-[var(--kaxxa-ink)] px-2 tabular-nums">
                      {selectedAporteYear}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedAporteYear(y => y + 1)}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface)] transition-colors"
                      aria-label="Próximo ano"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Área do Gráfico de Barras Ampliado (Jan a Dez completos, sem scroll interno) */}
              <div className="w-full pt-7 pb-1">
                {/* Palco das barras + linhas de grade + linha de média (168px exatos) */}
                <div className="relative h-[168px] w-full">
                  {/* Linhas de grade sutis */}
                  <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
                    <div className="border-t border-dashed border-[var(--kaxxa-border)]" />
                    <div className="border-t border-dashed border-[var(--kaxxa-border)]" />
                    <div className="border-t border-dashed border-[var(--kaxxa-border)]" />
                  </div>

                  {/* Linha horizontal de Média alinhada exatamente à altura das barras */}
                  {annualAportesData.avgLinePct > 0 && (
                    <div
                      className="pointer-events-none absolute inset-x-0 z-10 flex items-center -translate-y-1/2"
                      style={{ bottom: `${annualAportesData.avgLinePct}%` }}
                    >
                      <div className="w-full border-t border-dashed border-[#10B981]/60" />
                      <span className="ml-2 px-2 py-0.5 rounded-full bg-[var(--kaxxa-surface)] border border-[#10B981]/40 text-[9.5px] font-semibold kaxxa-accent-text whitespace-nowrap tabular-nums shadow-xs">
                        Média R$ {formatCurrency(annualAportesData.avgMonthly)}
                      </span>
                    </div>
                  )}

                  {/* 12 colunas responsivas */}
                  <div className="relative z-20 grid grid-cols-12 gap-1 sm:gap-2.5 h-full items-end">
                    {annualAportesData.months.map((m, idx) => {
                      const heightPct = m.total > 0 ? Math.max(8, (m.total / annualAportesData.maxMonth) * 100) : 4;
                      const isHovered = hoveredAporteIdx === idx;
                      const compactLabel =
                        m.total >= 1000
                          ? `${(m.total / 1000).toFixed(1).replace('.', ',')}k`
                          : m.total > 0
                            ? `${Math.round(m.total)}`
                            : '';

                      return (
                        <div
                          key={m.label}
                          onMouseEnter={() => setHoveredAporteIdx(idx)}
                          onMouseLeave={() => setHoveredAporteIdx(null)}
                          className="relative h-full flex items-end justify-center cursor-pointer group px-0.5 sm:px-1"
                          title={`${m.fullName} de ${selectedAporteYear}: R$ ${formatCurrency(m.total)} (${m.count} ${m.count === 1 ? 'aporte' : 'aportes'})`}
                        >
                          {/* Barra principal com valor flutuando exatamente acima */}
                          <div
                            className={`relative w-full max-w-[38px] rounded-t-xl rounded-b-md transition-all duration-300 ${
                              m.total > 0
                                ? m.isBest
                                  ? 'bg-gradient-to-t from-[#064E3B] via-[#0F6E4A] to-[#34D399] shadow-md ring-2 ring-[#22C55E]/30'
                                  : isHovered
                                    ? 'bg-gradient-to-t from-[#0F6E4A] to-[#34D399] shadow-sm'
                                    : 'bg-gradient-to-t from-[#0F6E4A]/90 to-[#22C55E]/90 group-hover:from-[#0F6E4A] group-hover:to-[#34D399]'
                                : 'bg-[var(--kaxxa-surface-muted)] border border-dashed border-[var(--kaxxa-border)]'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          >
                            {compactLabel && (
                              <span
                                className={`pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 text-[9px] sm:text-[10px] tabular-nums whitespace-nowrap transition-all ${
                                  isHovered
                                    ? 'text-[var(--kaxxa-ink)] font-semibold -translate-y-0.5'
                                    : m.isBest
                                      ? 'kaxxa-accent-text font-semibold'
                                      : 'text-[var(--kaxxa-muted)] font-medium'
                                }`}
                              >
                                <span className="hidden sm:inline">R$ </span>
                                {compactLabel}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Linha dedicada de rótulos dos meses (Jan a Dez), sem cortes */}
                <div className="grid grid-cols-12 gap-1 sm:gap-2.5 mt-2.5">
                  {annualAportesData.months.map((m, idx) => {
                    const isHovered = hoveredAporteIdx === idx;
                    return (
                      <div
                        key={`label-${m.label}`}
                        onMouseEnter={() => setHoveredAporteIdx(idx)}
                        onMouseLeave={() => setHoveredAporteIdx(null)}
                        className="flex flex-col items-center justify-start cursor-pointer"
                      >
                        <span
                          className={`text-[10px] sm:text-[11px] leading-none whitespace-nowrap transition-colors ${
                            isHovered || m.isCurrentMonth
                              ? 'text-[var(--kaxxa-ink)] font-semibold'
                              : m.total > 0
                                ? 'text-[var(--kaxxa-ink)] font-medium'
                                : 'text-[var(--kaxxa-muted)]'
                          }`}
                        >
                          {m.label}
                        </span>
                        <span
                          className={`w-1.5 h-1.5 rounded-full mt-1.5 ${
                            m.isCurrentMonth
                              ? 'bg-[#22C55E]'
                              : m.isBest
                                ? 'bg-[#0F6E4A] dark:bg-[#34D399]'
                                : 'bg-transparent'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Rodapé interativo com detalhe do mês em foco */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[var(--kaxxa-muted)] pt-2.5 border-t border-[var(--kaxxa-border)] tabular-nums">
                {hoveredAporteIdx !== null ? (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--kaxxa-ink)]">
                        {annualAportesData.months[hoveredAporteIdx].fullName} de {selectedAporteYear}
                      </span>
                      <span>·</span>
                      <span>
                        {annualAportesData.months[hoveredAporteIdx].count}{' '}
                        {annualAportesData.months[hoveredAporteIdx].count === 1 ? 'aporte' : 'aportes'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      {annualAportesData.yearTotal > 0 && (
                        <span>
                          {annualAportesData.months[hoveredAporteIdx].sharePct.toFixed(1)}% do ano
                        </span>
                      )}
                      <span className="font-semibold kaxxa-accent-text text-xs">
                        R$ {formatCurrency(annualAportesData.months[hoveredAporteIdx].total)}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-4">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
                        Mês atual
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-gradient-to-t from-[#064E3B] to-[#34D399]" />
                        Maior aporte do ano
                      </span>
                    </div>
                    <span>
                      Passe o mouse em qualquer mês para ver o detalhamento de aportes
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Chips de Classe da Carteira (somente o que o usuário possui!) */}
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
                    <span
                      className={`text-[10.5px] tabular-nums ${active ? 'text-white/80' : 'text-[var(--kaxxa-muted)]'}`}
                    >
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
                    ? 'Adicione ações, FIIs, CDBs ou títulos do Tesouro Direto em "+ Novo aporte" — ou importe sua planilha da B3.'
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
                    onClick={() => handleOpenNewInvestment('VARIAVEL')}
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
                      <th className="py-3.5 px-4">PM → Atual / Taxa</th>
                      <th className="py-3.5 px-4 text-right">Valor aplicado</th>
                      <th className="py-3.5 px-4 text-right">Valor atual</th>
                      <th className="py-3.5 px-4 text-right">Ganho / Queda</th>
                      <th className="py-3.5 px-4 text-right">Peso</th>
                      <th className="py-3.5 px-5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--kaxxa-border)]">
                    {filteredConsolidated.map(asset => {
                      const primaryItem = asset.items[0];
                      const isDown = asset.profit < -0.01;
                      return (
                        <tr
                          key={asset.key}
                          onClick={() => setInspectAssetKey(asset.key)}
                          className="hover:bg-[var(--kaxxa-surface-muted)] transition-colors group cursor-pointer"
                        >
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
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-semibold text-[var(--kaxxa-ink)] truncate">
                                    {asset.ticker ? asset.ticker : asset.name}
                                  </span>
                                  <span className="text-[9.5px] px-1.5 py-0.5 rounded-full bg-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] font-medium shrink-0">
                                    {asset.items.length} {asset.items.length === 1 ? 'aporte' : 'aportes'}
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
                                {asset.goalAmount > 0 && (() => {
                                  const goalPct = Math.min(100, (asset.currentBalance / asset.goalAmount) * 100);
                                  const remaining = Math.max(0, asset.goalAmount - asset.currentBalance);
                                  return (
                                    <div className="mt-1.5 space-y-1 max-w-[230px]">
                                      <div className="flex items-center justify-between gap-2 text-[10px] tabular-nums">
                                        <span className="font-semibold kaxxa-accent-text">
                                          Meta R$ {formatCurrency(asset.goalAmount)} · {goalPct.toFixed(0)}%
                                        </span>
                                        <span className="text-[var(--kaxxa-muted)]">
                                          {remaining <= 0 ? 'Atingida!' : `Falta R$ ${formatCurrency(remaining)}`}
                                        </span>
                                      </div>
                                      <div className="w-full h-1 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden">
                                        <div
                                          className="h-full rounded-full bg-gradient-to-r from-[#0F6E4A] to-[#22C55E]"
                                          style={{ width: `${goalPct}%` }}
                                        />
                                      </div>
                                    </div>
                                  );
                                })()}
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
                              <div>
                                <span className="block text-[var(--kaxxa-ink)] font-medium">
                                  R$ {formatCurrency(asset.averagePrice)} → R$ {formatCurrency(asset.latestPrice)}
                                </span>
                                <span className="text-[10.5px] text-[var(--kaxxa-muted)]">
                                  {asset.totalQuantity.toLocaleString('pt-BR', { maximumFractionDigits: 4 })} un
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right text-[var(--kaxxa-muted)] whitespace-nowrap tabular-nums">
                            R$ {formatCurrency(asset.totalInvested)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-semibold text-[var(--kaxxa-ink)] whitespace-nowrap tabular-nums">
                            R$ {formatCurrency(asset.currentBalance)}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                            <div
                              className={`inline-flex flex-col items-end ${
                                isDown ? 'text-rose-500' : 'kaxxa-accent-text'
                              }`}
                            >
                              <span className="font-semibold">
                                {isDown ? '▼ -' : '▲ +'}R$ {formatCurrency(Math.abs(asset.profit))}
                              </span>
                              <span className="text-[10.5px] opacity-90">
                                {asset.profitPct >= 0 ? '+' : ''}
                                {asset.profitPct.toFixed(2)}%
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right text-[var(--kaxxa-muted)] whitespace-nowrap tabular-nums">
                            {asset.portfolioPct.toFixed(1)}%
                          </td>
                          <td
                            className="py-3.5 px-5 text-right whitespace-nowrap"
                            onClick={e => e.stopPropagation()}
                          >
                            <div className="flex items-center justify-end gap-1">
                              {asset.macroType === 'FIXA' && asset.category !== 'TESOURO_DIRETO' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingInvestment(null);
                                    setModalTab('FIXA');
                                    setLinkedCofrinhoKey(asset.key);
                                    setRfSubtype(
                                      asset.category === 'CAIXINHA_PORQUINHO'
                                        ? 'CAIXINHA_PORQUINHO'
                                        : asset.taxExempt
                                          ? 'LCI_LCA'
                                          : 'CDB'
                                    );
                                    setRfName(asset.name);
                                    setRfInstitution(asset.institutionsList[0] || '');
                                    setRfRate(asset.rateOrYield || '100% do CDI');
                                    setRfGoalAmount(asset.goalAmount > 0 ? String(asset.goalAmount) : '');
                                    setRfAmount('');
                                    setAporteDate(new Date().toISOString().split('T')[0]);
                                    setIsModalOpen(true);
                                  }}
                                  className="px-2 py-1 rounded-lg kaxxa-accent-bg-soft text-[10.5px] font-medium hover:opacity-85 transition-opacity"
                                  title="Novo aporte neste cofrinho"
                                >
                                  + Aportar
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setInspectAssetKey(asset.key)}
                                className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface)] transition-colors"
                                title="Ver lançamentos / editar aportes"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (asset.items.length > 1) {
                                    setInspectAssetKey(asset.key);
                                  } else {
                                    setDeleteCandidate(primaryItem);
                                  }
                                }}
                                className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                                title={
                                  asset.items.length > 1
                                    ? 'Abrir lançamentos para excluir aportes'
                                    : 'Excluir ativo'
                                }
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
          VISÃO 2: METAS DE ALOCAÇÃO & PROVENTOS
      ========================================================================= */}
      {activeView === 'METAS' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 kaxxa-reveal">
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
                              ? 'Acima'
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

          <div className="lg:col-span-5 space-y-5">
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
                  <span className="text-white/55 block text-[11px]">Média mensal est.</span>
                  <strong className="text-[#34D399]">R$ {formatCurrency(totalMonthlyEstimatedIncome)}</strong>
                </div>
                <div>
                  <span className="text-white/55 block text-[11px]">Proventos recebidos</span>
                  <strong className="text-white">R$ {formatCurrency(dividendsReceivedTotal)}</strong>
                </div>
              </div>
            </div>

            <div className="kaxxa-card p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Resumo tributário</h3>
                <Shield size={14} className="kaxxa-accent-text" />
              </div>
              <div className="space-y-2 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[var(--kaxxa-muted)]">Saldo bruto</span>
                  <strong className="text-[var(--kaxxa-ink)]">R$ {formatCurrency(currentBalanceGlobal)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--kaxxa-muted)]">IR regressivo estimado</span>
                  <strong className="text-rose-500">-R$ {formatCurrency(totalEstimatedTax)}</strong>
                </div>
                <div className="flex justify-between pt-2 border-t border-[var(--kaxxa-border)]">
                  <span className="font-semibold text-[var(--kaxxa-ink)]">Saldo líquido de resgate</span>
                  <strong className="kaxxa-accent-text">R$ {formatCurrency(totalNetBalance)}</strong>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =========================================================================
          VISÃO 3: LANÇAMENTOS / HISTÓRICO DE APORTES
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
                  <th className="py-3.5 px-4 text-right">Valor atual</th>
                  <th className="py-3.5 px-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--kaxxa-border)]">
                {sortedEntries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-10 text-[var(--kaxxa-muted)]">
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
                      <td className="py-3.5 px-4 text-right text-[var(--kaxxa-muted)] tabular-nums whitespace-nowrap">
                        R$ {formatCurrency(item.totalInvested)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-[var(--kaxxa-ink)] tabular-nums whitespace-nowrap">
                        R$ {formatCurrency(item.currentBalance)}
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
          MODAL 1: NOVO APORTE / EDITAR (COM CATÁLOGO TESOURO DIRETO AQUI DENTRO!)
      ========================================================================= */}
      {isModalOpen && (
        <InvestModalShell
          title={editingInvestment ? 'Editar investimento' : 'Novo aporte'}
          subtitle="Escolha entre Renda Variável, Renda Fixa ou Tesouro Direto"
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
            {!editingInvestment && (
              <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                {(
                  [
                    ['VARIAVEL', 'Renda Variável'],
                    ['FIXA', 'Renda Fixa'],
                    ['TESOURO', 'Tesouro Direto'],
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

            {/* === ABA TESOURO DIRETO (CATÁLOGO OFICIAL INTEGRADO AQUI) === */}
            {modalTab === 'TESOURO' && (
              <div className="space-y-4">
                {market.treasuryBonds.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="relative">
                      <Search size={13.5} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)]" />
                      <input
                        type="text"
                        value={tdSearch}
                        onChange={e => setTdSearch(e.target.value)}
                        placeholder="Buscar título (ex: Selic 2027, Selic 2029, IPCA+...)"
                        className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] pl-9 pr-3.5 py-2 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['ALL', 'Todos'],
                          ['SELIC', 'Selic'],
                          ['IPCA', 'IPCA+'],
                          ['PREFIXADO', 'Prefixado'],
                          ['RENDA_MAIS', 'RendA+'],
                          ['EDUCA_MAIS', 'Educa+'],
                        ] as const
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setTdCategoryFilter(k)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                            tdCategoryFilter === k
                              ? 'border-[var(--kaxxa-accent)] kaxxa-accent-bg-soft'
                              : 'border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    <div className="max-h-40 overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
                      {modalTreasuryBonds.map(bond => {
                        const selected = tdSelectedCode === bond.code;
                        return (
                          <button
                            key={bond.code}
                            type="button"
                            onClick={() => handleSelectTreasuryBond(bond)}
                            className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all ${
                              selected
                                ? 'border-[var(--kaxxa-accent)] kaxxa-accent-bg-soft'
                                : 'border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] hover:border-[var(--kaxxa-accent)]'
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-[var(--kaxxa-ink)] block truncate">
                                {bond.name}
                              </span>
                              <span className="text-[11px] text-[var(--kaxxa-muted)]">
                                Venc. {bond.maturityDate} · Mín. R$ {formatCurrency(bond.minInvestment)}
                              </span>
                            </div>
                            <span className="text-xs font-semibold kaxxa-accent-text shrink-0 tabular-nums">
                              {bond.rateLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Título</label>
                    <input
                      type="text"
                      value={tdName}
                      onChange={e => setTdName(e.target.value)}
                      placeholder="Ex: Tesouro Selic 2028"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Taxa contratada</label>
                    <input
                      type="text"
                      value={tdRate}
                      onChange={e => setTdRate(e.target.value)}
                      placeholder="Ex: IPCA + 7,15% a.a."
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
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
                    Saldo atual no extrato (R$ · opcional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={tdCurrentValue}
                    onChange={e => setTdCurrentValue(e.target.value)}
                    placeholder="Sem preencher: estimativa do Kaxxa"
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)] tabular-nums"
                  />
                  <p className="text-[10.5px] text-[var(--kaxxa-muted)] mt-1.5">
                    Informe o valor atualizado da corretora para refletir a marcação a mercado do título.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Vencimento</label>
                    <input
                      type="text"
                      value={tdDueDate}
                      onChange={e => setTdDueDate(e.target.value)}
                      placeholder="Ex: 15/05/2035"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-sm text-[var(--kaxxa-ink)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Corretora</label>
                    <input
                      type="text"
                      value={tdInstitution}
                      onChange={e => setTdInstitution(e.target.value)}
                      placeholder="Ex: Nubank, XP, BTG"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-sm text-[var(--kaxxa-ink)]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* === ABA RENDA FIXA === */}
            {modalTab === 'FIXA' && (
              <div className="space-y-4">
                {/* Seletor inteligente: Vincular a Cofrinho / Aplicação já existente */}
                {!editingInvestment && (() => {
                  const existingCofrinhos = consolidatedAssets.filter(
                    a => a.macroType === 'FIXA' && a.category !== 'TESOURO_DIRETO'
                  );
                  if (existingCofrinhos.length === 0) return null;

                  const matchedByName = existingCofrinhos.find(
                    a => a.name.trim().toLowerCase() === rfName.trim().toLowerCase() && rfName.trim().length > 0
                  );

                  return (
                    <div className="p-3 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[var(--kaxxa-muted)]">
                          Vincular a cofrinho / porquinho existente
                        </span>
                        {linkedCofrinhoKey && (
                          <button
                            type="button"
                            onClick={() => {
                              setLinkedCofrinhoKey(null);
                              setRfName('');
                              setRfInstitution('');
                              setRfGoalAmount('');
                            }}
                            className="text-[10.5px] font-medium kaxxa-accent-text hover:underline"
                          >
                            + Criar novo separado
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {existingCofrinhos.map(cof => {
                          const isSelected =
                            linkedCofrinhoKey === cof.key || matchedByName?.key === cof.key;
                          return (
                            <button
                              key={cof.key}
                              type="button"
                              onClick={() => {
                                setLinkedCofrinhoKey(cof.key);
                                setRfSubtype(
                                  cof.category === 'CAIXINHA_PORQUINHO'
                                    ? 'CAIXINHA_PORQUINHO'
                                    : cof.taxExempt
                                      ? 'LCI_LCA'
                                      : 'CDB'
                                );
                                setRfName(cof.name);
                                setRfInstitution(cof.institutionsList[0] || '');
                                setRfRate(cof.rateOrYield || '100% do CDI');
                                setRfGoalAmount(cof.goalAmount > 0 ? String(cof.goalAmount) : '');
                              }}
                              className={`px-2.5 py-1.5 rounded-xl text-[11px] border transition-all flex items-center gap-1.5 ${
                                isSelected
                                  ? 'border-[var(--kaxxa-accent)] kaxxa-accent-bg-soft font-medium'
                                  : 'border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface)] text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)]'
                              }`}
                            >
                              <span className="truncate max-w-[130px]">{cof.name}</span>
                              <span className="opacity-70 tabular-nums">
                                R$ {formatCurrency(cof.currentBalance)}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {matchedByName && (
                        <p className="text-[11px] kaxxa-accent-text font-medium pt-0.5">
                          ✓ Identificado! Este aporte será somado ao cofrinho &ldquo;{matchedByName.name}&rdquo; ({matchedByName.items.length}{' '}
                          {matchedByName.items.length === 1 ? 'aporte atual' : 'aportes atuais'}).
                        </p>
                      )}
                    </div>
                  );
                })()}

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
                      placeholder={
                        rfSubtype === 'CAIXINHA_PORQUINHO' ? 'Ex: Reserva de emergência' : 'Ex: CDB Banco Inter 110%'
                      }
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

                {/* Saldo bruto no banco (opcional para bater o centavo exato) + Meta de objetivo */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                      Saldo bruto no banco (R$ · opcional)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={rfCurrentGross}
                      onChange={e => setRfCurrentGross(e.target.value)}
                      placeholder="Auto (Base 252 dias úteis)"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                      Meta de objetivo (R$ · opcional)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={rfGoalAmount}
                      onChange={e => setRfGoalAmount(e.target.value)}
                      placeholder="Ex: 10000"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] tabular-nums"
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
                        if (!editingInvestment) {
                          setRvSearchTicker('');
                          setLiveQuoteInfo(null);
                        }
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
                    if (b3Step === 2) setB3Step(1);
                    else setIsB3ModalOpen(false);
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
                    {b3Importing ? 'Importando...' : `Importar ${b3Candidates.filter(c => c.checked).length} ativos`}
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
                  <p className="text-[11px] text-[var(--kaxxa-muted)]">Relatórios → Posição → Exportar em Excel (.xlsx).</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] space-y-1">
                  <span className="text-[10.5px] font-semibold kaxxa-accent-text">Passo 3</span>
                  <p className="font-semibold text-[var(--kaxxa-ink)]">Arraste para o Kaxxa</p>
                  <p className="text-[11px] text-[var(--kaxxa-muted)]">Classificamos todas as abas automaticamente.</p>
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
                  Processamento privado no seu navegador · Suporta .xlsx, .xls e .csv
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
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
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
      {/* =========================================================================
          MODAL DE DETALHES E LANÇAMENTOS DO COFRINHO / ATIVO (EDITAR OU EXCLUIR APORTES)
      ========================================================================= */}
      {inspectAssetKey && (() => {
        const inspectedAsset = consolidatedAssets.find(a => a.key === inspectAssetKey);
        if (!inspectedAsset) return null;

        const sortedAportes = [...inspectedAsset.items].sort((a, b) => {
          const da = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const db = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return db - da;
        });

        return (
          <InvestModalShell
            title={inspectedAsset.ticker || inspectedAsset.name}
            subtitle={`${getCategoryLabel(inspectedAsset.category)} · ${
              inspectedAsset.institutionsList[0] || 'Carteira'
            } · ${sortedAportes.length} ${sortedAportes.length === 1 ? 'lançamento' : 'lançamentos'}`}
            icon={
              <BankLogo
                name={inspectedAsset.institutionsList[0] || inspectedAsset.name}
                size="sm"
              />
            }
            maxWidth="max-w-lg"
            onClose={() => setInspectAssetKey(null)}
            footer={
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setInspectAssetKey(null)}
                  className="px-4 py-2 rounded-full text-xs font-medium text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                >
                  Fechar
                </button>
                {inspectedAsset.macroType === 'FIXA' &&
                  inspectedAsset.category !== 'TESOURO_DIRETO' && (
                    <button
                      type="button"
                      onClick={() => {
                        setInspectAssetKey(null);
                        setEditingInvestment(null);
                        setModalTab('FIXA');
                        setLinkedCofrinhoKey(inspectedAsset.key);
                        setRfSubtype(
                          inspectedAsset.category === 'CAIXINHA_PORQUINHO'
                            ? 'CAIXINHA_PORQUINHO'
                            : inspectedAsset.taxExempt
                              ? 'LCI_LCA'
                              : 'CDB'
                        );
                        setRfName(inspectedAsset.name);
                        setRfInstitution(inspectedAsset.institutionsList[0] || '');
                        setRfRate(inspectedAsset.rateOrYield || '100% do CDI');
                        setRfGoalAmount(
                          inspectedAsset.goalAmount > 0 ? String(inspectedAsset.goalAmount) : ''
                        );
                        setRfAmount('');
                        setAporteDate(new Date().toISOString().split('T')[0]);
                        setIsModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full kaxxa-btn-primary text-xs font-medium"
                    >
                      <Plus size={13} />
                      <span>Novo aporte neste cofrinho</span>
                    </button>
                  )}
              </div>
            }
          >
            <div className="space-y-4">
              {/* Resumo Consolidado do Cofrinho */}
              <div className="p-4 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] text-[var(--kaxxa-muted)] block">
                    Saldo acumulado ({sortedAportes.length}{' '}
                    {sortedAportes.length === 1 ? 'aporte' : 'aportes'})
                  </span>
                  <strong className="text-2xl font-light tracking-[-0.03em] text-[var(--kaxxa-ink)] tabular-nums">
                    R$ {formatCurrency(inspectedAsset.currentBalance)}
                  </strong>
                </div>
                <div className="text-right tabular-nums">
                  <span className="text-[11px] text-[var(--kaxxa-muted)] block">Total aportado</span>
                  <strong className="text-sm font-medium text-[var(--kaxxa-ink)]">
                    R$ {formatCurrency(inspectedAsset.totalInvested)}
                  </strong>
                </div>
              </div>

              {/* Lista individual de cada lançamento / aporte */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[var(--kaxxa-muted)] px-1">
                  <span>Histórico de aportes</span>
                  <span>Editar ou excluir individualmente</span>
                </div>

                <div className="divide-y divide-[var(--kaxxa-border)] rounded-2xl border border-[var(--kaxxa-border)] overflow-hidden">
                  {sortedAportes.map((item, idx) => {
                    const dateLabel = item.createdAt
                      ? new Date(
                          item.createdAt.length === 10 ? `${item.createdAt}T12:00:00` : item.createdAt
                        ).toLocaleDateString('pt-BR')
                      : 'Sem data';

                    return (
                      <div
                        key={item.id}
                        className="px-4 py-3 bg-[var(--kaxxa-surface)] hover:bg-[var(--kaxxa-surface-muted)] flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[var(--kaxxa-ink)] flex items-center gap-2">
                            <span>Aporte #{sortedAportes.length - idx}</span>
                            <span className="text-[10.5px] font-normal text-[var(--kaxxa-muted)]">
                              · {dateLabel}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--kaxxa-muted)] truncate">
                            {item.institution || 'Carteira'}
                            {item.rateOrYield ? ` · ${item.rateOrYield}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <strong className="text-xs font-medium text-[var(--kaxxa-ink)] tabular-nums mr-1">
                            R$ {formatCurrency(item.totalInvested)}
                          </strong>
                          <button
                            type="button"
                            onClick={() => {
                              setInspectAssetKey(null);
                              handleEditInvestment(item);
                            }}
                            className="w-7 h-7 rounded-lg border border-[var(--kaxxa-border)] flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors"
                            title="Editar este aporte"
                          >
                            <Pencil size={12.5} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (sortedAportes.length <= 1) setInspectAssetKey(null);
                              setDeleteCandidate(item);
                            }}
                            className="w-7 h-7 rounded-lg border border-[var(--kaxxa-border)] flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:border-rose-500/30 transition-colors"
                            title="Excluir este aporte"
                          >
                            <Trash2 size={12.5} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </InvestModalShell>
        );
      })()}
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
        className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6"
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
