// =========================================================================
// CUTSCENE SCRIPTS (authored) — tulis cerita di sini, tanpa menyentuh engine.
// Tiap langkah: chapter | line | wait | fade | camera | spawn | move |
//               despawn | dialogue | flag | end
// ms = durasi tampil (opsional). Tanpa ms → durasi bawaan.
// =========================================================================
import { CutsceneScript } from '../engine/cutsceneSystem';
import { FLAGS } from '../engine/questFlags';

// ---------------------------------------------------------------------------
// INTRO: "Kedatangan" — diputar sekali di permainan baru.
// Alur: kartu judul → narasi → pesawat mendarat & debu → kamera turun ke
// landasan → pemain turun sendirian → Pengawas berlari mendekat → briefing.
// ---------------------------------------------------------------------------
export const CS_ARRIVAL: CutsceneScript = {
  id: 'cs_arrival',
  steps: [
    { kind: 'fade', to: 1, ms: 1 },

    // --- Kartu pembuka (gambar + judul) ---
    {
      kind: 'chapter',
      titleId: 'RED SHAFT: PRIMUS',
      titleEn: 'RED SHAFT: PRIMUS',
      subtitleId: 'Sol 1 — Kedatangan',
      subtitleEn: 'Sol 1 — Arrival',
      image: '/cutscenes/arrival.jpg',
      ms: 4200,
    },

    // --- Narasi pembuka ---
    {
      kind: 'line',
      textId:
        'Kontrak kerjamu datang lewat surat, bukan pilihan. Tiga tahun di Koloni Primus, upah sebesar utang yang kau tinggalkan di Bumi.',
      textEn:
        'Your contract came by letter, not by choice. Three years at Primus Colony, paid enough to cover the debt you left on Earth.',
      ms: 5200,
    },
    {
      kind: 'line',
      textId:
        'Kapsul turun terlalu cepat. Retro-roket menyala, membakar lapisan debu merah yang sudah menunggu seratus tahun.',
      textEn:
        'The capsule came down too fast. Retro-rockets flared, scorching a red dust layer that had waited a hundred years.',
      ms: 4600,
    },

    // --- Pendaratan: kamera ke landasan, debu, pemain turun sendirian ---
    { kind: 'fade', to: 0, ms: 700 },
    { kind: 'camera', x: 11, z: 11, zoom: 1.45, ms: 1600 },
    { kind: 'wait', ms: 500 },
    {
      kind: 'line',
      textId:
        'Debu mengendap. Tidak ada upacara penyambutan, tidak ada siapa pun di landasan — hanya kamu dan setelan EVA yang kebesaran.',
      textEn:
        'The dust settled. No welcome ceremony, no one on the pad — just you and an EVA suit two sizes too big.',
      ms: 5000,
    },
    { kind: 'cameraRelease' },

    // --- NPC penerima berlari mendekat ---
    { kind: 'spawn', id: 'cs_greeter', objectId: 'chr_worker_vest', x: 7.2, z: 8.4, rotY: 0.9 },
    {
      kind: 'line',
      speakerId: 'Petugas Penerima',
      speakerEn: 'Intake Officer',
      textId: 'Hei! Kau yang dari kapsul terakhir, kan? Aku sudah dua jam menunggu di debu ini.',
      textEn: "Hey! You're the one from the last capsule, right? I've been waiting in this dust for two hours.",
      ms: 3800,
    },
    { kind: 'move', id: 'cs_greeter', x: 10.2, z: 10.2, speed: 2.2 },
    {
      kind: 'line',
      speakerId: 'Petugas Penerima',
      speakerEn: 'Intake Officer',
      textId:
        'Dengar baik-baik: di koloni ini tidak ada yang gratis. Ambil kontrak di papan misi, lalu cari Pengawas di dekat hub.',
      textEn:
        'Listen closely: nothing here is free. Take a contract from the mission board, then find the Supervisor near the hub.',
      ms: 4600,
    },
    { kind: 'despawn', id: 'cs_greeter' },

    // --- Briefing langsung dari Pengawas (dialog bercabang) ---
    { kind: 'flag', flag: FLAGS.introSeen },
    { kind: 'dialogue', treeId: 'dlg_supervisor_intro' },
    { kind: 'end' },
  ],
};

export const CUTSCENES: Record<string, CutsceneScript> = {
  [CS_ARRIVAL.id]: CS_ARRIVAL,
};

export function getCutscene(id: string): CutsceneScript | undefined {
  return CUTSCENES[id];
}
