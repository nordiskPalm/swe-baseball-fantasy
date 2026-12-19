import { Club } from '../models/club';
import { Player } from '../models/player';
import { PLAYER_COLUMNS, diffImport, mergeImport, parseImport } from './player-import';

const TEAMS = `team_id,team_code,name,elitserien
901,EXE,Exempelby Eagles,true
902,FIK,Fiktiva Falcons,true`;
const clubs: Club[] = [
  { id: '901', name: 'Exempelby Eagles', shortName: 'EXE' },
  { id: '902', name: 'Fiktiva Falcons', shortName: 'FIK' },
];

const link = (id: string, team = '901') =>
  `https://stats.baseboll-softboll.se/en/events/x/teams/${team}/players/${id}`;
const cells = (id: string, change: Record<string, string> = {}) => {
  const all: Record<string, string> = {
    ...{ player_id: id, first_name: 'Anna', last_name: 'Johnson', team_id: '901' },
    ...{ team_code: 'EXE', jersey_number: '12', positions: 'P/SS', bats: 'R', throws: 'R' },
    ...{ source_url: link(id, change['team_id']), ...change },
  };
  return PLAYER_COLUMNS.map((c) => all[c]).join(',');
};
const file = (...rows: string[]) => [PLAYER_COLUMNS.join(','), ...rows].join('\n');
const parse = (...rows: string[]) => parseImport('', file(...rows), clubs);
const player = (id: string, change: Partial<Player> = {}): Player => ({
  ...{ id, name: 'Anna Johnson', firstName: 'Anna', lastName: 'Johnson', clubId: '901' },
  ...{ positions: ['P', 'SS'], jersey: 12, active: true, bats: 'R', throws: 'R' },
  sourceUrl: link(id),
  ...change,
});

describe('parseImport', () => {
  it('reads teams and players, with the ids of the stats site', () => {
    const r = parseImport(TEAMS, file(cells('101')), []);
    expect(r).toEqual({
      ...{ clubs, players: [player('101')], errors: [], skipped: 0 },
      ...{ skippedIds: [], unknownRows: false },
    });
  });

  it('keeps players with the same name apart, and names as they are written', () => {
    const name = { first_name: 'Åke', last_name: 'Sahlin Söderlund' };
    const r = parse(cells('101'), cells('102'), cells('103', name));
    expect(r.players.map((p) => p.id)).toEqual(['101', '102', '103']);
    expect(r.players[2]).toMatchObject({
      ...{ firstName: 'Åke', lastName: 'Sahlin Söderlund', name: 'Åke Sahlin Söderlund' },
    });
  });

  it('has no jersey for an empty number or the placeholder 0', () => {
    const r = parse(cells('101', { jersey_number: '' }), cells('102', { jersey_number: '0' }));
    expect(r.players.map((p) => p.jersey)).toEqual([null, null]);
  });

  it('accepts a BOM, CRLF, semicolons, blank lines and other columns, but not birth years', () => {
    const header = `\uFEFF${PLAYER_COLUMNS.join(';')};birth_year`;
    const row = `${cells('101').replaceAll(',', ';')};2001`;
    const r = parseImport('', `${header}\r\n\r\n${row}\r\n`, clubs);
    expect(r.errors).toEqual([]);
    expect(r.players).toEqual([player('101')]);
  });

  it('reports files that cannot be used', () => {
    const messages = (teams: string, players: string) =>
      parseImport(teams, players, clubs).errors.map((e) => `${e.file}: ${e.message}`);
    expect(messages('team_id,name\n1,A', '')).toEqual([
      'teams: Missing column(s): team_code, elitserien.',
    ]);
    expect(messages('', 'name\nAnna')[0]).toContain('players: Missing column(s): player_id');
    expect(messages('', file())).toEqual(['players: The file has no rows.']);
  });

  it('skips bad rows, with their line and reason', () => {
    const r = parse(
      cells('101'),
      cells('x2'),
      cells('101'),
      cells('103', { last_name: '' }),
      cells('104', { team_id: '999' }),
      cells('105', { team_code: 'FIK' }),
      cells('106', { jersey_number: 'abc' }),
      cells('107', { bats: 'X' }),
      cells('108', { throws: 'S' }),
      cells('109', { source_url: link('110') }),
    );
    expect(r.players.map((p) => p.id)).toEqual(['101']);
    expect(r.skipped).toBe(9);
    expect(r.errors.map((e) => [e.line, e.message])).toEqual([
      [3, 'player_id "x2" is not a valid ID.'],
      [4, '101 is already on line 2.'],
      [5, 'first_name, last_name are required.'],
      [6, 'Team 999 is unknown. Add the teams file.'],
      [7, 'Team 901 has the code EXE, not "FIK".'],
      [8, 'Jersey "abc" is not a number.'],
      [9, 'bats "X" must be one of R, L, S.'],
      [10, 'throws "S" must be one of R, L.'],
      [11, `The link "${link('110')}" is not to this player on the stats site.`],
    ]);
  });

  it('skips teams that are not in Elitserien, and their players', () => {
    const teams = `${TEAMS}\n903,VAL,Exhibition,false`;
    const r = parseImport(teams, file(cells('101', { team_id: '903', team_code: 'VAL' })), []);
    expect(r.clubs).toEqual(clubs);
    expect(r.players).toEqual([]);
    expect(r.errors.map((e) => [e.file, e.line])).toEqual([
      ['teams', 4],
      ['players', 2],
    ]);
  });
});

describe('diffImport and mergeImport', () => {
  const existing = [
    player('101'),
    player('102', { jersey: 7 }),
    player('103', { name: 'Gone' }),
    player('104', { name: 'Old', active: false }),
  ];
  const ids = (list: { id: string }[]) => list.map((x) => x.id);

  it('sorts players into added, updated, unchanged and deactivated', () => {
    const d = diffImport(clubs.slice(0, 1), existing, {
      ...parse(cells('101'), cells('102'), cells('105')),
      clubs,
    });
    expect([d.added, d.updated, d.unchanged].map(ids)).toEqual([['105'], ['102'], ['101']]);
    expect(d.deactivated).toEqual([{ ...existing[2], active: false }]);
    expect(ids(d.clubsChanged)).toEqual(['902']);
  });

  it('updates a player who changes club or name, instead of adding a new one', () => {
    const moved = { team_id: '902', team_code: 'FIK', last_name: 'Berg' };
    const d = diffImport(clubs, existing, parse(cells('101', moved)));
    expect(d.added).toEqual([]);
    expect(d.updated).toMatchObject([{ id: '101', clubId: '902', name: 'Anna Berg' }]);
  });

  it('re-importing the same file changes nothing', () => {
    const parsed = parseImport(TEAMS, file(cells('101'), cells('102')), []);
    const merged = mergeImport([], [], parsed);
    const d = diffImport(merged.clubs, merged.players, parsed);
    expect([d.added, d.updated, d.deactivated, d.clubsChanged]).toEqual([[], [], [], []]);
    expect(d.unchanged).toHaveLength(2);
  });

  it('reactivates a returning player', () => {
    const d = diffImport(clubs, existing, parse(cells('104')));
    expect(d.updated).toEqual([player('104')]);
  });

  it('does not deactivate players on rows with errors', () => {
    const bad = cells('103', { jersey_number: 'x' });
    expect(ids(diffImport(clubs, existing, parse(cells('101'), bad)).deactivated)).toEqual(['102']);
    // Nobody at all when a row can't be tied to a player.
    expect(diffImport(clubs, existing, parse(cells('101'), cells('1O3'))).deactivated).toEqual([]);
  });

  it('deactivates nobody without players, e.g. with only a teams file', () => {
    expect(diffImport([], existing, parseImport(TEAMS, '', [])).deactivated).toEqual([]);
  });

  it('keeps missing players as inactive and sorts by name', () => {
    const m = mergeImport(clubs, existing, parse(cells('101')));
    expect(m.players.map((p) => [p.id, p.active])).toEqual([
      ['101', true],
      ['102', false],
      ['103', false],
      ['104', false],
    ]);
    expect(m.clubs).toEqual(clubs);
  });
});
