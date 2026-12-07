import { Player } from '../models/player';
import { diffImport, mergeImport, parsePlayerCsv, splitCsvLine } from './player-import';

const csv = `club,clubShort,name,jersey,positions
Exempelby Eagles,EXE,Anna Andersson,12,P/SS
Exempelby Eagles,EXE,Björn Berg,,c
Fiktiva Falcons,FIK,Greta Grön,15,SS`;

describe('splitCsvLine', () => {
  it('handles quotes, escaped quotes and delimiters inside quotes', () => {
    expect(splitCsvLine('a,"b, c","say ""hi""",')).toEqual(['a', 'b, c', 'say "hi"', '']);
    expect(splitCsvLine('a;b', ';')).toEqual(['a', 'b']);
  });
});

describe('parsePlayerCsv', () => {
  it('parses clubs and players with stable ids', () => {
    const r = parsePlayerCsv(csv);
    expect(r.errors).toEqual([]);
    expect(r.clubs).toEqual([
      { id: 'exe', name: 'Exempelby Eagles', shortName: 'EXE' },
      { id: 'fik', name: 'Fiktiva Falcons', shortName: 'FIK' },
    ]);
    expect(r.players[0]).toEqual({
      id: 'exe-anna-andersson',
      name: 'Anna Andersson',
      clubId: 'exe',
      positions: ['P', 'SS'],
      jersey: 12,
      active: true,
    });
    expect(r.players[1]).toMatchObject({ id: 'exe-bjorn-berg', jersey: null, positions: ['C'] });
  });

  it('accepts semicolons, a BOM, CRLF, any column order and blank lines', () => {
    const r = parsePlayerCsv('﻿name;positions;clubShort;club\r\n\r\nAnna;P;EXE;Eagles\r\n');
    expect(r.errors).toEqual([]);
    expect(r.players).toEqual([
      { id: 'exe-anna', name: 'Anna', clubId: 'exe', positions: ['P'], jersey: null, active: true },
    ]);
  });

  it('reports missing columns', () => {
    expect(parsePlayerCsv('name,jersey\nAnna,1').errors[0].message).toContain('club, clubShort');
    expect(parsePlayerCsv('   ').errors[0].message).toContain('empty');
  });

  it('reports bad rows with line numbers and keeps the good ones', () => {
    const r = parsePlayerCsv(`club,clubShort,name,jersey
Eagles,EXE,Anna,12
Eagles,EXE,,3
Eagles,EXE,Björn,abc
Other name,EXE,Carl,4
Eagles,EXE,Anna,99`);
    expect(r.players.map((p) => p.name)).toEqual(['Anna']);
    expect(r.errors.map((e) => e.line)).toEqual([3, 4, 5, 6]);
  });
});

describe('diffImport and mergeImport', () => {
  const existing: Player[] = [
    {
      id: 'exe-anna-andersson',
      name: 'Anna Andersson',
      clubId: 'exe',
      positions: ['P', 'SS'],
      jersey: 12,
      active: true,
    },
    {
      id: 'exe-bjorn-berg',
      name: 'Björn Berg',
      clubId: 'exe',
      positions: ['C'],
      jersey: 7,
      active: true,
    },
    { id: 'exe-gone', name: 'Gone', clubId: 'exe', positions: [], jersey: null, active: true },
    { id: 'exe-old', name: 'Old', clubId: 'exe', positions: [], jersey: null, active: false },
  ];
  const clubs = [{ id: 'exe', name: 'Exempelby Eagles', shortName: 'EXE' }];

  it('sorts players into added, updated, unchanged and deactivated', () => {
    const d = diffImport(clubs, existing, parsePlayerCsv(csv));
    expect(d.added.map((p) => p.id)).toEqual(['fik-greta-gron']);
    expect(d.updated.map((p) => p.id)).toEqual(['exe-bjorn-berg']);
    expect(d.unchanged.map((p) => p.id)).toEqual(['exe-anna-andersson']);
    expect(d.deactivated).toEqual([{ ...existing[2], active: false }]);
    expect(d.clubsChanged.map((c) => c.id)).toEqual(['fik']);
  });

  it('re-importing the same file changes nothing', () => {
    const parsed = parsePlayerCsv(csv);
    const merged = mergeImport([], [], parsed);
    const d = diffImport(merged.clubs, merged.players, parsed);
    expect(d.added.length + d.updated.length + d.deactivated.length + d.clubsChanged.length).toBe(
      0,
    );
  });

  it('reactivates a returning player', () => {
    const d = diffImport(
      clubs,
      existing,
      parsePlayerCsv('club,clubShort,name\nExempelby Eagles,EXE,Old'),
    );
    expect(d.updated).toEqual([{ ...existing[3], active: true }]);
  });

  it('keeps missing players as inactive and sorts by name', () => {
    const m = mergeImport(clubs, existing, parsePlayerCsv(csv));
    expect(m.players.map((p) => [p.name, p.active])).toEqual([
      ['Anna Andersson', true],
      ['Björn Berg', true],
      ['Gone', false],
      ['Greta Grön', true],
      ['Old', false],
    ]);
    expect(m.clubs.map((c) => c.id)).toEqual(['exe', 'fik']);
  });
});
