# AarogyaVoice: Technical Requirements

## Stack
| Layer | Choice | Why |
|---|---|---|
| UI | React 18 + TypeScript + Vite, plain CSS tokens | Small, fast, no UI kit to fight with the neumorphic look |
| Speech → text | Web Speech API `SpeechRecognition` (`hi-IN`, `en-IN`), with `confidence` | Free, in the browser, handles Hinglish in `hi-IN` |
| Text → speech | `speechSynthesis` (`hi-IN`, `en-IN`) | Free, offline voices on Android |
| Storage | IndexedDB through `idb` | Records stay on the device; Blobs for original files |
| Report reading | `pdfjs-dist` text layer, on the device | No upload of the report |
| Understanding | Built-in rules (always), plus Claude (`claude-haiku-5-5`) when `ANTHROPIC_API_KEY` is set | App must work without keys; AI improves free-form speech |
| Server | `server.js`, plain Node `http` (no framework) | Serves `dist/` and one endpoint; nothing stored |
| Print/PDF | `window.print()` with a print stylesheet | No PDF library needed |
| Packaging | Dockerfile (multi-stage, `node:20-alpine`) + `docker-compose.yml` on port 3000 | One command start |

## Turn contract
Rules and AI return the same shape, so the rest of the app doesn't care which one answered:
```json
{ "intent": "symptom|medicine|report|history|undo|confirm|deny|unclear",
  "slots": { "complaint": "", "since": "", "severity": 7, "other": "", "meds": "",
             "name": "Metformin", "dose": 500, "times": ["morning","night"], "food": "after",
             "topic": "sugar" },
  "red_flag": false }
```
The request carries only the current sentence and which question it answers (`ctx.intent`, `ctx.ask`, `ctx.options`). No records and no history are sent.

**AI output is untrusted.** `llm.ts › sanitize()` keeps only known intents, clamps severity to 1–10, validates dose and times, and re-runs every medicine name through the local fuzzy matcher. On any error, timeout (8 s) or 503, it falls back to the rules.

## Deterministic on the device (never left to the AI)
- Red-flag keyword check (Devanagari, romanised, English), run before anything else.
- Confidence gate: `0 < confidence < 0.7` → repeat (some engines report 0 for "unknown", so 0 is treated as unknown).
- 8 s silence timer → one prompt → stop.
- Yes/no at the confirmation step.
- Numbers read back in Hindi and English words.
- Medicine names (`src/core/meddir.ts`): a sound-alike key (ph→f, c/q→k, z→j, w→v, ee→i, doubled letters…) is compared by normalised Levenshtein. Order: the person's own list (`vocab` store, with remembered pronunciations, threshold 0.4) → the directory `public/medicines.tsv` (~178,000 names, loaded in the background, served gzipped; 0.2 for words of ≤ 5 letters, 0.34 otherwise; generics and the 5,000 most common brands rank slightly higher). "Sure" only on an exact match or a clear winner; otherwise up to 5 options are offered in a chooser. Everyday Hindi/English words are excluded, and two-word brands ("Glycomet GP") are tried as pairs.
- Devanagari → Latin transliteration so Chrome's `hi-IN` output ("मेटफॉर्मिन") matches "Metformin".
- Reference-range flags use the ranges printed on the report.
- Reminders, snooze (15 min), missed after 2 unanswered reminders.
- Undo: every save is one event; undo removes exactly that event's records.

## State machine
`IDLE → LISTENING → CLARIFYING (one question per missing slot) → CONFIRMING (read-back) → SAVED`, plus `RED_FLAG` from any state. Implemented as a pure function `step(flow, parsed, lang)` in `src/core/turn.ts` and unit-tested.

## Profiles
A registry database `aarogyavoice-profiles` lists the people on this device. Each person has their own database `aarogyavoice-<id>`; the demo patient uses `aarogyavoice`. There are no passwords and no accounts, so nothing about a profile leaves the device. Deleting a profile deletes its database.

## Speech output
Chrome loads voices asynchronously, so `speak()` waits for `voiceschanged`. It picks a `hi-IN` voice for Hindi; if none is installed, it transliterates Devanagari to Latin letters and uses an Indian-English voice, so the whole line is spoken instead of only the punctuation. Text is spoken sentence by sentence, because Chrome cuts off long utterances.

## Data model (one IndexedDB database per profile, every record has `id` and `createdAt`)
| Store | Fields |
|---|---|
| `profile` | name, age, heightCm, weightKg, conditions[], medicationsText |
| `symptoms` | complaint, since, severity, other, meds, medsPhoto (Blob) |
| `medicines` | name, dose (mg), times[], food |
| `doseLogs` | medId, date (local YYYY-MM-DD), slot, status taken/missed |
| `labReports` | title, fileName, file (Blob) |
| `labValues` | reportId, name, value, unit, lo, hi |
| `events` | store, recordIds[], extra[], restore[] (for undo) |
| `vocab` (v2) | name, generic, aliases[]: the person's own medicine names and how they said them |

Seeded on first run with the demo patient (64, diabetic, 2 medicines, 2 lab reports, 6 days of dose logs).

## API (server.js)
| Route | Behaviour |
|---|---|
| `GET /api/health` | `{ ok: true, ai: boolean }` |
| `POST /api/turn` | No key → `503 {error:"key_not_set"}`. With key → one Claude call, JSON only. Body capped at 4 KB, text at 500 chars. Nothing logged. |
| `GET /*` | Static files from `dist/`, SPA fallback, path traversal blocked |

## Environment
| Variable | Required | Default |
|---|---|---|
| `ANTHROPIC_API_KEY` | No | empty → basic voice mode |
| `AI_MODEL` | No | `claude-haiku-5-5` |
| `PORT` | No | `3000` |

## Platform limits
- Web Speech recognition works best in Chrome and Edge (Android and desktop). On iOS Safari, typing and tapping cover every flow.
- Speech output verified with the `/?voicetest` page on Chrome on macOS (12 Dec 2026): all 6 test lines (Hindi, numbers, English, a long summary) were heard in full. On other devices, the same page and the first-run sound check find voice problems, and text-only mode covers them.
- Chrome's recognition sends audio to Google's speech service, and the privacy wording says so.
- Spoken reminders work while the app is open; with the tab hidden, a system notification is shown. Reminders while the app is closed need server push (finale).
- The microphone needs a secure context: `localhost` or HTTPS.

## Testing
- `npm test`: Vitest unit tests (guards, rules, state machine, report parsing and explanation, vault answers and summary, reminders).
- `node scripts/e2e.mjs [url]`: Playwright run of every flow at 360 px with speech stubbed (voice symptom flow, low confidence, medicine plus undo, red flag, sample report, history question, summary, spoken reminder). Set `SCHEME=dark` for dark mode.

## Robustness (Round 2)
| Risk | Safeguard | Where |
|---|---|---|
| Save fails silently | `act()` returns false on a failed write; the flow stays in CONFIRMING and says so | `src/App.tsx` |
| Browser evicts data | `navigator.storage.persist()`; full backup (photos/PDFs as data URLs) + validated restore (`parseBackup`); 30-day backup reminder | `src/core/db.ts` |
| Misheard dose | Usual strengths per medicine from the dataset (≥ 3 products; brands from product names); unusual dose → one strength question | `scripts/build-medicine-directory.py`, `usualStrengths()`, `advance()` |
| Duplicate ingredient | Factual note in the read-back from the person's own list | `sameIngredientNote()` |
| Wrong transcript | `maxAlternatives = 3` + `pickBestHearing()` (red flag > surest medicine > sensible intent) | `src/core/speech.ts`, `src/core/rules.ts` |
| Startup freeze | Directory keys built in 20k slices, short list used meanwhile | `src/core/meddir.ts` |
| No network | Service worker: cache-first for built files and the directory, network-first for pages, never `/api` | `public/sw.js` |
| Silent speaker | One-time sound check; text-only mode with voice-install steps | `src/ui/Welcome.tsx`, `speakerState()` |
| Crash | React error boundary with a recovery screen | `src/main.tsx` |
| Regressions in understanding | 135-phrase corpus, ≥ 95% overall and 100% red flags enforced in `npm test` | `src/data/phrases.json`, `src/core/phrases.test.ts` |
| Abuse of a hosted AI key | 30 AI calls / minute / IP (429 after); CSP, nosniff, no-referrer, Permissions-Policy headers | `server.js` |

## Review fixes (Dec 2026, VoltAgent code-reviewer / security-auditor / accessibility-tester / react-specialist)
| Area | Fix |
|---|---|
| Emergencies | Red-flag text normalised first (मे/me/men/mein, sine/seene, sans/saans…); adds दिल का दौरा, लकवा. Reminders never start over the emergency screen |
| Speech | `speak()` has a generation counter: newer speech or `stopSpeaking()` ends older speech; "interrupted" is not a voice failure; replaced speech never reopens the mic |
| Saving | A turn in progress ignores a second tap/"haan" (no double saves); dose logs are not undoable, so "undo" always means the last thing the person saved |
| Numbers | Spoken amounts (ek hazaar, dhai sau, aath sau pachaas); the dose skips counts ("2 goli", "do baar") and prefers the number before "mg"; severity ignores "das mein se"; ordinals only as a whole reply; "theek hai na" is yes; "khane ke baad" inside a yes isn't a snooze |
| Server | `X-Forwarded-For` only trusted with `TRUST_PROXY=1`, plus a 300/min server-wide cap; strict path check; CSP `frame-ancestors 'none'; form-action 'none'`; `/api/voicetest` refuses proxied requests; `/api/turn` context whitelisted |
| Backups | Every record type checked field by field; undo history never imported |
| Privacy | No Google Fonts; the service worker only caches the app page, built files and the directory |
| Speed | Directory parsed in slices after a profile opens; medicine search deferred and memoised; timeline memoised |
| Accessibility | Native modal dialogs with focus; reminder never auto-closes; Upload/Restore keyboard-reachable; `<html lang>` follows the language; focus moves to each first-run step's heading; tabs are buttons with `aria-pressed`; live regions only on the status and reply; persistent toast; visible input borders; reflow at 200% / 320px |

## Speech-to-text: Sarvam (optional, preferred)
- `SARVAM_API_KEY` set on the server → `/api/health` reports `stt: true, sttName: "Sarvam"`. Recording, pause detection and `/api/stt` input checks are the same as for Wispr Flow below.
- `/api/stt` decodes the base64 and posts it as multipart form data to `https://api.sarvam.ai/speech-to-text` with header `api-subscription-key: <key>`, `file` (WAV), `model=saaras:v4`, `language_code=hi-IN|en-IN` (`unknown` if not given), `mode=codemix` for Hindi (Devanagari + English words in English) or `transcribe` for English, and `keyterms` = the person's medicine names as a JSON array (≤ 50). Only `transcript` and `language_code` come back.
- No confidence or alternatives, and the same fallback to the browser on any failure. The server logs the status code (403 = wrong key, 429 = quota).
- Replies spoken by Sarvam too: `/api/health` adds `tts: true`; `speak()` posts the whole reply to `/api/tts`, which calls `https://api.sarvam.ai/text-to-speech` (`model=bulbul:v3`, `speaker=ishita` or `SARVAM_TTS_SPEAKER`, `language_code=hi-IN` unless the app is in English with no Devanagari, `enable_preprocessing`, `output_audio_codec=mp3`, text ≤ 1,500 characters) and returns the MP3, played with an `<audio>` element (CSP `media-src 'self' blob:`). `stopSpeaking()` pauses it. If the call fails, the browser's voices are used for the rest of the session; if the browser blocks playback, that one reply uses them.
- If both keys are set, Sarvam is used. Test: `server.test.mjs` (stand-in Sarvam: key, file, model, language, mode, hints).

## Speech-to-text: Wispr Flow (optional, when no Sarvam key)
- `WISPR_API_KEY` set on the server → `/api/health` reports `stt: true` → the app records with `getUserMedia` (`src/core/wispr.ts`), detects the end of an answer (1.2 s pause after speech; 8 s with no speech = silence; 15 s maximum), downsamples to 16 kHz mono 16-bit WAV, and posts it base64-encoded to `/api/stt`.
- `/api/stt` (server.js) checks the base64, shares the 30/min/IP limit, and forwards to `https://platform-api.wisprflow.ai/api/v1/dash/api` with `Authorization: Bearer <key>`, `language: ["hi"|"en"]` (forced, more accurate) and `context.dictionary_context` = the person's medicine names (≤ 100). Only `text` and `detected_language` come back.
- Wispr returns no confidence or alternatives, so the confidence gate treats it as unknown and the best-of-3 pick sees one guess.
- Any Wispr failure → the app says so and uses the browser's recognition for the rest of the session.
- Tests: `server.test.mjs` (stand-in Wispr: key, language, hints, input checks), `src/core/wispr.test.ts` (WAV/base64), `scripts/wispr-e2e.mjs` (real browser, fake microphone, end to end incl. fallback).
