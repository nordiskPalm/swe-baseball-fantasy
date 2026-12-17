import { Injectable, inject } from '@angular/core';
import { League } from '../models/league';
import { RoundPoints, RoundScores, Standings } from '../models/scores';
import { Scoring } from '../models/scoring';
import { FirestoreLoader } from './firebase';
import { byStart, toGame, toRound, toStatLines } from './games.service';
import { PlatformService } from './platform.service';
import { playerRoundPoints, seasonTotals, standingsRows, teamRoundScore } from './points';
import { rolesComplete } from './roster';
import { completeScoring } from './scoring';

/** Points can't be calculated: not every stat has a value. */
export class ScoringIncompleteError extends Error {}

export interface LeagueResult {
  name: string;
  /** null = failed; the league still has its old scores. */
  scored: { teams: number; incomplete: number } | null;
}

export interface PublishResult {
  number: number;
  /** Games that counted, and games in the round that have no stats yet. */
  games: number;
  withoutStats: number;
  leagues: LeagueResult[];
}

/**
 * "Publish round": calculates the points from the raw stats, then scores every league of
 * the season. Always a full recompute, so it can be run again after a correction or a
 * failure and gives the same result.
 */
@Injectable({ providedIn: 'root' })
export class PublishService {
  private readonly firestore = inject(FirestoreLoader);
  private readonly platform = inject(PlatformService);

  /** `currentRosters`: use today's rosters, not the ones saved when first published. */
  async publishRound(roundId: string, currentRosters = false): Promise<PublishResult> {
    return this.publish(roundId, await this.scoring(), await this.leagues(), currentRosters);
  }

  /** Publishes every published round again, in order, e.g. after the point values changed. */
  async publishAgain(season: number): Promise<PublishResult[]> {
    const { db, sdk } = await this.firestore.load();
    const scoring = await this.scoring();
    const leagues = await this.leagues();
    const snap = await sdk.getDocs(
      sdk.query(sdk.collection(db, 'rounds'), sdk.where('season', '==', season)),
    );
    const rounds = snap.docs
      .map((d) => toRound(d.id, d.data()))
      .filter((r) => r.publishedRevision !== null)
      .sort((a, b) => a.number - b.number);
    const seasonPoints = await this.seasonPoints(season);
    const results: PublishResult[] = [];
    for (const round of rounds) {
      results.push(await this.publish(round.id, scoring, leagues, false, seasonPoints));
    }
    return results;
  }

  private async publish(
    roundId: string,
    scoring: Scoring,
    allLeagues: League[],
    currentRosters: boolean,
    /** The season's `roundPoints` by round id, if already read. Kept up to date here. */
    seasonPoints?: Map<string, RoundPoints>,
  ): Promise<PublishResult> {
    const { db, sdk } = await this.firestore.load();
    const roundRef = sdk.doc(db, 'rounds', roundId);
    // Read before the stats: if they change while publishing, the round shows as changed.
    const saved = await sdk.getDoc(roundRef);
    if (!saved.exists()) throw new Error(`No round ${roundId}`);
    const round = toRound(roundId, saved.data());

    const snap = await sdk.getDocs(
      sdk.query(sdk.collection(db, 'games'), sdk.where('roundId', '==', roundId)),
    );
    const games = snap.docs.map((d) => toGame(d.id, d.data())).sort(byStart);
    const played = games.filter((g) => g.status === 'played');
    const stats = await Promise.all(
      played.map(async (g) =>
        toStatLines((await sdk.getDoc(sdk.doc(db, 'gameStats', g.id))).data()),
      ),
    );
    const players = playerRoundPoints(stats, scoring);
    const points: RoundPoints = { season: round.season, number: round.number, players };
    await sdk.setDoc(sdk.doc(db, 'roundPoints', roundId), points);
    const allPoints = seasonPoints ?? (await this.seasonPoints(round.season));
    allPoints.set(roundId, points);
    await sdk.setDoc(
      sdk.doc(db, 'playerTotals', String(round.season)),
      seasonTotals(round.season, [...allPoints.values()]),
    );

    const leagues: LeagueResult[] = [];
    for (const league of allLeagues.filter((l) => l.season === round.season)) {
      try {
        const scored = await this.scoreLeague(league, roundId, points, currentRosters);
        leagues.push({ name: league.name, scored });
      } catch (err) {
        // The other leagues still get their scores.
        console.error(`Could not score league ${league.id}`, err);
        leagues.push({ name: league.name, scored: null });
      }
    }
    if (leagues.every((l) => l.scored)) {
      await sdk.updateDoc(roundRef, {
        publishedRevision: round.revision,
        publishedAt: sdk.serverTimestamp(),
      });
    }
    return {
      number: round.number,
      games: played.length,
      withoutStats: games.length - played.length,
      leagues,
    };
  }

  /** The round's scores, season totals and standings of one league, in one batch. */
  private async scoreLeague(
    league: League,
    roundId: string,
    { season, number, players }: RoundPoints,
    currentRosters: boolean,
  ): Promise<{ teams: number; incomplete: number }> {
    const { db, sdk } = await this.firestore.load();
    const [teams, savedScores] = await Promise.all([
      this.platform.loadTeams(league.id),
      sdk.getDocs(sdk.collection(db, 'leagues', league.id, 'roundScores')),
    ]);
    const rounds = new Map(savedScores.docs.map((d) => [d.id, d.data() as RoundScores]));
    const before = currentRosters ? undefined : rounds.get(roundId)?.teams;
    const { transferRound } = league.settings;
    const scores: RoundScores = {
      season,
      number,
      teams: Object.fromEntries(
        teams.map((team) => [
          team.id,
          teamRoundScore(team, number, transferRound, players, before?.[team.id]),
        ]),
      ),
    };
    rounds.set(roundId, scores);
    const inOrder = [...rounds.values()].sort((a, b) => a.number - b.number);
    const standings: Standings = {
      season,
      rounds: inOrder.map((r) => r.number),
      teams: standingsRows(teams, inOrder),
    };

    // At most 30 teams, so this always fits in one batch.
    const batch = sdk.writeBatch(db);
    batch.set(sdk.doc(db, 'leagues', league.id, 'roundScores', roundId), scores);
    batch.set(sdk.doc(db, 'leagues', league.id, 'meta', 'standings'), standings);
    const totals = new Map(standings.teams.map((row) => [row.id, row.points]));
    for (const team of teams) {
      const seasonPoints = totals.get(team.id) ?? 0;
      if (team.seasonPoints === seasonPoints) continue;
      batch.update(sdk.doc(db, 'leagues', league.id, 'teams', team.id), { seasonPoints });
    }
    await batch.commit();
    const incomplete = Object.values(scores.teams).filter((s) => !rolesComplete(s.roster));
    return { teams: teams.length, incomplete: incomplete.length };
  }

  /** Every player's points in the season's rounds, by round id (1 read per round). */
  private async seasonPoints(season: number): Promise<Map<string, RoundPoints>> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDocs(
      sdk.query(sdk.collection(db, 'roundPoints'), sdk.where('season', '==', season)),
    );
    return new Map(snap.docs.map((d) => [d.id, d.data() as RoundPoints]));
  }

  private async scoring(): Promise<Scoring> {
    const scoring = completeScoring(await this.platform.loadScoring());
    if (!scoring) throw new ScoringIncompleteError();
    return scoring;
  }

  private async leagues(): Promise<League[]> {
    return (await this.platform.loadLeagues()).filter((l) => !l.archived);
  }
}
