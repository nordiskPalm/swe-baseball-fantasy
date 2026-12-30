import { TeamInfo } from '../models/fantasy-team';
import { isTeamLogo } from './team-logo';
import { StringKey } from '../i18n/strings';

// Keep these in step with validTeamInfo() in firestore.rules.
export const TEAM_NAME_MAX = 40;
export const TEAM_SLOGAN_MAX = 80;
export const SHORT_NAME_PATTERN = /^[A-ZÅÄÖ]{3}$/;

/** Trims, collapses spaces and uppercases the short name. */
export function normalizeTeamInfo(input: TeamInfo): TeamInfo {
  const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
  return {
    name: clean(input.name),
    shortName: input.shortName.trim().toLocaleUpperCase('sv'),
    slogan: clean(input.slogan),
    ...(input.logo && { logo: { ...input.logo } }),
  };
}

/** Problems with already normalized input, as string keys. Empty = valid. */
export function validateTeamInfo(info: TeamInfo): StringKey[] {
  const errors: StringKey[] = [];
  if (!info.name) errors.push('team.error.nameRequired');
  if (info.name.length > TEAM_NAME_MAX) errors.push('team.error.nameTooLong');
  if (!SHORT_NAME_PATTERN.test(info.shortName)) errors.push('team.error.shortName');
  if (info.slogan.length > TEAM_SLOGAN_MAX) errors.push('team.error.sloganTooLong');
  if (!isTeamLogo(info.logo)) errors.push('team.error.logoRequired');
  return errors;
}
