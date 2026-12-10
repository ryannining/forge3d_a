import { generateNewPlanetMap } from '../src/engine/worldMapManager';
import { setActiveWorldMap, setActiveMapEdits, sampleWorldTile } from '../src/engine/openWorld';

for (const seed of [1, 55, 777, 1234, 9999]) {
  const map = generateNewPlanetMap({
    name: 'S',
    ecosystem: 'mars',
    seed,
    terrainPreset: 'balanced',
    waterPreset: 'river_lake',
    weather: 'clear',
    includeStarterBase: false,
    includeStarterActors: false,
  });
  setActiveWorldMap(map);
  setActiveMapEdits(map);
  const sp = map.spawnPoint!;
  const t = sampleWorldTile(Math.round(sp.x), Math.round(sp.z));
  let minH = 255, maxH = 0;
  for (let nz = -1; nz <= 1; nz++) {
    for (let nx = -1; nx <= 1; nx++) {
      const nt = sampleWorldTile(Math.round(sp.x) + nx, Math.round(sp.z) + nz);
      if (nt.waterInfo) continue;
      minH = Math.min(minH, nt.height);
      maxH = Math.max(maxH, nt.height);
    }
  }
  const ok = !t.waterInfo && t.walkable && t.height >= 48 && t.height <= 128 && maxH - minH <= 40;
  console.log(`seed=${seed} spawn=(${sp.x},${sp.z}) h=${t.height} walk=${t.walkable} flat=${maxH - minH} → ${ok ? 'OK' : 'GAGAL'}`);
}
