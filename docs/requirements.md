# Requirements: Pomodoro Reminder App

Priority: **M** = Must, **S** = Should. Every requirement is testable.

## 1. Personas
**Maya, commuter student (20).** Studies in short windows between classes. Wants a timer that starts in one tap and tells her clearly when to move on. Frustration: apps that need accounts or have cluttered settings. *"I have 40 minutes, I just want it to start."*

**Jordan, junior on a big project (21).** Prefers long focus blocks and shorter breaks than the default. Wants to tune the ratio and see exactly how long each block will be. Frustration: fixed 25/5 timers. *"25 minutes is when I'm just getting warmed up."*

**Sam, student using keyboard and assistive tech (22).** May miss audio alerts and does not use a mouse. Needs keyboard control, readable contrast, and a visual alert as well as sound. Frustration: alarms that are audio-only. *"If I can't hear it, I need to see it."*

*(ASSUMPTION: these are adapted from the earlier NinerPulse personas; the campus-specific details were removed.)*

## 2. Functional Requirements (10)
| ID | Requirement | Pri |
|---|---|---|
| FR-01 | The timer cycles focus → short break → focus …, with a long break after every 4th completed focus round, advancing automatically when a phase reaches 0:00. | M |
| FR-02 | The user can start, pause, resume, reset, and skip the current phase. | M |
| FR-03 | The app offers four presets: Classic 25/5, Short 15/3, Deep Work 50/10, Ultra 90/20 (focus/short break in minutes). Selecting one applies its values. | M |
| FR-04 | Custom mode accepts focus minutes (1-180) and a work:break ratio (1:1 to 10:1) and displays the derived short break and long break before the user applies them. Short break = focus ÷ ratio, rounded to whole minutes, minimum 1. Long break = 3 × short break. | M |
| FR-05 | Invalid custom input (empty, non-numeric, out of range) is rejected or clamped with a visible message; the timer never starts with invalid values. | M |
| FR-06 | At the end of every phase the app plays the selected alarm sound once (max 3 seconds) and shows a visual end-of-phase indicator. | M |
| FR-07 | The user can choose from at least 4 built-in alarm sounds, preview each, set volume (0-100), and mute. | M |
| FR-08 | The current countdown and phase are shown in the browser tab title while the timer runs. | S |
| FR-09 | Selected preset, custom values, sound, volume, and mute are saved locally and restored on reload; corrupted or missing saved data falls back to defaults. | M |
| FR-10 | Changing settings during a running phase applies from the next phase and does not alter the current remaining time. | M |

## 3. Non-Functional Requirements (6)
| ID | Requirement | Measure |
|---|---|---|
| NFR-01 Accuracy | Displayed remaining time stays within 1 s of true elapsed time, including after a 10-minute gap in updates (background tab). | Automated test with injected clock |
| NFR-02 Self-contained | No network requests, third-party scripts, API keys, or build step; works offline from a static host or local file server. | Browser network panel shows 0 external requests |
| NFR-03 Accessibility | WCAG 2.1 AA text contrast; all controls keyboard operable with visible focus; end-of-phase is not signaled by sound alone; animations respect `prefers-reduced-motion`. | Manual checklist + contrast check |
| NFR-04 Responsiveness | Usable without horizontal scrolling at 375 px width; works in current Chrome and Firefox (ASSUMPTION: Safari checked if available). | Manual check |
| NFR-05 Input safety | User-controlled values are validated and never inserted as HTML; storage errors never crash the app. | Code review + tests |
| NFR-06 Testability | Timing, ratio, and settings logic live in pure modules; `npm test` runs all automated tests in under 5 s with no dependencies. | Test run |

## 4. User Stories
**US-01 (Maya): Start quickly**
As Maya, I want to start a Classic session in one action so that I can begin studying immediately.
- Given the app is freshly loaded, When I press Start, Then the focus countdown begins from 25:00 and the button changes to Pause.

**US-02 (Maya): Pause and resume**
As Maya, I want to pause when I'm interrupted so that I don't lose my place.
- Given a running countdown at 12:30, When I press Pause and later Resume, Then the countdown continues from 12:30 (not from the time that passed while paused).

**US-03 (Jordan): Custom ratio**
As Jordan, I want to set 50 minutes of focus at a 5:1 ratio so that my breaks match how I work.
- Given Custom mode, When I enter focus 50 and ratio 5:1, Then I see short break 10 min and long break 30 min before applying.
- Given I enter a ratio of 0 or a focus of 500, When I try to apply, Then I see an error message and the previous settings stay in effect.

**US-04 (Jordan): Long break**
As Jordan, I want a longer rest after several rounds so that I can recover.
- Given I have completed 4 focus rounds, When the 4th focus phase ends, Then the next phase is a long break.

**US-05 (Maya): Reliable alarm in background**
As Maya, I want the alarm to sound even when I'm in another tab so that I don't overrun my break.
- Given the timer is running and the tab is in the background, When the phase ends, Then the alarm plays and the tab title shows the new phase.
- Given the browser blocked audio, When the phase ends, Then the visual indicator still appears.

**US-06 (Maya): Choose a sound**
As Maya, I want to choose and preview an alarm sound so that it suits my environment.
- Given the sound list, When I select a sound and press Preview, Then it plays at the current volume for no more than 3 seconds.
- Given Mute is on, When a phase ends, Then no sound plays but the visual indicator appears.

**US-07 (Sam): Keyboard and visual alerts**
As Sam, I want to operate everything by keyboard and see a clear alert so that I don't depend on a mouse or sound.
- Given I use only the Tab, Enter, and Space keys, When I navigate the page, Then I can reach and operate every control and always see which one is focused.
- Given a phase ends, When the alarm fires, Then a text message naming the new phase is displayed.

**US-08 (all): Settings persist**
As a returning user, I want my settings remembered so that I don't reconfigure each visit.
- Given I chose Deep Work and the "bell" sound, When I reload the page, Then both are still selected.
- Given the stored data is corrupted, When the page loads, Then defaults load and the app works normally.

## 5. Traceability
| Story | Requirements |
|---|---|
| US-01 | FR-01, FR-02 |
| US-02 | FR-02, NFR-01 |
| US-03 | FR-03, FR-04, FR-05 |
| US-04 | FR-01 |
| US-05 | FR-06, FR-08, NFR-01 |
| US-06 | FR-06, FR-07 |
| US-07 | FR-06, NFR-03 |
| US-08 | FR-09, FR-10, NFR-05 |

## 6. Edge Cases to Cover in Tests
Zero or negative values, decimals in ratio, ratio producing a sub-minute break (rounds up to 1), pause at 0:00, skip during the last round, settings change mid-phase, system sleep or tab throttling, storage unavailable.
