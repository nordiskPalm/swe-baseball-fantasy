# Swedish Baseball Fantasy

A free-to-host fantasy baseball game for the Swedish baseball league, growing into a web app for many leagues, each with its own admin. See `docs/` for the data model and rules, and [docs/multi-league.md](docs/multi-league.md) for the target architecture.

Live: https://nordiskpalm.github.io/swe-baseball-fantasy/

## Roadmap

Goal: playable before the next Swedish season starts, hosted on GitHub Pages with only the free Firebase Spark plan. Tick items here as they are done (same PR as the work).

Status: ✅ done · 🚧 in progress · ⬜ planned. A finished milestone shows the release it shipped in, e.g. (v0.3.0); add it in the PR that finishes the milestone.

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

### ⬜ Milestone 4: Multi-league foundation
Target design: [docs/multi-league.md](docs/multi-league.md). Done before scoring, so scoring is built league-aware.
- [ ] League-scoped data: `leagues/{leagueId}` with settings, teams, team codes and ownership under it; real-world season facts in `seasons/{year}`
- [ ] Admin-triggered migration of the current data into a `default` league
- [ ] Platform admins (shared data) and per-league admins (`adminUids`), with guards and security rules plus emulator tests
- [ ] League id in the routes (`#/l/:leagueId/...`), a `LeagueService`, and a league switcher; `users/{uid}.leagueIds` for "my leagues"
- [ ] Anyone signed in can create a league and invite others with a join code
- [ ] Done when: two leagues run side by side with their own admins, teams and settings

### ⬜ Milestone 5: Stats and scoring (manual admin entry)
- [ ] Platform admin creates rounds and games, and enters per-game player stat lines; points are calculated on save
- [ ] "Publish round" recomputes `playerRoundPoints` once, then `roundScores`, season totals and a `meta/standings` summary for every league
- [ ] Done when: entering one game's stats updates the standings in every league

### ⬜ Milestone 6: Standings and polish
- [ ] League table, team page, player page with points history and games played
- [ ] Swedish/English toggle
- [ ] Loading, empty and error states, accessibility

### ⬜ Milestone 7: Soft launch
- [ ] Pilot season with players from one club, in the `default` league (see [docs/rules.md](docs/rules.md#pilot-season))
- [ ] Invite friends or a club's supporters
- [ ] Watch Firestore usage (the free quota is shared by all leagues), fix rules and bugs
- [ ] Rules/FAQ page

### ⬜ Milestone 8: Live draft
Design: [docs/multi-league.md](docs/multi-league.md#live-draft-milestone-8).
- [ ] Per-league draft type: `offline` (today's draft board) or `live`
- [ ] Live snake draft with `onSnapshot` updates, turn order and pick deadline enforced by security rules
- [ ] Unique ownership enforced in rules (`leagues/{id}/ownership/{playerId}`)
- [ ] Done when: a league drafts live from several browsers and rosters land in `rosterV1`

### Later (v2)
Trades between teams, waivers, automated stats import, head-to-head matchups, notifications.

## Releases

`feature/*` → `main` → `production`. Merging a PR into `production` creates a [GitHub Release](https://github.com/nordiskPalm/swe-baseball-fantasy/releases) and deploys the live site.

- **Bump:** label the release PR `release:major` or `release:minor`; no label = patch.
- **Release notes:** open the release PR with the template (`gh pr create --base production --head main --template release.md`). Its "Release notes" section goes at the top of the release, followed by a changelog grouped by PR label. A major release cannot be merged until its Highlights are written.
- **Changelog groups** come from the branch name of each PR to `main`: `feature/` → Features, `fix/` → Fixes, `docs/` → Documentation, `chore/` or `ci/` → Maintenance. Label `breaking` for breaking changes, `skip-changelog` to leave a PR out.

## Firebase setup (one-time)

1. Firebase console → Authentication → Sign-in method: enable **Google** and **Email/Password**.
2. Authentication → Settings → Authorized domains: add `nordiskpalm.github.io` (`localhost` is there by default).
3. Deploy the Firestore security rules: `npm run deploy:rules` (run `npx firebase-tools login` first).
4. Optional: create `config/season` with a Timestamp field `openingDay`. Team details lock from that moment (unset = always editable). Rosters and roles lock then too, unless the admin page's Season settings say otherwise (`rosterLock`).
5. Make yourself admin: log in once, copy your UID from Authentication → Users, then create an empty document `admins/{uid}` in Firestore.

## Testing security rules

`npm run test:rules` runs `tests/rules/` against the Firestore emulator. It needs Java 21+ (`brew install openjdk@21`).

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

### Release history
| Release | Milestone |
|---------|-----------|
| [v0.3.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v0.3.0) | Milestone 3: Fantasy teams and rosters |
| [v0.2.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v0.2.0) | Milestone 2: Player pool |
| [v0.1.0](https://github.com/nordiskPalm/swe-baseball-fantasy/releases/tag/v0.1.0) | Milestone 1: Live and login |
