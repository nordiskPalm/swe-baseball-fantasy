# Multiple leagues (target architecture)

The end goal is a web app for **many leagues**, each with its own admin, and a **live draft**. v1 was built for one league. This document records what already fits, what has to change, and the target design that new work should aim for. The work itself is Milestone 4 in the [README roadmap](../README.md#roadmap).

## Decisions
- **Anyone signed in can create a league.** From Milestone 9 they also need [access to the app](#app-access-milestone-9). The creator becomes its admin and invites others with a join code.
- **One user can be in several leagues**, with one team per league.
- **Real-world data and scoring are shared.** The player pool, rounds, games, raw stats, the scoring table and player points are the same for every league. The platform admin enters them and points are computed once.
- **Each league decides its own game settings:** roster lock, transfers, the team cap (`maxTeams`) and later the draft type.
- **Leagues are private to their members:** users with a team in the league, its admins and the platform admin.
- **`admins/{uid}` stays the platform-admin collection** (no separate `platformAdmins`).
- The first league had the id `default` ("Pilot league"), migrated from the single-league data in v0.4.0. It was deleted in the [clean start](#clean-start), and the pilot season gets a new league.

**Status:** done in Milestone 4 (v0.4.0, legacy paths removed after it). The rules for the paths below are in `firestore.rules`, tested in `tests/rules/league.rules-test.ts` (creating, joining, visibility, admins) and `tests/rules/league-rosters.rules-test.ts` (teams, rosters and transfers in a league). The app: league routes `#/l/:leagueId/...` (`standings` since v0.7.0, `team`, `teams`, `teams/:id`, `admin`), the current league and links to the others on the start page with a switcher in the header, the league opened last remembered on the device (so the menu and the player list know it on pages outside a league), joining at `#/join` (or a shared `#/join/CODE` link), creating at `#/create` (the season is the latest in `seasons`, never before this year), and league settings for its admin (name, max teams, a new join code).

**Before joining**, a signed-in user may `get` (never list) a short name in `leagues/{id}/teamCodes` and their own (missing) team doc, so the join form can check the name and whether they are already in. They may also list `leagues/{id}/teamLogos`, so the form shows which logos are taken.

## Assessment of the v1 code

### Already league-friendly
- Shared real-world data lives in its own collections: `clubs`, `players`, `meta/playerPool`, and later `rounds`, `games`, `gameStats` and `roundPoints`. They stay global.
- Roster logic is pure and has no Firestore paths (`src/app/core/roster.ts`, `player-filter.ts`, `season.ts`), so it carries over unchanged.
- The uniqueness pattern works the same per league: a reservation doc (`teamCodes/{CODE}`) written in the same batch and checked with `existsAfter`.
- Reads per league are small: a team list costs 1 read per team.

### Single-league assumptions (removed in Milestone 4)
| Before | Problem | Now |
|---|---|---|
| `fantasyTeams/{uid}` | One team per user, worldwide | `leagues/{leagueId}/teams/{uid}` |
| `teamCodes/{CODE}` | Short names unique worldwide | `leagues/{leagueId}/teamCodes/{CODE}` |
| `admins/{uid}`, `adminGuard`, `isAdmin()` in rules | One admin for everything | `admins/{uid}` = platform admins for shared data, plus `leagues/{id}.adminUids` per league |
| `config/season` | Mixes a real-world fact (`openingDay`) with league settings (`rosterLock`, `transferPhase`, `transferRound`, roster size) | `seasons/{year}` for facts, `leagues/{id}.settings` for settings |
| `FantasyTeamService` hard-codes paths and caches `myTeam` / `allTeams` | Global state, one league only | Services take a `leagueId`; caches are keyed by league |
| Routes `#/team`, `#/teams`, `#/admin` | No league in the URL | `#/l/:leagueId/team`, `#/l/:leagueId/teams`, `#/l/:leagueId/admin`; shared pages (`#/players`) stay global. The shared `#/admin` became `#/platform` in Milestone 5 |
| `ownership/{playerId}` (enforced by the rules since the owner-run transfer window) | Global, one league only | `leagues/{id}/ownership/{playerId}`, same rules |

## Target data model

### Global (platform admin writes, shared by all leagues)
- `admins/{uid}`: existence means platform admin (player import, rounds, games, stats, publishing). Their tools live in the platform admin console `#/platform` (Milestone 5).
- `clubs`, `players`, `meta/playerPool`: unchanged.
- `seasons/{year}`: `openingDay`.
- `config/scoring`: point values and `gamesCapPerRound`, shared by every league.
- `rounds`, `games`, `gameStats`, `roundPoints`, `playerTotals`: as in [data-model.md](data-model.md). Player points are computed once per round for everyone.

### Per league
- `leagues/{leagueId}`: `name`, `season` (year, for `seasons/{year}`), `ownerUid`, `adminUids` (list), `joinCode`, `teamCount`, `createdAt`, `archived` (optional, missing = false), `settings` (`rosterLock`, `transferPhase`, `transferRound`, `maxTeams` 2–20; later `draftType`: `offline` | `live`). Roster size stays fixed in the code.
- `leagues/{id}/teams/{uid}`: a fantasy team (`rosterV1`, `rosterV2`, roles, `reservation`, `seasonPoints`) plus the `joinCode` used to join.
- `leagues/{id}/teamCodes/{CODE}`: `{ uid }`, short names unique per league.
- `leagues/{id}/teamLogos/{logoId}`: `{ uid }`, logos unique per league. There are 20, so a league has at most 20 teams.
- `leagues/{id}/ownership/{playerId}`: `{ uid, reserved }`, so the rules can enforce one team per player. Already in use (globally) by the transfer window.
- `leagues/{id}/meta/reservations`: the pre-window turn order, a small version of the live draft's turn pattern.
- `leagues/{id}/draft/state`: the live draft (see below).
- `leagues/{id}/roundScores/{roundId_uid}`: points per round plus the roster snapshot used.
- `leagues/{id}/meta/standings`: one summary doc (team, points, G per round), so the league table costs 1 read.

### Per user and joining
- `users/{uid}`: `leagueIds` (list). "My leagues" costs 1 read. Updated in the same batch as joining or leaving.
- `leagueCodes/{CODE}`: `{ leagueId, name }`. Read by id only (`allow get`, never `list`), so codes can't be listed or guessed in bulk. The name shows the league on the join screen, since non-members can't read the league itself.

## Rules (implemented)
- `isPlatformAdmin()`: `exists(admins/$(uid))`. The platform admin can also write any league data, for repairs.
- `isLeagueAdmin(leagueId)`: the caller is in `adminUids`, or is the platform admin.
- `isMember(leagueId)`: `exists(leagues/$(leagueId)/teams/$(uid))`, or a league admin. Members read the league, its teams, ownership and meta docs. Only the platform admin lists leagues.
- **Create a league:** any signed-in user, with `ownerUid == uid`, `adminUids == [uid]`, `teamCount == 0`, valid settings, and `leagueCodes/{joinCode}` created in the same batch. A taken code fails, because code docs are create-only.
- **Join:** one batch that creates `leagues/{id}/teams/{uid}` (with `joinCode == league.joinCode`), reserves the short name in `leagues/{id}/teamCodes` and the logo in `leagues/{id}/teamLogos`, and moves `teamCount` up by one, up to `settings.maxTeams`. The app also adds the league to `users/{uid}.leagueIds`.
- **League admins** rename the league, change settings (never `maxTeams` below `teamCount`) and replace the join code (new `leagueCodes` doc, old one deleted). They enter the draft, fill in missing roles, run the transfer window (`meta/reservations`, `ownership`) and remove reservations, **in their own league only**. Only the platform admin changes `adminUids` (on `#/platform/leagues`).
- **Archived leagues** (`archived: true`, set by the platform admin) are read-only: members still read everything, but nobody else can join or write. In the rules, league admin writes go through `canRunLeague()`, and `lRostersOpen()` and `lTransferPhase()` treat an archived league as locked and closed.
- **Owners** keep today's rights over their own team: details until opening day (from `seasons/{league.season}`), roles while rosters are open, reservations and transfers in the window phases.
- Everything the rules read with `get()` counts as a read; a transfer swap still fits in one batch within the 1000-expression limit.

## App access (Milestone 9)
Built for v0.9.0 (`access.service.ts`, `#/access`, `#/platform/access`). Only people who got a code from the platform admin can play. Without it, the start page, players and points stay open.
- **Data (global):** `accessCodes/{CODE}` = `{ label, maxUses, uses, active, createdAt }`, written by the platform admin and read by id only, never listed. `access/{uid}` = `{ code, name, createdAt, blocked }`: it exists and is not blocked = access.
- **Using a code:** one batch that creates `access/{uid}` and raises `uses` by exactly one, while the code is active and below `maxUses` (the same pattern as `teamCount` when joining a league).
- **Enforced when** creating a league and creating a team in one. What members do in their own leagues doesn't change, so it costs no extra reads there.
- **Removing access** sets `blocked`, so the person can't use a code again, and can be undone. It stops them from joining or creating more leagues. It does not remove a team they already have.
- **Links:** `#/access/CODE` can carry a league too, so an invited person types nothing. A league link asks for the app code first if it is needed.
- **Limits:** Firebase can't stop someone from creating an account without a backend. An account without access can't do anything. A shared code can be passed on, so it has a limit and can be turned off.

### Clean start
**Done on 2026-12-18**, just before v0.9.0, with its rules already deployed. Of step 6, the clubs and players were imported on 2026-12-19; the season and the point values remain. Everything in the live project before this was test data, wiped once so nobody has to be given access afterwards.
- **Deleted:** every Firestore collection (leagues, teams, codes, users, clubs, players, seasons, scoring, rounds, games, stats and points) and every user in Authentication.
- **Kept:** the platform admin's Google account and its `admins/{uid}` doc.
- **Steps:**
  1. Tell the testers.
  2. Save a copy of the live data and the user list on the platform admin's computer. It holds personal data, so it is never committed, and it is deleted when the launch has gone well.
  3. Check the admin's user ID in both Authentication and `admins`.
  4. List what will be deleted, with counts, and let the platform admin approve it.
  5. Delete, then check that only the admin is left and can open `#/platform`.
  6. Import clubs and players, set the scoring and the season, and create the first app code.
- It can't be undone, and it must be done before the pilot season.

### Reset before the soft launch
**Done on 2026-12-30**, after the pilot and v1.3.0. No code or rules changed.
- **Deleted:** `leagues` with everything under them, `leagueCodes`, `users` (only the list of leagues, created again on joining), `seasons`, `rounds`, `games`, `gameStats`, `roundPoints`, `playerTotals` and `accessCodes`.
- **Kept:** all accounts in Authentication, `access`, `admins`, `clubs`, `players`, `meta/playerPool` and `config/scoring`. People who had access still have it, without a new code.
- **How:** a backup on the platform admin's computer, restored in the emulator to check it, the same deletion practised there, and then one `firestore:delete` per collection. Afterwards the documents to keep were compared with the backup.
- **Next:** the season comes first, since a league created before it exists gets this year's season. Then follow the [pilot checklist](pilot-checklist.md).

## Live draft (Milestone 12)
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
- Watch usage in the Firebase console; `#/platform/actions` shows what the admin's own browser has used.

Measured by `npm run rehearse` in a full league (20 teams, as in the pilot; 149 players, 12 rounds). Each page is the first one opened, so starting the app is included, and the user's team, whose logo is in the menu. "Rules" are the extra reads the security rules make to check that the reader is a member.

| What | Reads | Rules | Writes |
|---|---|---|---|
| League table | 29 | 5 | |
| My team | 8 | 4 | |
| Teams | 26 | 4 | |
| Players | 28 | 4 | |
| A player | 39 | 4 | |
| A long visit, every page | 57 | 9 | |
| **My team in the transfer window** | **153** | 7 | |
| Publishing a round | 54 | 2 | 21 |
| Publishing the whole season again | 518 | 24 | 245 |
| Starting the reservations | 1 | 1 | 122 |

Reads by the rules when something is saved are not counted. They are few, since people save much less than they read.

**The limit, roughly.** A busy day is counted as 3 visits to the table and one long visit per person:
- **An ordinary day:** about 170 reads per person, so the free quota is enough for **about 290 active people a day**. 20 people use 7 %.
- **The transfer window:** with My team opened 3 times more, about 650 reads per person, enough for **about 75 people a day**. 20 people use about 26 %.

So reads are the limit, and the transfer window comes first. Leagues of this size should not have their windows on the same days. Two ways to lower it, if more leagues join:
- My team in the window reads both every team and every `ownership` doc (124 of the 153). The teams already say who owns and has reserved whom, so the page could do without `ownership`.
- A summary doc per league with the teams' names and rosters would replace 20 reads by 1 on most pages.

## Migration (done)
In v0.4.0 the platform admin copied the single-league data (`fantasyTeams`, `teamCodes`, `ownership`, `config/season`, `config/reservations`) into `leagues/default` from the browser, with a one-off "Move to leagues" action. After it was verified, the app code for it and the rules for the old paths were removed, so those paths are now denied. Any old docs left in Firestore are unused and can be deleted in the Firebase console.

## Rules for new work
- Keep league-specific data and settings separate from real-world data.
- Don't add new global singletons for league state. Services take the league from `LeagueService` or an id.
- New collections that belong to a league should be designed as `leagues/{leagueId}/...` from the start.
