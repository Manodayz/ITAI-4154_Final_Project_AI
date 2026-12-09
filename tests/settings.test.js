import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PRESETS,
  LIMITS,
  SOUNDS,
  SOUND_IDS,
  SETTINGS_KEY,
  ROUNDS_BEFORE_LONG,
  LONG_BREAK_MULTIPLIER,
  clamp,
  defaultSettings,
  deriveCustom,
  deriveDurations,
  toTimerDurations,
  parseCustomInput,
  sanitizeSettings,
  loadSettings,
  saveSettings,
} from '../src/settings.js';

const MIN = 60 * 1000;

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}

// ---------- constants ----------

test('constants match the documented design', () => {
  assert.equal(ROUNDS_BEFORE_LONG, 4);
  assert.equal(LONG_BREAK_MULTIPLIER, 3);
  assert.deepEqual(LIMITS.focusMin, { min: 1, max: 180 });
  assert.deepEqual(LIMITS.ratio, { min: 1, max: 10 });
  assert.deepEqual(LIMITS.volume, { min: 0, max: 100 });
  assert.equal(typeof SETTINGS_KEY, 'string');
});

test('presets: Classic 25/5, Short 15/3, Deep 50/10, Ultra 90/20', () => {
  assert.deepEqual(PRESETS.classic, { focusMin: 25, shortBreakMin: 5 });
  assert.deepEqual(PRESETS.short, { focusMin: 15, shortBreakMin: 3 });
  assert.deepEqual(PRESETS.deep, { focusMin: 50, shortBreakMin: 10 });
  assert.deepEqual(PRESETS.ultra, { focusMin: 90, shortBreakMin: 20 });
});

test('at least four sounds with ids and labels', () => {
  assert.ok(SOUNDS.length >= 4);
  for (const s of SOUNDS) {
    assert.equal(typeof s.id, 'string');
    assert.ok(s.label.length > 0);
  }
  assert.deepEqual(SOUND_IDS, SOUNDS.map((s) => s.id));
});

// ---------- clamp ----------

test('clamp bounds values and rejects non-finite', () => {
  assert.equal(clamp(5, 1, 10), 5);
  assert.equal(clamp(-3, 1, 10), 1);
  assert.equal(clamp(99, 1, 10), 10);
  assert.ok(Number.isNaN(clamp(NaN, 1, 10)));
});

// ---------- ratio math ----------

test('deriveCustom: 50 min at 5:1 gives 10 min break and 30 min long break', () => {
  assert.deepEqual(deriveCustom(50, 5), { focusMin: 50, shortBreakMin: 10, longBreakMin: 30 });
});

test('deriveCustom rounds to whole minutes (half rounds up) with a minimum of 1', () => {
  assert.equal(deriveCustom(25, 4).shortBreakMin, 6); // 6.25 -> 6
  assert.equal(deriveCustom(5, 2).shortBreakMin, 3); // 2.5 -> 3
  assert.equal(deriveCustom(3, 10).shortBreakMin, 1); // 0.3 -> 0 -> min 1
  assert.equal(deriveCustom(1, 10).shortBreakMin, 1);
  assert.equal(deriveCustom(90, 1).shortBreakMin, 90);
  assert.equal(deriveCustom(25, 4.5).shortBreakMin, 6); // 5.55 -> 6
});

test('deriveCustom: long break is 3x the (rounded) short break', () => {
  for (const [f, r] of [[25, 5], [50, 4], [3, 10], [180, 1], [45, 7]]) {
    const d = deriveCustom(f, r);
    assert.equal(d.longBreakMin, d.shortBreakMin * 3);
  }
});

test('deriveDurations for presets (long break = 3x short)', () => {
  const s = defaultSettings();
  assert.deepEqual(deriveDurations({ ...s, preset: 'classic' }), {
    focusMin: 25, shortBreakMin: 5, longBreakMin: 15, roundsBeforeLong: 4,
  });
  assert.deepEqual(deriveDurations({ ...s, preset: 'short' }), {
    focusMin: 15, shortBreakMin: 3, longBreakMin: 9, roundsBeforeLong: 4,
  });
  assert.deepEqual(deriveDurations({ ...s, preset: 'deep' }), {
    focusMin: 50, shortBreakMin: 10, longBreakMin: 30, roundsBeforeLong: 4,
  });
  assert.deepEqual(deriveDurations({ ...s, preset: 'ultra' }), {
    focusMin: 90, shortBreakMin: 20, longBreakMin: 60, roundsBeforeLong: 4,
  });
});

test('deriveDurations for custom uses ratio math', () => {
  const s = { ...defaultSettings(), preset: 'custom', custom: { focusMin: 50, ratio: 5 } };
  assert.deepEqual(deriveDurations(s), {
    focusMin: 50, shortBreakMin: 10, longBreakMin: 30, roundsBeforeLong: 4,
  });
});

test('toTimerDurations converts minutes to milliseconds', () => {
  assert.deepEqual(
    toTimerDurations({ focusMin: 25, shortBreakMin: 5, longBreakMin: 15, roundsBeforeLong: 4 }),
    { focusMs: 25 * MIN, shortBreakMs: 5 * MIN, longBreakMs: 15 * MIN },
  );
});

// ---------- custom input validation ----------

test('parseCustomInput accepts valid input', () => {
  assert.deepEqual(parseCustomInput('50', '5'), { ok: true, value: { focusMin: 50, ratio: 5 }, errors: {} });
  assert.deepEqual(parseCustomInput(' 25 ', ' 4.5 '), { ok: true, value: { focusMin: 25, ratio: 4.5 }, errors: {} });
  assert.equal(parseCustomInput('1', '1').ok, true);
  assert.equal(parseCustomInput('180', '10').ok, true);
});

test('parseCustomInput rejects bad focus values with a message', () => {
  for (const bad of ['', '   ', 'abc', '-5', '0', '181', '2.5', '1e2', '0x10', '+5', '5 0', '99999999999']) {
    const r = parseCustomInput(bad, '5');
    assert.equal(r.ok, false, `focus "${bad}" should be rejected`);
    assert.equal(typeof r.errors.focus, 'string');
    assert.ok(r.errors.focus.length > 0);
    assert.equal(r.errors.ratio, undefined);
  }
});

test('parseCustomInput rejects bad ratio values with a message', () => {
  for (const bad of ['', 'x', '0', '0.5', '-1', '11', '10.01', '1e1', 'NaN', 'Infinity']) {
    const r = parseCustomInput('25', bad);
    assert.equal(r.ok, false, `ratio "${bad}" should be rejected`);
    assert.equal(typeof r.errors.ratio, 'string');
    assert.equal(r.errors.focus, undefined);
  }
});

test('parseCustomInput reports both errors at once and non-string input safely', () => {
  const r = parseCustomInput('', 'abc');
  assert.equal(r.ok, false);
  assert.ok(r.errors.focus && r.errors.ratio);
  const r2 = parseCustomInput(undefined, null);
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.focus && r2.errors.ratio);
});

// ---------- defaults / sanitize (clamping) ----------

test('defaultSettings returns the documented defaults and a fresh object each call', () => {
  const d = defaultSettings();
  assert.deepEqual(d, {
    preset: 'classic',
    custom: { focusMin: 25, ratio: 5 },
    sound: SOUND_IDS[0],
    volume: 70,
    muted: false,
  });
  d.custom.focusMin = 99;
  assert.equal(defaultSettings().custom.focusMin, 25);
});

test('sanitizeSettings passes valid settings through unchanged', () => {
  const valid = {
    preset: 'deep',
    custom: { focusMin: 40, ratio: 4 },
    sound: SOUND_IDS[1],
    volume: 30,
    muted: true,
  };
  assert.deepEqual(sanitizeSettings(valid), valid);
});

test('sanitizeSettings returns defaults for non-object input', () => {
  for (const bad of [null, undefined, 'x', 42, true, [], [1, 2]]) {
    assert.deepEqual(sanitizeSettings(bad), defaultSettings());
  }
});

test('sanitizeSettings replaces invalid fields individually', () => {
  const s = sanitizeSettings({ preset: 'turbo', sound: 'airhorn', volume: 'loud', muted: 'yes', custom: 5 });
  assert.deepEqual(s, defaultSettings());
});

test('sanitizeSettings clamps volume and custom values', () => {
  assert.equal(sanitizeSettings({ volume: 150 }).volume, 100);
  assert.equal(sanitizeSettings({ volume: -5 }).volume, 0);
  assert.equal(sanitizeSettings({ volume: 42.6 }).volume, 43);
  assert.equal(sanitizeSettings({ volume: NaN }).volume, 70);
  assert.equal(sanitizeSettings({ volume: Infinity }).volume, 70);

  assert.equal(sanitizeSettings({ custom: { focusMin: 500, ratio: 5 } }).custom.focusMin, 180);
  assert.equal(sanitizeSettings({ custom: { focusMin: 0, ratio: 5 } }).custom.focusMin, 1);
  assert.equal(sanitizeSettings({ custom: { focusMin: 12.6, ratio: 5 } }).custom.focusMin, 13);
  assert.equal(sanitizeSettings({ custom: { focusMin: NaN, ratio: 5 } }).custom.focusMin, 25);
  assert.equal(sanitizeSettings({ custom: { focusMin: 25, ratio: 20 } }).custom.ratio, 10);
  assert.equal(sanitizeSettings({ custom: { focusMin: 25, ratio: 0.2 } }).custom.ratio, 1);
  assert.equal(sanitizeSettings({ custom: { focusMin: 25, ratio: 4.567 } }).custom.ratio, 4.57);
  assert.equal(sanitizeSettings({ custom: { focusMin: 25, ratio: '5' } }).custom.ratio, 5);
});

test('sanitizeSettings drops unknown keys (including __proto__ tricks)', () => {
  const hostile = JSON.parse('{"preset":"ultra","__proto__":{"polluted":true},"extra":1,"custom":{"focusMin":30,"ratio":3,"x":1}}');
  const s = sanitizeSettings(hostile);
  assert.deepEqual(Object.keys(s).sort(), ['custom', 'muted', 'preset', 'sound', 'volume']);
  assert.deepEqual(Object.keys(s.custom).sort(), ['focusMin', 'ratio']);
  assert.equal({}.polluted, undefined);
  assert.equal(s.preset, 'ultra');
});

// ---------- load ----------

test('loadSettings: missing storage, missing key, or throwing storage give defaults', () => {
  assert.deepEqual(loadSettings(null), defaultSettings());
  assert.deepEqual(loadSettings(undefined), defaultSettings());
  assert.deepEqual(loadSettings(fakeStorage()), defaultSettings());
  const throwing = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => {} };
  assert.deepEqual(loadSettings(throwing), defaultSettings());
});

test('loadSettings: corrupted JSON falls back to defaults without throwing', () => {
  for (const raw of ['{bad json', '', 'undefined', '[[[', '{"preset":', 'null', '"str"', '123', '[]']) {
    const st = fakeStorage({ [SETTINGS_KEY]: raw });
    assert.deepEqual(loadSettings(st), defaultSettings(), `raw=${raw}`);
  }
});

test('loadSettings: oversized stored data is ignored', () => {
  const st = fakeStorage({ [SETTINGS_KEY]: JSON.stringify({ preset: 'deep', pad: 'x'.repeat(20000) }) });
  assert.deepEqual(loadSettings(st), defaultSettings());
});

test('loadSettings: partially valid data keeps valid parts and defaults the rest', () => {
  const st = fakeStorage({ [SETTINGS_KEY]: JSON.stringify({ preset: 'ultra', volume: 9999, sound: 'nope' }) });
  const s = loadSettings(st);
  assert.equal(s.preset, 'ultra');
  assert.equal(s.volume, 100);
  assert.equal(s.sound, defaultSettings().sound);
});

// ---------- save ----------

test('saveSettings writes sanitized JSON and round-trips through loadSettings', () => {
  const st = fakeStorage();
  const wanted = { ...defaultSettings(), preset: 'deep', sound: SOUND_IDS[2], volume: 55, muted: true };
  assert.equal(saveSettings(st, wanted), true);
  assert.deepEqual(JSON.parse(st.data[SETTINGS_KEY]), wanted);
  assert.deepEqual(loadSettings(st), wanted);
});

test('saveSettings sanitizes before saving', () => {
  const st = fakeStorage();
  saveSettings(st, { ...defaultSettings(), volume: 999 });
  assert.equal(JSON.parse(st.data[SETTINGS_KEY]).volume, 100);
});

test('saveSettings returns false (never throws) on quota errors or missing storage', () => {
  const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
  assert.equal(saveSettings(full, defaultSettings()), false);
  assert.equal(saveSettings(null, defaultSettings()), false);
  assert.equal(saveSettings(undefined, defaultSettings()), false);
});

// ---------- added after the mutation check (mutant X4 survived without this) ----------

test('loadSettings accepts stored data of exactly 10,000 characters and rejects 10,001', () => {
  const shell = '{"preset":"deep","pad":""}';
  const make = (len) => shell.replace('""', `"${'x'.repeat(len - shell.length)}"`);
  const atLimit = make(10_000);
  const overLimit = make(10_001);
  assert.equal(atLimit.length, 10_000);
  assert.equal(overLimit.length, 10_001);
  assert.equal(loadSettings(fakeStorage({ [SETTINGS_KEY]: atLimit })).preset, 'deep');
  assert.deepEqual(loadSettings(fakeStorage({ [SETTINGS_KEY]: overLimit })), defaultSettings());
});
