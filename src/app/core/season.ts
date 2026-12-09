import { RosterLock, TransferWindow } from '../models/season';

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
export function parseTransferWindow(value: unknown): TransferWindow {
  return value === 'open' ? 'open' : 'closed';
}

/** `transferRound`: a round number from 1, else null (not set). */
export function parseTransferRound(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : null;
}
