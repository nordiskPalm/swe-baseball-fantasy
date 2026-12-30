import { normalizeTeamInfo, validateTeamInfo } from './fantasy-team';

import { TeamLogo } from './team-logo';

const logo: TeamLogo = { id: 'owl', main: 'green', secondary: 'sand' };
const ok = { name: 'Hawks', shortName: 'HAW', slogan: '', logo };

describe('normalizeTeamInfo', () => {
  it('trims, collapses spaces and uppercases the short name, including å/ä/ö', () => {
    expect(
      normalizeTeamInfo({ name: '  Gröna   Hawks ', shortName: ' åäö ', slogan: ' Go  go ' }),
    ).toEqual({
      name: 'Gröna Hawks',
      shortName: 'ÅÄÖ',
      slogan: 'Go go',
    });
  });
});

describe('validateTeamInfo', () => {
  it('accepts a valid team with or without slogan', () => {
    expect(validateTeamInfo(ok)).toEqual([]);
    expect(validateTeamInfo({ ...ok, shortName: 'ÅÄÖ', slogan: 'x'.repeat(80) })).toEqual([]);
  });

  it('rejects bad names, short names and slogans', () => {
    expect(validateTeamInfo({ ...ok, name: '' })).toEqual(['team.error.nameRequired']);
    expect(validateTeamInfo({ ...ok, name: 'x'.repeat(41) })).toEqual(['team.error.nameTooLong']);
    for (const shortName of ['HA', 'HAWK', 'H4W', 'haw', 'H W', '']) {
      expect(validateTeamInfo({ ...ok, shortName })).toEqual(['team.error.shortName']);
    }
    expect(validateTeamInfo({ ...ok, slogan: 'x'.repeat(81) })).toEqual([
      'team.error.sloganTooLong',
    ]);
  });

  it('needs a logo, in colours that can be told apart', () => {
    const missing = ['team.error.logoRequired'];
    expect(validateTeamInfo({ ...ok, logo: null })).toEqual(missing);
    expect(validateTeamInfo({ ...ok, logo: { ...logo, secondary: 'coral' } })).toEqual(missing);
    expect(validateTeamInfo({ ...ok, logo: { ...logo, id: 'eagle' as 'owl' } })).toEqual(missing);
    // Yellow is fine on every logo, also the ball.
    const ball: TeamLogo = { id: 'ball', main: 'navy', secondary: 'yellow' };
    expect(validateTeamInfo({ ...ok, logo: ball })).toEqual([]);
  });
});
