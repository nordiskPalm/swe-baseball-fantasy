# Game rules

Items marked TODO are open decisions. Fill them in before Milestone 3/4.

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

## Rounds and uneven schedules
- Admin assigns games to rounds manually. Season total is the main standing; round scores are a breakdown.
- Default: plain sum of all games played in the round.
- Optional games cap (`gamesCapPerRound` in `config/scoring`): only a player's first N games in a round count. TODO: decide whether to enable.
- Games played (G) is shown next to points everywhere.
- Postponed games: TODO (proposal: count in the round where they are actually played).

## Two-way players
Most Swedish players both pitch and bat. A player has no fixed fantasy role: when picking a player for the roster, the user chooses whether that player counts for **pitching (P)** or **batting (B)**.
- Only the chosen role's stats score for that team. Pitching stats score with the pitching table above, everything else with the batting part.
- A player can be on a roster in one role only (not both a pitcher and a batter slot on the same team).
- Fielding positions on players are for display and filters only and never restrict picks.
- TODO (Milestone 3): whether a player's role can be changed in the transfer window, and whether that counts as a transfer.

## Rosters
- TODO: roster size and positions (e.g. pitchers, catcher, infielders, outfielders, flex).
- TODO: unique ownership or salary cap, and whether several teams may own the same player.
- Rosters are locked from opening day.

## Transfer window
- One window in the middle of the season. TODO: dates and `transferRound`.
- TODO: transfer limit (e.g. 3 to 5 players). Unused transfers do not carry over.
- Anyone who does not transfer keeps `rosterV1` for the whole season.
