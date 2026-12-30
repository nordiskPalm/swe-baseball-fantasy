# Game rules

Items marked TODO are open decisions.

The players read a short version on `#/rules` (texts `rules.*` and `faq.*` in `src/app/i18n/`). Change it there too when a rule changes. Its point values come from `config/scoring`.

The scoring table is **shared by all leagues**. Roster lock, roster size, transfers and the draft type become **per-league settings** with Milestone 4 (see [multi-league.md](multi-league.md)); the values below are the defaults.

## Scoring (points-based)
Per player per game. The platform admin sets the values on `#/platform/scoring`. These are the defaults, shown there as a cheat sheet (`DEFAULT_SCORING` in `src/app/models/scoring.ts`).

| Batting | Points |
|---------|--------|
| Single | 1 |
| Double | 2 |
| Triple | 3 |
| Home run | 4 |
| Run | 1 |
| Run batted in | 1 |
| Walk | 1 |
| Hit by pitch | 1 |
| Stolen base | 1 |
| Caught stealing | −1 |
| Strikeout | −1 |
| Grounded into double play | −1 |

| Pitching | Points |
|----------|--------|
| Out recorded (3 per inning) | 1 |
| Strikeout | 1 |
| Win | 4 |
| Save | 3 |
| Loss | −2 |
| Earned run | −2 |
| Hit allowed | −1 |
| Walk issued | −1 |
| Hit batter | −1 |

## Pilot season
The first season is a pilot with players from **all 5 teams in Elitserien**. It runs in a new league, created after the test data is wiped (Milestone 9).
- The admin imports all the teams and their players (see [data-model.md](data-model.md#importing-players)).
- Capacity: with unique ownership, the number of fantasy teams is at most active players ÷ 6 (149 players → 24 teams). The admin caps sign-ups accordingly. **The pilot has at most 20 teams**, which leaves 29 free agents for the transfer window. No league can have more than 20 teams, since there are 20 team logos.

## Rounds and uneven schedules
- Admin assigns games to rounds manually. Season total is the main standing; round scores are a breakdown.
- Default: plain sum of all games played in the round.
- Optional games cap (`gamesCapPerRound` in `config/scoring`): only a player's first N games in a round count. Off by default.
- Games played (G) is shown next to points everywhere except in the league table.
- Postponed games count in the round when they are played: the admin moves the game to that round.

## Two-way players
Most Swedish players both pitch and bat. A player has no fixed fantasy role. The draft picks players only; afterwards the owner chooses on **My team** whether each player counts for **pitching (P)** or **hitting (H)**.
- Only the chosen role's stats score for that team. Pitching stats score with the pitching table above, everything else with the hitting part.
- A player can be on a roster in one role only (not both a pitcher and a batter slot on the same team).
- Fielding positions on players are for display and filters only and never restrict picks.
- Roles are set by the owner until rosters lock (by default on opening day; see Rosters). If an owner never sets them, the admin sets them. After that they can change only during the transfer window, and a role change is free: it does not count as a transfer. The roster must still be 2 P + 4 B afterwards.

## Rosters
- Each user has one team with a name, a unique 3-letter short name and an optional slogan. It also has a logo, one of 20, that no other team in the league has, in two colours the owner chooses. All of this can be edited until opening day.
- 6 players: **2 pitchers (P) + 4 hitters (H)**. (In the data the hitting role is stored as `B`.)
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
