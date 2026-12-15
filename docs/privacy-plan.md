# Repo privacy plan

This is a plan only. Do not change visibility, force-push, or rewrite history until Josh says to. Rally 2.0 stays on `rally-v2`. Nothing here merges to `main` or redeploys GitHub Pages.

## What is public today

Checked against the GitHub API on 2026-12-14:

- `joshrjohnson1988-afk/rally` is public, `has_pages` is true, `forks_count` is 0. `GET /repos/joshrjohnson1988-afk/rally/forks` returned an empty list.
- `origin/main` still contains `examples/josh-family-challenge.json`. Commits that introduced the personal baseline are `8b55308` and `b33e602`. `rally-v2` removes that file (`f9d65db` and later).
- The live site `https://joshrjohnson1988-afk.github.io/rally/` serves the built app. `/rally/examples/` returns 404. The production bundle that was audited does not contain the name or `213.6`.
- Actions artifacts are four `github-pages` artifacts (the `dist` upload). The Pages workflow checks out the repo, builds `dist`, and uploads only `dist`. It does not print the example JSON.
- One Actions cache exists: the npm cache on `refs/heads/main` (`node-cache-Linux-x64-npm-…`). That is the dependency cache, not an export of logs or photos.

Anyone who cloned the public repo before a visibility change can still have those commits locally. Making the repo private does not erase clones that already exist, and it does not remove copies that were already downloaded. A private repo only stops new visitors from browsing the history.

## GitHub Pages if the repo becomes private

From GitHub’s docs ([What is GitHub Pages?](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) and [Configuring a publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)):

- GitHub Free can publish Pages only from a public repository. A personal account on the Free plan loses Pages from this repo if it becomes private.
- GitHub Pro (personal, about $4/month) can publish Pages from a private repository. The published site stays public. GitHub’s warning: Pages sites are publicly available even when the repository is private. A truly private Pages site needs an organization on GitHub Enterprise Cloud. Pro does not do that.

So “make the repo private and keep the current github.io URL on the Free plan” does not work. Paying for Pro keeps a public website while hiding the git history from people who are not collaborators.

## Cheapest clean option

The capture API is already a Cloudflare Worker. Put the static app on Cloudflare as well, on the free tier, and then the GitHub repo can be private without paying GitHub for Pages.

Two free ways, both able to deploy from a private GitHub repo or from your machine with Wrangler:

- Cloudflare Workers static assets: `wrangler deploy` the Vite `dist` next to the capture worker (or as a second worker). No GitHub Pro fee.
- Cloudflare Pages: connect the private repo, or upload `dist` with Wrangler. The free plan covers a personal project site.

Recommendation: Workers static assets or Pages on the same Cloudflare account as the capture worker. Keep using the household passphrase for the API. Do not put the Gemini key in the static site. After that host works, the github.io site can be turned off. Turning it off is a separate, explicit step. This plan does not do it.

A private repo alone hides the current source and history from new visitors. It does not hide the github.io site, and it does not delete clones or the Pages artifacts already stored by GitHub. That is why a history rewrite is optional once the repo is private: the public can no longer browse the commits, which was the main exposure. Rewrite only if you also want the objects gone from GitHub’s copy of the repo.

## FatSecret food diary — flag for review

Food search calls FatSecret with OAuth 1.0 (consumer key and secret on the worker). Their published storage rule says only `food_id` and `serving_id` may be kept indefinitely. Other fields, including calories, must be dropped or requested again within 24 hours unless they are marked storable.

Rally stores `food_id` and `serving_id` on the logged row. It also stores the calories and macros Josh confirmed, on that private diary entry, as his own log of what he ate. That copy stays in IndexedDB on his phone. It is not a shared catalog and it is not sent back to FatSecret. This is the reading we are using. It is stricter than Nutritionix, which explicitly allows a personal food log, and it should be confirmed with FatSecret before the household depends on it. Attribution stays in the Eat screen: “Powered by fatsecret Platform API”.

USDA FoodData Central is public domain (CC0); the screen cites it. Open Food Facts is ODbL: the screen links the project, and Rally does not republish their database.

## Safeguards already on rally-v2

- `.gitignore` ignores `.env`, `.env.*`, `.dev.vars`, `.dev.vars.*`, `.wrangler`, `*.rally-backup.json`, `rally-backup-*.json`, `photos/`, and `*.heic`.
- `npm run lint` runs `scripts/check-repo.mjs`. It fails if a tracked or about-to-be-committed file is a backup, a `.env` / `.dev.vars`, a photo outside `fixtures/capture/`, if `examples/` contains `Josh` or `213.6`, or if a source file matches an API-key or private-key pattern. `SETUP.md` is allowed to mention the variable names.
- `.github/workflows/check.yml` runs that lint on pull requests and on pushes to `rally-v2`. It does not deploy Pages. Pages still publishes only from `main`.

## History cleanup, if you later want it

Do this on a mirror, not in the working checkout. Take a bundle first. The rewrite changes every SHA. Pull request #1 will not match its old head. `rally-v2` is inside the mirror, so the branch survives with new SHAs and the same trees. Force-push is required to publish the result. Do not force-push unless you have decided the rewrite is worth it.

```bash
cd /tmp
git clone --mirror git@github.com:joshrjohnson1988-afk/rally.git rally-mirror.git
cd rally-mirror.git
git bundle create /tmp/rally-all-branches.bundle --all
git bundle verify /tmp/rally-all-branches.bundle

pip install git-filter-repo
git filter-repo --invert-paths --path examples/josh-family-challenge.json
git filter-repo --replace-text <(printf '213.6==>REDACTED\n')

# Inspect before any push:
git log --all --oneline | head
git log rally-v2 --oneline | head
git grep -a 213.6 $(git rev-list --all) || echo '213.6 is gone'

# Only after you explicitly approve a force-push:
# git push --force --all origin
# git push --force --tags origin
```

After a force-push, open a new draft pull request from the rewritten `rally-v2`. The old draft’s commit comments will point at SHAs that no longer exist. Collaborators must reclone or reset. GitHub may keep the old objects until garbage collection. A private repo does not by itself run this rewrite.
