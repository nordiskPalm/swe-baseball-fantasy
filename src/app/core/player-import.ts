import { Club } from '../models/club';
import { Player } from '../models/player';
import { slugify } from './slug';

/**
 * Pure helpers for the admin player import: CSV parsing, and the diff against what is
 * already in Firestore. No Firebase here, so it is easy to unit test.
 *
 * CSV columns (header row required, any order, comma or semicolon separated):
 *   club, clubShort, name, jersey, positions
 * `positions` is slash-separated, e.g. `P/SS`. `jersey` may be empty.
 */

export const CSV_COLUMNS = ['club', 'clubShort', 'name', 'jersey', 'positions'] as const;
const REQUIRED: readonly string[] = ['club', 'clubShort', 'name'];

export interface ImportRowError {
  /** 1-based line number in the file. */
  line: number;
  message: string;
}

export interface ParsedImport {
  clubs: Club[];
  /** All imported players are active. */
  players: Player[];
  errors: ImportRowError[];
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

export function parsePlayerCsv(text: string): ParsedImport {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const errors: ImportRowError[] = [];
  const headerIndex = lines.findIndex((l) => l.trim() !== '');
  if (headerIndex < 0) {
    return { clubs: [], players: [], errors: [{ line: 1, message: 'The file is empty.' }] };
  }

  const delimiter = detectDelimiter(lines[headerIndex]);
  const header = splitCsvLine(lines[headerIndex], delimiter).map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name.toLowerCase());
  const missing = REQUIRED.filter((c) => col(c) < 0);
  if (missing.length) {
    return {
      clubs: [],
      players: [],
      errors: [{ line: headerIndex + 1, message: `Missing column(s): ${missing.join(', ')}.` }],
    };
  }

  const clubs = new Map<string, Club>();
  const players = new Map<string, { player: Player; line: number }>();

  for (let i = headerIndex + 1; i < lines.length; i++) {
    if (lines[i].trim() === '') continue;
    const line = i + 1;
    const cells = splitCsvLine(lines[i], delimiter);
    const get = (name: string) => (col(name) >= 0 ? (cells[col(name)] ?? '').trim() : '');

    const clubName = get('club');
    const clubShort = get('clubShort');
    const name = get('name').replace(/\s+/g, ' ');
    const jerseyText = get('jersey');

    if (!clubName || !clubShort || !name) {
      errors.push({ line, message: 'club, clubShort and name are required.' });
      continue;
    }
    const clubId = slugify(clubShort);
    const nameSlug = slugify(name);
    if (!clubId || !nameSlug) {
      errors.push({ line, message: 'Club short name and player name need letters or digits.' });
      continue;
    }

    let jersey: number | null = null;
    if (jerseyText) {
      if (!/^\d{1,3}$/.test(jerseyText)) {
        errors.push({ line, message: `Jersey "${jerseyText}" is not a number.` });
        continue;
      }
      jersey = Number(jerseyText);
    }

    const existingClub = clubs.get(clubId);
    if (existingClub && existingClub.name !== clubName) {
      errors.push({
        line,
        message: `Club "${clubShort}" is already named "${existingClub.name}" in this file.`,
      });
      continue;
    }
    clubs.set(clubId, { id: clubId, name: clubName, shortName: clubShort });

    const id = `${clubId}-${nameSlug}`;
    const duplicate = players.get(id);
    if (duplicate) {
      errors.push({ line, message: `${name} is already on line ${duplicate.line}.` });
      continue;
    }

    const positions = [
      ...new Set(
        get('positions')
          .split(/[/,|]/)
          .map((p) => p.trim().toUpperCase())
          .filter(Boolean),
      ),
    ];
    players.set(id, { player: { id, name, clubId, positions, jersey, active: true }, line });
  }

  return {
    clubs: [...clubs.values()],
    players: [...players.values()].map((p) => p.player),
    errors,
  };
}

export function diffImport(
  existingClubs: Club[],
  existingPlayers: Player[],
  parsed: Pick<ParsedImport, 'clubs' | 'players'>,
): ImportDiff {
  const oldPlayers = new Map(existingPlayers.map((p) => [p.id, p]));
  const oldClubs = new Map(existingClubs.map((c) => [c.id, c]));
  const incomingIds = new Set(parsed.players.map((p) => p.id));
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
  diff.deactivated = existingPlayers
    .filter((p) => p.active && !incomingIds.has(p.id))
    .map((p) => ({ ...p, active: false }));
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
  parsed: Pick<ParsedImport, 'clubs' | 'players'>,
): { clubs: Club[]; players: Player[] } {
  const clubs = new Map(existingClubs.map((c) => [c.id, c]));
  parsed.clubs.forEach((c) => clubs.set(c.id, c));
  const players = new Map(existingPlayers.map((p) => [p.id, { ...p, active: false }]));
  parsed.players.forEach((p) => players.set(p.id, p));
  return {
    clubs: [...clubs.values()].sort((a, b) => a.name.localeCompare(b.name, 'sv')),
    players: [...players.values()].sort((a, b) => a.name.localeCompare(b.name, 'sv')),
  };
}

function samePlayer(a: Player, b: Player): boolean {
  return (
    a.name === b.name &&
    a.clubId === b.clubId &&
    a.jersey === b.jersey &&
    a.active === b.active &&
    a.positions.join('/') === b.positions.join('/')
  );
}

function detectDelimiter(headerLine: string): string {
  // Swedish Excel exports CSV with semicolons.
  return (headerLine.match(/;/g)?.length ?? 0) > (headerLine.match(/,/g)?.length ?? 0) ? ';' : ',';
}

/** Splits one CSV line, honouring double-quoted cells with "" escapes. */
export function splitCsvLine(line: string, delimiter = ','): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      cells.push(cell);
      cell = '';
    } else {
      cell += ch;
    }
  }
  cells.push(cell);
  return cells;
}
