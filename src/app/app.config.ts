import {
  ApplicationConfig,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  RouteReuseStrategy,
  provideRouter,
  withComponentInputBinding,
  withHashLocation,
} from '@angular/router';
import { routes } from './app.routes';
import { LeagueReuseStrategy } from './core/league-reuse';
import { restoreLanguage } from './i18n/strings';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideAppInitializer(restoreLanguage),
    provideRouter(routes, withHashLocation(), withComponentInputBinding()),
    { provide: RouteReuseStrategy, useClass: LeagueReuseStrategy },
  ],
};
