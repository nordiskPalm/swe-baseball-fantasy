import { Routes } from '@angular/router';
import { adminGuard, authGuard } from './core/guards';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/home/home').then((m) => m.Home) },
  {
    path: 'players',
    loadComponent: () => import('./pages/players/players').then((m) => m.Players),
  },
  { path: 'login', loadComponent: () => import('./pages/login/login').then((m) => m.Login) },
  {
    path: 'team',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/team/team').then((m) => m.Team),
  },
  {
    path: 'teams',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/teams/teams').then((m) => m.Teams),
  },
  {
    path: 'teams/:id',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/teams/team-detail').then((m) => m.TeamDetail),
  },
  {
    path: 'admin',
    canActivate: [authGuard, adminGuard],
    loadComponent: () => import('./pages/admin/admin').then((m) => m.Admin),
  },
  { path: '**', redirectTo: '' },
];
