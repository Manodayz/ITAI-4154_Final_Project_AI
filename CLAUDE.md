# CLAUDE.md

## Project
A static, dependency-free web Pomodoro timer. It cycles focus, short-break, and long-break phases, offers presets (Classic 25/5, Short 15/3, Deep Work 50/10, Ultra 90/20), a custom focus length with a work:break ratio, and a customizable synthesized alarm sound. It runs entirely in the browser: no backend, no network calls, no accounts, no API keys. Settings persist in `localStorage`.

## Source of truth (read before coding)
- `docs/plan.md`: scope (MVP frozen), constraints, assumptions
- `docs/requirements.md`: FR-01..10, NFR-01..06, user stories
- `docs/architecture.md`: modules, state machine, data model, ADRs
- `docs/security.md`: threats and required controls
- `docs/ui-design.md`: screens, states, accessibility checklist

If code and docs disagree, stop and ask. Do not silently change either. Do not add features beyond the MVP.

## Commands
- `npm test`: runs `node --test` (auto-discovers `tests/*.test.js`; the literal `node --test tests/` fails on Node 22)
- `npm start`: serves the project folder statically at http://localhost:8080
  (implemented by a small dependency-free Node script, ASSUMPTION: `scripts/serve.js`)

## Layout
`index.html` · `src/{timer,settings,audio,ui,main}.js` · `src/styles.css` · `tests/*.test.js` · `docs/` · `screenshots/`

## Conventions
- Vanilla JavaScript ES modules (`import`/`export`). No frameworks, no build step, no bundler, no TypeScript.
- Zero runtime and zero dev dependencies. `package.json` contains scripts only.
- Small named functions, `const` by default, no global mutable state outside `main.js`.
- Comments explain why, not what. No dead code or unused exports.
- All times are milliseconds internally; minutes only at the settings boundary.

## Rules
1. **Pure logic, separate from DOM.** `timer.js` and `settings.js` must not touch `document`, `window`, audio, or real time. Pass the clock in as a `now` function parameter.
2. **Timer uses end timestamps, never tick counting.** While running, store `endsAt`; remaining = `endsAt - now()`. Pause stores remaining; resume recomputes `endsAt`. The display loop only reads and renders.
3. **Never use `innerHTML` (or `outerHTML`, `insertAdjacentHTML`, `eval`, inline handlers) with user or stored data.** Use `textContent` and DOM APIs.
4. **Validate and clamp all inputs** with one shared validator: focus 1-180 min, ratio 1-10, volume 0-100. Reject NaN, empty, negative, and out-of-range values with a visible message. Never start a timer with invalid values.
5. **`localStorage` only inside try/catch.** Parse, validate every field, and fall back to defaults for anything missing or corrupted. A storage failure must never crash the app.
6. **Audio:** create or resume the `AudioContext` inside the Start/Preview click handler. No autoplaying `<audio>`. Each sound is 3 seconds or less. A visual alert must always accompany the sound.
7. **Tests with every logic change.** Write the failing test first, then implement. Update tests when behavior legitimately changes, and say so.
8. **Never weaken tests:** do not delete, skip, loosen assertions, or mock away the unit under test to make them pass. If a test seems wrong, explain why and ask.
9. **Plan before touching more than 2 files.** List the files and tests, then wait for my "go".
10. **No new dependencies**, including CDN scripts, fonts, or audio files. Ask first.
11. **Stay in scope.** Edit only files needed for the task. No drive-by refactors.
12. **Accessibility is a requirement:** keyboard operable, visible focus, text alongside color, announce phase changes (not every second), respect `prefers-reduced-motion`.
13. **Security:** no secrets in the repo; follow the controls in `docs/security.md`.
14. **Report honestly.** Paste real command output. State assumptions, unverified items, and requirements not fully met. Do not claim something works unless it was run.

## Definition of Done
- [ ] Behavior matches the relevant FR/NFR/user story in `docs/requirements.md`
- [ ] `npm test` passes, with new or updated tests for any logic change (output pasted)
- [ ] No new dependencies, no `innerHTML` with dynamic data, no external network requests
- [ ] Inputs validated and clamped; corrupted or missing storage handled
- [ ] Manual check done in the browser (steps given for me to repeat)
- [ ] Keyboard-only use and 375 px width still work
- [ ] Docs updated if behavior or a decision changed
- [ ] Self-review written: assumptions, doubts, unmet requirements
- [ ] Small, descriptive commit; I get a summary of files changed

## Do not
- Do not count ticks to track time.
- Do not add features, presets, themes, or libraries not in the MVP.
- Do not edit `docs/` ADRs or requirements without asking.
- Do not commit `node_modules`, editor files, or OS junk.
