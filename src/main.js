// Wiring only. Logic lives in timer.js / settings.js / audio.js; rendering in ui.js.
// Time is always read from the engine (an end-timestamp design); this file never counts ticks.

import { createTimer } from './timer.js';
import {
  ROUNDS_BEFORE_LONG,
  deriveCustom,
  deriveDurations,
  loadSettings,
  parseCustomInput,
  safeLocalStorage,
  sanitizeSettings,
  saveSettings,
  toTimerDurations,
} from './settings.js';
import { createAudio } from './audio.js';
import { createUI, phaseLabel, summarizeDurations, transitionMessage } from './ui.js';

const TICK_MS = 250;

const storage = safeLocalStorage();
let settings = loadSettings(storage);
let derived = deriveDurations(settings);

const audio = createAudio();
const ui = createUI(document);
const timer = createTimer({
  now: () => Date.now(), // wall clock, so time spent asleep is counted
  durations: toTimerDurations(derived),
  roundsBeforeLong: ROUNDS_BEFORE_LONG,
});

let lastTransition = timer.getState().transitionCount;

const audioArgs = () => ({ volume: settings.volume, muted: settings.muted });

function render() {
  ui.renderTimer(timer.getState(), ROUNDS_BEFORE_LONG);
}

// Keep exactly one alarm booked on the audio clock for the end of the running phase.
function syncAlarm() {
  const s = timer.getState();
  if (s.status === 'running') {
    audio.scheduleAlarm(settings.sound, { delayMs: s.remainingMs, ...audioArgs() });
  } else {
    audio.cancelAlarm();
  }
}

// Called when a phase has ended. The visual alert is always shown (by the caller);
// this adds sound, and reports honestly when the browser blocked it.
async function playAlarm() {
  const result = await audio.fireAlarm(settings.sound, audioArgs());
  if (!result.played && (result.reason === 'blocked' || result.reason === 'locked')) {
    ui.setAudioNote('Your browser blocked the alarm sound. Press Start, Resume, or Preview once to enable sound.');
  } else {
    ui.setAudioNote('');
  }
}

function tick() {
  const s = timer.getState();
  if (s.transitionCount !== lastTransition) {
    lastTransition = s.transitionCount;
    ui.setMessage(transitionMessage(s.phase), { alert: true });
    playAlarm();
    syncAlarm(); // book the next phase's end
  } else if (s.status === 'running' && !audio.hasPending()) {
    syncAlarm(); // e.g. audio was just unlocked, or settings changed
  }
  ui.renderTimer(s, ROUNDS_BEFORE_LONG);
}

// ---------- settings ----------

function updateCustomPreview() {
  const { focus, ratio } = ui.readCustomInputs();
  const parsed = parseCustomInput(focus, ratio);
  ui.setCustomPreview(
    parsed.ok
      ? `Result: ${summarizeDurations(deriveCustom(parsed.value.focusMin, parsed.value.ratio))}`
      : 'Enter a focus length (1 to 180) and a ratio (1 to 10) to see the result.',
  );
}

function applySettings(next, { syncCustomInputs = false } = {}) {
  const before = summarizeDurations(derived);
  settings = sanitizeSettings(next);
  derived = deriveDurations(settings);
  timer.setDurations(toTimerDurations(derived)); // applies from the NEXT phase; the current one is untouched
  ui.setStorageWarning(!saveSettings(storage, settings));
  ui.renderSettings(settings, derived, { syncCustomInputs });
  const running = timer.getState().status !== 'idle';
  ui.setSettingsNote(
    running && summarizeDurations(derived) !== before ? 'New durations apply from the next phase.' : '',
  );
  updateCustomPreview();
  syncAlarm();
  render();
}

// ---------- events ----------

ui.bind({
  onStartPause() {
    audio.unlock().then(syncAlarm); // unlock() starts synchronously inside this click
    const { status } = timer.getState();
    if (status === 'idle') timer.start();
    else if (status === 'running') timer.pause();
    else timer.resume();
    ui.setMessage(timer.getState().status === 'paused' ? 'Paused.' : '');
    syncAlarm();
    render();
  },
  onReset() {
    timer.reset();
    lastTransition = timer.getState().transitionCount;
    audio.cancelAlarm();
    ui.setMessage('');
    render();
    ui.focusStart(); // Reset becomes disabled, so keep keyboard focus somewhere useful
  },
  onSkip() {
    const s = timer.skip();
    lastTransition = s.transitionCount; // a user-initiated skip is not announced with an alarm
    ui.setMessage(`Skipped to ${phaseLabel(s.phase).toLowerCase()}.`);
    syncAlarm();
    render();
  },
  onPresetChange: (id) => applySettings({ ...settings, preset: id }, { syncCustomInputs: true }),
  onCustomInput() {
    ui.showCustomErrors({});
    updateCustomPreview();
  },
  onCustomApply() {
    const { focus, ratio } = ui.readCustomInputs();
    const parsed = parseCustomInput(focus, ratio);
    if (!parsed.ok) {
      ui.showCustomErrors(parsed.errors); // previous settings stay in effect
      ui.focusInvalidField(parsed.errors);
      return;
    }
    ui.showCustomErrors({});
    applySettings({ ...settings, preset: 'custom', custom: parsed.value }, { syncCustomInputs: true });
  },
  onSoundChange: (id) => applySettings({ ...settings, sound: id }),
  async onPreview() {
    audio.unlock(); // inside the click gesture
    const result = await audio.play(settings.sound, audioArgs());
    if (result.reason === 'muted') ui.setAudioNote('Sound is muted or the volume is 0. Turn Mute off and raise the volume to hear the preview.');
    else if (!result.played) ui.setAudioNote('Your browser blocked the sound. Click Preview again to enable it.');
    else ui.setAudioNote('');
  },
  onVolumeChange: (n) => applySettings({ ...settings, volume: n }),
  onMuteChange: (muted) => applySettings({ ...settings, muted }),
});

// Any first gesture (not only Start) unlocks audio; stop listening once it is running.
function unlockOnGesture() {
  audio.unlock().then(({ state }) => {
    if (state === 'running' || state === 'unsupported') {
      window.removeEventListener('pointerdown', unlockOnGesture, true);
      window.removeEventListener('keydown', unlockOnGesture, true);
    }
    syncAlarm();
  });
}
window.addEventListener('pointerdown', unlockOnGesture, true);
window.addEventListener('keydown', unlockOnGesture, true);

// ---------- start ----------

ui.setStorageWarning(storage === null);
ui.renderSettings(settings, derived, { syncCustomInputs: true });
updateCustomPreview();
render();
setInterval(tick, TICK_MS);
document.addEventListener('visibilitychange', tick); // catch up immediately when the tab returns
