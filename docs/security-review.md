# Capture security review

Reviewed on the `rally-v2` worker and the phone app. This is the household capture path, not a public API.

## Findings and fixes

- The Gemini key is a Worker secret (`GEMINI_API_KEY`). It is not a `VITE_` variable, not written to `localStorage`, and not returned in JSON. `scripts/scan-dist.mjs` fails the build if the Pages bundle contains a key-shaped string. Upstream error bodies are discarded before the app sees a message.
- Production `ALLOWED_ORIGIN` is `https://joshrjohnson1988-afk.github.io`. Staging uses `https://rally-staging.joshrjohnson.workers.dev`. A browser request from another origin is rejected. Requests with no Origin are allowed for localhost, for `Sec-Fetch-Site: same-origin`, and when the request URL's origin is `ALLOWED_ORIGIN`. A different Origin is still rejected. `npm run e2e:live` can run against localhost.
- Staging is one worker, `rally-staging`. `APP_GATE=1` asks for the household passphrase before the shell loads. `/v1` and the manifest/icons stay reachable. A valid passphrase sets an HttpOnly Secure SameSite=Strict cookie for 30 days. The cookie is an HMAC of the expiry and the session epoch, so Sign out all devices ends it. The same failed-attempt limits apply, and the gate checks that epoch on the Durable Object. If the `HOUSEHOLD` binding is missing, the gate fails closed and does not set a cookie. Cloudflare Access (Zero Trust, free for a small team) is the alternative: put Access in front of `rally-staging` and turn `APP_GATE` off. Usage history stores only a category, cost, tokens, and time. It does not keep prompts, food text, or measurements.
- The household passphrase is checked on the worker with a constant-time compare of HMAC digests. Failed attempts are counted per IP and globally inside the `HouseholdBudget` Durable Object, with a backoff after 8 failures from one IP or 40 overall. A correct passphrase clears that IP’s counter. If the passphrase secret is missing, `/v1/session` returns 503 and does not count an attempt. Usage history stores a category (photo, text, voice, or barcode), cost, tokens, and time. It does not keep the text the person typed.
- Session tokens are HMAC-SHA256, expire after 12 hours, and include a session epoch. “Sign out all devices” rotates the epoch in the Durable Object. Older tokens stop working.
- The $10 cap is reserved atomically in that same object before the model is called, using a maximum based on input size and `maxOutputTokens`. The reservation is reconciled to the reported token cost, or released if the provider call fails. A retry reserves again. KV is no longer the source of the cap.
- IndexedDB records stay on the phone, partitioned by profile id. Capture confirm writes only the active profile’s bundle. One profile’s foods are not read into another profile’s screen.
- The worker logs `capture_error` plus an error name. It does not log images, measurements, prompts, or the passphrase. The phone logs a storage failure name only.
- The first send of a photo or note shows a consent screen for that profile. Nothing is written to IndexedDB before confirm.
- `REQUIRE_BUDGET=1` on staging refuses captures if the Durable Object binding is missing. The default local worker can still use an in-isolate budget so unit tests run without Cloudflare.

## Still true

A passphrase is not a user account. Anyone who knows it can open a session until it expires or you sign out all devices. The published site, wherever it is hosted, is still reachable by anyone who has the URL until you put it behind Cloudflare Access. That is a hosting choice, not something this review turns on.
