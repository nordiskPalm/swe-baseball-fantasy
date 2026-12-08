import { FantasyRole } from './player';

export interface RosterEntry {
  playerId: string;
  /** Chosen by the owner after the draft; null = not set yet. */
  role: FantasyRole | null;
}

/** `fantasyTeams/{uid}`: the doc id is the owner's uid, so each user has at most one team. */
export interface FantasyTeam {
  ownerUid: string;
  name: string;
  /** Three letters A–Z, Å, Ä, Ö, uppercase. Unique across the league (see `teamCodes`). */
  shortName: string;
  /** '' = no slogan. */
  slogan: string;
  /** Milliseconds since epoch (Firestore Timestamp in the doc). */
  createdAt: number | null;
  /** Players set by the admin after the draft, roles by the owner. Stored in draft order. */
  rosterV1: RosterEntry[] | null;
  rosterV2: RosterEntry[] | null;
  transfersUsed: number;
  seasonPoints: number;
}

/** The fields a user can set on their own team. */
export type TeamInfo = Pick<FantasyTeam, 'name' | 'shortName' | 'slogan'>;
