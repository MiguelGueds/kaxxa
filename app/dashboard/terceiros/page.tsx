'use client';

import { useState, useMemo, useEffect, ReactNode } from 'react';
import { thirdPartiesService } from '@/lib/services/thirdParties';
import { accountsService } from '@/lib/services/accounts';
import { cardsService } from '@/lib/services/cards';
import { transactionsService } from '@/lib/services/transactions';
import {
  Plus,
  CreditCard,
  Wallet,
  CheckCircle2,
  Clock,
  Search,
  UserCheck,
  Trash2,
  X,
  BarChart3,
  Coins,
  Check,
  Users,
  Tag,
} from 'lucide-react';
import { usePrivacy } from '@/app/contexts/PrivacyContext';
import { BankLogo } from '@/app/components/BankLogo';
import { PortalModal } from '@/app/components/PortalModal';

export interface ThirdPartyDebt {
  id: string;
  personName: string;
  personAvatarColor?: string;
  description: string;
  originType: 'CARD' | 'ACCOUNT' | 'ASSET_SALE';
  originBankOrCard: string;
  totalAmount: number;
  paidAmount: number;
  installmentsTotal: number;
  currentInstallment: number;
  dueDate: string;
  status: 'PENDING' | 'PARTIAL' | 'PAID';
  notes?: string;
}

function notifyDashboardRefresh() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('kaxxa_refresh_data'));
  }
}

export default function TerceirosPage() {
  const { isConcealed } = usePrivacy();
  const [debts, setDebts] = useState<ThirdPartyDebt[]>(() => {
    if (typeof window === 'undefined') return [];
    const cached = thirdPartiesService.getCachedDebts();
    if (!cached || cached.length === 0) return [];
    return cached.map(d => ({
      id: d.id,
      personName: d.person_name,
      description: d.description,
      originType: d.origin_type as 'CARD' | 'ACCOUNT' | 'ASSET_SALE',
      originBankOrCard:
        d.origin_bank_or_card || (d.origin_type === 'ASSET_SALE' ? 'Venda de bem' : 'Conta/Cartão'),
      totalAmount: Number(d.total_amount || 0),
      paidAmount: Number(d.paid_amount || 0),
      installmentsTotal: Number(d.installments_total || 1),
      currentInstallment: Number(d.current_installment || 0),
      dueDate: d.due_date || 'A combinar',
      status: d.status,
      notes: d.notes,
    }));
  });

  // Filtros
  const [activeFilterTab, setActiveFilterTab] = useState<'ALL' | 'PENDING' | 'PAID' | 'CARD' | 'ACCOUNT'>('ALL');
  const [selectedPersonFilter, setSelectedPersonFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Modais
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [formPersonName, setFormPersonName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formOriginType, setFormOriginType] = useState<'CARD' | 'ACCOUNT' | 'ASSET_SALE'>('CARD');
  const [formBankOrCard, setFormBankOrCard] = useState('');
  const [formTotalAmount, setFormTotalAmount] = useState('');
  const [formInstallments, setFormInstallments] = useState('');
  const [formDueDate, setFormDueDate] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [loading, setLoading] = useState(false);

  // Modal Baixa / Recebimento
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentPersonName, setPaymentPersonName] = useState('');
  const [paymentDebtId, setPaymentDebtId] = useState<string>('ALL');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'PIX' | 'CASH' | 'BARTER_ASSET' | 'CARD'>('PIX');
  const [paymentAssetNote, setPaymentAssetNote] = useState('');
  const [paymentTargetAccountId, setPaymentTargetAccountId] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paymentToast, setPaymentToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const [selectedPersonPopup, setSelectedPersonPopup] = useState<string | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<ThirdPartyDebt | null>(null);

  // Contas, Cartões e Pessoas registradas
  const [userAccounts, setUserAccounts] = useState<{ id: string; name: string }[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      return accountsService.getCachedAccounts().map(a => ({ id: a.id, name: a.name }));
    } catch {
      return [];
    }
  });
  const [userCards, setUserCards] = useState<{ id: string; name: string }[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      return cardsService.getCachedCards().map(c => ({ id: c.id, name: c.name }));
    } catch {
      return [];
    }
  });
  const [registeredPeople, setRegisteredPeople] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      return thirdPartiesService.getCachedPeople().map(p => p.name);
    } catch {
      return [];
    }
  });
  const [isCustomPersonName, setIsCustomPersonName] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(debts.length === 0);
      try {
        const [dbDebts, dbAccounts, dbCards, dbPeople] = await Promise.all([
          thirdPartiesService.fetchDebts(),
          accountsService.fetchAccounts(),
          cardsService.fetchCards(),
          thirdPartiesService.fetchPeople(),
        ]);
        if (!active) return;

        if (dbAccounts && dbAccounts.length > 0) {
          setUserAccounts(dbAccounts.map(a => ({ id: a.id, name: a.name })));
        }
        if (dbCards && dbCards.length > 0) {
          setUserCards(dbCards.map(c => ({ id: c.id, name: c.name })));
        }
        if (dbPeople && dbPeople.length > 0) {
          setRegisteredPeople(dbPeople.map(p => p.name));
        }

        if (dbDebts && dbDebts.length > 0) {
          setDebts(
            dbDebts.map(d => ({
              id: d.id,
              personName: d.person_name,
              description: d.description,
              originType: d.origin_type as 'CARD' | 'ACCOUNT' | 'ASSET_SALE',
              originBankOrCard:
                d.origin_bank_or_card || (d.origin_type === 'ASSET_SALE' ? 'Venda de bem' : 'Conta/Cartão'),
              totalAmount: Number(d.total_amount || 0),
              paidAmount: Number(d.paid_amount || 0),
              installmentsTotal: Number(d.installments_total || 1),
              currentInstallment: Number(d.current_installment || 0),
              dueDate: d.due_date || 'A combinar',
              status: d.status,
              notes: d.notes,
            }))
          );
        } else {
          setDebts([]);
        }
      } catch (e) {
        console.error('Erro ao buscar dívidas de terceiros:', e);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadData();
    return () => {
      active = false;
    };
  }, []);

  const availablePeopleList = useMemo(() => {
    const set = new Set<string>();
    registeredPeople.forEach(name => {
      if (name && name.trim()) set.add(name.trim());
    });
    debts.forEach(d => {
      if (d.personName && d.personName.trim()) set.add(d.personName.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [registeredPeople, debts]);

  const handleOpenNewModal = () => {
    setIsCustomPersonName(availablePeopleList.length === 0);
    setFormPersonName(availablePeopleList[0] || '');
    setFormDesc('');
    setFormTotalAmount('');
    setFormInstallments('');
    setFormDueDate('');
    setFormNotes('');
    if (userCards.length > 0) {
      setFormOriginType('CARD');
      setFormBankOrCard(userCards[0].name);
    } else if (userAccounts.length > 0) {
      setFormOriginType('ACCOUNT');
      setFormBankOrCard(userAccounts[0].name);
    } else {
      setFormOriginType('CARD');
      setFormBankOrCard('');
    }
    setIsNewModalOpen(true);
  };

  const handleSaveDebt = async () => {
    const parsedAmount = parseFloat(formTotalAmount.replace(',', '.')) || 0;
    const installments = parseInt(formInstallments, 10) > 0 ? parseInt(formInstallments, 10) : 1;
    const trimmedPersonName = formPersonName.trim();
    if (!trimmedPersonName || !formDesc.trim() || parsedAmount <= 0) return;

    if (isCustomPersonName && trimmedPersonName) {
      thirdPartiesService.createPerson(trimmedPersonName).catch(e => console.error('Erro ao salvar pessoa:', e));
      if (!registeredPeople.includes(trimmedPersonName)) {
        setRegisteredPeople(prev => [...prev, trimmedPersonName]);
      }
    }

    let createdId = 'tp-' + Date.now();
    const finalOriginBank =
      formOriginType === 'ASSET_SALE' ? 'Venda de bem' : formBankOrCard.trim() || 'Conta/Cartão';

    try {
      const created = await thirdPartiesService.createDebt({
        person_name: trimmedPersonName,
        description: formDesc.trim(),
        origin_type: formOriginType,
        origin_bank_or_card: finalOriginBank,
        total_amount: parsedAmount,
        paid_amount: 0,
        installments_total: installments,
        current_installment: 0,
        due_date: formDueDate || 'A combinar',
        status: 'PENDING',
        notes: formNotes.trim() || undefined,
      });
      if (created) createdId = created.id;
      notifyDashboardRefresh();
    } catch (e) {
      console.error('Erro ao cadastrar acerto com terceiro:', e);
    }

    const newDebt: ThirdPartyDebt = {
      id: createdId,
      personName: trimmedPersonName,
      description: formDesc.trim(),
      originType: formOriginType,
      originBankOrCard: finalOriginBank,
      totalAmount: parsedAmount,
      paidAmount: 0,
      installmentsTotal: installments,
      currentInstallment: 0,
      dueDate: formDueDate || 'A combinar',
      status: 'PENDING',
      notes: formNotes.trim() || undefined,
    };

    setDebts(prev => [newDebt, ...prev]);
    setIsNewModalOpen(false);
    setFormPersonName('');
    setFormDesc('');
    setFormTotalAmount('');
    setFormInstallments('');
    setFormDueDate('');
    setFormNotes('');
  };

  const handleOpenPayDebtModal = (debt: ThirdPartyDebt) => {
    setPaymentPersonName(debt.personName);
    setPaymentDebtId(debt.id);
    const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
    setPaymentAmount(remaining.toString());
    setPaymentMethod('PIX');
    setPaymentAssetNote('');
    setPaymentTargetAccountId('');
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setIsPaymentModalOpen(true);
  };

  const handleDeleteDebt = async (debtId: string) => {
    try {
      await thirdPartiesService.deleteDebt(debtId);
      notifyDashboardRefresh();
    } catch (e) {
      console.error('Erro ao excluir acerto:', e);
    }
    setDebts(prev => prev.filter(d => d.id !== debtId));
    setDeleteCandidate(null);
  };

  const formatCurrency = (val: number) => {
    if (isConcealed) return '•••••';
    return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // KPIs
  const totalReceivable = useMemo(
    () => debts.reduce((acc, d) => acc + Math.max(0, d.totalAmount - d.paidAmount), 0),
    [debts]
  );

  const totalSettled = useMemo(() => debts.reduce((acc, d) => acc + d.paidAmount, 0), [debts]);

  const cardReceivable = useMemo(
    () =>
      debts
        .filter(d => d.originType === 'CARD')
        .reduce((acc, d) => acc + Math.max(0, d.totalAmount - d.paidAmount), 0),
    [debts]
  );

  const accountReceivable = useMemo(
    () =>
      debts
        .filter(d => d.originType === 'ACCOUNT')
        .reduce((acc, d) => acc + Math.max(0, d.totalAmount - d.paidAmount), 0),
    [debts]
  );

  const assetSaleReceivable = useMemo(
    () =>
      debts
        .filter(d => d.originType === 'ASSET_SALE')
        .reduce((acc, d) => acc + Math.max(0, d.totalAmount - d.paidAmount), 0),
    [debts]
  );

  // Agrupamento por Pessoa
  const peopleList = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        totalBorrowed: number;
        totalPaid: number;
        totalRemaining: number;
        pendingDebtsCount: number;
        debts: ThirdPartyDebt[];
      }
    >();

    debts.forEach(d => {
      const remaining = Math.max(0, d.totalAmount - d.paidAmount);
      if (!map.has(d.personName)) {
        map.set(d.personName, {
          name: d.personName,
          totalBorrowed: 0,
          totalPaid: 0,
          totalRemaining: 0,
          pendingDebtsCount: 0,
          debts: [],
        });
      }

      const p = map.get(d.personName)!;
      p.totalBorrowed += d.totalAmount;
      p.totalPaid += d.paidAmount;
      p.totalRemaining += remaining;
      if (remaining > 0) p.pendingDebtsCount += 1;
      p.debts.push(d);
    });

    return Array.from(map.values()).sort((a, b) => b.totalRemaining - a.totalRemaining);
  }, [debts]);

  const peopleWithPendingBalance = useMemo(() => peopleList.filter(p => p.totalRemaining > 0), [peopleList]);

  const originBreakdown = useMemo(() => {
    const total = cardReceivable + accountReceivable + assetSaleReceivable || 1;
    return {
      card: { amount: cardReceivable, pct: (cardReceivable / total) * 100 },
      account: { amount: accountReceivable, pct: (accountReceivable / total) * 100 },
      asset: { amount: assetSaleReceivable, pct: (assetSaleReceivable / total) * 100 },
    };
  }, [cardReceivable, accountReceivable, assetSaleReceivable]);

  const projectedPayoff = useMemo(() => {
    if (totalReceivable <= 0) return null;
    let currentTotal = totalReceivable;
    const date = new Date();
    for (let i = 0; i < 12; i++) {
      const monthlyDrop = debts.reduce((acc, d) => {
        if (d.status === 'PAID') return acc;
        const remainingInst = Math.max(1, d.installmentsTotal - d.currentInstallment);
        if (remainingInst > i) {
          return acc + Math.max(0, d.totalAmount - d.paidAmount) / remainingInst;
        }
        return acc;
      }, 0);
      currentTotal = Math.max(0, currentTotal - monthlyDrop);
      date.setMonth(date.getMonth() + 1);
      if (currentTotal <= 0.01) {
        return {
          label: date.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }),
          months: i + 1,
        };
      }
    }
    return {
      label: date.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }),
      months: 12,
    };
  }, [totalReceivable, debts]);

  const filteredDebts = useMemo(() => {
    return debts.filter(d => {
      if (selectedPersonFilter && d.personName !== selectedPersonFilter) return false;
      if (activeFilterTab === 'CARD' && d.originType !== 'CARD') return false;
      if (activeFilterTab === 'ACCOUNT' && d.originType !== 'ACCOUNT') return false;
      if (activeFilterTab === 'PENDING' && d.status === 'PAID') return false;
      if (activeFilterTab === 'PAID' && d.status !== 'PAID') return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          d.personName.toLowerCase().includes(q) ||
          d.description.toLowerCase().includes(q) ||
          d.originBankOrCard.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [debts, activeFilterTab, selectedPersonFilter, searchQuery]);

  const selectedPersonPendingDebts = useMemo(() => {
    if (!paymentPersonName) return [];
    return debts.filter(d => d.personName === paymentPersonName && d.status !== 'PAID');
  }, [debts, paymentPersonName]);

  const handleOpenGlobalPaymentModal = () => {
    const defaultPerson = selectedPersonFilter
      ? peopleList.find(p => p.name === selectedPersonFilter)
      : peopleWithPendingBalance[0] || peopleList[0];

    const personName = defaultPerson ? defaultPerson.name : availablePeopleList[0] || '';
    setPaymentPersonName(personName);
    setPaymentDebtId('ALL');
    setPaymentAmount(defaultPerson ? Math.max(0, defaultPerson.totalRemaining).toString() : '');
    setPaymentMethod('PIX');
    setPaymentAssetNote('');
    setPaymentTargetAccountId('');
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setIsPaymentModalOpen(true);
  };

  const handleOpenPayPersonModal = (person: { name: string; totalRemaining: number }) => {
    setPaymentPersonName(person.name);
    setPaymentDebtId('ALL');
    setPaymentAmount(Math.max(0, person.totalRemaining).toString());
    setPaymentMethod('PIX');
    setPaymentAssetNote('');
    setPaymentTargetAccountId('');
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setIsPaymentModalOpen(true);
  };

  const handleSelectPaymentPerson = (name: string) => {
    setPaymentPersonName(name);
    setPaymentDebtId('ALL');
    const p = peopleList.find(item => item.name === name);
    setPaymentAmount(p ? Math.max(0, p.totalRemaining).toString() : '');
  };

  const handleSelectPaymentDebt = (debtId: string) => {
    setPaymentDebtId(debtId);
    if (debtId === 'ALL') {
      const p = peopleList.find(item => item.name === paymentPersonName);
      setPaymentAmount(p ? Math.max(0, p.totalRemaining).toString() : '');
    } else {
      const d = debts.find(item => item.id === debtId);
      if (d) {
        setPaymentAmount(Math.max(0, d.totalAmount - d.paidAmount).toString());
      }
    }
  };

  const handleConfirmPayment = async () => {
    const amountVal = parseFloat(paymentAmount.replace(',', '.')) || 0;
    if (amountVal <= 0 || !paymentPersonName.trim()) return;

    const methodLabels: Record<string, string> = {
      PIX: 'PIX/Transferência',
      CASH: 'Dinheiro',
      BARTER_ASSET: `Abatimento por bem (${paymentAssetNote.trim() || 'Item em troca'})`,
      CARD: 'Cartão/Outros',
    };
    const methodText = methodLabels[paymentMethod] || 'PIX';
    const nowStr = paymentDate
      ? new Date(paymentDate + 'T12:00:00').toLocaleDateString('pt-BR')
      : new Date().toLocaleDateString('pt-BR');
    const paymentLog = `[Baixa R$ ${amountVal.toFixed(2)} via ${methodText} em ${nowStr}]`;

    try {
      if (paymentDebtId !== 'ALL') {
        const debt = debts.find(d => d.id === paymentDebtId);
        if (debt) {
          const newPaidAmount = Math.min(debt.totalAmount, debt.paidAmount + amountVal);
          const isFullPaid = newPaidAmount >= debt.totalAmount;
          const newStatus: 'PAID' | 'PARTIAL' = isFullPaid ? 'PAID' : 'PARTIAL';
          const updatedNotes = debt.notes ? `${debt.notes}\n${paymentLog}` : paymentLog;

          await thirdPartiesService.updateDebt(debt.id, {
            paid_amount: newPaidAmount,
            status: newStatus,
            notes: updatedNotes,
          });

          setDebts(prev =>
            prev.map(d =>
              d.id === debt.id ? { ...d, paidAmount: newPaidAmount, status: newStatus, notes: updatedNotes } : d
            )
          );
        }
      } else {
        let remainingToDistribute = amountVal;
        const personPendingDebts = debts
          .filter(d => d.personName === paymentPersonName && d.status !== 'PAID')
          .sort((a, b) => b.totalAmount - b.paidAmount - (a.totalAmount - a.paidAmount));

        const updatedDebtIds: { id: string; paid: number; status: 'PAID' | 'PARTIAL'; notes: string }[] = [];

        for (const debt of personPendingDebts) {
          if (remainingToDistribute <= 0) break;
          const debtRem = Math.max(0, debt.totalAmount - debt.paidAmount);
          const applyVal = Math.min(debtRem, remainingToDistribute);
          const newPaid = debt.paidAmount + applyVal;
          const newStatus: 'PAID' | 'PARTIAL' = newPaid >= debt.totalAmount ? 'PAID' : 'PARTIAL';
          const updatedNotes = debt.notes ? `${debt.notes}\n${paymentLog}` : paymentLog;

          await thirdPartiesService.updateDebt(debt.id, {
            paid_amount: newPaid,
            status: newStatus,
            notes: updatedNotes,
          });

          updatedDebtIds.push({ id: debt.id, paid: newPaid, status: newStatus, notes: updatedNotes });
          remainingToDistribute -= applyVal;
        }

        if (updatedDebtIds.length > 0) {
          setDebts(prev =>
            prev.map(d => {
              const found = updatedDebtIds.find(u => u.id === d.id);
              return found ? { ...d, paidAmount: found.paid, status: found.status, notes: found.notes } : d;
            })
          );
        }
      }

      if (paymentTargetAccountId) {
        try {
          await accountsService.updateBalance(paymentTargetAccountId, amountVal);
          await transactionsService.createTransaction({
            description: `Recebimento de terceiro - ${paymentPersonName}`,
            amount: amountVal,
            type: 'INCOME',
            date: paymentDate || new Date().toISOString().split('T')[0],
            account_id: paymentTargetAccountId,
            is_paid: true,
            notes: `Forma: ${methodText}`,
          });
        } catch (accErr) {
          console.warn('Erro ao creditar recebimento na conta:', accErr);
        }
      }

      notifyDashboardRefresh();
      setPaymentToast({
        message: `Recebimento de R$ ${amountVal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} registrado com sucesso.`,
        type: 'success',
      });
      setTimeout(() => setPaymentToast(null), 4000);
      setIsPaymentModalOpen(false);
    } catch (err) {
      console.error('Erro ao registrar pagamento:', err);
      setPaymentToast({
        message: 'Não foi possível registrar o recebimento. Tente novamente.',
        type: 'error',
      });
      setTimeout(() => setPaymentToast(null), 4000);
    }
  };

  return (
    <div className="w-full pb-14 space-y-5">
      {/* =========================================================================
          1. CABEÇALHO EDITORIAL KAXXA
      ========================================================================= */}
      <header className="kaxxa-reveal flex flex-col gap-4 md:flex-row md:items-end md:justify-between pt-1">
        <div>
          <h1 className="text-3xl sm:text-[36px] font-semibold tracking-[-0.03em] text-[var(--kaxxa-ink)] leading-tight">
            Acertos com Terceiros
          </h1>
          <p className="mt-1 text-xs sm:text-[13px] text-[var(--kaxxa-muted)]">
            {peopleWithPendingBalance.length}{' '}
            {peopleWithPendingBalance.length === 1 ? 'pessoa com saldo em aberto' : 'pessoas com saldo em aberto'} ·{' '}
            <span className="font-medium text-[var(--kaxxa-ink)]">
              {debts.length} {debts.length === 1 ? 'lançamento registrado' : 'lançamentos registrados'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {peopleWithPendingBalance.length > 0 && (
            <button
              type="button"
              onClick={handleOpenGlobalPaymentModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold kaxxa-pill-bar text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
            >
              <Coins size={14} className="kaxxa-accent-text" />
              <span>Registrar recebimento</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenNewModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold kaxxa-btn-primary shadow-sm"
          >
            <Plus size={14} strokeWidth={2.2} />
            <span>Novo lançamento</span>
          </button>
        </div>
      </header>

      {/* TOAST DE FEEDBACK */}
      {paymentToast && (
        <div
          className={`kaxxa-reveal px-4 py-3 rounded-2xl border flex items-center justify-between text-xs font-medium ${
            paymentToast.type === 'success'
              ? 'kaxxa-accent-bg-soft border-[var(--kaxxa-border)]'
              : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} />
            <span>{paymentToast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setPaymentToast(null)}
            className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* =========================================================================
          2. LINHA DE 4 KPI CARDS (HERO ESCURO + 3 CARDS MINIMALISTAS)
      ========================================================================= */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1 — HERO OBSIDIAN */}
        <div className="kaxxa-hero-card kaxxa-reveal kaxxa-reveal-1 p-5 sm:p-6 flex flex-col justify-between min-h-[158px]">
          <div className="flex items-center justify-between gap-2 text-xs text-white/65 font-medium">
            <span className="flex items-center gap-2">
              <Users size={14} className="text-[var(--kaxxa-accent-bright)]" />
              <span>Total a receber</span>
            </span>
            {totalReceivable === 0 && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-[#34D399]">
                Zerado
              </span>
            )}
          </div>

          {loading ? (
            <div className="my-3 flex items-center gap-2 text-xs text-white/60">
              <span className="w-2 h-2 rounded-full bg-[#22C55E] animate-pulse" />
              <span>Carregando...</span>
            </div>
          ) : (
            <div className="my-2.5 text-2xl sm:text-[26px] font-semibold tracking-[-0.025em] text-white tabular-nums">
              R$ {formatCurrency(totalReceivable)}
            </div>
          )}

          <div className="flex items-end justify-between gap-3">
            <span className="text-[11px] text-white/55 truncate tabular-nums">
              Já recebido: R$ {formatCurrency(totalSettled)}
            </span>
            <svg viewBox="0 0 64 22" className="w-16 h-6 shrink-0 overflow-visible">
              <path
                d="M2 17 L14 14 L26 15 L38 9 L50 11 L62 4"
                fill="none"
                stroke="var(--kaxxa-accent-bright)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>

        {/* Card 2 — ORIGEM DO SALDO */}
        <div className="kaxxa-card kaxxa-reveal kaxxa-reveal-2 p-5 sm:p-6 flex flex-col justify-between min-h-[158px]">
          <div className="flex items-center gap-2 text-xs text-[var(--kaxxa-muted)] font-medium">
            <BarChart3 size={14} className="kaxxa-accent-text" />
            <span>Origem do saldo</span>
          </div>

          <div className="space-y-3 my-1">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[var(--kaxxa-muted)] flex items-center gap-1">
                  <CreditCard size={11} /> Cartão
                </span>
                <span className="font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                  R$ {formatCurrency(cardReceivable)}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#0F6E4A] transition-all duration-700"
                  style={{ width: `${originBreakdown.card.pct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[var(--kaxxa-muted)] flex items-center gap-1">
                  <Wallet size={11} /> PIX / Conta
                </span>
                <span className="font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                  R$ {formatCurrency(accountReceivable)}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#22C55E] transition-all duration-700"
                  style={{ width: `${originBreakdown.account.pct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card 3 — MAIORES SALDOS */}
        <div className="kaxxa-card kaxxa-reveal kaxxa-reveal-3 p-5 sm:p-6 flex flex-col justify-between min-h-[158px]">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--kaxxa-muted)] font-medium">
            <span className="flex items-center gap-2">
              <UserCheck size={14} className="kaxxa-accent-text" />
              <span>Maiores saldos</span>
            </span>
            <span className="text-[11px] tabular-nums">{peopleWithPendingBalance.length} ativos</span>
          </div>

          <div className="space-y-2 my-1">
            {peopleWithPendingBalance.length === 0 ? (
              <p className="text-xs text-[var(--kaxxa-muted)] py-2">Nenhum saldo pendente no momento.</p>
            ) : (
              peopleWithPendingBalance.slice(0, 3).map(person => (
                <button
                  key={person.name}
                  type="button"
                  onClick={() => setSelectedPersonPopup(person.name)}
                  className="w-full flex items-center justify-between gap-2 text-xs group text-left"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--kaxxa-accent)] shrink-0" />
                    <span className="font-medium text-[var(--kaxxa-ink)] group-hover:text-[var(--kaxxa-accent)] transition-colors truncate">
                      {person.name}
                    </span>
                  </span>
                  <span className="font-semibold text-[var(--kaxxa-ink)] tabular-nums shrink-0">
                    R$ {formatCurrency(person.totalRemaining)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Card 4 — PREVISÃO DE QUITAÇÃO */}
        <div className="kaxxa-card kaxxa-reveal kaxxa-reveal-4 p-5 sm:p-6 flex flex-col justify-between min-h-[158px]">
          <div className="flex items-center gap-2 text-xs text-[var(--kaxxa-muted)] font-medium">
            <Clock size={14} />
            <span>Previsão de quitação</span>
          </div>

          {projectedPayoff ? (
            <>
              <div className="my-2 text-2xl sm:text-[26px] font-semibold tracking-[-0.025em] text-[var(--kaxxa-ink)] capitalize">
                {projectedPayoff.label}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium kaxxa-accent-bg-soft">
                  ~{projectedPayoff.months} {projectedPayoff.months === 1 ? 'mês' : 'meses'}
                </span>
                <span className="text-[11px] text-[var(--kaxxa-muted)] truncate">no ritmo atual</span>
              </div>
            </>
          ) : (
            <>
              <div className="my-2 text-2xl sm:text-[26px] font-semibold tracking-[-0.025em] kaxxa-accent-text">
                Em dia
              </div>
              <span className="text-[11px] text-[var(--kaxxa-muted)]">
                Carteira zerada, sem valores a receber
              </span>
            </>
          )}
        </div>
      </section>

      {/* =========================================================================
          3. VISUALIZAÇÃO POR PESSOA
      ========================================================================= */}
      {peopleList.length > 0 && (
        <section className="space-y-3 kaxxa-reveal">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Por pessoa</h2>
            {selectedPersonFilter && (
              <button
                type="button"
                onClick={() => setSelectedPersonFilter(null)}
                className="inline-flex items-center gap-1 text-xs font-medium kaxxa-accent-text hover:underline"
              >
                <X size={12} />
                <span>Limpar filtro ({selectedPersonFilter})</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {peopleList.map(person => {
              const isCleared = person.totalRemaining <= 0;
              return (
                <div
                  key={person.name}
                  onClick={() => setSelectedPersonPopup(person.name)}
                  className={`kaxxa-card kaxxa-card-interactive p-4 flex flex-col justify-between gap-3 cursor-pointer ${
                    isCleared ? 'opacity-70 hover:opacity-100' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full kaxxa-accent-bg-soft flex items-center justify-center font-semibold text-xs shrink-0">
                      {person.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-xs font-semibold text-[var(--kaxxa-ink)] truncate">{person.name}</h3>
                      <span className="text-[11px] text-[var(--kaxxa-muted)] block">
                        {person.debts.length} {person.debts.length === 1 ? 'registro' : 'registros'}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[var(--kaxxa-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] text-[var(--kaxxa-muted)] block">Saldo</span>
                      <span
                        className={`text-xs font-semibold tabular-nums block truncate ${
                          isCleared ? 'kaxxa-accent-text' : 'text-[var(--kaxxa-ink)]'
                        }`}
                      >
                        {isCleared ? 'Quitado' : `R$ ${formatCurrency(person.totalRemaining)}`}
                      </span>
                    </div>

                    {!isCleared && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          handleOpenPayPersonModal(person);
                        }}
                        className="px-3 py-1.5 rounded-full kaxxa-accent-bg-soft hover:bg-[var(--kaxxa-accent)] hover:text-white text-[11px] font-semibold transition-colors shrink-0"
                      >
                        Receber
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* =========================================================================
          4. EXTRATO DE LANÇAMENTOS DE TERCEIROS
      ========================================================================= */}
      <section className="kaxxa-card overflow-hidden kaxxa-reveal">
        <div className="p-4 sm:p-5 border-b border-[var(--kaxxa-border)] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="kaxxa-pill-bar rounded-full p-1 inline-flex items-center gap-0.5 self-start overflow-x-auto max-w-full">
            {(
              [
                ['ALL', 'Todos'],
                ['PENDING', 'Em aberto'],
                ['PAID', 'Quitados'],
                ['CARD', 'Cartão'],
                ['ACCOUNT', 'PIX / Conta'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveFilterTab(key)}
                className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all ${
                  activeFilterTab === key
                    ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white font-semibold'
                    : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] font-medium'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 md:flex-initial md:w-64">
            <Search
              size={14}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Buscar pessoa ou descrição..."
              className="w-full rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] pl-9 pr-8 py-2 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] transition-colors"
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

        {filteredDebts.length === 0 ? (
          <div className="p-10 sm:p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center mx-auto">
              <CheckCircle2 size={22} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[var(--kaxxa-ink)]">
                {debts.length === 0 ? 'Nenhum acerto com terceiros registrado' : 'Nenhum lançamento para este filtro'}
              </h3>
              <p className="text-xs text-[var(--kaxxa-muted)] mt-1 max-w-sm mx-auto">
                {debts.length === 0
                  ? 'Registre aqui compras feitas para familiares, rateios ou empréstimos para acompanhar o recebimento.'
                  : 'Altere o filtro ou limpe a busca para visualizar outros lançamentos.'}
              </p>
            </div>
            {debts.length === 0 && (
              <button
                type="button"
                onClick={handleOpenNewModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold kaxxa-btn-primary"
              >
                <Plus size={13} />
                <span>Novo lançamento</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] text-[11px] font-semibold text-[var(--kaxxa-muted)]">
                  <th className="py-3.5 px-5">Pessoa</th>
                  <th className="py-3.5 px-4">Descrição</th>
                  <th className="py-3.5 px-4">Origem</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Falta receber</th>
                  <th className="py-3.5 px-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--kaxxa-border)]">
                {filteredDebts.map(item => {
                  const remaining = Math.max(0, item.totalAmount - item.paidAmount);
                  const isPaid = remaining <= 0 || item.status === 'PAID';

                  return (
                    <tr key={item.id} className="hover:bg-[var(--kaxxa-surface-muted)] transition-colors group">
                      <td className="py-3.5 px-5">
                        <button
                          type="button"
                          onClick={() => setSelectedPersonPopup(item.personName)}
                          className="font-semibold text-[var(--kaxxa-ink)] hover:text-[var(--kaxxa-accent)] transition-colors text-left"
                        >
                          {item.personName}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-[var(--kaxxa-muted)]">{item.description}</td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-2 text-[var(--kaxxa-ink)] font-medium">
                          {item.originType === 'ASSET_SALE' ? (
                            <Tag size={13} className="kaxxa-accent-text" />
                          ) : (
                            <BankLogo name={item.originBankOrCard} size="xs" />
                          )}
                          <span>{item.originBankOrCard}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        {isPaid ? (
                          <span className="text-[10.5px] px-2.5 py-0.5 rounded-full kaxxa-accent-bg-soft font-semibold">
                            Quitado
                          </span>
                        ) : item.installmentsTotal > 1 ? (
                          <span className="text-[10.5px] px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold tabular-nums">
                            {item.currentInstallment}/{item.installmentsTotal} parc.
                          </span>
                        ) : (
                          <span className="text-[10.5px] px-2.5 py-0.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] font-semibold">
                            Pendente
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                        R$ {formatCurrency(remaining)}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {isPaid ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold kaxxa-accent-text">
                              <Check size={13} />
                              <span>Liquidado</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenPayDebtModal(item)}
                              className="px-3 py-1 rounded-full kaxxa-btn-primary text-[11px] font-semibold"
                            >
                              Dar baixa
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteCandidate(item)}
                            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                            title="Excluir lançamento"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* =========================================================================
          MODAL 1: RESUMO DA PESSOA
      ========================================================================= */}
      {selectedPersonPopup && (
        <ThirdPartyModalShell
          title={selectedPersonPopup}
          subtitle="Detalhamento de acertos e cronograma de recebimentos"
          icon={<UserCheck size={17} />}
          maxWidth="max-w-2xl"
          onClose={() => setSelectedPersonPopup(null)}
        >
          {(() => {
            const person = peopleList.find(p => p.name === selectedPersonPopup);
            if (!person) return null;
            const totalPaid = person.totalPaid;
            const totalRemaining = person.totalRemaining;

            const schedule: { label: string; total: number; items: string[] }[] = [];
            const today = new Date();
            let maxInst = 0;
            person.debts.forEach(d => {
              if (d.status !== 'PAID') {
                const rem = Math.max(1, d.installmentsTotal - d.currentInstallment);
                if (rem > maxInst) maxInst = rem;
              }
            });

            for (let i = 0; i < maxInst; i++) {
              let monthTotal = 0;
              const monthDate = new Date(today.getFullYear(), today.getMonth() + 1 + i, 1);
              const monthLabel = monthDate.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' });
              const items: string[] = [];

              person.debts.forEach(d => {
                if (d.status !== 'PAID') {
                  const rem = Math.max(1, d.installmentsTotal - d.currentInstallment);
                  if (rem > i) {
                    const val = Math.max(0, d.totalAmount - d.paidAmount) / rem;
                    monthTotal += val;
                    items.push(`${d.originBankOrCard.split(' ')[0]} (${d.currentInstallment + i + 1}/${d.installmentsTotal})`);
                  }
                }
              });

              if (monthTotal > 0) {
                schedule.push({ label: monthLabel, total: monthTotal, items });
              }
            }

            return (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                    <span className="text-[11px] text-[var(--kaxxa-muted)] block">Já recebido</span>
                    <span className="text-lg font-semibold text-[var(--kaxxa-ink)] tabular-nums block mt-0.5">
                      R$ {formatCurrency(totalPaid)}
                    </span>
                  </div>
                  <div className="p-4 rounded-2xl kaxxa-accent-bg-soft border border-[var(--kaxxa-border)]">
                    <span className="text-[11px] block">Falta receber</span>
                    <span className="text-lg font-semibold tabular-nums block mt-0.5">
                      R$ {formatCurrency(totalRemaining)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="space-y-3">
                    <h4 className="text-xs font-semibold text-[var(--kaxxa-ink)]">Lançamentos</h4>
                    <div className="space-y-2 max-h-60 overflow-y-auto custom-scrollbar pr-1">
                      {person.debts.map(d => {
                        const rem = Math.max(0, d.totalAmount - d.paidAmount);
                        const remInst = Math.max(0, d.installmentsTotal - d.currentInstallment);
                        return (
                          <div
                            key={d.id}
                            className="p-3 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] flex items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-[var(--kaxxa-ink)] block truncate">
                                {d.description}
                              </span>
                              <span className="text-[11px] text-[var(--kaxxa-muted)] block truncate mt-0.5">
                                {d.originBankOrCard} ·{' '}
                                {d.installmentsTotal > 1 ? `${remInst} parc. restantes` : d.dueDate}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-xs font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                                R$ {formatCurrency(rem)}
                              </span>
                              {rem > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenPayDebtModal(d)}
                                  className="px-2.5 py-1 rounded-full kaxxa-btn-primary text-[10.5px] font-semibold"
                                >
                                  Baixar
                                </button>
                              ) : (
                                <span className="kaxxa-accent-text text-[11px] font-semibold">Quitado</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {totalRemaining > 0 && (
                      <button
                        type="button"
                        onClick={() => handleOpenPayPersonModal(person)}
                        className="w-full py-2.5 px-4 rounded-full kaxxa-btn-primary text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm"
                      >
                        <Coins size={14} />
                        <span>Registrar recebimento total (R$ {formatCurrency(totalRemaining)})</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">
                    <h4 className="text-xs font-semibold text-[var(--kaxxa-ink)]">Cronograma previsto</h4>
                    {schedule.length === 0 ? (
                      <div className="p-6 rounded-2xl border border-dashed border-[var(--kaxxa-border)] text-center text-xs text-[var(--kaxxa-muted)]">
                        Sem parcelas futuras pendentes.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto custom-scrollbar pr-1">
                        {schedule.map((slot, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[var(--kaxxa-ink)] capitalize">
                                {slot.label}
                              </span>
                              <span className="text-xs font-semibold kaxxa-accent-text tabular-nums">
                                R$ {formatCurrency(slot.total)}
                              </span>
                            </div>
                            <p className="text-[10.5px] text-[var(--kaxxa-muted)] mt-1 line-clamp-2">
                              {slot.items.join(' · ')}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </ThirdPartyModalShell>
      )}

      {/* =========================================================================
          MODAL 2: NOVO LANÇAMENTO COM TERCEIRO
      ========================================================================= */}
      {isNewModalOpen && (
        <ThirdPartyModalShell
          title="Novo lançamento com terceiro"
          subtitle="Registre um valor a receber de outra pessoa"
          icon={<Plus size={17} />}
          maxWidth="max-w-md"
          onClose={() => setIsNewModalOpen(false)}
          footer={
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsNewModalOpen(false)}
                className="px-4 py-2.5 rounded-full text-xs font-semibold text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveDebt}
                className="px-5 py-2.5 rounded-full text-xs font-semibold kaxxa-btn-primary shadow-sm"
              >
                Salvar lançamento
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                Pessoa responsável
              </label>
              {!isCustomPersonName ? (
                <select
                  value={formPersonName}
                  onChange={e => {
                    if (e.target.value === '__NEW__') {
                      setIsCustomPersonName(true);
                      setFormPersonName('');
                    } else {
                      setFormPersonName(e.target.value);
                    }
                  }}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                >
                  {availablePeopleList.length === 0 && (
                    <option value="" disabled>
                      Selecione ou cadastre...
                    </option>
                  )}
                  {availablePeopleList.map((name, idx) => (
                    <option key={idx} value={name}>
                      {name}
                    </option>
                  ))}
                  <option value="__NEW__">+ Cadastrar nova pessoa...</option>
                </select>
              ) : (
                <div className="space-y-1.5">
                  <input
                    type="text"
                    placeholder="Ex: Lucas Ferreira, Irmão..."
                    value={formPersonName}
                    onChange={e => setFormPersonName(e.target.value)}
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    autoFocus
                  />
                  {availablePeopleList.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomPersonName(false);
                        setFormPersonName(availablePeopleList[0] || '');
                      }}
                      className="text-xs font-medium kaxxa-accent-text hover:underline"
                    >
                      Voltar para lista cadastrada
                    </button>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Descrição</label>
              <input
                type="text"
                placeholder="Ex: Passagem aérea, Empréstimo PIX..."
                value={formDesc}
                onChange={e => setFormDesc(e.target.value)}
                className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-2">Origem</label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                {(
                  [
                    ['CARD', 'Cartão'],
                    ['ACCOUNT', 'PIX / Conta'],
                    ['ASSET_SALE', 'Venda'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setFormOriginType(key);
                      if (key === 'CARD' && userCards.length > 0) setFormBankOrCard(userCards[0].name);
                      else if (key === 'ACCOUNT' && userAccounts.length > 0) setFormBankOrCard(userAccounts[0].name);
                      else if (key === 'ASSET_SALE') setFormBankOrCard('Venda de bem');
                    }}
                    className={`py-2 rounded-full text-xs font-semibold transition-all ${
                      formOriginType === key
                        ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {formOriginType !== 'ASSET_SALE' && (
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                  {formOriginType === 'CARD' ? 'Cartão utilizado' : 'Conta utilizada'}
                </label>
                {formOriginType === 'CARD' ? (
                  userCards.length > 0 ? (
                    <select
                      value={formBankOrCard}
                      onChange={e => setFormBankOrCard(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    >
                      {userCards.map(c => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      placeholder="Nome do cartão..."
                      value={formBankOrCard}
                      onChange={e => setFormBankOrCard(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  )
                ) : userAccounts.length > 0 ? (
                  <select
                    value={formBankOrCard}
                    onChange={e => setFormBankOrCard(e.target.value)}
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                  >
                    {userAccounts.map(a => (
                      <option key={a.id} value={a.name}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    placeholder="Nome da conta..."
                    value={formBankOrCard}
                    onChange={e => setFormBankOrCard(e.target.value)}
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                  />
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Valor total (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0,00"
                  value={formTotalAmount}
                  onChange={e => setFormTotalAmount(e.target.value)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm font-semibold text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                  Parcelas (opcional)
                </label>
                <input
                  type="number"
                  min="1"
                  placeholder="1"
                  value={formInstallments}
                  onChange={e => setFormInstallments(e.target.value)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                  Prazo / Vencimento
                </label>
                <input
                  type="text"
                  placeholder="Ex: Todo dia 10"
                  value={formDueDate}
                  onChange={e => setFormDueDate(e.target.value)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Observações</label>
                <input
                  type="text"
                  placeholder="Opcional"
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                />
              </div>
            </div>
          </div>
        </ThirdPartyModalShell>
      )}

      {/* =========================================================================
          MODAL 3: REGISTRAR RECEBIMENTO / BAIXA
      ========================================================================= */}
      {isPaymentModalOpen && (
        <ThirdPartyModalShell
          title="Registrar recebimento"
          subtitle="Abata valores recebidos e atualize seu saldo"
          icon={<Coins size={17} />}
          maxWidth="max-w-lg"
          onClose={() => setIsPaymentModalOpen(false)}
          footer={
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsPaymentModalOpen(false)}
                className="px-4 py-2.5 rounded-full text-xs font-semibold text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmPayment}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold kaxxa-btn-primary shadow-sm"
              >
                <Check size={14} />
                <span>Confirmar recebimento</span>
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Pessoa</label>
              <select
                value={paymentPersonName}
                onChange={e => handleSelectPaymentPerson(e.target.value)}
                className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
              >
                {availablePeopleList.map(name => {
                  const p = peopleList.find(item => item.name === name);
                  const rem = p ? p.totalRemaining : 0;
                  return (
                    <option key={name} value={name}>
                      {name}{' '}
                      {rem > 0
                        ? `(Em aberto: R$ ${rem.toLocaleString('pt-BR', { minimumFractionDigits: 2 })})`
                        : '(Quitado)'}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                Lançamento a abater
              </label>
              <select
                value={paymentDebtId}
                onChange={e => handleSelectPaymentDebt(e.target.value)}
                className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
              >
                <option value="ALL">Quitação / Amortização geral (saldo total)</option>
                {selectedPersonPendingDebts.map(d => {
                  const rem = Math.max(0, d.totalAmount - d.paidAmount);
                  return (
                    <option key={d.id} value={d.id}>
                      {d.description} — {d.originBankOrCard} (Resta R${' '}
                      {rem.toLocaleString('pt-BR', { minimumFractionDigits: 2 })})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                Valor recebido (R$)
              </label>
              <input
                type="number"
                step="0.01"
                placeholder="0,00"
                value={paymentAmount}
                onChange={e => setPaymentAmount(e.target.value)}
                className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-accent)] px-4 py-3 text-base font-semibold kaxxa-accent-text focus:outline-none tabular-nums"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                  Forma de recebimento
                </label>
                <select
                  value={paymentMethod}
                  onChange={e => setPaymentMethod(e.target.value as any)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                >
                  <option value="PIX">PIX / Transferência</option>
                  <option value="CASH">Dinheiro em espécie</option>
                  <option value="BARTER_ASSET">Entrega de bem / Troca</option>
                  <option value="CARD">Cartão / Outros</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Data</label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={e => setPaymentDate(e.target.value)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                />
              </div>
            </div>

            {paymentMethod === 'BARTER_ASSET' && (
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                  Descrição do bem entregue
                </label>
                <input
                  type="text"
                  placeholder="Ex: Celular, Moto, TV..."
                  value={paymentAssetNote}
                  onChange={e => setPaymentAssetNote(e.target.value)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                />
              </div>
            )}

            <div className="pt-3 border-t border-[var(--kaxxa-border)]">
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                Creditar em conta bancária (opcional)
              </label>
              <select
                value={paymentTargetAccountId}
                onChange={e => setPaymentTargetAccountId(e.target.value)}
                className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
              >
                <option value="">Apenas dar baixa (não alterar contas)</option>
                {userAccounts.map(acc => (
                  <option key={acc.id} value={acc.id}>
                    Creditar em: {acc.name}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[var(--kaxxa-muted)] mt-1.5">
                Se selecionar uma conta, o valor é somado ao saldo e lançado automaticamente no extrato.
              </p>
            </div>
          </div>
        </ThirdPartyModalShell>
      )}

      {/* =========================================================================
          MODAL 4: CONFIRMAÇÃO DE EXCLUSÃO
      ========================================================================= */}
      {deleteCandidate && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#09140F]/65 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setDeleteCandidate(null)}
          >
            <div
              onClick={e => e.stopPropagation()}
              className="w-full max-w-sm rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl p-6 text-center space-y-5 my-auto kaxxa-reveal"
            >
              <div className="w-12 h-12 rounded-2xl bg-rose-500/10 flex items-center justify-center mx-auto text-rose-500">
                <Trash2 size={20} />
              </div>

              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-[var(--kaxxa-ink)]">Excluir lançamento</h3>
                <p className="text-xs text-[var(--kaxxa-muted)] leading-relaxed">
                  Deseja excluir <strong className="text-[var(--kaxxa-ink)]">&quot;{deleteCandidate.description}&quot;</strong>{' '}
                  de {deleteCandidate.personName}? Esta ação não pode ser desfeita.
                </p>
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setDeleteCandidate(null)}
                  className="flex-1 py-2.5 px-4 rounded-full bg-[var(--kaxxa-surface-muted)] hover:opacity-85 text-[var(--kaxxa-ink)] text-xs font-semibold transition-opacity"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteDebt(deleteCandidate.id)}
                  className="flex-1 py-2.5 px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors shadow-sm"
                >
                  Excluir
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}

function ThirdPartyModalShell({
  title,
  subtitle,
  icon,
  maxWidth = 'max-w-md',
  footer,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: ReactNode;
  maxWidth?: string;
  footer?: ReactNode;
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
          className={`w-full ${maxWidth} rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden m-auto kaxxa-reveal shrink-0`}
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

          {footer && <div className="px-6 py-4 border-t border-[var(--kaxxa-border)] shrink-0">{footer}</div>}
        </div>
      </div>
    </PortalModal>
  );
}
