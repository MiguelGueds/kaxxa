'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Clock, Search, X } from 'lucide-react';

export type CategoryPickerOption = {
  id: string;
  name: string;
  label?: string;
  parentId?: string | null;
  type?: 'INCOME' | 'EXPENSE';
};

interface CategoryPickerProps {
  categories: CategoryPickerOption[];
  value: string;
  onChange: (categoryName: string, option?: CategoryPickerOption) => void;
  placeholder?: string;
  accent?: 'green' | 'rose';
}

const RECENT_KEY = 'kaxxa_recent_categories';

function readRecent(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.filter(x => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function pushRecent(name: string) {
  try {
    const next = [name, ...readRecent().filter(n => n !== name)].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {}
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Seletor de categoria em duas colunas: categorias à esquerda, subcategorias à direita.
 * Digitar filtra tudo numa lista única (setas + Enter escolhem, Esc fecha).
 * As últimas categorias usadas ficam no topo para um clique.
 */
export function CategoryPicker({ categories, value, onChange, placeholder = 'Escolher categoria', accent = 'green' }: CategoryPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeParent, setActiveParent] = useState<string | null>(null);
  const [cursor, setCursor] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const byId = useMemo(() => new Map(categories.map(c => [c.id, c])), [categories]);
  const parents = useMemo(() => categories.filter(c => !c.parentId || !byId.has(c.parentId)), [categories, byId]);
  const childrenOf = useMemo(() => {
    const map = new Map<string, CategoryPickerOption[]>();
    for (const c of categories) {
      if (c.parentId && byId.has(c.parentId)) map.set(c.parentId, [...(map.get(c.parentId) || []), c]);
    }
    return map;
  }, [categories, byId]);

  const selected = categories.find(c => c.name === value) || null;
  const selectedParent = selected?.parentId ? byId.get(selected.parentId) || null : null;
  const pathOf = (c: CategoryPickerOption) => (c.parentId && byId.get(c.parentId) ? `${byId.get(c.parentId)!.name} › ${c.name}` : c.name);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    setRecent(readRecent().filter(n => categories.some(c => c.name === n)).slice(0, 6));
    setActiveParent(selectedParent?.id || selected?.id || parents[0]?.id || null);
    setTimeout(() => inputRef.current?.focus(), 20);
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const matches = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return [];
    return categories
      .filter(c => norm(pathOf(c)).includes(q))
      .sort((a, b) => Number(!norm(a.name).startsWith(q)) - Number(!norm(b.name).startsWith(q)) || a.name.localeCompare(b.name))
      .slice(0, 40);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, categories]);

  useEffect(() => setCursor(0), [query]);

  const pick = (c: CategoryPickerOption) => {
    pushRecent(c.name);
    onChange(c.name, c);
    setOpen(false);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (!matches.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor(i => Math.min(matches.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor(i => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(matches[cursor]);
    }
  };

  const accentColor = accent === 'rose' ? 'var(--kx-danger, #e11d48)' : 'var(--kaxxa-accent)';
  const parentObj = activeParent ? byId.get(activeParent) : null;
  const subs = activeParent ? childrenOf.get(activeParent) || [] : [];

  const highlight = (text: string) => {
    const q = norm(query.trim());
    const i = norm(text).indexOf(q);
    if (!q || i < 0) return text;
    return (
      <>
        {text.slice(0, i)}
        <mark className="bg-transparent font-semibold text-[var(--kaxxa-ink)] underline decoration-[var(--kaxxa-accent)] underline-offset-2">{text.slice(i, i + q.length)}</mark>
        {text.slice(i + q.length)}
      </>
    );
  };

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        className={`w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border px-3 py-2.5 text-left flex items-center justify-between gap-2 transition-colors ${
          open ? 'border-[var(--kaxxa-accent)]' : 'border-[var(--kaxxa-border)] hover:border-[var(--kaxxa-border-strong)]'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0 text-xs">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: selected ? accentColor : 'var(--kaxxa-muted)' }} />
          {selected ? (
            <span className="truncate">
              {selectedParent && <span className="text-[var(--kaxxa-muted)]">{selectedParent.name} › </span>}
              <span className="font-semibold text-[var(--kaxxa-ink)]">{selected.name}</span>
            </span>
          ) : (
            <span className="text-[var(--kaxxa-muted)]">{placeholder}</span>
          )}
        </span>
        <ChevronDown size={14} className={`shrink-0 text-[var(--kaxxa-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-30 mt-1.5 min-w-[300px] overflow-hidden rounded-2xl border border-[var(--kaxxa-border-strong)] bg-[var(--kaxxa-surface)] shadow-[0_18px_40px_-18px_rgba(0,0,0,0.45)]">
          {/* Busca */}
          <div className="relative border-b border-[var(--kaxxa-border)] p-2">
            <Search size={13} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)]" />
            <input
              ref={inputRef}
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={onKey}
              placeholder="Buscar (ex.: mercado, luz, uber)"
              className="w-full rounded-lg bg-[var(--kaxxa-surface-muted)] py-2 pl-8 pr-8 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none"
            />
            {query && (
              <button type="button" aria-label="Limpar busca" onClick={() => setQuery('')} className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]">
                <X size={12} />
              </button>
            )}
          </div>

          {query.trim() ? (
            /* Resultado da busca: lista única com o caminho completo */
            <ul className="max-h-72 overflow-y-auto p-1.5" role="listbox">
              {matches.length === 0 ? (
                <li className="py-6 text-center text-xs text-[var(--kaxxa-muted)]">Nada encontrado para &ldquo;{query}&rdquo;</li>
              ) : matches.map((c, i) => (
                <li key={c.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={c.name === value}
                    onMouseEnter={() => setCursor(i)}
                    onClick={() => pick(c)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${i === cursor ? 'bg-[var(--kaxxa-surface-muted)]' : ''}`}
                  >
                    <span className="truncate text-[var(--kaxxa-muted)]">
                      {c.parentId && byId.get(c.parentId) ? <>{highlight(byId.get(c.parentId)!.name)} › </> : null}
                      <span className="text-[var(--kaxxa-ink)]">{highlight(c.name)}</span>
                    </span>
                    {c.name === value && <Check size={13} className="shrink-0" style={{ color: accentColor }} />}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <>
              {recent.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--kaxxa-border)] px-2.5 py-2">
                  <Clock size={11} className="text-[var(--kaxxa-muted)]" aria-label="Usadas por último" />
                  {recent.map(name => {
                    const c = categories.find(x => x.name === name)!;
                    return (
                      <button key={name} type="button" onClick={() => pick(c)} className={`kx-chip ${name === value ? 'is-on' : ''}`}>
                        {name}
                      </button>
                    );
                  })}
                </div>
              )}
              {/* Duas colunas: categoria → subcategorias */}
              <div className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
                <ul className="max-h-72 overflow-y-auto border-r border-[var(--kaxxa-border)] p-1.5">
                  {parents.map(p => {
                    const count = childrenOf.get(p.id)?.length || 0;
                    const on = activeParent === p.id;
                    const holds = value === p.name || (selected?.parentId === p.id);
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          onMouseEnter={() => setActiveParent(p.id)}
                          onFocus={() => setActiveParent(p.id)}
                          onClick={() => (count ? setActiveParent(p.id) : pick(p))}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${on ? 'bg-[var(--kaxxa-surface-muted)] text-[var(--kaxxa-ink)]' : 'text-[var(--kaxxa-ink)]/85'}`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: holds ? accentColor : 'transparent' }} />
                            <span className={`truncate ${holds ? 'font-semibold' : ''}`}>{p.name}</span>
                          </span>
                          {count > 0 ? <ChevronRight size={12} className="shrink-0 text-[var(--kaxxa-muted)]" /> : value === p.name && <Check size={12} style={{ color: accentColor }} />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <div className="max-h-72 overflow-y-auto p-1.5">
                  {parentObj && (
                    <button
                      type="button"
                      onClick={() => pick(parentObj)}
                      className={`mb-1 flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--kaxxa-surface-muted)] ${value === parentObj.name ? 'font-semibold' : ''}`}
                    >
                      <span className="truncate text-[var(--kaxxa-ink)]">{parentObj.name} <span className="text-[var(--kaxxa-muted)]">(geral)</span></span>
                      {value === parentObj.name && <Check size={12} style={{ color: accentColor }} />}
                    </button>
                  )}
                  {subs.length === 0 ? (
                    <p className="px-2.5 py-3 text-[11px] text-[var(--kaxxa-muted)]">Sem subcategorias.</p>
                  ) : (
                    <ul>
                      {subs.map(s => (
                        <li key={s.id}>
                          <button
                            type="button"
                            onClick={() => pick(s)}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--kaxxa-surface-muted)] ${value === s.name ? 'font-semibold text-[var(--kaxxa-ink)]' : 'text-[var(--kaxxa-ink)]/85'}`}
                          >
                            <span className="truncate">{s.name}</span>
                            {value === s.name && <Check size={12} style={{ color: accentColor }} />}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
