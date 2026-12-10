import type { AssetV4Blueprint } from './v4MeshEngine';
import type { MusicContextSlot, ProjectAudioBank, SnesMusicTrack, SnesSfxRecipe } from './snesAudioEngine';
import type { WorldMapData } from './roadNetwork';
import type { RecruitHubConfig } from './colonyFacilities';
import type { CombatThemeId } from './battleSystem';
import type { ScenarioPack } from './scenarioPack';
import { GENRE_PRESETS, createProjectFromPreset, upgradeStaleBuiltinAssets } from './genrePresets';
import type { GameProjectPackage } from './projectStorage';

/**
 * ForgeCraft 3D — Reusable Theme-Based Asset Database
 *
 * Stores self-contained Theme Asset Packs (e.g., High Fantasy, Cyber-District,
 * Vietnam 1968, Archipelago, Shadow Crypt, Starlight Frontier, or AI-generated
 * custom themes). Every Theme Pack bundles:
 *   1. 3D V4 PBR Assets + Articulated Animations (`assetsV4`, with weapon↔SFX links)
 *   2. 16-Bit Music & Multi-Wave SFX Bank (`audioBank`)
 *   3. Optional 2D Map Template (`worldMap?` — themes can focus purely on 3D & Audio!)
 *   4. Optional Scenario & Missions (`scenario?`)
 *   5. Combat Theme & NPC Recruitment Hub (`combatThemeId`, `recruitHub`)
 */

export interface ThemeAssetPack {
  id: string;
  name: string;
  subtitle: string;
  accentHex: string;
  combatThemeId: CombatThemeId;
  builtIn?: boolean;
  updatedAt: number;
  defaultHeroName: string;
  defaultHeroAssetId: string;
  recruitHub: RecruitHubConfig;
  /** Optional 2D world map template — a theme pack may contain only 3D assets & audio. */
  worldMap?: WorldMapData;
  assetsV4: AssetV4Blueprint[];
  audioBank: ProjectAudioBank;
  scenario?: ScenarioPack;
}

const STORAGE_KEY = 'forgecraft_theme_asset_db_v1';

function clone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function genreIdToCombatTheme(genreId: string): CombatThemeId {
  switch (genreId) {
    case 'high_fantasy':
      return 'fantasy';
    case 'cyberpunk_metro':
    case 'cyber_district':
      return 'cyberpunk';
    case 'emerald_archipelago':
      return 'pirate';
    case 'shadow_dungeon':
      return 'crypt';
    case 'starlight_frontier':
      return 'scifi';
    default:
      return 'fantasy';
  }
}

function buildBuiltinThemePacks(): ThemeAssetPack[] {
  return GENRE_PRESETS.map((preset) => {
    const pkg = createProjectFromPreset(preset.id, preset.name);
    return {
      id: `theme_${preset.id}`,
      name: preset.name,
      subtitle: preset.subtitle,
      accentHex: preset.accentHex,
      combatThemeId: genreIdToCombatTheme(preset.id),
      builtIn: true,
      updatedAt: 0,
      defaultHeroName: pkg.themeProfile.defaultHeroName,
      defaultHeroAssetId: pkg.themeProfile.defaultHeroAssetId,
      recruitHub: clone(
        pkg.themeProfile.recruitHub ?? {
          shortLabelId: 'Bar / Tavern',
          shortLabelEn: 'Bar / Tavern',
          venueNameId: 'Bar & Rekrutmen',
          venueNameEn: 'Recruitment Bar',
          keeperNameId: 'Penjaga Bar',
          keeperNameEn: 'Bartender',
          greetingId: 'Rekrut rekan baru di sini.',
          greetingEn: 'Recruit new allies here.',
          currencyLabel: 'Gold',
          candidates: [],
        },
      ),
      worldMap: clone(pkg.worldMap),
      assetsV4: clone(pkg.assetsV4),
      audioBank: clone(pkg.audioBank),
      scenario: clone(pkg.scenario),
    };
  });
}

function readCustomThemePacks(): ThemeAssetPack[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    let anyUpgraded = false;
    const cleaned = parsed
      .filter((p): p is ThemeAssetPack => Boolean(p && typeof p.id === 'string'))
      .map((pack) => {
        if (!Array.isArray(pack.assetsV4)) return pack;
        const { assets, upgradedCount } = upgradeStaleBuiltinAssets(pack.assetsV4);
        if (upgradedCount > 0) {
          anyUpgraded = true;
          return { ...pack, assetsV4: assets };
        }
        return pack;
      });
    if (anyUpgraded) {
      writeCustomThemePacks(cleaned);
    }
    return cleaned;
  } catch {
    return [];
  }
}

function writeCustomThemePacks(packs: ThemeAssetPack[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(packs));
  } catch (err) {
    console.warn('[ThemeAssetDatabase] Save failed:', err);
  }
}

export function listThemeAssetPacks(): ThemeAssetPack[] {
  const builtins = buildBuiltinThemePacks();
  const customs = readCustomThemePacks();
  const byId = new Map<string, ThemeAssetPack>();
  for (const b of builtins) byId.set(b.id, b);
  for (const c of customs) byId.set(c.id, c);
  return Array.from(byId.values()).sort((a, b) => {
    if (Boolean(a.builtIn) !== Boolean(b.builtIn)) return a.builtIn ? 1 : -1;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
}

export function getThemeAssetPack(id: string): ThemeAssetPack | undefined {
  return listThemeAssetPacks().find((p) => p.id === id);
}

export function saveThemeAssetPack(pack: ThemeAssetPack): ThemeAssetPack {
  const normalized: ThemeAssetPack = {
    ...clone(pack),
    builtIn: false,
    updatedAt: Date.now(),
  };
  const customs = readCustomThemePacks().filter((p) => p.id !== normalized.id);
  customs.unshift(normalized);
  writeCustomThemePacks(customs);
  return normalized;
}

export function duplicateThemePackAsEditable(pack: ThemeAssetPack): ThemeAssetPack {
  const slug =
    pack.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 26) || 'custom_theme';
  return saveThemeAssetPack({
    ...clone(pack),
    id: `custom_${slug}_${Date.now().toString(36).slice(-4)}`,
    name: `${pack.name} (Kustom)`,
    builtIn: false,
    updatedAt: Date.now(),
  });
}

export function deleteCustomThemeAssetPack(id: string): void {
  const customs = readCustomThemePacks().filter((p) => p.id !== id);
  writeCustomThemePacks(customs);
}

export function removeAssetFromThemePack(packId: string, assetId: string): ThemeAssetPack | null {
  const existing = readCustomThemePacks().find((p) => p.id === packId);
  if (!existing) return null;
  const next: ThemeAssetPack = {
    ...clone(existing),
    assetsV4: existing.assetsV4.filter((a) => a.id !== assetId),
    updatedAt: Date.now(),
  };
  if (next.defaultHeroAssetId === assetId && next.assetsV4.length > 0) {
    const hero = next.assetsV4.find((a) => a.category === 'character') ?? next.assetsV4[0];
    next.defaultHeroAssetId = hero.id;
  }
  return saveThemeAssetPack(next);
}

/**
 * Add or update a 3D V4 asset inside a Theme Pack. If the pack is built-in,
 * automatically creates an editable custom copy containing the new asset.
 */
export function upsertAssetInThemePack(
  pack: ThemeAssetPack,
  asset: AssetV4Blueprint,
): { pack: ThemeAssetPack; forked: boolean } {
  const forked = Boolean(pack.builtIn);
  const target = forked ? duplicateThemePackAsEditable(pack) : clone(pack);
  const filtered = target.assetsV4.filter((a) => a.id !== asset.id);
  target.assetsV4 = [clone(asset), ...filtered];
  target.updatedAt = Date.now();
  return { pack: saveThemeAssetPack(target), forked };
}

/**
 * Add or update a BGM music track inside a Theme Pack. If built-in, forks an editable copy.
 */
export function upsertBgmInThemePack(
  pack: ThemeAssetPack,
  slot: MusicContextSlot,
  track: SnesMusicTrack,
): { pack: ThemeAssetPack; forked: boolean } {
  const forked = Boolean(pack.builtIn);
  const target = forked ? duplicateThemePackAsEditable(pack) : clone(pack);
  target.audioBank = {
    ...target.audioBank,
    tracks: {
      ...(target.audioBank.tracks ?? {}),
      [slot]: clone(track),
    },
  };
  target.updatedAt = Date.now();
  return { pack: saveThemeAssetPack(target), forked };
}

/**
 * Add or update a procedural SFX recipe inside a Theme Pack. If built-in, forks an editable copy.
 */
export function upsertSfxInThemePack(
  pack: ThemeAssetPack,
  key: string,
  recipe: SnesSfxRecipe,
): { pack: ThemeAssetPack; forked: boolean } {
  const forked = Boolean(pack.builtIn);
  const target = forked ? duplicateThemePackAsEditable(pack) : clone(pack);
  target.audioBank = {
    ...target.audioBank,
    sfx: {
      ...(target.audioBank.sfx ?? {}),
      [key]: clone(recipe),
    },
  };
  target.updatedAt = Date.now();
  return { pack: saveThemeAssetPack(target), forked };
}

export function exportThemePackToJsonFile(pack: ThemeAssetPack): void {
  const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${pack.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'theme_pack'}.theme.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createThemePackFromProject(
  pkg: GameProjectPackage,
  themeName: string,
  subtitle: string,
  combatThemeId: CombatThemeId,
  options?: { includeMap?: boolean },
): ThemeAssetPack {
  const includeMap = options?.includeMap !== false;
  const slug =
    themeName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 32) || `theme_${Date.now().toString(36)}`;
  return saveThemeAssetPack({
    id: `custom_${slug}_${Date.now().toString(36).slice(-4)}`,
    name: themeName.trim() || pkg.name,
    subtitle:
      subtitle.trim() ||
      `Tema kustom (${pkg.assetsV4.length} aset 3D${includeMap ? ', peta 2D' : ''} & bank audio)`,
    accentHex: pkg.themeProfile.accentHex || '#f59e0b',
    combatThemeId,
    builtIn: false,
    updatedAt: Date.now(),
    defaultHeroName: pkg.themeProfile.defaultHeroName,
    defaultHeroAssetId: pkg.themeProfile.defaultHeroAssetId,
    recruitHub: clone(
      pkg.themeProfile.recruitHub ?? {
        shortLabelId: 'Bar / Tavern',
        shortLabelEn: 'Bar / Tavern',
        venueNameId: 'Bar & Rekrutmen',
        venueNameEn: 'Recruitment Bar',
        keeperNameId: 'Penjaga Bar',
        keeperNameEn: 'Bartender',
        greetingId: 'Rekrut rekan baru untuk misimu.',
        greetingEn: 'Recruit new allies for your mission.',
        currencyLabel: pkg.themeProfile.hudLabels?.currency || 'Gold',
        candidates: [],
      },
    ),
    ...(includeMap ? { worldMap: clone(pkg.worldMap) } : {}),
    assetsV4: clone(pkg.assetsV4),
    audioBank: clone(pkg.audioBank),
    scenario: clone(pkg.scenario),
  });
}

export type ThemeApplyScope = 'all' | 'assets3d' | 'map2d' | 'audio' | 'scenario';

export function applyThemePackToProject(
  project: GameProjectPackage,
  pack: ThemeAssetPack,
  scope: ThemeApplyScope = 'all',
): GameProjectPackage {
  const next: GameProjectPackage = {
    ...project,
    themeProfile: { ...project.themeProfile },
  };

  if (scope === 'all' || scope === 'assets3d') {
    next.assetsV4 = clone(pack.assetsV4);
    next.themeProfile.defaultHeroAssetId = pack.defaultHeroAssetId;
    next.themeProfile.defaultHeroName = pack.defaultHeroName;
    next.themeProfile.accentHex = pack.accentHex;
    next.themeProfile.recruitHub = clone(pack.recruitHub);
  }
  if ((scope === 'all' || scope === 'map2d') && pack.worldMap) {
    next.worldMap = clone(pack.worldMap);
  }
  if (scope === 'all' || scope === 'audio') {
    next.audioBank = clone(pack.audioBank);
  }
  if ((scope === 'all' || scope === 'scenario') && pack.scenario) {
    next.scenario = clone(pack.scenario);
  }
  if (scope === 'all') {
    next.genreId = pack.id.replace(/^theme_/, '');
    next.themeProfile.genreLabel = pack.name;
    next.themeProfile.combatThemeId = pack.combatThemeId;
  }

  return next;
}
