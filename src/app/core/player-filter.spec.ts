import { Player } from '../models/player';
import { filterPlayers, positionsIn } from './player-filter';

const p = (name: string, clubId: string, positions: string[], active = true): Player => ({
  id: name,
  name,
  clubId,
  positions,
  jersey: null,
  active,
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
