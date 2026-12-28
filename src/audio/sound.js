// THE SOUNDS of the game. No sound files: every sound is made on the spot with the browser's audio synthesizer (Web Audio),
// so nothing to download and the app stays small. The player can switch sound off; the choice is remembered on the device.
//
// A sound is a list of "notes": { wave, from, to (Hz, glides from -> to), start, length (seconds), volume }
// and optionally a burst of noise: { noise: true, start, length, volume }.
const SOUNDS = {
  select: [{ wave: 'sine', from: 620, to: 620, start: 0, length: 0.05, volume: 0.25 }],
  move: [
    { wave: 'triangle', from: 260, to: 150, start: 0, length: 0.11, volume: 0.5 },
    { noise: true, start: 0, length: 0.03, volume: 0.18 },
  ],
  capture: [
    { wave: 'sine', from: 170, to: 55, start: 0, length: 0.18, volume: 0.7 },
    { noise: true, start: 0, length: 0.09, volume: 0.35 },
    { wave: 'triangle', from: 880, to: 1320, start: 0.07, length: 0.12, volume: 0.25 },
  ],
  chain: [
    { wave: 'triangle', from: 1100, to: 1650, start: 0, length: 0.12, volume: 0.3 },
    { wave: 'triangle', from: 1650, to: 2200, start: 0.09, length: 0.14, volume: 0.25 },
  ],
  warn: [
    { wave: 'square', from: 330, to: 330, start: 0, length: 0.09, volume: 0.12 },
    { wave: 'square', from: 330, to: 330, start: 0.14, length: 0.09, volume: 0.12 },
  ],
  yourTurn: [
    { wave: 'sine', from: 660, to: 660, start: 0, length: 0.12, volume: 0.25 },
    { wave: 'sine', from: 880, to: 880, start: 0.1, length: 0.18, volume: 0.25 },
  ],
  win: [523, 659, 784, 1047].map((f, i) => ({ wave: 'triangle', from: f, to: f, start: i * 0.13, length: i === 3 ? 0.5 : 0.16, volume: 0.35 })),
  lose: [392, 330, 262].map((f, i) => ({ wave: 'sine', from: f, to: f * 0.98, start: i * 0.2, length: i === 2 ? 0.55 : 0.22, volume: 0.35 })),
  draw: [
    { wave: 'sine', from: 440, to: 440, start: 0, length: 0.2, volume: 0.3 },
    { wave: 'sine', from: 440, to: 440, start: 0.25, length: 0.3, volume: 0.3 },
  ],
};

export const SOUND_NAMES = Object.keys(SOUNDS);

export class Sound {
  /** @param storage something like localStorage  @param AudioContextClass for tests */
  constructor(storage = globalThis.localStorage, AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext) {
    this.storage = storage;
    this.Context = AudioContextClass;
    this.ctx = null;
    let saved = null;
    try {
      saved = storage.getItem('sound');
    } catch {
      /* no storage */
    }
    this.enabled = saved !== 'off';
  }

  setEnabled(on) {
    this.enabled = on;
    try {
      this.storage.setItem('sound', on ? 'on' : 'off');
    } catch {
      /* no storage: lasts until the page closes */
    }
    if (on) this.play('select');
  }

  /** Browsers only allow sound after a touch: call this from the first tap. */
  unlock() {
    if (!this.Context) return;
    try {
      if (!this.ctx) {
        this.ctx = new this.Context();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.6;
        this.master.connect(this.ctx.destination);
        // a second of noise, reused by every "thud"
        const length = Math.floor(this.ctx.sampleRate * 0.2);
        this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch {
      this.ctx = null; // no sound on this device; the game goes on
    }
  }

  play(name) {
    if (!this.enabled || !this.ctx || !SOUNDS[name]) return;
    try {
      const now = this.ctx.currentTime;
      for (const n of SOUNDS[name]) {
        const gain = this.ctx.createGain();
        const t0 = now + n.start;
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(n.volume, t0 + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.length);
        gain.connect(this.master);
        let source;
        if (n.noise) {
          source = this.ctx.createBufferSource();
          source.buffer = this.noiseBuffer;
        } else {
          source = this.ctx.createOscillator();
          source.type = n.wave;
          source.frequency.setValueAtTime(n.from, t0);
          if (n.to !== n.from) source.frequency.exponentialRampToValueAtTime(n.to, t0 + n.length);
        }
        source.connect(gain);
        source.start(t0);
        source.stop(t0 + n.length + 0.02);
      }
    } catch {
      /* a sound that fails must never stop the game */
    }
  }
}
