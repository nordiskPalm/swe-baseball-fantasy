# Game rules

Items marked TODO are open decisions. Fill them in before Milestone 5.

The scoring table is **shared by all leagues**. Roster lock, roster size, transfers and the draft type become **per-league settings** with Milestone 4 (see [multi-league.md](multi-league.md)); the values below are the defaults.

## Scoring (points-based)
Per player per game. TODO: set the values.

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
- One window in the middle of the season. The admin opens and closes it on the admin page (Season settings) and sets the round the new rosters count from (`transferRound`). Earlier rounds are scored with the draft rosters.
- At most **2 transfers** per team. A transfer is one player out and one free (unowned) player in. Unused transfers do not carry over.
- Free players are picked in **reverse order of the standings** when the window opens (last place picks first). The admin enters the picks. A player dropped by a team earlier in the order can be picked by a team later in the order.
- Role changes in the window are free (see Two-way players).
- Anyone who does not transfer keeps `rosterV1` for the whole season.
- Once a team's transfers are saved, its draft roster and roles are final.
