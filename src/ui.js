// Rendering and event binding. Pure helpers are exported for tests; everything that touches
// the DOM lives inside createUI(), so importing this file in Node is safe.
// Rule: only textContent / value / hidden / classList / createElement are used. Never innerHTML.

import { SOUNDS } from './settings.js';

const LABELS = Object.freeze({ focus: 'Focus', shortBreak: 'Short break', longBreak: 'Long break' });
const BUTTON_TEXT = Object.freeze({ idle: 'Start', running: 'Pause', paused: 'Resume' });

// ---------- pure helpers ----------

// Rounds partial seconds UP, so the display only reads 00:00 when the phase has truly ended.
export function formatClock(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '00:00';
  const total = Math.ceil(ms / 1000);
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function phaseLabel(phase) {
  return Object.hasOwn(LABELS, phase) ? LABELS[phase] : LABELS.focus;
}

// During focus: the round in progress. During breaks: the round just finished.
export function roundNumber(state, roundsBeforeLong = 4) {
  const n = state.phase === 'focus' ? state.completedRounds + 1 : state.completedRounds;
  return Math.min(roundsBeforeLong, Math.max(1, n));
}

export function windowTitle(state) {
  if (state.status === 'idle') return 'Pomodoro';
  const paused = state.status === 'paused' ? ' (paused)' : '';
  return `${formatClock(state.remainingMs)} - ${phaseLabel(state.phase)}${paused}`;
}

export function summarizeDurations(d) {
  return `Focus ${d.focusMin} min, break ${d.shortBreakMin} min, long break ${d.longBreakMin} min`;
}

export function transitionMessage(newPhase) {
  if (newPhase === 'shortBreak') return 'Focus complete. Short break started.';
  if (newPhase === 'longBreak') return 'Focus complete. Long break started.';
  return 'Break over. Focus started.';
}

// ---------- DOM ----------

export function createUI(doc) {
  const get = (id) => {
    const node = doc.getElementById(id);
    if (!node) throw new Error(`Missing element #${id}`);
    return node;
  };

  const el = {
    countdown: get('countdown'),
    phase: get('phase-label'),
    pausedFlag: get('paused-flag'),
    round: get('round-indicator'),
    startPause: get('start-pause'),
    reset: get('reset'),
    skip: get('skip'),
    status: get('status'),
    settingsToggle: get('settings-toggle'),
    settingsPanel: get('settings-panel'),
    presetGroup: get('preset-group'),
    customForm: get('custom-form'),
    customFocus: get('custom-focus'),
    customRatio: get('custom-ratio'),
    customFocusError: get('custom-focus-error'),
    customRatioError: get('custom-ratio-error'),
    customResult: get('custom-result'),
    appliedSummary: get('applied-summary'),
    settingsNote: get('settings-note'),
    storageWarning: get('storage-warning'),
    sound: get('sound-select'),
    preview: get('preview'),
    volume: get('volume'),
    volumeOutput: get('volume-output'),
    mute: get('mute'),
    audioNote: get('audio-note'),
  };

  for (const s of SOUNDS) {
    const option = doc.createElement('option');
    option.value = s.id;
    option.textContent = s.label;
    el.sound.appendChild(option);
  }

  const last = { clock: null, phase: null, round: null, button: null, title: null };

  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function renderTimer(state, roundsBeforeLong) {
    const clock = formatClock(state.remainingMs);
    if (clock !== last.clock) {
      el.countdown.textContent = clock;
      last.clock = clock;
    }
    setText(el.phase, phaseLabel(state.phase));
    setText(el.round, `Round ${roundNumber(state, roundsBeforeLong)} of ${roundsBeforeLong}`);
    el.pausedFlag.hidden = state.status !== 'paused';
    setText(el.startPause, BUTTON_TEXT[state.status]);
    el.reset.disabled = state.status === 'idle';
    el.skip.disabled = state.status === 'idle';
    doc.body.dataset.phase = state.phase;
    doc.body.dataset.status = state.status;
    const title = windowTitle(state);
    if (doc.title !== title) doc.title = title;
  }

  function setMessage(text, { alert = false } = {}) {
    el.status.textContent = text;
    el.status.classList.toggle('is-alert', alert && text !== '');
    el.status.classList.remove('flash');
    if (alert && text !== '') {
      void el.status.offsetWidth; // restart the CSS animation (disabled under reduced motion)
      el.status.classList.add('flash');
    }
  }

  function setNote(node, text) {
    node.textContent = text;
    node.hidden = text === '';
  }

  function renderSettings(settings, derived, { syncCustomInputs = false } = {}) {
    for (const radio of el.presetGroup.querySelectorAll('input[name="preset"]')) {
      radio.checked = radio.value === settings.preset;
    }
    el.customForm.hidden = settings.preset !== 'custom';
    if (syncCustomInputs) {
      el.customFocus.value = String(settings.custom.focusMin);
      el.customRatio.value = String(settings.custom.ratio);
    }
    setText(el.appliedSummary, `Applied: ${summarizeDurations(derived)}`);
    el.sound.value = settings.sound;
    el.volume.value = String(settings.volume);
    setText(el.volumeOutput, `${settings.volume}%`);
    el.mute.checked = settings.muted;
  }

  function showCustomErrors(errors) {
    setNote(el.customFocusError, errors.focus ?? '');
    setNote(el.customRatioError, errors.ratio ?? '');
    el.customFocus.setAttribute('aria-invalid', errors.focus ? 'true' : 'false');
    el.customRatio.setAttribute('aria-invalid', errors.ratio ? 'true' : 'false');
  }

  function toggleSettings(force) {
    const open = typeof force === 'boolean' ? force : el.settingsPanel.hidden;
    el.settingsPanel.hidden = !open;
    el.settingsToggle.setAttribute('aria-expanded', String(open));
  }

  function bind(h) {
    el.startPause.addEventListener('click', h.onStartPause);
    el.reset.addEventListener('click', h.onReset);
    el.skip.addEventListener('click', h.onSkip);
    el.settingsToggle.addEventListener('click', () => toggleSettings());
    el.presetGroup.addEventListener('change', (e) => {
      if (e.target && e.target.name === 'preset') h.onPresetChange(e.target.value);
    });
    el.customForm.addEventListener('input', h.onCustomInput);
    el.customForm.addEventListener('submit', (e) => {
      e.preventDefault();
      h.onCustomApply();
    });
    el.sound.addEventListener('change', () => h.onSoundChange(el.sound.value));
    el.preview.addEventListener('click', h.onPreview);
    el.volume.addEventListener('input', () => h.onVolumeChange(Number(el.volume.value)));
    el.mute.addEventListener('change', () => h.onMuteChange(el.mute.checked));
  }

  return {
    el,
    bind,
    renderTimer,
    renderSettings,
    setMessage,
    showCustomErrors,
    toggleSettings,
    readCustomInputs: () => ({ focus: el.customFocus.value, ratio: el.customRatio.value }),
    setCustomPreview: (text) => setText(el.customResult, text),
    setSettingsNote: (text) => setNote(el.settingsNote, text),
    setStorageWarning: (visible) => {
      el.storageWarning.hidden = !visible;
    },
    setAudioNote: (text) => setNote(el.audioNote, text),
    focusStart: () => el.startPause.focus(),
    focusInvalidField: (errors) => (errors.focus ? el.customFocus : el.customRatio).focus(),
  };
}
