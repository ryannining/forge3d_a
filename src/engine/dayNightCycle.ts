import * as THREE from 'three';
import { BiomeId, isDefaultColonyEnabled } from './openWorld';
import { getPlanetEcosystem, PlanetEcosystemDef } from './planetEcosystems';
import { WeatherFrameResult } from './weatherSystem';

const _sunColor = new THREE.Color();
const _rimColor = new THREE.Color();
const _skyColor = new THREE.Color();
const _groundColor = new THREE.Color();
const _fogColor = new THREE.Color();

// Reusable per-frame planetary keyframe scratch colors (zero allocations in tick!)
const _nightSky = new THREE.Color();
const _dawnSky = new THREE.Color();
const _daySky = new THREE.Color();
const _sunsetSky = new THREE.Color();
const _duskSky = new THREE.Color();

const _nightSun = new THREE.Color();
const _dawnSun = new THREE.Color();
const _daySun = new THREE.Color();
const _sunsetSun = new THREE.Color();
const _duskSun = new THREE.Color();

const _rimDay = new THREE.Color();
const _rimNight = new THREE.Color();
const _stormTint = new THREE.Color(0x1f2b3d);
const _lightningTint = new THREE.Color(0xe0f2fe);

const COL_CAVE_AMBIENT = new THREE.Color(0x130e26); // Deep purple-indigo crystal cavern ambience
const COL_CAVE_KEY = new THREE.Color(0xcbd5f5);
const COL_CAVE_SKY = new THREE.Color(0x94a3c8);
const _caveKeyColor = new THREE.Color();
const _caveSkyColor = new THREE.Color();

export interface MarsLightingRig {
  sunLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  playerLamp: THREE.SpotLight;
  colonyPointLights: THREE.PointLight[];
  dustPoints: THREE.Points;
  starPoints: THREE.Points;
  update: (
    timeOfDay: number,
    playerPos: THREE.Vector3,
    biome: BiomeId,
    lampEnabled: boolean,
    elapsed: number,
    scene: THREE.Scene,
    colonyWindowMaterial: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial,
    crystalMaterial: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial,
    ecosystem?: PlanetEcosystemDef,
    weatherFx?: WeatherFrameResult
  ) => void;
  dispose: () => void;
}

const COLONY_FLOODLIGHT_SPOTS = [
  { x: 7.5, y: 3.4, z: 7.5, color: 0xf59e0b },
  { x: 16.5, y: 3.4, z: 16.0, color: 0x38bdf8 },
  { x: 4.5, y: 3.4, z: 15.5, color: 0xfb923c },
];

export function createMarsLightingRig(
  scene: THREE.Scene,
  isSoftwareGl: boolean
): MarsLightingRig {
  // 1. Directional Key Sunlight with always-on crisp soft shadows following the player
  const sunLight = new THREE.DirectionalLight(0xff9b54, 2.75);
  sunLight.position.set(-18, 17, 22);
  sunLight.target.position.set(11, 0.5, 11);
  sunLight.castShadow = true;
  const shadowRes = isSoftwareGl ? 1024 : 2048;
  sunLight.shadow.mapSize.width = shadowRes;
  sunLight.shadow.mapSize.height = shadowRes;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 96;
  const d = 26;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0007;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // 2. Warm Opposite Horizon Rim Light (keeps shadow-side edges readable with atmospheric rim glow)
  const rimLight = new THREE.DirectionalLight(0xff7e6b, 0.48);
  rimLight.position.set(22, 10, -16);
  rimLight.target.position.set(11, 0.5, 11);
  rimLight.castShadow = false;
  scene.add(rimLight);
  scene.add(rimLight.target);

  // 3. Balanced Sky / Planetary Ground Bounce Fill (intentionally restrained so shadows stay rich)
  const hemiLight = new THREE.HemisphereLight(0xf29b79, 0x3d1614, 0.52);
  scene.add(hemiLight);

  // 4. Dim High-Altitude Night/Cave Overhead Spotlight (shadowless, wide feathered cone, zero harsh contrast)
  const playerLamp = new THREE.SpotLight(0xebe2d0, 0.0, 42, Math.PI / 3.4, 0.94, 0.5);
  playerLamp.castShadow = false;
  playerLamp.position.set(13.5, 14.5, 13.5);
  playerLamp.target.position.set(11, 0, 11);
  scene.add(playerLamp);
  scene.add(playerLamp.target);

  // 5. No hardcoded static colony floodlights
  const colonyPointLights: THREE.PointLight[] = [];

  // 6. Drifting Atmospheric Motes (wrapped dynamically in a 64x64 box centered on playerPos)
  const dustCount = 300;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 64 + 11;
    dustPositions[i * 3 + 1] = 1.1 + Math.random() * 5.6;
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 64 + 11;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xffc494,
    size: 0.14,
    transparent: true,
    opacity: 0.36,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  // 7. Distant Night Stars (centered relative to playerPos)
  const starCount = 260;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 42 + Math.random() * 28;
    starPositions[i * 3] = Math.cos(angle) * dist;
    starPositions[i * 3 + 1] = 16 + Math.random() * 26;
    starPositions[i * 3 + 2] = Math.sin(angle) * dist;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xe2e8f0,
    size: 0.24,
    transparent: true,
    opacity: 0.0,
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  scene.add(starPoints);

  // Subtle atmospheric distance fog
  scene.fog = new THREE.FogExp2(0xeb7f63, 0.0082);
  scene.background = new THREE.Color(0xeb7f63);

  let caveBlend = 0;

  return {
    sunLight,
    rimLight,
    hemiLight,
    playerLamp,
    colonyPointLights,
    dustPoints,
    starPoints,
    update(
      timeOfDay,
      playerPos,
      biome,
      lampEnabled,
      elapsed,
      targetScene,
      colonyWindowMaterial,
      crystalMaterial,
      ecosystem,
      weatherFx
    ) {
      const eco = ecosystem ?? getPlanetEcosystem('mars');
      const atmo = eco.atmosphere;
      const skyDarken = weatherFx?.skyDarken ?? 0;
      const fogMult = weatherFx?.fogMultiplier ?? 1;
      const lightningFlash = weatherFx?.lightningFlash ?? 0;

      // Smoothly transition cave darkness factor
      const targetCave = biome === 'cave' ? 1 : 0;
      caveBlend = THREE.MathUtils.lerp(caveBlend, targetCave, 0.06);

      // Sun arc across 24h (06:00 sunrise -> 12:00 zenith -> 16:30 golden sunset -> 18:30 dusk)
      const dayPhase = ((timeOfDay - 6) / 24) * Math.PI * 2;
      const sunElevation = Math.sin(dayPhase);
      const sunHoriz = Math.cos(dayPhase);

      // Snap shadow center slightly to reduce shadow-edge shimmer during walking
      const snapX = Math.round(playerPos.x * 4) / 4;
      const snapZ = Math.round(playerPos.z * 4) / 4;

      // Low-angle diagonal planetary sun so terrain steps, domes & characters cast long sculptural shadows
      const sunOffsetX = sunHoriz * 26 - 6;
      const sunOffsetY = Math.max(8.5, sunElevation * 22 + 10.5);
      const sunOffsetZ = 18 - sunHoriz * 6;

      sunLight.position.set(snapX + sunOffsetX, sunOffsetY, snapZ + sunOffsetZ);
      sunLight.target.position.set(snapX, 0.5, snapZ);

      // Opposite warm/cool horizon rim light
      rimLight.position.set(snapX - sunOffsetX * 0.85, 10, snapZ - sunOffsetZ * 0.85);
      rimLight.target.position.set(snapX, 0.5, snapZ);

      _nightSky.setHex(atmo.nightSky);
      _dawnSky.setHex(atmo.dawnSky);
      _daySky.setHex(atmo.daySky);
      _sunsetSky.setHex(atmo.sunsetSky);
      _duskSky.setHex(atmo.duskSky);

      _nightSun.setHex(atmo.nightSun);
      _dawnSun.setHex(atmo.dawnSun);
      _daySun.setHex(atmo.daySun);
      _sunsetSun.setHex(atmo.sunsetSun);
      _duskSun.setHex(atmo.duskSun);

      // Interpolate sky & key sun across the planetary 24-hour cycle
      if (timeOfDay >= 5 && timeOfDay < 8.5) {
        const k = (timeOfDay - 5) / 3.5;
        _skyColor.copy(_nightSky).lerp(_dawnSky, Math.min(1, k * 1.4));
        if (k > 0.5) _skyColor.lerp(_daySky, (k - 0.5) * 2);
        _sunColor.copy(_nightSun).lerp(_dawnSun, Math.min(1, k * 1.5));
        if (k > 0.5) _sunColor.lerp(_daySun, (k - 0.5) * 2);
      } else if (timeOfDay >= 8.5 && timeOfDay < 15.0) {
        _skyColor.copy(_daySky);
        _sunColor.copy(_daySun);
      } else if (timeOfDay >= 15.0 && timeOfDay < 18.2) {
        const k = (timeOfDay - 15.0) / 3.2;
        _skyColor.copy(_daySky).lerp(_sunsetSky, Math.min(1, k * 1.4));
        _sunColor.copy(_daySun).lerp(_sunsetSun, Math.min(1, k * 1.3));
      } else if (timeOfDay >= 18.2 && timeOfDay < 20.2) {
        const k = (timeOfDay - 18.2) / 2.0;
        _skyColor.copy(_sunsetSky).lerp(_duskSky, Math.min(1, k * 1.3));
        if (k > 0.55) _skyColor.lerp(_nightSky, (k - 0.55) / 0.45);
        _sunColor.copy(_sunsetSun).lerp(_duskSun, Math.min(1, k * 1.2));
        if (k > 0.6) _sunColor.lerp(_nightSun, (k - 0.6) / 0.4);
      } else {
        _skyColor.copy(_nightSky);
        _sunColor.copy(_nightSun);
      }

      // Weather cloud darkening & thunderstorm lightning sky flash
      if (skyDarken > 0.005) {
        _skyColor.lerp(_stormTint, Math.min(0.72, skyDarken));
      }
      if (lightningFlash > 0.01) {
        _skyColor.lerp(_lightningTint, Math.min(0.85, lightningFlash * 0.45));
      }

      // Keep fog razor-sharp inside caves and weather-responsive outdoors
      _fogColor.copy(_skyColor).lerp(COL_CAVE_AMBIENT, caveBlend * 0.48);
      (targetScene.background as THREE.Color).copy(_fogColor);
      if (targetScene.fog instanceof THREE.FogExp2) {
        targetScene.fog.color.copy(_fogColor);
        const outdoorFog = atmo.fogDensity * fogMult;
        targetScene.fog.density = THREE.MathUtils.lerp(outdoorFog, 0.0082, caveBlend);
      }

      const daylightFactor = THREE.MathUtils.clamp((sunElevation + 0.22) / 1.22, 0, 1);
      const nightFactor = 1 - daylightFactor;

      // Directional key light + crisp shadows outdoors & inside caves
      _caveKeyColor.copy(_sunColor).lerp(COL_CAVE_KEY, caveBlend * 0.45);
      if (lightningFlash > 0.01) {
        _caveKeyColor.lerp(_lightningTint, Math.min(0.8, lightningFlash * 0.4));
      }
      sunLight.color.copy(_caveKeyColor);
      const weatherLightAtten = 1 - skyDarken * 0.48;
      const outdoorIntensity =
        (0.85 + daylightFactor * 2.15) * weatherLightAtten + lightningFlash * 1.35;
      sunLight.intensity = THREE.MathUtils.lerp(outdoorIntensity, 1.85, caveBlend);

      // Planet-specific rim light in daylight, cool moonlit/cavern rim at night & inside caves
      _rimDay.setHex(atmo.rimDay);
      _rimNight.setHex(atmo.rimNight);
      _rimColor.copy(_rimDay).lerp(_rimNight, Math.max(nightFactor * 0.75, caveBlend * 0.65));
      rimLight.color.copy(_rimColor);
      rimLight.intensity = THREE.MathUtils.lerp(
        (0.32 + daylightFactor * 0.28) * (1 - skyDarken * 0.3),
        0.48,
        caveBlend
      );

      _groundColor.setHex(atmo.groundBounce).lerp(COL_CAVE_AMBIENT, caveBlend * 0.55);
      _caveSkyColor.copy(_skyColor).lerp(COL_CAVE_SKY, Math.max(caveBlend * 0.5, nightFactor * 0.45));
      hemiLight.color.copy(_caveSkyColor);
      hemiLight.groundColor.copy(_groundColor);
      hemiLight.intensity = THREE.MathUtils.lerp(
        0.46 + daylightFactor * 0.22 + lightningFlash * 0.45,
        0.52,
        caveBlend
      );

      // Colony floodlights (only enabled on maps with the default Primus Colony)
      const colonyOn = isDefaultColonyEnabled();
      const floodStrength = colonyOn ? 0.65 + nightFactor * 3.4 : 0;
      colonyPointLights.forEach((pt) => {
        pt.intensity = floodStrength;
      });
      colonyWindowMaterial.emissiveIntensity = 0.75 + nightFactor * 1.45;

      // Cave crystal emissive pulse
      const pulse = 1.35 + Math.sin(elapsed * 2.4) * 0.28;
      crystalMaterial.emissiveIntensity = pulse + nightFactor * 0.45;

      // Dim high-altitude shadowless overhead spotlight at night/cave/heavy storm
      playerLamp.position.set(playerPos.x + 2.4, playerPos.y + 14.0, playerPos.z + 2.4);
      playerLamp.target.position.set(playerPos.x, playerPos.y, playerPos.z);
      playerLamp.target.updateMatrixWorld();
      const needLamp = Math.max(nightFactor, caveBlend * 0.75, skyDarken * 0.65);
      playerLamp.intensity = lampEnabled ? needLamp * 2.15 : 0;

      // Wrap drifting planetary dust motes around playerPos (hidden inside caves for crisp air)
      dustMat.color.setHex(atmo.dustColor);
      const posAttr = dustGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < dustCount; i++) {
        let nx = posAttr.getX(i) + 0.022;
        let nz = posAttr.getZ(i) + 0.006;
        if (nx - playerPos.x > 32) nx -= 64;
        else if (nx - playerPos.x < -32) nx += 64;
        if (nz - playerPos.z > 32) nz -= 64;
        else if (nz - playerPos.z < -32) nz += 64;
        posAttr.setX(i, nx);
        posAttr.setZ(i, nz);
      }
      posAttr.needsUpdate = true;
      dustMat.opacity = 0.34 * (1 - caveBlend) * (1 - skyDarken * 0.6);

      // Stars centered overhead during clear nights (hidden by storm clouds & caves)
      starPoints.position.set(playerPos.x, 0, playerPos.z);
      starMat.opacity =
        THREE.MathUtils.clamp((nightFactor - 0.35) * 1.4, 0, 0.9) *
        (1 - caveBlend) *
        Math.max(0, 1 - skyDarken * 1.8);
    },
    dispose() {
      dustGeo.dispose();
      dustMat.dispose();
      starGeo.dispose();
      starMat.dispose();
    },
  };
}

