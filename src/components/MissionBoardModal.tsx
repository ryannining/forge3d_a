import React, { useState } from 'react';
import { Banknote, CalendarClock, Check, Coins, Crosshair, MapPin, ShieldAlert, X } from 'lucide-react';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';
import { BATTLE_ITEMS, SquadMemberState } from '../engine/battleSystem';
import { MISSION_ZONES } from '../data/missions';
import {
  Mission,
  MissionBoardState,
  MissionStatus,
  MAX_ACTIVE_MISSIONS,
  QuestContext,
  computeInsurance,
  activeMissions,
  lockedMissions,
  offeredMissions,
} from '../engine/missionSystem';

interface MissionBoardModalProps {
  language: Language;
  board: MissionBoardState;
  squad: SquadMemberState[];
  squadCredits: number;
  /** Tier A — konteks prasyarat quest (flag + misi selesai + power). */
  questCtx: QuestContext;
  onAccept: (missionId: string) => void;
  onTurnIn: (missionId: string) => void;
  onCancel: (missionId: string) => void;
  onClose: () => void;
}

type BoardTab = 'available' | 'active' | 'history';

const StatusBadge: React.FC<{ language: Language; status: MissionStatus }> = ({ language, status }) => {
  const map: Record<MissionStatus, { label: string; cls: string }> = {
    available: { label: language === 'id' ? 'Tersedia' : 'Available', cls: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' },
    active: { label: language === 'id' ? 'Berjalan' : 'Active', cls: 'bg-sky-500/15 border-sky-500/40 text-sky-300' },
    completed: { label: language === 'id' ? 'Selesai' : 'Completed', cls: 'bg-amber-500/15 border-amber-500/40 text-amber-300' },
    failed: { label: language === 'id' ? 'Gagal' : 'Failed', cls: 'bg-red-500/15 border-red-500/40 text-red-300' },
    expired: { label: language === 'id' ? 'Kedaluwarsa' : 'Expired', cls: 'bg-red-500/15 border-red-500/40 text-red-300' },
    cancelled: { label: language === 'id' ? 'Dibatalkan' : 'Cancelled', cls: 'bg-slate-500/15 border-slate-500/40 text-slate-300' },
  };
  const s = map[status];
  return (
    <span className={`text-[9px] font-mono-tabular font-bold px-1.5 py-0.5 border ${s.cls}`}>{s.label}</span>
  );
};

const RewardChips: React.FC<{ language: Language; mission: Mission }> = ({ language, mission }) => (
  <div className="flex flex-wrap items-center gap-1.5">
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#0B0D10] border border-amber-500/50 text-amber-300 text-[10px] font-mono-tabular font-bold">
      <Coins className="w-3 h-3" />
      {mission.rewards.credits} CR
    </span>
    {mission.rewards.items.map((it) => {
      const def = BATTLE_ITEMS[it.itemId];
      const name = def ? (language === 'id' ? def.nameId : def.nameEn) : it.itemId;
      return (
        <span
          key={it.itemId}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#0B0D10] border border-[#2D3643] text-slate-300 text-[10px] font-mono-tabular"
        >
          {name} ×{it.qty}
        </span>
      );
    })}
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#0B0D10] border border-sky-500/40 text-sky-300 text-[10px] font-mono-tabular">
      <ShieldAlert className="w-3 h-3" />
      {language === 'id' ? 'Asuransi' : 'Insurance'} {computeInsurance(mission.rewards.credits)} CR
    </span>
  </div>
);

export const MissionBoardModal: React.FC<MissionBoardModalProps> = ({
  language,
  board,
  squad,
  squadCredits,
  questCtx,
  onAccept,
  onTurnIn,
  onCancel,
  onClose,
}) => {
  const [tab, setTab] = useState<BoardTab>('available');
  const active = activeMissions(board);
  const available = offeredMissions(board, questCtx);
  const locked = lockedMissions(board, questCtx);
  const history = board.missions.filter((m) => m.status !== 'available' && m.status !== 'active').slice(-12).reverse();

  const canAcceptMore = active.length < MAX_ACTIVE_MISSIONS;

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
      <div className="w-full max-w-4xl max-h-[92vh] bg-[#0E1117] border border-[#2D3643] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-4 md:px-5 py-3 bg-[#14181F] border-b border-[#2D3643] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 bg-[#0B0D10] border border-amber-500/60 flex items-center justify-center">
              <Crosshair className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h2 className="font-display font-bold text-sm md:text-base text-slate-100">
                {language === 'id' ? 'Papan Misi "Red Dust"' : '"Red Dust" Mission Board'}
              </h2>
              <div className="text-[11px] text-slate-400">
                {language === 'id'
                  ? `${active.length}/${MAX_ACTIVE_MISSIONS} misi aktif · ${available.length}/5 tersedia`
                  : `${active.length}/${MAX_ACTIVE_MISSIONS} active missions · ${available.length}/5 available`}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="px-3 py-1.5 bg-[#0B0D10] border border-amber-500/50 flex items-center gap-1.5 text-xs font-mono-tabular">
              <Coins className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-amber-300 font-bold tabular-nums">{squadCredits} CR</span>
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

        {/* Tabs */}
        <div className="px-4 py-2 bg-[#11151C] border-b border-[#222935] flex items-center gap-1.5">
          {([
            ['available', language === 'id' ? `Tersedia (${available.length})` : `Available (${available.length})`],
            ['active', language === 'id' ? `Aktif (${active.length})` : `Active (${active.length})`],
            ['history', language === 'id' ? 'Riwayat' : 'History'],
          ] as [BoardTab, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                soundFX.playClick();
                setTab(key);
              }}
              className={`px-3 py-1.5 text-xs font-display font-bold border transition-colors ${
                tab === key
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : 'bg-[#14181F] text-slate-300 border-[#262E3A] hover:border-amber-400'
              }`}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto text-[10px] font-mono-tabular text-slate-500">
            {language === 'id'
              ? 'Asuransi hangus apa pun hasilnya · Senjata & isi bank selalu aman'
              : 'Insurance is forfeited either way · Weapons & bank items always safe'}
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 md:p-5 bg-[#0B0D10] space-y-3">
          {tab === 'available' && (
            <>
              {available.length === 0 && (
                <div className="p-8 bg-[#14181F] border border-[#262E3A] text-center text-xs text-slate-400">
                  {language === 'id'
                    ? 'Belum ada misi baru. Selesaikan misi lain — papan akan mengisi sendiri.'
                    : 'No new missions yet. Complete a mission — the board refills itself.'}
                </div>
              )}
              {available.map((m) => {
                const insurance = computeInsurance(m.rewards.credits);
                const zone = MISSION_ZONES[m.zoneId];
                const affordable = squadCredits >= insurance;
                return (
                  <div key={m.id} className="p-3.5 bg-[#14181F] border border-[#262E3A] space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-display font-bold text-sm text-slate-100">
                            {language === 'id' ? m.titleId : m.titleEn}
                          </h3>
                          <span className="text-[10px] font-mono-tabular text-amber-300">
                            {'★'.repeat(m.difficulty)}
                          </span>
                          <span className="text-[9px] font-mono-tabular px-1.5 py-0.5 border border-[#2D3643] text-slate-400 uppercase">
                            {m.source === 'ai' ? 'AI' : 'PAPAN'}
                          </span>
                          {m.uncancellable && (
                            <span className="text-[9px] font-mono-tabular font-bold px-1.5 py-0.5 border border-amber-500/60 bg-amber-500/10 text-amber-300 uppercase">
                              {language === 'id' ? 'Kampanye' : 'Campaign'}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug mt-1">
                          {language === 'id' ? m.briefId : m.briefEn}
                        </p>
                      </div>
                      {m.deadlineSol !== undefined && (
                        <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-mono-tabular text-slate-400 border border-[#2D3643] px-1.5 py-1">
                          <CalendarClock className="w-3 h-3" />
                          {language === 'id' ? `Sol ${m.deadlineSol}` : `Sol ${m.deadlineSol}`}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono-tabular text-slate-300">
                      {zone && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#0B0D10] border border-[#2D3643]">
                          <MapPin className="w-3 h-3 text-emerald-400" />
                          {language === 'id' ? zone.labelId : zone.labelEn}
                        </span>
                      )}
                      {m.objectives.map((o) => (
                        <span key={o.labelEn} className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#0B0D10] border border-[#2D3643]">
                          {language === 'id' ? o.labelId : o.labelEn}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <RewardChips language={language} mission={m} />
                      <button
                        type="button"
                        disabled={!canAcceptMore || !affordable}
                        onClick={() => {
                          soundFX.playCraft();
                          onAccept(m.id);
                        }}
                        title={
                          !canAcceptMore
                            ? language === 'id'
                              ? 'Maksimal 3 misi aktif.'
                              : 'Max 3 active missions.'
                            : !affordable
                            ? language === 'id'
                              ? `Butuh ${insurance} CR untuk asuransi.`
                              : `Need ${insurance} CR for insurance.`
                            : undefined
                        }
                        className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-35 disabled:cursor-not-allowed text-slate-950 text-xs font-display font-bold flex items-center gap-1.5"
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        {language === 'id' ? `Terima (-${insurance} CR)` : `Accept (-${insurance} CR)`}
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Tier A — misi yang masih terkunci prasyarat (tidak bisa diterima) */}
              {locked.length > 0 && (
                <div className="pt-2 space-y-2">
                  <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-500">
                    {language === 'id' ? 'Belum terbuka' : 'Locked'}
                  </div>
                  {locked.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 bg-[#101419] border border-[#232A35] opacity-60 space-y-1"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <ShieldAlert className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <h3 className="font-display font-bold text-xs text-slate-400">
                          {language === 'id' ? m.titleId : m.titleEn}
                        </h3>
                      </div>
                      <p className="text-[10px] text-slate-500 leading-snug">
                        {language === 'id' ? 'Prasyarat: ' : 'Requires: '}
                        {[
                          ...(m.requires?.flags ?? []).map((f) =>
                            language === 'id' ? `flag ${f}` : `flag ${f}`
                          ),
                          ...(m.requires?.missionsCompleted ?? []).map((id) =>
                            language === 'id' ? `misi ${id}` : `mission ${id}`
                          ),
                          ...(m.requires?.minPower ? [`power ${m.requires.minPower}`] : []),
                        ].join(' · ')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'active' && (
            <>
              {active.length === 0 && (
                <div className="p-8 bg-[#14181F] border border-[#262E3A] text-center text-xs text-slate-400">
                  {language === 'id' ? 'Tidak ada misi berjalan.' : 'No active missions.'}
                </div>
              )}
              {active.map((m) => {
                const zone = MISSION_ZONES[m.zoneId];
                // Progress objective collect dihitung langsung dari tas regu.
                const effectiveProgress = m.objectives.map((o, i) =>
                  o.kind === 'collect_item'
                    ? squad.reduce(
                        (sum, member) =>
                          sum + (member.inventory.find((s) => s.itemId === o.targetObjectId)?.qty ?? 0),
                        0
                      )
                    : m.progress[i] ?? 0
                );
                const allDone = m.objectives.every((o, i) => effectiveProgress[i] >= (o.targetCount ?? 1));
                const needsTurnIn = m.objectives.some((o) => o.kind === 'collect_item');
                return (
                  <div key={m.id} className="p-3.5 bg-[#14181F] border border-sky-500/40 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-display font-bold text-sm text-slate-100">
                        {language === 'id' ? m.titleId : m.titleEn}
                      </h3>
                      {m.deadlineSol !== undefined && (
                        <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-mono-tabular text-slate-400 border border-[#2D3643] px-1.5 py-1">
                          <CalendarClock className="w-3 h-3" />
                          {language === 'id' ? `Deadline Sol ${m.deadlineSol}` : `Deadline Sol ${m.deadlineSol}`}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      {m.objectives.map((o, i) => {
                        const target = o.targetCount ?? 1;
                        const cur = Math.min(effectiveProgress[i], target);
                        const done = cur >= target;
                        return (
                          <div key={o.labelEn} className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular">
                            <span className={done ? 'text-emerald-300' : 'text-slate-300'}>
                              {language === 'id' ? o.labelId : o.labelEn}
                            </span>
                            <span className={`font-bold tabular-nums ${done ? 'text-emerald-300' : 'text-sky-300'}`}>
                              {cur}/{target}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {zone && (
                      <div className="flex items-center gap-1.5 text-[10px] font-mono-tabular text-slate-400">
                        <MapPin className="w-3 h-3 text-emerald-400" />
                        {language === 'id' ? zone.labelId : zone.labelEn}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <RewardChips language={language} mission={m} />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={Boolean(m.uncancellable)}
                          title={
                            m.uncancellable
                              ? language === 'id'
                                ? 'Misi kampanye tidak bisa dibatalkan'
                                : 'Campaign missions cannot be cancelled'
                              : undefined
                          }
                          onClick={() => {
                            soundFX.playClick();
                            onCancel(m.id);
                          }}
                          className="px-2.5 py-1.5 bg-red-500/15 border border-red-400/70 hover:bg-red-500 hover:text-slate-950 text-red-300 text-[11px] font-display font-bold disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          {language === 'id' ? 'Batalkan' : 'Cancel'}
                        </button>
                        {needsTurnIn && (
                          <button
                            type="button"
                            disabled={!allDone}
                            onClick={() => {
                              soundFX.playCraft();
                              onTurnIn(m.id);
                            }}
                            className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-35 disabled:cursor-not-allowed text-slate-950 text-xs font-display font-bold flex items-center gap-1.5"
                          >
                            <Check className="w-3.5 h-3.5" />
                            {allDone
                              ? language === 'id'
                                ? 'Serahkan'
                                : 'Turn In'
                              : language === 'id'
                              ? 'Item belum lengkap'
                              : 'Items missing'}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="text-[10px] font-mono-tabular text-slate-500">
                      {language === 'id'
                        ? 'Gagal/batal = asuransi hangus · senjata & bank tetap aman'
                        : 'Lose/cancel = insurance forfeited · weapons & bank stay safe'}
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'history' && (
            <>
              {history.length === 0 && (
                <div className="p-8 bg-[#14181F] border border-[#262E3A] text-center text-xs text-slate-400">
                  {language === 'id' ? 'Belum ada riwayat.' : 'No history yet.'}
                </div>
              )}
              {history.map((m) => (
                <div key={m.id + m.status} className="px-3 py-2.5 bg-[#14181F] border border-[#262E3A] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-display font-semibold text-xs text-slate-200 truncate">
                      {language === 'id' ? m.titleId : m.titleEn}
                    </div>
                    <div className="text-[10px] font-mono-tabular text-slate-500">
                      {language === 'id' ? 'Reward' : 'Reward'} {m.rewards.credits} CR · {language === 'id' ? 'Asuransi' : 'Insurance'} {m.insurancePaid} CR
                    </div>
                  </div>
                  <StatusBadge language={language} status={m.status} />
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
