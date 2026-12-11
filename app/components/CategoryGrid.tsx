'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import type { CategoryPickerOption } from './CategoryPicker';

/**
 * Escolha de categoria por toque, sem menu suspenso:
 * recentes no topo, categorias em blocos e, ao tocar numa, as subcategorias logo abaixo.
 * Digitar filtra tudo e mostra o caminho completo.
 */

const RECENT_KEY = 'kaxxa_recent_categories';
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function readRecent(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function pushRecent(name: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([name, ...readRecent().filter(n => n !== name)].slice(0, 8)));
  } catch {}
}

export function CategoryGrid({ categories, value, onChange, tone = 'expense' }: {
  categories: CategoryPickerOption[];
  value: string;
  onChange: (name: string, option?: CategoryPickerOption) => void;
  tone?: 'expense' | 'income';
}) {
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const byId = useMemo(() => new Map(categories.map(c => [c.id, c])), [categories]);
  const parents = useMemo(() => categories.filter(c => !c.parentId || !byId.has(c.parentId)), [categories, byId]);
  const subsOf = (id: string) => categories.filter(c => c.parentId === id);

  const selected = categories.find(c => c.name === value) || null;
  const selectedParentId = selected ? (selected.parentId && byId.has(selected.parentId) ? selected.parentId : selected.id) : null;
  const [openParent, setOpenParent] = useState<string | null>(selectedParentId);

  useEffect(() => {
    setRecent(readRecent().filter(n => categories.some(c => c.name === n)).slice(0, 6));
  }, [categories]);
  useEffect(() => {
    if (selectedParentId) setOpenParent(selectedParentId);
  }, [selectedParentId]);

  const pick = (c: CategoryPickerOption) => {
    pushRecent(c.name);
    onChange(c.name, c);
  };

  const accent = tone === 'income' ? 'var(--kx-good)' : 'var(--kaxxa-accent)';
  const pathOf = (c: CategoryPickerOption) => (c.parentId && byId.get(c.parentId) ? `${byId.get(c.parentId)!.name} › ${c.name}` : c.name);
  const q = norm(query.trim());
  const matches = q ? categories.filter(c => norm(pathOf(c)).includes(q)).slice(0, 24) : [];
  const openSubs = openParent ? subsOf(openParent) : [];
  const openObj = openParent ? byId.get(openParent) : null;

  return (
    <div className="kx-catgrid space-y-3">
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)]" />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Buscar categoria"
          className="w-full rounded-full bg-[var(--kaxxa-surface-muted)] py-2.5 pl-9 pr-9 text-[13px] text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--kaxxa-accent)]/30"
        />
        {query && (
          <button type="button" aria-label="Limpar busca" onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)]">
            <X size={14} />
          </button>
        )}
      </div>

      {q ? (
        <div className="flex flex-wrap gap-1.5">
          {matches.length === 0 && <p className="py-2 text-[12.5px] text-[var(--kaxxa-muted)]">Nada encontrado para &ldquo;{query}&rdquo;.</p>}
          {matches.map(c => (
            <button key={c.id} type="button" onClick={() => { pick(c); setQuery(''); }} className={`kx-catchip ${c.name === value ? 'is-on' : ''}`} style={c.name === value ? { background: accent } : undefined}>
              {pathOf(c)}
            </button>
          ))}
        </div>
      ) : (
        <>
          {recent.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5" style={{ scrollbarWidth: 'none' }}>
              {recent.map(n => {
                const c = categories.find(x => x.name === n)!;
                return (
                  <button key={n} type="button" onClick={() => pick(c)} className={`kx-catchip shrink-0 ${n === value ? 'is-on' : ''}`} style={n === value ? { background: accent } : undefined}>
                    {n}
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {parents.map(p => {
              const on = selectedParentId === p.id;
              const open = openParent === p.id;
              const count = subsOf(p.id).length;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    if (count === 0) pick(p);
                    else {
                      setOpenParent(open ? null : p.id);
                      if (!on) pick(p);
                    }
                  }}
                  className={`kx-cattile ${on ? 'is-on' : ''} ${open ? 'is-open' : ''}`}
                  style={on ? { borderColor: accent } : undefined}
                >
                  <span className="kx-catinitial" style={on ? { background: accent, color: '#fff' } : undefined}>{p.name.slice(0, 1).toUpperCase()}</span>
                  <span className="truncate">{p.name}</span>
                  {count > 0 && <small>{count} sub</small>}
                </button>
              );
            })}
          </div>

          {openObj && openSubs.length > 0 && (
            <div className="rounded-2xl bg-[var(--kaxxa-surface-muted)] p-2.5">
              <p className="mb-2 px-0.5 text-[11.5px] text-[var(--kaxxa-muted)]">Subcategoria de {openObj.name}</p>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => pick(openObj)} className={`kx-catchip ${value === openObj.name ? 'is-on' : ''}`} style={value === openObj.name ? { background: accent } : undefined}>
                  {value === openObj.name && <Check size={12} />}Geral
                </button>
                {openSubs.map(s => (
                  <button key={s.id} type="button" onClick={() => pick(s)} className={`kx-catchip ${value === s.name ? 'is-on' : ''}`} style={value === s.name ? { background: accent } : undefined}>
                    {value === s.name && <Check size={12} />}{s.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
