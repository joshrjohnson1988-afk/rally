# Move Rally onto Cloudflare

This is the plan. It does not change production, repo visibility, or git history. The github.io app stays up until a restore on the new origin has been checked.

IndexedDB is stored per origin. A phone that opens `https://joshrjohnson1988-afk.github.io/rally/` will not see data saved on `https://rally-staging.joshrjohnson.workers.dev` until you export a file and import it there.

## What you do in the Cloudflare dashboard

1. Sign up or sign in at https://dash.cloudflare.com.
2. Workers & Pages → Create → Workers → Import a repository. Choose only `joshrjohnson1988-afk/rally`. Do not grant the Cloudflare GitHub app access to every repository if the screen lets you pick one.
3. Do not enable automatic production deploys. Deploy staging by hand with `npm run deploy:staging`, which publishes `wrangler.assets.toml` (the repo root, not the `worker` folder).
4. Workers & Pages → rally-staging → Settings → Variables and Secrets. Add two secrets, then the household passphrase:
   - `GEMINI_API_KEY` — the key from Google AI Studio.
   - `TOKEN_SECRET` — a long random string you invent. It signs the 12-hour session and the lock-screen cookie.
   - `ACCESS_PASSPHRASE` — the passphrase for the lock screen and Rally Settings.
   Do not put those values in git. They live on `rally-staging`. There is no second capture worker.
5. Do not create a Pages project. This account cannot use the Pages API. Staging is the one Worker `rally-staging` at `https://rally-staging.joshrjohnson.workers.dev`. `npm run deploy:staging` publishes it with `APP_GATE=1`, the household Durable Object, and the static files. Leave automatic production deploys off. Do not connect GitHub to deploy `main`.

An assistant with a connected Cloudflare account can do the same with Wrangler. From this repo, after `npx wrangler login`:

```bash
npm run deploy:staging
```

That scans `dist/` for secrets and deploys one worker, `rally-staging`. It does not deploy production and it does not use Pages.

## Move the phone’s data

1. On the current site, Settings → export a backup. Version 3 includes every profile, goals, settings, logs, and progress photos, plus a checksum and a count per type.
2. Open `https://rally-staging.joshrjohnson.workers.dev` on the same phone. Settings → choose that file → read the verification summary (counts before you confirm).
3. Import with Replace only on an empty new origin. Merge if you already typed something there and want to keep both.
4. Compare the summary counts with what you see after import. Photos should match the photo count. If the checksum failed, the app refuses the file.
5. Leave the github.io app installed until that check looks right. Then you can stop using it. Making the GitHub repo private does not delete a copy you already downloaded, and it does not empty the old site.

## History

See `docs/privacy-plan.md`. Do not rewrite history unless you explicitly want new commit ids. A private repo does not remove previously downloaded copies.
