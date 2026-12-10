/**
 * ForgeCraft 3D — Proyek baru kosong untuk alur AI Director.
 *
 * Tidak ada aset bawaan: perpustakaan aset 3D dan bank audio dimulai kosong,
 * lalu AI Director menyiapkan semuanya lewat aksi engine. Peta dasar tetap
 * dibuat agar ada dunia yang bisa diuji setelah skenario pertama siap.
 */

import type { GameProjectPackage } from './projectStorage';
import { createProjectFromPreset } from './genrePresets';
import { generateNewPlanetMap } from './worldMapManager';
import type { ScenarioPack } from './scenarioPack';

function slugify(text: string): string {
  return (
    text
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'game-baru'
  );
}

export function createBlankProject(name: string, templateGenreId = 'high_fantasy'): GameProjectPackage {
  const cleanName = name.trim() || 'Game Baru';
  const scaffold = createProjectFromPreset(templateGenreId, cleanName);
  const now = Date.now();
  const seed = Math.floor(Math.random() * 9000 + 1000);
  const worldMap = generateNewPlanetMap({
    name: cleanName,
    ecosystem: 'earth_temperate',
    seed,
    terrainPreset: 'balanced',
    waterPreset: 'river_lake',
    weather: 'clear',
    includeStarterBase: false,
    includeStarterActors: false,
  });

  const recruitHub = {
    shortLabelId: 'Bar / Tavern',
    shortLabelEn: 'Bar / Tavern',
    venueNameId: 'Tempat Rekrutmen',
    venueNameEn: 'Recruitment Venue',
    keeperNameId: 'Penjaga',
    keeperNameEn: 'Keeper',
    greetingId: 'Cari rekan untuk petualanganmu?',
    greetingEn: 'Looking for companions for your journey?',
    currencyLabel: scaffold.themeProfile.hudLabels?.currency || 'Gold',
    candidates: [],
  };

  const scenario: ScenarioPack = {
    id: slugify(cleanName),
    title: { id: cleanName, en: cleanName },
    tagline: { id: 'Dunia yang belum ditulis.', en: 'A world yet to be written.' },
    replaceEngineContent: true,
    world: { ecosystem: 'earth_temperate', seed, includeDefaultColony: false },
    zones: [],
    npcs: [],
    missions: [],
    dialogues: [],
    cutscenes: [],
    placements: [],
    squad: { startingSize: 1 },
    recruitHub,
  };

  return {
    schemaVersion: 4,
    id: `proj_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    genreId: 'custom',
    createdAt: now,
    updatedAt: now,
    themeProfile: {
      ...scaffold.themeProfile,
      genreId: 'custom',
      genreLabel: 'Belum ditentukan',
      tagline: 'Disiapkan oleh AI Director',
      startingSquadSize: 1,
      defaultHeroName: 'Belum ada',
      defaultHeroAssetId: '',
      recruitHub,
    },
    scenario,
    worldMap,
    assetsV4: [],
    audioBank: { tracks: {}, sfx: {} },
  };
}
