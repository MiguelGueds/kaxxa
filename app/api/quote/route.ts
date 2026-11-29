import { NextRequest, NextResponse } from 'next/server';

const CRYPTO_SET = new Set(['BTC', 'ETH', 'SOL', 'USDT', 'BNB', 'XRP', 'ADA', 'AVAX', 'LINK', 'DOGE', 'POL', 'DOT', 'NEAR']);
const US_STOCK_SET = new Set(['AAPL', 'MSFT', 'GOOGL', 'GOOG', 'AMZN', 'TSLA', 'NVDA', 'META', 'NFLX', 'DIS', 'KO', 'WMT', 'BRK.B', 'V', 'MA', 'MELI', 'NU', 'SPY', 'QQQ', 'VOO', 'VNQ']);

async function getLiveUsdBrl(): Promise<number> {
  try {
    const res = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/BRL=X', {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      next: { revalidate: 600 },
    });
    if (res.ok) {
      const json = await res.json();
      const rate = json?.chart?.result?.[0]?.meta?.regularMarketPrice;
      if (typeof rate === 'number' && rate > 2 && rate < 15) return rate;
    }
  } catch {}
  return 5.75;
}

function toYahooSymbol(cleanTicker: string): { symbol: string; isUsd: boolean } {
  if (CRYPTO_SET.has(cleanTicker)) {
    return { symbol: `${cleanTicker}-USD`, isUsd: true };
  }
  if (US_STOCK_SET.has(cleanTicker)) {
    return { symbol: cleanTicker.replace('.', '-'), isUsd: true };
  }
  if (cleanTicker.includes('.') || cleanTicker.includes('-')) {
    return { symbol: cleanTicker, isUsd: cleanTicker.endsWith('-USD') };
  }
  // Tickers brasileiros geralmente terminam em número (PETR4, MXRF11, AAPL34, BOVA11)
  if (/\d$/.test(cleanTicker)) {
    return { symbol: `${cleanTicker}.SA`, isUsd: false };
  }
  return { symbol: cleanTicker, isUsd: true };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const rawTickers = searchParams.get('tickers');
  const rawTicker = searchParams.get('ticker');

  if (rawTickers) {
    const tickerList = rawTickers
      .split(',')
      .map(t => t.trim().toUpperCase().split(' - ')[0])
      .filter(Boolean);

    const mapped = tickerList.map(cleanTicker => ({
      cleanTicker,
      ...toYahooSymbol(cleanTicker),
    }));

    const needsUsd = mapped.some(m => m.isUsd);
    const usdBrl = needsUsd ? await getLiveUsdBrl() : 1;

    try {
      const symbols = mapped.map(m => m.symbol);
      const res = await fetch(
        `https://query1.finance.yahoo.com/v7/finance/spark?symbols=${encodeURIComponent(symbols.join(','))}`,
        {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
          next: { revalidate: 60 },
        }
      );

      if (!res.ok) {
        return NextResponse.json({ quotes: {}, usdBrl });
      }

      const data = await res.json();
      const sparkResults = data?.spark?.result || [];
      const quotesMap: Record<string, number> = {};

      sparkResults.forEach((item: any) => {
        const sym = String(item.symbol || '');
        const match = mapped.find(m => m.symbol.toUpperCase() === sym.toUpperCase());
        const cleanKey = match ? match.cleanTicker : sym.replace('.SA', '').replace('-USD', '');
        const meta = item.response?.[0]?.meta || {};
        let price = meta.regularMarketPrice || meta.chartPreviousClose || 0;
        const isUsd = match ? match.isUsd : sym.endsWith('-USD') || !sym.endsWith('.SA');
        if (isUsd) price = price * usdBrl;
        if (price > 0) {
          quotesMap[cleanKey] = Number(price.toFixed(2));
        }
      });

      return NextResponse.json({ quotes: quotesMap, usdBrl });
    } catch {
      return NextResponse.json({ quotes: {}, usdBrl });
    }
  }

  if (!rawTicker) {
    return NextResponse.json({ error: 'Ticker não informado' }, { status: 400 });
  }

  const cleanTicker = rawTicker.trim().toUpperCase().split(' - ')[0];
  const { symbol, isUsd } = toYahooSymbol(cleanTicker);

  try {
    const [res, usdBrl] = await Promise.all([
      fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        next: { revalidate: 60 },
      }),
      isUsd ? getLiveUsdBrl() : Promise.resolve(1),
    ]);

    if (!res.ok) {
      return NextResponse.json({ error: 'Ativo não encontrado' }, { status: 404 });
    }

    const data = await res.json();
    const result = data?.chart?.result?.[0];

    if (!result) {
      return NextResponse.json({ error: 'Dados indisponíveis' }, { status: 404 });
    }

    const meta = result.meta || {};
    let price = meta.regularMarketPrice || meta.chartPreviousClose || 0;
    let previousClose = meta.chartPreviousClose || price;

    if (isUsd) {
      price = price * usdBrl;
      previousClose = previousClose * usdBrl;
    }

    const change = price - previousClose;
    const changePercent = previousClose > 0 ? (change / previousClose) * 100 : 0;
    const name = meta.shortName || meta.longName || cleanTicker;

    return NextResponse.json({
      ticker: cleanTicker,
      name,
      price: Number(price.toFixed(2)),
      previousClose: Number(previousClose.toFixed(2)),
      change: Number(change.toFixed(2)),
      changePercent: Number(changePercent.toFixed(2)),
      currency: 'BRL',
      usdBrl: isUsd ? Number(usdBrl.toFixed(4)) : undefined,
    });
  } catch (error) {
    console.error('Erro ao buscar cotação:', error);
    return NextResponse.json({ error: 'Falha ao consultar cotação de mercado' }, { status: 500 });
  }
}
