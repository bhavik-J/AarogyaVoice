// Dose reminders: which doses are due, and what the spoken answer means.
// shortcut: reminders run while the app is open (plus a browser notification if the tab is hidden);
// true background alarms need push from a server, planned for the finale build.
import { norm } from './guards'
import type { DoseLog, Medicine } from './db'
import type { TimeSlot } from './rules'

export const SLOT_HOUR: Record<TimeSlot, number> = { morning: 8, afternoon: 13, evening: 18, night: 21 }
export const SNOOZE_MS = 15 * 60_000
export const localDate = (d: Date) => d.toLocaleDateString('en-CA')

export interface Due { med: Medicine; slot: TimeSlot; date: string; key: string }
export type ReminderState = Record<string, { attempts: number; snoozeUntil: number }>

/** Doses whose time has come today (within 3 hours), not yet logged and not snoozed. */
export function dueNow(meds: Medicine[], logs: DoseLog[], now: Date, state: ReminderState): Due[] {
  const date = localDate(now)
  const h = now.getHours() + now.getMinutes() / 60
  const due: Due[] = []
  for (const med of meds) {
    for (const slot of med.times) {
      const key = `${med.id}|${date}|${slot}`
      if (h < SLOT_HOUR[slot] || h > SLOT_HOUR[slot] + 3) continue
      if (logs.some((l) => l.medId === med.id && l.date === date && l.slot === slot)) continue
      if ((state[key]?.snoozeUntil ?? 0) > now.getTime()) continue
      due.push({ med, slot, date, key })
    }
  }
  return due
}

const has = (t: string, w: string[]) => w.some((x) => ` ${t} `.includes(` ${x} `))

/** "Haan" → taken, "baad mein" → snooze. Anything else is unclear and gets asked again. */
export function reminderReply(text: string): 'taken' | 'snooze' | 'unclear' {
  const t = norm(text)
  // "baad mein" (later) snoozes; "khane ke baad" (after food) inside a yes does not.
  if (has(t, ['baad mein', 'baad men', 'bad men', 'bad mein', 'baad me', 'bad me', 'later', 'thodi der', 'abhi nahi', 'abhi nahin', 'not yet', 'snooze', 'nahi', 'nahin', 'no'])) return 'snooze'
  if (has(t, ['haan', 'han', 'ha', 'haa', 'ji', 'yes', 'le li', 'li', 'le liya', 'kha li', 'taken', 'done', 'ok', 'okay'])) return 'taken'
  return 'unclear'
}
