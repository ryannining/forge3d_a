import * as THREE from 'three';
import type { ObjectAnimId, RigKind } from './animationEngineV3';
import {
  buildV4MicroVoxelRig,
  getAllV4Assets,
  getV4Asset,
  subscribeV4Assets,
  v4BlueprintToCatalogMeta,
} from './v4AssetStore';
import type { AssetV4Blueprint, V4MeshPart } from './v4MeshEngine';

export type { ObjectAnimId, RigKind } from './animationEngineV3';
export type ObjectCategory = 'character' | 'fauna' | 'building' | 'flora' | 'rock' | 'weapon' | 'item';

// ============================================================================
// FOOTPRINT (BOUNDING BOX) — diturunkan langsung dari aset V4 proyek aktif
// ============================================================================

export interface ObjectFootprint {
  /** Setengah lebar pada sumbu X dunia (tile) */
  halfW: number;
  /** Setengah kedalaman pada sumbu Z dunia (tile) */
  halfD: number;
}

/** Perkiraan setengah ekstrem XZ satu part (meter ≈ tile). */
function partHalfExtents(p: V4MeshPart): { hx: number; hz: number } | null {
  if (
    typeof p.x0 === 'number' &&
    typeof p.z0 === 'number' &&
    typeof p.x1 === 'number' &&
    typeof p.z1 === 'number'
  ) {
    return {
      hx: Math.max(Math.abs(p.x0), Math.abs(p.x1)),
      hz: Math.max(Math.abs(p.z0), Math.abs(p.z1)),
    };
  }
  if (
    typeof p.cx === 'number' &&
    typeof p.cz === 'number' &&
    typeof p.sx === 'number' &&
    typeof p.sz === 'number'
  ) {
    return { hx: Math.max(0.05, Math.abs(p.sx) * 0.5), hz: Math.max(0.05, Math.abs(p.sz) * 0.5) };
  }
  switch (p.kind) {
    case 'lathe': {
      const rings = p.rings ?? [];
      let rx = 0;
      let rz = 0;
      for (const r of rings) {
        rx = Math.max(rx, r.rx ?? 0);
        rz = Math.max(rz, r.rz ?? r.rx ?? 0);
      }
      return {
        hx: Math.max(0.05, rx + Math.abs(p.cx ?? 0)),
        hz: Math.max(0.05, rz + Math.abs(p.cz ?? 0)),
      };
    }
    case 'tube': {
      const pts = p.points ?? [];
      let hx = 0;
      let hz = 0;
      for (const pt of pts) {
        const rr = Math.max(pt.rx ?? pt.r ?? 0, pt.rz ?? pt.r ?? 0);
        hx = Math.max(hx, Math.abs(pt.x) + rr);
        hz = Math.max(hz, Math.abs(pt.z) + rr);
      }
      return { hx: Math.max(0.05, hx), hz: Math.max(0.05, hz) };
    }
    case 'extrude': {
      const contour = p.contour ?? p.shape ?? [];
      let hx = 0;
      let hz = 0;
      for (const [u, v] of contour) {
        hx = Math.max(hx, Math.abs(u));
        hz = Math.max(hz, Math.abs(v));
      }
      const axis = p.axis ?? 'y';
      const depthHalf = (p.depth ?? 0.5) * 0.5;
      if (axis === 'x') hx = Math.max(hx, depthHalf);
      else if (axis === 'z') hz = Math.max(hz, depthHalf);
      return { hx: Math.max(0.05, hx), hz: Math.max(0.05, hz) };
    }
    case 'capsule': {
      const r = p.radius ?? 0.5;
      return { hx: r, hz: r };
    }
    case 'ellipsoid':
      return { hx: p.rx ?? 0.5, hz: p.rz ?? p.rx ?? 0.5 };
    case 'roundedBox':
    case 'beveledBox':
    case 'box':
      return { hx: (p.w ?? 0.5) / 2, hz: (p.d ?? 0.5) / 2 };
    case 'taperedBox': {
      const w = Math.max(p.wBot ?? 0, p.wTop ?? 0);
      const d = Math.max(p.dBot ?? 0, p.dTop ?? 0);
      return { hx: w / 2, hz: d / 2 };
    }
    case 'cylinder':
    case 'cone': {
      const r = Math.max(p.rBot ?? p.r ?? 0, p.rTop ?? p.r ?? 0);
      return { hx: r, hz: r };
    }
    case 'torus':
      return {
        hx: (p.radius ?? 1) + (p.tubeRadius ?? 0.3),
        hz: (p.radius ?? 1) + (p.tubeRadius ?? 0.3),
      };
    case 'blade':
      return {
        hx: Math.max(p.bladeWidth ?? 0.5, p.bladeThickness ?? 0.1) / 2,
        hz: (p.bladeLength ?? 1) / 2,
      };
    case 'ribbon':
      return { hx: (p.widthTop ?? 1) / 2, hz: (p.length ?? 1) / 2 };
    case 'frond':
      return { hx: p.width ?? 0.6, hz: p.length ?? 1.2 };
    default:
      return null;
  }
}

/** Hitung footprint XZ dari blueprint aset V4 (maksimum seluruh part + offset). */
function computeBlueprintXZFootprint(bp: AssetV4Blueprint): ObjectFootprint {
  let halfW = bp.category === 'building' ? 1.15 : 0.65;
  let halfD = bp.category === 'building' ? 1.15 : 0.65;
  for (const part of bp.parts ?? []) {
    const he = partHalfExtents(part);
    if (!he) continue;
    const ox = Math.abs(part.pos?.[0] ?? 0) * Math.abs(part.scale?.[0] ?? 1);
    const oz = Math.abs(part.pos?.[2] ?? 0) * Math.abs(part.scale?.[2] ?? 1);
    halfW = Math.max(halfW, he.hx + ox);
    halfD = Math.max(halfD, he.hz + oz);
  }
  const s = bp.scaleMeters && bp.scaleMeters > 0 ? bp.scaleMeters : 1;
  return { halfW: halfW * s, halfD: halfD * s };
}

/** Footprint asli sebuah objek proyek (tile), diturunkan langsung dari V4 blueprint. */
export function getObjectFootprint(objectId: string): ObjectFootprint {
  const bp = getV4Asset(objectId);
  if (bp) return computeBlueprintXZFootprint(bp);
  return { halfW: 0.75, halfD: 0.75 };
}

export interface GameObjectMeta {
  id: string;
  category: ObjectCategory;
  rigKind?: RigKind;
  hasAnimatedLights?: boolean;
  nameId: string;
  nameEn: string;
  biome: 'colony' | 'dunes' | 'cave' | 'all';
  animations: ObjectAnimId[];
  angles: number;
  voxelScale: number;
  approxVoxels: number;
  occluder?: boolean;
  descriptionId: string;
  descriptionEn: string;
}

export interface RawVoxel {
  x: number;
  y: number;
  z: number;
  color: number;
  emissive?: boolean;
  glass?: boolean;
}

export interface MicroVoxelRig {
  id: string;
  group: THREE.Group;
  /** Triangle / polygon count of the low-poly mesh */
  voxelCount: number;
  animate: (anim: ObjectAnimId, time: number) => void;
  setFadeOpacity?: (opacity: number) => void;
  weaponMount?: THREE.Object3D;
  handedness?: 'right' | 'left';
  bodyPivot?: THREE.Object3D;
  dispose: () => void;
}

/**
 * Live catalog strictly populated from active project's V4 assets (`project.assetsV4`).
 * Zero hardcoded built-ins, zero Mars defaults, zero legacy localStorage packs.
 */
export const OBJECT_DATABASE: GameObjectMeta[] = [];

export function hasProjectAsset(id: string): boolean {
  return Boolean(id && getV4Asset(id));
}

export function syncCustomObjectsIntoDatabase(): void {
  OBJECT_DATABASE.length = 0;
  const seen = new Set<string>();
  for (const v4 of getAllV4Assets()) {
    if (!v4 || !v4.id || seen.has(v4.id)) continue;
    OBJECT_DATABASE.push(v4BlueprintToCatalogMeta(v4));
    seen.add(v4.id);
  }
}

syncCustomObjectsIntoDatabase();
subscribeV4Assets(syncCustomObjectsIntoDatabase);

/**
 * Neutral lightweight geometric explorer marker used ONLY when launching
 * "Uji di Dunia 2.5D [B]" on an empty project that has zero character V4 assets.
 */
export function createNeutralExplorerRig(id = '__explorer_proxy'): MicroVoxelRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    roughness: 0.45,
    metalness: 0.18,
    flatShading: true,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.35,
    metalness: 0.25,
    flatShading: true,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.1,
  });

  const baseGeo = new THREE.CylinderGeometry(0.24, 0.3, 0.12, 8);
  const baseMesh = new THREE.Mesh(baseGeo, trimMat);
  baseMesh.position.y = 0.06;
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  bodyPivot.add(baseMesh);

  const torsoGeo = new THREE.CapsuleGeometry(0.22, 0.54, 4, 8);
  const torsoMesh = new THREE.Mesh(torsoGeo, bodyMat);
  torsoMesh.position.y = 0.62;
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  bodyPivot.add(torsoMesh);

  const visorGeo = new THREE.BoxGeometry(0.24, 0.1, 0.12);
  const visorMesh = new THREE.Mesh(visorGeo, beaconMat);
  visorMesh.position.set(0, 0.92, 0.2);
  bodyPivot.add(visorMesh);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(-0.28, 0.64, 0.18);
  bodyPivot.add(weaponMount);

  const geos = [baseGeo, torsoGeo, visorGeo];
  const mats = [bodyMat, trimMat, beaconMat];

  return {
    id,
    group: root,
    voxelCount: 96,
    bodyPivot,
    weaponMount,
    handedness: 'right',
    animate(anim, t) {
      if (anim === 'walk' || anim === 'run') {
        const speed = anim === 'run' ? 11.8 : 8.4;
        bodyPivot.position.y = Math.abs(Math.sin(t * speed)) * 0.08;
        bodyPivot.rotation.z = Math.sin(t * speed * 0.5) * 0.06;
      } else {
        bodyPivot.position.y = Math.sin(t * 2.2) * 0.025;
        bodyPivot.rotation.z = 0;
      }
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

function createEmptyMissingRig(id: string): MicroVoxelRig {
  const group = new THREE.Group();
  return {
    id,
    group,
    voxelCount: 0,
    animate: () => {},
    dispose: () => {},
  };
}

// =========================================================================
// UNIFIED PROJECT-ONLY RIG FACTORY
// Resolves strictly from active project's V4 assets (`project.assetsV4`).
// Never falls back to hardcoded built-in Mars characters, buildings, or props.
// =========================================================================
export function createMicroVoxelRig(id: string): MicroVoxelRig {
  if (!id || id === '__explorer_proxy') {
    return createNeutralExplorerRig(id || '__explorer_proxy');
  }
  const v4Bp = getV4Asset(id);
  if (v4Bp) {
    return buildV4MicroVoxelRig(v4Bp);
  }
  return createEmptyMissingRig(id);
}
