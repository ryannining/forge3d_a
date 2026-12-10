#!/usr/bin/env node
// =========================================================================
// BUILD GAME DENGAN SKENARIO PILIHAN
//   npm run build:scenario -- demo-primus
// Hasil: dist/ berisi game yang sudah "dibakar" dengan skenario itu.
// =========================================================================
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scenariosDir = resolve(root, 'src/scenarios');

const available = readdirSync(scenariosDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(resolve(scenariosDir, d.name, 'scenario.json')))
  .map((d) => d.name);

if (available.length === 0) {
  console.error('Tidak ada paket skenario di src/scenarios/*/scenario.json');
  process.exit(1);
}

const requested = process.argv[2];

if (!requested) {
  console.log('Paket skenario tersedia:');
  for (const id of available) {
    const pack = JSON.parse(readFileSync(resolve(scenariosDir, id, 'scenario.json'), 'utf8'));
    console.log(`  ${id.padEnd(20)} ${pack.title?.id ?? ''} (${pack.title?.en ?? ''})`);
  }
  console.log('\nPakai: npm run build:scenario -- <id>');
  process.exit(0);
}

if (!available.includes(requested)) {
  console.error(`Paket "${requested}" tidak ada. Tersedia: ${available.join(', ')}`);
  process.exit(1);
}

const packPath = resolve(scenariosDir, requested, 'scenario.json');
const pack = JSON.parse(readFileSync(packPath, 'utf8'));

// --- Validasi struktural cepat (tanpa bundler) ---
const errors = [];
if (!pack.id) errors.push('id');
if (!pack.title?.id || !pack.title?.en) errors.push('title { id, en }');
for (const m of pack.missions ?? []) {
  if (!m.id || !m.zoneId || !m.objectives?.length) errors.push(`mission ${m.id ?? '?'}`);
}
for (const d of pack.dialogues ?? []) {
  if (!d.nodes?.[d.startNode]) errors.push(`dialogue ${d.id} startNode`);
  for (const [nodeId, node] of Object.entries(d.nodes ?? {})) {
    for (const c of node.choices ?? []) {
      if (c.next && !d.nodes[c.next]) errors.push(`dialogue ${d.id}/${nodeId} -> ${c.next}`);
    }
  }
}
for (const c of pack.cutscenes ?? []) {
  if (!c.steps?.length) errors.push(`cutscene ${c.id} tanpa langkah`);
}
if (pack.startCutscene && !(pack.cutscenes ?? []).some((c) => c.id === pack.startCutscene)) {
  errors.push(`startCutscene "${pack.startCutscene}" tidak ada di paket`);
}

if (errors.length > 0) {
  console.error('Skenario tidak valid:');
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}

console.log(`[build] Membangun game dengan skenario "${requested}" — ${pack.title.id}`);
const res = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, VITE_SCENARIO: requested },
});
process.exit(res.status ?? 1);
