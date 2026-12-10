'use client';

import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { 
  ArrowDown, 
  ArrowUp, 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  Search, 
  Upload, 
  Wallet, 
  X, 
  Trash2, 
  FileSpreadsheet,
  ArrowRightLeft,
  CreditCard,
  UserCheck,
  Landmark,
  Pencil,
  Settings
} from 'lucide-react';
import { usePrivacy } from '@/app/contexts/PrivacyContext';
import { BankLogo } from '@/app/components/BankLogo';
import { PortalModal } from '@/app/components/PortalModal';
import { CategoryPicker } from '@/app/components/CategoryPicker';
import { transactionsService } from '@/lib/services/transactions';
import { accountsService } from '@/lib/services/accounts';
import { categoriesService } from '@/lib/services/categories';
import { thirdPartiesService } from '@/lib/services/thirdParties';
import { fixedCostsService, FixedCostItem, isFixedActiveIn, shiftMonthKey } from '@/lib/services/fixedCosts';
import { generateUuid } from '@/lib/utils/uuid';
import { MonthlyFlow, Breakdown, BarList, toSlices, makeParentResolver, type FlowPoint } from '@/app/dashboard/OverviewCharts';

const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_FULL = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const isTransferTx = (t: { category: string }) => /transfer|pagamento de fatura/i.test(t.category || '');

type CategoryOption = {
  id: string;
  name: string;
  label: string;
  parentId: string | null;
};

const getCategoryOption = (categories: CategoryOption[], name: string) =>
  categories.find(category => category.name === name);

function autoDetectTransactionCategory(text: string, type: 'EXPENSE' | 'INCOME'): string | null {
  const q = text.toLowerCase().trim();
  if (!q) return null;

  if (type === 'EXPENSE') {
    if (/uber|99|cabify|indrive|combustivel|gasolina|posto|shell|ipiranga|estacionamento|pedagio/i.test(q)) {
      return 'Transporte & Combustível';
    }
    if (/ifood|rappi|ze delivery|restaurante|padaria|mercado|carrefour|pao de acucar|assai|atacadao|mcdonald|burger|outback|spoleto|almoço|jantar|lanche|supermercado/i.test(q)) {
      return 'Alimentação & Supermercado';
    }
    if (/aluguel|condominio|iptu|enel|celesc|sabesp|copel|cemig|luz|agua|gas|internet|vivo|claro|tim|fibra/i.test(q)) {
      return 'Moradia & Contas';
    }
    if (/farmacia|drogaria|drogasil|pague menos|panvel|ultrafarma|medico|hospital|consulta|exame|dentista|unimed/i.test(q)) {
      return 'Saúde & Farmácia';
    }
    if (/netflix|spotify|amazon prime|hbo|disney|cinema|ingressos|steam|playstation|xbox|smartfit|gympass|academia/i.test(q)) {
      return 'Lazer & Assinaturas';
    }
    if (/fatura|cartao|pagamento cartao/i.test(q)) {
      return 'Pagamento de Cartão / Fatura';
    }
    if (/faculdade|escola|curso|udemy|alura|livro|livraria/i.test(q)) {
      return 'Educação';
    }
  } else {
    if (/salario|provento|folha|pagamento empresa|holerite|remuneracao/i.test(q)) {
      return 'Salário & Remuneração';
    }
    if (/dividendos|jcp|rendimento|fii|proventos|lucro/i.test(q)) {
      return 'Dividendos & Rendimentos';
    }
    if (/venda|freelance|cliente|servico|projeto|trabalho/i.test(q)) {
      return 'Vendas / Freelance';
    }
    if (/pix|transferencia|ted|doc/i.test(q)) {
      return 'Pix / Transferência Recebida';
    }
    if (/reembolso|estorno|devolucao/i.test(q)) {
      return 'Reembolso';
    }
  }
  return null;
}

interface BankAccount {
  id: string;
  name: string;
  balance: number;
}

interface TransactionItem {
  id: string | number;
  name: string;
  date: string;
  rawDate: string;
  amount: number;
  bank: string;
  category: string;
  type: 'INCOME' | 'EXPENSE';
  isThirdParty?: boolean;
  thirdPartyName?: string;
}

export default function SaldoExtratoPage() {
  const { isConcealed } = usePrivacy();

  // Modais
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<TransactionItem | null>(null);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [isPayInvoiceModalOpen, setIsPayInvoiceModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importStep, setImportStep] = useState<1 | 2>(1);
  const [selectedImportBank, setSelectedImportBank] = useState('Mercado Pago');
  const [deleteCandidate, setDeleteCandidate] = useState<TransactionItem | null>(null);
  const [selectedTransactionIds, setSelectedTransactionIds] = useState<Set<string>>(() => new Set());

  // Filtros
  const [activeTab, setActiveTab] = useState<'ALL' | 'INCOME' | 'EXPENSE' | 'THIRD_PARTY' | 'TRANSFERS'>('ALL');
  const [selectedBankFilter, setSelectedBankFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Custos Fixos Provisionados (ex: Energia R$ 80, Aluguel, Internet...)
  const [fixedCosts, setFixedCosts] = useState<FixedCostItem[]>(() =>
    typeof window !== 'undefined' ? fixedCostsService.getCachedFixedCosts() : []
  );
  const [showAddFixedCost, setShowAddFixedCost] = useState(false);
  const [newFixedName, setNewFixedName] = useState('');
  const [newFixedAmount, setNewFixedAmount] = useState('');
  const [newFixedDueDay, setNewFixedDueDay] = useState('10');
  const [confirmingFixedId, setConfirmingFixedId] = useState<string | null>(null);
  const [confirmFixedActualAmount, setConfirmFixedActualAmount] = useState('');

  useEffect(() => {
    let active = true;
    fixedCostsService.getFixedCosts().then(list => {
      if (active) setFixedCosts(list);
    });
    return () => {
      active = false;
    };
  }, []);

  // Form Novo Lançamento
  const [transactionType, setTransactionType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedBank, setSelectedBank] = useState('Nubank');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedParentCategoryId, setSelectedParentCategoryId] = useState('');
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState('');
  const [isThirdParty, setIsThirdParty] = useState(false);
  const [thirdPartyName, setThirdPartyName] = useState('');
  const [registeredThirdParties, setRegisteredThirdParties] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      return thirdPartiesService.getCachedPeople().map(p => p.name);
    } catch {
      return [];
    }
  });

  // Form Transferência entre Contas
  const [transferOrigin, setTransferOrigin] = useState('Nubank');
  const [transferDest, setTransferDest] = useState('Banco Inter');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferDate, setTransferDate] = useState(new Date().toISOString().split('T')[0]);

  // Form Pagar Fatura com Saldo
  const [payCardName, setPayCardName] = useState('Nubank Ultravioleta');
  const [payOriginBank, setPayOriginBank] = useState('Nubank');
  const [payAmount, setPayAmount] = useState('2450.00');
  const [payDate, setPayDate] = useState(new Date().toISOString().split('T')[0]);

  // Lista de Bancos (inicia com cache local para exibição instantânea a 0ms no F5)
  const [banks, setBanks] = useState<BankAccount[]>(() => {
    if (typeof window === 'undefined') return [];
    const cached = accountsService.getCachedAccounts();
    if (!cached || cached.length === 0) return [];
    return cached.map(a => ({
      id: a.id,
      name: a.name,
      balance: a.balance
    }));
  });

  // Carrossel de Bancos
  const [bankCarouselIndex, setBankCarouselIndex] = useState(0);
  const visibleBanksCount = 3;
  const maxCarouselIndex = Math.max(0, banks.length - visibleBanksCount);

  const nextBankSlide = () => {
    setBankCarouselIndex(prev => Math.min(maxCarouselIndex, prev + visibleBanksCount));
  };

  const prevBankSlide = () => {
    setBankCarouselIndex(prev => Math.max(0, prev - visibleBanksCount));
  };

  // Gerenciamento Rápido de Contas (Saldo Inicial / Excluir)
  const [accountToManage, setAccountToManage] = useState<{ id: string; name: string; balance: number } | null>(null);
  const [editAccountBalance, setEditAccountBalance] = useState('');
  const [isManagingAccount, setIsManagingAccount] = useState(false);

  // Lista de Transações de Conta (exclui compras lançadas em Faturas de Cartão!)
  const [transactions, setTransactions] = useState<TransactionItem[]>(() => {
    if (typeof window === 'undefined') return [];
    const cached = transactionsService.getCachedTransactions();
    if (!cached || cached.length === 0) return [];
    const cachedAccMap = new Map(accountsService.getCachedAccounts().map(a => [a.id, a.name]));
    return cached
      .filter(t => !t.credit_card_id)
      .map(t => ({
        id: t.id,
        name: t.description,
        date: t.date ? new Date(t.date + 'T12:00:00').toLocaleDateString('pt-BR') : 'Hoje',
        rawDate: t.date,
        amount: t.type === 'EXPENSE' ? -Math.abs(t.amount) : Math.abs(t.amount),
        bank: cachedAccMap.get(t.account_id || '') || 'Conta Corrente',
        category: t.category_name || 'Geral',
        type: t.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
        isThirdParty: !!t.third_party_name,
        thirdPartyName: t.third_party_name
      }));
  });

  const [expenseCategories, setExpenseCategories] = useState<CategoryOption[]>([]);
  const [incomeCategories, setIncomeCategories] = useState<CategoryOption[]>([]);

  const selectCategory = (name: string, categories: CategoryOption[]) => {
    const option = getCategoryOption(categories, name);
    setSelectedCategory(name);
    setSelectedParentCategoryId(option?.parentId || option?.id || '');
    setSelectedSubcategoryId(option?.parentId ? option.id : '');
  };

  // Carregar dados reais do Supabase
  useEffect(() => {
    async function loadData() {
      try {
        const [dbAccounts, dbTransactions, dbCategories, dbPeople] = await Promise.all([
          accountsService.fetchAccounts(),
          transactionsService.fetchTransactions(5000),
          categoriesService.fetchCategories(),
          thirdPartiesService.fetchPeople(),
        ]);

        if (dbPeople && dbPeople.length > 0) {
          const names = dbPeople.map(p => p.name).filter(Boolean);
          setRegisteredThirdParties(names);
          setThirdPartyName(prev => (prev && names.includes(prev) ? prev : names[0] || ''));
        } else {
          setRegisteredThirdParties([]);
        }

        const categoryMap = new Map((dbCategories || []).map(category => [category.id, category]));
        const toConfiguredOptions = (type: 'EXPENSE' | 'INCOME'): CategoryOption[] => (dbCategories || [])
          .filter(category => category.type === type)
          .sort((a, b) => Number(Boolean(a.parent_id)) - Number(Boolean(b.parent_id)) || a.name.localeCompare(b.name))
          .map(category => ({
            id: category.id,
            name: category.name,
            parentId: category.parent_id || null,
            label: category.parent_id && categoryMap.get(category.parent_id)
              ? `${categoryMap.get(category.parent_id)!.name} / ${category.name}`
              : category.name
          }));
        const configuredExpenses = toConfiguredOptions('EXPENSE');
        const configuredIncomes = toConfiguredOptions('INCOME');
        setExpenseCategories(configuredExpenses);
        setIncomeCategories(configuredIncomes);
        const availableCategories = transactionType === 'EXPENSE' ? configuredExpenses : configuredIncomes;
        const currentCategory = availableCategories.some(category => category.name === selectedCategory)
          ? selectedCategory
          : availableCategories[0]?.name || '';
        const currentOption = getCategoryOption(availableCategories, currentCategory);
        setSelectedCategory(currentCategory);
        setSelectedParentCategoryId(currentOption?.parentId || currentOption?.id || '');
        setSelectedSubcategoryId(currentOption?.parentId ? currentOption.id : '');

        if (dbAccounts && dbAccounts.length > 0) {
          setBanks(dbAccounts.map(a => ({
            id: a.id,
            name: a.name,
            balance: a.balance
          })));
        } else {
          setBanks([]);
        }

        if (dbTransactions !== null) {
          const accountNames = new Map((dbAccounts || []).map(account => [account.id, account.name]));
          setTransactions(
            dbTransactions
              .filter(t => !t.credit_card_id)
              .map(t => ({
                id: t.id,
                name: t.description,
                date: t.date ? new Date(t.date + 'T12:00:00').toLocaleDateString('pt-BR') : 'Hoje',
                rawDate: t.date,
                amount: t.type === 'EXPENSE' ? -Math.abs(t.amount) : Math.abs(t.amount),
                bank: accountNames.get(t.account_id || '') || 'Conta Corrente',
                category: t.category_name || 'Geral',
                type: t.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
                isThirdParty: !!t.third_party_name,
                thirdPartyName: t.third_party_name
              }))
          );
        }
      } catch (err) {
        console.error('Erro ao carregar dados do Supabase:', err);
      }
    }
    loadData();
    const handleRefresh = () => {
      loadData();
    };
    window.addEventListener('kaxxa_refresh_data', handleRefresh);
    return () => {
      window.removeEventListener('kaxxa_refresh_data', handleRefresh);
    };
  }, []);

  // Simulação de Importação
  const [extractedExtrato, setExtractedExtrato] = useState([
    { id: 'ex-1', checked: true, name: 'Recebimento de Cliente Pix', date: '2026-10-12', amount: 800.00, type: 'INCOME' as const, originBank: 'Mercado Pago', category: '' },
    { id: 'ex-2', checked: true, name: 'iFood Restaurante', date: '2026-10-11', amount: -76.50, type: 'EXPENSE' as const, originBank: 'Mercado Pago', category: '' },
    { id: 'ex-3', checked: true, name: 'Pagamento de Fatura', date: '2026-10-10', amount: -1450.00, type: 'EXPENSE' as const, originBank: 'Mercado Pago', category: '' },
    { id: 'ex-4', checked: true, name: 'Depósito em Conta', date: '2026-10-09', amount: 2400.00, type: 'INCOME' as const, originBank: 'Mercado Pago', category: '' },
  ]);

  const formatCurrency = (val: number) => {
    if (isConcealed) return '•••••';
    return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const totalBalance = useMemo(() => banks.reduce((acc, curr) => acc + curr.balance, 0), [banks]);

  const totalIncome = useMemo(() => {
    return transactions.filter(t => t.type === 'INCOME').reduce((acc, t) => acc + t.amount, 0);
  }, [transactions]);

  const totalExpense = useMemo(() => {
    return transactions.filter(t => t.type === 'EXPENSE').reduce((acc, t) => acc + Math.abs(t.amount), 0);
  }, [transactions]);

  const netBalance = totalIncome - totalExpense;

  // Gráficos: últimos 12 meses de entradas x saídas e categorias do mês atual
  const flowPoints = useMemo<FlowPoint[]>(() => {
    const now = new Date();
    const pts: FlowPoint[] = [];
    const idx = new Map<string, number>();
    for (let k = 11; k >= 0; k--) {
      const d = new Date(now.getFullYear(), now.getMonth() - k, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      idx.set(key, pts.length);
      pts.push({ key, label: MONTHS_SHORT[d.getMonth()], fullLabel: `${MONTHS_FULL[d.getMonth()]} de ${d.getFullYear()}`, income: 0, expense: 0, current: k === 0 });
    }
    transactions.forEach(t => {
      if (isTransferTx(t)) return;
      const i = idx.get((t.rawDate || '').slice(0, 7));
      if (i === undefined) return;
      if (t.type === 'INCOME') pts[i].income += Math.abs(t.amount);
      else pts[i].expense += Math.abs(t.amount);
    });
    return pts;
  }, [transactions]);

  const monthCategories = useMemo(() => {
    const now = new Date();
    const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const toParent = makeParentResolver(expenseCategories);
    return toSlices(transactions
      .filter(t => t.type === 'EXPENSE' && !isTransferTx(t) && (t.rawDate || '').startsWith(key))
      .map(t => ({ name: toParent(t.category), amount: Math.abs(t.amount) })));
  }, [transactions, expenseCategories]);

  const flowAverages = useMemo(() => {
    const withData = flowPoints.filter(p => p.income > 0 || p.expense > 0);
    const n = Math.max(1, withData.length);
    return {
      income: withData.reduce((s, p) => s + p.income, 0) / n,
      expense: withData.reduce((s, p) => s + p.expense, 0) / n,
    };
  }, [flowPoints]);
  const money0 = (v: number) => (isConcealed ? '•••' : v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }));

  const [accountError, setAccountError] = useState('');
  const [isQuickAccountOpen, setIsQuickAccountOpen] = useState(false);
  const [quickAccountName, setQuickAccountName] = useState('');
  const [quickAccountType, setQuickAccountType] = useState('CHECKING');
  const [quickAccountBalance, setQuickAccountBalance] = useState('0');
  const [creatingQuickAccount, setCreatingQuickAccount] = useState(false);

  // Criar conta rapidamente dentro do próprio popup de lançamento
  const handleQuickCreateAccount = async () => {
    const cleanName = quickAccountName.trim();
    if (!cleanName || creatingQuickAccount) return;
    setCreatingQuickAccount(true);
    try {
      const parsedBal = parseFloat(quickAccountBalance.replace(',', '.')) || 0;
      const created = await accountsService.createAccount({
        name: cleanName,
        type: quickAccountType,
        balance: parsedBal,
      });
      if (created) {
        setBanks(prev => [
          ...prev.filter(b => b.id !== created.id),
          { id: created.id, name: created.name, balance: Number(created.balance ?? parsedBal) },
        ]);
        setSelectedBank(created.name);
        setAccountError('');
        setQuickAccountName('');
        setQuickAccountBalance('0');
        setIsQuickAccountOpen(false);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('kaxxa_refresh_data'));
        }
      }
    } catch (err) {
      console.error('Erro ao criar conta rápida:', err);
    } finally {
      setCreatingQuickAccount(false);
    }
  };

  // Abertura para Novo Lançamento
  const handleOpenNewTransaction = () => {
    setEditingTransaction(null);
    setTransactionType('EXPENSE');
    setDescription('');
    setAmount('');
    setDate(new Date().toISOString().split('T')[0]);
    setSelectedBank('');
    setAccountError('');
    setIsQuickAccountOpen(banks.length === 0);
    setQuickAccountName('');
    setQuickAccountBalance('0');
    selectCategory(expenseCategories[0]?.name || '', expenseCategories);
    setIsThirdParty(false);
    setThirdPartyName(registeredThirdParties[0] || '');
    setIsModalOpen(true);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('novo') === '1') {
      handleOpenNewTransaction();
      window.history.replaceState({}, '', window.location.pathname);
    }
    const onQuickCreate = (e: Event) => {
      if ((e as CustomEvent<string>).detail === '/dashboard/transacoes') {
        handleOpenNewTransaction();
      }
    };
    window.addEventListener('kaxxa_quick_create', onQuickCreate);
    return () => window.removeEventListener('kaxxa_quick_create', onQuickCreate);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Abertura para Edição de Lançamento
  const handleEditTransaction = (tx: TransactionItem) => {
    setEditingTransaction(tx);
    setTransactionType(tx.type);
    setDescription(tx.name);
    setAmount(Math.abs(tx.amount).toString());
    setDate(tx.rawDate || new Date().toISOString().split('T')[0]);
    setSelectedBank(banks.some(b => b.name === tx.bank) ? tx.bank : '');
    setAccountError('');
    setIsQuickAccountOpen(false);
    selectCategory(tx.category, tx.type === 'EXPENSE' ? expenseCategories : incomeCategories);
    setIsThirdParty(!!tx.isThirdParty);
    setThirdPartyName(tx.thirdPartyName || registeredThirdParties[0] || '');
    setIsModalOpen(true);
  };

  // Salvar Lançamento
  const handleSaveTransaction = async () => {
    const parsedAmount = parseFloat(amount.replace(',', '.')) || 0;
    const isThirdPartyExpense = transactionType === 'EXPENSE' && isThirdParty;
    if (parsedAmount <= 0 || (!isThirdPartyExpense && !selectedCategory)) return;

    const matchedBank = banks.find(bank => bank.name === selectedBank);
    if (!selectedBank || !matchedBank) {
      setAccountError(
        banks.length === 0
          ? 'Você ainda não possui nenhuma conta cadastrada. Crie uma conta abaixo antes de salvar.'
          : 'Selecione obrigatoriamente uma conta bancária para este lançamento.'
      );
      if (banks.length === 0) setIsQuickAccountOpen(true);
      return;
    }
    setAccountError('');

    const finalAmount = transactionType === 'EXPENSE' ? -parsedAmount : parsedAmount;
    const categoryName = isThirdPartyExpense ? 'Terceiros' : selectedCategory;

    if (editingTransaction) {
      const accountId = matchedBank.id;
      const saved = await transactionsService.updateTransaction(editingTransaction.id.toString(), {
        description: description.trim() || (transactionType === 'INCOME' ? 'Entrada Avulsa' : 'Saída Avulsa'),
        amount: parsedAmount,
        date,
        type: transactionType,
        account_id: accountId,
        category_name: categoryName,
        third_party_name: isThirdParty ? thirdPartyName : undefined,
        is_paid: true
      });
      if (!saved) return;
      setTransactions(prev => prev.map(t => {
        if (t.id === editingTransaction.id) {
          return {
            ...t,
            name: description.trim() || (transactionType === 'INCOME' ? 'Entrada Avulsa' : 'Saída Avulsa'),
            rawDate: date,
            amount: finalAmount,
            bank: selectedBank,
            category: categoryName,
            type: transactionType,
            isThirdParty: isThirdParty,
            thirdPartyName: isThirdParty ? thirdPartyName : undefined
          };
        }
        return t;
      }));

      setBanks(prev => prev.map(b => {
        let newBal = b.balance;
        if (b.name === editingTransaction.bank) {
          if (editingTransaction.type === 'INCOME') {
            newBal -= editingTransaction.amount;
          } else {
            newBal += Math.abs(editingTransaction.amount);
          }
        }
        if (b.name === selectedBank) {
          if (transactionType === 'INCOME') {
            newBal += parsedAmount;
          } else {
            newBal -= parsedAmount;
          }
        }
        return { ...b, balance: newBal };
      }));
    } else {
      const bankAccount = matchedBank;
      let newId: string | number = Date.now();

      const saveTx = async () => {
        const accountId = bankAccount.id;

        const saved = await transactionsService.createTransaction({
          description: description.trim() || (transactionType === 'INCOME' ? 'Entrada Avulsa' : 'Saída Avulsa'),
          amount: parsedAmount,
          date: date,
          type: transactionType,
          account_id: accountId,
          category_name: categoryName,
          third_party_name: isThirdParty ? thirdPartyName : undefined,
          is_paid: true
        });

        if (saved) {
          setTransactions(prev => prev.map(item => item.id === newId ? { ...item, id: saved.id } : item));
          window.dispatchEvent(new CustomEvent('kaxxa_refresh_data'));
        }
      };

      await saveTx();

      const newTx: TransactionItem = {
        id: newId,
        name: description.trim() || (transactionType === 'INCOME' ? 'Entrada Avulsa' : 'Saída Avulsa'),
        date: 'Hoje, ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        rawDate: date,
        amount: finalAmount,
        bank: selectedBank,
        category: categoryName,
        type: transactionType,
        isThirdParty: isThirdParty,
        thirdPartyName: isThirdParty ? thirdPartyName : undefined
      };

      setBanks(prev => prev.map(b => {
        if (b.name === selectedBank) {
          return {
            ...b,
            balance: transactionType === 'INCOME' ? b.balance + parsedAmount : b.balance - parsedAmount
          };
        }
        return b;
      }));

      setTransactions(prev => [newTx, ...prev]);
    }

    setIsModalOpen(false);
    setEditingTransaction(null);
    setDescription('');
    setAmount('');
    setIsThirdParty(false);
    setThirdPartyName(registeredThirdParties[0] || '');
    const availableCategories = transactionType === 'INCOME' ? incomeCategories : expenseCategories;
    selectCategory(availableCategories[0]?.name || '', availableCategories);
  };

  // Transferência entre Contas
  const handleConfirmTransfer = async () => {
    const parsedAmount = parseFloat(transferAmount.replace(',', '.')) || 0;
    if (parsedAmount <= 0 || transferOrigin === transferDest) return;

    const originAcc = banks.find(b => b.name === transferOrigin);
    const destAcc = banks.find(b => b.name === transferDest);

    setBanks(prev => prev.map(b => {
      if (b.name === transferOrigin) {
        return { ...b, balance: b.balance - parsedAmount };
      }
      if (b.name === transferDest) {
        return { ...b, balance: b.balance + parsedAmount };
      }
      return b;
    }));

    if (destAcc?.id) {
      accountsService.updateBalance(destAcc.id, parsedAmount);
    }

    let createdId: string | number = Date.now();
    try {
      const dbTx = await transactionsService.createTransaction({
        description: `Transferência: ${transferOrigin} → ${transferDest}`,
        amount: parsedAmount,
        date: transferDate,
        type: 'EXPENSE',
        account_id: originAcc?.id,
        category_name: 'Transferência entre Contas'
      });
      if (dbTx) createdId = dbTx.id;
    } catch (err) {
      console.error('Erro ao salvar transferência no Supabase:', err);
    }

    const newTx: TransactionItem = {
      id: createdId,
      name: `Transferência: ${transferOrigin} → ${transferDest}`,
      date: 'Hoje, ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      rawDate: transferDate,
      amount: -parsedAmount,
      bank: transferOrigin,
      category: 'Transferência entre Contas',
      type: 'EXPENSE'
    };

    setTransactions(prev => [newTx, ...prev]);
    setIsTransferModalOpen(false);
    setTransferAmount('');
  };

  // Pagar Fatura com Saldo
  const handleConfirmPayInvoice = async () => {
    const parsedAmount = parseFloat(payAmount.replace(',', '.')) || 0;
    if (parsedAmount <= 0) return;

    const originAcc = banks.find(b => b.name === payOriginBank);

    setBanks(prev => prev.map(b => {
      if (b.name === payOriginBank) {
        return { ...b, balance: b.balance - parsedAmount };
      }
      return b;
    }));

    let createdId: string | number = Date.now();
    try {
      const dbTx = await transactionsService.createTransaction({
        description: `Pagamento de Fatura: ${payCardName}`,
        amount: parsedAmount,
        date: payDate,
        type: 'EXPENSE',
        account_id: originAcc?.id,
        category_name: 'Pagamento de Cartão / Fatura'
      });
      if (dbTx) createdId = dbTx.id;
    } catch (err) {
      console.error('Erro ao salvar pagamento de fatura no Supabase:', err);
    }

    const newTx: TransactionItem = {
      id: createdId,
      name: `Pagamento de Fatura: ${payCardName}`,
      date: 'Hoje, ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      rawDate: payDate,
      amount: -parsedAmount,
      bank: payOriginBank,
      category: 'Pagamento de Cartão / Fatura',
      type: 'EXPENSE'
    };

    setTransactions(prev => [newTx, ...prev]);
    setIsPayInvoiceModalOpen(false);
  };

  // Confirmar Importação
  const handleConfirmImport = async () => {
    const selectedRows = extractedExtrato.filter(r => r.checked);
    if (selectedRows.length === 0) return;

    const targetBankAcc = banks.find(b => b.name === selectedImportBank);

    let deltaBal = 0;
    const newItems: TransactionItem[] = [];

    for (let i = 0; i < selectedRows.length; i++) {
      const r = selectedRows[i];
      const absAmt = Math.abs(r.amount);
      deltaBal += r.amount;

      let dbId: string | number = Date.now() + i;
      try {
        const dbTx = await transactionsService.createTransaction({
          description: r.name,
          amount: absAmt,
          date: r.date || new Date().toISOString().split('T')[0],
          type: r.type,
          account_id: targetBankAcc?.id,
          category_name: r.category
        });
        if (dbTx) dbId = dbTx.id;
      } catch (err) {
        console.error('Erro ao salvar item importado no Supabase:', err);
      }

      newItems.push({
        id: dbId,
        name: r.name,
        date: r.date,
        rawDate: r.date || new Date().toISOString().split('T')[0],
        amount: r.amount,
        bank: selectedImportBank,
        category: r.category,
        type: r.type
      });
    }

    setBanks(prev => prev.map(b => {
      if (b.name === selectedImportBank) {
        return { ...b, balance: b.balance + deltaBal };
      }
      return b;
    }));

    setTransactions(prev => [...newItems, ...prev]);
    setIsImportModalOpen(false);
    setImportStep(1);
  };

  // Excluir Lançamento (aguarda exclusão definitiva na nuvem e limpa caches)
  const handleDeleteTransaction = async (id: string | number, quiet = false): Promise<boolean> => {
    const target = transactions.find(t => t.id === id);
    setTransactions(prev => prev.filter(t => t.id !== id));
    setDeleteCandidate(null);

    const revertedBalance = target
      ? target.type === 'INCOME' ? -target.amount : Math.abs(target.amount)
      : 0;
    if (target) {
      setBanks(prev => prev.map(b => {
        if (b.name === target.bank) {
          return { ...b, balance: b.balance + revertedBalance };
        }
        return b;
      }));
    }

    try {
      const deleted = await transactionsService.deleteTransaction(id.toString());
      if (!deleted) throw new Error('Não foi possível excluir o lançamento. Entre novamente na sua conta.');
      window.dispatchEvent(new CustomEvent('kaxxa_refresh_data'));
      return true;
    } catch (err) {
      console.error('Erro ao excluir transação no Supabase:', err);
      if (target) {
        setTransactions(prev => prev.some(tx => String(tx.id) === String(target.id)) ? prev : [target, ...prev]);
        setBanks(prev => prev.map(bank => bank.name === target.bank ? { ...bank, balance: bank.balance - revertedBalance } : bank));
      }
      if (!quiet) window.alert(`Não foi possível excluir esse lançamento. Ele continua no extrato.\n\n${(err as Error)?.message || ''}`.trim());
      return false;
    }
  };

  const handleDeleteSelectedTransactions = async () => {
    const ids = filteredTransactions.filter(tx => selectedTransactionIds.has(String(tx.id))).map(tx => tx.id);
    if (!ids.length || !window.confirm(`Excluir ${ids.length} lançamento(s) selecionado(s) do extrato? Essa ação não pode ser desfeita.`)) return;
    const results = await Promise.all(ids.map(id => handleDeleteTransaction(id, true)));
    const failedIds = ids.filter((_, index) => !results[index]).map(String);
    setSelectedTransactionIds(new Set(failedIds));
    if (failedIds.length) window.alert(`${failedIds.length} lançamento(s) não puderam ser excluídos. Eles continuam selecionados no extrato.`);
  };

  // Filtragem
  const filteredTransactions = useMemo(() => {
    return transactions.filter(t => {
      if (activeTab === 'INCOME' && t.type !== 'INCOME') return false;
      if (activeTab === 'EXPENSE' && t.type !== 'EXPENSE') return false;
      if (activeTab === 'THIRD_PARTY' && !t.isThirdParty) return false;
      if (activeTab === 'TRANSFERS' && !t.category.toLowerCase().includes('transferência') && !t.name.toLowerCase().includes('transferência')) return false;
      if (selectedBankFilter && t.bank !== selectedBankFilter) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = t.name.toLowerCase().includes(q);
        const matchesBank = t.bank.toLowerCase().includes(q);
        const matchesCategory = t.category.toLowerCase().includes(q);
        const matchesThirdParty = t.thirdPartyName && t.thirdPartyName.toLowerCase().includes(q);
        return matchesName || matchesBank || matchesCategory || matchesThirdParty;
      }
      return true;
    });
  }, [transactions, activeTab, selectedBankFilter, searchQuery]);

  useEffect(() => {
    setSelectedTransactionIds(new Set());
  }, [activeTab, selectedBankFilter, searchQuery]);

  // Efetiva um custo fixo do mês atual no extrato (vira lançamento pago e marca o mês como pago).
  const launchFixedCost = async (item: FixedCostItem, actualAmt: number) => {
    if (actualAmt <= 0) return;
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const targetBank = banks[0];
    const todayIso = now.toISOString().split('T')[0];
    if (targetBank) {
      const saved = await transactionsService.createTransaction({
        description: item.name,
        amount: actualAmt,
        date: todayIso,
        type: 'EXPENSE',
        account_id: targetBank.id,
        category_name: item.category || expenseCategories[0]?.name || 'Moradia',
        is_paid: true,
      });
      if (saved) {
        setTransactions(prev => [
          { id: saved.id, name: item.name, date: 'Hoje', rawDate: todayIso, amount: -actualAmt, bank: targetBank.name, category: item.category || 'Moradia', type: 'EXPENSE' },
          ...prev,
        ]);
        setBanks(prev => prev.map(b => (b.id === targetBank.id ? { ...b, balance: b.balance - actualAmt } : b)));
      }
    }
    const next = fixedCosts.map(fc =>
      fc.id === item.id ? { ...fc, paidMonths: { ...(fc.paidMonths || {}), [monthKey]: { amount: actualAmt, paidAt: todayIso } } } : fc
    );
    setFixedCosts(next);
    await fixedCostsService.saveFixedCosts(next);
    window.dispatchEvent(new Event('kaxxa_refresh_data'));
  };

  // Custos fixos do mês que ainda não viraram lançamento: aparecem no topo do extrato como "previsto".
  const pendingFixedRows = (() => {
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    if (activeTab === 'INCOME' || activeTab === 'TRANSFERS' || activeTab === 'THIRD_PARTY' || selectedBankFilter) return [];
    const q = searchQuery.toLowerCase().trim();
    return fixedCosts
      .filter(fc => isFixedActiveIn(fc, monthKey) && !fc.paidMonths?.[monthKey])
      .filter(fc => !q || fc.name.toLowerCase().includes(q))
      .sort((a, b) => a.dueDay - b.dueDay);
  })();


  return (
    <>
      <div className="w-full pb-12 space-y-3.5 font-sans">
        {/* BARRA DE AÇÕES COMPACTA BASE 01 v3 */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <p className="text-xs text-[var(--kaxxa-muted)] tabular-nums">
            <strong className="font-medium text-[var(--kaxxa-ink)]">{banks.length}</strong>{' '}
            {banks.length === 1 ? 'conta ativa' : 'contas ativas'} ·{' '}
            <strong className="font-medium text-[var(--kaxxa-ink)]">{transactions.length}</strong>{' '}
            {transactions.length === 1 ? 'lançamento no extrato' : 'lançamentos no extrato'}
          </p>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsTransferModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 h-[32px] rounded-[10px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] text-xs font-medium text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
            >
              <ArrowRightLeft size={13} className="kaxxa-accent-text" />
              <span>Transferir</span>
            </button>

            <button
              type="button"
              onClick={() => setIsPayInvoiceModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 h-[32px] rounded-[10px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] text-xs font-medium text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
            >
              <CreditCard size={13} className="kaxxa-accent-text" />
              <span>Pagar fatura</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsImportModalOpen(true);
                setImportStep(1);
              }}
              className="inline-flex items-center gap-1.5 px-3 h-[32px] rounded-[10px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border-strong)] text-xs font-medium text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
            >
              <Upload size={13} className="text-[var(--kaxxa-muted)]" />
              <span>Importar</span>
            </button>

            <button
              type="button"
              onClick={handleOpenNewTransaction}
              className="inline-flex items-center gap-1.5 px-3.5 h-[32px] rounded-[10px] kaxxa-btn-primary text-xs font-medium"
            >
              <Plus size={13} strokeWidth={2.2} />
              <span>Novo lançamento</span>
            </button>
          </div>
        </header>

        <div className="kx-analytics">
          <section className="ov-sec">
            <header className="ov-head">
              <h2>Entradas e saídas · 12 meses</h2>
              <span>média de R$ {money0(flowAverages.income)} entrando e R$ {money0(flowAverages.expense)} saindo por mês</span>
            </header>
            <MonthlyFlow points={flowPoints} concealed={isConcealed} />
            <div className="ov-legend">
              <span><i className="ov-sw" style={{ background: 'var(--kaxxa-accent)' }} />Entradas</span>
              <span><i className="ov-sw" style={{ background: 'var(--kaxxa-ink)', opacity: 0.72 }} />Saídas</span>
              <span><i className="ov-sw" style={{ background: 'var(--kx-warn)', height: 2 }} />Sobra do mês</span>
            </div>
          </section>
          <div>
            <section className="ov-sec">
              <header className="ov-head"><h2>Saídas do mês por categoria</h2></header>
              <Breakdown items={monthCategories.items} total={monthCategories.total} concealed={isConcealed} caption="este mês" emptyText="Sem saídas neste mês." />
            </section>
            <section className="ov-sec">
              <header className="ov-head"><h2>Saldo por conta</h2></header>
              <BarList
                concealed={isConcealed}
                emptyText="Nenhuma conta cadastrada."
                items={[...banks].sort((a, b) => b.balance - a.balance).map(b => ({ key: b.id, label: b.name, value: b.balance, color: b.balance < 0 ? 'var(--kx-danger)' : undefined }))}
              />
            </section>
          </div>
        </div>

        {/* =========================================================================
            1. FAIXA 1 BASE 01 v3: SALDO CONSOLIDADO + RÉGUA INTEGRADA & CONTAS
        ========================================================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          {/* Card Principal v3: Saldo Total em Contas + Régua de Fluxo */}
          <div className="lg:col-span-5 kaxxa-card p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-xs text-[var(--kaxxa-muted)]">Saldo total em contas</span>
                <span className="text-[11px] px-2 py-0.5 rounded-[7px] bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] tabular-nums">
                  {banks.length} {banks.length === 1 ? 'conta' : 'contas'}
                </span>
              </div>

              <div className="mt-2.5 text-[34px] sm:text-[38px] font-light tracking-[-0.045em] text-[var(--kaxxa-ink)] tabular-nums leading-none">
                <span className="text-[0.46em] text-[var(--kaxxa-muted)] mr-1.5 align-[0.62em] font-normal">R$</span>
                <span>{formatCurrency(totalBalance)}</span>
              </div>
              <p className="mt-1.5 text-xs text-[var(--kaxxa-muted)]">Disponibilidade imediata em caixa</p>
            </div>

            <div className="grid grid-cols-3 gap-px bg-[var(--kaxxa-border)] border border-[var(--kaxxa-border)] rounded-[13px] overflow-hidden">
              <div className="bg-[var(--kaxxa-surface-muted)] px-3 py-2 flex flex-col gap-0.5 min-w-0">
                <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Entradas</span>
                <strong className="text-xs sm:text-[13px] font-medium text-[#10B981] tabular-nums truncate">
                  +R$ {formatCurrency(totalIncome)}
                </strong>
              </div>
              <div className="bg-[var(--kaxxa-surface-muted)] px-3 py-2 flex flex-col gap-0.5 min-w-0">
                <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Saídas</span>
                <strong className="text-xs sm:text-[13px] font-medium text-[var(--kaxxa-ink)] tabular-nums truncate">
                  −R$ {formatCurrency(totalExpense)}
                </strong>
              </div>
              <div className="bg-[var(--kaxxa-surface-muted)] px-3 py-2 flex flex-col gap-0.5 min-w-0">
                <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Balanço</span>
                <strong
                  className={`text-xs sm:text-[13px] font-medium tabular-nums truncate ${
                    netBalance >= 0 ? 'kaxxa-accent-text' : 'text-rose-500'
                  }`}
                >
                  {netBalance >= 0 ? '+' : '−'}R$ {formatCurrency(Math.abs(netBalance))}
                </strong>
              </div>
            </div>
          </div>

          {/* Carrossel de Contas Bancárias */}
          <div className="lg:col-span-7 kaxxa-card p-4 sm:p-5 flex flex-col justify-between relative">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[var(--kaxxa-ink)] flex items-center gap-1.5">
                  <Landmark size={13} className="kaxxa-accent-text" />
                  <span>Contas bancárias</span>
                </span>
                {selectedBankFilter && (
                  <button
                    type="button"
                    onClick={() => setSelectedBankFilter(null)}
                    className="inline-flex items-center gap-1 text-[10.5px] px-2.5 py-0.5 rounded-full kaxxa-accent-bg-soft font-semibold hover:opacity-85 transition-opacity"
                  >
                    <span>Filtrado: {selectedBankFilter}</span>
                    <X size={10} />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Link
                  href="/dashboard/configuracoes?tab=contas"
                  className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors font-medium"
                  title="Gerenciar contas e saldos iniciais"
                >
                  <Settings size={11} />
                  <span className="hidden sm:inline">Gerenciar</span>
                </Link>

                {banks.length > visibleBanksCount && (
                  <div className="flex items-center gap-1 bg-[var(--kaxxa-surface-muted)] px-1.5 py-1 rounded-full border border-[var(--kaxxa-border)]">
                    <button
                      type="button"
                      onClick={prevBankSlide}
                      disabled={bankCarouselIndex === 0}
                      className="w-5 h-5 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] disabled:opacity-30 transition-colors"
                      title="Página anterior"
                    >
                      <ChevronLeft size={13} />
                    </button>

                    <div className="flex items-center gap-1 px-0.5">
                      {Array.from({ length: Math.ceil(banks.length / visibleBanksCount) }).map((_, idx) => {
                        const isActive = Math.floor(bankCarouselIndex / visibleBanksCount) === idx;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setBankCarouselIndex(idx * visibleBanksCount)}
                            className={`h-1.5 rounded-full transition-all duration-300 ${
                              isActive ? 'w-3.5 bg-[var(--kaxxa-accent)]' : 'w-1.5 bg-[var(--kaxxa-border)]'
                            }`}
                            title={`Página ${idx + 1}`}
                          />
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={nextBankSlide}
                      disabled={bankCarouselIndex >= maxCarouselIndex}
                      className="w-5 h-5 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] disabled:opacity-30 transition-colors"
                      title="Próxima página"
                    >
                      <ChevronRight size={13} />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {banks.length === 0 ? (
              <div className="rounded-2xl p-5 border border-dashed border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] text-center">
                <p className="text-xs font-medium text-[var(--kaxxa-muted)] mb-2.5">
                  Nenhuma conta bancária cadastrada ainda.
                </p>
                <Link
                  href="/dashboard/configuracoes?tab=contas"
                  className="px-3.5 py-1.5 rounded-full kaxxa-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus size={13} />
                  <span>Adicionar conta</span>
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {banks.slice(bankCarouselIndex, bankCarouselIndex + visibleBanksCount).map(bank => {
                  const pct = totalBalance > 0 ? Math.max(0, (bank.balance / totalBalance) * 100) : 0;
                  const isSelected = selectedBankFilter === bank.name;

                  return (
                    <div
                      key={bank.id}
                      onClick={() => setSelectedBankFilter(isSelected ? null : bank.name)}
                      className={`rounded-2xl p-3.5 border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                        isSelected
                          ? 'border-[var(--kaxxa-accent)] bg-[var(--kaxxa-accent-soft)] ring-1 ring-[var(--kaxxa-accent)]/40'
                          : 'bg-[var(--kaxxa-surface-muted)] border-[var(--kaxxa-border)] hover:border-[var(--kaxxa-accent)]/45'
                      }`}
                    >
                      <div className="flex justify-between items-center gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <BankLogo name={bank.name} size="xs" />
                          <h4 className="text-xs font-semibold text-[var(--kaxxa-ink)] leading-tight truncate">
                            {bank.name}
                          </h4>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[var(--kaxxa-surface)] text-[var(--kaxxa-muted)] tabular-nums">
                            {pct.toFixed(0)}%
                          </span>
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setAccountToManage({ id: bank.id, name: bank.name, balance: bank.balance });
                              setEditAccountBalance(String(bank.balance));
                            }}
                            className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface)] transition-colors"
                            title="Ajustar saldo inicial ou excluir conta"
                          >
                            <Pencil size={11} />
                          </button>
                        </div>
                      </div>

                      <div>
                        <p className="text-sm sm:text-[15px] font-semibold text-[var(--kaxxa-ink)] tracking-tight tabular-nums">
                          R$ {formatCurrency(bank.balance)}
                        </p>
                        <div className="w-full h-1.5 bg-[var(--kaxxa-surface)] rounded-full overflow-hidden mt-2">
                          <div
                            className="h-full bg-gradient-to-r from-[#0F6E4A] to-[#22C55E] rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* =========================================================================
            1B. CUSTOS FIXOS PROVISIONADOS DO MÊS (ENERGIA, ALUGUEL, INTERNET...)
        ========================================================================= */}
        {(() => {
          const nowObj = new Date();
          const currentMonthKey = `${nowObj.getFullYear()}-${String(nowObj.getMonth() + 1).padStart(2, '0')}`;
          const activeFixed = fixedCosts.filter(fc => isFixedActiveIn(fc, currentMonthKey));
          const totalProvisioned = activeFixed.reduce((sum, item) => {
            const paid = item.paidMonths?.[currentMonthKey];
            return sum + Number(paid ? paid.amount : item.estimatedAmount || 0);
          }, 0);
          const paidCount = activeFixed.filter(item => Boolean(item.paidMonths?.[currentMonthKey])).length;

          const handleAddFixed = async () => {
            const amt = parseFloat(newFixedAmount.replace(',', '.')) || 0;
            const due = Math.min(31, Math.max(1, parseInt(newFixedDueDay, 10) || 10));
            if (!newFixedName.trim() || amt <= 0) return;
            const next: FixedCostItem[] = [
              ...fixedCosts,
              {
                id: generateUuid(),
                name: newFixedName.trim(),
                estimatedAmount: amt,
                dueDay: due,
                category: 'Moradia',
                paidMonths: {},
                startMonth: currentMonthKey,
              },
            ];
            setFixedCosts(next);
            setNewFixedName('');
            setNewFixedAmount('');
            setShowAddFixedCost(false);
            await fixedCostsService.saveFixedCosts(next);
            window.dispatchEvent(new Event('kaxxa_refresh_data'));
          };

          const handleLaunchFixedToStatement = async (item: FixedCostItem) => {
            const actualAmt = parseFloat(confirmFixedActualAmount.replace(',', '.')) || item.estimatedAmount;
            await launchFixedCost(item, actualAmt);
            setConfirmingFixedId(null);
            setConfirmFixedActualAmount('');
          };

          // Remover encerra o custo a partir do próximo mês: o histórico já lançado continua no extrato.
          const handleDeleteFixed = async (id: string) => {
            const target = fixedCosts.find(fc => fc.id === id);
            if (!target) return;
            const paidThisMonth = Boolean(target.paidMonths?.[currentMonthKey]);
            const hasHistory = Object.keys(target.paidMonths || {}).length > 0;
            const endMonth = paidThisMonth ? currentMonthKey : shiftMonthKey(currentMonthKey, -1);
            const next = hasHistory
              ? fixedCosts.map(fc => (fc.id === id ? { ...fc, endMonth } : fc))
              : fixedCosts.filter(fc => fc.id !== id);
            setFixedCosts(next);
            await fixedCostsService.saveFixedCosts(next);
            window.dispatchEvent(new Event('kaxxa_refresh_data'));
          };


          return (
            <section className="kaxxa-card p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <span className="w-[2px] h-4 rounded-full bg-[var(--kaxxa-accent)] mt-1 shrink-0" />
                  <div>
                    <h3 className="text-sm font-medium text-[var(--kaxxa-ink)]">
                      Custos fixos provisionados
                    </h3>
                    <p className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
                      Previsto no mês: <strong className="text-[var(--kaxxa-ink)]">R$ {formatCurrency(totalProvisioned)}</strong> · {paidCount}/{activeFixed.length} lançados
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddFixedCost(v => !v)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] hover:text-[var(--kaxxa-accent)] text-[11px] font-medium transition-colors"
                >
                  <Plus size={12} />
                  <span>{showAddFixedCost ? 'Fechar' : 'Provisionar custo'}</span>
                </button>
              </div>

              {showAddFixedCost && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                  <input
                    type="text"
                    value={newFixedName}
                    onChange={e => setNewFixedName(e.target.value)}
                    placeholder="Ex: Energia, Aluguel, Internet..."
                    className="sm:col-span-2 rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={newFixedAmount}
                    onChange={e => setNewFixedAmount(e.target.value)}
                    placeholder="Previsto (R$ 80)"
                    className="rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)] tabular-nums focus:outline-none focus:border-[var(--kaxxa-accent)]"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={newFixedDueDay}
                      onChange={e => setNewFixedDueDay(e.target.value)}
                      placeholder="Dia"
                      className="w-16 rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-2.5 py-2 text-xs text-[var(--kaxxa-ink)] tabular-nums focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                    <button
                      type="button"
                      onClick={handleAddFixed}
                      className="flex-1 rounded-xl kaxxa-btn-primary px-3 py-2 text-xs font-medium"
                    >
                      Salvar
                    </button>
                  </div>
                </div>
              )}

              {activeFixed.length > 0 && (
                <div className="divide-y divide-[var(--kaxxa-border)] border-t border-[var(--kaxxa-border)]">
                  {activeFixed.map(item => {
                    const paidInfo = item.paidMonths?.[currentMonthKey];
                    const isConfirming = confirmingFixedId === item.id;

                    return (
                      <div key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-medium text-[var(--kaxxa-ink)]">{item.name}</span>
                          <span className="text-[11px] text-[var(--kaxxa-muted)] ml-2 tabular-nums">
                            Dia {item.dueDay} · Previsto R$ {formatCurrency(item.estimatedAmount)}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          {paidInfo ? (
                            <span className="px-2.5 py-1 rounded-full text-[10.5px] font-medium kaxxa-accent-bg-soft">
                              ✓ Pago · R$ {formatCurrency(paidInfo.amount)}
                            </span>
                          ) : isConfirming ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                step="0.01"
                                value={confirmFixedActualAmount}
                                onChange={e => setConfirmFixedActualAmount(e.target.value)}
                                className="w-24 rounded-lg bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-accent)] px-2 py-1 text-xs text-[var(--kaxxa-ink)]"
                              />
                              <button
                                type="button"
                                onClick={() => handleLaunchFixedToStatement(item)}
                                className="px-2.5 py-1 rounded-full text-[11px] font-medium kaxxa-btn-primary"
                              >
                                Lançar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmingFixedId(null)}
                                className="text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmingFixedId(item.id);
                                setConfirmFixedActualAmount(item.estimatedAmount.toFixed(2));
                              }}
                              className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] hover:text-[var(--kaxxa-accent)] transition-colors"
                            >
                              Efetivar no extrato
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteFixed(item.id)}
                            className="text-[var(--kaxxa-muted)] hover:text-rose-500 p-1"
                            title="Remover provisão"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })()}

        {/* =========================================================================
            2. EXTRATO DE ENTRADAS & SAÍDAS (ALTO CONTRASTE CLARO + ESCURO)
        ========================================================================= */}
        <section className="kaxxa-card overflow-hidden kaxxa-reveal">
          {/* Header com Filtros e Busca (Base 01 v3) */}
          <div className="p-4 border-b border-[var(--kaxxa-border)] flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
            <div className="kaxxa-v3-seg overflow-x-auto max-w-full">
              {(
                [
                  ['ALL', 'Todas'],
                  ['INCOME', 'Entradas'],
                  ['EXPENSE', 'Saídas'],
                  ['THIRD_PARTY', 'Terceiros'],
                  ['TRANSFERS', 'Transferências'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`kaxxa-v3-seg-btn ${activeTab === key ? 'kaxxa-v3-seg-btn-active' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-64">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Buscar por nome, banco ou categoria..."
                className="w-full h-[32px] rounded-[9px] bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] pl-8 pr-7 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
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

          <div className="px-4 py-2 border-b border-[var(--kaxxa-border)] flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-[var(--kaxxa-muted)] cursor-pointer">
              <input type="checkbox" aria-label="Selecionar todos os lançamentos visíveis" checked={filteredTransactions.length > 0 && filteredTransactions.every(tx => selectedTransactionIds.has(String(tx.id)))} onChange={e => setSelectedTransactionIds(e.target.checked ? new Set(filteredTransactions.map(tx => String(tx.id))) : new Set())} className="accent-emerald-600" />
              Selecionar lançamentos visíveis
            </label>
            {selectedTransactionIds.size > 0 && (
              <button type="button" onClick={handleDeleteSelectedTransactions} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-500/15">
                <Trash2 size={13} /> Excluir {selectedTransactionIds.size} selecionado(s)
              </button>
            )}
          </div>

          {/* Lista de Lançamentos */}
          <div className="divide-y divide-[var(--kaxxa-border)]">
            {pendingFixedRows.map(fc => (
              <div key={`fixed-${fc.id}`} className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 bg-[var(--kaxxa-surface-muted)]/40">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-[13px] shrink-0" />
                  <div className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 border border-dashed border-[var(--kaxxa-border-strong)] text-[var(--kaxxa-muted)]">
                    <ArrowDown size={15} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-[13px] font-semibold text-[var(--kaxxa-ink)] truncate">{fc.name}</p>
                    <p className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5">
                      Custo fixo previsto · vence dia {fc.dueDay}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs sm:text-sm font-semibold tabular-nums whitespace-nowrap text-[var(--kaxxa-muted)]">
                    - R$ {formatCurrency(fc.estimatedAmount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => launchFixedCost(fc, fc.estimatedAmount)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-medium kaxxa-btn-primary"
                    title="Lançar como pago hoje"
                  >
                    Pagar
                  </button>
                </div>
              </div>
            ))}
            {filteredTransactions.length > 0 ? (
              filteredTransactions.map(tx => {
                const isIncome = tx.type === 'INCOME';
                const isTransfer =
                  tx.category.toLowerCase().includes('transferência') ||
                  tx.name.toLowerCase().includes('transferência');

                return (
                  <div
                    key={tx.id}
                    className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-[var(--kaxxa-surface-muted)]/75 transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input type="checkbox" aria-label={`Selecionar ${tx.name}`} checked={selectedTransactionIds.has(String(tx.id))} onChange={e => setSelectedTransactionIds(prev => { const next = new Set(prev); e.target.checked ? next.add(String(tx.id)) : next.delete(String(tx.id)); return next; })} className="accent-emerald-600 shrink-0" />
                      {/* Ícone circular com contraste adaptado ao modo claro e escuro */}
                      <div
                        className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${
                          isTransfer
                            ? 'bg-sky-500/12 text-sky-600 dark:text-sky-400'
                            : isIncome
                              ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                              : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isTransfer ? (
                          <ArrowRightLeft size={15} />
                        ) : isIncome ? (
                          <ArrowUp size={15} />
                        ) : (
                          <ArrowDown size={15} />
                        )}
                      </div>

                      {/* Informações do Lançamento */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-xs sm:text-[13px] font-semibold text-[var(--kaxxa-ink)] truncate">
                            {tx.name}
                          </p>
                          {tx.isThirdParty && (
                            <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold shrink-0">
                              <UserCheck size={10} />
                              <span>{tx.thirdPartyName}</span>
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--kaxxa-muted)] mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 text-[var(--kaxxa-ink)]/85 font-medium shrink-0">
                            <BankLogo name={tx.bank} size="xs" className="w-[16px] h-[16px] text-[7px]" />
                            <span>{tx.bank}</span>
                          </span>
                          <span className="opacity-50">·</span>
                          <span className="px-2 py-0.5 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[10px] text-[var(--kaxxa-muted)] font-medium">
                            {tx.category}
                          </span>
                          <span className="opacity-50">·</span>
                          <span className="tabular-nums shrink-0">{tx.date}</span>
                        </div>
                      </div>
                    </div>

                    {/* Valor e Ações */}
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-xs sm:text-sm font-semibold tabular-nums whitespace-nowrap ${
                          isTransfer
                            ? 'text-sky-600 dark:text-sky-400'
                            : isIncome
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isTransfer ? '' : isIncome ? '+ ' : '- '}R$ {formatCurrency(Math.abs(tx.amount))}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleEditTransaction(tx)}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface)] transition-colors"
                          title="Editar lançamento"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteCandidate(tx)}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                          title="Excluir lançamento"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="py-12 px-4 text-center text-[var(--kaxxa-muted)] text-xs">
                Nenhum lançamento encontrado para os filtros selecionados.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* =========================================================================
          MODAL 1: NOVO OU EDITAR LANÇAMENTO
      ========================================================================= */}
      {isModalOpen && (
        <PortalModal>
          <div 
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 transition-all duration-200"
            onClick={() => { setIsModalOpen(false); setEditingTransaction(null); }}
          >
            <div 
              onClick={e => e.stopPropagation()} 
              className="w-full max-w-md bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] rounded-[24px] shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden my-auto kaxxa-reveal shrink-0"
            >
            
            {/* Cabeçalho Executivo Preto + Esmeralda */}
            <div className="px-5 py-3.5 bg-[#0D1613] text-white flex justify-between items-center gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#0F6E4A] text-[#34D399] flex items-center justify-center shrink-0">
                  <Wallet size={15} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold tracking-tight truncate">
                    {editingTransaction ? 'Editar lançamento' : 'Novo lançamento no saldo'}
                  </h2>
                  <p className="text-[11px] text-white/60 truncate">Preenchimento rápido em conta</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { setIsModalOpen(false); setEditingTransaction(null); }}
                className="w-7 h-7 rounded-full flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto flex-1 custom-scrollbar">
              
              {/* Tipo de Transação */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                <button 
                  type="button"
                  onClick={() => {
                    setTransactionType('EXPENSE');
                    selectCategory(expenseCategories[0]?.name || '', expenseCategories);
                  }}
                  className={`py-1.5 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                    transactionType === 'EXPENSE' 
                      ? 'bg-[#111827] dark:bg-rose-600 text-white shadow-xs' 
                      : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                  }`}
                >
                  <ArrowDown size={13} className={transactionType === 'EXPENSE' ? 'text-rose-400 dark:text-white' : ''} />
                  Saída / Despesa
                </button>

                <button 
                  type="button"
                  onClick={() => {
                    setTransactionType('INCOME');
                    selectCategory(incomeCategories[0]?.name || '', incomeCategories);
                    setIsThirdParty(false);
                  }}
                  className={`py-1.5 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                    transactionType === 'INCOME' 
                      ? 'bg-[#0F6E4A] text-white shadow-xs'
                      : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                  }`}
                >
                  <ArrowUp size={13} className={transactionType === 'INCOME' ? 'text-emerald-200' : ''} />
                  Entrada / Receita
                </button>
              </div>

              {/* Valor e Data lado a lado */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[var(--kaxxa-muted)] mb-1 font-semibold">Valor (R$)</label>
                  <input 
                    type="number" 
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0,00"
                    className="w-full bg-[var(--kaxxa-surface-muted)] border border-[#0F6E4A]/50 rounded-xl py-2 px-3 text-sm text-[var(--kaxxa-ink)] font-bold tabular-nums placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[#0F6E4A]"
                  />
                  <div className="flex flex-wrap gap-1 mt-1">
                    {[50, 100, 200, 500].map(val => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setAmount(val.toString())}
                        className="text-[9.5px] px-1.5 py-0.5 rounded-md bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] border border-[var(--kaxxa-border)] font-semibold transition-all tabular-nums"
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-[11px] text-[var(--kaxxa-muted)] font-semibold">Data</label>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setDate(new Date().toISOString().split('T')[0])}
                        className="text-[9.5px] px-1.5 py-0.5 rounded-md bg-[#0F6E4A]/12 text-[#0F6E4A] dark:text-[#34D399] font-semibold"
                      >
                        Hoje
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const d = new Date();
                          d.setDate(d.getDate() - 1);
                          setDate(d.toISOString().split('T')[0]);
                        }}
                        className="text-[9.5px] px-1.5 py-0.5 rounded-md bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] font-semibold"
                      >
                        Ontem
                      </button>
                    </div>
                  </div>
                  <input 
                    type="date" 
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] rounded-xl py-2 px-3 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A] cursor-pointer font-medium"
                  />
                </div>
              </div>

              {/* Descrição */}
              <div>
                <label className="block text-[11px] text-[var(--kaxxa-muted)] mb-1 font-semibold">Descrição</label>
                <input 
                  type="text" 
                  value={description}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDescription(val);
                    const detected = autoDetectTransactionCategory(val, transactionType);
                    const availableCategories = transactionType === 'EXPENSE' ? expenseCategories : incomeCategories;
                    if (detected && availableCategories.some(category => category.name === detected)) {
                      selectCategory(detected, availableCategories);
                    }
                  }}
                  placeholder="Ex: Supermercado, Uber, iFood, Salário..."
                  className="w-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] rounded-xl py-2 px-3 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[#0F6E4A] font-medium"
                />
              </div>

              {/* Categoria e Subcategoria com busca rápida */}
              {transactionType === 'EXPENSE' && isThirdParty ? (
                <div className="rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--kaxxa-muted)] font-semibold">Categoria</span>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold kaxxa-accent-bg-soft">
                    Terceiros (automático)
                  </span>
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] text-[var(--kaxxa-muted)] mb-1 font-semibold">
                    Categoria e subcategoria
                  </label>
                  <CategoryPicker
                    categories={transactionType === 'EXPENSE' ? expenseCategories : incomeCategories}
                    value={selectedCategory}
                    accent={transactionType === 'EXPENSE' ? 'rose' : 'green'}
                    onChange={(catName) => {
                      const availableCategories = transactionType === 'EXPENSE' ? expenseCategories : incomeCategories;
                      selectCategory(catName, availableCategories);
                    }}
                  />
                </div>
              )}

              {/* Conta Bancária (obrigatória + criação rápida no próprio popup) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[11px] text-[var(--kaxxa-muted)] font-semibold">
                    Conta Bancária <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsQuickAccountOpen(v => !v)}
                    className="text-[10.5px] font-semibold text-[#0F6E4A] dark:text-[#34D399] hover:underline flex items-center gap-1"
                  >
                    <Plus size={11} />
                    {isQuickAccountOpen ? 'Fechar' : 'Nova conta'}
                  </button>
                </div>

                {banks.length > 0 ? (
                  <select
                    value={selectedBank}
                    onChange={(e) => {
                      setSelectedBank(e.target.value);
                      if (e.target.value) setAccountError('');
                    }}
                    className={`w-full bg-[var(--kaxxa-surface-muted)] border rounded-xl py-2 px-3 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A] cursor-pointer font-medium ${
                      accountError ? 'border-rose-500 ring-1 ring-rose-500/30' : 'border-[var(--kaxxa-border)]'
                    }`}
                  >
                    <option value="">Selecione a conta bancária...</option>
                    {banks.map(b => (
                      <option key={b.id} value={b.name}>{b.name}</option>
                    ))}
                  </select>
                ) : (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                    Crie uma conta bancária abaixo para registrar este lançamento.
                  </div>
                )}

                {accountError && (
                  <p className="text-[11px] font-semibold text-rose-500">{accountError}</p>
                )}

                {isQuickAccountOpen && (
                  <div className="rounded-xl border border-[#0F6E4A]/30 bg-[var(--kaxxa-surface-muted)] p-2.5 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={quickAccountName}
                        onChange={(e) => setQuickAccountName(e.target.value)}
                        placeholder="Nome (ex: Itaú, Inter...)"
                        className="w-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] rounded-xl py-1.5 px-2.5 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A]"
                      />
                      <select
                        value={quickAccountType}
                        onChange={(e) => setQuickAccountType(e.target.value)}
                        className="w-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] rounded-xl py-1.5 px-2.5 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A]"
                      >
                        <option value="CHECKING">Conta Corrente</option>
                        <option value="SAVINGS">Poupança</option>
                        <option value="INVESTMENT">Corretora</option>
                        <option value="WALLET">Carteira / Dinheiro</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.01"
                        value={quickAccountBalance}
                        onChange={(e) => setQuickAccountBalance(e.target.value)}
                        placeholder="Saldo inicial (R$)"
                        className="flex-1 bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] rounded-xl py-1.5 px-2.5 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A]"
                      />
                      <button
                        type="button"
                        disabled={creatingQuickAccount || !quickAccountName.trim()}
                        onClick={handleQuickCreateAccount}
                        className="px-3 py-1.5 rounded-xl bg-[#0F6E4A] hover:bg-[#047857] disabled:opacity-50 text-white text-xs font-semibold shrink-0"
                      >
                        {creatingQuickAccount ? '...' : 'Salvar'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Toggle de Terceiros (apenas se for despesa) */}
              {transactionType === 'EXPENSE' && (
                <div className="rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] p-3 space-y-2">
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <div>
                      <span className="text-xs font-semibold text-[var(--kaxxa-ink)] block">Despesa de Terceiros</span>
                      <span className="text-[10.5px] text-[var(--kaxxa-muted)]">Define categoria automática e registra a receber</span>
                    </div>
                    <input 
                      type="checkbox" 
                      checked={isThirdParty}
                      onChange={(e) => setIsThirdParty(e.target.checked)}
                      className="rounded accent-[#0F6E4A] w-4 h-4 cursor-pointer shrink-0"
                    />
                  </label>

                  {isThirdParty && (
                    <div className="space-y-1.5 pt-1">
                      {registeredThirdParties.length > 0 ? (
                        <select
                          value={thirdPartyName}
                          onChange={(e) => setThirdPartyName(e.target.value)}
                          className="w-full rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] py-2 px-3 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A] font-medium"
                        >
                          <option value="">Selecione a pessoa...</option>
                          {registeredThirdParties.map(r => (
                            <option key={r} value={r}>{r}</option>
                          ))}
                        </select>
                      ) : (
                        <div className="space-y-1">
                          <input
                            type="text"
                            value={thirdPartyName}
                            onChange={(e) => setThirdPartyName(e.target.value)}
                            placeholder="Nome da pessoa..."
                            className="w-full rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] py-2 px-3 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[#0F6E4A] font-medium"
                          />
                          <p className="text-[10.5px] text-[var(--kaxxa-muted)]">
                            Cadastre em{' '}
                            <Link href="/dashboard/configuracoes?tab=terceiros" className="kaxxa-accent-text font-semibold hover:underline">
                              Ajustes → Pessoas
                            </Link>
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

            </div>

            <div className="px-4 py-3 border-t border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] flex gap-2 shrink-0">
              <button 
                type="button" 
                onClick={() => setIsModalOpen(false)}
                className="flex-1 px-3 py-2 rounded-full border border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] font-semibold text-xs transition-all"
              >
                Cancelar
              </button>
              <button 
                type="button" 
                onClick={handleSaveTransaction}
                disabled={!(transactionType === 'EXPENSE' && isThirdParty) && !selectedCategory}
                className="flex-1 px-3 py-2 rounded-full bg-[#0F6E4A] hover:bg-[#047857] text-white font-semibold text-xs transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Salvar lançamento
              </button>
            </div>

          </div>
        </div>
        </PortalModal>
      )}

      {/* =========================================================================
          MODAL 2: TRANSFERIR ENTRE CONTAS
      ========================================================================= */}
      {isTransferModalOpen && (
        <PortalModal>
          <div 
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0A0D14]/75 flex items-center justify-center p-3 sm:p-4 md:p-6 transition-all duration-300"
            onClick={() => setIsTransferModalOpen(false)}
          >
            <div 
              onClick={e => e.stopPropagation()} 
              className="w-full max-w-md bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-2xl flex flex-col max-h-[85dvh] sm:max-h-[88vh] overflow-hidden my-auto animate-scale-in-center shrink-0"
            >
              
              <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex justify-between items-center bg-[#F8FAFC] shrink-0">
                <h2 className="text-sm font-bold text-[#181B22] flex items-center gap-2">
                  <ArrowRightLeft size={15} className="text-[#0F6E4A]" />
                  Transferir entre Minhas Contas
                </h2>
              </div>

              <div className="p-5 space-y-3.5 overflow-y-auto flex-1 custom-scrollbar">
                
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1 font-bold">Conta Origem (Sai)</label>
                    <select 
                      value={transferOrigin}
                      onChange={(e) => setTransferOrigin(e.target.value)}
                      className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-2 px-3 text-xs text-[#181B22] focus:outline-none focus:border-[#0F6E4A] cursor-pointer font-medium"
                    >
                      {banks.map(b => (
                        <option key={b.id} value={b.name}>{b.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1 font-bold">Conta Destino (Entra)</label>
                    <select 
                      value={transferDest}
                      onChange={(e) => setTransferDest(e.target.value)}
                      className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-2 px-3 text-xs text-[#181B22] focus:outline-none focus:border-[#0F6E4A] cursor-pointer font-medium"
                    >
                      {banks.map(b => (
                        <option key={b.id} value={b.name}>{b.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1 font-bold">Valor (R$)</label>
                    <input 
                      type="number" 
                      step="0.01"
                      value={transferAmount}
                      onChange={(e) => setTransferAmount(e.target.value)}
                      placeholder="0,00"
                      className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-2 px-3 text-xs text-[#181B22] font-bold focus:outline-none focus:border-[#0F6E4A]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1 font-bold">Data</label>
                    <input 
                      type="date" 
                      value={transferDate}
                      onChange={(e) => setTransferDate(e.target.value)}
                      className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-2 px-3 text-xs text-[#181B22] focus:outline-none cursor-pointer font-medium"
                    />
                  </div>
                </div>

              </div>

              <div className="px-5 py-3.5 border-t border-[#E5E7EB] bg-[#F8FAFC] flex gap-2.5 shrink-0">
                <button 
                  type="button" 
                  onClick={() => setIsTransferModalOpen(false)}
                  className="flex-1 px-3 py-2 rounded-xl border border-[#E5E7EB] text-[#181B22] font-semibold text-xs hover:bg-[#EAEAEA] transition-all"
                >
                  Cancelar
                </button>
                <button 
                  type="button" 
                  onClick={handleConfirmTransfer}
                  className="flex-1 px-3 py-2 rounded-xl bg-[#0F6E4A] hover:bg-[#047857] text-white font-semibold text-xs transition-all shadow-md active:scale-95"
                >
                  Confirmar Transferência
                </button>
              </div>

            </div>
          </div>
        </PortalModal>
      )}

      {/* =========================================================================
          MODAL 3: PAGAR FATURA COM SALDO
      ========================================================================= */}
      {isPayInvoiceModalOpen && (
        <PortalModal>
          <div 
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0A0D14]/75 flex items-center justify-center p-3 sm:p-4 md:p-6 transition-all duration-300"
            onClick={() => setIsPayInvoiceModalOpen(false)}
          >
            <div 
              onClick={e => e.stopPropagation()} 
              className="w-full max-w-md bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-2xl flex flex-col max-h-[85dvh] sm:max-h-[88vh] overflow-hidden my-auto animate-scale-in-center shrink-0"
            >
              
              <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex justify-between items-center bg-[#F8FAFC] shrink-0">
                <h2 className="text-sm font-bold text-[#181B22] flex items-center gap-2">
                  <CreditCard size={15} className="text-[#22C55E]" />
                  Pagar Fatura de Cartão com Saldo
                </h2>
              </div>

              <div className="p-5 space-y-3.5 overflow-y-auto flex-1 custom-scrollbar">
                
                <div>
                  <label className="block text-[11px] text-[#64748B] mb-1 font-bold">Cartão / Fatura a Pagar</label>
                  <select 
                    value={payCardName}
                    onChange={(e) => setPayCardName(e.target.value)}
                    className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-2 px-3 text-xs text-[#181B22] focus:outline-none font-medium"
                  >
                    <option value="Nubank Ultravioleta">Nubank Ultravioleta (Fatura R$ 4.428,00)</option>
                    <option value="Inter Black">Inter Black (Fatura R$ 2.450,00)</option>
                    <option value="Santander Unique">Santander Unique (Fatura R$ 1.890,00)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[#64748B] mb-1 font-bold">Conta Bancária de Débito (De onde sai o dinheiro)</label>
                  <select 
                    value={payOriginBank}
                    onChange={(e) => setPayOriginBank(e.target.value)}
                    className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-2 px-3 text-xs text-[#181B22] focus:outline-none font-medium"
                  >
                    {banks.map(b => (
                      <option key={b.id} value={b.name}>{b.name} (Saldo: R$ {formatCurrency(b.balance)})</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1 font-bold">Valor Pago (R$)</label>
                    <input 
                      type="number" 
                      step="0.01"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className="w-full bg-[#F1F3F7] border border-[#22C55E]/30 rounded-xl py-2 px-3 text-xs text-[#22C55E] font-bold focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#64748B] mb-1 font-bold">Data do Pagamento</label>
                    <input 
                      type="date" 
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-2 px-3 text-xs text-[#181B22] focus:outline-none cursor-pointer font-medium"
                    />
                  </div>
                </div>

              </div>

              <div className="px-5 py-3.5 border-t border-[#E5E7EB] bg-[#F8FAFC] flex gap-2.5 shrink-0">
                <button 
                  type="button" 
                  onClick={() => setIsPayInvoiceModalOpen(false)}
                  className="flex-1 px-3 py-2 rounded-xl border border-[#E5E7EB] text-[#181B22] font-semibold text-xs hover:bg-[#EAEAEA] transition-all"
                >
                  Cancelar
                </button>
                <button 
                  type="button" 
                  onClick={handleConfirmPayInvoice}
                  className="flex-1 px-3 py-2 rounded-xl bg-[#22C55E] hover:bg-[#0284C7] text-white font-semibold text-xs transition-all shadow-md active:scale-95"
                >
                  Confirmar Pagamento
                </button>
              </div>

            </div>
          </div>
        </PortalModal>
      )}

      {/* =========================================================================
          MODAL 4: IMPORTAR EXTRATO
      ========================================================================= */}
      {isImportModalOpen && (
        <PortalModal>
          <div 
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0A0D14]/75 flex items-center justify-center p-3 sm:p-4 md:p-6 transition-all duration-300"
            onClick={() => setIsImportModalOpen(false)}
          >
            <div 
              onClick={e => e.stopPropagation()} 
              className="w-full max-w-xl bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-2xl flex flex-col max-h-[85dvh] sm:max-h-[88vh] overflow-hidden my-auto animate-scale-in-center shrink-0"
            >
              
              <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex justify-between items-center bg-[#F8FAFC] shrink-0">
                <h2 className="text-sm font-bold text-[#181B22] flex items-center gap-2">
                  <Upload size={15} className="text-[#0F6E4A]" />
                  Importar Extrato Bancário
                </h2>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
                
                {importStep === 1 ? (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-[11px] text-[#64748B] mb-1 font-bold">Banco do Extrato</label>
                      <select 
                        value={selectedImportBank}
                        onChange={(e) => setSelectedImportBank(e.target.value)}
                        className="w-full bg-[#F1F3F7] border border-[#E5E7EB] rounded-xl py-2 px-3 text-xs text-[#181B22] focus:outline-none focus:border-[#0F6E4A] cursor-pointer font-medium"
                      >
                        {banks.map(b => (
                          <option key={b.id} value={b.name}>{b.name}</option>
                        ))}
                      </select>
                    </div>

                    <div 
                      onClick={() => setImportStep(2)}
                      className="border-2 border-dashed border-[#CBD5E1] hover:border-[#0F6E4A] rounded-2xl p-8 text-center cursor-pointer transition-all bg-[#F8FAFC] hover:bg-[#0F6E4A]/[0.03]"
                    >
                      <div className="w-12 h-12 rounded-full bg-[#0F6E4A]/10 text-[#0F6E4A] flex items-center justify-center mx-auto mb-3 border border-[#0F6E4A]/20">
                        <FileSpreadsheet size={22} />
                      </div>
                      <h3 className="text-xs font-bold text-[#181B22] mb-1">Arraste seu arquivo de extrato aqui</h3>
                      <p className="text-[10px] text-[#64748B] mb-3">Formatos aceitos: OFX, CSV, PDF ou XLS</p>
                      <button className="px-3.5 py-1.5 rounded-xl bg-[#F1F3F7] hover:bg-[#EAEAEA] text-[#181B22] text-xs font-semibold border border-[#E5E7EB] transition-all">
                        Selecionar Arquivo
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-[#181B22]">Lançamentos Identificados ({extractedExtrato.length})</span>
                      <button 
                        onClick={() => setImportStep(1)}
                        className="text-[11px] text-[#0F6E4A] font-bold hover:underline"
                      >
                        Trocar arquivo
                      </button>
                    </div>

                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {extractedExtrato.map((row) => (
                        <div 
                          key={row.id} 
                          className={`p-2.5 rounded-xl border flex items-center justify-between text-xs transition-all ${
                            row.checked ? 'bg-[#F8FAFC] border-[#0F6E4A]/30' : 'bg-[#FFFFFF] border-[#E5E7EB] opacity-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <input 
                              type="checkbox" 
                              checked={row.checked}
                              onChange={(e) => {
                                const chk = e.target.checked;
                                setExtractedExtrato(prev => prev.map(r => r.id === row.id ? { ...r, checked: chk } : r));
                              }}
                              className="rounded accent-[#0F6E4A] w-4 h-4 cursor-pointer"
                            />
                            <div>
                              <p className="font-bold text-[#181B22] truncate">{row.name}</p>
                              <p className="text-[10px] text-[#64748B]">{row.date} • {row.category}</p>
                            </div>
                          </div>
                          <span className={`font-bold ${row.type === 'INCOME' ? 'text-[#0F6E4A]' : 'text-rose-500'}`}>
                            {row.type === 'INCOME' ? '+' : '-'} R$ {formatCurrency(Math.abs(row.amount))}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              </div>

              <div className="px-5 py-3.5 border-t border-[#E5E7EB] bg-[#F8FAFC] flex gap-2.5 shrink-0">
                <button 
                  type="button" 
                  onClick={() => setIsImportModalOpen(false)}
                  className="flex-1 px-3 py-2 rounded-xl border border-[#E5E7EB] text-[#181B22] font-semibold text-xs hover:bg-[#EAEAEA] transition-all"
                >
                  Cancelar
                </button>
                {importStep === 2 && (
                  <button 
                    type="button" 
                    onClick={handleConfirmImport}
                    className="flex-1 px-3 py-2 rounded-xl bg-[#0F6E4A] hover:bg-[#047857] text-white font-semibold text-xs transition-all shadow-md active:scale-95"
                  >
                    Importar ({extractedExtrato.filter(r => r.checked).length}) Lançamentos
                  </button>
                )}
              </div>

            </div>
          </div>
        </PortalModal>
      )}

      {/* =========================================================================
          MODAL: GERENCIAR CONTA (AJUSTAR SALDO INICIAL / EXCLUIR CONTA)
      ========================================================================= */}
      {accountToManage && (
        <PortalModal>
          <div 
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0A0D14]/75 flex items-center justify-center p-3 sm:p-4 md:p-6 transition-all duration-300"
            onClick={() => setAccountToManage(null)}
          >
            <div 
              onClick={e => e.stopPropagation()} 
              className="w-full max-w-sm bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-2xl p-5 space-y-4 flex flex-col max-h-[85dvh] sm:max-h-[88vh] overflow-hidden my-auto animate-scale-in-center shrink-0"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#F1F3F7]">
                <div className="flex items-center gap-2">
                  <BankLogo name={accountToManage.name} size="sm" />
                  <div>
                    <h3 className="text-sm font-bold text-[#181B22] leading-tight">{accountToManage.name}</h3>
                    <p className="text-[10px] text-[#64748B]">Conta Bancária / Carteira</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAccountToManage(null)}
                  className="text-[#94A3B8] hover:text-[#181B22] p-1 rounded-lg hover:bg-[#F1F3F7] transition-colors"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                    Saldo Inicial da Conta
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-xs text-[#94A3B8] font-bold">R$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={editAccountBalance}
                      onChange={e => setEditAccountBalance(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 border border-[#E5E7EB] rounded-xl text-sm font-bold text-[#181B22] focus:outline-none focus:border-[#0F6E4A]"
                      placeholder="0.00"
                    />
                  </div>
                  <p className="text-[10px] text-[#94A3B8] mt-1">
                    Altere o saldo base da conta caso haja discrepância com seu extrato real.
                  </p>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setAccountToManage(null)}
                    className="flex-1 py-2 px-3 rounded-xl border border-[#E5E7EB] text-[#181B22] font-semibold text-xs hover:bg-[#F1F3F7] transition-all"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={isManagingAccount}
                    onClick={async () => {
                      setIsManagingAccount(true);
                      try {
                        const numVal = parseFloat(editAccountBalance) || 0;
                        await accountsService.updateAccount(accountToManage.id, { balance: numVal });
                        setBanks(prev => prev.map(b => b.id === accountToManage.id ? { ...b, balance: numVal } : b));
                        setAccountToManage(null);
                      } finally {
                        setIsManagingAccount(false);
                      }
                    }}
                    className="flex-1 py-2 px-3 rounded-xl bg-[#0F6E4A] hover:bg-[#047857] text-white font-semibold text-xs transition-all shadow-md active:scale-95 disabled:opacity-50"
                  >
                    {isManagingAccount ? 'Salvando...' : 'Salvar Saldo'}
                  </button>
                </div>

                <div className="pt-2 border-t border-[#F1F3F7]">
                  <button
                    type="button"
                    disabled={isManagingAccount}
                    onClick={async () => {
                      if (!confirm(`Deseja realmente excluir a conta "${accountToManage.name}"?`)) return;
                      setIsManagingAccount(true);
                      try {
                        await accountsService.deleteAccount(accountToManage.id);
                        setBanks(prev => prev.filter(b => b.id !== accountToManage.id));
                        if (selectedBankFilter === accountToManage.name) setSelectedBankFilter(null);
                        setAccountToManage(null);
                      } finally {
                        setIsManagingAccount(false);
                      }
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-semibold text-xs transition-all flex items-center justify-center gap-1.5"
                  >
                    <Trash2 size={13} />
                    <span>Excluir Esta Conta</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {/* =========================================================================
          MODAL 5: CONFIRMAR EXCLUSÃO
      ========================================================================= */}
      {deleteCandidate && (
        <PortalModal>
          <div 
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0A0D14]/75 flex items-center justify-center p-3 sm:p-4 md:p-6 transition-all duration-300"
            onClick={() => setDeleteCandidate(null)}
          >
            <div 
              onClick={e => e.stopPropagation()} 
              className="w-full max-w-sm bg-[#FFFFFF] border border-[#E5E7EB] rounded-2xl shadow-2xl p-5 space-y-4 flex flex-col max-h-[85dvh] sm:max-h-[88vh] overflow-hidden my-auto animate-scale-in-center shrink-0"
            >
              <div>
                <h3 className="text-sm font-bold text-[#181B22] mb-1">Excluir Lançamento?</h3>
                <p className="text-xs text-[#64748B]">
                  Tem certeza que deseja remover <strong>&quot;{deleteCandidate.name}&quot;</strong>?
                </p>
              </div>

              <div className="flex gap-2 pt-2 shrink-0">
                <button 
                  onClick={() => setDeleteCandidate(null)}
                  className="flex-1 py-2 px-3 rounded-xl border border-[#E5E7EB] text-[#181B22] font-semibold text-xs hover:bg-[#F1F3F7] transition-all"
                >
                  Cancelar
                </button>
                <button 
                  onClick={() => handleDeleteTransaction(deleteCandidate.id)}
                  className="flex-1 py-2 px-3 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-semibold text-xs transition-all shadow-md active:scale-95"
                >
                  Sim, Excluir
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

    </>
  );
}
