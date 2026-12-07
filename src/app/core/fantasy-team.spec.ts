import { normalizeTeamInfo, validateTeamInfo } from './fantasy-team';

const ok = { name: 'Hawks', shortName: 'HAW', slogan: '' };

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
});
