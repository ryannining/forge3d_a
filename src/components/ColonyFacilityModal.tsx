import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Beer,
  Check,
  Coins,
  Crosshair,
  FileCode2,
  Hammer,
  Heart,
  Lock,
  Shield,
  ShoppingBag,
  Sparkles,
  Swords,
  UserPlus,
  X,
} from 'lucide-react';
import { BATTLE_ITEMS, SquadMemberState, WeaponDef } from '../engine/battleSystem';
import {
  CLINIC_FULL_HEAL_COST,
  ColonyFacilityDef,
  ColonyFacilityKind,
  TRAINING_COURSES,
  getActiveCurrencyUnit,
  getActiveRecruitCandidates,
  getItemSellPrice,
  getPrimaryFacilities,
  getSupplyShopCatalog,
  getTrainingRequirement,
  getWeaponShopCatalog,
  type RecruitCandidate,
} from '../engine/colonyFacilities';
import { RAW_MATERIAL_MAP, getActiveCraftBlueprints } from '../engine/craftingEngine';
import { getBakedObjectThumbnail } from '../engine/objectThumbnailBaker';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';

interface ColonyFacilityModalProps {
  language: Language;
  facility: ColonyFacilityDef;
  allowFacilitySwitch?: boolean;
  squad: SquadMemberState[];
  unlockedBlueprints: string[];
  onSwitchFacility?: (next: ColonyFacilityDef) => void;
  onBuyItem: (itemId: string, recipientId: SquadMemberState['id'], price: number) => void;
  onSellItem: (memberId: SquadMemberState['id'], itemId: string, sellPrice: number) => void;
  onClinicHealSquad: (cost: number) => void;
  onBuyBlueprint: (blueprintId: string) => void;
  onOpenCraftBench: () => void;
  onTrainStat: (memberId: SquadMemberState['id'], courseId: string) => void;
  onGrantDevExp: (memberId: SquadMemberState['id'], amount: number) => void;
  /** Hire a Bar candidate into the next free squad slot (deducts credits). */
  onRecruit: (candidate: RecruitCandidate) => void;
  /** Dismiss a non-player squad member (refunds a small severance). */
  onFire: (memberId: SquadMemberState['id']) => void;
  /** Maximum squad size (player included). */
  squadMax: number;
  onClose: () => void;
}

const BakedThumb: React.FC<{ objectId: string; alt: string; className?: string }> = ({
  objectId,
  alt,
  className = 'w-14 h-14',
}) => {
  const src = useMemo(() => getBakedObjectThumbnail(objectId), [objectId]);
  if (!src) {
    return (
      <div
        className={`${className} bg-[#0B0D10] border border-[#262E3A] flex items-center justify-center text-[10px] font-mono-tabular text-slate-500`}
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
      className={`${className} object-contain select-none`}
    />
  );
};

const FACILITY_ICONS: Record<ColonyFacilityKind, React.ReactNode> = {
  weapon_shop: <Swords className="w-3.5 h-3.5" />,
  supply_shop: <Heart className="w-3.5 h-3.5" />,
  blueprint_shop: <FileCode2 className="w-3.5 h-3.5" />,
  training_hall: <Crosshair className="w-3.5 h-3.5" />,
  bar: <Beer className="w-3.5 h-3.5" />,
};

export const ColonyFacilityModal: React.FC<ColonyFacilityModalProps> = ({
  language,
  facility,
  allowFacilitySwitch = true,
  squad,
  unlockedBlueprints,
  onSwitchFacility,
  onBuyItem,
  onSellItem,
  onClinicHealSquad,
  onBuyBlueprint,
  onOpenCraftBench,
  onTrainStat,
  onGrantDevExp,
  onRecruit,
  onFire,
  squadMax,
  onClose,
}) => {
  const [recipientId, setRecipientId] = useState<SquadMemberState['id']>('player');
  const [tradeMode, setTradeMode] = useState<'buy' | 'sell'>('buy');
  const [trainMemberId, setTrainMemberId] = useState<SquadMemberState['id']>('player');

  useEffect(() => {
    setTradeMode('buy');
  }, [facility.kind]);

  const credits = squad[0]?.credits ?? 0;
  const currencyUnit = getActiveCurrencyUnit();
  const primaryFacilities = getPrimaryFacilities();
  const recruitCandidates = getActiveRecruitCandidates();
  const recipient = squad.find((m) => m.id === recipientId) ?? squad[0];
  const trainee = squad.find((m) => m.id === trainMemberId) ?? squad[0];
  const anyInjured = squad.some((m) => m.hp < m.maxHp);

  const shopCatalog = facility.kind === 'weapon_shop' ? getWeaponShopCatalog() : getSupplyShopCatalog();

  const sellableEntries = useMemo(() => {
    const targetCat = facility.kind === 'weapon_shop' ? 'weapon' : 'item';
    const list: {
      memberId: SquadMemberState['id'];
      memberName: string;
      itemId: string;
      qty: number;
      sellPrice: number;
      isEquipped: boolean;
    }[] = [];
    for (const m of squad) {
      for (const slot of m.inventory) {
        const def = BATTLE_ITEMS[slot.itemId];
        if (!def || def.category !== targetCat || slot.qty <= 0) continue;
        list.push({
          memberId: m.id,
          memberName: m.name,
          itemId: slot.itemId,
          qty: slot.qty,
          sellPrice: getItemSellPrice(slot.itemId),
          isEquipped: m.equippedWeaponId === slot.itemId && slot.qty === 1,
        });
      }
    }
    return list;
  }, [squad, facility.kind]);

  const activeBlueprints = getActiveCraftBlueprints();
  const shopBlueprints = useMemo(
    () => activeBlueprints.filter((bp) => bp.source === 'shop'),
    [activeBlueprints]
  );
  const fieldBlueprints = useMemo(
    () => activeBlueprints.filter((bp) => bp.source !== 'shop' && bp.source !== 'starter'),
    [activeBlueprints]
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-2.5 md:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          soundFX.playClick();
          onClose();
        }
      }}
    >
      <div className="w-full max-w-5xl max-h-[92vh] bg-[#0E1117] border border-[#2D3643] flex flex-col overflow-hidden shadow-2xl">
        {/* Top Bar: Facility Title + Wallet + Close */}
        <div className="px-4 md:px-5 py-3 bg-[#14181F] border-b border-[#2D3643] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 bg-[#0B0D10] border shrink-0 flex items-center justify-center overflow-hidden"
              style={{ borderColor: facility.accentHex }}
            >
              <BakedThumb
                objectId={facility.keeperObjectId}
                alt={facility.keeperNameId}
                className="w-10 h-10"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="text-[10px] font-mono-tabular font-bold uppercase px-1.5 py-0.5 border"
                  style={{
                    color: facility.accentHex,
                    borderColor: `${facility.accentHex}70`,
                    backgroundColor: `${facility.accentHex}18`,
                  }}
                >
                  {language === 'id' ? facility.shortLabelId : facility.shortLabelEn}
                </span>
                <h2 className="font-display font-bold text-sm md:text-base text-slate-100 truncate">
                  {language === 'id' ? facility.nameId : facility.nameEn}
                </h2>
              </div>
              <div className="text-[11px] text-slate-400 truncate mt-0.5">
                {language === 'id' ? facility.keeperNameId : facility.keeperNameEn}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="px-3 py-1.5 bg-[#0B0D10] border border-amber-500/50 flex items-center gap-1.5 text-xs font-mono-tabular">
              <Coins className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-amber-300 font-bold tabular-nums">
                {credits} {currencyUnit}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onClose();
              }}
              className="px-2.5 py-1.5 bg-[#0B0D10] border border-[#2D3643] hover:border-amber-400 text-xs font-mono-tabular text-slate-300 flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>{language === 'id' ? 'Tutup' : 'Close'}</span>
            </button>
          </div>
        </div>

        {/* Quick Switcher across Hub Services (Recruit Hub, Armory, Supplies, Blueprints, Training) */}
        {allowFacilitySwitch && onSwitchFacility && (
          <div className="px-4 py-2 bg-[#11151C] border-b border-[#222935] flex items-center gap-1.5 overflow-x-auto">
            <span className="text-[10px] font-mono-tabular text-slate-500 uppercase mr-1 shrink-0">
              {language === 'id' ? 'Layanan:' : 'Services:'}
            </span>
            {primaryFacilities.map((fac) => {
              const active = fac.kind === facility.kind;
              return (
                <button
                  key={fac.buildingKey}
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    onSwitchFacility(fac);
                  }}
                  className={`px-2.5 py-1.5 text-xs font-display font-semibold border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                      : 'bg-[#14181F] text-slate-300 border-[#262E3A] hover:border-amber-400'
                  }`}
                >
                  {FACILITY_ICONS[fac.kind]}
                  <span>{language === 'id' ? fac.shortLabelId : fac.shortLabelEn}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Keeper Greeting Strip */}
        <div className="px-5 py-2.5 bg-[#0B0D10] border-b border-[#1E242E] text-xs text-slate-300 italic">
          "{language === 'id' ? facility.greetingId : facility.greetingEn}"
        </div>

        {/* Main Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 md:p-5 bg-[#0B0D10] space-y-4">
          {/* ================================================================ */}
          {/* BAR — RECRUIT & DISMISS SQUAD MEMBERS                            */}
          {/* ================================================================ */}
          {facility.kind === 'bar' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#14181F] border border-[#262E3A] p-3">
                <div className="text-xs text-slate-300">
                  <span className="font-display font-bold text-slate-100">
                    {language === 'id' ? 'Regu Aktif' : 'Active Squad'}
                  </span>{' '}
                  <span className="font-mono-tabular text-amber-300">
                    {squad.length}/{squadMax}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 max-w-md">
                  {language === 'id'
                    ? `Rekrut anggota baru dengan ${currencyUnit}. Anggota yang diberhentikan tidak kembali ke regu.`
                    : `Recruit new companions using ${currencyUnit}. Dismissed members leave the squad.`}
                </div>
              </div>

              {/* Current squad — dismiss (fire) non-player members */}
              <div className="space-y-2">
                <div className="text-[10px] font-mono-tabular text-slate-500 uppercase">
                  {language === 'id' ? 'Anggota Regu' : 'Current Members'}
                </div>
                {squad.map((m) => {
                  const isPlayer = m.id === 'player';
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 bg-[#14181F] border border-[#262E3A] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm text-slate-100 truncate">
                          {m.name}
                          {isPlayer && (
                            <span className="ml-2 text-[10px] text-amber-300 font-mono-tabular">
                              {language === 'id' ? 'Anda' : 'You'}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {(language === 'id' ? m.roleId : m.roleEn)}
                        </div>
                      </div>
                      {!isPlayer && (
                        <button
                          type="button"
                          onClick={() => {
                            soundFX.playWarning();
                            onFire(m.id);
                          }}
                          className="px-2.5 py-1.5 bg-red-500/15 border border-red-400/70 hover:bg-red-500 hover:text-slate-950 text-red-300 text-[11px] font-display font-bold shrink-0"
                        >
                          {language === 'id' ? 'Berhentikan' : 'Dismiss'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Recruit candidates */}
              <div className="space-y-2">
                <div className="text-[10px] font-mono-tabular text-slate-500 uppercase">
                  {language === 'id' ? 'Kandidat Rekrutan' : 'Available Recruits'}
                </div>
                {squad.length >= squadMax && (
                  <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-400/50 px-3 py-2">
                    {language === 'id'
                      ? 'Regu penuh. Berhentikan salah satu anggota untuk merekrut.'
                      : 'Squad full. Dismiss a member to recruit someone new.'}
                  </div>
                )}
                {recruitCandidates.map((c) => {
                  const alreadyHired = squad.some(
                    (m) => m.id === c.id || m.id.startsWith(`recruit_${c.id}_`) || m.name === c.name
                  );
                  const squadFull = squad.length >= squadMax;
                  const canAfford = credits >= c.hireCost;
                  const disabled = alreadyHired || squadFull || !canAfford;
                  return (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-3 bg-[#14181F] border border-[#262E3A] px-3 py-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <BakedThumb objectId={c.objectId} alt={c.name} className="w-12 h-12" />
                        <div className="min-w-0">
                          <div className="font-display font-bold text-sm text-slate-100 truncate">
                            {c.name}{' '}
                            <span className="text-[10px] text-slate-500 font-mono-tabular">
                              {c.sex === 'M' ? '♂' : '♀'} {c.age}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {language === 'id' ? c.roleId : c.roleEn}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {language === 'id' ? c.blurbId : c.blurbEn}
                          </div>
                          <div className="text-[10px] font-mono-tabular text-slate-400 mt-0.5">
                            HP {c.hp} · AP {c.ap}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <div className="flex items-center gap-1 text-amber-300 font-bold text-xs font-mono-tabular">
                          <Coins className="w-3.5 h-3.5 text-amber-400" />
                          {c.hireCost} {currencyUnit}
                        </div>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            soundFX.playCraft();
                            onRecruit(c);
                          }}
                          className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-35 disabled:cursor-not-allowed text-slate-950 text-[11px] font-display font-bold flex items-center gap-1"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          {alreadyHired
                            ? language === 'id'
                              ? 'Sudah Direkrut'
                              : 'Hired'
                            : language === 'id'
                            ? 'Rekrut'
                            : 'Recruit'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* ================================================================ */}
          {/* WEAPON SHOP & FOOD/MEDS SHOP                                     */}
          {(facility.kind === 'weapon_shop' || facility.kind === 'supply_shop') && (
            <>
              {/* Top Controls: Buy/Sell + Recipient Member Selector */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#14181F] border border-[#262E3A] p-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setTradeMode('buy');
                    }}
                    className={`px-3 py-1.5 text-xs font-display font-bold border flex items-center gap-1.5 ${
                      tradeMode === 'buy'
                        ? 'bg-amber-500 text-slate-950 border-amber-300'
                        : 'bg-[#0B0D10] text-slate-300 border-[#2D3643] hover:border-amber-400'
                    }`}
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>
                      {facility.kind === 'weapon_shop'
                        ? language === 'id'
                          ? 'Beli Senjata'
                          : 'Buy Weapons'
                        : language === 'id'
                        ? 'Beli Makanan & Obat'
                        : 'Buy Food & Meds'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setTradeMode('sell');
                    }}
                    className={`px-3 py-1.5 text-xs font-display font-bold border flex items-center gap-1.5 ${
                      tradeMode === 'sell'
                        ? 'bg-sky-400 text-slate-950 border-sky-300'
                        : 'bg-[#0B0D10] text-slate-300 border-[#2D3643] hover:border-sky-400'
                    }`}
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>
                      {language === 'id'
                        ? `Jual Barang (${sellableEntries.length})`
                        : `Sell Items (${sellableEntries.length})`}
                    </span>
                  </button>
                </div>

                {tradeMode === 'buy' && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-mono-tabular text-slate-400">
                      {language === 'id' ? 'Masuk ke Tas:' : 'Deliver To:'}
                    </span>
                    {squad.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          setRecipientId(m.id);
                        }}
                        className={`px-2.5 py-1 text-[11px] font-mono-tabular border ${
                          recipientId === m.id
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-bold'
                            : 'bg-[#0B0D10] border-[#2D3643] text-slate-400 hover:border-slate-400'
                        }`}
                      >
                        {m.name.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Clinic Quick Squad Heal Banner (Food & Meds Shop only) */}
              {facility.kind === 'supply_shop' && (
                <div className="p-3.5 bg-[#101C1B] border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Heart className="w-5 h-5 text-emerald-400 shrink-0" />
                    <div>
                      <div className="font-display font-bold text-xs md:text-sm text-emerald-200">
                        {language === 'id'
                          ? 'Layanan Klinik Cepat — Pulihkan 100% HP Seluruh Regu'
                          : 'Rapid Medbay Treatment — Restore 100% Squad HP'}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-slate-400">
                        {squad.map((m) => `${m.name.split(' ')[0]} ${m.hp}/${m.maxHp}`).join(' · ')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!anyInjured || credits < CLINIC_FULL_HEAL_COST}
                    onClick={() => {
                      soundFX.playClick();
                      onClinicHealSquad(CLINIC_FULL_HEAL_COST);
                    }}
                    className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-display font-bold text-xs whitespace-nowrap"
                  >
                    {!anyInjured
                      ? language === 'id'
                        ? 'Semua HP Penuh'
                        : 'Squad Full HP'
                      : `${language === 'id' ? 'Pulihkan Regu' : 'Heal Squad'} · ${CLINIC_FULL_HEAL_COST} CR`}
                  </button>
                </div>
              )}

              {/* BUY GRID */}
              {tradeMode === 'buy' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {shopCatalog.map((entry) => {
                    const def = BATTLE_ITEMS[entry.itemId];
                    if (!def) return null;
                    const ownedQty =
                      recipient.inventory.find((s) => s.itemId === entry.itemId)?.qty ?? 0;
                    const canAfford = credits >= entry.price;
                    const isWeapon = def.category === 'weapon';
                    const wpn = isWeapon ? (def as WeaponDef) : null;

                    return (
                      <div
                        key={entry.itemId}
                        className="p-3.5 bg-[#14181F] border border-[#262E3A] hover:border-amber-500/50 transition-colors flex items-center gap-3.5"
                      >
                        <div className="w-16 h-16 bg-[#0B0D10] border border-[#262E3A] shrink-0 flex items-center justify-center p-1">
                          <BakedThumb
                            objectId={def.objectId}
                            alt={def.nameId}
                            className="w-14 h-14"
                          />
                        </div>

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-display font-bold text-sm text-slate-100 truncate">
                              {language === 'id' ? def.nameId : def.nameEn}
                            </h3>
                            <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 bg-[#0B0D10] border border-[#2D3643] text-sky-300 shrink-0">
                              {language === 'id' ? entry.tagId : entry.tagEn}
                            </span>
                          </div>

                          <p className="text-[11px] text-slate-400 line-clamp-2 leading-snug">
                            {language === 'id' ? def.descriptionId : def.descriptionEn}
                          </p>

                          {wpn && (
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-mono-tabular text-slate-300">
                              <span className="text-amber-300">
                                DMG {wpn.damageMin}-{wpn.damageMax}
                              </span>
                              <span>RNG {wpn.range}t</span>
                              <span>{wpn.apCost} AP</span>
                              <span>ACC {wpn.accuracy}%</span>
                              {wpn.aoeRadius > 0 && (
                                <span className="text-orange-300">AoE {wpn.aoeRadius}t</span>
                              )}
                            </div>
                          )}

                          <div className="pt-1 flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono-tabular text-slate-400">
                              {language === 'id' ? 'Dimiliki:' : 'Owned:'}{' '}
                              <strong className="text-slate-200">{ownedQty}</strong>
                            </span>
                            <button
                              type="button"
                              disabled={!canAfford}
                              onClick={() => {
                                soundFX.playClick();
                                onBuyItem(entry.itemId, recipient.id, entry.price);
                              }}
                              className={`px-3 py-1.5 text-xs font-display font-bold flex items-center gap-1.5 transition-colors ${
                                canAfford
                                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                  : 'bg-[#1C222D] text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              <span>{language === 'id' ? 'Beli' : 'Buy'}</span>
                              <span className="font-mono-tabular">· {entry.price} CR</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* SELL LIST */
                <div className="space-y-2">
                  {sellableEntries.length === 0 ? (
                    <div className="p-8 bg-[#14181F] border border-[#262E3A] text-center text-xs text-slate-400">
                      {language === 'id'
                        ? 'Tidak ada barang kategori ini di tas regu untuk dijual.'
                        : 'No items of this category in squad inventory to sell.'}
                    </div>
                  ) : (
                    sellableEntries.map((row) => {
                      const def = BATTLE_ITEMS[row.itemId];
                      if (!def) return null;
                      return (
                        <div
                          key={`${row.memberId}_${row.itemId}`}
                          className="p-3 bg-[#14181F] border border-[#262E3A] flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-12 h-12 bg-[#0B0D10] border border-[#262E3A] shrink-0 flex items-center justify-center p-1">
                              <BakedThumb
                                objectId={def.objectId}
                                alt={def.nameId}
                                className="w-10 h-10"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="font-display font-bold text-xs md:text-sm text-slate-100 truncate">
                                {language === 'id' ? def.nameId : def.nameEn}{' '}
                                <span className="text-amber-300 font-mono-tabular">×{row.qty}</span>
                              </div>
                              <div className="text-[11px] font-mono-tabular text-slate-400">
                                {row.memberName}
                                {row.isEquipped && (
                                  <span className="ml-2 text-amber-400">
                                    ({language === 'id' ? 'Sedang Dipakai' : 'Equipped'})
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              onSellItem(row.memberId, row.itemId, row.sellPrice);
                            }}
                            className="px-3 py-1.5 bg-sky-500/20 border border-sky-400 hover:bg-sky-400 hover:text-slate-950 text-sky-200 font-display font-bold text-xs whitespace-nowrap transition-colors"
                          >
                            {language === 'id' ? 'Jual 1' : 'Sell 1'} · +{row.sellPrice} CR
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </>
          )}

          {/* ================================================================ */}
          {/* BLUEPRINT SHOP                                                   */}
          {/* ================================================================ */}
          {facility.kind === 'blueprint_shop' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#14181F] border border-[#262E3A] p-3">
                <div className="text-xs text-slate-300">
                  {language === 'id'
                    ? 'Blueprint yang dibeli langsung permanen dan bisa dirakit kapan saja di Meja Rakit.'
                    : 'Purchased blueprints unlock permanently for crafting anytime at the Assembly Bench.'}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    onOpenCraftBench();
                  }}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Hammer className="w-3.5 h-3.5" />
                  <span>{language === 'id' ? 'Buka Meja Rakit' : 'Open Craft Bench'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {shopBlueprints.map((bp) => {
                  const def = BATTLE_ITEMS[bp.resultItemId];
                  if (!def) return null;
                  const owned = unlockedBlueprints.includes(bp.id);
                  const price = bp.shopPrice ?? 150;
                  const canAfford = credits >= price;

                  return (
                    <div
                      key={bp.id}
                      className={`p-3.5 border flex items-start gap-3.5 ${
                        owned
                          ? 'bg-[#10191D] border-emerald-500/40'
                          : 'bg-[#14181F] border-[#262E3A] hover:border-sky-400/60'
                      }`}
                    >
                      <div className="w-16 h-16 bg-[#09121B] border border-sky-500/40 shrink-0 flex items-center justify-center p-1 relative">
                        <BakedThumb
                          objectId={def.objectId}
                          alt={def.nameId}
                          className={`w-14 h-14 ${owned ? '' : 'opacity-90'}`}
                        />
                        {owned && (
                          <span className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-emerald-500 text-slate-950 flex items-center justify-center">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display font-bold text-sm text-sky-200 truncate">
                            BP: {language === 'id' ? def.nameId : def.nameEn}
                          </h3>
                          {bp.resultQty > 1 && (
                            <span className="text-[10px] font-mono-tabular text-amber-300 shrink-0">
                              ×{bp.resultQty}
                            </span>
                          )}
                        </div>

                        {/* Recipe materials preview */}
                        <div className="flex flex-wrap gap-1.5">
                          {bp.ingredients.map((ing) => {
                            const mat = RAW_MATERIAL_MAP[ing.materialId];
                            return (
                              <span
                                key={ing.materialId}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#0B0D10] border border-[#262E3A] text-[10px] font-mono-tabular text-slate-300"
                              >
                                <BakedThumb
                                  objectId={ing.materialId}
                                  alt={mat?.nameId ?? ing.materialId}
                                  className="w-4 h-4"
                                />
                                <span>
                                  {mat ? (language === 'id' ? mat.nameId : mat.nameEn) : ing.materialId} ×
                                  {ing.qty}
                                </span>
                              </span>
                            );
                          })}
                        </div>

                        <div className="pt-1 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono-tabular text-slate-400">
                            {owned
                              ? language === 'id'
                                ? 'Sudah Dimiliki'
                                : 'Unlocked'
                              : `${price} CR`}
                          </span>

                          {owned ? (
                            <span className="px-2.5 py-1 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-mono-tabular font-bold flex items-center gap-1">
                              <Check className="w-3 h-3" />
                              <span>{language === 'id' ? 'Terbuka' : 'Owned'}</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={!canAfford}
                              onClick={() => {
                                soundFX.playClick();
                                onBuyBlueprint(bp.id);
                              }}
                              className={`px-3 py-1.5 text-xs font-display font-bold ${
                                canAfford
                                  ? 'bg-sky-400 hover:bg-sky-300 text-slate-950'
                                  : 'bg-[#1C222D] text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              {language === 'id' ? `Beli · ${price} CR` : `Buy · ${price} CR`}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Field-Only Rare Blueprints Intel */}
              {fieldBlueprints.length > 0 && (
                <div className="bg-[#11151C] border border-[#262E3A] p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-display font-bold uppercase tracking-wider text-slate-300">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      {language === 'id'
                        ? 'Arsip Skema Langka (Tidak Dijual di Kota — Temukan di Lapangan)'
                        : 'Rare Frontier Blueprints (Not Sold in Town — Field Discovery Only)'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {fieldBlueprints.map((bp) => {
                      const def = BATTLE_ITEMS[bp.resultItemId];
                      if (!def) return null;
                      const owned = unlockedBlueprints.includes(bp.id);
                      return (
                        <div
                          key={bp.id}
                          className="px-3 py-2 bg-[#0B0D10] border border-[#222935] flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <BakedThumb
                              objectId={def.objectId}
                              alt={def.nameId}
                              className="w-8 h-8 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-display font-semibold text-slate-200 truncate">
                                {language === 'id' ? def.nameId : def.nameEn}
                              </div>
                              <div className="text-[10px] font-mono-tabular text-amber-300">
                                {language === 'id' ? bp.sourceLabelId : bp.sourceLabelEn}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-mono-tabular px-1.5 py-0.5 border shrink-0 ${
                              owned
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                : 'bg-[#14181F] border-[#2D3643] text-slate-400'
                            }`}
                          >
                            {owned
                              ? language === 'id'
                                ? 'Ditemukan'
                                : 'Found'
                              : language === 'id'
                              ? 'Terkunci'
                              : 'Locked'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {/* ================================================================ */}
          {/* COMBAT TRAINING HALL (CREDITS + EXP THRESHOLD)                   */}
          {/* ================================================================ */}
          {facility.kind === 'training_hall' && (
            <>
              {/* Squad Trainee Selector Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {squad.map((m) => {
                  const selected = m.id === trainee.id;
                  const expVal = m.exp ?? 0;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setTrainMemberId(m.id);
                      }}
                      className={`p-3 border text-left flex items-center gap-3 transition-colors ${
                        selected
                          ? 'bg-orange-500/15 border-orange-400'
                          : 'bg-[#14181F] border-[#262E3A] hover:border-slate-500'
                      }`}
                    >
                      <div className="w-12 h-12 bg-[#0B0D10] border border-[#2D3643] shrink-0 flex items-center justify-center overflow-hidden">
                        <BakedThumb objectId={m.objectId} alt={m.name} className="w-11 h-11" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-display font-bold text-xs text-slate-100 truncate">
                          {m.name}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-emerald-300">
                          HP {m.hp}/{m.maxHp}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-sky-300 font-bold flex items-center gap-1 mt-0.5">
                          <Award className="w-3 h-3 text-amber-400" />
                          <span>EXP: {expVal}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Trainee Status Strip + Engine Dev Test EXP Grant */}
              <div className="p-3 bg-[#14181F] border border-[#262E3A] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs font-mono-tabular">
                  <span className="text-slate-300">
                    {language === 'id' ? 'Peserta Latihan:' : 'Trainee:'}{' '}
                    <strong className="text-orange-300">{trainee.name}</strong>
                  </span>
                  <span className="text-slate-600">|</span>
                  <span className="text-sky-300 font-bold">
                    EXP {language === 'id' ? 'Tersedia' : 'Available'}: {trainee.exp ?? 0}
                  </span>
                  <span className="text-slate-600">|</span>
                  <span className="text-slate-400">
                    Total EXP: {trainee.totalExp ?? trainee.exp ?? 0}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    onGrantDevExp(trainee.id, 200);
                  }}
                  className="px-2.5 py-1 bg-sky-500/15 border border-sky-400/50 hover:bg-sky-500 hover:text-slate-950 text-sky-300 text-[11px] font-mono-tabular flex items-center gap-1 transition-colors"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>+200 EXP (Engine Dev)</span>
                </button>
              </div>

              {/* Training Courses Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {TRAINING_COURSES.map((course) => {
                  const req = getTrainingRequirement(trainee, course, credits);
                  const expDeficit = Math.max(0, req.reqExp - req.memberExp);
                  const crDeficit = Math.max(0, req.costCredits - credits);
                  const pct = Math.min(100, Math.round((req.currentLevel / req.maxLevel) * 100));

                  return (
                    <div
                      key={course.id}
                      className={`p-3.5 border flex flex-col justify-between gap-2.5 ${
                        req.canTrain
                          ? 'bg-[#14181F] border-orange-500/50'
                          : 'bg-[#11151C] border-[#262E3A]'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="text-[10px] font-mono-tabular font-bold px-1.5 py-0.5 border shrink-0"
                              style={{
                                color: course.accentHex,
                                borderColor: `${course.accentHex}70`,
                                backgroundColor: `${course.accentHex}18`,
                              }}
                            >
                              {language === 'id' ? course.categoryId : course.categoryEn}
                            </span>
                            <h3 className="font-display font-bold text-sm text-slate-100 truncate">
                              {language === 'id' ? course.nameId : course.nameEn}
                            </h3>
                          </div>

                          <div className="text-xs font-mono-tabular font-bold shrink-0 flex items-center gap-1">
                            <span className="text-slate-300">Lv.{req.currentLevel}</span>
                            {!req.isMaxed && (
                              <>
                                <ArrowRight className="w-3 h-3 text-amber-400" />
                                <span className="text-emerald-300">Lv.{req.nextLevel}</span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Level Progress Bar */}
                        <div className="w-full h-1.5 bg-[#0B0D10] overflow-hidden">
                          <div
                            className="h-full transition-all"
                            style={{ width: `${pct}%`, backgroundColor: course.accentHex }}
                          />
                        </div>

                        <p className="text-[11px] text-slate-400 leading-snug">
                          {language === 'id' ? course.benefitId : course.benefitEn}
                        </p>
                      </div>

                      {/* Cost + EXP Requirement Footer */}
                      <div className="pt-2 border-t border-[#1E242E] flex flex-wrap items-center justify-between gap-2">
                        {req.isMaxed ? (
                          <span className="text-xs font-mono-tabular text-emerald-400 font-bold">
                            {language === 'id' ? 'MAKSIMUM TERCAPAI' : 'MAX LEVEL REACHED'}
                          </span>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-tabular">
                              <span
                                className={`px-1.5 py-0.5 border ${
                                  req.canAffordExp
                                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                                    : 'bg-red-500/10 border-red-500/40 text-red-300'
                                }`}
                              >
                                EXP: {req.reqExp}
                                {!req.canAffordExp && ` (-${expDeficit})`}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 border ${
                                  req.canAffordCredits
                                    ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                                    : 'bg-red-500/10 border-red-500/40 text-red-300'
                                }`}
                              >
                                {req.costCredits} CR
                                {!req.canAffordCredits && ` (-${crDeficit})`}
                              </span>
                            </div>

                            <button
                              type="button"
                              disabled={!req.canTrain}
                              onClick={() => {
                                soundFX.playClick();
                                onTrainStat(trainee.id, course.id);
                              }}
                              className={`px-3 py-1.5 text-xs font-display font-bold flex items-center gap-1 transition-colors ${
                                req.canTrain
                                  ? 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                                  : 'bg-[#1C222D] text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              <Shield className="w-3.5 h-3.5" />
                              <span>{language === 'id' ? 'Latih (+1)' : 'Train (+1)'}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
