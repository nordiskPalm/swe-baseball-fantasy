import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { FantasyTeamService, TeamSaveError } from '../../../core/fantasy-team.service';
import { PlayerPoolService } from '../../../core/player-pool.service';
import {
  MAX_TRANSFERS,
  TeamWithId,
  TransferDrafts,
  countTransfers,
  currentOwners,
  rolesComplete,
  setRole,
  swapPlayer,
  validateTransfers,
} from '../../../core/roster';
import { RosterEntry } from '../../../models/fantasy-team';
import { FantasyRole } from '../../../models/player';
import { StringKey, TranslatePipe } from '../../../i18n/strings';
import { PlayerPicker } from '../../../shared/player-picker/player-picker';

interface Cell {
  teamId: string;
  slot: number;
}

interface TeamState {
  team: TeamWithId;
  /** The roster to show and save: an unsaved draft, else `rosterV2 ?? rosterV1`. */
  roster: RosterEntry[];
  /** Draft roles are complete, so transfers can be entered. */
  ready: boolean;
  transfers: number;
  changed: boolean;
  errors: StringKey[];
}

/**
 * Transfer window: the admin enters each team's swaps (at most 2) and role changes into
 * `rosterV2`, in reverse standings order. Unsaved changes are kept per team until
 * "Save all". Uses the team list and player pool the draft board already loads.
 */
@Component({
  selector: 'app-transfers',
  imports: [TranslatePipe, PlayerPicker],
  templateUrl: './transfers.html',
  styleUrl: './transfers.scss',
})
export class Transfers {
  private readonly teamService = inject(FantasyTeamService);
  private readonly poolService = inject(PlayerPoolService);

  protected readonly maxTransfers = MAX_TRANSFERS;
  protected readonly roleOptions: FantasyRole[] = ['P', 'B'];
  protected readonly open = computed(() => this.teamService.transferWindow() === 'open');
  protected readonly transferRound = this.teamService.transferRound;

  protected readonly drafts = signal<TransferDrafts>({});
  protected readonly active = signal<Cell | null>(null);
  protected readonly loadError = signal(false);
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: StringKey; count?: number; error: boolean } | null>(
    null,
  );

  /** Reverse standings: fewest points first, then by name. */
  protected readonly teams = computed(() => {
    const all = this.teamService.allTeams();
    return all
      ? [...all].sort(
          (a, b) => a.seasonPoints - b.seasonPoints || a.name.localeCompare(b.name, 'sv'),
        )
      : null;
  });
  protected readonly players = computed(
    () => new Map((this.poolService.pool()?.players ?? []).map((p) => [p.id, p])),
  );
  protected readonly clubNames = computed(
    () => new Map((this.poolService.pool()?.clubs ?? []).map((c) => [c.id, c.shortName])),
  );
  /** Who has each player now, unsaved transfers included. Dropped players are free. */
  protected readonly owners = computed(() => currentOwners(this.teams() ?? [], this.drafts()));

  protected readonly states = computed<TeamState[]>(() => {
    const teams = this.teams() ?? [];
    const drafts = this.drafts();
    return teams.map((team): TeamState => {
      const ready = rolesComplete(team.rosterV1);
      const draft = team.id in drafts ? drafts[team.id] : undefined;
      const roster = (draft === undefined ? team.rosterV2 : draft) ?? team.rosterV1 ?? [];
      const changed =
        draft !== undefined && !sameRoster(this.normalize(team, draft), team.rosterV2);
      const errors =
        changed && draft
          ? validateTransfers(
              team.rosterV1,
              draft,
              this.players(),
              currentOwners(teams, drafts, team.id),
            )
          : [];
      return {
        team,
        roster,
        ready,
        transfers: countTransfers(team.rosterV1, roster),
        changed,
        errors,
      };
    });
  });
  protected readonly changed = computed(() => this.states().filter((s) => s.changed));
  protected readonly blocking = computed(() => this.changed().filter((s) => s.errors.length));

  protected readonly activeLabel = computed(() => {
    const cell = this.active();
    const state = this.states().find((s) => s.team.id === cell?.teamId);
    if (!cell || !state) return '';
    const out = state.roster[cell.slot]?.playerId;
    return `${state.team.shortName}: ${this.playerName(out)}`;
  });

  constructor() {
    void this.load();
  }

  @HostListener('window:beforeunload', ['$event'])
  protected warnUnsaved(event: BeforeUnloadEvent): void {
    if (this.changed().length) event.preventDefault();
  }

  protected async load(): Promise<void> {
    this.loadError.set(false);
    try {
      await Promise.all([
        this.teamService.allTeams() ?? this.teamService.loadAll(),
        this.poolService.load(),
      ]);
      this.drafts.set({});
    } catch (err) {
      console.error('Could not load the transfers', err);
      this.loadError.set(true);
    }
  }

  protected isActive(teamId: string, slot: number): boolean {
    const a = this.active();
    return a?.teamId === teamId && a.slot === slot;
  }

  protected choose(s: TeamState, slot: number): void {
    if (!this.open() || !s.ready) return;
    this.active.set(this.isActive(s.team.id, slot) ? null : { teamId: s.team.id, slot });
  }

  protected pick(playerId: string): void {
    const cell = this.active();
    const state = this.states().find((s) => s.team.id === cell?.teamId);
    if (!cell || !state) return;
    const out = state.roster[cell.slot].playerId;
    this.setDraft(state.team.id, swapPlayer(state.roster, out, playerId));
    this.active.set(null);
  }

  protected chooseRole(s: TeamState, playerId: string, role: FantasyRole): void {
    const current = s.roster.find((e) => e.playerId === playerId)?.role;
    this.setDraft(s.team.id, setRole(s.roster, playerId, current === role ? null : role));
  }

  /** Back to the draft roster: no transfers, draft roles. Saved as `rosterV2 = null`. */
  protected reset(s: TeamState): void {
    this.drafts.update((d) => ({ ...d, [s.team.id]: null }));
    if (this.active()?.teamId === s.team.id) this.active.set(null);
    this.message.set(null);
  }

  protected undo(s: TeamState): void {
    this.drafts.update(({ [s.team.id]: _, ...rest }) => rest);
    if (this.active()?.teamId === s.team.id) this.active.set(null);
    this.message.set(null);
  }

  /** The player this slot had in the draft, if a transfer replaced them. */
  protected replaced(s: TeamState, slot: number): string | null {
    const before = s.team.rosterV1?.[slot]?.playerId;
    return before && before !== s.roster[slot]?.playerId ? before : null;
  }

  protected playerName(id: string | undefined): string {
    return (id && this.players().get(id)?.name) ?? id ?? '';
  }

  protected playerClub(id: string): string {
    const clubId = this.players().get(id)?.clubId ?? '';
    return this.clubNames().get(clubId) ?? clubId;
  }

  protected async saveAll(): Promise<void> {
    const changed = this.changed();
    if (!changed.length || this.blocking().length) return;
    const rosters = new Map(
      changed.map((s) => [s.team.id, this.normalize(s.team, this.drafts()[s.team.id])]),
    );
    this.busy.set(true);
    this.message.set(null);
    try {
      await this.teamService.setTransfers(rosters);
      this.drafts.set({});
      this.active.set(null);
      this.message.set({ key: 'admin.transfers.saved', count: rosters.size, error: false });
    } catch (err) {
      this.message.set({
        key: err instanceof TeamSaveError ? err.key : 'admin.transfers.error.saveFailed',
        error: true,
      });
    } finally {
      this.busy.set(false);
    }
  }

  private setDraft(teamId: string, roster: RosterEntry[]): void {
    this.drafts.update((d) => ({ ...d, [teamId]: roster }));
    this.message.set(null);
  }

  /** A transfer roster identical to the draft roster is stored as no transfers (null). */
  private normalize(
    team: TeamWithId,
    roster: RosterEntry[] | null | undefined,
  ): RosterEntry[] | null {
    return roster && !sameRoster(roster, team.rosterV1) ? roster : null;
  }
}

function sameRoster(a: RosterEntry[] | null, b: RosterEntry[] | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.length === b.length && a.every((e, i) => e.playerId === b[i].playerId && e.role === b[i].role)
  );
}
