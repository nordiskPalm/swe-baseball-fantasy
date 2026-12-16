/**
 * `leagues/{id}.settings.rosterLock`: when rosters (draft picks and roles) can change.
 * - `auto`: until opening day (the default when unset)
 * - `locked`: not now, whatever the date
 * - `open`: always, for leagues with free roster changes
 */
export type RosterLock = 'auto' | 'locked' | 'open';

export const ROSTER_LOCKS: readonly RosterLock[] = ['auto', 'locked', 'open'];

/**
 * `leagues/{id}.settings.transferPhase`, set by the league admin; missing = `closed`.
 * - `reservations`: the pre-window, teams reserve 1 free agent each, in turn
 * - `open`: owners make transfers
 */
export type TransferPhase = 'closed' | 'reservations' | 'open';

/** `config/reservations`: the pre-window turn order (team ids) and whose turn it is. */
export interface Reservations {
  order: string[];
  turn: number;
}

/** `seasons/{year}`: real-world facts shared by all leagues. */
export interface SeasonInfo {
  year: number;
  /** Milliseconds; null = not set (rosters and team details stay open). */
  openingDay: number | null;
}
