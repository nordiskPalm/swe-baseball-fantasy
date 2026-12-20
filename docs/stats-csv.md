# Stats CSV

For entering stats when no stats API is available. The platform admin chooses a game on `#/platform/stats` and imports its file into the stats table, where it can be corrected before saving. The table can also be filled in by hand; the same checks apply.

**One file per game, one row per player who played.** A row counts as a game played (G), also when every stat is 0, so leave out players who did not play. Example: [sample-stats.csv](../public/sample-stats.csv).

## Format
- The first row has the column names, in any order, upper or lower case.
- Comma or semicolon separated. Swedish Excel saves with semicolons.
- An empty value counts as 0. A stat without a column counts as 0 for everyone, with a warning.

| Column | Meaning |
|--------|---------|
| `player_id` | The player's ID on stats.baseboll-softboll.se, as in the player import (required) |
| `first_name`, `last_name`, `team_code` | Optional, only to make the file easier to read. Never used to find the player |
| `AB` | At bats |
| `H` | Hits, **including** doubles, triples and home runs |
| `2B`, `3B`, `HR` | Doubles, triples, home runs |
| `R`, `RBI` | Runs, runs batted in |
| `BB`, `HBP` | Walks and times hit by a pitch **as a batter** |
| `SB`, `CS` | Stolen bases, times caught stealing |
| `SO`, `GDP` | Strikeouts **as a batter**, times grounded into a double play |
| `IP` | Innings pitched: `5`, `5.1` (5⅓) or `5.2` (5⅔) |
| `K`, `ER` | Strikeouts and earned runs **as a pitcher** |
| `HA`, `BBA`, `HB` | Hits allowed, walks issued and batters hit **as a pitcher** |
| `W`, `L`, `SV` | 1 for the winning pitcher, the losing pitcher and a save; at most one of each per game |

`IP` may be written `5,1` in a semicolon separated file, but not in a comma separated one.

## Checks
Must be fixed in the file before it can be imported (shown with line numbers):
- a player who is not in the player list, or is in the file twice
- unknown, repeated or missing columns, or a row with more values than columns

Must be fixed in the table before it can be saved:
- a value that is not a whole number from 0, or an invalid `IP`
- `H` more than `AB`, or `2B` + `3B` + `HR` more than `H`
- more than one `W`, `L` or `SV`, or `W` and `L` for the same pitcher

Warnings: an inactive player, a player from a club that is not in the game, and a missing stat column.

## What is stored
Saving replaces all stats of the game, in `gameStats/{gameId}`. Singles are `H` − `2B` − `3B` − `HR`, and innings are stored as outs (5⅓ = 16). The names follow `config/scoring`; see `src/app/models/stats.ts`.
