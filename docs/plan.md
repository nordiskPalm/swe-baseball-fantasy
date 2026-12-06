# Plan and roadmap

Goal #1: the app is hosted on GitHub Pages and uses only the free Firebase Spark plan. Target: playable before the next Swedish season starts.

## Milestone 0: Decisions and setup
- Points-based scoring (see rules.md). One global league for v1.
- GitHub repo, Firebase project, deploy pipeline. Note where stats are published (manual entry is fine for v1).

## Milestone 1: Live and login (goal #1)
- Angular app deployed via GitHub Actions to GitHub Pages.
- AngularFire connected; Google and/or email login; auth service and route guard.
- Mobile-friendly layout and hash routing.
- Done when: you can log in on the live URL (authorized domain `nordiskpalm.github.io` added in Firebase).

## Milestone 2: Player pool
- Collections `clubs`, `players` (name, club, position, jersey, active).
- Seed script from CSV/JSON. Player list with search and filters.
- Security rules: everyone reads, only admins write.

## Milestone 3: Fantasy teams and rosters
- Users create a fantasy team and pick a roster (salary cap or unique ownership, see rules.md). No live draft in v1.
- Rosters locked from opening day, one mid-season transfer window (see data-model.md).

## Milestone 4: Stats and scoring (manual admin entry)
- Admin creates rounds and games, enters per-game player stat lines, points are calculated on save.
- "Publish round" recomputes `playerRoundPoints`, `roundScores` and season totals.
- Done when: entering one game's stats updates the standings.

## Milestone 5: Standings and polish
- League table, team page, player page with points history and games played.
- Swedish/English toggle, loading/empty/error states, accessibility.

## Milestone 6: Soft launch
- Invite friends or a club's supporters, watch Firestore usage, fix rules and bugs, add rules/FAQ page.

## Later (v2)
Private leagues with invite codes, live snake draft, trades and waivers, automated stats import, head-to-head matchups, notifications.
