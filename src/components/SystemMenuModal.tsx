import React, { useMemo, useState } from 'react';
import {
  Bot,
  Check,
  Cpu,
  Download,
  Flashlight,
  HardDrive,
  Monitor,
  Music,
  RotateCcw,
  Save,
  Settings,
  Sliders,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ENGINE_SAVE_SLOTS,
  EngineSaveSlotId,
  EngineSaveSlotMeta,
  GRAPHICS_PRESETS,
  GraphicsPresetId,
  GraphicsSettings,
  ResolutionScale,
  ShadowQuality,
  detectGraphicsPreset,
} from '../engine/systemSettings';
import {
  ALLOWED_GEMINI_MODELS,
  type AiSettings,
  type AiThinkingLevel,
} from '../engine/aiSettings';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';

export type SystemMenuTab = 'graphics' | 'ai' | 'saveload' | 'restart';

interface SystemMenuModalProps {
  language: Language;
  initialTab?: SystemMenuTab;
  graphics: GraphicsSettings;
  aiSettings: AiSettings;
  onUpdateAiSettings: (next: AiSettings) => void;
  saveSlots: Record<EngineSaveSlotId, EngineSaveSlotMeta | null>;
  sfxEnabled: boolean;
  musicEnabled: boolean;
  onUpdateGraphics: (next: GraphicsSettings) => void;
  onSaveSlot: (slotId: EngineSaveSlotId) => void;
  onLoadSlot: (slotId: EngineSaveSlotId) => void;
  onDeleteSlot: (slotId: EngineSaveSlotId) => void;
  onRestartEngine: () => void;
  onToggleSfx: () => void;
  onToggleMusic: () => void;
  onClose: () => void;
}

const SHADOW_OPTIONS: { id: ShadowQuality; labelId: string; labelEn: string; sub: string }[] = [
  { id: 'off', labelId: 'Mati', labelEn: 'Off', sub: 'Tercepat' },
  { id: 'low', labelId: 'Rendah', labelEn: 'Low', sub: '512px' },
  { id: 'medium', labelId: 'Sedang', labelEn: 'Medium', sub: '1024px' },
  { id: 'high', labelId: 'Tinggi', labelEn: 'High', sub: '2048px' },
];

const RES_OPTIONS: { value: ResolutionScale; label: string; subId: string; subEn: string }[] = [
  { value: 0.5, label: '50%', subId: 'Ultra Ringan', subEn: 'Ultra Fast' },
  { value: 0.75, label: '75%', subId: 'Ringan', subEn: 'Performance' },
  { value: 1, label: '100%', subId: 'Native', subEn: 'Native' },
  { value: 1.25, label: '125%', subId: 'Tajam', subEn: 'Sharp' },
];

const BIOME_NAME: Record<string, { id: string; en: string }> = {
  colony: { id: 'Koloni Primus', en: 'Primus Colony' },
  dunes: { id: 'Bukit Pasir Mars', en: 'Mars Dunes' },
  cave: { id: 'Gua Mars', en: 'Mars Cave' },
};

function formatTimestamp(ts: number, lang: Language): string {
  try {
    return new Date(ts).toLocaleString(lang === 'id' ? 'id-ID' : 'en-US', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const SystemMenuModal: React.FC<SystemMenuModalProps> = ({
  language,
  initialTab = 'graphics',
  graphics,
  aiSettings,
  onUpdateAiSettings,
  saveSlots,
  sfxEnabled,
  musicEnabled,
  onUpdateGraphics,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onRestartEngine,
  onToggleSfx,
  onToggleMusic,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SystemMenuTab>(initialTab);
  const [confirmRestart, setConfirmRestart] = useState(false);

  const patchAi = (patch: Partial<AiSettings>) => onUpdateAiSettings({ ...aiSettings, ...patch });

  const activePreset = useMemo(() => detectGraphicsPreset(graphics), [graphics]);

  const effectiveResolution = useMemo(() => {
    const baseDpr = Math.min(window.devicePixelRatio || 1, 2);
    const ratio = Math.max(0.4, Math.min(2, baseDpr * graphics.resolutionScale));
    const w = Math.round(window.innerWidth * ratio);
    const h = Math.round(Math.max(1, window.innerHeight - 56) * ratio);
    return `${w} × ${h} px`;
  }, [graphics.resolutionScale]);

  const applyPreset = (presetId: GraphicsPresetId) => {
    soundFX.playClick();
    onUpdateGraphics({ ...GRAPHICS_PRESETS[presetId] });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 md:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          soundFX.playClick();
          onClose();
        }
      }}
    >
      <div className="w-full max-w-4xl max-h-[90vh] bg-[#0E1117] border border-[#2D3643] flex flex-col overflow-hidden shadow-2xl">
        {/* Top Modal Bar */}
        <div className="px-5 py-3.5 bg-[#14181F] border-b border-[#2D3643] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Settings className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="font-display font-bold text-sm md:text-base tracking-wide text-slate-100 uppercase">
              {language === 'id' ? 'Menu Sistem' : 'System Menu'}
            </h2>
            <span className="hidden sm:inline text-[11px] font-mono-tabular text-slate-500">
              FORGECRAFT 3D ENGINE
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onClose();
            }}
            className="px-2.5 py-1 bg-[#0B0D10] border border-[#2D3643] hover:border-amber-400 text-xs font-mono-tabular text-slate-300 flex items-center gap-1.5"
          >
            <X className="w-3.5 h-3.5" />
            <span>{language === 'id' ? 'Tutup [Esc]' : 'Close [Esc]'}</span>
          </button>
        </div>

        {/* Body: Sidebar Tabs + Content */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
          {/* Left Navigation Rail */}
          <aside className="md:w-56 shrink-0 bg-[#11151C] border-b md:border-b-0 md:border-r border-[#2D3643] p-3 flex md:flex-col gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setActiveTab('graphics');
                setConfirmRestart(false);
              }}
              className={`px-3.5 py-2.5 text-left text-xs font-display font-semibold border flex items-center gap-2.5 whitespace-nowrap transition-colors ${
                activeTab === 'graphics'
                  ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                  : 'bg-[#14181F] border-[#262E3A] text-slate-300 hover:border-slate-500'
              }`}
            >
              <Sliders className="w-4 h-4 shrink-0" />
              <span>{language === 'id' ? 'Opsi Grafis & Audio' : 'Graphics & Audio'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setActiveTab('ai');
                setConfirmRestart(false);
              }}
              className={`px-3.5 py-2.5 text-left text-xs font-display font-semibold border flex items-center gap-2.5 whitespace-nowrap transition-colors ${
                activeTab === 'ai'
                  ? 'bg-sky-500/15 border-sky-400 text-sky-300'
                  : 'bg-[#14181F] border-[#262E3A] text-slate-300 hover:border-slate-500'
              }`}
            >
              <Bot className="w-4 h-4 shrink-0" />
              <span>{language === 'id' ? 'Model AI' : 'AI Model'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setActiveTab('saveload');
                setConfirmRestart(false);
              }}
              className={`px-3.5 py-2.5 text-left text-xs font-display font-semibold border flex items-center gap-2.5 whitespace-nowrap transition-colors ${
                activeTab === 'saveload'
                  ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                  : 'bg-[#14181F] border-[#262E3A] text-slate-300 hover:border-slate-500'
              }`}
            >
              <HardDrive className="w-4 h-4 shrink-0" />
              <span>{language === 'id' ? 'Simpan & Muat' : 'Save & Load'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setActiveTab('restart');
              }}
              className={`px-3.5 py-2.5 text-left text-xs font-display font-semibold border flex items-center gap-2.5 whitespace-nowrap transition-colors ${
                activeTab === 'restart'
                  ? 'bg-red-500/15 border-red-400 text-red-300'
                  : 'bg-[#14181F] border-[#262E3A] text-slate-300 hover:border-red-500/60'
              }`}
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>{language === 'id' ? 'Mulai Ulang' : 'Restart'}</span>
            </button>

            <div className="hidden md:block mt-auto pt-4 border-t border-[#1E242E] space-y-2">
              <div className="text-[10px] font-mono-tabular text-slate-500 uppercase">
                {language === 'id' ? 'Aksi Cepat' : 'Quick Actions'}
              </div>
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  onSaveSlot('quick');
                }}
                className="w-full px-3 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{language === 'id' ? 'Quick Save' : 'Quick Save'}</span>
              </button>
              <button
                type="button"
                disabled={!saveSlots.quick}
                onClick={() => {
                  soundFX.playClick();
                  onLoadSlot('quick');
                }}
                className="w-full px-3 py-2 bg-[#14181F] border border-[#2D3643] hover:border-sky-400 disabled:opacity-40 disabled:cursor-not-allowed text-sky-300 font-display font-semibold text-xs flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{language === 'id' ? 'Quick Load' : 'Quick Load'}</span>
              </button>
            </div>
          </aside>

          {/* Main Tab Content */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#0B0D10]">
            {/* ==================== TAB 1: GRAPHICS & AUDIO ==================== */}
            {activeTab === 'graphics' && (
              <>
                {/* Quick Presets */}
                <div className="bg-[#14181F] border border-[#262E3A] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-sky-400" />
                      <span className="font-display font-bold text-xs uppercase tracking-wider text-slate-100">
                        {language === 'id' ? 'Preset Performa Cepat' : 'Quick Performance Presets'}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono-tabular text-slate-400">
                      {language === 'id' ? 'Resolusi Internal:' : 'Internal Render:'}{' '}
                      <strong className="text-amber-300">{effectiveResolution}</strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        {
                          id: 'low' as GraphicsPresetId,
                          titleId: 'Ringan (PC Lambat)',
                          titleEn: 'Low (Slow PC)',
                          descId: 'AO Mati · AA Mati · Shadow Mati · 50%',
                          descEn: 'AO Off · AA Off · Shadows Off · 50%',
                        },
                        {
                          id: 'medium' as GraphicsPresetId,
                          titleId: 'Seimbang',
                          titleEn: 'Balanced',
                          descId: 'AO Mati · AA Hidup · Shadow 1024 · 75%',
                          descEn: 'AO Off · AA On · 1024px Shadows · 75%',
                        },
                        {
                          id: 'high' as GraphicsPresetId,
                          titleId: 'Tinggi (Visual)',
                          titleEn: 'High (Visual)',
                          descId: 'AO Hidup · AA Hidup · Shadow 2048 · 100%',
                          descEn: 'AO On · AA On · 2048px Shadows · 100%',
                        },
                      ] as const
                    ).map((preset) => {
                      const selected = activePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyPreset(preset.id)}
                          className={`p-3 border text-left transition-colors ${
                            selected
                              ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                              : 'bg-[#0E1117] border-[#262E3A] text-slate-300 hover:border-slate-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display font-bold text-xs">
                              {language === 'id' ? preset.titleId : preset.titleEn}
                            </span>
                            {selected && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                          </div>
                          <div className="text-[10px] font-mono-tabular text-slate-400 mt-1 leading-snug">
                            {language === 'id' ? preset.descId : preset.descEn}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Individual GPU Controls */}
                <div className="bg-[#14181F] border border-[#262E3A] divide-y divide-[#222935]">
                  {/* 1. Ambient Occlusion (GTAO) */}
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm text-slate-100">
                          Ambient Occlusion (GTAO)
                        </span>
                        <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 bg-red-500/15 border border-red-500/40 text-red-300">
                          {language === 'id' ? 'Beban GPU Tinggi' : 'High GPU Load'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">
                        {language === 'id'
                          ? 'Bayangan sudut kontak real-time. Matikan untuk lonjakan FPS terbesar di PC/laptop lama.'
                          : 'Real-time screen-space contact shading. Turn off for the biggest FPS boost on older PCs.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          onUpdateGraphics({ ...graphics, aoEnabled: false });
                        }}
                        className={`px-3.5 py-1.5 text-xs font-mono-tabular border ${
                          !graphics.aoEnabled
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-bold'
                            : 'bg-[#0B0D10] text-slate-400 border-[#2D3643] hover:border-slate-400'
                        }`}
                      >
                        OFF
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          onUpdateGraphics({ ...graphics, aoEnabled: true });
                        }}
                        className={`px-3.5 py-1.5 text-xs font-mono-tabular border ${
                          graphics.aoEnabled
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                            : 'bg-[#0B0D10] text-slate-400 border-[#2D3643] hover:border-slate-400'
                        }`}
                      >
                        ON
                      </button>
                    </div>
                  </div>

                  {/* 2. Antialiasing (MSAA) */}
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm text-slate-100">
                          Antialiasing (MSAA)
                        </span>
                        <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 bg-amber-500/15 border border-amber-500/40 text-amber-300">
                          {language === 'id' ? 'Beban Sedang' : 'Medium Load'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">
                        {language === 'id'
                          ? 'Menghaluskan tepi poligon bergerigi. Mengubah opsi ini memuat ulang tampilan 3D sejenak.'
                          : 'Smooths jagged polygon edges. Changing this briefly re-initializes the 3D canvas.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          onUpdateGraphics({ ...graphics, antialias: false });
                        }}
                        className={`px-3.5 py-1.5 text-xs font-mono-tabular border ${
                          !graphics.antialias
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-bold'
                            : 'bg-[#0B0D10] text-slate-400 border-[#2D3643] hover:border-slate-400'
                        }`}
                      >
                        OFF
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          onUpdateGraphics({ ...graphics, antialias: true });
                        }}
                        className={`px-3.5 py-1.5 text-xs font-mono-tabular border ${
                          graphics.antialias
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                            : 'bg-[#0B0D10] text-slate-400 border-[#2D3643] hover:border-slate-400'
                        }`}
                      >
                        ON
                      </button>
                    </div>
                  </div>

                  {/* 3. Shadows */}
                  <div className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm text-slate-100">
                          {language === 'id' ? 'Bayangan (Shadow Map)' : 'Shadows (Shadow Map)'}
                        </span>
                        <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 bg-red-500/15 border border-red-500/40 text-red-300">
                          {language === 'id' ? 'Beban Tinggi' : 'High Load'}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono-tabular text-slate-400">
                        {language === 'id' ? 'Langsung aktif tanpa reload' : 'Applies immediately'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {SHADOW_OPTIONS.map((opt) => {
                        const active = graphics.shadowQuality === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              onUpdateGraphics({ ...graphics, shadowQuality: opt.id });
                            }}
                            className={`px-3 py-2 border text-center transition-colors ${
                              active
                                ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                                : 'bg-[#0B0D10] text-slate-300 border-[#2D3643] hover:border-amber-400'
                            }`}
                          >
                            <div className="text-xs font-display font-bold">
                              {language === 'id' ? opt.labelId : opt.labelEn}
                            </div>
                            <div
                              className={`text-[10px] font-mono-tabular ${
                                active ? 'text-slate-900' : 'text-slate-500'
                              }`}
                            >
                              {opt.sub}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 4. Render Resolution Scale */}
                  <div className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Monitor className="w-4 h-4 text-sky-400" />
                        <span className="font-display font-bold text-sm text-slate-100">
                          {language === 'id' ? 'Skala Resolusi 3D' : '3D Render Resolution'}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono-tabular text-sky-300">
                        {effectiveResolution}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      {language === 'id'
                        ? 'Menurunkan resolusi ke 50%–75% sangat meringankan GPU terintegrasi sambil menjaga teks UI tetap tajam.'
                        : 'Lowering render scale to 50%–75% dramatically improves framerate on integrated GPUs while keeping HUD text crisp.'}
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {RES_OPTIONS.map((opt) => {
                        const active = graphics.resolutionScale === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              onUpdateGraphics({ ...graphics, resolutionScale: opt.value });
                            }}
                            className={`px-3 py-2 border text-center transition-colors ${
                              active
                                ? 'bg-sky-400 text-slate-950 border-sky-300 font-bold'
                                : 'bg-[#0B0D10] text-slate-300 border-[#2D3643] hover:border-sky-400'
                            }`}
                          >
                            <div className="text-xs font-mono-tabular font-bold">{opt.label}</div>
                            <div
                              className={`text-[10px] ${active ? 'text-slate-900' : 'text-slate-500'}`}
                            >
                              {language === 'id' ? opt.subId : opt.subEn}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Night Lamp */}
                <div className="bg-[#14181F] border border-[#262E3A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Flashlight className="w-4 h-4 text-sky-400" />
                      <span className="font-display font-bold text-sm text-slate-100">
                        {language === 'id' ? 'Lampu Malam (Night Lamp)' : 'Night Lamp'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      {language === 'id'
                        ? 'Sorot lampu kepala saat menjelajah gelap atau di dalam gua.'
                        : 'Headlamp spotlight while exploring in the dark or inside caves.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        onUpdateGraphics({ ...graphics, lampEnabled: false });
                      }}
                      className={`px-3.5 py-1.5 text-xs font-mono-tabular border ${
                        !graphics.lampEnabled
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-bold'
                          : 'bg-[#0B0D10] text-slate-400 border-[#2D3643] hover:border-slate-400'
                      }`}
                    >
                      OFF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        onUpdateGraphics({ ...graphics, lampEnabled: true });
                      }}
                      className={`px-3.5 py-1.5 text-xs font-mono-tabular border ${
                        graphics.lampEnabled
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                          : 'bg-[#0B0D10] text-slate-400 border-[#2D3643] hover:border-slate-400'
                      }`}
                    >
                      ON
                    </button>
                  </div>
                </div>

                {/* Audio Quick Row */}
                <div className="bg-[#14181F] border border-[#262E3A] p-4 flex flex-wrap items-center justify-between gap-3">
                  <span className="font-display font-bold text-xs uppercase tracking-wider text-slate-300">
                    {language === 'id' ? 'Pengaturan Audio' : 'Audio Controls'}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onToggleMusic}
                      className={`px-3 py-1.5 text-xs font-mono-tabular border flex items-center gap-1.5 ${
                        musicEnabled
                          ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                          : 'bg-[#0B0D10] border-[#2D3643] text-slate-400'
                      }`}
                    >
                      <Music className="w-3.5 h-3.5" />
                      <span>
                        {language === 'id' ? 'Musik (BGM):' : 'Music:'} {musicEnabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={onToggleSfx}
                      className={`px-3 py-1.5 text-xs font-mono-tabular border flex items-center gap-1.5 ${
                        sfxEnabled
                          ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                          : 'bg-[#0B0D10] border-[#2D3643] text-slate-400'
                      }`}
                    >
                      {sfxEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                      <span>
                        {language === 'id' ? 'Efek Suara:' : 'SFX:'} {sfxEnabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* ==================== TAB 2: AI MODEL ==================== */}
            {activeTab === 'ai' && (
              <div className="space-y-4">
                <div className="bg-[#14181F] border border-[#262E3A] p-4 space-y-1">
                  <div className="flex items-center gap-2">
                    <Bot className="w-4 h-4 text-sky-400" />
                    <span className="font-display font-bold text-xs uppercase tracking-wider text-slate-100">
                      {language === 'id' ? 'Preferensi Model AI Studio' : 'AI Studio Model Preferences'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    {language === 'id'
                      ? 'Seluruh generasi aset 3D V4, skenario dunia, musik MIDI, dan SFX multi-wave berjalan aman melalui server Gemini.'
                      : 'All V4 3D asset, world scenario, 16-bit MIDI music, and multi-wave SFX generation runs securely through the server Gemini pipeline.'}
                  </p>
                </div>

                <div className="bg-[#14181F] border border-[#262E3A] divide-y divide-[#222935]">
                  <div className="p-4 space-y-2">
                    <span className="block text-xs font-display font-bold text-slate-100">
                      {language === 'id' ? 'Model Gemini Aktif' : 'Active Gemini Model'}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {ALLOWED_GEMINI_MODELS.map((m) => {
                        const active = aiSettings.model === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              patchAi({ model: m.id });
                            }}
                            className={`px-3 py-2 text-xs font-mono-tabular border transition-colors ${
                              active
                                ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                                : 'bg-[#0B0D10] border-[#2D3643] text-slate-400 hover:border-slate-500'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="p-4 space-y-2">
                    <span className="block text-xs font-display font-bold text-slate-100">
                      {language === 'id' ? 'Tingkat Penalaran' : 'Reasoning Level'}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { value: 'off' as AiThinkingLevel, id: 'Mati', en: 'Off' },
                          { value: 'low' as AiThinkingLevel, id: 'Rendah', en: 'Low' },
                          { value: 'normal' as AiThinkingLevel, id: 'Normal', en: 'Normal' },
                        ]
                      ).map((t) => {
                        const active = aiSettings.thinking === t.value;
                        return (
                          <button
                            key={t.value}
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              patchAi({ thinking: t.value });
                            }}
                            className={`px-3 py-1.5 text-xs font-mono-tabular border transition-colors ${
                              active
                                ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                                : 'bg-[#0B0D10] border-[#2D3643] text-slate-400 hover:border-slate-500'
                            }`}
                          >
                            {language === 'id' ? t.id : t.en}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== TAB 3: SAVE & LOAD ==================== */}
            {activeTab === 'saveload' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-sm text-slate-100">
                      {language === 'id' ? 'Slot Penyimpanan Lokal' : 'Local Save Slots'}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {language === 'id'
                        ? 'Menyimpan posisi regu, HP, inventori, bahan baku, blueprint terbuka, waktu Mars, dan peta bangunan.'
                        : 'Saves squad positions, HP, inventory, raw materials, unlocked blueprints, Mars time, and map edits.'}
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {ENGINE_SAVE_SLOTS.map((slot) => {
                    const meta = saveSlots[slot.id];
                    const biomeLabel = meta
                      ? BIOME_NAME[meta.biome]?.[language] ?? meta.biome
                      : '';
                    return (
                      <div
                        key={slot.id}
                        className="p-4 bg-[#14181F] border border-[#262E3A] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-display font-bold text-sm text-amber-400">
                              {language === 'id' ? slot.labelId : slot.labelEn}
                            </span>
                            {meta ? (
                              <span className="text-[11px] font-mono-tabular text-slate-400">
                                · {formatTimestamp(meta.savedAt, language)}
                              </span>
                            ) : (
                              <span className="text-[11px] font-mono-tabular text-slate-500">
                                · {language === 'id' ? 'Slot Kosong' : 'Empty Slot'}
                              </span>
                            )}
                          </div>
                          {meta ? (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-tabular text-slate-300">
                              <span>{biomeLabel} ({meta.x}, {meta.z})</span>
                              <span className="text-slate-600">|</span>
                              <span className="text-emerald-400">
                                {meta.leaderName} {meta.leaderHp}/{meta.leaderMaxHp} HP
                              </span>
                              <span className="text-slate-600">|</span>
                              <span className="text-amber-300">{meta.credits} CR</span>
                              <span className="text-slate-600">|</span>
                              <span className="text-sky-300">
                                {meta.blueprintCount} {language === 'id' ? 'Blueprint' : 'Blueprints'}
                              </span>
                            </div>
                          ) : (
                            <div className="text-xs text-slate-500">
                              {language === 'id'
                                ? 'Klik Simpan untuk merekam kondisi eksplorasi saat ini.'
                                : 'Click Save to store the current exploration state.'}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              onSaveSlot(slot.id);
                            }}
                            className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{language === 'id' ? 'Simpan' : 'Save'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={!meta}
                            onClick={() => {
                              soundFX.playClick();
                              onLoadSlot(slot.id);
                            }}
                            className="px-3 py-1.5 bg-[#0B0D10] border border-sky-500/60 hover:bg-sky-500 hover:text-slate-950 disabled:opacity-35 disabled:cursor-not-allowed text-sky-300 font-display font-bold text-xs flex items-center gap-1.5 transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{language === 'id' ? 'Muat' : 'Load'}</span>
                          </button>

                          {meta && (
                            <button
                              type="button"
                              onClick={() => {
                                soundFX.playClick();
                                onDeleteSlot(slot.id);
                              }}
                              title={language === 'id' ? 'Hapus Slot' : 'Delete Slot'}
                              className="p-1.5 bg-[#0B0D10] border border-[#2D3643] hover:border-red-400 text-slate-400 hover:text-red-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ==================== TAB 4: RESTART ==================== */}
            {activeTab === 'restart' && (
              <div className="bg-[#14181F] border border-red-500/40 p-5 space-y-4">
                <div className="space-y-1.5">
                  <h3 className="font-display font-bold text-base text-red-400 flex items-center gap-2">
                    <RotateCcw className="w-4 h-4" />
                    <span>
                      {language === 'id' ? 'Mulai Ulang Sesi Permainan' : 'Restart Game Session'}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {language === 'id'
                      ? 'Kembali ke layar judul untuk memilih karakter dari awal. Sesi otomatis (auto) dihapus, tetapi Quick Save dan Slot 1–3 tetap aman.'
                      : 'Returns to the title screen so you can pick a character from the start. The auto session is deleted, but Quick Save and Slots 1–3 remain intact.'}
                  </p>
                </div>

                {!confirmRestart ? (
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setConfirmRestart(true);
                    }}
                    className="px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white font-display font-bold text-xs flex items-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>
                      {language === 'id' ? 'Kembali ke Layar Judul' : 'Back to Title Screen'}
                    </span>
                  </button>
                ) : (
                  <div className="p-4 bg-[#0B0D10] border border-red-500/60 space-y-3">
                    <div className="text-xs font-display font-bold text-red-300">
                      {language === 'id'
                        ? 'Konfirmasi: Kemajuan yang belum disimpan akan hilang. Lanjutkan?'
                        : 'Confirm: Unsaved session progress will be lost. Continue?'}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          setConfirmRestart(false);
                          onRestartEngine();
                        }}
                        className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white font-display font-bold text-xs"
                      >
                        {language === 'id' ? 'Ya, Mulai Ulang' : 'Yes, Restart'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          setConfirmRestart(false);
                        }}
                        className="px-4 py-2 bg-[#14181F] border border-[#2D3643] hover:border-slate-400 text-slate-300 font-display font-semibold text-xs"
                      >
                        {language === 'id' ? 'Batal' : 'Cancel'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
