/**
 * ForgeCraft 3D — Unified Server Project Storage (/api/projects)
 * & Full Game Project JSON Export / Import
 */

import type { WorldMapData } from './roadNetwork';
import type { ScenarioPack } from './scenarioPack';
import type { AssetV4Blueprint } from './v4MeshEngine';
import type { ProjectAudioBank } from './snesAudioEngine';
import type { CombatThemeId, SkillKey } from './battleSystem';
import type { RecruitHubConfig } from './colonyFacilities';
import { upgradeStaleBuiltinAssets } from './genrePresets';

export interface ThemeProfile {
  genreId: string;
  genreLabel: string;
  tagline: string;
  accentHex: string;
  /** Combat weapons, projectiles, consumables & enemy archetypes theme. */
  combatThemeId?: CombatThemeId;
  hudLabels: {
    health: string;
    energy: string;
    currency: string;
    resource: string;
    hubLabel: string;
    dungeonLabel: string;
    vehicleLabel: string;
  };
  skillLabels: Record<SkillKey, { id: string; en: string }>;
  defaultHeroName: string;
  defaultHeroAssetId: string;
  /** Number of characters the campaign starts with (1 = solo protagonist, recruit more at hub). */
  startingSquadSize?: 1 | 2 | 3;
  /** Campaign-specific recruitment venue ("Bar" / Tavern / Cyber Lounge / Guild / Cantina / etc.). */
  recruitHub?: RecruitHubConfig;
}

export interface GameProjectPackage {
  schemaVersion: 4;
  id: string;
  name: string;
  genreId: string;
  createdAt: number;
  updatedAt: number;
  themeProfile: ThemeProfile;
  scenario: ScenarioPack;
  worldMap: WorldMapData;
  assetsV4: AssetV4Blueprint[];
  audioBank: ProjectAudioBank;
}

export interface ProjectSummary {
  id: string;
  name: string;
  genreId: string;
  genreLabel: string;
  updatedAt: number;
  assetCount: number;
  trackCount: number;
}

const ACTIVE_KEY = 'forgecraft3d.active_project_id';

export function getActiveProjectId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function setActiveProjectId(id: string | null): void {
  try {
    if (id) {
      localStorage.setItem(ACTIVE_KEY, id);
    } else {
      localStorage.removeItem(ACTIVE_KEY);
    }
  } catch {
    /* ignore */
  }
}

export async function listProjects(): Promise<ProjectSummary[]> {
  try {
    const resp = await fetch('/api/projects');
    if (!resp.ok) return [];
    const data = (await resp.json()) as { projects?: ProjectSummary[] };
    return (data.projects ?? []).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  } catch {
    return [];
  }
}

export async function loadProject(id: string): Promise<GameProjectPackage | null> {
  try {
    const resp = await fetch(`/api/projects/${encodeURIComponent(id)}`);
    if (!resp.ok) return null;
    const loaded = (await resp.json()) as GameProjectPackage;
    if (!loaded || typeof loaded.id !== 'string' || !loaded.worldMap) return null;

    const { assets, upgradedCount } = upgradeStaleBuiltinAssets(loaded.assetsV4 ?? []);
    if (upgradedCount > 0) {
      const refreshed: GameProjectPackage = { ...loaded, assetsV4: assets, updatedAt: Date.now() };
      await saveProject(refreshed).catch(() => {});
      return refreshed;
    }
    return loaded;
  } catch {
    return null;
  }
}

export async function saveProject(pkg: GameProjectPackage): Promise<void> {
  const stamped: GameProjectPackage = { ...pkg, updatedAt: Date.now(), schemaVersion: 4 };
  const resp = await fetch(`/api/projects/${encodeURIComponent(stamped.id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(stamped),
  });
  if (!resp.ok) {
    const err = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Gagal menyimpan proyek ke server (HTTP ${resp.status}).`);
  }
  setActiveProjectId(stamped.id);
}

export async function deleteProject(id: string): Promise<void> {
  const resp = await fetch(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!resp.ok) {
    const err = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Gagal menghapus proyek dari server (HTTP ${resp.status}).`);
  }
  if (getActiveProjectId() === id) {
    setActiveProjectId(null);
  }
}

export async function duplicateProject(id: string): Promise<GameProjectPackage | null> {
  const orig = await loadProject(id);
  if (!orig) return null;
  const copy: GameProjectPackage = {
    ...JSON.parse(JSON.stringify(orig)),
    id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: `${orig.name} (Copy)`,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await saveProject(copy);
  return copy;
}

/** Export a complete GameProjectPackage as a downloadable .json file. */
export function exportProjectToJsonFile(pkg: GameProjectPackage): void {
  const slug =
    pkg.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'forgecraft-project';
  const payload = JSON.stringify(pkg, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.forge3d.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Validate and import a GameProjectPackage from a user-selected JSON file. */
export async function importProjectFromJsonFile(
  file: File,
): Promise<{ ok: true; project: GameProjectPackage } | { ok: false; error: string }> {
  try {
    const text = await file.text();
    const parsed = JSON.parse(text) as Partial<GameProjectPackage>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'File JSON tidak valid.' };
    }
    if (!parsed.scenario || !parsed.worldMap || !parsed.themeProfile) {
      return {
        ok: false,
        error: 'Struktur proyek tidak lengkap (butuh scenario, worldMap, dan themeProfile).',
      };
    }
    const rawAssets = Array.isArray(parsed.assetsV4) ? parsed.assetsV4 : [];
    const { assets } = upgradeStaleBuiltinAssets(rawAssets);
    const imported: GameProjectPackage = {
      schemaVersion: 4,
      id: `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name:
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim()
          : file.name.replace(/\.json$/i, ''),
      genreId:
        typeof parsed.genreId === 'string' ? parsed.genreId : parsed.themeProfile.genreId || 'custom',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      themeProfile: parsed.themeProfile,
      scenario: parsed.scenario,
      worldMap: parsed.worldMap,
      assetsV4: assets,
      audioBank:
        parsed.audioBank && typeof parsed.audioBank === 'object'
          ? parsed.audioBank
          : { tracks: {}, sfx: {} },
    };
    await saveProject(imported);
    return { ok: true, project: imported };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal membaca file JSON proyek.',
    };
  }
}
