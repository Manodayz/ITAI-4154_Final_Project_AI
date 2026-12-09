# Pomodoro Reminder App

> DRAFT. Items marked **TODO** need your evidence or decision. Nothing in sections 4 and 5 is claimed until `docs/ai-log.md` exists.

## Quick start

```bash
git clone <your-repo-url> && cd <repo-folder>
npm test     # 87 unit tests, no install step (the project has zero dependencies)
npm start    # then open http://localhost:8080
```

Use `npm start`. Opening `index.html` directly does not work, because browsers block JavaScript modules loaded from `file://` (verified in Chrome: the Start button does nothing). Developed and tested on Node 22; `package.json` declares Node 18+ but that has not been verified.

---

## 1. Project Overview

**Name:** Pomodoro Reminder App (**TODO:** confirm the final project name)

**Purpose:** A simple Pomodoro timer in the browser that reminds you when to focus and when to rest. You can pick a preset or define your own work-to-break ratio, and choose the alarm sound. It runs entirely client-side: no accounts, no server, no network requests, no API keys.

### Features

| Feature | Screenshot |
|---|---|
| Focus, short break, and long break cycle with automatic advance; long break after 4 focus rounds | ![Running timer on a phone](screenshots/06-final-app/02-running-375px.png) |
| Start / Pause / Resume, Reset, Skip, and a "Round n of 4" indicator | ![Running timer on desktop](screenshots/06-final-app/05-running-desktop.png) |
| Four presets: Classic 25/5, Short 15/3, Deep Work 50/10, Ultra 90/20 | ![Settings panel with presets](screenshots/06-final-app/03-settings-custom-375px.png) |
| Custom focus length and work:break ratio, with the resulting focus, break, and long-break minutes shown **before** applying; invalid input is rejected with a message | ![Custom ratio form](screenshots/06-final-app/03-settings-custom-375px.png) |
| Alarm sound picker (4 synthesized sounds, no audio files), Preview, volume, mute | ![Alarm settings](screenshots/06-final-app/03-settings-custom-375px.png) |
| Visual alert at the end of every phase, and a note when new settings apply from the next phase | ![Phase-ended banner](screenshots/06-final-app/04-phase-ended-desktop.png) |
| Countdown and phase in the browser tab title | *[Screenshot placeholder: browser tab showing "24:31 - Focus". **TODO:** capture by hand]* |
| Settings remembered between visits | *[Screenshot placeholder: settings restored after reload. **TODO**]* |
| Keyboard operable with a visible focus ring | *[Screenshot placeholder: focus ring on a control. **TODO**]* |
| Respects `prefers-reduced-motion`; layout works down to 375 px | ![Idle timer at 375 px](screenshots/06-final-app/01-idle-375px.png) |

### Pivot decision (ADR-001)

The project started as **NinerPulse**, a UNC Charlotte campus-events heatmap with start/end countdowns and lot-closure overlays. It was dropped because it depended on third-party data with unclear terms of use and on API access that could not be obtained in the available time:

- Research found an RSS feed for the official campus events calendar, but **no public feed or API** for student-organization events, and closure information existed only as free-form web posts.
- Options considered: (1) keep the scope with manually curated data, (2) build the same app on mock data, (3) pivot to a self-contained app.
- Option 1 would go stale immediately and still needed maps and a heatmap model; option 2 would show fake information and demonstrate little real engineering.
- **Decision:** option 3, a static Pomodoro timer with no external dependencies, so every SDLC phase (including tests and documentation) could be completed properly.
- **Consequences:** no legal, API, or key concerns and a reproducible build, at the cost of a less novel product and some discarded planning work. Full record: [ADR-001 in `docs/architecture.md`](docs/architecture.md).

**TODO:** add the original NinerPulse planning, requirements, and design screenshots (or files) to `/screenshots`, since the assignment asks for planning screenshots.

### Known limitations

- Two issues from the independent review are reproduced and **open**: after several missed phases no new alarm sounds for the latest phase, and a storage *read* failure does not trigger the "settings cannot be saved" warning ([`docs/test-plan.md`](docs/test-plan.md) section 6).
- In a long-hidden tab, only the first alarm is guaranteed on time; later alarms may be late until the page's timers run.
- Audibility, hidden-tab behavior, sleep/wake, Firefox/Safari, and screen readers are **not yet verified**; those rows in the test plan are blank for manual testing.

---

## 2. Architecture Summary

A static single-page app: HTML, CSS, and vanilla JavaScript ES modules. No backend, no build step, no runtime dependencies.

```mermaid
flowchart LR
  UI[ui.js] -- user actions --> Main[main.js]
  Main --> Timer[timer.js]
  Main --> Settings[settings.js]
  Main --> Audio[audio.js]
  Settings -- read/write --> LS[(localStorage)]
  Timer -- phase ended --> Main
  Main -- render state --> UI
```

| Module | Responsibility |
|---|---|
| `src/timer.js` | Pure state machine (phases and statuses) with an injected clock |
| `src/settings.js` | Presets, ratio math, validation, safe load/save |
| `src/audio.js` | Synthesized sounds (Web Audio), volume, mute, autoplay unlock, alarm booked on the audio clock |
| `src/ui.js` | Rendering and event binding (no `innerHTML`) |
| `src/main.js` | Wiring and the 250 ms update loop |

### Key design decisions

- **Time from end timestamps, not tick counting** ([ADR-002](docs/architecture.md)): remaining time is `endsAt - now()`, so late or throttled ticks cannot cause drift. A long gap is caught up arithmetically.
- **Synthesized sounds** ([ADR-003](docs/architecture.md)): no audio files or licensing; customization via sound choice, volume, and mute.
- **Vanilla JS, no build step** ([ADR-004](docs/architecture.md)): nothing to install, and pure logic is testable with Node's built-in runner.
- **Settings changes apply from the next phase**: the current phase's end time is never moved, which keeps pause/resume and remaining time correct.
- **Rules** are documented in [`docs/architecture.md`](docs/architecture.md): short break = `round(focus ÷ ratio)` whole minutes (minimum 1), long break = 3 × short break after 4 rounds, focus 1 to 180 min, ratio 1 to 10, volume 0 to 100.
- **Security**: no network, no unsafe HTML APIs, validated and clamped input, corrupted storage falls back to defaults ([`docs/security.md`](docs/security.md)).

### Testing at a glance

87 unit tests (`npm test`) plus a browser verification script and a contrast checker. A mutation check (3 required bugs plus 6 extra probes) found three weak spots; tests were added to kill them. Details, requirement traceability, and the manual test table are in [`docs/test-plan.md`](docs/test-plan.md).

---

## 3. AI Models and Tools Used

| Tool / model | Role in this project | Evidence |
|---|---|---|
| **Claude (Sonnet 5.5)**, used as the primary programmer in a Claude Code session | Re-aligned the planning, requirements, architecture, security, and UI documents after the pivot; wrote `CLAUDE.md`; implemented the timer, settings, audio, and UI; wrote the unit tests; wrote and ran the browser checks, contrast check, and mutation check; drafted `docs/test-plan.md` and this README | Source and tests in this repo; screenshots (**TODO:** add prompt screenshots to `/screenshots`) |
| **Independent reviewer model** | Reviewed the delivered zip against the documented requirements and reported 2 implementation issues and 1 testing gap | [`docs/independent-review.md`](docs/independent-review.md). **TODO: need evidence** of which model/product produced it |
| **Planning tools used for the original NinerPulse plan** | Initial planning, requirements, and design before the pivot | **TODO: need evidence** (which tools, and screenshots) |
| Playwright + headless Chrome | Verification tooling only, not AI; runs [`scripts/browser-check.py`](scripts/browser-check.py) | Not a project dependency |

---

## 4. AI Engineering Analysis

> **TODO: need evidence.** `docs/ai-log.md` does not exist yet. Create it from the template in the project plan, then fill each item below with entry numbers (for example "Entry #4").

- **What AI tools did particularly well:** TODO: need evidence
- **Where AI struggled or failed:** TODO: need evidence
- **Tradeoffs and challenges:** TODO: need evidence
- **Prompting strategies that worked:** TODO: need evidence
- **Prompting strategies that did not work:** TODO: need evidence

---

## 5. Engineering Reflection

> **TODO: need evidence.** Write this section in your own voice once `docs/ai-log.md` exists.

- **How I would have approached the project without AI:** TODO: need evidence
- **What AI helped me accomplish more effectively:** TODO: need evidence
- **What AI made more difficult or potentially worse:** TODO: need evidence
- **What I learned about engineering software with AI:** TODO: need evidence

---

## 6. Supporting Documentation and Context Files

| File | Purpose |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | Instructions and rules given to the AI coding agent (conventions, Definition of Done, "do not" list) |
| [`docs/plan.md`](docs/plan.md) | Scope, constraints, assumptions, risks, schedule |
| [`docs/requirements.md`](docs/requirements.md) | FR-01 to FR-10, NFR-01 to NFR-06, personas, user stories, traceability |
| [`docs/architecture.md`](docs/architecture.md) | Modules, state machine, data model, ADR-001 (pivot) to ADR-004 |
| [`docs/security.md`](docs/security.md) | Assets, trust boundaries, threats, required controls |
| [`docs/ui-design.md`](docs/ui-design.md) | Screens, states, design decisions, accessibility checklist |
| [`docs/test-plan.md`](docs/test-plan.md) | Test strategy, requirement traceability, manual test table, mutation results, review-finding status |
| [`docs/independent-review.md`](docs/independent-review.md) | The independent review of the delivered code |
| `docs/ai-log.md` | **TODO: does not exist yet.** Running log of AI wins, mistakes, and corrections |
| [`scripts/serve.js`](scripts/serve.js) | Dependency-free local static server (`npm start`) |
| [`scripts/browser-check.py`](scripts/browser-check.py) | Optional browser verification (needs Playwright on your machine) |
| [`scripts/contrast-check.mjs`](scripts/contrast-check.mjs) | WCAG contrast check read from `src/styles.css` |
| [`tests/`](tests) | Unit tests (`node --test`) |
| [`screenshots/`](screenshots) | Screenshots of the completed app (`06-final-app/`). **TODO:** add planning, design, implementation, and testing folders |
