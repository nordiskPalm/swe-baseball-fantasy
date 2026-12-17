import { BATTING_STATS, DEFAULT_SCORING, PITCHING_STATS, Scoring } from '../models/scoring';

/** The scoring form: the text of every field, '' = not filled in. */
export interface ScoringForm {
  batting: Record<string, string>;
  pitching: Record<string, string>;
  gamesCapPerRound: string;
}

/** Form text for saved values; null (nothing saved yet) gives empty fields. */
export function toScoringForm(saved: Scoring | null): ScoringForm {
  const texts = (stats: readonly string[], values?: Record<string, number>) =>
    Object.fromEntries(stats.map((s) => [s, values?.[s] === undefined ? '' : String(values[s])]));
  return {
    batting: texts(BATTING_STATS, saved?.batting),
    pitching: texts(PITCHING_STATS, saved?.pitching),
    gamesCapPerRound: saved?.gamesCapPerRound ? String(saved.gamesCapPerRound) : '',
  };
}

/** The saved scoring if it has a value for every stat, else null (e.g. a stat was added). */
export function completeScoring(saved: Scoring | null): Scoring | null {
  return saved && parseScoringForm(toScoringForm(saved));
}

/** The form with every point value set to its default. The games cap stays as it is. */
export function fillDefaults(form: ScoringForm): ScoringForm {
  const { batting, pitching } = toScoringForm({ ...DEFAULT_SCORING, gamesCapPerRound: null });
  return { ...form, batting, pitching };
}

/** A point value such as `2`, `-0.5` or `0,5`; null if it isn't a number. */
export function parsePoints(text: string): number | null {
  const value = text.trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : null;
}

/** The games cap: empty = off (null), else a whole number from 1; undefined = invalid. */
export function parseGamesCap(text: string): number | null | undefined {
  const value = text.trim();
  if (!value) return null;
  return /^[1-9]\d*$/.test(value) ? Number(value) : undefined;
}

/** The values to save, or null while any field is missing or invalid. */
export function parseScoringForm(form: ScoringForm): Scoring | null {
  const cap = parseGamesCap(form.gamesCapPerRound);
  const numbers = (stats: readonly string[], texts: Record<string, string>) =>
    stats.map((s) => [s, parsePoints(texts[s] ?? '')] as const);
  const batting = numbers(BATTING_STATS, form.batting);
  const pitching = numbers(PITCHING_STATS, form.pitching);
  if (cap === undefined || [...batting, ...pitching].some(([, v]) => v === null)) return null;
  return {
    batting: Object.fromEntries(batting) as Scoring['batting'],
    pitching: Object.fromEntries(pitching) as Scoring['pitching'],
    gamesCapPerRound: cap,
  };
}
