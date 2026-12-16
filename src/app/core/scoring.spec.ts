import { Scoring } from '../models/scoring';
import { parseGamesCap, parsePoints, parseScoringForm, toScoringForm } from './scoring';

const scoring: Scoring = {
  batting: {
    single: 1,
    double: 2,
    triple: 3,
    homeRun: 4,
    run: 1,
    rbi: 1,
    walk: 1,
    stolenBase: 1,
    strikeout: -0.5,
  },
  pitching: { out: 0, strikeout: 1, earnedRun: -1, win: 3, save: 2 },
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
});
