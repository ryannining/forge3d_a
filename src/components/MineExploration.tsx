import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Battery,
  Cpu,
  HeartPulse,
  Pickaxe,
  Radar,
  Shield,
  Wrench,
  Zap,
} from 'lucide-react';
import { ITEMS } from '../data/itemsAndRecipes';
import { ENEMY_TEMPLATES, MINE_SECTORS } from '../data/mineSectors';
import { t } from '../i18n/translations';
import { GameState } from '../types/game';
import {
  getActiveParty,
  getBestSkill,
  getEffectiveTile,
  getLightRadius,
  getMemberEffectiveMaxHp,
} from '../utils/gameLogic';
import { soundFX } from '../utils/sound';
import { CraftingPanel } from './CraftingPanel';

interface MineExplorationProps {
  state: GameState;
  modalBlocked: boolean;
  onMove: (dx: number, dy: number) => void;
  onPulseScan: () => void;
  onClearRubble: (tx: number, ty: number) => void;
  onStabilizeCeiling: (tx: number, ty: number) => void;
  onUseConsumable: (itemId: string) => void;
  onCraft: (recipeId: string) => void;
  onReturnHub: () => void;
  onChangeSector: (sectorId: number, fromUp: boolean) => void;
  onTriggerCoreFinale: () => void;
}

export const MineExploration: React.FC<MineExplorationProps> = ({
  state,
  modalBlocked,
  onMove,
  onPulseScan,
  onClearRubble,
  onStabilizeCeiling,
  onUseConsumable,
  onCraft,
  onReturnHub,
  onChangeSector,
  onTriggerCoreFinale,
}) => {
  const [showFieldCraft, setShowFieldCraft] = useState(false);
  const lang = state.language;
  const sector = MINE_SECTORS[state.currentSectorId];
  const activeParty = getActiveParty(state.party);
  const bestMining = getBestSkill(state.party, 'mining');
  const bestTech = getBestSkill(state.party, 'tech');
  const lightRadius = getLightRadius(state.energy, state.maxEnergy);
  const revealed = state.revealedTiles[String(sector.id)] ?? {};
  const sState = state.sectorState[sector.id];

  const scanCost = bestTech >= 3 ? 2 : 4;
  const rubbleCost = bestTech >= 3 ? 4 : 6;

  // Adjacent interactive tiles
  const adjacentCoords = [
    { x: state.playerX + 1, y: state.playerY },
    { x: state.playerX - 1, y: state.playerY },
    { x: state.playerX, y: state.playerY + 1 },
    { x: state.playerX, y: state.playerY - 1 },
  ];

  const adjacentRubble = adjacentCoords.find(
    (c) => getEffectiveTile(state, sector.id, c.x, c.y) === 'RUBBLE'
  );
  const adjacentUnstable = adjacentCoords.find(
    (c) => getEffectiveTile(state, sector.id, c.x, c.y) === 'UNSTABLE'
  );
  const currentTile = getEffectiveTile(state, sector.id, state.playerX, state.playerY);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (modalBlocked || showFieldCraft) return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        onMove(0, -1);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        onMove(0, 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        onMove(-1, 0);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        onMove(1, 0);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [modalBlocked, showFieldCraft, onMove]);

  const energyPct = Math.round((state.energy / Math.max(1, state.maxEnergy)) * 100);
  const isCritical = state.energy <= 0;
  const isLow = state.energy > 0 && state.energy <= state.maxEnergy * 0.25;

  const batteryCount = (state.inventory.scrap_battery ?? 0) + (state.inventory.high_cap_cell ?? 0);
  const medCount = state.inventory.med_patch ?? 0;
  const braceCount = state.inventory.cave_brace ?? 0;

  return (
    <div className="max-w-7xl w-full mx-auto p-4 md:p-6 space-y-5">
      {/* Sector Header Strip */}
      <div className="bg-[#14181F] border border-[#2D3643] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-mono-tabular text-amber-400">
            POS [{state.playerX}, {state.playerY}] · LIGHT RADIUS {lightRadius} · {t(lang, 'skillMining')} Lv.{bestMining}
          </div>
          <h1 className="font-display text-xl font-bold text-slate-100 mt-0.5">
            {sector.name[lang]}
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">{sector.subtitle[lang]}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {currentTile === 'LIFT_UP' && (
            <button
              type="button"
              onClick={() => {
                soundFX.playStep();
                if (sector.id === 1) {
                  onReturnHub();
                } else {
                  onChangeSector(sector.id - 1, false);
                }
              }}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs whitespace-nowrap"
            >
              {sector.id === 1
                ? t(lang, 'returnHubBtn')
                : lang === 'id'
                ? `Naik ke Sektor ${sector.id - 1}`
                : `Ascend to Sector ${sector.id - 1}`}
            </button>
          )}

          {currentTile === 'LIFT_DOWN' && (
            <button
              type="button"
              onClick={() => {
                soundFX.playStep();
                onChangeSector(sector.id + 1, true);
              }}
              className="px-3.5 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs whitespace-nowrap"
            >
              {lang === 'id'
                ? `Turun ke Sektor ${sector.id + 1}`
                : `Descend to Sector ${sector.id + 1}`}
            </button>
          )}

          {currentTile === 'CORE_ANOMALY' && !state.quests.coreStabilized && (
            <button
              type="button"
              onClick={() => {
                soundFX.playVictory();
                onTriggerCoreFinale();
              }}
              className="px-4 py-2 bg-sky-400 hover:bg-sky-300 text-slate-950 font-display font-bold text-xs whitespace-nowrap"
            >
              {lang === 'id' ? 'Stabilkan Resonator Inti' : 'Stabilize Core Resonator'}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onReturnHub();
            }}
            className="px-3.5 py-2 border border-[#2D3643] bg-[#0B0D10] hover:border-amber-400 text-xs font-display font-semibold text-slate-200 whitespace-nowrap"
          >
            {t(lang, 'returnHubBtn')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left/Center: Tactical Mine Grid */}
        <div className="lg:col-span-8 bg-[#14181F] border border-[#2D3643] p-4 space-y-4">
          {/* Energy Bar + Critical Alert */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#2D3643]">
            <div className="flex-1 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono-tabular">
                <span className="flex items-center gap-1.5 text-slate-200">
                  <Zap className="w-4 h-4 text-sky-400" />
                  <span>{t(lang, 'energyLabel')}</span>
                </span>
                <span
                  className={
                    isCritical
                      ? 'text-red-400 font-bold'
                      : isLow
                      ? 'text-amber-400 font-bold'
                      : 'text-sky-300 font-semibold'
                  }
                >
                  {state.energy}/{state.maxEnergy} Wh ({energyPct}%) ·{' '}
                  {isCritical
                    ? t(lang, 'criticalPowerWarn')
                    : isLow
                    ? t(lang, 'lowPowerWarn')
                    : t(lang, 'stablePower')}
                </span>
              </div>
              <div className="h-2.5 w-full bg-[#0B0D10] border border-[#2D3643] overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    isCritical ? 'bg-red-500' : isLow ? 'bg-amber-500' : 'bg-sky-400'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, energyPct))}%` }}
                />
              </div>
            </div>
          </div>

          {/* Grid Viewport */}
          <div className="overflow-x-auto flex justify-center py-2 bg-[#0B0D10] border border-[#2D3643]">
            <div
              className="grid gap-1 p-2"
              style={{
                gridTemplateColumns: `repeat(${sector.width}, minmax(34px, 40px))`,
              }}
            >
              {sector.tiles.map((row, y) =>
                row.map((_, x) => {
                  const coord = `${x},${y}`;
                  const isPlayer = state.playerX === x && state.playerY === y;
                  const dist = Math.abs(x - state.playerX) + Math.abs(y - state.playerY);
                  const inLight = dist <= lightRadius + 1;
                  const isRevealed = Boolean(revealed[coord]);
                  const tile = getEffectiveTile(state, sector.id, x, y);

                  const activeEnemy = sector.enemies.find(
                    (e) => e.x === x && e.y === y && !sState?.defeatedEnemies.includes(e.id)
                  );
                  const tileEvent = sector.events.find((ev) => ev.x === x && ev.y === y);
                  const eventDone = tileEvent && sState?.triggeredEvents.includes(coord);
                  const rechargeDone = tile === 'RECHARGE' && sState?.rechargedNodes.includes(coord);

                  const isAdjacent = dist === 1;
                  const canWalkAdjacent = isAdjacent && tile !== 'WALL' && tile !== 'RUBBLE';

                  // Mining skill warning on Unstable Ceiling
                  const showUnstableWarning =
                    tile === 'UNSTABLE' && (inLight || (bestMining >= 3 && dist <= 3));

                  let cellBg = 'bg-[#10141A] border-[#1B222C] text-slate-700';
                  let glyph = ' ';

                  if (!isRevealed) {
                    cellBg = 'bg-[#07090C] border-[#0E1218] text-transparent';
                  } else if (tile === 'WALL') {
                    cellBg = 'bg-[#1F252E] border-[#2C3542] text-slate-600';
                    glyph = '#';
                  } else {
                    cellBg = inLight
                      ? 'bg-[#131922] border-[#253040] text-slate-400'
                      : 'bg-[#0D1016] border-[#1A202A] text-slate-600';
                    glyph = '·';

                    if (tile === 'RUBBLE') {
                      cellBg = inLight
                        ? 'bg-[#2A1C16] border-amber-700/60 text-amber-300'
                        : 'bg-[#1A1310] border-[#2D221D] text-amber-700';
                      glyph = 'R';
                    } else if (tile === 'UNSTABLE') {
                      cellBg = showUnstableWarning
                        ? 'bg-[#2B1717] border-red-500/70 text-red-400'
                        : 'bg-[#131922] border-[#253040] text-slate-400';
                      glyph = showUnstableWarning ? '!' : '·';
                    } else if (tile === 'STABILIZED') {
                      cellBg = 'bg-[#13221A] border-emerald-700/50 text-emerald-400';
                      glyph = '=';
                    } else if (tile === 'SCRAP' && !eventDone) {
                      cellBg = 'bg-[#241E11] border-amber-500/70 text-amber-400';
                      glyph = '*';
                    } else if (tile === 'RECHARGE' && !rechargeDone) {
                      cellBg = 'bg-[#0F2430] border-sky-400/70 text-sky-300';
                      glyph = '⚡';
                    } else if (tile === 'TERMINAL') {
                      cellBg = eventDone
                        ? 'bg-[#131922] border-slate-600 text-slate-400'
                        : 'bg-[#10262E] border-sky-400/70 text-sky-300';
                      glyph = 'T';
                    } else if (tile === 'FIELD_BENCH') {
                      cellBg = 'bg-[#211C12] border-amber-400/70 text-amber-300';
                      glyph = 'B';
                    } else if (tile === 'LIFT_UP') {
                      cellBg = 'bg-[#1E242E] border-amber-400 text-amber-300';
                      glyph = '<';
                    } else if (tile === 'LIFT_DOWN') {
                      cellBg = 'bg-[#142332] border-sky-400 text-sky-300';
                      glyph = '>';
                    } else if (tile === 'CORE_ANOMALY') {
                      cellBg = 'bg-[#221633] border-purple-400 text-purple-300';
                      glyph = 'Ω';
                    }
                  }

                  if (activeEnemy && isRevealed && inLight) {
                    const tpl = ENEMY_TEMPLATES[activeEnemy.templateId];
                    cellBg = 'bg-red-950/80 border-red-400 text-red-200 font-bold';
                    glyph = tpl?.symbol ?? 'E';
                  }

                  if (isPlayer) {
                    cellBg = 'bg-amber-500 border-amber-300 text-slate-950 font-bold';
                    glyph = '@';
                  }

                  return (
                    <button
                      key={coord}
                      type="button"
                      disabled={!canWalkAdjacent && !(isAdjacent && tile === 'RUBBLE')}
                      onClick={() => {
                        if (isAdjacent && tile === 'RUBBLE') {
                          onClearRubble(x, y);
                        } else if (canWalkAdjacent) {
                          onMove(x - state.playerX, y - state.playerY);
                        }
                      }}
                      title={`[${x},${y}]`}
                      className={`w-9 h-9 sm:w-10 sm:h-10 border font-mono-tabular text-sm flex items-center justify-center transition-transform duration-100 ${cellBg} ${
                        canWalkAdjacent || (isAdjacent && tile === 'RUBBLE')
                          ? 'hover:scale-105 cursor-pointer ring-1 ring-amber-400/30'
                          : 'cursor-default'
                      }`}
                    >
                      {glyph}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Grid Legend + Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular text-slate-400">
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              <span><strong className="text-amber-400">@</strong> Squad</span>
              <span><strong className="text-amber-300">*</strong> Scrap</span>
              <span><strong className="text-amber-300">R</strong> Rubble</span>
              <span><strong className="text-red-400">!</strong> Unstable</span>
              <span><strong className="text-sky-300">⚡</strong> Power Relay</span>
              <span><strong className="text-sky-300">T</strong> Terminal</span>
              <span><strong className="text-red-300">D/S/K/M/W</strong> Hostile</span>
            </div>
            <span className="text-slate-500">{t(lang, 'moveHint')}</span>
          </div>

          {/* Context Action Bar */}
          <div className="pt-3 border-t border-[#2D3643] flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={state.energy < scanCost}
              onClick={() => {
                soundFX.playScan();
                onPulseScan();
              }}
              className={`px-3.5 py-2 border text-xs font-display font-semibold flex items-center gap-1.5 ${
                state.energy >= scanCost
                  ? 'border-sky-500/60 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                  : 'border-[#2D3643] bg-[#0B0D10] text-slate-500 cursor-not-allowed'
              }`}
            >
              <Radar className="w-4 h-4" />
              <span>{lang === 'id' ? `Pindai Termal (-${scanCost} Wh)` : `Pulse Scan (-${scanCost} Wh)`}</span>
            </button>

            {adjacentRubble && (
              <button
                type="button"
                disabled={state.energy < rubbleCost}
                onClick={() => onClearRubble(adjacentRubble.x, adjacentRubble.y)}
                className={`px-3.5 py-2 border text-xs font-display font-semibold flex items-center gap-1.5 ${
                  state.energy >= rubbleCost
                    ? 'border-amber-500 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                    : 'border-[#2D3643] bg-[#0B0D10] text-slate-500 cursor-not-allowed'
                }`}
              >
                <Pickaxe className="w-4 h-4" />
                <span>{lang === 'id' ? `Bongkar Puing (-${rubbleCost} Wh)` : `Clear Rubble (-${rubbleCost} Wh)`}</span>
              </button>
            )}

            {adjacentUnstable && braceCount > 0 && (
              <button
                type="button"
                onClick={() => onStabilizeCeiling(adjacentUnstable.x, adjacentUnstable.y)}
                className="px-3.5 py-2 border border-emerald-500/60 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 text-xs font-display font-semibold flex items-center gap-1.5"
              >
                <Shield className="w-4 h-4" />
                <span>{t(lang, 'braceCeilingBtn')} ({braceCount})</span>
              </button>
            )}

            <button
              type="button"
              disabled={batteryCount === 0}
              onClick={() => {
                const idToUse = (state.inventory.high_cap_cell ?? 0) > 0 ? 'high_cap_cell' : 'scrap_battery';
                soundFX.playRecharge();
                onUseConsumable(idToUse);
              }}
              className={`px-3.5 py-2 border text-xs font-display font-semibold flex items-center gap-1.5 ${
                batteryCount > 0
                  ? 'border-sky-400/60 bg-[#0B0D10] text-sky-300 hover:border-sky-300'
                  : 'border-[#2D3643] bg-[#0B0D10] text-slate-500 cursor-not-allowed'
              }`}
            >
              <Battery className="w-4 h-4" />
              <span>{t(lang, 'useBatteryBtn')} ({batteryCount})</span>
            </button>

            <button
              type="button"
              disabled={medCount === 0}
              onClick={() => {
                soundFX.playRecharge();
                onUseConsumable('med_patch');
              }}
              className={`px-3.5 py-2 border text-xs font-display font-semibold flex items-center gap-1.5 ${
                medCount > 0
                  ? 'border-emerald-400/60 bg-[#0B0D10] text-emerald-300 hover:border-emerald-300'
                  : 'border-[#2D3643] bg-[#0B0D10] text-slate-500 cursor-not-allowed'
              }`}
            >
              <HeartPulse className="w-4 h-4" />
              <span>{t(lang, 'useMedBtn')} ({medCount})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setShowFieldCraft((prev) => !prev);
              }}
              className={`px-3.5 py-2 border text-xs font-display font-semibold flex items-center gap-1.5 ${
                showFieldCraft
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'border-[#2D3643] bg-[#1C222B] text-slate-100 hover:border-amber-400'
              }`}
            >
              <Wrench className="w-4 h-4" />
              <span>
                {currentTile === 'FIELD_BENCH'
                  ? t(lang, 'areaWorkbench')
                  : t(lang, 'fieldCraftBtn')}
              </span>
            </button>
          </div>

          {showFieldCraft && (
            <div className="pt-4 border-t border-[#2D3643]">
              <CraftingPanel
                language={lang}
                scrap={state.scrap}
                inventory={state.inventory}
                party={state.party}
                inField={currentTile !== 'FIELD_BENCH'}
                onCraft={onCraft}
              />
            </div>
          )}
        </div>

        {/* Right Sidebar: Squad Status, Mining Advisory & Terminal Feed */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-[#14181F] border border-[#2D3643] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#2D3643] pb-2">
              <h3 className="font-display font-semibold text-sm text-amber-400">
                {t(lang, 'partyLabel')} ({activeParty.length}/3)
              </h3>
              <span className="text-xs font-mono-tabular text-slate-400">
                {state.credits} CR
              </span>
            </div>

            <div className="space-y-2">
              {activeParty.map((m) => {
                const maxHp = getMemberEffectiveMaxHp(m);
                const hpPct = Math.round((m.hp / maxHp) * 100);
                return (
                  <div key={m.id} className="p-2.5 bg-[#0B0D10] border border-[#2D3643] space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-display font-bold text-slate-100">{m.name}</span>
                      <span className="font-mono-tabular text-emerald-400">
                        HP {m.hp}/{maxHp}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[#14181F]">
                      <div
                        className={`h-full ${hpPct < 35 ? 'bg-red-500' : 'bg-emerald-500'}`}
                        style={{ width: `${hpPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-400">
                      <span>{ITEMS[m.weaponId]?.name[lang]}</span>
                      <span className="flex items-center gap-1">
                        <Cpu className="w-3 h-3" />
                        {m.aiAssist ? 'AI' : 'MAN'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-2.5 bg-[#0B0D10] border border-[#2D3643] text-xs text-slate-400 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{t(lang, 'miningSkillNote')}</span>
            </div>
          </div>

          <div className="bg-[#14181F] border border-[#2D3643] p-4">
            <h3 className="font-display font-semibold text-sm text-amber-400 border-b border-[#2D3643] pb-2 mb-3">
              {t(lang, 'logTitle')}
            </h3>
            <div className="space-y-2 max-h-72 overflow-y-auto crt-scroll pr-1">
              {state.logs.slice(0, 15).map((entry) => (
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
                        : entry.type === 'warn'
                        ? 'text-amber-200'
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
