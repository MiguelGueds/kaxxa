'use client';

import { useState, useEffect } from 'react';
import { authedFetch } from '@/lib/services/authedFetch';
import { useRouter } from 'next/navigation';
import { 
  Ticket, 
  RefreshCw, 
  Copy, 
  Check, 
  Trash2, 
  Plus, 
  Share2, 
  Sparkles, 
  ShieldCheck,
  ArrowLeft
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { isAdminEmail } from '@/lib/admin';

interface CouponItem {
  id: string;
  code: string;
  type: 'TRIAL_DAYS' | 'PERCENT' | 'FIXED';
  value: number;
  max_uses: number;
  used_count: number;
  discount_duration_months?: number;
  created_at: string;
}

export default function AdminCouponsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [coupons, setCoupons] = useState<CouponItem[]>([]);
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponType, setNewCouponType] = useState<'TRIAL_DAYS' | 'PERCENT' | 'FIXED'>('TRIAL_DAYS');
  const [newCouponValue, setNewCouponValue] = useState<number>(2);
  const [newCouponDurationMonths, setNewCouponDurationMonths] = useState<number>(1);
  const [newCouponMaxUses, setNewCouponMaxUses] = useState(1);
  const [adminEmail, setAdminEmail] = useState('');
  const [copiedCouponId, setCopiedCouponId] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      const email = session?.user?.email || '';
      setAdminEmail(email);
      if (!isAdminEmail(email)) {
        router.replace('/dashboard');
        return;
      }
      loadCoupons();
    });
  }, [router]);

  const loadCoupons = async () => {
    setLoading(true);
    try {
      const res = await authedFetch('/api/coupons');
      const data = await res.json();
      if (res.ok && data.coupons) {
        const apiCoupons: CouponItem[] = data.coupons;
        setCoupons(apiCoupons);
        localStorage.setItem('kaxxa_admin_coupons', JSON.stringify(apiCoupons));
      } else {
        throw new Error(data.error || 'Erro ao carregar cupons');
      }
    } catch (err) {
      console.error('Erro ao buscar cupons:', err);
      const localStored = localStorage.getItem('kaxxa_admin_coupons');
      if (localStored) {
        try { setCoupons(JSON.parse(localStored)); } catch {}
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCouponCode.trim()) {
      setErrorMsg('Informe o código do cupom.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const payload = {
        code: newCouponCode.trim().toUpperCase(),
        type: newCouponType,
        value: newCouponValue,
        maxUses: newCouponMaxUses,
        discountDurationMonths: newCouponType === 'TRIAL_DAYS' ? 1 : newCouponDurationMonths
      };

      const res = await authedFetch('/api/coupons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Erro ao gerar cupom');
      }

      const createdItem: CouponItem = data.coupon || {
        id: 'cupom_' + Date.now(),
        code: payload.code,
        type: payload.type,
        value: payload.value,
        max_uses: payload.maxUses,
        used_count: 0,
        discount_duration_months: payload.discountDurationMonths,
        created_at: new Date().toISOString()
      };

      const updated = [createdItem, ...coupons.filter(c => c.code !== createdItem.code)];
      setCoupons(updated);
      localStorage.setItem('kaxxa_admin_coupons', JSON.stringify(updated));

      setSuccessMsg(`Cupom "${payload.code}" criado com sucesso!`);
      setNewCouponCode('');
      setNewCouponValue(newCouponType === 'TRIAL_DAYS' ? 2 : 20);

      setTimeout(() => setSuccessMsg(''), 4000);
      loadCoupons();
    } catch (err: any) {
      setErrorMsg(err.message || 'Falha ao salvar cupom');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteCoupon = async (idOrCode: string) => {
    if (!window.confirm('Tem certeza que deseja excluir este cupom?')) return;
    try {
      setErrorMsg('');
      setSuccessMsg('');
      const res = await authedFetch(`/api/coupons?id=${encodeURIComponent(idOrCode)}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Não foi possível excluir o cupom.');
      }
      const updated = coupons.filter(c => c.id !== idOrCode && c.code.toUpperCase() !== idOrCode.toUpperCase());
      setCoupons(updated);
      localStorage.setItem('kaxxa_admin_coupons', JSON.stringify(updated));
      setSuccessMsg('Cupom excluído com sucesso!');
      setTimeout(() => setSuccessMsg(''), 3000);
      await loadCoupons();
    } catch (err: any) {
      console.error('Erro ao excluir cupom:', err);
      setErrorMsg(err.message || 'Erro ao excluir cupom');
    }
  };

  const generateRandomCouponCode = () => {
    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    const prefix = newCouponType === 'TRIAL_DAYS' ? 'TESTE' : 'PROMO';
    setNewCouponCode(`${prefix}-${randomSuffix}`);
  };

  const handleCopyCouponCode = (code: string, id: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCouponId(id);
    setTimeout(() => setCopiedCouponId(null), 2500);
  };

  const handleCopyCouponLink = (code: string, id: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.kaxxa.com.br';
    const link = `${origin}/planos?cupom=${encodeURIComponent(code)}`;
    navigator.clipboard.writeText(link);
    setCopiedLinkId(id);
    setTimeout(() => setCopiedLinkId(null), 2500);
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header Editorial */}
      <header className="kaxxa-reveal flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-1">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] kaxxa-accent-bg-soft rounded-full">
              Administração
            </span>
            <span className="text-xs text-[var(--kaxxa-muted)]">{adminEmail || 'Admin Kaxxa'}</span>
          </div>
          <h1 className="text-3xl sm:text-[34px] font-semibold tracking-[-0.03em] text-[var(--kaxxa-ink)] mt-1">
            Cupons de Desconto
          </h1>
          <p className="text-xs sm:text-[13px] text-[var(--kaxxa-muted)] mt-0.5">
            Crie cupons de degustação gratuita ou descontos promocionais compartilháveis por link.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => router.push('/dashboard/admin')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full kaxxa-pill-bar text-xs font-medium text-[var(--kaxxa-ink)] transition-all active:scale-95"
          >
            <ArrowLeft size={13} />
            <span>Usuários</span>
          </button>

          <button
            type="button"
            onClick={loadCoupons}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full kaxxa-btn-primary text-xs font-semibold"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Atualizar</span>
          </button>
        </div>
      </header>

      {/* Formulário de Criação de Cupom */}
      <div className="kaxxa-card kaxxa-reveal kaxxa-reveal-1 p-6 space-y-5">
        <div className="flex items-center gap-3 pb-4 border-b border-[var(--kaxxa-border)]">
          <div className="w-9 h-9 rounded-full kaxxa-accent-bg-soft flex items-center justify-center shrink-0">
            <Plus size={16} />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[var(--kaxxa-ink)]">Gerar Novo Cupom</h2>
            <p className="text-xs text-[var(--kaxxa-muted)]">
              Defina o código, o benefício concedido e o limite de utilizações.
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateCoupon} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-[0.08em] mb-1.5">
                Código do Cupom
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCouponCode}
                  onChange={e => setNewCouponCode(e.target.value.toUpperCase())}
                  placeholder="Ex: DEGUSTA7DIAS"
                  className="flex-1 bg-[#F5F6FA] dark:bg-white/[0.04] border border-slate-900/[0.08] dark:border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs font-mono font-semibold text-slate-900 dark:text-white uppercase transition-all"
                />
                <button
                  type="button"
                  onClick={generateRandomCouponCode}
                  className="px-3 py-2.5 bg-[#E3F5EC] dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 rounded-xl text-[11px] font-semibold text-[#0F6E4A] dark:text-emerald-300 shrink-0 transition-colors"
                  title="Gerar código aleatório"
                >
                  <Sparkles size={13} className="inline mr-1" />
                  Gerar
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-[0.08em] mb-1.5">
                Tipo de Benefício
              </label>
              <select
                value={newCouponType}
                onChange={e => {
                  const t = e.target.value as any;
                  setNewCouponType(t);
                  if (t === 'TRIAL_DAYS') setNewCouponValue(2);
                  if (t === 'PERCENT') setNewCouponValue(20);
                  if (t === 'FIXED') setNewCouponValue(10);
                }}
                className="w-full bg-[#F5F6FA] dark:bg-white/[0.04] border border-slate-900/[0.08] dark:border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs font-medium text-slate-900 dark:text-white transition-all"
              >
                <option value="TRIAL_DAYS">Dias de Teste Grátis (Degustação)</option>
                <option value="PERCENT">Desconto Percentual (%)</option>
                <option value="FIXED">Desconto em Reais (R$)</option>
              </select>
            </div>

            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-[0.08em] mb-1.5">
                {newCouponType === 'TRIAL_DAYS'
                  ? 'Dias de Degustação'
                  : newCouponType === 'PERCENT'
                  ? 'Porcentagem (%)'
                  : 'Valor do Desconto (R$)'}
              </label>
              {newCouponType === 'TRIAL_DAYS' ? (
                <select
                  value={newCouponValue}
                  onChange={e => setNewCouponValue(Number(e.target.value))}
                  className="w-full bg-[#F5F6FA] dark:bg-white/[0.04] border border-slate-900/[0.08] dark:border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs font-medium text-slate-900 dark:text-white transition-all"
                >
                  <option value={1}>1 dia de degustação</option>
                  <option value={2}>2 dias (Recomendado)</option>
                  <option value={3}>3 dias</option>
                  <option value={7}>7 dias</option>
                  <option value={14}>14 dias</option>
                  <option value={30}>30 dias</option>
                </select>
              ) : (
                <input
                  type="number"
                  min="1"
                  max={newCouponType === 'PERCENT' ? '100' : '39.90'}
                  value={newCouponValue}
                  onChange={e => setNewCouponValue(Number(e.target.value))}
                  className="w-full bg-[#F5F6FA] dark:bg-white/[0.04] border border-slate-900/[0.08] dark:border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 dark:text-white transition-all"
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-[0.08em] mb-1.5">
                Limite de Utilizações
              </label>
              <select
                value={newCouponMaxUses}
                onChange={e => setNewCouponMaxUses(Number(e.target.value))}
                className="w-full bg-[#F5F6FA] dark:bg-white/[0.04] border border-slate-900/[0.08] dark:border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs font-medium text-slate-900 dark:text-white transition-all"
              >
                <option value={1}>1 uso (Uso único)</option>
                <option value={2}>2 usos</option>
                <option value={5}>5 usos</option>
                <option value={10}>10 usos</option>
                <option value={999999}>Ilimitado</option>
              </select>
            </div>

            {newCouponType !== 'TRIAL_DAYS' && (
              <div>
                <label className="block text-[10.5px] font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-[0.08em] mb-1.5">
                  Validade do Desconto
                </label>
                <select
                  value={newCouponDurationMonths}
                  onChange={e => setNewCouponDurationMonths(Number(e.target.value))}
                  className="w-full bg-[#F5F6FA] dark:bg-white/[0.04] border border-slate-900/[0.08] dark:border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs font-medium text-slate-900 dark:text-white transition-all"
                >
                  <option value={1}>Apenas no 1º mês</option>
                  <option value={2}>Nos 2 primeiros meses</option>
                  <option value={3}>Nos 3 primeiros meses</option>
                  <option value={0}>Todos os meses (Vitalício)</option>
                </select>
              </div>
            )}
          </div>

          {errorMsg && (
            <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/25 p-3 rounded-xl font-medium">
              {errorMsg}
            </p>
          )}

          {successMsg && (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/25 p-3 rounded-xl font-medium">
              {successMsg}
            </p>
          )}

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 kaxxa-btn-primary rounded-full text-xs font-semibold shadow-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              <Plus size={14} />
              <span>{isSubmitting ? 'Gerando...' : 'Criar Cupom'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Lista de Cupons Existentes */}
      <div className="space-y-3.5 kaxxa-reveal kaxxa-reveal-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-[0.08em]">
            Cupons Cadastrados ({coupons.length})
          </h3>
          <span className="text-xs text-slate-400 dark:text-zinc-500">
            Compartilhe como código ou link direto
          </span>
        </div>

        {coupons.length === 0 ? (
          <div className="kaxxa-card p-10 border-dashed text-center space-y-2">
            <Ticket size={26} className="mx-auto text-slate-300 dark:text-zinc-600" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Nenhum cupom gerado ainda</p>
            <p className="text-xs text-slate-400 dark:text-zinc-500">
              Gere seu primeiro cupom acima para liberar acesso ou desconto no Kaxxa.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {coupons.map(coupon => {
              const isExhausted = coupon.used_count >= coupon.max_uses;
              const isCodeCopied = copiedCouponId === coupon.id;
              const isLinkCopied = copiedLinkId === coupon.id;
              const isUnlimited = (coupon.max_uses || 1) >= 999999;
              const usagePct = isUnlimited
                ? 0
                : Math.min(100, Math.round(((coupon.used_count || 0) / (coupon.max_uses || 1)) * 100));

              let benefitLabel = `${coupon.value} dias grátis`;
              if (coupon.type === 'PERCENT') {
                const dur =
                  coupon.discount_duration_months === 0
                    ? 'Vitalício'
                    : coupon.discount_duration_months === 1
                    ? '1º mês'
                    : `${coupon.discount_duration_months} meses`;
                benefitLabel = `${coupon.value}% OFF · ${dur}`;
              } else if (coupon.type === 'FIXED') {
                const dur =
                  coupon.discount_duration_months === 0
                    ? 'Vitalício'
                    : coupon.discount_duration_months === 1
                    ? '1º mês'
                    : `${coupon.discount_duration_months} meses`;
                benefitLabel = `R$ ${Number(coupon.value).toFixed(2).replace('.', ',')} OFF · ${dur}`;
              }

              return (
                <div
                  key={coupon.id}
                  className={`kaxxa-card kaxxa-card-interactive p-5 space-y-4 ${
                    isExhausted ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-mono font-semibold text-slate-900 dark:text-white tracking-wider bg-[#F5F6FA] dark:bg-white/[0.06] px-2.5 py-1 rounded-lg border border-slate-900/[0.07] dark:border-white/[0.08]">
                          {coupon.code}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-medium ${
                            coupon.type === 'TRIAL_DAYS'
                              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {benefitLabel}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            isExhausted
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${isExhausted ? 'bg-rose-500' : 'bg-emerald-500'}`}
                          />
                          {isExhausted ? 'Esgotado' : 'Disponível'}
                        </span>
                        <span className="text-slate-400 dark:text-zinc-500 tabular-nums">
                          · {coupon.used_count || 0} de {isUnlimited ? '∞' : coupon.max_uses || 1}{' '}
                          {coupon.max_uses === 1 ? 'uso' : 'usos'}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteCoupon(coupon.id)}
                      className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                      title="Excluir cupom"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  {!isUnlimited && (
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isExhausted ? 'bg-rose-500' : 'bg-[#0F6E4A] dark:bg-emerald-400'
                        }`}
                        style={{ width: `${usagePct}%` }}
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleCopyCouponCode(coupon.code, coupon.id)}
                      className="py-2 px-3 bg-[#F5F6FA] dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] border border-slate-900/[0.07] dark:border-white/[0.07] text-slate-800 dark:text-slate-100 rounded-xl text-xs font-medium transition-all flex items-center justify-center gap-1.5 active:scale-[0.98]"
                    >
                      {isCodeCopied ? (
                        <>
                          <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-600 dark:text-emerald-400">Copiado!</span>
                        </>
                      ) : (
                        <>
                          <Copy size={13} />
                          <span>Copiar Código</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyCouponLink(coupon.code, coupon.id)}
                      className="py-2 px-3 bg-[#E3F5EC] dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-[#0F6E4A] dark:text-emerald-300 rounded-xl text-xs font-medium transition-all flex items-center justify-center gap-1.5 active:scale-[0.98]"
                    >
                      {isLinkCopied ? (
                        <>
                          <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-600 dark:text-emerald-400">Link Copiado!</span>
                        </>
                      ) : (
                        <>
                          <Share2 size={13} />
                          <span>Copiar Link</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

