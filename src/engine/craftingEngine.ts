import { RawMaterialModelId } from './objectThumbnailBaker';
import { CONSUMABLE_LIST, WEAPON_LIST } from './battleSystem';

export type MaterialId = RawMaterialModelId;

export interface RawMaterialDef {
  id: MaterialId;
  nameId: string;
  nameEn: string;
  shortId: string;
  shortEn: string;
  accentClass: string;
}

export const RAW_MATERIALS: RawMaterialDef[] = [
  {
    id: 'mat_scrap_alloy',
    nameId: 'Paduan Logam',
    nameEn: 'Alloy Scrap',
    shortId: 'Logam',
    shortEn: 'Alloy',
    accentClass: 'text-slate-200',
  },
  {
    id: 'mat_copper_coil',
    nameId: 'Kumparan Tembaga',
    nameEn: 'Copper Coil',
    shortId: 'Tembaga',
    shortEn: 'Copper',
    accentClass: 'text-orange-300',
  },
  {
    id: 'mat_ceramic_plate',
    nameId: 'Pelat Keramik',
    nameEn: 'Ceramic Plate',
    shortId: 'Keramik',
    shortEn: 'Ceramic',
    accentClass: 'text-zinc-200',
  },
  {
    id: 'mat_silica_crystal',
    nameId: 'Kristal Mineral',
    nameEn: 'Mineral Crystal',
    shortId: 'Kristal',
    shortEn: 'Crystal',
    accentClass: 'text-sky-300',
  },
  {
    id: 'mat_plasma_core',
    nameId: 'Inti Energi',
    nameEn: 'Energy Core',
    shortId: 'Energi',
    shortEn: 'Core',
    accentClass: 'text-cyan-300',
  },
  {
    id: 'mat_bio_fiber',
    nameId: 'Serat Bio-Medis',
    nameEn: 'Bio-Med Fiber',
    shortId: 'Bio-Med',
    shortEn: 'Bio-Med',
    accentClass: 'text-emerald-300',
  },
];

export const RAW_MATERIAL_MAP: Record<MaterialId, RawMaterialDef> = Object.fromEntries(
  RAW_MATERIALS.map((m) => [m.id, m])
) as Record<MaterialId, RawMaterialDef>;

export type MaterialStock = Record<MaterialId, number>;

export function createInitialMaterialStock(): MaterialStock {
  return {
    mat_scrap_alloy: 6,
    mat_copper_coil: 4,
    mat_ceramic_plate: 3,
    mat_silica_crystal: 3,
    mat_plasma_core: 2,
    mat_bio_fiber: 4,
  };
}

export interface MaterialStack {
  materialId: MaterialId;
  qty: number;
}

export const SCRAP_YIELDS: Record<string, MaterialStack[]> = {};

export function getScrapYield(_itemId: string): MaterialStack[] {
  return [
    { materialId: 'mat_scrap_alloy', qty: 1 },
    { materialId: 'mat_copper_coil', qty: 1 },
  ];
}

export type BlueprintSource = 'starter' | 'shop' | 'ruins' | 'cave' | 'boss';

export interface CraftBlueprintDef {
  id: string;
  resultItemId: string;
  resultQty: number;
  tier: 1 | 2 | 3;
  source: BlueprintSource;
  shopPrice?: number;
  sourceLabelId: string;
  sourceLabelEn: string;
  ingredients: MaterialStack[];
}

export const CRAFT_BLUEPRINTS: CraftBlueprintDef[] = [];

export function getActiveCraftBlueprints(): CraftBlueprintDef[] {
  const list: CraftBlueprintDef[] = [];
  WEAPON_LIST.forEach((w, idx) => {
    const isHeavy = w.aoeRadius > 0;
    const tier: 1 | 2 | 3 = isHeavy ? 3 : w.range > 8 || w.kind === 'melee' ? 2 : 1;
    const source: BlueprintSource = idx === 0 ? 'starter' : tier === 3 ? 'boss' : 'shop';
    list.push({
      id: `bp_${w.id}`,
      resultItemId: w.id,
      resultQty: 1,
      tier,
      source,
      shopPrice: source === 'shop' ? 120 + tier * 60 : undefined,
      sourceLabelId: source === 'starter' ? 'Resep Dasar Regu' : source === 'boss' ? 'Drop Bos' : 'Beli di Toko',
      sourceLabelEn: source === 'starter' ? 'Starter Recipe' : source === 'boss' ? 'Boss Drop' : 'Buy in Shop',
      ingredients:
        tier === 1
          ? [
              { materialId: 'mat_scrap_alloy', qty: 2 },
              { materialId: 'mat_copper_coil', qty: 1 },
            ]
          : tier === 2
          ? [
              { materialId: 'mat_scrap_alloy', qty: 3 },
              { materialId: 'mat_copper_coil', qty: 2 },
              { materialId: 'mat_silica_crystal', qty: 1 },
            ]
          : [
              { materialId: 'mat_scrap_alloy', qty: 4 },
              { materialId: 'mat_ceramic_plate', qty: 2 },
              { materialId: 'mat_plasma_core', qty: 2 },
            ],
    });
  });

  CONSUMABLE_LIST.forEach((c, idx) => {
    const source: BlueprintSource = idx === 0 ? 'starter' : 'shop';
    list.push({
      id: `bp_${c.id}`,
      resultItemId: c.id,
      resultQty: idx === 0 ? 2 : 1,
      tier: c.bonusAp > 0 ? 2 : 1,
      source,
      shopPrice: source === 'shop' ? 75 : undefined,
      sourceLabelId: source === 'starter' ? 'Resep Dasar Regu' : 'Beli di Toko',
      sourceLabelEn: source === 'starter' ? 'Starter Recipe' : 'Buy in Shop',
      ingredients:
        c.restoreEnergy >= 30
          ? [
              { materialId: 'mat_copper_coil', qty: 1 },
              { materialId: 'mat_plasma_core', qty: 1 },
            ]
          : [
              { materialId: 'mat_bio_fiber', qty: 2 },
              { materialId: 'mat_silica_crystal', qty: 1 },
            ],
    });
  });

  return list;
}

export function createInitialUnlockedBlueprints(): string[] {
  return getActiveCraftBlueprints()
    .filter((bp) => bp.source === 'starter')
    .map((bp) => bp.id);
}

export function canAffordRecipe(
  stock: MaterialStock,
  ingredients: MaterialStack[]
): boolean {
  return ingredients.every((ing) => (stock[ing.materialId] ?? 0) >= ing.qty);
}

export function applyMaterialDelta(
  stock: MaterialStock,
  stacks: MaterialStack[],
  sign: 1 | -1
): MaterialStock {
  const next = { ...stock };
  for (const s of stacks) {
    next[s.materialId] = Math.max(0, (next[s.materialId] ?? 0) + s.qty * sign);
  }
  return next;
}
