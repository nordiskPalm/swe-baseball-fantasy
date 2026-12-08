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

/** Unsaved roster slots per team id. */
export type Drafts = Record<string, Slots>;

/**
 * Player id → the team that has them: each team's draft (unsaved slots, else its saved
 * `rosterV1`) plus its saved `rosterV2`. `exceptTeamId` leaves out the team being checked.
 */
export function ownedPlayers(
  teams: TeamWithId[],
  drafts: Drafts = {},
  exceptTeamId?: string,
): Map<string, TeamWithId> {
  const owned = new Map<string, TeamWithId>();
  for (const team of teams) {
    if (team.id === exceptTeamId) continue;
    const v1 = drafts[team.id] ?? rosterToSlots(team.rosterV1);
    const ids = [...v1, ...(team.rosterV2 ?? []).map((e) => e.playerId)];
    for (const id of ids) {
      if (id !== null) owned.set(id, team);
    }
  }
  return owned;
}

/** True if the draft differs from the team's saved `rosterV1`. */
export function isChanged(team: TeamWithId, slots: Slots): boolean {
  return rosterToSlots(team.rosterV1).join() !== slots.join();
}

/**
 * Errors for a roster, empty if it can be saved. `owned` comes from `ownedPlayers` without
 * the team being edited. Fielding positions never restrict picks.
 */
export function validateRoster(
  slots: Slots,
  players: Map<string, Player>,
  owned: Map<string, unknown>,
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
