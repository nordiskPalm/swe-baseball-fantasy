import { Player } from '../models/player';
import {
  MAX_TRANSFERS,
  TeamWithId,
  countTransfers,
  currentOwners,
  currentRoster,
  emptySlots,
  isChanged,
  ownedPlayers,
  roleCounts,
  rolesComplete,
  rosterStatus,
  rosterToSlots,
  setRole,
  slotsToRoster,
  swapPlayer,
  validateRoster,
  validateTransfers,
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
const players = new Map([...ids, 'g', 'h', 'i', 'old'].map((id) => [id, player(id, id !== 'old')]));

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

describe('currentOwners with transfer drafts', () => {
  const teams = [
    team('t1', 'HAW', ['a', 'b', 'c', 'd', 'e', 'f'], ['g', 'b', 'c', 'd', 'e', 'f']),
    team('t2', 'FAL', ['h', 'i', 'j', 'k', 'l', 'm']),
  ];

  it('uses unsaved drafts, and null means back to the draft roster', () => {
    const owners = currentOwners(teams, {
      t1: null,
      t2: slotsToRoster(['a', 'i', 'j', 'k', 'l', 'm']),
    });
    expect(owners.get('a')?.shortName).toBe('FAL');
    expect(owners.get('f')?.shortName).toBe('HAW');
    expect(owners.has('g')).toBe(false);
    expect(owners.has('h')).toBe(false);
  });

  it('leaves out the team being checked', () => {
    expect(currentOwners(teams, {}, 't1').has('b')).toBe(false);
  });

  it('currentRoster prefers a draft, then rosterV2, then rosterV1', () => {
    expect(currentRoster(teams[0])?.[0].playerId).toBe('g');
    expect(currentRoster(teams[0], { t1: null })?.[0].playerId).toBe('a');
    expect(currentRoster(teams[1])?.[0].playerId).toBe('h');
  });
});

describe('transfers', () => {
  const v1 = withRoles('PPBBBB');

  it('counts players in, not role changes', () => {
    expect(countTransfers(v1, null)).toBe(0);
    expect(countTransfers(v1, withRoles('BBPPBB'))).toBe(0);
    expect(countTransfers(v1, swapPlayer(swapPlayer(v1, 'a', 'g'), 'c', 'h'))).toBe(2);
  });

  it('swapPlayer keeps the slot and role', () => {
    const v2 = swapPlayer(v1, 'c', 'g');
    expect(v2[2]).toEqual({ playerId: 'g', role: 'B' });
    expect(v2.map((e) => e.playerId)).toEqual(['a', 'b', 'g', 'd', 'e', 'f']);
  });

  it('accepts up to MAX_TRANSFERS swaps of free, active players', () => {
    const v2 = swapPlayer(swapPlayer(v1, 'a', 'g'), 'c', 'h');
    expect(MAX_TRANSFERS).toBe(2);
    expect(validateTransfers(v1, v2, players, new Map())).toEqual([]);
  });

  it('reports too many swaps, missing roles, taken, inactive and duplicate players', () => {
    const three = swapPlayer(swapPlayer(swapPlayer(v1, 'a', 'g'), 'c', 'h'), 'd', 'i');
    expect(validateTransfers(v1, three, players, new Map())).toEqual([
      'admin.transfers.error.tooMany',
    ]);
    expect(validateTransfers(v1, withRoles('PPPBBB'), players, new Map())).toEqual([
      'admin.transfers.error.roles',
    ]);
    expect(validateTransfers(v1, swapPlayer(v1, 'a', 'g'), players, new Map([['g', 1]]))).toEqual([
      'admin.transfers.error.taken',
    ]);
    expect(validateTransfers(v1, swapPlayer(v1, 'a', 'old'), players, new Map())).toEqual([
      'admin.transfers.error.inactive',
    ]);
    expect(validateTransfers(v1, swapPlayer(v1, 'a', 'b'), players, new Map())).toContain(
      'admin.transfers.error.duplicate',
    );
  });

  it('players already on the roster are not checked as taken', () => {
    expect(validateTransfers(v1, withRoles('BBPPBB'), players, new Map([['a', 1]]))).toEqual([]);
  });
});
