// =========================================================================
// SCENARIO LOADER — membaca paket skenario yang dipilih saat build.
// Env: VITE_SCENARIO=<folder>. Tanpa env -> paket pertama yang ditemukan.
// Dipanggil sebagai side-effect dari main.tsx (sebelum React mount).
// =========================================================================
import { applyScenarioPack, ScenarioPack } from '../engine/scenarioPack';

/** True bila halaman dibuka sebagai panel preview (?studio=preview). */
export function isStudioPreview(): boolean {
  try {
    const v = new URLSearchParams(window.location.search).get('studio');
    return v === 'preview' || v === '1';
  } catch {
    return false;
  }
}

const packs = import.meta.glob<string>('./*/scenario.json', {
  eager: true,
  query: '?raw',
  import: 'default',
});

export function loadActiveScenarioPack(): ScenarioPack | null {
  const entries = Object.entries(packs);
  if (entries.length === 0) {
    console.info('[Scenario] Tidak ada paket skenario — memakai konten bawaan engine.');
    return null;
  }

  const wanted = (import.meta.env.VITE_SCENARIO as string | undefined)?.trim();
  const match =
    (wanted && entries.find(([path]) => path.includes(`/${wanted}/`))) || entries[0];

  if (wanted && !entries.find(([path]) => path.includes(`/${wanted}/`))) {
    console.warn(
      `[Scenario] VITE_SCENARIO="${wanted}" tidak ditemukan. Memakai "${match[0]}". ` +
        `Tersedia: ${entries.map(([p]) => p.replace('./', '').replace('/scenario.json', '')).join(', ')}`
    );
  }

  try {
    const pack = JSON.parse(match[1]) as ScenarioPack;
    applyScenarioPack(pack);
    return pack;
  } catch (err) {
    console.error(`[Scenario] Gagal parse ${match[0]}:`, err);
    return null;
  }
}
