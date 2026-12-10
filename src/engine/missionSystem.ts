// =========================================================================
// MISSION BOARD SYSTEM — pool-5 board, insurance, expiry, bank vault, GC prep
// Pure state helpers (immutable updates) — spawning / UI lives in the viewport.
// Debug logging prefixes: [Mission] board events · [MissionGen] AI generation
// (phases 3-4) · [MissionGC] temp asset garbage collector (phase 5).
// =========================================================================
import { InventorySlot, SquadMemberState } from './battleSystem';
import { CAMPAIGN_MISSIONS, FIXED_MISSIONS, MISSION_ZONES, MissionTemplate } from '../data/missions';
import { getScenarioZone } from './scenarioPack';
import { FLAGS, QuestFlags, isFlagSet, questLog } from './questFlags';

// ---------------------------------------------------------------------------
// TYPES
// ---------------------------------------------------------------------------
export type MissionKind = 'hunt_boss' | 'clear_camp' | 'collect' | 'deliver' | 'explore';
export type MissionStatus = 'available' | 'active' | 'completed' | 'failed' | 'expired' | 'cancelled';
export type MissionSource = 'fixed' | 'ai';
export type MissionReadiness = 'generating' | 'ready' | 'fallback';

// ---------------------------------------------------------------------------
// TIER A — PRASYARAT MISI (flag cerita, misi selesai, power regu)
// ---------------------------------------------------------------------------
export interface MissionRequirements {
  /** Semua flag ini harus bernilai truthy. */
  flags?: string[];
  /** Flag ini harus FALSY (sembunyikan bila sudah terjadi). */
  notFlags?: string[];
  /** Id misi yang harus sudah completed. */
  missionsCompleted?: string[];
  /** Power regu minimum (computeSquadPower). */
  minPower?: number;
  /** true = sembunyikan total dari papan (bukan cuma dikunci). */
  hidden?: boolean;
  /** Id misi kampanye induk (untuk urutan rantai & journal). */
  chainId?: string;
}

/** Konteks dunia untuk mengevaluasi prasyarat. */
export interface QuestContext {
  flags: QuestFlags;
  completedMissionIds: string[];
  squadPower: number;
}

export const EMPTY_QUEST_CONTEXT: QuestContext = {
  flags: {},
  completedMissionIds: [],
  squadPower: 0,
};

/** Apakah semua prasyarat terpenuhi. Tanpa `requires` = selalu terbuka. */
export function meetsRequirements(req: MissionRequirements | undefined, ctx: QuestContext): boolean {
  if (!req) return true;
  if (req.flags) {
    for (const f of req.flags) {
      if (!isFlagSet(ctx.flags, f)) return false;
    }
  }
  if (req.notFlags) {
    for (const f of req.notFlags) {
      if (isFlagSet(ctx.flags, f)) return false;
    }
  }
  if (req.missionsCompleted) {
    for (const id of req.missionsCompleted) {
      if (!ctx.completedMissionIds.includes(id)) return false;
    }
  }
  if (typeof req.minPower === 'number' && ctx.squadPower < req.minPower) return false;
  return true;
}

export interface MissionObjective {
  kind: 'defeat_boss' | 'defeat_pack' | 'collect_item' | 'reach_zone';
  labelId: string;
  labelEn: string;
  targetObjectId?: string;
  targetCount?: number;
  zoneId?: string;
  zoneCenter?: { x: number; z: number };
  zoneRadius?: number;
  /** Nama khusus musuh misi (mis. boss hasil AI) untuk nameplate & log. */
  customNameId?: string;
  customNameEn?: string;
}

export interface MissionRewards {
  credits: number;
  items: { itemId: string; qty: number }[];
  exp?: number;
}

export interface Mission {
  id: string;
  source: MissionSource;
  kind: MissionKind;
  titleId: string;
  titleEn: string;
  briefId: string;
  briefEn: string;
  difficulty: number;
  objectives: MissionObjective[];
  rewards: MissionRewards;
  status: MissionStatus;
  zoneId: string;
  createdAt: number;
  acceptedAtSol?: number;
  deadlineSol?: number;
  /** Asuransi yang dibayar saat ambil (dibayar dari dompet komandan). */
  insurancePaid: number;
  readiness: MissionReadiness;
  /** Aset tmp_ milik misi (AI phase) — dilindungi GC selama misi belum resolved. */
  tempAssetIds: string[];
  /** uid musuh yang di-spawn untuk misi ini (transient, tidak disimpan). */
  spawnedEnemyUids: string[];
  /** Progres per objective (defeat kills / collected qty / reached flag). */
  progress: number[];
  /** Prasyarat munculnya misi (Tier A). Tanpa ini = misi umum. */
  requires?: MissionRequirements;
  /** Flag yang di-set saat misi selesai (Tier A chain advance). */
  grantsFlags?: string[];
  /** Misi kampanye tidak bisa dibatalkan (rantai tidak boleh putus). */
  uncancellable?: boolean;
}

export interface MissionBoardState {
  missions: Mission[];
  completedCount: number;
  failedCount: number;
  lastResolvedAt: number;
  lastRefillAt: number;
}

// ---------------------------------------------------------------------------
// TUNING
// ---------------------------------------------------------------------------
export const MISSION_BOARD_CAPACITY = 5;
export const MAX_ACTIVE_MISSIONS = 3;
export const MISSION_REFILL_COOLDOWN_MS = 45_000;
export const MISSION_BASE_INSURANCE = 50;
export const MISSION_INSURANCE_RATE = 0.05;
export const MISSION_MAX_OFFERED_TEMPLATES = 8; // fixed rotation pool size cap
/** Berapa sol sebuah misi bertahan di papan sebelum expired (1 sol ≈ 96 detik real di 1x). */
export const MISSION_MIN_DURATION_SOL = 6;

// ---------------------------------------------------------------------------
// DEBUG LOG HELPERS
// ---------------------------------------------------------------------------
export const missionLog = (...parts: unknown[]) => console.info('[Mission]', ...parts);
export const missionGenLog = (...parts: unknown[]) => console.info('[MissionGen]', ...parts);
export const missionGcLog = (...parts: unknown[]) => console.info('[MissionGC]', ...parts);

// ---------------------------------------------------------------------------
// INSURANCE MATH
// ---------------------------------------------------------------------------
export function computeInsurance(rewardCredits: number): number {
  return MISSION_BASE_INSURANCE + Math.ceil(rewardCredits * MISSION_INSURANCE_RATE);
}

// Catatan desain: premi asuransi TIDAK dikembalikan apa pun hasil misinya
// (biaya murni untuk mengambil misi) — diputuskan oleh owner.

// ---------------------------------------------------------------------------
// PLAYER POWER — ukuran keseluruhan kemampuan regu untuk skala difficulty AI.
// Game ini tidak memakai Level karakter; kekuatan tumbuh via Pusat Latihan
// (EXP + kredit -> skill/atribut naik) sehingga power dihitung dari skill &
// atribut aktual, bukan dari total EXP mentah.
// ---------------------------------------------------------------------------
export function computeSquadPower(squad: SquadMemberState[]): number {
  const members = squad.filter((m) => m.hp > 0);
  if (members.length === 0) return 0;
  let total = 0;
  for (const m of members) {
    const combatSkill = Math.max(m.skills.handgun, m.skills.rifle, m.skills.blade, m.skills.heavy);
    const skillKeys = Object.keys(m.skills) as (keyof typeof m.skills)[];
    const avgSkill = skillKeys.reduce((sum, k) => sum + (m.skills[k] ?? 0), 0) / skillKeys.length;
    const attrPower = (m.attributes.might + m.attributes.stamina + m.attributes.agility) / 3;
    total += combatSkill * 3 + avgSkill * 2 + attrPower;
  }
  return Math.round(total);
}

/** Power → band difficulty 1..5 (contoh: regu awal ±35 → diff 2; regu terlatih ±55 → diff 4). */
export function difficultyFromPower(power: number): 1 | 2 | 3 | 4 | 5 {
  return Math.max(1, Math.min(5, Math.round(power / 13))) as 1 | 2 | 3 | 4 | 5;
}

// ---------------------------------------------------------------------------
// TEMPLATE → MISSION
// ---------------------------------------------------------------------------
export function missionFromTemplate(tpl: MissionTemplate, now: number, sol: number): Mission {
  // Zona bawaan dulu, lalu zona kustom skenario aktif (tema non-Mars).
  const zone = MISSION_ZONES[tpl.zoneId] ?? getScenarioZone(tpl.zoneId);
  return {
    id: tpl.id,
    source: 'fixed',
    kind: tpl.kind,
    titleId: tpl.titleId,
    titleEn: tpl.titleEn,
    briefId: tpl.briefId,
    briefEn: tpl.briefEn,
    difficulty: tpl.difficulty,
    zoneId: tpl.zoneId,
    objectives: tpl.objectives.map((o) => ({
      ...o,
      zoneId: tpl.zoneId,
      zoneCenter: zone ? { x: zone.x, z: zone.z } : undefined,
      zoneRadius: zone?.radius,
    })),
    rewards: { ...tpl.rewards, items: tpl.rewards.items.map((i) => ({ ...i })) },
    status: 'available',
    createdAt: now,
    deadlineSol: sol + tpl.durationSol,
    insurancePaid: 0,
    readiness: 'ready',
    tempAssetIds: [],
    spawnedEnemyUids: [],
    progress: tpl.objectives.map(() => 0),
    requires: tpl.requires,
    grantsFlags: tpl.grantsFlags,
    uncancellable: tpl.uncancellable,
  };
}

// ---------------------------------------------------------------------------
// BOARD STATE
// ---------------------------------------------------------------------------
export function createInitialMissionBoard(now: number, sol: number): MissionBoardState {
  // Seed 4 misi termudah supaya papan tidak kosong di awal; sisanya lewat refill.
  const seed = [...FIXED_MISSIONS]
    .sort((a, b) => a.difficulty - b.difficulty)
    .slice(0, 4)
    .map((tpl) => missionFromTemplate(tpl, now, sol));
  missionLog(`Board diinisialisasi dengan ${seed.length} misi fixed.`);
  return {
    missions: seed,
    completedCount: 0,
    failedCount: 0,
    lastResolvedAt: 0,
    lastRefillAt: now,
  };
}

export function findMission(board: MissionBoardState, id: string): Mission | undefined {
  return board.missions.find((m) => m.id === id);
}

/** Misi yang bisa diambil pemain (status available & siap tampil). */
export function availableMissions(board: MissionBoardState): Mission[] {
  return board.missions.filter((m) => m.status === 'available' && m.readiness !== 'generating');
}

/**
 * Misi tersedia yang lolos prasyarat quest (Tier A). Dipakai UI papan misi.
 * Misi tanpa `requires` selalu lolos; `hidden: true` menyembunyikan total.
 */
export function offeredMissions(board: MissionBoardState, ctx: QuestContext): Mission[] {
  return availableMissions(board).filter(
    (m) => !m.requires?.hidden && meetsRequirements(m.requires, ctx)
  );
}

/** Misi yang terkunci prasyarat (untuk ditampilkan sebagai "belum terbuka"). */
export function lockedMissions(board: MissionBoardState, ctx: QuestContext): Mission[] {
  return availableMissions(board).filter(
    (m) => !m.requires?.hidden && m.requires && !meetsRequirements(m.requires, ctx)
  );
}

export function activeMissions(board: MissionBoardState): Mission[] {
  return board.missions.filter((m) => m.status === 'active');
}

/** Template fixed berikutnya untuk refill: belum ada di board & paling lama tidak ditawarkan. */
export function nextFixedTemplate(board: MissionBoardState): MissionTemplate | null {
  const onBoard = new Set(board.missions.filter((m) => m.source === 'fixed').map((m) => m.id));
  const candidates = FIXED_MISSIONS.filter((t) => !onBoard.has(t.id));
  if (candidates.length === 0) return null;
  // Rotasi adil: pilih difficulty terendah dulu lalu urutan stabil (index kecil dulu).
  return [...candidates].sort((a, b) => a.difficulty - b.difficulty)[0];
}

// ---------------------------------------------------------------------------
// TIER A — INJEKSI MISI KAMPANYE
// ---------------------------------------------------------------------------
const CAMPAIGN_TERMINAL_FLAGS = [FLAGS.campaignCompleted];

/**
 * Misi kampanye berikutnya yang sudah terbuka tapi belum ada di papan.
 * Dipanggil tiap tick board; hasilnya disuntikkan seperti refill biasa.
 * Misi kampanye yang sudah completed/failed tidak dimasukkan lagi.
 */
export function nextCampaignMission(
  board: MissionBoardState,
  ctx: QuestContext
): MissionTemplate | null {
  if (CAMPAIGN_TERMINAL_FLAGS.some((f) => isFlagSet(ctx.flags, f))) return null;
  const everSeen = new Set(board.missions.map((m) => m.id));
  for (const tpl of CAMPAIGN_MISSIONS) {
    if (everSeen.has(tpl.id)) continue;
    if (!meetsRequirements(tpl.requires, ctx)) continue;
    return tpl;
  }
  return null;
}

/**
 * Suntikkan misi kampanye yang terbuka ke papan (tanpa memotong kuota pool-5
 * misi umum — misi kampanye selalu ditampilkan, papan boleh melebihi kapasitas
 * sebanyak jumlah misi kampanye yang menunggu).
 */
export function injectCampaignMissions(
  board: MissionBoardState,
  ctx: QuestContext,
  now: number,
  sol: number
): { board: MissionBoardState; added: Mission[] } {
  const added: Mission[] = [];
  let cursor = board;
  for (let guard = 0; guard < CAMPAIGN_MISSIONS.length; guard++) {
    const tpl = nextCampaignMission(cursor, ctx);
    if (!tpl) break;
    const mission = missionFromTemplate(tpl, now, sol);
    cursor = { ...cursor, missions: [...cursor.missions, mission] };
    added.push(mission);
    questLog(`Misi kampanye terbuka: "${mission.titleEn}" (${mission.id}).`);
  }
  return { board: cursor, added };
}

export interface RefillTickInput {
  board: MissionBoardState;
  now: number;
  sol: number;
  /** Konteks quest — misi yang prasyaratnya belum terpenuhi tidak di-refill. */
  questCtx?: QuestContext;
}

export interface RefillTickResult {
  board: MissionBoardState;
  added?: Mission;
  expired: Mission[];
}

/**
 * Periodic board tick: expirasi per sol + refill pool-5.
 * Refill hanya jalan bila ada misi yang resolved sejak refill terakhir DAN
 * pool tersedia < CAPACITY. Pool penuh tanpa resolution → tidak nambah (aturan inti).
 */
export function tickMissionBoard(input: RefillTickInput): RefillTickResult {
  const { now, sol } = input;
  let missions = input.board.missions.map((m) => ({ ...m }));
  const expired: Mission[] = [];

  // 1. Expiry per sol (hanya misi available; misi active tidak expired).
  missions = missions.map((m) => {
    if (m.status === 'available' && m.deadlineSol !== undefined && sol > m.deadlineSol) {
      const next = { ...m, status: 'expired' as MissionStatus };
      expired.push(next);
      missionLog(`Misi kedaluwarsa: "${m.titleId}" (Sol batas ${m.deadlineSol}).`);
      return next;
    }
    return m;
  });

  const completed = expired.length;
  let board: MissionBoardState = {
    ...input.board,
    missions,
    failedCount: input.board.failedCount + completed,
    lastResolvedAt: completed > 0 ? now : input.board.lastResolvedAt,
  };

  // 2. Refill pool-5 (ada resolution + lewat cooldown + di bawah kapasitas).
  const available = availableMissions(board).length;
  const cooldownPassed = now - board.lastRefillAt >= MISSION_REFILL_COOLDOWN_MS;
  const resolvedSinceRefill = board.lastResolvedAt > board.lastRefillAt;
  let added: Mission | undefined;
  if (available < MISSION_BOARD_CAPACITY && resolvedSinceRefill && cooldownPassed) {
    // Refill hanya boleh mengambil template yang prasyaratnya sudah terbuka.
    const ctx = input.questCtx ?? EMPTY_QUEST_CONTEXT;
    const onBoard = new Set(board.missions.filter((m) => m.source === 'fixed').map((m) => m.id));
    const tpl =
      FIXED_MISSIONS.filter((t) => !onBoard.has(t.id) && meetsRequirements(t.requires, ctx)).sort(
        (a, b) => a.difficulty - b.difficulty
      )[0] ?? null;
    if (tpl) {
      added = missionFromTemplate(tpl, now, sol);
      board = {
        ...board,
        missions: [...board.missions, added],
        lastRefillAt: now,
      };
      missionLog(`Refill: misi baru "${added.titleId}" masuk papan (${available + 1}/${MISSION_BOARD_CAPACITY}).`);
    }
  }

  // Early-return dengan objek yang sama bila tidak ada perubahan (hindari re-render per frame).
  if (!added && expired.length === 0) {
    return { board: input.board, expired };
  }

  return { board, added, expired };
}

// ---------------------------------------------------------------------------
// ACCEPT / RESOLVE
// ---------------------------------------------------------------------------
export interface AcceptResult {
  ok: boolean;
  reason?: 'not_found' | 'not_available' | 'squad_full' | 'insufficient_credits' | 'generating';
  board: MissionBoardState;
  insurance: number;
}

export function acceptMission(
  board: MissionBoardState,
  id: string,
  sol: number,
  commanderCredits: number
): AcceptResult {
  const m = findMission(board, id);
  if (!m || m.status !== 'available') {
    return { ok: false, reason: m?.readiness === 'generating' ? 'generating' : 'not_available', board, insurance: 0 };
  }
  if (activeMissions(board).length >= MAX_ACTIVE_MISSIONS) {
    return { ok: false, reason: 'squad_full', board, insurance: 0 };
  }
  const insurance = computeInsurance(m.rewards.credits);
  if (commanderCredits < insurance) {
    return { ok: false, reason: 'insufficient_credits', board, insurance };
  }

  const missions = board.missions.map((x) =>
    x.id === id
      ? { ...x, status: 'active' as MissionStatus, acceptedAtSol: sol, insurancePaid: insurance }
      : x
  );
  missionLog(
    `Misi diterima "${m.titleId}" — asuransi ${insurance} CR (reward ${m.rewards.credits} CR).`
  );
  return { ok: true, board: { ...board, missions }, insurance };
}

export interface ResolveResult {
  board: MissionBoardState;
  mission: Mission;
}

function resolveMission(
  board: MissionBoardState,
  id: string,
  status: MissionStatus,
  now: number
): ResolveResult | null {
  const m = findMission(board, id);
  if (!m || m.status !== 'active') return null;
  const resolved: Mission = { ...m, status, spawnedEnemyUids: [] };
  const missions = board.missions.map((x) => (x.id === id ? resolved : x));
  return {
    board: {
      ...board,
      missions,
      completedCount: board.completedCount + (status === 'completed' ? 1 : 0),
      failedCount: board.failedCount + (status === 'failed' || status === 'expired' || status === 'cancelled' ? 1 : 0),
      lastResolvedAt: now,
    },
    mission: resolved,
  };
}

export function completeMission(board: MissionBoardState, id: string, now: number): ResolveResult | null {
  return resolveMission(board, id, 'completed', now);
}

export function failMission(board: MissionBoardState, id: string, now: number): ResolveResult | null {
  return resolveMission(board, id, 'failed', now);
}

export function cancelMission(board: MissionBoardState, id: string, now: number): ResolveResult | null {
  return resolveMission(board, id, 'cancelled', now);
}

// ---------------------------------------------------------------------------
// OBJECTIVE PROGRESS
// ---------------------------------------------------------------------------
export function objectiveTarget(m: Mission, idx: number): number {
  return m.objectives[idx]?.targetCount ?? 1;
}

export function isMissionComplete(m: Mission): boolean {
  return m.progress.every((p, i) => p >= objectiveTarget(m, i));
}

export function collectShortfall(m: Mission, squad: SquadMemberState[]): number {
  const idx = m.objectives.findIndex((o) => o.kind === 'collect_item');
  if (idx < 0) return 0;
  const obj = m.objectives[idx];
  const owned = squad.reduce(
    (sum, member) =>
      sum + (member.inventory.find((s) => s.itemId === obj.targetObjectId)?.qty ?? 0),
    0
  );
  return Math.max(0, objectiveTarget(m, idx) - owned);
}

/**
 * Update progress misi ketika musuh tumbang. Match berdasarkan uid yang
 * di-spawn khusus misi ini, atau fallback model (targetObjectId).
 * Mengembalikan board baru bila ada progres; null bila tidak relevan.
 */
export function missionEnemyDown(
  board: MissionBoardState,
  missionId: string,
  defeatedUids: string[],
  defeatedObjectIds: string[]
): MissionBoardState | null {
  const m = findMission(board, missionId);
  if (!m || m.status !== 'active') return null;

  let changed = false;
  const progress = [...m.progress];
  m.objectives.forEach((obj, i) => {
    if (obj.kind !== 'defeat_boss' && obj.kind !== 'defeat_pack') return;
    const target = objectiveTarget(m, i);
    if (progress[i] >= target) return;
    const byUid = m.spawnedEnemyUids.filter((uid) => defeatedUids.includes(uid)).length;
    const byModel = defeatedObjectIds.includes(obj.targetObjectId ?? '') ? 1 : 0;
    const kills = Math.min(target - progress[i], byUid > 0 ? byUid : byModel);
    if (kills > 0) {
      progress[i] += kills;
      changed = true;
    }
  });

  if (!changed) return null;
  const missions = board.missions.map((x) => (x.id === missionId ? { ...x, progress } : x));
  return { ...board, missions };
}

export function missionZoneReached(board: MissionBoardState, missionId: string, idx: number, now: number): MissionBoardState | null {
  const m = findMission(board, missionId);
  if (!m || m.status !== 'active') return null;
  if (m.progress[idx] > 0) return null;
  const progress = [...m.progress];
  progress[idx] = objectiveTarget(m, idx);
  const missions = board.missions.map((x) => (x.id === missionId ? { ...x, progress } : x));
  void now;
  return { ...board, missions };
}

// ---------------------------------------------------------------------------
// BANK VAULT (deposit aset sebelum misi — aman 100% dari penalty kekalahan)
// ---------------------------------------------------------------------------
export interface BankState {
  vault: InventorySlot[];
}

export const BANK_VAULT_CAPACITY = 24;

export function createInitialBank(): BankState {
  return { vault: [] };
}

export function vaultAdd(vault: InventorySlot[], itemId: string, qty = 1): InventorySlot[] {
  const existing = vault.find((s) => s.itemId === itemId);
  if (existing) {
    return vault.map((s) => (s.itemId === itemId ? { ...s, qty: s.qty + qty } : s));
  }
  return [...vault, { itemId, qty }];
}

export function vaultRemove(vault: InventorySlot[], itemId: string, qty = 1): InventorySlot[] {
  return vault
    .map((s) => (s.itemId === itemId ? { ...s, qty: s.qty - qty } : s))
    .filter((s) => s.qty > 0);
}

// ---------------------------------------------------------------------------
// DEFEAT PENALTY — "senjata kembali, consumables hilang setengah"
// ---------------------------------------------------------------------------
export interface DefeatPenaltyResult {
  squad: SquadMemberState[];
  lostItems: { itemId: string; qty: number }[];
}

/**
 * Regu tumbang di misi:
 *  · Senjata (category weapon, termasuk yang equipped) → selalu aman.
 *  · Item habis pakai non-equipped     → hilang setengah per tumpukan.
 * Banked items tidak tersentuh (tidak ada di squad inventory).
 */
export function applyMissionDefeatPenalty(squad: SquadMemberState[]): DefeatPenaltyResult {
  const lostItems: { itemId: string; qty: number }[] = [];
  const nextSquad = squad.map((m) => {
    const inventory = m.inventory.map((slot) => {
      const def = slot.itemId;
      const isWeapon =
        def.startsWith('wpn_') || def === 'wpn_fists';
      if (isWeapon || slot.qty <= 0) return slot;
      const lost = Math.floor(slot.qty / 2);
      if (lost <= 0) return slot;
      const prevLost = lostItems.find((l) => l.itemId === slot.itemId);
      if (prevLost) prevLost.qty += lost;
      else lostItems.push({ itemId: slot.itemId, qty: lost });
      return { ...slot, qty: slot.qty - lost };
    });
    return { ...m, inventory: inventory.filter((s) => s.qty > 0) };
  });
  return { squad: nextSquad, lostItems };
}
