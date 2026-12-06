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

const SOUNDS: Record<UiSound, (ctx: AudioContext, out: AudioNode) => void> = {
  // Botão comum: toque firme e curto
  tap: (c, o) => {
    tone(c, o, { freq: 240, to: 120, dur: 0.05, vol: 0.32, lowpass: 900 });
    tick(c, o, { freq: 2400, dur: 0.018, vol: 0.16 });
  },
  // Link / menu de navegação: “tic” leve e mais agudo
  nav: (c, o) => {
    tone(c, o, { freq: 720, to: 560, dur: 0.06, vol: 0.16 });
    tick(c, o, { freq: 3200, dur: 0.014, vol: 0.12 });
  },
  // Liga/desliga, abas, filtros, caixas de seleção
  toggle: (c, o) => {
    tone(c, o, { freq: 520, dur: 0.045, vol: 0.15 });
    tone(c, o, { freq: 780, dur: 0.06, vol: 0.13, at: 0.035 });
  },
  // Ação principal (salvar, lançar, criar)
  primary: (c, o) => {
    tone(c, o, { freq: 392, dur: 0.09, vol: 0.2, lowpass: 2000 });
    tone(c, o, { freq: 587.3, dur: 0.12, vol: 0.17, at: 0.045, lowpass: 2400 });
  },
  // Excluir / sair: grave e seco
  danger: (c, o) => {
    tone(c, o, { freq: 180, to: 70, dur: 0.12, vol: 0.34, lowpass: 600 });
    tick(c, o, { freq: 900, dur: 0.03, vol: 0.1 });
  },
  // Troca de página: sopro curto subindo
  page: (c, o) => {
    tick(c, o, { freq: 420, q: 1.2, dur: 0.16, vol: 0.22, sweepTo: 1600 });
    tone(c, o, { freq: 330, dur: 0.1, vol: 0.06, at: 0.05 });
  },
  // Abrir menu, modal ou popover
  pop: (c, o) => {
    tone(c, o, { freq: 300, to: 520, dur: 0.07, vol: 0.2, lowpass: 1800 });
  },
  // Confirmação de algo salvo
  success: (c, o) => {
    [523.25, 659.25, 783.99].forEach((f, i) => tone(c, o, { freq: f, dur: 0.16, vol: 0.13, at: i * 0.05, lowpass: 3000 }));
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
  if (/kaxxa-btn-primary|kx-btn-primary|kaxxa-sidebar-create/.test(cls)) return 'primary';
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
