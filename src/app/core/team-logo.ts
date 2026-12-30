// Team logos: which there are, and which colours go together. Keep the lists and pairs in step
// with validLogo() in firestore.rules (tested in tests/rules/team-logos.rules-test.ts). The
// colours are in styles/tokens.css (--team-*), the drawings in shared/team-logo.

/** Each logo is used by one team per league, so there are as many as a league has room for. */
export const LOGO_IDS = [
  ...(['bear', 'moose', 'wolf', 'squirrel', 'owl', 'salmon', 'hedgehog'] as const),
  ...(['swan', 'crayfish', 'dala-horse', 'viking-ship', 'lighthouse', 'mountain'] as const),
  ...(['spruce', 'lightning', 'anchor', 'bats', 'glove', 'cap', 'ball'] as const),
] as const;
export type LogoId = (typeof LOGO_IDS)[number];

/** The disc. All dark, so a logo is seen on white, blue and yellow. */
export const MAIN_COLOURS = [
  ...(['navy', 'blue', 'petrol', 'green', 'red'] as const),
  ...(['wine', 'purple', 'cerise', 'brown', 'black'] as const),
] as const;
export type MainColour = (typeof MAIN_COLOURS)[number];

/** The drawing on it. */
export const SECONDARY_COLOURS = [
  ...(['white', 'silver', 'sand', 'yellow', 'orange'] as const),
  ...(['coral', 'pink', 'sky', 'mint', 'lavender'] as const),
] as const;
export type SecondaryColour = (typeof SECONDARY_COLOURS)[number];

export interface TeamLogo {
  id: LogoId;
  main: MainColour;
  secondary: SecondaryColour;
}

/** What is chosen in the form so far: the colours always have a value. */
export type LogoChoice = Omit<TeamLogo, 'id'> & { id: LogoId | null };

export const NO_LOGO: LogoChoice = { id: null, main: 'blue', secondary: 'white' };

/** Secondary colours with less than 3:1 contrast to a main colour. */
const HARD_TO_SEE: Partial<Record<MainColour, readonly SecondaryColour[]>> = {
  blue: ['coral'],
  petrol: ['coral'],
  green: ['coral'],
  red: ['orange', 'coral'],
  purple: ['coral'],
  cerise: ['coral'],
  brown: ['coral'],
};

/** The two colours can be told apart. */
export function coloursMatch(main: MainColour, secondary: SecondaryColour): boolean {
  return !HARD_TO_SEE[main]?.includes(secondary);
}

export function isTeamLogo(value: unknown): value is TeamLogo {
  const logo = value as TeamLogo | null | undefined;
  return (
    !!logo &&
    LOGO_IDS.includes(logo.id) &&
    MAIN_COLOURS.includes(logo.main) &&
    SECONDARY_COLOURS.includes(logo.secondary) &&
    coloursMatch(logo.main, logo.secondary)
  );
}
