import { Pipe, PipeTransform } from '@angular/core';

/**
 * All UI strings live here so a Swedish dictionary can be added in Milestone 5.
 * Use `{{ 'key' | t }}` in templates or `t('key')` in code.
 */
const en = {
  'app.name': 'Swedish Baseball Fantasy',
  'nav.home': 'Home',
  'nav.team': 'My team',
  'nav.admin': 'Admin',
  'nav.login': 'Log in',
  'nav.logout': 'Log out',

  'home.title': 'Welcome to Swedish Baseball Fantasy',
  'home.intro':
    'Pick a roster of players from the Swedish baseball league and score points from their real games.',
  'home.cta': 'Log in to get started',
  'home.ctaLoggedIn': 'Go to my team',

  'login.title': 'Log in',
  'login.signUpTitle': 'Create an account',
  'login.google': 'Continue with Google',
  'login.or': 'or',
  'login.name': 'Name',
  'login.email': 'Email',
  'login.password': 'Password',
  'login.submit': 'Log in',
  'login.submitSignUp': 'Create account',
  'login.toSignUp': 'No account? Create one',
  'login.toSignIn': 'Already have an account? Log in',
  'login.forgot': 'Forgot password?',
  'login.resetSent': 'If an account exists for that email, a reset link has been sent.',
  'login.resetNeedsEmail': 'Enter your email above first.',
  'login.invalidForm': 'Enter a valid email and a password of at least 6 characters.',

  'auth.error.invalidCredentials': 'Wrong email or password.',
  'auth.error.emailInUse': 'An account with this email already exists.',
  'auth.error.weakPassword': 'Password must be at least 6 characters.',
  'auth.error.popupClosed': 'Sign-in was cancelled.',
  'auth.error.tooManyRequests': 'Too many attempts. Try again later.',
  'auth.error.network': 'Network error. Check your connection.',
  'auth.error.generic': 'Something went wrong. Please try again.',

  'team.title': 'My team',
  'team.loading': 'Loading your team…',
  'team.loadError': 'Could not load your team. Check your connection and try again.',
  'team.retry': 'Try again',
  'team.createTitle': 'Create your team',
  'team.createIntro':
    'Pick a team name and a three-letter short name. The short name identifies your team in the standings and must be unique.',
  'team.editTitle': 'Edit team',
  'team.name': 'Team name',
  'team.shortName': 'Short name (3 letters)',
  'team.shortNameHint': 'Letters A–Ö, for example HAW.',
  'team.slogan': 'Slogan (optional)',
  'team.create': 'Create team',
  'team.save': 'Save',
  'team.cancel': 'Cancel',
  'team.edit': 'Edit',
  'team.saving': 'Saving…',
  'team.saved': 'Your team is saved.',
  'team.editableUntil': 'You can edit the team details until opening day:',
  'team.lockedInfo': 'The season has started, so the team details are locked.',
  'team.rosterTitle': 'Roster',
  'team.rosterEmpty':
    'Your roster is set by the admin after the pre-season draft: 2 pitchers and 4 batters.',
  'team.error.nameRequired': 'Enter a team name.',
  'team.error.nameTooLong': 'The team name can be at most 40 characters.',
  'team.error.shortName': 'The short name must be exactly 3 letters (A–Ö).',
  'team.error.sloganTooLong': 'The slogan can be at most 80 characters.',
  'team.error.codeTaken': 'That short name is already taken. Try another one.',
  'team.error.locked': 'Team details can no longer be changed.',
  'team.error.generic': 'Could not save the team. Please try again.',
  'admin.title': 'Admin',
  'admin.placeholder': 'Stats entry and round publishing arrive in a later update.',

  'nav.players': 'Players',

  'players.title': 'Players',
  'players.search': 'Search by name',
  'players.club': 'Club',
  'players.allClubs': 'All clubs',
  'players.position': 'Position',
  'players.allPositions': 'All positions',
  'players.showInactive': 'Show inactive players',
  'players.count': 'players',
  'players.jersey': '#',
  'players.inactive': 'inactive',
  'players.loading': 'Loading players…',
  'players.error': 'Could not load the players. Check your connection and try again.',
  'players.retry': 'Try again',
  'players.empty': 'No players have been added yet.',
  'players.noMatch': 'No players match your filters.',

  'admin.import.title': 'Import players',
  'admin.import.help':
    'CSV with a header row: club, clubShort, name, jersey, positions (for example P/SS). Comma or semicolon separated. Players missing from the file become inactive; nobody is deleted.',
  'admin.import.sample': 'Download sample CSV',
  'admin.import.file': 'CSV file',
  'admin.import.paste': 'Or paste CSV',
  'admin.import.preview': 'Preview',
  'admin.import.apply': 'Apply import',
  'admin.import.working': 'Working…',
  'admin.import.errors': 'Rows with errors (fix them or they are skipped)',
  'admin.import.line': 'Line',
  'admin.import.added': 'New players',
  'admin.import.updated': 'Updated players',
  'admin.import.unchanged': 'Unchanged players',
  'admin.import.deactivated': 'Players set inactive',
  'admin.import.clubs': 'New or renamed clubs',
  'admin.import.nothing': 'Nothing to import.',
  'admin.import.done': 'Import done. The player list is updated.',
  'admin.import.failed': 'The import failed. Nothing is lost: run it again to finish.',
  'admin.draft.title': 'Draft',
  'admin.draft.help':
    'Enter each team\'s picks from the offline draft: 2 pitchers (P) and 4 batters (B). A player can be on one team only. Changes are kept until you save them all at once. Rosters lock on opening day.',
  'admin.draft.loading': 'Loading teams…',
  'admin.draft.loadError': 'Could not load the teams. Check your connection and try again.',
  'admin.draft.noTeams': 'No teams yet.',
  'admin.draft.pitcher': 'Pitcher',
  'admin.draft.batter': 'Batter',
  'admin.draft.empty': 'Empty',
  'admin.draft.remove': 'Remove',
  'admin.draft.pickingFor': 'Picking for',
  'admin.draft.chooseSlot': 'Click a slot on the board to pick a player for it.',
  'admin.draft.status.saved': 'Saved',
  'admin.draft.status.empty': 'Not drafted',
  'admin.draft.status.unsaved': 'Unsaved',
  'admin.draft.status.incomplete': 'Can\'t save yet',
  'admin.draft.undo': 'Undo changes',
  'admin.draft.saveAll': 'Save all',
  'admin.draft.saved': 'rosters saved.',
  'admin.draft.error.incomplete': 'Fill all 6 slots.',
  'admin.draft.error.duplicate': 'A player can only be picked once.',
  'admin.draft.error.inactive': 'Only active players can be picked.',
  'admin.draft.error.taken': 'A player is already on another team.',
  'admin.draft.error.locked': 'The season has started, so rosters are locked.',
  'admin.draft.error.saveFailed': 'Could not save the roster. Please try again.',
} as const;

export type StringKey = keyof typeof en;

export function t(key: StringKey): string {
  return en[key] ?? key;
}

@Pipe({ name: 't' })
export class TranslatePipe implements PipeTransform {
  transform(key: StringKey): string {
    return t(key);
  }
}
