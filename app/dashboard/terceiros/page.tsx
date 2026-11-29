'use client';

import { useState, useMemo, useEffect, ReactNode } from 'react';
import { thirdPartiesService, ThirdPartyPerson, compressAvatarImage } from '@/lib/services/thirdParties';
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
  Camera,
  History,
  Calendar,
  ArrowDownLeft,
  Sparkles,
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

interface ParsedPaymentRecord {
  id: string;
  amount: number;
  method: string;
  dateStr: string;
  debtDescription: string;
  originBankOrCard: string;
  note?: string;
  sortKey: number;
}

function parseBrDateToSortKey(dateStr: string): number {
  const parts = dateStr.split('/');
  if (parts.length === 3) {
    const [d, m, y] = parts.map(n => parseInt(n, 10));
    if (!Number.isNaN(d) && !Number.isNaN(m) && !Number.isNaN(y)) {
      return y * 10000 + m * 100 + d;
    }
  }
  return 0;
}

function extractPersonPaymentHistory(personDebts: ThirdPartyDebt[]): ParsedPaymentRecord[] {
  const records: ParsedPaymentRecord[] = [];
  const regex = /\[Baixa R\$\s*([\d.,]+)\s+via\s+(.+?)\s+em\s+(\d{2}\/\d{2}\/\d{4})(?:\s*\|\s*Obs:\s*(.+?))?\]/g;

  personDebts.forEach(debt => {
    let loggedSum = 0;
    if (debt.notes) {
      let match: RegExpExecArray | null;
      let idx = 0;
      regex.lastIndex = 0;
      while ((match = regex.exec(debt.notes)) !== null) {
        const rawAmt = match[1].includes(',') && match[1].includes('.')
          ? match[1].replace(/\./g, '').replace(',', '.')
          : match[1].replace(',', '.');
        const amount = parseFloat(rawAmt) || 0;
        if (amount > 0) {
          loggedSum += amount;
          records.push({
            id: `${debt.id}-log-${idx++}`,
            amount,
            method: match[2].trim(),
            dateStr: match[3].trim(),
            debtDescription: debt.description,
            originBankOrCard: debt.originBankOrCard,
            note: match[4]?.trim(),
            sortKey: parseBrDateToSortKey(match[3].trim()),
          });
        }
      }
    }

    // Se houver valor pago sem log textual correspondente (registros legados)
    const unaccounted = Number((debt.paidAmount - loggedSum).toFixed(2));
    if (unaccounted > 0.05) {
      records.push({
        id: `${debt.id}-legacy`,
        amount: unaccounted,
        method: 'Pagamento registrado',
        dateStr: 'Anterior',
        debtDescription: debt.description,
        originBankOrCard: debt.originBankOrCard,
        sortKey: 0,
      });
    }
  });

  return records.sort((a, b) => b.sortKey - a.sortKey);
}

function PersonAvatar({
  name,
  avatarUrl,
  size = 'md',
}: {
  name: string;
  avatarUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'xs'
      ? 'w-6 h-6 text-[10px]'
      : size === 'sm'
        ? 'w-8 h-8 text-[11px]'
        : size === 'lg'
          ? 'w-12 h-12 text-sm'
          : 'w-10 h-10 text-xs';

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() || '')
    .join('');

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`${sizeClass} rounded-full object-cover border border-[var(--kaxxa-border)] shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full kaxxa-accent-bg-soft flex items-center justify-center font-semibold shrink-0`}
    >
      {initials || '?'}
    </div>
  );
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
  const [paymentMode, setPaymentMode] = useState<'PARTIAL' | 'TOTAL'>('PARTIAL');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'PIX' | 'CASH' | 'BARTER_ASSET' | 'CARD'>('PIX');
  const [paymentAssetNote, setPaymentAssetNote] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [paymentTargetAccountId, setPaymentTargetAccountId] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paymentToast, setPaymentToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const [selectedPersonPopup, setSelectedPersonPopup] = useState<string | null>(null);
  const [personPopupTab, setPersonPopupTab] = useState<'PAYMENTS' | 'DEBTS' | 'SCHEDULE'>('PAYMENTS');
  const [deleteCandidate, setDeleteCandidate] = useState<ThirdPartyDebt | null>(null);

  // Contas, Cartões e Pessoas registradas (com foto e telefone)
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
  const [registeredPeopleData, setRegisteredPeopleData] = useState<ThirdPartyPerson[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      return thirdPartiesService.getCachedPeople();
    } catch {
      return [];
    }
  });
  const registeredPeople = useMemo(() => registeredPeopleData.map(p => p.name), [registeredPeopleData]);
  const [isCustomPersonName, setIsCustomPersonName] = useState(false);
  const [newPersonAvatar, setNewPersonAvatar] = useState('');

  const personAvatarMap = useMemo(() => {
    const map = new Map<string, ThirdPartyPerson>();
    registeredPeopleData.forEach(p => {
      if (p.name) map.set(p.name.trim().toLowerCase(), p);
    });
    return map;
  }, [registeredPeopleData]);

  const getPersonAvatar = (name: string) => personAvatarMap.get(name.trim().toLowerCase())?.avatar_url;

  const handleUpdatePersonPhoto = async (personName: string, file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      setPaymentToast({ message: 'A imagem deve ter no máximo 5MB.', type: 'error' });
      setTimeout(() => setPaymentToast(null), 4000);
      return;
    }
    try {
      const compressed = await compressAvatarImage(file);
      const updated = await thirdPartiesService.upsertPersonAvatarByName(personName, compressed);
      if (updated) {
        setRegisteredPeopleData(prev => {
          const exists = prev.some(
            p => p.id === updated.id || p.name.trim().toLowerCase() === updated.name.trim().toLowerCase()
          );
          if (exists) {
            return prev.map(p =>
              p.id === updated.id || p.name.trim().toLowerCase() === updated.name.trim().toLowerCase() ? updated : p
            );
          }
          return [...prev, updated];
        });
        setPaymentToast({ message: `Foto de ${personName} atualizada.`, type: 'success' });
        setTimeout(() => setPaymentToast(null), 3000);
      }
    } catch (err) {
      console.error('Erro ao atualizar foto da pessoa:', err);
    }
  };

  const handleRemovePersonPhoto = async (personName: string) => {
    try {
      const updated = await thirdPartiesService.upsertPersonAvatarByName(personName, null);
      if (updated) {
        setRegisteredPeopleData(prev =>
          prev.map(p =>
            p.id === updated.id || p.name.trim().toLowerCase() === updated.name.trim().toLowerCase() ? updated : p
          )
        );
      }
    } catch (err) {
      console.error('Erro ao remover foto da pessoa:', err);
    }
  };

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
          setRegisteredPeopleData(dbPeople);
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
    const handleRefresh = () => {
      loadData();
    };
    window.addEventListener('kaxxa_refresh_data', handleRefresh);
    return () => {
      active = false;
      window.removeEventListener('kaxxa_refresh_data', handleRefresh);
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
    setNewPersonAvatar('');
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
      thirdPartiesService
        .createPerson(trimmedPersonName, { avatar_url: newPersonAvatar || undefined })
        .then(createdPerson => {
          if (createdPerson) {
            setRegisteredPeopleData(prev => [
              ...prev.filter(p => p.id !== createdPerson.id && p.name.toLowerCase() !== createdPerson.name.toLowerCase()),
              createdPerson,
            ]);
          }
        })
        .catch(e => console.error('Erro ao salvar pessoa:', e));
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

  const handleOpenPayDebtModal = (debt: ThirdPartyDebt, mode: 'PARTIAL' | 'TOTAL' = 'PARTIAL') => {
    setPaymentPersonName(debt.personName);
    setPaymentDebtId(debt.id);
    setPaymentMode(mode);
    const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
    setPaymentAmount(mode === 'TOTAL' ? remaining.toFixed(2) : '');
    setPaymentMethod('PIX');
    setPaymentAssetNote('');
    setPaymentNote('');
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

  const paymentTargetRemaining = useMemo(() => {
    if (!paymentPersonName) return 0;
    if (paymentDebtId !== 'ALL') {
      const d = debts.find(item => item.id === paymentDebtId);
      return d ? Math.max(0, d.totalAmount - d.paidAmount) : 0;
    }
    const p = peopleList.find(item => item.name === paymentPersonName);
    return p ? Math.max(0, p.totalRemaining) : 0;
  }, [paymentPersonName, paymentDebtId, debts, peopleList]);

  const paymentTargetInstallmentValue = useMemo(() => {
    if (paymentDebtId !== 'ALL') {
      const d = debts.find(item => item.id === paymentDebtId);
      if (d && d.installmentsTotal > 1) {
        const remInst = Math.max(1, d.installmentsTotal - d.currentInstallment);
        return Math.max(0, d.totalAmount - d.paidAmount) / remInst;
      }
    }
    return 0;
  }, [paymentDebtId, debts]);

  const handleOpenPersonCard = (name: string) => {
    setSelectedPersonPopup(name);
    setPersonPopupTab('PAYMENTS');
  };

  const handleOpenGlobalPaymentModal = () => {
    const defaultPerson = selectedPersonFilter
      ? peopleList.find(p => p.name === selectedPersonFilter)
      : peopleWithPendingBalance[0] || peopleList[0];

    const personName = defaultPerson ? defaultPerson.name : availablePeopleList[0] || '';
    setPaymentPersonName(personName);
    setPaymentDebtId('ALL');
    setPaymentMode('PARTIAL');
    setPaymentAmount('');
    setPaymentMethod('PIX');
    setPaymentAssetNote('');
    setPaymentNote('');
    setPaymentTargetAccountId('');
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setIsPaymentModalOpen(true);
  };

  const handleOpenPayPersonModal = (
    person: { name: string; totalRemaining: number },
    mode: 'PARTIAL' | 'TOTAL' = 'PARTIAL'
  ) => {
    setPaymentPersonName(person.name);
    setPaymentDebtId('ALL');
    setPaymentMode(mode);
    setPaymentAmount(mode === 'TOTAL' ? Math.max(0, person.totalRemaining).toFixed(2) : '');
    setPaymentMethod('PIX');
    setPaymentAssetNote('');
    setPaymentNote('');
    setPaymentTargetAccountId('');
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setIsPaymentModalOpen(true);
  };

  const handleSelectPaymentPerson = (name: string) => {
    setPaymentPersonName(name);
    setPaymentDebtId('ALL');
    const p = peopleList.find(item => item.name === name);
    if (paymentMode === 'TOTAL') {
      setPaymentAmount(p ? Math.max(0, p.totalRemaining).toFixed(2) : '');
    } else {
      setPaymentAmount('');
    }
  };

  const handleSelectPaymentDebt = (debtId: string) => {
    setPaymentDebtId(debtId);
    if (paymentMode === 'TOTAL') {
      if (debtId === 'ALL') {
        const p = peopleList.find(item => item.name === paymentPersonName);
        setPaymentAmount(p ? Math.max(0, p.totalRemaining).toFixed(2) : '');
      } else {
        const d = debts.find(item => item.id === debtId);
        if (d) {
          setPaymentAmount(Math.max(0, d.totalAmount - d.paidAmount).toFixed(2));
        }
      }
    }
  };

  const handleSwitchPaymentMode = (mode: 'PARTIAL' | 'TOTAL') => {
    setPaymentMode(mode);
    if (mode === 'TOTAL') {
      setPaymentAmount(paymentTargetRemaining > 0 ? paymentTargetRemaining.toFixed(2) : '');
    } else {
      setPaymentAmount('');
    }
  };

  const handleConfirmPayment = async () => {
    const rawVal = parseFloat(paymentAmount.replace(',', '.')) || 0;
    const amountVal =
      paymentMode === 'TOTAL'
        ? paymentTargetRemaining
        : Math.min(rawVal, paymentTargetRemaining > 0 ? paymentTargetRemaining : rawVal);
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
    const noteSuffix = paymentNote.trim() ? ` | Obs: ${paymentNote.trim()}` : '';
    const buildPaymentLog = (applied: number) =>
      `[Baixa R$ ${applied.toFixed(2)} via ${methodText} em ${nowStr}${noteSuffix}]`;

    try {
      if (paymentDebtId !== 'ALL') {
        const debt = debts.find(d => d.id === paymentDebtId);
        if (debt) {
          const debtRem = Math.max(0, debt.totalAmount - debt.paidAmount);
          const appliedVal = Math.min(debtRem, amountVal);
          const newPaidAmount = Math.min(debt.totalAmount, debt.paidAmount + appliedVal);
          const isFullPaid = newPaidAmount >= debt.totalAmount - 0.005;
          const newStatus: 'PAID' | 'PARTIAL' = isFullPaid ? 'PAID' : 'PARTIAL';
          const updatedNotes = debt.notes
            ? `${debt.notes}\n${buildPaymentLog(appliedVal)}`
            : buildPaymentLog(appliedVal);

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
          if (remainingToDistribute <= 0.005) break;
          const debtRem = Math.max(0, debt.totalAmount - debt.paidAmount);
          const applyVal = Math.min(debtRem, remainingToDistribute);
          const newPaid = debt.paidAmount + applyVal;
          const newStatus: 'PAID' | 'PARTIAL' = newPaid >= debt.totalAmount - 0.005 ? 'PAID' : 'PARTIAL';
          const updatedNotes = debt.notes
            ? `${debt.notes}\n${buildPaymentLog(applyVal)}`
            : buildPaymentLog(applyVal);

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
      <header className="kaxxa-reveal flex flex-col gap-3 md:flex-row md:items-end md:justify-between pt-0.5">
        <div>
          <h1 className="text-2xl sm:text-[30px] font-semibold tracking-[-0.03em] text-[var(--kaxxa-ink)] leading-tight">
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
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Card 1 — HERO OBSIDIAN */}
        <div className="kaxxa-hero-card kaxxa-reveal kaxxa-reveal-1 p-4 sm:p-5 flex flex-col justify-between min-h-[128px]">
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
          ) : totalReceivable <= 0.005 ? (
            <div className="my-2.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-sm font-medium text-white/50">R$</span>
              <span className="text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] text-white/90">0</span>
              <span className="text-base font-medium text-white/45">,00</span>
            </div>
          ) : (
            <div className="my-2.5 flex items-baseline gap-1 tabular-nums">
              <span className="text-sm font-medium text-white/60">R$</span>
              <span className="text-2xl sm:text-[26px] font-semibold tracking-[-0.025em] text-white">
                {formatCurrency(totalReceivable)}
              </span>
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
        <div className="kaxxa-card kaxxa-reveal kaxxa-reveal-2 p-4 sm:p-5 flex flex-col justify-between min-h-[128px]">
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
                <span
                  className={`font-semibold tabular-nums ${
                    cardReceivable <= 0.005 ? 'text-[var(--kaxxa-muted)] font-medium' : 'text-[var(--kaxxa-ink)]'
                  }`}
                >
                  {cardReceivable <= 0.005 ? 'Sem saldo' : `R$ ${formatCurrency(cardReceivable)}`}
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
                <span
                  className={`font-semibold tabular-nums ${
                    accountReceivable <= 0.005 ? 'text-[var(--kaxxa-muted)] font-medium' : 'text-[var(--kaxxa-ink)]'
                  }`}
                >
                  {accountReceivable <= 0.005 ? 'Sem saldo' : `R$ ${formatCurrency(accountReceivable)}`}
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
        <div className="kaxxa-card kaxxa-reveal kaxxa-reveal-3 p-4 sm:p-5 flex flex-col justify-between min-h-[128px]">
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
                  onClick={() => handleOpenPersonCard(person.name)}
                  className="w-full flex items-center justify-between gap-2 text-xs group text-left"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <PersonAvatar name={person.name} avatarUrl={getPersonAvatar(person.name)} size="xs" />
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
        <div className="kaxxa-card kaxxa-reveal kaxxa-reveal-4 p-4 sm:p-5 flex flex-col justify-between min-h-[128px]">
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
              const isCleared = person.totalRemaining <= 0.005;
              const paymentsCount = extractPersonPaymentHistory(person.debts).length;
              return (
                <div
                  key={person.name}
                  onClick={() => handleOpenPersonCard(person.name)}
                  className="kaxxa-card kaxxa-card-interactive p-4 flex flex-col justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <PersonAvatar name={person.name} avatarUrl={getPersonAvatar(person.name)} size="md" />
                    <div className="min-w-0">
                      <h3 className="text-xs font-semibold text-[var(--kaxxa-ink)] truncate">{person.name}</h3>
                      <span className="text-[11px] text-[var(--kaxxa-muted)] block truncate">
                        {person.debts.length} {person.debts.length === 1 ? 'registro' : 'registros'}
                        {paymentsCount > 0 && ` · ${paymentsCount} ${paymentsCount === 1 ? 'pgto' : 'pgtos'}`}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[var(--kaxxa-border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      {isCleared ? (
                        <>
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full kaxxa-accent-bg-soft">
                            <Check size={10} />
                            <span>Em dia</span>
                          </span>
                          <span className="text-[10.5px] text-[var(--kaxxa-muted)] tabular-nums block truncate mt-1">
                            Recebido R$ {formatCurrency(person.totalPaid)}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="text-[10px] text-[var(--kaxxa-muted)] block">Falta receber</span>
                          <span className="text-xs font-semibold text-[var(--kaxxa-ink)] tabular-nums block truncate">
                            R$ {formatCurrency(person.totalRemaining)}
                          </span>
                        </>
                      )}
                    </div>

                    {!isCleared && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          handleOpenPayPersonModal(person, 'PARTIAL');
                        }}
                        className="px-3 py-1.5 rounded-full kaxxa-accent-bg-soft hover:bg-[var(--kaxxa-accent)] hover:text-white text-[11px] font-semibold transition-colors shrink-0"
                      >
                        Abater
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
                  const isPaid = remaining <= 0.005 || item.status === 'PAID';
                  const hasPartial = !isPaid && item.paidAmount > 0.005;

                  return (
                    <tr key={item.id} className="hover:bg-[var(--kaxxa-surface-muted)] transition-colors group">
                      <td className="py-3.5 px-5">
                        <button
                          type="button"
                          onClick={() => handleOpenPersonCard(item.personName)}
                          className="inline-flex items-center gap-2.5 font-semibold text-[var(--kaxxa-ink)] hover:text-[var(--kaxxa-accent)] transition-colors text-left"
                        >
                          <PersonAvatar name={item.personName} avatarUrl={getPersonAvatar(item.personName)} size="xs" />
                          <span>{item.personName}</span>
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
                        ) : hasPartial ? (
                          <span className="text-[10.5px] px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold">
                            Parcial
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
                      <td className="py-3.5 px-4 text-right tabular-nums">
                        {isPaid ? (
                          <div className="flex flex-col items-end">
                            <span className="text-[11px] font-semibold kaxxa-accent-text inline-flex items-center gap-1">
                              <CheckCircle2 size={11} />
                              <span>Zerado</span>
                            </span>
                            <span className="text-[10px] text-[var(--kaxxa-muted)]">
                              Total R$ {formatCurrency(item.totalAmount)}
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-col items-end">
                            <span className="font-semibold text-[var(--kaxxa-ink)]">
                              R$ {formatCurrency(remaining)}
                            </span>
                            {hasPartial && (
                              <span className="text-[10px] text-[var(--kaxxa-muted)]">
                                Pago R$ {formatCurrency(item.paidAmount)} de R$ {formatCurrency(item.totalAmount)}
                              </span>
                            )}
                          </div>
                        )}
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
                              onClick={() => handleOpenPayDebtModal(item, 'PARTIAL')}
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
          MODAL 1: RESUMO DA PESSOA (HISTÓRICO DE PAGAMENTOS, LANÇAMENTOS E FOTO)
      ========================================================================= */}
      {selectedPersonPopup && (
        <ThirdPartyModalShell
          title={selectedPersonPopup}
          subtitle="Histórico de pagamentos, lançamentos e cronograma"
          rawIcon
          icon={
            <label
              className="relative cursor-pointer group block"
              title="Clique para adicionar ou alterar a foto desta pessoa"
            >
              <PersonAvatar
                name={selectedPersonPopup}
                avatarUrl={getPersonAvatar(selectedPersonPopup)}
                size="md"
              />
              <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] flex items-center justify-center text-[var(--kaxxa-muted)] group-hover:text-[var(--kaxxa-accent)] shadow-xs">
                <Camera size={10} />
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (file) handleUpdatePersonPhoto(selectedPersonPopup, file);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
          }
          maxWidth="max-w-2xl"
          onClose={() => setSelectedPersonPopup(null)}
          footer={(() => {
            const person = peopleList.find(p => p.name === selectedPersonPopup);
            if (!person) return undefined;
            const hasAvatar = Boolean(getPersonAvatar(person.name));
            return (
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] hover:border-[var(--kaxxa-accent)] text-[11px] font-semibold text-[var(--kaxxa-ink)] cursor-pointer transition-colors">
                    <Camera size={12} className="kaxxa-accent-text" />
                    <span>{hasAvatar ? 'Trocar foto' : 'Adicionar foto'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        if (file) handleUpdatePersonPhoto(person.name, file);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                  {hasAvatar && (
                    <button
                      type="button"
                      onClick={() => handleRemovePersonPhoto(person.name)}
                      className="text-[11px] font-medium text-rose-500 hover:underline px-1.5"
                    >
                      Remover
                    </button>
                  )}
                </div>

                {person.totalRemaining > 0.005 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenPayPersonModal(person, 'PARTIAL')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full kaxxa-pill-bar text-xs font-semibold text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)] transition-colors"
                    >
                      <ArrowDownLeft size={13} className="kaxxa-accent-text" />
                      <span>Abater valor parcial</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenPayPersonModal(person, 'TOTAL')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm"
                    >
                      <Coins size={13} />
                      <span>Quitar tudo (R$ {formatCurrency(person.totalRemaining)})</span>
                    </button>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full kaxxa-accent-bg-soft text-xs font-semibold">
                    <CheckCircle2 size={13} />
                    <span>Saldo 100% quitado</span>
                  </span>
                )}
              </div>
            );
          })()}
        >
          {(() => {
            const person = peopleList.find(p => p.name === selectedPersonPopup);
            if (!person) return null;
            const totalPaid = person.totalPaid;
            const totalRemaining = person.totalRemaining;
            const isPersonCleared = totalRemaining <= 0.005;
            const paymentHistory = extractPersonPaymentHistory(person.debts);
            const paidPct = person.totalBorrowed > 0 ? Math.min(100, (totalPaid / person.totalBorrowed) * 100) : 100;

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
                    items.push(
                      `${d.originBankOrCard.split(' ')[0]} (${d.currentInstallment + i + 1}/${d.installmentsTotal})`
                    );
                  }
                }
              });

              if (monthTotal > 0) {
                schedule.push({ label: monthLabel, total: monthTotal, items });
              }
            }

            return (
              <div className="space-y-5">
                {/* Resumo Financeiro da Pessoa */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-4 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                    <span className="text-[11px] text-[var(--kaxxa-muted)] block">Total contratado</span>
                    <span className="text-base font-semibold text-[var(--kaxxa-ink)] tabular-nums block mt-0.5">
                      R$ {formatCurrency(person.totalBorrowed)}
                    </span>
                  </div>

                  <div className="p-4 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                    <span className="text-[11px] text-[var(--kaxxa-muted)] block">Já recebido ({paidPct.toFixed(0)}%)</span>
                    <span
                      className={`text-base font-semibold tabular-nums block mt-0.5 ${
                        totalPaid > 0.005 ? 'kaxxa-accent-text' : 'text-[var(--kaxxa-muted)]'
                      }`}
                    >
                      {totalPaid > 0.005 ? `R$ ${formatCurrency(totalPaid)}` : 'Nenhum pagamento'}
                    </span>
                  </div>

                  <div
                    className={`p-4 rounded-2xl border border-[var(--kaxxa-border)] ${
                      isPersonCleared ? 'kaxxa-accent-bg-soft' : 'bg-[var(--kaxxa-surface-muted)]'
                    }`}
                  >
                    <span className="text-[11px] text-[var(--kaxxa-muted)] block">Falta receber</span>
                    {isPersonCleared ? (
                      <span className="inline-flex items-center gap-1.5 text-base font-semibold kaxxa-accent-text mt-0.5">
                        <CheckCircle2 size={15} />
                        <span>Em dia</span>
                      </span>
                    ) : (
                      <span className="text-base font-semibold text-[var(--kaxxa-ink)] tabular-nums block mt-0.5">
                        R$ {formatCurrency(totalRemaining)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Barra de Progresso de Quitação */}
                <div className="space-y-1.5">
                  <div className="w-full h-2 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0F6E4A] to-[#22C55E] transition-all duration-500"
                      style={{ width: `${paidPct}%` }}
                    />
                  </div>
                </div>

                {/* Abas internas: Pagamentos Recebidos | Lançamentos | Cronograma */}
                <div className="kaxxa-pill-bar rounded-full p-1 inline-flex items-center gap-0.5 overflow-x-auto max-w-full">
                  {(
                    [
                      ['PAYMENTS', `Pagamentos recebidos (${paymentHistory.length})`],
                      ['DEBTS', `Lançamentos (${person.debts.length})`],
                      ['SCHEDULE', `Cronograma (${schedule.length})`],
                    ] as const
                  ).map(([tabKey, label]) => (
                    <button
                      key={tabKey}
                      type="button"
                      onClick={() => setPersonPopupTab(tabKey)}
                      className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all ${
                        personPopupTab === tabKey
                          ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white font-semibold'
                          : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] font-medium'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* TAB 1: HISTÓRICO DE PAGAMENTOS RECEBIDOS */}
                {personPopupTab === 'PAYMENTS' && (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto custom-scrollbar pr-1">
                    {paymentHistory.length === 0 ? (
                      <div className="p-8 rounded-2xl border border-dashed border-[var(--kaxxa-border)] text-center space-y-2">
                        <div className="w-10 h-10 rounded-2xl bg-[var(--kaxxa-surface-muted)] flex items-center justify-center mx-auto text-[var(--kaxxa-muted)]">
                          <History size={18} />
                        </div>
                        <p className="text-xs font-semibold text-[var(--kaxxa-ink)]">
                          Nenhum pagamento registrado ainda
                        </p>
                        <p className="text-[11px] text-[var(--kaxxa-muted)] max-w-xs mx-auto">
                          Assim que {person.name} fizer um pagamento parcial ou total, cada baixa aparecerá listada aqui com data e forma de recebimento.
                        </p>
                      </div>
                    ) : (
                      paymentHistory.map(rec => (
                        <div
                          key={rec.id}
                          className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] flex items-start justify-between gap-3"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0 mt-0.5">
                              <ArrowDownLeft size={14} />
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-semibold text-[var(--kaxxa-ink)] truncate">
                                  {rec.debtDescription}
                                </span>
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] font-medium">
                                  {rec.method}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--kaxxa-muted)] mt-0.5">
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <Calendar size={10} />
                                  {rec.dateStr}
                                </span>
                                <span>·</span>
                                <span className="truncate">{rec.originBankOrCard}</span>
                              </div>
                              {rec.note && (
                                <p className="text-[11px] text-[var(--kaxxa-ink)]/80 mt-1 italic">
                                  &ldquo;{rec.note}&rdquo;
                                </p>
                              )}
                            </div>
                          </div>

                          <span className="text-sm font-semibold kaxxa-accent-text tabular-nums whitespace-nowrap shrink-0">
                            + R$ {formatCurrency(rec.amount)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* TAB 2: LANÇAMENTOS */}
                {personPopupTab === 'DEBTS' && (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto custom-scrollbar pr-1">
                    {person.debts.map(d => {
                      const rem = Math.max(0, d.totalAmount - d.paidAmount);
                      const isSettled = rem <= 0.005;
                      const remInst = Math.max(0, d.installmentsTotal - d.currentInstallment);
                      const pct = d.totalAmount > 0 ? Math.min(100, (d.paidAmount / d.totalAmount) * 100) : 100;
                      return (
                        <div
                          key={d.id}
                          className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2.5">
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
                              {isSettled ? (
                                <div className="text-right">
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full kaxxa-accent-bg-soft text-[10.5px] font-semibold">
                                    <Check size={10} />
                                    <span>Quitado</span>
                                  </span>
                                  <span className="block text-[10px] text-[var(--kaxxa-muted)] tabular-nums mt-0.5">
                                    Total R$ {formatCurrency(d.totalAmount)}
                                  </span>
                                </div>
                              ) : (
                                <>
                                  <div className="text-right">
                                    <span className="text-xs font-semibold text-[var(--kaxxa-ink)] tabular-nums block">
                                      R$ {formatCurrency(rem)}
                                    </span>
                                    {d.paidAmount > 0.005 && (
                                      <span className="text-[10px] text-[var(--kaxxa-muted)] tabular-nums block">
                                        Pago R$ {formatCurrency(d.paidAmount)}
                                      </span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenPayDebtModal(d, 'PARTIAL')}
                                    className="px-3 py-1.5 rounded-full kaxxa-btn-primary text-[10.5px] font-semibold"
                                  >
                                    Abater
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                          {d.paidAmount > 0.005 && !isSettled && (
                            <div className="w-full h-1 rounded-full bg-[var(--kaxxa-surface)] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[var(--kaxxa-accent)]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* TAB 3: CRONOGRAMA PREVISTO */}
                {personPopupTab === 'SCHEDULE' && (
                  <div>
                    {schedule.length === 0 ? (
                      <div className="p-8 rounded-2xl border border-dashed border-[var(--kaxxa-border)] text-center text-xs text-[var(--kaxxa-muted)]">
                        Sem parcelas futuras pendentes.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto custom-scrollbar pr-1">
                        {schedule.map((slot, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]"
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
                )}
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
                <div className="space-y-2">
                  <div className="flex items-center gap-3">
                    <label
                      className="relative cursor-pointer group shrink-0"
                      title="Adicionar foto da pessoa (opcional)"
                    >
                      <div className="w-11 h-11 rounded-full bg-[var(--kaxxa-surface-muted)] border border-dashed border-[var(--kaxxa-accent)] flex items-center justify-center overflow-hidden">
                        {newPersonAvatar ? (
                          <img src={newPersonAvatar} alt="Foto" className="w-full h-full object-cover" />
                        ) : (
                          <Camera size={16} className="kaxxa-accent-text" />
                        )}
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={async e => {
                          const file = e.target.files?.[0];
                          if (file && file.size <= 5 * 1024 * 1024) {
                            try {
                              const compressed = await compressAvatarImage(file);
                              setNewPersonAvatar(compressed);
                            } catch {}
                          }
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Lucas Ferreira, Irmão..."
                      value={formPersonName}
                      onChange={e => setFormPersonName(e.target.value)}
                      className="flex-1 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                      autoFocus
                    />
                  </div>
                  {availablePeopleList.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomPersonName(false);
                        setFormPersonName(availablePeopleList[0] || '');
                        setNewPersonAvatar('');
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
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Valor total</label>
                <div className="flex items-center rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] focus-within:border-[var(--kaxxa-accent)] px-3.5 py-2.5 gap-2 transition-colors">
                  <span className="text-xs font-semibold text-[var(--kaxxa-muted)] select-none">R$</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0,00"
                    value={formTotalAmount}
                    onChange={e => setFormTotalAmount(e.target.value)}
                    className="w-full bg-transparent text-sm font-semibold text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)]/60 focus:outline-none tabular-nums"
                  />
                </div>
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
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)]/60 focus:outline-none focus:border-[var(--kaxxa-accent)] tabular-nums"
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
          MODAL 3: REGISTRAR RECEBIMENTO / BAIXA PARCIAL OU TOTAL
      ========================================================================= */}
      {isPaymentModalOpen &&
        (() => {
          const enteredVal = parseFloat(paymentAmount.replace(',', '.')) || 0;
          const effectiveVal =
            paymentMode === 'TOTAL'
              ? paymentTargetRemaining
              : Math.min(enteredVal, paymentTargetRemaining > 0 ? paymentTargetRemaining : enteredVal);
          const remainingAfter = Math.max(0, paymentTargetRemaining - effectiveVal);
          const willSettleAll = paymentTargetRemaining > 0 && remainingAfter <= 0.005;
          const isOverEntered = paymentMode === 'PARTIAL' && enteredVal > paymentTargetRemaining + 0.005;
          const canConfirm = effectiveVal > 0 && Boolean(paymentPersonName.trim());

          return (
            <ThirdPartyModalShell
              title={paymentMode === 'PARTIAL' ? 'Dar baixa parcial' : 'Quitar saldo total'}
              subtitle="Abata um valor avulso ou liquide o saldo completo"
              rawIcon={Boolean(paymentPersonName)}
              icon={
                paymentPersonName ? (
                  <PersonAvatar
                    name={paymentPersonName}
                    avatarUrl={getPersonAvatar(paymentPersonName)}
                    size="sm"
                  />
                ) : (
                  <Coins size={17} />
                )
              }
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
                    disabled={!canConfirm}
                    onClick={handleConfirmPayment}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold kaxxa-btn-primary shadow-sm disabled:opacity-45"
                  >
                    <Check size={14} />
                    <span>
                      {effectiveVal > 0
                        ? `Confirmar R$ ${formatCurrency(effectiveVal)}`
                        : 'Confirmar recebimento'}
                    </span>
                  </button>
                </div>
              }
            >
              <div className="space-y-4">
                {/* Seletor de Modo: Baixa Parcial vs Quitar Tudo */}
                <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                  <button
                    type="button"
                    onClick={() => handleSwitchPaymentMode('PARTIAL')}
                    className={`py-2 px-3 rounded-full text-xs font-semibold transition-all ${
                      paymentMode === 'PARTIAL'
                        ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    Abater valor parcial
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchPaymentMode('TOTAL')}
                    className={`py-2 px-3 rounded-full text-xs font-semibold transition-all ${
                      paymentMode === 'TOTAL'
                        ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                        : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    Quitar tudo
                  </button>
                </div>

                {/* Pessoa e Lançamento alvo */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Pessoa</label>
                    <select
                      value={paymentPersonName}
                      onChange={e => handleSelectPaymentPerson(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-xs font-medium text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    >
                      {availablePeopleList.map(name => {
                        const p = peopleList.find(item => item.name === name);
                        const rem = p ? p.totalRemaining : 0;
                        return (
                          <option key={name} value={name}>
                            {name}{' '}
                            {rem > 0.005
                              ? `(R$ ${rem.toLocaleString('pt-BR', { minimumFractionDigits: 2 })})`
                              : '(Em dia)'}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                      Abater em
                    </label>
                    <select
                      value={paymentDebtId}
                      onChange={e => handleSelectPaymentDebt(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-xs font-medium text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    >
                      <option value="ALL">Saldo geral da pessoa</option>
                      {selectedPersonPendingDebts.map(d => {
                        const rem = Math.max(0, d.totalAmount - d.paidAmount);
                        return (
                          <option key={d.id} value={d.id}>
                            {d.description} (R$ {rem.toLocaleString('pt-BR', { minimumFractionDigits: 2 })})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>

                {/* Valor Recebido + Atalhos Rápidos */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[var(--kaxxa-muted)]">Valor recebido agora</label>
                    <span className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums">
                      Em aberto:{' '}
                      <strong className="text-[var(--kaxxa-ink)]">
                        R$ {formatCurrency(paymentTargetRemaining)}
                      </strong>
                    </span>
                  </div>

                  <div className="flex items-center rounded-2xl bg-[var(--kaxxa-surface-muted)] border-2 border-[var(--kaxxa-accent)] px-4 py-3 gap-2.5">
                    <span className="text-sm font-semibold kaxxa-accent-text select-none">R$</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0,00"
                      readOnly={paymentMode === 'TOTAL'}
                      value={paymentMode === 'TOTAL' ? paymentTargetRemaining.toFixed(2) : paymentAmount}
                      onChange={e => setPaymentAmount(e.target.value)}
                      autoFocus={paymentMode === 'PARTIAL'}
                      className="w-full bg-transparent text-xl font-semibold text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)]/50 focus:outline-none tabular-nums"
                    />
                  </div>

                  {paymentMode === 'PARTIAL' && paymentTargetRemaining > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {paymentTargetInstallmentValue > 0 && (
                        <button
                          type="button"
                          onClick={() => setPaymentAmount(paymentTargetInstallmentValue.toFixed(2))}
                          className="px-2.5 py-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] hover:border-[var(--kaxxa-accent)] text-[11px] font-semibold text-[var(--kaxxa-ink)] transition-colors tabular-nums"
                        >
                          1 parcela (R$ {formatCurrency(paymentTargetInstallmentValue)})
                        </button>
                      )}
                      {[
                        { label: '25%', mult: 0.25 },
                        { label: '50%', mult: 0.5 },
                        { label: '75%', mult: 0.75 },
                      ].map(chip => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => setPaymentAmount((paymentTargetRemaining * chip.mult).toFixed(2))}
                          className="px-2.5 py-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] hover:border-[var(--kaxxa-accent)] text-[11px] font-semibold text-[var(--kaxxa-ink)] transition-colors"
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {isOverEntered && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400">
                      O valor digitado excede o saldo em aberto e será limitado a R$ {formatCurrency(paymentTargetRemaining)}.
                    </p>
                  )}
                </div>

                {/* Simulação do Saldo Após a Baixa */}
                <div className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] grid grid-cols-3 gap-2 text-center">
                  <div>
                    <span className="text-[10px] text-[var(--kaxxa-muted)] block">Saldo atual</span>
                    <span className="text-xs font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                      R$ {formatCurrency(paymentTargetRemaining)}
                    </span>
                  </div>
                  <div className="border-x border-[var(--kaxxa-border)]">
                    <span className="text-[10px] text-[var(--kaxxa-muted)] block">Abatendo</span>
                    <span className="text-xs font-semibold kaxxa-accent-text tabular-nums">
                      {effectiveVal > 0 ? `- R$ ${formatCurrency(effectiveVal)}` : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[var(--kaxxa-muted)] block">Restará</span>
                    {willSettleAll ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold kaxxa-accent-text">
                        <Sparkles size={11} />
                        Quitado!
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                        R$ {formatCurrency(remainingAfter)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Forma de recebimento em pílulas */}
                <div>
                  <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                    Forma de recebimento
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(
                      [
                        ['PIX', 'PIX'],
                        ['CASH', 'Dinheiro'],
                        ['CARD', 'Cartão'],
                        ['BARTER_ASSET', 'Troca / Bem'],
                      ] as const
                    ).map(([mKey, label]) => (
                      <button
                        key={mKey}
                        type="button"
                        onClick={() => setPaymentMethod(mKey)}
                        className={`py-2 px-2.5 rounded-2xl border text-xs font-semibold transition-all ${
                          paymentMethod === mKey
                            ? 'border-[var(--kaxxa-accent)] kaxxa-accent-bg-soft'
                            : 'bg-[var(--kaxxa-surface-muted)] border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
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
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Data</label>
                    <input
                      type="date"
                      value={paymentDate}
                      onChange={e => setPaymentDate(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                      Observação (opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Parte da fatura..."
                      value={paymentNote}
                      onChange={e => setPaymentNote(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--kaxxa-border)]">
                  <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                    Creditar em conta bancária (opcional)
                  </label>
                  <select
                    value={paymentTargetAccountId}
                    onChange={e => setPaymentTargetAccountId(e.target.value)}
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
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
          );
        })()}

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
  rawIcon = false,
  maxWidth = 'max-w-md',
  footer,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: ReactNode;
  rawIcon?: boolean;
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
              {rawIcon ? (
                <div className="shrink-0">{icon}</div>
              ) : (
                <div className="w-10 h-10 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0">
                  {icon}
                </div>
              )}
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
