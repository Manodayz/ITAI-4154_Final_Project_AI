# UI/UX Design: Pomodoro Reminder App

## 1. Design Principles (carried over and adapted)
1. **Glanceable:** the countdown and current phase are the largest elements and readable from across a desk.
2. **Mobile-first, thumb-reachable:** primary controls sit in the lower half; works at 375 px.
3. **Never color alone:** phase is shown by a text label as well as color; the end-of-phase alert is text plus sound.
4. **High contrast and clear focus:** AA contrast; a visible focus ring on every control.
5. **Calm:** minimal motion; respect `prefers-reduced-motion`; no clutter, no accounts, no pop-ups.
6. **Safe defaults:** the app is usable with one tap (Classic preset).

## 2. Screens and Components
One page with two regions: the **Timer** and a collapsible **Settings** panel.

```
+--------------------------------+
|  Pomodoro            [Settings]|
|                                |
|        FOCUS   (Round 2 of 4) |
|                                |
|            24:31               |
|                                |
|    [ Pause ]  [Reset] [Skip]   |
|                                |
|  Status message (live region)  |
+--------------------------------+

Settings panel
  Preset:  (o) Classic 25/5   ( ) Short 15/3
           ( ) Deep 50/10     ( ) Ultra 90/20   ( ) Custom
  Custom:  Focus [ 50 ] min   Ratio [ 5 ] : 1
           Result: break 10 min, long break 30 min   [Apply]
           (error text here if invalid)
  Alarm:   Sound [ Chime v ] [Preview]
           Volume [-----o---]  [x] Mute
```

| Component | Behavior |
|---|---|
| Countdown | `MM:SS`, uses the `timer` role; not announced every second |
| Phase label | "Focus", "Short break", "Long break"; round indicator "Round n of 4" |
| Start/Pause button | One button that toggles; label always states the next action |
| Reset / Skip | Secondary buttons |
| Preset selector | Radio group; selecting applies values (effective next phase if running) |
| Custom ratio form | Number inputs with labels; live "Result" preview; Apply disabled or errors shown when invalid |
| Sound picker | Select + Preview; volume slider; mute checkbox |
| Status message | Polite live region announcing phase changes only (for example "Short break started") |

## 3. States
| State | What the user sees |
|---|---|
| Idle | Full phase time, button "Start" |
| Running | Counting down, button "Pause", tab title shows `MM:SS - Phase` |
| Paused | Frozen time, label "Paused", button "Resume" |
| Phase ended | Alarm plays (unless muted); a banner or message names the new phase; the next phase begins |
| Audio blocked | Visual message still appears; a small note offers "Click Start/Preview to enable sound" |
| Invalid input | Inline error text linked to the field; previous settings retained |
| Storage unavailable | Defaults used; a quiet note that settings will not be saved |

## 4. Key Design Decisions
- **One screen, no navigation:** the entire product is one task; fewer taps (supports Maya).
- **Preview before apply for custom ratios:** shows the derived break so users do not guess (supports Jordan).
- **Visual plus audio alerts:** supports Sam and noisy or muted environments.
- **Announce phase changes, not seconds:** per-second live updates would overwhelm screen reader users.
- **Presets as radio group:** visible, keyboard-friendly, and one choice at a time.

## 5. Visual Style (ASSUMPTION: choose in implementation)
Neutral background, one accent color for focus and a different, equally visible treatment for breaks (with label text). System font stack, large numerals. Specific colors must be checked with a contrast tool for at least 4.5:1 for normal text and 3:1 for large text and UI borders before sign-off.

## 6. Accessibility Checklist (feeds `test-plan.md`)
- Tab order follows visual order; every control reachable and operable with Tab, Enter, Space, and arrow keys for radios.
- Visible focus indicator on all controls.
- Labels associated with all inputs; error text programmatically tied to its field.
- Live region used only for phase changes and errors.
- Works at 375 px width and at 200% zoom without losing function.
- Animations disabled or reduced when `prefers-reduced-motion` is set.
