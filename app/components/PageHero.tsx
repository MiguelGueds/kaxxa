'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/* Topo padrão das páginas, no mesmo modelo do Início: título, número principal grande,
   uma linha de contexto, botões em pílula e (opcional) indicadores ao lado. */

export type HeroAction = {
  label: string;
  icon?: LucideIcon;
  href?: string;
  onClick?: () => void;
};

export type HeroStat = { label: string; value: ReactNode; tone?: 'good' | 'warn'; wide?: boolean; hint?: string };

export function PageHero({ title, label, value, sub, actions = [], stats = [], extra }: {
  title: string;
  extra?: ReactNode;
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  actions?: HeroAction[];
  stats?: HeroStat[];
}) {
  return (
    <header className="kx-hero">
      <div className="kx-hero-main">
        <h1 className="kx-hero-title">{title}</h1>
        <small>{label}</small>
        <b>{value}</b>
        {sub && <p>{sub}</p>}
        {extra}
        {actions.length > 0 && (
          <div className="kxm-actions mt-4">
            {actions.map(a => {
              const inner = (
                <>
                  {a.icon && <a.icon size={16} strokeWidth={2.2} />}
                  {a.label}
                </>
              );
              return a.href ? (
                <Link key={a.label} href={a.href} className="kxm-pill">{inner}</Link>
              ) : (
                <button key={a.label} type="button" onClick={a.onClick} className="kxm-pill">{inner}</button>
              );
            })}
          </div>
        )}
      </div>
      {stats.length > 0 && (
        <dl className="kx-hero-stats">
          {stats.map(s => (
            <div key={s.label} className={s.wide ? 'is-wide' : undefined}>
              <dt>{s.label}</dt>
              <dd style={s.tone ? { color: s.tone === 'good' ? 'var(--kx-good)' : 'var(--kx-warn)' } : undefined}>{s.value}</dd>
              {s.hint && <p className="kx-hero-hint">{s.hint}</p>}
            </div>
          ))}
        </dl>
      )}
    </header>
  );
}
