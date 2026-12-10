import React, { useMemo, useState } from 'react';
import { Bot, Crosshair, HeartPulse, Shield, Sparkles, Swords } from 'lucide-react';
import { ITEMS, SCRAP_DEFS } from '../data/itemsAndRecipes';
import { t } from '../i18n/translations';
import { CombatEnemy, Language, PartyMember, ScrapId } from '../types/game';
import { getBestSkill, getMemberDefense, getMemberEffectiveMaxHp } from '../utils/gameLogic';
import { soundFX } from '../utils/sound';

const ARENA_W = 9;
const ARENA_H = 7;

const COVER_PILLARS = new Set(['3,1', '5,2', '4,4', '3,5']);

interface TacticalCombatProps {
  language: Language;
  party: PartyMember[];
  enemies: CombatEnemy[];
  energy: number;
  maxEnergy: number;
  inventory: Record<string, number>;
  sectorSpawnId: string;
  onFinishCombat: (result: {
    won: boolean;
    updatedParty: PartyMember[];
    newEnergy: number;
    updatedInventory: Record<string, number>;
    gainedScrap: Partial<Record<ScrapId, number>>;
    gainedCredits: number;
    sectorSpawnId: string;
    enemiesDefeatedCount: number;
  }) => void;
}

type ActionMode = 'move' | 'attack' | 'emp' | 'med';

export const TacticalCombat: React.FC<TacticalCombatProps> = ({
  language,
  party: initialParty,
  enemies: initialEnemies,
  energy: initialEnergy,
  maxEnergy,
  inventory: initialInventory,
  sectorSpawnId,
  onFinishCombat,
}) => {
  const [units, setUnits] = useState<PartyMember[]>(() =>
    initialParty
      .filter((m) => m.recruited)
      .map((m, idx) => ({
        ...m,
        ap: m.maxAp,
        cx: 1,
        cy: 1 + idx * 2,
      }))
  );
  const [enemies, setEnemies] = useState<CombatEnemy[]>(() => initialEnemies);
  const [energy, setEnergy] = useState(initialEnergy);
  const [inventory, setInventory] = useState<Record<string, number>>(() => ({ ...initialInventory }));
  const [selectedUnitId, setSelectedUnitId] = useState<string>(() => units[0]?.id ?? 'protagonist');
  const [mode, setMode] = useState<ActionMode>('attack');
  const [phase, setPhase] = useState<'PLAYER' | 'ENEMY' | 'VICTORY'>('PLAYER');
  const [combatLog, setCombatLog] = useState<string[]>(() => [
    language === 'id'
      ? 'Kontak musuh terdeteksi! Atur posisi dan hemat energi.'
      : 'Hostile contacts detected! Position your squad and watch suit energy.',
  ]);

  const appendLog = (msg: string) => {
    setCombatLog((prev) => [msg, ...prev].slice(0, 14));
  };

  const selectedUnit = units.find((u) => u.id === selectedUnitId && u.hp > 0) ?? units.find((u) => u.hp > 0);
  const bestMedical = getBestSkill(units, 'medical');

  const livingUnits = units.filter((u) => u.hp > 0);
  const livingEnemies = enemies.filter((e) => e.hp > 0);

  const reachableMoveTiles = useMemo(() => {
    if (phase !== 'PLAYER' || mode !== 'move' || !selectedUnit || selectedUnit.ap <= 0) {
      return new Set<string>();
    }
    const set = new Set<string>();
    for (let y = 0; y < ARENA_H; y++) {
      for (let x = 0; x < ARENA_W; x++) {
        const key = `${x},${y}`;
        const dist = Math.abs(x - selectedUnit.cx) + Math.abs(y - selectedUnit.cy);
        const occupied =
          units.some((u) => u.hp > 0 && u.cx === x && u.cy === y) ||
          enemies.some((e) => e.hp > 0 && e.x === x && e.y === y);
        if (dist > 0 && dist <= 2 && !COVER_PILLARS.has(key) && !occupied) {
          set.add(key);
        }
      }
    }
    return set;
  }, [phase, mode, selectedUnit, units, enemies]);

  const checkEndConditions = (nextUnits: PartyMember[], nextEnemies: CombatEnemy[], nextEnergy: number, nextInv: Record<string, number>) => {
    if (nextEnemies.every((e) => e.hp <= 0)) {
      soundFX.playVictory();
      setPhase('VICTORY');
      return true;
    }
    if (nextUnits.every((u) => u.hp <= 0)) {
      soundFX.playWarning();
      onFinishCombat({
        won: false,
        updatedParty: nextUnits,
        newEnergy: nextEnergy,
        updatedInventory: nextInv,
        gainedScrap: {},
        gainedCredits: 0,
        sectorSpawnId,
        enemiesDefeatedCount: 0,
      });
      return true;
    }
    return false;
  };

  const attackTarget = (attacker: PartyMember, target: CombatEnemy, currentUnits: PartyMember[], currentEnemies: CombatEnemy[], currentEnergy: number, currentInv: Record<string, number>) => {
    const weapon = ITEMS[attacker.weaponId];
    const cost = weapon?.energyCost ?? 0;
    const hasPower = currentEnergy >= cost;
    const range = hasPower ? (weapon?.range ?? 1) : 1;
    const dist = Math.abs(attacker.cx - target.x) + Math.abs(attacker.cy - target.y);
    if (dist > range) return null;

    let dmg = hasPower ? (weapon?.damage ?? 10) : 6;
    dmg += attacker.skills.combat * 2;
    if (hasPower && target.kind === 'MECH' && weapon?.bonusVsMech) {
      dmg += weapon.bonusVsMech;
    }

    const nextEnergy = Math.max(0, currentEnergy - (hasPower ? cost : 0));
    const nextEnemies = currentEnemies.map((e) =>
      e.uid === target.uid ? { ...e, hp: Math.max(0, e.hp - dmg) } : e
    );
    const nextUnits = currentUnits.map((u) =>
      u.id === attacker.id ? { ...u, ap: Math.max(0, u.ap - 1) } : u
    );

    if (range > 1 && hasPower) soundFX.playLaser();
    else soundFX.playHit();

    appendLog(
      language === 'id'
        ? `${attacker.name} menyerang ${target.name.id} (${dmg} DMG${hasPower && cost > 0 ? `, -${cost} Wh` : ''}).`
        : `${attacker.name} hits ${target.name.en} for ${dmg} DMG${hasPower && cost > 0 ? ` (-${cost} Wh)` : ''}.`
    );

    return { nextUnits, nextEnemies, nextEnergy, nextInv: currentInv };
  };

  const handleTileClick = (x: number, y: number) => {
    if (phase !== 'PLAYER' || !selectedUnit || selectedUnit.ap <= 0) return;

    const enemyAtTile = enemies.find((e) => e.hp > 0 && e.x === x && e.y === y);
    const allyAtTile = units.find((u) => u.hp > 0 && u.cx === x && u.cy === y);

    if (mode === 'move' && reachableMoveTiles.has(`${x},${y}`)) {
      soundFX.playStep();
      const nextUnits = units.map((u) =>
        u.id === selectedUnit.id ? { ...u, cx: x, cy: y, ap: u.ap - 1 } : u
      );
      setUnits(nextUnits);
      return;
    }

    if (mode === 'attack' && enemyAtTile) {
      const res = attackTarget(selectedUnit, enemyAtTile, units, enemies, energy, inventory);
      if (!res) {
        soundFX.playWarning();
        appendLog(language === 'id' ? 'Target di luar jangkauan senjata!' : 'Target out of weapon range!');
        return;
      }
      setUnits(res.nextUnits);
      setEnemies(res.nextEnemies);
      setEnergy(res.nextEnergy);
      checkEndConditions(res.nextUnits, res.nextEnemies, res.nextEnergy, inventory);
      return;
    }

    if (mode === 'emp' && (inventory.emp_scrap_charge ?? 0) > 0) {
      const dist = Math.abs(selectedUnit.cx - x) + Math.abs(selectedUnit.cy - y);
      if (dist > 4) {
        soundFX.playWarning();
        return;
      }
      soundFX.playLaser();
      const nextInv = { ...inventory, emp_scrap_charge: (inventory.emp_scrap_charge ?? 1) - 1 };
      const nextEnemies = enemies.map((e) => {
        if (e.hp <= 0) return e;
        const d = Math.abs(e.x - x) + Math.abs(e.y - y);
        if (d <= 1) {
          return { ...e, hp: Math.max(0, e.hp - 20), stunnedTurns: 1 };
        }
        return e;
      });
      const nextUnits = units.map((u) =>
        u.id === selectedUnit.id ? { ...u, ap: u.ap - 1 } : u
      );
      setInventory(nextInv);
      setEnemies(nextEnemies);
      setUnits(nextUnits);
      setMode('attack');
      appendLog(
        language === 'id'
          ? `${selectedUnit.name} melempar Granat Kejut Bekas di [${x},${y}]!`
          : `${selectedUnit.name} throws a Scrap Shock Charge at [${x},${y}]!`
      );
      checkEndConditions(nextUnits, nextEnemies, energy, nextInv);
      return;
    }

    if (mode === 'med' && allyAtTile && (inventory.med_patch ?? 0) > 0) {
      const dist = Math.abs(selectedUnit.cx - allyAtTile.cx) + Math.abs(selectedUnit.cy - allyAtTile.cy);
      if (dist > 2) return;
      soundFX.playRecharge();
      const healAmt = 28 + bestMedical * 4;
      const nextInv = { ...inventory, med_patch: (inventory.med_patch ?? 1) - 1 };
      const nextUnits = units.map((u) => {
        if (u.id === allyAtTile.id) {
          return { ...u, hp: Math.min(getMemberEffectiveMaxHp(u), u.hp + healAmt) };
        }
        if (u.id === selectedUnit.id) {
          return { ...u, ap: u.ap - 1 };
        }
        return u;
      });
      setInventory(nextInv);
      setUnits(nextUnits);
      setMode('attack');
      appendLog(
        language === 'id'
          ? `${selectedUnit.name} merawat ${allyAtTile.name} (+${healAmt} HP).`
          : `${selectedUnit.name} patches ${allyAtTile.name} (+${healAmt} HP).`
      );
    }
  };

  const runEnemyTurn = (currentUnits: PartyMember[], currentEnemies: CombatEnemy[], currentEnergy: number, currentInv: Record<string, number>) => {
    setPhase('ENEMY');
    let workingUnits = currentUnits.map((u) => ({ ...u }));
    const workingEnemies = currentEnemies.map((e) => ({ ...e }));

    for (const enemy of workingEnemies) {
      if (enemy.hp <= 0) continue;
      if (enemy.stunnedTurns > 0) {
        enemy.stunnedTurns -= 1;
        appendLog(
          language === 'id'
            ? `${enemy.name.id} lumpuh terkena kejut listrik!`
            : `${enemy.name.en} is stunned and skips its turn!`
        );
        continue;
      }

      for (let step = 0; step < enemy.ap; step++) {
        const targets = workingUnits.filter((u) => u.hp > 0);
        if (targets.length === 0) break;
        targets.sort(
          (a, b) =>
            Math.abs(a.cx - enemy.x) + Math.abs(a.cy - enemy.y) -
            (Math.abs(b.cx - enemy.x) + Math.abs(b.cy - enemy.y))
        );
        const nearest = targets[0];
        const dist = Math.abs(nearest.cx - enemy.x) + Math.abs(nearest.cy - enemy.y);

        if (dist <= enemy.range) {
          const def = getMemberDefense(nearest);
          const dmg = Math.max(2, enemy.damage - def);
          soundFX.playHit();
          workingUnits = workingUnits.map((u) =>
            u.id === nearest.id ? { ...u, hp: Math.max(0, u.hp - dmg) } : u
          );
          appendLog(
            language === 'id'
              ? `${enemy.name.id} menyerang ${nearest.name} (${dmg} DMG).`
              : `${enemy.name.en} strikes ${nearest.name} for ${dmg} DMG.`
          );
        } else {
          // Step closer toward nearest unit
          const candidates = [
            { x: enemy.x + Math.sign(nearest.cx - enemy.x), y: enemy.y },
            { x: enemy.x, y: enemy.y + Math.sign(nearest.cy - enemy.y) },
          ];
          for (const c of candidates) {
            const key = `${c.x},${c.y}`;
            const blocked =
              c.x < 0 ||
              c.x >= ARENA_W ||
              c.y < 0 ||
              c.y >= ARENA_H ||
              COVER_PILLARS.has(key) ||
              workingUnits.some((u) => u.hp > 0 && u.cx === c.x && u.cy === c.y) ||
              workingEnemies.some((e) => e.hp > 0 && e.uid !== enemy.uid && e.x === c.x && e.y === c.y);
            if (!blocked) {
              enemy.x = c.x;
              enemy.y = c.y;
              break;
            }
          }
        }
      }
    }

    const refreshedUnits = workingUnits.map((u) => ({ ...u, ap: u.hp > 0 ? u.maxAp : 0 }));
    setUnits(refreshedUnits);
    setEnemies(workingEnemies);

    if (!checkEndConditions(refreshedUnits, workingEnemies, currentEnergy, currentInv)) {
      setPhase('PLAYER');
      const firstAlive = refreshedUnits.find((u) => u.hp > 0);
      if (firstAlive) setSelectedUnitId(firstAlive.id);
    }
  };

  const executeSquadAi = () => {
    if (phase !== 'PLAYER') return;
    let workingUnits = units.map((u) => ({ ...u }));
    let workingEnemies = enemies.map((e) => ({ ...e }));
    let workingEnergy = energy;

    for (const unit of workingUnits) {
      if (unit.hp <= 0 || !unit.aiAssist || unit.ap <= 0) continue;
      let loops = 0;
      while (unit.ap > 0 && loops < 3) {
        loops++;
        const aliveEnemies = workingEnemies.filter((e) => e.hp > 0);
        if (aliveEnemies.length === 0) break;
        aliveEnemies.sort(
          (a, b) =>
            Math.abs(a.x - unit.cx) + Math.abs(a.y - unit.cy) -
            (Math.abs(b.x - unit.cx) + Math.abs(b.y - unit.cy))
        );
        const target = aliveEnemies[0];
        const weapon = ITEMS[unit.weaponId];
        const range = workingEnergy >= (weapon?.energyCost ?? 0) ? (weapon?.range ?? 1) : 1;
        const dist = Math.abs(target.x - unit.cx) + Math.abs(target.y - unit.cy);

        if (dist <= range) {
          const res = attackTarget(unit, target, workingUnits, workingEnemies, workingEnergy, inventory);
          if (res) {
            workingUnits = res.nextUnits;
            workingEnemies = res.nextEnemies;
            workingEnergy = res.nextEnergy;
            const updatedSelf = workingUnits.find((u) => u.id === unit.id);
            unit.ap = updatedSelf?.ap ?? 0;
          } else {
            break;
          }
        } else {
          // Move 1 tile closer
          const dx = Math.sign(target.x - unit.cx);
          const dy = Math.sign(target.y - unit.cy);
          const steps = [
            { x: unit.cx + dx, y: unit.cy },
            { x: unit.cx, y: unit.cy + dy },
          ];
          let moved = false;
          for (const s of steps) {
            const key = `${s.x},${s.y}`;
            const blocked =
              s.x < 0 ||
              s.x >= ARENA_W ||
              s.y < 0 ||
              s.y >= ARENA_H ||
              COVER_PILLARS.has(key) ||
              workingUnits.some((u) => u.hp > 0 && u.cx === s.x && u.cy === s.y) ||
              workingEnemies.some((e) => e.hp > 0 && e.x === s.x && e.y === s.y);
            if (!blocked) {
              unit.cx = s.x;
              unit.cy = s.y;
              unit.ap -= 1;
              workingUnits = workingUnits.map((u) => (u.id === unit.id ? { ...u, cx: s.x, cy: s.y, ap: unit.ap } : u));
              moved = true;
              break;
            }
          }
          if (!moved) break;
        }
      }
    }

    setUnits(workingUnits);
    setEnemies(workingEnemies);
    setEnergy(workingEnergy);
    checkEndConditions(workingUnits, workingEnemies, workingEnergy, inventory);
  };

  // Victory loot computation
  const gainedScrap: Partial<Record<ScrapId, number>> = {};
  let gainedCredits = 0;
  for (const e of enemies) {
    gainedCredits += e.dropCredits;
    for (const [k, v] of Object.entries(e.dropScrap)) {
      gainedScrap[k as ScrapId] = (gainedScrap[k as ScrapId] ?? 0) + (v ?? 0);
    }
  }

  return (
    <div className="max-w-7xl w-full mx-auto p-4 md:p-6 space-y-5">
      <div className="bg-[#14181F] border border-red-500/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-xs font-mono-tabular text-red-400">
            {phase === 'PLAYER'
              ? t(language, 'turnPlayer')
              : phase === 'ENEMY'
              ? t(language, 'turnEnemy')
              : t(language, 'victoryCombatTitle')}
          </div>
          <h1 className="font-display text-xl font-bold text-slate-100">
            {t(language, 'combatTitle')}
          </h1>
        </div>
        <div className="text-xs font-mono-tabular text-sky-300">
          {t(language, 'energyLabel')}: {energy}/{maxEnergy} Wh
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 bg-[#14181F] border border-[#2D3643] p-4 space-y-4">
          {phase === 'VICTORY' ? (
            <div className="p-6 bg-[#0B0D10] border border-emerald-500/50 space-y-4">
              <h2 className="font-display text-xl font-bold text-emerald-400">
                {t(language, 'victoryCombatTitle')}
              </h2>
              <p className="text-sm text-slate-300">{t(language, 'salvageGained')}:</p>
              <div className="flex flex-wrap gap-3 text-xs font-mono-tabular text-amber-300">
                <span>+{gainedCredits} CR</span>
                {Object.entries(gainedScrap).map(([sid, qty]) => (
                  <span key={sid}>
                    +{qty} {SCRAP_DEFS[sid as ScrapId].name[language]}
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onFinishCombat({
                    won: true,
                    updatedParty: units,
                    newEnergy: energy,
                    updatedInventory: inventory,
                    gainedScrap,
                    gainedCredits,
                    sectorSpawnId,
                    enemiesDefeatedCount: enemies.length,
                  });
                }}
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm"
              >
                {language === 'id' ? 'Kembali ke Terowongan' : 'Return to Mine Grid'}
              </button>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto flex justify-center py-2 bg-[#0B0D10] border border-[#2D3643]">
                <div
                  className="grid gap-1.5 p-2"
                  style={{ gridTemplateColumns: `repeat(${ARENA_W}, minmax(42px, 50px))` }}
                >
                  {Array.from({ length: ARENA_H }).map((_, y) =>
                    Array.from({ length: ARENA_W }).map((__, x) => {
                      const key = `${x},${y}`;
                      const isCover = COVER_PILLARS.has(key);
                      const ally = units.find((u) => u.hp > 0 && u.cx === x && u.cy === y);
                      const enemy = enemies.find((e) => e.hp > 0 && e.x === x && e.y === y);
                      const isReachable = reachableMoveTiles.has(key);
                      const isSelectedAlly = ally && selectedUnit?.id === ally.id;

                      let style = 'bg-[#12171F] border-[#253040] text-slate-600';
                      let label = '·';

                      if (isCover) {
                        style = 'bg-[#262B34] border-[#3B4454] text-slate-500';
                        label = '#';
                      } else if (isReachable) {
                        style = 'bg-emerald-950/70 border-emerald-400/80 text-emerald-300 cursor-pointer hover:bg-emerald-900/70';
                      }

                      if (ally) {
                        style = isSelectedAlly
                          ? 'bg-amber-500 border-amber-200 text-slate-950 font-bold cursor-pointer'
                          : 'bg-amber-600/80 border-amber-400 text-slate-950 font-bold cursor-pointer';
                        label = ally.name.slice(0, 2).toUpperCase();
                      } else if (enemy) {
                        style = 'bg-red-950 border-red-400 text-red-200 font-bold cursor-pointer hover:bg-red-900';
                        label = enemy.symbol;
                      }

                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            if (ally && mode !== 'med') {
                              soundFX.playClick();
                              setSelectedUnitId(ally.id);
                              return;
                            }
                            handleTileClick(x, y);
                          }}
                          className={`w-11 h-11 sm:w-12 sm:h-12 border font-mono-tabular text-xs flex flex-col items-center justify-center transition-colors ${style}`}
                        >
                          <span>{label}</span>
                          {ally && <span className="text-[9px] leading-none">{ally.hp}</span>}
                          {enemy && <span className="text-[9px] leading-none">{enemy.hp}</span>}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <p className="text-xs text-slate-400">{t(language, 'combatHint')}</p>

              {/* Tactical Action Controls */}
              <div className="pt-3 border-t border-[#2D3643] flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setMode('move');
                    }}
                    className={`px-3 py-2 border text-xs font-display font-semibold flex items-center gap-1.5 ${
                      mode === 'move'
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-[#0B0D10] text-slate-200 border-[#2D3643] hover:border-emerald-400'
                    }`}
                  >
                    <Shield className="w-4 h-4" />
                    <span>{t(language, 'moveBtn')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setMode('attack');
                    }}
                    className={`px-3 py-2 border text-xs font-display font-semibold flex items-center gap-1.5 ${
                      mode === 'attack'
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-[#0B0D10] text-slate-200 border-[#2D3643] hover:border-amber-400'
                    }`}
                  >
                    <Crosshair className="w-4 h-4" />
                    <span>{t(language, 'attackBtn')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={(inventory.emp_scrap_charge ?? 0) === 0}
                    onClick={() => {
                      soundFX.playClick();
                      setMode('emp');
                    }}
                    className={`px-3 py-2 border text-xs font-display font-semibold flex items-center gap-1.5 ${
                      mode === 'emp'
                        ? 'bg-sky-400 text-slate-950 border-sky-300'
                        : (inventory.emp_scrap_charge ?? 0) > 0
                        ? 'bg-[#0B0D10] text-sky-300 border-[#2D3643] hover:border-sky-400'
                        : 'bg-[#0B0D10] text-slate-600 border-[#2D3643] cursor-not-allowed'
                    }`}
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Shock ({inventory.emp_scrap_charge ?? 0})</span>
                  </button>

                  <button
                    type="button"
                    disabled={(inventory.med_patch ?? 0) === 0}
                    onClick={() => {
                      soundFX.playClick();
                      setMode('med');
                    }}
                    className={`px-3 py-2 border text-xs font-display font-semibold flex items-center gap-1.5 ${
                      mode === 'med'
                        ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                        : (inventory.med_patch ?? 0) > 0
                        ? 'bg-[#0B0D10] text-emerald-300 border-[#2D3643] hover:border-emerald-400'
                        : 'bg-[#0B0D10] text-slate-600 border-[#2D3643] cursor-not-allowed'
                    }`}
                  >
                    <HeartPulse className="w-4 h-4" />
                    <span>Med ({inventory.med_patch ?? 0})</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {units.some((u) => u.hp > 0 && u.aiAssist && u.ap > 0) && (
                    <button
                      type="button"
                      onClick={executeSquadAi}
                      className="px-3.5 py-2 border border-sky-500/60 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-xs font-display font-semibold flex items-center gap-1.5"
                    >
                      <Bot className="w-4 h-4" />
                      <span>{t(language, 'runAiTurnBtn')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => runEnemyTurn(units, enemies, energy, inventory)}
                    className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-display font-bold flex items-center gap-1.5"
                  >
                    <Swords className="w-4 h-4" />
                    <span>{t(language, 'endTurnBtn')}</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Combat Right Panel: Squad AP & Enemy Roster + Log */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-[#14181F] border border-[#2D3643] p-4 space-y-3">
            <h3 className="font-display font-semibold text-sm text-amber-400 border-b border-[#2D3643] pb-2">
              {t(language, 'partyLabel')}
            </h3>
            {units.map((u) => {
              const weapon = ITEMS[u.weaponId];
              const active = selectedUnit?.id === u.id && u.hp > 0;
              return (
                <div
                  key={u.id}
                  className={`p-2.5 border ${
                    active ? 'bg-[#1C222B] border-amber-400' : 'bg-[#0B0D10] border-[#2D3643]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={u.hp <= 0}
                      onClick={() => setSelectedUnitId(u.id)}
                      className="font-display font-bold text-xs text-slate-100 hover:text-amber-400 text-left"
                    >
                      {u.name}
                    </button>
                    <span className="font-mono-tabular text-xs text-emerald-400">
                      HP {u.hp}/{getMemberEffectiveMaxHp(u)} · AP {u.ap}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-[11px] font-mono-tabular text-slate-400">
                    <span>
                      {weapon?.name[language]} (RNG {weapon?.range ?? 1} · {weapon?.energyCost ?? 0} Wh)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setUnits((prev) =>
                          prev.map((m) => (m.id === u.id ? { ...m, aiAssist: !m.aiAssist } : m))
                        );
                      }}
                      className={`px-1.5 py-0.5 border text-[10px] ${
                        u.aiAssist
                          ? 'border-sky-400 text-sky-300'
                          : 'border-[#2D3643] text-slate-500'
                      }`}
                    >
                      AI: {u.aiAssist ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-[#14181F] border border-[#2D3643] p-4 space-y-2.5">
            <h3 className="font-display font-semibold text-sm text-red-400 border-b border-[#2D3643] pb-2">
              {language === 'id' ? 'Target Musuh' : 'Hostiles'} ({livingEnemies.length})
            </h3>
            {enemies.map((e) => (
              <div key={e.uid} className="flex items-center justify-between text-xs font-mono-tabular">
                <span className={e.hp > 0 ? 'text-slate-200' : 'text-slate-600 line-through'}>
                  [{e.symbol}] {e.name[language]}
                </span>
                <span className={e.hp > 0 ? 'text-red-400' : 'text-slate-600'}>
                  {e.hp > 0 ? `${e.hp}/${e.maxHp}` : 'DOWN'}
                </span>
              </div>
            ))}
          </div>

          <div className="bg-[#14181F] border border-[#2D3643] p-4">
            <h3 className="font-display font-semibold text-sm text-slate-200 border-b border-[#2D3643] pb-2 mb-2">
              {language === 'id' ? 'Log Tempur' : 'Combat Feed'}
            </h3>
            <div className="space-y-1.5 max-h-48 overflow-y-auto crt-scroll text-xs text-slate-300">
              {combatLog.map((line, i) => (
                <div key={i} className="border-b border-[#1E242E] pb-1">
                  {line}
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
