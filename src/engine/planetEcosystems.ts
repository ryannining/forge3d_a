export type PlanetEcosystemId =
  | 'mars'
  | 'earth_temperate'
  | 'earth_archipelago'
  | 'ice_europa'
  | 'alien_biolum'
  | 'volcanic_io';

export type WeatherType = 'clear' | 'rain' | 'storm' | 'dust_storm' | 'snow';

export type TerrainPresetId =
  | 'balanced'
  | 'river_valley'
  | 'archipelago'
  | 'highlands'
  | 'flat_sandbox';

export type WaterPresetId = 'none' | 'ponds' | 'river_lake' | 'ocean_islands';

export type WaterBodyKind = 'river' | 'lake' | 'pond';

export interface WaterBody {
  id: string;
  name: string;
  kind: WaterBodyKind;
  /** For rivers: ordered downstream polyline points */
  points?: { x: number; z: number }[];
  /** Titik kontrol ASLI spline dari editor (jarang). `points` = hasil flatten
   *  (padat) untuk konsumsi 3D; editing/drag bekerja di sini lalu re-bake. */
  splineControls?: { x: number; z: number }[];
  /** River channel width in tiles (2..10) */
  width?: number;
  /** Downstream flow speed multiplier (0.5..2.8) */
  flowSpeed?: number;
  /** For lakes & ponds: center coordinates & radii */
  x?: number;
  z?: number;
  radiusX?: number;
  radiusZ?: number;
  /** Water surface elevation in terrain height steps (0..255, default ~54) */
  surfaceStep: number;
}

export interface PlanetAtmospherePalette {
  nightSky: number;
  dawnSky: number;
  daySky: number;
  sunsetSky: number;
  duskSky: number;
  nightSun: number;
  dawnSun: number;
  daySun: number;
  sunsetSun: number;
  duskSun: number;
  rimDay: number;
  rimNight: number;
  groundBounce: number;
  dustColor: number;
  fogDensity: number;
}

export interface PlanetWaterVisuals {
  shallowHex: number;
  deepHex: number;
  foamHex: number;
  specHex: number;
  emissiveHex: number;
  emissiveStrength: number;
  opacity: number;
  reflectStrength: number;
  waveHeight: number;
  minimapHex: string;
  minimapDeepHex: string;
}

export interface PlanetEcosystemDef {
  id: PlanetEcosystemId;
  nameId: string;
  nameEn: string;
  descId: string;
  descEn: string;
  badgeColor: string;
  previewSwatches: [string, string, string, string];
  /** Ground / plains 4-tone palette */
  groundPalette: [number, number, number, number];
  /** Natural path / low basin 3-tone palette */
  pathPalette: [number, number, number];
  /** Elevated ridge / mountain rock 4-tone palette */
  rockPalette: [number, number, number, number];
  /** Shoreline sand / bank / crust 3-tone palette */
  shorePalette: [number, number, number];
  /** Subterranean cave stone 4-tone palette */
  cavePalette: [number, number, number, number];
  /** Small ground pebbles */
  pebbleColors: [number, number, number, number];
  /** High plateau tint pair */
  highGroundHex: [number, number];
  /** 2D World Builder top-down map colors */
  map2d: {
    groundLow: string;
    groundMid: string;
    groundHigh: string;
    path: string;
    rock: string;
    shore: string;
    waterShallow: string;
    waterDeep: string;
  };
  water: PlanetWaterVisuals;
  atmosphere: PlanetAtmospherePalette;
  defaultWaterLevel: number | null;
  defaultWeather: WeatherType;
  allowedWeathers: WeatherType[];
}

export const WEATHER_META: Record<
  WeatherType,
  { labelId: string; labelEn: string; color: string }
> = {
  clear: { labelId: 'Cerah', labelEn: 'Clear', color: '#fbbf24' },
  rain: { labelId: 'Hujan', labelEn: 'Rain', color: '#38bdf8' },
  storm: { labelId: 'Badai Petir', labelEn: 'Thunderstorm', color: '#818cf8' },
  dust_storm: { labelId: 'Badai Debu', labelEn: 'Dust Storm', color: '#f97316' },
  snow: { labelId: 'Badai Salju', labelEn: 'Snowstorm', color: '#e0f2fe' },
};

export const ALL_WEATHER_TYPES: WeatherType[] = ['clear', 'rain', 'storm', 'dust_storm', 'snow'];

export const PLANET_ECOSYSTEMS: Record<PlanetEcosystemId, PlanetEcosystemDef> = {
  mars: {
    id: 'mars',
    nameId: 'Mars Frontier',
    nameEn: 'Mars Frontier',
    descId: 'Gurun terakota merah, ngarai tebing batu karat, dan langit senja jingga.',
    descEn: 'Red terracotta dunes, rusty canyon mesas, and warm amber-peach skies.',
    badgeColor: '#ea580c',
    previewSwatches: ['#df6b32', '#be4920', '#8b2e16', '#38bdf8'],
    groundPalette: [0xbe4920, 0xcb5424, 0xd65f2b, 0xdf6b32],
    pathPalette: [0xe27d3b, 0xe98a46, 0xdd7536],
    rockPalette: [0x8b2e16, 0x9b361a, 0xaa3f1e, 0x7c2612],
    shorePalette: [0x9e4b2c, 0xb05a37, 0x8a3d22],
    cavePalette: [0x2a1f47, 0x352859, 0x201738, 0x3f3069],
    pebbleColors: [0x8e3016, 0xb4441c, 0xd9662d, 0xe88946],
    highGroundHex: [0xc75225, 0xb3421d],
    map2d: {
      groundLow: '#c95729',
      groundMid: '#d96a35',
      groundHigh: '#b2411c',
      path: '#e38343',
      rock: '#8d2f17',
      shore: '#a55635',
      waterShallow: '#22a6b3',
      waterDeep: '#135e78',
    },
    water: {
      shallowHex: 0x2cb5c4,
      deepHex: 0x0f4c64,
      foamHex: 0xd9f7ff,
      specHex: 0xffd4a6,
      emissiveHex: 0x06202b,
      emissiveStrength: 0.12,
      opacity: 0.84,
      reflectStrength: 0.55,
      waveHeight: 0.055,
      minimapHex: '#22a6b3',
      minimapDeepHex: '#135e78',
    },
    atmosphere: {
      nightSky: 0x0b0e1a,
      dawnSky: 0xc4604a,
      daySky: 0xe68c64,
      sunsetSky: 0xeb7f63,
      duskSky: 0x524b73,
      nightSun: 0x8ea6cc,
      dawnSun: 0xffad66,
      daySun: 0xffe7c2,
      sunsetSun: 0xff9b54,
      duskSun: 0xf4726b,
      rimDay: 0xff7e6b,
      rimNight: 0x38bdf8,
      groundBounce: 0x4a2422,
      dustColor: 0xffc494,
      fogDensity: 0.0082,
    },
    defaultWaterLevel: null,
    defaultWeather: 'clear',
    allowedWeathers: ['clear', 'dust_storm', 'storm', 'rain'],
  },

  earth_temperate: {
    id: 'earth_temperate',
    nameId: 'Bumi / Terra Hijau',
    nameEn: 'Earth Temperate',
    descId: 'Padang rumput subur, sungai biru mengalir, danau tenang, dan bukit batu abu-abu.',
    descEn: 'Lush green meadows, flowing sapphire rivers, clear lakes, and alpine cliffs.',
    badgeColor: '#16a34a',
    previewSwatches: ['#4f9a45', '#3b7d38', '#d4be8d', '#2491c8'],
    groundPalette: [0x3d7f3a, 0x488f41, 0x549c48, 0x62a951],
    pathPalette: [0xb99a69, 0xc7a978, 0xa88a5b],
    rockPalette: [0x5d6773, 0x6e7985, 0x4c5560, 0x7e8a96],
    shorePalette: [0xd9c393, 0xcab282, 0xe3cf9e],
    cavePalette: [0x343a46, 0x434a58, 0x262b35, 0x525a69],
    pebbleColors: [0x6e7884, 0x8b95a0, 0x4e5964, 0x9ea790],
    highGroundHex: [0x588c4a, 0x49763e],
    map2d: {
      groundLow: '#44893e',
      groundMid: '#549d49',
      groundHigh: '#3d7437',
      path: '#c0a272',
      rock: '#66717e',
      shore: '#d9c291',
      waterShallow: '#2ca9d8',
      waterDeep: '#165a96',
    },
    water: {
      shallowHex: 0x30b6d9,
      deepHex: 0x114f88,
      foamHex: 0xf0fbff,
      specHex: 0xffffff,
      emissiveHex: 0x08233a,
      emissiveStrength: 0.1,
      opacity: 0.82,
      reflectStrength: 0.68,
      waveHeight: 0.06,
      minimapHex: '#2ca9d8',
      minimapDeepHex: '#165a96',
    },
    atmosphere: {
      nightSky: 0x0a1326,
      dawnSky: 0xd98f7a,
      daySky: 0x7bc2eb,
      sunsetSky: 0xe6956c,
      duskSky: 0x3b4d7a,
      nightSun: 0x9cb9e8,
      dawnSun: 0xffc387,
      daySun: 0xfff8e6,
      sunsetSun: 0xffa863,
      duskSun: 0xd9888c,
      rimDay: 0x9bd7ff,
      rimNight: 0x60a5fa,
      groundBounce: 0x2a452d,
      dustColor: 0xd9f2d0,
      fogDensity: 0.0072,
    },
    defaultWaterLevel: 50,
    defaultWeather: 'clear',
    allowedWeathers: ['clear', 'rain', 'storm'],
  },

  earth_archipelago: {
    id: 'earth_archipelago',
    nameId: 'Kepulauan Tropis',
    nameEn: 'Tropical Ocean World',
    descId: 'Pulau-pulau pasir emas dikelilingi lautan biru toska luas dengan ombak hidup.',
    descEn: 'Golden-sand emerald islands surrounded by sparkling turquoise tropical seas.',
    badgeColor: '#0ea5e9',
    previewSwatches: ['#22c55e', '#e7cf96', '#06b6d4', '#0369a1'],
    groundPalette: [0x3d994c, 0x4ca856, 0x5cb661, 0x328540],
    pathPalette: [0xe6cf96, 0xedd8a4, 0xd9bf84],
    rockPalette: [0x6b6f6a, 0x7d8078, 0x575b56, 0x8c8d82],
    shorePalette: [0xf2dea6, 0xe8d094, 0xf7e6b5],
    cavePalette: [0x2a3b45, 0x364a57, 0x1e2b33, 0x445c6b],
    pebbleColors: [0xd9c28a, 0x7d847c, 0x5d705c, 0xe8d9aa],
    highGroundHex: [0x3b8f48, 0x2e7539],
    map2d: {
      groundLow: '#48a454',
      groundMid: '#5ab560',
      groundHigh: '#32823e',
      path: '#ead59f',
      rock: '#70746e',
      shore: '#f2dea6',
      waterShallow: '#14c8d8',
      waterDeep: '#095b8f',
    },
    water: {
      shallowHex: 0x1bd4d4,
      deepHex: 0x08558c,
      foamHex: 0xf4ffff,
      specHex: 0xfffce8,
      emissiveHex: 0x063547,
      emissiveStrength: 0.14,
      opacity: 0.8,
      reflectStrength: 0.72,
      waveHeight: 0.085,
      minimapHex: '#14c8d8',
      minimapDeepHex: '#095b8f',
    },
    atmosphere: {
      nightSky: 0x08172b,
      dawnSky: 0xf0a084,
      daySky: 0x67d0f5,
      sunsetSky: 0xf29368,
      duskSky: 0x344e7d,
      nightSun: 0x99d1ff,
      dawnSun: 0xffcc88,
      daySun: 0xfffbe8,
      sunsetSun: 0xffa65c,
      duskSun: 0xe68482,
      rimDay: 0x7de3ff,
      rimNight: 0x38bdf8,
      groundBounce: 0x234c54,
      dustColor: 0xe8fbff,
      fogDensity: 0.0068,
    },
    defaultWaterLevel: 67,
    defaultWeather: 'clear',
    allowedWeathers: ['clear', 'rain', 'storm'],
  },

  ice_europa: {
    id: 'ice_europa',
    nameId: 'Planet Es Europa',
    nameEn: 'Glacial World Europa',
    descId: 'Hamparan salju gletser, sungai es beku, danau arktik, dan badai salju.',
    descEn: 'Frozen glacial snowfields, icy cobalt ridges, arctic lakes, and snowstorms.',
    badgeColor: '#38bdf8',
    previewSwatches: ['#e2eff8', '#a5d4f0', '#4d7aa3', '#155e75'],
    groundPalette: [0xcde3f2, 0xdbeaf7, 0xe8f3fc, 0xbcd8eb],
    pathPalette: [0x9fc2db, 0xadcde3, 0x8fb5d1],
    rockPalette: [0x4c6b8a, 0x5c7d9e, 0x3b5673, 0x6c8ead],
    shorePalette: [0x9ad0e8, 0x84c2de, 0xb0dcf0],
    cavePalette: [0x1c3452, 0x264469, 0x13243b, 0x315682],
    pebbleColors: [0x7da4c4, 0xbcd8eb, 0x4d6c8a, 0xe0f2fe],
    highGroundHex: [0xa9cce3, 0x8eb8d4],
    map2d: {
      groundLow: '#cfe4f3',
      groundMid: '#e1effa',
      groundHigh: '#b5d2e8',
      path: '#9bc0db',
      rock: '#4f6e8e',
      shore: '#8ec8e3',
      waterShallow: '#22a8c4',
      waterDeep: '#0f4769',
    },
    water: {
      shallowHex: 0x38c6e0,
      deepHex: 0x0c3c5c,
      foamHex: 0xf5fcff,
      specHex: 0xe0f7ff,
      emissiveHex: 0x0b364d,
      emissiveStrength: 0.16,
      opacity: 0.85,
      reflectStrength: 0.76,
      waveHeight: 0.048,
      minimapHex: '#22a8c4',
      minimapDeepHex: '#0f4769',
    },
    atmosphere: {
      nightSky: 0x071324,
      dawnSky: 0x99b8db,
      daySky: 0xb7dcf2,
      sunsetSky: 0xb0a3d9,
      duskSky: 0x364a78,
      nightSun: 0x8cd0ff,
      dawnSun: 0xd9e8ff,
      daySun: 0xf5fbff,
      sunsetSun: 0xdfc4ff,
      duskSun: 0x8bb6f2,
      rimDay: 0xbae6fd,
      rimNight: 0x38bdf8,
      groundBounce: 0x3a546e,
      dustColor: 0xf0f9ff,
      fogDensity: 0.0085,
    },
    defaultWaterLevel: 50,
    defaultWeather: 'snow',
    allowedWeathers: ['clear', 'snow', 'storm'],
  },

  alien_biolum: {
    id: 'alien_biolum',
    nameId: 'Planet Exo-Xenon',
    nameEn: 'Exo-Xenon Biolum',
    descId: 'Ekosistem alien lumut ungu-toska dengan sungai energi neon dan badai elektrik.',
    descEn: 'Teal-violet alien flora plains, glowing bioluminescent rivers, and neon storms.',
    badgeColor: '#a855f7',
    previewSwatches: ['#2e6b6b', '#524082', '#2dd4bf', '#c084fc'],
    groundPalette: [0x2a5f63, 0x326d70, 0x3c527a, 0x454578],
    pathPalette: [0x58467a, 0x67528c, 0x4b3c6b],
    rockPalette: [0x292345, 0x362e59, 0x1f1a36, 0x443a6e],
    shorePalette: [0x26787a, 0x328c8a, 0x1e6166],
    cavePalette: [0x1c1438, 0x261b4a, 0x130d26, 0x332461],
    pebbleColors: [0x463a75, 0x2dd4bf, 0x7c5cb8, 0x2d5e66],
    highGroundHex: [0x4c3f7a, 0x3a3061],
    map2d: {
      groundLow: '#2d6669',
      groundMid: '#3a5778',
      groundHigh: '#4b417a',
      path: '#624e87',
      rock: '#2b2447',
      shore: '#2a8082',
      waterShallow: '#2dd4bf',
      waterDeep: '#0f5e6e',
    },
    water: {
      shallowHex: 0x34f0d8,
      deepHex: 0x0d4f66,
      foamHex: 0xcffef5,
      specHex: 0xe8c4ff,
      emissiveHex: 0x14b8a6,
      emissiveStrength: 0.48,
      opacity: 0.86,
      reflectStrength: 0.65,
      waveHeight: 0.065,
      minimapHex: '#2dd4bf',
      minimapDeepHex: '#0f5e6e',
    },
    atmosphere: {
      nightSky: 0x09071a,
      dawnSky: 0x5c3e85,
      daySky: 0x3e6b82,
      sunsetSky: 0x75428a,
      duskSky: 0x2b2459,
      nightSun: 0x67e8f9,
      dawnSun: 0xd8b4fe,
      daySun: 0xdcfcf7,
      sunsetSun: 0xf0abfc,
      duskSun: 0x818cf8,
      rimDay: 0x2dd4bf,
      rimNight: 0xc084fc,
      groundBounce: 0x203b4a,
      dustColor: 0x5eead4,
      fogDensity: 0.0088,
    },
    defaultWaterLevel: 54,
    defaultWeather: 'rain',
    allowedWeathers: ['clear', 'rain', 'storm'],
  },

  volcanic_io: {
    id: 'volcanic_io',
    nameId: 'Planet Vulkanik Io',
    nameEn: 'Volcanic World Io',
    descId: 'Dataran basal hangus, tebing obsidian, sungai magma menyala, dan badai abu.',
    descEn: 'Charred basalt flats, obsidian ridges, flowing incandescent magma rivers, and ash storms.',
    badgeColor: '#ef4444',
    previewSwatches: ['#3d3538', '#5c433e', '#f97316', '#facc15'],
    groundPalette: [0x383236, 0x453d40, 0x524544, 0x2e292c],
    pathPalette: [0x594943, 0x69554d, 0x4a3d38],
    rockPalette: [0x241f24, 0x2e272e, 0x1b171c, 0x3d3238],
    shorePalette: [0x6e3221, 0x823c24, 0x572619],
    cavePalette: [0x211518, 0x2e1c20, 0x170e10, 0x3d2429],
    pebbleColors: [0x4a3d3d, 0x8c3923, 0x2b2529, 0xd96126],
    highGroundHex: [0x3b2e31, 0x2b2226],
    map2d: {
      groundLow: '#3c3539',
      groundMid: '#4c4142',
      groundHigh: '#2c262a',
      path: '#635049',
      rock: '#211c21',
      shore: '#7a3723',
      waterShallow: '#f97316',
      waterDeep: '#b91c1c',
    },
    water: {
      shallowHex: 0xfacc15,
      deepHex: 0xdc2626,
      foamHex: 0xfef08a,
      specHex: 0xfff7ed,
      emissiveHex: 0xf97316,
      emissiveStrength: 1.15,
      opacity: 0.96,
      reflectStrength: 0.35,
      waveHeight: 0.045,
      minimapHex: '#f97316',
      minimapDeepHex: '#b91c1c',
    },
    atmosphere: {
      nightSky: 0x12080a,
      dawnSky: 0x7a2e22,
      daySky: 0x6e3a2e,
      sunsetSky: 0x993a24,
      duskSky: 0x3d1c24,
      nightSun: 0xfb923c,
      dawnSun: 0xffa05c,
      daySun: 0xffcfa3,
      sunsetSun: 0xff7838,
      duskSun: 0xe64c3c,
      rimDay: 0xfb923c,
      rimNight: 0xf97316,
      groundBounce: 0x451a14,
      dustColor: 0xfdba74,
      fogDensity: 0.0102,
    },
    defaultWaterLevel: 48,
    defaultWeather: 'dust_storm',
    allowedWeathers: ['clear', 'dust_storm', 'storm'],
  },
};

export const ALL_PLANET_ECOSYSTEMS: PlanetEcosystemId[] = [
  'mars',
  'earth_temperate',
  'earth_archipelago',
  'ice_europa',
  'alien_biolum',
  'volcanic_io',
];

export function getPlanetEcosystem(id?: PlanetEcosystemId): PlanetEcosystemDef {
  if (id && PLANET_ECOSYSTEMS[id]) return PLANET_ECOSYSTEMS[id];
  return PLANET_ECOSYSTEMS.mars;
}
