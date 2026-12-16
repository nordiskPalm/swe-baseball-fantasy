import { RosterLock, TransferPhase } from '../models/season';

/** Same logic as `rostersOpen()` in firestore.rules. `openingDay` null = not set. */
export function rostersOpen(
  lock: RosterLock,
  openingDay: number | null,
  now = Date.now(),
): boolean {
  if (lock === 'open') return true;
  if (lock === 'locked') return false;
  return openingDay === null || now < openingDay;
}

/** Unknown or missing values mean `auto`. */
export function parseRosterLock(value: unknown): RosterLock {
  return value === 'locked' || value === 'open' ? value : 'auto';
}

/** Unknown or missing values mean `closed`. */
export function parseTransferPhase(value: unknown): TransferPhase {
  return value === 'reservations' || value === 'open' ? value : 'closed';
}

/** `transferRound`: a round number from 1, else null (not set). */
export function parseTransferRound(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : null;
}

/** Value for an `<input type="datetime-local">`, in the browser's time zone; '' = not set. */
export function toDateTimeLocal(ms: number | null): string {
  if (ms === null) return '';
  const d = new Date(ms);
  const pad = (n: number, length = 2) => String(n).padStart(length, '0');
  const date = `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return `${date}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The opposite of `toDateTimeLocal`; empty or invalid text = null. */
export function fromDateTimeLocal(text: string): number | null {
  const ms = text ? new Date(text).getTime() : NaN;
  return Number.isNaN(ms) ? null : ms;
}

/** A year for a new season: 4 digits from 2000; null if invalid. */
export function parseSeasonYear(text: string): number | null {
  return /^2\d{3}$/.test(text.trim()) ? Number(text) : null;
}
