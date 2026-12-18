import {
  normalizeJoinCode,
  normalizeLeagueName,
  normalizeUid,
  randomJoinCode,
  validMaxTeams,
} from './league';

describe('league helpers', () => {
  it('makes 6-character codes without look-alike characters', () => {
    const code = randomJoinCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(randomJoinCode(undefined, () => 0)).toBe('AAAAAA');
    expect(randomJoinCode(8)).toHaveLength(8);
    expect(normalizeJoinCode(code)).toBe(code);
  });

  it('normalizes typed join codes', () => {
    expect(normalizeJoinCode(' abc234 ')).toBe('ABC234');
    expect(normalizeJoinCode('abc 234')).toBe('ABC234');
    expect(normalizeJoinCode('ABC-234')).toBe('ABC234');
    expect(normalizeJoinCode('ab-234')).toBe('');
    expect(normalizeJoinCode('ABC')).toBe('');
  });

  it('trims league names and enforces 1 to 40 characters', () => {
    expect(normalizeLeagueName('  Office   league ')).toBe('Office league');
    expect(normalizeLeagueName('   ')).toBe('');
    expect(normalizeLeagueName('x'.repeat(41))).toBe('');
  });

  it('caps max teams at 2 to 30 and never below the teams already in', () => {
    expect(validMaxTeams(12, 0)).toBe(true);
    expect(validMaxTeams(1, 0)).toBe(false);
    expect(validMaxTeams(31, 0)).toBe(false);
    expect(validMaxTeams(4, 5)).toBe(false);
    expect(validMaxTeams(5, 5)).toBe(true);
    expect(validMaxTeams(6.5, 0)).toBe(false);
  });
});

describe('normalizeUid', () => {
  it('trims, and rejects text that cannot be an ID', () => {
    expect(normalizeUid(' abC123 ')).toBe('abC123');
    for (const bad of ['', '  ', 'a b', 'a/b', 'x'.repeat(129)]) expect(normalizeUid(bad)).toBe('');
  });
});
