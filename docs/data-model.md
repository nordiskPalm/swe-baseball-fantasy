# Data model (Firestore)

Raw stats are kept separate from calculated points so scoring can be fixed and recomputed.

## Collections
- `admins/{uid}`: existence means admin. Checked by security rules.
- `config/scoring`: point value per stat, optional `gamesCapPerRound` (null = off).
- `config/season`: `season`, `transferWindowOpensAt`, `transferWindowClosesAt`, `transferRound`, `maxTransfers`.
- `clubs/{clubId}`: name, short name.
- `clubs/{clubId}` and `players/{playerId}` use stable IDs derived from the data (`clubId` = slug of the short name, `playerId` = `{clubId}-{slug of name}`), so re-importing updates instead of duplicating.
- `players/{playerId}`: name, clubId, `positions` (list such as `["P", "SS"]`, display and filters only), jersey (number or null), active. Players are never deleted, only set inactive.
- `meta/playerPool`: denormalized copy of all clubs and players (`clubs`, `players`, `updatedAt`), rewritten by the admin import. The player list reads only this doc (1 read).
- `rounds/{roundId}`: season, roundNumber, startDate, endDate, status (`open` | `scored`).
- `games/{gameId}`: roundId, date, homeClubId, awayClubId, status. Each game of a doubleheader is its own record.
- `playerGameStats/{gameId_playerId}`: gameId, roundId, playerId, raw batting/pitching stats, `battingPoints`, `pitchingPoints`.
- `playerRoundPoints/{roundId_playerId}`: `battingPoints`, `pitchingPoints`, `gamesPlayed`.
- `fantasyTeams/{teamId}`: ownerUid, name, `rosterV1` (list of `{ playerId, role }` where role is `P` (pitching) or `B` (batting), effective from round 1), `rosterV2` (same shape or null, effective from `transferRound`), `transfersUsed`, `seasonPoints`.
- `roundScores/{roundId_teamId}`: points for that round and a snapshot of the roster used.

## Rounds
- A round is a block of games, not a calendar week. The admin assigns each game to a round manually.
- This handles weekday+weekend double-schedules and weeks where some clubs do not play. Empty weeks are folded into the next round.
- Postponed games: pick one rule and document it in rules.md (counts in the round where it was actually played).

## Publish round (full recompute)
1. Sum `playerGameStats` for the round into `playerRoundPoints` (apply the games cap if enabled).
2. For each fantasy team, choose `rosterV2` if roundNumber >= `transferRound` and `rosterV2` is set, otherwise `rosterV1`. Sum each roster entry's round points for its role (`pitchingPoints` for `P`, `battingPoints` for `B`) into `roundScores`.
3. Recompute `fantasyTeams.seasonPoints` from all `roundScores`.
Use batched writes (max 500 per batch). Re-running Publish must give the same result.

## Transfer window
- Users can edit `rosterV2` only between `transferWindowOpensAt` and `transferWindowClosesAt`, enforced in security rules with `request.time`.
- Past rounds never change, because they use the roster snapshot stored in `roundScores`.

## Security rules principles
- Everyone signed in can read players, rounds, games, scores.
- Only admins write players, rounds, games, stats, points and config.
- Users can create and edit only their own fantasy team, and only roster fields within the allowed time windows.
