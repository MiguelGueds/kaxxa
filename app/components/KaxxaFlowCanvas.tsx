'use client';

import React, { useEffect, useRef } from 'react';
import { useTheme } from '@/app/contexts/ThemeContext';

/**
 * Fundo animado autoral 60fps da Kaxxa — Malha Topográfica de Fluxo 3D.
 *
 * - Parte superior limpa e arejada para máxima legibilidade do texto.
 * - Parte inferior com superfície topográfica 3D em perspectiva (16 curvas fluidas +
 *   meridianos arquitetônicos sutis + pulsos luminosos esmeralda deslizando em profundidade).
 * - Calibrado sob medida para ambos os modos:
 *   • Escuro: grafite profundo (#060807) com malha prata/esmeralda luminosa.
 *   • Claro: alabastro puro (#F8FAF8) com traços finos grafite/esmeralda de alta precisão.
 */
export function KaxxaFlowCanvas({ className = '' }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;

    const pointer = { x: 0.5, y: 0.5, targetX: 0.5, targetY: 0.5 };

    const initSize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(rect.width, 320);
      height = Math.max(rect.height, 320);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const handlePointerMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        pointer.targetX = (e.clientX - rect.left) / rect.width;
        pointer.targetY = (e.clientY - rect.top) / rect.height;
      }
    };

    initSize();
    window.addEventListener('resize', initSize);
    window.addEventListener('mousemove', handlePointerMove, { passive: true });

    const isDark = theme === 'dark';
    const ROWS = 16;
    const COLS = 44;

    const drawFrame = (timeMs: number) => {
      const t = timeMs * 0.00058;
      pointer.x += (pointer.targetX - pointer.x) * 0.045;
      pointer.y += (pointer.targetY - pointer.y) * 0.045;

      ctx.clearRect(0, 0, width, height);

      // 1. Base editorial limpa (sem manchas verdes sobre o texto)
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      if (isDark) {
        bgGrad.addColorStop(0, '#050706');
        bgGrad.addColorStop(0.55, '#080B09');
        bgGrad.addColorStop(1, '#050806');
      } else {
        bgGrad.addColorStop(0, '#F9FAF9');
        bgGrad.addColorStop(0.55, '#F3F5F3');
        bgGrad.addColorStop(1, '#ECEFEA');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. Iluminação arquitetônica sutil concentrada na linha do horizonte inferior
      const hx = width * (0.5 + (pointer.x - 0.5) * 0.12);
      const hy = height * 0.72;
      const horizonGlow = ctx.createRadialGradient(hx, hy, 10, hx, hy, Math.max(width, height) * 0.52);
      if (isDark) {
        horizonGlow.addColorStop(0, 'rgba(16, 185, 129, 0.16)');
        horizonGlow.addColorStop(0.42, 'rgba(15, 110, 74, 0.06)');
        horizonGlow.addColorStop(1, 'rgba(5, 8, 6, 0)');
      } else {
        horizonGlow.addColorStop(0, 'rgba(16, 185, 129, 0.10)');
        horizonGlow.addColorStop(0.45, 'rgba(255, 255, 255, 0.45)');
        horizonGlow.addColorStop(1, 'rgba(243, 245, 243, 0)');
      }
      ctx.fillStyle = horizonGlow;
      ctx.fillRect(0, 0, width, height);

      // 3. Cálculo da malha topográfica 3D em perspectiva
      const grid: { x: number; y: number }[][] = [];
      const tiltX = (pointer.x - 0.5) * 34;
      const tiltY = (pointer.y - 0.5) * 18;

      for (let r = 0; r < ROWS; r++) {
        const p = r / (ROWS - 1); // 0 = fundo distante, 1 = primeiro plano
        const perspective = Math.pow(p, 1.48);
        const yBase = height * (0.56 + perspective * 0.46) + tiltY * (0.25 + p * 0.75);
        const amp = (12 + perspective * 32) * (height < 640 ? 0.7 : 1);
        const arch = Math.min(height * 0.075, 68) * (1 - p * 0.45);
        const rowPts: { x: number; y: number }[] = [];

        // Expansão horizontal em perspectiva conforme se aproxima
        const spread = 1.04 + perspective * 0.28;

        for (let c = 0; c <= COLS; c++) {
          const nx = c / COLS;
          const centered = (nx - 0.5) * spread;
          const x = width * (0.5 + centered) + tiltX * p;

          // Onda harmônica orgânica + leve arco central
          const dome = Math.sin(nx * Math.PI) * arch;
          const waveA = Math.sin(nx * Math.PI * 2.6 + t * 1.05 - p * 2.4) * amp;
          const waveB = Math.cos(nx * Math.PI * 4.4 - t * 0.72 + p * 1.7) * (amp * 0.34);
          const y = yBase - dome + waveA + waveB;

          rowPts.push({ x, y });
        }
        grid.push(rowPts);
      }

      // 4. Meridianos sutis em perspectiva (unindo as linhas em malha arquitetônica)
      const meridianIndices = [4, 9, 14, 19, 22, 25, 30, 35, 40];
      meridianIndices.forEach((colIdx) => {
        ctx.beginPath();
        for (let r = 0; r < ROWS; r++) {
          const pt = grid[r][colIdx];
          if (r === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        const mGrad = ctx.createLinearGradient(0, height * 0.52, 0, height);
        if (isDark) {
          mGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
          mGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.05)');
          mGrad.addColorStop(1, 'rgba(52, 211, 153, 0.09)');
        } else {
          mGrad.addColorStop(0, 'rgba(15, 23, 20, 0)');
          mGrad.addColorStop(0.5, 'rgba(15, 23, 20, 0.045)');
          mGrad.addColorStop(1, 'rgba(15, 110, 74, 0.08)');
        }
        ctx.strokeStyle = mGrad;
        ctx.lineWidth = 0.85;
        ctx.stroke();
      });

      // 5. Curvas horizontais topográficas com transição suave de cor (neutro → esmeralda)
      for (let r = 0; r < ROWS; r++) {
        const p = r / (ROWS - 1);
        const pts = grid[r];

        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let c = 1; c < pts.length; c++) {
          const prev = pts[c - 1];
          const curr = pts[c];
          ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
        }

        const isHighlightRow = r === 4 || r === 9 || r === 13;
        const lineGrad = ctx.createLinearGradient(0, 0, width, 0);

        if (isDark) {
          const alpha = isHighlightRow ? 0.24 + p * 0.24 : 0.06 + p * 0.14;
          const rgb = isHighlightRow ? '52, 211, 153' : p > 0.55 ? '16, 185, 129' : '226, 232, 240';
          lineGrad.addColorStop(0, `rgba(${rgb}, 0)`);
          lineGrad.addColorStop(0.18, `rgba(${rgb}, ${alpha * 0.65})`);
          lineGrad.addColorStop(0.5, `rgba(${rgb}, ${alpha})`);
          lineGrad.addColorStop(0.82, `rgba(${rgb}, ${alpha * 0.65})`);
          lineGrad.addColorStop(1, `rgba(${rgb}, 0)`);
        } else {
          const alpha = isHighlightRow ? 0.18 + p * 0.20 : 0.055 + p * 0.10;
          const rgb = isHighlightRow ? '15, 110, 74' : p > 0.55 ? '16, 185, 129' : '15, 23, 20';
          lineGrad.addColorStop(0, `rgba(${rgb}, 0)`);
          lineGrad.addColorStop(0.18, `rgba(${rgb}, ${alpha * 0.65})`);
          lineGrad.addColorStop(0.5, `rgba(${rgb}, ${alpha})`);
          lineGrad.addColorStop(0.82, `rgba(${rgb}, ${alpha * 0.65})`);
          lineGrad.addColorStop(1, `rgba(${rgb}, 0)`);
        }

        ctx.strokeStyle = lineGrad;
        ctx.lineWidth = isHighlightRow ? 1.35 : 0.9;
        ctx.stroke();
      }

      // 6. Pulsos luminosos esmeralda deslizando pelas 3 linhas de destaque
      if (!prefersReduced) {
        const sparkRows = [
          { row: 4, speed: 0.11, offset: 0.12, size: 16 },
          { row: 9, speed: 0.085, offset: 0.58, size: 22 },
          { row: 13, speed: 0.13, offset: 0.34, size: 26 },
        ];

        sparkRows.forEach((s) => {
          const pts = grid[s.row];
          const progress = (t * s.speed + s.offset) % 1;
          const fIdx = progress * (pts.length - 1);
          const i0 = Math.floor(fIdx);
          const i1 = Math.min(i0 + 1, pts.length - 1);
          const frac = fIdx - i0;
          const sx = pts[i0].x + (pts[i1].x - pts[i0].x) * frac;
          const sy = pts[i0].y + (pts[i1].y - pts[i0].y) * frac;

          // Fade suave nas bordas laterais
          const edgeFade = Math.sin(progress * Math.PI);
          if (edgeFade <= 0.02) return;

          const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, s.size);
          if (isDark) {
            halo.addColorStop(0, `rgba(167, 243, 208, ${0.95 * edgeFade})`);
            halo.addColorStop(0.35, `rgba(34, 197, 94, ${0.42 * edgeFade})`);
            halo.addColorStop(1, 'rgba(34, 197, 94, 0)');
          } else {
            halo.addColorStop(0, `rgba(15, 110, 74, ${0.75 * edgeFade})`);
            halo.addColorStop(0.38, `rgba(16, 185, 129, ${0.26 * edgeFade})`);
            halo.addColorStop(1, 'rgba(16, 185, 129, 0)');
          }

          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = isDark
            ? `rgba(236, 253, 245, ${0.95 * edgeFade})`
            : `rgba(15, 110, 74, ${0.9 * edgeFade})`;
          ctx.beginPath();
          ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      if (!prefersReduced) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', initSize);
      window.removeEventListener('mousemove', handlePointerMove);
    };
  }, [theme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 w-full h-full z-0 ${className}`}
    />
  );
}
