import { PointsPipe } from './points.pipe';

describe('PointsPipe', () => {
  it('writes a real minus sign', () => {
    const show = (n: number) => new PointsPipe().transform(n);
    expect([-2, -1.5, 0, 12].map(show)).toEqual(['\u22122', '\u22121.5', '0', '12']);
  });
});
