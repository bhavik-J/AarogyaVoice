# AarogyaVoice: Product Requirements (Round 2 prototype)

**Tagline:** One conversation. Your entire healthcare journey.
**Principle:** AarogyaVoice supports patients. It never diagnoses, suggests medicines or changes doses. It explains only what is in the user's own records and the report's own reference ranges.

## Problem
Health information is scattered across prescriptions, lab reports, consultation notes and memory. Patients forget doses, struggle to describe symptoms to the doctor, and can't read their own reports. Existing apps solve each of these separately, and most assume comfort with typing and English.

## Users
- **Elderly patients (60+)** with ongoing conditions (diabetes, BP) and low comfort with apps. *Primary persona: Dadi, 64, a Hindi-speaking grandmother.*
- **Patients with recurring conditions.**
- **Busy students and professionals** managing their own or a parent's health. *Persona: Priya, 28, Hinglish, manages her father's health.*
- **People who find medical terms hard.**

Languages for the prototype: Hindi, English, Hinglish, with Indian accents and approximate medicine names. Kannada and Tamil come later.

## Features and acceptance

| # | Feature | Acceptance (prototype) | Status |
|---|---|---|---|
| F1 | **Voice symptom collector**: up to 4 follow-ups, one at a time (since when, severity 1–10, other symptoms, medicines taken: spoken or typed); reads back; saves only on "haan"; doctor-ready card, printable as PDF | "Pet mein dard hai" → 4 questions → read-back → "haan" → card on Symptoms tab and Timeline | ✅ |
| F2 | **Smart medicine manager**: add by voice; name, dose and timing confirmed; spoken reminders: "haan" = taken, "baad mein" = snooze 15 min, no answer after 2 reminders = missed | "Metformin 500 add karo, subah aur raat khane ke baad" → 2 schedules, read back "पाँच सौ, five hundred" | ✅ (prescription photo → finale) |
| F3 | **Lab report explainer**: PDF → table of name, value, unit, range; out-of-range in amber; spoken plain summary compared with the previous report; ends with "apne doctor se baat karein" | Sample report → HbA1c 8.1 amber, "pichhli baar 7.4 tha, badha hai" | ✅ (photo OCR → finale) |
| F4 | **Private history vault**: one searchable timeline on the device; answers "Meri last sugar report kab thi?" with date and source; one-page doctor summary; export; delete-all | Question returns the date, values and source, and opens the report | ✅ |
| M | **Medicine directory + My medicines**: ~178,000 Indian medicine names; misheard names open a chooser (closest names with ingredients + search); each person's list of their own medicines (and how they say them) is matched first | "metropol 50 subah" → chooser → Metoprolol; next time "metropol" → Metoprolol with no question | ✅ |
| P | **Profiles**: on start, "new user or existing profile?"; new user set up by voice (name, age, height, weight, conditions, current medicines) with typing as a fallback; each profile stored separately on the device; switch user from the header | Covered by `scripts/e2e.mjs` | ✅ |
| X | **Safety and fallbacks**: red-flag stop (112), undo, low-confidence repeat with edit box, numbers read back both ways, 8 s silence, everything doable by tap or typing | Covered by `scripts/e2e.mjs` | ✅ |

## Interface
One home screen: large mic button, live transcript, 4 tabs (Symptoms, Medicines, Reports, Timeline). Text is 18px or larger with WCAG AA contrast, every spoken reply is also shown as text, and every action has a tap equivalent. Neumorphic look (see [DESIGN.md](DESIGN.md)).

## Out of scope for Round 2 (planned for the finale)
Prescription-photo and report-photo OCR, background push reminders while the app is closed, Kannada and Tamil, encrypted backup, caregiver sharing.

## Pilot success metrics (3 months, 500 users)
- ≥ 80% of scheduled doses confirmed as taken (from DoseLog).
- ≥ 60% of users active weekly at 8 weeks.
- ≥ 50% of doctor visits use the one-page summary.
- < 5% voice errors on medicine names and doses after confirmation.

## Risks
| Risk | Mitigation |
|---|---|
| The app mishears a medicine or dose | Fuzzy match, "A ya B?" question, numbers read back both ways, nothing saved without "haan", undo |
| Users read the app's explanation as medical advice | No-diagnosis rule built into rules and the AI prompt; every explanation ends with "talk to your doctor"; red-flag stop |
| Records are lost with the phone | Export button; encrypted backup planned |
| Browser voice support varies (iOS Safari) | Typing and tapping cover every flow |
