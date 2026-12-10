import {
  AttributeKey,
  BATTLE_ITEMS,
  CONSUMABLE_LIST,
  CombatThemeId,
  SkillKey,
  SquadMemberState,
  WEAPON_LIST,
  WeaponDef,
  getActiveCombatThemeId,
} from './battleSystem';
import { OBJECT_DATABASE } from './voxelObjectCatalog';

// ============================================================================
// COLONY FACILITIES: WEAPON SHOP, FOOD & MEDS SHOP, BLUEPRINT SHOP, TRAINING
// ============================================================================
export type ColonyFacilityKind =
  | 'weapon_shop'
  | 'supply_shop'
  | 'blueprint_shop'
  | 'training_hall'
  | 'bar';

export interface ColonyFacilityDef {
  kind: ColonyFacilityKind;
  buildingKey: string;
  nameId: string;
  nameEn: string;
  shortLabelId: string;
  shortLabelEn: string;
  keeperNameId: string;
  keeperNameEn: string;
  keeperObjectId: string;
  greetingId: string;
  greetingEn: string;
  accentHex: string;
  x: number;
  z: number;
}

/**
 * Campaign-customizable recruitment venue ("BAR" / Tavern / Guild Hall / Cyber Lounge /
 * Kedai Pelaut / Suaka Gelap / Cantina / Pos Komando — adapts to any genre & campaign).
 */
export interface RecruitHubConfig {
  /** Short label shown on buttons & tabs (e.g. "Tavern", "Cyber Lounge", "Kedai Pelaut", "Bar") */
  shortLabelId: string;
  shortLabelEn: string;
  /** Full venue title (e.g. 'Kedai "Emerald Griffin Tavern"') */
  venueNameId: string;
  venueNameEn: string;
  /** Host / NPC keeper name (e.g. "Innkeeper Rowan", "Fixer Jax", "Bartender Juno") */
  keeperNameId: string;
  keeperNameEn: string;
  /** Welcome line inside the recruitment screen */
  greetingId: string;
  greetingEn: string;
  /** Optional accent color hex */
  accentHex?: string;
  /** Optional currency unit displayed for hire costs (e.g. "Gold", "Eddies", "Doubloons", "Souls", "CR") */
  currencyLabel?: string;
  /** Optional objectId of the 3D landmark/building on the map that acts as this recruitment hub */
  buildingObjectId?: string;
  /** Campaign-specific recruitable squadmates */
  candidates?: RecruitCandidate[];
}

export const COLONY_BUILDING_FACILITIES: Record<string, ColonyFacilityDef> = {
  colony_bldg_0: {
    kind: 'weapon_shop',
    buildingKey: 'colony_bldg_0',
    nameId: 'Toko Senjata',
    nameEn: 'Weapon Shop',
    shortLabelId: 'Toko Senjata',
    shortLabelEn: 'Weapon Shop',
    keeperNameId: 'Penjual Senjata',
    keeperNameEn: 'Arms Dealer',
    keeperObjectId: '__explorer_proxy',
    greetingId: 'Pilih senjata baru atau jual perlengkapan lamamu di sini.',
    greetingEn: 'Browse weapons or trade surplus equipment here.',
    accentHex: '#f59e0b',
    x: 0,
    z: 0,
  },
  colony_bldg_3: {
    kind: 'supply_shop',
    buildingKey: 'colony_bldg_3',
    nameId: 'Toko Perbekalan & Obat',
    nameEn: 'Supply & Apothecary Shop',
    shortLabelId: 'Perbekalan',
    shortLabelEn: 'Supplies',
    keeperNameId: 'Apoteker & Perbekalan',
    keeperNameEn: 'Supply Keeper',
    keeperObjectId: '__explorer_proxy',
    greetingId: 'Stok bekal, obat lapangan, dan pemulihan cepat regu tersedia di sini.',
    greetingEn: 'Rations, healing supplies, and quick squad recovery available here.',
    accentHex: '#10b981',
    x: 0,
    z: 0,
  },
  colony_bldg_5: {
    kind: 'blueprint_shop',
    buildingKey: 'colony_bldg_5',
    nameId: 'Toko Blueprint & Skema',
    nameEn: 'Blueprint & Schematics Shop',
    shortLabelId: 'Toko Blueprint',
    shortLabelEn: 'Blueprint Shop',
    keeperNameId: 'Arsiparis Skema',
    keeperNameEn: 'Blueprint Broker',
    keeperObjectId: '__explorer_proxy',
    greetingId: 'Pelajari skema baru agar timmu bisa merakit senjata dan perbekalan sendiri.',
    greetingEn: 'Unlock fabrication schematics so your squad can craft weapons and supplies.',
    accentHex: '#38bdf8',
    x: 0,
    z: 0,
  },
  colony_bldg_2: {
    kind: 'training_hall',
    buildingKey: 'colony_bldg_2',
    nameId: 'Balai Latihan Tempur',
    nameEn: 'Combat Training Hall',
    shortLabelId: 'Pusat Latihan',
    shortLabelEn: 'Training Hall',
    keeperNameId: 'Instruktur Tempur',
    keeperNameEn: 'Combat Instructor',
    keeperObjectId: '__explorer_proxy',
    greetingId: 'Gunakan EXP-mu untuk menaikkan kemampuan bertarung dan bertahan regu.',
    greetingEn: 'Invest earned EXP to sharpen your squad combat and survival skills.',
    accentHex: '#f97316',
    x: 0,
    z: 0,
  },
  colony_bldg_1: {
    kind: 'bar',
    buildingKey: 'colony_bldg_1',
    nameId: 'Kedai & Rekrutmen',
    nameEn: 'Tavern & Recruitment',
    shortLabelId: 'Rekrutmen',
    shortLabelEn: 'Recruit',
    keeperNameId: 'Penjaga Kedai',
    keeperNameEn: 'Tavern Keeper',
    keeperObjectId: '__explorer_proxy',
    greetingId: 'Cari rekan baru atau kelola anggota regu di sini.',
    greetingEn: 'Recruit allies or manage your squad here.',
    accentHex: '#10b981',
    x: 0,
    z: 0,
  },
};

/** The Bar facility where the player recruits & dismisses squad members (for a fee). */
export const BAR_FACILITY: ColonyFacilityDef = {
  kind: 'bar',
  buildingKey: 'colony_bldg_bar',
  nameId: 'Kedai & Rekrutmen',
  nameEn: 'Tavern & Recruitment',
  shortLabelId: 'Rekrutmen',
  shortLabelEn: 'Recruit',
  keeperNameId: 'Penjaga Kedai',
  keeperNameEn: 'Tavern Keeper',
  keeperObjectId: '__explorer_proxy',
  greetingId: 'Cari anggota regu baru atau berhentikan anggota yang tak lagi dibutuhkan.',
  greetingEn: 'Recruit new allies or manage active party members here.',
  accentHex: '#f59e0b',
  x: 0,
  z: 0,
};

let activeRecruitHub: RecruitHubConfig | null = null;

/** Set the active campaign's recruitment venue & candidates (called on project/scenario load). */
export function setActiveRecruitHub(cfg: RecruitHubConfig | null | undefined): void {
  activeRecruitHub = cfg ?? null;
}

export function getActiveRecruitHub(): RecruitHubConfig | null {
  return activeRecruitHub;
}

/** Resolve the active campaign's recruitment hub facility ("Bar" / Tavern / Guild / Lounge / Cantina). */
export function getActiveBarFacility(): ColonyFacilityDef {
  if (!activeRecruitHub) return BAR_FACILITY;
  return {
    ...BAR_FACILITY,
    nameId: activeRecruitHub.venueNameId || BAR_FACILITY.nameId,
    nameEn: activeRecruitHub.venueNameEn || activeRecruitHub.venueNameId || BAR_FACILITY.nameEn,
    shortLabelId: activeRecruitHub.shortLabelId || BAR_FACILITY.shortLabelId,
    shortLabelEn: activeRecruitHub.shortLabelEn || activeRecruitHub.shortLabelId || BAR_FACILITY.shortLabelEn,
    keeperNameId: activeRecruitHub.keeperNameId || BAR_FACILITY.keeperNameId,
    keeperNameEn: activeRecruitHub.keeperNameEn || activeRecruitHub.keeperNameId || BAR_FACILITY.keeperNameEn,
    greetingId: activeRecruitHub.greetingId || BAR_FACILITY.greetingId,
    greetingEn: activeRecruitHub.greetingEn || activeRecruitHub.greetingId || BAR_FACILITY.greetingEn,
    accentHex: activeRecruitHub.accentHex || BAR_FACILITY.accentHex,
  };
}

/** Resolve active currency label for shops & recruitment (e.g., Gold, Eddies, Doubloons, Souls, CR). */
export function getActiveCurrencyUnit(): string {
  return activeRecruitHub?.currencyLabel?.trim() || 'CR';
}

/** Resolve recruitable candidates for the current campaign (falls back to default roster). */
export function getActiveRecruitCandidates(): RecruitCandidate[] {
  if (activeRecruitHub?.candidates && activeRecruitHub.candidates.length > 0) {
    return activeRecruitHub.candidates;
  }
  return RECRUIT_CANDIDATES;
}

/** True when a (custom-placed) building should act as the campaign's recruit hub (Bar/Tavern/Guild/etc.). */
export function isBarBuilding(objectId: string): boolean {
  if (activeRecruitHub?.buildingObjectId && objectId === activeRecruitHub.buildingObjectId) {
    return true;
  }
  const meta = OBJECT_DATABASE.find((m) => m.id === objectId);
  if (!meta) return false;
  const hay = `${meta.id} ${meta.nameId} ${meta.nameEn} ${meta.descriptionId ?? ''} ${meta.descriptionEn ?? ''}`;
  return /bar|tavern|inn|guild|cantina|saloon|lounge|pub|kedai|warung|sanctuary|tower|harbor|hub|outpost|hall/i.test(
    hay
  );
}

/**
 * Resolve fasilitas dari SEBUAH OBJEK yang ditempatkan (peran murni dari
 * identitas objek — bukan hard-code id). Bangunan akan "bertindak sebagai"
 * weapon shop (dst.) hanya jika memang ditugaskan demikian.
 */
export function getFacilityForObjectId(objectId: string): ColonyFacilityDef | null {
  if (!objectId) return null;
  if (activeRecruitHub?.buildingObjectId && objectId === activeRecruitHub.buildingObjectId) {
    return getActiveBarFacility();
  }
  const meta = OBJECT_DATABASE.find((m) => m.id === objectId);
  const hay = `${objectId} ${meta?.nameId ?? ''} ${meta?.nameEn ?? ''}`.toLowerCase();
  if (/weapon|armory|arsenal|senjata|amunisi|persenjataan/i.test(hay)) {
    return COLONY_BUILDING_FACILITIES.colony_bldg_0;
  }
  if (/blueprint|schematics|riset|penelitian|lab|skema/i.test(hay)) {
    return COLONY_BUILDING_FACILITIES.colony_bldg_5;
  }
  if (/training|latihan|akademi|drill|simulasi/i.test(hay)) {
    return COLONY_BUILDING_FACILITIES.colony_bldg_2;
  }
  if (/food|meds|ransum|apotek|obat|bekal|general|kebutuhan|supply/i.test(hay)) {
    return COLONY_BUILDING_FACILITIES.colony_bldg_3;
  }
  if (/bar|tavern|inn|cantina|saloon|pub|kedai|warung/i.test(hay)) {
    return getActiveBarFacility();
  }
  return null;
}

export const PRIMARY_COLONY_FACILITIES: ColonyFacilityDef[] = [
  COLONY_BUILDING_FACILITIES.colony_bldg_0,
  COLONY_BUILDING_FACILITIES.colony_bldg_3,
  COLONY_BUILDING_FACILITIES.colony_bldg_5,
  COLONY_BUILDING_FACILITIES.colony_bldg_2,
  BAR_FACILITY,
];

function localizeFacilityForTheme(base: ColonyFacilityDef): ColonyFacilityDef {
  const theme: CombatThemeId = getActiveCombatThemeId();
  if (theme === 'scifi') return base;

  if (theme === 'cyberpunk') {
    if (base.kind === 'weapon_shop') {
      return {
        ...base,
        nameId: 'Pasar Gelap "Chrome Arsenal"',
        nameEn: '"Chrome Arsenal" Black Market',
        shortLabelId: 'Toko Senjata',
        shortLabelEn: 'Arms Market',
        keeperNameId: 'Fixer Kael (Penjual Senjata)',
        keeperNameEn: 'Fixer Kael (Arms Dealer)',
        greetingId: 'Butuh senjata cyber dan amunisi baru untuk menembus distrik korporat? Pilih di sini.',
        greetingEn: 'Need upgraded chrome and firepower for the corporate sectors? Browse the stash.',
      };
    }
    if (base.kind === 'supply_shop') {
      return {
        ...base,
        nameId: 'Klinik Ripperdoc & Stim',
        nameEn: 'Ripperdoc & Stim Clinic',
        shortLabelId: 'Klinik & Stim',
        shortLabelEn: 'Clinic & Stims',
        keeperNameId: 'Dr. Lin (Ripperdoc)',
        keeperNameEn: 'Dr. Lin (Ripperdoc)',
        greetingId: 'Stim regenerasi, med-gel, dan perbaikan darurat untuk kru tersedia 24 jam.',
        greetingEn: 'Regen stims, med-gels, and emergency squad patching open 24/7.',
      };
    }
    if (base.kind === 'blueprint_shop') {
      return {
        ...base,
        nameId: 'Arsip Data-Chip & Skema',
        nameEn: 'Data-Chip & Schematic Archive',
        shortLabelId: 'Toko Skema',
        shortLabelEn: 'Schematic Shop',
        keeperNameId: 'Netrunner Ardi',
        keeperNameEn: 'Netrunner Ardi',
        greetingId: 'Unduh skema fabrikasi terenkripsi agar krumu bisa merakit perlengkapan sendiri.',
        greetingEn: 'Purchase decrypted fabrication schematics to craft gear on the fly.',
      };
    }
    if (base.kind === 'training_hall') {
      return {
        ...base,
        nameId: 'Dojo Simulasi VR Tempur',
        nameEn: 'VR Combat Training Dojo',
        shortLabelId: 'Dojo Latihan',
        shortLabelEn: 'Combat Dojo',
        keeperNameId: 'Sensei Raka',
        keeperNameEn: 'Sensei Raka',
        greetingId: 'Ubah EXP tempurmu menjadi refleks dan akurasi tingkat tinggi di ruang simulasi.',
        greetingEn: 'Convert earned combat EXP into sharper reflexes and accuracy in the VR rig.',
      };
    }
    return base;
  }

  // Classic / Kingdom / Fantasy / Historical / Pirate / Crypt themes (NO sci-fi Mars text!)
  const isPirate = theme === 'pirate';
  const isCrypt = theme === 'crypt';
  if (base.kind === 'weapon_shop') {
    return {
      ...base,
      nameId: isPirate
        ? 'Bengkel Pedang & Meriam Pelabuhan'
        : isCrypt
        ? 'Pandai Besi Terkutuk'
        : 'Pandai Besi Kerajaan',
      nameEn: isPirate ? 'Harbor Blades & Cannons' : isCrypt ? 'Cursed Forge' : 'Royal Blacksmith',
      shortLabelId: 'Pandai Besi',
      shortLabelEn: 'Blacksmith',
      keeperNameId: isPirate ? 'Empu Jaka (Pandai Besi Pelabuhan)' : 'Empu Bram (Pandai Besi)',
      keeperNameEn: 'Master Bram (Blacksmith)',
      greetingId: 'Baja tempaan terbaik kerajaan! Pilih pedang, busur, atau jual senjata lamamu di sini.',
      greetingEn: 'Finest forged steel in the realm! Pick blades, bows, or trade surplus gear here.',
      accentHex: '#f59e0b',
    };
  }
  if (base.kind === 'supply_shop') {
    return {
      ...base,
      nameId: isCrypt ? 'Ruang Alkemis & Elixir' : 'Rumah Tabib & Ramuan Herbal',
      nameEn: isCrypt ? 'Alchemist & Elixirs' : 'Apothecary & Provisions',
      shortLabelId: 'Tabib & Bekal',
      shortLabelEn: 'Apothecary',
      keeperNameId: 'Tabib Kirana (Peracik Ramuan)',
      keeperNameEn: 'Healer Kirana (Apothecary)',
      greetingId: 'Roti hangat, ramuan penyembuh, dan jamu penguat tenaga siap menemani ekspedisimu.',
      greetingEn: 'Fresh provisions, healing potions, and herbal tonics ready for your journey.',
      accentHex: '#10b981',
    };
  }
  if (base.kind === 'blueprint_shop') {
    return {
      ...base,
      nameId: isCrypt ? 'Perpustakaan Grimoire Kuno' : 'Balai Gulungan & Resep Kerajaan',
      nameEn: isCrypt ? 'Ancient Grimoire Library' : 'Royal Scrolls & Recipes Hall',
      shortLabelId: 'Toko Gulungan',
      shortLabelEn: 'Scroll Shop',
      keeperNameId: 'Arsiparis Agung Wira',
      keeperNameEn: 'Archivist Wira',
      greetingId: 'Pelajari gulungan resep tempa dan ramuan kuno agar regumu mampu meramu perlengkapan sendiri.',
      greetingEn: 'Study ancient forging scrolls and alchemy recipes so your party can craft its own gear.',
      accentHex: '#d97706',
    };
  }
  if (base.kind === 'training_hall') {
    return {
      ...base,
      nameId: isPirate ? 'Dermaga Latihan Pedang' : 'Arena Latihan Ksatria',
      nameEn: isPirate ? 'Deckhand Training Yard' : 'Knights Training Grounds',
      shortLabelId: 'Balai Latihan',
      shortLabelEn: 'Training Hall',
      keeperNameId: 'Panglima Raka (Pelatih Ksatria)',
      keeperNameEn: 'Commander Raka (Drillmaster)',
      greetingId: 'Pengalaman bertempur harus ditempa dengan latihan! Gunakan EXP-mu untuk memperkuat kemampuan regu.',
      greetingEn: 'Battle experience must be honed through discipline! Invest EXP to train your party.',
      accentHex: '#ea580c',
    };
  }
  return base;
}

/** Dynamic list of primary facilities with the campaign's themed recruitment venue first/synced. */
export function getPrimaryFacilities(): ColonyFacilityDef[] {
  const recruitHub = getActiveBarFacility();
  return [
    recruitHub,
    localizeFacilityForTheme(COLONY_BUILDING_FACILITIES.colony_bldg_0),
    localizeFacilityForTheme(COLONY_BUILDING_FACILITIES.colony_bldg_3),
    localizeFacilityForTheme(COLONY_BUILDING_FACILITIES.colony_bldg_5),
    localizeFacilityForTheme(COLONY_BUILDING_FACILITIES.colony_bldg_2),
  ];
}

export function getFacilityForBuilding(buildingKey: string): ColonyFacilityDef | null {
  if (buildingKey === BAR_FACILITY.buildingKey || buildingKey === 'colony_bldg_1') {
    return getActiveBarFacility();
  }
  const raw = COLONY_BUILDING_FACILITIES[buildingKey];
  return raw ? localizeFacilityForTheme(raw) : null;
}

// ============================================================================
// BALANCED SHOP PRICES (WEAPONS & FOOD/MEDS)
// ============================================================================
export interface ShopCatalogEntry {
  itemId: string;
  price: number;
  tagId: string;
  tagEn: string;
}

export const WEAPON_SHOP_CATALOG: ShopCatalogEntry[] = [];

export const SUPPLY_SHOP_CATALOG: ShopCatalogEntry[] = [];

export function getWeaponShopCatalog(): ShopCatalogEntry[] {
  return WEAPON_LIST.map((w) => ({
    itemId: w.id,
    price: w.aoeRadius > 0 ? 320 : w.kind === 'melee' ? 220 : w.range > 8 ? 280 : 140,
    tagId: w.kind === 'melee' ? 'Melee' : w.kind === 'throw' ? 'Lempar' : 'Jarak Jauh',
    tagEn: w.kind === 'melee' ? 'Melee' : w.kind === 'throw' ? 'Throw' : 'Ranged',
  }));
}

export function getSupplyShopCatalog(): ShopCatalogEntry[] {
  return CONSUMABLE_LIST.map((c) => ({
    itemId: c.id,
    price: c.bonusAp > 0 ? 120 : c.healHp >= 40 ? 85 : c.restoreEnergy >= 30 ? 55 : 35,
    tagId: c.healHp > 0 ? `+${c.healHp} HP` : `+${c.restoreEnergy} Energi`,
    tagEn: c.healHp > 0 ? `+${c.healHp} HP` : `+${c.restoreEnergy} Energy`,
  }));
}

export const CLINIC_FULL_HEAL_COST = 40;

export function getItemSellPrice(itemId: string): number {
  const def = BATTLE_ITEMS[itemId];
  if (!def) return 20;
  if (def.category === 'weapon') {
    return def.aoeRadius > 0 ? 150 : 90;
  }
  return def.bonusAp > 0 ? 60 : 25;
}

// ============================================================================
// TRAINING HALL COURSES (CREDITS + EXP THRESHOLD PROGRESSION)
// ============================================================================
export interface TrainingCourseDef {
  id: string;
  targetType: 'skill' | 'attribute';
  skillKey?: SkillKey;
  attributeKey?: AttributeKey;
  nameId: string;
  nameEn: string;
  categoryId: string;
  categoryEn: string;
  benefitId: string;
  benefitEn: string;
  accentHex: string;
  maxLevel: number;
}

export const TRAINING_COURSES: TrainingCourseDef[] = [
  {
    id: 'train_handgun',
    targetType: 'skill',
    skillKey: 'handgun',
    nameId: 'Latihan Menembak Pistol',
    nameEn: 'Handgun Marksmanship',
    categoryId: 'MENEMBAK',
    categoryEn: 'SHOOTING',
    benefitId: '+2% Akurasi, +1.4 Damage & +1.5% Crit untuk Pistol Laser',
    benefitEn: '+2% Accuracy, +1.4 Damage & +1.5% Crit with Laser Pistols',
    accentHex: '#f59e0b',
    maxLevel: 10,
  },
  {
    id: 'train_rifle',
    targetType: 'skill',
    skillKey: 'rifle',
    nameId: 'Latihan Menembak Senapan',
    nameEn: 'Pulse Rifle Drills',
    categoryId: 'MENEMBAK',
    categoryEn: 'SHOOTING',
    benefitId: '+2% Akurasi, +1.4 Damage & +1.5% Crit untuk Senapan Pulsa',
    benefitEn: '+2% Accuracy, +1.4 Damage & +1.5% Crit with Pulse Rifles',
    accentHex: '#38bdf8',
    maxLevel: 10,
  },
  {
    id: 'train_heavy',
    targetType: 'skill',
    skillKey: 'heavy',
    nameId: 'Latihan Melempar & Berat',
    nameEn: 'Throwing & Heavy Ordnance',
    categoryId: 'MELEMPAR',
    categoryEn: 'THROWING',
    benefitId: '+2% Akurasi & +1.3 Damage untuk Lempar Batu, Granat & Roket',
    benefitEn: '+2% Accuracy & +1.3 Damage for Thrown Rocks, Grenades & Rockets',
    accentHex: '#f97316',
    maxLevel: 10,
  },
  {
    id: 'train_stamina',
    targetType: 'attribute',
    attributeKey: 'stamina',
    nameId: 'Latihan Bertahan & Fisik',
    nameEn: 'Defense & Endurance',
    categoryId: 'BERTAHAN',
    categoryEn: 'DEFENSE',
    benefitId: '+1 Stamina, +8 Max HP permanen & peredaman damage Bertahan lebih kuat',
    benefitEn: '+1 Stamina, +8 permanent Max HP & stronger Defend damage reduction',
    accentHex: '#10b981',
    maxLevel: 20,
  },
  {
    id: 'train_agility',
    targetType: 'attribute',
    attributeKey: 'agility',
    nameId: 'Latihan Refleks & Menghindar',
    nameEn: 'Evasion & Reflexes',
    categoryId: 'BERTAHAN',
    categoryEn: 'DEFENSE',
    benefitId: '+1 Agility — menurunkan peluang tembakan & serangan musuh mengenai dirimu',
    benefitEn: '+1 Agility — reduces enemy hit chance against you in combat',
    accentHex: '#22d3ee',
    maxLevel: 20,
  },
  {
    id: 'train_blade',
    targetType: 'skill',
    skillKey: 'blade',
    nameId: 'Latihan Pedang & Duel Dekat',
    nameEn: 'Arc Blade & CQC',
    categoryId: 'JARAK DEKAT',
    categoryEn: 'MELEE',
    benefitId: '+1.6 Damage, +2% Akurasi & +1.5% Crit untuk Pedang Listrik & Melee',
    benefitEn: '+1.6 Damage, +2% Accuracy & +1.5% Crit with Electric Swords & Melee',
    accentHex: '#a855f7',
    maxLevel: 10,
  },
  {
    id: 'train_might',
    targetType: 'attribute',
    attributeKey: 'might',
    nameId: 'Latihan Tenaga Gravitasi',
    nameEn: 'Heavy Gravity Strength',
    categoryId: 'FISIK',
    categoryEn: 'STRENGTH',
    benefitId: '+1 Might — menambah daya hantam lemparan batu, granat & pedang',
    benefitEn: '+1 Might — boosts melee strikes and thrown weapon power',
    accentHex: '#ef4444',
    maxLevel: 20,
  },
  {
    id: 'train_medical',
    targetType: 'skill',
    skillKey: 'medical',
    nameId: 'Latihan Medis Tempur',
    nameEn: 'Field Trauma Training',
    categoryId: 'DUKUNGAN',
    categoryEn: 'SUPPORT',
    benefitId: '+5 HP penyembuhan tambahan setiap memakai Obat Medis Lapangan',
    benefitEn: '+5 bonus HP healed whenever using Field Medicine Kits',
    accentHex: '#34d399',
    maxLevel: 10,
  },
  {
    id: 'train_tech',
    targetType: 'skill',
    skillKey: 'tech',
    nameId: 'Latihan Teknik & Kalibrasi',
    nameEn: 'Systems & Tech Mastery',
    categoryId: 'TEKNIS',
    categoryEn: 'TECH',
    benefitId: '+1 Tech — meningkatkan penguasaan perangkat & sistem koloni',
    benefitEn: '+1 Tech — improves equipment calibration and technical mastery',
    accentHex: '#60a5fa',
    maxLevel: 10,
  },
];

export interface TrainingRequirementStatus {
  currentLevel: number;
  nextLevel: number;
  maxLevel: number;
  isMaxed: boolean;
  reqExp: number;
  costCredits: number;
  memberExp: number;
  canAffordExp: boolean;
  canAffordCredits: boolean;
  canTrain: boolean;
}

export function getTrainingRequirement(
  member: SquadMemberState,
  course: TrainingCourseDef,
  availableCredits: number
): TrainingRequirementStatus {
  const currentLevel =
    course.targetType === 'skill' && course.skillKey
      ? member.skills[course.skillKey] ?? 0
      : course.attributeKey
      ? member.attributes[course.attributeKey] ?? 10
      : 0;
  const isMaxed = currentLevel >= course.maxLevel;
  const nextLevel = Math.min(course.maxLevel, currentLevel + 1);

  let reqExp: number;
  let costCredits: number;
  if (course.targetType === 'skill') {
    reqExp = 55 + currentLevel * 45;
    costCredits = 60 + currentLevel * 40;
  } else {
    const tier = Math.max(0, currentLevel - 9);
    reqExp = 80 + tier * 40;
    costCredits = 85 + tier * 35;
  }

  const memberExp = member.exp ?? 0;
  const canAffordExp = memberExp >= reqExp;
  const canAffordCredits = availableCredits >= costCredits;

  return {
    currentLevel,
    nextLevel,
    maxLevel: course.maxLevel,
    isMaxed,
    reqExp,
    costCredits,
    memberExp,
    canAffordExp,
    canAffordCredits,
    canTrain: !isMaxed && canAffordExp && canAffordCredits,
  };
}

export function applyTrainingCourse(
  squad: SquadMemberState[],
  memberId: SquadMemberState['id'],
  courseId: string
): { nextSquad: SquadMemberState[]; costCredits: number; reqExp: number; newLevel: number } | null {
  const course = TRAINING_COURSES.find((c) => c.id === courseId);
  const member = squad.find((m) => m.id === memberId);
  if (!course || !member) return null;
  const credits = squad[0]?.credits ?? 0;
  const req = getTrainingRequirement(member, course, credits);
  if (!req.canTrain) return null;

  const nextSquad = squad.map((m, idx) => {
    let updated = m;
    if (idx === 0) {
      updated = { ...updated, credits: Math.max(0, updated.credits - req.costCredits) };
    }
    if (m.id === memberId) {
      const nextExp = Math.max(0, (updated.exp ?? 0) - req.reqExp);
      if (course.targetType === 'skill' && course.skillKey) {
        updated = {
          ...updated,
          exp: nextExp,
          skills: {
            ...updated.skills,
            [course.skillKey]: req.nextLevel,
          },
        };
      } else if (course.attributeKey) {
        const bonusHp = course.attributeKey === 'stamina' ? 8 : 0;
        updated = {
          ...updated,
          exp: nextExp,
          maxHp: updated.maxHp + bonusHp,
          hp: Math.min(updated.maxHp + bonusHp, updated.hp + bonusHp),
          attributes: {
            ...updated.attributes,
            [course.attributeKey]: req.nextLevel,
          },
        };
      }
    }
    return updated;
  });

  return {
    nextSquad,
    costCredits: req.costCredits,
    reqExp: req.reqExp,
    newLevel: req.nextLevel,
  };
}

// ============================================================================
// BAR — RECRUIT & DISMISS SQUAD MEMBERS (PAID IN CREDITS)
// ============================================================================
export interface RecruitCandidate {
  /** Stable candidate id (also used as the recruited member's squad id). */
  id: string;
  objectId: string;
  name: string;
  roleId: string;
  roleEn: string;
  sex: 'M' | 'F';
  age: number;
  /** Hire cost in credits, paid from the squad leader's wallet. */
  hireCost: number;
  hp: number;
  ap: number;
  attributes: Record<AttributeKey, number>;
  skills: Record<SkillKey, number>;
  equippedWeaponId: string;
  aiDoctrine: 'aggressive' | 'balanced' | 'support';
  blurbId: string;
  blurbEn: string;
}

export const RECRUIT_CANDIDATES: RecruitCandidate[] = [];

/** Build a full SquadMemberState from a Bar recruit candidate. */
export function createRecruitFromCandidate(
  candidate: RecruitCandidate,
  weaponDef: WeaponDef | undefined
): SquadMemberState {
  const inventory: SquadMemberState['inventory'] = [];
  if (candidate.equippedWeaponId) {
    inventory.push({ itemId: candidate.equippedWeaponId, qty: 1 });
  }
  return {
    id: candidate.id as SquadMemberState['id'],
    objectId: candidate.objectId,
    name: candidate.name,
    roleId: candidate.roleId,
    roleEn: candidate.roleEn,
    sex: candidate.sex,
    age: candidate.age,
    credits: 0,
    isProtagonist: false,
    aiDoctrine: candidate.aiDoctrine,
    hp: candidate.hp,
    maxHp: candidate.hp,
    ap: candidate.ap,
    maxAp: candidate.ap,
    exp: 0,
    totalExp: 0,
    stunnedTurns: 0,
    attributes: { ...candidate.attributes },
    skills: { ...candidate.skills },
    equippedWeaponId: candidate.equippedWeaponId,
    inventory,
  };
}
