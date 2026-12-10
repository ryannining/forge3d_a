# Membuat Game dari Skenario

Engine dan cerita dipisah. Cerita tinggal di `src/scenarios/<id>/scenario.json`.
Build memilih satu paket dan "membakar"-nya jadi game jadi.

```bash
npm run scenarios                     # daftar paket
npm run build:scenario -- demo-primus  # build game dengan skenario itu → dist/
```

`dist/` adalah game lengkap: buka dengan server statis apa pun.

---

## Struktur paket

```jsonc
{
  "id": "demo-primus",
  "title": { "id": "Red Shaft: Primus", "en": "Red Shaft: Primus" },
  "tagline": { "id": "...", "en": "..." },

  "startCutscene": "cs_arrival",      // diputar sekali saat permainan baru
  "spawn": { "x": 11, "z": 13 },      // titik spawn pemain

  "zones":     [ /* area bernama untuk objective reach_zone */ ],
  "roads":      [ /* jalan antar pemukiman (opsional) */ ],
  "npcs":      [ /* NPC dunia terbuka + pohon dialognya */ ],
  "missions":  [ /* misi paket ini */ ],
  "dialogues": [ /* pohon dialog */ ],
  "cutscenes": [ /* skrip cutscene */ ],
  "placements": [ /* penempatan objek/aset ke dunia (opsional) */ ]
}
```

Semua bagian **opsional**. Yang tidak diisi memakai konten bawaan engine.

---

## Zona

```jsonc
{ "id": "pad_landing", "labelId": "Landasan Kapsul", "labelEn": "Capsule Pad",
  "x": 11, "z": 11, "radius": 5 }
```

## NPC

```jsonc
{ "id": "npc_supervisor", "objectId": "chr_trooper_blue",
  "x": 15, "z": 9, "dialogueId": "dlg_supervisor",
  "labelId": "Bicara dengan Pengawas Primus", "labelEn": "Talk to the Primus Supervisor" }
```

`objectId` = model dari Object Database (`chr_*`, `fau_*`, `bld_*`, `veh_*`).

## Misi

```jsonc
{
  "id": "sc_first_shift",
  "kind": "explore",                  // hunt_boss | clear_camp | collect | deliver | explore
  "titleId": "...", "titleEn": "...",
  "briefId": "...", "briefEn": "...",
  "difficulty": 1,                    // 1..5
  "zoneId": "pad_landing",
  "objectives": [
    { "kind": "reach_zone", "labelId": "Periksa landasan", "labelEn": "Inspect the pad" }
  ],
  "rewards": { "credits": 80, "items": [{ "itemId": "itm_mars_bread", "qty": 2 }] },
  "durationSol": 4,

  // opsional — prasyarat & efek cerita
  "requires":     { "flags": ["main_started"], "minPower": 20 },
  "grantsFlags":  ["relay_inspected"],
  "uncancellable": true
}
```

Objective: `defeat_boss` & `defeat_pack` butuh `targetObjectId` + `targetCount`.
`collect_item` butuh `targetObjectId` (itemId) + `targetCount`.

## Jalan antar pemukiman

```jsonc
{
  "id": "road_kota",
  "name": "Jalan Kota Desa",
  "roadType": "village_dirt",     // concrete_highway | frontier_dirt | mine_track | colony_walkway | village_dirt
  "points": [
    { "x": 30, "z": 30 },
    { "x": 64, "z": 38 }
  ],
  "width": 2                       // 1..5 (village_dirt default 2, tanpa utilitas)
}
```

- Maksimal 12 jalan; tiap jalan minimal 2 titik (maks 12).
- Area sekitar jalan otomatis diratakan engine, jadi jalan bisa memotong bukit.
- `village_dirt` = jalan tanah sempit untuk dusun/gubuk.

## Placements — penempatan objek

```jsonc
{
  "objectId": "<assetId building / flora / dll>",
  "x": 44, "z": 32,               // pusat penempatan (tile)
  "radius": 10,                    // sebar (default 6)
  "count": 4,                      // jumlah objek (1..60)
  "layout": "roadside",            // "roadside" | "scatter" (default "scatter")
  "rotY": 0,                       // derajat (opsional); bangunan TIDAK diacak
  "scale": 1                       // default 1 — jangan ubah kecuali perlu
}
```

- `layout: "roadside"` → bangunan dijajarkan di dua sisi jalan terdekat, menghadap
  jalan (cocok untuk kota/desa teratur).
- `layout: "scatter"` (default) → sebar bebas di tanah datar (dusun/gubuk).
- Bangunan (`bld_*`/`hab_*`) **tidak pernah** dirotasi acak; hanya flora/prop yang
  boleh acak (ubah `randomRotate: false` untuk mematikan).
- `placements: []` → membersihkan semua objek AI (`plc_*`) dari peta.
- Engine menolak/memindahkan objek yang jatuh di tebing/air, lalu meratakan area
  sekitar settlement (heightOverrides) agar tetap bisa diakses.

## Dialog

```jsonc
{
  "id": "dlg_supervisor",
  "startNode": "root",
  "nodes": {
    "root": {
      "id": "root",
      "speakerId": "Pengawas Primus", "speakerEn": "Primus Supervisor",
      "linesId": ["baris 1", "baris 2"], "linesEn": ["line 1", "line 2"],
      "onEnter": [{ "setFlag": { "key": "met_supervisor" } }],
      "choices": [
        { "textId": "Apa yang harus kulakukan?", "textEn": "What should I do?", "next": "orders" },
        { "textId": "Nanti.", "textEn": "Later.", "next": null }
      ]
    },
    "orders": {
      "id": "orders",
      "speakerId": "...", "speakerEn": "...",
      "linesId": ["..."], "linesEn": ["..."],
      "choices": [
        { "textId": "Baik.", "textEn": "Alright.", "next": null,
          "effects": [
            { "setFlag": { "key": "main_started" } },
            { "giveMission": "sc_first_shift" }
          ] }
      ]
    }
  }
}
```

Efek yang tersedia: `setFlag`, `bumpFlag`, `giveMission`, `giveItem`, `takeItem`,
`unlockSector`, `log`. Syarat pilihan: `requires: { flags, notFlags,
missionsCompleted, minPower }` — pilihan tersembunyi bila belum terpenuhi.

`next: null` = tutup dialog.

## Cutscene

```jsonc
{
  "id": "cs_arrival",
  "steps": [
    { "kind": "fade", "to": 1, "ms": 500 },
    { "kind": "chapter", "titleId": "RED SHAFT", "titleEn": "RED SHAFT",
      "subtitleId": "Sol 1 — Kedatangan", "subtitleEn": "Sol 1 — Arrival",
      "image": "/cutscenes/arrival.jpg", "ms": 4200 },
    { "kind": "line", "textId": "...", "textEn": "...", "ms": 5000 },
    { "kind": "line", "speakerId": "Petugas", "speakerEn": "Officer",
      "textId": "...", "textEn": "...", "ms": 3800 },
    { "kind": "camera", "x": 11, "z": 11, "zoom": 1.45, "ms": 1600 },
    { "kind": "cameraRelease" },
    { "kind": "spawn", "id": "cs_greeter", "objectId": "chr_worker_vest",
      "x": 7.2, "z": 8.4, "rotY": 0.9 },
    { "kind": "move", "id": "cs_greeter", "x": 10.2, "z": 10.4, "speed": 2.4 },
    { "kind": "despawn", "id": "cs_greeter" },
    { "kind": "dialogue", "treeId": "dlg_supervisor" },
    { "kind": "flag", "flag": "intro_seen" },
    { "kind": "end" }
  ]
}
```

| Langkah | Fungsi |
|---|---|
| `chapter` | kartu judul + gambar (`image` opsional; hilang = gradien) |
| `line` | narasi (tanpa speaker) atau dialog (dengan speaker) |
| `wait` | jeda |
| `fade` | `to: 1` hitam, `to: 0` terang |
| `camera` | fokus kamera ke tile + zoom (`1` normal, `>1` dekat) |
| `cameraRelease` | kembali ke kamera pemain |
| `spawn` / `move` / `despawn` | aktor sementara untuk adegan |
| `dialogue` | buka dialog; cutscene menunggu sampai ditutup |
| `flag` | set flag cerita |
| `end` | selesai |

Tombol **Lewati** selalu tersedia di kanan atas.

---

## Gambar cutscene

Taruh di `public/cutscenes/` (mis. `public/cutscenes/arrival.jpg`) lalu rujuk
sebagai `/cutscenes/arrival.jpg`. Kalau file belum ada, kartu tetap tampil
dengan latar gradien — tidak error.

---

## Theme Pack — database aset per tema

Tema (Vietnam, Fantasy, dll.) punya **aset sendiri**: karakter, musuh, bangunan,
flora, kendaraan. Karena generate butuh lama (±1 menit per objek), aset dibuat
oleh **background agent** dengan progress — bukan saat cerita disusun.

### Alur

```
1. Chat: "buat game Vietnam 1968..."
2. AI mengeluarkan DUA blok json:
   a. skenario utama (misi/dialog/cutscene)
   b. daftar aset tema (themeId + assets[])
3. Studio otomatis membuat Theme Pack dengan aset dalam ANTRIAN
4. Buka panel "Theme DB" → tombol "Generate N aset"
   → agent bekerja satu per satu (progress, pause, stop)
   → tiap aset selesai langsung terdaftar ke Object Database
5. "Aktifkan ke DB" → aset tema bisa dipakai skenario
```

### ThemePack (bentuk tersimpan)

```jsonc
{
  "id": "vietnam_1968",
  "nameId": "Vietnam 1968", "nameEn": "Vietnam 1968",
  "objects": [ /* blueprint tervalidasi */ ],
  "pending": [ { "id": "vc_soldier", "category": "character",
                 "rigKind": "biped", "prompt": "..." } ],
  "createdAt": 0, "updatedAt": 0
}
```

- **Aktifkan ke DB** — semua objek tema terdaftar ke `OBJECT_DATABASE` (id =
  `<themeId>_<assetId>`), langsung bisa dipakai misi/NPC/skenario.
- **Nonaktifkan** — keluarkan dari DB tanpa menghapus tema.
- **JSON** — ekspor/impor tema untuk dibagikan atau dipindah device.
- Tema yang sudah jadi bisa dipakai **banyak game** di tema yang sama.

### Skenario memakai aset tema

```jsonc
{ "kind": "defeat_boss", "targetObjectId": "vietnam_1968_vc_soldier" }
```

id objek tema = `<themeId>_<assetId>`.

## Menambah game baru

```bash
mkdir -p src/scenarios/game-baru
# tulis src/scenarios/game-baru/scenario.json
npm run build:scenario -- game-baru
```

Engine tidak perlu diubah. Verifikasi otomatis saat build: zona, `next` node
dialog, `giveMission`, `startCutscene`, dan NPC→dialog dicek; build berhenti
bila ada yang menggantung.
