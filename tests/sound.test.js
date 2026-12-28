import test from 'node:test';
import assert from 'node:assert/strict';
import { Sound, SOUND_NAMES } from '../src/audio/sound.js';

// a pretend audio device that only counts what it is asked to play
function fakeContext() {
  const log = { started: 0 };
  const node = () => ({ connect() {}, start() { log.started += 1; }, stop() {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, value: 0 }, frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } });
  class Ctx {
    constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = 'running'; this.destination = {}; log.ctx = this; }
    createGain() { return node(); }
    createOscillator() { return node(); }
    createBufferSource() { return node(); }
    createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; }
    resume() {}
  }
  return { Ctx, log };
}
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) }; };

test('every sound plays without errors, and nothing plays before the first touch', () => {
  const { Ctx, log } = fakeContext();
  const s = new Sound(memory(), Ctx);
  s.play('move');
  assert.equal(log.started, 0, 'locked until unlock()');
  s.unlock();
  for (const name of SOUND_NAMES) s.play(name);
  assert.ok(log.started >= SOUND_NAMES.length);
});

test('sound can be switched off and the choice is remembered', () => {
  const { Ctx, log } = fakeContext();
  const storage = memory();
  const s = new Sound(storage, Ctx);
  s.unlock();
  s.setEnabled(false);
  const before = log.started;
  s.play('capture');
  assert.equal(log.started, before, 'silent when off');
  assert.equal(new Sound(storage, Ctx).enabled, false, 'remembered');
  s.setEnabled(true);
  assert.ok(log.started > before);
});

test('a device without audio does not break the game', () => {
  const s = new Sound(memory(), undefined);
  s.unlock();
  assert.doesNotThrow(() => s.play('move'));
});
