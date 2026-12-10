import * as THREE from 'three';
import {
  CompiledCustomCave,
  CustomCavePlacement,
  WORLD_SURFACE_BASE_H,
  compileCustomCave,
  getCaveRimHeight,
  grayToFloorOffset,
} from './caveBlueprint';
import {
  DEFAULT_WORLD_MAP,
  PlacedWorldObject,
  RoadSpatialIndex,
  RoadTileInfo,
  RoadType,
  WorldMapData,
} from './roadNetwork';
import {
  ChunkPolyAccumulator,
  PolyMeshBuilder,
  appendPolyBucketToChunk,
  createChunkPolyAccumulator,
  finalizeChunkPolyAccumulator,
  shadeHex,
} from './gouraudPolyEngine';
import { createMicroVoxelRig, hasProjectAsset, type MicroVoxelRig } from './voxelObjectCatalog';
import { getPlanetEcosystem, PlanetEcosystemDef, TerrainPresetId } from './planetEcosystems';
import { WaterSpatialIndex, WaterTileInfo, pointToSegInfo } from './waterSystem';

export type BiomeId = 'colony' | 'dunes' | 'cave';
export type VoxelMaterialKind =
  | 'colonyFloor'
  | 'colonyWall'
  | 'roadConcrete'
  | 'roadMineTrack'
  | 'sand'
  | 'sandPath'
  | 'shore'
  | 'rock'
  | 'caveStone'
  | 'crystal'
  | 'flora';

export const CHUNK_SIZE = 16;
export const CHUNK_VIEW_RADIUS = 2; // 5x5 chunks = 80x80 tiles streamed infinitely around player
// Skala elevasi 0..255 (seperti grayscale): tiap level = 0,0088 m, sehingga
// tinggi dunia maks (~2,24 m) setara desain lama 8 × 0,28 m, tapi dengan
// resolusi 32× lebih halus → lereng mulus, karakter tidak tersendat/tenggelam.
export const STEP_H = 0.0088;

export function getGroundWorldY(heightStep: number): number {
  return heightStep * STEP_H;
}

export interface InteractiveProp {
  id: string;
  kind:
    | 'recharge_pad'
    | 'workbench'
    | 'scrap_pile'
    | 'crystal_node'
    | 'controller_terminal'
    | 'npc';
  x: number;
  z: number;
  biome: BiomeId;
  labelId: string;
  labelEn: string;
  /** Untuk kind 'npc': id pohon dialog di src/data/dialogues.ts. */
  dialogueId?: string;
}

export type PropObjectId = string;

export interface TileSample {
  height: number;
  material: VoxelMaterialKind;
  biome: BiomeId;
  walkable: boolean;
  propId: PropObjectId;
  roadInfo?: RoadTileInfo;
  waterInfo?: WaterTileInfo;
}

export interface CaveSite {
  id: string;
  cx: number;
  cz: number;
  radius: number;
  entryX: number;
  entryZ: number;
  dirX: number;
  dirZ: number;
  labelId: string;
  labelEn: string;
}

let activeCaveIdState: string | null = null;
let compiledCustomCaves: CompiledCustomCave[] = [];
let activeHeightOverrides: Record<string, number> = {};
let activeScatterProps: Record<string, PropObjectId> = {};
let activePlacedObjects: PlacedWorldObject[] = [];

export function getActiveCaveId(): string | null {
  return activeCaveIdState;
}

export function setActiveCaveId(caveId: string | null): void {
  activeCaveIdState = caveId;
}

export function setActiveCustomCaves(caves: CustomCavePlacement[] | undefined): void {
  compiledCustomCaves = (caves ?? []).map((c) => compileCustomCave(c));
}

export function setActiveMapEdits(data: WorldMapData): void {
  activeHeightOverrides = data.heightOverrides ?? {};
  activeScatterProps = (data.scatterProps ?? {}) as Record<string, PropObjectId>;
  activePlacedObjects = data.placedObjects ?? [];
  compiledCustomCaves = (data.caves ?? []).map((c) => compileCustomCave(c));
}

export function getCompiledCustomCaves(): CompiledCustomCave[] {
  return compiledCustomCaves;
}

export interface UnifiedCavePortal {
  id: string;
  wx: number;
  wz: number;
  dirX: number;
  dirZ: number;
}

export interface UnifiedCaveDescriptor {
  id: string;
  labelId: string;
  labelEn: string;
  cx: number;
  cz: number;
  radius: number;
  isCustom: boolean;
  portals: UnifiedCavePortal[];
}

export function getAllCaveDescriptors(): UnifiedCaveDescriptor[] {
  return compiledCustomCaves.map((cc) => ({
    id: cc.placement.id,
    labelId: cc.placement.name,
    labelEn: cc.placement.name,
    cx: cc.placement.originX,
    cz: cc.placement.originZ,
    radius: cc.approxRadius,
    isCustom: true,
    portals: cc.worldPortals,
  }));
}

export function getActiveCaveSite(): CaveSite | null {
  return null;
}

export function isPointInsideClosedCave(_wx: number, _wz: number): boolean {
  return false;
}

export interface ColonyBuildingPlacement {
  objectId: string;
  x: number;
  z: number;
  rotY: number;
  halfW: number;
  halfD: number;
  moundRadius?: number;
}

export const MISSION_BOARD_OBJECT_ID = '';
export const BANK_OBJECT_ID = '';

// Active Road, Water, Ecosystem & Seed Spatial Indices updated whenever the user switches/edits maps
let activeRoadIndex = new RoadSpatialIndex(DEFAULT_WORLD_MAP);
let activeWaterIndex = new WaterSpatialIndex(DEFAULT_WORLD_MAP, STEP_H);
let activeEcosystem: PlanetEcosystemDef = getPlanetEcosystem(DEFAULT_WORLD_MAP.ecosystem);
let activeSeedOffsetX = 0;
let activeSeedOffsetZ = 0;
let activeTerrainPreset: TerrainPresetId = DEFAULT_WORLD_MAP.terrainPreset ?? 'balanced';
let activeSpawnPoint = { x: 0, z: 0 };
let activeReliefScale = 1;

export function getActiveEcosystem(): PlanetEcosystemDef {
  return activeEcosystem;
}

export function getActiveWaterIndex(): WaterSpatialIndex {
  return activeWaterIndex;
}

export function isDefaultColonyEnabled(): boolean {
  return false;
}

export function setActiveWorldMap(mapData: WorldMapData): void {
  activeRoadIndex.rebuild(mapData);
  activeWaterIndex.rebuild(mapData, STEP_H);
  activeEcosystem = getPlanetEcosystem(mapData.ecosystem);
  const seed = mapData.seed ?? 0;
  activeSeedOffsetX = seed === 0 ? 0 : Math.sin(seed * 12.9898) * 1400;
  activeSeedOffsetZ = seed === 0 ? 0 : Math.cos(seed * 78.233) * 1400;
  activeTerrainPreset = mapData.terrainPreset ?? 'balanced';
  activeSpawnPoint = mapData.spawnPoint ? { ...mapData.spawnPoint } : { x: 0, z: 0 };
  activeReliefScale = mapData.terrainRelief ?? 1;
}

export function getRoadTileAt(wx: number, wz: number): RoadTileInfo | undefined {
  return activeRoadIndex.getTile(wx, wz);
}

// All static Mars colony buildings, mines, and props have been removed.
// World entities come exclusively from the active project's worldMap & assetsV4.
export const COLONY_BUILDINGS: ColonyBuildingPlacement[] = [];
export const CAVE_SITES: CaveSite[] = [];
export const OUTPOST_SPAWN = { x: 0, z: 0 };
export const BIOME_SPAWNS: Record<BiomeId, { x: number; z: number }> = {
  colony: { x: 0, z: 0 },
  dunes: { x: 0, z: 0 },
  cave: { x: 0, z: 0 },
};
export const WORLD_PROPS: InteractiveProp[] = [];

// Pre-built low-poly angular rock pebble geometry for chunk merging
const PEBBLE_POLY_DATA = (() => {
  const b = new PolyMeshBuilder();
  b.addEllipsoid(0, 0.35, 0, 0.55, 0.42, 0.48, 0xffffff, 0xd4d4d8, 0x71717a, {
    radialSegs: 5,
    heightRings: 2,
    jitter: 0.22,
    jitterSeed: 13,
  });
  return b.buildBuffers().solid!;
})();

function hash2D(x: number, z: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

// Multi-scale macro Mars canyon & dune terrain noise
function macroFbm(x: number, z: number): number {
  return (
    smoothNoise(x * 0.024, z * 0.024) * 0.52 +
    smoothNoise(x * 0.062, z * 0.062) * 0.32 +
    smoothNoise(x * 0.145, z * 0.145) * 0.16
  );
}

function roadTypeToMaterial(rt: RoadType): VoxelMaterialKind {
  if (rt === 'colony_walkway') return 'colonyFloor';
  if (rt === 'concrete_highway') return 'roadConcrete';
  if (rt === 'mine_track') return 'roadMineTrack';
  if (rt === 'village_dirt') return 'sandPath';
  return 'sandPath';
}

export function sampleWorldTile(wx: number, wz: number): TileSample {
  const roadInfo = activeRoadIndex.getTile(wx, wz);

  // 2A. User-Painted Custom Grayscale Caves (0-255 Depth Map + Interior Pillars + Yellow Portals!)
  for (const cc of compiledCustomCaves) {
    const p = cc.placement;
    const gs = p.gridSize;
    const lx = wx - p.originX + cc.half;
    const lz = wz - p.originZ + cc.half;
    if (lx < -3 || lz < -3 || lx >= gs + 3 || lz >= gs + 3) continue;

    const inGrid = lx >= 0 && lz >= 0 && lx < gs && lz < gs;
    const idx = inGrid ? lz * gs + lx : -1;
    const kind = inGrid ? cc.cellKind[idx] : 0; // 0 = exterior, 1 = painted cave, 2 = pillar
    const distCave = inGrid ? cc.distToCave[idx] : 9;
    const gray = inGrid ? (p.cells[idx] ?? 255) : 255;

    // Check proximity to any yellow enter/exit portal
    let bestPortal: { along: number; perp: number } | null = null;
    for (const wp of cc.worldPortals) {
      const along = (wx - wp.wx) * wp.dirX + (wz - wp.wz) * wp.dirZ;
      const perp = Math.abs((wx - wp.wx) * -wp.dirZ + (wz - wp.wz) * wp.dirX);
      if (along >= -4.2 && along <= 5.2 && perp <= 3.0) {
        if (!bestPortal || perp < bestPortal.perp) {
          bestPortal = { along, perp };
        }
      }
    }

    if (kind === 0 && distCave > 4 && !bestPortal) continue;

    const isRevealed = activeCaveIdState === p.id;
    const rimH = getCaveRimHeight(cc.minGray); // Surrounding ground rises cleanly ABOVE sunken cave floor!

    if (!isRevealed) {
      // --- SURFACE MODE: Walkable Mars desert plateau/hill hides cave interior; yellow portals open downward ---
      if (bestPortal) {
        const { along, perp } = bestPortal;
        if (along < -0.5 && perp <= 2.1) {
          return { height: WORLD_SURFACE_BASE_H, material: 'sandPath', biome: 'dunes', walkable: true, propId: 'none' };
        }
        if (along >= -0.5 && along <= 2.6 && perp <= 1.65) {
          const mouthH = along < 0.75 ? WORLD_SURFACE_BASE_H - 32 : WORLD_SURFACE_BASE_H - 64;
          return { height: mouthH, material: 'caveStone', biome: 'dunes', walkable: true, propId: 'none' };
        }
        if (along >= -0.5 && along <= 3.2 && perp > 1.65 && perp <= 2.9) {
          return { height: rimH + 32, material: 'rock', biome: 'dunes', walkable: false, propId: 'none' };
        }
      }

      if (kind === 1 || kind === 2) {
        // Walkable terrain roof above the painted cave & its hidden pillars
        const nVal = smoothNoise(wx * 0.14 + 9, wz * 0.14 - 13);
        const roofH = rimH + (nVal > 0.62 ? 32 : 0);
        const roofMat: VoxelMaterialKind = roofH >= 160 ? 'rock' : nVal < 0.35 ? 'sandPath' : 'sand';
        return { height: roofH, material: roofMat, biome: 'dunes', walkable: true, propId: 'none' };
      }

      // Gentle walkable embankment sloping from desert roof back to normal Mars surface
      if (distCave <= 3) {
        const slopeH = Math.max(WORLD_SURFACE_BASE_H, rimH - Math.max(0, distCave - 1));
        return {
          height: slopeH,
          material: slopeH > WORLD_SURFACE_BASE_H ? 'sand' : 'sandPath',
          biome: 'dunes',
          walkable: true,
          propId: 'none',
        };
      }
      continue;
    }

    // --- INSIDE CUSTOM CAVE MODE: Roof hidden! Sunken cave floor is LOWER than surrounding outside ground! ---
    // 1) Yellow Portal descending/ascending ramp connecting exterior ground (WORLD_SURFACE_BASE_H) <-> sunken floor
    if (bestPortal && bestPortal.perp <= 1.75) {
      const { along } = bestPortal;
      if (along < -0.8) {
        return {
          height: WORLD_SURFACE_BASE_H,
          material: 'sandPath',
          biome: 'dunes',
          walkable: true,
          propId: 'none',
        };
      }
      if (along >= -0.8 && along <= 3.6) {
        const targetFloorH = kind === 1 ? WORLD_SURFACE_BASE_H + grayToFloorOffset(gray) : WORLD_SURFACE_BASE_H + grayToFloorOffset(cc.minGray);
        const t = THREE.MathUtils.clamp((along + 0.8) / 4.2, 0, 1);
        const rampH = Math.round(WORLD_SURFACE_BASE_H + (targetFloorH - WORLD_SURFACE_BASE_H) * t);
        return {
          height: rampH,
          material: 'caveStone',
          biome: 'cave',
          walkable: true,
          propId: 'none',
        };
      }
    }

    // 2) Painted Cave Floor (grayscale 0-254 -> 128 = outside ground level, <128 = sunken deeper underground!)
    if (kind === 1) {
      const floorH = WORLD_SURFACE_BASE_H + grayToFloorOffset(gray);
      return { height: floorH, material: 'caveStone', biome: 'cave', walkable: true, propId: 'none' };
    }

    // 3) Unpainted White (255) Island INSIDE Painted Cave => Natural Rock Pillar ("Tiang Gua")!
    if (kind === 2) {
      return {
        height: rimH,
        material: 'caveStone',
        biome: 'cave',
        walkable: false,
        propId: 'none',
      };
    }

    // 4) Exterior Rim Surrounding the Cutaway Cave: Rises UP above the sunken cave floor to meet outside desert!
    if (distCave === 1) {
      return {
        height: rimH,
        material: 'caveStone',
        biome: 'cave',
        walkable: false,
        propId: 'none',
      };
    }
    if (distCave <= 4) {
      const blendH = Math.max(WORLD_SURFACE_BASE_H, rimH - Math.max(0, distCave - 2));
      return {
        height: blendH,
        material: blendH > WORLD_SURFACE_BASE_H ? 'sand' : 'sandPath',
        biome: 'dunes',
        walkable: true,
        propId: 'none',
      };
    }
  }

  // 3. Road Corridors across the World
  if (roadInfo && !roadInfo.isShoulder) {
    return {
      height: 64,
      material: roadTypeToMaterial(roadInfo.roadType),
      biome: 'dunes',
      walkable: true,
      propId: 'none',
      roadInfo,
    };
  }

  // 4. Vast Procedural Multi-Planet Terrain (seeded canyons, plains, islands, highlands, or flat sandbox)
  const sx = wx + 120 + activeSeedOffsetX;
  const sz = wz + 120 + activeSeedOffsetZ;
  const n = macroFbm(sx, sz);
  const ridge = Math.abs(smoothNoise((wx + activeSeedOffsetX) * 0.032 - 40, (wz + activeSeedOffsetZ) * 0.032 + 25) - 0.5) * 2;
  const canyonBoost = ridge > 0.56 ? (ridge - 0.56) * 0.65 : 0;
  let elev = n + canyonBoost;
  // Slider relief: perbesar/perkecil kontras elevasi relatif ke 0.5.
  if (activeReliefScale !== 1) {
    elev = 0.5 + (elev - 0.5) * activeReliefScale;
  }
  const detail = hash2D(wx, wz);

  if (activeTerrainPreset === 'archipelago') {
    elev = elev - 0.14;
  } else if (activeTerrainPreset === 'highlands') {
    elev = elev + 0.13;
  } else if (activeTerrainPreset === 'river_valley') {
    elev = 0.26 + elev * 0.68;
  }

  let naturalHeight = 64;
  let naturalMat: VoxelMaterialKind = n < 0.31 ? 'sandPath' : 'sand';
  let naturalWalkable = true;

  // Pemetaan elevasi lebih agresif (beragam, kontras) — bukan hanya 64..96.
  if (activeTerrainPreset === 'flat_sandbox') {
    naturalHeight = 64;
    naturalMat = detail < 0.25 ? 'sandPath' : 'sand';
    naturalWalkable = true;
  } else if (elev > 0.9) {
    naturalHeight = 255;
    naturalMat = 'rock';
    naturalWalkable = false;
  } else if (elev > 0.76) {
    naturalHeight = 224;
    naturalMat = 'rock';
    naturalWalkable = false;
  } else if (elev > 0.64) {
    naturalHeight = 192;
    naturalMat = 'rock';
    naturalWalkable = true;
  } else if (elev > 0.52) {
    naturalHeight = 160;
    naturalMat = 'sand';
    naturalWalkable = true;
  } else if (elev > 0.4) {
    naturalHeight = 128;
    naturalMat = 'sand';
    naturalWalkable = true;
  } else if (elev > 0.3) {
    naturalHeight = 96;
    naturalMat = 'sand';
    naturalWalkable = true;
  } else if (activeTerrainPreset === 'archipelago' && elev < 0.26) {
    naturalHeight = elev < 0.16 ? 0 : 32;
    naturalMat = 'shore';
    naturalWalkable = true;
  } else if (activeWaterIndex.seaLevelStep !== null && elev < 0.29) {
    naturalHeight = elev < 0.19 ? 0 : 32;
    naturalMat = 'shore';
    naturalWalkable = true;
  } else {
    naturalHeight = 64;
  }

  // Micro-relief halus: variasi per-tile (±8 level) agar lereng tidak monoton.
  if (naturalMat !== 'shore' && naturalMat !== 'rock') {
    naturalHeight = Math.round(
      Math.max(48, Math.min(255, naturalHeight + (hash2D(wx * 17, wz * 23) - 0.5) * 16)),
    );
  }

  // CATATAN: tidak ada lagi pad paksa di spawn — spawn dipilih otomatis oleh
  // generateNewPlanetMap pada area yang sudah datar/walkable, sehingga medan
  // alami tetap utuh (tanpa lubang/cekungan buatan).

  // Road shoulder smoothly grades cliffs down to step 64..96 so roads carve cleanly through mesas!
  if (roadInfo?.isShoulder) {
    const gradedH = Math.min(naturalHeight, 96);
    return {
      height: gradedH,
      material: gradedH >= 96 ? 'sand' : 'sandPath',
      biome: 'dunes',
      walkable: true,
      propId: 'none',
      roadInfo,
    };
  }

  const tileKey = `${wx},${wz}`;
  const heightOverride = activeHeightOverrides[tileKey];
  const scatterOverride = activeScatterProps[tileKey];

  let finalHeight = heightOverride !== undefined ? heightOverride : naturalHeight;
  let finalMat: VoxelMaterialKind = naturalMat;
  let finalWalkable = naturalWalkable;

  if (heightOverride !== undefined) {
    if (finalHeight >= 192) {
      finalMat = 'rock';
      finalWalkable = false;
    } else if (finalHeight >= 160) {
      finalMat = 'rock';
      finalWalkable = true;
    } else if (finalHeight <= 32) {
      finalMat = 'sandPath';
      finalWalkable = true;
    } else {
      finalMat = finalHeight === 64 ? (detail < 0.35 ? 'sandPath' : 'sand') : 'sand';
      finalWalkable = true;
    }
  }

  // 5. Water System (Rivers, Lakes, Ponds & Global Ocean Sea Level)
  let waterInfo: WaterTileInfo | undefined;
  const explicitWater = activeWaterIndex.getExplicitTile(wx, wz);
  if (explicitWater) {
    if (explicitWater.isShoreBank) {
      finalHeight = Math.min(finalHeight, Math.max(64, Math.ceil(explicitWater.surfaceStep)));
      finalMat = 'shore';
      finalWalkable = true;
      waterInfo = explicitWater;
    } else {
      finalHeight = Math.min(finalHeight, explicitWater.surfaceStep - explicitWater.depthSteps);
      finalMat = 'shore';
      finalWalkable = explicitWater.depthSteps < 16;
      waterInfo = explicitWater;
    }
  } else if (activeWaterIndex.seaLevelStep !== null) {
    const sea = activeWaterIndex.seaLevelStep;
    if (finalHeight < sea) {
      const depthSteps = Math.max(8, sea - finalHeight);
      waterInfo = {
        kind: 'ocean',
        surfaceY: sea * STEP_H,
        surfaceStep: sea,
        depthSteps,
        flowX: 0.42,
        flowZ: 0.24,
        flowSpeed: 0.65,
        isShoreBank: false,
      };
      finalMat = 'shore';
      finalWalkable = depthSteps < 14;
    } else if (finalHeight <= sea + 21 && finalMat !== 'rock') {
      finalMat = 'shore';
    }
  }

  let propId: PropObjectId = 'none';
  if (scatterOverride && scatterOverride !== 'none' && hasProjectAsset(scatterOverride)) {
    propId = scatterOverride;
    finalWalkable = false;
  }

  // Keep user-placed 2D editor buildings walkable-blocked cleanly on their footprint
  for (let i = 0; i < activePlacedObjects.length; i++) {
    const po = activePlacedObjects[i];
    if (Math.abs(wx - po.x) <= 1 && Math.abs(wz - po.z) <= 1) {
      const isBld = po.objectId.startsWith('bld_');
      if (isBld || (wx === Math.round(po.x) && wz === Math.round(po.z))) {
        finalWalkable = false;
        propId = 'none';
        break;
      }
    }
  }

  return {
    height: finalHeight,
    material: finalMat,
    biome: 'dunes',
    walkable: finalWalkable,
    propId,
    waterInfo,
  };
}

export interface BuiltChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  crystalLights: THREE.PointLight[];
  waterMesh?: THREE.Mesh | null;
  dispose: () => void;
}

// Multi-Tone Terracotta Mars Palette + Deep Indigo-Violet Crystal Cave Palette
const SAND_PALETTE = [0xbe4920, 0xcb5424, 0xd65f2b, 0xdf6b32];
const PATH_PALETTE = [0xe27d3b, 0xe98a46, 0xdd7536];
const ROCK_PALETTE = [0x8b2e16, 0x9b361a, 0xaa3f1e, 0x7c2612];
// Rich purple-indigo basalt cavern walls matching Image 3!
const CAVE_PALETTE = [0x2a1f47, 0x352859, 0x201738, 0x3f3069];
const MINE_TRACK_BED = [0x58443d, 0x4d3b36, 0x624d45];
const PEBBLE_MARS_COLORS = [0x8e3016, 0xb4441c, 0xd9662d, 0xe88946];
const PEBBLE_CAVE_COLORS = [0x4c3a7a, 0x38bdf8, 0x6d4ea6, 0x312454];

const _tempColor = new THREE.Color();
const _vColA = new THREE.Color();
const _vColB = new THREE.Color();

export function buildVoxelChunk(
  cx: number,
  cz: number,
  terrainVertexMat: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial,
  _sharedBoxGeo: THREE.BufferGeometry | null,
  sharedMicroSolidMat: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial,
  sharedMicroEmissiveMat: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial,
  sharedWaterMat?: THREE.ShaderMaterial | null
): BuiltChunk {
  const group = new THREE.Group();
  const crystalLights: THREE.PointLight[] = [];
  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;
  const eco = activeEcosystem;

  // 1. Pre-sample padded tile grid (-3 .. CHUNK_SIZE + 2) so vertex heights, colors, neighbor border
  //    lookups, and smooth Gouraud normals are 100% seamless across chunk borders with ZERO seams!
  const padMin = -3;
  const padMaxExcl = CHUNK_SIZE + 3;
  const padSpan = padMaxExcl - padMin; // CHUNK_SIZE + 6
  const grid: TileSample[] = new Array(padSpan * padSpan);
  for (let gz = padMin; gz < padMaxExcl; gz++) {
    for (let gx = padMin; gx < padMaxExcl; gx++) {
      grid[(gz - padMin) * padSpan + (gx - padMin)] = sampleWorldTile(startX + gx, startZ + gz);
    }
  }

  const getTile = (lx: number, lz: number): TileSample => {
    if (lx < padMin || lx >= padMaxExcl || lz < padMin || lz >= padMaxExcl) {
      return sampleWorldTile(startX + lx, startZ + lz);
    }
    return grid[(lz - padMin) * padSpan + (lx - padMin)];
  };

  const isManMadeMat = (m: VoxelMaterialKind) =>
    m === 'colonyFloor' || m === 'roadConcrete' || m === 'roadMineTrack';
  const isConcreteMat = (m: VoxelMaterialKind) =>
    m === 'colonyFloor' || m === 'roadConcrete';

  const pickTileBaseHex = (tile: TileSample, wx: number, wz: number, lx: number, lz: number): number => {
    const hNoise = hash2D(wx * 3 + 11, wz * 5 - 7);
    if (tile.material === 'colonyFloor' || tile.material === 'roadConcrete') {
      const bordersNonRoad =
        !isConcreteMat(getTile(lx + 1, lz).material) ||
        !isConcreteMat(getTile(lx - 1, lz).material) ||
        !isConcreteMat(getTile(lx, lz + 1).material) ||
        !isConcreteMat(getTile(lx, lz - 1).material);

      if (bordersNonRoad) return 0x6b7788;
      if (tile.material === 'roadConcrete' && tile.roadInfo?.isCenterLine) {
        const along = Math.abs(Math.round(wx * tile.roadInfo.dirX + wz * tile.roadInfo.dirZ));
        if (along % 4 < 2) return 0xc2ccd9;
      }
      return (wx + wz) % 2 === 0 ? 0x9aa4b2 : 0x8d98a6;
    }

    if (tile.material === 'roadMineTrack') {
      return MINE_TRACK_BED[Math.floor(hNoise * MINE_TRACK_BED.length)];
    }
    if (tile.material === 'caveStone') {
      const idx = Math.floor(smoothNoise(wx * 0.25, wz * 0.25) * eco.cavePalette.length) % eco.cavePalette.length;
      return eco.cavePalette[idx];
    }
    if (tile.material === 'rock') {
      const idx = Math.min(eco.rockPalette.length - 1, Math.floor(hNoise * eco.rockPalette.length));
      return eco.rockPalette[idx];
    }
    if (tile.material === 'shore') {
      const idx = Math.min(eco.shorePalette.length - 1, Math.floor(hNoise * eco.shorePalette.length));
      return eco.shorePalette[idx];
    }
    if (tile.material === 'sandPath') {
      return eco.pathPalette[Math.floor(hNoise * eco.pathPalette.length)];
    }

    const patch = smoothNoise(wx * 0.12 + 30, wz * 0.12 - 18);
    if (tile.height >= 128) {
      return patch > 0.55 ? eco.highGroundHex[0] : eco.highGroundHex[1];
    }
    const idx = Math.min(
      eco.groundPalette.length - 1,
      Math.floor(THREE.MathUtils.clamp(patch * 0.78 + hNoise * 0.28, 0, 0.99) * eco.groundPalette.length)
    );
    return eco.groundPalette[idx];
  };

  // 2. Build continuous low-poly Gouraud vertex heightfield ((CHUNK_SIZE + 3)^2 including 1-ring border for seamless normals)
  const vMin = -1;
  const vMax = CHUNK_SIZE + 1;
  const vSpan = vMax - vMin + 1; // CHUNK_SIZE + 3
  const vHeights = new Float32Array(vSpan * vSpan);
  const vColors = new Float32Array(vSpan * vSpan * 3);

  const vOffset = (vx: number, vz: number) => (vz - vMin) * vSpan + (vx - vMin);

  for (let vz = vMin; vz <= vMax; vz++) {
    for (let vx = vMin; vx <= vMax; vx++) {
      // Corner (vx, vz) sits at world (startX + vx - 0.5, y, startZ + vz - 0.5)
      // Shared by 4 tiles: (vx-1, vz-1), (vx, vz-1), (vx-1, vz), (vx, vz)
      const t00 = getTile(vx - 1, vz - 1);
      const t10 = getTile(vx, vz - 1);
      const t01 = getTile(vx - 1, vz);
      const t11 = getTile(vx, vz);
      const neighbors = [t00, t10, t01, t11];
      const nCoords: [number, number][] = [
        [vx - 1, vz - 1],
        [vx, vz - 1],
        [vx - 1, vz],
        [vx, vz],
      ];

      let manMadeCount = 0;
      let manMadeH = 0;
      let sumH = 0;
      let minH = 999;
      let maxH = -999;
      let caveCount = 0;

      for (let i = 0; i < 4; i++) {
        const nt = neighbors[i];
        sumH += nt.height;
        if (nt.height < minH) minH = nt.height;
        if (nt.height > maxH) maxH = nt.height;
        if (nt.biome === 'cave') caveCount++;
        if (isManMadeMat(nt.material)) {
          manMadeCount++;
          manMadeH += nt.height;
        }
      }

      const wvx = startX + vx - 0.5;
      const wvz = startZ + vz - 0.5;
      let heightY: number;

      if (manMadeCount >= 2) {
        // Keep colony plaza & concrete/rail beds razor-flat so structures & wheels never tilt
        heightY = (manMadeH / manMadeCount) * STEP_H;
      } else if (manMadeCount === 1) {
        // Smooth angled curb ramp transitioning cleanly from pad to Mars sand
        heightY = ((manMadeH * 0.65 + (sumH - manMadeH) / 3 * 0.35)) * STEP_H;
      } else {
        // Organic continuous low-poly Martian terrain slopes + subtle angular dune facets
        const avgH = sumH * 0.25;
        const duneRipple =
          caveCount === 0
            ? (smoothNoise(wvx * 0.24 + 17, wvz * 0.24 - 11) - 0.5) * 0.16 +
              (hash2D(Math.round(wvx * 2) * 13, Math.round(wvz * 2) * 29) - 0.5) * 0.06
            : (hash2D(Math.round(wvx * 2) * 7, Math.round(wvz * 2) * 19) - 0.5) * 0.04;
        heightY = avgH * STEP_H + duneRipple;
      }

      const idx = vOffset(vx, vz);
      vHeights[idx] = heightY;

      // Blend rich Gouraud RGB vertex color from surrounding tiles + slope/elevation shading
      let cr = 0;
      let cg = 0;
      let cb = 0;
      let weightSum = 0;

      for (let i = 0; i < 4; i++) {
        const nt = neighbors[i];
        const [nlx, nlz] = nCoords[i];
        const hex = pickTileBaseHex(nt, startX + nlx, startZ + nlz, nlx, nlz);
        _vColA.setHex(hex);
        const w = isManMadeMat(nt.material) && manMadeCount >= 2 ? 2.6 : 1.0;
        cr += _vColA.r * w;
        cg += _vColA.g * w;
        cb += _vColA.b * w;
        weightSum += w;
      }

      cr /= weightSum;
      cg /= weightSum;
      cb /= weightSum;

      // Signature PS1 Gouraud terrain contrast: sun-baked warm ridges, deeper shaded valleys & cliff creases
      const slopeDelta = maxH - minH;
      const elevationBoost = THREE.MathUtils.clamp((heightY - 0.55) * 0.16, -0.14, 0.22);
      const slopeShade = slopeDelta >= 2 ? 0.82 : slopeDelta === 1 ? 0.93 : 1.0;
      const facetTint = 0.96 + hash2D(Math.round(wvx) * 17 + 3, Math.round(wvz) * 23 - 5) * 0.08;

      if (caveCount >= 3) {
        // Subtle cool-indigo highlight on cave ridges, deep obsidian shadow in low crevices
        const cMult = slopeShade * facetTint * (1 + elevationBoost * 0.7);
        vColors[idx * 3] = THREE.MathUtils.clamp(cr * cMult, 0, 1);
        vColors[idx * 3 + 1] = THREE.MathUtils.clamp(cg * cMult * 1.02, 0, 1);
        vColors[idx * 3 + 2] = THREE.MathUtils.clamp(cb * cMult * 1.08, 0, 1);
      } else {
        const mult = slopeShade * facetTint * (1 + elevationBoost);
        vColors[idx * 3] = THREE.MathUtils.clamp(cr * mult + (elevationBoost > 0 ? elevationBoost * 0.06 : 0), 0, 1);
        vColors[idx * 3 + 1] = THREE.MathUtils.clamp(cg * mult, 0, 1);
        vColors[idx * 3 + 2] = THREE.MathUtils.clamp(cb * mult * (slopeDelta >= 2 ? 0.92 : 1.0), 0, 1);
      }
    }
  }

  // 3. Emit indexed continuous low-poly terrain mesh ((CHUNK_SIZE + 1)^2 vertices) with smooth central-difference normals
  const vertW = CHUNK_SIZE + 1;
  const positions = new Float32Array(vertW * vertW * 3);
  const normals = new Float32Array(vertW * vertW * 3);
  const colors = new Float32Array(vertW * vertW * 3);

  for (let vz = 0; vz <= CHUNK_SIZE; vz++) {
    for (let vx = 0; vx <= CHUNK_SIZE; vx++) {
      const dst = vz * vertW + vx;
      const src = vOffset(vx, vz);

      const wx = startX + vx - 0.5;
      const hC = vHeights[src];
      const wz = startZ + vz - 0.5;

      positions[dst * 3] = wx;
      positions[dst * 3 + 1] = hC;
      positions[dst * 3 + 2] = wz;

      // Smooth Gouraud vertex normal via central finite differences across seamless padded grid
      const hL = vHeights[vOffset(vx - 1, vz)];
      const hR = vHeights[vOffset(vx + 1, vz)];
      const hD = vHeights[vOffset(vx, vz - 1)];
      const hU = vHeights[vOffset(vx, vz + 1)];
      const nx = hL - hR;
      const ny = 2.0;
      const nz = hD - hU;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      normals[dst * 3] = nx * invLen;
      normals[dst * 3 + 1] = ny * invLen;
      normals[dst * 3 + 2] = nz * invLen;

      // 8-Direction Horizon-Based Terrain Ambient Occlusion (concavity at cliff bases, craters, & cave walls)
      const hDL = vHeights[vOffset(vx - 1, vz - 1)];
      const hDR = vHeights[vOffset(vx + 1, vz - 1)];
      const hUL = vHeights[vOffset(vx - 1, vz + 1)];
      const hUR = vHeights[vOffset(vx + 1, vz + 1)];
      let occSum = 0;
      const addOcc = (nh: number, invDist: number) => {
        const dh = nh - hC;
        if (dh > 0.01) {
          occSum += Math.min(1, dh * invDist * 1.45);
        }
      };
      addOcc(hL, 1.0);
      addOcc(hR, 1.0);
      addOcc(hD, 1.0);
      addOcc(hU, 1.0);
      addOcc(hDL, 0.707);
      addOcc(hDR, 0.707);
      addOcc(hUL, 0.707);
      addOcc(hUR, 0.707);
      const horizonAo = 1.0 - Math.min(0.42, (occSum / 8) * 0.58);

      const finalAo = Math.max(0.56, horizonAo);
      colors[dst * 3] = vColors[src * 3] * finalAo;
      colors[dst * 3 + 1] = vColors[src * 3 + 1] * finalAo;
      colors[dst * 3 + 2] = vColors[src * 3 + 2] * finalAo;
    }
  }

  const indices: number[] = [];
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const i00 = lz * vertW + lx;
      const i10 = lz * vertW + (lx + 1);
      const i01 = (lz + 1) * vertW + lx;
      const i11 = (lz + 1) * vertW + (lx + 1);

      // Pick diagonal along the gentler ridge so slopes & cave walls facet naturally
      const dA = Math.abs(vHeights[vOffset(lx, lz)] - vHeights[vOffset(lx + 1, lz + 1)]);
      const dB = Math.abs(vHeights[vOffset(lx + 1, lz)] - vHeights[vOffset(lx, lz + 1)]);

      if (dA <= dB) {
        // CCW upward-facing triangles (+Y normal)
        indices.push(i00, i01, i11, i00, i11, i10);
      } else {
        indices.push(i00, i01, i10, i10, i01, i11);
      }
    }
  }

  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  terrainGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.setIndex(indices);
  terrainGeo.computeBoundingSphere();

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainVertexMat);
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 4. Merge chunk pebbles into shared geometry & mount project V4 scatter props directly
  const solidAcc: ChunkPolyAccumulator = createChunkPolyAccumulator();
  const emissiveAcc: ChunkPolyAccumulator = createChunkPolyAccumulator();
  const scatterRigs: MicroVoxelRig[] = [];

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = startX + lx;
      const wz = startZ + lz;
      const tile = getTile(lx, lz);
      // Sample exact center height of this low-poly tile quad so props sit flush on sloped terrain
      const baseY =
        (vHeights[vOffset(lx, lz)] +
          vHeights[vOffset(lx + 1, lz)] +
          vHeights[vOffset(lx, lz + 1)] +
          vHeights[vOffset(lx + 1, lz + 1)]) *
        0.25;

      // Scattered low-poly angular pebbles on dry open plains & cave floors (ZERO cubes!)
      if (
        tile.propId === 'none' &&
        !tile.waterInfo &&
        !isManMadeMat(tile.material) &&
        tile.walkable
      ) {
        const pHash = hash2D(wx * 19 + 7, wz * 23 - 13);
        if (pHash > 0.78) {
          const ox = (hash2D(wx * 31, wz * 17) - 0.5) * 0.62;
          const oz = (hash2D(wx * 13, wz * 37) - 0.5) * 0.62;
          const pScale = 0.14 + (pHash - 0.78) * 0.62;
          const palette = tile.biome === 'cave' ? PEBBLE_CAVE_COLORS : eco.pebbleColors;
          const pColor = palette[Math.floor(hash2D(wx * 41, wz * 29) * palette.length)];
          _vColB.setHex(pColor);
          appendPolyBucketToChunk(
            solidAcc,
            PEBBLE_POLY_DATA,
            wx + ox,
            baseY - 0.015,
            wz + oz,
            pHash * Math.PI * 2,
            pScale,
            _vColB.r,
            _vColB.g,
            _vColB.b,
          );
          if (pHash > 0.91) {
            const pColor2 = palette[(Math.floor(pHash * 10) + 1) % palette.length];
            _vColB.setHex(shadeHex(pColor2, 0.92));
            appendPolyBucketToChunk(
              solidAcc,
              PEBBLE_POLY_DATA,
              wx + ox + 0.16,
              baseY - 0.015,
              wz + oz - 0.12,
              pHash * 9.3,
              pScale * 0.68,
              _vColB.r,
              _vColB.g,
              _vColB.b,
            );
          }
        }
      }

      // Batu & kerikil gelap di DASAR air — hanya di air DANGKAL (terlihat
      // menembus permukaan transparan) dengan density rendah supaya chunk
      // streaming tetap ringan di peta lautan.
      if (
        tile.waterInfo &&
        !tile.waterInfo.isShoreBank &&
        tile.waterInfo.depthSteps <= 1.2 &&
        tile.propId === 'none'
      ) {
        const pHash = hash2D(wx * 29 - 5, wz * 31 + 9);
        if (pHash > 0.87) {
          const ox = (hash2D(wx * 17, wz * 43) - 0.5) * 0.7;
          const oz = (hash2D(wx * 23, wz * 11) - 0.5) * 0.7;
          const pScale = 0.15 + (pHash - 0.87) * 0.8;
          const palette = eco.pebbleColors;
          const pColor = shadeHex(
            palette[Math.floor(hash2D(wx * 37, wz * 19) * palette.length)],
            0.6
          );
          _vColB.setHex(pColor);
          appendPolyBucketToChunk(
            solidAcc,
            PEBBLE_POLY_DATA,
            wx + ox,
            baseY - 0.04,
            wz + oz,
            pHash * Math.PI * 2,
            pScale,
            _vColB.r,
            _vColB.g,
            _vColB.b
          );
        }
      }

      // Render explicit project V4 scatter props painted onto the 2D map
      if (tile.propId !== 'none' && hasProjectAsset(tile.propId)) {
        const rig = createMicroVoxelRig(tile.propId);
        if (rig.voxelCount > 0) {
          const rotY = hash2D(wx * 7, wz * 11) * Math.PI * 2;
          const propScale = 0.88 + hash2D(wx * 17 + 5, wz * 19 - 3) * 0.24;
          rig.group.position.set(wx, baseY - 0.03, wz);
          rig.group.rotation.y = rotY;
          rig.group.scale.setScalar(propScale);
          group.add(rig.group);
          scatterRigs.push(rig);
        } else {
          rig.dispose();
        }
      }
    }
  }

  const extraGeos: THREE.BufferGeometry[] = [];
  const solidPropsGeo = finalizeChunkPolyAccumulator(solidAcc);
  if (solidPropsGeo) {
    const solidMesh = new THREE.Mesh(solidPropsGeo, sharedMicroSolidMat);
    solidMesh.castShadow = true;
    solidMesh.receiveShadow = true;
    group.add(solidMesh);
    extraGeos.push(solidPropsGeo);
  }

  const emissivePropsGeo = finalizeChunkPolyAccumulator(emissiveAcc);
  if (emissivePropsGeo) {
    const emissiveMesh = new THREE.Mesh(emissivePropsGeo, sharedMicroEmissiveMat);
    emissiveMesh.castShadow = false;
    emissiveMesh.receiveShadow = false;
    group.add(emissiveMesh);
    extraGeos.push(emissivePropsGeo);
  }

  // 5. Animated Gouraud Water Mesh (Rivers, Lakes, Ponds & Ocean) with flow vectors & shoreline foam edge
  let waterMesh: THREE.Mesh | null = null;
  if (sharedWaterMat) {
    const wPos: number[] = [];
    const wFlow: number[] = [];
    const wDepth: number[] = [];
    const wEdge: number[] = [];
    const wIdx: number[] = [];

    // =====================================================================
    // WATER SMOOTH TRACE — air diperlakukan seperti OBJEK STATIS (macam rumah):
    // modelnya DI-TRACE dari data tile (ala potrace) jadi polygon halus, lalu
    // "diletakkan" di dunia. Pipeline:
    //   1) Medan coverage tile dilerutkan BICUBIC (Catmull-Rom) → medan mulus.
    //   2) Kontur 0.5 diekstrak marching-squares di grid halus 0.5 tile.
    //   3) TIAP TITIK kontur di-auto-smooth (relaksasi Laplacian, 4 iterasi).
    // Semua murni fungsi koordinat dunia → chunk mana pun menghasilkan titik
    // identik (bebas retak); tiap sel halus dimiliki tepat satu chunk.
    // =====================================================================
    const M = 8;       // margin tile pane — jauh dari tepi agar relaksasi lintas
                       // chunk identik (propagasi 4 iterasi ≈ 1 tile ≪ M)
    const RES = 0.25;  // grid halus: 4 titik per tile
    const RELAX = 4;   // iterasi auto-smooth titik kontur
    const chunkCX = Math.floor(startX / CHUNK_SIZE);
    const chunkCZ = Math.floor(startZ / CHUNK_SIZE);

    // Mask tile air — menerima koordinat tile DUNIA (konversi ke lokal untuk
    // getTile). fieldAt & tileBlur bekerja di ruang tile dunia.
    const isLiquidTile = (twx: number, twz: number): number => {
      const wi = getTile(twx - startX, twz - startZ).waterInfo;
      return wi && !wi.isShoreBank ? 1 : 0;
    };

    // Blur 3x3 per tile + cache — dasar medan kontinu.
    const blurCache = new Map<number, number>();
    const tileBlur = (tx: number, tz: number): number => {
      const key = (tx + 64) * 8192 + (tz + 64);
      const hit = blurCache.get(key);
      if (hit !== undefined) return hit;
      let sum = 0;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) sum += isLiquidTile(tx + dx, tz + dz);
      }
      const v = sum / 9;
      blurCache.set(key, v);
      return v;
    };

    // Bobat Catmull-Rom (bicubic separable).
    const crW = (u: number): [number, number, number, number] => [
      -0.5 * u * u * u + u * u - 0.5 * u,
      1.5 * u * u * u - 2.5 * u * u + 1,
      -1.5 * u * u * u + 2 * u * u + 0.5 * u,
      0.5 * u * u * u - 0.5 * u * u,
    ];

    // ===== SDF ANALITIK (blob union) — kontur air dari primitif aslinya =====
    // Sungai = kapsul (jarak ke segmen − halfW), danau/pond = elips + wobble
    // kontinu, ocean = tinggi terrain (bilinear) vs sea level. Semua digabung
    // smooth-min (smin) → fillet blob otomatis saat sungai bertemu danau.
    // Medan dipakai BERSAMA mask tile (max) → coastline noise tetap jalan.
    const paneMin = startX - M;
    const paneMax = startX + CHUNK_SIZE + M;
    const paneMinZ = startZ - M;
    const paneMaxZ = startZ + CHUNK_SIZE + M;
    const segs: { ax: number; az: number; bx: number; bz: number; halfW: number }[] = [];
    const basins: { cx: number; cz: number; rx: number; rz: number }[] = [];
    for (const wb of activeWaterIndex.getRawBodies()) {
      if (wb.kind === 'river' && wb.points && wb.points.length >= 2) {
        const halfW = Math.max(1.1, (wb.width ?? 4) * 0.5);
        for (let pi = 0; pi < wb.points.length - 1; pi++) {
          const a = wb.points[pi];
          const b = wb.points[pi + 1];
          const minX = Math.min(a.x, b.x) - halfW - 2;
          const maxX = Math.max(a.x, b.x) + halfW + 2;
          const minZ = Math.min(a.z, b.z) - halfW - 2;
          const maxZ = Math.max(a.z, b.z) + halfW + 2;
          if (maxX < paneMin || minX > paneMax || maxZ < paneMinZ || minZ > paneMaxZ) continue;
          segs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, halfW });
        }
      } else if ((wb.kind === 'lake' || wb.kind === 'pond') && wb.x !== undefined && wb.z !== undefined) {
        const rx = Math.max(2.2, wb.radiusX ?? (wb.kind === 'pond' ? 4.5 : 10));
        const rz = Math.max(2.2, wb.radiusZ ?? (wb.kind === 'pond' ? 3.8 : 8));
        if (wb.x + rx + 3 < paneMin || wb.x - rx - 3 > paneMax || wb.z + rz + 3 < paneMinZ || wb.z - rz - 3 > paneMaxZ) continue;
        basins.push({ cx: wb.x, cz: wb.z, rx, rz });
      }
    }
    const sea = activeWaterIndex.seaLevelStep;
    const SMIN_K = 1.6; // radius fillet blob (tile)
    const smin = (a: number, b: number): number => {
      const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (b - a) / SMIN_K));
      return Math.min(a, b) - h * (1 - h) * SMIN_K;
    };
    // Wobble kontinu — formula sama dengan rasterisasi tile, argumen real.
    const basinWobble = (x: number, z: number): number =>
      Math.sin(x * 0.31 + z * 0.23) * 0.11 + Math.cos(x * 0.19 - z * 0.29) * 0.08;
    const sdAt = (wx: number, wz: number): number => {
      let d = 1e9;
      for (const s of segs) {
        const r = pointToSegInfo(wx, wz, s.ax, s.az, s.bx, s.bz);
        d = smin(d, r.dist - s.halfW);
      }
      for (const b of basins) {
        const radial = Math.hypot((wx - b.cx) / b.rx, (wz - b.cz) / b.rz) + basinWobble(wx, wz);
        d = smin(d, (radial - 1.0) * Math.min(b.rx, b.rz));
      }
      if (sea !== null) {
        // Ocean: tinggi terrain bilinear 4 tile vs sea level (unit ≈ tile).
        const tx = Math.floor(wx - startX);
        const tz = Math.floor(wz - startZ);
        const fx = wx - startX - tx;
        const fz = wz - startZ - tz;
        const h00 = getTile(tx, tz).height;
        const h10 = getTile(tx + 1, tz).height;
        const h01 = getTile(tx, tz + 1).height;
        const h11 = getTile(tx + 1, tz + 1).height;
        const h = (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz;
        d = smin(d, (h - sea) * 0.9);
      }
      return d === 1e9 ? 1e9 : d;
    };
    const SDF_BAND = 1.6; // tile — lebar gradasi tepi dari SDF
    const sdfField = (wx: number, wz: number): number =>
      Math.min(1, Math.max(0, 0.5 - sdAt(wx, wz) / (2 * SDF_BAND)));

    // Medan coverage kontinu di titik dunia (bicubic 4x4 tile, clamp [0,1])
    // digabung UNION dengan SDF analitik (max) — keduanya 0..1 dengan garis
    // pantai di 0.5.
    const fieldAt = (wx: number, wz: number): number => {
      const fSdf = sdfField(wx, wz);
      if (fSdf >= 1) return 1;
      const fx = wx - 0.5;
      const fz = wz - 0.5; // pusat tile di half-integer
      const x0 = Math.floor(fx);
      const z0 = Math.floor(fz);
      // Fast-path: support bilinear kosong/penuh → tak perlu bicubic 16 lookup.
      const b00 = tileBlur(x0, z0);
      const b10 = tileBlur(x0 + 1, z0);
      const b01 = tileBlur(x0, z0 + 1);
      const b11 = tileBlur(x0 + 1, z0 + 1);
      if (b00 <= 0 && b10 <= 0 && b01 <= 0 && b11 <= 0) return fSdf;
      if (b00 >= 1 && b10 >= 1 && b01 >= 1 && b11 >= 1) return 1;
      const ux = fx - x0;
      const uz = fz - z0;
      const wxs = crW(ux);
      const wzs = crW(uz);
      let v = 0;
      for (let b = -1; b <= 2; b++) {
        const wz2 = wzs[b + 1];
        if (wz2 === 0) continue;
        for (let a = -1; a <= 2; a++) {
          const wx2 = wxs[a + 1];
          if (wx2 === 0) continue;
          v += tileBlur(x0 + a, z0 + b) * wx2 * wz2;
        }
      }
      const fBic = Math.min(1, Math.max(0, v));
      return Math.max(fBic, fSdf);
    };

    // Grid halus (cache nilai medan per titik).
    const iMin = Math.round(-M / RES);
    const iMax = Math.round((CHUNK_SIZE + M) / RES);
    const nF = iMax - iMin + 1;
    const fCache = new Float32Array(nF * nF);
    for (let j = iMin; j <= iMax; j++) {
      for (let i = iMin; i <= iMax; i++) {
        fCache[(j - iMin) * nF + (i - iMin)] = fieldAt(startX + i * RES, startZ + j * RES);
      }
    }
    const fAt = (i: number, j: number): number => fCache[(j - iMin) * nF + (i - iMin)];
    const px = (i: number): number => startX + i * RES;
    const pz = (j: number): number => startZ + j * RES;
    const keyP = (i: number, j: number): number => (i - iMin) * nF + (j - iMin);
    const keyE = (p1: number, p2: number): number => {
      const a = Math.min(p1, p2);
      const b = Math.max(p1, p2);
      return a * 100000 + b;
    };

    // Registry vertex kontur + graf adjacency untuk auto-smooth.
    const vx: number[] = [];
    const vz: number[] = [];
    const adj = new Map<number, number[]>();
    const addV = (x: number, z: number): number => {
      vx.push(x);
      vz.push(z);
      return vx.length - 1;
    };
    const link = (a: number, b: number): void => {
      if (a === b) return;
      const la = adj.get(a);
      if (la) { if (!la.includes(b)) la.push(b); } else adj.set(a, [b]);
      const lb = adj.get(b);
      if (lb) { if (!lb.includes(a)) lb.push(a); } else adj.set(b, [a]);
    };
    const cornerV = new Map<number, number>();
    const getCornerV = (i: number, j: number): number => {
      const k = keyP(i, j);
      const hit = cornerV.get(k);
      if (hit !== undefined) return hit;
      const id = addV(px(i), pz(j));
      cornerV.set(k, id);
      return id;
    };
    const crossV = new Map<number, number>();
    const getCrossV = (i1: number, j1: number, i2: number, j2: number): number => {
      const k = keyE(keyP(i1, j1), keyP(i2, j2));
      const hit = crossV.get(k);
      if (hit !== undefined) return hit;
      const fa = fAt(i1, j1);
      const fb = fAt(i2, j2);
      const t = Math.min(0.95, Math.max(0.05, (0.5 - fa) / (fb - fa)));
      const id = addV(px(i1) + (px(i2) - px(i1)) * t, pz(j1) + (pz(j2) - pz(j1)) * t);
      crossV.set(k, id);
      return id;
    };

    // Bangun kontur per sel halus: chain vertex (untuk relax + emit).
    const cellKey = (ci: number, cj: number): number => (ci - iMin) * (nF - 1) + (cj - iMin);
    const chains = new Map<number, number[][]>();
    const polys = new Map<number, number[][]>();
    const cross = (i1: number, j1: number, i2: number, j2: number): number =>
      getCrossV(i1, j1, i2, j2);

    for (let cj = iMin; cj < iMax; cj++) {
      for (let ci = iMin; ci < iMax; ci++) {
        const ringI: [number, number][] = [[ci, cj], [ci, cj + 1], [ci + 1, cj + 1], [ci + 1, cj]];
        const inC = ringI.map(([a, b]) => fAt(a, b) >= 0.5);
        const n = inC.filter(Boolean).length;
        const cVs = ringI.map(([a, b]) => getCornerV(a, b));
        const emitList: number[][] = [];
        const chainList: number[][] = [];
        const edgeCross = (k: number): number =>
          cross(ringI[k][0], ringI[k][1], ringI[(k + 1) % 4][0], ringI[(k + 1) % 4][1]);

        if (n === 4) {
          emitList.push([cVs[0], cVs[1], cVs[2], cVs[3]]);
        } else if (n === 0) {
          // kosong
        } else if (n === 1) {
          const k = inC.indexOf(true);
          const c1 = edgeCross(k);
          const c2 = edgeCross((k + 3) % 4);
          const poly = [cVs[k], c1, c2];
          emitList.push(poly);
          chainList.push([cVs[k], c1, c2]);
        } else if (n === 3) {
          const k = inC.indexOf(false);
          const poly = [
            cVs[(k + 1) % 4], cVs[(k + 2) % 4], cVs[(k + 3) % 4],
            edgeCross((k + 3) % 4), edgeCross(k),
          ];
          emitList.push(poly);
          chainList.push(poly);
        } else if (inC.some((v, i) => v && inC[(i + 1) % 4])) {
          // n=2 bersebelahan: potong diagonal antar dua crossing.
          const k = inC.findIndex((v, i) => v && inC[(i + 1) % 4]);
          const poly = [cVs[k], cVs[(k + 1) % 4], edgeCross((k + 1) % 4), edgeCross((k + 3) % 4)];
          emitList.push(poly);
          chainList.push(poly);
        } else {
          // n=2 diagonal (saddle) — pusat sel menentukan sambungan (deterministik).
          const k = inC.indexOf(true);
          const fc = (fAt(ci, cj) + fAt(ci + 1, cj) + fAt(ci + 1, cj + 1) + fAt(ci, cj + 1)) / 4;
          const cA = edgeCross(k);
          const cB = edgeCross((k + 1) % 4);
          const cC = edgeCross((k + 2) % 4);
          const cD = edgeCross((k + 3) % 4);
          if (fc >= 0.5) {
            const poly = [cVs[k], cA, cB, cVs[(k + 2) % 4], cC, cD];
            emitList.push(poly);
            chainList.push(poly);
          } else {
            const p1 = [cVs[k], cA, cD];
            const p2 = [cVs[(k + 2) % 4], cC, cB];
            emitList.push(p1, p2);
            chainList.push(p1, p2);
          }
        }
        if (emitList.length > 0) {
          const ck = cellKey(ci, cj);
          chains.set(ck, chainList);
          polys.set(ck, emitList);
        }
      }
    }

    // AUTO-SMOOTH TIAP TITIK: relaksasi Laplacian di sepanjang kontur.
    // Graf dibangun PER SUDUT grid halus: semua vertex kontur (corner + crossing)
    // yang menyentuh satu sudut di-link — ini yang menjembatani kontur ANTAR sel
    // (loop n=1 diagonal tidak berbagi crossing, hanya bertemu di sudut).
    for (let j = iMin; j <= iMax; j++) {
      for (let i = iMin; i <= iMax; i++) {
        const group: number[] = [];
        const cv = cornerV.get(keyP(i, j));
        if (cv !== undefined) group.push(cv);
        const nb: [number, number][] = [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]];
        for (const [a, b] of nb) {
          const xv = crossV.get(keyE(keyP(i, j), keyP(a, b)));
          if (xv !== undefined) group.push(xv);
        }
        for (let gi = 0; gi < group.length; gi++) {
          for (let gj = gi + 1; gj < group.length; gj++) link(group[gi], group[gj]);
        }
      }
    }
    for (const list of chains.values()) {
      for (const chain of list) {
        for (let i = 0; i < chain.length; i++) link(chain[i], chain[(i + 1) % chain.length]);
      }
    }
    for (let it = 0; it < RELAX; it++) {
      const sx = vx.slice();
      const sz = vz.slice();
      for (let v = 0; v < vx.length; v++) {
        const nb = adj.get(v);
        if (!nb || nb.length === 0) continue;
        let sumx = sx[v];
        let sumz = sz[v];
        for (const q of nb) {
          sumx += sx[q];
          sumz += sz[q];
        }
        vx[v] = sumx / (nb.length + 1);
        vz[v] = sumz / (nb.length + 1);
      }
    }

    // Sampler atribut (surfaceY/depth/flow) — rata-rata tile berair 3x3 sekitar.
    const sampleWater = (wx: number, wz: number): { surf: number; depth: number; fx: number; fz: number } => {
      const btx = Math.floor(wx - startX);
      const btz = Math.floor(wz - startZ);
      let surf = 0;
      let depth = 0;
      let fx = 0;
      let fz = 0;
      let cnt = 0;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const wi = getTile(btx + dx, btz + dz).waterInfo;
          if (!wi || wi.isShoreBank) continue;
          surf += wi.surfaceY;
          depth += wi.depthSteps;
          fx += wi.flowX * wi.flowSpeed;
          fz += wi.flowZ * wi.flowSpeed;
          cnt += 1;
        }
      }
      if (cnt === 0) {
        for (let r = 2; r <= 4 && cnt === 0; r++) {
          for (let dz = -r; dz <= r && cnt === 0; dz++) {
            for (let dx = -r; dx <= r && cnt === 0; dx++) {
              const wi = getTile(btx + dx, btz + dz).waterInfo;
              if (!wi || wi.isShoreBank) continue;
              surf = wi.surfaceY;
              depth = wi.depthSteps;
              fx = wi.flowX * wi.flowSpeed;
              fz = wi.flowZ * wi.flowSpeed;
              cnt = 1;
            }
          }
        }
      }
      if (cnt === 0) return { surf: 0, depth: 1, fx: 0, fz: 0 };
      return { surf: surf / cnt, depth: depth / cnt, fx: fx / cnt, fz: fz / cnt };
    };
    const pushTracedVert = (v: number): number => {
      const s = sampleWater(vx[v], vz[v]);
      const id = wPos.length / 3;
      wPos.push(vx[v], s.surf, vz[v]);
      wDepth.push(s.depth);
      wFlow.push(s.fx, s.fz);
      wEdge.push(Math.min(1, Math.max(0, 1 - fieldAt(vx[v], vz[v]))));
      return id;
    };

    // Emit: tiap sel halus dimiliki TEPAT SATU chunk (bebas double-render).
    for (const [ck, emitList] of polys) {
      const ci = Math.floor(ck / (nF - 1)) + iMin;
      const cj = (ck % (nF - 1)) + iMin;
      const cx = startX + (ci + 0.5) * RES;
      const cz = startZ + (cj + 0.5) * RES;
      if (Math.floor(cx / CHUNK_SIZE) !== chunkCX || Math.floor(cz / CHUNK_SIZE) !== chunkCZ) continue;
      const meshIds = emitList.map((poly) => poly.map((v) => pushTracedVert(v)));
      for (const poly of meshIds) {
        for (let i = 1; i < poly.length - 1; i++) {
          wIdx.push(poly[0], poly[i], poly[i + 1]);
        }
      }
    }

    if (wPos.length > 0) {
      const waterGeo = new THREE.BufferGeometry();
      waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
      waterGeo.setAttribute('aFlow', new THREE.Float32BufferAttribute(wFlow, 2));
      waterGeo.setAttribute('aDepth', new THREE.Float32BufferAttribute(wDepth, 1));
      waterGeo.setAttribute('aEdge', new THREE.Float32BufferAttribute(wEdge, 1));
      waterGeo.setIndex(wIdx);
      waterGeo.computeBoundingSphere();

      waterMesh = new THREE.Mesh(waterGeo, sharedWaterMat);
      waterMesh.renderOrder = 2;
      waterMesh.castShadow = false;
      waterMesh.receiveShadow = false;
      group.add(waterMesh);
      extraGeos.push(waterGeo);
    }
  }

  return {
    key: `${cx},${cz}`,
    cx,
    cz,
    group,
    crystalLights,
    waterMesh,
    dispose: () => {
      terrainGeo.dispose();
      extraGeos.forEach((g) => g.dispose());
      for (let i = 0; i < scatterRigs.length; i++) {
        scatterRigs[i].dispose();
      }
    },
  };
}

