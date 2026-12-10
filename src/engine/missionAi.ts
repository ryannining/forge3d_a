// =========================================================================
// AI BOSS MISSION GENERATOR (client-side pipeline)
// 1. /api/mission/generate-brief  -> teks misi + konsep boss (cepat, ±2-5s)
// 2. /api/gemini/generate-poly-object -> model boss low-poly sementara (±1 menit)
//    Blueprint tervalidasi server-side, lalu didaftarkan ke registry custom
//    dengan prefix `tmp_boss_` (otomatis masuk OBJECT_DATABASE).
// Fallback wajib: kalau model gagal, boss memakai model bawaan supaya misi
// tetap bisa dimainkan. Semua progres dicetak ke console dengan [MissionGen].
// =========================================================================
import { loadAiSettings } from './aiSettings';
import { CustomVoxelBlueprint, registerCustomBlueprint } from './customVoxelRegistry';
import { Mission, missionGenLog } from './missionSystem';
import { OBJECT_DATABASE } from './voxelObjectCatalog';
import { MISSION_ZONES } from '../data/missions';

export function isAiConfigured(): boolean {
  return true;
}

interface BossBrief {
  titleId: string;
  titleEn: string;
  briefId: string;
  briefEn: string;
  bossNameId: string;
  bossNameEn: string;
  bossPromptId: string;
  bossPromptEn: string;
  bossRigKind: string;
  difficulty: number;
  credits: number;
  itemIds: string[];
}

export async function generateAiBossMission(opts: {
  sol: number;
  difficultyHint: number;
  onStatus: (status: string) => void;
}): Promise<Mission> {
  const ai = loadAiSettings();
  missionGenLog(`Generate misi boss AI dimulai (difficulty target ${opts.difficultyHint}).`);

  // --- 1. Brief (teks) ---
  opts.onStatus('Menyusun brief misi (AI)...');
  const briefRes = await fetch('/api/mission/generate-brief', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ai, difficultyHint: opts.difficultyHint }),
  });
  const briefData = (await briefRes.json()) as { brief?: BossBrief; error?: string };
  if (!briefRes.ok || !briefData.brief) {
    throw new Error(briefData.error || `Brief gagal (HTTP ${briefRes.status})`);
  }
  const brief = briefData.brief;
  missionGenLog(`Brief OK — "${brief.titleEn}" (diff ${brief.difficulty}, ${brief.credits} CR).`);

  // --- 2. Model boss sementara (lambat, ±1 menit) ---
  const missionId = `ai_${Date.now().toString(36)}`;
  const bossId = `tmp_boss_${missionId}`;
  opts.onStatus(`Membentuk model boss "${brief.bossNameId}" (±1 menit)...`);
  let objectId =
    OBJECT_DATABASE.find((o) => o.category === 'character' || o.category === 'fauna')?.id || '';
  let modelOk = false;
  try {
    const modelRes = await fetch('/api/gemini/generate-poly-object', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: `${brief.bossPromptEn}. Menacing boss silhouette, oversized proportions, subtle glowing accents. Solo creature, grounded at Y=0.`,
        category: brief.bossRigKind === 'biped' ? 'character' : 'fauna',
        rigKind: brief.bossRigKind,
        ai,
      }),
    });
    const modelData = (await modelRes.json()) as { blueprint?: CustomVoxelBlueprint; error?: string };
    if (!modelRes.ok || !modelData.blueprint) {
      throw new Error(modelData.error || `Model gagal (HTTP ${modelRes.status})`);
    }
    const bp: CustomVoxelBlueprint = { ...modelData.blueprint, id: bossId };
    registerCustomBlueprint(bp);
    objectId = bossId;
    modelOk = true;
    missionGenLog(`Model boss OK — "${bossId}" terdaftar ke OBJECT_DATABASE.`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!objectId) {
      throw new Error(`Model boss GAGAL (${msg}) dan belum ada karakter/fauna proyek di database.`);
    }
    missionGenLog(`Model boss GAGAL (${msg}) — fallback ke aset proyek ${objectId}.`);
  }

  // --- 3. Rakit misi ---
  const zoneKeys = Object.keys(MISSION_ZONES);
  const zoneId = zoneKeys[Math.floor(Math.random() * zoneKeys.length)];
  const zone = MISSION_ZONES[zoneId];
  const mission: Mission = {
    id: missionId,
    source: 'ai',
    kind: 'hunt_boss',
    titleId: brief.titleId,
    titleEn: brief.titleEn,
    briefId: brief.briefId,
    briefEn: brief.briefEn,
    difficulty: Math.max(1, Math.min(5, Math.round(brief.difficulty))),
    zoneId,
    objectives: [
      {
        kind: 'defeat_boss',
        labelId: `Tumbangkan ${brief.bossNameId}`,
        labelEn: `Bring down ${brief.bossNameEn}`,
        targetObjectId: objectId,
        targetCount: 1,
        zoneId,
        zoneCenter: { x: zone.x, z: zone.z },
        zoneRadius: zone.radius,
        customNameId: brief.bossNameId,
        customNameEn: brief.bossNameEn,
      },
    ],
    rewards: {
      credits: brief.credits,
      items: brief.itemIds.map((itemId) => ({ itemId, qty: 1 })),
    },
    status: 'available',
    createdAt: Date.now(),
    deadlineSol: opts.sol + 4,
    insurancePaid: 0,
    readiness: modelOk ? 'ready' : 'fallback',
    tempAssetIds: modelOk ? [bossId] : [],
    spawnedEnemyUids: [],
    progress: [0],
  };
  missionGenLog(
    `Misi boss terassemble: "${mission.titleEn}" (boss: ${objectId}${modelOk ? '' : ', fallback'}).`
  );
  return mission;
}
