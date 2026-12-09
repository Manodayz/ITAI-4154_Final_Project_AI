// Pure timer state machine. No DOM, no audio, no real clock: time is injected via `now()`.
// While running, the phase end is stored as an absolute timestamp (`endsAt`);
// remaining time is always `endsAt - now()`, so it stays correct when ticks are late.

export const PHASES = Object.freeze({
  FOCUS: 'focus',
  SHORT_BREAK: 'shortBreak',
  LONG_BREAK: 'longBreak',
});

export const STATUSES = Object.freeze({
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
});

const DURATION_KEYS = ['focusMs', 'shortBreakMs', 'longBreakMs'];

function validateDurations(d) {
  if (d === null || typeof d !== 'object') {
    throw new RangeError('durations must be an object with focusMs, shortBreakMs, longBreakMs');
  }
  const out = {};
  for (const key of DURATION_KEYS) {
    const v = d[key];
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) {
      throw new RangeError(`durations.${key} must be a finite number greater than 0`);
    }
    out[key] = v;
  }
  return out;
}

export function createTimer({ now, durations, roundsBeforeLong = 4 } = {}) {
  if (typeof now !== 'function') {
    throw new TypeError('createTimer requires a now() function');
  }
  if (!Number.isInteger(roundsBeforeLong) || roundsBeforeLong < 1) {
    throw new RangeError('roundsBeforeLong must be an integer >= 1');
  }
  let dur = validateDurations(durations);

  let phase = PHASES.FOCUS;
  let status = STATUSES.IDLE;
  let completedRounds = 0;
  let transitionCount = 0; // increases by 1 every time a phase ends or is skipped
  let endsAt = 0; // valid while running
  let pausedRemaining = 0; // valid while paused

  const lengthOf = (p) =>
    p === PHASES.FOCUS ? dur.focusMs : p === PHASES.SHORT_BREAK ? dur.shortBreakMs : dur.longBreakMs;

  function moveToNextPhase() {
    transitionCount += 1;
    if (phase === PHASES.FOCUS) {
      completedRounds += 1;
      phase = completedRounds >= roundsBeforeLong ? PHASES.LONG_BREAK : PHASES.SHORT_BREAK;
    } else {
      if (phase === PHASES.LONG_BREAK) completedRounds = 0;
      phase = PHASES.FOCUS;
    }
  }

  // Time for one full cycle: N focus + (N-1) short breaks + 1 long break.
  const cycleLength = () =>
    roundsBeforeLong * dur.focusMs + (roundsBeforeLong - 1) * dur.shortBreakMs + dur.longBreakMs;

  // Catch up through every phase that ended at or before time `t`.
  // Each next phase is anchored to the previous end (no drift from late observation).
  function advance(t) {
    if (status !== STATUSES.RUNNING) return;
    while (endsAt <= t) {
      // From the start of a cycle, jump whole cycles arithmetically so a very long
      // gap (days of sleep) cannot loop for millions of iterations.
      if (phase === PHASES.FOCUS && completedRounds === 0) {
        const cycle = cycleLength();
        const cycles = Math.floor((t - endsAt) / cycle);
        if (cycles > 0) {
          endsAt += cycles * cycle;
          transitionCount += cycles * 2 * roundsBeforeLong;
        }
      }
      moveToNextPhase();
      endsAt += lengthOf(phase);
    }
  }

  function snapshot(t) {
    let remainingMs;
    if (status === STATUSES.RUNNING) remainingMs = Math.max(0, endsAt - t);
    else if (status === STATUSES.PAUSED) remainingMs = pausedRemaining;
    else remainingMs = dur.focusMs;
    return { phase, status, remainingMs, completedRounds, transitionCount };
  }

  function sync() {
    const t = now();
    advance(t);
    return t;
  }

  return {
    getState() {
      return snapshot(sync());
    },

    start() {
      const t = sync();
      if (status === STATUSES.IDLE) {
        phase = PHASES.FOCUS;
        completedRounds = 0;
        endsAt = t + dur.focusMs;
        status = STATUSES.RUNNING;
      }
      return snapshot(t);
    },

    pause() {
      const t = sync();
      if (status === STATUSES.RUNNING) {
        pausedRemaining = endsAt - t;
        status = STATUSES.PAUSED;
      }
      return snapshot(t);
    },

    resume() {
      const t = now();
      if (status === STATUSES.PAUSED) {
        endsAt = t + pausedRemaining;
        status = STATUSES.RUNNING;
      }
      return snapshot(t);
    },

    reset() {
      const t = now();
      status = STATUSES.IDLE;
      phase = PHASES.FOCUS;
      completedRounds = 0;
      endsAt = 0;
      pausedRemaining = 0;
      return snapshot(t);
    },

    skip() {
      const t = sync();
      if (status === STATUSES.IDLE) return snapshot(t);
      moveToNextPhase();
      if (status === STATUSES.RUNNING) endsAt = t + lengthOf(phase);
      else pausedRemaining = lengthOf(phase);
      return snapshot(t);
    },

    // New lengths apply from the next phase; the current phase's end is never moved.
    // (While idle, the displayed focus time simply reflects the new value.)
    setDurations(next) {
      dur = validateDurations(next); // throws before anything is changed
      return snapshot(sync());
    },
  };
}
