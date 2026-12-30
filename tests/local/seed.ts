import { RulesTestEnvironment, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, doc, writeBatch } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AuthService } from '../../src/app/core/auth.service';
import { GamesService } from '../../src/app/core/games.service';
import { LeagueService } from '../../src/app/core/league.service';
import { PlatformService } from '../../src/app/core/platform.service';
import { PlayerPoolService } from '../../src/app/core/player-pool.service';
import { PublishService } from '../../src/app/core/publish.service';
import { StatRow, checkStatRows } from '../../src/app/core/stats-import';
import { Club } from '../../src/app/models/club';
import { RosterEntry } from '../../src/app/models/fantasy-team';
import { TeamLogo } from '../../src/app/core/team-logo';
import { DEFAULT_SETTINGS, LeagueSettings } from '../../src/app/models/league';
import { Player } from '../../src/app/models/player';
import { DEFAULT_SCORING } from '../../src/app/models/scoring';
import { environment } from '../../src/environments/environment.local';
import { serviceAs } from '../rules/app';

// Made-up data for test mode (`npm run start:test`, see the README). Points are calculated by
// the app's own publishing code. The same every time, except that it follows the current year:
// this year's league is mid-season, next year's has not started.

const AUTH = 'http://127.0.0.1:9199';
const PROJECT = environment.firebase.projectId;
const THIS_YEAR = new Date().getFullYear();
const NEXT_YEAR = THIS_YEAR + 1;

const PASSWORD = 'test1234';
const USERS = [
  { uid: 'new', email: 'new@example.com', name: 'Nora Ny' },
  { uid: 'owner', email: 'owner@example.com', name: 'Olle Lagägare' },
  { uid: 'admin', email: 'admin@example.com', name: 'Asta Admin' },
];

const CLUBS: Club[] = [
  ['Exempelby Eagles', 'EXE'],
  ['Fiktiva Falcons', 'FIK'],
  ['Låtsas Lions', 'LÅT'],
  ['Påhittade Pandas', 'PÅH'],
].map(([name, shortName], i) => ({ id: String(901 + i), name, shortName }));

const FIRST = 'Anna Bo Carl Dana Erik Filip Greta Hugo Ida Johan Klara Liam Moa Nils Oskar'.split(
  ' ',
);
const LAST = ['Andersson', 'Björk', 'Ek', 'Öhman'];
const POSITIONS = 'P P/1B P/OF P C 1B 2B/SS 3B SS/P OF OF/1B UTL OF C 2B'.split(' ');

/** 15 players per club, 60 in all. The first four in each club are pitchers. */
const PLAYERS: Player[] = CLUBS.flatMap((club, c) =>
  FIRST.map((first, i) => {
    const lastName = `${LAST[(c + i) % LAST.length]}${i === 5 ? '-Långström' : ''}`;
    const id = String(9001 + c * FIRST.length + i);
    return {
      ...{ id, name: `${first} ${lastName}`, firstName: first, lastName, clubId: club.id },
      ...{ positions: POSITIONS[i].split('/'), active: i !== 14 },
      ...{ jersey: i % 4 === 3 ? null : i * 3 + 1, bats: 'R', throws: 'R' },
      sourceUrl: `https://stats.baseboll-softboll.se/en/teams/${club.id}/players/${id}`,
    };
  }),
);

const COLOURS: Omit<TeamLogo, 'id'>[] = [
  { main: 'green', secondary: 'sand' },
  { main: 'navy', secondary: 'white' },
  { main: 'brown', secondary: 'orange' },
  { main: 'red', secondary: 'white' },
  { main: 'black', secondary: 'sky' },
  { main: 'purple', secondary: 'yellow' },
];
/** Logos for all but the last two, who are teams from before there were logos. */
const LOGOS = (['moose', 'ball', 'squirrel', 'bats', 'wolf', 'lightning'] as const).map(
  (id, i): TeamLogo => ({ id, ...COLOURS[i] }),
);

const TEAMS = [
  { uid: 'owner', name: 'Dans på tredje bas', shortName: 'DTB', slogan: 'Vi kommer alltid hem.' },
  { uid: 'admin', name: 'Grand Slam Göteborg', shortName: 'GSG', slogan: '' },
  { uid: 'bot1', name: 'Ekorrarna', shortName: 'EKO', slogan: 'Nötter och homeruns' },
  { uid: 'bot2', name: 'Homerun Halmstad', shortName: 'HHA', slogan: '' },
  { uid: 'bot3', name: 'Västerbottens vilda vargar', shortName: 'VVV', slogan: 'Ylar i nionde' },
  { uid: 'bot4', name: 'Uppsala Bollkonst', shortName: 'UBK', slogan: '' },
  { uid: 'bot5', name: 'Tre baser', shortName: 'TRE', slogan: '' },
  { uid: 'bot6', name: 'Öland Strikeouts', shortName: 'ÖLS', slogan: '' },
];

/** Two pitchers and four others for team number `t`, with no player on two teams. */
function roster(t: number, roles: boolean): RosterEntry[] {
  const active = PLAYERS.filter((p) => p.active);
  const pitchers = active.filter((p) => p.positions[0] === 'P');
  const others = active.filter((p) => p.positions[0] !== 'P');
  const pick = (from: Player[], n: number) =>
    Array.from({ length: n }, (_, i) => from[(t + i * TEAMS.length) % from.length]);
  return [...pick(pitchers, 2), ...pick(others, 4)].map((player, i) => ({
    playerId: player.id,
    role: roles ? (i < 2 ? 'P' : 'B') : null,
  }));
}

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8180 },
  });
});
afterAll(() => env.cleanup());

/** Writes documents past the security rules. */
async function write(docs: Record<string, Record<string, unknown>>): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const batch = writeBatch(db as never);
    for (const [path, data] of Object.entries(docs)) batch.set(doc(db, path) as never, data);
    await batch.commit();
  });
}

async function addUser({ uid, email, name }: (typeof USERS)[number]): Promise<void> {
  const url = `${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ localId: uid, email, password: PASSWORD, displayName: name }),
  });
  if (!response.ok) throw new Error(`Could not add ${email}: ${await response.text()}`);
}

function leagueDocs(
  league: { id: string; name: string; season: number; joinCode: string },
  teams: typeof TEAMS,
  roles: boolean,
  logos: TeamLogo[],
  settings: Partial<LeagueSettings> = {},
): Record<string, Record<string, unknown>> {
  const { id, name, joinCode } = league;
  const path = `leagues/${id}`;
  return {
    [path]: {
      ...{ name, season: league.season, joinCode, ownerUid: 'admin', adminUids: ['admin'] },
      ...{ teamCount: teams.length, createdAt: Timestamp.now() },
      settings: { ...DEFAULT_SETTINGS, ...settings },
    },
    [`leagueCodes/${joinCode}`]: { leagueId: id, name },
    ...Object.fromEntries(
      teams.flatMap(({ uid, ...info }, t) => [
        [`${path}/teamCodes/${info.shortName}`, { uid }],
        ...(logos[t] ? [[`${path}/teamLogos/${logos[t].id}`, { uid }]] : []),
        [
          `${path}/teams/${uid}`,
          {
            ...{ ownerUid: uid, ...info, joinCode, createdAt: Timestamp.now() },
            ...(logos[t] && { logo: logos[t] }),
            ...{ rosterV1: roster(t, roles), rosterV2: null, transfersUsed: 0, seasonPoints: 0 },
          },
        ],
      ]),
    ),
  };
}

/** A club's stats in a game: the four pitchers share the innings, and all but two bat. */
function clubStats(clubId: string, game: number, won: boolean): StatRow[] {
  const players = PLAYERS.filter((p) => p.clubId === clubId && p.active);
  /** Varies by player and game, but is the same every time. */
  const vary = (i: number, salt: number, n: number) => ((i + 3) * (game + 5) * (salt + 7)) % n;
  return players.slice(0, 12).map((player, i): StatRow => {
    const hits = vary(i, 1, 4);
    const double = hits > 1 ? vary(i, 2, 2) : 0;
    const homeRun = hits > double ? +(vary(i, 3, 5) === 0) : 0;
    const values: Record<string, number | string> = {
      ...{ AB: 4, H: hits, '2B': double, HR: homeRun, R: homeRun + vary(i, 4, 2) },
      ...{ RBI: homeRun + vary(i, 5, 3), BB: vary(i, 6, 2), SO: Math.min(4 - hits, vary(i, 7, 3)) },
      SB: +(vary(i, 8, 6) === 0),
    };
    if (i < 4) {
      const innings = ['5', '2', '1.1', '0.2'][(i + game) % 4];
      const starter = innings === '5';
      Object.assign(values, {
        ...{ IP: innings, K: vary(i, 9, 7), ER: vary(i, 10, 4), HA: 1 + vary(i, 11, 5) },
        ...{ BBA: vary(i, 12, 3), W: +(starter && won), L: +(starter && !won) },
      });
    }
    return {
      playerId: player.id,
      values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)])),
    };
  });
}

it('fills the emulators with test data', async () => {
  await env.clearFirestore();
  await Promise.all(USERS.map(addUser));
  await write({ 'admins/admin': {} });

  const auth = { provide: AuthService, useValue: { user: () => ({ uid: 'admin' }) } };
  const leagues = { provide: LeagueService, useValue: { close: () => undefined } };
  const platform = serviceAs(env, 'admin', PlatformService, [auth, leagues]);
  const games = serviceAs(env, 'admin', GamesService);
  const publisher = serviceAs(env, 'admin', PublishService, [
    { provide: PlatformService, useValue: platform },
  ]);

  await serviceAs(env, 'admin', PlayerPoolService).applyImport(
    { clubs: [], players: [] },
    { clubs: CLUBS, players: PLAYERS },
  );
  await platform.saveScoring({ ...DEFAULT_SCORING, gamesCapPerRound: null });
  await platform.saveSeason({ year: THIS_YEAR, openingDay: Date.UTC(THIS_YEAR, 0, 1) });
  await platform.saveSeason({ year: NEXT_YEAR, openingDay: Date.UTC(NEXT_YEAR, 11, 31) });

  const current = { id: 'current', name: 'Svenska ligan', season: THIS_YEAR, joinCode: 'SVENSK' };
  const next = { id: 'next', name: 'Nästa säsong', season: NEXT_YEAR, joinCode: 'TESTA2' };
  await write({
    'accessCodes/TESTKOD2': {
      ...{ label: 'Testläge', maxUses: 20, uses: 2, active: true, createdAt: Timestamp.now() },
    },
    'accessCodes/TESTKOD3': {
      ...{ label: 'Gamla gänget', maxUses: 5, uses: 0, active: false, createdAt: Timestamp.now() },
    },
    'access/owner': { code: 'TESTKOD2', name: 'Olle Lagägare', createdAt: Timestamp.now() },
    'access/admin': { code: 'TESTKOD2', name: 'Asta Admin', createdAt: Timestamp.now() },
    ...leagueDocs(current, TEAMS, true, LOGOS),
    // The owner's team has no logo yet.
    ...leagueDocs(next, [TEAMS[1], TEAMS[0]], false, [LOGOS[1]]),
    'users/owner': { leagueIds: ['current', 'next'] },
    'users/admin': { leagueIds: ['current', 'next'] },
  });

  // Three published rounds, then one with games that are not played yet.
  for (let number = 1; number <= 4; number++) {
    const start = Date.UTC(THIS_YEAR, 3, 18 + number * 7, 11);
    const day = (offset: number) =>
      new Date(start + offset * 86_400_000).toISOString().slice(0, 10);
    const round = { season: THIS_YEAR, number, startDate: day(0), endDate: day(6) };
    const { id: roundId } = await games.addRound(round);
    const away = 1 + ((number - 1) % 3);
    const rest = [1, 2, 3].filter((c) => c !== away);
    for (const [i, [a, b]] of [[0, away], rest].entries()) {
      const [homeClubId, awayClubId] = [CLUBS[a].id, CLUBS[b].id];
      const startsAt = start + i * 86_400_000;
      const game = await games.addGame({
        ...{ season: THIS_YEAR, roundId, startsAt, homeClubId, awayClubId },
      });
      if (number === 4) continue;
      const rows = [homeClubId, awayClubId].flatMap((clubId, side) =>
        clubStats(clubId, number * 2 + i, side === number % 2),
      );
      const checked = checkStatRows(rows, PLAYERS, [homeClubId, awayClubId]);
      expect(checked.lines).toHaveLength(rows.length);
      await games.saveStats(game.id, checked.lines);
    }
    if (number < 4) await publisher.publishRound(roundId);
  }

  // Open the transfer window in this year's league.
  await platform.syncOwnership('current');
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc('leagues/current').update({
      'settings.transferPhase': 'open',
      'settings.transferRound': 4,
    });
  });

  console.log(
    [
      '',
      'Test mode is ready: http://localhost:4201',
      `Log in with one of these, password ${PASSWORD}:`,
      ...USERS.map((u) => `  ${u.email}`),
      'To try as a new user: app code TESTKOD2 (TESTKOD3 is turned off), then join code TESTA2',
      '',
    ].join('\n'),
  );
});
