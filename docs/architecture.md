# Architecture: Pomodoro Reminder App

## 1. Overview
A static single-page web app: HTML, CSS, and vanilla JavaScript ES modules. There is no backend, no build step, no dependencies, and no network use at runtime. All state lives in memory plus `localStorage`.

## 2. Modules
| File | Responsibility | Touches DOM / audio? |
|---|---|---|
| `src/timer.js` | State machine and time calculation (pure, injected clock) | No |
| `src/settings.js` | Presets, ratio math, validation, load/save with fallback | Storage only (try/catch) |
| `src/audio.js` | Synthesized sounds, volume, mute, context unlock | Audio |
| `src/ui.js` | Rendering and event handlers | DOM |
| `src/main.js` | Wires modules together, owns the update loop | DOM |
| `tests/*.test.js` | Unit tests for `timer.js` and `settings.js` using `node --test` | No |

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

## 3. Timer State Machine
Statuses: `idle`, `running`, `paused`. Phases: `focus`, `shortBreak`, `longBreak`.

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> running: start
  running --> paused: pause
  paused --> running: resume
  running --> running: phase ends (next phase auto-starts)
  running --> idle: reset
  paused --> idle: reset
```
Phase order: focus → shortBreak → focus → ... ; after the 4th completed focus, the break is `longBreak`, then the round counter resets. `skip` ends the current phase immediately and follows the same rules.

**Timing rule:** while running, the engine stores `endsAt = now + remaining`. Remaining time is always `endsAt - now`. Pause stores the remaining value; resume recomputes `endsAt`. If one update arrives after several phases would have elapsed (for example after the computer sleeps), the engine advances through them using the stored timestamps; ASSUMPTION: it plays one alarm for the most recent phase change, not one per missed phase.

## 4. Data Model
```
Settings {
  preset: 'classic' | 'short' | 'deep' | 'ultra' | 'custom',
  custom: { focusMin: int 1..180, ratio: number 1..10 },
  sound: 'chime' | 'bell' | 'beep' | 'soft',
  volume: int 0..100,
  muted: boolean
}
Derived { focusMin, shortBreakMin, longBreakMin, roundsBeforeLong: 4 }
```
Presets: classic 25/5, short 15/3, deep 50/10, ultra 90/20. Long break = 3 × short break. Custom short break = round(focus ÷ ratio), minimum 1.

## 5. Audio Design
Sounds are generated with Web Audio oscillators and gain envelopes (no audio files). The audio context is created or resumed inside the Start button handler to satisfy browser autoplay policy. If the context is still suspended when an alarm fires, the visual indicator is the fallback. Each sound lasts at most 3 seconds.

## 6. Persistence
Settings are stored as JSON under one key. On load, parse in try/catch, validate every field, and replace invalid fields with defaults. A storage failure (private mode, quota) is non-fatal: the app runs with in-memory settings.

## 7. Testing Approach
Pure logic is tested with Node's built-in runner and an injected clock (no real waiting). DOM and audio are verified with the manual checklist in `test-plan.md`. A mutation check (deliberately breaking three functions) validates that the tests detect faults.

## 8. Hosting
Any static host; GitHub Pages is optional. Local: `npm start` serves the folder statically, or open `index.html`.

---

## Architecture Decision Records

### ADR-001: Pivot from campus events app
- **Status:** Accepted
- **Context:** The original project (NinerPulse) was a UNC Charlotte campus events heatmap with countdowns and lot-closure overlays. It needed data from several university sources. Research found an RSS feed for the official campus events calendar, but no public feed or API for the student-organization events platform, and closure information existed only as free-form web posts. Terms of use for reuse were unclear, and obtaining API access or permission was not realistic within the course timeline, which is now under 2 hours.
- **Options considered:**
  1. **Keep the scope with manually curated data.** Hand-enter events and closures. Reduces legal exposure, but the manual data would go stale immediately, would still require building maps, geometry, and a heatmap model, and does not fit the time available.
  2. **Reduce to mock data.** Build the same app on invented events. Fast and legally safe, but the app would show fake information and demonstrate little real-world engineering; it could also mislead anyone who mistook it for real data.
  3. **Pivot to a self-contained app.** Choose a product with no external dependencies and a scope that can complete every SDLC phase properly.
- **Decision:** Option 3. Build a static Pomodoro timer with presets, a custom ratio, and a custom alarm sound.
- **Consequences:**
  - (+) No legal, API, or key concerns; reproducible from a fresh clone; the full SDLC (implementation, tests, docs) fits in the time.
  - (+) Planning work from the campus app is kept as honest evidence of requirements and feasibility analysis, and informs this decision.
  - (+) The saved effort goes to testing and review, which the rubric weights.
  - (-) Lower novelty; a common app category.
  - (-) Earlier planning, requirements, and design had to be rewritten, a sunk cost.
  - (-) Some campus-specific research (data sources, heatmap model) is unused.

### ADR-002: Compute time from end timestamps
- **Context:** Browsers throttle timers in background tabs; counting `setInterval` ticks drifts.
- **Options:** (a) decrement a counter each tick; (b) store `endsAt` and derive remaining time from the clock; (c) a Web Worker timer.
- **Decision:** (b). It is correct regardless of tick frequency and is easy to test with an injected clock. (c) adds complexity without need.
- **Consequences:** Needs an injectable clock; behavior after long sleeps must be defined (see section 3).

### ADR-003: Synthesized alarm sounds
- **Context:** The user must be able to customize the alarm; bundled audio files raise licensing and size questions.
- **Options:** (a) bundled audio files; (b) Web Audio synthesis; (c) user-uploaded files only.
- **Decision:** (b) for the MVP; (c) is a stretch feature.
- **Consequences:** No assets or licensing; sounds are simple; behavior depends on Web Audio support and the autoplay unlock described above.

### ADR-004: Vanilla JS, no build step, no dependencies
- **Context:** Under 2 hours; graders must run it easily.
- **Options:** (a) React + Vite; (b) vanilla ES modules.
- **Decision:** (b). Nothing to install, fewer failure points, and pure logic is directly testable with Node's built-in runner.
- **Consequences:** Hand-written DOM code; more care needed to keep `ui.js` simple.
