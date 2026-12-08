import { FantasyTeam, RosterEntry } from '../models/fantasy-team';
import { FantasyRole, Player } from '../models/player';
import { StringKey } from '../i18n/strings';

/**
 * The fixed roster slots: 2 pitchers then 4 batters. Rosters are always stored in this
 * order, which lets the security rules check the shape without loops.
 */
export const SLOT_ROLES: readonly FantasyRole[] = ['P', 'P', 'B', 'B', 'B', 'B'];

/** One player id (or null = empty) per entry of `SLOT_ROLES`. */
export type Slots = (string | null)[];

export type TeamWithId = FantasyTeam & { id: string };

export function emptySlots(): Slots {
  return SLOT_ROLES.map(() => null);
}

/** Puts a stored roster into slots: pitchers into P slots, batters into B slots, in order. */
export function rosterToSlots(roster: RosterEntry[] | null): Slots {
  const slots = emptySlots();
  for (const entry of roster ?? []) {
    const free = SLOT_ROLES.findIndex((role, i) => role === entry.role && slots[i] === null);
    if (free >= 0) slots[free] = entry.playerId;
  }
  return slots;
}

/** Only for complete slots (see `validateRoster`). */
export function slotsToRoster(slots: Slots): RosterEntry[] {
  return SLOT_ROLES.map((role, i) => ({ playerId: slots[i] as string, role }));
}

/**
 * Player id → short name of the team that owns it, from every team's `rosterV1` and
 * `rosterV2`. `exceptTeamId` leaves out the team being edited.
 */
export function ownedPlayers(teams: TeamWithId[], exceptTeamId?: string): Map<string, string> {
  const owned = new Map<string, string>();
  for (const team of teams) {
    if (team.id === exceptTeamId) continue;
    for (const entry of [...(team.rosterV1 ?? []), ...(team.rosterV2 ?? [])]) {
      owned.set(entry.playerId, team.shortName);
    }
  }
  return owned;
}

/**
 * Errors for a roster, empty if it can be saved. `owned` comes from `ownedPlayers` without
 * the team being edited. Fielding positions never restrict picks.
 */
export function validateRoster(
  slots: Slots,
  players: Map<string, Player>,
  owned: Map<string, string>,
): StringKey[] {
  const errors = new Set<StringKey>();
  const ids = slots.filter((id): id is string => id !== null);
  if (slots.length !== SLOT_ROLES.length || ids.length !== SLOT_ROLES.length) {
    errors.add('admin.draft.error.incomplete');
  }
  if (new Set(ids).size !== ids.length) errors.add('admin.draft.error.duplicate');
  if (ids.some((id) => !players.get(id)?.active)) errors.add('admin.draft.error.inactive');
  if (ids.some((id) => owned.has(id))) errors.add('admin.draft.error.taken');
  return [...errors];
}
