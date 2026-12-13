# AarogyaVoice: Design System (flat, editorial, readable at 60+)

A calm cream page with crisp outlines instead of shadows, serif headings and one deep-green accent. Our rule: **text and buttons always meet WCAG AA (4.5:1).** Colour is never the only signal.

## Tokens (`src/styles/neu.css`; the file name is from the first, neumorphic design)
| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#FAF7EA` (cream) | `#151714` | Page, cards, buttons |
| `--panel` | `#EFECDA` | `#1F221E` | Transcript well, icons, toast, hover |
| `--text` | `#1C1C1A` | `#F3F1E4` | Body text |
| `--muted` | `#55554B` | `#C4C3B5` | Secondary text (still AA) |
| `--accent` | `#0B5247` (deep green) | `#8FD6C4` (mint) | Primary buttons, active tab, live mic |
| `--tint` | `#DCEFE6` | `#1D332E` | Resting mic, pressed buttons |
| `--line` / `--line-soft` | `#1C1C1A` / `#CFCCB6` | `#8D8C80` / `#3B3E38` | Outlines / dividers |
| `--warn` | `#A83A0C` | `#F0A35E` | Out-of-range lab values |
| `--danger` | `#B3261E` | `#F88379` | Red-flag screen, missed doses |
| `--ok` | `#24631D` | `#9FD18A` | Taken doses, "in range" |
| `--r` / `--r-sm` | 16px / 12px | | Card / button radius |

Surfaces are flat: cards, buttons and tabs have a 1.5px outline; there are no drop shadows except under the toast.

Dark mode follows `prefers-color-scheme`.

## Type
System fonts (no font download, so nothing about visitors reaches a font server): system-ui / San Francisco, Roboto, Noto Sans and Noto Sans Devanagari, Kohinoor Devanagari. Headings use a system serif (Iowan Old Style, Palatino, Georgia), weight 500. Base size 18px, line height 1.5. Hindi replies are in Devanagari; medicine and test names stay in English.

## Components
- **Mic:** a 120px outlined circle with a pale green fill. While listening it fills solid green, with a pulsing ring (no pulse with `prefers-reduced-motion`).
- **Transcript well:** a filled panel; shows 🗣 what you said and the reply in larger text.
- **Confirm bar:** "हाँ, सेव करें" (primary green) and "नहीं" (danger text), each at least 56px tall.
- **Tabs:** an outlined pill bar; the active tab is filled green.
- **Doctor card:** an outlined card with a definition list and a Print/PDF button. The print stylesheet prints only that card.
- **Lab table:** an amber row plus a solid chip with text "ज़्यादा ↑ / High ↑". In-range values get an outlined green chip.
- **Red-flag dialog:** red border, a large red "Call 112" link (`tel:112`).
- **Toast:** a bottom card with an **Undo** button, auto-hiding after 10 s.

## Accessibility
- Every spoken reply is also on screen (`aria-live="polite"`).
- Every voice action has a tap or typing alternative.
- Tap targets are at least 56px (48px for chips).
- Visible focus ring (3px green).
- Layout is mobile-first at 360px, one column, no horizontal page scroll (wide tables scroll inside their card); verified at 200% text on a 320px screen.
- Pop-ups (emergency, reminder, doctor summary) are native modal dialogs: focus moves in, Escape closes (except the reminder, which must be answered), focus returns.
- The reminder never closes by itself: silence only stops the mic; it asks again after 15 minutes and marks "missed" only after two unanswered asks.
- `<html lang>` follows the chosen language; each first-run step moves focus to its heading; text boxes have a visible border.
