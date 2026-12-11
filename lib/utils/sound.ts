// Motor de micro-sons do Kaxxa (Web Audio API, sem arquivos, latência ~0).
// Cada tipo de ação tem um som próprio; tudo passa por um volume geral e um compressor
// para soar presente sem estourar.

export type UiSound = 'tap' | 'nav' | 'toggle' | 'primary' | 'danger' | 'page' | 'pop' | 'success';

let audioCtx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let lastPlayAt = 0;

const MASTER_VOLUME = 0.9;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx({ latencyHint: 'interactive' });
      const comp = audioCtx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-18, audioCtx.currentTime);
      comp.knee.setValueAtTime(12, audioCtx.currentTime);
      comp.ratio.setValueAtTime(4, audioCtx.currentTime);
      master = audioCtx.createGain();
      master.gain.setValueAtTime(MASTER_VOLUME, audioCtx.currentTime);
      master.connect(comp);
      comp.connect(audioCtx.destination);
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/** Toca só depois que o áudio estiver liberado (o 1º toque da página não se perde). */
function withRunningContext(play: (ctx: AudioContext, out: AudioNode) => void) {
  const ctx = getAudioContext();
  if (!ctx || !master) return;
  const out = master;
  if (ctx.state === 'running') {
    play(ctx, out);
  } else {
    ctx.resume().then(() => play(ctx, out)).catch(() => {});
  }
}

/** Libera o áudio no primeiro gesto do usuário (chamar num pointerdown/keydown). */
export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
}

function getNoise(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const length = Math.floor(ctx.sampleRate * 0.2);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffer = buffer;
  return buffer;
}

/** Tom senoidal com envelope rápido e queda de frequência opcional. */
function tone(ctx: AudioContext, out: AudioNode, opts: { freq: number; to?: number; at?: number; dur: number; vol: number; type?: OscillatorType; lowpass?: number }) {
  const start = ctx.currentTime + (opts.at || 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type || 'sine';
  osc.frequency.setValueAtTime(opts.freq, start);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, start + opts.dur);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(opts.vol, start + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.dur);
  let node: AudioNode = osc;
  if (opts.lowpass) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(opts.lowpass, start);
    osc.connect(f);
    node = f;
  }
  node.connect(gain);
  gain.connect(out);
  osc.start(start);
  osc.stop(start + opts.dur + 0.02);
}

/** Estalo de ruído filtrado (textura de “clique” físico). */
function tick(ctx: AudioContext, out: AudioNode, opts: { freq: number; q?: number; dur: number; vol: number; at?: number; sweepTo?: number }) {
  const start = ctx.currentTime + (opts.at || 0);
  const src = ctx.createBufferSource();
  src.buffer = getNoise(ctx);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.setValueAtTime(opts.q ?? 2.2, start);
  band.frequency.setValueAtTime(opts.freq, start);
  if (opts.sweepTo) band.frequency.exponentialRampToValueAtTime(opts.sweepTo, start + opts.dur);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(opts.vol, start + Math.min(0.02, opts.dur / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.dur);
  src.connect(band);
  band.connect(gain);
  gain.connect(out);
  src.start(start);
  src.stop(start + opts.dur + 0.02);
}

/** Sino metálico curto (parciais inarmônicas, como moeda ou campainha de caixa). */
function bell(ctx: AudioContext, out: AudioNode, opts: { freq: number; at?: number; dur: number; vol: number }) {
  // Razões de uma moeda/sino pequeno: fundamental + parciais que somem mais rápido.
  const partials: [number, number, number][] = [[1, 1, 1], [2.76, 0.42, 0.55], [5.4, 0.18, 0.32], [8.93, 0.07, 0.2]];
  partials.forEach(([ratio, vol, durK]) =>
    tone(ctx, out, { freq: opts.freq * ratio, at: opts.at, dur: opts.dur * durK, vol: opts.vol * vol, lowpass: 9000 })
  );
}

// Paleta “banco”: sons discretos, quentes e curtos — teclado de caixa eletrônico, moeda, papel.
const SOUNDS: Record<UiSound, (ctx: AudioContext, out: AudioNode) => void> = {
  // Botão comum: tecla macia de terminal/caixa eletrônico
  tap: (c, o) => {
    tone(c, o, { freq: 1180, to: 980, dur: 0.035, vol: 0.09, lowpass: 2600 });
    tick(c, o, { freq: 1800, q: 3, dur: 0.012, vol: 0.06 });
  },
  // Navegação: toque de vidro bem leve
  nav: (c, o) => {
    tone(c, o, { freq: 1568, dur: 0.07, vol: 0.06, lowpass: 5000 });
    tone(c, o, { freq: 2093, dur: 0.05, vol: 0.03, at: 0.012, lowpass: 5000 });
  },
  // Liga/desliga, abas, filtros: “trava” de duas etapas, como uma chave
  toggle: (c, o) => {
    tick(c, o, { freq: 2600, q: 4, dur: 0.012, vol: 0.08 });
    tone(c, o, { freq: 880, dur: 0.04, vol: 0.07, at: 0.028, lowpass: 3000 });
  },
  // Ação principal (lançar, salvar, pagar): confirmação tipo Pix, dois tons quentes
  primary: (c, o) => {
    tone(c, o, { freq: 659.25, dur: 0.14, vol: 0.12, lowpass: 3200 });
    tone(c, o, { freq: 987.77, dur: 0.22, vol: 0.1, at: 0.07, lowpass: 3600 });
    tone(c, o, { freq: 1975.5, dur: 0.12, vol: 0.025, at: 0.07, lowpass: 6000 });
  },
  // Excluir / sair: carimbo grave e abafado
  danger: (c, o) => {
    tone(c, o, { freq: 220, to: 110, dur: 0.14, vol: 0.2, lowpass: 700 });
    tick(c, o, { freq: 500, q: 1.4, dur: 0.05, vol: 0.08 });
  },
  // Troca de página: nota de papel deslizando
  page: (c, o) => {
    tick(c, o, { freq: 3200, q: 0.9, dur: 0.12, vol: 0.07, sweepTo: 5200 });
    tick(c, o, { freq: 1400, q: 1.1, dur: 0.08, vol: 0.04, at: 0.03 });
  },
  // Abrir painel/popup: “clack” suave de gaveta de caixa
  pop: (c, o) => {
    tone(c, o, { freq: 420, to: 640, dur: 0.06, vol: 0.1, lowpass: 2200 });
    tick(c, o, { freq: 2200, q: 2.5, dur: 0.015, vol: 0.05, at: 0.02 });
  },
  // Algo salvo/pago: moedinha (cha-ching discreto)
  success: (c, o) => {
    bell(c, o, { freq: 1318.5, dur: 0.32, vol: 0.09 });
    bell(c, o, { freq: 1975.5, dur: 0.42, vol: 0.08, at: 0.075 });
  },
};

export function playUiSound(kind: UiSound): void {
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  // Evita duplicar o mesmo clique (pointerdown + foco etc.), mas sem engolir cliques rápidos
  if (kind !== 'page' && nowMs - lastPlayAt < 18) return;
  lastPlayAt = nowMs;
  withRunningContext((ctx, out) => {
    try {
      SOUNDS[kind](ctx, out);
    } catch {}
  });
}

export function playClickSound(): void { playUiSound('tap'); }
export function playPopSound(): void { playUiSound('pop'); }
export function playSuccessSound(): void { playUiSound('success'); }
export function playPageSound(): void { playUiSound('page'); }

/** Decide o som certo para o elemento clicado. */
export function soundForElement(el: Element): UiSound {
  const text = `${el.getAttribute('title') || ''} ${el.getAttribute('aria-label') || ''} ${(el.textContent || '').slice(0, 40)}`.toLowerCase();
  const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className : '';
  if (/excluir|remover|apagar|sair da conta|deletar/.test(text) || /is-danger|text-rose|kx-danger/.test(cls)) return 'danger';
  if (/kaxxa-btn-primary|kx-btn-primary|kaxxa-sidebar-create|kx-sheet-save/.test(cls)) {
    // Dinheiro entrando ou conta paga: moedinha. Demais ações principais: confirmação.
    return /pagar|receber|confirmar|quitar|lançar receita/.test(text) ? 'success' : 'primary';
  }
  if (
    el.hasAttribute('aria-pressed') ||
    el.getAttribute('role') === 'tab' ||
    el.getAttribute('role') === 'switch' ||
    (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) ||
    el.tagName === 'SELECT'
  ) return 'toggle';
  if (el.tagName === 'A') return 'nav';
  return 'tap';
}
