import * as THREE from 'three';
import { CustomCavePlacement } from './caveBlueprint';
import { FogOfWarUniforms, applyFogOfWarShader } from './fogOfWar';
import { createGouraudMaterial, paintGeometryGouraud } from './gouraudPolyEngine';
import { InteriorBlueprint } from './interiorSystem';
import { PlacedLivingActor } from './livingActorSchema';
import {
  PlanetEcosystemId,
  TerrainPresetId,
  WaterBody,
  WeatherType,
} from './planetEcosystems';

export type RoadType =
  | 'concrete_highway'
  | 'frontier_dirt'
  | 'mine_track'
  | 'colony_walkway'
  | 'village_dirt';

export interface RoadPoint {
  x: number;
  z: number;
}

export interface RoadUtilityParams {
  width: number; // 2..5 tiles
  hasPowerPoles: boolean;
  poleSpacing: number; // 5..14 tiles
  hasCatenaryWires: boolean;
  hasSidePipes: boolean;
  hasStreetLights: boolean;
  hasGuardRails: boolean;
  utilitySide: 'left' | 'right' | 'both';
}

export interface RoadPath extends RoadUtilityParams {
  id: string;
  name: string;
  roadType: RoadType;
  points: RoadPoint[];
  /** Titik kontrol ASLI spline dari editor (jarang). `points` = hasil flatten
   *  (padat) untuk konsumsi 3D; editing/drag bekerja di sini lalu re-bake. */
  splineControls?: RoadPoint[];
}

export interface PlacedWorldObject {
  id: string;
  objectId: string;
  x: number;
  z: number;
  rotY: number; // radians (0, PI/2, PI, 3*PI/2)
  /** Uniform size multiplier (1 = native authored size). Lets oversized custom builds shrink. */
  scale?: number;
  /** Vertical offset in world meters added on top of the ground height (negative lowers into terrain). */
  yOffset?: number;
}

export interface WorldMapData {
  id?: string;
  version: number;
  name: string;
  updatedAt?: number;
  ecosystem?: PlanetEcosystemId;
  seed?: number;
  terrainPreset?: TerrainPresetId;
  /** Kontras/relief elevasi (1 = normal; <1 lebih datar, >1 lebih kontras). */
  terrainRelief?: number;
  includeDefaultColony?: boolean;
  /** Global ocean/sea elevation in terrain height steps (null/undefined = no global ocean) */
  seaLevel?: number | null;
  waterBodies?: WaterBody[];
  weather?: WeatherType;
  spawnPoint?: { x: number; z: number };
  roads: RoadPath[];
  caves?: CustomCavePlacement[];
  heightOverrides?: Record<string, number>; // "wx,wz" -> height step (0..255)
  placedObjects?: PlacedWorldObject[];
  livingActors?: PlacedLivingActor[];
  scatterProps?: Record<string, string>; // "wx,wz" -> PropObjectId
  buildingInteriors?: Record<string, InteriorBlueprint>; // buildingKey -> unique interior layout
  /** AI-generated procedural music theme, unique per map. */
  musicTheme?: MapMusicTheme;
}

/** AI-generated per-map music theme consumed by the procedural music scheduler. */
export interface MapMusicTheme {
  bpm: number;
  /** MIDI note of the musical key root (e.g. 38 = D2). */
  keyRoot: number;
  /** Scale intervals (semitones) used to build chords/melodies. */
  scale: number[];
  /** Chord progression, one chord (array of MIDI notes) per bar. */
  chords: number[][];
  /** Bass root note per bar. */
  bassRoots: number[];
  /** Arpeggio pattern (index into chord, -1 = rest) for the explore melody. */
  arpPattern: number[];
  /** Short description of the vibe/mood. */
  mood: string;
}

export interface RoadTileInfo {
  roadId: string;
  roadType: RoadType;
  isEdge: boolean;
  isCenterLine: boolean;
  isShoulder: boolean; // 1-tile graded embankment beside road
  targetHeight: number;
  dirX: number;
  dirZ: number;
}

export const ROAD_TYPE_META: Record<
  RoadType,
  {
    labelId: string;
    labelEn: string;
    descId: string;
    descEn: string;
    minimapColor: string;
    defaultParams: RoadUtilityParams;
  }
> = {
  concrete_highway: {
    labelId: 'Jalan Raya Beton',
    labelEn: 'Concrete Highway',
    descId: 'Jalan beton antar-sektor lengkap dengan tepi trotoar & utilitas.',
    descEn: 'Inter-sector concrete road with curbs & utility shoulders.',
    minimapColor: '#94a3b8',
    defaultParams: {
      width: 3,
      hasPowerPoles: true,
      poleSpacing: 9,
      hasCatenaryWires: true,
      hasSidePipes: true,
      hasStreetLights: false,
      hasGuardRails: false,
      utilitySide: 'left',
    },
  },
  frontier_dirt: {
    labelId: 'Jalan Tanah Tambang',
    labelEn: 'Frontier Haul Dirt',
    descId: 'Jalur pasir padat untuk rover pengangkut jarak jauh.',
    descEn: 'Compacted ochre haul trail for long-range Mars rovers.',
    minimapColor: '#e58e49',
    defaultParams: {
      width: 3,
      hasPowerPoles: true,
      poleSpacing: 11,
      hasCatenaryWires: true,
      hasSidePipes: false,
      hasStreetLights: false,
      hasGuardRails: false,
      utilitySide: 'right',
    },
  },
  mine_track: {
    labelId: 'Rel Tambang',
    labelEn: 'Mine Rail Track',
    descId: 'Rel besi dengan bantalan kayu & lampu sorot tripod tambang.',
    descEn: 'Steel ore rails with timber sleepers & mining tripod floodlights.',
    minimapColor: '#64748b',
    defaultParams: {
      width: 2,
      hasPowerPoles: false,
      poleSpacing: 10,
      hasCatenaryWires: false,
      hasSidePipes: true,
      hasStreetLights: true,
      hasGuardRails: false,
      utilitySide: 'left',
    },
  },
  colony_walkway: {
    labelId: 'Koridor Koloni',
    labelEn: 'Colony Walkway',
    descId: 'Jalan beton koloni dengan lampu jalan & pembatas keselamatan.',
    descEn: 'Colony concrete avenue with street lamps & safety bollards.',
    minimapColor: '#cbd5e1',
    defaultParams: {
      width: 3,
      hasPowerPoles: false,
      poleSpacing: 8,
      hasCatenaryWires: false,
      hasSidePipes: true,
      hasStreetLights: true,
      hasGuardRails: true,
      utilitySide: 'both',
    },
  },
  village_dirt: {
    labelId: 'Jalan Tanah',
    labelEn: 'Dirt Path',
    descId: 'Jalur tanah padat sempit untuk dusun & perkampungan, tanpa utilitas.',
    descEn: 'Compact narrow dirt track for hamlets & villages, no utilities.',
    minimapColor: '#b08968',
    defaultParams: {
      width: 2,
      hasPowerPoles: false,
      poleSpacing: 10,
      hasCatenaryWires: false,
      hasSidePipes: false,
      hasStreetLights: false,
      hasGuardRails: false,
      utilitySide: 'left',
    },
  },
};

/** Versi format peta saat ini. Naikkan saat format berubah (mis. STEP_H). */
export const CURRENT_MAP_VERSION = 7;

export const DEFAULT_WORLD_MAP: WorldMapData = {
  id: 'map_default',
  version: CURRENT_MAP_VERSION,
  name: 'Starter World',
  updatedAt: 1700000000000,
  ecosystem: 'earth_temperate',
  seed: 0,
  terrainPreset: 'balanced',
  includeDefaultColony: false,
  seaLevel: null,
  waterBodies: [],
  weather: 'clear',
  spawnPoint: { x: 0, z: 0 },
  caves: [],
  heightOverrides: {},
  placedObjects: [],
  livingActors: [],
  scatterProps: {},
  roads: [],
};

export function cloneWorldMap(data: WorldMapData): WorldMapData {
  return {
    id: data.id ?? 'map_default',
    version: data.version,
    name: data.name,
    updatedAt: data.updatedAt ?? Date.now(),
    ecosystem: data.ecosystem ?? 'earth_temperate',
    seed: data.seed ?? 0,
    terrainPreset: data.terrainPreset ?? 'balanced',
    terrainRelief: data.terrainRelief ?? 1,
    includeDefaultColony: false,
    seaLevel: data.seaLevel ?? null,
    waterBodies: (data.waterBodies ?? []).map((w) => ({
      ...w,
      points: w.points ? w.points.map((p) => ({ x: p.x, z: p.z })) : undefined,
    })),
    weather: data.weather ?? 'clear',
    spawnPoint: data.spawnPoint ? { ...data.spawnPoint } : { x: 0, z: 0 },
    roads: data.roads.map((r) => ({
      ...r,
      points: r.points.map((p) => ({ x: p.x, z: p.z })),
    })),
    caves: (data.caves ?? []).map((c) => ({
      ...c,
      cells: [...c.cells],
      portals: c.portals.map((p) => ({ ...p })),
    })),
    heightOverrides: { ...(data.heightOverrides ?? {}) },
    placedObjects: (data.placedObjects ?? []).map((o) => ({ ...o })),
    livingActors: (data.livingActors ?? []).map((a) => ({
      ...a,
      plan: {
        ...a.plan,
        waypoints: (a.plan?.waypoints ?? []).map((w) => ({ ...w })),
        barkLines: [...(a.plan?.barkLines ?? [])],
      },
    })),
    scatterProps: { ...(data.scatterProps ?? {}) },
    buildingInteriors: data.buildingInteriors ? { ...data.buildingInteriors } : undefined,
  };
}

function pointToSegmentDistSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { distSq: number; t: number } {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) {
    const dx = px - ax;
    const dz = pz - az;
    return { distSq: dx * dx + dz * dz, t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + t * vx;
  const cz = az + t * vz;
  const dx = px - cx;
  const dz = pz - cz;
  return { distSq: dx * dx + dz * dz, t };
}

/**
 * O(1) Spatial Lookup Index for all procedural & user-edited road polylines.
 * Rasterizes road corridors + 1-tile graded shoulders into a fast tile hash map
 * so chunk generation runs at full 60 FPS even across massive 300+ tile highways.
 */
export class RoadSpatialIndex {
  private tileMap = new Map<string, RoadTileInfo>();

  constructor(mapData: WorldMapData) {
    this.rebuild(mapData);
  }

  public rebuild(mapData: WorldMapData): void {
    this.tileMap.clear();

    for (const road of mapData.roads) {
      if (road.points.length < 2) continue;
      const halfW = Math.max(0.85, road.width * 0.5);
      const shoulderR = halfW + 1.45;
      const edgeInner = Math.max(0.35, halfW - 0.72);

      for (let i = 0; i < road.points.length - 1; i++) {
        const a = road.points[i];
        const b = road.points[i + 1];
        const segDx = b.x - a.x;
        const segDz = b.z - a.z;
        const segLen = Math.hypot(segDx, segDz);
        if (segLen < 0.05) continue;
        const dirX = segDx / segLen;
        const dirZ = segDz / segLen;

        const minX = Math.floor(Math.min(a.x, b.x) - shoulderR - 1);
        const maxX = Math.ceil(Math.max(a.x, b.x) + shoulderR + 1);
        const minZ = Math.floor(Math.min(a.z, b.z) - shoulderR - 1);
        const maxZ = Math.ceil(Math.max(a.z, b.z) + shoulderR + 1);

        for (let gz = minZ; gz <= maxZ; gz++) {
          for (let gx = minX; gx <= maxX; gx++) {
            const { distSq } = pointToSegmentDistSq(gx, gz, a.x, a.z, b.x, b.z);
            if (distSq > shoulderR * shoulderR) continue;

            const dist = Math.sqrt(distSq);
            const isShoulder = dist > halfW;
            const key = `${gx},${gz}`;
            const existing = this.tileMap.get(key);

            // Actual roadbed always takes priority over graded shoulder of another road
            if (existing && !existing.isShoulder && isShoulder) continue;

            const info: RoadTileInfo = {
              roadId: road.id,
              roadType: road.roadType,
              isEdge: !isShoulder && dist >= edgeInner,
              isCenterLine: !isShoulder && dist < 0.45,
              isShoulder,
              targetHeight: 2,
              dirX,
              dirZ,
            };

            // If overlapping two actual roads (intersection), concrete_highway / colony_walkway win
            if (existing && !existing.isShoulder && !isShoulder) {
              const rank = (rt: RoadType) =>
                rt === 'colony_walkway'
                  ? 4
                  : rt === 'concrete_highway'
                  ? 3
                  : rt === 'mine_track'
                  ? 2
                  : rt === 'frontier_dirt'
                  ? 1
                  : 0;
              if (rank(existing.roadType) > rank(info.roadType)) continue;
              // At intersections, inner tiles shouldn't show edge curbs
              info.isEdge = existing.isEdge && info.isEdge;
            }

            this.tileMap.set(key, info);
          }
        }
      }
    }
  }

  public getTile(wx: number, wz: number): RoadTileInfo | undefined {
    return this.tileMap.get(`${wx},${wz}`);
  }
}

export interface RoadInfrastructureHandle {
  group: THREE.Group;
  dispose: () => void;
}

interface PoleAnchor {
  x: number;
  y: number;
  z: number;
  nx: number; // perpendicular unit vector X
  nz: number; // perpendicular unit vector Z
  topY: number;
}

/**
 * Automatically constructs all 3D roadside infrastructure for every road in WorldMapData:
 * - Wooden/steel power poles (tiang listrik) with dual cross-arms, insulators & transformers
 * - True sagging 3D catenary power cables connecting consecutive poles
 * - Dual parallel metallic side pipelines with support brackets & amber collars
 * - Roadside streetlights / industrial mining tripod floodlights
 * - Safety bollards / guardrails
 * - Steel mine rails & timber sleepers for `mine_track` roads
 */
export function buildRoadInfrastructureGroup(
  mapData: WorldMapData,
  getSurfaceY: (wx: number, wz: number) => number,
  fowUniforms?: FogOfWarUniforms
): RoadInfrastructureHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  // Shared Untextured Gouraud Materials for all auto-generated roadside structures
  const makeGouraudMat = (tintHex: number, emissiveHex = 0x000000, emissiveIntensity = 0) => {
    const m = createGouraudMaterial({
      emissive: emissiveHex,
      emissiveIntensity,
    });
    m.color.setHex(tintHex);
    return m;
  };

  const poleWoodMat = makeGouraudMat(0x966e54);
  const crossArmMat = makeGouraudMat(0x705340);
  const insulatorMat = makeGouraudMat(0xdbe4ef);
  const transformerMat = makeGouraudMat(0xa5b4c7);
  const wireMat = new THREE.MeshLambertMaterial({ color: 0x1e242e });
  const steelPipeMat = makeGouraudMat(0x9faab8);
  const copperPipeMat = makeGouraudMat(0xc96846);
  const bracketMat = makeGouraudMat(0x475569);
  const amberCollarMat = makeGouraudMat(0xf59e0b, 0xd97706, 0.32);
  const lampHeadMat = makeGouraudMat(0xfef3c7, 0xfbbf24, 1.45);
  const railSteelMat = makeGouraudMat(0xa8b5c7);
  const sleeperMat = makeGouraudMat(0x61493a);
  const bollardMat = makeGouraudMat(0x5c6c82);

  disposables.push(
    poleWoodMat,
    crossArmMat,
    insulatorMat,
    transformerMat,
    wireMat,
    steelPipeMat,
    copperPipeMat,
    bracketMat,
    amberCollarMat,
    lampHeadMat,
    railSteelMat,
    sleeperMat,
    bollardMat
  );

  if (fowUniforms) {
    [
      poleWoodMat,
      crossArmMat,
      insulatorMat,
      transformerMat,
      wireMat,
      steelPipeMat,
      copperPipeMat,
      bracketMat,
      amberCollarMat,
      railSteelMat,
      sleeperMat,
      bollardMat,
    ].forEach((m) => applyFogOfWarShader(m, fowUniforms));
  }

  // Sculpted low-poly Gouraud geometries (hexagonal tapered poles, 6-sided pipes, beveled blocks)
  const unitBox = paintGeometryGouraud(new THREE.BoxGeometry(1, 1, 1), 0xffffff, 0xe2e8f0, 0x8f9aa8);
  const unitPole = paintGeometryGouraud(
    new THREE.CylinderGeometry(0.42, 0.56, 1, 6),
    0xffffff,
    0xd8dee6,
    0x7c8796
  );
  const unitPipe = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
  unitPipe.rotateX(Math.PI / 2);
  paintGeometryGouraud(unitPipe, 0xffffff, 0xd8dee6, 0x707b8a);
  const unitInsulator = paintGeometryGouraud(
    new THREE.OctahedronGeometry(0.56, 0),
    0xffffff,
    0xdbe4ef,
    0x7e8c9e
  );
  disposables.push(unitBox, unitPole, unitPipe, unitInsulator);

  type BoxStamp = {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rotY: number;
  };

  const buckets = {
    poleWood: [] as BoxStamp[],
    crossArm: [] as BoxStamp[],
    insulator: [] as BoxStamp[],
    transformer: [] as BoxStamp[],
    steelPipe: [] as BoxStamp[],
    copperPipe: [] as BoxStamp[],
    bracket: [] as BoxStamp[],
    amberCollar: [] as BoxStamp[],
    lampHead: [] as BoxStamp[],
    railSteel: [] as BoxStamp[],
    sleeper: [] as BoxStamp[],
    bollard: [] as BoxStamp[],
  };

  // Sample points along a polyline at fixed spacing
  const samplePolyline = (
    points: RoadPoint[],
    spacing: number,
    includeEnds: boolean
  ): { x: number; z: number; tx: number; tz: number; nx: number; nz: number }[] => {
    const out: { x: number; z: number; tx: number; tz: number; nx: number; nz: number }[] = [];
    if (points.length < 2) return out;

    let accDist = 0;
    let nextTarget = includeEnds ? 0.5 : spacing * 0.5;

    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.05) continue;

      const tx = dx / segLen;
      const tz = dz / segLen;
      const nx = -tz;
      const nz = tx;

      while (nextTarget <= accDist + segLen) {
        const localD = nextTarget - accDist;
        const frac = localD / segLen;
        out.push({
          x: a.x + dx * frac,
          z: a.z + dz * frac,
          tx,
          tz,
          nx,
          nz,
        });
        nextTarget += spacing;
      }
      accDist += segLen;
    }

    if (includeEnds && points.length >= 2) {
      const a = points[points.length - 2];
      const b = points[points.length - 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz) || 1;
      const tx = dx / segLen;
      const tz = dz / segLen;
      const last = out[out.length - 1];
      if (!last || Math.hypot(last.x - b.x, last.z - b.z) > spacing * 0.4) {
        out.push({ x: b.x, z: b.z, tx, tz, nx: -tz, nz: tx });
      }
    }
    return out;
  };

  const buildCatenaryChain = (anchors: PoleAnchor[]) => {
    if (anchors.length < 2) return;
    // 3 parallel sagging dark cables per pole span (left, center, right insulator!)
    const offsets = [-0.48, 0, 0.48];
    const sagDepth = 0.58;

    for (let i = 0; i < anchors.length - 1; i++) {
      const pA = anchors[i];
      const pB = anchors[i + 1];
      const span = Math.hypot(pB.x - pA.x, pB.z - pA.z);
      if (span < 0.5 || span > 28) continue;

      const sag = Math.min(1.15, sagDepth * (span / 9));

      for (const off of offsets) {
        const start = new THREE.Vector3(
          pA.x + pA.nx * off,
          pA.topY,
          pA.z + pA.nz * off
        );
        const end = new THREE.Vector3(
          pB.x + pB.nx * off,
          pB.topY,
          pB.z + pB.nz * off
        );
        const mid = new THREE.Vector3(
          (start.x + end.x) * 0.5,
          Math.min(start.y, end.y) - sag,
          (start.z + end.z) * 0.5
        );
        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        const tubeGeo = new THREE.TubeGeometry(curve, 8, 0.024, 4, false);
        disposables.push(tubeGeo);
        const mesh = new THREE.Mesh(tubeGeo, wireMat);
        mesh.castShadow = false;
        group.add(mesh);
      }
    }
  };

  for (const road of mapData.roads) {
    if (road.points.length < 2) continue;
    const halfW = Math.max(0.9, road.width * 0.5);
    const sides: number[] =
      road.utilitySide === 'both' ? [-1, 1] : road.utilitySide === 'right' ? [1] : [-1];

    // 1. Power Poles (Tiang Listrik) & Sagging Catenary Wires
    if (road.hasPowerPoles) {
      const spacing = THREE.MathUtils.clamp(road.poleSpacing || 9, 5, 16);
      const samples = samplePolyline(road.points, spacing, true);

      for (const sideSign of sides) {
        const poleOffset = halfW + 0.85;
        const anchors: PoleAnchor[] = [];

        samples.forEach((s, idx) => {
          const px = s.x + s.nx * poleOffset * sideSign;
          const pz = s.z + s.nz * poleOffset * sideSign;
          const baseY = getSurfaceY(Math.round(px), Math.round(pz));
          const yaw = Math.atan2(s.tx, s.tz);
          const poleH = 3.9;

          // Footing collar
          buckets.bracket.push({
            x: px,
            y: baseY + 0.14,
            z: pz,
            sx: 0.28,
            sy: 0.28,
            sz: 0.28,
            rotY: yaw,
          });
          // Tall vertical mast
          buckets.poleWood.push({
            x: px,
            y: baseY + poleH * 0.5,
            z: pz,
            sx: 0.16,
            sy: poleH,
            sz: 0.16,
            rotY: yaw,
          });
          // Upper & lower cross-arms perpendicular to road tangent
          const armY = baseY + poleH - 0.26;
          buckets.crossArm.push({
            x: px,
            y: armY,
            z: pz,
            sx: 1.25,
            sy: 0.11,
            sz: 0.11,
            rotY: yaw,
          });
          buckets.crossArm.push({
            x: px,
            y: armY - 0.45,
            z: pz,
            sx: 0.9,
            sy: 0.09,
            sz: 0.09,
            rotY: yaw,
          });
          // 3 Ceramic insulators on upper cross-arm
          for (const off of [-0.48, 0, 0.48]) {
            buckets.insulator.push({
              x: px + s.nx * off,
              y: armY + 0.11,
              z: pz + s.nz * off,
              sx: 0.09,
              sy: 0.14,
              sz: 0.09,
              rotY: yaw,
            });
          }
          // Utility transformer box on every 2nd pole
          if (idx % 2 === 1) {
            buckets.transformer.push({
              x: px + s.nx * 0.2 * sideSign,
              y: baseY + 2.65,
              z: pz + s.nz * 0.2 * sideSign,
              sx: 0.3,
              sy: 0.42,
              sz: 0.26,
              rotY: yaw,
            });
          }

          anchors.push({
            x: px,
            y: baseY,
            z: pz,
            nx: s.nx,
            nz: s.nz,
            topY: armY + 0.16,
          });
        });

        if (road.hasCatenaryWires) {
          buildCatenaryChain(anchors);
        }
      }
    }

    // 2. Side Utility Pipelines (Dual parallel metallic conduits + support brackets & warning collars)
    if (road.hasSidePipes) {
      const pipeOffset = halfW + 0.36;
      for (const sideSign of sides) {
        for (let i = 0; i < road.points.length - 1; i++) {
          const a = road.points[i];
          const b = road.points[i + 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const segLen = Math.hypot(dx, dz);
          if (segLen < 0.25) continue;
          const tx = dx / segLen;
          const tz = dz / segLen;
          const nx = -tz;
          const nz = tx;
          const yaw = Math.atan2(tx, tz);

          const mx = (a.x + b.x) * 0.5 + nx * pipeOffset * sideSign;
          const mz = (a.z + b.z) * 0.5 + nz * pipeOffset * sideSign;
          const baseY = getSurfaceY(Math.round(mx), Math.round(mz));

          // Main steel conduit
          buckets.steelPipe.push({
            x: mx,
            y: baseY + 0.14,
            z: mz,
            sx: 0.13,
            sy: 0.13,
            sz: segLen,
            rotY: yaw,
          });
          // Parallel copper-rust auxiliary pipe
          buckets.copperPipe.push({
            x: mx + nx * 0.19 * sideSign,
            y: baseY + 0.1,
            z: mz + nz * 0.19 * sideSign,
            sx: 0.09,
            sy: 0.09,
            sz: segLen,
            rotY: yaw,
          });

          // Periodic support brackets & junction collars along the segment
          const steps = Math.max(2, Math.floor(segLen / 3.2));
          for (let sIdx = 0; sIdx <= steps; sIdx++) {
            const frac = sIdx / steps;
            const bx = a.x + dx * frac + nx * (pipeOffset + 0.08) * sideSign;
            const bz = a.z + dz * frac + nz * (pipeOffset + 0.08) * sideSign;
            const by = getSurfaceY(Math.round(bx), Math.round(bz));
            buckets.bracket.push({
              x: bx,
              y: by + 0.1,
              z: bz,
              sx: 0.42,
              sy: 0.18,
              sz: 0.14,
              rotY: yaw,
            });
            if (sIdx === 0 || sIdx === steps) {
              buckets.amberCollar.push({
                x: a.x + dx * frac + nx * pipeOffset * sideSign,
                y: by + 0.15,
                z: a.z + dz * frac + nz * pipeOffset * sideSign,
                sx: 0.2,
                sy: 0.2,
                sz: 0.2,
                rotY: yaw,
              });
            }
          }
        }
      }
    }

    // 3. Roadside Streetlights / Industrial Tripod Mining Floodlights
    if (road.hasStreetLights) {
      const lampSpacing = road.roadType === 'mine_track' ? 7 : 8;
      const samples = samplePolyline(road.points, lampSpacing, false);
      const lampOffset = halfW + 0.65;
      const lampSide = road.utilitySide === 'right' ? 1 : -1;

      samples.forEach((s) => {
        const lx = s.x + s.nx * lampOffset * lampSide;
        const lz = s.z + s.nz * lampOffset * lampSide;
        const baseY = getSurfaceY(Math.round(lx), Math.round(lz));
        const yaw = Math.atan2(s.tx, s.tz);

        if (road.roadType === 'mine_track') {
          // Industrial Tripod Floodlight (like Image 3!)
          buckets.amberCollar.push({
            x: lx,
            y: baseY + 0.18,
            z: lz,
            sx: 0.48,
            sy: 0.12,
            sz: 0.48,
            rotY: yaw,
          });
          buckets.bollard.push({
            x: lx,
            y: baseY + 1.05,
            z: lz,
            sx: 0.1,
            sy: 1.9,
            sz: 0.1,
            rotY: yaw,
          });
          // Twin bright yellow-white halogen panels
          buckets.lampHead.push({
            x: lx - s.nx * 0.12 * lampSide,
            y: baseY + 2.05,
            z: lz - s.nz * 0.12 * lampSide,
            sx: 0.16,
            sy: 0.28,
            sz: 0.46,
            rotY: yaw,
          });
        } else {
          // Colony / Highway Street Lamp Post
          buckets.bollard.push({
            x: lx,
            y: baseY + 1.45,
            z: lz,
            sx: 0.12,
            sy: 2.9,
            sz: 0.12,
            rotY: yaw,
          });
          buckets.bollard.push({
            x: lx - s.nx * 0.32 * lampSide,
            y: baseY + 2.86,
            z: lz - s.nz * 0.32 * lampSide,
            sx: 0.66,
            sy: 0.1,
            sz: 0.12,
            rotY: yaw,
          });
          buckets.lampHead.push({
            x: lx - s.nx * 0.55 * lampSide,
            y: baseY + 2.78,
            z: lz - s.nz * 0.55 * lampSide,
            sx: 0.28,
            sy: 0.1,
            sz: 0.22,
            rotY: yaw,
          });
        }
      });
    }

    // 4. Guardrails / Safety Bollards
    if (road.hasGuardRails) {
      const samples = samplePolyline(road.points, 2.4, true);
      const railOff = halfW + 0.12;
      for (const sideSign of [-1, 1]) {
        samples.forEach((s) => {
          const bx = s.x + s.nx * railOff * sideSign;
          const bz = s.z + s.nz * railOff * sideSign;
          const baseY = getSurfaceY(Math.round(bx), Math.round(bz));
          const yaw = Math.atan2(s.tx, s.tz);
          buckets.bollard.push({
            x: bx,
            y: baseY + 0.24,
            z: bz,
            sx: 0.12,
            sy: 0.46,
            sz: 0.12,
            rotY: yaw,
          });
          buckets.amberCollar.push({
            x: bx,
            y: baseY + 0.42,
            z: bz,
            sx: 0.14,
            sy: 0.09,
            sz: 0.14,
            rotY: yaw,
          });
        });
      }
    }

    // 5. Steel Mine Rails & Timber Sleepers for `mine_track`
    if (road.roadType === 'mine_track') {
      const sleeperSamples = samplePolyline(road.points, 0.85, true);
      sleeperSamples.forEach((s) => {
        const baseY = getSurfaceY(Math.round(s.x), Math.round(s.z));
        const yaw = Math.atan2(s.tx, s.tz);
        buckets.sleeper.push({
          x: s.x,
          y: baseY + 0.035,
          z: s.z,
          sx: 1.25,
          sy: 0.06,
          sz: 0.18,
          rotY: yaw,
        });
      });

      for (let i = 0; i < road.points.length - 1; i++) {
        const a = road.points[i];
        const b = road.points[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.2) continue;
        const tx = dx / segLen;
        const tz = dz / segLen;
        const nx = -tz;
        const nz = tx;
        const yaw = Math.atan2(tx, tz);
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        const baseY = getSurfaceY(Math.round(mx), Math.round(mz));

        for (const gauge of [-0.42, 0.42]) {
          buckets.railSteel.push({
            x: mx + nx * gauge,
            y: baseY + 0.09,
            z: mz + nz * gauge,
            sx: 0.08,
            sy: 0.07,
            sz: segLen,
            rotY: yaw,
          });
        }
      }
    }
  }

  // Stamp all collected road infrastructure parts into compact low-poly Gouraud InstancedMeshes
  const dummy = new THREE.Object3D();
  const commitBucket = (
    list: BoxStamp[],
    geo: THREE.BufferGeometry,
    mat: THREE.MeshLambertMaterial,
    castShadow = true
  ) => {
    if (list.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    im.castShadow = castShadow;
    im.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(b.sx, b.sy, b.sz);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
    disposables.push(im);
  };

  commitBucket(buckets.poleWood, unitPole, poleWoodMat, true);
  commitBucket(buckets.crossArm, unitBox, crossArmMat, true);
  commitBucket(buckets.insulator, unitInsulator, insulatorMat, false);
  commitBucket(buckets.transformer, unitBox, transformerMat, true);
  commitBucket(buckets.steelPipe, unitPipe, steelPipeMat, true);
  commitBucket(buckets.copperPipe, unitPipe, copperPipeMat, true);
  commitBucket(buckets.bracket, unitBox, bracketMat, true);
  commitBucket(buckets.amberCollar, unitPole, amberCollarMat, false);
  commitBucket(buckets.lampHead, unitBox, lampHeadMat, false);
  commitBucket(buckets.railSteel, unitBox, railSteelMat, true);
  commitBucket(buckets.sleeper, unitBox, sleeperMat, false);
  commitBucket(buckets.bollard, unitPole, bollardMat, true);

  return {
    group,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
