import { DEFAULT_SCORING, Scoring } from '../models/scoring';
import {
  completeScoring,
  fillDefaults,
  parseGamesCap,
  parsePoints,
  parseScoringForm,
  toScoringForm,
} from './scoring';

const scoring: Scoring = {
  batting: { ...DEFAULT_SCORING.batting, strikeout: -0.5 },
  pitching: { ...DEFAULT_SCORING.pitching, out: 0 },
  gamesCapPerRound: 3,
};

describe('scoring form', () => {
  it('round-trips saved values, including 0 and negative points', () => {
    expect(parseScoringForm(toScoringForm(scoring))).toEqual(scoring);
    const noCap = { ...scoring, gamesCapPerRound: null };
    expect(parseScoringForm(toScoringForm(noCap))).toEqual(noCap);
  });

  it('is empty, and cannot be saved, before any values are set', () => {
    const form = toScoringForm(null);
    expect(form.batting['single']).toBe('');
    expect(parseScoringForm(form)).toBeNull();
  });

  it('needs every value', () => {
    const form = toScoringForm(scoring);
    form.pitching['win'] = '';
    expect(parseScoringForm(form)).toBeNull();
  });

  it('accepts a decimal comma and rejects other text', () => {
    expect(parsePoints(' 0,5 ')).toBe(0.5);
    expect(parsePoints('-2')).toBe(-2);
    for (const bad of ['', 'x', '1e3', '1.2.3', 'Infinity']) expect(parsePoints(bad)).toBeNull();
  });

  it('the games cap is off or a whole number from 1', () => {
    expect(parseGamesCap('')).toBeNull();
    expect(parseGamesCap('2')).toBe(2);
    for (const bad of ['0', '-1', '1.5', 'x']) expect(parseGamesCap(bad)).toBeUndefined();
  });

  it('fills in the defaults and keeps the games cap', () => {
    const form = fillDefaults({ ...toScoringForm(null), gamesCapPerRound: '2' });
    expect(parseScoringForm(form)).toEqual({ ...DEFAULT_SCORING, gamesCapPerRound: 2 });
  });

  it('shows values saved before a stat was added, with the new stat empty', () => {
    const { hitByPitch: _new, ...batting } = scoring.batting;
    const form = toScoringForm({ ...scoring, batting } as Scoring);
    expect(form.batting['single']).toBe('1');
    expect(form.batting['hitByPitch']).toBe('');
    expect(parseScoringForm(form)).toBeNull();
    expect(completeScoring({ ...scoring, batting } as Scoring)).toBeNull();
    expect(completeScoring(scoring)).toEqual(scoring);
    expect(completeScoring(null)).toBeNull();
  });
});
