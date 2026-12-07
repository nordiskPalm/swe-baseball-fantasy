import { Player } from '../models/player';

export interface PlayerFilter {
  search: string;
  /** '' = all clubs. */
  clubId: string;
  /** '' = all positions. */
  position: string;
  showInactive: boolean;
}

/** Case- and accent-insensitive, so "ohman" finds "Öhman". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function filterPlayers(players: Player[], f: PlayerFilter): Player[] {
  const terms = fold(f.search).split(/\s+/).filter(Boolean);
  return players.filter(
    (p) =>
      (f.showInactive || p.active) &&
      (!f.clubId || p.clubId === f.clubId) &&
      (!f.position || p.positions.includes(f.position)) &&
      terms.every((t) => fold(p.name).includes(t)),
  );
}

/** Sorted, distinct positions used by any player, for the filter dropdown. */
export function positionsIn(players: Player[]): string[] {
  const order = ['P', 'C', '1B', '2B', '3B', 'SS', 'IF', 'LF', 'CF', 'RF', 'OF', 'DH', 'UT'];
  const rank = (p: string) => (order.includes(p) ? order.indexOf(p) : order.length);
  return [...new Set(players.flatMap((p) => p.positions))].sort(
    (a, b) => rank(a) - rank(b) || a.localeCompare(b),
  );
}
