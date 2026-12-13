# AarogyaVoice — project context

A voice-first health-records web app for Indian patients (Hindi / English / Hinglish), built for
Build for Bharat (Scaler HackOS × Wispr Flow). Everything runs in the browser on the phone; records
never leave the device. What leaves: one answer's audio and each reply's text (to Sarvam) and one
sentence (to the AI), each only when its key is set. A tiny Node server serves the app and holds the keys.

**Tagline:** One conversation. Your entire healthcare journey.
**Hard rule:** supports patients, never diagnoses, never replaces a doctor.

## How to run
```bash
npm ci && npm run build && npm start      # → http://localhost:3000
# or: docker compose up --build
```
Starts with no keys (basic voice mode). Optional keys in `.env` (copy `.env.example`); `npm start` loads it:
- `SARVAM_API_KEY` — Sarvam speech-to-text (`saaras:v4`) and spoken replies (`bulbul:v3`, speaker `ishita`).
- `WISPR_API_KEY` — Wispr Flow speech-to-text, used only when the Sarvam key is not set.
- `ANTHROPIC_API_KEY` or `GEMINI_API_KEY` — Claude, else Gemini (`gemini-3.5-flash-lite`), for free-form understanding.
Check which engines are on: `curl -s localhost:3000/api/health` → `{"ok":true,"ai":…,"stt":…,"sttName":…,"tts":…}`.

## What works today
- **4 features:** voice symptom collector (doctor card + PDF), medicine manager with spoken reminders,
  lab-report explainer (PDF → flagged table + plain summary), private history vault (timeline, Q&A,
  one-page doctor summary).
- **Speech-to-text:** Sarvam when its key is set, else Wispr Flow, else the browser (Chrome = Google).
  Automatic fallback to the browser if the server engine fails. `src/core/wispr.ts`, server `/api/stt`.
- **Spoken replies:** Sarvam's voice when its key is set (`/api/tts`), else the phone's own voices.
- **Says answers back in other words** (implicit confirmation) so mishearings are caught.
- **~178,000-name Indian medicine directory** (`public/medicines.tsv`), own-list-first matching,
  "which medicine?" chooser.
- **Disease directory:** 110 conditions with 723 spoken forms (`src/data/diseases.ts`, hand-curated),
  matched by sound; filler, denials and family members' conditions left out. Used for profile
  conditions and symptoms.
- **Profiles per family member**, set up by voice; records in IndexedDB, one DB per person.
- **Safety/robustness:** red-flag → 112 (runs on-device, before AI); unusual-dose check; backup +
  validated restore; offline (service worker); crash screen; rate limit + security headers on the server.
- **Accessibility:** WCAG AA contrast, 18px+ text, keyboard, screen-reader labels, modal dialogs,
  reflow at 200%; text-only mode for devices without a working voice.

## Design
Flat, editorial look: cream page, 1.5px outlines instead of shadows, serif headings, deep-green
accent; kept high-contrast (WCAG AA) for users 60+. Tokens in `src/styles/neu.css`; see `docs/DESIGN.md`.

## Tests
- `npm test` — 81 tests: unit, disease matching, 135-phrase voice-accuracy corpus, server tests
  (stand-in Wispr, Sarvam and Gemini).
- `node scripts/e2e.mjs` — 46 checks in a real browser (speech stubbed), light and dark.
- `node scripts/wispr-e2e.mjs` — full Wispr path with a fake mic and stand-in Wispr.

## Layout
`src/App.tsx` (orchestration) · `src/core/` (speech, wispr, rules, turn, guards, meddir, db, vault,
reports, reminders) · `src/ui/` (Welcome, Panels, MedPicker, VoiceSelfTest) · `server.js` ·
`docs/` (PRD, TRD, ARCHITECTURE, DESIGN) · `deck/` (pitch: `AarogyaVoice-pitch.pptx`) · `demo/` (video + voiceover script).

## In progress / pending
- **Real-user evidence:** not yet tested with older speakers in real homes; the pitch says so.
- **Demo video** still shows the old design and the old demo patient name (Sharma ji).
- **Wispr API key** not obtained (access by approval); Sarvam is used instead.
- **Disease directory** is hand-curated and should be reviewed by a clinician.
