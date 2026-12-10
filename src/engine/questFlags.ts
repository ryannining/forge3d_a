// =========================================================================
// QUEST FLAGS (Tier A) — state cerita global yang dipersist ke save.
// Flag = boolean ("pernah terjadi") atau number (counter / tahap).
// Tier B/C akan menambah dialog yang bisa men-set flag ini juga.
// =========================================================================

export type QuestFlagValue = boolean | number;
export type QuestFlags = Record<string, QuestFlagValue>;

/** Konstanta terpusat supaya typo flag tidak mungkin terjadi. */
export const FLAGS = {
  introSeen: 'intro_seen',
  metSupervisor: 'met_supervisor',
  activeMissionCount: 'active_mission_count',
  mainStarted: 'main_started',
  relayInspected: 'relay_inspected',
  sector1Cleared: 'sector1_cleared',
  logRecovered: 'proscenium_log_recovered',
  obsidianVaultRevealed: 'obsidian_vault_revealed',
  obsidianVaultCleared: 'obsidian_vault_cleared',
  campaignCompleted: 'campaign_completed',
} as const;

export type FlagKey = (typeof FLAGS)[keyof typeof FLAGS];

export const EMPTY_FLAGS: QuestFlags = {};

export function getFlag(flags: QuestFlags, key: string): number {
  const v = flags[key];
  if (typeof v === 'number') return v;
  return v === true ? 1 : 0;
}

export function isFlagSet(flags: QuestFlags, key: string): boolean {
  return getFlag(flags, key) > 0;
}

/** Tambah counter; boolean true dianggap 1. */
export function bumpFlag(flags: QuestFlags, key: string, amount = 1): QuestFlags {
  return { ...flags, [key]: getFlag(flags, key) + amount };
}

export function setFlag(flags: QuestFlags, key: string, value: QuestFlagValue = true): QuestFlags {
  return { ...flags, [key]: value };
}

export function clearFlag(flags: QuestFlags, key: string): QuestFlags {
  if (!(key in flags)) return flags;
  const next = { ...flags };
  delete next[key];
  return next;
}

/** Normalisasi flag dari save lama (bisa undefined / nilai aneh). */
export function normalizeFlags(raw: unknown): QuestFlags {
  if (!raw || typeof raw !== 'object') return {};
  const out: QuestFlags = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) out[k] = v;
  }
  return out;
}

export const questLog = (...parts: unknown[]) => console.info('[Quest]', ...parts);
