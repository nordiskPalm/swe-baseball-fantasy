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
  'team.placeholder': 'Building your fantasy team arrives in a later update.',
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
