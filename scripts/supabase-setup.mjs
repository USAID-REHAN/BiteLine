/**
 * Sets up the Supabase database: applies every migration in supabase/migrations, then loads the
 * facility list from src/data/places.ts so the database and the app agree on every facility.
 *
 *   SUPABASE_ACCESS_TOKEN=sbp_... SUPABASE_PROJECT_REF=abcd... npm run db:setup
 *
 * The access token is a personal Supabase token. It is read from the environment and never
 * written anywhere; do not commit it.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';

const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_PROJECT_REF ?? 'nlztyiwhglfjdtufastb';
if (!token) {
  console.error('Set SUPABASE_ACCESS_TOKEN (a personal access token from supabase.com/dashboard/account/tokens).');
  process.exit(1);
}

async function sql(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`${res.status}: ${body}`);
  return JSON.parse(body || '[]');
}

const dir = 'supabase/migrations';
for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
  await sql(readFileSync(join(dir, file), 'utf8'));
  console.log(`applied ${file}`);
}

// Load the facility list through Vite, so the JSON import and TypeScript resolve as in the app.
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { FACILITIES } = await vite.ssrLoadModule('/src/data/places.ts');
await vite.close();

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const rows = FACILITIES.map(
  (f) => `(${[q(f.id), q(f.name), q(f.nameUr), q(f.kind), q(f.sector), q(f.district), q(f.tehsil), f.lat, f.lng, q(f.doctor), f.rabiesCentre, q(f.checked)].join(', ')})`,
);
await sql(`
  insert into public.facilities (id, name, name_ur, kind, sector, district, tehsil, lat, lng, doctor, rabies_centre, checked)
  values ${rows.join(',\n')}
  on conflict (id) do update set
    name = excluded.name, name_ur = excluded.name_ur, kind = excluded.kind, sector = excluded.sector,
    district = excluded.district, tehsil = excluded.tehsil, lat = excluded.lat, lng = excluded.lng,
    doctor = excluded.doctor, rabies_centre = excluded.rabies_centre, checked = excluded.checked;
`);
console.log(`loaded ${FACILITIES.length} facilities`);
