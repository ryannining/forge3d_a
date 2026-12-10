import * as THREE from 'three';
import { PolyMeshBuilder, createRigGouraudMaterials, shadeHex } from './gouraudPolyEngine';
import { MicroVoxelRig, OBJECT_DATABASE, createMicroVoxelRig } from './voxelObjectCatalog';
import { getActiveCombatThemeId, type CombatThemeId } from './battleSystem';

export type InteriorTileKind =
  | 'void'
  | 'metal_floor'
  | 'stone_floor'
  | 'carpet_red'
  | 'carpet_blue'
  | 'wood_deck'
  | 'sand_pit'
  | 'glass_floor'
  | 'wall'
  | 'door_exit';

export type InteriorFurnitureKind =
  | 'bar_counter'
  | 'bar_stool'
  | 'table_round'
  | 'office_desk'
  | 'server_rack'
  | 'med_bed'
  | 'locker'
  | 'sofa'
  | 'potted_plant'
  | 'jukebox'
  | 'crate'
  | 'bookshelf'
  | 'scroll_desk'
  | 'wooden_chest'
  | 'brazier'
  | 'weapon_rack'
  | 'alchemy_table'
  | 'barrel_stack'
  | 'throne_chair'
  | 'npc_bartender'
  | 'npc_officer'
  | 'npc_scholar'
  | 'npc_blacksmith'
  | 'npc_innkeeper'
  | 'db_object';

export interface InteriorFurnitureItem {
  uid: string;
  kind: InteriorFurnitureKind;
  /** Used when kind === 'db_object' (any character NPC, small fauna, flora, rock, weapon, or AI custom object) */
  objectId?: string;
  /** Optional custom display name (great for interior NPCs or landmarks) */
  customName?: string;
  /** Optional custom dialogue shown when player clicks this NPC/object */
  customDialog?: string;
  /** Optional scale multiplier (0.5 .. 1.8) */
  scale?: number;
  x: number;
  z: number;
  rotY: number; // 0, Math.PI/2, Math.PI, 1.5*Math.PI
}

export type InteriorLightingPreset =
  | 'warm_bar'
  | 'cool_office'
  | 'clean_med'
  | 'industrial'
  | 'tavern_hearth'
  | 'royal_study'
  | 'alchemy_cellar'
  | 'castle_armory';

export interface InteriorBlueprint {
  id: string;
  name: string;
  templateId: string;
  width: number;
  height: number;
  lightingPreset: InteriorLightingPreset;
  /** Row-major (z * width + x) array of tile kinds */
  tiles: InteriorTileKind[];
  furniture: InteriorFurnitureItem[];
}

export const INTERIOR_TILE_META: Record<
  InteriorTileKind,
  { labelId: string; labelEn: string; colorHex: number; mapColor: string; walkable: boolean }
> = {
  void: {
    labelId: 'Kosong (Potong Ruang)',
    labelEn: 'Void (Cutout)',
    colorHex: 0x090c10,
    mapColor: '#0b0e14',
    walkable: false,
  },
  metal_floor: {
    labelId: 'Lantai Baja',
    labelEn: 'Steel Floor',
    colorHex: 0x3b4454,
    mapColor: '#3b4454',
    walkable: true,
  },
  stone_floor: {
    labelId: 'Lantai Batu Kastil',
    labelEn: 'Castle Stone Floor',
    colorHex: 0x57524b,
    mapColor: '#6b645c',
    walkable: true,
  },
  carpet_red: {
    labelId: 'Karpet Merah',
    labelEn: 'Red Carpet',
    colorHex: 0x7c2d2d,
    mapColor: '#8c3131',
    walkable: true,
  },
  carpet_blue: {
    labelId: 'Karpet Biru',
    labelEn: 'Blue Carpet',
    colorHex: 0x253b63,
    mapColor: '#284574',
    walkable: true,
  },
  wood_deck: {
    labelId: 'Dek Kayu',
    labelEn: 'Wood Deck',
    colorHex: 0x6e472b,
    mapColor: '#7a5031',
    walkable: true,
  },
  sand_pit: {
    labelId: 'Taman Pasir Mars',
    labelEn: 'Mars Sand Garden',
    colorHex: 0xa64b2a,
    mapColor: '#a64b2a',
    walkable: true,
  },
  glass_floor: {
    labelId: 'Lantai Kaca Tech',
    labelEn: 'Tech Glass Floor',
    colorHex: 0x1e4d63,
    mapColor: '#1f5f7a',
    walkable: true,
  },
  wall: {
    labelId: 'Dinding / Sekat',
    labelEn: 'Wall / Divider',
    colorHex: 0x64748b,
    mapColor: '#94a3b8',
    walkable: false,
  },
  door_exit: {
    labelId: 'Pintu Keluar',
    labelEn: 'Exit Door',
    colorHex: 0x10b981,
    mapColor: '#10b981',
    walkable: true,
  },
};

export const INTERIOR_FURNITURE_META: Record<
  InteriorFurnitureKind,
  {
    labelId: string;
    labelEn: string;
    shortTag: string;
    mapColor: string;
    blocksWalk: boolean;
    isNpc?: boolean;
    dialogId?: string;
    dialogEn?: string;
  }
> = {
  bar_counter: { labelId: 'Meja Bar', labelEn: 'Bar Counter', shortTag: 'BAR', mapColor: '#b45309', blocksWalk: true },
  bar_stool: { labelId: 'Kursi Bar', labelEn: 'Bar Stool', shortTag: 'KRS', mapColor: '#dc2626', blocksWalk: false },
  table_round: { labelId: 'Meja Bundar', labelEn: 'Round Table', shortTag: 'MJA', mapColor: '#c2783e', blocksWalk: true },
  office_desk: { labelId: 'Meja Kantor + PC', labelEn: 'Office Desk + PC', shortTag: 'DSK', mapColor: '#38bdf8', blocksWalk: true },
  server_rack: { labelId: 'Rak Server', labelEn: 'Server Rack', shortTag: 'SRV', mapColor: '#22c55e', blocksWalk: true },
  med_bed: { labelId: 'Ranjang Medis', labelEn: 'Medical Bed', shortTag: 'MED', mapColor: '#e2e8f0', blocksWalk: true },
  locker: { labelId: 'Loker / Lemari', labelEn: 'Storage Locker', shortTag: 'LKR', mapColor: '#64748b', blocksWalk: true },
  sofa: { labelId: 'Sofa Santai', labelEn: 'Lounge Sofa', shortTag: 'SFA', mapColor: '#ea580c', blocksWalk: true },
  potted_plant: { labelId: 'Pot Tanaman', labelEn: 'Potted Plant', shortTag: 'POT', mapColor: '#4ade80', blocksWalk: false },
  jukebox: { labelId: 'Jukebox Neon', labelEn: 'Neon Jukebox', shortTag: 'JKB', mapColor: '#ec4899', blocksWalk: true },
  crate: { labelId: 'Peti Kargo', labelEn: 'Cargo Crate', shortTag: 'BOX', mapColor: '#d97706', blocksWalk: true },
  bookshelf: { labelId: 'Rak Buku & Gulungan', labelEn: 'Bookshelf & Scrolls', shortTag: 'BKU', mapColor: '#92400e', blocksWalk: true },
  scroll_desk: { labelId: 'Meja Tulis & Lilin', labelEn: 'Scholar Scroll Desk', shortTag: 'TUL', mapColor: '#b45309', blocksWalk: true },
  wooden_chest: { labelId: 'Peti Harta Kayu', labelEn: 'Wooden Chest', shortTag: 'PTI', mapColor: '#a16207', blocksWalk: true },
  brazier: { labelId: 'Anglo / Obor Api', labelEn: 'Fire Brazier', shortTag: 'API', mapColor: '#f97316', blocksWalk: true },
  weapon_rack: { labelId: 'Rak Pedang & Tombak', labelEn: 'Weapon Rack', shortTag: 'PDG', mapColor: '#94a3b8', blocksWalk: true },
  alchemy_table: { labelId: 'Meja Ramuan Alkimia', labelEn: 'Alchemy Table', shortTag: 'RAM', mapColor: '#10b981', blocksWalk: true },
  barrel_stack: { labelId: 'Tong Kayu', labelEn: 'Oak Barrels', shortTag: 'TNG', mapColor: '#78350f', blocksWalk: true },
  throne_chair: { labelId: 'Kursi Kayu Kerajaan', labelEn: 'Royal Oak Chair', shortTag: 'KRS', mapColor: '#b91c1c', blocksWalk: true },
  npc_bartender: {
    labelId: 'NPC Bartender',
    labelEn: 'Bartender NPC',
    shortTag: 'NPC',
    mapColor: '#f59e0b',
    blocksWalk: true,
    isNpc: true,
    dialogId: 'Selamat datang di Saloon! Ambil napas dulu sebelum turun ke gurun.',
    dialogEn: 'Welcome to the Saloon! Grab a drink before heading back out.',
  },
  npc_officer: {
    labelId: 'NPC Petugas Kantor',
    labelEn: 'Colony Officer NPC',
    shortTag: 'NPC',
    mapColor: '#60a5fa',
    blocksWalk: true,
    isNpc: true,
    dialogId: 'Laporan sektor aman. Kamu bisa atur ulang tata letak ruangan ini lewat Mode Bangun Interior.',
    dialogEn: 'Sector report is green. You can remodel this room anytime using Interior Build Mode.',
  },
  npc_scholar: {
    labelId: 'NPC Cendekiawan / Arsiparis',
    labelEn: 'Royal Scholar NPC',
    shortTag: 'NPC',
    mapColor: '#d97706',
    blocksWalk: true,
    isNpc: true,
    dialogId: 'Salam hormat, pengelana. Gulungan resep kuno dan catatan kerajaan tersimpan rapi di balai ini.',
    dialogEn: 'Greetings, traveler. Ancient crafting scrolls and royal records are safeguarded in this hall.',
  },
  npc_blacksmith: {
    labelId: 'NPC Pandai Besi',
    labelEn: 'Blacksmith NPC',
    shortTag: 'NPC',
    mapColor: '#ef4444',
    blocksWalk: true,
    isNpc: true,
    dialogId: 'Api tungku masih membara! Pedang baja dan perisai tempaan siap mengawal perjalananmu.',
    dialogEn: 'The forge burns bright! Tempered blades and iron shields are ready for your quest.',
  },
  npc_innkeeper: {
    labelId: 'NPC Pemilik Kedai / Tabib',
    labelEn: 'Innkeeper / Healer NPC',
    shortTag: 'NPC',
    mapColor: '#10b981',
    blocksWalk: true,
    isNpc: true,
    dialogId: 'Silakan duduk dekat perapian! Roti hangat, ramuan herbal, dan kabar terbaru kerajaan ada di sini.',
    dialogEn: 'Pull up a stool by the hearth! Warm bread, herbal tonics, and kingdom rumors await.',
  },
  db_object: {
    labelId: 'Objek Database',
    labelEn: 'Database Asset',
    shortTag: 'OBJ',
    mapColor: '#a855f7',
    blocksWalk: true,
  },
};

export const INTERIOR_LIGHTING_META: Record<
  InteriorLightingPreset,
  {
    labelId: string;
    labelEn: string;
    bgHex: number;
    hemiSky: number;
    keyHex: number;
    keyIntensity: number;
    wallHex?: number;
    baseFloorKind?: InteriorTileKind;
    fillHex?: number;
  }
> = {
  warm_bar: {
    labelId: 'Bar Hangat',
    labelEn: 'Warm Saloon',
    bgHex: 0x161114,
    hemiSky: 0xffd2a6,
    keyHex: 0xffb46b,
    keyIntensity: 1.35,
    wallHex: 0x6b5a4e,
    baseFloorKind: 'wood_deck',
    fillHex: 0xf59e0b,
  },
  cool_office: {
    labelId: 'Kantor Cerah',
    labelEn: 'Crisp Office',
    bgHex: 0x101620,
    hemiSky: 0xdbeafe,
    keyHex: 0xf1f5f9,
    keyIntensity: 1.45,
    wallHex: 0x64748b,
    baseFloorKind: 'metal_floor',
    fillHex: 0x38bdf8,
  },
  clean_med: {
    labelId: 'Klinik Steril',
    labelEn: 'Sterile Medbay',
    bgHex: 0x101c1d,
    hemiSky: 0xccfbf1,
    keyHex: 0xf8fafc,
    keyIntensity: 1.5,
    wallHex: 0x64748b,
    baseFloorKind: 'metal_floor',
    fillHex: 0x2dd4bf,
  },
  industrial: {
    labelId: 'Gudang Baja',
    labelEn: 'Industrial Bay',
    bgHex: 0x131519,
    hemiSky: 0xe2e8f0,
    keyHex: 0xfde68a,
    keyIntensity: 1.3,
    wallHex: 0x5c6675,
    baseFloorKind: 'metal_floor',
    fillHex: 0xf59e0b,
  },
  tavern_hearth: {
    labelId: 'Kedai & Perapian',
    labelEn: 'Tavern Hearth',
    bgHex: 0x18120e,
    hemiSky: 0xffdca8,
    keyHex: 0xffb86b,
    keyIntensity: 1.4,
    wallHex: 0x745943,
    baseFloorKind: 'wood_deck',
    fillHex: 0xf59e0b,
  },
  royal_study: {
    labelId: 'Balai & Arsip Kerajaan',
    labelEn: 'Royal Archive Hall',
    bgHex: 0x161311,
    hemiSky: 0xfde6c4,
    keyHex: 0xffd194,
    keyIntensity: 1.38,
    wallHex: 0x7c7368,
    baseFloorKind: 'stone_floor',
    fillHex: 0xfbbf24,
  },
  alchemy_cellar: {
    labelId: 'Ruang Tabib & Alkimia',
    labelEn: 'Apothecary & Alchemy',
    bgHex: 0x111715,
    hemiSky: 0xd1fae5,
    keyHex: 0xfde68a,
    keyIntensity: 1.32,
    wallHex: 0x63665d,
    baseFloorKind: 'stone_floor',
    fillHex: 0x34d399,
  },
  castle_armory: {
    labelId: 'Pandai Besi & Kastil',
    labelEn: 'Castle Forge & Armory',
    bgHex: 0x171210,
    hemiSky: 0xfed7aa,
    keyHex: 0xfdba74,
    keyIntensity: 1.36,
    wallHex: 0x6e665f,
    baseFloorKind: 'stone_floor',
    fillHex: 0xf97316,
  },
};

const ROOM_W = 14;
const ROOM_H = 12;

function makeBaseTiles(fill: InteriorTileKind, w = ROOM_W, h = ROOM_H): InteriorTileKind[] {
  const tiles: InteriorTileKind[] = Array(w * h).fill(fill);
  for (let x = 0; x < w; x++) {
    tiles[0 * w + x] = 'wall';
    tiles[(h - 1) * w + x] = 'wall';
  }
  for (let z = 0; z < h; z++) {
    tiles[z * w + 0] = 'wall';
    tiles[z * w + (w - 1)] = 'wall';
  }
  const mid = Math.floor(w / 2);
  tiles[(h - 1) * w + (mid - 1)] = 'door_exit';
  tiles[(h - 1) * w + mid] = 'door_exit';
  return tiles;
}

function paintRect(
  tiles: InteriorTileKind[],
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  kind: InteriorTileKind,
  w = ROOM_W,
  h = ROOM_H
): void {
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      if (x >= 0 && x < w && z >= 0 && z < h) {
        tiles[z * w + x] = kind;
      }
    }
  }
}

/** Auto-wraps every walkable floor tile that touches 'void' or map edge with neat perimeter walls */
export function autoWrapRoomWalls(bp: InteriorBlueprint): InteriorBlueprint {
  const nextTiles = [...bp.tiles];
  const { width, height } = bp;
  const isFloor = (t: InteriorTileKind) => t !== 'void' && t !== 'wall';

  for (let z = 0; z < height; z++) {
    for (let x = 0; x < width; x++) {
      const idx = z * width + x;
      if (nextTiles[idx] !== 'void') continue;
      let touchesFloor = false;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = x + dx;
          const nz = z + dz;
          if (nx >= 0 && nx < width && nz >= 0 && nz < height) {
            if (isFloor(bp.tiles[nz * width + nx])) {
              touchesFloor = true;
            }
          }
        }
      }
      if (touchesFloor) {
        nextTiles[idx] = 'wall';
      }
    }
  }
  return { ...bp, tiles: nextTiles };
}

export const BUILTIN_INTERIOR_TEMPLATES: InteriorBlueprint[] = [
  // 1. L-Shaped Bar Saloon (non-monotonous silhouette!)
  (() => {
    const tiles = makeBaseTiles('wood_deck');
    // Cut top-right corner into an L-shaped lounge saloon
    paintRect(tiles, 10, 0, 13, 4, 'void');
    paintRect(tiles, 9, 0, 9, 4, 'wall');
    paintRect(tiles, 9, 4, 13, 4, 'wall');
    paintRect(tiles, 2, 6, 11, 10, 'carpet_red');
    paintRect(tiles, 10, 6, 12, 8, 'sand_pit');
    return {
      id: 'tpl_bar',
      templateId: 'tpl_bar',
      name: 'Bar Koloni "Red Dust" (Bentuk L)',
      width: ROOM_W,
      height: ROOM_H,
      lightingPreset: 'warm_bar',
      tiles,
      furniture: [
        { uid: 'f1', kind: 'bar_counter', x: 3, z: 2, rotY: 0 },
        { uid: 'f2', kind: 'bar_counter', x: 4, z: 2, rotY: 0 },
        { uid: 'f3', kind: 'bar_counter', x: 5, z: 2, rotY: 0 },
        { uid: 'f4', kind: 'bar_counter', x: 6, z: 2, rotY: 0 },
        { uid: 'f5', kind: 'npc_bartender', x: 4, z: 1, rotY: 0 },
        { uid: 'f6', kind: 'bar_stool', x: 3, z: 3, rotY: 0 },
        { uid: 'f7', kind: 'bar_stool', x: 5, z: 3, rotY: 0 },
        { uid: 'f8', kind: 'jukebox', x: 8, z: 1, rotY: 0 },
        { uid: 'f9', kind: 'table_round', x: 3, z: 7, rotY: 0 },
        { uid: 'f10', kind: 'table_round', x: 8, z: 7, rotY: 0 },
        { uid: 'f11', kind: 'sofa', x: 1, z: 7, rotY: Math.PI / 2 },
        { uid: 'f12', kind: 'potted_plant', x: 11, z: 7, rotY: 0 },
        { uid: 'f13', kind: 'potted_plant', x: 12, z: 6, rotY: 0 },
        { uid: 'f15', kind: 'potted_plant', x: 1, z: 1, rotY: 0 },
      ],
    };
  })(),

  // 2. Stepped Executive Colony Office
  (() => {
    const tiles = makeBaseTiles('metal_floor');
    paintRect(tiles, 0, 0, 2, 3, 'void');
    paintRect(tiles, 3, 0, 3, 3, 'wall');
    paintRect(tiles, 0, 3, 3, 3, 'wall');
    paintRect(tiles, 4, 1, 12, 5, 'carpet_blue');
    paintRect(tiles, 6, 4, 6, 7, 'wall'); // executive divider
    paintRect(tiles, 1, 5, 5, 9, 'glass_floor');
    return {
      id: 'tpl_office',
      templateId: 'tpl_office',
      name: 'Kantor Administrasi Koloni',
      width: ROOM_W,
      height: ROOM_H,
      lightingPreset: 'cool_office',
      tiles,
      furniture: [
        { uid: 'o1', kind: 'office_desk', x: 8, z: 2, rotY: 0 },
        { uid: 'o2', kind: 'npc_officer', x: 8, z: 1, rotY: 0 },
        { uid: 'o3', kind: 'office_desk', x: 3, z: 6, rotY: 0 },
        { uid: 'o4', kind: 'npc_officer', customName: 'Staf Logistik', customDialog: 'Semua catatan pengiriman dan arsip proyek sudah masuk ke server!', x: 3, z: 5, rotY: 0 },
        { uid: 'o5', kind: 'server_rack', x: 12, z: 1, rotY: 0 },
        { uid: 'o6', kind: 'server_rack', x: 12, z: 2, rotY: 0 },
        { uid: 'o7', kind: 'locker', x: 1, z: 8, rotY: Math.PI / 2 },
        { uid: 'o8', kind: 'sofa', x: 10, z: 9, rotY: Math.PI },
        { uid: 'o9', kind: 'potted_plant', x: 12, z: 9, rotY: 0 },
      ],
    };
  })(),

  // 3. Bio-Dome Terrarium & Medbay Clinic
  (() => {
    const tiles = makeBaseTiles('metal_floor');
    paintRect(tiles, 2, 2, 11, 8, 'carpet_blue');
    paintRect(tiles, 9, 5, 12, 9, 'sand_pit');
    return {
      id: 'tpl_medbay',
      templateId: 'tpl_medbay',
      name: 'Klinik Medis & Terrarium Bio',
      width: ROOM_W,
      height: ROOM_H,
      lightingPreset: 'clean_med',
      tiles,
      furniture: [
        { uid: 'm1', kind: 'med_bed', x: 2, z: 2, rotY: 0 },
        { uid: 'm2', kind: 'med_bed', x: 5, z: 2, rotY: 0 },
        { uid: 'm3', kind: 'med_bed', x: 8, z: 2, rotY: 0 },
        { uid: 'm4', kind: 'office_desk', x: 2, z: 7, rotY: 0 },
        { uid: 'm5', kind: 'npc_scholar', customName: 'Petugas Medis', customDialog: 'Kami meracik obat medis dan memantau kesehatan tim di ruangan ini.', x: 2, z: 6, rotY: 0 },
        { uid: 'm6', kind: 'locker', x: 12, z: 2, rotY: -Math.PI / 2 },
        { uid: 'm7', kind: 'potted_plant', x: 10, z: 6, rotY: 0 },
        { uid: 'm8', kind: 'potted_plant', x: 11, z: 8, rotY: 0 },
      ],
    };
  })(),

  // 4. Armory & Workshop
  (() => {
    const tiles = makeBaseTiles('metal_floor');
    paintRect(tiles, 4, 4, 9, 7, 'glass_floor');
    return {
      id: 'tpl_armory',
      templateId: 'tpl_armory',
      name: 'Gudang & Bengkel Senjata',
      width: ROOM_W,
      height: ROOM_H,
      lightingPreset: 'industrial',
      tiles,
      furniture: [
        { uid: 'a1', kind: 'crate', x: 1, z: 1, rotY: 0 },
        { uid: 'a2', kind: 'crate', x: 2, z: 1, rotY: 0 },
        { uid: 'a3', kind: 'crate', x: 1, z: 2, rotY: 0 },
        { uid: 'a4', kind: 'locker', x: 11, z: 1, rotY: 0 },
        { uid: 'a5', kind: 'locker', x: 12, z: 1, rotY: 0 },
        { uid: 'a6', kind: 'office_desk', x: 6, z: 2, rotY: 0 },
        { uid: 'a7', kind: 'npc_officer', customName: 'Komandan Gudang Senjata', customDialog: 'Semua persenjataan tersimpan rapi. Klik Mode Bangun [B] kalau mau dekor ulang gudang.', x: 6, z: 1, rotY: 0 },
        { uid: 'a8', kind: 'server_rack', x: 12, z: 5, rotY: -Math.PI / 2 },
        { uid: 'a9', kind: 'crate', x: 11, z: 9, rotY: 0 },
        { uid: 'a10', kind: 'crate', x: 12, z: 9, rotY: 0 },
      ],
    };
  })(),

  // 5. Medieval Royal Archive & Scroll Hall (Fantasy / Kingdom / Historical)
  (() => {
    const tiles = makeBaseTiles('stone_floor');
    paintRect(tiles, 0, 0, 2, 3, 'void');
    paintRect(tiles, 3, 0, 3, 3, 'wall');
    paintRect(tiles, 0, 3, 3, 3, 'wall');
    paintRect(tiles, 4, 1, 12, 5, 'carpet_red');
    paintRect(tiles, 6, 4, 6, 7, 'wall');
    paintRect(tiles, 1, 5, 5, 9, 'wood_deck');
    return {
      id: 'tpl_medieval_archive',
      templateId: 'tpl_medieval_archive',
      name: 'Balai Gulungan & Arsip Kerajaan',
      width: ROOM_W,
      height: ROOM_H,
      lightingPreset: 'royal_study',
      tiles,
      furniture: [
        { uid: 'ma1', kind: 'scroll_desk', x: 8, z: 2, rotY: 0 },
        { uid: 'ma2', kind: 'npc_scholar', customName: 'Arsiparis Agung', customDialog: 'Semua kitab strategi, gulungan tempa, dan peta wilayah kerajaan tersimpan di balai ini.', x: 8, z: 1, rotY: 0 },
        { uid: 'ma3', kind: 'scroll_desk', x: 3, z: 6, rotY: 0 },
        { uid: 'ma4', kind: 'npc_scholar', customName: 'Juru Tulis Istana', customDialog: 'Catatan perbekalan dan resep ramuan sudah disalin ke perkamen baru!', x: 3, z: 5, rotY: 0 },
        { uid: 'ma5', kind: 'bookshelf', x: 12, z: 1, rotY: -Math.PI / 2 },
        { uid: 'ma6', kind: 'bookshelf', x: 12, z: 2, rotY: -Math.PI / 2 },
        { uid: 'ma7', kind: 'bookshelf', x: 12, z: 3, rotY: -Math.PI / 2 },
        { uid: 'ma8', kind: 'bookshelf', x: 1, z: 7, rotY: Math.PI / 2 },
        { uid: 'ma9', kind: 'wooden_chest', x: 1, z: 9, rotY: Math.PI / 2 },
        { uid: 'ma10', kind: 'brazier', x: 5, z: 2, rotY: 0 },
        { uid: 'ma11', kind: 'brazier', x: 11, z: 9, rotY: 0 },
        { uid: 'ma12', kind: 'throne_chair', x: 9, z: 9, rotY: Math.PI },
      ],
    };
  })(),

  // 6. Medieval Tavern & Hearth Hall
  (() => {
    const tiles = makeBaseTiles('wood_deck');
    paintRect(tiles, 10, 0, 13, 4, 'void');
    paintRect(tiles, 9, 0, 9, 4, 'wall');
    paintRect(tiles, 9, 4, 13, 4, 'wall');
    paintRect(tiles, 2, 6, 11, 10, 'carpet_red');
    paintRect(tiles, 10, 6, 12, 9, 'stone_floor');
    return {
      id: 'tpl_medieval_tavern',
      templateId: 'tpl_medieval_tavern',
      name: 'Kedai & Penginapan Kerajaan',
      width: ROOM_W,
      height: ROOM_H,
      lightingPreset: 'tavern_hearth',
      tiles,
      furniture: [
        { uid: 'mt1', kind: 'bar_counter', x: 3, z: 2, rotY: 0 },
        { uid: 'mt2', kind: 'bar_counter', x: 4, z: 2, rotY: 0 },
        { uid: 'mt3', kind: 'bar_counter', x: 5, z: 2, rotY: 0 },
        { uid: 'mt4', kind: 'bar_counter', x: 6, z: 2, rotY: 0 },
        { uid: 'mt5', kind: 'npc_innkeeper', customName: 'Pemilik Kedai', customDialog: 'Selamat datang di kedai! Hangatkan tubuh di dekat anglo dan rekrut kawan seperjuanganmu.', x: 4, z: 1, rotY: 0 },
        { uid: 'mt6', kind: 'bar_stool', x: 3, z: 3, rotY: 0 },
        { uid: 'mt7', kind: 'bar_stool', x: 5, z: 3, rotY: 0 },
        { uid: 'mt8', kind: 'barrel_stack', x: 8, z: 1, rotY: 0 },
        { uid: 'mt9', kind: 'barrel_stack', x: 1, z: 1, rotY: 0 },
        { uid: 'mt10', kind: 'table_round', x: 3, z: 7, rotY: 0 },
        { uid: 'mt11', kind: 'table_round', x: 8, z: 7, rotY: 0 },
        { uid: 'mt12', kind: 'brazier', x: 11, z: 7, rotY: 0 },
        { uid: 'mt13', kind: 'bookshelf', x: 1, z: 6, rotY: Math.PI / 2 },
        { uid: 'mt14', kind: 'wooden_chest', x: 12, z: 9, rotY: 0 },
      ],
    };
  })(),

  // 7. Medieval Blacksmith & Castle Armory
  (() => {
    const tiles = makeBaseTiles('stone_floor');
    paintRect(tiles, 4, 4, 9, 7, 'wood_deck');
    return {
      id: 'tpl_medieval_armory',
      templateId: 'tpl_medieval_armory',
      name: 'Pandai Besi & Gudang Senjata Kerajaan',
      width: ROOM_W,
      height: ROOM_H,
      lightingPreset: 'castle_armory',
      tiles,
      furniture: [
        { uid: 'mr1', kind: 'weapon_rack', x: 1, z: 1, rotY: 0 },
        { uid: 'mr2', kind: 'weapon_rack', x: 3, z: 1, rotY: 0 },
        { uid: 'mr3', kind: 'weapon_rack', x: 10, z: 1, rotY: 0 },
        { uid: 'mr4', kind: 'weapon_rack', x: 12, z: 1, rotY: 0 },
        { uid: 'mr5', kind: 'brazier', x: 2, z: 4, rotY: 0 },
        { uid: 'mr6', kind: 'brazier', x: 11, z: 4, rotY: 0 },
        { uid: 'mr7', kind: 'scroll_desk', x: 6, z: 2, rotY: 0 },
        { uid: 'mr8', kind: 'npc_blacksmith', customName: 'Empu Pandai Besi', customDialog: 'Pedang baja, busur panjang, dan perisai baru saja ditempa. Klik tombol toko untuk melihat persenjataan!', x: 6, z: 1, rotY: 0 },
        { uid: 'mr9', kind: 'wooden_chest', x: 1, z: 9, rotY: 0 },
        { uid: 'mr10', kind: 'barrel_stack', x: 12, z: 9, rotY: 0 },
        { uid: 'mr11', kind: 'wooden_chest', x: 11, z: 9, rotY: 0 },
      ],
    };
  })(),

  // 8. Medieval Apothecary & Alchemy Room
  (() => {
    const tiles = makeBaseTiles('stone_floor');
    paintRect(tiles, 2, 2, 11, 8, 'wood_deck');
    return {
      id: 'tpl_medieval_alchemy',
      templateId: 'tpl_medieval_alchemy',
      name: 'Rumah Tabib & Alkimia',
      width: ROOM_W,
      height: ROOM_H,
      lightingPreset: 'alchemy_cellar',
      tiles,
      furniture: [
        { uid: 'mc1', kind: 'alchemy_table', x: 3, z: 2, rotY: 0 },
        { uid: 'mc2', kind: 'alchemy_table', x: 6, z: 2, rotY: 0 },
        { uid: 'mc3', kind: 'bookshelf', x: 10, z: 1, rotY: 0 },
        { uid: 'mc4', kind: 'bookshelf', x: 11, z: 1, rotY: 0 },
        { uid: 'mc5', kind: 'scroll_desk', x: 3, z: 7, rotY: 0 },
        { uid: 'mc6', kind: 'npc_innkeeper', customName: 'Tabib & Peracik Ramuan', customDialog: 'Ramuan penyembuh, herbal gunung, dan roti bekal perjalanan selalu tersedia bagi para kesatria.', x: 3, z: 6, rotY: 0 },
        { uid: 'mc7', kind: 'brazier', x: 11, z: 6, rotY: 0 },
        { uid: 'mc8', kind: 'barrel_stack', x: 12, z: 8, rotY: 0 },
        { uid: 'mc9', kind: 'potted_plant', x: 10, z: 8, rotY: 0 },
        { uid: 'mc10', kind: 'potted_plant', x: 1, z: 2, rotY: 0 },
      ],
    };
  })(),

  // 9. Empty Canvas Room
  {
    id: 'tpl_empty',
    templateId: 'tpl_empty',
    name: 'Ruangan Kosong (Bebas Desain)',
    width: ROOM_W,
    height: ROOM_H,
    lightingPreset: 'royal_study',
    tiles: makeBaseTiles('stone_floor'),
    furniture: [],
  },
];

const CUSTOM_TEMPLATES_KEY = 'red_shaft_interior_templates_v1';

export function cloneInteriorBlueprint(bp: InteriorBlueprint, newId?: string): InteriorBlueprint {
  return {
    ...bp,
    id: newId ?? bp.id,
    tiles: [...bp.tiles],
    furniture: bp.furniture.map((f) => ({ ...f })),
  };
}

export function loadCustomInteriorTemplates(): InteriorBlueprint[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_TEMPLATES_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveCustomInteriorTemplate(bp: InteriorBlueprint): InteriorBlueprint[] {
  const existing = loadCustomInteriorTemplates();
  const tplId = `tpl_custom_${Date.now().toString(36)}`;
  const copy = cloneInteriorBlueprint(bp, tplId);
  copy.templateId = tplId;
  const next = [...existing, copy];
  try {
    window.localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}

export function getAllInteriorTemplates(): InteriorBlueprint[] {
  return [...BUILTIN_INTERIOR_TEMPLATES, ...loadCustomInteriorTemplates()];
}

// Assign distinct default interiors & colony facility roles to each Sci-Fi/Cyberpunk building
const DEFAULT_SCIFI_BUILDING_TEMPLATES: Record<string, { templateId: string; name: string }> = {
  colony_bldg_0: { templateId: 'tpl_armory', name: 'Toko Senjata "Arsenal Primus"' },
  colony_bldg_1: { templateId: 'tpl_bar', name: 'Kantin & Ransum "Red Dust Saloon"' },
  colony_bldg_2: { templateId: 'tpl_armory', name: 'Pusat Latihan "Akademi Tempur Primus"' },
  colony_bldg_3: { templateId: 'tpl_medbay', name: 'Toko Makanan & Obat "Apotek Bio-Primus"' },
  colony_bldg_4: { templateId: 'tpl_office', name: 'Lab Blueprint & Riset Agronomi' },
  colony_bldg_5: { templateId: 'tpl_office', name: 'Toko Blueprint "Arsip Skema Primus"' },
  colony_bldg_6: { templateId: 'tpl_armory', name: 'Hanggar Senjata Berat Primus' },
  colony_bldg_11: { templateId: 'tpl_armory', name: 'Gudang Senjata Pos Relay Timur' },
  colony_bldg_12: { templateId: 'tpl_bar', name: 'Kantin & Medis Pos Relay Timur' },
};

// Assign authentic medieval/kingdom/historical/pirate/crypt interiors (ZERO computers or server racks!)
const DEFAULT_CLASSIC_BUILDING_TEMPLATES: Record<string, { templateId: string; name: string }> = {
  colony_bldg_0: { templateId: 'tpl_medieval_armory', name: 'Pandai Besi & Gudang Senjata' },
  colony_bldg_1: { templateId: 'tpl_medieval_tavern', name: 'Kedai & Penginapan Kerajaan' },
  colony_bldg_2: { templateId: 'tpl_medieval_armory', name: 'Balai Latihan Ksatria' },
  colony_bldg_3: { templateId: 'tpl_medieval_alchemy', name: 'Rumah Tabib & Ramuan Herbal' },
  colony_bldg_4: { templateId: 'tpl_medieval_archive', name: 'Perpustakaan & Balai Gulungan' },
  colony_bldg_5: { templateId: 'tpl_medieval_archive', name: 'Balai Gulungan & Resep Kerajaan' },
  colony_bldg_6: { templateId: 'tpl_medieval_armory', name: 'Gudang Zirah & Senjata Berat' },
  colony_bldg_11: { templateId: 'tpl_medieval_armory', name: 'Pos Jaga & Gudang Senjata Timur' },
  colony_bldg_12: { templateId: 'tpl_medieval_tavern', name: 'Kedai Persinggahan Timur' },
};

function isClassicEraTheme(theme: CombatThemeId): boolean {
  return theme === 'fantasy' || theme === 'historical' || theme === 'pirate' || theme === 'crypt';
}

function isLegacyScifiInterior(bp: InteriorBlueprint): boolean {
  const scifiTplIds = new Set(['tpl_office', 'tpl_armory', 'tpl_medbay', 'tpl_bar']);
  const hasScifiFurniture = bp.furniture.some(
    (f) => f.kind === 'office_desk' || f.kind === 'server_rack' || f.kind === 'med_bed' || f.kind === 'npc_officer',
  );
  const hasPrimusName = /primus|red dust|saloon|blueprint|agronomi|pos relay/i.test(bp.name || '');
  return (scifiTplIds.has(bp.templateId) && (hasScifiFurniture || hasPrimusName)) || (hasScifiFurniture && hasPrimusName);
}

export function resolveBuildingInterior(
  buildingKey: string,
  objectId: string,
  savedInteriors?: Record<string, InteriorBlueprint>
): InteriorBlueprint {
  const theme = getActiveCombatThemeId();
  const classic = isClassicEraTheme(theme);

  if (savedInteriors && savedInteriors[buildingKey]) {
    const saved = savedInteriors[buildingKey];
    if (!(classic && isLegacyScifiInterior(saved))) {
      return cloneInteriorBlueprint(saved, buildingKey);
    }
  }

  if (classic) {
    const preset = DEFAULT_CLASSIC_BUILDING_TEMPLATES[buildingKey];
    const objHint = `${buildingKey} ${objectId}`.toLowerCase();
    const fallbackTplId =
      preset?.templateId ??
      (/tavern|inn|bar|pub|kedai|warung|hub|hall|castle|palace/.test(objHint)
        ? 'tpl_medieval_tavern'
        : /apothecary|herb|clinic|med|greenhouse|temple|shrine|alchemy|tower|mage/.test(objHint)
        ? 'tpl_medieval_alchemy'
        : /smith|forge|armory|barrack|fort|gate|watch|guard/.test(objHint)
        ? 'tpl_medieval_armory'
        : 'tpl_medieval_archive');
    const tpl =
      BUILTIN_INTERIOR_TEMPLATES.find((t) => t.id === fallbackTplId) ??
      BUILTIN_INTERIOR_TEMPLATES.find((t) => t.id === 'tpl_medieval_archive') ??
      BUILTIN_INTERIOR_TEMPLATES[0];
    const cloned = cloneInteriorBlueprint(tpl, buildingKey);
    if (preset?.name) cloned.name = preset.name;
    return cloned;
  }

  const preset = DEFAULT_SCIFI_BUILDING_TEMPLATES[buildingKey];
  const objHint = `${buildingKey} ${objectId}`.toLowerCase();
  const fallbackTplId =
    preset?.templateId ??
    (/bar|saloon|tavern|lounge|cafe|hub/.test(objHint)
      ? 'tpl_bar'
      : /office|hab|admin|lab|archive/.test(objHint)
      ? 'tpl_office'
      : /med|clinic|bio|greenhouse|hospital/.test(objHint)
      ? 'tpl_medbay'
      : 'tpl_armory');
  const tpl =
    BUILTIN_INTERIOR_TEMPLATES.find((t) => t.id === fallbackTplId) ?? BUILTIN_INTERIOR_TEMPLATES[0];
  const cloned = cloneInteriorBlueprint(tpl, buildingKey);
  if (preset?.name) cloned.name = preset.name;
  return cloned;
}

export function getInteriorItemLabel(item: InteriorFurnitureItem, language: 'id' | 'en'): string {
  if (item.customName?.trim()) return item.customName.trim();
  if (item.kind === 'db_object' && item.objectId) {
    const meta = OBJECT_DATABASE.find((o) => o.id === item.objectId);
    if (meta) return language === 'id' ? meta.nameId : meta.nameEn;
    return item.objectId;
  }
  const fm = INTERIOR_FURNITURE_META[item.kind];
  return language === 'id' ? fm.labelId : fm.labelEn;
}

export function getInteriorItemShortBadge(item: InteriorFurnitureItem): { tag: string; color: string } {
  if (item.kind === 'db_object' && item.objectId) {
    const meta = OBJECT_DATABASE.find((o) => o.id === item.objectId);
    if (meta?.category === 'character') return { tag: 'NPC', color: '#f59e0b' };
    if (meta?.category === 'fauna') return { tag: 'PET', color: '#fb7185' };
    if (meta?.category === 'flora') return { tag: 'FLR', color: '#22c55e' };
    if (meta?.category === 'rock') return { tag: 'RCK', color: '#c26938' };
    if (meta?.category === 'weapon') return { tag: 'WPN', color: '#38bdf8' };
    return { tag: 'ITM', color: '#a855f7' };
  }
  const fm = INTERIOR_FURNITURE_META[item.kind];
  return { tag: fm.shortTag, color: fm.mapColor };
}

export function doesInteriorItemBlockWalk(item: InteriorFurnitureItem): boolean {
  if (item.kind === 'db_object' && item.objectId) {
    const meta = OBJECT_DATABASE.find((o) => o.id === item.objectId);
    if (!meta) return true;
    // Small flora & items can be walked past easily; NPCs, rocks, fauna block tile
    return meta.category !== 'item';
  }
  return INTERIOR_FURNITURE_META[item.kind]?.blocksWalk ?? true;
}

export function getInteriorItemDialog(item: InteriorFurnitureItem, language: 'id' | 'en'): string | null {
  if (item.customDialog?.trim()) return item.customDialog.trim();
  if (item.kind === 'db_object' && item.objectId) {
    const meta = OBJECT_DATABASE.find((o) => o.id === item.objectId);
    if (meta?.category === 'character') {
      return language === 'id'
        ? `${meta.nameId}: "Halo! Ruangan ini nyaman sekali. Kamu bisa ubah dialog saya di Mode Bangun Interior [B]."`
        : `${meta.nameEn}: "Hello! You can customize my name and dialogue in Interior Build Mode [B]."`;
    }
    if (meta?.category === 'fauna') {
      return language === 'id'
        ? `${meta.nameId} bergerak lincah mengamati sekeliling ruangan!`
        : `${meta.nameEn} scurries playfully around its spot!`;
    }
    return null;
  }
  const fm = INTERIOR_FURNITURE_META[item.kind];
  if (!fm.isNpc) return null;
  return language === 'id' ? fm.dialogId ?? null : fm.dialogEn ?? null;
}

// =========================================================================
// MICRO-VOXEL 3D INTERIOR FURNITURE, NPC, FLORA, ROCK & PET BUILDER
// =========================================================================
export function buildInteriorItemVisual(
  item: InteriorFurnitureItem,
  disposables: { dispose: () => void }[],
  animatedRigs: { rig: MicroVoxelRig; anim: 'idle' | 'hop' | 'slither' | 'pulse' }[]
): THREE.Group {
  if (item.kind === 'db_object' && item.objectId) {
    const meta = OBJECT_DATABASE.find((o) => o.id === item.objectId);
    const rig = createMicroVoxelRig(item.objectId);
    disposables.push(rig);

    // Normalize scale nicely for interior room scale (1 tile = 1 meter)
    const defaultScale =
      meta?.category === 'rock'
        ? 0.52
        : meta?.category === 'flora'
        ? 0.76
        : meta?.category === 'fauna'
        ? 0.72
        : meta?.category === 'weapon' || meta?.category === 'item'
        ? 0.75
        : 0.96;
    const s = (item.scale ?? 1) * defaultScale;
    rig.group.scale.setScalar(s);

    const anim: 'idle' | 'hop' | 'slither' | 'pulse' =
      meta?.animations.includes('hop')
        ? 'hop'
        : meta?.animations.includes('slither')
        ? 'slither'
        : meta?.animations.includes('pulse')
        ? 'pulse'
        : 'idle';
    animatedRigs.push({ rig, anim });
    return rig.group;
  }

  const g = buildFurnitureMesh(item.kind, disposables);
  if (item.scale && Math.abs(item.scale - 1) > 0.01) {
    g.scale.setScalar(item.scale);
  }
  return g;
}

export function buildFurnitureMesh(
  kind: InteriorFurnitureKind,
  disposables: { dispose: () => void }[]
): THREE.Group {
  const mats = createRigGouraudMaterials();
  disposables.push(mats.solid, mats.emissive, mats.glass);
  const b = new PolyMeshBuilder();

  switch (kind) {
    case 'bar_counter':
      b.addTaperedBox(0, 0.0, 0, 0.96, 0.56, 0.98, 0.62, 0.76, 0x7c4a2d, 0x5c3621, 0x361d10);
      b.addTaperedBox(0, 0.76, 0.02, 1.0, 0.72, 1.02, 0.74, 0.09, 0xb87042, 0x92542e, 0x5e341b);
      b.addBox(0, 0.18, 0.32, 0.92, 0.06, 0.06, 0xfef08a, 0xd97706, { bucket: 'emissive' });
      // Sculpted glowing drink bottles on bar counter
      b.addLathe([
        { y: 0.85, rx: 0.05, cx: -0.25, cz: -0.1, color: 0x0284c7 },
        { y: 1.00, rx: 0.055, cx: -0.25, cz: -0.1, color: 0x38bdf8 },
        { y: 1.08, rx: 0.022, cx: -0.25, cz: -0.1, color: 0xbae6fd },
      ], 6, { bucket: 'emissive' });
      b.addLathe([
        { y: 0.85, rx: 0.046, cx: 0.2, cz: -0.05, color: 0xc2410c },
        { y: 0.98, rx: 0.05, cx: 0.2, cz: -0.05, color: 0xf97316 },
        { y: 1.05, rx: 0.02, cx: 0.2, cz: -0.05, color: 0xfef08a },
      ], 6, { bucket: 'emissive' });
      break;
    case 'bar_stool':
      b.addLathe([
        { y: 0.0, rx: 0.22, color: 0x334155 },
        { y: 0.06, rx: 0.14, color: 0x64748b },
        { y: 0.48, rx: 0.055, color: 0x94a3b8 },
      ], 8);
      b.addEllipsoid(0, 0.55, 0, 0.22, 0.08, 0.22, 0xef4444, 0xb91c1c, 0x6b1010, { radialSegs: 8, heightRings: 3 });
      break;
    case 'table_round':
      b.addLathe([
        { y: 0.0, rx: 0.26, color: 0x334155 },
        { y: 0.07, rx: 0.09, color: 0x64748b },
        { y: 0.62, rx: 0.08, color: 0x94a3b8 },
      ], 8);
      b.addLathe([
        { y: 0.61, rx: 0.44, color: 0x5c3621 },
        { y: 0.69, rx: 0.46, color: 0xb06e46 },
      ], 8);
      // Warm glowing low-poly table lantern
      b.addConeSpike([0.12, 0.69, -0.06], [0.12, 0.88, -0.06], 0.085, 5, 0xf59e0b, 0xfef08a, { bucket: 'emissive' });
      break;
    case 'office_desk':
      b.addTaperedBox(0, 0.68, 0, 0.94, 0.64, 0.96, 0.66, 0.08, 0xcbd5e1, 0x94a3b8, 0x475569);
      b.addBox(-0.4, 0.34, 0, 0.12, 0.68, 0.56, 0x64748b, 0x334155);
      b.addBox(0.36, 0.34, 0, 0.2, 0.68, 0.56, 0x475569, 0x1e293b);
      b.addTaperedBox(0, 0.76, -0.14, 0.38, 0.22, 0.32, 0.18, 0.28, 0x475569, 0x334155, 0x1e293b);
      b.addBox(0, 0.91, -0.02, 0.30, 0.20, 0.04, 0x67e8f9, 0x0284c7, { bucket: 'emissive' });
      b.addBox(0, 0.78, 0.16, 0.34, 0.04, 0.14, 0xe2e8f0, 0x94a3b8);
      break;
    case 'server_rack':
      b.addTaperedBox(0, 0.0, 0, 0.76, 0.68, 0.72, 0.64, 1.52, 0x475569, 0x1e293b, 0x0f172a);
      b.addBox(0, 1.3, 0.34, 0.60, 0.07, 0.05, 0x4ade80, 0x16a34a, { bucket: 'emissive' });
      b.addBox(0, 1.04, 0.34, 0.60, 0.07, 0.05, 0x67e8f9, 0x0284c7, { bucket: 'emissive' });
      b.addBox(0, 0.78, 0.34, 0.60, 0.07, 0.05, 0xfef08a, 0xd97706, { bucket: 'emissive' });
      b.addBox(0, 0.52, 0.34, 0.60, 0.07, 0.05, 0x67e8f9, 0x0284c7, { bucket: 'emissive' });
      break;
    case 'med_bed':
      b.addTaperedBox(0, 0.0, 0, 0.76, 0.96, 0.74, 0.94, 0.38, 0x64748b, 0x475569, 0x1e293b);
      b.addTaperedBox(0, 0.38, 0, 0.72, 0.92, 0.68, 0.88, 0.16, 0xf8fafc, 0xe2e8f0, 0x94a3b8);
      b.addEllipsoid(0, 0.58, -0.30, 0.27, 0.07, 0.13, 0xe0f2fe, 0xbae6fd, 0x7dd3fc, { radialSegs: 6, heightRings: 3 });
      b.addBox(0, 0.74, -0.44, 0.74, 0.28, 0.07, 0x67e8f9, 0x0284c7, { bucket: 'emissive' });
      break;
    case 'locker':
      b.addTaperedBox(0, 0.0, 0, 0.76, 0.54, 0.74, 0.52, 1.44, 0x64748b, 0x475569, 0x1e293b);
      b.addBox(-0.18, 0.72, 0.27, 0.32, 1.3, 0.05, 0x94a3b8, 0x475569);
      b.addBox(0.18, 0.72, 0.27, 0.32, 1.3, 0.05, 0x94a3b8, 0x475569);
      b.addBox(-0.18, 1.18, 0.30, 0.18, 0.08, 0.04, 0xfbbf24, 0xd97706);
      break;
    case 'sofa':
      b.addTaperedBox(0, 0.0, 0.06, 0.96, 0.62, 0.94, 0.60, 0.32, 0xb45309, 0x7c2d12, 0x451a03);
      b.addTaperedBox(0, 0.30, -0.22, 0.96, 0.22, 0.92, 0.16, 0.44, 0xc2410c, 0x9a3412, 0x5c200d);
      b.addTaperedBox(-0.42, 0.18, 0.06, 0.15, 0.62, 0.13, 0.58, 0.32, 0x9a3412, 0x7c2d12, 0x451a03);
      b.addTaperedBox(0.42, 0.18, 0.06, 0.15, 0.62, 0.13, 0.58, 0.32, 0x9a3412, 0x7c2d12, 0x451a03);
      break;
    case 'potted_plant':
      b.addLathe([
        { y: 0.0, rx: 0.16, color: 0x78350f },
        { y: 0.36, rx: 0.24, color: 0xd97706 },
        { y: 0.40, rx: 0.21, color: 0x451a03 },
      ], 7);
      for (let i = 0; i < 7; i++) {
        const yaw = (i / 7) * Math.PI * 2;
        b.addLeafFrond([0, 0.38, 0], yaw, 0.38, 0.16, 0.36, 0.08, 0x15803d, 0x22c55e, 0x86efac);
      }
      break;
    case 'jukebox':
      b.addTaperedBox(0, 0.0, 0, 0.72, 0.56, 0.68, 0.52, 1.18, 0x581c87, 0x3b1d5a, 0x1e1033);
      b.addEllipsoid(0, 1.18, 0, 0.34, 0.22, 0.26, 0xfbbf24, 0xf59e0b, 0xb45309, { radialSegs: 8, heightRings: 3, startRatio: 0.45, bucket: 'emissive' });
      b.addBox(0, 0.94, 0.27, 0.54, 0.38, 0.06, 0xf472b6, 0xdb2777, { bucket: 'emissive' });
      b.addBox(0, 0.46, 0.27, 0.50, 0.44, 0.06, 0x67e8f9, 0x0284c7, { bucket: 'emissive' });
      break;
    case 'crate':
      b.addTaperedBox(0, 0.0, 0, 0.76, 0.76, 0.74, 0.74, 0.72, 0xc27a44, 0x9a5b2c, 0x5c3416);
      b.addBox(0, 0.68, 0, 0.80, 0.09, 0.80, 0x64748b, 0x334155);
      b.addBox(0, 0.07, 0, 0.80, 0.09, 0.80, 0x64748b, 0x334155);
      b.addBox(0, 0.42, 0.39, 0.18, 0.11, 0.04, 0xfef08a, 0xd97706, { bucket: 'emissive' });
      break;
    case 'bookshelf':
      // Warm carved oak bookcase packed with colored leather tomes & parchment scrolls
      b.addTaperedBox(0, 0.0, 0, 0.94, 0.44, 0.92, 0.42, 1.54, 0x7c4a26, 0x5c3418, 0x3b1f0c);
      b.addBox(0, 0.44, 0.04, 0.84, 0.06, 0.36, 0x9a5d32, 0x5c3418);
      b.addBox(0, 0.88, 0.04, 0.84, 0.06, 0.36, 0x9a5d32, 0x5c3418);
      b.addBox(0, 1.32, 0.04, 0.84, 0.06, 0.36, 0x9a5d32, 0x5c3418);
      // Colored books on shelves
      b.addBox(-0.26, 0.64, 0.08, 0.18, 0.30, 0.24, 0xb91c1c, 0x7f1d1d);
      b.addBox(-0.04, 0.62, 0.08, 0.16, 0.26, 0.24, 0x1d4ed8, 0x1e3a8a);
      b.addBox(0.18, 0.65, 0.08, 0.20, 0.32, 0.24, 0xd97706, 0x92400e);
      b.addBox(-0.22, 1.08, 0.08, 0.22, 0.28, 0.24, 0x15803d, 0x14532d);
      b.addBox(0.06, 1.06, 0.08, 0.18, 0.24, 0.24, 0xfef3c7, 0xd6b77a);
      b.addBox(0.28, 1.09, 0.08, 0.14, 0.30, 0.24, 0x7e22ce, 0x581c87);
      b.addBox(-0.18, 0.22, 0.08, 0.36, 0.22, 0.24, 0xfde68a, 0xb45309);
      break;
    case 'scroll_desk':
      // Wooden royal scholar desk with open parchment, inkpot, quill & warm glowing candle
      b.addTaperedBox(0, 0.68, 0, 0.96, 0.64, 0.98, 0.66, 0.09, 0x9a5d32, 0x784421, 0x4a2710);
      b.addBox(-0.40, 0.34, -0.22, 0.11, 0.68, 0.11, 0x6b3c1c, 0x3b1f0c);
      b.addBox(0.40, 0.34, -0.22, 0.11, 0.68, 0.11, 0x6b3c1c, 0x3b1f0c);
      b.addBox(-0.40, 0.34, 0.22, 0.11, 0.68, 0.11, 0x6b3c1c, 0x3b1f0c);
      b.addBox(0.40, 0.34, 0.22, 0.11, 0.68, 0.11, 0x6b3c1c, 0x3b1f0c);
      // Open parchment scroll + wax seal
      b.addBox(-0.08, 0.785, 0.04, 0.44, 0.025, 0.32, 0xfef3c7, 0xd9c28c);
      b.addCylinderBetween([-0.30, 0.79, -0.11], [-0.30, 0.79, 0.19], 0.032, 0.032, 6, 0xfde68a, 0xb45309);
      b.addBox(0.05, 0.80, 0.10, 0.07, 0.02, 0.07, 0xdc2626, 0x991b1b);
      // Wax candle & warm flame
      b.addLathe([
        { y: 0.77, rx: 0.065, cx: 0.30, cz: -0.14, color: 0xb45309 },
        { y: 0.80, rx: 0.04, cx: 0.30, cz: -0.14, color: 0xfef3c7 },
        { y: 0.94, rx: 0.035, cx: 0.30, cz: -0.14, color: 0xfef9c3 },
      ], 6);
      b.addConeSpike([0.30, 0.94, -0.14], [0.30, 1.07, -0.14], 0.042, 5, 0xf59e0b, 0xfef08a, { bucket: 'emissive' });
      break;
    case 'wooden_chest':
      b.addTaperedBox(0, 0.0, 0, 0.80, 0.54, 0.82, 0.56, 0.44, 0x854d27, 0x643618, 0x3b1e0a);
      b.addTaperedBox(0, 0.44, 0, 0.82, 0.56, 0.76, 0.48, 0.14, 0x9a5d32, 0x71401e, 0x45240e);
      // Iron straps & gold clasp
      b.addBox(-0.26, 0.28, 0, 0.08, 0.58, 0.58, 0x475569, 0x1e293b);
      b.addBox(0.26, 0.28, 0, 0.08, 0.58, 0.58, 0x475569, 0x1e293b);
      b.addBox(0, 0.42, 0.29, 0.14, 0.12, 0.05, 0xfbbf24, 0xb45309);
      break;
    case 'brazier':
      b.addLathe([
        { y: 0.0, rx: 0.24, color: 0x334155 },
        { y: 0.10, rx: 0.12, color: 0x475569 },
        { y: 0.62, rx: 0.10, color: 0x334155 },
        { y: 0.74, rx: 0.30, color: 0x475569 },
        { y: 0.84, rx: 0.27, color: 0x1e293b },
      ], 7);
      b.addConeSpike([0, 0.80, 0], [0, 1.24, 0], 0.20, 6, 0xf97316, 0xfef08a, { bucket: 'emissive' });
      b.addConeSpike([-0.08, 0.82, 0.06], [-0.04, 1.10, 0.04], 0.12, 5, 0xef4444, 0xfbbf24, { bucket: 'emissive' });
      break;
    case 'weapon_rack':
      b.addBox(0, 0.08, 0, 0.88, 0.14, 0.38, 0x7c4a26, 0x4a2710);
      b.addBox(-0.36, 0.64, 0, 0.09, 1.12, 0.12, 0x6b3c1c, 0x3b1f0c);
      b.addBox(0.36, 0.64, 0, 0.09, 1.12, 0.12, 0x6b3c1c, 0x3b1f0c);
      b.addBox(0, 0.84, 0, 0.82, 0.08, 0.10, 0x854d27, 0x4a2710);
      // 3 vertical medieval steel swords
      for (const sx of [-0.20, 0.0, 0.20]) {
        b.addBox(sx, 0.72, 0.06, 0.06, 0.86, 0.03, 0xe2e8f0, 0x94a3b8);
        b.addBox(sx, 0.32, 0.06, 0.20, 0.05, 0.05, 0xf59e0b, 0x92400e);
        b.addBox(sx, 0.20, 0.06, 0.05, 0.18, 0.05, 0x78350f, 0x451a03);
      }
      break;
    case 'alchemy_table':
      b.addTaperedBox(0, 0.68, 0, 0.96, 0.60, 0.98, 0.62, 0.09, 0x854d27, 0x5c3418, 0x3b1e0a);
      b.addBox(-0.40, 0.34, 0, 0.12, 0.68, 0.50, 0x6b3c1c, 0x3b1f0c);
      b.addBox(0.40, 0.34, 0, 0.12, 0.68, 0.50, 0x6b3c1c, 0x3b1f0c);
      // Glowing herbal & ruby potion flasks
      b.addLathe([
        { y: 0.77, rx: 0.08, cx: -0.24, cz: -0.06, color: 0x059669 },
        { y: 0.89, rx: 0.09, cx: -0.24, cz: -0.06, color: 0x34d399 },
        { y: 0.98, rx: 0.03, cx: -0.24, cz: -0.06, color: 0xa7f3d0 },
      ], 6, { bucket: 'emissive' });
      b.addLathe([
        { y: 0.77, rx: 0.07, cx: 0.02, cz: 0.04, color: 0xb91c1c },
        { y: 0.87, rx: 0.08, cx: 0.02, cz: 0.04, color: 0xf87171 },
        { y: 0.95, rx: 0.028, cx: 0.02, cz: 0.04, color: 0xfecaca },
      ], 6, { bucket: 'emissive' });
      b.addLathe([
        { y: 0.77, rx: 0.075, cx: 0.25, cz: -0.08, color: 0x2563eb },
        { y: 0.88, rx: 0.08, cx: 0.25, cz: -0.08, color: 0x60a5fa },
        { y: 0.96, rx: 0.03, cx: 0.25, cz: -0.08, color: 0xbfdbfe },
      ], 6, { bucket: 'emissive' });
      break;
    case 'barrel_stack':
      for (const [bx, bz, bh] of [
        [-0.18, -0.12, 0.72],
        [0.20, 0.10, 0.68],
      ] as const) {
        b.addLathe([
          { y: 0.0, rx: 0.20, cx: bx, cz: bz, color: 0x5c3418 },
          { y: bh * 0.5, rx: 0.25, cx: bx, cz: bz, color: 0x9a5d32 },
          { y: bh, rx: 0.20, cx: bx, cz: bz, color: 0x6b3c1c },
        ], 7);
      }
      break;
    case 'throne_chair':
      b.addTaperedBox(0, 0.0, 0.04, 0.68, 0.58, 0.66, 0.56, 0.36, 0x7c4a26, 0x5c3418, 0x3b1f0c);
      b.addBox(0, 0.38, 0.04, 0.56, 0.08, 0.48, 0xb91c1c, 0x7f1d1d);
      b.addTaperedBox(0, 0.36, -0.22, 0.68, 0.14, 0.62, 0.12, 0.78, 0x7c4a26, 0x5c3418, 0x3b1f0c);
      b.addBox(0, 0.74, -0.15, 0.46, 0.54, 0.05, 0xb91c1c, 0x7f1d1d);
      b.addBox(0, 1.18, -0.22, 0.24, 0.10, 0.10, 0xfbbf24, 0xb45309);
      break;
    case 'npc_scholar':
    case 'npc_blacksmith':
    case 'npc_innkeeper': {
      const isScholar = kind === 'npc_scholar';
      const isSmith = kind === 'npc_blacksmith';
      const robeTop = isScholar ? 0x6d28d9 : isSmith ? 0x78350f : 0x15803d;
      const robeBot = isScholar ? 0x3b0764 : isSmith ? 0x451a03 : 0x14532d;
      const accent = isScholar ? 0xfbbf24 : isSmith ? 0x94a3b8 : 0xfef3c7;
      const skin = isSmith ? 0xd9a87e : 0xf0c49a;
      // Legs/robe base
      if (isScholar) {
        b.addLathe([
          { y: 0.0, rx: 0.22, rz: 0.18, color: robeBot },
          { y: 0.46, rx: 0.18, rz: 0.14, color: robeTop },
          { y: 0.88, rx: 0.22, rz: 0.15, color: robeTop },
        ], 7);
        b.addBox(0, 0.56, 0.16, 0.12, 0.46, 0.04, accent, 0xb45309);
      } else {
        b.addLathe([{ y: 0.0, rx: 0.08, cx: -0.11, color: 0x292524 }, { y: 0.44, rx: 0.075, cx: -0.11, color: 0x44403c }], 6);
        b.addLathe([{ y: 0.0, rx: 0.08, cx: 0.11, color: 0x292524 }, { y: 0.44, rx: 0.075, cx: 0.11, color: 0x44403c }], 6);
        b.addLathe([
          { y: 0.42, rx: 0.17, rz: 0.12, color: robeBot },
          { y: 0.86, rx: 0.23, rz: 0.15, color: robeTop },
        ], 6);
        // Leather blacksmith apron or linen innkeeper apron
        b.addTaperedBox(
          0,
          0.42,
          0.14,
          0.32,
          0.05,
          0.28,
          0.04,
          0.42,
          isSmith ? 0x57331a : 0xfef3c7,
          isSmith ? 0x3b1f0c : 0xd6c7a1,
          isSmith ? 0x241206 : 0xa89974,
        );
      }
      // Arms
      b.addCylinderBetween([-0.24, 0.82, 0], [-0.28, 0.48, 0.05], 0.065, 0.072, 6, robeTop, shadeHex(robeBot, 0.9));
      b.addCylinderBetween([0.24, 0.82, 0], [0.28, 0.48, 0.05], 0.065, 0.072, 6, robeTop, shadeHex(robeBot, 0.9));
      // Head + natural eyes + medieval hair/hood (NO sci-fi visor!)
      b.addEllipsoid(0, 1.08, 0, 0.16, 0.17, 0.16, shadeHex(skin, 1.1), skin, shadeHex(skin, 0.72), { radialSegs: 7, heightRings: 4 });
      b.addBox(-0.055, 1.09, 0.155, 0.036, 0.028, 0.02, 0x1c1917, 0x1c1917);
      b.addBox(0.055, 1.09, 0.155, 0.036, 0.028, 0.02, 0x1c1917, 0x1c1917);
      if (isScholar) {
        // Pointed scholar cap / hood
        b.addLathe([
          { y: 1.18, rx: 0.19, color: robeBot },
          { y: 1.34, rx: 0.12, color: robeTop },
          { y: 1.44, rx: 0.03, color: accent },
        ], 7);
      } else {
        b.addEllipsoid(
          0,
          1.17,
          -0.02,
          0.175,
          0.11,
          0.17,
          isSmith ? 0x44403c : 0x78350f,
          isSmith ? 0x292524 : 0x451a03,
          0x1c1917,
          { radialSegs: 7, heightRings: 3, startRatio: 0.35 },
        );
      }
      break;
    }
    case 'npc_bartender':
    case 'npc_officer': {
      const isOfficer = kind === 'npc_officer';
      const shirtTop = isOfficer ? 0x3b82f6 : 0xf8fafc;
      const shirtBot = isOfficer ? 0x1e3a8a : 0x94a3b8;
      const pantsTop = isOfficer ? 0x475569 : 0x334155;
      const pantsBot = 0x0f172a;
      const skin = isOfficer ? 0xe8be96 : 0xf1c29b;
      // Legs
      b.addLathe([{ y: 0.0, rx: 0.08, cx: -0.11, color: pantsBot }, { y: 0.44, rx: 0.075, cx: -0.11, color: pantsTop }], 6);
      b.addLathe([{ y: 0.0, rx: 0.08, cx: 0.11, color: pantsBot }, { y: 0.44, rx: 0.075, cx: 0.11, color: pantsTop }], 6);
      // Tapered PS1 Torso
      b.addLathe([
        { y: 0.42, rx: 0.16, rz: 0.12, color: shirtBot },
        { y: 0.86, rx: 0.22, rz: 0.15, color: shirtTop },
      ], 6);
      // Apron or golden badge
      if (isOfficer) {
        b.addBox(0.11, 0.76, 0.16, 0.11, 0.10, 0.04, 0xfef08a, 0xd97706, { bucket: 'emissive' });
      } else {
        b.addTaperedBox(0, 0.42, 0.14, 0.34, 0.05, 0.30, 0.04, 0.42, 0xdc2626, 0x991b1b, 0x5c0f0f);
      }
      // Arms
      b.addCylinderBetween([-0.24, 0.82, 0], [-0.28, 0.48, 0.04], 0.065, 0.072, 6, shirtTop, shadeHex(shirtBot, 0.9));
      b.addCylinderBetween([0.24, 0.82, 0], [0.28, 0.48, 0.04], 0.065, 0.072, 6, shirtTop, shadeHex(shirtBot, 0.9));
      // Sculpted Head + Hair/Cap
      b.addEllipsoid(0, 1.08, 0, 0.16, 0.17, 0.16, shadeHex(skin, 1.12), skin, shadeHex(skin, 0.72), { radialSegs: 8, heightRings: 4 });
      if (isOfficer) {
        b.addBox(0, 1.11, 0.15, 0.24, 0.08, 0.05, 0x67e8f9, 0x0284c7, { bucket: 'emissive' });
        b.addLathe([{ y: 1.22, rx: 0.18, color: 0x1e293b }, { y: 1.32, rx: 0.14, color: 0x334155 }], 7);
      } else {
        b.addEllipsoid(0, 1.17, -0.02, 0.175, 0.11, 0.17, 0x78350f, 0x451a03, 0x260d02, { radialSegs: 7, heightRings: 3, startRatio: 0.35 });
        b.addBox(-0.05, 1.09, 0.155, 0.04, 0.03, 0.02, 0x0f172a, 0x0f172a);
        b.addBox(0.05, 1.09, 0.155, 0.04, 0.03, 0.02, 0x0f172a, 0x0f172a);
      }
      break;
    }
    default:
      break;
  }

  const built = b.buildGroup({ materials: mats, castShadow: true, receiveShadow: true });
  built.meshes.forEach((m) => disposables.push(m.geometry));
  return built.group;
}
