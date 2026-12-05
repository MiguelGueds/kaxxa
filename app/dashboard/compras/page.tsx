'use client';

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArrowRight,
  Check,
  CheckCheck,
  ChevronRight,
  Circle,
  ClipboardList,
  Copy,
  CreditCard,
  Leaf,
  ListChecks,
  LoaderCircle,
  Plus,
  ReceiptText,
  Search,
  ShoppingBasket,
  Store,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { accountsService, DbAccount } from '@/lib/services/accounts';
import { categoriesService, DbCategory } from '@/lib/services/categories';
import { transactionsService } from '@/lib/services/transactions';
import {
  shoppingListsService,
  ShoppingList,
  ShoppingListItem,
  ShoppingListKind,
} from '@/lib/services/shoppingLists';
import { usePrivacy } from '@/app/contexts/PrivacyContext';

const CATEGORY_ORDER = ['Hortifruti', 'Açougue e peixaria', 'Padaria', 'Mercearia', 'Laticínios', 'Bebidas', 'Limpeza', 'Higiene', 'Outros'];
const KIND_LABELS: Record<ShoppingListKind, string> = {
  FEIRA: 'Feira',
  MERCADO: 'Mercado',
  FARMACIA: 'Farmácia',
  OUTROS: 'Outra compra',
};
const KIND_ICONS: Record<ShoppingListKind, string> = {
  FEIRA: '🥬',
  MERCADO: '🛒',
  FARMACIA: '✚',
  OUTROS: '◦',
};

function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function currency(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Aceita "1", "0,5", "12,90", "1.234,56" e "12.5". Vírgula é sempre o separador decimal brasileiro.
function normalizeAmount(raw: string | number | undefined | null) {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : 0;
  const text = String(raw ?? '').trim().replace(/[^\d.,]/g, '');
  if (!text) return 0;
  const normalized = text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

const UNITS = ['un', 'kg', 'g', 'L', 'pct', 'maço', 'dúzia'];

// Passo do botão − / + de acordo com a unidade.
function stepFor(unit: string) {
  if (unit === 'kg' || unit === 'L') return 0.5;
  if (unit === 'g') return 100;
  return 1;
}

function formatQty(quantity: number) {
  return quantity.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
}

function formatInputAmount(value?: number) {
  return value ? value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
}

// Sugere a unidade mais comum pelo nome do item (o usuário pode trocar).
function detectUnit(name: string): string {
  const value = name.toLocaleLowerCase('pt-BR');
  if (/carne|frango|peixe|lingui[cç]a|bife|patinho|ac[eé]m|costela|fil[eé]|salm[aã]o|camar[aã]o|queijo mussarela|presunto|mortadela/.test(value)) return 'kg';
  if (/banana|tomate|cebola|batata|cenoura|ma[cç][aã]|laranja|lim[aã]o|uva|mam[aã]o|chuchu|abobrinha|piment[aã]o/.test(value)) return 'kg';
  if (/couve|alface|salsa|cebolinha|coentro|r[uú]cula|agri[aã]o|espinafre/.test(value)) return 'maço';
  if (/^ovos?\b/.test(value)) return 'dúzia';
  return 'un';
}

// Entende atalhos como "2 arroz", "1,5kg tomate" ou "3 un sabonete".
function parseQuickItem(raw: string): { name: string; quantity?: number; unit?: string } {
  const match = raw.trim().match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|l|un|pct|ma[cç]o|d[uú]zia|dz)?\s+(.+)$/i);
  if (!match) return { name: raw.trim() };
  const unitRaw = (match[2] || '').toLowerCase();
  const unit = !unitRaw ? undefined : unitRaw === 'l' ? 'L' : unitRaw === 'dz' || unitRaw.startsWith('d') ? 'dúzia' : unitRaw.startsWith('ma') ? 'maço' : unitRaw;
  return { name: match[3].trim(), quantity: normalizeAmount(match[1]) || undefined, unit };
}

// Campo de valor em texto: deixa digitar "0,5" ou "12," sem apagar o que a pessoa escreveu.
function DecimalInput({ value, onCommit, placeholder, ariaLabel, className, disabled }: {
  value?: number;
  onCommit: (value: number | undefined) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(formatInputAmount(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(formatInputAmount(value));
  }, [value]);
  const commit = () => {
    const parsed = normalizeAmount(text);
    onCommit(parsed || undefined);
    setText(formatInputAmount(parsed || undefined));
  };
  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => { focused.current = true; }}
      onChange={event => setText(event.target.value.replace(/[^\d.,]/g, ''))}
      onBlur={() => { focused.current = false; commit(); }}
      onKeyDown={event => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); }}
      className={className}
    />
  );
}

// Quantidade com − / +; aceita digitar qualquer valor (1, 2, 0,5…).
function QuantityControl({ quantity, unit, onChange, disabled, compact }: {
  quantity: string;
  unit: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const step = stepFor(unit);
  const current = normalizeAmount(quantity);
  const bump = (direction: 1 | -1) => {
    const next = Math.round((current + direction * step) * 1000) / 1000;
    onChange(formatQty(next > 0 ? next : step));
  };
  const size = compact ? 'h-7 w-6' : 'h-10 w-8';
  return (
    <div className={`flex items-center rounded-xl border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface)] ${compact ? 'rounded-lg' : ''} ${disabled ? 'opacity-60' : ''}`}>
      <button type="button" disabled={disabled} onClick={() => bump(-1)} className={`${size} shrink-0 text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] disabled:cursor-default`} aria-label="Diminuir quantidade">−</button>
      <input
        type="text"
        inputMode="decimal"
        value={quantity}
        disabled={disabled}
        onChange={event => onChange(event.target.value.replace(/[^\d.,]/g, ''))}
        onBlur={() => { if (!normalizeAmount(quantity)) onChange(formatQty(step)); }}
        aria-label="Quantidade"
        className={`w-full min-w-0 bg-transparent text-center outline-none tabular-nums text-[var(--kaxxa-ink)] ${compact ? 'text-[11px]' : 'text-xs'}`}
      />
      <button type="button" disabled={disabled} onClick={() => bump(1)} className={`${size} shrink-0 text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] disabled:cursor-default`} aria-label="Aumentar quantidade">+</button>
    </div>
  );
}

// Quantidade editável de um item já na lista: salva ao sair do campo ou ao usar − / +.
function ItemQuantity({ item, disabled, onCommit }: { item: ShoppingListItem; disabled?: boolean; onCommit: (quantity: number) => void }) {
  const [text, setText] = useState(formatQty(item.quantity));
  useEffect(() => { setText(formatQty(item.quantity)); }, [item.quantity]);
  const handleChange = (value: string) => {
    setText(value);
    const parsed = normalizeAmount(value);
    // Botões − / + mandam valores completos: salva na hora. Digitação é salva no blur.
    if (parsed && document.activeElement?.tagName !== 'INPUT') onCommit(parsed);
  };
  return (
    <div onBlur={() => { const parsed = normalizeAmount(text); if (parsed && parsed !== item.quantity) onCommit(parsed); }}>
      <QuantityControl quantity={text} unit={item.unit} onChange={handleChange} disabled={disabled} compact />
    </div>
  );
}

function detectCategory(name: string): string {
  const value = name.toLocaleLowerCase('pt-BR');
  if (/banana|ma[cç][aã]|pera|uva|laranja|lim[aã]o|tomate|cebola|alface|couve|cenoura|batata|fruta|verdura|legume|abacate|mam[aã]o|melancia|alho/.test(value)) return 'Hortifruti';
  if (/carne|frango|peixe|lingui[cç]a|bife|patinho|ac[eé]m|costela|fil[eé]|salm[aã]o|camar[aã]o/.test(value)) return 'Açougue e peixaria';
  if (/p[aã]o|bolo|croissant|sonho|biscoito|torrada/.test(value)) return 'Padaria';
  if (/leite|queijo|iogurte|manteiga|requeij[aã]o|creme de leite/.test(value)) return 'Laticínios';
  if (/suco|[aá]gua|refrigerante|caf[eé]|ch[aá]|cerveja|vinho/.test(value)) return 'Bebidas';
  if (/detergente|sab[aã]o|amaciante|desinfetante|esponja|limpador|saco de lixo|papel toalha/.test(value)) return 'Limpeza';
  if (/shampoo|condicionador|sabonete|creme dental|pasta de dente|escova de dente|fio dental|desodorante|papel higi[eê]nico|absorvente|gilete|l[aâ]mina|barbear|aparelho de barbear|cotonete|fralda/.test(value)) return 'Higiene';
  return 'Mercearia';
}

function listTotals(list: ShoppingList) {
  return list.items.reduce(
    (totals, item) => {
      const itemTotal = Number(item.unitPrice || 0) * Number(item.quantity || 1);
      if (item.checked) totals.purchased += itemTotal;
      else totals.planned += itemTotal;
      return totals;
    },
    { purchased: 0, planned: 0 }
  );
}

function newId() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `shop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function ComprasPage() {
  const { isConcealed } = usePrivacy();
  const [lists, setLists] = useState<ShoppingList[]>(() => shoppingListsService.getCachedLists());
  const [selectedId, setSelectedId] = useState<string | null>(() => shoppingListsService.getCachedLists()[0]?.id || null);
  const [loading, setLoading] = useState(() => shoppingListsService.getCachedLists().length === 0);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [isNewListOpen, setIsNewListOpen] = useState(false);
  const [listName, setListName] = useState('');
  const [listKind, setListKind] = useState<ShoppingListKind>('FEIRA');
  const [listStore, setListStore] = useState('');
  const [listBudget, setListBudget] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemQuantity, setItemQuantity] = useState('1');
  const [itemUnit, setItemUnit] = useState('un');
  const unitTouched = useRef(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [accounts, setAccounts] = useState<DbAccount[]>([]);
  const [categories, setCategories] = useState<DbCategory[]>([]);
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseAccount, setExpenseAccount] = useState('');
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [creatingExpense, setCreatingExpense] = useState(false);
  const persistQueue = useRef<Promise<void>>(Promise.resolve());
  const quickAddRef = useRef<HTMLInputElement>(null);
  const financeDataLoaded = useRef(false);

  useEffect(() => {
    let active = true;
    shoppingListsService.fetchLists().then(shoppingData => {
      if (!active) return;
      setLists(shoppingData.lists);
      setSelectedId(current => current && shoppingData.lists.some(list => list.id === current)
        ? current
        : shoppingData.lists[0]?.id || null);
    }).catch(() => {
      // A lista local continua disponível mesmo quando a nuvem está lenta.
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!showExpenseForm || financeDataLoaded.current) return;
    financeDataLoaded.current = true;
    Promise.all([accountsService.fetchAccounts(), categoriesService.fetchCategories()])
      .then(([accountData, categoryData]) => {
        setAccounts(accountData || []);
        setCategories(categoryData || []);
        setExpenseAccount(current => current || accountData?.[0]?.id || '');
      })
      .catch(() => { financeDataLoaded.current = false; });
  }, [showExpenseForm]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('novo') === '1') {
      setIsNewListOpen(true);
      window.history.replaceState({}, '', window.location.pathname);
    }
    const handleQuickCreate = (event: Event) => {
      if ((event as CustomEvent<string>).detail === '/dashboard/compras') setIsNewListOpen(true);
    };
    window.addEventListener('kaxxa_quick_create', handleQuickCreate);
    return () => window.removeEventListener('kaxxa_quick_create', handleQuickCreate);
  }, []);

  const activeLists = useMemo(() => lists.filter(list => list.status === 'ACTIVE'), [lists]);
  const completedLists = useMemo(() => lists.filter(list => list.status === 'COMPLETED'), [lists]);
  const selectedList = lists.find(list => list.id === selectedId) || activeLists[0] || completedLists[0] || null;
  const totals = selectedList ? listTotals(selectedList) : { purchased: 0, planned: 0 };
  const pendingCount = selectedList?.items.filter(item => !item.checked).length || 0;
  const checkedCount = selectedList?.items.filter(item => item.checked).length || 0;
  const totalItems = selectedList?.items.length || 0;
  const allItems = useMemo(() => lists.flatMap(list => list.items), [lists]);
  const suggestions = useMemo(() => {
    const q = quickQuery.trim().toLocaleLowerCase('pt-BR');
    const recent = Array.from(new Map([...allItems].reverse().map(item => [item.name.toLocaleLowerCase('pt-BR'), item])).values())
      .map(item => item.name)
      .filter(name => !q || name.toLocaleLowerCase('pt-BR').includes(q))
      .filter(name => !selectedList?.items.some(item => item.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR') && !item.checked))
      .slice(0, 6);
    return recent;
  }, [allItems, quickQuery, selectedList]);

  const showToastMessage = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 2600);
  };

  const persistList = (updated: ShoppingList, message?: string) => {
    setLists(previous => [updated, ...previous.filter(list => list.id !== updated.id)]);
    setSaving(true);
    persistQueue.current = persistQueue.current.then(async () => {
      const result = await shoppingListsService.saveList(updated);
      setLists(previous => [result.list, ...previous.filter(list => list.id !== result.list.id)]);
      if (message) showToastMessage(message);
    }).catch(() => showToastMessage('Não foi possível salvar a lista. Tente novamente.')).finally(() => setSaving(false));
  };

  const updateSelected = (patch: Partial<ShoppingList>, message?: string) => {
    if (!selectedList) return;
    persistList({ ...selectedList, ...patch }, message);
  };

  const handleCreateList = (event: FormEvent) => {
    event.preventDefault();
    const name = listName.trim() || `${KIND_LABELS[listKind]} de ${new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}`;
    const now = new Date().toISOString();
    const budget = normalizeAmount(listBudget);
    const list: ShoppingList = {
      id: newId(),
      user_id: '',
      name,
      kind: listKind,
      store: listStore.trim(),
      budget: budget || undefined,
      status: 'ACTIVE',
      items: [],
      created_at: now,
      updated_at: now,
    };
    persistList(list, 'Lista criada.');
    setSelectedId(list.id);
    setListName('');
    setListStore('');
    setListBudget('');
    setIsNewListOpen(false);
  };

  const addItem = (rawName: string) => {
    if (!selectedList || selectedList.status !== 'ACTIVE') return;
    const parsed = parseQuickItem(rawName);
    const name = parsed.name;
    if (!name) return;
    const unit = parsed.unit || (unitTouched.current ? itemUnit : detectUnit(name)) || 'un';
    const quantity = parsed.quantity || normalizeAmount(itemQuantity) || stepFor(unit);
    const duplicate = selectedList.items.find(item => item.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR') && item.unit === unit && !item.checked);
    let updatedItems: ShoppingListItem[];
    if (duplicate) {
      updatedItems = selectedList.items.map(item => item.id === duplicate.id ? { ...item, quantity: Math.round((item.quantity + quantity) * 1000) / 1000 } : item);
      showToastMessage(`${name} somado à lista.`);
    } else {
      updatedItems = [
        ...selectedList.items,
        { id: newId(), name, quantity, unit, category: detectCategory(name), checked: false },
      ];
    }
    updateSelected({ items: updatedItems });
    setItemName('');
    setItemQuantity('1');
    setItemUnit('un');
    unitTouched.current = false;
    setQuickQuery('');
    setItemSearch('');
    quickAddRef.current?.focus();
  };

  const updateItem = (itemId: string, patch: Partial<ShoppingListItem>) => {
    if (!selectedList) return;
    updateSelected({ items: selectedList.items.map(item => item.id === itemId ? { ...item, ...patch } : item) });
  };

  const markAllItems = (checked: boolean) => {
    if (!selectedList) return;
    updateSelected({ items: selectedList.items.map(item => ({ ...item, checked })) });
  };

  const duplicateList = (list: ShoppingList) => {
    const now = new Date().toISOString();
    const copy: ShoppingList = {
      ...list,
      id: newId(),
      name: `${KIND_LABELS[list.kind]} de ${new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}`,
      status: 'ACTIVE',
      transaction_id: undefined,
      purchased_at: undefined,
      created_at: now,
      updated_at: now,
      items: list.items.filter(item => !item.checked).map(item => ({ ...item, id: newId(), checked: false, unitPrice: undefined })),
    };
    persistList(copy, 'Nova lista criada com os itens pendentes.');
    setSelectedId(copy.id);
  };

  const finishShopping = () => {
    if (!selectedList) return;
    updateSelected({ status: 'COMPLETED', purchased_at: new Date().toISOString() }, 'Compra finalizada.');
    setExpenseAmount(formatInputAmount(totals.purchased || undefined));
    setShowExpenseForm(true);
  };

  const registerExpense = async () => {
    if (!selectedList || selectedList.transaction_id || creatingExpense) return;
    const amount = normalizeAmount(expenseAmount);
    if (!amount) return;
    setCreatingExpense(true);
    const foodCategory = categories.find(category => category.type === 'EXPENSE' && /alimenta|supermerc|mercado|feira/i.test(category.name));
    let transaction;
    try {
      transaction = await transactionsService.createTransaction({
        description: `Compras · ${selectedList.name}`,
        amount,
        date: localDate(),
        type: 'EXPENSE',
        account_id: expenseAccount || undefined,
        category_id: foodCategory?.id,
        category_name: foodCategory?.name || 'Alimentação e Supermercado',
        installments: 1,
        current_installment: 1,
        is_paid: true,
        notes: `Compra registrada pela lista ${selectedList.name}.`,
      });
    } catch {
      showToastMessage('Não foi possível registrar a despesa. Tente novamente.');
    } finally {
      setCreatingExpense(false);
    }
    if (!transaction) {
      showToastMessage('Não foi possível registrar a despesa. Tente novamente.');
      return;
    }
    updateSelected({ transaction_id: transaction.id }, 'Despesa registrada no extrato.');
    setShowExpenseForm(false);
  };

  const deleteSelectedList = async () => {
    if (!selectedList) return;
    if (!window.confirm(`Excluir a lista “${selectedList.name}”? Esta ação não pode ser desfeita.`)) return;
    const id = selectedList.id;
    const remaining = lists.filter(list => list.id !== id);
    setLists(remaining);
    setSelectedId(remaining[0]?.id || null);
    setShowExpenseForm(false);
    await shoppingListsService.deleteList(id);
  };

  const formatListDate = (date?: string) => date
    ? new Date(date).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')
    : '';

  const visibleItems = useMemo(() => {
    if (!selectedList) return [];
    const q = itemSearch.trim().toLocaleLowerCase('pt-BR');
    return selectedList.items.filter(item => !q || item.name.toLocaleLowerCase('pt-BR').includes(q));
  }, [selectedList, itemSearch]);

  const groupedItems = useMemo(() => {
    const groups = new Map<string, ShoppingListItem[]>();
    for (const category of CATEGORY_ORDER) groups.set(category, []);
    visibleItems.forEach(item => {
      const category = CATEGORY_ORDER.includes(item.category) ? item.category : 'Outros';
      groups.get(category)!.push(item);
    });
    return Array.from(groups.entries()).filter(([, items]) => items.length > 0);
  }, [visibleItems]);

  const percentSpent = selectedList?.budget ? Math.min(100, (totals.purchased / selectedList.budget) * 100) : 0;

  return (
    <div className="w-full pb-12 space-y-4">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[11px] text-[var(--kaxxa-muted)] mb-1.5">
            <span className="inline-flex items-center gap-1.5"><ShoppingBasket size={13} /> ROTINA DA CASA</span>
            <ChevronRight size={12} />
            <span>Planejamento de compras</span>
          </div>
          <h1 className="hidden lg:block text-xl sm:text-2xl font-semibold tracking-tight text-[var(--kaxxa-ink)]">Listas</h1>
          <p className="text-xs text-[var(--kaxxa-muted)] mt-1">Organize a feira, acompanhe o gasto e leve o total para o financeiro.</p>
        </div>
        <button
          type="button"
          onClick={() => setIsNewListOpen(value => !value)}
          className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl kaxxa-btn-primary text-xs font-semibold shadow-sm"
        >
          <Plus size={15} /> Nova lista
        </button>
      </header>

      {isNewListOpen && (
        <form onSubmit={handleCreateList} className="kaxxa-card p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1fr_1fr_auto] gap-3 items-end">
          <label className="block">
            <span className="block text-[10px] font-semibold text-[var(--kaxxa-muted)] mb-1.5">NOME DA LISTA</span>
            <input value={listName} onChange={event => setListName(event.target.value)} placeholder="Ex.: Feira da semana" className="w-full h-10 rounded-xl border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] px-3 text-sm text-[var(--kaxxa-ink)] outline-none focus:border-[var(--kaxxa-accent)]" autoFocus />
          </label>
          <label className="block">
            <span className="block text-[10px] font-semibold text-[var(--kaxxa-muted)] mb-1.5">TIPO</span>
            <select value={listKind} onChange={event => setListKind(event.target.value as ShoppingListKind)} className="w-full h-10 rounded-xl border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] px-3 text-sm text-[var(--kaxxa-ink)] outline-none">
              {Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="block text-[10px] font-semibold text-[var(--kaxxa-muted)] mb-1.5">LOCAL (OPCIONAL)</span>
            <input value={listStore} onChange={event => setListStore(event.target.value)} placeholder="Ex.: Feira do bairro" className="w-full h-10 rounded-xl border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] px-3 text-sm text-[var(--kaxxa-ink)] outline-none focus:border-[var(--kaxxa-accent)]" />
          </label>
          <label className="block">
            <span className="block text-[10px] font-semibold text-[var(--kaxxa-muted)] mb-1.5">ORÇAMENTO (OPCIONAL)</span>
            <input type="text" inputMode="decimal" value={listBudget} onChange={event => setListBudget(event.target.value.replace(/[^\d.,]/g, ''))} placeholder="R$ 0,00" className="w-full h-10 rounded-xl border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] px-3 text-sm text-[var(--kaxxa-ink)] outline-none focus:border-[var(--kaxxa-accent)] tabular-nums" />
          </label>
          <div className="flex gap-2 sm:col-span-2 xl:col-span-1">
            <button type="submit" className="h-10 flex-1 px-4 rounded-xl kaxxa-btn-primary text-xs font-semibold">Criar lista</button>
            <button type="button" onClick={() => setIsNewListOpen(false)} className="h-10 w-10 rounded-xl border border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] flex items-center justify-center" aria-label="Cancelar"><X size={15} /></button>
          </div>
        </form>
      )}

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-px overflow-hidden rounded-2xl border border-[var(--kaxxa-border)] bg-[var(--kaxxa-border)]">
        <div className="bg-[var(--kaxxa-surface)] px-4 py-3 flex items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--kaxxa-muted)]">Listas em andamento</span>
          <strong className="text-sm font-semibold text-[var(--kaxxa-ink)] tabular-nums">{activeLists.length}</strong>
        </div>
        <div className="bg-[var(--kaxxa-surface)] px-4 py-3 flex items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--kaxxa-muted)]">Itens para comprar</span>
          <strong className="text-sm font-semibold text-[var(--kaxxa-ink)] tabular-nums">{activeLists.reduce((sum, list) => sum + list.items.filter(item => !item.checked).length, 0)}</strong>
        </div>
        <div className="bg-[var(--kaxxa-surface)] px-4 py-3 flex items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--kaxxa-muted)]">Já comprado nesta lista</span>
          <strong className="text-sm font-semibold kaxxa-accent-text tabular-nums">{isConcealed ? '••••••' : currency(totals.purchased)}</strong>
        </div>
      </section>

      {loading && lists.length === 0 ? (
        <div className="kaxxa-card min-h-56 flex items-center justify-center gap-2 text-xs text-[var(--kaxxa-muted)]"><LoaderCircle size={16} className="animate-spin" /> Carregando suas listas...</div>
      ) : lists.length === 0 ? (
        <section className="kaxxa-card min-h-[340px] flex flex-col items-center justify-center text-center p-7">
          <div className="w-14 h-14 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center mb-4"><ShoppingBasket size={25} /></div>
          <h2 className="text-base font-semibold text-[var(--kaxxa-ink)]">Sua próxima compra começa aqui</h2>
          <p className="text-xs text-[var(--kaxxa-muted)] max-w-sm mt-1.5">Crie uma lista para feira ou mercado. Adicione itens durante a semana e marque cada um enquanto compra.</p>
          <button type="button" onClick={() => setIsNewListOpen(true)} className="mt-5 inline-flex items-center gap-2 h-10 px-4 rounded-xl kaxxa-btn-primary text-xs font-semibold"><Plus size={14} /> Criar primeira lista</button>
        </section>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[290px_minmax(0,1fr)] gap-4 items-start">
          <aside className="kaxxa-card p-3.5 space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold text-[var(--kaxxa-ink)]">Minhas listas</h2>
              <span className="text-[10px] text-[var(--kaxxa-muted)] tabular-nums">{lists.length}</span>
            </div>
            {activeLists.length > 0 && <p className="text-[9px] font-bold tracking-widest text-[var(--kaxxa-muted)] px-1 pt-1">EM ANDAMENTO</p>}
            <div className="space-y-1.5">
              {activeLists.map(list => {
                const isSelected = selectedList?.id === list.id;
                const count = list.items.filter(item => !item.checked).length;
                const total = listTotals(list);
                return (
                  <button key={list.id} type="button" onClick={() => { setSelectedId(list.id); setShowExpenseForm(false); }} className={`w-full text-left rounded-xl px-3 py-3 transition-all border ${isSelected ? 'border-[var(--kaxxa-accent)] bg-[var(--kaxxa-accent)]/8 shadow-sm' : 'border-transparent hover:bg-[var(--kaxxa-surface-muted)]'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><span className="text-base mr-1.5">{KIND_ICONS[list.kind]}</span><span className="text-xs font-semibold text-[var(--kaxxa-ink)]">{list.name}</span>
                        <p className="text-[10px] text-[var(--kaxxa-muted)] mt-1 truncate">{list.store || KIND_LABELS[list.kind]} · {count} pendente{count === 1 ? '' : 's'}</p>
                      </div>
                      <ChevronRight size={14} className={`${isSelected ? 'kaxxa-accent-text' : 'text-[var(--kaxxa-muted)]'} mt-1 shrink-0`} />
                    </div>
                    {total.purchased + total.planned > 0 && <p className="text-[10px] font-medium tabular-nums mt-2 text-[var(--kaxxa-ink)]">Previsto {currency(total.purchased + total.planned)}</p>}
                  </button>
                );
              })}
            </div>
            {completedLists.length > 0 && <>
              <p className="text-[9px] font-bold tracking-widest text-[var(--kaxxa-muted)] px-1 pt-3">HISTÓRICO</p>
              <div className="space-y-1.5">
                {completedLists.slice(0, 6).map(list => (
                  <button key={list.id} type="button" onClick={() => { setSelectedId(list.id); setShowExpenseForm(false); }} className={`w-full text-left rounded-xl px-3 py-2.5 transition-all border ${selectedList?.id === list.id ? 'border-[var(--kaxxa-accent)] bg-[var(--kaxxa-accent)]/8' : 'border-transparent hover:bg-[var(--kaxxa-surface-muted)]'}`}>
                    <span className="text-xs font-medium text-[var(--kaxxa-ink)] truncate block">{list.name}</span>
                    <span className="text-[10px] text-[var(--kaxxa-muted)]">{formatListDate(list.purchased_at)} · {list.items.length} itens</span>
                  </button>
                ))}
              </div>
            </>}
          </aside>

          {selectedList && (
            <main className="space-y-3.5 min-w-0">
              <section className="kaxxa-card overflow-hidden">
                <div className="p-4 sm:p-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xl">{KIND_ICONS[selectedList.kind]}</span>
                        <h2 className="text-lg font-semibold tracking-tight text-[var(--kaxxa-ink)] truncate">{selectedList.name}</h2>
                        {selectedList.status === 'COMPLETED' && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full kaxxa-accent-bg-soft text-[9px] font-bold"><CheckCheck size={11} /> FINALIZADA</span>}
                      </div>
                      <p className="text-[11px] text-[var(--kaxxa-muted)] mt-1.5 flex items-center gap-1.5"><Store size={12} /> {selectedList.store || KIND_LABELS[selectedList.kind]}{selectedList.purchased_at ? ` · Finalizada em ${formatListDate(selectedList.purchased_at)}` : ''}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {selectedList.status === 'COMPLETED' && <button type="button" onClick={() => duplicateList(selectedList)} className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-[var(--kaxxa-border)] text-[10px] font-semibold text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]"><Copy size={12} /> Repetir</button>}
                      {selectedList.status === 'ACTIVE' && <button type="button" disabled={totalItems === 0} onClick={finishShopping} className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg kaxxa-btn-primary text-[10px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed"><Check size={13} /> Finalizar compra</button>}
                      <button type="button" onClick={deleteSelectedList} className="w-8 h-8 rounded-lg border border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/5 flex items-center justify-center" aria-label="Excluir lista"><Trash2 size={13} /></button>
                    </div>
                  </div>

                  {selectedList.budget && (
                    <div className="mt-4 rounded-xl bg-[var(--kaxxa-surface-muted)] p-3.5">
                      <div className="flex items-center justify-between text-[10px] tabular-nums">
                        <span className="text-[var(--kaxxa-muted)]">Orçamento</span>
                        <span className="font-semibold text-[var(--kaxxa-ink)]">{currency(totals.purchased)} <span className="font-normal text-[var(--kaxxa-muted)]">de {currency(selectedList.budget)}</span></span>
                      </div>
                      <div className="mt-2 h-1.5 rounded-full bg-[var(--kaxxa-border)] overflow-hidden"><div className={`h-full rounded-full transition-all ${percentSpent > 100 ? 'bg-rose-500' : 'bg-[var(--kaxxa-accent)]'}`} style={{ width: `${percentSpent}%` }} /></div>
                      <p className="text-[9px] text-[var(--kaxxa-muted)] mt-1.5">{percentSpent > 100 ? `Você passou ${currency(totals.purchased - selectedList.budget)} do limite.` : `Restam ${currency(Math.max(0, selectedList.budget - totals.purchased))} do orçamento.`}</p>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-[var(--kaxxa-border)] rounded-xl overflow-hidden mt-3.5">
                    <div className="bg-[var(--kaxxa-surface)] p-2.5"><p className="text-[9px] text-[var(--kaxxa-muted)]">ITENS</p><strong className="text-xs text-[var(--kaxxa-ink)] tabular-nums">{totalItems}</strong></div>
                    <div className="bg-[var(--kaxxa-surface)] p-2.5"><p className="text-[9px] text-[var(--kaxxa-muted)]">PENDENTES</p><strong className="text-xs text-[var(--kaxxa-ink)] tabular-nums">{pendingCount}</strong></div>
                    <div className="bg-[var(--kaxxa-surface)] p-2.5"><p className="text-[9px] text-[var(--kaxxa-muted)]">COMPRADO</p><strong className="text-xs kaxxa-accent-text tabular-nums">{isConcealed ? '••••' : currency(totals.purchased)}</strong></div>
                    <div className="bg-[var(--kaxxa-surface)] p-2.5"><p className="text-[9px] text-[var(--kaxxa-muted)]">AINDA PREVISTO</p><strong className="text-xs text-[var(--kaxxa-ink)] tabular-nums">{isConcealed ? '••••' : currency(totals.planned)}</strong></div>
                  </div>
                </div>

                {selectedList.status === 'ACTIVE' && (
                  <div className="border-t border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)]/55 p-3.5 sm:p-4 space-y-2.5">
                    <form onSubmit={event => { event.preventDefault(); addItem(itemName); }} className="grid grid-cols-[minmax(0,1fr)_104px_76px_40px] gap-2">
                      <input ref={quickAddRef} value={itemName} onChange={event => { const value = event.target.value; setItemName(value); setQuickQuery(value); if (!unitTouched.current) setItemUnit(parseQuickItem(value).unit || detectUnit(parseQuickItem(value).name)); }} onFocus={event => setQuickQuery(event.target.value)} onBlur={() => window.setTimeout(() => setQuickQuery(''), 140)} placeholder="Adicionar item… ex.: arroz, 2 sabonete, 1,5kg tomate" className="h-10 min-w-0 rounded-xl border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface)] px-3 text-xs text-[var(--kaxxa-ink)] outline-none focus:border-[var(--kaxxa-accent)]" />
                      <QuantityControl quantity={itemQuantity} unit={itemUnit} onChange={setItemQuantity} />
                      <select value={itemUnit} onChange={event => { unitTouched.current = true; setItemUnit(event.target.value); }} aria-label="Unidade" className="h-10 rounded-xl border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface)] px-2 text-xs text-[var(--kaxxa-ink)] outline-none">
                        {UNITS.map(unit => <option key={unit}>{unit}</option>)}
                      </select>
                      <button type="submit" className="h-10 w-10 rounded-xl kaxxa-btn-primary flex items-center justify-center" aria-label="Adicionar item"><Plus size={16} /></button>
                    </form>
                    {suggestions.length > 0 && quickQuery && (
                      <div className="flex flex-wrap gap-1.5">
                        {suggestions.map(name => <button key={name} type="button" onMouseDown={event => event.preventDefault()} onClick={() => addItem(name)} className="px-2.5 py-1 rounded-full border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface)] text-[10px] text-[var(--kaxxa-muted)] hover:border-[var(--kaxxa-accent)] hover:text-[var(--kaxxa-ink)]">+ {name}</button>)}
                      </div>
                    )}
                    <p className="text-[9px] text-[var(--kaxxa-muted)]">Dica: escreva “2 arroz” ou “1,5kg tomate” para já informar a quantidade. Itens repetidos somam a quantidade; setor e unidade são sugeridos e podem ser alterados.</p>
                  </div>
                )}
              </section>

              {selectedList.status === 'COMPLETED' && !selectedList.transaction_id && showExpenseForm && (
                <section className="kaxxa-card p-4 sm:p-5 border-[var(--kaxxa-accent)]/30">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0"><ReceiptText size={16} /></div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Levar esta compra para o extrato?</h3>
                      <p className="text-[10px] text-[var(--kaxxa-muted)] mt-0.5">Será criado um único lançamento de despesa. O detalhamento permanece nesta lista.</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
                        <label><span className="block text-[9px] font-semibold text-[var(--kaxxa-muted)] mb-1">TOTAL PAGO</span><input type="text" inputMode="decimal" value={expenseAmount} onChange={event => setExpenseAmount(event.target.value.replace(/[^\d.,]/g, ''))} placeholder="R$ 0,00" className="w-full h-9 rounded-lg border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] px-3 text-xs text-[var(--kaxxa-ink)] outline-none focus:border-[var(--kaxxa-accent)] tabular-nums" /></label>
                        <label><span className="block text-[9px] font-semibold text-[var(--kaxxa-muted)] mb-1">CONTA (OPCIONAL)</span><select value={expenseAccount} onChange={event => setExpenseAccount(event.target.value)} className="w-full h-9 rounded-lg border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] px-3 text-xs text-[var(--kaxxa-ink)] outline-none"><option value="">Sem vincular conta</option>{accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
                      </div>
                      <div className="flex items-center justify-end gap-2 mt-3">
                        <button type="button" onClick={() => setShowExpenseForm(false)} className="px-3 h-8 rounded-lg text-[10px] font-semibold text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]">Agora não</button>
                        <button type="button" onClick={registerExpense} disabled={!normalizeAmount(expenseAmount) || creatingExpense} className="inline-flex items-center gap-1.5 px-3.5 h-8 rounded-lg kaxxa-btn-primary text-[10px] font-semibold disabled:opacity-50">{creatingExpense ? <LoaderCircle size={12} className="animate-spin" /> : <Wallet size={12} />} Registrar despesa</button>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {selectedList.status === 'COMPLETED' && selectedList.transaction_id && (
                <Link href="/dashboard/transacoes" className="kaxxa-card px-4 py-3 flex items-center justify-between gap-3 hover:border-[var(--kaxxa-accent)] transition-colors">
                  <span className="flex items-center gap-2 text-xs text-[var(--kaxxa-ink)]"><CheckCheck size={14} className="kaxxa-accent-text" /> Despesa desta compra registrada no extrato</span><ArrowRight size={14} className="text-[var(--kaxxa-muted)]" />
                </Link>
              )}

              <section className="kaxxa-card overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--kaxxa-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2"><ListChecks size={15} className="kaxxa-accent-text" /><h3 className="text-xs font-semibold text-[var(--kaxxa-ink)]">Itens da compra</h3><span className="text-[9px] text-[var(--kaxxa-muted)]">{checkedCount} de {totalItems} marcados</span>{selectedList.status === 'ACTIVE' && pendingCount > 0 && <button type="button" onClick={() => markAllItems(true)} className="ml-1 rounded-lg px-2 py-1 text-[9px] font-semibold kaxxa-accent-bg-soft kaxxa-accent-text">Marcar pendentes</button>}{selectedList.status === 'ACTIVE' && checkedCount > 0 && <button type="button" onClick={() => markAllItems(false)} className="rounded-lg px-2 py-1 text-[9px] font-semibold text-[var(--kaxxa-muted)] hover:bg-[var(--kaxxa-surface-muted)]">Desmarcar todos</button>}</div>
                  {totalItems > 4 && <div className="relative"><Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)]" /><input value={itemSearch} onChange={event => setItemSearch(event.target.value)} placeholder="Buscar item" className="w-full sm:w-44 h-8 rounded-lg border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] pl-8 pr-2 text-[10px] text-[var(--kaxxa-ink)] outline-none focus:border-[var(--kaxxa-accent)]" /></div>}
                </div>

                {totalItems === 0 ? (
                  <div className="py-12 px-5 text-center"><div className="w-10 h-10 mx-auto rounded-xl bg-[var(--kaxxa-surface-muted)] flex items-center justify-center mb-2"><Leaf size={18} className="text-[var(--kaxxa-muted)]" /></div><p className="text-xs font-medium text-[var(--kaxxa-ink)]">Sua lista está vazia</p><p className="text-[10px] text-[var(--kaxxa-muted)] mt-1">Adicione o primeiro item no campo acima.</p></div>
                ) : groupedItems.length === 0 ? (
                  <div className="py-9 text-center text-[11px] text-[var(--kaxxa-muted)]">Nenhum item encontrado.</div>
                ) : (
                  <div className="divide-y divide-[var(--kaxxa-border)]">
                    {groupedItems.map(([category, items]) => (
                      <div key={category}>
                        <div className="px-4 py-2 bg-[var(--kaxxa-surface-muted)]/60 flex items-center justify-between"><span className="text-[9px] font-bold tracking-widest text-[var(--kaxxa-muted)]">{category.toLocaleUpperCase('pt-BR')}</span><span className="text-[9px] text-[var(--kaxxa-muted)]">{items.length}</span></div>
                        {items.map(item => (
                          <div key={item.id} className={`group grid grid-cols-[32px_minmax(0,1fr)_84px_72px_30px] sm:grid-cols-[32px_minmax(0,1fr)_96px_110px_30px] items-center gap-2 px-3.5 sm:px-4 py-2.5 border-t border-[var(--kaxxa-border)]/65 ${item.checked ? 'bg-[var(--kaxxa-surface-muted)]/45' : ''}`}>
                            <button type="button" disabled={selectedList.status === 'COMPLETED'} onClick={() => updateItem(item.id, { checked: !item.checked })} aria-label={item.checked ? `Desmarcar ${item.name}` : `Marcar ${item.name} como comprado`} className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${item.checked ? 'bg-[var(--kaxxa-accent)] text-white' : 'border border-[var(--kaxxa-border-strong)] text-transparent hover:border-[var(--kaxxa-accent)]'} disabled:cursor-default`}>{item.checked ? <Check size={13} strokeWidth={3} /> : <Circle size={13} />}</button>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5"><span className={`text-xs font-medium truncate ${item.checked ? 'line-through text-[var(--kaxxa-muted)]' : 'text-[var(--kaxxa-ink)]'}`}>{item.name}</span><span className="text-[9px] text-[var(--kaxxa-muted)] shrink-0">{formatQty(item.quantity)} {item.unit}</span>{item.unitPrice ? <span className="text-[9px] text-[var(--kaxxa-muted)] shrink-0 tabular-nums">· {isConcealed ? '••••' : currency(item.unitPrice * item.quantity)}</span> : null}</div>
                              {selectedList.status === 'ACTIVE' ? (
                                <select value={item.category} onChange={event => updateItem(item.id, { category: event.target.value })} className="mt-0.5 max-w-full bg-transparent text-[9px] text-[var(--kaxxa-muted)] outline-none"><option value={item.category}>{item.category}</option>{CATEGORY_ORDER.filter(value => value !== item.category).map(value => <option key={value}>{value}</option>)}</select>
                              ) : <p className="text-[9px] text-[var(--kaxxa-muted)] mt-0.5">{item.category}</p>}
                            </div>
                            <ItemQuantity item={item} disabled={selectedList.status === 'COMPLETED'} onCommit={quantity => updateItem(item.id, { quantity })} />
                            <label className="flex items-center gap-1.5 min-w-0" title={`Preço por ${item.unit}`}><span className="text-[9px] text-[var(--kaxxa-muted)]">R$</span><DecimalInput value={item.unitPrice} onCommit={unitPrice => updateItem(item.id, { unitPrice })} disabled={selectedList.status === 'COMPLETED'} placeholder={`— /${item.unit}`} ariaLabel={`Preço unitário de ${item.name}`} className="w-full h-8 px-1.5 rounded-md bg-transparent border border-transparent hover:border-[var(--kaxxa-border)] focus:border-[var(--kaxxa-accent)] focus:bg-[var(--kaxxa-surface)] outline-none text-[10px] text-right text-[var(--kaxxa-ink)] tabular-nums disabled:opacity-70" /></label>
                            {selectedList.status === 'ACTIVE' ? <button type="button" onClick={() => updateSelected({ items: selectedList.items.filter(value => value.id !== item.id) })} className="w-7 h-7 rounded-lg text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/8 flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100" aria-label={`Remover ${item.name}`}><X size={13} /></button> : <span />}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}

                {totalItems > 0 && (
                  <div className="sticky bottom-2 mx-2.5 mb-2.5 p-3 rounded-xl border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface)]/95 backdrop-blur-md shadow-lg flex items-center justify-between gap-3">
                    <div className="min-w-0"><p className="text-[9px] text-[var(--kaxxa-muted)]">{saving ? 'Salvando...' : selectedList.status === 'COMPLETED' ? 'RESUMO DA COMPRA' : 'VALOR DOS ITENS COM PREÇO INFORMADO'}</p><strong className="text-sm font-semibold text-[var(--kaxxa-ink)] tabular-nums">{isConcealed ? '••••••' : currency(totals.purchased + totals.planned)}</strong></div>
                    {selectedList.status === 'ACTIVE' && <button type="button" disabled={totalItems === 0} onClick={finishShopping} className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg kaxxa-btn-primary text-[10px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed"><Archive size={13} /> Concluir</button>}
                    {selectedList.status === 'COMPLETED' && !selectedList.transaction_id && !showExpenseForm && <button type="button" onClick={() => { setExpenseAmount(formatInputAmount(totals.purchased || undefined)); setShowExpenseForm(true); }} className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[var(--kaxxa-border)] text-[10px] font-semibold text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]"><Wallet size={13} /> Registrar despesa</button>}
                  </div>
                )}
              </section>
              {selectedList.status === 'ACTIVE' && pendingCount === 0 && totalItems > 0 && <p className="text-center text-[10px] text-[var(--kaxxa-muted)]">Tudo separado. Finalize para guardar esta compra no histórico.</p>}
            </main>
          )}
        </div>
      )}

      {toast && <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[var(--kaxxa-dark)] text-white text-xs shadow-xl">{toast}</div>}
    </div>
  );
}
