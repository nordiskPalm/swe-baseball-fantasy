import { pageMotion } from './page-motion';

describe('page motion', () => {
  it('slides forward from a list to its detail page, and back again', () => {
    expect(pageMotion('players', 'players/:id')).toBe('forward');
    expect(pageMotion('players/:id', 'players')).toBe('back');
    expect(pageMotion('teams', 'teams/:id')).toBe('forward');
    expect(pageMotion('teams/:id', 'teams')).toBe('back');
  });

  it('changes tabs everywhere else', () => {
    expect(pageMotion('standings', 'team')).toBe('tab');
    expect(pageMotion('standings', 'teams/:id')).toBe('tab');
    expect(pageMotion('players/:id', 'teams')).toBe('tab');
    expect(pageMotion('', 'standings')).toBe('tab');
  });
});
