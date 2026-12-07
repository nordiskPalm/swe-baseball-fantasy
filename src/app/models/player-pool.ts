import { Club } from './club';
import { Player } from './player';

/** `meta/playerPool`: all clubs and players in one doc, so the player list costs 1 read. */
export interface PlayerPool {
  /** Milliseconds since epoch. */
  updatedAt: number;
  clubs: Club[];
  players: Player[];
}
