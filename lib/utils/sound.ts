// Motor acústico minimalista de alta relojoaria / cerâmica fosca via Web Audio API (0ms latência)

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let lastClickAt = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function getVelvetNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const length = Math.floor(ctx.sampleRate * 0.018); // 18ms micro-impulso
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const env = Math.pow(1 - i / length, 2.6);
    data[i] = (Math.random() * 2 - 1) * env;
  }
  noiseBuffer = buffer;
  return buffer;
}

/**
 * Toque mecânico suave tipo cerâmica fosca / Apple Force Touch (14ms, grave-médio aveludado, zero "bip" agudo)
 */
export function playClickSound(): void {
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (nowMs - lastClickAt < 32) return;
  lastClickAt = nowMs;

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;

    // Camada 1: corpo grave-quente amortecido (sensação tátil física de titânio/cerâmica)
    const bodyOsc = ctx.createOscillator();
    const bodyFilter = ctx.createBiquadFilter();
    const bodyGain = ctx.createGain();

    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(175, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(68, now + 0.016);

    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.setValueAtTime(480, now);

    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(0.052, now + 0.0018);
    bodyGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.018);

    bodyOsc.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.02);

    // Camada 2: micro-textura seca de relojoaria (8ms filtrados, sem tom musical)
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = getVelvetNoiseBuffer(ctx);

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(1280, now);
    band.Q.setValueAtTime(2.6, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.015, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0004, now + 0.009);

    noiseSrc.connect(band);
    band.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noiseSrc.start(now);
    noiseSrc.stop(now + 0.012);
  } catch {}
}

/**
 * Abertura aveludada discreta (quinta harmônica grave filtrada — abrir menu "+", modais ou alternar visão)
 */
export function playPopSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, now);
    filter.connect(ctx.destination);

    const freqs = [196.0, 293.66]; // G3 + D4 suave e arquitetônico
    freqs.forEach((freq, idx) => {
      const start = now + idx * 0.014;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.036 : 0.028, start + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0005, start + 0.055);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(start);
      osc.stop(start + 0.06);
    });
  } catch {}
}

/**
 * Acorde quente minimalista de confirmação (voicing grave-médio amortecido)
 */
export function playSuccessSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(820, now);
    filter.connect(ctx.destination);

    const notes = [220.0, 277.18, 329.63]; // A3 -> C#4 -> E4
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.032;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.032, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0005, start + 0.13);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(start);
      osc.stop(start + 0.14);
    });
  } catch {}
}

/**
 * Troca de página: um sopro curto e grave (ruído filtrado subindo), mais suave que o clique.
 */
export function playPageSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    const length = Math.floor(ctx.sampleRate * 0.12);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      data[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * t) * 0.9;
    }
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.4, now);
    filter.frequency.setValueAtTime(380, now);
    filter.frequency.exponentialRampToValueAtTime(1150, now + 0.11);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.12);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.13);
  } catch {}
}
