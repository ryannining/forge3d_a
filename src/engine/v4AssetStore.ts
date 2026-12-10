import * as THREE from 'three';
import {
  AssetV4Blueprint,
  CompiledV4Asset,
  V4AssetCategory,
  V4RigKind,
  compileV4Blueprint,
  disposeCompiledV4Asset,
} from './v4MeshEngine';
import {
  V4AnimState,
  createV4AnimRuntime,
  stepV4Animation,
} from './animationEngineV4';
import type { GameObjectMeta, MicroVoxelRig, ObjectCategory } from './voxelObjectCatalog';
import type { ObjectAnimId, RigKind } from './animationEngineV3';

/**
 * Live in-memory registry for active project V4 Smooth PBR/Gouraud assets.
 * Synced automatically with OBJECT_DATABASE and createMicroVoxelRig so any
 * V4 asset created in Asset Studio V4 or loaded from a Genre Preset works
 * directly in the 3D Playtest World and 2D Map Editor.
 */

const v4Store = new Map<string, AssetV4Blueprint>();
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* ignore */
    }
  });
}

export function subscribeV4Assets(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setProjectV4Assets(list: AssetV4Blueprint[]): void {
  v4Store.clear();
  for (const bp of list) {
    if (bp && bp.id) {
      v4Store.set(bp.id, bp);
    }
  }
  notify();
}

export function upsertV4Asset(bp: AssetV4Blueprint): AssetV4Blueprint {
  v4Store.set(bp.id, bp);
  notify();
  return bp;
}

export function removeV4Asset(id: string): boolean {
  const ok = v4Store.delete(id);
  if (ok) notify();
  return ok;
}

export function getV4Asset(id: string): AssetV4Blueprint | undefined {
  return v4Store.get(id);
}

export function getAllV4Assets(): AssetV4Blueprint[] {
  return Array.from(v4Store.values());
}

function mapCategoryToCatalog(cat: V4AssetCategory, bp?: AssetV4Blueprint): ObjectCategory {
  switch (cat) {
    case 'character':
      return 'character';
    case 'creature':
      return 'fauna';
    case 'flora':
      return 'flora';
    case 'building':
      return 'building';
    case 'weapon':
      return 'weapon';
    case 'vehicle':
      return 'building';
    case 'prop': {
      const hint = `${bp?.id ?? ''} ${bp?.name ?? ''} ${bp?.description ?? ''}`.toLowerCase();
      if (/(potion|elixir|bread|ration|med|kit|stim|tonic|cell|flask|herb|heal|bandage|food|salve|booster)/.test(hint)) {
        return 'item';
      }
      if (/(rock|stone|boulder|ore|crystal|mineral|obsidian|ruin|pillar|statue|log|barrel|crate)/.test(hint)) {
        return 'rock';
      }
      return 'item';
    }
    default:
      return 'item';
  }
}

function mapRigKindToV3(rig: V4RigKind): RigKind {
  switch (rig) {
    case 'biped':
    case 'mech':
      return 'biped';
    case 'quadruped':
      return 'quadruped';
    case 'reptile':
      return 'reptile';
    case 'serpent':
      return 'serpent';
    case 'bird_flying':
      return 'bird_flying';
    case 'bird_ground':
      return 'bird_ground';
    case 'insect_hexapod':
      return 'insect_hexapod';
    case 'vegetation':
      return 'vegetation';
    default:
      return 'prop_static';
  }
}

function mapAnimIdToV4State(animId: ObjectAnimId | string): V4AnimState {
  const a = String(animId || 'idle').toLowerCase();
  if (a.includes('run') || a.includes('sprint')) return 'run';
  if (a.includes('walk') || a.includes('move') || a.includes('patrol')) return 'walk';
  if (a.includes('attack') || a.includes('slash') || a.includes('shoot') || a.includes('fire') || a.includes('throw')) return 'attack';
  if (a.includes('aim') || a.includes('guard') || a.includes('block')) return 'aim';
  if (a.includes('cast') || a.includes('scan') || a.includes('heal')) return 'cast';
  if (a.includes('hit') || a.includes('hurt') || a.includes('damage')) return 'hit';
  if (a.includes('death') || a.includes('die') || a.includes('ko')) return 'death';
  if (a.includes('jump')) return 'jump';
  if (a.includes('fly') || a.includes('hover')) return 'fly';
  if (a.includes('interact') || a.includes('talk') || a.includes('mine')) return 'interact';
  return 'idle';
}

export function v4BlueprintToCatalogMeta(bp: AssetV4Blueprint): GameObjectMeta {
  const cat = mapCategoryToCatalog(bp.category, bp);
  const rig = mapRigKindToV3(bp.rigKind);
  const hasLights = bp.parts.some((p) => Boolean(p.emissive && p.emissiveAnim));
  return {
    id: bp.id,
    category: cat,
    rigKind: rig,
    hasAnimatedLights: hasLights,
    nameId: bp.name,
    nameEn: bp.name,
    biome: 'all',
    animations: ['idle', 'walk', 'run', 'battle_slash', 'work'],
    angles: 8,
    voxelScale: 1,
    approxVoxels: Math.max(120, bp.parts.length * 96),
    descriptionId: bp.description || `Aset 3D V4 Smooth (${bp.shadingMode.toUpperCase()})`,
    descriptionEn: bp.description || `V4 Smooth 3D Asset (${bp.shadingMode.toUpperCase()})`,
  };
}

/** Build a MicroVoxelRig-compatible wrapper around a CompiledV4Asset for the 3D Playtest Engine. */
export function buildV4MicroVoxelRig(bp: AssetV4Blueprint): MicroVoxelRig {
  const compiled: CompiledV4Asset = compileV4Blueprint(bp);
  const runtime = createV4AnimRuntime('idle');
  let lastTime = -1;

  return {
    id: bp.id,
    group: compiled.root,
    voxelCount: compiled.triangleCount,
    weaponMount: compiled.weaponMount,
    handedness: compiled.handedness,
    animate: (anim: ObjectAnimId, time: number) => {
      const dt = lastTime < 0 ? 0.016 : Math.min(0.05, Math.max(0.001, time - lastTime));
      lastTime = time;
      runtime.state = mapAnimIdToV4State(anim);
      stepV4Animation(compiled, runtime, dt);
    },
    dispose: () => {
      disposeCompiledV4Asset(compiled);
    },
  };
}
