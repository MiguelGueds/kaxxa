'use client';

import { serverNow } from '@/lib/utils/serverClock';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Users,
  ShieldCheck,
  Sparkles,
  DollarSign,
  Search,
  RefreshCw,
  Lock,
  CreditCard,
  Clock,
  Ticket,
  ChevronRight,
  Check,
  Copy,
  CheckCircle2,
  ArrowDownLeft,
  UserPlus,
  X,
  Plus,
  Minus,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { isAdminEmail } from '@/lib/admin';
import type { RefundRequest } from '@/lib/services/refunds';
import { PortalModal } from '@/app/components/PortalModal';

interface SubscriberUser {
  id: string;
  email: string;
  status: 'ACTIVE' | 'TRIAL' | 'CANCELED' | 'INACTIVE';
  planType: string;
  paymentMethod: 'PIX' | 'CREDIT_CARD';
  isRecurring: boolean;
  amount: number;
  isTrial: boolean;
  couponCode: string | null;
  discountLabel: string;
  currentPeriodEnd: string;
  daysRemaining?: number;
  createdAt: string;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [currentUserEmail, setCurrentUserEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [adminTab, setAdminTab] = useState<'USERS' | 'REFUNDS'>('USERS');

  // Métricas
  const [metrics, setMetrics] = useState({
    totalUsers: 0,
    activePaying: 0,
    trialUsers: 0,
    mrr: 0
  });

  // Lista de Usuários
  const [users, setUsers] = useState<SubscriberUser[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'TRIAL' | 'CANCELED'>('ALL');

  // Reembolsos
  const [refunds, setRefunds] = useState<RefundRequest[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [processingRefundId, setProcessingRefundId] = useState<string | null>(null);

  // Ajuste de tempo de teste & Criação de usuário teste
  const [adjustingUserId, setAdjustingUserId] = useState<string | null>(null);
  const [adminToast, setAdminToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isCreateUserOpen, setIsCreateUserOpen] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);
  const [testName, setTestName] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const [testPassword, setTestPassword] = useState('');
  const [testDays, setTestDays] = useState(7);
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    password: string;
    days: number;
    alreadyExisted?: boolean;
  } | null>(null);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setAdminToast({ type, text });
    setTimeout(() => setAdminToast(null), 3800);
  };

  const generateQuickPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    let out = 'Kaxxa@';
    for (let i = 0; i < 4; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    setTestPassword(out);
  };

  const handleAdjustDays = async (user: SubscriberUser, deltaDays: number) => {
    setAdjustingUserId(user.id);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      const email = session?.user?.email || currentUserEmail;

      const res = await fetch('/api/admin/subscribers', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(email ? { 'x-user-email': email } : {}),
        },
        body: JSON.stringify({
          userId: user.id,
          email: user.email,
          deltaDays,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao ajustar prazo.');
      }

      setUsers(prev =>
        prev.map(u =>
          u.id === user.id
            ? {
                ...u,
                currentPeriodEnd: data.currentPeriodEnd,
                daysRemaining: data.daysRemaining,
                status: data.status || u.status,
              }
            : u
        )
      );
      showToast(
        'ok',
        `${deltaDays > 0 ? `+${deltaDays}` : deltaDays} dia(s) aplicados para ${user.email}.`
      );
    } catch (err: any) {
      showToast('err', err.message || 'Falha ao ajustar tempo.');
    } finally {
      setAdjustingUserId(null);
    }
  };

  const handleCreateTestUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testEmail.trim() || !testPassword.trim()) {
      showToast('err', 'Preencha e-mail e senha para criar o usuário.');
      return;
    }

    setCreatingUser(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      const adminMail = session?.user?.email || currentUserEmail;

      const res = await fetch('/api/admin/subscribers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(adminMail ? { 'x-user-email': adminMail } : {}),
        },
        body: JSON.stringify({
          name: testName.trim() || testEmail.split('@')[0],
          email: testEmail.trim(),
          password: testPassword.trim(),
          trialDays: testDays,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível criar o usuário teste.');
      }

      setCreatedCredentials({
        email: data.user?.email || testEmail.trim(),
        password: testPassword.trim(),
        days: testDays,
        alreadyExisted: data.alreadyExisted,
      });
      showToast('ok', `Usuário ${testEmail.trim()} liberado por ${testDays} dia(s)!`);
      await loadSubscribers();
    } catch (err: any) {
      showToast('err', err.message || 'Erro ao criar usuário de teste.');
    } finally {
      setCreatingUser(false);
    }
  };

  // 1. Verificação de permissões do usuário
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      const email = session?.user?.email || '';
      setCurrentUserEmail(email);

      if (!isAdminEmail(email)) {
        router.replace('/dashboard');
        return;
      }

      loadAllData();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  const loadAllData = async () => {
    setLoading(true);
    try {
      await Promise.all([loadSubscribers(), loadRefunds()]);
    } finally {
      setLoading(false);
    }
  };

  const loadSubscribers = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      const email = session?.user?.email || currentUserEmail;

      const res = await fetch('/api/admin/subscribers', {
        headers: {
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
          ...(email ? { 'x-user-email': email } : {}),
        }
      });
      const data = await res.json();
      if (data.users) {
        setUsers(data.users);
      }
      if (data.metrics) {
        setMetrics(data.metrics);
      }
    } catch (err) {
      console.error('Erro ao carregar assinantes:', err);
    }
  };

  const loadRefunds = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      const email = session?.user?.email || currentUserEmail;

      const res = await fetch('/api/admin/refunds', {
        headers: {
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
          ...(email ? { 'x-user-email': email } : {}),
        }
      });
      const data = await res.json();
      if (data.refunds) {
        setRefunds(data.refunds);
      }
    } catch (err) {
      console.error('Erro ao carregar reembolsos:', err);
    }
  };

  const handleMarkRefunded = async (id: string) => {
    setProcessingRefundId(id);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      const email = session?.user?.email || currentUserEmail;

      const res = await fetch('/api/admin/refunds', {
        method: 'PATCH',
        headers: { 
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
          ...(email ? { 'x-user-email': email } : {}),
        },
        body: JSON.stringify({ id })
      });
      if (res.ok) {
        setRefunds(prev => prev.map(r => r.id === id ? { ...r, status: 'REFUNDED' } : r));
      }
    } catch (err) {
      console.error('Erro ao atualizar status de reembolso:', err);
    } finally {
      setProcessingRefundId(null);
    }
  };

  const handleCopyPix = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const formatCurrency = (val: number) => {
    return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const pendingRefundsCount = refunds.filter(r => r.status === 'PENDING').length;

  const filteredUsers = users.filter(u => {
    if (statusFilter === 'ACTIVE' && (u.status !== 'ACTIVE' || u.amount === 0)) return false;
    if (statusFilter === 'TRIAL' && !u.isTrial && u.status !== 'TRIAL') return false;
    if (statusFilter === 'CANCELED' && u.status !== 'CANCELED') return false;

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      u.email.toLowerCase().includes(q) ||
      (u.couponCode && u.couponCode.toLowerCase().includes(q)) ||
      u.planType.toLowerCase().includes(q) ||
      u.paymentMethod.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 pb-8">
      {/* Header Editorial Admin */}
      <header className="kaxxa-reveal flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-1">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] kaxxa-accent-bg-soft rounded-full">
              Administração
            </span>
            <span className="text-xs text-[var(--kaxxa-muted)]">{currentUserEmail || 'Admin Kaxxa'}</span>
          </div>
          <h1 className="text-3xl sm:text-[34px] font-semibold tracking-[-0.03em] text-[var(--kaxxa-ink)] mt-1">
            Gestão de Usuários
          </h1>
          <p className="text-xs sm:text-[13px] text-[var(--kaxxa-muted)] mt-0.5">
            Acompanhe assinantes ativos, receita recorrente e solicitações de estorno em tempo real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCreatedCredentials(null);
              setTestName('');
              setTestEmail('');
              setTestPassword('');
              setTestDays(7);
              setIsCreateUserOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full kaxxa-btn-primary text-xs font-semibold shadow-sm"
          >
            <UserPlus size={14} />
            <span>Criar Usuário Teste</span>
          </button>

          <button
            type="button"
            onClick={() => router.push('/dashboard/admin/cupons')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full kaxxa-pill-bar text-xs font-semibold text-[var(--kaxxa-ink)] hover:scale-[1.02] transition-all active:scale-95"
          >
            <Ticket size={14} className="kaxxa-accent-text" />
            <span>Cupons</span>
            <ChevronRight size={13} className="opacity-50" />
          </button>

          <button
            type="button"
            onClick={loadAllData}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full kaxxa-pill-bar text-xs font-semibold text-[var(--kaxxa-ink)] hover:scale-[1.02] transition-all active:scale-95"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Atualizar</span>
          </button>
        </div>
      </header>

      {adminToast && (
        <div
          className={`kaxxa-reveal px-4 py-3 rounded-2xl text-xs font-semibold flex items-center justify-between gap-3 border ${
            adminToast.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>{adminToast.text}</span>
          <button type="button" onClick={() => setAdminToast(null)} className="opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* 4 Cards Executivos de Métricas */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="kaxxa-hero-card kaxxa-reveal kaxxa-reveal-1 p-5 sm:p-6 text-white flex flex-col justify-between min-h-[144px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-white/65">Receita Mensal (MRR)</span>
            <span className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center">
              <DollarSign size={15} className="text-[var(--kaxxa-accent-bright)]" />
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-semibold tracking-tight tabular-nums">
              R$ {formatCurrency(metrics.mrr)}
            </h3>
            <p className="text-[11px] text-white/55 mt-1">Faturamento mensal recorrente</p>
          </div>
        </div>

        <div className="kaxxa-card kaxxa-card-interactive kaxxa-reveal kaxxa-reveal-2 p-5 sm:p-6 flex flex-col justify-between min-h-[144px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--kaxxa-muted)]">Total de Usuários</span>
            <span className="w-8 h-8 rounded-full kaxxa-accent-bg-soft flex items-center justify-center">
              <Users size={15} />
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-semibold text-[var(--kaxxa-ink)] tabular-nums">
              {metrics.totalUsers}
            </h3>
            <p className="text-[11px] text-[var(--kaxxa-muted)] mt-1">Cadastrados no ecossistema</p>
          </div>
        </div>

        <div className="kaxxa-card kaxxa-card-interactive kaxxa-reveal kaxxa-reveal-3 p-5 sm:p-6 flex flex-col justify-between min-h-[144px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--kaxxa-muted)]">Assinantes Ativos</span>
            <span className="w-8 h-8 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <ShieldCheck size={15} />
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {metrics.activePaying}
            </h3>
            <p className="text-[11px] text-[var(--kaxxa-muted)] mt-1">Planos pagos em dia</p>
          </div>
        </div>

        <div className="kaxxa-card kaxxa-card-interactive kaxxa-reveal kaxxa-reveal-4 p-5 sm:p-6 flex flex-col justify-between min-h-[144px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--kaxxa-muted)]">Em Degustação</span>
            <span className="w-8 h-8 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Sparkles size={15} />
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
              {metrics.trialUsers}
            </h3>
            <p className="text-[11px] text-[var(--kaxxa-muted)] mt-1">Período gratuito ativo</p>
          </div>
        </div>
      </section>

      {/* Aviso Discreto de Privacidade */}
      <div className="kaxxa-reveal kaxxa-reveal-3 px-4 py-3.5 rounded-2xl kaxxa-accent-bg-soft border border-[var(--kaxxa-border)] flex items-start gap-3 text-xs">
        <Lock size={15} className="kaxxa-accent-text shrink-0 mt-0.5" />
        <p className="text-[var(--kaxxa-ink)]/80 text-[11.5px] leading-relaxed">
          <strong className="font-semibold text-[var(--kaxxa-ink)]">Privacidade por design:</strong> este painel
          exibe apenas dados contratuais de assinatura. Os dados financeiros pessoais dos clientes permanecem isolados por RLS.
        </p>
      </div>

      {/* Navegação de Abas em Pílulas */}
      <div className="inline-flex items-center p-1 rounded-full kaxxa-pill-bar">
        <button
          type="button"
          onClick={() => setAdminTab('USERS')}
          className={`px-4 py-2 rounded-full text-xs font-semibold transition-all flex items-center gap-2 ${
            adminTab === 'USERS'
              ? 'nav-pill-luxury-active'
              : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
          }`}
        >
          <Users size={14} />
          <span>Assinantes ({users.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setAdminTab('REFUNDS')}
          className={`px-4 py-2 rounded-full text-xs font-semibold transition-all flex items-center gap-2 ${
            adminTab === 'REFUNDS'
              ? 'nav-pill-luxury-active'
              : 'text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
          }`}
        >
          <ArrowDownLeft size={14} />
          <span>Reembolsos</span>
          {pendingRefundsCount > 0 ? (
            <span className="bg-rose-500 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-full">
              {pendingRefundsCount}
            </span>
          ) : (
            <span className="text-[11px] opacity-65">({refunds.length})</span>
          )}
        </button>
      </div>

      {/* ABA 1: USUÁRIOS E ASSINATURAS */}
      {adminTab === 'USERS' && (
        <div className="kaxxa-card kaxxa-reveal p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar por e-mail, plano ou cupom..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-[#F5F6FA] dark:bg-white/[0.04] border border-slate-900/[0.08] dark:border-white/[0.08] rounded-xl text-xs text-slate-900 dark:text-white transition-all"
              />
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-[#F5F6FA] dark:bg-white/[0.04] border border-slate-900/[0.07] dark:border-white/[0.07] overflow-x-auto">
              {(
                [
                  ['ALL', `Todos (${users.length})`],
                  ['ACTIVE', `Ativos (${metrics.activePaying})`],
                  ['TRIAL', `Degustação (${metrics.trialUsers})`],
                  ['CANCELED', 'Cancelados'],
                ] as ['ALL' | 'ACTIVE' | 'TRIAL' | 'CANCELED', string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                    statusFilter === key
                      ? 'bg-white dark:bg-[#1B2436] text-slate-900 dark:text-white shadow-2xs font-semibold'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto -mx-2 px-2">
            {loading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2">
                <RefreshCw size={20} className="animate-spin text-[#0F6E4A] dark:text-emerald-400" />
                <span className="text-xs text-slate-400">Carregando base de clientes...</span>
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 dark:text-zinc-500">
                Nenhum usuário encontrado com os filtros selecionados.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/[0.06] text-slate-400 dark:text-zinc-500 text-[10.5px] uppercase tracking-[0.08em]">
                    <th className="py-3 pr-4 font-medium">Usuário</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Método</th>
                    <th className="py-3 px-4 font-medium">Tempo / Validade</th>
                    <th className="py-3 px-4 font-medium">Cupom</th>
                    <th className="py-3 pl-4 text-right font-medium">Valor / Mês</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                  {filteredUsers.map(user => {
                    const isTrial = user.isTrial || user.status === 'TRIAL';
                    const isPaying = user.status === 'ACTIVE' && user.amount > 0;
                    const isCanceled = user.status === 'CANCELED';
                    const isMaster = user.id === 'admin-master' || isAdminEmail(user.email);
                    const daysLeft =
                      typeof user.daysRemaining === 'number'
                        ? user.daysRemaining
                        : Math.ceil((new Date(user.currentPeriodEnd).getTime() - serverNow()) / (1000 * 60 * 60 * 24));
                    const expiryFormatted = new Date(user.currentPeriodEnd).toLocaleDateString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: '2-digit',
                    });
                    const isAdjusting = adjustingUserId === user.id;

                    return (
                      <tr
                        key={user.id}
                        className="hover:bg-[#F5F6FA] dark:hover:bg-white/[0.025] transition-colors"
                      >
                        <td className="py-3.5 pr-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-xl bg-[#E3F5EC] dark:bg-emerald-500/15 text-[#0F6E4A] dark:text-emerald-300 flex items-center justify-center font-semibold text-xs uppercase shrink-0">
                              {user.email.charAt(0)}
                            </div>
                            <div className="min-w-0">
                              <strong className="text-xs font-semibold text-slate-900 dark:text-white block truncate">
                                {user.email}
                              </strong>
                              <span className="text-[10px] text-slate-400 dark:text-zinc-500 tabular-nums">
                                {user.id.slice(0, 8)}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          {isPaying ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-medium bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Ativo
                            </span>
                          ) : isTrial && daysLeft > 0 ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-medium bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              Teste
                            </span>
                          ) : isCanceled ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-medium bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                              Cancelado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-medium bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-zinc-400">
                              Expirado
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          {user.paymentMethod === 'PIX' ? (
                            <span className="inline-flex items-center text-[11px] font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-500/15 px-2.5 py-0.5 rounded-lg">
                              Pix
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F6E4A] dark:text-emerald-300 bg-[#E3F5EC] dark:bg-emerald-500/15 px-2.5 py-0.5 rounded-lg">
                              <CreditCard size={11} /> Cartão
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          {isMaster ? (
                            <span className="text-[11px] font-semibold text-[#0F6E4A] dark:text-emerald-400">
                              Vitalício Admin
                            </span>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-1.5 text-[11px]">
                                <Clock size={11} className="text-[var(--kaxxa-muted)]" />
                                <span
                                  className={`font-semibold tabular-nums ${
                                    daysLeft > 0
                                      ? 'text-[var(--kaxxa-ink)]'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {daysLeft > 0 ? `${daysLeft} dia(s)` : 'Expirado'}
                                </span>
                                <span className="text-[10px] text-[var(--kaxxa-muted)]">· {expiryFormatted}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                {([-7, -1, 1, 7, 30] as number[]).map(delta => (
                                  <button
                                    key={delta}
                                    type="button"
                                    disabled={isAdjusting}
                                    onClick={() => handleAdjustDays(user, delta)}
                                    title={`${delta > 0 ? 'Adicionar' : 'Remover'} ${Math.abs(delta)} dia(s)`}
                                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold transition-all disabled:opacity-40 ${
                                      delta < 0
                                        ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300'
                                        : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-[#0F6E4A] dark:text-emerald-300'
                                    }`}
                                  >
                                    {delta > 0 ? `+${delta}d` : `${delta}d`}
                                  </button>
                                ))}
                                {isAdjusting && <RefreshCw size={11} className="animate-spin text-[var(--kaxxa-accent)] ml-1" />}
                              </div>
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          {user.couponCode ? (
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.06] text-slate-800 dark:text-slate-100">
                                {user.couponCode}
                              </span>
                              <span className="text-[10.5px] text-slate-400 dark:text-zinc-500">
                                {user.discountLabel}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-300 dark:text-zinc-600">—</span>
                          )}
                        </td>

                        <td className="py-3.5 pl-4 text-right tabular-nums">
                          <strong
                            className={`font-semibold ${
                              isPaying ? 'text-slate-900 dark:text-white' : 'text-slate-400 dark:text-zinc-500'
                            }`}
                          >
                            {user.amount > 0 ? `R$ ${formatCurrency(user.amount)}/mês` : 'R$ 0,00'}
                          </strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ABA 2: SOLICITAÇÕES DE REEMBOLSO */}
      {adminTab === 'REFUNDS' && (
        <div className="kaxxa-card kaxxa-reveal p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.06]">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Solicitações de Reembolso (Garantia de 7 dias)
              </h2>
              <p className="text-xs text-slate-400 dark:text-zinc-500 mt-0.5">
                Pedidos de cancelamento dentro do prazo legal com dados para devolução.
              </p>
            </div>
            <span className="text-xs text-slate-500 dark:text-zinc-400 font-medium">
              {pendingRefundsCount} pendente(s) · Total: {refunds.length}
            </span>
          </div>

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2">
              <RefreshCw size={20} className="animate-spin text-[#0F6E4A] dark:text-emerald-400" />
              <span className="text-xs text-slate-400">Buscando solicitações...</span>
            </div>
          ) : refunds.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 size={20} />
              </div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Nenhuma solicitação de reembolso
              </h4>
              <p className="text-xs text-slate-400 dark:text-zinc-500">
                Tudo em dia — nenhum pedido de estorno registrado.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {refunds.map(req => {
                const isPending = req.status === 'PENDING';
                const isProcessing = processingRefundId === req.id;
                const formattedDate = new Date(req.created_at).toLocaleDateString('pt-BR', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                });

                return (
                  <div
                    key={req.id}
                    className="p-4 rounded-2xl bg-[#F5F6FA] dark:bg-white/[0.025] border border-slate-900/[0.06] dark:border-white/[0.06] flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-xs font-semibold text-slate-900 dark:text-white">
                          {req.user_email}
                        </strong>
                        <span className="text-[11px] font-mono text-slate-400 dark:text-zinc-500">
                          {formattedDate}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                            isPending
                              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {isPending ? 'Pendente' : 'Estornado'}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-white dark:bg-white/[0.06] text-slate-800 dark:text-slate-100 tabular-nums">
                          R$ {formatCurrency(req.amount)}
                        </span>
                      </div>

                      {req.reason && (
                        <p className="text-xs text-slate-600 dark:text-zinc-300 bg-white dark:bg-white/[0.03] p-2.5 rounded-xl border border-slate-900/[0.05] dark:border-white/[0.05]">
                          <span className="font-semibold text-slate-800 dark:text-white">Motivo:</span> &quot;{req.reason}&quot;
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                          Pagamento:{' '}
                          <strong className="text-slate-800 dark:text-slate-100">
                            {req.payment_method === 'PIX' ? 'Pix' : 'Cartão de Crédito'}
                          </strong>
                        </span>

                        {req.payment_method === 'PIX' && req.pix_key && (
                          <div className="flex items-center gap-1.5 bg-teal-50 dark:bg-teal-500/15 px-2.5 py-1 rounded-lg text-teal-800 dark:text-teal-200">
                            <span className="text-[10.5px] font-semibold">Chave Pix:</span>
                            <span className="font-mono text-[11px] select-all">{req.pix_key}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyPix(req.id, req.pix_key!)}
                              className="hover:opacity-80 p-0.5"
                              title="Copiar Chave Pix"
                            >
                              {copiedId === req.id ? <Check size={12} /> : <Copy size={12} />}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isPending ? (
                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={() => handleMarkRefunded(req.id)}
                          className="py-2 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 active:scale-[0.98] disabled:opacity-50"
                        >
                          {isProcessing ? <RefreshCw size={12} className="animate-spin" /> : <Check size={12} />}
                          <span>Marcar como Estornado</span>
                        </button>
                      ) : (
                        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-500/15 rounded-xl">
                          <CheckCircle2 size={13} /> Devolvido
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL: CRIAR USUÁRIO DE TESTE COM E-MAIL */}
      {isCreateUserOpen && (
        <PortalModal>
          <div
            className="fixed inset-0 z-[99999] bg-black/60 flex items-center justify-center p-4"
            onClick={() => setIsCreateUserOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] p-6 sm:p-7 shadow-2xl space-y-5 animate-scale-in-center"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-2xl kaxxa-accent-bg-soft flex items-center justify-center">
                    <UserPlus size={17} />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-[var(--kaxxa-ink)]">Criar Usuário de Teste</h3>
                    <p className="text-[11.5px] text-[var(--kaxxa-muted)]">
                      Cria a conta confirmada e libera acesso imediato
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateUserOpen(false)}
                  className="p-1.5 rounded-full text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                >
                  <X size={16} />
                </button>
              </div>

              {createdCredentials ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-2 text-xs">
                    <div className="flex items-center gap-2 text-[#0F6E4A] dark:text-emerald-300 font-semibold">
                      <CheckCircle2 size={16} />
                      <span>
                        {createdCredentials.alreadyExisted
                          ? 'Usuário já existia — período de teste atualizado!'
                          : 'Usuário de teste criado com sucesso!'}
                      </span>
                    </div>
                    <div className="pt-2 space-y-1 text-[var(--kaxxa-ink)]">
                      <p>
                        <span className="text-[var(--kaxxa-muted)]">E-mail:</span>{' '}
                        <strong className="select-all">{createdCredentials.email}</strong>
                      </p>
                      {!createdCredentials.alreadyExisted && (
                        <p>
                          <span className="text-[var(--kaxxa-muted)]">Senha:</span>{' '}
                          <strong className="select-all">{createdCredentials.password}</strong>
                        </p>
                      )}
                      <p>
                        <span className="text-[var(--kaxxa-muted)]">Validade:</span>{' '}
                        <strong>{createdCredentials.days} dia(s) de acesso</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const text = createdCredentials.alreadyExisted
                          ? `Acesso Kaxxa liberado (${createdCredentials.days} dias)\nE-mail: ${createdCredentials.email}\nAcesse: https://kaxxa.com.br/login`
                          : `Acesso Teste Kaxxa (${createdCredentials.days} dias)\nE-mail: ${createdCredentials.email}\nSenha: ${createdCredentials.password}\nAcesse: https://kaxxa.com.br/login`;
                        navigator.clipboard.writeText(text);
                        showToast('ok', 'Dados de acesso copiados!');
                      }}
                      className="flex-1 py-2.5 px-4 rounded-full kaxxa-btn-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Copy size={13} />
                      <span>Copiar Acesso</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCreateUserOpen(false)}
                      className="py-2.5 px-4 rounded-full border border-[var(--kaxxa-border)] text-xs font-semibold text-[var(--kaxxa-ink)]"
                    >
                      Fechar
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleCreateTestUser} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-ink)] mb-1.5">Nome</label>
                    <input
                      type="text"
                      value={testName}
                      onChange={e => setTestName(e.target.value)}
                      placeholder="Ex: João Silva"
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-xs text-[var(--kaxxa-ink)]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-ink)] mb-1.5">E-mail de acesso</label>
                    <input
                      type="email"
                      required
                      value={testEmail}
                      onChange={e => setTestEmail(e.target.value)}
                      placeholder="teste@exemplo.com"
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-xs text-[var(--kaxxa-ink)]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-[var(--kaxxa-ink)]">Senha inicial</label>
                      <button
                        type="button"
                        onClick={generateQuickPassword}
                        className="text-[11px] font-semibold text-[var(--kaxxa-accent)] hover:underline"
                      >
                        Gerar senha
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      minLength={6}
                      value={testPassword}
                      onChange={e => setTestPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-xs text-[var(--kaxxa-ink)]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--kaxxa-ink)] mb-1.5">
                      Duração do teste (dias)
                    </label>
                    <div className="flex items-center gap-2 mb-2">
                      <button
                        type="button"
                        onClick={() => setTestDays(d => Math.max(1, d - 1))}
                        className="w-9 h-9 rounded-full border border-[var(--kaxxa-border)] inline-flex items-center justify-center text-[var(--kaxxa-ink)]"
                      >
                        <Minus size={14} />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        value={testDays}
                        onChange={e => setTestDays(Math.max(1, Number(e.target.value) || 1))}
                        className="flex-1 text-center py-2 rounded-2xl bg-[var(--kaxxa-surface-muted)] border border-[var(--kaxxa-border)] text-sm font-semibold tabular-nums text-[var(--kaxxa-ink)]"
                      />
                      <button
                        type="button"
                        onClick={() => setTestDays(d => d + 1)}
                        className="w-9 h-9 rounded-full border border-[var(--kaxxa-border)] inline-flex items-center justify-center text-[var(--kaxxa-ink)]"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[3, 7, 15, 30, 90].map(preset => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setTestDays(preset)}
                          className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all ${
                            testDays === preset
                              ? 'bg-[#0F6E4A] text-white'
                              : 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]'
                          }`}
                        >
                          {preset} dias
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={creatingUser}
                    className="w-full py-3 rounded-full kaxxa-btn-primary text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {creatingUser ? <RefreshCw size={14} className="animate-spin" /> : <UserPlus size={14} />}
                    <span>{creatingUser ? 'Criando acesso...' : `Criar e liberar ${testDays} dia(s)`}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
