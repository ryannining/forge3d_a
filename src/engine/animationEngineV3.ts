import * as THREE from 'three';
import { createGouraudMaterial } from './gouraudPolyEngine';

// =========================================================================
// ANIMATION ENGINE V3 — UNIFIED RIG TAXONOMY, PROCEDURAL MOTION SOLVERS
// & ANIMATED EMISSIVE LIGHT SYSTEM (Blink / Pulse / Flicker / Strobe / Wave)
// =========================================================================

export type RigKind =
  | 'biped'
  | 'quadruped'
  | 'reptile'
  | 'serpent'
  | 'bird_flying'
  | 'bird_ground'
  | 'insect_hexapod'
  | 'vegetation'
  | 'prop_static';

export type ObjectAnimId =
  | 'idle'
  | 'idle_look'
  | 'idle_stretch'
  | 'walk'
  | 'run'
  | 'crouch'
  | 'jump'
  | 'work'
  | 'hop'
  | 'peck'
  | 'fly'
  | 'dive'
  | 'slither'
  | 'skitter'
  | 'attack'
  | 'sway_wind'
  | 'pulse'
  | 'static'
  | 'battle_aim'
  | 'battle_fire'
  | 'battle_slash'
  | 'battle_throw'
  | 'battle_block'
  | 'battle_dodge';

export type RigPartName =
  // Biped 15-bone (+ legacy 7-part aliases)
  | 'pelvis'
  | 'torso'
  | 'backpack'
  | 'head'
  | 'leftUpperArm'
  | 'leftForearm'
  | 'leftHand'
  | 'rightUpperArm'
  | 'rightForearm'
  | 'rightHand'
  | 'leftThigh'
  | 'leftShin'
  | 'leftFoot'
  | 'rightThigh'
  | 'rightShin'
  | 'rightFoot'
  | 'leftArm'
  | 'rightArm'
  | 'leftLeg'
  | 'rightLeg'
  // Quadruped / Reptile / Bird / General Fauna
  | 'body'
  | 'neck'
  | 'tail'
  | 'frontLeftLeg'
  | 'frontRightLeg'
  | 'backLeftLeg'
  | 'backRightLeg'
  | 'leftWing'
  | 'rightWing'
  // Serpent spine segments
  | 'seg1'
  | 'seg2'
  | 'seg3'
  | 'seg4'
  // Hexapod Insect (6 legs + antennae + thorax/abdomen)
  | 'thorax'
  | 'abdomen'
  | 'antennaL'
  | 'antennaR'
  | 'legL1'
  | 'legL2'
  | 'legL3'
  | 'legR1'
  | 'legR2'
  | 'legR3'
  // Vegetation (tree / palm / fern / mushroom)
  | 'trunk'
  | 'canopy'
  | 'branch1'
  | 'branch2'
  | 'branch3'
  | 'fronds'
  // Mechanical / Prop moving parts
  | 'turret'
  | 'rotor'
  | 'beacon';

export const ALL_RIG_PART_NAMES: readonly RigPartName[] = [
  'pelvis',
  'torso',
  'backpack',
  'head',
  'leftUpperArm',
  'leftForearm',
  'leftHand',
  'rightUpperArm',
  'rightForearm',
  'rightHand',
  'leftThigh',
  'leftShin',
  'leftFoot',
  'rightThigh',
  'rightShin',
  'rightFoot',
  'leftArm',
  'rightArm',
  'leftLeg',
  'rightLeg',
  'body',
  'neck',
  'tail',
  'frontLeftLeg',
  'frontRightLeg',
  'backLeftLeg',
  'backRightLeg',
  'leftWing',
  'rightWing',
  'seg1',
  'seg2',
  'seg3',
  'seg4',
  'thorax',
  'abdomen',
  'antennaL',
  'antennaR',
  'legL1',
  'legL2',
  'legL3',
  'legR1',
  'legR2',
  'legR3',
  'trunk',
  'canopy',
  'branch1',
  'branch2',
  'branch3',
  'fronds',
  'turret',
  'rotor',
  'beacon',
] as const;

export const ALL_RIG_KINDS: readonly RigKind[] = [
  'biped',
  'quadruped',
  'reptile',
  'serpent',
  'bird_flying',
  'bird_ground',
  'insect_hexapod',
  'vegetation',
  'prop_static',
] as const;

export interface RigKindSpec {
  kind: RigKind;
  labelId: string;
  labelEn: string;
  examplesId: string;
  examplesEn: string;
  requiredParts: RigPartName[];
  optionalParts: RigPartName[];
  animations: ObjectAnimId[];
  defaultMoveAnim: ObjectAnimId;
}

export const RIG_KIND_SPECS: Record<RigKind, RigKindSpec> = {
  biped: {
    kind: 'biped',
    labelId: 'Biped (Manusia / Kera)',
    labelEn: 'Biped (Human / Ape)',
    examplesId: 'Manusia, astronot, prajurit, robot humanoid, kera/primata',
    examplesEn: 'Human, astronaut, trooper, humanoid mech, ape/primate',
    requiredParts: [
      'pelvis',
      'torso',
      'head',
      'leftUpperArm',
      'leftForearm',
      'leftHand',
      'rightUpperArm',
      'rightForearm',
      'rightHand',
      'leftThigh',
      'leftShin',
      'leftFoot',
      'rightThigh',
      'rightShin',
      'rightFoot',
    ],
    optionalParts: ['backpack', 'tail'],
    animations: [
      'idle',
      'idle_look',
      'idle_stretch',
      'walk',
      'run',
      'crouch',
      'jump',
      'work',
      'battle_aim',
      'battle_fire',
      'battle_slash',
      'battle_throw',
      'battle_block',
      'battle_dodge',
    ],
    defaultMoveAnim: 'walk',
  },
  quadruped: {
    kind: 'quadruped',
    labelId: 'Berkaki 4 (Mamalia)',
    labelEn: 'Quadruped (Mammal)',
    examplesId: 'Serigala, kucing, anjing, kerbau, sapi, rusa, tikus gua',
    examplesEn: 'Wolf, cat, dog, buffalo, cow, deer, cave mouse',
    requiredParts: [
      'body',
      'head',
      'frontLeftLeg',
      'frontRightLeg',
      'backLeftLeg',
      'backRightLeg',
    ],
    optionalParts: ['neck', 'tail'],
    animations: ['idle', 'idle_look', 'walk', 'run', 'jump', 'attack'],
    defaultMoveAnim: 'walk',
  },
  reptile: {
    kind: 'reptile',
    labelId: 'Reptil Melata (4 Kaki)',
    labelEn: 'Reptile Crawler',
    examplesId: 'Kadal, iguana, buaya, komodo, salamander Mars',
    examplesEn: 'Lizard, iguana, crocodile, monitor, Mars gecko',
    requiredParts: [
      'body',
      'head',
      'tail',
      'frontLeftLeg',
      'frontRightLeg',
      'backLeftLeg',
      'backRightLeg',
    ],
    optionalParts: ['neck'],
    animations: ['idle', 'walk', 'run', 'attack'],
    defaultMoveAnim: 'walk',
  },
  serpent: {
    kind: 'serpent',
    labelId: 'Ular / Tanpa Kaki',
    labelEn: 'Serpent / Legless',
    examplesId: 'Ular, kobra ngarai, belut, cacing pasir Mars',
    examplesEn: 'Snake, canyon cobra, eel, Mars sandworm',
    requiredParts: ['head', 'seg1', 'seg2', 'seg3', 'tail'],
    optionalParts: ['seg4', 'body'],
    animations: ['idle', 'slither', 'run', 'attack'],
    defaultMoveAnim: 'slither',
  },
  bird_flying: {
    kind: 'bird_flying',
    labelId: 'Burung Terbang',
    labelEn: 'Flying Bird / Flyer',
    examplesId: 'Elang, rajawali, gagak, kelelawar, burung alien bersayap',
    examplesEn: 'Eagle, hawk, raven, bat, winged alien flyer',
    requiredParts: ['body', 'head', 'leftWing', 'rightWing'],
    optionalParts: ['tail', 'leftLeg', 'rightLeg'],
    animations: ['idle', 'fly', 'dive', 'attack'],
    defaultMoveAnim: 'fly',
  },
  bird_ground: {
    kind: 'bird_ground',
    labelId: 'Burung Darat (Ayam/Puyuh)',
    labelEn: 'Ground Bird (Chicken/Quail)',
    examplesId: 'Ayam, puyuh gurun, kalkun, burung unta, raptor kecil',
    examplesEn: 'Chicken, desert quail, turkey, ostrich, small runner bird',
    requiredParts: ['body', 'head', 'leftLeg', 'rightLeg'],
    optionalParts: ['leftWing', 'rightWing', 'tail'],
    animations: ['idle', 'peck', 'walk', 'run', 'hop', 'attack'],
    defaultMoveAnim: 'hop',
  },
  insect_hexapod: {
    kind: 'insect_hexapod',
    labelId: 'Serangga 6-Kaki',
    labelEn: 'Hexapod Insect (6 Legs)',
    examplesId: 'Kumbang lampu, semut, belalang, kecoak, serangga punggung berkedip',
    examplesEn: 'Glow beetle, ant, mantis, firefly-scarab, blinking-back bug',
    requiredParts: [
      'thorax',
      'head',
      'abdomen',
      'legL1',
      'legL2',
      'legL3',
      'legR1',
      'legR2',
      'legR3',
    ],
    optionalParts: ['antennaL', 'antennaR', 'leftWing', 'rightWing'],
    animations: ['idle', 'skitter', 'run', 'attack'],
    defaultMoveAnim: 'skitter',
  },
  vegetation: {
    kind: 'vegetation',
    labelId: 'Vegetasi / Pohon',
    labelEn: 'Vegetation / Tree',
    examplesId: 'Pohon tinggi Mars, palem, pakis, kaktus, jamur bercahaya',
    examplesEn: 'Tall Mars tree, palm, fern, cactus, glowing mushroom',
    requiredParts: ['trunk', 'canopy'],
    optionalParts: ['branch1', 'branch2', 'branch3', 'fronds'],
    animations: ['idle', 'sway_wind', 'pulse', 'static'],
    defaultMoveAnim: 'idle',
  },
  prop_static: {
    kind: 'prop_static',
    labelId: 'Statis / Prop / Bangunan',
    labelEn: 'Static / Prop / Building',
    examplesId: 'Senjata, item, bangunan, rover, kristal, batu bijih',
    examplesEn: 'Weapon, item, building, rover, crystal, ore boulder',
    requiredParts: [],
    optionalParts: ['turret', 'rotor', 'beacon'],
    animations: ['idle', 'pulse', 'work', 'static'],
    defaultMoveAnim: 'static',
  },
};

// =========================================================================
// EMISSIVE LIGHT ANIMATION ENGINE
// Supports steady, blink, pulse, random flicker, strobe, and traveling wave!
// =========================================================================

export type EmissiveAnimMode = 'steady' | 'blink' | 'pulse' | 'flicker' | 'strobe' | 'wave';

export interface EmissiveAnimSpec {
  mode: EmissiveAnimMode;
  /** Frequency in Hz (cycles per second). Default ~2.0 */
  freq?: number;
  /** Phase offset in radians (0..2π). Useful for staggered LEDs / blinking insect backs */
  phase?: number;
  /** Minimum emissive intensity (0..2). Default 0.04 */
  min?: number;
  /** Maximum emissive intensity (0..3). Default 1.45 */
  max?: number;
  /** Duty cycle (0.05..0.95) for blink/strobe modes. Default 0.45 */
  duty?: number;
  /** Deterministic seed for flicker pseudo-random spark/glitch mode */
  seed?: number;
  /** Optional hex color tint override for the emissive glow */
  color?: number;
}

export interface EmissiveAnimTrack {
  material: THREE.MeshLambertMaterial;
  spec: EmissiveAnimSpec;
}

function hash1D(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Pure zero-allocation evaluator for animated emissive intensity at time `t` (seconds).
 */
export function evaluateEmissiveIntensity(spec: EmissiveAnimSpec, t: number): number {
  const min = spec.min ?? 0.04;
  const max = spec.max ?? 1.45;
  const freq = spec.freq ?? 2.0;
  const phase = spec.phase ?? 0;

  if (spec.mode === 'steady') {
    return max;
  }

  if (spec.mode === 'pulse') {
    const wave = 0.5 + 0.5 * Math.sin(t * freq * Math.PI * 2 + phase);
    return min + (max - min) * wave;
  }

  if (spec.mode === 'wave') {
    const raw = 0.5 + 0.5 * Math.sin(t * freq * Math.PI * 2 + phase);
    const sharp = raw * raw * raw;
    return min + (max - min) * sharp;
  }

  if (spec.mode === 'blink') {
    const duty = spec.duty ?? 0.45;
    const cycle = ((t * freq + phase / (Math.PI * 2)) % 1 + 1) % 1;
    // Crisp LED snap with tiny 0.06 rise/fall anti-aliasing edge
    let level = 0;
    if (cycle < duty) {
      const edge = 0.06;
      if (cycle < edge) level = cycle / edge;
      else if (cycle > duty - edge) level = Math.max(0, (duty - cycle) / edge);
      else level = 1;
    }
    return min + (max - min) * level;
  }

  if (spec.mode === 'strobe') {
    const cycle = ((t * freq + phase / (Math.PI * 2)) % 1 + 1) % 1;
    // Double flash beacon (aviation / warning light style)
    const on = (cycle >= 0.0 && cycle < 0.09) || (cycle >= 0.16 && cycle < 0.25);
    return on ? max : min;
  }

  // 'flicker' — deterministic pseudo-random spark / faulty neon / bioluminescent flutter
  const seed = spec.seed ?? 17.3;
  const stepRate = Math.max(4, freq * 8);
  const step = Math.floor(t * stepRate + phase * 3.1);
  const frac = t * stepRate + phase * 3.1 - step;
  const h0 = hash1D(step + seed * 13.7);
  const h1 = hash1D(step + 1 + seed * 13.7);
  const smooth = h0 + (h1 - h0) * frac;
  // Occasional dramatic dip or surge like real electrical / organic flicker
  const glitch = hash1D(Math.floor(t * (freq * 2.3) + seed * 7.1));
  const factor = glitch < 0.14 ? 0.06 : glitch > 0.88 ? 1.0 : 0.25 + smooth * 0.72;
  return min + (max - min) * factor;
}

export function createAnimatedEmissiveMaterial(spec: EmissiveAnimSpec): THREE.MeshLambertMaterial {
  const emissiveHex = spec.color !== undefined ? spec.color : 0xffffff;
  return createGouraudMaterial({
    emissive: emissiveHex,
    emissiveIntensity: evaluateEmissiveIntensity(spec, 0),
    side: THREE.FrontSide,
  });
}

export function updateEmissiveTracks(tracks: EmissiveAnimTrack[], t: number): void {
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i];
    tr.material.emissiveIntensity = evaluateEmissiveIntensity(tr.spec, t);
  }
}

export function emissiveAnimKey(spec: EmissiveAnimSpec): string {
  return `${spec.mode}:${(spec.freq ?? 2).toFixed(2)}:${(spec.phase ?? 0).toFixed(2)}:${(spec.min ?? 0.04).toFixed(2)}:${(spec.max ?? 1.45).toFixed(2)}:${(spec.duty ?? 0.45).toFixed(2)}:${spec.seed ?? 0}:${spec.color ?? -1}`;
}

// =========================================================================
// 1. BIPED V3 SKELETON SOLVER (15 Bones: Human / Astronaut / Ape / Trooper)
// Supports: idle, idle_look, idle_stretch, walk, run, crouch, jump, work,
//           battle_aim, battle_fire, battle_slash, battle_throw,
//           battle_block, battle_dodge
// =========================================================================

export interface BipedRigBones {
  pelvis: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftUpperArm: THREE.Group;
  leftForearm: THREE.Group;
  leftHand: THREE.Group;
  rightUpperArm: THREE.Group;
  rightForearm: THREE.Group;
  rightHand: THREE.Group;
  leftThigh: THREE.Group;
  leftShin: THREE.Group;
  leftFoot: THREE.Group;
  rightThigh: THREE.Group;
  rightShin: THREE.Group;
  rightFoot: THREE.Group;
  tail?: THREE.Group;
}

export function animateBipedSkeleton(
  b: BipedRigBones,
  hipY: number,
  s: number,
  anim: ObjectAnimId,
  t: number
): void {
  // Reset all 15 bones cleanly to neutral bind pose (zero allocations)
  b.pelvis.position.set(0, hipY, 0);
  b.pelvis.rotation.set(0, 0, 0);
  b.torso.position.set(0, 0, 0);
  b.torso.rotation.set(0, 0, 0);
  b.head.rotation.set(0, 0, 0);

  b.leftUpperArm.rotation.set(0, 0, 0.06);
  b.leftForearm.rotation.set(0, 0, 0);
  b.leftHand.rotation.set(0, 0, 0);

  b.rightUpperArm.rotation.set(0, 0, -0.06);
  b.rightForearm.rotation.set(0, 0, 0);
  b.rightHand.rotation.set(0, 0, 0);

  b.leftThigh.rotation.set(0, 0, 0);
  b.leftShin.rotation.set(0, 0, 0);
  b.leftFoot.rotation.set(0, 0, 0);

  b.rightThigh.rotation.set(0, 0, 0);
  b.rightShin.rotation.set(0, 0, 0);
  b.rightFoot.rotation.set(0, 0, 0);

  if (b.tail) {
    b.tail.rotation.set(0, Math.sin(t * 2.1) * 0.16, 0);
  }

  if (anim === 'walk') {
    const phase = t * 8.4;
    const swing = Math.sin(phase);
    const cosP = Math.cos(phase);
    const bounce = Math.abs(cosP);
    b.pelvis.position.y = hipY + (bounce - 0.5) * 0.042 * s;
    b.pelvis.rotation.z = swing * 0.038;
    b.torso.rotation.x = 0.075;
    b.torso.rotation.y = swing * 0.12;
    b.head.rotation.y = -swing * 0.07;

    b.leftThigh.rotation.x = swing * 0.66;
    b.rightThigh.rotation.x = -swing * 0.66;
    b.leftShin.rotation.x = Math.max(0, -cosP) * 0.78 + 0.06;
    b.rightShin.rotation.x = Math.max(0, cosP) * 0.78 + 0.06;
    b.leftFoot.rotation.x = -b.leftThigh.rotation.x * 0.28 - b.leftShin.rotation.x * 0.35;
    b.rightFoot.rotation.x = -b.rightThigh.rotation.x * 0.28 - b.rightShin.rotation.x * 0.35;

    b.leftUpperArm.rotation.x = -swing * 0.56;
    b.rightUpperArm.rotation.x = swing * 0.56;
    b.leftForearm.rotation.x = -0.24 - Math.max(0, swing) * 0.44;
    b.rightForearm.rotation.x = -0.24 - Math.max(0, -swing) * 0.44;
    b.leftHand.rotation.z = 0.04;
    b.rightHand.rotation.z = -0.04;
  } else if (anim === 'run') {
    // Athletic high-energy sprint: forward lean, big knee drive, bent pumping arms!
    const phase = t * 11.8;
    const swing = Math.sin(phase);
    const cosP = Math.cos(phase);
    const flight = Math.abs(cosP);

    b.pelvis.position.y = hipY - 0.035 * s + flight * 0.095 * s;
    b.pelvis.rotation.z = swing * 0.065;
    b.torso.rotation.x = 0.28 + flight * 0.05;
    b.torso.rotation.y = swing * 0.22;
    b.head.rotation.x = -0.18;
    b.head.rotation.y = -swing * 0.14;

    b.leftThigh.rotation.x = swing * 1.05 - 0.12;
    b.rightThigh.rotation.x = -swing * 1.05 - 0.12;
    b.leftShin.rotation.x = Math.max(0, -cosP) * 1.28 + 0.18;
    b.rightShin.rotation.x = Math.max(0, cosP) * 1.28 + 0.18;
    b.leftFoot.rotation.x = -b.leftThigh.rotation.x * 0.22 - b.leftShin.rotation.x * 0.32;
    b.rightFoot.rotation.x = -b.rightThigh.rotation.x * 0.22 - b.rightShin.rotation.x * 0.32;

    b.leftUpperArm.rotation.set(-swing * 0.92 - 0.1, 0, 0.14);
    b.rightUpperArm.rotation.set(swing * 0.92 - 0.1, 0, -0.14);
    b.leftForearm.rotation.x = -1.05 - Math.max(0, swing) * 0.32;
    b.rightForearm.rotation.x = -1.05 - Math.max(0, -swing) * 0.32;
  } else if (anim === 'crouch') {
    // Deep stealth crouch with steady breathing & alert head scan
    const breath = Math.sin(t * 2.6);
    b.pelvis.position.y = hipY - 0.24 * s + breath * 0.012 * s;
    b.pelvis.position.z = -0.04 * s;
    b.torso.rotation.x = 0.36 + breath * 0.025;
    b.head.rotation.x = -0.28;
    b.head.rotation.y = Math.sin(t * 1.1) * 0.22;

    b.leftThigh.rotation.x = -1.02;
    b.leftShin.rotation.x = 1.56;
    b.leftFoot.rotation.x = -0.52;

    b.rightThigh.rotation.x = -0.78;
    b.rightShin.rotation.x = 1.32;
    b.rightFoot.rotation.x = -0.52;

    b.leftUpperArm.rotation.set(-0.46 + breath * 0.03, 0.12, 0.18);
    b.leftForearm.rotation.x = -0.72;
    b.rightUpperArm.rotation.set(-0.52 + breath * 0.03, -0.12, -0.18);
    b.rightForearm.rotation.x = -0.68;
  } else if (anim === 'jump') {
    // Complete athletic jump loop: crouch anticipation -> explosive launch -> tuck peak -> landing cushion!
    const cycle = ((t * 0.95) % 1 + 1) % 1;
    let dy = 0;
    let thighAngle = 0;
    let shinAngle = 0;
    let armLift = 0;
    let torsoPitch = 0;

    if (cycle < 0.2) {
      // Anticipation squash
      const p = Math.sin((cycle / 0.2) * Math.PI);
      dy = -0.16 * s * p;
      thighAngle = -0.72 * p;
      shinAngle = 1.18 * p;
      armLift = 0.55 * p;
      torsoPitch = 0.26 * p;
    } else if (cycle < 0.78) {
      // Airborne parabolic arc!
      const airP = (cycle - 0.2) / 0.58;
      const arc = Math.sin(airP * Math.PI);
      dy = arc * 0.54 * s;
      // Tuck knees near apex, extend legs for landing
      const tuck = Math.pow(arc, 0.8);
      thighAngle = -0.68 * tuck + (airP > 0.75 ? 0.12 : 0);
      shinAngle = 1.05 * tuck + 0.1;
      armLift = -1.65 * tuck - 0.2;
      torsoPitch = 0.12 * (1 - arc);
    } else {
      // Landing cushion & spring back
      const landP = (cycle - 0.78) / 0.22;
      const shock = Math.sin(landP * Math.PI);
      dy = -0.14 * s * shock;
      thighAngle = -0.62 * shock;
      shinAngle = 1.02 * shock;
      armLift = 0.35 * shock;
      torsoPitch = 0.22 * shock;
    }

    b.pelvis.position.y = hipY + dy;
    b.torso.rotation.x = torsoPitch;
    b.head.rotation.x = -torsoPitch * 0.5;
    b.leftThigh.rotation.x = thighAngle;
    b.rightThigh.rotation.x = thighAngle * 0.92;
    b.leftShin.rotation.x = shinAngle;
    b.rightShin.rotation.x = shinAngle * 0.94;
    b.leftFoot.rotation.x = -(thighAngle + shinAngle) * 0.45;
    b.rightFoot.rotation.x = -(thighAngle + shinAngle) * 0.45;

    b.leftUpperArm.rotation.set(armLift, 0, 0.22);
    b.rightUpperArm.rotation.set(armLift, 0, -0.22);
    b.leftForearm.rotation.x = -0.42;
    b.rightForearm.rotation.x = -0.42;
  } else if (anim === 'idle_look') {
    // Active explorer scanning the horizon & shifting weight
    const scan = Math.sin(t * 1.15);
    const breath = Math.sin(t * 2.2);
    b.pelvis.rotation.y = scan * 0.14;
    b.pelvis.position.y = hipY + breath * 0.006 * s;
    b.torso.rotation.y = scan * 0.2;
    b.torso.rotation.x = breath * 0.02;
    b.head.rotation.y = scan * 0.48;
    b.head.rotation.x = -0.06 + Math.sin(t * 1.9) * 0.06;

    b.leftUpperArm.rotation.set(-0.08 + breath * 0.03, 0, 0.09);
    b.leftForearm.rotation.x = -0.24;
    b.rightUpperArm.rotation.set(-0.34 + Math.max(0, scan) * 0.12, -0.12, -0.14);
    b.rightForearm.rotation.x = -0.64;
    b.leftThigh.rotation.x = -0.04;
    b.leftShin.rotation.x = 0.08;
    b.rightThigh.rotation.x = 0.04;
    b.rightShin.rotation.x = 0.04;
  } else if (anim === 'idle_stretch') {
    // Relaxed shoulder-roll & arm-raise stretch idle
    const wave = 0.5 + 0.5 * Math.sin(t * 1.6);
    const stretch = Math.pow(wave, 1.5);
    b.pelvis.position.y = hipY + stretch * 0.018 * s;
    b.torso.rotation.x = -0.12 * stretch;
    b.head.rotation.x = -0.18 * stretch;
    b.head.rotation.z = Math.sin(t * 1.6) * 0.12;
    b.leftUpperArm.rotation.set(-1.35 * stretch - 0.08, 0, 0.25 + stretch * 0.22);
    b.rightUpperArm.rotation.set(-1.35 * stretch - 0.08, 0, -0.25 - stretch * 0.22);
    b.leftForearm.rotation.x = -0.35 - 0.25 * stretch;
    b.rightForearm.rotation.x = -0.35 - 0.25 * stretch;
    b.leftThigh.rotation.x = -0.03;
    b.leftShin.rotation.x = 0.06;
    b.rightThigh.rotation.x = -0.03;
    b.rightShin.rotation.x = 0.06;
  } else if (anim === 'work') {
    const strike = Math.sin(t * 6.8);
    b.pelvis.position.y = hipY - 0.02 * s;
    b.torso.rotation.x = 0.14 + Math.max(0, strike) * 0.12;
    b.head.rotation.x = 0.12;
    b.rightUpperArm.rotation.x = -1.0 + strike * 0.65;
    b.rightForearm.rotation.x = -0.45 - Math.max(0, -strike) * 0.38;
    b.rightHand.rotation.x = strike * 0.25;
    b.leftUpperArm.rotation.x = -0.45 + strike * 0.25;
    b.leftForearm.rotation.x = -0.48;
    b.leftThigh.rotation.x = -0.16;
    b.leftShin.rotation.x = 0.26;
    b.leftFoot.rotation.x = -0.1;
    b.rightThigh.rotation.x = 0.16;
    b.rightShin.rotation.x = 0.16;
  } else if (anim === 'battle_aim') {
    const sway = Math.sin(t * 3.0) * 0.025;
    b.pelvis.position.y = hipY - 0.032 * s;
    b.torso.rotation.y = -0.28;
    b.torso.rotation.x = 0.08;
    b.head.rotation.y = 0.28;
    b.rightUpperArm.rotation.set(-1.08 + sway, -0.12, -0.06);
    b.rightForearm.rotation.set(-0.36, 0, 0);
    b.leftUpperArm.rotation.set(-0.88 + sway, 0.38, 0.14);
    b.leftForearm.rotation.set(-0.46, 0, 0);
    b.leftThigh.rotation.x = -0.28;
    b.leftShin.rotation.x = 0.34;
    b.leftFoot.rotation.x = -0.08;
    b.rightThigh.rotation.x = 0.22;
    b.rightShin.rotation.x = 0.24;
    b.rightFoot.rotation.x = -0.2;
  } else if (anim === 'battle_fire') {
    const kick = Math.max(0, Math.sin(t * 14.0));
    b.pelvis.position.y = hipY - 0.036 * s;
    b.torso.rotation.y = -0.3;
    b.torso.rotation.x = 0.04 - 0.12 * kick;
    b.head.rotation.y = 0.3;
    b.rightUpperArm.rotation.set(-1.14 - kick * 0.26, -0.1, -0.06);
    b.rightForearm.rotation.set(-0.36 - kick * 0.16, 0, 0);
    b.leftUpperArm.rotation.set(-0.92 - kick * 0.16, 0.38, 0.14);
    b.leftForearm.rotation.set(-0.46, 0, 0);
    b.leftThigh.rotation.x = -0.3;
    b.leftShin.rotation.x = 0.38;
    b.leftFoot.rotation.x = -0.08;
    b.rightThigh.rotation.x = 0.26;
    b.rightShin.rotation.x = 0.26;
    b.rightFoot.rotation.x = -0.22;
  } else if (anim === 'battle_slash' || anim === 'attack') {
    const phase = Math.sin(t * 9.5);
    b.pelvis.position.y = hipY - 0.04 * s;
    b.torso.rotation.y = phase * 0.58;
    b.torso.rotation.x = 0.18;
    b.head.rotation.y = -phase * 0.3;
    b.rightUpperArm.rotation.set(-1.15 + phase * 0.85, -0.25 + phase * 0.45, -0.28);
    b.rightForearm.rotation.set(-0.38 - Math.max(0, -phase) * 0.42, 0, 0);
    b.leftUpperArm.rotation.set(-0.48 - phase * 0.3, 0.2, 0.28);
    b.leftForearm.rotation.set(-0.48, 0, 0);
    b.leftThigh.rotation.x = -0.34;
    b.leftShin.rotation.x = 0.42;
    b.leftFoot.rotation.x = -0.1;
    b.rightThigh.rotation.x = 0.32;
    b.rightShin.rotation.x = 0.24;
  } else if (anim === 'battle_throw') {
    const phase = Math.sin(t * 8.0);
    b.pelvis.position.y = hipY - 0.032 * s;
    b.torso.rotation.y = -0.32 + phase * 0.48;
    b.torso.rotation.x = 0.1 + phase * 0.12;
    b.head.rotation.y = 0.22 - phase * 0.32;
    b.rightUpperArm.rotation.set(-1.85 + phase * 1.15, -0.12, -0.14);
    b.rightForearm.rotation.set(-0.45 + phase * 0.3, 0, 0);
    b.leftUpperArm.rotation.set(-0.55 - phase * 0.28, 0.28, 0.18);
    b.leftForearm.rotation.set(-0.42, 0, 0);
    b.leftThigh.rotation.x = -0.28;
    b.leftShin.rotation.x = 0.34;
    b.rightThigh.rotation.x = 0.26;
    b.rightShin.rotation.x = 0.24;
  } else if (anim === 'battle_block') {
    // Braced cross-forearm shield guard stance
    const brace = Math.sin(t * 4.2) * 0.04;
    b.pelvis.position.y = hipY - 0.11 * s;
    b.torso.rotation.set(0.16, -0.24, 0);
    b.head.rotation.set(0.08, 0.22, 0);
    b.rightUpperArm.rotation.set(-1.12 + brace, -0.58, -0.32);
    b.rightForearm.rotation.set(-1.18, 0.35, 0.25);
    b.leftUpperArm.rotation.set(-1.04 - brace, 0.65, 0.35);
    b.leftForearm.rotation.set(-1.12, -0.32, -0.22);
    b.leftThigh.rotation.x = -0.52;
    b.leftShin.rotation.x = 0.72;
    b.leftFoot.rotation.x = -0.2;
    b.rightThigh.rotation.x = 0.26;
    b.rightShin.rotation.x = 0.42;
    b.rightFoot.rotation.x = -0.3;
  } else if (anim === 'battle_dodge') {
    // Agile lateral dodge weave with dynamic tuck
    const weave = Math.sin(t * 5.6);
    const hop = Math.abs(weave);
    b.pelvis.position.set(weave * 0.26 * s, hipY - 0.08 * s + hop * 0.14 * s, 0);
    b.pelvis.rotation.z = -weave * 0.26;
    b.torso.rotation.set(0.2, weave * 0.28, -weave * 0.14);
    b.head.rotation.y = -weave * 0.28;
    b.leftUpperArm.rotation.set(-0.55, 0.15, 0.42);
    b.leftForearm.rotation.x = -0.78;
    b.rightUpperArm.rotation.set(-0.55, -0.15, -0.42);
    b.rightForearm.rotation.x = -0.78;
    b.leftThigh.rotation.x = -0.48 - hop * 0.25;
    b.leftShin.rotation.x = 0.78 + hop * 0.25;
    b.rightThigh.rotation.x = -0.28 - hop * 0.2;
    b.rightShin.rotation.x = 0.58 + hop * 0.2;
  } else {
    // 'idle' — Relaxed breathing idle with subtle head glance & weight shift
    const br = Math.sin(t * 2.3);
    b.torso.position.y = br * 0.009 * s;
    b.torso.rotation.x = br * 0.016;
    b.head.rotation.y = Math.sin(t * 0.95) * 0.13;
    b.head.rotation.x = br * 0.025;
    b.leftUpperArm.rotation.set(br * 0.04, 0, 0.06 + br * 0.02);
    b.rightUpperArm.rotation.set(-br * 0.04, 0, -0.06 - br * 0.02);
    b.leftForearm.rotation.x = -0.16 - br * 0.03;
    b.rightForearm.rotation.x = -0.16 - br * 0.03;
    b.leftThigh.rotation.x = -0.03;
    b.leftShin.rotation.x = 0.06;
    b.leftFoot.rotation.x = -0.03;
    b.rightThigh.rotation.x = -0.03;
    b.rightShin.rotation.x = 0.06;
    b.rightFoot.rotation.x = -0.03;
  }
}

// =========================================================================
// 2. QUADRUPED V3 SOLVER (Wolf, Cat, Dog, Buffalo, Cow, Cave Mouse)
// =========================================================================

export interface QuadrupedRigBones {
  body: THREE.Group;
  head?: THREE.Group;
  neck?: THREE.Group;
  tail?: THREE.Group;
  frontLeftLeg?: THREE.Group;
  frontRightLeg?: THREE.Group;
  backLeftLeg?: THREE.Group;
  backRightLeg?: THREE.Group;
}

export function animateQuadrupedSkeleton(
  b: QuadrupedRigBones,
  baseY: number,
  anim: ObjectAnimId,
  t: number
): void {
  b.body.position.set(0, baseY, 0);
  b.body.rotation.set(0, 0, 0);
  if (b.head) b.head.rotation.set(0, 0, 0);
  if (b.neck) b.neck.rotation.set(0, 0, 0);
  if (b.tail) b.tail.rotation.set(0, 0, 0);
  if (b.frontLeftLeg) b.frontLeftLeg.rotation.set(0, 0, 0);
  if (b.frontRightLeg) b.frontRightLeg.rotation.set(0, 0, 0);
  if (b.backLeftLeg) b.backLeftLeg.rotation.set(0, 0, 0);
  if (b.backRightLeg) b.backRightLeg.rotation.set(0, 0, 0);

  if (anim === 'walk') {
    // Diagonal trot gait: (FL + BR) in phase, (FR + BL) opposite
    const s = Math.sin(t * 8.2);
    const bounce = Math.abs(Math.cos(t * 8.2));
    b.body.position.y = baseY + bounce * 0.032;
    b.body.rotation.z = s * 0.04;
    if (b.frontLeftLeg) b.frontLeftLeg.rotation.x = s * 0.58;
    if (b.backRightLeg) b.backRightLeg.rotation.x = s * 0.52;
    if (b.frontRightLeg) b.frontRightLeg.rotation.x = -s * 0.58;
    if (b.backLeftLeg) b.backLeftLeg.rotation.x = -s * 0.52;
    if (b.head) b.head.rotation.x = -bounce * 0.08;
    if (b.tail) b.tail.rotation.y = s * 0.35;
  } else if (anim === 'run') {
    // Bounding gallop: front pair & hind pair surge together!
    const p = t * 11.4;
    const front = Math.sin(p);
    const back = Math.sin(p - 1.15);
    const pitch = Math.cos(p) * 0.16;
    b.body.position.y = baseY + Math.max(0, Math.sin(p - 0.4)) * 0.12;
    b.body.rotation.x = pitch;
    if (b.frontLeftLeg) b.frontLeftLeg.rotation.x = front * 0.85;
    if (b.frontRightLeg) b.frontRightLeg.rotation.x = Math.sin(p + 0.25) * 0.85;
    if (b.backLeftLeg) b.backLeftLeg.rotation.x = back * 0.9;
    if (b.backRightLeg) b.backRightLeg.rotation.x = Math.sin(p - 0.9) * 0.9;
    if (b.head) b.head.rotation.x = -pitch * 0.65;
    if (b.tail) {
      b.tail.rotation.x = -0.25 + back * 0.25;
      b.tail.rotation.y = Math.sin(p * 0.5) * 0.22;
    }
  } else if (anim === 'jump' || anim === 'hop') {
    const hop = Math.abs(Math.sin(t * 5.2));
    b.body.position.y = baseY + hop * 0.24;
    b.body.rotation.x = -Math.sin(t * 5.2) * 0.22;
    if (b.frontLeftLeg) b.frontLeftLeg.rotation.x = -hop * 0.72;
    if (b.frontRightLeg) b.frontRightLeg.rotation.x = -hop * 0.72;
    if (b.backLeftLeg) b.backLeftLeg.rotation.x = hop * 0.82;
    if (b.backRightLeg) b.backRightLeg.rotation.x = hop * 0.82;
    if (b.tail) b.tail.rotation.x = -hop * 0.35;
  } else if (anim === 'attack') {
    const p = Math.sin(t * 7.5);
    const lunge = Math.max(0, p);
    b.body.position.z = lunge * 0.18;
    b.body.position.y = baseY + lunge * 0.08;
    b.body.rotation.x = -lunge * 0.22;
    if (b.head) b.head.rotation.x = lunge * 0.34;
    if (b.frontLeftLeg) b.frontLeftLeg.rotation.x = -lunge * 0.85;
    if (b.frontRightLeg) b.frontRightLeg.rotation.x = -lunge * 0.65;
    if (b.tail) b.tail.rotation.x = 0.35;
  } else if (anim === 'idle_look') {
    const scan = Math.sin(t * 1.4);
    b.body.position.y = baseY + Math.sin(t * 2.4) * 0.008;
    if (b.head) {
      b.head.rotation.y = scan * 0.45;
      b.head.rotation.x = -0.06 + Math.sin(t * 2.2) * 0.08;
    }
    if (b.tail) b.tail.rotation.y = Math.sin(t * 3.8) * 0.42;
  } else {
    // Idle breathing & tail wag
    const br = Math.sin(t * 2.5);
    b.body.position.y = baseY + br * 0.01;
    if (b.head) {
      b.head.rotation.y = Math.sin(t * 1.2) * 0.18;
      b.head.rotation.x = br * 0.04;
    }
    if (b.tail) b.tail.rotation.y = Math.sin(t * 3.2) * 0.32;
  }
}

// =========================================================================
// 3. REPTILE V3 SOLVER (Lizard, Crocodile, Iguana — lateral sprawl gait)
// =========================================================================

export function animateReptileSkeleton(
  b: QuadrupedRigBones,
  baseY: number,
  anim: ObjectAnimId,
  t: number
): void {
  b.body.position.set(0, baseY, 0);
  b.body.rotation.set(0, 0, 0);
  if (b.head) b.head.rotation.set(0, 0, 0);
  if (b.tail) b.tail.rotation.set(0, 0, 0);
  if (b.frontLeftLeg) b.frontLeftLeg.rotation.set(0, 0, 0);
  if (b.frontRightLeg) b.frontRightLeg.rotation.set(0, 0, 0);
  if (b.backLeftLeg) b.backLeftLeg.rotation.set(0, 0, 0);
  if (b.backRightLeg) b.backRightLeg.rotation.set(0, 0, 0);

  if (anim === 'walk' || anim === 'run') {
    const speed = anim === 'run' ? 14.0 : 9.4;
    const amp = anim === 'run' ? 1.25 : 1.0;
    const w = Math.sin(t * speed);
    const c = Math.cos(t * speed);
    // Classic reptile S-curve spinal undulation + sweeping sprawled limbs
    b.body.rotation.y = w * 0.2 * amp;
    b.body.rotation.z = c * 0.05 * amp;
    if (b.head) b.head.rotation.y = -w * 0.22 * amp;
    if (b.tail) b.tail.rotation.y = -w * 0.56 * amp;
    if (b.frontLeftLeg) {
      b.frontLeftLeg.rotation.y = w * 0.62 * amp;
      b.frontLeftLeg.rotation.z = Math.max(0, c) * 0.26;
    }
    if (b.backRightLeg) {
      b.backRightLeg.rotation.y = w * 0.58 * amp;
      b.backRightLeg.rotation.z = -Math.max(0, c) * 0.24;
    }
    if (b.frontRightLeg) {
      b.frontRightLeg.rotation.y = -w * 0.62 * amp;
      b.frontRightLeg.rotation.z = -Math.max(0, -c) * 0.26;
    }
    if (b.backLeftLeg) {
      b.backLeftLeg.rotation.y = -w * 0.58 * amp;
      b.backLeftLeg.rotation.z = Math.max(0, -c) * 0.24;
    }
  } else if (anim === 'attack') {
    const strike = Math.max(0, Math.sin(t * 8.2));
    b.body.position.z = strike * 0.2;
    b.body.rotation.x = -strike * 0.16;
    if (b.head) b.head.rotation.x = -0.18 + strike * 0.42;
    if (b.tail) b.tail.rotation.y = Math.sin(t * 12) * 0.5;
  } else {
    b.body.position.y = baseY + Math.sin(t * 2.6) * 0.008;
    if (b.head) {
      b.head.rotation.y = Math.sin(t * 1.4) * 0.24;
      b.head.rotation.x = Math.sin(t * 2.6) * 0.04;
    }
    if (b.tail) b.tail.rotation.y = Math.sin(t * 2.1) * 0.24;
  }
}

// =========================================================================
// 4. SERPENT V3 SOLVER (Snake, Cobra, Sandworm — traveling sinusoidal spine)
// =========================================================================

export interface SerpentRigBones {
  root?: THREE.Group;
  body?: THREE.Group;
  head?: THREE.Group;
  seg1?: THREE.Group;
  seg2?: THREE.Group;
  seg3?: THREE.Group;
  seg4?: THREE.Group;
  tail?: THREE.Group;
}

export function animateSerpentSkeleton(
  b: SerpentRigBones,
  baseY: number,
  anim: ObjectAnimId,
  t: number
): void {
  const segs = [b.seg1, b.seg2, b.seg3, b.seg4, b.tail].filter(Boolean) as THREE.Group[];
  if (b.body) {
    b.body.position.set(0, baseY, 0);
    b.body.rotation.set(0, 0, 0);
  }
  if (b.head) b.head.rotation.set(0, 0, 0);
  for (let i = 0; i < segs.length; i++) {
    segs[i].rotation.set(0, 0, 0);
  }

  if (anim === 'slither' || anim === 'walk' || anim === 'run') {
    const speed = anim === 'run' ? 9.6 : 6.2;
    const amp = anim === 'run' ? 0.42 : 0.3;
    if (b.head) {
      b.head.rotation.y = Math.sin(t * speed) * amp * 0.8;
      b.head.rotation.z = Math.cos(t * speed) * 0.14;
    }
    if (b.body) {
      b.body.rotation.y = Math.sin(t * speed - 0.5) * 0.18;
    }
    for (let i = 0; i < segs.length; i++) {
      const phase = t * speed - (i + 1) * 0.95;
      segs[i].rotation.y = Math.sin(phase) * (amp + i * 0.04);
    }
  } else if (anim === 'attack') {
    const strike = Math.max(0, Math.sin(t * 7.2));
    if (b.head) {
      b.head.rotation.x = -0.22 + strike * 0.65;
      b.head.rotation.y = Math.sin(t * 14) * 0.08;
    }
    if (b.body) {
      b.body.position.z = strike * 0.22;
    }
    for (let i = 0; i < segs.length; i++) {
      segs[i].rotation.y = Math.sin(t * 10 - i * 0.8) * 0.25;
    }
  } else {
    // Hypnotic alert cobra sway
    if (b.head) {
      b.head.rotation.z = Math.sin(t * 2.4) * 0.15;
      b.head.rotation.y = Math.cos(t * 1.9) * 0.24;
    }
    for (let i = 0; i < segs.length; i++) {
      segs[i].rotation.y = Math.sin(t * 2.1 - i * 0.7) * 0.12;
    }
  }
}

// =========================================================================
// 5. FLYING BIRD V3 SOLVER (Eagle, Hawk, Alien Flyer)
// =========================================================================

export interface BirdRigBones {
  body: THREE.Group;
  head?: THREE.Group;
  tail?: THREE.Group;
  leftWing?: THREE.Group;
  rightWing?: THREE.Group;
  leftLeg?: THREE.Group;
  rightLeg?: THREE.Group;
}

export function animateBirdFlyingSkeleton(
  b: BirdRigBones,
  baseY: number,
  anim: ObjectAnimId,
  t: number
): void {
  b.body.position.set(0, baseY, 0);
  b.body.rotation.set(0, 0, 0);
  if (b.head) b.head.rotation.set(0, 0, 0);
  if (b.tail) b.tail.rotation.set(0, 0, 0);
  if (b.leftWing) b.leftWing.rotation.set(0, 0, 0);
  if (b.rightWing) b.rightWing.rotation.set(0, 0, 0);
  if (b.leftLeg) b.leftLeg.rotation.set(0, 0, 0);
  if (b.rightLeg) b.rightLeg.rotation.set(0, 0, 0);

  if (anim === 'fly' || anim === 'walk' || anim === 'run') {
    const speed = anim === 'run' ? 11.5 : 8.2;
    const flap = Math.sin(t * speed);
    const lift = Math.cos(t * speed);
    b.body.position.y = baseY + 0.18 + lift * 0.085;
    b.body.rotation.x = 0.08 + lift * 0.06;
    if (b.leftWing) {
      b.leftWing.rotation.z = flap * 0.78 + 0.12;
      b.leftWing.rotation.y = lift * 0.14;
    }
    if (b.rightWing) {
      b.rightWing.rotation.z = -flap * 0.78 - 0.12;
      b.rightWing.rotation.y = -lift * 0.14;
    }
    if (b.tail) b.tail.rotation.x = -lift * 0.14;
    if (b.leftLeg) b.leftLeg.rotation.x = 0.55;
    if (b.rightLeg) b.rightLeg.rotation.x = 0.55;
  } else if (anim === 'dive') {
    const vib = Math.sin(t * 22) * 0.04;
    b.body.position.y = baseY + 0.12;
    b.body.rotation.x = 0.48;
    if (b.leftWing) {
      b.leftWing.rotation.z = -0.35 + vib;
      b.leftWing.rotation.y = -0.52;
    }
    if (b.rightWing) {
      b.rightWing.rotation.z = 0.35 - vib;
      b.rightWing.rotation.y = 0.52;
    }
    if (b.tail) b.tail.rotation.x = -0.25;
  } else if (anim === 'attack') {
    const swoop = Math.sin(t * 9.0);
    b.body.position.y = baseY + 0.15 + Math.abs(swoop) * 0.12;
    b.body.rotation.x = -0.22 + swoop * 0.25;
    if (b.leftWing) b.leftWing.rotation.z = swoop * 0.85 + 0.25;
    if (b.rightWing) b.rightWing.rotation.z = -swoop * 0.85 - 0.25;
    if (b.leftLeg) b.leftLeg.rotation.x = -0.78;
    if (b.rightLeg) b.rightLeg.rotation.x = -0.78;
  } else {
    // Hover / gliding idle with gentle thermal wingbeat
    const glide = Math.sin(t * 3.8);
    b.body.position.y = baseY + 0.12 + Math.cos(t * 3.8) * 0.05;
    if (b.leftWing) b.leftWing.rotation.z = glide * 0.38 + 0.16;
    if (b.rightWing) b.rightWing.rotation.z = -glide * 0.38 - 0.16;
    if (b.head) b.head.rotation.y = Math.sin(t * 1.5) * 0.28;
    if (b.tail) b.tail.rotation.x = glide * 0.1;
  }
}

// =========================================================================
// 6. GROUND BIRD V3 SOLVER (Chicken, Mars Quail, Ostrich)
// =========================================================================

export function animateBirdGroundSkeleton(
  b: BirdRigBones,
  baseY: number,
  anim: ObjectAnimId,
  t: number
): void {
  b.body.position.set(0, baseY, 0);
  b.body.rotation.set(0, 0, 0);
  if (b.head) b.head.rotation.set(0, 0, 0);
  if (b.tail) b.tail.rotation.set(0, 0, 0);
  if (b.leftWing) b.leftWing.rotation.set(0, 0, 0);
  if (b.rightWing) b.rightWing.rotation.set(0, 0, 0);
  if (b.leftLeg) b.leftLeg.rotation.set(0, 0, 0);
  if (b.rightLeg) b.rightLeg.rotation.set(0, 0, 0);

  if (anim === 'walk' || anim === 'run') {
    const speed = anim === 'run' ? 13.5 : 8.6;
    const stride = anim === 'run' ? 0.82 : 0.56;
    const s = Math.sin(t * speed);
    const bob = Math.abs(Math.cos(t * speed));
    b.body.position.y = baseY + bob * 0.04;
    b.body.rotation.z = s * 0.08;
    b.body.rotation.x = anim === 'run' ? 0.22 : 0.08;
    if (b.leftLeg) b.leftLeg.rotation.x = s * stride;
    if (b.rightLeg) b.rightLeg.rotation.x = -s * stride;
    // Iconic chicken/quail forward head-bob synchronized with steps!
    if (b.head) b.head.rotation.x = bob * 0.28 - 0.1;
    if (b.leftWing) b.leftWing.rotation.z = anim === 'run' ? 0.35 + bob * 0.25 : 0.08;
    if (b.rightWing) b.rightWing.rotation.z = anim === 'run' ? -0.35 - bob * 0.25 : -0.08;
    if (b.tail) b.tail.rotation.x = -bob * 0.16;
  } else if (anim === 'hop') {
    const hop = Math.abs(Math.sin(t * 6.4));
    b.body.position.y = baseY + hop * 0.18;
    b.body.rotation.x = hop * 0.14;
    if (b.leftWing) b.leftWing.rotation.z = hop * 0.65;
    if (b.rightWing) b.rightWing.rotation.z = -hop * 0.65;
    if (b.leftLeg) b.leftLeg.rotation.x = -hop * 0.45;
    if (b.rightLeg) b.rightLeg.rotation.x = -hop * 0.45;
    if (b.tail) b.tail.rotation.x = -hop * 0.24;
  } else if (anim === 'peck') {
    // Double ground-peck foraging animation!
    const cycle = ((t * 0.9) % 1 + 1) % 1;
    let peck = 0;
    if (cycle < 0.22) peck = Math.sin((cycle / 0.22) * Math.PI);
    else if (cycle > 0.32 && cycle < 0.54) peck = Math.sin(((cycle - 0.32) / 0.22) * Math.PI);
    b.body.rotation.x = peck * 0.48;
    if (b.head) b.head.rotation.x = peck * 0.62;
    if (b.tail) b.tail.rotation.x = peck * 0.28;
  } else if (anim === 'attack') {
    const fl = Math.sin(t * 14);
    b.body.position.y = baseY + Math.abs(fl) * 0.12;
    b.body.rotation.x = -0.18;
    if (b.leftWing) b.leftWing.rotation.z = 0.55 + fl * 0.5;
    if (b.rightWing) b.rightWing.rotation.z = -0.55 - fl * 0.5;
    if (b.head) b.head.rotation.x = 0.35;
  } else {
    // Alert bobbing & head twitch idle
    const b1 = Math.sin(t * 2.4);
    b.body.position.y = baseY + b1 * 0.01;
    if (b.head) {
      b.head.rotation.y = Math.sin(t * 1.9) * 0.34;
      b.head.rotation.x = b1 * 0.08;
    }
    if (b.tail) b.tail.rotation.x = b1 * 0.1;
  }
}

// =========================================================================
// 7. HEXAPOD INSECT V3 SOLVER (6-Legged Alternating Tripod Gait!)
//    Beetles, Ants, Firefly-Scarabs, Mars Blink-Back Bugs
// =========================================================================

export interface InsectHexapodBones {
  thorax: THREE.Group;
  head?: THREE.Group;
  abdomen?: THREE.Group;
  antennaL?: THREE.Group;
  antennaR?: THREE.Group;
  legL1?: THREE.Group;
  legL2?: THREE.Group;
  legL3?: THREE.Group;
  legR1?: THREE.Group;
  legR2?: THREE.Group;
  legR3?: THREE.Group;
  leftWing?: THREE.Group;
  rightWing?: THREE.Group;
}

export function animateInsectHexapodSkeleton(
  b: InsectHexapodBones,
  baseY: number,
  anim: ObjectAnimId,
  t: number
): void {
  b.thorax.position.set(0, baseY, 0);
  b.thorax.rotation.set(0, 0, 0);
  if (b.head) b.head.rotation.set(0, 0, 0);
  if (b.abdomen) b.abdomen.rotation.set(0, 0, 0);
  if (b.antennaL) b.antennaL.rotation.set(0, 0, 0);
  if (b.antennaR) b.antennaR.rotation.set(0, 0, 0);
  if (b.leftWing) b.leftWing.rotation.set(0, 0, 0);
  if (b.rightWing) b.rightWing.rotation.set(0, 0, 0);

  const resetLeg = (l?: THREE.Group) => {
    if (l) l.rotation.set(0, 0, 0);
  };
  resetLeg(b.legL1);
  resetLeg(b.legL2);
  resetLeg(b.legL3);
  resetLeg(b.legR1);
  resetLeg(b.legR2);
  resetLeg(b.legR3);

  if (anim === 'skitter' || anim === 'walk' || anim === 'run') {
    // Authentic insect alternating tripod gait:
    // Tripod A = (L1, R2, L3), Tripod B = (R1, L2, R3)
    const speed = anim === 'run' ? 19.0 : 13.5;
    const sA = Math.sin(t * speed);
    const cA = Math.cos(t * speed);
    const sB = -sA;
    const cB = -cA;

    b.thorax.position.y = baseY + Math.abs(cA) * 0.022;
    b.thorax.rotation.z = sA * 0.045;
    if (b.abdomen) {
      b.abdomen.rotation.x = -0.05 + Math.sin(t * speed * 0.5) * 0.06;
      b.abdomen.rotation.y = -sA * 0.07;
    }
    if (b.head) b.head.rotation.y = sA * 0.08;
    if (b.antennaL) {
      b.antennaL.rotation.x = Math.sin(t * 14) * 0.24;
      b.antennaL.rotation.y = Math.cos(t * 11) * 0.2;
    }
    if (b.antennaR) {
      b.antennaR.rotation.x = Math.cos(t * 15) * 0.24;
      b.antennaR.rotation.y = -Math.sin(t * 12) * 0.2;
    }

    // Tripod A: L1, R2, L3
    if (b.legL1) {
      b.legL1.rotation.y = sA * 0.44;
      b.legL1.rotation.z = Math.max(0, cA) * 0.32;
    }
    if (b.legR2) {
      b.legR2.rotation.y = -sA * 0.42;
      b.legR2.rotation.z = -Math.max(0, cA) * 0.32;
    }
    if (b.legL3) {
      b.legL3.rotation.y = sA * 0.46;
      b.legL3.rotation.z = Math.max(0, cA) * 0.3;
    }

    // Tripod B: R1, L2, R3
    if (b.legR1) {
      b.legR1.rotation.y = -sB * 0.44;
      b.legR1.rotation.z = -Math.max(0, cB) * 0.32;
    }
    if (b.legL2) {
      b.legL2.rotation.y = sB * 0.42;
      b.legL2.rotation.z = Math.max(0, cB) * 0.32;
    }
    if (b.legR3) {
      b.legR3.rotation.y = -sB * 0.46;
      b.legR3.rotation.z = -Math.max(0, cB) * 0.3;
    }
  } else if (anim === 'attack') {
    const lunge = Math.max(0, Math.sin(t * 8.5));
    b.thorax.position.z = lunge * 0.14;
    b.thorax.rotation.x = -lunge * 0.24;
    if (b.head) b.head.rotation.x = lunge * 0.32;
    if (b.abdomen) b.abdomen.rotation.x = lunge * 0.28;
    if (b.legL1) b.legL1.rotation.z = lunge * 0.65;
    if (b.legR1) b.legR1.rotation.z = -lunge * 0.65;
    if (b.leftWing) b.leftWing.rotation.z = lunge * 0.72;
    if (b.rightWing) b.rightWing.rotation.z = -lunge * 0.72;
  } else {
    // Idle: breathing abdomen pulse + lively antenna radar twitching
    const breath = Math.sin(t * 3.1);
    b.thorax.position.y = baseY + breath * 0.008;
    if (b.abdomen) b.abdomen.rotation.x = breath * 0.075;
    if (b.head) b.head.rotation.y = Math.sin(t * 1.7) * 0.16;
    if (b.antennaL) {
      b.antennaL.rotation.x = Math.sin(t * 6.5) * 0.22;
      b.antennaL.rotation.z = Math.cos(t * 4.2) * 0.14;
    }
    if (b.antennaR) {
      b.antennaR.rotation.x = Math.cos(t * 6.9) * 0.22;
      b.antennaR.rotation.z = -Math.sin(t * 4.6) * 0.14;
    }
  }
}

// =========================================================================
// 8. VEGETATION V3 SOLVER (Tall Trees, Palms, Ferns, Glowing Shrooms)
// =========================================================================

export interface VegetationRigBones {
  trunk?: THREE.Group;
  canopy?: THREE.Group;
  branches: THREE.Group[];
  fronds?: THREE.Group;
}

export function animateVegetationRig(
  b: VegetationRigBones,
  anim: ObjectAnimId,
  t: number
): void {
  if (anim === 'static') {
    if (b.trunk) b.trunk.rotation.set(0, 0, 0);
    if (b.canopy) b.canopy.rotation.set(0, 0, 0);
    if (b.fronds) b.fronds.rotation.set(0, 0, 0);
    for (let i = 0; i < b.branches.length; i++) {
      b.branches[i].rotation.set(0, 0, 0);
    }
    return;
  }

  // Multi-harmonic Martian breeze (gentle in idle/pulse, gusty in sway_wind)
  const strength = anim === 'sway_wind' ? 1.85 : 1.0;
  const gust = 0.75 + 0.25 * Math.sin(t * 0.65);
  const w1 = Math.sin(t * 1.55) * gust;
  const w2 = Math.cos(t * 2.35 + 0.8) * gust;

  if (b.trunk) {
    b.trunk.rotation.z = w1 * 0.032 * strength;
    b.trunk.rotation.x = w2 * 0.02 * strength;
  }
  if (b.canopy) {
    b.canopy.rotation.z = w1 * 0.068 * strength + Math.sin(t * 3.1) * 0.015 * strength;
    b.canopy.rotation.x = w2 * 0.045 * strength;
  }
  if (b.fronds) {
    b.fronds.rotation.z = w1 * 0.075 * strength;
    b.fronds.rotation.x = w2 * 0.055 * strength;
  }
  for (let i = 0; i < b.branches.length; i++) {
    const phase = i * 1.35;
    b.branches[i].rotation.z = Math.sin(t * 1.9 + phase) * 0.072 * strength * gust;
    b.branches[i].rotation.x = Math.cos(t * 2.4 + phase) * 0.048 * strength * gust;
  }
}

/**
 * Helper to infer sensible default RigKind from an object's category or prompt keywords.
 */
export function inferRigKind(category: string, hintText = ''): RigKind {
  const txt = hintText.toLowerCase();
  if (category === 'character') return 'biped';
  if (category === 'flora') return 'vegetation';
  if (category === 'weapon' || category === 'item' || category === 'building' || category === 'rock') {
    return 'prop_static';
  }
  if (category === 'fauna') {
    if (/(kumbang|semut|serangga|beetle|ant|bug|insect|scarab|firefly|kunang|belalang|kecoak|hexapod)/i.test(txt)) {
      return 'insect_hexapod';
    }
    if (/(ular|kobra|viper|snake|serpent|worm|cacing|belut|eel)/i.test(txt)) {
      return 'serpent';
    }
    if (/(kadal|buaya|iguana|lizard|reptil|gecko|komodo|croc)/i.test(txt)) {
      return 'reptile';
    }
    if (/(elang|rajawali|burung terbang|eagle|hawk|falcon|bird_flying|bat|kelelawar|raven|crow|owl|terbang)/i.test(txt)) {
      return 'bird_flying';
    }
    if (/(ayam|puyuh|chicken|quail|rooster|hen|ostrich|turkey|bebek|duck)/i.test(txt)) {
      return 'bird_ground';
    }
    if (/(kera|monyet|gorila|ape|monkey|gorilla|chimp|humanoid)/i.test(txt)) {
      return 'biped';
    }
    return 'quadruped';
  }
  return 'prop_static';
}
