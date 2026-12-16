import { Injectable, signal } from '@angular/core';
import { StringKey } from '../i18n/strings';

/** One run of a central action. */
export interface ActionLogEntry {
  at: number;
  action: StringKey;
  /** The league's name, for league actions. */
  target: string | null;
  error: boolean;
  /** What happened, when counts don't tell it. */
  note: StringKey | null;
  counts: { label: StringKey; value: number }[];
}

/** Results of central actions, newest first. Kept for the session only. */
@Injectable({ providedIn: 'root' })
export class ActionLog {
  readonly entries = signal<ActionLogEntry[]>([]);

  add(entry: Omit<ActionLogEntry, 'at'>): void {
    this.entries.update((list) => [{ ...entry, at: Date.now() }, ...list]);
  }
}
