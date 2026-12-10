// =========================================================================
// DIALOGUE SYSTEM (Tier B) — pohon dialog bercabang + efek ke state cerita.
// Data pohon ada di src/data/dialogues.ts (authored). Engine ini murni:
// evaluasi syarat pilihan, jalankan efek, kembalikan state baru.
// =========================================================================
import { QuestFlagValue, QuestFlags, isFlagSet, setFlag, bumpFlag, questLog } from './questFlags';

export interface DialogueEffect {
  /** Set flag langsung. */
  setFlag?: { key: string; value?: QuestFlagValue };
  /** Tambah counter flag. */
  bumpFlag?: { key: string; amount?: number };
  /** Id template misi (FIXED/CAMPAIGN) yang disuntikkan ke papan. */
  giveMission?: string;
  giveItem?: { itemId: string; qty: number };
  takeItem?: { itemId: string; qty: number };
  /** Buka sektor tambang (Tier B lanjutan). */
  unlockSector?: number;
  /** Log saja — untuk cutscene/dialog panjang. */
  log?: string;
}

export interface DialogueRequirements {
  flags?: string[];
  notFlags?: string[];
  missionsCompleted?: string[];
  minPower?: number;
}

export interface DialogueChoice {
  textId: string;
  textEn: string;
  /** Pilihan disembunyikan bila syarat tidak terpenuhi. */
  requires?: DialogueRequirements;
  effects?: DialogueEffect[];
  /** Node tujuan; null/undefined = tutup dialog. */
  next?: string | null;
}

export interface DialogueNode {
  id: string;
  speakerId: string;
  speakerEn: string;
  linesId: string[];
  linesEn: string[];
  onEnter?: DialogueEffect[];
  choices?: DialogueChoice[];
}

export type DialogueTree = {
  id: string;
  startNode: string;
  nodes: Record<string, DialogueNode>;
};

export interface DialogueEvalContext {
  flags: QuestFlags;
  completedMissionIds: string[];
  squadPower: number;
}

export function choiceVisible(req: DialogueRequirements | undefined, ctx: DialogueEvalContext): boolean {
  if (!req) return true;
  if (req.flags?.some((f) => !isFlagSet(ctx.flags, f))) return false;
  if (req.notFlags?.some((f) => isFlagSet(ctx.flags, f))) return false;
  if (req.missionsCompleted?.some((id) => !ctx.completedMissionIds.includes(id))) return false;
  if (typeof req.minPower === 'number' && ctx.squadPower < req.minPower) return false;
  return true;
}

/**
 * Terapkan daftar efek ke flag. Item/misi ditangani pemanggil (butuh state React
 * & board), dikembalikan sebagai permintaan agar engine tetap murni.
 */
export interface EffectRequest {
  flags: QuestFlags;
  giveMissions: string[];
  giveItems: { itemId: string; qty: number }[];
  takeItems: { itemId: string; qty: number }[];
  unlockSectors: number[];
  logs: string[];
}

export function emptyEffectRequest(flags: QuestFlags): EffectRequest {
  return { flags, giveMissions: [], giveItems: [], takeItems: [], unlockSectors: [], logs: [] };
}

export function applyEffects(req: EffectRequest, effects: DialogueEffect[] | undefined): EffectRequest {
  if (!effects || effects.length === 0) return req;
  let flags = req.flags;
  const giveMissions = [...req.giveMissions];
  const giveItems = [...req.giveItems];
  const takeItems = [...req.takeItems];
  const unlockSectors = [...req.unlockSectors];
  const logs = [...req.logs];

  for (const e of effects) {
    if (e.setFlag) flags = setFlag(flags, e.setFlag.key, e.setFlag.value ?? true);
    if (e.bumpFlag) flags = bumpFlag(flags, e.bumpFlag.key, e.bumpFlag.amount ?? 1);
    if (e.giveMission) giveMissions.push(e.giveMission);
    if (e.giveItem) giveItems.push(e.giveItem);
    if (e.takeItem) takeItems.push(e.takeItem);
    if (e.unlockSector !== undefined) unlockSectors.push(e.unlockSector);
    if (e.log) logs.push(e.log);
  }
  return { flags, giveMissions, giveItems, takeItems, unlockSectors, logs };
}

export function getNode(tree: DialogueTree, nodeId: string | null | undefined): DialogueNode | null {
  if (!nodeId) return null;
  return tree.nodes[nodeId] ?? null;
}

/** Pilihan yang terlihat di node, lengkap dengan index aslinya. */
export function visibleChoices(
  node: DialogueNode,
  ctx: DialogueEvalContext
): { choice: DialogueChoice; index: number }[] {
  return (node.choices ?? [])
    .map((choice, index) => ({ choice, index }))
    .filter(({ choice }) => choiceVisible(choice.requires, ctx));
}

export const dialogueLog = (...parts: unknown[]) => console.info('[Dialogue]', ...parts);
