import { BadgeCheck, Check, Dog, Stethoscope, ThermometerSnowflake, TriangleAlert, Users, X } from 'lucide-react';
import { ASV_VIALS_PER_COURSE, MED_LABEL, REPORT_OUT_HOURS } from '../core/constants';
import { dataAgeHours } from '../core/ranking';
import type { Case, Med } from '../core/types';
import { FACILITIES, FACILITY_BY_ID, TEHSILS } from '../data/places';
import { formatAge, formatClock } from '../i18n';
import { useHour, useNow, useStore } from '../store';
import { Pill, SnakeGlyph, Stepper, Toggle } from '../ui/bits';
import { PageBand } from '../ui/chrome';

const KIND_LABEL = { teaching: 'Teaching hospital', dhq: 'District hospital', thq: 'Tehsil hospital', rhc: 'Rural health centre', private: 'Private hospital' } as const;

function needText(c: Case): string {
  return (Object.keys(c.need) as Med[]).map((m) => `${c.need[m]} ${MED_LABEL[m].toLowerCase()}`).join(' + ');
}

/** One-tap stock updates and the heads-up list. Everything staff do here changes routing at once. */
export default function Facility({ facilityId, onSelect }: { facilityId: string; onSelect: (id: string) => void }) {
  const facility = FACILITY_BY_ID[facilityId] ?? FACILITIES[0];
  const id = facility.id;
  const state = useStore((s) => s.world.states[id]);
  const cases = useStore((s) => s.world.cases);
  const holds = useStore((s) => s.world.holds);
  const { adjustStock, setFridge, setDoctor, confirmCounts, ackCase, resolveCase } = useStore.getState();
  const now = useNow(10_000);
  const hour = useHour();

  const mine = cases.filter((c) => c.facilityId === id);
  const open = mine.filter((c) => c.status === 'enroute' || c.status === 'ack');
  const closed = mine.filter((c) => c.status === 'treated' || c.status === 'turned_away').slice(0, 4);
  const heldFor = (med: Med) => holds.filter((h) => h.facilityId === id && h.med === med && h.expiresAt > now).reduce((sum, h) => sum + h.units, 0);

  const age = dataAgeHours(state, now);
  const reports = (Object.keys(state.reportedOut) as Med[]).filter((m) => {
    const at = state.reportedOut[m]!;
    return at > state.updatedAt && now - at < REPORT_OUT_HOURS * 3_600_000;
  });
  const dayOnly = facility.doctor === 'day';
  const closedNow = dayOnly && (hour < 8 || hour >= 20);

  const tile = (med: Med): { hint: string; tone: 'ok' | 'warn' | 'empty' } => {
    const qty = state.stock[med];
    const held = heldFor(med);
    if (qty === 0) return { hint: 'None left', tone: 'empty' };
    if (held > 0) return { hint: `${held} held for patients`, tone: 'warn' };
    if (med === 'asv') {
      if (qty < ASV_VIALS_PER_COURSE) return { hint: 'Less than one course', tone: 'warn' };
      const courses = Math.floor(qty / ASV_VIALS_PER_COURSE);
      return { hint: `${courses} full course${courses === 1 ? '' : 's'}`, tone: 'ok' };
    }
    return { hint: 'vials', tone: 'ok' };
  };

  const freshTone = age > 48 ? 'bad' : age > 24 ? 'warn' : 'ok';

  return (
    <div className="min-h-dvh bg-page">
      <PageBand active="/facility">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pt-4 pb-8">
          <div className="min-w-0">
            <p className="text-[14px] font-bold text-white/65">Hospital console</p>
            <h1 className="mt-1 text-[34px] leading-tight font-extrabold tracking-tight">{facility.name}</h1>
            <p lang="ur" dir="rtl" className="ur-tight text-left text-[22px] font-bold text-white/85">
              {facility.nameUr}
            </p>
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14.5px] font-semibold text-white/75">
              <span>{KIND_LABEL[facility.kind]}</span>
              <span className="h-1 w-1 rounded-full bg-white/40" />
              <span>{facility.tehsil} tehsil</span>
              <span className="h-1 w-1 rounded-full bg-white/40" />
              <span className={`flex items-center gap-1.5 ${dayOnly ? 'text-amber' : ''}`}>
                <Stethoscope size={15} /> {dayOnly ? 'Doctor 8 am to 8 pm' : 'Doctor day and night'}
              </span>
            </p>
          </div>
          <label className="grid gap-1.5 text-[13.5px] font-bold text-white/70">
            Signed in as
            <select value={id} onChange={(e) => onSelect(e.target.value)} className="field !h-11 min-w-64 !border-transparent !text-[15px]">
              {TEHSILS.map((tehsil) => (
                <optgroup key={tehsil} label={tehsil}>
                  {FACILITIES.filter((f) => f.tehsil === tehsil).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </div>
      </PageBand>

      <main className="mx-auto max-w-[1240px] px-5 py-7 sm:px-8">
        {reports.length > 0 && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl bg-rescue-soft px-5 py-4 ring-1 ring-rescue/30 ring-inset">
            <TriangleAlert size={22} className="mt-0.5 shrink-0 text-rescue-deep" />
            <div>
              <p className="text-[17px] font-bold text-rescue-deep">A patient reported no {reports.map((m) => MED_LABEL[m].toLowerCase()).join(' or ')} here</p>
              <p className="text-[15px] text-ink">Families are being sent elsewhere until you check the shelf and confirm your counts.</p>
            </div>
          </div>
        )}

        <div className="grid gap-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <section className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[22px] font-extrabold text-ink">On the shelf now</h2>
              <Pill tone={freshTone}>
                {freshTone === 'ok' ? <Check size={13} strokeWidth={3} /> : <TriangleAlert size={13} />}
                Confirmed {formatAge(age, 'en')} ago
              </Pill>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-3">
              <Stepper label={MED_LABEL.asv} {...tile('asv')} value={state.stock.asv} onStep={(d) => adjustStock(id, 'asv', d)} bigStep={ASV_VIALS_PER_COURSE} flashKey={`asv-${state.stock.asv}`} />
              <Stepper label={MED_LABEL.arv} {...tile('arv')} value={state.stock.arv} onStep={(d) => adjustStock(id, 'arv', d)} flashKey={`arv-${state.stock.arv}`} />
              <Stepper label={MED_LABEL.rig} {...tile('rig')} value={state.stock.rig} onStep={(d) => adjustStock(id, 'rig', d)} flashKey={`rig-${state.stock.rig}`} />
            </div>

            <div className={`mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4 ${freshTone === 'ok' ? 'bg-sign-tint ring-1 ring-sign-soft ring-inset' : 'bg-amber-soft'}`}>
              <div className="min-w-0">
                <p className="text-[16px] font-bold text-ink">{freshTone === 'ok' ? 'Counts are up to date' : 'Counts need confirming'}</p>
                <p className="text-[14.5px] text-ink-2">
                  {freshTone === 'bad'
                    ? 'Nobody has confirmed these for over two days, so families are sent here less often.'
                    : 'If the numbers above match the shelf, confirm with one tap. Fresh counts send patients to you first.'}
                </p>
              </div>
              <button type="button" onClick={() => confirmCounts(id)} className="btn btn-primary shrink-0">
                <BadgeCheck size={20} />
                Counts are correct
              </button>
            </div>

            <h2 className="mt-8 text-[22px] font-extrabold text-ink">Can you treat patients right now?</h2>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <Toggle
                icon={<ThermometerSnowflake size={20} />}
                label="Medicine fridge"
                checked={state.fridgeOk}
                onChange={(v) => setFridge(id, v)}
                onText="Working, 2 to 8 °C"
                offText="Not working: stock at risk"
              />
              <Toggle
                icon={<Stethoscope size={20} />}
                label="Doctor on duty"
                checked={state.doctorPresent && !closedNow}
                onChange={(v) => setDoctor(id, v)}
                onText="Present now"
                offText={closedNow ? 'Closed at this hour' : 'Away: patients sent elsewhere'}
              />
            </div>
          </section>

          <section className="min-w-0">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[22px] font-extrabold text-ink">Patients on the way</h2>
              {open.length > 0 && <span className="grid h-8 min-w-8 place-items-center rounded-full bg-sign px-2 text-[15px] font-extrabold text-white">{open.length}</span>}
            </div>

            {open.length === 0 ? (
              <div className="mt-4 rounded-2xl border-[1.5px] border-dashed border-line bg-white px-6 py-10 text-center">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-page text-ink-3">
                  <Users size={22} />
                </span>
                <p className="mt-3 text-[16px] font-bold text-ink">Nobody is on the way</p>
                <p className="mx-auto mt-1 max-w-xs text-[14.5px] text-ink-3">When a family chooses this hospital, they appear here with their arrival time and what they need.</p>
              </div>
            ) : (
              <ul className="mt-4 grid gap-4">
                {open.map((c) => (
                  <li key={c.id} className="enter overflow-hidden rounded-2xl bg-white shadow-[var(--shadow-soft)] ring-[1.5px] ring-sign ring-inset">
                    <div className="flex items-center justify-between gap-3 bg-sign px-5 py-3 text-white">
                      <span className="flex items-center gap-2.5 text-[17px] font-bold">
                        {c.bite === 'snake' ? <SnakeGlyph className="h-6 w-6" /> : <Dog size={22} />}
                        {c.bite === 'snake' ? 'Snake bite' : `Dog bite, category ${c.category}`}
                      </span>
                      <span className="text-[26px] leading-none font-extrabold tabular-nums">
                        {c.etaMin} <span className="text-[14px] font-bold">min</span>
                      </span>
                    </div>
                    <div className="px-5 py-4">
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[15px]">
                        <dt className="text-ink-3">Patients</dt>
                        <dd className="font-bold text-ink">{c.patients}</dd>
                        <dt className="text-ink-3">Needs</dt>
                        <dd className="font-bold text-ink">{needText(c)}</dd>
                        <dt className="text-ink-3">Arriving</dt>
                        <dd className="font-bold text-ink">about {formatClock(c.createdAt + c.etaMin * 60_000)}</dd>
                      </dl>
                      {c.flag === 'hold_released' && (
                        <p className="mt-3 flex items-start gap-2 rounded-xl bg-rescue-soft px-3 py-2 text-[14.5px] font-semibold text-rescue-deep">
                          <TriangleAlert size={16} className="mt-0.5 shrink-0" />
                          Your count dropped below what was held for them. They have been told to check again.
                        </p>
                      )}
                      <div className="mt-4 grid gap-2">
                        {c.status === 'enroute' ? (
                          <button type="button" onClick={() => ackCase(c.id)} className="btn btn-dark">
                            Tell them we are ready
                          </button>
                        ) : (
                          <p className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-sign-tint text-[15.5px] font-bold text-sign-deep">
                            <Check size={18} strokeWidth={3} /> The family knows you are ready
                          </p>
                        )}
                        <div className="grid grid-cols-2 gap-2">
                          <button type="button" onClick={() => resolveCase(c.id, 'treated')} className="btn btn-quiet !border-sign !text-sign">
                            <Check size={17} strokeWidth={3} /> Treated
                          </button>
                          <button type="button" onClick={() => resolveCase(c.id, 'turned_away')} className="btn btn-quiet">
                            Could not treat
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {closed.length > 0 && (
              <>
                <h3 className="mt-7 text-[15px] font-bold text-ink-3">Earlier today</h3>
                <ul className="mt-2 divide-y divide-line rounded-2xl bg-white ring-1 ring-line ring-inset">
                  {closed.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[15px] text-ink-2">
                      <span>
                        {c.bite === 'snake' ? 'Snake bite' : 'Dog bite'}, {c.patients} patient{c.patients === 1 ? '' : 's'}, {formatClock(c.createdAt)}
                      </span>
                      {c.status === 'treated' ? (
                        <Pill tone="ok" icon={<Check size={13} strokeWidth={3} />}>
                          Treated
                        </Pill>
                      ) : (
                        <Pill tone="bad" icon={<X size={13} strokeWidth={3} />}>
                          Could not treat
                        </Pill>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
