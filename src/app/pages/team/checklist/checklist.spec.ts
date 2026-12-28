import { TestBed } from '@angular/core/testing';
import { FantasyTeam } from '../../../models/fantasy-team';
import { Checklist } from './checklist';

describe('Checklist', () => {
  const animate = vi.fn();
  let onScreen: (() => void) | undefined;

  beforeEach(() => {
    animate.mockClear();
    onScreen = undefined;
    Element.prototype.animate = animate;
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private seen: (e: unknown[], o: unknown) => void) {}
        observe() {
          onScreen = () => this.seen([{ isIntersecting: true }], this);
        }
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (Element.prototype as Partial<Element>).animate;
  });

  it('celebrates a step finished on the page, once it is on the screen', async () => {
    const team = (role: 'P' | null) =>
      ({
        rosterV1: [...'abcdef'].map((playerId, i) => ({
          playerId,
          role: role && (i < 2 ? 'P' : 'B'),
        })),
      }) as FantasyTeam;
    const fixture = TestBed.createComponent(Checklist);
    fixture.componentRef.setInput('team', team(null));
    fixture.componentRef.setInput('openingDay', null);
    fixture.componentRef.setInput('rolesOpen', true);
    await fixture.whenStable();
    expect(onScreen).toBeUndefined(); // Steps that were done before are not celebrated.

    fixture.componentRef.setInput('team', team('P'));
    await fixture.whenStable();
    expect(animate).not.toHaveBeenCalled();
    onScreen!();
    const items = (fixture.nativeElement as HTMLElement).querySelectorAll('li');
    expect(animate.mock.contexts).toEqual([
      items[2].querySelector('path'),
      items[2].querySelector('.ring'),
      items[3],
    ]);
  });
});
