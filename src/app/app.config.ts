import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  RouteReuseStrategy,
  provideRouter,
  withComponentInputBinding,
  withHashLocation,
} from '@angular/router';
import { routes } from './app.routes';
import { LeagueReuseStrategy } from './core/league-reuse';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withHashLocation(), withComponentInputBinding()),
    { provide: RouteReuseStrategy, useClass: LeagueReuseStrategy },
  ],
};
