import { DEFAULT_SETTINGS, LeagueSettings } from '../models/league';
import { parseRosterLock, parseTransferPhase, parseTransferRound } from './season';

/** The league the single-league data moves into. */
export const DEFAULT_LEAGUE_ID = 'default';
export const DEFAULT_LEAGUE_NAME = 'Pilot league';

/** What the migration reads from the legacy (single-league) collections. */
export interface LegacyData {
  /** `config/season`, or null. `openingDay` is kept as the Firestore value it is. */
  season: Record<string, unknown> | null;
  /** `config/reservations`, or null. */
  reservations: Record<string, unknown> | null;
  teams: { id: string; data: Record<string, unknown> }[];
  teamCodes: { id: string; data: Record<string, unknown> }[];
  ownership: { id: string; data: Record<string, unknown> }[];
}

/** One doc to write: path segments and data. `createdAt: SERVER_TIME` means "now". */
export interface MigrationWrite {
  path: string[];
  data: Record<string, unknown>;
}

export const SERVER_TIME = '__serverTimestamp__';

export interface MigrationPlan {
  leagueId: string;
  season: number;
  settings: LeagueSettings;
  /** The league and its join code: written first, in one batch. */
  first: MigrationWrite[];
  /** Everything else, in any order. */
  rest: MigrationWrite[];
  counts: { teams: number; teamCodes: number; ownership: number; users: number };
}

/**
 * Builds the writes that move today's data into one league (`leagues/default`):
 * the league with its join code, its teams (with `joinCode`), short names, ownership,
 * the pre-window turn, the opening day in `seasons/{year}` and each owner's
 * `users/{uid}.leagueIds`. Re-running gives the same docs, so it is safe to repeat.
 */
export function planMigration(
  legacy: LegacyData,
  me: string,
  name: string,
  joinCode: string,
  now = new Date(),
): MigrationPlan {
  const s = legacy.season ?? {};
  const season =
    typeof s['season'] === 'number' && Number.isInteger(s['season'])
      ? (s['season'] as number)
      : (yearOf(s['openingDay']) ?? now.getFullYear());
  const settings: LeagueSettings = {
    rosterLock: parseRosterLock(s['rosterLock']),
    transferPhase: parseTransferPhase(s['transferPhase']),
    transferRound: parseTransferRound(s['transferRound']),
    maxTeams: Math.min(30, Math.max(DEFAULT_SETTINGS.maxTeams, legacy.teams.length)),
  };
  const id = DEFAULT_LEAGUE_ID;
  const first: MigrationWrite[] = [
    {
      path: ['leagues', id],
      data: {
        name,
        season,
        ownerUid: me,
        adminUids: [me],
        joinCode,
        teamCount: legacy.teams.length,
        createdAt: SERVER_TIME,
        settings,
      },
    },
    { path: ['leagueCodes', joinCode], data: { leagueId: id, name } },
  ];
  const rest: MigrationWrite[] = [
    ...legacy.teams.map((t) => ({
      path: ['leagues', id, 'teams', t.id],
      data: { ...t.data, joinCode },
    })),
    ...legacy.teamCodes.map((c) => ({ path: ['leagues', id, 'teamCodes', c.id], data: c.data })),
    ...legacy.ownership.map((o) => ({ path: ['leagues', id, 'ownership', o.id], data: o.data })),
  ];
  if (legacy.reservations) {
    rest.push({ path: ['leagues', id, 'meta', 'reservations'], data: legacy.reservations });
  }
  if (s['openingDay'] != null) {
    rest.push({ path: ['seasons', String(season)], data: { openingDay: s['openingDay'] } });
  }
  const users = [...new Set([me, ...legacy.teams.map((t) => t.id)])];
  rest.push(...users.map((uid) => ({ path: ['users', uid], data: { leagueIds: [id] } })));
  return {
    leagueId: id,
    season,
    settings,
    first,
    rest,
    counts: {
      teams: legacy.teams.length,
      teamCodes: legacy.teamCodes.length,
      ownership: legacy.ownership.length,
      users: users.length,
    },
  };
}

/** The year of a Firestore Timestamp (or anything with `toDate()`), else null. */
function yearOf(value: unknown): number | null {
  const date = (value as { toDate?: () => Date } | null)?.toDate?.();
  return date instanceof Date ? date.getFullYear() : null;
}
