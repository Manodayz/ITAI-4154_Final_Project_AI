// Web Audio only: every sound is synthesized from oscillators (no audio files, no <audio> elements).
//
// Autoplay policy: browsers keep an AudioContext "suspended" until a user gesture.
//   - unlock() is called synchronously inside click/keydown handlers (Start, Preview, first gesture).
//   - scheduleAlarm() books the alarm on the AUDIO clock (not a JS timer), so it still sounds on time
//     when the tab is in the background and JS timers are throttled.
//   - If the context is still suspended when an alarm is due, nothing is scheduled/played and the
//     functions return { reason: 'blocked' } so the UI can show its visual alert and a hint.

export const MAX_SOUND_SECONDS = 3;
const TAIL_SECONDS = 0.05;
const DUE_TOLERANCE_SECONDS = 0.05;

const note = (freq, start, duration, gain, type = 'sine') =>
  Object.freeze({ freq, type, start, duration, gain });

// Bell: inharmonic partials of a base tone, each decaying at its own rate.
const BELL_BASE = 330;
const bellPartials = [
  [1, 0.3, 2.4],
  [2.0, 0.18, 1.9],
  [2.76, 0.14, 1.5],
  [5.4, 0.07, 1.0],
  [8.93, 0.04, 0.6],
].map(([ratio, gain, duration]) => note(BELL_BASE * ratio, 0, duration, gain));

export const SOUND_NOTES = Object.freeze({
  chime: Object.freeze([note(784, 0, 1.3, 0.28), note(1047, 0.22, 1.4, 0.26), note(1319, 0.44, 1.6, 0.24)]),
  bell: Object.freeze(bellPartials),
  beep: Object.freeze([
    note(880, 0, 0.16, 0.12, 'square'),
    note(880, 0.3, 0.16, 0.12, 'square'),
    note(880, 0.6, 0.16, 0.12, 'square'),
  ]),
  soft: Object.freeze([
    note(523.25, 0, 1.0, 0.3, 'triangle'),
    note(659.25, 0.4, 1.0, 0.3, 'triangle'),
    note(783.99, 0.8, 1.0, 0.3, 'triangle'),
  ]),
});

export function soundDurationSec(id) {
  if (!Object.hasOwn(SOUND_NOTES, id)) return 0;
  return Math.max(...SOUND_NOTES[id].map((n) => n.start + n.duration)) + TAIL_SECONDS;
}

// Perceptual-ish curve: slider 0-100 -> gain 0-1 (quadratic).
export function volumeToGain(volume) {
  if (!Number.isFinite(volume)) return 0;
  const x = Math.min(100, Math.max(0, volume)) / 100;
  return x * x;
}

function normalize(opts) {
  const o = opts ?? {};
  return {
    volume: Number.isFinite(o.volume) ? o.volume : 70,
    muted: o.muted === true,
  };
}

export function createAudio({ AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext } = {}) {
  const supported = typeof AudioContextClass === 'function';
  let ctx = null;
  let primed = false;
  let pending = null; // { at, stop } for the alarm booked on the audio clock

  function ensureContext() {
    if (ctx) return ctx;
    if (!supported) return null;
    try {
      ctx = new AudioContextClass();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  // iOS Safari only fully unlocks after something is started inside a gesture: play 1 silent frame.
  function prime(c) {
    if (primed) return;
    primed = true;
    try {
      const source = c.createBufferSource();
      source.buffer = c.createBuffer(1, 1, 22050);
      source.connect(c.destination);
      source.start(0);
    } catch {
      /* best effort */
    }
  }

  // Call SYNCHRONOUSLY from a user-gesture handler. resume() is invoked before the first await.
  async function unlock() {
    const c = ensureContext();
    if (!c) return { state: 'unsupported' };
    let resuming = null;
    if (c.state !== 'running') {
      try {
        resuming = c.resume();
      } catch {
        resuming = null;
      }
    }
    prime(c);
    try {
      await resuming;
    } catch {
      /* stays suspended; callers fall back to the visual alert */
    }
    return { state: c.state };
  }

  function startNotes(c, soundId, startAt, volume) {
    const bus = c.createGain();
    bus.gain.value = volumeToGain(volume);
    bus.connect(c.destination);
    const oscillators = [];
    for (const n of SOUND_NOTES[soundId]) {
      const osc = c.createOscillator();
      const env = c.createGain();
      osc.type = n.type;
      osc.frequency.value = n.freq;
      const t0 = startAt + n.start;
      const t1 = t0 + n.duration;
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(n.gain, t0 + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t1);
      osc.connect(env);
      env.connect(bus);
      osc.start(t0);
      osc.stop(t1 + TAIL_SECONDS);
      oscillators.push(osc);
    }
    return {
      at: startAt,
      stop() {
        for (const osc of oscillators) {
          try {
            osc.stop();
          } catch {
            /* already stopped */
          }
        }
        try {
          bus.disconnect();
        } catch {
          /* ignore */
        }
      },
    };
  }

  function cancelAlarm() {
    if (!pending) return;
    pending.stop();
    pending = null;
  }

  function hasPending() {
    return pending !== null;
  }

  // Immediate sound (Preview, or an alarm that is already due).
  async function play(soundId, opts) {
    const { volume, muted } = normalize(opts);
    if (muted || volume <= 0) return { played: false, reason: 'muted' };
    if (!Object.hasOwn(SOUND_NOTES, soundId)) return { played: false, reason: 'unknown-sound' };
    if (!ctx) return { played: false, reason: supported ? 'locked' : 'unsupported' };
    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch {
        /* still blocked */
      }
    }
    if (ctx.state !== 'running') return { played: false, reason: 'blocked' };
    startNotes(ctx, soundId, ctx.currentTime + 0.02, volume);
    return { played: true };
  }

  // Book the alarm on the audio clock `delayMs` from now. Always replaces any earlier booking.
  // Never calls resume(): only a user gesture (unlock) may do that, so it cannot spam warnings.
  function scheduleAlarm(soundId, opts) {
    cancelAlarm();
    const { volume, muted } = normalize(opts);
    if (muted || volume <= 0) return { scheduled: false, reason: 'muted' };
    if (!Object.hasOwn(SOUND_NOTES, soundId)) return { scheduled: false, reason: 'unknown-sound' };
    if (!ctx) return { scheduled: false, reason: supported ? 'locked' : 'unsupported' };
    if (ctx.state !== 'running') return { scheduled: false, reason: 'blocked' };
    const delayMs = Number(opts?.delayMs);
    if (!Number.isFinite(delayMs)) return { scheduled: false, reason: 'bad-delay' };
    pending = startNotes(ctx, soundId, ctx.currentTime + Math.max(0, delayMs) / 1000, volume);
    return { scheduled: true };
  }

  // Called when the timer observes a phase end. Avoids double-sounding when the booked alarm
  // already played; replaces it with an immediate sound if it has not (e.g. after the computer slept
  // and the audio clock lagged behind wall-clock time).
  async function fireAlarm(soundId, opts) {
    const { volume, muted } = normalize(opts);
    if (muted || volume <= 0) {
      cancelAlarm();
      return { played: false, reason: 'muted' };
    }
    if (pending && ctx && ctx.currentTime >= pending.at - DUE_TOLERANCE_SECONDS) {
      pending = null; // it is sounding (or has sounded); do not start a second one
      return { played: true, reason: 'scheduled' };
    }
    cancelAlarm();
    return play(soundId, opts);
  }

  return {
    unlock,
    play,
    scheduleAlarm,
    cancelAlarm,
    fireAlarm,
    hasPending,
    getState: () => (ctx ? ctx.state : supported ? 'locked' : 'unsupported'),
  };
}
