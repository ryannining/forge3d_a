/**
 * ForgeCraft 3D — AI Director ⇄ Engine bridge.
 *
 * AI Director tidak menulis kode. Ia mengirim blok `forgecraft_actions` (JSON).
 * Modul ini (1) membangun inventaris proyek yang akurat untuk konteks AI,
 * (2) mem-parse aksi dari balasan, dan (3) mengeksekusinya lewat endpoint engine
 * (generator 3D V4, komposer musik 16-bit, perancang SFX).
 *
 * ID aset yang diminta AI dipakai PERSIS, sehingga skenario pada balasan yang
 * sama bisa merujuk aset hasil aksi tanpa menunggu hasil generator.
 */

import type { GameProjectPackage } from './projectStorage';
import type { AssetV4Blueprint } from './v4MeshEngine';
import type { AiSettings } from './aiSettings';
import { findBuildableZones } from './scenarioPack';
import type {
  MusicContextSlot,
  ProjectAudioBank,
  SnesMusicTrack,
  SnesSfxRecipe,
  SfxEventSlot,
} from './snesAudioEngine';

export interface GenerateAssetAction {
  action: 'generate_asset';
  id: string;
  prompt: string;
  category: string;
  rigKind?: string;
  name?: string;
  regenerate?: boolean;
}

export interface GenerateMusicAction {
  action: 'generate_music';
  slot: MusicContextSlot;
  prompt: string;
  bpmHint?: number;
}

export interface GenerateSfxAction {
  action: 'generate_sfx';
  id?: string;
  eventSlot: SfxEventSlot;
  prompt: string;
}

export interface SetHeroAction {
  action: 'set_hero';
  assetId: string;
}

export interface RemoveAssetAction {
  action: 'remove_asset';
  assetId: string;
}

export interface ListAssetsAction {
  action: 'list_assets';
  category?: string;
  rig?: string;
  query?: string;
}

export interface AssetDetailAction {
  action: 'asset_detail';
  assetId: string;
}

export interface WorldStatusAction {
  action: 'world_status';
}

/**
 * Reset & generate ulang peta 2D dari nol (terrain + jalan + air baru), lalu
 * sebar ulang placements skenario di atasnya. Tidak ada konversi otomatis —
 * objek/ubin jalan lama hilang bersama peta lama.
 */
export interface RegenerateMapAction {
  action: 'regenerate_map';
  seed?: number;
  ecosystem?: string;
  terrainPreset?: string;
  waterPreset?: string;
  includeDefaultColony?: boolean;
}

/**
 * Aksi peta — mengubah worldMap LANGSUNG (satu-satunya sumber spasial).
 * Skenario TIDAK lagi menjadi media untuk data peta; AI memakai aksi ini.
 */
export interface MapAddRoadAction {
  action: 'map_add_road';
  id?: string;
  name?: string;
  roadType: string;
  width?: number;
  points: { x: number; z: number }[];
  hasPowerPoles?: boolean;
  poleSpacing?: number;
  hasCatenaryWires?: boolean;
  hasSidePipes?: boolean;
  hasStreetLights?: boolean;
  hasGuardRails?: boolean;
  utilitySide?: string;
}

export interface MapRemoveRoadAction {
  action: 'map_remove_road';
  id: string;
}

export interface MapPlaceGroupAction {
  action: 'map_place_group';
  objectId: string;
  x: number;
  z: number;
  radius?: number;
  count?: number;
  layout?: string;
  rotY?: number;
  scale?: number;
}

export interface MapRemoveObjectAction {
  action: 'map_remove_object';
  id: string;
}

export interface MapClearAiObjectsAction {
  action: 'map_clear_ai_objects';
}

export interface MapUpsertLivingActorAction {
  action: 'map_upsert_living_actor';
  id?: string;
  objectId: string;
  name?: string;
  x?: number;
  z?: number;
  rolePrompt?: string;
  mode?: string;
}

export interface MapRemoveLivingActorAction {
  action: 'map_remove_living_actor';
  id: string;
}

export type DirectorAction =
  | GenerateAssetAction
  | GenerateMusicAction
  | GenerateSfxAction
  | SetHeroAction
  | RemoveAssetAction
  | ListAssetsAction
  | AssetDetailAction
  | WorldStatusAction
  | RegenerateMapAction
  | MapAddRoadAction
  | MapRemoveRoadAction
  | MapPlaceGroupAction
  | MapRemoveObjectAction
  | MapClearAiObjectsAction
  | MapUpsertLivingActorAction
  | MapRemoveLivingActorAction;

export interface DirectorActionResult {
  total: number;
  succeeded: number;
  failed: string[];
  createdAssetIds: string[];
}

export interface DirectorActionHandlers {
  upsertAsset: (blueprint: AssetV4Blueprint) => void;
  setMusic: (slot: MusicContextSlot, track: SnesMusicTrack) => void;
  upsertSfx: (key: string, recipe: SnesSfxRecipe) => void;
  setHero: (assetId: string) => void;
  removeAsset?: (assetId: string) => void;
}

const MAX_ACTIONS = 24;

const MUSIC_SLOTS: MusicContextSlot[] = ['title', 'explore', 'town', 'dungeon', 'battle', 'boss', 'victory'];
const SFX_SLOTS: SfxEventSlot[] = [
  'attack_melee',
  'attack_ranged',
  'magic_cast',
  'hit_impact',
  'heal',
  'loot_pickup',
  'door_open',
  'footstep_gravel',
  'footstep_metal',
  'footstep_cave',
  'ui_click',
  'ui_confirm',
  'ui_cancel',
  'victory_fanfare',
  'custom',
];

function normalizeId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Validasi + normalisasi array aksi mentah dari AI. */
export function normalizeDirectorActions(raw: unknown): DirectorAction[] {
  if (!Array.isArray(raw)) return [];
  const out: DirectorAction[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const action = asText(r.action);
    if (action === 'generate_asset') {
      const prompt = asText(r.prompt);
      const id = normalizeId(asText(r.id) || asText(r.name));
      if (!prompt || !id) continue;
      out.push({
        action,
        id,
        prompt,
        category: asText(r.category) || 'prop',
        rigKind: asText(r.rigKind) || undefined,
        name: asText(r.name) || undefined,
        regenerate: r.regenerate === true,
      });
    } else if (action === 'generate_music') {
      const prompt = asText(r.prompt);
      const slot = asText(r.slot) as MusicContextSlot;
      if (!prompt || !MUSIC_SLOTS.includes(slot)) continue;
      out.push({
        action,
        slot,
        prompt,
        bpmHint: typeof r.bpmHint === 'number' ? Math.round(r.bpmHint) : undefined,
      });
    } else if (action === 'generate_sfx') {
      const prompt = asText(r.prompt);
      const eventSlot = asText(r.eventSlot) as SfxEventSlot;
      if (!prompt || !SFX_SLOTS.includes(eventSlot)) continue;
      out.push({
        action,
        eventSlot,
        prompt,
        id: asText(r.id) ? normalizeId(asText(r.id)) : undefined,
      });
    } else if (action === 'set_hero') {
      const assetId = normalizeId(asText(r.assetId) || asText(r.id));
      if (assetId) out.push({ action, assetId });
    } else if (action === 'remove_asset') {
      const assetId = normalizeId(asText(r.assetId) || asText(r.id));
      if (assetId) out.push({ action, assetId });
    } else if (action === 'list_assets') {
      out.push({
        action,
        category: asText(r.category) || undefined,
        rig: asText(r.rigKind) || asText(r.rig) || undefined,
        query: asText(r.query) || asText(r.name) || undefined,
      });
    } else if (action === 'asset_detail') {
      const assetId = normalizeId(asText(r.assetId) || asText(r.id));
      if (assetId) out.push({ action, assetId });
    } else if (action === 'world_status') {
      out.push({ action });
    } else if (action === 'regenerate_map') {
      out.push({
        action,
        seed: typeof r.seed === 'number' ? Math.round(r.seed) : undefined,
        ecosystem: asText(r.ecosystem) || undefined,
        terrainPreset: asText(r.terrainPreset) || undefined,
        waterPreset: asText(r.waterPreset) || undefined,
        includeDefaultColony: typeof r.includeDefaultColony === 'boolean' ? r.includeDefaultColony : undefined,
      });
    } else if (action === 'map_add_road') {
      const pointsRaw = Array.isArray(r.points) ? r.points : [];
      const points = pointsRaw
        .filter(
          (p): p is { x: number; z: number } =>
            !!p && typeof p === 'object' && typeof (p as { x?: unknown }).x === 'number' && typeof (p as { z?: unknown }).z === 'number',
        )
        .map((p) => ({ x: p.x, z: p.z }));
      const roadType = asText(r.roadType);
      if (!roadType || points.length < 2) continue;
      out.push({
        action,
        id: asText(r.id) ? normalizeId(asText(r.id)) : undefined,
        name: asText(r.name) || undefined,
        roadType,
        width: typeof r.width === 'number' ? Math.round(r.width) : undefined,
        points,
        hasPowerPoles: typeof r.hasPowerPoles === 'boolean' ? r.hasPowerPoles : undefined,
        poleSpacing: typeof r.poleSpacing === 'number' ? Math.round(r.poleSpacing) : undefined,
        hasCatenaryWires: typeof r.hasCatenaryWires === 'boolean' ? r.hasCatenaryWires : undefined,
        hasSidePipes: typeof r.hasSidePipes === 'boolean' ? r.hasSidePipes : undefined,
        hasStreetLights: typeof r.hasStreetLights === 'boolean' ? r.hasStreetLights : undefined,
        hasGuardRails: typeof r.hasGuardRails === 'boolean' ? r.hasGuardRails : undefined,
        utilitySide: asText(r.utilitySide) || undefined,
      });
    } else if (action === 'map_remove_road') {
      const id = asText(r.id);
      if (!id) continue;
      out.push({ action, id });
    } else if (action === 'map_place_group') {
      const objectId = asText(r.objectId);
      if (!objectId || typeof r.x !== 'number' || typeof r.z !== 'number') continue;
      out.push({
        action,
        objectId,
        x: r.x,
        z: r.z,
        radius: typeof r.radius === 'number' ? Math.round(r.radius) : undefined,
        count: typeof r.count === 'number' ? Math.round(r.count) : undefined,
        layout: asText(r.layout) || undefined,
        rotY: typeof r.rotY === 'number' ? r.rotY : undefined,
        scale: typeof r.scale === 'number' ? r.scale : undefined,
      });
    } else if (action === 'map_remove_object') {
      const id = asText(r.id);
      if (id) out.push({ action, id });
    } else if (action === 'map_clear_ai_objects') {
      out.push({ action });
    } else if (action === 'map_upsert_living_actor') {
      const objectId = asText(r.objectId);
      if (!objectId) continue;
      out.push({
        action,
        id: asText(r.id) || undefined,
        objectId,
        name: asText(r.name) || undefined,
        x: typeof r.x === 'number' ? r.x : undefined,
        z: typeof r.z === 'number' ? r.z : undefined,
        rolePrompt: asText(r.rolePrompt) || undefined,
        mode: asText(r.mode) || undefined,
      });
    } else if (action === 'map_remove_living_actor') {
      const id = asText(r.id);
      if (id) out.push({ action, id });
    }
    if (out.length >= MAX_ACTIONS) break;
  }
  return out;
}

/** Ambil aksi engine dari balasan AI (blok ```json berisi forgecraft_actions). */
export function parseDirectorActions(reply: string): DirectorAction[] {
  const fences = [...reply.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for (let i = fences.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(fences[i][1].trim()) as Record<string, unknown>;
      if (parsed && Array.isArray(parsed.forgecraft_actions)) {
        return normalizeDirectorActions(parsed.forgecraft_actions);
      }
    } catch {
      /* coba blok berikutnya */
    }
  }
  return [];
}

function assetLine(a: AssetV4Blueprint): string {
  return `- ${a.id} [${a.category}/${a.rigKind}] ${a.name}`;
}

export function collectMissingModelRefs(project: GameProjectPackage): string[] {
  const assetIds = new Set((project.assetsV4 ?? []).map((a) => a.id));
  const missing: string[] = [];
  const map = project.worldMap;
  const s = project.scenario;

  for (const a of map?.livingActors ?? []) {
    if (!a.objectId || !assetIds.has(a.objectId)) {
      missing.push(
        `livingActor id="${a.id}" label="${a.name}" @ (${a.x},${a.z}) -> objectId="${a.objectId || '(kosong)'}" TIDAK ADA di assetsV4`,
      );
    }
  }
  for (const o of map?.placedObjects ?? []) {
    if (!o.objectId || !assetIds.has(o.objectId)) {
      missing.push(
        `placedObject id="${o.id}" @ (${o.x},${o.z}) -> objectId="${o.objectId || '(kosong)'}" TIDAK ADA di assetsV4`,
      );
    }
  }
  for (const n of s?.npcs ?? []) {
    if (n.objectId && !assetIds.has(n.objectId)) {
      missing.push(
        `scenario.npc id="${n.id}" label="${n.labelId}" -> objectId="${n.objectId}" TIDAK ADA di assetsV4`,
      );
    }
  }
  if (s?.squad?.playerObjectId && !assetIds.has(s.squad.playerObjectId)) {
    missing.push(`scenario.squad.playerObjectId="${s.squad.playerObjectId}" TIDAK ADA di assetsV4`);
  }
  for (const cid of s?.squad?.companionObjectIds ?? []) {
    if (cid && !assetIds.has(cid)) {
      missing.push(`scenario.squad.companionObjectId="${cid}" TIDAK ADA di assetsV4`);
    }
  }
  for (const pl of s?.placements ?? []) {
    if (pl.objectId && !assetIds.has(pl.objectId)) {
      missing.push(`scenario.placement objectId="${pl.objectId}" @ (${pl.x},${pl.z}) TIDAK ADA di assetsV4`);
    }
  }
  for (const m of s?.missions ?? []) {
    for (const obj of m.objectives ?? []) {
      if (
        (obj.kind === 'defeat_boss' || obj.kind === 'defeat_pack') &&
        obj.targetObjectId &&
        !assetIds.has(obj.targetObjectId)
      ) {
        missing.push(
          `mission="${m.id}" targetObjectId="${obj.targetObjectId}" TIDAK ADA di assetsV4`,
        );
      }
    }
  }
  return missing;
}

/**
 * Inventaris proyek yang dikirim ke AI Director setiap giliran.
 * Ini satu-satunya katalog aset yang boleh dipakai AI — tidak ada aset bawaan.
 */
export function buildProjectInventory(project: GameProjectPackage): string {
  const s = project.scenario;
  const assets = project.assetsV4 ?? [];
  const assetIds = new Set(assets.map((a) => a.id));
  const maxAssets = 160;
  const assetLines = assets
    .slice(0, maxAssets)
    .map(assetLine)
    .join('\n');
  const assetOverflow = assets.length > maxAssets ? `\n… dan ${assets.length - maxAssets} aset lain` : '';

  const audio: ProjectAudioBank = project.audioBank ?? { tracks: {}, sfx: {} };
  const trackLines = MUSIC_SLOTS.filter((slot) => audio.tracks?.[slot])
    .map((slot) => {
      const t = audio.tracks[slot]!;
      return `- ${slot}: "${t.name}" (${t.bpm} bpm)`;
    })
    .join('\n');
  const sfxEntries = Object.values(audio.sfx ?? {});
  const sfxLines = sfxEntries
    .slice(0, 40)
    .map((f) => `- ${f.id} [${f.eventSlot}] ${f.name}`)
    .join('\n');

  const map = project.worldMap;
  const heroId = project.themeProfile.defaultHeroAssetId;
  const heroName = assets.find((a) => a.id === heroId)?.name ?? '(belum diset)';

  const listIds = (items: { id: string }[] | undefined, limit = 40) =>
    (items ?? [])
      .slice(0, limit)
      .map((x) => x.id)
      .join(', ') || '(kosong)';

  const missingRefs = collectMissingModelRefs(project);
  const auditBlock =
    missingRefs.length > 0
      ? [
          '',
          `⚠ AUDIT REFERENSI MODEL HILANG (${missingRefs.length} entri tidak punya model di assetsV4 — label/posisinya ada di data tetapi TIDAK BISA dirender di 3D):`,
          ...missingRefs.slice(0, 30).map((line) => `  ! ${line}`),
          '  Tindakan: buat model V4 dengan id sama lewat generate_asset, ATAU ganti objectId ke aset proyek yang ada lewat map_upsert_living_actor / map_place_group, ATAU hapus entri yatim dengan map_remove_living_actor / map_remove_object.',
        ]
      : [];

  // PETA 2D — gambaran dunia yang bisa dilihat AI: jalan, area datar buildable,
  // objek terpasang, aktor hidup (livingActors), dan air. Ini membuat director
  // sadar medan serta entitas peta yang ada sebelum menempatkan atau memperbaiki objek.
  const mapBlocks: string[] = [];
  if (map) {
    const roads = map.roads ?? [];
    const roadLine =
      roads.length === 0
        ? '(tidak ada jalan)'
        : roads
            .slice(0, 20)
            .map((r) => {
              const first = r.points[0];
              const last = r.points[r.points.length - 1];
              return `${r.id} [${r.roadType}/W${r.width}] ${r.points.length}pt (${first?.x},${first?.z})→(${last?.x},${last?.z})`;
            })
            .join(' | ');
    const zones = findBuildableZones(map);
    const zoneLine =
      zones.length === 0
        ? '(tidak ditemukan)'
        : zones.map((z) => `(${z.x},${z.z}) r${z.radius} h${z.height}`).join(', ');
    const waterKinds = (map.waterBodies ?? []).map((w) => w.kind).join(',');
    const seaLine =
      map.seaLevel !== null && map.seaLevel !== undefined ? `, laut@${map.seaLevel}` : '';
    const placedObjs = map.placedObjects ?? [];
    const objectLine =
      placedObjs.length === 0
        ? '(kosong)'
        : placedObjs
            .slice(0, 40)
            .map((o) => {
              const sVal = o.scale && o.scale !== 1 ? ` s${o.scale}` : '';
              const rVal = o.rotY ? ` r${Math.round((o.rotY * 180) / Math.PI)}°` : '';
              const miss = !assetIds.has(o.objectId) ? ' [MODEL HILANG!]' : '';
              return `${o.id} | ${o.objectId}${miss} @ (${o.x},${o.z})${sVal}${rVal}`;
            })
            .join(', ');
    const livingActors = map.livingActors ?? [];
    const livingLine =
      livingActors.length === 0
        ? '(kosong)'
        : livingActors
            .slice(0, 40)
            .map((a) => {
              const miss = !assetIds.has(a.objectId) ? ' [MODEL HILANG!]' : '';
              return `${a.id} | "${a.name}" [${a.objectId}${miss}] @ (${a.x},${a.z}) mode=${a.plan?.mode ?? 'patrol_pingpong'}`;
            })
            .join(', ');
    mapBlocks.push(
      `PETA 2D: ecosystem=${map.ecosystem ?? '?'}, seed=${map.seed ?? '?'}, spawn=${map.spawnPoint ? `${map.spawnPoint.x},${map.spawnPoint.z}` : '(default)'}`,
      `- Jalan (${roads.length}): ${roadLine}`,
      `- Area datar buildable (${zones.length}): ${zoneLine}`,
      `- Air: ${map.waterBodies?.length ?? 0} badan air (${waterKinds})${seaLine}`,
      `- Modifikasi elevasi: ${Object.keys(map.heightOverrides ?? {}).length} tile (skala 0..255)`,
      `- Objek terpasang (${placedObjs.length}): ${objectLine}`,
      `- Aktor hidup peta (${livingActors.length}): ${livingLine}`,
      `- Aksi peta tersedia (edit langsung worldMap): map_add_road | map_remove_road | map_place_group | map_remove_object | map_clear_ai_objects | map_upsert_living_actor | map_remove_living_actor | regenerate_map`,
    );
  }

  return [
    `PROYEK: ${project.name}`,
    `Genre: ${project.themeProfile.genreLabel} (${project.genreId})`,
    `Hero aktif: ${heroId || '(belum ada)'} — ${heroName}`,
    ...auditBlock,
    ...mapBlocks,
    '',
    `ASET 3D PROYEK (${assets.length})${assets.length === 0 ? ' — KOSONG, wajib dibuat lewat generate_asset' : ''}:`,
    assetLines + assetOverflow || '(kosong)',
    '',
    `AUDIO — LAGU (${Object.keys(audio.tracks ?? {}).length}):`,
    trackLines || '(kosong)',
    `AUDIO — SFX (${sfxEntries.length}):`,
    sfxLines || '(kosong)',
    '',
    `SKENARIO AKTIF: ${s?.id ?? '(belum ada)'} — "${s?.title?.id ?? '-'}"`,
    `Zona (${s?.zones?.length ?? 0}): ${listIds(s?.zones)}`,
    `NPC (${s?.npcs?.length ?? 0}): ${listIds(s?.npcs)}`,
    `Dialog (${s?.dialogues?.length ?? 0}): ${listIds(s?.dialogues)}`,
    `Misi (${s?.missions?.length ?? 0}): ${listIds(s?.missions)}`,
    `Cutscene (${s?.cutscenes?.length ?? 0}): ${listIds(s?.cutscenes)}`,
    `Placements: ${s?.placements?.length ?? 0} entri`,
    `Squad awal: ${s?.squad?.startingSize ?? project.themeProfile.startingSquadSize ?? 1}`,
    `Hub rekrutmen: ${s?.recruitHub?.shortLabelId ?? project.themeProfile.recruitHub?.shortLabelId ?? '-'}`,
  ].join('\n');
}

async function runPool<T>(items: T[], limit: number, worker: (item: T, index: number) => Promise<void>): Promise<void> {
  let cursor = 0;
  const size = Math.max(1, Math.min(limit, items.length));
  await Promise.all(
    Array.from({ length: size }, async () => {
      for (let i = cursor++; i < items.length; i = cursor++) {
        await worker(items[i], i);
      }
    }),
  );
}

function aiPayload(ai: AiSettings) {
  return {
    model: ai.model,
    provider: ai.provider,
    openaiModel: ai.openaiModel,
    ai,
  };
}

/**
 * Jalankan aksi engine berurutan per kelompok (aset 3D dulu, lalu audio, lalu hero).
 * Setiap kegagalan dicatat, tidak menghentikan aksi lain.
 */
export async function executeDirectorActions(
  actions: DirectorAction[],
  options: {
    ai: AiSettings;
    genreContext: string;
    existingAssetIds: string[];
    handlers: DirectorActionHandlers;
    onProgress?: (message: string) => void;
    shouldCancel?: () => boolean;
  },
): Promise<DirectorActionResult> {
  const { ai, genreContext, handlers, onProgress, shouldCancel } = options;
  const existing = new Set(options.existingAssetIds);
  const failed: string[] = [];
  const createdAssetIds: string[] = [];
  let succeeded = 0;

  const assetActions = actions.filter((a): a is GenerateAssetAction => a.action === 'generate_asset');
  const audioActions = actions.filter(
    (a): a is GenerateMusicAction | GenerateSfxAction =>
      a.action === 'generate_music' || a.action === 'generate_sfx',
  );
  const heroActions = actions.filter((a): a is SetHeroAction => a.action === 'set_hero');
  const removeActions = actions.filter((a): a is RemoveAssetAction => a.action === 'remove_asset');

  const pendingAssets = assetActions.filter((a) => a.regenerate || !existing.has(a.id));

  await runPool(pendingAssets, 3, async (act, idx) => {
    if (shouldCancel?.()) return;
    onProgress?.(`Membuat aset 3D "${act.name || act.id}" (${idx + 1}/${pendingAssets.length})...`);
    try {
      const resp = await fetch('/api/assets/generate-v4', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: act.prompt,
          category: act.category,
          rigKind: act.rigKind,
          shadingMode: 'pbr',
          genreContext,
          ...aiPayload(ai),
        }),
      });
      const data = (await resp.json()) as { blueprint?: AssetV4Blueprint; error?: string };
      if (!resp.ok || !data.blueprint) throw new Error(data.error || `HTTP ${resp.status}`);
      const blueprint: AssetV4Blueprint = {
        ...data.blueprint,
        id: act.id,
        name: act.name || data.blueprint.name,
        category: (act.category as AssetV4Blueprint['category']) || data.blueprint.category,
        createdAt: Date.now(),
      };
      handlers.upsertAsset(blueprint);
      if (!existing.has(act.id)) createdAssetIds.push(act.id);
      existing.add(act.id);
      succeeded++;
    } catch (err) {
      failed.push(`aset "${act.name || act.id}": ${err instanceof Error ? err.message : 'gagal'}`);
    }
  });

  await runPool(audioActions, 2, async (act) => {
    if (shouldCancel?.()) return;
    if (act.action === 'generate_music') {
      onProgress?.(`Menggubah musik ${act.slot}...`);
      try {
        const resp = await fetch('/api/audio/generate-music', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: act.prompt,
            context: act.slot,
            genre: genreContext,
            bpmHint: act.bpmHint,
            ...aiPayload(ai),
          }),
        });
        const data = (await resp.json()) as { track?: SnesMusicTrack; error?: string };
        if (!resp.ok || !data.track) throw new Error(data.error || `HTTP ${resp.status}`);
        handlers.setMusic(act.slot, data.track);
        succeeded++;
      } catch (err) {
        failed.push(`musik ${act.slot}: ${err instanceof Error ? err.message : 'gagal'}`);
      }
      return;
    }

    onProgress?.(`Merancang SFX ${act.eventSlot}...`);
    try {
      const resp = await fetch('/api/audio/generate-sfx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: act.prompt,
          eventSlot: act.eventSlot,
          genre: genreContext,
          ...aiPayload(ai),
        }),
      });
      const data = (await resp.json()) as { sfx?: SnesSfxRecipe; error?: string };
      if (!resp.ok || !data.sfx) throw new Error(data.error || `HTTP ${resp.status}`);
      const key = act.id || data.sfx.id || `sfx_${Date.now().toString(36)}`;
      handlers.upsertSfx(key, { ...data.sfx, id: key });
      succeeded++;
    } catch (err) {
      failed.push(`sfx ${act.eventSlot}: ${err instanceof Error ? err.message : 'gagal'}`);
    }
  });

  for (const act of heroActions) {
    if (existing.has(act.assetId)) {
      handlers.setHero(act.assetId);
      succeeded++;
    } else {
      failed.push(`hero "${act.assetId}": aset tidak ada di proyek`);
    }
  }

  for (const act of removeActions) {
    if (existing.has(act.assetId) && handlers.removeAsset) {
      handlers.removeAsset(act.assetId);
      succeeded++;
    } else {
      failed.push(`remove "${act.assetId}": aset tidak ada atau handler hilang`);
    }
  }

  return {
    total: pendingAssets.length + audioActions.length + heroActions.length + removeActions.length,
    succeeded,
    failed,
    createdAssetIds,
  };
}

/**
 * Tool query engine (Claude-like): daftar aset, detail aset, status dunia.
 * Semua dijawab dari keadaan proyek terkini — memberi AI "mata" untuk menyelidiki.
 */
export function executeDirectorQueries(actions: DirectorAction[], project: GameProjectPackage): string {
  const lines: string[] = [];
  for (const a of actions) {
    if (a.action === 'list_assets') {
      let list = project.assetsV4;
      if (a.category) list = list.filter((x) => x.category === a.category);
      if (a.rig) list = list.filter((x) => x.rigKind === a.rig);
      if (a.query) {
        const q = a.query.toLowerCase();
        list = list.filter((x) => x.name.toLowerCase().includes(q) || x.id.toLowerCase().includes(q));
      }
      const sel = `${a.category ? ` category=${a.category}` : ''}${a.rig ? ` rig=${a.rig}` : ''}${a.query ? ` query="${a.query}"` : ''}`;
      lines.push(
        `[list_assets${sel}] ${list.length} hasil:\n` +
          (list
            .slice(0, 60)
            .map((x) => `- ${x.id} [${x.category}/${x.rigKind}] ${x.name}`)
            .join('\n') || '(kosong)'),
      );
    } else if (a.action === 'asset_detail') {
      const found = project.assetsV4.find((x) => x.id === a.assetId);
      lines.push(
        found
          ? `[asset_detail ${a.assetId}] ${found.name} | ${found.category}/${found.rigKind} | parts=${found.parts.length} | desc: ${found.description || '-'}`
          : `[asset_detail ${a.assetId}] TIDAK DITEMUKAN di inventaris.`,
      );
    } else if (a.action === 'world_status') {
      const s = project.scenario;
      const m = project.worldMap;
      const missingRefs = collectMissingModelRefs(project);
      lines.push(
        `[world_status] map=${m?.ecosystem ?? '?'} seed=${m?.seed ?? '?'} spawn=${
          m?.spawnPoint ? `${m.spawnPoint.x},${m.spawnPoint.z}` : 'default'
        } | scenario=${s?.id ?? '(belum ada)'} zona=${s?.zones?.length ?? 0} npc=${s?.npcs?.length ?? 0} misi=${s?.missions?.length ?? 0} placements=${s?.placements?.length ?? 0} dialog=${s?.dialogues?.length ?? 0} | objekPeta=${m?.placedObjects?.length ?? 0} aktorHidup=${m?.livingActors?.length ?? 0} jalanPeta=${m?.roads?.length ?? 0} elevOverrides=${Object.keys(m?.heightOverrides ?? {}).length} | modelHilang=${missingRefs.length}${
          missingRefs.length > 0 ? `\n  ! ${missingRefs.slice(0, 15).join('\n  ! ')}` : ''
        }`,
      );
    }
  }
  return lines.join('\n');
}
