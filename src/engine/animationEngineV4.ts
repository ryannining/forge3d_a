import * as THREE from 'three';
import type { CompiledV4Asset, V4CustomAnimationClip, V4EmissiveTrackRuntime, V4Handedness, V4RigKind } from './v4MeshEngine';

/**
 * ForgeCraft 3D — Hierarchical Skeletal & Secondary-Motion Animation Engine V4
 *
 * Driven by the true parent -> child bone hierarchy from `v4RigTaxonomy.ts` +
 * `3d_gen_v4`'s anatomical pose math with smooth exponential damping (`THREE.MathUtils.damp`).
 * Because child limbs/heads/hands/feet inherit their parent bone's transform and
 * root locomotion drives `asset.motionRoot`, limbs stay locked to their joints across
 * every animation state (idle, walk, run, attack, aim, cast, interact, hit, death, jump, fly).
 */

export type V4AnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'attack'
  | 'aim'
  | 'cast'
  | 'interact'
  | 'hit'
  | 'death'
  | 'jump'
  | 'fly';

export const ALL_V4_ANIM_STATES: V4AnimState[] = [
  'idle',
  'walk',
  'run',
  'attack',
  'cast',
  'interact',
  'hit',
  'death',
  'jump',
  'fly',
];

export interface V4AnimRuntime {
  time: number;
  state: V4AnimState;
  customClipId?: string | null;
  speed: number;
}

interface V4PoseFrame {
  rootPos: [number, number, number];
  rootRot: [number, number, number];
  parts: Record<string, [number, number, number]>;
}

const TAU = Math.PI * 2;
const sinP = (phase: number, off = 0) => Math.sin((phase + off) * TAU);
const cosP = (phase: number, off = 0) => Math.cos((phase + off) * TAU);

export function createV4AnimRuntime(initialState: V4AnimState = 'idle'): V4AnimRuntime {
  return {
    time: 0,
    state: initialState,
    customClipId: null,
    speed: 1,
  };
}

function getCycleDuration(state: V4AnimState): number {
  switch (state) {
    case 'run':
      return 0.64;
    case 'attack':
      return 0.85;
    case 'jump':
      return 0.82;
    case 'hit':
      return 0.6;
    case 'walk':
    case 'fly':
      return 1.05;
    case 'cast':
    case 'interact':
      return 1.35;
    case 'death':
      return 1.2;
    default:
      return 2.4;
  }
}

function dampEuler(target: THREE.Euler, tx: number, ty: number, tz: number, lambda: number, dt: number): void {
  target.x = THREE.MathUtils.damp(target.x, tx, lambda, dt);
  target.y = THREE.MathUtils.damp(target.y, ty, lambda, dt);
  target.z = THREE.MathUtils.damp(target.z, tz, lambda, dt);
}

function dampPosOffset(group: THREE.Group | undefined, dx: number, dy: number, dz: number, lambda: number, dt: number): void {
  if (!group) return;
  const rest = group.userData.restPos as THREE.Vector3 | undefined;
  if (!rest) return;
  group.position.x = THREE.MathUtils.damp(group.position.x, rest.x + dx, lambda, dt);
  group.position.y = THREE.MathUtils.damp(group.position.y, rest.y + dy, lambda, dt);
  group.position.z = THREE.MathUtils.damp(group.position.z, rest.z + dz, lambda, dt);
}

/** Update animated emissive lights on a V4 asset. */
export function updateV4Emissives(tracks: V4EmissiveTrackRuntime[], time: number): void {
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i];
    const { mode, freq, phase = 0, min = 0.2, max = 1.8 } = tr.anim;
    const t = time * freq + phase;
    let factor = 1;
    switch (mode) {
      case 'pulse':
        factor = min + ((Math.sin(t) + 1) * 0.5) * (max - min);
        break;
      case 'blink':
        factor = Math.sin(t) > 0.25 ? max : min;
        break;
      case 'strobe':
        factor = (t % 1) < 0.18 ? max : min;
        break;
      case 'flicker':
        factor = min + (0.5 + 0.3 * Math.sin(t * 3.7) + 0.2 * Math.sin(t * 11.3)) * (max - min);
        break;
      case 'wave':
        factor = min + Math.abs(Math.sin(t * 0.5)) * (max - min);
        break;
      case 'steady':
      default:
        factor = tr.baseIntensity;
        break;
    }
    tr.material.emissiveIntensity = factor;
  }
}

function findBone(parts: Record<string, THREE.Group>, ...names: string[]): THREE.Group | undefined {
  for (const n of names) {
    if (parts[n]) return parts[n];
  }
  const keys = Object.keys(parts);
  for (const n of names) {
    const low = n.toLowerCase();
    const hit = keys.find((k) => k.toLowerCase() === low);
    if (hit) return parts[hit];
  }
  return undefined;
}

/** Apply an AI-authored custom harmonic bone clip if selected. */
function applyCustomClip(
  asset: CompiledV4Asset,
  clip: V4CustomAnimationClip,
  t: number,
  dt: number,
): void {
  const lambda = 12;
  dampEuler(asset.motionRoot.rotation, 0, 0, 0, 8, dt);
  asset.motionRoot.position.x = THREE.MathUtils.damp(asset.motionRoot.position.x, 0, 8, dt);
  asset.motionRoot.position.y = THREE.MathUtils.damp(asset.motionRoot.position.y, 0, 8, dt);
  asset.motionRoot.position.z = THREE.MathUtils.damp(asset.motionRoot.position.z, 0, 8, dt);

  for (const bone of Object.values(asset.partsByBone)) {
    dampEuler(bone.rotation, 0, 0, 0, 6, dt);
    dampPosOffset(bone, 0, 0, 0, 6, dt);
  }
  for (const tr of clip.tracks) {
    const bone = findBone(asset.partsByBone, tr.part);
    if (!bone) continue;
    const val = (tr.offset ?? 0) + Math.sin(t * tr.freq + (tr.phase ?? 0)) * tr.amp;
    if (tr.axis === 'rotX') bone.rotation.x = THREE.MathUtils.damp(bone.rotation.x, val, lambda, dt);
    if (tr.axis === 'rotY') bone.rotation.y = THREE.MathUtils.damp(bone.rotation.y, val, lambda, dt);
    if (tr.axis === 'rotZ') bone.rotation.z = THREE.MathUtils.damp(bone.rotation.z, val, lambda, dt);
    if (tr.axis === 'posY') dampPosOffset(bone, 0, val, 0, lambda, dt);
    if (tr.axis === 'posZ') dampPosOffset(bone, 0, 0, val, lambda, dt);
    if (tr.axis === 'scaleY') bone.scale.y = THREE.MathUtils.damp(bone.scale.y, 1 + val, lambda, dt);
  }
}

/** Mirror a right-handed biped pose across the YZ plane for left-handed characters. */
function mirrorBipedPoseForLeftHand(frame: V4PoseFrame): V4PoseFrame {
  const mirroredParts: Record<string, [number, number, number]> = {};
  for (const [bone, rot] of Object.entries(frame.parts)) {
    let targetBone = bone;
    if (bone.startsWith('left')) targetBone = 'right' + bone.slice(4);
    else if (bone.startsWith('right')) targetBone = 'left' + bone.slice(5);
    mirroredParts[targetBone] = [rot[0], -rot[1], -rot[2]];
  }
  return {
    rootPos: [-frame.rootPos[0], frame.rootPos[1], frame.rootPos[2]],
    rootRot: [frame.rootRot[0], -frame.rootRot[1], -frame.rootRot[2]],
    parts: mirroredParts,
  };
}

/**
 * Evaluate hierarchical local-space joint rotations adapted from 3d_gen_v4.
 * All limb rotations are purely relative to their parent joint so bones stay connected.
 */
function evaluateHierarchicalPose(
  rig: V4RigKind,
  state: V4AnimState,
  p: number,
  handedness: V4Handedness = 'right',
): V4PoseFrame {
  let rootPos: [number, number, number] = [0, 0, 0];
  let rootRot: [number, number, number] = [0, 0, 0];
  const parts: Record<string, [number, number, number]> = {};

  // ---- 1. BIPED & MECH ----
  if (rig === 'biped' || rig === 'mech') {
    const stiff = rig === 'mech' ? 0.68 : 1.0;

    if (state === 'walk' || state === 'run') {
      const l = sinP(p, 0);
      const r = sinP(p, 0.5);
      const isRun = state === 'run';
      const m = (isRun ? 1.42 : 1.0) * stiff;
      rootPos = [0, Math.abs(sinP(p * 2)) * (isRun ? 0.065 : 0.032) - 0.012, 0];
      rootRot = [isRun ? 0.14 : 0.04, 0, l * 0.035];
      parts.spine = [isRun ? 0.1 : 0.03, -l * 0.1, 0];
      parts.torso = [0.03, -l * 0.1, 0];
      parts.neck = [-0.04, l * 0.05, 0];
      parts.head = [-0.06, l * 0.06, 0];
      parts.leftUpperArm = [l * 0.55 * m, 0, 0.09];
      parts.leftForearm = [-0.24 - Math.max(0, -l) * (isRun ? 0.78 : 0.36), 0, 0];
      parts.leftHand = [-0.08, 0, 0];
      parts.rightUpperArm = [r * 0.55 * m, 0, -0.09];
      parts.rightForearm = [-0.24 - Math.max(0, -r) * (isRun ? 0.78 : 0.36), 0, 0];
      parts.rightHand = [-0.08, 0, 0];
      parts.leftThigh = [-l * 0.52 * m, 0, 0];
      parts.leftShin = [Math.max(0, cosP(p, 0)) * (isRun ? 0.95 : 0.58), 0, 0];
      parts.leftFoot = [-Math.max(0, cosP(p, 0)) * 0.22, 0, 0];
      parts.rightThigh = [-r * 0.52 * m, 0, 0];
      parts.rightShin = [Math.max(0, cosP(p, 0.5)) * (isRun ? 0.95 : 0.58), 0, 0];
      parts.rightFoot = [-Math.max(0, cosP(p, 0.5)) * 0.22, 0, 0];
      parts.cape = [(isRun ? 0.45 : 0.22) + sinP(p * 2) * 0.12, 0, l * 0.06];
      parts.tail1 = [0.06, -l * 0.2, 0];
      parts.tail2 = [0.04, -sinP(p, -0.15) * 0.24, 0];
    } else if (state === 'attack') {
      const wind = p < 0.32 ? Math.sin((p / 0.32) * (Math.PI * 0.5)) : p < 0.58 ? 1 - (p - 0.32) / 0.26 : 0;
      const strike = p >= 0.32 && p < 0.68 ? Math.sin(((p - 0.32) / 0.36) * Math.PI) : 0;
      rootPos = [0, -wind * 0.04, strike * 0.14 - wind * 0.05];
      rootRot = [strike * 0.08, 0, 0];
      parts.spine = [0.08 + strike * 0.12, -wind * 0.28 + strike * 0.32, 0];
      parts.torso = [0.06, -wind * 0.22 + strike * 0.26, 0];
      parts.head = [-0.08, wind * 0.2 - strike * 0.22, 0];
      parts.rightUpperArm = [-0.35 - wind * 1.1 + strike * 1.45, 0.15, -0.28];
      parts.rightForearm = [-0.45 - wind * 0.45, 0, 0];
      parts.leftUpperArm = [-0.35 + strike * 0.45, 0.15, 0.28];
      parts.leftForearm = [-0.5, 0, 0];
      parts.leftThigh = [-0.18 - strike * 0.18, 0, 0];
      parts.leftShin = [0.22, 0, 0];
      parts.rightThigh = [0.22 + strike * 0.16, 0, 0];
      parts.cape = [0.32 + strike * 0.28, -strike * 0.25, 0];
      const frame: V4PoseFrame = { rootPos, rootRot, parts };
      return handedness === 'left' ? mirrorBipedPoseForLeftHand(frame) : frame;
    } else if (state === 'aim') {
      const breath = sinP(p);
      rootPos = [0, breath * 0.012 * stiff, 0];
      parts.spine = [0.04, -0.18, 0];
      parts.torso = [0.03, -0.14, 0];
      parts.head = [-0.04, 0.26, 0];
      parts.rightUpperArm = [-1.18 + breath * 0.03, 0.12, -0.14];
      parts.rightForearm = [-0.28, 0, 0];
      parts.rightHand = [0.05, 0, 0];
      parts.leftUpperArm = [-0.46 + breath * 0.03, -0.18, 0.22];
      parts.leftForearm = [-0.58, 0, 0];
      parts.leftThigh = [-0.12, 0, 0];
      parts.leftShin = [0.16, 0, 0];
      parts.rightThigh = [0.14, 0, 0];
      parts.cape = [0.16 + breath * 0.05, 0, 0];
      const frame: V4PoseFrame = { rootPos, rootRot, parts };
      return handedness === 'left' ? mirrorBipedPoseForLeftHand(frame) : frame;
    } else if (state === 'cast' || state === 'interact') {
      const wave = sinP(p * 2);
      rootPos = [0, 0.02 + wave * 0.018, 0];
      parts.spine = [-0.06, sinP(p) * 0.08, 0];
      parts.torso = [-0.04, sinP(p) * 0.06, 0];
      parts.head = [-0.12, 0, 0];
      parts.leftUpperArm = [-1.12 + wave * 0.14, 0.24, 0.38];
      parts.leftForearm = [-0.42, 0, 0];
      parts.rightUpperArm = [-1.12 - wave * 0.14, -0.24, -0.38];
      parts.rightForearm = [-0.42, 0, 0];
      parts.cape = [0.28 + wave * 0.1, 0, 0];
    } else if (state === 'hit') {
      const recoil = Math.sin(p * Math.PI);
      rootPos = [0, -recoil * 0.04, -recoil * 0.12];
      rootRot = [-recoil * 0.18, 0, recoil * 0.08];
      parts.spine = [-recoil * 0.24, recoil * 0.16, 0];
      parts.head = [-recoil * 0.28, 0, recoil * 0.12];
      parts.leftUpperArm = [-recoil * 0.45, 0, 0.45];
      parts.rightUpperArm = [-recoil * 0.45, 0, -0.45];
    } else if (state === 'death') {
      rootPos = [0, -0.42, -0.18];
      rootRot = [-1.42, 0.08, 0.12];
      parts.spine = [0.12, 0, 0.08];
      parts.head = [-0.22, 0.18, 0.12];
      parts.leftUpperArm = [-0.28, 0, 0.92];
      parts.leftForearm = [-0.2, 0, 0];
      parts.rightUpperArm = [-0.22, 0, -0.88];
      parts.rightForearm = [-0.18, 0, 0];
      parts.leftThigh = [-0.12, 0, 0.16];
      parts.rightThigh = [-0.08, 0, -0.18];
      parts.cape = [0.15, 0, 0];
    } else if (state === 'jump' || state === 'fly') {
      const air = state === 'fly' ? 0.34 + sinP(p) * 0.08 : Math.sin(p * Math.PI) * 0.36;
      rootPos = [0, air, 0];
      rootRot = [state === 'fly' ? 0.28 : 0.08, 0, 0];
      parts.spine = [0.1, 0, 0];
      parts.head = [-0.14, 0, 0];
      parts.leftUpperArm = [-0.75, 0, 0.42];
      parts.leftForearm = [-0.35, 0, 0];
      parts.rightUpperArm = [-0.75, 0, -0.42];
      parts.rightForearm = [-0.35, 0, 0];
      parts.leftThigh = [-0.45, 0, 0];
      parts.leftShin = [0.75, 0, 0];
      parts.rightThigh = [-0.25, 0, 0];
      parts.rightShin = [0.55, 0, 0];
      parts.cape = [0.65 + sinP(p * 3) * 0.12, 0, 0];
    } else {
      // Idle breathing + gentle look around
      const breath = sinP(p);
      rootPos = [0, breath * 0.014 * stiff, 0];
      parts.spine = [0.02 + breath * 0.02 * stiff, 0, 0];
      parts.torso = [breath * 0.02 * stiff, sinP(p * 0.5) * 0.04, 0];
      parts.head = [sinP(p, 0.15) * 0.03, sinP(p * 0.5) * 0.14, 0];
      parts.leftUpperArm = [breath * 0.04, 0, 0.09 + breath * 0.02];
      parts.leftForearm = [-0.18, 0, 0];
      parts.rightUpperArm = [-breath * 0.04, 0, -0.09 - breath * 0.02];
      parts.rightForearm = [-0.18, 0, 0];
      parts.cape = [0.1 + sinP(p) * 0.07, 0, sinP(p * 0.5) * 0.03];
    }
    return { rootPos, rootRot, parts };
  }

  // ---- 2. QUADRUPED ----
  if (rig === 'quadruped') {
    if (state === 'walk') {
      const fl = sinP(p, 0.0), fr = sinP(p, 0.5), bl = sinP(p, 0.45), br = sinP(p, 0.95);
      rootPos = [0, Math.abs(sinP(p * 2)) * 0.028 - 0.01, 0];
      rootRot = [0, 0, sinP(p) * 0.028];
      parts.pelvis = [sinP(p * 2) * 0.04, sinP(p) * 0.06, 0];
      parts.spine = [-sinP(p * 2) * 0.035, -sinP(p) * 0.07, 0];
      parts.chest = [sinP(p * 2, 0.2) * 0.03, -sinP(p) * 0.05, 0];
      parts.neck = [-sinP(p * 2, 0.1) * 0.06, sinP(p) * 0.04, 0];
      parts.head = [sinP(p * 2, 0.15) * 0.05, 0, 0];
      parts.tail = parts.tail1 = [0.08, sinP(p, 0.2) * 0.2, 0];
      parts.tail2 = [0.05, sinP(p, 0.05) * 0.24, 0];
      parts.tail3 = [0.04, sinP(p, -0.1) * 0.28, 0];
      parts.frontLeftLeg = parts.frontLeftUpper = [-fl * 0.42, 0, 0];
      parts.frontLeftLower = [Math.max(0, cosP(p, 0.0)) * 0.55, 0, 0];
      parts.frontRightLeg = parts.frontRightUpper = [-fr * 0.42, 0, 0];
      parts.frontRightLower = [Math.max(0, cosP(p, 0.5)) * 0.55, 0, 0];
      parts.backLeftLeg = parts.backLeftUpper = [-bl * 0.4, 0, 0];
      parts.backLeftLower = [Math.max(0, -cosP(p, 0.45)) * 0.5, 0, 0];
      parts.backRightLeg = parts.backRightUpper = [-br * 0.4, 0, 0];
      parts.backRightLower = [Math.max(0, -cosP(p, 0.95)) * 0.5, 0, 0];
    } else if (state === 'run') {
      const fl = sinP(p, 0.0), fr = sinP(p, 0.12), bl = sinP(p, 0.52), br = sinP(p, 0.64);
      const flex = cosP(p, 0.05) * 0.18;
      rootPos = [0, sinP(p) * 0.085 + 0.03, 0];
      rootRot = [flex * 0.42, 0, 0];
      parts.spine = [-flex * 0.85, 0, 0];
      parts.chest = [-flex * 0.5, 0, 0];
      parts.neck = [0.14 + flex * 0.4, 0, 0];
      parts.head = [-0.12 - flex * 0.28, 0, 0];
      parts.tail = parts.tail1 = [-0.12 - flex * 0.5, 0, 0];
      parts.tail2 = [-0.1 - flex * 0.6, sinP(p) * 0.14, 0];
      parts.frontLeftLeg = parts.frontLeftUpper = [-fl * 0.76 - 0.1, 0, 0];
      parts.frontLeftLower = [Math.max(0, cosP(p, 0.0)) * 0.9 + 0.1, 0, 0];
      parts.frontRightLeg = parts.frontRightUpper = [-fr * 0.76 - 0.1, 0, 0];
      parts.frontRightLower = [Math.max(0, cosP(p, 0.12)) * 0.9 + 0.1, 0, 0];
      parts.backLeftLeg = parts.backLeftUpper = [-bl * 0.8 + 0.12, 0, 0];
      parts.backLeftLower = [Math.max(0, -cosP(p, 0.52)) * 0.8, 0, 0];
      parts.backRightLeg = parts.backRightUpper = [-br * 0.8 + 0.12, 0, 0];
      parts.backRightLower = [Math.max(0, -cosP(p, 0.64)) * 0.8, 0, 0];
    } else if (state === 'attack') {
      const wind = p < 0.32 ? Math.sin((p / 0.32) * (Math.PI / 2)) : p < 0.55 ? 1 - (p - 0.32) / 0.23 : 0;
      const lunge = p >= 0.32 && p < 0.62 ? Math.sin(((p - 0.32) / 0.3) * Math.PI) : 0;
      rootPos = [0, -wind * 0.09 + lunge * 0.09, -wind * 0.12 + lunge * 0.24];
      rootRot = [-wind * 0.16 + lunge * 0.14, 0, 0];
      parts.spine = [-wind * 0.22 + lunge * 0.22, 0, 0];
      parts.neck = [-wind * 0.22 + lunge * 0.38, 0, 0];
      parts.head = [-wind * 0.14 + lunge * 0.25, 0, 0];
      parts.jaw = [lunge * 0.55, 0, 0];
      parts.frontLeftLeg = parts.frontLeftUpper = [-wind * 0.35 - lunge * 0.65, 0, 0];
      parts.frontRightLeg = parts.frontRightUpper = [-wind * 0.35 - lunge * 0.55, 0, 0];
    } else if (state === 'death') {
      rootPos = [0, -0.32, 0];
      rootRot = [0, 0, 1.48];
    } else if (state === 'jump' || state === 'fly') {
      const air = Math.sin(p * Math.PI);
      rootPos = [0, air * 0.34, 0];
      rootRot = [-cosP(p * 0.5) * 0.22, 0, 0];
      parts.frontLeftLeg = parts.frontLeftUpper = [-air * 0.78, 0, 0];
      parts.frontRightLeg = parts.frontRightUpper = [-air * 0.78, 0, 0];
      parts.backLeftLeg = parts.backLeftUpper = [air * 0.72, 0, 0];
      parts.backRightLeg = parts.backRightUpper = [air * 0.72, 0, 0];
    } else {
      rootPos = [0, sinP(p) * 0.014, 0];
      parts.head = [sinP(p) * 0.04, sinP(p * 0.5) * 0.14, 0];
      parts.jaw = [Math.max(0, sinP(p)) * 0.06, 0, 0];
      parts.tail = parts.tail1 = [0.06, sinP(p * 2) * 0.2, 0];
      parts.tail2 = [0.04, sinP(p * 2, -0.14) * 0.26, 0];
    }
    return { rootPos, rootRot, parts };
  }

  // ---- 3. REPTILE ----
  if (rig === 'reptile') {
    const sw = sinP(p);
    const amp = state === 'run' ? 0.32 : state === 'walk' ? 0.22 : 0.08;
    if (state === 'attack') {
      const strike = p > 0.28 && p < 0.64 ? Math.sin(((p - 0.28) / 0.36) * Math.PI) : 0;
      rootPos = [0, strike * 0.04, strike * 0.24];
      parts.spine = [0, strike * 0.2, 0];
      parts.head = [-strike * 0.12, 0, 0];
      parts.jaw = [strike * 0.65, 0, 0];
      parts.tail1 = [0, -strike * 0.52, 0];
      parts.tail2 = [0, -strike * 0.68, 0];
    } else if (state === 'death') {
      rootPos = [0, -0.18, 0];
      rootRot = [0, 0, 2.8];
    } else {
      const moving = state === 'walk' || state === 'run';
      rootPos = [moving ? sw * 0.018 : 0, Math.abs(sw) * 0.01, 0];
      parts.spine = [0, -sw * amp, 0];
      parts.chest = [0, sw * amp * 0.85, 0];
      parts.head = [sinP(p * 0.5) * 0.03, -sw * amp * 0.35, 0];
      parts.tail = parts.tail1 = [0, sinP(p, -0.12) * amp * 1.15, 0];
      parts.tail2 = [0, sinP(p, -0.28) * amp * 1.4, 0];
      parts.tail3 = [0, sinP(p, -0.44) * amp * 1.65, 0];
      if (moving) {
        const fl = sinP(p, 0), fr = sinP(p, 0.5), bl = sinP(p, 0.5), br = sinP(p, 0);
        parts.frontLeftLeg = parts.frontLeftUpper = [0, fl * 0.48, Math.max(0, cosP(p, 0)) * 0.22];
        parts.frontRightLeg = parts.frontRightUpper = [0, -fr * 0.48, -Math.max(0, cosP(p, 0.5)) * 0.22];
        parts.backLeftLeg = parts.backLeftUpper = [0, bl * 0.46, Math.max(0, cosP(p, 0.5)) * 0.2];
        parts.backRightLeg = parts.backRightUpper = [0, -br * 0.46, -Math.max(0, cosP(p, 0)) * 0.2];
      }
    }
    return { rootPos, rootRot, parts };
  }

  // ---- 4. BIRD FLYING / GROUND ----
  if (rig === 'bird_flying' || rig === 'bird_ground') {
    const flap = sinP(p, 0);
    const outerLag = sinP(p, -0.16);
    const flying = rig === 'bird_flying' || state === 'fly' || state === 'jump';
    if (state === 'death') {
      rootPos = [0, -0.25, 0];
      rootRot = [0.2, 0, 1.55];
    } else if (flying) {
      const amp = state === 'fly' || state === 'run' ? 0.72 : 0.42;
      rootPos = [0, 0.22 - flap * 0.075, 0];
      rootRot = [state === 'attack' ? 0.32 : 0.14 + flap * 0.06, 0, 0];
      parts.leftWing = parts.leftWingInner = [0.05, 0.05 * cosP(p), -flap * amp - 0.06];
      parts.leftWingOuter = [0, 0.06, -outerLag * amp * 0.75];
      parts.rightWing = parts.rightWingInner = [0.05, -0.05 * cosP(p), flap * amp + 0.06];
      parts.rightWingOuter = [0, -0.06, outerLag * amp * 0.75];
      parts.tail = parts.tail1 = [-0.12 - flap * 0.14, 0, 0];
      parts.head = [-0.06, sinP(p * 0.5) * 0.15, 0];
    } else {
      const l = sinP(p, 0), r = sinP(p, 0.5);
      const moving = state === 'walk' || state === 'run';
      const m = state === 'run' ? 1.35 : moving ? 1.0 : 0;
      rootPos = [0, moving ? Math.abs(sinP(p * 2)) * 0.035 : sinP(p) * 0.012, 0];
      parts.neck = [-0.08 + sinP(p * 2) * 0.15 * m, 0, 0];
      parts.head = [0.06, sinP(p * 0.5) * 0.22, 0];
      parts.leftLeg = parts.leftLegUpper = [-l * 0.5 * m, 0, 0];
      parts.leftLegLower = [Math.max(0, cosP(p, 0)) * 0.6 * m, 0, 0];
      parts.rightLeg = parts.rightLegUpper = [-r * 0.5 * m, 0, 0];
      parts.rightLegLower = [Math.max(0, cosP(p, 0.5)) * 0.6 * m, 0, 0];
      parts.leftWing = [0, 0, -Math.abs(l) * 0.2 * m];
      parts.rightWing = [0, 0, Math.abs(r) * 0.2 * m];
    }
    return { rootPos, rootRot, parts };
  }

  // ---- 5. SERPENT ----
  if (rig === 'serpent') {
    const amp = state === 'run' ? 0.5 : state === 'walk' ? 0.38 : 0.15;
    if (state === 'attack') {
      const st = p > 0.25 && p < 0.65 ? Math.sin(((p - 0.25) / 0.4) * Math.PI) : 0;
      rootPos = [0, st * 0.12, st * 0.32];
      rootRot = [-st * 0.22, 0, 0];
      parts.jaw = [st * 0.68, 0, 0];
      parts.seg1 = [st * 0.22, -st * 0.28, 0];
      parts.seg2 = [0, st * 0.38, 0];
    } else {
      rootPos = [sinP(p) * amp * 0.12, 0, 0];
      rootRot = [0, -cosP(p) * amp * 0.45, 0];
      parts.seg1 = [0, sinP(p, -0.15) * amp, 0];
      parts.seg2 = [0, sinP(p, -0.32) * amp * 1.15, 0];
      parts.seg3 = [0, sinP(p, -0.49) * amp * 1.25, 0];
      parts.seg4 = [0, sinP(p, -0.66) * amp * 1.35, 0];
      parts.tail = [0, sinP(p, -0.83) * amp * 1.45, 0];
    }
    return { rootPos, rootRot, parts };
  }

  // ---- 6. INSECT HEXAPOD ----
  if (rig === 'insect_hexapod') {
    const active = state === 'walk' || state === 'run';
    const mult = state === 'run' ? 1.35 : 1.0;
    const tA = sinP(p, 0.0), lA = Math.max(0, cosP(p, 0.0));
    const tB = sinP(p, 0.5), lB = Math.max(0, cosP(p, 0.5));
    rootPos = [0, active ? Math.abs(sinP(p * 2)) * 0.02 : sinP(p) * 0.008, state === 'attack' ? Math.sin(p * Math.PI) * 0.14 : 0];
    rootRot = [state === 'attack' ? -Math.sin(p * Math.PI) * 0.22 : 0, 0, active ? tA * 0.04 : 0];
    parts.abdomen = [sinP(p * 2) * 0.05, 0, 0];
    parts.head = [sinP(p) * 0.04, sinP(p * 0.5) * 0.12, 0];
    parts.antennaL = [sinP(p * 2) * 0.16, sinP(p, 0.2) * 0.22, 0];
    parts.antennaR = [sinP(p * 2, 0.4) * 0.16, -sinP(p, 0.3) * 0.22, 0];
    if (active) {
      parts.legL1 = [0, tA * 0.34 * mult, -lA * 0.22 * mult];
      parts.legR2 = [0, -tA * 0.32 * mult, lA * 0.22 * mult];
      parts.legL3 = [0, tA * 0.34 * mult, -lA * 0.22 * mult];
      parts.legR1 = [0, -tB * 0.34 * mult, lB * 0.22 * mult];
      parts.legL2 = [0, tB * 0.32 * mult, -lB * 0.22 * mult];
      parts.legR3 = [0, -tB * 0.34 * mult, lB * 0.22 * mult];
    }
    return { rootPos, rootRot, parts };
  }

  // ---- 7. VEGETATION ----
  if (rig === 'vegetation') {
    const sw = sinP(p) * 0.075;
    parts.trunkMid = [sw * 0.4, 0, cosP(p, 0.2) * 0.04];
    parts.canopy = [sw * 0.85, 0, cosP(p, 0.1) * 0.07];
    parts.branch1 = [sw * 1.0, 0, sinP(p, 0.3) * 0.07];
    parts.branch2 = [-sw * 0.85, 0, cosP(p, 0.4) * 0.08];
    parts.fronds = [sinP(p * 2) * 0.12, 0, cosP(p * 2) * 0.1];
    return { rootPos, rootRot, parts };
  }

  // ---- 8. VEHICLES & FLOATING ORBS & PROPS ----
  if (rig === 'vehicle_hover') {
    const moving = state === 'walk' || state === 'run' || state === 'fly';
    rootPos = [0, 0.18 + sinP(p) * 0.055, 0];
    rootRot = [moving ? 0.08 : sinP(p) * 0.025, 0, cosP(p) * 0.035];
    parts.turret = [0, sinP(p * 0.5) * (state === 'attack' ? 0.55 : 0.22), 0];
    return { rootPos, rootRot, parts };
  }

  if (rig === 'vehicle_wheeled') {
    const moving = state === 'walk' || state === 'run';
    rootPos = [0, moving ? Math.abs(sinP(p * 4)) * 0.014 : sinP(p * 2) * 0.004, 0];
    parts.turret = [0, sinP(p * 0.5) * (state === 'attack' ? 0.55 : 0.2), 0];
    return { rootPos, rootRot, parts };
  }

  if (rig === 'floating_orb') {
    rootPos = [0, 0.14 + sinP(p) * 0.07, 0];
    return { rootPos, rootRot, parts };
  }

  return { rootPos, rootRot, parts };
}

/**
 * Step a compiled V4 asset's articulated animation forward by `delta` seconds.
 */
export function stepV4Animation(
  asset: CompiledV4Asset,
  runtime: V4AnimRuntime,
  delta: number,
): void {
  const dt = Math.min(0.05, Math.max(0.001, delta));
  runtime.time += dt * Math.max(0.05, runtime.speed);
  const t = runtime.time;
  const state = runtime.state;

  updateV4Emissives(asset.emissiveTracks, t);

  if (runtime.customClipId && asset.blueprint.animations) {
    const clip = asset.blueprint.animations.find((c) => c.id === runtime.customClipId);
    if (clip) {
      applyCustomClip(asset, clip, t, dt);
      return;
    }
  }

  const rig = asset.rigKind;
  const dur = getCycleDuration(state);
  const phase = (((t % dur) + dur) % dur) / dur;
  const pose = evaluateHierarchicalPose(rig, state, phase, asset.handedness);
  const sc = asset.heightScale || 1.0;
  const lambda = state === 'attack' || state === 'hit' ? 16 : 11;

  // Drive unified motionRoot (keeps entire skeleton grounded & connected!)
  asset.motionRoot.position.x = THREE.MathUtils.damp(asset.motionRoot.position.x, pose.rootPos[0] * sc, lambda, dt);
  asset.motionRoot.position.y = THREE.MathUtils.damp(asset.motionRoot.position.y, pose.rootPos[1] * sc, lambda, dt);
  asset.motionRoot.position.z = THREE.MathUtils.damp(asset.motionRoot.position.z, pose.rootPos[2] * sc, lambda, dt);
  dampEuler(asset.motionRoot.rotation, pose.rootRot[0], pose.rootRot[1], pose.rootRot[2], lambda, dt);

  // Continuous mechanical spinners (wheels, rotors, floating orb rings, prop beacons)
  const continuousSpin = new Set<string>();
  const moving = state === 'walk' || state === 'run' || state === 'fly';
  if (rig === 'vehicle_wheeled' || rig === 'vehicle_hover' || rig === 'floating_orb' || rig === 'prop_static') {
    const wheelSpeed = state === 'run' ? 11 : moving ? 6.5 : 0;
    for (const [k, grp] of Object.entries(asset.partsByBone)) {
      const low = k.toLowerCase();
      if (rig === 'vehicle_wheeled' && (low.includes('wheel') || low.includes('tire'))) {
        grp.rotation.x += wheelSpeed * dt;
        continuousSpin.add(k);
      } else if (low.includes('rotor') || low.includes('propeller')) {
        grp.rotation.y += (moving ? 14 : 6) * dt;
        continuousSpin.add(k);
      } else if (rig === 'floating_orb' && (low.includes('ring') || low.includes('orbit'))) {
        grp.rotation.y += 1.6 * dt;
        grp.rotation.x = Math.sin(t * 1.4) * 0.4;
        continuousSpin.add(k);
      } else if (rig === 'floating_orb' && low === 'body') {
        grp.rotation.y += 0.65 * dt;
        continuousSpin.add(k);
      } else if (rig === 'prop_static' && (low.includes('crystal') || low.includes('beacon'))) {
        grp.rotation.y += 1.0 * dt;
        continuousSpin.add(k);
      }
    }
  }

  // Smoothly damp every bone's local rotation (children inherit parent transforms!)
  for (const [boneName, grp] of Object.entries(asset.partsByBone)) {
    if (continuousSpin.has(boneName)) continue;
    const target = pose.parts[boneName];
    if (target) {
      dampEuler(grp.rotation, target[0], target[1], target[2], lambda, dt);
    } else {
      dampEuler(grp.rotation, 0, 0, 0, 8, dt);
    }
  }
}
