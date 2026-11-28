# BiteLine

**Maps show hospitals. BiteLine shows medicine.**

After a snakebite or a dog bite, BiteLine sends you to the nearest place that has the medicine *and* a doctor right now. It also shows health officials where scarce antivenom should sit, and how large the gap is.

CYE Hackathon 2026 · Track 2, Healthcare · *Sahi jagah, sahi waqt*

- Live demo: https://usaid-rehan.github.io/BiteLine/ (all three screens together: https://usaid-rehan.github.io/BiteLine/#/demo)
- Pitch deck: [PDF](BiteLine_Pitch_Deck.pdf) · [PowerPoint](BiteLine_Pitch_Deck.pptx)
- Video walkthrough (2 min): _add link_
- Team: _add names and university_

> **This is a prototype running on demo data.** Stock levels and private hospital names are simulated, and the app says so on every screen. No clinician has reviewed the rules yet. It does not replace a doctor. In an emergency in Pakistan, call 1122.

## Why

In October 2026, families in Rawalpindi went from door to door looking for rabies vaccine. Private hospitals had run out; public hospitals nearby had free stock. The medicine existed. Nobody could see where.

Pakistan has one antivenom producer and far less antivenom than it needs. We cannot make more. We can make sure nobody loses the critical hours looking for it, and we can show government exactly how much is missing and where.

## What it does

One web app, three screens, sharing live state.

| Screen | For | What it does |
|---|---|---|
| **Helper** (`#/help`) | The patient, family, a bystander, a Rescue 1122 dispatcher | Urdu-first. Tap, speak or type what happened; first aid; then the best facility with reasons, a road route, a 1122 button, WhatsApp and SMS share. "We are going here" warns the hospital and holds the medicine for 90 minutes; with no internet, or no hospital console reachable, it says plainly that the hospital has not been told. The trip survives a reload and can be cancelled, which releases the hold. For dog bites it tracks the three-visit vaccine course. Works offline. |
| **Facility** (`#/facility`) | Hospital and clinic staff | One-tap stock counts with undo, fridge and doctor switches, patients on the way, and an activity record. |
| **District office** (`#/officer`) | Health officials | The supply gap, a live stock map, alerts, a forecast of which centres run out first, an exact placement plan with a reason for every site, stock moves that can be applied, and a simulation that can be re-run. |

`#/demo` shows all three side by side. A tap on one reaches the others within a second. "Demo controls" can start a **live room**, so a phone and a laptop share the same data, saved in a hosted database (Supabase).

The landing page (`#/`) opens on a 3D scene drawn with three.js: a district of hexagonal terrain, facilities glowing by status, deliveries riding arcs between them, and the three medicines turning on stands further down. It loads after the text and only on the landing page, so the emergency screens never download it.

## How it decides

### Where to send a patient

Facilities that cannot treat the patient right now are set aside, each with its reason: no stock, not enough for the group, no doctor on duty at this hour, a failed fridge, or a patient just reported the medicine missing. The rest are ranked by **expected time to treatment**:

```
expected minutes = travel time + (1 − confidence) × detour to the next facility that could treat
confidence       = stock depth factor × age-of-data factor
```

A hospital 10 minutes away whose count is three days old can rank below one 16 minutes away that confirmed an hour ago. Old data loses rank on its own; a patient confirming treatment restores it. One patient reporting the medicine missing demotes a facility and asks the next family to check first; it takes two reports to stop sending people there, so one mistaken tap cannot remove a hospital.

Code: [`src/core/ranking.ts`](src/core/ranking.ts)

### Where antivenom should sit

A mixed-integer programme, solved exactly in the browser by [HiGHS](https://highs.dev) in tens of milliseconds:

- **Decide** whole treatment courses per site.
- **Maximise** expected patients reached, weighted by time: full value within 60 minutes, falling to 20% at 4 hours.
- **Never** place antivenom where there is no doctor day and night, or where the fridge has failed.
- **Fair share:** when stock covers a fraction of need, no area is planned more than 1.25 times that fraction of its own demand. Without this rule any site can "use up" its stock on the nearest patients and every plan scores the same.
- **No tehsil left with nothing:** every tehsil that can store antivenom gets at least one course. The rule can be switched off to see what it costs.

If the solver cannot load, a greedy planner takes over and the screen says so.

Code: [`src/core/optimizer.ts`](src/core/optimizer.ts)

## Where AI helps, and where it is kept out

Three small models, trained by scripts in this repository, run on the device. No cloud AI service and no large language model is used.

| Model | What it does | How it was built | How it is kept in check |
|---|---|---|---|
| **Intake** ([`src/core/intake.ts`](src/core/intake.ts)) | Reads what someone says or types in Urdu script, Roman Urdu, English or Punjabi and fills in the first form: snake, or dog or other animal (cat, monkey, jackal, bat and other mammals, which WHO treats as rabies exposures), and how many people. | Logistic regression on hashed character n-grams, trained on sentences generated from our own phrase lists (`npm run train:intake`). 67 of 67 hand-written, unseen sentences classified correctly; real users will be messier. What the animal did (bleeding, scratch, only licked) comes from fixed word rules, not the model. | It only pre-fills, and says which answers it filled. What the animal did is left blank when the words do not say it, and "only licked" is never pre-selected. Below 60% confidence it says nothing. |
| **Availability** ([`src/core/availability.ts`](src/core/availability.ts)) | Estimates the chance the medicine is really on the shelf, from the age of the count, the depth of stock, how fast the facility uses it, and that facility's record with patients. | Logistic regression fitted to 60,000 simulated stock histories (`npm run train:availability`), because no real history exists yet. Each patient confirmation or "not there" report updates the facility's reliability. | It supplies one number to the ranking. No stock, no doctor on duty and a failed fridge are fixed rules it cannot override. |
| **Forecast** ([`src/core/forecast.ts`](src/core/forecast.ts)) | Predicts which facilities will run out of vaccine or antibody shots first, with a range. | Exponential smoothing over 30 days of daily use. The usage history in the demo is generated. | It ranks warnings for an officer, who decides what to move. |

**Not AI, on purpose:** first-aid text (fixed, from WHO guidance), the safety rules above, and the placement plan (exact optimisation with stated rules).

### What the prototype shows (demo data, modelled demand)

| | Today | With BiteLine |
|---|---|---|
| Antivenom on the shelf against yearly need | 498 of about 2,010 vials: 76% of patients would go without | Same stock; the gap is reported by tehsil |
| Expected patients a year within an hour of antivenom (planning model) | 33 | 48 |
| Treated within the hour (simulation of 250 years) | 11% | 20% with routing and the plan |
| Median time to antivenom, same patients (simulation) | 44 min | 19 min with routing and the plan |
| Facilities visited that could not treat, per patient (simulation) | 3.6 | 0 |
| Snakebite in a village near Kotli Sattian: time to antivenom | about 2 hours | 3 minutes once the plan's delivery has arrived and been confirmed, at the tehsil hospital that had none |

These figures come from the running app and can be reproduced on the Smart plan and Evidence tabs. They are estimates on simulated stock, not proof. The Smart plan is advice: it moves whole 10-vial courses only, keeps at least 3 courses at teaching and district hospitals, and a pharmacist checks every move before anything is sent. Moved vials count at the receiving hospital only once its staff confirm they arrived.

## What is real and what is not

**Real**

- Road travel times between 57 towns and 28 facilities, precomputed from the OpenStreetMap road network, and live road times and routes from the patient's position when online.
- The ranking rule, the placement solver, the transfer engine, the simulations and the three AI models. 220 unit tests cover them, including every row of our "every situation" table.
- Live rooms in a hosted database (Supabase Postgres with Realtime): devices that open the same room share stock, holds and cases, and every change is also written into tables an official can query (current stock per facility, every patient journey, the activity record, stock by tehsil). Tested between two separate browsers.
- First-aid text, fixed and bilingual. It was checked against WHO's snakebite first-aid page and rabies fact sheet on 28 Nov 2026 and corrected where it differed. Nothing is generated.
- Offline use: the app shell, first aid and the 1122 button work with no network.

**Simulated, and labelled on screen**

- Stock levels, update times, expiry dates and each facility's usage history.
- No phone numbers are stored, so the app never dials a number it cannot vouch for.
- Private hospital names are fictional. Of the 24 other facilities, 7 were found by name in OpenStreetMap, 10 are named in news reports or government documents, and 7 (two tehsil hospitals and five rural health centres) could not be confirmed and are marked "unverified" on screen. See `src/data/places.raw.ts` and `npm run verify:facilities`.
- Demand is modelled from population, terrain and published national figures, not from bite reports.
- Live rooms have no accounts: anyone with the room code can read and change that room's demo data. Browsers can write only through one checked database function, but facility logins are the first step after the hackathon.

**Not built**

- Facility logins; DHIS2 and NIH supply integration. (The hospital console keeps an activity record and an undo, but anyone can open it.)
- Access for feature phones by missed call or voice menu. (A helper can send the destination and the vaccine dates by SMS.)
- Fridge temperature sensors (the fridge status is a switch).

## Run it

Requires Node.js 22 or newer.

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run build      # type-check and build to dist/
npm run preview    # serve the production build
```

Rebuild the models and data (all outputs are committed, so this is optional):

```sh
npm run train:intake         # language model for the intake box
npm run train:availability   # stock-availability model
npm run verify:facilities    # check public facilities against OpenStreetMap
```

### Database (Supabase)

The app is already pointed at the team's Supabase project (`src/cloud.ts`; the URL and publishable key are public by design). To set up a new project:

```sh
SUPABASE_ACCESS_TOKEN=sbp_... SUPABASE_PROJECT_REF=yourref npm run db:setup
```

This applies `supabase/migrations/001_biteline.sql` and loads the facility list from `src/data/places.ts`. Then set `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` (see `.env.example`) before building. The access token is personal: never commit it.

What the database holds:

| Table or view | What it is |
|---|---|
| `rooms` | One row per live room: the shared state and its revision. Devices are told the moment it changes (Realtime). |
| `facilities` | The 28 facilities, loaded from the app's own data. |
| `stock_levels` | Current stock, fridge and doctor status per facility, per room. |
| `cases` | Every patient journey ever started in a room, with its outcome. Kept after a demo reset. |
| `activity_log` | Every stock change, fridge switch, delivery and outcome. |
| `tehsil_stock`, `case_outcomes` | Views for the district office: who can treat a snakebite now, by tehsil; journeys by outcome. |

Browsers can read; they write only through `push_world()`, which checks the shape and size of the state and keeps a write only if its revision is newer than the stored one, so two devices never end up disagreeing. A trigger writes each change out into the tables above. No names, phone numbers or patient locations are stored.

### Deploy

The build is a static site with relative paths and hash routing, so it works on any static host.

- **GitHub Pages (how the live demo is hosted):** `npm run deploy` builds and publishes `dist` to the `gh-pages` branch.
- **Vercel or Netlify:** import the repository. Build command `npm run build`, output directory `dist`.

### Rebuild the travel-time data (optional)

```sh
npm run geodata    # geocodes places and fetches the road-time matrix into src/data/geo.json
```

The output is committed, so the app never depends on those services to rank facilities.

## Project layout

```
src/core/        decision logic, pure TypeScript, unit-tested
  ranking.ts       who can treat this patient now, and in what order
  intake.ts        AI: understands what someone says or types
  availability.ts  AI: chance the medicine is really there; learns from patients
  forecast.ts      AI: when each facility will run out
  optimizer.ts     the placement model: HiGHS solve, greedy fallback, explanations
  transfers.ts     stock moves and alerts
  simulate.ts      antivenom simulation, rabies vial sharing
  world.ts         shared state and every way it can change
  rabies.ts        exposure category, visit schedule, calendar file
  firstAid.ts      fixed first-aid text, Urdu and English
  constants.ts     every planning assumption in one place
src/data/        facilities, towns, help points, road-time matrix
src/views/       Helper, Facility, Officer, Demo, Landing
src/ui/          map, charts, shared components
src/sync.ts      live rooms across devices, through the database
src/cloud.ts     the Supabase client, loaded only when a room is joined
src/ui/Landing3D.tsx  the landing page's three.js scenes
supabase/        database schema: tables, row-level security, the write function, views
scripts/         build-geodata, train-intake, train-availability, verify-facilities
docs/            refined idea and implementation plan
```

## Libraries and external services

Disclosed as the competition rules require.

### Libraries (npm)

| Library | Used for | Licence |
|---|---|---|
| React, React DOM | User interface | MIT |
| Vite, @vitejs/plugin-react | Build tool and dev server | MIT |
| TypeScript | Type checking | Apache-2.0 |
| Tailwind CSS, @tailwindcss/vite | Styling | MIT |
| Zustand | State store with persistence | MIT |
| @supabase/supabase-js | Live rooms: hosted database and realtime updates | MIT |
| three, @react-three/fiber | The landing page's 3D scenes | MIT |
| Leaflet, react-leaflet | Map | BSD-2-Clause, Hippocratic-2.1 |
| highs (HiGHS compiled to WebAssembly) | Exact solver for the placement plan | MIT |
| lucide-react | Icons | ISC |
| qrcode | QR code for joining a live room | MIT |
| @fontsource-variable/overpass | Latin typeface (Overpass), self-hosted | OFL-1.1 |
| @fontsource/noto-nastaliq-urdu | Urdu typeface (Noto Nastaliq Urdu), self-hosted | OFL-1.1 |
| Vitest | Unit tests | MIT |
| @types/react, @types/react-dom, @types/leaflet, @types/node, @types/qrcode, @types/three | Type definitions | MIT |

### External services and APIs

| Service | When | Used for | Key needed |
|---|---|---|---|
| OpenStreetMap tile server (`tile.openstreetmap.org`) | Runtime | Map background. © OpenStreetMap contributors | No |
| OSRM public demo server (`router.project-osrm.org`) | Runtime and build time | Road travel times and the route line. The app falls back to offline estimates if it does not answer | No |
| Nominatim (`nominatim.openstreetmap.org`) | Build time only | Refining place coordinates and checking that facilities exist | No |
| Supabase (`nlztyiwhglfjdtufastb.supabase.co`): Postgres, REST API and Realtime | Runtime, only after someone starts or joins a live room | Storing the shared demo state and telling the other devices in the room | Publishable key, public by design |
| Google Maps and WhatsApp | Runtime, only when the user taps the link | Turn-by-turn directions and sharing. These are plain links; no data is sent by the app | No |

### Browser features

Geolocation (only if the user picks "My current location"), Web Speech (read-aloud when the device has a voice for the language; speech-to-text for the intake box where the browser offers it, which in Chrome sends the audio to Google), Service Worker and Cache Storage (offline use), Local Storage (state on this device).

No analytics, no tracking, no accounts. What leaves the device: coordinates sent to the routing service to get road times, speech sent to the browser's recognition service if the microphone is used, and the demo state sent to the database if a live room is joined. Typed text is understood on the device.

### AI assistance

This prototype was written with Claude Code, an AI coding assistant, which the competition rules permit. Inside the product, the three models described above are small, trained by this repository's own scripts, and run on the device; no large language model or cloud AI service is called.

### Prior work

The team previously explored a related idea, "Antivenom Within Reach". No code from it is used. Everything in this repository was written during the build window (16 to 28 November 2026). New here: rabies and dog bites, live routing by stock and doctor, the confidence ranking, the facility loop with heads-up and holds, the fair-share placement model, the transfer engine, the three AI models, live rooms in a hosted database, and the 3D landing page.

## Sources for the problem

As cited in the team's pitch deck: WHO snakebite figures for Pakistan (last official count, via PLoS Neglected Tropical Diseases); National Institute of Health figures via The Express Tribune and SciDev.Net; Dawn (2025, 2026) on dog bites in Sindh and monsoon snakebites; APP via The Express Tribune, 3 October 2026, on the Rawalpindi vaccine shortage; a Myanmar cohort on delay and kidney injury (PMC6732752); a Sri Lankan antivenom reaction trial (PLoS Medicine, 2011); WHO guidance on rabies vaccines (2018) and snakebite management (2016); the WHO snakebite strategy (2019) and the Zero by 30 plan (2018).

## Licence
Copyrights ©️ 
Wania . Insha . M.Usaid . Abdul Raheem
MIT. See [LICENSE](LICENSE).
