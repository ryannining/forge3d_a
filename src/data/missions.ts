// =========================================================================
// FIXED MISSION DATA & ZONES (authored content — user-editable)
// AI-generated missions (source 'ai') are added later by missionAssetQueue;
// this file only holds hand-authored templates used by the mission board.
// =========================================================================
import { MissionKind, MissionRequirements, MissionRewards } from '../engine/missionSystem';
import { FLAGS } from '../engine/questFlags';

// ---------------------------------------------------------------------------
// ZONES — world coordinates for mission objectives / enemy spawns.
// Landmarks: Colony (11,11) · Comms Relay (~78,11) · East Mine entry (142,11) ·
//            South Mine entry (11,146) — all surface-friendly coords below.
// ---------------------------------------------------------------------------
export interface MissionZone {
  labelId: string;
  labelEn: string;
  x: number;
  z: number;
  radius: number;
}

export const MISSION_ZONES: Record<string, MissionZone> = {
  colony_outskirt: { labelId: 'Tapal Koloni Primus', labelEn: 'Primus Outskirts', x: 26, z: 20, radius: 6 },
  relay_dunes: { labelId: 'Bukit Pos Relay', labelEn: 'Relay Dunes', x: 72, z: 18, radius: 7 },
  east_wastes: { labelId: 'Gurun Timur Jauh', labelEn: 'Far East Wastes', x: 112, z: 26, radius: 8 },
  south_road: { labelId: 'Jalan Selatan', labelEn: 'South Road', x: 18, z: 76, radius: 7 },
  south_wastes: { labelId: 'Gurun Selatan Jauh', labelEn: 'Far South Wastes', x: 38, z: 112, radius: 8 },
};

// ---------------------------------------------------------------------------
// FIXED MISSION TEMPLATES (authored) — rotation pool for the mission board.
// Rewards use built-in items (wpn_/itm_); enemy ids use OBJECT_DATABASE models.
// insurance = 50 + 5% reward credits (see missionSystem.computeInsurance).
// ---------------------------------------------------------------------------
export interface MissionTemplate {
  id: string;
  kind: MissionKind;
  titleId: string;
  titleEn: string;
  briefId: string;
  briefEn: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  /** id di MISSION_ZONES */
  zoneId: string;
  objectives: {
    kind: 'defeat_boss' | 'defeat_pack' | 'collect_item' | 'reach_zone';
    labelId: string;
    labelEn: string;
    /** model musuh untuk objective defeat (bipeds/fauna) */
    targetObjectId?: string;
    targetCount?: number;
  }[];
  rewards: MissionRewards;
  /** umur misi di papan (sol) sebelum expired */
  durationSol: number;
  /** Tier A — prasyarat munculnya misi (flag cerita / misi selesai / power). */
  requires?: MissionRequirements;
  /** Flag yang di-set saat misi diselesaikan (membuka tahap berikutnya). */
  grantsFlags?: string[];
  /** Misi kampanye: tidak boleh dibatalkan supaya rantai tidak putus. */
  uncancellable?: boolean;
}

export const FIXED_MISSIONS: MissionTemplate[] = [
  {
    id: 'fx_lizard_cull',
    kind: 'clear_camp',
    titleId: 'Buru Kadal Tapal Koloni',
    titleEn: 'Outskirts Lizard Cull',
    briefId:
      'Kadal Mars berkeliaran menyeret kristal dari gudang luar koloni. Kurangi jumlahnya agar pemulung aman bekerja.',
    briefEn:
      'Mars lizards keep dragging crystals away from the outer warehouses. Thin them out so salvagers can work safely.',
    difficulty: 1,
    zoneId: 'colony_outskirt',
    objectives: [
      {
        kind: 'defeat_pack',
        labelId: 'Buruh 3 kadal di tapal koloni',
        labelEn: 'Down 3 lizards on the outskirts',
        targetObjectId: 'fau_mars_lizard',
        targetCount: 3,
      },
    ],
    rewards: { credits: 120, items: [{ itemId: 'itm_mars_bread', qty: 2 }] },
    durationSol: 2,
  },
  {
    id: 'fx_relay_walk',
    kind: 'explore',
    titleId: 'Patroli Jalan Pos Relay',
    titleEn: 'Relay Road Patrol',
    briefId:
      'Jalur logistics ke Pos Relay mulai ditandai kembali. Cobosong jalurnya sampai patung relay supaya konvoi rover aman.',
    briefEn:
      'The logistics road to the Comms Relay needs re-verified. Walk the route to the relay mast so convoys stay safe.',
    difficulty: 1,
    zoneId: 'relay_dunes',
    objectives: [
      { kind: 'reach_zone', labelId: 'Capai Bukit Pos Relay', labelEn: 'Reach the Relay Dunes' },
    ],
    rewards: { credits: 110, items: [{ itemId: 'itm_power_cell', qty: 1 }] },
    durationSol: 2,
  },
  {
    id: 'fx_wolf_dunes',
    kind: 'clear_camp',
    titleId: 'Reducu Serigalah Bukit Relay',
    titleEn: 'Relay Dune Wolf Reduction',
    briefId:
      'Serigala Mars memangsa teknisi jaga malam di bukit relay. Turunkan paketnya sebelum shift berikutnya.',
    briefEn:
      'Mars wolves are preying on night-shift technicians around the relay dunes. Reduce the pack before the next shift.',
    difficulty: 2,
    zoneId: 'relay_dunes',
    objectives: [
      {
        kind: 'defeat_pack',
        labelId: 'Buruh 3 serigala Mars',
        labelEn: 'Down 3 Mars wolves',
        targetObjectId: 'fau_mars_wolf',
        targetCount: 3,
      },
    ],
    rewards: { credits: 210, items: [{ itemId: 'itm_medicine', qty: 1 }] },
    durationSol: 2,
  },
  {
    id: 'fx_south_beacon',
    kind: 'explore',
    titleId: 'Pasang Suar Jalan Selatan',
    titleEn: 'South Road Beacon Check',
    briefId:
      'Suar jalan selatan dilaporkan mati. Tiba di pertigaan selatan untuk verifikasi visual sebelum tim perbaikan dikirim.',
    briefEn:
      'A south road beacon reportedly died. Reach the south fork for a visual check before sending the repair crew.',
    difficulty: 2,
    zoneId: 'south_road',
    objectives: [{ kind: 'reach_zone', labelId: 'Capai Jalan Selatan', labelEn: 'Reach the South Road' }],
    rewards: { credits: 170, items: [{ itemId: 'itm_stim_pack', qty: 1 }] },
    durationSol: 2,
  },
  {
    id: 'fx_medicine_run',
    kind: 'deliver',
    titleId: 'Kiriman Obat Klinik Relay',
    titleEn: 'Relay Clinic Medicine Run',
    briefId:
      'Klinik kecil di arah relay kehabisan obat. Siapkan 2 Obat Medis Lapangan dan serahkan di papan ini untuk dikirim konvoi berikutnya.',
    briefEn:
      'A small clinic toward the relay is out of medicine. Prepare 2 Field Medicine Kits and hand them in here for the next convoy.',
    difficulty: 2,
    zoneId: 'relay_dunes',
    objectives: [
      {
        kind: 'collect_item',
        labelId: 'Kumpulkan 2 Obat Medis Lapangan',
        labelEn: 'Gather 2 Field Medicine Kits',
        targetObjectId: 'itm_medicine',
        targetCount: 2,
      },
    ],
    rewards: { credits: 190, items: [{ itemId: 'wpn_frag_grenade', qty: 1 }] },
    durationSol: 3,
  },
  {
    id: 'fx_rogue_exo',
    kind: 'hunt_boss',
    titleId: 'Exo Renegade Gurun Timur',
    titleEn: 'East Wastes Rogue Exo',
    briefId:
      'Setelan exo tambang laporannya hilang dan kini menembak siapa pun yang mendekat. Nonaktifkan pilotnya di gurun timur.',
    briefEn:
      'A mining exo rig went dark and now shoots at anyone close. Take out its pilot in the eastern wastes.',
    difficulty: 3,
    zoneId: 'east_wastes',
    objectives: [
      {
        kind: 'defeat_boss',
        labelId: 'Nonaktifkan Exo Renegade',
        labelEn: 'Neutralize the Rogue Exo',
        targetObjectId: 'chr_exo_heavy',
        targetCount: 1,
      },
    ],
    rewards: {
      credits: 340,
      items: [
        { itemId: 'wpn_plasma_rifle', qty: 1 },
        { itemId: 'itm_stim_pack', qty: 1 },
      ],
    },
    durationSol: 3,
  },
  {
    id: 'fx_neon_saboteur',
    kind: 'hunt_boss',
    titleId: 'Sabotir Neon Selatan',
    titleEn: 'Southern Neon Saboteur',
    briefId:
      'Penyelidik berlampu neon memutus kabel suara jalan selatan berulang kali. Cari dia di gurun selatan dan akhiri aksinya.',
    briefEn:
      'A neon-lit prospector keeps cutting south-road beacons. Find them in the southern wastes and end the sabotage.',
    difficulty: 3,
    zoneId: 'south_wastes',
    objectives: [
      {
        kind: 'defeat_boss',
        labelId: 'Tumbangkan Sabotir Neon',
        labelEn: 'Bring down the Neon Saboteur',
        targetObjectId: 'chr_cave_neon',
        targetCount: 1,
      },
    ],
    rewards: {
      credits: 360,
      items: [
        { itemId: 'wpn_electric_sword', qty: 1 },
        { itemId: 'itm_medicine', qty: 1 },
      ],
    },
    durationSol: 3,
  },
  {
    id: 'fx_scout_recon',
    kind: 'clear_camp',
    titleId: 'Pengintai Biadab Gurun',
    titleEn: 'Wastes Rogue Scouts',
    briefId:
      'Kelompok pengintai bersenjata laser memungut biaya lewat di jalan timur. Rapatkan kekuatan dan bongkar kemah mereka.',
    briefEn:
      'An armed scout crew is shaking down travelers on the east road. Gear up and break up their camp.',
    difficulty: 3,
    zoneId: 'east_wastes',
    objectives: [
      {
        kind: 'defeat_pack',
        labelId: 'Buruh 3 Pengintai Gurun',
        labelEn: 'Down 3 Desert Scouts',
        targetObjectId: 'chr_desert_scout',
        targetCount: 3,
      },
    ],
    rewards: {
      credits: 300,
      items: [{ itemId: 'wpn_laser_pistol', qty: 1 }],
    },
    durationSol: 3,
  },
];

// ---------------------------------------------------------------------------
// MISI KAMPANYE (Tier A) — rantai utama "Jejak Proscenium".
// Alur: periksa relay → bersihkan lembah → rebut log → lapor → kubah.
// Tiap misi men-set flag yang membuka tahap berikutnya (grantsFlags).
// `campaignStep` menjaga urutan; disuntikkan ke papan saat prasyarat terpenuhi.
// ---------------------------------------------------------------------------
export const CAMPAIGN_MISSIONS: MissionTemplate[] = [
  {
    id: 'qj_01_relay',
    kind: 'explore',
    titleId: 'Jejak Proscenium I — Periksa Relay',
    titleEn: 'Proscenium Trail I — Inspect the Relay',
    briefId:
      'Pos Relay senyap sejak ledakan bor. Berjalan ke Bukit Pos Relay dan pastikan pemancarnya masih hidup.',
    briefEn:
      'The Relay Post has been silent since the bore blast. Walk to Relay Dunes and confirm the transmitter still lives.',
    difficulty: 1,
    zoneId: 'relay_dunes',
    objectives: [
      {
        kind: 'reach_zone',
        labelId: 'Capai Pos Relay dan periksa pemancar',
        labelEn: 'Reach the Relay Post and inspect the transmitter',
      },
    ],
    rewards: { credits: 90, items: [{ itemId: 'itm_power_cell', qty: 2 }] },
    durationSol: 6,
    // Rantai kampanye dimulai hanya setelah pemain bicara dengan Pengawas (Tier B).
    requires: { flags: [FLAGS.mainStarted] },
    grantsFlags: [FLAGS.relayInspected],
    uncancellable: true,
  },
  {
    id: 'qj_02_ridge',
    kind: 'clear_camp',
    titleId: 'Jejak Proscenium II — Bersihkan Punggung Bukit',
    titleEn: 'Proscenium Trail II — Clear the Ridge',
    briefId:
      'Sinyal relay menunjuk ke punggung bukit yang dijaga perayap silika. Buka jalur menuju terowongan lama.',
    briefEn:
      'The relay signal points to a ridge held by silica stalkers. Clear the path to the old tunnels.',
    difficulty: 2,
    zoneId: 'east_wastes',
    objectives: [
      {
        kind: 'defeat_pack',
        labelId: 'Tumbangkan 3 perayap penjaga punggung bukit',
        labelEn: 'Bring down 3 ridge guardian stalkers',
        targetObjectId: 'fau_mars_lizard',
        targetCount: 3,
      },
    ],
    rewards: { credits: 180, items: [{ itemId: 'itm_medicine', qty: 2 }] },
    durationSol: 5,
    requires: { flags: [FLAGS.relayInspected] },
    grantsFlags: [FLAGS.sector1Cleared],
    uncancellable: true,
  },
  {
    id: 'qj_03_log',
    kind: 'hunt_boss',
    titleId: 'Jejak Proscenium III — Rebut Log Bor',
    titleEn: 'Proscenium Trail III — Recover the Bore Log',
    briefId:
      'Mandor sindikat menyimpan log bor Proscenium. Kalahkan dia di jalan selatan sebelum log itu dijual.',
    briefEn:
      'A syndicate foreman holds the Proscenium bore log. Take him down on the south road before it is sold.',
    difficulty: 3,
    zoneId: 'south_road',
    objectives: [
      {
        kind: 'defeat_boss',
        labelId: 'Kalahkan Mandor Sindikat dan rebut log',
        labelEn: 'Defeat the Syndicate Foreman and seize the log',
        targetObjectId: 'chr_trooper_blue',
        targetCount: 1,
      },
    ],
    rewards: { credits: 280, items: [{ itemId: 'wpn_laser_pistol', qty: 1 }] },
    durationSol: 5,
    requires: { flags: [FLAGS.sector1Cleared] },
    grantsFlags: [FLAGS.logRecovered],
    uncancellable: true,
  },
  {
    id: 'qj_04_report',
    kind: 'explore',
    titleId: 'Jejak Proscenium IV — Lapor ke Koloni',
    titleEn: 'Proscenium Trail IV — Report to the Colony',
    briefId:
      'Bawa temuan log ke tapal koloni dan serahkan ke pos pengawas sebelum sindikat menutup jejak.',
    briefEn:
      'Carry the log findings back to the colony outskirts and hand them to the watch post.',
    difficulty: 1,
    zoneId: 'colony_outskirt',
    objectives: [
      {
        kind: 'reach_zone',
        labelId: 'Kembali ke tapal koloni dan serahkan temuan',
        labelEn: 'Return to the colony outskirts and hand over the findings',
      },
    ],
    rewards: { credits: 140, items: [{ itemId: 'itm_stim_pack', qty: 1 }] },
    durationSol: 6,
    requires: { flags: [FLAGS.logRecovered] },
    grantsFlags: [FLAGS.obsidianVaultRevealed],
    uncancellable: true,
  },
  {
    id: 'qj_05_vault',
    kind: 'hunt_boss',
    titleId: 'Jejak Proscenium V — Penjaga Kubah Obsidian',
    titleEn: 'Proscenium Trail V — Warden of the Obsidian Vault',
    briefId:
      'Log menunjuk ke Kubah Obsidian di bawah gurun selatan. Penjaganya masih bangun — dan masih menjaga pintu.',
    briefEn:
      'The log points to the Obsidian Vault beneath the southern wastes. Its warden still stands — and still guards the door.',
    difficulty: 5,
    zoneId: 'south_wastes',
    objectives: [
      {
        kind: 'defeat_boss',
        labelId: 'Tumbangkan Penjaga Kubah Obsidian',
        labelEn: 'Bring down the Obsidian Vault Warden',
        targetObjectId: 'chr_exo_heavy',
        targetCount: 1,
      },
    ],
    rewards: {
      credits: 700,
      items: [
        { itemId: 'wpn_plasma_rifle', qty: 1 },
        { itemId: 'itm_medicine', qty: 3 },
      ],
    },
    durationSol: 8,
    requires: { flags: [FLAGS.obsidianVaultRevealed], minPower: 34 },
    grantsFlags: [FLAGS.obsidianVaultCleared, FLAGS.campaignCompleted],
    uncancellable: true,
  },
];

// =========================================================================
// DAFTAR ASET (DIISI USER NANTI)
// ---------------------------------------------------------------------------
// 1) Misi fixed tambahan      → tambah entri di FIXED_MISSIONS di atas.
// 2) Model musuh fixed        → gunakan id OBJECT_DATABASE (chr_/fau_) atau tmp_ hasil AI.
// 3) Item hadiah fixed        → wpn_ / itm_ bawaan (lihat battleSystem.WEAPON_LIST / CONSUMABLE_LIST).
// 4) Konsep prompt boss AI    → isi AI_BOSS_CONCEPTS di bawah (dipakai generator aset fase 4).
// 5) Zona baru                → tambah di MISSION_ZONES.
// =========================================================================
export const AI_BOSS_CONCEPTS: { difficulty: number; promptId: string; promptEn: string }[] = [
  { difficulty: 2, promptId: 'Kumbang sarang raksasa dengan punggung kristal berpendar', promptEn: 'Giant nest beetle with glowing crystal back pods' },
  { difficulty: 3, promptId: 'Exo penjaga tambang berkarat dengan mata laser merah', promptEn: 'Rusted mine-guard exoskeleton with red laser eyes' },
  { difficulty: 4, promptId: 'Buah pasir mars bermoncong panjang berlapis lempar baja', promptEn: 'Long-snouted Mars sand beast plated in thrown steel' },
];
