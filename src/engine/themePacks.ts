// =========================================================================
// THEME PACKS — kumpulan aset per tema (Vietnam, Mars, Fantasy, dll).
// Dibangun bertahap oleh background agent, disimpan di localStorage, bisa
// diekspor/impor JSON, dan diaktifkan ke OBJECT_DATABASE saat skenario pakai.
// =========================================================================
import { CustomVoxelBlueprint, getAllCustomBlueprints, registerCustomBlueprint, removeCustomBlueprint } from './customVoxelRegistry';

export interface ThemeAssetJob {
  /** id unik objek dalam tema, mis. jungle_vc_soldier */
  id: string;
  category: 'character' | 'fauna' | 'building' | 'flora' | 'rock' | 'weapon' | 'item';
  rigKind?: string;
  /** Peran karakter (category character): hero | enemy | npc */
  role?: 'hero' | 'enemy' | 'npc';
  /** Prompt untuk generator 3D. */
  prompt: string;
}

export interface ThemePack {
  id: string;
  nameId: string;
  nameEn: string;
  /** Objek yang sudah jadi (blueprint tervalidasi). */
  objects: CustomVoxelBlueprint[];
  /** Daftar tugas yang masih harus digenerate. */
  pending: ThemeAssetJob[];
  createdAt: number;
  updatedAt: number;
}

const THEME_KEY = 'primus.theme_packs.v1';
const ACTIVE_THEME_KEY = 'primus.active_theme.v1';

function readStore(): Record<string, ThemePack> {
  try {
    const raw = window.localStorage.getItem(THEME_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ThemePack>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: Record<string, ThemePack>): void {
  try {
    window.localStorage.setItem(THEME_KEY, JSON.stringify(store));
  } catch (err) {
    console.warn('[Theme] Gagal menyimpan theme pack:', err);
  }
}

export function listThemePacks(): ThemePack[] {
  return Object.values(readStore())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(recoverPackObjects);
}

/**
 * Auto-repair: blueprint yang sudah berhasil digenerate TERSIMPAN di registry
 * custom (localStorage terpisah) — kembalikan ke pack bila `points`/pending
 * hilang karena bug overwrite lama. Pending yang sudah terpenuhi dihapus.
 * Return pack yang sama bila tidak ada yang perlu dipulihkan.
 */
export function recoverPackObjects(pack: ThemePack): ThemePack {
  if (pack.pending.length === 0) return pack;
  const registry = new Map(getAllCustomBlueprints().map((bp) => [bp.id, bp]));
  const objects = [...pack.objects];
  const stillPending: ThemeAssetJob[] = [];
  let recovered = 0;
  for (const job of pack.pending) {
    const expectedId = `${pack.id}_${job.id}`;
    const bp = registry.get(expectedId);
    if (bp) {
      if (!objects.some((o) => o.id === expectedId)) objects.push(bp);
      recovered += 1;
    } else {
      stillPending.push(job);
    }
  }
  if (recovered === 0) return pack;
  const next: ThemePack = { ...pack, objects, pending: stillPending, updatedAt: Date.now() };
  return saveThemePack(next);
}

export function getThemePack(id: string): ThemePack | undefined {
  const pack = readStore()[id];
  return pack ? recoverPackObjects(pack) : undefined;
}

export function saveThemePack(pack: ThemePack): ThemePack {
  const next: ThemePack = { ...pack, updatedAt: Date.now() };
  const store = readStore();
  store[next.id] = next;
  writeStore(store);
  themeStoreListeners.forEach((fn) => fn());
  return next;
}

const themeStoreListeners = new Set<() => void>();

/** Berlangganan perubahan store theme pack (untuk sinkron OBJECT_DATABASE). */
export function subscribeThemeStore(fn: () => void): () => void {
  themeStoreListeners.add(fn);
  return () => themeStoreListeners.delete(fn);
}

export function deleteThemePack(id: string): void {
  const store = readStore();
  delete store[id];
  writeStore(store);
}

/** Pindahkan satu objek dari pack ke pack lain (blueprint & id tetap —
 *  referensi skenario tidak rusak, hanya pengelompokannya berpindah). */
export function moveObjectBetweenPacks(fromId: string, toId: string, blueprintId: string): boolean {
  if (fromId === toId) return false;
  const store = readStore();
  const from = store[fromId];
  const to = store[toId];
  if (!from || !to) return false;
  const bp = from.objects.find((o) => o.id === blueprintId);
  if (!bp) return false;
  from.objects = from.objects.filter((o) => o.id !== blueprintId);
  to.objects = to.objects.some((o) => o.id === blueprintId) ? to.objects : [...to.objects, bp];
  saveThemePack(from);
  saveThemePack(to);
  return true;
}

/** Daftarkan seluruh objek tema ke OBJECT_DATABASE (via registry custom). */
export function activateThemePack(pack: ThemePack): number {
  let applied = 0;
  for (const bp of pack.objects) {
    try {
      registerCustomBlueprint(bp);
      applied += 1;
    } catch (err) {
      console.warn('[Theme] Gagal mendaftarkan objek', bp.id, err);
    }
  }
  return applied;
}

/** Hapus objek tema dari OBJECT_DATABASE. */
export function deactivateThemePack(pack: ThemePack): number {
  let removed = 0;
  for (const bp of pack.objects) {
    if (removeCustomBlueprint(bp.id)) removed += 1;
  }
  return removed;
}

/** Ekspor tema sebagai file JSON (unduh manual). */
export function exportThemePackJson(pack: ThemePack): string {
  return JSON.stringify(pack, null, 2);
}

export function parseThemePackJson(text: string): ThemePack | null {
  try {
    const parsed = JSON.parse(text) as ThemePack;
    if (!parsed?.id || !Array.isArray(parsed.objects)) return null;
    return parsed;
  } catch {
    return null;
  }
}
