# Swedish Baseball Fantasy League

A free-to-host fantasy baseball game for the Swedish baseball league. Read `docs/` for the data model and rules. The roadmap and progress live in `README.md`.

**End goal: many leagues**, each with its own admin, plus a live draft. Leagues are in place since Milestone 4 (v0.4.0); the design is in `docs/multi-league.md`.

## Stack
- Angular (standalone components, signals where sensible), TypeScript, SCSS. Client-side only, no SSR.
- Firebase JS SDK (modular, Auth + Firestore) wrapped in Angular services in `src/app/core/`, Firebase **Spark (free) plan**. Not AngularFire: it doesn't support our Angular/TypeScript versions yet.
- Firestore is lazy-loaded via `FirestoreLoader` (`src/app/core/firebase.ts`) to keep the initial bundle small.
- Hosting: GitHub Pages, deployed by GitHub Actions when a release is made from `production`
- Repo: `nordiskPalm/swe-baseball-fantasy`, live at https://fantasybaseboll.se (the old github.io address redirects there)

## Hard constraints
- Free tier only. No Cloud Functions, no Blaze plan, no paid services. Milestone 13 decides if that changes; until then, keep calculations in plain functions without Firebase or Angular (like `src/app/core/points.ts`), so they can be moved.
- No backend: logic runs in the browser or in admin-triggered actions. Firestore security rules are the real protection, so write and test them early.
- Hash routing (`withHashLocation()`), because GitHub Pages has no server-side redirects.
- Production build uses the base href from the repository variable `BASE_HREF`, now `/` for fantasybaseboll.se; without it, `/swe-baseball-fantasy/` (see `docs/domain.md`).
- Firebase web config in `src/environments/` is public by design and may be committed. Never commit service-account keys, `.env` files or admin credentials.
- Keep reads low: precompute scores into Firestore so pages need few reads (free quota is 50k reads / 20k writes per day).

## Multi-league
- Real-world data is **global** and written by the platform admin: clubs, players, `meta/playerPool`, seasons, scoring, rounds, games, stats, player points.
- Everything about a fantasy league (settings, teams, team codes, ownership, draft, scores, standings) belongs **per league**, under `leagues/{leagueId}/...`. New league collections go there from the start.
- Don't add new global singletons for league state. League services use the open league (`LeagueService`) or take a `leagueId`, and cache its data in a `linkedSignal` on `LeagueService.session`, so nothing is left from the previous league; keep pure logic free of Firestore paths (like `src/app/core/roster.ts`).
- Central actions and shared-data imports (player pool, seasons, stats, publishing) belong in the platform admin console `#/platform` (Milestone 5); league actions stay on the league's admin page.
- The free quota is shared by all leagues: league pages read summary docs (1 read), not one doc per team or player.
- Rules enforce what users can do in a league (members, league admins, platform admins); don't rely on page checks when users act concurrently (e.g. the live draft).

## Domain rules (summary, details in docs/)
- Stats are entered manually on an admin page, per game. Rounds group games (about a week) and are assigned manually by the admin, not derived from dates.
- Keep raw stats separate from calculated points so scoring can be recomputed.
- "Publish round" is a full recompute for that round (never incremental), so corrections cannot double-count.
- Rosters (draft picks and roles) lock by the `rosterLock` setting, by default at opening day. There is one transfer window mid-season, run by the owners (pre-window reservations, then free swaps); `ownership/{playerId}` enforces one team per player in the rules. Rosters are versioned (`rosterV1`, `rosterV2`) and `transferRound` decides which applies.
- Show games played (G) next to points wherever points are shown, except in the league table.

## Git workflow
- Branches: `feature/*` -> `main` -> `production`
- `main` is the integration branch. `production` holds stable releases only.
- Never push directly to `main` or `production`. Both are protected on GitHub: PR-only (admins included), no force-push, no deletion. Work on a feature branch and open a PR.
- Merging a PR into `production` creates a GitHub Release with a new `vX.Y.Z` tag and deploys the live site (`.github/workflows/release.yml`).
- Branch prefix sets the changelog group (auto-labelled): `feature/` → Features, `fix/` → Fixes, `docs/` → Documentation, `chore/` or `ci/` → Maintenance.
- Release PRs (`main` → `production`) use `.github/PULL_REQUEST_TEMPLATE/release.md`. Its "Release notes" section tops the GitHub Release. Major releases must have thorough Highlights (enforced by the required `release-notes` check); minor releases should summarize what's new.
- When a roadmap item is done, tick it in the README roadmap in the same PR. When a milestone is released, add its version to its heading (e.g. "(v0.3.0)") and to "Release history" in the README.
- Version bump comes from the PR label: `release:major`, `release:minor`, no label = patch. The version lives in git tags only; `package.json` is stamped at build time.
- One feature branch per milestone or task, small commits with clear messages.
- Before opening a PR, run `npx ng build` and make sure it passes.

## Conventions
- Standalone components, lazy-loaded routes, typed Firestore models in `src/app/models/`.
- Route guards for `/platform` (platform admin) and `/l/:leagueId/...` (members; its `admin` page for league admins). Admin rights come from an `admins/{uid}` collection checked in security rules (it stays the platform-admin collection; leagues add per-league `adminUids` in Milestone 4).
- All UI strings go in `src/app/i18n/`, in both `sv.ts` (default) and `en.ts` with the same key, and are used with the `t` pipe or `t()`. Long dates use the `longDate` pipe. "Free agent", "Hitting" and "Pitching" are the same in both languages (never "batting"; the data model still says `batting` and role `B`, shown as H).
- Colours, type sizes, spacing and corners come from `src/styles/tokens.css`. Shared styles (buttons, fields, cards, tags) are in `src/styles.scss`; component styles only add layout. The app is called fantasybaseboll.se, with a light theme only.
- Try changes logged in with `npm run start:test` (made-up data in local emulators, see README). `npm start` uses the live data.
- Security rules live in `firestore.rules`, deployed manually with `npm run deploy:rules`.
