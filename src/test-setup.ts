import { setLanguage } from './app/i18n/strings';

// The tests check the English texts. `strings.spec.ts` covers Swedish and switching.
await setLanguage('en');
