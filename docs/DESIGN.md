# AarogyaVoice: Design System (neumorphic, readable at 60+)

Classic neumorphism has very low contrast, which fails older users. Our rule: **soft shadows only shape surfaces; text and buttons always meet WCAG AA (4.5:1).** Colour is never the only signal.

## Tokens (`src/styles/neu.css`)
| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F1E9DD` (beige) | `#2B241C` | Page and every surface (same colour, shaped by shadow) |
| `--text` | `#3B2A1A` | `#F5EEE4` | Body text |
| `--muted` | `#6B5440` | `#D6C8B4` | Secondary text (still AA) |
| `--accent` | `#8B5E34` (tan-brown) | `#D9B48C` (tan) | Mic, primary buttons, active tab |
| `--warn` | `#B4400F` (burnt orange) | `#F0A35E` | Out-of-range lab values |
| `--danger` | `#B91C1C` | `#F87171` | Red-flag screen, missed doses |
| `--ok` | `#356B22` | `#9FD18A` | Taken doses, "in range" |
| `--raised` | `8px 8px 16px dark, -8px -8px 16px light` | same, dark palette | Cards, mic, buttons |
| `--pressed` | inset version | inset version | Transcript, inputs, active tab, live mic |
| `--r` | 24px | | Card radius |

Dark mode follows `prefers-color-scheme`.

## Type
System fonts (no font download, so nothing about visitors reaches a font server): system-ui / San Francisco, Roboto, Noto Sans and Noto Sans Devanagari, Kohinoor Devanagari. Base size 18px, line height 1.5, headings 24px. Hindi replies are in Devanagari; medicine and test names stay in English.

## Components
- **Mic:** a 120px raised circle. While listening it turns pressed, with a brown pulsing ring (no pulse with `prefers-reduced-motion`).
- **Transcript well:** pressed; shows 🗣 what you said and the reply in larger text.
- **Confirm bar:** "हाँ, सेव करें" (primary brown) and "नहीं" (danger text), each at least 56px tall.
- **Tabs:** a raised pill bar; the active tab is pressed with brown text.
- **Doctor card:** a raised card with a definition list and a Print/PDF button. The print stylesheet prints only that card.
- **Lab table:** an amber row plus a solid chip with text "ज़्यादा ↑ / High ↑". In-range values get a pressed green chip.
- **Red-flag dialog:** red border, a large red "Call 112" link (`tel:112`).
- **Toast:** a raised bottom card with an **Undo** button, auto-hiding after 10 s.

## Accessibility
- Every spoken reply is also on screen (`aria-live="polite"`).
- Every voice action has a tap or typing alternative.
- Tap targets are at least 56px (48px for chips).
- Visible focus ring (3px brown).
- Layout is mobile-first at 360px, one column, no horizontal page scroll (wide tables scroll inside their card); verified at 200% text on a 320px screen.
- Pop-ups (emergency, reminder, doctor summary) are native modal dialogs: focus moves in, Escape closes (except the reminder, which must be answered), focus returns.
- The reminder never closes by itself: silence only stops the mic; it asks again after 15 minutes and marks "missed" only after two unanswered asks.
- `<html lang>` follows the chosen language; each first-run step moves focus to its heading; text boxes have a visible border.
