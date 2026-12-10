import React, { useState } from 'react';
import { BatteryCharging, Building2, Hammer, ShieldAlert, Users } from 'lucide-react';
import { PRIMUS_COLONY_IMAGE } from '../data/characters';
import { ITEMS } from '../data/itemsAndRecipes';
import { t } from '../i18n/translations';
import { GameState, ScrapId } from '../types/game';
import { getActiveParty, getMemberEffectiveMaxHp } from '../utils/gameLogic';
import { soundFX } from '../utils/sound';
import { CraftingPanel } from './CraftingPanel';

type HubTab = 'controller' | 'cantina' | 'workbench' | 'airlock';

interface PrimusHubProps {
  state: GameState;
  onAcceptWarrant: () => void;
  onPayDebt: () => void;
  onRecruit: (memberId: string) => void;
  onToggleSquadMember: (memberId: string) => void;
  onCraft: (recipeId: string) => void;
  onRechargeAtHub: (emergencyFree: boolean) => void;
  onBuySupply: (itemId: string) => void;
  onDescendSector: (sectorId: number) => void;
}

export const PrimusHub: React.FC<PrimusHubProps> = ({
  state,
  onAcceptWarrant,
  onPayDebt,
  onRecruit,
  onToggleSquadMember,
  onCraft,
  onRechargeAtHub,
  onBuySupply,
  onDescendSector,
}) => {
  const [activeTab, setActiveTab] = useState<HubTab>('controller');
  const lang = state.language;
  const activeParty = getActiveParty(state.party);
  const fullChargeCost = 20;

  const canEnterSector2 = state.quests.foundForemanLog || state.quests.controllerBriefed;
  const canEnterSector3 = state.quests.prosceniumDecoded;

  const controllerMessage = state.quests.coreStabilized
    ? t(lang, 'controllerDone')
    : state.quests.prosceniumDecoded
    ? t(lang, 'controllerProgress3')
    : state.quests.foundForemanLog
    ? t(lang, 'controllerProgress2')
    : state.quests.controllerBriefed
    ? t(lang, 'controllerProgress1')
    : t(lang, 'controllerBriefText');

  const navItems: { id: HubTab; label: string; icon: React.ReactNode }[] = [
    { id: 'controller', label: t(lang, 'areaController'), icon: <Building2 className="w-4 h-4" /> },
    { id: 'cantina', label: t(lang, 'areaCantina'), icon: <Users className="w-4 h-4" /> },
    { id: 'workbench', label: t(lang, 'areaWorkbench'), icon: <Hammer className="w-4 h-4" /> },
    { id: 'airlock', label: t(lang, 'areaAirlock'), icon: <BatteryCharging className="w-4 h-4" /> },
  ];

  const shopSupplies = ['scrap_battery', 'med_patch', 'salvaged_rivet_gun'];

  return (
    <div className="max-w-7xl w-full mx-auto p-4 md:p-6 space-y-6">
      {/* Colony Header Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-12 bg-[#14181F] border border-[#2D3643] overflow-hidden">
        <div className="lg:col-span-5 h-44 lg:h-auto relative bg-[#0B0D10]">
          <img
            src={PRIMUS_COLONY_IMAGE}
            alt="Primus Colony"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-transparent to-[#14181F]/80 hidden lg:block" />
        </div>
        <div className="lg:col-span-7 p-5 md:p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="text-xs font-mono-tabular text-amber-400">
              PRIMUS COLONY · SOL {state.sol} · {t(lang, 'partyLabel')}: {activeParty.length}/3
            </div>
            <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-100 mt-1">
              {t(lang, 'hubTitle')}
            </h1>
            <p className="text-sm text-slate-300 mt-1">{t(lang, 'hubSubtitle')}</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-[#2D3643]">
            {navItems.map((item) => {
              const selected = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    setActiveTab(item.id);
                  }}
                  className={`px-3 py-2.5 text-xs font-display font-semibold border flex items-center gap-2 transition-colors ${
                    selected
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-[#0B0D10] text-slate-200 border-[#2D3643] hover:border-amber-400'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Active Hub Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-[#14181F] border border-[#2D3643] p-5 md:p-6">
          {activeTab === 'controller' && (
            <div className="space-y-6">
              <div className="pb-4 border-b border-[#2D3643]">
                <div className="text-xs font-mono-tabular text-amber-400">
                  {t(lang, 'controllerName')}
                </div>
                <h2 className="font-display text-xl font-bold text-slate-100 mt-1">
                  {t(lang, 'areaController')}
                </h2>
              </div>

              <div className="p-5 bg-[#0B0D10] border border-[#2D3643] text-sm text-slate-200 leading-relaxed">
                {controllerMessage}
              </div>

              {/* Quest Progress Checklist */}
              <div className="space-y-2">
                <h3 className="text-xs font-mono-tabular text-slate-400">
                  {lang === 'id' ? 'Daftar Misi Utama' : 'Expedition Objectives'}
                </h3>
                <ul className="space-y-2 text-sm">
                  <li className="flex items-center justify-between p-3 bg-[#0B0D10] border border-[#2D3643]">
                    <span>
                      {lang === 'id'
                        ? '1. Terima surat tugas & uang muka dari Pengawas Vane'
                        : '1. Receive official warrant & advance from Controller Vane'}
                    </span>
                    <span className={`font-mono-tabular text-xs ${state.quests.controllerBriefed ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {state.quests.controllerBriefed ? 'DONE' : 'ACTIVE'}
                    </span>
                  </li>
                  <li className="flex items-center justify-between p-3 bg-[#0B0D10] border border-[#2D3643]">
                    <span>
                      {lang === 'id'
                        ? '2. Temukan Terminal Mandor di Sektor 1'
                        : '2. Locate the Foreman Terminal in Sector 1'}
                    </span>
                    <span className={`font-mono-tabular text-xs ${state.quests.foundForemanLog ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {state.quests.foundForemanLog ? 'DONE' : 'PENDING'}
                    </span>
                  </li>
                  <li className="flex items-center justify-between p-3 bg-[#0B0D10] border border-[#2D3643]">
                    <span>
                      {lang === 'id'
                        ? '3. Dekripsi Suar Utama Pos Proscenium di Sektor 2'
                        : '3. Decode Proscenium Central Beacon in Sector 2'}
                    </span>
                    <span className={`font-mono-tabular text-xs ${state.quests.prosceniumDecoded ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {state.quests.prosceniumDecoded ? 'DONE' : 'PENDING'}
                    </span>
                  </li>
                  <li className="flex items-center justify-between p-3 bg-[#0B0D10] border border-[#2D3643]">
                    <span>
                      {lang === 'id'
                        ? '4. Stabilkan Resonator Inti Obsidian di Sektor 3'
                        : '4. Stabilize the Obsidian Core Resonator in Sector 3'}
                    </span>
                    <span className={`font-mono-tabular text-xs ${state.quests.coreStabilized ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {state.quests.coreStabilized ? 'DONE' : 'PENDING'}
                    </span>
                  </li>
                </ul>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                {!state.quests.controllerBriefed && (
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playCraft();
                      onAcceptWarrant();
                    }}
                    className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm transition-colors"
                  >
                    {t(lang, 'claimAdvance')}
                  </button>
                )}

                {!state.quests.debtCleared && (
                  <button
                    type="button"
                    disabled={state.credits < 250}
                    onClick={() => {
                      soundFX.playVictory();
                      onPayDebt();
                    }}
                    className={`px-4 py-2.5 border font-display font-semibold text-sm transition-colors ${
                      state.credits >= 250
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        : 'border-[#2D3643] bg-[#0B0D10] text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {t(lang, 'payDebtBtn')}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    setActiveTab('airlock');
                  }}
                  className="px-4 py-2.5 border border-[#2D3643] bg-[#1C222B] hover:border-amber-400 text-slate-100 font-display font-semibold text-sm transition-colors"
                >
                  {t(lang, 'areaAirlock')}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'cantina' && (
            <div className="space-y-5">
              <div className="pb-4 border-b border-[#2D3643]">
                <h2 className="font-display text-xl font-bold text-amber-400">
                  {t(lang, 'cantinaTitle')}
                </h2>
                <p className="text-sm text-slate-400 mt-1">{t(lang, 'cantinaRule')}</p>
              </div>

              <div className="space-y-3">
                {state.party.map((member) => {
                  const squadFull = activeParty.length >= 3;
                  const canAfford = state.credits >= member.hireCost;
                  return (
                    <div
                      key={member.id}
                      className="p-4 bg-[#0B0D10] border border-[#2D3643] flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center"
                    >
                      <div className="flex items-start gap-4">
                        <img
                          src={member.portrait}
                          alt={member.name}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 object-cover border border-[#2D3643] shrink-0 bg-[#14181F]"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display font-bold text-base text-slate-100">
                              {member.name}
                            </span>
                            <span className="text-xs font-mono-tabular text-amber-400">
                              {member.role[lang]}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 mt-1 leading-relaxed max-w-xl">
                            {member.bio[lang]}
                          </p>
                          <div className="flex flex-wrap gap-3 mt-2 text-xs font-mono-tabular text-slate-400">
                            <span>HP {member.hp}/{getMemberEffectiveMaxHp(member)}</span>
                            <span>{t(lang, 'skillMining')} {member.skills.mining}</span>
                            <span>{t(lang, 'skillScrap')} {member.skills.scrapcraft}</span>
                            <span>{t(lang, 'skillCombat')} {member.skills.combat}</span>
                            <span>{t(lang, 'skillTech')} {member.skills.tech}</span>
                            <span>{t(lang, 'skillMedical')} {member.skills.medical}</span>
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0">
                        {member.isProtagonist ? (
                          <span className="text-xs font-mono-tabular text-emerald-400">
                            {t(lang, 'inSquadLabel')}
                          </span>
                        ) : member.recruited ? (
                          <button
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              onToggleSquadMember(member.id);
                            }}
                            className="px-3.5 py-2 border border-[#2D3643] bg-[#1C222B] hover:border-red-400 text-xs font-display font-semibold text-slate-200 whitespace-nowrap"
                          >
                            {t(lang, 'dismissBtn')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={squadFull || !canAfford}
                            onClick={() => {
                              soundFX.playCraft();
                              onRecruit(member.id);
                            }}
                            className={`px-3.5 py-2 text-xs font-display font-bold whitespace-nowrap transition-colors ${
                              !squadFull && canAfford
                                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                : 'bg-[#1C222B] text-slate-500 border border-[#2D3643] cursor-not-allowed'
                            }`}
                          >
                            {squadFull
                              ? t(lang, 'fullSquadLabel')
                              : !canAfford
                              ? `${t(lang, 'notEnoughCr')} (${member.hireCost} CR)`
                              : `${t(lang, 'recruitBtn')} (${member.hireCost} CR)`}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'workbench' && (
            <CraftingPanel
              language={lang}
              scrap={state.scrap}
              inventory={state.inventory}
              party={state.party}
              inField={false}
              onCraft={onCraft}
            />
          )}

          {activeTab === 'airlock' && (
            <div className="space-y-6">
              <div className="pb-4 border-b border-[#2D3643]">
                <h2 className="font-display text-xl font-bold text-amber-400">
                  {t(lang, 'areaAirlock')}
                </h2>
                <p className="text-sm text-slate-400 mt-1">{t(lang, 'areaAirlockDesc')}</p>
              </div>

              {/* Recharge & Colony Supply */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-[#0B0D10] border border-[#2D3643] space-y-3">
                  <h3 className="font-display font-semibold text-sm text-slate-100">
                    {lang === 'id' ? 'Stasiun Daya & Klinik Primus' : 'Primus Power & Med Bay'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {lang === 'id'
                      ? 'Mengisi ulang baterai setelan hingga penuh dan memulihkan seluruh HP kru (+1 Sol).'
                      : 'Recharges suit cells to 100% and patches all crew HP (+1 Sol).'}
                  </p>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={state.credits < fullChargeCost}
                      onClick={() => {
                        soundFX.playRecharge();
                        onRechargeAtHub(false);
                      }}
                      className={`px-4 py-2 text-xs font-display font-bold transition-colors ${
                        state.credits >= fullChargeCost
                          ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                          : 'bg-[#1C222B] text-slate-500 border border-[#2D3643] cursor-not-allowed'
                      }`}
                    >
                      {t(lang, 'rechargeFull')} ({fullChargeCost} CR)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playRecharge();
                        onRechargeAtHub(true);
                      }}
                      className="px-4 py-2 border border-[#2D3643] bg-[#1C222B] hover:border-sky-400 text-xs font-display font-semibold text-slate-200"
                    >
                      {t(lang, 'rechargeEmergency')}
                    </button>
                  </div>
                </div>

                <div className="p-4 bg-[#0B0D10] border border-[#2D3643] space-y-2.5">
                  <h3 className="font-display font-semibold text-sm text-slate-100">
                    {lang === 'id' ? 'Kios Logistik Dermaga' : 'Dockside Supply Kiosk'}
                  </h3>
                  {shopSupplies.map((itemId) => {
                    const item = ITEMS[itemId];
                    if (!item || !item.buyPrice) return null;
                    const canBuy = state.credits >= item.buyPrice;
                    return (
                      <div key={itemId} className="flex items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="text-slate-200 font-medium">{item.name[lang]}</span>
                          <span className="text-slate-500 ml-2 font-mono-tabular">
                            x{state.inventory[itemId] ?? 0}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={!canBuy}
                          onClick={() => {
                            soundFX.playClick();
                            onBuySupply(itemId);
                          }}
                          className={`px-2.5 py-1 font-mono-tabular font-semibold ${
                            canBuy
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                              : 'bg-[#1C222B] text-slate-500 border border-[#2D3643] cursor-not-allowed'
                          }`}
                        >
                          {item.buyPrice} CR
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Shaft Descent Buttons */}
              <div className="space-y-3 pt-2">
                <h3 className="text-xs font-mono-tabular text-slate-400">
                  {lang === 'id' ? 'Akses Lift Tambang' : 'Mine Shaft Elevator'}
                </h3>
                <div className="grid grid-cols-1 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playStep();
                      onDescendSector(1);
                    }}
                    className="w-full text-left px-4 py-3.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-between"
                  >
                    <span>{t(lang, 'descendSector1')}</span>
                    <span className="font-mono-tabular text-xs">-120m</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canEnterSector2}
                    onClick={() => {
                      soundFX.playStep();
                      onDescendSector(2);
                    }}
                    className={`w-full text-left px-4 py-3.5 border font-display font-semibold text-sm flex items-center justify-between ${
                      canEnterSector2
                        ? 'bg-[#0B0D10] border-amber-500/60 text-amber-300 hover:bg-[#1C222B]'
                        : 'bg-[#0B0D10] border-[#2D3643] text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <span>
                      {canEnterSector2 ? t(lang, 'descendSector2') : `${t(lang, 'descendSector2')} (${t(lang, 'lockedSector2')})`}
                    </span>
                    <span className="font-mono-tabular text-xs">-380m</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canEnterSector3}
                    onClick={() => {
                      soundFX.playStep();
                      onDescendSector(3);
                    }}
                    className={`w-full text-left px-4 py-3.5 border font-display font-semibold text-sm flex items-center justify-between ${
                      canEnterSector3
                        ? 'bg-[#0B0D10] border-sky-400/60 text-sky-300 hover:bg-[#1C222B]'
                        : 'bg-[#0B0D10] border-[#2D3643] text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <span>
                      {canEnterSector3 ? t(lang, 'descendSector3') : `${t(lang, 'descendSector3')} (${t(lang, 'lockedSector3')})`}
                    </span>
                    <span className="font-mono-tabular text-xs">-710m</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar: Active Squad & Mission Log */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-[#14181F] border border-[#2D3643] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#2D3643] pb-2">
              <h3 className="font-display font-semibold text-sm text-amber-400">
                {t(lang, 'partyLabel')} ({activeParty.length}/3)
              </h3>
              <span className="text-xs font-mono-tabular text-slate-400">
                {t(lang, 'creditsLabel')}: {state.credits} CR
              </span>
            </div>

            {state.energy < 25 && (
              <div className="p-2.5 bg-red-950/50 border border-red-500/50 text-xs text-red-300 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{t(lang, 'lowPowerWarn')}: {state.energy}/{state.maxEnergy} Wh</span>
              </div>
            )}

            <div className="space-y-2.5">
              {activeParty.map((m) => (
                <div key={m.id} className="p-2.5 bg-[#0B0D10] border border-[#2D3643] flex items-center gap-3">
                  <img
                    src={m.portrait}
                    alt={m.name}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 object-cover border border-[#2D3643]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-display font-bold text-slate-100 truncate">
                        {m.name}
                      </span>
                      <span className="text-xs font-mono-tabular text-emerald-400">
                        HP {m.hp}/{getMemberEffectiveMaxHp(m)}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono-tabular text-slate-400 truncate">
                      {ITEMS[m.weaponId]?.name[lang]} · {ITEMS[m.armorId]?.name[lang]}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#14181F] border border-[#2D3643] p-4">
            <h3 className="font-display font-semibold text-sm text-amber-400 border-b border-[#2D3643] pb-2 mb-3">
              {t(lang, 'logTitle')}
            </h3>
            <div className="space-y-2 max-h-64 overflow-y-auto crt-scroll pr-1">
              {state.logs.slice(0, 12).map((entry) => (
                <div key={entry.id} className="text-xs leading-relaxed border-b border-[#1E242E] pb-1.5">
                  <span className="font-mono-tabular text-slate-500 mr-2">[Sol {entry.sol}]</span>
                  <span
                    className={
                      entry.type === 'danger'
                        ? 'text-red-300'
                        : entry.type === 'loot'
                        ? 'text-amber-300'
                        : entry.type === 'story'
                        ? 'text-sky-300'
                        : 'text-slate-300'
                    }
                  >
                    {entry.text}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
