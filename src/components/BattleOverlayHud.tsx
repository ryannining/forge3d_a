import React, { useEffect, useState } from 'react';
import {
  Backpack,
  Bot,
  ChevronUp,
  Crosshair,
  Footprints,
  RefreshCw,
  Shield,
  SkipForward,
  Swords,
  Timer,
  Wrench,
} from 'lucide-react';
import {
  BATTLE_ITEMS,
  BattleEnemyState,
  BattleLogEntry,
  BattleUnitTurnRef,
  SquadMemberState,
  getWeaponDef,
} from '../engine/battleSystem';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';

export type BattlePlayerMode = 'move' | 'attack';

interface BattleOverlayHudProps {
  language: Language;
  roundNumber: number;
  activeTurn: BattleUnitTurnRef | null;
  playerMode: BattlePlayerMode;
  squad: SquadMemberState[];
  enemies: BattleEnemyState[];
  playerPos: { x: number; z: number };
  logs: BattleLogEntry[];
  battleOutcome: 'active' | 'victory' | 'defeat';
  autoEndCountdown: number | null;
  /** Detik tersisa sebelum Auto Battle menyala otomatis (null = tidak menghitung). */
  idleAutoBattleCountdown: number | null;
  autoBattle: boolean;
  onToggleAutoBattle: () => void;
  onSetPlayerMode: (mode: BattlePlayerMode) => void;
  onDefendPlayer: () => void;
  onAttackEnemy: (enemyUid: string) => void;
  onEquipPlayerWeapon: (weaponId: string) => void;
  onUsePlayerItem: (itemId: string) => void;
  onEndPlayerTurn: () => void;
  onRespawnTestBattle: () => void;
  onExitBattle: () => void;
  /** Live screen-space positions of every battle unit, projected by the 3D viewport each frame. */
  battleScreenRef: React.MutableRefObject<
    Record<string, { x: number; y: number; visible: boolean }>
  >;
}

export const BattleOverlayHud: React.FC<BattleOverlayHudProps> = ({
  language,
  roundNumber,
  activeTurn,
  playerMode,
  squad,
  enemies,
  playerPos,
  logs,
  battleOutcome,
  autoEndCountdown,
  idleAutoBattleCountdown,
  autoBattle,
  onToggleAutoBattle,
  onSetPlayerMode,
  onDefendPlayer,
  onAttackEnemy,
  onEquipPlayerWeapon,
  onUsePlayerItem,
  onEndPlayerTurn,
  onRespawnTestBattle,
  onExitBattle,
  battleScreenRef,
}) => {
  const [openMenu, setOpenMenu] = useState<'none' | 'weapons' | 'items'>('none');
  const [victoryCountdown, setVictoryCountdown] = useState<number | null>(null);
  // Lightweight ticker so overhead healthbars track the 3D camera without re-rendering the viewport.
  const [, setOverlayTick] = useState<number>(0);
  useEffect(() => {
    const id = window.setInterval(() => setOverlayTick((t) => t + 1), 66);
    return () => window.clearInterval(id);
  }, []);

  const player = squad[0];
  const playerWeapon = getWeaponDef(player.equippedWeaponId);
  const isPlayerTurn =
    battleOutcome === 'active' && activeTurn?.side === 'squad' && activeTurn.id === 'player';

  // Close popovers automatically when turn changes or battle finishes
  useEffect(() => {
    if (!isPlayerTurn) setOpenMenu('none');
  }, [isPlayerTurn]);

  // 5-second auto-continue countdown after Victory so the player can immediately walk over loot
  useEffect(() => {
    if (battleOutcome !== 'victory') {
      setVictoryCountdown(null);
      return;
    }
    const deadline = performance.now() + 5000;
    setVictoryCountdown(5);
    const interval = window.setInterval(() => {
      const remainSec = Math.max(0, (deadline - performance.now()) / 1000);
      setVictoryCountdown(remainSec);
      if (remainSec <= 0) {
        window.clearInterval(interval);
        onExitBattle();
      }
    }, 100);
    return () => window.clearInterval(interval);
  }, [battleOutcome, onExitBattle]);

  // Esc, Enter, or Space triggers the default Continue button on Victory / Defeat card
  useEffect(() => {
    if (battleOutcome === 'active') return;
    const onOutcomeKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        soundFX.playClick();
        onExitBattle();
      }
    };
    window.addEventListener('keydown', onOutcomeKey, true);
    return () => window.removeEventListener('keydown', onOutcomeKey, true);
  }, [battleOutcome, onExitBattle]);

  const playerWeapons = player.inventory.filter(
    (s) => BATTLE_ITEMS[s.itemId]?.category === 'weapon'
  );
  const playerConsumables = player.inventory.filter(
    (s) => BATTLE_ITEMS[s.itemId]?.category === 'item'
  );
  const aliveEnemies = enemies.filter((e) => e.alive);
  const latestLog = logs.length > 0 ? logs[logs.length - 1] : null;

  return (
    <>
      {/* Top-Center Sleek Single-Line Turn & AP Header */}
      <div className="fixed top-[64px] left-1/2 -translate-x-1/2 z-20 pointer-events-auto bg-[#0B0D10]/82 backdrop-blur-sm border border-white/12 px-3.5 py-1.5 flex items-center gap-3">
        <div className="flex items-center gap-2 text-xs font-mono-tabular whitespace-nowrap">
          <Swords className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-slate-400">
            {language === 'id' ? `Ronde ${roundNumber}` : `Round ${roundNumber}`}
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span
            className={
              battleOutcome === 'victory'
                ? 'text-emerald-300 font-bold'
                : battleOutcome === 'defeat'
                ? 'text-red-400 font-bold'
                : isPlayerTurn
                ? 'text-amber-300 font-bold'
                : activeTurn?.side === 'squad'
                ? 'text-sky-300 font-bold'
                : 'text-red-400 font-bold'
            }
          >
            {battleOutcome === 'victory'
              ? language === 'id'
                ? 'Menang'
                : 'Victory'
              : battleOutcome === 'defeat'
              ? language === 'id'
                ? 'Kalah'
                : 'Defeat'
              : isPlayerTurn
              ? language === 'id'
                ? 'Giliranmu'
                : 'Your Turn'
              : activeTurn
              ? activeTurn.label
              : '...'}
          </span>
        </div>

        {isPlayerTurn && (
          <div className="flex items-center gap-1.5 pl-3 border-l border-white/10 text-xs font-mono-tabular whitespace-nowrap">
            <span className="text-slate-400">AP</span>
            <span
              className={`font-bold tabular-nums ${
                player.ap <= 0 ? 'text-red-400' : 'text-amber-300'
              }`}
            >
              {player.ap}/{player.maxAp}
            </span>
          </div>
        )}

        {battleOutcome === 'active' && (
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onToggleAutoBattle();
            }}
            className={`px-2 py-0.5 text-[11px] font-mono-tabular font-semibold border flex items-center gap-1 whitespace-nowrap transition-colors ${
              autoBattle
                ? 'bg-sky-500 text-slate-950 border-sky-300'
                : 'bg-white/5 text-slate-300 border-white/15 hover:border-sky-400 hover:text-sky-300'
            }`}
            aria-label={autoBattle ? 'Auto: ON' : 'Auto'}
            title={autoBattle ? 'Auto: ON' : 'Auto'}
          >
            <Bot className="w-3.5 h-3.5" />
            {autoBattle && <span className="w-1.5 h-1.5 rounded-full bg-slate-950" />}
          </button>
        )}
      </div>

      {/* Compact AP Depleted Countdown Bar (only when out of AP) */}
      {isPlayerTurn && autoEndCountdown !== null && (
        <div className="fixed top-[104px] left-1/2 -translate-x-1/2 z-20 pointer-events-auto bg-[#190D10]/90 backdrop-blur-sm border border-red-400/60 px-3 py-1.5 flex items-center gap-3 text-xs font-mono-tabular">
          <Timer className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-red-200 whitespace-nowrap">
            {language === 'id'
              ? `AP habis · lanjut ${Math.max(1, Math.ceil(autoEndCountdown))}d`
              : `Out of AP · ${Math.max(1, Math.ceil(autoEndCountdown))}s`}
          </span>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onEndPlayerTurn();
            }}
            className="px-2 py-0.5 text-[11px] font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 whitespace-nowrap"
          >
            {language === 'id' ? 'Lanjut' : 'End'}
          </button>
        </div>
      )}

      {/* Idle 10s Auto Battle countdown — muncul saat giliran pemain tanpa input apa pun */}
      {isPlayerTurn && idleAutoBattleCountdown !== null && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-20 pointer-events-auto bg-[#0D1218]/90 backdrop-blur-sm border border-sky-400/60 px-3 py-1.5 flex items-center gap-3 text-xs font-mono-tabular ${
            autoEndCountdown !== null ? 'top-[144px]' : 'top-[104px]'
          }`}
        >
          <Bot className="w-3.5 h-3.5 text-sky-300 shrink-0" />
          <span className="text-sky-200 whitespace-nowrap">
            {language === 'id'
              ? `Tanpa input · Auto Battle dalam ${Math.max(1, Math.ceil(idleAutoBattleCountdown))}s`
              : `No input · Auto Battle in ${Math.max(1, Math.ceil(idleAutoBattleCountdown))}s`}
          </span>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onToggleAutoBattle();
            }}
            className="px-2 py-0.5 text-[11px] font-bold bg-sky-500 hover:bg-sky-400 text-slate-950 whitespace-nowrap"
          >
            {language === 'id' ? 'Auto sekarang' : 'Auto now'}
          </button>
        </div>
      )}

      {/* Overhead Nameplates + Healthbars — float above each character's head */}
      <div className="absolute inset-0 z-20 pointer-events-none overflow-hidden">
        {squad.map((m) => {
          if (m.svisible === false || typeof m.sx !== 'number' || typeof m.sy !== 'number') return null;
          const isTurn = activeTurn?.side === 'squad' && activeTurn.id === m.id;
          const hpPct = Math.max(0, Math.round((m.hp / m.maxHp) * 100));
          return (
            <div
              key={`sq_${m.id}`}
              className="absolute flex flex-col items-center gap-0.5"
              style={{
                left: `${m.sx}px`,
                top: `${m.sy}px`,
                transform: 'translate(-50%, -100%)',
                opacity: m.hp <= 0 ? 0.45 : 1,
              }}
            >
              <div
                className={`px-1.5 py-[1px] rounded-sm text-[10px] font-mono-tabular font-bold whitespace-nowrap border ${
                  isTurn
                    ? 'bg-amber-500/90 border-amber-200 text-slate-950'
                    : 'bg-[#0B0D10]/80 border-emerald-400/60 text-emerald-200'
                }`}
              >
                {m.name}
              </div>
              <div className="w-[62px] h-[5px] bg-black/70 border border-white/20 overflow-hidden rounded-sm">
                <div
                  className={`h-full transition-all ${
                    hpPct > 50 ? 'bg-emerald-400' : hpPct > 25 ? 'bg-amber-400' : 'bg-red-500'
                  }`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              {(m.defending || m.stunnedTurns > 0) && (
                <div className="text-[9px] font-mono-tabular text-sky-300">
                  {m.defending && (language === 'id' ? 'Bertahan' : 'Guard')}
                  {m.defending && m.stunnedTurns > 0 && ' · '}
                  {m.stunnedTurns > 0 && (language === 'id' ? 'Stun' : 'Stun')}
                </div>
              )}
            </div>
          );
        })}

        {aliveEnemies.map((e) => {
          if (e.svisible === false || typeof e.sx !== 'number' || typeof e.sy !== 'number') return null;
          const hpPct = Math.max(0, Math.round((e.hp / e.maxHp) * 100));
          const isEnemyTurn = activeTurn?.side === 'enemy' && activeTurn.id === e.uid;
          const dist = Math.hypot(e.x - playerPos.x, e.z - playerPos.z);
          return (
            <div
              key={`en_${e.uid}`}
              className="absolute flex flex-col items-center gap-0.5"
              style={{
                left: `${e.sx}px`,
                top: `${e.sy}px`,
                transform: 'translate(-50%, -100%)',
              }}
            >
              <div
                className={`px-1.5 py-[1px] rounded-sm text-[10px] font-mono-tabular font-bold whitespace-nowrap border ${
                  isEnemyTurn
                    ? 'bg-red-500/90 border-red-200 text-white'
                    : 'bg-[#0B0D10]/80 border-red-400/60 text-red-200'
                }`}
              >
                <span className="truncate">{language === 'id' ? e.nameId : e.nameEn}</span>
                <span className="text-slate-400 ml-1">{dist.toFixed(0)}m</span>
              </div>
              <div className="w-[62px] h-[5px] bg-black/70 border border-white/20 overflow-hidden rounded-sm">
                <div className="h-full bg-red-500 transition-all" style={{ width: `${hpPct}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Subtle Single-Line Floating Combat Ticker (zero overlap with bottom bar!) */}
      {latestLog && battleOutcome === 'active' && (
        <div className="fixed bottom-[68px] left-1/2 -translate-x-1/2 z-10 max-w-[min(640px,92vw)] bg-[#0B0D10]/72 backdrop-blur-sm border border-white/10 px-3 py-1 pointer-events-none">
          <div
            className={`text-[11px] font-mono-tabular truncate text-center ${
              latestLog.tone === 'player'
                ? 'text-amber-300'
                : latestLog.tone === 'ally'
                ? 'text-sky-300'
                : latestLog.tone === 'enemy'
                ? 'text-red-300'
                : latestLog.tone === 'heal'
                ? 'text-emerald-300'
                : 'text-slate-200'
            }`}
          >
            {latestLog.text}
          </div>
        </div>
      )}

      {/* Victory / Defeat Card OR Sleek Single-Row Tactical Action Bar */}
      {battleOutcome !== 'active' ? (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 bg-[#0B0D10]/92 backdrop-blur-sm border border-amber-400/70 overflow-hidden pointer-events-auto">
          <div className="px-5 py-3 flex flex-wrap items-center gap-4">
            <div>
              <div className="font-display text-sm font-bold text-amber-300">
                {battleOutcome === 'victory'
                  ? language === 'id'
                    ? 'Pertempuran Dimenangkan!'
                    : 'Battle Won!'
                  : language === 'id'
                  ? 'Regu Tumbang'
                  : 'Squad Defeated'}
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-300">
                {battleOutcome === 'victory'
                  ? language === 'id'
                    ? 'Injak loot di tanah untuk mengambil · Esc / Enter / Spasi'
                    : 'Walk over dropped loot to collect · Esc / Enter / Space'
                  : language === 'id'
                  ? 'Coba lagi atau kembali · Esc / Enter / Spasi'
                  : 'Retry or return · Esc / Enter / Space'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onExitBattle();
                }}
                className="px-3.5 py-1.5 text-xs font-display font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 whitespace-nowrap tabular-nums"
              >
                {language === 'id' ? 'Lanjutkan' : 'Continue'}
                {battleOutcome === 'victory' && victoryCountdown !== null
                  ? ` (${Math.max(1, Math.ceil(victoryCountdown))}${language === 'id' ? 'd' : 's'})`
                  : ''}
              </button>
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onRespawnTestBattle();
                }}
                className="px-3 py-1.5 text-xs font-mono-tabular bg-white/5 border border-white/15 hover:border-amber-400 text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{language === 'id' ? 'Ulangi' : 'Rematch'}</span>
              </button>
            </div>
          </div>
          {battleOutcome === 'victory' && victoryCountdown !== null && (
            <div className="h-1 w-full bg-white/10">
              <div
                className="h-full bg-amber-400 transition-all duration-100"
                style={{ width: `${Math.max(0, Math.min(100, (victoryCountdown / 5) * 100))}%` }}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
          {/* Compact Popover: Weapon Switcher */}
          {openMenu === 'weapons' && isPlayerTurn && (
            <div className="mb-2 bg-[#0B0D10]/94 backdrop-blur-sm border border-amber-500/40 p-1.5 flex flex-wrap justify-center gap-1.5 max-w-[min(640px,94vw)]">
              {playerWeapons.map((slot) => {
                const w = getWeaponDef(slot.itemId);
                const active = player.equippedWeaponId === slot.itemId;
                return (
                  <button
                    key={slot.itemId}
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      onEquipPlayerWeapon(slot.itemId);
                      onSetPlayerMode('attack');
                      setOpenMenu('none');
                    }}
                    className={`px-2.5 py-1.5 text-xs font-mono-tabular border whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-bold'
                        : 'bg-white/5 border-white/12 text-slate-200 hover:border-amber-400'
                    }`}
                  >
                    {language === 'id' ? w.nameId : w.nameEn} · {w.apCost}AP
                  </button>
                );
              })}
            </div>
          )}

          {/* Compact Popover: Consumable Items */}
          {openMenu === 'items' && isPlayerTurn && (
            <div className="mb-2 bg-[#0B0D10]/94 backdrop-blur-sm border border-emerald-500/40 p-1.5 flex flex-wrap justify-center gap-1.5 max-w-[min(640px,94vw)]">
              {playerConsumables.length === 0 ? (
                <span className="px-2.5 py-1 text-xs font-mono-tabular text-slate-400">
                  {language === 'id' ? 'Tidak ada item' : 'No items'}
                </span>
              ) : (
                playerConsumables.map((slot) => {
                  const def = BATTLE_ITEMS[slot.itemId];
                  if (!def || def.category !== 'item') return null;
                  const canUse = player.ap >= def.apCost;
                  return (
                    <button
                      key={slot.itemId}
                      type="button"
                      disabled={!canUse}
                      onClick={() => {
                        onUsePlayerItem(slot.itemId);
                        setOpenMenu('none');
                      }}
                      className="px-2.5 py-1.5 text-xs font-mono-tabular bg-white/5 border border-emerald-500/45 hover:bg-emerald-500/20 text-emerald-200 disabled:opacity-40 whitespace-nowrap"
                    >
                      {language === 'id' ? def.nameId : def.nameEn} ×{slot.qty} · {def.apCost}AP
                    </button>
                  );
                })
              )}
            </div>
          )}

          {/* Main Single-Row Tactical Bar */}
          <div className="bg-[#0B0D10]/86 backdrop-blur-sm border border-white/14 px-2 py-1.5 flex items-center gap-1.5">
            <button
              type="button"
              disabled={!isPlayerTurn}
              onClick={() => {
                soundFX.playClick();
                setOpenMenu('none');
                onSetPlayerMode('move');
              }}
              className={`px-2.5 py-1.5 text-xs font-mono-tabular border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                playerMode === 'move' && isPlayerTurn
                  ? 'bg-emerald-500 text-slate-950 border-emerald-300 font-bold'
                  : 'bg-white/5 text-slate-200 border-white/12 hover:border-emerald-400 disabled:opacity-35'
              }`}
              aria-label={language === 'id' ? 'Gerak' : 'Move'}
              title={language === 'id' ? 'Gerak' : 'Move'}
            >
              <Footprints className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={!isPlayerTurn || player.ap < playerWeapon.apCost}
              onClick={() => {
                soundFX.playClick();
                setOpenMenu('none');
                onSetPlayerMode('attack');
              }}
              title={`${language === 'id' ? playerWeapon.nameId : playerWeapon.nameEn} (${playerWeapon.apCost} AP)`}
              className={`px-2.5 py-1.5 text-xs font-mono-tabular border flex items-center gap-1 whitespace-nowrap transition-colors ${
                playerMode === 'attack' && isPlayerTurn
                  ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                  : 'bg-white/5 text-slate-200 border-white/12 hover:border-amber-400 disabled:opacity-35'
              }`}
              aria-label={
                (language === 'id' ? playerWeapon.nameId : playerWeapon.nameEn) + ` (${playerWeapon.apCost} AP)`
              }
            >
              <Crosshair className="w-4 h-4" />
              <span className="text-[10px] font-bold opacity-80">{playerWeapon.apCost}</span>
            </button>

            <button
              type="button"
              disabled={!isPlayerTurn || player.ap < 1}
              onClick={() => {
                setOpenMenu('none');
                onDefendPlayer();
              }}
              title={
                language === 'id'
                  ? 'Bertahan: saat diserang acak menangkis (-55% DMG) atau melompat ke samping (0 DMG)'
                  : 'Defend: randomly blocks (-55% DMG) or side-jumps to dodge (0 DMG) when attacked'
              }
              className="px-2.5 py-1.5 text-xs font-mono-tabular border bg-sky-500/15 border-sky-400/50 text-sky-200 hover:bg-sky-500 hover:text-slate-950 disabled:opacity-35 flex items-center gap-1.5 whitespace-nowrap transition-colors"
              aria-label={language === 'id' ? 'Bertahan' : 'Defend'}
            >
              <Shield className="w-4 h-4" />
            </button>

            <div className="h-5 w-px bg-white/12 mx-0.5" />

            <button
              type="button"
              disabled={!isPlayerTurn}
              onClick={() => {
                soundFX.playClick();
                setOpenMenu((prev) => (prev === 'weapons' ? 'none' : 'weapons'));
              }}
              className={`px-2.5 py-1.5 text-xs font-mono-tabular border flex items-center gap-1 whitespace-nowrap transition-colors ${
                openMenu === 'weapons'
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-white/5 border-white/12 text-slate-300 hover:border-amber-400 disabled:opacity-35'
              }`}
              aria-label={language === 'id' ? 'Senjata' : 'Weapon'}
              title={language === 'id' ? 'Senjata' : 'Weapon'}
            >
              <Wrench className="w-4 h-4" />
              <ChevronUp
                className={`w-3 h-3 transition-transform ${
                  openMenu === 'weapons' ? 'rotate-180' : ''
                }`}
              />
            </button>

            <button
              type="button"
              disabled={!isPlayerTurn}
              onClick={() => {
                soundFX.playClick();
                setOpenMenu((prev) => (prev === 'items' ? 'none' : 'items'));
              }}
              className={`px-2.5 py-1.5 text-xs font-mono-tabular border flex items-center gap-1 whitespace-nowrap transition-colors ${
                openMenu === 'items'
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                  : 'bg-white/5 border-white/12 text-slate-300 hover:border-emerald-400 disabled:opacity-35'
              }`}
              aria-label={language === 'id' ? 'Item' : 'Items'}
              title={language === 'id' ? `Item (${playerConsumables.length})` : `Items (${playerConsumables.length})`}
            >
              <Backpack className="w-4 h-4" />
              {playerConsumables.length > 0 && (
                <span className="text-[10px] font-bold opacity-80">{playerConsumables.length}</span>
              )}
              <ChevronUp
                className={`w-3 h-3 transition-transform ${
                  openMenu === 'items' ? 'rotate-180' : ''
                }`}
              />
            </button>

            <div className="h-5 w-px bg-white/12 mx-0.5" />

            <button
              type="button"
              disabled={!isPlayerTurn}
              onClick={() => {
                soundFX.playClick();
                setOpenMenu('none');
                onEndPlayerTurn();
              }}
              className="px-3 py-1.5 text-xs font-display font-bold bg-amber-500 hover:bg-amber-400 disabled:opacity-35 text-slate-950 flex items-center gap-1.5 whitespace-nowrap transition-colors"
              aria-label={language === 'id' ? 'Akhiri Giliran' : 'End Turn'}
              title={language === 'id' ? 'Akhiri Giliran' : 'End Turn'}
            >
              <SkipForward className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setOpenMenu('none');
                onExitBattle();
              }}
              className="px-2.5 py-1.5 text-xs font-mono-tabular text-slate-400 hover:text-red-300 hover:bg-white/5 whitespace-nowrap transition-colors flex items-center gap-1"
              aria-label={language === 'id' ? 'Mundur' : 'Flee'}
              title={language === 'id' ? 'Mundur' : 'Flee'}
            >
              <Footprints className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
