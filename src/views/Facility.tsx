import { BadgeCheck, Check, Dog, History, PackageCheck, Stethoscope, ThermometerSnowflake, Truck, TriangleAlert, Undo2, Users, X } from 'lucide-react';
import { reliability } from '../core/availability';
import { ASV_VIALS_PER_COURSE, MED_LABEL, REPORT_OUT_HOURS } from '../core/constants';
import { activeReports, dataAgeHours } from '../core/ranking';
import type { Case, FacilityKind, Med } from '../core/types';
import { lastUndoable } from '../core/world';
import { FACILITIES, FACILITY_BY_ID, TEHSILS } from '../data/places';
import { formatAge, formatClock, MED_NAME } from '../i18n';
import { useAnnounceConsole } from '../presence';
import { useHour, useNow, useStore } from '../store';
import { Pill, SnakeGlyph, Stepper, Toggle } from '../ui/bits';
import { isEmbedded, PageBand } from '../ui/chrome';

const KIND_LABEL: Record<FacilityKind, string> = {
  teaching: 'Teaching hospital', dhq: 'District hospital', thq: 'Tehsil hospital', rhc: 'Rural health centre', cantonment: 'Cantonment hospital', private: 'Private hospital',
};

function needText(c: Case): string {
  return (Object.keys(c.need) as Med[]).map((m) => `${c.need[m]} ${MED_LABEL[m].toLowerCase()}`).join(' + ');
}

/** English with the Urdu beside it: staff should not have to choose a language to do their job. */
function Bi({ en, ur }: { en: string; ur: string }) {
  return (
    <span className="inline-flex flex-wrap items-baseline justify-center gap-x-2">
      <span>{en}</span>
      <span lang="ur" dir="rtl" className="ur-tight text-[0.92em] font-semibold opacity-80">
        {ur}
      </span>
    </span>
  );
}

/** One-tap stock updates and the heads-up list. Everything staff do here changes routing at once. */
export default function Facility({ facilityId, onSelect }: { facilityId: string; onSelect: (id: string) => void }) {
  const facility = FACILITY_BY_ID[facilityId] ?? FACILITIES[0];
  const id = facility.id;
  const world = useStore((s) => s.world);
  const state = world.states[id];
  const { adjustStock, setFridge, setDoctor, confirmCounts, ackCase, resolveCase, undoLast, receiveIncoming } = useStore.getState();
  const now = useNow(10_000);
  const hour = useHour();
  // Lets a phone on this same device know that a hospital console is really listening.
  useAnnounceConsole();

  const mine = world.cases.filter((c) => c.facilityId === id);
  const open = mine.filter((c) => c.status === 'enroute' || c.status === 'ack');
  const heldFor = (med: Med) => world.holds.filter((h) => h.facilityId === id && h.med === med && h.expiresAt > now).reduce((sum, h) => sum + h.units, 0);
  const log = world.log.filter((l) => l.facilityId === id).slice(0, 8);
  const undoable = lastUndoable(world, id, now);

  const age = dataAgeHours(state, now);
  const reports = (Object.keys(state.reportedOut) as Med[]).filter((m) => {
    const at = state.reportedOut[m]!;
    return at > state.updatedAt && now - at < REPORT_OUT_HOURS * 3_600_000;
  });
  const blocked = reports.some((m) => activeReports(state, m, now) >= 2);
  const dayOnly = facility.doctor === 'day';
  const closedNow = dayOnly && (hour < 8 || hour >= 20);
  const answered = state.trust.ok + state.trust.bad;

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

  const freshTone = state.recheck ? 'warn' : age > 48 ? 'bad' : age > 24 ? 'warn' : 'ok';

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
              {facility.checked === 'unverified' && <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[13px] text-amber ring-1 ring-amber/50 ring-inset">Name and location not yet verified</span>}
              {facility.checked === 'fictional' && <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[13px] text-white/80 ring-1 ring-white/25 ring-inset">Fictional facility</span>}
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
          <div className={`mb-6 flex items-start gap-3 rounded-2xl px-5 py-4 ring-1 ring-inset ${blocked ? 'bg-rescue-soft ring-rescue/30' : 'bg-amber-soft ring-amber/40'}`}>
            <TriangleAlert size={22} className={`mt-0.5 shrink-0 ${blocked ? 'text-rescue-deep' : 'text-amber-deep'}`} />
            <div>
              <p className={`text-[17px] font-bold ${blocked ? 'text-rescue-deep' : 'text-ink'}`}>
                {blocked ? 'Two patients' : 'A patient'} reported no {reports.map((m) => MED_LABEL[m].toLowerCase()).join(' or ')} here
              </p>
              <p className="text-[15px] text-ink">
                {blocked
                  ? 'Families are being sent elsewhere until you check the shelf and confirm your counts.'
                  : 'Families are being asked to check before they come. Look at the shelf and confirm your counts to clear this.'}
              </p>
            </div>
          </div>
        )}

        {/* Two columns from 820px, so on the demo page "Patients on the way" is in view without scrolling. */}
        <div className="grid gap-8 min-[820px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <section className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[22px] font-extrabold text-ink">On the shelf now</h2>
              <Pill tone={freshTone}>
                {freshTone === 'ok' ? <Check size={13} strokeWidth={3} /> : <TriangleAlert size={13} />}
                {state.recheck ? 'Not re-checked since the fridge failed' : `Confirmed ${formatAge(age, 'en')} ago`}
              </Pill>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-3 min-[820px]:grid-cols-1 min-[1100px]:grid-cols-3">
              <Stepper label={MED_LABEL.asv} sub={MED_NAME.asv.ur} {...tile('asv')} value={state.stock.asv} onStep={(d) => adjustStock(id, 'asv', d)} bigStep={ASV_VIALS_PER_COURSE} flashKey={`asv-${state.stock.asv}`} />
              <Stepper label={MED_LABEL.arv} sub={MED_NAME.arv.ur} {...tile('arv')} value={state.stock.arv} onStep={(d) => adjustStock(id, 'arv', d)} flashKey={`arv-${state.stock.arv}`} />
              <Stepper label={MED_LABEL.rig} sub={MED_NAME.rig.ur} {...tile('rig')} value={state.stock.rig} onStep={(d) => adjustStock(id, 'rig', d)} flashKey={`rig-${state.stock.rig}`} />
            </div>

            {state.incoming.length > 0 && (
              <div className="mt-4 grid gap-2">
                {state.incoming.map((d) => (
                  <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-cold-soft px-5 py-3">
                    <p className="flex min-w-0 items-start gap-2.5 text-[15.5px] text-ink">
                      <Truck size={19} className="mt-0.5 shrink-0 text-cold" />
                      <span>
                        <strong>
                          {d.vials} {MED_LABEL[d.med].toLowerCase()}
                        </strong>{' '}
                        on the way from {FACILITY_BY_ID[d.from]?.name ?? d.from}, arriving about {formatClock(d.arriveAt)}.{' '}
                        <span className="text-ink-2">Not counted until you confirm it arrived.</span>
                      </span>
                    </p>
                    <button type="button" onClick={() => receiveIncoming(id, d.id)} className="btn bg-cold !min-h-10 shrink-0 !px-4 !text-[15px] text-white hover:brightness-95">
                      <PackageCheck size={17} />
                      <Bi en="Received" ur="وصول ہو گیا" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {undoable && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink px-5 py-3 text-white">
                <p className="text-[15.5px] font-semibold">
                  Changed: {undoable.text}. <span className="text-white/70">Wrong tap?</span>
                </p>
                <button type="button" onClick={() => undoLast(id)} className="btn btn-light !min-h-10 !px-4 !text-[15px]">
                  <Undo2 size={17} />
                  <Bi en="Undo" ur="واپس لیں" />
                </button>
              </div>
            )}

            <div className={`mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-4 ${freshTone === 'ok' ? 'bg-sign-tint ring-1 ring-sign-soft ring-inset' : 'bg-amber-soft'}`}>
              <div className="min-w-0">
                <p className="text-[16px] font-bold text-ink">
                  {state.recheck ? 'Check the medicine: the fridge was off' : freshTone === 'ok' ? 'Counts are up to date' : 'Counts need confirming'}
                </p>
                <p className="text-[14.5px] text-ink-2">
                  {state.recheck
                    ? 'Medicine kept outside 2 to 8 °C may be spoiled. Until you check it and confirm, families are asked to call before coming.'
                    : freshTone === 'bad'
                      ? 'Nobody has confirmed these for over two days, so families are sent here less often.'
                      : 'If the numbers above match the shelf, confirm with one tap. Fresh counts send patients to you first.'}
                </p>
              </div>
              <button type="button" onClick={() => confirmCounts(id)} className="btn btn-primary shrink-0">
                <BadgeCheck size={20} />
                <Bi en="Counts are correct" ur="گنتی درست ہے" />
              </button>
            </div>

            {/* On the demo page the switches come first: they are what the walk-through uses. */}
            <div className={isEmbedded() ? 'order-first mb-8' : 'mt-8'}>
            <h2 className="text-[22px] font-extrabold text-ink">Can you treat patients right now?</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 min-[820px]:grid-cols-1 min-[1100px]:grid-cols-2">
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
            </div>

            {answered > 0 && (
              <p className="mt-4 rounded-2xl bg-white px-5 py-3 text-[15px] text-ink-2 ring-1 ring-line ring-inset">
                Patients have checked your counts <strong className="text-ink">{answered}</strong> time{answered === 1 ? '' : 's'}: {state.trust.ok} found the medicine, {state.trust.bad} did not. Your reliability score is{' '}
                <strong className="text-ink">{Math.round(reliability(state.trust) * 100)}%</strong>, and it decides how early families are sent to you.
              </p>
            )}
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
                        {c.bite === 'snake' ? 'Snake bite' : `Animal bite, category ${c.category}`}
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
                      {c.flag === 'cannot_treat' && (
                        <p className="mt-3 flex items-start gap-2 rounded-xl bg-rescue-soft px-3 py-2 text-[14.5px] font-semibold text-rescue-deep">
                          <TriangleAlert size={16} className="mt-0.5 shrink-0" />
                          Your fridge or doctor status changed after they set off. Their phone now shows them other places.
                        </p>
                      )}
                      <div className="mt-4 grid gap-2">
                        {c.flag ? null : c.status === 'enroute' ? (
                          <button type="button" onClick={() => ackCase(c.id)} className="btn btn-dark">
                            <Bi en="Tell them we are ready" ur="ہم تیار ہیں" />
                          </button>
                        ) : (
                          <p className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-sign-tint text-[15.5px] font-bold text-sign-deep">
                            <Check size={18} strokeWidth={3} /> The family knows you are ready
                          </p>
                        )}
                        <div className="grid grid-cols-2 gap-2">
                          <button type="button" onClick={() => resolveCase(c.id, 'treated')} className="btn btn-quiet !border-sign !px-2 !text-sign">
                            <Check size={17} strokeWidth={3} className="shrink-0" />
                            <Bi en="Treated" ur="علاج ہو گیا" />
                          </button>
                          <button type="button" onClick={() => resolveCase(c.id, 'turned_away')} className="btn btn-quiet !px-2">
                            <X size={17} strokeWidth={3} className="shrink-0" />
                            <Bi en="Could not treat" ur="علاج نہ ہو سکا" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <h3 className="mt-8 flex items-center gap-2 text-[17px] font-extrabold text-ink">
              <History size={18} className="text-ink-3" /> Activity record
            </h3>
            {log.length === 0 ? (
              <p className="mt-2 text-[14.5px] text-ink-3">Every change made here is recorded with its time, and the last stock change can be undone for ten minutes.</p>
            ) : (
              <ul className="mt-2 divide-y divide-line rounded-2xl bg-white ring-1 ring-line ring-inset">
                {log.map((l) => (
                  <li key={l.id} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-[14.5px]">
                    <span className={l.undone ? 'text-ink-3 line-through' : 'text-ink'}>
                      {l.text}
                      {l.undone && <span className="ms-2 no-underline">(undone)</span>}
                    </span>
                    <span className="shrink-0 tabular-nums text-ink-3">{formatClock(l.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
