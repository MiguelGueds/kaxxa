'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isChunkError =
    error?.name === 'ChunkLoadError' ||
    /Loading chunk \d+ failed|Failed to fetch dynamically imported module|ChunkLoadError/i.test(
      error?.message || ''
    );

  useEffect(() => {
    console.error(error);
    if (isChunkError && typeof window !== 'undefined') {
      const lastReload = Number(sessionStorage.getItem('kaxxa_chunk_reload_ts') || '0');
      if (Date.now() - lastReload > 15_000) {
        sessionStorage.setItem('kaxxa_chunk_reload_ts', String(Date.now()));
        window.location.reload();
      }
    }
  }, [error, isChunkError]);

  const handleRetry = () => {
    if (isChunkError && typeof window !== 'undefined') {
      window.location.reload();
      return;
    }
    reset();
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col items-center justify-center px-6 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-expense text-white font-semibold text-xs mb-6">
        !
      </div>
      <h1 className="text-2xl font-semibold tracking-tight text-ink mb-2">
        {isChunkError ? 'Nova versão disponível' : 'Algo inesperado aconteceu'}
      </h1>
      <p className="text-xs text-ink-muted max-w-sm mb-6">
        {isChunkError
          ? 'O Kaxxa foi atualizado há poucos instantes. Atualize a página para carregar a versão mais recente.'
          : error?.message || 'Ocorreu um erro ao carregar esta página.'}
      </p>
      <div className="flex items-center gap-3">
        <button onClick={handleRetry} className="btn-pill-primary text-xs">
          {isChunkError ? 'Atualizar agora' : 'Tentar novamente'}
        </button>
        <Link href="/" className="btn-pill-secondary text-xs">
          Ir para o início
        </Link>
      </div>
    </div>
  );
}

