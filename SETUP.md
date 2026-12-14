# Set up AI Capture

The phone app stays on the phone. Photos that you choose to analyze go to a Cloudflare Worker, then to Gemini. The Gemini key never goes in git, in the website bundle, in `localStorage`, or in a `VITE_` variable.

You can do this from the Cloudflare website. If someone is helping you and already has Cloudflare connected on their machine, they can use the commands in the last section instead. Either way, do not put the key in a file that gets committed.

The $10 monthly cap is a Durable Object named `HouseholdBudget`. Staging is one worker, `rally-staging`, at `https://rally-staging.joshrjohnson.workers.dev`. That same URL is the site and the capture API. Production is a different worker, `rally-capture`. `npm run deploy:staging` never deploys production.

## 1. Create the Cloudflare account

1. Open https://dash.cloudflare.com/sign-up.
2. Enter your email and a password, then open the confirmation email and finish signup.
3. If it asks you to add a website, choose the option to skip. Rally does not need a domain you already own.

## 2. Create the Gemini key

1. Open https://aistudio.google.com/apikey.
2. Create an API key and copy it somewhere temporary, such as a notes app. You will paste it into Cloudflare in the next section. Do not paste it into this repository, into chat that gets saved in git, or into a `VITE_` variable.
3. The worker uses `gemini-3.5-flash-lite`. New keys return 404 for `gemini-2.5-flash`. List price is $0.30 per 1 million input tokens and $2.50 per 1 million output tokens: https://ai.google.dev/gemini-api/docs/pricing. Measured captures cost about $0.0005–$0.0014 each, roughly $0.25–$1.20 a month at 10–30 captures a day. The worker stops new captures at an estimated $10. That estimate is not the Google invoice.

## 3. Put the secrets on the staging worker

Do this after the staging worker exists. The one-command script in section 6 creates the worker. If you prefer to create it by hand first: Workers & Pages → Create → select "Start with Hello World" or import the repository later. Name it `rally-staging`.

1. In the Cloudflare dashboard, open **Workers & Pages**.
2. Open **rally-staging**.
3. Open **Settings** → **Variables and Secrets**.
4. Choose **Add**, type **Secret**, name `GEMINI_API_KEY`, and paste the Gemini key. Save.
5. Add another secret named `TOKEN_SECRET`. The value is a long random string you invent (a password manager can generate one). This signs the 12-hour session and the lock-screen cookie. It is not the Gemini key.
6. Add another secret named `ACCESS_PASSPHRASE`. This is the household passphrase you will type on the lock screen and in Rally Settings. It is not the Gemini key.
7. Food search uses two more secrets, both on `rally-staging`, neither of them the Gemini key:
   - `FDC_API_KEY` — the free USDA FoodData Central key. This one is already set on staging.
   - `FATSECRET_CONSUMER_KEY` and `FATSECRET_CONSUMER_SECRET` — the FatSecret OAuth 1.0 consumer key and shared secret. Use OAuth 1.0. OAuth 2.0 token requests are limited to allowlisted IPs, and IP ranges need Premier, so they do not fit a Worker. If either FatSecret secret is missing, restaurant search is skipped and the phone says fatsecret is not connected. USDA is skipped the same way when `FDC_API_KEY` is missing.

Production secrets, if you add them later, go on the worker named `rally-capture`, not on `rally-staging`. Do not deploy that worker until staging looks right.

## 4. Staging is one Worker, not Pages

This Cloudflare account cannot use the Pages API. `rally-staging` serves the lock screen, the `/v1` capture API, and the built files. Its address is `https://rally-staging.joshrjohnson.workers.dev`. `APP_GATE=1` is set in `wrangler.assets.toml`, so the shell asks for the passphrase. The Durable Object `HouseholdBudget` is bound on that same worker. If that binding is missing, the lock screen fails closed.

You do not connect GitHub in Pages, and you do not turn on automatic production deploys. `npm run deploy:staging` publishes this one worker. There is no second capture worker.

Cloudflare Access (Zero Trust, free for a small team) is the alternative to the built-in lock screen: put Access in front of `rally-staging` and remove `APP_GATE`.

## 5. Point the phone app at the worker

1. Open `https://rally-staging.joshrjohnson.workers.dev`.
2. Enter the household passphrase on the lock screen.
3. Settings → AI Capture.
4. Worker URL: already filled in as `https://rally-staging.joshrjohnson.workers.dev`. That URL is not a secret. It is the same address as the site.
5. Household passphrase: the same value as `ACCESS_PASSPHRASE`.
6. Tap Connect. The phone keeps a 12-hour token in `sessionStorage`.

The first capture asks you to agree before anything is sent. Nothing is written on the phone until you tap Confirm and log.

## 6. One command for everything that is not a secret

From the rally folder, after `npx wrangler login` has been done once on that machine:

```bash
npm run deploy:staging
```

That builds the site with `VITE_BASE=/`, scans `dist/` for keys and private data, and deploys the one worker `rally-staging`. The entry is `worker/src/staging-entry.ts`: the gate, then `/v1` on the capture handler, then static assets (`run_worker_first`). It does not deploy `rally-capture`, it does not use Pages, and it does not print secret values. Add the secrets in the dashboard (section 3) before you expect captures to succeed. The script cannot invent those secrets.

`wrangler.assets.toml` is that worker: `APP_GATE=1`, the `HOUSEHOLD` Durable Object (`new_sqlite_classes`), and `ALLOWED_ORIGIN` set to `https://rally-staging.joshrjohnson.workers.dev`. `worker/wrangler.toml` is production only. Do not leave production `ALLOWED_ORIGIN` empty.

## 7. Local check on a machine that has the key

```bash
cd worker
npx wrangler dev
```

Wrangler reads `.dev.vars` for local secrets. That file is gitignored. Put:

```text
GEMINI_API_KEY=...
TOKEN_SECRET=local-dev-secret
ACCESS_PASSPHRASE=local-pass
ALLOWED_ORIGIN=http://127.0.0.1:5173
```

Then `npm run dev` in the rally folder, open `http://127.0.0.1:5173`, and connect Settings to `http://127.0.0.1:8787`.

The app sends the phone's local date with each capture. If `today` is missing, the worker falls back to the UTC date, which can be a day off near midnight UTC.

`npm run e2e:live` runs the synthetic cases against that local worker. It prints pass or fail, token counts, and estimated cost. It does not print the key.

## For an assistant using a connected Cloudflare account

The same result as the dashboard clicks:

```bash
npx wrangler login
npx wrangler secret put GEMINI_API_KEY --config wrangler.assets.toml
npx wrangler secret put TOKEN_SECRET --config wrangler.assets.toml
npx wrangler secret put ACCESS_PASSPHRASE --config wrangler.assets.toml
npm run deploy:staging
```

`wrangler secret put` prompts for the value. Do not pass the secret on the command line if it would land in shell history you commit. Do not deploy `worker/wrangler.toml` with no config override. That targets production.
