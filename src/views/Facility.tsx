import { BadgeCheck, Check, Clock, Dog, Stethoscope, ThermometerSnowflake, TriangleAlert, Users, X } from 'lucide-react';
import { ASV_VIALS_PER_COURSE, MED_LABEL, REPORT_OUT_HOURS } from '../core/constants';
import { dataAgeHours } from '../core/ranking';
import type { Case, Med } from '../core/types';
import { FACILITIES, FACILITY_BY_ID, TEHSILS } from '../data/places';
import { formatAge, formatClock } from '../i18n';
import { useHour, useNow, useStore } from '../store';
import { Pill, SnakeGlyph, Stepper, Toggle } from '../ui/bits';

const KIND_LABEL = { teaching: 'Teaching hospital', dhq: 'District hospital', thq: 'Tehsil hospital', rhc: 'Rural health centre', private: 'Private hospital' } as const;

function needText(c: Case): string {
  return (Object.keys(c.need) as Med[]).map((m) => `${c.need[m]} ${MED_LABEL[m].toLowerCase()} vial${c.need[m] === 1 ? '' : 's'}`).join(' + ');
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
  const closed = mine.filter((c) => c.status === 'treated' || c.status === 'turned_away').slice(0, 3);
  const heldFor = (med: Med) => holds.filter((h) => h.facilityId === id && h.med === med && h.expiresAt > now).reduce((sum, h) => sum + h.units, 0);

  const age = dataAgeHours(state, now);
  const reports = (Object.keys(state.reportedOut) as Med[]).filter((m) => {
    const at = state.reportedOut[m]!;
    return at > state.updatedAt && now - at < REPORT_OUT_HOURS * 3_600_000;
  });
  const dayOnly = facility.doctor === 'day';
  const closedNow = dayOnly && (hour < 8 || hour >= 20);

  const hint = (med: Med) => {
    const held = heldFor(med);
    if (held > 0) return `${held} held for patients on the way`;
    if (med === 'asv') return state.stock.asv > 0 && state.stock.asv < ASV_VIALS_PER_COURSE ? 'Less than one course' : `${Math.floor(state.stock.asv / ASV_VIALS_PER_COURSE)} full courses`;
    return 'vials';
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-ink-3">Facility console</p>
          <h1 className="text-[28px] font-extrabold tracking-tight text-ink">{facility.name}</h1>
          <p lang="ur" dir="rtl" className="ur-tight text-left text-lg text-ink-2">
            {facility.nameUr}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Pill tone="mute">{KIND_LABEL[facility.kind]}</Pill>
            <Pill tone="mute">{facility.tehsil} tehsil</Pill>
            <Pill tone={dayOnly ? 'warn' : 'ok'} icon={<Stethoscope size={14} />}>
              {dayOnly ? 'Doctor 8 am to 8 pm' : 'Doctor day and night'}
            </Pill>
          </div>
        </div>
        <label className="grid gap-1 text-sm font-semibold text-ink-2">
          Signed in as
          <select value={id} onChange={(e) => onSelect(e.target.value)} className="h-11 min-w-64 rounded-xl border-2 border-line bg-white px-3 text-[15px] font-semibold text-ink">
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

      {reports.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-rescue bg-rescue-soft px-4 py-3">
          <p className="flex items-start gap-2 font-bold text-rescue-deep">
            <TriangleAlert size={20} className="mt-0.5 shrink-0" />
            A patient reported no {reports.map((m) => MED_LABEL[m].toLowerCase()).join(' or ')} here. Patients are being sent elsewhere until you confirm your counts.
          </p>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <section>
          <h2 className="text-lg font-bold text-ink">Stock on the shelf</h2>
          <div className="mt-3 grid gap-3">
            <Stepper label={MED_LABEL.asv} hint={hint('asv')} value={state.stock.asv} onStep={(d) => adjustStock(id, 'asv', d)} bigStep={ASV_VIALS_PER_COURSE} flashKey={`asv-${state.stock.asv}`} />
            <Stepper label={MED_LABEL.arv} hint={hint('arv')} value={state.stock.arv} onStep={(d) => adjustStock(id, 'arv', d)} flashKey={`arv-${state.stock.arv}`} />
            <Stepper label={MED_LABEL.rig} hint={hint('rig')} value={state.stock.rig} onStep={(d) => adjustStock(id, 'rig', d)} flashKey={`rig-${state.stock.rig}`} />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3">
            <p className="flex items-center gap-2 text-[15px] text-ink-2">
              <Clock size={18} className={age > 48 ? 'text-rescue' : age > 24 ? 'text-amber-deep' : 'text-sign'} />
              <span>
                Counts last confirmed <strong className="text-ink">{formatAge(age, 'en')} ago</strong>
                {age > 48 && '. Patients are being sent here less often.'}
              </span>
            </p>
            <button type="button" onClick={() => confirmCounts(id)} className="flex h-12 items-center gap-2 rounded-xl bg-sign px-5 font-bold text-white active:bg-sign-deep">
              <BadgeCheck size={20} />
              Counts are correct
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Toggle
              label="Medicine fridge"
              checked={state.fridgeOk}
              onChange={(v) => setFridge(id, v)}
              onText="Working, 2 to 8 °C"
              offText="Not working: stock at risk"
              tone="cold"
            />
            <Toggle
              label="Doctor on duty"
              checked={state.doctorPresent && !closedNow}
              onChange={(v) => setDoctor(id, v)}
              onText="Present now"
              offText={closedNow ? 'Closed at this hour' : 'Away: patients sent elsewhere'}
            />
          </div>
          <p className="mt-3 flex items-center gap-2 text-sm text-ink-3">
            <ThermometerSnowflake size={16} />
            Antivenom and vaccine must stay cold. Report a fridge failure the moment it happens.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-ink">Patients on the way</h2>
          {open.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-line bg-white px-4 py-8 text-center text-ink-3">
              Nobody is on the way. When a family taps "We are going here", they appear in this list with their arrival time.
            </p>
          ) : (
            <ul className="mt-3 grid gap-3">
              {open.map((c) => (
                <li key={c.id} className="flash rounded-2xl border-2 border-sign bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sign-soft text-sign">
                        {c.bite === 'snake' ? <SnakeGlyph className="h-7 w-7" /> : <Dog size={24} />}
                      </span>
                      <div>
                        <p className="text-[17px] font-bold text-ink">
                          {c.bite === 'snake' ? 'Snake bite' : `Dog bite, category ${c.category}`}
                        </p>
                        <p className="flex items-center gap-1.5 text-sm text-ink-2">
                          <Users size={14} /> {c.patients} patient{c.patients === 1 ? '' : 's'}
                          <span className="text-line">|</span> needs {needText(c)}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="text-2xl leading-none font-extrabold text-ink">{c.etaMin} min</p>
                      <p className="text-xs text-ink-3">arriving about {formatClock(c.createdAt + c.etaMin * 60_000)}</p>
                    </div>
                  </div>
                  {c.flag === 'hold_released' && (
                    <p className="mt-3 flex items-start gap-2 rounded-lg bg-rescue-soft px-3 py-2 text-sm font-semibold text-rescue-deep">
                      <TriangleAlert size={16} className="mt-0.5 shrink-0" />
                      Your count dropped below what was held for this patient. They have been told to check again.
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {c.status === 'enroute' ? (
                      <button type="button" onClick={() => ackCase(c.id)} className="h-11 flex-1 rounded-xl bg-ink px-4 font-bold text-white active:bg-ink-2">
                        We are ready
                      </button>
                    ) : (
                      <span className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-sign-soft font-bold text-sign-deep">
                        <Check size={18} strokeWidth={3} /> Family told you are ready
                      </span>
                    )}
                    <button type="button" onClick={() => resolveCase(c.id, 'treated')} className="h-11 rounded-xl border-2 border-sign px-4 font-bold text-sign active:bg-sign-soft">
                      Treated
                    </button>
                    <button type="button" onClick={() => resolveCase(c.id, 'turned_away')} className="h-11 rounded-xl border-2 border-line px-4 font-bold text-ink-2 active:bg-page">
                      Could not treat
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {closed.length > 0 && (
            <ul className="mt-4 grid gap-2">
              {closed.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl bg-white px-4 py-2.5 text-sm text-ink-2">
                  <span>
                    {c.bite === 'snake' ? 'Snake bite' : 'Dog bite'}, {c.patients} patient{c.patients === 1 ? '' : 's'}, {formatClock(c.createdAt)}
                  </span>
                  {c.status === 'treated' ? (
                    <Pill tone="ok" icon={<Check size={13} strokeWidth={3} />}>Treated</Pill>
                  ) : (
                    <Pill tone="bad" icon={<X size={13} strokeWidth={3} />}>Could not treat</Pill>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
