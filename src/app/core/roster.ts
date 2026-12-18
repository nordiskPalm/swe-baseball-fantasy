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

/** The same players with the same roles, in the same order. */
export function sameRoster(a: RosterEntry[] | null, b: RosterEntry[] | null): boolean {
  const key = (r: RosterEntry[] | null) => (r ?? []).map((e) => `${e.playerId}:${e.role}`).join();
  return key(a) === key(b);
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

/**
 * Player id → the team that has them now: each team's current roster (`rosterV2` once
 * set, else `rosterV1`). Unlike `ownedPlayers`, a player dropped in the transfer window
 * counts as a free agent.
 */
export function currentOwners(teams: TeamWithId[]): Map<string, TeamWithId> {
  const owners = new Map<string, TeamWithId>();
  for (const team of teams) {
    for (const entry of currentRoster(team) ?? []) owners.set(entry.playerId, team);
  }
  return owners;
}

/** The roster that counts now: `rosterV2` once transfers are saved, else `rosterV1`. */
export function currentRoster(
  team: Pick<FantasyTeam, 'rosterV1' | 'rosterV2'>,
): RosterEntry[] | null {
  return team.rosterV2 ?? team.rosterV1;
}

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

/** `ownership/{playerId}`: on uid's roster (`reserved` false) or reserved by uid. */
export interface Ownership {
  uid: string;
  reserved: boolean;
}

/**
 * Errors for an owner's transfer roster, empty if it can be saved. `saved` is the roster
 * the team has now, `ownership` the docs from `ownership/`. A player reserved by `uid`
 * can come in; anyone owned or reserved by another team cannot.
 */
export function validateTransfers(
  saved: RosterEntry[],
  next: RosterEntry[],
  uid: string,
  players: Map<string, Player>,
  ownership: Map<string, Ownership>,
): StringKey[] {
  const errors = new Set<StringKey>();
  const before = new Set(saved.map((e) => e.playerId));
  const ids = next.map((e) => e.playerId);
  const incoming = ids.filter((id) => !before.has(id));
  if (new Set(ids).size !== ids.length) errors.add('transfers.error.duplicate');
  if (!rolesComplete(next)) errors.add('transfers.error.roles');
  if (incoming.some((id) => !players.get(id)?.active)) errors.add('transfers.error.inactive');
  if (incoming.some((id) => ownership.has(id) && ownership.get(id)!.uid !== uid)) {
    errors.add('transfers.error.taken');
  }
  return [...errors];
}

/** One write of a transfer save: the roster after it, and the player in and out. */
export interface TransferStep {
  roster: RosterEntry[];
  add: string | null;
  drop: string | null;
}

/**
 * Splits a save into single swaps, so each batch stays small for the rules (they may
 * evaluate 1000 expressions per request). Every step is a full roster with complete
 * roles: swaps keep the slot's saved role, and the last step applies the new roles.
 * A swap is done only once its incoming player has left the roster (a player dropped
 * from one slot can come back in another).
 */
export function transferSteps(saved: RosterEntry[], next: RosterEntry[]): TransferStep[] {
  let current = saved.map((e) => ({ ...e }));
  const steps: TransferStep[] = [];
  let pending = next
    .map((e, slot) => ({ slot, inId: e.playerId }))
    .filter(({ slot, inId }) => current[slot].playerId !== inId);
  while (pending.length) {
    const onRoster = new Set(current.map((e) => e.playerId));
    const ready = pending.find((p) => !onRoster.has(p.inId));
    if (!ready) throw new Error('Transfers cannot be ordered'); // A pure reorder: not offered.
    const drop = current[ready.slot].playerId;
    current = current.map((e, i) => (i === ready.slot ? { ...e, playerId: ready.inId } : e));
    steps.push({ roster: current, add: ready.inId, drop });
    pending = pending.filter((p) => p !== ready);
  }
  const rolesChanged = next.some((e, i) => e.role !== current[i].role);
  if (steps.length) steps[steps.length - 1].roster = next.map((e) => ({ ...e }));
  else if (rolesChanged) steps.push({ roster: next.map((e) => ({ ...e })), add: null, drop: null });
  return steps;
}

/** Pre-window turn order: reverse standings (fewest points first), then by name. */
export function reservationOrder(teams: TeamWithId[]): string[] {
  return [...teams]
    .sort((a, b) => a.seasonPoints - b.seasonPoints || a.name.localeCompare(b.name, 'sv'))
    .map((t) => t.id);
}

/**
 * Admin sync: the `ownership/` writes that make it match every team's current roster.
 * Reservations are kept unless the player is on a roster; other docs not on a roster
 * are removed (those players are free agents).
 */
export function ownershipSync(
  teams: TeamWithId[],
  existing: Map<string, Ownership>,
): { set: [string, Ownership][]; remove: string[] } {
  const wanted = new Map<string, Ownership>();
  for (const team of teams) {
    for (const e of currentRoster(team) ?? [])
      wanted.set(e.playerId, { uid: team.id, reserved: false });
  }
  const set: [string, Ownership][] = [];
  for (const [id, o] of wanted) {
    const now = existing.get(id);
    if (!now || now.uid !== o.uid || now.reserved) set.push([id, o]);
  }
  const remove = [...existing]
    .filter(([id, o]) => !wanted.has(id) && !o.reserved)
    .map(([id]) => id);
  return { set, remove };
}
