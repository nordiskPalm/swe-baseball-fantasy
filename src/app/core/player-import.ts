import { t } from '../i18n/strings';
import { Club } from '../models/club';
import { Player } from '../models/player';
import { csvLines, detectDelimiter, splitCsvLine } from './csv';

/**
 * Pure helpers for the admin player import: CSV parsing, and the diff against what is
 * already in Firestore. No Firebase here, so it is easy to unit test.
 *
 * The files come from stats.baseboll-softboll.se, and its ids are the document ids. Header
 * row required, columns in any order, comma or semicolon separated. Other columns are ignored.
 */

export const TEAM_COLUMNS = ['team_id', 'team_code', 'name', 'elitserien'] as const;
export const PLAYER_COLUMNS = [
  'player_id',
  'first_name',
  'last_name',
  'team_id',
  'team_code',
  'jersey_number',
  'positions',
  'bats',
  'throws',
  'source_url',
] as const;

const SITE = 'https://stats.baseboll-softboll.se/';

export interface ImportRowError {
  file: 'teams' | 'players';
  /** 1-based line number in the file. */
  line: number;
  message: string;
}

export interface ParsedImport {
  clubs: Club[];
  /** All imported players are active. */
  players: Player[];
  errors: ImportRowError[];
  /** Rows that were left out because of an error. */
  skipped: number;
  /** Players on rows with errors. They are in the file, so they are not set inactive. */
  skippedIds: string[];
  /** Some row has no readable player id, so we can't tell who is missing from the file. */
  unknownRows: boolean;
}

export interface ImportDiff {
  added: Player[];
  updated: Player[];
  unchanged: Player[];
  /** Currently active players that are missing from the file. They get `active: false`. */
  deactivated: Player[];
  /** Clubs that are new or whose name changed. */
  clubsChanged: Club[];
}

/** What an import changes. The last two are only needed for files with errors. */
export type ImportData = Pick<ParsedImport, 'clubs' | 'players'> &
  Partial<Pick<ParsedImport, 'skippedIds' | 'unknownRows'>>;

interface CsvRow<C extends string> {
  line: number;
  get: (column: C) => string;
}

/** The rows of a file, or the error that makes it unusable. */
function readRows<C extends string>(
  text: string,
  columns: readonly C[],
): { rows: CsvRow<C>[]; error?: { line: number; message: string } } {
  const lines = csvLines(text);
  const headerIndex = lines.findIndex((l) => l.trim() !== '');
  if (headerIndex < 0) return { rows: [], error: { line: 1, message: t('import.empty') } };

  const delimiter = detectDelimiter(lines[headerIndex]);
  const header = splitCsvLine(lines[headerIndex], delimiter).map((h) => h.trim().toLowerCase());
  const missing = columns.filter((c) => !header.includes(c));
  if (missing.length) {
    const message = t('import.missingColumns', { columns: missing.join(', ') });
    return { rows: [], error: { line: headerIndex + 1, message } };
  }

  const rows: CsvRow<C>[] = [];
  for (let i = headerIndex + 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i], delimiter).map((c) => c.trim().replace(/\s+/g, ' '));
    if (cells.every((c) => c === '')) continue;
    rows.push({ line: i + 1, get: (column) => cells[header.indexOf(column)] ?? '' });
  }
  return rows.length
    ? { rows }
    : { rows, error: { line: headerIndex + 1, message: t('import.noRows') } };
}

const isId = (text: string) => /^[1-9]\d*$/.test(text);

/**
 * Reads the teams and players files as one import. Either may be '' (not chosen): players can
 * also belong to clubs that are already in `existingClubs`.
 */
export function parseImport(
  teamsCsv: string,
  playersCsv: string,
  existingClubs: Club[],
): ParsedImport {
  const result: ParsedImport = {
    ...{ clubs: [], players: [], errors: [], skipped: 0, skippedIds: [], unknownRows: false },
  };
  if (teamsCsv.trim()) readTeams(teamsCsv, result);
  if (playersCsv.trim()) {
    const clubs = new Map([...existingClubs, ...result.clubs].map((c) => [c.id, c]));
    readPlayers(playersCsv, clubs, result);
  }
  return result;
}

function readTeams(text: string, result: ParsedImport): void {
  const { rows, error } = readRows(text, TEAM_COLUMNS);
  if (error) result.errors.push({ file: 'teams', ...error });

  const seen = new Map<string, number>();
  for (const { line, get } of rows) {
    const id = get('team_id');
    const shortName = get('team_code');
    const name = get('name');
    const problem = (): string | null => {
      if (!isId(id)) return t('import.badId', { column: 'team_id', value: id });
      const first = seen.get(id);
      if (first !== undefined) return t('import.duplicateLine', { name: id, line: first });
      seen.set(id, line);
      if (!shortName || !name) return t('import.required', { columns: 'team_code, name' });
      if (get('elitserien').toLowerCase() !== 'true') return t('import.teams.notElitserien');
      return null;
    };
    const message = problem();
    if (message) {
      result.errors.push({ file: 'teams', line, message });
      result.skipped++;
    } else {
      result.clubs.push({ id, name, shortName });
    }
  }
}

function readPlayers(text: string, clubs: Map<string, Club>, result: ParsedImport): void {
  const { rows, error } = readRows(text, PLAYER_COLUMNS);
  if (error) result.errors.push({ file: 'players', ...error });

  const seen = new Map<string, number>();
  for (const { line, get } of rows) {
    const id = get('player_id');
    const firstName = get('first_name');
    const lastName = get('last_name');
    const clubId = get('team_id');
    const code = get('team_code');
    const jersey = get('jersey_number');
    const bats = get('bats').toUpperCase();
    const throws = get('throws').toUpperCase();
    const sourceUrl = get('source_url');

    const problem = (): string | null => {
      if (!isId(id)) return t('import.badId', { column: 'player_id', value: id });
      const first = seen.get(id);
      if (first !== undefined) return t('import.duplicateLine', { name: id, line: first });
      seen.set(id, line);
      if (!firstName || !lastName) {
        return t('import.required', { columns: 'first_name, last_name' });
      }
      const club = clubs.get(clubId);
      if (!club) return t('import.players.unknownTeam', { id: clubId });
      if (club.shortName !== code) {
        return t('import.players.teamCode', { id: clubId, code: club.shortName, value: code });
      }
      if (!/^\d{0,3}$/.test(jersey)) return t('import.players.jersey', { value: jersey });
      if (!['R', 'L', 'S'].includes(bats)) {
        return t('import.players.side', { column: 'bats', value: bats, allowed: 'R, L, S' });
      }
      if (!['R', 'L'].includes(throws)) {
        return t('import.players.side', { column: 'throws', value: throws, allowed: 'R, L' });
      }
      // Also catches a link to someone else, e.g. when rows have been shifted.
      if (!sourceUrl.startsWith(SITE) || !sourceUrl.endsWith(`/teams/${clubId}/players/${id}`)) {
        return t('import.players.link', { value: sourceUrl });
      }
      return null;
    };
    const message = problem();
    if (message) {
      result.errors.push({ file: 'players', line, message });
      result.skipped++;
      if (isId(id)) result.skippedIds.push(id);
      else result.unknownRows = true;
      continue;
    }

    const positions = get('positions')
      .split('/')
      .map((p) => p.trim().toUpperCase())
      .filter(Boolean);
    result.players.push({
      ...{ id, name: `${firstName} ${lastName}`, firstName, lastName, clubId },
      positions: [...new Set(positions)],
      jersey: Number(jersey) || null, // The site shows #0 when the number is unknown.
      active: true,
      bats: bats as Player['bats'],
      throws: throws as Player['throws'],
      sourceUrl,
    });
  }
}

export function diffImport(
  existingClubs: Club[],
  existingPlayers: Player[],
  parsed: ImportData,
): ImportDiff {
  const oldPlayers = new Map(existingPlayers.map((p) => [p.id, p]));
  const oldClubs = new Map(existingClubs.map((c) => [c.id, c]));
  const inFile = new Set([...parsed.players.map((p) => p.id), ...(parsed.skippedIds ?? [])]);
  const diff: ImportDiff = {
    added: [],
    updated: [],
    unchanged: [],
    deactivated: [],
    clubsChanged: [],
  };

  for (const p of parsed.players) {
    const old = oldPlayers.get(p.id);
    if (!old) diff.added.push(p);
    else if (samePlayer(old, p)) diff.unchanged.push(p);
    else diff.updated.push(p);
  }
  // Without players (e.g. only a teams file) nobody is missing.
  if (parsed.players.length && !parsed.unknownRows) {
    diff.deactivated = existingPlayers
      .filter((p) => p.active && !inFile.has(p.id))
      .map((p) => ({ ...p, active: false }));
  }
  diff.clubsChanged = parsed.clubs.filter((c) => {
    const old = oldClubs.get(c.id);
    return !old || old.name !== c.name || old.shortName !== c.shortName;
  });
  return diff;
}

/** The full set after the import: old players not in the file are kept, but inactive. */
export function mergeImport(
  existingClubs: Club[],
  existingPlayers: Player[],
  parsed: ImportData,
): { clubs: Club[]; players: Player[] } {
  const diff = diffImport(existingClubs, existingPlayers, parsed);
  const clubs = new Map([...existingClubs, ...diff.clubsChanged].map((c) => [c.id, c]));
  const players = new Map(
    [...existingPlayers, ...diff.added, ...diff.updated, ...diff.deactivated].map((p) => [p.id, p]),
  );
  return {
    clubs: [...clubs.values()].sort((a, b) => a.name.localeCompare(b.name, 'sv')),
    players: [...players.values()].sort((a, b) => a.name.localeCompare(b.name, 'sv')),
  };
}

function samePlayer(a: Player, b: Player): boolean {
  return (
    a.firstName === b.firstName &&
    a.lastName === b.lastName &&
    a.name === b.name &&
    a.clubId === b.clubId &&
    a.jersey === b.jersey &&
    a.active === b.active &&
    a.bats === b.bats &&
    a.throws === b.throws &&
    a.sourceUrl === b.sourceUrl &&
    a.positions.join('/') === b.positions.join('/')
  );
}
