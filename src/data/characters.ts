import { LocalizedText, OriginId, PartyMember, SkillSet } from '../types/game';

export const PRIMUS_COLONY_IMAGE = '/src/assets/images/primus_mars_colony_1796358276863.jpg';
export const PROTAGONIST_PORTRAIT = '/src/assets/images/portrait_worker_protagonist_1796358276727.jpg';

export interface OriginPreset {
  id: OriginId;
  title: LocalizedText;
  summary: LocalizedText;
  maxHp: number;
  maxEnergyBonus: number;
  skills: SkillSet;
  starterItemId: string;
}

export const ORIGINS: OriginPreset[] = [
  {
    id: 'mechanic',
    title: { id: 'Teknisi Kontrak PHK', en: 'Laid-Off Spaceport Mechanic' },
    summary: {
      id: 'Ahli membongkar mesin rongsokan. Mulai dengan skill Rakit Lv.2 dan stok suku cadang lebih banyak.',
      en: 'Skilled at salvaging junked machinery. Starts with Scrapcraft Lv.2 and extra salvaged parts.',
    },
    maxHp: 56,
    maxEnergyBonus: 0,
    skills: { mining: 2, scrapcraft: 2, combat: 2, tech: 2, medical: 1 },
    starterItemId: 'scrap_battery',
  },
  {
    id: 'loader',
    title: { id: 'Buruh Angkut Kargo', en: 'Freight Cargo Loader' },
    summary: {
      id: 'Fisik tangguh terbiasa mengangkat bijih Mars. HP tinggi serta skill Tambang & Tempur awal lebih kuat.',
      en: 'Hardened by hauling Martian ore crates. Higher HP plus stronger starting Mining and Combat.',
    },
    maxHp: 68,
    maxEnergyBonus: 0,
    skills: { mining: 3, scrapcraft: 1, combat: 3, tech: 1, medical: 1 },
    starterItemId: 'med_patch',
  },
  {
    id: 'electrician',
    title: { id: 'Tukang Listrik Koloni', en: 'Junior Colony Electrician' },
    summary: {
      id: 'Paham jalur daya & baterai setelan. Kapasitas Energi +15 Wh dan skill Teknis Lv.3.',
      en: 'Knows colony power grids and suit cells. +15 Wh Max Energy and Tech Lv.3.',
    },
    maxHp: 52,
    maxEnergyBonus: 15,
    skills: { mining: 1, scrapcraft: 2, combat: 1, tech: 3, medical: 2 },
    starterItemId: 'scrap_battery',
  },
];

export function createProtagonist(name: string, originId: OriginId): PartyMember {
  const preset = ORIGINS.find((o) => o.id === originId) ?? ORIGINS[0];
  return {
    id: 'protagonist',
    name: name.trim() || 'Aria Jetland',
    role: preset.title,
    bio: {
      id: 'Pekerja biasa yang terjebak utang dermaga di Primus setelah kontrak kerjanya bangkrut.',
      en: 'An ordinary job-seeker stranded in Primus by port debts after their recruiting syndicate folded.',
    },
    portrait: PROTAGONIST_PORTRAIT,
    isProtagonist: true,
    hp: preset.maxHp,
    maxHp: preset.maxHp,
    ap: 2,
    maxAp: 2,
    weaponId: 'mining_crowbar',
    armorId: 'canvas_coverall',
    skills: { ...preset.skills },
    aiAssist: false,
    recruited: true,
    hireCost: 0,
    cx: 1,
    cy: 3,
  };
}

export const COMPANION_TEMPLATES: PartyMember[] = [
  {
    id: 'maren',
    name: 'Maren Vance',
    role: { id: 'Pengebor Poros Dalam', en: 'Veteran Shaft Driller' },
    bio: {
      id: 'Mantan kepala regu bor Proscenium yang selamat dari gelombang gempa terakhir. Ahli mendeteksi langit-langit rapuh.',
      en: 'Former Proscenium drill boss who survived the last quake. Spots unstable tunnel ceilings before collapse.',
    },
    portrait: '/src/assets/images/portrait_maren_driller_1796358277709.jpg',
    isProtagonist: false,
    hp: 72,
    maxHp: 72,
    ap: 2,
    maxAp: 2,
    weaponId: 'pneumatic_pick',
    armorId: 'ceramic_rig',
    skills: { mining: 4, scrapcraft: 2, combat: 4, tech: 1, medical: 1 },
    aiAssist: true,
    recruited: false,
    hireCost: 35,
    cx: 1,
    cy: 4,
  },
  {
    id: 'hana',
    name: 'Dr. Hana Sato',
    role: { id: 'Medis & Pemulung Sektor', en: 'Field Medic & Salvager' },
    bio: {
      id: 'Dokter kontrak yang gajinya dibekukan otoritas. Mengubah pelat keramik bekas menjadi perban dan pelindung.',
      en: 'Unpaid colony medic salvaging discarded ceramic plates into trauma patches and armor.',
    },
    portrait: '/src/assets/images/portrait_hadi_medic_1796358278793.jpg',
    isProtagonist: false,
    hp: 58,
    maxHp: 58,
    ap: 2,
    maxAp: 2,
    weaponId: 'salvaged_rivet_gun',
    armorId: 'canvas_coverall',
    skills: { mining: 2, scrapcraft: 4, combat: 2, tech: 2, medical: 4 },
    aiAssist: true,
    recruited: false,
    hireCost: 45,
    cx: 2,
    cy: 4,
  },
  {
    id: 'kael',
    name: 'Vera Kael',
    role: { id: 'Teknisi Baterai & Robotika', en: 'Battery & Robotics Tech' },
    bio: {
      id: 'Mantan insinyur jaringan Ares yang dipecat karena membocorkan anomali daya bawah tanah.',
      en: 'Dismissed Ares grid engineer who first flagged abnormal subterranean power drains.',
    },
    portrait: '/src/assets/images/portrait_kael_tech_1796358279046.jpg',
    isProtagonist: false,
    hp: 54,
    maxHp: 54,
    ap: 2,
    maxAp: 2,
    weaponId: 'salvaged_rivet_gun',
    armorId: 'canvas_coverall',
    skills: { mining: 2, scrapcraft: 3, combat: 3, tech: 4, medical: 1 },
    aiAssist: true,
    recruited: false,
    hireCost: 50,
    cx: 2,
    cy: 3,
  },
];
