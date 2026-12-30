import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/auth.service';
import { FantasyTeamService } from '../../core/fantasy-team.service';
import { StringKey, setLanguage } from '../../i18n/strings';
import { TeamInfo } from '../../models/fantasy-team';
import { TeamForm } from './team-form';

@Component({
  imports: [TeamForm],
  template: `<app-team-form
    leagueId="a"
    submitKey="team.save"
    [initial]="initial()"
    [error]="error()"
    (save)="saved = $event"
  />`,
})
class Page {
  readonly initial = signal<TeamInfo | null>(null);
  readonly error = signal<StringKey | null>(null);
  saved?: TeamInfo;
}

describe('team form', () => {
  let fixture: ComponentFixture<Page>;
  let taken: string[];
  const el = () => fixture.nativeElement as HTMLElement;
  const radio = (group: string, id: string) =>
    el().querySelector<HTMLInputElement>(`input[name="${group}"][value="${id}"]`)!;
  const pick = async (group: string, id: string) => {
    radio(group, id).click();
    await fixture.whenStable();
  };
  const submit = async () => {
    el().querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await fixture.whenStable();
  };
  const type = (field: string, value: string) => {
    const input = el().querySelector<HTMLInputElement>(`[formControlName=${field}]`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  async function open(initial: TeamInfo | null = null) {
    await setLanguage('en');
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { user: signal({ uid: 'u1' }) } },
        {
          provide: FantasyTeamService,
          useValue: {
            isCodeTaken: async () => false,
            loadTakenLogos: async () => new Set(taken),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(Page);
    fixture.componentInstance.initial.set(initial);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(radio('logo', 'wolf').disabled).toBe(taken.includes('wolf')));
  }

  beforeEach(() => (taken = ['wolf']));

  it('needs a logo, and does not offer the ones other teams have', async () => {
    await open();
    type('name', 'Hawks');
    type('shortName', 'haw');
    await submit();
    expect(fixture.componentInstance.saved).toBeUndefined();
    expect(el().querySelector('#logo-error')?.textContent).toContain('Choose a logo');
    expect(document.activeElement).toBe(radio('logo', 'bear'));
    expect(radio('logo', 'wolf').closest('label')?.textContent).toContain('Taken');

    await pick('logo', 'owl');
    await pick('logo-main', 'red');
    expect(el().querySelector('#logo-error')).toBeNull();
    await submit();
    expect(fixture.componentInstance.saved).toEqual({
      ...{ name: 'Hawks', shortName: 'HAW', slogan: '' },
      logo: { id: 'owl', main: 'red', secondary: 'white' },
    });
  });

  it('changes a second colour that is hard to see on a new main colour, and says so', async () => {
    const logo = { id: 'owl', main: 'navy', secondary: 'coral' } as const;
    await open({ name: 'Hawks', shortName: 'HAW', slogan: '', logo });
    expect(radio('logo', 'owl').checked).toBe(true);
    await pick('logo-main', 'blue');
    expect(radio('logo-secondary', 'white').checked).toBe(true);
    expect(radio('logo-secondary', 'coral').disabled).toBe(true);
    expect(el().querySelector('.note')?.textContent).toContain('Coral is hard to see on blue');
  });

  it('says that someone else just took the logo, and keeps the rest', async () => {
    const logo = { id: 'owl', main: 'navy', secondary: 'sky' } as const;
    await open({ name: 'Hawks', shortName: 'HAW', slogan: '', logo });
    taken = ['wolf', 'owl'];
    fixture.componentInstance.error.set('team.error.logoTaken');
    await fixture.whenStable();
    expect(el().querySelector('#logo-error')?.textContent).toContain('Owl was just taken');
    expect(radio('logo', 'owl').disabled).toBe(true);
    expect(radio('logo', 'owl').checked).toBe(false);
    expect(radio('logo-secondary', 'sky').checked).toBe(true);
    // Said once, at the logos.
    expect(el().querySelectorAll('[role=alert]')).toHaveLength(1);
  });
});
