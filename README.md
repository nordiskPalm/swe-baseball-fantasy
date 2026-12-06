# Swedish Baseball Fantasy

A free-to-host fantasy baseball game for the Swedish baseball league. See `docs/` for the plan, data model and rules.

## Firebase setup (one-time)

1. Firebase console → Authentication → Sign-in method: enable **Google** and **Email/Password**.
2. Authentication → Settings → Authorized domains: add `nordiskpalm.github.io` (`localhost` is there by default).
3. Deploy the Firestore security rules: `npm run deploy:rules` (run `npx firebase-tools login` first).
4. Make yourself admin: log in once, copy your UID from Authentication → Users, then create an empty document `admins/{uid}` in Firestore.

## Angular CLI

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.2.7.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
