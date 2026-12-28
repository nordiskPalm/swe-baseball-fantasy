import { TestBed } from '@angular/core/testing';
import { RoleSwitch } from './role-switch';

describe('RoleSwitch', () => {
  let animate: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    animate = vi.fn();
    Element.prototype.animate = animate as unknown as Element['animate'];
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (Element.prototype as Partial<Element>).animate;
  });

  async function chooseHitting(less: boolean) {
    vi.stubGlobal('matchMedia', () => ({ matches: less }));
    const fixture = TestBed.createComponent(RoleSwitch);
    fixture.componentRef.setInput('player', 'Anna');
    fixture.componentRef.setInput('role', 'P');
    fixture.componentInstance.chosen.subscribe((r) => fixture.componentRef.setInput('role', r));
    await fixture.whenStable();
    expect(animate).not.toHaveBeenCalled(); // Nothing moves when the page opens.
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLInputElement>('input[value=B]')!.click();
    await fixture.whenStable();
    return el;
  }

  it('moves the marker to the chosen role and draws its check', async () => {
    const el = await chooseHitting(false);
    expect(el.querySelector('.marker')?.parentElement?.textContent).toContain('Hitting');
    expect(animate.mock.contexts).toContain(el.querySelector('.on path'));
  });

  it('changes at once with less motion', async () => {
    const el = await chooseHitting(true);
    expect(el.querySelector('.on')?.textContent).toContain('Hitting');
    expect(animate).not.toHaveBeenCalled();
  });
});
