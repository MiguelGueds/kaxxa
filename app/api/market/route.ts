import { NextResponse } from 'next/server';

export const revalidate = 1800;

export interface TreasuryBondInfo {
  code: string;
  name: string;
  category: 'SELIC' | 'IPCA' | 'PREFIXADO' | 'RENDA_MAIS' | 'EDUCA_MAIS';
  maturityDate: string; // DD/MM/YYYY
  rateLabel: string; // Ex: "SELIC + 0,06% a.a." ou "IPCA + 7,15% a.a."
  annualRateNumeric: number; // Taxa nominal estimada a.a. para cálculos
  unitPrice: number;
  minInvestment: number;
  hasSemiannualInterest?: boolean;
}

export interface MarketIndicatorsResponse {
  selic: number;
  cdi: number;
  ipca12m: number;
  usdBrl: number;
  updatedAt: string;
  source: 'live' | 'fallback';
  treasuryBonds: TreasuryBondInfo[];
}

async function fetchWithTimeout(url: string, timeoutMs = 4500, headers?: Record<string, string>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'application/json',
        ...headers,
      },
      signal: controller.signal,
      next: { revalidate: 1800 },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBcbSeriesLast(seriesCode: number): Promise<number | null> {
  try {
    const res = await fetchWithTimeout(
      `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${seriesCode}/dados/ultimos/1?formato=json`,
      4000
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (Array.isArray(data) && data.length > 0 && data[0]?.valor) {
      const parsed = parseFloat(String(data[0].valor).replace(',', '.'));
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }
  } catch {}
  return null;
}

async function fetchUsdBrl(): Promise<number | null> {
  // 1. Tenta PTAX oficial do Banco Central (série 1)
  const bcbUsd = await fetchBcbSeriesLast(1);
  if (bcbUsd && bcbUsd > 2 && bcbUsd < 15) return Number(bcbUsd.toFixed(4));

  // 2. Fallback Yahoo Finance BRL=X
  try {
    const res = await fetchWithTimeout(
      'https://query1.finance.yahoo.com/v8/finance/chart/BRL=X',
      3500
    );
    if (res.ok) {
      const json = await res.json();
      const price = json?.chart?.result?.[0]?.meta?.regularMarketPrice;
      if (typeof price === 'number' && price > 2 && price < 15) {
        return Number(price.toFixed(4));
      }
    }
  } catch {}

  return null;
}

function classifyBond(name: string): TreasuryBondInfo['category'] {
  const upper = name.toUpperCase();
  if (upper.includes('SELIC')) return 'SELIC';
  if (upper.includes('RENDA+')) return 'RENDA_MAIS';
  if (upper.includes('EDUCA+')) return 'EDUCA_MAIS';
  if (upper.includes('IPCA')) return 'IPCA';
  return 'PREFIXADO';
}

function formatBrDate(isoOrDate: string): string {
  if (!isoOrDate) return 'No vencimento';
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(isoOrDate)) return isoOrDate;
  const match = isoOrDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  return isoOrDate;
}

async function fetchLiveTreasuryBonds(selic: number, ipca: number): Promise<TreasuryBondInfo[] | null> {
  try {
    const res = await fetchWithTimeout(
      'https://www.tesourodireto.com.br/json/br/com/b3/tesourodireto/service/api/treasurybondsinfo.json',
      4500
    );
    if (!res.ok) return null;
    const json = await res.json();
    const list = json?.response?.TrsrBdTradgList;
    if (!Array.isArray(list) || list.length === 0) return null;

    const parsed: TreasuryBondInfo[] = [];

    for (const entry of list) {
      const bd = entry?.TrsrBd;
      if (!bd || !bd.nm) continue;

      const unitPrice = Number(bd.untrInvstmtVal || bd.untrRedVal || 0);
      const minInv = Number(bd.minInvstmtAmt || 0);
      const rate = Number(bd.anulInvstmtRate || bd.anulRedRate || 0);

      // Mostra títulos disponíveis para investimento (unitPrice > 0)
      if (unitPrice <= 0) continue;

      const name = String(bd.nm).trim();
      const category = classifyBond(name);
      const maturityDate = formatBrDate(String(bd.mtrtyDt || ''));
      const rateFormatted = rate.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

      let rateLabel = `${rateFormatted}% a.a.`;
      let annualRateNumeric = rate;

      if (category === 'SELIC') {
        rateLabel = `SELIC + ${rateFormatted}% a.a.`;
        annualRateNumeric = Number((selic + rate).toFixed(2));
      } else if (category === 'IPCA' || category === 'RENDA_MAIS' || category === 'EDUCA_MAIS') {
        rateLabel = `IPCA + ${rateFormatted}% a.a.`;
        annualRateNumeric = Number((ipca + rate).toFixed(2));
      }

      parsed.push({
        code: String(bd.cd || name.toUpperCase().replace(/\s+/g, '_')),
        name,
        category,
        maturityDate,
        rateLabel,
        annualRateNumeric,
        unitPrice: Number(unitPrice.toFixed(2)),
        minInvestment: minInv > 0 ? Number(minInv.toFixed(2)) : Number((unitPrice * 0.01).toFixed(2)),
        hasSemiannualInterest: name.toUpperCase().includes('JUROS SEMESTRAIS'),
      });
    }

    return parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function buildFallbackTreasuryBonds(selic: number, ipca: number): TreasuryBondInfo[] {
  const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const selicBond = (year: number, spread: number, pu: number): TreasuryBondInfo => ({
    code: `TD-SELIC-${year}`,
    name: `Tesouro Selic ${year}`,
    category: 'SELIC',
    maturityDate: `01/03/${year}`,
    rateLabel: `SELIC + ${fmt(spread)}% a.a.`,
    annualRateNumeric: Number((selic + spread).toFixed(2)),
    unitPrice: pu,
    minInvestment: Number((pu * 0.01).toFixed(2)),
  });
  const preBond = (year: number, rate: number, pu: number, js = false): TreasuryBondInfo => ({
    code: js ? `TD-PRE-JS-${year}` : `TD-PRE-${year}`,
    name: js ? `Tesouro Prefixado com Juros Semestrais ${year}` : `Tesouro Prefixado ${year}`,
    category: 'PREFIXADO',
    maturityDate: `01/01/${year}`,
    rateLabel: `${fmt(rate)}% a.a.`,
    annualRateNumeric: rate,
    unitPrice: pu,
    minInvestment: Number(Math.max(30, pu * 0.05).toFixed(2)),
    ...(js ? { hasSemiannualInterest: true } : {}),
  });
  const ipcaBond = (year: number, mat: string, spread: number, pu: number, js = false): TreasuryBondInfo => ({
    code: js ? `TD-IPCA-JS-${year}` : `TD-IPCA-${year}`,
    name: js ? `Tesouro IPCA+ com Juros Semestrais ${year}` : `Tesouro IPCA+ ${year}`,
    category: 'IPCA',
    maturityDate: mat,
    rateLabel: `IPCA + ${fmt(spread)}% a.a.`,
    annualRateNumeric: Number((ipca + spread).toFixed(2)),
    unitPrice: pu,
    minInvestment: Number(Math.max(30, pu * 0.01).toFixed(2)),
    ...(js ? { hasSemiannualInterest: true } : {}),
  });
  const rendaBond = (startYear: number, spread: number, pu: number): TreasuryBondInfo => ({
    code: `TD-RENDA-${startYear}`,
    name: `Tesouro RendA+ Aposentadoria Extra ${startYear}`,
    category: 'RENDA_MAIS',
    maturityDate: `15/12/${startYear + 19}`,
    rateLabel: `IPCA + ${fmt(spread)}% a.a.`,
    annualRateNumeric: Number((ipca + spread).toFixed(2)),
    unitPrice: pu,
    minInvestment: Number(Math.max(30, pu * 0.02).toFixed(2)),
  });
  const educaBond = (startYear: number, spread: number, pu: number): TreasuryBondInfo => ({
    code: `TD-EDUCA-${startYear}`,
    name: `Tesouro Educa+ ${startYear}`,
    category: 'EDUCA_MAIS',
    maturityDate: `15/12/${startYear + 4}`,
    rateLabel: `IPCA + ${fmt(spread)}% a.a.`,
    annualRateNumeric: Number((ipca + spread).toFixed(2)),
    unitPrice: pu,
    minInvestment: Number(Math.max(30, pu * 0.015).toFixed(2)),
  });

  return [
    // Tesouro Selic (todos os vencimentos ativos e em carteira)
    selicBond(2026, 0.05, 16310.2),
    selicBond(2027, 0.06, 16280.5),
    selicBond(2028, 0.06, 16245.8),
    selicBond(2029, 0.09, 16210.4),
    selicBond(2030, 0.10, 16195.2),
    selicBond(2031, 0.11, 16180.4),
    selicBond(2032, 0.12, 16165.0),

    // Tesouro Prefixado
    preBond(2027, 13.55, 865.4),
    preBond(2028, 13.65, 742.15),
    preBond(2029, 13.80, 638.9),
    preBond(2031, 13.90, 512.4),
    preBond(2032, 13.95, 448.9),
    preBond(2033, 14.00, 845.2, true),
    preBond(2035, 14.05, 821.3, true),

    // Tesouro IPCA+
    ipcaBond(2029, '15/05/2029', 7.35, 3428.6),
    ipcaBond(2032, '15/08/2032', 7.28, 2860.4),
    ipcaBond(2032, '15/08/2032', 7.22, 4120.5, true),
    ipcaBond(2035, '15/05/2035', 7.20, 2340.8),
    ipcaBond(2035, '15/05/2035', 7.18, 4050.2, true),
    ipcaBond(2040, '15/08/2040', 7.15, 1712.4),
    ipcaBond(2040, '15/08/2040', 7.12, 3980.0, true),
    ipcaBond(2045, '15/05/2045', 7.10, 1245.6),
    ipcaBond(2050, '15/08/2050', 7.05, 895.2),
    ipcaBond(2055, '15/05/2055', 7.05, 3890.4, true),
    ipcaBond(2060, '15/08/2060', 7.02, 3845.0, true),

    // Tesouro RendA+ Aposentadoria Extra
    rendaBond(2030, 7.15, 1980.4),
    rendaBond(2035, 7.10, 1410.5),
    rendaBond(2040, 7.09, 1012.3),
    rendaBond(2045, 7.08, 718.9),
    rendaBond(2050, 7.06, 512.4),
    rendaBond(2055, 7.05, 365.8),
    rendaBond(2060, 7.04, 261.2),
    rendaBond(2065, 7.03, 186.5),

    // Tesouro Educa+
    educaBond(2026, 7.35, 3920.1),
    educaBond(2027, 7.32, 3610.4),
    educaBond(2028, 7.30, 3330.8),
    educaBond(2029, 7.28, 3075.2),
    educaBond(2030, 7.25, 2845.1),
    educaBond(2031, 7.22, 2630.5),
    educaBond(2032, 7.20, 2435.0),
    educaBond(2033, 7.18, 2255.4),
    educaBond(2035, 7.15, 1938.2),
    educaBond(2038, 7.12, 1545.6),
    educaBond(2040, 7.10, 1328.9),
    educaBond(2043, 7.08, 1062.4),
  ];
}

export async function GET() {
  // Série 432: Meta Selic Copom (% a.a.)
  // Série 12: Taxa de juros - CDI diária oficial B3/CETIP (% ao dia) -> anualizada em Base 252 dias úteis
  // Série 4389: Fallback Taxa DI anualizada
  // Série 13522: IPCA acumulado 12 meses
  const [liveSelic, liveDailyCdiPct, liveCdiFallback, liveIpca, liveUsd] = await Promise.all([
    fetchBcbSeriesLast(432),
    fetchBcbSeriesLast(12),
    fetchBcbSeriesLast(4389),
    fetchBcbSeriesLast(13522),
    fetchUsdBrl(),
  ]);

  const selic = liveSelic ?? 14.25;
  const annualizedFromDailyCdi =
    liveDailyCdiPct && liveDailyCdiPct > 0 && liveDailyCdiPct < 1
      ? Number(((Math.pow(1 + liveDailyCdiPct / 100, 252) - 1) * 100).toFixed(2))
      : null;
  const cdi =
    annualizedFromDailyCdi ??
    (liveSelic ? Number(Math.max(0, selic - 0.1).toFixed(2)) : liveCdiFallback ?? 14.15);
  const ipca12m = liveIpca ?? 4.85;
  const usdBrl = liveUsd ?? 5.75;

  const liveBonds = await fetchLiveTreasuryBonds(selic, ipca12m);
  const fallbackBonds = buildFallbackTreasuryBonds(selic, ipca12m);

  // Garante que títulos Selic muito comuns em carteira (ex: 2027, 2029, 2030) sempre apareçam mesmo quando fora da janela de compra nova
  let treasuryBonds: TreasuryBondInfo[];
  if (liveBonds && liveBonds.length > 0) {
    const existingNames = new Set(liveBonds.map(b => b.name.toLowerCase()));
    const missingSelic = fallbackBonds.filter(
      b => b.category === 'SELIC' && !existingNames.has(b.name.toLowerCase())
    );
    treasuryBonds = [...liveBonds, ...missingSelic].sort((a, b) => {
      if (a.category === 'SELIC' && b.category !== 'SELIC') return -1;
      if (a.category !== 'SELIC' && b.category === 'SELIC') return 1;
      return a.name.localeCompare(b.name, 'pt-BR');
    });
  } else {
    treasuryBonds = fallbackBonds;
  }

  const payload: MarketIndicatorsResponse = {
    selic: Number(selic.toFixed(2)),
    cdi: Number(cdi.toFixed(2)),
    ipca12m: Number(ipca12m.toFixed(2)),
    usdBrl: Number(usdBrl.toFixed(4)),
    updatedAt: new Date().toISOString(),
    source: liveSelic || liveBonds ? 'live' : 'fallback',
    treasuryBonds,
  };

  return NextResponse.json(payload, {
    headers: {
      'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600',
    },
  });
}
