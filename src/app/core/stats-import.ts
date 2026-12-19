import { t } from '../i18n/strings';
import { Player } from '../models/player';
import { StatLine } from '../models/stats';
import { csvLines, detectDelimiter, splitCsvLine } from './csv';

/**
 * Pure helpers for entering one game's stats. A CSV (docs/stats-csv.md) is read into the
 * same rows as the form uses, and `checkStatRows` checks them however they were entered.
 * No Firebase here, so it is easy to unit test.
 */

const KEY_COLUMNS = ['player_id'] as const;
/** Allowed so people can read the file, but never used to find the player. */
const INFO_COLUMNS = ['first_name', 'last_name', 'team_code'] as const;
export const STAT_COLUMNS = [
  'AB',
  'H',
  '2B',
  '3B',
  'HR',
  'R',
  'RBI',
  'BB',
  'HBP',
  'SB',
  'CS',
  'SO',
  'GDP',
  'IP',
  'K',
  'ER',
  'HA',
  'BBA',
  'HB',
  'W',
  'L',
  'SV',
] as const;
export type StatColumn = (typeof STAT_COLUMNS)[number];

export const STATS_CSV_COLUMNS: readonly string[] = [
  ...KEY_COLUMNS,
  ...INFO_COLUMNS,
  ...STAT_COLUMNS,
];

/** One player's row as entered: the text per column, missing or '' = 0. */
export interface StatRow {
  playerId: string;
  values: Partial<Record<StatColumn, string>>;
}

export interface StatsFileIssue {
  /** 1-based line number in the file. */
  line: number;
  message: string;
}

export interface StatsFile {
  rows: StatRow[];
  /** The file can't be used until these are fixed. */
  errors: StatsFileIssue[];
  warnings: StatsFileIssue[];
}

export interface StatRowIssue {
  playerId: string;
  message: string;
}

export interface CheckedStats {
  /** The stats of every row without errors. */
  lines: StatLine[];
  /** Must be fixed before saving. */
  errors: StatRowIssue[];
  /** Worth a look, but fine to save. */
  warnings: StatRowIssue[];
}

/** Innings such as `5`, `5.1` or `5,2` (⅓ and ⅔) as outs; null if invalid. */
export function inningsToOuts(text: string): number | null {
  const match = /^(\d{1,2})(?:[.,]([012]))?$/.exec(text);
  return match ? Number(match[1]) * 3 + Number(match[2] ?? 0) : null;
}

/** 16 outs = `5.1` innings. */
export function outsToInnings(outs: number): string {
  return outs % 3 ? `${Math.floor(outs / 3)}.${outs % 3}` : String(outs / 3);
}

/** Reads a CSV into rows: finds the columns and the players. Values are checked later. */
export function readStatsCsv(text: string, players: Player[]): StatsFile {
  const result: StatsFile = { rows: [], errors: [], warnings: [] };
  const lines = csvLines(text);
  const headerIndex = lines.findIndex((l) => l.trim() !== '');
  if (headerIndex < 0) {
    result.errors.push({ line: 1, message: t('import.empty') });
    return result;
  }

  const headerLine = headerIndex + 1;
  const delimiter = detectDelimiter(lines[headerIndex]);
  const header = splitCsvLine(lines[headerIndex], delimiter).map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name.toLowerCase());
  const known = new Set(STATS_CSV_COLUMNS.map((c) => c.toLowerCase()));
  // A misspelled column would otherwise count as 0 for everyone.
  const unknown = header.filter((h) => h && !known.has(h));
  const repeated = header.filter((h, i) => h && header.indexOf(h) !== i);
  const missingKeys = KEY_COLUMNS.filter((c) => col(c) < 0);
  const missingStats = STAT_COLUMNS.filter((c) => col(c) < 0);
  for (const [key, columns] of [
    ['import.missingColumns', missingKeys],
    ['import.unknownColumns', unknown],
    ['import.repeatedColumns', repeated],
  ] as const) {
    if (columns.length) {
      result.errors.push({
        line: headerLine,
        message: t(key, { columns: columns.join(', ') }),
      });
    }
  }
  if (result.errors.length) return result;
  if (missingStats.length) {
    result.warnings.push({
      line: headerLine,
      message: t('import.stats.noColumn', { columns: missingStats.join(', ') }),
    });
  }

  const names = new Map(players.map((p) => [p.id, p.name]));
  const seen = new Map<string, number>();
  for (let i = headerIndex + 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i], delimiter).map((c) => c.trim());
    if (cells.every((c) => c === '')) continue;
    const line = i + 1;
    // E.g. `5,1` innings in a comma separated file: every value after it would be shifted.
    // Counts empty cells too, as the last columns are often empty.
    if (cells.length > header.length) {
      result.errors.push({
        line,
        message: t('import.stats.tooManyValues'),
      });
      continue;
    }
    const cell = (name: string) => cells[col(name)] ?? '';
    const playerId = cell('player_id');
    if (!playerId) {
      result.errors.push({ line, message: t('import.stats.required') });
      continue;
    }
    const name = names.get(playerId);
    const firstLine = seen.get(playerId);
    if (name === undefined) {
      result.errors.push({
        line,
        message: t('import.stats.unknownPlayer', { id: playerId }),
      });
    } else if (firstLine !== undefined) {
      result.errors.push({ line, message: t('import.duplicateLine', { name, line: firstLine }) });
    } else {
      seen.set(playerId, line);
      result.rows.push({
        playerId,
        values: Object.fromEntries(STAT_COLUMNS.map((c) => [c, cell(c)])),
      });
    }
  }
  if (!result.rows.length && !result.errors.length) {
    result.errors.push({ line: headerLine, message: t('import.stats.noPlayers') });
  }
  return result;
}

/** Checks the rows of one game, from a CSV or the form. `clubIds` are the game's clubs. */
export function checkStatRows(rows: StatRow[], players: Player[], clubIds: string[]): CheckedStats {
  const result: CheckedStats = { lines: [], errors: [], warnings: [] };
  const byId = new Map(players.map((p) => [p.id, p]));
  /** Who has the game's win, loss or save. */
  const decisions: { W?: string; L?: string; SV?: string } = {};

  for (const { playerId, values } of rows) {
    const problems: string[] = [];
    const player = byId.get(playerId);
    const name = player?.name ?? playerId;
    const text = (column: StatColumn) => (values[column] ?? '').trim();
    const warn = (message: string) => result.warnings.push({ playerId, message });
    if (player && !player.active) warn(t('import.stats.inactive'));
    if (player && !clubIds.includes(player.clubId)) warn(t('import.stats.otherClub'));

    const count = (column: StatColumn): number => {
      const value = text(column);
      if (value === '') return 0;
      if (/^\d{1,3}$/.test(value)) return Number(value);
      problems.push(t('import.stats.notNumber', { column, value }));
      return 0;
    };
    const hits = count('H');
    const double = count('2B');
    const triple = count('3B');
    const homeRun = count('HR');
    const atBat = count('AB');
    // Only compare numbers that could be read.
    if (!problems.length) {
      if (double + triple + homeRun > hits) {
        problems.push(t('import.stats.tooManyExtraBase'));
      }
      if (hits > atBat) problems.push(t('import.stats.hitsOverAtBats'));
    }

    const innings = text('IP');
    const out = innings === '' ? 0 : inningsToOuts(innings);
    if (out === null) {
      problems.push(t('import.stats.innings', { value: innings }));
    }

    const decision = (column: 'W' | 'L' | 'SV'): number => {
      const value = count(column);
      if (!value) return 0;
      if (value > 1) problems.push(t('import.stats.oneOrZero', { column }));
      else if (decisions[column] !== undefined) {
        problems.push(t('import.stats.taken', { name: decisions[column], column }));
      } else decisions[column] = name;
      return value;
    };

    const line: StatLine = {
      playerId,
      batting: {
        atBat,
        single: hits - double - triple - homeRun,
        double,
        triple,
        homeRun,
        run: count('R'),
        rbi: count('RBI'),
        walk: count('BB'),
        hitByPitch: count('HBP'),
        stolenBase: count('SB'),
        caughtStealing: count('CS'),
        strikeout: count('SO'),
        groundedIntoDoublePlay: count('GDP'),
      },
      pitching: {
        out: out ?? 0,
        strikeout: count('K'),
        earnedRun: count('ER'),
        hitAllowed: count('HA'),
        walkIssued: count('BBA'),
        hitBatter: count('HB'),
        win: decision('W'),
        loss: decision('L'),
        save: decision('SV'),
      },
    };
    if (line.pitching.win && line.pitching.loss) {
      problems.push(t('import.stats.winAndLoss'));
    }
    if (problems.length) {
      result.errors.push(...problems.map((message) => ({ playerId, message })));
    } else {
      result.lines.push(line);
    }
  }
  return result;
}

/** The form row of saved stats; zeros are left empty, so the table is easy to read. */
export function toStatRow({ playerId, batting: b, pitching: p }: StatLine): StatRow {
  const numbers: Record<Exclude<StatColumn, 'IP'>, number> = {
    AB: b.atBat,
    H: b.single + b.double + b.triple + b.homeRun,
    '2B': b.double,
    '3B': b.triple,
    HR: b.homeRun,
    R: b.run,
    RBI: b.rbi,
    BB: b.walk,
    HBP: b.hitByPitch,
    SB: b.stolenBase,
    CS: b.caughtStealing,
    SO: b.strikeout,
    GDP: b.groundedIntoDoublePlay,
    K: p.strikeout,
    ER: p.earnedRun,
    HA: p.hitAllowed,
    BBA: p.walkIssued,
    HB: p.hitBatter,
    W: p.win,
    L: p.loss,
    SV: p.save,
  };
  const values: StatRow['values'] = { IP: p.out ? outsToInnings(p.out) : '' };
  for (const [column, n] of Object.entries(numbers)) {
    values[column as StatColumn] = n ? String(n) : '';
  }
  return { playerId, values };
}

const PITCHING_START = STAT_COLUMNS.indexOf('IP');
/** Shown also when 0, if there are other stats of the same kind. */
const ALWAYS: StatColumn[] = ['AB', 'H', 'IP', 'K', 'ER'];

/** A stat line as text, e.g. `AB 4 · H 2 · HR 1`; '' = no stats of that kind. */
export function statSummary(line: StatLine, part: 'batting' | 'pitching'): string {
  const { values } = toStatRow(line);
  const columns =
    part === 'batting' ? STAT_COLUMNS.slice(0, PITCHING_START) : STAT_COLUMNS.slice(PITCHING_START);
  if (!columns.some((c) => values[c])) return '';
  return columns
    .filter((c) => values[c] || ALWAYS.includes(c))
    .map((c) => `${c} ${values[c] || 0}`)
    .join(' · ');
}
