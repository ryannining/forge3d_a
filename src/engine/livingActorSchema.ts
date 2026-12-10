import type { RigKind } from './animationEngineV3';
import type { ObjectAnimId } from './voxelObjectCatalog';

export type LivingActorMode =
  | 'patrol_loop'
  | 'patrol_pingpong'
  | 'guard_post'
  | 'wander_zone'
  | 'orbit_sky'
  | 'work_station'
  | 'follow_player';

export type LivingActorFaction = 'friendly' | 'neutral' | 'wildlife';

export interface LivingActorWaypoint {
  x: number;
  z: number;
  /** Seconds to pause at this waypoint before moving to the next */
  waitSec?: number;
  /** Animation to play while pausing at this waypoint */
  anim?: ObjectAnimId;
  /** Optional facing angle in degrees while pausing */
  lookAtDeg?: number;
}

export interface LivingActorBehaviorPlan {
  mode: LivingActorMode;
  summaryId: string;
  summaryEn: string;
  speed: number; // tiles/sec (0.8 .. 4.5)
  isRunning?: boolean;
  waypoints: LivingActorWaypoint[];
  wanderRadius: number; // tiles (2 .. 18)
  altitudeOffset: number; // meters above ground (0 for ground, 2.5..5.5 for flyers)
  idleAnim: ObjectAnimId;
  moveAnim: ObjectAnimId;
  faction: LivingActorFaction;
  barkLines: string[];
}

export interface PlacedLivingActor {
  id: string;
  /** Matches OBJECT_DATABASE id (built-in or custom Studio model!) */
  objectId: string;
  /** Display name e.g. "ROBOT 1" */
  name: string;
  /** Anchor / spawn position in world tiles */
  x: number;
  z: number;
  rotY: number;
  /** User's free-text role prompt e.g. "tugas menjaga koloni A" */
  rolePrompt: string;
  /** AI-compiled or manually edited autonomous behavior plan */
  plan: LivingActorBehaviorPlan;
  /** True once compiled by Gemini AI */
  aiGenerated?: boolean;
}

export const ALL_LIVING_ACTOR_MODES: LivingActorMode[] = [
  'patrol_loop',
  'patrol_pingpong',
  'guard_post',
  'wander_zone',
  'orbit_sky',
  'work_station',
  'follow_player',
];

export const LIVING_MODE_LABELS: Record<
  LivingActorMode,
  { id: string; en: string; color: string }
> = {
  patrol_loop: { id: 'Patroli Keliling', en: 'Loop Patrol', color: '#38bdf8' },
  patrol_pingpong: { id: 'Mondar-Mandir', en: 'Back-and-Forth Patrol', color: '#22d3ee' },
  guard_post: { id: 'Jaga Pos', en: 'Guard Post', color: '#f59e0b' },
  wander_zone: { id: 'Jelajah Area', en: 'Zone Wander', color: '#4ade80' },
  orbit_sky: { id: 'Terbang Mengitari', en: 'Aerial Orbit', color: '#a78bfa' },
  work_station: { id: 'Bekerja / Tugas', en: 'Work Station', color: '#fb923c' },
  follow_player: { id: 'Ikuti Pemain', en: 'Follow Player', color: '#f472b6' },
};

const VALID_IDLE_ANIMS: ObjectAnimId[] = [
  'idle',
  'idle_look',
  'idle_stretch',
  'work',
  'crouch',
  'jump',
  'battle_aim',
  'peck',
  'attack',
  'pulse',
];

const VALID_MOVE_ANIMS: ObjectAnimId[] = [
  'walk',
  'run',
  'skitter',
  'fly',
  'slither',
  'hop',
];

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function defaultMoveAnimForRig(rigKind?: RigKind): ObjectAnimId {
  switch (rigKind) {
    case 'insect_hexapod':
      return 'skitter';
    case 'bird_flying':
      return 'fly';
    case 'serpent':
      return 'slither';
    case 'bird_ground':
      return 'hop';
    default:
      return 'walk';
  }
}

export function defaultIdleAnimForRig(rigKind?: RigKind): ObjectAnimId {
  switch (rigKind) {
    case 'bird_ground':
      return 'peck';
    case 'bird_flying':
      return 'fly';
    case 'biped':
      return 'idle_look';
    default:
      return 'idle';
  }
}

/**
 * Generates an immediate sensible baseline behavior plan when placing an actor
 * before or without invoking AI compilation.
 */
export function buildDefaultBehaviorPlan(
  anchorX: number,
  anchorZ: number,
  rigKind?: RigKind,
  rolePrompt?: string
): LivingActorBehaviorPlan {
  const moveAnim = defaultMoveAnimForRig(rigKind);
  const idleAnim = defaultIdleAnimForRig(rigKind);
  const isFlyer = rigKind === 'bird_flying';
  const isWildlife =
    rigKind === 'quadruped' ||
    rigKind === 'reptile' ||
    rigKind === 'serpent' ||
    rigKind === 'bird_flying' ||
    rigKind === 'bird_ground' ||
    rigKind === 'insect_hexapod';

  if (isFlyer) {
    return {
      mode: 'orbit_sky',
      summaryId: rolePrompt?.trim() || 'Terbang mengitari area sekitar titik penempatan.',
      summaryEn: rolePrompt?.trim() || 'Soars in a smooth aerial circle around the spawn area.',
      speed: 2.6,
      isRunning: false,
      waypoints: [
        { x: Math.round(anchorX + 6), z: Math.round(anchorZ), waitSec: 0, anim: 'fly' },
        { x: Math.round(anchorX), z: Math.round(anchorZ + 6), waitSec: 0, anim: 'fly' },
        { x: Math.round(anchorX - 6), z: Math.round(anchorZ), waitSec: 0, anim: 'fly' },
        { x: Math.round(anchorX), z: Math.round(anchorZ - 6), waitSec: 0, anim: 'fly' },
      ],
      wanderRadius: 7,
      altitudeOffset: 3.4,
      idleAnim: 'fly',
      moveAnim: 'fly',
      faction: 'wildlife',
      barkLines: ['Mengitari langit Mars...'],
    };
  }

  if (isWildlife) {
    return {
      mode: 'wander_zone',
      summaryId: rolePrompt?.trim() || 'Berkeliaran alami di sekitar zona penempatan.',
      summaryEn: rolePrompt?.trim() || 'Wanders organically around its spawn territory.',
      speed: rigKind === 'insect_hexapod' ? 2.1 : 1.7,
      isRunning: false,
      waypoints: [
        { x: Math.round(anchorX), z: Math.round(anchorZ), waitSec: 1.5, anim: idleAnim },
        { x: Math.round(anchorX + 4), z: Math.round(anchorZ + 2), waitSec: 1.8, anim: idleAnim },
        { x: Math.round(anchorX - 3), z: Math.round(anchorZ + 3), waitSec: 1.4, anim: idleAnim },
      ],
      wanderRadius: 6,
      altitudeOffset: 0,
      idleAnim,
      moveAnim,
      faction: 'wildlife',
      barkLines: ['Mengendus area sekitar...'],
    };
  }

  // Default humanoid/robot patrol ping-pong around anchor
  return {
    mode: 'patrol_pingpong',
    summaryId: rolePrompt?.trim() || 'Berpatroli mondar-mandir menjaga sektor sekitar.',
    summaryEn: rolePrompt?.trim() || 'Patrols back and forth watching the nearby sector.',
    speed: 1.85,
    isRunning: false,
    waypoints: [
      { x: Math.round(anchorX - 4), z: Math.round(anchorZ), waitSec: 1.8, anim: 'idle_look' },
      { x: Math.round(anchorX + 4), z: Math.round(anchorZ), waitSec: 1.8, anim: 'idle_look' },
    ],
    wanderRadius: 6,
    altitudeOffset: 0,
    idleAnim: 'idle_look',
    moveAnim: 'walk',
    faction: 'friendly',
    barkLines: ['Sektor aman, patroli dilanjutkan.', 'Memindai area sekitar...'],
  };
}

/**
 * Validates and normalizes raw AI JSON (or user-imported JSON) into a safe,
 * runtime-executable LivingActorBehaviorPlan.
 */
export function normalizeBehaviorPlan(
  raw: unknown,
  anchorX: number,
  anchorZ: number,
  rigKind?: RigKind,
  rolePrompt?: string
): LivingActorBehaviorPlan {
  const base = buildDefaultBehaviorPlan(anchorX, anchorZ, rigKind, rolePrompt);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  const mode: LivingActorMode = ALL_LIVING_ACTOR_MODES.includes(obj.mode as LivingActorMode)
    ? (obj.mode as LivingActorMode)
    : base.mode;

  const isFlyer = rigKind === 'bird_flying' || mode === 'orbit_sky';
  const speed = clampNum(obj.speed, 0.75, 4.4, base.speed);
  const isRunning = Boolean(obj.isRunning ?? speed >= 3.0);
  const wanderRadius = clampNum(obj.wanderRadius, 2, 22, base.wanderRadius);
  const altitudeOffset = isFlyer
    ? clampNum(obj.altitudeOffset, 1.8, 6.5, 3.4)
    : clampNum(obj.altitudeOffset, 0, 2.5, 0);

  const idleAnim: ObjectAnimId = VALID_IDLE_ANIMS.includes(obj.idleAnim as ObjectAnimId)
    ? (obj.idleAnim as ObjectAnimId)
    : base.idleAnim;

  const moveAnim: ObjectAnimId = VALID_MOVE_ANIMS.includes(obj.moveAnim as ObjectAnimId)
    ? (obj.moveAnim as ObjectAnimId)
    : isRunning && (!rigKind || rigKind === 'biped')
    ? 'run'
    : base.moveAnim;

  const faction: LivingActorFaction =
    obj.faction === 'friendly' || obj.faction === 'neutral' || obj.faction === 'wildlife'
      ? obj.faction
      : base.faction;

  const rawWps = Array.isArray(obj.waypoints) ? obj.waypoints : [];
  const waypoints: LivingActorWaypoint[] = [];
  for (const w of rawWps) {
    if (!w || typeof w !== 'object') continue;
    const wObj = w as Record<string, unknown>;
    const wx = Math.round(clampNum(wObj.x, anchorX - 90, anchorX + 90, anchorX) * 10) / 10;
    const wz = Math.round(clampNum(wObj.z, anchorZ - 90, anchorZ + 90, anchorZ) * 10) / 10;
    const waitSec = clampNum(wObj.waitSec, 0, 12, mode === 'orbit_sky' ? 0 : 1.5);
    const anim: ObjectAnimId = VALID_IDLE_ANIMS.includes(wObj.anim as ObjectAnimId)
      ? (wObj.anim as ObjectAnimId)
      : idleAnim;
    const lookAtDeg =
      wObj.lookAtDeg !== undefined && Number.isFinite(Number(wObj.lookAtDeg))
        ? Number(wObj.lookAtDeg)
        : undefined;
    waypoints.push({ x: wx, z: wz, waitSec, anim, lookAtDeg });
    if (waypoints.length >= 12) break;
  }

  // Ensure patrol modes always have at least 2 distinct waypoints
  if (
    (mode === 'patrol_loop' || mode === 'patrol_pingpong') &&
    waypoints.length < 2
  ) {
    waypoints.length = 0;
    waypoints.push(
      { x: Math.round(anchorX - 5), z: Math.round(anchorZ), waitSec: 1.8, anim: idleAnim },
      { x: Math.round(anchorX + 5), z: Math.round(anchorZ), waitSec: 1.8, anim: idleAnim }
    );
  } else if (waypoints.length === 0) {
    waypoints.push({ x: Math.round(anchorX), z: Math.round(anchorZ), waitSec: 2.0, anim: idleAnim });
  }

  const summaryId =
    typeof obj.summaryId === 'string' && obj.summaryId.trim().length > 0
      ? obj.summaryId.trim().slice(0, 160)
      : base.summaryId;
  const summaryEn =
    typeof obj.summaryEn === 'string' && obj.summaryEn.trim().length > 0
      ? obj.summaryEn.trim().slice(0, 160)
      : base.summaryEn;

  const barkLines = Array.isArray(obj.barkLines)
    ? obj.barkLines
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 90))
        .slice(0, 4)
    : base.barkLines;

  return {
    mode,
    summaryId,
    summaryEn,
    speed,
    isRunning,
    waypoints,
    wanderRadius,
    altitudeOffset,
    idleAnim,
    moveAnim,
    faction,
    barkLines: barkLines.length > 0 ? barkLines : base.barkLines,
  };
}
