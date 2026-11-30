# AarogyaVoice: Architecture

```
 Phone / laptop browser (Chrome, Edge)                          Docker container :3000
┌──────────────────────────────────────────────────────────┐   ┌───────────────────────────┐
│  UI (React, neumorphic)                                  │   │ server.js (node:http)     │
│  Mic · Transcript · Confirm bar · 4 tabs · overlays      │   │  GET  /*        → dist/   │
│          │ text + confidence                             │   │  GET  /api/health         │
│          ▼                                               │   │  POST /api/turn ──────────┼──► Claude API
│  speech.ts ─► guards.ts ──red flag──► 112 screen         │   │    (only if key is set;   │    (one sentence,
│  (Web Speech)  confidence < 0.7 ──► repeat + edit box    │   │     503 otherwise,        │     nothing kept)
│          │                                               │   │     nothing logged)       │
│          ▼                                               │   └───────────────────────────┘
│  llm.ts ── try /api/turn ─(503/error/timeout)─► rules.ts │              ▲
│          │   sanitize() + local fuzzy match              │──────────────┘
│          ▼                                               │
│  turn.ts  step(): IDLE→LISTENING→CLARIFYING→CONFIRMING→SAVED
│          │ action: save / undo / history / report        │
│          ▼                                               │
│  db.ts (IndexedDB, on device) ◄── reports.ts (pdf.js, on device)
│          ▲                         vault.ts (timeline, Q&A, summary)
│          └── reminders.ts (every 30 s: due doses → spoken "le li?" + Notification)
└──────────────────────────────────────────────────────────┘
```

## One voice turn
1. **Mic tap → LISTENING.** The live transcript shows; the 8 s silence timer is running.
2. **Guards.** A red-flag phrase stops everything and shows 112. Low confidence: don't act, show the text in an edit box, ask again (after 2 failures, offer typing).
3. **Understand.** `llm.ts` asks the server if AI is on, otherwise uses `rules.ts`. The result is validated; medicine names are always re-checked with the local fuzzy matcher.
4. **Step.** `turn.ts` merges slots. Missing slot → **CLARIFYING** (one question, spoken and shown, then listen again hands-free). Complete → **CONFIRMING** (read-back with numbers both ways).
5. **"Haan" → SAVED.** The record and an undo event are written in one IndexedDB transaction. "Galat hai" or "undo" reverses it.

## Why this shape
- **Works with no key.** Judges and pilot users get every feature in basic voice mode; the AI only improves understanding of free speech.
- **Safety doesn't depend on the AI.** Red flags, yes/no, numbers, ranges and saves are deterministic code with tests.
- **Privacy by construction.** The server has no database and logs nothing; the AI never sees records.
- **Provider-independent.** Only the JSON contract matters, so a different model or an on-device model can replace Claude.

## Files
| File | Responsibility |
|---|---|
| `src/core/guards.ts` | Red flags, transliteration, fuzzy match, number words, range flags, confidence gate |
| `src/core/rules.ts` | Built-in intent and slot extraction (hi / en / Hinglish) |
| `src/core/turn.ts` | Pure state machine, questions, read-backs, bilingual strings |
| `src/core/llm.ts` | AI call, validation, fallback |
| `src/core/speech.ts` | SpeechRecognition / speechSynthesis wrappers |
| `src/core/db.ts` | IndexedDB stores, undoable saves, export, delete-all, demo seed |
| `src/core/reports.ts` | PDF → lines → rows → explanation |
| `src/core/vault.ts` | Timeline, history answers, doctor summary |
| `src/core/reminders.ts` | Due doses, reply understanding |
| `src/App.tsx` | Orchestration: listening loop, actions, reminders, overlays |
| `src/ui/Panels.tsx` | Tabs, doctor cards, medicine list, report table, timeline, summary |
| `server.js` | Static hosting + AI proxy |
