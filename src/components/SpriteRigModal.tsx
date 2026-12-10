import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Pause, Play, RotateCw, X } from 'lucide-react';
import {
  ATLAS_COLS,
  ATLAS_ROWS,
  BakedCharacterAtlas,
  CELL_SIZE,
  bakeVoxelCharacterAtlas,
  renderAtlasSnapshotToCanvas,
} from '../engine/voxelCharacterBaker';
import { OBJECT_DATABASE } from '../engine/voxelObjectCatalog';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';

interface SpriteRigModalProps {
  language: Language;
  renderer: THREE.WebGLRenderer | null;
  atlases: Record<string, BakedCharacterAtlas>;
  onClose: () => void;
}

const WALK_FRAMES = [2, 3, 4, 3];
const IDLE_FRAMES = [0, 1];
const BATTLE_FRAMES = [5, 6, 5, 7];
const ROW_LABELS = ['Idle A', 'Idle B', 'Move L', 'Mid', 'Move R', 'Aim', 'Fire', 'Slash'];

export const SpriteRigModal: React.FC<SpriteRigModalProps> = ({
  language,
  renderer,
  atlases,
  onClose,
}) => {
  const characterTabs = OBJECT_DATABASE.filter(
    (o) => o.category === 'character' || o.category === 'fauna',
  ).map((o) => ({
    objectId: o.id,
    labelId: o.nameId,
    labelEn: o.nameEn,
  }));
  const [selectedId, setSelectedId] = useState<string>(characterTabs[0]?.objectId ?? '');
  const [angleIdx, setAngleIdx] = useState<number>(0);
  const [animMode, setAnimMode] = useState<'walk' | 'idle' | 'battle'>('walk');
  const [autoSpin, setAutoSpin] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);

  const atlasCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sheetBufferRef = useRef<HTMLCanvasElement | null>(null);
  const stepRef = useRef<number>(0);

  useEffect(() => {
    if (!renderer || !selectedId) return;
    let atlas = atlases[selectedId];
    let ownedTemp = false;
    if (!atlas) {
      atlas = bakeVoxelCharacterAtlas(renderer, selectedId);
      ownedTemp = true;
    }
    if (!sheetBufferRef.current) {
      sheetBufferRef.current = document.createElement('canvas');
    }
    renderAtlasSnapshotToCanvas(renderer, atlas, sheetBufferRef.current);

    const matCanvas = atlasCanvasRef.current;
    if (matCanvas) {
      const ctx = matCanvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, matCanvas.width, matCanvas.height);
        ctx.drawImage(sheetBufferRef.current, 0, 0, matCanvas.width, matCanvas.height);
      }
    }

    return () => {
      if (ownedTemp && atlas) {
        atlas.dispose();
      }
    };
  }, [selectedId, renderer, atlases]);

  useEffect(() => {
    let activeAngle = angleIdx;
    const interval = window.setInterval(() => {
      if (isPlaying) {
        stepRef.current += 1;
        if (autoSpin && stepRef.current % 4 === 0) {
          activeAngle = (activeAngle + 1) % ATLAS_COLS;
          setAngleIdx(activeAngle);
        }
      }

      const sheet = sheetBufferRef.current;
      const prev = previewCanvasRef.current;
      if (!sheet || !prev) return;
      const ctx = prev.getContext('2d');
      if (!ctx) return;

      const seq = animMode === 'walk' ? WALK_FRAMES : animMode === 'battle' ? BATTLE_FRAMES : IDLE_FRAMES;
      const row = seq[stepRef.current % seq.length];
      const srcX = activeAngle * CELL_SIZE;
      const srcY = (ATLAS_ROWS - 1 - row) * CELL_SIZE;

      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, prev.width, prev.height);

      ctx.fillStyle = 'rgba(218, 126, 84, 0.25)';
      ctx.beginPath();
      ctx.ellipse(prev.width / 2, prev.height - 22, 46, 16, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.drawImage(sheet, srcX, srcY, CELL_SIZE, CELL_SIZE, 0, 0, prev.width, prev.height);
    }, animMode === 'walk' ? 135 : 380);

    return () => window.clearInterval(interval);
  }, [angleIdx, animMode, autoSpin, isPlaying, selectedId]);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="max-w-4xl w-full bg-[#14181F] border border-[#2D3643] p-5 md:p-6 space-y-4 max-h-[90vh] overflow-y-auto crt-scroll">
        <div className="flex items-start justify-between gap-4 border-b border-[#2D3643] pb-3">
          <div>
            <h2 className="font-display text-lg font-bold text-amber-400">
              {language === 'id'
                ? 'Sprite Sheet Semi-2D (8 Sudut × 8 Frame + Battle Stance)'
                : 'Semi-2D Sprite Sheet (8 Angles × 8 Frames + Battle Stances)'}
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              {language === 'id'
                ? 'Pratinjau 8 arah (0°–315°) lengkap dengan Idle, Jalan, dan 3 Stance Battle (Aim, Fire Recoil, Slash).'
                : 'Preview of 8 directions (0°–315°) with Idle, Walk, and 3 Battle Stances (Aim, Fire Recoil, Slash).'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onClose();
            }}
            aria-label="Close"
            className="p-1.5 border border-[#2D3643] text-slate-300 hover:text-amber-400 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {characterTabs.length === 0 ? (
            <span className="text-xs text-slate-400 italic">
              {language === 'id'
                ? 'Belum ada karakter/makhluk di proyek ini.'
                : 'No character/creature assets in this project yet.'}
            </span>
          ) : (
            characterTabs.map((tab) => (
              <button
                key={tab.objectId}
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  setSelectedId(tab.objectId);
                }}
                className={`px-2.5 py-1.5 text-xs font-display font-semibold border transition-colors ${
                  selectedId === tab.objectId
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-[#0B0D10] text-slate-300 border-[#2D3643] hover:border-amber-400'
                }`}
              >
                {language === 'id' ? tab.labelId : tab.labelEn}
              </button>
            ))
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          <div className="md:col-span-5 bg-[#0B0D10] border border-[#2D3643] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-400">
              <span>{selectedId}</span>
              <span className="text-amber-400">{angleIdx * 45}° ({angleIdx + 1}/8)</span>
            </div>

            <div className="flex justify-center bg-[#10141B] border border-[#1E242E] py-2">
              <canvas
                ref={previewCanvasRef}
                width={176}
                height={176}
                className="w-[176px] h-[176px]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAnimMode('walk')}
                className={`flex-1 py-1.5 text-xs font-mono-tabular border ${
                  animMode === 'walk'
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                    : 'bg-[#14181F] text-slate-300 border-[#2D3643]'
                }`}
              >
                {language === 'id' ? 'Gerak' : 'Move'}
              </button>
              <button
                type="button"
                onClick={() => setAnimMode('idle')}
                className={`flex-1 py-1.5 text-xs font-mono-tabular border ${
                  animMode === 'idle'
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                    : 'bg-[#14181F] text-slate-300 border-[#2D3643]'
                }`}
              >
                {language === 'id' ? 'Diam' : 'Idle'}
              </button>
              <button
                type="button"
                onClick={() => setAnimMode('battle')}
                className={`flex-1 py-1.5 text-xs font-mono-tabular border ${
                  animMode === 'battle'
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                    : 'bg-[#14181F] text-slate-300 border-[#2D3643]'
                }`}
              >
                Battle
              </button>
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="p-1.5 bg-[#14181F] border border-[#2D3643] text-slate-200 hover:border-amber-400"
                title="Play / Pause"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setAutoSpin((s) => !s)}
                className={`px-2 py-1.5 text-xs font-mono-tabular border flex items-center gap-1 ${
                  autoSpin
                    ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                    : 'bg-[#14181F] border-[#2D3643] text-slate-400'
                }`}
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>360°</span>
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {Array.from({ length: ATLAS_COLS }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setAutoSpin(false);
                    setAngleIdx(idx);
                  }}
                  className={`py-1 text-[11px] font-mono-tabular border ${
                    angleIdx === idx
                      ? 'bg-amber-500/25 border-amber-400 text-amber-300 font-bold'
                      : 'bg-[#14181F] border-[#2D3643] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {idx * 45}°
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-7 bg-[#0B0D10] border border-[#2D3643] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-400">
              <span>{language === 'id' ? 'Atlas Hasil Bake (8 Sudut × 8 Frame)' : 'Baked Atlas (8 Angles × 8 Frames)'}</span>
              <span className="text-sky-300">1024 × 1024 px</span>
            </div>

            <div className="relative bg-[#10141B] border border-[#1E242E] p-2 overflow-x-auto">
              <div className="flex items-stretch gap-2 min-w-[440px]">
                <div className="flex flex-col-reverse justify-around text-[10px] font-mono-tabular text-slate-400 shrink-0 py-1">
                  {ROW_LABELS.map((lbl) => (
                    <span key={lbl}>{lbl}</span>
                  ))}
                </div>
                <canvas
                  ref={atlasCanvasRef}
                  width={512}
                  height={512}
                  className="w-full max-w-[512px] h-auto border border-[#2D3643]/60"
                />
              </div>
              <div className="grid grid-cols-8 text-center text-[10px] font-mono-tabular text-slate-400 mt-1 pl-12">
                {Array.from({ length: ATLAS_COLS }, (_, i) => (
                  <span key={i} className={angleIdx === i ? 'text-amber-400 font-bold' : ''}>
                    {i * 45}°
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
