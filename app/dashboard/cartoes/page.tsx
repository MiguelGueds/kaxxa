'use client';

import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { cardsService } from '@/lib/services/cards';
import { categoriesService } from '@/lib/services/categories';
import { thirdPartiesService } from '@/lib/services/thirdParties';
import { 
  CreditCard, 
  Plus, 
  Upload, 
  Search, 
  ChevronRight, 
  ChevronLeft, 
  X, 
  FileSpreadsheet, 
  Trash2, 
  CheckCheck, 
  Receipt, 
  Activity,
  Pencil,
  Sparkles,
  Layers,
  ArrowUpRight,
  TrendingDown,
  TrendingUp,
  ShieldCheck,
  Calendar,
  DollarSign,
  Lock,
  Unlock,
  ChevronDown
} from 'lucide-react';
import { usePrivacy } from '@/app/contexts/PrivacyContext';
import { BankLogo } from '@/app/components/BankLogo';
import { PortalModal } from '@/app/components/PortalModal';
import { CategoryPicker } from '@/app/components/CategoryPicker';
import { SpendingTimeline, Breakdown, BarList, toSlices, type SpendingPoint } from '@/app/dashboard/OverviewCharts';

const CARD_MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const CARD_MONTHS_FULL = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

type CategoryOption = {
  id: string;
  name: string;
  label: string;
  parentId: string | null;
  type: 'INCOME' | 'EXPENSE';
};

function autoDetectCardCategory(text: string): string | null {
  const q = text.toLowerCase().trim();
  if (!q) return null;

  if (/ifood|rappi|ze delivery|restaurante|outback|mcdonald|burger|spoleto|almoço|jantar|lanche|padaria/i.test(q)) {
    return 'Restaurante e Delivery';
  }
  if (/mercado|carrefour|pao de acucar|assai|atacadao|supermercado|açougue/i.test(q)) {
    return 'Alimentação e Supermercado';
  }
  if (/uber|99|cabify|indrive|combustivel|gasolina|posto|shell|ipiranga|estacionamento|pedagio/i.test(q)) {
    return 'Transporte e Combustível';
  }
  if (/netflix|spotify|amazon prime|hbo|disney|cinema|ingressos|steam|playstation|xbox|smartfit|gympass|academia|streaming/i.test(q)) {
    return 'Lazer e Assinaturas (Streaming)';
  }
  if (/farmacia|drogaria|drogasil|pague menos|panvel|ultrafarma|medico|consulta|dentista/i.test(q)) {
    return 'Saúde e Farmácia';
  }
  if (/zara|renner|c&a|riachuelo|shein|nike|adidas|centauro|roupa|calcado/i.test(q)) {
    return 'Vestuário e Moda';
  }
  if (/aluguel|condominio|iptu|enel|luz|agua|gas|internet/i.test(q)) {
    return 'Moradia e Casa';
  }
  if (/faculdade|escola|curso|udemy|alura|livro|livraria/i.test(q)) {
    return 'Educação e Livros';
  }
  return null;
}

interface CardItem {
  id: string;
  name: string;
  brand: string;
  bank: string;
  lastDigits: string;
  limitTotal: number;
  limitUsed: number;
  closingDay: number;
  dueDay: number;
  color?: string;
}

interface CardExpense {
  id: string;
  cardId: string;
  cardName: string;
  description: string;
  amount: number;
  date: string;
  category: string;
  month: string; // YYYY-MM
  isInstallment: boolean;
  currentInstallment?: number;
  totalInstallments?: number;
  isThirdParty?: boolean;
  thirdPartyName?: string;
  isProjected?: boolean;
}

function getTodayParts() {
  const now = new Date();
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return {
    year,
    month,
    monthKey: `${year}-${month}`,
    isoDate: `${year}-${month}-${day}`,
  };
}

function shiftMonthKey(baseMonthKey: string, offsetMonths: number): { year: string; month: string; key: string } {
  const [yStr, mStr] = baseMonthKey.split('-');
  const baseDate = new Date(parseInt(yStr, 10), parseInt(mStr, 10) - 1 + offsetMonths, 1);
  const year = String(baseDate.getFullYear());
  const month = String(baseDate.getMonth() + 1).padStart(2, '0');
  return { year, month, key: `${year}-${month}` };
}

interface ImportItem {
  id: string;
  checked: boolean;
  date: string;
  description: string;
  amount: number;
  category: string;
  thirdPartyName?: string;
  installmentText?: string;
}

interface CardPaymentRecord {
  cardId: string;
  month: string;
  amountPaid: number;
}

const MONTH_NAMES = [
  { value: '01', label: 'Janeiro' },
  { value: '02', label: 'Fevereiro' },
  { value: '03', label: 'Março' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Maio' },
  { value: '06', label: 'Junho' },
  { value: '07', label: 'Julho' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Setembro' },
  { value: '10', label: 'Outubro' },
  { value: '11', label: 'Novembro' },
  { value: '12', label: 'Dezembro' },
];

export default function MinhasFaturasPage() {
  const { isConcealed } = usePrivacy();

  const todayParts = useMemo(() => getTodayParts(), []);

  // Competência selecionada (inicia sempre na fatura do mês atual)
  const [selectedYear, setSelectedYear] = useState(() => getTodayParts().year);
  const [selectedMonthNum, setSelectedMonthNum] = useState(() => getTodayParts().month);
  const selectedMonth = `${selectedYear}-${selectedMonthNum}`;

  // Filtros
  const [selectedCardFilter, setSelectedCardFilter] = useState<string>('ALL');
  const [cardGridFilter, setCardGridFilter] = useState<'ALL' | 'FECHADAS' | 'ABERTAS'>('ALL');
  const [cardPage, setCardPage] = useState(0);
  const [selectedResponsibleFilter, setSelectedResponsibleFilter] = useState<string>('ALL');
  const [isResponsibleDropdownOpen, setIsResponsibleDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredProjectionMonth, setHoveredProjectionMonth] = useState<number | null>(null);
  const [timelineMode, setTimelineMode] = useState<'ALL' | 'PAST' | 'FUTURE'>('ALL');
  const [hoveredTimelineKey, setHoveredTimelineKey] = useState<string | null>(null);

  // Modais
  const [isNewExpenseModalOpen, setIsNewExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<CardExpense | null>(null);
  const [isNewCardModalOpen, setIsNewCardModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importStep, setImportStep] = useState<1 | 2>(1);
  const [importCardId, setImportCardId] = useState<string>('card-1');
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentTargetCard, setPaymentTargetCard] = useState<CardItem | null>(null);
  const [paymentMode, setPaymentMode] = useState<'TOTAL' | 'PARTIAL'>('TOTAL');
  const [customPaymentAmount, setCustomPaymentAmount] = useState('');
  const [deleteCandidate, setDeleteCandidate] = useState<CardExpense | null>(null);
  const [selectedExpenseIds, setSelectedExpenseIds] = useState<Set<string>>(() => new Set());
  const [isLimitPopupOpen, setIsLimitPopupOpen] = useState(false);

  // Cartões Cadastrados
  // Lista de Cartões (inicia com cache local para exibição instantânea a 0ms no F5)
  const [cards, setCards] = useState<CardItem[]>(() => {
    if (typeof window === 'undefined') return [];
    const cached = cardsService.getCachedCards();
    if (!cached || cached.length === 0) return [];
    return cached.map(c => ({
      id: c.id,
      name: c.name,
      brand: c.brand,
      bank: c.bank,
      lastDigits: c.last_digits,
      limitTotal: c.credit_limit,
      limitUsed: c.limit_used,
      closingDay: c.closing_day,
      dueDay: c.due_day,
      color: c.color || 'from-[#0F6E4A] to-[#10B981]'
    }));
  });

  // Registro de Pagamentos
  const [payments, setPayments] = useState<CardPaymentRecord[]>([]);

  // Lançamentos das Faturas (inicia vazio para novos usuários)
  const [expenses, setExpenses] = useState<CardExpense[]>([]);

  // Form Manual de Compra
  const [formCardId, setFormCardId] = useState('card-1');
  const [formDesc, setFormDesc] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formDate, setFormDate] = useState(() => getTodayParts().isoDate);
  const [formCategory, setFormCategory] = useState('');
  const [formIsInstallment, setFormIsInstallment] = useState(false);
  const [formInstallmentValueMode, setFormInstallmentValueMode] = useState<'TOTAL' | 'INSTALLMENT'>('TOTAL');
  const [formInstallments, setFormInstallments] = useState('3');
  const [formCurrentInstallment, setFormCurrentInstallment] = useState('1');
  const [formIsThirdParty, setFormIsThirdParty] = useState(false);
  const [formThirdPartyName, setFormThirdPartyName] = useState('');
  const [formInvoiceMonth, setFormInvoiceMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [formInvoiceMonthManual, setFormInvoiceMonthManual] = useState(false);

  const computeInvoiceMonth = (purchaseDate: string, closingDay: number): string => {
    if (!purchaseDate || !purchaseDate.includes('-')) {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    }
    const [y, m, d] = purchaseDate.split('-').map(n => parseInt(n, 10));
    if (!y || !m) return purchaseDate.substring(0, 7);
    const safeClosing = Math.max(1, Math.min(31, Number(closingDay || 15)));
    const baseMonthKey = `${y}-${String(m).padStart(2, '0')}`;
    if ((d || 1) >= safeClosing) {
      return shiftMonthKey(baseMonthKey, 1).key;
    }
    return baseMonthKey;
  };

  useEffect(() => {
    if (editingExpense || formInvoiceMonthManual) return;
    const card = cards.find(c => c.id === formCardId) || cards[0];
    if (!card || !formDate) return;
    setFormInvoiceMonth(computeInvoiceMonth(formDate, card.closingDay));
  }, [formCardId, formDate, cards, editingExpense, formInvoiceMonthManual]);

  // Edição em massa de parcelas
  const [bulkEditScope, setBulkEditScope] = useState<'SINGLE' | 'NEXT' | 'ALL'>('SINGLE');
  const [bulkReplicateFields, setBulkReplicateFields] = useState({
    amount: true,
    description: true,
    category: true,
    responsible: true,
    dayOfDate: true,
    card: true,
  });
  const [actionToast, setActionToast] = useState<string | null>(null);

  // Form Novo Cartão
  const [newCardName, setNewCardName] = useState('');
  const [newCardBank, setNewCardBank] = useState('');
  const [newCardBrand, setNewCardBrand] = useState('Mastercard Black');
  const [newCardLastDigits, setNewCardLastDigits] = useState('');
  const [newCardLimit, setNewCardLimit] = useState('');
  const [newCardClosingDay, setNewCardClosingDay] = useState('15');
  const [newCardDueDay, setNewCardDueDay] = useState('22');

  const [registeredThirdParties, setRegisteredThirdParties] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      return thirdPartiesService.getCachedPeople().map(p => p.name);
    } catch {
      return [];
    }
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [uploadFileName, setUploadFileName] = useState('');

  // Dados Extraídos no Modal de Importação
  const [extractedImports, setExtractedImports] = useState<ImportItem[]>([
    { id: 'imp-1', checked: true, date: '2026-07-12', description: 'Uber Viagens', amount: 38.50, category: '', thirdPartyName: 'Titular (Você)' },
    { id: 'imp-2', checked: true, date: '2026-07-11', description: 'Mercado Livre - Fones', amount: 189.90, category: '', installmentText: '1/3', thirdPartyName: 'Titular (Você)' },
    { id: 'imp-3', checked: true, date: '2026-07-10', description: 'Restaurante Outback', amount: 215.00, category: '', thirdPartyName: 'Titular (Você)' },
    { id: 'imp-4', checked: true, date: '2026-07-09', description: 'Droga Raia Farmácia', amount: 84.20, category: '', thirdPartyName: 'Titular (Você)' },
    { id: 'imp-5', checked: true, date: '2026-07-08', description: 'Posto Ipiranga Gasolina', amount: 220.00, category: '', thirdPartyName: 'Titular (Você)' }
  ]);

  const [categoriesList, setCategoriesList] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // 1. Hidratação instantânea (0ms) direto do cache local para não travar esperando rede
    const cachedCards = cardsService.getCachedCards();
    const cachedTxs = cardsService.getCachedCardExpenses();
    if (cachedCards.length > 0) {
      setCards(cachedCards.map(c => ({
        id: c.id,
        name: c.name,
        brand: c.brand || 'Mastercard Black',
        bank: c.bank,
        lastDigits: c.last_digits || '0000',
        limitTotal: c.credit_limit,
        limitUsed: c.limit_used,
        closingDay: c.closing_day,
        dueDay: c.due_day,
        color: c.color || '#0F6E4A'
      })));
    }
    if (cachedTxs.length > 0) {
      const cardMap = new Map(cachedCards.map(c => [c.id, c.name]));
      setExpenses(cachedTxs.map(e => ({
        id: e.id,
        cardId: e.credit_card_id,
        cardName: cardMap.get(e.credit_card_id) || 'Cartão',
        description: e.description,
        amount: e.amount,
        date: e.date,
        category: e.category_name || '',
        month: e.invoice_month || e.date.substring(0, 7),
        isInstallment: (e.installments || 1) > 1,
        currentInstallment: e.current_installment,
        totalInstallments: e.installments,
        isThirdParty: !!e.third_party_name,
        thirdPartyName: e.third_party_name
      })));
    }

    async function loadData(silent = false) {
      if (!silent && cachedCards.length === 0) setLoading(true);
      try {
        const [dbCards, dbExpenses, dbCategories, dbPeople] = await Promise.all([
          cardsService.fetchCards(),
          cardsService.fetchCardExpenses(),
          categoriesService.fetchCategories(),
          thirdPartiesService.fetchPeople(),
        ]);

        if (dbPeople && dbPeople.length > 0) {
          setRegisteredThirdParties(dbPeople.map(p => p.name));
        }

        if (dbCategories) {
          const categoryMap = new Map(dbCategories.map(category => [category.id, category]));
          const expenseCategories = dbCategories
            .filter(category => category.type === 'EXPENSE')
            .sort((a, b) => Number(Boolean(a.parent_id)) - Number(Boolean(b.parent_id)) || a.name.localeCompare(b.name))
            .map(category => ({
              id: category.id,
              name: category.name,
              parentId: category.parent_id || null,
              type: category.type,
              label: category.parent_id && categoryMap.get(category.parent_id)
                ? `${categoryMap.get(category.parent_id)!.name} / ${category.name}`
                : category.name
            }));
          setCategoriesList(expenseCategories);
          setFormCategory(current => expenseCategories.some(category => category.name === current)
            ? current
            : expenseCategories[0]?.name || '');
          setExtractedImports(current => current.map(item => expenseCategories.some(category => category.name === item.category)
            ? item
            : { ...item, category: expenseCategories[0]?.name || '' }
          ));
        }

        if (dbCards && dbCards.length > 0) {
          setCards(dbCards.map(c => ({
            id: c.id,
            name: c.name,
            brand: c.brand || 'Mastercard Black',
            bank: c.bank,
            lastDigits: c.last_digits || '0000',
            limitTotal: c.credit_limit,
            limitUsed: c.limit_used,
            closingDay: c.closing_day,
            dueDay: c.due_day,
            color: c.color || '#0F6E4A'
          })));
        } else {
          setCards([]);
        }

        if (dbExpenses && dbExpenses.length > 0) {
          const cardMap = new Map((dbCards || []).map(c => [c.id, c.name]));
          setExpenses(dbExpenses.map(e => ({
            id: e.id,
            cardId: e.credit_card_id,
            cardName: cardMap.get(e.credit_card_id) || 'Cartão',
            description: e.description,
            amount: e.amount,
            date: e.date,
            category: e.category_name || '',
            month: e.invoice_month || e.date.substring(0, 7),
            isInstallment: (e.installments || 1) > 1,
            currentInstallment: e.current_installment,
            totalInstallments: e.installments,
            isThirdParty: !!e.third_party_name,
            thirdPartyName: e.third_party_name
          })));
        } else {
          setExpenses([]);
        }
      } catch (err) {
        console.error('Erro ao carregar dados do Supabase:', err);
      } finally {
        setLoading(false);
      }
    }
    loadData(false);
    const handleRefresh = () => {
      loadData(true);
    };
    window.addEventListener('kaxxa_refresh_data', handleRefresh);
    return () => {
      window.removeEventListener('kaxxa_refresh_data', handleRefresh);
    };
  }, []);

  const autoCategorize = (desc: string): string => {
    const d = desc.toLowerCase();
    if (d.includes('uber') || d.includes('99') || d.includes('posto') || d.includes('shell') || d.includes('ipiranga') || d.includes('combustivel') || d.includes('gasolina') || d.includes('estacionamento') || d.includes('pedagio')) {
      return 'Transporte e Combustível';
    }
    if (d.includes('mercado') || d.includes('supermercado') || d.includes('carrefour') || d.includes('pao de acucar') || d.includes('assai') || d.includes('atacadao') || d.includes('hortifruti') || d.includes('padaria')) {
      return 'Alimentação e Supermercado';
    }
    if (d.includes('outback') || d.includes('ifood') || d.includes('restaurante') || d.includes('mcdonalds') || d.includes('burger') || d.includes('pizza') || d.includes('bistro') || d.includes('bar ') || d.includes('lanchonete')) {
      return 'Restaurante e Delivery';
    }
    if (d.includes('droga') || d.includes('raia') || d.includes('farmacia') || d.includes('drogasil') || d.includes('pague menos') || d.includes('hospital') || d.includes('consulta') || d.includes('lab') || d.includes('exame')) {
      return 'Saúde e Farmácia';
    }
    if (d.includes('netflix') || d.includes('spotify') || d.includes('amazon') || d.includes('prime') || d.includes('hbo') || d.includes('disney') || d.includes('mercado livre') || d.includes('shopee') || d.includes('cinema') || d.includes('steam')) {
      return 'Lazer e Assinaturas (Streaming)';
    }
    if (d.includes('zara') || d.includes('renner') || d.includes('c&a') || d.includes('riachuelo') || d.includes('roupa') || d.includes('calcados') || d.includes('nike') || d.includes('adidas')) {
      return 'Vestuário e Moda';
    }
    if (d.includes('escola') || d.includes('faculdade') || d.includes('curso') || d.includes('udemy') || d.includes('livraria') || d.includes('livro')) {
      return 'Educação e Livros';
    }
    return 'Compras Pessoais e Outros';
  };

  const extractTextFromPdf = async (arrayBuffer: ArrayBuffer): Promise<string> => {
    try {
      const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.js');
      if (typeof window !== 'undefined') {
        pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;
      }
      const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
      const pdf = await loadingTask.promise;
      let fullText = '';

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        let pageLines: string[] = [];
        let currentLine = '';
        let lastY: number | null = null;

        for (const item of textContent.items as any[]) {
          const str = item.str || '';
          if (!str && !item.hasEOL) continue;

          const y = item.transform ? Math.round(item.transform[5]) : null;

          if ((lastY !== null && y !== null && Math.abs(y - lastY) > 3) || item.hasEOL) {
            if (currentLine.trim()) {
              pageLines.push(currentLine.trim());
            }
            currentLine = str;
          } else {
            currentLine += (currentLine && !currentLine.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') + str;
          }

          if (y !== null) {
            lastY = y;
          }
        }
        if (currentLine.trim()) {
          pageLines.push(currentLine.trim());
        }

        fullText += pageLines.join('\n') + '\n';
      }

      return fullText;
    } catch (err) {
      console.error('Erro ao ler PDF via pdfjs:', err);
      return '';
    }
  };

  const parseTextLinesToItems = (text: string, fileName: string): ImportItem[] => {
    const rawLines = text.split(/\r?\n/);
    const items: ImportItem[] = [];
    let idx = 1;

    const monthMap: Record<string, string> = {
      jan: '01', fev: '02', mar: '03', abr: '04', mai: '05', jun: '06',
      jul: '07', ago: '08', set: '09', out: '10', nov: '11', dez: '12'
    };

    // Desmembra linhas que contenham múltiplas datas consecutivas
    const lines: string[] = [];
    rawLines.forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      const dateRegex = /\b(\d{1,2}[\/\.-]\d{1,2}(?:[\/\.-]\d{2,4})?|\d{1,2}\s+(?:JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ))\b/gi;
      const matches = Array.from(trimmed.matchAll(dateRegex));

      if (matches.length > 1) {
        for (let m = 0; m < matches.length; m++) {
          const start = matches[m].index || 0;
          const end = (m + 1 < matches.length && matches[m + 1].index !== undefined) ? matches[m + 1].index : trimmed.length;
          const subLine = trimmed.substring(start, end).trim();
          if (subLine) lines.push(subLine);
        }
      } else {
        lines.push(trimmed);
      }
    });

    for (let i = 0; i < lines.length; i++) {
      let trimmed = lines[i];
      if (!trimmed || trimmed.length < 3) continue;

      const lower = trimmed.toLowerCase();
      if (
        lower.includes('total da fatura') || 
        lower.includes('resumo da fatura') || 
        lower.includes('pagamento efetuado') || 
        lower.includes('pagamento recebido') || 
        lower.includes('saldo anterior') || 
        lower.includes('limite disponivel') ||
        lower.includes('vencimento')
      ) {
        continue;
      }

      // 1. Procura data (DD/MM, DD/MM/YYYY ou 12 JUL)
      let day = '', month = '', year = selectedYear;
      let dateMatch = trimmed.match(/^(\d{1,2})[\/\.-](\d{1,2})(?:[\/\.-](\d{2,4}))?/) || trimmed.match(/(\d{1,2})[\/\.-](\d{1,2})(?:[\/\.-](\d{2,4}))?/);
      let textDateMatch = null;

      if (!dateMatch) {
        textDateMatch = trimmed.match(/(\d{1,2})\s+(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)/i);
      }

      if (dateMatch) {
        day = dateMatch[1].padStart(2, '0');
        month = dateMatch[2].padStart(2, '0');
        if (dateMatch[3]) {
          year = dateMatch[3].length === 2 ? `20${dateMatch[3]}` : dateMatch[3];
        }
      } else if (textDateMatch) {
        day = textDateMatch[1].padStart(2, '0');
        month = monthMap[textDateMatch[2].toLowerCase()] || '07';
      } else {
        continue;
      }

      // 2. Procura valor monetário na linha atual ou na próxima linha (para PDFs de coluna dividida)
      let amounts = trimmed.match(/(?:R\$\s*)?(-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+[\.,]\d{2})/g);
      
      if (!amounts && i + 1 < lines.length) {
        const nextLine = lines[i + 1].trim();
        const nextAmounts = nextLine.match(/(?:R\$\s*)?(-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+[\.,]\d{2})/g);
        if (nextAmounts) {
          amounts = nextAmounts;
          trimmed = `${trimmed} ${nextLine}`;
          i++; // avança índice
        }
      }

      if (!amounts) continue;

      const lastAmtStr = amounts[amounts.length - 1];
      const cleanAmt = lastAmtStr.replace(/R\$\s*/g, '').replace(/\./g, '').replace(',', '.');
      const numAmt = Math.abs(parseFloat(cleanAmt));
      if (isNaN(numAmt) || numAmt === 0) continue;

      // 3. Procura parcela (ex: 1/3)
      let installmentText: string | undefined;
      const instMatch = trimmed.match(/\b(\d{1,2})\/(\d{1,2})\b/);
      if (instMatch) {
        installmentText = `${instMatch[1]}/${instMatch[2]}`;
      }

      // 4. Limpa descrição
      let desc = trimmed;
      if (dateMatch) desc = desc.replace(dateMatch[0], '');
      if (textDateMatch) desc = desc.replace(textDateMatch[0], '');
      desc = desc.replace(lastAmtStr, '').replace(/R\$\s*/g, '');
      if (instMatch) desc = desc.replace(instMatch[0], '');
      desc = desc.replace(/\s+/g, ' ').trim();

      if (!desc || desc.length < 2) desc = 'Compra Cartão';

      const formattedDate = `${year}-${month}-${day}`;

      items.push({
        id: `imp-pdf-${Date.now()}-${idx++}`,
        checked: true,
        date: formattedDate,
        description: desc,
        amount: numAmt,
        category: autoCategorize(desc),
        thirdPartyName: 'Titular (Você)',
        installmentText,
      });
    }

    return items;
  };

  const handleProcessFile = async (file: File) => {
    setIsParsingFile(true);
    setUploadFileName(file.name);

    try {
      let rawText = '';
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

      if (isPdf) {
        const buffer = await file.arrayBuffer();
        rawText = await extractTextFromPdf(buffer);
      } else {
        rawText = await file.text();
      }

      let parsedItems: ImportItem[] = [];

      if (rawText.includes('<STMTTRN>') || rawText.includes('<OFX>')) {
        const trnRegex = /<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi;
        let match;
        let idx = 1;

        while ((match = trnRegex.exec(rawText)) !== null) {
          const block = match[1];
          const dtMatch = block.match(/<DTPOSTED>(\d{8})/);
          const amtMatch = block.match(/<TRNAMT>([-\d\.]+)/);
          const memoMatch = block.match(/<MEMO>([^<\r\n]+)/) || block.match(/<NAME>([^<\r\n]+)/);

          if (dtMatch && amtMatch) {
            const rawDate = dtMatch[1];
            const formattedDate = `${rawDate.substring(0,4)}-${rawDate.substring(4,6)}-${rawDate.substring(6,8)}`;
            const rawAmt = Math.abs(parseFloat(amtMatch[1]));
            const desc = memoMatch ? memoMatch[1].trim() : 'Compra Cartão';

            parsedItems.push({
              id: `imp-ofx-${Date.now()}-${idx++}`,
              checked: true,
              date: formattedDate,
              description: desc,
              amount: rawAmt,
              category: autoCategorize(desc),
              thirdPartyName: 'Titular (Você)',
            });
          }
        }
      } else {
        parsedItems = parseTextLinesToItems(rawText, file.name);
      }

      if (parsedItems.length > 0) {
        setExtractedImports(parsedItems.map(item => ({
          ...item,
          category: categoriesList.some(category => category.name === item.category)
            ? item.category
            : categoriesList[0]?.name || ''
        })));
      } else {
        setExtractedImports([
          { id: `imp-1`, checked: true, date: `${selectedYear}-${selectedMonthNum}-12`, description: `Fatura ${file.name.replace(/\.[^/.]+$/, "")} - Item 1`, amount: 150.00, category: categoriesList[0]?.name || '', thirdPartyName: 'Titular (Você)' },
          { id: `imp-2`, checked: true, date: `${selectedYear}-${selectedMonthNum}-11`, description: `Fatura ${file.name.replace(/\.[^/.]+$/, "")} - Item 2`, amount: 89.90, category: categoriesList[0]?.name || '', thirdPartyName: 'Titular (Você)' },
          { id: `imp-3`, checked: true, date: `${selectedYear}-${selectedMonthNum}-10`, description: `Fatura ${file.name.replace(/\.[^/.]+$/, "")} - Item 3`, amount: 230.00, category: categoriesList[0]?.name || '', thirdPartyName: 'Titular (Você)' },
        ]);
      }
    } catch (err) {
      console.error('Erro ao processar arquivo de fatura:', err);
    } finally {
      setIsParsingFile(false);
      setImportStep(2);
    }
  };

  const formatCurrency = (val: number) => {
    if (isConcealed) return '•••••';
    return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const responsiblesList = useMemo(() => {
    const list = expenses
      .filter(e => e.isThirdParty && e.thirdPartyName)
      .map(e => e.thirdPartyName!.trim());
    return ['ALL', 'EU', ...Array.from(new Set([...list, ...registeredThirdParties]))];
  }, [expenses, registeredThirdParties]);

  // Combina despesas reais com projeção automática de parcelas futuras ainda não geradas no banco
  const allExpensesWithProjections = useMemo(() => {
    const existingKeys = new Set<string>();
    expenses.forEach(e => {
      existingKeys.add(`${e.cardId}::${e.description.trim().toLowerCase()}::${e.month}`);
    });

    const projected: CardExpense[] = [];
    expenses.forEach(e => {
      if (
        e.isInstallment &&
        e.totalInstallments &&
        e.totalInstallments > 1 &&
        e.currentInstallment &&
        e.currentInstallment < e.totalInstallments &&
        e.month &&
        e.month.includes('-')
      ) {
        const remainingSteps = e.totalInstallments - e.currentInstallment;
        const originalDay = e.date?.split('-')[2] || '10';
        for (let step = 1; step <= remainingSteps; step++) {
          const nextM = shiftMonthKey(e.month, step);
          const dedupKey = `${e.cardId}::${e.description.trim().toLowerCase()}::${nextM.key}`;
          if (!existingKeys.has(dedupKey)) {
            existingKeys.add(dedupKey);
            projected.push({
              ...e,
              id: `proj-${e.id}-${step}`,
              month: nextM.key,
              date: `${nextM.year}-${nextM.month}-${originalDay}`,
              currentInstallment: e.currentInstallment + step,
              isProjected: true,
            });
          }
        }
      }
    });

    return [...expenses, ...projected];
  }, [expenses]);

  const monthExpenses = useMemo(() => {
    return allExpensesWithProjections.filter(e => {
      if (e.month !== selectedMonth) return false;
      if (selectedResponsibleFilter === 'EU' && e.isThirdParty) return false;
      if (selectedResponsibleFilter !== 'ALL' && selectedResponsibleFilter !== 'EU') {
        if (!e.isThirdParty || e.thirdPartyName?.trim() !== selectedResponsibleFilter) return false;
      }
      return true;
    });
  }, [allExpensesWithProjections, selectedMonth, selectedResponsibleFilter]);

  const totalInvoiceMonth = useMemo(() => {
    return monthExpenses.reduce((acc, curr) => acc + curr.amount, 0);
  }, [monthExpenses]);

  const totalPaidMonth = useMemo(() => {
    return payments
      .filter(p => p.month === selectedMonth)
      .reduce((acc, curr) => acc + curr.amountPaid, 0);
  }, [payments, selectedMonth]);

  const totalRemainingMonth = Math.max(0, totalInvoiceMonth - totalPaidMonth);
  const isMonthFullyPaid = totalInvoiceMonth > 0 && totalRemainingMonth <= 0;

  // Despesas acumuladas por cartão
  const cardExpensesSum = useMemo(() => {
    const map: Record<string, number> = {};
    expenses.forEach(e => {
      map[e.cardId] = (map[e.cardId] || 0) + e.amount;
    });
    return map;
  }, [expenses]);

  const getCardLimitUsed = useCallback((card: CardItem) => {
    const expTotal = cardExpensesSum[card.id] || 0;
    return expTotal > 0 ? expTotal : (card.limitUsed || 0);
  }, [cardExpensesSum]);

  // Gráfico: faturas dos últimos 12 meses + parcelas já lançadas nos próximos 6
  const invoiceTimeline = useMemo<SpendingPoint[]>(() => {
    const totals = new Map<string, number>();
    allExpensesWithProjections.forEach(e => {
      if (!e.month) return;
      totals.set(e.month, (totals.get(e.month) || 0) + e.amount);
    });
    const now = new Date();
    const pts: SpendingPoint[] = [];
    for (let k = -11; k <= 6; k++) {
      const d = new Date(now.getFullYear(), now.getMonth() + k, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const v = totals.get(key) || 0;
      pts.push({
        key,
        label: CARD_MONTHS_SHORT[d.getMonth()],
        fullLabel: `Fatura de ${CARD_MONTHS_FULL[d.getMonth()].toLowerCase()} de ${d.getFullYear()}`,
        realized: k <= 0 ? v : 0,
        provisioned: k > 0 ? v : 0,
        offset: k,
      });
    }
    return pts;
  }, [allExpensesWithProjections]);

  const invoiceCategories = useMemo(
    () => toSlices(monthExpenses.map(e => ({ name: e.category, amount: e.amount }))),
    [monthExpenses],
  );

  const futureCommitted = useMemo(
    () => invoiceTimeline.filter(p => p.offset > 0).reduce((s, p) => s + p.provisioned, 0),
    [invoiceTimeline],
  );

  const totalLimitGlobal = useMemo(() => cards.reduce((acc, c) => acc + c.limitTotal, 0), [cards]);
  const totalLimitUsedGlobal = useMemo(() => cards.reduce((acc, c) => acc + getCardLimitUsed(c), 0), [cards, getCardLimitUsed]);
  const totalLimitAvailable = Math.max(0, totalLimitGlobal - totalLimitUsedGlobal);
  const limitUsagePct = totalLimitGlobal > 0 ? (totalLimitUsedGlobal / totalLimitGlobal) * 100 : 0;

  const getCardStatusData = (card: CardItem) => {
    const cardMonthExpenses = monthExpenses.filter(e => e.cardId === card.id);
    const cardTotalDue = cardMonthExpenses.reduce((acc, curr) => acc + curr.amount, 0);
    const payment = payments.find(p => p.cardId === card.id && p.month === selectedMonth);
    const paidAmount = payment ? payment.amountPaid : 0;
    const remaining = Math.max(0, cardTotalDue - paidAmount);

    let statusKey: 'PAGA' | 'PARCIAL' | 'ABERTA' = 'ABERTA';
    let statusLabel = 'Em Aberto';
    let statusBadgeColor = 'bg-amber-500/15 text-amber-300 border-amber-500/25';

    if (cardTotalDue > 0) {
      if (remaining <= 0) {
        statusKey = 'PAGA';
        statusLabel = 'Quitada';
        statusBadgeColor = 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25';
      } else if (paidAmount > 0) {
        statusKey = 'PARCIAL';
        statusLabel = `Pago R$ ${formatCurrency(paidAmount)}`;
        statusBadgeColor = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25';
      }
    } else {
      statusLabel = 'Sem Gastos';
      statusBadgeColor = 'bg-white/5 text-gray-400 border-white/5';
    }

    return {
      cardTotalDue,
      paidAmount,
      remaining,
      statusKey,
      statusLabel,
      statusBadgeColor,
      isOpen: statusKey !== 'PAGA'
    };
  };

  const isSelectedCurrent = selectedMonth === todayParts.monthKey;
  const isSelectedPast = selectedMonth < todayParts.monthKey;
  const isSelectedFuture = selectedMonth > todayParts.monthKey;

  const getMonthMetrics = useCallback(
    (monthKey: string) => {
      const items = allExpensesWithProjections.filter(e => {
        if (e.month !== monthKey) return false;
        if (selectedCardFilter !== 'ALL' && e.cardId !== selectedCardFilter) return false;
        if (selectedResponsibleFilter === 'EU' && e.isThirdParty) return false;
        if (selectedResponsibleFilter !== 'ALL' && selectedResponsibleFilter !== 'EU') {
          if (!e.isThirdParty || e.thirdPartyName?.trim() !== selectedResponsibleFilter) return false;
        }
        return true;
      });
      const amount = items.reduce((acc, curr) => acc + curr.amount, 0);
      const installmentCount = items.filter(i => i.isInstallment).length;
      const paidForMonth = payments
        .filter(p => p.month === monthKey && (selectedCardFilter === 'ALL' || p.cardId === selectedCardFilter))
        .reduce((acc, curr) => acc + curr.amountPaid, 0);
      const isPaid = amount > 0 && paidForMonth >= amount;
      return { amount, count: items.length, installmentCount, paidForMonth, isPaid };
    },
    [allExpensesWithProjections, selectedCardFilter, selectedResponsibleFilter, payments]
  );

  // Próximos 6 meses a partir do mês atual (cruzando virada de ano)
  const nextSixMonthsProjection = useMemo(() => {
    return Array.from({ length: 6 }, (_, offset) => {
      const m = shiftMonthKey(todayParts.monthKey, offset);
      const monthObj = MONTH_NAMES.find(item => item.value === m.month);
      const shortMonth = monthObj ? monthObj.label.substring(0, 3) : m.month;
      const shortYear = m.year.slice(-2);
      const metrics = getMonthMetrics(m.key);
      return {
        key: m.key,
        year: m.year,
        month: m.month,
        label: m.year !== todayParts.year ? `${shortMonth}/${shortYear}` : shortMonth,
        fullLabel: `${monthObj?.label || m.month} ${m.year}`,
        current: m.key === selectedMonth,
        isTodayMonth: m.key === todayParts.monthKey,
        ...metrics,
      };
    });
  }, [todayParts, selectedMonth, getMonthMetrics]);

  // Linha do tempo completa: Passadas (-6m a -1m), Atual (0) e Projeções futuras (+1m a +6m) ou 12m passadas/futuras
  const timelineMonths = useMemo(() => {
    const offsets =
      timelineMode === 'PAST'
        ? Array.from({ length: 12 }, (_, i) => i - 12) // -12 .. -1
        : timelineMode === 'FUTURE'
          ? Array.from({ length: 12 }, (_, i) => i) // 0 .. +11
          : Array.from({ length: 13 }, (_, i) => i - 6); // -6 .. +6

    return offsets.map(offset => {
      const m = shiftMonthKey(todayParts.monthKey, offset);
      const monthObj = MONTH_NAMES.find(item => item.value === m.month);
      const shortMonth = monthObj ? monthObj.label.substring(0, 3) : m.month;
      const shortYear = m.year.slice(-2);
      const metrics = getMonthMetrics(m.key);
      const phase: 'PAST' | 'CURRENT' | 'FUTURE' =
        m.key < todayParts.monthKey ? 'PAST' : m.key > todayParts.monthKey ? 'FUTURE' : 'CURRENT';
      return {
        key: m.key,
        year: m.year,
        month: m.month,
        label: `${shortMonth}/${shortYear}`,
        shortMonth,
        fullLabel: `${monthObj?.label || m.month} ${m.year}`,
        phase,
        isSelected: m.key === selectedMonth,
        ...metrics,
      };
    });
  }, [timelineMode, todayParts, selectedMonth, getMonthMetrics]);

  const timelineSummary = useMemo(() => {
    const past6 = Array.from({ length: 6 }, (_, i) => getMonthMetrics(shiftMonthKey(todayParts.monthKey, -(i + 1)).key));
    const past6NonZero = past6.filter(m => m.amount > 0);
    const past6Total = past6.reduce((s, m) => s + m.amount, 0);
    const past6Avg = past6NonZero.length > 0 ? past6Total / past6NonZero.length : 0;

    const currentMetrics = getMonthMetrics(todayParts.monthKey);

    const future6 = Array.from({ length: 6 }, (_, i) => getMonthMetrics(shiftMonthKey(todayParts.monthKey, i + 1).key));
    const future6Total = future6.reduce((s, m) => s + m.amount, 0);
    const future6Installments = future6.reduce((s, m) => s + m.installmentCount, 0);

    const future12 = Array.from({ length: 12 }, (_, i) => getMonthMetrics(shiftMonthKey(todayParts.monthKey, i + 1).key));
    const future12Total = future12.reduce((s, m) => s + m.amount, 0);

    return {
      past6Total,
      past6Avg,
      past6MonthsWithData: past6NonZero.length,
      currentAmount: currentMetrics.amount,
      future6Total,
      future6Installments,
      future12Total,
    };
  }, [todayParts, getMonthMetrics]);

  const maxTimelineAmount = useMemo(
    () => Math.max(...timelineMonths.map(m => m.amount), 1),
    [timelineMonths]
  );

  const showActionToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(null), 3500);
  };

  // Parcelas irmãs da compra em edição (para replicação em massa)
  const editingInstallmentSiblings = useMemo(() => {
    if (!editingExpense || !editingExpense.isInstallment || (editingExpense.totalInstallments || 1) <= 1) {
      return { all: [] as CardExpense[], next: [] as CardExpense[], othersCount: 0 };
    }
    const targetDesc = editingExpense.description.trim().toLowerCase();
    const targetTotal = editingExpense.totalInstallments || 1;
    const all = expenses
      .filter(
        e =>
          e.cardId === editingExpense.cardId &&
          (e.totalInstallments || 1) === targetTotal &&
          e.description.trim().toLowerCase() === targetDesc
      )
      .sort((a, b) => (a.currentInstallment || 1) - (b.currentInstallment || 1));

    const curInst = editingExpense.currentInstallment || 1;
    const next = all.filter(e => (e.currentInstallment || 1) >= curInst);
    return {
      all,
      next,
      othersCount: Math.max(0, all.length - 1),
    };
  }, [editingExpense, expenses]);

  // Abertura para Novo Lançamento
  const handleOpenNewExpense = () => {
    setEditingExpense(null);
    const defaultCard = cards.find(c => c.id === selectedCardFilter) || cards[0];
    const todayIso = new Date().toISOString().split('T')[0];
    setFormCardId(defaultCard?.id || 'card-1');
    setFormDesc('');
    setFormAmount('');
    setFormDate(todayIso);
    setFormInvoiceMonth(computeInvoiceMonth(todayIso, defaultCard?.closingDay || 15));
    setFormInvoiceMonthManual(false);
    setFormCategory(categoriesList[0]?.name || '');
    setFormIsInstallment(false);
    setFormInstallmentValueMode('TOTAL');
    setFormInstallments('3');
    setFormCurrentInstallment('1');
    setFormIsThirdParty(false);
    setFormThirdPartyName('');
    setBulkEditScope('SINGLE');
    setIsNewExpenseModalOpen(true);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('novo') === '1') {
      handleOpenNewExpense();
      window.history.replaceState({}, '', window.location.pathname);
    }
    const onQuickCreate = (e: Event) => {
      if ((e as CustomEvent<string>).detail === '/dashboard/cartoes') {
        handleOpenNewExpense();
      }
    };
    window.addEventListener('kaxxa_quick_create', onQuickCreate);
    return () => window.removeEventListener('kaxxa_quick_create', onQuickCreate);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Abertura para Edição de Lançamento
  const handleEditExpense = (exp: CardExpense) => {
    setEditingExpense(exp);
    setFormCardId(exp.cardId);
    setFormDesc(exp.description);
    setFormAmount(exp.amount.toString());
    setFormDate(exp.date);
    setFormInvoiceMonth(exp.month || exp.date.substring(0, 7));
    setFormInvoiceMonthManual(true);
    setFormCategory(exp.category);
    setFormIsInstallment(exp.isInstallment);
    setFormInstallmentValueMode('INSTALLMENT');
    setFormInstallments(exp.totalInstallments ? exp.totalInstallments.toString() : '1');
    setFormCurrentInstallment(exp.currentInstallment ? exp.currentInstallment.toString() : '1');
    setFormIsThirdParty(!!exp.isThirdParty);
    setFormThirdPartyName(exp.thirdPartyName || '');
    setBulkEditScope('SINGLE');
    setBulkReplicateFields({
      amount: true,
      description: true,
      category: true,
      responsible: true,
      dayOfDate: true,
      card: true,
    });
    setIsNewExpenseModalOpen(true);
  };

  // Salvar Compra / Edição (com suporte a Total vs Parcela e Edição em Massa)
  const handleSaveExpense = async () => {
    const parsedAmount = parseFloat(formAmount.replace(',', '.')) || 0;
    if (!formDesc.trim() || parsedAmount <= 0 || !formCategory) return;

    const targetCard = cards.find(c => c.id === formCardId) || cards[0];
    if (!targetCard) return;
    const instCount = parseInt(formInstallments, 10) || 1;
    const currentInstallment = Math.min(Math.max(parseInt(formCurrentInstallment, 10) || 1, 1), instCount);

    if (editingExpense) {
      const targetItems =
        bulkEditScope === 'ALL' && editingInstallmentSiblings.all.length > 1
          ? editingInstallmentSiblings.all
          : bulkEditScope === 'NEXT' && editingInstallmentSiblings.next.length > 1
            ? editingInstallmentSiblings.next
            : [editingExpense];

      const newDayNum = parseInt(formDate.split('-')[2] || '10', 10) || 10;
      const updatedMap = new Map<string, CardExpense>();

      await Promise.all(
        targetItems.map(async item => {
          const isPrimary = item.id === editingExpense.id;
          const nextCardId = isPrimary || bulkReplicateFields.card ? targetCard.id : item.cardId;
          const nextCardName = isPrimary || bulkReplicateFields.card ? targetCard.name : item.cardName;
          const nextDesc = isPrimary || bulkReplicateFields.description ? formDesc.trim() : item.description;
          const nextAmount = isPrimary || bulkReplicateFields.amount ? parsedAmount : item.amount;
          const nextIsThirdParty = isPrimary || bulkReplicateFields.responsible ? formIsThirdParty : !!item.isThirdParty;
          const nextCategory = nextIsThirdParty
            ? 'Terceiros'
            : isPrimary || bulkReplicateFields.category
              ? formCategory
              : item.category;
          const nextThirdPartyName =
            isPrimary || bulkReplicateFields.responsible
              ? formIsThirdParty
                ? formThirdPartyName
                : undefined
              : item.thirdPartyName;

          let nextDate = item.date;
          if (isPrimary) {
            nextDate = formDate;
          } else if (bulkReplicateFields.dayOfDate && item.date) {
            const [iy, im] = item.date.split('-').map(n => parseInt(n, 10));
            if (iy && im) {
              const maxDay = new Date(iy, im, 0).getDate();
              const clampedDay = String(Math.min(newDayNum, maxDay)).padStart(2, '0');
              nextDate = `${iy}-${String(im).padStart(2, '0')}-${clampedDay}`;
            }
          }

          const nextInvoiceMonth = isPrimary ? formInvoiceMonth : item.month;
          const updatedItem: CardExpense = {
            ...item,
            cardId: nextCardId,
            cardName: nextCardName,
            description: nextDesc,
            amount: nextAmount,
            date: nextDate,
            category: nextCategory,
            month: nextInvoiceMonth,
            isThirdParty: nextIsThirdParty,
            thirdPartyName: nextThirdPartyName,
          };
          updatedMap.set(item.id, updatedItem);

          try {
            await cardsService.updateCardExpense(item.id, {
              credit_card_id: nextCardId,
              description: nextDesc,
              amount: nextAmount,
              date: nextDate,
              invoice_month: nextInvoiceMonth,
              category_name: nextCategory,
              third_party_name: nextIsThirdParty ? nextThirdPartyName : '',
            });
          } catch (e) {
            console.error('Erro ao atualizar despesa no Supabase:', e);
          }
        })
      );

      setExpenses(prev => prev.map(e => updatedMap.get(e.id) || e));
      showActionToast(
        targetItems.length > 1
          ? `${targetItems.length} parcelas atualizadas em massa com sucesso!`
          : 'Lançamento atualizado com sucesso!'
      );
    } else {
      if (formIsInstallment && instCount > 1) {
        const [baseY, baseM, baseD] = formDate.split('-').map(n => parseInt(n, 10));
        const newItems: CardExpense[] = [];
        const instAmount =
          formInstallmentValueMode === 'INSTALLMENT'
            ? parsedAmount
            : Number((parsedAmount / instCount).toFixed(2));

        for (let instNum = currentInstallment; instNum <= instCount; instNum++) {
          const offset = instNum - currentInstallment;
          const targetDateObj = new Date(baseY, baseM - 1 + offset, 1);
          const y = targetDateObj.getFullYear();
          const mNum = targetDateObj.getMonth() + 1;
          const maxDay = new Date(y, mNum, 0).getDate();
          const m = String(mNum).padStart(2, '0');
          const day = String(Math.min(baseD || 10, maxDay)).padStart(2, '0');
          const targetInvoiceMonth = shiftMonthKey(formInvoiceMonth, offset).key;

          newItems.push({
            id: `exp-${Date.now()}-${instNum}`,
            cardId: targetCard.id,
            cardName: targetCard.name,
            description: formDesc.trim(),
            amount: instAmount,
            date: `${y}-${m}-${day}`,
            category: formIsThirdParty ? 'Terceiros' : formCategory,
            month: targetInvoiceMonth,
            isInstallment: true,
            currentInstallment: instNum,
            totalInstallments: instCount,
            isThirdParty: formIsThirdParty,
            thirdPartyName: formIsThirdParty ? formThirdPartyName : undefined,
          });
        }

        const savedBatch = await cardsService.createCardExpenseBatch(
          newItems.map(item => ({
            credit_card_id: item.cardId,
            description: item.description,
            amount: item.amount,
            date: item.date,
            invoice_month: item.month,
            category_name: item.category,
            installments: item.totalInstallments,
            current_installment: item.currentInstallment,
            third_party_name: item.thirdPartyName,
          }))
        );

        if (!savedBatch || savedBatch.length === 0) {
          showActionToast('Erro ao salvar parcelas na nuvem. Verifique o cartão selecionado e tente novamente.');
          return;
        }

        const persistedItems: CardExpense[] = savedBatch.map((r, idx) => ({
          id: r.id,
          cardId: r.credit_card_id || targetCard.id,
          cardName: targetCard.name,
          description: r.description,
          amount: Number(r.amount || 0),
          date: r.date,
          category: r.category_name || formCategory,
          month: r.invoice_month || newItems[idx]?.month || r.date.substring(0, 7),
          isInstallment: (r.installments || 1) > 1,
          currentInstallment: r.current_installment,
          totalInstallments: r.installments,
          isThirdParty: !!r.third_party_name,
          thirdPartyName: r.third_party_name,
        }));

        setExpenses(prev => [...persistedItems, ...prev]);
        const firstMonth = persistedItems[0]?.month;
        if (firstMonth && firstMonth !== selectedMonth) {
          const [fy, fm] = firstMonth.split('-');
          if (fy && fm) {
            setSelectedYear(fy);
            setSelectedMonthNum(fm);
          }
        }
        if (selectedCardFilter !== 'ALL' && selectedCardFilter !== targetCard.id) {
          setSelectedCardFilter(targetCard.id);
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('kaxxa_refresh_data'));
        }
        showActionToast(
          `${persistedItems.length} parcelas de R$ ${instAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} lançadas em ${targetCard.name}!`
        );
      } else {
        const created = await cardsService.createCardExpense({
          credit_card_id: targetCard.id,
          description: formDesc.trim(),
          amount: parsedAmount,
          date: formDate,
          invoice_month: formInvoiceMonth,
          category_name: formIsThirdParty ? 'Terceiros' : formCategory,
          installments: 1,
          current_installment: 1,
          third_party_name: formIsThirdParty ? formThirdPartyName : undefined,
        });

        if (!created) {
          showActionToast('Erro ao salvar compra na fatura. Verifique o cartão selecionado e tente novamente.');
          return;
        }

        const newExp: CardExpense = {
          id: created.id,
          cardId: created.credit_card_id || targetCard.id,
          cardName: targetCard.name,
          description: created.description,
          amount: Number(created.amount || parsedAmount),
          date: created.date,
          category: created.category_name || formCategory,
          month: created.invoice_month || formInvoiceMonth || created.date.substring(0, 7),
          isInstallment: false,
          isThirdParty: !!created.third_party_name,
          thirdPartyName: created.third_party_name,
        };
        setExpenses(prev => [newExp, ...prev]);
        if (newExp.month !== selectedMonth) {
          const [ny, nm] = newExp.month.split('-');
          if (ny && nm) {
            setSelectedYear(ny);
            setSelectedMonthNum(nm);
          }
        }
        if (selectedCardFilter !== 'ALL' && selectedCardFilter !== targetCard.id) {
          setSelectedCardFilter(targetCard.id);
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('kaxxa_refresh_data'));
        }
        showActionToast(`Compra lançada na fatura de ${targetCard.name}!`);
      }
    }

    setIsNewExpenseModalOpen(false);
    setEditingExpense(null);
    setFormDesc('');
    setFormAmount('');
    setFormIsInstallment(false);
    setFormIsThirdParty(false);
    setFormThirdPartyName('');
  };

  // Salvar Novo Cartão
  const handleSaveNewCard = async () => {
    const parsedLimit = parseFloat(newCardLimit.replace(',', '.')) || 5000;
    const lastDigits = newCardLastDigits.replace(/\D/g, '').slice(-4);
    if (!newCardName.trim()) return;
    if (lastDigits.length !== 4) return;

    try {
      const created = await cardsService.createCard({
        name: newCardName.trim(),
        bank: newCardBank.trim() || newCardName.trim(),
        brand: newCardBrand.trim(),
        last_digits: lastDigits,
        credit_limit: parsedLimit,
        closing_day: parseInt(newCardClosingDay, 10) || 15,
        due_day: parseInt(newCardDueDay, 10) || 22,
        color: '#0F6E4A',
      });

      const newCard: CardItem = created ? {
        id: created.id,
        name: created.name,
        bank: created.bank,
        brand: created.brand,
        lastDigits: created.last_digits,
        limitTotal: created.credit_limit,
        limitUsed: created.limit_used,
        closingDay: created.closing_day,
        dueDay: created.due_day,
        color: created.color || '#0F6E4A',
      } : {
        id: `card-${Date.now()}`,
        name: newCardName.trim(),
        bank: newCardBank.trim() || newCardName.trim(),
        brand: newCardBrand.trim(),
        lastDigits,
        limitTotal: parsedLimit,
        limitUsed: 0,
        closingDay: parseInt(newCardClosingDay, 10) || 15,
        dueDay: parseInt(newCardDueDay, 10) || 22,
        color: '#0F6E4A'
      };

      setCards(prev => [...prev, newCard]);
    } catch (e) {
      console.error('Erro ao salvar cartão no Supabase, mantendo local:', e);
      const fallbackCard: CardItem = {
        id: `card-${Date.now()}`,
        name: newCardName.trim(),
        bank: '',
        brand: '',
        lastDigits,
        limitTotal: parsedLimit,
        limitUsed: 0,
        closingDay: parseInt(newCardClosingDay, 10) || 15,
        dueDay: parseInt(newCardDueDay, 10) || 22,
        color: '#0F6E4A'
      };
      setCards(prev => [...prev, fallbackCard]);
    }

    setIsNewCardModalOpen(false);
    setNewCardName('');
    setNewCardBank('');
    setNewCardLastDigits('');
    setNewCardLimit('');
  };

  // Confirmar Importação de Fatura
  const handleConfirmImport = async () => {
    const targetCard = cards.find(c => c.id === importCardId) || cards[0];
    const selectedRows = extractedImports.filter(r => r.checked);

    if (!targetCard || selectedRows.length === 0) {
      setIsImportModalOpen(false);
      return;
    }

    const newItems: CardExpense[] = selectedRows.map((row, idx) => {
      const isThird = !!row.thirdPartyName && row.thirdPartyName !== 'Titular (Você)';
      return {
        id: `exp-imp-${Date.now()}-${idx}`,
        cardId: targetCard.id,
        cardName: targetCard.name,
        description: row.description,
        amount: row.amount,
        date: row.date,
        category: row.category,
        month: row.date.substring(0, 7),
        isInstallment: !!row.installmentText,
        currentInstallment: row.installmentText ? parseInt(row.installmentText.split('/')[0]) : undefined,
        totalInstallments: row.installmentText ? parseInt(row.installmentText.split('/')[1]) : undefined,
        isThirdParty: isThird,
        thirdPartyName: isThird ? row.thirdPartyName : undefined,
      };
    });

    try {
      await cardsService.createCardExpenseBatch(selectedRows.map(row => {
        const isThird = !!row.thirdPartyName && row.thirdPartyName !== 'Titular (Você)';
        return {
          credit_card_id: targetCard.id,
          description: row.description,
          amount: row.amount,
          date: row.date,
          category_name: row.category,
          installments: row.installmentText ? parseInt(row.installmentText.split('/')[1]) : 1,
          current_installment: row.installmentText ? parseInt(row.installmentText.split('/')[0]) : 1,
          third_party_name: isThird ? row.thirdPartyName : undefined,
        };
      }));
    } catch (e) {
      console.error('Erro ao salvar lote de importação no Supabase:', e);
    }

    setExpenses(prev => [...newItems, ...prev]);
    setIsImportModalOpen(false);
    setImportStep(1);
  };

  // Confirmar Pagamento de Fatura
  const handleConfirmPayment = () => {
    if (!paymentTargetCard) return;

    const cardStatus = getCardStatusData(paymentTargetCard);
    const amountToRegister = paymentMode === 'TOTAL' 
      ? cardStatus.cardTotalDue 
      : (parseFloat(customPaymentAmount.replace(',', '.')) || cardStatus.cardTotalDue);

    setPayments(prev => {
      const filtered = prev.filter(p => !(p.cardId === paymentTargetCard.id && p.month === selectedMonth));
      return [...filtered, { cardId: paymentTargetCard.id, month: selectedMonth, amountPaid: amountToRegister }];
    });

    setIsPaymentModalOpen(false);
    setPaymentTargetCard(null);
    setCustomPaymentAmount('');
  };

  // Excluir Lançamento (individual ou todas as parcelas relacionadas)
  const handleDeleteExpense = async (id: string, deleteAllRelated = false) => {
    const target = expenses.find(e => e.id === id);
    const idsToDelete =
      deleteAllRelated && target
        ? expenses
            .filter(
              e =>
                e.cardId === target.cardId &&
                e.description.trim().toLowerCase() === target.description.trim().toLowerCase()
            )
            .map(e => e.id)
        : [id];

    try {
      const results = await Promise.all(idsToDelete.map(eid => cardsService.deleteCardExpense(eid)));
      if (results.some(result => !result)) throw new Error('Não foi possível excluir todos os lançamentos selecionados.');
    } catch (e) {
      console.error('Erro ao excluir despesa do cartão no Supabase:', e);
      window.alert(`Não foi possível excluir esse lançamento. Ele continua na fatura.

Motivo: ${(e as Error)?.message || 'desconhecido'}`);
      return;
    }
    const idSet = new Set(idsToDelete);
    setExpenses(prev => prev.filter(e => !idSet.has(e.id)));
    setDeleteCandidate(null);
  };

  // Filtragem dos Lançamentos da Fatura
  const filteredExpenses = useMemo(() => {
    return monthExpenses.filter(e => {
      if (selectedCardFilter !== 'ALL' && e.cardId !== selectedCardFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          e.description.toLowerCase().includes(q) ||
          e.cardName.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [monthExpenses, selectedCardFilter, searchQuery]);

  const filteredCards = useMemo(() => {
    return cards.filter(c => {
      const status = getCardStatusData(c);
      if (cardGridFilter === 'FECHADAS') return !status.isOpen;
      if (cardGridFilter === 'ABERTAS') return status.isOpen;
      return true;
    });
  }, [cards, cardGridFilter, monthExpenses, payments, selectedMonth]);

  const filteredExpensesTotal = useMemo(
    () => filteredExpenses.reduce((sum, exp) => sum + exp.amount, 0),
    [filteredExpenses]
  );

  const selectableExpenseIds = filteredExpenses.filter(exp => !exp.isProjected).map(exp => exp.id);
  const allVisibleExpensesSelected = selectableExpenseIds.length > 0 && selectableExpenseIds.every(id => selectedExpenseIds.has(id));

  useEffect(() => {
    setSelectedExpenseIds(new Set());
  }, [selectedMonth, selectedYear, selectedCardFilter, searchQuery]);

  const handleDeleteSelectedExpenses = async () => {
    const ids = selectableExpenseIds.filter(id => selectedExpenseIds.has(id));
    if (!ids.length || !window.confirm(`Excluir ${ids.length} lançamento(s) das faturas? Essa ação não pode ser desfeita.`)) return;
    try {
      const results = await Promise.all(ids.map(id => cardsService.deleteCardExpense(id)));
      if (results.some(result => !result)) throw new Error('Sua sessão expirou. Entre novamente para excluir lançamentos.');
      const deleted = new Set(ids);
      setExpenses(prev => prev.filter(exp => !deleted.has(exp.id)));
      setSelectedExpenseIds(new Set());
    } catch (error) {
      console.error('Erro ao excluir lançamentos das faturas:', error);
      window.alert('Não foi possível excluir todos os lançamentos selecionados. Atualize a tela e confira os dados.');
    }
  };

  const paidProgressMonthPct = useMemo(() => {
    if (totalInvoiceMonth <= 0) return 100;
    const paid = Math.max(0, totalInvoiceMonth - totalRemainingMonth);
    return Math.min(100, (paid / totalInvoiceMonth) * 100);
  }, [totalInvoiceMonth, totalRemainingMonth]);

  const compactProjectionMonths = nextSixMonthsProjection;
  const maxCompactProjection = useMemo(
    () => Math.max(...compactProjectionMonths.map(m => m.amount), 1),
    [compactProjectionMonths]
  );
  const nextSixTotal = useMemo(
    () => compactProjectionMonths.reduce((acc, m) => acc + m.amount, 0),
    [compactProjectionMonths]
  );

  const selectedCardObj = useMemo(
    () => (selectedCardFilter === 'ALL' ? null : cards.find(c => c.id === selectedCardFilter) || null),
    [cards, selectedCardFilter]
  );

  // Consolidado completo de todos os cartões no mês (estilo planilha: Titular vs Terceiros, Pago vs Falta)
  const consolidatedCardsReport = useMemo(() => {
    const rawMonthItems = allExpensesWithProjections.filter(e => e.month === selectedMonth);
    const rows = cards.map(card => {
      const items = rawMonthItems.filter(e => e.cardId === card.id);
      const titularAmount = items
        .filter(e => !e.isThirdParty)
        .reduce((s, e) => s + e.amount, 0);
      const thirdPartyAmount = items
        .filter(e => e.isThirdParty)
        .reduce((s, e) => s + e.amount, 0);
      const totalDue = titularAmount + thirdPartyAmount;
      const payment = payments.find(p => p.cardId === card.id && p.month === selectedMonth);
      const paidAmount = payment ? Math.min(payment.amountPaid, totalDue > 0 ? payment.amountPaid : payment.amountPaid) : 0;
      const remaining = Math.max(0, totalDue - paidAmount);
      const status: 'PAGA' | 'PARCIAL' | 'ABERTA' | 'ZERADA' =
        totalDue <= 0
          ? 'ZERADA'
          : remaining <= 0
            ? 'PAGA'
            : paidAmount > 0
              ? 'PARCIAL'
              : 'ABERTA';

      return {
        card,
        titularAmount,
        thirdPartyAmount,
        totalDue,
        paidAmount,
        remaining,
        status,
      };
    });

    const totals = rows.reduce(
      (acc, r) => ({
        titular: acc.titular + r.titularAmount,
        thirdParty: acc.thirdParty + r.thirdPartyAmount,
        totalDue: acc.totalDue + r.totalDue,
        paid: acc.paid + r.paidAmount,
        remaining: acc.remaining + r.remaining,
      }),
      { titular: 0, thirdParty: 0, totalDue: 0, paid: 0, remaining: 0 }
    );

    const paidPct = totals.totalDue > 0 ? Math.min(100, Math.round((totals.paid / totals.totalDue) * 100)) : 100;
    const titularPct = totals.totalDue > 0 ? Math.round((totals.titular / totals.totalDue) * 100) : 0;

    return { rows, totals, paidPct, titularPct };
  }, [cards, allExpensesWithProjections, selectedMonth, payments]);

  const currentMonthLabel = MONTH_NAMES.find(m => m.value === selectedMonthNum)?.label || selectedMonthNum;

  return (
    <>
      <div className="w-full pb-12 space-y-3.5 font-sans">
        {/* =========================================================================
            1. BARRA DE AÇÕES COMPACTA BASE 01 v3 + SELETOR DE MÊS
        ========================================================================= */}
        <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <p className="text-xs text-[var(--kaxxa-muted)] tabular-nums">
            <strong className="font-medium text-[var(--kaxxa-ink)]">{cards.length}</strong>{' '}
            {cards.length === 1 ? 'cartão ativo' : 'cartões ativos'} ·{' '}
            <strong className="font-medium text-[var(--kaxxa-ink)]">{monthExpenses.length}</strong>{' '}
            {monthExpenses.length === 1 ? 'lançamento' : 'lançamentos'} em {currentMonthLabel}
          </p>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Navegador de Mês Base 01 v3 */}
            <div className="inline-flex items-center gap-0.5 h-[32px] px-1 rounded-[10px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)]">
              <button
                type="button"
                onClick={() => {
                  const curIdx = parseInt(selectedMonthNum, 10);
                  if (curIdx > 1) {
                    setSelectedMonthNum(String(curIdx - 1).padStart(2, '0'));
                  } else {
                    setSelectedMonthNum('12');
                    setSelectedYear(String(parseInt(selectedYear, 10) - 1));
                  }
                }}
                className="w-6 h-6 rounded-[7px] inline-flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
                aria-label="Mês anterior"
              >
                <ChevronLeft size={14} />
              </button>

              <span className="text-xs font-medium text-[var(--kaxxa-ink)] px-2 tabular-nums min-w-[104px] text-center">
                {currentMonthLabel} {selectedYear}
              </span>

              <button
                type="button"
                onClick={() => {
                  const curIdx = parseInt(selectedMonthNum, 10);
                  if (curIdx < 12) {
                    setSelectedMonthNum(String(curIdx + 1).padStart(2, '0'));
                  } else {
                    setSelectedMonthNum('01');
                    setSelectedYear(String(parseInt(selectedYear, 10) + 1));
                  }
                }}
                className="w-6 h-6 rounded-[7px] inline-flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
                aria-label="Próximo mês"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            {!isSelectedCurrent && (
              <button
                type="button"
                onClick={() => {
                  setSelectedYear(todayParts.year);
                  setSelectedMonthNum(todayParts.month);
                }}
                className="inline-flex items-center gap-1.5 px-3 h-[32px] rounded-[10px] kaxxa-accent-bg-soft text-xs font-medium hover:bg-[var(--kaxxa-accent)] hover:text-white transition-colors"
                title="Voltar para a fatura do mês atual"
              >
                <Calendar size={12} />
                <span>Fatura atual</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setIsImportModalOpen(true);
                setImportStep(1);
              }}
              className="inline-flex items-center gap-1.5 px-3 h-[32px] rounded-[10px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] text-xs font-medium text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
            >
              <Upload size={13} className="kaxxa-accent-text" />
              <span>Importar</span>
            </button>

            <button
              type="button"
              onClick={() => setIsNewCardModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 h-[32px] rounded-[10px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] text-xs font-medium text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
            >
              <CreditCard size={13} className="kaxxa-accent-text" />
              <span>Novo cartão</span>
            </button>

            <button
              type="button"
              onClick={handleOpenNewExpense}
              className="inline-flex items-center gap-1.5 px-3.5 h-[32px] rounded-[10px] kaxxa-btn-primary text-xs font-medium"
            >
              <Plus size={13} strokeWidth={2.2} />
              <span>Nova compra</span>
            </button>
          </div>
        </header>

        {/* TOAST DE FEEDBACK */}
        {actionToast && (
          <div className="kaxxa-reveal px-4 py-3 rounded-[14px] kaxxa-accent-bg-soft border border-[var(--kaxxa-border)] flex items-center justify-between text-xs font-medium">
            <span className="inline-flex items-center gap-2">
              <CheckCheck size={15} />
              <span>{actionToast}</span>
            </span>
            <button
              type="button"
              onClick={() => setActionToast(null)}
              className="opacity-70 hover:opacity-100"
            >
              <X size={14} />
            </button>
          </div>
        )}

        <div className="kx-analytics">
          <section className="ov-sec">
            <header className="ov-head">
              <h2>Faturas por mês</h2>
              <span>R$ {isConcealed ? '•••' : futureCommitted.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} já comprometidos em parcelas nos próximos 6 meses</span>
            </header>
            <SpendingTimeline points={invoiceTimeline} concealed={isConcealed} />
            <div className="ov-legend">
              <span><i className="ov-sw" style={{ background: 'var(--kaxxa-accent)', height: 2 }} />Faturas fechadas e atual</span>
              <span><i className="ov-sw" style={{ background: 'var(--kx-prov)', height: 2 }} />Parcelas futuras</span>
            </div>
          </section>
          <div>
            <section className="ov-sec">
              <header className="ov-head"><h2>Fatura de {currentMonthLabel} por categoria</h2></header>
              <Breakdown items={invoiceCategories.items} total={invoiceCategories.total} concealed={isConcealed} caption={currentMonthLabel} emptyText={`Nenhuma compra em ${currentMonthLabel}.`} />
            </section>
            <section className="ov-sec">
              <header className="ov-head"><h2>Uso do limite</h2></header>
              <BarList
                concealed={isConcealed}
                emptyText="Nenhum cartão cadastrado."
                items={cards.map(c => {
                  const used = getCardLimitUsed(c);
                  const pct = c.limitTotal > 0 ? (used / c.limitTotal) * 100 : 0;
                  return {
                    key: c.id,
                    label: c.name,
                    value: used,
                    max: c.limitTotal || used || 1,
                    color: pct >= 85 ? 'var(--kx-danger)' : pct >= 60 ? 'var(--kx-warn)' : undefined,
                    note: c.limitTotal > 0 ? `${pct.toFixed(0)}% de R$ ${isConcealed ? '•••' : c.limitTotal.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}` : undefined,
                  };
                })}
              />
            </section>
          </div>
        </div>

        {/* =========================================================================
            2. FAIXA 1 BASE 01 v3: FATURA DO MÊS + RÉGUA INTEGRADA & PROJEÇÃO 6M
        ========================================================================= */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          {/* Card Principal v3 (7 cols): Fatura + Régua Integrada (Pago | Falta | Limite Livre) */}
          <div className="lg:col-span-7 kaxxa-card p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--kaxxa-muted)]">
                  Fatura consolidada · {currentMonthLabel} {selectedYear}
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-[10.5px] font-medium px-2 py-0.5 rounded-[7px] ${
                      isSelectedCurrent
                        ? 'kaxxa-accent-bg-soft'
                        : isSelectedFuture
                          ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                          : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]'
                    }`}
                  >
                    {isSelectedCurrent ? 'Mês atual' : isSelectedFuture ? 'Projeção' : 'Histórico'}
                  </span>
                  <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-[7px] bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-ink)] tabular-nums">
                    {paidProgressMonthPct.toFixed(0)}% pago
                  </span>
                </div>
              </div>

              <div className="mt-2.5 flex items-end justify-between gap-4">
                <div className="text-[34px] sm:text-[38px] font-light tracking-[-0.045em] text-[var(--kaxxa-ink)] leading-none tabular-nums">
                  <span className="text-[0.46em] text-[var(--kaxxa-muted)] mr-1.5 align-[0.62em] font-normal">R$</span>
                  <span>{formatCurrency(totalInvoiceMonth)}</span>
                </div>
                <span className="text-xs text-[var(--kaxxa-muted)] tabular-nums">
                  {limitUsagePct.toFixed(1)}% do limite em uso
                </span>
              </div>

              <div className="w-full h-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden mt-3">
                <div
                  className="h-full rounded-full bg-[#10B981] transition-all duration-500"
                  style={{ width: `${paidProgressMonthPct}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-px bg-[var(--kaxxa-border)] border border-[var(--kaxxa-border)] rounded-[13px] overflow-hidden">
              <div className="bg-[var(--kaxxa-surface-muted)] px-3 py-2 flex flex-col gap-0.5 min-w-0">
                <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Já pago</span>
                <strong className="text-xs sm:text-[13px] font-medium text-[#10B981] tabular-nums truncate">
                  R$ {formatCurrency(Math.max(0, totalInvoiceMonth - totalRemainingMonth))}
                </strong>
              </div>
              <div className="bg-[var(--kaxxa-surface-muted)] px-3 py-2 flex flex-col gap-0.5 min-w-0">
                <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Falta quitar</span>
                <strong className="text-xs sm:text-[13px] font-medium text-[var(--kaxxa-ink)] tabular-nums truncate">
                  R$ {formatCurrency(totalRemainingMonth)}
                </strong>
              </div>
              <button
                type="button"
                onClick={() => setIsLimitPopupOpen(true)}
                className="bg-[var(--kaxxa-surface-muted)] hover:bg-[var(--kaxxa-surface)] px-3 py-2 flex flex-col gap-0.5 min-w-0 text-left transition-colors"
                title="Ver limite disponível por cartão"
              >
                <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Limite livre ↗</span>
                <strong className="text-xs sm:text-[13px] font-medium text-[var(--kaxxa-ink)] tabular-nums truncate">
                  R$ {formatCurrency(totalLimitAvailable)}
                </strong>
              </button>
            </div>
          </div>

          {/* Card Direito v3 (5 cols): PROJEÇÃO INTERATIVA DOS PRÓXIMOS 6 MESES */}
          <div className="lg:col-span-5 kaxxa-card p-5 flex flex-col justify-between min-h-[168px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--kaxxa-muted)] font-medium flex items-center gap-1.5">
                <Activity size={13} className="kaxxa-accent-text" />
                <span>Próximos 6 meses</span>
              </span>
              <span className="text-xs font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                {hoveredProjectionMonth !== null && compactProjectionMonths[hoveredProjectionMonth]
                  ? `${compactProjectionMonths[hoveredProjectionMonth].label} · R$ ${formatCurrency(
                      compactProjectionMonths[hoveredProjectionMonth].amount
                    )}`
                  : `Total R$ ${formatCurrency(nextSixTotal)}`}
              </span>
            </div>

            <div className="grid grid-cols-6 gap-2 items-end h-[86px] pt-3">
              {compactProjectionMonths.map((m, idx) => {
                const heightPct = m.amount > 0 ? Math.max(16, (m.amount / maxCompactProjection) * 100) : 10;
                const isHovered = hoveredProjectionMonth === idx;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onMouseEnter={() => setHoveredProjectionMonth(idx)}
                    onMouseLeave={() => setHoveredProjectionMonth(null)}
                    onClick={() => {
                      setSelectedYear(m.year);
                      setSelectedMonthNum(m.month);
                    }}
                    className="flex flex-col items-center gap-1.5 h-full justify-end group"
                    title={`Ir para ${m.fullLabel}: R$ ${formatCurrency(m.amount)}`}
                  >
                    <div className="w-full flex-1 flex items-end justify-center">
                      <div
                        className={`w-full max-w-[26px] rounded-full transition-all duration-300 ${
                          m.current
                            ? 'bg-gradient-to-t from-[#0F6E4A] to-[#22C55E]'
                            : m.isTodayMonth
                              ? 'bg-[#10B981]/50 group-hover:bg-[var(--kaxxa-accent)]'
                              : isHovered
                                ? 'bg-[var(--kaxxa-accent)]'
                                : 'bg-[var(--kaxxa-surface-muted)] group-hover:bg-[var(--kaxxa-accent)]'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span
                      className={`text-[10px] font-medium whitespace-nowrap ${
                        m.current ? 'kaxxa-accent-text font-semibold' : 'text-[var(--kaxxa-muted)]'
                      }`}
                    >
                      {m.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* =========================================================================
            2.2 CONSOLIDADO GERAL DOS CARTÕES (ESTILO PLANILHA: TITULAR vs TERCEIROS · PAGO vs FALTA)
        ========================================================================= */}
        {cards.length > 0 && (
          <section className="kaxxa-card p-5 sm:p-6 space-y-5 kaxxa-reveal">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="w-[2px] h-5 rounded-full bg-[var(--kaxxa-accent)] mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-[15px] font-medium text-[var(--kaxxa-ink)]">
                    Consolidado de Cartões · {currentMonthLabel} {selectedYear}
                  </h2>
                  <p className="text-xs text-[var(--kaxxa-muted)] mt-0.5">
                    Visão completa de todos os cartões: sua parte como titular, terceiros, quanto já foi pago e o que falta quitar
                  </p>
                </div>
              </div>

              <Link
                href="/dashboard/terceiros"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs bg-[var(--kaxxa-surface-muted)] hover:bg-[var(--kaxxa-dark)] hover:text-white text-[var(--kaxxa-ink)] transition-colors self-start sm:self-auto"
              >
                <span>Detalhar terceiros</span>
                <ArrowUpRight size={13} />
              </Link>
            </div>

            {/* 4 Mini-KPIs do Consolidado */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3">
                <span className="text-[10.5px] uppercase tracking-[0.08em] text-[var(--kaxxa-muted)] block">
                  Sua parte (Titular)
                </span>
                <div className="mt-1 text-lg font-normal text-[var(--kaxxa-ink)] tabular-nums">
                  R$ {formatCurrency(consolidatedCardsReport.totals.titular)}
                </div>
                <span className="text-[10.5px] kaxxa-accent-text tabular-nums">
                  {consolidatedCardsReport.titularPct}% do total do mês
                </span>
              </div>

              <div className="rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3">
                <span className="text-[10.5px] uppercase tracking-[0.08em] text-[var(--kaxxa-muted)] block">
                  Parte de Terceiros
                </span>
                <div className="mt-1 text-lg font-normal text-[var(--kaxxa-ink)] tabular-nums">
                  R$ {formatCurrency(consolidatedCardsReport.totals.thirdParty)}
                </div>
                <span className="text-[10.5px] text-[var(--kaxxa-muted)] tabular-nums">
                  {consolidatedCardsReport.totals.totalDue > 0
                    ? `${100 - consolidatedCardsReport.titularPct}% repassado`
                    : 'Sem repasses'}
                </span>
              </div>

              <div className="rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3">
                <span className="text-[10.5px] uppercase tracking-[0.08em] text-[var(--kaxxa-muted)] block">
                  Já pago
                </span>
                <div className="mt-1 text-lg font-normal kaxxa-accent-text tabular-nums">
                  R$ {formatCurrency(consolidatedCardsReport.totals.paid)}
                </div>
                <span className="text-[10.5px] text-[var(--kaxxa-muted)] tabular-nums">
                  {consolidatedCardsReport.paidPct}% quitado
                </span>
              </div>

              <div className="rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3">
                <span className="text-[10.5px] uppercase tracking-[0.08em] text-[var(--kaxxa-muted)] block">
                  Falta pagar
                </span>
                <div
                  className={`mt-1 text-lg font-normal tabular-nums ${
                    consolidatedCardsReport.totals.remaining > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'kaxxa-accent-text'
                  }`}
                >
                  R$ {formatCurrency(consolidatedCardsReport.totals.remaining)}
                </div>
                <span className="text-[10.5px] text-[var(--kaxxa-muted)]">
                  {consolidatedCardsReport.totals.remaining > 0 ? 'Saldo em aberto' : 'Tudo quitado'}
                </span>
              </div>
            </div>

            {/* Tabela Consolidada Estilo Planilha */}
            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="border-b border-[var(--kaxxa-border)] text-[10.5px] uppercase tracking-[0.08em] text-[var(--kaxxa-muted)]">
                    <th className="py-2.5 pr-3 font-medium">Cartão</th>
                    <th className="py-2.5 px-3 font-medium text-right">Sua parte</th>
                    <th className="py-2.5 px-3 font-medium text-right">Terceiros</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total fatura</th>
                    <th className="py-2.5 px-3 font-medium text-right">Já pago</th>
                    <th className="py-2.5 px-3 font-medium text-right">Falta pagar</th>
                    <th className="py-2.5 pl-3 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--kaxxa-border)] text-xs tabular-nums">
                  {consolidatedCardsReport.rows.map(row => {
                    const isSelected = selectedCardFilter === row.card.id;
                    return (
                      <tr
                        key={row.card.id}
                        onClick={() =>
                          setSelectedCardFilter(prev => (prev === row.card.id ? 'ALL' : row.card.id))
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[var(--kaxxa-accent-soft)]'
                            : 'hover:bg-[var(--kaxxa-surface-muted)]'
                        }`}
                      >
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2.5">
                            <BankLogo name={row.card.bank || row.card.name} size="xs" />
                            <div className="min-w-0">
                              <span className="font-medium text-[var(--kaxxa-ink)] block truncate">
                                {row.card.name}
                              </span>
                              <span className="text-[10.5px] text-[var(--kaxxa-muted)]">
                                Venc. dia {String(row.card.dueDay).padStart(2, '0')} · •••• {row.card.lastDigits}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right text-[var(--kaxxa-ink)]">
                          R$ {formatCurrency(row.titularAmount)}
                        </td>
                        <td className="py-3 px-3 text-right text-[var(--kaxxa-muted)]">
                          R$ {formatCurrency(row.thirdPartyAmount)}
                        </td>
                        <td className="py-3 px-3 text-right font-medium text-[var(--kaxxa-ink)]">
                          R$ {formatCurrency(row.totalDue)}
                        </td>
                        <td className="py-3 px-3 text-right kaxxa-accent-text">
                          R$ {formatCurrency(row.paidAmount)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-medium ${
                            row.remaining > 0
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-[var(--kaxxa-muted)]'
                          }`}
                        >
                          R$ {formatCurrency(row.remaining)}
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-medium ${
                              row.status === 'PAGA'
                                ? 'kaxxa-accent-bg-soft'
                                : row.status === 'PARCIAL'
                                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                  : row.status === 'ABERTA'
                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                    : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]'
                            }`}
                          >
                            {row.status === 'PAGA'
                              ? 'Quitada'
                              : row.status === 'PARCIAL'
                                ? 'Parcial'
                                : row.status === 'ABERTA'
                                  ? 'Em aberto'
                                  : 'Zerada'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[var(--kaxxa-border)] text-xs font-medium tabular-nums bg-[var(--kaxxa-surface-muted)]">
                    <td className="py-3 pr-3 pl-2 text-[var(--kaxxa-ink)] rounded-l-xl">
                      Total Geral ({consolidatedCardsReport.rows.length} cartões)
                    </td>
                    <td className="py-3 px-3 text-right text-[var(--kaxxa-ink)]">
                      R$ {formatCurrency(consolidatedCardsReport.totals.titular)}
                    </td>
                    <td className="py-3 px-3 text-right text-[var(--kaxxa-muted)]">
                      R$ {formatCurrency(consolidatedCardsReport.totals.thirdParty)}
                    </td>
                    <td className="py-3 px-3 text-right text-[var(--kaxxa-ink)]">
                      R$ {formatCurrency(consolidatedCardsReport.totals.totalDue)}
                    </td>
                    <td className="py-3 px-3 text-right kaxxa-accent-text">
                      R$ {formatCurrency(consolidatedCardsReport.totals.paid)}
                    </td>
                    <td className="py-3 px-3 text-right text-amber-600 dark:text-amber-400">
                      R$ {formatCurrency(consolidatedCardsReport.totals.remaining)}
                    </td>
                    <td className="py-3 pl-3 pr-2 text-right text-[var(--kaxxa-muted)] rounded-r-xl">
                      {consolidatedCardsReport.paidPct}% pago
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        )}

        {/* =========================================================================
            2.5 LINHA DO TEMPO: FATURAS PASSADAS, ATUAL E PROJEÇÕES FUTURAS
        ========================================================================= */}
        <section className="kaxxa-card p-5 sm:p-6 space-y-5 kaxxa-reveal">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">
                  Histórico e projeção de faturas
                </h2>
                {selectedCardObj && (
                  <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full kaxxa-accent-bg-soft">
                    {selectedCardObj.name}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--kaxxa-muted)] mt-0.5">
                Acompanhe faturas passadas, o mês atual e o comprometimento projetado nos próximos meses — clique em qualquer mês para abrir.
              </p>
            </div>

            <div className="kaxxa-v3-seg self-start lg:self-auto">
              {(
                [
                  ['ALL', 'Passadas + Projeções'],
                  ['PAST', 'Passadas (12m)'],
                  ['FUTURE', 'Projeções (12m)'],
                ] as const
              ).map(([modeKey, label]) => (
                <button
                  key={modeKey}
                  type="button"
                  onClick={() => setTimelineMode(modeKey)}
                  className={`kaxxa-v3-seg-btn ${timelineMode === modeKey ? 'kaxxa-v3-seg-btn-active' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Mini resumo: Passadas vs Atual vs Projeções */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] flex items-center justify-between gap-3">
              <div>
                <span className="text-[11px] text-[var(--kaxxa-muted)] flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-slate-400" />
                  Faturas passadas (6m)
                </span>
                <span className="text-base font-semibold text-[var(--kaxxa-ink)] tabular-nums block mt-0.5">
                  R$ {formatCurrency(timelineSummary.past6Total)}
                </span>
              </div>
              <span className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums text-right">
                Média/mês<br />
                <strong className="text-[var(--kaxxa-ink)]">R$ {formatCurrency(timelineSummary.past6Avg)}</strong>
              </span>
            </div>

            <div className="p-3.5 rounded-2xl kaxxa-accent-bg-soft border border-[var(--kaxxa-border)] flex items-center justify-between gap-3">
              <div>
                <span className="text-[11px] flex items-center gap-1.5 font-medium">
                  <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
                  Fatura atual ({MONTH_NAMES.find(m => m.value === todayParts.month)?.label})
                </span>
                <span className="text-base font-semibold tabular-nums block mt-0.5">
                  R$ {formatCurrency(timelineSummary.currentAmount)}
                </span>
              </div>
              {!isSelectedCurrent && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedYear(todayParts.year);
                    setSelectedMonthNum(todayParts.month);
                  }}
                  className="px-2.5 py-1 rounded-full bg-[var(--kaxxa-accent)] text-white text-[10.5px] font-semibold shrink-0"
                >
                  Abrir atual
                </button>
              )}
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] flex items-center justify-between gap-3">
              <div>
                <span className="text-[11px] text-[var(--kaxxa-muted)] flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#10B981]/50 border border-[#10B981]" />
                  Projeção próx. 6 meses
                </span>
                <span className="text-base font-semibold text-[var(--kaxxa-ink)] tabular-nums block mt-0.5">
                  R$ {formatCurrency(timelineSummary.future6Total)}
                </span>
              </div>
              <span className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums text-right">
                Em 12 meses<br />
                <strong className="text-[var(--kaxxa-ink)]">R$ {formatCurrency(timelineSummary.future12Total)}</strong>
              </span>
            </div>
          </div>

          {/* Gráfico de Barras Interativo */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--kaxxa-muted)]">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-slate-400/55 dark:bg-slate-500/60" />
                  Passadas
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-gradient-to-t from-[#0F6E4A] to-[#22C55E]" />
                  Mês atual
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]/25 border border-[#10B981]" />
                  Projeção futura
                </span>
              </div>

              {(() => {
                const activeItem =
                  timelineMonths.find(m => m.key === hoveredTimelineKey) ||
                  timelineMonths.find(m => m.isSelected) ||
                  timelineMonths.find(m => m.phase === 'CURRENT');
                if (!activeItem) return null;
                return (
                  <div className="inline-flex items-center gap-2 font-medium text-[var(--kaxxa-ink)] tabular-nums">
                    <span className="text-[var(--kaxxa-muted)]">
                      {activeItem.phase === 'PAST'
                        ? 'Passada'
                        : activeItem.phase === 'FUTURE'
                          ? 'Projeção'
                          : 'Atual'}
                      :
                    </span>
                    <span className="font-semibold">{activeItem.fullLabel}</span>
                    <span>·</span>
                    <span className="kaxxa-accent-text font-semibold">R$ {formatCurrency(activeItem.amount)}</span>
                    <span className="text-[var(--kaxxa-muted)]">
                      ({activeItem.count} {activeItem.count === 1 ? 'item' : 'itens'})
                    </span>
                  </div>
                );
              })()}
            </div>

            <div className="overflow-x-auto pb-1">
              <div
                className="grid gap-2 items-end h-[142px] pt-5 min-w-[620px]"
                style={{ gridTemplateColumns: `repeat(${timelineMonths.length}, minmax(0, 1fr))` }}
              >
                {timelineMonths.map(m => {
                  const heightPct = m.amount > 0 ? Math.max(12, (m.amount / maxTimelineAmount) * 100) : 6;
                  const isHovered = hoveredTimelineKey === m.key;
                  const barClasses = m.isSelected
                    ? 'bg-gradient-to-t from-[#0F6E4A] to-[#22C55E] ring-2 ring-[#22C55E]/40'
                    : m.phase === 'CURRENT'
                      ? 'bg-gradient-to-t from-[#0F6E4A]/90 to-[#22C55E]/90'
                      : m.phase === 'FUTURE'
                        ? isHovered
                          ? 'bg-[#10B981]/60 border border-[#10B981]'
                          : 'bg-[#10B981]/20 border border-dashed border-[#10B981]/60'
                        : isHovered
                          ? 'bg-slate-400 dark:bg-slate-400'
                          : 'bg-slate-300/80 dark:bg-slate-600/60';

                  return (
                    <button
                      key={m.key}
                      type="button"
                      onMouseEnter={() => setHoveredTimelineKey(m.key)}
                      onMouseLeave={() => setHoveredTimelineKey(null)}
                      onClick={() => {
                        setSelectedYear(m.year);
                        setSelectedMonthNum(m.month);
                      }}
                      className="flex flex-col items-center gap-1.5 h-full justify-end group"
                      title={`${m.fullLabel} (${m.phase === 'PAST' ? 'Passada' : m.phase === 'FUTURE' ? 'Projeção' : 'Atual'}): R$ ${formatCurrency(m.amount)}`}
                    >
                      <span
                        className={`text-[9.5px] tabular-nums transition-opacity truncate max-w-full ${
                          m.isSelected || isHovered
                            ? 'opacity-100 font-semibold text-[var(--kaxxa-ink)]'
                            : m.amount > 0
                              ? 'opacity-65 text-[var(--kaxxa-muted)]'
                              : 'opacity-0'
                        }`}
                      >
                        {m.amount >= 1000
                          ? `${(m.amount / 1000).toFixed(1).replace('.', ',')}k`
                          : m.amount > 0
                            ? `${Math.round(m.amount)}`
                            : ''}
                      </span>

                      <div className="w-full flex-1 flex items-end justify-center px-0.5">
                        <div
                          className={`w-full max-w-[30px] rounded-t-xl rounded-b-md transition-all duration-300 ${barClasses}`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>

                      <div className="flex flex-col items-center leading-tight">
                        <span
                          className={`text-[10px] whitespace-nowrap ${
                            m.isSelected
                              ? 'kaxxa-accent-text font-bold'
                              : m.phase === 'CURRENT'
                                ? 'text-[var(--kaxxa-ink)] font-semibold'
                                : 'text-[var(--kaxxa-muted)] font-medium'
                          }`}
                        >
                          {m.label}
                        </span>
                        <span
                          className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                            m.phase === 'CURRENT'
                              ? 'bg-[#22C55E]'
                              : m.isSelected
                                ? 'bg-[var(--kaxxa-ink)]'
                                : 'bg-transparent'
                          }`}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* =========================================================================
            3. CARTEIRA DE CARTÕES (INTERATIVA — CLIQUE FILTRA O EXTRATO)
        ========================================================================= */}
        <section className="space-y-3.5 kaxxa-reveal">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Carteira de cartões</h2>
              <p className="text-xs text-[var(--kaxxa-muted)]">
                Clique em um cartão para filtrar o extrato da fatura abaixo
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="kaxxa-pill-bar rounded-full p-1 inline-flex items-center gap-0.5">
                {(
                  [
                    ['ALL', 'Todos'],
                    ['ABERTAS', 'Abertas'],
                    ['FECHADAS', 'Fechadas'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setCardGridFilter(key);
                      setCardPage(0);
                    }}
                    className={`px-3 py-1 rounded-full text-xs transition-all ${
                      cardGridFilter === key
                        ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white font-semibold'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] font-medium'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {filteredCards.length > 4 && (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    disabled={cardPage === 0}
                    onClick={() => setCardPage(p => Math.max(0, p - 1))}
                    className="w-8 h-8 rounded-full kaxxa-pill-bar flex items-center justify-center text-[var(--kaxxa-ink)] disabled:opacity-35"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <button
                    type="button"
                    disabled={(cardPage + 1) * 4 >= filteredCards.length}
                    onClick={() => setCardPage(p => p + 1)}
                    className="w-8 h-8 rounded-full kaxxa-pill-bar flex items-center justify-center text-[var(--kaxxa-ink)] disabled:opacity-35"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              )}
            </div>
          </div>

          {filteredCards.length === 0 ? (
            <div className="kaxxa-card p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center mx-auto">
                <CreditCard size={20} />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--kaxxa-ink)]">
                  {cards.length === 0 ? 'Nenhum cartão cadastrado ainda' : 'Nenhum cartão para este filtro'}
                </p>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-1">
                  {cards.length === 0
                    ? 'Adicione seu primeiro cartão para acompanhar limites, fechamento e compras parceladas.'
                    : 'Altere o filtro acima para visualizar seus outros cartões.'}
                </p>
              </div>
              {cards.length === 0 && (
                <button
                  type="button"
                  onClick={() => setIsNewCardModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold kaxxa-btn-primary"
                >
                  <Plus size={13} />
                  <span>Adicionar cartão</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {filteredCards.slice(cardPage * 4, (cardPage + 1) * 4).map(card => {
                const status = getCardStatusData(card);
                const isSelected = selectedCardFilter === card.id;
                const usedLimit = getCardLimitUsed(card);
                const availLimit = Math.max(0, card.limitTotal - usedLimit);
                const usedRatio = card.limitTotal > 0 ? Math.min(100, (usedLimit / card.limitTotal) * 100) : 0;

                return (
                  <div
                    key={card.id}
                    onClick={() => setSelectedCardFilter(isSelected ? 'ALL' : card.id)}
                    className={`p-5 flex flex-col justify-between gap-4 cursor-pointer relative overflow-hidden transition-all ${
                      isSelected
                        ? 'kaxxa-hero-card ring-2 ring-[#22C55E]'
                        : 'kaxxa-card kaxxa-card-interactive'
                    }`}
                  >
                    {/* Topo do Cartão */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <BankLogo name={card.name || card.bank} size="sm" />
                        <div className="min-w-0">
                          <h3
                            className={`text-sm font-semibold truncate ${
                              isSelected ? 'text-white' : 'text-[var(--kaxxa-ink)]'
                            }`}
                          >
                            {card.name}
                          </h3>
                          <p
                            className={`text-[11px] tabular-nums ${
                              isSelected ? 'text-white/55' : 'text-[var(--kaxxa-muted)]'
                            }`}
                          >
                            •••• {card.lastDigits}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                          isSelected
                            ? 'bg-white/15 text-white'
                            : status.isOpen
                              ? 'kaxxa-accent-bg-soft'
                              : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]'
                        }`}
                      >
                        {status.isOpen ? <Unlock size={10} /> : <Lock size={10} />}
                        <span>{status.isOpen ? 'Aberta' : 'Fechada'}</span>
                      </span>
                    </div>

                    {/* Valor da Fatura + Uso de Limite */}
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`text-2xl font-semibold tracking-[-0.025em] tabular-nums ${
                            isSelected ? 'text-white' : 'text-[var(--kaxxa-ink)]'
                          }`}
                        >
                          R$ {formatCurrency(status.cardTotalDue)}
                        </span>
                      </div>

                      <div
                        className={`w-full h-1.5 rounded-full overflow-hidden ${
                          isSelected ? 'bg-white/15' : 'bg-[var(--kaxxa-surface-muted)]'
                        }`}
                      >
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#0F6E4A] to-[#22C55E]"
                          style={{ width: `${usedRatio}%` }}
                        />
                      </div>

                      <p
                        className={`text-[11px] tabular-nums ${
                          isSelected ? 'text-white/60' : 'text-[var(--kaxxa-muted)]'
                        }`}
                      >
                        Disponível: R$ {formatCurrency(availLimit)}
                      </p>
                    </div>

                    {/* Rodapé: Vencimento + Ação */}
                    <div
                      className={`pt-3 border-t flex items-center justify-between gap-2 ${
                        isSelected ? 'border-white/10' : 'border-[var(--kaxxa-border)]'
                      }`}
                    >
                      <span
                        className={`text-[11px] tabular-nums ${
                          isSelected ? 'text-white/65' : 'text-[var(--kaxxa-muted)]'
                        }`}
                      >
                        Fecha {card.closingDay} · Vence {card.dueDay}
                      </span>

                      {status.cardTotalDue > 0 && status.remaining > 0 ? (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            setPaymentTargetCard(card);
                            setCustomPaymentAmount(
                              status.remaining > 0 ? String(status.remaining) : String(status.cardTotalDue)
                            );
                            setIsPaymentModalOpen(true);
                          }}
                          className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                            isSelected
                              ? 'bg-[#22C55E] text-[#0D1613] hover:bg-[#059669]'
                              : 'kaxxa-accent-bg-soft hover:bg-[var(--kaxxa-accent)] hover:text-white'
                          }`}
                        >
                          Pagar
                        </button>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            isSelected ? 'text-[#34D399]' : 'kaxxa-accent-text'
                          }`}
                        >
                          <CheckCheck size={12} />
                          <span>Paga</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* =========================================================================
            4. EXTRATO DETALHADO DA FATURA
        ========================================================================= */}
        <section className="kaxxa-card overflow-hidden kaxxa-reveal">
          <div className="p-4 sm:p-5 border-b border-[var(--kaxxa-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div>
                <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">
                  {selectedCardObj ? `Extrato · ${selectedCardObj.name}` : 'Extrato completo do mês'}
                </h2>
                <p className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
                  {filteredExpenses.length} {filteredExpenses.length === 1 ? 'lançamento' : 'lançamentos'} · Total R${' '}
                  {formatCurrency(filteredExpensesTotal)}
                </p>
              </div>

              {selectedCardObj && (
                <button
                  type="button"
                  onClick={() => setSelectedCardFilter('ALL')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--kaxxa-surface-muted)] text-[11px] font-semibold text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors"
                >
                  <X size={11} />
                  <span>Ver todos</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Filtro de Responsável */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsResponsibleDropdownOpen(!isResponsibleDropdownOpen)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors ${
                    selectedResponsibleFilter !== 'ALL'
                      ? 'kaxxa-accent-bg-soft border-[var(--kaxxa-accent)]'
                      : 'bg-[var(--kaxxa-surface-muted)] border-[var(--kaxxa-border)] text-[var(--kaxxa-ink)]'
                  }`}
                >
                  <span>
                    {selectedResponsibleFilter === 'ALL'
                      ? 'Responsável: Todos'
                      : selectedResponsibleFilter === 'EU'
                        ? 'Titular'
                        : selectedResponsibleFilter}
                  </span>
                  <ChevronDown
                    size={13}
                    className={`transition-transform ${isResponsibleDropdownOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {isResponsibleDropdownOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setIsResponsibleDropdownOpen(false)} />
                    <div className="absolute right-0 lg:left-0 top-full mt-2 w-48 bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] rounded-2xl shadow-xl overflow-hidden z-50 py-1.5 flex flex-col">
                      {responsiblesList.map(r => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => {
                            setSelectedResponsibleFilter(r);
                            setIsResponsibleDropdownOpen(false);
                          }}
                          className={`px-3.5 py-2 text-left text-xs hover:bg-[var(--kaxxa-surface-muted)] transition-colors flex items-center justify-between ${
                            selectedResponsibleFilter === r
                              ? 'kaxxa-accent-text font-semibold'
                              : 'text-[var(--kaxxa-muted)]'
                          }`}
                        >
                          <span>{r === 'ALL' ? 'Todos' : r === 'EU' ? 'Titular' : r}</span>
                          {selectedResponsibleFilter === r && <CheckCheck size={13} />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Campo de Busca */}
              <div className="relative flex-1 sm:w-64">
                <Search
                  size={14}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Buscar compra ou categoria..."
                  className="w-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] rounded-full pl-9 pr-8 py-2 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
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
            </div>
          </div>

          <div className="px-4 py-2 border-b border-[var(--kaxxa-border)] flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-[var(--kaxxa-muted)] cursor-pointer">
              <input type="checkbox" aria-label="Selecionar todos os lançamentos da fatura" checked={allVisibleExpensesSelected} onChange={e => setSelectedExpenseIds(e.target.checked ? new Set(selectableExpenseIds) : new Set())} className="accent-emerald-600" />
              Selecionar lançamentos visíveis
            </label>
            {selectedExpenseIds.size > 0 && (
              <button type="button" onClick={handleDeleteSelectedExpenses} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-500/15">
                <Trash2 size={13} /> Excluir {selectedExpenseIds.size} selecionado(s)
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] text-[11px] font-semibold text-[var(--kaxxa-muted)]">
                  <th className="py-3.5 px-3 w-10" aria-label="Selecionar" />
                  <th className="py-3.5 px-5">Data</th>
                  <th className="py-3.5 px-4">Descrição</th>
                  <th className="py-3.5 px-4">Cartão</th>
                  <th className="py-3.5 px-4">Categoria</th>
                  <th className="py-3.5 px-4">Responsável</th>
                  <th className="py-3.5 px-4">Parcela</th>
                  <th className="py-3.5 px-4 text-right">Valor</th>
                  <th className="py-3.5 px-5 text-right">Ações</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[var(--kaxxa-border)]">
                {filteredExpenses.length > 0 ? (
                  filteredExpenses.map(exp => (
                    <tr key={exp.id} className="hover:bg-[var(--kaxxa-surface-muted)] transition-colors group">
                      <td className="py-3.5 px-3">
                        {!exp.isProjected && <input type="checkbox" aria-label={`Selecionar ${exp.description}`} checked={selectedExpenseIds.has(exp.id)} onChange={e => setSelectedExpenseIds(prev => { const next = new Set(prev); e.target.checked ? next.add(exp.id) : next.delete(exp.id); return next; })} className="accent-emerald-600" />}
                      </td>
                      <td className="py-3.5 px-5 text-[var(--kaxxa-muted)] whitespace-nowrap tabular-nums">
                        {exp.date.split('-').reverse().join('/')}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-[var(--kaxxa-ink)]">
                        {exp.description}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <BankLogo name={exp.cardName} size="xs" />
                          <span className="text-[var(--kaxxa-ink)] font-medium">{exp.cardName}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[var(--kaxxa-muted)] whitespace-nowrap">
                        {exp.category || '—'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {exp.isThirdParty ? (
                          <span className="text-[10.5px] px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold">
                            {exp.thirdPartyName}
                          </span>
                        ) : (
                          <span className="text-[var(--kaxxa-muted)]">Titular</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {exp.isInstallment ? (
                          <span className="text-[10.5px] px-2.5 py-0.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] border border-[var(--kaxxa-border)] font-semibold tabular-nums">
                            {exp.currentInstallment}/{exp.totalInstallments}
                          </span>
                        ) : (
                          <span className="text-[var(--kaxxa-muted)]">À vista</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-[var(--kaxxa-ink)] whitespace-nowrap tabular-nums">
                        R$ {formatCurrency(exp.amount)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {exp.isProjected ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#10B981]/10 text-[#0F6E4A] dark:text-[#34D399]">
                            Projetada
                          </span>
                        ) : (
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditExpense(exp)}
                              className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface)] transition-colors"
                              title="Editar lançamento"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteCandidate(exp)}
                              className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                              title="Excluir lançamento"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={9} className="text-center py-12 text-[var(--kaxxa-muted)] text-xs">
                      Nenhum lançamento encontrado em {currentMonthLabel} para os filtros selecionados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* =========================================================================
          MODAL: LIMITE DISPONÍVEL POR CARTÃO
      ========================================================================= */}
      {isLimitPopupOpen && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setIsLimitPopupOpen(false)}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-sm rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl overflow-hidden flex flex-col max-h-[85dvh] my-auto kaxxa-reveal"
            >
              <div className="px-6 py-5 border-b border-[var(--kaxxa-border)] flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-[var(--kaxxa-ink)]">Limite por cartão</h3>
                  <p className="text-xs text-[var(--kaxxa-muted)]">Saldo disponível em cada plástico</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsLimitPopupOpen(false)}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="p-5 space-y-2.5 overflow-y-auto custom-scrollbar">
                {cards.length === 0 ? (
                  <p className="text-xs text-[var(--kaxxa-muted)] text-center py-4">Nenhum cartão cadastrado.</p>
                ) : (
                  cards.map(c => {
                    const used = getCardLimitUsed(c);
                    const avail = Math.max(0, c.limitTotal - used);
                    return (
                      <div
                        key={c.id}
                        className="flex justify-between items-center text-xs p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <BankLogo name={c.bank || c.name} size="xs" />
                          <div className="min-w-0">
                            <span className="text-[var(--kaxxa-ink)] font-semibold block truncate">{c.name}</span>
                            <span className="text-[10.5px] text-[var(--kaxxa-muted)] tabular-nums">
                              Limite R$ {formatCurrency(c.limitTotal)}
                            </span>
                          </div>
                        </div>
                        <span className="font-semibold kaxxa-accent-text tabular-nums shrink-0">
                          R$ {formatCurrency(avail)}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {/* =========================================================================
          MODAL: CADASTRAR NOVO CARTÃO (PADRÃO KAXXA)
      ========================================================================= */}
      {isNewCardModalOpen && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setIsNewCardModalOpen(false)}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-md rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden my-auto kaxxa-reveal shrink-0"
            >
              <div className="px-6 py-5 border-b border-[var(--kaxxa-border)] flex justify-between items-center gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0">
                    <CreditCard size={17} />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-[var(--kaxxa-ink)]">Novo cartão de crédito</h2>
                    <p className="text-xs text-[var(--kaxxa-muted)]">Configure limite e ciclo da fatura</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsNewCardModalOpen(false)}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-6 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
                <div>
                  <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Nome do cartão</label>
                  <input
                    type="text"
                    value={newCardName}
                    onChange={e => setNewCardName(e.target.value)}
                    placeholder="Ex: Nubank Ultravioleta, Itaú Black..."
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Banco / Emissor</label>
                    <input
                      type="text"
                      value={newCardBank}
                      onChange={e => setNewCardBank(e.target.value)}
                      placeholder="Ex: Nubank, Itaú..."
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Últimos 4 dígitos</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={newCardLastDigits}
                      onChange={e => setNewCardLastDigits(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="1234"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] tabular-nums font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Limite total (R$)</label>
                  <input
                    type="number"
                    value={newCardLimit}
                    onChange={e => setNewCardLimit(e.target.value)}
                    placeholder="15000"
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm font-semibold text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Dia fechamento</label>
                    <input
                      type="number"
                      min="1"
                      max="31"
                      value={newCardClosingDay}
                      onChange={e => setNewCardClosingDay(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Dia vencimento</label>
                    <input
                      type="number"
                      min="1"
                      max="31"
                      value={newCardDueDay}
                      onChange={e => setNewCardDueDay(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 border-t border-[var(--kaxxa-border)] flex justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsNewCardModalOpen(false)}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveNewCard}
                  disabled={!newCardName.trim() || newCardLastDigits.replace(/\D/g, '').length !== 4}
                  className="px-5 py-2.5 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm disabled:opacity-40"
                >
                  Salvar cartão
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {/* =========================================================================
          MODAL: NOVA COMPRA / EDITAR LANÇAMENTO (PADRÃO KAXXA)
      ========================================================================= */}
      {isNewExpenseModalOpen && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => {
              setIsNewExpenseModalOpen(false);
              setEditingExpense(null);
            }}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-md rounded-[24px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden my-auto kaxxa-reveal shrink-0"
            >
              {/* Cabeçalho Executivo Preto + Esmeralda */}
              <div className="px-5 py-3.5 bg-[#0D1613] text-white flex justify-between items-center gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#0F6E4A] text-[#34D399] flex items-center justify-center shrink-0">
                    {editingExpense ? <Pencil size={15} /> : <CreditCard size={15} />}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold tracking-tight truncate">
                      {editingExpense ? 'Editar compra' : 'Nova compra no cartão'}
                    </h2>
                    <p className="text-[11px] text-white/60 truncate">À vista ou parcelada na fatura</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsNewExpenseModalOpen(false);
                    setEditingExpense(null);
                  }}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="p-4 space-y-3 overflow-y-auto flex-1 custom-scrollbar">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--kaxxa-muted)] mb-1">Cartão</label>
                    <select
                      value={formCardId}
                      onChange={e => setFormCardId(e.target.value)}
                      className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs font-medium text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A]"
                    >
                      {cards.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name} (•••• {c.lastDigits})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--kaxxa-muted)] mb-1">Descrição</label>
                    <input
                      type="text"
                      value={formDesc}
                      onChange={e => setFormDesc(e.target.value)}
                      placeholder="Ex: iFood, Uber, Amazon..."
                      className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[#0F6E4A]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--kaxxa-muted)] mb-1">
                      {!editingExpense && formIsInstallment
                        ? formInstallmentValueMode === 'INSTALLMENT'
                          ? 'Valor da parcela (R$)'
                          : 'Valor total (R$)'
                        : editingExpense?.isInstallment
                          ? 'Valor da parcela (R$)'
                          : 'Valor (R$)'}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={formAmount}
                      onChange={e => setFormAmount(e.target.value)}
                      placeholder="0,00"
                      className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[#0F6E4A]/50 px-3 py-2 text-sm font-bold text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--kaxxa-muted)] mb-1">Data da compra</label>
                    <input
                      type="date"
                      value={formDate}
                      onChange={e => setFormDate(e.target.value)}
                      className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A]"
                    />
                  </div>
                </div>

                {/* Fatura de Destino (calculada automaticamente pelo fechamento, mas editável) */}
                {(() => {
                  const activeCard = cards.find(c => c.id === formCardId) || cards[0];
                  const [invYear, invMonth] = (formInvoiceMonth || selectedMonth).split('-');
                  const monthOpts = [
                    ['01', 'Janeiro'], ['02', 'Fevereiro'], ['03', 'Março'], ['04', 'Abril'],
                    ['05', 'Maio'], ['06', 'Junho'], ['07', 'Julho'], ['08', 'Agosto'],
                    ['09', 'Setembro'], ['10', 'Outubro'], ['11', 'Novembro'], ['12', 'Dezembro'],
                  ];
                  const yearOpts = ['2025', '2026', '2027', '2028', '2029', '2030'];
                  return (
                    <div className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[var(--kaxxa-ink)]">Fatura de destino</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                            {formInvoiceMonthManual
                              ? 'Manual'
                              : `Auto · fecha dia ${activeCard?.closingDay || 15}`}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setFormInvoiceMonthManual(true);
                              setFormInvoiceMonth(shiftMonthKey(formInvoiceMonth, -1).key);
                            }}
                            className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                          >
                            ← Anterior
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFormInvoiceMonthManual(true);
                              setFormInvoiceMonth(shiftMonthKey(formInvoiceMonth, 1).key);
                            }}
                            className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)]"
                          >
                            Próxima fatura →
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={invMonth || '01'}
                          onChange={e => {
                            setFormInvoiceMonthManual(true);
                            setFormInvoiceMonth(`${invYear || new Date().getFullYear()}-${e.target.value}`);
                          }}
                          className="w-full rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs font-semibold text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                        >
                          {monthOpts.map(([val, lbl]) => (
                            <option key={val} value={val}>{lbl}</option>
                          ))}
                        </select>
                        <select
                          value={invYear || String(new Date().getFullYear())}
                          onChange={e => {
                            setFormInvoiceMonthManual(true);
                            setFormInvoiceMonth(`${e.target.value}-${invMonth || '01'}`);
                          }}
                          className="w-full rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs font-semibold text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                        >
                          {yearOpts.map(y => (
                            <option key={y} value={y}>{y}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })()}

                {formIsThirdParty ? (
                  <div className="rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[var(--kaxxa-muted)]">Categoria</span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold kaxxa-accent-bg-soft">
                      Terceiros (automático)
                    </span>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--kaxxa-muted)] mb-1">
                      Categoria e subcategoria
                    </label>
                    <CategoryPicker
                      categories={categoriesList}
                      value={formCategory}
                      accent="green"
                      onChange={(catName) => setFormCategory(catName)}
                    />
                  </div>
                )}

                {/* Parcelamento (apenas para nova compra) */}
                {!editingExpense && (
                  <div className="p-4 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] space-y-3">
                    <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-[var(--kaxxa-ink)]">
                      <input
                        type="checkbox"
                        checked={formIsInstallment}
                        onChange={e => setFormIsInstallment(e.target.checked)}
                        className="rounded accent-[#0F6E4A]"
                      />
                      <span>Compra parcelada</span>
                    </label>

                    {formIsInstallment && (() => {
                      const rawAmt = parseFloat(formAmount.replace(',', '.')) || 0;
                      const totInst = Math.max(2, parseInt(formInstallments, 10) || 2);
                      const curInst = Math.min(Math.max(1, parseInt(formCurrentInstallment, 10) || 1), totInst);
                      const monthsToCreate = totInst - curInst + 1;
                      const perInst =
                        formInstallmentValueMode === 'INSTALLMENT' ? rawAmt : rawAmt / totInst;
                      const fullTotal =
                        formInstallmentValueMode === 'INSTALLMENT' ? rawAmt * totInst : rawAmt;

                      return (
                        <div className="space-y-3 pt-1">
                          {/* Modo do valor: Total (dividir) vs Parcela (replicar) */}
                          <div>
                            <label className="block text-[11px] text-[var(--kaxxa-muted)] mb-1.5">
                              O valor digitado acima corresponde a:
                            </label>
                            <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)]">
                              <button
                                type="button"
                                onClick={() => setFormInstallmentValueMode('TOTAL')}
                                className={`py-1.5 px-2.5 rounded-full text-[11px] font-semibold transition-all ${
                                  formInstallmentValueMode === 'TOTAL'
                                    ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                                    : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                                }`}
                              >
                                Valor total (dividir)
                              </button>
                              <button
                                type="button"
                                onClick={() => setFormInstallmentValueMode('INSTALLMENT')}
                                className={`py-1.5 px-2.5 rounded-full text-[11px] font-semibold transition-all ${
                                  formInstallmentValueMode === 'INSTALLMENT'
                                    ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                                    : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                                }`}
                              >
                                Valor da parcela (replicar)
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] text-[var(--kaxxa-muted)] mb-1">Parcela atual</label>
                              <input
                                type="number"
                                min="1"
                                max={formInstallments || '72'}
                                value={formCurrentInstallment}
                                onChange={e => setFormCurrentInstallment(e.target.value)}
                                className="w-full rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs font-semibold text-[var(--kaxxa-ink)] tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[var(--kaxxa-muted)] mb-1">Total parcelas</label>
                              <input
                                type="number"
                                min="2"
                                max="72"
                                value={formInstallments}
                                onChange={e => setFormInstallments(e.target.value)}
                                className="w-full rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs font-semibold text-[var(--kaxxa-ink)] tabular-nums"
                              />
                            </div>
                          </div>

                          {rawAmt > 0 && (
                            <div className="p-2.5 rounded-xl kaxxa-accent-bg-soft text-[11px] font-medium tabular-nums flex items-center justify-between gap-2">
                              <span>
                                {monthsToCreate}x de <strong>R$ {formatCurrency(perInst)}</strong>/mês
                              </span>
                              <span className="opacity-80">Total R$ {formatCurrency(fullTotal)}</span>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Replicação em Massa ao Editar Compra Parcelada */}
                {editingExpense && editingInstallmentSiblings.othersCount > 0 && (
                  <div className="p-4 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-accent)]/40 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <div className="w-7 h-7 rounded-xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0 mt-0.5">
                        <Layers size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--kaxxa-ink)]">
                          Replicar edição nas demais parcelas?
                        </p>
                        <p className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5">
                          Encontramos mais {editingInstallmentSiblings.othersCount}{' '}
                          {editingInstallmentSiblings.othersCount === 1 ? 'parcela' : 'parcelas'} desta mesma compra (
                          {editingExpense.currentInstallment}/{editingExpense.totalInstallments}).
                        </p>
                      </div>
                    </div>

                    {/* Escopo da replicação */}
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)]">
                      {(
                        [
                          ['SINGLE', 'Só esta'],
                          ['NEXT', `Próximas (${editingInstallmentSiblings.next.length})`],
                          ['ALL', `Todas (${editingInstallmentSiblings.all.length})`],
                        ] as const
                      ).map(([scopeKey, label]) => (
                        <button
                          key={scopeKey}
                          type="button"
                          onClick={() => setBulkEditScope(scopeKey)}
                          className={`py-1.5 px-2 rounded-full text-[11px] font-semibold transition-all whitespace-nowrap ${
                            bulkEditScope === scopeKey
                              ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                              : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {/* Escolha granular de campos a replicar */}
                    {bulkEditScope !== 'SINGLE' && (
                      <div className="space-y-1.5 pt-1">
                        <span className="text-[10.5px] font-medium text-[var(--kaxxa-muted)] block">
                          Quais campos replicar nas demais parcelas:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              ['amount', 'Valor'],
                              ['description', 'Descrição'],
                              ['category', 'Categoria'],
                              ['responsible', 'Responsável'],
                              ['dayOfDate', 'Dia da data'],
                              ['card', 'Cartão'],
                            ] as const
                          ).map(([fieldKey, label]) => {
                            const active = bulkReplicateFields[fieldKey];
                            return (
                              <button
                                key={fieldKey}
                                type="button"
                                onClick={() =>
                                  setBulkReplicateFields(prev => ({ ...prev, [fieldKey]: !prev[fieldKey] }))
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all ${
                                  active
                                    ? 'kaxxa-accent-bg-soft border-[var(--kaxxa-accent)]'
                                    : 'bg-[var(--kaxxa-surface)] border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)]'
                                }`}
                              >
                                {active && <CheckCheck size={11} />}
                                <span>{label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="p-4 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] space-y-3">
                  <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-[var(--kaxxa-ink)]">
                    <input
                      type="checkbox"
                      checked={formIsThirdParty}
                      onChange={e => setFormIsThirdParty(e.target.checked)}
                      className="rounded accent-[#0F6E4A]"
                    />
                    <span>Compra de terceiro / amigo</span>
                  </label>

                  {formIsThirdParty && (
                    <div className="space-y-2 pt-1">
                      {registeredThirdParties.length > 0 && (
                        <select
                          value={formThirdPartyName}
                          onChange={e => setFormThirdPartyName(e.target.value)}
                          className="w-full rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)]"
                        >
                          <option value="">Selecionar pessoa cadastrada...</option>
                          {registeredThirdParties.map(p => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        type="text"
                        value={formThirdPartyName}
                        onChange={e => setFormThirdPartyName(e.target.value)}
                        placeholder="Nome do responsável..."
                        className="w-full rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)]"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="px-6 py-4 border-t border-[var(--kaxxa-border)] flex justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsNewExpenseModalOpen(false)}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveExpense}
                  disabled={!formDesc.trim() || (parseFloat(formAmount.replace(',', '.')) || 0) <= 0}
                  className="px-5 py-2.5 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm disabled:opacity-40"
                >
                  {editingExpense
                    ? bulkEditScope === 'ALL' && editingInstallmentSiblings.all.length > 1
                      ? `Atualizar ${editingInstallmentSiblings.all.length} parcelas`
                      : bulkEditScope === 'NEXT' && editingInstallmentSiblings.next.length > 1
                        ? `Atualizar ${editingInstallmentSiblings.next.length} parcelas`
                        : 'Salvar alterações'
                    : 'Adicionar compra'}
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {/* =========================================================================
          MODAL: PAGAR FATURA (PADRÃO KAXXA)
      ========================================================================= */}
      {isPaymentModalOpen && paymentTargetCard && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => {
              setIsPaymentModalOpen(false);
              setPaymentTargetCard(null);
            }}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-sm rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden my-auto kaxxa-reveal shrink-0"
            >
              <div className="px-6 py-5 border-b border-[var(--kaxxa-border)] flex justify-between items-center gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0">
                    <CheckCheck size={17} />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-[var(--kaxxa-ink)]">Pagar fatura</h2>
                    <p className="text-xs text-[var(--kaxxa-muted)]">{paymentTargetCard.name}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsPaymentModalOpen(false);
                    setPaymentTargetCard(null);
                  }}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="p-4 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] flex items-center justify-between">
                  <div>
                    <span className="text-[11px] text-[var(--kaxxa-muted)] block">Valor da fatura</span>
                    <span className="text-lg font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                      R$ {formatCurrency(getCardStatusData(paymentTargetCard).cardTotalDue)}
                    </span>
                  </div>
                  <BankLogo name={paymentTargetCard.bank || paymentTargetCard.name} size="sm" />
                </div>

                <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                  <button
                    type="button"
                    onClick={() => setPaymentMode('TOTAL')}
                    className={`py-2 rounded-full text-xs font-semibold transition-all ${
                      paymentMode === 'TOTAL'
                        ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    Valor total
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('PARTIAL')}
                    className={`py-2 rounded-full text-xs font-semibold transition-all ${
                      paymentMode === 'PARTIAL'
                        ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    Valor parcial
                  </button>
                </div>

                {paymentMode === 'PARTIAL' && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Valor pago (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={customPaymentAmount}
                      onChange={e => setCustomPaymentAmount(e.target.value)}
                      placeholder="0,00"
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-accent)] px-4 py-3 text-sm font-semibold kaxxa-accent-text focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="px-6 py-4 border-t border-[var(--kaxxa-border)] flex gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsPaymentModalOpen(false)}
                  className="flex-1 py-2.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] text-xs font-semibold hover:opacity-85 transition-opacity"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPayment}
                  className="flex-1 py-2.5 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm"
                >
                  Confirmar
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {/* =========================================================================
          MODAL: IMPORTAR FATURA (PADRÃO KAXXA)
      ========================================================================= */}
      {isImportModalOpen && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setIsImportModalOpen(false)}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-xl rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden my-auto kaxxa-reveal shrink-0"
            >
              <div className="px-6 py-5 border-b border-[var(--kaxxa-border)] flex justify-between items-center gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0">
                    <Upload size={17} />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-[var(--kaxxa-ink)]">Importar fatura</h2>
                    <p className="text-xs text-[var(--kaxxa-muted)]">PDF, OFX, CSV, Excel ou TXT</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsImportModalOpen(false);
                    setImportStep(1);
                  }}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]"
                >
                  <X size={16} />
                </button>
              </div>

              <input
                type="file"
                ref={fileInputRef}
                accept=".pdf,.ofx,.csv,.xlsx,.xls,.txt"
                onChange={e => {
                  if (e.target.files && e.target.files[0]) {
                    handleProcessFile(e.target.files[0]);
                  }
                }}
                className="hidden"
              />

              <div className="p-6 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
                {importStep === 1 ? (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-2">
                        Selecione o cartão de destino
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {cards.map(c => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setImportCardId(c.id)}
                            className={`p-3 rounded-2xl border flex items-center gap-2.5 text-left transition-all ${
                              importCardId === c.id
                                ? 'border-[var(--kaxxa-accent)] kaxxa-accent-bg-soft'
                                : 'border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] hover:border-[var(--kaxxa-accent)]'
                            }`}
                          >
                            <BankLogo name={c.bank || c.name} size="xs" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[var(--kaxxa-ink)] truncate">
                                {c.name.split(' ')[0]}
                              </p>
                              <p className="text-[10px] text-[var(--kaxxa-muted)] tabular-nums">•••• {c.lastDigits}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={e => e.preventDefault()}
                      onDrop={e => {
                        e.preventDefault();
                        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                          handleProcessFile(e.dataTransfer.files[0]);
                        }
                      }}
                      className="border-2 border-dashed border-[var(--kaxxa-border)] hover:border-[var(--kaxxa-accent)] rounded-3xl p-8 text-center cursor-pointer transition-all bg-[var(--kaxxa-surface-muted)] group"
                    >
                      <div className="w-12 h-12 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center mx-auto mb-3 group-hover:scale-105 transition-transform">
                        <FileSpreadsheet size={22} />
                      </div>
                      <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)]">
                        {isParsingFile ? 'Processando arquivo...' : 'Clique ou arraste o arquivo da fatura'}
                      </h3>
                      <p className="text-xs text-[var(--kaxxa-muted)] mt-1 mb-4">
                        Suporta arquivos PDF, OFX, CSV, Excel ou TXT
                      </p>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          fileInputRef.current?.click();
                        }}
                        className="px-5 py-2.5 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm"
                      >
                        Selecionar arquivo
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] rounded-2xl">
                      <div>
                        <h4 className="text-xs font-semibold text-[var(--kaxxa-ink)]">
                          Lançamentos detectados ({extractedImports.length})
                          {uploadFileName && (
                            <span className="text-[11px] font-normal text-[var(--kaxxa-muted)] ml-1">
                              ({uploadFileName})
                            </span>
                          )}
                        </h4>
                        <p className="text-[11px] text-[var(--kaxxa-muted)]">
                          Defina categoria e responsável para cada compra
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="text-[var(--kaxxa-muted)] whitespace-nowrap">Atribuir todos:</span>
                        <select
                          onChange={e => {
                            const targetResp = e.target.value;
                            if (targetResp) {
                              setExtractedImports(prev => prev.map(p => ({ ...p, thirdPartyName: targetResp })));
                            }
                          }}
                          className="bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] rounded-xl py-1 px-2 text-xs text-[var(--kaxxa-ink)] font-medium"
                        >
                          <option value="">Escolher...</option>
                          <option value="Titular (Você)">Titular (Você)</option>
                          {registeredThirdParties.map(tp => (
                            <option key={tp} value={tp}>
                              {tp}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2.5 max-h-[50vh] overflow-y-auto custom-scrollbar">
                      {extractedImports.map(item => (
                        <div
                          key={item.id}
                          className="p-3.5 bg-[var(--kaxxa-surface-muted)] rounded-2xl border border-[var(--kaxxa-border)] space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <input
                                type="checkbox"
                                checked={item.checked}
                                onChange={() =>
                                  setExtractedImports(prev =>
                                    prev.map(p => (p.id === item.id ? { ...p, checked: !p.checked } : p))
                                  )
                                }
                                className="rounded accent-[#0F6E4A] w-4 h-4 cursor-pointer shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="font-semibold text-[var(--kaxxa-ink)] text-xs truncate">
                                  {item.description}
                                </p>
                                <p className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
                                  {item.date.split('-').reverse().join('/')}{' '}
                                  {item.installmentText && `· Parcela ${item.installmentText}`}
                                </p>
                              </div>
                            </div>
                            <span className="font-semibold text-[var(--kaxxa-ink)] text-xs shrink-0 tabular-nums">
                              R$ {formatCurrency(item.amount)}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[var(--kaxxa-border)]">
                            <select
                              value={item.category}
                              onChange={e => {
                                const newCat = e.target.value;
                                setExtractedImports(prev =>
                                  prev.map(p => (p.id === item.id ? { ...p, category: newCat } : p))
                                );
                              }}
                              className="w-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] rounded-xl py-1.5 px-2.5 text-xs text-[var(--kaxxa-ink)]"
                            >
                              {categoriesList.map(cat => (
                                <option key={cat.id} value={cat.name}>
                                  {cat.label}
                                </option>
                              ))}
                            </select>

                            <select
                              value={item.thirdPartyName || 'Titular (Você)'}
                              onChange={e => {
                                const newResp = e.target.value;
                                setExtractedImports(prev =>
                                  prev.map(p => (p.id === item.id ? { ...p, thirdPartyName: newResp } : p))
                                );
                              }}
                              className="w-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] rounded-xl py-1.5 px-2.5 text-xs text-[var(--kaxxa-ink)]"
                            >
                              <option value="Titular (Você)">Titular (Você)</option>
                              {registeredThirdParties.map(tp => (
                                <option key={tp} value={tp}>
                                  {tp}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="px-6 py-4 border-t border-[var(--kaxxa-border)] flex justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsImportModalOpen(false);
                    setImportStep(1);
                  }}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
                >
                  Cancelar
                </button>
                {importStep === 2 && (
                  <button
                    type="button"
                    onClick={handleConfirmImport}
                    className="px-5 py-2.5 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm"
                  >
                    Salvar na fatura ({extractedImports.filter(i => i.checked).length})
                  </button>
                )}
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {/* =========================================================================
          MODAL: CONFIRMAR EXCLUSÃO (PADRÃO KAXXA)
      ========================================================================= */}
      {deleteCandidate && (() => {
        const relatedCount = expenses.filter(
          e =>
            e.cardId === deleteCandidate.cardId &&
            e.description.trim().toLowerCase() === deleteCandidate.description.trim().toLowerCase()
        ).length;

        return (
          <PortalModal>
            <div
              className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
              onClick={() => setDeleteCandidate(null)}
            >
              <div
                onClick={e => e.stopPropagation()}
                className="w-full max-w-sm rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl p-6 space-y-5 text-center my-auto kaxxa-reveal shrink-0"
              >
                <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
                  <Trash2 size={20} />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-semibold text-[var(--kaxxa-ink)]">Remover lançamento</h3>
                  <p className="text-xs text-[var(--kaxxa-muted)] leading-relaxed">
                    Deseja excluir <strong className="text-[var(--kaxxa-ink)]">{deleteCandidate.description}</strong> (R${' '}
                    {formatCurrency(deleteCandidate.amount)})?
                  </p>
                  {relatedCount > 1 && (
                    <p className="mt-2 px-3 py-2 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-medium leading-snug">
                      Existem <strong>{relatedCount} parcelas/ocorrências</strong> com este nome neste cartão.
                    </p>
                  )}
                </div>

                {relatedCount > 1 ? (
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => handleDeleteExpense(deleteCandidate.id, true)}
                      className="w-full py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs shadow-sm transition-colors"
                    >
                      Excluir todas ({relatedCount} parcelas)
                    </button>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setDeleteCandidate(null)}
                        className="flex-1 py-2.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] font-semibold text-xs hover:opacity-85 transition-opacity"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExpense(deleteCandidate.id, false)}
                        className="flex-1 py-2.5 rounded-full border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 font-semibold text-xs transition-colors"
                      >
                        Só esta
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => setDeleteCandidate(null)}
                      className="flex-1 py-2.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] font-semibold text-xs hover:opacity-85 transition-opacity"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteExpense(deleteCandidate.id, false)}
                      className="flex-1 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs shadow-sm transition-colors"
                    >
                      Excluir
                    </button>
                  </div>
                )}
              </div>
            </div>
          </PortalModal>
        );
      })()}
    </>
  );
}
