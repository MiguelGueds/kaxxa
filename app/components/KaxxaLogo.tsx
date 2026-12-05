import React from 'react';

/**
 * Ícone oficial Kaxxa (BR2 — Bloco Caixa + Curva Exponencial)
 * Uso: favicon, app icon, Instagram, selo isolado e tela de login.
 * Suporta `animated` para desenhar a curva exponencial com fluidez.
 */
export function KaxxaKLogo({
  size = 28,
  className = '',
  fgColor,
  accentColor,
  animated = false,
}: {
  size?: number;
  className?: string;
  fgColor?: string;
  accentColor?: string;
  animated?: boolean;
}) {
  const strokeFg = fgColor || 'currentColor';
  const strokeAccent = accentColor || '#22C55E';

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none text-[#0D1613] dark:text-[#F0F5F3] ${className}`}
      style={{ width: size, height: size }}
      aria-label="Kaxxa Ícone"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full block overflow-visible"
      >
        <path
          d="M6 11 C6 8.2 8.2 6 11 6 H25 C27.8 6 30 8.2 30 11 V11.5 C23.5 19.5 16.5 23 6 24 V11 Z"
          fill={strokeFg}
          opacity="0.22"
          className={animated ? 'kaxxa-icon-block-top' : undefined}
        />
        <path
          d="M6 25.5 C17 24.5 24 20.5 30 12.8 V25 C30 27.8 27.8 30 25 30 H11 C8.2 30 6 27.8 6 25.5 Z"
          fill={strokeFg}
          className={animated ? 'kaxxa-icon-block-bottom' : undefined}
        />
        <path
          d="M6.5 22.8 C16.5 21.8 23 18 29.5 10"
          stroke={strokeAccent}
          strokeWidth="3.4"
          strokeLinecap="round"
          pathLength={animated ? 1 : undefined}
          className={animated ? 'kaxxa-icon-curve-draw' : undefined}
        />
        <circle
          cx="29.2"
          cy="10"
          r="2.2"
          fill={strokeAccent}
          className={animated ? 'kaxxa-icon-dot-pop' : undefined}
        />
      </svg>
    </span>
  );
}

/**
 * Logo oficial Kaxxa (L8 — Fluxo S Amplo, monocromática pura)
 * Uso: topo do sistema SaaS, Landing Page, Login e Planos.
 * Suporta `animated` para entrada coreografada desenhando cada traço e iluminando o Fluxo S.
 */
export function KaxxaWordmark({
  size = 24,
  className = '',
  textColor = '',
  animated = false,
  accentPulse = false,
}: {
  size?: number;
  className?: string;
  textColor?: string;
  fillColor?: string;
  accentColor?: string;
  animated?: boolean;
  accentPulse?: boolean;
}) {
  const colorClass = textColor || 'text-[#0D1613] dark:text-[#F0F5F3]';

  return (
    <span
      className={`group/logo inline-flex items-center shrink-0 select-none ${colorClass} ${className}`}
      style={{ height: size }}
      aria-label="kaxxa"
    >
      <svg
        viewBox="0 0 176 44"
        style={{ height: size, width: 'auto', display: 'block' }}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        {/* k */}
        <path
          d="M8 6 V38"
          stroke="currentColor"
          strokeWidth="3.7"
          strokeLinecap="round"
          pathLength={animated ? 1 : undefined}
          className={animated ? 'kaxxa-logo-stroke kaxxa-logo-d1' : undefined}
        />
        <path
          d="M24 15.5 L10.2 26.5 L24.8 38"
          stroke="currentColor"
          strokeWidth="3.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={animated ? 1 : undefined}
          className={animated ? 'kaxxa-logo-stroke kaxxa-logo-d2' : undefined}
        />
        {/* a */}
        <circle
          cx="45.5"
          cy="26.5"
          r="11.3"
          stroke="currentColor"
          strokeWidth="3.7"
          pathLength={animated ? 1 : undefined}
          className={animated ? 'kaxxa-logo-stroke kaxxa-logo-d3' : undefined}
        />
        <path
          d="M56.8 15.5 V38"
          stroke="currentColor"
          strokeWidth="3.7"
          strokeLinecap="round"
          pathLength={animated ? 1 : undefined}
          className={animated ? 'kaxxa-logo-stroke kaxxa-logo-d3' : undefined}
        />
        {/* xx — Fluxo S Amplo (L8) */}
        <path
          d="M70 15.5 L88 37.5"
          stroke="currentColor"
          strokeWidth="3.7"
          strokeLinecap="round"
          pathLength={animated ? 1 : undefined}
          className={animated ? 'kaxxa-logo-stroke kaxxa-logo-d4' : undefined}
        />
        <path
          d="M111 15.5 L129 37.5"
          stroke="currentColor"
          strokeWidth="3.7"
          strokeLinecap="round"
          pathLength={animated ? 1 : undefined}
          className={animated ? 'kaxxa-logo-stroke kaxxa-logo-d5' : undefined}
        />
        <path
          d="M70 37.5 C80 26 86 15.5 94 15.5 C103 15.5 96 37.5 105 37.5 C113 37.5 119 27 129 15.5"
          stroke="currentColor"
          strokeWidth="3.7"
          strokeLinecap="round"
          pathLength={animated ? 1 : undefined}
          className={animated ? 'kaxxa-logo-stroke kaxxa-logo-s' : undefined}
        />
        {/* Feixe esmeralda percorrendo o Fluxo S (na entrada ou continuamente se accentPulse) */}
        {(animated || accentPulse) && (
          <path
            d="M70 37.5 C80 26 86 15.5 94 15.5 C103 15.5 96 37.5 105 37.5 C113 37.5 119 27 129 15.5"
            stroke="#22C55E"
            strokeWidth="3.9"
            strokeLinecap="round"
            pathLength={1}
            className={accentPulse ? 'kaxxa-logo-s-loop' : 'kaxxa-logo-s-glint'}
          />
        )}
        {/* a */}
        <circle
          cx="152"
          cy="26.5"
          r="11.3"
          stroke="currentColor"
          strokeWidth="3.7"
          pathLength={animated ? 1 : undefined}
          className={animated ? 'kaxxa-logo-stroke kaxxa-logo-d6' : undefined}
        />
        <path
          d="M163.3 15.5 V38"
          stroke="currentColor"
          strokeWidth="3.7"
          strokeLinecap="round"
          pathLength={animated ? 1 : undefined}
          className={animated ? 'kaxxa-logo-stroke kaxxa-logo-d6' : undefined}
        />
      </svg>
    </span>
  );
}

export function KaxxaLogo({
  size = 24,
  className = '',
  textColor = '',
  animated = false,
  accentPulse = false,
}: {
  size?: number;
  className?: string;
  textColor?: string;
  animated?: boolean;
  accentPulse?: boolean;
}) {
  return (
    <KaxxaWordmark
      size={size}
      className={className}
      textColor={textColor}
      animated={animated}
      accentPulse={accentPulse}
    />
  );
}

// Aliases para retrocompatibilidade em todo o sistema
export const OctaMindLogo = KaxxaLogo;
export const GedisLogo = KaxxaLogo;
export const KapitolLogo = KaxxaLogo;
export const LogoXXAero = KaxxaKLogo;
