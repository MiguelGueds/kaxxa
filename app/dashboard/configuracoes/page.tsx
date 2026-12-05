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
  Pencil,
  Search,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  Database,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase, getAuthenticatedUser } from '@/lib/supabase';
import { generateUuid } from '@/lib/utils/uuid';
import { accountsService } from '@/lib/services/accounts';
import { cardsService } from '@/lib/services/cards';
import { thirdPartiesService, compressAvatarImage } from '@/lib/services/thirdParties';
import { BankLogo } from '@/app/components/BankLogo';
import { PortalModal } from '@/app/components/PortalModal';
import { clearFinancialData, DataCleanupScope } from '@/lib/services/dataCleanup';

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
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<'MAIN' | 'SUB'>('MAIN');
  const [categoryName, setCategoryName] = useState('');
  const [categoryType, setCategoryType] = useState('EXPENSE');
  const [categoryParentId, setCategoryParentId] = useState<string | null>(null);
  const [categoryParentName, setCategoryParentName] = useState<string>('');
  const [categoryFilterType, setCategoryFilterType] = useState<'ALL' | 'EXPENSE' | 'INCOME'>('ALL');
  const [categorySearch, setCategorySearch] = useState('');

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
        phone: p.phone,
        avatar_url: p.avatar_url,
      }));
    } catch {
      return [];
    }
  });
  const [isThirdPartyModalOpen, setIsThirdPartyModalOpen] = useState(false);
  const [editingThirdPartyId, setEditingThirdPartyId] = useState<string | null>(null);
  const [thirdPartyName, setThirdPartyName] = useState('');
  const [personSearch, setPersonSearch] = useState('');
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<Record<string, boolean>>({});
  const [thirdPartyPhone, setThirdPartyPhone] = useState('');
  const [thirdPartyAvatar, setThirdPartyAvatar] = useState('');

  // Modal de Confirmação de Exclusão
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'CATEGORY' | 'ACCOUNT' | 'CARD' | 'THIRD_PARTY';
    id: string;
    name: string;
    subWarning?: string;
  } | null>(null);
  const [cleanupTarget, setCleanupTarget] = useState<DataCleanupScope | null>(null);
  const [cleanupConfirmation, setCleanupConfirmation] = useState('');
  const [cleanupError, setCleanupError] = useState('');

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
        cachedPeople.map(p => ({
          id: p.id,
          name: p.name,
          phone: p.phone,
          avatar_url: p.avatar_url,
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

  const activeTab: 'CONTAS' | 'CARTOES' | 'CATEGORIAS' | 'TERCEIROS' | 'DADOS' =
    tabParam === 'cartoes'
      ? 'CARTOES'
      : tabParam === 'categorias'
        ? 'CATEGORIAS'
        : tabParam === 'terceiros' || tabParam === 'pessoas'
          ? 'TERCEIROS'
          : tabParam === 'dados'
            ? 'DADOS'
            : 'CONTAS';

  const handleSelectTab = (newTab: 'CONTAS' | 'CARTOES' | 'CATEGORIAS' | 'TERCEIROS' | 'DADOS') => {
    const map: Record<typeof newTab, string> = {
      CONTAS: 'contas',
      CARTOES: 'cartoes',
      CATEGORIAS: 'categorias',
      TERCEIROS: 'terceiros',
      DADOS: 'dados',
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
          thirdList.map(p => ({
            id: p.id,
            name: p.name,
            phone: p.phone,
            avatar_url: p.avatar_url,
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
  const handleOpenMainCategoryModal = (defaultType: 'EXPENSE' | 'INCOME' = 'EXPENSE') => {
    setEditingCategoryId(null);
    setModalMode('MAIN');
    setCategoryName('');
    setCategoryType(defaultType);
    setCategoryParentId(null);
    setCategoryParentName('');
    resetMessages();
    setIsCategoryModalOpen(true);
  };

  const handleOpenSubCategoryModal = (parent: Category) => {
    setEditingCategoryId(null);
    setModalMode('SUB');
    setCategoryName('');
    setCategoryType(parent.type);
    setCategoryParentId(parent.id);
    setCategoryParentName(parent.name);
    resetMessages();
    setIsCategoryModalOpen(true);
  };

  const handleOpenEditCategoryModal = (cat: Category) => {
    setEditingCategoryId(cat.id);
    const isSub = Boolean(cat.parent_id);
    setModalMode(isSub ? 'SUB' : 'MAIN');
    setCategoryName(cat.name);
    setCategoryType(cat.type);
    setCategoryParentId(cat.parent_id || null);
    const parentObj = isSub ? categories.find(c => c.id === cat.parent_id) : null;
    setCategoryParentName(parentObj?.name || '');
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
      const trimmedName = categoryName.trim();

      if (editingCategoryId) {
        const updatePayload: Record<string, any> = {
          name: trimmedName,
          type: categoryType,
          parent_id: modalMode === 'SUB' ? categoryParentId : null,
        };

        let updated = false;
        try {
          const { error } = await supabase
            .from('categories')
            .update(updatePayload)
            .eq('id', editingCategoryId)
            .eq('user_id', user.id);
          if (!error) updated = true;
        } catch {}

        if (!updated) {
          const res = await fetch('/api/db', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'update',
              table: 'categories',
              id: editingCategoryId,
              payload: updatePayload,
            }),
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.error || 'Erro ao atualizar categoria');
          }
        }

        // Se for categoria principal e mudou o tipo, sincroniza as subcategorias filhas
        if (modalMode === 'MAIN') {
          const children = categories.filter(c => c.parent_id === editingCategoryId && c.type !== categoryType);
          for (const child of children) {
            try {
              const { error } = await supabase
                .from('categories')
                .update({ type: categoryType })
                .eq('id', child.id)
                .eq('user_id', user.id);
              if (error) {
                await fetch('/api/db', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'update',
                    table: 'categories',
                    id: child.id,
                    payload: { type: categoryType },
                  }),
                });
              }
            } catch {}
          }
        }

        setCategories(prev => {
          const next = prev.map(c => {
            if (c.id === editingCategoryId) {
              return {
                ...c,
                name: trimmedName,
                type: categoryType,
                parent_id: modalMode === 'SUB' ? categoryParentId : null,
              };
            }
            if (modalMode === 'MAIN' && c.parent_id === editingCategoryId) {
              return { ...c, type: categoryType };
            }
            return c;
          });
          saveCachedCategories(next);
          return next;
        });

        setSuccessMsg('Categoria atualizada!');
        setCategoryName('');
        setEditingCategoryId(null);
        setIsCategoryModalOpen(false);
        fetchData();
        notifyDashboardRefresh();
        return;
      }

      const newId = generateUuid();
      const payload = {
        id: newId,
        user_id: user.id,
        name: trimmedName,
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

  const handleConfirmDataCleanup = async () => {
    if (!cleanupTarget || cleanupConfirmation.trim() !== 'APAGAR') return;
    setIsSubmitting(true);
    setCleanupError('');
    try {
      await clearFinancialData(cleanupTarget);
      setCleanupTarget(null);
      setCleanupConfirmation('');
      setSuccessMsg('Os dados selecionados foram apagados.');
      await fetchData();
    } catch (err: any) {
      setCleanupError(err?.message || 'Não foi possível apagar esses dados.');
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
      const parsedBalance = parseFloat(accountBalance || '0') || 0;
      const created = await accountsService.createAccount({
        name: accountName.trim(),
        type: accountType,
        balance: parsedBalance,
      });
      if (created) {
        setAccounts(prev => [
          ...prev.filter(a => a.id !== created.id),
          {
            id: created.id,
            name: created.name,
            type: created.type,
            balance: Number(created.balance ?? created.initial_balance ?? parsedBalance),
          },
        ]);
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
      const parsedLimit = parseFloat(cardLimit || '0') || 0;
      const parsedClosing = parseInt(cardClosingDay, 10) || 5;
      const parsedDue = parseInt(cardDueDay, 10) || 12;
      const created = await cardsService.createCard({
        name: cardName.trim(),
        bank: '',
        brand: '',
        last_digits: '0000',
        credit_limit: parsedLimit,
        closing_day: parsedClosing,
        due_day: parsedDue,
        color: '#0F6E4A',
      });
      if (created) {
        setCards(prev => [
          ...prev.filter(c => c.id !== created.id),
          {
            id: created.id,
            name: created.name,
            limit: Number(created.credit_limit ?? parsedLimit),
            due_day: created.due_day ?? parsedDue,
          },
        ]);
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
    setEditingThirdPartyId(null);
    setThirdPartyName('');
    setThirdPartyPhone('');
    setThirdPartyAvatar('');
    resetMessages();
    setIsThirdPartyModalOpen(true);
  };

  const handleOpenEditThirdPartyModal = (tp: ThirdParty) => {
    setEditingThirdPartyId(tp.id);
    setThirdPartyName(tp.name);
    setThirdPartyPhone(tp.phone || '');
    setThirdPartyAvatar(tp.avatar_url || '');
    resetMessages();
    setIsThirdPartyModalOpen(true);
  };

  const handleQuickPersonPhotoUpload = async (tp: ThirdParty, file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('A imagem deve ter no máximo 5MB.');
      return;
    }
    try {
      const compressed = await compressAvatarImage(file);
      setThirdParties(prev => prev.map(item => (item.id === tp.id ? { ...item, avatar_url: compressed } : item)));
      await thirdPartiesService.updatePerson(tp.id, { avatar_url: compressed });
      notifyDashboardRefresh();
    } catch (err) {
      console.error('Erro ao atualizar foto da pessoa:', err);
    }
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
      if (editingThirdPartyId) {
        const updated = await thirdPartiesService.updatePerson(editingThirdPartyId, {
          name: thirdPartyName.trim(),
          phone: thirdPartyPhone.trim(),
          avatar_url: thirdPartyAvatar ? thirdPartyAvatar : null,
        });
        if (updated) {
          setThirdParties(prev => prev.map(p => (p.id === updated.id ? updated : p)));
        }
        setSuccessMsg('Pessoa atualizada com sucesso!');
      } else {
        const person = await thirdPartiesService.createPerson(thirdPartyName.trim(), {
          phone: thirdPartyPhone.trim() || undefined,
          avatar_url: thirdPartyAvatar || undefined,
        });
        if (person) {
          setThirdParties(prev => [...prev.filter(p => p.id !== person.id), person]);
        }
        setSuccessMsg('Pessoa salva com sucesso!');
      }
      setIsThirdPartyModalOpen(false);
      setEditingThirdPartyId(null);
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

  const sectionHeader =
    activeTab === 'CONTAS'
      ? {
          title: 'Contas bancárias',
          subtitle: `${accounts.length} ${accounts.length === 1 ? 'conta cadastrada' : 'contas cadastradas'} · Saldo consolidado R$ ${totalAccountsBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
          ctaLabel: 'Nova conta',
          onCta: handleOpenAccountModal,
        }
      : activeTab === 'CARTOES'
        ? {
            title: 'Cartões de crédito',
            subtitle: `${cards.length} ${cards.length === 1 ? 'cartão cadastrado' : 'cartões cadastrados'} · Limite total R$ ${totalCardsLimit.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
            ctaLabel: 'Novo cartão',
            onCta: handleOpenCardModal,
          }
        : activeTab === 'CATEGORIAS'
          ? {
              title: 'Categorias',
              subtitle: `${parentCategories.length} ${parentCategories.length === 1 ? 'categoria principal' : 'categorias principais'} para organizar receitas e despesas`,
              ctaLabel: 'Nova categoria',
              onCta: handleOpenMainCategoryModal,
            }
          : activeTab === 'TERCEIROS'
          ? {
              title: 'Pessoas e terceiros',
              subtitle: `${thirdParties.length} ${thirdParties.length === 1 ? 'pessoa cadastrada' : 'pessoas cadastradas'} para rateios e empréstimos`,
              ctaLabel: 'Nova pessoa',
              onCta: handleOpenThirdPartyModal,
            }
          : {
              title: 'Dados e privacidade',
              subtitle: 'Escolha quais grupos de dados apagar da sua conta',
              ctaLabel: '',
              onCta: () => {},
            };

  return (
    <div className="space-y-4 pb-10 w-full">
      {/* Barra Compacta Base 01 v3 com Seletor de Abas Integrado */}
      <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="kaxxa-v3-seg self-start overflow-x-auto max-w-full">
            {(
              [
                ['CONTAS', 'Contas'],
                ['CARTOES', 'Cartões'],
                ['CATEGORIAS', 'Categorias'],
                ['TERCEIROS', 'Pessoas'],
                ['DADOS', 'Dados'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => handleSelectTab(key)}
                className={`kaxxa-v3-seg-btn ${activeTab === key ? 'kaxxa-v3-seg-btn-active' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>

          <p className="text-xs text-[var(--kaxxa-muted)] tabular-nums">
            {sectionHeader.subtitle}
          </p>
        </div>

        {activeTab !== 'DADOS' && <button
          type="button"
          onClick={() => sectionHeader.onCta()}
          className="inline-flex items-center gap-1.5 px-3.5 h-[32px] rounded-[10px] text-xs font-medium kaxxa-btn-primary self-start lg:self-auto"
        >
          <Plus size={13} strokeWidth={2.2} />
          <span>{sectionHeader.ctaLabel}</span>
        </button>}
      </header>

      {/* ======================================================== */}
      {/* --- ABA CONTAS --- */}
      {/* ======================================================== */}
      {activeTab === 'CONTAS' && (
        <section className="kaxxa-reveal">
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
                    <BankLogo name={acc.name} size="md" />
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
        <section className="kaxxa-reveal">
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
                      <BankLogo name={card.name} size="md" />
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
      {activeTab === 'CATEGORIAS' && (() => {
        const expenseParentsCount = parentCategories.filter(c => c.type !== 'INCOME').length;
        const incomeParentsCount = parentCategories.filter(c => c.type === 'INCOME').length;
        const totalSubsCount = categories.filter(c => Boolean(c.parent_id)).length;
        const q = categorySearch.trim().toLowerCase();

        const filteredParents = parentCategories
          .filter(parent => {
            if (categoryFilterType === 'EXPENSE' && parent.type === 'INCOME') return false;
            if (categoryFilterType === 'INCOME' && parent.type !== 'INCOME') return false;
            if (!q) return true;
            if (parent.name.toLowerCase().includes(q)) return true;
            const subs = categories.filter(c => c.parent_id === parent.id);
            return subs.some(s => s.name.toLowerCase().includes(q));
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

        return (
          <section className="space-y-4 kaxxa-reveal">
            {/* Barra de Filtros + Busca de Categorias */}
            {parentCategories.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="kaxxa-pill-bar rounded-full p-1 inline-flex items-center gap-0.5 self-start">
                  {(
                    [
                      ['ALL', `Todas (${parentCategories.length})`],
                      ['EXPENSE', `Despesas (${expenseParentsCount})`],
                      ['INCOME', `Receitas (${incomeParentsCount})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCategoryFilterType(key)}
                      className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all ${
                        categoryFilterType === key
                          ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white font-semibold'
                          : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] font-medium'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-3">
                  <span className="hidden md:inline-block text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
                    {totalSubsCount} {totalSubsCount === 1 ? 'subcategoria' : 'subcategorias'}
                  </span>
                  <div className="relative flex-1 sm:w-64">
                    <Search
                      size={14}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] pointer-events-none"
                    />
                    <input
                      type="text"
                      value={categorySearch}
                      onChange={e => setCategorySearch(e.target.value)}
                      placeholder="Buscar categoria ou subcategoria..."
                      className="w-full rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] pl-9 pr-8 py-2 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                    {categorySearch && (
                      <button
                        type="button"
                        onClick={() => setCategorySearch('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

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
                  onClick={() => handleOpenMainCategoryModal()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold kaxxa-btn-primary"
                >
                  <Plus size={13} />
                  <span>Criar categoria</span>
                </button>
              </div>
            ) : filteredParents.length === 0 ? (
              <div className="kaxxa-card p-8 text-center text-xs text-[var(--kaxxa-muted)]">
                Nenhuma categoria encontrada para o filtro atual.
              </div>
            ) : (() => {
              const expenseList = filteredParents.filter(p => p.type !== 'INCOME');
              const incomeList = filteredParents.filter(p => p.type === 'INCOME');

              const renderCategoryCard = (parent: Category) => {
                const subs = categories
                  .filter(c => c.parent_id === parent.id)
                  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
                const isIncome = parent.type === 'INCOME';
                const isExpanded = Boolean(q) || Boolean(expandedCategoryIds[parent.id]);

                return (
                  <div
                    key={parent.id}
                    className="kaxxa-card overflow-hidden flex flex-col"
                  >
                    {/* Cabeçalho editorial recolhível da categoria principal */}
                    <div
                      onClick={() =>
                        setExpandedCategoryIds(prev => ({ ...prev, [parent.id]: !prev[parent.id] }))
                      }
                      className={`px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-[var(--kaxxa-surface-muted)] transition-colors ${
                        isExpanded ? 'border-b border-[var(--kaxxa-border)]' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-1 h-6 rounded-full shrink-0 ${
                            isIncome ? 'bg-[#10B981]' : 'bg-rose-500'
                          }`}
                        />
                        <div className="min-w-0">
                          <h4 className="text-sm font-semibold text-[var(--kaxxa-ink)] truncate">
                            {parent.name}
                          </h4>
                          <span className="text-[11px] text-[var(--kaxxa-muted)] block">
                            {subs.length === 0
                              ? 'Sem subcategorias'
                              : `${subs.length} ${subs.length === 1 ? 'subcategoria' : 'subcategorias'}`}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleOpenSubCategoryModal(parent)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--kaxxa-surface-muted)] hover:bg-[var(--kaxxa-accent-soft)] text-[var(--kaxxa-ink)] hover:text-[var(--kaxxa-accent)] text-[11px] font-semibold transition-colors"
                          title="Adicionar subcategoria"
                        >
                          <Plus size={11} />
                          <span className="hidden sm:inline">Sub</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEditCategoryModal(parent)}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
                          title="Editar categoria"
                        >
                          <Pencil size={12.5} />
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
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                          title="Excluir categoria"
                        >
                          <Trash2 size={12.5} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCategoryIds(prev => ({ ...prev, [parent.id]: !prev[parent.id] }))
                          }
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                          title={isExpanded ? 'Recolher subcategorias' : 'Expandir subcategorias'}
                        >
                          <ChevronDown
                            size={14}
                            className={`transition-transform duration-150 ${isExpanded ? 'rotate-180' : ''}`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Subcategorias expansíveis (só aparecem ao abrir ou ao buscar) */}
                    {isExpanded && (
                      subs.length === 0 ? (
                        <div className="px-4 py-2.5">
                          <button
                            type="button"
                            onClick={() => handleOpenSubCategoryModal(parent)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-accent)] transition-colors"
                          >
                            <Plus size={12} />
                            <span>Adicionar subcategoria em {parent.name}</span>
                          </button>
                        </div>
                      ) : (
                        <div className="divide-y divide-[var(--kaxxa-border)] max-h-60 overflow-y-auto custom-scrollbar">
                          {subs.map(sub => {
                            const isHighlighted = q && sub.name.toLowerCase().includes(q);
                            return (
                              <div
                                key={sub.id}
                                className={`px-4 py-2 flex items-center justify-between gap-2 transition-colors hover:bg-[var(--kaxxa-surface-muted)] ${
                                  isHighlighted ? 'bg-[var(--kaxxa-accent-soft)]' : ''
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0 pl-2">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                      isIncome ? 'bg-[#10B981]' : 'bg-rose-400'
                                    }`}
                                  />
                                  <span className="text-xs font-medium text-[var(--kaxxa-ink)] truncate">
                                    {sub.name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditCategoryModal(sub)}
                                    className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface)] transition-colors"
                                    title="Editar subcategoria"
                                  >
                                    <Pencil size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget({ type: 'CATEGORY', id: sub.id, name: sub.name })}
                                    className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                                    title="Excluir subcategoria"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )
                    )}
                  </div>
                );
              };

              return (
                <div className="space-y-6">
                  {/* SEÇÃO 1: DESPESAS (SAÍDAS) */}
                  {(categoryFilterType === 'ALL' || categoryFilterType === 'EXPENSE') && expenseList.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--kaxxa-border)]">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                            <ArrowUpRight size={15} />
                          </div>
                          <div>
                            <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)]">
                              Despesas (Saídas)
                            </h3>
                            <p className="text-[11px] text-[var(--kaxxa-muted)]">
                              {expenseList.length} {expenseList.length === 1 ? 'categoria' : 'categorias'} de gastos e contas
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenMainCategoryModal('EXPENSE')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/10 hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-semibold transition-colors"
                        >
                          <Plus size={12} />
                          <span>Nova despesa</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
                        {expenseList.map(renderCategoryCard)}
                      </div>
                    </div>
                  )}

                  {/* SEÇÃO 2: RECEITAS (ENTRADAS) */}
                  {(categoryFilterType === 'ALL' || categoryFilterType === 'INCOME') && incomeList.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--kaxxa-border)]">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0">
                            <ArrowDownLeft size={15} />
                          </div>
                          <div>
                            <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)]">
                              Receitas (Entradas)
                            </h3>
                            <p className="text-[11px] text-[var(--kaxxa-muted)]">
                              {incomeList.length} {incomeList.length === 1 ? 'categoria' : 'categorias'} de ganhos e rendimentos
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenMainCategoryModal('INCOME')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full kaxxa-accent-bg-soft hover:opacity-85 text-xs font-semibold transition-opacity"
                        >
                          <Plus size={12} />
                          <span>Nova receita</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
                        {incomeList.map(renderCategoryCard)}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </section>
        );
      })()}

      {/* ======================================================== */}
      {/* --- ABA TERCEIROS / PESSOAS --- */}
      {/* ======================================================== */}
      {activeTab === 'TERCEIROS' && (() => {
        const pq = personSearch.trim().toLowerCase();
        const filteredPeople = thirdParties
          .filter(tp => !pq || tp.name.toLowerCase().includes(pq) || (tp.phone || '').toLowerCase().includes(pq))
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

        return (
        <section className="space-y-4">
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
            <div className="kaxxa-card overflow-hidden">
              {/* Barra superior minimalista com busca + contagem */}
              <div className="px-4 py-3 border-b border-[var(--kaxxa-border)] flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] pointer-events-none" />
                  <input
                    type="text"
                    value={personSearch}
                    onChange={e => setPersonSearch(e.target.value)}
                    placeholder="Buscar pessoa por nome ou telefone..."
                    className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] pl-8 pr-7 py-1.5 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[#10B981]"
                  />
                  {personSearch && (
                    <button
                      type="button"
                      onClick={() => setPersonSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
                <span className="text-[11px] font-medium text-[var(--kaxxa-muted)] tabular-nums">
                  {filteredPeople.length} {filteredPeople.length === 1 ? 'pessoa' : 'pessoas'}
                </span>
              </div>

              {/* Lista minimalista estilo Feesplit */}
              {filteredPeople.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--kaxxa-muted)]">
                  Nenhuma pessoa encontrada para &ldquo;{personSearch}&rdquo;.
                </div>
              ) : (
                <div className="divide-y divide-[var(--kaxxa-border)]">
                  {filteredPeople.map(tp => (
                    <div
                      key={tp.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--kaxxa-surface-muted)] transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <label
                          className="relative cursor-pointer shrink-0 group/avatar"
                          title="Alterar foto"
                        >
                          {tp.avatar_url ? (
                            <img
                              src={tp.avatar_url}
                              alt={tp.name}
                              className="w-9 h-9 rounded-full object-cover"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] flex items-center justify-center font-semibold text-xs">
                              {tp.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <span className="absolute inset-0 rounded-full bg-black/45 text-white opacity-0 group-hover/avatar:opacity-100 flex items-center justify-center transition-opacity">
                            <Camera size={12} />
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={e => {
                              const file = e.target.files?.[0];
                              if (file) handleQuickPersonPhotoUpload(tp, file);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                        <div className="min-w-0">
                          <span className="text-[13.5px] font-semibold text-[var(--kaxxa-ink)] block truncate">
                            {tp.name}
                          </span>
                          <span className="text-[11px] text-[var(--kaxxa-muted)] block truncate">
                            {tp.phone || 'Contato cadastrado'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenEditThirdPartyModal(tp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface)] transition-colors"
                          title="Editar pessoa e foto"
                        >
                          <Pencil size={11.5} />
                          <span className="hidden sm:inline">Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ type: 'THIRD_PARTY', id: tp.id, name: tp.name })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                          title="Excluir pessoa"
                        >
                          <Trash2 size={11.5} />
                          <span className="hidden sm:inline">Excluir</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
        );
      })()}

      {activeTab === 'DADOS' && (
        <section className="kaxxa-reveal space-y-4">
          <div className="kaxxa-card p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center kaxxa-accent-text shrink-0"><Database size={18} /></div>
              <div>
                <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Limpeza seletiva</h2>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-1 leading-relaxed">Apague apenas o grupo escolhido. A exclusão também remove os registros vinculados e não pode ser desfeita.</p>
              </div>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {([
              ['ACCOUNT_DATA', 'Contas e extratos', 'Apaga contas bancárias e os lançamentos vinculados.'],
              ['CARD_DATA', 'Cartões e faturas', 'Apaga cartões e os lançamentos vinculados às faturas.'],
              ['TRANSACTIONS', 'Todos os lançamentos', 'Apaga os lançamentos do extrato, mantendo contas e cartões.'],
              ['INVESTMENTS', 'Investimentos', 'Apaga os registros de investimentos.'],
              ['CATEGORIES', 'Categorias', 'Apaga as categorias personalizadas.'],
              ['PEOPLE', 'Pessoas e acertos', 'Apaga pessoas e dívidas compartilhadas vinculadas a elas.'],
              ['SHOPPING_LISTS', 'Listas de compras', 'Apaga suas listas e itens de compras.'],
              ['HABITS', 'Metas e hábitos', 'Apaga metas, check-ins e comentários de hábitos.'],
            ] as [DataCleanupScope, string, string][]).map(([scope, title, description]) => (
              <button key={scope} type="button" onClick={() => { setCleanupTarget(scope); setCleanupConfirmation(''); setCleanupError(''); }} className="kaxxa-card p-4 text-left hover:border-rose-500/40 hover:bg-rose-500/[0.03] transition-colors group">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)]">{title}</h3>
                  <Trash2 size={15} className="text-[var(--kaxxa-muted)] group-hover:text-rose-500 transition-colors" />
                </div>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-2 leading-relaxed">{description}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {cleanupTarget && (
        <PortalModal>
          <div className="fixed inset-0 z-[99999] bg-[#0D1613]/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => !isSubmitting && setCleanupTarget(null)}>
            <div className="w-full max-w-md rounded-3xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl p-6 space-y-4 kaxxa-reveal" onClick={e => e.stopPropagation()}>
              <div className="w-11 h-11 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center"><Trash2 size={19} /></div>
              <div>
                <h2 className="text-base font-semibold text-[var(--kaxxa-ink)]">Confirmar exclusão</h2>
                <p className="text-sm text-[var(--kaxxa-muted)] mt-2 leading-relaxed">Você está prestes a apagar <strong className="text-[var(--kaxxa-ink)]">{{ACCOUNT_DATA:'contas e extratos',CARD_DATA:'cartões e faturas',TRANSACTIONS:'todos os lançamentos',INVESTMENTS:'investimentos',CATEGORIES:'categorias',PEOPLE:'pessoas e acertos',SHOPPING_LISTS:'listas de compras',HABITS:'metas e hábitos'}[cleanupTarget]}</strong> e os dados vinculados. Essa ação é permanente.</p>
              </div>
              <label className="block text-xs font-medium text-[var(--kaxxa-ink)]">Digite APAGAR para continuar
                <input autoFocus value={cleanupConfirmation} onChange={e => setCleanupConfirmation(e.target.value)} className="mt-2 w-full h-11 rounded-xl border border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] px-3 text-sm outline-none focus:border-rose-500" placeholder="APAGAR" />
              </label>
              {cleanupError && <p role="alert" className="text-xs text-rose-500">{cleanupError}</p>}
              <div className="flex gap-2 pt-1">
                <button type="button" disabled={isSubmitting} onClick={() => setCleanupTarget(null)} className="flex-1 py-2.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] text-xs font-semibold disabled:opacity-50">Cancelar</button>
                <button type="button" disabled={isSubmitting || cleanupConfirmation.trim() !== 'APAGAR'} onClick={handleConfirmDataCleanup} className="flex-1 py-2.5 rounded-full bg-rose-600 text-white text-xs font-semibold disabled:opacity-40">{isSubmitting ? 'Apagando…' : 'Apagar dados'}</button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}

      {/* ======================================================== */}
      {/* --- POPUPS / MODAIS NO PADRÃO KAXXA --- */}
      {/* ======================================================== */}

      {/* Modal Nova / Editar Categoria e Subcategoria */}
      {isCategoryModalOpen && (
        <KaxxaModal
          title={
            editingCategoryId
              ? modalMode === 'MAIN'
                ? 'Editar categoria'
                : 'Editar subcategoria'
              : modalMode === 'MAIN'
                ? 'Nova categoria'
                : 'Nova subcategoria'
          }
          subtitle={
            modalMode === 'SUB' && categoryParentName
              ? `Vinculada à categoria ${categoryParentName}`
              : 'Agrupe suas receitas e despesas no extrato'
          }
          icon={editingCategoryId ? <Pencil size={16} /> : <Tag size={17} />}
          onClose={() => {
            setIsCategoryModalOpen(false);
            setEditingCategoryId(null);
          }}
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
            {modalMode === 'SUB' && editingCategoryId && (
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                  Categoria principal
                </label>
                <select
                  value={categoryParentId || ''}
                  onChange={e => {
                    const nextParent = parentCategories.find(p => p.id === e.target.value);
                    setCategoryParentId(e.target.value || null);
                    if (nextParent) {
                      setCategoryParentName(nextParent.name);
                      setCategoryType(nextParent.type);
                    }
                  }}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                >
                  {parentCategories
                    .filter(p => p.type === categoryType)
                    .map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </div>
            )}
            <FieldInput
              label={modalMode === 'MAIN' ? 'Nome da categoria' : 'Nome da subcategoria'}
              value={categoryName}
              onChange={setCategoryName}
              placeholder={modalMode === 'MAIN' ? 'Ex: Alimentação, Moradia, Salário...' : 'Ex: Supermercado, Delivery...'}
            />
            <ModalFooter
              onCancel={() => {
                setIsCategoryModalOpen(false);
                setEditingCategoryId(null);
              }}
              submitLabel={
                editingCategoryId
                  ? 'Salvar alterações'
                  : modalMode === 'MAIN'
                    ? 'Salvar categoria'
                    : 'Salvar subcategoria'
              }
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

      {/* Modal Nova / Editar Pessoa / Terceiro */}
      {isThirdPartyModalOpen && (
        <KaxxaModal
          title={editingThirdPartyId ? 'Editar pessoa' : 'Nova pessoa'}
          subtitle={
            editingThirdPartyId
              ? 'Atualize foto, nome ou telefone do contato'
              : 'Cadastre um contato para empréstimos ou faturas'
          }
          icon={<Users size={17} />}
          onClose={() => {
            setIsThirdPartyModalOpen(false);
            setEditingThirdPartyId(null);
          }}
        >
          <form onSubmit={handleSaveThirdParty} className="space-y-4">
            <Alerts error={errorMsg} success={successMsg} />

            <div className="flex flex-col items-center justify-center py-1">
              <label className="relative cursor-pointer group">
                <div className="w-20 h-20 rounded-full bg-[var(--kaxxa-surface-muted)] border border-dashed border-[var(--kaxxa-accent)] flex items-center justify-center overflow-hidden transition-transform group-hover:scale-105">
                  {thirdPartyAvatar ? (
                    <img src={thirdPartyAvatar} alt="Foto de perfil" className="w-full h-full object-cover" />
                  ) : (
                    <Camera size={22} className="kaxxa-accent-text" />
                  )}
                </div>
                <span className="absolute bottom-0 right-0 w-7 h-7 rounded-full kaxxa-btn-primary flex items-center justify-center shadow-sm">
                  <Camera size={12} />
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async e => {
                    const file = e.target.files?.[0];
                    if (file) {
                      if (file.size > 5 * 1024 * 1024) {
                        setErrorMsg('A imagem deve ter no máximo 5MB.');
                        return;
                      }
                      try {
                        const compressed = await compressAvatarImage(file);
                        setThirdPartyAvatar(compressed);
                      } catch {
                        setErrorMsg('Não foi possível processar a imagem.');
                      }
                    }
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
              <div className="flex items-center gap-3 mt-2">
                <span className="text-[11px] text-[var(--kaxxa-muted)]">
                  {thirdPartyAvatar ? 'Clique na foto para alterar' : 'Adicionar foto (opcional)'}
                </span>
                {thirdPartyAvatar && (
                  <button
                    type="button"
                    onClick={() => setThirdPartyAvatar('')}
                    className="text-[11px] font-medium text-rose-500 hover:underline"
                  >
                    Remover
                  </button>
                )}
              </div>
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
              onCancel={() => {
                setIsThirdPartyModalOpen(false);
                setEditingThirdPartyId(null);
              }}
              submitLabel={editingThirdPartyId ? 'Salvar alterações' : 'Salvar pessoa'}
              loading={isSubmitting}
            />
          </form>
        </KaxxaModal>
      )}

      {/* Modal Confirmação de Exclusão */}
      {deleteTarget && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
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
        className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6"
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
