'use client';

import { useState, useEffect, Suspense, ReactNode } from 'react';
import {
  CreditCard,
  Landmark,
  Trash2,
  X,
  AlertCircle,
  Plus,
  Camera,
  CheckCircle2,
  Tag,
  Users,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase, getAuthenticatedUser } from '@/lib/supabase';
import { generateUuid } from '@/lib/utils/uuid';
import { accountsService } from '@/lib/services/accounts';
import { cardsService } from '@/lib/services/cards';
import { thirdPartiesService } from '@/lib/services/thirdParties';
import { BankLogo } from '@/app/components/BankLogo';
import { PortalModal } from '@/app/components/PortalModal';

type Category = { id: string; name: string; type: string; parent_id: string | null };
type Account = { id: string; name: string; type: string; balance: number };
type Card = { id: string; name: string; limit: number; due_day: number };
type ThirdParty = { id: string; name: string; type?: string; phone?: string; avatar_url?: string };

function getCachedCategories(): Category[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem('kaxxa_categories_cache');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCachedCategories(cats: Category[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('kaxxa_categories_cache', JSON.stringify(cats));
  } catch {}
}

function notifyDashboardRefresh() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('kaxxa_refresh_data'));
  }
}

function SettingsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Categorias
  const [categories, setCategories] = useState<Category[]>(getCachedCategories);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'MAIN' | 'SUB'>('MAIN');
  const [categoryName, setCategoryName] = useState('');
  const [categoryType, setCategoryType] = useState('EXPENSE');
  const [categoryParentId, setCategoryParentId] = useState<string | null>(null);
  const [categoryParentName, setCategoryParentName] = useState<string>('');

  // Contas
  const [accounts, setAccounts] = useState<Account[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const cached = accountsService.getCachedAccounts();
      return (cached || []).map(a => ({
        id: a.id,
        name: a.name,
        type: a.type,
        balance: Number(a.balance ?? a.initial_balance ?? 0),
      }));
    } catch {
      return [];
    }
  });
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [accountName, setAccountName] = useState('');
  const [accountType, setAccountType] = useState('CORRENTE');
  const [accountBalance, setAccountBalance] = useState('');

  // Cartões
  const [cards, setCards] = useState<Card[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const cached = cardsService.getCachedCards();
      return (cached || []).map(c => ({
        id: c.id,
        name: c.name,
        limit: Number(c.credit_limit ?? 0),
        due_day: c.due_day,
      }));
    } catch {
      return [];
    }
  });
  const [isCardModalOpen, setIsCardModalOpen] = useState(false);
  const [cardName, setCardName] = useState('');
  const [cardLimit, setCardLimit] = useState('');
  const [cardDueDay, setCardDueDay] = useState('10');
  const [cardClosingDay, setCardClosingDay] = useState('5');

  // Terceiros / Pessoas
  const [thirdParties, setThirdParties] = useState<ThirdParty[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const cached = thirdPartiesService.getCachedPeople();
      return (cached || []).map(p => ({
        id: p.id,
        name: p.name,
      }));
    } catch {
      return [];
    }
  });
  const [isThirdPartyModalOpen, setIsThirdPartyModalOpen] = useState(false);
  const [thirdPartyName, setThirdPartyName] = useState('');
  const [thirdPartyPhone, setThirdPartyPhone] = useState('');
  const [thirdPartyAvatar, setThirdPartyAvatar] = useState('');

  // Modal de Confirmação de Exclusão
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'CATEGORY' | 'ACCOUNT' | 'CARD' | 'THIRD_PARTY';
    id: string;
    name: string;
    subWarning?: string;
  } | null>(null);

  useEffect(() => {
    const cachedCats = getCachedCategories();
    if (cachedCats.length > 0) setCategories(cachedCats);

    const cachedAccs = accountsService.getCachedAccounts();
    if (cachedAccs.length > 0) {
      setAccounts(
        cachedAccs.map((a: any) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          balance: Number(a.balance ?? a.initial_balance ?? 0),
        }))
      );
    }

    const cachedCards = cardsService.getCachedCards();
    if (cachedCards.length > 0) {
      setCards(
        cachedCards.map(c => ({
          id: c.id,
          name: c.name,
          limit: Number(c.credit_limit ?? 0),
          due_day: c.due_day,
        }))
      );
    }

    const cachedPeople = thirdPartiesService.getCachedPeople();
    if (cachedPeople.length > 0) {
      setThirdParties(
        cachedPeople.map((p: any) => ({
          id: p.id,
          name: p.name,
        }))
      );
    }

    fetchData();
  }, []);

  const tabParam = (searchParams.get('tab') || 'contas').toLowerCase();

  useEffect(() => {
    if (tabParam === 'perfil' || tabParam === 'assinatura') {
      router.replace(`/dashboard/minha-conta?tab=${tabParam}`);
    }
  }, [tabParam, router]);

  const activeTab: 'CONTAS' | 'CARTOES' | 'CATEGORIAS' | 'TERCEIROS' =
    tabParam === 'cartoes'
      ? 'CARTOES'
      : tabParam === 'categorias'
        ? 'CATEGORIAS'
        : tabParam === 'terceiros' || tabParam === 'pessoas'
          ? 'TERCEIROS'
          : 'CONTAS';

  const handleSelectTab = (newTab: 'CONTAS' | 'CARTOES' | 'CATEGORIAS' | 'TERCEIROS') => {
    const map: Record<typeof newTab, string> = {
      CONTAS: 'contas',
      CARTOES: 'cartoes',
      CATEGORIAS: 'categorias',
      TERCEIROS: 'terceiros',
    };
    router.replace(`/dashboard/configuracoes?tab=${map[newTab]}`, { scroll: false });
  };

  const fetchData = async () => {
    try {
      const user = await getAuthenticatedUser();
      const userIds = [user?.id].filter(Boolean);

      const [catRes, accList, cardList, thirdList] = await Promise.all([
        supabase
          .from('categories')
          .select('*')
          .in('user_id', userIds)
          .order('name')
          .then(
            r => r,
            () => ({ data: null })
          ),
        accountsService.fetchAccounts(),
        cardsService.fetchCards(),
        thirdPartiesService.fetchPeople(),
      ]);

      let cats = (catRes as any)?.data;
      if (!cats || cats.length === 0) {
        if (typeof window !== 'undefined' && user?.id) {
          try {
            const res = await fetch('/api/db', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'select', table: 'categories', filters: { user_id: user.id } }),
            });
            if (res.ok) {
              const json = await res.json();
              if (json?.data && Array.isArray(json.data) && json.data.length > 0) {
                cats = json.data;
              }
            }
          } catch {}
        }
      }

      if (cats && cats.length > 0) {
        setCategories(cats);
        saveCachedCategories(cats);
      }
      if (accList && accList.length > 0) {
        setAccounts(
          accList.map((a: any) => ({
            id: a.id,
            name: a.name,
            type: a.type,
            balance: Number(a.balance ?? a.initial_balance ?? 0),
          }))
        );
      }
      if (cardList && cardList.length > 0) {
        setCards(
          cardList.map(c => ({
            id: c.id,
            name: c.name,
            limit: Number(c.credit_limit ?? 0),
            due_day: c.due_day,
          }))
        );
      }
      if (thirdList && thirdList.length > 0) {
        setThirdParties(
          thirdList.map((p: any) => ({
            id: p.id,
            name: p.name,
          }))
        );
      }
    } catch (e) {
      console.warn('Erro ao carregar dados:', e);
    }
  };

  const resetMessages = () => {
    setErrorMsg('');
    setSuccessMsg('');
  };

  // --- CATEGORIAS ---
  const handleOpenMainCategoryModal = () => {
    setModalMode('MAIN');
    setCategoryName('');
    setCategoryType('EXPENSE');
    setCategoryParentId(null);
    setCategoryParentName('');
    resetMessages();
    setIsCategoryModalOpen(true);
  };

  const handleOpenSubCategoryModal = (parent: Category) => {
    setModalMode('SUB');
    setCategoryName('');
    setCategoryType(parent.type);
    setCategoryParentId(parent.id);
    setCategoryParentName(parent.name);
    resetMessages();
    setIsCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryName.trim()) return;
    setIsSubmitting(true);
    resetMessages();
    try {
      const user = await getAuthenticatedUser();
      if (!user?.id) throw new Error('Usuário não autenticado');
      const newId = generateUuid();
      const payload = {
        id: newId,
        user_id: user.id,
        name: categoryName.trim(),
        type: categoryType,
        parent_id: categoryParentId,
      };

      let saved = false;
      try {
        const { error } = await supabase.from('categories').insert(payload);
        if (!error) saved = true;
      } catch {}

      if (!saved) {
        const res = await fetch('/api/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'insert', table: 'categories', payload }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Erro ao salvar categoria');
        }
      }

      setSuccessMsg('Categoria salva!');
      setCategoryName('');
      setIsCategoryModalOpen(false);

      const newCat: Category = {
        id: newId,
        name: payload.name,
        type: payload.type,
        parent_id: payload.parent_id,
      };
      setCategories(prev => {
        const next = [...prev, newCat];
        saveCachedCategories(next);
        return next;
      });

      fetchData();
      notifyDashboardRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao salvar categoria');
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- EXCLUSÃO ---
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSubmitting(true);
    resetMessages();
    try {
      if (deleteTarget.type === 'CATEGORY') {
        try {
          if (typeof window !== 'undefined') {
            await fetch('/api/db', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'delete', table: 'categories', id: deleteTarget.id }),
            });
          }
        } catch {}
        await supabase.from('categories').delete().eq('parent_id', deleteTarget.id);
        await supabase.from('categories').delete().eq('id', deleteTarget.id);
        setCategories(prev => {
          const next = prev.filter(c => c.id !== deleteTarget.id && c.parent_id !== deleteTarget.id);
          saveCachedCategories(next);
          return next;
        });
      } else if (deleteTarget.type === 'ACCOUNT') {
        await accountsService.deleteAccount(deleteTarget.id);
        setAccounts(prev => prev.filter(a => a.id !== deleteTarget.id));
      } else if (deleteTarget.type === 'CARD') {
        await cardsService.deleteCard(deleteTarget.id);
        setCards(prev => prev.filter(c => c.id !== deleteTarget.id));
      } else if (deleteTarget.type === 'THIRD_PARTY') {
        await thirdPartiesService.deletePerson(deleteTarget.id);
        setThirdParties(prev => prev.filter(t => t.id !== deleteTarget.id));
      }
      setSuccessMsg('Item excluído com sucesso!');
      setDeleteTarget(null);
      fetchData();
      notifyDashboardRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao excluir item.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- CONTAS ---
  const handleOpenAccountModal = () => {
    setAccountName('');
    setAccountType('CORRENTE');
    setAccountBalance('');
    resetMessages();
    setIsAccountModalOpen(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountName.trim()) return;
    setIsSubmitting(true);
    resetMessages();
    try {
      const created = await accountsService.createAccount({
        name: accountName.trim(),
        type: accountType,
        balance: parseFloat(accountBalance || '0'),
      });
      if (created) {
        setSuccessMsg('Conta salva!');
        setIsAccountModalOpen(false);
        fetchData();
        notifyDashboardRefresh();
      } else {
        setErrorMsg('Não foi possível salvar a conta.');
      }
    } catch (err: any) {
      console.error('Erro ao salvar conta:', err);
      setErrorMsg(err?.message || 'Erro ao salvar conta');
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- CARTÕES ---
  const handleOpenCardModal = () => {
    setCardName('');
    setCardLimit('');
    setCardClosingDay('5');
    setCardDueDay('12');
    resetMessages();
    setIsCardModalOpen(true);
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardName.trim()) return;
    setIsSubmitting(true);
    resetMessages();
    try {
      const created = await cardsService.createCard({
        name: cardName.trim(),
        bank: '',
        brand: '',
        last_digits: '0000',
        credit_limit: parseFloat(cardLimit || '0'),
        closing_day: parseInt(cardClosingDay, 10) || 5,
        due_day: parseInt(cardDueDay, 10) || 12,
        color: '#0F6E4A',
      });
      if (created) {
        setSuccessMsg('Cartão salvo!');
        setIsCardModalOpen(false);
        fetchData();
        notifyDashboardRefresh();
      } else {
        setErrorMsg('Não foi possível salvar o cartão.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao salvar cartão.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- TERCEIROS ---
  const handleOpenThirdPartyModal = () => {
    setThirdPartyName('');
    setThirdPartyPhone('');
    setThirdPartyAvatar('');
    resetMessages();
    setIsThirdPartyModalOpen(true);
  };

  const handleSaveThirdParty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!thirdPartyName.trim()) {
      setErrorMsg('Por favor, informe o nome da pessoa.');
      return;
    }
    setIsSubmitting(true);
    resetMessages();
    try {
      const person = await thirdPartiesService.createPerson(thirdPartyName.trim());
      if (person) {
        setThirdParties(prev => [...prev.filter(p => p.id !== person.id), person]);
      }
      setSuccessMsg('Pessoa salva com sucesso!');
      setIsThirdPartyModalOpen(false);
      fetchData();
      notifyDashboardRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao salvar pessoa');
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalAccountsBalance = accounts.reduce((acc, a) => acc + Number(a.balance || 0), 0);
  const totalCardsLimit = cards.reduce((acc, c) => acc + Number(c.limit || 0), 0);
  const parentCategories = categories.filter(c => !c.parent_id);

  const tabs: {
    id: 'CONTAS' | 'CARTOES' | 'CATEGORIAS' | 'TERCEIROS';
    label: string;
    icon: typeof Landmark;
    count: number;
  }[] = [
    { id: 'CONTAS', label: 'Contas', icon: Landmark, count: accounts.length },
    { id: 'CARTOES', label: 'Cartões', icon: CreditCard, count: cards.length },
    { id: 'CATEGORIAS', label: 'Categorias', icon: Tag, count: parentCategories.length },
    { id: 'TERCEIROS', label: 'Pessoas', icon: Users, count: thirdParties.length },
  ];

  const primaryAction =
    activeTab === 'CONTAS'
      ? { label: 'Nova conta', onClick: handleOpenAccountModal }
      : activeTab === 'CARTOES'
        ? { label: 'Novo cartão', onClick: handleOpenCardModal }
        : activeTab === 'CATEGORIAS'
          ? { label: 'Nova categoria', onClick: handleOpenMainCategoryModal }
          : { label: 'Nova pessoa', onClick: handleOpenThirdPartyModal };

  return (
    <div className="space-y-6 pb-10 w-full">
      {/* Cabeçalho Editorial Kaxxa */}
      <header className="kaxxa-reveal flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between pt-1">
        <div>
          <h1 className="text-3xl sm:text-[36px] font-semibold tracking-[-0.03em] text-[var(--kaxxa-ink)] leading-tight">
            Ajustes
          </h1>
          <p className="mt-1 text-xs sm:text-[13px] text-[var(--kaxxa-muted)]">
            Organize suas contas bancárias, cartões, categorias e pessoas cadastradas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Seletor de Abas em Cápsula */}
          <div className="kaxxa-pill-bar rounded-full p-1 inline-flex items-center gap-0.5 flex-wrap">
            {tabs.map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs transition-all duration-150 ${
                    isActive
                      ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white font-semibold'
                      : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] font-medium'
                  }`}
                >
                  <Icon size={13} strokeWidth={isActive ? 2.1 : 1.75} />
                  <span>{tab.label}</span>
                  <span
                    className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded-full ${
                      isActive
                        ? 'bg-white/15 text-white'
                        : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={primaryAction.onClick}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold kaxxa-btn-primary shadow-sm"
          >
            <Plus size={14} strokeWidth={2.2} />
            <span>{primaryAction.label}</span>
          </button>
        </div>
      </header>

      {/* ======================================================== */}
      {/* --- ABA CONTAS --- */}
      {/* ======================================================== */}
      {activeTab === 'CONTAS' && (
        <section className="space-y-4 kaxxa-reveal">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Contas bancárias</h2>
              <p className="text-xs text-[var(--kaxxa-muted)] mt-0.5">
                {accounts.length} {accounts.length === 1 ? 'instituição cadastrada' : 'instituições cadastradas'}
              </p>
            </div>
            {accounts.length > 0 && (
              <div className="text-right">
                <span className="text-[11px] text-[var(--kaxxa-muted)] block">Saldo consolidado</span>
                <span className="text-sm font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                  R$ {totalAccountsBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>
            )}
          </div>

          <div className="kaxxa-card overflow-hidden divide-y divide-[var(--kaxxa-border)]">
            {accounts.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center mx-auto">
                  <Landmark size={20} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[var(--kaxxa-ink)]">Nenhuma conta bancária cadastrada</p>
                  <p className="text-xs text-[var(--kaxxa-muted)] mt-1">
                    Adicione suas contas correntes ou poupanças para consolidar seu saldo.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenAccountModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold kaxxa-btn-primary"
                >
                  <Plus size={13} />
                  <span>Adicionar conta</span>
                </button>
              </div>
            ) : (
              accounts.map(acc => (
                <div
                  key={acc.id}
                  className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] flex items-center justify-center shrink-0">
                      <BankLogo name={acc.name} size="sm" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-sm font-semibold text-[var(--kaxxa-ink)] block truncate">{acc.name}</span>
                      <span className="inline-flex items-center mt-0.5 text-[11px] text-[var(--kaxxa-muted)]">
                        {acc.type === 'CORRENTE'
                          ? 'Conta corrente'
                          : acc.type === 'POUPANCA'
                            ? 'Poupança / Investimento'
                            : acc.type}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <span className="text-sm font-semibold text-[var(--kaxxa-ink)] tabular-nums block">
                        R$ {acc.balance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                      <span className="text-[11px] kaxxa-accent-text font-medium">Saldo atual</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ type: 'ACCOUNT', id: acc.id, name: acc.name })}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                      title="Excluir conta"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* ======================================================== */}
      {/* --- ABA CARTÕES --- */}
      {/* ======================================================== */}
      {activeTab === 'CARTOES' && (
        <section className="space-y-4 kaxxa-reveal">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Cartões de crédito</h2>
              <p className="text-xs text-[var(--kaxxa-muted)] mt-0.5">
                Gerencie seus limites e datas de vencimento.
              </p>
            </div>
            {cards.length > 0 && (
              <div className="text-right">
                <span className="text-[11px] text-[var(--kaxxa-muted)] block">Limite total</span>
                <span className="text-sm font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                  R$ {totalCardsLimit.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>
            )}
          </div>

          {cards.length === 0 ? (
            <div className="kaxxa-card p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center mx-auto">
                <CreditCard size={20} />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--kaxxa-ink)]">Nenhum cartão cadastrado</p>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-1">
                  Cadastre seus cartões para acompanhar faturas e limite disponível.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenCardModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold kaxxa-btn-primary"
              >
                <Plus size={13} />
                <span>Adicionar cartão</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {cards.map(card => (
                <div
                  key={card.id}
                  className="kaxxa-card kaxxa-card-interactive p-5 flex flex-col justify-between gap-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0">
                        <CreditCard size={18} />
                      </div>
                      <div className="min-w-0">
                        <span className="text-sm font-semibold text-[var(--kaxxa-ink)] block truncate">
                          {card.name}
                        </span>
                        <span className="text-xs text-[var(--kaxxa-muted)]">Vence dia {card.due_day}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ type: 'CARD', id: card.id, name: card.name })}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0"
                      title="Excluir cartão"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <div className="pt-3 border-t border-[var(--kaxxa-border)] flex items-baseline justify-between gap-2">
                    <span className="text-xs text-[var(--kaxxa-muted)]">Limite total</span>
                    <span className="text-base font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                      R$ {card.limit.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ======================================================== */}
      {/* --- ABA CATEGORIAS --- */}
      {/* ======================================================== */}
      {activeTab === 'CATEGORIAS' && (
        <section className="space-y-4 kaxxa-reveal">
          <div className="px-1">
            <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Categorias e subcategorias</h2>
            <p className="text-xs text-[var(--kaxxa-muted)] mt-0.5">
              Estruture seus lançamentos de receitas e despesas com clareza.
            </p>
          </div>

          {parentCategories.length === 0 ? (
            <div className="kaxxa-card p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center mx-auto">
                <Tag size={20} />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--kaxxa-ink)]">Nenhuma categoria cadastrada</p>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-1">
                  Crie categorias personalizadas para classificar seu extrato.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenMainCategoryModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold kaxxa-btn-primary"
              >
                <Plus size={13} />
                <span>Criar categoria</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {parentCategories.map(parent => {
                const subs = categories.filter(c => c.parent_id === parent.id);
                const isIncome = parent.type === 'INCOME';

                return (
                  <div key={parent.id} className="kaxxa-card overflow-hidden">
                    <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            isIncome ? 'bg-[var(--kaxxa-accent)]' : 'bg-rose-500'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-[var(--kaxxa-ink)] truncate">
                              {parent.name}
                            </span>
                            <span
                              className={`text-[10.5px] font-medium px-2.5 py-0.5 rounded-full ${
                                isIncome
                                  ? 'kaxxa-accent-bg-soft'
                                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {isIncome ? 'Receita' : 'Despesa'}
                            </span>
                          </div>
                          <span className="text-xs text-[var(--kaxxa-muted)]">
                            {subs.length === 0
                              ? 'Sem subcategorias'
                              : `${subs.length} ${subs.length === 1 ? 'subcategoria' : 'subcategorias'}`}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenSubCategoryModal(parent)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] hover:bg-[var(--kaxxa-accent-soft)] text-[var(--kaxxa-accent)] text-xs font-medium transition-colors"
                        >
                          <Plus size={12} />
                          <span>Subcategoria</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              type: 'CATEGORY',
                              id: parent.id,
                              name: parent.name,
                              subWarning:
                                subs.length > 0
                                  ? `Esta categoria possui ${subs.length} subcategoria(s) vinculada(s) que também serão removidas.`
                                  : undefined,
                            })
                          }
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                          title="Excluir categoria"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {subs.length > 0 && (
                      <div className="bg-[var(--kaxxa-surface-muted)] border-t border-[var(--kaxxa-border)] px-5 py-3.5">
                        <div className="flex flex-wrap gap-2">
                          {subs.map(sub => (
                            <div
                              key={sub.id}
                              className="inline-flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] text-xs text-[var(--kaxxa-ink)] font-medium"
                            >
                              <span>{sub.name}</span>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ type: 'CATEGORY', id: sub.id, name: sub.name })}
                                className="w-5 h-5 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                                title="Excluir subcategoria"
                              >
                                <X size={11} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ======================================================== */}
      {/* --- ABA TERCEIROS / PESSOAS --- */}
      {/* ======================================================== */}
      {activeTab === 'TERCEIROS' && (
        <section className="space-y-4 kaxxa-reveal">
          <div className="px-1">
            <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Pessoas e terceiros</h2>
            <p className="text-xs text-[var(--kaxxa-muted)] mt-0.5">
              Contatos vinculados a empréstimos, faturas compartilhadas e controles de terceiros.
            </p>
          </div>

          {thirdParties.length === 0 ? (
            <div className="kaxxa-card p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center mx-auto">
                <Users size={20} />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--kaxxa-ink)]">Nenhuma pessoa cadastrada</p>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-1">
                  Cadastre familiares ou contatos para rastrear acertos e compras no seu cartão.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenThirdPartyModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold kaxxa-btn-primary"
              >
                <Plus size={13} />
                <span>Adicionar pessoa</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {thirdParties.map(tp => (
                <div
                  key={tp.id}
                  className="kaxxa-card kaxxa-card-interactive p-5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {tp.avatar_url ? (
                      <img
                        src={tp.avatar_url}
                        alt={tp.name}
                        className="w-10 h-10 rounded-full object-cover border border-[var(--kaxxa-border)] shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full kaxxa-accent-bg-soft flex items-center justify-center font-semibold text-sm shrink-0">
                        {tp.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="text-sm font-semibold text-[var(--kaxxa-ink)] block truncate">{tp.name}</span>
                      <p className="text-xs text-[var(--kaxxa-muted)] truncate">{tp.phone || 'Pessoa física'}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ type: 'THIRD_PARTY', id: tp.id, name: tp.name })}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0"
                    title="Excluir pessoa"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ======================================================== */}
      {/* --- POPUPS / MODAIS NO PADRÃO KAXXA --- */}
      {/* ======================================================== */}

      {/* Modal Categoria */}
      {isCategoryModalOpen && (
        <KaxxaModal
          title={modalMode === 'MAIN' ? 'Nova categoria' : 'Nova subcategoria'}
          subtitle={
            modalMode === 'SUB' && categoryParentName
              ? `Vinculada à categoria ${categoryParentName}`
              : 'Agrupe suas receitas e despesas no extrato'
          }
          icon={<Tag size={17} />}
          onClose={() => setIsCategoryModalOpen(false)}
        >
          <form onSubmit={handleSaveCategory} className="space-y-4">
            <Alerts error={errorMsg} success={successMsg} />
            {modalMode === 'MAIN' && (
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-2">Tipo de lançamento</label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                  <button
                    type="button"
                    onClick={() => setCategoryType('EXPENSE')}
                    className={`py-2 text-xs font-semibold rounded-full transition-all ${
                      categoryType === 'EXPENSE'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    Despesa
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategoryType('INCOME')}
                    className={`py-2 text-xs font-semibold rounded-full transition-all ${
                      categoryType === 'INCOME'
                        ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    Receita
                  </button>
                </div>
              </div>
            )}
            <FieldInput
              label={modalMode === 'MAIN' ? 'Nome da categoria' : 'Nome da subcategoria'}
              value={categoryName}
              onChange={setCategoryName}
              placeholder={modalMode === 'MAIN' ? 'Ex: Alimentação, Moradia, Salário...' : 'Ex: Supermercado, Delivery...'}
            />
            <ModalFooter
              onCancel={() => setIsCategoryModalOpen(false)}
              submitLabel={modalMode === 'MAIN' ? 'Salvar categoria' : 'Salvar subcategoria'}
              loading={isSubmitting}
            />
          </form>
        </KaxxaModal>
      )}

      {/* Modal Conta Bancária */}
      {isAccountModalOpen && (
        <KaxxaModal
          title="Nova conta bancária"
          subtitle="Cadastre uma conta para consolidar seu saldo"
          icon={<Landmark size={17} />}
          onClose={() => setIsAccountModalOpen(false)}
        >
          <form onSubmit={handleSaveAccount} className="space-y-4">
            <Alerts error={errorMsg} success={successMsg} />

            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-2">Tipo de conta</label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                <button
                  type="button"
                  onClick={() => setAccountType('CORRENTE')}
                  className={`py-2 text-xs font-semibold rounded-full transition-all ${
                    accountType === 'CORRENTE'
                      ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                      : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                  }`}
                >
                  Conta corrente
                </button>
                <button
                  type="button"
                  onClick={() => setAccountType('POUPANCA')}
                  className={`py-2 text-xs font-semibold rounded-full transition-all ${
                    accountType === 'POUPANCA'
                      ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                      : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                  }`}
                >
                  Poupança / Reserva
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-2">Atalho de bancos</label>
              <div className="flex flex-wrap gap-1.5">
                {['Nubank', 'Itaú', 'Bradesco', 'Inter', 'C6 Bank', 'Santander', 'Caixa', 'Banco do Brasil'].map(b => {
                  const selected = accountName.trim().toLowerCase() === b.toLowerCase();
                  return (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setAccountName(b)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-all ${
                        selected
                          ? 'border-[var(--kaxxa-accent)] kaxxa-accent-bg-soft'
                          : 'bg-[var(--kaxxa-surface-muted)] border-[var(--kaxxa-border)] text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)]'
                      }`}
                    >
                      <BankLogo name={b} size="xs" />
                      <span>{b}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[var(--kaxxa-muted)]">Nome da conta / instituição</label>
                {accountName.trim() && (
                  <div className="flex items-center gap-1.5 text-[11px] font-medium kaxxa-accent-text">
                    <BankLogo name={accountName} size="xs" />
                    <span>Identificado</span>
                  </div>
                )}
              </div>
              <input
                type="text"
                required
                value={accountName}
                onChange={e => setAccountName(e.target.value)}
                placeholder="Ex: Nubank, Itaú, Bradesco..."
                className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] transition-colors"
              />
            </div>

            <FieldInput
              label="Saldo inicial (R$)"
              value={accountBalance}
              onChange={setAccountBalance}
              placeholder="0,00"
              type="number"
              step="0.01"
              required={false}
            />

            <ModalFooter
              onCancel={() => setIsAccountModalOpen(false)}
              submitLabel="Salvar conta"
              loading={isSubmitting}
            />
          </form>
        </KaxxaModal>
      )}

      {/* Modal Cartão de Crédito */}
      {isCardModalOpen && (
        <KaxxaModal
          title="Novo cartão de crédito"
          subtitle="Configure limite e ciclo da fatura"
          icon={<CreditCard size={17} />}
          onClose={() => setIsCardModalOpen(false)}
        >
          <form onSubmit={handleSaveCard} className="space-y-4">
            <Alerts error={errorMsg} success={successMsg} />
            <FieldInput
              label="Nome do cartão"
              value={cardName}
              onChange={setCardName}
              placeholder="Ex: Nubank Ultravioleta, Itaú Black..."
            />
            <FieldInput
              label="Limite total (R$)"
              value={cardLimit}
              onChange={setCardLimit}
              placeholder="Ex: 5000"
              type="number"
              step="0.01"
            />
            <div className="grid grid-cols-2 gap-3">
              <FieldInput
                label="Dia de fechamento"
                value={cardClosingDay}
                onChange={setCardClosingDay}
                placeholder="Ex: 5"
                type="number"
                min="1"
                max="31"
              />
              <FieldInput
                label="Dia de vencimento"
                value={cardDueDay}
                onChange={setCardDueDay}
                placeholder="Ex: 12"
                type="number"
                min="1"
                max="31"
              />
            </div>
            <ModalFooter
              onCancel={() => setIsCardModalOpen(false)}
              submitLabel="Salvar cartão"
              loading={isSubmitting}
            />
          </form>
        </KaxxaModal>
      )}

      {/* Modal Nova Pessoa / Terceiro */}
      {isThirdPartyModalOpen && (
        <KaxxaModal
          title="Nova pessoa"
          subtitle="Cadastre um contato para empréstimos ou faturas"
          icon={<Users size={17} />}
          onClose={() => setIsThirdPartyModalOpen(false)}
        >
          <form onSubmit={handleSaveThirdParty} className="space-y-4">
            <Alerts error={errorMsg} success={successMsg} />

            <div className="flex flex-col items-center justify-center py-1">
              <label className="relative cursor-pointer group">
                <div className="w-16 h-16 rounded-full bg-[var(--kaxxa-surface-muted)] border border-dashed border-[var(--kaxxa-accent)] flex items-center justify-center overflow-hidden transition-transform group-hover:scale-105">
                  {thirdPartyAvatar ? (
                    <img src={thirdPartyAvatar} alt="Foto de perfil" className="w-full h-full object-cover" />
                  ) : (
                    <Camera size={20} className="kaxxa-accent-text" />
                  )}
                </div>
                <input
                  type="file"
                  accept="image/*"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) {
                      if (file.size > 3 * 1024 * 1024) {
                        setErrorMsg('A imagem deve ter no máximo 3MB.');
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = evt => {
                        setThirdPartyAvatar(evt.target?.result as string);
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                  className="hidden"
                />
              </label>
              <span className="text-[11px] text-[var(--kaxxa-muted)] mt-2">
                {thirdPartyAvatar ? 'Foto selecionada (clique para alterar)' : 'Adicionar foto (opcional)'}
              </span>
            </div>

            <FieldInput
              label="Nome da pessoa"
              value={thirdPartyName}
              onChange={setThirdPartyName}
              placeholder="Ex: Lucas Ferreira, Rodrigo..."
            />
            <FieldInput
              label="Telefone / WhatsApp (opcional)"
              value={thirdPartyPhone}
              onChange={setThirdPartyPhone}
              placeholder="Ex: (11) 99999-9999"
              required={false}
            />

            <ModalFooter
              onCancel={() => setIsThirdPartyModalOpen(false)}
              submitLabel="Salvar pessoa"
              loading={isSubmitting}
            />
          </form>
        </KaxxaModal>
      )}

      {/* Modal Confirmação de Exclusão */}
      {deleteTarget && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#09140F]/65 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setDeleteTarget(null)}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-sm rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl p-6 text-center space-y-5 my-auto kaxxa-reveal"
            >
              <div className="w-12 h-12 rounded-2xl bg-rose-500/10 flex items-center justify-center mx-auto text-rose-500">
                <Trash2 size={20} />
              </div>

              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-[var(--kaxxa-ink)]">
                  {deleteTarget.type === 'CATEGORY'
                    ? 'Excluir categoria'
                    : deleteTarget.type === 'ACCOUNT'
                      ? 'Excluir conta'
                      : deleteTarget.type === 'CARD'
                        ? 'Excluir cartão'
                        : 'Excluir pessoa'}
                </h3>
                <p className="text-xs text-[var(--kaxxa-muted)] leading-relaxed">
                  Tem certeza que deseja excluir <strong className="text-[var(--kaxxa-ink)]">&quot;{deleteTarget.name}&quot;</strong>? Esta ação não poderá ser desfeita.
                </p>
                {deleteTarget.subWarning && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-500/10 rounded-2xl p-3 font-medium mt-2">
                    {deleteTarget.subWarning}
                  </p>
                )}
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setDeleteTarget(null)}
                  className="flex-1 py-2.5 px-4 rounded-full bg-[var(--kaxxa-surface-muted)] hover:opacity-85 text-[var(--kaxxa-ink)] text-xs font-semibold transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleConfirmDelete}
                  className="flex-1 py-2.5 px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-all shadow-sm disabled:opacity-50"
                >
                  {isSubmitting ? 'Excluindo...' : 'Excluir'}
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}

function KaxxaModal({
  title,
  subtitle,
  icon,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: ReactNode;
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
          className="w-full max-w-md rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden m-auto kaxxa-reveal shrink-0"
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
        </div>
      </div>
    </PortalModal>
  );
}

function FieldInput({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  step,
  min,
  max,
  required = true,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  type?: string;
  step?: string;
  min?: string;
  max?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">{label}</label>
      <input
        type={type}
        step={step}
        min={min}
        max={max}
        required={required}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] transition-colors"
      />
    </div>
  );
}

function ModalFooter({
  onCancel,
  submitLabel,
  loading,
}: {
  onCancel: () => void;
  submitLabel: string;
  loading: boolean;
}) {
  return (
    <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--kaxxa-border)]">
      <button
        type="button"
        onClick={onCancel}
        className="px-4 py-2.5 rounded-full text-xs font-semibold text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
      >
        Cancelar
      </button>
      <button
        type="submit"
        disabled={loading}
        className="px-5 py-2.5 rounded-full text-xs font-semibold kaxxa-btn-primary shadow-sm disabled:opacity-50"
      >
        {loading ? 'Salvando...' : submitLabel}
      </button>
    </div>
  );
}

function Alerts({ error, success }: { error: string; success: string }) {
  if (!error && !success) return null;
  return (
    <>
      {error && (
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 bg-rose-500/10 px-3.5 py-2.5 rounded-2xl text-xs font-medium">
          <AlertCircle size={14} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 kaxxa-accent-bg-soft px-3.5 py-2.5 rounded-2xl text-xs font-medium">
          <CheckCircle2 size={14} className="shrink-0" />
          <span>{success}</span>
        </div>
      )}
    </>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 flex items-center justify-center min-h-[300px]">
          <div className="animate-spin rounded-full h-7 w-7 border-2 border-[var(--kaxxa-border)] border-t-[var(--kaxxa-accent)]" />
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
