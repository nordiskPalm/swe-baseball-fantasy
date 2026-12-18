import { Routes } from '@angular/router';
import {
  adminGuard,
  authGuard,
  currentLeagueGuard,
  leagueAdminGuard,
  leagueGuard,
} from './core/guards';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/home/home').then((m) => m.Home) },
  {
    path: 'players',
    canActivate: [currentLeagueGuard],
    loadComponent: () => import('./pages/players/players').then((m) => m.Players),
  },
  {
    path: 'players/:id',
    canActivate: [currentLeagueGuard],
    loadComponent: () => import('./pages/players/player-detail').then((m) => m.PlayerDetail),
  },
  { path: 'login', loadComponent: () => import('./pages/login/login').then((m) => m.Login) },
  {
    path: 'join',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/join/join').then((m) => m.Join),
  },
  {
    path: 'join/:code',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/join/join').then((m) => m.Join),
  },
  {
    path: 'create',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/create-league/create-league').then((m) => m.CreateLeague),
  },
  {
    path: 'l/:leagueId',
    canActivate: [authGuard, leagueGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'standings' },
      {
        path: 'standings',
        loadComponent: () => import('./pages/standings/standings').then((m) => m.StandingsPage),
      },
      { path: 'team', loadComponent: () => import('./pages/team/team').then((m) => m.Team) },
      { path: 'teams', loadComponent: () => import('./pages/teams/teams').then((m) => m.Teams) },
      {
        path: 'teams/:id',
        loadComponent: () => import('./pages/teams/team-detail').then((m) => m.TeamDetail),
      },
      {
        path: 'admin',
        canActivate: [leagueAdminGuard],
        loadComponent: () => import('./pages/league-admin/league-admin').then((m) => m.LeagueAdmin),
      },
    ],
  },
  {
    path: 'platform',
    canActivate: [authGuard, adminGuard],
    loadComponent: () => import('./pages/platform/platform').then((m) => m.Platform),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'players' },
      {
        path: 'players',
        loadComponent: () =>
          import('./pages/platform/players/platform-players').then((m) => m.PlatformPlayers),
      },
      {
        path: 'leagues',
        loadComponent: () =>
          import('./pages/platform/leagues/platform-leagues').then((m) => m.PlatformLeagues),
      },
      {
        path: 'seasons',
        loadComponent: () =>
          import('./pages/platform/seasons/platform-seasons').then((m) => m.PlatformSeasons),
      },
      {
        path: 'scoring',
        loadComponent: () =>
          import('./pages/platform/scoring/platform-scoring').then((m) => m.PlatformScoring),
      },
      {
        path: 'games',
        loadComponent: () =>
          import('./pages/platform/games/platform-games').then((m) => m.PlatformGames),
      },
      {
        path: 'stats',
        loadComponent: () =>
          import('./pages/platform/stats/platform-stats').then((m) => m.PlatformStats),
        // Typed stats are only in the page until they are saved.
        canDeactivate: [(page: { canLeave(): boolean }) => page.canLeave()],
      },
      {
        path: 'actions',
        loadComponent: () =>
          import('./pages/platform/actions/platform-actions').then((m) => m.PlatformActions),
      },
    ],
  },
  // The platform admin's page before Milestone 5.
  { path: 'admin', redirectTo: 'platform' },
  // Links from before leagues (Milestone 4): pick a league on the start page.
  { path: '**', redirectTo: '' },
];
