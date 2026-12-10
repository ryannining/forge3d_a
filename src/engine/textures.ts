import * as THREE from 'three';

function createPixelCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

function finalizeVoxelTexture(canvas: HTMLCanvasElement, maxAnisotropy = 4): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export interface VoxelTextureSet {
  sand: THREE.CanvasTexture;
  sandPath: THREE.CanvasTexture;
  rock: THREE.CanvasTexture;
  colonyFloor: THREE.CanvasTexture;
  colonyWall: THREE.CanvasTexture;
  caveStone: THREE.CanvasTexture;
  crystal: THREE.CanvasTexture;
  flora: THREE.CanvasTexture;
  shadowDisc: THREE.CanvasTexture;
  dispose: () => void;
}

export function createVoxelTextures(maxAnisotropy = 4): VoxelTextureSet {
  // 1. Velvety Seamless Terracotta Mars Sand (NO tile border lines!)
  const [sandC, sandCtx] = createPixelCanvas(16, 16);
  sandCtx.fillStyle = '#cf6332';
  sandCtx.fillRect(0, 0, 16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = (x * 19 + y * 31) % 23;
      if (h === 0) {
        sandCtx.fillStyle = '#c4592b';
        sandCtx.fillRect(x, y, 1, 1);
      } else if (h === 1) {
        sandCtx.fillStyle = '#d76b3a';
        sandCtx.fillRect(x, y, 1, 1);
      }
    }
  }

  // 2. Warm Bright Ochre Clearing Sand (seamless matte)
  const [pathC, pathCtx] = createPixelCanvas(16, 16);
  pathCtx.fillStyle = '#e58644';
  pathCtx.fillRect(0, 0, 16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if ((x * 13 + y * 29) % 29 === 0) {
        pathCtx.fillStyle = '#dc7c3b';
        pathCtx.fillRect(x, y, 1, 1);
      }
    }
  }

  // 3. Stepped Terracotta Mesa Rock (smooth horizontal strata)
  const [rockC, rockCtx] = createPixelCanvas(16, 16);
  rockCtx.fillStyle = '#a44424';
  rockCtx.fillRect(0, 0, 16, 16);
  rockCtx.fillStyle = '#b44e2b';
  rockCtx.fillRect(0, 0, 16, 4);
  rockCtx.fillStyle = '#8e361b';
  rockCtx.fillRect(0, 10, 16, 3);

  // 4. Clean Matte Colony Concrete Avenue (like Image 2 crossroads — NO dark checkerboard!)
  const [colFloorC, colFloorCtx] = createPixelCanvas(16, 16);
  colFloorCtx.fillStyle = '#9aa3b0';
  colFloorCtx.fillRect(0, 0, 16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = (x * 17 + y * 37) % 23;
      if (n === 0) {
        colFloorCtx.fillStyle = '#9099a6';
        colFloorCtx.fillRect(x, y, 1, 1);
      } else if (n === 1) {
        colFloorCtx.fillStyle = '#a4adb9';
        colFloorCtx.fillRect(x, y, 1, 1);
      }
    }
  }

  // 5. Colony Utility Curb / Trim Block
  const [colWallC, colWallCtx] = createPixelCanvas(16, 16);
  colWallCtx.fillStyle = '#687385';
  colWallCtx.fillRect(0, 0, 16, 16);
  colWallCtx.fillStyle = '#7d889a';
  colWallCtx.fillRect(0, 0, 16, 4);

  // 6. Mars Cave Basalt Stone (matte dark slate)
  const [caveC, caveCtx] = createPixelCanvas(16, 16);
  caveCtx.fillStyle = '#2d2b38';
  caveCtx.fillRect(0, 0, 16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = (x * 29 + y * 53) % 19;
      if (n === 0) {
        caveCtx.fillStyle = '#24222e';
        caveCtx.fillRect(x, y, 1, 1);
      } else if (n === 1) {
        caveCtx.fillStyle = '#363344';
        caveCtx.fillRect(x, y, 1, 1);
      }
    }
  }

  // 7. Silica Crystal Voxel
  const [cryC, cryCtx] = createPixelCanvas(16, 16);
  cryCtx.fillStyle = '#0ea5e9';
  cryCtx.fillRect(0, 0, 16, 16);
  cryCtx.fillStyle = '#67e8f9';
  cryCtx.fillRect(2, 2, 5, 10);
  cryCtx.fillRect(9, 4, 4, 9);
  cryCtx.fillStyle = '#cffafe';
  cryCtx.fillRect(3, 3, 2, 6);

  // 8. Alien Desert Flora Voxel
  const [flC, flCtx] = createPixelCanvas(16, 16);
  flCtx.fillStyle = '#4d6b22';
  flCtx.fillRect(0, 0, 16, 16);
  flCtx.fillStyle = '#658b2d';
  flCtx.fillRect(0, 0, 16, 3);

  // 9. Soft radial contact shadow disc
  const [shC, shCtx] = createPixelCanvas(64, 64);
  const grad = shCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(10, 8, 8, 0.7)');
  grad.addColorStop(0.65, 'rgba(10, 8, 8, 0.25)');
  grad.addColorStop(1, 'rgba(10, 8, 8, 0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 64, 64);
  const shadowDisc = new THREE.CanvasTexture(shC);
  shadowDisc.colorSpace = THREE.SRGBColorSpace;
  shadowDisc.needsUpdate = true;

  const sand = finalizeVoxelTexture(sandC, maxAnisotropy);
  const sandPath = finalizeVoxelTexture(pathC, maxAnisotropy);
  const rock = finalizeVoxelTexture(rockC, maxAnisotropy);
  const colonyFloor = finalizeVoxelTexture(colFloorC, maxAnisotropy);
  const colonyWall = finalizeVoxelTexture(colWallC, maxAnisotropy);
  const caveStone = finalizeVoxelTexture(caveC, maxAnisotropy);
  const crystal = finalizeVoxelTexture(cryC, maxAnisotropy);
  const flora = finalizeVoxelTexture(flC, maxAnisotropy);

  return {
    sand,
    sandPath,
    rock,
    colonyFloor,
    colonyWall,
    caveStone,
    crystal,
    flora,
    shadowDisc,
    dispose: () => {
      sand.dispose();
      sandPath.dispose();
      rock.dispose();
      colonyFloor.dispose();
      colonyWall.dispose();
      caveStone.dispose();
      crystal.dispose();
      flora.dispose();
      shadowDisc.dispose();
    },
  };
}

export type SpriteCharacterRole = 'player' | 'maren' | 'hana' | 'npc_tech' | 'drone';

export function createCharacterSpriteSheet(role: SpriteCharacterRole): THREE.CanvasTexture {
  const frameW = 24;
  const frameH = 32;
  const [canvas, ctx] = createPixelCanvas(frameW * 3, frameH);

  const palettes: Record<
    SpriteCharacterRole,
    { suit: string; trim: string; skin: string; hair: string; visor: string; boots: string }
  > = {
    player: {
      suit: '#e2e8f0',
      trim: '#ea580c',
      skin: '#e7b999',
      hair: '#475569',
      visor: '#38bdf8',
      boots: '#1e293b',
    },
    maren: {
      suit: '#475569',
      trim: '#d97706',
      skin: '#deb092',
      hair: '#94a3b8',
      visor: '#f59e0b',
      boots: '#0f172a',
    },
    hana: {
      suit: '#4d7c0f',
      trim: '#e2e8f0',
      skin: '#e8c1a0',
      hair: '#1e293b',
      visor: '#4ade80',
      boots: '#1c1917',
    },
    npc_tech: {
      suit: '#334155',
      trim: '#38bdf8',
      skin: '#d9a787',
      hair: '#0f172a',
      visor: '#f59e0b',
      boots: '#0f172a',
    },
    drone: {
      suit: '#64748b',
      trim: '#f59e0b',
      skin: '#334155',
      hair: '#1e293b',
      visor: '#ef4444',
      boots: '#0f172a',
    },
  };

  const p = palettes[role];

  for (let f = 0; f < 3; f++) {
    const ox = f * frameW;
    const bob = f === 0 ? 0 : -1;
    const leftLegY = f === 1 ? 25 : 26;
    const rightLegY = f === 2 ? 25 : 26;

    if (role === 'drone') {
      const hover = f === 1 ? -1 : f === 2 ? 1 : 0;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(ox + 6, 9 + hover, 12, 11);
      ctx.fillStyle = p.suit;
      ctx.fillRect(ox + 7, 10 + hover, 10, 9);
      ctx.fillStyle = p.trim;
      ctx.fillRect(ox + 7, 10 + hover, 10, 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(ox + 8, 20 + hover, 2, 2);
      ctx.fillRect(ox + 14, 20 + hover, 2, 2);
      ctx.fillStyle = p.visor;
      ctx.fillRect(ox + 10, 14 + hover, 4, 2);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(ox + 11, 5 + hover, 2, 4);
      continue;
    }

    ctx.fillStyle = '#090b0f';
    ctx.fillRect(ox + 7, 4 + bob, 10, 9);
    ctx.fillRect(ox + 6, 13 + bob, 12, 13);
    ctx.fillRect(ox + 7, 25, 4, 6);
    ctx.fillRect(ox + 13, 25, 4, 6);

    ctx.fillStyle = p.hair;
    ctx.fillRect(ox + 8, 5 + bob, 8, 4);

    ctx.fillStyle = p.visor;
    ctx.fillRect(ox + 13, 6 + bob, 3, 2);

    ctx.fillStyle = p.skin;
    ctx.fillRect(ox + 9, 8 + bob, 7, 4);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(ox + 13, 9 + bob, 1, 1);

    ctx.fillStyle = '#334155';
    ctx.fillRect(ox + 5, 14 + bob, 3, 8);
    ctx.fillStyle = p.trim;
    ctx.fillRect(ox + 5, 16 + bob, 2, 2);

    ctx.fillStyle = p.suit;
    ctx.fillRect(ox + 8, 13 + bob, 8, 12);
    ctx.fillStyle = p.trim;
    ctx.fillRect(ox + 8, 18 + bob, 8, 2);

    const armShift = f === 1 ? -1 : f === 2 ? 1 : 0;
    ctx.fillStyle = p.suit;
    ctx.fillRect(ox + 15, 14 + bob + armShift, 3, 7);
    ctx.fillStyle = p.skin;
    ctx.fillRect(ox + 15, 20 + bob + armShift, 3, 2);

    ctx.fillStyle = p.boots;
    ctx.fillRect(ox + 8, leftLegY, 3, 4);
    ctx.fillRect(ox + 13, rightLegY, 3, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.repeat.set(1 / 3, 1);
  tex.offset.set(0, 0);
  tex.needsUpdate = true;
  return tex;
}
