export type Language = 'id' | 'en';

export type GameScreen = 'TITLE' | 'HUB' | 'EXPLORE' | 'COMBAT' | 'VICTORY' | 'GAME_OVER';

export type OriginId = 'mechanic' | 'loader' | 'electrician';

export type ScrapId =
  | 'rusted_pipe'
  | 'copper_coil'
  | 'cracked_cell'
  | 'ceramic_plate'
  | 'servo_gear'
  | 'silica_crystal';

export type ItemCategory = 'weapon' | 'armor' | 'consumable';

export interface LocalizedText {
  id: string;
  en: string;
}

export interface ItemDef {
  id: string;
  category: ItemCategory;
  name: LocalizedText;
  description: LocalizedText;
  buyPrice?: number;
  sellPrice: number;
  // Weapon stats
  damage?: number;
  range?: number;
  energyCost?: number;
  bonusVsMech?: number;
  // Armor stats
  defense?: number;
  maxHpBonus?: number;
  maxEnergyBonus?: number;
  // Consumable effects
  healHp?: number;
  restoreEnergy?: number;
  combatDamage?: number;
  combatRadius?: number;
  stabilizeCeiling?: boolean;
}

export interface CraftRecipe {
  id: string;
  resultItemId: string;
  resultQty: number;
  fieldCraftable: boolean;
  requiredScrap: Partial<Record<ScrapId, number>>;
  requiredScrapcraftLevel: number;
}

export interface SkillSet {
  mining: number; // Cave-in detection, rubble clearing efficiency
  scrapcraft: number; // Unlocks recipes, bonus salvage
  combat: number; // Hit chance & damage bonus
  tech: number; // Energy efficiency, terminal hacking, emp/welder boost
  medical: number; // Healing effectiveness
}

export interface PartyMember {
  id: string;
  name: string;
  role: LocalizedText;
  bio: LocalizedText;
  portrait: string;
  isProtagonist: boolean;
  hp: number;
  maxHp: number;
  ap: number;
  maxAp: number;
  weaponId: string;
  armorId: string;
  skills: SkillSet;
  aiAssist: boolean;
  recruited: boolean;
  hireCost: number;
  // Combat grid coordinates
  cx: number;
  cy: number;
}

export type MineTileType =
  | 'WALL'
  | 'FLOOR'
  | 'RUBBLE'
  | 'UNSTABLE'
  | 'STABILIZED'
  | 'SCRAP'
  | 'RECHARGE'
  | 'TERMINAL'
  | 'FIELD_BENCH'
  | 'LIFT_UP'
  | 'LIFT_DOWN'
  | 'CORE_ANOMALY';

export interface TileEvent {
  x: number;
  y: number;
  triggered: boolean;
  kind: 'SCRAP_CACHE' | 'TERMINAL_LOG' | 'RECHARGE' | 'AMBUSH' | 'PROSCENIUM_CLUE' | 'CORE_FINALE';
  title?: LocalizedText;
  text?: LocalizedText;
  rewardScrap?: Partial<Record<ScrapId, number>>;
  rewardCredits?: number;
  encounterId?: string;
}

export interface EnemyTemplate {
  id: string;
  name: LocalizedText;
  symbol: string;
  kind: 'MECH' | 'CREATURE' | 'BOSS';
  maxHp: number;
  damage: number;
  range: number;
  ap: number;
  color: string;
  dropScrap: Partial<Record<ScrapId, number>>;
  dropCredits: number;
}

export interface SectorEnemySpawn {
  id: string;
  templateId: string;
  x: number;
  y: number;
  defeated: boolean;
}

export interface MineSectorDef {
  id: number;
  name: LocalizedText;
  subtitle: LocalizedText;
  width: number;
  height: number;
  entryFromUp: { x: number; y: number };
  entryFromDown: { x: number; y: number };
  ambientColor: string;
  tiles: MineTileType[][];
  events: TileEvent[];
  enemies: SectorEnemySpawn[];
}

export interface CombatEnemy {
  uid: string;
  templateId: string;
  name: LocalizedText;
  symbol: string;
  kind: 'MECH' | 'CREATURE' | 'BOSS';
  hp: number;
  maxHp: number;
  damage: number;
  range: number;
  ap: number;
  color: string;
  x: number;
  y: number;
  stunnedTurns: number;
  dropScrap: Partial<Record<ScrapId, number>>;
  dropCredits: number;
}

export interface QuestFlags {
  controllerBriefed: boolean;
  foundForemanLog: boolean;
  prosceniumDecoded: boolean;
  coreStabilized: boolean;
  debtCleared: boolean;
}

export interface LogEntry {
  id: string;
  sol: number;
  type: 'info' | 'warn' | 'danger' | 'loot' | 'story' | 'combat';
  text: string;
}

export interface GameState {
  screen: GameScreen;
  language: Language;
  crtScanlines: boolean;
  soundEnabled: boolean;
  sol: number;
  credits: number;
  energy: number;
  maxEnergy: number;
  party: PartyMember[];
  scrap: Record<ScrapId, number>;
  inventory: Record<string, number>;
  currentSectorId: number;
  playerX: number;
  playerY: number;
  revealedTiles: Record<string, Record<string, boolean>>;
  sectorState: Record<
    number,
    {
      clearedRubble: string[];
      stabilizedTiles: string[];
      triggeredEvents: string[];
      defeatedEnemies: string[];
      rechargedNodes: string[];
    }
  >;
  quests: QuestFlags;
  logs: LogEntry[];
  endingSummary?: {
    endingType: 'TRUTH_BROADCAST' | 'SURVIVAL_ESCAPE';
    solsTaken: number;
    enemiesDefeated: number;
    itemsCrafted: number;
  };
  stats: {
    stepsTaken: number;
    enemiesDefeated: number;
    itemsCrafted: number;
    caveInsSurvived: number;
  };
}

export interface SaveSlotMeta {
  slotId: string;
  savedAt: string;
  protagonistName: string;
  sol: number;
  sectorId: number;
  partyCount: number;
  energy: number;
}
