import { readFileSync } from 'node:fs';
import { Player } from '../models/player';
import { parsePlayerCsv } from './player-import';
import { STATS_CSV_COLUMNS, inningsToOuts, parseStatsCsv } from './stats-import';

const player = (id: string, name: string, active = true): Player => ({
  id,
  name,
  clubId: id.split('-')[0],
  positions: [],
  jersey: null,
  active,
});
const pool = {
  clubs: [],
  players: [
    player('exe-anna-andersson', 'Anna Andersson'),
    player('exe-bjorn-berg', 'Björn Berg'),
    player('fik-greta-gron', 'Greta Grön', false),
  ],
};
const HEADER = STATS_CSV_COLUMNS.join(',');
const parse = (...rows: string[]) => parseStatsCsv([HEADER, ...rows].join('\n'), pool);
const messages = (...rows: string[]) => parse(...rows).errors.map((e) => e.message);

describe('inningsToOuts', () => {
  it('reads thirds of an inning, with a point or a comma', () => {
    expect(inningsToOuts('5')).toBe(15);
    expect(inningsToOuts('5.0')).toBe(15);
    expect(inningsToOuts('5.1')).toBe(16);
    expect(inningsToOuts('5,2')).toBe(17);
    for (const bad of ['5.3', '5.33', '-1', 'x', '.1']) expect(inningsToOuts(bad)).toBeNull();
  });
});

describe('parseStatsCsv', () => {
  it('reads a row and works out singles and outs', () => {
    const { lines, errors, warnings } = parse('EXE,Anna Andersson,5,4,1,0,1,2,3,1,1,0,6.1,7,2,1,0');
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(lines).toEqual([
      {
        playerId: 'exe-anna-andersson',
        batting: {
          atBat: 5,
          single: 2,
          double: 1,
          triple: 0,
          homeRun: 1,
          run: 2,
          rbi: 3,
          walk: 1,
          stolenBase: 1,
          strikeout: 0,
        },
        pitching: { out: 19, strikeout: 7, earnedRun: 2, win: 1, save: 0 },
      },
    ]);
  });

  it('counts empty and left-out values as 0', () => {
    const { lines, errors } = parse('EXE,Björn Berg', 'EXE,Anna Andersson,,,,,,,,,,,,,,,');
    expect(errors).toEqual([]);
    expect(lines.map((l) => l.playerId)).toEqual(['exe-bjorn-berg', 'exe-anna-andersson']);
    expect(lines[0].batting.single).toBe(0);
    expect(lines[0].pitching.out).toBe(0);
  });

  it('reads a Swedish Excel export: semicolons, decimal commas and columns in any order', () => {
    const { lines, errors } = parseStatsCsv(
      '\uFEFFname;clubshort;ip;k;ab;h;2b;3b;hr;r;rbi;bb;sb;so;er;w;sv\r\nAnna Andersson;EXE;5,1;4\r\n;;;\r\n',
      pool,
    );
    expect(errors).toEqual([]);
    expect(lines).toHaveLength(1);
    expect(lines[0].pitching).toMatchObject({ out: 16, strikeout: 4 });
  });

  it('rejects a decimal comma in a comma separated file, as it shifts the values', () => {
    expect(messages('EXE,Anna Andersson,0,0,0,0,0,0,0,0,0,0,5,1,7,2,1,0')[0]).toContain(
      'More values than columns',
    );
  });

  it('reports unknown and repeated players with their line', () => {
    const { lines, errors } = parse('EXE,Nobody', 'EXE,Anna Andersson', 'EXE,anna andersson');
    expect(errors).toEqual([
      { line: 2, message: 'Nobody (EXE) is not in the player list.' },
      { line: 4, message: 'anna andersson is already on line 3.' },
    ]);
    expect(lines).toHaveLength(1);
  });

  it('warns about inactive players but keeps them', () => {
    const { lines, errors, warnings } = parse('FIK,Greta Grön');
    expect(errors).toEqual([]);
    expect(lines).toHaveLength(1);
    expect(warnings).toEqual([{ line: 2, message: 'Greta Grön is inactive in the player list.' }]);
  });

  it('rejects numbers that cannot be right', () => {
    const row = (stats: string) => messages(`EXE,Anna Andersson,${stats}`);
    expect(row('-1')).toEqual(['AB "-1" is not a whole number from 0.']);
    expect(row('4,1.5')).toEqual(['H "1.5" is not a whole number from 0.']);
    expect(row('2,3')).toEqual(['H is more than AB.']);
    expect(row('4,1,1,0,1')).toEqual(['2B + 3B + HR is more than H (H includes all hits).']);
    expect(row('0,0,0,0,0,0,0,0,0,0,5.3')[0]).toContain('IP "5.3" is not valid');
    expect(row('0,0,0,0,0,0,0,0,0,0,9,0,0,2')).toEqual(['W can only be 0 or 1.']);
  });

  it('allows one win and one save per game', () => {
    const zeros = '0,0,0,0,0,0,0,0,0,0,1,0,0';
    expect(messages(`EXE,Anna Andersson,${zeros},1,0`, `EXE,Björn Berg,${zeros},0,1`)).toEqual([]);
    expect(messages(`EXE,Anna Andersson,${zeros},1,0`, `EXE,Björn Berg,${zeros},1,0`)).toEqual([
      'W is already on line 2: only one per game.',
    ]);
  });

  it('rejects wrong columns, and warns about missing stats', () => {
    const errors = (header: string) =>
      parseStatsCsv(`${header}\nEXE,Anna Andersson`, pool).errors.map((e) => e.message);
    expect(errors('club,name')).toEqual([
      'Missing column(s): clubShort.',
      'Unknown column(s): club.',
    ]);
    expect(errors('clubShort,name,HRs')).toEqual(['Unknown column(s): hrs.']);
    expect(errors('clubShort,name,H,H')).toEqual(['Repeated column(s): h.']);
    const { warnings } = parseStatsCsv('clubShort,name,AB,H\nEXE,Anna Andersson,3,1', pool);
    expect(warnings[0].message).toContain('No column for 2B');
  });

  it('rejects files without players', () => {
    expect(parseStatsCsv('', pool).errors).toHaveLength(1);
    expect(parse().errors).toHaveLength(1);
  });

  it('accepts the sample file together with the sample players', () => {
    const sample = (name: string) => readFileSync(`public/${name}`, 'utf8');
    const samplePool = parsePlayerCsv(sample('sample-players.csv'));
    const { lines, errors, warnings } = parseStatsCsv(sample('sample-stats.csv'), samplePool);
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(lines.length).toBeGreaterThan(3);
  });
});
