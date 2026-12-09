import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTimer } from '../src/timer.js';

const SEC = 1000;
const MIN = 60 * SEC;
const DAY = 24 * 60 * MIN;

const DURATIONS = { focusMs: 25 * MIN, shortBreakMs: 5 * MIN, longBreakMs: 15 * MIN };

function makeClock(start = 1_700_000_000_000) {
  let t = start;
  return {
    now: () => t,
    advance(ms) {
      t += ms;
    },
  };
}

function setup(overrides = {}) {
  const clock = makeClock();
  const timer = createTimer({
    now: clock.now,
    durations: DURATIONS,
    roundsBeforeLong: 4,
    ...overrides,
  });
  return { clock, timer };
}

// ---------- construction / validation ----------

test('createTimer requires a now() function', () => {
  assert.throws(() => createTimer({ durations: DURATIONS }), TypeError);
  assert.throws(() => createTimer({ now: 5, durations: DURATIONS }), TypeError);
});

test('createTimer rejects invalid durations with RangeError', () => {
  const now = () => 0;
  const bad = [0, -1, NaN, Infinity, '25', null, undefined];
  for (const v of bad) {
    for (const key of ['focusMs', 'shortBreakMs', 'longBreakMs']) {
      assert.throws(
        () => createTimer({ now, durations: { ...DURATIONS, [key]: v } }),
        RangeError,
        `${key}=${String(v)} should throw`,
      );
    }
  }
  assert.throws(() => createTimer({ now }), RangeError);
});

test('createTimer rejects invalid roundsBeforeLong', () => {
  const now = () => 0;
  for (const r of [0, -2, 1.5, NaN, '4']) {
    assert.throws(() => createTimer({ now, durations: DURATIONS, roundsBeforeLong: r }), RangeError);
  }
});

// ---------- initial state / start ----------

test('initial snapshot is idle focus with full focus time', () => {
  const { timer } = setup();
  assert.deepEqual(timer.getState(), {
    phase: 'focus',
    status: 'idle',
    remainingMs: 25 * MIN,
    completedRounds: 0,
    transitionCount: 0,
  });
});

test('idle timer does not count down as the clock advances', () => {
  const { clock, timer } = setup();
  clock.advance(10 * MIN);
  assert.equal(timer.getState().remainingMs, 25 * MIN);
});

test('start moves idle to running and remaining decreases with the clock', () => {
  const { clock, timer } = setup();
  const s = timer.start();
  assert.equal(s.status, 'running');
  assert.equal(s.phase, 'focus');
  assert.equal(s.remainingMs, 25 * MIN);
  clock.advance(10 * SEC);
  assert.equal(timer.getState().remainingMs, 25 * MIN - 10 * SEC);
});

test('start while already running is a no-op (does not restart the phase)', () => {
  const { clock, timer } = setup();
  timer.start();
  clock.advance(1 * MIN);
  const s = timer.start();
  assert.equal(s.remainingMs, 24 * MIN);
});

// ---------- pause / resume ----------

test('pause then resume keeps remaining time exact regardless of paused duration', () => {
  const { clock, timer } = setup();
  timer.start();
  clock.advance(12 * MIN + 30 * SEC);
  const paused = timer.pause();
  assert.equal(paused.status, 'paused');
  assert.equal(paused.remainingMs, 12 * MIN + 30 * SEC);

  clock.advance(60 * MIN); // an hour passes while paused
  assert.equal(timer.getState().remainingMs, 12 * MIN + 30 * SEC);
  assert.equal(timer.getState().status, 'paused');

  const resumed = timer.resume();
  assert.equal(resumed.status, 'running');
  clock.advance(30 * SEC);
  assert.equal(timer.getState().remainingMs, 12 * MIN);
});

test('pause when idle and resume when running are no-ops', () => {
  const { clock, timer } = setup();
  assert.equal(timer.pause().status, 'idle');
  timer.start();
  clock.advance(1 * MIN);
  const before = timer.getState();
  const s = timer.resume();
  assert.deepEqual(s, before);
  clock.advance(1 * MIN);
  assert.equal(timer.getState().remainingMs, 23 * MIN);
});

test('pause exactly at a phase boundary pauses the NEW phase', () => {
  const { clock, timer } = setup();
  timer.start();
  clock.advance(25 * MIN);
  const s = timer.pause();
  assert.equal(s.status, 'paused');
  assert.equal(s.phase, 'shortBreak');
  assert.equal(s.remainingMs, 5 * MIN);
  assert.equal(s.transitionCount, 1);
});

// ---------- auto-advance ----------

test('focus auto-advances to short break exactly at zero and not before', () => {
  const { clock, timer } = setup();
  timer.start();
  clock.advance(25 * MIN - 1);
  let s = timer.getState();
  assert.equal(s.phase, 'focus');
  assert.equal(s.remainingMs, 1);
  assert.equal(s.transitionCount, 0);

  clock.advance(1);
  s = timer.getState();
  assert.equal(s.phase, 'shortBreak');
  assert.equal(s.status, 'running');
  assert.equal(s.remainingMs, 5 * MIN);
  assert.equal(s.completedRounds, 1);
  assert.equal(s.transitionCount, 1);
});

test('late observation does not drift: next phase end is anchored to the previous end', () => {
  const { clock, timer } = setup();
  timer.start();
  clock.advance(25 * MIN + 30 * SEC); // observed 30 s late
  const s = timer.getState();
  assert.equal(s.phase, 'shortBreak');
  assert.equal(s.remainingMs, 4 * MIN + 30 * SEC);
});

test('long break comes after 4 completed focus rounds, then rounds reset', () => {
  const { clock, timer } = setup();
  timer.start();
  const seq = [
    ['shortBreak', 1],
    ['focus', 1],
    ['shortBreak', 2],
    ['focus', 2],
    ['shortBreak', 3],
    ['focus', 3],
    ['longBreak', 4],
    ['focus', 0],
  ];
  const lengths = [25, 5, 25, 5, 25, 5, 25, 15].map((m) => m * MIN);
  seq.forEach(([phase, rounds], i) => {
    clock.advance(lengths[i]);
    const s = timer.getState();
    assert.equal(s.phase, phase, `step ${i} phase`);
    assert.equal(s.completedRounds, rounds, `step ${i} rounds`);
    assert.equal(s.transitionCount, i + 1, `step ${i} transitions`);
    assert.equal(s.status, 'running');
  });
});

test('roundsBeforeLong is configurable', () => {
  const { clock, timer } = setup({ roundsBeforeLong: 2 });
  timer.start();
  clock.advance(25 * MIN); // focus 1 -> short
  assert.equal(timer.getState().phase, 'shortBreak');
  clock.advance(5 * MIN); // short -> focus 2
  clock.advance(25 * MIN); // focus 2 -> long
  const s = timer.getState();
  assert.equal(s.phase, 'longBreak');
  assert.equal(s.completedRounds, 2);
});

// ---------- gaps between ticks (sleep / throttled tab) ----------

test('10-minute gap between getState calls lands in the correct phase', () => {
  const { clock, timer } = setup();
  timer.start();
  clock.advance(24 * MIN);
  assert.equal(timer.getState().phase, 'focus');

  clock.advance(10 * MIN); // no reads for 10 minutes; total 34 min
  // focus 0-25, short 25-30, focus 30-55
  const s = timer.getState();
  assert.equal(s.phase, 'focus');
  assert.equal(s.status, 'running');
  assert.equal(s.completedRounds, 1);
  assert.equal(s.transitionCount, 2);
  assert.equal(s.remainingMs, 21 * MIN);
});

test('10-minute gap spanning several short phases counts every transition', () => {
  const { clock, timer } = setup({
    durations: { focusMs: 2 * MIN, shortBreakMs: 1 * MIN, longBreakMs: 3 * MIN },
  });
  timer.start();
  clock.advance(10 * MIN);
  // f 0-2, s 2-3, f 3-5, s 5-6, f 6-8, s 8-9, f 9-11
  const s = timer.getState();
  assert.equal(s.phase, 'focus');
  assert.equal(s.completedRounds, 3);
  assert.equal(s.transitionCount, 6);
  assert.equal(s.remainingMs, 1 * MIN);
});

test('a huge gap returns quickly and equals stepping minute by minute', { timeout: 5000 }, () => {
  const a = setup();
  const b = setup();
  a.timer.start();
  b.timer.start();

  const GAP_MINUTES = 100 * 24 * 60;
  a.clock.advance(GAP_MINUTES * MIN);
  const jumped = a.timer.getState();

  let stepped;
  for (let i = 0; i < GAP_MINUTES; i++) {
    b.clock.advance(MIN);
    stepped = b.timer.getState();
  }
  assert.deepEqual(jumped, stepped);
});

test('a ten-year gap does not hang and yields a sane snapshot', { timeout: 2000 }, () => {
  const { clock, timer } = setup({
    durations: { focusMs: 1, shortBreakMs: 1, longBreakMs: 1 },
  });
  timer.start();
  clock.advance(10 * 365 * DAY);
  const s = timer.getState();
  assert.ok(Number.isFinite(s.transitionCount) && s.transitionCount > 0);
  assert.ok(s.remainingMs >= 1 && s.remainingMs <= 1);
});

// ---------- skip ----------

test('skip while running starts the next phase from now with its full length', () => {
  const { clock, timer } = setup();
  timer.start();
  clock.advance(1 * MIN);
  const s = timer.skip();
  assert.equal(s.phase, 'shortBreak');
  assert.equal(s.status, 'running');
  assert.equal(s.remainingMs, 5 * MIN);
  assert.equal(s.completedRounds, 1);
  assert.equal(s.transitionCount, 1);
  clock.advance(2 * MIN);
  assert.equal(timer.getState().remainingMs, 3 * MIN);
});

test('skipping the 4th focus round leads to the long break', () => {
  const { clock, timer } = setup();
  timer.start();
  for (let i = 0; i < 3; i++) {
    timer.skip(); // focus -> short
    timer.skip(); // short -> focus
  }
  assert.equal(timer.getState().phase, 'focus');
  assert.equal(timer.getState().completedRounds, 3);
  const s = timer.skip();
  assert.equal(s.phase, 'longBreak');
  assert.equal(s.completedRounds, 4);
  assert.equal(s.remainingMs, 15 * MIN);
  const after = timer.skip(); // long -> focus, rounds reset
  assert.equal(after.phase, 'focus');
  assert.equal(after.completedRounds, 0);
  clock.advance(0);
});

test('skip while paused moves to the next phase, stays paused, full length', () => {
  const { clock, timer } = setup();
  timer.start();
  clock.advance(10 * MIN);
  timer.pause();
  const s = timer.skip();
  assert.equal(s.status, 'paused');
  assert.equal(s.phase, 'shortBreak');
  assert.equal(s.remainingMs, 5 * MIN);
  clock.advance(1 * MIN);
  assert.equal(timer.getState().remainingMs, 5 * MIN);
  timer.resume();
  clock.advance(1 * MIN);
  assert.equal(timer.getState().remainingMs, 4 * MIN);
});

test('skip while idle is a no-op', () => {
  const { timer } = setup();
  const before = timer.getState();
  assert.deepEqual(timer.skip(), before);
});

// ---------- reset ----------

test('reset returns to idle focus from running, paused, and mid-cycle', () => {
  const { clock, timer } = setup();
  timer.start();
  clock.advance(26 * MIN); // now in short break, 1 round completed
  const mid = timer.getState();
  assert.equal(mid.phase, 'shortBreak');

  let s = timer.reset();
  assert.equal(s.status, 'idle');
  assert.equal(s.phase, 'focus');
  assert.equal(s.completedRounds, 0);
  assert.equal(s.remainingMs, 25 * MIN);
  assert.ok(s.transitionCount >= mid.transitionCount, 'transitionCount never decreases');

  timer.start();
  clock.advance(5 * MIN);
  timer.pause();
  s = timer.reset();
  assert.equal(s.status, 'idle');
  assert.equal(s.remainingMs, 25 * MIN);

  s = timer.reset(); // idle -> idle
  assert.equal(s.status, 'idle');
});

test('start after reset begins a fresh full focus phase', () => {
  const { clock, timer } = setup();
  timer.start();
  clock.advance(7 * MIN);
  timer.reset();
  clock.advance(3 * MIN);
  const s = timer.start();
  assert.equal(s.phase, 'focus');
  assert.equal(s.remainingMs, 25 * MIN);
});

// ---------- setDurations ----------

test('setDurations mid-phase leaves current remaining alone and applies to the next phase', () => {
  const { clock, timer } = setup();
  timer.start();
  clock.advance(1 * MIN);
  timer.setDurations({ focusMs: 50 * MIN, shortBreakMs: 10 * MIN, longBreakMs: 30 * MIN });
  assert.equal(timer.getState().remainingMs, 24 * MIN);

  clock.advance(24 * MIN); // focus ends on the OLD schedule
  const s = timer.getState();
  assert.equal(s.phase, 'shortBreak');
  assert.equal(s.remainingMs, 10 * MIN);
  clock.advance(10 * MIN);
  assert.equal(timer.getState().remainingMs, 50 * MIN); // next focus uses new length
});

test('setDurations while paused does not change the paused remaining time', () => {
  const { clock, timer } = setup();
  timer.start();
  clock.advance(5 * MIN);
  timer.pause();
  timer.setDurations({ focusMs: 50 * MIN, shortBreakMs: 10 * MIN, longBreakMs: 30 * MIN });
  assert.equal(timer.getState().remainingMs, 20 * MIN);
});

test('setDurations while idle updates the displayed focus time', () => {
  const { timer } = setup();
  timer.setDurations({ focusMs: 50 * MIN, shortBreakMs: 10 * MIN, longBreakMs: 30 * MIN });
  assert.equal(timer.getState().remainingMs, 50 * MIN);
  assert.equal(timer.start().remainingMs, 50 * MIN);
});

test('setDurations with invalid values throws and keeps the old durations', () => {
  const { timer } = setup();
  assert.throws(() => timer.setDurations({ focusMs: 0, shortBreakMs: 1, longBreakMs: 1 }), RangeError);
  assert.throws(() => timer.setDurations(null), RangeError);
  assert.equal(timer.getState().remainingMs, 25 * MIN);
});

// ---------- snapshot hygiene ----------

test('getState is idempotent and returns copies', () => {
  const { clock, timer } = setup();
  timer.start();
  clock.advance(26 * MIN);
  const a = timer.getState();
  const b = timer.getState();
  assert.deepEqual(a, b);
  a.phase = 'hacked';
  a.transitionCount = 999;
  assert.equal(timer.getState().phase, 'shortBreak');
  assert.equal(timer.getState().transitionCount, 1);
});
