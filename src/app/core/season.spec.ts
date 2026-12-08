import { parseRosterLock, rostersOpen } from './season';

describe('rostersOpen', () => {
  const day = 1_000;

  it('auto follows opening day, and is open when it is not set', () => {
    expect(rostersOpen('auto', day, 999)).toBe(true);
    expect(rostersOpen('auto', day, 1_000)).toBe(false);
    expect(rostersOpen('auto', null, 5_000)).toBe(true);
  });

  it('locked and open ignore the date', () => {
    expect(rostersOpen('locked', day, 0)).toBe(false);
    expect(rostersOpen('locked', null)).toBe(false);
    expect(rostersOpen('open', day, 5_000)).toBe(true);
  });
});

describe('parseRosterLock', () => {
  it('defaults to auto', () => {
    expect(parseRosterLock(undefined)).toBe('auto');
    expect(parseRosterLock('nonsense')).toBe('auto');
    expect(parseRosterLock('open')).toBe('open');
    expect(parseRosterLock('locked')).toBe('locked');
  });
});
