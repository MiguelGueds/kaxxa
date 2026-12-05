'use client';

import React, { useEffect, useRef } from 'react';
import { useTheme } from '@/app/contexts/ThemeContext';

/**
 * Fundo estático da Kaxxa — malha topográfica em perspectiva.
 *
 * - Parte superior limpa e arejada para máxima legibilidade do texto.
 * - Parte inferior com superfície topográfica 3D em perspectiva (16 curvas fluidas +
 *   meridianos arquitetônicos sutis em tons índigo).
 * - Calibrado sob medida para ambos os modos:
 *   • Escuro: azul-noite com malha lavanda discreta.
 *   • Claro: lavanda clara com traços finos em índigo.
 */
export function KaxxaFlowCanvas({ className = '' }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;

    const initSize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(rect.width, 320);
      height = Math.max(rect.height, 320);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    initSize();
    const isDark = theme === 'dark';
    const ROWS = 16;
    const COLS = 44;

    const drawFrame = () => {
      const t = 0;
      ctx.clearRect(0, 0, width, height);

      // 1. Base editorial limpa (sem manchas verdes sobre o texto)
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      if (isDark) {
        bgGrad.addColorStop(0, '#0D1020');
        bgGrad.addColorStop(0.55, '#101326');
        bgGrad.addColorStop(1, '#0D1020');
      } else {
        bgGrad.addColorStop(0, '#FCFCFF');
        bgGrad.addColorStop(0.55, '#F4F5FB');
        bgGrad.addColorStop(1, '#EBEBF6');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. Iluminação arquitetônica sutil concentrada na linha do horizonte inferior
      const hx = width * 0.5;
      const hy = height * 0.72;
      const horizonGlow = ctx.createRadialGradient(hx, hy, 10, hx, hy, Math.max(width, height) * 0.52);
      if (isDark) {
        horizonGlow.addColorStop(0, 'rgba(109, 92, 231, 0.16)');
        horizonGlow.addColorStop(0.42, 'rgba(81, 68, 196, 0.06)');
        horizonGlow.addColorStop(1, 'rgba(13, 16, 32, 0)');
      } else {
        horizonGlow.addColorStop(0, 'rgba(109, 92, 231, 0.10)');
        horizonGlow.addColorStop(0.45, 'rgba(255, 255, 255, 0.45)');
        horizonGlow.addColorStop(1, 'rgba(244, 245, 251, 0)');
      }
      ctx.fillStyle = horizonGlow;
      ctx.fillRect(0, 0, width, height);

      // 3. Cálculo da malha topográfica 3D em perspectiva
      const grid: { x: number; y: number }[][] = [];
      const tiltX = 0;
      const tiltY = 0;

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
          mGrad.addColorStop(1, 'rgba(139, 124, 255, 0.09)');
        } else {
          mGrad.addColorStop(0, 'rgba(38, 38, 57, 0)');
          mGrad.addColorStop(0.5, 'rgba(38, 38, 57, 0.045)');
          mGrad.addColorStop(1, 'rgba(81, 68, 196, 0.08)');
        }
        ctx.strokeStyle = mGrad;
        ctx.lineWidth = 0.85;
        ctx.stroke();
      });

      // 5. Curvas horizontais topográficas em tons neutros e índigo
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
          const rgb = isHighlightRow ? '139, 124, 255' : p > 0.55 ? '109, 92, 231' : '226, 232, 240';
          lineGrad.addColorStop(0, `rgba(${rgb}, 0)`);
          lineGrad.addColorStop(0.18, `rgba(${rgb}, ${alpha * 0.65})`);
          lineGrad.addColorStop(0.5, `rgba(${rgb}, ${alpha})`);
          lineGrad.addColorStop(0.82, `rgba(${rgb}, ${alpha * 0.65})`);
          lineGrad.addColorStop(1, `rgba(${rgb}, 0)`);
        } else {
          const alpha = isHighlightRow ? 0.18 + p * 0.20 : 0.055 + p * 0.10;
          const rgb = isHighlightRow ? '81, 68, 196' : p > 0.55 ? '109, 92, 231' : '38, 38, 57';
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

    };

    const resizeCanvas = () => {
      initSize();
      drawFrame();
    };

    drawFrame();
    window.addEventListener('resize', resizeCanvas);

    return () => {
      window.removeEventListener('resize', resizeCanvas);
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
