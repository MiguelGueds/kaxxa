'use client';

import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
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

  // Competência selecionada
  const [selectedYear, setSelectedYear] = useState('2026');
  const [selectedMonthNum, setSelectedMonthNum] = useState('07');
  const selectedMonth = `${selectedYear}-${selectedMonthNum}`;

  // Filtros
  const [selectedCardFilter, setSelectedCardFilter] = useState<string>('ALL');
  const [cardGridFilter, setCardGridFilter] = useState<'ALL' | 'FECHADAS' | 'ABERTAS'>('ALL');
  const [cardPage, setCardPage] = useState(0);
  const [selectedResponsibleFilter, setSelectedResponsibleFilter] = useState<string>('ALL');
  const [isResponsibleDropdownOpen, setIsResponsibleDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredProjectionMonth, setHoveredProjectionMonth] = useState<number | null>(null);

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
      color: c.color || 'from-purple-600 to-emerald-700'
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
  const [formDate, setFormDate] = useState('2026-07-10');
  const [formCategory, setFormCategory] = useState('');
  const [formIsInstallment, setFormIsInstallment] = useState(false);
  const [formInstallments, setFormInstallments] = useState('3');
  const [formCurrentInstallment, setFormCurrentInstallment] = useState('1');
  const [formIsThirdParty, setFormIsThirdParty] = useState(false);
  const [formThirdPartyName, setFormThirdPartyName] = useState('');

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
    async function loadData() {
      setLoading(true);
      try {
        const [dbCards, dbExpenses, dbCategories] = await Promise.all([
          cardsService.fetchCards(),
          cardsService.fetchCardExpenses(),
          categoriesService.fetchCategories(),
        ]);

        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user?.id) {
          const { data: tpData } = await supabase
            .from('third_parties')
            .select('name')
            .eq('user_id', session.user.id)
            .order('name');
          if (tpData && tpData.length > 0) {
            setRegisteredThirdParties(tpData.map(t => t.name));
          }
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
            color: c.color || '#3B6CF0'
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
            month: e.date.substring(0, 7),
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
    loadData();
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

  const monthExpenses = useMemo(() => {
    return expenses.filter(e => {
      if (e.month !== selectedMonth) return false;
      if (selectedResponsibleFilter === 'EU' && e.isThirdParty) return false;
      if (selectedResponsibleFilter !== 'ALL' && selectedResponsibleFilter !== 'EU') {
        if (!e.isThirdParty || e.thirdPartyName?.trim() !== selectedResponsibleFilter) return false;
      }
      return true;
    });
  }, [expenses, selectedMonth, selectedResponsibleFilter]);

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

  const futureProjectionData = useMemo(() => {
    const months = MONTH_NAMES.map(m => {
      const key = `${selectedYear}-${m.value}`;
      return { 
        key, 
        label: m.label.substring(0, 3), 
        monthName: m.label, 
        current: key === selectedMonth 
      };
    });

    const mapped = months.map(m => {
      const filteredByMonthAndResponsible = expenses.filter(e => {
        if (e.month !== m.key) return false;
        if (selectedResponsibleFilter === 'EU' && e.isThirdParty) return false;
        if (selectedResponsibleFilter !== 'ALL' && selectedResponsibleFilter !== 'EU') {
          if (!e.isThirdParty || e.thirdPartyName?.trim() !== selectedResponsibleFilter) return false;
        }
        return true;
      });
      const monthTotal = filteredByMonthAndResponsible.reduce((acc, curr) => acc + curr.amount, 0);
      return {
        ...m,
        amount: monthTotal
      };
    });

    return mapped.map((m, idx) => {
      let variation = 0;
      if (idx > 0) {
        const prevAmount = mapped[idx - 1].amount;
        if (prevAmount > 0) {
          variation = ((m.amount - prevAmount) / prevAmount) * 100;
        } else if (m.amount > 0) {
          variation = 100;
        }
      }
      return {
        ...m,
        variation
      };
    });
  }, [expenses, selectedYear, selectedMonth, selectedResponsibleFilter]);

  const maxProjectionVal = Math.max(...futureProjectionData.map(d => d.amount), 6000);

  const projectionCoordinates = useMemo(() => {
    const width = 600;
    const height = 120;
    const paddingY = 20;

    const availableH = height - paddingY * 2;
    const colWidth = width / 12;

    const points = futureProjectionData.map((d, index) => {
      const x = (index * colWidth) + (colWidth / 2);
      const y = height - paddingY - (d.amount / maxProjectionVal) * availableH;
      return { x, y, data: d };
    });

    let pathD = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const current = points[i];
      const next = points[i + 1];
      const controlX = (current.x + next.x) / 2;
      pathD += ` C ${controlX} ${current.y}, ${controlX} ${next.y}, ${next.x} ${next.y}`;
    }

    const areaD = `${pathD} L ${points[points.length - 1].x} ${height} L ${points[0].x} ${height} Z`;

    return { points, pathD, areaD, width, height };
  }, [futureProjectionData, maxProjectionVal]);

  // Abertura para Novo Lançamento
  const handleOpenNewExpense = () => {
    setEditingExpense(null);
    setFormCardId(cards[0]?.id || 'card-1');
    setFormDesc('');
    setFormAmount('');
    setFormDate(new Date().toISOString().split('T')[0]);
    setFormCategory(categoriesList[0]?.name || '');
    setFormIsInstallment(false);
    setFormInstallments('3');
    setFormCurrentInstallment('1');
    setFormIsThirdParty(false);
    setFormThirdPartyName('');
    setIsNewExpenseModalOpen(true);
  };

  // Abertura para Edição de Lançamento
  const handleEditExpense = (exp: CardExpense) => {
    setEditingExpense(exp);
    setFormCardId(exp.cardId);
    setFormDesc(exp.description);
    setFormAmount(exp.amount.toString());
    setFormDate(exp.date);
    setFormCategory(exp.category);
    setFormIsInstallment(exp.isInstallment);
    setFormInstallments(exp.totalInstallments ? exp.totalInstallments.toString() : '1');
    setFormCurrentInstallment(exp.currentInstallment ? exp.currentInstallment.toString() : '1');
    setFormIsThirdParty(!!exp.isThirdParty);
    setFormThirdPartyName(exp.thirdPartyName || '');
    setIsNewExpenseModalOpen(true);
  };

  // Salvar Compra / Edição
  const handleSaveExpense = async () => {
    const parsedAmount = parseFloat(formAmount.replace(',', '.')) || 0;
    if (!formDesc.trim() || parsedAmount <= 0 || !formCategory) return;

    const targetCard = cards.find(c => c.id === formCardId) || cards[0];
    const instCount = parseInt(formInstallments, 10) || 1;
    const currentInstallment = Math.min(Math.max(parseInt(formCurrentInstallment, 10) || 1, 1), instCount);

    if (editingExpense) {
      try {
        await cardsService.updateCardExpense(editingExpense.id, {
          credit_card_id: targetCard.id,
          description: formDesc.trim(),
          amount: parsedAmount,
          date: formDate,
          category_name: formCategory,
          third_party_name: formIsThirdParty ? formThirdPartyName : undefined,
        });
      } catch (e) {
        console.error('Erro ao atualizar despesa no Supabase:', e);
      }

      setExpenses(prev => prev.map(e => {
        if (e.id === editingExpense.id) {
          return {
            ...e,
            cardId: targetCard.id,
            cardName: targetCard.name,
            description: formDesc.trim(),
            amount: parsedAmount,
            date: formDate,
            category: formCategory,
            month: formDate.substring(0, 7),
            isThirdParty: formIsThirdParty,
            thirdPartyName: formIsThirdParty ? formThirdPartyName : undefined
          };
        }
        return e;
      }));
    } else {
      if (formIsInstallment && instCount > 1) {
        const baseDate = new Date(formDate);
        const newItems: CardExpense[] = [];
        const instAmount = parsedAmount / instCount;

        for (let i = currentInstallment - 1; i < instCount; i++) {
          const d = new Date(baseDate);
          d.setMonth(d.getMonth() + i);
          const y = d.getFullYear();
          const m = String(d.getMonth() + 1).padStart(2, '0');
          const day = String(d.getDate()).padStart(2, '0');

          newItems.push({
            id: `exp-${Date.now()}-${i}`,
            cardId: targetCard.id,
            cardName: targetCard.name,
            description: formDesc.trim(),
            amount: instAmount,
            date: `${y}-${m}-${day}`,
            category: formCategory,
            month: `${y}-${m}`,
            isInstallment: true,
            currentInstallment: i + 1,
            totalInstallments: instCount,
            isThirdParty: formIsThirdParty,
            thirdPartyName: formIsThirdParty ? formThirdPartyName : undefined
          });
        }

        try {
          await cardsService.createCardExpenseBatch(newItems.map(item => ({
            credit_card_id: item.cardId,
            description: item.description,
            amount: item.amount,
            date: item.date,
            category_name: item.category,
            installments: item.totalInstallments,
            current_installment: item.currentInstallment,
            third_party_name: item.thirdPartyName,
          })));
        } catch (e) {
          console.error('Erro ao salvar parcelas no Supabase:', e);
        }

        setExpenses(prev => [...newItems, ...prev]);
      } else {
        let createdId = `exp-${Date.now()}`;
        try {
          const created = await cardsService.createCardExpense({
            credit_card_id: targetCard.id,
            description: formDesc.trim(),
            amount: parsedAmount,
            date: formDate,
            category_name: formCategory,
            installments: 1,
            current_installment: 1,
            third_party_name: formIsThirdParty ? formThirdPartyName : undefined,
          });
          if (created) createdId = created.id;
        } catch (e) {
          console.error('Erro ao registrar despesa no Supabase:', e);
        }

        const newExp: CardExpense = {
          id: createdId,
          cardId: targetCard.id,
          cardName: targetCard.name,
          description: formDesc.trim(),
          amount: parsedAmount,
          date: formDate,
          category: formCategory,
          month: formDate.substring(0, 7),
          isInstallment: false,
          isThirdParty: formIsThirdParty,
          thirdPartyName: formIsThirdParty ? formThirdPartyName : undefined
        };
        setExpenses(prev => [newExp, ...prev]);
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
        color: '#3B6CF0',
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
        color: created.color || '#3B6CF0',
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
        color: '#3B6CF0'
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
        color: '#3B6CF0'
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

  // Excluir Lançamento
  const handleDeleteExpense = async (id: string) => {
    try {
      await cardsService.deleteCardExpense(id);
    } catch (e) {
      console.error('Erro ao excluir despesa do cartão no Supabase:', e);
    }
    setExpenses(prev => prev.filter(e => e.id !== id));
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

  return (
    <>
      <div className="w-full pb-12 space-y-6 font-sans">
        <header className="kaxxa-reveal flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-1">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--kaxxa-accent)]">
              Crédito & Limites
            </p>
            <h1 className="mt-1 text-3xl sm:text-[34px] font-semibold tracking-[-0.03em] text-[var(--kaxxa-ink)] leading-tight">
              Minhas Faturas
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsNewCardModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full kaxxa-pill-bar text-xs font-semibold text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-all active:scale-95"
            >
              <Plus size={13} className="text-[var(--kaxxa-accent)]" />
              <span>Novo Cartão</span>
            </button>

            <button
              type="button"
              onClick={() => { setIsImportModalOpen(true); setImportStep(1); }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full kaxxa-pill-bar text-xs font-semibold text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-all active:scale-95"
            >
              <Upload size={13} className="text-[var(--kaxxa-accent)]" />
              <span>Importar Fatura</span>
            </button>

            <button
              type="button"
              onClick={handleOpenNewExpense}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm"
            >
              <Plus size={14} strokeWidth={2.2} />
              <span>Adicionar Compra</span>
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Coluna Esquerda (4 cols): 2 KPIs Executivos */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            <div className="kaxxa-hero-card kaxxa-reveal kaxxa-reveal-1 p-5 sm:p-6 text-white flex-1 flex flex-col justify-between relative overflow-hidden min-h-[146px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-white/65 font-medium flex items-center gap-1.5">
                  <CreditCard size={14} className="text-[var(--kaxxa-accent-bright)]" />
                  Faturas totais do mês
                </span>
                <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-white/10 text-white/80">
                  {MONTH_NAMES.find(m => m.value === selectedMonthNum)?.label}
                </span>
              </div>
              <h3 className="text-2xl sm:text-[28px] font-semibold text-white tracking-[-0.025em] leading-none my-2.5 tabular-nums">
                R$ {formatCurrency(totalInvoiceMonth)}
              </h3>
              <p className="text-xs font-medium">
                {totalRemainingMonth > 0 ? (
                  <span className="text-amber-300 font-semibold tabular-nums">
                    Restam R$ {formatCurrency(totalRemainingMonth)} para quitar
                  </span>
                ) : (
                  <span className="text-[#34D399] font-semibold flex items-center gap-1.5">
                    <CheckCheck size={14} /> Totalmente quitada
                  </span>
                )}
              </p>
            </div>

            <div
              className="kaxxa-card kaxxa-card-interactive kaxxa-reveal kaxxa-reveal-2 p-5 sm:p-6 flex-1 flex flex-col justify-between relative cursor-pointer group min-h-[146px]"
              onClick={() => setIsLimitPopupOpen(!isLimitPopupOpen)}
            >
              <div className="flex justify-between items-center">
                <span className="text-xs text-[var(--kaxxa-muted)] font-medium">
                  Limite disponível
                </span>
                <ChevronDown
                  size={14}
                  className={`text-[var(--kaxxa-muted)] transition-transform ${isLimitPopupOpen ? 'rotate-180' : ''}`}
                />
              </div>
              <h3 className="text-2xl sm:text-[26px] font-semibold text-[var(--kaxxa-ink)] tracking-[-0.025em] leading-none my-2.5 tabular-nums group-hover:text-[var(--kaxxa-accent)] transition-colors">
                R$ {formatCurrency(totalLimitAvailable)}
              </h3>
              <div>
                <div className="w-full h-2 bg-[var(--kaxxa-surface-muted)] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#0F6E4A] to-[#22C55E] rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, limitUsagePct)}%` }}
                  />
                </div>
                <p className="text-[11px] text-[var(--kaxxa-muted)] mt-2 font-medium tabular-nums">
                  {limitUsagePct.toFixed(1)}% utilizado de R$ {formatCurrency(totalLimitGlobal)}
                </p>
              </div>

              {isLimitPopupOpen && (
                <PortalModal>
                  <div className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-black/70 backdrop-blur-md flex items-center justify-center p-4" onClick={(e) => { e.stopPropagation(); setIsLimitPopupOpen(false); }}>
                    <div className="bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] rounded-[26px] shadow-2xl w-full max-w-sm overflow-hidden flex flex-col p-5 m-auto animate-scale-in-center shrink-0 cursor-default" onClick={e => e.stopPropagation()}>
                      <div className="flex justify-between items-center border-b border-[var(--kaxxa-border)] pb-3 mb-3.5">
                        <h4 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Limite Disponível por Cartão</h4>
                        <button onClick={() => setIsLimitPopupOpen(false)} className="text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors"><X size={15}/></button>
                      </div>
                      <div className="space-y-2.5 max-h-60 overflow-y-auto custom-scrollbar pr-1">
                        {cards.map(c => {
                          const used = getCardLimitUsed(c);
                          const avail = Math.max(0, c.limitTotal - used);
                          return (
                            <div key={c.id} className="flex justify-between items-center text-xs p-3 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <BankLogo name={c.bank || c.name} size="xs" />
                                <span className="text-[var(--kaxxa-ink)] font-semibold truncate">{c.name}</span>
                              </div>
                              <span className="font-semibold text-[var(--kaxxa-accent)] tabular-nums">R$ {formatCurrency(avail)}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </PortalModal>
              )}
            </div>
          </div>

          {/* Coluna Direita (8 cols): Gráfico de Projeção Refinado */}
          <div className="lg:col-span-8 kaxxa-card kaxxa-reveal kaxxa-reveal-3 p-5 sm:p-6 flex flex-col justify-between">
            <div className="flex flex-wrap justify-between items-center gap-2 pb-3.5 border-b border-[var(--kaxxa-border)]">
              <div>
                <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)] flex items-center gap-2">
                  <Activity size={15} className="text-[var(--kaxxa-accent)]" />
                  Projeção de Faturas Futuras
                </h3>
                <p className="text-[11.5px] text-[var(--kaxxa-muted)] mt-0.5">
                  Evolução prevista considerando parcelas lançadas
                </p>
              </div>
              {hoveredProjectionMonth !== null && futureProjectionData[hoveredProjectionMonth] && (
                <span className="px-3 py-1 rounded-full text-xs font-semibold kaxxa-accent-bg-soft tabular-nums">
                  {futureProjectionData[hoveredProjectionMonth].label} · R$ {formatCurrency(futureProjectionData[hoveredProjectionMonth].amount)}
                </span>
              )}
            </div>

            <div className="relative w-full h-36 pt-4 pb-2 group">
              <svg
                viewBox={`0 0 ${projectionCoordinates.width} ${projectionCoordinates.height}`}
                preserveAspectRatio="none"
                className="w-full h-full overflow-visible"
              >
                <defs>
                  <linearGradient id="invoiceStrokeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#0F6E4A" />
                    <stop offset="100%" stopColor="#22C55E" />
                  </linearGradient>
                  <linearGradient id="invoiceAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                  </linearGradient>
                </defs>

                <g stroke="var(--kaxxa-border)" strokeDasharray="3 4">
                  <line x1="0" y1="20" x2="600" y2="20" />
                  <line x1="0" y1="50" x2="600" y2="50" />
                  <line x1="0" y1="80" x2="600" y2="80" />
                </g>

                {projectionCoordinates.pathD && (
                  <path
                    d={`${projectionCoordinates.pathD} L ${projectionCoordinates.width} ${projectionCoordinates.height} L 0 ${projectionCoordinates.height} Z`}
                    fill="url(#invoiceAreaGrad)"
                  />
                )}

                <path
                  d={projectionCoordinates.pathD}
                  fill="none"
                  stroke="url(#invoiceStrokeGrad)"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  className="transition-all duration-300"
                />
              </svg>

              {/* Pontos interativos */}
              <div className="absolute top-4 bottom-2 left-0 right-0 pointer-events-none">
                {projectionCoordinates.points.map((pt, idx) => {
                  const data = futureProjectionData[idx];
                  if (!data) return null;

                  return (
                    <div
                      key={idx}
                      className="absolute w-3 h-3 -ml-[6px] -mt-[6px] rounded-full border-2 bg-[var(--kaxxa-surface)] cursor-pointer pointer-events-auto transition-transform hover:scale-150 shadow-sm"
                      style={{
                        left: `${(pt.x / projectionCoordinates.width) * 100}%`,
                        top: `${(pt.y / projectionCoordinates.height) * 100}%`,
                        borderColor: data.current ? '#0F6E4A' : '#22C55E',
                      }}
                      onMouseEnter={() => setHoveredProjectionMonth(idx)}
                      onMouseLeave={() => setHoveredProjectionMonth(null)}
                    />
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-6 sm:grid-cols-12 gap-1 pt-2.5 border-t border-[var(--kaxxa-border)] text-center mt-1">
              {futureProjectionData.map((m, idx) => {
                const isHovered = hoveredProjectionMonth === idx;
                return (
                  <div
                    key={idx}
                    onMouseEnter={() => setHoveredProjectionMonth(idx)}
                    onMouseLeave={() => setHoveredProjectionMonth(null)}
                    className={`py-1.5 rounded-xl transition-all cursor-pointer ${
                      isHovered ? 'bg-[var(--kaxxa-surface-muted)]' : 'hover:bg-[var(--kaxxa-surface-muted)]'
                    }`}
                  >
                    <span
                      className={`text-[10.5px] font-semibold block ${
                        m.current
                          ? 'text-[var(--kaxxa-accent)]'
                          : isHovered
                          ? 'text-[var(--kaxxa-ink)]'
                          : 'text-[var(--kaxxa-muted)]'
                      }`}
                    >
                      {m.label}
                    </span>
                    <span className="text-[9.5px] text-[var(--kaxxa-muted)] tabular-nums block">
                      {idx > 0 ? `${m.variation > 0 ? '+' : ''}${m.variation !== 0 ? m.variation.toFixed(0) : '0'}%` : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Barra de Filtros em Cápsula */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="kaxxa-pill-bar rounded-full p-1 inline-flex items-center gap-0.5">
              {(
                [
                  ['ALL', 'Todos'],
                  ['FECHADAS', 'Fechadas'],
                  ['ABERTAS', 'Em Aberto'],
                ] as ['ALL' | 'FECHADAS' | 'ABERTAS', string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => { setCardGridFilter(key); setCardPage(0); }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                    cardGridFilter === key
                      ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white font-semibold'
                      : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative">
              <div className="kaxxa-pill-bar rounded-full p-1 inline-flex items-center">
                <button
                  type="button"
                  onClick={() => setIsResponsibleDropdownOpen(!isResponsibleDropdownOpen)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                    selectedResponsibleFilter !== 'ALL'
                      ? 'kaxxa-accent-bg-soft'
                      : 'text-[var(--kaxxa-ink)]'
                  }`}
                >
                  <span>{selectedResponsibleFilter === 'ALL' ? 'Responsável: Todos' : selectedResponsibleFilter === 'EU' ? 'Titular' : selectedResponsibleFilter}</span>
                  <ChevronDown size={13} className={`text-[var(--kaxxa-muted)] transition-transform ${isResponsibleDropdownOpen ? 'rotate-180' : ''}`} />
                </button>
              </div>

              {isResponsibleDropdownOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setIsResponsibleDropdownOpen(false)} />
                  <div className="absolute top-full left-0 mt-2 w-44 bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] rounded-2xl shadow-xl overflow-hidden z-50 py-1.5 flex flex-col">
                    {responsiblesList.map(r => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => { setSelectedResponsibleFilter(r); setIsResponsibleDropdownOpen(false); }}
                        className={`px-3.5 py-2 text-left text-xs hover:bg-[var(--kaxxa-surface-muted)] transition-colors flex items-center justify-between ${
                          selectedResponsibleFilter === r ? 'text-[var(--kaxxa-accent)] font-semibold' : 'text-[var(--kaxxa-muted)]'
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
          </div>

          <div className="kaxxa-pill-bar rounded-full p-1 inline-flex items-center gap-1">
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
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]"
            >
              <ChevronLeft size={14} />
            </button>

            <span className="text-xs font-semibold text-[var(--kaxxa-ink)] px-2.5 tabular-nums">
              {MONTH_NAMES.find(m => m.value === selectedMonthNum)?.label} {selectedYear}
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
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {/* Grade de Cartões Elevada */}
        <div className="relative">
          {cardPage > 0 && (
            <button
              type="button"
              onClick={() => setCardPage(p => p - 1)}
              className="absolute -left-4 top-1/2 -translate-y-1/2 z-20 p-2 kaxxa-pill-bar text-[var(--kaxxa-ink)] rounded-full shadow-lg hidden sm:block"
            >
              <ChevronLeft size={16} />
            </button>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {cards.filter(c => {
              const status = getCardStatusData(c);
              if (cardGridFilter === 'FECHADAS') return !status.isOpen;
              if (cardGridFilter === 'ABERTAS') return status.isOpen;
              return true;
            }).slice(cardPage * 4, (cardPage + 1) * 4).map((card) => {
              const status = getCardStatusData(card);
              const isSelected = selectedCardFilter === card.id;
              const usedRatio = card.limitTotal > 0 ? Math.min(100, (status.cardTotalDue / card.limitTotal) * 100) : 0;

              return (
                <div
                  key={card.id}
                  onClick={() => setSelectedCardFilter(isSelected ? 'ALL' : card.id)}
                  className={`kaxxa-card kaxxa-card-interactive p-5 flex flex-col justify-between relative group cursor-pointer overflow-hidden ${
                    isSelected ? 'ring-2 ring-[var(--kaxxa-accent)] border-[var(--kaxxa-accent)]' : ''
                  }`}
                >
                  {isSelected && (
                    <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-[#0F6E4A] to-[#22C55E]" />
                  )}

                  <div className="flex justify-between items-start gap-2 mb-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <BankLogo name={card.bank || card.name} size="sm" />
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold text-[var(--kaxxa-ink)] truncate group-hover:text-[var(--kaxxa-accent)] transition-colors">
                          {card.name}
                        </h4>
                        <p className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
                          •••• {card.lastDigits}
                        </p>
                      </div>
                    </div>
                    <div
                      className="flex items-center justify-center w-7 h-7 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] shrink-0"
                      title={status.isOpen ? 'Fatura Aberta' : 'Fatura Fechada'}
                    >
                      {status.isOpen ? <Unlock size={12} /> : <Lock size={12} />}
                    </div>
                  </div>

                  <div className="space-y-2 mb-5">
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-[11.5px] text-[var(--kaxxa-muted)]">Total da fatura</span>
                      <span className={`text-[10px] px-2.5 py-0.5 rounded-full border font-semibold ${status.statusBadgeColor}`}>
                        {status.statusLabel}
                      </span>
                    </div>
                    <h3 className="text-2xl font-semibold text-[var(--kaxxa-ink)] tracking-[-0.025em] tabular-nums">
                      R$ {formatCurrency(status.cardTotalDue)}
                    </h3>
                    <div className="w-full h-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#0F6E4A] to-[#22C55E]"
                        style={{ width: `${usedRatio}%` }}
                      />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[var(--kaxxa-border)] flex items-center justify-between gap-2">
                    <span className="text-[11.5px] text-[var(--kaxxa-muted)] font-medium">Vence dia {card.dueDay}</span>
                    {status.cardTotalDue > 0 && status.remaining > 0 ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPaymentTargetCard(card);
                          setCustomPaymentAmount(status.remaining > 0 ? String(status.remaining) : String(status.cardTotalDue));
                          setIsPaymentModalOpen(true);
                        }}
                        className="px-3.5 py-1.5 rounded-full kaxxa-accent-bg-soft hover:bg-[#0F6E4A] hover:text-white transition-all font-semibold text-[11px]"
                      >
                        Pagar Fatura
                      </button>
                    ) : (
                      <span className="px-3 py-1 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] font-semibold text-[11px] flex items-center gap-1">
                        <CheckCheck size={12} className="text-[var(--kaxxa-accent)]" />
                        Paga
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Seta Direita */}
          {cards.filter(c => {
            const status = getCardStatusData(c);
            if (cardGridFilter === 'FECHADAS') return !status.isOpen;
            if (cardGridFilter === 'ABERTAS') return status.isOpen;
            return true;
          }).length > (cardPage + 1) * 4 && (
            <button
              type="button"
              onClick={() => setCardPage(p => p + 1)}
              className="absolute -right-4 top-1/2 -translate-y-1/2 z-20 p-2 kaxxa-pill-bar text-[var(--kaxxa-ink)] rounded-full shadow-lg hidden sm:block"
            >
              <ChevronRight size={16} />
            </button>
          )}
        </div>

        {/* Tabela de Lançamentos */}
        <div className="kaxxa-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 pb-4 border-b border-[var(--kaxxa-border)]">
            <div className="flex items-center gap-1 bg-[var(--kaxxa-surface-muted)] p-1 rounded-full border border-[var(--kaxxa-border)] overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setSelectedCardFilter('ALL')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                  selectedCardFilter === 'ALL'
                    ? 'bg-[var(--kaxxa-surface)] text-[var(--kaxxa-ink)] shadow-sm'
                    : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                }`}
              >
                Todos os Cartões
              </button>

              {cards.map(c => {
                const isSelected = selectedCardFilter === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCardFilter(c.id)}
                    className={`flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                      isSelected
                        ? 'bg-[var(--kaxxa-surface)] text-[var(--kaxxa-ink)] shadow-sm'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    <span>{c.name.split(' ')[0]}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-64">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar compra ou categoria..."
                className="w-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] rounded-full pl-9 pr-4 py-2 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--kaxxa-border)] text-[10.5px] uppercase tracking-[0.08em] text-[var(--kaxxa-muted)] font-semibold">
                  <th className="pb-3 px-2.5">Data</th>
                  <th className="pb-3 px-2.5">Estabelecimento / Descrição</th>
                  <th className="pb-3 px-2.5">Responsável</th>
                  <th className="pb-3 px-2.5">Cartão</th>
                  <th className="pb-3 px-2.5">Categoria</th>
                  <th className="pb-3 px-2.5">Parcela</th>
                  <th className="pb-3 px-2.5 text-right">Valor</th>
                  <th className="pb-3 px-2.5 text-right">Ações</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[var(--kaxxa-border)] text-xs">
                {filteredExpenses.length > 0 ? (
                  filteredExpenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-[var(--kaxxa-surface-muted)] transition-colors group">
                      <td className="py-3.5 px-2.5 text-[var(--kaxxa-muted)] whitespace-nowrap tabular-nums">
                        {exp.date.split('-').reverse().join('/')}
                      </td>
                      <td className="py-3.5 px-2.5 font-semibold text-[var(--kaxxa-ink)] group-hover:text-[var(--kaxxa-accent)] transition-colors">
                        {exp.description}
                      </td>
                      <td className="py-3.5 px-2.5 whitespace-nowrap">
                        {exp.isThirdParty ? (
                          <span className="text-[10.5px] px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">
                            {exp.thirdPartyName}
                          </span>
                        ) : (
                          <span className="text-[var(--kaxxa-muted)]">Titular</span>
                        )}
                      </td>
                      <td className="py-3.5 px-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <BankLogo name={exp.cardName} size="xs" />
                          <span className="text-[var(--kaxxa-ink)] font-medium">{exp.cardName}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-2.5 text-[var(--kaxxa-muted)] whitespace-nowrap">
                        {exp.category || '—'}
                      </td>
                      <td className="py-3.5 px-2.5 whitespace-nowrap">
                        {exp.isInstallment ? (
                          <span className="text-[10.5px] px-2.5 py-0.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] border border-[var(--kaxxa-border)] font-semibold tabular-nums">
                            {exp.currentInstallment}/{exp.totalInstallments}
                          </span>
                        ) : (
                          <span className="text-[var(--kaxxa-muted)]">À vista</span>
                        )}
                      </td>
                      <td className="py-3.5 px-2.5 text-right font-semibold text-[var(--kaxxa-ink)] whitespace-nowrap tabular-nums">
                        R$ {formatCurrency(exp.amount)}
                      </td>
                      <td className="py-3.5 px-2.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => handleEditExpense(exp)}
                            className="p-1.5 rounded-full hover:bg-[var(--kaxxa-surface)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] transition-colors"
                            title="Editar lançamento"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteCandidate(exp)}
                            className="p-1.5 rounded-full hover:bg-rose-500/15 text-[var(--kaxxa-muted)] hover:text-rose-600 transition-colors"
                            title="Excluir"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8} className="text-center py-10 text-[var(--kaxxa-muted)] text-xs">
                      Nenhum lançamento encontrado para os filtros selecionados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {isNewCardModalOpen && (
        <PortalModal>
          <div 
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0A0D14]/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 md:p-6 transition-all duration-300"
            onClick={() => setIsNewCardModalOpen(false)}
          >
            <div 
              onClick={e => e.stopPropagation()} 
              className="w-full max-w-md bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-2xl flex flex-col max-h-[85dvh] sm:max-h-[88vh] overflow-hidden my-auto animate-scale-in-center shrink-0"
            >
              <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#F8FAFC] flex justify-between items-center shrink-0">
                <h2 className="text-xs font-bold text-[#181B22] flex items-center gap-2">
                  <CreditCard size={14} className="text-[#0F6E4A]" />
                  Cadastrar Novo Cartão de Crédito
                </h2>
              </div>

              <div className="p-4 space-y-3 overflow-y-auto flex-1 custom-scrollbar">
                <div>
                  <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Nome do Cartão</label>
                  <input 
                    type="text"
                    value={newCardName}
                    onChange={(e) => setNewCardName(e.target.value)}
                    placeholder="Ex: Nubank Ultravioleta, Itaú Black..."
                    className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1.5 px-3 text-xs text-[#181B22] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F6E4A] font-medium"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Banco / Emissor</label>
                    <input
                      type="text"
                      value={newCardBank}
                      onChange={(e) => setNewCardBank(e.target.value)}
                      placeholder="Ex: Nubank, Itaú..."
                      className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1.5 px-2.5 text-xs text-[#181B22] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F6E4A] font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Últimos 4 dígitos</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={newCardLastDigits}
                      onChange={(e) => setNewCardLastDigits(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="1234"
                      className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1.5 px-2.5 text-xs text-[#181B22] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F6E4A] tabular-nums font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Limite Total (R$)</label>
                  <input 
                    type="number"
                    value={newCardLimit}
                    onChange={(e) => setNewCardLimit(e.target.value)}
                    placeholder="15000"
                    className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1.5 px-2.5 text-xs text-[#181B22] font-bold focus:outline-none focus:border-[#0F6E4A]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Dia Fechamento</label>
                    <input 
                      type="number"
                      min="1"
                      max="31"
                      value={newCardClosingDay}
                      onChange={(e) => setNewCardClosingDay(e.target.value)}
                      className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1.5 px-2.5 text-xs text-[#181B22] focus:outline-none font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Dia Vencimento</label>
                    <input 
                      type="number"
                      min="1"
                      max="31"
                      value={newCardDueDay}
                      onChange={(e) => setNewCardDueDay(e.target.value)}
                      className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1.5 px-2.5 text-xs text-[#181B22] focus:outline-none font-medium"
                    />
                  </div>
                </div>
              </div>

              <div className="px-4 py-2.5 border-t border-[#E5E7EB] bg-[#F8FAFC] flex gap-2 shrink-0">
                <button 
                  type="button"
                  onClick={() => setIsNewCardModalOpen(false)}
                  className="flex-1 px-3 py-1.5 rounded-xl border border-[#E5E7EB] text-[#181B22] font-semibold text-xs hover:bg-[#EAEAEA] transition-all"
                >
                  Cancelar
                </button>
                <button 
                  onClick={handleSaveNewCard}
                  disabled={!newCardName.trim() || newCardLastDigits.replace(/\D/g, '').length !== 4}
                  className="flex-1 px-3 py-1.5 rounded-xl bg-[#0F6E4A] text-white font-semibold text-xs hover:bg-[#0C5A3C] transition-all shadow-md active:scale-95 disabled:opacity-50"
                >
                  Salvar Cartão
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {isNewExpenseModalOpen && (
        <PortalModal>
          <div 
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0A0D14]/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 md:p-6 transition-all duration-300"
            onClick={() => { setIsNewExpenseModalOpen(false); setEditingExpense(null); }}
          >
            <div 
              onClick={e => e.stopPropagation()} 
              className="w-full max-w-md bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-2xl flex flex-col max-h-[85dvh] sm:max-h-[88vh] overflow-hidden my-auto animate-scale-in-center shrink-0"
            >
              
              <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#F8FAFC] flex justify-between items-center shrink-0">
                <h2 className="text-xs font-bold text-[#181B22] flex items-center gap-2">
                  {editingExpense ? (
                    <>
                      <Pencil size={13} className="text-[#0F6E4A]" />
                      Editar Lançamento no Cartão
                    </>
                  ) : (
                    <>
                      <Plus size={14} className="text-[#0F6E4A]" />
                      Novo Lançamento no Cartão
                    </>
                  )}
                </h2>
              </div>

              <div className="p-4 space-y-3 overflow-y-auto flex-1 custom-scrollbar">
                <div>
                  <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Cartão de Crédito</label>
                  <select 
                    value={formCardId}
                    onChange={(e) => setFormCardId(e.target.value)}
                    className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1.5 px-2.5 text-xs text-[#181B22] focus:outline-none cursor-pointer font-medium"
                  >
                    {cards.map(c => (
                      <option key={c.id} value={c.id}>{c.name} (•••• {c.lastDigits})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Descrição da Compra</label>
                  <input 
                    type="text"
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value)}
                    placeholder="Ex: iFood Almoço, Uber Viagem, Amazon..."
                    className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1.5 px-3 text-xs text-[#181B22] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F6E4A] font-medium"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Valor (R$)</label>
                    <input 
                      type="number"
                      step="0.01"
                      value={formAmount}
                      onChange={(e) => setFormAmount(e.target.value)}
                      placeholder="0,00"
                      className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1.5 px-2.5 text-xs text-[#181B22] font-bold focus:outline-none focus:border-[#0F6E4A]"
                    />
                  </div>

                  <div>
                    <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Data da Compra</label>
                    <input 
                      type="date"
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                      className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1.5 px-2.5 text-xs text-[#181B22] focus:outline-none font-medium cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Categoria</label>
                  <select 
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1.5 px-2.5 text-xs text-[#181B22] focus:outline-none cursor-pointer font-medium"
                  >
                    {categoriesList.map(c => (
                      <option key={c.id} value={c.name}>{c.label}</option>
                    ))}
                  </select>
                </div>

                {/* Opção de Compra Parcelada */}
                <div className="pt-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox"
                      checked={formIsInstallment}
                      onChange={(e) => setFormIsInstallment(e.target.checked)}
                      className="rounded border-[#CBD5E1] text-[#0F6E4A] focus:ring-0"
                    />
                    <span className="text-xs font-bold text-[#181B22]">Compra Parcelada</span>
                  </label>

                  {formIsInstallment && (
                    <div className="mt-2 pl-6 animate-fade-in-up">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-[#64748B] mb-1 font-bold">Parcela atual</label>
                          <input
                            type="number"
                            min="1"
                            max={formInstallments || '72'}
                            value={formCurrentInstallment}
                            onChange={(e) => setFormCurrentInstallment(e.target.value)}
                            className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1 px-2.5 text-xs text-[#181B22] font-bold focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-[#64748B] mb-1 font-bold">Total de parcelas</label>
                          <input
                            type="number"
                            min="2"
                            max="72"
                            value={formInstallments}
                            onChange={(e) => setFormInstallments(e.target.value)}
                            className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1 px-2.5 text-xs text-[#181B22] font-bold focus:outline-none"
                          />
                        </div>
                      </div>
                      <p className="mt-1 text-[9px] text-[#94A3B8]">A parcela atual e as próximas serão lançadas nesta fatura e nas seguintes.</p>
                    </div>
                  )}
                </div>

                {/* Opção de Lançamento de Terceiro */}
                <div className="pt-1 border-t border-[#F1F3F7]">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox"
                      checked={formIsThirdParty}
                      onChange={(e) => setFormIsThirdParty(e.target.checked)}
                      className="rounded border-[#CBD5E1] text-[#0F6E4A] focus:ring-0"
                    />
                    <span className="text-xs font-bold text-[#181B22]">Compra de Terceiro / Amigo</span>
                  </label>

                  {formIsThirdParty && (
                    <div className="mt-2 pl-6 space-y-2 animate-fade-in-up">
                      <div>
                        <label className="block text-[10px] text-[#64748B] mb-1 font-bold">Nome da Pessoa Responsável</label>
                        {registeredThirdParties.length > 0 ? (
                          <select 
                            value={formThirdPartyName}
                            onChange={(e) => setFormThirdPartyName(e.target.value)}
                            className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1 px-2.5 text-xs text-[#181B22] font-medium"
                          >
                            <option value="">Selecione ou digite um nome...</option>
                            {registeredThirdParties.map(p => (
                              <option key={p} value={p}>{p}</option>
                            ))}
                          </select>
                        ) : null}
                        <input 
                          type="text"
                          value={formThirdPartyName}
                          onChange={(e) => setFormThirdPartyName(e.target.value)}
                          placeholder="Ex: Lucas Ferreira, Rodrigo..."
                          className="w-full mt-1 bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1 px-2.5 text-xs text-[#181B22] font-medium placeholder:text-[#94A3B8]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="px-4 py-2.5 border-t border-[#E5E7EB] bg-[#F8FAFC] flex gap-2 shrink-0">
                <button 
                  type="button"
                  onClick={() => setIsNewExpenseModalOpen(false)}
                  className="flex-1 px-3 py-1.5 rounded-xl border border-[#E5E7EB] text-[#181B22] font-semibold text-xs hover:bg-[#EAEAEA] transition-all"
                >
                  Cancelar
                </button>
                <button 
                  onClick={handleSaveExpense}
                  disabled={!formDesc.trim() || (parseFloat(formAmount.replace(',', '.')) || 0) <= 0}
                  className="flex-1 px-3 py-1.5 rounded-xl bg-[#0F6E4A] text-white font-semibold text-xs hover:bg-[#0C5A3C] transition-all shadow-md active:scale-95 disabled:opacity-50"
                >
                  {editingExpense ? 'Salvar Alterações' : 'Adicionar Compra'}
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {isPaymentModalOpen && paymentTargetCard && (
        <PortalModal>
          <div 
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0A0D14]/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 md:p-6 transition-all duration-300"
            onClick={() => { setIsPaymentModalOpen(false); setPaymentTargetCard(null); }}
          >
            <div 
              onClick={e => e.stopPropagation()} 
              className="w-full max-w-sm bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-2xl flex flex-col max-h-[85dvh] sm:max-h-[88vh] overflow-hidden my-auto animate-scale-in-center shrink-0"
            >
              <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#F8FAFC] flex justify-between items-center shrink-0">
                <h2 className="text-xs font-bold text-[#181B22] flex items-center gap-2">
                  <CheckCheck size={14} className="text-[#0F6E4A]" />
                  Registrar Pagamento de Fatura
                </h2>
              </div>

              <div className="p-4 space-y-3 overflow-y-auto flex-1 custom-scrollbar">
                <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E5E7EB] flex items-center justify-between">
                  <div>
                    <p className="text-[10px] text-[#64748B] font-medium">{paymentTargetCard.name}</p>
                    <p className="text-sm font-extrabold text-[#181B22]">
                      R$ {formatCurrency(getCardStatusData(paymentTargetCard).cardTotalDue)}
                    </p>
                  </div>
                  <BankLogo name={paymentTargetCard.bank || paymentTargetCard.name} size="sm" />
                </div>

                <div>
                  <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Modalidade de Pagamento</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button 
                      type="button" 
                      onClick={() => setPaymentMode('TOTAL')}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
                        paymentMode === 'TOTAL'
                          ? 'border-[#0F6E4A]/30 bg-[#0F6E4A]/10 text-[#0F6E4A]'
                          : 'border-[#E5E7EB] bg-[#F8FAFC] text-[#64748B] hover:border-[#CBD5E1]'
                      }`}
                    >
                      Valor Total
                    </button>
                    <button 
                      type="button" 
                      onClick={() => setPaymentMode('PARTIAL')}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
                        paymentMode === 'PARTIAL'
                          ? 'border-[#0F6E4A]/30 bg-[#0F6E4A]/10 text-[#0F6E4A]'
                          : 'border-[#E5E7EB] bg-[#F8FAFC] text-[#64748B] hover:border-[#CBD5E1]'
                      }`}
                    >
                      Valor Parcial
                    </button>
                  </div>
                </div>

                {paymentMode === 'PARTIAL' && (
                  <div>
                    <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Valor Pago (R$)</label>
                    <input 
                      type="number" 
                      step="0.01"
                      value={customPaymentAmount}
                      onChange={(e) => setCustomPaymentAmount(e.target.value)}
                      placeholder="0,00"
                      className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-1.5 px-3 text-xs text-[#181B22] focus:outline-none font-bold"
                    />
                  </div>
                )}
              </div>

              <div className="px-4 py-2.5 border-t border-[#E5E7EB] bg-[#F8FAFC] flex gap-2 shrink-0">
                <button 
                  type="button" 
                  onClick={() => setIsPaymentModalOpen(false)}
                  className="flex-1 px-3 py-1.5 rounded-xl border border-[#E5E7EB] text-[#181B22] font-semibold text-xs hover:bg-[#EAEAEA] transition-all"
                >
                  Cancelar
                </button>
                <button 
                  type="button" 
                  onClick={handleConfirmPayment}
                  className="flex-1 px-3 py-1.5 rounded-xl bg-[#0F6E4A] text-white font-semibold text-xs hover:bg-[#0C5A3C] transition-all shadow-md active:scale-95"
                >
                  Confirmar Quitação
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {isImportModalOpen && (
        <PortalModal>
          <div 
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0A0D14]/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 md:p-6 transition-all duration-300"
            onClick={() => setIsImportModalOpen(false)}
          >
            <div 
              onClick={e => e.stopPropagation()} 
              className="w-full max-w-xl bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-2xl flex flex-col max-h-[85dvh] sm:max-h-[88vh] overflow-hidden my-auto animate-scale-in-center shrink-0"
            >
              <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#F8FAFC] flex justify-between items-center shrink-0">
                <h2 className="text-xs font-bold text-[#181B22] flex items-center gap-2">
                  <Upload size={14} className="text-[#0F6E4A]" />
                  Importar Fatura de Cartão
                </h2>
              </div>

              <input 
                type="file" 
                ref={fileInputRef} 
                accept=".pdf,.ofx,.csv,.xlsx,.xls,.txt" 
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleProcessFile(e.target.files[0]);
                  }
                }} 
                className="hidden" 
              />

              <div className="p-4 space-y-3 overflow-y-auto flex-1 custom-scrollbar">
                {importStep === 1 ? (
                  <div>
                    <div className="mb-3">
                      <label className="block text-[10.5px] text-[#64748B] mb-1 font-bold">Selecione o Cartão Destino</label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {cards.map(c => (
                          <button 
                            key={c.id} 
                            type="button" 
                            onClick={() => setImportCardId(c.id)}
                            className={`p-2.5 rounded-xl border flex items-center gap-2 text-left transition-all ${
                              importCardId === c.id 
                                ? 'border-[#0F6E4A] bg-[#0F6E4A]/10 text-[#0F6E4A]' 
                                : 'border-[#E5E7EB] bg-[#F8FAFC] text-[#64748B] hover:border-[#CBD5E1]'
                            }`}
                          >
                            <BankLogo name={c.bank || c.name} size="xs" />
                            <div className="min-w-0">
                              <p className="text-[11px] font-bold text-[#181B22] truncate">{c.name.split(' ')[0]}</p>
                              <p className="text-[8.5px] text-[#64748B] truncate">•••• {c.lastDigits}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div 
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                          handleProcessFile(e.dataTransfer.files[0]);
                        }
                      }}
                      className="border-2 border-dashed border-[#CBD5E1] hover:border-[#0F6E4A] rounded-2xl p-6 text-center cursor-pointer transition-all bg-[#F8FAFC] hover:bg-[#0F6E4A]/[0.03] group"
                    >
                      <div className="w-12 h-12 rounded-full bg-[#0F6E4A]/10 text-[#0F6E4A] flex items-center justify-center mx-auto mb-2 border border-[#0F6E4A]/20 group-hover:scale-105 transition-transform">
                        <FileSpreadsheet size={22} />
                      </div>
                      <h3 className="text-xs font-bold text-[#181B22] mb-0.5">Clique ou arraste o arquivo da fatura</h3>
                      <p className="text-[10px] text-[#64748B] mb-3">Suporta arquivos PDF, OFX, CSV, Excel ou TXT</p>
                      <button 
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          fileInputRef.current?.click();
                        }}
                        className="px-4 py-2 rounded-xl bg-[#0F6E4A] hover:bg-[#0C5A3C] text-white text-xs font-bold transition-all shadow-md active:scale-95"
                      >
                        Selecionar Arquivo do Computador
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-[#F8FAFC] border border-[#E5E7EB] rounded-xl">
                      <div>
                        <h4 className="text-xs font-bold text-[#181B22] flex items-center gap-1.5">
                          Lançamentos Detectados ({extractedImports.length})
                          {uploadFileName && <span className="text-[9.5px] font-normal text-[#64748B]">({uploadFileName})</span>}
                        </h4>
                        <p className="text-[9.5px] text-[#64748B]">Defina a categoria e o responsável (pessoa) para cada compra</p>
                      </div>
                      
                      {/* Atribuir responsável em lote */}
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <span className="text-[#64748B] font-semibold whitespace-nowrap">Atribuir a todos:</span>
                        <select 
                          onChange={(e) => {
                            const targetResp = e.target.value;
                            if (targetResp) {
                              setExtractedImports(prev => prev.map(p => ({ ...p, thirdPartyName: targetResp })));
                            }
                          }}
                          className="bg-white border border-[#E5E7EB] rounded-lg py-1 px-2 text-[10px] text-[#181B22] font-bold focus:outline-none cursor-pointer"
                        >
                          <option value="">-- Escolher --</option>
                          <option value="Titular (Você)">Titular (Você)</option>
                          {registeredThirdParties.map(tp => (
                            <option key={tp} value={tp}>{tp}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2 max-h-[50vh] overflow-y-auto custom-scrollbar">
                      {extractedImports.map((item) => (
                        <div key={item.id} className="p-3 bg-[#FFFFFF] rounded-xl border border-[#E5E7EB] shadow-xs flex flex-col gap-2 hover:border-[#0F6E4A]/30 transition-all">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <input 
                                type="checkbox" 
                                checked={item.checked}
                                onChange={() => setExtractedImports(prev => prev.map(p => p.id === item.id ? { ...p, checked: !p.checked } : p))}
                                className="rounded accent-[#0F6E4A] w-4 h-4 cursor-pointer shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="font-bold text-[#181B22] text-xs truncate">{item.description}</p>
                                <p className="text-[9.5px] text-[#64748B]">{item.date.split('-').reverse().join('/')} {item.installmentText && `• Parcela ${item.installmentText}`}</p>
                              </div>
                            </div>

                            <span className="font-extrabold text-[#181B22] text-xs shrink-0">
                              R$ {formatCurrency(item.amount)}
                            </span>
                          </div>

                          {/* Linha de Filtros: Categoria + Responsável (Pessoa) */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-[#F1F3F7]">
                            <div>
                              <label className="block text-[9px] text-[#94A3B8] font-bold uppercase tracking-wider mb-0.5">Categoria</label>
                              <select 
                                value={item.category}
                                onChange={(e) => {
                                  const newCat = e.target.value;
                                  setExtractedImports(prev => prev.map(p => p.id === item.id ? { ...p, category: newCat } : p));
                                }}
                                className="w-full bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg py-1 px-2 text-[10.5px] text-[#181B22] focus:outline-none cursor-pointer font-medium"
                              >
                                {categoriesList.map(cat => (
                                  <option key={cat.id} value={cat.name}>{cat.label}</option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block text-[9px] text-[#94A3B8] font-bold uppercase tracking-wider mb-0.5">Responsável / Pessoa</label>
                              <select 
                                value={item.thirdPartyName || 'Titular (Você)'}
                                onChange={(e) => {
                                  const newResp = e.target.value;
                                  setExtractedImports(prev => prev.map(p => p.id === item.id ? { ...p, thirdPartyName: newResp } : p));
                                }}
                                className="w-full bg-[#F8FAFC] border border-[#E5E7EB] rounded-lg py-1 px-2 text-[10.5px] text-[#181B22] focus:outline-none cursor-pointer font-medium"
                              >
                                <option value="Titular (Você)">Titular (Você)</option>
                                {registeredThirdParties.map(tp => (
                                  <option key={tp} value={tp}>{tp}</option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="px-4 py-2.5 border-t border-[#E5E7EB] bg-[#F8FAFC] flex gap-2 shrink-0">
                <button 
                  type="button" 
                  onClick={() => {
                    setIsImportModalOpen(false);
                    setImportStep(1);
                  }}
                  className="flex-1 px-3 py-1.5 rounded-xl border border-[#E5E7EB] text-[#181B22] font-semibold text-xs hover:bg-[#EAEAEA] transition-all"
                >
                  Cancelar
                </button>
                {importStep === 2 && (
                  <button 
                    type="button" 
                    onClick={handleConfirmImport}
                    className="flex-1 px-3 py-1.5 rounded-xl bg-[#0F6E4A] text-white font-semibold text-xs hover:bg-[#0C5A3C] transition-all shadow-md active:scale-95"
                  >
                    Salvar na Fatura ({extractedImports.filter(i => i.checked).length})
                  </button>
                )}
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {deleteCandidate && (
        <PortalModal>
          <div 
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0A0D14]/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 md:p-6 transition-all duration-300"
            onClick={() => setDeleteCandidate(null)}
          >
            <div 
              onClick={e => e.stopPropagation()} 
              className="w-full max-w-sm bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-2xl p-5 space-y-4 text-center my-auto animate-scale-in-center flex flex-col max-h-[85dvh] sm:max-h-[88vh] shrink-0"
            >
              <div className="w-10 h-10 rounded-full bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
                <Trash2 size={18} />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#181B22]">Remover Lançamento?</h3>
                <p className="text-xs text-[#64748B]">
                  Tem certeza que deseja excluir <strong>{deleteCandidate.description}</strong> (R$ {formatCurrency(deleteCandidate.amount)})?
                </p>
              </div>

              <div className="flex gap-2">
                <button 
                  type="button" 
                  onClick={() => setDeleteCandidate(null)}
                  className="flex-1 py-2 rounded-xl border border-[#E5E7EB] text-[#181B22] font-semibold text-xs hover:bg-[#F1F3F7] transition-all"
                >
                  Cancelar
                </button>
                <button 
                  type="button" 
                  onClick={() => handleDeleteExpense(deleteCandidate.id)}
                  className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition-all shadow-md active:scale-95"
                >
                  Excluir
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

    </>
  );
}
