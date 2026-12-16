# Game rules

Items marked TODO are open decisions. Fill them in before Milestone 6 (stats and scoring).

The scoring table is **shared by all leagues**. Roster lock, roster size, transfers and the draft type become **per-league settings** with Milestone 4 (see [multi-league.md](multi-league.md)); the values below are the defaults.

## Scoring (points-based)
Per player per game. The values are entered by the platform admin on `#/platform/scoring`. TODO: set the values.

| Stat | Points |
|------|--------|
| Single | TODO |
| Double | TODO |
| Triple | TODO |
| Home run | TODO |
| Run (R) | TODO |
| RBI | TODO |
| Walk (BB) | TODO |
| Stolen base | TODO |
| Strikeout (batter) | TODO |
| Inning pitched (per out/inning) | TODO |
| Strikeout (pitcher) | TODO |
| Earned run | TODO |
| Win | TODO |
| Save | TODO |

## Pilot season
The first season is a pilot with players from **one club only**, so the game schedule is predictable while the game is tested. It runs as the `default` league.
- The admin imports only that club's players.
- Capacity: with unique ownership, the number of fantasy teams is at most active players ÷ 6 (e.g. 24 players → 4 teams). The admin caps sign-ups accordingly.

## Rounds and uneven schedules
- Admin assigns games to rounds manually. Season total is the main standing; round scores are a breakdown.
- Default: plain sum of all games played in the round.
- Optional games cap (`gamesCapPerRound` in `config/scoring`): only a player's first N games in a round count. TODO: decide whether to enable.
- Games played (G) is shown next to points everywhere.
- Postponed games: TODO (proposal: count in the round where they are actually played).

## Two-way players
Most Swedish players both pitch and bat. A player has no fixed fantasy role. The draft picks players only; afterwards the owner chooses on **My team** whether each player counts for **pitching (P)** or **batting (B)**.
- Only the chosen role's stats score for that team. Pitching stats score with the pitching table above, everything else with the batting part.
- A player can be on a roster in one role only (not both a pitcher and a batter slot on the same team).
- Fielding positions on players are for display and filters only and never restrict picks.
- Roles are set by the owner until rosters lock (by default on opening day; see Rosters). If an owner never sets them, the admin sets them. After that they can change only during the transfer window, and a role change is free: it does not count as a transfer. The roster must still be 2 P + 4 B afterwards.

## Rosters
- Each user has one team with a name, a unique 3-letter short name (shown in standings) and an optional slogan. These can be edited until opening day.
- 6 players: **2 pitchers (P) + 4 batters (B)**.
- Unique ownership: a player belongs to at most one fantasy team.
- Rosters are locked from opening day by default. The admin can change this per league on the admin page: lock now, or keep rosters open all season (for custom leagues).

## Draft
- Held before opening day, **offline** (in person or in a group chat). There is no in-app draft in v1.
- The league decides the draft order (suggestion: random order, snake format).
- The admin enters each team's 6 picks in the app. Picks have no role: the owner chooses roles on My team before rosters lock.

## Transfer window
One window in the middle of the season, in two phases. The admin moves between them on the admin page (Transfer window) and sets the round the new rosters count from (`transferRound`, under Season settings). Earlier rounds are scored with the draft rosters.

**1. Pre-window (reservations)**
- Teams take turns in **reverse order of the standings** (last place first; ties by name). On its turn a team reserves **1 free agent**, or skips.
- The app enforces the turn. The admin can skip a team that doesn't respond.
- A reservation is final for the team. Only the reserving team can pick up the player once the window opens.

**2. Transfer window (open)**
- Owners make their own transfers on My team. A transfer is one player out and one free agent (or their own reserved player) in. **There is no limit** on transfers.
- First come, first served. A dropped player is a free agent at once, and any team can pick them up.
- Role changes are free (see Two-way players). The roster must be 2 P + 4 B after each save.
- The admin can remove a reservation that was never picked up. The player then becomes a free agent for everyone.
- When the admin closes the window, the rosters after transfers are final.

**Other**
- Anyone who does not transfer keeps `rosterV1` for the whole season.
- Once a team's transfers are saved, its draft roster and roles are final.
- Trades between teams are planned for v2.
