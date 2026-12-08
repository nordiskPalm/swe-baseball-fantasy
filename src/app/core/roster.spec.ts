import { Player } from '../models/player';
import {
  TeamWithId,
  emptySlots,
  isChanged,
  ownedPlayers,
  rosterToSlots,
  slotsToRoster,
  validateRoster,
} from './roster';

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

describe('roster slots', () => {
  it('round-trips through the stored shape with 2 P then 4 B', () => {
    const roster = slotsToRoster(ids);
    expect(roster.map((e) => e.role)).toEqual(['P', 'P', 'B', 'B', 'B', 'B']);
    expect(rosterToSlots(roster)).toEqual(ids);
  });

  it('puts entries in the slots of their role, whatever the stored order', () => {
    expect(
      rosterToSlots([
        { playerId: 'x', role: 'B' },
        { playerId: 'y', role: 'P' },
      ]),
    ).toEqual(['y', null, 'x', null, null, null]);
    expect(rosterToSlots(null)).toEqual(emptySlots());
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
