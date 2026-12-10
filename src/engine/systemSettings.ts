import { SquadMemberState } from './battleSystem';
import { MaterialStock } from './craftingEngine';
import { BiomeId } from './openWorld';
import { WorldMapData } from './roadNetwork';

// ============================================================================
// GRAPHICS SETTINGS (LOCAL STORAGE PERSISTED)
// ============================================================================
export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';
export type ResolutionScale = 0.5 | 0.75 | 1 | 1.25;
export type GraphicsPresetId = 'low' | 'medium' | 'high';

export interface GraphicsSettings {
  aoEnabled: boolean;
  antialias: boolean;
  shadowQuality: ShadowQuality;
  resolutionScale: ResolutionScale;
  /** Night Lamp / headlamp toggle (ex "Lamp ON/OFF" control-panel button). */
  lampEnabled: boolean;
}

export const GRAPHICS_PRESETS: Record<GraphicsPresetId, GraphicsSettings> = {
  low: {
    aoEnabled: false,
    antialias: false,
    shadowQuality: 'off',
    resolutionScale: 0.5,
    lampEnabled: true,
  },
  medium: {
    aoEnabled: false,
    antialias: true,
    shadowQuality: 'medium',
    resolutionScale: 0.75,
    lampEnabled: true,
  },
  high: {
    aoEnabled: true,
    antialias: true,
    shadowQuality: 'high',
    resolutionScale: 1,
    lampEnabled: true,
  },
};

export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = {
  ...GRAPHICS_PRESETS.high,
};

const GRAPHICS_STORAGE_KEY = 'red_shaft_graphics_v1';

export function loadGraphicsSettings(): GraphicsSettings {
  try {
    const raw = window.localStorage.getItem(GRAPHICS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GRAPHICS_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GraphicsSettings>;
    const validShadow: ShadowQuality[] = ['off', 'low', 'medium', 'high'];
    const validRes: ResolutionScale[] = [0.5, 0.75, 1, 1.25];
    return {
      aoEnabled: typeof parsed.aoEnabled === 'boolean' ? parsed.aoEnabled : DEFAULT_GRAPHICS_SETTINGS.aoEnabled,
      antialias: typeof parsed.antialias === 'boolean' ? parsed.antialias : DEFAULT_GRAPHICS_SETTINGS.antialias,
      shadowQuality: validShadow.includes(parsed.shadowQuality as ShadowQuality)
        ? (parsed.shadowQuality as ShadowQuality)
        : DEFAULT_GRAPHICS_SETTINGS.shadowQuality,
      resolutionScale: validRes.includes(parsed.resolutionScale as ResolutionScale)
        ? (parsed.resolutionScale as ResolutionScale)
        : DEFAULT_GRAPHICS_SETTINGS.resolutionScale,
      lampEnabled: typeof parsed.lampEnabled === 'boolean' ? parsed.lampEnabled : DEFAULT_GRAPHICS_SETTINGS.lampEnabled,
    };
  } catch {
    return { ...DEFAULT_GRAPHICS_SETTINGS };
  }
}

export function saveGraphicsSettings(settings: GraphicsSettings): void {
  try {
    window.localStorage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / sandbox restrictions
  }
}

export function shadowQualityToMapSize(q: ShadowQuality): number {
  switch (q) {
    case 'low':
      return 512;
    case 'medium':
      return 1024;
    case 'high':
      return 2048;
    default:
      return 0;
  }
}

export function detectGraphicsPreset(s: GraphicsSettings): GraphicsPresetId | 'custom' {
  for (const presetId of ['low', 'medium', 'high'] as GraphicsPresetId[]) {
    const p = GRAPHICS_PRESETS[presetId];
    if (
      p.aoEnabled === s.aoEnabled &&
      p.antialias === s.antialias &&
      p.shadowQuality === s.shadowQuality &&
      p.resolutionScale === s.resolutionScale
    ) {
      return presetId;
    }
  }
  return 'custom';
}

// ============================================================================
// 2.5D ENGINE SAVE / LOAD SLOTS (LOCAL STORAGE)
// ============================================================================
export type EngineSaveSlotId = 'auto' | 'quick' | 'slot1' | 'slot2' | 'slot3';

export const ENGINE_SAVE_SLOTS: { id: EngineSaveSlotId; labelId: string; labelEn: string }[] = [
  { id: 'auto', labelId: 'Auto — Sesi Terakhir', labelEn: 'Auto — Last Session' },
  { id: 'quick', labelId: 'Quick Save', labelEn: 'Quick Save' },
  { id: 'slot1', labelId: 'Slot 1', labelEn: 'Slot 1' },
  { id: 'slot2', labelId: 'Slot 2', labelEn: 'Slot 2' },
  { id: 'slot3', labelId: 'Slot 3', labelEn: 'Slot 3' },
];

// Marker sesi aktif: refresh halaman otomatis melanjutkan peta/sesi terakhir.
const ACTIVE_SESSION_KEY = 'primus.active_session.v1';

export function setActiveSessionSlot(slotId: EngineSaveSlotId): void {
  try {
    window.localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify({ slot: slotId }));
  } catch {
    // ignore storage quota / sandbox restrictions
  }
}

export function clearActiveSessionSlot(): void {
  try {
    window.localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function getActiveSessionSlot(): EngineSaveSlotId | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { slot?: EngineSaveSlotId };
    return parsed?.slot ?? null;
  } catch {
    return null;
  }
}

export interface EngineSaveData {
  version: 1;
  savedAt: number;
  biome: BiomeId;
  activeCaveId: string | null;
  playerPos: { x: number; z: number; yaw: number };
  squadPos: Record<string, { x: number; z: number; yaw: number }>;
  timeOfDay: number;
  timeSpeed: number;
  lampEnabled: boolean;
  squadCount: number;
  squad: SquadMemberState[];
  materials: MaterialStock;
  unlockedBlueprints: string[];
  collectedPropIds: string[];
  worldMap: WorldMapData;
  /** Mission board state + bank vault (optional for pre-mission saves). */
  missions?: import('./missionSystem').MissionBoardState;
  bankVault?: import('./battleSystem').InventorySlot[];
  missionSol?: number;
  /** Tier A — state cerita: flag quest + riwayat misi selesai (opsional). */
  questFlags?: import('./questFlags').QuestFlags;
  completedMissionIds?: string[];
}

export interface EngineSaveSlotMeta {
  slotId: EngineSaveSlotId;
  savedAt: number;
  biome: BiomeId;
  x: number;
  z: number;
  credits: number;
  leaderName: string;
  leaderHp: number;
  leaderMaxHp: number;
  blueprintCount: number;
}

const ENGINE_SAVE_PREFIX = 'red_shaft_engine_save_v1_';

export function saveEngineSlot(slotId: EngineSaveSlotId, data: EngineSaveData): boolean {
  try {
    window.localStorage.setItem(`${ENGINE_SAVE_PREFIX}${slotId}`, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function loadEngineSlot(slotId: EngineSaveSlotId): EngineSaveData | null {
  try {
    const raw = window.localStorage.getItem(`${ENGINE_SAVE_PREFIX}${slotId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EngineSaveData;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.squad)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function deleteEngineSlot(slotId: EngineSaveSlotId): void {
  try {
    window.localStorage.removeItem(`${ENGINE_SAVE_PREFIX}${slotId}`);
  } catch {
    // ignore
  }
}

// ============================================================================
// LAST PLAYER POSITION (lokal ringan, tetap dicatat walau studio preview
// memakai disablePersistence — dipakai tombol "Uji Peta Cepat" untuk
// melanjutkan dari posisi terakhir pemain tanpa melalui Title Screen).
// ============================================================================
const LAST_POS_PREFIX = 'forgecraft3d.last_pos_v1_';

export interface LastPlayerPos {
  x: number;
  z: number;
  yaw: number;
  updatedAt: number;
}

export function saveLastPlayerPos(mapId: string, x: number, z: number, yaw: number): void {
  try {
    window.localStorage.setItem(
      LAST_POS_PREFIX + mapId,
      JSON.stringify({ x, z, yaw, updatedAt: Date.now() } satisfies LastPlayerPos),
    );
  } catch {
    /* ignore quota errors */
  }
}

export function loadLastPlayerPos(mapId: string): LastPlayerPos | null {
  try {
    const raw = window.localStorage.getItem(LAST_POS_PREFIX + mapId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LastPlayerPos;
    if (typeof parsed?.x !== 'number' || typeof parsed?.z !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function listEngineSaveSlots(): Record<EngineSaveSlotId, EngineSaveSlotMeta | null> {
  const result: Record<EngineSaveSlotId, EngineSaveSlotMeta | null> = {
    auto: null,
    quick: null,
    slot1: null,
    slot2: null,
    slot3: null,
  };
  for (const slot of ENGINE_SAVE_SLOTS) {
    const data = loadEngineSlot(slot.id);
    if (!data) continue;
    const leader = data.squad[0];
    result[slot.id] = {
      slotId: slot.id,
      savedAt: data.savedAt,
      biome: data.biome,
      x: Math.round(data.playerPos.x),
      z: Math.round(data.playerPos.z),
      credits: leader?.credits ?? 0,
      leaderName: leader?.name ?? 'Tom Vance',
      leaderHp: leader?.hp ?? 0,
      leaderMaxHp: leader?.maxHp ?? 100,
      blueprintCount: data.unlockedBlueprints?.length ?? 0,
    };
  }
  return result;
}
