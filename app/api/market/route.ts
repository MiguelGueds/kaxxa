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
  return [
    {
      code: 'TD-SELIC-2026',
      name: 'Tesouro Selic 2026',
      category: 'SELIC',
      maturityDate: '01/03/2026',
      rateLabel: `SELIC + ${fmt(0.05)}% a.a.`,
      annualRateNumeric: Number((selic + 0.05).toFixed(2)),
      unitPrice: 16310.2,
      minInvestment: 163.1,
    },
    {
      code: 'TD-SELIC-2027',
      name: 'Tesouro Selic 2027',
      category: 'SELIC',
      maturityDate: '01/03/2027',
      rateLabel: `SELIC + ${fmt(0.06)}% a.a.`,
      annualRateNumeric: Number((selic + 0.06).toFixed(2)),
      unitPrice: 16280.5,
      minInvestment: 162.81,
    },
    {
      code: 'TD-SELIC-2028',
      name: 'Tesouro Selic 2028',
      category: 'SELIC',
      maturityDate: '01/03/2028',
      rateLabel: `SELIC + ${fmt(0.06)}% a.a.`,
      annualRateNumeric: Number((selic + 0.06).toFixed(2)),
      unitPrice: 16245.8,
      minInvestment: 162.46,
    },
    {
      code: 'TD-SELIC-2029',
      name: 'Tesouro Selic 2029',
      category: 'SELIC',
      maturityDate: '01/03/2029',
      rateLabel: `SELIC + ${fmt(0.09)}% a.a.`,
      annualRateNumeric: Number((selic + 0.09).toFixed(2)),
      unitPrice: 16210.4,
      minInvestment: 162.1,
    },
    {
      code: 'TD-SELIC-2030',
      name: 'Tesouro Selic 2030',
      category: 'SELIC',
      maturityDate: '01/03/2030',
      rateLabel: `SELIC + ${fmt(0.10)}% a.a.`,
      annualRateNumeric: Number((selic + 0.1).toFixed(2)),
      unitPrice: 16195.2,
      minInvestment: 161.95,
    },
    {
      code: 'TD-SELIC-2031',
      name: 'Tesouro Selic 2031',
      category: 'SELIC',
      maturityDate: '01/03/2031',
      rateLabel: `SELIC + ${fmt(0.11)}% a.a.`,
      annualRateNumeric: Number((selic + 0.11).toFixed(2)),
      unitPrice: 16180.4,
      minInvestment: 161.8,
    },
    {
      code: 'TD-PRE-2028',
      name: 'Tesouro Prefixado 2028',
      category: 'PREFIXADO',
      maturityDate: '01/01/2028',
      rateLabel: `${fmt(13.65)}% a.a.`,
      annualRateNumeric: 13.65,
      unitPrice: 742.15,
      minInvestment: 37.11,
    },
    {
      code: 'TD-PRE-2032',
      name: 'Tesouro Prefixado 2032',
      category: 'PREFIXADO',
      maturityDate: '01/01/2032',
      rateLabel: `${fmt(13.95)}% a.a.`,
      annualRateNumeric: 13.95,
      unitPrice: 448.9,
      minInvestment: 35.91,
    },
    {
      code: 'TD-PRE-JS-2035',
      name: 'Tesouro Prefixado com Juros Semestrais 2035',
      category: 'PREFIXADO',
      maturityDate: '01/01/2035',
      rateLabel: `${fmt(14.05)}% a.a.`,
      annualRateNumeric: 14.05,
      unitPrice: 821.3,
      minInvestment: 41.07,
      hasSemiannualInterest: true,
    },
    {
      code: 'TD-IPCA-2029',
      name: 'Tesouro IPCA+ 2029',
      category: 'IPCA',
      maturityDate: '15/05/2029',
      rateLabel: `IPCA + ${fmt(7.35)}% a.a.`,
      annualRateNumeric: Number((ipca + 7.35).toFixed(2)),
      unitPrice: 3428.6,
      minInvestment: 34.29,
    },
    {
      code: 'TD-IPCA-2040',
      name: 'Tesouro IPCA+ 2040',
      category: 'IPCA',
      maturityDate: '15/08/2040',
      rateLabel: `IPCA + ${fmt(7.15)}% a.a.`,
      annualRateNumeric: Number((ipca + 7.15).toFixed(2)),
      unitPrice: 1712.4,
      minInvestment: 34.25,
    },
    {
      code: 'TD-IPCA-2050',
      name: 'Tesouro IPCA+ 2050',
      category: 'IPCA',
      maturityDate: '15/08/2050',
      rateLabel: `IPCA + ${fmt(7.05)}% a.a.`,
      annualRateNumeric: Number((ipca + 7.05).toFixed(2)),
      unitPrice: 895.2,
      minInvestment: 35.81,
    },
    {
      code: 'TD-RENDA-2035',
      name: 'Tesouro RendA+ Aposentadoria Extra 2035',
      category: 'RENDA_MAIS',
      maturityDate: '15/12/2054',
      rateLabel: `IPCA + ${fmt(7.1)}% a.a.`,
      annualRateNumeric: Number((ipca + 7.1).toFixed(2)),
      unitPrice: 1410.5,
      minInvestment: 35.26,
    },
    {
      code: 'TD-RENDA-2045',
      name: 'Tesouro RendA+ Aposentadoria Extra 2045',
      category: 'RENDA_MAIS',
      maturityDate: '15/12/2064',
      rateLabel: `IPCA + ${fmt(7.08)}% a.a.`,
      annualRateNumeric: Number((ipca + 7.08).toFixed(2)),
      unitPrice: 718.9,
      minInvestment: 35.95,
    },
    {
      code: 'TD-EDUCA-2030',
      name: 'Tesouro Educa+ 2030',
      category: 'EDUCA_MAIS',
      maturityDate: '15/12/2034',
      rateLabel: `IPCA + ${fmt(7.25)}% a.a.`,
      annualRateNumeric: Number((ipca + 7.25).toFixed(2)),
      unitPrice: 2845.1,
      minInvestment: 35.56,
    },
  ];
}

export async function GET() {
  const [liveSelic, liveCdi, liveIpca, liveUsd] = await Promise.all([
    fetchBcbSeriesLast(432),
    fetchBcbSeriesLast(4389),
    fetchBcbSeriesLast(13522),
    fetchUsdBrl(),
  ]);

  const selic = liveSelic ?? 14.25;
  const cdi = liveCdi ?? Number(Math.max(0, selic - 0.1).toFixed(2));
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
