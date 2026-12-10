import * as THREE from 'three';

/**
 * Core Low-Poly Untextured Gouraud Shading & Procedural Polygon Engine.
 *
 * Inspired by classic PS1 (Final Fantasy VII) untextured field models:
 * - Zero surface textures (no albedo/bump/roughness maps).
 * - Every polygon vertex stores an explicit RGB color.
 * - Each triangle smoothly interpolates its 3 vertex colors (Gouraud gradient),
 *   combined with smooth per-vertex Lambertian lighting (`MeshLambertMaterial`).
 */

export type PolyBucket = 'solid' | 'emissive' | 'glass';

export interface PolyBucketData {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
  triangleCount: number;
}

export interface PolyBuildResult {
  solid: PolyBucketData | null;
  emissive: PolyBucketData | null;
  glass: PolyBucketData | null;
  triangleCount: number;
}

export interface LatheRingSpec {
  y: number;
  rx: number;
  rz?: number;
  cx?: number;
  cz?: number;
  color: number;
  /** Optional warm highlight tint on +Z (front) side */
  frontColor?: number;
  /** Optional deeper shade on -Z (back) side */
  backColor?: number;
  /** Optional twist angle in radians */
  twist?: number;
}

export interface TubePathPoint {
  x: number;
  y: number;
  z: number;
  /** Uniform radius (fallback if rx/rz omitted) */
  r?: number;
  /** Local-X cross-section radius (for straps/ribbons/elliptical limbs) */
  rx?: number;
  /** Local-Y cross-section radius */
  rz?: number;
  /** Optional vertex color hex at this control point */
  color?: number;
}

export interface GouraudMaterialOptions {
  emissive?: number;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  depthWrite?: boolean;
  fog?: boolean;
  /** Subtle polygon-offset for decals/overlays */
  polygonOffset?: boolean;
}

const _cTmpA = new THREE.Color();
const _cTmpB = new THREE.Color();
const _cTmpC = new THREE.Color();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vAB = new THREE.Vector3();
const _vAC = new THREE.Vector3();
const _vN = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _sideA = new THREE.Vector3();
const _sideB = new THREE.Vector3();

/** Convert hex integer to sRGB-consistent linear RGB tuple for vertex color attributes. */
export function hexToLinearRgb(hex: number): [number, number, number] {
  _cTmpA.setHex(hex);
  return [_cTmpA.r, _cTmpA.g, _cTmpA.b];
}

/** Blend two hex colors in linear space and return RGB tuple. */
export function lerpHexRgb(hexA: number, hexB: number, t: number): [number, number, number] {
  _cTmpA.setHex(hexA);
  _cTmpB.setHex(hexB);
  _cTmpA.lerp(_cTmpB, Math.max(0, Math.min(1, t)));
  return [_cTmpA.r, _cTmpA.g, _cTmpA.b];
}

/** Shift a hex color brighter (>1) or darker (<1) and optionally warm/cool shifted for PS1 Gouraud richness. */
export function shadeHex(hex: number, mult: number, warmShift = 0): number {
  _cTmpA.setHex(hex);
  const r = Math.max(0, Math.min(1, _cTmpA.r * mult + (warmShift > 0 ? warmShift * 0.08 : 0)));
  const g = Math.max(0, Math.min(1, _cTmpA.g * mult + (warmShift > 0 ? warmShift * 0.02 : 0)));
  const b = Math.max(0, Math.min(1, _cTmpA.b * mult + (warmShift < 0 ? -warmShift * 0.1 : 0)));
  _cTmpB.setRGB(r, g, b);
  return _cTmpB.getHex();
}

/**
 * Create an untextured Gouraud-shaded Three.js material.
 * MeshLambertMaterial computes lighting per-vertex (classic Gouraud shading)
 * and interpolates vertex colors across every triangle face.
 */
export function createGouraudMaterial(opts: GouraudMaterialOptions = {}): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    color: 0xffffff,
    vertexColors: true,
    flatShading: false,
    emissive: opts.emissive !== undefined ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    depthWrite: opts.depthWrite ?? !(opts.transparent && (opts.opacity ?? 1) < 0.95),
    fog: opts.fog ?? true,
    polygonOffset: opts.polygonOffset ?? false,
    polygonOffsetFactor: opts.polygonOffset ? -1 : 0,
    polygonOffsetUnits: opts.polygonOffset ? -1 : 0,
  });
}

/** Create shared default solid/emissive/glass Gouraud materials for a rig or model. */
export function createRigGouraudMaterials(): {
  solid: THREE.MeshLambertMaterial;
  emissive: THREE.MeshLambertMaterial;
  glass: THREE.MeshLambertMaterial;
} {
  return {
    solid: createGouraudMaterial({ side: THREE.FrontSide }),
    emissive: createGouraudMaterial({
      emissive: 0xffffff,
      emissiveIntensity: 0.38,
      side: THREE.FrontSide,
    }),
    glass: createGouraudMaterial({
      emissive: 0x3b8ea5,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  };
}

/**
 * Paint any standard Three.js BufferGeometry with a 3-point Gouraud vertex color gradient
 * (top highlight -> mid tone -> deeper underside shadow, with optional front/back lighting bias).
 */
export function paintGeometryGouraud(
  geo: THREE.BufferGeometry,
  topHex: number,
  midHex: number,
  botHex: number,
  opts?: {
    frontBoost?: number;
    backShade?: number;
    ensureSmoothNormals?: boolean;
  },
): THREE.BufferGeometry {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const minY = bb.min.y;
  const spanY = Math.max(0.0001, bb.max.y - bb.min.y);
  const minZ = bb.min.z;
  const spanZ = Math.max(0.0001, bb.max.z - bb.min.z);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(topHex);
  const cMid = new THREE.Color(midHex);
  const cBot = new THREE.Color(botHex);
  const cOut = new THREE.Color();

  const frontBoost = opts?.frontBoost ?? 0.08;
  const backShade = opts?.backShade ?? 0.1;

  for (let i = 0; i < pos.count; i++) {
    const yNorm = Math.max(0, Math.min(1, (pos.getY(i) - minY) / spanY));
    const zNorm = Math.max(0, Math.min(1, (pos.getZ(i) - minZ) / spanZ));

    if (yNorm >= 0.5) {
      cOut.copy(cMid).lerp(cTop, (yNorm - 0.5) * 2);
    } else {
      cOut.copy(cBot).lerp(cMid, yNorm * 2);
    }

    // Subtle directional Gouraud gradient (front warmer/brighter, rear deeper)
    const dirFactor = 1 + (zNorm - 0.5) * 2 * (zNorm >= 0.5 ? frontBoost : backShade);
    colors[i * 3] = Math.max(0, Math.min(1, cOut.r * dirFactor));
    colors[i * 3 + 1] = Math.max(0, Math.min(1, cOut.g * dirFactor));
    colors[i * 3 + 2] = Math.max(0, Math.min(1, cOut.b * dirFactor));
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (opts?.ensureSmoothNormals !== false) {
    geo.computeVertexNormals();
  }
  return geo;
}

/**
 * Pure untextured low-poly contact shadow disc (2-ring concentric dark polygon fan).
 * Replaces CanvasTexture shadow discs completely.
 */
export function createContactShadowMesh(radius = 0.45, opacity = 0.36): THREE.Mesh {
  const segs = 12;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  // Center vertex
  positions.push(0, 0, 0);
  colors.push(0.04, 0.02, 0.02);

  // Inner core ring (60% radius)
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    positions.push(Math.cos(a) * radius * 0.62, 0, Math.sin(a) * radius * 0.62);
    colors.push(0.08, 0.04, 0.03);
  }
  // Outer feather ring (100% radius)
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    positions.push(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    colors.push(0.24, 0.13, 0.09);
  }

  // Center fan
  for (let i = 0; i < segs; i++) {
    const next = (i + 1) % segs;
    indices.push(0, 1 + next, 1 + i);
  }
  // Outer skirt
  for (let i = 0; i < segs; i++) {
    const next = (i + 1) % segs;
    const i0 = 1 + i;
    const i1 = 1 + next;
    const o0 = 1 + segs + i;
    const o1 = 1 + segs + next;
    indices.push(i0, i1, o1, i0, o1, o0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;
  return mesh;
}

interface RawBucket {
  pos: number[];
  col: number[];
  idx: number[];
}

function createRawBucket(): RawBucket {
  return { pos: [], col: [], idx: [] };
}

function finalizeBucket(raw: RawBucket, applyBakedAo = false): PolyBucketData | null {
  if (raw.idx.length === 0) return null;
  const vCount = raw.pos.length / 3;
  const positions = new Float32Array(raw.pos);
  const colors = new Float32Array(raw.col);
  const indices = new Uint32Array(raw.idx);
  const normals = new Float32Array(vCount * 3);

  // Compute smooth area-weighted vertex normals across shared indices (true Gouraud smoothing)
  for (let t = 0; t < indices.length; t += 3) {
    const i0 = indices[t];
    const i1 = indices[t + 1];
    const i2 = indices[t + 2];

    _vA.set(positions[i0 * 3], positions[i0 * 3 + 1], positions[i0 * 3 + 2]);
    _vB.set(positions[i1 * 3], positions[i1 * 3 + 1], positions[i1 * 3 + 2]);
    _vC.set(positions[i2 * 3], positions[i2 * 3 + 1], positions[i2 * 3 + 2]);

    _vAB.subVectors(_vB, _vA);
    _vAC.subVectors(_vC, _vA);
    _vN.crossVectors(_vAB, _vAC);

    normals[i0 * 3] += _vN.x;
    normals[i0 * 3 + 1] += _vN.y;
    normals[i0 * 3 + 2] += _vN.z;

    normals[i1 * 3] += _vN.x;
    normals[i1 * 3 + 1] += _vN.y;
    normals[i1 * 3 + 2] += _vN.z;

    normals[i2 * 3] += _vN.x;
    normals[i2 * 3 + 1] += _vN.y;
    normals[i2 * 3 + 2] += _vN.z;
  }

  for (let i = 0; i < vCount; i++) {
    const nx = normals[i * 3];
    const ny = normals[i * 3 + 1];
    const nz = normals[i * 3 + 2];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-6) {
      normals[i * 3] = nx / len;
      normals[i * 3 + 1] = ny / len;
      normals[i * 3 + 2] = nz / len;
    } else {
      normals[i * 3] = 0;
      normals[i * 3 + 1] = 1;
      normals[i * 3 + 2] = 0;
    }
  }

  // Bake geometric per-vertex Ambient Occlusion (hemisphere underside, inward cavity, & ground-contact AO)
  if (applyBakedAo && vCount > 0) {
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < vCount; i++) {
      const x = positions[i * 3];
      const y = positions[i * 3 + 1];
      const z = positions[i * 3 + 2];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const spanY = Math.max(0.05, maxY - minY);
    const maxR = Math.max(0.05, Math.hypot(maxX - cx, maxY - cy, maxZ - cz));

    for (let i = 0; i < vCount; i++) {
      const px = positions[i * 3];
      const py = positions[i * 3 + 1];
      const pz = positions[i * 3 + 2];
      const nx = normals[i * 3];
      const ny = normals[i * 3 + 1];
      const nz = normals[i * 3 + 2];

      // 1. Sky hemisphere AO: upward faces stay bright, downward overhangs darken smoothly
      const hemiAo = 0.78 + 0.24 * Math.max(0, Math.min(1, (ny + 1) * 0.5));

      // 2. Geometric cavity AO: recessed vertices near center or facing inward get crevice shading
      const dx = px - cx;
      const dy = py - cy;
      const dz = pz - cz;
      const rLen = Math.hypot(dx, dy, dz);
      const rNorm = Math.min(1, rLen / maxR);
      const outwardDot = rLen > 1e-4 ? (dx * nx + dy * ny + dz * nz) / rLen : 1;
      const cavityAo = 0.86 + 0.14 * (0.45 * rNorm + 0.55 * Math.max(0, Math.min(1, (outwardDot + 1) * 0.5)));

      // 3. Subtle ground-contact AO near the bottom base of grounded objects
      const yFrac = (py - minY) / spanY;
      const baseAo = spanY > 0.22 && yFrac < 0.18 ? 0.85 + (yFrac / 0.18) * 0.15 : 1.0;

      const ao = Math.max(0.62, Math.min(1.04, hemiAo * cavityAo * baseAo));
      colors[i * 3] = Math.min(1, colors[i * 3] * ao);
      colors[i * 3 + 1] = Math.min(1, colors[i * 3 + 1] * ao);
      colors[i * 3 + 2] = Math.min(1, colors[i * 3 + 2] * ao);
    }
  }

  return {
    positions,
    normals,
    colors,
    indices,
    triangleCount: indices.length / 3,
  };
}

/** Convert a finalized PolyBucketData into a Three.js BufferGeometry. */
export function bucketDataToGeometry(data: PolyBucketData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
  geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Procedural Low-Poly Gouraud Polygon Mesh Builder.
 * Builds articulated characters, creatures, flora, rocks, buildings, weapons, and furniture
 * using clean low-poly triangles with explicit per-vertex RGB color gradients.
 */
export class PolyMeshBuilder {
  private buckets: Record<PolyBucket, RawBucket> = {
    solid: createRawBucket(),
    emissive: createRawBucket(),
    glass: createRawBucket(),
  };

  private pushVert(bucket: PolyBucket, x: number, y: number, z: number, hex: number): number {
    const b = this.buckets[bucket];
    const index = b.pos.length / 3;
    _cTmpA.setHex(hex);
    b.pos.push(x, y, z);
    b.col.push(_cTmpA.r, _cTmpA.g, _cTmpA.b);
    return index;
  }

  private pushVertRgb(
    bucket: PolyBucket,
    x: number,
    y: number,
    z: number,
    r: number,
    g: number,
    bCol: number,
  ): number {
    const b = this.buckets[bucket];
    const index = b.pos.length / 3;
    b.pos.push(x, y, z);
    b.col.push(r, g, bCol);
    return index;
  }

  /** Add a single 3-vertex Gouraud triangle (CCW winding). */
  addTri(
    p0: [number, number, number],
    c0: number,
    p1: [number, number, number],
    c1: number,
    p2: [number, number, number],
    c2: number,
    bucket: PolyBucket = 'solid',
  ): this {
    const i0 = this.pushVert(bucket, p0[0], p0[1], p0[2], c0);
    const i1 = this.pushVert(bucket, p1[0], p1[1], p1[2], c1);
    const i2 = this.pushVert(bucket, p2[0], p2[1], p2[2], c2);
    this.buckets[bucket].idx.push(i0, i1, i2);
    return this;
  }

  /** Add a 4-vertex Gouraud quad (p0->p1->p2->p3 CCW) split cleanly into 2 triangles. */
  addQuad(
    p0: [number, number, number],
    c0: number,
    p1: [number, number, number],
    c1: number,
    p2: [number, number, number],
    c2: number,
    p3: [number, number, number],
    c3: number,
    bucket: PolyBucket = 'solid',
  ): this {
    const i0 = this.pushVert(bucket, p0[0], p0[1], p0[2], c0);
    const i1 = this.pushVert(bucket, p1[0], p1[1], p1[2], c1);
    const i2 = this.pushVert(bucket, p2[0], p2[1], p2[2], c2);
    const i3 = this.pushVert(bucket, p3[0], p3[1], p3[2], c3);
    this.buckets[bucket].idx.push(i0, i1, i2, i0, i2, i3);
    return this;
  }

  /**
   * Build an N-sided stacked ring hull (the workhorse for PS1 FF7 limbs, torsos, boots,
   * helmets, domes, towers, bottles, barrels, and rocks).
   * Vertices are shared across adjacent rings for smooth Gouraud color & normal interpolation.
   */
  addLathe(
    rings: LatheRingSpec[],
    radialSegments = 6,
    opts?: {
      capBottom?: boolean;
      capTop?: boolean;
      bottomCapColor?: number;
      topCapColor?: number;
      bucket?: PolyBucket;
      /** Angle offset in radians (e.g. Math.PI / 4 aligns a 4-sided lathe with X/Z axes) */
      angleOffset?: number;
    },
  ): this {
    if (rings.length < 2) return this;
    const bucket = opts?.bucket ?? 'solid';
    const b = this.buckets[bucket];
    const angleOffset = opts?.angleOffset ?? 0;
    const ringIndices: number[][] = [];

    for (let r = 0; r < rings.length; r++) {
      const spec = rings[r];
      const rx = spec.rx;
      const rz = spec.rz ?? spec.rx;
      const cx = spec.cx ?? 0;
      const cz = spec.cz ?? 0;
      const twist = spec.twist ?? 0;
      const row: number[] = [];

      const baseCol = new THREE.Color(spec.color);
      const frontCol = spec.frontColor !== undefined ? new THREE.Color(spec.frontColor) : null;
      const backCol = spec.backColor !== undefined ? new THREE.Color(spec.backColor) : null;

      for (let s = 0; s < radialSegments; s++) {
        const a = (s / radialSegments) * Math.PI * 2 + angleOffset + twist;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        const vx = cx + cosA * rx;
        const vz = cz + sinA * rz;

        // Directional Gouraud color interpolation around circumference (+Z is front)
        _cTmpC.copy(baseCol);
        if (sinA > 0 && frontCol) {
          _cTmpC.lerp(frontCol, sinA * 0.65);
        } else if (sinA < 0 && backCol) {
          _cTmpC.lerp(backCol, -sinA * 0.65);
        } else {
          // Subtle directional shading even when explicit front/back colors aren't supplied
          const shade = 1 + sinA * 0.08 + cosA * 0.04;
          _cTmpC.multiplyScalar(shade);
        }

        row.push(this.pushVertRgb(bucket, vx, spec.y, vz, _cTmpC.r, _cTmpC.g, _cTmpC.b));
      }
      ringIndices.push(row);
    }

    // Connect rings (rings ordered bottom -> top so outward normals face away from center)
    for (let r = 0; r < rings.length - 1; r++) {
      const lower = ringIndices[r];
      const upper = ringIndices[r + 1];
      for (let s = 0; s < radialSegments; s++) {
        const sn = (s + 1) % radialSegments;
        const bl = lower[s];
        const br = lower[sn];
        const ul = upper[s];
        const ur = upper[sn];
        // Note: angle goes CCW in XZ from +X toward +Z; outward winding for Y-up:
        b.idx.push(bl, ul, ur, bl, ur, br);
      }
    }

    if (opts?.capBottom !== false) {
      const botSpec = rings[0];
      const botRow = ringIndices[0];
      const botCenter = this.pushVert(
        bucket,
        botSpec.cx ?? 0,
        botSpec.y,
        botSpec.cz ?? 0,
        opts?.bottomCapColor ?? shadeHex(botSpec.color, 0.72),
      );
      for (let s = 0; s < radialSegments; s++) {
        const sn = (s + 1) % radialSegments;
        b.idx.push(botCenter, botRow[s], botRow[sn]);
      }
    }

    if (opts?.capTop !== false) {
      const topSpec = rings[rings.length - 1];
      const topRow = ringIndices[ringIndices.length - 1];
      const topCenter = this.pushVert(
        bucket,
        topSpec.cx ?? 0,
        topSpec.y,
        topSpec.cz ?? 0,
        opts?.topCapColor ?? shadeHex(topSpec.color, 1.12, 0.3),
      );
      for (let s = 0; s < radialSegments; s++) {
        const sn = (s + 1) % radialSegments;
        b.idx.push(topCenter, topRow[sn], topRow[s]);
      }
    }

    return this;
  }

  /**
   * Add a tapered low-poly box/prism with top, optional mid, and bottom vertex colors.
   * Uses beveled/shared smooth corners for genuine PS1 Gouraud shading across faces.
   */
  addTaperedBox(
    cx: number,
    yBot: number,
    cz: number,
    wBot: number,
    dBot: number,
    wTop: number,
    dTop: number,
    height: number,
    topColor: number,
    midColor: number,
    botColor: number,
    opts?: {
      bucket?: PolyBucket;
      angleY?: number;
      midBulge?: number;
      frontColor?: number;
      backColor?: number;
    },
  ): this {
    const bulge = opts?.midBulge ?? 1.02;
    const rxB = wBot * 0.7071;
    const rzB = dBot * 0.7071;
    const rxT = wTop * 0.7071;
    const rzT = dTop * 0.7071;
    const rxM = ((rxB + rxT) * 0.5) * bulge;
    const rzM = ((rzB + rzT) * 0.5) * bulge;

    return this.addLathe(
      [
        {
          y: yBot,
          rx: rxB,
          rz: rzB,
          cx,
          cz,
          color: botColor,
          frontColor: opts?.frontColor ? shadeHex(opts.frontColor, 0.8) : undefined,
          backColor: opts?.backColor ?? shadeHex(botColor, 0.78),
        },
        {
          y: yBot + height * 0.52,
          rx: rxM,
          rz: rzM,
          cx,
          cz,
          color: midColor,
          frontColor: opts?.frontColor,
          backColor: opts?.backColor,
        },
        {
          y: yBot + height,
          rx: rxT,
          rz: rzT,
          cx,
          cz,
          color: topColor,
          frontColor: opts?.frontColor ? shadeHex(opts.frontColor, 1.12) : undefined,
          backColor: opts?.backColor ? shadeHex(opts.backColor, 1.05) : undefined,
        },
      ],
      4,
      {
        bucket: opts?.bucket ?? 'solid',
        angleOffset: Math.PI / 4 + (opts?.angleY ?? 0),
        topCapColor: shadeHex(topColor, 1.08, 0.2),
        bottomCapColor: shadeHex(botColor, 0.75),
      },
    );
  }

  /**
   * Add a crisp 8-corner low-poly box with vertical Gouraud gradient (top -> bottom).
   * Great for architectural trims, crates, screens, desks, panels, gun receivers.
   */
  addBox(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    topColor: number,
    botColor?: number,
    opts?: {
      bucket?: PolyBucket;
      rotY?: number;
      rotX?: number;
      rotZ?: number;
      taperTop?: number;
      frontBright?: number;
    },
  ): this {
    const bucket = opts?.bucket ?? 'solid';
    const b = this.buckets[bucket];
    const bCol = botColor ?? shadeHex(topColor, 0.72, -0.2);
    const taper = opts?.taperTop ?? 1;
    const frontBright = opts?.frontBright ?? 1.08;

    const hxB = sx * 0.5;
    const hzB = sz * 0.5;
    const hxT = hxB * taper;
    const hzT = hzB * taper;
    const hy = sy * 0.5;

    const euler =
      opts?.rotX || opts?.rotY || opts?.rotZ
        ? new THREE.Euler(opts.rotX ?? 0, opts.rotY ?? 0, opts.rotZ ?? 0, 'YXZ')
        : null;

    const localPts: [number, number, number][] = [
      [-hxB, -hy, -hzB], // 0: bot back left
      [hxB, -hy, -hzB],  // 1: bot back right
      [hxB, -hy, hzB],   // 2: bot front right
      [-hxB, -hy, hzB],  // 3: bot front left
      [-hxT, hy, -hzT],  // 4: top back left
      [hxT, hy, -hzT],   // 5: top back right
      [hxT, hy, hzT],    // 6: top front right
      [-hxT, hy, hzT],   // 7: top front left
    ];

    const vIdx: number[] = [];
    for (let i = 0; i < 8; i++) {
      _vA.set(localPts[i][0], localPts[i][1], localPts[i][2]);
      if (euler) _vA.applyEuler(euler);
      const isTop = i >= 4;
      const isFront = i === 2 || i === 3 || i === 6 || i === 7;
      const baseHex = isTop ? topColor : bCol;
      const colHex = isFront ? shadeHex(baseHex, frontBright) : shadeHex(baseHex, 0.92);
      vIdx.push(this.pushVert(bucket, cx + _vA.x, cy + _vA.y, cz + _vA.z, colHex));
    }

    // 6 faces (12 triangles), outward CCW winding
    // Front (+Z): 3, 2, 6, 7
    b.idx.push(vIdx[3], vIdx[2], vIdx[6], vIdx[3], vIdx[6], vIdx[7]);
    // Back (-Z): 1, 0, 4, 5
    b.idx.push(vIdx[1], vIdx[0], vIdx[4], vIdx[1], vIdx[4], vIdx[5]);
    // Right (+X): 2, 1, 5, 6
    b.idx.push(vIdx[2], vIdx[1], vIdx[5], vIdx[2], vIdx[5], vIdx[6]);
    // Left (-X): 0, 3, 7, 4
    b.idx.push(vIdx[0], vIdx[3], vIdx[7], vIdx[0], vIdx[7], vIdx[4]);
    // Top (+Y): 7, 6, 5, 4
    b.idx.push(vIdx[7], vIdx[6], vIdx[5], vIdx[7], vIdx[5], vIdx[4]);
    // Bottom (-Y): 0, 1, 2, 3
    b.idx.push(vIdx[0], vIdx[1], vIdx[2], vIdx[0], vIdx[2], vIdx[3]);

    return this;
  }

  /**
   * Add a low-poly Gouraud ellipsoid/sphere (great for heads, shoulder pads, boulders,
   * greenhouse domes, shroom caps, cactus bodies, rover wheels).
   */
  addEllipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    topColor: number,
    midColor: number,
    botColor: number,
    opts?: {
      radialSegs?: number;
      heightRings?: number;
      bucket?: PolyBucket;
      /** Optional hemisphere range: 0 = full sphere, 0.5 = upper dome */
      startRatio?: number;
      frontColor?: number;
      backColor?: number;
      /** Deterministic angular rock noise amplitude (0 = smooth) */
      jitter?: number;
      jitterSeed?: number;
    },
  ): this {
    const segs = opts?.radialSegs ?? 8;
    const hRings = opts?.heightRings ?? 5;
    const startRatio = opts?.startRatio ?? 0;
    const bucket = opts?.bucket ?? 'solid';
    const b = this.buckets[bucket];
    const jitter = opts?.jitter ?? 0;
    const seed = opts?.jitterSeed ?? 17;

    const cTop = new THREE.Color(topColor);
    const cMid = new THREE.Color(midColor);
    const cBot = new THREE.Color(botColor);
    const cFront = opts?.frontColor !== undefined ? new THREE.Color(opts.frontColor) : null;
    const cBack = opts?.backColor !== undefined ? new THREE.Color(opts.backColor) : null;

    const ringsIdx: number[][] = [];
    const phiStart = Math.PI * (1 - startRatio); // PI = south pole, PI/2 = equator
    const phiEnd = 0; // north pole

    const pseudoRand = (a: number, k: number) => {
      const s = Math.sin(a * 12.9898 + k * 78.233 + seed * 37.719) * 43758.5453;
      return (s - Math.floor(s)) * 2 - 1;
    };

    // Create intermediate rings (excluding exact poles so we can cleanly cap them)
    for (let r = 0; r <= hRings; r++) {
      const frac = r / hRings;
      const phi = phiStart + (phiEnd - phiStart) * frac;
      // Avoid degenerate 0-radius ring at exact poles
      if (phi < 0.02 || phi > Math.PI - 0.02) continue;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const yNorm = Math.max(0, Math.min(1, (cosP + 1) * 0.5));

      const row: number[] = [];
      for (let s = 0; s < segs; s++) {
        const theta = (s / segs) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        let jMult = 1;
        if (jitter > 0) {
          jMult += pseudoRand(s, r) * jitter;
        }

        const vx = cx + sinP * cosT * rx * jMult;
        const vy = cy + cosP * ry * jMult;
        const vz = cz + sinP * sinT * rz * jMult;

        if (yNorm >= 0.5) {
          _cTmpC.copy(cMid).lerp(cTop, (yNorm - 0.5) * 2);
        } else {
          _cTmpC.copy(cBot).lerp(cMid, yNorm * 2);
        }

        if (sinT > 0 && cFront) {
          _cTmpC.lerp(cFront, sinT * 0.48);
        } else if (sinT < 0 && cBack) {
          _cTmpC.lerp(cBack, -sinT * 0.5);
        } else {
          _cTmpC.multiplyScalar(1 + sinT * 0.07);
        }

        row.push(this.pushVertRgb(bucket, vx, vy, vz, _cTmpC.r, _cTmpC.g, _cTmpC.b));
      }
      ringsIdx.push(row);
    }

    // Stitch rings
    for (let r = 0; r < ringsIdx.length - 1; r++) {
      const low = ringsIdx[r];
      const high = ringsIdx[r + 1];
      for (let s = 0; s < segs; s++) {
        const sn = (s + 1) % segs;
        b.idx.push(low[s], high[s], high[sn], low[s], high[sn], low[sn]);
      }
    }

    // Top pole cap
    if (ringsIdx.length > 0) {
      const topRow = ringsIdx[ringsIdx.length - 1];
      const topPole = this.pushVert(bucket, cx, cy + ry, cz, topColor);
      for (let s = 0; s < segs; s++) {
        const sn = (s + 1) % segs;
        b.idx.push(topPole, topRow[sn], topRow[s]);
      }

      // Bottom cap (either south pole or flat dome floor)
      const botRow = ringsIdx[0];
      const botY = startRatio > 0.01 ? cy + Math.cos(phiStart) * ry : cy - ry;
      const botPole = this.pushVert(bucket, cx, botY, cz, botColor);
      for (let s = 0; s < segs; s++) {
        const sn = (s + 1) % segs;
        b.idx.push(botPole, botRow[s], botRow[sn]);
      }
    }

    return this;
  }

  /**
   * Add a 3D oriented low-poly spike/cone from base point to tip point.
   * Essential for iconic PS1/FF7 spiky hair tufts, crystal shards, agave spears, horns, and crags.
   */
  addConeSpike(
    base: [number, number, number],
    tip: [number, number, number],
    baseRadius: number,
    sides: number,
    baseColor: number,
    tipColor: number,
    opts?: {
      bucket?: PolyBucket;
      midColor?: number;
      midRadiusRatio?: number;
      capBase?: boolean;
    },
  ): this {
    const bucket = opts?.bucket ?? 'solid';
    const b = this.buckets[bucket];

    _vA.set(base[0], base[1], base[2]);
    _vB.set(tip[0], tip[1], tip[2]);
    _vAB.subVectors(_vB, _vA);
    const len = _vAB.length();
    if (len < 1e-5) return this;
    _vAB.divideScalar(len);

    // Orthonormal basis perpendicular to axis
    if (Math.abs(_vAB.dot(_up)) > 0.94) {
      _sideA.set(1, 0, 0).cross(_vAB).normalize();
    } else {
      _sideA.copy(_up).cross(_vAB).normalize();
    }
    _sideB.crossVectors(_vAB, _sideA).normalize();

    const baseRing: number[] = [];
    const midRing: number[] = [];
    const useMid = opts?.midColor !== undefined || opts?.midRadiusRatio !== undefined;
    const midRad = baseRadius * (opts?.midRadiusRatio ?? 0.56);
    const midColHex = opts?.midColor ?? baseColor;

    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const dx = (_sideA.x * ca + _sideB.x * sa);
      const dy = (_sideA.y * ca + _sideB.y * sa);
      const dz = (_sideA.z * ca + _sideB.z * sa);

      const shade = 0.9 + 0.14 * sa;
      baseRing.push(
        this.pushVert(
          bucket,
          base[0] + dx * baseRadius,
          base[1] + dy * baseRadius,
          base[2] + dz * baseRadius,
          shadeHex(baseColor, shade),
        ),
      );

      if (useMid) {
        midRing.push(
          this.pushVert(
            bucket,
            base[0] + _vAB.x * len * 0.45 + dx * midRad,
            base[1] + _vAB.y * len * 0.45 + dy * midRad,
            base[2] + _vAB.z * len * 0.45 + dz * midRad,
            shadeHex(midColHex, shade),
          ),
        );
      }
    }

    const tipIdx = this.pushVert(bucket, tip[0], tip[1], tip[2], tipColor);

    if (useMid) {
      for (let s = 0; s < sides; s++) {
        const sn = (s + 1) % sides;
        // Right-handed frame (_sideA, _sideB, _vAB): outward CCW winding is s -> sn -> nextRing
        b.idx.push(baseRing[s], baseRing[sn], midRing[sn], baseRing[s], midRing[sn], midRing[s]);
        b.idx.push(midRing[s], midRing[sn], tipIdx);
      }
    } else {
      for (let s = 0; s < sides; s++) {
        const sn = (s + 1) % sides;
        b.idx.push(baseRing[s], baseRing[sn], tipIdx);
      }
    }

    if (opts?.capBase !== false) {
      const botIdx = this.pushVert(bucket, base[0], base[1], base[2], shadeHex(baseColor, 0.75));
      for (let s = 0; s < sides; s++) {
        const sn = (s + 1) % sides;
        // Outward base cap faces -_vAB
        b.idx.push(botIdx, baseRing[sn], baseRing[s]);
      }
    }

    return this;
  }

  /**
   * Connect two 3D points with an N-sided tapered Gouraud tube/cylinder.
   * Great for gun barrels, rover axles, railings, pipes, antennae, tails, limbs.
   */
  addCylinderBetween(
    p0: [number, number, number],
    p1: [number, number, number],
    r0: number,
    r1: number,
    sides: number,
    col0: number,
    col1: number,
    opts?: { bucket?: PolyBucket; capEnds?: boolean },
  ): this {
    const bucket = opts?.bucket ?? 'solid';
    const b = this.buckets[bucket];

    _vA.set(p0[0], p0[1], p0[2]);
    _vB.set(p1[0], p1[1], p1[2]);
    _vAB.subVectors(_vB, _vA);
    const len = _vAB.length();
    if (len < 1e-5) return this;
    _vAB.divideScalar(len);

    if (Math.abs(_vAB.dot(_up)) > 0.94) {
      _sideA.set(1, 0, 0).cross(_vAB).normalize();
    } else {
      _sideA.copy(_up).cross(_vAB).normalize();
    }
    _sideB.crossVectors(_vAB, _sideA).normalize();

    const ring0: number[] = [];
    const ring1: number[] = [];

    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const dx = _sideA.x * ca + _sideB.x * sa;
      const dy = _sideA.y * ca + _sideB.y * sa;
      const dz = _sideA.z * ca + _sideB.z * sa;
      const shade = 0.92 + 0.12 * dy + 0.06 * dz;

      ring0.push(
        this.pushVert(bucket, p0[0] + dx * r0, p0[1] + dy * r0, p0[2] + dz * r0, shadeHex(col0, shade)),
      );
      ring1.push(
        this.pushVert(bucket, p1[0] + dx * r1, p1[1] + dy * r1, p1[2] + dz * r1, shadeHex(col1, shade)),
      );
    }

    for (let s = 0; s < sides; s++) {
      const sn = (s + 1) % sides;
      // Right-handed frame (_sideA, _sideB, _vAB): outward CCW winding
      b.idx.push(ring0[s], ring0[sn], ring1[sn], ring0[s], ring1[sn], ring1[s]);
    }

    if (opts?.capEnds !== false) {
      const c0 = this.pushVert(bucket, p0[0], p0[1], p0[2], shadeHex(col0, 0.8));
      const c1 = this.pushVert(bucket, p1[0], p1[1], p1[2], shadeHex(col1, 1.06));
      for (let s = 0; s < sides; s++) {
        const sn = (s + 1) % sides;
        b.idx.push(c0, ring0[sn], ring0[s]);
        b.idx.push(c1, ring1[s], ring1[sn]);
      }
    }

    return this;
  }

  /**
   * Sweep an elliptical/circular cross-section along an arbitrary 3D polyline or Catmull-Rom curve
   * using a rotation-minimizing parallel-transport frame (zero kinks or twists on 90° bends!).
   * Ideal for harness straps, hoses, curved limbs with elbows/knees, cables, collar rings, horns, tails.
   */
  addTubePath(
    controlPoints: TubePathPoint[],
    opts?: {
      radialSegs?: number;
      smooth?: boolean;
      subdivisions?: number;
      closed?: boolean;
      capStart?: boolean;
      capEnd?: boolean;
      topColor?: number;
      midColor?: number;
      botColor?: number;
      bucket?: PolyBucket;
    },
  ): this {
    if (controlPoints.length < 2) return this;
    const bucket = opts?.bucket ?? 'solid';
    const b = this.buckets[bucket];
    const sides = Math.max(4, Math.min(16, opts?.radialSegs ?? 8));
    const closed = Boolean(opts?.closed && controlPoints.length >= 3);
    const defaultCol = opts?.midColor ?? controlPoints[0].color ?? 0xcbd5e1;
    const topColHex = opts?.topColor ?? shadeHex(defaultCol, 1.15, 0.2);
    const botColHex = opts?.botColor ?? shadeHex(defaultCol, 0.72, -0.15);

    // Optional Catmull-Rom curve interpolation for organic smooth paths
    const samples: Array<{
      pos: THREE.Vector3;
      rx: number;
      rz: number;
      col: THREE.Color;
    }> = [];

    if (opts?.smooth && controlPoints.length >= 3) {
      const vecs = controlPoints.map((pt) => new THREE.Vector3(pt.x, pt.y, pt.z));
      const curve = new THREE.CatmullRomCurve3(vecs, closed, 'centripetal', 0.5);
      const totalSteps = Math.max(
        controlPoints.length * 2,
        Math.min(48, opts.subdivisions ?? controlPoints.length * 3),
      );
      const count = closed ? totalSteps : totalSteps + 1;
      for (let i = 0; i < count; i++) {
        const u = closed ? i / totalSteps : i / totalSteps;
        const pos = curve.getPoint(u);
        const fIdx = u * (closed ? controlPoints.length : controlPoints.length - 1);
        const i0 = Math.floor(fIdx) % controlPoints.length;
        const i1 = closed
          ? (i0 + 1) % controlPoints.length
          : Math.min(controlPoints.length - 1, i0 + 1);
        const frac = fIdx - Math.floor(fIdx);
        const p0 = controlPoints[i0];
        const p1 = controlPoints[i1];
        const rx0 = Math.max(0.004, p0.rx ?? p0.r ?? 0.04);
        const rx1 = Math.max(0.004, p1.rx ?? p1.r ?? 0.04);
        const rz0 = Math.max(0.004, p0.rz ?? p0.r ?? rx0);
        const rz1 = Math.max(0.004, p1.rz ?? p1.r ?? rx1);
        const c0 = new THREE.Color(p0.color ?? defaultCol);
        const c1 = new THREE.Color(p1.color ?? defaultCol);
        c0.lerp(c1, frac);
        samples.push({
          pos,
          rx: rx0 + (rx1 - rx0) * frac,
          rz: rz0 + (rz1 - rz0) * frac,
          col: c0,
        });
      }
    } else {
      for (const pt of controlPoints) {
        const rx = Math.max(0.004, pt.rx ?? pt.r ?? 0.04);
        const rz = Math.max(0.004, pt.rz ?? pt.r ?? rx);
        samples.push({
          pos: new THREE.Vector3(pt.x, pt.y, pt.z),
          rx,
          rz,
          col: new THREE.Color(pt.color ?? defaultCol),
        });
      }
    }

    if (samples.length < 2) return this;

    // Compute tangents & rotation-minimizing parallel-transport frames
    const nSamp = samples.length;
    const tangents: THREE.Vector3[] = [];
    for (let i = 0; i < nSamp; i++) {
      const prev = samples[closed ? (i - 1 + nSamp) % nSamp : Math.max(0, i - 1)].pos;
      const next = samples[closed ? (i + 1) % nSamp : Math.min(nSamp - 1, i + 1)].pos;
      const t = new THREE.Vector3().subVectors(next, prev);
      if (t.lengthSq() < 1e-8) {
        t.set(0, 1, 0);
      } else {
        t.normalize();
      }
      tangents.push(t);
    }

    const normals: THREE.Vector3[] = [];
    const binormals: THREE.Vector3[] = [];
    const n0 = new THREE.Vector3();
    if (Math.abs(tangents[0].dot(_up)) > 0.92) {
      n0.set(1, 0, 0).cross(tangents[0]).normalize();
    } else {
      n0.copy(_up).cross(tangents[0]).normalize();
    }
    normals.push(n0);
    binormals.push(new THREE.Vector3().crossVectors(tangents[0], n0).normalize());

    const qStep = new THREE.Quaternion();
    for (let i = 1; i < nSamp; i++) {
      const prevT = tangents[i - 1];
      const currT = tangents[i];
      const prevN = normals[i - 1];
      const dot = Math.max(-1, Math.min(1, prevT.dot(currT)));
      let currN: THREE.Vector3;
      if (dot < 0.9999 && dot > -0.9999) {
        const rotAxis = new THREE.Vector3().crossVectors(prevT, currT).normalize();
        qStep.setFromAxisAngle(rotAxis, Math.acos(dot));
        currN = prevN.clone().applyQuaternion(qStep).normalize();
      } else {
        currN = prevN.clone();
      }
      // Re-orthogonalize against currT
      currN.addScaledVector(currT, -currN.dot(currT)).normalize();
      normals.push(currN);
      binormals.push(new THREE.Vector3().crossVectors(currT, currN).normalize());
    }

    const cTop = new THREE.Color(topColHex);
    const cBot = new THREE.Color(botColHex);
    const ringIndices: number[][] = [];

    for (let i = 0; i < nSamp; i++) {
      const sp = samples[i];
      const N = normals[i];
      const B = binormals[i];
      const row: number[] = [];

      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const ox = N.x * ca * sp.rx + B.x * sa * sp.rz;
        const oy = N.y * ca * sp.rx + B.y * sa * sp.rz;
        const oz = N.z * ca * sp.rx + B.z * sa * sp.rz;

        // Vertical & front Gouraud shading around tube circumference
        const ny = N.y * ca + B.y * sa;
        const nz = N.z * ca + B.z * sa;
        _cTmpC.copy(sp.col);
        if (ny > 0) _cTmpC.lerp(cTop, ny * 0.35);
        else _cTmpC.lerp(cBot, -ny * 0.35);
        _cTmpC.multiplyScalar(1 + nz * 0.06);

        row.push(
          this.pushVertRgb(
            bucket,
            sp.pos.x + ox,
            sp.pos.y + oy,
            sp.pos.z + oz,
            Math.min(1, _cTmpC.r),
            Math.min(1, _cTmpC.g),
            Math.min(1, _cTmpC.b),
          ),
        );
      }
      ringIndices.push(row);
    }

    const segCount = closed ? nSamp : nSamp - 1;
    for (let i = 0; i < segCount; i++) {
      const r0 = ringIndices[i];
      const r1 = ringIndices[(i + 1) % nSamp];
      for (let s = 0; s < sides; s++) {
        const sn = (s + 1) % sides;
        // Frame (N, B, T) is right-handed -> outward CCW winding
        b.idx.push(r0[s], r0[sn], r1[sn], r0[s], r1[sn], r1[s]);
      }
    }

    if (!closed && opts?.capStart !== false) {
      const sp0 = samples[0];
      const cStart = this.pushVertRgb(
        bucket,
        sp0.pos.x,
        sp0.pos.y,
        sp0.pos.z,
        sp0.col.r * 0.85,
        sp0.col.g * 0.85,
        sp0.col.b * 0.85,
      );
      const r0 = ringIndices[0];
      for (let s = 0; s < sides; s++) {
        const sn = (s + 1) % sides;
        b.idx.push(cStart, r0[sn], r0[s]);
      }
    }
    if (!closed && opts?.capEnd !== false) {
      const spE = samples[nSamp - 1];
      const cEnd = this.pushVertRgb(
        bucket,
        spE.pos.x,
        spE.pos.y,
        spE.pos.z,
        Math.min(1, spE.col.r * 1.05),
        Math.min(1, spE.col.g * 1.05),
        Math.min(1, spE.col.b * 1.05),
      );
      const rE = ringIndices[nSamp - 1];
      for (let s = 0; s < sides; s++) {
        const sn = (s + 1) % sides;
        b.idx.push(cEnd, rE[s], rE[sn]);
      }
    }

    return this;
  }

  /**
   * Extrude an arbitrary 2D polygon / compound path (with optional holes & chamfered bevel!)
   * into a crisp untextured low-poly Gouraud 3D solid.
   * Ideal for beveled backpacks, chest control panels, ear-pods, visors, knee armor, boot soles, badges, blades.
   */
  addExtrudedPath(
    contour2D: Array<[number, number]>,
    depth: number,
    topColor: number,
    midColor: number,
    botColor: number,
    opts?: {
      holes?: Array<Array<[number, number]>>;
      bevel?: number;
      axis?: 'z' | 'y' | 'x';
      cx?: number;
      cy?: number;
      cz?: number;
      rotX?: number;
      rotY?: number;
      rotZ?: number;
      bucket?: PolyBucket;
    },
  ): this {
    if (contour2D.length < 3) return this;
    const bucket = opts?.bucket ?? 'solid';
    const b = this.buckets[bucket];
    const axis = opts?.axis ?? 'z';
    const cx = opts?.cx ?? 0;
    const cy = opts?.cy ?? 0;
    const cz = opts?.cz ?? 0;
    const d = Math.max(0.008, depth);
    const bevel = Math.max(0, Math.min(d * 0.35, opts?.bevel ?? 0));
    const euler =
      opts?.rotX || opts?.rotY || opts?.rotZ
        ? new THREE.Euler(opts.rotX ?? 0, opts.rotY ?? 0, opts.rotZ ?? 0, 'YXZ')
        : null;

    // Ensure outer contour is CCW in 2D (positive signed area)
    const ensureOrientation = (pts: Array<[number, number]>, wantCCW: boolean): THREE.Vector2[] => {
      const vecs = pts.map(([u, v]) => new THREE.Vector2(u, v));
      const area = THREE.ShapeUtils.area(vecs);
      if ((wantCCW && area < 0) || (!wantCCW && area > 0)) {
        vecs.reverse();
      }
      return vecs;
    };

    const outer = ensureOrientation(contour2D, true);
    const holeLoops = (opts?.holes ?? [])
      .filter((h) => h.length >= 3)
      .map((h) => ensureOrientation(h, false));

    // Compute 2D centroid & Y bounds for Gouraud gradient + bevel inset
    let minV = Infinity;
    let maxV = -Infinity;
    let avgU = 0;
    let avgV = 0;
    for (const p of outer) {
      if (p.y < minV) minV = p.y;
      if (p.y > maxV) maxV = p.y;
      avgU += p.x;
      avgV += p.y;
    }
    avgU /= outer.length;
    avgV /= outer.length;
    const spanV = Math.max(0.001, maxV - minV);

    // Map local (u, v, w) to 3D world space depending on extrusion axis
    const mapPoint = (u: number, v: number, w: number): [number, number, number] => {
      let lx: number;
      let ly: number;
      let lz: number;
      if (axis === 'y') {
        lx = u;
        ly = w;
        lz = -v;
      } else if (axis === 'x') {
        lx = w;
        ly = v;
        lz = -u;
      } else {
        lx = u;
        ly = v;
        lz = w;
      }
      if (euler) {
        _vA.set(lx, ly, lz).applyEuler(euler);
        return [cx + _vA.x, cy + _vA.y, cz + _vA.z];
      }
      return [cx + lx, cy + ly, cz + lz];
    };

    const cTop = new THREE.Color(topColor);
    const cMid = new THREE.Color(midColor);
    const cBot = new THREE.Color(botColor);

    const pushLocalVert = (u: number, v: number, w: number, faceBoost = 1.0): number => {
      const [wx, wy, wz] = mapPoint(u, v, w);
      const yNorm =
        axis === 'y'
          ? Math.max(0, Math.min(1, (w + d * 0.5) / d))
          : Math.max(0, Math.min(1, (v - minV) / spanV));
      if (yNorm >= 0.5) {
        _cTmpC.copy(cMid).lerp(cTop, (yNorm - 0.5) * 2);
      } else {
        _cTmpC.copy(cBot).lerp(cMid, yNorm * 2);
      }
      _cTmpC.multiplyScalar(faceBoost);
      return this.pushVertRgb(
        bucket,
        wx,
        wy,
        wz,
        Math.min(1, _cTmpC.r),
        Math.min(1, _cTmpC.g),
        Math.min(1, _cTmpC.b),
      );
    };

    // Optional bevel inset loop for outer contour (only when no holes for rock-solid topology)
    const insetLoop = (pts: THREE.Vector2[], amount: number): THREE.Vector2[] => {
      if (amount <= 1e-5) return pts;
      return pts.map((p) => {
        const du = p.x - avgU;
        const dv = p.y - avgV;
        const dist = Math.hypot(du, dv);
        if (dist <= amount * 1.4) return p.clone();
        const scale = (dist - amount) / dist;
        return new THREE.Vector2(avgU + du * scale, avgV + dv * scale);
      });
    };

    const useBevel = bevel > 0.002 && holeLoops.length === 0;
    const halfD = d * 0.5;
    const innerD = useBevel ? halfD - bevel : halfD;
    const capOuter = useBevel ? insetLoop(outer, bevel * 0.85) : outer;

    // Triangulate front (+w) and back (-w) caps using Three.js Earcut triangulator
    const faces = THREE.ShapeUtils.triangulateShape(capOuter, holeLoops);
    const allCapPts: THREE.Vector2[] = [...capOuter];
    for (const h of holeLoops) allCapPts.push(...h);

    const frontCapIdx = allCapPts.map((p) => pushLocalVert(p.x, p.y, halfD, 1.07));
    const backCapIdx = allCapPts.map((p) => pushLocalVert(p.x, p.y, -halfD, 0.86));

    // Front cap (+w normal): CCW in (u,v) -> (a, b, c)
    // Back cap (-w normal): CW in (u,v) -> (a, c, b)
    for (const [f0, f1, f2] of faces) {
      b.idx.push(frontCapIdx[f0], frontCapIdx[f1], frontCapIdx[f2]);
      b.idx.push(backCapIdx[f0], backCapIdx[f2], backCapIdx[f1]);
    }

    // Side walls (and optional bevel chamfers)
    const stitchLoopWall = (
      loopA: THREE.Vector2[],
      wA: number,
      loopB: THREE.Vector2[],
      wB: number,
      boostA: number,
      boostB: number,
    ) => {
      const n = loopA.length;
      const idxA = loopA.map((p) => pushLocalVert(p.x, p.y, wA, boostA));
      const idxB = loopB.map((p) => pushLocalVert(p.x, p.y, wB, boostB));
      // For CCW outer loop moving from back (-w) to front (+w):
      // edge along loop is T, extrusion +w is W -> outward normal is T × W -> (a0, a1, b1, a0, b1, b0)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        b.idx.push(idxA[i], idxA[j], idxB[j], idxA[i], idxB[j], idxB[i]);
      }
    };

    if (useBevel) {
      stitchLoopWall(capOuter, -halfD, outer, -innerD, 0.88, 0.94);
      stitchLoopWall(outer, -innerD, outer, innerD, 0.94, 1.0);
      stitchLoopWall(outer, innerD, capOuter, halfD, 1.0, 1.07);
    } else {
      stitchLoopWall(outer, -halfD, outer, halfD, 0.9, 1.04);
      for (const h of holeLoops) {
        // Hole loop is already CW, so same winding formula faces inward into the hole!
        stitchLoopWall(h, -halfD, h, halfD, 0.82, 0.92);
      }
    }

    return this;
  }

  /**
   * Add a chamfered / beveled low-poly box (classic Blender low-poly aesthetic for backpacks,
   * chest control units, helmets, armor plates, boots, and sci-fi crates).
   */
  addBeveledBox(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    bevel: number,
    topColor: number,
    midColor: number,
    botColor: number,
    opts?: {
      rotX?: number;
      rotY?: number;
      rotZ?: number;
      bucket?: PolyBucket;
    },
  ): this {
    const hx = Math.max(0.01, sx * 0.5);
    const hy = Math.max(0.01, sy * 0.5);
    const c = Math.max(0.004, Math.min(bevel, hx * 0.42, hy * 0.42, sz * 0.32));
    // Octagonal chamfered rectangle contour (CCW)
    const contour: Array<[number, number]> = [
      [-hx + c, -hy],
      [hx - c, -hy],
      [hx, -hy + c],
      [hx, hy - c],
      [hx - c, hy],
      [-hx + c, hy],
      [-hx, hy - c],
      [-hx, -hy + c],
    ];
    return this.addExtrudedPath(contour, sz, topColor, midColor, botColor, {
      bevel: c,
      axis: 'z',
      cx,
      cy,
      cz,
      rotX: opts?.rotX,
      rotY: opts?.rotY,
      rotZ: opts?.rotZ,
      bucket: opts?.bucket,
    });
  }

  /**
   * Add a double-sided arched low-poly botanical frond/blade (great for Mars ferns, agave, plumes).
   */
  addLeafFrond(
    origin: [number, number, number],
    yaw: number,
    length: number,
    maxWidth: number,
    archHeight: number,
    tipDrop: number,
    rootColor: number,
    midColor: number,
    tipColor: number,
    bucket: PolyBucket = 'solid',
  ): this {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    // Forward direction along yaw, Right perpendicular
    const fx = cosY;
    const fz = sinY;
    const rx = -sinY;
    const rz = cosY;

    const ox = origin[0];
    const oy = origin[1];
    const oz = origin[2];

    const pBase: [number, number, number] = [ox, oy, oz];
    const pMidL: [number, number, number] = [
      ox + fx * length * 0.45 - rx * maxWidth * 0.5,
      oy + archHeight * 0.85,
      oz + fz * length * 0.45 - rz * maxWidth * 0.5,
    ];
    const pMidC: [number, number, number] = [
      ox + fx * length * 0.48,
      oy + archHeight,
      oz + fz * length * 0.48,
    ];
    const pMidR: [number, number, number] = [
      ox + fx * length * 0.45 + rx * maxWidth * 0.5,
      oy + archHeight * 0.85,
      oz + fz * length * 0.45 + rz * maxWidth * 0.5,
    ];
    const pTip: [number, number, number] = [
      ox + fx * length,
      oy + archHeight - tipDrop,
      oz + fz * length,
    ];

    const cMidEdge = shadeHex(midColor, 0.86);
    const cTipDark = shadeHex(tipColor, 0.92);

    // Top surface (creased V-ridge for sculptural depth)
    this.addTri(pBase, rootColor, pMidC, midColor, pMidL, cMidEdge, bucket);
    this.addTri(pBase, rootColor, pMidR, cMidEdge, pMidC, midColor, bucket);
    this.addTri(pMidL, cMidEdge, pMidC, midColor, pTip, tipColor, bucket);
    this.addTri(pMidC, midColor, pMidR, cMidEdge, pTip, tipColor, bucket);

    // Underside surface (darker Gouraud shade so fronds look solid from all angles without DoubleSide artifacts)
    const cRootBot = shadeHex(rootColor, 0.65);
    const cMidBot = shadeHex(midColor, 0.68);
    this.addTri(pBase, cRootBot, pMidL, cMidBot, pMidC, cMidBot, bucket);
    this.addTri(pBase, cRootBot, pMidC, cMidBot, pMidR, cMidBot, bucket);
    this.addTri(pMidL, cMidBot, pTip, cTipDark, pMidC, cMidBot, bucket);
    this.addTri(pMidC, cMidBot, pTip, cTipDark, pMidR, cMidBot, bucket);

    return this;
  }

  /** Export finalized Float32/Uint32 buffers for instancing/chunk merging or direct mesh creation. */
  buildBuffers(): PolyBuildResult {
    const solid = finalizeBucket(this.buckets.solid, true);
    const emissive = finalizeBucket(this.buckets.emissive, false);
    const glass = finalizeBucket(this.buckets.glass, false);
    const triangleCount =
      (solid?.triangleCount ?? 0) + (emissive?.triangleCount ?? 0) + (glass?.triangleCount ?? 0);
    return { solid, emissive, glass, triangleCount };
  }

  /** Build directly into a Three.js Group of untextured Gouraud-shaded Meshes. */
  buildGroup(opts?: {
    materials?: {
      solid: THREE.MeshLambertMaterial;
      emissive: THREE.MeshLambertMaterial;
      glass?: THREE.MeshLambertMaterial;
    };
    castShadow?: boolean;
    receiveShadow?: boolean;
    name?: string;
  }): { group: THREE.Group; meshes: THREE.Mesh[]; triangleCount: number } {
    const buffers = this.buildBuffers();
    const mats = opts?.materials ?? createRigGouraudMaterials();
    const group = new THREE.Group();
    if (opts?.name) group.name = opts.name;

    const meshes: THREE.Mesh[] = [];
    const cast = opts?.castShadow ?? true;
    const recv = opts?.receiveShadow ?? true;

    if (buffers.solid) {
      const mesh = new THREE.Mesh(bucketDataToGeometry(buffers.solid), mats.solid);
      mesh.castShadow = cast;
      mesh.receiveShadow = recv;
      group.add(mesh);
      meshes.push(mesh);
    }
    if (buffers.emissive) {
      const mesh = new THREE.Mesh(bucketDataToGeometry(buffers.emissive), mats.emissive);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      group.add(mesh);
      meshes.push(mesh);
    }
    if (buffers.glass) {
      const glassMat =
        mats.glass ??
        createGouraudMaterial({
          emissive: 0x3b8ea5,
          emissiveIntensity: 0.25,
          transparent: true,
          opacity: 0.56,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
      const mesh = new THREE.Mesh(bucketDataToGeometry(buffers.glass), glassMat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      group.add(mesh);
      meshes.push(mesh);
    }

    return { group, meshes, triangleCount: buffers.triangleCount };
  }
}

/**
 * Append a pre-built PolyBucketData into a mutable chunk accumulator with position, Y rotation,
 * uniform scale, and optional color tint multiplier.
 * Enables single-draw-call merged low-poly Gouraud flora/rocks/props per terrain chunk.
 */
export interface ChunkPolyAccumulator {
  pos: number[];
  norm: number[];
  col: number[];
  idx: number[];
}

export function createChunkPolyAccumulator(): ChunkPolyAccumulator {
  return { pos: [], norm: [], col: [], idx: [] };
}

export function appendPolyBucketToChunk(
  acc: ChunkPolyAccumulator,
  data: PolyBucketData,
  tx: number,
  ty: number,
  tz: number,
  rotY: number,
  scale: number,
  tintR = 1,
  tintG = 1,
  tintB = 1,
): void {
  const baseVertex = acc.pos.length / 3;
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const p = data.positions;
  const n = data.normals;
  const c = data.colors;
  const vCount = p.length / 3;

  for (let i = 0; i < vCount; i++) {
    const px = p[i * 3] * scale;
    const py = p[i * 3 + 1] * scale;
    const pz = p[i * 3 + 2] * scale;

    acc.pos.push(
      tx + px * cosY + pz * sinY,
      ty + py,
      tz - px * sinY + pz * cosY,
    );

    const nx = n[i * 3];
    const ny = n[i * 3 + 1];
    const nz = n[i * 3 + 2];
    acc.norm.push(
      nx * cosY + nz * sinY,
      ny,
      -nx * sinY + nz * cosY,
    );

    acc.col.push(
      Math.min(1, c[i * 3] * tintR),
      Math.min(1, c[i * 3 + 1] * tintG),
      Math.min(1, c[i * 3 + 2] * tintB),
    );
  }

  const idx = data.indices;
  for (let i = 0; i < idx.length; i++) {
    acc.idx.push(baseVertex + idx[i]);
  }
}

export function finalizeChunkPolyAccumulator(acc: ChunkPolyAccumulator): THREE.BufferGeometry | null {
  if (acc.idx.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(acc.col, 3));
  geo.setIndex(acc.idx);
  geo.computeBoundingSphere();
  return geo;
}
