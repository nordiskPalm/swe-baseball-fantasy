import { Routes } from '@angular/router';
import {
  accessGuard,
  adminGuard,
  authGuard,
  currentLeagueGuard,
  leagueAdminGuard,
  leagueGuard,
  openAppGuard,
} from './core/guards';

export const routes: Routes = [
  {
    path: '',
    data: { preload: true },
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
  },
  // The app on the home screen opens here.
  { path: 'open', canActivate: [openAppGuard], children: [] },
  {
    path: 'players',
    data: { preload: true },
    title: 'nav.players',
    canActivate: [currentLeagueGuard],
    loadComponent: () => import('./pages/players/players').then((m) => m.Players),
  },
  {
    path: 'players/:id',
    data: { preload: true },
    title: 'player.title',
    canActivate: [currentLeagueGuard],
    loadComponent: () => import('./pages/players/player-detail').then((m) => m.PlayerDetail),
  },
  {
    path: 'rules',
    title: 'rules.title',
    loadComponent: () => import('./pages/rules/rules').then((m) => m.Rules),
  },
  {
    path: 'login',
    title: 'login.title',
    loadComponent: () => import('./pages/login/login').then((m) => m.Login),
  },
  {
    path: 'access',
    title: 'access.title',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/access/access').then((m) => m.Access),
  },
  {
    path: 'access/:code',
    title: 'access.title',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/access/access').then((m) => m.Access),
  },
  {
    path: 'join',
    title: 'join.title',
    canActivate: [authGuard, accessGuard],
    loadComponent: () => import('./pages/join/join').then((m) => m.Join),
  },
  {
    path: 'join/:code',
    title: 'join.title',
    canActivate: [authGuard, accessGuard],
    loadComponent: () => import('./pages/join/join').then((m) => m.Join),
  },
  {
    path: 'create',
    title: 'createLeague.title',
    canActivate: [authGuard, accessGuard],
    loadComponent: () => import('./pages/create-league/create-league').then((m) => m.CreateLeague),
  },
  {
    path: 'l/:leagueId',
    canActivate: [authGuard, leagueGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'standings' },
      {
        path: 'standings',
        data: { preload: true },
        title: 'standings.title',
        loadComponent: () => import('./pages/standings/standings').then((m) => m.StandingsPage),
      },
      {
        path: 'team',
        data: { preload: true },
        title: 'team.title',
        loadComponent: () => import('./pages/team/team').then((m) => m.Team),
      },
      {
        path: 'teams',
        data: { preload: true },
        title: 'teams.title',
        loadComponent: () => import('./pages/teams/teams').then((m) => m.Teams),
      },
      {
        path: 'teams/:id',
        data: { preload: true },
        title: 'teams.teamTitle',
        loadComponent: () => import('./pages/teams/team-detail').then((m) => m.TeamDetail),
      },
      {
        path: 'admin',
        title: 'leagueAdmin.title',
        canActivate: [leagueAdminGuard],
        loadComponent: () => import('./pages/league-admin/league-admin').then((m) => m.LeagueAdmin),
      },
    ],
  },
  {
    path: 'platform',
    title: 'nav.platform',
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
        path: 'access',
        loadComponent: () =>
          import('./pages/platform/access/platform-access').then((m) => m.PlatformAccess),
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
