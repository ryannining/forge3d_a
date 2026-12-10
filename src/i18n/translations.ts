import { Language } from '../types/game';

export const UI_TEXT: Record<Language, Record<string, string>> = {
  id: {
    appTitle: 'Red Shaft: Primus',
    navColony: 'Koloni',
    navExplore: 'Tambang',
    navCraft: 'Rakit Barang',
    navParty: 'Kru & Tas',
    navManual: 'Panduan',
    saveLoadBtn: 'Simpan / Muat',
    langSwitch: 'EN',
    scanlinesOn: 'CRT: Aktif',
    scanlinesOff: 'CRT: Mati',
    soundOn: 'Audio: Aktif',
    soundOff: 'Audio: Bisu',

    // Title Screen
    titleTagline: 'RPG Taktis Tambang Mars · Terinspirasi Mines of Titan',
    titleIntro:
      'Anda pekerja biasa yang menghabiskan seluruh tabungan demi kontrak kerja di Koloni Primus, Mars. Saat tiba, perusahaan perekrut bangkrut dan Anda terjebak utang pelabuhan. Pengawas Primus menawarkan satu jalan keluar: selidiki hilangnya kontak Pos Tambang Proscenium di lorong merah bawah tanah.',
    nameLabel: 'Nama Pekerja',
    originLabel: 'Latar Belakang Profesi',
    startBtn: 'Mulai Ekspedisi',
    continueBtn: 'Lanjutkan Autosave',
    noAutosave: 'Belum ada data tersimpan',

    // Top HUD / Status
    solLabel: 'Sol',
    creditsLabel: 'Kredit',
    energyLabel: 'Energi Setelan',
    lowPowerWarn: 'DAYA RENDAH',
    criticalPowerWarn: 'KRITIS: OKSIGEN MENIPIS',
    stablePower: 'STABIL',
    sectorLabel: 'Sektor',
    partyLabel: 'Kru Aktif',

    // Primus Colony Hub
    hubTitle: 'Koloni Primus · Permukaan Mars',
    hubSubtitle: 'Pusat logistik bertekanan, bengkel barang bekas, dan akses lift tambang.',
    areaController: 'Kantor Pengawas Primus',
    areaControllerDesc: 'Lapor perkembangan misi, terima surat tugas tambang, dan klaim bayaran.',
    areaCantina: 'Kantin Kawah Berdebu',
    areaCantinaDesc: 'Rekrut kru tambang berpengalaman untuk memperkuat tim hingga 3 orang.',
    areaWorkbench: 'Meja Rakit Barang Bekas',
    areaWorkbenchDesc: 'Olah rongsokan pipa, koil tembaga, dan baterai retak menjadi alat bertahan hidup.',
    areaAirlock: 'Dermaga Isi Daya & Lift Tambang',
    areaAirlockDesc: 'Isi ulang baterai setelan, rawat luka kru, lalu turun ke poros tambang.',

    rechargeFull: 'Isi Penuh Energi & Rawat Kru',
    rechargeEmergency: 'Jatah Darurat Gratis (+40 Energi)',
    descendSector1: 'Turun ke Sektor 1: Poros Akses Atas',
    descendSector2: 'Turun ke Sektor 2: Reruntuhan Proscenium',
    descendSector3: 'Turun ke Sektor 3: Inti Kubah Obsidian',
    lockedSector2: 'Butuh Catatan Mandor atau izin Pengawas',
    lockedSector3: 'Butuh Kode Dekripsi Proscenium',

    // Controller dialogue & quests
    controllerName: 'Pengawas Vane · Otoritas Primus',
    controllerBriefBtn: 'Minta Surat Tugas Resmi',
    controllerBriefText:
      'Dengar, pekerja baru. Tiket pulang ke Bumi ditahan sampai utang dermaga 250 CR lunas. Tapi jika Anda turun ke Poros Akses Atas dan mencari tahu kenapa Pos Proscenium bungkam, Otoritas Primus akan memberi uang muka 60 CR serta menghapus sebagian utang Anda.',
    controllerProgress1: 'Bagus, Anda sudah bicara dengan saya. Segera periksa Terminal Mandor di Sektor 1 dan rekrut kru di Kantin sebelum turun lebih dalam.',
    controllerProgress2: 'Log Mandor menyebut anomali silika di bawah Proscenium? Ini serius. Teruskan ke Sektor 2 dan dekripsi suar Proscenium.',
    controllerProgress3: 'Kode dari Proscenium membuktikan ada struktur asing di bawah kerak Mars! Hentikan atau stabilkan Resonator di Sektor 3.',
    controllerDone: 'Sinyal dari Inti Obsidian sudah tenang dan data selamat. Utang Anda resmi lunas, dan Primus berhutang budi pada tim Anda.',
    claimAdvance: 'Terima Tugas & Uang Muka (+60 CR)',
    payDebtBtn: 'Lunasi Utang Dermaga (250 CR)',

    // Cantina / Crew
    cantinaTitle: 'Kantin Kawah Berdebu · Rekrut Kru',
    cantinaRule: 'Maksimal 3 anggota kru aktif dalam ekspedisi (termasuk Anda).',
    recruitBtn: 'Rekrut Kru',
    dismissBtn: 'Istirahatkan',
    addSquadBtn: 'Masukkan ke Tim',
    inSquadLabel: 'Di Tim Aktif',
    fullSquadLabel: 'Tim Penuh (3/3)',
    notEnoughCr: 'Kredit kurang',

    // Crafting
    craftTitle: 'Meja Rakit Barang Bekas',
    craftFieldTitle: 'Perakitan Darurat Lapangan',
    craftSubtitle: 'Gabungkan rongsokan tambang menjadi baterai, pelindung, senjata rakitan, dan penyangga.',
    scrapStockTitle: 'Stok Barang Bekas',
    craftBtn: 'Rakit',
    missingScrap: 'Bahan Kurang',
    skillLow: 'Skill Rakit Kurang',
    fieldOnlyNote: 'Di dalam tambang, hanya resep lapangan darurat yang bisa dirakit.',

    // Exploration
    exploreTitle: 'Eksplorasi Grid Tambang',
    moveHint: 'Klik petak berdekatan atau gunakan WASD / Panah untuk melangkah (-1 Energi).',
    pulseScanBtn: 'Pindai Termal (-4 Energi)',
    clearRubbleBtn: 'Bongkar Puing (-6 Energi)',
    braceCeilingBtn: 'Pasang Penyangga',
    fieldCraftBtn: 'Rakit Darurat',
    useBatteryBtn: 'Pakai Baterai',
    useMedBtn: 'Pakai Perban',
    returnHubBtn: 'Kembali ke Primus',
    aiToggleLabel: 'AI Taktis',
    miningSkillNote: 'Skill Tambang tim membantu mendeteksi langit-langit rapuh sebelum runtuh.',
    logTitle: 'Catatan Terminal & Log Misi',

    // Combat
    combatTitle: 'Pertempuran Taktis Turn-Based',
    turnPlayer: 'Giliran Kru',
    turnEnemy: 'Giliran Musuh',
    apLabel: 'AP',
    attackBtn: 'Serang',
    moveBtn: 'Geser',
    itemBtn: 'Alat/Medis',
    aiAssistBtn: 'AI Otomatis',
    endTurnBtn: 'Akhiri Giliran',
    runAiTurnBtn: 'Jalankan AI Kru',
    combatHint: 'Pilih karakter aktif, klik petak hijau untuk bergerak atau klik musuh dalam jangkauan untuk menyerang.',
    victoryCombatTitle: 'Pertempuran Selesai',
    salvageGained: 'Rongsokan & Kredit Diperoleh',

    // Endings & Modals
    victoryTitle: 'Misteri Tambang Mars Terungkap',
    gameOverTitle: 'Sinyal Setelan Hilang',
    gameOverDesc: 'Seluruh anggota ekspedisi tumbang di kedalaman tambang Mars.',
    rescueBtn: 'Evakuasi Darurat ke Primus (-30 CR)',
    playAgainBtn: 'Main Lagi',
    closeBtn: 'Tutup',
    equipBtn: 'Pasang',
    equippedLabel: 'Terpasang',
    useBtn: 'Pakai',

    // Skills
    skillMining: 'Tambang',
    skillScrap: 'Rakit',
    skillCombat: 'Tempur',
    skillTech: 'Teknis',
    skillMedical: 'Medis',

    // Saves
    saveModalTitle: 'Manajemen Data Tersimpan',
    saveSlot: 'Slot Simpan',
    loadSlot: 'Muat',
    deleteSlot: 'Hapus',
    emptySlot: 'Slot Kosong',
  },
  en: {
    appTitle: 'Red Shaft: Primus',
    navColony: 'Colony',
    navExplore: 'Mine Grid',
    navCraft: 'Scrap Craft',
    navParty: 'Crew & Gear',
    navManual: 'Manual',
    saveLoadBtn: 'Save / Load',
    langSwitch: 'ID',
    scanlinesOn: 'CRT: On',
    scanlinesOff: 'CRT: Off',
    soundOn: 'Audio: On',
    soundOff: 'Audio: Muted',

    // Title Screen
    titleTagline: 'Mars Colony Tactical RPG · Inspired by Mines of Titan',
    titleIntro:
      'You are an ordinary worker who spent your last savings on a job contract in Primus Colony, Mars. On arrival, the syndicate dissolved and port tariffs left you stranded. The Controller of Primus offers one way out: descend into the red shafts and uncover why the Proscenium mining outpost went silent.',
    nameLabel: 'Worker Name',
    originLabel: 'Trade Background',
    startBtn: 'Start Expedition',
    continueBtn: 'Continue Autosave',
    noAutosave: 'No saved expedition found',

    // Top HUD / Status
    solLabel: 'Sol',
    creditsLabel: 'Credits',
    energyLabel: 'Suit Energy',
    lowPowerWarn: 'LOW POWER',
    criticalPowerWarn: 'CRITICAL: HYPOXIA RISK',
    stablePower: 'STABLE',
    sectorLabel: 'Sector',
    partyLabel: 'Active Crew',

    // Primus Colony Hub
    hubTitle: 'Primus Colony · Martian Surface',
    hubSubtitle: 'Pressurized logistics hub, scrap workshop, and main shaft elevator.',
    areaController: 'Primus Controller Office',
    areaControllerDesc: 'Report expedition findings, accept official shaft warrants, and claim payouts.',
    areaCantina: 'Dusty Crater Cantina',
    areaCantinaDesc: 'Recruit seasoned colony specialists to build an expedition squad up to 3.',
    areaWorkbench: 'Scrap Workbench',
    areaWorkbenchDesc: 'Salvage rusted pipes, copper coils, and cracked cells into survival gear.',
    areaAirlock: 'Recharge Bay & Shaft Lift',
    areaAirlockDesc: 'Top up suit batteries, patch crew injuries, and descend into the mines.',

    rechargeFull: 'Full Recharge & Medical Patch',
    rechargeEmergency: 'Free Emergency Ration (+40 Energy)',
    descendSector1: 'Descend to Sector 1: Upper Access Shafts',
    descendSector2: 'Descend to Sector 2: Proscenium Ruins',
    descendSector3: 'Descend to Sector 3: Obsidian Core Vault',
    lockedSector2: 'Requires Foreman Log or Controller Warrant',
    lockedSector3: 'Requires Decoded Proscenium Beacon',

    // Controller dialogue & quests
    controllerName: 'Controller Vane · Primus Authority',
    controllerBriefBtn: 'Request Official Warrant',
    controllerBriefText:
      'Listen up, newcomer. Your return berth to Earth is frozen until your 250 CR port debt is cleared. However, if you descend into the Upper Shafts and find out why Proscenium Outpost stopped transmitting, Primus Authority will front you 60 CR and waive half your transit lien.',
    controllerProgress1: 'You have your warrant. Check the Foreman Terminal in Sector 1 and hire backup at the Cantina before going deeper.',
    controllerProgress2: 'The Foreman Log mentions anomalous silica veins beneath Proscenium? Push into Sector 2 and decode the outpost beacon.',
    controllerProgress3: 'Proscenium telemetry confirms a non-human structure beneath the crust. Shut down or stabilize the Resonator in Sector 3.',
    controllerDone: 'The Obsidian Core has stabilized and the truth is logged. Your port debt is cleared, and Primus owes your crew a berth home.',
    claimAdvance: 'Accept Warrant & Advance (+60 CR)',
    payDebtBtn: 'Clear Port Debt (250 CR)',

    // Cantina / Crew
    cantinaTitle: 'Dusty Crater Cantina · Crew Recruitment',
    cantinaRule: 'Up to 3 active crew members per expedition (including you).',
    recruitBtn: 'Recruit',
    dismissBtn: 'Stand Down',
    addSquadBtn: 'Add to Squad',
    inSquadLabel: 'In Active Squad',
    fullSquadLabel: 'Squad Full (3/3)',
    notEnoughCr: 'Need Credits',

    // Crafting
    craftTitle: 'Scrap Workbench',
    craftFieldTitle: 'Emergency Field Crafting',
    craftSubtitle: 'Repurpose mine junk into power cells, ceramic armor patches, improvised weapons, and props.',
    scrapStockTitle: 'Raw Scrap Stock',
    craftBtn: 'Craft',
    missingScrap: 'Need Scrap',
    skillLow: 'Scrap Skill Low',
    fieldOnlyNote: 'Inside the mines, only portable emergency field recipes can be assembled.',

    // Exploration
    exploreTitle: 'Mine Grid Exploration',
    moveHint: 'Click adjacent tiles or use WASD / Arrow keys to move (-1 Energy).',
    pulseScanBtn: 'Pulse Scan (-4 Energy)',
    clearRubbleBtn: 'Clear Rubble (-6 Energy)',
    braceCeilingBtn: 'Install Cave Prop',
    fieldCraftBtn: 'Field Craft',
    useBatteryBtn: 'Use Battery',
    useMedBtn: 'Use Medpatch',
    returnHubBtn: 'Return to Primus',
    aiToggleLabel: 'Tactical AI',
    miningSkillNote: 'Party Mining skill detects unstable ceilings before they cave in.',
    logTitle: 'Terminal Feed & Mission Log',

    // Combat
    combatTitle: 'Turn-Based Tactical Combat',
    turnPlayer: 'Squad Turn',
    turnEnemy: 'Hostile Turn',
    apLabel: 'AP',
    attackBtn: 'Attack',
    moveBtn: 'Move',
    itemBtn: 'Gear/Med',
    aiAssistBtn: 'AI Assist',
    endTurnBtn: 'End Turn',
    runAiTurnBtn: 'Execute Squad AI',
    combatHint: 'Select an active unit, click highlighted green tiles to move, or click an enemy in range to strike.',
    victoryCombatTitle: 'Encounter Cleared',
    salvageGained: 'Salvage & Credits Recovered',

    // Endings & Modals
    victoryTitle: 'Mars Mine Mystery Uncovered',
    gameOverTitle: 'Suit Telemetry Lost',
    gameOverDesc: 'The expedition squad collapsed inside the Martian shafts.',
    rescueBtn: 'Emergency Extraction to Primus (-30 CR)',
    playAgainBtn: 'Play Again',
    closeBtn: 'Close',
    equipBtn: 'Equip',
    equippedLabel: 'Equipped',
    useBtn: 'Use',

    // Skills
    skillMining: 'Mining',
    skillScrap: 'Scrapcraft',
    skillCombat: 'Combat',
    skillTech: 'Tech',
    skillMedical: 'Medical',

    // Saves
    saveModalTitle: 'Expedition Save Slots',
    saveSlot: 'Save Slot',
    loadSlot: 'Load',
    deleteSlot: 'Delete',
    emptySlot: 'Empty Slot',
  },
};

export function t(lang: Language, key: string): string {
  return UI_TEXT[lang][key] ?? UI_TEXT.en[key] ?? key;
}
