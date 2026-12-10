export const CAVE_GRID_SIZE = 32;
export const WORLD_SURFACE_BASE_H = 64; // skala elevasi 0..255 (64 = tanah dasar lama 2)

export interface CavePortalLocal {
  id: string;
  lx: number; // 0..gridSize-1
  lz: number; // 0..gridSize-1
  dirX: number; // unit vector pointing INWARD into the cave
  dirZ: number;
}

export interface CustomCavePlacement {
  id: string;
  name: string;
  originX: number; // World X center of the cave grid
  originZ: number; // World Z center of the cave grid
  gridSize: number;
  cells: number[]; // gridSize * gridSize grayscale values 0..255 (255 = solid unpainted wall/pillar)
  portals: CavePortalLocal[];
  decorDensity: number; // 0..1
}

export interface CompiledCustomCave {
  placement: CustomCavePlacement;
  half: number;
  // Per-cell classification: 0 = exterior/boundary rock, 1 = painted cave interior, 2 = interior rock pillar (unpainted island!)
  cellKind: Uint8Array;
  // Per-cell distance to nearest painted cave tile (0..8)
  distToCave: Uint8Array;
  // Minimum painted gray value (deepest depth)
  minGray: number;
  // Bounding radius from origin for Fog-of-War outdoor over-exposure mask
  approxRadius: number;
  // World-space portal descriptors
  worldPortals: {
    id: string;
    wx: number;
    wz: number;
    dirX: number;
    dirZ: number;
  }[];
  pillarCount: number;
  paintedCount: number;
}

/**
 * Converts a 0..254 grayscale pixel value into height steps relative to exterior ground (128 = 0).
 * - 128 => 0 (level with outside desert ground)
 * - < 128 => negative steps (sunken underground: 0 => -6 steps below outside ground!)
 * - > 128 => positive interior shelf (+1..+3 steps)
 */
export function grayToFloorOffset(gray: number): number {
  if (gray >= 255) return 0;
  if (gray <= 128) {
    return Math.round(((gray - 128) / 128) * 192); // -192 step (~ -6 lama)
  }
  return Math.round(((gray - 128) / 127) * 96); // +96 step (~ +3 lama)
}

/**
 * Computes how many steps the surrounding terrain / hillside roof sits above base ground
 * to accommodate the cave's depth cleanly.
 */
export function getCaveRimHeight(minGray: number): number {
  // If painted around 128 (level with outside), exterior rises +2 steps for roof clearance.
  // If painted deep (< 128), the cave floor sinks downward so exterior stays flush/gently elevated (+0..+1)
  // above WORLD_SURFACE_BASE_H, ensuring the cave interior is ALWAYS visually LOWER than outside!
  const floorOffset = grayToFloorOffset(minGray);
  if (floorOffset >= -32) {
    return WORLD_SURFACE_BASE_H + 64;
  }
  return WORLD_SURFACE_BASE_H + 32;
}

export function createBlankCaveCells(gridSize = CAVE_GRID_SIZE): number[] {
  return new Array<number>(gridSize * gridSize).fill(255);
}

/**
 * Computes unit vector pointing INWARD from a portal pixel toward the painted cave interior.
 */
export function computePortalInwardDir(
  cells: number[],
  gridSize: number,
  lx: number,
  lz: number
): { dirX: number; dirZ: number } {
  let sx = 0;
  let sz = 0;
  for (let dz = -4; dz <= 4; dz++) {
    for (let dx = -4; dx <= 4; dx++) {
      if (dx === 0 && dz === 0) continue;
      const nx = lx + dx;
      const nz = lz + dz;
      if (nx < 0 || nz < 0 || nx >= gridSize || nz >= gridSize) continue;
      const v = cells[nz * gridSize + nx];
      if (v < 255) {
        const w = 1 / Math.hypot(dx, dz);
        sx += dx * w;
        sz += dz * w;
      }
    }
  }
  const len = Math.hypot(sx, sz);
  if (len < 0.01) {
    // Fallback: point toward canvas center
    const cx = gridSize * 0.5 - lx;
    const cz = gridSize * 0.5 - lz;
    const cl = Math.hypot(cx, cz) || 1;
    return { dirX: cx / cl, dirZ: cz / cl };
  }
  return { dirX: sx / len, dirZ: sz / len };
}

/**
 * Preset blueprint matching the classic underground cavern with a central rock pillar ("tiang")
 * and two yellow enter/exit portals on opposite sides!
 */
export function createSamplePillarCavePreset(gridSize = CAVE_GRID_SIZE): {
  cells: number[];
  portals: CavePortalLocal[];
} {
  const cells = createBlankCaveCells(gridSize);
  const cx = gridSize / 2;
  const cz = gridSize / 2;

  for (let z = 0; z < gridSize; z++) {
    for (let x = 0; x < gridSize; x++) {
      const dx = (x - cx) / 11.5;
      const dz = (z - cz) / 11.0;
      const lobe =
        Math.sin(Math.atan2(dz, dx) * 3) * 0.08 +
        Math.cos(Math.atan2(dz, dx) * 2) * 0.06;
      const dist = Math.hypot(dx, dz) + lobe;
      if (dist <= 1.0) {
        // Deeper in the center (gray 42 => -4 steps), gentler near walls (gray 84 => -2 steps)
        const gray = Math.round(40 + Math.min(1, dist) * 46);
        cells[z * gridSize + x] = gray;
      }
    }
  }

  // Unpainted white (255) island in the center -> becomes a natural stone pillar ("tiang")!
  for (let z = Math.floor(cz - 1.5); z <= Math.ceil(cz + 1.5); z++) {
    for (let x = Math.floor(cx - 2.5); x <= Math.ceil(cx + 2.5); x++) {
      if (x >= 0 && x < gridSize && z >= 0 && z < gridSize) {
        cells[z * gridSize + x] = 255;
      }
    }
  }

  const p1x = Math.round(cx - 8);
  const p1z = Math.round(cz + 8);
  const p2x = Math.round(cx + 9);
  const p2z = Math.round(cz - 6);

  // Carve portal landings smoothly at gray ~105 so ramp descends naturally
  const carveLanding = (px: number, pz: number) => {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = px + dx;
        const nz = pz + dz;
        if (nx >= 1 && nx < gridSize - 1 && nz >= 1 && nz < gridSize - 1) {
          cells[nz * gridSize + nx] = Math.min(cells[nz * gridSize + nx], 96);
        }
      }
    }
  };
  carveLanding(p1x, p1z);
  carveLanding(p2x, p2z);

  const d1 = computePortalInwardDir(cells, gridSize, p1x, p1z);
  const d2 = computePortalInwardDir(cells, gridSize, p2x, p2z);

  return {
    cells,
    portals: [
      { id: 'portal_1', lx: p1x, lz: p1z, dirX: d1.dirX, dirZ: d1.dirZ },
      { id: 'portal_2', lx: p2x, lz: p2z, dirX: d2.dirX, dirZ: d2.dirZ },
    ],
  };
}

/**
 * Multi-tier stepped tunnel preset (demonstrating 0..255 grayscale depth terraces)
 */
export function createSteppedTunnelPreset(gridSize = CAVE_GRID_SIZE): {
  cells: number[];
  portals: CavePortalLocal[];
} {
  const cells = createBlankCaveCells(gridSize);
  const cy = Math.floor(gridSize / 2);

  for (let x = 4; x < gridSize - 4; x++) {
    const t = (x - 4) / (gridSize - 9);
    const wave = Math.round(Math.sin(t * Math.PI * 2) * 3);
    const halfW = x > 11 && x < 21 ? 6 : 3;
    const gray = x < 9 || x > 23 ? 96 : x > 13 && x < 19 ? 28 : 64;
    for (let dz = -halfW; dz <= halfW; dz++) {
      const z = cy + wave + dz;
      if (z >= 2 && z < gridSize - 2) {
        cells[z * gridSize + x] = gray;
      }
    }
  }
  // Two interior rock pillars inside the central chamber
  for (let dz = -1; dz <= 0; dz++) {
    for (let dx = -1; dx <= 0; dx++) {
      cells[(cy - 2 + dz) * gridSize + (15 + dx)] = 255;
      cells[(cy + 2 + dz) * gridSize + (17 + dx)] = 255;
    }
  }

  const d1 = computePortalInwardDir(cells, gridSize, 4, cy);
  const d2 = computePortalInwardDir(cells, gridSize, gridSize - 5, cy);
  return {
    cells,
    portals: [
      { id: 'portal_w', lx: 4, lz: cy, dirX: d1.dirX, dirZ: d1.dirZ },
      { id: 'portal_e', lx: gridSize - 5, lz: cy, dirX: d2.dirX, dirZ: d2.dirZ },
    ],
  };
}

/**
 * Compiles a CustomCavePlacement into fast O(1) lookup arrays:
 * - Flood-fills unpainted white (255) cells from the border so enclosed white islands become Pillars ("Tiang").
 * - Computes distance field outside the cave for smooth raised rim / desert hill roof blending.
 */
export function compileCustomCave(placement: CustomCavePlacement): CompiledCustomCave {
  const gs = placement.gridSize;
  const half = Math.floor(gs / 2);
  const total = gs * gs;
  const cellKind = new Uint8Array(total); // 0 = exterior, 1 = painted cave, 2 = interior pillar
  const distToCave = new Uint8Array(total).fill(9);
  const exteriorVisited = new Uint8Array(total);

  let minGray = 128;
  let paintedCount = 0;
  let maxDistSq = 16;

  // 1. Mark painted cells (< 255) & initialize BFS queue for distance field
  const distQueue: number[] = [];
  for (let z = 0; z < gs; z++) {
    for (let x = 0; x < gs; x++) {
      const idx = z * gs + x;
      const v = placement.cells[idx] ?? 255;
      if (v < 255) {
        cellKind[idx] = 1;
        distToCave[idx] = 0;
        distQueue.push(idx);
        paintedCount++;
        if (v < minGray) minGray = v;
        const dSq = (x - half) * (x - half) + (z - half) * (z - half);
        if (dSq > maxDistSq) maxDistSq = dSq;
      }
    }
  }

  // 2. Flood-fill exterior white (255) from the canvas edges -> anything white NOT reached is an Interior Pillar!
  const extQueue: number[] = [];
  const tryPushExt = (x: number, z: number) => {
    const idx = z * gs + x;
    if (exteriorVisited[idx] || cellKind[idx] === 1) return;
    exteriorVisited[idx] = 1;
    extQueue.push(idx);
  };
  for (let i = 0; i < gs; i++) {
    tryPushExt(i, 0);
    tryPushExt(i, gs - 1);
    tryPushExt(0, i);
    tryPushExt(gs - 1, i);
  }
  for (let q = 0; q < extQueue.length; q++) {
    const cur = extQueue[q];
    const cx = cur % gs;
    const cz = (cur - cx) / gs;
    if (cx > 0) tryPushExt(cx - 1, cz);
    if (cx < gs - 1) tryPushExt(cx + 1, cz);
    if (cz > 0) tryPushExt(cx, cz - 1);
    if (cz < gs - 1) tryPushExt(cx, cz + 1);
  }

  let pillarCount = 0;
  for (let idx = 0; idx < total; idx++) {
    if (cellKind[idx] === 0 && !exteriorVisited[idx]) {
      cellKind[idx] = 2; // Unpainted island inside painted cave => natural rock PILLAR ("tiang")!
      pillarCount++;
    }
  }

  // 3. BFS distance field from painted cave tiles (up to 6 tiles outward for smooth hillside slope)
  for (let q = 0; q < distQueue.length; q++) {
    const cur = distQueue[q];
    const d = distToCave[cur];
    if (d >= 6) continue;
    const cx = cur % gs;
    const cz = (cur - cx) / gs;
    const neighbors = [
      [cx - 1, cz],
      [cx + 1, cz],
      [cx, cz - 1],
      [cx, cz + 1],
    ];
    for (const [nx, nz] of neighbors) {
      if (nx < 0 || nz < 0 || nx >= gs || nz >= gs) continue;
      const nIdx = nz * gs + nx;
      if (distToCave[nIdx] > d + 1) {
        distToCave[nIdx] = d + 1;
        distQueue.push(nIdx);
      }
    }
  }

  const worldPortals = placement.portals.map((p) => {
    const dir =
      Math.hypot(p.dirX, p.dirZ) > 0.1
        ? { dirX: p.dirX, dirZ: p.dirZ }
        : computePortalInwardDir(placement.cells, gs, p.lx, p.lz);
    return {
      id: p.id,
      wx: placement.originX + (p.lx - half),
      wz: placement.originZ + (p.lz - half),
      dirX: dir.dirX,
      dirZ: dir.dirZ,
    };
  });

  return {
    placement,
    half,
    cellKind,
    distToCave,
    minGray,
    approxRadius: Math.max(6, Math.ceil(Math.sqrt(maxDistSq)) + 1.5),
    worldPortals,
    pillarCount,
    paintedCount,
  };
}
