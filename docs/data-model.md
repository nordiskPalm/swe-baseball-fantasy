# Data model (Firestore)

Raw stats are kept separate from calculated points so scoring can be fixed and recomputed.

> **Current v1, single league.** This page describes the data as it is today. The target is many leagues, each with its own admin: see [multi-league.md](multi-league.md). Collections are tagged **(global)** if they stay shared by all leagues, or **(→ per league)** if they move under `leagues/{leagueId}` in Milestone 4. Design new league data per league from the start. Since Milestone 4, step 2 the app reads and writes the league paths; the single-league docs below are only read by the migration on `/admin` and are removed in step 4.

## Collections
- `admins/{uid}` **(global: platform admins; leagues add their own `adminUids`)**: existence means platform admin. Checked by security rules.
- `config/scoring` **(global)**: point value per stat, optional `gamesCapPerRound` (null = off).
- `config/season` **(→ split: `seasons/{year}` global, settings per league)**: `season`, `openingDay` (Timestamp; team details lock from then, unset = open), `rosterLock` (`auto` = draft picks and roles lock at `openingDay`, the default when unset; `locked`; `open` = never locked; set on the admin page), `rosterSize` (6), `pitcherSlots` (2), `batterSlots` (4), `transferPhase` (`closed` = the default when unset, `reservations` = the pre-window, or `open`; set on the admin page), `transferRound` (int from 1 or null: `rosterV2` counts from this round; set on the admin page), no transfer limit.
- `clubs/{clubId}` **(global)**: name, shortName.
- `clubs/{clubId}` and `players/{playerId}` use stable IDs derived from the data (`clubId` = slug of the short name, `playerId` = `{clubId}-{slug of name}`), so re-importing updates instead of duplicating.
- `players/{playerId}` **(global)**: name, clubId, `positions` (list such as `["P", "SS"]`, display and filters only), jersey (number or null), active. Players are never deleted, only set inactive.
- `meta/playerPool` **(global)**: denormalized copy of all clubs and players (`clubs`, `players`, `updatedAt`), rewritten by the admin import. The player list reads only this doc (1 read).
- `rounds/{roundId}` **(global)**: season, roundNumber, startDate, endDate, status (`open` | `scored`).
- `games/{gameId}` **(global)**: roundId, date, homeClubId, awayClubId, status. Each game of a doubleheader is its own record.
- `playerGameStats/{gameId_playerId}` **(global)**: gameId, roundId, playerId, raw batting/pitching stats, `battingPoints`, `pitchingPoints`.
- `playerRoundPoints/{roundId_playerId}` **(global)**: `battingPoints`, `pitchingPoints`, `gamesPlayed`.
- `fantasyTeams/{uid}` **(→ per league: `leagues/{id}/teams/{uid}`)**: the doc id is the owner's uid (one team per user). ownerUid, name (1–40 chars), `shortName` (3 letters A–Ö, uppercase, unique), `slogan` (0–80 chars, `''` = none), `createdAt`, `rosterV1` (list of 6 `{ playerId, role }` in draft order, where role is `P` (pitching), `B` (batting) or `null` (not chosen yet), effective from round 1), `rosterV2` (same shape or null, effective from `transferRound`), `transfersUsed`, `seasonPoints`. A roster's roles are complete with exactly `pitcherSlots` `P` and `batterSlots` `B` entries; scoring needs complete roles. `transfersUsed` = number of players in `rosterV2` who are not in `rosterV1` (role changes don't count), no limit. `reservation` (player id or null): a pre-window reservation not picked up yet.
- `teamCodes/{CODE}` **(→ per league)**: `{ uid }`. Reserves a team short name. Written in the same batch as the team, so two teams can never share a code; the old code is deleted when a team changes it.
- `ownership/{playerId}` **(→ per league)**: `{ uid, reserved }`. The player is on `uid`'s roster (`reserved: false`) or reserved by `uid` in the pre-window (`true`). No doc = free agent. A doc can only be created once, so in the transfer window the rules make sure no two teams have the same player. The admin syncs it from the rosters when the pre-window starts and when the window opens.
- `config/reservations` **(→ per league)**: `{ order, turn }`. The pre-window turn order (team ids, reverse standings) and whose turn it is. The team whose turn it is moves `turn` on by one.
- `fantasyTeams.reservation`: the reserved player id, until it is picked up or the admin removes it.
- Security rules check the roster shape: 6 entries, 6 distinct player ids, roles `P`/`B`/`null` with at most 2 `P` and 4 `B`. For the draft (entered by the admin) unique ownership and active players are checked by the admin page; in the transfer window the rules enforce them through `ownership`.
- `roundScores/{roundId_teamId}` **(→ per league)**: points for that round and a snapshot of the roster used.

## Rounds
- A round is a block of games, not a calendar week. The admin assigns each game to a round manually.
- This handles weekday+weekend double-schedules and weeks where some clubs do not play. Empty weeks are folded into the next round.
- Postponed games: pick one rule and document it in rules.md (counts in the round where it was actually played).

## Publish round (full recompute)
With many leagues, step 1 runs once for everyone (shared scoring), and steps 2–3 run for every league's teams. A per-league `meta/standings` doc is also written so the league table costs 1 read.

1. Sum `playerGameStats` for the round into `playerRoundPoints` (apply the games cap if enabled).
2. For each fantasy team, choose `rosterV2` if roundNumber >= `transferRound` and `rosterV2` is set, otherwise `rosterV1`. Sum each roster entry's round points for its role (`pitchingPoints` for `P`, `battingPoints` for `B`) into `roundScores`.
3. Recompute `fantasyTeams.seasonPoints` from all `roundScores`.
Use batched writes (max 500 per batch). Re-running Publish must give the same result.

## Draft and transfer window
- "Rosters open" below means: `rosterLock` is `open`, or it is `auto`/unset and it is before `openingDay`.
- The admin enters the draft (`rosterV1`, players only) while rosters are open. A re-draft keeps the roles of players who stay; new players get `null`.
- The owner then sets the roles of their own `rosterV1` while rosters are open: same players in the same order, exactly 2 `P` and 4 `B`.
- While rosters are locked the admin can set roles only for a team whose roles are not complete (same players, complete roles). Nothing else changes `rosterV1` then.
- Pre-window (`transferPhase` = `reservations`): on its turn a team writes one batch that creates `ownership/{playerId}` as `{ uid, reserved: true }`, sets `reservation` and moves `config/reservations.turn` on by one. Skipping only moves the turn. Reservations are final for the team; the admin removes them.
- Window open: the owner writes `rosterV2` (the full roster after transfers; it starts as a copy of `rosterV1`) and `transfersUsed`. Each save is **one swap per batch**: create the incoming player's `ownership` doc (or update the own reservation to `reserved: false`, clearing `reservation`), delete the dropped player's doc, update the team. The rules require every player on `rosterV2` to be the owner's in `ownership` after the batch. One swap per batch keeps each request within the rules' limit of 1000 evaluated expressions.
- `rosterV2` roles must be complete (2 `P` + 4 `B`); a swapped-in player takes the slot's role, and role changes are free.
- `transfersUsed` = the number of players in `rosterV2` who are not in `rosterV1` (no limit), checked by the rules.
- Once `rosterV2` is set, the players and roles of `rosterV1` are final.
- Past rounds never change, because they use the roster snapshot stored in `roundScores`.

## Security rules principles
- Everyone can read clubs, players and `meta/playerPool` (also logged out). Everyone signed in can read rounds, games, fantasy teams and scores.
- Only admins write clubs, players, rounds, games, stats, points and config.
- Users can create one fantasy team (doc id and `ownerUid` = their uid) and change only its name, short name and slogan, until `config/season.openingDay`. Signed-in users read all teams and team codes. Owners may only change the roles in their `rosterV1` (while rosters are open). Only admins write the players of `rosterV1`. Owners write `rosterV2`, `transfersUsed` and `reservation` only in the transfer window phases, checked against `ownership`.
