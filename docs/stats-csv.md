# Stats CSV

For entering stats when no stats API is available. The platform admin checks a file on `#/platform/stats`. Saving it comes in Milestone 6, together with rounds and games.

**One file per game, one row per player who played.** A row counts as a game played (G), also when every stat is 0, so leave out players who did not play. Example: [sample-stats.csv](../public/sample-stats.csv).

## Format
- The first row has the column names, in any order, upper or lower case.
- Comma or semicolon separated. Swedish Excel saves with semicolons.
- An empty value counts as 0. A stat without a column counts as 0 for everyone, with a warning.

| Column | Meaning |
|--------|---------|
| `clubShort` | The club's short name, as in the player import (required) |
| `name` | The player's name, as in the player import (required) |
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
Errors (with line numbers) must be fixed first:
- a player who is not in the player list, or is in the file twice
- a value that is not a whole number from 0, or an invalid `IP`
- `H` more than `AB`, or `2B` + `3B` + `HR` more than `H`
- more than one `W`, `L` or `SV`, or `W` and `L` for the same pitcher
- unknown, repeated or missing columns, or a row with more values than columns

Warnings: an inactive player, a missing stat column, and more than 2 clubs in the file.

## What is stored
Singles are `H` − `2B` − `3B` − `HR`, and innings are stored as outs (5⅓ = 16). The names follow `config/scoring`; see `src/app/models/stats.ts`.
