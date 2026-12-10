import React from 'react';
import { BookOpen, Check, Clock, Lock, X } from 'lucide-react';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';
import { CAMPAIGN_MISSIONS } from '../data/missions';
import { Mission, MissionBoardState, MissionRequirements, meetsRequirements, QuestContext } from '../engine/missionSystem';
import { MISSION_ZONES } from '../data/missions';

interface QuestJournalModalProps {
  language: Language;
  board: MissionBoardState;
  questCtx: QuestContext;
  completedMissionIds: string[];
  onClose: () => void;
}

type StageState = 'completed' | 'active' | 'available' | 'locked';

const requirementHints = (
  req: MissionRequirements | undefined,
  language: Language
): string[] => {
  if (!req) return [];
  const out: string[] = [];
  for (const f of req.flags ?? []) out.push(language === 'id' ? `flag: ${f}` : `flag: ${f}`);
  for (const id of req.missionsCompleted ?? []) {
    out.push(language === 'id' ? `misi selesai: ${id}` : `mission completed: ${id}`);
  }
  if (typeof req.minPower === 'number') {
    out.push(language === 'id' ? `power regu ≥ ${req.minPower}` : `squad power ≥ ${req.minPower}`);
  }
  return out;
};

const stageState = (
  mission: Mission | undefined,
  completed: boolean,
  ctx: QuestContext,
  templateRequires: MissionRequirements | undefined
): StageState => {
  if (completed) return 'completed';
  if (mission?.status === 'active') return 'active';
  if (mission && mission.status === 'available') return 'available';
  if (meetsRequirements(templateRequires, ctx)) return 'available';
  return 'locked';
};

const StateIcon: React.FC<{ state: StageState }> = ({ state }) => {
  if (state === 'completed') return <Check className="w-3.5 h-3.5 text-emerald-400" />;
  if (state === 'active') return <Clock className="w-3.5 h-3.5 text-sky-400" />;
  if (state === 'available') return <BookOpen className="w-3.5 h-3.5 text-amber-400" />;
  return <Lock className="w-3.5 h-3.5 text-slate-500" />;
};

const stateLabel = (s: StageState, language: Language): string => {
  if (s === 'completed') return language === 'id' ? 'Selesai' : 'Completed';
  if (s === 'active') return language === 'id' ? 'Berjalan' : 'Active';
  if (s === 'available') return language === 'id' ? 'Tersedia di papan' : 'On the board';
  return language === 'id' ? 'Terkunci' : 'Locked';
};

const stateCls = (s: StageState): string => {
  if (s === 'completed') return 'border-emerald-500/40 bg-emerald-500/5';
  if (s === 'active') return 'border-sky-500/40 bg-sky-500/5';
  if (s === 'available') return 'border-amber-500/40 bg-amber-500/5';
  return 'border-[#232A35] bg-[#0F1319] opacity-70';
};

export const QuestJournalModal: React.FC<QuestJournalModalProps> = ({
  language,
  board,
  questCtx,
  completedMissionIds,
  onClose,
}) => {
  const total = CAMPAIGN_MISSIONS.length;
  const doneCount = CAMPAIGN_MISSIONS.filter((t) => completedMissionIds.includes(t.id)).length;
  const pct = Math.round((doneCount / total) * 100);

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
      <div className="w-full max-w-2xl max-h-[88vh] bg-[#0B0D10] border border-[#2D3643] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#2D3643] bg-[#14181F]">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-amber-400" />
            <h2 className="font-display font-bold text-sm text-amber-300">
              {language === 'id' ? 'Jurnal Quest' : 'Quest Journal'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onClose();
            }}
            className="p-1 text-slate-400 hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Progress */}
        <div className="px-4 py-2.5 border-b border-[#2D3643] bg-[#0D1117]">
          <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-400 mb-1">
            <span>
              {language === 'id' ? 'Jejak Proscenium' : 'Proscenium Trail'}
            </span>
            <span className="text-amber-300 font-bold">
              {doneCount}/{total} · {pct}%
            </span>
          </div>
          <div className="h-1.5 bg-[#1A2029] border border-[#262E3A]">
            <div
              className="h-full bg-amber-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Stages */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {CAMPAIGN_MISSIONS.map((tpl, idx) => {
            const mission = board.missions.find((m) => m.id === tpl.id);
            const completed = completedMissionIds.includes(tpl.id);
            const state = stageState(mission, completed, questCtx, tpl.requires);
            const zone = MISSION_ZONES[tpl.zoneId];
            const hints = state === 'locked' ? requirementHints(tpl.requires, language) : [];
            return (
              <div key={tpl.id} className={`p-3 border space-y-1.5 ${stateCls(state)}`}>
                <div className="flex items-start gap-2">
                  <div className="shrink-0 mt-0.5">
                    <StateIcon state={state} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[9px] font-mono-tabular text-slate-500">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <h3
                        className={`font-display font-bold text-xs ${
                          state === 'locked' ? 'text-slate-400' : 'text-slate-100'
                        }`}
                      >
                        {language === 'id' ? tpl.titleId : tpl.titleEn}
                      </h3>
                      <span className="text-[9px] font-mono-tabular px-1.5 py-0.5 border border-[#2D3643] text-slate-400 uppercase">
                        {stateLabel(state, language)}
                      </span>
                    </div>
                    {state !== 'locked' && (
                      <p className="text-[10px] text-slate-400 leading-snug mt-1">
                        {language === 'id' ? tpl.briefId : tpl.briefEn}
                      </p>
                    )}
                    {zone && state !== 'locked' && (
                      <div className="text-[10px] font-mono-tabular text-slate-500 mt-1">
                        {language === 'id' ? 'Zona: ' : 'Zone: '}
                        {language === 'id' ? zone.labelId : zone.labelEn}
                      </div>
                    )}
                    {hints.length > 0 && (
                      <div className="text-[10px] font-mono-tabular text-slate-500 mt-1">
                        {language === 'id' ? 'Butuh: ' : 'Requires: '}
                        {hints.join(' · ')}
                      </div>
                    )}
                    {state === 'active' && mission && (
                      <div className="mt-1.5 space-y-1">
                        {mission.objectives.map((o, i) => (
                          <div
                            key={i}
                            className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-300"
                          >
                            <span className="truncate">
                              {language === 'id' ? o.labelId : o.labelEn}
                            </span>
                            <span className="text-sky-300 shrink-0 ml-2">
                              {mission.progress[i] ?? 0}/{o.targetCount ?? 1}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
