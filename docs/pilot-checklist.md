# Pilot checklist: the 2027 season

What the platform admin and the league admin do, in order, from winter to the first table. Opening day is around 1 May 2027. Button names are in Swedish, as in the app.

Run `npm run rehearse` first. It plays a whole made-up season on your computer in a few seconds (see the [README](../README.md#season-rehearsal)).

## 1. The season
Platform → **Säsonger**
- [ ] Add 2027, before anyone creates the league. A league plays the latest season there is, so one created earlier gets 2026.
- [ ] Set opening day (**premiär**) when the schedule is out. Until then it can be empty: teams and roles are then open.
- **Check:** the list shows 2027 with the right date. Team names, rosters and roles lock at that moment.

## 2. Point values
Platform → **Poängsystem**
- [ ] Fill in every value (**Fyll i förslagen** gives the suggestions in [rules.md](rules.md)), and save. No round can be published until all are filled in.
- **Check:** the page **Regler och frågor** shows the same values.

## 3. Players for 2027
Platform → **Spelarimport**. The players in the app now are from 2026.
- [ ] Import the 2027 file from the stats site, as late as you can before the draft. Add the teams file if a club is new or has a new name.
- [ ] Read the preview. Players missing from the file become inactive and can't be drafted.
- **Check:** **Spelare** shows 5 clubs and the right number of players. Note the number of active players: it decides how many teams fit (step 5).

## 4. App code
Platform → **Tillgång**
- [ ] Create a code for as many people as you will invite, plus a few.
- **Check:** open the copied link in a private window. It asks you to log in and then takes the code.

## 5. The league
- [ ] Create the league (**Skapa en liga**). The one who creates it is its admin.
- [ ] Ligaadmin: set **Högsta antal lag** to **20**. New leagues allow 12, and 20 is the most: there are 20 team logos.
- **Why 20:** each team takes 6 players, and what is left is what the transfer window has to offer. Count again if the number of active players changes.

| Teams | Free agents left of 149 players |
|---|---|
| 20 | 29 |
| 18 | 41 |
| 16 | 53 |

- **Check:** Ligaadmin shows 0 / 20, and Platform → **Ligor** shows the league with season 2027.

## 6. Invitations
- [ ] Send a link from Platform → **Tillgång**, with the league chosen under **Länken leder till**. It holds both codes. The link in Ligaadmin holds only the league's code, for people who already have access.
- [ ] Say when the draft is, and that team names and logos can be changed until opening day.
- **Check:** the number of teams in Ligaadmin goes up. Make sure one person you know gets all the way through before you invite everyone.

## 7. Draft
Ligaadmin → **Draft**, before opening day.
- [ ] Draft in person or in a group chat, and enter the picks as you go. A team can be saved when it has 6 players. Save after every few teams, so little is lost if something goes wrong.
- [ ] Tell everyone to choose roles on **Mitt lag**: 2 Pitching and 4 Hitting.
- **Check:** every team says **Sparad** and, before opening day, **Roller valda**. The league admin can fill in missing roles later, also after opening day. A player without a role gets 0 points.

## 8. The schedule
Platform → **Omgångar och matcher**
- [ ] Add the first rounds and their games. Postponed games move to the round when they are played.
- **Check:** each game is in the right round, with the right clubs.

## 9. The first round
- [ ] After the games: Platform → **Statistik**, one game at a time. Read the warnings before you save.
- [ ] When every game has stats: **Publicera omgång**, under Omgångar och matcher.
- **Check:**
  - The result says the right number of games, 0 games without stats and 0 teams without all roles.
  - Add up one team by hand from the box scores, and compare it with **Tabell**.
  - Mistakes are fixed by saving the stats again and publishing again. Publishing twice never counts anything twice.

## 10. The transfer window (mid-season)
Ligaadmin → **Säsongens inställningar** and **Transferfönster**
- [ ] Set the round the new rosters count from, and publish every round before the window first: the table decides the order.
- [ ] Start the reservations, then open the window, then close it.
- **Check:** this is when the app reads the most (see below). Look at the usage once a day.

## Watching the usage
The free plan allows 50,000 reads, 20,000 writes and 20,000 deletes a day, for all leagues together. If it runs out, the app stops loading data until the next day (midnight in California, 9 in the morning in Sweden). Nothing is lost and nothing costs money.

- Firebase console → Firestore Database → **Usage**. There is a link under Platform → **Åtgärder**.
- Look every day in the first week, after the draft and during the transfer window. After that once a week.
- **Normal** for 20 teams is a few thousand reads a day, and up to about 18,000 in the transfer window.
- **Over 25,000 reads a day:** find out why before you invite more people. The numbers per page are in [multi-league.md](multi-league.md#free-tier-budget).
