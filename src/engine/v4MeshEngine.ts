import * as THREE from 'three';
import { applyV4NormalPostProcess } from './v4NormalPostProcess';
import {
  V4_RIG_TAXONOMY,
  computeV4PivotFromBounds,
  isCanonicalBoneName,
  resolveCanonicalBoneName,
} from './v4RigTaxonomy';

/**
 * ForgeCraft 3D — V4 Full Smooth 3D Mesh PBR + Gouraud Engine (`forge-mesh-v4`)
 *
 * Builds high-fidelity composite articulated 3D assets (characters, creatures,
 * flora, buildings, props, vehicles, weapons) from smooth procedural primitives
 * with:
 * - Smooth vertex normals & vertical vertex-color gradients
 * - Dual shading pipeline: Full PBR (`MeshStandardMaterial` / `MeshPhysicalMaterial`
 *   with calibrated roughness, metalness, clearcoat, procedural canvas micro-grain,
 *   and RoomEnvironment IBL) OR classic smooth Gouraud (`MeshLambertMaterial`)
 * - Articulated bone/joint hierarchy (`THREE.Group` per named part)
 * - Automatic bottom-center grounding (`min.y === 0`) so nothing ever floats
 * - Zero external texture/model 404 dependencies
 */

export type V4AssetCategory =
  | 'character'
  | 'creature'
  | 'flora'
  | 'building'
  | 'prop'
  | 'vehicle'
  | 'weapon';

export type V4RigKind =
  | 'biped'
  | 'quadruped'
  | 'bird_flying'
  | 'bird_ground'
  | 'reptile'
  | 'serpent'
  | 'insect_hexapod'
  | 'vehicle_wheeled'
  | 'vehicle_hover'
  | 'mech'
  | 'floating_orb'
  | 'vegetation'
  | 'prop_static';

export type V4ShadingMode = 'pbr' | 'gouraud';

export type V4SurfaceStyle = 'faceted' | 'smooth';

export type V4Handedness = 'right' | 'left';

/**
 * Per-asset mesh sculpting settings saved into the blueprint JSON header
 * (ported from the 3d_gen_v4 editor). No Gouraud AO — only polygon density
 * and normal blending.
 */
export interface V4MeshSettings {
  /** Low-poly density multiplier: 0.6 (Ultra Low) .. 1.5 (Smooth). */
  polyScale: number;
  /** Generic nearby-vertex normal-only blend radius in meters (0 = off, 0.005..0.35). Joint blend stays always active! */
  genericBlendRadius: number;
  /** Connected parent<->child joint normal blend radius in meters (0 = auto from asset height). */
  jointBlendRadius: number;
  /** Joint normal blend strength multiplier (0.5 .. 2.5). */
  jointBlendStrength: number;
}

export const DEFAULT_V4_MESH_SETTINGS: V4MeshSettings = {
  polyScale: 1.0,
  genericBlendRadius: 0.06,
  jointBlendRadius: 0.09,
  jointBlendStrength: 1.7,
};

export type V4EmissiveAnimMode = 'steady' | 'pulse' | 'blink' | 'flicker' | 'strobe' | 'wave';

export interface V4EmissiveAnim {
  mode: V4EmissiveAnimMode;
  freq: number;
  phase?: number;
  min?: number;
  max?: number;
}

export type V4PrimitiveKind =
  | 'lathe'
  | 'tube'
  | 'extrude'
  | 'capsule'
  | 'ellipsoid'
  | 'roundedBox'
  | 'beveledBox'
  | 'box'
  | 'taperedBox'
  | 'cylinder'
  | 'torus'
  | 'cone'
  | 'blade'
  | 'ribbon'
  | 'frond';

export interface V4LatheRing {
  y: number;
  rx: number;
  rz?: number;
  cx?: number;
  cz?: number;
  color?: string;
}

export interface V4TubePoint {
  x: number;
  y: number;
  z: number;
  r?: number;
  rx?: number;
  rz?: number;
  color?: string;
}

export interface V4MeshPart {
  id: string;
  label?: string;
  /** Articulated bone/joint bucket name (e.g. pelvis, torso, head, leftUpperArm, cape, wheelFL, canopy, body) */
  part: string;
  kind: V4PrimitiveKind;
  /** Local position offset in meters */
  pos?: [number, number, number];
  /** Local Euler rotation in radians */
  rot?: [number, number, number];
  /** Optional non-uniform scale */
  scale?: [number, number, number];

  // --- Material parameters (PBR + Gouraud) ---
  color: string;
  topColor?: string;
  botColor?: string;
  shading?: 'smooth' | 'flat';
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  sheen?: number;
  sheenColor?: string;
  emissive?: boolean;
  emissiveColor?: string;
  emissiveIntensity?: number;
  emissiveAnim?: V4EmissiveAnim;
  glass?: boolean;
  opacity?: number;
  flatShading?: boolean;

  // --- 3d_gen_v4 direct world coordinates (optional alternative to pos/rot) ---
  cx?: number;
  cy?: number;
  cz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  y0?: number;
  x0?: number;
  z0?: number;
  x1?: number;
  y1?: number;
  z1?: number;
  r?: number;
  rBot?: number;
  rTop?: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;

  // --- Primitive geometry parameters ---
  /** lathe */
  rings?: V4LatheRing[];
  radialSegments?: number;
  radialSegs?: number;
  heightRings?: number;
  /** tube */
  points?: V4TubePoint[];
  tubularSegments?: number;
  subdivisions?: number;
  /** extrude */
  shape?: [number, number][];
  contour?: [number, number][];
  axis?: 'x' | 'y' | 'z';
  depth?: number;
  bevel?: number;
  /** capsule */
  radius?: number;
  length?: number;
  /** ellipsoid */
  rx?: number;
  ry?: number;
  rz?: number;
  topTaper?: number;
  botTaper?: number;
  /** roundedBox / box */
  w?: number;
  h?: number;
  d?: number;
  /** taperedBox */
  wBot?: number;
  dBot?: number;
  wTop?: number;
  dTop?: number;
  /** torus */
  tubeRadius?: number;
  arc?: number;
  /** cone */
  radiusBot?: number;
  radiusTop?: number;
  height?: number;
  /** blade */
  bladeWidth?: number;
  bladeThickness?: number;
  bladeLength?: number;
  tipOffset?: number;
  /** ribbon (cloth/cape/banner/wing) */
  widthTop?: number;
  widthBot?: number;
  curve?: number;
  /** frond (foliage/fern/palm leaf) */
  dirX?: number;
  dirZ?: number;
  width?: number;
  arch?: number;
}

export interface V4BoneTrack {
  part: string;
  axis: 'rotX' | 'rotY' | 'rotZ' | 'posY' | 'posZ' | 'scaleY';
  amp: number;
  freq: number;
  phase?: number;
  offset?: number;
}

export interface V4CustomAnimationClip {
  id: string;
  name: string;
  loop?: boolean;
  tracks: V4BoneTrack[];
}

export interface AssetV4Blueprint {
  format: 'forge-mesh-v4';
  id: string;
  name: string;
  category: V4AssetCategory;
  rigKind: V4RigKind;
  shadingMode: V4ShadingMode;
  /** Low-poly faceted (crisp low-res planes, default) vs smooth interpolated shading. */
  surfaceStyle?: V4SurfaceStyle;
  /** Mesh sculpting settings (poly count slider + generic normal blend slider) saved in the JSON header. */
  meshSettings?: Partial<V4MeshSettings>;
  scaleMeters?: number;
  description?: string;
  genreTag?: string;
  /** Dominant hand for weapons and attack animations on biped/mech rigs (default: 'right'). */
  handedness?: V4Handedness;
  /** Optional SFX id in the active Audio Bank linked to this weapon asset. */
  linkedSfxId?: string;
  /** Optional combat weapon slot mapping when category === 'weapon'. */
  weaponCombatSlot?: 'melee' | 'ranged' | 'heavy' | 'throw';
  /** Optional projectile visual style when category === 'weapon'. */
  projectileStyle?: 'laser' | 'rocket' | 'rock' | 'grenade' | 'arrow' | 'magic' | 'bullet';
  /** Optional combat consumable effect when category === 'prop' represents food/potion/supply. */
  consumableEffect?: {
    healHp?: number;
    restoreEnergy?: number;
    bonusAp?: number;
    curesStun?: boolean;
    scalesWithMedical?: boolean;
  };
  createdAt?: number;
  parts: V4MeshPart[];
  animations?: V4CustomAnimationClip[];
}

export interface V4EmissiveTrackRuntime {
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | THREE.MeshLambertMaterial;
  anim: V4EmissiveAnim;
  baseIntensity: number;
}

export interface CompiledV4Asset {
  root: THREE.Group;
  motionRoot: THREE.Group;
  rigKind: V4RigKind;
  handedness: V4Handedness;
  weaponMount?: THREE.Group;
  partsByBone: Record<string, THREE.Group>;
  partMeshes: Map<string, THREE.Mesh>;
  emissiveTracks: V4EmissiveTrackRuntime[];
  boundingSize: THREE.Vector3;
  heightScale: number;
  triangleCount: number;
  shadingMode: V4ShadingMode;
  blueprint: AssetV4Blueprint;
}

// ---- Reusable temporary objects (zero GC in helpers) ----
const _cTmp = new THREE.Color();
const _cTop = new THREE.Color();
const _cMid = new THREE.Color();
const _cBot = new THREE.Color();
const _box3 = new THREE.Box3();
const _size3 = new THREE.Vector3();
const _center3 = new THREE.Vector3();

// ---- Software WebGL probe (cached once) ----
let _cachedSoftGl: boolean | null = null;
export function detectSoftwareWebGL(): boolean {
  if (_cachedSoftGl !== null) return _cachedSoftGl;
  if (typeof document === 'undefined') {
    _cachedSoftGl = false;
    return false;
  }
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) {
      _cachedSoftGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    _cachedSoftGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return _cachedSoftGl;
  } catch {
    _cachedSoftGl = false;
    return false;
  }
}

// ---- Procedural micro-grain roughness map (cached once, zero 404s) ----
let _cachedMicroBump: THREE.CanvasTexture | null = null;
function getProceduralMicroBump(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (_cachedMicroBump) return _cachedMicroBump;
  const size = 128;
  const cvs = document.createElement('canvas');
  cvs.width = size;
  cvs.height = size;
  const ctx = cvs.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  let seed = 918273;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n = 116 + ((seed >>> 24) & 31);
    img.data[i] = n;
    img.data[i + 1] = n;
    img.data[i + 2] = n;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cvs);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.NoColorSpace;
  _cachedMicroBump = tex;
  return tex;
}

function safeNum(v: unknown, fb: number, min = -50, max = 50): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fb;
  return Math.max(min, Math.min(max, n));
}

/** Scale a segment count by the poly density multiplier (polyScale) then clamp. */
function seg(base: number, polyScale: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(base * polyScale)));
}

function safeHex(v: unknown, fb = '#8a99ad'): string {
  if (typeof v !== 'string' || !v.trim()) return fb;
  try {
    _cTmp.set(v.trim());
    return '#' + _cTmp.getHexString();
  } catch {
    return fb;
  }
}

/** Apply smooth vertical vertex-color gradient across a BufferGeometry. */
function applyVerticalGradientColors(
  geo: THREE.BufferGeometry,
  midHex: string,
  topHex?: string,
  botHex?: string,
): void {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const minY = bb ? bb.min.y : -0.5;
  const maxY = bb ? bb.max.y : 0.5;
  const span = Math.max(0.0001, maxY - minY);

  _cMid.set(safeHex(midHex));
  if (topHex) {
    _cTop.set(safeHex(topHex, midHex));
  } else {
    _cTop.copy(_cMid).offsetHSL(0, 0, 0.08);
  }
  if (botHex) {
    _cBot.set(safeHex(botHex, midHex));
  } else {
    _cBot.copy(_cMid).offsetHSL(0, 0.02, -0.1);
  }

  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span));
    if (t < 0.5) {
      _cTmp.copy(_cBot).lerp(_cMid, t * 2);
    } else {
      _cTmp.copy(_cMid).lerp(_cTop, (t - 0.5) * 2);
    }
    colors[i * 3] = _cTmp.r;
    colors[i * 3 + 1] = _cTmp.g;
    colors[i * 3 + 2] = _cTmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/**
 * Guarantee outward counter-clockwise triangle winding for closed solid meshes.
 * Computes signed volume sum(v0 . (v1 x v2)); if negative (inside-out backface culling),
 * flips triangle indices and recomputes vertex normals so front faces always face outward.
 */
function ensureOutwardWinding(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position');
  if (!pos || pos.count < 3) return;
  const idx = geo.getIndex();
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
  if (triCount < 4) return;

  let signedVol6 = 0;
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    const x0 = pos.getX(i0), y0 = pos.getY(i0), z0 = pos.getZ(i0);
    const x1 = pos.getX(i1), y1 = pos.getY(i1), z1 = pos.getZ(i1);
    const x2 = pos.getX(i2), y2 = pos.getY(i2), z2 = pos.getZ(i2);
    signedVol6 +=
      x0 * (y1 * z2 - z1 * y2) +
      y0 * (z1 * x2 - x1 * z2) +
      z0 * (x1 * y2 - y1 * x2);
  }

  if (signedVol6 < -1e-6) {
    if (idx) {
      const arr = idx.array as Uint16Array | Uint32Array;
      for (let t = 0; t < triCount; t++) {
        const tmp = arr[t * 3 + 1];
        arr[t * 3 + 1] = arr[t * 3 + 2];
        arr[t * 3 + 2] = tmp;
      }
      idx.needsUpdate = true;
    } else {
      const attrs = Object.values(geo.attributes);
      for (const attr of attrs) {
        const itemSize = attr.itemSize;
        const arr = attr.array as Float32Array;
        for (let t = 0; t < triCount; t++) {
          const o1 = (t * 3 + 1) * itemSize;
          const o2 = (t * 3 + 2) * itemSize;
          for (let k = 0; k < itemSize; k++) {
            const tmp = arr[o1 + k];
            arr[o1 + k] = arr[o2 + k];
            arr[o2 + k] = tmp;
          }
        }
        attr.needsUpdate = true;
      }
    }
    geo.computeVertexNormals();
  }
}

/** Build crisp low-poly revolved profile geometry supporting elliptical rings & per-ring color. */
function buildLatheGeo(spec: V4MeshPart, polyScale = 1): THREE.BufferGeometry {
  const srcRings = Array.isArray(spec.rings) && spec.rings.length >= 2
    ? spec.rings
    : [
        { y: 0, rx: 0.25 },
        { y: 0.4, rx: 0.35 },
        { y: 0.8, rx: 0.2 },
      ];
  // Ensure rings always progress bottom-to-top (+Y) so lathe normals face outward, never inside-out.
  const firstY = safeNum(srcRings[0].y, 0);
  const lastY = safeNum(srcRings[srcRings.length - 1].y, 1);
  const rawRings = firstY > lastY ? [...srcRings].reverse() : srcRings;
  const segs = seg(safeNum(spec.radialSegments ?? spec.radialSegs, 8, 6, 12), polyScale, 5, 20);
  const ringCount = rawRings.length;

  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < ringCount; r++) {
    const ring = rawRings[r];
    const y = safeNum(ring.y, r * 0.2);
    const rx = Math.max(0.004, safeNum(ring.rx, 0.2, 0.004, 15));
    const rz = Math.max(0.004, safeNum(ring.rz ?? ring.rx, rx, 0.004, 15));
    const cx = safeNum(ring.cx, 0);
    const cz = safeNum(ring.cz, 0);
    _cTmp.set(safeHex(ring.color ?? spec.color));
    const vCoord = ringCount > 1 ? r / (ringCount - 1) : 0;

    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const theta = u * Math.PI * 2;
      const x = cx + Math.cos(theta) * rx;
      const z = cz + Math.sin(theta) * rz;
      positions.push(x, y, z);
      colors.push(_cTmp.r, _cTmp.g, _cTmp.b);
      uvs.push(u, vCoord);
    }
  }

  const stride = segs + 1;
  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // Cap bottom & top if open
  const first = rawRings[0];
  if (safeNum(first.rx, 0.2) > 0.01) {
    const centerIdx = positions.length / 3;
    const cy = safeNum(first.y, 0);
    positions.push(safeNum(first.cx, 0), cy, safeNum(first.cz, 0));
    _cTmp.set(safeHex(first.color ?? spec.botColor ?? spec.color));
    colors.push(_cTmp.r, _cTmp.g, _cTmp.b);
    uvs.push(0.5, 0);
    for (let s = 0; s < segs; s++) {
      indices.push(centerIdx, s, s + 1);
    }
  }
  const last = rawRings[ringCount - 1];
  if (safeNum(last.rx, 0.2) > 0.01) {
    const centerIdx = positions.length / 3;
    const cy = safeNum(last.y, 0.5);
    positions.push(safeNum(last.cx, 0), cy, safeNum(last.cz, 0));
    _cTmp.set(safeHex(last.color ?? spec.topColor ?? spec.color));
    colors.push(_cTmp.r, _cTmp.g, _cTmp.b);
    uvs.push(0.5, 1);
    const base = (ringCount - 1) * stride;
    for (let s = 0; s < segs; s++) {
      indices.push(centerIdx, base + s + 1, base + s);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  ensureOutwardWinding(geo);
  return geo;
}

/** Build smooth variable-radius spline tube (organic limbs, horns, tails, pipes). */
function buildTubeGeo(spec: V4MeshPart, polyScale = 1): THREE.BufferGeometry {
  const pts = Array.isArray(spec.points) && spec.points.length >= 2
    ? spec.points
    : [
        { x: 0, y: 0, z: 0, r: 0.12 },
        { x: 0, y: 0.5, z: 0.1, r: 0.08 },
      ];

  const vecs = pts.map((p) => new THREE.Vector3(safeNum(p.x, 0), safeNum(p.y, 0), safeNum(p.z, 0)));
  const curve = new THREE.CatmullRomCurve3(vecs);
  const tSegs = seg(safeNum(spec.tubularSegments, Math.max(5, (pts.length - 1) * 2), 4, 14), polyScale, 4, 24);
  const rSegs = seg(safeNum(spec.radialSegments ?? spec.radialSegs, 7, 5, 10), polyScale, 5, 18);

  const frames = curve.computeFrenetFrames(tSegs, false);
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const getRadiusAt = (t: number): [number, number, THREE.Color] => {
    const fIdx = t * (pts.length - 1);
    const i0 = Math.min(pts.length - 1, Math.floor(fIdx));
    const i1 = Math.min(pts.length - 1, i0 + 1);
    const alpha = fIdx - i0;
    const p0 = pts[i0];
    const p1 = pts[i1];
    const rx0 = Math.max(0.005, safeNum(p0.rx ?? p0.r, 0.1, 0.005, 10));
    const rz0 = Math.max(0.005, safeNum(p0.rz ?? p0.r ?? p0.rx, rx0, 0.005, 10));
    const rx1 = Math.max(0.005, safeNum(p1.rx ?? p1.r, 0.1, 0.005, 10));
    const rz1 = Math.max(0.005, safeNum(p1.rz ?? p1.r ?? p1.rx, rx1, 0.005, 10));
    const c0 = new THREE.Color(safeHex(p0.color ?? spec.color));
    const c1 = new THREE.Color(safeHex(p1.color ?? spec.color));
    c0.lerp(c1, alpha);
    return [rx0 + (rx1 - rx0) * alpha, rz0 + (rz1 - rz0) * alpha, c0];
  };

  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= tSegs; i++) {
    const t = i / tSegs;
    curve.getPointAt(t, p);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const [rx, rz, col] = getRadiusAt(t);

    for (let j = 0; j <= rSegs; j++) {
      const u = j / rSegs;
      const theta = u * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      v.copy(p)
        .addScaledVector(N, cos * rx)
        .addScaledVector(B, sin * rz);
      positions.push(v.x, v.y, v.z);
      colors.push(col.r, col.g, col.b);
      uvs.push(u, t);
    }
  }

  // Right-handed Frenet frame: T x N = B => B x T = +N (outward normal).
  // Edge (d - a) = +B, edge (b - a) = +T -> triangle (a, d, b) & (b, d, c) face OUTWARD.
  const stride = rSegs + 1;
  for (let i = 0; i < tSegs; i++) {
    for (let j = 0; j < rSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + j + 1;
      const d = i * stride + j + 1;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  // End caps (start cap faces -T, end cap faces +T)
  const startCenter = positions.length / 3;
  curve.getPointAt(0, p);
  const [, , cStart] = getRadiusAt(0);
  positions.push(p.x, p.y, p.z);
  colors.push(cStart.r, cStart.g, cStart.b);
  uvs.push(0.5, 0);
  for (let j = 0; j < rSegs; j++) indices.push(startCenter, j + 1, j);

  const endCenter = positions.length / 3;
  curve.getPointAt(1, p);
  const [, , cEnd] = getRadiusAt(1);
  positions.push(p.x, p.y, p.z);
  colors.push(cEnd.r, cEnd.g, cEnd.b);
  uvs.push(0.5, 1);
  const endBase = tSegs * stride;
  for (let j = 0; j < rSegs; j++) indices.push(endCenter, endBase + j, endBase + j + 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  ensureOutwardWinding(geo);
  return geo;
}

/** Build beveled extruded polygon (armor plates, shields, wings, roofs, hulls). */
function buildExtrudeGeo(spec: V4MeshPart, polyScale = 1): THREE.BufferGeometry {
  const rawPts = Array.isArray(spec.shape) && spec.shape.length >= 3
    ? spec.shape
    : [
        [-0.3, 0],
        [0.3, 0],
        [0.2, 0.6],
        [-0.2, 0.6],
      ];
  const shape = new THREE.Shape();
  shape.moveTo(safeNum(rawPts[0][0], 0), safeNum(rawPts[0][1], 0));
  for (let i = 1; i < rawPts.length; i++) {
    shape.lineTo(safeNum(rawPts[i][0], 0), safeNum(rawPts[i][1], 0));
  }
  shape.closePath();

  const depth = Math.max(0.01, safeNum(spec.depth, 0.14, 0.01, 20));
  const bevel = Math.max(0, Math.min(depth * 0.4, safeNum(spec.bevel, 0.02, 0, 1)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0.002,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: seg(4, polyScale, 2, 8),
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  ensureOutwardWinding(geo);
  applyVerticalGradientColors(geo, spec.color, spec.topColor, spec.botColor);
  return geo;
}

/** Build crisp chamfered low-poly box via extruded rounded rectangle. */
function buildRoundedBoxGeo(spec: V4MeshPart, polyScale = 1): THREE.BufferGeometry {
  const w = Math.max(0.02, safeNum(spec.w, 0.5, 0.02, 25));
  const h = Math.max(0.02, safeNum(spec.h, 0.5, 0.02, 25));
  const d = Math.max(0.02, safeNum(spec.d, 0.5, 0.02, 25));
  const r = Math.min(w * 0.22, h * 0.22, d * 0.22, Math.max(0.008, safeNum(spec.bevel, Math.min(w, h, d) * 0.09, 0.004, 1)));
  const hw = w * 0.5 - r;
  const hh = h * 0.5 - r;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -h * 0.5);
  shape.lineTo(hw, -h * 0.5);
  shape.quadraticCurveTo(w * 0.5, -h * 0.5, w * 0.5, -hh);
  shape.lineTo(w * 0.5, hh);
  shape.quadraticCurveTo(w * 0.5, h * 0.5, hw, h * 0.5);
  shape.lineTo(-hw, h * 0.5);
  shape.quadraticCurveTo(-w * 0.5, h * 0.5, -w * 0.5, hh);
  shape.lineTo(-w * 0.5, -hh);
  shape.quadraticCurveTo(-w * 0.5, -h * 0.5, -hw, -h * 0.5);

  const innerD = Math.max(0.005, d - r * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerD,
    bevelEnabled: true,
    bevelThickness: r,
    bevelSize: r,
    bevelSegments: 1,
    curveSegments: Math.max(1, Math.round(2 * polyScale)),
  });
  geo.translate(0, 0, -innerD * 0.5);
  geo.computeVertexNormals();
  ensureOutwardWinding(geo);
  applyVerticalGradientColors(geo, spec.color, spec.topColor, spec.botColor);
  return geo;
}

/** Build tapered trapezoidal low-poly box (skirts, roofs, boots, towers). */
function buildTaperedBoxGeo(spec: V4MeshPart, polyScale = 1): THREE.BufferGeometry {
  const wBot = Math.max(0.02, safeNum(spec.wBot ?? spec.w, 0.5, 0.02, 25));
  const dBot = Math.max(0.02, safeNum(spec.dBot ?? spec.d, 0.5, 0.02, 25));
  const wTop = Math.max(0.01, safeNum(spec.wTop, wBot * 0.72, 0.01, 25));
  const dTop = Math.max(0.01, safeNum(spec.dTop, dBot * 0.72, 0.01, 25));
  const h = Math.max(0.02, safeNum(spec.h ?? spec.height, 0.6, 0.02, 25));

  const geo = new THREE.BoxGeometry(1, h, 1, 1, seg(2, polyScale, 1, 6), 1);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = (y + h * 0.5) / h;
    const sx = wBot + (wTop - wBot) * t;
    const sz = dBot + (dTop - dBot) * t;
    pos.setX(i, pos.getX(i) * sx);
    pos.setZ(i, pos.getZ(i) * sz);
  }
  geo.computeVertexNormals();
  ensureOutwardWinding(geo);
  applyVerticalGradientColors(geo, spec.color, spec.topColor, spec.botColor);
  return geo;
}

/** Build crisp low-poly sculpted ellipsoid with optional vertical taper. */
function buildEllipsoidGeo(spec: V4MeshPart, polyScale = 1): THREE.BufferGeometry {
  const rx = Math.max(0.01, safeNum(spec.rx ?? spec.radius, 0.25, 0.01, 20));
  const ry = Math.max(0.01, safeNum(spec.ry ?? spec.radius, 0.25, 0.01, 20));
  const rz = Math.max(0.01, safeNum(spec.rz ?? spec.radius, 0.25, 0.01, 20));
  const segs = seg(safeNum(spec.radialSegments ?? spec.radialSegs, 8, 6, 12), polyScale, 6, 20);
  const vSegs = Math.max(4, Math.min(10, Math.round(segs * 0.72)));
  const topTaper = safeNum(spec.topTaper, 1, 0.2, 2);
  const botTaper = safeNum(spec.botTaper, 1, 0.2, 2);

  const geo = new THREE.SphereGeometry(1, segs, vSegs);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const ny = pos.getY(i);
    const t = (ny + 1) * 0.5;
    const taper = botTaper + (topTaper - botTaper) * t;
    pos.setXYZ(i, pos.getX(i) * rx * taper, ny * ry, pos.getZ(i) * rz * taper);
  }
  geo.computeVertexNormals();
  ensureOutwardWinding(geo);
  applyVerticalGradientColors(geo, spec.color, spec.topColor, spec.botColor);
  return geo;
}

/** Build sculpted tapered double-edge blade/fin. */
function buildBladeGeo(spec: V4MeshPart): THREE.BufferGeometry {
  const len = Math.max(0.08, safeNum(spec.bladeLength ?? spec.length, 0.9, 0.08, 12));
  const wid = Math.max(0.02, safeNum(spec.bladeWidth ?? spec.w, 0.14, 0.02, 6));
  const thk = Math.max(0.008, safeNum(spec.bladeThickness ?? spec.d, 0.035, 0.008, 2));
  const tipOff = safeNum(spec.tipOffset, 0, -2, 2);

  // Diamond cross-section swept to sharp point
  const hw = wid * 0.5;
  const ht = thk * 0.5;
  const midY = len * 0.72;
  const positions = new Float32Array([
    // base ring (0..3)
    0, 0, ht,
    hw, 0, 0,
    0, 0, -ht,
    -hw, 0, 0,
    // mid ring (4..7)
    0, midY, ht * 0.72,
    hw * 0.78, midY, 0,
    0, midY, -ht * 0.72,
    -hw * 0.78, midY, 0,
    // tip (8)
    tipOff, len, 0,
  ]);
  const indices = [
    // lower shaft
    0, 1, 5, 0, 5, 4,
    1, 2, 6, 1, 6, 5,
    2, 3, 7, 2, 7, 6,
    3, 0, 4, 3, 4, 7,
    // upper tip
    4, 5, 8,
    5, 6, 8,
    6, 7, 8,
    7, 4, 8,
    // base cap
    0, 2, 1, 0, 3, 2,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  applyVerticalGradientColors(geo, spec.color, spec.topColor, spec.botColor);
  return geo;
}

/** Build curved cloth/cape/banner/wing membrane ribbon. */
function buildRibbonGeo(spec: V4MeshPart, polyScale = 1): THREE.BufferGeometry {
  const wTop = Math.max(0.04, safeNum(spec.widthTop ?? spec.w, 0.44, 0.04, 10));
  const wBot = Math.max(0.04, safeNum(spec.widthBot, wTop * 1.45, 0.04, 12));
  const len = Math.max(0.08, safeNum(spec.length ?? spec.h, 0.95, 0.08, 12));
  const curveAmt = safeNum(spec.curve, 0.18, -2, 2);

  const segX = seg(6, polyScale, 4, 14);
  const segY = seg(10, polyScale, 6, 22);
  const geo = new THREE.PlaneGeometry(1, len, segX, segY);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i); // -0.5 .. 0.5
    const yRaw = pos.getY(i); // -len/2 .. +len/2
    const t = (len * 0.5 - yRaw) / len; // 0 at top, 1 at bottom
    const w = wTop + (wBot - wTop) * t;
    const x = ux * w;
    const y = -t * len;
    const z = -Math.sin(t * Math.PI * 0.65) * curveAmt - Math.cos(ux * Math.PI) * 0.04 * t;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  applyVerticalGradientColors(geo, spec.color, spec.topColor, spec.botColor);
  return geo;
}

/** Build point-to-point oriented cylinder or tapered limb segment (from 3d_gen_v4). */
function buildOrientedCylinderGeo(spec: V4MeshPart, isCone: boolean, polyScale = 1): THREE.BufferGeometry {
  const hasEndpoints =
    spec.x0 !== undefined || spec.y0 !== undefined || spec.z0 !== undefined ||
    spec.x1 !== undefined || spec.y1 !== undefined || spec.z1 !== undefined;

  const segs = seg(safeNum(spec.radialSegments ?? spec.radialSegs, 8, 6, 12), polyScale, 5, 20);
  if (!hasEndpoints) {
    const rBot = Math.max(0.006, safeNum(spec.radiusBot ?? spec.rBot ?? spec.r ?? spec.radius, 0.22, 0.006, 15));
    const rTop = isCone
      ? Math.max(0, safeNum(spec.radiusTop ?? spec.rTop, 0.008, 0, 15))
      : Math.max(0.006, safeNum(spec.radiusTop ?? spec.rTop, rBot, 0.006, 15));
    const h = Math.max(0.04, safeNum(spec.height ?? spec.h ?? spec.length, 0.65, 0.04, 25));
    const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs, 1);
    applyVerticalGradientColors(geo, spec.color, spec.topColor, spec.botColor);
    return geo;
  }

  const p0 = new THREE.Vector3(safeNum(spec.x0, 0), safeNum(spec.y0, 0), safeNum(spec.z0, 0));
  const p1 = new THREE.Vector3(safeNum(spec.x1, 0), safeNum(spec.y1, 0.4), safeNum(spec.z1, 0));
  const dir = p1.clone().sub(p0);
  const len = Math.max(0.01, dir.length());
  const rBot = Math.max(0.005, safeNum(spec.rBot ?? spec.radiusBot ?? spec.r ?? spec.radius, 0.08, 0.005, 15));
  const rTop = isCone
    ? 0.003
    : Math.max(0.005, safeNum(spec.rTop ?? spec.radiusTop, rBot, 0.005, 15));

  const geo = new THREE.CylinderGeometry(rTop, rBot, len, segs, 1);
  const mid = p0.clone().add(p1).multiplyScalar(0.5);
  const dirNorm = dir.normalize();
  const quat = new THREE.Quaternion();
  if (dirNorm.y < -0.9999) {
    quat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  } else {
    quat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirNorm);
  }
  const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(mat);
  geo.computeVertexNormals();
  applyVerticalGradientColors(geo, spec.color, spec.topColor, spec.botColor);
  return geo;
}

/** Build curved botanical frond / palm / fern leaf (from 3d_gen_v4). */
function buildFrondGeo(spec: V4MeshPart, polyScale = 1): THREE.BufferGeometry {
  const x0 = safeNum(spec.x0, 0);
  const y0 = safeNum(spec.y0, 0);
  const z0 = safeNum(spec.z0, 0);
  const dirX = safeNum(spec.dirX, 0);
  const dirZ = safeNum(spec.dirZ, 1);
  const len = Math.max(0.08, safeNum(spec.length, 0.8, 0.08, 12));
  const wid = Math.max(0.03, safeNum(spec.width ?? spec.w, 0.28, 0.03, 6));
  const arch = safeNum(spec.arch, 0.25, -3, 3);

  const dLen = Math.hypot(dirX, dirZ) || 1;
  const fx = dirX / dLen;
  const fz = dirZ / dLen;
  const rx = -fz;
  const rz = fx;

  const segs = seg(7, polyScale, 4, 14);
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const widthFactor = Math.sin(t * Math.PI) * (1 - t * 0.2);
    const hw = wid * 0.5 * Math.max(0.04, widthFactor);
    const cy = y0 + Math.sin(t * Math.PI * 0.78) * arch - t * t * arch * 0.45;
    const cx = x0 + fx * t * len;
    const cz = z0 + fz * t * len;
    positions.push(cx - rx * hw, cy, cz - rz * hw);
    positions.push(cx, cy + hw * 0.14, cz);
    positions.push(cx + rx * hw, cy, cz + rz * hw);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 3;
    const b = (i + 1) * 3;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
    indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  applyVerticalGradientColors(geo, spec.color, spec.topColor, spec.botColor);
  return geo;
}

function buildPartGeometry(spec: V4MeshPart, polyScale = 1): THREE.BufferGeometry {
  switch (spec.kind) {
    case 'lathe':
      return buildLatheGeo(spec, polyScale);
    case 'tube':
      return buildTubeGeo(spec, polyScale);
    case 'extrude': {
      const normalizedSpec = !spec.shape && spec.contour ? { ...spec, shape: spec.contour } : spec;
      const geo = buildExtrudeGeo(normalizedSpec, polyScale);
      if (spec.axis === 'x') geo.rotateY(Math.PI * 0.5);
      else if (spec.axis === 'y') geo.rotateX(-Math.PI * 0.5);
      return geo;
    }
    case 'capsule': {
      const r = Math.max(0.015, safeNum(spec.radius ?? spec.r, 0.12, 0.015, 10));
      const len = Math.max(0.02, safeNum(spec.length ?? spec.h, 0.35, 0.02, 20));
      const geo = new THREE.CapsuleGeometry(r, len, seg(3, polyScale, 2, 6), seg(8, polyScale, 6, 18));
      applyVerticalGradientColors(geo, spec.color, spec.topColor, spec.botColor);
      return geo;
    }
    case 'ellipsoid':
      return buildEllipsoidGeo(spec);
    case 'roundedBox':
    case 'beveledBox': {
      const boxSpec = {
        ...spec,
        w: spec.w ?? spec.sx,
        h: spec.h ?? spec.sy,
        d: spec.d ?? spec.sz,
      };
      return buildRoundedBoxGeo(boxSpec, polyScale);
    }
    case 'box': {
      const w = Math.max(0.015, safeNum(spec.sx ?? spec.w, 0.4, 0.015, 25));
      const h = Math.max(0.015, safeNum(spec.sy ?? spec.h, 0.4, 0.015, 25));
      const d = Math.max(0.015, safeNum(spec.sz ?? spec.d, 0.4, 0.015, 25));
      const geo = new THREE.BoxGeometry(w, h, d, 1, 1, 1);
      applyVerticalGradientColors(geo, spec.color, spec.topColor, spec.botColor);
      return geo;
    }
    case 'taperedBox':
      return buildTaperedBoxGeo(spec, polyScale);
    case 'cylinder':
      return buildOrientedCylinderGeo(spec, false, polyScale);
    case 'torus': {
      const r = Math.max(0.02, safeNum(spec.radius ?? spec.r, 0.26, 0.02, 15));
      const tube = Math.max(0.008, safeNum(spec.tubeRadius, 0.06, 0.008, 5));
      const arc = safeNum(spec.arc, Math.PI * 2, 0.2, Math.PI * 2);
      const geo = new THREE.TorusGeometry(r, tube, seg(6, polyScale, 4, 14), seg(12, polyScale, 8, 28), arc);
      applyVerticalGradientColors(geo, spec.color, spec.topColor, spec.botColor);
      return geo;
    }
    case 'cone':
      return buildOrientedCylinderGeo(spec, true, polyScale);
    case 'blade':
      return buildBladeGeo(spec);
    case 'ribbon':
      return buildRibbonGeo(spec, polyScale);
    case 'frond':
      return buildFrondGeo(spec, polyScale);
    default:
      return buildEllipsoidGeo(spec, polyScale);
  }
}

function resolvePartFlatShading(spec: V4MeshPart, surfaceStyle: V4SurfaceStyle = 'faceted'): boolean {
  if (spec.glass) return false;
  if (surfaceStyle === 'faceted') return true;
  if (spec.flatShading !== undefined) return Boolean(spec.flatShading);
  if (spec.shading === 'flat') return true;
  if (spec.shading === 'smooth') return false;
  return spec.kind === 'box';
}

function buildPartMaterial(
  spec: V4MeshPart,
  shadingMode: V4ShadingMode,
  isSoftwareGl: boolean,
  surfaceStyle: V4SurfaceStyle = 'faceted',
): THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | THREE.MeshLambertMaterial {
  const isGlass = Boolean(spec.glass);
  const isEmissive = Boolean(spec.emissive);
  const isRibbon = spec.kind === 'ribbon' || spec.kind === 'frond';
  const flatShading = resolvePartFlatShading(spec, surfaceStyle);
  const side = isRibbon || isGlass ? THREE.DoubleSide : THREE.FrontSide;
  const emissiveColor = isEmissive
    ? new THREE.Color(safeHex(spec.emissiveColor ?? spec.color))
    : new THREE.Color(0x000000);
  const emissiveIntensity = isEmissive ? safeNum(spec.emissiveIntensity, 1.35, 0.1, 4.0) : 0;

  if (shadingMode === 'gouraud') {
    return new THREE.MeshLambertMaterial({
      vertexColors: true,
      emissive: emissiveColor,
      emissiveIntensity,
      transparent: isGlass || (spec.opacity !== undefined && spec.opacity < 0.99),
      opacity: isGlass ? safeNum(spec.opacity, 0.42, 0.1, 0.95) : safeNum(spec.opacity, 1, 0.05, 1),
      depthWrite: !isGlass,
      side,
      flatShading,
    });
  }

  // Stylized Matte Low-Poly PBR:
  // Non-metals stay cleanly matte/tactile (never wet glossy plastic!), while true metals/gold
  // get restrained satin specular highlights and subtle IBL reflection.
  const rawMetalness = safeNum(spec.metalness, isRibbon ? 0.0 : 0.06, 0, 0.95);
  const isTrueMetal = !isGlass && rawMetalness >= 0.55;
  const metalness = isGlass ? 0.04 : isTrueMetal ? Math.min(rawMetalness, 0.78) : Math.min(rawMetalness, 0.22);
  const rawRoughness = safeNum(spec.roughness, isGlass ? 0.1 : isRibbon ? 0.86 : 0.78, 0.06, 0.98);
  const roughness = isGlass
    ? rawRoughness
    : isTrueMetal
      ? Math.max(0.32, rawRoughness)
      : Math.max(0.66, rawRoughness);
  const clearcoat = isGlass
    ? safeNum(spec.clearcoat, 0.85, 0, 1)
    : isTrueMetal
      ? Math.min(0.25, safeNum(spec.clearcoat, 0, 0, 1))
      : 0;
  const sheen = safeNum(spec.sheen, isRibbon ? 0.3 : 0, 0, 1);
  const microBump = !isGlass && !isEmissive && roughness > 0.35 && surfaceStyle === 'smooth'
    ? getProceduralMicroBump()
    : null;
  const envMapIntensity = isGlass ? 1.05 : isTrueMetal ? 0.68 : 0.26;

  if (isGlass || clearcoat > 0.12 || sheen > 0.2) {
    return new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness,
      metalness,
      clearcoat,
      clearcoatRoughness: 0.28,
      sheen,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color(safeHex(spec.sheenColor ?? spec.topColor ?? spec.color)),
      transmission: isGlass && !isSoftwareGl ? 0.68 : 0,
      ior: isGlass ? 1.5 : 1.45,
      thickness: isGlass ? 0.35 : 0,
      envMapIntensity,
      ...(microBump ? { bumpMap: microBump, bumpScale: microBump ? 0.005 : 0 } : {}),
      transparent: isGlass || (spec.opacity !== undefined && spec.opacity < 0.99),
      opacity: isGlass ? (isSoftwareGl ? 0.42 : safeNum(spec.opacity, 0.82, 0.15, 0.98)) : safeNum(spec.opacity, 1, 0.05, 1),
      depthWrite: !isGlass,
      emissive: emissiveColor,
      emissiveIntensity,
      side,
      flatShading,
    });
  }

  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness,
    metalness,
    envMapIntensity,
    ...(microBump ? { bumpMap: microBump, bumpScale: microBump ? 0.006 : 0 } : {}),
    emissive: emissiveColor,
    emissiveIntensity,
    transparent: spec.opacity !== undefined && spec.opacity < 0.99,
    opacity: safeNum(spec.opacity, 1, 0.05, 1),
    side,
    flatShading,
  });
}

/**
 * Compile an AssetV4Blueprint into a true parent->child articulated, bottom-grounded
 * THREE.Group ready for Stylized Low-Poly PBR / Gouraud Studio Preview & 3D World Engine.
 */
export function compileV4Blueprint(
  blueprint: AssetV4Blueprint,
  options?: { overrideShading?: V4ShadingMode; overrideSurfaceStyle?: V4SurfaceStyle; isSoftwareGl?: boolean },
): CompiledV4Asset {
  const shadingMode = options?.overrideShading ?? blueprint.shadingMode ?? 'pbr';
  const surfaceStyle: V4SurfaceStyle = options?.overrideSurfaceStyle ?? blueprint.surfaceStyle ?? 'faceted';
  const isSoftwareGl = options?.isSoftwareGl ?? detectSoftwareWebGL();
  const meshSettings: V4MeshSettings = { ...DEFAULT_V4_MESH_SETTINGS, ...(blueprint.meshSettings ?? {}) };
  const polyScale = THREE.MathUtils.clamp(meshSettings.polyScale, 0.6, 1.5);
  const genericBlendRadius = Math.max(0, Math.min(0.35, meshSettings.genericBlendRadius));
  const userJointBlendRadius = Math.max(0, Math.min(0.35, meshSettings.jointBlendRadius));
  const jointBlendStrength = Math.max(0.5, Math.min(2.5, meshSettings.jointBlendStrength));
  const taxonomy = V4_RIG_TAXONOMY[blueprint.rigKind] ?? V4_RIG_TAXONOMY.prop_static;
  const specByName = new Map(taxonomy.parts.map((s) => [s.part, s]));

  const root = new THREE.Group();
  root.name = `v4_${blueprint.id}`;
  const contentRoot = new THREE.Group();
  contentRoot.name = 'v4_content';
  root.add(contentRoot);

  const motionRoot = new THREE.Group();
  motionRoot.name = 'v4_motion_root';
  contentRoot.add(motionRoot);

  const partsByBone: Record<string, THREE.Group> = {};
  const partMeshes = new Map<string, THREE.Mesh>();
  const emissiveTracks: V4EmissiveTrackRuntime[] = [];
  let triangleCount = 0;

  interface StagedPart {
    idx: number;
    spec: V4MeshPart;
    geo: THREE.BufferGeometry;
    boneName: string;
    baseColor: THREE.Color;
    isFlat: boolean;
    isEmissive: boolean;
  }

  const staged: StagedPart[] = [];
  const partBoxes = new Map<string, THREE.Box3>();
  const overallBox = new THREE.Box3();
  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();

  // 1. Build world-space geometries (baking local pos/rot/scale) so joint pivots &
  //    spatial-hash normal blending operate in exact world meters.
  for (let idx = 0; idx < blueprint.parts.length; idx++) {
    const spec = blueprint.parts[idx];
    const geo = buildPartGeometry(spec, polyScale);

    const px = spec.pos ? safeNum(spec.pos[0], 0) : safeNum(spec.cx, 0);
    let py = spec.pos ? safeNum(spec.pos[1], 0) : safeNum(spec.cy, 0);
    if (!spec.pos && spec.cy === undefined && spec.kind === 'taperedBox' && spec.y0 !== undefined) {
      const th = Math.max(0.02, safeNum(spec.h ?? spec.height, 0.6, 0.02, 25));
      py = safeNum(spec.y0, 0) + th * 0.5;
    }
    const pz = spec.pos ? safeNum(spec.pos[2], 0) : safeNum(spec.cz, 0);

    const rx = spec.rot ? safeNum(spec.rot[0], 0) : safeNum(spec.rotX, 0);
    const ry = spec.rot ? safeNum(spec.rot[1], 0) : safeNum(spec.rotY, 0);
    const rz = spec.rot ? safeNum(spec.rot[2], 0) : safeNum(spec.rotZ, 0);

    const sx = spec.scale ? safeNum(spec.scale[0], 1, 0.05, 10) : 1;
    const sy = spec.scale ? safeNum(spec.scale[1], 1, 0.05, 10) : 1;
    const sz = spec.scale ? safeNum(spec.scale[2], 1, 0.05, 10) : 1;

    if (px !== 0 || py !== 0 || pz !== 0 || rx !== 0 || ry !== 0 || rz !== 0 || sx !== 1 || sy !== 1 || sz !== 1) {
      tmpPos.set(px, py, pz);
      tmpEuler.set(rx, ry, rz, 'XYZ');
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(sx, sy, sz);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      geo.applyMatrix4(tmpMat);
      geo.computeVertexNormals();
      if (spec.kind !== 'ribbon' && spec.kind !== 'frond') {
        ensureOutwardWinding(geo);
      }
    }

    geo.computeBoundingBox();
    const boneName = resolveCanonicalBoneName(blueprint.rigKind, spec.part || taxonomy.rootPart);
    if (geo.boundingBox && !geo.boundingBox.isEmpty()) {
      overallBox.union(geo.boundingBox);
      const ex = partBoxes.get(boneName);
      if (ex) ex.union(geo.boundingBox);
      else partBoxes.set(boneName, geo.boundingBox.clone());
    }

    const tri = geo.index ? geo.index.count / 3 : geo.getAttribute('position').count / 3;
    triangleCount += Math.round(tri);

    staged.push({
      idx,
      spec,
      geo,
      boneName,
      baseColor: new THREE.Color(safeHex(spec.color)),
      isFlat: resolvePartFlatShading(spec, surfaceStyle),
      isEmissive: Boolean(spec.emissive),
    });
  }

  const overallCenter = new THREE.Vector3(0, 0.5, 0);
  if (!overallBox.isEmpty()) {
    overallBox.getCenter(overallCenter);
  }

  // 1b. Anatomical Left/Right canonicalization for +Z-facing biped/mech rigs:
  //     In Three.js right-handed space (+Y up, +Z front), character RIGHT is -X and LEFT is +X.
  //     If a blueprint accidentally used screen-left (-X) for left* bones and screen-right (+X)
  //     for right* bones, swap left* <-> right* bone assignments automatically so animations and
  //     dominant-hand weapon sockets always match anatomical left/right!
  if (blueprint.rigKind === 'biped' || blueprint.rigKind === 'mech') {
    const lBox = partBoxes.get('leftUpperArm') ?? partBoxes.get('leftForearm') ?? partBoxes.get('leftHand') ?? partBoxes.get('leftThigh');
    const rBox = partBoxes.get('rightUpperArm') ?? partBoxes.get('rightForearm') ?? partBoxes.get('rightHand') ?? partBoxes.get('rightThigh');
    if (lBox && rBox && !lBox.isEmpty() && !rBox.isEmpty()) {
      const lCx = (lBox.min.x + lBox.max.x) * 0.5;
      const rCx = (rBox.min.x + rBox.max.x) * 0.5;
      if (lCx < overallCenter.x - 0.04 && rCx > overallCenter.x + 0.04) {
        const swapLR = (bone: string): string => {
          if (bone.startsWith('left')) return 'right' + bone.slice(4);
          if (bone.startsWith('right')) return 'left' + bone.slice(5);
          return bone;
        };
        partBoxes.clear();
        for (const s of staged) {
          s.boneName = swapLR(s.boneName);
          if (s.geo.boundingBox && !s.geo.boundingBox.isEmpty()) {
            const ex = partBoxes.get(s.boneName);
            if (ex) ex.union(s.geo.boundingBox);
            else partBoxes.set(s.boneName, s.geo.boundingBox.clone());
          }
        }
      }
    }
  }

  // 1c. Spatial Nearest-Canonical-Bone Auto-Binding:
  //     If AI invented any custom sub-part bone name not present in this rig's skeleton
  //     (e.g. "left_eye_ball", "brow_ridge", "hair_tuft", "pec_muscle", "belt_gem"),
  //     NEVER fall back to parenting it to pelvis (which makes eyes/hair float off the head
  //     when the torso/neck tilts!). Instead, bind it directly to the nearest canonical bone
  //     in 3D space (using Box3 surface distance, tie-broken by center distance).
  const canonicalBoxes = new Map<string, THREE.Box3>();
  for (const s of staged) {
    if (isCanonicalBoneName(blueprint.rigKind, s.boneName) && s.geo.boundingBox && !s.geo.boundingBox.isEmpty()) {
      const ex = canonicalBoxes.get(s.boneName);
      if (ex) ex.union(s.geo.boundingBox);
      else canonicalBoxes.set(s.boneName, s.geo.boundingBox.clone());
    }
  }
  if (canonicalBoxes.size > 0) {
    let reBoundAny = false;
    const partCenter = new THREE.Vector3();
    const boneCenter = new THREE.Vector3();
    for (const s of staged) {
      if (isCanonicalBoneName(blueprint.rigKind, s.boneName)) continue;
      if (!s.geo.boundingBox || s.geo.boundingBox.isEmpty()) {
        s.boneName = taxonomy.rootPart;
        reBoundAny = true;
        continue;
      }
      s.geo.boundingBox.getCenter(partCenter);
      let bestBone = taxonomy.rootPart;
      let bestSurfDist = Infinity;
      let bestCenterDist = Infinity;
      for (const [cBone, cBox] of canonicalBoxes.entries()) {
        const surfDist = cBox.distanceToPoint(partCenter);
        cBox.getCenter(boneCenter);
        const centerDist = boneCenter.distanceTo(partCenter);
        if (
          surfDist < bestSurfDist - 0.002 ||
          (Math.abs(surfDist - bestSurfDist) <= 0.002 && centerDist < bestCenterDist)
        ) {
          bestSurfDist = surfDist;
          bestCenterDist = centerDist;
          bestBone = cBone;
        }
      }
      s.boneName = bestBone;
      reBoundAny = true;
    }
    if (reBoundAny) {
      partBoxes.clear();
      for (const s of staged) {
        if (s.geo.boundingBox && !s.geo.boundingBox.isEmpty()) {
          const ex = partBoxes.get(s.boneName);
          if (ex) ex.union(s.geo.boundingBox);
          else partBoxes.set(s.boneName, s.geo.boundingBox.clone());
        }
      }
    }
  }

  // 2. Build true hierarchical parent -> child bone chain (skipping missing intermediate
  //    bones by walking up to the nearest existing ancestor, or keeping rootPart always).
  const activeBoneNames = new Set<string>([taxonomy.rootPart]);
  for (const bName of partBoxes.keys()) activeBoneNames.add(bName);

  // Include ancestor bones from taxonomy so chain stays connected even if an intermediate
  // part (e.g., pelvis or spine or neck) has no direct meshes of its own.
  for (const bName of Array.from(activeBoneNames)) {
    let parent = specByName.get(bName)?.parent ?? null;
    while (parent) {
      activeBoneNames.add(parent);
      parent = specByName.get(parent)?.parent ?? null;
    }
  }

  const orderedBoneNames: string[] = [];
  for (const s of taxonomy.parts) {
    if (activeBoneNames.has(s.part)) orderedBoneNames.push(s.part);
  }
  for (const extra of activeBoneNames) {
    if (!orderedBoneNames.includes(extra)) orderedBoneNames.push(extra);
  }

  // Compute world-space anatomical pivot for each bone. For virtual connector bones with
  // no geometry of their own (e.g., `spine` or `neck` or `pelvis`), inherit from child
  // or torso bounding box so rotation stays strictly inside the body!
  const worldPivots = new Map<string, THREE.Vector3>();
  for (const bName of orderedBoneNames) {
    const spec = specByName.get(bName);
    const box = partBoxes.get(bName);
    if (box && !box.isEmpty()) {
      worldPivots.set(bName, computeV4PivotFromBounds(box, spec?.anchor ?? 'center'));
    }
  }
  // Fill pivots for virtual ancestor bones from their first active descendant or overallCenter
  for (let pass = 0; pass < 3; pass++) {
    for (const bName of orderedBoneNames) {
      if (worldPivots.has(bName)) continue;
      const childWithPivot = orderedBoneNames.find(
        (c) => specByName.get(c)?.parent === bName && worldPivots.has(c),
      );
      if (childWithPivot) {
        const cp = worldPivots.get(childWithPivot)!;
        const cBox = partBoxes.get(childWithPivot);
        if (bName === 'pelvis' && cBox) {
          worldPivots.set(bName, new THREE.Vector3(cp.x, cBox.min.y, cp.z));
        } else {
          worldPivots.set(bName, cp.clone());
        }
      }
    }
  }
  for (const bName of orderedBoneNames) {
    if (!worldPivots.has(bName)) {
      worldPivots.set(bName, overallCenter.clone());
    }
  }

  const boneParentMap = new Map<string, string | null>();
  for (const bName of orderedBoneNames) {
    const spec = specByName.get(bName);
    const parentName =
      bName === taxonomy.rootPart
        ? null
        : spec?.parent && activeBoneNames.has(spec.parent)
          ? spec.parent
          : taxonomy.rootPart;
    boneParentMap.set(bName, parentName);
  }

  // 3. Run 3d_gen_v4 Two-Stage Spatial-Hash Normal Blending across connected smooth joints
  if (surfaceStyle === 'smooth' && staged.length > 1) {
    const roughHeight = !overallBox.isEmpty()
      ? Math.max(0.25, overallBox.max.y - overallBox.min.y)
      : 1.5;
    const jointRad =
      userJointBlendRadius > 0.001
        ? userJointBlendRadius
        : Math.min(0.22, Math.max(0.06, roughHeight * 0.06));
    applyV4NormalPostProcess(
      staged.map((s) => ({
        geometry: s.geo,
        boneName: s.boneName,
        baseColor: s.baseColor,
        isEmissive: s.isEmissive,
        isFlat: s.isFlat,
        preserveHardEdges:
          s.isFlat ||
          s.spec.kind === 'box' ||
          s.spec.kind === 'roundedBox' ||
          s.spec.kind === 'beveledBox' ||
          s.spec.kind === 'taperedBox',
      })),
      {
        jointRadius: jointRad,
        genericRadius: genericBlendRadius,
        minNormalDot: 0.26,
        strength: jointBlendStrength,
        jointColorMatchThreshold: 0.22,
        boneParentMap,
      },
    );
  }

  // 4. Create THREE.Group bone tree with exact local offsets relative to parent pivot
  for (const bName of orderedBoneNames) {
    const grp = new THREE.Group();
    grp.name = bName;
    partsByBone[bName] = grp;
  }

  for (const bName of orderedBoneNames) {
    const grp = partsByBone[bName];
    const parentName = boneParentMap.get(bName) ?? null;
    const wp = worldPivots.get(bName)!;
    if (parentName && partsByBone[parentName]) {
      const pwp = worldPivots.get(parentName)!;
      grp.position.copy(wp).sub(pwp);
      partsByBone[parentName].add(grp);
    } else {
      grp.position.copy(wp);
      motionRoot.add(grp);
    }
    grp.userData.restPos = grp.position.clone();
    grp.userData.restRot = new THREE.Euler(0, 0, 0);
  }

  // 5. Translate each part geometry into its bone's local pivot space and attach mesh
  for (const s of staged) {
    const boneGrp = partsByBone[s.boneName] ?? partsByBone[taxonomy.rootPart];
    const pivot = worldPivots.get(s.boneName) ?? worldPivots.get(taxonomy.rootPart)!;
    s.geo.translate(-pivot.x, -pivot.y, -pivot.z);
    s.geo.computeBoundingBox();
    s.geo.computeBoundingSphere();

    const mat = buildPartMaterial(s.spec, shadingMode, isSoftwareGl, surfaceStyle);
    const mesh = new THREE.Mesh(s.geo, mat);
    mesh.name = s.spec.id || `part_${s.idx}`;
    mesh.castShadow = !s.spec.glass;
    mesh.receiveShadow = true;

    if (s.spec.emissive && s.spec.emissiveAnim) {
      emissiveTracks.push({
        material: mat,
        anim: s.spec.emissiveAnim,
        baseIntensity: safeNum(s.spec.emissiveIntensity, 1.35, 0.1, 4.0),
      });
    }

    boneGrp.add(mesh);
    partMeshes.set(s.spec.id || `part_${s.idx}`, mesh);
  }

  // 5b. Attach dominant-hand weaponMount socket on biped/mech characters so dynamic 3D
  //     weapons snap directly onto the right hand (default) or left hand (when left-handed).
  const handedness: V4Handedness = blueprint.handedness === 'left' ? 'left' : 'right';
  let weaponMount: THREE.Group | undefined;
  if (blueprint.rigKind === 'biped' || blueprint.rigKind === 'mech') {
    const mountCandidates =
      handedness === 'left'
        ? ['leftHand', 'leftForearm', 'leftUpperArm']
        : ['rightHand', 'rightForearm', 'rightUpperArm'];
    const mountBoneName = mountCandidates.find((name) => Boolean(partsByBone[name]));
    if (mountBoneName) {
      const mountParent = partsByBone[mountBoneName];
      const mountPivot = worldPivots.get(mountBoneName) ?? overallCenter;
      const mountBox = partBoxes.get(mountBoneName);
      weaponMount = new THREE.Group();
      weaponMount.name = 'v4_weapon_mount';
      if (mountBox && !mountBox.isEmpty()) {
        const mbCenter = new THREE.Vector3();
        const mbSize = new THREE.Vector3();
        mountBox.getCenter(mbCenter);
        mountBox.getSize(mbSize);
        const gripY = mountBoneName.endsWith('Hand')
          ? mountBox.min.y + mbSize.y * 0.42
          : mountBox.min.y + mbSize.y * 0.12;
        weaponMount.position.set(
          mbCenter.x - mountPivot.x,
          gripY - mountPivot.y,
          mbCenter.z + mbSize.z * 0.2 - mountPivot.z,
        );
      } else {
        weaponMount.position.set(0, -0.05, 0.04);
      }
      weaponMount.userData.handedness = handedness;
      mountParent.add(weaponMount);
    }
  }

  // 6. Apply target scaleMeters if requested and ground strictly to min.y === 0
  contentRoot.updateMatrixWorld(true);
  _box3.setFromObject(contentRoot);
  let heightScale = 1.0;
  if (!_box3.isEmpty()) {
    _box3.getSize(_size3);
    const currentH = Math.max(0.05, _size3.y);
    if (blueprint.scaleMeters && blueprint.scaleMeters > 0.1) {
      const s = blueprint.scaleMeters / currentH;
      contentRoot.scale.setScalar(s);
      contentRoot.updateMatrixWorld(true);
      _box3.setFromObject(contentRoot);
    }
    _box3.getCenter(_center3);
    contentRoot.position.set(-_center3.x, -_box3.min.y, -_center3.z);
    contentRoot.updateMatrixWorld(true);
    _box3.setFromObject(root);
    _box3.getSize(_size3);
    heightScale = Math.max(0.25, _size3.y / 1.5);
  } else {
    _size3.set(1, 1, 1);
  }

  root.userData.v4Compiled = true;
  root.userData.v4RigKind = blueprint.rigKind;
  root.userData.v4Handedness = handedness;

  return {
    root,
    motionRoot,
    rigKind: blueprint.rigKind,
    handedness,
    weaponMount,
    partsByBone,
    partMeshes,
    emissiveTracks,
    boundingSize: _size3.clone(),
    heightScale,
    triangleCount,
    shadingMode,
    blueprint,
  };
}

/** Dispose all geometries & materials inside a compiled V4 asset cleanly. */
export function disposeCompiledV4Asset(compiled: CompiledV4Asset | null | undefined): void {
  if (!compiled) return;
  compiled.root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material?.dispose();
      }
    }
  });
}

/** Validate & sanitize an AI-generated or imported V4 JSON payload. */
export function validateV4Blueprint(raw: unknown): { ok: true; blueprint: AssetV4Blueprint } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Payload bukan objek JSON.' };
  }
  const obj = raw as Record<string, unknown>;
  const rawParts = Array.isArray(obj.parts)
    ? obj.parts
    : Array.isArray(obj.primitives)
      ? obj.primitives
      : [];
  if (rawParts.length < 2) {
    return { ok: false, error: 'Model V4 membutuhkan minimal 2 bagian (parts) 3D halus.' };
  }

  const validKinds = new Set<V4PrimitiveKind>([
    'lathe', 'tube', 'extrude', 'capsule', 'ellipsoid',
    'roundedBox', 'beveledBox', 'box', 'taperedBox', 'cylinder',
    'torus', 'cone', 'blade', 'ribbon', 'frond',
  ]);
  const validCategories = new Set<V4AssetCategory>([
    'character', 'creature', 'flora', 'building', 'prop', 'vehicle', 'weapon',
  ]);
  const validRigs = new Set<V4RigKind>([
    'biped', 'quadruped', 'bird_flying', 'bird_ground', 'reptile', 'serpent',
    'insect_hexapod', 'vehicle_wheeled', 'vehicle_hover', 'mech', 'floating_orb',
    'vegetation', 'prop_static',
  ]);

  const parts: V4MeshPart[] = [];
  for (let i = 0; i < Math.min(rawParts.length, 56); i++) {
    const p = rawParts[i] as Record<string, unknown>;
    if (!p || typeof p !== 'object') continue;
    const rawKind = typeof p.kind === 'string' ? p.kind.trim() : '';
    const kind = validKinds.has(rawKind as V4PrimitiveKind)
      ? (rawKind as V4PrimitiveKind)
      : rawKind.toLowerCase() === 'sphere'
        ? 'ellipsoid'
        : rawKind.toLowerCase() === 'cube'
          ? 'box'
          : 'ellipsoid';
    const rawPartBone =
      typeof p.part === 'string' && p.part.trim()
        ? p.part.trim()
        : typeof p.id === 'string' && p.id.trim()
          ? p.id.trim()
          : typeof p.label === 'string' && p.label.trim()
            ? p.label.trim()
            : 'body';
    const part: V4MeshPart = {
      id: typeof p.id === 'string' && p.id.trim() ? p.id.trim() : `part_${i + 1}`,
      label: typeof p.label === 'string' ? p.label.trim() : undefined,
      part: rawPartBone,
      kind,
      color: safeHex(p.color, '#7b8fa6'),
      topColor: typeof p.topColor === 'string' ? safeHex(p.topColor) : undefined,
      botColor: typeof p.botColor === 'string' ? safeHex(p.botColor) : undefined,
      shading: p.shading === 'flat' ? 'flat' : p.shading === 'smooth' ? 'smooth' : undefined,
      roughness: p.roughness !== undefined ? safeNum(p.roughness, 0.55, 0.04, 0.98) : 0.55,
      metalness: p.metalness !== undefined ? safeNum(p.metalness, 0.12, 0, 0.98) : 0.12,
      clearcoat: p.clearcoat !== undefined ? safeNum(p.clearcoat, 0, 0, 1) : undefined,
      sheen: p.sheen !== undefined ? safeNum(p.sheen, 0, 0, 1) : undefined,
      sheenColor: typeof p.sheenColor === 'string' ? safeHex(p.sheenColor) : undefined,
      emissive: Boolean(p.emissive),
      emissiveColor: typeof p.emissiveColor === 'string' ? safeHex(p.emissiveColor) : undefined,
      emissiveIntensity: p.emissiveIntensity !== undefined ? safeNum(p.emissiveIntensity, 1.3, 0.1, 4) : undefined,
      glass: Boolean(p.glass),
      opacity: p.opacity !== undefined ? safeNum(p.opacity, 1, 0.1, 1) : undefined,
      flatShading: p.flatShading !== undefined ? Boolean(p.flatShading) : undefined,
    };
    if (Array.isArray(p.pos) && p.pos.length === 3) {
      part.pos = [safeNum(p.pos[0], 0), safeNum(p.pos[1], 0), safeNum(p.pos[2], 0)];
    }
    if (Array.isArray(p.rot) && p.rot.length === 3) {
      part.rot = [safeNum(p.rot[0], 0), safeNum(p.rot[1], 0), safeNum(p.rot[2], 0)];
    }
    if (Array.isArray(p.scale) && p.scale.length === 3) {
      part.scale = [safeNum(p.scale[0], 1, 0.05, 8), safeNum(p.scale[1], 1, 0.05, 8), safeNum(p.scale[2], 1, 0.05, 8)];
    }
    if (p.emissiveAnim && typeof p.emissiveAnim === 'object') {
      const ea = p.emissiveAnim as Record<string, unknown>;
      part.emissiveAnim = {
        mode: (['steady', 'pulse', 'blink', 'flicker', 'strobe', 'wave'].includes(String(ea.mode))
          ? String(ea.mode)
          : 'pulse') as V4EmissiveAnimMode,
        freq: safeNum(ea.freq, 2.2, 0.2, 16),
        phase: safeNum(ea.phase, 0, 0, 6.28),
        min: safeNum(ea.min, 0.25, 0, 2),
        max: safeNum(ea.max, 1.8, 0.2, 4),
      };
    }

    // Copy 3d_gen_v4 world-coordinate fields safely
    if (p.cx !== undefined) part.cx = safeNum(p.cx, 0);
    if (p.cy !== undefined) part.cy = safeNum(p.cy, 0);
    if (p.cz !== undefined) part.cz = safeNum(p.cz, 0);
    if (p.sx !== undefined) part.sx = safeNum(p.sx, 0.3, 0.01, 25);
    if (p.sy !== undefined) part.sy = safeNum(p.sy, 0.3, 0.01, 25);
    if (p.sz !== undefined) part.sz = safeNum(p.sz, 0.3, 0.01, 25);
    if (p.x0 !== undefined) part.x0 = safeNum(p.x0, 0);
    if (p.y0 !== undefined) part.y0 = safeNum(p.y0, 0);
    if (p.z0 !== undefined) part.z0 = safeNum(p.z0, 0);
    if (p.x1 !== undefined) part.x1 = safeNum(p.x1, 0);
    if (p.y1 !== undefined) part.y1 = safeNum(p.y1, 0.4);
    if (p.z1 !== undefined) part.z1 = safeNum(p.z1, 0);
    if (p.r !== undefined) part.r = safeNum(p.r, 0.12, 0.004, 15);
    if (p.rBot !== undefined) part.rBot = safeNum(p.rBot, 0.1, 0.004, 15);
    if (p.rTop !== undefined) part.rTop = safeNum(p.rTop, 0.08, 0.004, 15);
    if (p.rotX !== undefined) part.rotX = safeNum(p.rotX, 0);
    if (p.rotY !== undefined) part.rotY = safeNum(p.rotY, 0);
    if (p.rotZ !== undefined) part.rotZ = safeNum(p.rotZ, 0);

    // Copy primitive-specific fields safely
    if (Array.isArray(p.rings)) part.rings = p.rings as V4LatheRing[];
    if (p.radialSegments !== undefined) part.radialSegments = safeNum(p.radialSegments, 16, 6, 28);
    if (p.radialSegs !== undefined) part.radialSegs = safeNum(p.radialSegs, 12, 6, 28);
    if (Array.isArray(p.points)) part.points = p.points as V4TubePoint[];
    if (p.tubularSegments !== undefined) part.tubularSegments = safeNum(p.tubularSegments, 14, 6, 32);
    if (Array.isArray(p.shape)) part.shape = p.shape as [number, number][];
    if (Array.isArray(p.contour)) part.contour = p.contour as [number, number][];
    if (p.axis === 'x' || p.axis === 'y' || p.axis === 'z') part.axis = p.axis;
    if (p.depth !== undefined) part.depth = safeNum(p.depth, 0.16, 0.01, 20);
    if (p.bevel !== undefined) part.bevel = safeNum(p.bevel, 0.03, 0, 1);
    if (p.radius !== undefined) part.radius = safeNum(p.radius, 0.2, 0.01, 15);
    if (p.length !== undefined) part.length = safeNum(p.length, 0.4, 0.02, 20);
    if (p.rx !== undefined) part.rx = safeNum(p.rx, 0.25, 0.01, 20);
    if (p.ry !== undefined) part.ry = safeNum(p.ry, 0.25, 0.01, 20);
    if (p.rz !== undefined) part.rz = safeNum(p.rz, 0.25, 0.01, 20);
    if (p.topTaper !== undefined) part.topTaper = safeNum(p.topTaper, 1, 0.2, 2);
    if (p.botTaper !== undefined) part.botTaper = safeNum(p.botTaper, 1, 0.2, 2);
    if (p.w !== undefined) part.w = safeNum(p.w, 0.5, 0.02, 25);
    if (p.h !== undefined) part.h = safeNum(p.h, 0.5, 0.02, 25);
    if (p.d !== undefined) part.d = safeNum(p.d, 0.5, 0.02, 25);
    if (p.wBot !== undefined) part.wBot = safeNum(p.wBot, 0.5, 0.02, 25);
    if (p.dBot !== undefined) part.dBot = safeNum(p.dBot, 0.5, 0.02, 25);
    if (p.wTop !== undefined) part.wTop = safeNum(p.wTop, 0.35, 0.01, 25);
    if (p.dTop !== undefined) part.dTop = safeNum(p.dTop, 0.35, 0.01, 25);
    if (p.tubeRadius !== undefined) part.tubeRadius = safeNum(p.tubeRadius, 0.06, 0.008, 5);
    if (p.arc !== undefined) part.arc = safeNum(p.arc, Math.PI * 2, 0.2, Math.PI * 2);
    if (p.radiusBot !== undefined) part.radiusBot = safeNum(p.radiusBot, 0.25, 0.01, 15);
    if (p.radiusTop !== undefined) part.radiusTop = safeNum(p.radiusTop, 0.01, 0, 15);
    if (p.height !== undefined) part.height = safeNum(p.height, 0.65, 0.04, 25);
    if (p.bladeWidth !== undefined) part.bladeWidth = safeNum(p.bladeWidth, 0.14, 0.02, 6);
    if (p.bladeThickness !== undefined) part.bladeThickness = safeNum(p.bladeThickness, 0.035, 0.008, 2);
    if (p.bladeLength !== undefined) part.bladeLength = safeNum(p.bladeLength, 0.9, 0.08, 12);
    if (p.tipOffset !== undefined) part.tipOffset = safeNum(p.tipOffset, 0, -2, 2);
    if (p.widthTop !== undefined) part.widthTop = safeNum(p.widthTop, 0.44, 0.04, 10);
    if (p.widthBot !== undefined) part.widthBot = safeNum(p.widthBot, 0.64, 0.04, 12);
    if (p.curve !== undefined) part.curve = safeNum(p.curve, 0.18, -2, 2);
    if (p.dirX !== undefined) part.dirX = safeNum(p.dirX, 0, -10, 10);
    if (p.dirZ !== undefined) part.dirZ = safeNum(p.dirZ, 1, -10, 10);
    if (p.width !== undefined) part.width = safeNum(p.width, 0.28, 0.02, 6);
    if (p.arch !== undefined) part.arch = safeNum(p.arch, 0.25, -3, 3);

    parts.push(part);
  }

  const rawCat = obj.category === 'fauna' ? 'creature' : obj.category;
  const category = validCategories.has(rawCat as V4AssetCategory)
    ? (rawCat as V4AssetCategory)
    : 'prop';
  const rigKind = validRigs.has(obj.rigKind as V4RigKind)
    ? (obj.rigKind as V4RigKind)
    : category === 'character'
      ? 'biped'
      : category === 'vehicle'
        ? 'vehicle_wheeled'
        : category === 'flora'
          ? 'vegetation'
          : 'prop_static';

  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_')
      : `v4_${Date.now().toString(36)}`;

  const validProjStyles = new Set(['laser', 'rocket', 'rock', 'grenade', 'arrow', 'magic', 'bullet']);
  const validWeaponSlots = new Set(['melee', 'ranged', 'heavy', 'throw']);

  const rawMeshSettings = obj.meshSettings && typeof obj.meshSettings === 'object'
    ? (obj.meshSettings as Record<string, unknown>)
    : {};
  const meshSettings: V4MeshSettings = {
    polyScale: safeNum(rawMeshSettings.polyScale, DEFAULT_V4_MESH_SETTINGS.polyScale, 0.6, 1.5),
    genericBlendRadius: safeNum(
      rawMeshSettings.genericBlendRadius,
      DEFAULT_V4_MESH_SETTINGS.genericBlendRadius,
      0,
      0.35,
    ),
    jointBlendRadius: safeNum(
      rawMeshSettings.jointBlendRadius,
      DEFAULT_V4_MESH_SETTINGS.jointBlendRadius,
      0,
      0.35,
    ),
    jointBlendStrength: safeNum(
      rawMeshSettings.jointBlendStrength,
      DEFAULT_V4_MESH_SETTINGS.jointBlendStrength,
      0.5,
      2.5,
    ),
  };

  const blueprint: AssetV4Blueprint = {
    format: 'forge-mesh-v4',
    id,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'V4 3D Asset',
    category,
    rigKind,
    shadingMode: obj.shadingMode === 'gouraud' ? 'gouraud' : 'pbr',
    surfaceStyle: obj.surfaceStyle === 'smooth' ? 'smooth' : 'faceted',
    meshSettings,
    handedness:
      obj.handedness === 'left'
        ? 'left'
        : obj.handedness === 'right'
          ? 'right'
          : undefined,
    scaleMeters: obj.scaleMeters !== undefined ? safeNum(obj.scaleMeters, 1.8, 0.25, 16) : undefined,
    description: typeof obj.description === 'string' ? obj.description.trim() : undefined,
    genreTag: typeof obj.genreTag === 'string' ? obj.genreTag.trim() : undefined,
    linkedSfxId:
      typeof obj.linkedSfxId === 'string' && obj.linkedSfxId.trim()
        ? obj.linkedSfxId.trim()
        : undefined,
    weaponCombatSlot:
      typeof obj.weaponCombatSlot === 'string' && validWeaponSlots.has(obj.weaponCombatSlot)
        ? (obj.weaponCombatSlot as AssetV4Blueprint['weaponCombatSlot'])
        : undefined,
    projectileStyle:
      typeof obj.projectileStyle === 'string' && validProjStyles.has(obj.projectileStyle)
        ? (obj.projectileStyle as AssetV4Blueprint['projectileStyle'])
        : undefined,
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    parts,
    animations: Array.isArray(obj.animations) ? (obj.animations as V4CustomAnimationClip[]) : undefined,
  };

  return { ok: true, blueprint };
}
