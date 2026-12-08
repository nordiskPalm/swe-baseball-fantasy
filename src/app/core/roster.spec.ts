import { Player } from '../models/player';
import {
  TeamWithId,
  currentOwners,
  emptySlots,
  isChanged,
  ownedPlayers,
  roleCounts,
  rolesComplete,
  rosterStatus,
  rosterToSlots,
  setRole,
  slotsToRoster,
  validateRoster,
} from './roster';
import { RosterEntry } from '../models/fantasy-team';

const player = (id: string, active = true): Player => ({
  id,
  name: id,
  clubId: 'shk',
  positions: ['SS'],
  jersey: null,
  active,
});

const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
const players = new Map([...ids, 'g', 'old'].map((id) => [id, player(id, id !== 'old')]));

const team = (id: string, shortName: string, v1: string[] | null, v2: string[] | null = null) =>
  ({
    id,
    shortName,
    rosterV1: v1 && slotsToRoster(v1),
    rosterV2: v2 && slotsToRoster(v2),
  }) as TeamWithId;

const withRoles = (roles: string): RosterEntry[] =>
  ids.map((playerId, i) => ({
    playerId,
    role: (roles[i] === '-' ? null : roles[i]) as 'P' | 'B' | null,
  }));

describe('roster slots', () => {
  it('round-trips through the stored shape in draft order, with no roles', () => {
    const roster = slotsToRoster(ids);
    expect(roster.map((e) => e.role)).toEqual([null, null, null, null, null, null]);
    expect(rosterToSlots(roster)).toEqual(ids);
    expect(rosterToSlots(null)).toEqual(emptySlots());
  });

  it('keeps the roles of players who stay on a re-draft', () => {
    const previous = withRoles('PPBBBB');
    const roster = slotsToRoster(['a', 'b', 'c', 'd', 'e', 'g'], previous);
    expect(roster.map((e) => e.role)).toEqual(['P', 'P', 'B', 'B', 'B', null]);
  });

  it('never keeps more than 2 pitchers or 4 batters', () => {
    const previous = [...withRoles('PPBBBB'), { playerId: 'g', role: 'P' as const }];
    const roster = slotsToRoster(['g', 'a', 'b', 'c', 'd', 'e'], previous);
    expect(roleCounts(roster)).toEqual({ P: 2, B: 3 });
  });
});

describe('roles', () => {
  it('are complete with exactly 2 P and 4 B', () => {
    expect(rolesComplete(withRoles('PPBBBB'))).toBe(true);
    expect(rolesComplete(withRoles('BPBPBB'))).toBe(true);
    expect(rolesComplete(withRoles('PPPBBB'))).toBe(false);
    expect(rolesComplete(withRoles('PPBBB-'))).toBe(false);
    expect(rolesComplete(null)).toBe(false);
  });

  it('setRole changes one player only', () => {
    const roster = setRole(withRoles('------'), 'c', 'P');
    expect(roster.map((e) => e.role)).toEqual([null, null, 'P', null, null, null]);
  });
});

describe('ownedPlayers', () => {
  const teams = [
    team('t1', 'HAW', ['a', 'b', 'c', 'd', 'e', 'f']),
    team('t2', 'FAL', null, ['g', 'b', 'c', 'd', 'e', 'f']),
  ];

  it('collects both roster versions and skips the team being checked', () => {
    const owned = ownedPlayers(teams, {}, 't1');
    expect(owned.get('g')?.shortName).toBe('FAL');
    expect(owned.has('a')).toBe(false);
    expect(ownedPlayers(teams).get('a')?.shortName).toBe('HAW');
  });

  it('uses unsaved drafts instead of the saved rosterV1', () => {
    const owned = ownedPlayers(teams, { t1: ['x', null, null, null, null, null] });
    expect(owned.get('x')?.shortName).toBe('HAW');
    expect(owned.has('a')).toBe(false);
  });
});

describe('isChanged', () => {
  it('compares the draft with the saved roster', () => {
    const t = team('t1', 'HAW', ids);
    expect(isChanged(t, ids)).toBe(false);
    expect(isChanged(t, [...ids.slice(0, 5), null])).toBe(true);
    expect(isChanged(team('t2', 'FAL', null), emptySlots())).toBe(false);
  });
});

describe('validateRoster', () => {
  it('accepts 6 distinct active free players', () => {
    expect(validateRoster(ids, players, new Map())).toEqual([]);
  });

  it('needs every slot filled', () => {
    expect(validateRoster([...ids.slice(0, 5), null], players, new Map())).toEqual([
      'admin.draft.error.incomplete',
    ]);
  });

  it('rejects duplicates, inactive or unknown players and players on other teams', () => {
    expect(validateRoster(['a', 'a', 'c', 'd', 'e', 'f'], players, new Map())).toEqual([
      'admin.draft.error.duplicate',
    ]);
    expect(validateRoster(['old', ...ids.slice(1)], players, new Map())).toEqual([
      'admin.draft.error.inactive',
    ]);
    expect(validateRoster(['zzz', ...ids.slice(1)], players, new Map())).toEqual([
      'admin.draft.error.inactive',
    ]);
    expect(validateRoster(ids, players, new Map([['c', 'FAL']]))).toEqual([
      'admin.draft.error.taken',
    ]);
  });
});

describe('rosterStatus', () => {
  it('tells empty, missing roles and complete apart', () => {
    expect(rosterStatus(null)).toBe('empty');
    expect(rosterStatus([])).toBe('empty');
    expect(rosterStatus(withRoles('PPBBB-'))).toBe('rolesMissing');
    expect(rosterStatus(withRoles('PPBBBB'))).toBe('complete');
  });
});

describe('currentOwners', () => {
  it('uses rosterV2 once set, so dropped players are free agents', () => {
    const owners = currentOwners([
      team('t1', 'HAW', ['a', 'b', 'c', 'd', 'e', 'f'], ['g', 'b', 'c', 'd', 'e', 'f']),
      team('t2', 'FAL', null),
    ]);
    expect(owners.get('g')?.shortName).toBe('HAW');
    expect(owners.has('a')).toBe(false);
    expect(owners.size).toBe(6);
  });
});
