# Security Considerations: Pomodoro Reminder App

## 1. Scope
A static, client-only app with no accounts, no server, no network requests, and no personal data. The security surface is small: user input, browser storage, and (if built) uploaded audio.

## 2. Assets
- User settings (preset, custom values, sound, volume, mute) in `localStorage`. Low sensitivity.
- Integrity and availability of the app in the user's browser.

No credentials, personal data, or secrets exist. No API keys are used or committed.

## 3. Trust Boundaries
| Input | Trust level |
|---|---|
| Custom focus and ratio fields | Untrusted user input |
| Data read from `localStorage` | Untrusted (can be edited or corrupted) |
| Uploaded audio file (stretch only) | Untrusted |
| Application code and static assets | Trusted |

## 4. Threats (STRIDE, scoped to this app)
| Threat | Example | Control |
|---|---|---|
| Tampering | Edited or corrupted `localStorage` JSON | Parse in try/catch, validate every field's type and range, fall back to defaults |
| Tampering | Out-of-range or non-numeric inputs (NaN, negative, huge) | Validate and clamp (focus 1-180, ratio 1-10, volume 0-100); reject with message |
| Information/Script injection (XSS) | User text or stored values rendered as HTML | Use `textContent` and DOM APIs; never `innerHTML` with user or stored data |
| Denial of service (self) | Huge uploaded audio file freezing the tab (stretch) | If uploads are built: accept audio MIME types only, enforce a small size limit (ASSUMPTION: 2 MB), use object URLs, do not persist |
| Denial of service (self) | Storage unavailable or quota exceeded | Catch errors; run with in-memory settings |
| Supply chain | Malicious dependency | Zero runtime dependencies; no CDN scripts |
| Spoofing / Repudiation / Elevation | N/A: no identity, no server, no privileges | Out of scope |

## 5. Required Controls
1. Content Security Policy via `<meta>`: `default-src 'self'` (no inline script; ASSUMPTION: styles in an external file). Add `media-src 'self' blob:` only if uploads are implemented.
2. No `eval`, no `innerHTML` with dynamic data, no inline event-handler attributes.
3. Single validation function for settings, used for both user input and stored data.
4. No network requests; verify in the browser network panel (NFR-02).
5. Repo hygiene: no secrets, `.gitignore` for editor and OS files.

## 6. Verification
- Unit tests: invalid, corrupted, and missing stored data; clamping; NaN and negative values.
- Code review checks for `innerHTML`, `eval`, and external URLs (a search of the repo).
- Second-model review prompt explicitly asks about XSS and storage handling.

## 7. Out of Scope
Authentication, encryption, server hardening, privacy compliance (no personal data is collected), and defense against a user who has full control of their own browser.
