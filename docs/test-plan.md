# Test Plan: Pomodoro Reminder App

Last executed: 2026-12-08 · Node v22.23.5 · Chrome (headless, via Playwright) · app served by `npm start`.

## 1. How to run

| What | Command | Needs |
|---|---|---|
| Unit tests (87) | `npm test` | Node only, no install |
| Contrast check (12 color pairs, read from `styles.css`) | `node scripts/contrast-check.mjs` | Node only |
| Browser checks (fast, mocked clock, ~35 s) | `python3 scripts/browser-check.py` | Python + Playwright on your machine, app running |
| + real-time alarm booking (~65 s) | `python3 scripts/browser-check.py --realtime` | same |
| + JS-stall / sleep simulation (~135 s) | `python3 scripts/browser-check.py --stall` | same |

Playwright is optional verification tooling. It is **not** a project dependency (`package.json` has none).

## 2. Strategy and honest limits

| Layer | Tool | Proves | Cannot prove |
|---|---|---|---|
| Unit | `node --test`, injected clock, fake Web Audio | Timer, ratio math, validation, storage fallback, alarm de-duplication logic | Real browser behavior |
| Browser (automated) | `scripts/browser-check.py` | DOM wiring, title, keyboard, layout at 375 px, persistence, that notes **start** | That sound is **audible**; truly hidden-tab behavior; other browsers; screen readers |
| Manual | Human, real devices | Audibility, real background tabs, sleep, real phone, other browsers, screen reader | n/a |
| Mutation | Hand-applied bugs | That unit tests detect faults | n/a |

Audio is verified by counting oscillator notes that start on an instrumented `AudioContext`. Headless Chrome reported the tab as always "visible", so background-tab behavior in a *hidden* tab is **not** verified by automation. A 130 s main-thread freeze is used as a stand-in for throttling or sleep.

## 3. Automated unit tests (87, all passing, about 0.4 s)

| File | Tests | Covers |
|---|---|---|
| `tests/timer.test.js` | 29 | State machine, end-timestamp timing, gaps, skip, reset, `setDurations` |
| `tests/settings.test.js` | 28 | Presets, ratio math, input validation, sanitizing, load/save |
| `tests/audio.test.js` | 22 | Sound definitions, volume curve, unlock/blocked/muted paths, booked alarm, de-duplication |
| `tests/ui.test.js` | 8 | `formatClock`, labels, round number, tab title, messages |

Notation: `T`=timer, `S`=settings, `A`=audio, `U`=ui, followed by the line number of the test in that file.

### 3.1 Traceability matrix (requirements → tests)

| Req | Automated unit tests | Browser check IDs (section 5) |
|---|---|---|
| FR-01 cycle, auto-advance, long break | T:143, T:161, T:170, T:194, T:208, T:224, T:238, T:256, T:283, U:43 | CORE-06, BG-05 |
| FR-02 start/pause/resume/reset/skip | T:80, T:90, T:100, T:118, T:130, T:269, T:283, T:302, T:318, T:326, T:351 | CORE-02..04, CORE-07, AUD-09 |
| FR-03 four presets | S:46, S:93, S:162 | CORE-05, KEY-04 |
| FR-04 custom ratio + preview | S:73, S:77, S:86, S:109, S:116, S:125, U:61 | CUS-01, CUS-04 |
| FR-05 invalid input rejected | S:64, S:132, S:142, S:151 | CUS-02, CUS-03 |
| FR-06 alarm + visual indicator at phase end | A:80, A:196, A:253, A:266, A:280, A:290, A:302, U:68 | AUD-08, AUD-12, BG-06 |
| FR-07 4+ sounds, preview, volume, mute | A:75, A:80, A:97, A:102, A:147, A:157, A:166, S:53 | AUD-01, AUD-03, AUD-10, AUD-11 |
| FR-08 countdown in tab title (Should) | U:14, U:29, U:53 | CORE-02, CORE-03 |
| FR-09 persistence + fallback | S:162, S:175, S:186, S:192, S:197, S:214, S:225, S:233, S:240, S:245, S:255, S:263, S:269, S:278 | PER-01, PER-02a-c, PER-03a-c |
| FR-10 settings change mid-phase | T:364, T:379, T:388, T:395 | CORE-05 |
| NFR-01 accuracy ±1 s incl. gaps | T:100, T:161, T:208, T:224, T:238, T:256 | BG-03, BG-05, AUD-12 |
| NFR-02 no network / dependencies | (static) | NET-01, NET-02, SEC-01 |
| NFR-03 accessibility | (none at unit level) | KEY-01..04, RM-01/02, CON-01; manual A11Y-01 |
| NFR-04 responsive 375 px, browsers | (none at unit level) | W375-01..05; manual XB-01/02 |
| NFR-05 input safety | T:39, T:395, S:132, S:142, S:151, S:197, S:214, S:225, S:233, S:240 | PER-02, PER-03, SEC-01 |
| NFR-06 testability | `npm test` = 87 tests in under 0.5 s, zero dependencies (run 2026-12-08) | n/a |

Every **Must** functional requirement (FR-01 to FR-07, FR-09, FR-10) has at least one automated test.

### 3.2 Edge cases from `requirements.md` section 6

| Edge case | Covered by |
|---|---|
| Zero / negative values | S:132, S:142, T:39 |
| Decimals in ratio | S:125, S:77 |
| Ratio giving a sub-minute break (rounds up to 1) | S:77 |
| Pause at 0:00 | T:130 |
| Skip during the last round | T:283 |
| Settings change mid-phase | T:364, T:379, T:388, CORE-05 |
| System sleep / tab throttling | T:208, T:224, T:238, T:256, BG-03, BG-05; manual BG-01, BG-02, BG-07 |
| Storage unavailable | S:225, S:269, PER-03a/b/c (gap: PER-03d) |

## 4. Mutation check (2026-12-08)

Method: apply **one** small bug, run `npm test`, record, restore from backup, confirm the file checksum equals the original. Baseline was 84/84 passing at the time.

### 4.1 Required: three critical functions

| ID | Function | Bug introduced | Result | Failing tests (examples) |
|---|---|---|---|---|
| M1 | `timer.js` `advance()` | next phase end measured from "now" instead of the previous end (drift) | **Killed** (5 failing) | "late observation does not drift…", "10-minute gap…", "roundsBeforeLong is configurable" |
| M2 | `settings.js` `deriveCustom()` | `Math.round` changed to `Math.floor` | **Killed** (1 failing) | "deriveCustom rounds to whole minutes (half rounds up)…" |
| M3 | `audio.js` `fireAlarm()` | `>=` flipped to `<=` in the "already sounded" check | **Killed** (2 failing) | "fireAlarm does not double-play…", "…cancels a not-yet-due scheduled alarm…" |

### 4.2 Extra probes

| ID | Function | Bug introduced | Result | Action |
|---|---|---|---|---|
| X1 | `timer.js` `skip()` (paused) | keeps old remaining time | Killed (1) | none |
| X2 | `settings.js` `parseCustomInput()` | focus limit off by one (181 accepted) | Killed (1) | none |
| X3 | `audio.js` `scheduleAlarm()` | negative delay no longer clamped to 0 | **Survived** | Added test `A:302` (negative and non-finite delays). Re-run: killed |
| X4 | `settings.js` `loadSettings()` | size guard `>` became `>=` (boundary) | **Survived** | Added test `S:278` (exactly 10,000 chars accepted, 10,001 rejected). Re-run: killed |
| X5 | `ui.js` `roundNumber()` | upper clamp to "of N" removed | **Survived** | Added test `U:76` (out-of-range counts). Re-run: killed |
| X6 | `timer.js` `resume()` | restarts full phase instead of continuing | Killed (2) | none |

After all reverts and the three new tests: **87/87 passing**, all files verified identical to their pre-mutation checksums.

Note: while writing the X4 test, my first version had an arithmetic mistake and failed on the **unmutated** code. It was a test bug, found because every new test is also run against the original code. The assertions were not weakened; the padding length was corrected.

## 5. Browser and manual tests

"Run by" = **Claude** means executed in this build via `scripts/browser-check.py` (headless Chrome). **Human** rows are intentionally blank: they need ears, a real hidden tab, a real device, or another browser.

### 5.1 Audio

| ID | Run by | Steps | Expected | Actual | Pass/Fail |
|---|---|---|---|---|---|
| AUD-01 | Claude | Settings → choose Bell → Preview | The 5 notes of Bell start immediately | +5 notes started (instrumented AudioContext). Audibility not tested | PASS |
| AUD-02 | Human | Preview each of Chime, Bell, Beep, Soft at 70% and 100% | Each audible, clearly different, each ≤ 3 s, no clicks or distortion | | |
| AUD-03 | Claude | Mute on → Preview | No notes; hint "Sound is muted…" shown | 0 notes; hint shown | PASS |
| AUD-04 | Claude | Mute on, Start, run to phase end | Banner "Short break started"; no notes | Banner shown; +0 notes | PASS |
| AUD-05 | Human | Move the volume slider from 0 to 100 while previewing | 0 = silent; louder as it rises | | |
| AUD-06 | Claude | Click Start | AudioContext created and `running` | 1 context, state `running` | PASS |
| AUD-07 | Human | Block sound for the site in the browser (or Safari "Never Auto-Play"). Custom 1:1, Start, wait 1 min | Visual banner appears; a hint says sound was blocked; no crash | | |
| AUD-08 | Claude | Start, run clock to the end of focus | One alarm (3 chime notes) + banner + alert styling | +3 notes; "Focus complete. Short break started." | PASS |
| AUD-09 | Claude | Press Skip mid-phase | Moves to next phase; no alarm | No notes started | PASS |
| AUD-10 | Claude | Open the sound picker | At least 4 sounds | chime, bell, beep, soft | PASS |
| AUD-11 | Claude | Set volume to 30 | Readout "30%" | "30%" | PASS |
| AUD-12 | Claude | Real time: Custom 1:1 + Beep, Start, wait 63 s | Alarm booked on the audio clock for ~60 s; phase flips; no extra immediate notes | Booked 6 notes (two bookings, the first is replaced), first at +60.00 s, context `running`; after 63 s phase "Short break", immediate notes 0, audio clock 63.7 s | PASS |
| AUD-13 | Human | Custom 1:1, Start with speakers/headphones, wait 1 min | Alarm audible at the real end of the phase, once | | |

### 5.2 Background tab, throttling, and sleep

| ID | Run by | Steps | Expected | Actual | Pass/Fail |
|---|---|---|---|---|---|
| BG-01 | Human | Custom 1:1, Start, switch to another tab/window for 70 s | Alarm heard at about 60 s; on return the phase and title are correct | | |
| BG-02 | Human | Custom 1:1, leave the tab hidden for 5+ minutes (several phases) | First alarm on time; record when later ones sound. Later alarms may be late (known limitation) | | |
| BG-03 | Claude | Real time: Custom 1:1, Start, freeze the page's JS for 130 s (2 phases missed) | After unfreezing: Focus, Round 2 of 4, about 00:50 left, banner "Break over. Focus started." | Focus / Round 2 of 4 / 00:49 / "Break over. Focus started." | PASS |
| BG-04 | Claude | Same run as BG-03: check alarm after catch-up | One alarm for the **latest** phase change (architecture assumption) | **0** new notes after catch-up; the alarm booked earlier had already sounded, so none was played for the latest phase. Reproduces review finding 1 | **FAIL (known, open)** |
| BG-05 | Claude | Mocked clock: Start, jump 31 min in one step | Focus, Round 2 of 4, about 24:00, banner "Break over. Focus started." | Focus / Round 2 of 4 / 23:59 / "Break over. Focus started." | PASS |
| BG-06 | Claude | Same jump as BG-05 | Exactly one alarm, not one per missed phase | +3 notes (one chime) | PASS |
| BG-07 | Human | Custom 1:1, Start, put the computer to sleep for 2+ minutes, wake | Correct phase shown within about 1 s of waking; exactly one alarm | | |

### 5.3 Persistence

| ID | Run by | Steps | Expected | Actual | Pass/Fail |
|---|---|---|---|---|---|
| PER-01 | Claude | Set Custom 45 @ 4:1, Bell, volume 30, Mute; reload | All restored; idle countdown 45:00 | All restored | PASS |
| PER-02a | Claude | Store `{not json`; load | Defaults, no errors | 25:00, no console errors | PASS |
| PER-02b | Claude | Store preset `turbo`, volume 9999, sound `x`; load | Clamped/defaulted | 25:00, no errors | PASS |
| PER-02c | Claude | Store `null`; load | Defaults | 25:00 | PASS |
| PER-03a | Claude | `localStorage` access throws | App runs; "cannot be saved" warning shown | Runs; warning visible | PASS |
| PER-03b | Claude | `setItem` throws (quota) then change preset | App keeps working; warning appears | Working; warning visible | PASS |
| PER-03c | Claude | `getItem` throws | App loads with defaults | 25:00 | PASS |
| PER-03d | Claude | Same as PER-03c: is the warning shown? | Warning shown (storage unavailable) | Warning **not** shown. Reproduces review finding 2 | **FAIL (known, open)** |
| PER-04 | Human | Use a private/incognito window; change settings; reload | Works; note any warning or lost settings | | |

### 5.4 Keyboard use

| ID | Run by | Steps | Expected | Actual | Pass/Fail |
|---|---|---|---|---|---|
| KEY-01 | Claude | Press Tab twice from page load | Settings, then Start (disabled Reset/Skip skipped) | settings-toggle, start-pause | PASS |
| KEY-02 | Claude | Focus Start, press Space | Timer starts; Reset and Skip become enabled | Button reads "Pause"; both enabled | PASS |
| KEY-02b | Claude | Tab after starting | Reset, then Skip | reset, skip | PASS |
| KEY-03 | Claude | Inspect the focused control's outline | Visible outline | solid 3px | PASS |
| KEY-04 | Claude | Focus a preset radio, press ArrowDown | Next preset selected and applied | Short 15/3 applied ("Focus 15 min, break 3 min, long break 9 min") | PASS |
| KEY-05 | Human | Run a whole session using only Tab, Shift+Tab, Space, Enter, arrows (real OS) | Everything reachable and operable; focus never lost | | |
| KEY-06 | Human | Use a screen reader (NVDA / VoiceOver) through one phase change | Labels read correctly; phase change announced; seconds are **not** announced every second | | |

### 5.5 375 px width

| ID | Run by | Steps | Expected | Actual | Pass/Fail |
|---|---|---|---|---|---|
| W375-01 | Claude | 375 px viewport, idle | No horizontal scroll | scrollWidth 375 / 375 | PASS |
| W375-02 | Claude | Settings + Custom form open | No horizontal scroll | 375 / 375 | PASS |
| W375-03 | Claude | Look at the ": 1" after the ratio field | Stays on one line | 24 px high (one line) | PASS |
| W375-04 | Claude | Measure buttons, selects, inputs, radio/checkbox labels | Each hit area at least 40 px tall | None under 40 px | PASS |
| W375-05 | Claude | Click the label text of "Ultra 90/20" | Preset selected | Selected | PASS |
| W375-06 | Human | Use on a real phone, one-handed, in daylight | Controls reachable; countdown readable | | |
| W375-07 | Human | Browser zoom 200%, and a 320 px-wide window | Still usable without losing function | | |

Earlier in this build the ratio suffix wrapped onto two lines at 375 px (seen in a screenshot). It was fixed in CSS and W375-03 now guards it.

### 5.6 Reduced motion

| ID | Run by | Steps | Expected | Actual | Pass/Fail |
|---|---|---|---|---|---|
| RM-01 | Claude | Emulate `prefers-reduced-motion: reduce`; trigger a **real** phase-end alert | Alert banner has the flash class but no animation | flash=true, animation=none | PASS |
| RM-02 | Claude | Same alert with no preference | The banner **does** animate (proves RM-01 is not vacuous) | flash=true, animation=pulse | PASS |
| RM-03 | Human | Toggle the OS "reduce motion" setting in a real browser, trigger an alert | Pulse animation stops when reduced | | |

### 5.7 Other checks

| ID | Run by | Steps | Expected | Actual | Pass/Fail |
|---|---|---|---|---|---|
| CON-01 | Claude | `node scripts/contrast-check.mjs` | All text pairs ≥ 4.5:1; UI pairs ≥ 3:1 | 12/12 pass. Lowest text ratio 6.52:1 (white on the short-break color); lowest UI ratio 4.83:1 | PASS |
| NET-01 | Claude | Watch network requests across the whole browser flow | Only same-origin requests | 0 external requests | PASS |
| NET-02 | Claude | Watch console across the flow | No errors or CSP violations | None | PASS |
| SEC-01 | Claude | `grep -rnE "innerHTML\|outerHTML\|insertAdjacentHTML\|eval\(\|document\.write\|https?://" src index.html` | No unsafe HTML APIs, no external URLs | See result in section 7 | See section 7 |
| XB-01 | Human | Run AUD-01, AUD-08, BG-01, PER-01 in Firefox | Same results as Chrome | | |
| XB-02 | Human | Same in Safari (macOS and iOS if available) | Same results; note whether the iOS silent-buffer unlock works | | |
| A11Y-01 | Human | Run an automated checker (axe or Lighthouse) on the page | No serious violations | | |

### 5.8 Core flows (all run by Claude)

| ID | Check | Result |
|---|---|---|
| CORE-01 | Initial UI (25:00, Focus, Round 1 of 4, title, Start, Reset/Skip disabled) | PASS |
| CORE-02 | After 5 s: within 1 s of 24:55; tab title mirrors it ("24:55 - Focus") | PASS |
| CORE-03 | Pause: frozen for 60 s; "Resume"; "(paused)" in title | PASS |
| CORE-04 | Resume continues from the frozen value | PASS |
| CORE-05 | Preset change mid-run leaves the current phase untouched; note shown | PASS |
| CORE-06 | Phase advances to Short break using the **new** 10-minute length | PASS |
| CORE-07 | Reset → idle, applied focus 50:00; keyboard focus moved to Start | PASS |
| CUS-01 | Preview shows "Focus 50 min, break 10 min, long break 30 min" before applying | PASS |
| CUS-02 | Ratio 0 rejected with a message; applied settings unchanged | PASS |
| CUS-03 | Focus 500 rejected with a message | PASS |
| CUS-04 | Enter submits 45 @ 4:1 → break 11, long break 33 | PASS |

Browser run summary: **42/42 assertions pass in fast mode; the 2 real-time assertions (AUD-12, BG-03) also pass; 3 observations recorded** (PER-03d, BG-04, AUD-12 booking detail). Two of those observations are the known gaps in section 6.

## 6. Independent review findings (status)

An independent review of the delivered zip reported 2 implementation issues and 1 testing gap. Status after reproducing each:

| # | Review finding | Reproduced? | Status |
|---|---|---|---|
| 1 | After several missed phases, the already-sounded booked alarm suppresses any new alarm for the latest phase | **Yes**: BG-04 (0 notes after catch-up) | **Open.** Decision needed: play one immediate alarm when more than one transition was missed |
| 2 | Storage **read** failures are not reported by the warning | **Yes**: PER-03d | **Open.** Needs `loadSettings` to report failure separately from the settings |
| 3 | No browser-level tests; `test-plan.md` and mutation results missing | Partly valid | **Addressed in this document:** `scripts/browser-check.py`, section 5, and section 4. No automated accessibility or hidden-tab testing yet (see manual rows) |
| 4 | `audio.js` header comment overstates that scheduled audio is immune to throttling | Valid | Open (wording fix) |
| 5 | `ui.js` header comment lists only some DOM APIs used | Valid | Open (wording fix) |

These were left unchanged because only tests and documents were requested.

## 7. Static check result (SEC-01)

Run on 2026-12-08:

```
src/ui.js:3:// Rule: only textContent / value / hidden / classList / createElement are used. Never innerHTML.
```
The only match is a comment; no code path uses unsafe HTML APIs or external URLs.

## 8. Notes on verification quality

- An earlier ad-hoc browser script (not committed) contained two checks that could not fail: an "Enter starts the timer" check with an always-true branch, and a reduced-motion check that never triggered the animation it was testing. Both were replaced in `scripts/browser-check.py`. RM-02 now proves RM-01 is meaningful.
- Another early check counted every oscillator **created**, including ones merely scheduled for later, which made "no alarm on skip" look like a failure. The instrumentation now counts only notes that start immediately.

## 9. Exit criteria

- [x] `npm test` passes (87/87)
- [x] Every Must requirement has at least one automated test
- [x] Mutation check run, survivors killed
- [x] Browser checks pass except the two documented gaps
- [ ] Human rows in section 5 completed (audio audibility, hidden tab, sleep, real phone, Firefox/Safari, screen reader)
- [ ] Open findings 1 and 2 fixed or consciously accepted
