import { Player } from '../models/player';
import { PlayerRoundPoints } from '../models/scores';
import { totalPoints } from './points';

export interface PlayerFilter {
  search: string;
  /** '' = all clubs. */
  clubId: string;
  /** '' = all positions. */
  position: string;
  showInactive: boolean;
  /** '' = all, 'free' = free agents, 'owned' = on any fantasy team, else a team id. */
  owner?: string;
}

/** The fantasy team that has a player; only the fields the list needs. */
export interface Owner {
  id: string;
  shortName: string;
}

export type SortKey =
  'jersey' | 'name' | 'club' | 'positions' | 'team' | 'batting' | 'pitching' | 'total' | 'games';

export interface PlayerSort {
  key: SortKey;
  dir: 'asc' | 'desc';
}

const POSITION_ORDER = [
  'P',
  'C',
  '1B',
  '2B',
  '3B',
  'SS',
  'IF',
  'LF',
  'CF',
  'RF',
  'OF',
  'DH',
  'UT',
  'UTL',
];

/** Case- and accent-insensitive, so "ohman" finds "Öhman". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function positionRank(p: string): number {
  return POSITION_ORDER.includes(p) ? POSITION_ORDER.indexOf(p) : POSITION_ORDER.length;
}

function comparePositions(a: string, b: string): number {
  return positionRank(a) - positionRank(b) || a.localeCompare(b);
}

/** `owners` (player id → team) is given only when fantasy teams are known (signed in). */
export function filterPlayers(
  players: Player[],
  f: PlayerFilter,
  owners?: Map<string, Owner>,
): Player[] {
  const terms = fold(f.search).split(/\s+/).filter(Boolean);
  const ownerOk = (p: Player): boolean => {
    if (!owners || !f.owner) return true;
    const owner = owners.get(p.id);
    if (f.owner === 'free') return !owner;
    if (f.owner === 'owned') return !!owner;
    return owner?.id === f.owner;
  };
  return players.filter(
    (p) =>
      (f.showInactive || p.active) &&
      (!f.clubId || p.clubId === f.clubId) &&
      (!f.position || p.positions.includes(f.position)) &&
      terms.every((t) => fold(p.name).includes(t)) &&
      ownerOk(p),
  );
}

/**
 * Sorts a copy. Empty values (no jersey, no position, free agent, not played) go last in both
 * directions; ties are broken by name.
 */
export function sortPlayers(
  players: Player[],
  sort: PlayerSort,
  ctx: {
    clubNames: Map<string, string>;
    owners?: Map<string, Owner>;
    points?: Record<string, PlayerRoundPoints>;
  },
): Player[] {
  const byName = (a: Player, b: Player) => a.name.localeCompare(b.name, 'sv');
  const value = (p: Player): string | number | null => {
    switch (sort.key) {
      case 'jersey':
        return p.jersey;
      case 'name':
        return p.name;
      case 'club':
        return ctx.clubNames.get(p.clubId) ?? p.clubId;
      case 'positions':
        return p.positions.length ? [...p.positions].sort(comparePositions)[0] : null;
      case 'team':
        return ctx.owners?.get(p.id)?.shortName ?? null;
      case 'total': {
        const points = ctx.points?.[p.id];
        return points ? totalPoints(points) : null;
      }
      case 'batting':
      case 'pitching':
      case 'games':
        return ctx.points?.[p.id]?.[sort.key] ?? null;
    }
  };
  const compare = (a: string | number, b: string | number): number => {
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    if (sort.key === 'positions') return comparePositions(String(a), String(b));
    return String(a).localeCompare(String(b), 'sv');
  };
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...players].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === null || vb === null) {
      return va === vb ? byName(a, b) : va === null ? 1 : -1;
    }
    return sign * compare(va, vb) || byName(a, b);
  });
}

/** Sorted, distinct positions used by any player, for the filter dropdown. */
export function positionsIn(players: Player[]): string[] {
  return [...new Set(players.flatMap((p) => p.positions))].sort(comparePositions);
}
