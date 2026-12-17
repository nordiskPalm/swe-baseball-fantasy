import { defaultSeason } from '../core/games.service';
import { Round, roundId, roundState } from './game';

const round = (revision: number, publishedRevision: number | null) =>
  ({ revision, publishedRevision }) as Round;

it('names rounds by season and number', () => {
  expect(roundId(2027, 3)).toBe('2027-3');
});

it('tells if a round changed after it was published', () => {
  expect(roundState(round(4, null))).toBe('unpublished');
  expect(roundState(round(4, 4))).toBe('published');
  expect(roundState(round(5, 4))).toBe('changed');
});

it("opens this year's season, else the latest", () => {
  expect(defaultSeason([2028, 2027, 2026], 2027)).toBe(2027);
  expect(defaultSeason([2028, 2027], 2026)).toBe(2028);
  expect(defaultSeason([], 2026)).toBeNull();
});
