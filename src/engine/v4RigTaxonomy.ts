import * as THREE from 'three';
import type { V4RigKind } from './v4MeshEngine';

/**
 * ForgeCraft 3D — Hierarchical Articulated Bone Taxonomy (adapted from 3d_gen_v4)
 *
 * Defines parent -> child bone relationships and anatomical pivot anchors for all
 * 13 V4 rig kinds so every limb, head, tail, wing, cape, wheel, and turret pivots
 * at its true anatomical joint and inherits its parent's transform cleanly.
 */

export type V4PivotAnchor = 'center' | 'top' | 'bottom' | 'front' | 'back' | 'innerX';

export interface V4BoneSpec {
  part: string;
  parent: string | null;
  anchor: V4PivotAnchor;
}

export interface V4RigTaxonomyDef {
  rootPart: string;
  parts: V4BoneSpec[];
  aliases?: Record<string, string>;
}

const BIPED_PARTS: V4BoneSpec[] = [
  { part: 'pelvis', parent: null, anchor: 'center' },
  { part: 'spine', parent: 'pelvis', anchor: 'bottom' },
  { part: 'torso', parent: 'spine', anchor: 'bottom' },
  { part: 'backpack', parent: 'torso', anchor: 'front' },
  { part: 'cape', parent: 'torso', anchor: 'top' },
  { part: 'neck', parent: 'torso', anchor: 'bottom' },
  { part: 'head', parent: 'neck', anchor: 'bottom' },
  { part: 'jaw', parent: 'head', anchor: 'back' },
  { part: 'tail', parent: 'pelvis', anchor: 'front' },
  { part: 'tail1', parent: 'pelvis', anchor: 'front' },
  { part: 'tail2', parent: 'tail1', anchor: 'front' },
  { part: 'leftUpperArm', parent: 'torso', anchor: 'top' },
  { part: 'leftForearm', parent: 'leftUpperArm', anchor: 'top' },
  { part: 'leftHand', parent: 'leftForearm', anchor: 'top' },
  { part: 'rightUpperArm', parent: 'torso', anchor: 'top' },
  { part: 'rightForearm', parent: 'rightUpperArm', anchor: 'top' },
  { part: 'rightHand', parent: 'rightForearm', anchor: 'top' },
  { part: 'leftThigh', parent: 'pelvis', anchor: 'top' },
  { part: 'leftShin', parent: 'leftThigh', anchor: 'top' },
  { part: 'leftFoot', parent: 'leftShin', anchor: 'top' },
  { part: 'rightThigh', parent: 'pelvis', anchor: 'top' },
  { part: 'rightShin', parent: 'rightThigh', anchor: 'top' },
  { part: 'rightFoot', parent: 'rightShin', anchor: 'top' },
];

const BIPED_ALIASES: Record<string, string> = {
  body: 'torso',
  chest: 'torso',
  hips: 'pelvis',
  helmet: 'head',
  cloak: 'cape',
  ribbon: 'cape',
  pack: 'backpack',
  leftarm: 'leftUpperArm',
  arml: 'leftUpperArm',
  rightarm: 'rightUpperArm',
  armr: 'rightUpperArm',
  leftleg: 'leftThigh',
  legl: 'leftThigh',
  rightleg: 'rightThigh',
  legr: 'rightThigh',
  weapon: 'rightHand',
};

export const V4_RIG_TAXONOMY: Record<V4RigKind, V4RigTaxonomyDef> = {
  biped: {
    rootPart: 'pelvis',
    parts: BIPED_PARTS,
    aliases: BIPED_ALIASES,
  },
  mech: {
    rootPart: 'pelvis',
    parts: BIPED_PARTS,
    aliases: BIPED_ALIASES,
  },
  quadruped: {
    rootPart: 'pelvis',
    parts: [
      { part: 'pelvis', parent: null, anchor: 'center' },
      { part: 'body', parent: 'pelvis', anchor: 'center' },
      { part: 'spine', parent: 'pelvis', anchor: 'back' },
      { part: 'chest', parent: 'spine', anchor: 'back' },
      { part: 'neck', parent: 'chest', anchor: 'back' },
      { part: 'head', parent: 'neck', anchor: 'back' },
      { part: 'jaw', parent: 'head', anchor: 'back' },
      { part: 'tail', parent: 'pelvis', anchor: 'front' },
      { part: 'tail1', parent: 'pelvis', anchor: 'front' },
      { part: 'tail2', parent: 'tail1', anchor: 'front' },
      { part: 'tail3', parent: 'tail2', anchor: 'front' },
      { part: 'leftWing', parent: 'chest', anchor: 'innerX' },
      { part: 'leftWingInner', parent: 'chest', anchor: 'innerX' },
      { part: 'leftWingOuter', parent: 'leftWingInner', anchor: 'innerX' },
      { part: 'rightWing', parent: 'chest', anchor: 'innerX' },
      { part: 'rightWingInner', parent: 'chest', anchor: 'innerX' },
      { part: 'rightWingOuter', parent: 'rightWingInner', anchor: 'innerX' },
      { part: 'frontLeftLeg', parent: 'chest', anchor: 'top' },
      { part: 'frontLeftUpper', parent: 'chest', anchor: 'top' },
      { part: 'frontLeftLower', parent: 'frontLeftUpper', anchor: 'top' },
      { part: 'frontRightLeg', parent: 'chest', anchor: 'top' },
      { part: 'frontRightUpper', parent: 'chest', anchor: 'top' },
      { part: 'frontRightLower', parent: 'frontRightUpper', anchor: 'top' },
      { part: 'backLeftLeg', parent: 'pelvis', anchor: 'top' },
      { part: 'backLeftUpper', parent: 'pelvis', anchor: 'top' },
      { part: 'backLeftLower', parent: 'backLeftUpper', anchor: 'top' },
      { part: 'backRightLeg', parent: 'pelvis', anchor: 'top' },
      { part: 'backRightUpper', parent: 'pelvis', anchor: 'top' },
      { part: 'backRightLower', parent: 'backRightUpper', anchor: 'top' },
    ],
    aliases: {
      torso: 'chest',
      legfl: 'frontLeftLeg',
      legfr: 'frontRightLeg',
      legbl: 'backLeftLeg',
      legbr: 'backRightLeg',
    },
  },
  reptile: {
    rootPart: 'pelvis',
    parts: [
      { part: 'pelvis', parent: null, anchor: 'center' },
      { part: 'body', parent: 'pelvis', anchor: 'center' },
      { part: 'spine', parent: 'pelvis', anchor: 'back' },
      { part: 'chest', parent: 'spine', anchor: 'back' },
      { part: 'neck', parent: 'chest', anchor: 'back' },
      { part: 'head', parent: 'neck', anchor: 'back' },
      { part: 'jaw', parent: 'head', anchor: 'back' },
      { part: 'tail', parent: 'pelvis', anchor: 'front' },
      { part: 'tail1', parent: 'pelvis', anchor: 'front' },
      { part: 'tail2', parent: 'tail1', anchor: 'front' },
      { part: 'tail3', parent: 'tail2', anchor: 'front' },
      { part: 'leftWing', parent: 'chest', anchor: 'innerX' },
      { part: 'leftWingInner', parent: 'chest', anchor: 'innerX' },
      { part: 'leftWingOuter', parent: 'leftWingInner', anchor: 'innerX' },
      { part: 'rightWing', parent: 'chest', anchor: 'innerX' },
      { part: 'rightWingInner', parent: 'chest', anchor: 'innerX' },
      { part: 'rightWingOuter', parent: 'rightWingInner', anchor: 'innerX' },
      { part: 'frontLeftLeg', parent: 'chest', anchor: 'innerX' },
      { part: 'frontLeftUpper', parent: 'chest', anchor: 'innerX' },
      { part: 'frontLeftLower', parent: 'frontLeftUpper', anchor: 'top' },
      { part: 'frontRightLeg', parent: 'chest', anchor: 'innerX' },
      { part: 'frontRightUpper', parent: 'chest', anchor: 'innerX' },
      { part: 'frontRightLower', parent: 'frontRightUpper', anchor: 'top' },
      { part: 'backLeftLeg', parent: 'pelvis', anchor: 'innerX' },
      { part: 'backLeftUpper', parent: 'pelvis', anchor: 'innerX' },
      { part: 'backLeftLower', parent: 'backLeftUpper', anchor: 'top' },
      { part: 'backRightLeg', parent: 'pelvis', anchor: 'innerX' },
      { part: 'backRightUpper', parent: 'pelvis', anchor: 'innerX' },
      { part: 'backRightLower', parent: 'backRightUpper', anchor: 'top' },
    ],
    aliases: {
      torso: 'chest',
      legfl: 'frontLeftLeg',
      legfr: 'frontRightLeg',
      legbl: 'backLeftLeg',
      legbr: 'backRightLeg',
    },
  },
  bird_flying: {
    rootPart: 'body',
    parts: [
      { part: 'body', parent: null, anchor: 'center' },
      { part: 'pelvis', parent: 'body', anchor: 'center' },
      { part: 'spine', parent: 'body', anchor: 'back' },
      { part: 'chest', parent: 'body', anchor: 'center' },
      { part: 'neck', parent: 'chest', anchor: 'back' },
      { part: 'head', parent: 'neck', anchor: 'back' },
      { part: 'jaw', parent: 'head', anchor: 'back' },
      { part: 'tail', parent: 'body', anchor: 'front' },
      { part: 'tail1', parent: 'body', anchor: 'front' },
      { part: 'tail2', parent: 'tail1', anchor: 'front' },
      { part: 'tail3', parent: 'tail2', anchor: 'front' },
      { part: 'leftWing', parent: 'chest', anchor: 'innerX' },
      { part: 'leftWingInner', parent: 'chest', anchor: 'innerX' },
      { part: 'leftWingOuter', parent: 'leftWingInner', anchor: 'innerX' },
      { part: 'rightWing', parent: 'chest', anchor: 'innerX' },
      { part: 'rightWingInner', parent: 'chest', anchor: 'innerX' },
      { part: 'rightWingOuter', parent: 'rightWingInner', anchor: 'innerX' },
      { part: 'leftLeg', parent: 'body', anchor: 'top' },
      { part: 'rightLeg', parent: 'body', anchor: 'top' },
      { part: 'frontLeftUpper', parent: 'chest', anchor: 'top' },
      { part: 'frontLeftLower', parent: 'frontLeftUpper', anchor: 'top' },
      { part: 'frontRightUpper', parent: 'chest', anchor: 'top' },
      { part: 'frontRightLower', parent: 'frontRightUpper', anchor: 'top' },
      { part: 'backLeftUpper', parent: 'body', anchor: 'top' },
      { part: 'backLeftLower', parent: 'backLeftUpper', anchor: 'top' },
      { part: 'backRightUpper', parent: 'body', anchor: 'top' },
      { part: 'backRightLower', parent: 'backRightUpper', anchor: 'top' },
    ],
    aliases: {
      torso: 'chest',
      wingl: 'leftWing',
      wingr: 'rightWing',
    },
  },
  bird_ground: {
    rootPart: 'body',
    parts: [
      { part: 'body', parent: null, anchor: 'center' },
      { part: 'neck', parent: 'body', anchor: 'bottom' },
      { part: 'head', parent: 'neck', anchor: 'bottom' },
      { part: 'jaw', parent: 'head', anchor: 'back' },
      { part: 'tail', parent: 'body', anchor: 'front' },
      { part: 'leftWing', parent: 'body', anchor: 'innerX' },
      { part: 'rightWing', parent: 'body', anchor: 'innerX' },
      { part: 'leftLeg', parent: 'body', anchor: 'top' },
      { part: 'leftLegUpper', parent: 'body', anchor: 'top' },
      { part: 'leftLegLower', parent: 'leftLegUpper', anchor: 'top' },
      { part: 'rightLeg', parent: 'body', anchor: 'top' },
      { part: 'rightLegUpper', parent: 'body', anchor: 'top' },
      { part: 'rightLegLower', parent: 'rightLegUpper', anchor: 'top' },
    ],
    aliases: {
      torso: 'body',
      wingl: 'leftWing',
      wingr: 'rightWing',
    },
  },
  serpent: {
    rootPart: 'head',
    parts: [
      { part: 'head', parent: null, anchor: 'center' },
      { part: 'jaw', parent: 'head', anchor: 'back' },
      { part: 'seg1', parent: 'head', anchor: 'front' },
      { part: 'seg2', parent: 'seg1', anchor: 'front' },
      { part: 'seg3', parent: 'seg2', anchor: 'front' },
      { part: 'seg4', parent: 'seg3', anchor: 'front' },
      { part: 'tail', parent: 'seg4', anchor: 'front' },
    ],
    aliases: {
      body: 'seg1',
    },
  },
  insect_hexapod: {
    rootPart: 'thorax',
    parts: [
      { part: 'thorax', parent: null, anchor: 'center' },
      { part: 'head', parent: 'thorax', anchor: 'back' },
      { part: 'antennaL', parent: 'head', anchor: 'back' },
      { part: 'antennaR', parent: 'head', anchor: 'back' },
      { part: 'abdomen', parent: 'thorax', anchor: 'front' },
      { part: 'abdomen2', parent: 'abdomen', anchor: 'front' },
      { part: 'leftWing', parent: 'thorax', anchor: 'innerX' },
      { part: 'rightWing', parent: 'thorax', anchor: 'innerX' },
      { part: 'legL1', parent: 'thorax', anchor: 'innerX' },
      { part: 'legL1Lower', parent: 'legL1', anchor: 'top' },
      { part: 'legL2', parent: 'thorax', anchor: 'innerX' },
      { part: 'legL2Lower', parent: 'legL2', anchor: 'top' },
      { part: 'legL3', parent: 'thorax', anchor: 'innerX' },
      { part: 'legL3Lower', parent: 'legL3', anchor: 'top' },
      { part: 'legR1', parent: 'thorax', anchor: 'innerX' },
      { part: 'legR1Lower', parent: 'legR1', anchor: 'top' },
      { part: 'legR2', parent: 'thorax', anchor: 'innerX' },
      { part: 'legR2Lower', parent: 'legR2', anchor: 'top' },
      { part: 'legR3', parent: 'thorax', anchor: 'innerX' },
      { part: 'legR3Lower', parent: 'legR3', anchor: 'top' },
    ],
    aliases: {
      body: 'thorax',
    },
  },
  vehicle_wheeled: {
    rootPart: 'body',
    parts: [
      { part: 'body', parent: null, anchor: 'center' },
      { part: 'turret', parent: 'body', anchor: 'bottom' },
      { part: 'rotor', parent: 'body', anchor: 'center' },
      { part: 'wheelFL', parent: 'body', anchor: 'center' },
      { part: 'wheelFR', parent: 'body', anchor: 'center' },
      { part: 'wheelBL', parent: 'body', anchor: 'center' },
      { part: 'wheelBR', parent: 'body', anchor: 'center' },
    ],
    aliases: {
      chassis: 'body',
      hull: 'body',
      gun: 'turret',
      cannon: 'turret',
    },
  },
  vehicle_hover: {
    rootPart: 'body',
    parts: [
      { part: 'body', parent: null, anchor: 'center' },
      { part: 'turret', parent: 'body', anchor: 'bottom' },
      { part: 'rotor', parent: 'body', anchor: 'center' },
      { part: 'thruster', parent: 'body', anchor: 'center' },
    ],
    aliases: {
      chassis: 'body',
      hull: 'body',
      propeller: 'rotor',
    },
  },
  floating_orb: {
    rootPart: 'body',
    parts: [
      { part: 'body', parent: null, anchor: 'center' },
      { part: 'ring', parent: 'body', anchor: 'center' },
      { part: 'orbit', parent: 'body', anchor: 'center' },
      { part: 'crystal', parent: 'body', anchor: 'center' },
    ],
  },
  vegetation: {
    rootPart: 'trunk',
    parts: [
      { part: 'trunk', parent: null, anchor: 'bottom' },
      { part: 'trunkMid', parent: 'trunk', anchor: 'bottom' },
      { part: 'canopy', parent: 'trunkMid', anchor: 'bottom' },
      { part: 'branch1', parent: 'trunkMid', anchor: 'bottom' },
      { part: 'branch2', parent: 'trunkMid', anchor: 'bottom' },
      { part: 'branch3', parent: 'trunkMid', anchor: 'bottom' },
      { part: 'fronds', parent: 'canopy', anchor: 'bottom' },
    ],
    aliases: {
      stem: 'trunk',
      foliage: 'canopy',
      crown: 'canopy',
      leaves: 'canopy',
      body: 'trunk',
    },
  },
  prop_static: {
    rootPart: 'base',
    parts: [
      { part: 'base', parent: null, anchor: 'bottom' },
      { part: 'body', parent: 'base', anchor: 'bottom' },
      { part: 'turret', parent: 'base', anchor: 'bottom' },
      { part: 'rotor', parent: 'base', anchor: 'center' },
      { part: 'crystal', parent: 'base', anchor: 'center' },
      { part: 'beacon', parent: 'base', anchor: 'bottom' },
    ],
  },
};

export function isCanonicalBoneName(rigKind: V4RigKind, boneName: string): boolean {
  const tax = V4_RIG_TAXONOMY[rigKind] ?? V4_RIG_TAXONOMY.prop_static;
  return tax.parts.some((p) => p.part === boneName);
}

const HEAD_DETAIL_RE =
  /(eye|brow|pupil|iris|hair|mohawk|beard|mustache|moustache|mouth|lip|teeth|tooth|fang|tusk|nose|snout|muzzle|beak|ear|horn|antler|crest|crown|hat|cap|hood|helm|visor|goggle|mask|face|cheek|chin|plume|headband|skull|cranium|mane|head)/i;

const TORSO_DETAIL_RE =
  /(pec|pectoral|chest|abs|abdom|belly|stomach|rib|collar|scarf|tie|badge|emblem|medal|cuirass|breastplate|armor|armour|jacket|coat|shirt|vest|tunic|harness|strap|holster|torso|back|spine|dorsal)/i;

const PELVIS_DETAIL_RE =
  /(waist|belt|buckle|short|pant|trouser|skirt|kilt|loincloth|hip|crotch|groin|pouch|pelvis|tail)/i;

function detectSide(raw: string): 'left' | 'right' | null {
  const s = raw.toLowerCase();
  if (/(^|[_\-\s])(left|l)([_\-\s0-9]|$)/.test(s) || /^left/.test(s) || /left$/.test(s) || /[a-z]l$/.test(s) && !/(ball|tail|skull|shell|grill|scroll|metal|crystal|barrel|frill|collar|pelvis|pectoral|dorsal|nail|claw)/.test(s)) {
    return 'left';
  }
  if (/(^|[_\-\s])(right|r)([_\-\s0-9]|$)/.test(s) || /^right/.test(s) || /right$/.test(s)) {
    return 'right';
  }
  return null;
}

export function resolveCanonicalBoneName(rigKind: V4RigKind, rawPart: string): string {
  const tax = V4_RIG_TAXONOMY[rigKind] ?? V4_RIG_TAXONOMY.prop_static;
  const trimmed = (rawPart || '').trim();
  if (!trimmed) return tax.rootPart;

  // 1. Exact match
  if (tax.parts.some((p) => p.part === trimmed)) return trimmed;

  // 2. Case-insensitive & separator-stripped match (e.g. "left_upper_arm" -> "leftUpperArm")
  const low = trimmed.toLowerCase();
  const compact = low.replace(/[_\-\s]+/g, '');
  const ciHit = tax.parts.find(
    (p) => p.part.toLowerCase() === low || p.part.toLowerCase() === compact,
  );
  if (ciHit) return ciHit.part;

  // 3. Explicit alias map
  if (tax.aliases) {
    if (tax.aliases[low]) return tax.aliases[low];
    if (tax.aliases[compact]) return tax.aliases[compact];
  }

  const hasBone = (name: string) => tax.parts.some((p) => p.part === name);

  // 4. Semantic sub-part resolution (prevents facial features / armor / clothing from detaching!)
  // Facial & head attachments -> head (always check BEFORE limb side detection so "leftEye" -> "head"!)
  if (hasBone('head') && HEAD_DETAIL_RE.test(trimmed)) {
    if (/jaw/i.test(trimmed) && hasBone('jaw')) return 'jaw';
    return 'head';
  }

  if (rigKind === 'biped' || rigKind === 'mech') {
    const side = detectSide(trimmed);
    if (side) {
      if (/(hand|fist|palm|finger|thumb|glove|knuckle|claw)/i.test(trimmed)) {
        return side === 'left' ? 'leftHand' : 'rightHand';
      }
      if (/(forearm|elbow|bracer|gauntlet|wrist|cuff|lowerarm)/i.test(trimmed)) {
        return side === 'left' ? 'leftForearm' : 'rightForearm';
      }
      if (/(upperarm|shoulder|pauldron|bicep|deltoid|sleeve|arm)/i.test(trimmed)) {
        return side === 'left' ? 'leftUpperArm' : 'rightUpperArm';
      }
      if (/(foot|feet|boot|shoe|ankle|toe|heel|sole|paw|hoof)/i.test(trimmed)) {
        return side === 'left' ? 'leftFoot' : 'rightFoot';
      }
      if (/(shin|knee|calf|greave|lowerleg)/i.test(trimmed)) {
        return side === 'left' ? 'leftShin' : 'rightShin';
      }
      if (/(thigh|quad|upperleg|leg)/i.test(trimmed)) {
        return side === 'left' ? 'leftThigh' : 'rightThigh';
      }
    }
    if (/(neck|throat|choker|necklace)/i.test(trimmed)) return 'neck';
    if (/(cape|cloak|mantle|banner)/i.test(trimmed)) return 'cape';
    if (/(backpack|jetpack|quiver|pack|bag)/i.test(trimmed)) return 'backpack';
    if (TORSO_DETAIL_RE.test(trimmed)) return 'torso';
    if (PELVIS_DETAIL_RE.test(trimmed)) {
      if (/tail/i.test(trimmed)) return 'tail1';
      return 'pelvis';
    }
  } else {
    // Creatures / quadrupeds / dragons / birds / insects
    if (hasBone('neck') && /(neck|throat|collar)/i.test(trimmed)) return 'neck';
    if (/(wing|membrane|feather)/i.test(trimmed)) {
      const side = detectSide(trimmed);
      if (side === 'left' && hasBone('leftWingOuter') && /(outer|tip|finger|membrane)/i.test(trimmed)) return 'leftWingOuter';
      if (side === 'right' && hasBone('rightWingOuter') && /(outer|tip|finger|membrane)/i.test(trimmed)) return 'rightWingOuter';
      if (side === 'left' && hasBone('leftWingInner')) return 'leftWingInner';
      if (side === 'right' && hasBone('rightWingInner')) return 'rightWingInner';
      if (side === 'left' && hasBone('leftWing')) return 'leftWing';
      if (side === 'right' && hasBone('rightWing')) return 'rightWing';
    }
    if (TORSO_DETAIL_RE.test(trimmed)) {
      if (hasBone('chest')) return 'chest';
      if (hasBone('body')) return 'body';
      if (hasBone('thorax')) return 'thorax';
    }
  }

  return trimmed;
}

export function computeV4PivotFromBounds(box: THREE.Box3, anchor: V4PivotAnchor): THREE.Vector3 {
  if (
    box.isEmpty() ||
    !Number.isFinite(box.min.x) ||
    !Number.isFinite(box.min.y) ||
    !Number.isFinite(box.min.z)
  ) {
    return new THREE.Vector3(0, 0.5, 0);
  }
  const c = new THREE.Vector3();
  box.getCenter(c);
  const h = box.max.y - box.min.y;
  const d = box.max.z - box.min.z;

  switch (anchor) {
    case 'top':
      return new THREE.Vector3(c.x, box.max.y - h * 0.08, c.z);
    case 'bottom':
      return new THREE.Vector3(c.x, box.min.y + h * 0.06, c.z);
    case 'front':
      return new THREE.Vector3(c.x, c.y, box.max.z - d * 0.08);
    case 'back':
      return new THREE.Vector3(c.x, c.y, box.min.z + d * 0.08);
    case 'innerX': {
      const innerX = Math.abs(box.min.x) < Math.abs(box.max.x) ? box.min.x : box.max.x;
      return new THREE.Vector3(innerX, c.y, c.z);
    }
    default:
      return c;
  }
}
