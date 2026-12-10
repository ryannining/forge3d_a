import * as THREE from 'three';
import { FogOfWarUniforms } from './fogOfWar';
import { PlanetEcosystemDef, WaterBody, WaterBodyKind } from './planetEcosystems';
import { WorldMapData } from './roadNetwork';

export interface WaterTileInfo {
  kind: WaterBodyKind | 'ocean';
  /** Water surface elevation in world Y meters */
  surfaceY: number;
  /** Water surface elevation in terrain height steps */
  surfaceStep: number;
  /** Water depth below surface in height steps (0.1 .. 3.0) */
  depthSteps: number;
  /** Downstream unit flow vector X/Z (for rivers) or gentle drift (lakes/ocean) */
  flowX: number;
  flowZ: number;
  /** Flow speed multiplier */
  flowSpeed: number;
  /** True on immediate outer bank tile (1-tile shore margin around water body) */
  isShoreBank: boolean;
}

export function pointToSegInfo(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { dist: number; dirX: number; dirZ: number } {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-5) {
    return { dist: Math.hypot(px - ax, pz - az), dirX: 1, dirZ: 0 };
  }
  const len = Math.sqrt(lenSq);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + t * vx;
  const cz = az + t * vz;
  return {
    dist: Math.hypot(px - cx, pz - cz),
    dirX: vx / len,
    dirZ: vz / len,
  };
}

/**
 * O(1) Spatial Lookup Index for user-placed & procedurally generated Rivers, Lakes, and Ponds.
 * Global Ocean (seaLevel) is evaluated seamlessly alongside explicit water bodies.
 */
export class WaterSpatialIndex {
  private tileMap = new Map<string, WaterTileInfo>();
  private rawBodies: WaterBody[] = [];
  private stepHValue = 1;
  public seaLevelStep: number | null = null;
  public hasAnyWater = false;

  constructor(mapData: WorldMapData, stepH: number) {
    this.rebuild(mapData, stepH);
  }

  public rebuild(mapData: WorldMapData, stepH: number): void {
    this.tileMap.clear();
    this.seaLevelStep =
      mapData.seaLevel !== null && mapData.seaLevel !== undefined && mapData.seaLevel > -1
        ? mapData.seaLevel
        : null;
    const bodies = mapData.waterBodies ?? [];
    this.rawBodies = bodies;
    this.stepHValue = stepH;
    this.hasAnyWater = this.seaLevelStep !== null || bodies.length > 0;

    for (const wb of bodies) {
      if (wb.kind === 'river' && wb.points && wb.points.length >= 2) {
        this.rasterizeRiver(wb, stepH);
      } else if (
        (wb.kind === 'lake' || wb.kind === 'pond') &&
        wb.x !== undefined &&
        wb.z !== undefined
      ) {
        this.rasterizeBasin(wb, stepH);
      }
    }
  }

  private rasterizeRiver(wb: WaterBody, stepH: number): void {
    const pts = wb.points!;
    const halfW = Math.max(1.1, (wb.width ?? 4) * 0.5);
    const bankR = halfW + 1.5;
    const flowSpeed = Math.max(0.4, Math.min(3.0, wb.flowSpeed ?? 1.5));
    const surfStep = wb.surfaceStep ?? 54;
    const surfY = surfStep * stepH;
    // Kedalaman tengah dari lebar kanal (SDF halfW) — kanal sempit tengahnya
    // tidak dalam — dan SELALU di-cap di bawah ambang walkable (16):
    // sungai bisa dilewati di mana saja, hanya laut & tengah danau yang memblokir.
    const centerDepth = Math.min(15, 7 + halfW * 2.9);

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const minX = Math.floor(Math.min(a.x, b.x) - bankR - 1);
      const maxX = Math.ceil(Math.max(a.x, b.x) + bankR + 1);
      const minZ = Math.floor(Math.min(a.z, b.z) - bankR - 1);
      const maxZ = Math.ceil(Math.max(a.z, b.z) + bankR + 1);

      for (let gz = minZ; gz <= maxZ; gz++) {
        for (let gx = minX; gx <= maxX; gx++) {
          const { dist, dirX, dirZ } = pointToSegInfo(gx, gz, a.x, a.z, b.x, b.z);
          if (dist > bankR) continue;

          const key = `${gx},${gz}`;
          const isShoreBank = dist > halfW;
          const normDist = Math.min(1, dist / halfW);
          const depthSteps = isShoreBank ? 0 : Math.max(6, (1 - normDist * normDist) * centerDepth);

          const existing = this.tileMap.get(key);
          if (existing && !existing.isShoreBank && isShoreBank) continue;
          if (existing && !existing.isShoreBank && !isShoreBank && existing.depthSteps > depthSteps) {
            continue;
          }

          this.tileMap.set(key, {
            kind: 'river',
            surfaceY: surfY,
            surfaceStep: surfStep,
            depthSteps,
            flowX: dirX,
            flowZ: dirZ,
            flowSpeed,
            isShoreBank,
          });
        }
      }
    }
  }

  private rasterizeBasin(wb: WaterBody, stepH: number): void {
    const cx = wb.x ?? 0;
    const cz = wb.z ?? 0;
    const rx = Math.max(2.2, wb.radiusX ?? (wb.kind === 'pond' ? 4.5 : 10));
    const rz = Math.max(2.2, wb.radiusZ ?? (wb.kind === 'pond' ? 3.8 : 8));
    const surfStep = wb.surfaceStep ?? 54;
    const surfY = surfStep * stepH;

    const minX = Math.floor(cx - rx - 3);
    const maxX = Math.ceil(cx + rx + 3);
    const minZ = Math.floor(cz - rz - 3);
    const maxZ = Math.ceil(cz + rz + 3);

    for (let gz = minZ; gz <= maxZ; gz++) {
      for (let gx = minX; gx <= maxX; gx++) {
        // Gentle organic shoreline wobble so lakes & ponds look natural, never rigid ellipses
        const wobble =
          Math.sin(gx * 0.31 + gz * 0.23) * 0.11 + Math.cos(gx * 0.19 - gz * 0.29) * 0.08;
        const dx = (gx - cx) / rx;
        const dz = (gz - cz) / rz;
        const radial = Math.hypot(dx, dz) + wobble;
        if (radial > 1.24) continue;

        const key = `${gx},${gz}`;
        const isShoreBank = radial > 1.0;
        const depthSteps = isShoreBank
          ? 0
          : Math.max(10, (1 - radial * radial) * (wb.kind === 'pond' ? 53 : 75));

        const existing = this.tileMap.get(key);
        if (existing && !existing.isShoreBank && isShoreBank) continue;
        if (existing && !existing.isShoreBank && !isShoreBank && existing.depthSteps > depthSteps) {
          continue;
        }

        // Gentle circular breeze ripple flow
        const tangX = -(gz - cz) / Math.max(1, Math.hypot(gx - cx, gz - cz));
        const tangZ = (gx - cx) / Math.max(1, Math.hypot(gx - cx, gz - cz));

        this.tileMap.set(key, {
          kind: wb.kind,
          surfaceY: surfY,
          surfaceStep: surfStep,
          depthSteps,
          flowX: tangX * 0.35,
          flowZ: tangZ * 0.35,
          flowSpeed: 0.45,
          isShoreBank,
        });
      }
    }
  }

  public getExplicitTile(wx: number, wz: number): WaterTileInfo | undefined {
    return this.tileMap.get(`${wx},${wz}`);
  }

  /** Primitif mentah (sebelum rasterisasi) untuk SDF render: sungai/kapsul, danau/elips. */
  public getRawBodies(): WaterBody[] {
    return this.rawBodies;
  }

  public getStepH(): number {
    return this.stepHValue;
  }
}

export interface GouraudWaterMaterialHandle {
  material: THREE.ShaderMaterial;
  applyEcosystem: (eco: PlanetEcosystemDef) => void;
  update: (
    elapsed: number,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    skyColor: THREE.Color,
    fogColor: THREE.Color,
    fogDensity: number,
    rainIntensity: number,
    resolutionW: number,
    resolutionH: number,
    ssrTexture: THREE.Texture | null
  ) => void;
  dispose: () => void;
}

/**
 * Animated Gouraud-Shaded Water Material with Ultra-Lightweight Screen-Space Reflection (SSR):
 * - Vertex shader displaces waves along river flow vector (aFlow) & computes classic Gouraud
 *   per-vertex diffuse, crisp solar sparkle, and Fresnel reflection term.
 * - Fragment shader blends shallow/deep watercolor, animated directional current streaks,
 *   shoreline foam ripples, raindrop splash rings, and a cheap screen-space reflection
 *   sample (with smooth sky/horizon reflection fallback when SSR texture is off or near screen top).
 */
export function createGouraudWaterMaterial(
  eco: PlanetEcosystemDef,
  fowUniforms: FogOfWarUniforms
): GouraudWaterMaterialHandle {
  const dummyTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  dummyTex.needsUpdate = true;

  const uniforms = {
    uTime: { value: 0 },
    uShallowColor: { value: new THREE.Color(eco.water.shallowHex) },
    uDeepColor: { value: new THREE.Color(eco.water.deepHex) },
    uFoamColor: { value: new THREE.Color(eco.water.foamHex) },
    uSpecColor: { value: new THREE.Color(eco.water.specHex) },
    uEmissiveColor: { value: new THREE.Color(eco.water.emissiveHex) },
    uEmissiveStrength: { value: eco.water.emissiveStrength },
    uOpacity: { value: eco.water.opacity },
    uReflectStrength: { value: eco.water.reflectStrength },
    uWaveHeight: { value: eco.water.waveHeight },
    uSunDir: { value: new THREE.Vector3(0.45, 0.78, 0.42).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
    uSkyColor: { value: new THREE.Color(0x7bc2eb) },
    uFogColor: { value: new THREE.Color(0x7bc2eb) },
    uFogDensity: { value: 0.0082 },
    uRainIntensity: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uUseSsr: { value: 0.0 },
    tScreenColor: { value: dummyTex as THREE.Texture },
    uFowTex: fowUniforms.uFowTex,
    uFowCenter: fowUniforms.uFowCenter,
    uFowSize: fowUniforms.uFowSize,
    uFowMinVis: fowUniforms.uFowMinVis,
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    // Dorong fragmen air cukup jauh ke arah kamera supaya air SELALU menang
    // lawan tanah saat permukaannya nyaris sebidang (area dangkal/pantai).
    // renderOrder 2 membuat air tergambar setelah tanah → keputusan akhir
    // depth test ini yang menentukan tanpa flicker.
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      attribute vec2 aFlow;
      attribute float aDepth;
      attribute float aEdge;

      uniform float uTime;
      uniform float uWaveHeight;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;

      varying vec3 vWorldPos;
      varying vec2 vFlow;
      varying float vDepth;
      varying float vEdge;
      varying float vGouraudDiff;
      varying float vGouraudSpec;
      varying float vFresnel;
      varying float vWaveCrest;
      varying float vFogDepth;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        // Gelombang mengikuti arah aliran per-vertex (aFlow — pure world fn,
        // identik antar chunk → tetap tanpa crack) — riak mengalir ke hilir.
        vec2 gdir = vec2(0.78, 0.63);
        vec2 wdir = length(aFlow) > 0.05 ? normalize(aFlow) : gdir;
        float along = dot(worldPos.xz, wdir);
        float across = dot(worldPos.xz, vec2(-wdir.y, wdir.x));

        float ph1 = along * 1.25 - uTime * 2.3 + sin(across * 0.75) * 0.9;
        float ph2 = (worldPos.x * 0.85 - worldPos.z * 0.92) + uTime * 1.95;

        float amp = uWaveHeight * 0.62 * (0.45 + min(1.0, aDepth * 0.65));
        float w1 = sin(ph1) * amp;
        float w2 = cos(ph2) * (amp * 0.58);
        // Hebohkan dasar +0.05 supaya permukaan air selalu sedikit di atas tanah
        // datar di tepi dangkal (mencegah z-fighting pasir/air).
        worldPos.y += w1 + w2 + 0.05;

        // Analytical Gouraud vertex normal — diluruskan ke atas supaya shading
        // air halus tanpa band diagonal yang menonjol (gaya flat 3D yang tenang).
        float dHx = cos(ph1) * 1.25 * gdir.x * amp - sin(ph2) * 0.85 * (amp * 0.58);
        float dHz = cos(ph1) * 1.25 * gdir.y * amp + sin(ph2) * 0.92 * (amp * 0.58);
        vec3 N = normalize(mix(vec3(-dHx * 1.15, 1.0, -dHz * 1.15), vec3(0.0, 1.0, 0.0), 0.45));

        vec3 V = normalize(cameraPosition - worldPos.xyz);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);

        // Classic Gouraud per-vertex diffuse + sparkling sun specular + grazing Fresnel!
        vGouraudDiff = 0.66 + max(dot(N, L), 0.0) * 0.42;
        vGouraudSpec = pow(max(dot(N, H), 0.0), 20.0);
        vFresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.4);
        vWaveCrest = clamp((w1 + w2) / max(0.001, amp * 1.58) * 0.5 + 0.5, 0.0, 1.0);

        vWorldPos = worldPos.xyz;
        vFlow = aFlow;
        vDepth = aDepth;
        vEdge = aEdge;

        vec4 mvPos = viewMatrix * worldPos;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uFoamColor;
      uniform vec3 uSpecColor;
      uniform vec3 uEmissiveColor;
      uniform float uEmissiveStrength;
      uniform float uOpacity;
      uniform float uReflectStrength;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uRainIntensity;
      uniform vec2 uResolution;
      uniform float uUseSsr;
      uniform sampler2D tScreenColor;

      uniform sampler2D uFowTex;
      uniform vec2 uFowCenter;
      uniform float uFowSize;
      uniform float uFowMinVis;

      varying vec3 vWorldPos;
      varying vec2 vFlow;
      varying float vDepth;
      varying float vEdge;
      varying float vGouraudDiff;
      varying float vGouraudSpec;
      varying float vFresnel;
      varying float vWaveCrest;
      varying float vFogDepth;

      void main() {
        float flowMag = length(vFlow);

        // Fase global (sama dengan vertex) — kontinu antar tile tanpa garis kisi.
        vec2 gdir = vec2(0.78, 0.63);
        vec2 perpDir = vec2(-gdir.y, gdir.x);
        float depthT = clamp(vDepth / 1.85, 0.0, 1.0);
        float uAlong = dot(vWorldPos.xz, gdir) - uTime * 1.55;
        float uAcross = dot(vWorldPos.xz, perpDir);

        // Riak kecil mengikuti arah aliran masing-masing sungai (bukan arah global):
        // garis tipis sejajar aliran, bergerak ke hilir, dash pendek — halus.
        vec2 fdir = flowMag > 0.05 ? normalize(vFlow) : gdir;
        vec2 fperp = vec2(-fdir.y, fdir.x);
        float fAlong = dot(vWorldPos.xz, fdir) - uTime * (0.9 + flowMag * 0.8);
        float fAcross = dot(vWorldPos.xz, fperp);
        float ripplePhase = sin(fAcross * 7.0 + sin(fAlong * 1.3) * 0.4);
        float dash = smoothstep(0.1, 0.7, sin(fAlong * 2.6 + fAcross * 1.2));
        float rippleLine = smoothstep(0.84, 0.98, ripplePhase) * dash;
        float currentFoam =
          rippleLine *
          clamp((flowMag - 0.3) * 0.55, 0.0, 0.2) *
          clamp(depthT * 1.5 + 0.2, 0.0, 1.0);

        // Shallow-to-deep Gouraud base color — tanpa tint crest (tanpa band diagonal)
        vec3 baseCol = mix(uShallowColor, uDeepColor, depthT);
        baseCol *= vGouraudDiff;

        // Animated shoreline contact foam — aEdge kontinu dari medan bicubic:
        // ~0.5 tepat di garis pantai, ~0.22 satu tile ke dalam, 0 di air dalam.
        float shoreWave = sin(vEdge * 14.0 - uTime * 3.4 + uAlong * 1.5) * 0.5 + 0.5;
        float shoreFoam = smoothstep(0.32, 0.52, vEdge + shoreWave * 0.06) * 0.72;

        // Cheap Screen-Space Reflection (SSR) + Sky Gradient Reflection fallback
        vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
        vec2 rippleOff = vec2(
          sin(uAlong * 2.4 + uAcross * 1.8) * 0.011,
          cos(uAcross * 2.6 - uTime * 2.1) * 0.008
        );
        vec3 skyRefl = mix(uSkyColor * 0.82, uSunColor * 1.05, clamp(vWaveCrest * 0.55 + vFresnel * 0.45, 0.0, 1.0));
        vec3 reflCol = skyRefl;

        if (uUseSsr > 0.5) {
          // Sample scene above the water fragment in screen space (super-cheap orthographic planar SSR!)
          float lift = 0.065 + (1.0 - screenUv.y) * 0.14;
          vec2 ssrUv = vec2(
            clamp(screenUv.x + rippleOff.x, 0.01, 0.99),
            clamp(screenUv.y + lift + rippleOff.y, 0.01, 0.99)
          );
          vec3 ssrSample = texture2D(tScreenColor, ssrUv).rgb;
          float edgeFade = smoothstep(0.98, 0.78, ssrUv.y) * smoothstep(0.01, 0.08, ssrUv.x) * smoothstep(0.99, 0.92, ssrUv.x);
          reflCol = mix(skyRefl, ssrSample * 1.08, edgeFade * 0.72);
        }

        float reflAmount = clamp((0.18 + vFresnel * 0.65) * uReflectStrength, 0.0, 0.78);
        vec3 col = mix(baseCol, reflCol, reflAmount);

        // Crisp Gouraud solar specular glints + emissive glow (lava / bioluminescent alien waters!)
        col += uSpecColor * uSunColor * (vGouraudSpec * 0.3);
        col += uEmissiveColor * (uEmissiveStrength * (0.78 + vWaveCrest * 0.24));

        // Animated raindrop splash rings on water surface during rain & storm!
        if (uRainIntensity > 0.05) {
          vec2 cell = floor(vWorldPos.xz * 1.45);
          vec2 local = fract(vWorldPos.xz * 1.45) - 0.5;
          float rnd = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
          float cycle = fract(uTime * 1.85 + rnd);
          float ringDist = abs(length(local) - cycle * 0.44);
          float ring = (1.0 - smoothstep(0.015, 0.065, ringDist)) * (1.0 - cycle) * uRainIntensity;
          col = mix(col, uFoamColor, clamp(ring * 0.75, 0.0, 0.7));
        }

        // Composite shoreline & river current foam
        col = mix(col, uFoamColor, clamp(shoreFoam + currentFoam, 0.0, 0.85));

        // Fog-of-War dimming matching terrain
        vec2 fowUv = (vWorldPos.xz - uFowCenter) / uFowSize + 0.5;
        float fowVis = uFowMinVis;
        if (fowUv.x >= 0.0 && fowUv.x <= 1.0 && fowUv.y >= 0.0 && fowUv.y <= 1.0) {
          fowVis = max(uFowMinVis, texture2D(uFowTex, fowUv).r);
        }
        vec3 fowTint = mix(vec3(0.20, 0.17, 0.27), vec3(1.0), fowVis);
        col *= fowTint;

        // Exponential atmospheric distance fog matching scene.fog
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        float alpha = clamp(mix(uOpacity * 0.78, min(0.98, uOpacity + 0.1), depthT) + shoreFoam * 0.2, 0.45, 0.98);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  return {
    material,
    applyEcosystem(nextEco) {
      uniforms.uShallowColor.value.setHex(nextEco.water.shallowHex);
      uniforms.uDeepColor.value.setHex(nextEco.water.deepHex);
      uniforms.uFoamColor.value.setHex(nextEco.water.foamHex);
      uniforms.uSpecColor.value.setHex(nextEco.water.specHex);
      uniforms.uEmissiveColor.value.setHex(nextEco.water.emissiveHex);
      uniforms.uEmissiveStrength.value = nextEco.water.emissiveStrength;
      uniforms.uOpacity.value = nextEco.water.opacity;
      uniforms.uReflectStrength.value = nextEco.water.reflectStrength;
      uniforms.uWaveHeight.value = nextEco.water.waveHeight;
    },
    update(
      elapsed,
      sunDir,
      sunColor,
      skyColor,
      fogColor,
      fogDensity,
      rainIntensity,
      resolutionW,
      resolutionH,
      ssrTexture
    ) {
      uniforms.uTime.value = elapsed;
      uniforms.uSunDir.value.copy(sunDir).normalize();
      uniforms.uSunColor.value.copy(sunColor);
      uniforms.uSkyColor.value.copy(skyColor);
      uniforms.uFogColor.value.copy(fogColor);
      uniforms.uFogDensity.value = fogDensity;
      uniforms.uRainIntensity.value = rainIntensity;
      uniforms.uResolution.value.set(Math.max(1, resolutionW), Math.max(1, resolutionH));
      if (ssrTexture) {
        uniforms.tScreenColor.value = ssrTexture;
        uniforms.uUseSsr.value = 1.0;
      } else {
        uniforms.tScreenColor.value = dummyTex;
        uniforms.uUseSsr.value = 0.0;
      }
    },
    dispose() {
      dummyTex.dispose();
      material.dispose();
    },
  };
}
