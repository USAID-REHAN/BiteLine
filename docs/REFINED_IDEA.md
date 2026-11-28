# BiteLine — Refined Idea

CYE Hackathon 2026 · Track 2, Healthcare · written Nov 28, 2026 from `BiteLine_Complete_Idea_Plan.pptx`

## The pitch in one line

**Maps show hospitals. BiteLine shows medicine.**
After a snakebite or dog bite, BiteLine sends you to the nearest place that has the medicine *and* a doctor right now, and it gives health officials the plan for where scarce vials should sit.

*Sahi jagah, sahi waqt.*

## What stays from the original deck

The core is sound and stays: two bite emergencies, one app; patients never pick a medicine; antivenom only where a doctor can handle a reaction; rabies vaccine at busy hubs; an explainable optimiser instead of buzzwords; the honest-limits slide. The sourced numbers and the Rawalpindi October 2026 story are the strongest assets in the deck.

## What changes, and why

| # | Refinement | What it fixes | Criterion it lifts |
|---|---|---|---|
| 1 | **Lead with the gap we can close.** We cannot make antivenom. We can end the door-to-door search. The headline promise becomes "no wasted trips", and the supply gap becomes the evidence we hand government. | The deck's own warning: with supply at about 1 in 4, no plan treats many more people. A jury will find that in Q&A if we lead with "saves lives through optimisation". | Impact |
| 2 | **Three roles, one live loop.** Helper (family, bystander, 1122 dispatcher) → facility staff → district officer. Staff taps "−1" and the helper's route changes within a second. | The deck had two views and mentioned stock updates in passing. The whole system depends on that update, so it becomes a first-class screen and the centre of the demo. | Technical, Presentation |
| 3 | **Rank by expected time to treatment, not distance.** Score = travel time + (chance the medicine is not there × the detour that costs). Confidence comes from stock depth, age of the last update, and patient confirmations. | "Nearest hospital with stock" is what any team would build. This is a named, explainable method that handles stale data with maths, not a warning label. | Innovation |
| 4 | **Self-healing data.** Four mechanisms: one-tap staff update, patient "did you get it?" confirmation, automatic decay of old data, and a patient-reported stock-out that reroutes the next family. | The first question every judge asks: "Why would hospitals keep this updated?" | Impact, Innovation |
| 5 | **Heads-up and soft hold.** "I'm going here" tells the hospital who is coming and holds one treatment course for 90 minutes. | Two families sent to the last dose. It also gives staff a reason to keep the screen open: they get warning before a patient arrives. | Innovation, Impact |
| 6 | **The first user is the helper, not the victim.** No install, no login, a web link that works offline and shares over WhatsApp. Rescue 1122 dispatchers use the same screen. | "Will a farmer bitten in a field download an app?" No. His nephew, the lady health worker, or the 1122 operator opens a link. | Impact |
| 7 | **The optimiser runs live and explains itself.** A real mixed-integer solver (HiGHS) runs in the browser, shows its solve time, and every allocation has a "why". An equity switch shows what "no tehsil left with nothing" costs. | A slide that says "smart plan" earns nothing. A plan that re-solves on stage when a judge changes the supply earns Technical points. | Technical |
| 8 | **Numbers the jury can reproduce.** A built-in simulation compares today's placement and behaviour with BiteLine. Slide numbers come from the app, not from an offline spreadsheet. | Simulation claims on slides cannot be checked. Ours can be re-run in front of the jury. | Technical, Presentation |
| 9 | **Safety by design, with AI where it helps.** Three small on-device models do the uncertain parts: understanding spoken or typed Urdu, Roman Urdu, English and Punjabi; estimating whether a stock count can still be trusted; forecasting stock-outs. Nothing generative touches medical advice. First aid is fixed text from WHO guidance, with read-aloud. Dog bites are triaged by WHO exposure category to decide vaccine or vaccine plus antibody shot. | "Medical claims get tested." A deterministic, sourced rule set is the strongest answer in a room where other teams demo chatbots giving medical advice. | Innovation, Impact |
| 10 | **Cut to a spine.** No accounts, no SMS gateway, no hardware sensors, no quantum. Fridge status is a toggle; sensors are roadmap. | A 13-day build judged on a working prototype. Every screen that exists must work on stage. | Technical |

## How it works

```
   HELPER (phone, Urdu)            FACILITY (one-tap)            OFFICER (dashboard)
   ────────────────────            ───────────────────           ─────────────────────
   What happened?                  Stock  − [ 20 ] +             Live stock map
   → first aid, read aloud         Fridge OK   Doctor on duty    Need vs supply = the gap
   → best place, with reasons      Incoming patients:            Smart plan (solver, explained)
   → "I'm going"  ───────────────► heads-up + 90 min hold        Transfers: move before stock-out
   → "Did you get it?" ──────────► confirms or flags stock ────► Alerts: stale, fridge, expiry
                                                                 Evidence: re-runnable simulation
```

### The ranking rule (refinement 3)

For each facility that can treat this patient now (has enough medicine after holds, a working fridge, a doctor on duty at this hour):

```
expected minutes = travel time + (1 − confidence) × detour to the next stocked facility
confidence       = stock depth factor × data age factor      (0.1 if a patient just reported it empty)
```

A hospital 10 minutes away with stock last confirmed three days ago can rank below one 16 minutes away confirmed an hour ago. The app says why, in one line, and offers "call to check" on the stale one.

### The placement model (refinement 7)

- Decide: whole treatment courses per site (never stray vials).
- Maximise: expected patients reached, weighted by how fast they arrive (full value within 60 minutes, falling to 20% at 4 hours).
- Rules it cannot break: antivenom only at sites with a 24-hour doctor and a working fridge; total stock is fixed; every tehsil with an eligible site gets at least one course (the equity floor, which can be switched off to show its cost).
- Fair share: when stock covers a fraction of need, no area is planned more than 1.25 times that fraction of its own demand. We added this during the build. Without it, at one quarter of needed supply, any site can "use up" its stock on its nearest patients, every plan scores the same, and the solver's answer is arbitrary.
- Travel times: real road times between every town and every facility, precomputed from OpenStreetMap.

### What the build taught us

- With today's stock, the planning model puts 33 expected patients a year within an hour of antivenom; the plan raises that to 48, using the same vials.
- In the random-arrival simulation, treated-within-the-hour goes from 11% (today) to 14% (routing alone) to 19% (routing and plan). The ceiling is about one in four, because that is all the antivenom there is. That ceiling is the argument for more supply.
- A failed fridge at a tehsil's only hospital leaves the whole tehsil unable to store antivenom. The dashboard now says so.
- Some areas are more than an hour from any hospital allowed to hold antivenom. Stock cannot fix that; a doctor on duty at night can. The dashboard lists them.
- Rabies vial sharing is real at the level of one clinic (2.6 vials per patient at a quiet clinic, 0.8 at a busy one) but small across this region (about 5%), because most centres are already busy. We say that on screen rather than overclaim.

## Scope

**Built and working in the prototype**

- Helper flow in Urdu and English: triage, first aid with read-aloud, ranked facilities with reasons, map and route, 1122 call, WhatsApp share, Google Maps hand-off.
- Every row of the deck's "every situation" table: stock-out reroute, night-time doctor filter, stale-data demotion with call button, mass bite, motorway, monsoon, fridge failure, offline.
- Dog-bite follow-up: three-visit schedule (days 0, 3, 7), calendar file, re-routing on each visit day.
- Facility console: one-tap counts, fridge and doctor toggles, incoming patients, treated or turned away.
- Officer dashboard: stock map, gap figure, live optimiser with equity switch and monsoon mode, transfer suggestions that can be applied, alerts, gap report download.
- Evidence tab: antivenom simulation (today vs BiteLine) with a supply slider, and the rabies vial-sharing simulation.
- Live sync between the three screens, and a split-screen demo page for the video and the pitch.

**Simulated, and labelled on screen**

- Stock levels, phone numbers, and private hospital names are demo data. A banner says so on every screen.
- Demand is modelled from published national figures and population, not from bite reports.
- Sync runs between tabs on one device. A hosted database is the first step after the hackathon.

**Roadmap, not built**

- Hosted backend with facility logins; DHIS2 and NIH supply integration.
- Feature-phone access by missed call or IVR in Urdu, Punjabi, Pothwari.
- Fridge temperature sensors.

## Honesty rules (kept from the deck, now enforced in the product)

1. "DEMO DATA" is on every screen. Nobody should think stock is live.
2. Say "rabies vaccine and antibody shot". Never "booster". Never suggest self-treatment.
3. No doctor has signed off. Say that doctors review the rules before any pilot.
4. Partnerships are intended, not agreed.
5. This builds on an earlier idea of ours (Antivenom Within Reach). All code here was written inside the competition window; say plainly what is new: rabies, live routing by stock and doctor, the confidence ranking, the facility loop, the transfer engine.
6. Simulations are estimates, not proof.

## The demo (2 minutes, also the spine of the live pitch)

| Time | Screen | What the jury sees |
|---|---|---|
| 0:00 | Title | "In October, Rawalpindi families went door to door for rabies vaccine while public hospitals nearby had free stock." |
| 0:15 | Helper, Urdu | Tap "کتے نے کاٹا". First aid appears and is read aloud. |
| 0:35 | Helper, results | Nearest hospital is private and has no vaccine. BiteLine sends the family to the THQ that does, and says why. |
| 0:55 | Split screen | Tap "I'm going". The hospital console shows the heads-up. Staff taps the last vials away; the helper's route changes. |
| 1:15 | Officer | The gap: vials needed against vials available. Run the smart plan; it solves in milliseconds. Click a site to see why it got its share. |
| 1:35 | Officer | Apply the transfers. Back on the phone, a hill village's time to antivenom drops. |
| 1:50 | Close | "We can't make more medicine. We can make sure nobody dies looking for it. Sahi jagah, sahi waqt." |

Every step of this table can be done on the app's `#/demo` page, which shows the three screens side by side.
