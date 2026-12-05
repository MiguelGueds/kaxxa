'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  X,
  LayoutDashboard,
  Wallet,
  TrendingUp,
  CreditCard,
  Users,
  Landmark,
  ShieldCheck,
  Ticket,
  ArrowRight,
  PlusCircle,
  UserCircle2,
  Tag,
  ShoppingBasket,
} from 'lucide-react';
import { isAdminEmail } from '@/lib/admin';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  userEmail?: string;
}

interface PaletteItem {
  id: string;
  title: string;
  subtitle: string;
  icon: any;
  href: string;
  category: 'Navegação' | 'Ações Rápidas' | 'Ajustes' | 'Administração';
  adminOnly?: boolean;
}

export function CommandPalette({ isOpen, onClose, userEmail }: CommandPaletteProps) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const isAdmin = isAdminEmail(userEmail);

  const allItems: PaletteItem[] = [
    { id: 'nav-dashboard', title: 'Visão Geral', subtitle: 'Painel principal com patrimônio e resumo', icon: LayoutDashboard, href: '/dashboard', category: 'Navegação' },
    { id: 'nav-transacoes', title: 'Saldo e Extrato', subtitle: 'Entradas, saídas e controle de fluxo', icon: Wallet, href: '/dashboard/transacoes', category: 'Navegação' },
    { id: 'nav-cartoes', title: 'Minhas Faturas', subtitle: 'Cartões de crédito e limite comprometido', icon: CreditCard, href: '/dashboard/cartoes', category: 'Navegação' },
    { id: 'nav-compras', title: 'Listas de Compras', subtitle: 'Organize feira, mercado e farmácia', icon: ShoppingBasket, href: '/dashboard/compras', category: 'Navegação' },
    { id: 'nav-investimentos', title: 'Investimentos', subtitle: 'Renda fixa, ações, FIIs e criptoativos', icon: TrendingUp, href: '/dashboard/investimentos', category: 'Navegação' },
    { id: 'nav-terceiros', title: 'Acertos com Terceiros', subtitle: 'Gastos e empréstimos com amigos ou parentes', icon: Users, href: '/dashboard/terceiros', category: 'Navegação' },
    { id: 'nav-dividas', title: 'Dívidas e Empréstimos', subtitle: 'Amortizações e projeção de quitação', icon: Landmark, href: '/dashboard/dividas', category: 'Navegação' },

    { id: 'nav-config-perfil', title: 'Minha Conta', subtitle: 'Foto, nome, e-mail, telefone e segurança', icon: UserCircle2, href: '/dashboard/minha-conta', category: 'Ajustes' },
    { id: 'nav-config-assinatura', title: 'Minha Assinatura', subtitle: 'Plano ativo, método de pagamento e ciclo', icon: ShieldCheck, href: '/dashboard/minha-conta?tab=assinatura', category: 'Ajustes' },
    { id: 'nav-config-contas', title: 'Contas Bancárias', subtitle: 'Cadastrar e gerenciar contas correntes e reservas', icon: Landmark, href: '/dashboard/configuracoes?tab=contas', category: 'Ajustes' },
    { id: 'nav-config-cartoes', title: 'Cartões de Crédito', subtitle: 'Gerenciar cartões, limites e vencimentos', icon: CreditCard, href: '/dashboard/configuracoes?tab=cartoes', category: 'Ajustes' },
    { id: 'nav-config-categorias', title: 'Categorias Financeiras', subtitle: 'Estrutura de categorias e subcategorias', icon: Tag, href: '/dashboard/configuracoes?tab=categorias', category: 'Ajustes' },
    { id: 'nav-config-pessoas', title: 'Pessoas e Terceiros', subtitle: 'Contatos cadastrados para rateios e empréstimos', icon: Users, href: '/dashboard/configuracoes?tab=terceiros', category: 'Ajustes' },

    { id: 'act-transacao', title: 'Nova Transação', subtitle: 'Lançar nova receita ou despesa no extrato', icon: PlusCircle, href: '/dashboard/transacoes', category: 'Ações Rápidas' },
    { id: 'act-compras', title: 'Nova Lista de Compras', subtitle: 'Começar uma lista de feira ou mercado', icon: ShoppingBasket, href: '/dashboard/compras?novo=1', category: 'Ações Rápidas' },
    { id: 'act-cartao', title: 'Cadastrar Novo Cartão', subtitle: 'Adicionar limite e vencimento do cartão', icon: PlusCircle, href: '/dashboard/configuracoes?tab=cartoes', category: 'Ações Rápidas' },
    { id: 'act-divida', title: 'Adicionar Dívida / Empréstimo', subtitle: 'Cadastrar contrato para acompanhamento', icon: PlusCircle, href: '/dashboard/dividas', category: 'Ações Rápidas' },
    { id: 'act-terceiro', title: 'Novo Acerto com Terceiro', subtitle: 'Vincular despesa ou empréstimo a uma pessoa', icon: PlusCircle, href: '/dashboard/terceiros', category: 'Ações Rápidas' },

    { id: 'adm-users', title: 'Gestão de Usuários', subtitle: 'Métricas, trial, planos e assinantes', icon: ShieldCheck, href: '/dashboard/admin', category: 'Administração', adminOnly: true },
    { id: 'adm-cupons', title: 'Cupons de Desconto', subtitle: 'Criar e gerenciar cupons promocionais', icon: Ticket, href: '/dashboard/admin/cupons', category: 'Administração', adminOnly: true },
  ];

  const filteredItems = allItems.filter(item => {
    if (item.adminOnly && !isAdmin) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase().trim();
    return (
      item.title.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex(prev => (prev + 1 < filteredItems.length ? prev + 1 : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(prev => (prev - 1 >= 0 ? prev - 1 : filteredItems.length - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filteredItems[selectedIndex]) {
          const item = filteredItems[selectedIndex];
          onClose();
          router.push(item.href);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, filteredItems, selectedIndex, router, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4 bg-[#17172A]/65 backdrop-blur-md">
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative w-full max-w-xl rounded-[28px] bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-2xl overflow-hidden z-10 flex flex-col max-h-[80vh] kaxxa-reveal">
        <div className="flex items-center px-5 py-4 border-b border-[var(--kaxxa-border)] gap-3">
          <Search size={17} className="kaxxa-accent-text shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Pesquisar páginas, contas, cartões, ações..."
            className="flex-1 bg-transparent border-none outline-none text-sm text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
              aria-label="Limpar busca"
            >
              <X size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] transition-colors"
            aria-label="Fechar busca"
          >
            <X size={16} />
          </button>
        </div>

        <div className="overflow-y-auto max-h-[60vh] p-2.5 space-y-1 custom-scrollbar">
          {filteredItems.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--kaxxa-muted)] space-y-1">
              <Search size={20} className="mx-auto opacity-40 mb-2" />
              <p className="font-semibold text-[var(--kaxxa-ink)]">Nenhum resultado encontrado</p>
              <p>Tente buscar por &quot;cartões&quot;, &quot;investimentos&quot;, &quot;extrato&quot; ou &quot;terceiros&quot;.</p>
            </div>
          ) : (
            filteredItems.map((item, index) => {
              const isSelected = index === selectedIndex;
              const Icon = item.icon;

              return (
                <div
                  key={item.id}
                  onClick={() => {
                    onClose();
                    router.push(item.href);
                  }}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={`flex items-center justify-between px-3.5 py-3 rounded-2xl cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)]'
                      : 'hover:bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-muted)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-[var(--kaxxa-dark)] dark:bg-[var(--kaxxa-accent)] text-white'
                          : 'kaxxa-accent-bg-soft'
                      }`}
                    >
                      <Icon size={15} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold text-[var(--kaxxa-ink)] truncate">{item.title}</p>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] text-[var(--kaxxa-muted)]">
                          {item.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--kaxxa-muted)] truncate mt-0.5">{item.subtitle}</p>
                    </div>
                  </div>

                  <ArrowRight
                    size={14}
                    className={`shrink-0 transition-transform ${
                      isSelected ? 'kaxxa-accent-text translate-x-0.5' : 'text-[var(--kaxxa-muted)] opacity-40'
                    }`}
                  />
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
