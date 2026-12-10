import { getPlanetEcosystem } from '../src/engine/planetEcosystems';
import { colorForHeightAdaptive, colorForRockAdaptive } from '../src/engine/mapColors';

const eco = getPlanetEcosystem('mars');
console.log('palet Mars map2d:', JSON.stringify(eco.map2d));
for (const h of [48, 64, 96, 128, 160, 192, 224, 255]) {
  const c = colorForHeightAdaptive(eco, h, 48, 255);
  const r = colorForRockAdaptive(eco, h, 48, 255);
  console.log(`H=${h} tanah=${c}  rock=${r}`);
}
