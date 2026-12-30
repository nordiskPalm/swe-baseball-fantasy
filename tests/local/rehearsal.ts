import '@angular/compiler';
import {
  Injector,
  signal,
  ɵChangeDetectionScheduler as ChangeDetectionScheduler,
  ɵINJECTOR_SCOPE as INJECTOR_SCOPE,
} from '@angular/core';
import { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import * as firestore from 'firebase/firestore';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AccessError, AccessService } from '../../src/app/core/access.service';
import { AuthService } from '../../src/app/core/auth.service';
import { FantasyTeamService, TeamSaveError } from '../../src/app/core/fantasy-team.service';
import { FirestoreLoader } from '../../src/app/core/firebase';
import { GamesService } from '../../src/app/core/games.service';
import { LeagueService } from '../../src/app/core/league.service';
import { PlatformService } from '../../src/app/core/platform.service';
import { parseImport } from '../../src/app/core/player-import';
import { PlayerPoolService } from '../../src/app/core/player-pool.service';
import { PointsService } from '../../src/app/core/points.service';
import { PublishService } from '../../src/app/core/publish.service';
import {
  Slots,
  TeamWithId,
  currentRoster,
  ownedPlayers,
  slotsToRoster,
  swapPlayer,
  validateRoster,
  validateTransfers,
} from '../../src/app/core/roster';
import { checkStatRows, readStatsCsv } from '../../src/app/core/stats-import';
import { TransferService } from '../../src/app/core/transfer.service';
import { FREE_QUOTA, Usage, countUsage } from '../../src/app/core/usage';
import { RosterEntry } from '../../src/app/models/fantasy-team';
import { LOGO_IDS } from '../../src/app/core/team-logo';
import { MAX_TEAMS } from '../../src/app/models/league';
import { Player } from '../../src/app/models/player';
import { PlayerTotals, RoundPoints, RoundScores, Standings } from '../../src/app/models/scores';
import { DEFAULT_SCORING, Scoring } from '../../src/app/models/scoring';
import { startEnv } from '../rules/app';

// Rehearsal of a season the size of the pilot (`npm run rehearse`): made-up people and stats,
// but the app's own services, the real SDK and the real security rules. The points are also
// calculated here, separately from the app, and compared after every step. At the end it
// shows how much of the free quota each page and action uses (see docs/multi-league.md).

const SEASON = new Date().getFullYear() + 1;
/** Players per club, as in the 2026 player file: 149 in all. */
const CLUB_SIZES = [33, 32, 31, 30, 23];
const TEAMS = MAX_TEAMS;
/** Free agents the teams want in the transfer window: the last one is left for the window. */
const WANTED = 5;
const ROUNDS = 12;
const GAMES_PER_ROUND = 4;
/** The first round after the transfer window. */
const TRANSFER_ROUND = 7;
const DAY = 86_400_000;
const SITE = 'https://stats.baseboll-softboll.se/en';

// ---- People and their browsers ----

let env: RulesTestEnvironment;

/** One visit by one person: the app's services with empty caches, and what they used. */
class Browser {
  readonly usage = new Usage();
  /** Requests for a league's data: the rules look up the member's team, 1 more read each. */
  leagueRequests = 0;
  private readonly injector: Injector;

  constructor(readonly uid: string) {
    const db = env.authenticatedContext(uid).firestore() as unknown as firestore.Firestore;
    const counted = countUsage(firestore, this.usage);
    const note = (ref: unknown) => {
      if (String((ref as { path?: string }).path).startsWith('leagues/')) this.leagueRequests++;
    };
    const watched =
      <A extends unknown[], R>(call: (...args: A) => R) =>
      (...args: A): R => {
        note(args[0]);
        return call(...args);
      };
    const sdk = {
      ...counted,
      getDoc: watched(counted.getDoc as (...args: unknown[]) => unknown),
      getDocs: watched(counted.getDocs as (...args: unknown[]) => unknown),
      onSnapshot: watched(counted.onSnapshot as (...args: unknown[]) => unknown),
    };
    this.injector = Injector.create({
      providers: [
        { provide: INJECTOR_SCOPE, useValue: 'root' },
        // Effects only react to someone else logging in, which never happens here.
        {
          provide: ChangeDetectionScheduler,
          useValue: { notify: () => undefined, runningTick: false },
        },
        { provide: Usage, useValue: this.usage },
        { provide: FirestoreLoader, useValue: { load: async () => ({ db, sdk }) } },
        {
          provide: AuthService,
          useValue: { user: signal({ uid }), isAdmin: signal(uid === PLATFORM) },
        },
      ],
    });
  }

  get<T>(service: abstract new (...args: never[]) => T): T {
    return this.injector.get(service as never) as T;
  }

  /** What the app does when it starts: the admin flag, then "my leagues". */
  async start(): Promise<this> {
    const { db, sdk } = await this.get(FirestoreLoader).load();
    await sdk.getDoc(sdk.doc(db, 'admins', this.uid));
    await this.get(LeagueService).ensureMyLeagues(this.uid);
    return this;
  }

  /** Starts the app in the league. */
  async inLeague(): Promise<this> {
    await this.start();
    expect(await this.get(LeagueService).open(leagueId)).not.toBeNull();
    return this;
  }
}

const PLATFORM = 'platform-admin';
const owners = Array.from({ length: TEAMS }, (_, i) => `owner-${i + 1}`);
/** The league admin also has a team. */
const BOSS = owners[0];
/** Has access to the app, but the league is full. */
const EXTRA = 'one-too-many';
const visit = (uid: string) => new Browser(uid).inLeague();

// ---- Reading the result, and the same points calculated here ----

const read = async <T>(path: string): Promise<T> => {
  let data: unknown;
  await env.withSecurityRulesDisabled(async (ctx) => {
    data = (await ctx.firestore().doc(path).get()).data();
  });
  return data as T;
};
/** Every doc with points in it, to compare before and after. */
const allPoints = async () => {
  const docs: Record<string, unknown> = {};
  await env.withSecurityRulesDisabled(async (ctx) => {
    for (const path of ['roundPoints', 'playerTotals', `leagues/${leagueId}/roundScores`]) {
      for (const d of (await ctx.firestore().collection(path).get()).docs) {
        docs[`${path}/${d.id}`] = d.data();
      }
    }
    for (const d of (await ctx.firestore().collection(`leagues/${leagueId}/teams`).get()).docs) {
      docs[`teams/${d.id}`] = d.get('seasonPoints');
    }
  });
  docs['standings'] = await read(`leagues/${leagueId}/meta/standings`);
  return docs;
};

type Row = Record<string, number | string>;
interface PlayedGame {
  id: string;
  round: number;
  clubs: [string, string];
  /** Player id → the values in the CSV. */
  rows: Map<string, Row>;
}
let scoring: Scoring = { ...DEFAULT_SCORING, gamesCapPerRound: null };
const played: PlayedGame[] = [];
/** What each team should be scored with, kept here and never read from the app. */
const rosters = new Map<string, { v1: RosterEntry[]; v2: RosterEntry[] | null }>();
const published = new Set<number>();

const num = (row: Row, column: string) => Number(row[column] ?? 0);
const hitting = (r: Row, { batting: s }: Scoring) => {
  const extra = num(r, '2B') + num(r, '3B') + num(r, 'HR');
  return (
    (num(r, 'H') - extra) * s.single +
    num(r, '2B') * s.double +
    num(r, '3B') * s.triple +
    num(r, 'HR') * s.homeRun +
    num(r, 'R') * s.run +
    num(r, 'RBI') * s.rbi +
    num(r, 'BB') * s.walk +
    num(r, 'HBP') * s.hitByPitch +
    num(r, 'SB') * s.stolenBase +
    num(r, 'CS') * s.caughtStealing +
    num(r, 'SO') * s.strikeout +
    num(r, 'GDP') * s.groundedIntoDoublePlay
  );
};
const pitching = (r: Row, { pitching: s }: Scoring) => {
  const [innings, rest = 0] = String(r['IP'] ?? 0)
    .split('.')
    .map(Number);
  return (
    (innings * 3 + rest) * s.out +
    num(r, 'K') * s.strikeout +
    num(r, 'W') * s.win +
    num(r, 'SV') * s.save +
    num(r, 'L') * s.loss +
    num(r, 'ER') * s.earnedRun +
    num(r, 'HA') * s.hitAllowed +
    num(r, 'BBA') * s.walkIssued +
    num(r, 'HB') * s.hitBatter
  );
};
/** A player's points and games in one round. */
const inRound = (playerId: string, round: number) => {
  const rows = played.filter((g) => g.round === round).flatMap((g) => g.rows.get(playerId) ?? []);
  const sum = (points: (r: Row, s: Scoring) => number) =>
    rows.reduce((total, r) => total + points(r, scoring), 0);
  return { batting: sum(hitting), pitching: sum(pitching), games: rows.length };
};

/** Compares everything Publish has written with the points calculated here. */
async function checkPoints(): Promise<void> {
  const rounds = [...published].sort((a, b) => a - b);
  const totals = await read<PlayerTotals>(`playerTotals/${SEASON}`);
  expect(totals.rounds).toEqual(rounds);
  const teams = new Map(owners.map((uid) => [uid, { points: 0, games: 0 }]));
  const season = new Map(players.map((p) => [p.id, { batting: 0, pitching: 0, games: 0 }]));

  for (const round of rounds) {
    const points = await read<RoundPoints>(`roundPoints/${SEASON}-${round}`);
    const scores = await read<RoundScores>(`leagues/${leagueId}/roundScores/${SEASON}-${round}`);
    for (const { id } of players) {
      const expected = inRound(id, round);
      if (!expected.games) expect(points.players[id]).toBeUndefined();
      else {
        for (const key of ['batting', 'pitching', 'games'] as const) {
          expect(points.players[id][key], `${id} in round ${round}: ${key}`).toBeCloseTo(
            expected[key],
            6,
          );
          season.get(id)![key] += expected[key];
        }
      }
    }
    expect(Object.keys(scores.teams)).toHaveLength(TEAMS);
    for (const [uid, sum] of teams) {
      const { v1, v2 } = rosters.get(uid)!;
      const roster = round >= TRANSFER_ROUND && v2 ? v2 : v1;
      const score = scores.teams[uid];
      const expected = roster.map(({ playerId, role }) => {
        const p = inRound(playerId, round);
        return { playerId, role, points: role === 'P' ? p.pitching : p.batting, games: p.games };
      });
      expect(
        score.roster.map((e) => ({ ...e, points: round6(e.points) })),
        `${uid} in round ${round}`,
      ).toEqual(expected.map((e) => ({ ...e, points: round6(e.points) })));
      const total = expected.reduce((all, e) => all + e.points, 0);
      expect(score.points).toBeCloseTo(total, 6);
      sum.points += total;
      sum.games += expected.reduce((all, e) => all + e.games, 0);
    }
  }

  for (const [id, expected] of season) {
    if (!expected.games) continue;
    for (const key of ['batting', 'pitching', 'games'] as const) {
      expect(totals.players[id][key], `${id} in the season: ${key}`).toBeCloseTo(expected[key], 6);
    }
  }
  const { teams: table } = await read<Standings>(`leagues/${leagueId}/meta/standings`);
  expect(table).toHaveLength(TEAMS);
  for (const [i, row] of table.entries()) {
    const expected = teams.get(row.id)!;
    expect(row.points, `${row.name} in the table`).toBeCloseTo(expected.points, 6);
    expect(row.games).toBe(expected.games);
    if (i) expect(row.points).toBeLessThanOrEqual(table[i - 1].points);
    const better = [...teams.values()].filter((t) => round6(t.points) > round6(expected.points));
    expect(row.rank).toBe(better.length + 1);
    const team = await read<{ seasonPoints: number }>(`leagues/${leagueId}/teams/${row.id}`);
    expect(team.seasonPoints).toBeCloseTo(expected.points, 6);
  }
}
const round6 = (n: number) => Math.round(n * 1e6) / 1e6 || 0;

// ---- Made-up stats: different every game, the same every time the script runs ----

let seed = 2027;
/** A whole number from 0 to n - 1. */
const random = (n: number): number => {
  seed = (seed * 48271) % 2147483647;
  return seed % n;
};

/** One club's rows in a game: 10 hitters and 3 pitchers, one of whom also hits. */
function clubRows(clubId: string, won: boolean): Map<string, Row> {
  const club = players.filter((p) => p.clubId === clubId && p.active);
  const start = random(club.length);
  const lineup = Array.from({ length: 12 }, (_, i) => club[(start + i * 2) % club.length]);
  const rows = new Map<string, Row>();
  for (const player of lineup.slice(0, 10)) {
    const [double, triple, homeRun] = [random(3) ? 0 : 1, random(12) ? 0 : 1, random(8) ? 0 : 1];
    const hits = double + triple + homeRun + random(2);
    rows.set(player.id, {
      ...{ AB: hits + random(4), H: hits, '2B': double, '3B': triple, HR: homeRun },
      ...{ R: random(3), RBI: random(4), BB: random(3), HBP: random(6) ? 0 : 1, SB: random(2) },
      ...{ CS: random(7) ? 0 : 1, SO: random(3), GDP: random(9) ? 0 : 1 },
    });
  }
  for (const [i, player] of lineup.slice(9).entries()) {
    rows.set(player.id, {
      ...rows.get(player.id),
      ...{ IP: ['4.2', '3', '1.1'][i], K: random(8), ER: random(4), HA: random(7) },
      ...{ BBA: random(5), HB: random(2) },
      ...{ W: +(won && i === 0), L: +(!won && i === 0), SV: +(won && i === 2) },
    });
  }
  return rows;
}

const STAT_COLUMNS = 'AB H 2B 3B HR R RBI BB HBP SB CS SO GDP IP K ER HA BBA HB W L SV'.split(' ');
const statsCsv = (rows: Map<string, Row>) =>
  [
    ['player_id', ...STAT_COLUMNS].join(','),
    ...[...rows].map(([id, row]) => [id, ...STAT_COLUMNS.map((c) => row[c] ?? '')].join(',')),
  ].join('\n');

/** Enters a game's stats as the admin does: from a CSV, checked before it is saved. */
async function enterStats(admin: Browser, game: PlayedGame): Promise<void> {
  const file = readStatsCsv(statsCsv(game.rows), players);
  expect([file.errors, file.warnings]).toEqual([[], []]);
  const checked = checkStatRows(file.rows, players, game.clubs);
  expect([checked.errors, checked.warnings]).toEqual([[], []]);
  await admin.get(GamesService).saveStats(game.id, checked.lines);
}

// ---- Usage ----

interface Used {
  reads: number;
  writes: number;
  deletes: number;
  /** Reads by the security rules, for reads in a league. */
  rules: number;
}
const usage: [string, Used][] = [];

/** Runs something in a browser and notes what it used. Usage by its start isn't counted. */
async function measure<T>(name: string, browser: Browser, work: () => Promise<T>): Promise<T> {
  const before = browser.usage.counts();
  const requests = browser.leagueRequests;
  const result = await work();
  const after = browser.usage.counts();
  usage.push([
    name,
    {
      reads: after.reads - before.reads,
      writes: after.writes - before.writes,
      deletes: after.deletes - before.deletes,
      rules: browser.leagueRequests - requests,
    },
  ]);
  return result;
}
const used = (name: string) => usage.find(([n]) => n === name)![1];

// ---- The season ----

let admin: Browser;
let leagueId = '';
let joinCode = '';
let players: Player[] = [];
const byId = () => new Map(players.map((p) => [p.id, p]));
const addedGames: PlayedGame[] = [];

beforeAll(async () => {
  // Saves that should be refused are part of the rehearsal.
  firestore.setLogLevel('silent');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  env = await startEnv('rehearsal');
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc(`admins/${PLATFORM}`).set({});
  });
  admin = new Browser(PLATFORM);
});
afterAll(() => env.cleanup());

/** Publishes a round and checks every point. */
async function publish(round: number): Promise<void> {
  const work = () => admin.get(PublishService).publishRound(`${SEASON}-${round}`);
  const first = round === ROUNDS && !published.has(round);
  const result = await (first ? measure('Publishing the last round', admin, work) : work());
  expect(result.leagues).toEqual([{ name: 'Pilotligan', scored: { teams: TEAMS, incomplete: 0 } }]);
  expect(result.withoutStats).toBe(0);
  published.add(round);
  await checkPoints();
}

/** Moves opening day, since the script can't wait for it. */
const setOpeningDay = (openingDay: number) =>
  admin.get(PlatformService).saveSeason({ year: SEASON, openingDay });

describe('before the season', () => {
  it('imports the clubs and players', async () => {
    const teams = CLUB_SIZES.map((_, c) => `${801 + c},K${'ABCDE'[c]}X,Påhittad klubb ${c + 1}`);
    const rows = CLUB_SIZES.flatMap((size, c) =>
      Array.from({ length: size }, (_, i) =>
        [
          ...[70001 + c * 100 + i, `Förnamn${i + 1}`, `Efternamn${c + 1}`, 801 + c],
          ...[`K${'ABCDE'[c]}X`, i % 2 ? i + 1 : '', ['P', 'OF', 'P/1B', 'SS', 'C'][i % 5]],
          ...['R', 'R', `${SITE}/teams/${801 + c}/players/${70001 + c * 100 + i}`],
        ].join(','),
      ),
    );
    const parsed = parseImport(
      ['team_id,team_code,name', ...teams].join('\n'),
      [
        'player_id,first_name,last_name,team_id,team_code,jersey_number,positions,bats,throws,source_url',
        ...rows,
      ].join('\n'),
      [],
    );
    expect(parsed.errors).toEqual([]);
    const pool = admin.get(PlayerPoolService);
    await measure('Import of the player files', admin, async () =>
      pool.applyImport(await pool.readCollections(), parsed),
    );
    players = (await new Browser(BOSS).get(PlayerPoolService).load()).players;
    expect(players).toHaveLength(CLUB_SIZES.reduce((a, b) => a + b));
    expect(players.every((p) => p.active)).toBe(true);
  });

  it('sets the season, the point values and an app code', async () => {
    await setOpeningDay(Date.now() + 30 * DAY);
    await admin.get(PlatformService).saveScoring(scoring);
    const code = await admin.get(AccessService).createCode('Piloten', TEAMS + 1);
    for (const uid of [...owners, EXTRA])
      await new Browser(uid).get(AccessService).redeem(code, uid, uid);
    // The code is used up.
    await expect(
      new Browser('late').get(AccessService).redeem(code, 'late', 'Sen'),
    ).rejects.toEqual(new AccessError('full'));
  });

  it('creates the league and lets everyone in', async () => {
    const boss = new Browser(BOSS);
    leagueId = await boss.get(LeagueService).create('Pilotligan', BOSS);
    await boss.get(LeagueService).open(leagueId);
    expect(boss.get(LeagueService).league()!.season).toBe(SEASON);
    await boss.get(LeagueService).updateSettings({ maxTeams: TEAMS });
    joinCode = boss.get(LeagueService).league()!.joinCode;
    for (const [i, uid] of owners.entries()) {
      const browser = new Browser(uid);
      const join = async () => {
        const found = await browser.get(LeagueService).lookupCode(joinCode);
        const teams = browser.get(FantasyTeamService);
        expect(await teams.hasTeam(found!.leagueId, uid)).toBe(false);
        expect((await teams.loadTakenLogos(found!.leagueId, uid)).size).toBe(i);
        await teams.join(found!.leagueId, joinCode, uid, {
          ...{ name: `Lag ${String(i + 1).padStart(2, '0')}`, slogan: '' },
          shortName: `L${String.fromCharCode(65 + (i % 26))}X`,
          logo: { id: LOGO_IDS[i], main: 'navy', secondary: 'white' },
        });
      };
      await (i ? join() : measure('Joining a league', browser, join));
    }
    await expect(
      new Browser(EXTRA).get(FantasyTeamService).join(leagueId, joinCode, EXTRA, {
        ...{ name: 'För sent', shortName: 'FSN', slogan: '' },
        logo: { id: 'owl', main: 'navy', secondary: 'white' },
      }),
    ).rejects.toEqual(new TeamSaveError('team.error.logoTaken'));
    expect((await read<{ teamCount: number }>(`leagues/${leagueId}`)).teamCount).toBe(TEAMS);
  });

  it('drafts every team at once', async () => {
    const boss = await visit(BOSS);
    const service = boss.get(FantasyTeamService);
    await measure('Draft: opening the board', boss, () =>
      Promise.all([service.loadAll(), boss.get(PlayerPoolService).load()]),
    );
    const teams = service.allTeams()!;
    const picks: Record<string, Slots> = Object.fromEntries(
      teams.map((team, t) => [
        team.id,
        Array.from({ length: 6 }, (_, i) => players[t + i * TEAMS].id),
      ]),
    );
    for (const team of teams) {
      const owned = ownedPlayers(teams, picks, team.id);
      expect(validateRoster(picks[team.id], byId(), owned)).toEqual([]);
      rosters.set(team.id, { v1: slotsToRoster(picks[team.id]), v2: null });
    }
    await measure('Draft: saving every team', boss, () =>
      service.setRosters(new Map([...rosters].map(([id, { v1 }]) => [id, v1]))),
    );
  });

  it('lets the owners choose roles until opening day', async () => {
    const withRoles = (uid: string) =>
      rosters.get(uid)!.v1.map((e, i) => ({ ...e, role: i < 2 ? ('P' as const) : ('B' as const) }));
    // The last owner forgets, and so does the league admin.
    const forgetful = owners[TEAMS - 1];
    for (const uid of owners.slice(1, -1)) {
      const browser = await visit(uid);
      await browser.get(FantasyTeamService).loadMine(uid);
      rosters.get(uid)!.v1 = withRoles(uid);
      await browser.get(FantasyTeamService).setRoles(uid, withRoles(uid));
    }
    // The league admin corrects the draft: two teams had each other's player.
    const draft = await visit(BOSS);
    const [a, b] = [BOSS, owners[1]].map((uid) => rosters.get(uid)!);
    const [outA, outB] = [a.v1[5], b.v1[5]];
    a.v1 = [...a.v1.slice(0, 5), { ...outA, playerId: outB.playerId }];
    b.v1 = [...b.v1.slice(0, 5), { ...outB, playerId: outA.playerId }];
    await draft.get(FantasyTeamService).setRosters(
      new Map([
        [BOSS, a.v1],
        [owners[1], b.v1],
      ]),
    );
    await setOpeningDay(Date.now() - DAY);

    const late = await visit(forgetful);
    await late.get(FantasyTeamService).loadMine(forgetful);
    await expect(
      late.get(FantasyTeamService).setRoles(forgetful, withRoles(forgetful)),
    ).rejects.toEqual(new TeamSaveError('team.roster.locked'));
    // Not only the page says no: so do the rules.
    const { db, sdk } = await late.get(FirestoreLoader).load();
    await expect(
      sdk.updateDoc(sdk.doc(db, 'leagues', leagueId, 'teams', forgetful), {
        rosterV1: withRoles(forgetful),
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
    // The league admin can still set roles that were never set, also their own.
    const boss = await visit(BOSS);
    for (const uid of [forgetful, BOSS]) {
      rosters.get(uid)!.v1 = withRoles(uid);
      await boss.get(FantasyTeamService).setRosters(new Map([[uid, withRoles(uid)]]));
    }
  });

  it('adds the schedule', async () => {
    const games = admin.get(GamesService);
    const clubs = CLUB_SIZES.map((_, c) => String(801 + c));
    for (let number = 1; number <= ROUNDS; number++) {
      const start = Date.UTC(SEASON, 4, 1 + number * 7, 11);
      const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
      await games.addRound({
        ...{ season: SEASON, number, startDate: day(start), endDate: day(start + 6 * DAY) },
      });
      // Two doubleheaders; one of the five clubs rests.
      const [a, b, c, d] = [1, 2, 3, 4].map((i) => clubs[(number + i) % clubs.length]);
      for (let i = 0; i < GAMES_PER_ROUND; i++) {
        const pair: [string, string] = i < 2 ? [a, d] : [b, c];
        const game = await games.addGame({
          ...{ season: SEASON, roundId: `${SEASON}-${number}`, startsAt: start + i * 10_800_000 },
          ...{ homeClubId: pair[0], awayClubId: pair[1] },
        });
        addedGames.push({ id: game.id, round: number, clubs: pair, rows: new Map() });
      }
    }
  });
});

/** The stats page, a game's stats and Publish, as the platform admin does each round. */
async function playRound(round: number): Promise<void> {
  for (const game of addedGames.filter((g) => g.round === round)) {
    const homeWon = random(2) === 0;
    game.rows = new Map([
      ...clubRows(game.clubs[0], homeWon),
      ...clubRows(game.clubs[1], !homeWon),
    ]);
    played.push(game);
    await enterStats(admin, game);
  }
  await publish(round);
}

describe('the first half', () => {
  it('scores every round', async () => {
    for (let round = 1; round < TRANSFER_ROUND; round++) await playRound(round);
  });

  it('gives the same points when a round is published again', async () => {
    const before = await allPoints();
    await publish(2);
    await publish(2);
    await publish(TRANSFER_ROUND - 1);
    expect(await allPoints()).toEqual(before);
  });

  it('corrects the stats of an earlier round', async () => {
    const game = played.find((g) => g.round === 3)!;
    const before = await allPoints();
    const [playerId, row] = [...game.rows].find(([, r]) => r['AB'] !== undefined)!;
    game.rows.set(playerId, { ...row, AB: num(row, 'AB') + 1, H: num(row, 'H') + 1 });
    await enterStats(admin, game);
    expect(await allPoints()).toEqual(before); // Not until it is published.
    await publish(3);
    expect(await allPoints()).not.toEqual(before);
  });
});

describe('the transfer window', () => {
  let free: string[];
  const teamOf = (browser: Browser, uid: string): TeamWithId =>
    browser
      .get(FantasyTeamService)
      .allTeams()!
      .find((t) => t.id === uid)!;
  /** My team while the window is not closed. */
  const openPage = async (uid: string, browser = new Browser(uid)) => {
    await browser.inLeague();
    await browser.get(FantasyTeamService).loadMine(uid);
    const stop = await browser.get(TransferService).watchReservations((err) => {
      throw err;
    });
    await Promise.all([
      browser.get(FantasyTeamService).loadAll(),
      browser.get(TransferService).loadOwnership(),
      browser.get(PlayerPoolService).load(),
      browser.get(PointsService).loadStandings(leagueId),
    ]);
    await vi.waitFor(() => expect(browser.get(TransferService).reservations()).not.toBeNull());
    stop();
    return browser;
  };
  const transfer = async (browser: Browser, uid: string, outId: string, inId: string) => {
    const team = teamOf(browser, uid);
    const saved = currentRoster(team)!;
    const next = swapPlayer(saved, outId, inId);
    const ownership = browser.get(TransferService).ownership()!;
    expect(validateTransfers(saved, next, uid, byId(), ownership)).toEqual([]);
    await browser.get(TransferService).saveTransfers(team, next);
    rosters.get(uid)!.v2 = next;
  };

  it('lets the teams reserve in turn, last in the table first', async () => {
    const boss = await visit(BOSS);
    const teams = await boss.get(FantasyTeamService).loadAll();
    await boss.get(FantasyTeamService).setSeasonSettings({ transferRound: TRANSFER_ROUND });
    await measure('Transfers: starting the reservations', boss, () =>
      boss.get(TransferService).startReservations(teams),
    );
    const { order } = await read<{ order: string[] }>(`leagues/${leagueId}/meta/reservations`);
    const table = await read<Standings>(`leagues/${leagueId}/meta/standings`);
    const points = new Map(table.teams.map((r) => [r.id, r.points]));
    expect(order).toHaveLength(TEAMS);
    order.slice(1).forEach((id, i) => {
      expect(points.get(id)!).toBeGreaterThanOrEqual(points.get(order[i])!);
    });

    const owned = new Set([...rosters.values()].flatMap(({ v1 }) => v1.map((e) => e.playerId)));
    // Only a few of the free agents are wanted, so that there are more teams than players.
    free = players
      .map((p) => p.id)
      .filter((id) => !owned.has(id))
      .slice(0, WANTED);
    // Someone who is not on turn can't reserve.
    const eager = await openPage(order[1]);
    await expect(eager.get(TransferService).reserve(order[1], free[0])).rejects.toBeInstanceOf(
      TeamSaveError,
    );
    // One free agent is left for the open window; the teams after that have to pass.
    for (const [turn, uid] of order.entries()) {
      const browser = await openPage(uid);
      if (turn < free.length - 1) await browser.get(TransferService).reserve(uid, free[turn]);
      else await browser.get(TransferService).skipTurn();
    }
    const after = await read<{ turn: number }>(`leagues/${leagueId}/meta/reservations`);
    expect(after.turn).toBe(TEAMS);
  });

  it('shows the window on My team', async () => {
    const browser = new Browser(owners[5]);
    await measure('Page: my team, transfer window', browser, () => openPage(owners[5], browser));
  });

  it('gives a player to one team only, and frees the one dropped', async () => {
    const { order } = await read<{ order: string[] }>(`leagues/${leagueId}/meta/reservations`);
    const boss = await visit(BOSS);
    await measure('Transfers: opening the window', boss, async () =>
      boss.get(TransferService).openWindow(await boss.get(FantasyTeamService).loadAll()),
    );
    const last = free[free.length - 1];
    // Those with a reservation pick up their player.
    for (const [i, playerId] of free.slice(0, -1).entries()) {
      const uid = order[i];
      const browser = await openPage(uid);
      const out = rosters.get(uid)!.v1[0].playerId;
      const swap = () => transfer(browser, uid, out, playerId);
      await (i ? swap() : measure('Transfers: one swap', browser, swap));
    }
    // Two teams want the last free agent at the same time: one gets them.
    const rivals = order.slice(-2);
    const pages = await Promise.all(rivals.map((uid) => openPage(uid)));
    const results = await Promise.allSettled(
      rivals.map((uid, i) => transfer(pages[i], uid, rosters.get(uid)!.v1[2].playerId, last)),
    );
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({
      reason: new TeamSaveError('transfers.error.taken'),
    });
    // The other one takes the player the first one dropped.
    const loser = results.findIndex((r) => r.status === 'rejected');
    const dropped = rosters.get(rivals[1 - loser])!.v1[2].playerId;
    const uid = rivals[loser];
    await transfer(await openPage(uid), uid, rosters.get(uid)!.v1[3].playerId, dropped);

    // The league admin swaps players in their own team, like everyone else.
    const other = order.find((id) => id !== BOSS)!;
    const { v1, v2 } = rosters.get(BOSS)!;
    const out = (v2 ?? v1)[5].playerId;
    await transfer(await openPage(BOSS), BOSS, out, rosters.get(other)!.v1[0].playerId);

    await (await visit(BOSS)).get(TransferService).closeWindow();
    const closed = await openPage(uid);
    const before = teamOf(closed, uid);
    await expect(
      closed
        .get(TransferService)
        .saveTransfers(
          before,
          swapPlayer(before.rosterV2!, dropped, rosters.get(uid)!.v1[3].playerId),
        ),
    ).rejects.toBeInstanceOf(TeamSaveError);

    const now = [...rosters.values()].flatMap(({ v1, v2 }) => (v2 ?? v1).map((e) => e.playerId));
    expect(new Set(now).size).toBe(TEAMS * 6);
  });
});

describe('the second half', () => {
  it('scores the new rosters from the transfer round', async () => {
    for (let round = TRANSFER_ROUND; round <= ROUNDS; round++) await playRound(round);
  });

  it('keeps the old rosters when a round from before the transfers is corrected', async () => {
    const game = played.find((g) => g.round === 4)!;
    const [playerId, row] = [...game.rows].find(([, r]) => r['IP'] !== undefined)!;
    game.rows.set(playerId, { ...row, K: num(row, 'K') + 2 });
    await enterStats(admin, game);
    await publish(4);
  });

  it('moves a game to another round', async () => {
    const game = played.find((g) => g.round === 8)!;
    await admin.get(GamesService).updateGame(game.id, {
      ...{ season: SEASON, roundId: `${SEASON}-9`, startsAt: Date.UTC(SEASON, 6, 5, 11) },
      ...{ homeClubId: game.clubs[0], awayClubId: game.clubs[1] },
    });
    game.round = 9;
    // Both rounds are out of date until they are published.
    await admin.get(PublishService).publishRound(`${SEASON}-8`);
    await publish(9);
  });

  it('recalculates the season with new point values', async () => {
    scoring = { ...scoring, batting: { ...scoring.batting, homeRun: 4.5, strikeout: -0.5 } };
    await admin.get(PlatformService).saveScoring(scoring);
    await measure('Publishing the whole season again', admin, () =>
      admin.get(PublishService).publishAgain(SEASON),
    );
    await checkPoints();
  });
});

describe('usage', () => {
  it('fits in the free quota', async () => {
    const round = addedGames.filter((g) => g.round === ROUNDS);
    const uid = owners[5];
    const points = (b: Browser) => b.get(PointsService);

    const started = new Browser(uid);
    await measure('Starting the app', started, () => started.start());

    /** A page as the first thing someone opens: starting the app and the league included. */
    const page = async (name: string, load: (b: Browser) => Promise<unknown>) => {
      const browser = new Browser(uid);
      await measure(name, browser, async () => {
        await browser.inLeague();
        // The menu shows the team's logo on every page.
        await Promise.all([browser.get(FantasyTeamService).loadMine(uid), load(browser)]);
      });
      return browser;
    };
    const table = (b: Browser) =>
      Promise.all([
        points(b).loadStandings(leagueId),
        points(b).loadTotals(SEASON),
        b.get(PlayerPoolService).load(),
        b.get(FantasyTeamService).allTeams() ?? b.get(FantasyTeamService).loadAll(),
      ]);
    const myTeam = (b: Browser) =>
      Promise.all([
        b.get(FantasyTeamService).loadMine(uid, true),
        points(b).loadStandings(leagueId),
        b.get(PlayerPoolService).load(),
      ]);
    const playerList = (b: Browser) =>
      Promise.all([
        b.get(PlayerPoolService).load(),
        points(b).loadTotals(SEASON),
        b.get(FantasyTeamService).allTeams() ?? b.get(FantasyTeamService).loadAll(),
      ]);
    const player = (b: Browser) =>
      Promise.all([
        b.get(PlayerPoolService).load(),
        points(b).loadSeasonRounds(SEASON),
        b.get(FantasyTeamService).allTeams() ?? b.get(FantasyTeamService).loadAll(),
      ]);

    const oneRound = (b: Browser) =>
      Promise.all([
        points(b).loadRoundScores(leagueId, SEASON, ROUNDS),
        points(b).loadRoundPoints(SEASON, ROUNDS),
      ]);
    await page('Page: league table', table);
    await page('Page: my team', myTeam);
    await page('Page: teams', (b) => b.get(FantasyTeamService).loadAll());
    await page('Page: players', playerList);
    await page('Page: a player', player);
    await page('A long visit: every page', async (b) => {
      await table(b);
      await oneRound(b);
      await myTeam(b);
      await playerList(b);
      await player(b);
      await points(b).loadRoundGames(SEASON, ROUNDS);
      await points(b).loadScoring();
      await table(b);
    });

    const stats = new Browser(PLATFORM);
    await measure('Stats page: one game', stats, async () => {
      await stats.get(GamesService).loadSeason(SEASON);
      await stats.get(GamesService).loadStats(round[0].id);
      await enterStats(stats, round[0]);
    });
    await publish(ROUNDS);

    console.table(Object.fromEntries(usage));

    const total = (name: string) => used(name).reads + used(name).rules;
    const long = total('A long visit: every page');
    const short = total('Page: league table');
    const transferPage = total('Page: my team, transfer window');
    /** One person: 3 short visits and a long one. In the window also My team 3 times. */
    const person = 3 * short + long;
    const inWindow = person + 3 * transferPage;
    const share = (reads: number) => `${Math.round((reads / FREE_QUOTA.reads) * 100)} %`;
    const limit = (reads: number) => Math.floor(FREE_QUOTA.reads / reads);
    console.log(
      [
        `Reads per person on a busy day: ${person}, in the transfer window: ${inWindow}.`,
        `${TEAMS} people use ${share(TEAMS * person)} of the free quota, in the window`,
        `${share(TEAMS * inWindow)}.`,
        `The quota is enough for about ${limit(person)} people a day, in the window`,
        `${limit(inWindow)}.`,
      ].join(' '),
    );
    expect(TEAMS * inWindow).toBeLessThan(FREE_QUOTA.reads / 2);
    expect(used('Publishing the whole season again').writes).toBeLessThan(FREE_QUOTA.writes / 2);
  });
});
