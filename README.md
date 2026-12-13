# AarogyaVoice

**One conversation. Your entire healthcare journey.**

A voice-first health records helper for Indian patients, built for Build for Bharat (Scaler HackOS × Wispr Flow). You speak in Hindi, English or Hinglish. AarogyaVoice turns what you say into a symptom card for the doctor, keeps your medicine schedule and reminds you aloud, explains your lab reports in plain words, and keeps everything on one private timeline on your phone.

> AarogyaVoice supports patients. It does not diagnose, suggest medicines or change doses, and it does not replace a doctor.

| Confirm before saving | Lab report explained | Doctor summary (dark) | Red-flag stop |
|---|---|---|---|
| ![](docs/screens/1-confirm-light.png) | ![](docs/screens/4-report-light.png) | ![](docs/screens/5-summary-dark.png) | ![](docs/screens/3-redflag-light.png) |

## Run it (one command)

```bash
docker compose up --build
```

Then open **http://localhost:3000** in **Chrome or Edge** (these have the best voice support) and allow the microphone.

- **No keys needed.** Without a key the app runs in *basic voice mode*: built-in Hindi/English/Hinglish understanding covers every feature. The badge at the top says "AI key not set".
- **Optional Sarvam speech-to-text:** set `SARVAM_API_KEY` (see [docs.sarvam.ai](https://docs.sarvam.ai) for how to get one). Each answer is recorded by the app, ended at your pause, and sent (as 16 kHz WAV, through our server, which holds the key) to Sarvam's `saaras:v4` model, forcing Hindi or English and passing your medicine names so they're spelled right. Hindi answers come back with Hindi in Devanagari and English words (medicine and test names) in English. A "🎙️ Sarvam" badge shows it's active. If Sarvam can't be reached, Chrome's own recognition is used. The same key also reads every reply aloud in Sarvam's voice (`bulbul:v3`, speaker `ishita`; change it with `SARVAM_TTS_SPEAKER`), so no Hindi voice needs to be installed on the phone. The reply text is then sent to Sarvam, and the footer says so. If Sarvam's voice fails, the phone's own voices are used.
- **Or Wispr Flow speech-to-text** (used when the Sarvam key is not set): set `WISPR_API_KEY` (from [platform.wisprflow.ai](https://platform.wisprflow.ai); API access is by approval from Wispr). The app then records each answer itself, ends it at your pause, and sends it (as 16 kHz WAV, through our server, which holds the key) to Wispr Flow, forcing Hindi or English and passing your medicine names so they're spelled right. A "🎙️ Wispr Flow" badge shows it's active. Without a key, or if Wispr can't be reached, Chrome's own recognition is used. Check the whole path with `node scripts/wispr-e2e.mjs` (fake microphone + stand-in Wispr).
- **Optional AI mode:** copy `.env.example` to `.env` and set `ANTHROPIC_API_KEY` (Claude) or `GEMINI_API_KEY` (Google Gemini). Free-form speech is then understood by the AI (one short call per sentence). Safety checks, yes/no answers and every save stay on the device and work the same either way.
- `http://localhost` counts as a secure page, so the microphone works there. A hosted copy needs HTTPS.

Without Docker (Node 20+):

```bash
npm ci && npm run build && npm start
```

## Try these (demo script, about 3 minutes)

The app opens with a demo patient, **Dadi (64, diabetes and high BP)**, who has 2 medicines and 2 past lab reports.

1. **Onboarding:** "Namaste… Hindi ya English?" Tap **हिंदी**. Then "Are you a new user, or do you already have a profile?"
   - **Existing:** say *"purani profile hai"* and then *"Dadi"* (or tap). This opens the demo patient.
   - **New user:** it asks your name, age, height, weight, medical conditions and current medicines, one at a time, by voice. Any answer can be typed instead, and after 2 unclear answers it asks you to type. It reads everything back, and *"haan"* creates the profile. Each profile's records are kept separately on the phone; use **👤 Switch** at the top to change user.
2. **Symptom (F1):** tap the mic and say *"Pet mein dard hai"*. Answer the 4 follow-ups one at a time (*"do din se"*, *"saat"*, *"ulti bhi"*, *"nahi"*). For "which medicines did you take?" you can speak or type. It reads everything back ("7/10, सात, seven"). Say *"haan"*. A doctor card appears and can be printed or saved as PDF.
3. **Medicine (F2):** say *"Metoprolol 50 subah khane ke baad"*. It reads the dose back both ways and saves on "haan". Say *"galat hai"* and the last save is undone.
4. **Reminder:** on the Medicines tab, tap **🔔 Remind now**. "Metformin 500 mg… le li?" Say *"haan"* (logged as taken) or *"baad mein"* (asks again in 15 minutes). No answer twice marks the dose missed.
5. **Lab report (F3):** on the Reports tab, tap **Try sample report**. HbA1c 8.1 is flagged amber, and it says aloud "pichhli baar 7.4 tha, badha hai… apne doctor se baat karein".
6. **History (F4):** say *"Meri last sugar report kab thi?"*. You get the date, the values and the source record. Then on the Timeline tab: search, **Doctor summary**, **Export**, **Delete all**.
7. **Safety:** say *"seene mein dard ho raha hai"*. Everything stops and a **Call 112** screen appears.

Every spoken reply is also shown as text, and everything can be done by tapping or typing. Each spoken answer is said back in other words, as part of the next reply ("ठीक है, तो यह do din se हो रहा है। एक से दस में, तकलीफ़ कितनी है?"). This is implicit confirmation, as in voice-assistant design guidance: you hear what was understood without an extra yes/no question, and a wrong value is easy to catch.

**Voice check on a new device:** open `http://localhost:3000/?voicetest`, tap Start, and answer whether you heard all 6 lines. The page lists the installed voices and how each line played, and prints a report in the server's terminal. Verified on Chrome on macOS (MacBook Air, 12 Dec 2026): all 6 lines, Hindi and English, heard in full.

## How it handles real-world voice problems

| Situation | What the app does |
|---|---|
| Noise or low speech confidence (< 0.7) | Doesn't act. Shows what it heard in an edit box and asks again. After 2 tries, offers typing. |
| Misheard medicine names ("metformeen", मेटफॉर्मिन, "tironorm") | Matches against a directory of **~178,000 medicines sold in India** (177,000 brand names + 1,660 generics), checking **your own medicine list first**. When unsure, it shows a chooser with the closest names and their ingredients, plus a search box over the whole directory. What you pick, and how you said it, is remembered for next time. |
| Numbers | Read back both ways: "500 mg (पाँच सौ, five hundred)". Nothing is saved without "haan". |
| Hinglish / Devanagari speech | Transliterated and understood; replies in your chosen language, keeping medicine and test names in English. |
| 8 seconds of silence | Prompts once, then stops listening. |
| Unreadable upload | Says it couldn't read test names, values and ranges, and asks for a clearer PDF. |
| Chest pain, breathlessness, fainting | Stops the flow and shows "see a doctor now / call 112". This check runs on the device before anything else. |
| "Galat hai" / "undo" | Reverses the last save. |
| Dose not sold in that strength ("Metformin 5000") | Asks once: "Metformin आम तौर पर 250, 500, 850 या 1000 mg में आती है। आपकी कितने mg की है?", with buttons (usual strengths come from the medicine directory). |
| Same ingredient twice (Glycomet + Metformin) | The read-back adds a factual note: "इसमें Metformin है, जो आप पहले से ले रहे हैं। डॉक्टर से पक्का कर लें।" |
| A save fails (storage full, browser error) | Never says "saved": it says it couldn't save, keeps every answer, and saves on the next "haan". |
| Speech engine unsure between guesses | Uses up to 3 guesses and picks the one that makes sense (a red flag first, then a real medicine name). |
| No sound on this device | A one-time sound check; if nothing is heard, text-only mode shows replies on screen with steps to install a Hindi voice. |
| No network | Works offline after the first visit (service worker caches the app and the medicine directory); installable from Chrome. |
| Something crashes | A recovery screen ("आपके रिकॉर्ड सुरक्षित हैं") instead of a blank page. |
| No Hindi voice installed on the device | Speaks the Hindi line in Latin letters with an Indian-English voice, so the whole sentence is still read aloud. |

## Medicine directory

`public/medicines.tsv` holds the names of ~178,000 medicines sold in India: brand names without strength or form ("Glycomet-GP"), each with its generic ingredients ("Metformin + Glimepiride"), plus 1,660 generic names. It was built from the [Indian Medicine Dataset](https://github.com/junioralive/Indian-Medicine-Dataset) (names only; no prices or makers) by:

```bash
python3 -I scripts/build-medicine-directory.py path/to/indian_medicine_data.csv
```

Each person also has a **My medicines** list (Medicines tab). Medicines they save or add there, and the way they pronounced them, are matched before the directory, so "metropol" chosen once as Metoprolol is understood directly next time. "Galat hai" / undo also takes back what was learned.

## Privacy (accurate wording)

Records are stored **only on this device** (IndexedDB, marked persistent so the browser doesn't clear it): no accounts and no cloud database. **Export** (a full backup including photos and report PDFs), **Restore backup** and **Delete all** are on the Timeline tab, and the app reminds you to back up if the last backup is over 30 days old. Speech is turned into text by Wispr Flow when its key is set (your recorded answer and your medicine names go to Wispr), otherwise by the browser's speech service (in Chrome this is Google's). The app uses the phone's own fonts, so no font service sees your visit. In AI mode, only the sentence you just said (plus which question it answers, and up to 3 medicine names to choose between) is sent to be understood, and the server keeps nothing. Report PDFs are read on the device.

## Project layout

```
server.js            tiny Node server: serves the app + optional /api/turn AI proxy (no logs, no DB)
src/core/guards.ts   red flags, Devanagari→Latin, numbers both ways, ranges
src/core/meddir.ts   medicine directory: sound-alike matching, your own list first, search
public/medicines.tsv medicine names (built by scripts/build-medicine-directory.py)
src/core/rules.ts    built-in Hindi/English/Hinglish understanding (works with no key)
src/core/turn.ts     conversation state machine: IDLE→LISTENING→CLARIFYING→CONFIRMING→SAVED
src/core/llm.ts      AI understanding with validation, falls back to rules
src/core/speech.ts   Web Speech API: listen (with confidence + 8 s silence) and speak
src/core/db.ts       IndexedDB stores, undo, export, delete-all, demo seed
src/core/reports.ts  PDF text → test rows → flags → plain-language explanation
src/core/vault.ts    timeline, history answers, doctor summary
src/core/reminders.ts due doses, snooze, missed
src/App.tsx, src/ui/ neumorphic UI
docs/                PRD, TRD, architecture, design system
deck/                pitch deck (HTML source + PDF)
```

## Tests

```bash
npm test                      # unit tests + voice-accuracy corpus (src/data/phrases.json: must stay ≥ 95%, every red flag caught)
node scripts/e2e.mjs          # browser test of every flow against a running app (speech stubbed)
```

Demo video (2:54, captioned, speech simulated): [demo/AarogyaVoice-demo.mp4](demo/AarogyaVoice-demo.mp4). To add the spoken narration from `demo/voiceover.txt`, run `scripts/voiceover-mac.sh` on a Mac (needs ffmpeg); it replaces the video with the voiced one. Re-record it with `npm start` and then `node scripts/record-demo.cjs`.

Docs: [PRD](docs/PRD.md) · [TRD](docs/TRD.md) · [Architecture](docs/ARCHITECTURE.md) · [Design](docs/DESIGN.md) · [Pitch deck](deck/AarogyaVoice-pitch.pdf)
