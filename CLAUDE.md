# Swedish Baseball Fantasy League

A free-to-host fantasy baseball game for the Swedish baseball league. Read `docs/` for the plan, data model and rules.

## Stack
- Angular (standalone components, signals where sensible), TypeScript, SCSS
- AngularFire (Auth + Firestore), Firebase **Spark (free) plan**
- Hosting: GitHub Pages, deployed by GitHub Actions on push to `main`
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
- Branches: `feature/*` -> `develop` -> `main`
- Never push directly to `main` or `develop`. Work on a feature branch and open a PR.
- Only merging into `main` deploys the live site.
- One feature branch per milestone or task, small commits with clear messages.
- Before opening a PR, run `npx ng build` and make sure it passes.

## Conventions
- Standalone components, lazy-loaded routes, typed Firestore models in `src/app/models/`.
- Route guards for `/admin` and `/team`. Admin rights come from an `admins/{uid}` collection checked in security rules.
- UI strings should be easy to translate (Swedish/English toggle planned in Milestone 5).
