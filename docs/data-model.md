# Data model (Firestore)

Raw stats are kept separate from calculated points so scoring can be fixed and recomputed.

> **Many leagues (since Milestone 4).** Collections are tagged **(global)** when they are real-world data shared by all leagues (written by the platform admin), or **(per league)** when they live under `leagues/{leagueId}`. The league docs themselves (`leagues`, `leagueCodes`, `users`) and the rules are described in [multi-league.md](multi-league.md). Design new league data per league from the start.

## Collections
- `admins/{uid}` **(global: platform admins; leagues add their own `adminUids`)**: existence means platform admin. Checked by security rules.
- `config/scoring` **(global)**, set on `#/platform/scoring`: point values in `batting` (`single`, `double`, `triple`, `homeRun`, `run`, `rbi`, `walk`, `hitByPitch`, `stolenBase`, `caughtStealing`, `strikeout`, `groundedIntoDoublePlay`) and `pitching` (`out` = per out recorded, `strikeout`, `win`, `save`, `loss`, `earnedRun`, `hitAllowed`, `walkIssued`, `hitBatter`), and `gamesCapPerRound` (whole number from 1, or null = off). No doc = not set yet.
- `seasons/{year}` **(global)**, set on `#/platform/seasons`: `openingDay` (Timestamp; team details lock from then, unset = open). A league plays the season in `leagues/{id}.season`.
- `leagues/{id}.settings` **(per league)**, set on the league admin page: `rosterLock` (`auto` = draft picks and roles lock at `openingDay`, the default; `locked`; `open` = never locked), `transferPhase` (`closed` = the default, `reservations` = the pre-window, or `open`), `transferRound` (int from 1 or null: `rosterV2` counts from this round), `maxTeams` (2–20: every team has a logo of its own). Roster size is fixed in the code: 6 players, 2 pitching (`P`) and 4 batting (`B`); no transfer limit.
- `clubs/{clubId}` **(global)**: name, shortName.
- `clubs/{clubId}` and `players/{playerId}` use the IDs of stats.baseboll-softboll.se (`team_id` and `player_id`, as strings), so re-importing updates instead of duplicating. Names are not unique: never match players by name. See [Importing players](#importing-players).
- `players/{playerId}` **(global)**: name (first and last), firstName, lastName, clubId, `positions` (list such as `["P", "SS"]`, display and filters only), jersey (number or null), active, `bats` (`R`, `L` or `S`), `throws` (`R` or `L`), `sourceUrl` (the player's page on the stats site). Players are never deleted, only set inactive.
- `meta/playerPool` **(global)**: denormalized copy of all clubs and players (`clubs`, `players`, `updatedAt`), rewritten by the admin import. The player list reads only this doc (1 read).
- `rounds/{season}-{number}` **(global)**, set on `#/platform/games`: season, number, `startDate` and `endDate` (`YYYY-MM-DD`, informative only), `revision` (goes up by one when a game or its stats change the points), `publishedRevision` and `publishedAt` (null = never published). The round has changed since it was published when the two revisions differ.
- `games/{gameId}` **(global)**, set on `#/platform/games`: season, roundId, `startsAt` (Timestamp), homeClubId, awayClubId, status (`scheduled`, or `played` once it has stats). Each game of a doubleheader is its own record. A postponed game is moved to the round when it is played.
- `gameStats/{gameId}` **(global)**: `lines`, the raw batting and pitching stats by player id (the shape in `src/app/models/stats.ts`, also read from the [stats CSV](stats-csv.md)). One doc per game, so a game costs 1 read and is always replaced as a whole. No points here.
- `roundPoints/{roundId}` **(global)**: `players`, by player id: `batting`, `pitching` (points) and `games`. Written by Publish, one doc per round.
- `accessCodes/{CODE}` **(global)**: an app code (8 characters): `label` (0–40 chars, for the platform admin), `maxUses` (1–500), `uses`, `active`, `createdAt`. Read by id only, listed by the platform admin.
- `access/{uid}` **(global)**: someone who used a code: `code`, `name` (shown to the platform admin), `createdAt`, and `blocked` (set by the platform admin, missing = false). Needed to create or join a league. Created in the same batch as `uses + 1`. Blocking keeps the doc, so the person can't use a code again.
- `playerTotals/{season}` **(global)**: `season`, `rounds` (the round numbers included) and `players`, by player id: `batting`, `pitching` (points) and `games`. Written by Publish, always summed from all the season's `roundPoints`. Season points in 1 read.
- `leagues/{id}/teams/{uid}` **(per league)**: the doc id is the owner's uid (one team per user per league). ownerUid, name (1–40 chars), `shortName` (3 letters A–Ö, uppercase, unique in the league), `slogan` (0–80 chars, `''` = none), `logo` (`{ id, main, secondary }`: a drawing and two colours from the lists in `src/app/core/team-logo.ts`; only pairs with at least 3:1 contrast; the rules require it, so only teams from before v1.3.0 can lack it, until their next edit), `createdAt`, `rosterV1` (list of 6 `{ playerId, role }` in draft order, where role is `P` (pitching), `B` (batting) or `null` (not chosen yet), effective from round 1), `rosterV2` (same shape or null, effective from `transferRound`), `transfersUsed`, `seasonPoints`, `joinCode` (the code the team joined with, checked by the rules). A roster's roles are complete with exactly 2 `P` and 4 `B` entries; scoring needs complete roles. `transfersUsed` = number of players in `rosterV2` who are not in `rosterV1` (role changes don't count), no limit. `reservation` (player id or null): a pre-window reservation not picked up yet.
- `leagues/{id}/teamCodes/{CODE}` **(per league)**: `{ uid }`. Reserves a team short name. Written in the same batch as the team, so two teams in a league can never share a code; the old code is deleted when a team changes it.
- `leagues/{id}/teamLogos/{logoId}` **(per league)**: `{ uid }`. Reserves a logo in the same way, so two teams in a league never have the same one. The colours are not unique.
- `leagues/{id}/ownership/{playerId}` **(per league)**: `{ uid, reserved }`. The player is on `uid`'s roster (`reserved: false`) or reserved by `uid` in the pre-window (`true`). No doc = free agent. A doc can only be created once, so in the transfer window the rules make sure no two teams have the same player. The league admin syncs it from the rosters when the pre-window starts and when the window opens.
- `leagues/{id}/meta/reservations` **(per league)**: `{ order, turn }`. The pre-window turn order (team ids, reverse standings) and whose turn it is. The team whose turn it is moves `turn` on by one.
- `teams/{uid}.reservation`: the reserved player id, until it is picked up or the admin removes it.
- Security rules check the roster shape: 6 entries, 6 distinct player ids, roles `P`/`B`/`null` with at most 2 `P` and 4 `B`. For the draft (entered by the league admin) unique ownership and active players are checked by the draft board; in the transfer window the rules enforce them through `ownership`.
- `leagues/{id}/roundScores/{roundId}` **(per league)**: season, number and `teams`, by team id: `points`, `games`, `source` (`rosterV1` or `rosterV2`) and `roster`, the roster used with each player's points and games. One doc per round for the whole league.
- `leagues/{id}/meta/standings` **(per league)**: `season`, `rounds` (published round numbers) and `teams` in table order: name, short name, logo, rank (shared when points are equal), points, games, and points (`rounds`) and games (`roundGames`) per round, and `players`: the points and games each player has given the team (also those who have left it), in the role and rounds that counted. The league table, and the player totals on My team, in 1 read. Only Publish writes it; league admins can't.

## Importing players
The platform admin imports on `#/platform/players`, with a preview before anything is written (`src/app/core/player-import.ts`). The files are roster exports from stats.baseboll-softboll.se, as CSV (a byte order mark is fine, comma or semicolon separated). Examples: [sample-teams.csv](../public/sample-teams.csv) and [sample-players.csv](../public/sample-players.csv).

- **Teams:** `team_id`, `team_code`, `name`. Other columns are ignored. Needed when a club is new or renamed. May be imported in the same run as the players.
- **Players:** `player_id`, `first_name`, `last_name`, `team_id`, `team_code`, `jersey_number` (empty or 0 = unknown, stored as null), `positions` (slash-separated), `bats`, `throws`, `source_url`. Other columns are ignored.
- **Birth years** are never stored or shown. The real files contain them, so keep the files in `data/`, which git ignores.
- **Rows with errors** are skipped and listed with their line. The players on them keep what they had. If a row has no readable `player_id`, nobody is set inactive.
- **Players missing from the file** become inactive. Always import the full list, not one club at a time.
- Only `clubs`, `players` and `meta/playerPool` are written, never rosters or roles.

## Rounds
- A round is a block of games, not a calendar week. The admin assigns each game to a round manually.
- This handles weekday+weekend double-schedules and weeks where some clubs do not play. Empty weeks are folded into the next round.
- Postponed games: pick one rule and document it in rules.md (counts in the round where it was actually played).

## Publish round (full recompute)
Run by the platform admin on `#/platform/games` (`src/app/core/publish.service.ts`, with the calculations in `points.ts`). Running it again gives the same result.

1. Calculate `roundPoints` from the `gameStats` of the round's games, by start time (with a games cap, only a player's first N games count; `games` is the number that counted).
2. Sum the season's `roundPoints` into `playerTotals`.
3. For every league of the season that is not archived, in one batch per league:
   - Score each team in `roundScores`: `pitching` points for role `P`, `batting` points for `B`, 0 without a role. `rosterV2` counts if it is set and the round is `transferRound` or later, otherwise `rosterV1`.
   - Set each team's `seasonPoints` and `meta/standings` from all `roundScores`.
4. Set the round's `publishedRevision` and `publishedAt`, only if every league succeeded. The revision is read before the stats, so a change made while publishing shows as "Changed since published".

**Rosters of past rounds:** publishing again uses the roster saved in `roundScores`, so later roster changes don't change history. Today's roster is used instead if the saved one had incomplete roles, if the other roster counts now because `transferRound` changed, or if the admin asks for it (to fix a wrongly entered draft).

**After changing the point values,** "Publish all rounds again" recalculates the published rounds of the chosen season.

## Leaderboards
Two lists on the league's standings page: the players with the most batting points and the most pitching points. Top 5, expandable to 10, for the season (default) or one round. Each row shows rank, player, club, fantasy team (or "Free agent"), points and games played (G).

- **Reads:** 1 for the season (`playerTotals`), and 1 `roundPoints` doc per round opened. Names come from `meta/playerPool`. Fantasy teams come from the cached team list (1 read per team, shared with the Teams page).
- **Who is listed:** every player with more than 0 points, owned or not. A two-way player can be on both lists, whichever role their fantasy team uses.
- **Ties:** equal points share a rank, ordered by fewer games, then name. The list still stops at 5 or 10 rows.
- **Fantasy team:** today's owner, also when showing an old round.
- Rounds published before v0.7.0 need "Publish all rounds again" once.

## Player page and player list
- `#/players/:id` (public) reads the season's `roundPoints` (1 read per published round, kept for the visit). Opening a round reads its `games` and their `gameStats` (2 reads per game) and shows the stats with their points.
- The player list reads `playerTotals` (1 read) and can be sorted by points.
- The season is the open league's, else this year's if it is in `seasons`, else the latest.

## Start page
- Logged in, `#/` shows the current league (`src/app/pages/home/`, with the choices in `src/app/core/home.ts`). During the season: `meta/standings` (1 read), and the latest round's `roundPoints` and `roundScores` (1 read each, kept for the visit). The team that had a player comes from `roundScores`, so it is the one the round counted for.
- The user's own team (1 read) is only read before the first round and in the transfer window.

## Draft and transfer window
- "Rosters open" below means: `rosterLock` is `open`, or it is `auto`/unset and it is before `openingDay`.
- The admin enters the draft (`rosterV1`, players only) while rosters are open. A re-draft keeps the roles of players who stay; new players get `null`.
- The owner then sets the roles of their own `rosterV1` while rosters are open: same players in the same order, exactly 2 `P` and 4 `B`.
- While rosters are locked the admin can set roles only for a team whose roles are not complete (same players, complete roles). Nothing else changes `rosterV1` then.
- Pre-window (`transferPhase` = `reservations`): on its turn a team writes one batch that creates `ownership/{playerId}` as `{ uid, reserved: true }`, sets `reservation` and moves `meta/reservations.turn` on by one. Skipping only moves the turn. Reservations are final for the team; the league admin removes them.
- Window open: the owner writes `rosterV2` (the full roster after transfers; it starts as a copy of `rosterV1`) and `transfersUsed`. Each save is **one swap per batch**: create the incoming player's `ownership` doc (or update the own reservation to `reserved: false`, clearing `reservation`), delete the dropped player's doc, update the team. The rules require every player on `rosterV2` to be the owner's in `ownership` after the batch. One swap per batch keeps each request within the rules' limit of 1000 evaluated expressions.
- `rosterV2` roles must be complete (2 `P` + 4 `B`); a swapped-in player takes the slot's role, and role changes are free.
- `transfersUsed` = the number of players in `rosterV2` who are not in `rosterV1` (no limit), checked by the rules.
- Once `rosterV2` is set, the players and roles of `rosterV1` are final.
- Past rounds never change, because they use the roster snapshot stored in `roundScores`.

## Security rules principles
- Everyone can read clubs, players, `meta/playerPool` and `seasons` (also logged out). Only the platform admin writes them, and `rounds`, `games`, `gameStats`, `roundPoints`, `playerTotals` and `config/scoring`, which are public too.
- A league and everything under it is read by its members only (a team in it, its admins, the platform admin).
- Users join a league with its code by creating one team (doc id and `ownerUid` = their uid) and change only its name, short name, slogan and logo, until opening day. Owners may only change the roles in their `rosterV1` (while rosters are open). Only league admins write the players of `rosterV1`. Owners write `rosterV2`, `transfersUsed` and `reservation` only in the transfer window phases, checked against `ownership`.
