# Swedish Baseball Fantasy League

A free-to-host fantasy baseball game for the Swedish baseball league. Read `docs/` for the data model and rules. The roadmap and progress live in `README.md`.

## Stack
- Angular (standalone components, signals where sensible), TypeScript, SCSS. Client-side only, no SSR.
- Firebase JS SDK (modular, Auth + Firestore) wrapped in Angular services in `src/app/core/`, Firebase **Spark (free) plan**. Not AngularFire: it doesn't support our Angular/TypeScript versions yet.
- Firestore is lazy-loaded via `FirestoreLoader` (`src/app/core/firebase.ts`) to keep the initial bundle small.
- Hosting: GitHub Pages, deployed by GitHub Actions when a release is made from `production`
- Repo: `nordiskPalm/swe-baseball-fantasy`, live at https://nordiskpalm.github.io/swe-baseball-fantasy/

## Hard constraints
- Free tier only. No Cloud Functions, no Blaze plan, no paid services.
- No backend: logic runs in the browser or in admin-triggered actions. Firestore security rules are the real protection, so write and test them early.
- Hash routing (`withHashLocation()`), because GitHub Pages has no server-side redirects.
- Production build uses `--base-href /swe-baseball-fantasy/`.
- Firebase web config in `src/environments/` is public by design and may be committed. Never commit service-account keys, `.env` files or admin credentials.
- Keep reads low: precompute scores into Firestore so pages need few reads (free quota is 50k reads / 20k writes per day).

## Domain rules (summary, details in docs/)
- Stats are entered manually on an admin page, per game. Rounds group games (about a week) and are assigned manually by the admin, not derived from dates.
- Keep raw stats separate from calculated points so scoring can be recomputed.
- "Publish round" is a full recompute for that round (never incremental), so corrections cannot double-count.
- Rosters are locked from opening day. There is one transfer window mid-season. Rosters are versioned (`rosterV1`, `rosterV2`) and `transferRound` decides which applies.
- Show games played (G) next to points wherever points are shown.

## Git workflow
- Branches: `feature/*` -> `main` -> `production`
- `main` is the integration branch. `production` holds stable releases only.
- Never push directly to `main` or `production`. Both are protected on GitHub: PR-only (admins included), no force-push, no deletion. Work on a feature branch and open a PR.
- Merging a PR into `production` creates a GitHub Release with a new `vX.Y.Z` tag and deploys the live site (`.github/workflows/release.yml`).
- Branch prefix sets the changelog group (auto-labelled): `feature/` → Features, `fix/` → Fixes, `docs/` → Documentation, `chore/` or `ci/` → Maintenance.
- Release PRs (`main` → `production`) use `.github/PULL_REQUEST_TEMPLATE/release.md`. Its "Release notes" section tops the GitHub Release. Major releases must have thorough Highlights (enforced by the required `release-notes` check); minor releases should summarize what's new.
- When a roadmap item is done, tick it in the README roadmap in the same PR.
- Version bump comes from the PR label: `release:major`, `release:minor`, no label = patch. The version lives in git tags only; `package.json` is stamped at build time.
- One feature branch per milestone or task, small commits with clear messages.
- Before opening a PR, run `npx ng build` and make sure it passes.

## Conventions
- Standalone components, lazy-loaded routes, typed Firestore models in `src/app/models/`.
- Route guards for `/admin` and `/team`. Admin rights come from an `admins/{uid}` collection checked in security rules.
- All UI strings go in `src/app/i18n/strings.ts` and are used with the `t` pipe (Swedish/English toggle planned in Milestone 5).
- Security rules live in `firestore.rules`, deployed manually with `npm run deploy:rules`.
