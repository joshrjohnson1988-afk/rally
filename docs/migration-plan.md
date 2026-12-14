# Move Rally onto Cloudflare

This is the plan. It does not change production, repo visibility, or git history. The github.io app stays up until a restore on the new origin has been checked.

IndexedDB is stored per origin. A phone that opens `https://joshrjohnson1988-afk.github.io/rally/` will not see data saved on a Cloudflare Pages host until you export a file and import it there.

## What you do in the Cloudflare dashboard

1. Sign up or sign in at https://dash.cloudflare.com.
2. Workers & Pages → Create → Workers → Import a repository. Choose only `joshrjohnson1988-afk/rally`. Do not grant the Cloudflare GitHub app access to every repository if the screen lets you pick one.
3. For the worker, set the root to `worker` if asked. Do not enable automatic production deploys. Use the staging environment, or deploy by hand.
4. Workers & Pages → rally-capture-staging → Settings → Variables and Secrets. Add secrets `GEMINI_API_KEY`, `TOKEN_SECRET`, and `ACCESS_PASSPHRASE`. Do not put those values in git.
5. Pages → Create → Connect to Git. Again select only the rally repo. Set the production branch so it does not deploy on every push to `main` (turn off automatic production deployments, or set the production branch to a branch you do not push). Preview builds are enough until you choose to go live.
6. Build command `npm run build`, output directory `dist`. The build sets `VITE_BASE` only for the github.io project site. On Pages, leave `VITE_BASE` unset so the site is served from `/`.

An assistant with a connected Cloudflare account can do the same with Wrangler. From this repo, after `cd worker && npx wrangler login`:

```bash
npm run deploy:staging
```

That scans `dist/` for secrets and deploys the staging worker only. It does not deploy production and it does not publish GitHub Pages.

## Move the phone’s data

1. On the current site, Settings → export a backup. Version 3 includes every profile, goals, settings, logs, and progress photos, plus a checksum and a count per type.
2. Open the new Cloudflare URL on the same phone. Settings → choose that file → read the verification summary (counts before you confirm).
3. Import with Replace only on an empty new origin. Merge if you already typed something there and want to keep both.
4. Compare the summary counts with what you see after import. Photos should match the photo count. If the checksum failed, the app refuses the file.
5. Leave the github.io app installed until that check looks right. Then you can stop using it. Making the GitHub repo private does not delete a copy you already downloaded, and it does not empty the old site.

## History

See `docs/privacy-plan.md`. Do not rewrite history unless you explicitly want new commit ids. A private repo does not remove previously downloaded copies.
