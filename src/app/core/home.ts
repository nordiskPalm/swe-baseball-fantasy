import { FantasyTeam } from '../models/fantasy-team';
import { RoundScores, Standings } from '../models/scores';
import { TransferPhase } from '../models/season';
import { rankMoves } from './points';
import { rosterStatus } from './roster';

/** What the start page asks the user to do; null = nothing right now. */
export type HomeStep = 'transfers' | 'reservations' | 'draft' | 'roles' | null;

export interface HomeState {
  /** The user's team; null = none in this league, undefined = not known. */
  team: Pick<FantasyTeam, 'rosterV1'> | null | undefined;
  transferPhase: TransferPhase;
  /** Roles can be chosen (see `rostersOpen`). */
  rostersEditable: boolean;
  /** A round is published. */
  started: boolean;
}

/** The one card at the top: the transfer window first, before the season the next step. */
export function homeStep(state: HomeState): HomeStep {
  if (!state.team) return null;
  if (state.transferPhase === 'open') return 'transfers';
  if (state.transferPhase === 'reservations') return 'reservations';
  if (state.started || !state.rostersEditable) return null;
  const status = rosterStatus(state.team.rosterV1);
  if (status === 'empty') return 'draft';
  return status === 'rolesMissing' ? 'roles' : null;
}

/** Whole days on the calendar until opening day, 0 = today; null = not set, or it has begun. */
export function daysUntil(openingDay: number | null, now = Date.now()): number | null {
  if (openingDay === null || openingDay <= now) return null;
  // Noon, and rounded: days are 23 or 25 hours long when the clocks change.
  const noon = (ms: number) => new Date(ms).setHours(12, 0, 0, 0);
  return Math.round((noon(openingDay) - noon(now)) / 86_400_000);
}

/** The user's team in the latest published round. */
export interface LastRound {
  number: number;
  points: number;
  /** null = last published before v0.7.0. */
  games: number | null;
  /** Places climbed, or fallen below 0. */
  move: number;
}

/** null = no round published, or the team joined after it. */
export function lastRound(standings: Standings | null, teamId: string): LastRound | null {
  if (!standings?.rounds.length) return null;
  const number = Math.max(...standings.rounds);
  const row = standings.teams.find((r) => r.id === teamId);
  const points = row?.rounds[number];
  if (!row || points === undefined) return null;
  return {
    number,
    points,
    games: row.roundGames?.[number] ?? null,
    move: rankMoves(standings.teams, standings.rounds)[teamId] ?? 0,
  };
}

/** The id of the team that had a player in a round; null = a free agent then. */
export function ownerInRound(scores: RoundScores | null, playerId: string): string | null {
  const teams = Object.entries(scores?.teams ?? {});
  return teams.find(([, s]) => s.roster.some((e) => e.playerId === playerId))?.[0] ?? null;
}

/** "Olle" from "Olle Lagägare"; '' = no name. Never from an email address. */
export function firstName(displayName: string | null | undefined): string {
  const first = displayName?.trim().split(/\s+/)[0] ?? '';
  return first.includes('@') ? '' : first;
}
