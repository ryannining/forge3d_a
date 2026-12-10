import * as THREE from 'three';
import {
  ALL_RIG_KINDS,
  ALL_RIG_PART_NAMES,
  EmissiveAnimMode,
  EmissiveAnimSpec,
  EmissiveAnimTrack,
  RIG_KIND_SPECS,
  RigKind,
  RigPartName,
  animateBipedSkeleton,
  animateBirdFlyingSkeleton,
  animateBirdGroundSkeleton,
  animateInsectHexapodSkeleton,
  animateQuadrupedSkeleton,
  animateReptileSkeleton,
  animateSerpentSkeleton,
  animateVegetationRig,
  createAnimatedEmissiveMaterial,
  emissiveAnimKey,
  inferRigKind,
  updateEmissiveTracks,
} from './animationEngineV3';
import {
  LatheRingSpec,
  PolyBucket,
  PolyMeshBuilder,
  TubePathPoint,
  createRigGouraudMaterials,
  shadeHex,
} from './gouraudPolyEngine';
import { applyV3NormalPostProcess, type V3NormalMeshEntry } from './v3NormalPostProcess';
import { buildMarsPrimitiveGeometry } from './gouraudPrimitives';
import type { MarsPrimitive } from './marsPolyV3';
import type {
  GameObjectMeta,
  MicroVoxelRig,
  ObjectAnimId,
  ObjectCategory,
  RawVoxel,
} from './voxelObjectCatalog';

export type HumanoidPartName = RigPartName;

export interface PolyLatheRingInput {
  y: number;
  rx: number;
  rz?: number;
  cx?: number;
  cz?: number;
  color: string;
  frontColor?: string;
  backColor?: string;
}

export interface PolyTubePointInput {
  x: number;
  y: number;
  z: number;
  r?: number;
  rx?: number;
  rz?: number;
  color?: string;
}

export type PolyPrimitiveKind =
  | 'lathe'
  | 'tube'
  | 'extrude'
  | 'beveledBox'
  | 'taperedBox'
  | 'cone'
  | 'ellipsoid'
  | 'cylinder'
  | 'box'
  | 'frond';

export interface VoxelPrimitive {
  kind: PolyPrimitiveKind;
  /** V4: permukaan faceted (flat) vs organik halus (smooth) — mengontrol post-process normal */
  shading?: 'smooth' | 'flat';
  /** Target skeletal bone for animated character rigs (ignored on non-character objects) */
  part?: HumanoidPartName;
  /** For box (legacy integer or meter bounds) & cone/cylinder endpoints */
  x0?: number;
  y0?: number;
  z0?: number;
  x1?: number;
  y1?: number;
  z1?: number;
  /** Center position (meters in mars-poly-v2, grid units in legacy mars-voxel-v1) */
  cx?: number;
  cy?: number;
  cz?: number;
  /** Box / beveledBox size in meters */
  sx?: number;
  sy?: number;
  sz?: number;
  /** Optional Euler rotation in radians (for box, beveledBox, extrude, taperedBox) */
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  /** Ellipsoid radii & vertical subdivisions */
  rx?: number;
  ry?: number;
  rz?: number;
  heightRings?: number;
  /** Tapered box bottom/top dimensions & height */
  wBot?: number;
  dBot?: number;
  wTop?: number;
  dTop?: number;
  h?: number;
  /** Cylinder / cone radii */
  r?: number;
  rBot?: number;
  rTop?: number;
  /** Radial polygon sides (6..16 for clean low-poly silhouettes) */
  radialSegs?: number;
  /** Lathe profile rings (bottom to top) */
  rings?: PolyLatheRingInput[];
  capBottom?: boolean;
  capTop?: boolean;
  /** Tube / organic curved pipe along 3D spline or polyline */
  points?: PolyTubePointInput[];
  smooth?: boolean;
  subdivisions?: number;
  closed?: boolean;
  capStart?: boolean;
  capEnd?: boolean;
  /** 2D compound path extrusion (contour + optional holes + bevel + axis) */
  contour?: Array<[number, number]>;
  holes?: Array<Array<[number, number]>>;
  depth?: number;
  bevel?: number;
  axis?: 'z' | 'y' | 'x';
  /** Frond direction / length / width / arch */
  dirX?: number;
  dirZ?: number;
  length?: number;
  width?: number;
  arch?: number;
  /** Primary Gouraud vertex color hex like "#F59E0B" */
  color: string;
  /** Optional sunlit upper vertex color for 3-point Gouraud gradient */
  topColor?: string;
  /** Optional deeper underside vertex color for 3-point Gouraud gradient */
  botColor?: string;
  /** Optional +Z front highlight color */
  frontColor?: string;
  /** Optional -Z back shade color */
  backColor?: string;
  emissive?: boolean;
  /** Optional V3 animated emissive light behavior (blink / pulse / flicker / strobe / wave) */
  emissiveAnim?: EmissiveAnimSpec;
  glass?: boolean;
  hollow?: boolean;
}

export type PolyPrimitive = VoxelPrimitive;

export interface CustomVoxelBlueprint {
  schemaVersion: 'mars-poly-v4' | 'mars-poly-v3' | 'mars-poly-v2' | 'mars-voxel-v1';
  id: string;
  category: ObjectCategory;
  /** Peran karakter (category character): hero | enemy | npc */
  role?: 'hero' | 'enemy' | 'npc';
  /** V3 skeletal/motion archetype (biped, quadruped, reptile, serpent, bird_flying, bird_ground, insect_hexapod, vegetation, prop_static) */
  rigKind?: RigKind;
  nameId: string;
  nameEn: string;
  biome: 'colony' | 'dunes' | 'cave' | 'all';
  voxelScale: number;
  occluder?: boolean;
  descriptionId: string;
  descriptionEn: string;
  /** Sculpted untextured low-poly Gouraud primitives compiled into smooth-shaded BufferGeometries */
  primitives: VoxelPrimitive[];
  /** Legacy fallback array kept only for backward compatibility with mars-voxel-v1 saves */
  voxels?: Array<[number, number, number, string, boolean?, HumanoidPartName?]>;
}

export interface CategoryVoxelStandard {
  category: ObjectCategory;
  idPrefix: string;
  voxelScale: number;
  gridBounds: string;
  targetSizeMeters: string;
  angles: number;
  animations: ObjectAnimId[];
  notesId: string;
  notesEn: string;
}

export const CATEGORY_VOXEL_STANDARDS: Record<ObjectCategory, CategoryVoxelStandard> = {
  character: {
    category: 'character',
    idPrefix: 'chr_',
    voxelScale: 1.0,
    gridBounds: 'X: -0.40..0.40m, Y: 0.0..1.38m, Z: -0.32..0.26m (Meter 3D)',
    targetSizeMeters: '~1.36m tinggi (V3 15-Bone Biped)',
    angles: 360,
    animations: [...RIG_KIND_SPECS.biped.animations],
    notesId:
      'Rig V3 15-tulang penuh (manusia/astronot/kera) mendukung Idle, Tengok, Regang, Jalan, Lari, Jongkok, Lompat, Kerja, dan Aksi Battle (Tangkis/Hindar) + lampu emissive berkedip/flicker.',
    notesEn:
      'Full V3 15-bone articulated skeleton (human/astronaut/ape) supporting Idle, Look, Stretch, Walk, Run, Crouch, Jump, Work, Combat + animated emissive lights.',
  },
  weapon: {
    category: 'weapon',
    idPrefix: 'wpn_',
    voxelScale: 1.0,
    gridBounds: 'X: -0.18..0.18m, Y: 0.0..0.95m, Z: -0.50..0.65m (Meter 3D)',
    targetSizeMeters: '~0.6m – 1.1m',
    angles: 360,
    animations: ['idle', 'pulse', 'static'],
    notesId:
      'Senjata api laras ke +Z, pedang bilah ke +Y. Dukung emissiveAnim (flicker listrik, pulse plasma, blink indikator).',
    notesEn:
      'Firearms point barrel toward +Z, blades up +Y. Supports emissiveAnim (electric flicker, plasma pulse, indicator blink).',
  },
  item: {
    category: 'item',
    idPrefix: 'itm_',
    voxelScale: 1.0,
    gridBounds: 'X: -0.30..0.30m, Y: 0.0..0.55m, Z: -0.30..0.30m (Meter 3D)',
    targetSizeMeters: '~0.45m',
    angles: 360,
    animations: ['idle', 'pulse', 'static'],
    notesId:
      'Dasar item di Y=0.0m. Pakai emissiveAnim untuk LED berkedip, serum berpendar, atau baterai aktif.',
    notesEn:
      'Rest base at Y=0.0m. Use emissiveAnim for blinking LEDs, glowing vials, or active power cells.',
  },
  fauna: {
    category: 'fauna',
    idPrefix: 'fau_',
    voxelScale: 1.0,
    gridBounds: 'X: -0.55..0.55m, Y: 0.0..0.95m, Z: -0.65..0.65m (Meter 3D)',
    targetSizeMeters: '~0.45m – 1.1m (Multi-Kind Rig V3)',
    angles: 360,
    animations: ['idle', 'walk', 'run', 'attack'],
    notesId:
      'Dukung semua rigKind hewan V3: quadruped (serigala/kucing/sapi/kerbau), reptile (kadal), serpent (ular), bird_flying (elang), bird_ground (ayam/puyuh), insect_hexapod (kumbang/semut 6-kaki + lampu punggung berkedip!).',
    notesEn:
      'Supports all V3 fauna rigKinds: quadruped (wolf/cat/cow/buffalo), reptile (lizard), serpent (snake), bird_flying (hawk), bird_ground (chicken/quail), insect_hexapod (6-leg beetle/ant with blinking lights!).',
  },
  building: {
    category: 'building',
    idPrefix: 'bld_',
    voxelScale: 1.0,
    gridBounds: 'X: -1.6..1.6m, Y: 0.0..2.8m, Z: -1.6..1.6m (Meter 3D)',
    targetSizeMeters: '~3.2m x 3.2m (footprint 3x3 petak)',
    angles: 360,
    animations: ['static', 'pulse', 'work'],
    notesId:
      'Pondasi Y=0.0m, pintu +Z. Dukung part "rotor"/"turret" berputar + emissiveAnim (strobe menara, neon flicker, pulse jendela).',
    notesEn:
      'Foundation Y=0.0m, entrance +Z. Supports rotating "rotor"/"turret" parts + emissiveAnim (beacon strobe, neon flicker, window pulse).',
  },
  flora: {
    category: 'flora',
    idPrefix: 'flo_',
    voxelScale: 1.0,
    gridBounds: 'X: -0.95..0.95m, Y: 0.0..2.80m, Z: -0.95..0.95m (Meter 3D)',
    targetSizeMeters: '~0.65m – 2.8m (Animasi Angin V3)',
    angles: 360,
    animations: [...RIG_KIND_SPECS.vegetation.animations],
    notesId:
      'Rig V3 "vegetation": pisahkan "trunk" (pangkal Y=0.0) dan "canopy"/"branch1..3"/"fronds" agar bergoyang halus terkena angin Mars + buah/jamur bercahaya pulse/blink!',
    notesEn:
      'V3 "vegetation" rig: separate "trunk" (rooted Y=0.0) and "canopy"/"branch1..3"/"fronds" for organic Mars wind-sway + glowing pulsing pods!',
  },
  rock: {
    category: 'rock',
    idPrefix: 'env_',
    voxelScale: 1.0,
    gridBounds: 'X: -0.60..0.60m, Y: 0.0..0.95m, Z: -0.60..0.60m (Meter 3D)',
    targetSizeMeters: '~0.8m – 1.1m',
    angles: 360,
    animations: ['static', 'pulse'],
    notesId:
      'Batu terakota Mars atau gugus kristal gua bersudut low-poly dengan emissiveAnim shimmer/pulse.',
    notesEn:
      'Angular low-poly Martian boulders or cavern crystal clusters with emissiveAnim shimmer/pulse.',
  },
};

export const EXTERNAL_AI_SYSTEM_PROMPT = `You are a Master Low-Poly Untextured Gouraud 3D Character, Creature, Flora & Prop Sculptor for "Red Shaft: Primus" — Animation Engine V3 (Three.js untextured Gouraud polygon engine with multi-species skeletal rigging, wind-animated vegetation, and animated emissive lights).
Convert the user's description and/or reference image(s) into a SINGLE rich, clean, well-proportioned JSON object following the "mars-poly-v3" schema below.
Return ONLY raw valid JSON (no markdown fences, no commentary).

=== MULTI-ANGLE REFERENCE IMAGE RULE (CRITICAL) ===
- If a reference image shows MULTIPLE figures side-by-side (e.g., front, 3/4, side profile, back turnaround sheet), ALWAYS fuse them into ONE SINGLE centered 3D object facing +Z! NEVER duplicate multiple figures side-by-side.

=== POLYGON QUALITY & GOURAUD ART DIRECTION ===
- Target crisp Blender-grade untextured low-poly detail (1,000–2,800 tris for bipeds, 450–1,600 for creatures/trees/buildings):
  * Use "radialSegs": 10–14 and "heightRings": 6–8 on domes, helmets, visors, heads, and smooth shells.
  * Use "radialSegs": 7–10 on torsos, limbs, tubes, trunks, and carapaces.
  * Build 26 to 55 primitives for "biped" characters, and 16 to 38 for creatures, insects, tall trees, and buildings.
- GOURAUD VERTEX GRADIENTS: Always provide "topColor" (sunlit highlight), "color" (main tone), and "botColor" (shaded underside) on EVERY primitive!

=== V3 RIG KIND TAXONOMY ("rigKind") & MANDATORY BONE "part" NAMES ===
Choose the exact "rigKind" matching the subject and assign "part" on EVERY primitive so the V3 Animation Engine animates every joint automatically!
Right-handed world meters: +Y is UP (Y = 0.0 is ground), +Z is FRONT (facing camera), -X is LEFT, +X is RIGHT.

1. "biped" (Humans, Astronauts, Troopers, Apes/Primates, Humanoid Robots) — Height ~1.36m:
   Supports: idle, idle_look, idle_stretch, walk, run, crouch, jump, work, battle_aim/fire/slash/throw/block/dodge.
   Parts (15-bone skeleton):
   - "pelvis" (Y=0.50..0.60), "torso" (Y=0.58..0.97), "backpack" (Z=-0.13..-0.30), "head" (Y=0.98..1.36)
   - "leftUpperArm" ([-0.20,0.91,0]->[-0.27,0.72,-0.01]), "leftForearm" (->[-0.31,0.55,0.02]), "leftHand" (Y=0.45..0.55)
   - "rightUpperArm", "rightForearm", "rightHand" (mirror +X)
   - "leftThigh" ([-0.10,0.56,0]->[-0.105,0.30,0.015]), "leftShin" (->[-0.105,0.11,0]), "leftFoot" (Y=0.0..0.11)
   - "rightThigh", "rightShin", "rightFoot" (mirror +X), optional "tail" (for apes/monkeys)

2. "quadruped" (Wolf, Cat, Dog, Buffalo, Cow, Deer, Big Beast) — Grounded Y=0.0, facing +Z:
   Supports: idle, idle_look, walk (diagonal trot), run (gallop), jump, attack.
   Parts: "body", "head", optional "neck", optional "tail", "frontLeftLeg" (-X,+Z), "frontRightLeg" (+X,+Z), "backLeftLeg" (-X,-Z), "backRightLeg" (+X,-Z).

3. "reptile" (Lizard, Crocodile, Iguana, Monitor) — Low-slung sprawled crawler, facing +Z:
   Supports: idle, walk (S-curve crawl), run, attack.
   Parts: "body", "head", "tail", "frontLeftLeg", "frontRightLeg", "backLeftLeg", "backRightLeg".

4. "serpent" (Snake, Cobra, Eel, Sandworm) — Segmented spine along Z (head at +Z, tail at -Z):
   Supports: idle (sway), slither (traveling S-wave), run, attack.
   Parts: "head", "seg1", "seg2", "seg3", optional "seg4", "tail" (or "body"+"head"+"tail").

5. "bird_flying" (Eagle, Hawk, Raven, Bat, Alien Flyer) — Wings spread along ±X:
   Supports: idle (hover), fly (wingbeat), dive, attack.
   Parts: "body", "head", "tail", "leftWing" (-X), "rightWing" (+X), optional "leftLeg", "rightLeg".

6. "bird_ground" (Chicken, Quail, Ostrich, Turkey) — Grounded 2-legged runner bird:
   Supports: idle, peck, walk, run, hop, attack.
   Parts: "body", "head", "tail", "leftWing", "rightWing", "leftLeg", "rightLeg".

7. "insect_hexapod" (Beetle, Ant, Firefly-Scarab, Mantis — 6-LEGGED TRIPOD GAIT!):
   Supports: idle (breathing + antenna radar), skitter (authentic 6-leg alternating tripod gait), run, attack.
   Parts: "head", "thorax", "abdomen", optional "antennaL", "antennaR", "legL1" (front-left), "legL2" (mid-left), "legL3" (rear-left), "legR1" (front-right), "legR2" (mid-right), "legR3" (rear-right), optional "leftWing", "rightWing".
   Tip: Attach glowing dorsal spots/pods to "abdomen" or "thorax" with staggered "emissiveAnim" phases so the insect's back blinks/ripples!

8. "vegetation" (Tall Trees, Mars Pines, Palms, Ferns, Glowing Mushrooms, Cacti):
   Supports: idle (gentle breeze), sway_wind (gusty wind), pulse, static.
   Parts: "trunk" (rooted at Y=0.0!), "canopy" (upper foliage crown), optional "branch1", "branch2", "branch3", "fronds".

9. "prop_static" (Weapons, Items, Buildings, Vehicles, Rocks, Crystals):
   Supports: idle, pulse, work, static.
   Optional moving parts: "turret", "rotor" (rotates continuously in work/static), "beacon".

=== ANIMATED EMISSIVE LIGHTS ("emissiveAnim") ===
Any bright/glowing primitive ("emissive": true) can include "emissiveAnim" for live lighting effects:
  "emissiveAnim": {
    "mode": "blink" | "pulse" | "flicker" | "strobe" | "wave" | "steady",
    "freq": 2.4,      // Hz (0.3 .. 12.0)
    "phase": 1.2,     // radians offset (0 .. 6.28) — stagger multiple pods for chasing blink patterns!
    "min": 0.05,      // off/dim intensity (0.0 .. 1.0)
    "max": 1.85,      // bright peak intensity (0.5 .. 2.8)
    "duty": 0.45,     // optional duty cycle for blink (0.1 .. 0.9)
    "seed": 7         // optional random seed for "flicker" (sparking neon / bio-flutter)
  }
Use "blink"/"wave" with staggered phases for bioluminescent insect backs & beacons, "flicker" for electric arcs & neon signs, "pulse" for energy cores & glowing mushrooms, "strobe" for aviation beacons!

=== 10 SCULPTOR PRIMITIVE TYPES ===
1. "tube": curved 3D spline pipe/strap/antenna/tail — { "kind":"tube", "part":"...", "smooth":true, "subdivisions":12, "radialSegs":6, "color":"#...", "topColor":"#...", "botColor":"#...", "points":[{"x":0,"y":0,"z":0,"rx":0.02,"rz":0.02},...] }
2. "extrude": 2D polygon with optional "holes" & "bevel" along "axis":"x"|"y"|"z" — { "kind":"extrude", "part":"...", "axis":"x", "cx":0, "cy":0, "cz":0, "depth":0.04, "bevel":0.008, "contour":[[u,v],...], "color":"#..." }
3. "beveledBox": chamfered box — { "kind":"beveledBox", "part":"...", "cx":0, "cy":0, "cz":0, "sx":0.2, "sy":0.2, "sz":0.14, "bevel":0.02, "color":"#..." }
4. "lathe": stacked rings around Y — { "kind":"lathe", "part":"...", "radialSegs":10, "color":"#...", "rings":[{"y":0,"rx":0.15,"rz":0.12,"color":"#..."},...] }
5. "ellipsoid": smooth low-poly dome/body/pod — { "kind":"ellipsoid", "part":"...", "cx":0, "cy":0, "cz":0, "rx":0.16, "ry":0.16, "rz":0.16, "radialSegs":10, "heightRings":6, "color":"#..." }
6. "taperedBox": frustum — { "kind":"taperedBox", "part":"...", "cx":0, "y0":0, "cz":0, "wBot":0.2, "dBot":0.2, "wTop":0.14, "dTop":0.14, "h":0.2, "color":"#..." }
7. "cylinder": oriented tube [x0,y0,z0]->[x1,y1,z1] — { "kind":"cylinder", "part":"...", "x0":0,"y0":0,"z0":0,"x1":0,"y1":0.3,"z1":0,"rBot":0.05,"rTop":0.04,"radialSegs":8,"color":"#..." }
8. "cone": oriented spike/horn/beak/crystal [x0,y0,z0]->[x1,y1,z1] — { "kind":"cone", "part":"...", "x0":0,"y0":0,"z0":0,"x1":0,"y1":0.2,"z1":0,"r":0.04,"radialSegs":6,"color":"#..." }
9. "box": centered box with optional rotX/rotY/rotZ — { "kind":"box", "part":"...", "cx":0,"cy":0,"cz":0,"sx":0.1,"sy":0.1,"sz":0.1,"color":"#..." }
10. "frond": arched leaf/feather/fin — { "kind":"frond", "part":"...", "x0":0,"y0":0.1,"z0":0,"dirX":0.8,"dirZ":0.6,"length":0.5,"width":0.16,"arch":0.2,"color":"#..." }

=== COMPACT WORKED EXAMPLE (V3 6-LEG BLINKING-BACK MARS BEETLE) ===
{
  "schemaVersion": "mars-poly-v3",
  "id": "fau_glow_scarab",
  "category": "fauna",
  "rigKind": "insect_hexapod",
  "nameId": "Kumbang Lampu Mars",
  "nameEn": "Mars Blink-Back Scarab",
  "biome": "dunes",
  "voxelScale": 1.0,
  "occluder": false,
  "descriptionId": "Serangga kumbang Mars berkaki 6 dengan deretan kantong cahaya berkedip di punggungnya.",
  "descriptionEn": "Six-legged Martian scarab beetle with staggered blinking bioluminescent pods along its back.",
  "primitives": [
    { "kind":"ellipsoid", "part":"thorax", "cx":0, "cy":0.18, "cz":0.06, "rx":0.14, "ry":0.10, "rz":0.14, "radialSegs":8, "heightRings":5, "color":"#312E81", "topColor":"#6366F1", "botColor":"#1E1B4B" },
    { "kind":"ellipsoid", "part":"head", "cx":0, "cy":0.16, "cz":0.24, "rx":0.09, "ry":0.075, "rz":0.09, "radialSegs":8, "heightRings":4, "color":"#1E293B", "topColor":"#475569", "botColor":"#0F172A" },
    { "kind":"ellipsoid", "part":"abdomen", "cx":0, "cy":0.20, "cz":-0.18, "rx":0.18, "ry":0.13, "rz":0.24, "radialSegs":10, "heightRings":5, "color":"#1E3A5F", "topColor":"#38BDF8", "botColor":"#0F172A" },
    { "kind":"ellipsoid", "part":"abdomen", "cx":0, "cy":0.33, "cz":-0.08, "rx":0.055, "ry":0.032, "rz":0.055, "radialSegs":7, "heightRings":3, "color":"#38BDF8", "topColor":"#E0F2FE", "botColor":"#0284C7", "emissive":true, "emissiveAnim":{"mode":"blink","freq":2.2,"phase":0.0,"min":0.05,"max":2.0} },
    { "kind":"ellipsoid", "part":"abdomen", "cx":0, "cy":0.32, "cz":-0.20, "rx":0.06, "ry":0.035, "rz":0.06, "radialSegs":7, "heightRings":3, "color":"#FBBF24", "topColor":"#FEF08A", "botColor":"#D97706", "emissive":true, "emissiveAnim":{"mode":"blink","freq":2.2,"phase":2.1,"min":0.05,"max":2.1} },
    { "kind":"ellipsoid", "part":"abdomen", "cx":0, "cy":0.28, "cz":-0.32, "rx":0.05, "ry":0.03, "rz":0.05, "radialSegs":7, "heightRings":3, "color":"#34D399", "topColor":"#A7F3D0", "botColor":"#059669", "emissive":true, "emissiveAnim":{"mode":"flicker","freq":3.5,"phase":4.2,"min":0.08,"max":2.2,"seed":9} },
    { "kind":"cylinder", "part":"antennaL", "x0":-0.05, "y0":0.20, "z0":0.28, "x1":-0.12, "y1":0.31, "z1":0.42, "rBot":0.012, "rTop":0.006, "radialSegs":5, "color":"#94A3B8", "topColor":"#E2E8F0", "botColor":"#334155" },
    { "kind":"cylinder", "part":"antennaR", "x0":0.05, "y0":0.20, "z0":0.28, "x1":0.12, "y1":0.31, "z1":0.42, "rBot":0.012, "rTop":0.006, "radialSegs":5, "color":"#94A3B8", "topColor":"#E2E8F0", "botColor":"#334155" },
    { "kind":"cylinder", "part":"legL1", "x0":-0.12, "y0":0.15, "z0":0.12, "x1":-0.28, "y1":0.0, "z1":0.20, "rBot":0.022, "rTop":0.014, "radialSegs":5, "color":"#475569", "topColor":"#94A3B8", "botColor":"#1E293B" },
    { "kind":"cylinder", "part":"legL2", "x0":-0.14, "y0":0.15, "z0":0.0, "x1":-0.32, "y1":0.0, "z1":0.0, "rBot":0.022, "rTop":0.014, "radialSegs":5, "color":"#475569", "topColor":"#94A3B8", "botColor":"#1E293B" },
    { "kind":"cylinder", "part":"legL3", "x0":-0.13, "y0":0.15, "z0":-0.12, "x1":-0.29, "y1":0.0, "z1":-0.22, "rBot":0.022, "rTop":0.014, "radialSegs":5, "color":"#475569", "topColor":"#94A3B8", "botColor":"#1E293B" },
    { "kind":"cylinder", "part":"legR1", "x0":0.12, "y0":0.15, "z0":0.12, "x1":0.28, "y1":0.0, "z1":0.20, "rBot":0.022, "rTop":0.014, "radialSegs":5, "color":"#475569", "topColor":"#94A3B8", "botColor":"#1E293B" },
    { "kind":"cylinder", "part":"legR2", "x0":0.14, "y0":0.15, "z0":0.0, "x1":0.32, "y1":0.0, "z1":0.0, "rBot":0.022, "rTop":0.014, "radialSegs":5, "color":"#475569", "topColor":"#94A3B8", "botColor":"#1E293B" },
    { "kind":"cylinder", "part":"legR3", "x0":0.13, "y0":0.15, "z0":-0.12, "x1":0.29, "y1":0.0, "z1":-0.22, "rBot":0.022, "rTop":0.014, "radialSegs":5, "color":"#475569", "topColor":"#94A3B8", "botColor":"#1E293B" }
  ]
}`;

const STORAGE_KEY = 'red_shaft_custom_objects_v1';
const customBlueprintMap = new Map<string, CustomVoxelBlueprint>();
const customRegistryListeners = new Set<() => void>();
let initializedFromStorage = false;

function parseHexColor(color: string | undefined, fallback = 0x94a3b8): number {
  if (!color) return fallback;
  const cleaned = String(color)
    .trim()
    .replace(/^#/, '')
    .replace(/^0x/i, '');
  const parsed = Number.parseInt(cleaned, 16);
  return Number.isFinite(parsed) ? parsed & 0xffffff : fallback;
}

function clampInt(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeHexStr(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const s = val.trim();
  if (!s) return undefined;
  return s.startsWith('#') ? s : `#${s.replace(/^0x/i, '')}`;
}

function sanitizeId(raw: string, category: ObjectCategory): string {
  const std = CATEGORY_VOXEL_STANDARDS[category] ?? CATEGORY_VOXEL_STANDARDS.character;
  const base = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!base) {
    return `${std.idPrefix}custom_${Date.now().toString(36).slice(-5)}`;
  }
  const hasKnownPrefix = /^(chr_|wpn_|itm_|fau_|bld_|flo_|env_|veh_)/.test(base);
  return hasKnownPrefix ? base : `${std.idPrefix}${base}`;
}

const VALID_KINDS: PolyPrimitiveKind[] = [
  'lathe',
  'tube',
  'extrude',
  'beveledBox',
  'taperedBox',
  'cone',
  'ellipsoid',
  'cylinder',
  'box',
  'frond',
];

export function validateAndNormalizeBlueprint(
  input: unknown
): { ok: true; blueprint: CustomVoxelBlueprint } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'JSON harus berupa object blueprint mars-poly-v2.' };
  }
  const raw = input as Record<string, unknown>;
  const validCategories: ObjectCategory[] = [
    'character',
    'fauna',
    'building',
    'flora',
    'rock',
    'weapon',
    'item',
  ];
  const category: ObjectCategory = validCategories.includes(raw.category as ObjectCategory)
    ? (raw.category as ObjectCategory)
    : 'character';

  const rawPrimitives = Array.isArray(raw.primitives) ? raw.primitives : [];
  const rawVoxels = Array.isArray(raw.voxels) ? raw.voxels : [];

  if (rawPrimitives.length === 0 && rawVoxels.length === 0) {
    return {
      ok: false,
      error: 'Blueprint harus memiliki minimal 1 poligon pada array "primitives".',
    };
  }

  // Auto-detect legacy mars-voxel-v1 vs modern meter-space mars-poly-v2
  const hasPolyKinds = rawPrimitives.some((p) => {
    if (!p || typeof p !== 'object') return false;
    const k = (p as Record<string, unknown>).kind;
    return (
      k === 'lathe' ||
      k === 'tube' ||
      k === 'extrude' ||
      k === 'beveledBox' ||
      k === 'taperedBox' ||
      k === 'cone' ||
      k === 'frond'
    );
  });
  const isLegacyVoxel =
    raw.schemaVersion === 'mars-voxel-v1' &&
    !hasPolyKinds &&
    Number(raw.voxelScale) > 0 &&
    Number(raw.voxelScale) < 0.45;
  const schemaVersion: CustomVoxelBlueprint['schemaVersion'] = isLegacyVoxel
    ? 'mars-voxel-v1'
    : raw.schemaVersion === 'mars-poly-v4'
    ? 'mars-poly-v4'
    : raw.schemaVersion === 'mars-poly-v3'
    ? 'mars-poly-v3'
    : 'mars-poly-v2';

  const validParts: readonly RigPartName[] = ALL_RIG_PART_NAMES;
  const validEmissiveModes: readonly EmissiveAnimMode[] = [
    'steady',
    'blink',
    'pulse',
    'flicker',
    'strobe',
    'wave',
  ];

  // Resolve V3 rigKind (explicit or inferred from category + text + present bone names)
  const hintStr = `${String(raw.nameId ?? '')} ${String(raw.nameEn ?? '')} ${String(raw.descriptionId ?? '')} ${String(raw.descriptionEn ?? '')} ${String(raw.id ?? '')}`;
  const explicitRigKind =
    typeof raw.rigKind === 'string' && ALL_RIG_KINDS.includes(raw.rigKind as RigKind)
      ? (raw.rigKind as RigKind)
      : undefined;

  const coordBound = isLegacyVoxel ? 28 : 4.5;
  const maxY = isLegacyVoxel ? 42 : 5.5;

  const normalizeEmissiveAnim = (rawAnim: unknown): EmissiveAnimSpec | undefined => {
    if (!rawAnim || typeof rawAnim !== 'object') return undefined;
    const ao = rawAnim as Record<string, unknown>;
    const rawMode = typeof ao.mode === 'string' ? ao.mode.trim().toLowerCase() : 'pulse';
    const mode: EmissiveAnimMode = validEmissiveModes.includes(rawMode as EmissiveAnimMode)
      ? (rawMode as EmissiveAnimMode)
      : 'pulse';
    return {
      mode,
      freq: ao.freq !== undefined ? clampNum(ao.freq, 0.15, 20, 2.0) : 2.0,
      phase: ao.phase !== undefined ? clampNum(ao.phase, -Math.PI * 4, Math.PI * 4, 0) : 0,
      min: ao.min !== undefined ? clampNum(ao.min, 0, 2.5, 0.05) : 0.05,
      max: ao.max !== undefined ? clampNum(ao.max, 0.1, 3.5, 1.6) : 1.6,
      duty: ao.duty !== undefined ? clampNum(ao.duty, 0.05, 0.95, 0.45) : 0.45,
      seed: ao.seed !== undefined ? clampNum(ao.seed, 0, 9999, 7) : 7,
      color: typeof ao.color === 'string' ? parseHexColor(ao.color) : undefined,
    };
  };

  const normalizePartName = (
    rawPart: unknown,
    obj: Record<string, unknown>,
    targetRigKind: RigKind
  ): RigPartName | undefined => {
    if (typeof rawPart === 'string') {
      const trimmed = rawPart.trim();
      if (validParts.includes(trimmed as RigPartName)) {
        return trimmed as RigPartName;
      }
      const k = trimmed.toLowerCase().replace(/[\s_-]+/g, '');
      // Vegetation parts
      if (k === 'trunk' || k === 'stem' || k === 'stalk' || k === 'base') return 'trunk';
      if (k === 'canopy' || k === 'crown' || k === 'foliage' || k === 'leaves' || k === 'cap') return 'canopy';
      if (k === 'branch1' || k === 'brancha' || k === 'branch') return 'branch1';
      if (k === 'branch2' || k === 'branchb') return 'branch2';
      if (k === 'branch3' || k === 'branchc') return 'branch3';
      if (k === 'fronds' || k === 'frond') return 'fronds';
      // Insect 6-leg parts
      if (k === 'thorax' || k === 'prothorax') return 'thorax';
      if (k === 'abdomen' || k === 'shell' || k === 'carapace' || k === 'elytra') return 'abdomen';
      if (k === 'antennal' || k === 'leftantenna' || k === 'lantenna') return 'antennaL';
      if (k === 'antennar' || k === 'rightantenna' || k === 'rantenna') return 'antennaR';
      if (k === 'legl1' || k === 'frontleftleg' && targetRigKind === 'insect_hexapod' || k === 'l1') return 'legL1';
      if (k === 'legl2' || k === 'midleftleg' || k === 'middleleftleg' || k === 'l2') return 'legL2';
      if (k === 'legl3' || k === 'backleftleg' && targetRigKind === 'insect_hexapod' || k === 'rearleftleg' || k === 'l3') return 'legL3';
      if (k === 'legr1' || k === 'frontrightleg' && targetRigKind === 'insect_hexapod' || k === 'r1') return 'legR1';
      if (k === 'legr2' || k === 'midrightleg' || k === 'middlerightleg' || k === 'r2') return 'legR2';
      if (k === 'legr3' || k === 'backrightleg' && targetRigKind === 'insect_hexapod' || k === 'rearrightleg' || k === 'r3') return 'legR3';
      // Serpent segments
      if (k === 'seg1' || k === 'segment1' || k === 'spine1') return 'seg1';
      if (k === 'seg2' || k === 'segment2' || k === 'spine2') return 'seg2';
      if (k === 'seg3' || k === 'segment3' || k === 'spine3') return 'seg3';
      if (k === 'seg4' || k === 'segment4' || k === 'spine4') return 'seg4';
      // Quadruped / Reptile / Bird parts
      if (k === 'frontleftleg' || k === 'flleg' || k === 'legfl' || k === 'forelegl') return 'frontLeftLeg';
      if (k === 'frontrightleg' || k === 'frleg' || k === 'legfr' || k === 'forelegr') return 'frontRightLeg';
      if (k === 'backleftleg' || k === 'blleg' || k === 'legbl' || k === 'hindlegl' || k === 'rearleftleg') return 'backLeftLeg';
      if (k === 'backrightleg' || k === 'brleg' || k === 'legbr' || k === 'hindlegr' || k === 'rearrightleg') return 'backRightLeg';
      if (k === 'leftwing' || k === 'wingl' || k === 'lwing') return 'leftWing';
      if (k === 'rightwing' || k === 'wingr' || k === 'rwing') return 'rightWing';
      if (k === 'tail' || k === 'tailfeather' || k === 'tailfin') return 'tail';
      if (k === 'neck') return targetRigKind === 'biped' ? 'head' : 'neck';
      if (k === 'body') return targetRigKind === 'biped' ? 'torso' : 'body';
      if (k === 'turret' || k === 'dish' || k === 'radar') return 'turret';
      if (k === 'rotor' || k === 'propeller' || k === 'fan') return 'rotor';
      if (k === 'beacon' || k === 'lamp') return 'beacon';
      // Biped 15-bone parts
      if (k === 'pelvis' || k === 'hips' || k === 'hip' || k === 'waist' || k === 'groin' || k === 'belt') return 'pelvis';
      if (k === 'head' || k === 'helmet' || k === 'face' || k === 'visor' || k === 'hair' || k === 'snout' || k === 'beak') return 'head';
      if (k === 'torso' || k === 'chest' || k === 'spine' || k === 'collar') return targetRigKind === 'biped' ? 'torso' : 'body';
      if (k === 'backpack' || k === 'pack' || k === 'jetpack' || k === 'back') return 'backpack';
      if (k === 'leftupperarm' || k === 'upperarml' || k === 'lupperarm' || k === 'leftshoulder' || k === 'leftbicep') return 'leftUpperArm';
      if (k === 'leftforearm' || k === 'forearml' || k === 'lforearm' || k === 'leftlowerarm' || k === 'leftelbow' || k === 'leftwrist') return 'leftForearm';
      if (k === 'lefthand' || k === 'handl' || k === 'lhand' || k === 'leftglove' || k === 'leftpalm') return 'leftHand';
      if (k === 'rightupperarm' || k === 'upperarmr' || k === 'rupperarm' || k === 'rightshoulder' || k === 'rightbicep') return 'rightUpperArm';
      if (k === 'rightforearm' || k === 'forearmr' || k === 'rforearm' || k === 'rightlowerarm' || k === 'rightelbow' || k === 'rightwrist') return 'rightForearm';
      if (k === 'righthand' || k === 'handr' || k === 'rhand' || k === 'rightglove' || k === 'rightpalm') return 'rightHand';
      if (k === 'leftthigh' || k === 'thighl' || k === 'lthigh' || k === 'leftupperleg' || k === 'leftknee') return 'leftThigh';
      if (k === 'leftshin' || k === 'shinl' || k === 'lshin' || k === 'leftlowerleg' || k === 'leftcalf') return 'leftShin';
      if (k === 'leftfoot' || k === 'footl' || k === 'lfoot' || k === 'leftboot' || k === 'leftankle') return 'leftFoot';
      if (k === 'rightthigh' || k === 'thighr' || k === 'rthigh' || k === 'rightupperleg' || k === 'rightknee') return 'rightThigh';
      if (k === 'rightshin' || k === 'shinr' || k === 'rshin' || k === 'rightlowerleg' || k === 'rightcalf') return 'rightShin';
      if (k === 'rightfoot' || k === 'footr' || k === 'rfoot' || k === 'rightboot' || k === 'rightankle') return 'rightFoot';
      if (k === 'leftarm' || k === 'arml' || k === 'larm') return 'leftArm';
      if (k === 'rightarm' || k === 'armr' || k === 'rarm') return 'rightArm';
      if (k === 'leftleg' || k === 'legl' || k === 'lleg') return 'leftLeg';
      if (k === 'rightleg' || k === 'legr' || k === 'rleg') return 'rightLeg';
    }
    if (targetRigKind !== 'biped' || isLegacyVoxel) return undefined;
    // Spatial fallback inference so missing part tags never break biped skeletal rigging
    const rings = Array.isArray(obj.rings) ? (obj.rings as Array<Record<string, unknown>>) : null;
    const pts = Array.isArray(obj.points) ? (obj.points as Array<Record<string, unknown>>) : null;
    const estX =
      obj.cx !== undefined
        ? Number(obj.cx)
        : obj.x0 !== undefined && obj.x1 !== undefined
        ? (Number(obj.x0) + Number(obj.x1)) * 0.5
        : pts && pts.length > 0
        ? pts.reduce((acc, pt) => acc + Number(pt.x ?? 0), 0) / pts.length
        : Number(obj.x0 ?? rings?.[0]?.cx ?? 0);
    const estY =
      obj.cy !== undefined
        ? Number(obj.cy)
        : obj.y0 !== undefined && obj.y1 !== undefined
        ? (Number(obj.y0) + Number(obj.y1)) * 0.5
        : obj.y0 !== undefined
        ? Number(obj.y0) + Number(obj.h ?? 0.2) * 0.5
        : pts && pts.length > 0
        ? pts.reduce((acc, pt) => acc + Number(pt.y ?? 0.6), 0) / pts.length
        : rings && rings.length > 0
        ? (Number(rings[0]?.y ?? 0.5) + Number(rings[rings.length - 1]?.y ?? 0.8)) * 0.5
        : 0.65;
    const estZ =
      obj.cz !== undefined
        ? Number(obj.cz)
        : obj.z0 !== undefined && obj.z1 !== undefined
        ? (Number(obj.z0) + Number(obj.z1)) * 0.5
        : pts && pts.length > 0
        ? pts.reduce((acc, pt) => acc + Number(pt.z ?? 0), 0) / pts.length
        : Number(obj.z0 ?? rings?.[0]?.cz ?? 0);
    if (!Number.isFinite(estY)) return 'torso';
    if (estY >= 0.96) return 'head';
    if (estY < 0.13) return estX <= 0 ? 'leftFoot' : 'rightFoot';
    if (estY < 0.31) return estX <= 0 ? 'leftShin' : 'rightShin';
    if (estY < 0.50) return estX <= 0 ? 'leftThigh' : 'rightThigh';
    if (estX <= -0.19) {
      if (estY < 0.56) return 'leftHand';
      if (estY < 0.72) return 'leftForearm';
      return 'leftUpperArm';
    }
    if (estX >= 0.19) {
      if (estY < 0.56) return 'rightHand';
      if (estY < 0.72) return 'rightForearm';
      return 'rightUpperArm';
    }
    if (estZ <= -0.14) return 'backpack';
    if (estY < 0.59) return 'pelvis';
    return 'torso';
  };

  // Pre-infer rigKind from explicit field, part names, or category+keywords
  const rawPartHints = new Set<string>(
    rawPrimitives
      .map((p) => (p && typeof p === 'object' ? String((p as Record<string, unknown>).part ?? '').toLowerCase() : ''))
      .filter(Boolean)
  );
  const resolvedRigKind: RigKind =
    explicitRigKind ??
    (rawPartHints.has('legl1') || rawPartHints.has('thorax') || rawPartHints.has('abdomen')
      ? 'insect_hexapod'
      : rawPartHints.has('seg1') || rawPartHints.has('seg2')
      ? 'serpent'
      : rawPartHints.has('canopy') || rawPartHints.has('trunk') || rawPartHints.has('fronds')
      ? 'vegetation'
      : rawPartHints.has('leftwing') && !rawPartHints.has('leftleg')
      ? 'bird_flying'
      : rawPartHints.has('leftwing') && rawPartHints.has('leftleg')
      ? 'bird_ground'
      : inferRigKind(category, hintStr));

  const rawPrimitiveInputs = rawPrimitives.slice(0, 180);
  const primitives: VoxelPrimitive[] = rawPrimitiveInputs.map((p) => {
    const obj = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
    const rawKind = typeof obj.kind === 'string' ? obj.kind.trim() : '';
    const lk = rawKind.toLowerCase().replace(/[\s_-]+/g, '');
    const kind: PolyPrimitiveKind = VALID_KINDS.includes(rawKind as PolyPrimitiveKind)
      ? (rawKind as PolyPrimitiveKind)
      : lk === 'sphere' || lk === 'dome' || lk === 'oval'
      ? 'ellipsoid'
      : lk === 'pipe' || lk === 'spline' || lk === 'curve' || lk === 'loft' || lk === 'tubepath' || lk === 'hose'
      ? 'tube'
      : lk === 'polygon' || lk === 'compoundpath' || lk === 'path' || lk === 'extrusion' || lk === 'extrudepath'
      ? 'extrude'
      : lk === 'beveledbox' || lk === 'chamferbox' || lk === 'roundedbox'
      ? 'beveledBox'
      : lk === 'taperedbox' || lk === 'frustum'
      ? 'taperedBox'
      : 'taperedBox';
    const part = normalizePartName(obj.part, obj, resolvedRigKind);
    const colorStr = sanitizeHexStr(obj.color) ?? '#CBD5E1';
    const topColor = sanitizeHexStr(obj.topColor);
    const botColor = sanitizeHexStr(obj.botColor);
    const frontColor = sanitizeHexStr(obj.frontColor);
    const backColor = sanitizeHexStr(obj.backColor);
    const radialSegs =
      obj.radialSegs !== undefined ? clampInt(obj.radialSegs, 3, 16, 8) : undefined;
    const heightRings =
      obj.heightRings !== undefined ? clampInt(obj.heightRings, 3, 10, 6) : undefined;
    const rotX = obj.rotX !== undefined ? clampNum(obj.rotX, -Math.PI * 2, Math.PI * 2, 0) : undefined;
    const rotY = obj.rotY !== undefined ? clampNum(obj.rotY, -Math.PI * 2, Math.PI * 2, 0) : undefined;
    const rotZ = obj.rotZ !== undefined ? clampNum(obj.rotZ, -Math.PI * 2, Math.PI * 2, 0) : undefined;
    const emissiveAnim = normalizeEmissiveAnim(obj.emissiveAnim);
    const common = {
      part,
      color: colorStr,
      topColor,
      botColor,
      frontColor,
      backColor,
      radialSegs,
      heightRings,
      rotX,
      rotY,
      rotZ,
      emissive: Boolean(obj.emissive) || Boolean(emissiveAnim),
      emissiveAnim,
      glass: Boolean(obj.glass),
      hollow: Boolean(obj.hollow),
    };

    if (kind === 'tube') {
      const rawPoints = Array.isArray(obj.points) ? obj.points : [];
      const points: PolyTubePointInput[] = rawPoints
        .slice(0, 32)
        .filter((pt) => pt && typeof pt === 'object')
        .map((pt) => {
          const po = pt as Record<string, unknown>;
          const rVal = po.r !== undefined ? clampNum(po.r, 0.004, coordBound, 0.03) : undefined;
          const rxVal = po.rx !== undefined ? clampNum(po.rx, 0.004, coordBound, rVal ?? 0.03) : undefined;
          const rzVal = po.rz !== undefined ? clampNum(po.rz, 0.004, coordBound, rxVal ?? rVal ?? 0.03) : undefined;
          return {
            x: clampNum(po.x, -coordBound, coordBound, 0),
            y: clampNum(po.y, -1, maxY, 0.5),
            z: clampNum(po.z, -coordBound, coordBound, 0),
            r: rVal,
            rx: rxVal,
            rz: rzVal,
            color: sanitizeHexStr(po.color),
          };
        });
      return {
        kind: 'tube',
        ...common,
        points:
          points.length >= 2
            ? points
            : [
                { x: 0, y: 0.5, z: 0, r: 0.03 },
                { x: 0, y: 0.8, z: 0, r: 0.03 },
              ],
        smooth: obj.smooth !== false,
        subdivisions:
          obj.subdivisions !== undefined ? clampInt(obj.subdivisions, 4, 48, 12) : undefined,
        closed: Boolean(obj.closed),
        capStart: obj.capStart !== false,
        capEnd: obj.capEnd !== false,
      };
    }

    if (kind === 'extrude') {
      const parseLoop = (arr: unknown): Array<[number, number]> => {
        if (!Array.isArray(arr)) return [];
        const out: Array<[number, number]> = [];
        for (const item of arr.slice(0, 48)) {
          if (Array.isArray(item) && item.length >= 2) {
            out.push([
              clampNum(item[0], -coordBound, coordBound, 0),
              clampNum(item[1], -coordBound, coordBound, 0),
            ]);
          } else if (item && typeof item === 'object') {
            const io = item as Record<string, unknown>;
            out.push([
              clampNum(io.x ?? io.u, -coordBound, coordBound, 0),
              clampNum(io.y ?? io.v, -coordBound, coordBound, 0),
            ]);
          }
        }
        return out;
      };
      const contour = parseLoop(obj.contour);
      const rawHoles = Array.isArray(obj.holes) ? obj.holes : [];
      const holes = rawHoles
        .slice(0, 6)
        .map((h) => parseLoop(h))
        .filter((h) => h.length >= 3);
      const rawAxis = typeof obj.axis === 'string' ? obj.axis.toLowerCase() : 'z';
      const axis: 'z' | 'y' | 'x' =
        rawAxis === 'x' || rawAxis === 'y' || rawAxis === 'z' ? rawAxis : 'z';
      return {
        kind: 'extrude',
        ...common,
        cx: clampNum(obj.cx ?? obj.x, -coordBound, coordBound, 0),
        cy: clampNum(obj.cy ?? obj.y, -1, maxY, 0.5),
        cz: clampNum(obj.cz ?? obj.z, -coordBound, coordBound, 0),
        contour:
          contour.length >= 3
            ? contour
            : [
                [-0.08, -0.08],
                [0.08, -0.08],
                [0.08, 0.08],
                [-0.08, 0.08],
              ],
        holes: holes.length > 0 ? holes : undefined,
        depth: clampNum(obj.depth ?? obj.sz ?? obj.h, 0.008, coordBound * 2, 0.08),
        bevel: obj.bevel !== undefined ? clampNum(obj.bevel, 0, 0.25, 0.01) : 0.008,
        axis,
      };
    }

    if (kind === 'beveledBox') {
      const sx = clampNum(obj.sx ?? obj.wBot, 0.015, coordBound * 2, 0.2);
      const sy = clampNum(obj.sy ?? obj.h, 0.015, maxY, 0.2);
      const sz = clampNum(obj.sz ?? obj.dBot, 0.015, coordBound * 2, 0.14);
      const defaultBevel = Math.min(sx, sy, sz) * 0.14;
      return {
        kind: 'beveledBox',
        ...common,
        cx: clampNum(obj.cx ?? obj.x, -coordBound, coordBound, 0),
        cy: clampNum(obj.cy ?? obj.y, -1, maxY, 0.5),
        cz: clampNum(obj.cz ?? obj.z, -coordBound, coordBound, 0),
        sx,
        sy,
        sz,
        bevel: clampNum(obj.bevel, 0.003, 0.25, defaultBevel),
      };
    }

    if (kind === 'lathe') {
      const parentCx = obj.cx !== undefined ? clampNum(obj.cx, -coordBound, coordBound, 0) : undefined;
      const parentCz = obj.cz !== undefined ? clampNum(obj.cz, -coordBound, coordBound, 0) : undefined;
      const rawRings = Array.isArray(obj.rings) ? obj.rings : [];
      const rings: PolyLatheRingInput[] = rawRings
        .slice(0, 14)
        .filter((r) => r && typeof r === 'object')
        .map((r) => {
          const ro = r as Record<string, unknown>;
          const rxVal = clampNum(ro.rx ?? ro.r, 0.01, coordBound, 0.15);
          return {
            y: clampNum(ro.y, -1, maxY, 0),
            rx: rxVal,
            rz: ro.rz !== undefined ? clampNum(ro.rz, 0.01, coordBound, rxVal) : undefined,
            cx:
              ro.cx !== undefined
                ? clampNum(ro.cx, -coordBound, coordBound, 0)
                : parentCx,
            cz:
              ro.cz !== undefined
                ? clampNum(ro.cz, -coordBound, coordBound, 0)
                : parentCz,
            color: sanitizeHexStr(ro.color) ?? colorStr,
            frontColor: sanitizeHexStr(ro.frontColor),
            backColor: sanitizeHexStr(ro.backColor),
          };
        });
      return {
        kind: 'lathe',
        ...common,
        cx: parentCx,
        cz: parentCz,
        rings:
          rings.length >= 2
            ? rings
            : [
                { y: 0, rx: 0.16, cx: parentCx, cz: parentCz, color: botColor ?? colorStr },
                { y: 0.35, rx: 0.14, cx: parentCx, cz: parentCz, color: topColor ?? colorStr },
              ],
        capBottom: obj.capBottom !== false,
        capTop: obj.capTop !== false,
      };
    }

    if (kind === 'taperedBox') {
      const h = clampNum(obj.h ?? obj.sy, 0.02, maxY, 0.28);
      const rawY0 =
        obj.y0 !== undefined
          ? Number(obj.y0)
          : obj.cy !== undefined
          ? Number(obj.cy) - h * 0.5
          : 0;
      const wBot = clampNum(obj.wBot ?? obj.sx, 0.02, coordBound * 2, 0.24);
      const dBot = clampNum(obj.dBot ?? obj.sz, 0.02, coordBound * 2, 0.2);
      return {
        kind: 'taperedBox',
        ...common,
        cx: clampNum(obj.cx ?? obj.x, -coordBound, coordBound, 0),
        y0: clampNum(rawY0, -1, maxY, 0),
        cz: clampNum(obj.cz ?? obj.z, -coordBound, coordBound, 0),
        wBot,
        dBot,
        wTop: clampNum(obj.wTop ?? obj.wBot ?? obj.sx, 0.01, coordBound * 2, wBot),
        dTop: clampNum(obj.dTop ?? obj.dBot ?? obj.sz, 0.01, coordBound * 2, dBot),
        h,
      };
    }

    if (kind === 'cone') {
      const x0 = clampNum(obj.x0 ?? obj.cx, -coordBound, coordBound, 0);
      const y0 = clampNum(obj.y0 ?? obj.cy, -1, maxY, 0);
      const z0 = clampNum(obj.z0 ?? obj.cz, -coordBound, coordBound, 0);
      const h = clampNum(obj.h, 0.04, maxY, 0.32);
      return {
        kind: 'cone',
        ...common,
        x0,
        y0,
        z0,
        x1: obj.x1 !== undefined ? clampNum(obj.x1, -coordBound, coordBound, x0) : x0,
        y1: obj.y1 !== undefined ? clampNum(obj.y1, -1, maxY, y0 + h) : y0 + h,
        z1: obj.z1 !== undefined ? clampNum(obj.z1, -coordBound, coordBound, z0) : z0,
        r: clampNum(obj.r ?? obj.rBot, 0.012, coordBound, 0.08),
      };
    }

    if (kind === 'frond') {
      return {
        kind: 'frond',
        ...common,
        x0: clampNum(obj.x0 ?? obj.cx, -coordBound, coordBound, 0),
        y0: clampNum(obj.y0 ?? obj.cy, -1, maxY, 0.05),
        z0: clampNum(obj.z0 ?? obj.cz, -coordBound, coordBound, 0),
        dirX: clampNum(obj.dirX, -1, 1, 0.7),
        dirZ: clampNum(obj.dirZ, -1, 1, 0.7),
        length: clampNum(obj.length, 0.08, 2.5, 0.45),
        width: clampNum(obj.width, 0.03, 1.0, 0.14),
        arch: clampNum(obj.arch, -0.5, 1.2, 0.18),
      };
    }

    if (kind === 'ellipsoid') {
      const fallbackR = isLegacyVoxel ? 3 : 0.16;
      const uniformR = obj.r !== undefined ? Number(obj.r) : undefined;
      return {
        kind: 'ellipsoid',
        ...common,
        cx: clampNum(obj.cx ?? obj.x, -coordBound, coordBound, 0),
        cy: clampNum(obj.cy ?? obj.y, -1, maxY, isLegacyVoxel ? 4 : 0.4),
        cz: clampNum(obj.cz ?? obj.z, -coordBound, coordBound, 0),
        rx: clampNum(obj.rx ?? uniformR, isLegacyVoxel ? 0.5 : 0.015, coordBound, fallbackR),
        ry: clampNum(obj.ry ?? uniformR ?? obj.rx, isLegacyVoxel ? 0.5 : 0.015, coordBound, fallbackR),
        rz: clampNum(obj.rz ?? uniformR ?? obj.rx, isLegacyVoxel ? 0.5 : 0.015, coordBound, fallbackR),
      };
    }

    if (kind === 'cylinder') {
      const hasEndpoints =
        obj.x0 !== undefined &&
        obj.x1 !== undefined &&
        obj.z0 !== undefined &&
        obj.z1 !== undefined;
      if (hasEndpoints && !isLegacyVoxel) {
        return {
          kind: 'cylinder',
          ...common,
          x0: clampNum(obj.x0, -coordBound, coordBound, 0),
          y0: clampNum(obj.y0, -1, maxY, 0),
          z0: clampNum(obj.z0, -coordBound, coordBound, 0),
          x1: clampNum(obj.x1, -coordBound, coordBound, 0),
          y1: clampNum(obj.y1, -1, maxY, 0.4),
          z1: clampNum(obj.z1, -coordBound, coordBound, 0),
          rBot: clampNum(obj.rBot ?? obj.r, 0.01, coordBound, 0.07),
          rTop: clampNum(obj.rTop ?? obj.r ?? obj.rBot, 0.01, coordBound, 0.06),
        };
      }
      const h = obj.h !== undefined ? clampNum(obj.h, 0.02, maxY, 0.35) : undefined;
      const y0Val =
        obj.y0 !== undefined
          ? clampNum(obj.y0, -1, maxY, 0)
          : obj.cy !== undefined && h !== undefined
          ? clampNum(Number(obj.cy) - h * 0.5, -1, maxY, 0)
          : 0;
      const y1Val =
        obj.y1 !== undefined
          ? clampNum(obj.y1, -1, maxY, y0Val + (h ?? 0.35))
          : h !== undefined
          ? clampNum(y0Val + h, -1, maxY, 0.35)
          : isLegacyVoxel
          ? 6
          : 0.45;
      return {
        kind: 'cylinder',
        ...common,
        cx: clampNum(obj.cx ?? obj.x, -coordBound, coordBound, 0),
        cz: clampNum(obj.cz ?? obj.z, -coordBound, coordBound, 0),
        y0: y0Val,
        y1: y1Val,
        r: clampNum(obj.r ?? obj.rBot, isLegacyVoxel ? 0.5 : 0.012, coordBound, isLegacyVoxel ? 2 : 0.08),
        rBot: obj.rBot !== undefined ? clampNum(obj.rBot, 0.01, coordBound, 0.08) : undefined,
        rTop: obj.rTop !== undefined ? clampNum(obj.rTop, 0.01, coordBound, 0.07) : undefined,
      };
    }

    // kind === 'box'
    if (!isLegacyVoxel && (obj.sx !== undefined || obj.sy !== undefined || obj.sz !== undefined || obj.wBot !== undefined)) {
      return {
        kind: 'box',
        ...common,
        cx: clampNum(obj.cx ?? obj.x, -coordBound, coordBound, 0),
        cy: clampNum(obj.cy ?? obj.y, -1, maxY, 0.2),
        cz: clampNum(obj.cz ?? obj.z, -coordBound, coordBound, 0),
        sx: clampNum(obj.sx ?? obj.wBot, 0.015, coordBound * 2, 0.22),
        sy: clampNum(obj.sy ?? obj.h, 0.015, maxY, 0.22),
        sz: clampNum(obj.sz ?? obj.dBot, 0.015, coordBound * 2, 0.22),
      };
    }
    return {
      kind: 'box',
      ...common,
      x0: clampNum(obj.x0, -coordBound, coordBound, isLegacyVoxel ? -2 : -0.15),
      y0: clampNum(obj.y0, -1, maxY, 0),
      z0: clampNum(obj.z0, -coordBound, coordBound, isLegacyVoxel ? -2 : -0.15),
      x1: clampNum(obj.x1, -coordBound, coordBound, isLegacyVoxel ? 2 : 0.15),
      y1: clampNum(obj.y1, -1, maxY, isLegacyVoxel ? 4 : 0.3),
      z1: clampNum(obj.z1, -coordBound, coordBound, isLegacyVoxel ? 2 : 0.15),
    };

  // V4: flag shading per primitif (smooth/flat) dipertahankan untuk post-process
  rawPrimitiveInputs.forEach((p, i) => {
    const sh = (p as Record<string, unknown>).shading;
    if ((sh === 'flat' || sh === 'smooth') && primitives[i]) {
      primitives[i].shading = sh as 'smooth' | 'flat';
    }
  });  });

  const voxels: CustomVoxelBlueprint['voxels'] = [];
  if (isLegacyVoxel) {
    for (const v of rawVoxels.slice(0, 1200)) {
      if (Array.isArray(v) && v.length >= 4) {
        const part = validParts.includes(v[5] as HumanoidPartName)
          ? (v[5] as HumanoidPartName)
          : undefined;
        voxels.push([
          clampInt(v[0], -24, 24, 0),
          clampInt(v[1], 0, 42, 0),
          clampInt(v[2], -24, 24, 0),
          typeof v[3] === 'string' ? v[3] : '#CBD5E1',
          Boolean(v[4]),
          part,
        ]);
      }
    }
  }

  const validBiomes = ['colony', 'dunes', 'cave', 'all'] as const;
  const biome = validBiomes.includes(raw.biome as (typeof validBiomes)[number])
    ? (raw.biome as CustomVoxelBlueprint['biome'])
    : 'all';

  const nameEn =
    typeof raw.nameEn === 'string' && raw.nameEn.trim()
      ? raw.nameEn.trim()
      : typeof raw.nameId === 'string' && raw.nameId.trim()
      ? raw.nameId.trim()
      : 'Custom Low-Poly Asset';
  const nameId =
    typeof raw.nameId === 'string' && raw.nameId.trim() ? raw.nameId.trim() : nameEn;

  const blueprint: CustomVoxelBlueprint = {
    schemaVersion,
    id: sanitizeId(String(raw.id || nameEn), category),
    category,
    rigKind: resolvedRigKind,
    nameId,
    nameEn,
    biome,
    voxelScale: isLegacyVoxel ? clampNum(raw.voxelScale, 0.02, 0.25, 0.044) : 1.0,
    occluder: raw.occluder !== undefined ? Boolean(raw.occluder) : category === 'building',
    descriptionId:
      typeof raw.descriptionId === 'string' && raw.descriptionId.trim()
        ? raw.descriptionId.trim()
        : `Objek low-poly Gouraud V3 (${resolvedRigKind}) hasil generator.`,
    descriptionEn:
      typeof raw.descriptionEn === 'string' && raw.descriptionEn.trim()
        ? raw.descriptionEn.trim()
        : `Custom V3 low-poly Gouraud ${resolvedRigKind} asset created via generator.`,
    primitives,
    voxels: voxels.length > 0 ? voxels : undefined,
    // Peran karakter untuk squad/musi (hero/enemy/npc) — hanya relevan category character.
    role:
      raw.role === 'hero' || raw.role === 'enemy' || raw.role === 'npc'
        ? (raw.role as 'hero' | 'enemy' | 'npc')
        : category === 'character'
        ? inferCharacterRole(String(raw.nameEn ?? ''), String(raw.descriptionEn ?? ''), String(raw.descriptionId ?? ''))
        : undefined,
  };

  return { ok: true, blueprint };
}

/** Peran karakter dari kata kunci nama/deskripsi (fallback bila role tidak diset). */
function inferCharacterRole(nameEn: string, descriptionEn: string, descriptionId: string): 'hero' | 'enemy' | 'npc' {
  const t = `${nameEn} ${descriptionEn} ${descriptionId}`.toLowerCase();
  if (/hero|protagonis|utama|serdadu|arvn|pow|tahanan|kabur|penyelamat|bayaran|mercenary/.test(t)) return 'hero';
  if (/penduduk|warga|desa|bidan|penyembuh|informatir|pemandu|gerilya|villager|medic|dokter|rekrut/.test(t)) return 'npc';
  return 'enemy';
}

function appendBlueprintPrimitivesToBuilder(
  builder: PolyMeshBuilder,
  primitives: VoxelPrimitive[],
  voxels: CustomVoxelBlueprint['voxels'],
  isLegacyVoxel: boolean,
  unit: number,
  pivotOffset: [number, number, number],
  partFilter?: HumanoidPartName
): void {
  const px = pivotOffset[0];
  const py = pivotOffset[1];
  const pz = pivotOffset[2];
  const toLocalX = (v: number) => (v - px) * unit;
  const toLocalY = (v: number) => (v - py) * unit;
  const toLocalZ = (v: number) => (v - pz) * unit;

  for (const p of primitives) {
    if (partFilter !== undefined) {
      const assigned = p.part ?? 'torso';
      if (assigned !== partFilter) continue;
    }
    const baseHex = parseHexColor(p.color);
    const topHex = p.topColor ? parseHexColor(p.topColor) : shadeHex(baseHex, 1.18, 0.24);
    const botHex = p.botColor ? parseHexColor(p.botColor) : shadeHex(baseHex, 0.66, -0.2);
    const frontHex = p.frontColor ? parseHexColor(p.frontColor) : undefined;
    const backHex = p.backColor ? parseHexColor(p.backColor) : undefined;
    const bucket: PolyBucket = p.emissive ? 'emissive' : p.glass ? 'glass' : 'solid';
    const segs = p.radialSegs ?? 8;

    if (p.kind === 'tube' && p.points && p.points.length >= 2) {
      const pts: TubePathPoint[] = p.points.map((pt) => ({
        x: toLocalX(pt.x),
        y: toLocalY(pt.y),
        z: toLocalZ(pt.z),
        r: pt.r !== undefined ? pt.r * unit : undefined,
        rx: pt.rx !== undefined ? pt.rx * unit : undefined,
        rz: pt.rz !== undefined ? pt.rz * unit : undefined,
        color: pt.color ? parseHexColor(pt.color, baseHex) : undefined,
      }));
      builder.addTubePath(pts, {
        radialSegs: Math.max(4, segs),
        smooth: p.smooth !== false,
        subdivisions: p.subdivisions,
        closed: Boolean(p.closed),
        capStart: p.capStart !== false,
        capEnd: p.capEnd !== false,
        topColor: topHex,
        midColor: baseHex,
        botColor: botHex,
        bucket,
      });
    } else if (p.kind === 'extrude' && p.contour && p.contour.length >= 3) {
      const contour2D: Array<[number, number]> = p.contour.map(([u, v]) => [u * unit, v * unit]);
      const holes = p.holes
        ? p.holes.map((hole) => hole.map(([u, v]): [number, number] => [u * unit, v * unit]))
        : undefined;
      builder.addExtrudedPath(
        contour2D,
        Math.max(0.008, p.depth ?? 0.08) * unit,
        topHex,
        baseHex,
        botHex,
        {
          holes,
          bevel: (p.bevel ?? 0.008) * unit,
          axis: p.axis ?? 'z',
          cx: toLocalX(p.cx ?? 0),
          cy: toLocalY(p.cy ?? 0),
          cz: toLocalZ(p.cz ?? 0),
          rotX: p.rotX,
          rotY: p.rotY,
          rotZ: p.rotZ,
          bucket,
        }
      );
    } else if (p.kind === 'beveledBox') {
      const sx = Math.max(0.015, p.sx ?? 0.2) * unit;
      const sy = Math.max(0.015, p.sy ?? 0.2) * unit;
      const sz = Math.max(0.015, p.sz ?? 0.14) * unit;
      const bevel = Math.max(0.003, p.bevel ?? Math.min(sx, sy, sz) * 0.12) * unit;
      builder.addBeveledBox(
        toLocalX(p.cx ?? 0),
        toLocalY(p.cy ?? 0.2),
        toLocalZ(p.cz ?? 0),
        sx,
        sy,
        sz,
        bevel,
        topHex,
        baseHex,
        botHex,
        {
          rotX: p.rotX,
          rotY: p.rotY,
          rotZ: p.rotZ,
          bucket,
        }
      );
    } else if (p.kind === 'lathe' && p.rings && p.rings.length >= 2) {
      const specs: LatheRingSpec[] = p.rings.map((r) => ({
        y: toLocalY(r.y),
        rx: r.rx * unit,
        rz: (r.rz ?? r.rx) * unit,
        cx: toLocalX(r.cx ?? p.cx ?? 0),
        cz: toLocalZ(r.cz ?? p.cz ?? 0),
        color: parseHexColor(r.color, baseHex),
        frontColor: r.frontColor ? parseHexColor(r.frontColor) : frontHex,
        backColor: r.backColor ? parseHexColor(r.backColor) : backHex,
      }));
      builder.addLathe(specs, segs, {
        bucket,
        capBottom: p.capBottom !== false,
        capTop: p.capTop !== false,
      });
    } else if (p.kind === 'taperedBox') {
      const cx = toLocalX(p.cx ?? 0);
      const y0 = toLocalY(p.y0 ?? 0);
      const cz = toLocalZ(p.cz ?? 0);
      const wBot = Math.max(0.02, p.wBot ?? 0.22) * unit;
      const dBot = Math.max(0.02, p.dBot ?? 0.18) * unit;
      const wTop = Math.max(0.01, p.wTop ?? wBot) * unit;
      const dTop = Math.max(0.01, p.dTop ?? dBot) * unit;
      const h = Math.max(0.02, p.h ?? 0.25) * unit;
      builder.addTaperedBox(cx, y0, cz, wBot, dBot, wTop, dTop, h, topHex, baseHex, botHex, {
        bucket,
        angleY: p.rotY,
        frontColor: frontHex,
        backColor: backHex,
      });
    } else if (p.kind === 'cone') {
      const base: [number, number, number] = [
        toLocalX(p.x0 ?? 0),
        toLocalY(p.y0 ?? 0),
        toLocalZ(p.z0 ?? 0),
      ];
      const tip: [number, number, number] = [
        toLocalX(p.x1 ?? p.x0 ?? 0),
        toLocalY(p.y1 ?? (p.y0 ?? 0) + 0.3),
        toLocalZ(p.z1 ?? p.z0 ?? 0),
      ];
      const rad = Math.max(0.012, p.r ?? p.rBot ?? 0.09) * unit;
      builder.addConeSpike(base, tip, rad, Math.max(4, segs), botHex, topHex, {
        bucket,
        midColor: baseHex,
        capBase: true,
      });
    } else if (p.kind === 'frond') {
      const base: [number, number, number] = [
        toLocalX(p.x0 ?? 0),
        toLocalY(p.y0 ?? 0.05),
        toLocalZ(p.z0 ?? 0),
      ];
      const dirX = p.dirX ?? 0.7;
      const dirZ = p.dirZ ?? 0.7;
      const yaw = Math.atan2(dirZ, dirX);
      const len = Math.max(0.06, p.length ?? 0.45) * unit;
      const width = Math.max(0.02, p.width ?? 0.14) * unit;
      const arch = (p.arch ?? 0.18) * unit;
      builder.addLeafFrond(
        base,
        yaw,
        len,
        width,
        arch,
        arch * 0.35,
        botHex,
        baseHex,
        topHex,
        bucket
      );
    } else if (p.kind === 'ellipsoid') {
      const cx = toLocalX(p.cx ?? 0);
      const cy = toLocalY((p.cy ?? 0) + (isLegacyVoxel ? 0.5 : 0));
      const cz = toLocalZ(p.cz ?? 0);
      const rx = Math.max(isLegacyVoxel ? 0.5 : 0.015, p.rx ?? 0.16) * unit;
      const ry = Math.max(isLegacyVoxel ? 0.5 : 0.015, p.ry ?? 0.16) * unit;
      const rz = Math.max(isLegacyVoxel ? 0.5 : 0.015, p.rz ?? 0.16) * unit;
      builder.addEllipsoid(cx, cy, cz, rx, ry, rz, topHex, baseHex, botHex, {
        radialSegs: Math.max(5, p.radialSegs ?? 10),
        heightRings: Math.max(3, p.heightRings ?? 6),
        frontColor: frontHex,
        backColor: backHex,
        bucket,
      });
    } else if (p.kind === 'cylinder') {
      const hasEndpoints =
        !isLegacyVoxel &&
        p.x0 !== undefined &&
        p.x1 !== undefined &&
        p.z0 !== undefined &&
        p.z1 !== undefined;
      if (hasEndpoints) {
        const rBot = Math.max(0.01, p.rBot ?? p.r ?? 0.07) * unit;
        const rTop = Math.max(0.01, p.rTop ?? p.r ?? p.rBot ?? 0.06) * unit;
        builder.addCylinderBetween(
          [toLocalX(p.x0!), toLocalY(p.y0 ?? 0), toLocalZ(p.z0!)],
          [toLocalX(p.x1!), toLocalY(p.y1 ?? 0.35), toLocalZ(p.z1!)],
          rBot,
          rTop,
          Math.max(5, segs),
          botHex,
          topHex,
          { bucket }
        );
      } else {
        const cx = toLocalX(p.cx ?? 0);
        const cz = toLocalZ(p.cz ?? 0);
        const y0 = toLocalY(Math.min(p.y0 ?? 0, p.y1 ?? 0.35));
        const y1 = toLocalY(Math.max(p.y0 ?? 0, p.y1 ?? 0.35) + (isLegacyVoxel ? 1 : 0));
        const rBot = Math.max(isLegacyVoxel ? 0.5 : 0.012, p.rBot ?? p.r ?? 0.09) * unit;
        const rTop = Math.max(isLegacyVoxel ? 0.5 : 0.012, p.rTop ?? (p.r ?? 0.09) * 0.94) * unit;
        builder.addCylinderBetween([cx, y0, cz], [cx, y1, cz], rBot, rTop, Math.max(5, segs), botHex, topHex, {
          bucket,
        });
      }
    } else if (p.kind === 'box') {
      if (!isLegacyVoxel && p.sx !== undefined) {
        builder.addBox(
          toLocalX(p.cx ?? 0),
          toLocalY(p.cy ?? 0.15),
          toLocalZ(p.cz ?? 0),
          Math.max(0.012, p.sx) * unit,
          Math.max(0.012, p.sy ?? p.sx) * unit,
          Math.max(0.012, p.sz ?? p.sx) * unit,
          topHex,
          botHex,
          {
            bucket,
            rotX: p.rotX,
            rotY: p.rotY,
            rotZ: p.rotZ,
          }
        );
      } else {
        const x0 = Math.min(p.x0 ?? 0, p.x1 ?? 0);
        const x1 = Math.max(p.x0 ?? 0, p.x1 ?? 0);
        const y0 = Math.min(p.y0 ?? 0, p.y1 ?? 0);
        const y1 = Math.max(p.y0 ?? 0, p.y1 ?? 0);
        const z0 = Math.min(p.z0 ?? 0, p.z1 ?? 0);
        const z1 = Math.max(p.z0 ?? 0, p.z1 ?? 0);
        const pad = isLegacyVoxel ? 1 : 0;
        const sx = Math.max(isLegacyVoxel ? 1 : 0.015, x1 - x0 + pad) * unit;
        const sy = Math.max(isLegacyVoxel ? 1 : 0.015, y1 - y0 + pad) * unit;
        const sz = Math.max(isLegacyVoxel ? 1 : 0.015, z1 - z0 + pad) * unit;
        const cx = ((x0 + x1) * 0.5 - px) * unit;
        const cy = ((y0 + y1) * 0.5 - py + (isLegacyVoxel ? 0.5 : 0)) * unit;
        const cz = ((z0 + z1) * 0.5 - pz) * unit;
        builder.addBox(cx, cy, cz, sx, sy, sz, topHex, botHex, {
          bucket,
          rotX: p.rotX,
          rotY: p.rotY,
          rotZ: p.rotZ,
        });
      }
    }
  }

  // Legacy voxel fallback only for old mars-voxel-v1 blueprints
  if (isLegacyVoxel && voxels && voxels.length > 0) {
    for (const v of voxels) {
      if (partFilter !== undefined) {
        const assigned = v[5] ?? 'torso';
        if (assigned !== partFilter) continue;
      }
      const hex = parseHexColor(v[3]);
      const bucket: PolyBucket = v[4] ? 'emissive' : 'solid';
      builder.addBox(
        (v[0] - px) * unit,
        (v[1] - py + 0.5) * unit,
        (v[2] - pz) * unit,
        unit * 1.1,
        unit * 1.1,
        unit * 1.1,
        shadeHex(hex, 1.12),
        shadeHex(hex, 0.78),
        { bucket }
      );
    }
  }
}

export function evaluateBlueprintQuality(bp: CustomVoxelBlueprint): {
  ok: boolean;
  reason?: string;
  triangleCount: number;
} {
  const isLegacy = bp.schemaVersion === 'mars-voxel-v1';
  const builder = new PolyMeshBuilder();
  appendBlueprintPrimitivesToBuilder(
    builder,
    bp.primitives,
    bp.voxels,
    isLegacy,
    isLegacy ? bp.voxelScale : 1.0,
    [0, 0, 0]
  );
  const triangleCount = builder.buildBuffers().triangleCount;

  if (bp.category === 'character') {
    if (bp.primitives.length < 16) {
      return {
        ok: false,
        triangleCount,
        reason: `Character only has ${bp.primitives.length} primitives (need 24–50 sculpted parts covering head, torso, pelvis, backpack, upper/forearm/hands, and thighs/shins/boots).`,
      };
    }
    const present = new Set(bp.primitives.map((p) => p.part).filter(Boolean));
    const missing: string[] = [];
    if (!present.has('head')) missing.push('head');
    if (!present.has('torso') && !present.has('pelvis')) missing.push('torso');
    if (!present.has('leftArm') && !present.has('leftUpperArm') && !present.has('leftForearm')) {
      missing.push('leftArm/leftUpperArm');
    }
    if (!present.has('rightArm') && !present.has('rightUpperArm') && !present.has('rightForearm')) {
      missing.push('rightArm/rightUpperArm');
    }
    if (!present.has('leftLeg') && !present.has('leftThigh') && !present.has('leftShin')) {
      missing.push('leftLeg/leftThigh');
    }
    if (!present.has('rightLeg') && !present.has('rightThigh') && !present.has('rightShin')) {
      missing.push('rightLeg/rightThigh');
    }
    if (missing.length > 0) {
      return {
        ok: false,
        triangleCount,
        reason: `Character is missing required body parts: ${missing.join(', ')}.`,
      };
    }
    if (triangleCount < 280) {
      return {
        ok: false,
        triangleCount,
        reason: `Character mesh is too low-poly (${triangleCount} tris). Increase radialSegs (8–14) and use tube, extrude, beveledBox, lathe, and ellipsoid for crisp detail.`,
      };
    }
    return { ok: true, triangleCount };
  }

  if (bp.primitives.length < 8) {
    return {
      ok: false,
      triangleCount,
      reason: `Asset only has ${bp.primitives.length} primitives (need 14–32 sculpted low-poly parts).`,
    };
  }
  if (triangleCount < 100) {
    return {
      ok: false,
      triangleCount,
      reason: `Asset mesh is too sparse (${triangleCount} tris).`,
    };
  }
  return { ok: true, triangleCount };
}

export function compileBlueprintVoxels(_bp: CustomVoxelBlueprint): {
  all: RawVoxel[];
  hasHumanoidParts: boolean;
} {
  return {
    all: [],
    hasHumanoidParts:
      _bp.category === 'character' && _bp.primitives.some((p) => Boolean(p.part)),
  };
}

export function blueprintToMeta(bp: CustomVoxelBlueprint): GameObjectMeta {
  const std = CATEGORY_VOXEL_STANDARDS[bp.category] ?? CATEGORY_VOXEL_STANDARDS.character;
  const effectiveRigKind: RigKind =
    bp.rigKind ?? inferRigKind(bp.category, `${bp.id} ${bp.nameId} ${bp.nameEn}`);
  const rigSpec = RIG_KIND_SPECS[effectiveRigKind];
  const isLegacy = bp.schemaVersion === 'mars-voxel-v1';
  const builder = new PolyMeshBuilder();
  appendBlueprintPrimitivesToBuilder(
    builder,
    bp.primitives,
    bp.voxels,
    isLegacy,
    isLegacy ? bp.voxelScale : 1.0,
    [0, 0, 0]
  );
  const tris = Math.max(24, builder.buildBuffers().triangleCount);
  const hasAnimatedLights = bp.primitives.some((p) => Boolean(p.emissiveAnim));
  return {
    id: bp.id,
    category: bp.category,
    rigKind: effectiveRigKind,
    hasAnimatedLights,
    nameId: bp.nameId,
    nameEn: bp.nameEn,
    biome: bp.biome,
    animations: [...rigSpec.animations],
    angles: std.angles,
    voxelScale: bp.voxelScale,
    approxVoxels: tris,
    occluder: bp.occluder,
    descriptionId: bp.descriptionId,
    descriptionEn: bp.descriptionEn,
  };
}

/** Estimate world-space bounds of a list of primitives so arbitrary creature/tree bones auto-pivot cleanly! */
function estimatePrimitivesBounds(
  prims: VoxelPrimitive[],
  unit: number
): { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } | null {
  if (prims.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const push = (x: number, y: number, z: number) => {
    const ux = x * unit;
    const uy = y * unit;
    const uz = z * unit;
    if (ux < minX) minX = ux;
    if (ux > maxX) maxX = ux;
    if (uy < minY) minY = uy;
    if (uy > maxY) maxY = uy;
    if (uz < minZ) minZ = uz;
    if (uz > maxZ) maxZ = uz;
  };
  for (const p of prims) {
    if (p.points && p.points.length > 0) {
      for (const pt of p.points) push(pt.x, pt.y, pt.z);
    } else if (p.rings && p.rings.length > 0) {
      for (const r of p.rings) {
        const cx = r.cx ?? p.cx ?? 0;
        const cz = r.cz ?? p.cz ?? 0;
        push(cx - r.rx, r.y, cz - (r.rz ?? r.rx));
        push(cx + r.rx, r.y, cz + (r.rz ?? r.rx));
      }
    } else if (p.x0 !== undefined && p.x1 !== undefined) {
      push(p.x0, p.y0 ?? 0, p.z0 ?? 0);
      push(p.x1, p.y1 ?? 0.2, p.z1 ?? 0);
    } else if (p.kind === 'taperedBox') {
      const cx = p.cx ?? 0;
      const cz = p.cz ?? 0;
      const y0 = p.y0 ?? 0;
      const h = p.h ?? 0.2;
      const hw = Math.max(p.wBot ?? 0.2, p.wTop ?? 0.2) * 0.5;
      const hd = Math.max(p.dBot ?? 0.2, p.dTop ?? 0.2) * 0.5;
      push(cx - hw, y0, cz - hd);
      push(cx + hw, y0 + h, cz + hd);
    } else {
      const cx = p.cx ?? 0;
      const cy = p.cy ?? 0.2;
      const cz = p.cz ?? 0;
      const rx = p.rx ?? (p.sx ?? 0.16) * 0.5;
      const ry = p.ry ?? (p.sy ?? 0.16) * 0.5;
      const rz = p.rz ?? (p.sz ?? 0.16) * 0.5;
      push(cx - rx, cy - ry, cz - rz);
      push(cx + rx, cy + ry, cz + rz);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

export function buildCustomMicroVoxelRig(bp: CustomVoxelBlueprint): MicroVoxelRig {
  const mats = createRigGouraudMaterials();
  const disposables: { dispose: () => void }[] = [mats.solid, mats.emissive, mats.glass];
  const fadeMats: THREE.MeshLambertMaterial[] = [mats.solid, mats.emissive, mats.glass];
  const emissiveTracks: EmissiveAnimTrack[] = [];
  const animatedEmissiveMatCache = new Map<string, THREE.MeshLambertMaterial>();
  const root = new THREE.Group();
  const isLegacy = bp.schemaVersion === 'mars-voxel-v1';
  const unit = isLegacy ? bp.voxelScale : 1.0;

  const getOrCreateAnimEmissiveMat = (spec: EmissiveAnimSpec): THREE.MeshLambertMaterial => {
    const key = emissiveAnimKey(spec);
    let m = animatedEmissiveMatCache.get(key);
    if (!m) {
      m = createAnimatedEmissiveMaterial(spec);
      animatedEmissiveMatCache.set(key, m);
      emissiveTracks.push({ material: m, spec });
      disposables.push(m);
      fadeMats.push(m);
    }
    return m;
  };

  let totalTris = 0;
  const v4VertexColorMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  disposables.push(v4VertexColorMat);
  fadeMats.push(v4VertexColorMat);

  // ================= JOINT NORMAL BLEND (DustForge two-stage) =================
  // Vertex dekat sendi di-weld normal-nya lintas part (spatial hash O(N)),
  // dijaga: threshold sudut (sudut 90° tetap tajam), pencocokan warna material
  // (belt/armor tidak menyatu), flat-cap protection, hard-edge preservation.
  const meshesByGroup = new Map<
    THREE.Group,
    { meshes: THREE.Mesh[]; boneName: string; pivot: [number, number, number]; emissiveMeshes: Set<THREE.Mesh> }
  >();
  const recordPartMeshes = (
    target: THREE.Group,
    built: { meshes: THREE.Mesh[] },
    boneName: string,
    pivot: [number, number, number]
  ): void => {
    let rec = meshesByGroup.get(target);
    if (!rec) {
      rec = { meshes: [], boneName, pivot, emissiveMeshes: new Set<THREE.Mesh>() };
      meshesByGroup.set(target, rec);
    }
    built.meshes.forEach((m) => rec.meshes.push(m));
  };
  const recordEmissiveMesh = (target: THREE.Group, mesh: THREE.Mesh): void => {
    const rec = meshesByGroup.get(target);
    if (rec) rec.emissiveMeshes.add(mesh);
  };

  const BONE_PARENT_MAP = new Map<string, string | null>([
    ['pelvis', null],
    ['torso', 'pelvis'],
    ['head', 'torso'],
    ['tail', 'pelvis'],
    ['leftUpperArm', 'torso'],
    ['leftForearm', 'leftUpperArm'],
    ['leftHand', 'leftForearm'],
    ['rightUpperArm', 'torso'],
    ['rightForearm', 'rightUpperArm'],
    ['rightHand', 'rightForearm'],
    ['leftThigh', 'pelvis'],
    ['leftShin', 'leftThigh'],
    ['leftFoot', 'leftShin'],
    ['rightThigh', 'pelvis'],
    ['rightShin', 'rightThigh'],
    ['rightFoot', 'rightShin'],
  ]);

  const applyDustForgeNormalBlend = (unit: number): void => {
    if (meshesByGroup.size === 0) return;
    // 1. Alihkan semua geometry ke MODEL SPACE (pivot-local + offset pivot).
    for (const [, rec] of meshesByGroup) {
      for (const m of rec.meshes) {
        m.geometry.translate(rec.pivot[0] * unit, rec.pivot[1] * unit, rec.pivot[2] * unit);
      }
    }
    // 2. Kumpulkan entry untuk post-process.
    const entries: V3NormalMeshEntry[] = [];
    for (const [, rec] of meshesByGroup) {
      for (const m of rec.meshes) {
        const mat = m.material as THREE.MeshLambertMaterial;
        entries.push({
          geometry: m.geometry,
          boneName: rec.boneName,
          baseColor: mat?.color ? mat.color.clone() : new THREE.Color(0.5, 0.5, 0.5),
          isEmissive: rec.emissiveMeshes.has(m),
        });
      }
    }
    // 3. Two-stage post-process (joint weld + generic blend, guarded).
    applyV3NormalPostProcess(entries, {
      jointRadius: isLegacy ? 2.6 : 0.05,
      genericRadius: isLegacy ? 1.6 : 0.034,
      minNormalDot: 0.32,
      strength: 1.7,
      boneParentMap: BONE_PARENT_MAP,
    });
    // 4. Kembalikan ke pivot-local space.
    for (const [, rec] of meshesByGroup) {
      for (const m of rec.meshes) {
        m.geometry.translate(-rec.pivot[0] * unit, -rec.pivot[1] * unit, -rec.pivot[2] * unit);
      }
    }
  };

  /** Mounts a set of primitives into target group at world pivot, preserving per-channel emissiveAnim materials! */
  const mountPrimitiveSubset = (
    subset: VoxelPrimitive[],
    voxelsSubset: CustomVoxelBlueprint['voxels'],
    target: THREE.Group,
    pivot: [number, number, number],
    partFilterForLegacy?: RigPartName
  ) => {
    const standardPrims = subset.filter((p) => !p.emissiveAnim);
    const animatedPrims = subset.filter((p) => Boolean(p.emissiveAnim));

    // V4 PATH: primitif sculpted (ellipsoid/lathe/tube/beveledBox/taperedBox/
    // cone/cylinder) memakai buildMarsPrimitiveGeometry — gouraud gradient
    // ter-bake ke vertex colors + shading smooth/flat dipertahankan.
    let v4Handled = false;
    if (!isLegacy && bp.schemaVersion === 'mars-poly-v4' && standardPrims.length > 0) {
      for (const prim of standardPrims) {
        try {
          const geo = buildMarsPrimitiveGeometry(prim as unknown as MarsPrimitive, unit);
          geo.translate(-pivot[0] * unit, -pivot[1] * unit, -pivot[2] * unit);
          const triCount = Math.ceil((geo.index ? geo.index.count : geo.getAttribute('position').count) / 3);
          const mesh = new THREE.Mesh(geo, v4VertexColorMat);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          totalTris += triCount;
          disposables.push(geo);
          target.add(mesh);
          recordPartMeshes(target, { meshes: [mesh] }, partFilterForLegacy ?? 'torso', pivot);
          v4Handled = true;
        } catch {
          /* primitif invalid — lewati */
        }
      }
    }

    if (!v4Handled && (standardPrims.length > 0 || (isLegacy && voxelsSubset && voxelsSubset.length > 0))) {
      const builder = new PolyMeshBuilder();
      appendBlueprintPrimitivesToBuilder(
        builder,
        standardPrims,
        voxelsSubset,
        isLegacy,
        unit,
        pivot,
        partFilterForLegacy
      );
      const built = builder.buildGroup({ materials: mats, castShadow: true, receiveShadow: true });
      if (built.triangleCount > 0) {
        totalTris += built.triangleCount;
        built.meshes.forEach((m) => disposables.push(m.geometry));
        target.add(built.group);
        recordPartMeshes(target, built, partFilterForLegacy ?? 'torso', pivot);
      }
    }

    if (animatedPrims.length > 0) {
      // Group animated emissive primitives by their exact animation channel signature
      const byChannel = new Map<string, { spec: EmissiveAnimSpec; prims: VoxelPrimitive[] }>();
      for (const p of animatedPrims) {
        const spec = p.emissiveAnim!;
        const key = emissiveAnimKey(spec);
        const existing = byChannel.get(key);
        if (existing) existing.prims.push(p);
        else byChannel.set(key, { spec, prims: [p] });
      }
      byChannel.forEach(({ spec, prims }) => {
        const animMat = getOrCreateAnimEmissiveMat(spec);
        const b = new PolyMeshBuilder();
        appendBlueprintPrimitivesToBuilder(b, prims, undefined, isLegacy, unit, pivot);
        const built = b.buildGroup({
          materials: { solid: mats.solid, emissive: animMat, glass: mats.glass },
          castShadow: false,
          receiveShadow: false,
        });
        if (built.triangleCount > 0) {
          totalTris += built.triangleCount;
          built.meshes.forEach((m) => disposables.push(m.geometry));
          target.add(built.group);
          built.meshes.forEach((m) => recordEmissiveMesh(target, m));
        }
      });
    }
  };

  const applyFadeOpacity = (opacity: number) => {
    const clamped = Math.max(0.05, Math.min(1, opacity));
    fadeMats.forEach((m) => {
      const isGlass = m === mats.glass;
      const base = isGlass ? 0.56 : 1.0;
      const nextTransparent = isGlass ? true : clamped < 0.985;
      if (m.transparent !== nextTransparent) {
        m.transparent = nextTransparent;
        m.needsUpdate = true;
      }
      m.opacity = base * clamped;
    });
  };

  const effectiveRigKind: RigKind =
    bp.rigKind ?? inferRigKind(bp.category, `${bp.id} ${bp.nameId} ${bp.nameEn}`);
  const hasAnyParts =
    bp.primitives.some((p) => Boolean(p.part)) ||
    Boolean(bp.voxels?.some((v) => Boolean(v[5])));

  // =========================================================================
  // 1. BIPED V3 15-BONE RIG (Humans, Astronauts, Apes, Humanoid Robots)
  // =========================================================================
  if (effectiveRigKind === 'biped' && hasAnyParts) {
    const DETAILED_BONES: RigPartName[] = [
      'pelvis',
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
    ];
    const uses15BoneRig =
      !isLegacy &&
      bp.primitives.some((p) => p.part !== undefined && DETAILED_BONES.includes(p.part));

    const pelvis = new THREE.Group();
    const torso = new THREE.Group();
    const head = new THREE.Group();
    const leftUpperArm = new THREE.Group();
    const leftForearm = new THREE.Group();
    const leftHand = new THREE.Group();
    const rightUpperArm = new THREE.Group();
    const rightForearm = new THREE.Group();
    const rightHand = new THREE.Group();
    const leftThigh = new THREE.Group();
    const leftShin = new THREE.Group();
    const leftFoot = new THREE.Group();
    const rightThigh = new THREE.Group();
    const rightShin = new THREE.Group();
    const rightFoot = new THREE.Group();
    const tail = new THREE.Group();

    const pelvisY = isLegacy ? 10 : uses15BoneRig ? 0.56 : 0.46;
    const neckY = isLegacy ? 20 : uses15BoneRig ? 0.98 : 0.92;
    const shoulderY = isLegacy ? 19 : uses15BoneRig ? 0.91 : 0.86;
    const shoulderX = isLegacy ? 4.5 : uses15BoneRig ? 0.2 : 0.22;
    const elbowX = isLegacy ? 5.5 : 0.27;
    const elbowY = isLegacy ? 15 : 0.72;
    const elbowZ = isLegacy ? 0 : -0.01;
    const wristX = isLegacy ? 6 : 0.31;
    const wristY = isLegacy ? 11.5 : 0.55;
    const wristZ = isLegacy ? 0.5 : 0.02;

    const hipX = isLegacy ? 2 : 0.1;
    const kneeX = isLegacy ? 2 : 0.105;
    const kneeY = isLegacy ? 5.5 : 0.3;
    const kneeZ = isLegacy ? 0.2 : 0.015;
    const ankleX = isLegacy ? 2 : 0.105;
    const ankleY = isLegacy ? 2 : 0.11;
    const ankleZ = 0;

    const hipY = pelvisY * unit;
    pelvis.position.set(0, hipY, 0);
    torso.position.set(0, 0, 0);
    head.position.set(0, (neckY - pelvisY) * unit, 0);
    tail.position.set(0, 0, -0.12 * unit);

    leftUpperArm.position.set(-shoulderX * unit, (shoulderY - pelvisY) * unit, 0);
    leftForearm.position.set((-elbowX - -shoulderX) * unit, (elbowY - shoulderY) * unit, elbowZ * unit);
    leftHand.position.set((-wristX - -elbowX) * unit, (wristY - elbowY) * unit, (wristZ - elbowZ) * unit);

    rightUpperArm.position.set(shoulderX * unit, (shoulderY - pelvisY) * unit, 0);
    rightForearm.position.set((elbowX - shoulderX) * unit, (elbowY - shoulderY) * unit, elbowZ * unit);
    rightHand.position.set((wristX - elbowX) * unit, (wristY - elbowY) * unit, (wristZ - elbowZ) * unit);

    leftThigh.position.set(-hipX * unit, 0, 0);
    leftShin.position.set((-kneeX - -hipX) * unit, (kneeY - pelvisY) * unit, kneeZ * unit);
    leftFoot.position.set((-ankleX - -kneeX) * unit, (ankleY - kneeY) * unit, (ankleZ - kneeZ) * unit);

    rightThigh.position.set(hipX * unit, 0, 0);
    rightShin.position.set((kneeX - hipX) * unit, (kneeY - pelvisY) * unit, kneeZ * unit);
    rightFoot.position.set((ankleX - kneeX) * unit, (ankleY - kneeY) * unit, (ankleZ - kneeZ) * unit);

    const mountPart = (part: RigPartName, target: THREE.Group, pivot: [number, number, number]) => {
      const subset = bp.primitives.filter((p) => (p.part ?? 'torso') === part);
      mountPrimitiveSubset(subset, bp.voxels, target, pivot, part);
    };

    mountPart('pelvis', pelvis, [0, pelvisY, 0]);
    mountPart('torso', torso, [0, pelvisY, 0]);
    mountPart('body', torso, [0, pelvisY, 0]);
    mountPart('backpack', torso, [0, pelvisY, 0]);
    mountPart('head', head, [0, neckY, 0]);
    mountPart('tail', tail, [0, pelvisY, -0.12]);

    mountPart('leftUpperArm', leftUpperArm, [-shoulderX, shoulderY, 0]);
    mountPart('leftForearm', leftForearm, [-elbowX, elbowY, elbowZ]);
    mountPart('leftHand', leftHand, [-wristX, wristY, wristZ]);
    mountPart('rightUpperArm', rightUpperArm, [shoulderX, shoulderY, 0]);
    mountPart('rightForearm', rightForearm, [elbowX, elbowY, elbowZ]);
    mountPart('rightHand', rightHand, [wristX, wristY, wristZ]);

    mountPart('leftThigh', leftThigh, [-hipX, pelvisY, 0]);
    mountPart('leftShin', leftShin, [-kneeX, kneeY, kneeZ]);
    mountPart('leftFoot', leftFoot, [-ankleX, ankleY, ankleZ]);
    mountPart('rightThigh', rightThigh, [hipX, pelvisY, 0]);
    mountPart('rightShin', rightShin, [kneeX, kneeY, kneeZ]);
    mountPart('rightFoot', rightFoot, [ankleX, ankleY, ankleZ]);

    // Legacy 7-part compatibility mounts
    mountPart('leftArm', leftUpperArm, [-shoulderX, shoulderY, 0]);
    mountPart('rightArm', rightUpperArm, [shoulderX, shoulderY, 0]);
    mountPart('leftLeg', leftThigh, [-hipX, pelvisY, 0]);
    mountPart('rightLeg', rightThigh, [hipX, pelvisY, 0]);

    // ===== DUSTFORGE TWO-STAGE JOINT NORMAL BLEND =====
    applyDustForgeNormalBlend(unit);

    const weaponMount = new THREE.Group();
    if (uses15BoneRig) {
      weaponMount.position.set(0, -0.055, 0.045);
      rightHand.add(weaponMount);
    } else {
      weaponMount.position.set(0, isLegacy ? -8 * unit : -0.35, isLegacy ? 1.5 * unit : 0.08);
      rightUpperArm.add(weaponMount);
    }

    leftForearm.add(leftHand);
    leftUpperArm.add(leftForearm);
    rightForearm.add(rightHand);
    rightUpperArm.add(rightForearm);
    leftShin.add(leftFoot);
    leftThigh.add(leftShin);
    rightShin.add(rightFoot);
    rightThigh.add(rightShin);
    torso.add(head, leftUpperArm, rightUpperArm);
    pelvis.add(torso, leftThigh, rightThigh, tail);
    root.add(pelvis);

    const bones = {
      pelvis,
      torso,
      head,
      leftUpperArm,
      leftForearm,
      leftHand,
      rightUpperArm,
      rightForearm,
      rightHand,
      leftThigh,
      leftShin,
      leftFoot,
      rightThigh,
      rightShin,
      rightFoot,
      tail,
    };

    return {
      id: bp.id,
      group: root,
      voxelCount: totalTris,
      weaponMount,
      bodyPivot: pelvis,      animate(anim, t) {
        animateBipedSkeleton(bones, hipY, isLegacy ? 1.0 : 1.0, anim, t);
        updateEmissiveTracks(emissiveTracks, t);
      },
      setFadeOpacity: applyFadeOpacity,
      dispose() {
        disposables.forEach((d) => d.dispose());
      },
    };
  }

  // =========================================================================
  // 2. MULTI-SPECIES ARTICULATED V3 RIGS (Quadruped, Reptile, Serpent,
  //    Flying Bird, Ground Bird, 6-Leg Hexapod Insect, Wind-Sway Vegetation)
  // =========================================================================
  if (effectiveRigKind !== 'prop_static' && hasAnyParts) {
    // Group primitives by normalized bone part
    const byPart = new Map<RigPartName, VoxelPrimitive[]>();
    const defaultRootPart: RigPartName =
      effectiveRigKind === 'insect_hexapod'
        ? 'thorax'
        : effectiveRigKind === 'vegetation'
        ? 'trunk'
        : effectiveRigKind === 'serpent'
        ? 'seg1'
        : 'body';

    for (const p of bp.primitives) {
      const pn = p.part ?? defaultRootPart;
      const list = byPart.get(pn);
      if (list) list.push(p);
      else byPart.set(pn, [p]);
    }

    // Helper: create a child bone anchored at an intelligent joint pivot derived from its geometry bounds
    const createAnchoredBone = (
      part: RigPartName,
      parentGroup: THREE.Group,
      parentOrigin: [number, number, number],
      anchorMode: 'center' | 'topInner' | 'innerLeft' | 'innerRight' | 'rearBottom' | 'frontCenter' | 'bottomCenter'
    ): THREE.Group | undefined => {
      const prims = byPart.get(part);
      if (!prims || prims.length === 0) return undefined;
      const bb = estimatePrimitivesBounds(prims, 1.0);
      if (!bb) return undefined;
      const cx = (bb.minX + bb.maxX) * 0.5;
      const cy = (bb.minY + bb.maxY) * 0.5;
      const cz = (bb.minZ + bb.maxZ) * 0.5;
      let px = cx;
      let py = cy;
      let pz = cz;
      if (anchorMode === 'topInner') {
        px = Math.abs(bb.minX) < Math.abs(bb.maxX) ? bb.minX : bb.maxX;
        py = bb.maxY;
        pz = cz;
      } else if (anchorMode === 'innerLeft') {
        px = bb.maxX;
        py = cy;
        pz = cz;
      } else if (anchorMode === 'innerRight') {
        px = bb.minX;
        py = cy;
        pz = cz;
      } else if (anchorMode === 'rearBottom') {
        px = cx;
        py = bb.minY + (bb.maxY - bb.minY) * 0.35;
        pz = bb.minZ;
      } else if (anchorMode === 'frontCenter') {
        px = cx;
        py = cy;
        pz = bb.maxZ;
      } else if (anchorMode === 'bottomCenter') {
        px = cx;
        py = bb.minY;
        pz = cz;
      }
      const g = new THREE.Group();
      g.position.set(
        (px - parentOrigin[0]) * unit,
        (py - parentOrigin[1]) * unit,
        (pz - parentOrigin[2]) * unit
      );
      mountPrimitiveSubset(prims, undefined, g, [px, py, pz]);
      parentGroup.add(g);
      return g;
    };

    // --- VEGETATION (Tall Trees, Palms, Ferns, Shrooms) ---
    if (effectiveRigKind === 'vegetation') {
      const trunk = new THREE.Group();
      const trunkPrims = byPart.get('trunk') ?? [];
      if (trunkPrims.length > 0) mountPrimitiveSubset(trunkPrims, undefined, trunk, [0, 0, 0]);
      root.add(trunk);

      const canopy = createAnchoredBone('canopy', trunk, [0, 0, 0], 'bottomCenter');
      const fronds = createAnchoredBone('fronds', trunk, [0, 0, 0], 'bottomCenter');
      const b1 = createAnchoredBone('branch1', trunk, [0, 0, 0], 'bottomCenter');
      const b2 = createAnchoredBone('branch2', trunk, [0, 0, 0], 'bottomCenter');
      const b3 = createAnchoredBone('branch3', trunk, [0, 0, 0], 'bottomCenter');
      const branches = [b1, b2, b3].filter(Boolean) as THREE.Group[];

      // Mount any stray untagged parts onto trunk so nothing disappears
      byPart.forEach((prims, pn) => {
        if (!['trunk', 'canopy', 'fronds', 'branch1', 'branch2', 'branch3'].includes(pn)) {
          mountPrimitiveSubset(prims, undefined, canopy ?? trunk, [0, 0, 0]);
        }
      });

      const vegBones = { trunk, canopy, branches, fronds };
      return {
        id: bp.id,
        group: root,
        voxelCount: totalTris,
        bodyPivot: trunk,
        animate(anim, t) {
          animateVegetationRig(vegBones, anim, t);
          updateEmissiveTracks(emissiveTracks, t);
        },
        setFadeOpacity: applyFadeOpacity,
        dispose() {
          disposables.forEach((d) => d.dispose());
        },
      };
    }

    // --- INSECT HEXAPOD (6-Legged Beetle / Ant / Firefly-Scarab) ---
    if (effectiveRigKind === 'insect_hexapod') {
      const thoraxPrims = byPart.get('thorax') ?? byPart.get('body') ?? [];
      const tbb = estimatePrimitivesBounds(thoraxPrims, 1.0);
      const baseOrigin: [number, number, number] = tbb
        ? [0, (tbb.minY + tbb.maxY) * 0.5, (tbb.minZ + tbb.maxZ) * 0.5]
        : [0, 0.16, 0];
      const thorax = new THREE.Group();
      thorax.position.set(baseOrigin[0] * unit, baseOrigin[1] * unit, baseOrigin[2] * unit);
      if (thoraxPrims.length > 0) mountPrimitiveSubset(thoraxPrims, undefined, thorax, baseOrigin);
      root.add(thorax);

      const head = createAnchoredBone('head', thorax, baseOrigin, 'rearBottom');
      const abdomen = createAnchoredBone('abdomen', thorax, baseOrigin, 'frontCenter');
      const antennaL = createAnchoredBone('antennaL', head ?? thorax, baseOrigin, 'rearBottom');
      const antennaR = createAnchoredBone('antennaR', head ?? thorax, baseOrigin, 'rearBottom');
      // If antennae were attached to head, re-anchor relative to head's actual origin
      if (head && antennaL) {
        thorax.add(antennaL);
      }
      if (head && antennaR) {
        thorax.add(antennaR);
      }
      const legL1 = createAnchoredBone('legL1', thorax, baseOrigin, 'topInner');
      const legL2 = createAnchoredBone('legL2', thorax, baseOrigin, 'topInner');
      const legL3 = createAnchoredBone('legL3', thorax, baseOrigin, 'topInner');
      const legR1 = createAnchoredBone('legR1', thorax, baseOrigin, 'topInner');
      const legR2 = createAnchoredBone('legR2', thorax, baseOrigin, 'topInner');
      const legR3 = createAnchoredBone('legR3', thorax, baseOrigin, 'topInner');
      const leftWing = createAnchoredBone('leftWing', thorax, baseOrigin, 'innerLeft');
      const rightWing = createAnchoredBone('rightWing', thorax, baseOrigin, 'innerRight');

      const insectBones = {
        thorax,
        head,
        abdomen,
        antennaL,
        antennaR,
        legL1,
        legL2,
        legL3,
        legR1,
        legR2,
        legR3,
        leftWing,
        rightWing,
      };
      const baseY = baseOrigin[1] * unit;
      return {
        id: bp.id,
        group: root,
        voxelCount: totalTris,
        bodyPivot: thorax,
        animate(anim, t) {
          animateInsectHexapodSkeleton(insectBones, baseY, anim, t);
          updateEmissiveTracks(emissiveTracks, t);
        },
        setFadeOpacity: applyFadeOpacity,
        dispose() {
          disposables.forEach((d) => d.dispose());
        },
      };
    }

    // --- SERPENT (Snake, Cobra, Sandworm) ---
    if (effectiveRigKind === 'serpent') {
      const body = new THREE.Group();
      const bodyPrims = byPart.get('body') ?? [];
      if (bodyPrims.length > 0) mountPrimitiveSubset(bodyPrims, undefined, body, [0, 0, 0]);
      root.add(body);
      const head = createAnchoredBone('head', body, [0, 0, 0], 'rearBottom');
      const seg1 = createAnchoredBone('seg1', body, [0, 0, 0], 'frontCenter');
      const seg2 = createAnchoredBone('seg2', body, [0, 0, 0], 'frontCenter');
      const seg3 = createAnchoredBone('seg3', body, [0, 0, 0], 'frontCenter');
      const seg4 = createAnchoredBone('seg4', body, [0, 0, 0], 'frontCenter');
      const tail = createAnchoredBone('tail', body, [0, 0, 0], 'frontCenter');
      const serpentBones = { body, head, seg1, seg2, seg3, seg4, tail };
      return {
        id: bp.id,
        group: root,
        voxelCount: totalTris,
        bodyPivot: body,
        animate(anim, t) {
          animateSerpentSkeleton(serpentBones, 0, anim, t);
          updateEmissiveTracks(emissiveTracks, t);
        },
        setFadeOpacity: applyFadeOpacity,
        dispose() {
          disposables.forEach((d) => d.dispose());
        },
      };
    }

    // --- BIRDS (Flying Bird / Ground Bird) ---
    if (effectiveRigKind === 'bird_flying' || effectiveRigKind === 'bird_ground') {
      const bodyPrims = byPart.get('body') ?? byPart.get('torso') ?? [];
      const bbb = estimatePrimitivesBounds(bodyPrims, 1.0);
      const baseOrigin: [number, number, number] = bbb
        ? [0, (bbb.minY + bbb.maxY) * 0.5, (bbb.minZ + bbb.maxZ) * 0.5]
        : [0, 0.25, 0];
      const body = new THREE.Group();
      body.position.set(baseOrigin[0] * unit, baseOrigin[1] * unit, baseOrigin[2] * unit);
      if (bodyPrims.length > 0) mountPrimitiveSubset(bodyPrims, undefined, body, baseOrigin);
      root.add(body);

      const head = createAnchoredBone('head', body, baseOrigin, 'rearBottom');
      const tail = createAnchoredBone('tail', body, baseOrigin, 'frontCenter');
      const leftWing = createAnchoredBone('leftWing', body, baseOrigin, 'innerLeft');
      const rightWing = createAnchoredBone('rightWing', body, baseOrigin, 'innerRight');
      const leftLeg = createAnchoredBone('leftLeg', body, baseOrigin, 'topInner');
      const rightLeg = createAnchoredBone('rightLeg', body, baseOrigin, 'topInner');
      const birdBones = { body, head, tail, leftWing, rightWing, leftLeg, rightLeg };
      const baseY = baseOrigin[1] * unit;
      const isFlying = effectiveRigKind === 'bird_flying';

      return {
        id: bp.id,
        group: root,
        voxelCount: totalTris,
        bodyPivot: body,
        animate(anim, t) {
          if (isFlying) animateBirdFlyingSkeleton(birdBones, baseY, anim, t);
          else animateBirdGroundSkeleton(birdBones, baseY, anim, t);
          updateEmissiveTracks(emissiveTracks, t);
        },
        setFadeOpacity: applyFadeOpacity,
        dispose() {
          disposables.forEach((d) => d.dispose());
        },
      };
    }

    // --- QUADRUPED & REPTILE (Wolf, Cat, Buffalo, Cow, Lizard, Crocodile) ---
    const bodyPrims = byPart.get('body') ?? byPart.get('torso') ?? [];
    const bbb = estimatePrimitivesBounds(bodyPrims, 1.0);
    const baseOrigin: [number, number, number] = bbb
      ? [0, (bbb.minY + bbb.maxY) * 0.5, (bbb.minZ + bbb.maxZ) * 0.5]
      : [0, 0.25, 0];
    const body = new THREE.Group();
    body.position.set(baseOrigin[0] * unit, baseOrigin[1] * unit, baseOrigin[2] * unit);
    if (bodyPrims.length > 0) mountPrimitiveSubset(bodyPrims, undefined, body, baseOrigin);
    root.add(body);

    const head = createAnchoredBone('head', body, baseOrigin, 'rearBottom');
    const neck = createAnchoredBone('neck', body, baseOrigin, 'rearBottom');
    const tail = createAnchoredBone('tail', body, baseOrigin, 'frontCenter');
    const frontLeftLeg = createAnchoredBone('frontLeftLeg', body, baseOrigin, 'topInner');
    const frontRightLeg = createAnchoredBone('frontRightLeg', body, baseOrigin, 'topInner');
    const backLeftLeg = createAnchoredBone('backLeftLeg', body, baseOrigin, 'topInner');
    const backRightLeg = createAnchoredBone('backRightLeg', body, baseOrigin, 'topInner');
    const quadBones = {
      body,
      head,
      neck,
      tail,
      frontLeftLeg,
      frontRightLeg,
      backLeftLeg,
      backRightLeg,
    };
    const baseY = baseOrigin[1] * unit;
    const isReptile = effectiveRigKind === 'reptile';

    return {
      id: bp.id,
      group: root,
      voxelCount: totalTris,
      bodyPivot: body,
      animate(anim, t) {
        if (isReptile) animateReptileSkeleton(quadBones, baseY, anim, t);
        else animateQuadrupedSkeleton(quadBones, baseY, anim, t);
        updateEmissiveTracks(emissiveTracks, t);
      },
      setFadeOpacity: applyFadeOpacity,
      dispose() {
        disposables.forEach((d) => d.dispose());
      },
    };
  }

  // =========================================================================
  // 3. PROP / BUILDING / WEAPON / ITEM / ROCK (with optional rotor/turret & emissiveAnim!)
  // =========================================================================
  const inner = new THREE.Group();
  root.add(inner);

  const rotorPrims = bp.primitives.filter((p) => p.part === 'rotor' || p.part === 'turret');
  const mainPrims = bp.primitives.filter((p) => p.part !== 'rotor' && p.part !== 'turret');
  mountPrimitiveSubset(mainPrims, bp.voxels, inner, [0, 0, 0]);

  let rotorGroup: THREE.Group | null = null;
  if (rotorPrims.length > 0) {
    const rbb = estimatePrimitivesBounds(rotorPrims, 1.0);
    const pivot: [number, number, number] = rbb
      ? [(rbb.minX + rbb.maxX) * 0.5, rbb.minY, (rbb.minZ + rbb.maxZ) * 0.5]
      : [0, 1.0, 0];
    rotorGroup = new THREE.Group();
    rotorGroup.position.set(pivot[0] * unit, pivot[1] * unit, pivot[2] * unit);
    mountPrimitiveSubset(rotorPrims, undefined, rotorGroup, pivot);
    inner.add(rotorGroup);
  }

  const isEquipOrItem = bp.category === 'weapon' || bp.category === 'item';

  return {
    id: bp.id,
    group: root,
    voxelCount: totalTris,
    animate(anim, t) {
      if (rotorGroup && (anim === 'work' || anim === 'static' || anim === 'idle')) {
        rotorGroup.rotation.y = t * 1.4;
      }
      if (anim === 'idle' && isEquipOrItem) {
        inner.position.y = 0.08 + Math.sin(t * 2.4) * 0.045;
        root.rotation.z = Math.sin(t * 1.4) * 0.06;
      } else if (anim === 'hop') {
        inner.position.y = Math.abs(Math.sin(t * 7)) * 0.18;
      } else if (anim === 'walk') {
        inner.position.y = Math.abs(Math.sin(t * 8)) * 0.05;
        root.rotation.y = Math.sin(t * 8) * 0.08;
      } else if (anim === 'pulse') {
        mats.emissive.emissiveIntensity = 0.45 + Math.sin(t * 3.5) * 0.35;
      } else {
        inner.position.y = 0;
        root.rotation.z = 0;
      }
      updateEmissiveTracks(emissiveTracks, t);
    },
    setFadeOpacity: applyFadeOpacity,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export function ensureCustomBlueprintsLoaded(): void {
  if (initializedFromStorage) return;
  initializedFromStorage = true;
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      const res = validateAndNormalizeBlueprint(item);
      if (res.ok) {
        customBlueprintMap.set(res.blueprint.id, res.blueprint);
      }
    }
  } catch {
    // Ignore corrupted storage
  }
}

function persistCustomBlueprints(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(Array.from(customBlueprintMap.values()))
    );
  } catch {
    // Ignore quota errors
  }
}

export function getCustomBlueprint(id: string): CustomVoxelBlueprint | undefined {
  ensureCustomBlueprintsLoaded();
  return customBlueprintMap.get(id);
}

export function getAllCustomBlueprints(): CustomVoxelBlueprint[] {
  ensureCustomBlueprintsLoaded();
  return Array.from(customBlueprintMap.values());
}

export function registerCustomBlueprint(bp: CustomVoxelBlueprint): CustomVoxelBlueprint {
  ensureCustomBlueprintsLoaded();
  customBlueprintMap.set(bp.id, bp);
  persistCustomBlueprints();
  customRegistryListeners.forEach((fn) => fn());
  return bp;
}

export function removeCustomBlueprint(id: string): boolean {
  ensureCustomBlueprintsLoaded();
  const deleted = customBlueprintMap.delete(id);
  if (deleted) {
    persistCustomBlueprints();
    customRegistryListeners.forEach((fn) => fn());
  }
  return deleted;
}

export function subscribeCustomBlueprints(listener: () => void): () => void {
  customRegistryListeners.add(listener);
  return () => customRegistryListeners.delete(listener);
}
