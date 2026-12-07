import { slugify } from './slug';

describe('slugify', () => {
  it('lowercases and replaces Swedish letters and spaces', () => {
    expect(slugify('Åsa Öberg')).toBe('asa-oberg');
    expect(slugify('Märta Ärlig')).toBe('marta-arlig');
    expect(slugify('  Sundbyberg   Heat ')).toBe('sundbyberg-heat');
    expect(slugify('Søren Æbelø')).toBe('soren-aebelo');
  });

  it('drops punctuation', () => {
    expect(slugify("O'Neil-Smith Jr.")).toBe('o-neil-smith-jr');
    expect(slugify('!!!')).toBe('');
  });
});
