# BiteLine

**Maps show hospitals. BiteLine shows medicine.**

After a snakebite or a dog bite, BiteLine sends you to the nearest place that has the medicine *and* a doctor right now. It also shows health officials where scarce antivenom should sit, and how large the gap is.

CYE Hackathon 2026 · Track 2, Healthcare · *Sahi jagah, sahi waqt*

- Live demo: _add deployment link_
- Video walkthrough (2 min): _add link_
- Team: _add names and university_

> **This is a prototype running on demo data.** Stock levels, phone numbers and private hospital names are simulated, and the app says so on every screen. No clinician has reviewed the rules yet. It does not replace a doctor. In an emergency in Pakistan, call 1122.

## Why

In October 2026, families in Rawalpindi went from door to door looking for rabies vaccine. Private hospitals had run out; public hospitals nearby had free stock. The medicine existed. Nobody could see where.

Pakistan has one antivenom producer and far less antivenom than it needs. We cannot make more. We can make sure nobody loses the critical hours looking for it, and we can show government exactly how much is missing and where.

## What it does

One web app, three screens, sharing live state.

| Screen | For | What it does |
|---|---|---|
| **Helper** (`#/help`) | The patient, family, a bystander, a Rescue 1122 dispatcher | Urdu-first. Two taps to first aid, then the best facility with reasons, a road route, a 1122 button, WhatsApp share. "We are going here" warns the hospital and holds the medicine for 90 minutes. For dog bites it tracks the three-visit vaccine course. Works offline. |
| **Facility** (`#/facility`) | Hospital and clinic staff | One-tap stock counts, fridge and doctor switches, and a list of patients on the way. |
| **District office** (`#/officer`) | Health officials | The supply gap, a live stock map, alerts, an exact placement plan with a reason for every site, stock moves that can be applied, and a simulation that can be re-run. |

`#/demo` shows all three side by side. A tap on one reaches the others within a second.

## How it decides

### Where to send a patient

Facilities that cannot treat the patient right now are set aside, each with its reason: no stock, not enough for the group, no doctor on duty at this hour, a failed fridge, or a patient just reported the medicine missing. The rest are ranked by **expected time to treatment**:

```
expected minutes = travel time + (1 − confidence) × detour to the next facility that could treat
confidence       = stock depth factor × age-of-data factor
```

A hospital 10 minutes away whose count is three days old can rank below one 16 minutes away that confirmed an hour ago. Old data loses rank on its own; a patient confirming treatment restores it; a patient reporting a stock-out removes the facility until staff confirm their counts.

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

### What the prototype shows (demo data, modelled demand)

| | Today | With BiteLine |
|---|---|---|
| Antivenom on the shelf against yearly need | 498 of about 2,010 vials: 76% of patients would go without | Same stock; the gap is reported by tehsil |
| Expected patients a year within an hour of antivenom (planning model) | 33 | 49 |
| Treated within the hour (simulation of 250 years) | 11% | 14% with routing alone, 20% with routing and the plan |
| Facilities visited that could not treat, per patient (simulation) | 3.6 | 0 |
| Snakebite in a village near Kotli Sattian: time to antivenom | about 2 hours | 3 minutes after the plan's stock moves, at the tehsil hospital that had none |

These figures come from the running app and can be reproduced on the Smart plan and Evidence tabs. They are estimates on simulated stock, not proof.

## What is real and what is not

**Real**

- Road travel times between 57 towns and 28 facilities, precomputed from the OpenStreetMap road network, and live road times and routes from the patient's position when online.
- The ranking rule, the placement solver, the transfer engine and the simulations. 106 unit tests cover them, including every row of our "every situation" table.
- First-aid text, fixed and bilingual, following WHO guidance. Nothing is generated.
- Offline use: the app shell, first aid and the 1122 button work with no network.

**Simulated, and labelled on screen**

- Stock levels, update times, expiry dates and phone numbers.
- Private hospital names are fictional. Public facility names and positions were typed from memory and refined against OpenStreetMap; they must be verified with the district health authority before any pilot.
- Demand is modelled from population, terrain and published national figures, not from bite reports.
- Live sync works between tabs and frames on one device. A hosted database is the first step after the hackathon.

**Not built**

- Facility logins and a hosted backend; DHIS2 and NIH supply integration.
- Access for feature phones by missed call or voice menu.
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

### Deploy

The build is a static site with relative paths and hash routing, so it works on any static host.

- **Vercel or Netlify:** import the repository. Build command `npm run build`, output directory `dist`.
- **GitHub Pages:** publish the contents of `dist`.

### Rebuild the travel-time data (optional)

```sh
npm run geodata    # geocodes places and fetches the road-time matrix into src/data/geo.json
```

The output is committed, so the app never depends on those services to rank facilities.

## Project layout

```
src/core/        decision logic, pure TypeScript, unit-tested
  ranking.ts       who can treat this patient now, and in what order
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
scripts/         build-geodata.mjs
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
| Leaflet, react-leaflet | Map | BSD-2-Clause, Hippocratic-2.1 |
| highs (HiGHS compiled to WebAssembly) | Exact solver for the placement plan | MIT |
| lucide-react | Icons | ISC |
| @fontsource-variable/overpass | Latin typeface (Overpass), self-hosted | OFL-1.1 |
| @fontsource/noto-nastaliq-urdu | Urdu typeface (Noto Nastaliq Urdu), self-hosted | OFL-1.1 |
| Vitest | Unit tests | MIT |
| @types/react, @types/react-dom, @types/leaflet, @types/node | Type definitions | MIT |

### External services and APIs

| Service | When | Used for | Key needed |
|---|---|---|---|
| OpenStreetMap tile server (`tile.openstreetmap.org`) | Runtime | Map background. © OpenStreetMap contributors | No |
| OSRM public demo server (`router.project-osrm.org`) | Runtime and build time | Road travel times and the route line. The app falls back to offline estimates if it does not answer | No |
| Nominatim (`nominatim.openstreetmap.org`) | Build time only | Refining place coordinates | No |
| Google Maps and WhatsApp | Runtime, only when the user taps the link | Turn-by-turn directions and sharing. These are plain links; no data is sent by the app | No |

### Browser features

Geolocation (only if the user picks "My current location"), Web Speech (read-aloud, when the device has a voice for the language), Service Worker and Cache Storage (offline use), Local Storage (state on this device).

No analytics, no tracking, no accounts. Nothing the user enters leaves the device, apart from coordinates sent to the routing service to get road times.

### AI assistance

This prototype was written with Claude Code, an AI coding assistant, which the competition rules permit. No language model runs inside the product: first aid is fixed text, and routing and placement are deterministic and explainable.

### Prior work

The team previously explored a related idea, "Antivenom Within Reach". No code from it is used. Everything in this repository was written during the build window (16 to 28 November 2026). New here: rabies and dog bites, live routing by stock and doctor, the confidence ranking, the facility loop with heads-up and holds, the fair-share placement model, and the transfer engine.

## Sources for the problem

As cited in the team's pitch deck: WHO snakebite figures for Pakistan (last official count, via PLoS Neglected Tropical Diseases); National Institute of Health figures via The Express Tribune and SciDev.Net; Dawn (2025, 2026) on dog bites in Sindh and monsoon snakebites; APP via The Express Tribune, 3 October 2026, on the Rawalpindi vaccine shortage; a Myanmar cohort on delay and kidney injury (PMC6732752); a Sri Lankan antivenom reaction trial (PLoS Medicine, 2011); WHO guidance on rabies vaccines (2018) and snakebite management (2016); the WHO snakebite strategy (2019) and the Zero by 30 plan (2018).

## Licence

MIT. See [LICENSE](LICENSE).
