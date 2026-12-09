# Multiple leagues (target architecture)

The end goal is a web app for **many leagues**, each with its own admin, and a **live draft**. v1 was built for one league. This document records what already fits, what has to change, and the target design that new work should aim for. The work itself is Milestone 4 in the [README roadmap](../README.md#roadmap).

## Decisions
- **Anyone signed in can create a league.** The creator becomes its admin and invites others with a join code.
- **One user can be in several leagues**, with one team per league.
- **Real-world data and scoring are shared.** The player pool, rounds, games, raw stats, the scoring table and player points are the same for every league. The platform admin enters them and points are computed once.
- **Each league decides its own game settings:** roster lock, roster size, transfers and draft type.
- The pilot season runs as a league with the id `default`.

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
| `admins/{uid}`, `adminGuard`, `isAdmin()` in rules | One admin for everything | `platformAdmins/{uid}` for shared data, plus `leagues/{id}.adminUids` per league |
| `config/season` | Mixes a real-world fact (`openingDay`) with league settings (`rosterLock`, `transferPhase`, `transferRound`, roster size) | `seasons/{year}` for facts, `leagues/{id}.settings` for settings |
| `FantasyTeamService` hard-codes paths and caches `myTeam` / `allTeams` | Global state, one league only | Services take a `leagueId`; caches are keyed by league |
| Routes `#/team`, `#/teams`, `#/admin` | No league in the URL | `#/l/:leagueId/team`, `#/l/:leagueId/teams`, `#/l/:leagueId/admin`; shared pages (`#/players`) stay global |
| `ownership/{playerId}` (enforced by the rules since the owner-run transfer window) | Global, one league only | `leagues/{id}/ownership/{playerId}`, same rules |

## Target data model

### Global (platform admin writes, shared by all leagues)
- `platformAdmins/{uid}`: existence means platform admin (player import, rounds, games, stats, publishing). Their tools live in the platform admin console `#/platform` (Milestone 5).
- `clubs`, `players`, `meta/playerPool`: unchanged.
- `seasons/{year}`: `openingDay`.
- `config/scoring`: point values and `gamesCapPerRound`, shared by every league.
- `rounds`, `games`, `playerGameStats`, `playerRoundPoints`: as in [data-model.md](data-model.md). Player points are computed once per round for everyone.

### Per league
- `leagues/{leagueId}`: `name`, `season`, `ownerUid`, `adminUids` (list), `createdAt`, `settings` (`rosterLock`, `rosterSize`, `pitcherSlots`, `batterSlots`, `transferPhase`, `transferRound`, `draftType`: `offline` | `live`), `teamCount`.
- `leagues/{id}/teams/{uid}`: the current `fantasyTeams` doc, unchanged inside (`rosterV1`, `rosterV2`, roles, `seasonPoints`).
- `leagues/{id}/teamCodes/{CODE}`: `{ uid }`, short names unique per league.
- `leagues/{id}/ownership/{playerId}`: `{ uid, reserved }`, so the rules can enforce one team per player. Already in use (globally) by the transfer window.
- `leagues/{id}/reservations`: the pre-window turn order (`config/reservations` today), a small version of the live draft's turn pattern.
- `leagues/{id}/draft/state`: the live draft (see below).
- `leagues/{id}/roundScores/{roundId_uid}`: points per round plus the roster snapshot used.
- `leagues/{id}/meta/standings`: one summary doc (team, points, G per round), so the league table costs 1 read.

### Per user and joining
- `users/{uid}`: `leagueIds` (list). "My leagues" costs 1 read. Updated in the same batch as joining or leaving.
- `leagueCodes/{CODE}`: `{ leagueId }`. Read by id only (`allow get`, never `list`), so codes can't be listed or guessed in bulk.

## Rules sketch
- `isPlatformAdmin()`: `exists(platformAdmins/$(uid))`.
- `isLeagueAdmin(leagueId)`: `request.auth.uid in get(leagues/$(leagueId)).data.adminUids`.
- `isMember(leagueId)`: `exists(leagues/$(leagueId)/teams/$(uid))`. Members read the league, its teams, scores and draft.
- **Create a league:** any signed-in user, with `ownerUid == adminUids[0] == uid`. Also written in the same batch: their `users/{uid}.leagueIds`, plus a `leagueCodes/{CODE}` created only if it doesn't exist yet.
- **Join:** create `leagues/{id}/teams/{uid}` with a `joinCode` field. The rules check `get(leagueCodes/$(code)).data.leagueId == leagueId`, the same team and short-name rules as today, and the league's team cap. The team doc keeps `joinCode`, which does no harm: only members can read it, and they know the code anyway.
- League admins write `rosterV1` and `rosterV2`, `settings` and draft control fields for **their** league only. Owners keep today's rights over their own team (name and roles while open).
- Everything the rules read with `get()` counts as a read, so keep those lookups to 1–2 per write.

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
There is no backend, so the migration is an admin-triggered action in the browser:
1. Create `leagues/default` from the current `config/season` settings, with today's admins as `adminUids`.
2. Copy each `fantasyTeams/{uid}` to `leagues/default/teams/{uid}`, and `teamCodes` to `leagues/default/teamCodes`. Write `ownership` docs from the rosters and `users/{uid}.leagueIds`.
3. Move the real-world fields of `config/season` to `seasons/{year}`, and copy `admins` to `platformAdmins`.
4. Switch the app and rules to the new paths, then remove the old collections once verified.

## Rules for new work until then
- Keep league-specific data and settings separate from real-world data, even while the paths are still global.
- Don't add new global singletons for league state. Pass ids into services, so a `leagueId` can be added later.
- New collections that belong to a league should be designed as `leagues/{leagueId}/...` from the start.
