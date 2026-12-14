import { DEFAULT_LEAGUE_ID, LegacyData, SERVER_TIME, planMigration } from './migration';

const legacy = (overrides: Partial<LegacyData> = {}): LegacyData => ({
  season: {
    season: 2027,
    openingDay: { toDate: () => new Date('2027-04-10') },
    rosterLock: 'locked',
    transferPhase: 'open',
    transferRound: 8,
  },
  reservations: { order: ['u1', 'u2'], turn: 1 },
  teams: [
    { id: 'u1', data: { name: 'Hawks', shortName: 'HAW' } },
    { id: 'u2', data: { name: 'Falcons', shortName: 'FAL' } },
  ],
  teamCodes: [
    { id: 'HAW', data: { uid: 'u1' } },
    { id: 'FAL', data: { uid: 'u2' } },
  ],
  ownership: [{ id: 'p1', data: { uid: 'u1', reserved: false } }],
  ...overrides,
});

describe('planMigration', () => {
  it('creates the league and its join code first, with the settings from config/season', () => {
    const plan = planMigration(legacy(), 'me', 'Pilot league', 'ABC234');
    expect(plan.first.map((w) => w.path.join('/'))).toEqual([
      `leagues/${DEFAULT_LEAGUE_ID}`,
      'leagueCodes/ABC234',
    ]);
    expect(plan.first[0].data).toEqual({
      name: 'Pilot league',
      season: 2027,
      ownerUid: 'me',
      adminUids: ['me'],
      joinCode: 'ABC234',
      teamCount: 2,
      createdAt: SERVER_TIME,
      settings: { rosterLock: 'locked', transferPhase: 'open', transferRound: 8, maxTeams: 12 },
    });
    expect(plan.first[1].data).toEqual({ leagueId: 'default', name: 'Pilot league' });
  });

  it('copies teams (with the join code), codes, ownership, the turn and the opening day', () => {
    const paths = planMigration(legacy(), 'me', 'Pilot league', 'ABC234').rest.map((w) =>
      w.path.join('/'),
    );
    expect(paths).toEqual([
      'leagues/default/teams/u1',
      'leagues/default/teams/u2',
      'leagues/default/teamCodes/HAW',
      'leagues/default/teamCodes/FAL',
      'leagues/default/ownership/p1',
      'leagues/default/meta/reservations',
      'seasons/2027',
      'users/me',
      'users/u1',
      'users/u2',
    ]);
    const team = planMigration(legacy(), 'me', 'P', 'ABC234').rest[0].data;
    expect(team).toEqual({ name: 'Hawks', shortName: 'HAW', joinCode: 'ABC234' });
  });

  it('works with nothing set: defaults, this year, no season or turn docs', () => {
    const plan = planMigration(
      { season: null, reservations: null, teams: [], teamCodes: [], ownership: [] },
      'me',
      'P',
      'ABC234',
      new Date('2026-12-14'),
    );
    expect(plan.season).toBe(2026);
    expect(plan.settings).toEqual({
      rosterLock: 'auto',
      transferPhase: 'closed',
      transferRound: null,
      maxTeams: 12,
    });
    expect(plan.rest.map((w) => w.path.join('/'))).toEqual(['users/me']);
  });

  it('takes the year from the opening day, and room for every team', () => {
    const teams = Array.from({ length: 15 }, (_, i) => ({ id: `u${i}`, data: {} }));
    const plan = planMigration(
      legacy({ season: { openingDay: { toDate: () => new Date('2028-04-01') } }, teams }),
      'me',
      'P',
      'ABC234',
    );
    expect(plan.season).toBe(2028);
    expect(plan.settings.maxTeams).toBe(15);
  });
});
