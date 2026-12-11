'use client';

import { PageHero } from '@/app/components/PageHero';
import { useState, useMemo, useEffect, ReactNode } from 'react';
import { PortalModal } from '@/app/components/PortalModal';
import {
  Landmark,
  Plus,
  X,
  Sparkles,
  Trash2,
  CheckCircle2,
  ShieldCheck,
  Activity,
  Zap,
  Clock,
  CheckCheck,
  FileSpreadsheet,
  User,
  Search,
  LayoutGrid,
  Pencil,
  Users,
  TrendingDown,
  Building2,
} from 'lucide-react';
import { usePrivacy } from '@/app/contexts/PrivacyContext';
import { BankLogo } from '@/app/components/BankLogo';
import { debtsService } from '@/lib/services/debts';
import { thirdPartiesService, ThirdPartyPerson, compressAvatarImage } from '@/lib/services/thirdParties';
import { packNotesWithMeta, unpackNotesWithMeta } from '@/lib/services/dbSyncHelper';
import ContractPlanSheet, { type ContractPlan } from './ContractPlanSheet';

interface DebtBalloon {
  id: string;
  label: string;
  dueDate: string;
  amount: number;
  paid: boolean;
  paidDate?: string;
}

interface ConstructionFee {
  id: string;
  month: string;
  amount: number;
  notes?: string;
}

interface AmortizationRecord {
  id: string;
  date: string;
  type: 'REGULAR' | 'EXTRAORDINARY';
  amountPaid: number;
  interestPaid: number;
  discountOrSavedInterest: number;
  installmentNumber?: number;
  installmentsCovered?: number;
  originalInstallmentValue?: number;
  notes?: string;
}

export interface DebtItem {
  id: string;
  name: string;
  creditorType: 'BANK' | 'PERSON';
  bank: string;
  category: 'IMOBILIARIO' | 'VEICULO' | 'EMPRESTIMO' | 'CONSIGNADO' | 'RENEGOCIACAO' | 'OUTROS';
  originalAmount: number;
  currentBalance: number;
  totalPaid: number;
  totalDiscounts: number;
  monthlyPayment: number;
  interestRate: string;
  interestNumeric: number;
  totalInstallments: number;
  paidInstallments: number;
  dueDay: number;
  startDate: string;
  estimatedEndDate: string;
  status: 'ACTIVE' | 'PAID_OFF';
  isThirdPartyResponsibility?: boolean;
  thirdPartyDebtorName?: string;
  monthlyAdjustmentRate?: number;
  balloons?: DebtBalloon[];
  constructionFees?: ConstructionFee[];
  /** Contrato com etapas (imóvel na planta): etapas do mesmo contrato compartilham o id. */
  contractId?: string;
  contractName?: string;
  contractPhase?: 'before' | 'after';
  contractDelivery?: string;
  rawNotes?: string;
  amortizations: AmortizationRecord[];
}

const CATEGORY_MAP: Record<string, { label: string }> = {
  IMOBILIARIO: { label: 'Imobiliário' },
  VEICULO: { label: 'Veicular' },
  EMPRESTIMO: { label: 'Empréstimo pessoal' },
  CONSIGNADO: { label: 'Consignado' },
  RENEGOCIACAO: { label: 'Renegociação' },
  OUTROS: { label: 'Outros passivos' },
};

const SHORT_MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function isFutureStartDate(startDate?: string): boolean {
  if (!startDate || !/^\d{4}-\d{2}/.test(startDate)) return false;
  const [y, m] = startDate.split('-').map(Number);
  const now = new Date();
  return y > now.getFullYear() || (y === now.getFullYear() && m > now.getMonth() + 1);
}

function formatStartMonthLabel(startDate?: string): string {
  if (!startDate || !/^\d{4}-\d{2}/.test(startDate)) return '';
  const [y, m] = startDate.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return '';
  return `${SHORT_MONTHS[m - 1]}/${y}`;
}

function getInstallmentMonthLabel(startDate: string | undefined, installmentNumber: number): string {
  if (!startDate || !/^\d{4}-\d{2}/.test(startDate)) return '';
  const [y, m] = startDate.split('-').map(Number);
  if (!y || !m) return '';
  const d = new Date(y, m - 1 + Math.max(0, installmentNumber - 1), 1);
  return `${SHORT_MONTHS[d.getMonth()]}/${String(d.getFullYear()).slice(-2)}`;
}

/** Valor real de cada parcela mensal já paga sem desconto (o boleto, que já vem corrigido). */
function paidInstallmentValues(debt: DebtItem): { num: number; value: number }[] {
  const out: { num: number; value: number }[] = [];
  for (const a of debt.amortizations || []) {
    if (a.type !== 'REGULAR' || Number(a.discountOrSavedInterest || 0) > 0 || !a.installmentNumber) continue;
    const n = Math.max(1, a.installmentsCovered || 1);
    out.push({ num: a.installmentNumber + n - 1, value: Number(a.amountPaid || 0) / n });
  }
  return out.filter(v => v.value > 0).sort((x, y) => x.num - y.num);
}

/** Reajuste mensal (fração): o informado no cadastro ou, sem ele, o observado entre os boletos pagos. */
function adjustmentRateOf(debt: DebtItem): number {
  const typed = Number(debt.monthlyAdjustmentRate || 0);
  if (typed > 0) return typed / 100;
  const v = paidInstallmentValues(debt);
  if (v.length < 2) return 0;
  const a = v[0];
  const b = v[v.length - 1];
  if (b.num <= a.num || b.value <= a.value) return 0;
  return Math.pow(b.value / a.value, 1 / (b.num - a.num)) - 1;
}

/**
 * Valor esperado da parcela N. Parte do último boleto real pago antes dela (INCC/IPCA já aplicados)
 * e projeta o reajuste dali em diante; sem boleto pago, parte do valor inicial.
 */
function expectedInstallmentValue(debt: DebtItem, num: number): number {
  const rate = adjustmentRateOf(debt);
  const anchor = [...paidInstallmentValues(debt)].reverse().find(v => v.num <= num);
  if (anchor) return anchor.value * Math.pow(1 + rate, num - anchor.num);
  return rate > 0 ? debt.monthlyPayment * Math.pow(1 + rate, Math.max(0, num - 1)) : debt.monthlyPayment;
}

function notifyDashboardRefresh() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('kaxxa_refresh_data'));
  }
}

function mapDbDebtToItem(d: any): DebtItem {
  const amortizations: AmortizationRecord[] = (d.amortizations || []).map((a: any) => ({
    id: a.id,
    date: a.date,
    type: a.type,
    amountPaid: Number(a.amount_paid || 0),
    interestPaid: Number(a.interest_paid || 0),
    discountOrSavedInterest: Number(a.discount_or_saved_interest || 0),
    installmentNumber: a.installment_number !== undefined ? Number(a.installment_number) : undefined,
    installmentsCovered: a.installments_covered !== undefined ? Number(a.installments_covered) : undefined,
    originalInstallmentValue: a.original_installment_value !== undefined ? Number(a.original_installment_value) : undefined,
    notes: a.notes,
  }));

  const sumAmortPaid = amortizations.reduce((sum, a) => sum + Number(a.amountPaid || 0), 0);
  const sumAmortDiscounts = amortizations.reduce((sum, a) => sum + Number(a.discountOrSavedInterest || 0), 0);
  const originalAmount = Number(d.original_amount || 0);
  const currentBalance = Number(d.current_balance || 0);
  const totalPaid = Math.max(Number(d.total_paid || 0), sumAmortPaid);
  const totalDiscounts = Math.max(Number(d.total_discounts || 0), sumAmortDiscounts);

  // Fallback para contratos quitados cujo valor pago foi menor que o original (desconto de quitação)

  const { cleanNotes, meta } = unpackNotesWithMeta(d.notes);
  const monthlyAdjustmentRate = Number(meta?.monthly_adjustment_rate || 0);
  const balloons: DebtBalloon[] = Array.isArray(meta?.balloons) ? meta.balloons : [];
  const constructionFees: ConstructionFee[] = Array.isArray(meta?.construction_fees) ? meta.construction_fees : [];

  return {
    id: d.id,
    name: d.name,
    creditorType: d.creditor_type,
    bank: d.bank,
    category: (d.category as any) || 'EMPRESTIMO',
    originalAmount,
    currentBalance,
    totalPaid,
    totalDiscounts,
    monthlyPayment: Number(d.monthly_payment || 0),
    interestRate: d.interest_rate,
    interestNumeric: Number(d.interest_numeric || 0),
    totalInstallments: Number(d.total_installments || 0),
    paidInstallments: Number(d.paid_installments || 0),
    dueDay: Number(d.due_day || 10),
    startDate: d.start_date || '',
    estimatedEndDate: d.estimated_end_date || '',
    status: d.status,
    isThirdPartyResponsibility: d.is_third_party_responsibility,
    thirdPartyDebtorName: d.third_party_debtor_name,
    monthlyAdjustmentRate,
    balloons,
    constructionFees,
    contractId: meta?.contract_id,
    contractName: meta?.contract_name,
    contractPhase: meta?.contract_phase,
    contractDelivery: meta?.contract_delivery,
    rawNotes: cleanNotes,
    amortizations,
  };
}

function getCoveredInstallmentsMap(debt: DebtItem): Map<number, AmortizationRecord> {
  const map = new Map<number, AmortizationRecord>();
  const total = Math.max(1, debt.totalInstallments || 1);
  // Ordena do mais antigo para o mais novo para atribuição consistente
  const chronological = [...(debt.amortizations || [])].reverse();
  let autoFrontCursor = 1;
  let autoBackCursor = total;

  for (const am of chronological) {
    const count = Math.max(0, am.installmentsCovered ?? (am.type === 'REGULAR' ? 1 : am.installmentNumber ? 1 : 0));
    if (am.installmentNumber && am.installmentNumber >= 1 && am.installmentNumber <= total) {
      const steps = Math.max(1, count);
      for (let i = 0; i < steps; i++) {
        const num = am.type === 'EXTRAORDINARY' ? am.installmentNumber - i : am.installmentNumber + i;
        if (num >= 1 && num <= total && !map.has(num)) {
          map.set(num, am);
        }
      }
    } else if (count > 0) {
      for (let i = 0; i < count; i++) {
        if (am.type === 'EXTRAORDINARY') {
          while (autoBackCursor >= 1 && map.has(autoBackCursor)) autoBackCursor--;
          if (autoBackCursor >= 1) {
            map.set(autoBackCursor, am);
            autoBackCursor--;
          }
        } else {
          while (autoFrontCursor <= total && map.has(autoFrontCursor)) autoFrontCursor++;
          if (autoFrontCursor <= total) {
            map.set(autoFrontCursor, am);
            autoFrontCursor++;
          }
        }
      }
    }
  }
  return map;
}

function getNextOpenInstallmentNumber(debt: DebtItem, direction: 'FRONT' | 'BACK'): number {
  const total = Math.max(1, debt.totalInstallments || 1);
  const covered = getCoveredInstallmentsMap(debt);
  if (direction === 'BACK') {
    for (let n = total; n >= 1; n--) {
      if (!covered.has(n)) return n;
    }
    return total;
  }
  for (let n = 1; n <= total; n++) {
    if (!covered.has(n)) return n;
  }
  return 1;
}

export default function DividasPage() {
  const { isConcealed } = usePrivacy();

  const [debts, setDebts] = useState<DebtItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      return debtsService.getCachedDebts().map(mapDbDebtToItem);
    } catch {
      return [];
    }
  });
  const [people, setPeople] = useState<ThirdPartyPerson[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      return thirdPartiesService.getCachedPeople();
    } catch {
      return [];
    }
  });
  const [loading, setLoading] = useState(() => debts.length === 0);

  useEffect(() => {
    let active = true;
    async function loadDebts() {
      try {
        const [dbDebts, dbPeople] = await Promise.all([
          debtsService.fetchDebts(),
          thirdPartiesService.fetchPeople(),
        ]);
        if (!active) return;
        if (dbPeople) setPeople(dbPeople);
        if (dbDebts && dbDebts.length > 0) {
          setDebts(dbDebts.map(mapDbDebtToItem));
        } else {
          setDebts([]);
        }
      } catch (err) {
        console.error('Erro ao carregar dívidas:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadDebts();
    const handleRefresh = () => {
      loadDebts();
    };
    window.addEventListener('kaxxa_refresh_data', handleRefresh);
    return () => {
      active = false;
      window.removeEventListener('kaxxa_refresh_data', handleRefresh);
    };
  }, []);

  const [filterStatus, setFilterStatus] = useState<'ALL' | 'ACTIVE' | 'PAID_OFF' | 'THIRD_PARTY'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'GRID' | 'TABLE'>('GRID');
  const [hoveredPointIdx, setHoveredPointIdx] = useState<number | null>(null);

  // Modais
  const [isNewDebtModalOpen, setIsNewDebtModalOpen] = useState(false);
  const [isContractOpen, setIsContractOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtItem | null>(null);
  const [isAmortizeModalOpen, setIsAmortizeModalOpen] = useState(false);
  const [selectedDebtForAmortize, setSelectedDebtForAmortize] = useState<DebtItem | null>(null);
  const [viewingHistoryDebt, setViewingHistoryDebt] = useState<DebtItem | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<DebtItem | null>(null);

  // Form Nova Dívida / Edição
  const [formName, setFormName] = useState('');
  const [formCreditorType, setFormCreditorType] = useState<'BANK' | 'PERSON'>('BANK');
  const [formCreditorName, setFormCreditorName] = useState('');
  const [formCategory, setFormCategory] = useState<DebtItem['category']>('EMPRESTIMO');
  const [formPaymentPlan, setFormPaymentPlan] = useState<'INSTALLMENTS' | 'FLEXIBLE'>('INSTALLMENTS');
  const [formOriginalAmount, setFormOriginalAmount] = useState('');
  const [formCurrentBalance, setFormCurrentBalance] = useState('');
  const [formMonthlyPayment, setFormMonthlyPayment] = useState('');
  const [formIsZeroInterest, setFormIsZeroInterest] = useState(false);
  const [formInterestRate, setFormInterestRate] = useState('');
  const [formTotalInstallments, setFormTotalInstallments] = useState('');
  const [formPaidInstallments, setFormPaidInstallments] = useState('');
  const [formDueDay, setFormDueDay] = useState('10');
  const [formStartMonth, setFormStartMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [formIsThirdPartyResponsibility, setFormIsThirdPartyResponsibility] = useState(false);
  const [formThirdPartyDebtorName, setFormThirdPartyDebtorName] = useState('');
  const [formMonthlyAdjustmentRate, setFormMonthlyAdjustmentRate] = useState('');
  const [formBalloons, setFormBalloons] = useState<DebtBalloon[]>([]);
  const [newBalloonLabel, setNewBalloonLabel] = useState('');
  const [newBalloonDate, setNewBalloonDate] = useState('');
  const [newBalloonAmount, setNewBalloonAmount] = useState('');

  // Form Pagamento
  const [editingAmortization, setEditingAmortization] = useState<{ debtId: string; amort: AmortizationRecord } | null>(null);
  const [amortizeAmount, setAmortizeAmount] = useState('');
  const [amortizeInterest, setAmortizeInterest] = useState('');
  const [amortizeDiscount, setAmortizeDiscount] = useState('');
  const [amortizeType, setAmortizeType] = useState<'EXTRAORDINARY' | 'REGULAR'>('EXTRAORDINARY');
  const [amortizeInstallmentsCount, setAmortizeInstallmentsCount] = useState('1');
  const [amortizeInstallmentNumber, setAmortizeInstallmentNumber] = useState('');
  const [amortizeDate, setAmortizeDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [amortizeNotes, setAmortizeNotes] = useState('');
  const [historyModalTab, setHistoryModalTab] = useState<'HISTORY' | 'MAP' | 'EXTRAS'>('MAP');
  const [extrasSubTab, setExtrasSubTab] = useState<'BALLOONS' | 'OBRA'>('BALLOONS');
  const [installmentFilter, setInstallmentFilter] = useState<'ALL' | 'OPEN' | 'PAID' | 'ANTICIPATED'>('ALL');
  const [installmentSearch, setInstallmentSearch] = useState('');
  const [mapPageStart, setMapPageStart] = useState(1);
  const [quickBalloonLabel, setQuickBalloonLabel] = useState('');
  const [quickBalloonDate, setQuickBalloonDate] = useState('');
  const [quickBalloonAmount, setQuickBalloonAmount] = useState('');
  const [newFeeMonth, setNewFeeMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [newFeeAmount, setNewFeeAmount] = useState('');
  const [newFeeNotes, setNewFeeNotes] = useState('');

  const formatCurrency = (val: number) => {
    if (isConcealed) return '•••••';
    return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // KPIs
  const activeDebts = useMemo(() => debts.filter(d => d.status === 'ACTIVE'), [debts]);
  const totalOriginal = useMemo(() => debts.reduce((acc, d) => acc + d.originalAmount, 0), [debts]);
  const totalActiveBalance = useMemo(() => activeDebts.reduce((acc, d) => acc + d.currentBalance, 0), [activeDebts]);
  const totalThirdPartyDebt = useMemo(
    () => activeDebts.filter(d => d.isThirdPartyResponsibility).reduce((acc, d) => acc + d.currentBalance, 0),
    [activeDebts]
  );
  const totalMyOwnDebt = Math.max(0, totalActiveBalance - totalThirdPartyDebt);
  const totalPaidSum = useMemo(() => debts.reduce((acc, d) => acc + d.totalPaid, 0), [debts]);
  const totalDiscountsSum = useMemo(() => debts.reduce((acc, d) => acc + d.totalDiscounts, 0), [debts]);
  const totalInterestPaid = useMemo(
    () => debts.reduce((sum, debt) => sum + debt.amortizations.reduce((paid, amort) => paid + Number(amort.interestPaid || 0), 0), 0),
    [debts]
  );
  const totalMonthlyCommitment = useMemo(
    () => activeDebts.filter(d => !isFutureStartDate(d.startDate)).reduce((acc, d) => acc + d.monthlyPayment, 0),
    [activeDebts]
  );
  const overallProgressPct = totalOriginal > 0 ? Math.min(100, ((totalPaidSum + totalDiscountsSum) / totalOriginal) * 100) : 0;

  // Projeção dinâmica real de quitação baseada no saldo e parcela mensal atual
  const projectionInfo = useMemo(() => {
    if (totalActiveBalance <= 0 || totalMonthlyCommitment <= 0) {
      return null;
    }

    const monthsLeft = Math.max(1, Math.min(240, Math.ceil(totalActiveBalance / totalMonthlyCommitment)));
    const now = new Date();
    const steps = 6;
    const points: { label: string; balance: number; isNow: boolean; isZero: boolean }[] = [];

    for (let i = 0; i < steps; i++) {
      const ratio = i / (steps - 1);
      const offsetMonths = Math.round(monthsLeft * ratio);
      const targetDate = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
      const label =
        i === 0
          ? 'Hoje'
          : `${SHORT_MONTHS[targetDate.getMonth()]}/${String(targetDate.getFullYear()).slice(-2)}`;
      const balance = i === steps - 1 ? 0 : Math.max(0, Math.round(totalActiveBalance * (1 - ratio)));
      points.push({
        label,
        balance,
        isNow: i === 0,
        isZero: i === steps - 1,
      });
    }

    const payoffDate = new Date(now.getFullYear(), now.getMonth() + monthsLeft, 1);
    const payoffLabel = `${SHORT_MONTHS[payoffDate.getMonth()]}/${payoffDate.getFullYear()}`;

    return {
      monthsLeft,
      payoffLabel,
      points,
    };
  }, [totalActiveBalance, totalMonthlyCommitment]);

  const svgW = 760;
  const svgH = 110;
  const padX = 28;
  const padY = 18;

  const chartGeometry = useMemo(() => {
    if (!projectionInfo) return null;
    const maxVal = Math.max(totalActiveBalance, 1);
    const pts = projectionInfo.points.map((item, index) => {
      const x = padX + index * ((svgW - padX * 2) / (projectionInfo.points.length - 1));
      const y = svgH - padY - (item.balance / maxVal) * (svgH - padY * 2);
      return { x, y, ...item };
    });
    const linePath = pts.reduce((acc, pt, i) => (i === 0 ? `M ${pt.x},${pt.y}` : `${acc} L ${pt.x},${pt.y}`), '');
    const areaPath = `${linePath} L ${pts[pts.length - 1].x},${svgH - padY} L ${pts[0].x},${svgH - padY} Z`;
    return { pts, linePath, areaPath };
  }, [projectionInfo, totalActiveBalance]);

  const filteredDebts = useMemo(() => {
    return debts.filter(d => {
      // Etapas de contrato aparecem no cartão do contrato (voltam na lista ao buscar).
      if (d.contractId && !searchQuery.trim()) return false;
      if (filterStatus === 'ACTIVE' && d.status !== 'ACTIVE') return false;
      if (filterStatus === 'PAID_OFF' && d.status !== 'PAID_OFF') return false;
      if (filterStatus === 'THIRD_PARTY' && !d.isThirdPartyResponsibility) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (
          d.name.toLowerCase().includes(q) ||
          d.bank.toLowerCase().includes(q) ||
          (d.thirdPartyDebtorName && d.thirdPartyDebtorName.toLowerCase().includes(q))
        );
      }
      return true;
    }).sort((a, b) => {
      const aPaid = a.status === 'PAID_OFF' || a.currentBalance <= 0 ? 1 : 0;
      const bPaid = b.status === 'PAID_OFF' || b.currentBalance <= 0 ? 1 : 0;
      return aPaid - bPaid;
    });
  }, [debts, filterStatus, searchQuery]);

// Contrato com etapas: cada etapa vira uma dívida ligada ao mesmo contrato.
  const handleSaveContract = async (plan: ContractPlan) => {
    const parse = (v: string) => {
      const s = String(v || '').trim();
      return parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) || 0;
    };
    const afterKeysDefault = (() => {
      if (!/^\d{4}-\d{2}$/.test(plan.delivery)) return new Date().toISOString().slice(0, 7) + '-10';
      const [y, m] = plan.delivery.split('-').map(Number);
      const d = new Date(y, m, 10);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-10`;
    })();
    const created: DebtItem[] = [];
    for (const s of plan.stages) {
      const count = Math.max(0, parseInt(s.count, 10) || 0);
      const amount = parse(s.amount);
      if (count <= 0 || amount <= 0) continue;
      const paid = Math.min(count, Math.max(0, parseInt(s.paid, 10) || 0));
      const rate = s.adjust ? parse(s.rate) : 0;
      const first = s.firstDate || (s.phase === 'after' ? afterKeysDefault : new Date().toISOString().slice(0, 10));
      const [fy, fm, fd] = first.split('-').map(Number);
      const end = new Date(fy, fm - 1 + Math.max(0, count - 1), Math.min(28, fd || 10)).toISOString().slice(0, 10);
      const isBank = /financiamento|banco/i.test(s.label);
      const bank = isBank ? 'Banco (financiamento)' : plan.builder.trim() || 'Construtora';
      const notes = packNotesWithMeta('', {
        monthly_adjustment_rate: rate > 0 ? rate : undefined,
        contract_id: plan.id,
        contract_name: plan.name.trim(),
        contract_phase: s.phase,
        contract_delivery: plan.delivery || undefined,
      });
      const row = {
        name: `${plan.name.trim()} · ${s.label.trim() || 'Etapa'}`,
        bank,
        creditor_type: 'BANK' as const,
        category: 'IMOBILIARIO',
        original_amount: Number((count * amount).toFixed(2)),
        current_balance: Number(((count - paid) * amount).toFixed(2)),
        monthly_payment: amount,
        total_paid: Number((paid * amount).toFixed(2)),
        total_discounts: 0,
        total_installments: count,
        paid_installments: paid,
        interest_rate: rate > 0 ? `Reajuste ~${String(rate).replace('.', ',')}% a.m.` : 'Conforme contrato',
        interest_numeric: 0,
        due_day: fd || 10,
        start_date: first,
        estimated_end_date: end,
        status: (paid >= count ? 'PAID_OFF' : 'ACTIVE') as 'ACTIVE' | 'PAID_OFF',
        is_third_party_responsibility: false,
        notes: notes || '',
      };
      let saved: any = null;
      try {
        saved = await debtsService.createDebt(row);
      } catch (err) {
        console.warn('Erro ao salvar etapa do contrato:', err);
      }
      created.push(mapDbDebtToItem({ ...row, id: saved?.id || 'local-' + Date.now() + Math.random(), amortizations: [] }));
    }
    setDebts(prev => [...created, ...prev]);
    setIsContractOpen(false);
    notifyDashboardRefresh();
  };

  const handleOpenNewDebt = () => {
    setEditingDebt(null);
    setFormName('');
    setFormCreditorType('BANK');
    setFormCreditorName('');
    setFormCategory('EMPRESTIMO');
    setFormPaymentPlan('INSTALLMENTS');
    setFormOriginalAmount('');
    setFormCurrentBalance('');
    setFormMonthlyPayment('');
    setFormIsZeroInterest(false);
    setFormInterestRate('');
    setFormTotalInstallments('');
    setFormPaidInstallments('');
    setFormDueDay('10');
    setFormStartMonth(new Date().toISOString().slice(0, 7));
    setFormIsThirdPartyResponsibility(false);
    setFormThirdPartyDebtorName('');
    setFormMonthlyAdjustmentRate('');
    setFormBalloons([]);
    setNewBalloonLabel('');
    setNewBalloonDate('');
    setNewBalloonAmount('');
    setIsNewDebtModalOpen(true);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('novo') === '1') {
      handleOpenNewDebt();
      window.history.replaceState({}, '', window.location.pathname);
    }
    const onQuickCreate = (e: Event) => {
      if ((e as CustomEvent<string>).detail === '/dashboard/dividas') {
        handleOpenNewDebt();
      }
    };
    window.addEventListener('kaxxa_quick_create', onQuickCreate);
    return () => window.removeEventListener('kaxxa_quick_create', onQuickCreate);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleOpenEditDebt = (d: DebtItem) => {
    setEditingDebt(d);
    setFormName(d.name);
    setFormCreditorType(d.creditorType);
    setFormCreditorName(d.bank);
    setFormCategory(d.category);
    setFormPaymentPlan(d.totalInstallments > 0 && d.monthlyPayment > 0 ? 'INSTALLMENTS' : 'FLEXIBLE');
    setFormOriginalAmount(d.originalAmount.toString());
    setFormCurrentBalance(d.currentBalance.toString());
    setFormMonthlyPayment(d.monthlyPayment.toString());
    setFormIsZeroInterest(d.interestNumeric === 0);
    setFormInterestRate(d.interestRate);
    setFormTotalInstallments(d.totalInstallments > 0 ? d.totalInstallments.toString() : '');
    setFormPaidInstallments(d.paidInstallments > 0 ? d.paidInstallments.toString() : '');
    setFormDueDay(d.dueDay.toString());
    setFormStartMonth(d.startDate && /^\d{4}-\d{2}/.test(d.startDate) ? d.startDate.slice(0, 7) : new Date().toISOString().slice(0, 7));
    setFormIsThirdPartyResponsibility(!!d.isThirdPartyResponsibility);
    setFormThirdPartyDebtorName(d.thirdPartyDebtorName || '');
    setFormMonthlyAdjustmentRate(d.monthlyAdjustmentRate ? String(d.monthlyAdjustmentRate) : '');
    setFormBalloons(d.balloons || []);
    setNewBalloonLabel('');
    setNewBalloonDate('');
    setNewBalloonAmount('');
    setIsNewDebtModalOpen(true);
  };

  const saveContractExtras = async (
    debt: DebtItem,
    next: {
      monthlyAdjustmentRate?: number;
      balloons?: DebtBalloon[];
      constructionFees?: ConstructionFee[];
      balanceDelta?: number;
      paidDelta?: number;
    }
  ) => {
    const nextRate = next.monthlyAdjustmentRate ?? debt.monthlyAdjustmentRate ?? 0;
    const nextBalloons = next.balloons ?? debt.balloons ?? [];
    const nextFees = next.constructionFees ?? debt.constructionFees ?? [];
    const nextBalance = Math.max(0, Number((debt.currentBalance + (next.balanceDelta || 0)).toFixed(2)));
    const nextPaid = Math.max(0, Number((debt.totalPaid + (next.paidDelta || 0)).toFixed(2)));
    const nextStatus: 'ACTIVE' | 'PAID_OFF' = nextBalance <= 0 ? 'PAID_OFF' : 'ACTIVE';

    const packedNotes = packNotesWithMeta(debt.rawNotes || '', {
      monthly_adjustment_rate: nextRate > 0 ? nextRate : undefined,
      balloons: nextBalloons.length > 0 ? nextBalloons : undefined,
      construction_fees: nextFees.length > 0 ? nextFees : undefined,
      contract_id: debt.contractId,
      contract_name: debt.contractName,
      contract_phase: debt.contractPhase,
      contract_delivery: debt.contractDelivery,
    });

    setDebts(prev =>
      prev.map(d =>
        d.id === debt.id
          ? {
              ...d,
              monthlyAdjustmentRate: nextRate,
              balloons: nextBalloons,
              constructionFees: nextFees,
              currentBalance: nextBalance,
              totalPaid: nextPaid,
              status: nextStatus,
            }
          : d
      )
    );

    await debtsService
      .updateDebt(debt.id, {
        notes: packedNotes || '',
        current_balance: nextBalance,
        total_paid: nextPaid,
        status: nextStatus,
      })
      .then(() => notifyDashboardRefresh())
      .catch(err => console.error('Erro ao salvar extras do contrato:', err));
  };

  const handleSaveDebt = async () => {
    const due = Math.min(31, Math.max(1, parseInt(formDueDay, 10) || 10));
    const isFlexible = formPaymentPlan === 'FLEXIBLE';

    let monthly = 0;
    let totalInst = 0;
    let paidInst = 0;
    let orig = 0;
    let cur = 0;

    if (isFlexible) {
      orig = parseFloat(formOriginalAmount.replace(',', '.')) || 0;
      if (!formName.trim() || orig <= 0) return;

      if (editingDebt && editingDebt.amortizations.length > 0) {
        const reducedByAmorts = editingDebt.amortizations.reduce(
          (sum, a) => sum + Number(a.amountPaid || 0) + Number(a.discountOrSavedInterest || 0),
          0
        );
        cur = Math.max(0, Number((orig - reducedByAmorts).toFixed(2)));
      } else {
        cur = orig;
      }
    } else {
      monthly = parseFloat(formMonthlyPayment.replace(',', '.')) || 0;
      totalInst = Math.max(1, parseInt(formTotalInstallments, 10) || 1);
      paidInst = Math.min(totalInst, Math.max(0, parseInt(formPaidInstallments, 10) || 0));

      if (!formName.trim() || monthly <= 0) return;

      orig = Number((monthly * totalInst).toFixed(2));
      cur = Number((Math.max(0, totalInst - paidInst) * monthly).toFixed(2));

      if (editingDebt && editingDebt.amortizations.length > 0) {
        const reducedByAmorts = editingDebt.amortizations.reduce(
          (sum, a) => sum + Number(a.amountPaid || 0) + Number(a.discountOrSavedInterest || 0),
          0
        );
        const coveredByAmorts = editingDebt.amortizations.reduce(
          (sum, a) => sum + Math.max(1, Number(a.installmentsCovered ?? 1)),
          0
        );
        const priorPaidCount = Math.max(0, paidInst - coveredByAmorts);
        cur = Math.max(0, Number((orig - reducedByAmorts - priorPaidCount * monthly).toFixed(2)));
      }
    }

    const monthlyAdjRate = Math.max(0, parseFloat(formMonthlyAdjustmentRate.replace(',', '.')) || 0);
    const totalBalloonsAll = formBalloons.reduce((s, b) => s + Number(b.amount || 0), 0);
    const unpaidBalloonsTotal = formBalloons.filter(b => !b.paid).reduce((s, b) => s + Number(b.amount || 0), 0);
    const paidBalloonsTotal = formBalloons.filter(b => b.paid).reduce((s, b) => s + Number(b.amount || 0), 0);

    if (totalBalloonsAll > 0) {
      orig = Number((orig + totalBalloonsAll).toFixed(2));
      cur = Number((cur + unpaidBalloonsTotal).toFixed(2));
    }

    const rateStr = formIsZeroInterest ? 'Sem juros (0%)' : formInterestRate.trim() || '1.5% a.m.';
    const rateNum = formIsZeroInterest ? 0 : parseFloat(formInterestRate.replace(',', '.')) || 1.5;
    const isPaid = cur <= 0 || (!isFlexible && paidInst >= totalInst && unpaidBalloonsTotal <= 0);

    const startDateIso =
      formStartMonth && /^\d{4}-\d{2}$/.test(formStartMonth)
        ? `${formStartMonth}-${String(due).padStart(2, '0')}`
        : new Date().toISOString().split('T')[0];
    const [sy, sm] = startDateIso.split('-').map(Number);
    const estEndDateObj = new Date(sy || new Date().getFullYear(), (sm || 1) - 1 + Math.max(1, totalInst), Math.min(28, due));
    const estimatedEndDateIso = estEndDateObj.toISOString().split('T')[0];

    const existingFees = editingDebt?.constructionFees || [];
    const packedNotes = packNotesWithMeta(editingDebt?.rawNotes || '', {
      monthly_adjustment_rate: monthlyAdjRate > 0 ? monthlyAdjRate : undefined,
      balloons: formBalloons.length > 0 ? formBalloons : undefined,
      construction_fees: existingFees.length > 0 ? existingFees : undefined,
      contract_id: editingDebt?.contractId,
      contract_name: editingDebt?.contractName,
      contract_phase: editingDebt?.contractPhase,
      contract_delivery: editingDebt?.contractDelivery,
    });

    if (editingDebt) {
      debtsService
        .updateDebt(editingDebt.id, {
          name: formName.trim(),
          creditor_type: formCreditorType,
          bank: formCreditorName.trim() || (formCreditorType === 'PERSON' ? 'Pessoa Física' : 'Banco'),
          category: formCategory,
          original_amount: orig,
          current_balance: cur,
          monthly_payment: monthly,
          interest_rate: rateStr,
          interest_numeric: rateNum,
          total_installments: totalInst,
          paid_installments: paidInst,
          due_day: due,
          start_date: startDateIso,
          estimated_end_date: estimatedEndDateIso,
          status: isPaid ? 'PAID_OFF' : 'ACTIVE',
          is_third_party_responsibility: formIsThirdPartyResponsibility,
          third_party_debtor_name: formIsThirdPartyResponsibility ? formThirdPartyDebtorName.trim() : undefined,
          notes: packedNotes || '',
        })
        .then(() => notifyDashboardRefresh())
        .catch(err => console.error('Erro ao atualizar no banco:', err));

      setDebts(prev =>
        prev.map(d => {
          if (d.id !== editingDebt.id) return d;
          return {
            ...d,
            name: formName.trim(),
            creditorType: formCreditorType,
            bank: formCreditorName.trim() || (formCreditorType === 'PERSON' ? 'Pessoa Física' : 'Banco'),
            category: formCategory,
            originalAmount: orig,
            currentBalance: cur,
            monthlyPayment: monthly,
            interestRate: rateStr,
            interestNumeric: rateNum,
            totalInstallments: totalInst,
            paidInstallments: paidInst,
            dueDay: due,
            startDate: startDateIso,
            estimatedEndDate: estimatedEndDateIso,
            status: isPaid ? 'PAID_OFF' : 'ACTIVE',
            isThirdPartyResponsibility: formIsThirdPartyResponsibility,
            thirdPartyDebtorName: formIsThirdPartyResponsibility ? formThirdPartyDebtorName.trim() : undefined,
            monthlyAdjustmentRate: monthlyAdjRate,
            balloons: formBalloons,
          };
        })
      );
    } else {
      let createdId = 'debt-' + Date.now();
      try {
        const created = await debtsService.createDebt({
          name: formName.trim(),
          creditor_type: formCreditorType,
          bank: formCreditorName.trim() || (formCreditorType === 'PERSON' ? 'Pessoa Física' : 'Banco'),
          category: formCategory,
          original_amount: orig,
          current_balance: cur,
          monthly_payment: monthly,
          total_paid: Math.max(0, orig - cur) + paidBalloonsTotal > 0 ? Math.max(0, orig - cur) : 0,
          total_discounts: 0,
          total_installments: totalInst,
          paid_installments: paidInst,
          interest_rate: rateStr,
          interest_numeric: rateNum,
          due_day: due,
          status: isPaid ? 'PAID_OFF' : 'ACTIVE',
          is_third_party_responsibility: formIsThirdPartyResponsibility,
          third_party_debtor_name: formIsThirdPartyResponsibility ? formThirdPartyDebtorName.trim() : undefined,
          notes: packedNotes || '',
          start_date: startDateIso,
          estimated_end_date: estimatedEndDateIso,
        });
        if (created) {
          createdId = created.id;
        }
        notifyDashboardRefresh();
      } catch (err) {
        console.warn('Operando com ID local:', err);
      }

      const newDebt: DebtItem = {
        id: createdId,
        name: formName.trim(),
        creditorType: formCreditorType,
        bank: formCreditorName.trim() || (formCreditorType === 'PERSON' ? 'Pessoa Física' : 'Banco'),
        category: formCategory,
        originalAmount: orig,
        currentBalance: cur,
        totalPaid: orig - cur > 0 ? orig - cur : 0,
        totalDiscounts: 0,
        monthlyPayment: monthly,
        interestRate: rateStr,
        interestNumeric: rateNum,
        totalInstallments: totalInst,
        paidInstallments: paidInst,
        dueDay: due,
        startDate: startDateIso,
        estimatedEndDate: estimatedEndDateIso,
        status: isPaid ? 'PAID_OFF' : 'ACTIVE',
        isThirdPartyResponsibility: formIsThirdPartyResponsibility,
        thirdPartyDebtorName: formIsThirdPartyResponsibility ? formThirdPartyDebtorName.trim() : undefined,
        monthlyAdjustmentRate: monthlyAdjRate,
        balloons: formBalloons,
        constructionFees: [],
        amortizations: [],
      };
      setDebts(prev => [newDebt, ...prev]);
    }

    setIsNewDebtModalOpen(false);
    setEditingDebt(null);
  };

  const brDateToIso = (dateStr: string): string => {
    if (!dateStr) return new Date().toISOString().split('T')[0];
    if (/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return dateStr.slice(0, 10);
    const m = dateStr.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return new Date().toISOString().split('T')[0];
  };

  const openPayModalForDebt = (
    debt: DebtItem,
    options?: { type?: 'REGULAR' | 'EXTRAORDINARY'; installmentNumber?: number }
  ) => {
    const chosenType = options?.type || 'EXTRAORDINARY';
    const suggestedNumber =
      options?.installmentNumber ??
      getNextOpenInstallmentNumber(debt, chosenType === 'EXTRAORDINARY' ? 'BACK' : 'FRONT');

    setEditingAmortization(null);
    setSelectedDebtForAmortize(debt);
    setAmortizeType(chosenType);
    setAmortizeInstallmentNumber(String(suggestedNumber));
    setAmortizeInstallmentsCount('1');
    setAmortizeAmount(chosenType === 'REGULAR' && debt.monthlyPayment > 0 ? expectedInstallmentValue(debt, suggestedNumber).toFixed(2) : '');
    setAmortizeInterest('');
    setAmortizeDiscount('');
    setAmortizeDate(new Date().toISOString().split('T')[0]);
    setAmortizeNotes('');
    setIsAmortizeModalOpen(true);
  };

  const handleOpenEditAmortization = (debt: DebtItem, amort: AmortizationRecord) => {
    setEditingAmortization({ debtId: debt.id, amort });
    setSelectedDebtForAmortize(debt);
    setAmortizeAmount(String(amort.amountPaid));
    setAmortizeInterest(amort.interestPaid > 0 ? String(amort.interestPaid) : '');
    setAmortizeDiscount(amort.discountOrSavedInterest > 0 ? String(amort.discountOrSavedInterest) : '');
    setAmortizeType(amort.type);
    setAmortizeInstallmentsCount(String(amort.installmentsCovered ?? 1));
    setAmortizeInstallmentNumber(amort.installmentNumber ? String(amort.installmentNumber) : '');
    setAmortizeDate(brDateToIso(amort.date));
    setAmortizeNotes(amort.notes || '');
    setIsAmortizeModalOpen(true);
  };

  const handleDeleteAmortization = async (debt: DebtItem, amort: AmortizationRecord) => {
    const oldPaid = Number(amort.amountPaid || 0);
    const oldDisc = Number(amort.discountOrSavedInterest || 0);

    setDebts(prev =>
      prev.map(d => {
        if (d.id !== debt.id) return d;
        const nextPaid = Math.max(0, d.totalPaid - oldPaid);
        const nextDiscounts = Math.max(0, d.totalDiscounts - oldDisc);
        const nextBalance = Math.min(d.originalAmount || d.currentBalance + oldPaid + oldDisc, d.currentBalance + oldPaid + oldDisc);
        const nextPaidInst = amort.type === 'REGULAR' ? Math.max(0, d.paidInstallments - 1) : d.paidInstallments;
        return {
          ...d,
          currentBalance: nextBalance,
          totalPaid: nextPaid,
          totalDiscounts: nextDiscounts,
          paidInstallments: nextPaidInst,
          status: nextBalance <= 0 ? 'PAID_OFF' : 'ACTIVE',
          amortizations: d.amortizations.filter(a => a.id !== amort.id),
        };
      })
    );

    await debtsService.deleteAmortization(debt.id, amort.id);
    notifyDashboardRefresh();
  };

  const handleConfirmAmortization = async () => {
    if (!selectedDebtForAmortize) return;

    const paidVal = parseFloat(amortizeAmount.replace(',', '.')) || 0;
    const interestVal = parseFloat(amortizeInterest.replace(',', '.')) || 0;
    const typedDiscount = parseFloat(amortizeDiscount.replace(',', '.')) || 0;
    // Pagou menos que a(s) parcela(s) cheia(s)? A diferença é desconto/economia e também abate o saldo.
    const coveredCount = Math.max(0, parseInt(amortizeInstallmentsCount || '0', 10) || 0);
    // Valor cheio já com o reajuste (INCC/IPCA) das parcelas cobertas.
    const firstNum = parseInt(amortizeInstallmentNumber || '', 10) || selectedDebtForAmortize.paidInstallments + 1;
    const expectedFull = Array.from({ length: coveredCount }, (_, i) => expectedInstallmentValue(selectedDebtForAmortize, firstNum + i)).reduce((s, v) => s + v, 0);
    const autoDiscount =
      amortizeDiscount.trim() === '' && coveredCount > 0 && expectedFull > paidVal && paidVal > 0
        ? Number((expectedFull - paidVal).toFixed(2))
        : 0;
    const discVal = typedDiscount || autoDiscount;

    if (paidVal <= 0) return;

    const formattedPaymentDate = amortizeDate
      ? new Date(`${amortizeDate}T12:00:00`).toLocaleDateString('pt-BR')
      : new Date().toLocaleDateString('pt-BR');

    const parsedInstNum = parseInt(amortizeInstallmentNumber || '', 10);
    const validInstNum =
      Number.isFinite(parsedInstNum) && parsedInstNum >= 1 ? parsedInstNum : undefined;
    const installmentsPaidCount = Math.max(0, parseInt(amortizeInstallmentsCount || '0', 10) || 0);
    const originalInstVal =
      selectedDebtForAmortize.monthlyPayment > 0
        ? selectedDebtForAmortize.monthlyPayment * Math.max(1, installmentsPaidCount)
        : undefined;

    // MODO EDIÇÃO DE PAGAMENTO EXISTENTE
    if (editingAmortization) {
      const oldAmort = editingAmortization.amort;
      const deltaPaid = paidVal - Number(oldAmort.amountPaid || 0);
      const deltaDisc = discVal - Number(oldAmort.discountOrSavedInterest || 0);
      const deltaTotal = deltaPaid + deltaDisc;
      const nextNotes = amortizeNotes.trim() || oldAmort.notes || (amortizeType === 'EXTRAORDINARY' ? 'Pagamento extra' : 'Parcela do mês');

      setDebts(prev =>
        prev.map(d => {
          if (d.id !== editingAmortization.debtId) return d;
          const nextBalance = Math.max(0, d.currentBalance - deltaTotal);
          return {
            ...d,
            currentBalance: nextBalance,
            totalPaid: Math.max(0, d.totalPaid + deltaPaid),
            totalDiscounts: Math.max(0, d.totalDiscounts + deltaDisc),
            status: nextBalance <= 0 ? 'PAID_OFF' : 'ACTIVE',
            amortizations: d.amortizations.map(a =>
              a.id === oldAmort.id
                ? {
                    ...a,
                    date: formattedPaymentDate,
                    type: amortizeType,
                    amountPaid: paidVal,
                    interestPaid: interestVal,
                    discountOrSavedInterest: discVal,
                    installmentNumber: validInstNum,
                    installmentsCovered: installmentsPaidCount > 0 ? installmentsPaidCount : undefined,
                    originalInstallmentValue: originalInstVal,
                    notes: nextNotes,
                  }
                : a
            ),
          };
        })
      );

      debtsService
        .updateAmortization(editingAmortization.debtId, oldAmort.id, {
          date: formattedPaymentDate,
          amountPaid: paidVal,
          interestPaid: interestVal,
          discountOrSavedInterest: discVal,
          type: amortizeType,
          installmentNumber: validInstNum,
          installmentsCovered: installmentsPaidCount > 0 ? installmentsPaidCount : undefined,
          originalInstallmentValue: originalInstVal,
          notes: nextNotes,
        })
        .then(() => notifyDashboardRefresh())
        .catch(err => console.error('Erro ao editar amortização:', err));

      setIsAmortizeModalOpen(false);
      setSelectedDebtForAmortize(null);
      setEditingAmortization(null);
      setAmortizeAmount('');
      setAmortizeInterest('');
      setAmortizeDiscount('');
      setAmortizeInstallmentsCount('1');
      setAmortizeInstallmentNumber('');
      setAmortizeDate(new Date().toISOString().split('T')[0]);
      setAmortizeNotes('');
      return;
    }

    const totalReduction = paidVal + discVal;
    const newBalance = Math.max(0, selectedDebtForAmortize.currentBalance - totalReduction);
    const isNowPaidOff = newBalance <= 0;

    const instLabel = validInstNum ? `Parcela #${validInstNum}` : `${installmentsPaidCount || 1}x`;
    const defaultNote =
      amortizeType === 'EXTRAORDINARY'
        ? discVal > 0
          ? `Antecipação ${instLabel} com desconto`
          : `Amortização ${instLabel}`
        : `${instLabel} (mensal)`;

    const tempId = 'am-' + Date.now();
    const newAmortRecord: AmortizationRecord = {
      id: tempId,
      date: formattedPaymentDate,
      type: amortizeType,
      amountPaid: paidVal,
      interestPaid: interestVal,
      discountOrSavedInterest: discVal,
      installmentNumber: validInstNum,
      installmentsCovered: installmentsPaidCount > 0 ? installmentsPaidCount : undefined,
      originalInstallmentValue: originalInstVal,
      notes: amortizeNotes.trim() || defaultNote,
    };

    const targetDebtId = selectedDebtForAmortize.id;

    setDebts(prev =>
      prev.map(d => {
        if (d.id !== targetDebtId) return d;
        const nextPaidInst = Math.min(d.totalInstallments, d.paidInstallments + installmentsPaidCount);
        return {
          ...d,
          currentBalance: newBalance,
          totalPaid: d.totalPaid + paidVal,
          totalDiscounts: d.totalDiscounts + discVal,
          paidInstallments: nextPaidInst,
          status: isNowPaidOff ? 'PAID_OFF' : d.status,
          amortizations: [newAmortRecord, ...d.amortizations],
        };
      })
    );

    // Parcela corrigida (INCC/IPCA): o boleto pago vira o novo valor da parcela para as previsões.
    const unitPaid = paidVal / Math.max(1, installmentsPaidCount || 1);
    if (amortizeType === 'REGULAR' && discVal === 0 && unitPaid > selectedDebtForAmortize.monthlyPayment + 0.004) {
      const newMonthly = Number(unitPaid.toFixed(2));
      setDebts(prev => prev.map(d => (d.id === targetDebtId ? { ...d, monthlyPayment: newMonthly } : d)));
      debtsService.updateDebt(targetDebtId, { monthly_payment: newMonthly }).catch(() => {});
    }

    debtsService
      .addAmortization(targetDebtId, {
        date: formattedPaymentDate,
        amountPaid: paidVal,
        interestPaid: interestVal,
        discountOrSavedInterest: discVal,
        type: amortizeType,
        installmentsPaid: installmentsPaidCount,
        installmentNumber: validInstNum,
        originalInstallmentValue: originalInstVal,
        notes: amortizeNotes.trim() || defaultNote,
      })
      .then(saved => {
        if (saved?.id) {
          setDebts(prev =>
            prev.map(d =>
              d.id === targetDebtId
                ? { ...d, amortizations: d.amortizations.map(a => (a.id === tempId ? { ...a, id: saved.id } : a)) }
                : d
            )
          );
        }
        notifyDashboardRefresh();
      })
      .catch(err => console.error('Erro ao salvar amortização:', err));

    setIsAmortizeModalOpen(false);
    setSelectedDebtForAmortize(null);
    setEditingAmortization(null);
    setAmortizeAmount('');
    setAmortizeInterest('');
    setAmortizeDiscount('');
    setAmortizeInstallmentsCount('1');
    setAmortizeDate(new Date().toISOString().split('T')[0]);
    setAmortizeNotes('');
  };

  const handleDeleteDebt = (id: string) => {
    debtsService
      .deleteDebt(id)
      .then(() => notifyDashboardRefresh())
      .catch(err => console.error('Erro ao excluir dívida:', err));
    setDebts(prev => prev.filter(d => d.id !== id));
    setDeleteCandidate(null);
  };

  return (
    <>
      <div className="w-full pb-12 space-y-3.5">
        <PageHero
          title="Dívidas"
          label="Saldo devedor"
          value={`R$ ${formatCurrency(totalActiveBalance)}`}
          sub={`${activeDebts.length} ${activeDebts.length === 1 ? 'dívida ativa' : 'dívidas ativas'} · ${overallProgressPct.toFixed(0)}% quitado no total`}
          actions={[
            { label: 'Nova dívida', icon: Plus, onClick: handleOpenNewDebt },
            { label: 'Imóvel na planta', icon: Building2, onClick: () => setIsContractOpen(true) },
          ]}
          stats={[
            { label: 'Parcelas por mês', value: `R$ ${formatCurrency(totalMonthlyCommitment)}` },
            { label: 'No meu nome, pago por outros', value: `R$ ${formatCurrency(totalThirdPartyDebt)}` },
            { label: 'Já pago', value: `R$ ${formatCurrency(totalPaidSum)}`, tone: 'good' },
            { label: 'Economia com descontos', value: `R$ ${formatCurrency(totalDiscountsSum)}`, tone: 'good' },
          ]}
        />

        {/* =========================================================================
            1. BARRA COMPACTA BASE 01 v3
        ========================================================================= */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <p className="text-xs text-[var(--kaxxa-muted)] tabular-nums">
            <strong className="font-medium text-[var(--kaxxa-ink)]">{activeDebts.length}</strong>{' '}
            {activeDebts.length === 1 ? 'contrato ativo' : 'contratos ativos'} ·{' '}
            <strong className="font-medium text-[var(--kaxxa-ink)]">{overallProgressPct.toFixed(0)}%</strong> do total já quitado
          </p>

          <button
            type="button"
            onClick={handleOpenNewDebt}
            className="inline-flex items-center gap-1.5 px-3.5 h-[32px] rounded-[10px] kaxxa-btn-primary text-xs font-medium self-start sm:self-auto"
          >
            <Plus size={13} strokeWidth={2.2} />
            <span>Nova dívida</span>
          </button>
        </header>

        {/* =========================================================================
            2. FAIXA 1 BASE 01 v3: SALDO DEVEDOR + RÉGUA INTEGRADA DE 4 KPIs
        ========================================================================= */}
        <section className="kaxxa-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-[var(--kaxxa-muted)]">Saldo devedor ativo</span>
                {totalThirdPartyDebt > 0 && (
                  <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-[7px] bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)]">
                    Inclui terceiros
                  </span>
                )}
              </div>

              <div className="mt-2 text-[34px] sm:text-[40px] font-light tracking-[-0.045em] text-[var(--kaxxa-ink)] tabular-nums leading-none">
                <span className="text-[0.46em] text-[var(--kaxxa-muted)] mr-1.5 align-[0.62em] font-normal">R$</span>
                <span>{loading ? '...' : formatCurrency(totalActiveBalance)}</span>
              </div>
            </div>

            <div className="w-full sm:w-56 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] tabular-nums">
                <span className="text-[var(--kaxxa-muted)]">Progresso de quitação</span>
                <strong className="font-medium text-[#10B981]">{overallProgressPct.toFixed(0)}%</strong>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#10B981] transition-all duration-500"
                  style={{ width: `${Math.min(100, overallProgressPct)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-px bg-[var(--kaxxa-border)] border border-[var(--kaxxa-border)] rounded-[13px] overflow-hidden">
            <div className="bg-[var(--kaxxa-surface-muted)] px-3.5 py-2.5 flex flex-col gap-0.5 min-w-0">
              <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Passivo próprio</span>
              <strong className="text-sm font-medium text-[var(--kaxxa-ink)] tabular-nums truncate">
                R$ {formatCurrency(totalMyOwnDebt)}
              </strong>
            </div>

            <div className="bg-[var(--kaxxa-surface-muted)] px-3.5 py-2.5 flex flex-col gap-0.5 min-w-0">
              <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Total já quitado</span>
              <strong className="text-sm font-medium text-[#10B981] tabular-nums truncate">
                R$ {formatCurrency(totalPaidSum)}
              </strong>
            </div>

            <div className="bg-[var(--kaxxa-surface-muted)] px-3.5 py-2.5 flex flex-col gap-0.5 min-w-0">
              <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Parcelas no mês</span>
              <strong className="text-sm font-medium text-[var(--kaxxa-ink)] tabular-nums truncate">
                R$ {formatCurrency(totalMonthlyCommitment)}
              </strong>
            </div>

            <div className="bg-[var(--kaxxa-surface-muted)] px-3.5 py-2.5 flex flex-col gap-0.5 min-w-0">
              <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Economia em antecipações</span>
              <strong className="text-sm font-medium text-[#10B981] tabular-nums truncate">
                R$ {formatCurrency(totalDiscountsSum)}
              </strong>
            </div>
            <div className="bg-[var(--kaxxa-surface-muted)] px-3.5 py-2.5 flex flex-col gap-0.5 min-w-0">
              <span className="text-[10.5px] text-[var(--kaxxa-muted)] truncate">Juros pagos informados</span>
              <strong className="text-sm font-medium text-[var(--kaxxa-ink)] tabular-nums truncate">
                R$ {formatCurrency(totalInterestPaid)}
              </strong>
            </div>
          </div>
        </section>

        {/* =========================================================================
            3. TRAJETÓRIA REAL DE QUITAÇÃO (EXIBIDA QUANDO HÁ PASSIVO ATIVO)
        ========================================================================= */}
        {projectionInfo && chartGeometry && (
          <section className="kaxxa-card kaxxa-reveal p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center shrink-0">
                  <Activity size={15} />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Projeção de quitação do passivo</h2>
                  <p className="text-xs text-[var(--kaxxa-muted)]">
                    Ritmo estimado mantendo parcelas de R$ {formatCurrency(totalMonthlyCommitment)}/mês
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold kaxxa-accent-bg-soft self-start sm:self-auto">
                <ShieldCheck size={13} />
                <span>Quitação prevista: {projectionInfo.payoffLabel}</span>
              </span>
            </div>

            <div className="w-full relative pt-1">
              <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-28 sm:h-32 overflow-visible">
                <defs>
                  <linearGradient id="kaxxaDebtArea" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="kaxxaDebtStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#0F6E4A" />
                    <stop offset="100%" stopColor="#22C55E" />
                  </linearGradient>
                </defs>

                <line
                  x1={padX}
                  y1={padY}
                  x2={svgW - padX}
                  y2={padY}
                  stroke="var(--kaxxa-border)"
                  strokeDasharray="3 4"
                />
                <line
                  x1={padX}
                  y1={svgH / 2}
                  x2={svgW - padX}
                  y2={svgH / 2}
                  stroke="var(--kaxxa-border)"
                  strokeDasharray="3 4"
                />
                <line x1={padX} y1={svgH - padY} x2={svgW - padX} y2={svgH - padY} stroke="var(--kaxxa-border)" />

                <path d={chartGeometry.areaPath} fill="url(#kaxxaDebtArea)" />
                <path
                  d={chartGeometry.linePath}
                  fill="none"
                  stroke="url(#kaxxaDebtStroke)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {chartGeometry.pts.map((pt, idx) => {
                  const isHovered = hoveredPointIdx === idx;
                  return (
                    <g
                      key={pt.label}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredPointIdx(idx)}
                      onMouseLeave={() => setHoveredPointIdx(null)}
                    >
                      <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isHovered ? 6 : pt.isNow || pt.isZero ? 4.5 : 3.5}
                        fill={pt.isZero ? '#22C55E' : 'var(--kaxxa-surface)'}
                        stroke={pt.isZero ? '#0F6E4A' : '#10B981'}
                        strokeWidth={2}
                      />

                      {(isHovered || pt.isNow) && (
                        <g className="pointer-events-none">
                          <rect
                            x={Math.max(6, Math.min(svgW - 118, pt.x - 56))}
                            y={Math.max(0, pt.y - 30)}
                            width="112"
                            height="22"
                            rx="11"
                            fill="var(--kaxxa-dark)"
                          />
                          <text
                            x={Math.max(62, Math.min(svgW - 62, pt.x))}
                            y={Math.max(14, pt.y - 16)}
                            textAnchor="middle"
                            fill="#FFFFFF"
                            fontSize="9.5"
                            fontWeight="600"
                          >
                            R$ {formatCurrency(pt.balance)}
                          </text>
                        </g>
                      )}

                      <text
                        x={pt.x}
                        y={svgH - 2}
                        textAnchor="middle"
                        fill={pt.isNow || pt.isZero ? 'var(--kaxxa-ink)' : 'var(--kaxxa-muted)'}
                        fontSize="10"
                        fontWeight={pt.isNow || pt.isZero ? '600' : '500'}
                      >
                        {pt.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </section>
        )}

        {/* =========================================================================
            4. BARRA DE FILTROS & VISUALIZAÇÃO BASE 01 v3
        ========================================================================= */}
        <section className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-2.5 pt-0.5">
          <div className="kaxxa-v3-seg self-start overflow-x-auto max-w-full">
            {(
              [
                ['ALL', 'Todas'],
                ['ACTIVE', 'Ativas'],
                ['PAID_OFF', 'Quitadas'],
                ['THIRD_PARTY', 'Terceiros'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterStatus(key)}
                className={`kaxxa-v3-seg-btn ${filterStatus === key ? 'kaxxa-v3-seg-btn-active' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-1 md:flex-initial justify-end">
            <div className="relative flex-1 md:w-64">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] pointer-events-none"
              />
              <input
                type="text"
                placeholder="Buscar contrato ou credor..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full h-[32px] rounded-[9px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] pl-8 pr-7 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                  aria-label="Limpar busca"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="kaxxa-pill-bar rounded-full p-1 inline-flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('GRID')}
                className={`p-1.5 rounded-full transition-colors ${
                  viewMode === 'GRID'
                    ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white'
                    : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                }`}
                title="Visualização em cards"
              >
                <LayoutGrid size={14} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('TABLE')}
                className={`p-1.5 rounded-full transition-colors ${
                  viewMode === 'TABLE'
                    ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white'
                    : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                }`}
                title="Visualização em tabela"
              >
                <FileSpreadsheet size={14} />
              </button>
            </div>
          </div>
        </section>

        {/* Contratos com etapas (imóvel na planta): visão do contrato inteiro, etapa por etapa */}
        {(() => {
          const groups = new Map<string, DebtItem[]>();
          debts.forEach(d => {
            if (!d.contractId) return;
            groups.set(d.contractId, [...(groups.get(d.contractId) || []), d]);
          });
          if (groups.size === 0) return null;
          const nowKey = new Date().toISOString().slice(0, 7);
          const nextOf = (d: DebtItem) => {
            if (!d.startDate || d.paidInstallments >= d.totalInstallments) return null;
            const [y, m] = d.startDate.split('-').map(Number);
            const dt = new Date(y, m - 1 + d.paidInstallments, 1);
            return { key: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`, label: `${SHORT_MONTHS[dt.getMonth()]}/${String(dt.getFullYear()).slice(2)}`, value: expectedInstallmentValue(d, d.paidInstallments + 1) };
          };
          return Array.from(groups.entries()).map(([id, list]) => {
            const stages = [...list].sort((a, b) => (a.contractPhase === b.contractPhase ? (a.startDate || '').localeCompare(b.startDate || '') : a.contractPhase === 'before' ? -1 : 1));
            const total = stages.reduce((s, d) => s + d.originalAmount, 0);
            const left = stages.reduce((s, d) => s + d.currentBalance, 0);
            const pct = total > 0 ? Math.round(((total - left) / total) * 100) : 0;
            const upcoming = stages.map(d => ({ d, n: nextOf(d) })).filter(x => x.n).sort((a, b) => a.n!.key.localeCompare(b.n!.key));
            const thisMonth = upcoming.filter(x => x.n!.key <= nowKey).reduce((s, x) => s + x.n!.value, 0);
            const delivery = stages[0].contractDelivery;
            return (
              <section key={id} className="kaxxa-card p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12.5px] text-[var(--kaxxa-muted)] flex items-center gap-1.5"><Building2 size={14} /> Contrato com etapas{delivery ? ` · chaves em ${SHORT_MONTHS[Number(delivery.slice(5)) - 1]}/${delivery.slice(2, 4)}` : ''}</p>
                    <h3 className="text-[18px] font-semibold text-[var(--kaxxa-ink)] truncate">{stages[0].contractName}</h3>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-[12px] text-[var(--kaxxa-muted)]">Falta pagar</p>
                    <p className="text-[20px] font-bold text-[var(--kaxxa-ink)]">{isConcealed ? 'R$ •••' : `R$ ${formatCurrency(left)}`}</p>
                  </div>
                </div>
                <div>
                  <div className="h-2 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--kx-good)' }} /></div>
                  <p className="mt-1.5 text-[12.5px] text-[var(--kaxxa-muted)] tabular-nums">{pct}% pago de {isConcealed ? 'R$ •••' : `R$ ${formatCurrency(total)}`}{thisMonth > 0 ? ` · este mês: R$ ${formatCurrency(thisMonth)}` : upcoming[0] ? ` · próxima em ${upcoming[0].n!.label}` : ''}</p>
                </div>
                <ul className="divide-y divide-[var(--kaxxa-border)] rounded-2xl border border-[var(--kaxxa-border)]">
                  {stages.map(d => {
                    const n = nextOf(d);
                    const done = d.paidInstallments >= d.totalInstallments || d.status === 'PAID_OFF';
                    const future = Boolean(n && n.key > nowKey && d.paidInstallments === 0);
                    return (
                      <li key={d.id}>
                        <button type="button" onClick={() => setViewingHistoryDebt(d)} className="w-full text-left px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-[var(--kaxxa-surface-muted)]/70">
                          <span className="min-w-0">
                            <span className="block text-[14.5px] font-medium text-[var(--kaxxa-ink)] truncate">{d.name.split(' · ').slice(1).join(' · ') || d.name}</span>
                            <span className="block text-[12.5px] text-[var(--kaxxa-muted)] truncate">
                              {d.contractPhase === 'after' ? 'Depois das chaves' : 'Antes das chaves'} · {d.paidInstallments}/{d.totalInstallments} pagas
                              {(d.monthlyAdjustmentRate || 0) > 0 || adjustmentRateOf(d) > 0 ? ' · com reajuste' : ''}
                            </span>
                          </span>
                          <span className="text-right shrink-0 tabular-nums">
                            {done ? (
                              <span className="text-[12.5px] font-semibold" style={{ color: 'var(--kx-good)' }}>✓ Quitada</span>
                            ) : (
                              <>
                                <span className="block text-[14.5px] font-semibold text-[var(--kaxxa-ink)]">{isConcealed ? '•••' : `${(d.monthlyAdjustmentRate || 0) > 0 ? '~' : ''}R$ ${formatCurrency(n?.value || d.monthlyPayment)}`}</span>
                                <span className="block text-[12px] text-[var(--kaxxa-muted)]">{future ? `começa ${n!.label}` : n ? `próxima ${n.label}` : ''}</span>
                              </>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          });
        })()}

        {/* =========================================================================
            5. LISTAGEM DE DÍVIDAS (CARDS OU TABELA KAXXA)
        ========================================================================= */}
        {filteredDebts.length === 0 && debts.some(d => d.contractId) ? null : filteredDebts.length === 0 ? (
          <div className="kaxxa-card p-10 sm:p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center mx-auto">
              <CheckCircle2 size={22} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[var(--kaxxa-ink)]">
                {debts.length === 0
                  ? 'Nenhuma dívida ou empréstimo cadastrado'
                  : 'Nenhum contrato encontrado para este filtro'}
              </h3>
              <p className="text-xs text-[var(--kaxxa-muted)] mt-1 max-w-sm mx-auto">
                {debts.length === 0
                  ? 'Suas finanças estão livres de pendências registradas. Cadastre financiamentos ou empréstimos quando precisar acompanhá-los.'
                  : 'Tente alterar os filtros selecionados ou limpar a busca.'}
              </p>
            </div>
            {debts.length === 0 && (
              <button
                type="button"
                onClick={handleOpenNewDebt}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold kaxxa-btn-primary shadow-sm"
              >
                <Plus size={14} />
                <span>Cadastrar dívida ou empréstimo</span>
              </button>
            )}
          </div>
        ) : viewMode === 'GRID' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredDebts.map(debt => {
              const isPaidOff = debt.status === 'PAID_OFF' || debt.currentBalance <= 0;
              const isPerson = debt.creditorType === 'PERSON';
              const isFlexible = !debt.totalInstallments || debt.totalInstallments <= 0;
              const settledAmount = Math.max(0, debt.originalAmount - debt.currentBalance);
              const progress = isPaidOff
                ? 100
                : debt.originalAmount > 0
                  ? Math.min(100, Math.max(0, (settledAmount / debt.originalAmount) * 100))
                  : 0;

              const balloonsCount = (debt.balloons || []).length;
              const constructionFeesTotal = (debt.constructionFees || []).reduce((s, f) => s + Number(f.amount || 0), 0);

              return (
                <div
                  key={debt.id}
                  onClick={() => setViewingHistoryDebt(debt)}
                  className={`kaxxa-card kaxxa-card-interactive p-4 flex flex-col justify-between gap-2.5 cursor-pointer min-w-0 group ${
                    isPaidOff ? 'opacity-55 hover:opacity-100 saturate-50 hover:saturate-100' : ''
                  }`}
                >
                  <div className="space-y-2.5 min-w-0">
                    {/* Linha 1: Logo + Nome + Status */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isPerson ? (
                          (() => {
                            const matched = people.find(
                              p => p.name.trim().toLowerCase() === (debt.bank || '').trim().toLowerCase()
                            );
                            const initials = (debt.bank || 'PF')
                              .split(' ')
                              .map(w => w[0])
                              .filter(Boolean)
                              .slice(0, 2)
                              .join('')
                              .toUpperCase();
                            return matched?.avatar_url ? (
                              <div className="w-8 h-8 rounded-full overflow-hidden ring-1 ring-[var(--kaxxa-border-strong)] shrink-0">
                                <img
                                  src={matched.avatar_url}
                                  alt={debt.bank}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            ) : (
                              <div className="w-8 h-8 rounded-full kaxxa-accent-bg-soft flex items-center justify-center text-[11px] font-medium shrink-0">
                                {initials || <User size={14} />}
                              </div>
                            );
                          })()
                        ) : (
                          <BankLogo name={debt.bank} size="sm" />
                        )}
                        <div className="min-w-0">
                          <h3 className="text-[13.5px] font-semibold text-[var(--kaxxa-ink)] group-hover:text-[var(--kaxxa-accent)] transition-colors truncate leading-tight">
                            {debt.name}
                          </h3>
                          <p className="text-[11px] text-[var(--kaxxa-muted)] truncate">
                            {debt.bank} · {isFlexible ? 'Livre' : `${debt.paidInstallments}/${debt.totalInstallments}x`}
                            {!isFlexible && ` · R$ ${formatCurrency(debt.paidInstallments < debt.totalInstallments ? expectedInstallmentValue(debt, debt.paidInstallments + 1) : debt.monthlyPayment)}`}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 tabular-nums ${
                          isPaidOff
                            ? 'kaxxa-accent-bg-soft'
                            : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]'
                        }`}
                      >
                        {isPaidOff && <CheckCheck size={10} />}
                        <span>{isPaidOff ? 'Quitada' : `${progress.toFixed(0)}%`}</span>
                      </span>
                    </div>

                    {/* Badges compactos (somente se existirem) */}
                    {(isFutureStartDate(debt.startDate) || debt.isThirdPartyResponsibility || (debt.monthlyAdjustmentRate || 0) > 0 || balloonsCount > 0 || constructionFeesTotal > 0) && (
                      <div className="flex flex-wrap gap-1">
                        {isFutureStartDate(debt.startDate) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#10B981]/12 text-[#10B981] text-[10px] font-semibold">
                            <Clock size={9} />
                            Inicia {formatStartMonthLabel(debt.startDate)}
                          </span>
                        )}
                        {debt.isThirdPartyResponsibility && (() => {
                          const matchedTp = people.find(
                            p =>
                              p.name.trim().toLowerCase() ===
                              (debt.thirdPartyDebtorName || '').trim().toLowerCase()
                          );
                          return (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] font-medium">
                              {matchedTp?.avatar_url && (
                                <img
                                  src={matchedTp.avatar_url}
                                  alt={debt.thirdPartyDebtorName || 'Terceiro'}
                                  className="w-3.5 h-3.5 rounded-full object-cover"
                                />
                              )}
                              <span>{debt.thirdPartyDebtorName || 'Terceiro'}</span>
                            </span>
                          );
                        })()}
                        {(debt.monthlyAdjustmentRate || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] text-[10px] tabular-nums">
                            ~{debt.monthlyAdjustmentRate}%/mês
                          </span>
                        )}
                        {balloonsCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] text-[10px]">
                            +{balloonsCount} interc.
                          </span>
                        )}
                        {constructionFeesTotal > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] text-[10px] tabular-nums">
                            Obra R$ {formatCurrency(constructionFeesTotal)}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Linha 2: Saldo + Barra fina */}
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <span
                          className={`text-lg font-semibold tracking-[-0.02em] ${
                            isPaidOff ? 'kaxxa-accent-text' : 'text-[var(--kaxxa-ink)]'
                          }`}
                        >
                          R$ {formatCurrency(debt.currentBalance)}
                        </span>
                        <span className="text-[10.5px] text-[var(--kaxxa-muted)]">
                          de R$ {formatCurrency(debt.originalAmount)}
                        </span>
                      </div>
                      <div className="w-full h-1 rounded-full bg-[var(--kaxxa-surface-muted)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#10B981]"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>

                    {/* Linha 3: Pago e Descontos inline */}
                    <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums text-[var(--kaxxa-muted)]">
                      <span>
                        Pago: <strong className="text-[var(--kaxxa-ink)] font-semibold">R$ {formatCurrency(debt.totalPaid)}</strong>
                      </span>
                      <span>
                        Desc.:{' '}
                        <strong className={debt.totalDiscounts > 0 ? 'kaxxa-accent-text font-semibold' : 'font-medium'}>
                          R$ {formatCurrency(debt.totalDiscounts)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Rodapé ultra-compacto */}
                  <div className="pt-2 border-t border-[var(--kaxxa-border)] flex items-center justify-between gap-2">
                    {!isPaidOff ? (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          openPayModalForDebt(debt);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full kaxxa-btn-primary text-[11px] font-semibold"
                      >
                        <Zap size={11} />
                        <span>Pagar</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold kaxxa-accent-text">
                        <CheckCheck size={12} />
                        <span>Quitado</span>
                      </span>
                    )}

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          handleOpenEditDebt(debt);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)]"
                        title="Editar dívida"
                      >
                        <Pencil size={11} />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          setDeleteCandidate(debt);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10"
                        title="Excluir dívida"
                      >
                        <Trash2 size={11} />
                        <span>Excluir</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* MODO TABELA */
          <div className="kaxxa-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] text-[11px] font-semibold text-[var(--kaxxa-muted)]">
                    <th className="py-3.5 px-5">Contrato / Credor</th>
                    <th className="py-3.5 px-4">Categoria</th>
                    <th className="py-3.5 px-4">Juros</th>
                    <th className="py-3.5 px-4">Parcelas</th>
                    <th className="py-3.5 px-4 text-right">Saldo restante</th>
                    <th className="py-3.5 px-4 text-right">Total pago</th>
                    <th className="py-3.5 px-4 text-center">Status</th>
                    <th className="py-3.5 px-5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--kaxxa-border)]">
                  {filteredDebts.map(debt => {
                    const isPaidOff = debt.status === 'PAID_OFF';
                    const isPerson = debt.creditorType === 'PERSON';

                    return (
                      <tr
                        key={debt.id}
                        onClick={() => setViewingHistoryDebt(debt)}
                        className="hover:bg-[var(--kaxxa-surface-muted)] transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3">
                            {isPerson ? (
                              (() => {
                                const matched = people.find(
                                  p => p.name.trim().toLowerCase() === (debt.bank || '').trim().toLowerCase()
                                );
                                const initials = (debt.bank || 'PF')
                                  .split(' ')
                                  .map(w => w[0])
                                  .filter(Boolean)
                                  .slice(0, 2)
                                  .join('')
                                  .toUpperCase();
                                return matched?.avatar_url ? (
                                  <div className="w-8 h-8 rounded-full overflow-hidden ring-1 ring-[var(--kaxxa-border-strong)] shrink-0">
                                    <img
                                      src={matched.avatar_url}
                                      alt={debt.bank}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                ) : (
                                  <div className="w-8 h-8 rounded-full kaxxa-accent-bg-soft flex items-center justify-center text-[11px] font-medium shrink-0">
                                    {initials || <User size={13} />}
                                  </div>
                                );
                              })()
                            ) : (
                              <BankLogo name={debt.bank} size="xs" />
                            )}
                            <div>
                              <p className="font-semibold text-[var(--kaxxa-ink)]">{debt.name}</p>
                              <p className="text-[11px] text-[var(--kaxxa-muted)]">{debt.bank}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-[var(--kaxxa-ink)]">
                          {CATEGORY_MAP[debt.category]?.label || debt.category}
                        </td>
                        <td className="py-3.5 px-4 text-[var(--kaxxa-muted)]">{debt.interestRate}</td>
                        <td className="py-3.5 px-4 text-[var(--kaxxa-muted)] tabular-nums">
                          {debt.totalInstallments > 0 ? `${debt.paidInstallments}/${debt.totalInstallments}` : 'Livre'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                          R$ {formatCurrency(debt.currentBalance)}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums">
                          <span className="text-[var(--kaxxa-ink)] block">R$ {formatCurrency(debt.totalPaid)}</span>
                          {debt.totalDiscounts > 0 && (
                            <span className="text-[10.5px] font-semibold kaxxa-accent-text block">
                              -R$ {formatCurrency(debt.totalDiscounts)} desc.
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold ${
                              isPaidOff
                                ? 'kaxxa-accent-bg-soft'
                                : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]'
                            }`}
                          >
                            {isPaidOff ? 'Quitada' : 'Ativa'}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right" onClick={e => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1.5">
                            {!isPaidOff && (
                              <button
                                type="button"
                                onClick={() => {
                                  openPayModalForDebt(debt);
                                }}
                                className="px-3 py-1 rounded-full kaxxa-btn-primary text-[11px] font-semibold"
                              >
                                Pagar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenEditDebt(debt)}
                              className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
                              title="Editar"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteCandidate(debt)}
                              className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                              title="Excluir"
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
          </div>
        )}
      </div>

      {/* =========================================================================
          MODAL 1: CADASTRAR OU EDITAR DÍVIDA (PADRÃO KAXXA)
      ========================================================================= */}
      {isContractOpen && <ContractPlanSheet onClose={() => setIsContractOpen(false)} onSave={handleSaveContract} />}

      {isNewDebtModalOpen && (
        <DebtModalShell
          title={editingDebt ? 'Editar contrato' : 'Nova dívida ou empréstimo'}
          subtitle="Preencha os detalhes do contrato para acompanhar a quitação"
          icon={<Landmark size={17} />}
          maxWidth="max-w-lg"
          onClose={() => {
            setIsNewDebtModalOpen(false);
            setEditingDebt(null);
          }}
          footer={
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setIsNewDebtModalOpen(false);
                  setEditingDebt(null);
                }}
                className="px-4 py-2.5 rounded-full text-xs font-semibold text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveDebt}
                className="px-5 py-2.5 rounded-full text-xs font-semibold kaxxa-btn-primary shadow-sm"
              >
                {editingDebt ? 'Salvar alterações' : 'Cadastrar dívida'}
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            {/* Tipo de Credor */}
            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-2">Origem do credor</label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                <button
                  type="button"
                  onClick={() => {
                    setFormCreditorType('BANK');
                    setFormIsZeroInterest(false);
                  }}
                  className={`py-2 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                    formCreditorType === 'BANK'
                      ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                      : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                  }`}
                >
                  <Landmark size={13} />
                  <span>Banco / Financeira</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormCreditorType('PERSON');
                    setFormIsZeroInterest(true);
                  }}
                  className={`py-2 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                    formCreditorType === 'PERSON'
                      ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                      : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                  }`}
                >
                  <User size={13} />
                  <span>Pessoa física</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Título / Motivo</label>
              <input
                type="text"
                placeholder="Ex: Financiamento imóvel, Empréstimo reforma..."
                value={formName}
                onChange={e => setFormName(e.target.value)}
                className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] transition-colors"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                  {formCreditorType === 'PERSON' ? 'Pessoa (cadastrada no Kaxxa)' : 'Banco ou instituição'}
                </label>
                <div className="flex items-center gap-2">
                  {formCreditorType === 'PERSON' && (() => {
                    const matched = people.find(
                      p => p.name.trim().toLowerCase() === formCreditorName.trim().toLowerCase()
                    );
                    return (
                      <label
                        className="w-10 h-10 rounded-full overflow-hidden bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border-strong)] flex items-center justify-center shrink-0 cursor-pointer hover:border-[var(--kaxxa-accent)] transition-colors"
                        title="Clique para adicionar/alterar foto desta pessoa"
                      >
                        {matched?.avatar_url ? (
                          <img
                            src={matched.avatar_url}
                            alt={matched.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User size={15} className="text-[var(--kaxxa-muted)]" />
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async e => {
                            const file = e.target.files?.[0];
                            if (!file || !formCreditorName.trim()) return;
                            try {
                              const compressed = await compressAvatarImage(file);
                              if (matched) {
                                await thirdPartiesService.updatePerson(matched.id, {
                                  avatar_url: compressed,
                                });
                                setPeople(prev =>
                                  prev.map(p =>
                                    p.id === matched.id ? { ...p, avatar_url: compressed } : p
                                  )
                                );
                              } else {
                                const created = await thirdPartiesService.createPerson(
                                  formCreditorName.trim(),
                                  { avatar_url: compressed }
                                );
                                if (created) setPeople(prev => [...prev, created]);
                              }
                            } catch {}
                          }}
                        />
                      </label>
                    );
                  })()}
                  <input
                    type="text"
                    placeholder={formCreditorType === 'PERSON' ? 'Ex: Lucas Ferreira...' : 'Ex: Caixa, Santander...'}
                    value={formCreditorName}
                    onChange={e => setFormCreditorName(e.target.value)}
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)] transition-colors"
                  />
                </div>

                {formCreditorType === 'PERSON' && people.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {people.map(p => {
                      const active =
                        formCreditorName.trim().toLowerCase() === p.name.trim().toLowerCase();
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setFormCreditorName(p.name)}
                          className={`inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full text-[11px] border transition-all ${
                            active
                              ? 'border-[var(--kaxxa-accent)] kaxxa-accent-bg-soft font-medium'
                              : 'border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)]'
                          }`}
                        >
                          {p.avatar_url ? (
                            <img
                              src={p.avatar_url}
                              alt={p.name}
                              className="w-4 h-4 rounded-full object-cover"
                            />
                          ) : (
                            <span className="w-4 h-4 rounded-full bg-[var(--kaxxa-border-strong)] flex items-center justify-center text-[9px] font-medium">
                              {p.name.slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <span className="truncate max-w-[100px]">{p.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Categoria</label>
                <select
                  value={formCategory}
                  onChange={e => setFormCategory(e.target.value as any)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)] transition-colors"
                >
                  <option value="EMPRESTIMO">Empréstimo pessoal</option>
                  <option value="IMOBILIARIO">Financiamento imobiliário</option>
                  <option value="VEICULO">Financiamento veicular</option>
                  <option value="CONSIGNADO">Crédito consignado</option>
                  <option value="RENEGOCIACAO">Renegociação</option>
                  <option value="OUTROS">Outros passivos</option>
                </select>
              </div>
            </div>

            {/* Forma de pagamento: Parcelado fixo vs Sem parcelas (livre) */}
            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Forma de pagamento</label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
                <button
                  type="button"
                  onClick={() => setFormPaymentPlan('INSTALLMENTS')}
                  className={`py-1.5 px-3 rounded-full text-xs font-semibold transition-all ${
                    formPaymentPlan === 'INSTALLMENTS'
                      ? 'bg-[var(--kaxxa-dark)] dark:bg-[#0F6E4A] text-white shadow-xs'
                      : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                  }`}
                >
                  Parcelado (fixo)
                </button>
                <button
                  type="button"
                  onClick={() => setFormPaymentPlan('FLEXIBLE')}
                  className={`py-1.5 px-3 rounded-full text-xs font-semibold transition-all ${
                    formPaymentPlan === 'FLEXIBLE'
                      ? 'bg-[var(--kaxxa-dark)] dark:bg-[#0F6E4A] text-white shadow-xs'
                      : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                  }`}
                >
                  Sem parcelas (livre)
                </button>
              </div>
            </div>

            {formPaymentPlan === 'FLEXIBLE' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Valor da dívida (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0,00"
                    value={formOriginalAmount}
                    onChange={e => setFormOriginalAmount(e.target.value)}
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[#0F6E4A] px-3.5 py-2.5 text-sm font-semibold text-[var(--kaxxa-ink)] focus:outline-none"
                  />
                </div>
                <div className="rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 flex items-center text-[11px] text-[var(--kaxxa-muted)] leading-snug">
                  Sem parcelas fixas: você abate qualquer valor quando quiser e o saldo atualiza automaticamente.
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Parcela (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0,00"
                      value={formMonthlyPayment}
                      onChange={e => setFormMonthlyPayment(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-accent)] px-3.5 py-2.5 text-sm font-semibold text-[var(--kaxxa-ink)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Total parc.</label>
                    <input
                      type="number"
                      min="1"
                      placeholder="60"
                      value={formTotalInstallments}
                      onChange={e => setFormTotalInstallments(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Já pagas</label>
                    <input
                      type="number"
                      min="0"
                      placeholder="0"
                      value={formPaidInstallments}
                      onChange={e => setFormPaidInstallments(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">Vencimento</label>
                    <input
                      type="number"
                      min="1"
                      max="31"
                      placeholder="10"
                      value={formDueDay}
                      onChange={e => setFormDueDay(e.target.value)}
                      className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                    />
                  </div>
                </div>

                {/* Resumo calculado automaticamente pelo Kaxxa */}
                {(() => {
                  const m = parseFloat(formMonthlyPayment.replace(',', '.')) || 0;
                  const t = Math.max(1, parseInt(formTotalInstallments, 10) || 1);
                  const p = Math.min(t, Math.max(0, parseInt(formPaidInstallments, 10) || 0));
                  if (m <= 0) return null;
                  const totalContract = m * t;
                  const remainingVal = Math.max(0, t - p) * m;
                  return (
                    <div className="rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-3 flex items-center justify-between gap-4 text-xs tabular-nums">
                      <div>
                        <span className="text-[var(--kaxxa-muted)] block text-[11px]">Total do contrato</span>
                        <span className="font-semibold text-[var(--kaxxa-ink)]">R$ {formatCurrency(totalContract)}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[var(--kaxxa-muted)] block text-[11px]">Saldo restante ({t - p}x)</span>
                        <span className="font-semibold kaxxa-accent-text">R$ {formatCurrency(remainingVal)}</span>
                      </div>
                    </div>
                  );
                })()}
              </>
            )}

            {/* Mês de início dos pagamentos (útil para Caixa / Pós-chaves em 2029) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                  Início dos pagamentos (mês/ano)
                </label>
                <input
                  type="month"
                  value={formStartMonth}
                  onChange={e => setFormStartMonth(e.target.value)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3.5 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                />
              </div>
              <p className="text-[11px] text-[var(--kaxxa-muted)] leading-snug sm:pt-5">
                Se iniciar no futuro (ex.: 2029 para Caixa ou pós-chaves), não soma no seu compromisso mensal atual até chegar a data.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[var(--kaxxa-muted)]">Taxa de juros</label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs text-[var(--kaxxa-muted)]">
                  <input
                    type="checkbox"
                    checked={formIsZeroInterest}
                    onChange={e => setFormIsZeroInterest(e.target.checked)}
                    className="rounded accent-[#0F6E4A]"
                  />
                  <span>Sem juros (0%)</span>
                </label>
              </div>
              {!formIsZeroInterest && (
                <input
                  type="text"
                  placeholder="Ex: 1.5% a.m. ou 9.4% a.a."
                  value={formInterestRate}
                  onChange={e => setFormInterestRate(e.target.value)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                />
              )}
            </div>

            {/* Extras Construtora / Imóvel: Reajuste mensal (INCC) + Intercaladas / Balões */}
            <div className="p-3.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-[var(--kaxxa-ink)] block">
                    Reajuste mensal (INCC / IGP-M) e Intercaladas
                  </span>
                  <span className="text-[10.5px] text-[var(--kaxxa-muted)]">
                    Opcional — ideal para construtora, balões ou financiamento imobiliário
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--kaxxa-muted)] mb-1">
                  Reajuste mensal estimado (% a.m. — ex: 0,25 para INCC)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0,00 (sem reajuste mensal)"
                  value={formMonthlyAdjustmentRate}
                  onChange={e => setFormMonthlyAdjustmentRate(e.target.value)}
                  className="w-full rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A] tabular-nums"
                />
              </div>

              <div className="space-y-2">
                <span className="text-[11px] font-medium text-[var(--kaxxa-muted)] block">
                  Parcelas intercaladas / Balões / Chaves ({formBalloons.length})
                </span>

                {formBalloons.length > 0 && (
                  <div className="space-y-1.5">
                    {formBalloons.map(b => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] text-xs"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-semibold text-[var(--kaxxa-ink)]">{b.label}</span>
                          {b.dueDate && <span className="text-[var(--kaxxa-muted)]"> · {b.dueDate}</span>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-semibold kaxxa-accent-text tabular-nums">
                            R$ {formatCurrency(b.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setFormBalloons(prev => prev.filter(item => item.id !== b.id))}
                            className="text-[var(--kaxxa-muted)] hover:text-rose-500"
                            title="Remover intercalada"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  <input
                    type="text"
                    placeholder="Ex: Intercalada #1"
                    value={newBalloonLabel}
                    onChange={e => setNewBalloonLabel(e.target.value)}
                    className="rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] px-2.5 py-1.5 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A]"
                  />
                  <input
                    type="month"
                    value={newBalloonDate}
                    onChange={e => setNewBalloonDate(e.target.value)}
                    className="rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] px-2.5 py-1.5 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A]"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.01"
                      placeholder="R$ 7000"
                      value={newBalloonAmount}
                      onChange={e => setNewBalloonAmount(e.target.value)}
                      className="w-full rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] px-2.5 py-1.5 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A] tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const amt = parseFloat(newBalloonAmount.replace(',', '.')) || 0;
                        if (amt <= 0) return;
                        setFormBalloons(prev => [
                          ...prev,
                          {
                            id: 'bal-' + Date.now(),
                            label: newBalloonLabel.trim() || `Intercalada #${prev.length + 1}`,
                            dueDate: newBalloonDate || '',
                            amount: amt,
                            paid: false,
                          },
                        ]);
                        setNewBalloonLabel('');
                        setNewBalloonDate('');
                        setNewBalloonAmount('');
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-[#0F6E4A] text-white text-xs font-semibold shrink-0 hover:bg-[#047857]"
                      title="Adicionar intercalada"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] space-y-2.5">
              <label className="flex items-center gap-2.5 cursor-pointer text-xs text-[var(--kaxxa-ink)] font-medium">
                <input
                  type="checkbox"
                  checked={formIsThirdPartyResponsibility}
                  onChange={e => setFormIsThirdPartyResponsibility(e.target.checked)}
                  className="rounded accent-[#0F6E4A]"
                />
                <span>Está no meu nome, mas é paga por outra pessoa</span>
              </label>
              {formIsThirdPartyResponsibility && (
                <div className="space-y-2">
                  <input
                    type="text"
                    placeholder="Nome do responsável real (ex: Irmão, Sócio...)"
                    value={formThirdPartyDebtorName}
                    onChange={e => setFormThirdPartyDebtorName(e.target.value)}
                    className="w-full rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                  />
                  {people.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {people.map(p => {
                        const active =
                          formThirdPartyDebtorName.trim().toLowerCase() ===
                          p.name.trim().toLowerCase();
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setFormThirdPartyDebtorName(p.name)}
                            className={`inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full text-[11px] border transition-all ${
                              active
                                ? 'border-[var(--kaxxa-accent)] kaxxa-accent-bg-soft font-medium'
                                : 'border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface)] text-[var(--kaxxa-ink)] hover:border-[var(--kaxxa-accent)]'
                            }`}
                          >
                            {p.avatar_url ? (
                              <img
                                src={p.avatar_url}
                                alt={p.name}
                                className="w-4 h-4 rounded-full object-cover"
                              />
                            ) : (
                              <span className="w-4 h-4 rounded-full bg-[var(--kaxxa-border-strong)] flex items-center justify-center text-[9px] font-medium">
                                {p.name.slice(0, 1).toUpperCase()}
                              </span>
                            )}
                            <span className="truncate max-w-[100px]">{p.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </DebtModalShell>
      )}

      {/* =========================================================================
          MODAL 2: REGISTRAR PAGAMENTO / AMORTIZAÇÃO
      ========================================================================= */}
      {isAmortizeModalOpen && selectedDebtForAmortize && (
        <DebtModalShell
          title={editingAmortization ? 'Editar pagamento' : 'Registrar pagamento'}
          subtitle={selectedDebtForAmortize.name}
          icon={editingAmortization ? <Pencil size={16} /> : <Zap size={17} />}
          maxWidth="max-w-md"
          onClose={() => {
            setIsAmortizeModalOpen(false);
            setSelectedDebtForAmortize(null);
            setEditingAmortization(null);
          }}
          footer={
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setIsAmortizeModalOpen(false);
                  setEditingAmortization(null);
                }}
                className="px-4 py-2.5 rounded-full text-xs font-semibold text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmAmortization}
                className="px-5 py-2.5 rounded-full text-xs font-semibold kaxxa-btn-primary shadow-sm"
              >
                {editingAmortization ? 'Salvar alterações' : 'Confirmar pagamento'}
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] flex items-center justify-between text-xs">
              <span className="text-[var(--kaxxa-muted)] font-medium">Saldo restante atual</span>
              <span className="text-sm font-semibold text-[var(--kaxxa-ink)] tabular-nums">
                R$ {formatCurrency(selectedDebtForAmortize.currentBalance)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]">
              <button
                type="button"
                onClick={() => {
                  setAmortizeType('EXTRAORDINARY');
                  if (!editingAmortization) {
                    setAmortizeInstallmentNumber(String(getNextOpenInstallmentNumber(selectedDebtForAmortize, 'BACK')));
                    setAmortizeInstallmentsCount('1');
                  }
                }}
                className={`py-2 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  amortizeType === 'EXTRAORDINARY'
                    ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                    : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                }`}
              >
                <Sparkles size={13} />
                <span>Antecipar (trás p/ frente)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAmortizeType('REGULAR');
                  if (!editingAmortization) {
                    setAmortizeInstallmentNumber(String(getNextOpenInstallmentNumber(selectedDebtForAmortize, 'FRONT')));
                    setAmortizeInstallmentsCount('1');
                    if (selectedDebtForAmortize.monthlyPayment > 0) {
                      setAmortizeAmount(selectedDebtForAmortize.monthlyPayment.toFixed(2));
                    }
                    setAmortizeDiscount('');
                  }
                }}
                className={`py-2 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  amortizeType === 'REGULAR'
                    ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white shadow-xs'
                    : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                }`}
              >
                <Clock size={13} />
                <span>Parcela do mês</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                  Nº da parcela (de 1 a {selectedDebtForAmortize.totalInstallments})
                </label>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, selectedDebtForAmortize.totalInstallments)}
                  placeholder={amortizeType === 'EXTRAORDINARY' ? `Ex: ${selectedDebtForAmortize.totalInstallments}` : 'Ex: 1'}
                  value={amortizeInstallmentNumber}
                  onChange={e => setAmortizeInstallmentNumber(e.target.value)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm font-semibold text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)] tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                  Parcelas quitadas
                </label>
                <input
                  type="number"
                  min={0}
                  max={Math.max(1, selectedDebtForAmortize.totalInstallments - selectedDebtForAmortize.paidInstallments)}
                  value={amortizeInstallmentsCount}
                  onChange={e => setAmortizeInstallmentsCount(e.target.value)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)] tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                  Valor efetivamente pago (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0,00"
                  value={amortizeAmount}
                  onChange={e => setAmortizeAmount(e.target.value)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-accent)] px-4 py-2.5 text-sm font-semibold kaxxa-accent-text focus:outline-none"
                />
                {amortizeType === 'REGULAR' && adjustmentRateOf(selectedDebtForAmortize) > 0 && (
                  <p className="mt-1.5 text-[12px] leading-snug text-[var(--kaxxa-muted)]">
                    Parcela com reajuste (~{(adjustmentRateOf(selectedDebtForAmortize) * 100).toFixed(2).replace('.', ',')}% ao mês). Digite o valor do boleto: ele passa a ser a base das próximas parcelas.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                  Data do pagamento
                </label>
                <input
                  type="date"
                  value={amortizeDate}
                  onChange={e => setAmortizeDate(e.target.value)}
                  className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                Juros desta parcela (R$ · opcional)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="Consulte o demonstrativo do credor"
                value={amortizeInterest}
                onChange={e => setAmortizeInterest(e.target.value)}
                className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)] tabular-nums"
              />
              <p className="text-[10.5px] text-[var(--kaxxa-muted)] mt-1.5">
                Informe o valor discriminado no boleto/extrato; o Kaxxa não estima juros pagos.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                Desconto / Juros abatidos (R$)
              </label>
              <input
                type="number"
                step="0.01"
                placeholder="0,00 (opcional)"
                value={amortizeDiscount}
                onChange={e => setAmortizeDiscount(e.target.value)}
                className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
              />
            </div>

            {(() => {
              const paidNum = parseFloat(amortizeAmount.replace(',', '.')) || 0;
              const discNum = parseFloat(amortizeDiscount.replace(',', '.')) || 0;
              const instCountNum = Math.max(1, parseInt(amortizeInstallmentsCount || '1', 10) || 1);
              const expectedFull = selectedDebtForAmortize.monthlyPayment * instCountNum;
              const suggestedDiscount = expectedFull > paidNum && paidNum > 0 ? Number((expectedFull - paidNum).toFixed(2)) : 0;
              const autoApplied = amortizeDiscount.trim() === "" && suggestedDiscount > 0 && (parseInt(amortizeInstallmentsCount || "0", 10) || 0) > 0;
              const effDisc = autoApplied ? suggestedDiscount : discNum;
              const economyPct = expectedFull > 0 && effDisc > 0 ? (effDisc / expectedFull) * 100 : 0;
              return (
                <div className="space-y-1.5">
                  {suggestedDiscount > 0 && !autoApplied && Math.abs(discNum - suggestedDiscount) > 0.01 && (
                    <button
                      type="button"
                      onClick={() => setAmortizeDiscount(suggestedDiscount.toFixed(2))}
                      className="w-full px-3.5 py-2 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold text-left flex items-center justify-between gap-2 transition-colors"
                    >
                      <span>
                        Parcela original R$ {formatCurrency(expectedFull)} · aplicar desconto
                      </span>
                      <span className="tabular-nums shrink-0">+ R$ {formatCurrency(suggestedDiscount)}</span>
                    </button>
                  )}
                  {effDisc > 0 && paidNum > 0 && (
                    <div className="px-3.5 py-2 rounded-xl bg-[var(--kaxxa-surface-muted)] border border-emerald-500/30 text-[11px] text-[var(--kaxxa-ink)] flex items-center justify-between gap-2">
                      <span>
                        {amortizeInstallmentNumber ? `Parcela #${amortizeInstallmentNumber} · ` : ''}
                        Abate <strong>R$ {formatCurrency(paidNum + effDisc)}</strong> do saldo{autoApplied ? " · desconto calculado" : ""}
                      </span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                        {economyPct > 0 ? `${economyPct.toFixed(1)}% economia` : `Economia R$ ${formatCurrency(effDisc)}`}
                      </span>
                    </div>
                  )}
                  <p className="text-[11px] text-[var(--kaxxa-muted)]">
                    Ex.: parcela #420 de R$ 1.655 antecipada por R$ 500 → informe <strong>500</strong> em pago e clique para aplicar <strong>R$ 1.155</strong> de desconto.
                  </p>
                </div>
              );
            })()}

            <div>
              <label className="block text-xs font-medium text-[var(--kaxxa-muted)] mb-1.5">
                Observação / Origem (opcional)
              </label>
              <input
                type="text"
                placeholder="Ex: FGTS, 13º salário, PIX direto..."
                value={amortizeNotes}
                onChange={e => setAmortizeNotes(e.target.value)}
                className="w-full rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-4 py-2.5 text-sm text-[var(--kaxxa-ink)] focus:outline-none focus:border-[var(--kaxxa-accent)]"
              />
            </div>
          </div>
        </DebtModalShell>
      )}

      {/* =========================================================================
          MODAL 3: CONTROLE COMPLETO DE PARCELAS & HISTÓRICO DE PAGAMENTOS
      ========================================================================= */}
      {viewingHistoryDebt && (() => {
        const activeHistoryDebt = debts.find(d => d.id === viewingHistoryDebt.id) || viewingHistoryDebt;
        const isFlexibleDebt = !activeHistoryDebt.totalInstallments || activeHistoryDebt.totalInstallments <= 0;
        const totalInst = Math.max(1, activeHistoryDebt.totalInstallments || 1);
        const coveredMap = getCoveredInstallmentsMap(activeHistoryDebt);
        const effectiveTab = isFlexibleDebt && historyModalTab === 'MAP' ? 'HISTORY' : historyModalTab;

        const paidPct =
          activeHistoryDebt.originalAmount > 0
            ? Math.min(100, (activeHistoryDebt.totalPaid / activeHistoryDebt.originalAmount) * 100)
            : 0;
        const discPct =
          activeHistoryDebt.originalAmount > 0
            ? Math.min(100 - paidPct, (activeHistoryDebt.totalDiscounts / activeHistoryDebt.originalAmount) * 100)
            : 0;
        const totalSettledPct =
          activeHistoryDebt.status === 'PAID_OFF' || activeHistoryDebt.currentBalance <= 0
            ? 100
            : Math.min(100, paidPct + discPct);
        const recordedInterestPaid = activeHistoryDebt.amortizations.reduce(
          (sum, amort) => sum + Number(amort.interestPaid || 0),
          0
        );

        const allNumbers = Array.from({ length: totalInst }, (_, idx) => idx + 1);
        const searchQ = installmentSearch.trim().toLowerCase();
        const filteredNumbers = allNumbers.filter(num => {
          const rec = coveredMap.get(num);
          if (installmentFilter === 'OPEN' && rec) return false;
          if (installmentFilter === 'PAID' && !rec) return false;
          if (installmentFilter === 'ANTICIPATED' && !(rec && rec.type === 'EXTRAORDINARY')) return false;
          if (searchQ) {
            const numStr = `#${num}`;
            const monthStr = activeHistoryDebt.startDate
              ? getInstallmentMonthLabel(activeHistoryDebt.startDate, num).toLowerCase()
              : '';
            const paidStr = rec ? String(rec.amountPaid) : '';
            const noteStr = (rec?.notes || '').toLowerCase();
            return (
              numStr.includes(searchQ) ||
              String(num) === searchQ ||
              monthStr.includes(searchQ) ||
              paidStr.includes(searchQ) ||
              noteStr.includes(searchQ)
            );
          }
          return true;
        });

        const pageSize = 50;
        const totalPages = Math.max(1, Math.ceil(filteredNumbers.length / pageSize));
        const safePageIdx = Math.max(0, Math.min(Math.floor((mapPageStart - 1) / pageSize), totalPages - 1));
        const visibleInstallmentNumbers = filteredNumbers.slice(safePageIdx * pageSize, (safePageIdx + 1) * pageSize);

        return (
        <DebtModalShell
          title={activeHistoryDebt.name}
          subtitle={`${activeHistoryDebt.bank} · ${CATEGORY_MAP[activeHistoryDebt.category]?.label || activeHistoryDebt.category}${
            isFlexibleDebt
              ? ' · Pagamento livre'
              : ` · ${totalInst}x de R$ ${formatCurrency(activeHistoryDebt.monthlyPayment)}`
          }${isFutureStartDate(activeHistoryDebt.startDate) ? ` · Inicia ${formatStartMonthLabel(activeHistoryDebt.startDate)}` : ''}`}
          icon={<FileSpreadsheet size={16} />}
          maxWidth="max-w-3xl"
          onClose={() => {
            setViewingHistoryDebt(null);
            setHistoryModalTab('MAP');
            setInstallmentFilter('ALL');
            setMapPageStart(1);
          }}
          headerAction={
            activeHistoryDebt.status === 'ACTIVE' ? (
              <button
                type="button"
                onClick={() => openPayModalForDebt(activeHistoryDebt, { type: 'EXTRAORDINARY' })}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full kaxxa-btn-primary text-xs font-semibold"
              >
                <Zap size={12} />
                <span>Pagar / Antecipar</span>
              </button>
            ) : null
          }
          footer={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setViewingHistoryDebt(null);
                    handleOpenEditDebt(activeHistoryDebt);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] hover:opacity-85 transition-opacity"
                >
                  <Pencil size={12} />
                  <span>Editar contrato</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewingHistoryDebt(null);
                    setDeleteCandidate(activeHistoryDebt);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
                >
                  <Trash2 size={12} />
                  <span>Excluir</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setViewingHistoryDebt(null);
                  setHistoryModalTab('MAP');
                  setInstallmentFilter('ALL');
                  setMapPageStart(1);
                }}
                className="px-4 py-1.5 rounded-full text-xs font-semibold bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] hover:opacity-85 transition-opacity"
              >
                Fechar
              </button>
            </div>
          }
        >
          <div className="space-y-3.5">
            {/* Resumo Analítico Compacto */}
            <div className="rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] p-4 space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <span className="text-[11px] text-[var(--kaxxa-muted)] block">Saldo restante</span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold tracking-tight text-[var(--kaxxa-ink)] tabular-nums">
                      R$ {formatCurrency(activeHistoryDebt.currentBalance)}
                    </span>
                    <span className="text-xs text-[var(--kaxxa-muted)] tabular-nums">
                      de R$ {formatCurrency(activeHistoryDebt.originalAmount)}
                    </span>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#0F6E4A]/15 text-[#0F6E4A] dark:text-[#34D399] tabular-nums">
                  {totalSettledPct.toFixed(1)}% quitado
                </span>
              </div>

              {/* Barra de progresso dupla (Pago + Descontos) */}
              <div className="w-full h-2 rounded-full bg-[var(--kaxxa-surface)] overflow-hidden flex">
                <div
                  className="h-full bg-[#0F6E4A] transition-all duration-500"
                  style={{ width: `${paidPct}%` }}
                  title={`Pago: R$ ${formatCurrency(activeHistoryDebt.totalPaid)}`}
                />
                <div
                  className="h-full bg-[#34D399] transition-all duration-500"
                  style={{ width: `${discPct}%` }}
                  title={`Descontos: R$ ${formatCurrency(activeHistoryDebt.totalDiscounts)}`}
                />
              </div>

              {/* 4 métricas inline limpas */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1 text-xs tabular-nums">
                <div>
                  <span className="text-[10.5px] text-[var(--kaxxa-muted)] flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#0F6E4A]" /> Já pago
                  </span>
                  <span className="font-semibold text-[var(--kaxxa-ink)] block mt-0.5">
                    R$ {formatCurrency(activeHistoryDebt.totalPaid)}
                  </span>
                </div>
                <div>
                  <span className="text-[10.5px] text-[var(--kaxxa-muted)] flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#34D399]" /> Economia
                  </span>
                  <span className="font-semibold kaxxa-accent-text block mt-0.5">
                    R$ {formatCurrency(activeHistoryDebt.totalDiscounts)}
                  </span>
                </div>
                <div>
                  <span className="text-[10.5px] text-[var(--kaxxa-muted)] block">Juros informados</span>
                  <span className="font-semibold text-[var(--kaxxa-ink)] block mt-0.5">
                    R$ {formatCurrency(recordedInterestPaid)}
                  </span>
                </div>
                <div>
                  <span className="text-[10.5px] text-[var(--kaxxa-muted)] block">Parcelas</span>
                  <span className="font-semibold text-[var(--kaxxa-ink)] block mt-0.5">
                    {isFlexibleDebt
                      ? 'Livre'
                      : `${activeHistoryDebt.paidInstallments}/${totalInst} (${Math.max(0, totalInst - activeHistoryDebt.paidInstallments)} rest.)`}
                  </span>
                </div>
                <div>
                  <span className="text-[10.5px] text-[var(--kaxxa-muted)] block">Vencimento / Juros</span>
                  <span className="font-semibold text-[var(--kaxxa-ink)] block mt-0.5 truncate">
                    Dia {activeHistoryDebt.dueDay} · {activeHistoryDebt.interestRate}
                  </span>
                </div>
              </div>
              <p className="text-[10.5px] text-[var(--kaxxa-muted)]">
                Juros mostram apenas valores informados nos pagamentos; registros antigos sem discriminaÃ§Ã£o nÃ£o sÃ£o estimados.
              </p>
            </div>

            {/* Abas Compactas */}
            <div className={`grid ${isFlexibleDebt ? 'grid-cols-2' : 'grid-cols-3'} gap-1 p-1 rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)]`}>
              {!isFlexibleDebt && (
                <button
                  type="button"
                  onClick={() => setHistoryModalTab('MAP')}
                  className={`py-1.5 px-2.5 rounded-full text-[11.5px] font-semibold transition-all truncate ${
                    effectiveTab === 'MAP'
                      ? 'bg-[#0D1613] dark:bg-[#0F6E4A] text-white shadow-xs'
                      : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                  }`}
                >
                  Parcelas ({totalInst}x)
                </button>
              )}
              <button
                type="button"
                onClick={() => setHistoryModalTab('HISTORY')}
                className={`py-1.5 px-2.5 rounded-full text-[11.5px] font-semibold transition-all truncate ${
                  effectiveTab === 'HISTORY'
                    ? 'bg-[#0D1613] dark:bg-[#0F6E4A] text-white shadow-xs'
                    : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                }`}
              >
                Histórico ({activeHistoryDebt.amortizations.length})
              </button>
              <button
                type="button"
                onClick={() => setHistoryModalTab('EXTRAS')}
                className={`py-1.5 px-2.5 rounded-full text-[11.5px] font-semibold transition-all truncate ${
                  effectiveTab === 'EXTRAS'
                    ? 'bg-[#0D1613] dark:bg-[#0F6E4A] text-white shadow-xs'
                    : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                }`}
              >
                Intercaladas / Obra ({(activeHistoryDebt.balloons || []).length + (activeHistoryDebt.constructionFees || []).length})
              </button>
            </div>

            {effectiveTab === 'EXTRAS' ? (
              <div className="space-y-3">
                {/* Sub-seletor claro: Intercaladas vs Evolução de Obra */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExtrasSubTab('BALLOONS')}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                      extrasSubTab === 'BALLOONS'
                        ? 'bg-[#0F6E4A] text-white'
                        : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    Intercaladas / Balões ({(activeHistoryDebt.balloons || []).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtrasSubTab('OBRA')}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                      extrasSubTab === 'OBRA'
                        ? 'bg-[#0F6E4A] text-white'
                        : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                    }`}
                  >
                    Evolução de Obra ({(activeHistoryDebt.constructionFees || []).length})
                  </button>
                </div>

                {extrasSubTab === 'BALLOONS' ? (
                  <div className="space-y-3">
                    {/* Resumo rápido de Intercaladas */}
                    {(() => {
                      const list = activeHistoryDebt.balloons || [];
                      const paidSum = list.filter(b => b.paid).reduce((s, b) => s + Number(b.amount || 0), 0);
                      const openSum = list.filter(b => !b.paid).reduce((s, b) => s + Number(b.amount || 0), 0);
                      return (
                        <div className="flex items-center justify-between text-xs px-1 tabular-nums">
                          <span className="text-[var(--kaxxa-muted)]">
                            Pagas: <strong className="kaxxa-accent-text">R$ {formatCurrency(paidSum)}</strong>
                          </span>
                          <span className="text-[var(--kaxxa-muted)]">
                            Pendentes: <strong className="text-[var(--kaxxa-ink)]">R$ {formatCurrency(openSum)}</strong>
                          </span>
                        </div>
                      );
                    })()}

                    {/* Adicionar intercalada direto aqui */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      <input
                        type="text"
                        placeholder="Ex: Intercalada #1 ou Chaves"
                        value={quickBalloonLabel}
                        onChange={e => setQuickBalloonLabel(e.target.value)}
                        className="rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A]"
                      />
                      <input
                        type="month"
                        value={quickBalloonDate}
                        onChange={e => setQuickBalloonDate(e.target.value)}
                        className="rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A]"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Valor (R$)"
                          value={quickBalloonAmount}
                          onChange={e => setQuickBalloonAmount(e.target.value)}
                          className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)] focus:outline-none focus:border-[#0F6E4A] tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const amt = parseFloat(quickBalloonAmount.replace(',', '.')) || 0;
                            if (amt <= 0) return;
                            const nextBalloons: DebtBalloon[] = [
                              ...(activeHistoryDebt.balloons || []),
                              {
                                id: 'bal-' + Date.now(),
                                label: quickBalloonLabel.trim() || `Intercalada #${(activeHistoryDebt.balloons || []).length + 1}`,
                                dueDate: quickBalloonDate || '',
                                amount: amt,
                                paid: false,
                              },
                            ];
                            saveContractExtras(activeHistoryDebt, {
                              balloons: nextBalloons,
                              balanceDelta: amt,
                            });
                            setQuickBalloonLabel('');
                            setQuickBalloonDate('');
                            setQuickBalloonAmount('');
                          }}
                          className="px-3 py-2 rounded-xl bg-[#0F6E4A] text-white text-xs font-semibold shrink-0 hover:bg-[#047857]"
                        >
                          Adicionar
                        </button>
                      </div>
                    </div>

                    {/* Lista limpa de intercaladas */}
                    {(activeHistoryDebt.balloons || []).length === 0 ? (
                      <p className="text-xs text-[var(--kaxxa-muted)] py-4 text-center">
                        Nenhuma intercalada cadastrada ainda (ex.: R$ 7.000 em Dez/2026).
                      </p>
                    ) : (
                      <div className="divide-y divide-[var(--kaxxa-border)] border-t border-[var(--kaxxa-border)] max-h-52 overflow-y-auto custom-scrollbar">
                        {(activeHistoryDebt.balloons || []).map(b => (
                          <div key={b.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                            <div className="min-w-0">
                              <span className={`font-semibold ${b.paid ? 'line-through text-[var(--kaxxa-muted)]' : 'text-[var(--kaxxa-ink)]'}`}>
                                {b.label}
                              </span>
                              {b.dueDate && (
                                <span className="text-[11px] text-[var(--kaxxa-muted)] ml-1.5">· {b.dueDate}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0 tabular-nums">
                              <span className="font-semibold text-[var(--kaxxa-ink)]">R$ {formatCurrency(b.amount)}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextPaidState = !b.paid;
                                  const nextBalloons = (activeHistoryDebt.balloons || []).map(item =>
                                    item.id === b.id
                                      ? { ...item, paid: nextPaidState, paidDate: nextPaidState ? new Date().toISOString().split('T')[0] : undefined }
                                      : item
                                  );
                                  saveContractExtras(activeHistoryDebt, {
                                    balloons: nextBalloons,
                                    balanceDelta: nextPaidState ? -b.amount : b.amount,
                                    paidDelta: nextPaidState ? b.amount : -b.amount,
                                  });
                                }}
                                className={`px-2.5 py-1 rounded-full text-[10.5px] font-semibold transition-colors ${
                                  b.paid
                                    ? 'bg-[#0F6E4A]/15 text-[#0F6E4A] dark:text-[#34D399]'
                                    : 'kaxxa-btn-primary'
                                }`}
                              >
                                {b.paid ? '✓ Paga' : 'Pagar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextBalloons = (activeHistoryDebt.balloons || []).filter(item => item.id !== b.id);
                                  saveContractExtras(activeHistoryDebt, {
                                    balloons: nextBalloons,
                                    balanceDelta: b.paid ? 0 : -b.amount,
                                  });
                                }}
                                className="text-[var(--kaxxa-muted)] hover:text-rose-500 p-1"
                                title="Remover intercalada"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Resumo rápido de Evolução de Obra */}
                    <div className="flex items-center justify-between text-xs px-1 tabular-nums">
                      <span className="text-[var(--kaxxa-muted)]">
                        Juros mensais pagos durante a obra (não altera saldo das parcelas)
                      </span>
                      <span className="font-semibold kaxxa-accent-text shrink-0 ml-2">
                        Total: R${' '}
                        {formatCurrency(
                          (activeHistoryDebt.constructionFees || []).reduce((s, f) => s + Number(f.amount || 0), 0)
                        )}
                      </span>
                    </div>

                    {/* Lançar evolução de obra */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      <input
                        type="month"
                        value={newFeeMonth}
                        onChange={e => setNewFeeMonth(e.target.value)}
                        className="rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)]"
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Valor do mês (R$)"
                        value={newFeeAmount}
                        onChange={e => setNewFeeAmount(e.target.value)}
                        className="rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)] tabular-nums"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="Obs (ex: 65% obra)"
                          value={newFeeNotes}
                          onChange={e => setNewFeeNotes(e.target.value)}
                          className="w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] px-3 py-2 text-xs text-[var(--kaxxa-ink)]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const amt = parseFloat(newFeeAmount.replace(',', '.')) || 0;
                            if (amt <= 0) return;
                            const nextFees: ConstructionFee[] = [
                              {
                                id: 'fee-' + Date.now(),
                                month: newFeeMonth || new Date().toISOString().slice(0, 7),
                                amount: amt,
                                notes: newFeeNotes.trim() || undefined,
                              },
                              ...(activeHistoryDebt.constructionFees || []),
                            ];
                            saveContractExtras(activeHistoryDebt, { constructionFees: nextFees });
                            setNewFeeAmount('');
                            setNewFeeNotes('');
                          }}
                          className="px-3 py-2 rounded-xl bg-[#0F6E4A] text-white text-xs font-semibold shrink-0 hover:bg-[#047857]"
                        >
                          Lançar
                        </button>
                      </div>
                    </div>

                    {/* Lista compacta de Evolução de Obra */}
                    {(activeHistoryDebt.constructionFees || []).length === 0 ? (
                      <p className="text-xs text-[var(--kaxxa-muted)] py-4 text-center">
                        Nenhum pagamento de evolução de obra lançado ainda.
                      </p>
                    ) : (
                      <div className="divide-y divide-[var(--kaxxa-border)] border-t border-[var(--kaxxa-border)] max-h-52 overflow-y-auto custom-scrollbar">
                        {(activeHistoryDebt.constructionFees || []).map(fee => (
                          <div key={fee.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                            <div className="min-w-0 truncate">
                              <span className="font-semibold text-[var(--kaxxa-ink)]">{fee.month}</span>
                              {fee.notes && <span className="text-[var(--kaxxa-muted)]"> · {fee.notes}</span>}
                            </div>
                            <div className="flex items-center gap-2 shrink-0 tabular-nums">
                              <span className="font-semibold text-[var(--kaxxa-ink)]">
                                R$ {formatCurrency(fee.amount)}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextFees = (activeHistoryDebt.constructionFees || []).filter(f => f.id !== fee.id);
                                  saveContractExtras(activeHistoryDebt, { constructionFees: nextFees });
                                }}
                                className="text-[var(--kaxxa-muted)] hover:text-rose-500 p-1"
                                title="Remover"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : effectiveTab === 'MAP' ? (
              <div className="space-y-2.5">
                {/* Busca instantânea + Filtros rápidos + Paginação */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[160px] max-w-[240px]">
                    <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] pointer-events-none" />
                    <input
                      type="text"
                      value={installmentSearch}
                      onChange={e => {
                        setInstallmentSearch(e.target.value);
                        setMapPageStart(1);
                      }}
                      placeholder="Buscar #parcela ou mês (ex: 60, Jan/29)..."
                      className="w-full rounded-full bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] pl-7 pr-6 py-1 text-[11px] text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[#10B981]"
                    />
                    {installmentSearch && (
                      <button
                        type="button"
                        onClick={() => setInstallmentSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        ['ALL', 'Todas'],
                        ['OPEN', 'Em aberto'],
                        ['PAID', 'Pagas'],
                        ['ANTICIPATED', 'Antecipadas'],
                      ] as const
                    ).map(([key, lbl]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setInstallmentFilter(key);
                          setMapPageStart(1);
                        }}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                          installmentFilter === key
                            ? 'bg-[#0F6E4A] text-white'
                            : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  {totalPages > 1 && (
                    <div className="flex items-center gap-1 text-[10.5px] tabular-nums">
                      <button
                        type="button"
                        disabled={safePageIdx === 0}
                        onClick={() => setMapPageStart(Math.max(1, (safePageIdx - 1) * pageSize + 1))}
                        className="px-2 py-1 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] disabled:opacity-40"
                      >
                        ←
                      </button>
                      <span className="px-1.5 text-[var(--kaxxa-muted)]">
                        {safePageIdx + 1}/{totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safePageIdx >= totalPages - 1}
                        onClick={() => setMapPageStart((safePageIdx + 1) * pageSize + 1)}
                        className="px-2 py-1 rounded-full bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)] disabled:opacity-40"
                      >
                        →
                      </button>
                      <button
                        type="button"
                        onClick={() => setMapPageStart((totalPages - 1) * pageSize + 1)}
                        className="px-2.5 py-1 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-500/20"
                      >
                        Últimas
                      </button>
                    </div>
                  )}
                </div>

                {/* Tabela Analítica Compacta por Parcela */}
                <div className="rounded-2xl border border-[var(--kaxxa-border)] overflow-hidden">
                  <div className="max-h-[300px] overflow-y-auto custom-scrollbar">
                    <table className="w-full text-left border-collapse text-xs tabular-nums">
                      <thead className="sticky top-0 z-10 bg-[var(--kaxxa-surface-muted)] border-b border-[var(--kaxxa-border)] text-[10.5px] font-semibold text-[var(--kaxxa-muted)]">
                        <tr>
                          <th className="py-2 px-3">Parc.</th>
                          <th className="py-2 px-2">Mês</th>
                          <th className="py-2 px-2 text-right">Previsto</th>
                          <th className="py-2 px-2 text-right">Pago</th>
                          <th className="py-2 px-2 text-right">Economia</th>
                          <th className="py-2 px-2 text-right">Juros</th>
                          <th className="py-2 px-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--kaxxa-border)]">
                        {visibleInstallmentNumbers.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-xs text-[var(--kaxxa-muted)]">
                              Nenhuma parcela neste filtro.
                            </td>
                          </tr>
                        ) : (
                          visibleInstallmentNumbers.map(num => {
                            const rec = coveredMap.get(num);
                            const isDiscounted = Boolean(rec && rec.discountOrSavedInterest > 0);
                            const unitPaid = rec ? rec.amountPaid / Math.max(1, rec.installmentsCovered || 1) : 0;
                            const unitDisc = rec ? rec.discountOrSavedInterest / Math.max(1, rec.installmentsCovered || 1) : 0;
                            const unitInterest = rec ? rec.interestPaid / Math.max(1, rec.installmentsCovered || 1) : 0;
                            const pctSaved =
                              unitPaid + unitDisc > 0 && unitDisc > 0
                                ? Math.round((unitDisc / (unitPaid + unitDisc)) * 100)
                                : 0;
                            const adj = adjustmentRateOf(activeHistoryDebt);
                            const expectedVal = expectedInstallmentValue(activeHistoryDebt, num);

                            return (
                              <tr
                                key={num}
                                onClick={() => {
                                  if (rec) {
                                    handleOpenEditAmortization(activeHistoryDebt, rec);
                                  } else {
                                    const isBackHalf = num > Math.ceil(totalInst / 2);
                                    openPayModalForDebt(activeHistoryDebt, {
                                      type: isBackHalf ? 'EXTRAORDINARY' : 'REGULAR',
                                      installmentNumber: num,
                                    });
                                  }
                                }}
                                className={`cursor-pointer transition-colors hover:bg-[var(--kaxxa-surface-muted)] ${
                                  isDiscounted ? 'bg-emerald-500/5' : ''
                                }`}
                              >
                                <td className="py-2 px-3 font-bold text-[var(--kaxxa-ink)] whitespace-nowrap">
                                  #{num}
                                </td>
                                <td className="py-2 px-2 text-[var(--kaxxa-muted)] whitespace-nowrap">
                                  {activeHistoryDebt.startDate ? getInstallmentMonthLabel(activeHistoryDebt.startDate, num) : '—'}
                                </td>
                                <td className="py-2 px-2 text-right text-[var(--kaxxa-muted)] whitespace-nowrap">
                                  {expectedVal > 0 ? `${adj > 0 ? '~' : ''}R$ ${formatCurrency(expectedVal)}` : '—'}
                                </td>
                                <td className="py-2 px-2 text-right font-semibold text-[var(--kaxxa-ink)] whitespace-nowrap">
                                  {rec ? `R$ ${formatCurrency(unitPaid)}` : '—'}
                                </td>
                                <td className="py-2 px-2 text-right whitespace-nowrap">
                                  {isDiscounted ? (
                                    <span className="font-semibold kaxxa-accent-text">
                                      -R$ {formatCurrency(unitDisc)} ({pctSaved}%)
                                    </span>
                                  ) : (
                                    <span className="text-[var(--kaxxa-muted)]">—</span>
                                  )}
                                </td>
                                <td className="py-2 px-2 text-right text-[var(--kaxxa-muted)] whitespace-nowrap">
                                  {unitInterest > 0 ? `R$ ${formatCurrency(unitInterest)}` : '—'}
                                </td>
                                <td className="py-2 px-3 text-right whitespace-nowrap">
                                  {isDiscounted ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                                      Antecipada
                                    </span>
                                  ) : rec ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold kaxxa-accent-bg-soft">
                                      Paga
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-ink)] hover:border-[#0F6E4A]">
                                      Pagar
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : activeHistoryDebt.amortizations.length === 0 ? (
              <div className="text-center py-10 rounded-2xl border border-dashed border-[var(--kaxxa-border)]">
                <FileSpreadsheet size={24} className="mx-auto text-[var(--kaxxa-muted)] mb-2" />
                <p className="text-sm font-semibold text-[var(--kaxxa-ink)]">Nenhum pagamento registrado</p>
                <p className="text-xs text-[var(--kaxxa-muted)] mt-1">
                  Registre parcelas mensais ou antecipe as últimas parcelas com desconto no Mapa de Parcelas.
                </p>
              </div>
            ) : (
              /* Histórico compacto em extrato vertical (zero scroll horizontal) */
              <div className="divide-y divide-[var(--kaxxa-border)] border-t border-[var(--kaxxa-border)] max-h-[300px] overflow-y-auto custom-scrollbar">
                {activeHistoryDebt.amortizations.map((am, index) => {
                  const baseVal = am.amountPaid + am.discountOrSavedInterest;
                  const pctDisc =
                    baseVal > 0 && am.discountOrSavedInterest > 0
                      ? Math.round((am.discountOrSavedInterest / baseVal) * 100)
                      : 0;
                  return (
                    <div
                      key={am.id}
                      className="py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--kaxxa-surface-muted)] px-2 rounded-xl transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-bold text-[var(--kaxxa-ink)] tabular-nums">
                            {am.installmentNumber ? `#${am.installmentNumber}` : `#${index + 1}`}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                              am.type === 'EXTRAORDINARY'
                                ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                                : 'kaxxa-accent-bg-soft'
                            }`}
                          >
                            {am.type === 'EXTRAORDINARY' ? 'Antecipada' : 'Parcela'}
                          </span>
                          <span className="text-[11px] text-[var(--kaxxa-muted)] tabular-nums">{am.date}</span>
                        </div>
                        {am.notes && (
                          <p className="text-[11px] text-[var(--kaxxa-muted)] truncate mt-0.5">{am.notes}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                        <div className="text-right">
                          <span className="text-xs font-semibold text-[var(--kaxxa-ink)] block">
                            R$ {formatCurrency(am.amountPaid)}
                          </span>
                          {am.discountOrSavedInterest > 0 && (
                            <span className="text-[10.5px] font-semibold kaxxa-accent-text block">
                              -R$ {formatCurrency(am.discountOrSavedInterest)} ({pctDisc}%)
                            </span>
                          )}
                          {am.interestPaid > 0 && (
                            <span className="text-[10.5px] text-[var(--kaxxa-muted)] block">
                              Juros R$ {formatCurrency(am.interestPaid)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEditAmortization(activeHistoryDebt, am)}
                            title="Editar pagamento"
                            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAmortization(activeHistoryDebt, am)}
                            title="Excluir pagamento e estornar saldo"
                            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </DebtModalShell>
        );
      })()}

      {/* =========================================================================
          MODAL 4: CONFIRMAÇÃO DE EXCLUSÃO
      ========================================================================= */}
      {deleteCandidate && (
        <PortalModal>
          <div
            className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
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
                <h3 className="text-base font-semibold text-[var(--kaxxa-ink)]">Excluir contrato</h3>
                <p className="text-xs text-[var(--kaxxa-muted)] leading-relaxed">
                  Tem certeza que deseja excluir{' '}
                  <strong className="text-[var(--kaxxa-ink)]">&quot;{deleteCandidate.name}&quot;</strong>? Esta ação não
                  poderá ser desfeita.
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
    </>
  );
}

function DebtModalShell({
  title,
  subtitle,
  icon,
  maxWidth = 'max-w-md',
  headerAction,
  footer,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: ReactNode;
  maxWidth?: string;
  headerAction?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <PortalModal>
      <div
        className="fixed inset-0 w-screen h-screen min-h-dvh z-[99999] overflow-y-auto bg-[#0D1613]/65 flex items-center justify-center p-4 sm:p-6"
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
            <div className="flex items-center gap-2 shrink-0">
              {headerAction}
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="p-6 overflow-y-auto flex-1 custom-scrollbar">{children}</div>

          {footer && (
            <div className="px-6 py-4 border-t border-[var(--kaxxa-border)] shrink-0">{footer}</div>
          )}
        </div>
      </div>
    </PortalModal>
  );
}
