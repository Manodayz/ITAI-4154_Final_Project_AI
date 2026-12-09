// Pure settings logic: presets, ratio math, validation, and safe persistence.
// Rules (documented in docs/architecture.md):
//   - Short break from a custom ratio = round(focus / ratio) whole minutes, half rounds up, minimum 1.
//   - Long break = 3 x short break, taken after 4 completed focus rounds (all presets and custom).
//   - Focus: whole minutes 1-180.  Ratio: 1 to 10 (up to 2 decimals).  Volume: whole 0-100.

export const SETTINGS_KEY = 'pomodoro.settings.v1';
export const ROUNDS_BEFORE_LONG = 4;
export const LONG_BREAK_MULTIPLIER = 3;
const MAX_STORED_CHARS = 10_000;

export const LIMITS = Object.freeze({
  focusMin: Object.freeze({ min: 1, max: 180 }),
  ratio: Object.freeze({ min: 1, max: 10 }),
  volume: Object.freeze({ min: 0, max: 100 }),
});

export const PRESETS = Object.freeze({
  classic: Object.freeze({ focusMin: 25, shortBreakMin: 5 }),
  short: Object.freeze({ focusMin: 15, shortBreakMin: 3 }),
  deep: Object.freeze({ focusMin: 50, shortBreakMin: 10 }),
  ultra: Object.freeze({ focusMin: 90, shortBreakMin: 20 }),
});

export const SOUNDS = Object.freeze([
  Object.freeze({ id: 'chime', label: 'Chime' }),
  Object.freeze({ id: 'bell', label: 'Bell' }),
  Object.freeze({ id: 'beep', label: 'Beep' }),
  Object.freeze({ id: 'soft', label: 'Soft' }),
]);
export const SOUND_IDS = SOUNDS.map((s) => s.id);

export function clamp(n, min, max) {
  return Math.min(Math.max(n, min), max);
}

export function defaultSettings() {
  return {
    preset: 'classic',
    custom: { focusMin: 25, ratio: 5 },
    sound: SOUND_IDS[0],
    volume: 70,
    muted: false,
  };
}

// ---------- derived durations ----------

export function deriveCustom(focusMin, ratio) {
  const shortBreakMin = Math.max(1, Math.round(focusMin / ratio));
  return { focusMin, shortBreakMin, longBreakMin: shortBreakMin * LONG_BREAK_MULTIPLIER };
}

export function deriveDurations(settings) {
  const base = Object.hasOwn(PRESETS, settings.preset)
    ? { focusMin: PRESETS[settings.preset].focusMin, shortBreakMin: PRESETS[settings.preset].shortBreakMin }
    : deriveCustom(settings.custom.focusMin, settings.custom.ratio);
  return {
    focusMin: base.focusMin,
    shortBreakMin: base.shortBreakMin,
    longBreakMin: base.shortBreakMin * LONG_BREAK_MULTIPLIER,
    roundsBeforeLong: ROUNDS_BEFORE_LONG,
  };
}

export function toTimerDurations(derived) {
  const MIN = 60 * 1000;
  return {
    focusMs: derived.focusMin * MIN,
    shortBreakMs: derived.shortBreakMin * MIN,
    longBreakMs: derived.longBreakMin * MIN,
  };
}

// ---------- user input validation (rejects; never silently "fixes") ----------

const FOCUS_PATTERN = /^\d{1,3}$/;
const RATIO_PATTERN = /^\d{1,2}(\.\d{1,2})?$/;

function asTrimmedString(raw) {
  if (typeof raw === 'string') return raw.trim();
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  return '';
}

export function parseCustomInput(focusRaw, ratioRaw) {
  const errors = {};
  const { focusMin: f, ratio: r } = LIMITS;

  const focusText = asTrimmedString(focusRaw);
  let focusMin = NaN;
  if (FOCUS_PATTERN.test(focusText)) focusMin = Number(focusText);
  if (!(focusMin >= f.min && focusMin <= f.max)) {
    errors.focus = `Focus must be a whole number of minutes from ${f.min} to ${f.max}.`;
  }

  const ratioText = asTrimmedString(ratioRaw);
  let ratio = NaN;
  if (RATIO_PATTERN.test(ratioText)) ratio = Number(ratioText);
  if (!(ratio >= r.min && ratio <= r.max)) {
    errors.ratio = `Ratio must be a number from ${r.min} to ${r.max} (up to 2 decimals).`;
  }

  if (errors.focus || errors.ratio) return { ok: false, value: null, errors };
  return { ok: true, value: { focusMin, ratio }, errors: {} };
}

// ---------- sanitizing stored/untrusted settings (clamps and falls back per field) ----------

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

export function sanitizeSettings(raw) {
  const out = defaultSettings();
  if (!isPlainObject(raw)) return out;

  if (typeof raw.preset === 'string' && (raw.preset === 'custom' || Object.hasOwn(PRESETS, raw.preset))) {
    out.preset = raw.preset;
  }

  if (isPlainObject(raw.custom)) {
    const { focusMin, ratio } = raw.custom;
    if (isFiniteNumber(focusMin)) {
      out.custom.focusMin = clamp(Math.round(focusMin), LIMITS.focusMin.min, LIMITS.focusMin.max);
    }
    if (isFiniteNumber(ratio)) {
      out.custom.ratio = clamp(Math.round(ratio * 100) / 100, LIMITS.ratio.min, LIMITS.ratio.max);
    }
  }

  if (typeof raw.sound === 'string' && SOUND_IDS.includes(raw.sound)) out.sound = raw.sound;
  if (isFiniteNumber(raw.volume)) {
    out.volume = clamp(Math.round(raw.volume), LIMITS.volume.min, LIMITS.volume.max);
  }
  if (typeof raw.muted === 'boolean') out.muted = raw.muted;

  return out;
}

// ---------- storage (never throws) ----------

export function safeLocalStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // access itself can throw (blocked cookies / sandboxed frames)
  }
}

export function loadSettings(storage) {
  if (!storage || typeof storage.getItem !== 'function') return defaultSettings();
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_STORED_CHARS) {
      return defaultSettings();
    }
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return defaultSettings();
  }
}

export function saveSettings(storage, settings) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(sanitizeSettings(settings)));
    return true;
  } catch {
    return false;
  }
}
