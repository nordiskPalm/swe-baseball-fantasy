import { readFileSync } from 'node:fs';
import { Player } from '../models/player';
import { parseImport } from './player-import';
import {
  STATS_CSV_COLUMNS,
  StatRow,
  checkStatRows,
  inningsToOuts,
  outsToInnings,
  readStatsCsv,
  toStatRow,
} from './stats-import';

const ANNA = '101';
const BJORN = '102';
const GRETA = '201';

const player = (id: string, name: string, active = true): Player => ({
  id,
  name,
  clubId: id[0] === '1' ? '901' : '902',
  positions: [],
  jersey: null,
  active,
  ...{ firstName: 'A', lastName: 'B', bats: 'R', throws: 'R', sourceUrl: '' },
});
const players = [
  player(ANNA, 'Anna Andersson'),
  player(BJORN, 'Björn Berg'),
  player(GRETA, 'Greta Grön', false),
];

/** Everything Anna can have in a game. */
const full: StatRow['values'] = {
  ...{ AB: '5', H: '4', '2B': '1', '3B': '', HR: '1', R: '2', RBI: '3', BB: '1', HBP: '2' },
  ...{ SB: '1', CS: '3', SO: '', GDP: '1', IP: '6.1', K: '7', ER: '2', HA: '5', BBA: '4' },
  ...{ HB: '6', W: '1', L: '', SV: '' },
};

describe('innings', () => {
  it('reads thirds of an inning, with a point or a comma', () => {
    expect(inningsToOuts('5')).toBe(15);
    expect(inningsToOuts('5.0')).toBe(15);
    expect(inningsToOuts('5.1')).toBe(16);
    expect(inningsToOuts('5,2')).toBe(17);
    for (const bad of ['5.3', '5.33', '-1', 'x', '.1']) expect(inningsToOuts(bad)).toBeNull();
    expect([15, 16, 17, 2].map(outsToInnings)).toEqual(['5', '5.1', '5.2', '0.2']);
  });
});

describe('readStatsCsv', () => {
  const HEADER = STATS_CSV_COLUMNS.join(',');
  const row = (id: string, stats: Record<string, string> = {}) =>
    STATS_CSV_COLUMNS.map((c) => ({ player_id: id, ...stats })[c] ?? '').join(',');
  const read = (...rows: string[]) => readStatsCsv([HEADER, ...rows].join('\n'), players);

  it('reads rows with their player', () => {
    expect(read(row(ANNA, full))).toEqual({
      rows: [{ playerId: ANNA, values: full }],
      errors: [],
      warnings: [],
    });
    expect(read(BJORN).rows[0].playerId).toBe(BJORN);
  });

  it('reads a Swedish Excel export: semicolons, decimal commas and columns in any order', () => {
    const { rows, errors } = readStatsCsv(
      '\uFEFFip;Player_ID;k;ab\r\n5,1;101;4\r\n;;;\r\n',
      players,
    );
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0].values).toMatchObject({ IP: '5,1', K: '4', AB: '' });
  });

  it('rejects a decimal comma in a comma separated file, as it shifts the values', () => {
    expect(read(row(ANNA, { IP: '5,1', K: '7' })).errors[0].message).toContain(
      'More values than columns',
    );
  });

  it('reports unknown and repeated players with their line', () => {
    const { rows, errors } = read('999', ANNA, `${ANNA},Someone,Else`, ',Anna,Andersson');
    expect(errors).toEqual([
      { line: 2, message: 'Player 999 is not in the player list.' },
      { line: 4, message: 'Anna Andersson is already on line 3.' },
      { line: 5, message: 'player_id is required.' },
    ]);
    expect(rows).toHaveLength(1);
  });

  it('rejects wrong columns, and warns about missing stats', () => {
    const errors = (header: string) =>
      readStatsCsv(`${header}\n101`, players).errors.map((e) => e.message);
    expect(errors('clubShort,first_name')).toEqual([
      'Missing column(s): player_id.',
      'Unknown column(s): clubshort.',
    ]);
    expect(errors('player_id,HRs')).toEqual(['Unknown column(s): hrs.']);
    expect(errors('player_id,H,H')).toEqual(['Repeated column(s): h.']);
    const { warnings } = readStatsCsv('player_id,AB,H\n101,3,1', players);
    expect(warnings[0].message).toContain('No column for 2B');
  });

  it('rejects files without players', () => {
    expect(readStatsCsv('', players).errors).toHaveLength(1);
    expect(read().errors).toHaveLength(1);
  });

  it('accepts the sample file together with the sample players', () => {
    const sample = (name: string) => readFileSync(`public/${name}`, 'utf8');
    const samplePlayers = parseImport(
      sample('sample-teams.csv'),
      sample('sample-players.csv'),
      [],
    ).players;
    const { rows, errors, warnings } = readStatsCsv(sample('sample-stats.csv'), samplePlayers);
    expect([errors, warnings]).toEqual([[], []]);
    const checked = checkStatRows(rows, samplePlayers, ['901', '902']);
    expect([checked.errors, checked.warnings]).toEqual([[], []]);
    expect(checked.lines.length).toBeGreaterThan(3);
  });
});

describe('checkStatRows', () => {
  const check = (...rows: [string, StatRow['values']][]) =>
    checkStatRows(
      rows.map(([playerId, values]) => ({ playerId, values })),
      players,
      ['901', '903'],
    );
  const messages = (...rows: [string, StatRow['values']][]) =>
    check(...rows).errors.map((e) => e.message);

  it('works out singles and outs, and back again for editing', () => {
    const { lines, errors, warnings } = check([ANNA, full]);
    expect([errors, warnings]).toEqual([[], []]);
    expect(lines).toEqual([
      {
        playerId: ANNA,
        batting: {
          atBat: 5,
          single: 2,
          double: 1,
          triple: 0,
          homeRun: 1,
          run: 2,
          rbi: 3,
          walk: 1,
          hitByPitch: 2,
          stolenBase: 1,
          caughtStealing: 3,
          strikeout: 0,
          groundedIntoDoublePlay: 1,
        },
        pitching: {
          out: 19,
          strikeout: 7,
          earnedRun: 2,
          hitAllowed: 5,
          walkIssued: 4,
          hitBatter: 6,
          win: 1,
          loss: 0,
          save: 0,
        },
      },
    ]);
    expect(toStatRow(lines[0])).toEqual({ playerId: ANNA, values: full });
  });

  it('counts empty values as 0', () => {
    const { lines, errors } = check([BJORN, {}]);
    expect(errors).toEqual([]);
    expect(lines[0].batting.single).toBe(0);
    expect(lines[0].pitching.out).toBe(0);
  });

  it('warns about inactive players and other clubs, but keeps them', () => {
    const { lines, errors, warnings } = check([GRETA, {}]);
    expect(errors).toEqual([]);
    expect(lines).toHaveLength(1);
    expect(warnings.map((w) => w.message)).toEqual([
      'Inactive in the player list.',
      'Not from one of the clubs in this game.',
    ]);
  });

  it('rejects numbers that cannot be right', () => {
    const one = (values: StatRow['values']) => messages([ANNA, values]);
    expect(one({ AB: '-1' })).toEqual(['AB "-1" is not a whole number from 0.']);
    expect(one({ AB: '4', H: '1.5' })).toEqual(['H "1.5" is not a whole number from 0.']);
    expect(one({ AB: '2', H: '3' })).toEqual(['H is more than AB.']);
    expect(one({ H: '1' })).toEqual(['H is more than AB.']);
    expect(one({ AB: '4', H: '1', '2B': '1', HR: '1' })).toEqual([
      '2B + 3B + HR is more than H (H includes all hits).',
    ]);
    expect(one({ IP: '5.3' })[0]).toContain('IP "5.3" is not valid');
    expect(one({ W: '2' })).toEqual(['W can only be 0 or 1.']);
    expect(one({ W: '1', L: '1' })).toEqual(['A pitcher cannot have both W and L.']);
  });

  it('allows one win, one loss and one save per game', () => {
    expect(messages([ANNA, { W: '1' }], [BJORN, { SV: '1' }])).toEqual([]);
    expect(messages([ANNA, { W: '1' }], [BJORN, { L: '1' }])).toEqual([]);
    for (const column of ['W', 'L', 'SV']) {
      expect(messages([ANNA, { [column]: '1' }], [BJORN, { [column]: '1' }])).toEqual([
        `Anna Andersson already has the ${column}: only one per game.`,
      ]);
    }
  });
});
