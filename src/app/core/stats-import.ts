import { Club } from '../models/club';
import { Player } from '../models/player';
import { StatLine } from '../models/stats';
import { csvLines, detectDelimiter, splitCsvLine } from './csv';
import { slugify } from './slug';

/**
 * Pure parser for a stats CSV: one file per game, one row per player. The format is
 * documented in docs/stats-csv.md. No Firebase here, so it is easy to unit test.
 */

const KEY_COLUMNS = ['clubShort', 'name'] as const;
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
type StatColumn = (typeof STAT_COLUMNS)[number];

export const STATS_CSV_COLUMNS: readonly string[] = [...KEY_COLUMNS, ...STAT_COLUMNS];

export interface StatsIssue {
  /** 1-based line number in the file. */
  line: number;
  message: string;
}

export interface ParsedStats {
  /** Rows without errors. */
  lines: StatLine[];
  /** Must be fixed before the file can be saved. */
  errors: StatsIssue[];
  /** Worth a look, but fine to save. */
  warnings: StatsIssue[];
}

/** Innings such as `5`, `5.1` or `5,2` (⅓ and ⅔) as outs; null if invalid. */
export function inningsToOuts(text: string): number | null {
  const match = /^(\d{1,2})(?:[.,]([012]))?$/.exec(text);
  return match ? Number(match[1]) * 3 + Number(match[2] ?? 0) : null;
}

export function parseStatsCsv(
  text: string,
  pool: { clubs: Club[]; players: Player[] },
): ParsedStats {
  const result: ParsedStats = { lines: [], errors: [], warnings: [] };
  const lines = csvLines(text);
  const headerIndex = lines.findIndex((l) => l.trim() !== '');
  if (headerIndex < 0) {
    result.errors.push({ line: 1, message: 'The file is empty.' });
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
  for (const [label, columns] of [
    ['Missing', missingKeys],
    ['Unknown', unknown],
    ['Repeated', repeated],
  ] as const) {
    if (columns.length) {
      result.errors.push({
        line: headerLine,
        message: `${label} column(s): ${columns.join(', ')}.`,
      });
    }
  }
  if (result.errors.length) return result;
  if (missingStats.length) {
    result.warnings.push({
      line: headerLine,
      message: `No column for ${missingStats.join(', ')}: counted as 0.`,
    });
  }

  const players = new Map(pool.players.map((p) => [p.id, p]));
  const seen = new Map<string, number>();
  const clubs = new Set<string>();
  /** The line that has the game's win, loss or save. */
  const decisions: { W?: number; L?: number; SV?: number } = {};

  for (let i = headerIndex + 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i], delimiter).map((c) => c.trim());
    if (cells.every((c) => c === '')) continue;
    const line = i + 1;
    const problems: string[] = [];
    const cell = (name: string) => (col(name) >= 0 ? (cells[col(name)] ?? '') : '');

    // E.g. `5,1` innings in a comma separated file: every value after it would be shifted.
    // Counts empty cells too, as the last columns are often empty.
    if (cells.length > header.length) {
      result.errors.push({
        line,
        message: 'More values than columns. Write innings as 5.1, not 5,1, in this file.',
      });
      continue;
    }

    const name = cell('name').replace(/\s+/g, ' ');
    const clubShort = cell('clubShort');
    if (!name || !clubShort) {
      result.errors.push({ line, message: 'clubShort and name are required.' });
      continue;
    }
    const clubId = slugify(clubShort);
    const playerId = `${clubId}-${slugify(name)}`;
    const player = players.get(playerId);
    if (!player) {
      problems.push(`${name} (${clubShort}) is not in the player list.`);
    } else if (!player.active) {
      result.warnings.push({ line, message: `${name} is inactive in the player list.` });
    }
    const firstLine = seen.get(playerId);
    if (firstLine !== undefined) problems.push(`${name} is already on line ${firstLine}.`);
    else seen.set(playerId, line);
    clubs.add(clubId);

    const count = (column: StatColumn): number => {
      const value = cell(column);
      if (value === '') return 0;
      if (/^\d{1,3}$/.test(value)) return Number(value);
      problems.push(`${column} "${value}" is not a whole number from 0.`);
      return 0;
    };
    const before = problems.length;
    const hits = count('H');
    const double = count('2B');
    const triple = count('3B');
    const homeRun = count('HR');
    const atBat = count('AB');
    // Only compare numbers that could be read.
    if (problems.length === before) {
      if (double + triple + homeRun > hits) {
        problems.push('2B + 3B + HR is more than H (H includes all hits).');
      }
      if (hits > atBat && col('AB') >= 0) problems.push('H is more than AB.');
    }

    const innings = cell('IP');
    const out = innings === '' ? 0 : inningsToOuts(innings);
    if (out === null) {
      problems.push(`IP "${innings}" is not valid. Use 5, 5.1 (5⅓) or 5.2 (5⅔).`);
    }

    const decision = (column: 'W' | 'L' | 'SV'): number => {
      const value = count(column);
      if (!value) return 0;
      if (value > 1) problems.push(`${column} can only be 0 or 1.`);
      else if (decisions[column] !== undefined) {
        problems.push(`${column} is already on line ${decisions[column]}: only one per game.`);
      } else decisions[column] = line;
      return value;
    };

    const stats: StatLine = {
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
    if (stats.pitching.win && stats.pitching.loss) {
      problems.push('A pitcher cannot have both W and L.');
    }
    if (problems.length) {
      result.errors.push(...problems.map((message) => ({ line, message })));
    } else {
      result.lines.push(stats);
    }
  }

  if (!seen.size && !result.errors.length) {
    result.errors.push({ line: headerLine, message: 'The file has no players.' });
  }
  if (clubs.size > 2) {
    result.warnings.push({
      line: headerLine,
      message: `${clubs.size} clubs in the file, but a game has 2. Use one file per game.`,
    });
  }
  return result;
}
