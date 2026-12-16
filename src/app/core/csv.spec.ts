import { csvLines, detectDelimiter, splitCsvLine } from './csv';

describe('splitCsvLine', () => {
  it('handles quotes, escaped quotes and delimiters inside quotes', () => {
    expect(splitCsvLine('a,"b, c","say ""hi""",')).toEqual(['a', 'b, c', 'say "hi"', '']);
    expect(splitCsvLine('a;b', ';')).toEqual(['a', 'b']);
  });
});

it('splits lines and drops a byte order mark', () => {
  expect(csvLines('\uFEFFa,b\r\nc,d\n')).toEqual(['a,b', 'c,d', '']);
});

it('detects the semicolons of a Swedish Excel export', () => {
  expect(detectDelimiter('club;name;IP')).toBe(';');
  expect(detectDelimiter('club,name,IP')).toBe(',');
});
