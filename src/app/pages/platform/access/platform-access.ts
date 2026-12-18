import { Component, computed, inject, signal } from '@angular/core';
import { AccessService } from '../../../core/access.service';
import { appLink } from '../../../core/app-link';
import { PlatformService } from '../../../core/platform.service';
import { LongDatePipe, StringKey, TranslatePipe, t } from '../../../i18n/strings';
import { ACCESS_LABEL_MAX, AccessCode, AccessEntry, validMaxUses } from '../../../models/access';
import { League } from '../../../models/league';
import { Message } from '../../../shared/message/message';

/** Platform admin: the app codes, and the people who used them. */
@Component({
  selector: 'app-platform-access',
  imports: [TranslatePipe, LongDatePipe, Message],
  templateUrl: './platform-access.html',
  styleUrls: ['../../../shared/admin-card.scss', './platform-access.scss'],
})
export class PlatformAccess {
  private readonly access = inject(AccessService);
  private readonly platform = inject(PlatformService);

  protected readonly labelMax = ACCESS_LABEL_MAX;
  /** null = not loaded. */
  protected readonly codes = signal<AccessCode[] | null>(null);
  protected readonly people = signal<AccessEntry[]>([]);
  protected readonly leagues = signal<League[]>([]);
  /** The join code of the league that copied links go on to; '' = only the app. */
  protected readonly joinCode = signal('');

  protected readonly label = signal('');
  protected readonly maxUses = signal('20');
  protected readonly limit = computed(() => {
    const n = Number(this.maxUses());
    return this.maxUses().trim() && validMaxUses(n) ? n : null;
  });

  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; error: boolean } | null>(null);

  constructor() {
    void this.load();
  }

  protected load(): Promise<void> {
    return this.run(async () => {
      const [codes, people, leagues] = await Promise.all([
        this.access.loadCodes(),
        this.access.loadPeople(),
        this.platform.loadLeagues(),
      ]);
      this.people.set(people);
      this.leagues.set(leagues.filter((l) => !l.archived));
      this.codes.set(codes);
    }, 'platform.access.loadError');
  }

  protected link(code: string): string {
    const next = this.joinCode()
      ? `?returnUrl=${encodeURIComponent(`/join/${this.joinCode()}`)}`
      : '';
    return appLink(`/access/${code}${next}`);
  }

  protected copy(code: string): Promise<void> {
    return this.run(async () => {
      await navigator.clipboard.writeText(this.link(code));
      this.message.set({ key: 'platform.access.copied', error: false });
    }, 'platform.access.copyError');
  }

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    const maxUses = this.limit();
    if (maxUses === null) return;
    await this.run(async () => {
      await this.access.createCode(this.label(), maxUses);
      this.label.set('');
      this.codes.set(await this.access.loadCodes());
      this.message.set({ key: 'platform.access.created', error: false });
    }, 'platform.access.saveError');
  }

  protected async toggle(c: AccessCode): Promise<void> {
    const active = !c.active;
    if (!active && !confirm(`${c.code}: ${t('platform.access.confirmOff')}`)) return;
    await this.run(async () => {
      await this.access.setActive(c.code, active);
      this.codes.update((list) => list!.map((x) => (x.code === c.code ? { ...x, active } : x)));
    }, 'platform.access.saveError');
  }

  protected async block(p: AccessEntry): Promise<void> {
    const blocked = !p.blocked;
    if (blocked && !confirm(`${p.name}: ${t('platform.access.confirmBlock')}`)) return;
    await this.run(async () => {
      await this.access.setBlocked(p.uid, blocked);
      this.people.update((list) => list.map((x) => (x.uid === p.uid ? { ...x, blocked } : x)));
    }, 'platform.access.saveError');
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  private async run(work: () => Promise<void>, errorKey: StringKey): Promise<void> {
    this.busy.set(true);
    this.message.set(null);
    try {
      await work();
    } catch (err) {
      console.error(err);
      this.message.set({ key: errorKey, error: true });
    } finally {
      this.busy.set(false);
    }
  }
}
