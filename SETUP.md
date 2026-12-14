# Set up AI Capture

The phone app stays on the phone. Photos that you choose to analyze go to a Cloudflare Worker, then to Gemini. The Gemini key never goes in git, in the website bundle, in `localStorage`, or in a `VITE_` variable.

You can do this from the Cloudflare website. If someone is helping you and already has Cloudflare connected on their machine, they can use the commands in the last section instead. Either way, do not put the key in a file that gets committed.

The $10 monthly cap is a Durable Object named `HouseholdBudget`. Staging (`rally-capture-staging`) is a different worker from production (`rally-capture`). `npm run deploy:staging` never deploys production.

## 1. Create the Cloudflare account

1. Open https://dash.cloudflare.com/sign-up.
2. Enter your email and a password, then open the confirmation email and finish signup.
3. If it asks you to add a website, choose the option to skip. Rally does not need a domain you already own.

## 2. Create the Gemini key

1. Open https://aistudio.google.com/apikey.
2. Create an API key and copy it somewhere temporary, such as a notes app. You will paste it into Cloudflare in the next section. Do not paste it into this repository, into chat that gets saved in git, or into a `VITE_` variable.
3. The worker uses `gemini-3.5-flash-lite`. New keys return 404 for `gemini-2.5-flash`. List price is $0.30 per 1 million input tokens and $2.50 per 1 million output tokens: https://ai.google.dev/gemini-api/docs/pricing. Measured captures cost about $0.0005–$0.0014 each, roughly $0.25–$1.20 a month at 10–30 captures a day. The worker stops new captures at an estimated $10. That estimate is not the Google invoice.

## 3. Put the secrets on the staging worker

Do this after the staging worker exists. The one-command script in section 6 creates the worker. If you prefer to create it by hand first: Workers & Pages → Create → select "Start with Hello World" or import the `worker` folder later. Name it `rally-capture-staging`.

1. In the Cloudflare dashboard, open **Workers & Pages**.
2. Open **rally-capture-staging**.
3. Open **Settings** → **Variables and Secrets**.
4. Choose **Add**, type **Secret**, name `GEMINI_API_KEY`, and paste the Gemini key. Save.
5. Add another secret named `TOKEN_SECRET`. The value is a long random string you invent (a password manager can generate one). This signs the 12-hour session. It is not the Gemini key.
6. Add another secret named `ACCESS_PASSPHRASE`. This is the household passphrase you will type into Rally Settings. It is not the Gemini key.

Production secrets, if you add them later, go on the worker named `rally-capture`, not on the staging worker. Do not deploy that worker until staging looks right.

## 4. Connect GitHub for the website, rally only

1. Workers & Pages → **Create** → **Pages** → **Connect to Git**.
2. If GitHub asks which repositories Cloudflare may see, choose **Only select repositories** and select **rally** (`joshrjohnson1988-afk/rally`). Do not choose All repositories.
3. Project name: `rally-staging`.
4. Production branch: set this to a branch you do not push, or turn **automatic production deployments** off if the screen offers that. Preview deployments are what you want until you decide to go live.
5. Framework preset: None.
6. Build command: `npm run build`
7. Build output directory: `dist`
8. Environment variable: do **not** set `VITE_BASE`. Leave it empty so the site is served from `/`. (The github.io site uses `/rally/` and is a different build.)
9. Save. Do not add `GEMINI_API_KEY` as a Pages environment variable. Pages only serves the website. The key stays on the Worker.

The worker can stay a manual Wrangler deploy. If a screen offers to build the worker from GitHub, set the root directory to `worker`, select only this repository, and leave automatic production deploys off.

## 5. Point the phone app at the worker

1. Open the staging site (the `rally-staging.pages.dev` URL Cloudflare shows).
2. Settings → AI Capture.
3. Worker URL: the staging worker URL, like `https://rally-capture-staging.<your-subdomain>.workers.dev`. That URL is not a secret.
4. Household passphrase: the same value as `ACCESS_PASSPHRASE`.
5. Tap Connect. The phone keeps a 12-hour token in `sessionStorage`.

The first capture asks you to agree before anything is sent. Nothing is written on the phone until you tap Confirm and log.

## 6. One command for everything that is not a secret

From the rally folder, after `npx wrangler login` has been done once on that machine:

```bash
npm run deploy:staging
```

That builds the site with `VITE_BASE=/`, scans `dist/` for keys and private data, deploys the **staging** worker, and uploads the site to the Pages project `rally-staging` on the `staging` branch (a preview, not production). It does not deploy `rally-capture`, it does not change GitHub Pages, and it does not print secret values. Add the three secrets in the dashboard (section 3) before you expect captures to succeed. The script cannot invent those secrets.

`worker/wrangler.toml` already has the staging environment: worker name `rally-capture-staging`, its own Durable Object, and `ALLOWED_ORIGIN` set to `https://rally-staging.pages.dev`. If the Pages hostname is different, change that one origin in the staging block and run the script again. Do not leave production `ALLOWED_ORIGIN` empty.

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
cd worker
npx wrangler secret put GEMINI_API_KEY --env staging
npx wrangler secret put TOKEN_SECRET --env staging
npx wrangler secret put ACCESS_PASSPHRASE --env staging
cd ..
npm run deploy:staging
```

`wrangler secret put` prompts for the value. Do not pass the secret on the command line if it would land in shell history you commit. Do not deploy with `--env` omitted. That targets production.
