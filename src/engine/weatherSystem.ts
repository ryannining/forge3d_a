import * as THREE from 'three';
import { PlanetEcosystemDef, WeatherType } from './planetEcosystems';

export interface WeatherFrameResult {
  /** 0 = bright clear sky, up to 0.58 = heavy dark storm clouds */
  skyDarken: number;
  /** Extra exponential fog density multiplier */
  fogMultiplier: number;
  /** Instantaneous lightning sky illumination boost (0..2.2) */
  lightningFlash: number;
  /** 0..1 rain intensity for water surface splash ripples */
  rainIntensity: number;
}

export interface WeatherSystemController {
  group: THREE.Group;
  update: (
    dt: number,
    elapsed: number,
    weather: WeatherType,
    eco: PlanetEcosystemDef,
    playerX: number,
    playerZ: number,
    activeCaveId: string | null,
    onThunder?: () => void
  ) => WeatherFrameResult;
  dispose: () => void;
}

const BOX_W = 54;
const BOX_H = 18;
const RAIN_COUNT = 1350;
const SNOW_COUNT = 780;
const DUST_COUNT = 620;
const BOLT_SEGMENTS = 10;

export function createWeatherSystem(
  scene: THREE.Scene,
  isSoftwareGl: boolean
): WeatherSystemController {
  const group = new THREE.Group();
  scene.add(group);

  // 1. Angled Falling Rain Streaks (single LineSegments draw call!)
  const rainCount = isSoftwareGl ? 650 : RAIN_COUNT;
  const rainPositions = new Float32Array(rainCount * 2 * 3);
  const rainOrigins = new Float32Array(rainCount * 3);
  const rainSpeeds = new Float32Array(rainCount);
  for (let i = 0; i < rainCount; i++) {
    rainOrigins[i * 3] = (Math.random() - 0.5) * BOX_W;
    rainOrigins[i * 3 + 1] = Math.random() * BOX_H;
    rainOrigins[i * 3 + 2] = (Math.random() - 0.5) * BOX_W;
    rainSpeeds[i] = 16 + Math.random() * 9;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xcbe8ff,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.visible = false;
  group.add(rainLines);

  // 2. Drifting Snowflakes (Points)
  const snowCount = isSoftwareGl ? 380 : SNOW_COUNT;
  const snowPositions = new Float32Array(snowCount * 3);
  const snowPhases = new Float32Array(snowCount);
  for (let i = 0; i < snowCount; i++) {
    snowPositions[i * 3] = (Math.random() - 0.5) * BOX_W;
    snowPositions[i * 3 + 1] = Math.random() * BOX_H;
    snowPositions[i * 3 + 2] = (Math.random() - 0.5) * BOX_W;
    snowPhases[i] = Math.random() * Math.PI * 2;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  const snowMat = new THREE.PointsMaterial({
    color: 0xf1f8ff,
    size: 0.22,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  snowPoints.visible = false;
  group.add(snowPoints);

  // 3. Swirling Planetary Dust / Volcanic Ash Storm Sheets (Points)
  const dustCount = isSoftwareGl ? 320 : DUST_COUNT;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustSpeeds = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * BOX_W;
    dustPositions[i * 3 + 1] = 0.4 + Math.random() * 10;
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * BOX_W;
    dustSpeeds[i] = 10 + Math.random() * 8;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xf9a56b,
    size: 0.34,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  dustPoints.visible = false;
  group.add(dustPoints);

  // 4. Jagged 3D Lightning Bolt (for Thunderstorms)
  const boltPositions = new Float32Array((BOLT_SEGMENTS + 1) * 3);
  const boltGeo = new THREE.BufferGeometry();
  boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPositions, 3));
  const boltMat = new THREE.LineBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const boltLine = new THREE.Line(boltGeo, boltMat);
  boltLine.frustumCulled = false;
  boltLine.visible = false;
  group.add(boltLine);

  const boltLight = new THREE.PointLight(0xdbeafe, 0, 55, 1.2);
  scene.add(boltLight);

  let lightningTimer = 3.2;
  let lightningFlash = 0;
  let boltVisibleTimer = 0;
  let pendingThunderTimer = -1;
  let smoothDarken = 0;
  let smoothFogMult = 1;
  let smoothRain = 0;

  const spawnLightningBolt = (cx: number, cz: number, eco: PlanetEcosystemDef) => {
    const angle = Math.random() * Math.PI * 2;
    const dist = 7 + Math.random() * 14;
    const bx = cx + Math.cos(angle) * dist;
    const bz = cz + Math.sin(angle) * dist;

    const pos = boltGeo.attributes.position as THREE.BufferAttribute;
    let curX = bx + (Math.random() - 0.5) * 4;
    let curZ = bz + (Math.random() - 0.5) * 4;
    for (let i = 0; i <= BOLT_SEGMENTS; i++) {
      const t = i / BOLT_SEGMENTS;
      const y = (1 - t) * 22 + 0.5;
      const jitter = i === 0 || i === BOLT_SEGMENTS ? 0 : 1.35;
      const px = THREE.MathUtils.lerp(curX, bx, t) + (Math.random() - 0.5) * jitter;
      const pz = THREE.MathUtils.lerp(curZ, bz, t) + (Math.random() - 0.5) * jitter;
      pos.setXYZ(i, px, y, pz);
    }
    pos.needsUpdate = true;

    const boltColor = eco.id === 'alien_biolum' ? 0xd8b4fe : eco.id === 'volcanic_io' ? 0xfdba74 : 0xe0f2fe;
    boltMat.color.setHex(boltColor);
    boltLight.color.setHex(boltColor);
    boltLight.position.set(bx, 10, bz);
    boltLine.visible = true;
    boltVisibleTimer = 0.16;
    lightningFlash = 1.95;
    pendingThunderTimer = 0.22 + Math.random() * 0.45;
  };

  return {
    group,
    update(dt, elapsed, weather, eco, playerX, playerZ, activeCaveId, onThunder) {
      const inCave = activeCaveId !== null;
      const activeWeather: WeatherType = inCave ? 'clear' : weather;

      const targetDarken =
        activeWeather === 'storm'
          ? 0.52
          : activeWeather === 'rain'
          ? 0.28
          : activeWeather === 'dust_storm'
          ? 0.22
          : activeWeather === 'snow'
          ? 0.12
          : 0;
      const targetFogMult =
        activeWeather === 'dust_storm'
          ? 2.25
          : activeWeather === 'storm'
          ? 1.75
          : activeWeather === 'snow'
          ? 1.65
          : activeWeather === 'rain'
          ? 1.38
          : 1.0;
      const targetRain =
        activeWeather === 'storm' ? 1.0 : activeWeather === 'rain' ? 0.68 : 0.0;

      smoothDarken = THREE.MathUtils.damp(smoothDarken, targetDarken, 3.2, dt);
      smoothFogMult = THREE.MathUtils.damp(smoothFogMult, targetFogMult, 3.2, dt);
      smoothRain = THREE.MathUtils.damp(smoothRain, targetRain, 4.0, dt);

      // Rain / Storm streaks
      const showRain = activeWeather === 'rain' || activeWeather === 'storm';
      rainLines.visible = showRain;
      if (showRain) {
        const isStorm = activeWeather === 'storm';
        const windX = isStorm ? 4.8 : 1.4;
        const windZ = isStorm ? 2.1 : 0.6;
        const streakLen = isStorm ? 1.35 : 0.92;
        const pos = rainGeo.attributes.position as THREE.BufferAttribute;

        for (let i = 0; i < rainCount; i++) {
          let rx = rainOrigins[i * 3] + windX * dt;
          let ry = rainOrigins[i * 3 + 1] - rainSpeeds[i] * (isStorm ? 1.35 : 1.0) * dt;
          let rz = rainOrigins[i * 3 + 2] + windZ * dt;

          if (ry < 0) {
            ry += BOX_H;
            rx = (Math.random() - 0.5) * BOX_W;
            rz = (Math.random() - 0.5) * BOX_W;
          }
          if (rx > BOX_W * 0.5) rx -= BOX_W;
          else if (rx < -BOX_W * 0.5) rx += BOX_W;
          if (rz > BOX_W * 0.5) rz -= BOX_W;
          else if (rz < -BOX_W * 0.5) rz += BOX_W;

          rainOrigins[i * 3] = rx;
          rainOrigins[i * 3 + 1] = ry;
          rainOrigins[i * 3 + 2] = rz;

          const wx = playerX + rx;
          const wz = playerZ + rz;
          const vIdx = i * 2;
          pos.setXYZ(vIdx, wx, ry, wz);
          pos.setXYZ(vIdx + 1, wx - windX * 0.08 * streakLen, ry + streakLen, wz - windZ * 0.08 * streakLen);
        }
        pos.needsUpdate = true;
        rainMat.color.setHex(eco.id === 'alien_biolum' ? 0x99f6e4 : 0xcbe8ff);
        rainMat.opacity = isStorm ? 0.56 : 0.4;
      }

      // Snowstorm
      const showSnow = activeWeather === 'snow';
      snowPoints.visible = showSnow;
      if (showSnow) {
        const pos = snowGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < snowCount; i++) {
          let sx = pos.getX(i) + (Math.sin(elapsed * 1.4 + snowPhases[i]) * 1.6 + 2.2) * dt;
          let sy = pos.getY(i) - (2.4 + (i % 5) * 0.28) * dt;
          let sz = pos.getZ(i) + (Math.cos(elapsed * 1.1 + snowPhases[i]) * 1.1 + 0.8) * dt;

          if (sy < 0.1) sy += BOX_H;
          if (sx - playerX > BOX_W * 0.5) sx -= BOX_W;
          else if (sx - playerX < -BOX_W * 0.5) sx += BOX_W;
          if (sz - playerZ > BOX_W * 0.5) sz -= BOX_W;
          else if (sz - playerZ < -BOX_W * 0.5) sz += BOX_W;

          pos.setXYZ(i, sx, sy, sz);
        }
        pos.needsUpdate = true;
      }

      // Dust / Ash Storm
      const showDust = activeWeather === 'dust_storm';
      dustPoints.visible = showDust;
      if (showDust) {
        const pos = dustGeo.attributes.position as THREE.BufferAttribute;
        dustMat.color.setHex(eco.atmosphere.dustColor);
        for (let i = 0; i < dustCount; i++) {
          let dx = pos.getX(i) + dustSpeeds[i] * dt;
          let dy = pos.getY(i) + Math.sin(elapsed * 2.5 + i) * 0.65 * dt;
          let dz = pos.getZ(i) + dustSpeeds[i] * 0.34 * dt;

          if (dy < 0.35) dy = 9.5;
          else if (dy > 10.5) dy = 0.5;
          if (dx - playerX > BOX_W * 0.5) dx -= BOX_W;
          else if (dx - playerX < -BOX_W * 0.5) dx += BOX_W;
          if (dz - playerZ > BOX_W * 0.5) dz -= BOX_W;
          else if (dz - playerZ < -BOX_W * 0.5) dz += BOX_W;

          pos.setXYZ(i, dx, dy, dz);
        }
        pos.needsUpdate = true;
      }

      // Storm Lightning & Delayed Thunder
      if (activeWeather === 'storm') {
        lightningTimer -= dt;
        if (lightningTimer <= 0) {
          spawnLightningBolt(playerX, playerZ, eco);
          lightningTimer = 4.2 + Math.random() * 6.5;
        }
      } else {
        boltLine.visible = false;
        boltVisibleTimer = 0;
      }

      if (boltVisibleTimer > 0) {
        boltVisibleTimer -= dt;
        if (boltVisibleTimer <= 0) {
          boltLine.visible = false;
        }
      }

      if (pendingThunderTimer > 0) {
        pendingThunderTimer -= dt;
        if (pendingThunderTimer <= 0) {
          pendingThunderTimer = -1;
          onThunder?.();
        }
      }

      lightningFlash = Math.max(0, lightningFlash - dt * 6.5);
      boltLight.intensity = lightningFlash * 6.0;

      return {
        skyDarken: smoothDarken,
        fogMultiplier: smoothFogMult,
        lightningFlash,
        rainIntensity: smoothRain,
      };
    },
    dispose() {
      scene.remove(group);
      scene.remove(boltLight);
      rainGeo.dispose();
      rainMat.dispose();
      snowGeo.dispose();
      snowMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      boltGeo.dispose();
      boltMat.dispose();
    },
  };
}
