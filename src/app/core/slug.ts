/** Lowercase ASCII slug for stable document ids: "Sundbyberg Heat" -> "sundbyberg-heat", "Åsa Öberg" -> "asa-oberg". */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[øØ]/g, 'o')
    .replace(/[æÆ]/g, 'ae')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
