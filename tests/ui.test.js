import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatClock,
  phaseLabel,
  roundNumber,
  windowTitle,
  summarizeDurations,
  transitionMessage,
} from '../src/ui.js';

const MIN = 60 * 1000;

test('formatClock rounds partial seconds UP so 00:00 only shows at the true end', () => {
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(1), '00:01');
  assert.equal(formatClock(1000), '00:01');
  assert.equal(formatClock(1001), '00:02');
  assert.equal(formatClock(59_000), '00:59');
  assert.equal(formatClock(60_000), '01:00');
  assert.equal(formatClock(25 * MIN), '25:00');
  assert.equal(formatClock(25 * MIN - 1), '25:00');
  assert.equal(formatClock(3_599_000), '59:59');
  assert.equal(formatClock(60 * MIN), '60:00');
  assert.equal(formatClock(90 * MIN), '90:00');
  assert.equal(formatClock(180 * MIN), '180:00');
});

test('formatClock is safe for bad input', () => {
  assert.equal(formatClock(-5), '00:00');
  assert.equal(formatClock(NaN), '00:00');
  assert.equal(formatClock(undefined), '00:00');
  assert.equal(formatClock(Infinity), '00:00');
});

test('phaseLabel gives human labels', () => {
  assert.equal(phaseLabel('focus'), 'Focus');
  assert.equal(phaseLabel('shortBreak'), 'Short break');
  assert.equal(phaseLabel('longBreak'), 'Long break');
  assert.equal(phaseLabel('???'), 'Focus');
});

test('roundNumber: focus shows the round in progress, breaks show the round just finished', () => {
  const base = { status: 'running', remainingMs: 1, transitionCount: 0 };
  assert.equal(roundNumber({ ...base, phase: 'focus', completedRounds: 0 }, 4), 1);
  assert.equal(roundNumber({ ...base, phase: 'focus', completedRounds: 3 }, 4), 4);
  assert.equal(roundNumber({ ...base, phase: 'shortBreak', completedRounds: 1 }, 4), 1);
  assert.equal(roundNumber({ ...base, phase: 'shortBreak', completedRounds: 3 }, 4), 3);
  assert.equal(roundNumber({ ...base, phase: 'longBreak', completedRounds: 4 }, 4), 4);
  assert.equal(roundNumber({ ...base, status: 'idle', phase: 'focus', completedRounds: 0 }, 4), 1);
});

test('windowTitle shows countdown and phase, marks paused, and resets when idle', () => {
  const run = { phase: 'focus', status: 'running', remainingMs: 24 * MIN + 31_000, completedRounds: 0, transitionCount: 0 };
  assert.equal(windowTitle(run), '24:31 - Focus');
  assert.equal(windowTitle({ ...run, phase: 'shortBreak' }), '24:31 - Short break');
  assert.equal(windowTitle({ ...run, status: 'paused' }), '24:31 - Focus (paused)');
  assert.equal(windowTitle({ ...run, status: 'idle', remainingMs: 25 * MIN }), 'Pomodoro');
});

test('summarizeDurations lists focus, break, and long break minutes', () => {
  assert.equal(
    summarizeDurations({ focusMin: 50, shortBreakMin: 10, longBreakMin: 30, roundsBeforeLong: 4 }),
    'Focus 50 min, break 10 min, long break 30 min',
  );
});

test('transitionMessage names the phase that just started', () => {
  assert.equal(transitionMessage('shortBreak'), 'Focus complete. Short break started.');
  assert.equal(transitionMessage('longBreak'), 'Focus complete. Long break started.');
  assert.equal(transitionMessage('focus'), 'Break over. Focus started.');
});

// ---------- added after the mutation check (mutant X5 survived without this) ----------

test('roundNumber never exceeds "of N" or drops below 1, even for out-of-range counts', () => {
  const base = { status: 'running', remainingMs: 1, transitionCount: 0 };
  assert.equal(roundNumber({ ...base, phase: 'focus', completedRounds: 9 }, 4), 4);
  assert.equal(roundNumber({ ...base, phase: 'longBreak', completedRounds: 9 }, 4), 4);
  assert.equal(roundNumber({ ...base, phase: 'shortBreak', completedRounds: 0 }, 4), 1);
  assert.equal(roundNumber({ ...base, phase: 'focus', completedRounds: 1 }, 2), 2);
});
