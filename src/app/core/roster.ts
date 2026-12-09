import { FantasyTeam, RosterEntry } from '../models/fantasy-team';
import { FantasyRole, Player } from '../models/player';
import { StringKey } from '../i18n/strings';

/** A roster holds 6 players: 2 count for pitching (P) and 4 for batting (B). */
export const ROSTER_SIZE = 6;
export const PITCHERS = 2;
export const BATTERS = 4;

/**
 * The draft board's 6 slots: player ids (null = empty), no roles. The admin drafts
 * players; the owner chooses their roles afterwards on My team.
 */
export type Slots = (string | null)[];

export type TeamWithId = FantasyTeam & { id: string };

export function emptySlots(): Slots {
  return Array.from({ length: ROSTER_SIZE }, () => null);
}

/** A stored roster's player ids, in stored (draft) order. */
export function rosterToSlots(roster: RosterEntry[] | null): Slots {
  const slots = emptySlots();
  (roster ?? []).slice(0, ROSTER_SIZE).forEach((e, i) => (slots[i] = e.playerId));
  return slots;
}

/**
 * Only for complete slots (see `validateRoster`). Players already on `previous` keep
 * their role; new players have none until the owner (or admin) sets it.
 */
export function slotsToRoster(slots: Slots, previous: RosterEntry[] | null = null): RosterEntry[] {
  const roles = new Map((previous ?? []).map((e) => [e.playerId, e.role]));
  const roster = slots.map((id) => ({
    playerId: id as string,
    role: roles.get(id as string) ?? null,
  }));
  // A re-draft could otherwise keep 3 pitchers from an older roster.
  const counts = { P: 0, B: 0 };
  return roster.map((e) => {
    if (!e.role) return e;
    counts[e.role]++;
    return counts[e.role] > (e.role === 'P' ? PITCHERS : BATTERS) ? { ...e, role: null } : e;
  });
}

export function roleCounts(roster: RosterEntry[]): Record<FantasyRole, number> {
  return {
    P: roster.filter((e) => e.role === 'P').length,
    B: roster.filter((e) => e.role === 'B').length,
  };
}

/** Exactly 2 pitchers and 4 batters. */
export function rolesComplete(roster: RosterEntry[] | null): boolean {
  if (!roster || roster.length !== ROSTER_SIZE) return false;
  const { P, B } = roleCounts(roster);
  return P === PITCHERS && B === BATTERS;
}

export function setRole(
  roster: RosterEntry[],
  playerId: string,
  role: FantasyRole | null,
): RosterEntry[] {
  return roster.map((e) => (e.playerId === playerId ? { ...e, role } : e));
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
  if (slots.length !== ROSTER_SIZE || ids.length !== ROSTER_SIZE) {
    errors.add('admin.draft.error.incomplete');
  }
  if (new Set(ids).size !== ids.length) errors.add('admin.draft.error.duplicate');
  if (ids.some((id) => !players.get(id)?.active)) errors.add('admin.draft.error.inactive');
  if (ids.some((id) => owned.has(id))) errors.add('admin.draft.error.taken');
  return [...errors];
}

export type RosterStatus = 'empty' | 'rolesMissing' | 'complete';

/** For lists: not drafted yet, drafted but roles missing, or ready to score. */
export function rosterStatus(roster: RosterEntry[] | null): RosterStatus {
  if (!roster?.length) return 'empty';
  return rolesComplete(roster) ? 'complete' : 'rolesMissing';
}

/** Unsaved transfer rosters per team id; null = reset to the draft roster. */
export type TransferDrafts = Record<string, RosterEntry[] | null>;

/**
 * Player id → the team that has them now: each team's current roster (an unsaved transfer
 * draft, else `rosterV2` once set, else `rosterV1`). Unlike `ownedPlayers`, a player
 * dropped in the transfer window counts as a free agent. `exceptTeamId` leaves out the
 * team being checked.
 */
export function currentOwners(
  teams: TeamWithId[],
  drafts: TransferDrafts = {},
  exceptTeamId?: string,
): Map<string, TeamWithId> {
  const owners = new Map<string, TeamWithId>();
  for (const team of teams) {
    if (team.id === exceptTeamId) continue;
    for (const entry of currentRoster(team, drafts) ?? []) owners.set(entry.playerId, team);
  }
  return owners;
}

/** The roster that counts now: an unsaved transfer draft, else `rosterV2 ?? rosterV1`. */
export function currentRoster(team: TeamWithId, drafts: TransferDrafts = {}): RosterEntry[] | null {
  if (team.id in drafts) return drafts[team.id] ?? team.rosterV1;
  return team.rosterV2 ?? team.rosterV1;
}

/** At most 2 players in, 2 out per team in the transfer window. Per league from Milestone 4. */
export const MAX_TRANSFERS = 2;

/** Players in `v2` who were not in `v1`. Role changes don't count. Same as the rules. */
export function countTransfers(v1: RosterEntry[] | null, v2: RosterEntry[] | null): number {
  if (!v2) return 0;
  const before = new Set((v1 ?? []).map((e) => e.playerId));
  return new Set(v2.map((e) => e.playerId).filter((id) => !before.has(id))).size;
}

/** The incoming player takes the dropped player's slot and role. */
export function swapPlayer(roster: RosterEntry[], outId: string, inId: string): RosterEntry[] {
  return roster.map((e) => (e.playerId === outId ? { ...e, playerId: inId } : e));
}

/**
 * Errors for a transfer roster, empty if it can be saved. `owned` comes from
 * `currentOwners` without the team being edited.
 */
export function validateTransfers(
  v1: RosterEntry[] | null,
  v2: RosterEntry[],
  players: Map<string, Player>,
  owned: Map<string, unknown>,
): StringKey[] {
  const errors = new Set<StringKey>();
  const before = new Set((v1 ?? []).map((e) => e.playerId));
  const ids = v2.map((e) => e.playerId);
  const incoming = ids.filter((id) => !before.has(id));
  if (new Set(ids).size !== ids.length) errors.add('admin.transfers.error.duplicate');
  if (countTransfers(v1, v2) > MAX_TRANSFERS) errors.add('admin.transfers.error.tooMany');
  if (!rolesComplete(v2)) errors.add('admin.transfers.error.roles');
  if (incoming.some((id) => !players.get(id)?.active)) {
    errors.add('admin.transfers.error.inactive');
  }
  if (incoming.some((id) => owned.has(id))) errors.add('admin.transfers.error.taken');
  return [...errors];
}
