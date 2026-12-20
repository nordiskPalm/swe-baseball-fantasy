import { Player } from '../models/player';
import {
  Ownership,
  TeamWithId,
  countTransfers,
  currentOwners,
  currentRoster,
  ownershipSync,
  reservationOrder,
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
  transferSteps,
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
  ...{ firstName: 'A', lastName: 'B', bats: 'R', throws: 'R', sourceUrl: '' },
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

describe('currentRoster', () => {
  it('prefers rosterV2, then rosterV1', () => {
    expect(currentRoster(team('t1', 'HAW', ids, ['g', ...ids.slice(1)]))?.[0].playerId).toBe('g');
    expect(currentRoster(team('t2', 'FAL', ids))?.[0].playerId).toBe('a');
    expect(currentRoster(team('t3', 'BAT', null))).toBeNull();
  });
});

describe('transfers', () => {
  const v1 = withRoles('PPBBBB');
  const mine = (uid = 'me', reserved = false): Ownership => ({ uid, reserved });

  it('counts players in, not role changes', () => {
    expect(countTransfers(v1, null)).toBe(0);
    expect(countTransfers(v1, withRoles('BBPPBB'))).toBe(0);
    expect(countTransfers(v1, swapPlayer(swapPlayer(v1, 'a', 'g'), 'c', 'h'))).toBe(2);
  });

  it('swapPlayer keeps the slot and role', () => {
    const v2 = swapPlayer(v1, 'c', 'g');
    expect(v2[2]).toEqual({ playerId: 'g', role: 'B' });
  });

  it('has no limit, and accepts free agents and my own reservation', () => {
    const next = swapPlayer(swapPlayer(swapPlayer(v1, 'a', 'g'), 'c', 'h'), 'd', 'i');
    const ownership = new Map([['i', mine('me', true)]]);
    expect(validateTransfers(v1, next, 'me', players, ownership)).toEqual([]);
  });

  it('reports taken, reserved by others, inactive, duplicate players and missing roles', () => {
    const owned = new Map([
      ['g', mine('other')],
      ['h', mine('other', true)],
    ]);
    expect(validateTransfers(v1, swapPlayer(v1, 'a', 'g'), 'me', players, owned)).toEqual([
      'transfers.error.taken',
    ]);
    expect(validateTransfers(v1, swapPlayer(v1, 'a', 'h'), 'me', players, owned)).toEqual([
      'transfers.error.taken',
    ]);
    expect(validateTransfers(v1, swapPlayer(v1, 'a', 'old'), 'me', players, new Map())).toEqual([
      'transfers.error.inactive',
    ]);
    expect(validateTransfers(v1, swapPlayer(v1, 'a', 'b'), 'me', players, new Map())).toContain(
      'transfers.error.duplicate',
    );
    expect(validateTransfers(v1, withRoles('PPPBBB'), 'me', players, new Map())).toEqual([
      'transfers.error.roles',
    ]);
  });
});

describe('transferSteps', () => {
  const v1 = withRoles('PPBBBB');

  it('splits swaps into single steps with complete roles, new roles last', () => {
    const next = setRole(
      setRole(swapPlayer(swapPlayer(v1, 'a', 'g'), 'c', 'h'), 'g', 'B'),
      'd',
      'P',
    );
    const steps = transferSteps(v1, next);
    expect(steps.map((s) => [s.add, s.drop])).toEqual([
      ['g', 'a'],
      ['h', 'c'],
    ]);
    expect(rolesComplete(steps[0].roster)).toBe(true);
    expect(steps[0].roster.map((e) => e.playerId)).toEqual(['g', 'b', 'c', 'd', 'e', 'f']);
    expect(steps[1].roster).toEqual(next);
  });

  it('brings a dropped player back only after they left their old slot', () => {
    // Slot 2 gets 'a' back, after 'a' leaves slot 0.
    const next = v1.map((e, i) =>
      i === 0 ? { ...e, playerId: 'g' } : i === 2 ? { ...e, playerId: 'a' } : e,
    );
    const steps = transferSteps(v1, next);
    expect(steps.map((s) => [s.add, s.drop])).toEqual([
      ['g', 'a'],
      ['a', 'c'],
    ]);
  });

  it('role changes alone are one step, and no change is no step', () => {
    const steps = transferSteps(v1, withRoles('BBPPBB'));
    expect(steps).toEqual([{ roster: withRoles('BBPPBB'), add: null, drop: null }]);
    expect(transferSteps(v1, v1)).toEqual([]);
  });
});

describe('reservationOrder', () => {
  it('puts the fewest points first, then sorts by name', () => {
    const teams = [
      { ...team('t1', 'HAW', null), name: 'Hawks', seasonPoints: 10 },
      { ...team('t2', 'FAL', null), name: 'Falcons', seasonPoints: 3 },
      { ...team('t3', 'BAT', null), name: 'Bats', seasonPoints: 10 },
    ] as TeamWithId[];
    expect(reservationOrder(teams)).toEqual(['t2', 't3', 't1']);
  });
});

describe('ownershipSync', () => {
  it('matches every current roster and keeps reservations', () => {
    const teams = [
      team('t1', 'HAW', ids, ['g', ...ids.slice(1)]),
      team('t2', 'FAL', ['h', 'i', 'j', 'k', 'l', 'm']),
    ];
    const existing = new Map<string, Ownership>([
      ['a', { uid: 't1', reserved: false }],
      ['b', { uid: 't1', reserved: false }],
      ['h', { uid: 't1', reserved: false }],
      ['z', { uid: 't2', reserved: true }],
    ]);
    const { set, remove } = ownershipSync(teams, existing);
    expect(remove).toEqual(['a']);
    expect(set.map(([id]) => id).sort()).toEqual([
      'c',
      'd',
      'e',
      'f',
      'g',
      'h',
      'i',
      'j',
      'k',
      'l',
      'm',
    ]);
    expect(set.find(([id]) => id === 'h')?.[1]).toEqual({ uid: 't2', reserved: false });
  });
});
