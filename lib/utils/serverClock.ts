/**
 * Hora do servidor no navegador. Prazos (assinatura, teste grátis) não podem depender
 * do relógio do computador do usuário, que pode estar adiantado ou atrasado.
 * A diferença é medida pelo cabeçalho Date das respostas das nossas rotas.
 */
const KEY = 'kaxxa_clock_skew';
let skewMs: number | null = null;

function loadSkew(): number {
  if (skewMs !== null) return skewMs;
  skewMs = 0;
  if (typeof window !== 'undefined') {
    const saved = Number(localStorage.getItem(KEY));
    if (Number.isFinite(saved)) skewMs = saved;
  }
  return skewMs;
}

/** Agora, em milissegundos, pela hora do servidor. */
export function serverNow(): number {
  return Date.now() + loadSkew();
}

/** Atualiza a diferença de relógio a partir de uma hora do servidor (ms ou cabeçalho Date). */
export function syncServerClock(serverTime: number | string | null | undefined) {
  if (serverTime === null || serverTime === undefined || serverTime === '') return;
  const t = typeof serverTime === 'number' ? serverTime : new Date(serverTime).getTime();
  if (!Number.isFinite(t) || t <= 0) return;
  const diff = t - Date.now();
  // Menos de 1 minuto de diferença é ruído de rede: ignora.
  skewMs = Math.abs(diff) < 60_000 ? 0 : diff;
  if (typeof window !== 'undefined') {
    try { localStorage.setItem(KEY, String(skewMs)); } catch {}
  }
}
