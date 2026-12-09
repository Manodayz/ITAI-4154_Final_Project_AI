import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SOUND_NOTES,
  MAX_SOUND_SECONDS,
  soundDurationSec,
  volumeToGain,
  createAudio,
} from '../src/audio.js';
import { SOUNDS, SOUND_IDS } from '../src/settings.js';

// ---------- minimal fake Web Audio ----------

function fakeParam() {
  return {
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    cancelScheduledValues() {},
  };
}

function makeFakeContext({ state = 'running', resumeResult = 'running' } = {}) {
  const ctx = {
    state,
    resumeResult,
    currentTime: 100,
    destination: {},
    oscillators: [],
    resumeCalls: 0,
    async resume() {
      ctx.resumeCalls += 1;
      ctx.state = ctx.resumeResult;
    },
    createGain() {
      return { gain: fakeParam(), connect() {}, disconnect() {} };
    },
    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: fakeParam(),
        startedAt: null,
        stopped: false,
        connect() {},
        disconnect() {},
        start(t) {
          osc.startedAt = t;
        },
        stop() {
          osc.stopped = true;
        },
      };
      ctx.oscillators.push(osc);
      return osc;
    },
    createBuffer: () => ({}),
    createBufferSource: () => ({ buffer: null, connect() {}, start() {} }),
  };
  return ctx;
}

function audioWith(ctx) {
  let constructed = 0;
  function FakeAudioContext() {
    constructed += 1;
    return ctx;
  }
  const audio = createAudio({ AudioContextClass: FakeAudioContext });
  return { audio, constructedCount: () => constructed };
}

// ---------- sound definitions ----------

test('every sound id in settings has a synthesized definition and vice versa', () => {
  assert.deepEqual(Object.keys(SOUND_NOTES).sort(), [...SOUND_IDS].sort());
  assert.ok(SOUNDS.length >= 4);
});

test('each sound is well-formed and lasts at most 3 seconds', () => {
  assert.equal(MAX_SOUND_SECONDS, 3);
  for (const id of SOUND_IDS) {
    const notes = SOUND_NOTES[id];
    assert.ok(notes.length >= 1, `${id} has notes`);
    for (const n of notes) {
      assert.ok(Number.isFinite(n.freq) && n.freq > 0, `${id} freq`);
      assert.ok(['sine', 'square', 'triangle', 'sawtooth'].includes(n.type), `${id} type`);
      assert.ok(n.start >= 0 && n.duration > 0, `${id} timing`);
      assert.ok(n.gain > 0 && n.gain <= 1, `${id} gain`);
    }
    const d = soundDurationSec(id);
    assert.ok(d >= 0.3, `${id} is audible for at least 0.3 s (got ${d})`);
    assert.ok(d <= 3, `${id} must be <= 3 s (got ${d})`);
  }
});

test('the sounds are distinct from one another', () => {
  const signatures = SOUND_IDS.map((id) => JSON.stringify(SOUND_NOTES[id]));
  assert.equal(new Set(signatures).size, SOUND_IDS.length);
});

test('volumeToGain maps 0-100 to a clamped 0-1 curve', () => {
  assert.equal(volumeToGain(0), 0);
  assert.equal(volumeToGain(100), 1);
  assert.equal(volumeToGain(50), 0.25);
  assert.equal(volumeToGain(-10), 0);
  assert.equal(volumeToGain(500), 1);
  assert.equal(volumeToGain(NaN), 0);
  assert.ok(volumeToGain(30) < volumeToGain(60));
});

// ---------- unlock / locked / unsupported ----------

test('play before unlock reports "locked" and creates no context', async () => {
  const { audio, constructedCount } = audioWith(makeFakeContext());
  const r = await audio.play('chime', { volume: 70, muted: false });
  assert.deepEqual(r, { played: false, reason: 'locked' });
  assert.equal(constructedCount(), 0);
});

test('unlock creates the context once and resumes it', async () => {
  const ctx = makeFakeContext({ state: 'suspended', resumeResult: 'running' });
  const { audio, constructedCount } = audioWith(ctx);
  const a = await audio.unlock();
  const b = await audio.unlock();
  assert.equal(constructedCount(), 1);
  assert.ok(ctx.resumeCalls >= 1);
  assert.equal(a.state, 'running');
  assert.equal(b.state, 'running');
});

test('unsupported browsers degrade without throwing', async () => {
  const audio = createAudio({ AudioContextClass: undefined });
  assert.equal((await audio.unlock()).state, 'unsupported');
  assert.deepEqual(await audio.play('chime', { volume: 70, muted: false }), {
    played: false,
    reason: 'unsupported',
  });
  assert.deepEqual(await audio.scheduleAlarm('chime', { delayMs: 1000, volume: 70, muted: false }), {
    scheduled: false,
    reason: 'unsupported',
  });
});

// ---------- play (preview / immediate) ----------

test('play schedules one oscillator per note when the context is running', async () => {
  const ctx = makeFakeContext();
  const { audio } = audioWith(ctx);
  await audio.unlock();
  const r = await audio.play('bell', { volume: 70, muted: false });
  assert.deepEqual(r, { played: true });
  assert.equal(ctx.oscillators.length, SOUND_NOTES.bell.length);
  assert.ok(ctx.oscillators.every((o) => o.startedAt !== null));
});

test('muted or zero volume plays nothing', async () => {
  const ctx = makeFakeContext();
  const { audio } = audioWith(ctx);
  await audio.unlock();
  assert.deepEqual(await audio.play('chime', { volume: 70, muted: true }), { played: false, reason: 'muted' });
  assert.deepEqual(await audio.play('chime', { volume: 0, muted: false }), { played: false, reason: 'muted' });
  assert.equal(ctx.oscillators.length, 0);
});

test('unknown sound id plays nothing', async () => {
  const ctx = makeFakeContext();
  const { audio } = audioWith(ctx);
  await audio.unlock();
  const r = await audio.play('airhorn', { volume: 70, muted: false });
  assert.equal(r.played, false);
  assert.equal(ctx.oscillators.length, 0);
});

test('still-suspended context: play reports "blocked" and schedules nothing', async () => {
  const ctx = makeFakeContext({ state: 'suspended', resumeResult: 'suspended' });
  const { audio } = audioWith(ctx);
  await audio.unlock();
  const r = await audio.play('chime', { volume: 70, muted: false });
  assert.deepEqual(r, { played: false, reason: 'blocked' });
  assert.equal(ctx.oscillators.length, 0);
});

test('suspended context that can be resumed at play time still plays', async () => {
  const ctx = makeFakeContext({ state: 'running' });
  const { audio } = audioWith(ctx);
  await audio.unlock();
  ctx.state = 'suspended'; // e.g. browser suspended it later
  ctx.resumeResult = 'running';
  const r = await audio.play('chime', { volume: 70, muted: false });
  assert.deepEqual(r, { played: true });
});

// ---------- scheduled alarm on the audio clock ----------

test('scheduleAlarm starts notes on the audio clock at currentTime + delay', async () => {
  const ctx = makeFakeContext();
  const { audio } = audioWith(ctx);
  await audio.unlock();
  const r = await audio.scheduleAlarm('chime', { delayMs: 90_000, volume: 70, muted: false });
  assert.deepEqual(r, { scheduled: true });
  assert.equal(audio.hasPending(), true);
  const first = Math.min(...ctx.oscillators.map((o) => o.startedAt));
  assert.ok(Math.abs(first - (ctx.currentTime + 90)) < 1e-9);
});

test('scheduleAlarm refuses (and schedules nothing) while the context is not running', async () => {
  const ctx = makeFakeContext({ state: 'suspended', resumeResult: 'suspended' });
  const { audio } = audioWith(ctx);
  await audio.unlock();
  const r = await audio.scheduleAlarm('chime', { delayMs: 1000, volume: 70, muted: false });
  assert.deepEqual(r, { scheduled: false, reason: 'blocked' });
  assert.equal(audio.hasPending(), false);
  assert.equal(ctx.oscillators.length, 0);
});

test('scheduleAlarm when muted schedules nothing and clears any earlier alarm', async () => {
  const ctx = makeFakeContext();
  const { audio } = audioWith(ctx);
  await audio.unlock();
  await audio.scheduleAlarm('chime', { delayMs: 1000, volume: 70, muted: false });
  const scheduledOscillators = [...ctx.oscillators];
  const r = await audio.scheduleAlarm('chime', { delayMs: 1000, volume: 70, muted: true });
  assert.equal(r.scheduled, false);
  assert.equal(audio.hasPending(), false);
  assert.ok(scheduledOscillators.every((o) => o.stopped));
});

test('rescheduling cancels the previous alarm', async () => {
  const ctx = makeFakeContext();
  const { audio } = audioWith(ctx);
  await audio.unlock();
  await audio.scheduleAlarm('chime', { delayMs: 5000, volume: 70, muted: false });
  const firstBatch = [...ctx.oscillators];
  await audio.scheduleAlarm('beep', { delayMs: 8000, volume: 70, muted: false });
  assert.ok(firstBatch.every((o) => o.stopped));
  assert.equal(audio.hasPending(), true);
});

test('cancelAlarm stops pending oscillators', async () => {
  const ctx = makeFakeContext();
  const { audio } = audioWith(ctx);
  await audio.unlock();
  await audio.scheduleAlarm('soft', { delayMs: 5000, volume: 70, muted: false });
  audio.cancelAlarm();
  assert.equal(audio.hasPending(), false);
  assert.ok(ctx.oscillators.every((o) => o.stopped));
  audio.cancelAlarm(); // safe to repeat
});

// ---------- fireAlarm: de-duplicates against the scheduled alarm ----------

test('fireAlarm does not double-play when the scheduled alarm already sounded', async () => {
  const ctx = makeFakeContext();
  const { audio } = audioWith(ctx);
  await audio.unlock();
  await audio.scheduleAlarm('chime', { delayMs: 10_000, volume: 70, muted: false });
  const count = ctx.oscillators.length;
  ctx.currentTime += 10.5; // audio clock reached the alarm time
  const r = await audio.fireAlarm('chime', { volume: 70, muted: false });
  assert.deepEqual(r, { played: true, reason: 'scheduled' });
  assert.equal(ctx.oscillators.length, count, 'no new oscillators');
  assert.equal(audio.hasPending(), false);
});

test('fireAlarm cancels a not-yet-due scheduled alarm and plays immediately (e.g. after sleep)', async () => {
  const ctx = makeFakeContext();
  const { audio } = audioWith(ctx);
  await audio.unlock();
  await audio.scheduleAlarm('chime', { delayMs: 600_000, volume: 70, muted: false });
  const scheduled = [...ctx.oscillators];
  ctx.currentTime += 1; // audio clock barely moved (machine was asleep)
  const r = await audio.fireAlarm('chime', { volume: 70, muted: false });
  assert.deepEqual(r, { played: true });
  assert.ok(scheduled.every((o) => o.stopped), 'old schedule cancelled');
  assert.ok(ctx.oscillators.length > scheduled.length, 'new notes started');
  assert.equal(audio.hasPending(), false);
});

test('fireAlarm with nothing scheduled plays immediately; muted does not', async () => {
  const ctx = makeFakeContext();
  const { audio } = audioWith(ctx);
  await audio.unlock();
  assert.deepEqual(await audio.fireAlarm('beep', { volume: 70, muted: false }), { played: true });
  const n = ctx.oscillators.length;
  assert.deepEqual(await audio.fireAlarm('beep', { volume: 70, muted: true }), { played: false, reason: 'muted' });
  assert.equal(ctx.oscillators.length, n);
});

test('fireAlarm on a blocked context reports blocked so the UI can show a visual fallback', async () => {
  const ctx = makeFakeContext({ state: 'suspended', resumeResult: 'suspended' });
  const { audio } = audioWith(ctx);
  await audio.unlock();
  assert.deepEqual(await audio.fireAlarm('chime', { volume: 70, muted: false }), {
    played: false,
    reason: 'blocked',
  });
});

// ---------- added after the mutation check (mutant X3 survived without these) ----------

test('scheduleAlarm clamps a negative delay to "now" and rejects non-finite delays', async () => {
  const ctx = makeFakeContext();
  const { audio } = audioWith(ctx);
  await audio.unlock();
  const r = await audio.scheduleAlarm('chime', { delayMs: -5000, volume: 70, muted: false });
  assert.deepEqual(r, { scheduled: true });
  const first = Math.min(...ctx.oscillators.map((o) => o.startedAt));
  assert.ok(first >= ctx.currentTime, `alarm must not be booked in the past (start ${first} < now ${ctx.currentTime})`);

  for (const bad of [NaN, Infinity, undefined, 'soon']) {
    const res = await audio.scheduleAlarm('chime', { delayMs: bad, volume: 70, muted: false });
    assert.deepEqual(res, { scheduled: false, reason: 'bad-delay' }, `delayMs=${String(bad)}`);
    assert.equal(audio.hasPending(), false);
  }
});
