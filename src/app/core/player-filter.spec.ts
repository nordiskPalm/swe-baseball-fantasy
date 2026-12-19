import { Player } from '../models/player';
import { filterPlayers, positionsIn, sortPlayers } from './player-filter';

const p = (name: string, clubId: string, positions: string[], active = true): Player => ({
  id: name,
  name,
  clubId,
  positions,
  jersey: null,
  active,
  ...{ firstName: 'A', lastName: 'B', bats: 'R', throws: 'R', sourceUrl: '' },
});
const players = [
  p('Dana Öhman', 'exe', ['2B']),
  p('Anna Andersson', 'exe', ['P', 'SS']),
  p('Greta Grön', 'fik', ['SS']),
  p('Old Timer', 'fik', ['P'], false),
];
const all = { search: '', clubId: '', position: '', showInactive: false };

describe('filterPlayers', () => {
  it('hides inactive players unless asked', () => {
    expect(filterPlayers(players, all)).toHaveLength(3);
    expect(filterPlayers(players, { ...all, showInactive: true })).toHaveLength(4);
  });

  it('searches ignoring case and accents, all words must match', () => {
    expect(filterPlayers(players, { ...all, search: 'ohman' }).map((x) => x.name)).toEqual([
      'Dana Öhman',
    ]);
    expect(filterPlayers(players, { ...all, search: 'ANNA and' })).toHaveLength(1);
    expect(filterPlayers(players, { ...all, search: 'anna grön' })).toHaveLength(0);
  });

  it('filters by club and position, which includes two-way players', () => {
    expect(filterPlayers(players, { ...all, clubId: 'fik' }).map((x) => x.name)).toEqual([
      'Greta Grön',
    ]);
    expect(filterPlayers(players, { ...all, position: 'SS' })).toHaveLength(2);
    expect(filterPlayers(players, { ...all, position: 'P', showInactive: true })).toHaveLength(2);
  });
});

describe('positionsIn', () => {
  it('lists distinct positions in baseball order', () => {
    expect(positionsIn([...players, p('X', 'x', ['ZZ', 'C'])])).toEqual([
      'P',
      'C',
      '2B',
      'SS',
      'ZZ',
    ]);
  });
});

describe('filterPlayers by owner', () => {
  const owners = new Map([
    ['Anna Andersson', { id: 't1', shortName: 'HAW' }],
    ['Greta Grön', { id: 't2', shortName: 'FAL' }],
  ]);
  const names = (owner: string) =>
    filterPlayers(players, { ...all, owner }, owners).map((x) => x.name);

  it('filters free agents, owned players or one team', () => {
    expect(names('free')).toEqual(['Dana Öhman']);
    expect(names('owned')).toEqual(['Anna Andersson', 'Greta Grön']);
    expect(names('t2')).toEqual(['Greta Grön']);
    expect(names('')).toHaveLength(3);
  });

  it('ignores the owner filter when teams are not known', () => {
    expect(filterPlayers(players, { ...all, owner: 'free' })).toHaveLength(3);
  });
});

describe('sortPlayers', () => {
  const list = [
    { ...p('Örjan Ek', 'fik', ['SS']), jersey: 7 },
    { ...p('Anna Andersson', 'exe', ['P', 'SS']), jersey: 12 },
    { ...p('Bo Berg', 'exe', []), jersey: null },
    { ...p('Ärla Al', 'fik', ['C']), jersey: 3 },
  ];
  const clubNames = new Map([
    ['exe', 'EXE'],
    ['fik', 'FIK'],
  ]);
  const owners = new Map([
    ['Bo Berg', { id: 't2', shortName: 'FAL' }],
    ['Örjan Ek', { id: 't1', shortName: 'HAW' }],
  ]);
  const points = {
    'Örjan Ek': { batting: -1, pitching: 12, games: 3 },
    'Ärla Al': { batting: 9, pitching: 0, games: 2 },
  };
  const sorted = (key: Parameters<typeof sortPlayers>[1]['key'], dir: 'asc' | 'desc' = 'asc') =>
    sortPlayers(list, { key, dir }, { clubNames, owners, points }).map((x) => x.name);

  it('sorts names with Swedish letters after Z, both ways', () => {
    expect(sorted('name')).toEqual(['Anna Andersson', 'Bo Berg', 'Ärla Al', 'Örjan Ek']);
    expect(sorted('name', 'desc')).toEqual(['Örjan Ek', 'Ärla Al', 'Bo Berg', 'Anna Andersson']);
  });

  it('sorts jerseys as numbers, with no jersey last both ways', () => {
    expect(sorted('jersey')).toEqual(['Ärla Al', 'Örjan Ek', 'Anna Andersson', 'Bo Berg']);
    expect(sorted('jersey', 'desc')).toEqual(['Anna Andersson', 'Örjan Ek', 'Ärla Al', 'Bo Berg']);
  });

  it('sorts clubs by short name, then by name', () => {
    expect(sorted('club')).toEqual(['Anna Andersson', 'Bo Berg', 'Ärla Al', 'Örjan Ek']);
  });

  it('sorts positions in baseball order by the first position', () => {
    expect(sorted('positions')).toEqual(['Anna Andersson', 'Ärla Al', 'Örjan Ek', 'Bo Berg']);
  });

  it('sorts by season points, with players who have not played last', () => {
    expect(sorted('batting', 'desc').slice(0, 2)).toEqual(['Ärla Al', 'Örjan Ek']);
    expect(sorted('batting').slice(0, 2)).toEqual(['Örjan Ek', 'Ärla Al']);
    // 11 and 9 in total; the two who have not played are last both ways.
    expect(sorted('total', 'desc')).toEqual(['Örjan Ek', 'Ärla Al', 'Anna Andersson', 'Bo Berg']);
    expect(sorted('total')).toEqual(['Ärla Al', 'Örjan Ek', 'Anna Andersson', 'Bo Berg']);
    expect(sorted('pitching', 'desc').slice(0, 2)).toEqual(['Örjan Ek', 'Ärla Al']);
    expect(sorted('games', 'desc')).toEqual(['Örjan Ek', 'Ärla Al', 'Anna Andersson', 'Bo Berg']);
  });

  it('sorts by fantasy team, with free agents last', () => {
    expect(sorted('team')).toEqual(['Bo Berg', 'Örjan Ek', 'Anna Andersson', 'Ärla Al']);
    expect(sorted('team', 'desc')).toEqual(['Örjan Ek', 'Bo Berg', 'Anna Andersson', 'Ärla Al']);
  });
});
