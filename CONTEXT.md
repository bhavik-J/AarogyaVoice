# AarogyaVoice — project context

A voice-first health-records web app for Indian patients (Hindi / English / Hinglish), built for
Build for Bharat (Scaler HackOS × Wispr Flow). Everything runs in the browser on the phone; records
never leave the device except the one sentence sent for understanding. A tiny Node server serves the
app and, when keys are set, forwards speech-to-text and AI understanding.

**Tagline:** One conversation. Your entire healthcare journey.
**Hard rule:** supports patients, never diagnoses, never replaces a doctor.

## How to run
```bash
npm ci && npm run build && npm start      # → http://localhost:3000
# or: docker compose up --build
```
Starts with no keys (basic voice mode). Optional keys in `.env` (copy `.env.example`):
- `WISPR_API_KEY` — Wispr Flow speech-to-text. Load it: `set -a; source .env; set +a; npm start`.
- `ANTHROPIC_API_KEY` — Claude, for free-form speech understanding.
Check which engines are on: `curl -s localhost:3000/api/health` → `{"ok":true,"ai":…,"stt":…}`.

## What works today
- **4 features:** voice symptom collector (doctor card + PDF), medicine manager with spoken reminders,
  lab-report explainer (PDF → flagged table + plain summary), private history vault (timeline, Q&A,
  one-page doctor summary).
- **Speech-to-text:** Wispr Flow when `WISPR_API_KEY` is set, else the browser (Chrome = Google).
  Automatic fallback to the browser if Wispr fails. `src/core/wispr.ts`, server `/api/stt`.
- **Says answers back in other words** (implicit confirmation) so mishearings are caught.
- **~178,000-name Indian medicine directory** (`public/medicines.tsv`), own-list-first matching,
  "which medicine?" chooser.
- **Profiles per family member**, set up by voice; records in IndexedDB, one DB per person.
- **Safety/robustness:** red-flag → 112 (runs on-device, before AI); unusual-dose check; backup +
  validated restore; offline (service worker); crash screen; rate limit + security headers on the server.
- **Accessibility:** WCAG AA contrast, 18px+ text, keyboard, screen-reader labels, modal dialogs,
  reflow at 200%; text-only mode for devices without a working voice.

## Design
Wispr Flow's warm "paper" palette — cream background, deep-teal accent, lavender highlight — kept
high-contrast for users 60+. Driven by ~15 CSS tokens + ~10 primitives in `src/styles/neu.css`.
See `docs/DESIGN.md`.

## Tests
- `npm test` — ~50 unit tests + 135-phrase voice-accuracy corpus + server tests (incl. a stand-in Wispr).
- `node scripts/e2e.mjs` — 46 checks in a real browser (speech stubbed), light and dark.
- `node scripts/wispr-e2e.mjs` — full Wispr path with a fake mic and stand-in Wispr.

## Layout
`src/App.tsx` (orchestration) · `src/core/` (speech, wispr, rules, turn, guards, meddir, db, vault,
reports, reminders) · `src/ui/` (Welcome, Panels, MedPicker, VoiceSelfTest) · `server.js` ·
`docs/` (PRD, TRD, ARCHITECTURE, DESIGN) · `deck/` (pitch) · `demo/` (video + voiceover script).

## In progress / pending
- **UI restyle to Wispr's look** is partly done: palette, icon and chrome colours switched to
  cream/teal/lavender. Not yet re-screenshotted in both themes or re-run through the e2e checks.
- **Wispr API key** not yet obtained — platform.wisprflow.ai returns "User not found"; access is by
  approval (ask the hackathon organisers or enterprise@wisprflow.ai). App uses the browser engine until then.
- Local-only, uncommitted change on the author's Mac switched the AI provider to Gemini
  ("AI on: Gemini"); not in this repo.
