// Publishes the built site to the repository's gh-pages branch, which GitHub Pages serves.
//
//   npm run deploy
//
// It builds, copies dist/ into a temporary folder, commits it there and force-pushes that single
// commit to the gh-pages branch of this repository's "origin" remote. Your normal git sign-in is
// used. The main branch is not touched.

import { execSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();

const remote = run('git remote get-url origin');
const head = run('git rev-parse --short HEAD');
const name = run('git config user.name');
const email = run('git config user.email');

console.log('Building...');
execSync('npm run build', { cwd: root, stdio: 'inherit' });

const out = mkdtempSync(join(tmpdir(), 'biteline-pages-'));
try {
  cpSync(join(root, 'dist'), out, { recursive: true });
  // Without this file GitHub Pages ignores files whose names start with an underscore.
  writeFileSync(join(out, '.nojekyll'), '');
  run('git init -q -b gh-pages', out);
  run('git add -A', out);
  execSync(`git -c user.name="${name}" -c user.email="${email}" commit -q -m "Deploy BiteLine build ${head}"`, { cwd: out, stdio: 'inherit' });
  console.log(`Pushing to ${remote} (gh-pages)...`);
  execSync(`git push -f "${remote}" gh-pages`, { cwd: out, stdio: 'inherit' });
  console.log('Published. GitHub Pages takes about a minute to update.');
} finally {
  rmSync(out, { recursive: true, force: true });
}
