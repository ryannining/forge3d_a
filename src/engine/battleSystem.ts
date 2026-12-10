// =========================================================================
// RED SHAFT: PRIMUS — TURN-BASED TACTICAL BATTLE & MARS SAGA SQUAD SYSTEM
// =========================================================================

export type WeaponKind = 'melee' | 'ranged' | 'throw';

export type AttributeKey =
  | 'might'
  | 'agility'
  | 'stamina'
  | 'wisdom'
  | 'education'
  | 'charisma';

export type SkillKey =
  | 'handgun'
  | 'rifle'
  | 'blade'
  | 'heavy'
  | 'medical'
  | 'tech'
  | 'administ'
  | 'street';

export type AiDoctrine = 'aggressive' | 'balanced' | 'support';

export type ProjectileStyle =
  | 'laser'
  | 'rocket'
  | 'rock'
  | 'grenade'
  | 'arrow'
  | 'magic'
  | 'bullet';

export type CombatThemeId =
  | 'fantasy'
  | 'cyberpunk'
  | 'pirate'
  | 'crypt'
  | 'historical'
  | 'scifi';

export interface WeaponDef {
  id: string;
  objectId: string;
  category: 'weapon';
  kind: WeaponKind;
  skillReq: SkillKey;
  nameId: string;
  nameEn: string;
  descriptionId: string;
  descriptionEn: string;
  damageMin: number;
  damageMax: number;
  range: number; // world tiles
  apCost: number;
  accuracy: number; // base hit % (0..100)
  aoeRadius: number; // 0 = single target, >0 = explosion splash radius
  energyCost: number;
  critChance: number; // %
  stunChance: number; // %
  vfxColor: number;
  projectileStyle?: ProjectileStyle;
}

export interface ConsumableDef {
  id: string;
  objectId: string;
  category: 'item';
  nameId: string;
  nameEn: string;
  descriptionId: string;
  descriptionEn: string;
  apCost: number;
  healHp: number;
  restoreEnergy: number;
  bonusAp: number;
  curesStun: boolean;
  scalesWithMedical: boolean;
}

export type BattleItemDef = WeaponDef | ConsumableDef;

export interface InventorySlot {
  itemId: string;
  qty: number;
}

export interface SquadMemberState {
  /** Stable runtime id. Recruits get dynamic ids like `recruit_scout_1`. */
  id: string;
  objectId: string;
  name: string;
  roleId: string;
  roleEn: string;
  sex: 'M' | 'F';
  age: number;
  credits: number;
  isProtagonist: boolean;
  aiDoctrine: AiDoctrine;
  hp: number;
  maxHp: number;
  ap: number;
  maxAp: number;
  exp: number;
  totalExp: number;
  stunnedTurns: number;
  defending?: boolean;
  attributes: Record<AttributeKey, number>; // 1..20 scale (Mars Saga)
  skills: Record<SkillKey, number>; // 0..10 scale
  equippedWeaponId: string;
  inventory: InventorySlot[];
  /** Live screen-space position for the overhead healthbar (updated by the 3D viewport each frame). */
  sx?: number;
  sy?: number;
  svisible?: boolean;
}

export interface BattleEnemyState {
  uid: string;
  objectId: string;
  nameId: string;
  nameEn: string;
  roleId: string;
  roleEn: string;
  hp: number;
  maxHp: number;
  ap: number;
  maxAp: number;
  weaponId: string;
  agility: number;
  might: number;
  skillLevel: number;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  facingYaw: number;
  stunnedTurns: number;
  alive: boolean;
  /** Live screen-space position for the overhead healthbar (updated by the 3D viewport each frame). */
  sx?: number;
  sy?: number;
  svisible?: boolean;
}

export interface BattleLogEntry {
  id: string;
  text: string;
  tone: 'player' | 'ally' | 'enemy' | 'heal' | 'system';
}

export interface BattleUnitTurnRef {
  side: 'squad' | 'enemy';
  id: string;
  label: string;
}

export const ATTRIBUTE_LABELS: Record<AttributeKey, { id: string; en: string }> = {
  might: { id: 'MIGHT (Tenaga)', en: 'MIGHT' },
  agility: { id: 'AGILITY (Lincah)', en: 'AGILITY' },
  stamina: { id: 'STAMINA (Tahan)', en: 'STAMINA' },
  wisdom: { id: 'WISDOM (Taktik)', en: 'WISDOM' },
  education: { id: 'EDUCATION (Ilmu)', en: 'EDUCATION' },
  charisma: { id: 'CHARISMA (Karisma)', en: 'CHARISMA' },
};

export const SKILL_LABELS: Record<SkillKey, { id: string; en: string }> = {
  handgun: { id: 'MENEMBAK PISTOL', en: 'HANDGUN' },
  rifle: { id: 'MENEMBAK SENAPAN', en: 'RIFLE' },
  blade: { id: 'PEDANG / MELEE', en: 'BLADE' },
  heavy: { id: 'MELEMPAR / BERAT', en: 'THROW / HEAVY' },
  medical: { id: 'MEDIS', en: 'MEDICAL' },
  tech: { id: 'TEKNIK', en: 'TECH' },
  administ: { id: 'ADMINIST', en: 'ADMINIST' },
  street: { id: 'SURVIVAL', en: 'STREET' },
};

// =========================================================================
// WEAPONS & ITEMS REGISTRY (DYNAMICALLY POPULATED FROM PROJECT V4 ASSETS)
// =========================================================================
export const UNARMED_FISTS: WeaponDef = {
  id: 'wpn_fists',
  objectId: '__explorer_proxy',
  category: 'weapon',
  kind: 'melee',
  skillReq: 'blade',
  nameId: 'Tangan Kosong',
  nameEn: 'Bare Hands',
  descriptionId: 'Serangan jarak dekat standar saat tidak memegang senjata.',
  descriptionEn: 'Standard close-quarters strike when unarmed.',
  damageMin: 6,
  damageMax: 10,
  range: 1.75,
  apCost: 2,
  accuracy: 84,
  aoeRadius: 0,
  energyCost: 0,
  critChance: 6,
  stunChance: 0,
  vfxColor: 0xfbbf24,
};

export const WEAPON_LIST: WeaponDef[] = [];

export const CONSUMABLE_LIST: ConsumableDef[] = [];

export const BATTLE_ITEMS: Record<string, BattleItemDef> = {};

export function getWeaponDef(id: string): WeaponDef {
  const found = BATTLE_ITEMS[id];
  if (found && found.category === 'weapon') return found;
  return UNARMED_FISTS;
}

export function getBattleItemDef(id: string): BattleItemDef | undefined {
  return BATTLE_ITEMS[id];
}

// =========================================================================
// DYNAMIC CAMPAIGN COMBAT THEME SYSTEM (WEAPONS, CONSUMABLES & ENEMIES)
// =========================================================================
interface CombatThemeOverride {
  defaultHeroWeaponId: string;
  unarmedId: string;
  unarmedEn: string;
  weapons: Record<
    string,
    Partial<
      Pick<
        WeaponDef,
        | 'nameId'
        | 'nameEn'
        | 'descriptionId'
        | 'descriptionEn'
        | 'vfxColor'
        | 'projectileStyle'
        | 'stunChance'
        | 'energyCost'
      >
    >
  >;
  consumables: Record<
    string,
    Partial<Pick<ConsumableDef, 'nameId' | 'nameEn' | 'descriptionId' | 'descriptionEn'>>
  >;
  enemyArchetypes: Array<{
    nameId: string;
    nameEn: string;
    roleId: string;
    roleEn: string;
    weaponId: string;
    hp: number;
    agility: number;
    might: number;
    preferCreature?: boolean;
  }>;
}

const COMBAT_THEME_OVERRIDES: Record<CombatThemeId, CombatThemeOverride> = {
  fantasy: {
    defaultHeroWeaponId: 'wpn_electric_sword',
    unarmedId: 'Tinju Petualang',
    unarmedEn: 'Bare Fists',
    weapons: {
      wpn_electric_sword: {
        nameId: 'Pedang Baja Ksatria',
        nameEn: 'Knight Steel Broadsword',
        descriptionId: 'Pedang baja tempa jarak dekat dengan tebasan kuat & peluang Stun 25%.',
        descriptionEn: 'Forged steel broadsword with heavy melee cleave and 25% stun chance.',
        vfxColor: 0xe2e8f0,
        energyCost: 0,
        stunChance: 25,
      },
      wpn_laser_pistol: {
        nameId: 'Busur Panjang Elven',
        nameEn: 'Elven Longbow',
        descriptionId: 'Busur kayu presisi yang menembakkan anak panah cepat jarak menengah.',
        descriptionEn: 'Precision longbow firing swift arrows at mid-range.',
        vfxColor: 0xd97706,
        projectileStyle: 'arrow',
        energyCost: 0,
      },
      wpn_plasma_rifle: {
        nameId: 'Tongkat Sihir Api',
        nameEn: 'Arcane Flame Staff',
        descriptionId: 'Tongkat kristal yang meluncurkan proyektil sihir jarak jauh hingga 11 petak.',
        descriptionEn: 'Crystal staff launching long-range arcane bolts up to 11 tiles.',
        vfxColor: 0xa855f7,
        projectileStyle: 'magic',
        energyCost: 4,
      },
      wpn_rocket_launcher: {
        nameId: 'Tongkat Meteor Arkana',
        nameEn: 'Arcane Meteor Staff',
        descriptionId: 'Mantra ledakan api area (AoE 2.8 petak) yang menghanguskan kelompok musuh.',
        descriptionEn: 'Explosive fireball spell with 2.8-tile splash radius.',
        vfxColor: 0xf97316,
        projectileStyle: 'magic',
        energyCost: 6,
      },
      wpn_thrown_rock: {
        nameId: 'Batu Ketapel',
        nameEn: 'Sling Stone',
        descriptionId: 'Lemparan batu melengkung tanpa mana/energi; damage mengikuti MIGHT.',
        descriptionEn: 'Lobbed sling stone in a high arc with zero energy cost.',
        vfxColor: 0x94a3b8,
        projectileStyle: 'rock',
      },
      wpn_frag_grenade: {
        nameId: 'Botol Api Alkimia',
        nameEn: 'Alchemist Fire Flask',
        descriptionId: 'Ramuan api lempar yang meledak di area 2.4 petak.',
        descriptionEn: 'Thrown alchemical fire flask bursting in a 2.4-tile radius.',
        vfxColor: 0xf97316,
        projectileStyle: 'grenade',
      },
    },
    consumables: {
      itm_mars_bread: {
        nameId: 'Roti Petualang',
        nameEn: 'Traveler Bread',
        descriptionId: 'Memulihkan +24 HP secara cepat saat petualangan atau pertempuran.',
        descriptionEn: 'Restores +24 HP quickly in the field or combat.',
      },
      itm_medicine: {
        nameId: 'Ramuan Penyembuh',
        nameEn: 'Healing Potion',
        descriptionId: 'Memulihkan +45 HP (+5 HP per level Medis) & menghilangkan Stun.',
        descriptionEn: 'Restores +45 HP (+5 per Medical level) and clears Stun.',
      },
      itm_stim_pack: {
        nameId: 'Eliksir Ketangkasan',
        nameEn: 'Haste Elixir',
        descriptionId: 'Memulihkan +18 HP dan menambah +3 AP langsung pada giliran ini.',
        descriptionEn: 'Restores +18 HP and grants +3 immediate bonus AP this turn.',
      },
      itm_power_cell: {
        nameId: 'Kristal Mana',
        nameEn: 'Mana Crystal',
        descriptionId: 'Mengisi ulang +35 energi / mana untuk sihir dan stamina.',
        descriptionEn: 'Restores +35 mana / energy for spells and stamina.',
      },
    },
    enemyArchetypes: [
      { nameId: 'Pemanah Bandit #1', nameEn: 'Bandit Archer #1', roleId: 'Pemanah', roleEn: 'Archer', weaponId: 'wpn_laser_pistol', hp: 58, agility: 13, might: 11 },
      { nameId: 'Ksatria Pemberontak', nameEn: 'Rogue Knight', roleId: 'Pedang Berat', roleEn: 'Heavy Blade', weaponId: 'wpn_electric_sword', hp: 92, agility: 9, might: 15 },
      { nameId: 'Penyihir Bayangan', nameEn: 'Shadow Mage', roleId: 'Sihir Jarak Jauh', roleEn: 'Arcane Caster', weaponId: 'wpn_plasma_rifle', hp: 64, agility: 14, might: 10 },
      { nameId: 'Wyvern Penjaga', nameEn: 'Feral Wyvern', roleId: 'Monster Liar', roleEn: 'Wild Beast', weaponId: 'wpn_thrown_rock', hp: 66, agility: 14, might: 15, preferCreature: true },
    ],
  },
  historical: {
    defaultHeroWeaponId: 'wpn_laser_pistol',
    unarmedId: 'Tangan Kosong',
    unarmedEn: 'Bare Hands',
    weapons: {
      wpn_laser_pistol: {
        nameId: 'Pistol M1911 .45',
        nameEn: 'M1911 .45 Sidearm',
        descriptionId: 'Pistol taktis jarak menengah dengan biaya AP rendah dan akurasi stabil.',
        descriptionEn: 'Reliable tactical sidearm with low AP cost and steady accuracy.',
        vfxColor: 0xfbbf24,
        projectileStyle: 'bullet',
        energyCost: 0,
      },
      wpn_plasma_rifle: {
        nameId: 'Senapan Serbu M16A1',
        nameEn: 'M16A1 Assault Rifle',
        descriptionId: 'Senapan standar infanteri jarak jauh presisi hingga 11 petak.',
        descriptionEn: 'Standard infantry rifle accurate up to 11 tiles.',
        vfxColor: 0xfde047,
        projectileStyle: 'bullet',
        energyCost: 0,
      },
      wpn_rocket_launcher: {
        nameId: 'Peluncur Granat M79',
        nameEn: 'M79 Grenade Launcher',
        descriptionId: 'Peluncur proyektil peledak area (AoE 2.8 petak) untuk membubarkan musuh.',
        descriptionEn: 'Explosive launcher with 2.8-tile blast radius.',
        vfxColor: 0xf97316,
        projectileStyle: 'rocket',
        energyCost: 0,
      },
      wpn_electric_sword: {
        nameId: 'Pisau Komando / Golok',
        nameEn: 'Combat Knife / Machete',
        descriptionId: 'Senjata jarak dekat sunyi dan mematikan untuk pertempuran hutan.',
        descriptionEn: 'Silent, lethal close-quarters blade for jungle combat.',
        vfxColor: 0xd4d4d8,
        energyCost: 0,
        stunChance: 20,
      },
      wpn_thrown_rock: {
        nameId: 'Lempar Batu / Pengalih',
        nameEn: 'Thrown Stone',
        descriptionId: 'Lemparan batu tanpa amunisi; kerusakan mengikuti MIGHT.',
        descriptionEn: 'Thrown stone with zero ammo cost.',
        vfxColor: 0x8c7851,
        projectileStyle: 'rock',
      },
      wpn_frag_grenade: {
        nameId: 'Granat Tangan M26',
        nameEn: 'M26 Frag Grenade',
        descriptionId: 'Granat fragmentasi lempar dengan radius ledakan 2.4 petak.',
        descriptionEn: 'Thrown fragmentation grenade with 2.4-tile blast radius.',
        vfxColor: 0xf97316,
        projectileStyle: 'grenade',
      },
    },
    consumables: {
      itm_mars_bread: { nameId: 'Ransum Lapangan C-Ration', nameEn: 'Field C-Ration', descriptionId: 'Memulihkan +24 HP secara cepat di lapangan.', descriptionEn: 'Restores +24 HP quickly in the field.' },
      itm_medicine: { nameId: 'Perban & Kotak Medis', nameEn: 'Field First-Aid Kit', descriptionId: 'Memulihkan +45 HP (+5 per level Medis) & hilangkan Stun.', descriptionEn: 'Restores +45 HP (+5 per Medical level) and clears Stun.' },
      itm_stim_pack: { nameId: 'Suntikan Adrenalin', nameEn: 'Adrenaline Shot', descriptionId: 'Memulihkan +18 HP dan +3 AP pada giliran ini.', descriptionEn: 'Restores +18 HP and +3 AP this turn.' },
      itm_power_cell: { nameId: 'Kantin Air & Suplai', nameEn: 'Field Canteen & Supplies', descriptionId: 'Mengisi ulang +35 stamina tim.', descriptionEn: 'Restores +35 squad stamina.' },
    },
    enemyArchetypes: [
      { nameId: 'Pengintai Patroli #1', nameEn: 'Patrol Scout #1', roleId: 'Penembak Ringan', roleEn: 'Skirmisher', weaponId: 'wpn_laser_pistol', hp: 58, agility: 13, might: 11 },
      { nameId: 'Penyerbu Hutan', nameEn: 'Jungle Vanguard', roleId: 'Pertempuran Dekat', roleEn: 'Close Quarters', weaponId: 'wpn_electric_sword', hp: 86, agility: 10, might: 14 },
      { nameId: 'Penembak Jitu', nameEn: 'Sharpshooter', roleId: 'Senapan Jarak Jauh', roleEn: 'Rifleman', weaponId: 'wpn_plasma_rifle', hp: 64, agility: 14, might: 10 },
      { nameId: 'Pelempar Granat', nameEn: 'Grenadier', roleId: 'Granat & Peledak', roleEn: 'Grenadier', weaponId: 'wpn_frag_grenade', hp: 60, agility: 12, might: 13 },
    ],
  },
  pirate: {
    defaultHeroWeaponId: 'wpn_electric_sword',
    unarmedId: 'Tinju Pelaut',
    unarmedEn: 'Sailor Fists',
    weapons: {
      wpn_electric_sword: {
        nameId: 'Parang Bajak Laut',
        nameEn: 'Corsair Cutlass',
        descriptionId: 'Bilah lengkung cepat untuk duel dek kapal jarak dekat.',
        descriptionEn: 'Swift curved cutlass built for close-quarters deck duels.',
        vfxColor: 0xe2e8f0,
        energyCost: 0,
        stunChance: 20,
      },
      wpn_laser_pistol: {
        nameId: 'Pistol Flintlock',
        nameEn: 'Flintlock Pistol',
        descriptionId: 'Pistol mesiu jarak menengah dengan tembakan akurat.',
        descriptionEn: 'Black-powder flintlock pistol with punchy mid-range fire.',
        vfxColor: 0xfbbf24,
        projectileStyle: 'bullet',
        energyCost: 0,
      },
      wpn_plasma_rifle: {
        nameId: 'Senapan Musket Laut',
        nameEn: 'Sea Musket',
        descriptionId: 'Senapan laras panjang dengan daya tembak besar hingga 11 petak.',
        descriptionEn: 'Long-barrel musket effective up to 11 tiles.',
        vfxColor: 0xf59e0b,
        projectileStyle: 'bullet',
        energyCost: 0,
      },
      wpn_rocket_launcher: {
        nameId: 'Meriam Genggam',
        nameEn: 'Hand Cannon',
        descriptionId: 'Peluncur bola meriam mini berdaya ledak area 2.8 petak.',
        descriptionEn: 'Portable mini-cannon dealing 2.8-tile splash blast.',
        vfxColor: 0xf97316,
        projectileStyle: 'rocket',
        energyCost: 0,
      },
      wpn_thrown_rock: {
        nameId: 'Batu Karang',
        nameEn: 'Coral Stone',
        descriptionId: 'Lemparan batu karang tajam melengkung tanpa biaya energi.',
        descriptionEn: 'Hurled sharp coral stone with zero energy cost.',
        vfxColor: 0x94a3b8,
        projectileStyle: 'rock',
      },
      wpn_frag_grenade: {
        nameId: 'Bom Bubuk Mesiu',
        nameEn: 'Black-Powder Bomb',
        descriptionId: 'Bom sumbu lempar dengan ledakan area 2.4 petak.',
        descriptionEn: 'Lit fuse powder bomb bursting across 2.4 tiles.',
        vfxColor: 0xf97316,
        projectileStyle: 'grenade',
      },
    },
    consumables: {
      itm_mars_bread: { nameId: 'Biskuit Kapal & Buah', nameEn: 'Hardtack & Tropics', descriptionId: 'Memulihkan +24 HP secara cepat.', descriptionEn: 'Restores +24 HP quickly.' },
      itm_medicine: { nameId: 'Salep Herbal Pulau', nameEn: 'Island Herbal Salve', descriptionId: 'Memulihkan +45 HP (+5 per Medis) & hilangkan Stun.', descriptionEn: 'Restores +45 HP (+5 per Medical) and clears Stun.' },
      itm_stim_pack: { nameId: 'Tonik Pelaut', nameEn: 'Navigator Tonic', descriptionId: 'Memulihkan +18 HP dan +3 AP pada giliran ini.', descriptionEn: 'Restores +18 HP and +3 AP this turn.' },
      itm_power_cell: { nameId: 'Bekal Stamina', nameEn: 'Sea Provisions', descriptionId: 'Mengisi ulang +35 stamina pelayaran.', descriptionEn: 'Restores +35 exploration stamina.' },
    },
    enemyArchetypes: [
      { nameId: 'Bajak Laut Flintlock #1', nameEn: 'Corsair Gunner #1', roleId: 'Penembak Flintlock', roleEn: 'Flintlock Corsair', weaponId: 'wpn_laser_pistol', hp: 58, agility: 13, might: 11 },
      { nameId: 'Algojo Parang', nameEn: 'Cutlass Bruiser', roleId: 'Duel Parang', roleEn: 'Cutlass Duelist', weaponId: 'wpn_electric_sword', hp: 88, agility: 10, might: 15 },
      { nameId: 'Penembak Musket', nameEn: 'Deck Musketeer', roleId: 'Musket', roleEn: 'Musketeer', weaponId: 'wpn_plasma_rifle', hp: 64, agility: 14, might: 10 },
      { nameId: 'Monster Karang', nameEn: 'Reef Stalker', roleId: 'Monster Pulau', roleEn: 'Island Beast', weaponId: 'wpn_thrown_rock', hp: 62, agility: 14, might: 14, preferCreature: true },
    ],
  },
  crypt: {
    defaultHeroWeaponId: 'wpn_electric_sword',
    unarmedId: 'Tangan Kosong',
    unarmedEn: 'Bare Hands',
    weapons: {
      wpn_electric_sword: {
        nameId: 'Belati & Pedang Perak',
        nameEn: 'Silver Hunter Blade',
        descriptionId: 'Bilah perak khusus pemburu makhluk kegelapan dengan peluang Stun 30%.',
        descriptionEn: 'Silver monster-hunter blade with 30% stun chance.',
        vfxColor: 0xf43f5e,
        energyCost: 0,
        stunChance: 30,
      },
      wpn_laser_pistol: {
        nameId: 'Busur Silang Pemburu',
        nameEn: 'Hunter Crossbow',
        descriptionId: 'Panah baut perak cepat untuk jarak menengah di lorong bawah tanah.',
        descriptionEn: 'Rapid silver-bolt crossbow for mid-range dungeon combat.',
        vfxColor: 0xe2e8f0,
        projectileStyle: 'arrow',
        energyCost: 0,
      },
      wpn_plasma_rifle: {
        nameId: 'Tongkat Rune Kuno',
        nameEn: 'Ancient Rune Staff',
        descriptionId: 'Meluncurkan proyektil sihir gelap jarak jauh hingga 11 petak.',
        descriptionEn: 'Fires long-range hex bolts up to 11 tiles.',
        vfxColor: 0xc084fc,
        projectileStyle: 'magic',
        energyCost: 4,
      },
      wpn_rocket_launcher: {
        nameId: 'Relik Ledakan Jiwa',
        nameEn: 'Soulburst Relic',
        descriptionId: 'Ledakan energi kuno area 2.8 petak.',
        descriptionEn: 'Ancient arcane blast covering 2.8 tiles.',
        vfxColor: 0xe879f9,
        projectileStyle: 'magic',
        energyCost: 6,
      },
      wpn_thrown_rock: {
        nameId: 'Pecahan Obsidian',
        nameEn: 'Obsidian Shard',
        descriptionId: 'Lemparan batu obsidian melengkung tanpa biaya energi.',
        descriptionEn: 'Thrown volcanic obsidian shard with zero energy cost.',
        vfxColor: 0x64748b,
        projectileStyle: 'rock',
      },
      wpn_frag_grenade: {
        nameId: 'Botol Api Suci',
        nameEn: 'Holy Fire Flask',
        descriptionId: 'Api pemurni lempar dengan ledakan area 2.4 petak.',
        descriptionEn: 'Thrown purifying fire flask with 2.4-tile splash.',
        vfxColor: 0xf59e0b,
        projectileStyle: 'grenade',
      },
    },
    consumables: {
      itm_mars_bread: { nameId: 'Bekal Penjelajah', nameEn: 'Delver Rations', descriptionId: 'Memulihkan +24 HP secara cepat.', descriptionEn: 'Restores +24 HP quickly.' },
      itm_medicine: { nameId: 'Botol Darah Suci', nameEn: 'Crimson Tonic', descriptionId: 'Memulihkan +45 HP (+5 per Medis) & hilangkan Stun.', descriptionEn: 'Restores +45 HP (+5 per Medical) and clears Stun.' },
      itm_stim_pack: { nameId: 'Ramuan Bayangan', nameEn: 'Shadow Draught', descriptionId: 'Memulihkan +18 HP dan +3 AP pada giliran ini.', descriptionEn: 'Restores +18 HP and +3 AP this turn.' },
      itm_power_cell: { nameId: 'Batu Roh', nameEn: 'Soul Shard', descriptionId: 'Mengisi ulang +35 energi rune.', descriptionEn: 'Restores +35 rune energy.' },
    },
    enemyArchetypes: [
      { nameId: 'Pemanah Tengkorak #1', nameEn: 'Skeleton Crossbowman #1', roleId: 'Busur Silang', roleEn: 'Crossbowman', weaponId: 'wpn_laser_pistol', hp: 56, agility: 13, might: 11 },
      { nameId: 'Penjaga Makam', nameEn: 'Crypt Guardian', roleId: 'Bilah Terkutuk', roleEn: 'Cursed Blade', weaponId: 'wpn_electric_sword', hp: 94, agility: 9, might: 16 },
      { nameId: 'Pendeta Kegelapan', nameEn: 'Dark Cultist', roleId: 'Sihir Rune', roleEn: 'Hex Caster', weaponId: 'wpn_plasma_rifle', hp: 62, agility: 14, might: 10 },
      { nameId: 'Golem Obsidian', nameEn: 'Obsidian Golem', roleId: 'Monster Makam', roleEn: 'Crypt Construct', weaponId: 'wpn_thrown_rock', hp: 72, agility: 11, might: 16, preferCreature: true },
    ],
  },
  cyberpunk: {
    defaultHeroWeaponId: 'wpn_laser_pistol',
    unarmedId: 'Tinju Sibernetik',
    unarmedEn: 'Cyber Fists',
    weapons: {
      wpn_laser_pistol: {
        nameId: 'Pistol Kinetik Smart-9',
        nameEn: 'Smart-9 Kinetic Pistol',
        descriptionId: 'Pistol pintar jarak menengah dengan pelacakan target presisi.',
        descriptionEn: 'Smart-linked sidearm with low AP cost and precision tracking.',
        vfxColor: 0x38bdf8,
        projectileStyle: 'bullet',
        energyCost: 1,
      },
      wpn_plasma_rifle: {
        nameId: 'Senapan Railgun Neon',
        nameEn: 'Neon Railgun',
        descriptionId: 'Senapan elektromagnetik presisi tinggi hingga 11 petak.',
        descriptionEn: 'Electromagnetic railgun accurate up to 11 tiles.',
        vfxColor: 0x22d3ee,
        projectileStyle: 'laser',
        energyCost: 3,
      },
      wpn_rocket_launcher: {
        nameId: 'Peluncur Mikro-Rudal',
        nameEn: 'Micro-Missile Pod',
        descriptionId: 'Peluncur peledak area (AoE 2.8 petak) untuk menghancurkan formasi korporasi.',
        descriptionEn: 'Explosive micro-missile launcher with 2.8-tile blast.',
        vfxColor: 0xf43f5e,
        projectileStyle: 'rocket',
        energyCost: 5,
      },
      wpn_electric_sword: {
        nameId: 'Katana Monofilamen',
        nameEn: 'Monofilament Katana',
        descriptionId: 'Pedang cyber tajam tegangan tinggi dengan peluang Stun 35%.',
        descriptionEn: 'High-voltage cyber katana with 35% stun chance.',
        vfxColor: 0x22d3ee,
        energyCost: 2,
        stunChance: 35,
      },
      wpn_thrown_rock: {
        nameId: 'Cakram Logam',
        nameEn: 'Scrap Metal Disc',
        descriptionId: 'Lemparan cakram logam tanpa daya baterai.',
        descriptionEn: 'Hurled scrap disc with zero power cost.',
        vfxColor: 0x94a3b8,
        projectileStyle: 'rock',
      },
      wpn_frag_grenade: {
        nameId: 'Granat EMP Taktis',
        nameEn: 'Tactical EMP Grenade',
        descriptionId: 'Granat ledakan kejut area 2.4 petak yang melumpuhkan musuh.',
        descriptionEn: 'Thrown EMP charge blasting a 2.4-tile area.',
        vfxColor: 0x38bdf8,
        projectileStyle: 'grenade',
      },
    },
    consumables: {
      itm_mars_bread: { nameId: 'Ransum Sintetik', nameEn: 'Synth-Ration Bar', descriptionId: 'Memulihkan +24 HP secara cepat.', descriptionEn: 'Restores +24 HP quickly.' },
      itm_medicine: { nameId: 'Med-Gel Nano', nameEn: 'Nano Med-Gel', descriptionId: 'Memulihkan +45 HP (+5 per Medis) & hilangkan Stun.', descriptionEn: 'Restores +45 HP (+5 per Medical) and clears Stun.' },
      itm_stim_pack: { nameId: 'Booster Stim Refleks', nameEn: 'Reflex Stim Booster', descriptionId: 'Memulihkan +18 HP dan +3 AP pada giliran ini.', descriptionEn: 'Restores +18 HP and +3 AP this turn.' },
      itm_power_cell: { nameId: 'Baterai Cyber-Cell', nameEn: 'Cyber Power Cell', descriptionId: 'Mengisi ulang +35 energi cyberware.', descriptionEn: 'Recharges +35 cyberware energy.' },
    },
    enemyArchetypes: [
      { nameId: 'Agen Keamanan #1', nameEn: 'Corp Enforcer #1', roleId: 'Pistol Cerdas', roleEn: 'Smart-Gunner', weaponId: 'wpn_laser_pistol', hp: 60, agility: 13, might: 11 },
      { nameId: 'Samurai Sibernetik', nameEn: 'Cyber Ronin', roleId: 'Katana Melee', roleEn: 'Blade Vanguard', weaponId: 'wpn_electric_sword', hp: 92, agility: 11, might: 15 },
      { nameId: 'Penembak Railgun', nameEn: 'Railgun Sniper', roleId: 'Senapan Railgun', roleEn: 'Railgunner', weaponId: 'wpn_plasma_rifle', hp: 66, agility: 14, might: 10 },
      { nameId: 'Drone Patroli', nameEn: 'Security Drone', roleId: 'Drone Taktis', roleEn: 'Tactical Drone', weaponId: 'wpn_frag_grenade', hp: 58, agility: 15, might: 12, preferCreature: true },
    ],
  },
  scifi: {
    defaultHeroWeaponId: 'wpn_laser_pistol',
    unarmedId: 'Tangan Kosong',
    unarmedEn: 'Bare Hands',
    weapons: {
      wpn_laser_pistol: {
        nameId: 'Pistol Laser Mk-II',
        nameEn: 'Mk-II Laser Pistol',
        descriptionId: 'Senjata jarak jauh ringan dengan biaya AP rendah dan akurasi tinggi.',
        descriptionEn: 'Fast sidearm laser pistol with low AP cost and reliable mid-range accuracy.',
        vfxColor: 0xef4444,
        projectileStyle: 'laser',
        energyCost: 2,
      },
      wpn_plasma_rifle: {
        nameId: 'Senapan Pulsa Bintang',
        nameEn: 'Starlight Pulse Rifle',
        descriptionId: 'Senapan jarak jauh presisi tinggi dengan damage besar hingga 11 petak.',
        descriptionEn: 'High-impact precision pulse rifle effective up to 11 tiles.',
        vfxColor: 0x38bdf8,
        projectileStyle: 'laser',
        energyCost: 4,
      },
      wpn_rocket_launcher: {
        nameId: 'Peluncur Roket Mikro',
        nameEn: 'Micro-Rocket Launcher',
        descriptionId: 'Senjata berat peledak area (AoE 2.8 petak) yang menghantam musuh bergerombol.',
        descriptionEn: 'Heavy explosive ordnance with 2.8-tile splash radius.',
        vfxColor: 0xf97316,
        projectileStyle: 'rocket',
        energyCost: 6,
      },
      wpn_electric_sword: {
        nameId: 'Pedang Energi Arkus',
        nameEn: 'Arc Energy Blade',
        descriptionId: 'Senjata melee berbilah energi tegangan tinggi dengan peluang Stun 35%.',
        descriptionEn: 'High-voltage melee energy blade with 35% stun chance.',
        vfxColor: 0x22d3ee,
        energyCost: 2,
        stunChance: 35,
      },
      wpn_thrown_rock: {
        nameId: 'Batu Meteor',
        nameEn: 'Meteor Stone',
        descriptionId: 'Lemparan batu melengkung tanpa energi; kerusakan mengikuti MIGHT.',
        descriptionEn: 'Lobbed rock in a high arc with zero energy cost.',
        vfxColor: 0xc26938,
        projectileStyle: 'rock',
      },
      wpn_frag_grenade: {
        nameId: 'Granat Plasma',
        nameEn: 'Plasma Frag Grenade',
        descriptionId: 'Granat lempar peledak area 2.4 petak.',
        descriptionEn: 'Thrown explosive grenade with 2.4-tile blast radius.',
        vfxColor: 0xf97316,
        projectileStyle: 'grenade',
      },
    },
    consumables: {
      itm_mars_bread: { nameId: 'Ransum Eksplorasi', nameEn: 'Frontier Ration', descriptionId: 'Memulihkan +24 HP secara cepat.', descriptionEn: 'Restores +24 HP quickly.' },
      itm_medicine: { nameId: 'Kit Medis Lapangan', nameEn: 'Field Medicine Kit', descriptionId: 'Memulihkan +45 HP (+5 per Medis) & hilangkan Stun.', descriptionEn: 'Restores +45 HP (+5 per Medical) and clears Stun.' },
      itm_stim_pack: { nameId: 'Injektor Stim', nameEn: 'Stim Injector', descriptionId: 'Memulihkan +18 HP dan +3 AP pada giliran ini.', descriptionEn: 'Restores +18 HP and +3 AP this turn.' },
      itm_power_cell: { nameId: 'Sel Daya Plasma', nameEn: 'Plasma Power Cell', descriptionId: 'Mengisi ulang +35 daya energi.', descriptionEn: 'Recharges +35 energy.' },
    },
    enemyArchetypes: [
      { nameId: 'Perompak Bintang #1', nameEn: 'Star Raider #1', roleId: 'Penembak Laser', roleEn: 'Laser Skirmisher', weaponId: 'wpn_laser_pistol', hp: 62, agility: 13, might: 11 },
      { nameId: 'Penyerbu Berat', nameEn: 'Heavy Vanguard', roleId: 'Petarung Melee', roleEn: 'Shock Melee', weaponId: 'wpn_electric_sword', hp: 96, agility: 9, might: 15 },
      { nameId: 'Penembak Pulsa', nameEn: 'Pulse Gunner', roleId: 'Senapan Pulsa', roleEn: 'Pulse Rifleman', weaponId: 'wpn_plasma_rifle', hp: 68, agility: 14, might: 10 },
      { nameId: 'Drone Penjaga', nameEn: 'Sentinel Drone', roleId: 'Unit Pengintai', roleEn: 'Scout Unit', weaponId: 'wpn_thrown_rock', hp: 58, agility: 14, might: 14, preferCreature: true },
    ],
  },
};

export interface ProjectCombatAssetInput {
  id: string;
  name: string;
  category: string;
  description?: string;
  weaponCombatSlot?: 'melee' | 'ranged' | 'heavy' | 'throw';
  projectileStyle?: ProjectileStyle;
  consumableEffect?: {
    healHp?: number;
    restoreEnergy?: number;
    bonusAp?: number;
    curesStun?: boolean;
    scalesWithMedical?: boolean;
  };
}

let activeCombatThemeId: CombatThemeId = 'fantasy';
let activeDefaultHeroWeaponId = UNARMED_FISTS.id;
let activeThemeEnemyModelIds: { characterIds: string[]; creatureIds: string[] } = {
  characterIds: [],
  creatureIds: [],
};

export function inferCombatThemeId(
  genreId?: string,
  hintText?: string,
): CombatThemeId {
  const g = (genreId ?? '').toLowerCase();
  const h = (hintText ?? '').toLowerCase();
  const combined = `${g} ${h}`;
  if (/(vietnam|1968|ww2|wwii|world war|perang|soldier|army|militer|infantry|commando|historical|sejarah)/.test(combined)) {
    return 'historical';
  }
  if (/(cyber|neon|hacker|2099|android|synth|noir|dystop)/.test(combined)) {
    return 'cyberpunk';
  }
  if (/(pirate|archipelago|island|pulau|laut|bajak|nusantara|sailor|corsair|kapal)/.test(combined)) {
    return 'pirate';
  }
  if (/(crypt|dungeon|undead|zombie|vampire|horror|makam|skeleton|shadow|gothic|obsidian)/.test(combined)) {
    return 'crypt';
  }
  if (/(scifi|sci_fi|starlight|space|galaxy|mars|alien|frontier|cosmic|orbital)/.test(combined)) {
    return 'scifi';
  }
  return 'fantasy';
}

export function getActiveCombatThemeId(): CombatThemeId {
  return activeCombatThemeId;
}

export function getActiveDefaultHeroWeaponId(): string {
  return activeDefaultHeroWeaponId;
}

function buildWeaponDefFromV4Asset(
  asset: ProjectCombatAssetInput,
  themeId: CombatThemeId,
): WeaponDef {
  const text = `${asset.id} ${asset.name} ${asset.description ?? ''}`.toLowerCase();
  const slot = asset.weaponCombatSlot;
  const isThrow =
    slot === 'throw' || /(grenade|granat|bomb|bom|rock|batu|flask|potion_bomb|shuriken)/.test(text);
  const isHeavy =
    slot === 'heavy' || /(rocket|roket|launcher|peluncur|cannon|meriam|meteor|railgun|bazooka)/.test(text);
  const isMelee =
    slot === 'melee' ||
    (!isThrow &&
      !isHeavy &&
      /(sword|pedang|blade|katana|cutlass|parang|dagger|belati|axe|kapak|spear|tombak|knife|pisau|machete|golok|mace|hammer|staff_melee)/.test(
        text,
      ));
  const isRifle =
    !isMelee &&
    !isThrow &&
    !isHeavy &&
    /(rifle|senapan|staff|tongkat|bow|busur|crossbow|musket|carbine|sniper|wand)/.test(text);

  const kind: WeaponKind = isThrow ? 'throw' : isMelee ? 'melee' : 'ranged';
  const skillReq: SkillKey = isThrow || isHeavy ? 'heavy' : isMelee ? 'blade' : isRifle ? 'rifle' : 'handgun';

  const proj: ProjectileStyle | undefined =
    asset.projectileStyle ??
    (kind === 'melee'
      ? undefined
      : isThrow
      ? /(grenade|granat|bomb|bom|flask|api)/.test(text)
        ? 'grenade'
        : 'rock'
      : isHeavy
      ? themeId === 'fantasy' || themeId === 'crypt'
        ? 'magic'
        : 'rocket'
      : /(bow|busur|crossbow|arrow|panah)/.test(text)
      ? 'arrow'
      : /(staff|wand|magic|sihir|arcane|rune|spell)/.test(text)
      ? 'magic'
      : /(laser|plasma|pulse|blaster|ion)/.test(text)
      ? 'laser'
      : 'bullet');

  const vfxColor =
    proj === 'magic'
      ? 0xa855f7
      : proj === 'arrow'
      ? 0xd97706
      : proj === 'laser'
      ? 0x38bdf8
      : proj === 'rocket' || proj === 'grenade'
      ? 0xf97316
      : proj === 'bullet'
      ? 0xfbbf24
      : 0x22d3ee;

  return {
    id: asset.id,
    objectId: asset.id,
    category: 'weapon',
    kind,
    skillReq,
    nameId: asset.name,
    nameEn: asset.name,
    descriptionId:
      asset.description ||
      (kind === 'melee'
        ? 'Senjata jarak dekat milik proyek.'
        : kind === 'throw'
        ? 'Senjata lempar taktis milik proyek.'
        : 'Senjata jarak jauh milik proyek.'),
    descriptionEn:
      asset.description ||
      (kind === 'melee'
        ? 'Project melee weapon.'
        : kind === 'throw'
        ? 'Project thrown weapon.'
        : 'Project ranged weapon.'),
    damageMin: isHeavy ? 26 : isMelee ? 22 : isRifle ? 19 : isThrow ? 16 : 14,
    damageMax: isHeavy ? 40 : isMelee ? 34 : isRifle ? 29 : isThrow ? 26 : 22,
    range: isMelee ? 2.1 : isThrow ? 6.5 : isHeavy ? 9.5 : isRifle ? 11.0 : 7.5,
    apCost: isHeavy ? 4 : isRifle ? 3 : 2,
    accuracy: isMelee ? 92 : isHeavy ? 78 : isRifle ? 84 : 86,
    aoeRadius: isHeavy ? 2.6 : proj === 'grenade' ? 2.3 : 0,
    energyCost: proj === 'magic' || proj === 'laser' ? (isHeavy ? 5 : isRifle ? 3 : 2) : 0,
    critChance: isMelee ? 20 : isRifle ? 16 : 12,
    stunChance: isMelee ? 25 : isHeavy ? 20 : proj === 'grenade' ? 18 : 0,
    vfxColor,
    projectileStyle: proj,
  };
}

function isConsumableV4Asset(asset: ProjectCombatAssetInput): boolean {
  if (asset.consumableEffect) return true;
  if (asset.category !== 'prop') return false;
  const text = `${asset.id} ${asset.name} ${asset.description ?? ''}`.toLowerCase();
  return /(potion|ramuan|elixir|eliksir|med|obat|heal|food|roti|bread|ration|ransum|stim|herb|jamu|mana|crystal|cell|daya|tonic|tonik|salve|bandag|perban|supply|bekal)/.test(
    text,
  );
}

function buildConsumableDefFromV4Asset(asset: ProjectCombatAssetInput): ConsumableDef {
  const eff = asset.consumableEffect;
  const text = `${asset.id} ${asset.name} ${asset.description ?? ''}`.toLowerCase();
  const isManaOrCell = /(mana|crystal|kristal|cell|daya|baterai|energy|energi)/.test(text);
  const isStim = /(stim|adrenalin|haste|ketangkasan|tonik|tonic|elixir|eliksir)/.test(text);
  const isMed = /(med|obat|heal|penyembuh|perban|salve|tabib)/.test(text);

  const healHp = eff?.healHp ?? (isManaOrCell ? 0 : isMed ? 45 : isStim ? 18 : 26);
  const restoreEnergy = eff?.restoreEnergy ?? (isManaOrCell ? 35 : isStim ? 10 : 5);
  const bonusAp = eff?.bonusAp ?? (isStim ? 3 : 0);
  const curesStun = eff?.curesStun ?? (isMed || isStim);
  const scalesWithMedical = eff?.scalesWithMedical ?? isMed;

  return {
    id: asset.id,
    objectId: asset.id,
    category: 'item',
    nameId: asset.name,
    nameEn: asset.name,
    descriptionId:
      asset.description ||
      [
        healHp > 0 ? `+${healHp} HP` : '',
        restoreEnergy > 0 ? `+${restoreEnergy} Energi` : '',
        bonusAp > 0 ? `+${bonusAp} AP` : '',
        curesStun ? 'Hilangkan Stun' : '',
      ]
        .filter(Boolean)
        .join(' · ') || 'Item pendukung proyek.',
    descriptionEn:
      asset.description ||
      [
        healHp > 0 ? `+${healHp} HP` : '',
        restoreEnergy > 0 ? `+${restoreEnergy} Energy` : '',
        bonusAp > 0 ? `+${bonusAp} AP` : '',
        curesStun ? 'Cures Stun' : '',
      ]
        .filter(Boolean)
        .join(' · ') || 'Project support item.',
    apCost: isStim || isManaOrCell ? 1 : 2,
    healHp,
    restoreEnergy,
    bonusAp,
    curesStun,
    scalesWithMedical,
  };
}

export function setActiveCombatTheme(opts: {
  themeId?: CombatThemeId;
  genreId?: string;
  hintText?: string;
  v4Assets?: ProjectCombatAssetInput[];
  defaultHeroAssetId?: string;
}): CombatThemeId {
  const nextTheme = opts.themeId ?? inferCombatThemeId(opts.genreId, opts.hintText);
  activeCombatThemeId = nextTheme;
  const cfg = COMBAT_THEME_OVERRIDES[nextTheme] ?? COMBAT_THEME_OVERRIDES.fantasy;

  UNARMED_FISTS.nameId = cfg.unarmedId;
  UNARMED_FISTS.nameEn = cfg.unarmedEn;

  // Rebuild WEAPON_LIST, CONSUMABLE_LIST & BATTLE_ITEMS strictly from active project V4 assets!
  WEAPON_LIST.length = 0;
  CONSUMABLE_LIST.length = 0;
  for (const k of Object.keys(BATTLE_ITEMS)) {
    delete BATTLE_ITEMS[k];
  }

  const assets = opts.v4Assets ?? [];
  for (const asset of assets) {
    if (asset.category === 'weapon') {
      const def = buildWeaponDefFromV4Asset(asset, nextTheme);
      WEAPON_LIST.push(def);
      BATTLE_ITEMS[def.id] = def;
    } else if (isConsumableV4Asset(asset)) {
      const def = buildConsumableDefFromV4Asset(asset);
      CONSUMABLE_LIST.push(def);
      BATTLE_ITEMS[def.id] = def;
    }
  }

  const preferMelee = nextTheme === 'fantasy' || nextTheme === 'pirate' || nextTheme === 'crypt';
  const preferredWeapon =
    WEAPON_LIST.find((w) => (preferMelee ? w.kind === 'melee' : w.kind === 'ranged')) ??
    WEAPON_LIST[0];
  activeDefaultHeroWeaponId = preferredWeapon?.id ?? UNARMED_FISTS.id;

  // Scope enemy 3D models strictly to active project V4 assets (never leak Mars astronauts!)
  const creatures = assets.filter((a) => a.category === 'creature').map((a) => a.id);
  const chars = assets.filter((a) => a.category === 'character').map((a) => a.id);
  const nonHeroChars = chars.filter((id) => id !== opts.defaultHeroAssetId);
  activeThemeEnemyModelIds = {
    characterIds: nonHeroChars.length > 0 ? nonHeroChars : chars,
    creatureIds: creatures,
  };

  return nextTheme;
}

// =========================================================================
// INITIAL SQUAD ROSTER (PROJECT-ASSET DRIVEN)
// =========================================================================
export const DEFAULT_PLAYER_OBJECT_ID = '__explorer_proxy';
export const DEFAULT_PLAYER_NAME = 'EXPLORER';

/** Default skill set for the main character (used by the character customization page). */
export const PROTAGONIST_DEFAULT_SKILLS: Record<SkillKey, number> = {
  handgun: 5,
  rifle: 3,
  blade: 4,
  heavy: 2,
  medical: 2,
  tech: 3,
  administ: 4,
  street: 3,
};

export interface InitialSquadOptions {
  /** Main character display name (defaults to DEFAULT_PLAYER_NAME). */
  playerName?: string;
  /** Main character 3D model id (defaults to DEFAULT_PLAYER_OBJECT_ID neutral proxy). */
  playerObjectId?: string;
  /** Skill overrides applied to the main character. Skills stay untouched unless explicitly provided. */
  playerSkills?: Partial<Record<SkillKey, number>>;
  /**
   * ObjectId rekan awal (maks 2). [] / kosong = mulai SOLO.
   */
  companionObjectIds?: string[];
}

export function createInitialSquad(opts?: InitialSquadOptions): SquadMemberState[] {
  const playerSkills: Record<SkillKey, number> = {
    ...PROTAGONIST_DEFAULT_SKILLS,
    ...(opts?.playerSkills ?? {}),
  };

  const starterInventory: InventorySlot[] = [
    ...WEAPON_LIST.slice(0, 4).map((w) => ({ itemId: w.id, qty: 1 })),
    ...CONSUMABLE_LIST.slice(0, 3).map((c) => ({ itemId: c.id, qty: 2 })),
  ];

  const player: SquadMemberState = {
    id: 'player',
    objectId: opts?.playerObjectId || DEFAULT_PLAYER_OBJECT_ID,
    name: opts?.playerName?.trim() || DEFAULT_PLAYER_NAME,
    roleId: 'Komandan Regu (Player)',
    roleEn: 'Squad Leader (Player)',
    sex: 'M',
    age: 24,
    credits: 500,
    isProtagonist: true,
    aiDoctrine: 'balanced',
    hp: 105,
    maxHp: 105,
    ap: 6,
    maxAp: 6,
    exp: 160,
    totalExp: 160,
    stunnedTurns: 0,
    attributes: {
      might: 13,
      agility: 14,
      stamina: 13,
      wisdom: 12,
      education: 11,
      charisma: 14,
    },
    skills: playerSkills,
    equippedWeaponId: activeDefaultHeroWeaponId,
    inventory: starterInventory,
  };

  const companionTemplates: Omit<SquadMemberState, 'objectId'>[] = [
    {
      id: 'ally_1',
      name: 'VANGUARD',
      roleId: 'Penyerbu & Baris Depan (AI)',
      roleEn: 'Vanguard Fighter (AI)',
      sex: 'F',
      age: 28,
      credits: 240,
      isProtagonist: false,
      aiDoctrine: 'aggressive',
      hp: 115,
      maxHp: 115,
      ap: 6,
      maxAp: 6,
      exp: 140,
      totalExp: 140,
      stunnedTurns: 0,
      attributes: {
        might: 16,
        agility: 12,
        stamina: 16,
        wisdom: 10,
        education: 9,
        charisma: 10,
      },
      skills: {
        handgun: 2,
        rifle: 6,
        blade: 6,
        heavy: 5,
        medical: 1,
        tech: 3,
        administ: 1,
        street: 6,
      },
      equippedWeaponId: WEAPON_LIST[1]?.id ?? activeDefaultHeroWeaponId,
      inventory: [
        ...(WEAPON_LIST[1] ? [{ itemId: WEAPON_LIST[1].id, qty: 1 }] : []),
        ...(CONSUMABLE_LIST[0] ? [{ itemId: CONSUMABLE_LIST[0].id, qty: 2 }] : []),
      ],
    },
    {
      id: 'ally_2',
      name: 'SUPPORT',
      roleId: 'Dukungan & Taktis (AI)',
      roleEn: 'Tactical Support (AI)',
      sex: 'F',
      age: 26,
      credits: 320,
      isProtagonist: false,
      aiDoctrine: 'support',
      hp: 95,
      maxHp: 95,
      ap: 6,
      maxAp: 6,
      exp: 140,
      totalExp: 140,
      stunnedTurns: 0,
      attributes: {
        might: 10,
        agility: 16,
        stamina: 12,
        wisdom: 16,
        education: 17,
        charisma: 13,
      },
      skills: {
        handgun: 6,
        rifle: 4,
        blade: 2,
        heavy: 1,
        medical: 7,
        tech: 6,
        administ: 4,
        street: 2,
      },
      equippedWeaponId: WEAPON_LIST[0]?.id ?? activeDefaultHeroWeaponId,
      inventory: [
        ...(WEAPON_LIST[0] ? [{ itemId: WEAPON_LIST[0].id, qty: 1 }] : []),
        ...(CONSUMABLE_LIST[0] ? [{ itemId: CONSUMABLE_LIST[0].id, qty: 2 }] : []),
      ],
    },
  ];

  // Companions are added strictly when project/scenario supplies non-empty companionObjectIds!
  const companions = (opts?.companionObjectIds ?? []).filter(Boolean).slice(0, 2);
  if (companions.length === 0) return [player];
  const kept = companions.map((objectId, idx) => ({
    ...companionTemplates[idx],
    objectId,
  }));
  return [player, ...kept];
}

// =========================================================================
// INVENTORY HELPERS (PURE IMMUTABLE UPDATES)
// =========================================================================
export function addItemToMember(
  squad: SquadMemberState[],
  memberId: SquadMemberState['id'],
  itemId: string,
  qty = 1
): SquadMemberState[] {
  return squad.map((m) => {
    if (m.id !== memberId) return m;
    const existing = m.inventory.find((s) => s.itemId === itemId);
    const nextInv = existing
      ? m.inventory.map((s) => (s.itemId === itemId ? { ...s, qty: s.qty + qty } : s))
      : [...m.inventory, { itemId, qty }];
    return { ...m, inventory: nextInv };
  });
}

export function removeItemFromMember(
  squad: SquadMemberState[],
  memberId: SquadMemberState['id'],
  itemId: string,
  qty = 1
): SquadMemberState[] {
  return squad.map((m) => {
    if (m.id !== memberId) return m;
    const nextInv = m.inventory
      .map((s) => (s.itemId === itemId ? { ...s, qty: s.qty - qty } : s))
      .filter((s) => s.qty > 0);
    let nextEquipped = m.equippedWeaponId;
    if (nextEquipped === itemId && !nextInv.some((s) => s.itemId === itemId)) {
      const fallbackWeapon = nextInv.find((s) => BATTLE_ITEMS[s.itemId]?.category === 'weapon');
      nextEquipped = fallbackWeapon ? fallbackWeapon.itemId : UNARMED_FISTS.id;
    }
    return { ...m, inventory: nextInv, equippedWeaponId: nextEquipped };
  });
}

export function transferItemBetweenMembers(
  squad: SquadMemberState[],
  fromId: SquadMemberState['id'],
  toId: SquadMemberState['id'],
  itemId: string
): SquadMemberState[] {
  if (fromId === toId) return squad;
  const removed = removeItemFromMember(squad, fromId, itemId, 1);
  return addItemToMember(removed, toId, itemId, 1);
}

// =========================================================================
// COMBAT FORMULAS & ENEMY TEST PACK GENERATOR
// =========================================================================
export function computeHealAmount(item: ConsumableDef, medicalSkill: number): number {
  if (item.healHp <= 0) return 0;
  return item.scalesWithMedical ? item.healHp + medicalSkill * 5 : item.healHp;
}

export function computeAttackPreview(
  might: number,
  skillLevel: number,
  weapon: WeaponDef,
  dist: number,
  targetAgility = 11
): { minDmg: number; maxDmg: number; hitChance: number; inRange: boolean } {
  const inRange = dist <= weapon.range + 0.35;
  const statBonus =
    weapon.kind === 'melee'
      ? Math.round((might - 10) * 0.8 + skillLevel * 1.6)
      : weapon.kind === 'throw'
      ? Math.round((might - 10) * 0.75 + skillLevel * 1.3)
      : Math.round(skillLevel * 1.4);
  const minDmg = Math.max(3, weapon.damageMin + statBonus);
  const maxDmg = Math.max(minDmg + 2, weapon.damageMax + statBonus);
  const rangePenalty =
    (weapon.kind === 'ranged' || weapon.kind === 'throw') && dist > weapon.range * 0.72 ? 8 : 0;
  const rawAcc = weapon.accuracy + skillLevel * 2 - Math.max(0, targetAgility - 10) - rangePenalty;
  const hitChance = Math.min(98, Math.max(35, Math.round(rawAcc)));
  return { minDmg, maxDmg, hitChance, inRange };
}

export function rollAttackOutcome(
  might: number,
  skillLevel: number,
  weapon: WeaponDef,
  dist: number,
  targetAgility = 11
): { hit: boolean; crit: boolean; damage: number; stunned: boolean; hitChance: number } {
  const preview = computeAttackPreview(might, skillLevel, weapon, dist, targetAgility);
  const roll = Math.random() * 100;
  if (roll > preview.hitChance) {
    return { hit: false, crit: false, damage: 0, stunned: false, hitChance: preview.hitChance };
  }
  const baseDmg =
    preview.minDmg + Math.floor(Math.random() * (preview.maxDmg - preview.minDmg + 1));
  const crit = Math.random() * 100 < weapon.critChance + skillLevel * 1.5;
  const damage = crit ? Math.round(baseDmg * 1.5) : baseDmg;
  const stunned = weapon.stunChance > 0 && Math.random() * 100 < weapon.stunChance;
  return { hit: true, crit, damage, stunned, hitChance: preview.hitChance };
}

function pickThemedEnemyObjectId(index: number, preferCreature?: boolean): string | null {
  const { characterIds, creatureIds } = activeThemeEnemyModelIds;
  if (preferCreature && creatureIds.length > 0) {
    return creatureIds[index % creatureIds.length];
  }
  if (characterIds.length > 0) {
    return characterIds[index % characterIds.length];
  }
  if (creatureIds.length > 0) {
    return creatureIds[index % creatureIds.length];
  }
  return null;
}

function pickProjectWeaponId(preferKind?: WeaponKind): string {
  if (preferKind) {
    const match = WEAPON_LIST.find((w) => w.kind === preferKind);
    if (match) return match.id;
  }
  return WEAPON_LIST[0]?.id ?? UNARMED_FISTS.id;
}

export function createTestEnemyPack(anchorX: number, anchorZ: number): BattleEnemyState[] {
  const cfg = COMBAT_THEME_OVERRIDES[activeCombatThemeId] ?? COMBAT_THEME_OVERRIDES.fantasy;
  const offsets = [
    { dx: 6, dz: -2 },
    { dx: 5, dz: 1 },
    { dx: 8, dz: 2 },
    { dx: 5, dz: -3 },
  ];
  const out: BattleEnemyState[] = [];
  cfg.enemyArchetypes.forEach((arch, idx) => {
    const objId = pickThemedEnemyObjectId(idx, arch.preferCreature);
    if (!objId) return;
    const off = offsets[idx % offsets.length];
    const ex = Math.round(anchorX + off.dx);
    const ez = Math.round(anchorZ + off.dz);
    const weaponId = arch.preferCreature
      ? UNARMED_FISTS.id
      : pickProjectWeaponId(arch.weaponId === 'wpn_electric_sword' ? 'melee' : 'ranged');
    out.push({
      uid: `enm_${activeCombatThemeId}_${idx + 1}`,
      objectId: objId,
      nameId: arch.nameId,
      nameEn: arch.nameEn,
      roleId: arch.roleId,
      roleEn: arch.roleEn,
      hp: arch.hp,
      maxHp: arch.hp,
      ap: 5,
      maxAp: 5,
      weaponId,
      agility: arch.agility,
      might: arch.might,
      skillLevel: idx === 1 || idx === 2 ? 4 : 3,
      x: ex,
      z: ez,
      homeX: ex,
      homeZ: ez,
      facingYaw: -Math.PI * 0.5,
      stunnedTurns: 0,
      alive: true,
    });
  });
  return out;
}

// =========================================================================
// MISSION & WORLD PACK GENERATORS
// =========================================================================
let worldEnemySeq = 0;
let missionEnemySeq = 0;

interface PackMemberSpec {
  objectId: string;
  nameId: string;
  nameEn: string;
  hp: number;
  weaponId: string;
  agility: number;
  might: number;
}

function getActiveSmallPackRoster(): PackMemberSpec[] {
  const cfg = COMBAT_THEME_OVERRIDES[activeCombatThemeId] ?? COMBAT_THEME_OVERRIDES.fantasy;
  const roster: PackMemberSpec[] = [];
  cfg.enemyArchetypes.forEach((arch, idx) => {
    const objectId = pickThemedEnemyObjectId(idx, arch.preferCreature);
    if (!objectId) return;
    roster.push({
      objectId,
      nameId: arch.nameId.replace(/\s*#\d+$/, ''),
      nameEn: arch.nameEn.replace(/\s*#\d+$/, ''),
      hp: Math.max(36, Math.round(arch.hp * 0.72)),
      weaponId: arch.preferCreature
        ? UNARMED_FISTS.id
        : pickProjectWeaponId(arch.weaponId === 'wpn_electric_sword' ? 'melee' : 'ranged'),
      agility: arch.agility,
      might: arch.might,
    });
  });
  return roster;
}

function buildEnemyFromSpec(
  uid: string,
  spec: PackMemberSpec,
  x: number,
  z: number
): BattleEnemyState {
  return {
    uid,
    objectId: spec.objectId,
    nameId: spec.nameId,
    nameEn: spec.nameEn,
    roleId: 'Musuh Dunia Terbuka',
    roleEn: 'Open-World Hostile',
    hp: spec.hp,
    maxHp: spec.hp,
    ap: 5,
    maxAp: 5,
    weaponId: spec.weaponId,
    agility: spec.agility,
    might: spec.might,
    skillLevel: 2,
    x,
    z,
    homeX: x,
    homeZ: z,
    facingYaw: Math.random() * Math.PI * 2,
    stunnedTurns: 0,
    alive: true,
  };
}

/** 2-3 light hostiles roaming the world — strictly uses active project V4 character/creature assets. */
export function createSmallEnemyPack(anchorX: number, anchorZ: number): BattleEnemyState[] {
  const roster = getActiveSmallPackRoster();
  if (roster.length === 0) return [];
  const seq = (worldEnemySeq += 1);
  const count = 2 + Math.floor(Math.random() * 2);
  const pack: BattleEnemyState[] = [];
  for (let i = 0; i < count; i++) {
    const spec = roster[Math.floor(Math.random() * roster.length)];
    pack.push(
      buildEnemyFromSpec(
        `world_${seq}_${i}`,
        spec,
        Math.round(anchorX + (Math.random() - 0.5) * 3),
        Math.round(anchorZ + (Math.random() - 0.5) * 3)
      )
    );
  }
  return pack;
}

/**
 * Enemies for an accepted mission objective (boss = 1 tough unit, pack = targetCount).
 * uids are prefixed `mis_<missionId>_` so kills can be attributed back to the mission.
 * `names` overrides the display names (AI-generated bosses).
 */
export function createMissionEnemyPack(
  missionId: string,
  targetObjectId: string,
  count: number,
  isBoss: boolean,
  anchorX: number,
  anchorZ: number,
  names?: { nameId: string; nameEn: string },
  difficulty?: number
): BattleEnemyState[] {
  const diff = Math.max(1, Math.min(5, Math.round(difficulty ?? 3)));
  const roster = getActiveSmallPackRoster();
  const spec = roster.find((s) => s.objectId === targetObjectId);
  const pack: BattleEnemyState[] = [];
  const safeCount = Math.max(1, Math.min(5, count));
  const spawnSeq = (missionEnemySeq += 1);
  const fallbackWeapon = pickProjectWeaponId();
  for (let i = 0; i < safeCount; i++) {
    const fallback: PackMemberSpec = isBoss
      ? {
          objectId: targetObjectId,
          nameId: names?.nameId ?? 'Boss Misi',
          nameEn: names?.nameEn ?? 'Mission Boss',
          hp: 80 + diff * 50,
          weaponId: fallbackWeapon,
          agility: 10 + diff,
          might: 10 + diff * 1.5,
        }
      : {
          objectId: targetObjectId,
          nameId: names?.nameId ?? 'Musuh Misi',
          nameEn: names?.nameEn ?? 'Mission Hostile',
          hp: 40 + diff * 10,
          weaponId: fallbackWeapon,
          agility: 10 + Math.ceil(diff / 2),
          might: 9 + diff,
        };
    const base = spec && !isBoss ? { ...fallback, hp: spec.hp } : fallback;
    const enemy = buildEnemyFromSpec(
      `mis_${missionId}_${spawnSeq}_${i}`,
      { ...base, objectId: targetObjectId },
      Math.round(anchorX + (Math.random() - 0.5) * 2.5),
      Math.round(anchorZ + (Math.random() - 0.5) * 2.5)
    );
    enemy.skillLevel = Math.max(1, Math.round(1 + diff / 1.6));
    pack.push(enemy);
  }
  return pack;
}
