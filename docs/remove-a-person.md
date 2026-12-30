# Removing a person

For the platform admin, when someone asks to have their data removed. The request usually comes through their league's admin. `tests/rules/remove-person.rules-test.ts` does the same steps and checks that nothing is left.

Answer within a month, and tell the person when it is done. Make sure the request really comes from them: ask them to write from the email address they log in with.

## What is saved about someone

| Where | What |
|---|---|
| Firebase Authentication | Email, name, and a picture link from Google if they used it |
| `access/{uid}` | Name (or the email, if they gave no name) and the app code they used |
| `users/{uid}` | Which leagues they are in |
| `leagues/{id}/teams/{uid}` | Their team: name, short name, slogan, logo and players |
| `leagues/{id}/teamCodes/{CODE}` | Who has the short name |
| `leagues/{id}/teamLogos/{logo}` | Who has the logo |
| `leagues/{id}/ownership/…` | Which players their team has |
| `leagues/{id}/meta/standings` | The team's name and points |
| `leagues/{id}/roundScores/…`, `meta/reservations` | Points and turn order, by user ID only |

A user ID is a random code. Once the account is gone, nothing connects it to a person.

## 1. Find them
Firebase console → Authentication → Users: search for the email and copy the **User UID**.

Firestore Database → `users` → the document with that UID: `leagueIds` are their leagues. Write them down. If there is no such document, go to step 4.

## 2. Is the person admin of a league?
In the app: Platform → **Ligor**, open each of their leagues.
- [ ] If they are an admin, add another admin first and then remove them. A league needs at least one.
- [ ] If they created the league, replace their UID in `ownerUid` with the new admin's, in the console (`leagues/{id}`).

## 3. The team, in each league
**Is the transfer window open (Reservationer or Fönstret öppet)?** Wait until it is closed, or ask the league admin to close it.

**Before the season** (no round is published), take the team away:
- [ ] Console: open `leagues/{id}/teams/{uid}` and note `shortName` and `logo.id`. Delete the document.
- [ ] Console: delete `leagues/{id}/teamCodes/{shortName}` and `leagues/{id}/teamLogos/{logo.id}`. Otherwise no one else can take the logo.
- [ ] App: Platform → **Åtgärder**, for that league: run **Rätta antalet lag** and **Synka ägare av spelare**.

**During the season**, keep the team but not the person, so that the table and the other teams are not affected:
- [ ] Console: in `leagues/{id}/teams/{uid}`, change `name` to `Tidigare lag` and `slogan` to an empty text. If the short name says who they are, change that too, and replace the document in `teamCodes` with one with the new name.
- [ ] App: Platform → **Omgångar och matcher**: publish the latest round again. The old name then disappears from the table.

## 4. The account
- [ ] Console: delete `access/{uid}` and `users/{uid}`.
- [ ] Console → Authentication → Users: delete the account. Do this last: without it the person can't log in and create the data again.

## 5. Check
- [ ] Platform → **Tillgång**: the person is no longer in the list.
- [ ] The league's table and team list don't show the old name.
- [ ] Delete the messages about it, if they hold personal data you don't need.
