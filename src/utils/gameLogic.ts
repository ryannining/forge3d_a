import { COMPANION_TEMPLATES, ORIGINS, createProtagonist } from '../data/characters';
import { ITEMS, RECIPES } from '../data/itemsAndRecipes';
import { MINE_SECTORS } from '../data/mineSectors';
import {
  CraftRecipe,
  GameState,
  Language,
  MineTileType,
  OriginId,
  PartyMember,
  SaveSlotMeta,
  ScrapId,
  SkillSet,
} from '../types/game';

const SAVE_PREFIX = 'red_shaft_primus_v1_';

export function getActiveParty(party: PartyMember[]): PartyMember[] {
  return party.filter((m) => m.recruited);
}

export function getBestSkill(party: PartyMember[], skill: keyof SkillSet): number {
  const active = getActiveParty(party);
  if (active.length === 0) return 1;
  return Math.max(...active.map((m) => m.skills[skill]));
}

export function computeMaxEnergy(party: PartyMember[], originId?: OriginId): number {
  const active = getActiveParty(party);
  const base = 85;
  const originBonus = originId === 'electrician' ? 15 : 0;
  const armorBonus = active.reduce((sum, m) => {
    const armor = ITEMS[m.armorId];
    return sum + (armor?.maxEnergyBonus ?? 0);
  }, 0);
  const techBonus = active.some((m) => m.id === 'kael') ? 10 : 0;
  return base + originBonus + armorBonus + techBonus;
}

export function getMemberEffectiveMaxHp(member: PartyMember): number {
  const armor = ITEMS[member.armorId];
  return member.maxHp + (armor?.maxHpBonus ?? 0);
}

export function getMemberDefense(member: PartyMember): number {
  const armor = ITEMS[member.armorId];
  return armor?.defense ?? 0;
}

export function getLightRadius(energy: number, maxEnergy: number): number {
  if (energy <= 0) return 1;
  if (energy <= maxEnergy * 0.22) return 1;
  if (energy <= maxEnergy * 0.55) return 2;
  return 3;
}

export function revealAround(
  prevRevealed: Record<string, Record<string, boolean>>,
  sectorId: number,
  px: number,
  py: number,
  radius: number,
  width: number,
  height: number
): Record<string, Record<string, boolean>> {
  const secKey = String(sectorId);
  const nextSec = { ...(prevRevealed[secKey] ?? {}) };
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.abs(dx) + Math.abs(dy) <= radius + 1) {
        const nx = px + dx;
        const ny = py + dy;
        if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
          nextSec[`${nx},${ny}`] = true;
        }
      }
    }
  }
  return { ...prevRevealed, [secKey]: nextSec };
}

export function getEffectiveTile(state: GameState, sectorId: number, x: number, y: number): MineTileType {
  const sector = MINE_SECTORS[sectorId];
  if (!sector) return 'WALL';
  const base = sector.tiles[y]?.[x] ?? 'WALL';
  const sState = state.sectorState[sectorId];
  const coord = `${x},${y}`;
  if (base === 'RUBBLE' && sState?.clearedRubble.includes(coord)) return 'FLOOR';
  if (base === 'UNSTABLE' && sState?.stabilizedTiles.includes(coord)) return 'STABILIZED';
  return base;
}

export function canCraftRecipe(
  recipe: CraftRecipe,
  scrap: Record<ScrapId, number>,
  party: PartyMember[],
  inField: boolean
): { ok: boolean; reason: 'ok' | 'field' | 'skill' | 'scrap' } {
  if (inField && !recipe.fieldCraftable) {
    return { ok: false, reason: 'field' };
  }
  const bestScrapSkill = getBestSkill(party, 'scrapcraft');
  if (bestScrapSkill < recipe.requiredScrapcraftLevel) {
    return { ok: false, reason: 'skill' };
  }
  for (const [k, qty] of Object.entries(recipe.requiredScrap)) {
    const needed = qty ?? 0;
    if ((scrap[k as ScrapId] ?? 0) < needed) {
      return { ok: false, reason: 'scrap' };
    }
  }
  return { ok: true, reason: 'ok' };
}

export function createNewGame(name: string, originId: OriginId, language: Language): GameState {
  const protagonist = createProtagonist(name, originId);
  const companions = COMPANION_TEMPLATES.map((c) => ({ ...c, skills: { ...c.skills } }));
  const party = [protagonist, ...companions];
  const originPreset = ORIGINS.find((o) => o.id === originId) ?? ORIGINS[0];
  const maxEnergy = computeMaxEnergy(party, originId);

  const sector1 = MINE_SECTORS[1];
  const revealed = revealAround({}, 1, sector1.entryFromUp.x, sector1.entryFromUp.y, 2, sector1.width, sector1.height);

  const starterScrap: Record<ScrapId, number> =
    originId === 'mechanic'
      ? { rusted_pipe: 4, copper_coil: 3, cracked_cell: 2, ceramic_plate: 2, servo_gear: 1, silica_crystal: 0 }
      : { rusted_pipe: 3, copper_coil: 2, cracked_cell: 1, ceramic_plate: 1, servo_gear: 0, silica_crystal: 0 };

  const starterInv: Record<string, number> = {
    scrap_battery: 1,
    med_patch: 1,
    cave_brace: 1,
  };
  starterInv[originPreset.starterItemId] = (starterInv[originPreset.starterItemId] ?? 0) + 1;

  const introLog =
    language === 'id'
      ? `${protagonist.name} tiba di Koloni Primus dengan kontrak kerja palsu dan utang dermaga 250 CR. Temui Pengawas Vane di Kantor Pengawas.`
      : `${protagonist.name} arrives at Primus Colony to find the hiring syndicate bankrupt and a 250 CR port lien. Report to Controller Vane.`;

  return {
    screen: 'HUB',
    language,
    crtScanlines: true,
    soundEnabled: true,
    sol: 1,
    credits: 35,
    energy: maxEnergy,
    maxEnergy,
    party,
    scrap: starterScrap,
    inventory: starterInv,
    currentSectorId: 1,
    playerX: sector1.entryFromUp.x,
    playerY: sector1.entryFromUp.y,
    revealedTiles: revealed,
    sectorState: {
      1: { clearedRubble: [], stabilizedTiles: [], triggeredEvents: [], defeatedEnemies: [], rechargedNodes: [] },
      2: { clearedRubble: [], stabilizedTiles: [], triggeredEvents: [], defeatedEnemies: [], rechargedNodes: [] },
      3: { clearedRubble: [], stabilizedTiles: [], triggeredEvents: [], defeatedEnemies: [], rechargedNodes: [] },
    },
    quests: {
      controllerBriefed: false,
      foundForemanLog: false,
      prosceniumDecoded: false,
      coreStabilized: false,
      debtCleared: false,
    },
    logs: [
      {
        id: 'init_1',
        sol: 1,
        type: 'story',
        text: introLog,
      },
    ],
    stats: {
      stepsTaken: 0,
      enemiesDefeated: 0,
      itemsCrafted: 0,
      caveInsSurvived: 0,
    },
  };
}

export function saveGameSlot(slotId: string, state: GameState): void {
  try {
    const activeCount = getActiveParty(state.party).length;
    const meta: SaveSlotMeta = {
      slotId,
      savedAt: new Date().toISOString(),
      protagonistName: state.party[0]?.name ?? 'Worker',
      sol: state.sol,
      sectorId: state.currentSectorId,
      partyCount: activeCount,
      energy: state.energy,
    };
    localStorage.setItem(`${SAVE_PREFIX}${slotId}`, JSON.stringify({ meta, state }));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadGameSlot(slotId: string): GameState | null {
  try {
    const raw = localStorage.getItem(`${SAVE_PREFIX}${slotId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { meta: SaveSlotMeta; state: GameState };
    return parsed.state ?? null;
  } catch {
    return null;
  }
}

export function deleteGameSlot(slotId: string): void {
  try {
    localStorage.removeItem(`${SAVE_PREFIX}${slotId}`);
  } catch {
    // Ignore
  }
}

export function getSaveSlotsMeta(): Record<string, SaveSlotMeta | null> {
  const slots = ['autosave', 'slot_1', 'slot_2', 'slot_3'];
  const result: Record<string, SaveSlotMeta | null> = {};
  for (const id of slots) {
    try {
      const raw = localStorage.getItem(`${SAVE_PREFIX}${id}`);
      if (!raw) {
        result[id] = null;
      } else {
        const parsed = JSON.parse(raw) as { meta: SaveSlotMeta };
        result[id] = parsed.meta ?? null;
      }
    } catch {
      result[id] = null;
    }
  }
  return result;
}

export function getAvailableRecipes(inField: boolean): CraftRecipe[] {
  return inField ? RECIPES.filter((r) => r.fieldCraftable) : RECIPES;
}
