import { Component, ViewEncapsulation, computed, inject, input, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { LogoChoice, LogoId } from '../../core/team-logo';

/** Loaded once, when the first logo is shown: the menu needs them early, but not to start. */
const drawings = signal<Record<LogoId, string> | null>(null);
let loading: Promise<void> | undefined;

function loadDrawings(): void {
  loading ??= import('./logo-drawings').then(
    (m) => drawings.set(m.LOGO_DRAWINGS),
    (err) => {
      loading = undefined; // The next logo tries again.
      console.error('Could not load the team logos', err);
    },
  );
}

/**
 * A team's logo in its two colours, as large as its box (set the width where it is used). The
 * ring outside is white, so it is seen on any background. Decoration: show the name next to it.
 */
@Component({
  selector: 'app-team-logo',
  template: `<svg viewBox="0 0 48 48" aria-hidden="true">
    <circle class="ring" cx="24" cy="24" r="24" />
    <circle class="m" cx="24" cy="24" r="22" />
    <g [innerHTML]="drawing()"></g>
  </svg>`,
  host: {
    '[style.--logo-main]': 'colour(logo().main)',
    '[style.--logo-secondary]': 'colour(logo().secondary)',
  },
  // The drawings are plain text to Angular, so the styles can't be scoped to them.
  encapsulation: ViewEncapsulation.None,
  styles: `
    app-team-logo {
      display: block;
      flex: none;
      aspect-ratio: 1;

      svg {
        display: block;
        width: 100%;
        height: 100%;
      }

      .ring {
        fill: var(--color-background);
      }

      .m {
        fill: var(--logo-main);
      }

      .s,
      .s0 {
        fill: var(--logo-secondary);
      }

      .s {
        stroke: var(--logo-secondary);
        stroke-width: 1.2;
        stroke-linejoin: round;
      }

      .l,
      .sl {
        fill: none;
        stroke: var(--logo-main);
        stroke-width: 2.2;
        stroke-linecap: round;
        stroke-linejoin: round;
      }

      .sl {
        stroke: var(--logo-secondary);
      }

      .k {
        fill: var(--logo-main);
        stroke: var(--logo-main);
        stroke-width: 5;
        stroke-linejoin: round;
      }
    }
  `,
})
export class TeamLogoImage {
  readonly logo = input.required<LogoChoice>();

  private readonly sanitizer = inject(DomSanitizer);
  /** Only our own drawings, looked up by id: never text from the database. */
  protected readonly drawing = computed(() => {
    const id = this.logo().id;
    const all = drawings();
    const own = all && id && Object.hasOwn(all, id) ? all[id] : '';
    return this.sanitizer.bypassSecurityTrustHtml(own);
  });

  constructor() {
    loadDrawings();
  }

  protected colour(name: string): string {
    return `var(--team-${name})`;
  }
}
