/** `rounds/{season}-{number}`: a block of games, not a calendar week. Shared by all leagues. */
export interface Round {
  id: string;
  season: number;
  number: number;
  /** Calendar dates, `YYYY-MM-DD`. Only informative: games are put in rounds by hand. */
  startDate: string;
  endDate: string;
  /** Goes up by one every time something that affects the points changes. */
  revision: number;
  /** The revision the published points are from; null = never published. */
  publishedRevision: number | null;
  /** Milliseconds; null = never published. */
  publishedAt: number | null;
}

export type GameStatus = 'scheduled' | 'played';

/** `games/{id}`: a real game. Each game of a doubleheader is its own. */
export interface Game {
  id: string;
  season: number;
  roundId: string;
  /** Milliseconds. Decides which games count first under the games cap. */
  startsAt: number;
  homeClubId: string;
  awayClubId: string;
  /** `played` once its stats are saved in `gameStats/{id}`. */
  status: GameStatus;
}

export function roundId(season: number, number: number): string {
  return `${season}-${number}`;
}

export type RoundState = 'unpublished' | 'published' | 'changed';

/** `changed`: stats or games changed after the round was published. */
export function roundState(round: Round): RoundState {
  if (round.publishedRevision === null) return 'unpublished';
  return round.publishedRevision === round.revision ? 'published' : 'changed';
}
