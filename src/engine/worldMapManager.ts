import { buildDefaultBehaviorPlan, PlacedLivingActor } from './livingActorSchema';
import {
  getPlanetEcosystem,
  PlanetEcosystemId,
  TerrainPresetId,
  WaterBody,
  WaterPresetId,
  WeatherType,
} from './planetEcosystems';
import {
  cloneWorldMap,
  CURRENT_MAP_VERSION,
  PlacedWorldObject,
  RoadPath,
  WorldMapData,
} from './roadNetwork';
import { setActiveWorldMap, setActiveMapEdits, sampleWorldTile } from './openWorld';
import { getAllV4Assets } from './v4AssetStore';

export interface NewMapGeneratorOptions {
  name: string;
  ecosystem: PlanetEcosystemId;
  seed: number;
  terrainPreset: TerrainPresetId;
  waterPreset: WaterPresetId;
  weather: WeatherType;
  includeStarterBase: boolean;
  includeStarterActors: boolean;
  /** Kontras elevasi (1 = normal; <1 lebih datar, >1 lebih kontras). */
  terrainRelief?: number;
}

function seededRand(seed: number): () => number {
  let s = (Math.floor(seed) ^ 0x6d2b79f5) >>> 0;
  return () => {
    s = Math.imul(s ^ (s >>> 15), s | 1) >>> 0;
    s ^= s + Math.imul(s ^ (s >>> 7), s | 61);
    return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Normalizes any legacy or fresh WorldMapData so multi-map metadata is always valid.
 */
export function normalizeWorldMapData(raw: WorldMapData): WorldMapData {
  const cloned = cloneWorldMap(raw);
  if (!cloned.id) cloned.id = 'map_default';
  if (!cloned.ecosystem) cloned.ecosystem = 'earth_temperate';
  if (cloned.seed === undefined) cloned.seed = 0;
  if (!cloned.terrainPreset) cloned.terrainPreset = 'balanced';
  if (cloned.includeDefaultColony === undefined) {
    cloned.includeDefaultColony = false;
  }
  if (!cloned.weather) cloned.weather = 'clear';
  if (!cloned.waterBodies) cloned.waterBodies = [];
  if (!cloned.spawnPoint) cloned.spawnPoint = { x: 0, z: 0 };
  return cloned;
}

/**
 * Procedural Multi-Planet World Generator:
 * Generates a fresh playable planetary map with custom terrain seed, winding rivers,
 * scenic lakes & ponds, optional ocean sea level, and optional starter placements using ONLY project V4 assets.
 */
/**
 * Pilih titik spawn terbaik: area datar/walkable terdekat dari pusat peta
 * (10,10) dengan medan alami — TANPA memaksa/membuat lubang buatan.
 */
function pickGoodSpawnLocation(map: WorldMapData): { x: number; z: number } {
  const cx = 10;
  const cz = 10;
  setActiveWorldMap(map);
  setActiveMapEdits(map);
  let best: { x: number; z: number } | null = null;
  for (let r = 0; r <= 40 && !best; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = cx + dx;
        const z = cz + dz;
        if (x < 2 || z < 2 || x > 158 || z > 158) continue;
        const t = sampleWorldTile(x, z);
        if (t.waterInfo || !t.walkable) continue;
        if (t.height < 48 || t.height > 128) continue;
        // Lokasi rata: rentang tinggi di 8 tetangga kecil.
        let minH = 255;
        let maxH = 0;
        for (let nz = -1; nz <= 1; nz++) {
          for (let nx = -1; nx <= 1; nx++) {
            const nt = sampleWorldTile(x + nx, z + nz);
            if (nt.waterInfo) continue;
            minH = Math.min(minH, nt.height);
            maxH = Math.max(maxH, nt.height);
          }
        }
        if (maxH - minH <= 40) {
          best = { x, z };
          break;
        }
      }
      if (best) break;
    }
  }
  return best ?? { x: cx, z: cz };
}

export function generateNewPlanetMap(opts: NewMapGeneratorOptions): WorldMapData {
  const eco = getPlanetEcosystem(opts.ecosystem);
  const rand = seededRand(opts.seed || 1337);
  const mapId = `map_${opts.ecosystem}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

  const waterBodies: WaterBody[] = [];
  let seaLevel: number | null = null;

  if (opts.waterPreset === 'ocean_islands') {
    seaLevel = opts.ecosystem === 'earth_archipelago' ? 67 : 57;
    // Also add 1 scenic coastal lagoon & inland river feeding into the sea!
    waterBodies.push({
      id: `wb_river_${Math.floor(rand() * 9999)}`,
      name: opts.ecosystem === 'volcanic_io' ? 'Sungai Magma Utama' : 'Sungai Muara',
      kind: 'river',
      width: 4,
      flowSpeed: 1.45,
      surfaceStep: seaLevel,
      points: [
        { x: -34, z: -24 },
        { x: -12, z: -14 },
        { x: 4, z: -8 },
        { x: 24, z: -12 },
        { x: 46, z: -4 },
      ],
    });
  } else if (opts.waterPreset === 'river_lake') {
    seaLevel = opts.terrainPreset === 'archipelago' ? 50 : null;
    // Primary winding river passing close enough to spawn (~12-16 tiles north/east) to admire immediately!
    const zBase = -11 - Math.round(rand() * 4);
    waterBodies.push({
      id: `wb_river_main`,
      name: opts.ecosystem === 'volcanic_io' ? 'Aliran Lava Lembah' : 'Sungai Utama',
      kind: 'river',
      width: 4.5,
      flowSpeed: opts.ecosystem === 'volcanic_io' ? 0.85 : 1.65,
      surfaceStep: 54,
      points: [
        { x: -64, z: zBase + Math.round((rand() - 0.5) * 14) },
        { x: -34, z: zBase - 5 + Math.round(rand() * 6) },
        { x: -8, z: zBase + 3 },
        { x: 18, z: zBase - 4 },
        { x: 42, z: zBase + 7 },
        { x: 68, z: zBase + 2 },
      ],
    });
    // Scenic Lake connected near the east/south side
    waterBodies.push({
      id: `wb_lake_main`,
      name: opts.ecosystem === 'volcanic_io' ? 'Danau Kaldera' : 'Danau Kristal',
      kind: 'lake',
      x: 28 + Math.round(rand() * 6),
      z: 18 + Math.round(rand() * 6),
      radiusX: 11,
      radiusZ: 8.5,
      surfaceStep: 54,
    });
    // Cozy Pond near western flank
    waterBodies.push({
      id: `wb_pond_west`,
      name: opts.ecosystem === 'volcanic_io' ? 'Kolam Magma' : 'Kolam Oasis',
      kind: 'pond',
      x: -10 - Math.round(rand() * 4),
      z: 16 + Math.round(rand() * 4),
      radiusX: 5.5,
      radiusZ: 4.5,
      surfaceStep: 54,
    });
  } else if (opts.waterPreset === 'ponds') {
    seaLevel = null;
    waterBodies.push(
      {
        id: 'wb_pond_1',
        name: opts.ecosystem === 'volcanic_io' ? 'Kawah Lava Kecil' : 'Kolam Tenang',
        kind: 'pond',
        x: 22,
        z: 10,
        radiusX: 5.5,
        radiusZ: 4.5,
        surfaceStep: 54,
      },
      {
        id: 'wb_pond_2',
        name: opts.ecosystem === 'volcanic_io' ? 'Lubang Magma Selatan' : 'Danau Kecil Selatan',
        kind: 'lake',
        x: 4,
        z: 28,
        radiusX: 8.5,
        radiusZ: 6.5,
        surfaceStep: 54,
      }
    );
  }

  // Starter roads & project-only structures (never inject hardcoded built-in models!)
  const roads: RoadPath[] = [];
  const placedObjects: PlacedWorldObject[] = [];
  const livingActors: PlacedLivingActor[] = [];
  const projectAssets = getAllV4Assets();

  if (opts.includeStarterBase) {
    roads.push({
      id: `road_starter_${Date.now().toString(36)}`,
      name: 'Jalur Utama',
      roadType: opts.ecosystem === 'earth_temperate' || opts.ecosystem === 'earth_archipelago'
        ? 'village_dirt'
        : 'frontier_dirt',
      points: [
        { x: 2, z: 10 },
        { x: 10, z: 10 },
        { x: 20, z: 10 },
      ],
      width: 2,
      hasPowerPoles: false,
      poleSpacing: 9,
      hasCatenaryWires: false,
      hasSidePipes: false,
      hasStreetLights: false,
      hasGuardRails: false,
      utilitySide: 'left',
    });

    const projectBuildings = projectAssets.filter((a) => a.category === 'building');
    const projectVehicles = projectAssets.filter((a) => a.category === 'vehicle');
    if (projectBuildings[0]) {
      placedObjects.push({ id: 'starter_bldg_0', objectId: projectBuildings[0].id, x: 7, z: 5, rotY: 0 });
    }
    if (projectBuildings[1]) {
      placedObjects.push({ id: 'starter_bldg_1', objectId: projectBuildings[1].id, x: 14, z: 5, rotY: 0 });
    }
    if (projectVehicles[0]) {
      placedObjects.push({ id: 'starter_veh_0', objectId: projectVehicles[0].id, x: 15, z: 14, rotY: Math.PI / 2 });
    }
  }

  if (opts.includeStarterActors) {
    const projectChars = projectAssets.filter((a) => a.category === 'character');
    const projectCreatures = projectAssets.filter((a) => a.category === 'creature');
    if (projectChars[0]) {
      livingActors.push({
        id: `act_npc_${Date.now().toString(36)}`,
        objectId: projectChars[0].id,
        name: projectChars[0].name,
        x: 11,
        z: 13,
        rotY: 0,
        rolePrompt: 'patroli mondar-mandir menjaga area',
        plan: buildDefaultBehaviorPlan(11, 13, 'biped', 'Patroli menjaga area.'),
        aiGenerated: false,
      });
    }
    if (projectCreatures[0]) {
      livingActors.push({
        id: `act_creature_${Date.now().toString(36)}`,
        objectId: projectCreatures[0].id,
        name: projectCreatures[0].name,
        x: 18,
        z: 14,
        rotY: 0,
        rolePrompt: 'berkeliaran alami di sekitar habitat',
        plan: buildDefaultBehaviorPlan(
          18,
          14,
          (() => {
            const rk = projectCreatures[0].rigKind;
            if (rk === 'floating_orb' || rk === 'vehicle_hover') return 'bird_flying';
            if (rk === 'mech') return 'biped';
            if (rk === 'vehicle_wheeled') return 'quadruped';
            return rk;
          })(),
          'Berkeliaran alami di sekitar habitat.'
        ),
        aiGenerated: false,
      });
    }
  }

  const map: WorldMapData = {
    id: mapId,
    version: CURRENT_MAP_VERSION,
    name: opts.name.trim() || `${eco.nameId} #${opts.seed % 1000}`,
    updatedAt: Date.now(),
    ecosystem: opts.ecosystem,
    seed: opts.seed,
    terrainPreset: opts.terrainPreset,
    terrainRelief: opts.terrainRelief ?? 1,
    includeDefaultColony: false,
    seaLevel,
    waterBodies,
    weather: opts.weather,
    spawnPoint: { x: 10, z: 10 },
    roads,
    caves: [],
    heightOverrides: {},
    placedObjects,
    livingActors,
    scatterProps: {},
  };

  // Spawn otomatis di area datar/walkable — tanpa modifikasi medan.
  map.spawnPoint = pickGoodSpawnLocation(map);
  return map;
}
