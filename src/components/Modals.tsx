import React from 'react';
import { X } from 'lucide-react';
import { ITEMS } from '../data/itemsAndRecipes';
import { t } from '../i18n/translations';
import { GameState, Language, SaveSlotMeta } from '../types/game';
import { getActiveParty, getMemberDefense, getMemberEffectiveMaxHp } from '../utils/gameLogic';
import { soundFX } from '../utils/sound';

interface CrewGearModalProps {
  state: GameState;
  onClose: () => void;
  onEquipItem: (memberId: string, itemId: string) => void;
  onUseConsumable: (itemId: string, targetMemberId?: string) => void;
  onToggleAiAssist: (memberId: string) => void;
}

export const CrewGearModal: React.FC<CrewGearModalProps> = ({
  state,
  onClose,
  onEquipItem,
  onUseConsumable,
  onToggleAiAssist,
}) => {
  const lang = state.language;
  const activeParty = getActiveParty(state.party);
  const ownedItems = Object.entries(state.inventory)
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => ({ def: ITEMS[id], qty }))
    .filter((x) => Boolean(x.def));

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="max-w-4xl w-full max-h-[90vh] overflow-y-auto crt-scroll bg-[#14181F] border border-[#2D3643] p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-[#2D3643] pb-3">
          <h2 className="font-display text-xl font-bold text-amber-400">
            {t(lang, 'navParty')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(lang, 'closeBtn')}
            className="p-1.5 border border-[#2D3643] text-slate-300 hover:text-amber-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {activeParty.map((m) => (
            <div key={m.id} className="p-4 bg-[#0B0D10] border border-[#2D3643] space-y-3">
              <div className="flex items-center gap-3">
                <img
                  src={m.portrait}
                  alt={m.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 object-cover border border-[#2D3643]"
                />
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-slate-100 truncate">{m.name}</div>
                  <div className="text-xs text-amber-400 truncate">{m.role[lang]}</div>
                </div>
              </div>

              <div className="text-xs font-mono-tabular space-y-1 text-slate-300">
                <div>HP {m.hp}/{getMemberEffectiveMaxHp(m)} · DEF {getMemberDefense(m)}</div>
                <div>
                  {t(lang, 'skillMining')} {m.skills.mining} · {t(lang, 'skillScrap')} {m.skills.scrapcraft} · {t(lang, 'skillCombat')} {m.skills.combat}
                </div>
                <div>
                  {t(lang, 'skillTech')} {m.skills.tech} · {t(lang, 'skillMedical')} {m.skills.medical}
                </div>
              </div>

              <div className="pt-2 border-t border-[#1E242E] text-xs space-y-1">
                <div className="text-slate-400">
                  WPN: <span className="text-slate-100">{ITEMS[m.weaponId]?.name[lang]}</span>
                </div>
                <div className="text-slate-400">
                  ARM: <span className="text-slate-100">{ITEMS[m.armorId]?.name[lang]}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onToggleAiAssist(m.id);
                }}
                className="w-full py-1.5 border border-[#2D3643] bg-[#14181F] hover:border-sky-400 text-xs font-mono-tabular text-sky-300"
              >
                {t(lang, 'aiToggleLabel')}: {m.aiAssist ? 'ON' : 'OFF'}
              </button>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-mono-tabular text-slate-400">
            {lang === 'id' ? 'Tas Perlengkapan & Konsumsi' : 'Equipment & Supply Bag'}
          </h3>
          {ownedItems.length === 0 ? (
            <p className="text-xs text-slate-500">
              {lang === 'id' ? 'Tas kosong.' : 'Inventory is empty.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {ownedItems.map(({ def, qty }) => (
                <div
                  key={def.id}
                  className="p-3.5 bg-[#0B0D10] border border-[#2D3643] flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-semibold text-sm text-slate-100">
                        {def.name[lang]}
                      </span>
                      <span className="font-mono-tabular text-xs text-amber-400">x{qty}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{def.description[lang]}</p>
                  </div>

                  {def.category === 'consumable' && !def.combatDamage && !def.stabilizeCeiling && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playRecharge();
                        onUseConsumable(def.id);
                      }}
                      className="self-start px-3 py-1 bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs"
                    >
                      {t(lang, 'useBtn')}
                    </button>
                  )}

                  {(def.category === 'weapon' || def.category === 'armor') && (
                    <div className="flex flex-wrap gap-1.5">
                      {activeParty.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            soundFX.playClick();
                            onEquipItem(m.id, def.id);
                          }}
                          className="px-2.5 py-1 border border-[#2D3643] bg-[#14181F] hover:border-amber-400 text-[11px] font-mono-tabular text-slate-200"
                        >
                          {t(lang, 'equipBtn')} → {m.name.split(' ')[0]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface SaveLoadModalProps {
  language: Language;
  canSaveCurrent: boolean;
  slots: Record<string, SaveSlotMeta | null>;
  onSave: (slotId: string) => void;
  onLoad: (slotId: string) => void;
  onDelete: (slotId: string) => void;
  onClose: () => void;
}

export const SaveLoadModal: React.FC<SaveLoadModalProps> = ({
  language,
  canSaveCurrent,
  slots,
  onSave,
  onLoad,
  onDelete,
  onClose,
}) => {
  const slotIds = ['autosave', 'slot_1', 'slot_2', 'slot_3'];
  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="max-w-xl w-full bg-[#14181F] border border-[#2D3643] p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-[#2D3643] pb-3">
          <h2 className="font-display text-xl font-bold text-amber-400">
            {t(language, 'saveModalTitle')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(language, 'closeBtn')}
            className="p-1.5 border border-[#2D3643] text-slate-300 hover:text-amber-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          {slotIds.map((sid) => {
            const meta = slots[sid];
            return (
              <div
                key={sid}
                className="p-3.5 bg-[#0B0D10] border border-[#2D3643] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="font-mono-tabular text-xs font-bold text-amber-400">
                    {sid.toUpperCase()}
                  </div>
                  {meta ? (
                    <div className="text-xs text-slate-300 mt-0.5 font-mono-tabular">
                      {meta.protagonistName} · Sol {meta.sol} · Sector {meta.sectorId} · {meta.energy} Wh
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500 mt-0.5">{t(language, 'emptySlot')}</div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {canSaveCurrent && sid !== 'autosave' && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playCraft();
                        onSave(sid);
                      }}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs"
                    >
                      {t(language, 'saveSlot')}
                    </button>
                  )}
                  {meta && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          onLoad(sid);
                        }}
                        className="px-3 py-1.5 border border-[#2D3643] bg-[#14181F] hover:border-sky-400 text-sky-300 font-display font-semibold text-xs"
                      >
                        {t(language, 'loadSlot')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          soundFX.playWarning();
                          onDelete(sid);
                        }}
                        className="px-2.5 py-1.5 border border-[#2D3643] bg-[#14181F] hover:border-red-400 text-red-300 font-display text-xs"
                      >
                        {t(language, 'deleteSlot')}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface ManualModalProps {
  language: Language;
  onClose: () => void;
}

export const ManualModal: React.FC<ManualModalProps> = ({ language, onClose }) => {
  const sections =
    language === 'id'
      ? [
          {
            title: '1. Cerita & Latar (Terinspirasi Mines of Titan)',
            body: 'Anda adalah pekerja biasa yang datang ke Koloni Primus, Mars untuk mencari nafkah, namun terjebak utang dermaga saat perusahaan perekrut bangkrut. Pengawas Vane menugaskan Anda menyelidiki Pos Tambang Proscenium yang terputus kontak—membuka rahasia jaringan tambang purba di bawah kerak Mars.',
          },
          {
            title: '2. Manajemen Energi Setelan',
            body: 'Setiap langkah di grid tambang menguras 1 Wh Energi. Pindai Termal dan membongkar puing juga memakai energi. Semakin rendah baterai Anda, semakin sempit jarak pandang lampu tambang. Jika Energi 0 Wh, tiap langkah menguras HP akibat hipotermia dan menipisnya oksigen. Gunakan Relai Daya (⚡), rakit Sel Daya, atau kembali ke Primus.',
          },
          {
            title: '3. Crafting Barang Bekas',
            body: 'Kumpulkan Pipa Karatan, Gulungan Tembaga, Sel Retak, Pelat Keramik, Servo, dan Kristal Silika dari puing serta robot rusak. Di Meja Rakit Primus Anda bisa membuat senjata dan baju pelindung; di dalam tambang Anda tetap bisa merakit baterai darurat, perban medis, penyangga runtuhan, dan granat kejut.',
          },
          {
            title: '4. Skill Tambang & Kru (Hingga 3 Orang)',
            body: 'Rekrut Maren Vance (ahli Tambang yang mendeteksi langit-langit rapuh [!]), Dr. Hana Sato (Medis & Rakit), atau Vera Kael (Teknis & efisiensi energi) di Kantin Primus. Anda bisa mengendalikan seluruh kru secara manual atau menyalakan AI Taktis saat bertempur.',
          },
        ]
      : [
          {
            title: '1. Story & Setting (Inspired by Mines of Titan)',
            body: 'You are an ordinary worker who traveled to Primus Colony on Mars for a job, only to be trapped by port tariffs when your hiring syndicate collapsed. Controller Vane tasks you with investigating silent Proscenium Outpost—uncovering a deeper subterranean mystery beneath the Martian crust.',
          },
          {
            title: '2. Suit Energy Management',
            body: 'Every step inside the mines consumes 1 Wh of Suit Energy. Pulse Scans and clearing rubble also draw power. As energy drops, your light radius shrinks. At 0 Wh, stepping drains squad HP from cold and hypoxia. Recharge at Power Relays (⚡), craft Power Cells, or return to Primus.',
          },
          {
            title: '3. Scrap Crafting',
            body: 'Salvage Rusted Pipes, Copper Coils, Cracked Cells, Ceramic Plates, Servos, and Silica Shards from caches, rubble, and defeated bots. Assemble heavy weapons and armor at the Primus Workbench, or craft emergency batteries, medpatches, cave-in props, and shock charges in the field.',
          },
          {
            title: '4. Mining Skill & 3-Member Squad',
            body: 'Recruit Maren Vance (high Mining skill to detect unstable ceilings [!] before cave-ins), Dr. Hana Sato (Medical & Scrapcraft), or Vera Kael (Tech & energy efficiency) at the Primus Cantina. Issue manual AP commands or toggle Tactical AI per crewmate in combat.',
          },
        ];

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="max-w-2xl w-full max-h-[90vh] overflow-y-auto crt-scroll bg-[#14181F] border border-[#2D3643] p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-[#2D3643] pb-3">
          <h2 className="font-display text-xl font-bold text-amber-400">
            {t(language, 'navManual')} · {t(language, 'appTitle')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(language, 'closeBtn')}
            className="p-1.5 border border-[#2D3643] text-slate-300 hover:text-amber-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="space-y-4">
          {sections.map((s) => (
            <div key={s.title} className="p-4 bg-[#0B0D10] border border-[#2D3643] space-y-1.5">
              <h3 className="font-display font-bold text-sm text-amber-300">{s.title}</h3>
              <p className="text-xs md:text-sm text-slate-300 leading-relaxed">{s.body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
