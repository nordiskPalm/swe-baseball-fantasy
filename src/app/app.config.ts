import {
  ApplicationConfig,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  RouteReuseStrategy,
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withHashLocation,
  withInMemoryScrolling,
  withPreloading,
  withViewTransitions,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { onViewTransitionCreated } from './core/page-motion';
import { PageTitle } from './core/page-title';
import { TabPreloading } from './core/tab-preloading';
import { LeagueReuseStrategy } from './core/league-reuse';
import { restoreLanguage } from './i18n/strings';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideAppInitializer(restoreLanguage),
    provideRouter(
      routes,
      withHashLocation(),
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
      withPreloading(TabPreloading),
      // Older browsers (before iOS 18) change pages without motion.
      withViewTransitions({ skipInitialTransition: true, onViewTransitionCreated }),
    ),
    // Keeps the app's files on the phone (ngsw-config.json); not while developing.
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    { provide: TitleStrategy, useExisting: PageTitle },
    { provide: RouteReuseStrategy, useClass: LeagueReuseStrategy },
  ],
};
