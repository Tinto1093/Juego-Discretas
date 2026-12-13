// Audio atmosférico procedural para el Menú de Inicio (Web Audio API nativa, 0 deps).
// Progresión lenta Fmaj7 -> Em7 -> Dm7 -> Cmaj7 con pad cálido y notas tipo piano.

const MUTE_STORAGE_KEY = 'htsm_title_muted';

// Frecuencias en Hz
const CHORDS: ReadonlyArray<ReadonlyArray<number>> = [
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [164.81, 196.0, 246.94, 293.66], // Em7
  [146.83, 174.61, 220.0, 261.63], // Dm7
  [130.81, 164.81, 196.0, 246.94], // Cmaj7
];

const MELODY_NOTES: ReadonlyArray<number> = [
  523.25, 493.88, 440.0, 392.0,
  329.63, 392.0, 440.0, 493.88,
];

function readMutedPref(): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return false;
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMutedPref(muted: boolean): void {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignorar errores de almacenamiento.
  }
}

export class TitleAudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private chordTimer: number | null = null;
  private chordIndex = 0;
  private melodyIndex = 0;
  private running = false;
  private muted: boolean = readMutedPref();

  isMuted(): boolean {
    return this.muted;
  }

  start(): void {
    if (this.running || this.muted) return;
    if (typeof window === 'undefined') return;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (!this.masterGain) return;

      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.exponentialRampToValueAtTime(0.18, now + 1.4);

      this.running = true;
      this.playStep();
      this.chordTimer = window.setInterval(() => this.playStep(), 4400);
    } catch {
      // Navegador bloqueó audio; se intentará de nuevo en el siguiente gesto.
      this.running = false;
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    writeMutedPref(this.muted);
    if (this.muted) {
      this.fadeOutAndStop(0.35);
    } else {
      this.start();
    }
    return this.muted;
  }

  fadeOutAndStop(fadeSec = 0.9): void {
    if (this.chordTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
    this.running = false;

    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
    }
  }

  private playStep(): void {
    if (!this.ctx || !this.masterGain || this.muted || !this.running) return;
    const now = this.ctx.currentTime;
    const chord = CHORDS[this.chordIndex % CHORDS.length];
    this.chordIndex += 1;

    // Pad suave tipo cuerda/catedral
    for (const freq of chord) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(680, now);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.09, now + 1.2);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 4.3);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + 4.4);
    }

    // Notas suaves tipo piano/campana etérea (2 por acorde)
    for (let k = 0; k < 2; k++) {
      const noteFreq = MELODY_NOTES[this.melodyIndex % MELODY_NOTES.length];
      this.melodyIndex += 1;
      const startAt = now + 0.5 + k * 1.9;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(noteFreq, startAt);

      env.gain.setValueAtTime(0.0001, startAt);
      env.gain.linearRampToValueAtTime(0.11, startAt + 0.08);
      env.gain.exponentialRampToValueAtTime(0.0001, startAt + 2.4);

      osc.connect(env);
      env.connect(this.masterGain);

      osc.start(startAt);
      osc.stop(startAt + 2.5);
    }
  }
}
