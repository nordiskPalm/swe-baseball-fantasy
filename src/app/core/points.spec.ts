import { DEFAULT_SCORING, Scoring } from '../models/scoring';
import { statPoints, tidy } from './points';
import { checkStatRows } from './stats-import';

const scoring: Scoring = { ...DEFAULT_SCORING, gamesCapPerRound: null };

describe('statPoints', () => {
  it('matches a game calculated by hand with the default values', () => {
    const [line] = checkStatRows(
      [
        {
          playerId: 'p',
          values: {
            // 1 single (1) + 1 double (2) + 1 home run (4) + 2 R (2) + 3 RBI (3) + 1 BB (1)
            // + 1 HBP (1) + 1 SB (1) - 1 CS - 2 SO - 1 GDP = 11
            ...{ AB: '6', H: '3', '2B': '1', HR: '1', R: '2', RBI: '3', BB: '1', HBP: '1' },
            ...{ SB: '1', CS: '1', SO: '2', GDP: '1' },
            // 19 outs (19) + 7 K (7) + W (4) - 2 ER (4) - 5 HA - 2 BBA - 1 HB = 18
            ...{ IP: '6.1', K: '7', W: '1', ER: '2', HA: '5', BBA: '2', HB: '1' },
          },
        },
      ],
      [],
      [],
    ).lines;
    expect(statPoints(line, scoring)).toEqual({ batting: 11, pitching: 18 });
  });

  it('has no floating point noise', () => {
    expect(tidy(0.1 + 0.2)).toBe(0.3);
    expect(Object.is(tidy(-0), 0)).toBe(true);
  });
});
