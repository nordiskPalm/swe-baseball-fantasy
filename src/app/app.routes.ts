import { Routes } from '@angular/router';
import { adminGuard, authGuard, leagueAdminGuard, leagueGuard } from './core/guards';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/home/home').then((m) => m.Home) },
  {
    path: 'players',
    loadComponent: () => import('./pages/players/players').then((m) => m.Players),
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
      { path: '', pathMatch: 'full', redirectTo: 'team' },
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
    path: 'admin',
    canActivate: [authGuard, adminGuard],
    loadComponent: () => import('./pages/admin/admin').then((m) => m.Admin),
  },
  // Links from before leagues (Milestone 4): pick a league on the start page.
  { path: '**', redirectTo: '' },
];
