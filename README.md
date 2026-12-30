# fantasybaseboll.se

A free-to-host fantasy baseball game for the Swedish baseball league, growing into a web app for many leagues, each with its own admin. See `docs/` for the data model and rules, and [docs/multi-league.md](docs/multi-league.md) for the target architecture.

Live: https://fantasybaseboll.se

## Roadmap

Goal: playable before the next Swedish season starts, hosted on GitHub Pages with only the free Firebase Spark plan. Tick items here as they are done (same PR as the work).

Status: ✅ done · 🚧 in progress · ⬜ planned. A finished milestone shows the release it shipped in, e.g. (v0.3.0); add it in the PR that finishes the milestone.

**Path to 1.0:** each milestone ships as a minor release (v0.4.0, v0.5.0, …). **v1.0.0 is the Soft launch release (Milestone 10)**: the first public, multi-league, playable version. After it come the app on the phone (v1.1), the start page (v1.2), team logos (v1.3), the live draft (v1.4), maybe a backend (v1.5) and news (v1.6).

### 🚧 Milestone 0: Decisions and setup
- [x] Points-based scoring (see [docs/rules.md](docs/rules.md)); single league first, multiple leagues from Milestone 4 (see [docs/multi-league.md](docs/multi-league.md))
- [x] GitHub repo, Firebase project and deploy pipeline
- [ ] Note where the league's stats are published (manual entry is fine for v1)

### ✅ Milestone 1: Live and login (v0.1.0)
- [x] Angular app deployed by GitHub Actions to GitHub Pages
- [x] Firebase connected, Google and email/password login, auth service and route guards
- [x] Mobile-friendly layout and hash routing
- [x] Done when: you can log in on the live URL

### ✅ Milestone 2: Player pool (v0.2.0)
- [x] Collections `clubs` and `players` (name, club, positions, jersey, active), plus `meta/playerPool` so the list costs 1 read
- [x] Admin import from CSV on `/admin` (preview, then apply; missing players become inactive)
- [x] Player list with search and filters
- [x] Two-way players: users pick pitching or batting per roster player (see [docs/rules.md](docs/rules.md))
- [x] Security rules: everyone reads, only admins write (tested in `tests/rules/` with `npm run test:rules`)

### ✅ Milestone 3: Fantasy teams and rosters (v0.3.0)
Rules: 6 players (2 P + 4 B), unique ownership, offline draft entered by the admin (see [docs/rules.md](docs/rules.md)).
- [x] Users create a fantasy team (name, unique 3-letter short name, optional slogan); one team per user, editable until opening day
- [x] Admin draft page: enter each team's 6 picks (2 P + 4 B) from the offline draft, unique ownership enforced
- [x] Team page shows the roster with roles; public list of teams
- [x] Transfer window run by the owners, stored as `rosterV2`: a pre-window where teams reserve 1 free agent each in reverse standings order, then free swaps and role changes, first come, first served; ownership enforced by the rules (see [docs/rules.md](docs/rules.md))
- [x] Security rules for `fantasyTeams` with emulator tests

### ✅ Milestone 4: Multi-league foundation (v0.4.0)
Target design: [docs/multi-league.md](docs/multi-league.md). Done before scoring, so scoring is built league-aware.
- [x] League-scoped data: `leagues/{leagueId}` with settings, teams, team codes and ownership under it; real-world season facts in `seasons/{year}`
- [x] Admin-triggered migration of the current data into a `default` league
- [x] Platform admins (`admins/{uid}`, shared data) and per-league admins (`adminUids`), with guards and security rules plus emulator tests
- [x] League id in the routes (`#/l/:leagueId/...`), a `LeagueService`, and a league switcher; `users/{uid}.leagueIds` for "my leagues"
- [x] Anyone signed in can create a league and invite others with a join code
- [x] Done when: two leagues run side by side with their own admins, teams and settings

### ✅ Milestone 5: Platform admin console (v0.5.0)
A separate area only for the super user (platform admin): everything central and shared by all leagues. League admins keep their league's admin page.
- [x] `#/platform`, guarded by the platform admin (`admins/{uid}`), with security rules plus emulator tests
- [x] Player pool import moves here from `/admin`
- [x] Seasons (`seasons/{year}`: opening day) and central settings such as the shared scoring table
- [x] Leagues overview: every league with its admins and team count; add or remove a league admin, archive a league
- [x] Central actions in one place, each with a confirm step and a result log (rebuild the player list, sync ownership, repair team counts; recompute is under Rounds and games since Milestone 6)
- [x] Stats import from CSV (per game: preview and validate) for when no stats API is available; the format is documented in [docs/stats-csv.md](docs/stats-csv.md). Saving comes with the data model in Milestone 6
- [x] Firestore usage hints (reads and writes the app makes) to stay within the free quota
- [x] Done when: the super user runs everything central from one page, and league admins cannot open it

### ✅ Milestone 6: Stats and scoring (v0.6.0)
Stat entry, the stats CSV import and "Publish round" live in the platform admin console.
- [x] Default point values, shown as a cheat sheet on the scoring page (see [docs/rules.md](docs/rules.md#scoring-points-based))
- [x] Platform admin creates rounds and games on `#/platform/games`, and moves postponed games between rounds
- [x] Platform admin enters and corrects player stat lines per game, with the points shown while typing
- [x] Stats CSV import (preview from Milestone 5) gets its apply step and writes `gameStats`
- [x] "Publish round" recomputes `roundPoints` once, then `roundScores`, season totals and a `meta/standings` summary for every league
- [x] Done when: entering or importing one game's stats, and publishing its round, updates the standings in every league

### ✅ Milestone 7: Standings (v0.7.0)
- [x] Season totals per player (`playerTotals`), updated when a round is published
- [x] League table on `#/l/:leagueId/standings`, the first page of a league, for the season or one round
- [x] Points and games played per round on the team pages, with the roster that counted
- [x] Player page (`#/players/:id`) with points history, games played and the stats of each game; season points in the player list
- [x] Hitting and pitching leaderboards: top 5 (expandable to 10) by points, for the season or one round, with each player's fantasy team (design in [docs/data-model.md](docs/data-model.md#leaderboards))

### ✅ Milestone 8: Design and user experience (v0.8.0)
- [x] Visual identity: name, logo, colours, type and team badges; a small design system (`src/styles/tokens.css`, shared styles in `src/styles.scss`)
- [x] Mobile-first navigation: bar at the bottom on phones, league switcher, clear admin entry points
- [x] User review of the key flows (sign up, create a team, join a league, set roles, transfer window, follow the standings), with fixes (checklist: [docs/testchecklista.md](docs/testchecklista.md))
- [x] Onboarding: a first-visit guide and empty states that explain the next step
- [x] Loading, empty and error states; accessibility (WCAG AA: contrast, keyboard, screen reader)
- [x] Swedish (default) and English, with a switch
- [x] Done when: a new user can join a league and set up a team on a phone without help

### ✅ Milestone 9: Access code and a clean start (v0.9.0)
Design: [docs/multi-league.md](docs/multi-league.md#app-access-milestone-9). Released after the user review in Milestone 8.
- [x] Only people with an app code can join or create a league, enforced by the security rules. Players and points stay open to everyone
- [x] Platform page for access: create a code with a limit, turn it off, copy a link (also with a league in it), see and remove who has access
- [x] Wipe all test data and users before the first real ones, except the platform admin's Google account (see [the steps](docs/multi-league.md#clean-start))
- [x] Done when: the live app is empty, and only someone with the code can get in and play

### 🚧 Milestone 10: Soft launch (v1.0.0)
Released as v1.0.0. The pilot is done; the invitations and watching usage come next.
- [x] Move to the address fantasybaseboll.se (domain, Firebase authorized domains, base href): the steps are in [docs/domain.md](docs/domain.md)
- [x] Pilot with players from all 5 Elitserien teams, in a new league (see [docs/rules.md](docs/rules.md#pilot-season))
- [x] Reset after the pilot: leagues, seasons, points and app codes deleted; accounts, access, players and point values kept (see [the steps](docs/multi-league.md#reset-before-the-soft-launch))
- [ ] Invite friends or a club's supporters, with the app code
- [ ] Watch Firestore usage (the free quota is shared by all leagues), fix rules and bugs
- [x] Rules and FAQ page (`#/rules`), open to everyone, with the point values in use
- [x] What is saved about people, on `#/rules`, and [how to remove someone](docs/remove-a-person.md)
- [x] The database moved from the USA to Stockholm, before anyone is invited
- [x] Rehearsal of a whole season (`npm run rehearse`), with the usage measured, and a [pilot checklist](docs/pilot-checklist.md)
- [x] Release v1.0.0 with full release notes (major release: Highlights required)

### 🚧 Milestone 11: App feel (v1.1.0, v1.2.0, v1.3.0)
The app on the phone is released in v1.1.0: a splash screen, smooth page changes, a fast start, a message about new versions and a notice when offline. The start page and Home in the bottom bar are released in v1.2.0, and team logos in v1.3.0. Still open: the guide for iPhone and the test on a real iPhone.
- [ ] On the phone's home screen (PWA), after the move to the own address: a guide for iPhone, a fast start, a message about new versions and an offline page. Google login tested in the installed app on a real iPhone
- [x] Team logos: 20 ready-made ones to choose from in two colours of your own, one team per logo in a league, changeable until opening day, and in the menu on phones (no uploads: they need paid storage and moderation)
- [x] Small animations that explain what happens, in CSS, and off for people who prefer less motion
- [x] Home in the bottom bar, and a start page with your team, the latest round and what to do next

### ⬜ Milestone 12: Live draft (v1.4.0)
Design: [docs/multi-league.md](docs/multi-league.md#live-draft-milestone-12). Works without a backend.
- [ ] Per-league draft type: `offline` (today's draft board) or `live`
- [ ] Live snake draft with `onSnapshot` updates, turn order and pick deadline enforced by security rules
- [ ] Draft picks use `leagues/{id}/ownership/{playerId}`, already enforced in rules by the transfer window
- [ ] Done when: a league drafts live from several browsers and rosters land in `rosterV1`

### ⬜ Milestone 13: Backend for cache and heavy work (v1.5.0)
Starts with a decision. Until then, the app stays free and without a backend.
- [ ] Measure: reads and writes per day, and how long publishing takes
- [ ] Decide if it is needed: regularly above half the free quota (25k reads a day), publishing too slow or failing in the browser, or a feature that can't do without it
- [ ] Compare Firebase Cloud Functions (needs a payment card), Cloudflare Workers and scheduled GitHub Actions on cost, upkeep and security
- [ ] Move one thing at a time: publishing first, then shared cached data

### ⬜ Milestone 14: News (v1.6.0)
A news page, reached from the start page. Needs no backend, so it can move earlier.
- [ ] The best performers of the last round
- [ ] Headlines about outstanding performances, such as a game with several home runs: fixed texts in Swedish and English, made when a round is published
- [ ] New pickups per league: a log of the transfers with their dates (not saved today), with security rules and tests
- [ ] Done when: publishing a round gives every league fresh news, and a transfer shows up as a pickup

### Later (v2)
Trades between teams (with news about them), waivers, head-to-head matchups, several seasons per league, dark theme. After a backend: automated stats import, notifications.

## Releases

`feature/*` → `main` → `production`. Merging a PR into `production` creates a [GitHub Release](https://github.com/nordiskPalm/swe-baseball-fantasy/releases) and deploys the live site.

- **Bump:** label the release PR `release:major` or `release:minor`; no label = patch.
- **Release notes:** open the release PR with the template (`gh pr create --base production --head main --template release.md`). Its "Release notes" section goes at the top of the release, followed by a changelog grouped by PR label. A major release cannot be merged until its Highlights are written.
- **Changelog groups** come from the branch name of each PR to `main`: `feature/` → Features, `fix/` → Fixes, `docs/` → Documentation, `chore/` or `ci/` → Maintenance. Label `breaking` for breaking changes, `skip-changelog` to leave a PR out.

## Firebase setup (one-time)

1. Firebase console → Authentication → Sign-in method: enable **Google** and **Email/Password**.
2. Authentication → Settings → Authorized domains: add `fantasybaseboll.se` and `www.fantasybaseboll.se` (`localhost` is there by default). See [docs/domain.md](docs/domain.md) for the domain itself.
3. Create the Firestore database `(default)`, Standard edition, in Stockholm (`europe-north2`). The place can't be changed later. Then deploy the security rules: `npm run deploy:rules` (run `npx firebase-tools login` first).
4. Make yourself admin: log in once, copy your UID from Authentication → Users, then create an empty document `admins/{uid}` in Firestore.
5. Optional: add a season and its opening day on `#/platform/seasons`. Team details in that season's leagues lock from that moment (unset = always editable). Rosters and roles lock then too, unless a league's Season settings say otherwise (`rosterLock`). New leagues play the latest season listed here.

## Testing security rules

`npm run test:rules` runs `tests/rules/` against the Firestore emulator. It needs Java 21+ (`brew install openjdk@21`). The script uses `firebase-tools` 15, because version 16 needs Java 25.

## Season rehearsal

`npm run rehearse` plays a season the size of the pilot in the Firestore emulator, with the app's own code and the real security rules: import, invitations, draft, 12 rounds, corrections and the transfer window. Every point is also calculated separately and compared. It ends with the reads and writes of each page. Run it before each season, and after changes to points, transfers or the rules. The script is `tests/local/rehearsal.ts`.

## Angular CLI

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.2.7.

## Development server

To start a local development server, run:

```bash
ng serve
```

This uses the **live** Firebase data. To try things out safely, use test mode (below).

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Test mode

`npm run start:test` runs the app on `http://localhost:4201/` against Firebase emulators on your computer (needs Java 21+). Nothing reaches the live data, and everything starts over when you stop it with Ctrl+C. The tab title starts with "TEST".

| Log in as | What you can try |
|---|---|
| `new@example.com` | A new user without access or a league. The app code is `TESTKOD2` (`TESTKOD3` is turned off), and the league's join code is `TESTA2`. |
| `owner@example.com` | A team owner in two leagues: "Svenska ligan" (three rounds played, transfer window open) and "Nästa säsong" (drafted, roles not chosen). |
| `admin@example.com` | Admin of both leagues and platform admin, with a team in each. |

The password is `test1234` for all three. The data is made in `tests/local/seed.ts`.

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

### Release history
| Release | Milestone |
|---------|-----------|
| [v1.3.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v1.3.0) | Milestone 11, third part: team logos |
| [v1.2.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v1.2.0) | Milestone 11, second part: the start page |
| [v1.1.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v1.1.0) | Milestone 11, first part: the app on the phone |
| [v1.0.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v1.0.0) | Milestone 10: Soft launch |
| [v0.10.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v0.10.0) | Milestone 10: rules page and pilot preparations |
| [v0.9.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v0.9.0) | Milestone 9: Access code and a clean start |
| [v0.8.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v0.8.0) | Milestone 8: Design and user experience |
| [v0.7.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v0.7.0) | Milestone 7: Standings |
| [v0.6.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v0.6.0) | Milestone 6: Stats and scoring |
| [v0.5.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v0.5.0) | Milestone 5: Platform admin console |
| [v0.4.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v0.4.0) | Milestone 4: Multi-league foundation |
| [v0.3.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v0.3.0) | Milestone 3: Fantasy teams and rosters |
| [v0.2.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v0.2.0) | Milestone 2: Player pool |
| [v0.1.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v0.1.0) | Milestone 1: Live and login |
