import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Coins,
  Hammer,
  Lock,
  Plus,
  Recycle,
  Shield,
  ShoppingBag,
  Swords,
  Trash2,
  Unlock,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  ATTRIBUTE_LABELS,
  AiDoctrine,
  AttributeKey,
  BATTLE_ITEMS,
  CONSUMABLE_LIST,
  SKILL_LABELS,
  SkillKey,
  SquadMemberState,
  WEAPON_LIST,
  computeHealAmount,
  getWeaponDef,
} from '../engine/battleSystem';
import {
  CraftBlueprintDef,
  MaterialId,
  MaterialStock,
  RAW_MATERIALS,
  RAW_MATERIAL_MAP,
  canAffordRecipe,
  getActiveCraftBlueprints,
  getScrapYield,
} from '../engine/craftingEngine';
import { getBakedObjectThumbnail } from '../engine/objectThumbnailBaker';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';

export type SquadModalTab = 'roster' | 'scrap' | 'craft';

interface SquadGroupModalProps {
  language: Language;
  squad: SquadMemberState[];
  materials: MaterialStock;
  unlockedBlueprints: string[];
  initialTab?: SquadModalTab;
  onEquipWeapon: (memberId: SquadMemberState['id'], weaponId: string) => void;
  onUseConsumable: (memberId: SquadMemberState['id'], itemId: string) => void;
  onTransferItem: (
    fromId: SquadMemberState['id'],
    toId: SquadMemberState['id'],
    itemId: string
  ) => void;
  onRemoveItem: (memberId: SquadMemberState['id'], itemId: string) => void;
  onScrapItem: (memberId: SquadMemberState['id'], itemId: string) => void;
  onCraftBlueprint: (blueprintId: string, targetMemberId: SquadMemberState['id']) => void;
  onBuyBlueprint: (blueprintId: string) => void;
  onUnlockBlueprintDev: (blueprintId: string) => void;
  onGrantFreeItem: (memberId: SquadMemberState['id'], itemId: string) => void;
  onGrantFreeMaterialsDev: () => void;
  onChangeDoctrine: (memberId: SquadMemberState['id'], doctrine: AiDoctrine) => void;
  onHealAllDev: () => void;
  onClose: () => void;
}

const ATTRIBUTE_ORDER: AttributeKey[] = [
  'might',
  'agility',
  'stamina',
  'wisdom',
  'education',
  'charisma',
];

const SKILL_ORDER: SkillKey[] = [
  'handgun',
  'rifle',
  'blade',
  'heavy',
  'medical',
  'tech',
  'administ',
  'street',
];

const BakedThumb: React.FC<{
  objectId: string;
  alt: string;
  sizeClass?: string;
  blueprintLocked?: boolean;
}> = ({ objectId, alt, sizeClass = 'w-12 h-12', blueprintLocked = false }) => {
  const src = useMemo(() => getBakedObjectThumbnail(objectId), [objectId]);

  if (!src) {
    return (
      <div
        className={`${sizeClass} shrink-0 bg-[#141922] border border-white/10 flex items-center justify-center text-[10px] font-mono-tabular text-slate-500`}
      >
        3D
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className={`${sizeClass} shrink-0 object-contain select-none transition-transform duration-200 ${
        blueprintLocked
          ? 'opacity-70 saturate-0 brightness-110 contrast-125 drop-shadow-[0_0_8px_rgba(56,189,248,0.45)]'
          : 'drop-shadow-[0_4px_8px_rgba(0,0,0,0.55)]'
      }`}
    />
  );
};

const MarsGaugeBar: React.FC<{ value: number; max: number; tone?: 'green' | 'amber' | 'sky' }> = ({
  value,
  max,
  tone = 'green',
}) => {
  const pct = Math.min(100, Math.max(0, Math.round((value / max) * 100)));
  const fillClass =
    tone === 'amber'
      ? 'bg-amber-400'
      : tone === 'sky'
      ? 'bg-sky-400'
      : 'bg-emerald-400';

  return (
    <div className="flex items-center gap-2 min-w-[96px]">
      <div className="flex-1 h-2 bg-[#0B0D10] border border-[#2D3643] p-[1px]">
        <div className={`h-full ${fillClass}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[11px] font-mono-tabular text-slate-200 w-6 text-right tabular-nums">
        {value}
      </span>
    </div>
  );
};

export const SquadGroupModal: React.FC<SquadGroupModalProps> = ({
  language,
  squad,
  materials,
  unlockedBlueprints,
  initialTab = 'roster',
  onEquipWeapon,
  onUseConsumable,
  onTransferItem,
  onRemoveItem,
  onScrapItem,
  onCraftBlueprint,
  onBuyBlueprint,
  onUnlockBlueprintDev,
  onGrantFreeItem,
  onGrantFreeMaterialsDev,
  onChangeDoctrine,
  onHealAllDev,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SquadModalTab>(initialTab);
  const [activeMemberId, setActiveMemberId] = useState<SquadMemberState['id']>('player');
  const [devDrawerOpen, setDevDrawerOpen] = useState<boolean>(false);
  const [devCat, setDevCat] = useState<'weapon' | 'item'>('weapon');

  // Scrap tab state
  const [selectedScrapEntry, setSelectedScrapEntry] = useState<{
    memberId: SquadMemberState['id'];
    itemId: string;
  } | null>(null);
  const [recentGainMats, setRecentGainMats] = useState<MaterialId[]>([]);

  // Craft & Blueprint tab state
  const activeBlueprints = getActiveCraftBlueprints();
  const [bpFilter, setBpFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const [selectedBpId, setSelectedBpId] = useState<string>(activeBlueprints[0]?.id ?? '');
  const [craftRecipientId, setCraftRecipientId] = useState<SquadMemberState['id']>('player');
  const [justCraftedPulse, setJustCraftedPulse] = useState<boolean>(false);

  const member = squad.find((m) => m.id === activeMemberId) ?? squad[0];
  const equippedWeapon = getWeaponDef(member.equippedWeaponId);
  const otherMembers = squad.filter((m) => m.id !== member.id);
  const playerCredits = squad[0]?.credits ?? 0;

  // Flatten all squad items for the Scrap tab
  const allScrappableEntries = useMemo(() => {
    const list: Array<{
      memberId: SquadMemberState['id'];
      memberName: string;
      itemId: string;
      qty: number;
      isEquipped: boolean;
    }> = [];
    for (const m of squad) {
      for (const slot of m.inventory) {
        if (slot.qty <= 0 || !BATTLE_ITEMS[slot.itemId]) continue;
        list.push({
          memberId: m.id,
          memberName: m.name.split(' ')[0],
          itemId: slot.itemId,
          qty: slot.qty,
          isEquipped: m.equippedWeaponId === slot.itemId,
        });
      }
    }
    return list;
  }, [squad]);

  const activeScrapTarget = useMemo(() => {
    if (selectedScrapEntry) {
      const exact = allScrappableEntries.find(
        (e) => e.memberId === selectedScrapEntry.memberId && e.itemId === selectedScrapEntry.itemId
      );
      if (exact) return exact;
    }
    return allScrappableEntries[0] ?? null;
  }, [allScrappableEntries, selectedScrapEntry]);

  const unlockedSet = useMemo(() => new Set(unlockedBlueprints), [unlockedBlueprints]);

  const filteredBlueprints = useMemo(() => {
    return activeBlueprints.filter((bp) => {
      const unlocked = unlockedSet.has(bp.id);
      if (bpFilter === 'unlocked') return unlocked;
      if (bpFilter === 'locked') return !unlocked;
      return true;
    });
  }, [activeBlueprints, bpFilter, unlockedSet]);

  const selectedBlueprint: CraftBlueprintDef | undefined =
    activeBlueprints.find((b) => b.id === selectedBpId) ?? activeBlueprints[0];
  const selectedBpUnlocked = selectedBlueprint ? unlockedSet.has(selectedBlueprint.id) : false;
  const selectedBpResultDef = selectedBlueprint ? BATTLE_ITEMS[selectedBlueprint.resultItemId] : undefined;
  const canCraftSelected = Boolean(
    selectedBlueprint &&
      selectedBpUnlocked &&
      canAffordRecipe(materials, selectedBlueprint.ingredients),
  );

  const triggerScrap = (memberId: SquadMemberState['id'], itemId: string) => {
    const yields = getScrapYield(itemId);
    soundFX.playCraft();
    onScrapItem(memberId, itemId);
    setRecentGainMats(yields.map((y) => y.materialId));
    window.setTimeout(() => setRecentGainMats([]), 900);
  };

  const triggerCraft = () => {
    if (!canCraftSelected || !selectedBlueprint) return;
    soundFX.playCraft();
    onCraftBlueprint(selectedBlueprint.id, craftRecipientId);
    setJustCraftedPulse(true);
    window.setTimeout(() => setJustCraftedPulse(false), 650);
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/78 backdrop-blur-xs flex items-center justify-center p-2.5 md:p-5">
      <div className="w-full max-w-[1160px] h-[min(90vh,780px)] bg-[#0F131A] border border-[#2D3643] text-slate-100 flex flex-col overflow-hidden">
        {/* Clean Single-Row Multi-Tab Header */}
        <div className="px-4 py-2.5 bg-[#141922] border-b border-[#2D3643] flex flex-wrap items-center justify-between gap-3 shrink-0">
          {/* Multi-Tab Navigation */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setActiveTab('roster');
              }}
              className={`px-3.5 py-2 text-xs font-display font-bold border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                activeTab === 'roster'
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-[#0B0D10] text-slate-300 border-[#2D3643] hover:border-amber-400'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{language === 'id' ? 'Regu & Inventori' : 'Squad & Bag'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setActiveTab('scrap');
              }}
              className={`px-3.5 py-2 text-xs font-display font-bold border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                activeTab === 'scrap'
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-[#0B0D10] text-slate-300 border-[#2D3643] hover:border-amber-400'
              }`}
            >
              <Recycle className="w-3.5 h-3.5" />
              <span>{language === 'id' ? 'Bongkar (Scrap)' : 'Scrap Salvage'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setActiveTab('craft');
              }}
              className={`px-3.5 py-2 text-xs font-display font-bold border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                activeTab === 'craft'
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-[#0B0D10] text-slate-300 border-[#2D3643] hover:border-amber-400'
              }`}
            >
              <Hammer className="w-3.5 h-3.5" />
              <span>
                {language === 'id'
                  ? `Rakit & Blueprint (${unlockedBlueprints.length}/${getActiveCraftBlueprints().length})`
                  : `Craft & Blueprints (${unlockedBlueprints.length}/${getActiveCraftBlueprints().length})`}
              </span>
            </button>
          </div>

          {/* Right Credits + Close */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-1.5 text-xs font-mono-tabular text-amber-300 tabular-nums">
              <Coins className="w-3.5 h-3.5 text-amber-400" />
              <span className="font-bold">{playerCredits} CR</span>
            </div>

            {activeTab === 'roster' && (
              <button
                type="button"
                onClick={() => {
                  soundFX.playRecharge();
                  onHealAllDev();
                }}
                className="px-2.5 py-1.5 text-[11px] font-mono-tabular bg-[#0B0D10] border border-emerald-500/45 text-emerald-300 hover:bg-emerald-500/15 whitespace-nowrap"
              >
                {language === 'id' ? 'Pulih HP (Dev)' : 'Heal All (Dev)'}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onClose();
              }}
              className="p-1.5 bg-[#0B0D10] border border-[#2D3643] hover:border-amber-400 text-slate-300"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ================================================================= */}
        {/* TAB 1: REGU & INVENTORI (WITH 2D-BAKED 3D CHARACTERS & WEAPONS)   */}
        {/* ================================================================= */}
        {activeTab === 'roster' && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Squad Member Selector Strip with Baked 3D Portraits */}
            <div className="px-4 py-2.5 bg-[#11161F] border-b border-[#2D3643] grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0">
              {squad.map((m) => {
                const isSelected = m.id === member.id;
                const wpn = getWeaponDef(m.equippedWeaponId);
                const hpPct = Math.round((m.hp / m.maxHp) * 100);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setActiveMemberId(m.id);
                    }}
                    className={`text-left px-3 py-2 border flex items-center gap-3 transition-colors ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-400 text-slate-100'
                        : 'bg-[#0B0D10] border-[#2D3643] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <div className="w-12 h-12 bg-[#141A24] border border-white/10 flex items-center justify-center shrink-0">
                      <BakedThumb objectId={m.objectId} alt={m.name} sizeClass="w-11 h-11" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-display text-xs font-bold truncate">{m.name}</span>
                        <span className="text-[10px] font-mono-tabular text-amber-300 shrink-0">
                          {m.isProtagonist ? 'PLAYER' : 'AI'}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 bg-[#14181F] border border-white/10">
                        <div
                          className={`h-full ${
                            hpPct <= 35 ? 'bg-red-500' : 'bg-emerald-400'
                          }`}
                          style={{ width: `${hpPct}%` }}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[10px] font-mono-tabular text-slate-400">
                        <span className="tabular-nums text-emerald-300">
                          HP {m.hp}/{m.maxHp}
                        </span>
                        <span className="truncate">
                          {language === 'id' ? wpn.nameId : wpn.nameEn}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 2-Column Body: Character Sheet Left | Inventory Right */}
            <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#2D3643]">
              {/* LEFT: 3D-Baked Portrait + Equipped Weapon + Attributes/Skills */}
              <section className="lg:col-span-6 p-4 md:p-5 space-y-4 bg-[#0D1117]">
                {/* Character Showcase Header */}
                <div className="flex items-center gap-4 pb-4 border-b border-[#222936]">
                  <div className="w-24 h-24 md:w-28 md:h-28 bg-[radial-gradient(circle_at_50%_75%,rgba(245,158,11,0.16),rgba(11,13,16,0.95)_70%)] border border-amber-500/35 flex items-center justify-center shrink-0">
                    <BakedThumb
                      objectId={member.objectId}
                      alt={member.name}
                      sizeClass="w-24 h-24 md:w-26 md:h-26"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-lg font-bold text-slate-100 truncate">
                        {member.name}
                      </h3>
                      <span className="text-xs font-mono-tabular text-sky-300 tabular-nums shrink-0">
                        AP {member.maxAp}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400">
                      {language === 'id' ? member.roleId : member.roleEn} · {member.sex} ·{' '}
                      {member.age} thn
                    </div>
                    <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-tabular">
                      <span className="text-emerald-300 font-bold tabular-nums">
                        HP {member.hp}/{member.maxHp}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="text-sky-300 font-bold tabular-nums">
                        EXP {member.exp ?? 0}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="text-amber-300 tabular-nums">{member.credits} CR</span>
                    </div>
                  </div>
                </div>

                {/* Equipped Weapon Card with 2D-Baked 3D Weapon Render */}
                <div className="p-3 bg-[#131822] border border-[#2D3643] flex items-center gap-3.5">
                  <div className="w-16 h-16 bg-[#0B0D10] border border-amber-500/35 flex items-center justify-center shrink-0">
                    <BakedThumb
                      objectId={equippedWeapon.objectId}
                      alt={equippedWeapon.nameId}
                      sizeClass="w-14 h-14"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-amber-200 truncate">
                        {language === 'id' ? equippedWeapon.nameId : equippedWeapon.nameEn}
                      </span>
                      <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                        {equippedWeapon.skillReq} Lv.{member.skills[equippedWeapon.skillReq]}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono-tabular text-slate-300 tabular-nums">
                      <span>
                        DMG <strong className="text-slate-100">{equippedWeapon.damageMin}-{equippedWeapon.damageMax}</strong>
                      </span>
                      <span>
                        RNG <strong className="text-sky-300">{equippedWeapon.range}t</strong>
                      </span>
                      <span>
                        AP <strong className="text-amber-300">{equippedWeapon.apCost}</strong>
                      </span>
                      <span>
                        ACC <strong className="text-emerald-300">{equippedWeapon.accuracy}%</strong>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Compact Dual-Column Attributes & Skills */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <h4 className="text-[11px] font-mono-tabular font-bold text-amber-300 pb-1 border-b border-[#222936]">
                      {language === 'id' ? 'Atribut Dasar' : 'Attributes'}
                    </h4>
                    <div className="divide-y divide-[#1A202B]">
                      {ATTRIBUTE_ORDER.map((key) => (
                        <div key={key} className="py-1 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono-tabular text-slate-300">
                            {ATTRIBUTE_LABELS[key][language].split(' ')[0]}
                          </span>
                          <MarsGaugeBar value={member.attributes[key]} max={20} tone="green" />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <h4 className="text-[11px] font-mono-tabular font-bold text-amber-300 pb-1 border-b border-[#222936]">
                      {language === 'id' ? 'Skill Pribadi' : 'Skills'}
                    </h4>
                    <div className="divide-y divide-[#1A202B]">
                      {SKILL_ORDER.map((key) => {
                        const isWpnSkill = equippedWeapon.skillReq === key;
                        return (
                          <div key={key} className="py-1 flex items-center justify-between gap-2">
                            <span
                              className={`text-[11px] font-mono-tabular ${
                                isWpnSkill ? 'text-amber-300 font-bold' : 'text-slate-300'
                              }`}
                            >
                              {SKILL_LABELS[key][language]}
                            </span>
                            <MarsGaugeBar
                              value={member.skills[key]}
                              max={10}
                              tone={isWpnSkill ? 'amber' : 'green'}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* AI Tactical Doctrine for Autonomous Squadmates */}
                {!member.isProtagonist && (
                  <div className="pt-2 border-t border-[#222936] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-mono-tabular text-slate-400 flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-sky-400" />
                      {language === 'id' ? 'Pola AI Battle:' : 'AI Doctrine:'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: 'aggressive', labelId: 'Agresif', labelEn: 'Aggressive' },
                          { id: 'balanced', labelId: 'Seimbang', labelEn: 'Balanced' },
                          { id: 'support', labelId: 'Support', labelEn: 'Support' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            soundFX.playClick();
                            onChangeDoctrine(member.id, opt.id);
                          }}
                          className={`px-2.5 py-1 text-xs font-mono-tabular border whitespace-nowrap transition-colors ${
                            member.aiDoctrine === opt.id
                              ? 'bg-sky-500/20 border-sky-400 text-sky-200 font-bold'
                              : 'bg-[#0B0D10] border-[#2D3643] text-slate-400 hover:border-slate-500'
                          }`}
                        >
                          {language === 'id' ? opt.labelId : opt.labelEn}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* RIGHT: Personal Inventory with 2D-Baked 3D Object Previews */}
              <section className="lg:col-span-6 p-4 md:p-5 flex flex-col gap-4 bg-[#0F131A]">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#222936]">
                  <h4 className="text-xs font-mono-tabular font-bold text-amber-300">
                    {language === 'id'
                      ? `Inventori ${member.name}`
                      : `${member.name} Inventory`}
                  </h4>
                  <span className="text-[11px] font-mono-tabular text-slate-400">
                    {member.inventory.length} {language === 'id' ? 'jenis objek' : 'items'}
                  </span>
                </div>

                {member.inventory.length === 0 ? (
                  <div className="p-6 bg-[#0B0D10] border border-[#222936] text-xs font-mono-tabular text-slate-500 text-center">
                    {language === 'id'
                      ? 'Tas kosong. Rakit senjata/item di tab Rakit atau ambil loot dari musuh.'
                      : 'Backpack is empty. Craft items or loot defeated enemies.'}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[390px] overflow-y-auto pr-1 crt-scroll">
                    {member.inventory.map((slot) => {
                      const def = BATTLE_ITEMS[slot.itemId];
                      if (!def) return null;
                      const isEquipped = member.equippedWeaponId === slot.itemId;
                      const isWeapon = def.category === 'weapon';
                      const healPreview =
                        def.category === 'item'
                          ? computeHealAmount(def, member.skills.medical)
                          : 0;

                      return (
                        <div
                          key={slot.itemId}
                          className={`p-2.5 bg-[#0B0D10] border flex items-center gap-3 transition-colors ${
                            isEquipped
                              ? 'border-amber-500/60 bg-amber-500/[0.06]'
                              : 'border-[#222936] hover:border-slate-600'
                          }`}
                        >
                          {/* 2D-Baked 3D Object Thumbnail */}
                          <div className="w-13 h-13 bg-[#141923] border border-white/10 flex items-center justify-center shrink-0">
                            <BakedThumb
                              objectId={def.objectId}
                              alt={def.nameId}
                              sizeClass="w-12 h-12"
                            />
                          </div>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xs font-display font-bold text-slate-100 truncate">
                                  {language === 'id' ? def.nameId : def.nameEn}
                                </span>
                                {isEquipped && (
                                  <span className="text-[10px] font-mono-tabular text-amber-300 shrink-0">
                                    · {language === 'id' ? 'Dipakai' : 'Equipped'}
                                  </span>
                                )}
                              </div>
                              <span className="text-xs font-mono-tabular text-emerald-300 font-bold tabular-nums shrink-0">
                                ×{slot.qty}
                              </span>
                            </div>

                            <div className="text-[11px] font-mono-tabular text-slate-400">
                              {isWeapon
                                ? `DMG ${def.damageMin}-${def.damageMax} · RNG ${def.range} · ${def.apCost}AP${
                                    def.aoeRadius > 0 ? ` · AoE ${def.aoeRadius}` : ''
                                  }`
                                : `${healPreview > 0 ? `+${healPreview} HP` : ''}${
                                    def.bonusAp > 0 ? ` +${def.bonusAp} AP` : ''
                                  }${def.restoreEnergy > 0 ? ` +${def.restoreEnergy} Wh` : ''} · ${def.apCost}AP`}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {isWeapon ? (
                                <button
                                  type="button"
                                  disabled={isEquipped}
                                  onClick={() => {
                                    soundFX.playClick();
                                    onEquipWeapon(member.id, slot.itemId);
                                  }}
                                  className={`px-2.5 py-1 text-[11px] font-mono-tabular border whitespace-nowrap ${
                                    isEquipped
                                      ? 'bg-amber-500/15 border-amber-400/40 text-amber-200 cursor-default'
                                      : 'bg-[#14181F] border-amber-500/60 text-amber-300 hover:bg-amber-500 hover:text-slate-950'
                                  }`}
                                >
                                  {isEquipped
                                    ? language === 'id'
                                      ? 'Terpasang'
                                      : 'Equipped'
                                    : language === 'id'
                                    ? 'Pakai'
                                    : 'Equip'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    soundFX.playHeal();
                                    onUseConsumable(member.id, slot.itemId);
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-mono-tabular border border-emerald-500/60 bg-[#14181F] text-emerald-300 hover:bg-emerald-500 hover:text-slate-950 whitespace-nowrap"
                                >
                                  {language === 'id' ? 'Gunakan' : 'Use'}
                                </button>
                              )}

                              {otherMembers.map((target) => (
                                <button
                                  key={target.id}
                                  type="button"
                                  onClick={() => {
                                    soundFX.playClick();
                                    onTransferItem(member.id, target.id, slot.itemId);
                                  }}
                                  className="px-2 py-1 text-[11px] font-mono-tabular bg-[#14181F] border border-[#2D3643] hover:border-sky-400 text-sky-300 whitespace-nowrap"
                                >
                                  → {target.name.split(' ')[0]}
                                </button>
                              ))}

                              <button
                                type="button"
                                onClick={() => {
                                  soundFX.playClick();
                                  setSelectedScrapEntry({
                                    memberId: member.id,
                                    itemId: slot.itemId,
                                  });
                                  setActiveTab('scrap');
                                }}
                                title={language === 'id' ? 'Bongkar jadi bahan baku' : 'Scrap to materials'}
                                className="px-2 py-1 text-[11px] font-mono-tabular bg-[#14181F] border border-[#2D3643] hover:border-amber-400 text-amber-300 flex items-center gap-1 whitespace-nowrap"
                              >
                                <Recycle className="w-3 h-3" />
                                <span>{language === 'id' ? 'Scrap' : 'Scrap'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  soundFX.playClick();
                                  onRemoveItem(member.id, slot.itemId);
                                }}
                                title={language === 'id' ? 'Buang 1' : 'Drop 1'}
                                className="ml-auto p-1 bg-[#14181F] border border-[#2D3643] hover:border-red-400 text-slate-400 hover:text-red-300"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Collapsible DEV Armory Drawer (keeps main inventory clean!) */}
                <div className="mt-auto pt-2 border-t border-[#222936]">
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setDevDrawerOpen((p) => !p);
                    }}
                    className="w-full py-1.5 flex items-center justify-between text-xs font-mono-tabular text-slate-400 hover:text-amber-300"
                  >
                    <span className="flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5 text-sky-400" />
                      {language === 'id'
                        ? `Gudang Engine DEV (Tambah Objek Uji → ${member.name.split(' ')[0]})`
                        : `Engine DEV Armory (Add Test Items → ${member.name.split(' ')[0]})`}
                    </span>
                    {devDrawerOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {devDrawerOpen && (
                    <div className="mt-2 space-y-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDevCat('weapon')}
                          className={`px-2.5 py-1 text-[11px] font-mono-tabular border ${
                            devCat === 'weapon'
                              ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                              : 'bg-[#0B0D10] text-slate-300 border-[#2D3643]'
                          }`}
                        >
                          {language === 'id' ? 'Senjata' : 'Weapons'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDevCat('item')}
                          className={`px-2.5 py-1 text-[11px] font-mono-tabular border ${
                            devCat === 'item'
                              ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                              : 'bg-[#0B0D10] text-slate-300 border-[#2D3643]'
                          }`}
                        >
                          {language === 'id' ? 'Item & Medis' : 'Items'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[160px] overflow-y-auto crt-scroll">
                        {(devCat === 'weapon' ? WEAPON_LIST : CONSUMABLE_LIST).map((entry) => (
                          <div
                            key={entry.id}
                            className="p-2 bg-[#0B0D10] border border-[#222936] flex items-center gap-2"
                          >
                            <BakedThumb
                              objectId={entry.objectId}
                              alt={entry.nameId}
                              sizeClass="w-9 h-9"
                            />
                            <span className="text-[11px] font-mono-tabular text-slate-200 truncate flex-1">
                              {language === 'id' ? entry.nameId : entry.nameEn}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                soundFX.playCraft();
                                onGrantFreeItem(member.id, entry.id);
                              }}
                              className="px-2 py-1 text-[10px] font-mono-tabular bg-emerald-500/15 border border-emerald-400/50 hover:bg-emerald-500 hover:text-slate-950 text-emerald-300 flex items-center gap-0.5 shrink-0"
                            >
                              <Plus className="w-3 h-3" />
                              <span>1</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: BONGKAR OBJEK (SCRAP) → BAHAN BAKU RAKIT                   */}
        {/* ================================================================= */}
        {activeTab === 'scrap' && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Material Stock Strip with 3D-Baked Material Thumbnails */}
            <div className="px-4 py-2.5 bg-[#11161F] border-b border-[#2D3643] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-3">
                {RAW_MATERIALS.map((mat) => {
                  const highlighted = recentGainMats.includes(mat.id);
                  return (
                    <div
                      key={mat.id}
                      className={`flex items-center gap-2 px-2.5 py-1 border transition-colors ${
                        highlighted
                          ? 'bg-emerald-500/20 border-emerald-400'
                          : 'bg-[#0B0D10] border-[#222936]'
                      }`}
                    >
                      <BakedThumb objectId={mat.id} alt={mat.nameId} sizeClass="w-7 h-7" />
                      <div className="text-[11px] font-mono-tabular leading-tight">
                        <div className="text-slate-400">
                          {language === 'id' ? mat.shortId : mat.shortEn}
                        </div>
                        <div className={`font-bold tabular-nums ${mat.accentClass}`}>
                          {materials[mat.id] ?? 0}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  soundFX.playCraft();
                  onGrantFreeMaterialsDev();
                }}
                className="px-2.5 py-1.5 text-[11px] font-mono-tabular bg-[#0B0D10] border border-sky-500/45 text-sky-300 hover:bg-sky-500/15 whitespace-nowrap"
              >
                {language === 'id' ? '+ Bahan Uji (Dev)' : '+ Test Materials (Dev)'}
              </button>
            </div>

            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#2D3643] overflow-y-auto">
              {/* Left: Squad Items Available to Scrap */}
              <section className="lg:col-span-5 p-4 bg-[#0D1117] flex flex-col gap-3 min-h-0">
                <div className="flex items-center justify-between text-xs font-mono-tabular pb-1.5 border-b border-[#222936]">
                  <span className="text-amber-300 font-bold">
                    {language === 'id' ? 'Pilih Objek untuk Dibongkar' : 'Select Object to Scrap'}
                  </span>
                  <span className="text-slate-500">{allScrappableEntries.length}</span>
                </div>

                {allScrappableEntries.length === 0 ? (
                  <div className="p-6 text-center text-xs font-mono-tabular text-slate-500 border border-[#222936] bg-[#0B0D10]">
                    {language === 'id'
                      ? 'Tidak ada senjata atau item di tas regu.'
                      : 'No weapons or items available to dismantle.'}
                  </div>
                ) : (
                  <div className="space-y-1.5 overflow-y-auto pr-1 crt-scroll">
                    {allScrappableEntries.map((entry) => {
                      const def = BATTLE_ITEMS[entry.itemId];
                      if (!def) return null;
                      const isSel =
                        activeScrapTarget?.memberId === entry.memberId &&
                        activeScrapTarget?.itemId === entry.itemId;
                      return (
                        <button
                          key={`${entry.memberId}_${entry.itemId}`}
                          type="button"
                          onClick={() => {
                            soundFX.playClick();
                            setSelectedScrapEntry({
                              memberId: entry.memberId,
                              itemId: entry.itemId,
                            });
                          }}
                          className={`w-full text-left p-2 border flex items-center gap-3 transition-colors ${
                            isSel
                              ? 'bg-amber-500/15 border-amber-400'
                              : 'bg-[#0B0D10] border-[#222936] hover:border-slate-500'
                          }`}
                        >
                          <div className="w-11 h-11 bg-[#141923] border border-white/10 flex items-center justify-center shrink-0">
                            <BakedThumb
                              objectId={def.objectId}
                              alt={def.nameId}
                              sizeClass="w-10 h-10"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-display font-bold text-slate-100 truncate">
                              {language === 'id' ? def.nameId : def.nameEn}
                            </div>
                            <div className="text-[11px] font-mono-tabular text-slate-400">
                              {entry.memberName}
                              {entry.isEquipped
                                ? ` · ${language === 'id' ? 'Dipakai' : 'Equipped'}`
                                : ''}
                            </div>
                          </div>
                          <span className="text-xs font-mono-tabular text-emerald-300 font-bold tabular-nums shrink-0">
                            ×{entry.qty}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Right: Visual Salvage Workbench Stage */}
              <section className="lg:col-span-7 p-6 bg-[#0F131A] flex flex-col items-center justify-center gap-6">
                {activeScrapTarget && BATTLE_ITEMS[activeScrapTarget.itemId] ? (
                  (() => {
                    const def = BATTLE_ITEMS[activeScrapTarget.itemId];
                    const yields = getScrapYield(activeScrapTarget.itemId);
                    return (
                      <>
                        <div className="text-center space-y-1">
                          <div className="font-display text-base font-bold text-slate-100">
                            {language === 'id' ? def.nameId : def.nameEn}
                          </div>
                          <div className="text-xs font-mono-tabular text-slate-400">
                            {language === 'id'
                              ? `Milik ${activeScrapTarget.memberName} · Tersedia ×${activeScrapTarget.qty}`
                              : `Carried by ${activeScrapTarget.memberName} · Qty ×${activeScrapTarget.qty}`}
                          </div>
                        </div>

                        {/* Visual Object -> Arrow -> Raw Materials Flow */}
                        <div className="w-full max-w-[540px] p-5 bg-[#0B0D10] border border-[#2D3643] flex flex-col sm:flex-row items-center justify-center gap-5">
                          <div className="w-32 h-32 bg-[radial-gradient(circle_at_50%_60%,rgba(245,158,11,0.18),transparent_70%)] border border-amber-500/35 flex items-center justify-center shrink-0">
                            <BakedThumb
                              objectId={def.objectId}
                              alt={def.nameId}
                              sizeClass="w-28 h-28"
                            />
                          </div>

                          <ArrowRight className="w-6 h-6 text-amber-400 shrink-0 rotate-90 sm:rotate-0" />

                          <div className="flex flex-wrap items-center justify-center gap-2.5">
                            {yields.map((y) => {
                              const mat = RAW_MATERIAL_MAP[y.materialId];
                              return (
                                <div
                                  key={y.materialId}
                                  className="px-3 py-2.5 bg-[#141923] border border-emerald-500/35 flex flex-col items-center gap-1 min-w-[92px]"
                                >
                                  <BakedThumb
                                    objectId={mat.id}
                                    alt={mat.nameId}
                                    sizeClass="w-12 h-12"
                                  />
                                  <span className="text-[11px] font-mono-tabular text-slate-300">
                                    {language === 'id' ? mat.shortId : mat.shortEn}
                                  </span>
                                  <span className="text-xs font-mono-tabular font-bold text-emerald-300 tabular-nums">
                                    +{y.qty}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {activeScrapTarget.isEquipped && activeScrapTarget.qty === 1 && (
                          <div className="text-xs font-mono-tabular text-amber-300">
                            {language === 'id'
                              ? 'Catatan: Senjata ini sedang dipakai — membongkarnya akan otomatis mengganti ke senjata lain / Tinju.'
                              : 'Note: Currently equipped — dismantling will auto-switch to another weapon or Fists.'}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            triggerScrap(activeScrapTarget.memberId, activeScrapTarget.itemId)
                          }
                          className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-sm font-bold flex items-center gap-2 transition-colors"
                        >
                          <Recycle className="w-4 h-4" />
                          <span>
                            {language === 'id'
                              ? 'Bongkar 1× Jadi Bahan Baku'
                              : 'Scrap 1× into Materials'}
                          </span>
                        </button>
                      </>
                    );
                  })()
                ) : (
                  <div className="text-xs font-mono-tabular text-slate-500">
                    {language === 'id'
                      ? 'Pilih objek di sebelah kiri untuk membongkarnya.'
                      : 'Select an object on the left to salvage materials.'}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 3: RAKIT & BLUEPRINT (SIMPLE, TACTILE, BLUEPRINT-GATED)       */}
        {/* ================================================================= */}
        {activeTab === 'craft' && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Compact Material Stock & Filter Bar */}
            <div className="px-4 py-2 bg-[#11161F] border-b border-[#2D3643] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                {RAW_MATERIALS.map((mat) => (
                  <div
                    key={mat.id}
                    className="flex items-center gap-1.5 px-2 py-1 bg-[#0B0D10] border border-[#222936]"
                  >
                    <BakedThumb objectId={mat.id} alt={mat.nameId} sizeClass="w-6 h-6" />
                    <span className="text-[11px] font-mono-tabular text-slate-400 hidden sm:inline">
                      {language === 'id' ? mat.shortId : mat.shortEn}
                    </span>
                    <span className={`text-xs font-mono-tabular font-bold tabular-nums ${mat.accentClass}`}>
                      {materials[mat.id] ?? 0}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'all', idLabel: 'Semua', enLabel: 'All' },
                    { id: 'unlocked', idLabel: 'Terbuka', enLabel: 'Unlocked' },
                    { id: 'locked', idLabel: 'Terkunci', enLabel: 'Locked' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setBpFilter(f.id);
                    }}
                    className={`px-2.5 py-1 text-[11px] font-mono-tabular border whitespace-nowrap transition-colors ${
                      bpFilter === f.id
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200 font-bold'
                        : 'bg-[#0B0D10] border-[#2D3643] text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    {language === 'id' ? f.idLabel : f.enLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#2D3643] overflow-y-auto">
              {/* Left: Visual Blueprint Card Grid */}
              <section className="lg:col-span-6 p-4 bg-[#0D1117] overflow-y-auto crt-scroll">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredBlueprints.map((bp) => {
                    const def = BATTLE_ITEMS[bp.resultItemId];
                    if (!def) return null;
                    const unlocked = unlockedSet.has(bp.id);
                    const craftable = unlocked && canAffordRecipe(materials, bp.ingredients);
                    const isSelected = selectedBlueprint?.id === bp.id;

                    return (
                      <button
                        key={bp.id}
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          setSelectedBpId(bp.id);
                        }}
                        className={`text-left p-2.5 border flex items-center gap-3 transition-colors ${
                          isSelected
                            ? unlocked
                              ? 'bg-amber-500/15 border-amber-400'
                              : 'bg-sky-500/15 border-sky-400'
                            : 'bg-[#0B0D10] border-[#222936] hover:border-slate-500'
                        }`}
                      >
                        <div
                          className={`w-15 h-15 border flex items-center justify-center shrink-0 relative ${
                            unlocked
                              ? 'bg-[#141923] border-white/10'
                              : 'bg-[#0B1726] border-sky-500/35'
                          }`}
                        >
                          <BakedThumb
                            objectId={def.objectId}
                            alt={def.nameId}
                            sizeClass="w-13 h-13"
                            blueprintLocked={!unlocked}
                          />
                          {!unlocked && (
                            <Lock className="w-3.5 h-3.5 text-sky-300 absolute bottom-1 right-1" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-display font-bold text-slate-100 truncate">
                              {language === 'id' ? def.nameId : def.nameEn}
                            </span>
                            {bp.resultQty > 1 && (
                              <span className="text-[10px] font-mono-tabular text-amber-300 font-bold shrink-0">
                                ×{bp.resultQty}
                              </span>
                            )}
                          </div>

                          <div className="text-[11px] font-mono-tabular">
                            {unlocked ? (
                              <span
                                className={
                                  craftable ? 'text-emerald-300 font-semibold' : 'text-slate-400'
                                }
                              >
                                {craftable
                                  ? language === 'id'
                                    ? 'Siap Rakit'
                                    : 'Ready to Craft'
                                  : language === 'id'
                                  ? 'Bahan Kurang'
                                  : 'Need Materials'}
                              </span>
                            ) : bp.source === 'shop' && bp.shopPrice ? (
                              <span className="text-amber-300">
                                {language === 'id' ? `Beli · ${bp.shopPrice} CR` : `Buy · ${bp.shopPrice} CR`}
                              </span>
                            ) : (
                              <span className="text-sky-300 truncate block">
                                {language === 'id' ? bp.sourceLabelId : bp.sourceLabelEn}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Right: Sleek Blueprint Assembly Stage */}
              <section className="lg:col-span-6 p-5 bg-[#0F131A] flex flex-col justify-between gap-4">
                {selectedBlueprint && selectedBpResultDef ? (
                  <>
                    {/* Holographic Pedestal Preview */}
                    <div
                      className={`p-5 border relative flex flex-col items-center text-center gap-3 transition-colors ${
                        justCraftedPulse
                          ? 'bg-emerald-500/15 border-emerald-400'
                          : selectedBpUnlocked
                          ? 'bg-[#0B0F17] border-[#2D3643]'
                          : 'bg-[#081321] border-sky-500/40'
                      }`}
                    >
                      <div className="text-[11px] font-mono-tabular text-slate-400">
                        {selectedBpUnlocked
                          ? language === 'id'
                            ? `Blueprint Tier ${selectedBlueprint.tier} · Terbuka`
                            : `Tier ${selectedBlueprint.tier} Blueprint · Unlocked`
                          : language === 'id'
                          ? `Blueprint Tier ${selectedBlueprint.tier} · Terkunci`
                          : `Tier ${selectedBlueprint.tier} Blueprint · Locked`}
                      </div>

                      <div
                        className={`w-36 h-36 flex items-center justify-center transition-transform duration-300 ${
                          justCraftedPulse ? 'scale-110' : 'scale-100'
                        }`}
                      >
                        <BakedThumb
                          objectId={selectedBpResultDef.objectId}
                          alt={selectedBpResultDef.nameId}
                          sizeClass="w-34 h-34"
                          blueprintLocked={!selectedBpUnlocked}
                        />
                      </div>

                      <div>
                        <h3 className="font-display text-lg font-bold text-slate-100">
                          {language === 'id'
                            ? selectedBpResultDef.nameId
                            : selectedBpResultDef.nameEn}
                          {selectedBlueprint.resultQty > 1 ? ` ×${selectedBlueprint.resultQty}` : ''}
                        </h3>
                        <p className="text-xs text-slate-400 mt-1 max-w-md">
                          {language === 'id'
                            ? selectedBpResultDef.descriptionId
                            : selectedBpResultDef.descriptionEn}
                        </p>
                      </div>

                      {/* Quick Parameter Line */}
                      <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-mono-tabular text-slate-300 pt-1">
                        {selectedBpResultDef.category === 'weapon' ? (
                          <>
                            <span className="flex items-center gap-1">
                              <Swords className="w-3.5 h-3.5 text-amber-400" />
                              DMG {selectedBpResultDef.damageMin}-{selectedBpResultDef.damageMax}
                            </span>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span>RNG {selectedBpResultDef.range}t</span>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span>{selectedBpResultDef.apCost} AP</span>
                            {selectedBpResultDef.aoeRadius > 0 && (
                              <>
                                <span aria-hidden="true" className="text-slate-600">·</span>
                                <span className="text-orange-300">
                                  AoE {selectedBpResultDef.aoeRadius}
                                </span>
                              </>
                            )}
                          </>
                        ) : (
                          <>
                            {selectedBpResultDef.healHp > 0 && (
                              <span className="text-emerald-300">
                                +{selectedBpResultDef.healHp} HP
                              </span>
                            )}
                            {selectedBpResultDef.bonusAp > 0 && (
                              <span className="text-amber-300">
                                +{selectedBpResultDef.bonusAp} AP
                              </span>
                            )}
                            {selectedBpResultDef.restoreEnergy > 0 && (
                              <span className="text-sky-300">
                                +{selectedBpResultDef.restoreEnergy} Wh
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Ingredients Required */}
                    <div className="space-y-2">
                      <div className="text-xs font-mono-tabular text-slate-400">
                        {language === 'id' ? 'Bahan Baku Dibutuhkan' : 'Required Materials'}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {selectedBlueprint.ingredients.map((ing) => {
                          const mat = RAW_MATERIAL_MAP[ing.materialId];
                          const have = materials[ing.materialId] ?? 0;
                          const enough = have >= ing.qty;
                          return (
                            <div
                              key={ing.materialId}
                              className={`p-2 border flex items-center gap-2.5 ${
                                enough
                                  ? 'bg-[#0B0D10] border-emerald-500/35'
                                  : 'bg-[#190F12] border-red-500/40'
                              }`}
                            >
                              <BakedThumb objectId={mat.id} alt={mat.nameId} sizeClass="w-9 h-9" />
                              <div className="min-w-0">
                                <div className="text-[11px] font-mono-tabular text-slate-300 truncate">
                                  {language === 'id' ? mat.shortId : mat.shortEn}
                                </div>
                                <div
                                  className={`text-xs font-mono-tabular font-bold tabular-nums ${
                                    enough ? 'text-emerald-300' : 'text-red-400'
                                  }`}
                                >
                                  {have} / {ing.qty}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Bottom Action: Craft OR Buy/Unlock Blueprint */}
                    {selectedBpUnlocked ? (
                      <div className="pt-3 border-t border-[#222936] flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-1.5 text-xs font-mono-tabular">
                          <span className="text-slate-400">
                            {language === 'id' ? 'Masuk ke:' : 'Give to:'}
                          </span>
                          {squad.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                soundFX.playClick();
                                setCraftRecipientId(m.id);
                              }}
                              className={`px-2 py-1 border text-[11px] whitespace-nowrap ${
                                craftRecipientId === m.id
                                  ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-bold'
                                  : 'bg-[#0B0D10] border-[#2D3643] text-slate-400 hover:border-slate-500'
                              }`}
                            >
                              {m.name.split(' ')[0]}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          disabled={!canCraftSelected}
                          onClick={triggerCraft}
                          className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-35 text-slate-950 font-display text-sm font-bold flex items-center gap-2 whitespace-nowrap transition-colors"
                        >
                          <Hammer className="w-4 h-4" />
                          <span>{language === 'id' ? 'Rakit Sekarang' : 'Assemble Now'}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="p-3.5 bg-[#0B1420] border border-sky-500/40 flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="text-xs font-display font-bold text-sky-300 flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5" />
                            <span>
                              {language === 'id' ? 'Blueprint Belum Dimiliki' : 'Blueprint Locked'}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono-tabular text-slate-300">
                            {language === 'id'
                              ? `Sumber: ${selectedBlueprint.sourceLabelId}`
                              : `Source: ${selectedBlueprint.sourceLabelEn}`}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {selectedBlueprint.source === 'shop' && selectedBlueprint.shopPrice ? (
                            <button
                              type="button"
                              disabled={playerCredits < selectedBlueprint.shopPrice}
                              onClick={() => {
                                soundFX.playCoinPickup();
                                onBuyBlueprint(selectedBlueprint.id);
                              }}
                              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-35 text-slate-950 font-display text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              <span>
                                {language === 'id'
                                  ? `Beli (${selectedBlueprint.shopPrice} CR)`
                                  : `Buy (${selectedBlueprint.shopPrice} CR)`}
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                soundFX.playScan();
                                onUnlockBlueprintDev(selectedBlueprint.id);
                              }}
                              className="px-3.5 py-2 bg-sky-500/20 border border-sky-400 hover:bg-sky-500 hover:text-slate-950 text-sky-200 font-mono-tabular text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                            >
                              <Unlock className="w-3.5 h-3.5" />
                              <span>
                                {language === 'id' ? 'Buka (Engine Dev)' : 'Unlock (Engine Dev)'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-xs text-slate-500 py-12 text-center">
                    {language === 'id'
                      ? 'Belum ada blueprint aktif di proyek ini.'
                      : 'No active blueprints in this project yet.'}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
