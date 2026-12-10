// =========================================================================
// THEME AGENT (background) — antrean generate aset 3D satu per satu.
// Bekerja di belakang: game tetap jalan, progress bisa dipantau. Setiap aset
// jadi lewat /api/gemini/generate-poly-object (sudah tervalidasi server-side).
// =========================================================================
import { loadAiSettings } from './aiSettings';
import { CustomVoxelBlueprint, registerCustomBlueprint } from './customVoxelRegistry';
import { ThemeAssetJob, ThemePack, saveThemePack } from './themePacks';

export interface ThemeAgentStatus {
  running: boolean;
  paused: boolean;
  current?: string;
  done: number;
  total: number;
  failed: number;
  lastError?: string;
}

type Listener = (status: ThemeAgentStatus) => void;

const listeners = new Set<Listener>();
let status: ThemeAgentStatus = { running: false, paused: false, done: 0, total: 0, failed: 0 };
let stopped = true;

export function subscribeThemeAgent(fn: Listener): () => void {
  listeners.add(fn);
  fn(status);
  return () => listeners.delete(fn);
}

function emit(): void {
  for (const fn of listeners) fn(status);
}

const themeLog = (...parts: unknown[]) => console.info('[ThemeAgent]', ...parts);

/**
 * Jalankan antrean aset untuk satu tema. Mengembalikan promise yang selesai
 * ketika antrean habis / dihentikan. Game tetap jalan — generator dipanggil
 * berurutan lewat fetch (tidak memblokir render).
 */
export async function runThemeAgent(
  pack: ThemePack,
  opts: { onPackUpdate: (pack: ThemePack) => void }
): Promise<void> {
  if (status.running) return;
  status = { running: true, paused: false, done: 0, total: pack.pending.length, failed: 0 };
  stopped = false;
  emit();
  themeLog(`Mulai generate ${status.total} aset untuk tema "${pack.nameEn}".`);

  const queue = [...pack.pending];
  const failedJobs: ThemeAssetJob[] = [];
  let working: ThemePack = { ...pack, pending: [], objects: [...pack.objects] };
  saveThemePack(working);

  for (const job of queue) {
    if (stopped) break;
    // Pause: tunggu sampai dilanjutkan / dihentikan.
    while (status.paused && !stopped) {
      await new Promise((r) => setTimeout(r, 400));
    }
    if (stopped) break;

    const ai = loadAiSettings();
    status.current = job.id;
    emit();
    themeLog(`Generate "${job.id}" (${job.category}${job.rigKind ? `, ${job.rigKind}` : ''})...`);

    try {
      const res = await fetch('/api/gemini/generate-poly-object', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: job.prompt,
          category: job.category,
          rigKind: job.rigKind,
          ai,
        }),
      });
      const data = (await res.json()) as { blueprint?: CustomVoxelBlueprint; error?: string };
      if (!res.ok || !data.blueprint) throw new Error(data.error || `HTTP ${res.status}`);

      const bp: CustomVoxelBlueprint = { ...data.blueprint, id: `${pack.id}_${job.id}` };
      registerCustomBlueprint(bp);
      working.objects.push(bp);

      status.done += 1;
      themeLog(`Aset "${job.id}" selesai ✓`);
    } catch (err) {
      status.failed += 1;
      status.lastError = err instanceof Error ? err.message : String(err);
      themeLog(`Aset "${job.id}" GAGAL: ${status.lastError}`);
      // Tetap lanjut ke aset berikutnya — satu kegagalan tidak menghentikan tema.
      failedJobs.push(job); // masuk kembali ke pending → tombol Generate = retry gagal saja
    }
    saveThemePack(working);
    opts.onPackUpdate(working);
    emit();
  }

  status.running = false;
  status.current = undefined;
  // FIX: simpan WORKING (objects terkumpul) — BUKAN pack stale yang menimpa
  // hasil generate. Pending diisi HANYA job yang gagal (kosong = sukses semua).
  working.pending = failedJobs;
  saveThemePack(working);
  opts.onPackUpdate(working);
  emit();
  themeLog(`Antrean selesai. Berhasil ${status.done}, gagal ${status.failed}.`);
}

export function stopThemeAgent(): void {
  stopped = true;
}

export function pauseThemeAgent(paused: boolean): void {
  status.paused = paused;
  emit();
}

export function getThemeAgentStatus(): ThemeAgentStatus {
  return status;
}
