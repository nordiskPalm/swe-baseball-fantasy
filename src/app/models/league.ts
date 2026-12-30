import { LOGO_IDS } from '../core/team-logo';
import { RosterLock, TransferPhase } from './season';

/** Per-league game settings, `leagues/{id}.settings`. Roster size is fixed in the code. */
export interface LeagueSettings {
  rosterLock: RosterLock;
  transferPhase: TransferPhase;
  /** `rosterV2` counts from this round; null = not set. */
  transferRound: number | null;
  /** Most teams that can join (2–`MAX_TEAMS`). */
  maxTeams: number;
}

/** `leagues/{id}`: a fantasy league. Only its members can read it. */
export interface League {
  id: string;
  name: string;
  /** Season year: the opening day comes from `seasons/{season}`. */
  season: number;
  ownerUid: string;
  adminUids: string[];
  /** Shared with friends to join; also `leagueCodes/{joinCode}`. */
  joinCode: string;
  teamCount: number;
  /** Read-only for everyone but the platform admin, who archives and restores it. */
  archived: boolean;
  settings: LeagueSettings;
}

/** `leagueCodes/{CODE}`: what a join code points at, readable before joining. */
export interface LeagueCode {
  leagueId: string;
  name: string;
}

/** Every team has a logo of its own. Same as validSettings() in the rules. */
export const MAX_TEAMS = LOGO_IDS.length;

export const DEFAULT_SETTINGS: LeagueSettings = {
  rosterLock: 'auto',
  transferPhase: 'closed',
  transferRound: null,
  maxTeams: 12,
};

/** Join codes: 6 characters, no look-alikes (0/O, 1/I). Same format as the rules. */
export const JOIN_CODE_LENGTH = 6;
const JOIN_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomJoinCode(
  length = JOIN_CODE_LENGTH,
  random: () => number = Math.random,
): string {
  return Array.from(
    { length },
    () => JOIN_CODE_CHARS[Math.floor(random() * JOIN_CODE_CHARS.length)],
  ).join('');
}

/** Typed codes: uppercases, and drops spaces and hyphens; '' if it can't be a code. */
export function normalizeJoinCode(input: string): string {
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  return /^[A-Z0-9]{6,10}$/.test(code) ? code : '';
}

/** A pasted user ID (from the Firebase console): '' if it can't be one. */
export function normalizeUid(input: string): string {
  const uid = input.trim();
  return /^[^/\s]{1,128}$/.test(uid) ? uid : '';
}

/** League names: 1–40 characters, trimmed (same as the rules). */
export const LEAGUE_NAME_MAX = 40;

/** Trims and collapses spaces; '' if it isn't a valid name. */
export function normalizeLeagueName(input: string): string {
  const name = input.trim().replace(/\s+/g, ' ');
  return name.length >= 1 && name.length <= LEAGUE_NAME_MAX ? name : '';
}

/** Max teams: a whole number from 2 to `MAX_TEAMS`, and not below the teams already in. */
export function validMaxTeams(value: number, teamCount: number): boolean {
  return Number.isInteger(value) && value >= Math.max(2, teamCount) && value <= MAX_TEAMS;
}
