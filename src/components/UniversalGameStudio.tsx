import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Box,
  Check,
  ClipboardPaste,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FolderKanban,
  Gamepad2,
  Home,
  ImagePlus,
  Layers,
  Loader2,
  Map as MapIcon,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { VoxelMarsViewport } from './VoxelMarsViewport';
import { ProjectHub } from './ProjectHub';
import agentGuide from '../../docs/AI_AGENT_GUIDE.md?raw';
import { createBlankProject } from '../engine/projectFactory';
import {
  buildProjectInventory,
  executeDirectorActions,
  executeDirectorQueries,
  parseDirectorActions,
} from '../engine/directorActions';
import {
  DIRECTOR_WELCOME,
  DirectorChatMessage,
  DirectorChatSession,
  createDirectorSession,
  loadDirectorSessions,
  saveDirectorSessions,
  sessionTitleFrom,
} from '../engine/directorChats';
import { TitleScreen } from './TitleScreen';
import type { CharacterCustomizationResult } from './CharacterCustomizationPage';
import { WorldMapEditor2D } from './WorldMapEditor2D';
import { NewMapGeneratorModal } from './NewMapGeneratorModal';
import { ThemeAssetExplorer } from './ThemeAssetExplorer';
import { AssetStudioV4 } from './AssetStudioV4';
import { AudioStudioSNES } from './AudioStudioSNES';
import { ExternalAiJsonModal } from './ExternalAiJsonModal';
import {
  buildScenarioDirectorPrompt,
  copyTextToClipboard,
  parsePastedJson,
} from '../engine/aiSystemPrompts';
import {
  GameProjectPackage,
  ProjectSummary,
  ThemeProfile,
  deleteProject,
  duplicateProject,
  exportProjectToJsonFile,
  getActiveProjectId,
  importProjectFromJsonFile,
  listProjects,
  loadProject,
  saveProject,
} from '../engine/projectStorage';
import { GENRE_PRESETS, createProjectFromPreset, getGenrePreset } from '../engine/genrePresets';
import { setProjectV4Assets } from '../engine/v4AssetStore';
import type { AssetV4Blueprint } from '../engine/v4MeshEngine';
import type { RigKind } from '../engine/animationEngineV3';
import {
  ALL_LIVING_ACTOR_MODES,
  buildDefaultBehaviorPlan,
  type LivingActorMode,
  type PlacedLivingActor,
} from '../engine/livingActorSchema';
import { buildDefaultAudioBank, type ProjectAudioBank, type SnesMusicTrack, type SnesSfxRecipe } from '../engine/snesAudioEngine';
import {
  applyPlacementsToMap,
  applyScenarioPack,
  mergeScenarioIntoBase,
  placeGroupOnMap,
  ScenarioPack,
  validateScenarioPack,
} from '../engine/scenarioPack';

import { normalizeWorldMapData, generateNewPlanetMap } from '../engine/worldMapManager';
import type { WorldMapData, RoadPath, RoadType } from '../engine/roadNetwork';
import { CURRENT_MAP_VERSION, ROAD_TYPE_META } from '../engine/roadNetwork';
import {
  RecruitCandidate,
  RecruitHubConfig,
  setActiveRecruitHub,
} from '../engine/colonyFacilities';
import {
  CombatThemeId,
  inferCombatThemeId,
  setActiveCombatTheme,
} from '../engine/battleSystem';
import { listEngineSaveSlots, loadLastPlayerPos } from '../engine/systemSettings';
import {
  ThemeAssetPack,
  ThemeApplyScope,
  applyThemePackToProject,
  createThemePackFromProject,
  deleteCustomThemeAssetPack,
  duplicateThemePackAsEditable,
  listThemeAssetPacks,
  removeAssetFromThemePack,
  saveThemeAssetPack,
  upsertAssetInThemePack,
} from '../engine/themeAssetDatabase';
import type { PlanetEcosystemId, TerrainPresetId, WaterPresetId } from '../engine/planetEcosystems';
import {
  ALLOWED_GEMINI_MODELS,
  AiProviderKind,
  AiProviderStatus,
  AiSettings,
  AiThinkingLevel,
  isOpenAiUserConfigured,
  loadAiSettings,
  saveAiSettings,
} from '../engine/aiSettings';
import {
  PastedImageAttachment,
  extractImagesFromClipboardEvent,
  extractImagesFromFileList,
} from '../utils/imageClipboard';
import { extractScenarioJson, stripJsonBlocks } from '../utils/scenarioChat';
import { MusicMode, soundFX } from '../utils/sound';
import { Language } from '../types/game';

type StudioTab = 'playtest' | 'map' | 'assets' | 'audio' | 'themes' | 'scenario' | 'projects';

function resolveProjectRecruitHub(pkg: GameProjectPackage): RecruitHubConfig {
  const existing = pkg.themeProfile.recruitHub ?? pkg.scenario?.recruitHub;
  if (existing) return existing;
  const presetHub = getGenrePreset(pkg.genreId)?.themeProfile?.recruitHub;
  if (presetHub) return JSON.parse(JSON.stringify(presetHub)) as RecruitHubConfig;
  return {
    shortLabelId: 'Bar / Tavern',
    shortLabelEn: 'Bar / Tavern',
    venueNameId: 'Bar & Tempat Rekrutmen',
    venueNameEn: 'Recruitment Bar & Tavern',
    keeperNameId: 'Penjaga Bar',
    keeperNameEn: 'Bartender',
    greetingId: 'Cari anggota regu baru? Rekrut petualang yang berkumpul di sini.',
    greetingEn: 'Looking for squadmates? Recruit companions gathered here.',
    currencyLabel: pkg.themeProfile.hudLabels?.currency || 'Gold',
    candidates: [],
  };
}

function projectHasPlayableContent(pkg: GameProjectPackage): boolean {
  return (pkg.assetsV4?.length ?? 0) > 0 && (pkg.scenario?.missions?.length ?? 0) > 0;
}

function syncProjectToEngine(pkg: GameProjectPackage): void {
  setProjectV4Assets(pkg.assetsV4 ?? []);
  soundFX.setActiveAudioBank(pkg.audioBank ?? { tracks: {}, sfx: {} });
  const recruitHub = resolveProjectRecruitHub(pkg);
  setActiveRecruitHub(recruitHub);
  if (pkg.scenario) {
    applyScenarioPack(pkg.scenario);
  }
  // Ensure ThemeProfile's customized recruitHub takes priority over scenario defaults
  setActiveRecruitHub(recruitHub);
  // Sync theme-accurate combat weapons, projectiles, consumables & enemy roster
  setActiveCombatTheme({
    themeId: pkg.themeProfile.combatThemeId,
    genreId: pkg.genreId,
    hintText: [
      pkg.name,
      pkg.themeProfile.genreLabel,
      pkg.themeProfile.tagline,
      pkg.scenario?.title?.id,
      pkg.scenario?.title?.en,
      pkg.scenario?.tagline?.id,
    ]
      .filter(Boolean)
      .join(' '),
    v4Assets: pkg.assetsV4 ?? [],
    defaultHeroAssetId: pkg.themeProfile.defaultHeroAssetId,
  });
  // Catatan: peta proyek (pkg.worldMap) ADALAH satu-satunya sumber kebenaran
  // untuk studio/launch. Preview map (localStorage) tidak lagi ditulis di sini
  // agar tidak ada salinan kedua; viewport memakai externalWorldMap langsung.
}

export const UniversalGameStudio: React.FC = () => {
  const [language, setLanguage] = useState<Language>('id');
  const [activeTab, setActiveTab] = useState<StudioTab>('playtest');
  const [project, setProject] = useState<GameProjectPackage | null>(null);
  const [projectList, setProjectList] = useState<ProjectSummary[]>([]);
  const [booting, setBooting] = useState(true);
  const [playtestVersion, setPlaytestVersion] = useState(1);

  // Toast notification
  const [notice, setNotice] = useState<{ text: string; tone?: 'info' | 'ok' | 'err' } | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const notify = useCallback((text: string, tone: 'info' | 'ok' | 'err' = 'info') => {
    setNotice({ text, tone });
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 3600);
  }, []);

  // Map editor & modal state
  const [mapCenter, setMapCenter] = useState<{ x: number; z: number }>({ x: 0, z: 0 });
  const [mapModalOpen, setMapModalOpen] = useState(false);

  // Playtest session lightweight meters
  const [energy, setEnergy] = useState(100);
  const [scrapCount, setScrapCount] = useState(0);
  const [bgmMode, setBgmMode] = useState<MusicMode>('explore');
  const [musicOn, setMusicOn] = useState<boolean>(soundFX.musicEnabled);
  const [sfxOn, setSfxOn] = useState<boolean>(soundFX.enabled);

  // AI Game Studio Left Panel (open by default, ?studio=1 split-pane workflow!)
  const [directorOpen, setDirectorOpen] = useState(true);
  const [playFullscreen, setPlayFullscreen] = useState(false);
  // Scenario readiness gate: Preview waits until AI compiles a scenario OR user activates a Theme/Project
  const [scenarioReady, setScenarioReady] = useState(false);
  const [previewStage, setPreviewStage] = useState<'title' | 'playing'>('title');
  // Uji peta cepat: posisi awal override (skip Title/karakter).
  const [quickTestPos, setQuickTestPos] = useState<{ x: number; z: number; yaw?: number } | null>(null);

  // Begitu kembali ke Title (alur normal), posisi uji cepat direset supaya
  // "Mulai Baru"/"Lanjut" tidak terpengaruh.
  useEffect(() => {
    if (previewStage === 'title') setQuickTestPos(null);
  }, [previewStage]);
  const [titleStep, setTitleStep] = useState<'menu' | 'customize'>('menu');
  const [selectedCharacter, setSelectedCharacter] = useState<CharacterCustomizationResult | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatSessions, setChatSessions] = useState<DirectorChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState('');
  const [studioView, setStudioView] = useState<'hub' | 'studio'>('hub');
  const activeSession = useMemo(
    () => chatSessions.find((s) => s.id === activeSessionId) ?? chatSessions[0] ?? null,
    [chatSessions, activeSessionId],
  );
  const chatMessages: DirectorChatMessage[] = activeSession?.messages ?? [];
  const [directorImages, setDirectorImages] = useState<PastedImageAttachment[]>([]);
  const directorFileInputRef = useRef<HTMLInputElement | null>(null);
  const [scenarioJsonModalOpen, setScenarioJsonModalOpen] = useState(false);
  const [scenarioJsonModalTab, setScenarioJsonModalTab] = useState<'json' | 'prompt'>('json');
  const [scenarioEditorText, setScenarioEditorText] = useState('');
  const [scenarioEditorDirty, setScenarioEditorDirty] = useState(false);

  // Theme-Based Asset Database (reusable across campaigns + AI Theme Pack Generator)
  const [themePacks, setThemePacks] = useState<ThemeAssetPack[]>(() => listThemeAssetPacks());
  // 1 game = 1 tema: tema yang sedang dipakai game (untuk menjadikan Database Tema
  // langsung fokus ke tema aktif, bukan tersesat ke paket lain).
  const [activeThemePackId, setActiveThemePackId] = useState<string | null>(() => {
    const tid = project?.scenario?.themeId ?? null;
    return tid && listThemeAssetPacks().some((p) => p.id === tid) ? tid : null;
  });
  const [aiThemeName, setAiThemeName] = useState('');
  const [aiThemePrompt, setAiThemePrompt] = useState('');
  const [aiThemeIncludeMap, setAiThemeIncludeMap] = useState(false);
  const [aiThemeImages, setAiThemeImages] = useState<PastedImageAttachment[]>([]);
  const [aiThemeBusy, setAiThemeBusy] = useState(false);
  const [saveThemeName, setSaveThemeName] = useState('');
  const [saveThemeSubtitle, setSaveThemeSubtitle] = useState('');
  const [saveThemeIncludeMap, setSaveThemeIncludeMap] = useState(true);

  // AI provider & model preferences (saved in user's browser localStorage)
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => loadAiSettings());
  const [providerStatus, setProviderStatus] = useState<AiProviderStatus | null>(null);
  const [providerStatusLoading, setProviderStatusLoading] = useState(false);
  const [showOpenAiKey, setShowOpenAiKey] = useState(false);
  const [openAiModels, setOpenAiModels] = useState<string[]>([]);
  const [openAiTestBusy, setOpenAiTestBusy] = useState(false);
  const [openAiTestStatus, setOpenAiTestStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const refreshProviderStatus = useCallback(async () => {
    setProviderStatusLoading(true);
    try {
      const resp = await fetch('/api/ai/provider-status');
      if (resp.ok) {
        const data = (await resp.json()) as AiProviderStatus;
        setProviderStatus(data);
      }
    } catch {
      /* ignore transient fetch error */
    } finally {
      setProviderStatusLoading(false);
    }
  }, []);

  const handleTestOpenAiConnection = useCallback(async () => {
    setOpenAiTestBusy(true);
    setOpenAiTestStatus(null);
    try {
      const resp = await fetch('/api/ai/openai-models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: aiSettings.baseUrl,
          apiKey: aiSettings.apiKey,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        host?: string;
        models?: string[];
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        const errText = data.error || `HTTP ${resp.status}`;
        setOpenAiTestStatus({ ok: false, msg: errText });
        notify(errText, 'err');
        return;
      }
      const list = data.models ?? [];
      setOpenAiModels(list);
      const msg =
        list.length > 0
          ? `Terhubung ke ${data.host} (${list.length} model ditemukan).`
          : `Terhubung ke ${data.host} (daftar model kosong — isi nama model manual).`;
      setOpenAiTestStatus({ ok: true, msg });
      notify(msg, 'ok');
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'Gagal menghubungi endpoint.';
      setOpenAiTestStatus({ ok: false, msg: errText });
      notify(errText, 'err');
    } finally {
      setOpenAiTestBusy(false);
    }
  }, [aiSettings.apiKey, aiSettings.baseUrl, notify]);

  useEffect(() => {
    refreshProviderStatus();
  }, [refreshProviderStatus]);

  // Quick Add Recruit Candidate form state (Projects & Theme tab)
  const [newRecruitName, setNewRecruitName] = useState('');
  const [newRecruitRole, setNewRecruitRole] = useState('');
  const [newRecruitCost, setNewRecruitCost] = useState(220);
  const [newRecruitAssetId, setNewRecruitAssetId] = useState('');

  // Import file ref & unified server save state
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const latestProjectRef = useRef<GameProjectPackage | null>(null);
  const dirtyProjectRef = useRef<boolean>(false);

  // Boot: restore last active project from unified server storage (/api/projects)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setThemePacks(listThemeAssetPacks());
        const summaries = await listProjects();
        const activeId = getActiveProjectId();
        let loaded: GameProjectPackage | null = null;
        if (activeId) {
          loaded = await loadProject(activeId);
        }
        if (!loaded && summaries.length > 0) {
          loaded = await loadProject(summaries[0].id);
        }
        if (!alive) return;
        if (!loaded) {
          setProjectList(summaries);
          return;
        }
        syncProjectToEngine(loaded);
        latestProjectRef.current = loaded;
        setProject(loaded);
        setMapCenter(loaded.worldMap.spawnPoint ?? { x: 0, z: 0 });
        setProjectList(summaries);
      } catch (err) {
        console.error('[ForgeCraft 3D] Boot gagal memuat penyimpanan proyek:', err);
      } finally {
        if (alive) setBooting(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Load per-project chat sessions when the active project changes
  useEffect(() => {
    if (!project?.id) return;
    const sessions = loadDirectorSessions(project.id);
    setChatSessions(sessions);
    setActiveSessionId(sessions[0]?.id ?? '');
  }, [project?.id]);

  // Persist chat sessions inside the project's browser storage
  useEffect(() => {
    if (!project?.id || chatSessions.length === 0) return;
    saveDirectorSessions(project.id, chatSessions);
  }, [chatSessions, project?.id]);

  const appendToSession = useCallback((sessionId: string, messages: DirectorChatMessage[]) => {
    setChatSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? { ...s, messages: [...s.messages, ...messages], updatedAt: Date.now() }
          : s,
      ),
    );
  }, []);

  const updateSessionMessage = useCallback((sessionId: string, messageId: string, text: string) => {
    setChatSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              messages: s.messages.map((m) => (m.id === messageId ? { ...m, text } : m)),
              updatedAt: Date.now(),
            }
          : s,
      ),
    );
  }, []);

  const handleNewChatSession = () => {
    soundFX.playClick();
    const session = createDirectorSession();
    setChatSessions((prev) => [session, ...prev].slice(0, 12));
    setActiveSessionId(session.id);
  };

  const handleDeleteChatSession = () => {
    if (!activeSession) return;
    const remaining = chatSessions.filter((s) => s.id !== activeSession.id);
    if (remaining.length === 0) {
      const fresh = createDirectorSession();
      setChatSessions([fresh]);
      setActiveSessionId(fresh.id);
    } else {
      setChatSessions(remaining);
      setActiveSessionId(remaining[0].id);
    }
    soundFX.playClick();
  };

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const latest = latestProjectRef.current;
    if (!latest || !dirtyProjectRef.current) return;
    dirtyProjectRef.current = false;
    try {
      await saveProject(latest);
      const list = await listProjects();
      setProjectList(list);
    } catch (e) {
      dirtyProjectRef.current = true;
      console.warn('[ForgeCraft 3D] Save failed:', e);
    }
  }, []);

  useEffect(() => {
    const onBeforeUnload = () => {
      const latest = latestProjectRef.current;
      if (!latest || !dirtyProjectRef.current) return;
      dirtyProjectRef.current = false;
      fetch(`/api/projects/${encodeURIComponent(latest.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...latest, updatedAt: Date.now(), schemaVersion: 4 }),
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // Persist project changes directly to /api/projects (single source of truth)
  const commitProject = useCallback(
    (updater: (prev: GameProjectPackage) => GameProjectPackage, options?: { reloadPlaytest?: boolean }) => {
      setProject((prev) => {
        if (!prev) return prev;
        const next: GameProjectPackage = {
          ...updater(prev),
          updatedAt: Date.now(),
          schemaVersion: 4,
        };
        latestProjectRef.current = next;
        dirtyProjectRef.current = true;
        syncProjectToEngine(next);
        if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = window.setTimeout(async () => {
          saveTimerRef.current = null;
          dirtyProjectRef.current = false;
          try {
            await saveProject(next);
            const list = await listProjects();
            setProjectList(list);
          } catch (e) {
            dirtyProjectRef.current = true;
            console.warn('[ForgeCraft 3D] Save failed:', e);
          }
        }, 400);
        return next;
      });
      if (options?.reloadPlaytest) {
        setPlaytestVersion((v) => v + 1);
      }
    },
    [],
  );

  // Switch active tab safely (stop SNES preview track when leaving audio tab)
  const handleTabChange = (next: StudioTab) => {
    soundFX.playClick();
    if (activeTab === 'audio' && next !== 'audio') {
      soundFX.stopMusic();
    }
    setActiveTab(next);
  };

  // Uji Peta Cepat: skip Title & Pilih Karakter, langsung masuk dunia di posisi
  // terakhir player (dari tombol di strip preview) — cocok untuk menguji peta.
  const handleQuickMapTest = useCallback(() => {
    if (!project) return;
    const lastPos = loadLastPlayerPos(project.worldMap.id ?? 'default');
    setScenarioReady(true);
    setQuickTestPos(lastPos ? { x: lastPos.x, z: lastPos.z, yaw: lastPos.yaw } : null);
    setPreviewStage('playing');
    setTitleStep('menu');
    setPlaytestVersion((v) => v + 1);
    setActiveTab('playtest');
    notify(
      lastPos
        ? '⚡ Uji Peta Cepat — masuk dunia di posisi terakhir player.'
        : '⚡ Uji Peta Cepat — mulai dari spawn.',
      'info',
    );
  }, [project, notify]);

  // Regenerate cepat (dipanggil dari editor peta 2D): generate ulang peta
  // dengan seed/preset/relief dari slider editor.
  const handleRegenerateFromEditor = useCallback(
    (opts: { seed: number; preset: string; relief: number }) => {
      if (!project) return;
      const sc = project.scenario;
      const ecoWorld = sc?.world;
      const fresh = generateNewPlanetMap({
        name: sc?.title?.id ?? project.name,
        ecosystem: (ecoWorld?.ecosystem ?? project.worldMap.ecosystem ?? 'earth_temperate') as PlanetEcosystemId,
        seed: opts.seed,
        terrainPreset: opts.preset as TerrainPresetId,
        waterPreset: (ecoWorld?.waterPreset as WaterPresetId | undefined) ?? 'ponds',
        weather: 'clear',
        includeStarterBase: false,
        includeStarterActors: false,
        terrainRelief: opts.relief,
      });
      fresh.id = project.worldMap.id ?? fresh.id;
      if (typeof ecoWorld?.seaLevel === 'number') fresh.seaLevel = ecoWorld.seaLevel;
      if (sc?.spawn) fresh.spawnPoint = { ...sc.spawn };
      const packForPlacements: ScenarioPack = sc ?? {
        id: project.id,
        title: { id: project.name, en: project.name },
        world: { ecosystem: fresh.ecosystem, seed: fresh.seed },
      };
      const mapped = applyPlacementsToMap(packForPlacements, fresh);
      commitProject((prev) => ({ ...prev, worldMap: mapped }), { reloadPlaytest: true });
      notify(
        `Peta diregenerasi: seed ${opts.seed} · ${opts.preset} · relief ${opts.relief.toFixed(2)}`,
        'ok',
      );
    },
    [project, commitProject, notify],
  );

  // Activate scenario preview starting at Title Screen -> Character Selection -> 3D Gameplay
  const openTitlePreview = useCallback((pkg?: GameProjectPackage | null) => {
    if (pkg) syncProjectToEngine(pkg);
    setScenarioReady(true);
    setPreviewStage('title');
    setTitleStep('menu');
    setSelectedCharacter(null);
    setPlaytestVersion((v) => v + 1);
    setActiveTab('playtest');
  }, []);

  // Explicit Save Project CTA
  const handleSaveNow = async () => {
    if (!project) return;
    soundFX.playCraft();
    try {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const target = latestProjectRef.current ?? project;
      dirtyProjectRef.current = false;
      await saveProject({ ...target, updatedAt: Date.now() });
      setProjectList(await listProjects());
      notify(`Proyek "${target.name}" tersimpan di server.`, 'ok');
    } catch {
      notify('Gagal menyimpan proyek ke server.', 'err');
    }
  };

  // Start new project from preset
  const handleCreateFromPreset = async (presetId: string, customName?: string) => {
    const pkg = createProjectFromPreset(presetId, customName);
    await saveProject(pkg);
    syncProjectToEngine(pkg);
    latestProjectRef.current = pkg;
    dirtyProjectRef.current = false;
    setProject(pkg);
    setStudioView('studio');
    setMapCenter(pkg.worldMap.spawnPoint ?? { x: 0, z: 0 });
    setProjectList(await listProjects());
    openTitlePreview(pkg);
    notify(`Proyek "${pkg.name}" siap — Title Screen dibuka di Preview.`, 'ok');
  };

  // New project from the hub: empty asset library, AI Director prepares everything
  const handleCreateBlankProject = async (name: string) => {
    const pkg = createBlankProject(name);
    await saveProject(pkg);
    syncProjectToEngine(pkg);
    latestProjectRef.current = pkg;
    dirtyProjectRef.current = false;
    setProject(pkg);
    setStudioView('studio');
    setActiveTab('playtest');
    setDirectorOpen(true);
    setScenarioReady(false);
    setPreviewStage('title');
    setTitleStep('menu');
    setMapCenter(pkg.worldMap.spawnPoint ?? { x: 0, z: 0 });
    setProjectList(await listProjects());
    notify(`Proyek "${pkg.name}" dibuat kosong — minta AI Director menyiapkan aset & skenario.`, 'ok');
  };

  // Peta lama (versi < CURRENT_MAP_VERSION) tidak dipertahankan — langsung
  // digenerate ulang dari skenario agar sesuai sistem terbaru (STEP_H, dll.).
  const regenerateMapIfStale = async (pkg: GameProjectPackage): Promise<GameProjectPackage> => {
    if ((pkg.worldMap?.version ?? 0) >= CURRENT_MAP_VERSION) return pkg;
    const sc = pkg.scenario ?? null;
    const w = sc?.world ?? {
      ecosystem: pkg.worldMap.ecosystem ?? 'mars',
      seed: pkg.worldMap.seed ?? 1337,
      terrainPreset: pkg.worldMap.terrainPreset ?? 'balanced',
      waterPreset: pkg.worldMap.waterBodies?.length ? 'river_lake' : 'ponds',
      includeDefaultColony: pkg.worldMap.includeDefaultColony,
    };
    const fresh = generateNewPlanetMap({
      name: sc?.title?.id ?? pkg.name,
      ecosystem: w.ecosystem as PlanetEcosystemId,
      seed: w.seed ?? pkg.worldMap.seed ?? 1337,
      terrainPreset: (w.terrainPreset as TerrainPresetId) ?? 'balanced',
      waterPreset: (w.waterPreset as WaterPresetId) ?? 'ponds',
      weather: 'clear',
      includeStarterBase: w.includeDefaultColony ?? false,
      includeStarterActors: false,
    });
    fresh.id = pkg.worldMap.id ?? fresh.id;
    if (typeof w.seaLevel === 'number') fresh.seaLevel = w.seaLevel;
    if (sc?.spawn) fresh.spawnPoint = { ...sc.spawn };
    const packForPlacements: ScenarioPack = sc ?? {
      id: pkg.id,
      title: { id: pkg.name, en: pkg.name },
      world: { ecosystem: w.ecosystem as PlanetEcosystemId, seed: w.seed },
    };
    const mapped = applyPlacementsToMap(packForPlacements, fresh);
    console.info(`[Project] Peta versi lama → regenerasi ulang (${mapped.version}).`);
    return { ...pkg, worldMap: mapped };
  };

  const isCurrentMap = (pkg: GameProjectPackage): boolean =>
    (pkg.worldMap?.version ?? 0) >= CURRENT_MAP_VERSION;

  // Load saved project from server
  const handleLoadProject = async (id: string) => {
    await flushPendingSave();
    const pick = await loadProject(id);
    if (!pick) {
      notify('Gagal memuat proyek dari server.', 'err');
      return;
    }
    const finalPkg = isCurrentMap(pick) ? pick : await regenerateMapIfStale(pick);
    if (finalPkg !== pick) {
      await saveProject(finalPkg).catch(() => {});
    }
    syncProjectToEngine(finalPkg);
    latestProjectRef.current = finalPkg;
    dirtyProjectRef.current = false;
    setProject(finalPkg);
    setStudioView('studio');
    setMapCenter(finalPkg.worldMap.spawnPoint ?? { x: 0, z: 0 });
    if (projectHasPlayableContent(finalPkg)) {
      openTitlePreview(finalPkg);
      notify(`Proyek "${finalPkg.name}" dimuat ke Title Screen.`, 'ok');
    } else {
      setScenarioReady(false);
      setActiveTab('playtest');
      notify(`Proyek "${finalPkg.name}" dimuat — minta AI Director menyiapkan aset & skenario.`, 'info');
    }
  };

  // Apply reusable Theme Asset Pack (All / 3D Assets / 2D Map / Audio) to active campaign
  const handleApplyThemePack = (pack: ThemeAssetPack, scope: ThemeApplyScope = 'all') => {
    if (!project) return;
    soundFX.playCraft();
    const updated = applyThemePackToProject(project, pack, scope);
    commitProject(() => updated, { reloadPlaytest: true });
    if (scope === 'all' || scope === 'map2d') {
      setMapCenter(updated.worldMap.spawnPoint ?? { x: 0, z: 0 });
    }
    setScenarioReady(true);
    setPreviewStage('title');
    setTitleStep('menu');
    setSelectedCharacter(null);
    setActiveThemePackId(pack.id);
    const scopeLabel =
      scope === 'all'
        ? pack.worldMap
          ? 'Seluruh paket (Peta 2D + Aset 3D + Audio + Skenario)'
          : 'Seluruh paket (Aset 3D + Audio + Skenario)'
        : scope === 'assets3d'
        ? 'Aset 3D V4 & Rekrutmen'
        : scope === 'map2d'
        ? 'Template Peta 2D'
        : scope === 'scenario'
        ? 'Skenario & Misi'
        : 'Bank Musik & SFX';
    notify(`Tema "${pack.name}" diterapkan (${scopeLabel}).`, 'ok');
  };

  // Save current project's 3D V4 assets, audio, and optional 2D map as reusable Theme Pack
  const handleSaveCurrentAsTheme = (): string | void => {
    if (!project) return;
    const name = saveThemeName.trim() || `${project.name} Theme`;
    const sub = saveThemeSubtitle.trim() || project.themeProfile.tagline || `Tema reusable dari ${project.name}`;
    const combatId: CombatThemeId =
      project.themeProfile.combatThemeId ?? inferCombatThemeId(project.genreId, name);
    const created = createThemePackFromProject(project, name, sub, combatId, {
      includeMap: saveThemeIncludeMap,
    });
    setThemePacks(listThemeAssetPacks());
    setActiveThemePackId(created.id);
    setSaveThemeName('');
    setSaveThemeSubtitle('');
    soundFX.playCraft();
    notify(
      `Theme Pack "${name}" disimpan ke Database Tema (${saveThemeIncludeMap ? 'dengan peta 2D' : 'khusus Aset 3D & Audio'})!`,
      'ok',
    );
    return created.id;
  };

  // Generate complete new reusable Theme Asset Pack via AI (e.g., "Vietnam 1968")
  const handleGenerateAiThemePack = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!aiThemeName.trim() && !aiThemePrompt.trim() && aiThemeImages.length === 0) || aiThemeBusy) return;
    setAiThemeBusy(true);
    soundFX.playClick();
    try {
      const currentAi = loadAiSettings();
      const resp = await fetch('/api/themes/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          themeName: aiThemeName.trim(),
          prompt: aiThemePrompt.trim(),
          includeMap: aiThemeIncludeMap,
          model: currentAi.model,
          provider: currentAi.provider,
          openaiModel: currentAi.openaiModel,
          ai: currentAi,
          images: aiThemeImages.map(({ mimeType, data }) => ({ mimeType, data })),
        }),
      });
      const data = (await resp.json()) as {
        theme?: {
          name: string;
          subtitle: string;
          accentHex: string;
          combatThemeId: CombatThemeId;
          defaultHeroName: string;
          mapConfig?: { ecosystem?: PlanetEcosystemId; weather?: WorldMapData['weather']; seed?: number } | null;
          recruitHub?: RecruitHubConfig | null;
          assetsV4: AssetV4Blueprint[];
          bgmExplore: SnesMusicTrack | null;
          weaponSfx: SnesSfxRecipe | null;
        };
        error?: string;
      };
      if (!resp.ok || !data.theme) {
        throw new Error(data.error || 'Gagal membuat Theme Asset Pack dengan AI.');
      }
      const t = data.theme;
      let freshMap: WorldMapData | undefined = undefined;
      if (aiThemeIncludeMap) {
        const eco: PlanetEcosystemId = t.mapConfig?.ecosystem || 'earth_temperate';
        freshMap = generateNewPlanetMap({
          name: t.name,
          ecosystem: eco,
          weather: t.mapConfig?.weather || 'clear',
          seed: typeof t.mapConfig?.seed === 'number' ? t.mapConfig.seed : Math.floor(Math.random() * 9000 + 1000),
          terrainPreset: eco === 'earth_archipelago' ? 'archipelago' : 'balanced',
          waterPreset: eco === 'earth_archipelago' ? 'ocean_islands' : 'river_lake',
          includeStarterBase: false,
          includeStarterActors: false,
        });
      }
      const baseBank = buildDefaultAudioBank(t.combatThemeId === 'cyberpunk' ? 'cyberpunk' : t.combatThemeId === 'scifi' ? 'scifi' : 'fantasy');
      const nextAudioBank: ProjectAudioBank = {
        tracks: {
          ...baseBank.tracks,
          ...(t.bgmExplore ? { explore: t.bgmExplore } : {}),
        },
        sfx: {
          ...baseBank.sfx,
          ...(t.weaponSfx ? { [t.weaponSfx.id]: t.weaponSfx } : {}),
        },
      };
      const heroAsset = t.assetsV4.find((a) => a.category === 'character') ?? t.assetsV4[0];
      const slug =
        t.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
          .slice(0, 28) || 'ai_theme';
      const newPack = saveThemeAssetPack({
        id: `ai_${slug}_${Date.now().toString(36).slice(-4)}`,
        name: t.name,
        subtitle: t.subtitle || 'Paket Tema buatan AI',
        accentHex: t.accentHex || '#f59e0b',
        combatThemeId: t.combatThemeId || inferCombatThemeId(t.name, aiThemePrompt),
        builtIn: false,
        updatedAt: Date.now(),
        defaultHeroName: t.defaultHeroName || 'Protagonist',
        defaultHeroAssetId: heroAsset?.id ?? project?.themeProfile.defaultHeroAssetId ?? '',
        recruitHub: t.recruitHub ?? {
          shortLabelId: 'Markas / Bar',
          shortLabelEn: 'Base / Bar',
          venueNameId: `Markas Rekrutmen ${t.name}`,
          venueNameEn: `${t.name} Recruitment Hub`,
          keeperNameId: 'Komandan',
          keeperNameEn: 'Commander',
          greetingId: 'Pilih rekan baru untuk memperkuat regumu.',
          greetingEn: 'Pick allies to reinforce your squad.',
          currencyLabel: 'Gold',
          candidates: [],
        },
        ...(freshMap ? { worldMap: freshMap } : {}),
        assetsV4: t.assetsV4,
        audioBank: nextAudioBank,
      });
      setThemePacks(listThemeAssetPacks());
      setAiThemeName('');
      setAiThemePrompt('');
      setAiThemeImages([]);
      soundFX.playCraft();
      notify(
        `Theme AI "${newPack.name}" (${newPack.assetsV4.length} aset 3D${freshMap ? ' + peta 2D' : ''} + audio) masuk Database Tema!`,
        'ok',
      );
      return newPack.id;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat tema AI.', 'err');
    } finally {
      setAiThemeBusy(false);
    }
  };

  // Single-item import handlers from ThemeAssetExplorer into the active campaign
  const handleImportSingleAssetFromTheme = (asset: AssetV4Blueprint) => {
    commitProject(
      (prev) => {
        const exists = prev.assetsV4.some((a) => a.id === asset.id);
        const cloned = JSON.parse(JSON.stringify(asset)) as AssetV4Blueprint;
        return {
          ...prev,
          assetsV4: exists
            ? prev.assetsV4.map((a) => (a.id === cloned.id ? cloned : a))
            : [...prev.assetsV4, cloned],
        };
      },
      { reloadPlaytest: false },
    );
    soundFX.playCraft();
    notify(`Aset 3D "${asset.name}" diimpor ke proyek aktif.`, 'ok');
  };

  const handleImportSingleBgmFromTheme = (slot: string, track: SnesMusicTrack) => {
    commitProject(
      (prev) => ({
        ...prev,
        audioBank: {
          ...prev.audioBank,
          tracks: {
            ...prev.audioBank.tracks,
            [slot]: JSON.parse(JSON.stringify(track)),
          },
        },
      }),
      { reloadPlaytest: false },
    );
    soundFX.playCraft();
    notify(`Musik BGM "${track.name}" (${slot}) diimpor ke proyek aktif.`, 'ok');
  };

  const handleImportSingleSfxFromTheme = (key: string, recipe: SnesSfxRecipe) => {
    commitProject(
      (prev) => ({
        ...prev,
        audioBank: {
          ...prev.audioBank,
          sfx: {
            ...prev.audioBank.sfx,
            [key]: JSON.parse(JSON.stringify(recipe)),
          },
        },
      }),
      { reloadPlaytest: false },
    );
    soundFX.playCraft();
    notify(`SFX "${recipe.name}" diimpor ke proyek aktif.`, 'ok');
  };

  const handleDuplicateProject = async (id: string) => {
    const copy = await duplicateProject(id);
    if (copy) {
      setProjectList(await listProjects());
      notify(`Duplikat "${copy.name}" tersimpan di server.`, 'ok');
    }
  };

  const handleDeleteProject = async (id: string) => {
    await deleteProject(id);
    const updated = await listProjects();
    setProjectList(updated);
    if (project?.id === id) {
      latestProjectRef.current = null;
      dirtyProjectRef.current = false;
      setProject(null);
      setStudioView('hub');
    }
    notify('Proyek dihapus dari server.', 'info');
  };

  // Export & Import JSON
  const handleExportJson = () => {
    if (!project) return;
    soundFX.playClick();
    exportProjectToJsonFile(project);
    notify(`Ekspor "${project.name}.forge3d.json" berhasil.`, 'ok');
  };

  const importProjectFile = async (file: File) => {
    const result = await importProjectFromJsonFile(file);
    if (!result.ok) {
      notify(result.error, 'err');
      return;
    }
    const imported = isCurrentMap(result.project) ? result.project : await regenerateMapIfStale(result.project);
    if (imported !== result.project) {
      await saveProject(imported).catch(() => {});
    }
    syncProjectToEngine(imported);
    latestProjectRef.current = imported;
    dirtyProjectRef.current = false;
    setProject(imported);
    setStudioView('studio');
    setMapCenter(imported.worldMap.spawnPoint ?? { x: 0, z: 0 });
    setProjectList(await listProjects());
    openTitlePreview(imported);
    notify(`Impor proyek "${imported.name}" berhasil & tersimpan di server.`, 'ok');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) await importProjectFile(file);
  };

  // Asset Studio V4 callbacks
  const handleSaveV4Asset = useCallback(
    (bp: AssetV4Blueprint) => {
      commitProject((prev) => {
        const exists = prev.assetsV4.some((a) => a.id === bp.id);
        const assetsV4 = exists
          ? prev.assetsV4.map((a) => (a.id === bp.id ? bp : a))
          : [bp, ...prev.assetsV4];
        return { ...prev, assetsV4 };
      });
      notify(`Aset V4 "${bp.name}" tersimpan ke proyek.`, 'ok');
    },
    [commitProject, notify],
  );

  const handleDeleteV4Asset = useCallback(
    (id: string) => {
      commitProject((prev) => ({
        ...prev,
        assetsV4: prev.assetsV4.filter((a) => a.id !== id),
      }));
      notify('Aset V4 dihapus dari proyek.', 'info');
    },
    [commitProject, notify],
  );

  const handleSetHeroAsset = useCallback(
    (id: string) => {
      commitProject(
        (prev) => ({
          ...prev,
          themeProfile: { ...prev.themeProfile, defaultHeroAssetId: id },
        }),
        { reloadPlaytest: true },
      );
      notify('Aset V4 dipasang sebagai karakter utama Playtest 3D.', 'ok');
    },
    [commitProject, notify],
  );

  const handlePlaceAssetOnMap = useCallback(
    (bp: AssetV4Blueprint) => {
      commitProject(
        (prev) => {
          const spawn = prev.worldMap.spawnPoint ?? { x: 0, z: 0 };
          const existing = prev.worldMap.placedObjects ?? [];
          const idx = existing.length;
          const angle = (idx * 1.15) % (Math.PI * 2);
          const dist = 5 + (idx % 5) * 2.4;
          const x = Math.round((spawn.x + Math.cos(angle) * dist) * 10) / 10;
          const z = Math.round((spawn.z + Math.sin(angle) * dist) * 10) / 10;
          return {
            ...prev,
            worldMap: {
              ...prev.worldMap,
              placedObjects: [
                ...existing,
                {
                  id: `v4_placed_${Date.now().toString(36)}_${idx}`,
                  objectId: bp.id,
                  x,
                  z,
                  rotY: 0,
                  scale: 1,
                },
              ],
            },
          };
        },
        { reloadPlaytest: true },
      );
      notify(`"${bp.name}" ditempatkan dekat titik spawn peta 3D.`, 'ok');
    },
    [commitProject, notify],
  );

  // Audio Studio SNES callback
  const handleUpdateAudioBank = useCallback(
    (audioBank: ProjectAudioBank) => {
      commitProject((prev) => ({ ...prev, audioBank }));
    },
    [commitProject],
  );

  // Theme Asset Database is the single centralized hub for 3D V4 assets AND music/SFX.
  // The Assets & Audio top tabs route into it via sub-views bound to the loaded theme pack.
  // Editor tabs (3D V4 / Audio Studio) are bound to a theme pack chosen from the database.
  const [editTarget, setEditTarget] = useState<{
    packId: string;
    kind: '3d' | 'audio';
    assetId?: string;
  } | null>(null);

  // Database = murni aset game ini (1 game, 1 database — tanpa daftar tema).
  const gamePack = useMemo<ThemeAssetPack | null>(() => {
    if (!project) return null;
    return {
      id: 'game_current',
      name: project.name,
      subtitle: project.themeProfile.tagline,
      accentHex: project.themeProfile.accentHex || '#f59e0b',
      combatThemeId: project.themeProfile.combatThemeId ?? 'fantasy',
      builtIn: false,
      updatedAt: Date.now(),
      defaultHeroName: project.themeProfile.defaultHeroName,
      defaultHeroAssetId: project.themeProfile.defaultHeroAssetId,
      recruitHub:
        project.themeProfile.recruitHub ??
        project.scenario?.recruitHub ??
        {
          shortLabelId: 'Tavern',
          shortLabelEn: 'Tavern',
          venueNameId: 'Tavern',
          venueNameEn: 'Tavern',
          keeperNameId: 'Bartender',
          keeperNameEn: 'Bartender',
          greetingId: 'Siap merekrut rekan?',
          greetingEn: 'Ready to recruit allies?',
          currencyLabel: 'Gold',
          candidates: [],
        },
      worldMap: project.worldMap,
      assetsV4: project.assetsV4,
      audioBank: project.audioBank,
      scenario: project.scenario,
    };
  }, [project]);

  const handleCommitGamePack = (next: ThemeAssetPack) => {
    if (!project) return;
    commitProject(
      (prev) => ({
        ...prev,
        assetsV4: next.assetsV4,
        audioBank: next.audioBank,
        worldMap: next.worldMap ?? prev.worldMap,
        scenario: next.scenario ?? prev.scenario,
        themeProfile: {
          ...prev.themeProfile,
          defaultHeroAssetId: next.defaultHeroAssetId,
          defaultHeroName: next.defaultHeroName,
          recruitHub: next.recruitHub,
        },
      }),
      { reloadPlaytest: false },
    );
  };

  const editPack = useMemo(
    () =>
      editTarget
        ? themePacks.find((p) => p.id === editTarget.packId) ?? themePacks[0] ?? null
        : themePacks[0] ?? null,
    [editTarget, themePacks],
  );

  const persistEditPack = (next: ThemeAssetPack) => {
    saveThemeAssetPack(next);
    setThemePacks(listThemeAssetPacks());
  };

  const keepEditTargetOnPack = (packId: string) => {
    setEditTarget((prev) => (prev ? { ...prev, packId } : prev));
  };

  const handleEditSaveAsset = (bp: AssetV4Blueprint) => {
    if (!editPack) return;
    const { pack: next, forked } = upsertAssetInThemePack(editPack, bp);
    persistEditPack(next);
    keepEditTargetOnPack(next.id);
    notify(
      forked
        ? `Aset "${bp.name}" tersimpan di salinan kustom "${next.name}".`
        : `Aset "${bp.name}" tersimpan ke tema "${next.name}".`,
      'ok',
    );
  };

  const handleEditDeleteAsset = (id: string) => {
    if (!editPack) return;
    const next = removeAssetFromThemePack(editPack.id, id);
    if (next) {
      persistEditPack(next);
      keepEditTargetOnPack(next.id);
      notify('Aset 3D dihapus dari tema.', 'info');
    }
  };

  const handleEditSetHero = (id: string) => {
    if (!editPack) return;
    const asset = editPack.assetsV4.find((a) => a.id === id);
    const target = editPack.builtIn
      ? duplicateThemePackAsEditable(editPack)
      : (JSON.parse(JSON.stringify(editPack)) as ThemeAssetPack);
    target.defaultHeroAssetId = id;
    if (asset) target.defaultHeroName = asset.name;
    target.updatedAt = Date.now();
    const saved = saveThemeAssetPack(target);
    persistEditPack(saved);
    keepEditTargetOnPack(saved.id);
    notify(`"${asset?.name ?? id}" ditetapkan sebagai karakter utama tema.`, 'ok');
  };

  const handleEditPlaceOnMap = (bp: AssetV4Blueprint) => {
    if (!editPack) return;
    if (!editPack.worldMap) {
      notify('Tema ini belum punya Peta 2D — terapkan tema berpeta dulu.', 'err');
      return;
    }
    const target = editPack.builtIn
      ? duplicateThemePackAsEditable(editPack)
      : (JSON.parse(JSON.stringify(editPack)) as ThemeAssetPack);
    if (!target.worldMap) return;
    const base = target.worldMap;
    const spawn = base.spawnPoint ?? { x: 0, z: 0 };
    const existing = base.placedObjects ?? [];
    const idx = existing.length;
    const angle = (idx * 1.15) % (Math.PI * 2);
    const dist = 5 + (idx % 5) * 2.4;
    target.worldMap = {
      ...base,
      version: base.version ?? 1,
      placedObjects: [
        ...existing,
        {
          id: `v4_placed_${Date.now().toString(36)}_${idx}`,
          objectId: bp.id,
          x: Math.round((spawn.x + Math.cos(angle) * dist) * 10) / 10,
          z: Math.round((spawn.z + Math.sin(angle) * dist) * 10) / 10,
          rotY: 0,
          scale: 1,
        },
      ],
    };
    target.updatedAt = Date.now();
    const saved = saveThemeAssetPack(target);
    persistEditPack(saved);
    keepEditTargetOnPack(saved.id);
    notify(`"${bp.name}" ditempatkan dekat titik spawn peta tema.`, 'ok');
  };

  const handleEditUpdateAudioBank = (audioBank: ProjectAudioBank) => {
    if (!editPack) return;
    const target = editPack.builtIn
      ? duplicateThemePackAsEditable(editPack)
      : (JSON.parse(JSON.stringify(editPack)) as ThemeAssetPack);
    target.audioBank = audioBank;
    target.updatedAt = Date.now();
    const saved = saveThemeAssetPack(target);
    persistEditPack(saved);
    keepEditTargetOnPack(saved.id);
    notify('Bank audio tema diperbarui.', 'ok');
  };

  const renderThemeExplorer = () => {
    if (!project) return null;
    return (
      <ThemeAssetExplorer
        packs={gamePack ? [gamePack] : themePacks}
        activeProjectName={project.name}
        activeProjectAssetCount={project.assetsV4.length}
      aiThemeName={aiThemeName}
      aiThemePrompt={aiThemePrompt}
      aiThemeIncludeMap={aiThemeIncludeMap}
      aiThemeImages={aiThemeImages}
      aiThemeBusy={aiThemeBusy}
      saveThemeName={saveThemeName}
      saveThemeSubtitle={saveThemeSubtitle}
      saveThemeIncludeMap={saveThemeIncludeMap}
      onChangeAiThemeName={setAiThemeName}
      onChangeAiThemePrompt={setAiThemePrompt}
      onChangeAiThemeIncludeMap={setAiThemeIncludeMap}
      onChangeAiThemeImages={setAiThemeImages}
      onChangeSaveThemeName={setSaveThemeName}
      onChangeSaveThemeSubtitle={setSaveThemeSubtitle}
      onChangeSaveThemeIncludeMap={setSaveThemeIncludeMap}
      onGenerateAiTheme={handleGenerateAiThemePack}
      onSaveCurrentAsTheme={handleSaveCurrentAsTheme}
      onPacksChanged={() => setThemePacks(listThemeAssetPacks())}
      onApplyPack={handleApplyThemePack}
      onImportSingleAsset3D={handleImportSingleAssetFromTheme}
      onImportSingleBgm={handleImportSingleBgmFromTheme}
      onImportSingleSfx={handleImportSingleSfxFromTheme}
        onNotify={notify}
        onRequestEdit={(target) => {
          setEditTarget(target);
          setActiveTab(target.kind === '3d' ? 'assets' : 'audio');
        }}
        focusPackId={editTarget?.packId}
        activePackId={activeThemePackId ?? undefined}
        onCommitPack={handleCommitGamePack}
      />
    );
  };

  // Map 2D callback — mutates project.worldMap directly as single spatial source of truth
  const handleChangeWorldMap = useCallback(
    (updater: (prev: WorldMapData) => WorldMapData) => {
      commitProject((prev) => ({
        ...prev,
        worldMap: updater(prev.worldMap),
      }));
    },
    [commitProject],
  );

  const handleResetMap = useCallback(() => {
    if (!project) return;
    const fresh = createProjectFromPreset(project.genreId, project.name);
    commitProject((prev) => ({ ...prev, worldMap: fresh.worldMap }), { reloadPlaytest: true });
    notify('Peta direset ke tata letak awal preset.', 'info');
  }, [commitProject, notify, project]);

  const handleImportMapJson = useCallback(
    (jsonText: string): boolean => {
      try {
        const parsed = normalizeWorldMapData(JSON.parse(jsonText));
        commitProject((prev) => ({ ...prev, worldMap: parsed }), { reloadPlaytest: true });
        notify('Peta 2D berhasil diimpor.', 'ok');
        return true;
      } catch {
        notify('Format JSON peta tidak valid.', 'err');
        return false;
      }
    },
    [commitProject, notify],
  );

  // AI Director Chat handler — agen yang memeriksa inventaris, mengeksekusi aksi
  // engine (aset 3D / musik / SFX), menerapkan skenario, lalu meminta uji pemain.
  // --- AI Director awareness of manual edits (bridge user <-> engine) ---
  type DbSnapshot = {
    assetIds: string[];
    scenarioId: string;
    counts: string;
    mapCounts: string;
    tracks: number;
    sfx: number;
  };
  const dbSnapshot = (p: GameProjectPackage): DbSnapshot => ({
    assetIds: p.assetsV4.map((a) => a.id),
    scenarioId: p.scenario?.id ?? '',
    counts: `${p.scenario?.zones?.length ?? 0}|${p.scenario?.npcs?.length ?? 0}|${p.scenario?.missions?.length ?? 0}|${p.scenario?.dialogues?.length ?? 0}|${p.scenario?.placements?.length ?? 0}`,
    mapCounts: `${p.worldMap?.placedObjects?.length ?? 0}|${p.worldMap?.livingActors?.length ?? 0}|${p.worldMap?.roads?.length ?? 0}`,
    tracks: Object.keys(p.audioBank.tracks ?? {}).length,
    sfx: Object.keys(p.audioBank.sfx ?? {}).length,
  });
  const describeDbDiff = (prev: DbSnapshot, cur: DbSnapshot): string => {
    const lines: string[] = [];
    const added = cur.assetIds.filter((id) => !prev.assetIds.includes(id));
    const removed = prev.assetIds.filter((id) => !cur.assetIds.includes(id));
    if (added.length) lines.push(`Aset BARU: ${added.join(', ')}`);
    if (removed.length) lines.push(`Aset DIHAPUS: ${removed.join(', ')}`);
    if (prev.scenarioId !== cur.scenarioId) lines.push('Skenario diganti dengan yang baru.');
    else if (prev.counts !== cur.counts)
      lines.push('Skenario diubah manual (jumlah zona/NPC/misi/dialog/placements berubah).');
    if (prev.mapCounts !== cur.mapCounts)
      lines.push('Peta 2D diubah manual (jumlah objek terpasang / aktor hidup / jalan berubah).');
    if (prev.tracks !== cur.tracks) lines.push(`Jumlah lagu berubah (${prev.tracks} → ${cur.tracks}).`);
    if (prev.sfx !== cur.sfx) lines.push(`Jumlah SFX berubah (${prev.sfx} → ${cur.sfx}).`);
    return lines.join('\n');
  };
  const lastDbSnapshotRef = useRef<DbSnapshot | null>(null);

  // Server-side persistence (cross-PC): save/load full game project.
  const handleSendDirector = async (promptOverride?: string) => {
    if (!project || chatBusy) return;
    const text = (promptOverride ?? chatInput).trim();
    const attachedImages = promptOverride ? [] : directorImages;
    if (!text && attachedImages.length === 0) return;
    setChatInput('');
    if (!promptOverride && attachedImages.length > 0) {
      setDirectorImages([]);
    }
    const displayText =
      text || '(Gambar referensi terlampir — analisis gaya visual, dunia & aset game dari gambar ini)';

    const session = activeSession ?? createDirectorSession();
    const sessionId = session.id;
    if (!activeSession) {
      setChatSessions([session]);
      setActiveSessionId(session.id);
    }

    const userMsg: DirectorChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: displayText,
      images: attachedImages.length > 0 ? attachedImages : undefined,
    };
    setChatSessions((prev) =>
      prev.some((s) => s.id === sessionId)
        ? prev.map((s) =>
            s.id === sessionId
              ? {
                  ...s,
                  title: s.messages.filter((m) => m.role === 'user').length === 0 ? sessionTitleFrom(displayText) : s.title,
                  messages: [...s.messages, userMsg],
                  updatedAt: Date.now(),
                }
              : s,
          )
        : [...prev, { ...session, messages: [...session.messages, userMsg] }],
    );
    setChatBusy(true);

    const progressId = `p_${Date.now()}`;
    const appendProgress = (message: string) => {
      setChatSessions((prev) =>
        prev.map((s) => {
          if (s.id !== sessionId) return s;
          const exists = s.messages.some((m) => m.id === progressId);
          return {
            ...s,
            updatedAt: Date.now(),
            messages: exists
              ? s.messages.map((m) => (m.id === progressId ? { ...m, text: message } : m))
              : [...s.messages, { id: progressId, role: 'assistant', kind: 'progress', text: message }],
          };
        }),
      );
    };
    const removeProgress = () => {
      setChatSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId ? { ...s, messages: s.messages.filter((m) => m.id !== progressId) } : s,
        ),
      );
    };

    try {
      const inventory = buildProjectInventory(project);
      const changedNote = lastDbSnapshotRef.current
        ? describeDbDiff(lastDbSnapshotRef.current, dbSnapshot(project))
        : '';
      const contextPrefix = `[KONTEKS PROYEK AKTIF ForgeCraft 3D]\n${inventory}\n\n${
        changedNote ? `[PERUBAHAN MANUAL SEJAK TERAKHIR]\n${changedNote}\n\n` : ''
      }Instruksi: pakai hanya ID aset di inventaris atau ID yang kamu buat pada giliran ini. Jangan memakai aset bawaan/tema global.${attachedImages.length > 0 ? '\nGambar referensi: analisis gaya visual, karakter, lingkungan, dan tema dari gambar.' : ''}`;

      const payloadMessages = [
        ...session.messages
          .filter((m) => m.kind !== 'progress' && m.kind !== 'system')
          .slice(-8)
          .map((m) => ({
            role: m.role,
            content: m.text,
            images: m.images?.filter((img) => img.dataUrl).map(({ mimeType, dataUrl }) => ({ mimeType, data: dataUrl })),
          })),
        {
          role: 'user',
          content: `${contextPrefix}\n\nPermintaan Pengguna: ${displayText}`,
          images: attachedImages.map(({ mimeType, data }) => ({ mimeType, data })),
        },
      ];

      const res = await fetch('/api/studio/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: payloadMessages,
          inventory,
          scenarioHint: JSON.stringify(project.scenario).slice(0, 8000),
          currentScenario: project.scenario,
          ai: loadAiSettings(),
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || data.error) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const reply = data.reply || 'Selesai memproses permintaan.';
      const actions = parseDirectorActions(reply);
      const candidate: ScenarioPack | null = extractScenarioJson(reply);
      const cleanReply = stripJsonBlocks(reply);

      let actionSummary = '';
      let applied = false;

      if (actions.length > 0) {
        appendProgress(`Menyiapkan ${actions.length} aksi engine...`);
        const result = await executeDirectorActions(actions, {
          ai: loadAiSettings(),
          genreContext: `${project.name} — ${project.themeProfile.genreLabel} (${project.genreId})`,
          existingAssetIds: project.assetsV4.map((a) => a.id),
          onProgress: (message) => appendProgress(message),
          handlers: {
            upsertAsset: (bp) =>
              commitProject((prev) => ({
                ...prev,
                assetsV4: [bp, ...prev.assetsV4.filter((a) => a.id !== bp.id)],
              })),
            setMusic: (slot, track) =>
              commitProject((prev) => ({
                ...prev,
                audioBank: {
                  ...prev.audioBank,
                  tracks: { ...prev.audioBank.tracks, [slot]: track },
                },
              })),
            upsertSfx: (key, recipe) =>
              commitProject((prev) => ({
                ...prev,
                audioBank: {
                  ...prev.audioBank,
                  sfx: { ...prev.audioBank.sfx, [key]: recipe },
                },
              })),
            setHero: (assetId) =>
              commitProject((prev) => ({
                ...prev,
                themeProfile: {
                  ...prev.themeProfile,
                  defaultHeroAssetId: assetId,
                  defaultHeroName:
                    prev.assetsV4.find((a) => a.id === assetId)?.name ?? prev.themeProfile.defaultHeroName,
                },
              })),
            removeAsset: (assetId) =>
              commitProject((prev) => ({
                ...prev,
                assetsV4: prev.assetsV4.filter((a) => a.id !== assetId),
              })),
          },
        });
        removeProgress();

        // regenerate_map: reset & generate ulang peta 2D dari nol (bukan konversi).
        let regenNote = '';
        const regenAction = actions.find(
          (a): a is import('../engine/directorActions').RegenerateMapAction =>
            a.action === 'regenerate_map',
        );
        if (regenAction) {
          appendProgress('Regenerasi peta 2D...');
          const fresh = generateNewPlanetMap({
            name: project.scenario?.title?.id || project.name,
            ecosystem:
              (regenAction.ecosystem as typeof project.worldMap.ecosystem | undefined) ??
              project.worldMap.ecosystem ??
              'mars',
            seed: regenAction.seed ?? Math.floor(Math.random() * 100000),
            terrainPreset: (regenAction.terrainPreset as never) ?? 'balanced',
            waterPreset: (regenAction.waterPreset as never) ?? 'river_lake',
            weather: 'clear',
            includeStarterBase: false,
            includeStarterActors: false,
          });
          commitProject(
            (prev) => {
              let mapped = fresh;
              if (prev.scenario) mapped = applyPlacementsToMap(prev.scenario, mapped);
              return { ...prev, worldMap: mapped };
            },
            { reloadPlaytest: true },
          );
          regenNote = 'Peta 2D digenerate ulang dari nol (terrain, jalan, air baru).';
          removeProgress();
        }

        // Aksi peta (map_*) — mengubah worldMap LANGSUNG. Skenario bukan media
        // data peta; worldMap adalah satu-satunya sumber spasial.
        const mapActions = actions.filter(
          (a): a is
            | import('../engine/directorActions').MapAddRoadAction
            | import('../engine/directorActions').MapRemoveRoadAction
            | import('../engine/directorActions').MapPlaceGroupAction
            | import('../engine/directorActions').MapRemoveObjectAction
            | import('../engine/directorActions').MapClearAiObjectsAction
            | import('../engine/directorActions').MapUpsertLivingActorAction
            | import('../engine/directorActions').MapRemoveLivingActorAction =>
            a.action === 'map_add_road' ||
            a.action === 'map_remove_road' ||
            a.action === 'map_place_group' ||
            a.action === 'map_remove_object' ||
            a.action === 'map_clear_ai_objects' ||
            a.action === 'map_upsert_living_actor' ||
            a.action === 'map_remove_living_actor',
        );
        if (mapActions.length > 0) {
          let mapNote = '';
          commitProject((prev) => {
            let wm = prev.worldMap;
            const seed = prev.worldMap.seed ?? 1337;
            for (const act of mapActions) {
              if (act.action === 'map_add_road') {
                const def =
                  ROAD_TYPE_META[act.roadType as RoadType]?.defaultParams ?? {
                    width: 3,
                    hasPowerPoles: false,
                    poleSpacing: 10,
                    hasCatenaryWires: false,
                    hasSidePipes: false,
                    hasStreetLights: false,
                    hasGuardRails: false,
                    utilitySide: 'left',
                  };
                const id = act.id ?? `road_ai_${Date.now().toString(36)}`;
                const road: RoadPath = {
                  id,
                  name: act.name ?? id,
                  roadType: act.roadType as RoadType,
                  points: act.points.map((p) => ({ x: p.x, z: p.z })),
                  width: Math.min(5, Math.max(1, act.width ?? def.width)),
                  hasPowerPoles: act.hasPowerPoles ?? def.hasPowerPoles,
                  poleSpacing: act.poleSpacing ?? def.poleSpacing,
                  hasCatenaryWires: act.hasCatenaryWires ?? def.hasCatenaryWires,
                  hasSidePipes: act.hasSidePipes ?? def.hasSidePipes,
                  hasStreetLights: act.hasStreetLights ?? def.hasStreetLights,
                  hasGuardRails: act.hasGuardRails ?? def.hasGuardRails,
                  utilitySide: (act.utilitySide as RoadPath['utilitySide']) ?? def.utilitySide,
                };
                const roads = [...(wm.roads ?? [])];
                const idx = roads.findIndex((r) => r.id === id);
                if (idx >= 0) roads[idx] = road;
                else roads.push(road);
                wm = { ...wm, roads };
                mapNote += `\n- Jalan "${id}" ditambahkan/diperbarui.`;
              } else if (act.action === 'map_remove_road') {
                wm = {
                  ...wm,
                  roads: (wm.roads ?? []).filter((r) => r.id !== act.id),
                };
                mapNote += `\n- Jalan "${act.id}" dihapus.`;
              } else if (act.action === 'map_place_group') {
                const res = placeGroupOnMap(
                  wm,
                  {
                    objectId: act.objectId,
                    x: act.x,
                    z: act.z,
                    radius: act.radius,
                    count: act.count,
                    layout: act.layout as 'roadside' | 'scatter' | undefined,
                    rotY: act.rotY,
                    scale: act.scale,
                  },
                  seed,
                );
                wm = res.map;
                mapNote += `\n- ${res.added} objek "${act.objectId}" ditempatkan di peta.`;
              } else if (act.action === 'map_remove_object') {
                wm = { ...wm, placedObjects: (wm.placedObjects ?? []).filter((o) => o.id !== act.id) };
                mapNote += `\n- Objek "${act.id}" dihapus.`;
              } else if (act.action === 'map_clear_ai_objects') {
                wm = {
                  ...wm,
                  placedObjects: (wm.placedObjects ?? []).filter(
                    (o) => !o.id.startsWith('plc_') && !o.id.startsWith('ai_obj_'),
                  ),
                };
                mapNote += '\n- Semua objek AI dibersihkan dari peta.';
              } else if (act.action === 'map_upsert_living_actor') {
                const actors = [...(wm.livingActors ?? [])];
                const idx = act.id ? actors.findIndex((a) => a.id === act.id) : -1;
                const asset = prev.assetsV4.find((a) => a.id === act.objectId);
                const toRigKind = (rk?: AssetV4Blueprint['rigKind']): RigKind => {
                  if (!rk) return 'biped';
                  if (rk === 'floating_orb' || rk === 'vehicle_hover') return 'bird_flying';
                  if (rk === 'mech') return 'biped';
                  if (rk === 'vehicle_wheeled') return 'quadruped';
                  return rk;
                };
                const rigKind = toRigKind(asset?.rigKind);
                const validMode =
                  act.mode && ALL_LIVING_ACTOR_MODES.includes(act.mode as LivingActorMode)
                    ? (act.mode as LivingActorMode)
                    : undefined;
                if (idx >= 0) {
                  const cur = actors[idx];
                  const nx = typeof act.x === 'number' ? act.x : cur.x;
                  const nz = typeof act.z === 'number' ? act.z : cur.z;
                  const nextRole = act.rolePrompt ?? cur.rolePrompt;
                  const moved = nx !== cur.x || nz !== cur.z;
                  const nextPlan =
                    moved || !cur.plan
                      ? {
                          ...buildDefaultBehaviorPlan(nx, nz, rigKind, nextRole),
                          ...(validMode ? { mode: validMode } : {}),
                        }
                      : validMode
                        ? { ...cur.plan, mode: validMode }
                        : cur.plan;
                  actors[idx] = {
                    ...cur,
                    objectId: act.objectId,
                    name: act.name ?? cur.name,
                    x: nx,
                    z: nz,
                    rolePrompt: nextRole,
                    plan: nextPlan,
                  };
                  mapNote += `\n- Aktor hidup "${actors[idx].name}" (${actors[idx].id}) diperbarui ke model "${act.objectId}".`;
                } else {
                  const nx = typeof act.x === 'number' ? act.x : (wm.spawnPoint?.x ?? 10);
                  const nz = typeof act.z === 'number' ? act.z : (wm.spawnPoint?.z ?? 10);
                  const id = act.id || `act_ai_${Date.now().toString(36)}`;
                  const name = act.name || asset?.name || act.objectId;
                  const role = act.rolePrompt || 'patroli menjaga area';
                  const plan = buildDefaultBehaviorPlan(nx, nz, rigKind, role);
                  if (validMode) plan.mode = validMode;
                  const created: PlacedLivingActor = {
                    id,
                    objectId: act.objectId,
                    name,
                    x: nx,
                    z: nz,
                    rotY: 0,
                    rolePrompt: role,
                    plan,
                    aiGenerated: true,
                  };
                  actors.push(created);
                  mapNote += `\n- Aktor hidup "${name}" (${act.objectId}) ditempatkan di (${nx},${nz}).`;
                }
                wm = { ...wm, livingActors: actors };
              } else if (act.action === 'map_remove_living_actor') {
                const prevLen = (wm.livingActors ?? []).length;
                wm = {
                  ...wm,
                  livingActors: (wm.livingActors ?? []).filter((a) => a.id !== act.id),
                };
                if ((wm.livingActors ?? []).length < prevLen) {
                  mapNote += `\n- Aktor hidup "${act.id}" dihapus dari peta.`;
                }
              }
            }
            return { ...prev, worldMap: wm };
          }, { reloadPlaytest: true });
          if (mapNote) actionSummary += mapNote;
        }
        actionSummary =
          result.failed.length > 0
            ? `Aksi engine: ${result.succeeded}/${result.total} berhasil. Gagal — ${result.failed.join('; ')}`
            : `Aksi engine selesai: ${result.succeeded} aksi berhasil` +
              (result.createdAssetIds.length > 0 ? `, ${result.createdAssetIds.length} aset 3D baru masuk proyek.` : '.');
        if (regenNote) actionSummary += `\n${regenNote}`;
        // Tool queries (list_assets / asset_detail / world_status) — director's "eyes".
        const queryText = executeDirectorQueries(actions, project);
        if (queryText.trim()) actionSummary += `\n${queryText}`;

        // Claude-style tool-call trace: keep it visible in the conversation.
        const toolCallLines = actions.map((a) => {
          let args = '';
          if (a.action === 'generate_asset') args = `id="${a.id}" · ${a.prompt.slice(0, 80)}`;
          else if (a.action === 'generate_music') args = `slot=${a.slot} · ${a.prompt.slice(0, 80)}`;
          else if (a.action === 'generate_sfx') args = `event=${a.eventSlot} · ${a.prompt.slice(0, 80)}`;
          else if (a.action === 'set_hero') args = `assetId=${a.assetId}`;
          else if (a.action === 'remove_asset') args = `assetId=${a.assetId}`;
          else if (a.action === 'list_assets')
            args = `${a.category ? 'category=' + a.category : ''}${a.rig ? ' rig=' + a.rig : ''}${a.query ? ' query="' + a.query + '"' : ''}`;
          else if (a.action === 'asset_detail') args = `assetId=${a.assetId}`;
          else if (a.action === 'regenerate_map')
            args = `seed=${a.seed ?? 'acak'} ecosystem=${a.ecosystem ?? 'sama'}`;
          else if (a.action === 'map_upsert_living_actor')
            args = `${a.id ?? 'baru'} · model=${a.objectId}${a.name ? ` ("${a.name}")` : ''}`;
          else if (a.action === 'map_remove_living_actor') args = `id=${a.id}`;
          else if (a.action === 'map_remove_object') args = `id=${a.id}`;
          else if (a.action === 'map_place_group')
            args = `${a.objectId} @ (${a.x},${a.z}) ×${a.count ?? 1}`;
          else if (a.action === 'map_add_road') args = `${a.id ?? a.roadType} (${a.points.length}pt)`;
          else if (a.action === 'map_remove_road') args = `id=${a.id}`;
          return `🔧 ${a.action}${args ? ' — ' + args : ''}`;
        });
        const toolText = [...toolCallLines, ...(queryText.trim() ? [queryText] : [])].join('\n');
        if (toolText.trim()) {
          appendToSession(sessionId, [
            { id: `tools_${Date.now()}`, role: 'assistant', kind: 'tool', text: toolText },
          ]);
        }
      }

      if (candidate) {
        applied = true;
        commitProject(
          (prev) => {
            let nextMap = prev.worldMap;
            if (candidate.world?.ecosystem && candidate.world.ecosystem !== prev.worldMap.ecosystem) {
              nextMap = generateNewPlanetMap({
                name: candidate.title?.id || prev.name,
                ecosystem: candidate.world.ecosystem,
                seed: candidate.world.seed ?? prev.worldMap.seed ?? 1337,
                terrainPreset: candidate.world.terrainPreset ?? 'balanced',
                waterPreset: candidate.world.waterPreset ?? 'river_lake',
                weather: 'clear',
                includeStarterBase: false,
                includeStarterActors: false,
              });
              nextMap.placedObjects = prev.worldMap.placedObjects;
            }
            const nextStartingSize =
              candidate.squad?.startingSize === 1 ||
              candidate.squad?.startingSize === 2 ||
              candidate.squad?.startingSize === 3
                ? candidate.squad.startingSize
                : (prev.themeProfile.startingSquadSize ?? 1);
            const nextCombatTheme = inferCombatThemeId(
              prev.genreId,
              `${candidate.title?.id ?? ''} ${candidate.title?.en ?? ''} ${candidate.tagline?.id ?? ''} ${text}`,
            );
            const heroFromScenario = candidate.squad?.playerObjectId;
            const heroAsset = heroFromScenario
              ? prev.assetsV4.find((a) => a.id === heroFromScenario)
              : undefined;
            // Edit-in-place by default (merge by id); full replace only when explicitly requested.
            const finalScenario = candidate.replaceEngineContent
              ? candidate
              : mergeScenarioIntoBase(prev.scenario, candidate);
            // Only apply placements/roads into worldMap when the candidate actually
            // defines them (or resets engine content), leaving manual/map_* edits untouched.
            if (
              candidate.replaceEngineContent ||
              (candidate.placements?.length ?? 0) > 0 ||
              (candidate.roads?.length ?? 0) > 0
            ) {
              nextMap = applyPlacementsToMap(finalScenario, nextMap);
            }
            return {
              ...prev,
              themeProfile: {
                ...prev.themeProfile,
                combatThemeId: nextCombatTheme,
                startingSquadSize: nextStartingSize,
                recruitHub: candidate.recruitHub ?? prev.themeProfile.recruitHub,
                ...(heroAsset
                  ? {
                      defaultHeroAssetId: heroAsset.id,
                      defaultHeroName: heroAsset.name,
                    }
                  : {}),
              },
              scenario: finalScenario,
              worldMap: nextMap,
            };
          },
          { reloadPlaytest: true },
        );
        setScenarioReady(true);
        setPreviewStage('title');
        setTitleStep('menu');
        setSelectedCharacter(null);
        setActiveTab('playtest');
      }

      const parts = [cleanReply];
      if (applied) {
        parts.push(
          `Silakan uji di Preview: Title Screen → Pilih Karakter → masuk dunia, coba dialog NPC, lalu ambil misi pertama. Setelah itu beri tahu bagian mana yang ingin diubah (dunia, aset, musik, misi, dialog).`,
        );
      } else if (!cleanReply && actions.length > 0) {
        parts.push('Aset/audio sudah disiapkan. Mau saya lanjut menulis skenario lengkap dan memintamu menguji?');
      }

      appendToSession(sessionId, [
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: parts.filter(Boolean).join('\n\n') || 'Selesai.',
          appliedScenario: applied,
        },
      ]);
      if (applied) {
        notify('Skenario AI siap! Title Screen dibuka di Preview — silakan uji.', 'ok');
      } else if (actionSummary) {
        notify('Aksi engine selesai. Aset/audio masuk ke proyek.', 'ok');
      }
    } catch (err) {
      removeProgress();
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi AI Director.';
      appendToSession(sessionId, [
        { id: `e_${Date.now()}`, role: 'assistant', text: `Error: ${msg}` },
      ]);
      notify(msg, 'err');
    } finally {
      // Sync baseline so next turn can detect manual edits between conversations.
      lastDbSnapshotRef.current = dbSnapshot(project);
      setChatBusy(false);
    }
  };

  // ThemeProfile update helper
  const patchTheme = (updater: (t: ThemeProfile) => ThemeProfile, reloadPlaytest = false) => {
    commitProject(
      (prev) => ({
        ...prev,
        themeProfile: updater(prev.themeProfile),
      }),
      { reloadPlaytest },
    );
  };

  const heroOptions = useMemo(() => {
    if (!project) return [];
    const chars = project.assetsV4.filter((a) => a.category === 'character' || a.category === 'creature');
    return chars.length > 0 ? chars : project.assetsV4;
  }, [project]);

  const scenarioValidation = useMemo(
    () => (project?.scenario ? validateScenarioPack(project.scenario) : null),
    [project?.scenario],
  );

  // Keep inline Scenario JSON editor synced with active project unless user is mid-edit
  const activeScenarioSerialized = useMemo(
    () => (project?.scenario ? JSON.stringify(project.scenario, null, 2) : ''),
    [project?.scenario],
  );
  useEffect(() => {
    if (!scenarioEditorDirty && activeScenarioSerialized) {
      setScenarioEditorText(activeScenarioSerialized);
    }
  }, [activeScenarioSerialized, scenarioEditorDirty]);

  const directorPromptContextHint = useMemo(
    () => (project ? buildProjectInventory(project) : ''),
    [project],
  );

  const handleCopyDirectorSystemPrompt = useCallback(
    async (includeCurrentScenario = false) => {
      if (!project) return;
      const base = `${buildScenarioDirectorPrompt(agentGuide)}\n\n---\nINVENTARIS PROYEK AKTIF:\n${directorPromptContextHint}`;
      const payload = includeCurrentScenario
        ? `${base}\n\n---\nSKENARIO JSON SAAT INI (untuk diedit/dikembangkan, kembalikan JSON lengkap):\n\`\`\`json\n${JSON.stringify(project.scenario, null, 2)}\n\`\`\``
        : base;
      const ok = await copyTextToClipboard(payload);
      soundFX.playClick();
      if (ok) {
        notify(
          includeCurrentScenario
            ? 'System Prompt + Scenario JSON aktif tersalin! Paste ke Chat AI lain.'
            : 'System Prompt AI Director tersalin! Paste ke ChatGPT / Claude / Gemini.',
          'ok',
        );
      } else {
        setScenarioJsonModalTab('prompt');
        setScenarioJsonModalOpen(true);
      }
    },
    [directorPromptContextHint, notify, project],
  );

  const handleCopyAgentGuide = useCallback(async () => {
    const ok = await copyTextToClipboard(agentGuide);
    soundFX.playClick();
    notify(
      ok
        ? 'Panduan agen engine tersalin — berikan ke AI eksternal bersama System Prompt proyek.'
        : 'Gagal menyalin panduan agen.',
      ok ? 'ok' : 'err',
    );
  }, [notify]);

  const validateExternalScenarioJson = useCallback((parsed: unknown) => {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'JSON skenario harus berupa objek { ... }.' };
    }
    const candidate = parsed as ScenarioPack;
    const check = validateScenarioPack(candidate);
    if (!check.ok) {
      return {
        ok: false,
        error: `Skenario belum valid: ${check.errors.slice(0, 3).join('; ')}`,
      };
    }
    return {
      ok: true,
      value: candidate,
      summary: `Valid · "${candidate.title?.id || candidate.id}" (${candidate.missions?.length ?? 0} misi · ${candidate.npcs?.length ?? 0} NPC · ${candidate.zones?.length ?? 0} zona)`,
    };
  }, []);

  const applyExternalScenario = useCallback(
    (candidate: ScenarioPack) => {
      commitProject(
        (prev) => {
          let nextMap = prev.worldMap;
          if (candidate.world?.ecosystem && candidate.world.ecosystem !== prev.worldMap.ecosystem) {
            nextMap = generateNewPlanetMap({
              name: candidate.title?.id || prev.name,
              ecosystem: candidate.world.ecosystem,
              seed: candidate.world.seed ?? prev.worldMap.seed ?? 1337,
              terrainPreset: candidate.world.terrainPreset ?? 'balanced',
              waterPreset: candidate.world.waterPreset ?? 'river_lake',
              weather: 'clear',
              includeStarterBase: false,
              includeStarterActors: false,
            });
            nextMap.placedObjects = prev.worldMap.placedObjects;
          }
          const nextStartingSize =
            candidate.squad?.startingSize === 1 ||
            candidate.squad?.startingSize === 2 ||
            candidate.squad?.startingSize === 3
              ? candidate.squad.startingSize
              : (prev.themeProfile.startingSquadSize ?? 1);
          const nextCombatTheme = inferCombatThemeId(
            prev.genreId,
            `${candidate.title?.id ?? ''} ${candidate.title?.en ?? ''} ${candidate.tagline?.id ?? ''}`,
          );
          if (
            candidate.replaceEngineContent ||
            (candidate.placements?.length ?? 0) > 0 ||
            (candidate.roads?.length ?? 0) > 0
          ) {
            nextMap = applyPlacementsToMap(candidate, nextMap);
          }
          return {
            ...prev,
            themeProfile: {
              ...prev.themeProfile,
              combatThemeId: nextCombatTheme,
              startingSquadSize: nextStartingSize,
              recruitHub: candidate.recruitHub ?? prev.themeProfile.recruitHub,
            },
            scenario: candidate,
            worldMap: nextMap,
          };
        },
        { reloadPlaytest: true },
      );
      setScenarioEditorDirty(false);
      setScenarioReady(true);
      setPreviewStage('title');
      setTitleStep('menu');
      setSelectedCharacter(null);
      notify(`Skenario "${candidate.title?.id || candidate.id}" diterapkan dari Editor JSON!`, 'ok');
    },
    [commitProject, notify],
  );

  const inlineScenarioValidation = useMemo(() => {
    const parsedRes = parsePastedJson(scenarioEditorText);
    if (!parsedRes.ok) return { ok: false, error: parsedRes.error };
    return validateExternalScenarioJson(parsedRes.value);
  }, [scenarioEditorText, validateExternalScenarioJson]);

  if (booting) {
    return (
      <div className="h-screen w-screen bg-[#0b0e14] text-slate-200 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-mono text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
          <span>Memuat ForgeCraft 3D Studio...</span>
        </div>
      </div>
    );
  }

  // Halaman awal: pilih/buat proyek sebelum masuk studio
  if (!project || studioView === 'hub') {
    return (
      <ProjectHub
        projects={projectList}
        loading={false}
        onCreateBlank={handleCreateBlankProject}
        onCreatePreset={handleCreateFromPreset}
        onOpenProject={handleLoadProject}
        onDuplicateProject={handleDuplicateProject}
        onDeleteProject={handleDeleteProject}
        onImportFile={importProjectFile}
      />
    );
  }

  const activeHub = resolveProjectRecruitHub(project);

  // Standalone Fullscreen LAUNCH MODE (clean finished player game: Title Screen -> Character Select -> Gameplay, ZERO dev/debug UI!)
  if (playFullscreen) {
    const engineSlots = listEngineSaveSlots();
    return (
      <div className="h-screen w-screen bg-[#0b0e14] relative overflow-hidden">
        {previewStage === 'title' ? (
          <TitleScreen
            language={language}
            onToggleLanguage={() => setLanguage((l) => (l === 'id' ? 'en' : 'id'))}
            engineSlots={engineSlots}
            projectTitle={project.name}
            projectGenreLabel={project.themeProfile.genreLabel}
            v4Assets={project.assetsV4}
            defaultHeroName={project.themeProfile.defaultHeroName}
            defaultHeroObjectId={project.themeProfile.defaultHeroAssetId}
            startingSquadSize={project.themeProfile.startingSquadSize ?? 1}
            recruitHubLabel={activeHub.shortLabelId}
            ecosystemOverride={project.worldMap.ecosystem}
            seedOverride={project.worldMap.seed}
            onStepChange={setTitleStep}
            onStartNew={(res) => {
              setSelectedCharacter(res);
              setPreviewStage('playing');
            }}
            onContinue={() => {
              setPreviewStage('playing');
            }}
          />
        ) : (
          <VoxelMarsViewport
            key={`launch:${project.id}:${playtestVersion}:${selectedCharacter?.objectId ?? project.themeProfile.defaultHeroAssetId}:${project.themeProfile.startingSquadSize ?? 1}:${activeHub.shortLabelId}`}
            language={language}
            onToggleLanguage={() => setLanguage((l) => (l === 'id' ? 'en' : 'id'))}
            energy={energy}
            maxEnergy={120}
            scrapCount={scrapCount}
            onEnergyDelta={(d) => setEnergy((e) => Math.max(0, Math.min(120, e + d)))}
            onCreditsDelta={() => {}}
            onCollectProp={() => setScrapCount((c) => c + 1)}
            onOpenWorkbench={() => {}}
            initialPlayerName={selectedCharacter?.name ?? project.themeProfile.defaultHeroName}
            initialPlayerObjectId={selectedCharacter?.objectId ?? project.themeProfile.defaultHeroAssetId}
            initialPlayerSkills={selectedCharacter?.skills}
            initialStartingSquadSize={project.themeProfile.startingSquadSize ?? 1}
            initialPlayerPos={quickTestPos}
            launchMode
            externalWorldMap={project.worldMap}
            onExitToTitle={() => {
              setPreviewStage('title');
              setTitleStep('menu');
            }}
          />
        )}
        <button
          type="button"
          onClick={() => {
            soundFX.playClick();
            setPlayFullscreen(false);
          }}
          className="fixed top-3 left-3 z-50 px-3 py-1.5 bg-[#101520]/95 border border-[#2d3b54] hover:border-amber-400 text-xs font-display font-semibold text-slate-100 flex items-center gap-1.5 shadow-lg"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-amber-400" />
          <span>Kembali ke Studio</span>
        </button>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen bg-[#0b0e14] text-[#e2e8f0] flex flex-col overflow-hidden select-none">
      {/* ==================== 3-ZONE STUDIO TOP BAR ==================== */}
      <header className="h-12 shrink-0 bg-[#101520] border-b border-[#1f2937] px-3 md:px-4 flex items-center justify-between gap-3">
        {/* Zone 1: AI Panel Toggle + Studio Brand + Active Project */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              setDirectorOpen((o) => !o);
            }}
            className={`p-1.5 border transition-colors shrink-0 ${
              directorOpen
                ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
                : 'bg-[#161c29] border-[#263145] text-slate-400 hover:text-slate-100'
            }`}
            title={directorOpen ? 'Sembunyikan Panel AI Game Director' : 'Tampilkan Panel AI Game Director'}
          >
            {directorOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={async () => {
              soundFX.playClick();
              await flushPendingSave();
              setProjectList(await listProjects());
              setStudioView('hub');
            }}
            className="p-1.5 border border-[#263145] bg-[#161c29] text-slate-400 hover:text-amber-300 hover:border-amber-400 shrink-0"
            title="Kembali ke daftar proyek"
          >
            <Home className="w-4 h-4" />
          </button>
          <div className="w-7 h-7 bg-blue-600/20 border border-blue-500/40 flex items-center justify-center shrink-0">
            <Box className="w-4 h-4 text-blue-400" />
          </div>
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="font-display font-bold text-sm tracking-tight text-slate-100 whitespace-nowrap">
              ForgeCraft Studio
            </span>
            <span className="hidden xl:inline text-xs text-slate-600">/</span>
            <span className="hidden xl:inline text-xs font-mono text-slate-400 truncate max-w-[160px]">
              {project.name}
            </span>
          </div>
        </div>

        {/* Zone 2: Studio Workbench Tabs */}
        <nav className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'playtest', label: 'Preview', icon: Gamepad2 },
              { id: 'map', label: 'Peta 2D', icon: MapIcon },
              { id: 'assets', label: 'Aset 3D V4', icon: Box },
              { id: 'audio', label: 'Audio & Musik', icon: Music },
              { id: 'themes', label: 'Database Tema', icon: Layers },
              { id: 'scenario', label: 'Skenario', icon: FileCode2 },
              { id: 'projects', label: 'Proyek', icon: FolderKanban },
            ] as { id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                className={`px-2.5 h-12 text-xs font-display font-medium flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-colors ${
                  active
                    ? 'border-blue-500 text-white bg-blue-500/10'
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#161d2b]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Save + Launch Game (Clean Player Mode) + Export JSON */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleSaveNow}
            className="px-2.5 py-1.5 text-xs font-display font-semibold bg-[#161c29] border border-[#263145] hover:border-amber-400 text-slate-200 flex items-center gap-1.5 whitespace-nowrap transition-colors"
            title="Simpan proyek ke server (/api/projects)"
          >
            <Save className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden lg:inline">Simpan</span>
          </button>
          <button
            type="button"
            disabled={!scenarioReady}
            onClick={() => {
              soundFX.playCraft();
              syncProjectToEngine(project);
              setPreviewStage('title');
              setTitleStep('menu');
              setPlayFullscreen(true);
            }}
            className="px-3 py-1.5 text-xs font-display font-bold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 flex items-center gap-1.5 whitespace-nowrap transition-colors"
            title={
              scenarioReady
                ? 'Launch Game layar penuh bersih (Title Screen → Pilih Karakter → Play tanpa mode dev/debug)'
                : 'Selesaikan atau muat skenario dulu sebelum Launch Game'
            }
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span className="hidden sm:inline">Launch Game</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="px-2.5 py-1.5 text-xs font-display font-semibold bg-[#161c29] border border-[#263145] hover:border-blue-500 text-slate-200 flex items-center gap-1.5 whitespace-nowrap transition-colors"
            title="Ekspor file proyek .forge3d.json"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Export</span>
          </button>
        </div>
      </header>

      {/* ==================== SPLIT-PANE GAME STUDIO WORKSPACE ==================== */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* LEFT PANE: AI GAME DIRECTOR (Collapsible with slim vertical rail when closed) */}
        {directorOpen ? (
          <aside className="w-80 lg:w-96 shrink-0 bg-[#101520] border-r border-[#1f2937] flex flex-col min-h-0 z-30">
            <div className="px-3.5 py-2.5 border-b border-[#1f2937] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Bot className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="font-display font-bold text-xs uppercase tracking-wider text-slate-100 truncate">
                    AI Game Director
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 truncate">
                    {aiSettings.provider === 'openai_compat' ? 'OpenAI-Compat' : 'Gemini'} · {activeHub.shortLabelId}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleTabChange('projects')}
                  className="p-1.5 bg-[#0b0e14] border border-[#263145] hover:border-blue-400 text-slate-400 hover:text-blue-300"
                  title="Pengaturan Provider & Model AI"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleNewChatSession}
                  className="p-1.5 bg-[#0b0e14] border border-[#263145] hover:border-amber-400 text-slate-400 hover:text-slate-100"
                  title="Chat baru di proyek ini"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    syncProjectToEngine(project);
                    setPlaytestVersion((v) => v + 1);
                  }}
                  className="p-1.5 bg-[#0b0e14] border border-[#263145] hover:border-emerald-400 text-slate-400 hover:text-emerald-300"
                  title="Muat ulang Preview 3D"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    setDirectorOpen(false);
                  }}
                  className="p-1.5 bg-[#0b0e14] border border-[#263145] hover:border-amber-400 text-slate-300 hover:text-amber-300"
                  title="Tutup / Collapse Panel AI Director"
                >
                  <PanelLeftClose className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Sesi chat dalam proyek ini */}
            <div className="px-3 py-2 bg-[#0d111a] border-b border-[#1f2937] flex items-center gap-1.5">
              <select
                value={activeSession?.id ?? ''}
                onChange={(e) => {
                  soundFX.playClick();
                  setActiveSessionId(e.target.value);
                }}
                className="flex-1 min-w-0 px-2 py-1.5 bg-[#0b0e14] border border-[#263145] text-[11px] text-slate-200 focus:outline-none focus:border-amber-400"
                title="Pilih sesi chat proyek ini"
              >
                {chatSessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleNewChatSession}
                className="p-1.5 bg-[#0b0e14] border border-[#263145] hover:border-amber-400 text-slate-400 hover:text-amber-300"
                title="New Chat (tetap dalam proyek ini)"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDeleteChatSession}
                className="p-1.5 bg-[#0b0e14] border border-[#263145] hover:border-red-500/70 text-slate-400 hover:text-red-400"
                title="Hapus sesi chat ini"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleCopyAgentGuide}
                className="p-1.5 bg-[#0b0e14] border border-[#263145] hover:border-blue-400 text-slate-400 hover:text-blue-300"
                title="Salin panduan agen engine untuk AI eksternal"
              >
                <BookOpen className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Project Quick Summary Strip + External AI Prompt / JSON Shortcuts */}
            <div className="px-3.5 py-2 bg-[#0d111a] border-b border-[#1f2937] space-y-2 text-[10px] font-mono text-slate-400">
              <div className="flex items-center justify-between gap-2">
                <span>
                  {project.assetsV4.length} V4 · {project.scenario.missions?.length ?? 0} misi ·{' '}
                  {(project.themeProfile.startingSquadSize ?? 1) === 1 ? 'Solo 1' : `${project.themeProfile.startingSquadSize} Kru`}
                </span>
                <button
                  type="button"
                  onClick={() => handleTabChange('projects')}
                  className="text-blue-400 hover:text-blue-300 underline underline-offset-2"
                >
                  Setelan AI
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopyDirectorSystemPrompt(false)}
                  className="flex items-center justify-center gap-1 px-2 py-1.5 bg-amber-500/12 border border-amber-500/45 hover:bg-amber-500/20 text-amber-200 text-[11px] font-sans font-semibold whitespace-nowrap"
                  title="Salin System Prompt AI Game Director untuk ditempel ke Chat AI lain"
                >
                  <Copy className="w-3 h-3 shrink-0" />
                  <span>Copy Prompt</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    setScenarioJsonModalTab('json');
                    setScenarioJsonModalOpen(true);
                  }}
                  className="flex items-center justify-center gap-1 px-2 py-1.5 bg-blue-600/15 border border-blue-500/45 hover:bg-blue-600/25 text-blue-200 text-[11px] font-sans font-semibold whitespace-nowrap"
                  title="Buka Editor JSON Skenario untuk edit manual atau paste dari Chat AI lain"
                >
                  <Code2 className="w-3 h-3 shrink-0" />
                  <span>Editor JSON</span>
                </button>
              </div>
            </div>

            {/* Chat Feed */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
              {chatMessages.map((msg) => {
                if (msg.kind === 'tool') {
                  return (
                    <div
                      key={msg.id}
                      className="px-2.5 py-2 bg-[#0b0e14]/90 border border-violet-800/50 text-[10px] font-mono text-violet-200 flex flex-col gap-1"
                    >
                      <div className="flex items-center gap-1.5 text-violet-300 uppercase tracking-wider text-[9px]">
                        <Code2 className="w-3 h-3" />
                        Tool engine
                      </div>
                      <span className="whitespace-pre-wrap">{msg.text}</span>
                    </div>
                  );
                }
                if (msg.kind === 'progress') {
                  return (
                    <div
                      key={msg.id}
                      className="px-2.5 py-2 bg-[#0b0e14]/80 border border-dashed border-amber-500/30 text-[10px] font-mono text-amber-300/90 flex items-start gap-2"
                    >
                      <Loader2 className="w-3 h-3 mt-0.5 animate-spin shrink-0" />
                      <span className="whitespace-pre-wrap">{msg.text}</span>
                    </div>
                  );
                }
                return (
                  <div
                    key={msg.id}
                    className={`p-3 text-xs leading-relaxed border ${
                      msg.role === 'user'
                        ? 'bg-blue-600/15 border-blue-500/40 text-slate-100 ml-5'
                        : 'bg-[#151c2a] border-[#263145] text-slate-200 mr-2'
                    }`}
                  >
                    {msg.images && msg.images.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {msg.images.map((img) =>
                          img.dataUrl ? (
                            <img
                              key={img.id}
                              src={img.dataUrl}
                              alt={img.name}
                              className="h-14 w-14 object-cover border border-white/15 bg-[#0b0e14]"
                            />
                          ) : (
                            <div
                              key={img.id}
                              title={img.name}
                              className="h-14 w-14 border border-white/15 bg-[#0b0e14] flex items-center justify-center text-slate-600"
                            >
                              <ImagePlus className="w-4 h-4" />
                            </div>
                          ),
                        )}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                    {msg.appliedScenario && (
                      <div className="mt-2 pt-2 border-t border-[#263145] flex items-center gap-1.5 text-[11px] font-mono text-emerald-400">
                        <Check className="w-3.5 h-3.5" />
                        <span>Skenario diterapkan ke Preview 3D</span>
                      </div>
                    )}
                  </div>
                );
              })}
              {chatBusy && (
                <div className="p-3 bg-[#151c2a] border border-[#263145] text-xs text-slate-400 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                  <span>AI Director sedang merancang game...</span>
                </div>
              )}
            </div>

            {/* Composer (supports Ctrl+V clipboard image paste & image file attach) */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendDirector();
              }}
              className="p-3 border-t border-[#1f2937] flex flex-col gap-2"
            >
              {directorImages.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {directorImages.map((img) => (
                    <div
                      key={img.id}
                      className="relative group border border-amber-500/40 bg-[#0b0e14] w-14 h-14 overflow-hidden"
                    >
                      <img src={img.dataUrl} alt={img.name} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setDirectorImages((prev) => prev.filter((x) => x.id !== img.id))}
                        className="absolute top-0.5 right-0.5 p-0.5 bg-black/80 text-slate-200 hover:text-red-400"
                        title="Hapus gambar"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <input
                ref={directorFileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={async (e) => {
                  const remaining = Math.max(0, 3 - directorImages.length);
                  const added = await extractImagesFromFileList(e.target.files, remaining);
                  e.target.value = '';
                  if (added.length > 0) {
                    setDirectorImages((prev) => [...prev, ...added].slice(0, 3));
                    notify(`${added.length} gambar referensi dilampirkan ke AI Director.`, 'info');
                  }
                }}
              />
              <textarea
                rows={2}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onPaste={async (e) => {
                  const remaining = Math.max(0, 3 - directorImages.length);
                  if (remaining === 0) return;
                  const pasted = await extractImagesFromClipboardEvent(e, remaining);
                  if (pasted.length > 0) {
                    setDirectorImages((prev) => [...prev, ...pasted].slice(0, 3));
                    notify(`${pasted.length} gambar di-paste ke AI Director.`, 'info');
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendDirector();
                  }
                }}
                placeholder="Minta game baru, aset, musik, atau perubahan skenario... (Ctrl+V gambar)"
                className="w-full px-2.5 py-2 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-amber-400 resize-none"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={chatBusy || directorImages.length >= 3}
                  onClick={() => directorFileInputRef.current?.click()}
                  className="px-2.5 py-2 bg-[#0b0e14] border border-[#263145] hover:border-amber-400 disabled:opacity-40 text-slate-300 hover:text-amber-300 text-xs flex items-center gap-1 shrink-0"
                  title="Lampirkan gambar referensi (atau tekan Ctrl+V di kotak teks)"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span className="font-mono text-[10px]">{directorImages.length}/3</span>
                </button>
                <button
                  type="submit"
                  disabled={chatBusy || (!chatInput.trim() && directorImages.length === 0)}
                  className="flex-1 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-display font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  {chatBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Kirim ke AI Director</span>
                </button>
              </div>
            </form>
          </aside>
        ) : (
          <div className="w-10 shrink-0 bg-[#101520] border-r border-[#1f2937] flex flex-col items-center py-2.5 gap-3 z-30">
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setDirectorOpen(true);
              }}
              className="p-1.5 bg-[#0b0e14] border border-[#263145] hover:border-amber-400 text-amber-400 hover:text-amber-300 transition-colors"
              title="Buka Panel AI Game Director"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setDirectorOpen(true);
              }}
              className="flex-1 flex items-center justify-center text-[10px] font-mono tracking-[0.2em] uppercase text-slate-400 hover:text-amber-300 transition-colors"
              style={{ writingMode: 'vertical-rl' }}
              title="Buka Panel AI Game Director"
            >
              AI DIRECTOR
            </button>
          </div>
        )}

        {/* RIGHT PANE: STUDIO WORKBENCH */}
        <main className="flex-1 min-w-0 min-h-0 relative overflow-hidden flex flex-col">
          {/* TAB 1: STUDIO PREVIEW (Menunggu Skenario Siap -> Title Screen -> Pilih Karakter -> Test 3D)
              Kept mounted (hidden when inactive) so switching tabs does NOT restart the running game. */}
          <div className={activeTab === 'playtest' ? 'contents' : 'hidden'}>
            <div className="flex-1 min-h-0 relative flex flex-col">
              {/* Studio Preview Strip */}
              <div className="h-9 shrink-0 bg-[#121723] border-b border-[#1f2937] px-3 flex items-center justify-between gap-2 text-[11px] font-mono">
                <div className="flex items-center gap-2.5 min-w-0 text-slate-300 truncate">
                  <span
                    className={`font-semibold uppercase ${
                      !scenarioReady
                        ? 'text-slate-400'
                        : previewStage === 'title'
                        ? 'text-blue-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {!scenarioReady
                      ? 'STANDBY: MENUNGGU SKENARIO'
                      : previewStage === 'title'
                      ? titleStep === 'customize'
                        ? 'PREVIEW: PILIH KARAKTER'
                        : 'PREVIEW: TITLE SCREEN'
                      : 'PREVIEW: TEST 3D'}
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="truncate text-slate-400">
                    {project.name} · Hub: {activeHub.shortLabelId}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {scenarioReady && previewStage === 'playing' && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setPreviewStage('title');
                        setTitleStep('menu');
                      }}
                      className="px-2 py-0.5 bg-[#0b0e14] border border-amber-500/50 text-amber-300 hover:bg-amber-500/15"
                      title="Kembali ke Title Screen & Pilih Karakter"
                    >
                      Title Screen
                    </button>
                  )}
                  {scenarioReady && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        handleQuickMapTest();
                      }}
                      className="px-2 py-0.5 bg-emerald-500/15 border border-emerald-400/70 text-emerald-300 hover:bg-emerald-500/25"
                      title="Langsung masuk dunia tanpa Title/karakter, dari posisi terakhir player (uji peta)"
                    >
                      ⚡ Uji Peta
                    </button>
                  )}

                  <select
                    value={bgmMode}
                    onChange={(e) => {
                      const next = e.target.value as MusicMode;
                      setBgmMode(next);
                      soundFX.setMusicMode(next);
                    }}
                    className="bg-[#0b0e14] border border-[#263145] px-1.5 py-0.5 text-[11px] text-slate-200 focus:outline-none focus:border-blue-500"
                    title="BGM Track"
                  >
                    <option value="explore">BGM: Explore</option>
                    <option value="town">BGM: Town</option>
                    <option value="dungeon">BGM: Dungeon</option>
                    <option value="battle">BGM: Battle</option>
                    <option value="boss">BGM: Boss</option>
                    <option value="none">BGM: Off</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !musicOn;
                      setMusicOn(next);
                      soundFX.setMusicEnabled(next);
                      if (next) soundFX.setMusicMode(bgmMode);
                    }}
                    className="p-1 bg-[#0b0e14] border border-[#263145] text-slate-300 hover:border-blue-500"
                    title="Toggle Music"
                  >
                    {musicOn ? <Music className="w-3 h-3 text-blue-400" /> : <Music className="w-3 h-3 text-slate-600" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !sfxOn;
                      setSfxOn(next);
                      soundFX.setEnabled(next);
                    }}
                    className="p-1 bg-[#0b0e14] border border-[#263145] text-slate-300 hover:border-blue-500"
                    title="Toggle SFX"
                  >
                    {sfxOn ? <Volume2 className="w-3 h-3 text-amber-400" /> : <VolumeX className="w-3 h-3 text-slate-600" />}
                  </button>
                  {scenarioReady && (
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        syncProjectToEngine(project);
                        setPlaytestVersion((v) => v + 1);
                      }}
                      className="px-2 py-0.5 bg-[#0b0e14] border border-[#263145] text-slate-200 hover:border-blue-500 flex items-center gap-1"
                      title="Muat ulang Preview"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Reload</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 min-h-0 relative bg-[#0b0e14]">
                {!scenarioReady ? (
                  /* STANDBY: MENUNGGU SKENARIO SIAP */
                  <div className="h-full overflow-y-auto p-6 md:p-10 flex items-center justify-center">
                    <div className="max-w-3xl w-full space-y-6">
                      <div className="bg-[#111723] border border-[#243044] p-6 space-y-4">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400">
                              {chatBusy ? 'AI sedang menyusun data game...' : 'Preview Siaga · Menunggu Skenario Siap'}
                            </div>
                            <h2 className="font-display font-bold text-xl md:text-2xl text-white mt-1">
                              Arahkan AI di Panel Kiri atau Pilih Tema untuk Memulai
                            </h2>
                            <p className="text-xs md:text-sm text-slate-400 mt-1.5 leading-relaxed">
                              Ceritakan game yang ingin dibuat di panel <strong>AI Game Director</strong>. Director
                              memeriksa inventaris proyek, menyiapkan model 3D, musik, SFX, dan skenario JSON,
                              lalu memintamu menguji. Preview terbuka dari{' '}
                              <strong>Title Screen → Pilih Karakter → Test 3D</strong>; setelah itu tinggal
                              bilang bagian mana yang ingin diubah.
                            </p>
                          </div>
                          {chatBusy && <Loader2 className="w-6 h-6 animate-spin text-amber-400 shrink-0 mt-1" />}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                          <div className="bg-[#0b0e14] border border-[#1f2937] p-3">
                            <div className="font-mono text-[10px] text-amber-400 uppercase">1. Arahan ke Director</div>
                            <div className="text-slate-300 mt-1">
                              Director menyiapkan aset 3D, musik, SFX, dan skenario di dalam proyek ini saja.
                            </div>
                          </div>
                          <div className="bg-[#0b0e14] border border-[#1f2937] p-3">
                            <div className="font-mono text-[10px] text-blue-400 uppercase">2. Edit & Test Preview</div>
                            <div className="text-slate-300 mt-1">
                              Coba Title Screen, Pilih Karakter (tanpa senjata statis), & Uji Battle sesuai senjata tema.
                            </div>
                          </div>
                          <div className="bg-[#0b0e14] border border-[#1f2937] p-3">
                            <div className="font-mono text-[10px] text-emerald-400 uppercase">3. Simpan & Launch</div>
                            <div className="text-slate-300 mt-1">
                              Simpan proyek lokal / JSON lalu klik <strong>Launch Game</strong> tanpa tombol dev/debug.
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              soundFX.playCraft();
                              openTitlePreview(project);
                            }}
                            className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs flex items-center gap-2 transition-colors"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Buka Title Screen Proyek Aktif ({project.name})</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTabChange('themes')}
                            className="px-3.5 py-2.5 bg-[#161e2e] border border-[#2a3852] hover:border-blue-400 text-slate-200 font-display font-semibold text-xs flex items-center gap-1.5"
                          >
                            <Layers className="w-3.5 h-3.5 text-blue-400" />
                            <span>Buka Database Tema / Buat Tema AI</span>
                          </button>
                        </div>
                      </div>

                      {/* Quick Theme / Preset Starters */}
                      <div className="space-y-2.5">
                        <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                          Atau Muat Cepat Paket Tema Siap Pakai
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {themePacks.slice(0, 6).map((pack) => (
                            <button
                              key={pack.id}
                              type="button"
                              onClick={() => {
                                handleApplyThemePack(pack, 'all');
                                setActiveTab('playtest');
                              }}
                              className="text-left p-3 bg-[#111723] border border-[#222e42] hover:border-amber-400/70 transition-colors"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-display font-bold text-xs text-white truncate">
                                  {pack.name}
                                </span>
                                <span
                                  className="w-2.5 h-2.5 shrink-0"
                                  style={{ backgroundColor: pack.accentHex }}
                                />
                              </div>
                              <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                                {pack.subtitle}
                              </p>
                              <div className="mt-2 text-[10px] font-mono text-slate-500">
                                {pack.assetsV4.length} V4 · {pack.combatThemeId.toUpperCase()} · {pack.recruitHub.shortLabelId}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : previewStage === 'title' ? (
                  /* GAME TITLE SCREEN -> CHARACTER SELECTION */
                  <TitleScreen
                    embedded
                    language={language}
                    onToggleLanguage={() => setLanguage((l) => (l === 'id' ? 'en' : 'id'))}
                    engineSlots={listEngineSaveSlots()}
                    projectTitle={project.name}
                    projectGenreLabel={project.themeProfile.genreLabel}
                    v4Assets={project.assetsV4}
                    defaultHeroName={project.themeProfile.defaultHeroName}
                    defaultHeroObjectId={project.themeProfile.defaultHeroAssetId}
                    startingSquadSize={project.themeProfile.startingSquadSize ?? 1}
                    recruitHubLabel={activeHub.shortLabelId}
                    ecosystemOverride={project.worldMap.ecosystem}
                    seedOverride={project.worldMap.seed}
                    onStepChange={setTitleStep}
                    onStartNew={(res) => {
                      setSelectedCharacter(res);
                      setPreviewStage('playing');
                    }}
                    onContinue={() => {
                      setPreviewStage('playing');
                    }}
                  />
                ) : (
                  /* LIVE STUDIO 3D TESTPLAY (studioMode hides legacy Red Shaft top bar) */
                  <VoxelMarsViewport
                    key={`${project.id}:${playtestVersion}:${selectedCharacter?.objectId ?? project.themeProfile.defaultHeroAssetId}:${project.themeProfile.startingSquadSize ?? 1}:${activeHub.shortLabelId}`}
                    language={language}
                    onToggleLanguage={() => setLanguage((l) => (l === 'id' ? 'en' : 'id'))}
                    energy={energy}
                    maxEnergy={120}
                    scrapCount={scrapCount}
                    onEnergyDelta={(d) => setEnergy((e) => Math.max(0, Math.min(120, e + d)))}
                    onCreditsDelta={() => {}}
                    onCollectProp={() => setScrapCount((c) => c + 1)}
                    onOpenWorkbench={() => setActiveTab('assets')}
                    initialPlayerName={selectedCharacter?.name ?? project.themeProfile.defaultHeroName}
                    initialPlayerObjectId={selectedCharacter?.objectId ?? project.themeProfile.defaultHeroAssetId}
                    initialPlayerSkills={selectedCharacter?.skills}
                    initialStartingSquadSize={project.themeProfile.startingSquadSize ?? 1}
                    initialPlayerPos={quickTestPos}
                    studioMode
                    disablePersistence
                    externalWorldMap={project.worldMap}
                    onExitToTitle={() => {
                      setPreviewStage('title');
                      setTitleStep('menu');
                    }}
                  />
                )}
              </div>
            </div>
          </div>

          {/* TAB 2: MAP 2D EDITOR */}
          {activeTab === 'map' && (
            <div className="flex-1 min-h-0 relative">
              <WorldMapEditor2D
                language={language}
                worldMap={project.worldMap}
                initialCenter={mapCenter}
                playerPos={project.worldMap.spawnPoint ?? { x: 0, z: 0 }}
                onChangeWorldMap={handleChangeWorldMap}
                onResetMap={handleResetMap}
                onImportMap={handleImportMapJson}
                onNotify={(msg) => notify(msg, 'info')}
                onCenterChange={setMapCenter}
                onTestIn3D={(center) => {
                  // Langsung drop karakter ke dunia 2.5D di posisi crosshair peta 2D —
                  // lewati gate Standby, Title Screen, dan Pilih Karakter, tanpa mengubah spawnPoint proyek.
                  setScenarioReady(true);
                  setQuickTestPos({ x: center.x, z: center.z });
                  setPreviewStage('playing');
                  setTitleStep('menu');
                  setPlaytestVersion((v) => v + 1);
                  setActiveTab('playtest');
                }}
                onRegenerateMap={handleRegenerateFromEditor}
                onOpenMapManager={() => {
                  setMapModalOpen(true);
                }}
              />
              <NewMapGeneratorModal
                open={mapModalOpen}
                onClose={() => setMapModalOpen(false)}
                onSelectMap={(map) => {
                  commitProject(
                    (prev) => ({
                      ...prev,
                      worldMap: {
                        ...map,
                        placedObjects:
                          (map.placedObjects?.length ?? 0) > 0
                            ? map.placedObjects
                            : (prev.worldMap.placedObjects ?? []),
                      },
                    }),
                    { reloadPlaytest: true },
                  );
                  setMapCenter(map.spawnPoint ?? { x: 0, z: 0 });
                  setMapModalOpen(false);
                  notify(`Peta "${map.name}" diterapkan ke proyek.`, 'ok');
                }}
              />
            </div>
          )}

          {/* TAB 3: EDITOR 3D V4 — aset milik GAME INI (proyek) */}
          {activeTab === 'assets' && (
            <div className="flex-1 min-h-0 h-full overflow-hidden">
              <AssetStudioV4
                assets={project.assetsV4}
                activeHeroId={project.themeProfile.defaultHeroAssetId}
                genreContext={`${project.themeProfile.genreLabel} — ${project.themeProfile.tagline}`}
                sfxOptions={Object.values(project.audioBank.sfx ?? {}).map((s) => ({
                  id: s.id,
                  name: s.name,
                  eventSlot: s.eventSlot,
                }))}
                initialAssetId={editTarget?.kind === '3d' ? editTarget.assetId : undefined}
                onSaveAsset={handleSaveV4Asset}
                onDeleteAsset={handleDeleteV4Asset}
                onSetHeroAsset={handleSetHeroAsset}
                onPlaceOnMap={handlePlaceAssetOnMap}
              />
            </div>
          )}

          {/* TAB 4: STUDIO MUSIK — bank audio milik GAME INI (proyek) */}
          {activeTab === 'audio' && (
            <div className="flex-1 min-h-0 h-full overflow-hidden">
              <AudioStudioSNES
                audioBank={project.audioBank}
                genreLabel={project.themeProfile.genreLabel}
                onUpdateAudioBank={handleUpdateAudioBank}
              />
            </div>
          )}

          {/* TAB 5: DATABASE TEMA (hub terpusat: 3D V4 + Audio + Peta + Skenario) */}
          {activeTab === 'themes' && (
            <div className="flex-1 min-h-0">{renderThemeExplorer()}</div>
          )}

          {/* TAB 5: PROJECTS, GENRE PRESETS & THEME PROFILE */}
          {activeTab === 'projects' && (
            <div className="flex-1 min-h-0 overflow-y-auto p-5 md:p-8 space-y-8 bg-[#0b0e14]">
              <div className="max-w-6xl mx-auto space-y-8">
                {/* Section 1: Multi-Genre Universal Starter Presets */}
                <section className="space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1f2937] pb-3">
                    <div>
                      <h1 className="font-display font-bold text-xl text-white">
                        Starter Preset Multi-Genre
                      </h1>
                      <p className="text-xs text-slate-400 mt-1">
                        Mulai game baru lintas genre lengkap dengan peta 3D, aset PBR V4, skenario playable, dan bank musik/SFX synth.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        ref={importInputRef}
                        type="file"
                        accept=".json,application/json"
                        onChange={handleImportFile}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => importInputRef.current?.click()}
                        className="px-3 py-2 text-xs font-display font-medium bg-[#131822] border border-[#263145] hover:border-blue-500 text-slate-200 flex items-center gap-1.5"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Import Proyek JSON</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportJson}
                        className="px-3 py-2 text-xs font-display font-semibold bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export Proyek Aktif</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {GENRE_PRESETS.map((preset) => {
                      const isCurrentGenre = project.genreId === preset.id;
                      return (
                        <div
                          key={preset.id}
                          className="bg-[#131822] border border-[#222c3e] hover:border-slate-500 transition-colors p-4 flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="text-[11px] font-mono uppercase tracking-wider font-semibold"
                                style={{ color: preset.accentHex }}
                              >
                                {preset.themeProfile.genreLabel}
                              </span>
                              <span className="text-[11px] font-mono text-slate-500">
                                {preset.assetsV4.length} V4 · {preset.ecosystem}
                              </span>
                            </div>
                            <h2 className="font-display font-bold text-base text-slate-100">
                              {preset.name}
                            </h2>
                            <p className="text-xs text-slate-400 leading-relaxed">
                              {preset.subtitle}
                            </p>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-[#1e2636]">
                            <span className="text-[11px] font-mono text-slate-500">
                              Hero: {preset.themeProfile.defaultHeroName}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCreateFromPreset(preset.id)}
                              className={`px-3 py-1.5 text-xs font-display font-semibold flex items-center gap-1.5 transition-colors ${
                                isCurrentGenre
                                  ? 'bg-[#1c2434] border border-blue-500/60 text-blue-300 hover:bg-blue-600 hover:text-white'
                                  : 'bg-blue-600/90 hover:bg-blue-500 text-white'
                              }`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Buat Proyek</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Section 2: Active Project Theme & Identity + Local Saved Projects */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left: Project Identity & ThemeProfile Editor */}
                  <section className="lg:col-span-7 bg-[#131822] border border-[#222c3e] p-5 space-y-5">
                    <div className="border-b border-[#1f2937] pb-3">
                      <h2 className="font-display font-bold text-base text-white">
                        Identitas Proyek & Profil Tema
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Kustomisasi nama game, hero V4 utama, terminologi HUD, dan preferensi model AI.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <label className="space-y-1.5 block">
                        <span className="text-[11px] font-mono uppercase text-slate-400">Nama Proyek</span>
                        <input
                          type="text"
                          value={project.name}
                          onChange={(e) => commitProject((p) => ({ ...p, name: e.target.value }))}
                          className="w-full px-3 py-2 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                      </label>
                      <label className="space-y-1.5 block">
                        <span className="text-[11px] font-mono uppercase text-slate-400">Label Genre</span>
                        <input
                          type="text"
                          value={project.themeProfile.genreLabel}
                          onChange={(e) => patchTheme((t) => ({ ...t, genreLabel: e.target.value }))}
                          className="w-full px-3 py-2 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                      </label>
                      <label className="space-y-1.5 block">
                        <span className="text-[11px] font-mono uppercase text-slate-400">Nama Hero Utama</span>
                        <input
                          type="text"
                          value={project.themeProfile.defaultHeroName}
                          onChange={(e) => patchTheme((t) => ({ ...t, defaultHeroName: e.target.value }), true)}
                          className="w-full px-3 py-2 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                      </label>
                      <label className="space-y-1.5 block">
                        <span className="text-[11px] font-mono uppercase text-slate-400">Model Karakter V4</span>
                        <select
                          value={project.themeProfile.defaultHeroAssetId}
                          onChange={(e) => patchTheme((t) => ({ ...t, defaultHeroAssetId: e.target.value }), true)}
                          className="w-full px-3 py-2 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                        >
                          {heroOptions.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} ({a.rigKind})
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {/* HUD Label Overrides */}
                    <div className="space-y-2 pt-2 border-t border-[#1f2937]">
                      <span className="text-[11px] font-mono uppercase text-slate-400">
                        Terminologi HUD & Dunia
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {(
                          [
                            ['health', 'Health'],
                            ['energy', 'Energy'],
                            ['currency', 'Currency'],
                            ['resource', 'Resource'],
                          ] as [keyof ThemeProfile['hudLabels'], string][]
                        ).map(([key, label]) => (
                          <label key={key} className="space-y-1 block">
                            <span className="text-[10px] font-mono text-slate-500">{label}</span>
                            <input
                              type="text"
                              value={project.themeProfile.hudLabels[key]}
                              onChange={(e) =>
                                patchTheme((t) => ({
                                  ...t,
                                  hudLabels: { ...t.hudLabels, [key]: e.target.value },
                                  recruitHub:
                                    key === 'currency' && t.recruitHub
                                      ? { ...t.recruitHub, currencyLabel: e.target.value }
                                      : t.recruitHub,
                                }))
                              }
                              className="w-full px-2.5 py-1.5 bg-[#0b0e14] border border-[#263145] text-xs text-slate-200 focus:outline-none focus:border-blue-500"
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* Solo Start & Campaign Recruitment Hub ("BAR" / Tavern / Guild / Lounge / Cantina) */}
                    {(() => {
                      const hub = resolveProjectRecruitHub(project);
                      const startSize = project.themeProfile.startingSquadSize ?? 1;
                      const updateHub = (patch: Partial<RecruitHubConfig>, reloadPlaytest = false) => {
                        patchTheme(
                          (t) => ({
                            ...t,
                            recruitHub: { ...resolveProjectRecruitHub(project), ...patch },
                          }),
                          reloadPlaytest,
                        );
                      };
                      const candidates = hub.candidates ?? [];
                      const handleAddCandidate = () => {
                        const name = newRecruitName.trim();
                        if (!name) return;
                        const role = newRecruitRole.trim() || 'Pendamping Tempur (AI)';
                        const objId = newRecruitAssetId || heroOptions[0]?.id || project.themeProfile.defaultHeroAssetId;
                        const nextCandidate: RecruitCandidate = {
                          id: `custom_rec_${Date.now().toString(36)}`,
                          objectId: objId,
                          name: name.toUpperCase(),
                          roleId: role,
                          roleEn: role,
                          sex: 'M',
                          age: 27,
                          hireCost: Math.max(50, Math.min(2000, Number(newRecruitCost) || 220)),
                          hp: 105,
                          ap: 6,
                          attributes: { might: 13, agility: 14, stamina: 13, wisdom: 13, education: 12, charisma: 12 },
                          skills: { handgun: 5, rifle: 5, blade: 6, heavy: 3, medical: 3, tech: 4, administ: 3, street: 5 },
                          equippedWeaponId: project.assetsV4?.find((a) => a.category === 'weapon')?.id ?? '',
                          aiDoctrine: 'balanced',
                          blurbId: `${role} yang siap direkrut di ${hub.shortLabelId}.`,
                          blurbEn: `${role} available for hire at ${hub.shortLabelEn}.`,
                        };
                        updateHub({ candidates: [...candidates, nextCandidate] }, false);
                        setNewRecruitName('');
                        setNewRecruitRole('');
                        notify(`Kandidat "${nextCandidate.name}" ditambahkan ke ${hub.shortLabelId}.`, 'ok');
                      };
                      return (
                        <div className="space-y-3 pt-3 border-t border-[#1f2937]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="text-[11px] font-mono uppercase text-amber-400 font-semibold">
                                Mulai Solo & Tempat Rekrutmen (BAR / Tavern / Guild)
                              </span>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                Mulai dari 1 karakter utama lalu rekrut anggota tim di lokasi sesuai tema campaign.
                              </p>
                            </div>
                            <div className="flex items-center gap-1">
                              {([1, 2, 3] as const).map((sz) => (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() => {
                                    patchTheme((t) => ({ ...t, startingSquadSize: sz }), true);
                                    notify(
                                      sz === 1
                                        ? 'Mode Solo aktif: game mulai dari 1 karakter utama.'
                                        : `Game mulai dengan ${sz} karakter awal.`,
                                      'ok',
                                    );
                                  }}
                                  className={`px-2.5 py-1 text-[11px] font-mono border transition-colors ${
                                    startSize === sz
                                      ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                                      : 'bg-[#0b0e14] border-[#263145] text-slate-400 hover:border-slate-500'
                                  }`}
                                >
                                  {sz === 1 ? '1 (Solo)' : `${sz} Kru`}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="space-y-1 block">
                              <span className="text-[10px] font-mono text-slate-500">
                                Istilah Tempat (mis. Bar, Tavern, Cyber Lounge, Warung)
                              </span>
                              <input
                                type="text"
                                value={hub.shortLabelId}
                                onChange={(e) =>
                                  updateHub({ shortLabelId: e.target.value, shortLabelEn: e.target.value }, true)
                                }
                                className="w-full px-2.5 py-1.5 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                              />
                            </label>
                            <label className="space-y-1 block">
                              <span className="text-[10px] font-mono text-slate-500">Nama Lengkap Lokasi</span>
                              <input
                                type="text"
                                value={hub.venueNameId}
                                onChange={(e) =>
                                  updateHub({ venueNameId: e.target.value, venueNameEn: e.target.value })
                                }
                                className="w-full px-2.5 py-1.5 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                              />
                            </label>
                            <label className="space-y-1 block">
                              <span className="text-[10px] font-mono text-slate-500">Nama Penjaga / Host</span>
                              <input
                                type="text"
                                value={hub.keeperNameId}
                                onChange={(e) =>
                                  updateHub({ keeperNameId: e.target.value, keeperNameEn: e.target.value })
                                }
                                className="w-full px-2.5 py-1.5 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                              />
                            </label>
                            <label className="space-y-1 block">
                              <span className="text-[10px] font-mono text-slate-500">Sapaan Penjaga</span>
                              <input
                                type="text"
                                value={hub.greetingId}
                                onChange={(e) =>
                                  updateHub({ greetingId: e.target.value, greetingEn: e.target.value })
                                }
                                className="w-full px-2.5 py-1.5 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                              />
                            </label>
                          </div>

                          {/* Recruit Candidates Roster */}
                          <div className="space-y-2 pt-1">
                            <span className="text-[10px] font-mono uppercase text-slate-500">
                              Kandidat Rekrutan di {hub.shortLabelId} ({candidates.length})
                            </span>
                            <div className="space-y-1.5">
                              {candidates.map((c) => (
                                <div
                                  key={c.id}
                                  className="px-2.5 py-1.5 bg-[#0b0e14] border border-[#1f2937] flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <span className="font-display font-semibold text-slate-100">{c.name}</span>
                                    <span className="text-[11px] text-slate-400 ml-2">{c.roleId}</span>
                                    <span className="text-[11px] font-mono text-amber-300 ml-2">
                                      {c.hireCost} {hub.currencyLabel || project.themeProfile.hudLabels.currency}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateHub({ candidates: candidates.filter((x) => x.id !== c.id) })
                                    }
                                    className="p-1 text-slate-500 hover:text-red-400"
                                    title="Hapus kandidat"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>

                            {/* Quick Add Candidate Row */}
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                              <input
                                type="text"
                                value={newRecruitName}
                                onChange={(e) => setNewRecruitName(e.target.value)}
                                placeholder="Nama kandidat baru..."
                                className="sm:col-span-3 px-2.5 py-1.5 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                              />
                              <input
                                type="text"
                                value={newRecruitRole}
                                onChange={(e) => setNewRecruitRole(e.target.value)}
                                placeholder="Peran (mis. Penyihir)"
                                className="sm:col-span-3 px-2.5 py-1.5 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                              />
                              <select
                                value={newRecruitAssetId || heroOptions[0]?.id || ''}
                                onChange={(e) => setNewRecruitAssetId(e.target.value)}
                                className="sm:col-span-3 px-2 py-1.5 bg-[#0b0e14] border border-[#263145] text-xs text-slate-200 focus:outline-none focus:border-blue-500"
                              >
                                {heroOptions.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.name}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                min={50}
                                max={2000}
                                step={10}
                                value={newRecruitCost}
                                onChange={(e) => setNewRecruitCost(Number(e.target.value))}
                                className="sm:col-span-2 px-2 py-1.5 bg-[#0b0e14] border border-[#263145] text-xs font-mono text-amber-300 focus:outline-none focus:border-blue-500"
                                title="Biaya rekrut"
                              />
                              <button
                                type="button"
                                onClick={handleAddCandidate}
                                disabled={!newRecruitName.trim()}
                                className="sm:col-span-1 px-2 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center"
                                title="Tambah kandidat rekrutan"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* AI Provider & Model Preferences (Gemini default + OpenAI-Compatible saved in user's localStorage) */}
                    <div className="space-y-3.5 pt-3 border-t border-[#1f2937]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-mono uppercase text-slate-300 font-semibold">
                            Penyedia & Model AI Studio
                          </span>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Pilih Gemini bawaan atau masukkan Base URL &amp; API Key OpenAI-Compatible (disimpan di localStorage browser kamu).
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={refreshProviderStatus}
                          disabled={providerStatusLoading}
                          className="px-2.5 py-1 text-[11px] font-mono bg-[#0b0e14] border border-[#263145] hover:border-blue-400 text-slate-300 flex items-center gap-1.5"
                        >
                          <RefreshCw className={`w-3 h-3 ${providerStatusLoading ? 'animate-spin' : ''}`} />
                          <span>Cek Status Server</span>
                        </button>
                      </div>

                      {/* Provider Switcher */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(
                          [
                            {
                              id: 'gemini' as AiProviderKind,
                              label: 'Gemini (Default)',
                              sub: providerStatus?.geminiConfigured
                                ? 'Aktif di server'
                                : 'Menggunakan GEMINI_API_KEY server',
                            },
                            {
                              id: 'openai_compat' as AiProviderKind,
                              label: 'OpenAI-Compatible (LocalStorage)',
                              sub: isOpenAiUserConfigured(aiSettings)
                                ? `Tersimpan: ${aiSettings.openaiModel || 'gpt-4o-mini'}`
                                : providerStatus?.openaiCompatConfigured
                                  ? `Fallback Server: ${providerStatus.openaiCompatHost}`
                                  : 'Isi Base URL & API Key di bawah',
                            },
                          ]
                        ).map((prov) => {
                          const active = aiSettings.provider === prov.id;
                          return (
                            <button
                              key={prov.id}
                              type="button"
                              onClick={() => {
                                const next: AiSettings = { ...aiSettings, provider: prov.id };
                                setAiSettings(next);
                                saveAiSettings(next);
                                notify(`Penyedia AI aktif: ${prov.label}`, 'ok');
                              }}
                              className={`p-3 text-left border transition-colors ${
                                active
                                  ? 'bg-blue-500/15 border-blue-500 text-white'
                                  : 'bg-[#0b0e14] border-[#263145] text-slate-300 hover:border-slate-500'
                              }`}
                            >
                              <div className="text-xs font-display font-semibold">{prov.label}</div>
                              <div className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">
                                {prov.sub}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {aiSettings.provider === 'gemini' ? (
                        <div className="flex flex-wrap gap-2">
                          {ALLOWED_GEMINI_MODELS.map((m) => {
                            const active = aiSettings.model === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  const next = { ...aiSettings, model: m.id };
                                  setAiSettings(next);
                                  saveAiSettings(next);
                                  notify(`Model AI aktif: ${m.label}`, 'ok');
                                }}
                                className={`px-3 py-1.5 text-xs font-mono border transition-colors ${
                                  active
                                    ? 'bg-blue-500/20 border-blue-500 text-blue-300'
                                    : 'bg-[#0b0e14] border-[#263145] text-slate-400 hover:border-slate-500'
                                }`}
                              >
                                {m.label}
                              </button>
                            );
                          })}
                          {(
                            [
                              { id: 'off' as AiThinkingLevel, label: 'Reasoning: Off' },
                              { id: 'low' as AiThinkingLevel, label: 'Reasoning: Low' },
                              { id: 'normal' as AiThinkingLevel, label: 'Reasoning: Normal' },
                            ]
                          ).map((r) => {
                            const active = aiSettings.thinking === r.id;
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => {
                                  const next = { ...aiSettings, thinking: r.id };
                                  setAiSettings(next);
                                  saveAiSettings(next);
                                }}
                                className={`px-2.5 py-1.5 text-xs font-mono border transition-colors ${
                                  active
                                    ? 'bg-amber-500/15 border-amber-500/70 text-amber-300'
                                    : 'bg-[#0b0e14] border-[#263145] text-slate-400 hover:border-slate-500'
                                }`}
                              >
                                {r.label}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="space-y-3 bg-[#0b0e14] border border-[#243044] p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-display font-semibold text-blue-300">
                              Pengaturan OpenAI-Compatible (Disimpan di LocalStorage Browser)
                            </div>
                            <span
                              className={`text-[10px] font-mono ${
                                isOpenAiUserConfigured(aiSettings) ? 'text-emerald-400' : 'text-amber-300'
                              }`}
                            >
                              {isOpenAiUserConfigured(aiSettings)
                                ? 'Tersimpan di browser'
                                : 'Lengkapi URL & Key'}
                            </span>
                          </div>

                          {/* Base URL */}
                          <label className="block space-y-1">
                            <span className="text-[10px] font-mono uppercase text-slate-400">
                              Base URL Endpoint (OpenAI / OpenRouter / DeepSeek / Groq / dll)
                            </span>
                            <input
                              type="url"
                              value={aiSettings.baseUrl}
                              onChange={(e) => {
                                const next = { ...aiSettings, baseUrl: e.target.value };
                                setAiSettings(next);
                                saveAiSettings(next);
                              }}
                              placeholder="https://api.openai.com/v1"
                              className="w-full px-2.5 py-1.5 bg-[#101520] border border-[#263145] text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
                            />
                          </label>

                          {/* Quick Provider URL Presets */}
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              { label: 'OpenAI', url: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
                              { label: 'OpenRouter', url: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
                              { label: 'DeepSeek', url: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
                              { label: 'Groq', url: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => {
                                  const next: AiSettings = {
                                    ...aiSettings,
                                    baseUrl: preset.url,
                                    openaiModel: preset.model,
                                  };
                                  setAiSettings(next);
                                  saveAiSettings(next);
                                  notify(`Preset ${preset.label} diterapkan`, 'info');
                                }}
                                className="px-2 py-0.5 text-[10px] font-mono bg-[#101520] border border-[#263145] text-slate-300 hover:border-blue-400 hover:text-white"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>

                          {/* API Key */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-mono uppercase text-slate-400">
                                API Key (Disimpan lokal di browser ini saja)
                              </span>
                              {aiSettings.apiKey && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = { ...aiSettings, apiKey: '' };
                                    setAiSettings(next);
                                    saveAiSettings(next);
                                    notify('API Key dihapus dari localStorage.', 'info');
                                  }}
                                  className="text-[10px] font-mono text-red-400 hover:text-red-300"
                                >
                                  Hapus Key
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                type={showOpenAiKey ? 'text' : 'password'}
                                value={aiSettings.apiKey}
                                onChange={(e) => {
                                  const next = { ...aiSettings, apiKey: e.target.value };
                                  setAiSettings(next);
                                  saveAiSettings(next);
                                }}
                                placeholder="sk-..."
                                autoComplete="off"
                                spellCheck={false}
                                className="flex-1 px-2.5 py-1.5 bg-[#101520] border border-[#263145] text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
                              />
                              <button
                                type="button"
                                onClick={() => setShowOpenAiKey((v) => !v)}
                                title={showOpenAiKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
                                className="px-2.5 py-1.5 bg-[#101520] border border-[#263145] text-slate-300 hover:border-blue-400"
                              >
                                {showOpenAiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </div>

                          {/* Model Name + Fetch Models */}
                          <div className="space-y-1">
                            <span className="text-[10px] font-mono uppercase text-slate-400">
                              Nama Model
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={aiSettings.openaiModel ?? ''}
                                onChange={(e) => {
                                  const next = { ...aiSettings, openaiModel: e.target.value };
                                  setAiSettings(next);
                                  saveAiSettings(next);
                                }}
                                placeholder="gpt-4o-mini"
                                className="flex-1 min-w-[180px] px-2.5 py-1.5 bg-[#101520] border border-[#263145] text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
                              />
                              <button
                                type="button"
                                disabled={openAiTestBusy}
                                onClick={handleTestOpenAiConnection}
                                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap"
                              >
                                {openAiTestBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <RefreshCw className="w-3.5 h-3.5" />
                                )}
                                <span>Tes &amp; Ambil Model</span>
                              </button>
                            </div>
                          </div>

                          {openAiModels.length > 0 && (
                            <label className="block space-y-1">
                              <span className="text-[10px] font-mono uppercase text-slate-400">
                                Pilih dari Daftar Model Endpoint ({openAiModels.length})
                              </span>
                              <select
                                value={openAiModels.includes(aiSettings.openaiModel ?? '') ? aiSettings.openaiModel : ''}
                                onChange={(e) => {
                                  if (!e.target.value) return;
                                  const next = { ...aiSettings, openaiModel: e.target.value };
                                  setAiSettings(next);
                                  saveAiSettings(next);
                                  notify(`Model dipilih: ${e.target.value}`, 'ok');
                                }}
                                className="w-full px-2.5 py-1.5 bg-[#101520] border border-[#263145] text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
                              >
                                <option value="">-- Pilih model dari server --</option>
                                {openAiModels.map((m) => (
                                  <option key={m} value={m}>
                                    {m}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}

                          {openAiTestStatus && (
                            <div
                              className={`text-[11px] font-mono px-2.5 py-1.5 border ${
                                openAiTestStatus.ok
                                  ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-300'
                                  : 'bg-red-950/30 border-red-500/40 text-red-300'
                              }`}
                            >
                              {openAiTestStatus.msg}
                            </div>
                          )}

                          <p className="text-[10px] text-slate-500 leading-relaxed">
                            Otomatis tersimpan ke <code className="text-slate-400">localStorage</code> browser kamu dan dipakai di AI Director, Asset 3D Studio, Theme Explorer, serta Audio Studio.
                          </p>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Right: Saved Server Projects (/api/projects) */}
                  <section className="lg:col-span-5 bg-[#131822] border border-[#222c3e] p-5 flex flex-col gap-4">
                    <div className="border-b border-[#1f2937] pb-3 flex items-center justify-between">
                      <div>
                        <h2 className="font-display font-bold text-base text-white">
                          Proyek Tersimpan (Server)
                        </h2>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Satu penyimpanan terpadu di server (/api/projects).
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {projectList.length} proyek
                      </span>
                    </div>

                    <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                      {projectList.map((item) => {
                        const isActive = item.id === project.id;
                        return (
                          <div
                            key={item.id}
                            className={`p-3 border flex items-center justify-between gap-2 ${
                              isActive
                                ? 'bg-blue-500/10 border-blue-500/70'
                                : 'bg-[#0b0e14] border-[#1f2937] hover:border-slate-600'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => !isActive && handleLoadProject(item.id)}
                              className="text-left min-w-0 flex-1"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-display font-semibold text-xs text-slate-100 truncate">
                                  {item.name}
                                </span>
                                {isActive && (
                                  <span className="text-[10px] font-mono text-blue-400 uppercase">
                                    Aktif
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                                {item.genreLabel} · {item.assetCount} V4 · {item.trackCount} BGM
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleDuplicateProject(item.id)}
                                className="p-1.5 bg-[#131822] border border-[#263145] text-slate-400 hover:text-slate-100"
                                title="Duplikat proyek"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProject(item.id)}
                                className="p-1.5 bg-[#131822] border border-[#263145] text-slate-400 hover:text-red-400"
                                title="Hapus proyek"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: SKENARIO & ALUR (Scenario JSON + Quests/Zones/RecruitHub Inspector) */}
          {activeTab === 'scenario' && (
            <div className="flex-1 min-h-0 overflow-y-auto p-5 bg-[#0b0e14]">
              <div className="max-w-5xl mx-auto space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1f2937] pb-3">
                  <div>
                    <h2 className="font-display font-bold text-lg text-white">
                      Skenario Campaign & Alur Cerita
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Ringkasan quest, NPC, zona peta, tempat rekrutmen ({activeHub.shortLabelId}), dan data scenario.json aktif.
                    </p>
                  </div>
                  {scenarioValidation && (
                    <span
                      className={`px-2.5 py-1 text-xs font-mono border ${
                        scenarioValidation.ok
                          ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                          : 'bg-red-500/15 border-red-500/50 text-red-300'
                      }`}
                    >
                      {scenarioValidation.ok ? 'Skenario Valid' : `${scenarioValidation.errors.length} Peringatan`}
                    </span>
                  )}
                </div>

                {/* Campaign Overview Grid */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-[#131822] border border-[#222c3e] p-3">
                    <div className="text-[10px] font-mono uppercase text-slate-500">Mulai Squad</div>
                    <div className="font-display font-bold text-base text-slate-100 mt-1">
                      {(project.themeProfile.startingSquadSize ?? 1) === 1
                        ? '1 Karakter (Solo)'
                        : `${project.themeProfile.startingSquadSize} Karakter`}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Hero: {project.themeProfile.defaultHeroName}
                    </div>
                  </div>
                  <div className="bg-[#131822] border border-[#222c3e] p-3">
                    <div className="text-[10px] font-mono uppercase text-slate-500">Tempat Rekrutmen</div>
                    <div className="font-display font-bold text-base text-amber-300 mt-1 truncate">
                      {activeHub.shortLabelId}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {(activeHub.candidates ?? []).length} kandidat tersedia
                    </div>
                  </div>
                  <div className="bg-[#131822] border border-[#222c3e] p-3">
                    <div className="text-[10px] font-mono uppercase text-slate-500">Konten Cerita</div>
                    <div className="font-display font-bold text-base text-slate-100 mt-1">
                      {project.scenario.missions?.length ?? 0} Misi · {project.scenario.npcs?.length ?? 0} NPC
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {project.scenario.dialogues?.length ?? 0} dialog · {project.scenario.zones?.length ?? 0} zona
                    </div>
                  </div>
                  <div className="bg-[#131822] border border-[#222c3e] p-3">
                    <div className="text-[10px] font-mono uppercase text-slate-500">Aset & Audio</div>
                    <div className="font-display font-bold text-base text-blue-300 mt-1">
                      {project.assetsV4.length} Model V4
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {Object.keys(project.audioBank.tracks ?? {}).length} BGM ·{' '}
                      {Object.keys(project.audioBank.sfx ?? {}).length} SFX
                    </div>
                  </div>
                </div>

                {/* Interactive scenario.json Editor (Edit / Paste from External AI Chat) */}
                <div className="bg-[#101520] border border-[#222c3e] flex flex-col">
                  <div className="px-3.5 py-2.5 border-b border-[#1f2937] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
                    <div className="flex items-center gap-2">
                      <Code2 className="w-3.5 h-3.5 text-amber-400" />
                      <span>scenario.json ({project.scenario.id})</span>
                      {scenarioEditorDirty && (
                        <span className="text-[10px] text-amber-300 uppercase">· belum diterapkan</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyDirectorSystemPrompt(false)}
                        className="px-2.5 py-1 bg-amber-500/15 border border-amber-500/50 hover:bg-amber-500/25 text-amber-200 flex items-center gap-1 font-sans font-semibold"
                        title="Salin System Prompt AI Game Director untuk ditempel ke ChatGPT / Claude / Gemini"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy System Prompt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyDirectorSystemPrompt(true)}
                        className="px-2.5 py-1 bg-blue-600/15 border border-blue-500/45 hover:bg-blue-600/25 text-blue-200 flex items-center gap-1 font-sans font-semibold"
                        title="Salin System Prompt + JSON skenario aktif agar bisa diedit oleh Chat AI lain"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Copy Prompt + JSON</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            if (navigator.clipboard?.readText) {
                              const txt = await navigator.clipboard.readText();
                              if (txt) {
                                setScenarioEditorText(txt);
                                setScenarioEditorDirty(true);
                                notify('JSON di-paste dari clipboard. Klik Terapkan Skenario JSON.', 'info');
                                return;
                              }
                            }
                            notify('Klik di dalam editor lalu tekan Ctrl+V / Cmd+V.', 'info');
                          } catch {
                            notify('Klik di dalam editor lalu tekan Ctrl+V / Cmd+V.', 'info');
                          }
                        }}
                        className="px-2 py-1 bg-[#141b29] border border-[#263145] hover:border-blue-400 text-slate-200 flex items-center gap-1"
                      >
                        <ClipboardPaste className="w-3 h-3 text-blue-400" />
                        <span>Paste</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const parsedRes = parsePastedJson(scenarioEditorText);
                          if (!parsedRes.ok) {
                            notify(parsedRes.error, 'err');
                            return;
                          }
                          setScenarioEditorText(JSON.stringify(parsedRes.value, null, 2));
                          setScenarioEditorDirty(true);
                        }}
                        className="px-2 py-1 bg-[#141b29] border border-[#263145] hover:border-blue-400 text-slate-200 flex items-center gap-1"
                      >
                        <Wand2 className="w-3 h-3 text-sky-400" />
                        <span>Rapikan</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await copyTextToClipboard(scenarioEditorText);
                          notify(ok ? 'JSON skenario tersalin ke clipboard.' : 'Gagal menyalin JSON.', ok ? 'ok' : 'err');
                        }}
                        className="px-2 py-1 bg-[#141b29] border border-[#263145] hover:border-blue-400 text-slate-200 flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3 text-slate-400" />
                        <span>Copy JSON</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setScenarioEditorText(activeScenarioSerialized);
                          setScenarioEditorDirty(false);
                        }}
                        className="px-2 py-1 bg-[#141b29] border border-[#263145] hover:border-amber-400 text-slate-300 flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>

                  <textarea
                    value={scenarioEditorText}
                    onChange={(e) => {
                      setScenarioEditorText(e.target.value);
                      setScenarioEditorDirty(true);
                    }}
                    spellCheck={false}
                    placeholder='Edit JSON skenario di sini atau paste hasil dari Chat AI lain (mendukung blok ```json ... ```)...'
                    className="studio-scroll p-4 text-[11px] font-mono text-slate-200 bg-[#080b10] min-h-[420px] w-full resize-y leading-relaxed focus:outline-none focus:ring-1 focus:ring-blue-500 select-text"
                  />

                  <div className="px-3.5 py-2.5 border-t border-[#1f2937] bg-[#131926] flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`text-xs font-mono ${
                        inlineScenarioValidation.ok ? 'text-emerald-300' : 'text-red-300'
                      }`}
                    >
                      {inlineScenarioValidation.ok
                        ? inlineScenarioValidation.summary
                        : inlineScenarioValidation.error}
                    </span>
                    <button
                      type="button"
                      disabled={!inlineScenarioValidation.ok || !inlineScenarioValidation.value}
                      onClick={() => {
                        if (!inlineScenarioValidation.ok || !inlineScenarioValidation.value) return;
                        applyExternalScenario(inlineScenarioValidation.value);
                        soundFX.playCraft();
                      }}
                      className="px-4 py-1.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Terapkan Skenario JSON</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>

        {/* External AI System Prompt & Scenario JSON Modal (accessible from AI Director panel on any tab) */}
        <ExternalAiJsonModal<ScenarioPack>
          open={scenarioJsonModalOpen}
          initialTab={scenarioJsonModalTab}
          title="System Prompt & Editor JSON — AI Game Director (Skenario)"
          subtitle="Salin System Prompt ke Chat AI lain (ChatGPT, Claude, Gemini, DeepSeek), lalu paste hasil JSON skenario atau edit langsung di sini."
          systemPrompt={buildScenarioDirectorPrompt(agentGuide)}
          promptContextHint={directorPromptContextHint}
          initialData={project.scenario}
          validate={validateExternalScenarioJson}
          applyLabel="Terapkan Skenario & Buka Preview"
          onApply={(candidate) => {
            applyExternalScenario(candidate);
            setActiveTab('playtest');
          }}
          onClose={() => setScenarioJsonModalOpen(false)}
        />

        {/* Toast Notification */}
        {notice && (
          <div
            className={`fixed bottom-4 right-4 z-50 px-3.5 py-2 text-xs font-mono border shadow-lg ${
              notice.tone === 'ok'
                ? 'bg-[#0e1f17] border-emerald-500/60 text-emerald-300'
                : notice.tone === 'err'
                ? 'bg-[#221015] border-red-500/60 text-red-300'
                : 'bg-[#101520] border-[#2e3b52] text-slate-200'
            }`}
          >
            {notice.text}
          </div>
        )}
      </div>
    </div>
  );
};
