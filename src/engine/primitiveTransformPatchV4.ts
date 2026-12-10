import * as THREE from 'three';
import type { V4MeshPart } from './v4MeshEngine';

export type GizmoMode = 'translate' | 'rotate' | 'scale';

export interface GizmoTransformDelta {
  mode: GizmoMode;
  /** Translation delta in author-space meters (already un-rotated from bone pose). */
  deltaPos: [number, number, number];
  /** Rotation delta quaternion in author space (XYZW). */
  deltaQuat: [number, number, number, number];
  /** Scale multiplier along author X/Y/Z axes. */
  deltaScale: [number, number, number];
}

function round3(v: number): number {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
}

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function parseScaleTuple(s: V4MeshPart['scale']): [number, number, number] {
  if (Array.isArray(s) && s.length >= 3) {
    return [num(s[0], 1), num(s[1], 1), num(s[2], 1)];
  }
  return [1, 1, 1];
}

function composeEulerXYZ(
  cur: [number, number, number],
  deltaQuatTuple: [number, number, number, number],
): [number, number, number] {
  const qCur = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(cur[0], cur[1], cur[2], 'XYZ'),
  );
  const qDelta = new THREE.Quaternion(
    deltaQuatTuple[0],
    deltaQuatTuple[1],
    deltaQuatTuple[2],
    deltaQuatTuple[3],
  );
  const qNext = qDelta.multiply(qCur).normalize();
  const eNext = new THREE.Euler().setFromQuaternion(qNext, 'XYZ');
  return [round3(eNext.x), round3(eNext.y), round3(eNext.z)];
}

function hasAnyTransformPos(p: V4MeshPart): boolean {
  return Boolean(p.pos && p.pos.length === 3);
}

function currentPos(p: V4MeshPart): [number, number, number] {
  if (p.pos && p.pos.length === 3) return [num(p.pos[0], 0), num(p.pos[1], 0), num(p.pos[2], 0)];
  return [num(p.cx, 0), num(p.cy, 0), num(p.cz, 0)];
}

/**
 * Applies a 3D Gizmo drag delta (translate / rotate / scale) directly to a V4 mesh part,
 * mutating its natural JSON geometry fields (`cx/cy/cz`, `x0/y0/z0..x1/y1/z1`,
 * `sx/sy/sz`, `points`, `rings`, `rotX/Y/Z`, ...) whenever possible so the blueprint JSON
 * stays clean and readable. Falls back to the generic `pos/rot/scale` transform otherwise.
 */
export function applyGizmoDeltaToV4Part(
  part: V4MeshPart,
  delta: GizmoTransformDelta,
): V4MeshPart {
  const [dx, dy, dz] = delta.deltaPos;
  const [dsx, dsy, dsz] = delta.deltaScale;
  const qDelta = new THREE.Quaternion(
    delta.deltaQuat[0],
    delta.deltaQuat[1],
    delta.deltaQuat[2],
    delta.deltaQuat[3],
  );

  // ---------- 1. TRANSLATE ----------
  if (delta.mode === 'translate') {
    if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4 && Math.abs(dz) < 1e-4) return part;

    // Tube: translate control points directly
    if (part.kind === 'tube' && Array.isArray(part.points) && !hasAnyTransformPos(part)) {
      return {
        ...part,
        points: part.points.map((pt) => ({
          ...pt,
          x: round3(num(pt.x, 0) + dx),
          y: round3(num(pt.y, 0) + dy),
          z: round3(num(pt.z, 0) + dz),
        })),
      };
    }

    // Cylinder / cone: translate both endpoints
    if ((part.kind === 'cylinder' || part.kind === 'cone') && !hasAnyTransformPos(part)) {
      return {
        ...part,
        x0: round3(num(part.x0, 0) + dx),
        y0: round3(num(part.y0, 0) + dy),
        z0: round3(num(part.z0, 0) + dz),
        x1: round3(num(part.x1, 0) + dx),
        y1: round3(num(part.y1, 0) + dy),
        z1: round3(num(part.z1, 0) + dz),
      };
    }

    // Tapered box: y0 + center x/z
    if (part.kind === 'taperedBox' && !hasAnyTransformPos(part)) {
      return {
        ...part,
        cx: round3(num(part.cx, 0) + dx),
        y0: round3(num(part.y0, 0) + dy),
        cz: round3(num(part.cz, 0) + dz),
      };
    }

    // Lathe: center x/z + ring y
    if (part.kind === 'lathe' && !hasAnyTransformPos(part)) {
      return {
        ...part,
        cx: round3(num(part.cx, 0) + dx),
        cz: round3(num(part.cz, 0) + dz),
        rings: part.rings?.map((r) => ({
          ...r,
          y: round3(num(r.y, 0) + dy),
        })),
      };
    }

    // Frond: origin point
    if (part.kind === 'frond' && !hasAnyTransformPos(part)) {
      return {
        ...part,
        x0: round3(num(part.x0, 0) + dx),
        y0: round3(num(part.y0, 0) + dy),
        z0: round3(num(part.z0, 0) + dz),
      };
    }

    // Primitives with a natural center field
    if (
      (part.kind === 'box' ||
        part.kind === 'roundedBox' ||
        part.kind === 'beveledBox' ||
        part.kind === 'ellipsoid' ||
        part.kind === 'capsule' ||
        part.kind === 'extrude') &&
      !hasAnyTransformPos(part) &&
      (part.cx !== undefined || part.cy !== undefined || part.cz !== undefined)
    ) {
      const [cx, cy, cz] = currentPos(part);
      return {
        ...part,
        cx: round3(cx + dx),
        cy: round3(cy + dy),
        cz: round3(cz + dz),
      };
    }

    // Generic fallback: transform.pos
    const [cx, cy, cz] = currentPos(part);
    return {
      ...part,
      pos: [round3(cx + dx), round3(cy + dy), round3(cz + dz)],
    };
  }

  // ---------- 2. ROTATE ----------
  if (delta.mode === 'rotate') {
    const angle = 2 * Math.acos(Math.min(1, Math.abs(qDelta.w)));
    if (angle < 1e-4) return part;

    // Tube: rotate control points around their centroid
    if (part.kind === 'tube' && Array.isArray(part.points) && part.points.length >= 2) {
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (const pt of part.points) {
        cx += num(pt.x, 0);
        cy += num(pt.y, 0);
        cz += num(pt.z, 0);
      }
      cx /= part.points.length;
      cy /= part.points.length;
      cz /= part.points.length;
      const v = new THREE.Vector3();
      return {
        ...part,
        points: part.points.map((pt) => {
          v.set(num(pt.x, 0) - cx, num(pt.y, 0) - cy, num(pt.z, 0) - cz).applyQuaternion(qDelta);
          return {
            ...pt,
            x: round3(v.x + cx),
            y: round3(v.y + cy),
            z: round3(v.z + cz),
          };
        }),
      };
    }

    // Cylinder / cone: rotate endpoints around midpoint
    if (part.kind === 'cylinder' || part.kind === 'cone') {
      const mx = (num(part.x0, 0) + num(part.x1, 0)) * 0.5;
      const my = (num(part.y0, 0) + num(part.y1, 0)) * 0.5;
      const mz = (num(part.z0, 0) + num(part.z1, 0)) * 0.5;
      const p0 = new THREE.Vector3(num(part.x0, 0) - mx, num(part.y0, 0) - my, num(part.z0, 0) - mz)
        .applyQuaternion(qDelta);
      const p1 = new THREE.Vector3(num(part.x1, 0) - mx, num(part.y1, 0) - my, num(part.z1, 0) - mz)
        .applyQuaternion(qDelta);
      return {
        ...part,
        x0: round3(p0.x + mx),
        y0: round3(p0.y + my),
        z0: round3(p0.z + mz),
        x1: round3(p1.x + mx),
        y1: round3(p1.y + my),
        z1: round3(p1.z + mz),
      };
    }

    // If part already uses transform.rot, keep using it
    if (part.rot && part.rot.length === 3) {
      const curRot: [number, number, number] = [num(part.rot[0], 0), num(part.rot[1], 0), num(part.rot[2], 0)];
      const nextRot = composeEulerXYZ(curRot, delta.deltaQuat);
      return { ...part, rot: nextRot };
    }

    // Standard primitives support rotX/rotY/rotZ cleanly
    const curRot: [number, number, number] = [num(part.rotX, 0), num(part.rotY, 0), num(part.rotZ, 0)];
    const nextRot = composeEulerXYZ(curRot, delta.deltaQuat);
    return { ...part, rotX: nextRot[0], rotY: nextRot[1], rotZ: nextRot[2] };
  }

  // ---------- 3. SCALE ----------
  const safeSx = Math.max(0.05, Math.min(8, dsx));
  const safeSy = Math.max(0.05, Math.min(8, dsy));
  const safeSz = Math.max(0.05, Math.min(8, dsz));
  if (
    Math.abs(safeSx - 1) < 1e-4 &&
    Math.abs(safeSy - 1) < 1e-4 &&
    Math.abs(safeSz - 1) < 1e-4
  ) {
    return part;
  }

  const radialScale = Math.sqrt(safeSx * safeSz);
  const avgScale = Math.cbrt(safeSx * safeSy * safeSz);

  // Box family
  if (part.kind === 'box' || part.kind === 'roundedBox' || part.kind === 'beveledBox') {
    const cur = part.sx !== undefined || part.sy !== undefined || part.sz !== undefined;
    if (cur || part.w === undefined) {
      return {
        ...part,
        sx: round3(Math.max(0.008, num(part.sx, 0.3) * safeSx)),
        sy: round3(Math.max(0.008, num(part.sy, 0.3) * safeSy)),
        sz: round3(Math.max(0.008, num(part.sz, 0.3) * safeSz)),
      };
    }
    return {
      ...part,
      w: round3(Math.max(0.008, num(part.w, 0.4) * safeSx)),
      h: round3(Math.max(0.008, num(part.h, 0.4) * safeSy)),
      d: round3(Math.max(0.008, num(part.d, 0.4) * safeSz)),
    };
  }

  // Ellipsoid
  if (part.kind === 'ellipsoid') {
    return {
      ...part,
      rx: round3(Math.max(0.008, num(part.rx, 0.25) * safeSx)),
      ry: round3(Math.max(0.008, num(part.ry, 0.25) * safeSy)),
      rz: round3(Math.max(0.008, num(part.rz, 0.25) * safeSz)),
    };
  }

  // Capsule
  if (part.kind === 'capsule') {
    return {
      ...part,
      radius: round3(Math.max(0.008, num(part.radius ?? part.r, 0.12) * radialScale)),
      length: round3(Math.max(0.01, num(part.length, 0.35) * safeSy)),
    };
  }

  // Tapered box
  if (part.kind === 'taperedBox') {
    const oldH = Math.max(0.01, num(part.h, 0.2));
    const nextH = round3(Math.max(0.01, oldH * safeSy));
    return {
      ...part,
      y0: round3(num(part.y0, 0) + (oldH - nextH) * 0.5),
      wBot: round3(Math.max(0.008, num(part.wBot, 0.4) * safeSx)),
      wTop: round3(Math.max(0.008, num(part.wTop, 0.3) * safeSx)),
      dBot: round3(Math.max(0.008, num(part.dBot, 0.4) * safeSz)),
      dTop: round3(Math.max(0.008, num(part.dTop, 0.3) * safeSz)),
      h: nextH,
    };
  }

  // Cylinder / cone
  if (part.kind === 'cylinder' || part.kind === 'cone') {
    const mx = (num(part.x0, 0) + num(part.x1, 0)) * 0.5;
    const my = (num(part.y0, 0) + num(part.y1, 0)) * 0.5;
    const mz = (num(part.z0, 0) + num(part.z1, 0)) * 0.5;
    const out: V4MeshPart = {
      ...part,
      x0: round3(mx + (num(part.x0, 0) - mx) * safeSx),
      y0: round3(my + (num(part.y0, 0) - my) * safeSy),
      z0: round3(mz + (num(part.z0, 0) - mz) * safeSz),
      x1: round3(mx + (num(part.x1, 0) - mx) * safeSx),
      y1: round3(my + (num(part.y1, 0) - my) * safeSy),
      z1: round3(mz + (num(part.z1, 0) - mz) * safeSz),
    };
    if (part.kind === 'cylinder') {
      out.rTop = round3(Math.max(0.004, num(part.rTop, 0.06) * radialScale));
      out.rBot = round3(Math.max(0.004, num(part.rBot, 0.06) * radialScale));
    } else {
      out.r = round3(Math.max(0.004, num(part.r, 0.08) * radialScale));
    }
    return out;
  }

  // Tube
  if (part.kind === 'tube' && Array.isArray(part.points) && part.points.length >= 2) {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const pt of part.points) {
      cx += num(pt.x, 0);
      cy += num(pt.y, 0);
      cz += num(pt.z, 0);
    }
    cx /= part.points.length;
    cy /= part.points.length;
    cz /= part.points.length;
    return {
      ...part,
      points: part.points.map((pt) => ({
        ...pt,
        x: round3(cx + (num(pt.x, 0) - cx) * safeSx),
        y: round3(cy + (num(pt.y, 0) - cy) * safeSy),
        z: round3(cz + (num(pt.z, 0) - cz) * safeSz),
        ...(pt.r !== undefined ? { r: round3(Math.max(0.004, pt.r * avgScale)) } : {}),
        ...(pt.rx !== undefined ? { rx: round3(Math.max(0.004, pt.rx * safeSx)) } : {}),
        ...(pt.rz !== undefined ? { rz: round3(Math.max(0.004, pt.rz * safeSz)) } : {}),
      })),
    };
  }

  // Lathe rings
  if (part.kind === 'lathe' && Array.isArray(part.rings)) {
    return {
      ...part,
      rings: part.rings.map((r) => ({
        ...r,
        rx: round3(Math.max(0.004, num(r.rx, 0.2) * safeSx)),
        rz: round3(Math.max(0.004, num(r.rz ?? r.rx, 0.2) * safeSz)),
      })),
    };
  }

  // Frond: scale length/width
  if (part.kind === 'frond') {
    return {
      ...part,
      length: round3(Math.max(0.02, num(part.length, 0.8) * Math.max(safeSx, safeSz))),
      width: round3(Math.max(0.01, num(part.width, 0.28) * avgScale)),
    };
  }

  // Generic transform.scale fallback
  const [csx, csy, csz] = parseScaleTuple(part.scale);
  return {
    ...part,
    scale: [
      round3(Math.max(0.05, csx * safeSx)),
      round3(Math.max(0.05, csy * safeSy)),
      round3(Math.max(0.05, csz * safeSz)),
    ],
  };
}
