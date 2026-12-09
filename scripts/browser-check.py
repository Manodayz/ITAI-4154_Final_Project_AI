#!/usr/bin/env python3
"""Optional browser verification for the Pomodoro app (NOT a project dependency).

Needs Python + Playwright installed on YOUR machine (`pip install playwright`, then
`playwright install chromium`), and the app running (`npm start`).

  python3 scripts/browser-check.py                 # fast checks (mocked clock), ~30 s
  python3 scripts/browser-check.py --realtime      # + 65 s real-time alarm-booking check
  python3 scripts/browser-check.py --stall         # + 135 s main-thread stall (sleep/throttle simulation)
  python3 scripts/browser-check.py --shots DIR     # + save screenshots

Environment: APP_URL (default http://127.0.0.1:8080/), CHROME_PATH (optional system Chrome).
Each line is PASS/FAIL (a pass/fail assertion) or OBSERVED (a measurement printed for the test plan).
Audibility cannot be tested here: audio is verified by counting oscillator notes that start.
"""
import argparse, json, os, sys, time
from playwright.sync_api import sync_playwright

URL = os.environ.get("APP_URL", "http://127.0.0.1:8080/")
CHROME = os.environ.get("CHROME_PATH")
KEY = "pomodoro.settings.v1"
MIN = 60_000

INSTRUMENT = """
(() => {
  window.__audio = { contexts: 0, immediate: 0, scheduled: 0, firstScheduledDelta: null, ctx: null };
  const Orig = window.AudioContext;
  window.AudioContext = class extends Orig {
    constructor(...a) { super(...a); window.__audio.contexts++; window.__audio.ctx = this; }
    createOscillator() {
      const o = super.createOscillator(); const orig = o.start.bind(o); const self = this;
      o.start = (when = 0) => {
        const d = when - self.currentTime;
        if (d < 1) window.__audio.immediate++;
        else { window.__audio.scheduled++; if (window.__audio.firstScheduledDelta === null) window.__audio.firstScheduledDelta = d; }
        return orig(when);
      };
      return o;
    }
  };
})();
"""

results = []
def check(cid, desc, cond, detail=""):
    results.append((bool(cond), cid))
    print(f'{"PASS" if cond else "FAIL"}  {cid:<9} {desc}' + (f'  [{detail}]' if detail != "" else ""))

def observe(cid, desc, detail):
    print(f'OBSERVED {cid:<9} {desc}  [{detail}]')

def secs(t):
    m, s = t.split(":"); return int(m) * 60 + int(s)

def seed(settings):
    return f"localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps(settings))});"

class Tab:
    def __init__(self, browser, *, w=1024, h=800, clock=True, init="", reduced=None, scale=1):
        kw = dict(viewport={"width": w, "height": h}, device_scale_factor=scale)
        if reduced: kw["reduced_motion"] = reduced
        self.ctx = browser.new_context(**kw)
        self.page = self.ctx.new_page()
        self.console, self.requests = [], []
        self.page.on("console", lambda m: self.console.append(m.text) if m.type in ("error", "warning") else None)
        self.page.on("pageerror", lambda e: self.console.append("PAGEERROR " + str(e)))
        self.page.on("request", lambda r: self.requests.append(r.url))
        self.page.add_init_script(INSTRUMENT + init)
        self.clock = clock
        if clock: self.page.clock.install()
    def open(self):
        self.page.goto(URL); self.page.wait_for_selector("#countdown"); return self
    def txt(self, sel): return self.page.inner_text(sel).strip()
    def ev(self, js): return self.page.evaluate(js)
    def audio(self, k): return self.ev(f"window.__audio.{k}")
    def run_for(self, ms): self.page.clock.run_for(ms)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--realtime", action="store_true"); ap.add_argument("--stall", action="store_true")
    ap.add_argument("--shots", default=None)
    args = ap.parse_args()
    shot = (lambda t, name, full=False: t.page.screenshot(path=os.path.join(args.shots, name), full_page=full)) if args.shots else (lambda t, n, full=False: None)
    if args.shots: os.makedirs(args.shots, exist_ok=True)

    with sync_playwright() as p:
        browser = (p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME
                   else p.chromium.launch(args=["--no-sandbox"]))

        # ===== main flow (mocked clock) =====
        t = Tab(browser).open()
        check("CORE-01", "initial UI: 25:00, Focus, Round 1 of 4, title, Start, Reset/Skip disabled",
              t.txt("#countdown") == "25:00" and t.txt("#phase-label") == "Focus" and t.txt("#round-indicator") == "Round 1 of 4"
              and t.page.title() == "Pomodoro" and t.txt("#start-pause") == "Start" and t.page.is_disabled("#reset") and t.page.is_disabled("#skip"))
        t.page.click("#start-pause"); t.run_for(5300)
        check("CORE-02", "after 5 s countdown is within 1 s of 24:55 and tab title mirrors it",
              abs(secs(t.txt("#countdown")) - secs("24:55")) <= 1 and t.page.title() == f'{t.txt("#countdown")} - Focus',
              f'{t.txt("#countdown")} / {t.page.title()}')
        check("AUD-06", "AudioContext created on Start click and running", t.audio("contexts") == 1 and t.audio("ctx.state") == "running", t.audio("ctx.state"))
        t.page.click("#start-pause")
        frozen = t.txt("#countdown"); t.run_for(60_000)
        check("CORE-03", "pause: countdown frozen for 60 s, Resume shown, 'paused' in title",
              t.txt("#countdown") == frozen and t.txt("#start-pause") == "Resume" and "(paused)" in t.page.title(), f"{frozen} -> {t.txt('#countdown')}")
        t.page.click("#start-pause"); t.run_for(5300)
        check("CORE-04", "resume continues from the frozen value (-5 s ±1)", abs(secs(frozen) - 5 - secs(t.txt("#countdown"))) <= 1, f'{frozen} -> {t.txt("#countdown")}')

        t.page.click("#settings-toggle")
        before = t.txt("#countdown")
        t.page.check("input[value=deep]")
        check("CORE-05", "changing preset mid-run leaves the current phase untouched and shows the note",
              abs(secs(t.txt("#countdown")) - secs(before)) <= 1 and "next phase" in t.txt("#settings-note"), f'{before} -> {t.txt("#countdown")}')
        remaining = secs(t.txt("#countdown"))
        imm0 = t.audio("immediate")
        t.run_for(remaining * 1000 + 3000)
        check("CORE-06", "phase auto-advances to Short break using the NEW 10-min length",
              t.txt("#phase-label") == "Short break" and abs(secs(t.txt("#countdown")) - 600) <= 5, f'{t.txt("#phase-label")} {t.txt("#countdown")}')
        check("AUD-08", "alarm notes start at phase end (3 for the default chime) and visual alert is shown",
              t.audio("immediate") - imm0 == 3 and "Short break started" in t.txt("#status")
              and t.ev("document.getElementById('status').classList.contains('is-alert')"),
              f'immediate notes +{t.audio("immediate") - imm0}; "{t.txt("#status")}"')
        shot(t, "04-phase-ended-desktop.png")
        imm = t.audio("immediate"); t.page.click("#skip")
        check("AUD-09", "Skip goes to Focus and sounds no alarm", t.txt("#phase-label") == "Focus" and t.audio("immediate") == imm)
        t.page.click("#reset")
        check("CORE-07", "Reset -> idle with applied focus 50:00; keyboard focus moved to Start",
              t.txt("#start-pause") == "Start" and t.txt("#countdown") == "50:00" and t.ev("document.activeElement.id") == "start-pause")

        # custom ratio
        t.page.check("input[value=custom]")
        t.page.fill("#custom-focus", "50"); t.page.fill("#custom-ratio", "5")
        check("CUS-01", "custom preview shows focus/break/long break before applying",
              t.txt("#custom-result") == "Result: Focus 50 min, break 10 min, long break 30 min", t.txt("#custom-result"))
        applied = t.txt("#applied-summary")
        t.page.fill("#custom-ratio", "0"); t.page.click("#custom-form button[type=submit]")
        check("CUS-02", "ratio 0 rejected with a message; applied settings unchanged",
              t.page.is_visible("#custom-ratio-error") and t.txt("#applied-summary") == applied, t.txt("#custom-ratio-error"))
        t.page.fill("#custom-focus", "500"); t.page.fill("#custom-ratio", "5"); t.page.click("#custom-form button[type=submit]")
        check("CUS-03", "focus 500 rejected with a message", t.page.is_visible("#custom-focus-error"), t.txt("#custom-focus-error"))
        t.page.fill("#custom-focus", "45"); t.page.fill("#custom-ratio", "4"); t.page.press("#custom-ratio", "Enter")
        check("CUS-04", "Enter submits valid custom 45 @ 4:1 -> 11 / 33 and idle countdown shows 45:00",
              t.txt("#applied-summary") == "Applied: Focus 45 min, break 11 min, long break 33 min" and t.txt("#countdown") == "45:00", t.txt("#applied-summary"))

        # sound / volume / mute
        options = t.page.eval_on_selector_all("#sound-select option", "els => els.map(e => e.value)")
        check("AUD-10", "sound picker offers at least 4 sounds", len(options) >= 4, ",".join(options))
        n = t.audio("immediate"); t.page.select_option("#sound-select", "bell"); t.page.click("#preview"); t.page.wait_for_timeout(200)
        check("AUD-01", "Preview starts the selected sound's notes (bell = 5)", t.audio("immediate") - n == 5, f'+{t.audio("immediate") - n}')
        t.page.check("#mute"); n = t.audio("immediate"); t.page.click("#preview"); t.page.wait_for_timeout(200)
        check("AUD-03", "Preview is silent while muted and a hint appears", t.audio("immediate") == n and t.page.is_visible("#audio-note"), t.txt("#audio-note"))
        t.page.evaluate("(()=>{const v=document.getElementById('volume');v.value=30;v.dispatchEvent(new Event('input',{bubbles:true}))})()")
        check("AUD-11", "volume slider updates its readout", t.txt("#volume-output") == "30%", t.txt("#volume-output"))
        t.page.click("#settings-toggle")  # close

        # persistence
        t.page.reload(); t.page.wait_for_selector("#countdown"); t.page.click("#settings-toggle")
        stored = json.loads(t.ev(f"localStorage.getItem('{KEY}')"))
        check("PER-01", "settings saved and restored after reload (preset, custom, sound, volume, mute, countdown)",
              stored["preset"] == "custom" and stored["sound"] == "bell" and stored["volume"] == 30 and stored["muted"] is True
              and t.page.is_checked("input[value=custom]") and t.page.input_value("#sound-select") == "bell"
              and t.page.input_value("#volume") == "30" and t.page.is_checked("#mute") and t.txt("#countdown") == "45:00", json.dumps(stored))
        external = [u for u in t.requests if not u.startswith(URL.rstrip("/")) and not u.startswith("data:")]
        check("NET-01", "no external network requests during the whole flow", not external, ",".join(external))
        check("NET-02", "no console errors or CSP violations during the whole flow", not t.console, " | ".join(t.console)[:200])
        t.ctx.close()

        # ===== long gap with mocked clock (throttled-tab / sleep simulation) =====
        g = Tab(browser).open(); g.page.click("#start-pause"); g.run_for(1000)
        before = g.audio("immediate")
        g.page.clock.fast_forward(31 * MIN)   # one jump: timers fire at most once
        g.page.wait_for_timeout(400)
        check("BG-05", "31-minute jump lands in the right phase (Focus, Round 2, ~24:00) with the latest-phase banner",
              g.txt("#phase-label") == "Focus" and g.txt("#round-indicator") == "Round 2 of 4"
              and abs(secs(g.txt("#countdown")) - 24 * 60) <= 3 and "Break over" in g.txt("#status"),
              f'{g.txt("#phase-label")} / {g.txt("#round-indicator")} / {g.txt("#countdown")} / "{g.txt("#status")}"')
        check("BG-06", "exactly one alarm sounds after the jump (3 chime notes, not 6)", g.audio("immediate") - before == 3, f'+{g.audio("immediate") - before}')
        g.ctx.close()

        # mute at phase end
        m = Tab(browser).open(); m.page.click("#settings-toggle"); m.page.check("#mute"); m.page.click("#settings-toggle")
        m.page.click("#start-pause"); n = m.audio("immediate"); m.run_for(25 * MIN + 2000)
        check("AUD-04", "muted: phase end shows the banner but starts no notes",
              "Short break started" in m.txt("#status") and m.audio("immediate") == n, f'+{m.audio("immediate") - n}')
        m.ctx.close()

        # ===== storage failures =====
        for cid, desc, init, want_warning in [
            ("PER-02a", "corrupted JSON '{not json' -> defaults, no crash", f"localStorage.setItem('{KEY}', '{{not json');", False),
            ("PER-02b", "out-of-range/unknown values -> clamped/defaulted", f"localStorage.setItem('{KEY}', JSON.stringify({{preset:'turbo',volume:9999,sound:'x'}}));", False),
            ("PER-02c", "stored 'null' -> defaults", f"localStorage.setItem('{KEY}', 'null');", False),
        ]:
            s = Tab(browser, clock=False, init=init).open()
            check(cid, desc, s.txt("#countdown") == "25:00" and not s.console, f'{s.txt("#countdown")} {s.console[:1]}')
            s.ctx.close()
        s = Tab(browser, clock=False, init="Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError')}});").open()
        check("PER-03a", "localStorage inaccessible: app runs and shows the 'cannot be saved' warning",
              s.txt("#countdown") == "25:00" and s.page.evaluate("!document.getElementById('storage-warning').hidden"))
        s.ctx.close()
        s = Tab(browser, clock=False, init="Storage.prototype.setItem=function(){throw new DOMException('full','QuotaExceededError')};").open()
        s.page.click("#settings-toggle"); s.page.check("input[value=short]")
        check("PER-03b", "saving fails (quota): app keeps working and the warning appears",
              s.txt("#applied-summary").startswith("Applied: Focus 15") and s.page.evaluate("!document.getElementById('storage-warning').hidden"))
        s.ctx.close()
        s = Tab(browser, clock=False, init="Storage.prototype.getItem=function(){throw new Error('read failed')};").open()
        warn = s.page.evaluate("!document.getElementById('storage-warning').hidden")
        check("PER-03c", "reads throw: app still loads with defaults", s.txt("#countdown") == "25:00")
        observe("PER-03d", "warning shown when only READS fail (review finding 2: expected to be hidden = gap)", f"warning visible = {warn}")
        s.ctx.close()

        # ===== keyboard =====
        k = Tab(browser).open(); order = []
        for _ in range(2):
            k.page.keyboard.press("Tab"); order.append(k.ev("document.activeElement.id"))
        outline = k.ev("(()=>{const s=getComputedStyle(document.activeElement);return s.outlineStyle+' '+s.outlineWidth})()")
        check("KEY-01", "Tab reaches Settings then Start (Reset/Skip skipped while disabled)", order == ["settings-toggle", "start-pause"], ",".join(order))
        check("KEY-03", "focused control shows a visible outline", "solid" in outline and not outline.endswith(" 0px"), outline)
        k.page.keyboard.press("Space"); k.run_for(2000)
        check("KEY-02", "Space on focused Start starts the timer; Reset and Skip become focusable",
              k.txt("#start-pause") == "Pause" and not k.page.is_disabled("#reset") and not k.page.is_disabled("#skip"), k.txt("#start-pause"))
        k.page.keyboard.press("Tab"); a = k.ev("document.activeElement.id"); k.page.keyboard.press("Tab"); b = k.ev("document.activeElement.id")
        check("KEY-02b", "after Start, Tab continues to Reset then Skip", [a, b] == ["reset", "skip"], f"{a},{b}")
        k.page.click("#settings-toggle"); k.page.focus("input[value=classic]"); k.page.keyboard.press("ArrowDown")
        check("KEY-04", "arrow keys change the preset radio and apply it",
              k.page.is_checked("input[value=short]") and k.txt("#applied-summary") == "Applied: Focus 15 min, break 3 min, long break 9 min", k.txt("#applied-summary"))
        k.ctx.close()

        # ===== reduced motion (trigger a REAL alert so the animation would apply) =====
        def alert_animation(mode):
            r = Tab(browser, reduced=mode).open(); r.page.click("#start-pause"); r.run_for(25 * MIN + 2000)
            flashing = r.ev("document.getElementById('status').classList.contains('flash')")
            name = r.ev("getComputedStyle(document.getElementById('status')).animationName"); r.ctx.close(); return flashing, name
        fl, name = alert_animation("reduce")
        check("RM-01", "prefers-reduced-motion: reduce -> alert banner has no animation (flash class present)", fl and name == "none", f"flash={fl} animation={name}")
        fl, name = alert_animation("no-preference")
        check("RM-02", "no preference -> the same alert DOES animate (proves RM-01 is not vacuous)", fl and name == "pulse", f"flash={fl} animation={name}")

        # ===== 375 px =====
        w = Tab(browser, w=375, h=740, scale=2, init="").open()
        o = w.ev("[document.documentElement.scrollWidth, window.innerWidth]")
        check("W375-01", "no horizontal overflow at 375 px (idle)", o[0] <= o[1], str(o)); shot(w, "01-idle-375px.png")
        w.page.click("#start-pause"); w.run_for(65_000); shot(w, "02-running-375px.png")
        w.page.click("#settings-toggle"); w.page.check("input[value=custom]"); w.page.fill("#custom-focus", "50"); w.page.fill("#custom-ratio", "5")
        o = w.ev("[document.documentElement.scrollWidth, window.innerWidth]")
        check("W375-02", "no horizontal overflow at 375 px (settings + custom form open)", o[0] <= o[1], str(o))
        h = w.ev("document.querySelector('.ratio-input span').getBoundingClientRect().height")
        check("W375-03", "the ': 1' ratio suffix stays on one line", h < 30, f"{h:.0f}px high")
        shot(w, "03-settings-custom-375px.png", full=True)  # before W375-05 changes the preset
        # Radios/checkboxes are tapped via their <label>, so measure the label (the real hit area), not the 20 px dot.
        small = w.ev("""[...document.querySelectorAll('button, select, input:not([type=radio]):not([type=checkbox]), label:has(input[type=radio]), label:has(input[type=checkbox])')]
            .filter(e => e.offsetParent && e.getBoundingClientRect().height < 40).map(e => e.id || e.tagName).slice(0,5)""")
        check("W375-04", "interactive controls/hit areas are at least 40 px tall", small == [], ",".join(small))
        w.page.click("label:has(input[value=ultra])")
        check("W375-05", "clicking a preset's label (not the dot) selects it", w.page.is_checked("input[value=ultra]"))
        w.ctx.close()
        d = Tab(browser).open(); d.page.click("#start-pause"); d.run_for(90_000); shot(d, "05-running-desktop.png"); d.ctx.close()

        # ===== optional real-time checks =====
        seed1 = seed({"preset": "custom", "custom": {"focusMin": 1, "ratio": 1}, "sound": "beep", "volume": 50, "muted": False})
        if args.realtime:
            r = Tab(browser, clock=False, init=seed1).open(); r.page.click("#start-pause"); r.page.wait_for_timeout(600)
            observe("AUD-12a", "alarm booked on the AUDIO clock right after Start", f'notes booked={r.audio("scheduled")}, first at +{r.audio("firstScheduledDelta"):.2f}s, ctx={r.audio("ctx.state")}')
            time.sleep(63)
            check("AUD-12", "real time: phase changed at ~60 s with the alarm coming from the booking (0 extra immediate notes)",
                  r.txt("#phase-label") == "Short break" and r.audio("immediate") == 0 and "Short break started" in r.txt("#status"),
                  f'{r.txt("#phase-label")}, immediate={r.audio("immediate")}, audio clock={r.audio("ctx.currentTime"):.1f}s')
            r.ctx.close()
        if args.stall:
            s = Tab(browser, clock=False, init=seed1).open(); s.page.set_default_timeout(0)
            s.page.click("#start-pause"); s.page.wait_for_timeout(600)
            s.page.evaluate("(() => { const t = Date.now(); while (Date.now() - t < 130000); })()")  # freeze JS ~130 s (sleep/throttle stand-in)
            s.page.wait_for_timeout(700)
            check("BG-03", "after a 130 s JS stall (2 phases missed): correct phase/round/time and latest-phase banner",
                  s.txt("#phase-label") == "Focus" and s.txt("#round-indicator") == "Round 2 of 4" and abs(secs(s.txt("#countdown")) - 50) <= 3 and "Break over" in s.txt("#status"),
                  f'{s.txt("#phase-label")} / {s.txt("#round-indicator")} / {s.txt("#countdown")} / "{s.txt("#status")}"')
            observe("BG-04", "alarm after the stall (review finding 1: no NEW alarm for the latest phase = gap)",
                    f'immediate notes after catch-up={s.audio("immediate")}, audio clock={s.audio("ctx.currentTime"):.1f}s')
            s.ctx.close()
        browser.close()

    fails = [c for ok, c in results if not ok]
    print(f"\n{len(results) - len(fails)}/{len(results)} checks passed" + (f"  FAILED: {', '.join(fails)}" if fails else ""))
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
