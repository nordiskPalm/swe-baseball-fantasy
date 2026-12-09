/**
 * `config/season.rosterLock`: when rosters (draft picks and roles) can change.
 * - `auto`: until opening day (the default when unset)
 * - `locked`: not now, whatever the date
 * - `open`: always, for leagues with free roster changes
 */
export type RosterLock = 'auto' | 'locked' | 'open';

export const ROSTER_LOCKS: readonly RosterLock[] = ['auto', 'locked', 'open'];

/** `config/season.transferWindow`: the admin opens it for transfers; missing = `closed`. */
export type TransferWindow = 'closed' | 'open';

export const TRANSFER_WINDOWS: readonly TransferWindow[] = ['closed', 'open'];
