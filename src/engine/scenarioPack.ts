// =========================================================================
// SCENARIO PACK (engine ⇄ game content separation)
//
// Engine tidak tahu cerita. Semua cerita ada di scenarios/<id>/scenario.json.
// Saat build, satu paket dipilih via env VITE_SCENARIO. Build default memakai
// paket pertama yang ditemukan.
//
// Menambah game baru = buat folder scenario + `VITE_SCENARIO=<id> npm run build`.
// Tidak perlu menyentuh kode engine.
// =========================================================================
import { FIXED_MISSIONS, MISSION_ZONES } from '../data/missions';
import { DIALOGUE_TREES } from '../data/dialogues';
import { CUTSCENES } from '../data/cutscenes';
import { WORLD_PROPS, setActiveWorldMap, setActiveMapEdits, sampleWorldTile, TileSample } from './openWorld';
import { getObjectFootprint } from './voxelObjectCatalog';
import { soundFX } from '../utils/sound';
import { RecruitHubConfig, setActiveRecruitHub } from './colonyFacilities';
import { DialogueTree } from './dialogueSystem';
import { CutsceneScript } from './cutsceneSystem';
import { MissionTemplate } from '../data/missions';
import type {
  PlanetEcosystemId,
  TerrainPresetId,
  WaterPresetId,
} from './planetEcosystems';
import type { WorldMapData, MapMusicTheme, RoadPath } from './roadNetwork';

export interface ScenarioText {
  id: string;
  en: string;
}

export interface ScenarioZone {
  id: string;
  labelId: string;
  labelEn: string;
  x: number;
  z: number;
  radius: number;
}

export interface ScenarioNpc {
  id: string;
  objectId: string;
  x: number;
  z: number;
  dialogueId: string;
  labelId: string;
  labelEn: string;
}

export interface ScenarioPack {
  id: string;
  title: ScenarioText;
  tagline?: ScenarioText;
  /**
   * true = buang seluruh konten cerita bawaan engine (misi fixed, dialog, cutscene
   * bawaan) sebelum menerapkan paket. Game hasil build hanya berisi cerita paket.
   * false/undefined = paket menambah/menimpa di atas konten bawaan (mode sandbox).
   */
  replaceEngineContent?: boolean;
  /** Cutscene yang diputar sekali saat permainan baru dimulai. */
  startCutscene?: string;
  /** Titik spawn pemain (tile dunia). */
  spawn?: { x: number; z: number };
  /** Pengaturan dunia: planet/ecosystem, seed, preset terrain & air. */
  world?: {
    ecosystem: PlanetEcosystemId;
    seed?: number;
    terrainPreset?: TerrainPresetId;
    waterPreset?: WaterPresetId;
    includeDefaultColony?: boolean;
    seaLevel?: number | null;
  };
  /** Jalan antar pemukiman yang digambar AI (diterapkan ke peta sebelum placements). */
  roads?: RoadPath[];
  zones?: ScenarioZone[];
  cutscenes?: CutsceneScript[];
  dialogues?: DialogueTree[];
  missions?: MissionTemplate[];
  npcs?: ScenarioNpc[];
  /**
   * Penempatan objek ke dunia oleh AI (aset tema: desa, markas, flora khas,
   * kendaraan). Engine menyebar deterministik dari seed → posisi identik di
   * preview, editor 2D, dan launch.
   */
  placements?: ScenarioPlacement[];
  /** Kustomisasi teks HUD (nama planet, satuan hari, energi, dll) — opsional. */
  uiTheme?: ScenarioUiTheme;
  /** Komposisi squad awal — mendukung mulai sendirian + model bertema. */
  squad?: ScenarioSquad;
  /** id theme pack yang dipakai campaign (mis. "theme_custom", "vietnam_1968").
   *  Wajib untuk tema non-Mars; "mars" = pakai aset bawaan Primus. */
  themeId?: string;
  /** Layar judul khusus campaign (gambar, tag genre, fitur, footer). */
  titleScreen?: ScenarioTitleScreen;
  /** Tema musik prosedural digenerate AI (bpm/scale/chords/mood) — engine merender. */
  music?: MapMusicTheme;
  /** Konfigurasi tempat rekrutmen anggota regu sesuai tema campaign (Bar / Tavern / Guild / Lounge / Cantina). */
  recruitHub?: RecruitHubConfig;
}

export interface ScenarioTitleScreen {
  /** URL gambar latar (mis. /campaigns/<name>/title.png). Kosong = seni prosedural per-ecosystem. */
  imageUrl?: string;
  /** Prompt untuk generator gambar AI (tombol Generate di tab Setting). */
  imagePrompt?: string;
  /** Label kecil di atas judul (genre). */
  genreTagId?: string;
  genreTagEn?: string;
  /** Baris fitur di bawah deskripsi (3-4). */
  featuresId?: string[];
  featuresEn?: string[];
  /** Teks footer kiri. */
  footerId?: string;
  footerEn?: string;
  /** Teks panduan panel kanan. */
  guideId?: string;
  guideEn?: string;
}

export interface ScenarioSquad {
  /** 1 = mulai sendirian; default 3 (protagonis + 2 rekan). */
  startingSize?: number;
  /** objectId protagonis — default: aset hero tema / chr bawaan. */
  playerObjectId?: string;
  /** objectId rekan awal (urutan, maks 2). Untuk solo biarkan kosong. */
  companionObjectIds?: string[];
}

export interface ScenarioUiTheme {
  /** Nama planet/dunia di radar — default "Mars" / judul skenario. */
  planetName?: string;
  /** Satuan hari — default "Sol" (Mars) / "Hari". */
  dayUnitId?: string;
  dayUnitEn?: string;
  /** Satuan energi HUD — default "Wh". */
  energyUnit?: string;
  /** Label bahan crafting — default "Rongsokan"/"Scrap". */
  scrapId?: string;
  scrapEn?: string;
  /** Label lokasi alam liar — default mengikuti ecosystem. */
  locationId?: string;
  locationEn?: string;
  /** Judul brand di cutscene — default judul skenario. */
  brandTitle?: string;
}

export interface ResolvedUiTheme {
  planetName: string;
  dayUnitId: string;
  dayUnitEn: string;
  energyUnit: string;
  scrapId: string;
  scrapEn: string;
  locationId: string;
  locationEn: string;
  brandTitle: string;
}

const ECO_LOCATION_DEFAULTS: Record<PlanetEcosystemId, { id: string; en: string }> = {
  mars: { id: 'Gurun Mars', en: 'Mars Desert' },
  earth_temperate: { id: 'Pedalaman Rimba', en: 'Jungle Backcountry' },
  earth_archipelago: { id: 'Kepulauan', en: 'The Archipelago' },
  ice_europa: { id: 'Tundra Es', en: 'Ice Tundra' },
  volcanic_io: { id: 'Lautan Vulkanik', en: 'Volcanic Wastes' },
  alien_biolum: { id: 'Hutan Bioluminesensi', en: 'Bioluminescent Forest' },
};

/** HUD theme skenario aktif — Mars memakai default bawaan, tema lain menurun
 *  dari judul skenario & ecosystem (dapat dioverride via scenario.uiTheme). */
export function getScenarioUiTheme(): ResolvedUiTheme {
  const sc = ACTIVE_SCENARIO;
  const eco = sc?.world?.ecosystem ?? 'earth_temperate';
  const isMars = eco === 'mars';
  const t = sc?.uiTheme ?? {};
  const titleEn = sc?.title?.en?.trim();
  return {
    planetName: t.planetName ?? (isMars ? 'Mars' : titleEn ?? eco),
    dayUnitId: t.dayUnitId ?? (isMars ? 'Sol' : 'Hari'),
    dayUnitEn: t.dayUnitEn ?? (isMars ? 'Sol' : 'Day'),
    energyUnit: t.energyUnit ?? 'Wh',
    scrapId: t.scrapId ?? 'Suplai',
    scrapEn: t.scrapEn ?? 'Supplies',
    locationId: t.locationId ?? ECO_LOCATION_DEFAULTS[eco].id,
    locationEn: t.locationEn ?? ECO_LOCATION_DEFAULTS[eco].en,
    brandTitle: t.brandTitle ?? titleEn ?? 'ForgeCraft 3D',
  };
}

export interface ScenarioPlacement {
  /** id objek lengkap, mis. vietnam_1968_bamboo_hut */
  objectId: string;
  /** pusat penempatan (tile dunia) */
  x: number;
  z: number;
  /** sebar dalam radius ini (tile, default 6) */
  radius?: number;
  /** jumlah objek (default 5, maks 60) */
  count?: number;
  /** rotasi dasar derajat. Bangunan memakai nilai ini apa adanya (TIDAK diacak);
   *  flora/prop kecil ditambah acak kecuali randomRotate=false. */
  rotY?: number;
  /** skala objek (default 1). Gunakan 1 kecuali memang perlu. */
  scale?: number;
  /** Untuk flora/prop: apakah boleh rotasi acak (default true). Bangunan selalu false. */
  randomRotate?: boolean;
  /**
   * Tata letak penempatan:
   * - "roadside": bangunan dijajarkan di dua sisi jalan terdekat (kota/desa teratur).
   * - "scatter": sebar bebas di medan datar (dusun/gubuk).
   * Default: auto — "scatter"; otomatis "roadside" bila objectId bangunan & dekat jalan.
   */
  layout?: 'roadside' | 'scatter';
  /** Petunjuk id jalan untuk layout roadside (opsional — otomatis ambil terdekat). */
  roadId?: string;
}

export interface ScenarioValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

/** Validasi paket tanpa mengubah state global — dipakai skrip build. */
export function validateScenarioPack(pack: ScenarioPack): ScenarioValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!pack.id) errors.push('pack.id wajib diisi');
  if (!pack.title?.id || !pack.title?.en) errors.push('pack.title { id, en } wajib diisi');
  if (!pack.missions || pack.missions.length === 0) {
    warnings.push('belum ada mission — mode sandbox/eksplorasi bebas');
  }
  if (
    pack.world?.ecosystem &&
    !['mars', 'earth_temperate', 'earth_archipelago', 'ice_europa', 'alien_biolum', 'volcanic_io'].includes(
      pack.world.ecosystem
    )
  ) {
    errors.push(`world.ecosystem "${pack.world.ecosystem}" tidak dikenal`);
  }
  // Validasi placements (penempatan aset tema oleh AI)
  let totalPlacements = 0;
  for (const pl of pack.placements ?? []) {
    if (!pl.objectId || typeof pl.objectId !== 'string') {
      errors.push('placements[].objectId wajib string');
      continue;
    }
    if (typeof pl.x !== 'number' || typeof pl.z !== 'number') {
      errors.push(`placements ${pl.objectId}: x/z wajib angka`);
    }
    if (pl.count !== undefined && (pl.count < 1 || pl.count > 60)) {
      errors.push(`placements ${pl.objectId}: count 1..60`);
    }
    if (pl.layout !== undefined && pl.layout !== 'roadside' && pl.layout !== 'scatter') {
      errors.push(`placements ${pl.objectId}: layout harus "roadside" | "scatter"`);
    }
    totalPlacements += pl.count ?? 5;
  }
  if (totalPlacements > 500) {
    errors.push(`placements total ${totalPlacements} > 500 — kurangi count`);
  }

  // Validasi roads (jalan antar settlement yang digambar AI)
  const ROAD_TYPE_SET = new Set(['concrete_highway', 'frontier_dirt', 'mine_track', 'colony_walkway', 'village_dirt']);
  const seenRoadIds = new Set<string>();
  const maxRoads = 12;
  (pack.roads ?? []).forEach((r, i) => {
    const label = `roads[${i}] "${r.id ?? '?'}"`;
    if (!r.id || typeof r.id !== 'string') {
      errors.push(`roads[${i}].id wajib string`);
    } else if (seenRoadIds.has(r.id)) {
      errors.push(`roads id "${r.id}" duplikat`);
    } else {
      seenRoadIds.add(r.id);
    }
    if (!ROAD_TYPE_SET.has(r.roadType)) {
      errors.push(`${label}: roadType "${r.roadType}" tidak dikenal`);
    }
    if (!Array.isArray(r.points) || r.points.length < 2) {
      errors.push(`${label}: points wajib setidaknya 2 titik`);
    } else {
      r.points.forEach((p, j) => {
        if (typeof p.x !== 'number' || typeof p.z !== 'number') {
          errors.push(`${label} point ${j}: x/z wajib angka`);
        } else if (Math.abs(p.x) > 200 || Math.abs(p.z) > 200) {
          warnings.push(`${label} point ${j}: di luar peta inti (±200) — boleh, tapi jangan ekstrem`);
        }
      });
    }
    if (r.width !== undefined && (r.width < 1 || r.width > 5)) {
      errors.push(`${label}: width 1..5`);
    }
  });
  if ((pack.roads ?? []).length > maxRoads) {
    errors.push(`roads maksimal ${maxRoads}; ada ${pack.roads?.length}`);
  }

  if (!pack.startCutscene) {
    warnings.push('tanpa startCutscene — permainan baru tidak punya pembuka');
  }

  const zoneIds = new Set([
    ...Object.keys(MISSION_ZONES),
    ...(pack.zones ?? []).map((z) => z.id),
  ]);

  for (const m of pack.missions ?? []) {
    if (!m.id) errors.push('mission tanpa id');
    if (!zoneIds.has(m.zoneId)) {
      errors.push(`mission "${m.id}" memakai zone "${m.zoneId}" yang tidak terdaftar`);
    }
    if (!m.objectives || m.objectives.length === 0) {
      errors.push(`mission "${m.id}" tidak punya objective`);
    }
  }

  const dialogueIds = new Set([...Object.keys(DIALOGUE_TREES), ...(pack.dialogues ?? []).map((d) => d.id)]);
  for (const d of pack.dialogues ?? []) {
    if (!d.nodes?.[d.startNode]) errors.push(`dialogue "${d.id}" startNode "${d.startNode}" tidak ada`);
    for (const [nodeId, node] of Object.entries(d.nodes ?? {})) {
      for (const c of node.choices ?? []) {
        if (c.next && !d.nodes[c.next]) {
          errors.push(`dialogue "${d.id}/${nodeId}" menunjuk node "${c.next}" yang tidak ada`);
        }
        for (const eff of c.effects ?? []) {
          if (eff.giveMission) {
            const known = [
              ...(pack.missions ?? []).map((m) => m.id),
              // Mode replace: konten bawaan tidak akan ada saat runtime.
              ...(pack.replaceEngineContent ? [] : FIXED_MISSIONS.map((m) => m.id)),
            ];
            if (!known.includes(eff.giveMission)) {
              errors.push(`dialogue "${d.id}/${nodeId}" memberi misi "${eff.giveMission}" yang tidak ada`);
            }
          }
        }
      }
    }
  }

  const cutsceneIds = new Set([...Object.keys(CUTSCENES), ...(pack.cutscenes ?? []).map((c) => c.id)]);
  if (pack.startCutscene && !cutsceneIds.has(pack.startCutscene)) {
    errors.push(`startCutscene "${pack.startCutscene}" tidak ditemukan`);
  }
  for (const cs of pack.cutscenes ?? []) {
    if (!cs.steps || cs.steps.length === 0) errors.push(`cutscene "${cs.id}" tanpa langkah`);
    for (const step of cs.steps ?? []) {
      if (step.kind === 'dialogue') {
        const ok = dialogueIds.has(step.treeId) || (pack.dialogues ?? []).some((d) => d.id === step.treeId);
        if (!ok) errors.push(`cutscene "${cs.id}" membuka dialog "${step.treeId}" yang tidak ada`);
      }
    }
    if (!cs.steps?.some((s) => s.kind === 'end')) {
      warnings.push(`cutscene "${cs.id}" tidak diakhiri langkah "end"`);
    }
  }

  for (const n of pack.npcs ?? []) {
    if (!dialogueIds.has(n.dialogueId)) {
      errors.push(`npc "${n.id}" memakai dialogue "${n.dialogueId}" yang tidak ada`);
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

/** Paket yang sedang aktif di build ini. */
export let ACTIVE_SCENARIO: ScenarioPack | null = null;

/** Zona dari skenario aktif (fallback saat zoneId tidak ada di MISSION_ZONES). */
export function getScenarioZone(id: string): ScenarioZone | undefined {
  return ACTIVE_SCENARIO?.zones?.find((z) => z.id === id);
}

// -------------------------------------------------------------------------
// PLACEMENTS — sebar objek hasil kecerdasan buatan ke peta secara deterministik
// (seeded dari world.seed + objectId) sehingga preview, editor 2D, dan launch
// menghasilkan penempatan yang identik.
// -------------------------------------------------------------------------
function hashStrToSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// -------------------------------------------------------------------------
// DERIVE PLACEMENTS — kalau AI menaratifkan "poles peta" tanpa mengeluarkan
// placements, ENGINE menurunkan penempatan dari struktur skenario + tema:
// heli/kapsul di spawn, cluster bangunan dekat NPC, menara dekat boss,
// flora tema di tiap zona. Deterministik dari seed.
// -------------------------------------------------------------------------
export function derivePlacementsFromScenario(pack: ScenarioPack, theme: ThemePack): ScenarioPlacement[] {
  const buildings = theme.objects.filter((o) => o.category === 'building').map((o) => o.id);
  const flora = theme.objects.filter((o) => o.category === 'flora').map((o) => o.id);
  const rocks = theme.objects.filter((o) => o.category === 'rock').map((o) => o.id);
  const anyProp = [...buildings, ...rocks];
  if (anyProp.length === 0 && flora.length === 0) return [];

  const out: ScenarioPlacement[] = [];
  const spawn = pack.spawn ?? { x: 11, z: 11 };
  const push = (objectId: string, x: number, z: number, radius: number, count: number) => {
    if (!objectId) return;
    out.push({ objectId, x: Math.max(1, Math.min(159, Math.round(x))), z: Math.max(1, Math.min(159, Math.round(z))), radius, count });
  };

  // 1. Spawn: kendaraan/kapsul pendaratan di samping titik mulai.
  if (anyProp.length > 0) push(anyProp[0], spawn.x + 2, spawn.z + 1, 1.5, 1);

  // 2. NPC: cluster bangunan dekat tiap NPC (boss = struktur lebih banyak).
  (pack.npcs ?? []).forEach((n, i) => {
    const label = `${n.labelId ?? ''} ${n.labelEn ?? ''}`.toLowerCase();
    const isBoss = /(perwira|komandan|bos|boss|penjaga|guard|kapten)/.test(label);
    const pool = buildings.length > 0 ? buildings : anyProp;
    push(pool[(isBoss ? Math.min(1, pool.length - 1) : 0) % Math.max(1, pool.length)], n.x, n.z, isBoss ? 5 : 4, isBoss ? 4 : 3);
    void i;
  });

  // 3. Misi defeat → struktur penjaga di lokasi zona misinya.
  (pack.missions ?? []).forEach((m) => {
    const defeat = m.objectives?.find(
      (o) => (o.kind === 'defeat_pack' || o.kind === 'defeat_boss') && 'zoneId' in o && o.zoneId
    );
    if (!defeat || !('zoneId' in defeat) || anyProp.length < 2) return;
    const zoneId = String(defeat.zoneId);
    const zonePos = pack.zones?.find((z) => z.id === zoneId) ?? MISSION_ZONES[zoneId];
    if (!zonePos) return;
    push(anyProp[1 % anyProp.length], zonePos.x, zonePos.z, Math.min(8, zonePos.radius ?? 6), 3);
  });

  // 4. Zona → flora khas tersebar (identitas visual per wilayah).
  (pack.zones ?? []).forEach((z, i) => {
    if (flora.length === 0) return;
    push(flora[i % flora.length], z.x, z.z, Math.min(22, z.radius + 8), 12);
  });

  return out;
}

/** Terapkan jalan dari skenario ke peta (replace by id, append baru). */
export function applyScenarioRoadsToMap(pack: ScenarioPack, map: WorldMapData): WorldMapData {
  const scenarioRoads = pack.roads ?? [];
  const roads = [...(map.roads ?? [])];

  for (const r of scenarioRoads) {
    if (!r.points || r.points.length < 2) continue;
    const id = r.id || `road_scenario_${roads.length}`;
    const clean: RoadPath = {
      ...r,
      id,
      name: r.name || r.id || 'Jalan Skenario',
      points: r.points.map((p) => ({ x: p.x, z: p.z })),
      width: Math.max(1, Math.min(5, Math.round(r.width ?? 2))),
      hasPowerPoles: r.hasPowerPoles ?? false,
      poleSpacing: r.poleSpacing ?? 10,
      hasCatenaryWires: r.hasCatenaryWires ?? false,
      hasSidePipes: r.hasSidePipes ?? false,
      hasStreetLights: r.hasStreetLights ?? false,
      hasGuardRails: r.hasGuardRails ?? false,
      utilitySide: r.utilitySide ?? 'left',
    };
    const idx = roads.findIndex((x) => x.id === clean.id);
    if (idx >= 0) {
      roads[idx] = clean;
    } else {
      roads.push(clean);
    }
  }

  return { ...map, roads };
}

export interface BuildableZone {
  x: number;
  z: number;
  radius: number;
  height: number;
  area: number;
}

/**
 * Scan peta dan temukan area datar yang layak dibangun (height 2..3, walkable,
 * bukan air/badan jalan). Ini memberi AI Director "mata" atas peta 2D: daftar
 * zona aman untuk settlement. Sampling kasar (stride 4) → cepat (≈1.600 tile).
 */
export function findBuildableZones(map: WorldMapData, limit = 12): BuildableZone[] {
  setActiveWorldMap(map);
  setActiveMapEdits(map);
  const S = 4;
  const W = 160;
  const visited = new Uint8Array(W * W);
  const zones: BuildableZone[] = [];

  const zoneTileOk = (tile: TileSample): boolean => {
    if (tile.waterInfo) return false;
    if (tile.roadInfo && !tile.roadInfo.isShoulder) return false;
    if (tile.height < 64 || tile.height > 96) return false;
    return tile.walkable;
  };

  for (let z = S; z < W - S; z += S) {
    for (let x = S; x < W - S; x += S) {
      const idx = z * W + x;
      if (visited[idx]) continue;
      visited[idx] = 1;
      if (!zoneTileOk(sampleWorldTile(x, z))) continue;

      // BFS cluster sel buildable bersebelahan.
      const stack = [idx];
      const cells: { x: number; z: number }[] = [];
      while (stack.length) {
        const cur = stack.pop()!;
        const cx = cur % W;
        const cz = Math.floor(cur / W);
        cells.push({ x: cx, z: cz });
        for (const [nx, nz] of [
          [cx + S, cz],
          [cx - S, cz],
          [cx, cz + S],
          [cx, cz - S],
        ] as const) {
          if (nx < S || nz < S || nx >= W - S || nz >= W - S) continue;
          const nIdx = nz * W + nx;
          if (visited[nIdx]) continue;
          visited[nIdx] = 1;
          if (zoneTileOk(sampleWorldTile(nx, nz))) stack.push(nIdx);
        }
      }

      if (cells.length < 6) continue; // area terlalu kecil untuk settlement
      let sumX = 0;
      let sumZ = 0;
      let sumH = 0;
      for (const c of cells) {
        sumX += c.x;
        sumZ += c.z;
        sumH += sampleWorldTile(c.x, c.z).height;
      }
      const cxp = sumX / cells.length;
      const czp = sumZ / cells.length;
      let maxR = 0;
      for (const c of cells) {
        maxR = Math.max(maxR, Math.hypot(c.x - cxp, c.z - czp));
      }
      zones.push({
        x: Math.round(cxp),
        z: Math.round(czp),
        radius: Math.ceil(maxR + S),
        height: Math.round(sumH / cells.length),
        area: cells.length * S * S,
      });
    }
  }

  zones.sort((a, b) => b.area - a.area);
  return zones.slice(0, limit);
}

/**
 * Perkiraan setengah sisi ekstrem (tile) sebuah objek di permukaan tanah.
 * Memakai footprint koloni bawaan bila ada; fallback 1.25 tile untuk
 * bangunan/objek tak dikenal dan 0.75 untuk kategori kecil.
 * Penting untuk layout roadside: jarak dari centerline harus >= setengah lebar
 * jalan + celah + setengah kedalaman bangunan, agar bangunan tidak nempel di
 * tengah jalan.
 */
function getObjectHalfExtent(objectId: string, scale = 1): number {
  const fp = getObjectFootprint(objectId);
  return Math.max(fp.halfW, fp.halfD) * Math.max(0.25, scale ?? 1);
}

/**
 * Sebar pack.placements ke map.placedObjects dengan kesadaran medan:
 * - Area tidak rata (height > 3 / rock / air / badan jalan) ditolak & disnap ke
 *   tile buildable terdekat → bangunan tidak lagi melayang di ketinggian.
 * - layout "roadside" (eksplisit atau auto-detect untuk bangunan dekat jalan)
 *   menjajarkan bangunan di dua sisi jalan terdekat, menghadap jalan.
 * - Cluster settlement otomatis diratakan via heightOverrides (kecuali jalan/air).
 * Peta hasil generate harus FRESH agar tidak duplikat — fungsi ini dipanggil
 * tepat setelah generateNewPlanetMap.
 */
export function applyPlacementsToMap(pack: ScenarioPack, map: WorldMapData): WorldMapData {
  // 0. Jalan dari skenario diterapkan dulu (sebelum placements/layout).
  const withRoads = applyScenarioRoadsToMap(pack, map);

  // Sinkronkan indeks terrain/jalan/air global agar sampleWorldTile akurat.
  setActiveWorldMap(withRoads);
  setActiveMapEdits(withRoads);

  // Regenerasi penuh objek AI: objek `plc_*` (hasil placements/engine) dibuang
  // dulu, lalu di-generate ulang dari skenario terkini. Objek manual (non-plc)
  // dipertahankan. Ini membuat "placements: []" benar-benar membersihkan peta.
  const manualObjects = (withRoads.placedObjects ?? []).filter((o) => !o.id.startsWith('plc_'));
  const occupied = new Set<string>();
  const markOccupied = (x: number, z: number, radius = 2) => {
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        occupied.add(`${Math.round(x) + dx},${Math.round(z) + dz}`);
      }
    }
  };
  for (const o of manualObjects) markOccupied(o.x, o.z);

  const isBuildableTile = (tile: TileSample): boolean => {
    if (tile.waterInfo) return false;
    if (tile.roadInfo && !tile.roadInfo.isShoulder) return false; // jangan timpa badan jalan
    if (tile.height < 64 || tile.height > 160) return false; // slope ringan (128..160) boleh; engine meratakan pad
    // Tebing curam (rock h>=192) ditolak; rock slope 160 yang walkable boleh.
    if (tile.material === 'rock' && tile.height >= 192) return false;
    return true;
  };

  const canPlaceAt = (x: number, z: number): boolean => {
    const wx = Math.round(x);
    const wz = Math.round(z);
    if (wx < 2 || wz < 2 || wx > 158 || wz > 158) return false;
    return isBuildableTile(sampleWorldTile(wx, wz));
  };

  const snapToBuildable = (x: number, z: number): { x: number; z: number } | null => {
    for (let r = 0; r <= 14; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const cx = x + dx;
          const cz = z + dz;
          if (canPlaceAt(cx, cz)) return { x: cx, z: cz };
        }
      }
    }
    return null;
  };

  // Cari jalan terdekat ke sebuah titik (polyline segments).
  // preferRoadId opsional: hanya pertimbangkan jalan dengan id itu.
  const nearestRoad = (px: number, pz: number, preferRoadId?: string) => {
    let best:
      | {
          road: RoadPath;
          cx: number;
          cz: number;
          tx: number;
          tz: number;
          nx: number;
          nz: number;
          dist: number;
        }
      | null = null;
    for (const road of withRoads.roads) {
      if (road.points.length < 2) continue;
      if (preferRoadId && road.id !== preferRoadId) continue;
      for (let i = 0; i < road.points.length - 1; i++) {
        const a = road.points[i];
        const b = road.points[i + 1];
        const vx = b.x - a.x;
        const vz = b.z - a.z;
        const lenSq = vx * vx + vz * vz;
        if (lenSq < 1e-6) continue;
        const t = Math.max(0, Math.min(1, ((px - a.x) * vx + (pz - a.z) * vz) / lenSq));
        const cx = a.x + t * vx;
        const cz = a.z + t * vz;
        const dist = Math.hypot(px - cx, pz - cz);
        if (!best || dist < best.dist) {
          const len = Math.sqrt(lenSq);
          const tx = vx / len;
          const tz = vz / len;
          best = { road, cx, cz, tx, tz, nx: -tz, nz: tx, dist };
        }
      }
    }
    return best;
  };

  const placed: WorldMapData['placedObjects'] = [...manualObjects];
  const wSeed = pack.world?.seed ?? 1337;

  if (pack.placements && pack.placements.length > 0) {
    for (const pl of pack.placements) {
      if (!pl.objectId || typeof pl.x !== 'number' || typeof pl.z !== 'number') continue;
      const rand = mulberry32(hashStrToSeed(`${wSeed}:${pl.objectId}:${pl.x}:${pl.z}`));
      const count = Math.max(1, Math.min(60, Math.round(pl.count ?? 5)));
      const radius = Math.max(0, Math.min(40, pl.radius ?? 6));
      const isBuilding = pl.objectId.startsWith('bld_');

      // Tentukan layout: eksplisit > auto-detect (bangunan dekat jalan → roadside).
      const near = nearestRoad(pl.x, pl.z, pl.roadId);
      const layout = pl.layout ?? (isBuilding && near && near.dist <= 14 ? 'roadside' : 'scatter');

      let added = 0;
      if (layout === 'roadside' && near) {
        // Jajarkan di dua sisi jalan terdekat, baris depan ~2.6–3.5 tile dari centerline.
        const alongStep = Math.max(2, Math.min(4, Math.round(radius / Math.max(1, count)) + 1));
        // Jarak dari centerline disesuaikan dengan UKURAN bangunan agar tidak
        // menempel di tengah jalan: setengah lebar jalan + celah + setengah
        // kedalaman objek (memakai footprint asli bila diketahui).
        const halfExtent = getObjectHalfExtent(pl.objectId, pl.scale);
        const perpBase = Math.max(3, near.road.width * 0.5 + 1.0 + halfExtent);
        for (let i = 0; i < count && added < count; i++) {
          const side = i % 2 === 0 ? 1 : -1;
          const alongOffset = Math.floor(i / 2) * alongStep + (rand() - 0.5) * 0.6;
          const candidate = (perp: number, along: number) => ({
            x: near.cx + near.tx * along + near.nx * perp * side,
            z: near.cz + near.tz * along + near.nz * perp * side,
          });
          let pos = candidate(perpBase + (rand() - 0.5) * 0.6, alongOffset);
          let ok = canPlaceAt(pos.x, pos.z);
          if (!ok) {
            // Coba geser masuk/keluar sedikit.
            for (const p of [perpBase - 0.6, perpBase + 0.7, perpBase + 1.4, perpBase - 1.1]) {
              pos = candidate(Math.max(2.5, p), alongOffset);
              if (canPlaceAt(pos.x, pos.z)) {
                ok = true;
                break;
              }
            }
          }
          if (!ok) {
            const snapped = snapToBuildable(pos.x, pos.z);
            if (!snapped) continue;
            pos = snapped;
          }
          // Jaminan akhir: bangunan TIDAK boleh lebih dekat dari setengah lebar
          // jalan + setengah kedalaman objek (kalau snap menyeretnya ke bahu/
          // badan jalan, dorong keluar + geser sepanjang jalan sampai ketemu
          // tempat buildable; kalau tidak ada, batalkan — jangan nempel di jalan).
          const perpMin = Math.max(2.5, near.road.width * 0.5 + halfExtent);
          const dPerp = Math.abs((pos.x - near.cx) * near.nx + (pos.z - near.cz) * near.nz);
          if (dPerp < perpMin) {
            let fixed = false;
            for (const r of [perpMin + 0.4, perpMin + 1.0, perpMin + 1.8, perpMin + 2.6]) {
              for (const k of [0, 1, -1, 2, -2]) {
                const trial = candidate(r, alongOffset + k * 0.8);
                if (canPlaceAt(trial.x, trial.z)) {
                  pos = trial;
                  fixed = true;
                  break;
                }
              }
              if (fixed) break;
            }
            if (!fixed) continue;
          }
          const key = `${Math.round(pos.x)},${Math.round(pos.z)}`;
          if (occupied.has(key)) continue;
          // Penanda tabrakan mengikuti ukuran objek (lebar kecil → bangunan
          // berjarak 2 tile di sisi jalan yang sama tidak saling memblokir).
          markOccupied(pos.x, pos.z, Math.max(1, Math.ceil(halfExtent) - 1));
          // Depan bangunan (+Z lokal) menghadap jalan.
          const rotY = Math.atan2(-side * near.nx, -side * near.nz);
          placed.push({
            id: `plc_${pl.objectId}_${wSeed}_${placed.length}`,
            objectId: pl.objectId,
            x: Math.round(pos.x * 10) / 10,
            z: Math.round(pos.z * 10) / 10,
            rotY,
          });
          added++;
        }
      } else {
        // Scatter bebas (dusun/gubuk) tetapi hanya di tanah buildable.
        for (let i = 0; i < count && added < count; i++) {
          const ang = rand() * Math.PI * 2;
          const dist = Math.sqrt(rand()) * radius;
          let ox = pl.x + Math.cos(ang) * dist;
          let oz = pl.z + Math.sin(ang) * dist;
          if (!canPlaceAt(ox, oz)) {
            const snapped = snapToBuildable(ox, oz);
            if (!snapped) continue;
            ox = snapped.x;
            oz = snapped.z;
          }
          const key = `${Math.round(ox)},${Math.round(oz)}`;
          if (occupied.has(key)) continue;
          const halfExtent = getObjectHalfExtent(pl.objectId, pl.scale);
          markOccupied(ox, oz, Math.max(1, Math.ceil(halfExtent) - 1));
          // Bangunan TIDAK boleh rotasi acak — pakai rotY eksplisit dari AI, atau
          // hadapkan ke jalan terdekat, atau 0. Hanya flora/prop kecil yang diacak.
          const isBuildingObj = pl.objectId.startsWith('bld_') || pl.objectId.startsWith('hab_');
          let rotY: number;
          if (isBuildingObj) {
            if (typeof pl.rotY === 'number') {
              rotY = (pl.rotY * Math.PI) / 180;
            } else if (near) {
              rotY = Math.atan2(-(oz - near.cz), -(ox - near.cx));
            } else {
              rotY = 0;
            }
          } else {
            rotY = ((pl.rotY ?? 0) + Math.round(rand() * 360) * (pl.randomRotate === false ? 0 : 1)) * (Math.PI / 180);
          }
          placed.push({
            id: `plc_${pl.objectId}_${wSeed}_${placed.length}`,
            objectId: pl.objectId,
            x: Math.max(1, Math.min(159, Math.round(ox))),
            z: Math.max(1, Math.min(159, Math.round(oz))),
            rotY,
            scale: typeof pl.scale === 'number' ? pl.scale : 1,
          });
          added++;
        }
      }
      if (placed.length > 800) break; // pengaman perf
    }
  }

  // FLATTEN CLUSTER: ratakan area sekitar setiap objek yang ditempatkan (dan
  // objek lama) hingga height <= 96, kecuali tile jalan/air.
  const heightOverrides = { ...(withRoads.heightOverrides ?? {}) };
  for (const po of placed.slice(0, 600)) {
    const wx = Math.round(po.x);
    const wz = Math.round(po.z);
    const halfExtent = getObjectHalfExtent(po.objectId, po.scale);
    const padR2 = Math.pow(Math.min(8, Math.max(2.8, halfExtent + 1.5)), 2);
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        if (dx * dx + dz * dz > padR2) continue; // radius mengikuti ukuran objek
        const tx = wx + dx;
        const tz = wz + dz;
        const key = `${tx},${tz}`;
        if (heightOverrides[key] !== undefined) continue;
        const tile = sampleWorldTile(tx, tz);
        if (tile.waterInfo) continue;
        if (tile.roadInfo && !tile.roadInfo.isShoulder) continue;
        // Ratakan area tinggi (h > 3) DAN batu non-walkable (h <= 3) agar pad
        // settlement selalu bisa diakses.
        if (tile.height > 96 || !tile.walkable) heightOverrides[key] = 64;
      }
    }
  }

  return { ...withRoads, placedObjects: placed, heightOverrides };
}

/**
 * Tempatkan SATU grup objek langsung ke peta (aksi AI `map_place_group`),
 * menghasilkan objek MANUAL berprefix `ai_obj_` sehingga bertahan terhadap
 * regenerasi placements skenario. Pakai logika medan yang sama dengan
 * applyPlacementsToMap (tolak tebing/air, snap, layout roadside, flatten pad).
 */
export function placeGroupOnMap(
  map: WorldMapData,
  pl: ScenarioPlacement,
  seed: number,
): { map: WorldMapData; added: number } {
  setActiveWorldMap(map);
  setActiveMapEdits(map);

  const isBuildableTile = (tile: TileSample): boolean => {
    if (tile.waterInfo) return false;
    if (tile.roadInfo && !tile.roadInfo.isShoulder) return false;
    if (tile.height < 64 || tile.height > 160) return false;
    if (tile.material === 'rock' && tile.height >= 192) return false;
    return true;
  };
  const canPlaceAt = (x: number, z: number): boolean => {
    const wx = Math.round(x);
    const wz = Math.round(z);
    if (wx < 2 || wz < 2 || wx > 158 || wz > 158) return false;
    return isBuildableTile(sampleWorldTile(wx, wz));
  };
  const snapToBuildable = (x: number, z: number): { x: number; z: number } | null => {
    for (let r = 0; r <= 14; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          if (canPlaceAt(x + dx, z + dz)) return { x: x + dx, z: z + dz };
        }
      }
    }
    return null;
  };

  const nearestRoad = (px: number, pz: number) => {
    let best: { road: RoadPath; cx: number; cz: number; tx: number; tz: number; nx: number; nz: number; dist: number } | null = null;
    for (const road of map.roads ?? []) {
      if (road.points.length < 2) continue;
      for (let i = 0; i < road.points.length - 1; i++) {
        const a = road.points[i];
        const b = road.points[i + 1];
        const vx = b.x - a.x;
        const vz = b.z - a.z;
        const lenSq = vx * vx + vz * vz;
        if (lenSq < 1e-6) continue;
        const t = Math.max(0, Math.min(1, ((px - a.x) * vx + (pz - a.z) * vz) / lenSq));
        const cx = a.x + t * vx;
        const cz = a.z + t * vz;
        const dist = Math.hypot(px - cx, pz - cz);
        if (!best || dist < best.dist) {
          const len = Math.sqrt(lenSq);
          best = { road, cx, cz, tx: vx / len, tz: vz / len, nx: -vz / len, nz: vx / len, dist };
        }
      }
    }
    return best;
  };

  const rand = mulberry32(hashStrToSeed(`${seed}:${pl.objectId}:${pl.x}:${pl.z}`));
  const count = Math.max(1, Math.min(60, Math.round(pl.count ?? 5)));
  const radius = Math.max(0, Math.min(40, pl.radius ?? 6));
  const isBuilding = pl.objectId.startsWith('bld_') || pl.objectId.startsWith('hab_');
  const near = nearestRoad(pl.x, pl.z);
  const layout = pl.layout ?? (isBuilding && near && near.dist <= 14 ? 'roadside' : 'scatter');

  const occupied = new Set<string>();
  for (const o of map.placedObjects ?? []) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        occupied.add(`${Math.round(o.x) + dx},${Math.round(o.z) + dz}`);
      }
    }
  }

  const placed = [...(map.placedObjects ?? [])];
  const stampBase = `ai_obj_${Date.now().toString(36)}`;
  let added = 0;
  const halfExtent = getObjectHalfExtent(pl.objectId, pl.scale);
  const markOccupied = (x: number, z: number) => {
    const r = Math.max(1, Math.ceil(halfExtent) - 1);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        occupied.add(`${Math.round(x) + dx},${Math.round(z) + dz}`);
      }
    }
  };

  if (layout === 'roadside' && near) {
    const alongStep = Math.max(2, Math.min(4, Math.round(radius / Math.max(1, count)) + 1));
    const perpBase = Math.max(3, near.road.width * 0.5 + 1.0 + halfExtent);
    for (let i = 0; i < count && added < count; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const alongOffset = Math.floor(i / 2) * alongStep + (rand() - 0.5) * 0.6;
      const candidate = (perp: number, along: number) => ({
        x: near.cx + near.tx * along + near.nx * perp * side,
        z: near.cz + near.tz * along + near.nz * perp * side,
      });
      let pos = candidate(perpBase + (rand() - 0.5) * 0.6, alongOffset);
      let ok = canPlaceAt(pos.x, pos.z);
      if (!ok) {
        for (const p of [perpBase - 0.6, perpBase + 0.7, perpBase + 1.4, perpBase - 1.1]) {
          pos = candidate(Math.max(2.5, p), alongOffset);
          if (canPlaceAt(pos.x, pos.z)) {
            ok = true;
            break;
          }
        }
      }
      if (!ok) {
        const snapped = snapToBuildable(pos.x, pos.z);
        if (!snapped) continue;
        pos = snapped;
      }
      const perpMin = Math.max(2.5, near.road.width * 0.5 + halfExtent);
      const dPerp = Math.abs((pos.x - near.cx) * near.nx + (pos.z - near.cz) * near.nz);
      if (dPerp < perpMin) {
        let fixed = false;
        for (const r of [perpMin + 0.4, perpMin + 1.0, perpMin + 1.8, perpMin + 2.6]) {
          for (const k of [0, 1, -1, 2, -2]) {
            const trial = candidate(r, alongOffset + k * 0.8);
            if (canPlaceAt(trial.x, trial.z)) {
              pos = trial;
              fixed = true;
              break;
            }
          }
          if (fixed) break;
        }
        if (!fixed) continue;
      }
      const key = `${Math.round(pos.x)},${Math.round(pos.z)}`;
      if (occupied.has(key)) continue;
      markOccupied(pos.x, pos.z);
      placed.push({
        id: `${stampBase}_${added}`,
        objectId: pl.objectId,
        x: Math.round(pos.x * 10) / 10,
        z: Math.round(pos.z * 10) / 10,
        rotY: Math.atan2(-side * near.nx, -side * near.nz),
        scale: typeof pl.scale === 'number' ? pl.scale : undefined,
      });
      added++;
    }
  } else {
    for (let i = 0; i < count && added < count; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * radius;
      let ox = pl.x + Math.cos(ang) * dist;
      let oz = pl.z + Math.sin(ang) * dist;
      if (!canPlaceAt(ox, oz)) {
        const snapped = snapToBuildable(ox, oz);
        if (!snapped) continue;
        ox = snapped.x;
        oz = snapped.z;
      }
      const key = `${Math.round(ox)},${Math.round(oz)}`;
      if (occupied.has(key)) continue;
      markOccupied(ox, oz);
      placed.push({
        id: `${stampBase}_${added}`,
        objectId: pl.objectId,
        x: Math.max(1, Math.min(159, Math.round(ox))),
        z: Math.max(1, Math.min(159, Math.round(oz))),
        rotY: isBuilding
          ? typeof pl.rotY === 'number'
            ? (pl.rotY * Math.PI) / 180
            : near
            ? Math.atan2(-(oz - near.cz), -(ox - near.cx))
            : 0
          : ((pl.rotY ?? 0) + Math.round(rand() * 360)) * (Math.PI / 180),
        scale: typeof pl.scale === 'number' ? pl.scale : undefined,
      });
      added++;
    }
  }

  // Flatten pad di sekitar objek baru.
  const heightOverrides = { ...(map.heightOverrides ?? {}) };
  for (const po of placed.slice(-Math.max(1, added))) {
    const wx = Math.round(po.x);
    const wz = Math.round(po.z);
    const padR2 = Math.pow(Math.min(8, Math.max(2.8, halfExtent + 1.5)), 2);
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        if (dx * dx + dz * dz > padR2) continue;
        const key = `${wx + dx},${wz + dz}`;
        if (heightOverrides[key] !== undefined) continue;
        const tile = sampleWorldTile(wx + dx, wz + dz);
        if (tile.waterInfo) continue;
        if (tile.roadInfo && !tile.roadInfo.isShoulder) continue;
        if (tile.height > 96 || !tile.walkable) heightOverrides[key] = 64;
      }
    }
  }

  return { map: { ...map, placedObjects: placed, heightOverrides }, added };
}

function mergeById<T extends { id: string }>(a: T[] = [], b: T[] = []): T[] {
  const map = new Map<string, T>();
  for (const x of a) map.set(x.id, x);
  for (const y of b) map.set(y.id, y);
  return Array.from(map.values());
}

/** Placements tidak punya `id` — gabungkan per (objectId + posisi). */
function mergePlacements(
  a: ScenarioPlacement[] = [],
  b: ScenarioPlacement[] = [],
): ScenarioPlacement[] {
  const key = (p: ScenarioPlacement) => `${p.objectId}@${Math.round(p.x)}_${Math.round(p.z)}`;
  const map = new Map<string, ScenarioPlacement>();
  for (const x of a) map.set(key(x), x);
  for (const y of b) map.set(key(y), y);
  return Array.from(map.values());
}

/**
 * Gabungkan skenario "patch" AI ke skenario yang sudah ada (editing, bukan
 * menulis ulang total). Entri dengan id yang sama di-override; yang baru
 * ditambahkan; entri lama yang tidak disentuh dipertahankan. Baris "world"
 * di-merge dangkal (ecosystem/seed/terrain/air). Hanya `replaceEngineContent:
 * true` yang benar-benar mengganti seluruh skenario.
 */
export function mergeScenarioIntoBase(
  base: ScenarioPack | null | undefined,
  patch: ScenarioPack,
): ScenarioPack {
  if (!base) return patch;
  return {
    ...base,
    ...patch,
    id: patch.id || base.id,
    zones: patch.zones ? mergeById(base.zones, patch.zones) : base.zones,
    npcs: patch.npcs ? mergeById(base.npcs, patch.npcs) : base.npcs,
    dialogues: patch.dialogues ? mergeById(base.dialogues, patch.dialogues) : base.dialogues,
    missions: patch.missions ? mergeById(base.missions, patch.missions) : base.missions,
    cutscenes: patch.cutscenes ? mergeById(base.cutscenes, patch.cutscenes) : base.cutscenes,
    placements: patch.placements ? mergePlacements(base.placements, patch.placements) : base.placements,
    roads: patch.roads ? mergeById(base.roads, patch.roads) : base.roads,
    world: patch.world ? { ...(base.world ?? {}), ...patch.world } : base.world,
    spawn: patch.spawn ?? base.spawn,
    squad: patch.squad ?? base.squad,
    recruitHub: patch.recruitHub ?? base.recruitHub,
    titleScreen: patch.titleScreen ?? base.titleScreen,
    music: patch.music ?? base.music,
    uiTheme: patch.uiTheme ?? base.uiTheme,
  };
}

/**
 * Daftarkan paket ke registri engine. Idempoten — aman dipanggil sekali di
 * bootstrap. Entri paket menang atas entri bawaan (engine tetap hidup tanpa
 * paket apa pun, jadi dev build tidak rusak).
 */
export function applyScenarioPack(pack: ScenarioPack | null | undefined): void {
  if (!pack) return;
  const check = validateScenarioPack(pack);
  if (!check.ok) {
    console.error('[Scenario] Paket tidak valid:', check.errors);
    // Tetap terapkan bagian yang valid supaya game tidak putih total.
  }
  for (const w of check.warnings) console.warn('[Scenario]', w);

  if (pack.replaceEngineContent !== false) {
    // Bersihkan cerita bawaan supaya proyek studio/campaign hanya memuat konten paket.
    FIXED_MISSIONS.length = 0;
    for (const key of Object.keys(DIALOGUE_TREES)) delete DIALOGUE_TREES[key];
    for (const key of Object.keys(CUTSCENES)) delete CUTSCENES[key];
    for (const key of Object.keys(MISSION_ZONES)) delete MISSION_ZONES[key];
  }

  for (const z of pack.zones ?? []) {
    MISSION_ZONES[z.id] = { labelId: z.labelId, labelEn: z.labelEn, x: z.x, z: z.z, radius: z.radius };
  }
  for (const m of pack.missions ?? []) {
    const idx = FIXED_MISSIONS.findIndex((x) => x.id === m.id);
    if (idx >= 0) FIXED_MISSIONS[idx] = m;
    else FIXED_MISSIONS.push(m);
  }
  for (const d of pack.dialogues ?? []) {
    DIALOGUE_TREES[d.id] = d;
  }
  for (const c of pack.cutscenes ?? []) {
    CUTSCENES[c.id] = c;
  }
  if (pack.replaceEngineContent !== false) {
    for (let i = WORLD_PROPS.length - 1; i >= 0; i--) {
      if (WORLD_PROPS[i].kind === 'npc') WORLD_PROPS.splice(i, 1);
    }
  }

  for (const n of pack.npcs ?? []) {
    const idx = WORLD_PROPS.findIndex((p) => p.id === n.id);
    const entry = {
      id: n.id,
      kind: 'npc' as const,
      x: n.x,
      z: n.z,
      biome: 'colony' as const,
      labelId: n.labelId,
      labelEn: n.labelEn,
      dialogueId: n.dialogueId,
    };
    if (idx >= 0) WORLD_PROPS[idx] = entry;
    else WORLD_PROPS.push(entry);
  }

  ACTIVE_SCENARIO = pack;
  if (pack.recruitHub) {
    setActiveRecruitHub(pack.recruitHub);
  }
  // Musik campaign: spesifikasi prosedural dari AI (fallback: tema Mars default).
  soundFX.setActiveMusicTheme(pack?.music ?? null);
  console.info(
    `[Scenario] Aktif: "${pack.id}" — ${pack.missions?.length ?? 0} misi, ` +
      `${pack.dialogues?.length ?? 0} dialog, ${pack.cutscenes?.length ?? 0} cutscene, ` +
      `${pack.npcs?.length ?? 0} NPC.`
  );
}

// =========================================================================
// WORLD AUTO-FIX — skenario bertema (memakai aset <themeId>_*) yang dunianya
// masih Mars diperbaiki otomatis: ecosystem → earth_temperate + koloni off.
// Dipanggil saat draft dimuat (studio & preview) dan saat apply dari chat.
// =========================================================================
export function fixWorldForThemedScenario(pack: ScenarioPack, themeIds: string[]): ScenarioPack {
  if (!themeIds || themeIds.length === 0) return pack;
  const prefixHit = (id?: string) => {
    if (!id) return false;
    for (const tid of themeIds) {
      if (tid && id.startsWith(`${tid}_`)) return true;
    }
    return false;
  };
  const themed =
    pack.npcs?.some((n) => prefixHit(n.objectId)) ||
    pack.missions?.some((m) => m.objectives?.some((o) => prefixHit(o.targetObjectId))) ||
    pack.cutscenes?.some((c) => c.steps.some((st) => st.kind === 'spawn' && prefixHit(st.objectId)));
  if (!themed) return pack; // bukan skenario bertema — biarkan (Primus sandbox)
  const world = pack.world ?? { ecosystem: 'earth_temperate' as PlanetEcosystemId, includeDefaultColony: false };
  if (world.ecosystem !== 'mars' && world.includeDefaultColony === false) return pack;
  console.info(
    `[Scenario] Skenario bertema dengan dunia Mars → ecosystem: earth_temperate, Koloni Primus off.`
  );
  return {
    ...pack,
    world: { ...world, ecosystem: 'earth_temperate', includeDefaultColony: false },
  };
}
// =========================================================================
// RETARGET SCENARIO → THEME PACK
// Skenario yang dibuat sebelum aset tema jadi (mode "recast" Mars) masih
// memakai id chr_/fau_ bawaan. Fungsi ini memetakan ulang SEMUA referensi
// objectId di skenario ke aset tema berdasarkan peran (hero/boss/musuh/NPC),
// sehingga "Aktifkan ke DB" langsung mengubah dunia.
// =========================================================================
import type { ThemePack } from './themePacks';

interface ThemeBuckets {
  hero: string[];
  boss: string[];
  enemy: string[];
  civ: string[];
  fauna: string[];
  props: string[];
}

function bucketThemeObjects(pack: ThemePack): ThemeBuckets {
  const b: ThemeBuckets = { hero: [], boss: [], enemy: [], civ: [], fauna: [], props: [] };
  for (const o of pack.objects) {
    const p = `${o.nameId ?? ''} ${o.nameEn ?? ''} ${o.descriptionId ?? ''} ${o.descriptionEn ?? ''}`.toLowerCase();
    if (o.category === 'character') {
      if (/(perwira|komandan|bos\b|officer|commander|kapten|sergean|voss)/.test(p)) b.boss.push(o.id);
      else if (/(hero|protagonis|utama|serdadu|arvn|pow|tahanan|kabur|penyelamat)/.test(p)) b.hero.push(o.id);
      else if (/(penduduk|warga|desa|bidan|penyembuh|informatir|pemandu|gerilya|villager|civilian|medic|dokter)/.test(p)) b.civ.push(o.id);
      else b.enemy.push(o.id);
    } else if (o.category === 'fauna') {
      b.fauna.push(o.id);
    } else if (o.category === 'building' || o.category === 'flora' || o.category === 'rock') {
      b.props.push(o.id);
    }
  }
  return b;
}

const pick = (list: string[], i: number): string | undefined =>
  list.length > 0 ? list[((i % list.length) + list.length) % list.length] : undefined;

/** Remap id bawaan (chr_/fau_) → id tema; id tema & item gameplay dibiarkan. */
function remapObjectId(id: string | undefined, b: ThemeBuckets, themeId: string, roleIdx: number): string | undefined {
  if (!id) return id;
  if (id.startsWith(`${themeId}_`)) return id; // sudah bertema
  if (id.startsWith('itm_') || id.startsWith('wpn_')) return id; // item gameplay fungsional
  if (id.startsWith('fau_')) return pick(b.fauna, roleIdx) ?? id;
  if (id.startsWith('chr_')) {
    // NPC → civ dulu (fallback hero → enemy); tanpa konteks label, pakai civ.
    return pick(b.civ, roleIdx) ?? pick(b.hero, 0) ?? pick(b.enemy, roleIdx) ?? id;
  }
  return id;
}

export function retargetScenarioToTheme(pack: ScenarioPack, theme: ThemePack): ScenarioPack {
  const b = bucketThemeObjects(theme);
  const themed =
    b.hero.length + b.boss.length + b.enemy.length + b.civ.length + b.fauna.length > 0;
  if (!themed) return pack; // tema tanpa karakter/fauna — tidak ada yang diretarget

  const mapNpcId = (id: string | undefined, labelId: string, labelEn: string, idx: number): string | undefined => {
    if (!id) return id;
    if (id.startsWith(`${theme.id}_`)) return id;
    if (id.startsWith('itm_') || id.startsWith('wpn_')) return id;
    const label = `${labelId} ${labelEn}`.toLowerCase();
    if (id.startsWith('chr_')) {
      if (/(perwira|komandan|bos|officer|commander|kapten|penjaga|guard|voss)/.test(label)) {
        return pick(b.boss, idx) ?? pick(b.enemy, idx) ?? id;
      }
      if (/(penduduk|warga|desa|bidan|penyembuh|informatir|pemandu|gerilya|villager|ellis|dokter|medic)/.test(label)) {
        return pick(b.civ, idx) ?? pick(b.hero, 0) ?? pick(b.enemy, idx) ?? id;
      }
      // Tanpa petunjuk label: kontak NPC → civ; sisanya enemy
      return pick(b.civ, idx) ?? pick(b.enemy, idx) ?? id;
    }
    if (id.startsWith('fau_')) return pick(b.fauna, idx) ?? id;
    return id;
  };

  let civCounter = 0;
  let enemyCounter = 0;

  const npcs = pack.npcs?.map((n, idx) => {
    const next = mapNpcId(n.objectId, n.labelId ?? '', n.labelEn ?? '', idx);
    if (next !== n.objectId) civCounter += 1;
    return next !== undefined && next !== n.objectId ? { ...n, objectId: next } : n;
  });

  const missions = pack.missions?.map((m, midx) => {
    let changed = false;
    const objectives = m.objectives?.map((obj, oidx) => {
      const tid = obj.targetObjectId;
      if (!tid) return obj;
      if (tid.startsWith(`${theme.id}_`) || tid.startsWith('itm_')) return obj;
      let next = tid;
      if (obj.kind === 'defeat_boss' && tid.startsWith('chr_')) {
        next = pick(b.boss, midx) ?? pick(b.enemy, midx) ?? tid;
      } else if (obj.kind === 'defeat_pack' && tid.startsWith('chr_')) {
        next = pick(b.enemy, enemyCounter++) ?? tid;
      } else if (tid.startsWith('fau_')) {
        next = pick(b.fauna, midx) ?? tid;
      } else if (tid.startsWith('chr_')) {
        next = pick(b.enemy, enemyCounter++) ?? tid;
      }
      if (next !== tid) { changed = true; return { ...obj, targetObjectId: next }; }
      return obj;
    });
    return changed ? { ...m, objectives } : m;
  });

  const cutscenes = pack.cutscenes?.map((cs) => {
    let changed = false;
    const steps = cs.steps.map((st) => {
      if (st.kind === 'spawn' && st.objectId) {
        const oid = st.objectId;
        if (oid.startsWith(`${theme.id}_`) || oid.startsWith('itm_')) return st;
        if (oid.startsWith('fau_')) {
          const next = pick(b.fauna, civCounter++) ?? oid;
          if (next !== oid) { changed = true; return { ...st, objectId: next }; }
        } else if (oid.startsWith('chr_')) {
          // spawn pertama chr_ dianggap protagonis → hero; sisanya civ
          const next = pick(b.hero, 0) ?? pick(b.civ, civCounter++) ?? pick(b.enemy, 0) ?? oid;
          if (next !== oid) { changed = true; civCounter += 1; return { ...st, objectId: next }; }
        }
      }
      return st;
    });
    return changed ? { ...cs, steps } : cs;
  });

  const changed = npcs !== pack.npcs || missions !== pack.missions || cutscenes !== pack.cutscenes;

  // DUNIA non-Mars: tema non-Mars aktif tapi dunia masih Mars → alihkan ke
  // ecosystem terdekat dan buang Koloni Primus supaya tidak "balik ke Primus".
  let world = pack.world;
  if (world) {
    let wNext = world;
    if (world.ecosystem === 'mars') wNext = { ...wNext, ecosystem: 'earth_temperate' as PlanetEcosystemId };
    if (wNext.includeDefaultColony !== false) wNext = { ...wNext, includeDefaultColony: false };
    if (wNext !== world) {
      world = wNext;
      console.info('[Scenario] World non-Mars: ecosystem →', wNext.ecosystem, ', Koloni Primus dimatikan.');
    }
  }

  if (!changed && world === pack.world) return pack;
  console.info(`[Scenario] Retarget ke tema "${theme.id}": NPC/misi/cutscene memakai aset tema.`);
  return { ...pack, npcs, missions, cutscenes, world };
}
