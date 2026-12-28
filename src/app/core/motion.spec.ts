import { SeenRounds } from './motion';

describe('SeenRounds', () => {
  beforeEach(() => localStorage.removeItem('seenRounds'));
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem('seenRounds');
  });

  it('remembers the latest round on the device, by place', () => {
    new SeenRounds().mark('table/l1/2027', 2);
    const later = new SeenRounds();
    expect(later.isNew('table/l1/2027', 2)).toBe(false);
    expect(later.isNew('table/l1/2027', 3)).toBe(true);
    expect(later.isNew('table/l2/2027', 1)).toBe(true);
  });

  it('has nothing new before the first round', () => {
    expect(new SeenRounds().isNew('table/l1/2027', 0)).toBe(false);
  });

  it('works with unreadable or blocked storage', () => {
    localStorage.setItem('seenRounds', '{');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const seen = new SeenRounds();
    seen.mark('a', 1);
    expect(seen.isNew('a', 1)).toBe(false);
  });
});
