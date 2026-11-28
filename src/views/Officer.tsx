import {
  ArrowRight, Check, CloudRain, Download, FlaskConical, Hospital, PackageCheck, Play, Scale, Snowflake, Stethoscope, TrendingDown, TriangleAlert, Truck, X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AVAILABILITY_MODEL, availabilityProbability, reliability } from '../core/availability';
import { ASV_VIALS_PER_COURSE, FAIR_SHARE_SLACK, MED_LABEL } from '../core/constants';
import { annualCourses, regionCourses } from '../core/demand';
import { forecastStockout, usageHistory, type StockoutForecast } from '../core/forecast';
import { zoneToFacilityMin } from '../core/geo';
import { loadSolver, resetSolver } from '../core/highsBrowser';
import { INTAKE_MODEL, understand } from '../core/intake';
import { evaluatePlacement, REFERRAL_RESERVE_COURSES, solvePlan, type Exclusion, type PlanInput, type PlanResult } from '../core/optimizer';
import { dataAgeHours } from '../core/ranking';
import {
  buildPlanInput, compareStrategies, coursesAfterMoves, currentCourses, evaluateCurrent, strandedVials, tehsilsWithoutStore, totalAntivenom, transfersForPlan,
  vaccineHubRows, vialsAfterMoves, type SimComparison,
} from '../core/region';
import { vialsPerPatient, type SimOutcome } from '../core/simulate';
import { buildAlerts, type Alert, type Transfer } from '../core/transfers';
import type { Facility, FacilityState, Med } from '../core/types';
import { FACILITIES, FACILITY_BY_ID, TEHSILS, TRAVEL_SOURCE, ZONES, ZONE_BY_ID } from '../data/places';
import { planningStates } from '../core/world';
import { formatAge, formatClock } from '../i18n';
import { useNow, useStore } from '../store';
import { More, Pill, Toggle } from '../ui/bits';
import { GapBar, OutcomeBar, OutcomeLegend } from '../ui/charts';
import { PageBand } from '../ui/chrome';
import RegionMap, { type MapDot, type MapLine } from '../ui/RegionMap';

type Tab = 'today' | 'plan' | 'stock' | 'evidence' | 'ai';

const EXCLUDED_TEXT: Record<Exclusion, string> = {
  no_24h_doctor: 'no doctor at night',
  fridge: 'fridge not working',
  private: 'not a provincial government store',
};

const fmt1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString();
const patientsText = (n: number) => `${fmt1(n)} patient${Math.round(n * 10) === 10 ? '' : 's'}`;

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-line px-6 py-6 first:border-t-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[19px] font-extrabold text-ink">{title}</h2>
        {aside}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

const TH = 'py-2 text-[13px] font-bold text-ink-3';

export default function Officer() {
  const shelf = useStore((s) => s.world.states);
  // Vials on the road are planned where they are going, so the plan never sends them twice.
  // Routing still uses only what is on each shelf.
  const states = useMemo(() => planningStates(shelf), [shelf]);
  const applyTransfers = useStore((s) => s.applyTransfers);
  const receiveAllIncoming = useStore((s) => s.receiveAllIncoming);
  const onRoad = useMemo(
    () => Object.entries(shelf).flatMap(([to, s]) => s.incoming.map((d) => ({ ...d, to }))).sort((a, b) => a.arriveAt - b.arriveAt),
    [shelf],
  );
  const now = useNow(30_000);

  const [tab, setTab] = useState<Tab>('today');
  const [monsoon, setMonsoon] = useState(false);
  const [floor, setFloor] = useState(true);

  const input = useMemo(() => buildPlanInput(states, { monsoon, equityFloor: floor }), [states, monsoon, floor]);
  const [plan, setPlan] = useState<PlanResult | null>(null);
  const [freePlan, setFreePlan] = useState<PlanResult | null>(null);

  // The plan re-solves whenever stock, season or the fairness rule changes.
  useEffect(() => {
    let live = true;
    void (async () => {
      const fair = await solvePlan(input, loadSolver);
      if (fair.solver === 'greedy') resetSolver();
      const free = await solvePlan({ ...input, equityFloor: false }, loadSolver);
      if (live) {
        setPlan(fair);
        setFreePlan(free);
      }
    })();
    return () => {
      live = false;
    };
  }, [input]);

  const needVials = regionCourses(ZONES, monsoon) * ASV_VIALS_PER_COURSE;
  const haveVials = totalAntivenom(states);
  const stranded = strandedVials(states, input);
  const alerts = useMemo(() => buildAlerts(FACILITIES, states, now), [states, now]);
  const transfers = useMemo(() => (plan ? transfersForPlan(states, input, plan.courses) : []), [plan, states, input]);
  /** What the moves really leave at each site: the numbers every screen quotes as "the smart plan". */
  const plannedVials = useMemo(() => (plan ? vialsAfterMoves(states, transfers) : null), [plan, states, transfers]);
  const fresh = FACILITIES.filter((f) => dataAgeHours(states[f.id], now) <= 24).length;
  const noStore = tehsilsWithoutStore(input);
  const gapPct = Math.round((1 - Math.floor(haveVials / ASV_VIALS_PER_COURSE) / (needVials / ASV_VIALS_PER_COURSE)) * 100);

  const dots: MapDot[] = [
    ...(tab === 'plan'
      ? ZONES.map((z) => ({
          ...z, id: `z-${z.id}`, color: '#1463b0', ring: '#1463b0', ringWidth: 1, ringOpacity: 0.35, opacity: 0.1,
          radius: 4 + Math.sqrt(annualCourses(z, monsoon)) * 2.4,
          label: `${z.name}: about ${fmt1(annualCourses(z, monsoon))} snakebite patients a year need antivenom`,
        }))
      : []),
    ...FACILITIES.map((f) => {
      const s = states[f.id];
      const site = input.sites.find((x) => x.id === f.id)!;
      const usable = site.eligible && s.stock.asv >= ASV_VIALS_PER_COURSE;
      const none = s.stock.asv === 0 && s.fridgeOk;
      const color = !s.fridgeOk ? '#d62839' : usable ? '#0a5c3a' : s.stock.asv > 0 ? '#f2b705' : '#ffffff';
      return {
        ...f, id: `f-${f.id}`, color, ring: none ? '#6c7c74' : '#ffffff', ringWidth: none ? 2 : 2.5,
        radius: 6 + Math.sqrt(s.stock.asv) * 1.05,
        label: `${f.name}: ${s.stock.asv} antivenom, ${s.stock.arv} vaccine, ${s.stock.rig} antibody. Updated ${formatAge(dataAgeHours(s, now), 'en')} ago`,
      };
    }),
  ];
  const lines: MapLine[] =
    tab === 'plan'
      ? transfers.map((m) => ({
          id: `${m.from}-${m.to}-${m.vials}`,
          points: [[FACILITY_BY_ID[m.from].lat, FACILITY_BY_ID[m.from].lng], [FACILITY_BY_ID[m.to].lat, FACILITY_BY_ID[m.to].lng]],
          color: '#1463b0', weight: 1.5 + Math.min(4, m.vials / 20), dashed: true,
        }))
      : [];

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'today', label: 'Today', count: alerts.length },
    { id: 'plan', label: 'Smart plan' },
    { id: 'stock', label: 'Stock' },
    { id: 'evidence', label: 'Evidence' },
    { id: 'ai', label: 'Where AI helps' },
  ];

  return (
    <div className="min-h-dvh bg-page">
      <PageBand active="/officer" wide>
        <div className="grid gap-x-12 gap-y-8 pt-4 pb-9 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-end">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[14px] font-bold text-white/65">District health office</p>
                <h1 className="mt-1 text-[30px] leading-tight font-extrabold tracking-tight">Rawalpindi, Murree and Attock</h1>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={monsoon}
                onClick={() => setMonsoon(!monsoon)}
                className={`flex h-10 items-center gap-2 rounded-full px-4 text-[14px] font-bold transition-colors ${monsoon ? 'bg-amber text-ink' : 'text-white ring-1 ring-white/30 ring-inset hover:bg-white/10'}`}
              >
                <CloudRain size={17} />
                Monsoon mode {monsoon ? 'on' : 'off'}
              </button>
            </div>
            <p className="mt-7 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="text-[72px] leading-none font-extrabold tracking-tight tabular-nums">{gapPct}%</span>
              <span className="max-w-sm text-[20px] leading-snug font-bold text-white/90">
                of snakebite patients would go without antivenom{monsoon ? ' at the monsoon rate' : ''}
              </span>
            </p>
            <div className="mt-5 max-w-2xl">
              <GapBar need={needVials} have={haveVials} />
            </div>
          </div>
          <dl className="grid grid-cols-3 divide-x divide-white/15">
            <Fact value={String(stranded)} label="vials that cannot treat anyone where they sit" alert={stranded > 0} />
            <Fact value={`${fresh}/${FACILITIES.length}`} label="facilities confirmed their counts in the last day" alert={fresh < FACILITIES.length * 0.6} />
            <Fact value={String(alerts.length)} label="things to act on today" alert={alerts.length > 0} />
          </dl>
        </div>
      </PageBand>

      <main className="mx-auto grid max-w-[1480px] gap-6 px-5 py-6 sm:px-8 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="panel min-w-0 overflow-hidden">
          <div role="tablist" className="flex gap-7 overflow-x-auto overflow-y-hidden border-b border-line px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tabs.map((x) => (
              <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)} className="tab flex items-center gap-2">
                {x.label}
                {x.count ? <span className="rounded-full bg-amber px-2 py-0.5 text-[12px] leading-none font-extrabold text-ink">{x.count}</span> : null}
              </button>
            ))}
          </div>

          <div key={tab} className="enter">
            {tab === 'today' && <Today alerts={alerts} states={states} plannedVials={plannedVials} monsoon={monsoon} />}
            {tab === 'plan' && (
              <Plan
                input={input} plan={plan} freePlan={freePlan} states={states} transfers={transfers} noStore={noStore}
                floor={floor} setFloor={setFloor} monsoon={monsoon} onApply={() => applyTransfers(transfers)}
                onRoad={onRoad} onSkipDelivery={receiveAllIncoming}
              />
            )}
            {tab === 'stock' && <Stock states={states} now={now} input={input} />}
            {tab === 'evidence' && <Evidence states={states} monsoon={monsoon} />}
            {tab === 'ai' && <AiPage states={states} />}
          </div>
        </div>

        <aside className="min-w-0 xl:sticky xl:top-5 xl:self-start">
          <div className="panel relative overflow-hidden">
            <RegionMap dots={dots} lines={lines} fit={FACILITIES} fitKey="region" tone="quiet" maxZoom={10} className="h-[560px]" />
            <ul className="absolute start-3 bottom-3 z-10 grid gap-1.5 rounded-xl bg-white/95 px-3.5 py-3 text-[13px] font-semibold text-ink-2 shadow-[var(--shadow-soft)] backdrop-blur">
              <Legend color="#0a5c3a" text="Can treat a snakebite now" />
              <Legend color="#f2b705" text="Has antivenom it cannot use" />
              <Legend color="#d62839" text="Fridge not working" />
              <Legend color="#ffffff" ring text="No antivenom" />
              {tab === 'plan' && <Legend color="#1463b0" faint text="Where bites are expected" />}
              {tab === 'plan' && <Legend color="#1463b0" line text="Suggested stock move" />}
            </ul>
          </div>
          <p className="mt-2 px-1 text-[13px] text-ink-3">
            Bigger circles hold more antivenom. Travel times: {TRAVEL_SOURCE === 'osrm' ? 'OpenStreetMap road network' : 'straight-line estimates'}.
          </p>
        </aside>
      </main>
    </div>
  );
}

function Fact({ value, label, alert }: { value: string; label: string; alert: boolean }) {
  return (
    <div className="px-5 first:ps-0">
      <dt className={`text-[34px] leading-none font-extrabold tracking-tight tabular-nums ${alert ? 'text-amber' : 'text-white'}`}>{value}</dt>
      <dd className="mt-2 text-[14px] leading-snug text-white/70">{label}</dd>
    </div>
  );
}

function Legend({ color, text, faint, line, ring }: { color: string; text: string; faint?: boolean; line?: boolean; ring?: boolean }) {
  return (
    <li className="flex items-center gap-2.5">
      {line ? (
        <span className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: color }} />
      ) : (
        <span className={`h-3.5 w-3.5 rounded-full ${ring ? 'border-2 border-ink-3' : ''}`} style={{ background: color, opacity: faint ? 0.3 : 1 }} />
      )}
      {text}
    </li>
  );
}

/* ----------------------------------------------------------------- today */

function alertText(a: Alert): { title: string; action: string } {
  const name = FACILITY_BY_ID[a.facilityId].name;
  const med = a.med ? MED_LABEL[a.med].toLowerCase() : '';
  switch (a.kind) {
    case 'fridge':
      return { title: `${name}: fridge not working`, action: `${a.detail} vials at risk. Move them to the nearest working fridge today.` };
    case 'reported_out':
      return { title: `${name}: a patient reported no ${med}`, action: 'Patients are being sent elsewhere. Ask staff to confirm their counts.' };
    case 'expiry':
      return { title: `${name}: ${med} expires in ${a.detail} days`, action: 'Move it to a busier site so it is used first.' };
    case 'stale':
      return { title: `${name}: counts are ${formatAge(a.detail, 'en')} old`, action: 'Patients are sent here less often until staff confirm.' };
    case 'stray_vials':
      return { title: `${name}: ${a.detail} antivenom vials, less than one course`, action: 'Not enough to treat one patient. Combine with another site.' };
  }
}

function Today({
  alerts, states, plannedVials, monsoon,
}: {
  alerts: Alert[];
  states: Record<string, FacilityState>;
  plannedVials: Record<string, number> | null;
  monsoon: boolean;
}) {
  const rows = TEHSILS.map((tehsil) => {
    const need = ZONES.filter((z) => z.tehsil === tehsil).reduce((sum, z) => sum + annualCourses(z, monsoon), 0) * ASV_VIALS_PER_COURSE;
    const facs = FACILITIES.filter((f) => f.tehsil === tehsil);
    const have = facs.reduce((sum, f) => sum + states[f.id].stock.asv, 0);
    const planned = plannedVials ? facs.reduce((sum, f) => sum + (plannedVials[f.id] ?? 0), 0) : null;
    return { tehsil, need, have, planned };
  });
  const maxNeed = Math.max(...rows.map((r) => r.need));

  const downloadCsv = () => {
    const head = 'Tehsil,Vials needed a year,Vials on the shelf,Vials in smart plan,Shortfall against need\n';
    const body = rows.map((r) => `${r.tehsil},${Math.round(r.need)},${r.have},${r.planned ?? ''},${Math.max(0, Math.round(r.need - r.have))}`).join('\n');
    const blob = new Blob([`BiteLine antivenom gap report (DEMO DATA, modelled demand)\n${head}${body}\n`], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'biteline-antivenom-gap.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <Section title="Act on today">
        {alerts.length === 0 ? (
          <p className="flex items-center gap-2 text-[16px] text-ink-2">
            <Check size={18} strokeWidth={3} className="text-sign" /> Nothing needs attention.
          </p>
        ) : (
          <ul className="grid gap-2">
            {alerts.map((a, i) => {
              const { title, action } = alertText(a);
              const Icon = a.kind === 'fridge' ? Snowflake : TriangleAlert;
              const urgent = a.kind === 'fridge' || a.kind === 'reported_out';
              return (
                <li key={i} className={`flex gap-3.5 rounded-xl px-4 py-3 ${urgent ? 'bg-rescue-soft' : 'bg-page'}`}>
                  <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ${urgent ? 'bg-rescue text-white' : 'bg-amber-soft text-amber-deep'}`}>
                    <Icon size={16} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[15.5px] font-bold text-ink">{title}</p>
                    <p className="text-[14.5px] text-ink-2">{action}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Forecasts states={states} />

      <Section
        title="Antivenom need and stock by tehsil"
        aside={
          <button type="button" onClick={downloadCsv} className="btn btn-quiet !min-h-10 !px-3.5 !text-[14px]">
            <Download size={16} /> Gap report (CSV)
          </button>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-[15px]">
            <thead>
              <tr className="border-b border-line">
                <th className={`${TH} text-start`}>Tehsil</th>
                <th className={`${TH} text-start`}>Vials needed a year</th>
                <th className={`${TH} px-2 text-end`}>On the shelf</th>
                <th className={`${TH} ps-2 text-end`}>Smart plan</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.tehsil} className="border-b border-line last:border-0">
                  <td className="py-2.5 font-bold text-ink">{r.tehsil}</td>
                  <td className="py-2.5">
                    <div className="flex items-center gap-2.5">
                      <div className="h-2.5 rounded-full bg-none" style={{ width: `${Math.max(4, (r.need / maxNeed) * 62)}%` }} title={`${Math.round(r.need)} vials needed a year`} />
                      <span className="tabular-nums text-ink-2">{Math.round(r.need)}</span>
                    </div>
                  </td>
                  <td className={`px-2 py-2.5 text-end font-extrabold tabular-nums ${r.have === 0 ? 'text-rescue-deep' : 'text-ink'}`}>{r.have}</td>
                  <td className="py-2.5 ps-2 text-end font-extrabold tabular-nums text-sign">{r.planned ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4">
          <More label="Where the need figures come from">
            Need is modelled from each area's population and terrain, scaled from the last official national snakebite count, assuming one bite in five needs antivenom. It is not yet based on bite reports; reports from the helper screen would replace it.
          </More>
        </div>
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ plan */

function Plan({
  input, plan, freePlan, states, transfers, noStore, floor, setFloor, monsoon, onApply, onRoad, onSkipDelivery,
}: {
  /** Deliveries sent but not yet confirmed by the receiving hospital. */
  onRoad: { id: string; from: string; to: string; vials: number; arriveAt: number }[];
  onSkipDelivery: () => void;
  input: PlanInput;
  plan: PlanResult | null;
  freePlan: PlanResult | null;
  states: Record<string, FacilityState>;
  transfers: Transfer[];
  noStore: string[];
  floor: boolean;
  setFloor: (v: boolean) => void;
  monsoon: boolean;
  onApply: () => void;
}) {
  const today = useMemo(() => evaluateCurrent(states, input), [states, input]);
  // Scored on what the moves really leave behind, not on the solver's ideal: moves go in whole
  // courses, so stray vials can leave a site a course short of the solver's answer.
  const after = useMemo(() => coursesAfterMoves(states, input, transfers), [states, input, transfers]);
  const planned = useMemo(() => (plan ? evaluatePlacement(input, after) : null), [plan, input, after]);
  const [applied, setApplied] = useState(false);

  if (!plan || !planned) return <p className="px-6 py-10 text-center text-[16px] font-semibold text-ink-3">Solving the plan...</p>;

  const afterVials = vialsAfterMoves(states, transfers);
  const sites = input.sites
    .filter((s) => s.eligible)
    .map((s) => ({ site: s, f: FACILITY_BY_ID[s.id], now: states[s.id].stock.asv, plan: afterVials[s.id] ?? 0, served: planned.served[s.id] }))
    .filter((r) => r.now > 0 || r.plan > 0)
    .sort((a, b) => b.plan - a.plan);
  const excludedWithStock = input.sites.filter((s) => !s.eligible && states[s.id].stock.asv > 0);

  // Places stock alone cannot fix: no site allowed to hold antivenom within the hour.
  const gaps = ZONES.map((z) => {
    const best = input.sites.filter((s) => s.eligible).reduce((m, s) => Math.min(m, zoneToFacilityMin(z.id, s.id)), Infinity);
    return { zone: z, min: best };
  })
    .filter((g) => g.min > 60)
    .sort((a, b) => b.min - a.min);

  const values = (e: typeof today) => ({ within60: e.within60, within120: e.within120, later: e.later, none: e.unreached });
  const floorOnly = freePlan && plan.floorApplied ? Object.keys(plan.courses).filter((id) => plan.courses[id] > 0 && (freePlan.courses[id] ?? 0) === 0) : [];
  const moved = transfers.reduce((sum, m) => sum + m.vials, 0);
  const sitesUsed = Object.values(after).filter((c) => c > 0).length;
  const placedCourses = Object.values(after).reduce((a, b) => a + b, 0);

  return (
    <>
      <Section
        title="Same vials, better placed"
        aside={
          <Pill tone={plan.solver === 'highs' ? 'ok' : 'warn'} icon={<FlaskConical size={14} />}>
            {plan.solver === 'highs' ? `Solved exactly in ${Math.max(1, Math.round(plan.ms))} ms` : 'Solver unavailable: greedy plan'}
          </Pill>
        }
      >
        <div className="grid gap-5">
          <OutcomeBar title="Today's placement" note="patients a year within an hour of antivenom" headline={fmt1(today.within60)} values={values(today)} format={(v) => fmt1(v)} />
          <OutcomeBar title="Smart plan" note="patients a year within an hour of antivenom" headline={fmt1(planned.within60)} values={values(planned)} format={(v) => fmt1(v)} emphasis />
          <OutcomeLegend />
          <More label="How to read this">
            Expected snakebite patients a year who need antivenom, by how soon they could reach it. Both rows use the same {input.totalVials} vials and the same rule that no area takes more than its fair share. The plan row counts what
            the moves below really leave: {placedCourses} whole courses across {sitesUsed} sites{monsoon ? ', planned for the monsoon' : ''}. Vials short of a whole course stay where they are. The grey part is the supply gap: no placement can close it.
          </More>
        </div>
      </Section>

      <Section title="Moves that get there" aside={transfers.length > 0 ? <span className="text-[14.5px] font-semibold text-ink-3">{transfers.length} moves, {moved} vials</span> : undefined}>
        {onRoad.length > 0 && (
          <div className="mb-4 rounded-xl bg-cold-soft px-4 py-3">
            <p className="flex items-start gap-2.5 text-[15.5px] font-bold text-ink">
              <Truck size={18} className="mt-0.5 shrink-0 text-cold" />
              <span>
                {onRoad.length} deliver{onRoad.length === 1 ? 'y' : 'ies'} on the road, {onRoad.reduce((sum, d) => sum + d.vials, 0)} vials. Each counts at the receiving hospital only once its staff confirm it arrived;
                until then no family is sent there for it.
              </span>
            </p>
            <ul className="mt-2 grid gap-1 ps-7 text-[14.5px] text-ink-2">
              {onRoad.map((d) => (
                <li key={d.id}>
                  {d.vials} vials, {FACILITY_BY_ID[d.from]?.name ?? d.from} to {FACILITY_BY_ID[d.to]?.name ?? d.to}, arriving about {formatClock(d.arriveAt)}
                </li>
              ))}
            </ul>
            <button type="button" onClick={onSkipDelivery} className="btn btn-quiet mt-3 !min-h-10 !text-[15px]">
              <PackageCheck size={17} /> Skip to after delivery (demo)
            </button>
          </div>
        )}
        {transfers.length === 0 ? (
          <p className={`flex items-center gap-2.5 rounded-xl px-4 py-3 text-[15.5px] font-bold ${applied ? 'bg-sign-tint text-sign-deep' : 'bg-page text-ink-2'}`}>
            <Check size={18} strokeWidth={3} />
            {applied
              ? onRoad.length > 0
                ? 'Moves sent. Families are routed on the new stock as each hospital confirms its delivery.'
                : 'Moves delivered. Families are now routed on the new stock.'
              : 'Stock already matches the plan.'}
          </p>
        ) : (
          <>
            <p className="mb-3 flex items-start gap-2.5 rounded-xl bg-page px-4 py-3 text-[14.5px] text-ink-2">
              <FlaskConical size={17} className="mt-0.5 shrink-0 text-ink-3" />
              <span>This plan is advice, not an order. A pharmacist checks every move, and any stock from a failed fridge, before anything is sent. Stock levels are demo data.</span>
            </p>
            <button
              type="button"
              onClick={() => {
                onApply();
                setApplied(true);
              }}
              className="btn btn-lg btn-primary w-full"
            >
              <Play size={19} /> Apply these moves
            </button>
            <ul className="mt-3 divide-y divide-line">
              {transfers.map((m) => (
                <li key={`${m.from}-${m.to}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-[15px]">
                  <Truck size={16} className="shrink-0 text-cold" />
                  <span className="font-bold text-ink">{FACILITY_BY_ID[m.from].name}</span>
                  <ArrowRight size={16} className="shrink-0 text-ink-3" />
                  <span className="font-bold text-ink">{FACILITY_BY_ID[m.to].name}</span>
                  <span className="ms-auto flex items-center gap-3">
                    {m.reason !== 'rebalance' && <Pill tone="bad">{m.reason === 'fridge' ? 'Fridge not working' : 'No doctor at night'}</Pill>}
                    <span className="text-[14px] text-ink-3">{m.min} min by road</span>
                    <span className="min-w-[72px] text-end font-extrabold tabular-nums text-ink">
                      {m.vials} vial{m.vials === 1 ? '' : 's'}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>

      <Section title="Each site's share, and why">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-[15px]">
            <thead>
              <tr className="border-b border-line">
                <th className={`${TH} text-start`}>Site</th>
                <th className={`${TH} px-2 text-end`}>Now</th>
                <th className={`${TH} px-2 text-end`}>Plan</th>
                <th className={`${TH} ps-4 text-start`}>Why</th>
              </tr>
            </thead>
            <tbody>
              {sites.map((r) => {
                const diff = r.plan - r.now;
                const top = r.served ? [...r.served.zones].sort((a, b) => b.patients - a.patients).slice(0, 3).map((z) => ZONE_BY_ID[z.id].name) : [];
                return (
                  <tr key={r.site.id} className="border-b border-line align-top last:border-0">
                    <td className="py-3">
                      <span className="font-bold text-ink">{r.f.name}</span>
                      <span className="block text-[13.5px] text-ink-3">{r.f.tehsil}</span>
                    </td>
                    <td className="px-2 py-3 text-end tabular-nums text-ink-3">{r.now}</td>
                    <td className="px-2 py-3 text-end">
                      <span className="text-[17px] font-extrabold tabular-nums text-ink">{r.plan}</span>
                      {diff !== 0 && <span className={`block text-[13.5px] font-bold tabular-nums ${diff > 0 ? 'text-sign' : 'text-ink-3'}`}>{diff > 0 ? `+${diff}` : diff}</span>}
                    </td>
                    <td className="py-3 ps-4 text-[14.5px] leading-relaxed text-ink-2">
                      {r.served ? (
                        <>
                          Serves {top.join(', ')}
                          {r.served.zones.length > 3 ? ` and ${r.served.zones.length - 3} more` : ''}: about {patientsText(r.served.patients)} a year, {Math.round(r.served.avgMin)} min away on average.
                        </>
                      ) : (
                        'Holds no stock in the plan.'
                      )}
                      {floorOnly.includes(r.site.id) && <span className="block font-bold text-cold">Kept by the "no tehsil left with nothing" rule.</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {excludedWithStock.length > 0 && (
          <p className="mt-4 rounded-xl bg-page px-4 py-3 text-[14.5px] text-ink-2">
            Cannot give antivenom safely, so their stock moves out:{' '}
            {excludedWithStock.map((s, i) => (
              <span key={s.id}>
                {i > 0 && '; '}
                <strong className="text-ink">{FACILITY_BY_ID[s.id].name}</strong> ({EXCLUDED_TEXT[s.excluded!]})
              </span>
            ))}
            .
          </p>
        )}
      </Section>

      <Section title="Rules the plan never breaks">
        <ul className="grid gap-2.5 text-[15.5px] text-ink">
          <Rule icon={<Stethoscope size={16} />}>Antivenom only where a doctor is on duty day and night and the fridge works.</Rule>
          <Rule icon={<Check size={16} strokeWidth={3} />}>
            Stock moves in whole courses of {ASV_VIALS_PER_COURSE} vials, at least one course a trip, and each site is restocked from one store where it can be. Only stock that cannot be used where it sits moves as a smaller lot.
          </Rule>
          <Rule icon={<Hospital size={16} />}>
            Teaching and district hospitals keep at least {REFERRAL_RESERVE_COURSES} courses ({REFERRAL_RESERVE_COURSES * ASV_VIALS_PER_COURSE} vials) for the severe cases referred to them. This reserve is a planning
            assumption to agree with the district pharmacist.
          </Rule>
          <Rule icon={<Scale size={16} />}>No area is planned more than {FAIR_SHARE_SLACK} times its fair share of a short supply.</Rule>
        </ul>
        <div className="mt-4">
          <Toggle icon={<Scale size={20} />} label="No tehsil left with nothing" checked={floor} onChange={setFloor} onText="On: every tehsil that can store antivenom gets a course" offText="Off: stock goes wherever it reaches the most patients" />
        </div>
        {plan.floorApplied && freePlan && (
          <p className="mt-3 text-[15px] text-ink-2">
            {floorOnly.length > 0 ? (
              <>
                Without this rule, <strong className="text-ink">{[...new Set(floorOnly.map((id) => FACILITY_BY_ID[id].tehsil))].join(', ')}</strong> would get nothing.{' '}
                {freePlan.value - plan.value < 0.05
                  ? 'Here, keeping it costs almost nothing.'
                  : `Keeping it costs ${fmt1(freePlan.value - plan.value)} of ${fmt1(freePlan.value)} time-weighted patients a year.`}
              </>
            ) : (
              'With this stock the rule costs nothing: every tehsil earns a course on its own demand.'
            )}
          </p>
        )}
        {noStore.length > 0 && (
          <p className="mt-3 flex items-start gap-2.5 rounded-xl bg-rescue-soft px-4 py-3 text-[15px] font-semibold text-rescue-deep">
            <Snowflake size={18} className="mt-0.5 shrink-0" />
            {noStore.join(', ')}: no site can hold antivenom right now. Fix the fridge and this tehsil gets its share back.
          </p>
        )}
      </Section>

      {gaps.length > 0 && (
        <Section title="What stock alone cannot fix">
          <p className="text-[15px] text-ink-2">These areas are more than an hour from any hospital allowed to hold antivenom. They need a doctor on duty at night closer by.</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {gaps.map((g) => (
              <li key={g.zone.id}>
                <Pill tone="warn" icon={<X size={13} strokeWidth={3} />}>
                  {g.zone.name}: {Math.round(g.min)} min
                </Pill>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

function Rule({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-sign-soft text-sign">{icon}</span>
      <span>{children}</span>
    </li>
  );
}

/* ----------------------------------------------------------------- stock */

function Stock({ states, now, input }: { states: Record<string, FacilityState>; now: number; input: PlanInput }) {
  const num = (n: number) => <span className={`text-[16px] font-extrabold tabular-nums ${n === 0 ? 'text-none' : 'text-ink'}`}>{n}</span>;
  return (
    <Section title="Every vial, at every facility">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-[15px]">
          <thead>
            <tr className="border-b border-line">
              <th className={`${TH} text-start`}>Facility</th>
              <th className={`${TH} px-2 text-end`}>Antivenom</th>
              <th className={`${TH} px-2 text-end`}>Vaccine</th>
              <th className={`${TH} px-2 text-end`}>Antibody</th>
              <th className={`${TH} ps-4 text-start`}>Status</th>
              <th className={`${TH} text-end`}>Updated</th>
            </tr>
          </thead>
          <tbody>
            {FACILITIES.map((f) => {
              const s = states[f.id];
              const age = dataAgeHours(s, now);
              const site = input.sites.find((x) => x.id === f.id)!;
              const under = site.eligible && s.stock.asv > 0 && s.stock.asv < ASV_VIALS_PER_COURSE;
              return (
                <tr key={f.id} className="border-b border-line last:border-0 hover:bg-page">
                  <td className="py-2.5">
                    <a href={`#/facility?id=${f.id}`} className="font-bold text-ink underline decoration-line underline-offset-4 hover:decoration-sign">
                      {f.name}
                    </a>
                    <span className="block text-[13.5px] text-ink-3">{f.tehsil}</span>
                  </td>
                  <td className="px-2 py-2.5 text-end">{num(s.stock.asv)}</td>
                  <td className="px-2 py-2.5 text-end">{num(s.stock.arv)}</td>
                  <td className="px-2 py-2.5 text-end">{num(s.stock.rig)}</td>
                  <td className="py-2.5 ps-4">
                    <div className="flex flex-wrap gap-1.5">
                      {!s.fridgeOk && <Pill tone="bad" icon={<Snowflake size={13} />}>Fridge down</Pill>}
                      {f.doctor === 'day' && <Pill tone="warn" icon={<Stethoscope size={13} />}>Day only</Pill>}
                      {under && <Pill tone="warn">Under one course</Pill>}
                      {f.sector === 'private' && <Pill tone="mute">Fictional</Pill>}
                      {f.sector === 'cantonment' && <Pill tone="mute">Cantonment</Pill>}
                      {f.checked === 'unverified' && <Pill tone="warn">Location unverified</Pill>}
                      {s.trust.bad > 0 && <Pill tone="bad">{s.trust.bad} patient report{s.trust.bad === 1 ? '' : 's'}</Pill>}
                      {s.fridgeOk && f.doctor === '24h' && f.sector === 'public' && !under && <Pill tone="ok" icon={<Check size={13} strokeWidth={3} />}>Ready</Pill>}
                    </div>
                  </td>
                  <td className={`py-2.5 text-end text-[14px] whitespace-nowrap ${age > 48 ? 'font-bold text-rescue-deep' : age > 24 ? 'font-bold text-amber-deep' : 'text-ink-2'}`}>
                    {formatAge(age, 'en')} ago
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

/* -------------------------------------------------------------- evidence */

function Evidence({ states, monsoon }: { states: Record<string, FacilityState>; monsoon: boolean }) {
  const [supply, setSupply] = useState(1);
  const [sim, setSim] = useState<SimComparison | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    let live = true;
    setRunning(true);
    const id = window.setTimeout(() => {
      void (async () => {
        const input = buildPlanInput(states, { monsoon, equityFloor: true, supplyFactor: supply });
        const plan = await solvePlan(input, loadSolver);
        const base = currentCourses(states, input);
        // More supply for "today" means the same pattern, scaled.
        const scaled = Object.fromEntries(Object.entries(base).map(([k, c]) => [k, Math.round(c * supply)]));
        const result = compareStrategies(input, scaled, plan.courses, 250, 2026);
        if (live) {
          setSim(result);
          setRunning(false);
        }
      })();
    }, 150);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [states, monsoon, supply]);

  const hub = useMemo(() => vaccineHubRows([22, 16, 10, 6]), []);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const row = (o: SimOutcome) => ({ within60: o.within60, within120: o.within120, later: o.later, none: o.untreated });
  // Medians over the same patients (treated in all three rows), so the rows compare like with like.
  const note = (o: SimOutcome, sameMedian: number | null) =>
    `${o.wastedTrips.toFixed(1)} wasted trips per patient${sameMedian != null ? `, ${Math.round(sameMedian)} min median to antivenom for the same patients` : ''}`;

  return (
    <>
      <Section title="A simulated year of snakebites, with and without BiteLine">
        <label className="block rounded-xl bg-page px-4 py-3">
          <span className="flex items-baseline justify-between gap-3 text-[15px] font-bold text-ink">
            Antivenom supply
            <span className="tabular-nums text-sign">
              {supply === 1 ? "today's" : `${supply} times today's`}: {Math.round(totalAntivenom(states) * supply)} vials
            </span>
          </span>
          <input type="range" min={0.5} max={4} step={0.5} value={supply} onChange={(e) => setSupply(Number(e.target.value))} className="mt-2 w-full" aria-label="Antivenom supply as a multiple of today's" />
        </label>

        {sim ? (
          <div className={`mt-5 grid gap-5 transition-opacity ${running ? 'opacity-50' : ''}`}>
            <OutcomeBar title="Today: no information" note={note(sim.today, sim.sameMedian.today)} headline={pct(sim.today.within60)} values={row(sim.today)} format={pct} />
            <OutcomeBar title="BiteLine routing, today's placement" note={note(sim.routingOnly, sim.sameMedian.routingOnly)} headline={pct(sim.routingOnly.within60)} values={row(sim.routingOnly)} format={pct} />
            <OutcomeBar
              title="BiteLine routing and smart placement"
              note={note(sim.routingAndPlan, sim.sameMedian.routingAndPlan)}
              headline={pct(sim.routingAndPlan.within60)}
              values={row(sim.routingAndPlan)}
              format={pct}
              emphasis
            />
            <OutcomeLegend />
            <p className="text-[14.5px] leading-relaxed text-ink-2">
              Median times count only the patients all three rows treat ({pct(sim.sameMedian.share)} of them), so each row is timed on the same people.
              {sim.today.medianMin != null && sim.routingOnly.medianMin != null && sim.routingOnly.medianMin > sim.today.medianMin && (
                <>
                  {' '}
                  Counted over everyone each row treats, BiteLine routing looks slower ({Math.round(sim.today.medianMin)} to {Math.round(sim.routingOnly.medianMin)} min) only because it also reaches
                  patients who went without before, and they mostly live further away.
                </>
              )}
            </p>
            <p className="rounded-xl bg-sign-tint px-4 py-3 text-[15px] leading-relaxed font-semibold text-sign-deep ring-1 ring-sign-soft ring-inset">
              Treated within the hour rises from {pct(sim.today.within60)} to {pct(sim.routingAndPlan.within60)}. Today, {pct(Math.max(0, sim.today.untreated - sim.routingOnly.untreated))} of patients go without although a course existed for them; with BiteLine, none do.
            </p>
          </div>
        ) : (
          <p className="mt-5 text-[16px] font-semibold text-ink-3">Running the simulation...</p>
        )}
        <div className="mt-4">
          <More label="How the simulation works, and its limits">
            250 simulated years. Patients appear at random in proportion to modelled risk. Without BiteLine a family tries the nearest facility, then the next, up to four. With it they go straight to the nearest site that still has a course. Each site's yearly allotment is used first come, first served. Stock is demo data and demand is modelled, so these are estimates, not proof.
          </More>
        </div>
      </Section>

      <Section title="Why rabies vaccine belongs at busy centres">
        <p className="text-[15.5px] leading-relaxed text-ink-2">
          One opened vial serves up to four visits, then must be thrown away the same day. A quiet clinic opens a vial for almost every visit; a busy centre shares them.
        </p>
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <table className="w-full text-[15px]">
            <thead>
              <tr className="border-b border-line">
                <th className={`${TH} text-start`}>Visits a day at one centre</th>
                <th className={`${TH} text-end`}>Vials per patient</th>
              </tr>
            </thead>
            <tbody>
              {[0.3, 1, 3, 10, 30].map((v) => (
                <tr key={v} className="border-b border-line last:border-0">
                  <td className="py-2.5 text-ink">{v < 1 ? 'One every three days' : v}</td>
                  <td className="py-2.5 text-end text-[16px] font-extrabold tabular-nums text-ink">{vialsPerPatient(v).toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="w-full text-[15px]">
            <thead>
              <tr className="border-b border-line">
                <th className={`${TH} text-start`}>Centres giving vaccine</th>
                <th className={`${TH} px-2 text-end`}>Vials a year</th>
                <th className={`${TH} text-end`}>Average trip</th>
              </tr>
            </thead>
            <tbody>
              {hub.map((r) => (
                <tr key={r.centres} className="border-b border-line last:border-0">
                  <td className="py-2.5 text-ink">{r.centres === hub[0].centres ? `All ${r.centres} public facilities` : `${r.centres} largest`}</td>
                  <td className="px-2 py-2.5 text-end text-[16px] font-extrabold tabular-nums text-ink">{r.vialsPerYear.toLocaleString()}</td>
                  <td className="py-2.5 text-end tabular-nums text-ink-2">{Math.round(r.avgTravelMin)} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 rounded-xl bg-page px-4 py-3 text-[15px] leading-relaxed text-ink-2">
          The honest reading: at this region's volume most centres are already busy, so closing small sites saves about{' '}
          <strong className="text-ink">{Math.round((1 - hub[2].vialsPerYear / hub[0].vialsPerYear) * 100)}%</strong> of vials while trips get{' '}
          <strong className="text-ink">{Math.round(hub[2].avgTravelMin - hub[0].avgTravelMin)} minutes</strong> longer. The waste is at the quietest clinics, and that is where referral to a hub pays.
        </p>
      </Section>
    </>
  );
}

/* -------------------------------------------------------------- forecast */

function Spark({ history }: { history: number[] }) {
  const days = history.slice(-14);
  const max = Math.max(1, ...days);
  return (
    <svg width={14 * 6} height={24} role="img" aria-label="Vials used on each of the last 14 days" className="shrink-0">
      {days.map((v, i) => {
        const h = Math.max(2, (v / max) * 22);
        return <rect key={i} x={i * 6} y={24 - h} width={4} height={h} rx={1} fill={i === days.length - 1 ? '#0a5c3a' : '#c9d2cd'} />;
      })}
    </svg>
  );
}

/** AI forecast: which shelves empty first if nothing changes. */
function Forecasts({ states }: { states: Record<string, FacilityState> }) {
  const rows = useMemo(() => {
    const out: { f: Facility; med: Med; history: number[]; fc: StockoutForecast }[] = [];
    for (const f of FACILITIES) {
      for (const med of ['arv', 'rig'] as Med[]) {
        const history = usageHistory(f.id, f.kind, med);
        const fc = forecastStockout(states[f.id].stock[med], history);
        if (fc && states[f.id].stock[med] > 0 && fc.days <= 10) out.push({ f, med, history, fc });
      }
    }
    return out.sort((a, b) => a.fc.days - b.fc.days).slice(0, 6);
  }, [states]);

  return (
    <Section
      title="Likely to run out first"
      aside={
        <Pill tone="cold" icon={<TrendingDown size={14} />}>
          AI forecast
        </Pill>
      }
    >
      {rows.length === 0 ? (
        <p className="text-[15.5px] text-ink-2">No facility is forecast to run out of vaccine or antibody shots within ten days.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map(({ f, med, history, fc }) => (
            <li key={`${f.id}-${med}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-[15.5px] font-bold text-ink">{f.name}</p>
                <p className="text-[14px] text-ink-2">
                  {MED_LABEL[med]}: {states[f.id].stock[med]} left, using about {fc.perDay.toFixed(1)} a day
                </p>
              </div>
              <Spark history={history} />
              <p className="min-w-[132px] text-end">
                <span className={`text-[19px] font-extrabold tabular-nums ${fc.days < 4 ? 'text-rescue-deep' : 'text-ink'}`}>{fc.days < 1 ? 'today' : `${Math.round(fc.days)} day${Math.round(fc.days) === 1 ? '' : 's'}`}</span>
                <span className="block text-[13px] text-ink-3">
                  between {Math.max(0, Math.floor(fc.low))} and {Math.ceil(fc.high)}
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3">
        <More label="How this is forecast">
          Each facility's daily use over the last 30 days is smoothed so that recent days count most; stock divided by that rate gives the days left, and the range comes from how much its daily use varies. In this demo the 30-day history is generated, because no real usage has been logged yet. The grey bars show the last 14 days.
        </More>
      </div>
    </Section>
  );
}

/* -------------------------------------------------------------------- AI */

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-xl bg-page px-4 py-3">
      <p className="text-[24px] leading-none font-extrabold tracking-tight tabular-nums text-ink">{value}</p>
      <p className="mt-1.5 text-[13.5px] leading-snug text-ink-2">{label}</p>
    </div>
  );
}

/** Where AI is used, how well each model does, and where it is deliberately kept out. */
function AiPage({ states }: { states: Record<string, FacilityState> }) {
  const [text, setText] = useState('mere bete ko kuttay ne kaat liya hai, khoon nikal raha hai');
  const read = understand(text);
  const learned = FACILITIES.filter((f) => states[f.id].trust.ok + states[f.id].trust.bad > 0);
  const p = (hours: number) => `${Math.round(availabilityProbability(3, hours) * 100)}%`;

  return (
    <>
      <Section title="Three models help. None of them treats anyone.">
        <p className="text-[15.5px] leading-relaxed text-ink-2">
          AI does the parts that need judgement under uncertainty: understanding messy language, estimating whether a count can still be trusted, and warning before a shelf empties. First aid, the hard safety rules and the placement plan are fixed or exact, so every decision can be explained.
        </p>
      </Section>

      <Section title="1. Understands what people say or type" aside={<Pill tone="cold">Runs on the phone, offline</Pill>}>
        <p className="text-[15.5px] leading-relaxed text-ink-2">
          A text classifier reads Urdu script, Roman Urdu, English and Punjabi and fills in the first form. The person sees what it understood and corrects it before anything else happens.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Stat value={`${INTAKE_MODEL.heldOut.biteCorrect}/${INTAKE_MODEL.heldOut.sentences}`} label="bite type right on hand-written sentences it never saw" />
          <Stat value={`${INTAKE_MODEL.heldOut.exposureCorrect}/${INTAKE_MODEL.heldOut.exposureSentences}`} label="skin broken or not, on the same unseen sentences" />
          <Stat value={INTAKE_MODEL.trainedOn.toLocaleString()} label="training sentences, generated from our own phrase lists" />
        </div>
        <label className="mt-4 block text-[15px] font-bold text-ink">
          Try it
          <input value={text} onChange={(e) => setText(e.target.value)} className="field mt-1.5 !font-medium" placeholder="Type a sentence in any of the four" />
        </label>
        <p className="mt-2.5 flex flex-wrap items-center gap-2 text-[15px] text-ink-2">
          {read.bite ? (
            <>
              <Pill tone="ok">{read.bite === 'snake' ? 'Snake bite' : 'Dog bite'}</Pill>
              <Pill tone="mute">
                {read.patients} patient{read.patients === 1 ? '' : 's'}
              </Pill>
              {read.bite === 'dog' && <Pill tone="mute">{read.exposure === 'broken' ? 'Skin broken' : read.exposure === 'scratch' ? 'Scratch, no bleeding' : read.exposure === 'touch' ? 'Skin: only licked or touched' : 'Skin: not said'}</Pill>}
              <span>{Math.round(read.confidence * 100)}% sure</span>
            </>
          ) : (
            <Pill tone="warn">Not sure: the person chooses with the buttons</Pill>
          )}
        </p>
        <div className="mt-3">
          <More label="Limits">
            The test sentences were written by the same team that wrote the training phrases, so real users will be messier than this score suggests. Below 60% confidence the model says nothing and the person uses the two buttons.
          </More>
        </div>
      </Section>

      <Section title="2. Estimates whether the medicine is really there" aside={<Pill tone="cold">Learns from patients</Pill>}>
        <p className="text-[15.5px] leading-relaxed text-ink-2">
          A stock count is a claim that ages. This model turns a count's age, the depth of stock and how fast the facility uses the medicine into a probability, which the ranking then weighs against travel time. Each time a patient confirms being treated, or reports the medicine missing, that facility's reliability moves.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <Stat value={p(1)} label="count confirmed 1 hour ago" />
          <Stat value={p(24)} label="1 day ago" />
          <Stat value={p(60)} label="2.5 days ago" />
          <Stat value={p(96)} label="4 days ago" />
        </div>
        <p className="mt-3 text-[14.5px] text-ink-2">
          {learned.length === 0
            ? 'No patient has confirmed or contradicted a count in this session yet. Finish a journey in the helper view and watch a facility appear here.'
            : 'Learned in this session: '}
          {learned.map((f, i) => (
            <span key={f.id}>
              {i > 0 && '; '}
              <strong className="text-ink">{f.name}</strong> {Math.round(reliability(states[f.id].trust) * 100)}% reliable ({states[f.id].trust.ok} confirmed, {states[f.id].trust.bad} contradicted)
            </span>
          ))}
          {learned.length > 0 && '.'}
        </p>
        <div className="mt-3">
          <More label="How it was trained, and its limits">
            A logistic regression with four inputs, fitted to {AVAILABILITY_MODEL.trainedOn.toLocaleString()} simulated stock histories and tested on {AVAILABILITY_MODEL.testedOn.toLocaleString()} more (accuracy {Math.round(AVAILABILITY_MODEL.accuracy * 100)}%, Brier score {AVAILABILITY_MODEL.brier}). There is no real history yet, so the simulation's rates are our assumptions; a pilot would retrain it on logged patient confirmations. Two patient reports block a facility by a fixed rule, not by the model.
          </More>
        </div>
      </Section>

      <Section title="3. Warns before a shelf empties" aside={<Pill tone="cold">On the Today tab</Pill>}>
        <p className="text-[15.5px] leading-relaxed text-ink-2">
          Exponential smoothing over each facility's daily use gives days of stock left, with a range. It ranks the warnings; an officer decides what to move. The same usage rate feeds model 2, so a busy centre's old count is trusted less than a quiet one's.
        </p>
      </Section>

      <Section title="What AI is not allowed to do">
        <ul className="grid gap-2.5 text-[15.5px] text-ink">
          <Rule icon={<X size={16} strokeWidth={3} />}>Write or change first-aid advice. That text is fixed and comes from WHO guidance.</Rule>
          <Rule icon={<X size={16} strokeWidth={3} />}>Send anyone to a place with no stock, no doctor on duty or a failed fridge. Those limits are rules.</Rule>
          <Rule icon={<X size={16} strokeWidth={3} />}>Decide where antivenom is stored. That is an exact optimisation with stated rules.</Rule>
          <Rule icon={<X size={16} strokeWidth={3} />}>Act without a person seeing it. What the intake model understood is shown and confirmed first.</Rule>
        </ul>
      </Section>
    </>
  );
}
