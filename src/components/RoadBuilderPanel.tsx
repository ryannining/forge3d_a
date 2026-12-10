import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Mountain,
  Navigation,
  Paintbrush,
  Pencil,
  RotateCcw,
  Trash2,
  Undo2,
  Upload,
  Waypoints,
  X,
  Zap,
} from 'lucide-react';
import { CustomCavePlacement } from '../engine/caveBlueprint';
import {
  ROAD_TYPE_META,
  RoadPath,
  RoadPoint,
  RoadType,
  RoadUtilityParams,
  WorldMapData,
} from '../engine/roadNetwork';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';
import { CavePainterDraft } from './CavePainterModal';

interface RoadBuilderPanelProps {
  language: Language;
  worldMap: WorldMapData;
  buildSubTab: 'ROAD' | 'CAVE';
  onChangeBuildSubTab: (tab: 'ROAD' | 'CAVE') => void;
  draftPoints: RoadPoint[];
  brushType: RoadType;
  brushParams: RoadUtilityParams;
  selectedRoadId: string | null;
  pendingCaveDraft: CavePainterDraft | null;
  onSelectRoad: (id: string | null) => void;
  onChangeRoadType: (rt: RoadType) => void;
  onChangeParams: (patch: Partial<RoadUtilityParams>) => void;
  onCommitDraft: () => void;
  onUndoDraft: () => void;
  onClearDraft: () => void;
  onDeleteRoad: (id: string) => void;
  onFocusRoad: (road: RoadPath) => void;
  onOpenNewCavePainter: () => void;
  onEditCustomCave: (cave: CustomCavePlacement) => void;
  onDeleteCustomCave: (id: string) => void;
  onFocusCustomCave: (cave: CustomCavePlacement) => void;
  onCancelPendingCave: () => void;
  onResetMap: () => void;
  onImportMap: (jsonText: string) => boolean;
  onNotify: (msg: string) => void;
  onCloseBuildMode: () => void;
}

const ROAD_TYPES: RoadType[] = [
  'concrete_highway',
  'frontier_dirt',
  'village_dirt',
  'mine_track',
  'colony_walkway',
];

export const RoadBuilderPanel: React.FC<RoadBuilderPanelProps> = ({
  language,
  worldMap,
  buildSubTab,
  onChangeBuildSubTab,
  draftPoints,
  brushType,
  brushParams,
  selectedRoadId,
  pendingCaveDraft,
  onSelectRoad,
  onChangeRoadType,
  onChangeParams,
  onCommitDraft,
  onUndoDraft,
  onClearDraft,
  onDeleteRoad,
  onFocusRoad,
  onOpenNewCavePainter,
  onEditCustomCave,
  onDeleteCustomCave,
  onFocusCustomCave,
  onCancelPendingCave,
  onResetMap,
  onImportMap,
  onNotify,
  onCloseBuildMode,
}) => {
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [copied, setCopied] = useState(false);
  const customCaves = worldMap.caves ?? [];

  const selectedRoad = selectedRoadId
    ? worldMap.roads.find((r) => r.id === selectedRoadId) ?? null
    : null;

  const activeType: RoadType = selectedRoad ? selectedRoad.roadType : brushType;
  const activeParams: RoadUtilityParams = selectedRoad ? selectedRoad : brushParams;

  const handleCopyJson = () => {
    const serialized = JSON.stringify(worldMap, null, 2);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(serialized).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
    onNotify(
      language === 'id'
        ? 'Format JSON data peta disalin ke clipboard.'
        : 'World map JSON copied to clipboard.'
    );
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(worldMap, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mars-world-map-v2.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmitImport = () => {
    const ok = onImportMap(importText);
    if (ok) {
      setImportOpen(false);
      setImportText('');
    }
  };

  return (
    <aside className="fixed top-[70px] left-4 bottom-24 z-20 w-[320px] max-w-[calc(100vw-2rem)] bg-[#0B0D10]/95 border border-amber-500/50 flex flex-col overflow-hidden pointer-events-auto">
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-[#14181F] border-b border-[#2D3643] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {buildSubTab === 'CAVE' ? (
            <Mountain className="w-4 h-4 text-amber-400 shrink-0" />
          ) : (
            <Waypoints className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <span className="font-display font-bold text-xs tracking-wide text-amber-300 uppercase">
            {language === 'id' ? 'Mode Bangun Mars' : 'Mars Build Mode'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            soundFX.playClick();
            onCloseBuildMode();
          }}
          className="p-1 text-slate-400 hover:text-white border border-transparent hover:border-[#2D3643]"
          title={language === 'id' ? 'Tutup Mode Bangun [B]' : 'Exit Build Mode [B]'}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Road vs Cave Painter Sub-Tabs */}
      <div className="grid grid-cols-2 border-b border-[#2D3643] bg-[#0F131A]">
        <button
          type="button"
          onClick={() => {
            soundFX.playClick();
            onChangeBuildSubTab('ROAD');
          }}
          className={`py-2 text-xs font-display font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
            buildSubTab === 'ROAD'
              ? 'border-amber-400 text-amber-300 bg-[#14181F]'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Waypoints className="w-3.5 h-3.5" />
          <span>{language === 'id' ? 'Jalan' : 'Roads'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            soundFX.playClick();
            onChangeBuildSubTab('CAVE');
          }}
          className={`py-2 text-xs font-display font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
            buildSubTab === 'CAVE'
              ? 'border-amber-400 text-amber-300 bg-[#14181F]'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Mountain className="w-3.5 h-3.5" />
          <span>
            {language === 'id'
              ? `Gua (${customCaves.length})`
              : `Caves (${customCaves.length})`}
          </span>
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-xs">
        {buildSubTab === 'CAVE' ? (
          <>
            {/* Pending 3D Placement Banner */}
            {pendingCaveDraft ? (
              <section className="p-3 bg-amber-500/15 border border-amber-400 space-y-2">
                <div className="font-mono-tabular text-[11px] font-bold text-amber-300 uppercase">
                  {language === 'id'
                    ? 'SIAP DILETAKKAN DI DUNIA 3D'
                    : 'READY TO PLACE IN 3D WORLD'}
                </div>
                <div className="font-display font-bold text-sm text-white">
                  {pendingCaveDraft.name}
                </div>
                <p className="text-[11px] text-amber-100/90 leading-relaxed">
                  {language === 'id'
                    ? 'Arahkan kursor & klik kiri di tanah Mars untuk menaruh gua ini. Area luar akan naik otomatis di atas lantai gua, dan titik kuning menjadi pintu masuk/keluar.'
                    : 'Click any Mars terrain tile in 3D to stamp this cave. Exterior ground rises above sunken floors, and yellow dots become enter/exit portals.'}
                </p>
                <div className="flex gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={onCancelPendingCave}
                    className="flex-1 py-1.5 bg-[#0B0D10] border border-red-400/60 text-red-300 hover:bg-red-950/40 font-mono-tabular text-[11px]"
                  >
                    {language === 'id' ? 'Batalkan [Esc]' : 'Cancel [Esc]'}
                  </button>
                </div>
              </section>
            ) : (
              <section className="p-3 bg-[#14181F] border border-[#2D3643] space-y-2.5">
                <div className="font-mono-tabular text-[11px] text-amber-300 font-bold uppercase">
                  {language === 'id'
                    ? 'PAINTER GUA GRAYSCALE (0–255)'
                    : 'GRAYSCALE CAVE PAINTER (0–255)'}
                </div>
                <p className="text-[11px] leading-relaxed text-slate-400">
                  {language === 'id'
                    ? 'Gambar ruang gua dengan kedalaman grayscale (128 = sejajar luar, <128 = turun ke bawah). Area putih (255) di dalam gua otomatis menjadi tiang batu, dan titik kuning menjadi pintu masuk/keluar.'
                    : 'Paint cavern depth in grayscale (128 = ground level, <128 = deeper underground). Unpainted white (255) islands become stone pillars, and yellow dots become enter/exit portals.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    onOpenNewCavePainter();
                  }}
                  className="w-full py-2 px-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs border border-amber-300 flex items-center justify-center gap-1.5"
                >
                  <Paintbrush className="w-3.5 h-3.5" />
                  <span>
                    {language === 'id' ? '+ Buka Painter Gua Baru' : '+ Open New Cave Painter'}
                  </span>
                </button>
              </section>
            )}

            {/* Placed Custom Caves List */}
            <section className="space-y-2 pt-2 border-t border-[#2D3643]">
              <div className="font-mono-tabular text-[11px] text-slate-400 uppercase">
                {language === 'id'
                  ? `Gua Kustom di Peta (${customCaves.length})`
                  : `Custom Caves in World (${customCaves.length})`}
              </div>

              {customCaves.length === 0 ? (
                <div className="p-3 bg-[#14181F]/60 border border-[#2D3643] text-[11px] text-slate-400 font-mono-tabular">
                  {language === 'id'
                    ? 'Belum ada gua kustom. Klik "+ Buka Painter Gua Baru" untuk menggambar & meletakkan gua di Mars.'
                    : 'No custom caves yet. Click "+ Open New Cave Painter" to paint & place one on Mars.'}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {customCaves.map((cave) => (
                    <div
                      key={cave.id}
                      className="p-2 bg-[#14181F] border border-[#2D3643] hover:border-amber-400/60 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-display font-semibold text-slate-200 truncate text-[11px]">
                          {cave.name}
                        </div>
                        <div className="text-[10px] font-mono-tabular text-slate-400">
                          [{cave.originX}, {cave.originZ}] · {cave.portals.length}{' '}
                          {language === 'id' ? 'pintu' : 'portals'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            soundFX.playStep();
                            onFocusCustomCave(cave);
                          }}
                          className="p-1 bg-[#0B0D10] border border-[#2D3643] text-sky-300 hover:border-sky-400"
                          title={language === 'id' ? 'Loncat ke Pintu Gua' : 'Jump to Cave Entrance'}
                        >
                          <Navigation className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soundFX.playClick();
                            onEditCustomCave(cave);
                          }}
                          className="p-1 bg-[#0B0D10] border border-[#2D3643] text-amber-300 hover:border-amber-400"
                          title={language === 'id' ? 'Edit Painter' : 'Edit in Painter'}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soundFX.playClick();
                            onDeleteCustomCave(cave.id);
                          }}
                          className="p-1 bg-[#0B0D10] border border-[#2D3643] text-red-400 hover:border-red-400"
                          title={language === 'id' ? 'Hapus Gua' : 'Delete Cave'}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : (
          <>
        {/* 1. Active Line Drawing Tool */}
        <section className="p-2.5 bg-[#14181F] border border-[#2D3643] space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-mono-tabular text-[11px] text-amber-300 font-bold">
              {language === 'id' ? 'GAMBAR GARIS JALAN' : 'DRAW ROAD POLYLINE'}
            </span>
            <span className="font-mono-tabular text-[11px] text-slate-300">
              {draftPoints.length} {language === 'id' ? 'titik' : 'pts'}
            </span>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-400">
            {language === 'id'
              ? 'Klik tanah 3D untuk menambah titik garis. Klik ganda / Enter untuk membangun jalan + utilitas otomatis. Klik kanan untuk Undo.'
              : 'Click 3D terrain to add line vertices. Double-click or Enter to build road & auto-utilities. Right-click to Undo.'}
          </p>
          <div className="grid grid-cols-3 gap-1.5 pt-1">
            <button
              type="button"
              disabled={draftPoints.length < 2}
              onClick={() => {
                soundFX.playCraft();
                onCommitDraft();
              }}
              className={`col-span-2 px-2.5 py-1.5 font-display font-bold border flex items-center justify-center gap-1.5 transition-colors ${
                draftPoints.length >= 2
                  ? 'bg-amber-500 text-slate-950 border-amber-300 hover:bg-amber-400'
                  : 'bg-[#0B0D10] text-slate-500 border-[#2D3643] cursor-not-allowed'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              <span>{language === 'id' ? 'Bangun Jalan' : 'Build Road'}</span>
            </button>
            <button
              type="button"
              disabled={draftPoints.length === 0}
              onClick={() => {
                soundFX.playClick();
                onUndoDraft();
              }}
              className="px-2 py-1.5 bg-[#0B0D10] text-slate-300 border border-[#2D3643] hover:border-amber-400 disabled:opacity-40 flex items-center justify-center gap-1"
              title="Undo"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
          </div>
          {draftPoints.length > 0 && (
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onClearDraft();
              }}
              className="w-full py-1 text-[11px] font-mono-tabular text-red-300 hover:text-red-200 border border-red-500/30 bg-red-950/20"
            >
              {language === 'id' ? 'Bersihkan Garis Draft' : 'Clear Draft Line'}
            </button>
          )}
        </section>

        {/* Editing Banner when an existing road is selected */}
        {selectedRoad && (
          <div className="px-2.5 py-2 bg-sky-950/40 border border-sky-400/50 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-mono-tabular text-sky-300 uppercase">
                {language === 'id' ? 'Mengedit Jalan Terpilih' : 'Live-Editing Selected Road'}
              </div>
              <div className="font-display font-bold text-slate-100 truncate">
                {selectedRoad.name}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectRoad(null)}
              className="px-2 py-1 text-[10px] font-mono-tabular bg-[#0B0D10] border border-[#2D3643] text-slate-300 hover:border-amber-400 shrink-0"
            >
              {language === 'id' ? 'Jalan Baru' : 'New Road'}
            </button>
          </div>
        )}

        {/* 2. Road Type Selector */}
        <section className="space-y-1.5">
          <div className="font-mono-tabular text-[11px] text-slate-400 uppercase">
            {language === 'id' ? 'Jenis Jalan' : 'Road Type'}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {ROAD_TYPES.map((rt) => {
              const meta = ROAD_TYPE_META[rt];
              const isSelected = activeType === rt;
              return (
                <button
                  key={rt}
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    onChangeRoadType(rt);
                  }}
                  className={`px-2.5 py-2 text-left border transition-colors ${
                    isSelected
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-[#14181F] border-[#2D3643] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="font-display font-bold text-[11px] leading-tight">
                    {language === 'id' ? meta.labelId : meta.labelEn}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-400">
            {language === 'id'
              ? ROAD_TYPE_META[activeType].descId
              : ROAD_TYPE_META[activeType].descEn}
          </p>
        </section>

        {/* 3. Road Geometry & Auto-Generated Utility Parameters */}
        <section className="space-y-2.5 pt-2 border-t border-[#2D3643]">
          <div className="font-mono-tabular text-[11px] text-slate-400 uppercase flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span>{language === 'id' ? 'Parameter Otomatis' : 'Auto-Generated Parameters'}</span>
          </div>

          {/* Width */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-300">
              {language === 'id' ? 'Lebar Jalan' : 'Road Width'}
            </span>
            <div className="flex items-center gap-1">
              {[2, 3, 4, 5].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onChangeParams({ width: w })}
                  className={`w-7 py-1 font-mono-tabular text-[11px] border ${
                    activeParams.width === w
                      ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                      : 'bg-[#14181F] text-slate-300 border-[#2D3643]'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          {/* Utility Side */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-300">
              {language === 'id' ? 'Sisi Tiang & Pipa' : 'Utility Side'}
            </span>
            <div className="flex items-center gap-1">
              {(['left', 'right', 'both'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => onChangeParams({ utilitySide: side })}
                  className={`px-2 py-1 font-mono-tabular text-[10px] border ${
                    activeParams.utilitySide === side
                      ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                      : 'bg-[#14181F] text-slate-300 border-[#2D3643]'
                  }`}
                >
                  {side === 'left'
                    ? language === 'id'
                      ? 'Kiri'
                      : 'Left'
                    : side === 'right'
                    ? language === 'id'
                      ? 'Kanan'
                      : 'Right'
                    : language === 'id'
                    ? '2 Sisi'
                    : 'Both'}
                </button>
              ))}
            </div>
          </div>

          {/* Checkboxes */}
          <div className="space-y-1.5">
            <label className="flex items-center justify-between p-2 bg-[#14181F] border border-[#2D3643] cursor-pointer hover:border-slate-500">
              <span className="text-slate-200">
                {language === 'id' ? 'Tiang Listrik Otomatis' : 'Auto Power Poles'}
              </span>
              <input
                type="checkbox"
                checked={activeParams.hasPowerPoles}
                onChange={(e) => onChangeParams({ hasPowerPoles: e.target.checked })}
                className="accent-amber-400 w-3.5 h-3.5"
              />
            </label>

            {activeParams.hasPowerPoles && (
              <div className="px-2.5 py-2 bg-[#0F1319] border border-[#2D3643] space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                  <span className="text-slate-400">
                    {language === 'id' ? 'Jarak Tiang Listrik' : 'Pole Spacing'}
                  </span>
                  <span className="text-amber-300">{activeParams.poleSpacing}m</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={15}
                  step={1}
                  value={activeParams.poleSpacing}
                  onChange={(e) =>
                    onChangeParams({ poleSpacing: parseInt(e.target.value, 10) })
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
                <label className="flex items-center justify-between text-[11px] cursor-pointer">
                  <span className="text-slate-300">
                    {language === 'id' ? 'Kabel Listrik Melengkung' : 'Sagging Power Cables'}
                  </span>
                  <input
                    type="checkbox"
                    checked={activeParams.hasCatenaryWires}
                    onChange={(e) => onChangeParams({ hasCatenaryWires: e.target.checked })}
                    className="accent-amber-400 w-3.5 h-3.5"
                  />
                </label>
              </div>
            )}

            <label className="flex items-center justify-between p-2 bg-[#14181F] border border-[#2D3643] cursor-pointer hover:border-slate-500">
              <span className="text-slate-200">
                {language === 'id' ? 'Pipa Utilitas Samping' : 'Side Utility Pipelines'}
              </span>
              <input
                type="checkbox"
                checked={activeParams.hasSidePipes}
                onChange={(e) => onChangeParams({ hasSidePipes: e.target.checked })}
                className="accent-amber-400 w-3.5 h-3.5"
              />
            </label>

            <label className="flex items-center justify-between p-2 bg-[#14181F] border border-[#2D3643] cursor-pointer hover:border-slate-500">
              <span className="text-slate-200">
                {language === 'id' ? 'Lampu Jalan / Sorot Tambang' : 'Street / Tripod Lamps'}
              </span>
              <input
                type="checkbox"
                checked={activeParams.hasStreetLights}
                onChange={(e) => onChangeParams({ hasStreetLights: e.target.checked })}
                className="accent-amber-400 w-3.5 h-3.5"
              />
            </label>

            <label className="flex items-center justify-between p-2 bg-[#14181F] border border-[#2D3643] cursor-pointer hover:border-slate-500">
              <span className="text-slate-200">
                {language === 'id' ? 'Pembatas / Bollard Jalan' : 'Safety Bollards'}
              </span>
              <input
                type="checkbox"
                checked={activeParams.hasGuardRails}
                onChange={(e) => onChangeParams({ hasGuardRails: e.target.checked })}
                className="accent-amber-400 w-3.5 h-3.5"
              />
            </label>
          </div>
        </section>

        {/* 4. Existing Roads in World Map Data */}
        <section className="space-y-2 pt-2 border-t border-[#2D3643]">
          <div className="flex items-center justify-between font-mono-tabular text-[11px] text-slate-400 uppercase">
            <span>
              {language === 'id'
                ? `Jaringan Jalan (${worldMap.roads.length})`
                : `Road Network (${worldMap.roads.length})`}
            </span>
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onResetMap();
              }}
              className="text-[10px] text-slate-400 hover:text-amber-300 flex items-center gap-1"
              title={language === 'id' ? 'Reset Peta Default' : 'Reset Default Map'}
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>

          <div className="space-y-1.5">
            {worldMap.roads.map((road) => {
              const isSel = selectedRoadId === road.id;
              const meta = ROAD_TYPE_META[road.roadType];
              return (
                <div
                  key={road.id}
                  onClick={() => onSelectRoad(isSel ? null : road.id)}
                  className={`p-2 border cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                    isSel
                      ? 'bg-sky-950/40 border-sky-400'
                      : 'bg-[#14181F] border-[#2D3643] hover:border-slate-500'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-display font-semibold text-slate-200 truncate text-[11px]">
                      {road.name}
                    </div>
                    <div className="text-[10px] font-mono-tabular text-slate-400">
                      {language === 'id' ? meta.labelId : meta.labelEn} · W{road.width}
                      {road.hasPowerPoles ? ' · ⚡' : ''}
                      {road.hasSidePipes ? ' · ═' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        soundFX.playStep();
                        onFocusRoad(road);
                      }}
                      className="p-1 bg-[#0B0D10] border border-[#2D3643] text-sky-300 hover:border-sky-400"
                      title={language === 'id' ? 'Loncat ke Jalan' : 'Jump to Road'}
                    >
                      <Navigation className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        soundFX.playClick();
                        onDeleteRoad(road.id);
                      }}
                      className="p-1 bg-[#0B0D10] border border-[#2D3643] text-red-400 hover:border-red-400"
                      title={language === 'id' ? 'Hapus Jalan' : 'Delete Road'}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
          </>
        )}

        {/* 5. Dev Map Data Export / Import */}
        <section className="space-y-2 pt-2 border-t border-[#2D3643]">
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={handleCopyJson}
              className="py-1.5 px-2 bg-[#14181F] border border-[#2D3643] hover:border-amber-400 text-[10px] font-mono-tabular text-slate-200 flex items-center justify-center gap-1"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>JSON</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="py-1.5 px-2 bg-[#14181F] border border-[#2D3643] hover:border-amber-400 text-[10px] font-mono-tabular text-slate-200 flex items-center justify-center gap-1"
            >
              <Download className="w-3 h-3" />
              <span>Export</span>
            </button>
            <button
              type="button"
              onClick={() => setImportOpen((p) => !p)}
              className="py-1.5 px-2 bg-[#14181F] border border-[#2D3643] hover:border-amber-400 text-[10px] font-mono-tabular text-slate-200 flex items-center justify-center gap-1"
            >
              <Upload className="w-3 h-3" />
              <span>Import</span>
            </button>
          </div>

          {importOpen && (
            <div className="space-y-1.5">
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                rows={4}
                placeholder='{"version":2,"roads":[...]}'
                className="w-full p-2 bg-[#07090C] border border-[#2D3643] text-[10px] font-mono-tabular text-slate-200 focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={handleSubmitImport}
                className="w-full py-1.5 bg-amber-500 text-slate-950 font-display font-bold text-[11px]"
              >
                {language === 'id' ? 'Muat Data Peta JSON' : 'Load Map JSON'}
              </button>
            </div>
          )}
        </section>
      </div>
    </aside>
  );
};
