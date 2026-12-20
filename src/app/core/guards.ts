import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AccessService } from './access.service';
import { AuthService } from './auth.service';
import { LeagueService } from './league.service';

// inject() must run before any await, while still in the injection context.

/** Requires a signed-in user, otherwise redirects to /login with a returnUrl. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const user = await auth.whenReady();
  return user ? true : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

/**
 * Joining and creating leagues needs an app code: asks for it first, then comes back. The
 * rules protect the writes, so if it can't be read here the page opens anyway.
 */
export const accessGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const access = inject(AccessService);
  const router = inject(Router);
  const user = await auth.whenReady();
  if (!user || auth.isAdmin()) return true; // authGuard redirects to login.
  const has = await access.check(user.uid).catch(() => 'yes' as const);
  return has === 'yes'
    ? true
    : router.createUrlTree(['/access'], { queryParams: { returnUrl: state.url } });
};

/** Requires an admin (admins/{uid} exists). The real protection is in firestore.rules. */
export const adminGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.whenReady();
  return auth.isAdmin() ? true : router.createUrlTree(['/']);
};

/**
 * Opens the league in the `l/:leagueId` route. Only members can read a league, so a
 * failed read means "not a member" (or no such league): back to the start page.
 */
export const leagueGuard: CanActivateFn = async (route) => {
  const auth = inject(AuthService);
  const leagues = inject(LeagueService);
  const router = inject(Router);
  if (!(await auth.whenReady())) return true; // authGuard redirects to login.
  try {
    return (await leagues.open(route.paramMap.get('leagueId') ?? ''))
      ? true
      : router.createUrlTree(['/']);
  } catch (err) {
    console.error('Could not open the league', err);
    return router.createUrlTree(['/']);
  }
};

/**
 * For pages outside a league that show more with one open: opens the user's current league
 * first. Never blocks the page.
 */
export const currentLeagueGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const leagues = inject(LeagueService);
  const user = await auth.whenReady();
  if (user) await leagues.restore(user.uid);
  return true;
};

/** Requires an admin of the open league (or the platform admin). Rules protect the writes. */
export const leagueAdminGuard: CanActivateFn = () => {
  const leagues = inject(LeagueService);
  const router = inject(Router);
  return leagues.isAdmin() ? true : router.createUrlTree(leagues.link('team'));
};

/**
 * Where the app on the home screen starts (`start_url` in site.webmanifest): the table of the
 * user's current league, else the start page. Never blocks.
 */
export const openAppGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const leagues = inject(LeagueService);
  const router = inject(Router);
  const user = await auth.whenReady();
  if (user) await leagues.ensureMyLeagues(user.uid);
  const id = user ? leagues.currentId() : null;
  return router.createUrlTree(id ? ['/l', id, 'standings'] : ['/']);
};
