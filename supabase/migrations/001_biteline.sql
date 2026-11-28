-- BiteLine on Supabase.
--
-- One row per live room holds the shared state (stock, holds, cases, activity) as the app sees it.
-- Every change to a room is also written out, by a trigger, into ordinary tables a district office
-- can query: current stock per facility, every patient journey, and the activity record.
--
-- Nothing personal is stored: the state holds no names, phone numbers or locations of patients.
-- Browsers can read; they can change a room only through push_world(), which checks the change.

-- ---------------------------------------------------------------- reference data

create table if not exists public.facilities (
  id            text primary key,
  name          text not null,
  name_ur       text not null,
  kind          text not null check (kind in ('teaching', 'dhq', 'thq', 'rhc', 'cantonment', 'private')),
  sector        text not null check (sector in ('public', 'cantonment', 'private')),
  district      text not null,
  tehsil        text not null,
  lat           double precision not null,
  lng           double precision not null,
  doctor        text not null check (doctor in ('24h', 'day')),
  rabies_centre boolean not null default false,
  -- How the facility's existence was checked: 'map', 'report', 'unverified' or 'fictional'.
  checked       text not null
);

-- ---------------------------------------------------------------- live rooms

create table if not exists public.rooms (
  code          text primary key check (code ~ '^[A-Z0-9]{4,8}$'),
  state_version integer not null,
  -- Revision of the shared state. A write must carry a newer revision than the stored one.
  rev           bigint not null,
  -- Random id of the device that wrote this revision; breaks ties the same way on every device.
  updated_by    text not null,
  world         jsonb not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------- tables written from each room

create table if not exists public.stock_levels (
  room_code      text not null references public.rooms (code) on delete cascade,
  facility_id    text not null references public.facilities (id),
  asv            integer not null,
  arv            integer not null,
  rig            integer not null,
  asv_expiry     date,
  fridge_ok      boolean not null,
  doctor_present boolean not null,
  -- When staff last counted or confirmed the shelf.
  counted_at     timestamptz,
  -- When a patient last confirmed being treated here.
  verified_at    timestamptz,
  incoming_vials integer not null default 0,
  open_reports   integer not null default 0,
  needs_recheck  boolean not null default false,
  synced_at      timestamptz not null default now(),
  primary key (room_code, facility_id)
);

create table if not exists public.cases (
  room_code   text not null references public.rooms (code) on delete cascade,
  id          text not null,
  facility_id text not null references public.facilities (id),
  bite        text not null check (bite in ('snake', 'dog')),
  patients    integer not null,
  category    integer,
  need        jsonb not null default '{}'::jsonb,
  eta_min     numeric,
  status      text not null,
  flag        text,
  created_at  timestamptz not null,
  updated_at  timestamptz not null default now(),
  primary key (room_code, id)
);

create table if not exists public.activity_log (
  room_code   text not null references public.rooms (code) on delete cascade,
  id          text not null,
  facility_id text not null references public.facilities (id),
  kind        text not null,
  text        text not null,
  med         text,
  delta       integer,
  undone      boolean not null default false,
  at          timestamptz not null,
  primary key (room_code, id)
);

create index if not exists cases_facility_idx on public.cases (facility_id, created_at desc);
create index if not exists activity_room_at_idx on public.activity_log (room_code, at desc);

-- ---------------------------------------------------------------- write the tables from a room

create or replace function public.ms_to_ts(ms jsonb) returns timestamptz
language sql immutable as $$
  select case when ms is null or jsonb_typeof(ms) <> 'number' then null else to_timestamp((ms #>> '{}')::double precision / 1000.0) end
$$;

create or replace function public.sync_room_tables() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into stock_levels as s (
    room_code, facility_id, asv, arv, rig, asv_expiry, fridge_ok, doctor_present,
    counted_at, verified_at, incoming_vials, open_reports, needs_recheck, synced_at
  )
  select
    new.code,
    st.key,
    coalesce((st.value #>> '{stock,asv}')::integer, 0),
    coalesce((st.value #>> '{stock,arv}')::integer, 0),
    coalesce((st.value #>> '{stock,rig}')::integer, 0),
    nullif(st.value #>> '{expiry,asv}', '')::date,
    coalesce((st.value ->> 'fridgeOk')::boolean, true),
    coalesce((st.value ->> 'doctorPresent')::boolean, true),
    ms_to_ts(st.value -> 'updatedAt'),
    ms_to_ts(st.value -> 'verifiedAt'),
    coalesce((select sum((i ->> 'vials')::integer) from jsonb_array_elements(coalesce(st.value -> 'incoming', '[]'::jsonb)) i), 0),
    coalesce((select sum(r.value::text::integer) from jsonb_each(coalesce(st.value -> 'reports', '{}'::jsonb)) r), 0),
    coalesce((st.value ->> 'recheck')::boolean, false),
    now()
  from jsonb_each(new.world -> 'states') st
  where exists (select 1 from facilities f where f.id = st.key)
  on conflict (room_code, facility_id) do update set
    asv = excluded.asv, arv = excluded.arv, rig = excluded.rig, asv_expiry = excluded.asv_expiry,
    fridge_ok = excluded.fridge_ok, doctor_present = excluded.doctor_present,
    counted_at = excluded.counted_at, verified_at = excluded.verified_at,
    incoming_vials = excluded.incoming_vials, open_reports = excluded.open_reports,
    needs_recheck = excluded.needs_recheck, synced_at = excluded.synced_at
  where (s.asv, s.arv, s.rig, s.fridge_ok, s.doctor_present, s.counted_at, s.verified_at, s.incoming_vials, s.open_reports, s.needs_recheck)
    is distinct from
    (excluded.asv, excluded.arv, excluded.rig, excluded.fridge_ok, excluded.doctor_present, excluded.counted_at, excluded.verified_at, excluded.incoming_vials, excluded.open_reports, excluded.needs_recheck);

  -- Cases stay after a demo reset: the table is the history of every journey in the room.
  insert into cases as c (room_code, id, facility_id, bite, patients, category, need, eta_min, status, flag, created_at, updated_at)
  select
    new.code, x ->> 'id', x ->> 'facilityId', x ->> 'bite',
    coalesce((x ->> 'patients')::integer, 1),
    (x ->> 'category')::integer,
    coalesce(x -> 'need', '{}'::jsonb),
    (x ->> 'etaMin')::numeric,
    x ->> 'status', x ->> 'flag',
    coalesce(ms_to_ts(x -> 'createdAt'), now()),
    now()
  -- One row per id even if a state ever carries a duplicate: Postgres refuses to upsert the same
  -- row twice in one statement, and that would block every later save of the room.
  from (select distinct on (e ->> 'id') e as x from jsonb_array_elements(coalesce(new.world -> 'cases', '[]'::jsonb)) e) cx
  where x ->> 'id' is not null and exists (select 1 from facilities f where f.id = x ->> 'facilityId')
  on conflict (room_code, id) do update set status = excluded.status, flag = excluded.flag, updated_at = now()
  where (c.status, c.flag) is distinct from (excluded.status, excluded.flag);

  insert into activity_log as a (room_code, id, facility_id, kind, text, med, delta, undone, at)
  select
    new.code, l ->> 'id', l ->> 'facilityId', l ->> 'kind', coalesce(l ->> 'text', ''),
    l ->> 'med', (l ->> 'delta')::integer,
    coalesce((l ->> 'undone')::boolean, false),
    coalesce(ms_to_ts(l -> 'at'), now())
  from (select distinct on (e ->> 'id') e as l from jsonb_array_elements(coalesce(new.world -> 'log', '[]'::jsonb)) e) lx
  where l ->> 'id' is not null and exists (select 1 from facilities f where f.id = l ->> 'facilityId')
  on conflict (room_code, id) do update set undone = excluded.undone
  where a.undone is distinct from excluded.undone;

  return new;
end;
$$;

drop trigger if exists rooms_sync_tables on public.rooms;
create trigger rooms_sync_tables
  after insert or update of world on public.rooms
  for each row execute function public.sync_room_tables();

-- ---------------------------------------------------------------- the only way to write

-- Stores a room's new state if it is newer than what is stored. Returns what is stored afterwards,
-- so a device whose write lost (another device got there first) can adopt the winner.
create or replace function public.push_world(p_code text, p_world jsonb, p_rev bigint, p_from text)
returns table (rev bigint, updated_by text, accepted boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_rows integer;
begin
  if p_code !~ '^[A-Z0-9]{4,8}$' then raise exception 'bad room code'; end if;
  if p_from !~ '^[a-z0-9]{4,16}$' then raise exception 'bad device id'; end if;
  if p_rev < 1 then raise exception 'bad revision'; end if;
  if coalesce(jsonb_typeof(p_world), '') <> 'object' or coalesce(jsonb_typeof(p_world -> 'states'), '') <> 'object'
     or coalesce(jsonb_typeof(p_world -> 'version'), '') <> 'number' then
    raise exception 'not a BiteLine state';
  end if;
  if octet_length(p_world::text) > 600000 then raise exception 'state too large'; end if;

  insert into rooms as r (code, state_version, rev, updated_by, world)
  values (p_code, (p_world ->> 'version')::integer, p_rev, p_from, p_world)
  on conflict (code) do update set
    state_version = excluded.state_version, rev = excluded.rev, updated_by = excluded.updated_by,
    world = excluded.world, updated_at = now()
  where excluded.rev > r.rev or (excluded.rev = r.rev and excluded.updated_by > r.updated_by);
  get diagnostics v_rows = row_count;

  return query select r.rev, r.updated_by, v_rows > 0 from rooms r where r.code = p_code;
end;
$$;

-- ---------------------------------------------------------------- views for the district office

create or replace view public.tehsil_stock with (security_invoker = true) as
select
  s.room_code, f.district, f.tehsil,
  count(*)                                                                  as facilities,
  count(*) filter (where s.asv > 0 and s.fridge_ok and s.doctor_present)    as can_treat_snakebite,
  sum(s.asv)                                                                as antivenom_vials,
  sum(s.arv)                                                                as vaccine_vials,
  sum(s.rig)                                                                as antibody_vials,
  sum(s.incoming_vials)                                                     as vials_on_the_road,
  count(*) filter (where not s.fridge_ok)                                   as fridges_down
from public.stock_levels s
join public.facilities f on f.id = s.facility_id
group by s.room_code, f.district, f.tehsil;

create or replace view public.case_outcomes with (security_invoker = true) as
select room_code, bite, status, count(*) as journeys, sum(patients) as patients
from public.cases
group by room_code, bite, status;

-- ---------------------------------------------------------------- access

alter table public.facilities   enable row level security;
alter table public.rooms        enable row level security;
alter table public.stock_levels enable row level security;
alter table public.cases        enable row level security;
alter table public.activity_log enable row level security;

drop policy if exists "anyone can read facilities" on public.facilities;
create policy "anyone can read facilities" on public.facilities for select to anon, authenticated using (true);
drop policy if exists "anyone can read rooms" on public.rooms;
create policy "anyone can read rooms" on public.rooms for select to anon, authenticated using (true);
drop policy if exists "anyone can read stock" on public.stock_levels;
create policy "anyone can read stock" on public.stock_levels for select to anon, authenticated using (true);
drop policy if exists "anyone can read cases" on public.cases;
create policy "anyone can read cases" on public.cases for select to anon, authenticated using (true);
drop policy if exists "anyone can read activity" on public.activity_log;
create policy "anyone can read activity" on public.activity_log for select to anon, authenticated using (true);

-- Browsers may read everything (newer Supabase projects grant nothing by default) but write only
-- through push_world(): there are no insert, update or delete policies or grants.
grant usage on schema public to anon, authenticated;
grant select on public.facilities, public.rooms, public.stock_levels, public.cases, public.activity_log to anon, authenticated;
revoke insert, update, delete, truncate on public.facilities, public.rooms, public.stock_levels, public.cases, public.activity_log from anon, authenticated;
revoke execute on function public.sync_room_tables() from public, anon, authenticated;
grant execute on function public.push_world(text, jsonb, bigint, text) to anon, authenticated;
grant select on public.tehsil_stock, public.case_outcomes to anon, authenticated;

-- Live updates: devices in a room are told the moment its row changes.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms') then
    alter publication supabase_realtime add table public.rooms;
  end if;
end;
$$;
