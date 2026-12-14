# Capture worker setup

The app stays local-first. AI Capture calls a Cloudflare Worker you deploy. The model key never goes in git, the site bundle, `localStorage`, or a `VITE_` variable. Only the worker URL is public.

Do these steps yourself. Do not commit the values.

1. Create a Cloudflare account at https://dash.cloudflare.com/sign-up.
2. Create a Gemini API key at https://aistudio.google.com/apikey. The model is `gemini-3.5-flash-lite` (set in `worker/wrangler.toml` as `GEMINI_MODEL`). New keys return 404 for `gemini-2.5-flash`. List price is $0.30 per 1M input tokens and $2.50 per 1M output tokens: https://ai.google.dev/gemini-api/docs/pricing. Measured captures on that model cost about $0.0005–$0.0014 each, roughly $0.25–$1.20 a month at 10–30 captures a day, under the $10 cap. Thinking tokens count as output. Gemini 3.x rejects `thinkingBudget`, so that setting is sent only for a `gemini-2.5` model. An unknown model id is priced at the highest table rate so the cap cannot be under-counted. The app sends the phone's local date with each capture. If `today` is missing, the worker falls back to the UTC date, which can be a day off near midnight UTC. OpenAI's mini models are cheaper per token (see https://platform.openai.com/docs/pricing). Do not put the key in a `VITE_` variable.
3. Install Wrangler and log in from `worker/`:

```bash
cd worker
npm install
npx wrangler login
```

4. Put secrets on the worker. Wrangler prompts for each value. Nothing is printed back into the repo.

```bash
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put TOKEN_SECRET
npx wrangler secret put ACCESS_PASSPHRASE
```

`TOKEN_SECRET` is a long random string you invent. `ACCESS_PASSPHRASE` is the household passphrase typed into Rally Settings. It is not the Gemini key.

5. Create the usage store and paste its id into `worker/wrangler.toml` under `CAPTURE_KV`:

```bash
npx wrangler kv namespace create CAPTURE_KV
```

Without that namespace, the $10 monthly cap only lasts for the life of one isolate. Create the namespace before relying on the cap.

6. Set `ALLOWED_ORIGIN` in `wrangler.toml` to the site origin you actually use, then deploy:

```bash
npx wrangler deploy
```

7. In the app, open Settings and paste the worker URL (for example `https://rally-capture.<account>.workers.dev`). That URL is not a secret. Then enter the household passphrase and tap Connect. The worker returns a 12-hour token kept in `sessionStorage`.

Local check, still without committing the key:

```bash
cd worker
npx wrangler dev
```

Wrangler reads `.dev.vars` for local secrets. That file is gitignored. Put:

```text
GEMINI_API_KEY=...
TOKEN_SECRET=local-dev-secret
ACCESS_PASSPHRASE=local-pass
```

Point the app at `http://127.0.0.1:8787`.

## Point the built app at the local worker

The worker URL is the only capture setting that may live in the frontend. The passphrase is typed in Settings and exchanged for a short-lived token. The Gemini key stays in `.dev.vars` or a Worker secret.

1. Start the worker from `worker/` with `npx wrangler dev`. In `.dev.vars`, set `ALLOWED_ORIGIN` to the origin you will open, for example `http://127.0.0.1:5173`. Several origins can be comma-separated. Requests to `127.0.0.1` with no `Origin` header are allowed so `npm run e2e:live` can call the worker. A browser on another origin is still checked.
2. Dev server, with the URL saved in the browser: `npm run dev`, open `http://127.0.0.1:5173`, then Settings → AI Capture → paste `http://127.0.0.1:8787` → enter `ACCESS_PASSPHRASE` → Connect.
3. Production build pointed at the local worker, for screenshots of the real UI:

```bash
VITE_CAPTURE_URL=http://127.0.0.1:8787 npm run build
npm run preview
```

`VITE_CAPTURE_URL` is the worker URL only. Open `http://127.0.0.1:4173`, connect with the passphrase, and capture from the Capture tab. Confirmation screens still require a tap. Nothing is written before that.

Dev-only buttons labeled “Fixture” appear under `npm run dev`. They feed the confirmation screen without calling the model. A production build does not include them. Label those shots as fixtures.

## Live model check

This environment does not receive the Gemini key. On the machine that has it:

```bash
export GEMINI_API_KEY=...   # shell only, never commit
npm run e2e:live
```

That writes `worker/.dev.vars` (gitignored), starts `wrangler dev` if port 8787 is free, and runs the synthetic cases in `fixtures/capture/`: food photo, nutrition label, Apple Fitness screenshot, smart scale, workout screenshot, the natural-language sentences, a multi-record note, a duplicate upload of the food photo, the plant photo, and the $10 spend cap. It prints pass or fail, token counts, and estimated cost. It does not print the key. It restores any previous `.dev.vars` when it exits.

Install the worker once first: `cd worker && npm install`.
