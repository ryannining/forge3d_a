import * as THREE from 'three';

const FOW_CELL_SIZE = 3; // 3x3 tile exploration memory cells
const FOW_TEX_RES = 128; // Canvas texture pixels
const FOW_WORLD_SPAN = 112; // Covers 112x112 world tiles centered around player

export interface FogOfWarUniforms {
  uFowTex: { value: THREE.CanvasTexture };
  uFowCenter: { value: THREE.Vector2 };
  uFowSize: { value: number };
  uPlayerPos: { value: THREE.Vector3 };
  uFowMinVis: { value: number };
  uCaveMode: { value: number };
  uCaveZone: { value: THREE.Vector3 }; // x=cx, y=cz, z=radius
}

export interface FogOfWarSystem {
  uniforms: FogOfWarUniforms;
  revealAround: (wx: number, wz: number, visionRadius?: number) => void;
  updateWindow: (playerX: number, playerZ: number, buildMode: boolean) => void;
  setCaveMode: (active: boolean, cx: number, cz: number, radius: number) => void;
  isExplored: (wx: number, wz: number) => boolean;
  getVisibilityAt: (wx: number, wz: number, playerX: number, playerZ: number) => number;
  dispose: () => void;
}

export function createFogOfWarSystem(initialX: number, initialZ: number): FogOfWarSystem {
  const exploredCells = new Set<string>();

  const canvas = document.createElement('canvas');
  canvas.width = FOW_TEX_RES;
  canvas.height = FOW_TEX_RES;
  const ctx = canvas.getContext('2d')!;

  // Kanvas kerja untuk SATU pass blur di akhir (blur per-lingkaran sangat mahal
  // dan bikin frame drop saat redraw setiap pemain bergeser).
  const workCanvas = document.createElement('canvas');
  workCanvas.width = FOW_TEX_RES;
  workCanvas.height = FOW_TEX_RES;
  const workCtx = workCanvas.getContext('2d')!;

  // Sprite gradien explored di-pre-render SEKALI (radius px konstan), lalu
  // di-blit per cell. Menghindari 1400× createRadialGradient per redraw.
  const exploredRadiusPx = FOW_CELL_SIZE * 1.18 * (FOW_TEX_RES / FOW_WORLD_SPAN);
  const spriteSize = Math.ceil(exploredRadiusPx * 2) + 2;
  const exploredSprite = document.createElement('canvas');
  exploredSprite.width = spriteSize;
  exploredSprite.height = spriteSize;
  {
    const sctx = exploredSprite.getContext('2d')!;
    const c = spriteSize / 2;
    const g = sctx.createRadialGradient(c, c, exploredRadiusPx * 0.25, c, c, exploredRadiusPx);
    g.addColorStop(0, '#bcbcbc');
    g.addColorStop(0.65, '#9e9e9e');
    g.addColorStop(1, '#3d3d3d');
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, spriteSize, spriteSize);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false; // Direct 1:1 mapping: worldZ -> canvasY without vertical flip
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;

  const uniforms: FogOfWarUniforms = {
    uFowTex: { value: texture },
    uFowCenter: { value: new THREE.Vector2(initialX, initialZ) },
    uFowSize: { value: FOW_WORLD_SPAN },
    uPlayerPos: { value: new THREE.Vector3(initialX, 0, initialZ) },
    uFowMinVis: { value: 0.24 },
    uCaveMode: { value: 0 },
    uCaveZone: { value: new THREE.Vector3(0, 0, 18) },
  };

  let lastRedrawX = Number.NaN;
  let lastRedrawZ = Number.NaN;
  let lastBuildMode = false;
  let dirty = true;

  const cellKey = (cx: number, cz: number) => `${cx},${cz}`;

  const revealAround = (wx: number, wz: number, visionRadius = 15) => {
    const cMinX = Math.floor((wx - visionRadius) / FOW_CELL_SIZE);
    const cMaxX = Math.floor((wx + visionRadius) / FOW_CELL_SIZE);
    const cMinZ = Math.floor((wz - visionRadius) / FOW_CELL_SIZE);
    const cMaxZ = Math.floor((wz + visionRadius) / FOW_CELL_SIZE);
    const rSq = visionRadius * visionRadius;

    for (let cz = cMinZ; cz <= cMaxZ; cz++) {
      for (let cx = cMinX; cx <= cMaxX; cx++) {
        const centerX = (cx + 0.5) * FOW_CELL_SIZE;
        const centerZ = (cz + 0.5) * FOW_CELL_SIZE;
        const dx = centerX - wx;
        const dz = centerZ - wz;
        if (dx * dx + dz * dz <= rSq) {
          const k = cellKey(cx, cz);
          if (!exploredCells.has(k)) {
            exploredCells.add(k);
            dirty = true;
          }
        }
      }
    }
  };

  const isExplored = (wx: number, wz: number): boolean => {
    const cx = Math.floor(wx / FOW_CELL_SIZE);
    const cz = Math.floor(wz / FOW_CELL_SIZE);
    return exploredCells.has(cellKey(cx, cz));
  };

  const getVisibilityAt = (wx: number, wz: number, playerX: number, playerZ: number): number => {
    const dist = Math.hypot(wx - playerX, wz - playerZ);
    if (dist <= 13.5) return 1.0;
    if (dist < 19.0) {
      const t = 1 - (dist - 13.5) / 5.5;
      const base = isExplored(wx, wz) ? 0.72 : 0.26;
      return base + (1.0 - base) * t;
    }
    return isExplored(wx, wz) ? 0.72 : 0.26;
  };

  const redrawTexture = (centerX: number, centerZ: number, playerX: number, playerZ: number) => {
    const scale = FOW_TEX_RES / FOW_WORLD_SPAN;
    // 1. Unexplored base (remang / softly dimmed — ~0.24 so silhouettes remain gently visible)
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#3d3d3d';
    ctx.fillRect(0, 0, FOW_TEX_RES, FOW_TEX_RES);

    // 2. Previously explored cells inside the current 112x112 world window (~0.74 brightness)
    const halfSpan = FOW_WORLD_SPAN * 0.5 + FOW_CELL_SIZE * 2;
    const minCx = Math.floor((centerX - halfSpan) / FOW_CELL_SIZE);
    const maxCx = Math.floor((centerX + halfSpan) / FOW_CELL_SIZE);
    const minCz = Math.floor((centerZ - halfSpan) / FOW_CELL_SIZE);
    const maxCz = Math.floor((centerZ + halfSpan) / FOW_CELL_SIZE);

    ctx.globalCompositeOperation = 'lighten';
    // Blit sprite pra-render (bukan bikin gradient baru per cell). Cell di luar
    // kanvas dilewati — hemat besar saat pemain berada di tepi window.
    const half = spriteSize / 2;
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        if (!exploredCells.has(cellKey(cx, cz))) continue;
        const px = (((cx + 0.5) * FOW_CELL_SIZE - centerX) / FOW_WORLD_SPAN + 0.5) * FOW_TEX_RES;
        const py = (((cz + 0.5) * FOW_CELL_SIZE - centerZ) / FOW_WORLD_SPAN + 0.5) * FOW_TEX_RES;
        if (px + half < 0 || px - half > FOW_TEX_RES || py + half < 0 || py - half > FOW_TEX_RES) {
          continue;
        }
        ctx.drawImage(exploredSprite, px - half, py - half);
      }
    }

    // 3. Active live bright vision halo around the character (1.0 full clarity!)
    const ppx = ((playerX - centerX) / FOW_WORLD_SPAN + 0.5) * FOW_TEX_RES;
    const ppy = ((playerZ - centerZ) / FOW_WORLD_SPAN + 0.5) * FOW_TEX_RES;
    const innerR = 12.5 * scale;
    const outerR = 20.5 * scale;
    const pGrad = ctx.createRadialGradient(ppx, ppy, innerR, ppx, ppy, outerR);
    pGrad.addColorStop(0, '#ffffff');
    pGrad.addColorStop(0.6, '#d8d8d8');
    pGrad.addColorStop(1, '#3d3d3d');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(ppx, ppy, outerR, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalCompositeOperation = 'source-over';

    // 4. Satu pass blur halus: tepi tiap lingkaran explored menyatu — pola titik
    // hilang, tapi biayanya konstan (bukan per-lingkaran).
    workCtx.clearRect(0, 0, FOW_TEX_RES, FOW_TEX_RES);
    workCtx.filter = 'none';
    workCtx.drawImage(canvas, 0, 0);
    ctx.filter = 'blur(3px)';
    ctx.drawImage(workCanvas, 0, 0);
    ctx.filter = 'none';

    texture.needsUpdate = true;
  };

  // Seed starting Primus Colony Plaza as initially explored
  revealAround(initialX, initialZ, 17);
  redrawTexture(initialX, initialZ, initialX, initialZ);

  return {
    uniforms,
    revealAround,
    updateWindow(playerX: number, playerZ: number, buildMode: boolean) {
      uniforms.uPlayerPos.value.set(playerX, 0, playerZ);
      // In Build Mode gently lift unexplored shroud so laying long highways stays easy to see
      uniforms.uFowMinVis.value = buildMode ? 0.58 : 0.24;

      revealAround(playerX, playerZ, 15);

      const moved =
        Number.isNaN(lastRedrawX) ||
        Math.hypot(playerX - lastRedrawX, playerZ - lastRedrawZ) >= 1.25 ||
        buildMode !== lastBuildMode;

      if (dirty || moved) {
        dirty = false;
        lastRedrawX = playerX;
        lastRedrawZ = playerZ;
        lastBuildMode = buildMode;
        uniforms.uFowCenter.value.set(playerX, playerZ);
        redrawTexture(playerX, playerZ, playerX, playerZ);
      }
    },
    setCaveMode(active: boolean, cx: number, cz: number, radius: number) {
      uniforms.uCaveMode.value = active ? 1.0 : 0.0;
      uniforms.uCaveZone.value.set(cx, cz, radius);
    },
    isExplored,
    getVisibilityAt,
    dispose() {
      texture.dispose();
    },
  };
}

/**
 * Patches any MeshStandardMaterial (BufferGeometry terrain, InstancedMesh flora/rocks/pipes,
 * or colony buildings) so unexplored Mars regions softly dim (Fog of War) while the immediate
 * zone around the character always maintains a guaranteed minimum readable brightness floor.
 */
export function applyFogOfWarShader(
  material: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial,
  fowUniforms: FogOfWarUniforms
): void {
  material.customProgramCacheKey = () => 'mars_fow_gouraud_v4';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFowTex = fowUniforms.uFowTex;
    shader.uniforms.uFowCenter = fowUniforms.uFowCenter;
    shader.uniforms.uFowSize = fowUniforms.uFowSize;
    shader.uniforms.uPlayerPos = fowUniforms.uPlayerPos;
    shader.uniforms.uFowMinVis = fowUniforms.uFowMinVis;
    shader.uniforms.uCaveMode = fowUniforms.uCaveMode;
    shader.uniforms.uCaveZone = fowUniforms.uCaveZone;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vFowWorldPos;`
      )
      .replace(
        '#include <project_vertex>',
        `#ifdef USE_INSTANCING
  vec4 fowWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
#else
  vec4 fowWp = modelMatrix * vec4(transformed, 1.0);
#endif
vFowWorldPos = fowWp.xyz;
#include <project_vertex>`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uFowTex;
uniform vec2 uFowCenter;
uniform float uFowSize;
uniform vec3 uPlayerPos;
uniform float uFowMinVis;
uniform float uCaveMode;
uniform vec3 uCaveZone;
varying vec3 vFowWorldPos;`
      )
      .replace(
        '#include <dithering_fragment>',
        `vec2 fowUv = (vFowWorldPos.xz - uFowCenter) / uFowSize + 0.5;
float fowVis = uFowMinVis;
if (fowUv.x >= 0.0 && fowUv.x <= 1.0 && fowUv.y >= 0.0 && fowUv.y <= 1.0) {
  fowVis = max(uFowMinVis, texture2D(uFowTex, fowUv).r);
}
// Unexplored shroud: softly dim with subtle cool-indigo shadow tint
vec3 fowTint = mix(vec3(0.20, 0.17, 0.27), vec3(1.0), fowVis);
gl_FragColor.rgb *= fowTint;

// Inside-Cave Cutaway Effect: exterior desert outside the cave glows with subtle daylight over-exposure!
if (uCaveMode > 0.01) {
  float distFromCave = length(vFowWorldPos.xz - uCaveZone.xy);
  float outsideFactor = smoothstep(uCaveZone.z - 1.5, uCaveZone.z + 2.8, distFromCave);
  vec3 overExposed = gl_FragColor.rgb * 1.44 + vec3(0.18, 0.13, 0.08);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, overExposed, outsideFactor * uCaveMode);
}
#include <dithering_fragment>`
      );
  };
  material.needsUpdate = true;
}
