import * as XLSX from 'xlsx';

export type ImportedAssetCategory =
  | 'CAIXINHA_PORQUINHO'
  | 'TESOURO_DIRETO'
  | 'CDB_LCI_LCA'
  | 'ACOES'
  | 'FIIS'
  | 'BDRS_STOCKS'
  | 'CRIPTO'
  | 'ETFS';

export interface B3ImportCandidate {
  id: string;
  checked: boolean;
  macroType: 'FIXA' | 'VARIAVEL';
  category: ImportedAssetCategory;
  name: string;
  ticker?: string;
  institution: string;
  quantity: number;
  averagePrice: number;
  currentPrice: number;
  totalInvested: number;
  currentBalance: number;
  rateOrYield?: string;
  dueDate?: string;
  sourceSheet: string;
}

const KNOWN_ETFS = new Set([
  'BOVA11', 'IVVB11', 'SMAL11', 'HASH11', 'QBTC11', 'QETH11', 'GOLD11',
  'XINA11', 'NASD11', 'SPXI11', 'WRLD11', 'DIVO11', 'NDIV11', 'B5P211',
  'IMAB11', 'LFTB11', 'IRFM11', 'FIXA11', 'BOVV11', 'BOVB11', 'FIND11',
  'MATB11', 'PIBB11', 'ECOO11', 'TECK11', 'EURP11', 'ACWI11', 'USDB11',
]);

const KNOWN_STOCK_UNITS = new Set([
  'TAEE11', 'SANB11', 'KLBN11', 'BPAC11', 'SAPR11', 'IGTI11', 'ALUP11',
  'ENGI11', 'BIDI11', 'SULA11', 'UNIT11', 'RNEW11', 'PPLA11', 'VAMO11',
]);

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function parsePtBrNumber(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  const raw = String(value ?? '').trim();
  if (!raw || raw === '-' || raw === '—' || raw.toLowerCase() === 'n/a') return 0;

  // Remove moeda, espaços e caracteres não numéricos exceto , . -
  const cleaned = raw.replace(/R\$/gi, '').replace(/\s+/g, '').replace(/%/g, '');

  // Formato brasileiro com ponto de milhar e vírgula decimal: 1.234,56
  if (cleaned.includes(',') && cleaned.includes('.')) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      const normalized = cleaned.replace(/\./g, '').replace(',', '.');
      const num = parseFloat(normalized);
      return Number.isFinite(num) ? num : 0;
    }
    const normalized = cleaned.replace(/,/g, '');
    const num = parseFloat(normalized);
    return Number.isFinite(num) ? num : 0;
  }

  if (cleaned.includes(',')) {
    const num = parseFloat(cleaned.replace(',', '.'));
    return Number.isFinite(num) ? num : 0;
  }

  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function parseDateLabel(value: unknown): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;

  if (typeof value === 'number' && value > 20000 && value < 90000) {
    // Serial de data do Excel (base 1899-12-30)
    const utcDays = Math.floor(value - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!isNaN(d.getTime())) {
      const dd = String(d.getUTCDate()).padStart(2, '0');
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      const yyyy = d.getUTCFullYear();
      return `${dd}/${mm}/${yyyy}`;
    }
  }

  const str = String(value).trim();
  if (!str || str === '-' || str === '—') return undefined;
  const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return str;
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  for (const candidate of candidates) {
    const idx = headers.findIndex(h => h === candidate);
    if (idx !== -1) return idx;
  }
  for (const candidate of candidates) {
    const idx = headers.findIndex(h => h.includes(candidate));
    if (idx !== -1) return idx;
  }
  return -1;
}

function extractTickerFromProduct(rawProduct: string): { ticker?: string; cleanName: string } {
  const trimmed = rawProduct.trim();
  // Ex: "PETR4 - PETROLEO BRASILEIRO S.A." ou "MXRF11 - MAXI RENDA"
  const dashMatch = trimmed.match(/^([A-Z0-9]{4,7})\s*[-–]\s*(.+)$/i);
  if (dashMatch) {
    return {
      ticker: dashMatch[1].toUpperCase(),
      cleanName: dashMatch[2].trim(),
    };
  }
  if (/^[A-Z]{4}\d{1,2}[F]?$/i.test(trimmed)) {
    return {
      ticker: trimmed.toUpperCase().replace(/F$/, ''),
      cleanName: trimmed.toUpperCase(),
    };
  }
  return { cleanName: trimmed };
}

function classifyImportedRow(
  sheetName: string,
  productName: string,
  ticker?: string
): { macroType: 'FIXA' | 'VARIAVEL'; category: ImportedAssetCategory } {
  const normSheet = normalizeText(sheetName);
  const normProd = normalizeText(productName);
  const cleanTicker = (ticker || '').toUpperCase().replace(/F$/, '');

  if (normSheet.includes('tesouro') || normProd.includes('tesouro')) {
    return { macroType: 'FIXA', category: 'TESOURO_DIRETO' };
  }

  if (
    normSheet.includes('renda fixa') ||
    /\b(cdb|lci|lca|cri|cra|debenture|debentures|rdb|lc)\b/.test(normProd)
  ) {
    return { macroType: 'FIXA', category: 'CDB_LCI_LCA' };
  }

  if (normProd.includes('caixinha') || normProd.includes('porquinho')) {
    return { macroType: 'FIXA', category: 'CAIXINHA_PORQUINHO' };
  }

  if (normSheet.includes('etf') || (cleanTicker && KNOWN_ETFS.has(cleanTicker))) {
    return { macroType: 'VARIAVEL', category: 'ETFS' };
  }

  if (normSheet.includes('bdr') || (cleanTicker && /(34|35|39)$/.test(cleanTicker))) {
    return { macroType: 'VARIAVEL', category: 'BDRS_STOCKS' };
  }

  if (
    normSheet.includes('fundo') ||
    normSheet.includes('fii') ||
    normProd.includes('fii') ||
    normProd.includes('fundo de investimento imobiliario') ||
    (cleanTicker && cleanTicker.endsWith('11') && !KNOWN_STOCK_UNITS.has(cleanTicker))
  ) {
    return { macroType: 'VARIAVEL', category: 'FIIS' };
  }

  if (normSheet.includes('cripto') || ['BTC', 'ETH', 'SOL', 'USDT', 'BNB'].includes(cleanTicker)) {
    return { macroType: 'VARIAVEL', category: 'CRIPTO' };
  }

  return { macroType: 'VARIAVEL', category: 'ACOES' };
}

export async function parseB3PortfolioFile(file: File): Promise<B3ImportCandidate[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });

  const candidates: B3ImportCandidate[] = [];
  let rowCounter = 1;

  for (const sheetName of workbook.SheetNames) {
    const normSheet = normalizeText(sheetName);
    // Ignora abas de resumo ou capa que não têm posições individuais
    if (normSheet.includes('resumo') && workbook.SheetNames.length > 1) continue;

    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    if (!rows || rows.length < 2) continue;

    // Localiza a linha de cabeçalho real dentro das primeiras 12 linhas
    let headerRowIdx = -1;
    let normalizedHeaders: string[] = [];

    for (let r = 0; r < Math.min(rows.length, 12); r++) {
      const candidateHeaders = (rows[r] || []).map(cell => normalizeText(cell));
      const hasProduct = candidateHeaders.some(
        h =>
          h.includes('produto') ||
          h.includes('ativo') ||
          h.includes('codigo de negociacao') ||
          h.includes('ticker') ||
          h.includes('titulo')
      );
      const hasAmount = candidateHeaders.some(
        h =>
          h.includes('valor atualizado') ||
          h.includes('valor bruto') ||
          h.includes('valor aplicado') ||
          h.includes('quantidade') ||
          h.includes('saldo')
      );

      if (hasProduct && hasAmount) {
        headerRowIdx = r;
        normalizedHeaders = candidateHeaders;
        break;
      }
    }

    if (headerRowIdx === -1) continue;

    const colProduct = findColumnIndex(normalizedHeaders, ['produto', 'titulo', 'ativo', 'nome']);
    const colTicker = findColumnIndex(normalizedHeaders, ['codigo de negociacao', 'codigo', 'ticker', 'sigla']);
    const colInstitution = findColumnIndex(normalizedHeaders, ['instituicao', 'corretora', 'emissor', 'banco']);
    const colQty = findColumnIndex(normalizedHeaders, ['quantidade', 'qtd', 'cotas']);
    const colPrice = findColumnIndex(normalizedHeaders, [
      'preco de fechamento',
      'preco unitario',
      'preco medio',
      'cotacao',
      'preco',
    ]);
    const colApplied = findColumnIndex(normalizedHeaders, [
      'valor aplicado',
      'valor investido',
      'custo total',
      'valor de compra',
    ]);
    const colUpdated = findColumnIndex(normalizedHeaders, [
      'valor atualizado',
      'valor bruto',
      'valor liquido',
      'saldo atual',
      'valor total',
      'posicao',
    ]);
    const colRate = findColumnIndex(normalizedHeaders, ['indexador', 'taxa', 'rentabilidade', 'remuneracao']);
    const colMaturity = findColumnIndex(normalizedHeaders, ['vencimento', 'data de vencimento']);

    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row.length === 0) continue;

      const rawProduct = colProduct >= 0 ? String(row[colProduct] ?? '').trim() : '';
      const rawTicker = colTicker >= 0 ? String(row[colTicker] ?? '').trim().toUpperCase() : '';

      if (!rawProduct && !rawTicker) continue;

      const normProd = normalizeText(rawProduct || rawTicker);
      if (
        normProd.startsWith('total') ||
        normProd.startsWith('subtotal') ||
        normProd === 'produto' ||
        normProd === 'ativo'
      ) {
        continue;
      }

      const extracted = extractTickerFromProduct(rawProduct || rawTicker);
      const finalTicker = (rawTicker && rawTicker !== '-' ? rawTicker.replace(/F$/, '') : extracted.ticker) || undefined;
      const finalName = extracted.cleanName || finalTicker || rawProduct;

      const institution =
        colInstitution >= 0 && String(row[colInstitution] ?? '').trim()
          ? String(row[colInstitution]).trim()
          : 'B3 / Corretora';

      const qtyRaw = colQty >= 0 ? parsePtBrNumber(row[colQty]) : 0;
      const unitPriceRaw = colPrice >= 0 ? parsePtBrNumber(row[colPrice]) : 0;
      const appliedRaw = colApplied >= 0 ? parsePtBrNumber(row[colApplied]) : 0;
      const updatedRaw = colUpdated >= 0 ? parsePtBrNumber(row[colUpdated]) : 0;
      const rateRaw = colRate >= 0 ? String(row[colRate] ?? '').trim() : '';
      const maturity = colMaturity >= 0 ? parseDateLabel(row[colMaturity]) : undefined;

      const currentBalance =
        updatedRaw > 0
          ? updatedRaw
          : appliedRaw > 0
            ? appliedRaw
            : qtyRaw > 0 && unitPriceRaw > 0
              ? qtyRaw * unitPriceRaw
              : 0;

      if (currentBalance <= 0) continue;

      const totalInvested = appliedRaw > 0 ? appliedRaw : currentBalance;
      const { macroType, category } = classifyImportedRow(sheetName, finalName, finalTicker);

      const quantity = macroType === 'FIXA' ? (qtyRaw > 0 ? qtyRaw : 1) : qtyRaw > 0 ? qtyRaw : 1;
      const currentPrice = unitPriceRaw > 0 ? unitPriceRaw : quantity > 0 ? currentBalance / quantity : currentBalance;
      const averagePrice = quantity > 0 ? totalInvested / quantity : totalInvested;

      candidates.push({
        id: `b3-imp-${Date.now()}-${rowCounter++}`,
        checked: true,
        macroType,
        category,
        name: finalName,
        ticker: macroType === 'VARIAVEL' ? finalTicker : undefined,
        institution,
        quantity: Number(quantity.toFixed(6)),
        averagePrice: Number(averagePrice.toFixed(2)),
        currentPrice: Number(currentPrice.toFixed(2)),
        totalInvested: Number(totalInvested.toFixed(2)),
        currentBalance: Number(currentBalance.toFixed(2)),
        rateOrYield:
          rateRaw && rateRaw !== '-'
            ? rateRaw
            : category === 'TESOURO_DIRETO'
              ? finalName.toUpperCase().includes('SELIC')
                ? '100% SELIC'
                : finalName.toUpperCase().includes('IPCA')
                  ? 'IPCA + 6,5% a.a.'
                  : 'Prefixado'
              : category === 'CDB_LCI_LCA'
                ? '100% do CDI'
                : undefined,
        dueDate: maturity,
        sourceSheet: sheetName,
      });
    }
  }

  return candidates;
}
