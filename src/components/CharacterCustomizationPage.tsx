import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  RotateCcw,
  UserPlus,
} from 'lucide-react';
import {
  DEFAULT_PLAYER_NAME,
  DEFAULT_PLAYER_OBJECT_ID,
  PROTAGONIST_DEFAULT_SKILLS,
  SkillKey,
  SKILL_LABELS,
} from '../engine/battleSystem';
import { OBJECT_DATABASE, GameObjectMeta } from '../engine/voxelObjectCatalog';
import { getCustomBlueprint } from '../engine/customVoxelRegistry';
import { getBakedObjectThumbnail } from '../engine/objectThumbnailBaker';
import type { AssetV4Blueprint } from '../engine/v4MeshEngine';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';

export interface CharacterCustomizationResult {
  name: string;
  objectId: string;
  skills: Record<SkillKey, number>;
}

interface CharacterCustomizationPageProps {
  language: Language;
  onBack: () => void;
  onStart: (result: CharacterCustomizationResult) => void;
  /** Bila di-set (campaign bertema): hanya karakter dalam daftar ini yang tersedia. */
  allowedObjectIds?: string[];
  /** Aset karakter V4 dari proyek ForgeCraft 3D aktif (diprioritaskan agar bebas dari astronot Mars). */
  v4Assets?: AssetV4Blueprint[];
  /** Nama default hero dari campaign/tema aktif. */
  defaultHeroName?: string;
  /** ID aset hero default dari campaign/tema aktif. */
  defaultHeroObjectId?: string;
  /** Jumlah karakter awal (1 = mulai solo lalu rekrut di Hub). */
  startingSquadSize?: 1 | 2 | 3;
  /** Nama tempat rekrutmen campaign (contoh: Tavern & Guild, Cyber Lounge). */
  recruitHubLabel?: string;
  /** True saat dirender di dalam panel Preview Studio (bukan fullscreen). */
  embedded?: boolean;
}

interface SelectableCharacterOption {
  id: string;
  nameId: string;
  nameEn: string;
  descriptionId: string;
  descriptionEn: string;
  badgeLabel: string;
  badgeColor: string;
}

function getCharacterModelOptions(
  allowedObjectIds?: string[],
  v4Assets?: AssetV4Blueprint[],
): SelectableCharacterOption[] {
  // 1. Prioritize active ForgeCraft project V4 characters/creatures
  if (v4Assets && v4Assets.length > 0) {
    const v4Chars = v4Assets.filter(
      (a) => a.category === 'character' || a.category === 'creature',
    );
    const pool = v4Chars.length > 0 ? v4Chars : v4Assets;
    return pool.map((a) => ({
      id: a.id,
      nameId: a.name,
      nameEn: a.name,
      descriptionId: a.description || `Model 3D V4 (${a.shadingMode.toUpperCase()} · ${a.rigKind})`,
      descriptionEn: a.description || `V4 3D Model (${a.shadingMode.toUpperCase()} · ${a.rigKind})`,
      badgeLabel: a.category === 'character' ? 'HERO V4' : 'CREATURE V4',
      badgeColor: a.category === 'character' ? 'text-amber-300' : 'text-cyan-300',
    }));
  }

  // 2. Fallback to OBJECT_DATABASE (legacy / theme pack characters)
  const base: GameObjectMeta[] = OBJECT_DATABASE.filter(
    (m) => m.category === 'character' && m.rigKind === 'biped',
  );
  const filtered =
    allowedObjectIds && allowedObjectIds.length > 0
      ? (() => {
          const allowed = new Set(allowedObjectIds);
          const themed = base.filter((m) => allowed.has(m.id));
          return themed.length > 0 ? themed : base;
        })()
      : base;

  return filtered.map((m) => {
    if (allowedObjectIds) {
      const role = getCustomBlueprint(m.id)?.role ?? 'hero';
      return {
        id: m.id,
        nameId: m.nameId,
        nameEn: m.nameEn,
        descriptionId: m.descriptionId,
        descriptionEn: m.descriptionEn,
        badgeLabel: role === 'hero' ? 'HERO' : role === 'npc' ? 'NPC' : 'ENEMY',
        badgeColor:
          role === 'hero'
            ? 'text-amber-300'
            : role === 'npc'
            ? 'text-emerald-300'
            : 'text-red-300',
      };
    }
    return {
      id: m.id,
      nameId: m.nameId,
      nameEn: m.nameEn,
      descriptionId: m.descriptionId,
      descriptionEn: m.descriptionEn,
      badgeLabel: m.biome === 'all' ? 'UNIT' : m.biome.toUpperCase(),
      badgeColor: 'text-slate-400',
    };
  });
}

const SKILL_ORDER: SkillKey[] = [
  'handgun',
  'rifle',
  'blade',
  'heavy',
  'medical',
  'tech',
  'administ',
  'street',
];

const Thumb: React.FC<{ objectId: string; alt: string; className?: string }> = ({
  objectId,
  alt,
  className = 'w-16 h-16',
}) => {
  const src = useMemo(() => getBakedObjectThumbnail(objectId), [objectId]);
  if (!src) {
    return (
      <div
        className={`${className} bg-[#0B0D10] border border-[#262E3A] flex items-center justify-center text-[10px] font-mono-tabular text-slate-500`}
      >
        3D V4
      </div>
    );
  }
  return (
    <img src={src} alt={alt} draggable={false} className={`${className} object-contain select-none`} />
  );
};

export const CharacterCustomizationPage: React.FC<CharacterCustomizationPageProps> = ({
  language,
  onBack,
  onStart,
  allowedObjectIds,
  v4Assets,
  defaultHeroName,
  defaultHeroObjectId,
  startingSquadSize = 1,
  recruitHubLabel,
  embedded = false,
}) => {
  const modelOptions = useMemo(
    () => getCharacterModelOptions(allowedObjectIds, v4Assets),
    [allowedObjectIds, v4Assets],
  );
  const initialName = defaultHeroName?.trim() || DEFAULT_PLAYER_NAME;
  const initialId =
    (defaultHeroObjectId && modelOptions.some((m) => m.id === defaultHeroObjectId)
      ? defaultHeroObjectId
      : modelOptions[0]?.id) ?? DEFAULT_PLAYER_OBJECT_ID;

  const [workerName, setWorkerName] = useState<string>(initialName);
  const [selectedObjectId, setSelectedObjectId] = useState<string>(initialId);
  const [skills, setSkills] = useState<Record<SkillKey, number>>(() => ({
    ...PROTAGONIST_DEFAULT_SKILLS,
  }));

  useEffect(() => {
    setWorkerName(defaultHeroName?.trim() || DEFAULT_PLAYER_NAME);
  }, [defaultHeroName]);

  useEffect(() => {
    const nextId =
      (defaultHeroObjectId && modelOptions.some((m) => m.id === defaultHeroObjectId)
        ? defaultHeroObjectId
        : modelOptions[0]?.id) ?? DEFAULT_PLAYER_OBJECT_ID;
    setSelectedObjectId(nextId);
  }, [defaultHeroObjectId, modelOptions]);

  const selectedModel = modelOptions.find((m) => m.id === selectedObjectId) ?? modelOptions[0];

  const resetSkills = () => {
    soundFX.playClick();
    setSkills({ ...PROTAGONIST_DEFAULT_SKILLS });
  };

  const handleStart = () => {
    soundFX.playCraft();
    onStart({
      name: workerName.trim() || initialName,
      objectId: selectedObjectId,
      skills: { ...skills },
    });
  };

  return (
    <div
      className={`${
        embedded ? 'h-full overflow-y-auto' : 'min-h-screen'
      } bg-[#0B0D10] text-slate-100 flex flex-col`}
    >
      {/* Header */}
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between border-b border-[#2D3643] px-5 py-3.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            soundFX.playClick();
            onBack();
          }}
          className="flex items-center gap-2 px-3 py-1.5 border border-[#2D3643] bg-[#14181F] text-slate-300 hover:border-amber-400 hover:text-amber-400 text-xs sm:text-sm font-display font-semibold transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{language === 'id' ? 'Kembali' : 'Back'}</span>
        </button>
        <span className="font-display text-base sm:text-lg font-bold text-amber-400 truncate px-2">
          {language === 'id' ? 'Pilih & Kustomisasi Karakter Utama' : 'Choose & Customize Main Character'}
        </span>
        <span className="text-right text-[11px] font-mono-tabular text-slate-500 shrink-0">
          {language === 'id' ? 'Langkah 2/2' : 'Step 2/2'}
        </span>
      </div>

      <main className="max-w-6xl w-full mx-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 p-5">
        {/* Model picker */}
        <section className="lg:col-span-7 bg-[#14181F] border border-[#2D3643] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display font-bold text-sm text-slate-100">
              {language === 'id' ? 'Pilih Model Karakter 3D' : 'Choose 3D Character Model'}
            </h2>
            <span className="text-[10px] font-mono-tabular text-slate-500">
              {modelOptions.length} {language === 'id' ? 'tersedia' : 'available'}
            </span>
          </div>

          <p className="text-[11px] text-slate-400 leading-snug">
            {startingSquadSize === 1
              ? language === 'id'
                ? `Kamu mulai solo dengan 1 karakter utama. Rekan tim tambahan dapat direkrut di ${recruitHubLabel || 'Bar / Tavern'} di dalam game.`
                : `You start solo with 1 main character. Additional squadmates can be recruited at ${recruitHubLabel || 'Bar / Tavern'} in-game.`
              : language === 'id'
              ? `Pilih penampilan karakter utama (${startingSquadSize} karakter awal). Mengganti model tidak mereset skill.`
              : `Pick your main character look (${startingSquadSize} starting squad). Changing models keeps your skills.`}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {modelOptions.map((m) => {
              const active = m.id === selectedObjectId;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    setSelectedObjectId(m.id);
                  }}
                  className={`relative text-left border p-3 flex flex-col items-center gap-2 transition-colors ${
                    active
                      ? 'bg-[#1C222B] border-amber-400'
                      : 'bg-[#0B0D10] border-[#262E3A] hover:border-slate-500'
                  }`}
                >
                  {active && (
                    <span className="absolute top-1.5 right-1.5 w-5 h-5 bg-amber-500 text-slate-950 flex items-center justify-center">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                  <Thumb objectId={m.id} alt={language === 'id' ? m.nameId : m.nameEn} className="w-16 h-16" />
                  <span className="text-[11px] font-display font-semibold text-slate-200 text-center leading-tight line-clamp-2">
                    {language === 'id' ? m.nameId : m.nameEn}
                  </span>
                  <span className={`text-[9px] font-mono-tabular uppercase ${m.badgeColor}`}>
                    {m.badgeLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Name + Skills */}
        <section className="lg:col-span-5 flex flex-col gap-4">
          <div className="bg-[#14181F] border border-[#2D3643] p-5 space-y-4">
            <div>
              <label htmlFor="custom-worker-name" className="block text-xs font-mono-tabular text-slate-400 mb-2">
                {language === 'id' ? 'Nama Karakter Utama' : 'Main Character Name'}
              </label>
              <input
                id="custom-worker-name"
                type="text"
                maxLength={24}
                value={workerName}
                onChange={(e) => setWorkerName(e.target.value)}
                className="w-full px-4 py-2.5 bg-[#0B0D10] border border-[#2D3643] text-slate-100 text-sm focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex items-center gap-3 bg-[#0B0D10] border border-[#262E3A] p-3">
              <Thumb objectId={selectedObjectId} alt="" className="w-14 h-14 shrink-0" />
              <div className="min-w-0">
                <div className="font-display font-bold text-sm text-amber-300 truncate">
                  {language === 'id' ? selectedModel?.nameId : selectedModel?.nameEn}
                </div>
                <div className="text-[10px] text-slate-400 leading-snug line-clamp-2">
                  {language === 'id' ? selectedModel?.descriptionId : selectedModel?.descriptionEn}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-[#14181F] border border-[#2D3643] p-5 space-y-3 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-sm text-slate-100">
                {language === 'id' ? 'Skill Awal' : 'Starting Skills'}
              </h3>
              <button
                type="button"
                onClick={resetSkills}
                className="px-2.5 py-1.5 text-[11px] font-display font-bold border border-red-400/70 bg-red-500/15 text-red-300 hover:bg-red-500 hover:text-slate-950 flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{language === 'id' ? 'Reset Skill' : 'Reset Skill'}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              {language === 'id'
                ? 'Skill tetap apa adanya saat mengganti model. Tekan [Reset Skill] untuk mengembalikan ke nilai default.'
                : 'Skills stay as-is when switching models. Press [Reset Skill] to restore default values.'}
            </p>

            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              {SKILL_ORDER.map((key) => {
                const label = SKILL_LABELS[key];
                const value = skills[key] ?? 0;
                return (
                  <div key={key} className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono-tabular text-slate-300 truncate">
                      {language === 'id' ? label.id : label.en}
                    </span>
                    <span className="text-[11px] font-mono-tabular font-bold text-sky-300 tabular-nums">
                      {value}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleStart}
            className="w-full px-5 py-3.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            <span>{language === 'id' ? 'Mulai Permainan' : 'Start Game'}</span>
          </button>
        </section>
      </main>
    </div>
  );
};
