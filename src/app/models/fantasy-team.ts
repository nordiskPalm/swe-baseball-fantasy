import { TeamLogo } from '../core/team-logo';
import { FantasyRole } from './player';

export interface RosterEntry {
  playerId: string;
  /** Chosen by the owner after the draft; null = not set yet. */
  role: FantasyRole | null;
}

/** `leagues/{id}/teams/{uid}`: the doc id is the owner's uid, so each user has at most one team per league. */
export interface FantasyTeam {
  ownerUid: string;
  name: string;
  /** Three letters A–Z, Å, Ä, Ö, uppercase. Unique across the league (see `teamCodes`). */
  shortName: string;
  /** '' = no slogan. */
  slogan: string;
  /** One team per logo in the league (see `teamLogos`); missing = a team from before v1.3.0. */
  logo?: TeamLogo | null;
  /** Milliseconds since epoch (Firestore Timestamp in the doc). */
  createdAt: number | null;
  /** Players set by the admin after the draft, roles by the owner. Stored in draft order. */
  rosterV1: RosterEntry[] | null;
  /** The roster after transfers, set by the owner in the transfer window; null = none. */
  rosterV2: RosterEntry[] | null;
  /** Players in `rosterV2` who were not in `rosterV1` (no limit). */
  transfersUsed: number;
  /** Pre-window reservation not picked up yet (player id); missing or null = none. */
  reservation?: string | null;
  seasonPoints: number;
}

/** The fields a user can set on their own team. */
export type TeamInfo = Pick<FantasyTeam, 'name' | 'shortName' | 'slogan' | 'logo'>;
