# Moving to fantasybaseboll.se

Done on 2026-12-21. The DNS is at Strato, which takes one A and one AAAA record per name, so the domain has one of GitHub's four addresses of each kind. The repository variable `BASE_HREF` is `/`.

The steps for the day the domain is bought. No new code is needed. The site is down for a few minutes between steps 3 and 4, so pick a quiet day, not a game day or the draft.

Good to know:
- `production` must have the setting `BASE_HREF` in `.github/workflows/deploy.yml`. It comes with the first release after v0.9.1.
- The old address sends people on to the new one, so links that are already shared keep working.
- Everyone has to log in again once, since the browser keeps logins per address. Accounts, teams and leagues are not affected.

## 1. Firebase, before anything else
- [ ] Firebase console → Authentication → Settings → **Authorized domains**: add `fantasybaseboll.se` and `www.fantasybaseboll.se`. Keep `nordiskpalm.github.io` for now. Without this, Google login fails on the new address.
- [ ] Google Cloud console → APIs & Services → Credentials → the browser key: if it is limited to certain websites, add `https://fantasybaseboll.se/*` and `https://www.fantasybaseboll.se/*`. If it has no such limit, do nothing.

## 2. DNS, at the company you bought the domain from
- [ ] GitHub → your own Settings → Pages → **Add a domain**. It gives you a TXT record to add, which stops others from using your domain on GitHub.
- [ ] Add these records, and remove any other A, AAAA or CNAME records for the same names (often a parking page):

| Type | Name | Value |
|---|---|---|
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| CNAME | `www` | `nordiskpalm.github.io` |

- [ ] Compare the addresses with [GitHub's own page](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site), in case they have changed.
- [ ] Wait until `dig fantasybaseboll.se +short` shows the four addresses. It can take from minutes up to a day.

## 3. GitHub
In the repository's Settings:
- [ ] Secrets and variables → Actions → **Variables** → New repository variable: `BASE_HREF` with the value `/`.
- [ ] Pages → **Custom domain**: `fantasybaseboll.se`, and save. From now on the site looks broken until step 4 is done.

## 4. Deploy again
- [ ] Actions → **Deploy to GitHub Pages** → Run workflow, on the branch `production`. Approve it if GitHub asks.
- [ ] Pages → turn on **Enforce HTTPS**, once GitHub allows it (the certificate can take up to an hour).

## 5. Test on the new address
On a phone and a computer:
- [ ] `https://fantasybaseboll.se` opens, and so does `https://www.fantasybaseboll.se`.
- [ ] The old address leads to the new one, also for a link into a league.
- [ ] Log in with Google, and with email and password.
- [ ] Ask for a new password, and use the link in the email.
- [ ] Copy an invite link in Ligaadmin: it starts with `https://fantasybaseboll.se/`.
- [ ] Reload on a page in the league.

## 6. Afterwards
- [ ] Change the address in `README.md`, `CLAUDE.md` and `docs/testchecklista.md`, and tick the domain in the README roadmap.
- [ ] Put the address in the repository's About box.

## If something goes wrong
Remove the custom domain under Pages, delete the variable `BASE_HREF` and run the deploy again. The site is then back on the old address.
