# Rally

Rally is a private, goal-driven health tracker. It runs as an installable web app on an iPhone, stores everything on the device, and is built so a second profile — or a future account system — does not require a rewrite.

There is no account and no server in v1. The first-run flow asks who you are and what you are aiming at. Josh's 8-week challenge is an example import file, not a hard-coded mode.

## Run it locally

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173) and use the browser's device toolbar at iPhone size, or open it on your phone if you serve it over HTTPS later.

```bash
npm test
npm run build
npm run preview
```

`npm run build` typechecks, then writes a static site to `dist/`.

## Install on an iPhone

Apple only treats a site as an installable home-screen app when it is opened in **Safari** and served over **HTTPS**.

1. Deploy the `dist/` folder (see below) or use any static host.
2. Open the site in Safari. Chrome on iOS cannot add a home-screen app.
3. Tap the Share button, then **Add to Home Screen**.
4. Open Rally from the new icon. It launches standalone, without Safari's chrome, and respects the notch via `viewport-fit=cover`.

The app works offline after the first load. Logs live in IndexedDB in that installed app, which is separate from a private-browsing window. Private mode will not keep your data. Export a backup before clearing Safari or deleting the icon.

## Host it for free

The build is a static site. Point any of these at the repository, with build command `npm run build` and output directory `dist`.

| Host | What to set |
| --- | --- |
| Cloudflare Pages | Framework preset None or Vite. Build `npm run build`, output `dist`. |
| Netlify | Same build and output. `public/_redirects` is copied into `dist` for client routes. |
| Vercel | Framework Vite. `vercel.json` rewrites unknown paths to `index.html`. |
| GitHub Pages | The workflow in `.github/workflows/pages.yml` publishes `dist` on every push to `main`. In the repo settings, enable Pages with **GitHub Actions** as the source. |

Routes use a hash (`/#/eat`), so a refresh on any host still loads the app. If the site is served from a subpath, such as `https://username.github.io/rally/`, set the Vite base before building:

```bash
VITE_BASE=/rally/ npm run build
```

For GitHub Actions, add a repository variable named `VITE_BASE` with that value, including the trailing slash. Leave it unset when the site lives at the domain root.

## Backups

Settings → Export downloads a JSON file of every profile and log. Import can merge by id or replace the on-device database. Do this before you change phones.

Each record has an `id`, `updatedAt`, and, when deleted, a `deletedAt` tombstone. `src/data/repository.ts` is the only place that talks to IndexedDB. A sync backend can implement the same `Repository` methods, or push `exportChangesSince(iso)`, without rewriting the screens.

## Goals an assistant can import

Onboarding asks for a profile, then "What are your goals?". Someone else can prepare that setup as JSON and hand it over in either of these ways:

- Paste the JSON in Settings → Import goals. Rally shows a confirm screen before it writes anything.
- Open a link. Both of these work:

```text
https://your-host/#import=<base64url of the JSON>
https://your-host/?import=<base64url of the JSON>
```

Generate a link from a file:

```bash
node scripts/encode-setup.mjs examples/josh-family-challenge.json https://your-host/
```

Confirming **Save as a new profile** keeps any existing profiles. **Update current profile** replaces that profile's goals, targets, and active program. Food, workout, and weight logs stay.

`examples/josh-family-challenge.json` is one ready-to-import 8-week setup (gluten-free, weight, soda, workouts, bedtime, night snacks, home-cooked dinners). The app does not load it unless you import it. Leave `calorieTarget` out and Rally computes one. For that example the computed daily targets are about **1,760 calories**, **180 g protein**, and **3,500 ml water**.

### Setup JSON

`version` must be `1`.

| Field | Required | Notes |
| --- | --- | --- |
| `profile.name` | yes | |
| `profile.sex` | yes | `female`, `male`, or `other` |
| `profile.age` | yes | 13–100 |
| `profile.activityLevel` | yes | `sedentary`, `light`, `moderate`, `active`, `very` |
| `profile.heightIn` or `profile.heightCm` | one of them | |
| `profile.weightLb` or `profile.weightKg` | one of them | Stored as the first weigh-in |
| `profile.units` | no | `us` or `metric`. Inferred if omitted |
| `profile.dietaryNeeds` | no | String list. `gluten-free` is honored by the meal planner |
| `profile.allergies` | no | Comma-separated. Matching meals are excluded |
| `profile.foodPreferences` | no | Free text. `no mushrooms` excludes; other words boost matches |
| `program.name` | no | Default `My challenge` |
| `program.lengthWeeks` | no | Default 8 |
| `program.startDate` | no | `YYYY-MM-DD`. Default today |
| `settings.calorieTarget` | no | Computed from Mifflin–St Jeor when omitted |
| `settings.proteinTargetG` | no | About 1.8 g/kg when cutting, otherwise 1.6 |
| `settings.waterTargetOz` or `waterTargetMl` | no | |
| `settings.bedtimeTarget` | no | `HH:MM`, 24-hour |
| `settings.bedtimeNights` | no | Default 5 |
| `settings.stepsTarget` | no | Default 8000 |
| `settings.nightSnackHour` | no | 0–23. Default 20. Same-day logs at or after this hour are night snacks |
| `settings.weekStartsOn` | no | 0 = Sunday … 6 = Saturday. Default 1 (Monday) |
| `settings.checkInWeekday` | no | Default 0 (Sunday) |
| `settings.strictSoda` | no | `true` counts zero-sugar as soda. Default follows the no-soda goal |
| `settings.theme` | no | `system`, `dark`, or `light` |
| `goals` | no | See kinds below |
| `weekGoals` | no | Overrides the generated goals for the current week |

Goal `kind` is one of: `weight`, `waist`, `body_fat`, `workouts_per_week`, `no_soda`, `bedtime`, `steps`, `calories`, `protein`, `water`, `night_snacks`, `custom`.

| Goal field | Used by |
| --- | --- |
| `title` | Any |
| `target`, `start`, `unit` | Numbers. Weight accepts `lb` or `kg`. Waist accepts `in` or `cm`. Water accepts `oz` or `ml`. Omitted unit follows `profile.units` |
| `direction` | `decrease`, `increase`, `at_least`, `at_most`, `avoid`. A default is chosen from the kind |
| `horizonWeeks` | Weight, waist, and body fat. Weekly milestones are paced across these weeks. Defaults to the program length. Use a longer horizon for a long-term number so week 1 does not demand the whole change |
| `minimum` | Workouts. The week counts as a hit at this many days; `target` is the stretch |
| `targetTime`, `nightsPerWeek` | Bedtime. `22:30` and `5` means in bed by 10:30 PM on 5 nights |
| `strict` | `no_soda`. `false` means zero-sugar does not break the streak |
| `manual` | Custom goals are always manual. Check them off on the week screen |
| `notes` | Optional |

Calories are Mifflin–St Jeor times an activity factor (1.2, 1.375, 1.55, 1.725, 1.9). A weight goal with a horizon sets the pace at 3,500 kcal per pound, with the deficit capped at 1,000 kcal/day and a floor of 1,500 (men), 1,200 (women), or 1,400 (other). The review screen shows the reason. Exercise is logged separately and is not added back into the food budget.

A full backup file is a different shape (`format: "rally-backup"`). Use Export for that. The setup file above is only profile, targets, and goals.

## How the week works

Weeks follow the weekday you pick, Monday by default. Each week can have its own goals, seeded from the overall goals. Body goals become a milestone for that week (`start + (goal - start) * week / horizon`). Habit goals keep their weekly target.

Sunday (or whichever check-in day you set) asks you to close the week. Automatic goals are pre-filled from the logs. Custom goals are a checkbox. The saved check-in is the record for that week; until then, the status is live.

Soda-free, workout-week, and bedtime streaks are on Today. A regular soda breaks the soda streak immediately. An in-progress workout week does not break a streak of finished weeks. Bedtime only counts nights you log, and tonight stays open until you log it.

## Meal plans

Plan builds a Monday–Sunday menu from calorie target, protein, diet tags, allergies, and preference words. Every recipe is tagged. Gluten-free requests never receive a recipe that lacks that tag. Swap picks another match. Log copies the meal into the food log.

The generator is `ruleBasedGenerator` in `src/meals/generate.ts`. It implements `MealPlanGenerator`:

```ts
interface MealPlanGenerator {
  id: string
  label: string
  generate(request: MealPlanRequest): Promise<GeneratedPlan>
}
```

Register another implementation in `MEAL_GENERATORS` when you want a model to write the week. The screens only call `getMealGenerator`.

Food calories in the catalog and the recipe library are approximate home and fast-food portions, not a medical database.

## Layout

```text
src/domain     pure rules: dates, Mifflin–St Jeor, streaks, goal scoring
src/data       IndexedDB repository and the food catalog
src/meals      recipe library and the planner interface
src/import     setup JSON, link payloads
src/state      React bindings over the repository
src/screens    one screen per area
```

Profiles are first-class. Every log has a `profileId`. Settings → Add a profile runs onboarding again and leaves the other profile's data in place. That is the seam for "anyone can sign up" later: keep these records, and teach `Repository` to read them from an account instead of IndexedDB.
