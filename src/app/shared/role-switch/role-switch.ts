import { Component, computed, input, output } from '@angular/core';
import { TranslatePipe, t } from '../../i18n/strings';
import { FantasyRole } from '../../models/player';

let count = 0;

/** Pitching or Hitting for one player: two radio buttons that look like one switch. */
@Component({
  selector: 'app-role-switch',
  imports: [TranslatePipe],
  templateUrl: './role-switch.html',
  styleUrl: './role-switch.scss',
})
export class RoleSwitch {
  /** The player's name, read out as "Role for …". */
  readonly player = input.required<string>();
  /** null = not chosen yet. */
  readonly role = input.required<FantasyRole | null>();
  readonly disabled = input(false);
  readonly chosen = output<FantasyRole>();

  protected readonly options = [
    { role: 'P', label: 'player.pitching' },
    { role: 'B', label: 'player.batting' },
  ] as const;
  protected readonly group = `role-${count++}`;
  protected readonly legend = computed(() => t('team.roster.role', { name: this.player() }));
}
