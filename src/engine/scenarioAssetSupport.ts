import type { ScenarioPack } from './scenarioPack';
import type { AssetV4Blueprint, V4AssetCategory, V4RigKind } from './v4MeshEngine';

/**
 * Role inference for world buildings/placements. A building only "acts as" a
 * facility when its placement data says so (explicit role or inferred from the
 * asset id) — never hard-coded to fixed ids.
 */
export type PlacementRole = 'tavern' | 'mission_board' | 'bank' | 'generic';

const ROLE_PATTERNS: Array<[PlacementRole, RegExp]> = [
  ['tavern', /tavern|bar|inn|cantina|lounge|saloon|guild|pub|kedai|warung/i],
  ['mission_board', /mission|board|misi|papan/i],
  ['bank', /bank|deposit|vault/i],
];

export function inferPlacementRole(objectId: string): PlacementRole {
  for (const [role, re] of ROLE_PATTERNS) {
    if (re.test(objectId)) return role;
  }
  return 'generic';
}

/**
 * Collect every asset id a scenario depends on (NPCs, squad, placements).
 * These are the ids the AI Director may have referenced — used to detect which
 * assets still need to be generated.
 */
export function collectScenarioNeededAssets(sc: ScenarioPack | null | undefined): string[] {
  if (!sc) return [];
  const set = new Set<string>();
  const add = (id?: string) => {
    if (id && id.trim()) set.add(id.trim());
  };
  for (const n of sc.npcs ?? []) add(n.objectId);
  add(sc.squad?.playerObjectId);
  for (const c of sc.squad?.companionObjectIds ?? []) add(c);
  for (const p of sc.placements ?? []) add(p.objectId);
  return Array.from(set);
}

/** Best-effort category/rig + prompt for a missing asset id. */
export function deriveAssetSpecFromId(id: string): {
  category: V4AssetCategory;
  rig: V4RigKind;
  prompt: string;
} {
  const lower = id.toLowerCase();
  let category: V4AssetCategory = 'prop';
  let rig: V4RigKind = 'prop_static';
  if (/knight|hero|paladin|warden|soldier|archer|scout|ranger|cleric|mage|squire|guard/i.test(lower)) {
    category = 'character';
    rig = 'biped';
  } else if (/golem|beast|monster|wolf|dragon|slime|shardling|demon|creature|fiend|ogre/i.test(lower)) {
    category = 'creature';
    rig = 'quadruped';
  } else if (/tavern|inn|house|hut|tower|castle|keep|gate|bridge|well|statue|market|stable|shrine|hall/i.test(lower)) {
    category = 'building';
    rig = 'prop_static';
  } else if (/oak|tree|pine|bush|flower|fern|vine|grass|jungle|leaf|mushroom/i.test(lower)) {
    category = 'flora';
    rig = 'vegetation';
  } else if (/sword|blade|bow|arrow|staff|dagger|axe|mace|shield|gun|rifle|pistol|cannon|carbine|spear|scepter/i.test(lower)) {
    category = 'weapon';
    rig = 'prop_static';
  }
  const kindLabel = id.replace(/^v4_[a-z0-9]+_/, '').replace(/[_-]+/g, ' ').trim() || 'prop';
  const prompt =
    `Low-poly PBR 3D asset "${id}" (${kindLabel}) for the active theme, ` +
    `matching the existing art style. Category: ${category}, rig: ${rig}.`;
  return { category, rig, prompt };
}

/**
 * Placeholder NETRAL & sederhana — tidak berbau tema apa pun. Dipakai hanya
 * sebagai cadangan akhir saat generate aset gagal, agar skenario tetap punya
 * sesuatu untuk dirender (abu-abu netral, bentuk dasar).
 */
export function buildNeutralPlaceholderBlueprint(
  id: string,
  category: V4AssetCategory = 'prop',
): AssetV4Blueprint {
  const rig: V4RigKind =
    category === 'character'
      ? 'biped'
      : category === 'creature'
        ? 'quadruped'
        : category === 'flora'
          ? 'vegetation'
          : 'prop_static';
  const parts: AssetV4Blueprint['parts'] = [
    {
      id: `${id}_body`,
      label: 'Badan',
      part: category === 'character' || category === 'creature' ? 'torso' : 'body',
      kind: 'ellipsoid',
      color: '#9ca3af',
      cx: 0,
      cy: 0.5,
      cz: 0,
      rx: 0.35,
      ry: 0.45,
      rz: 0.35,
      roughness: 0.85,
      metalness: 0,
    },
  ];
  if (category === 'character' || category === 'creature') {
    parts.push({
      id: `${id}_head`,
      label: 'Kepala',
      part: 'head',
      kind: 'ellipsoid',
      color: '#b7bcc4',
      cx: 0,
      cy: 1.05,
      cz: 0,
      rx: 0.18,
      ry: 0.18,
      rz: 0.18,
    });
  }
  return {
    format: 'forge-mesh-v4',
    id,
    name: `${id} (Placeholder Netral)`,
    category,
    rigKind: rig,
    shadingMode: 'pbr',
    surfaceStyle: 'faceted',
    description: 'Placeholder netral & sederhana — ganti dengan aset sungguhan nanti.',
    createdAt: Date.now(),
    parts,
  };
}
