# Multiple leagues (target architecture)

The end goal is a web app for **many leagues**, each with its own admin, and a **live draft**. v1 was built for one league. This document records what already fits, what has to change, and the target design that new work should aim for. The work itself is Milestone 4 in the [README roadmap](../README.md#roadmap).

## Decisions
- **Anyone signed in can create a league.** The creator becomes its admin and invites others with a join code.
- **One user can be in several leagues**, with one team per league.
- **Real-world data and scoring are shared.** The player pool, rounds, games, raw stats, the scoring table and player points are the same for every league. The platform admin enters them and points are computed once.
- **Each league decides its own game settings:** roster lock, transfers, the team cap (`maxTeams`) and later the draft type.
- **Leagues are private to their members:** users with a team in the league, its admins and the platform admin.
- **`admins/{uid}` stays the platform-admin collection** (no separate `platformAdmins`).
- The pilot season runs as a league with the id `default`, migrated from today's data.

**Status:** the security rules for the paths below are in `firestore.rules` and tested in `tests/rules/league.rules-test.ts`. The app uses them (step 2): league routes `#/l/:leagueId/...` (`team`, `teams`, `teams/:id`, `admin`), "my leagues" on the start page, joining with a code at `#/join` (or a shared `#/join/CODE` link), and a migration on `#/admin` that copies the single-league data into `leagues/default` ("Pilot league"). Step 3 adds creating a league at `#/create` (anyone signed in; the season is the latest in `seasons`, never before this year), a league switcher in the header, and league settings for its admin (name, max teams, a new join code). Still to come: removing the legacy paths (step 4).

**Before joining**, a signed-in user may `get` (never list) a short name in `leagues/{id}/teamCodes` and their own (missing) team doc, so the join form can check the name and whether they are already in.

## Assessment of the v1 code

### Already league-friendly
- Shared real-world data lives in its own collections: `clubs`, `players`, `meta/playerPool`, and later `rounds`, `games`, `playerGameStats` and `playerRoundPoints`. They stay global.
- Roster logic is pure and has no Firestore paths (`src/app/core/roster.ts`, `player-filter.ts`, `season.ts`), so it carries over unchanged.
- The uniqueness pattern works the same per league: a reservation doc (`teamCodes/{CODE}`) written in the same batch and checked with `existsAfter`.
- Reads per league are small: a team list costs 1 read per team.

### Single-league assumptions to remove
| Today | Problem | Target |
|---|---|---|
| `fantasyTeams/{uid}` | One team per user, worldwide | `leagues/{leagueId}/teams/{uid}` |
| `teamCodes/{CODE}` | Short names unique worldwide | `leagues/{leagueId}/teamCodes/{CODE}` |
| `admins/{uid}`, `adminGuard`, `isAdmin()` in rules | One admin for everything | `admins/{uid}` = platform admins for shared data, plus `leagues/{id}.adminUids` per league |
| `config/season` | Mixes a real-world fact (`openingDay`) with league settings (`rosterLock`, `transferPhase`, `transferRound`, roster size) | `seasons/{year}` for facts, `leagues/{id}.settings` for settings |
| `FantasyTeamService` hard-codes paths and caches `myTeam` / `allTeams` | Global state, one league only | Services take a `leagueId`; caches are keyed by league |
| Routes `#/team`, `#/teams`, `#/admin` | No league in the URL | `#/l/:leagueId/team`, `#/l/:leagueId/teams`, `#/l/:leagueId/admin`; shared pages (`#/players`) stay global |
| `ownership/{playerId}` (enforced by the rules since the owner-run transfer window) | Global, one league only | `leagues/{id}/ownership/{playerId}`, same rules |

## Target data model

### Global (platform admin writes, shared by all leagues)
- `admins/{uid}`: existence means platform admin (player import, rounds, games, stats, publishing). Their tools live in the platform admin console `#/platform` (Milestone 5).
- `clubs`, `players`, `meta/playerPool`: unchanged.
- `seasons/{year}`: `openingDay`.
- `config/scoring`: point values and `gamesCapPerRound`, shared by every league.
- `rounds`, `games`, `playerGameStats`, `playerRoundPoints`: as in [data-model.md](data-model.md). Player points are computed once per round for everyone.

### Per league
- `leagues/{leagueId}`: `name`, `season` (year, for `seasons/{year}`), `ownerUid`, `adminUids` (list), `joinCode`, `teamCount`, `createdAt`, `settings` (`rosterLock`, `transferPhase`, `transferRound`, `maxTeams` 2–30; later `draftType`: `offline` | `live`). Roster size stays fixed in the code.
- `leagues/{id}/teams/{uid}`: the current `fantasyTeams` doc (`rosterV1`, `rosterV2`, roles, `reservation`, `seasonPoints`) plus the `joinCode` used to join.
- `leagues/{id}/teamCodes/{CODE}`: `{ uid }`, short names unique per league.
- `leagues/{id}/ownership/{playerId}`: `{ uid, reserved }`, so the rules can enforce one team per player. Already in use (globally) by the transfer window.
- `leagues/{id}/meta/reservations`: the pre-window turn order (`config/reservations` today), a small version of the live draft's turn pattern.
- `leagues/{id}/draft/state`: the live draft (see below).
- `leagues/{id}/roundScores/{roundId_uid}`: points per round plus the roster snapshot used.
- `leagues/{id}/meta/standings`: one summary doc (team, points, G per round), so the league table costs 1 read.

### Per user and joining
- `users/{uid}`: `leagueIds` (list). "My leagues" costs 1 read. Updated in the same batch as joining or leaving.
- `leagueCodes/{CODE}`: `{ leagueId, name }`. Read by id only (`allow get`, never `list`), so codes can't be listed or guessed in bulk. The name shows the league on the join screen, since non-members can't read the league itself.

## Rules (implemented)
- `isPlatformAdmin()`: `exists(admins/$(uid))`. The platform admin can also write any league data, for the migration and repairs.
- `isLeagueAdmin(leagueId)`: the caller is in `adminUids`, or is the platform admin.
- `isMember(leagueId)`: `exists(leagues/$(leagueId)/teams/$(uid))`, or a league admin. Members read the league, its teams, ownership and meta docs. Only the platform admin lists leagues.
- **Create a league:** any signed-in user, with `ownerUid == uid`, `adminUids == [uid]`, `teamCount == 0`, valid settings, and `leagueCodes/{joinCode}` created in the same batch. A taken code fails, because code docs are create-only.
- **Join:** one batch that creates `leagues/{id}/teams/{uid}` (with `joinCode == league.joinCode`), reserves the short name in `leagues/{id}/teamCodes`, and moves `teamCount` up by one, up to `settings.maxTeams`. The app also adds the league to `users/{uid}.leagueIds`.
- **League admins** rename the league, change settings (never `maxTeams` below `teamCount`) and replace the join code (new `leagueCodes` doc, old one deleted). They enter the draft, fill in missing roles, run the transfer window (`meta/reservations`, `ownership`) and remove reservations, **in their own league only**. `adminUids` changes are left to the platform admin (Milestone 5).
- **Owners** keep today's rights over their own team: details until opening day (from `seasons/{league.season}`), roles while rosters are open, reservations and transfers in the window phases.
- Everything the rules read with `get()` counts as a read; a transfer swap still fits in one batch within the 1000-expression limit.

## Live draft (Milestone 10)
Feasible on the Spark plan, with no backend.
- **State:** a single doc `leagues/{id}/draft/state` with `order` (uids), `pickIndex`, `picks` (list of `{ uid, playerId, at }`), `status` (`pending` | `live` | `done`) and `deadline` (Timestamp for the current pick).
- **Live updates:** every participant listens with `onSnapshot` on that one doc. Each pick costs 1 read per connected participant: 10 teams × 60 picks ≈ 600 reads for a whole draft.
- **Making a pick:** one batch that appends to `picks`, increments `pickIndex`, sets the next `deadline` and creates `ownership/{playerId}`. The rules check:
  - it is the caller's turn: snake order from `pickIndex`, `order.size()` and integer arithmetic;
  - exactly one pick is appended (`picks == resource.data.picks.concat([newPick])`);
  - the player is free: `!exists(ownership/...)` before, `existsAfter` after;
  - the roster limits for that team still hold.
- **Timeouts without a server:** after `deadline` passes, the rules also let the league admin, or any participant's client, make the pick for the team on the clock (`request.time > deadline`). The client then picks the best free player from a simple ranking.
- **Finishing:** when `pickIndex` reaches teams × roster size, the admin (or the last pick's batch) writes each team's `rosterV1`. Everything after the draft (roles, lock, scoring) is unchanged.
- The offline draft (today's draft board) stays as `draftType: offline`.

## Free-tier budget
The Spark quota is shared by **all** leagues: 50k reads, 20k writes and 20k deletes per day.
- League pages must read summary docs (`meta/standings`, `meta/playerPool`), not one doc per team or player.
- Publishing a round runs in the platform admin's browser: global player points once, then `roundScores` for every team in every league, plus one `meta/standings` per league. About (teams + leagues) writes per round, in batches of 500.
- That leaves room for roughly a few hundred active teams and a few thousand page views a day. Watch usage in the Firebase console. If growth needs more, the next step is a summary doc per round for all leagues, or the Blaze plan (a decision for later, not now).

## Migration (Milestone 4)
There is no backend, so the migration is a platform-admin action in the browser (the "Move to leagues" card on `#/admin`: preview, then run; a repeat keeps the join code). Code: `src/app/core/migration.ts` (pure plan, tested) and `migration.service.ts`.
1. Create `leagues/default` ("Pilot league", and its `leagueCodes` doc) from the current `config/season` settings, with the platform admin who runs it as owner and admin.
2. Copy each `fantasyTeams/{uid}` to `leagues/default/teams/{uid}`, `teamCodes` to `leagues/default/teamCodes`, `ownership` to `leagues/default/ownership` and `config/reservations` to `leagues/default/meta/reservations`. Write `users/{uid}.leagueIds`.
3. Move `openingDay` from `config/season` to `seasons/{year}`.
4. The app uses the new paths from step 2. Remove the old collections and their rules once the migration is verified (step 4).

Release order for step 2: deploy the rules (`npm run deploy:rules`), release the app, run the migration on `#/admin`, then share the join code from the league admin page. Until the migration runs, signed-in users see no leagues.

## Rules for new work until then
- Keep league-specific data and settings separate from real-world data, even while the paths are still global.
- Don't add new global singletons for league state. Pass ids into services, so a `leagueId` can be added later.
- New collections that belong to a league should be designed as `leagues/{leagueId}/...` from the start.
