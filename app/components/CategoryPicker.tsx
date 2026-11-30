'use client';

import { useState, useMemo, useRef, useEffect } from 'react';
import { Search, ChevronDown, Check, X, FolderOpen, CornerDownRight } from 'lucide-react';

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
  accent?: 'emerald' | 'rose';
}

export function CategoryPicker({
  categories,
  value,
  onChange,
  placeholder = 'Selecionar categoria...',
  accent = 'emerald',
}: CategoryPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 30);
    } else {
      setQuery('');
    }
  }, [open]);

  const byId = useMemo(() => {
    const map = new Map<string, CategoryPickerOption>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const selectedOption = useMemo(() => {
    return categories.find(c => c.name === value) || null;
  }, [categories, value]);

  const selectedParent = useMemo(() => {
    if (!selectedOption?.parentId) return null;
    return byId.get(selectedOption.parentId) || null;
  }, [selectedOption, byId]);

  const grouped = useMemo(() => {
    const parents = categories.filter(c => !c.parentId);
    const childrenMap = new Map<string, CategoryPickerOption[]>();
    const orphans: CategoryPickerOption[] = [];

    for (const c of categories) {
      if (c.parentId) {
        if (byId.has(c.parentId)) {
          const list = childrenMap.get(c.parentId) || [];
          list.push(c);
          childrenMap.set(c.parentId, list);
        } else {
          orphans.push(c);
        }
      }
    }

    const q = query.trim().toLowerCase();
    const result: { parent: CategoryPickerOption; children: CategoryPickerOption[] }[] = [];

    for (const parent of [...parents, ...orphans]) {
      const subs = childrenMap.get(parent.id) || [];
      if (!q) {
        result.push({ parent, children: subs });
        continue;
      }
      const parentMatch = parent.name.toLowerCase().includes(q);
      const matchingSubs = subs.filter(s => s.name.toLowerCase().includes(q));
      if (parentMatch) {
        result.push({ parent, children: subs });
      } else if (matchingSubs.length > 0) {
        result.push({ parent, children: matchingSubs });
      }
    }

    return result;
  }, [categories, byId, query]);

  const activeBadgeClass =
    accent === 'rose'
      ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/30'
      : 'bg-[#0F6E4A]/12 text-[#0F6E4A] dark:text-[#34D399] border-[#0F6E4A]/30';

  const activeDotClass = accent === 'rose' ? 'bg-rose-500' : 'bg-[#0F6E4A] dark:bg-[#22C55E]';

  return (
    <div className="space-y-1.5">
      {/* Trigger compacto */}
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className={`w-full rounded-xl bg-[var(--kaxxa-surface-muted)] border px-3 py-2.5 text-left flex items-center justify-between gap-2 transition-all ${
          open
            ? 'border-[#0F6E4A] ring-2 ring-[#0F6E4A]/15'
            : 'border-[var(--kaxxa-border)] hover:border-[#0F6E4A]/40'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${selectedOption ? activeDotClass : 'bg-slate-400'}`} />
          {selectedOption ? (
            <div className="flex items-center gap-1.5 min-w-0 text-xs">
              {selectedParent && (
                <>
                  <span className="text-[var(--kaxxa-muted)] truncate max-w-[110px]">{selectedParent.name}</span>
                  <span className="text-[var(--kaxxa-muted)] opacity-60">›</span>
                </>
              )}
              <span className="font-semibold text-[var(--kaxxa-ink)] truncate">{selectedOption.name}</span>
            </div>
          ) : (
            <span className="text-xs text-[var(--kaxxa-muted)] truncate">{placeholder}</span>
          )}
        </div>
        <ChevronDown
          size={14}
          className={`text-[var(--kaxxa-muted)] shrink-0 transition-transform ${open ? 'rotate-180 text-[#0F6E4A]' : ''}`}
        />
      </button>

      {/* Painel expansível inline com busca instantânea */}
      {open && (
        <div className="rounded-2xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] shadow-lg overflow-hidden">
          <div className="p-2 border-b border-[var(--kaxxa-border)] bg-[var(--kaxxa-surface-muted)]">
            <div className="relative">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] pointer-events-none"
              />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Buscar categoria ou subcategoria..."
                className="w-full rounded-xl bg-[var(--kaxxa-surface)] border border-[var(--kaxxa-border)] pl-8 pr-7 py-1.5 text-xs text-[var(--kaxxa-ink)] placeholder:text-[var(--kaxxa-muted)] focus:outline-none focus:border-[#0F6E4A]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--kaxxa-muted)] hover:text-[var(--kaxxa-ink)]"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-52 overflow-y-auto p-1.5 space-y-1">
            {grouped.length === 0 ? (
              <div className="py-5 text-center text-xs text-[var(--kaxxa-muted)]">
                Nenhuma categoria encontrada para &ldquo;{query}&rdquo;
              </div>
            ) : (
              grouped.map(({ parent, children }) => {
                const isParentSelected = value === parent.name;
                return (
                  <div key={parent.id} className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onChange(parent.name, parent);
                        setOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-xl text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                        isParentSelected
                          ? 'bg-[#0F6E4A] text-white font-semibold'
                          : 'text-[var(--kaxxa-ink)] hover:bg-[var(--kaxxa-surface-muted)] font-semibold'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <FolderOpen size={12} className={isParentSelected ? 'text-emerald-200' : 'text-[var(--kaxxa-muted)]'} />
                        <span className="truncate">{parent.name}</span>
                      </span>
                      {isParentSelected && <Check size={13} className="shrink-0" />}
                    </button>

                    {children.length > 0 && (
                      <div className="pl-3 flex flex-wrap gap-1 pt-0.5 pb-1">
                        {children.map(sub => {
                          const isSubSelected = value === sub.name;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => {
                                onChange(sub.name, sub);
                                setOpen(false);
                              }}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border transition-all ${
                                isSubSelected
                                  ? `${activeBadgeClass} font-semibold`
                                  : 'bg-[var(--kaxxa-surface-muted)] border-[var(--kaxxa-border)] text-[var(--kaxxa-ink)] hover:border-[#0F6E4A]/50'
                              }`}
                            >
                              <CornerDownRight size={10} className="opacity-60 shrink-0" />
                              <span>{sub.name}</span>
                              {isSubSelected && <Check size={10} className="shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
