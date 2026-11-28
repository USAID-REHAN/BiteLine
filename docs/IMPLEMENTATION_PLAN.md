# BiteLine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** A deployable web app in which a helper is routed to the nearest facility that can treat a snakebite or dog bite right now, facility staff update stock in one tap, and a district officer sees the supply gap and a solver-backed placement plan, all kept in sync live.

**Architecture:** A static, local-first single-page app. All decision logic lives in pure TypeScript modules under `src/core` (ranking, placement solver, transfers, simulation) with unit tests; React views under `src/views` read and write one persisted store that syncs across tabs through the browser `storage` event. Road travel times are precomputed from OpenStreetMap at build time into `src/data/geo.json`, so the app has no runtime dependency it cannot survive losing.

**Tech Stack:** Vite, React 19, TypeScript, Tailwind CSS v4, Zustand (persist), Leaflet + react-leaflet with OpenStreetMap tiles, HiGHS (WebAssembly MILP solver, `highs` npm package), Vitest, lucide-react icons, Noto Nastaliq Urdu (self-hosted via Fontsource). Build-time only: Nominatim geocoding and the OSRM table service.

**Spec:** [docs/REFINED_IDEA.md](REFINED_IDEA.md)

## Global Constraints

- Web app only. Static hosting, no server, no login, no API keys. Hash routing (`#/help`) so it works on any static host.
- "DEMO DATA" banner on every screen. Private facility names are fictional. Phone numbers are placeholders.
- No language model or free-text generation anywhere in the clinical path. First aid is fixed text.
- Copy rules: "rabies vaccine and antibody shot", never "booster". Never instruct self-treatment with a medicine.
- Helper view is fully bilingual (Urdu right-to-left, English). Facility and officer views are English.
- Planning constants (single source: `src/core/constants.ts`): antivenom course = 10 vials; hold = 90 min; day shift = 08:00 to 20:00; max useful travel = 240 min; time weight = 1.0 up to 60 min, linear to 0.2 at 240 min; rabies visits on days 0, 3, 7; one vaccine vial serves 4 intradermal visits in a session; data age bands 6 h / 24 h / 48 h / 96 h.
- The 1122 call button and first aid must render with no network and no map.
- Every external API and library is listed in `README.md` (competition rule).

## Review Focus

1. **Nothing can treat the patient** (all out of stock, or 2 AM with only day clinics): the helper still gets first aid, the 1122 button, and the nearest 24-hour hospital marked "stock not confirmed". Never an empty screen. → test in Task 3.
2. **Location missing or outside the pilot region** (permission denied, GPS in Karachi): fall back to a place picker; say the pilot covers Rawalpindi and Attock. → test in Task 3 (`regionContains`), handled in Task 8.
3. **Network gone mid-flow** (no tiles, route call fails): ranking uses precomputed and estimated times; map area shows a quiet placeholder; no endless spinner. → test in Task 2 (`estimateMinutes`), handled in Task 8.
4. **Saved state from an older build**: a version mismatch resets to seed data instead of crashing. → test in Task 5.
5. **Counts driven below what is promised** (staff decrements stock under an active hold; "treated" with too little stock): stock never goes negative; holds beyond stock are released and the case is flagged. → test in Task 5.
6. **Solver fails to load** (WebAssembly blocked): greedy planner returns a valid plan and the UI says which method ran. → test in Task 6.

---

## File Structure

```
index.html                     app shell, fonts, manifest link
vite.config.ts                 React, Tailwind, service-worker precache plugin, Vitest config
scripts/build-geodata.mjs      geocode + road-time matrix → src/data/geo.json (run once, output committed)
public/manifest.webmanifest, icon.svg
src/main.tsx, App.tsx          hash router, shell, demo banner, service-worker registration
src/styles.css                 Tailwind import, design tokens, Urdu typography
src/i18n.ts                    strings (ur, en), useT()
src/store.ts                   persisted state + actions + cross-tab sync
src/data/places.ts             facilities, demand zones, help points (hand-authored)
src/data/geo.json              refined coordinates + minutes matrix [zone][facility]
src/core/types.ts              shared types
src/core/constants.ts          every planning constant
src/core/geo.ts                haversine, estimateMinutes, regionContains, matrix lookup
src/core/ranking.ts            need, eligibility, confidence, expected-time ranking, split
src/core/firstAid.ts           first-aid steps and triage content (ur, en) with sources
src/core/rabies.ts             exposure category, visit schedule, calendar file
src/core/seed.ts               initial demo state
src/core/demand.ts             expected antivenom courses per zone, monsoon profile
src/core/optimizer.ts          LP builder, HiGHS solve, greedy fallback, explanations
src/core/transfers.ts          stock moves from current to target; alerts
src/core/simulate.ts           antivenom Monte Carlo; rabies vial sharing
src/core/*.test.ts             unit tests beside each module
src/ui/*                       shared components (Map, Stepper, Badge, PhoneFrame, charts)
src/views/Landing.tsx
src/views/helper/*             Triage, FirstAid, Results, Journey, FollowUp
src/views/Facility.tsx
src/views/officer/*            Overview, Stock, Plan, Transfers, Evidence
src/views/Demo.tsx             split screen: phone + console
```

---

### Task 1: Scaffold and shell

**Files:** Create `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/styles.css`, `src/core/types.ts`, `src/core/constants.ts`

**Interfaces — Produces:**
- `types.ts`: `Med = 'asv'|'arv'|'rig'`, `Bite = 'snake'|'dog'`, `Lang = 'ur'|'en'`, `Need = Partial<Record<Med, number>>`, `Facility`, `FacilityState`, `Hold`, `Case`, `Zone`, `HelpPoint`.
- `constants.ts`: `ASV_VIALS_PER_COURSE = 10`, `HOLD_MINUTES = 90`, `DAY_START = 8`, `DAY_END = 20`, `MAX_TRAVEL_MIN = 240`, `PEP_DAYS = [0, 3, 7]`, `ARV_VISITS_PER_VIAL = 4`, `AGE_BANDS_H = [6, 24, 48, 96]`.
- `App.tsx`: routes `#/`, `#/help`, `#/facility`, `#/officer`, `#/demo`.

- [x] Install dependencies; `npm run dev` serves a shell with the demo banner on every route.
- [x] `npm test` runs Vitest with zero tests and exits 0; `npm run build` succeeds.

### Task 2: Places and travel times

**Files:** Create `src/data/places.ts`, `scripts/build-geodata.mjs`, `src/data/geo.json`, `src/core/geo.ts`, `src/core/geo.test.ts`

**Interfaces — Produces:**
- `places.ts`: `FACILITIES: Facility[]` (about 26: teaching, DHQ, THQ, RHC, fictional private), `ZONES: Zone[]` (about 55 towns across 13 tehsils), `HELP_POINTS: HelpPoint[]`, `DEMO_SPOTS` (preset helper locations).
- `geo.ts`: `haversineKm(a, b): number`, `estimateMinutes(a, b): number` (straight-line km × calibrated minutes per km), `zoneToFacilityMin(zoneId, facilityId): number`, `nearestZone(point): Zone`, `regionContains(point): boolean`.

- [x] Tests: `haversineKm` Rawalpindi to Gujar Khan is 40 to 50 km; `estimateMinutes` is monotonic in distance and finite for identical points; `regionContains` is true for Murree and false for Karachi; every zone has a finite time to at least one facility.
- [x] Script: refine hand-typed coordinates with Nominatim only when the result lies within 15 km of the typed value; fetch one OSRM table; multiply durations by a documented realism factor; write `geo.json`. If the network fails, write the matrix from `estimateMinutes` and flag `source: "estimate"`.

### Task 3: Ranking engine

**Files:** Create `src/core/ranking.ts`, `src/core/ranking.test.ts`

**Interfaces — Produces:**
- `needFor(bite: Bite, patients: number, category: 2|3|null): Need`
- `onDuty(f: Facility, s: FacilityState, hour: number): boolean`
- `availableUnits(facilityId, med, s, holds, now): number`
- `confidence(avail: number, need: number, ageHours: number, reportedOut: boolean): number`
- `rankFacilities(input: RankInput): RankResult` where `RankResult = { options: Option[]; blocked: Blocked[]; split: SplitPart[] | null; fallback: Option | null }`, each `Option` carrying `travelMin`, `confidence`, `expectedMin`, `ageHours`, `reasons: ReasonKey[]`, and each `Blocked` a `why: 'no_stock'|'no_doctor_now'|'fridge'|'reported_out'`.

- [x] Tests, one per row of the deck's situation table:
  - nearest facility out of stock → appears in `blocked` with `no_stock`; first option is the next stocked one.
  - hour 2 → no option has `doctor: 'day'`.
  - a facility updated 60 h ago and 10 min away ranks below one updated 1 h ago and 16 min away.
  - 5 dog-bite patients, category 3 → first option has ≥ 2 vaccine vials and ≥ 5 antibody vials; if none does, `split` covers all 5.
  - fridge not OK → `blocked` with `fridge`.
  - patient-reported stock-out after the last staff update → `blocked` with `reported_out`.
  - an active hold reduces `availableUnits`; an expired hold does not.
  - **Review Focus 1:** every facility empty → `options` is empty and `fallback` is the nearest facility with a 24-hour doctor.
- [x] Implement. Score: `expectedMin = travelMin + (1 − confidence) × detourMin`, `detourMin` = estimated time from that facility to the nearest other eligible one (60 if none).

### Task 4: First aid, triage, rabies follow-up

**Files:** Create `src/core/firstAid.ts`, `src/core/rabies.ts`, `src/core/rabies.test.ts`, `src/i18n.ts`

**Interfaces — Produces:**
- `FIRST_AID: Record<Bite, { do: Step[]; dont: Step[]; source: string }>` with `Step = { en: string; ur: string; icon: string }`.
- `exposureCategory(a: { skinBroken: boolean; headOrNeck: boolean }): 2 | 3`
- `pepSchedule(day0: Date): { day: number; date: Date }[]`
- `toICS(visits, lang): string`
- `useT()` returning `t(key)` and `lang`.

- [x] Tests: `pepSchedule(2026-11-28)` gives Nov 28, Dec 1, Dec 5; broken skin or a head or neck bite gives category 3; `toICS` contains three `VEVENT` blocks and valid `DTSTART` dates.
- [x] Copy check against Global Constraints: no "booster", no dosing instructions.

### Task 5: Store, seed, live sync

**Files:** Create `src/core/seed.ts`, `src/store.ts`, `src/store.test.ts`

**Interfaces — Produces:** `useStore` with state `{ version, states: Record<string, FacilityState>, holds, cases, lang, clockHour: number | null, followUp }` and actions `adjustStock(id, med, delta)`, `setFridge(id, ok)`, `setDoctor(id, present)`, `confirmCounts(id)`, `startJourney(input): Case`, `ackCase(id)`, `resolveCase(id, 'treated' | 'turned_away')`, `reportOut(facilityId, med)`, `applyTransfers(list)`, `reset()`, and `nowMs()`.

- [x] Tests: seed totals 498 antivenom vials; `adjustStock` clamps at 0 and stamps `updatedAt`; **Review Focus 5:** decrementing below held units releases the hold and flags the case; `resolveCase('treated')` subtracts the need and stamps `verifiedAt`; `resolveCase('turned_away')` sets `reportedOut`; `applyTransfers` conserves total vials; **Review Focus 4:** hydrating a state with a different `version` yields seed data.
- [x] Cross-tab sync: on the `storage` event, rehydrate. Verified by hand in Task 11.

### Task 6: Demand and placement solver

**Files:** Create `src/core/demand.ts`, `src/core/optimizer.ts`, `src/core/optimizer.test.ts`

**Interfaces — Produces:**
- `annualCourses(zone: Zone, monsoon: boolean): number`
- `timeWeight(min: number): number`
- `buildLP(input: PlanInput): string` (CPLEX LP text)
- `solvePlan(input: PlanInput): Promise<PlanResult>` and `greedyPlan(input: PlanInput): PlanResult`, with `PlanResult = { solver: 'highs' | 'greedy'; ms: number; courses: Record<string, number>; value: number; served: Record<string, { patients: number; zones: string[]; avgMin: number }>; excluded: Record<string, 'no_24h_doctor' | 'fridge'>; unusedVials: number }`.

- [x] Tests: `timeWeight(60) === 1`, `timeWeight(240) ≈ 0.2`, `timeWeight(241) === 0`; total allocated courses ≤ `floor(totalVials / 10)`; no courses at a site without a 24-hour doctor or with a broken fridge; with the equity floor on, every tehsil that has an eligible site gets ≥ 1 course; solver value ≥ greedy value; turning the floor off never lowers the value; **Review Focus 6:** when the HiGHS loader rejects, `solvePlan` resolves with `solver: 'greedy'`.

### Task 7: Transfers and alerts

**Files:** Create `src/core/transfers.ts`, `src/core/transfers.test.ts`

**Interfaces — Produces:** `suggestTransfers(currentVials, targetCourses, sites): Transfer[]` with `Transfer = { from; to; vials; min; reason: 'rebalance' | 'no_doctor' | 'fridge' }`, and `buildAlerts(facilities, states, now): Alert[]` (kinds: `stale`, `fridge`, `expiry`, `reported_out`, `stray_vials`).

- [x] Tests: moves are whole courses; total moved out equals total moved in; stock at an ineligible site is moved entirely; applying the moves reaches the target wherever supply allows; a fridge failure produces a `fridge` alert and a move to the nearest working site.

### Task 8: Helper view

**Files:** Create `src/views/helper/*`, `src/ui/Map.tsx`, `src/ui/CallBar.tsx`

- [x] Triage (bite, how many, dog-bite questions) → first aid with read-aloud → results (best option with reasons, alternatives, blocked list, map) → journey (heads-up, hold timer, Google Maps, WhatsApp, call) → "did you get it?" → rabies follow-up card and calendar file.
- [x] Location: device GPS, preset demo spots, or tap the map. **Review Focus 2 and 3** handled here.
- [x] Urdu layout is right-to-left with Nastaliq; 1122 bar is fixed to the bottom of every step.

### Task 9: Facility console

**Files:** Create `src/views/Facility.tsx`, `src/ui/Stepper.tsx`

- [x] Facility picker, three steppers, fridge and doctor toggles, "counts are correct" confirmation, incoming patients with acknowledge, treated, turned away.

### Task 10: Officer dashboard and simulation

**Files:** Create `src/core/simulate.ts`, `src/core/simulate.test.ts`, `src/views/officer/*`, `src/ui/charts.tsx`

**Interfaces — Produces:** `simulateAntivenom(opts): { strategy; within60; within120; later; untreated; medianMin; wastedTrips }[]` for strategies `today`, `routing_only`, `routing_and_plan`; `vialsPerPatient(visitsPerDay: number): number`.

- [x] Tests: a fixed seed gives identical results; treated patients never exceed available courses; `routing_only` has zero wasted trips; `vialsPerPatient(0.3)` is above 2.5 and `vialsPerPatient(30)` is below 0.9.
- [x] Views: gap strip, map with stock and demand, stock table, smart plan with per-site reasons, equity and monsoon switches, transfers with "apply", alerts, gap report CSV, evidence tab with supply slider.

### Task 11: Demo page, offline, release

**Files:** Create `src/views/Demo.tsx`, `src/views/Landing.tsx`, `public/manifest.webmanifest`, `public/icon.svg`, `README.md`, `LICENSE`, `.gitignore`

- [x] Split screen: phone frame beside facility or officer console; a tap in one updates the other.
- [x] Service worker precaches the build; with the network off, `#/help` still shows first aid and the 1122 button.
- [x] `npm test`, `npm run build`, and a browser pass through every row of the situation table.
- [x] README: what it is, how to run, how to deploy, every API and library used, what is demo data, AI assistance disclosure.

---

## As built (28 Nov 2026)

All eleven tasks are complete: 106 unit tests pass, the project type-checks, and the production build succeeds. Where the build departed from the plan above:

- **Fair-share rule added to the placement model (Task 6).** At one quarter of needed supply the original objective saturated: any site could use its stock on its nearest patients, so every plan scored the same. `PlanInput.fairShareSlack` caps each zone at its share of scarce stock (slack 1.25). A tie-break toward shorter travel was added for the same reason.
- **State logic lives in `src/core/world.ts`** as pure functions with tests in `world.test.ts`; `src/store.ts` is a thin wrapper. The plan had the tests on the store itself.
- **`src/core/region.ts`** was added to connect the pilot region's data to the generic planner, transfer and simulation modules, with whole-region tests in `region.test.ts`.
- **`src/core/highsBrowser.ts`** loads the solver on first use, so the helper view never downloads it.
- **Transfers move any number of vials**, not whole courses only: targets are whole courses, and stray vials are consolidated at the largest store.
- **Helper and Officer are single files** (`src/views/Helper.tsx`, `src/views/Officer.tsx`) rather than folders.
- **Planner output gained two findings** that were not in the spec: tehsils with no site able to store antivenom, and areas more than an hour from any eligible site.
- **Offline was verified the hard way:** the built app was loaded once, the server was stopped, and the page was reloaded. The first attempt failed: cached scripts were skipped because the server sent `Vary: Origin`. The cache lookup now ignores `Vary`, and the reload works. Ranking on offline estimates was verified separately with the routing service blocked.
- **Not verified:** read-aloud in Urdu (needs a device with an Urdu voice; the button hides itself when there is none), and installing the app from a deployed HTTPS origin.

## Second pass (28 Nov 2026, afternoon)

After a review of what was missing or weak, these were added. 166 unit tests pass.

- **AI layer, three models, all on the device.** `intake.ts` (language model that fills the triage form from speech or text; `scripts/train-intake.mjs`), `availability.ts` (chance the medicine is really there, replacing the hand-set confidence factors; `scripts/train-availability.mjs`; learns each facility's reliability from patient confirmations), `forecast.ts` (stock-out forecast by exponential smoothing). The ranking rule, the safety limits, the first-aid text and the placement solver stay outside AI.
- **Live rooms** (`src/sync.ts`): devices that join the same room share state through a hosted Supabase database, with realtime updates and every change written into queryable tables (`supabase/migrations`). Tested between two separate browsers. Opt-in; one device still works alone.
- **Two reports to block.** One patient "not there" report demotes a facility and asks the next family to check; two block it. A family is never sent back to a place that just turned it away.
- **Undo and an activity record** on the hospital console.
- **WHO check.** First-aid text and the rabies questions were compared with WHO's pages. Changes: the dog-bite question now follows WHO's three exposure categories (category I gets "wash, no vaccine"); head or neck no longer changes the category; the antiseptic step was removed because the pages read did not state it; snakebite steps gained "move away from the snake" and the recovery position.
- **Vaccine-only alternative.** For a category III bite, a much closer centre with vaccine but no antibody shot is shown as a choice, with the decision left to the doctor there.
- **Facility list checked.** 7 public facilities matched in OpenStreetMap, 10 confirmed from news and government sources, 7 marked unverified on screen. One unconfirmed centre was replaced by a confirmed one, Murree's hospital is now listed as a district hospital, and the cantonment hospital is no longer treated as a provincial antivenom store.
- **Smaller things.** No phone numbers stored; hold-expiry warning; SMS sharing of the destination and of the vaccine dates; pick any of 57 towns or tap the map; hill roads in the offline estimate; the helper screen downloads without the map, solver, database client or 3D scenes.

Still not done: facility logins and a hosted database; clinician review; a native speaker's proofread of the Urdu; read-aloud tested on a device with an Urdu voice.

## Submission checklist (due Nov 28, 11:59 PM)

- [ ] Public GitHub repository with the source and README
- [ ] Live deployment link (Vercel or Netlify: build `npm run build`, output `dist`)
- [ ] Video walkthrough, 2 minutes maximum, following the demo table in the refined idea
- [ ] Pitch deck as PDF or PPTX, team-only slides removed, numbers taken from the app
