# Project Plan: Pomodoro Reminder App

## 1. Purpose
A simple, focused web Pomodoro timer that reminds the user when to work and when to rest. Users can pick a preset, define a custom work-to-break ratio, and choose the alarm sound. The app runs entirely in the browser with no accounts, servers, APIs, or third-party services.

**Problem:** Many people want a lightweight timer they can tune to how they work (short bursts vs. deep work) and that alerts them reliably, without installing software or creating an account.

## 2. Scope

### MVP (frozen)
| Area | Included |
|---|---|
| Timer | Focus / short break / long break cycle; start, pause, resume, reset, skip; auto-advance |
| Presets | Classic 25/5, Short 15/3, Deep Work 50/10, Ultra 90/20 |
| Custom ratio | Focus minutes + work:break ratio (e.g. 5:1); derived break shown before applying |
| Alarm | 4+ built-in synthesized sounds, preview, volume, mute |
| Alerts | Sound plus a visual indicator at the end of each interval; countdown in the browser tab title |
| Persistence | Settings saved locally in the browser |
| Accessibility | Keyboard operable, visible focus, readable contrast, reduced-motion support |

### Stretch (only if everything else is done)
Browser notifications; upload your own alarm file (session only); session history; dark mode.

### Out of scope
Accounts, backend or sync, analytics, native mobile app, any third-party API or data.

## 3. Constraints
- Total build time under 2 hours.
- Static site, no runtime dependencies, no build step, no API keys.
- Modern evergreen browsers only.
- Must run from a fresh clone of the public repository.

## 4. Assumptions
- **ASSUMPTION:** The users are individuals using the app on a laptop or phone browser while working or studying.
- **ASSUMPTION:** Long break length is 3x the short break and occurs after 4 focus rounds for all presets and custom settings (matches Classic: 5 min to 15 min).
- **ASSUMPTION:** Break length from a ratio is rounded to whole minutes with a minimum of 1.
- **ASSUMPTION:** Changing settings while a timer is running takes effect from the next phase, not the current one.
- **ASSUMPTION:** The next phase starts automatically when the previous one ends.
- Browsers block audio until the user interacts with the page, so Start must unlock audio.
- Background tabs throttle timers, so time is computed from timestamps.

## 5. Risks and Mitigations
| Risk | Mitigation |
|---|---|
| Timer drifts or is wrong after tab sleeps | End-timestamp design, tested with a simulated 10-minute gap |
| Alarm silent because of autoplay policy | Create/resume audio on the Start click; visual alert as backup |
| AI-generated code looks right but is subtly wrong | Tests first, second-model review, manual checklist, mutation check |
| Time runs out | Fixed schedule with an explicit cut order (stretch, extra presets, tab-title countdown) |
| Common app type, so weak differentiation | Value comes from engineering rigor and documented AI process, not novelty |

## 6. Schedule (under 2 hours)
| Time | Block |
|---|---|
| 0:00-0:15 | Re-align docs, `CLAUDE.md`, repo setup |
| 0:15-0:35 | Iteration 1: timer engine + tests |
| 0:35-0:55 | Iteration 2: UI |
| 0:55-1:10 | Iteration 3: presets, ratio, persistence |
| 1:10-1:25 | Iteration 4: alarm sounds |
| 1:25-1:45 | Independent review, tests, manual checklist, screenshots |
| 1:45-2:00 | README, reflection, audit, public repo check |

## 7. AI Tools and Roles
- **Claude (primary programmer):** docs, implementation, tests, README draft.
- **Second model (reviewer):** independent code review and final rubric audit.
All prompts and responses are screenshotted into `/screenshots`; real successes, mistakes, and corrections are recorded in `docs/ai-log.md`.

## 8. Deliverables
Public GitHub repo with source, `/screenshots`, README (6 required sections), `architecture.md`, `security.md`, `CLAUDE.md`, `requirements.md`, `ui-design.md`, `test-plan.md`, `ai-log.md`.

See `architecture.md` for ADR-001 explaining the pivot from the earlier campus-events idea.
