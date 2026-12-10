// =========================================================================
// DIALOGUE DATA (Tier B) — authored NPC conversations.
// Node flow: start → pilihan → node lain → tutup (next: null).
// Syarat pilihan memakai flag cerita; efek bisa memberi misi & item.
// =========================================================================
import { DialogueTree } from '../engine/dialogueSystem';
import { FLAGS } from '../engine/questFlags';

// ---------------------------------------------------------------------------
// PENGAWAS PRIMUS — pemberi misi kampanye utama.
// Satu-satunya NPC yang memulai rantai "Jejak Proscenium".
// ---------------------------------------------------------------------------
export const DLG_SUPERVISOR: DialogueTree = {
  id: 'dlg_supervisor',
  startNode: 'root',
  nodes: {
    root: {
      id: 'root',
      speakerId: 'Pengawas Primus',
      speakerEn: 'Primus Supervisor',
      linesId: [
        'Kau pekerja baru, ya? Bagus. Aku punya masalah yang lebih besar dari upahmu.',
        'Pos Proscenium senyap tiga sol. Relay-nya mati, dan sindikat mulai berpesta di jalan selatan.',
      ],
      linesEn: [
        'You are the new hire, yeah? Good. I have a problem bigger than your wages.',
        'Proscenium Post has been silent for three sols. Its relay is dead, and the syndicate is already drinking on the south road.',
      ],
      onEnter: [{ setFlag: { key: FLAGS.metSupervisor } }],
      choices: [
        {
          textId: 'Apa yang harus kulakukan?',
          textEn: 'What do you need me to do?',
          next: 'brief',
        },
        {
          textId: 'Kenapa kau tidak mengurusnya sendiri?',
          textEn: 'Why not handle it yourself?',
          next: 'pushback',
        },
        {
          textId: 'Jejak Proscenium sudah selesai.',
          textEn: 'The Proscenium trail is done.',
          requires: { flags: [FLAGS.obsidianVaultCleared] },
          next: 'ending',
        },
        {
          textId: 'Aku sedang sibuk. Nanti.',
          textEn: 'I am busy. Later.',
          next: null,
        },
      ],
    },

    pushback: {
      id: 'pushback',
      speakerId: 'Pengawas Primus',
      speakerEn: 'Primus Supervisor',
      linesId: [
        'Karena setiap kali aku mengirim penjaga, yang kembali cuma sepatu bot.',
        'Kau punya senjata dan kau punya nyali. Itu lebih dari cukup.',
      ],
      linesEn: [
        'Because every time I send a guard, all that comes back is a boot.',
        'You have a weapon and you have nerve. That is more than enough.',
      ],
      choices: [{ textId: 'Baik. Apa yang harus kulakukan?', textEn: 'Fine. What do you need?', next: 'brief' }],
    },

    brief: {
      id: 'brief',
      speakerId: 'Pengawas Primus',
      speakerEn: 'Primus Supervisor',
      linesId: [
        'Pergi ke Bukit Pos Relay. Periksa pemancarnya, lalu bawa apa pun yang masih bisa dibaca.',
        'Aku sudah menaruh misinya di papan. Jangan bikin aku menyesal.',
      ],
      linesEn: [
        'Go to Relay Dunes. Check the transmitter, then bring back anything still readable.',
        'I have put the mission on the board. Do not make me regret this.',
      ],
      choices: [
        {
          textId: 'Aku berangkat.',
          textEn: 'I am on it.',
          effects: [
            { setFlag: { key: FLAGS.mainStarted }, log: 'Rantai Jejak Proscenium dimulai.' },
            { giveMission: 'qj_01_relay' },
          ],
          next: null,
        },
      ],
    },

    // Tahap 4 — serahkan log yang direbut dari mandor sindikat.
    ending: {
      id: 'ending',
      speakerId: 'Pengawas Primus',
      speakerEn: 'Primus Supervisor',
      linesId: [
        'Kau membawa log itu. Aku sudah membaca separuhnya — dan aku tidak suka isinya.',
        'Kubah Obsidian. Di bawah gurun selatan. Itu yang mereka gali, bukan bijih.',
        'Ambil upahmu. Dan kalau penjaganya masih bangun... jangan biarkan dia bangun selamanya.',
      ],
      linesEn: [
        'You brought the log. I read half of it — and I do not like what it says.',
        'The Obsidian Vault. Under the southern wastes. That is what they were digging for, not ore.',
        'Take your pay. And if its warden is still awake... do not let it stay that way.',
      ],
      onEnter: [
        { giveItem: { itemId: 'itm_stim_pack', qty: 2 } },
        { log: 'Pengawas membuka akses Kubah Obsidian.' },
      ],
      choices: [{ textId: 'Aku akan mengakhirinya.', textEn: 'I will end it.', next: null }],
    },
  },
};

// ---------------------------------------------------------------------------
// PENGAWAS — BRIEFING INTRO (dipakai cutscene kedatangan, sekali di awal).
// ---------------------------------------------------------------------------
export const DLG_SUPERVISOR_INTRO: DialogueTree = {
  id: 'dlg_supervisor_intro',
  startNode: 'root',
  nodes: {
    root: {
      id: 'root',
      speakerId: 'Pengawas Primus',
      speakerEn: 'Primus Supervisor',
      linesId: [
        'Jadi kau yang turun dari kapsul itu. Aku sudah membaca berkasmu — pendek sekali.',
        'Dengar. Proscenium senyap tiga sol. Relay mati, sindikat berkeliaran, dan aku kehabisan orang.',
      ],
      linesEn: [
        'So you are the one that came down in that capsule. I read your file — it was short.',
        'Listen. Proscenium has been silent for three sols. Relay dead, syndicate roaming, and I am out of people.',
      ],
      onEnter: [{ setFlag: { key: FLAGS.metSupervisor } }],
      choices: [
        {
          textId: 'Apa yang harus kulakukan?',
          textEn: 'What should I do?',
          next: 'orders',
        },
        {
          textId: 'Aku baru mendarat. Beri aku waktu.',
          textEn: 'I just landed. Give me a minute.',
          next: 'patience',
        },
      ],
    },
    orders: {
      id: 'orders',
      speakerId: 'Pengawas Primus',
      speakerEn: 'Primus Supervisor',
      linesId: [
        'Pertama: ambil kontrak dari papan misi — kau butuh kredit untuk makan.',
        'Kedua: periksa Bukit Pos Relay. Kalau pemancarnya masih hidup, kita punya petunjuk.',
        'Kalau kau menemukan sesuatu yang tidak masuk akal, jangan tanya siapa-siapa. Datang ke aku.',
      ],
      linesEn: [
        'First: take a contract from the mission board — you need credits to eat.',
        'Second: check Relay Dunes. If its transmitter still lives, we have a lead.',
        'If you find something that makes no sense, do not ask anyone else. Come to me.',
      ],
      choices: [
        {
          textId: 'Baik. Aku mulai dari papan misi.',
          textEn: 'Understood. I will start at the mission board.',
          effects: [{ setFlag: { key: FLAGS.mainStarted }, log: 'Pengawas memberi arah: papan misi → Pos Relay.' }],
          next: null,
        },
      ],
    },
    patience: {
      id: 'patience',
      speakerId: 'Pengawas Primus',
      speakerEn: 'Primus Supervisor',
      linesId: [
        'Waktu tidak sabar, dan debu tidak menunggu. Ambil napas, lalu gerak.',
        'Kau punya senjata dan dua tangan. Itu lebih dari yang dimiliki orang baik di kuburan tambang.',
      ],
      linesEn: [
        'Time does not wait, and neither does the dust. Take a breath, then move.',
        'You have a weapon and two hands. That is more than the good people in the mine graveyard ever had.',
      ],
      choices: [{ textId: 'Apa yang harus kulakukan?', textEn: 'What should I do?', next: 'orders' }],
    },
  },
};

// ---------------------------------------------------------------------------
// BARTENDER SALOON — info ringan + jual-beli cerita (contoh dialog cabang).
// ---------------------------------------------------------------------------
export const DLG_BARTENDER: DialogueTree = {
  id: 'dlg_bartender',
  startNode: 'root',
  nodes: {
    root: {
      id: 'root',
      speakerId: 'Bartender Saloon',
      speakerEn: 'Saloon Bartender',
      linesId: ['Duduklah. Debu Mars tidak enak dicampur minuman, tapi di sini gratis.'],
      linesEn: ['Take a seat. Mars dust does not mix well with a drink, but here it is free.'],
      choices: [
        {
          textId: 'Ada kabar tentang Proscenium?',
          textEn: 'Any word on Proscenium?',
          requires: { flags: [FLAGS.metSupervisor] },
          next: 'rumor',
        },
        {
          textId: 'Ada yang menarik di sekitar sini?',
          textEn: 'Anything interesting nearby?',
          next: 'smalltalk',
        },
        { textId: 'Cukup. Terima kasih.', textEn: 'That is all. Thanks.', next: null },
      ],
    },
    rumor: {
      id: 'rumor',
      speakerId: 'Bartender Saloon',
      speakerEn: 'Saloon Bartender',
      linesId: [
        'Sindikat menyewa mandor baru. Dia minum di sini dua malam lalu, membanggakan sebuah log.',
        'Katakan pada Pengawas: log itu ada di orang yang salah.',
      ],
      linesEn: [
        'The syndicate hired a new foreman. He drank here two nights ago, bragging about a log.',
        'Tell the Supervisor: that log is in the wrong hands.',
      ],
      choices: [{ textId: 'Berguna. Terima kasih.', textEn: 'Useful. Thanks.', next: null }],
    },
    smalltalk: {
      id: 'smalltalk',
      speakerId: 'Bartender Saloon',
      speakerEn: 'Saloon Bartender',
      linesId: ['Kadal di tapal koloni makin kurang ajar. Papan misi punya pekerjaan untuk itu.'],
      linesEn: ['The lizards on the outskirts are getting bold. The mission board has work for that.'],
      choices: [{ textId: 'Baiklah.', textEn: 'Alright.', next: null }],
    },
  },
};

export const DIALOGUE_TREES: Record<string, DialogueTree> = {
  dlg_supervisor: DLG_SUPERVISOR,
  dlg_supervisor_intro: DLG_SUPERVISOR_INTRO,
  dlg_bartender: DLG_BARTENDER,
};

export function getDialogueTree(id: string): DialogueTree | undefined {
  return DIALOGUE_TREES[id];
}
