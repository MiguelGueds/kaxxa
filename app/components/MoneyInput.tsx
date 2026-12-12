'use client';

import type { InputHTMLAttributes } from 'react';

/*
  Campo de valor em reais com vírgula e ponto automáticos, como nos apps de banco:
  a pessoa digita só números e eles entram pelos centavos (1 → 0,01 · 1234 → 12,34 · 123456 → 1.234,56).
  O valor devolvido em onChange é "1234.56" (ponto decimal, sem milhar), o mesmo formato
  que os formulários já sabiam ler; por isso o evento imita { target: { value } }.
*/

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: string | number | null | undefined;
  onChange: (e: { target: { value: string } }) => void;
};

/** Lê "1234.56", "1.234,56", "1234,5" ou número. */
export function parseMoneyValue(v: string | number | null | undefined): number {
  if (v === null || v === undefined || v === '') return NaN;
  if (typeof v === 'number') return v;
  const s = v.trim();
  return parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
}

export function formatMoneyInput(n: number): string {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function MoneyInput({ value, onChange, placeholder = '0,00', ...rest }: Props) {
  const n = parseMoneyValue(value);
  const shown = Number.isFinite(n) ? formatMoneyInput(Math.abs(n)) : '';
  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder={placeholder}
      value={shown}
      onChange={e => {
        const digits = e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 13);
        onChange({ target: { value: digits ? (parseInt(digits, 10) / 100).toFixed(2) : '' } });
      }}
    />
  );
}
