'use client';

import React, { useEffect, useState } from 'react';
import { PixIcon } from './PixLogo';
import {
  CustomBankLogo,
  fetchCustomBankLogos,
  findMatchingCustomLogo,
  getCachedCustomBankLogos,
  subscribeCustomBankLogos,
} from '@/lib/services/bankLogos';

interface BankLogoProps {
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

// Mapeamento completo de nomes e variações para os arquivos PNG na pasta /logos/bancos/
function getBankSlug(rawName: string): string {
  const n = (rawName || '').toLowerCase().trim();

  // Mapeamentos específicos dos arquivos presentes em public/logos/bancos/
  if (n.includes('99') || n.includes('99pay') || n.includes('99bank')) return '99bank';
  if (n.includes('ourocard')) return 'ourocard';
  if (n.includes('brasil') || n.includes('bb') || n.includes('bancodobrasil')) return 'bancodobrasil';
  if (n.includes('btg')) return 'btg';
  if (n.includes('caixa') || n.includes('cef')) return 'caixa';
  if (n.includes('c&a') || n.includes('ceapay') || n.includes('cea')) return 'ceapay';
  if (n.includes('daycoval')) return 'daycoval';
  if (n.includes('emmanuelle')) return 'emmanuelle';
  if (n.includes('inter')) return 'inter';
  if (n.includes('itaú') || n.includes('itau') || n.includes('personnalité') || n.includes('personnalite')) return 'itau';
  if (n.includes('mercado pago') || n.includes('mercadopago') || n.includes('mp')) return 'mercadopago';
  if (n.includes('nubank') || n.includes('nu ') || n.includes('ultravioleta') || n === 'nu') return 'nubank';
  if (n.includes('picpay') || n.includes('pic pay')) return 'picpay';
  if (n.includes('recargapay') || n.includes('recarga pay')) return 'recargapay';
  if (n.includes('renner') || n.includes('realize')) return 'renner';
  if (n.includes('riachuelo') || n.includes('midway')) return 'riachuelo';
  if (n.includes('santander')) return 'santander';
  if (n.includes('sofisa')) return 'sofisa';

  // Outros bancos comuns (caso sejam adicionados futuramente)
  if (n.includes('bradesco')) return 'bradesco';
  if (n.includes('xp')) return 'xp';
  if (n.includes('c6')) return 'c6';
  if (n.includes('safra')) return 'safra';
  if (n.includes('sicoob')) return 'sicoob';
  if (n.includes('sicredi')) return 'sicredi';

  return n.replace(/[^a-z0-9]/g, '');
}

// Configuração visual de cores e iniciais de fallback caso a imagem falhe
function getBankBadgeConfig(rawName: string): { label: string; bg: string; text: string } {
  const n = (rawName || '').toLowerCase().trim();

  if (n.includes('santander')) return { label: 'S', bg: 'bg-[#EC0000]', text: 'text-white' };
  if (n.includes('itaú') || n.includes('itau') || n.includes('personnalité')) return { label: 'IT', bg: 'bg-[#EC7000]', text: 'text-white' };
  if (n.includes('nubank') || n.includes('nu ') || n.includes('ultravioleta')) return { label: 'NU', bg: 'bg-[#820AD1]', text: 'text-white' };
  if (n.includes('bradesco')) return { label: 'B', bg: 'bg-[#CC092F]', text: 'text-white' };
  if (n.includes('xp')) return { label: 'XP', bg: 'bg-[#15171D]', text: 'text-white' };
  if (n.includes('btg')) return { label: 'BTG', bg: 'bg-[#0B1E36]', text: 'text-white' };
  if (n.includes('inter')) return { label: 'IN', bg: 'bg-[#FF7A00]', text: 'text-white' };
  if (n.includes('c6')) return { label: 'C6', bg: 'bg-[#242424]', text: 'text-white' };
  if (n.includes('mercado pago') || n.includes('mercadopago') || n.includes('mp')) return { label: 'MP', bg: 'bg-[#009EE3]', text: 'text-white' };
  if (n.includes('caixa')) return { label: 'CX', bg: 'bg-[#005CA9]', text: 'text-white' };
  if (n.includes('brasil') || n.includes('bb') || n.includes('ourocard')) return { label: 'BB', bg: 'bg-[#F8D117]', text: 'text-[#003882]' };
  if (n.includes('picpay')) return { label: 'PP', bg: 'bg-[#11C76F]', text: 'text-white' };
  if (n.includes('daycoval')) return { label: 'DY', bg: 'bg-[#003865]', text: 'text-white' };
  if (n.includes('sofisa')) return { label: 'SF', bg: 'bg-[#E30613]', text: 'text-white' };
  if (n.includes('renner')) return { label: 'RN', bg: 'bg-[#CC0000]', text: 'text-white' };
  if (n.includes('riachuelo')) return { label: 'RH', bg: 'bg-[#1E1E1E]', text: 'text-white' };
  if (n.includes('magalu') || n.includes('luiza')) return { label: 'ML', bg: 'bg-[#0086FF]', text: 'text-white' };
  if (n.includes('will')) return { label: 'will', bg: 'bg-[#FFD700]', text: 'text-[#111827]' };
  if (n.includes('neon')) return { label: 'NE', bg: 'bg-[#00A8E8]', text: 'text-white' };
  if (n.includes('pan')) return { label: 'PAN', bg: 'bg-[#00AEEF]', text: 'text-white' };
  if (n.includes('digio')) return { label: 'DG', bg: 'bg-[#1B3B82]', text: 'text-white' };
  if (n.includes('carrefour')) return { label: 'CF', bg: 'bg-[#004E9A]', text: 'text-white' };
  if (n.includes('atacad')) return { label: 'AT', bg: 'bg-[#F58220]', text: 'text-white' };
  if (n.includes('amazon')) return { label: 'AZ', bg: 'bg-[#232F3E]', text: 'text-[#FF9900]' };
  if (n.includes('casas bahia') || n.includes('bahia')) return { label: 'CB', bg: 'bg-[#0033C6]', text: 'text-white' };
  if (n.includes('samsung')) return { label: 'SM', bg: 'bg-[#1428A0]', text: 'text-white' };
  if (n.includes('hipercard')) return { label: 'HC', bg: 'bg-[#B3131B]', text: 'text-white' };
  if (n.includes('amex') || n.includes('american')) return { label: 'AX', bg: 'bg-[#016FD0]', text: 'text-white' };
  if (n.includes('azul')) return { label: 'AZ', bg: 'bg-[#003DA5]', text: 'text-white' };
  if (n.includes('latam')) return { label: 'LA', bg: 'bg-[#1B0088]', text: 'text-white' };
  if (n.includes('smiles')) return { label: 'SM', bg: 'bg-[#FF5A00]', text: 'text-white' };
  if (n.includes('99')) return { label: '99', bg: 'bg-[#FFDE00]', text: 'text-black' };

  // Fallback genérico
  const initials = (rawName || 'BK')
    .split(' ')
    .map(w => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return { label: initials || 'B', bg: 'bg-[#181A20]', text: 'text-blue-400' };
}

export function BankLogo({ name, size = 'md', className = '' }: BankLogoProps) {
  const [imgError, setImgError] = useState(false);
  const [customImgError, setCustomImgError] = useState(false);
  const [customLogos, setCustomLogos] = useState<CustomBankLogo[]>(() => getCachedCustomBankLogos());

  useEffect(() => {
    setImgError(false);
    setCustomImgError(false);
  }, [name]);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeCustomBankLogos(logos => {
      if (active) {
        setCustomLogos(logos);
        setCustomImgError(false);
      }
    });
    fetchCustomBankLogos().then(logos => {
      if (active && logos.length > 0) {
        setCustomLogos(logos);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const lower = (name || '').toLowerCase().trim();
  const slug = getBankSlug(name);
  const badgeConfig = getBankBadgeConfig(name);
  const matchedCustomLogo = findMatchingCustomLogo(name, customLogos);

  // Dimensões arredondadas (rounded-full) com proporção 1:1 e padding interno de encaixe perfeito
  const sizeConfig = {
    xs: { wrapper: 'w-6 h-6 min-w-[24px] min-h-[24px] p-0.5', text: 'text-[9px]' },
    sm: { wrapper: 'w-8 h-8 min-w-[32px] min-h-[32px] p-1', text: 'text-[11px]' },
    md: { wrapper: 'w-10 h-10 min-w-[40px] min-h-[40px] p-1.5', text: 'text-xs' },
    lg: { wrapper: 'w-12 h-12 min-w-[48px] min-h-[48px] p-2', text: 'text-sm' },
    xl: { wrapper: 'w-16 h-16 min-w-[64px] min-h-[64px] p-2.5', text: 'text-base' },
  }[size];

  // 0. Prioridade máxima: logo global enviado pela conta administradora (puxa automático para todos os usuários)
  if (matchedCustomLogo && !customImgError) {
    return (
      <div
        className={`rounded-full aspect-square shrink-0 flex items-center justify-center overflow-hidden ${sizeConfig.wrapper} ${className}`}
        title={name}
      >
        <img
          src={matchedCustomLogo.imageUrl}
          alt={name}
          className="w-full h-full object-cover rounded-full select-none pointer-events-none"
          onError={() => setCustomImgError(true)}
        />
      </div>
    );
  }

  // Logos vetoriais dedicados para bandeiras e cartões sem PNG local (ex: Magalu, Mastercard, Visa, Elo)
  if (lower.includes('magalu') || lower.includes('luiza')) {
    return (
      <div
        className={`rounded-full aspect-square shrink-0 flex items-center justify-center bg-[#0086FF] border border-[#0086FF]/30 shadow-xs select-none ${sizeConfig.wrapper} ${className}`}
        title={name}
      >
        <svg viewBox="0 0 32 32" className="w-full h-full">
          <text
            x="16"
            y="21"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontWeight="900"
            fontSize="15"
            letterSpacing="-0.8"
          >
            M
          </text>
          <path d="M8 24.5 Q16 27.5 24 24.5" stroke="#FFDE00" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  if (lower === 'mastercard' || lower.startsWith('mastercard ') || lower.includes('master ')) {
    return (
      <div
        className={`rounded-full aspect-square shrink-0 flex items-center justify-center bg-[#14171A] border border-white/10 shadow-xs select-none ${sizeConfig.wrapper} ${className}`}
        title={name}
      >
        <svg viewBox="0 0 32 32" className="w-full h-full">
          <circle cx="12.2" cy="16" r="7.2" fill="#EB001B" />
          <circle cx="19.8" cy="16" r="7.2" fill="#F79E1B" fillOpacity="0.9" />
        </svg>
      </div>
    );
  }

  if (lower === 'visa' || lower.startsWith('visa ')) {
    return (
      <div
        className={`rounded-full aspect-square shrink-0 flex items-center justify-center bg-[#1A1F71] border border-[#1A1F71]/30 shadow-xs select-none ${sizeConfig.wrapper} ${className}`}
        title={name}
      >
        <svg viewBox="0 0 32 32" className="w-full h-full">
          <text
            x="16"
            y="20"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="system-ui, sans-serif"
            fontStyle="italic"
            fontWeight="900"
            fontSize="10.5"
          >
            VISA
          </text>
        </svg>
      </div>
    );
  }

  if (lower === 'elo' || lower.startsWith('elo ')) {
    return (
      <div
        className={`rounded-full aspect-square shrink-0 flex items-center justify-center bg-[#111827] border border-white/10 shadow-xs select-none ${sizeConfig.wrapper} ${className}`}
        title={name}
      >
        <svg viewBox="0 0 32 32" className="w-full h-full">
          <circle cx="10" cy="16" r="3.4" fill="#FFCB05" />
          <circle cx="16" cy="16" r="3.4" fill="#00A4E0" />
          <circle cx="22" cy="16" r="3.4" fill="#EF4123" />
        </svg>
      </div>
    );
  }

  // Se o método for PIX, renderiza o logo oficial vetorial do Banco Central
  if ((name || '').toLowerCase().includes('pix')) {
    const iconSize = {
      xs: 12,
      sm: 16,
      md: 20,
      lg: 24,
      xl: 32,
    }[size];
    return (
      <div 
        className={`rounded-full aspect-square shrink-0 flex items-center justify-center bg-[#32BCAD]/15 border border-[#32BCAD]/30 shadow-2xs ${sizeConfig.wrapper} ${className}`}
        title={name}
      >
        <PixIcon size={iconSize} color="#008A7C" />
      </div>
    );
  }

  // 1. Se existir imagem PNG na pasta /logos/bancos/, renderiza limpo sem bordas externas
  if (!imgError && slug) {
    return (
      <div 
        className={`rounded-full aspect-square shrink-0 flex items-center justify-center overflow-hidden ${sizeConfig.wrapper} ${className}`}
        title={name}
      >
        <img
          src={`/logos/bancos/${slug}.png`}
          alt={name}
          className="w-full h-full object-cover rounded-full select-none pointer-events-none"
          onError={() => setImgError(true)}
        />
      </div>
    );
  }

  // 2. Fallback: Badge limpo sem borda externa
  return (
    <div 
      className={`rounded-full aspect-square shrink-0 flex items-center justify-center font-bold select-none tracking-tight ${sizeConfig.wrapper} ${sizeConfig.text} ${badgeConfig.bg} ${badgeConfig.text} ${className}`} 
      title={name}
    >
      {badgeConfig.label}
    </div>
  );
}
