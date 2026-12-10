import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  Car,
  ChevronDown,
  BookOpen as BookIcon,
  ChevronUp,
  CloudRain,
  Compass,
  Crosshair,
  Database,
  DoorOpen,
  Globe,
  Hammer,
  Map as MapIcon,
  Moon,
  Music,
  Navigation2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  Sparkles,
  Store,
  Sun,
  Swords,
  Users,
  Volume2,
  VolumeX,
  Waypoints,
  Zap,
} from 'lucide-react';
import {
  AiDoctrine,
  BATTLE_ITEMS,
  BattleEnemyState,
  BattleLogEntry,
  BattleUnitTurnRef,
  DEFAULT_PLAYER_OBJECT_ID,
  SquadMemberState,
  WeaponKind,
  addItemToMember,
  computeAttackPreview,
  computeHealAmount,
  createInitialSquad,
  createMissionEnemyPack,
  createSmallEnemyPack,
  createTestEnemyPack,
  getWeaponDef,
  removeItemFromMember,
  rollAttackOutcome,
  transferItemBetweenMembers,
} from '../engine/battleSystem';
import { BattleVfxController, createBattleVfxController } from '../engine/battleVfx';
import {
  LootDropController,
  LootDropPayload,
  createLootDropSystem,
} from '../engine/lootDropSystem';
import { createMarsLightingRig } from '../engine/dayNightCycle';
import { applyFogOfWarShader, createFogOfWarSystem } from '../engine/fogOfWar';
import { CustomCavePlacement } from '../engine/caveBlueprint';
import {
  BiomeId,
  BANK_OBJECT_ID,
  BuiltChunk,
  CHUNK_SIZE,
  CHUNK_VIEW_RADIUS,
  InteractiveProp,
  MISSION_BOARD_OBJECT_ID,
  buildVoxelChunk,
  getActiveEcosystem,
  getActiveWaterIndex,
  getAllCaveDescriptors,
  getGroundWorldY,
  sampleWorldTile,
  setActiveCaveId,
  setActiveMapEdits,
  setActiveWorldMap,
} from '../engine/openWorld';
import {
  acceptMission,
  activeMissions,
  applyMissionDefeatPenalty,
  availableMissions,
  BankState,
  BANK_VAULT_CAPACITY,
  cancelMission,
  completeMission,
  computeSquadPower,
  createInitialBank,
  createInitialMissionBoard,
  difficultyFromPower,
  failMission,
  isMissionComplete,
  MISSION_BOARD_CAPACITY,
  Mission,
  MissionBoardState,
  missionEnemyDown,
  missionFromTemplate,
  missionGenLog,
  missionLog,
  missionZoneReached,
  QuestContext,
  injectCampaignMissions,
  tickMissionBoard,
  vaultAdd,
  vaultRemove,
} from '../engine/missionSystem';
import {
  EMPTY_FLAGS,
  FLAGS,
  QuestFlags,
  normalizeFlags,
  setFlag,
  questLog,
} from '../engine/questFlags';
import { inferPlacementRole } from '../engine/scenarioAssetSupport';
import {
  AssetV4Blueprint,
  compileV4Blueprint,
  disposeCompiledV4Asset,
} from '../engine/v4MeshEngine';
import { QuestJournalModal } from './QuestJournalModal';
import { CampaignEndingModal } from './CampaignEndingModal';
import { CutsceneOverlay } from './CutsceneOverlay';
import {
  CutsceneCommand,
  CutsceneOverlayState,
  CutsceneRuntime,
  CutsceneScript,
  CutsceneStep,
  createCutsceneRuntime,
  cutsceneLog,
  enterStep,
  stepDurationMs,
} from '../engine/cutsceneSystem';
import { getCutscene } from '../data/cutscenes';
import { CAMPAIGN_MISSIONS, FIXED_MISSIONS, MISSION_ZONES } from '../data/missions';
import { DialogueModal } from './DialogueModal';
import { EffectRequest, DialogueEvalContext } from '../engine/dialogueSystem';
import { getDialogueTree } from '../data/dialogues';
import {
  ALL_WEATHER_TYPES,
  getPlanetEcosystem,
  WEATHER_META,
  WeatherType,
} from '../engine/planetEcosystems';
import { createGouraudWaterMaterial } from '../engine/waterSystem';
import { createWeatherSystem } from '../engine/weatherSystem';
import { generateNewPlanetMap } from '../engine/worldMapManager';
import { ACTIVE_SCENARIO, applyPlacementsToMap, getScenarioUiTheme } from '../engine/scenarioPack';
import { isStudioPreview } from '../scenarios/loader';
import { listThemePacks } from '../engine/themePacks';
import {
  DEFAULT_WORLD_MAP,
  ROAD_TYPE_META,
  RoadInfrastructureHandle,
  RoadPath,
  RoadPoint,
  RoadType,
  RoadUtilityParams,
  WorldMapData,
  buildRoadInfrastructureGroup,
  cloneWorldMap,
} from '../engine/roadNetwork';
import { subscribeCustomBlueprints } from '../engine/customVoxelRegistry';
import { InteriorBlueprint, resolveBuildingInterior } from '../engine/interiorSystem';
import { createLivingActorWorldController } from '../engine/livingActorRuntime';
import { generateAiBossMission, isAiConfigured } from '../engine/missionAi';
import { BillboardActor, createBillboardActor } from '../engine/spriteCharacters';
import { createGouraudMaterial, paintGeometryGouraud } from '../engine/gouraudPolyEngine';
import { MicroVoxelRig, OBJECT_DATABASE, createMicroVoxelRig, hasProjectAsset } from '../engine/voxelObjectCatalog';
import { getAllV4Assets, getV4Asset, subscribeV4Assets } from '../engine/v4AssetStore';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';
import {
  MaterialStock,
  applyMaterialDelta,
  canAffordRecipe,
  createInitialMaterialStock,
  createInitialUnlockedBlueprints,
  getActiveCraftBlueprints,
  getScrapYield,
} from '../engine/craftingEngine';
import {
  EngineSaveData,
  EngineSaveSlotId,
  EngineSaveSlotMeta,
  GraphicsSettings,
  clearActiveSessionSlot,
  deleteEngineSlot,
  listEngineSaveSlots,
  loadEngineSlot,
  loadGraphicsSettings,
  saveEngineSlot,
  saveGraphicsSettings,
  saveLastPlayerPos,
  setActiveSessionSlot,
  shadowQualityToMapSize,
} from '../engine/systemSettings';
import { loadAiSettings, saveAiSettings, type AiSettings } from '../engine/aiSettings';
import { colorForHeight } from '../engine/mapColors';
import {
  BAR_FACILITY,
  ColonyFacilityDef,
  PRIMARY_COLONY_FACILITIES,
  TRAINING_COURSES,
  applyTrainingCourse,
  createRecruitFromCandidate,
  getActiveBarFacility,
  getActiveCurrencyUnit,
  getActiveRecruitHub,
  getFacilityForBuilding,
  getFacilityForObjectId,
  isBarBuilding,
  type RecruitCandidate,
} from '../engine/colonyFacilities';
import { BattleOverlayHud, BattlePlayerMode } from './BattleOverlayHud';
import { BankVaultModal } from './BankVaultModal';
import { BigMapOverlay } from './BigMapOverlay';
import { BuildingInteriorView } from './BuildingInteriorView';
import { CavePainterDraft, CavePainterModal } from './CavePainterModal';
import { ColonyFacilityModal } from './ColonyFacilityModal';
import { MissionBoardModal } from './MissionBoardModal';
import { ObjectDatabaseView } from './ObjectDatabaseView';
import { RoadBuilderPanel } from './RoadBuilderPanel';
import { SquadGroupModal, SquadModalTab } from './SquadGroupModal';
import { SystemMenuModal } from './SystemMenuModal';
import { WorldMapEditor2D } from './WorldMapEditor2D';
import { NewMapGeneratorModal } from './NewMapGeneratorModal';
import { getCampaignBoot, getCampaignBootMap, getCampaignBootName } from '../engine/campaignBoot';

const _camTarget = new THREE.Vector3();
const _playerVec = new THREE.Vector3();
const _muzzlePos = new THREE.Vector3();
const _sunDirVec = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();

/**
 * Ketinggian permukaan halus (bilinear) di posisi apa pun — memuluskan
 * transisi antar tile sehingga player tidak "tersendar-sendar" di tepian
 * step voxel atau tenggelam saat turun.
 */
function sampleSmoothGroundY(x: number, z: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = Math.min(1, Math.max(0, x - x0));
  const fz = Math.min(1, Math.max(0, z - z0));
  const h00 = sampleWorldTile(x0, z0).height;
  const h10 = sampleWorldTile(x0 + 1, z0).height;
  const h01 = sampleWorldTile(x0, z0 + 1).height;
  const h11 = sampleWorldTile(x0 + 1, z0 + 1).height;
  const h =
    h00 * (1 - fx) * (1 - fz) +
    h10 * fx * (1 - fz) +
    h01 * (1 - fx) * fz +
    h11 * fx * fz;
  return getGroundWorldY(h);
}
const _spriteTint = new THREE.Color();

interface VoxelMarsViewportProps {
  language: Language;
  onToggleLanguage: () => void;
  energy: number;
  maxEnergy: number;
  scrapCount: number;
  onEnergyDelta: (delta: number) => void;
  onCreditsDelta?: (delta: number) => void;
  onCollectProp: (prop: InteractiveProp) => void;
  onOpenWorkbench: () => void;
  /** Customized main character: display name (defaults to Tom Vance). */
  initialPlayerName?: string;
  /** Customized main character low-poly model id (defaults to chr_miner_yellow). */
  initialPlayerObjectId?: string;
  /** Skill overrides for the main character (kept unless [Reset Skill] was pressed). */
  initialPlayerSkills?: Partial<Record<import('../engine/battleSystem').SkillKey, number>>;
  /** When set, automatically loads this engine save slot right after mount (title screen continue). */
  autoLoadSlot?: EngineSaveSlotId;
  /** Uji peta cepat: mulai langsung dari posisi ini (skip Title/karakter). */
  initialPlayerPos?: { x: number; z: number; yaw?: number } | null;
  /** Dipanggil saat pemain memilih "Mulai Ulang" — kembali ke layar judul. */
  onExitToTitle?: () => void;
  /** Studio preview: jangan menulis ke slot simpanan / marker sesi pemain. */
  disablePersistence?: boolean;
  /** Peta proyek aktif dari UniversalGameStudio (prioritas tertinggi saat dimuat). */
  externalWorldMap?: WorldMapData;
  /** Aset 3D V4 proyek/tema aktif — dipakai untuk merender NPC skenario dengan aset sungguhan. */
  externalAssets?: AssetV4Blueprint[];
  /** Jumlah karakter awal (1 = mulai solo dengan karakter utama, rekrut anggota lain di Bar/Tavern/Guild). */
  initialStartingSquadSize?: 1 | 2 | 3;
  /** True saat dirender di dalam panel Preview ForgeCraft Studio (sembunyikan header legacy Red Shaft). */
  studioMode?: boolean;
  /** True saat diluncurkan lewat Launch Game (mode pemain bersih tanpa tombol dev/debug). */
  launchMode?: boolean;
}

const BIOME_LABELS: Record<BiomeId, { id: string; en: string }> = {
  colony: { id: 'Koloni Primus', en: 'Primus Colony' },
  dunes: { id: 'Bukit Pasir Mars', en: 'Mars Dunes' },
  cave: { id: 'Gua & Tambang Mars', en: 'Mars Cave' },
};

function formatMarsClock(hoursFloat: number): string {
  const h = Math.floor(hoursFloat) % 24;
  const m = Math.floor((hoursFloat - Math.floor(hoursFloat)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const VoxelMarsViewport: React.FC<VoxelMarsViewportProps> = ({
  language,
  onToggleLanguage,
  energy,
  maxEnergy,
  scrapCount,
  onEnergyDelta,
  onCreditsDelta,
  onCollectProp,
  onOpenWorkbench,
  initialPlayerName,
  initialPlayerObjectId,
  initialPlayerSkills,
  autoLoadSlot,
  initialPlayerPos,
  onExitToTitle,
  disablePersistence,
  externalWorldMap,
  initialStartingSquadSize,
  studioMode,
  launchMode,
}) => {
  const [devTab, setDevTab] = useState<'WORLD' | 'EDITOR_2D' | 'DATABASE'>('WORLD');
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(soundFX.enabled);
  const [musicEnabled, setMusicEnabled] = useState<boolean>(soundFX.musicEnabled);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  // Live screen-space positions of battle units, projected each frame for the overhead healthbars.
  const battleScreenRef = useRef<Record<string, { x: number; y: number; visible: boolean }>>({});
  // FPS meter (diupdate langsung via ref dari render loop — tanpa re-render React)
  const fpsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fpsTextRef = useRef<HTMLDivElement | null>(null);

  // --- QUEST TIER A: flag cerita + riwayat misi selesai (dipersist ke save) ---
  const [questFlags, setQuestFlags] = useState<QuestFlags>(EMPTY_FLAGS);
  const questFlagsRef = useRef<QuestFlags>(EMPTY_FLAGS);
  const [completedMissionIds, setCompletedMissionIds] = useState<string[]>([]);
  const completedMissionIdsRef = useRef<string[]>([]);

  // --- QUEST TIER B: dialog NPC aktif (id pohon dialog) ---
  const [activeDialogueId, setActiveDialogueId] = useState<string | null>(null);
  const activeDialogueRef = useRef<string | null>(null);
  activeDialogueRef.current = activeDialogueId;

  // Warn once when scenario NPCs fall back to a default runtime model.
  const scenarioNpcWarnRef = useRef(false);

  // --- QUEST TIER C: jurnal + ending kampanye ---
  const [journalOpen, setJournalOpen] = useState(false);
  const journalOpenRef = useRef(false);
  journalOpenRef.current = journalOpen;
  const [endingOpen, setEndingOpen] = useState(false);
  const endingShownRef = useRef(false);

  // --- CUTSCENE: overlay + runtime (script data di src/data/cutscenes.ts) ---
  const [cutsceneState, setCutsceneState] = useState<CutsceneOverlayState | null>(null);
  const cutsceneActiveRef = useRef(false);
  const cutsceneRuntimeRef = useRef<CutsceneRuntime | null>(null);
  const cutsceneDialogueRef = useRef<string | null>(null);
  const livingControllerRef = useRef<ReturnType<
    typeof createLivingActorWorldController
  > | null>(null);

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [currentBiome, setCurrentBiome] = useState<BiomeId>('colony');
  // HUD theme dari skenario aktif (Mars default; tema lain menurunkan sendiri).
  const uiTheme = getScenarioUiTheme();
  // Launch campaign (/launch?campaign=...) = mode main murni: tanpa fast travel
  // & tombol dev. Preview studio/dev: quick-nav dari zona skenario (AI).
  const isLaunchedCampaign = Boolean(launchMode) || getCampaignBoot() !== null;
  const scenarioZones = (ACTIVE_SCENARIO?.zones ?? []).slice(0, 6);
  const bootSpawn = initialPlayerPos
    ? { x: Math.round(initialPlayerPos.x), z: Math.round(initialPlayerPos.z) }
    : externalWorldMap?.spawnPoint ?? ACTIVE_SCENARIO?.spawn ?? { x: 0, z: 0 };
  const [coords, setCoords] = useState<{ x: number; z: number }>(bootSpawn);
  const [timeOfDay, setTimeOfDay] = useState<number>(16.6);
  const [timeSpeed, setTimeSpeed] = useState<number>(1);
  const [graphics, setGraphics] = useState<GraphicsSettings>(() => loadGraphicsSettings());
  const aoEnabled = graphics.aoEnabled;
  const lampEnabled = graphics.lampEnabled;
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => loadAiSettings());
  const handleUpdateAiSettings = useCallback((next: AiSettings) => {
    setAiSettings(next);
    saveAiSettings(next);
  }, []);
  const [systemMenuOpen, setSystemMenuOpen] = useState<boolean>(false);
  const [saveSlots, setSaveSlots] = useState<Record<EngineSaveSlotId, EngineSaveSlotMeta | null>>(() =>
    listEngineSaveSlots()
  );
  const [squadCount, setSquadCount] = useState<number>(3);
  const [nearbyProp, setNearbyProp] = useState<InteractiveProp | null>(null);
  const [webglLost, setWebglLost] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [activeCaveId, setActiveCaveIdUi] = useState<string | null>(null);

  // Multi-Planet World Map State (auto-restores last active map on browser refresh!)
  const [worldMap, setWorldMap] = useState<WorldMapData>(() => {
    if (externalWorldMap) {
      return externalWorldMap;
    }
    const campaignMap = getCampaignBootMap();
    if (campaignMap) {
      campaignMap.id = `map_campaign_${getCampaignBootName()}`;
      return campaignMap;
    }
    if (ACTIVE_SCENARIO?.world) {
      const w = ACTIVE_SCENARIO.world;
      const map = generateNewPlanetMap({
        name: ACTIVE_SCENARIO.title.id,
        ecosystem: w.ecosystem,
        seed: w.seed ?? 1337,
        terrainPreset: w.terrainPreset ?? 'balanced',
        waterPreset: w.waterPreset ?? 'ponds',
        weather: 'clear',
        includeStarterBase: w.includeDefaultColony ?? true,
        includeStarterActors: false,
      });
      if (typeof w.seaLevel === 'number') map.seaLevel = w.seaLevel;
      if (ACTIVE_SCENARIO.spawn) map.spawnPoint = { ...ACTIVE_SCENARIO.spawn };
      map.id = `map_scenario_${ACTIVE_SCENARIO.id}`;
      return applyPlacementsToMap(ACTIVE_SCENARIO, map);
    }
    return cloneWorldMap(DEFAULT_WORLD_MAP);
  });
  const [mapManagerOpen, setMapManagerOpen] = useState<boolean>(false);
  const [nearbyRover, setNearbyRover] = useState<{ id: string; label: string } | null>(null);
  const [drivingRoverUi, setDrivingRoverUi] = useState<{
    id: string;
    speedKmh: number;
    boost: boolean;
  } | null>(null);
  // Drag-to-steer virtual joystick for the Rover: the initial press point is the stick
  // center; steering vector scales with distance from that origin (mouse + touch).
  const roverStickRef = useRef<{ x: number; z: number }>({ x: 0, z: 0 });
  const roverStickActive = useRef(false);
  const roverDragSteer = useRef(false);
  const roverDragOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const roverDragPointerId = useRef<number | null>(null);
  const roverDragMoved = useRef(false);
  const roverDragMode = useRef<'rover' | 'foot'>('rover');
  const stickRunRef = useRef(false);
  const recruitCounterRef = useRef(0);
  const rebuildSquadActorsRef = useRef<(() => void) | null>(null);
  const [buildMode, setBuildMode] = useState<boolean>(false);
  const [buildSubTab, setBuildSubTab] = useState<'ROAD' | 'CAVE'>('ROAD');
  const [draftPoints, setDraftPoints] = useState<RoadPoint[]>([]);
  const [brushType, setBrushType] = useState<RoadType>('concrete_highway');
  const [brushParams, setBrushParams] = useState<RoadUtilityParams>(() => ({
    ...ROAD_TYPE_META.concrete_highway.defaultParams,
  }));
  const [selectedRoadId, setSelectedRoadId] = useState<string | null>(null);
  const [cavePainterOpen, setCavePainterOpen] = useState<boolean>(false);
  const [editingCave, setEditingCave] = useState<CustomCavePlacement | null>(null);
  const [pendingCaveDraft, setPendingCaveDraft] = useState<CavePainterDraft | null>(null);

  // Customized main character (chosen on the title screen). Stays stable for the
  // whole session so restarting the engine keeps the same player model.
  const playerBootRef = useRef({
    name: initialPlayerName,
    objectId: initialPlayerObjectId ?? DEFAULT_PLAYER_OBJECT_ID,
    skills: initialPlayerSkills,
  });

  // Squad Roster, Crafting Materials, Blueprints & Turn-Based 2.5D Battle System State
  const [squad, setSquad] = useState<SquadMemberState[]>(() => {
    const sc = ACTIVE_SCENARIO;
    let playerObjectId = playerBootRef.current.objectId;
    let companionObjectIds: string[] | undefined;

    // Resolve desired starting squad size (default 1 = solo protagonist in ForgeCraft 3D / themed campaigns)
    const desiredSize = Math.max(
      1,
      Math.min(
        3,
        initialStartingSquadSize ?? sc?.squad?.startingSize ?? (externalWorldMap ? 1 : 1)
      )
    );

    if (desiredSize === 1) {
      // Mulai dengan 1 karakter utama (solo) — rekan lain direkrut di Bar/Tavern/Guild campaign!
      companionObjectIds = [];
    } else if (sc?.squad?.companionObjectIds && sc.squad.companionObjectIds.length > 0) {
      companionObjectIds = sc.squad.companionObjectIds.slice(0, desiredSize - 1);
    } else if (sc && (sc.themeId || sc.squad || sc.npcs?.length || (sc.world && sc.world.ecosystem !== 'mars'))) {
      const blob = JSON.stringify({ n: sc.npcs ?? [], m: sc.missions ?? [], c: sc.cutscenes ?? [], pl: sc.placements ?? [] });
      const themePack =
        (sc.themeId ? listThemePacks().find((p) => p.id === sc.themeId) : undefined) ??
        listThemePacks().find((p) => blob.includes(`${p.id}_`)) ??
        (sc.world && sc.world.ecosystem !== 'mars'
          ? listThemePacks()
              .filter((p) => p.id !== 'mars' && p.objects.some((o) => o.category === 'character'))
              .sort((a, b) => b.objects.length - a.objects.length)[0]
          : undefined);
      if (themePack && themePack.id !== 'mars' && themePack.objects.some((o) => o.category === 'character')) {
        const chars = themePack.objects.filter((o) => o.category === 'character');
        const heroObj = sc.squad?.playerObjectId
          ? { id: sc.squad.playerObjectId }
          : chars.find(
              (o) =>
                o.role === 'hero' ||
                /hero|protagonis|utama|serdadu|arvn|pow|tahanan|kabur|penyelamat|bayaran|mercenary/i.test(
                  `${o.nameEn} ${o.descriptionEn} ${o.nameId ?? ''} ${o.descriptionId ?? ''}`
                )
            ) ?? chars[0];
        if (!chars.some((c) => c.id === playerObjectId) && heroObj) playerObjectId = heroObj.id;

        const civ = chars.filter((o) => o.id !== playerObjectId && o.role !== 'enemy').map((o) => o.id);
        companionObjectIds = civ.slice(0, desiredSize - 1);
      } else {
        const projectLiving = getAllV4Assets()
          .filter((a) => (a.category === 'character' || a.category === 'creature') && a.id !== playerObjectId)
          .map((a) => a.id);
        companionObjectIds = projectLiving.slice(0, desiredSize - 1);
      }
    }

    return createInitialSquad({
      playerName: playerBootRef.current.name,
      playerObjectId,
      companionObjectIds,
      playerSkills: playerBootRef.current.skills,
    });
  });
  const [squadModalOpen, setSquadModalOpen] = useState<boolean>(false);
  const [squadModalTab, setSquadModalTab] = useState<SquadModalTab>('roster');
  const [activeFacility, setActiveFacility] = useState<ColonyFacilityDef | null>(null);
  const [materials, setMaterials] = useState<MaterialStock>(() => createInitialMaterialStock());
  const [unlockedBlueprints, setUnlockedBlueprints] = useState<string[]>(() =>
    createInitialUnlockedBlueprints()
  );
  const [battleActive, setBattleActive] = useState<boolean>(false);
  const [battleOutcome, setBattleOutcome] = useState<'active' | 'victory' | 'defeat'>('active');
  const [battleEnemies, setBattleEnemies] = useState<BattleEnemyState[]>(() =>
    createTestEnemyPack(bootSpawn.x + 12, bootSpawn.z)
  );
  const [battleRound, setBattleRound] = useState<number>(1);
  const [activeTurn, setActiveTurn] = useState<BattleUnitTurnRef | null>(null);
  const [playerBattleMode, setPlayerBattleMode] = useState<BattlePlayerMode>('attack');
  const [battleLogs, setBattleLogs] = useState<BattleLogEntry[]>([]);
  const [autoEndCountdown, setAutoEndCountdown] = useState<number | null>(null);
  const [autoBattle, setAutoBattle] = useState<boolean>(false);
  const [battleIdleCountdown, setBattleIdleCountdown] = useState<number | null>(null);
  const [isCameraPanned, setIsCameraPanned] = useState<boolean>(false);

  // Mission Board + Bank Deposit (Mars Saga economy loop)
  const [missionBoard, setMissionBoard] = useState<MissionBoardState>(() =>
    createInitialMissionBoard(Date.now(), 1)
  );
  const [bankVault, setBankVault] = useState<BankState>(() => createInitialBank());
  const [missionModalOpen, setMissionModalOpen] = useState<boolean>(false);
  const [bankModalOpen, setBankModalOpen] = useState<boolean>(false);
  const [bigMapOpen, setBigMapOpen] = useState<boolean>(false);
  const [nearbyBuilding, setNearbyBuilding] = useState<{
    buildingKey: string;
    objectId: string;
    label: string;
    special?: 'mission_board' | 'bank';
  } | null>(null);
  const [activeBuildingInterior, setActiveBuildingInterior] = useState<{
    buildingKey: string;
    objectId: string;
  } | null>(null);
  const [, setCustomObjTick] = useState<number>(0);

  useEffect(() => subscribeCustomBlueprints(() => setCustomObjTick((t) => t + 1)), []);
  useEffect(
    () =>
      subscribeV4Assets(() => {
        setCustomObjTick((t) => t + 1);
        rebuildMapWorldRef.current?.(worldMapRef.current);
      }),
    []
  );

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const timeOfDayRef = useRef(timeOfDay);
  const timeSpeedRef = useRef(timeSpeed);
  const lampRef = useRef(lampEnabled);
  const graphicsRef = useRef(graphics);
  graphicsRef.current = graphics;
  const aoRef = useRef(aoEnabled);
  aoRef.current = aoEnabled;
  const systemMenuOpenRef = useRef(systemMenuOpen);
  systemMenuOpenRef.current = systemMenuOpen;
  const activeFacilityRef = useRef(activeFacility);
  activeFacilityRef.current = activeFacility;
  const materialsRef = useRef(materials);
  materialsRef.current = materials;
  const unlockedBlueprintsRef = useRef(unlockedBlueprints);
  unlockedBlueprintsRef.current = unlockedBlueprints;
  const collectedPropsRef = useRef<Set<string>>(new Set());
  const syncCollectedPropsVisibilityRef = useRef<(() => void) | null>(null);
  const applyLiveGraphicsRef = useRef<(() => void) | null>(null);
  const squadCountRef = useRef(squadCount);
  const energyRef = useRef(energy);
  const maxEnergyRef = useRef(maxEnergy);
  const langRef = useRef(language);
  const worldMapRef = useRef(worldMap);
  const buildModeRef = useRef(buildMode);
  const buildSubTabRef = useRef(buildSubTab);
  const pendingCaveDraftRef = useRef<CavePainterDraft | null>(pendingCaveDraft);
  const placePendingCaveRef = useRef<((wx: number, wz: number) => void) | null>(null);
  const draftPointsRef = useRef(draftPoints);
  const brushWidthRef = useRef(brushParams.width);
  const rebuildMapWorldRef = useRef<((data: WorldMapData) => void) | null>(null);
  const toggleRoverDriveRef = useRef<(() => void) | null>(null);
  const exitRoverRef = useRef<(() => void) | null>(null);
  const mapManagerOpenRef = useRef<boolean>(false);
  mapManagerOpenRef.current = mapManagerOpen;
  const refreshDraftPreviewRef = useRef<(() => void) | null>(null);
  const commitDraftRef = useRef<(() => void) | null>(null);
  const activeCaveIdRef = useRef<string | null>(null);
  const setCaveModeBridgeRef = useRef<((caveId: string | null) => void) | null>(null);

  const squadRef = useRef(squad);
  const squadModalOpenRef = useRef(squadModalOpen);
  const battleActiveRef = useRef(battleActive);
  const battleOutcomeRef = useRef(battleOutcome);
  const battleEnemiesRef = useRef(battleEnemies);
  const activeTurnRef = useRef(activeTurn);
  const playerBattleModeRef = useRef(playerBattleMode);
  const autoBattleRef = useRef(autoBattle);
  const activeBuildingInteriorRef = useRef(activeBuildingInterior);
  const nearbyBuildingRef = useRef(nearbyBuilding);
  const turnQueueRef = useRef<BattleUnitTurnRef[]>([]);
  const turnIdxRef = useRef<number>(0);
  const battleRoundRef = useRef<number>(1);
  const aiTimerRef = useRef<number | null>(null);
  const battleCooldownUntilRef = useRef<number>(0);
  // Throttle toast pengingat "keluar Rover dulu" saat musuh dekat (5 dtk sekali).
  const roverHintCooldownUntilRef = useRef<number>(0);
  const battleVfxRef = useRef<BattleVfxController | null>(null);
  const lootSystemRef = useRef<LootDropController | null>(null);

  // Mission board / bank live refs + engine-side counters
  const missionBoardRef = useRef(missionBoard);
  missionBoardRef.current = missionBoard;
  const bankRef = useRef(bankVault);
  bankRef.current = bankVault;
  const missionSolRef = useRef<number>(1);
  const missionModalOpenRef = useRef(missionModalOpen);
  missionModalOpenRef.current = missionModalOpen;
  const bankModalOpenRef = useRef(bankModalOpen);
  bankModalOpenRef.current = bankModalOpen;
  const bigMapOpenRef = useRef(bigMapOpen);
  bigMapOpenRef.current = bigMapOpen;
  const parkedEnemiesRef = useRef<BattleEnemyState[]>([]);
  const missionsHookRef = useRef<{
    onEnemyDown: (uids: string[], objectIds: string[]) => void;
    onDefeat: (battleUids: string[]) => void;
  } | null>(null);

  useEffect(() => {
    saveGraphicsSettings(graphics);
    applyLiveGraphicsRef.current?.();
  }, [graphics]);

  // Per-unit tactical coordinates & targets inside the 3D scene. These maps are
  // keyed by the member's REAL id (recruits get dynamic ids like
  // `recruit_scout_1`), so battle formation, follower pathing and overhead
  // nameplates work for any roster produced by recruiting / dismissing crew.
  type SquadPosMap = Record<string, { x: number; z: number; yaw: number }>;
  type SquadTargetMap = Record<string, { x: number; z: number }>;
  const squadPosRef = useRef<SquadPosMap>({
    player: { x: bootSpawn.x, z: bootSpawn.z, yaw: 0 },
  });
  const squadBattleTargetRef = useRef<SquadTargetMap>({
    player: { x: bootSpawn.x, z: bootSpawn.z },
  });
  const rebuildSquadPositions = useCallback(() => {
    const anchorX = lastPlayerPosRef.current?.x ?? bootSpawn.x;
    const anchorZ = lastPlayerPosRef.current?.z ?? bootSpawn.z;
    const yaw = squadPosRef.current.player?.yaw ?? 0;
    const pos: SquadPosMap = {};
    const tgt: SquadTargetMap = {};
    squadRef.current.forEach((m, idx) => {
      if (idx === 0) {
        pos[m.id] = { x: anchorX, z: anchorZ, yaw };
      } else {
        pos[m.id] = { x: anchorX - 1, z: anchorZ - (idx === 2 ? 1 : 0), yaw };
      }
      tgt[m.id] = { x: pos[m.id].x, z: pos[m.id].z };
    });
    squadPosRef.current = pos;
    squadBattleTargetRef.current = tgt;
  }, []);

  // Action bridge refs called from WebGL input handlers
  const startBattleRef = useRef<((anchorX: number, anchorZ: number, respawnPack: boolean) => void) | null>(null);
  const playerAttackRef = useRef<((enemyUid: string) => void) | null>(null);
  const playerMoveTileRef = useRef<((tx: number, tz: number) => void) | null>(null);
  const endPlayerTurnRef = useRef<(() => void) | null>(null);
  const triggerUnitAttackRef = useRef<
    ((side: 'squad' | 'enemy', id: string, yaw: number, weaponKind: WeaponKind) => THREE.Vector3 | null) | null
  >(null);
  const triggerUnitDefenseRef = useRef<
    ((id: string, kind: 'block' | 'dodge', attackFromYaw: number) => void) | null
  >(null);

  const targetYawRef = useRef(Math.PI / 4);
  const targetZoomRef = useRef(18.5);
  const targetPanOffsetRef = useRef<{ x: number; z: number }>({ x: 0, z: 0 });
  const currentPanOffsetRef = useRef<{ x: number; z: number }>({ x: 0, z: 0 });
  const teleportQueueRef = useRef<{ x: number; z: number } | null>(null);
  const lastPlayerPosRef = useRef<{ x: number; z: number }>({
    x: bootSpawn.x,
    z: bootSpawn.z,
  });
  const editorCenterRef = useRef<{ x: number; z: number }>({
    x: bootSpawn.x,
    z: bootSpawn.z,
  });
  const openEditor2DRef = useRef<(() => void) | null>(null);

  const callbacksRef = useRef({
    onEnergyDelta,
    onCreditsDelta,
    onCollectProp,
    onOpenWorkbench,
  });
  callbacksRef.current = { onEnergyDelta, onCreditsDelta, onCollectProp, onOpenWorkbench };

  const handleLootPickupRef = useRef<(payload: LootDropPayload) => void>(() => {});
  handleLootPickupRef.current = (payload: LootDropPayload) => {
    if (payload.kind === 'credits') {
      soundFX.playCoinPickup();
      setSquad((prev) => {
        const next = prev.map((m, idx) =>
          idx === 0 ? { ...m, credits: m.credits + payload.amount } : m
        );
        squadRef.current = next;
        return next;
      });
      callbacksRef.current.onCreditsDelta?.(payload.amount);
      setToastMsg(
        langRef.current === 'id'
          ? `+${payload.amount} CR (Kredit Mars diambil)`
          : `+${payload.amount} CR picked up`
      );
    } else if (payload.kind === 'weapon') {
      soundFX.playWeaponPickup();
      setSquad((prev) => {
        const next = addItemToMember(prev, 'player', payload.weaponId, 1);
        squadRef.current = next;
        return next;
      });
      const label = langRef.current === 'id' ? payload.nameId : payload.nameEn;
      setToastMsg(
        langRef.current === 'id'
          ? `Senjata diambil: ${label} (+1 ke Inventori)`
          : `Weapon picked up: ${label} (+1 to Inventory)`
      );
    } else {
      soundFX.playWeaponPickup();
      setSquad((prev) => {
        const next = addItemToMember(prev, 'player', payload.itemId, 1);
        squadRef.current = next;
        return next;
      });
      const label = langRef.current === 'id' ? payload.nameId : payload.nameEn;
      setToastMsg(
        langRef.current === 'id'
          ? `Item diambil: ${label}`
          : `Item picked up: ${label}`
      );
    }
  };

  // Drive adaptive procedural background music based on current mode / biome / battle state
  useEffect(() => {
    if (devTab !== 'WORLD') {
      soundFX.setMusicMode('none');
      return;
    }
    if (battleActive && battleOutcome === 'active') {
      soundFX.setMusicMode('battle');
    } else if (activeCaveId !== null || currentBiome === 'cave') {
      soundFX.setMusicMode('cave');
    } else {
      soundFX.setMusicMode('explore');
    }
  }, [devTab, battleActive, battleOutcome, activeCaveId, currentBiome]);

  useEffect(() => {
    return () => {
      soundFX.setMusicMode('none');
    };
  }, []);

  useEffect(() => {
    timeOfDayRef.current = timeOfDay;
  }, [timeOfDay]);

  useEffect(() => {
    timeSpeedRef.current = timeSpeed;
  }, [timeSpeed]);

  useEffect(() => {
    lampRef.current = graphics.lampEnabled;
  }, [graphics.lampEnabled]);

  useEffect(() => {
    squadCountRef.current = squadCount;
  }, [squadCount]);

  useEffect(() => {
    energyRef.current = energy;
  }, [energy]);

  useEffect(() => {
    maxEnergyRef.current = maxEnergy;
  }, [maxEnergy]);

  useEffect(() => {
    langRef.current = language;
  }, [language]);

  useEffect(() => {
    worldMapRef.current = worldMap;
    rebuildMapWorldRef.current?.(worldMap);
  }, [worldMap]);

  // Sinkronkan peta dari proyek (externalWorldMap) bila BERUBAH — mis. setelah
  // aksi AI (hapus jalan/objek, tambah jalan, dll.), edit peta 2D, atau impor.
  // Tanpa ini tampilan 3D/2.5D masih menampilkan peta lama.
  useEffect(() => {
    if (!externalWorldMap) return;
    setWorldMap(externalWorldMap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalWorldMap]);

  const handleSelectOrCreateMap = useCallback(
    (nextMap: WorldMapData) => {
      exitRoverRef.current?.();
      setCaveModeBridgeRef.current?.(null);
      setActiveBuildingInterior(null);
      setActiveFacility(null);
      setBuildMode(false);
      setWorldMap(nextMap);
      const sp = nextMap.spawnPoint ?? { x: 10, z: 10 };
      teleportQueueRef.current = { x: sp.x, z: sp.z };
      editorCenterRef.current = { x: sp.x, z: sp.z };
      lastPlayerPosRef.current = { x: sp.x, z: sp.z };
      soundFX.playCraft();
      const eco = getPlanetEcosystem(nextMap.ecosystem);
      setToastMsg(
        langRef.current === 'id'
          ? `Peta aktif: ${nextMap.name} (${eco.nameId})`
          : `Active Map: ${nextMap.name} (${eco.nameEn})`
      );
    },
    []
  );

  useEffect(() => {
    buildModeRef.current = buildMode;
    refreshDraftPreviewRef.current?.();
  }, [buildMode]);

  useEffect(() => {
    buildSubTabRef.current = buildSubTab;
    refreshDraftPreviewRef.current?.();
  }, [buildSubTab]);

  useEffect(() => {
    pendingCaveDraftRef.current = pendingCaveDraft;
    refreshDraftPreviewRef.current?.();
  }, [pendingCaveDraft]);

  useEffect(() => {
    draftPointsRef.current = draftPoints;
    refreshDraftPreviewRef.current?.();
  }, [draftPoints]);

  useEffect(() => {
    const sel = selectedRoadId ? worldMap.roads.find((r) => r.id === selectedRoadId) : null;
    brushWidthRef.current = sel ? sel.width : brushParams.width;
    refreshDraftPreviewRef.current?.();
  }, [brushParams.width, selectedRoadId, worldMap.roads]);

  squadRef.current = squad;
  squadModalOpenRef.current = squadModalOpen;
  battleActiveRef.current = battleActive;
  battleOutcomeRef.current = battleOutcome;
  battleEnemiesRef.current = battleEnemies;
  activeTurnRef.current = activeTurn;
  playerBattleModeRef.current = playerBattleMode;
  autoBattleRef.current = autoBattle;
  activeBuildingInteriorRef.current = activeBuildingInterior;
  nearbyBuildingRef.current = nearbyBuilding;

  const clearAiTimer = useCallback(() => {
    if (aiTimerRef.current !== null) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearAiTimer(), [clearAiTimer]);

  // =========================================================================
  // CUTSCENE — perintah dari engine data → aksi. Implementasi 3D (kamera,
  // spawn NPC, gerak) disediakan oleh viewport lewat ref agar runner tetap
  // dekat dengan state React (overlay, dialog).
  // =========================================================================
  const cutsceneHostRef = useRef<{
    camera: (x: number, z: number, zoom: number, ms: number) => void;
    cameraRelease: () => void;
    spawn: (id: string, objectId: string, x: number, z: number, rotY: number) => void;
    move: (id: string, x: number, z: number, ms: number) => void;
    despawn: (id: string) => void;
  } | null>(null);
  const cutsceneCommandRef = useRef<(cmd: CutsceneCommand) => void>(() => {});
  const cutsceneAdvanceRef = useRef<() => void>(() => {});

  const runCutsceneCommand = useCallback(
    (cmd: CutsceneCommand) => {
      const host = cutsceneHostRef.current;
      switch (cmd.type) {
        case 'overlay':
          setCutsceneState((prev) => ({ ...(prev ?? { fade: 0 }), ...cmd.state }));
          break;
        case 'camera':
          host?.camera(cmd.x, cmd.z, cmd.zoom, cmd.ms);
          break;
        case 'cameraRelease':
          host?.cameraRelease();
          break;
        case 'spawn':
          host?.spawn(cmd.id, cmd.objectId, cmd.x, cmd.z, cmd.rotY);
          break;
        case 'move':
          host?.move(cmd.id, cmd.x, cmd.z, cmd.ms);
          break;
        case 'despawn':
          host?.despawn(cmd.id);
          break;
        case 'dialogue':
          cutsceneDialogueRef.current = cmd.treeId;
          setActiveDialogueId(cmd.treeId);
          break;
        case 'flag': {
          const next = setFlag(questFlagsRef.current, cmd.flag, true);
          questFlagsRef.current = next;
          setQuestFlags(next);
          break;
        }
        case 'done':
          cutsceneActiveRef.current = false;
          cutsceneRuntimeRef.current = null;
          cutsceneDialogueRef.current = null;
          setCutsceneState(null);
          cutsceneLog('Selesai.');
          break;
      }
    },
    []
  );

  const advanceCutsceneStep = useCallback(() => {
    const rt = cutsceneRuntimeRef.current;
    if (!rt) return;
    const step: CutsceneStep | undefined = rt.script.steps[rt.index];
    if (!step) {
      runCutsceneCommand({ type: 'done' });
      return;
    }
    rt.elapsed = 0;
    enterStep(step).forEach(runCutsceneCommand);
    cutsceneLog(`Langkah ${rt.index + 1}/${rt.script.steps.length}: ${step.kind}`);
  }, [runCutsceneCommand]);

  const startCutscene = useCallback(
    (script: CutsceneScript) => {
      cutsceneLog(`Mulai "${script.id}" (${script.steps.length} langkah).`);
      cutsceneRuntimeRef.current = createCutsceneRuntime(script);
      cutsceneActiveRef.current = true;
      setCutsceneState({ fade: 0 });
      // Langkah pertama dijalankan langsung.
      const rt = cutsceneRuntimeRef.current;
      const step = rt.script.steps[0];
      if (step) {
        enterStep(step).forEach(runCutsceneCommand);
        cutsceneLog(`Langkah 1/${rt.script.steps.length}: ${step.kind}`);
      }
    },
    [runCutsceneCommand]
  );

  const skipCutscene = useCallback(() => {
    cutsceneLog('Dilewati pemain.');
    cutsceneActiveRef.current = false;
    cutsceneRuntimeRef.current = null;
    setCutsceneState(null);
    setActiveDialogueId(null);
    cutsceneDialogueRef.current = null;
    cutsceneHostRef.current?.cameraRelease();
  }, []);

  cutsceneCommandRef.current = runCutsceneCommand;
  cutsceneAdvanceRef.current = advanceCutsceneStep;

  const appendBattleLog = useCallback((text: string, tone: BattleLogEntry['tone']) => {
    setBattleLogs((prev) => [
      ...prev.slice(-14),
      { id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text, tone },
    ]);
  }, []);

  // =========================================================================
  // SQUAD GROUP MANAGEMENT HANDLERS (MARS SAGA INVENTORY, TRANSFER, DEV FREE)
  // =========================================================================
  const handleEquipWeapon = useCallback((memberId: SquadMemberState['id'], weaponId: string) => {
    setSquad((prev) => {
      const next = prev.map((m) => (m.id === memberId ? { ...m, equippedWeaponId: weaponId } : m));
      squadRef.current = next;
      return next;
    });
    if (battleActiveRef.current && memberId === 'player') {
      setPlayerBattleMode('attack');
    }
  }, []);

  const handleUseConsumable = useCallback(
    (memberId: SquadMemberState['id'], itemId: string, targetId?: SquadMemberState['id']) => {
      const def = BATTLE_ITEMS[itemId];
      if (!def || def.category !== 'item') return;
      const user = squadRef.current.find((m) => m.id === memberId);
      if (!user) return;
      const slot = user.inventory.find((s) => s.itemId === itemId);
      if (!slot || slot.qty <= 0) return;

      if (battleActiveRef.current && user.ap < def.apCost) {
        setToastMsg(langRef.current === 'id' ? 'AP tidak cukup!' : 'Not enough AP!');
        return;
      }

      const recipientId = targetId ?? memberId;
      const healAmt = computeHealAmount(def, user.skills.medical);

      const consumed = removeItemFromMember(squadRef.current, memberId, itemId, 1);
      const nextSquad = consumed.map((m) => {
        let updated = m;
        if (m.id === memberId && battleActiveRef.current) {
          updated = { ...updated, ap: Math.max(0, updated.ap - def.apCost) + def.bonusAp };
        }
        if (m.id === recipientId) {
          updated = {
            ...updated,
            hp: Math.min(updated.maxHp, updated.hp + healAmt),
            stunnedTurns: def.curesStun ? 0 : updated.stunnedTurns,
          };
        }
        return updated;
      });
      squadRef.current = nextSquad;
      setSquad(nextSquad);

      if (def.restoreEnergy > 0) {
        callbacksRef.current.onEnergyDelta(def.restoreEnergy);
      }

      const pos = squadPosRef.current[recipientId];
      if (pos) {
        const gy = getGroundWorldY(sampleWorldTile(Math.round(pos.x), Math.round(pos.z)).height);
        battleVfxRef.current?.spawnHealVfx(pos.x, gy, pos.z);
      }
      soundFX.playHeal();

      const itemName = langRef.current === 'id' ? def.nameId : def.nameEn;
      const targetName = squadRef.current.find((m) => m.id === recipientId)?.name ?? recipientId;
      if (battleActiveRef.current) {
        appendBattleLog(
          langRef.current === 'id'
            ? `${user.name} memakai ${itemName} pada ${targetName}${healAmt > 0 ? ` (+${healAmt} HP)` : ''}${
                def.bonusAp > 0 ? ` (+${def.bonusAp} AP)` : ''
              }`
            : `${user.name} used ${itemName} on ${targetName}${healAmt > 0 ? ` (+${healAmt} HP)` : ''}${
                def.bonusAp > 0 ? ` (+${def.bonusAp} AP)` : ''
              }`,
          'heal'
        );
      } else {
        setToastMsg(
          langRef.current === 'id'
            ? `${user.name} menggunakan ${itemName}${healAmt > 0 ? ` (+${healAmt} HP)` : ''}`
            : `${user.name} used ${itemName}${healAmt > 0 ? ` (+${healAmt} HP)` : ''}`
        );
      }
    },
    [appendBattleLog]
  );

  const handleTransferItem = useCallback(
    (fromId: SquadMemberState['id'], toId: SquadMemberState['id'], itemId: string) => {
      setSquad((prev) => {
        const next = transferItemBetweenMembers(prev, fromId, toId, itemId);
        squadRef.current = next;
        return next;
      });
    },
    []
  );

  const handleRemoveItem = useCallback((memberId: SquadMemberState['id'], itemId: string) => {
    setSquad((prev) => {
      const next = removeItemFromMember(prev, memberId, itemId, 1);
      squadRef.current = next;
      return next;
    });
  }, []);

  const handleGrantFreeItem = useCallback((memberId: SquadMemberState['id'], itemId: string) => {
    setSquad((prev) => {
      const next = addItemToMember(prev, memberId, itemId, 1);
      squadRef.current = next;
      return next;
    });
  }, []);

  const handleChangeDoctrine = useCallback(
    (memberId: SquadMemberState['id'], doctrine: AiDoctrine) => {
      setSquad((prev) => {
        const next = prev.map((m) => (m.id === memberId ? { ...m, aiDoctrine: doctrine } : m));
        squadRef.current = next;
        return next;
      });
    },
    []
  );

  const handleHealAllDev = useCallback(() => {
    setSquad((prev) => {
      const next = prev.map((m) => ({ ...m, hp: m.maxHp, ap: m.maxAp, stunnedTurns: 0 }));
      squadRef.current = next;
      return next;
    });
    setToastMsg(
      langRef.current === 'id' ? 'HP seluruh regu pulih 100%!' : 'All squad members restored to 100% HP!'
    );
  }, []);

  // =========================================================================
  // SCRAP SALVAGE, BLUEPRINT CRAFTING & SYSTEM MENU HANDLERS
  // =========================================================================
  const handleScrapItem = useCallback((memberId: SquadMemberState['id'], itemId: string) => {
    const member = squadRef.current.find((m) => m.id === memberId);
    const slot = member?.inventory.find((s) => s.itemId === itemId);
    if (!member || !slot || slot.qty <= 0) return;

    const yields = getScrapYield(itemId);
    setSquad((prev) => {
      const next = removeItemFromMember(prev, memberId, itemId, 1);
      squadRef.current = next;
      return next;
    });
    setMaterials((prev) => {
      const next = applyMaterialDelta(prev, yields, 1);
      materialsRef.current = next;
      return next;
    });
    soundFX.playCraft();
    const def = BATTLE_ITEMS[itemId];
    const itemName = def ? (langRef.current === 'id' ? def.nameId : def.nameEn) : itemId;
    setToastMsg(
      langRef.current === 'id'
        ? `${itemName} dibongkar menjadi bahan baku!`
        : `Scrapped ${itemName} into raw materials!`
    );
  }, []);

  const handleCraftBlueprint = useCallback(
    (blueprintId: string, targetMemberId: SquadMemberState['id']) => {
      const bp = getActiveCraftBlueprints().find((b) => b.id === blueprintId);
      if (!bp) return;
      if (!unlockedBlueprintsRef.current.includes(blueprintId)) return;
      if (!canAffordRecipe(materialsRef.current, bp.ingredients)) {
        setToastMsg(
          langRef.current === 'id' ? 'Bahan baku tidak mencukupi!' : 'Insufficient raw materials!'
        );
        return;
      }

      setMaterials((prev) => {
        const next = applyMaterialDelta(prev, bp.ingredients, -1);
        materialsRef.current = next;
        return next;
      });
      setSquad((prev) => {
        const next = addItemToMember(prev, targetMemberId, bp.resultItemId, bp.resultQty);
        squadRef.current = next;
        return next;
      });
      soundFX.playCraft();
      const def = BATTLE_ITEMS[bp.resultItemId];
      const itemName = def ? (langRef.current === 'id' ? def.nameId : def.nameEn) : bp.resultItemId;
      const targetName = squadRef.current.find((m) => m.id === targetMemberId)?.name ?? targetMemberId;
      setToastMsg(
        langRef.current === 'id'
          ? `Berhasil merakit ${itemName} ×${bp.resultQty} untuk ${targetName}!`
          : `Crafted ${itemName} ×${bp.resultQty} for ${targetName}!`
      );
    },
    []
  );

  const handleBuyBlueprint = useCallback((blueprintId: string) => {
    const bp = getActiveCraftBlueprints().find((b) => b.id === blueprintId);
    if (!bp || !bp.shopPrice) return;
    if (unlockedBlueprintsRef.current.includes(blueprintId)) return;
    const credits = squadRef.current[0]?.credits ?? 0;
    if (credits < bp.shopPrice) {
      setToastMsg(
        langRef.current === 'id' ? 'Kredit tidak mencukupi!' : 'Not enough Credits!'
      );
      return;
    }

    setSquad((prev) => {
      const next = prev.map((m, i) =>
        i === 0 ? { ...m, credits: Math.max(0, m.credits - bp.shopPrice!) } : m
      );
      squadRef.current = next;
      return next;
    });
    callbacksRef.current.onCreditsDelta?.(-bp.shopPrice);
    setUnlockedBlueprints((prev) => {
      if (prev.includes(blueprintId)) return prev;
      const next = [...prev, blueprintId];
      unlockedBlueprintsRef.current = next;
      return next;
    });
    soundFX.playCraft();
    const def = BATTLE_ITEMS[bp.resultItemId];
    const itemName = def ? (langRef.current === 'id' ? def.nameId : def.nameEn) : bp.resultItemId;
    setToastMsg(
      langRef.current === 'id'
        ? `Blueprint ${itemName} dibeli (-${bp.shopPrice} CR)!`
        : `Purchased ${itemName} blueprint (-${bp.shopPrice} CR)!`
    );
  }, []);

  const handleUnlockBlueprintDev = useCallback((blueprintId: string) => {
    const bp = getActiveCraftBlueprints().find((b) => b.id === blueprintId);
    if (!bp) return;
    setUnlockedBlueprints((prev) => {
      if (prev.includes(blueprintId)) return prev;
      const next = [...prev, blueprintId];
      unlockedBlueprintsRef.current = next;
      return next;
    });
    soundFX.playCraft();
    const def = BATTLE_ITEMS[bp.resultItemId];
    const itemName = def ? (langRef.current === 'id' ? def.nameId : def.nameEn) : bp.resultItemId;
    setToastMsg(
      langRef.current === 'id'
        ? `Blueprint ${itemName} dibuka (Engine Dev).`
        : `Unlocked ${itemName} blueprint (Engine Dev).`
    );
  }, []);

  const handleGrantFreeMaterialsDev = useCallback(() => {
    setMaterials((prev) => {
      const next = applyMaterialDelta(
        prev,
        [
          { materialId: 'mat_scrap_alloy', qty: 3 },
          { materialId: 'mat_copper_coil', qty: 3 },
          { materialId: 'mat_ceramic_plate', qty: 3 },
          { materialId: 'mat_silica_crystal', qty: 3 },
          { materialId: 'mat_plasma_core', qty: 3 },
          { materialId: 'mat_bio_fiber', qty: 3 },
        ],
        1
      );
      materialsRef.current = next;
      return next;
    });
    soundFX.playCraft();
    setToastMsg(
      langRef.current === 'id'
        ? '+3 semua bahan baku ditambahkan (Engine Dev).'
        : '+3 of every raw material granted (Engine Dev).'
    );
  }, []);

  const handleUpdateGraphics = useCallback((next: GraphicsSettings) => {
    graphicsRef.current = next;
    setGraphics(next);
  }, []);

  const engineSaveRef = useRef<(slotId: EngineSaveSlotId) => void>(() => {});

  const buildEngineSaveData = useCallback((): EngineSaveData => {
    return {
      version: 1,
      savedAt: Date.now(),
      biome: activeCaveIdRef.current
        ? 'cave'
        : sampleWorldTile(
            Math.round(lastPlayerPosRef.current.x),
            Math.round(lastPlayerPosRef.current.z)
          ).biome,
      activeCaveId: activeCaveIdRef.current,
      playerPos: {
        x: lastPlayerPosRef.current.x,
        z: lastPlayerPosRef.current.z,
        yaw: squadPosRef.current.player.yaw,
      },
      squadPos: Object.fromEntries(
        squadRef.current.map((m) => [
          m.id,
          {
            ...(squadPosRef.current[m.id] ?? {
              x: lastPlayerPosRef.current.x,
              z: lastPlayerPosRef.current.z,
              yaw: 0,
            }),
          },
        ])
      ),
      timeOfDay: timeOfDayRef.current,
      timeSpeed: timeSpeedRef.current,
      lampEnabled: graphicsRef.current.lampEnabled,
      squadCount: squadCountRef.current,
      missions: {
        ...missionBoardRef.current,
        // spawnedEnemyUids transient — di-spawn ulang saat load
        missions: missionBoardRef.current.missions.map((m) => ({ ...m, spawnedEnemyUids: [] })),
      },
      bankVault: bankRef.current.vault,
      missionSol: missionSolRef.current,
      squad: squadRef.current.map((m) => ({
        ...m,
        inventory: m.inventory.map((s) => ({ ...s })),
        skills: { ...m.skills },
      })),
      materials: { ...materialsRef.current },
      unlockedBlueprints: [...unlockedBlueprintsRef.current],
      collectedPropIds: Array.from(collectedPropsRef.current),
      worldMap: cloneWorldMap(worldMapRef.current),
      questFlags: { ...questFlagsRef.current },
      completedMissionIds: [...completedMissionIdsRef.current],
    };
  }, []);

  const handleSaveEngineSlot = useCallback(
    (slotId: EngineSaveSlotId) => {
      const data = buildEngineSaveData();
      const ok = saveEngineSlot(slotId, data);
      setSaveSlots(listEngineSaveSlots());
      soundFX.playCraft();
      setToastMsg(
        ok
          ? langRef.current === 'id'
            ? `Permainan tersimpan di ${slotId === 'quick' ? 'Quick Save' : slotId.toUpperCase()}!`
            : `Saved game to ${slotId === 'quick' ? 'Quick Save' : slotId.toUpperCase()}!`
          : langRef.current === 'id'
          ? 'Gagal menyimpan ke penyimpanan lokal.'
          : 'Failed to save to local storage.'
      );
    },
    [buildEngineSaveData]
  );

  // Autosave senyap tanpa toast (dipakai beforeunload saat refresh halaman)
  engineSaveRef.current = (slotId: EngineSaveSlotId) => {
    saveEngineSlot(slotId, buildEngineSaveData());
    setSaveSlots(listEngineSaveSlots());
  };

  const handleLoadEngineSlot = useCallback(
    (slotId: EngineSaveSlotId) => {
      const data = loadEngineSlot(slotId);
      if (!data) return;

      clearAiTimer();
      setBattleActive(false);
      battleActiveRef.current = false;
      setBattleOutcome('active');
      battleOutcomeRef.current = 'active';
      setAutoBattle(false);
      autoBattleRef.current = false;
      setAutoEndCountdown(null);
      setActiveTurn(null);
      setSquadModalOpen(false);
      setActiveBuildingInterior(null);

      const normalizedSquad = data.squad.map((m) => ({
        ...m,
        exp: m.exp ?? 120,
        totalExp: m.totalExp ?? m.exp ?? 120,
      }));
      // Keep the 3D player actor model in sync with the saved main character
      // (the mount effect reads playerBootRef after this auto-load runs).
      const savedLeader = normalizedSquad[0];
      if (savedLeader) {
        playerBootRef.current = {
          name: savedLeader.name,
          objectId: savedLeader.objectId,
          skills: savedLeader.skills,
        };
      }
      squadRef.current = normalizedSquad;

      // Restore mission board, bank vault & sol counter; respawn mission enemies
      const loadedBoard: MissionBoardState = data.missions
        ? {
            ...data.missions,
            missions: (data.missions.missions ?? []).map((m) => ({
              ...m,
              spawnedEnemyUids: [],
              progress: m.progress ?? [],
            })),
          }
        : createInitialMissionBoard(Date.now(), data.missionSol ?? 1);
      missionBoardRef.current = loadedBoard;
      setMissionBoard(loadedBoard);
      const loadedBank: BankState = { vault: data.bankVault ?? [] };
      bankRef.current = loadedBank;
      setBankVault(loadedBank);
      missionSolRef.current = data.missionSol ?? 1;

      // Tier A — pulihkan state cerita (save lama: kosong, tidak crash)
      const restoredFlags = normalizeFlags(data.questFlags);
      questFlagsRef.current = restoredFlags;
      setQuestFlags(restoredFlags);
      const restoredDone = Array.isArray(data.completedMissionIds)
        ? data.completedMissionIds.filter((x): x is string => typeof x === 'string')
        : [];
      // Save lama tanpa riwayat: turunkan dari misi yang berstatus completed.
      const derivedDone = loadedBoard.missions
        .filter((m) => m.status === 'completed')
        .map((m) => m.id);
      const mergedDone = Array.from(new Set([...restoredDone, ...derivedDone]));
      completedMissionIdsRef.current = mergedDone;
      setCompletedMissionIds(mergedDone);
      // Save lama yang sudah menuntaskan kampanye tidak perlu memutar ulang ending.
      if (restoredFlags[FLAGS.campaignCompleted]) endingShownRef.current = true;

      for (const m of activeMissions(loadedBoard)) {
        const spawnedUids: string[] = [];
        for (const o of m.objectives) {
          if ((o.kind === 'defeat_boss' || o.kind === 'defeat_pack') && o.zoneCenter && o.targetObjectId) {
            // Buang sisa spawn lama milik misi ini (hindari uid ganda saat re-load)
            battleEnemiesRef.current = battleEnemiesRef.current.filter(
              (e) => !e.uid.startsWith(`mis_${m.id}_`)
            );
            const pack = createMissionEnemyPack(
              m.id,
              o.targetObjectId,
              o.targetCount ?? 1,
              o.kind === 'defeat_boss',
              o.zoneCenter.x,
              o.zoneCenter.z,
              o.customNameId || o.customNameEn
                ? { nameId: o.customNameId ?? o.targetObjectId, nameEn: o.customNameEn ?? o.targetObjectId }
                : undefined,
              m.difficulty
            );
            battleEnemiesRef.current = [...battleEnemiesRef.current, ...pack];
            spawnedUids.push(...pack.map((e) => e.uid));
          }
        }
        if (spawnedUids.length > 0) {
          loadedBoard.missions = loadedBoard.missions.map((x) =>
            x.id === m.id ? { ...x, spawnedEnemyUids: spawnedUids } : x
          );
        }
      }
      setBattleEnemies(battleEnemiesRef.current);
      setSquad(normalizedSquad);
      const nextMats = data.materials ?? createInitialMaterialStock();
      materialsRef.current = nextMats;
      setMaterials(nextMats);
      const nextBps = data.unlockedBlueprints ?? createInitialUnlockedBlueprints();
      unlockedBlueprintsRef.current = nextBps;
      setUnlockedBlueprints(nextBps);

      timeOfDayRef.current = data.timeOfDay;
      setTimeOfDay(data.timeOfDay);
      timeSpeedRef.current = data.timeSpeed;
      setTimeSpeed(data.timeSpeed);
      handleUpdateGraphics({ ...graphicsRef.current, lampEnabled: data.lampEnabled });
      squadCountRef.current = data.squadCount;
      setSquadCount(data.squadCount);

      if (data.worldMap) {
        setWorldMap(data.worldMap);
        worldMapRef.current = data.worldMap;
        rebuildMapWorldRef.current?.(data.worldMap);
      }

      collectedPropsRef.current = new Set(data.collectedPropIds ?? []);
      syncCollectedPropsVisibilityRef.current?.();

      setCaveModeBridgeRef.current?.(data.activeCaveId ?? null);
      if (data.squadPos) {
        const restoredPos: SquadPosMap = {};
        squadRef.current.forEach((m) => {
          const p = data.squadPos?.[m.id];
          restoredPos[m.id] = p
            ? { x: p.x, z: p.z, yaw: p.yaw }
            : { x: data.playerPos.x, z: data.playerPos.z, yaw: data.playerPos.yaw };
        });
        squadPosRef.current = restoredPos;
        squadBattleTargetRef.current = Object.fromEntries(
          Object.entries(restoredPos).map(([id, p]) => [id, { x: p.x, z: p.z }])
        );
      }
      lastPlayerPosRef.current = { x: data.playerPos.x, z: data.playerPos.z };
      targetPanOffsetRef.current = { x: 0, z: 0 };
      setIsCameraPanned(false);
      teleportQueueRef.current = { x: data.playerPos.x, z: data.playerPos.z };
      setCurrentBiome(data.biome);
      setSystemMenuOpen(false);
      soundFX.playCraft();
      setToastMsg(
        langRef.current === 'id'
          ? `Slot ${slotId === 'quick' ? 'Quick Save' : slotId.toUpperCase()} berhasil dimuat!`
          : `Loaded ${slotId === 'quick' ? 'Quick Save' : slotId.toUpperCase()}!`
      );
    },
    [clearAiTimer]
  );

  // Title-screen "Continue" — auto-load the requested engine slot right after mount.
  useEffect(() => {
    if (autoLoadSlot) {
      handleLoadEngineSlot(autoLoadSlot);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Uji peta cepat (studio): skip Title/karakter, mulai langsung dari posisi
  // terakhir player. Snap ke tile walkable terdekat seperti spawn biasa.
  useEffect(() => {
    if (!initialPlayerPos || autoLoadSlot) return;
    setActiveWorldMap(worldMapRef.current);
    setActiveMapEdits(worldMapRef.current);
    const cx = Math.round(initialPlayerPos.x);
    const cz = Math.round(initialPlayerPos.z);
    let sx = cx;
    let sz = cz;
    outer: for (let r = 0; r <= 5; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const t = sampleWorldTile(cx + dx, cz + dz);
          if (t.walkable) {
            sx = cx + dx;
            sz = cz + dz;
            break outer;
          }
        }
      }
    }
    lastPlayerPosRef.current = { x: sx, z: sz };
    squadPosRef.current.player = { x: sx, z: sz, yaw: initialPlayerPos.yaw ?? 0 };
    rebuildSquadPositions();
    setCurrentBiome(sampleWorldTile(sx, sz).biome);
    teleportQueueRef.current = { x: sx, z: sz };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Catat posisi terakhir player (ringan) agar tombol "Uji Peta Cepat" bisa
  // melanjutkan — berjalan juga saat studio preview (disablePersistence).
  useEffect(() => {
    const persist = () => {
      const mid = worldMapRef.current?.id ?? 'default';
      saveLastPlayerPos(
        mid,
        lastPlayerPosRef.current.x,
        lastPlayerPosRef.current.z,
        squadPosRef.current.player?.yaw ?? 0,
      );
    };
    const timer = window.setInterval(persist, 2500);
    window.addEventListener('beforeunload', persist);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('beforeunload', persist);
    };
  }, []);

  // Pemain baru & paket skenario punya cutscene pembuka → putar sekali.
  // Ditunda sedikit agar chunk pertama & aktor sudah berdiri sebelum layar buka.
  // Uji peta cepat (initialPlayerPos) melewati cutscene — langsung ke dunia.
  useEffect(() => {
    if (autoLoadSlot || initialPlayerPos) return;
    const startId = ACTIVE_SCENARIO?.startCutscene;
    if (!startId) return;
    const script = getCutscene(startId);
    if (!script) return;
    const t = window.setTimeout(() => startCutscene(script), 700);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDeleteEngineSlot = useCallback((slotId: EngineSaveSlotId) => {
    deleteEngineSlot(slotId);
    setSaveSlots(listEngineSaveSlots());
  }, []);

  // ---------------------------------------------------------------------------
  // Sesi terakhir: refresh halaman otomatis melanjutkan peta & posisi terakhir.
  // Marker sesi ditulis saat mount, autosave 'auto' dijalankan saat unload.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (disablePersistence) return; // studio preview: jangan sentuh save pemain
    setActiveSessionSlot('auto');
    const autosave = () => engineSaveRef.current('auto');
    window.addEventListener('beforeunload', autosave);
    return () => window.removeEventListener('beforeunload', autosave);
  }, [disablePersistence]);

  const handleRestartEngine = useCallback(() => {
    // "Mulai Ulang" = sesi baru dari awal → kembali ke layar judul agar pemain
    // memilih karakter lagi. Slot auto dihapus supaya refresh tidak melanjutkan
    // sesi lama; Quick Save / Slot 1-3 tetap utuh.
    if (onExitToTitle) {
      deleteEngineSlot('auto');
      clearActiveSessionSlot();
      setSaveSlots(listEngineSaveSlots());
      setSystemMenuOpen(false);
      setMissionModalOpen(false);
      setJournalOpen(false);
      setEndingOpen(false);
      endingShownRef.current = false;
      onExitToTitle();
      return;
    }

    clearAiTimer();
    setBattleActive(false);
    battleActiveRef.current = false;
    setBattleOutcome('active');
    battleOutcomeRef.current = 'active';
    setAutoBattle(false);
    autoBattleRef.current = false;
    setAutoEndCountdown(null);
    setActiveTurn(null);
    setBattleLogs([]);
    setSquadModalOpen(false);
    setActiveBuildingInterior(null);
    setBuildMode(false);
    setDraftPoints([]);

    const freshSize = Math.max(1, Math.min(3, initialStartingSquadSize ?? ACTIVE_SCENARIO?.squad?.startingSize ?? 1));
    const restartCompanions =
      freshSize === 1
        ? []
        : ACTIVE_SCENARIO?.squad?.companionObjectIds && ACTIVE_SCENARIO.squad.companionObjectIds.length > 0
        ? ACTIVE_SCENARIO.squad.companionObjectIds.slice(0, freshSize - 1)
        : getAllV4Assets()
            .filter(
              (a) =>
                (a.category === 'character' || a.category === 'creature') &&
                a.id !== playerBootRef.current.objectId
            )
            .map((a) => a.id)
            .slice(0, freshSize - 1);
    const freshSquad = createInitialSquad({
      playerName: playerBootRef.current.name,
      playerObjectId: playerBootRef.current.objectId,
      companionObjectIds: restartCompanions,
      playerSkills: playerBootRef.current.skills,
    });
    squadRef.current = freshSquad;
    setSquad(freshSquad);

    const freshMats = createInitialMaterialStock();
    materialsRef.current = freshMats;
    setMaterials(freshMats);

    const freshBps = createInitialUnlockedBlueprints();
    unlockedBlueprintsRef.current = freshBps;
    setUnlockedBlueprints(freshBps);

    const sp = worldMapRef.current.spawnPoint ?? { x: 0, z: 0 };
    const freshEnemies = createTestEnemyPack(sp.x + 12, sp.z);
    battleEnemiesRef.current = freshEnemies;
    setBattleEnemies(freshEnemies);

    // Reset mission board, bank & sol counter to initial state
    const freshBoard = createInitialMissionBoard(Date.now(), 1);
    missionBoardRef.current = freshBoard;
    setMissionBoard(freshBoard);
    const freshBank = createInitialBank();
    bankRef.current = freshBank;
    setBankVault(freshBank);
    missionSolRef.current = 1;
    parkedEnemiesRef.current = [];

    // Tier A — mulai permainan baru = state cerita bersih
    questFlagsRef.current = EMPTY_FLAGS;
    setQuestFlags(EMPTY_FLAGS);
    completedMissionIdsRef.current = [];
    setCompletedMissionIds([]);

    timeOfDayRef.current = 16.6;
    setTimeOfDay(16.6);
    timeSpeedRef.current = 1;
    setTimeSpeed(1);
    handleUpdateGraphics({ ...graphicsRef.current, lampEnabled: true });
    squadCountRef.current = freshSquad.length;
    setSquadCount(freshSquad.length);

    collectedPropsRef.current.clear();
    syncCollectedPropsVisibilityRef.current?.();
    setCaveModeBridgeRef.current?.(null);

    const sx = sp.x;
    const sz = sp.z;
    const nextPosMap: SquadPosMap = {};
    freshSquad.forEach((m, idx) => {
      nextPosMap[m.id] = idx === 0 ? { x: sx, z: sz, yaw: 0 } : { x: sx - idx, z: sz, yaw: 0 };
    });
    squadPosRef.current = nextPosMap;
    lastPlayerPosRef.current = { x: sx, z: sz };
    targetPanOffsetRef.current = { x: 0, z: 0 };
    setIsCameraPanned(false);
    teleportQueueRef.current = { x: sx, z: sz };
    setCurrentBiome(sampleWorldTile(Math.round(sx), Math.round(sz)).biome);
    setSystemMenuOpen(false);
    soundFX.playRecharge();
    setToastMsg(
      langRef.current === 'id'
        ? 'Sesi engine dimulai ulang ke kondisi awal!'
        : 'Engine session restarted to initial state!'
    );
  }, [clearAiTimer, onExitToTitle]);

  // =========================================================================
  // COLONY FACILITIES: WEAPON SHOP, FOOD & MEDS SHOP, BLUEPRINT SHOP, TRAINING
  // =========================================================================
  const handleBuyShopItem = useCallback(
    (itemId: string, recipientId: SquadMemberState['id'], price: number) => {
      const def = BATTLE_ITEMS[itemId];
      if (!def) return;
      const credits = squadRef.current[0]?.credits ?? 0;
      if (credits < price) {
        setToastMsg(
          langRef.current === 'id' ? 'Kredit Mars tidak mencukupi!' : 'Not enough Mars Credits!'
        );
        return;
      }
      setSquad((prev) => {
        const deducted = prev.map((m, idx) =>
          idx === 0 ? { ...m, credits: Math.max(0, m.credits - price) } : m
        );
        const next = addItemToMember(deducted, recipientId, itemId, 1);
        squadRef.current = next;
        return next;
      });
      callbacksRef.current.onCreditsDelta?.(-price);
      soundFX.playCraft();
      const itemName = langRef.current === 'id' ? def.nameId : def.nameEn;
      const targetName = squadRef.current.find((m) => m.id === recipientId)?.name ?? recipientId;
      setToastMsg(
        langRef.current === 'id'
          ? `Membeli ${itemName} (-${price} CR) → ${targetName}`
          : `Purchased ${itemName} (-${price} CR) → ${targetName}`
      );
    },
    []
  );

  // =========================================================================
  // BAR — RECRUIT & DISMISS SQUAD MEMBERS (PAID IN CREDITS)
  // =========================================================================
  const handleRecruitMember = useCallback(
    (candidate: RecruitCandidate) => {
      const currencyUnit = getActiveCurrencyUnit();
      const credits = squadRef.current[0]?.credits ?? 0;
      if (credits < candidate.hireCost) {
        setToastMsg(
          langRef.current === 'id'
            ? `${currencyUnit} tidak mencukupi!`
            : `Not enough ${currencyUnit}!`
        );
        soundFX.playWarning();
        return;
      }

      if (squadRef.current.length >= 3) {
        setToastMsg(
          langRef.current === 'id'
            ? 'Regu penuh (maks 3). Berhentikan anggota dulu untuk merekrut.'
            : 'Squad is full (max 3). Dismiss a member before recruiting.'
        );
        soundFX.playWarning();
        return;
      }

      // Give the recruit a unique id (namespaced) so it never collides with enemy uids
      // or other squad members. The slot is tracked by array position, not by id.
      recruitCounterRef.current += 1;
      const newMember = createRecruitFromCandidate(candidate, undefined);
      newMember.id = `recruit_${candidate.id}_${recruitCounterRef.current}` as SquadMemberState['id'];

      const deducted = squadRef.current.map((m, idx) =>
        idx === 0 ? { ...m, credits: Math.max(0, m.credits - candidate.hireCost) } : m
      );
      const next = [...deducted, newMember];
      squadRef.current = next;
      squadCountRef.current = next.length;
      setSquad(next);
      setSquadCount(next.length);
      rebuildSquadActorsRef.current?.();
      callbacksRef.current.onCreditsDelta?.(-candidate.hireCost);
      soundFX.playCraft();
      setToastMsg(
        langRef.current === 'id'
          ? `${candidate.name} bergabung dengan regu! (-${candidate.hireCost} ${currencyUnit})`
          : `${candidate.name} joined the squad! (-${candidate.hireCost} ${currencyUnit})`
      );
    },
    []
  );

  const handleFireMember = useCallback(
    (memberId: SquadMemberState['id']) => {
      if (memberId === 'player') return;
      const member = squadRef.current.find((m) => m.id === memberId);
      if (!member) return;
      if (squadRef.current.length <= 1) {
        setToastMsg(
          langRef.current === 'id'
            ? 'Kamu adalah satu-satunya anggota tersisa dan tidak bisa berhenti.'
            : 'You are the last remaining member and cannot be dismissed.'
        );
        soundFX.playWarning();
        return;
      }

      // Small severance refunded to the squad leader.
      const severance = 60;
      const next = squadRef.current.filter((m) => m.id !== memberId).map((m, idx) =>
        idx === 0 ? { ...m, credits: m.credits + severance } : m
      );
      squadRef.current = next;
      squadCountRef.current = next.length;
      setSquad(next);
      setSquadCount(next.length);
      rebuildSquadActorsRef.current?.();
      callbacksRef.current.onCreditsDelta?.(severance);
      soundFX.playCoinPickup?.();
      setToastMsg(
        langRef.current === 'id'
          ? `${member.name} berhenti dari regu. (+${severance} CR pesangon)`
          : `${member.name} left the squad. (+${severance} CR severance)`
      );
    },
    []
  );

  // =========================================================================
  // MISSION BOARD & BANK DEPOSIT HANDLERS
  // =========================================================================
  const spawnMissionPack = useCallback(
    (
      missionId: string,
      targetObjectId: string,
      count: number,
      isBoss: boolean,
      zone: { x: number; z: number },
      names?: { nameId: string; nameEn: string },
      difficulty?: number
    ) => {
      const pack = createMissionEnemyPack(
        missionId,
        targetObjectId,
        count,
        isBoss,
        zone.x,
        zone.z,
        names,
        difficulty
      );
      battleEnemiesRef.current = [...battleEnemiesRef.current, ...pack];
      setBattleEnemies(battleEnemiesRef.current);
      missionLog(
        `Spawn musuh misi "${missionId}" — ${pack.length}× ${
          names?.nameEn ?? targetObjectId
        } di (${zone.x}, ${zone.z}).`
      );
      return pack.map((e) => e.uid);
    },
    []
  );

  const completeMissionInternal = useCallback(
    (board: MissionBoardState, mission: Mission, now: number): MissionBoardState => {
      const res = completeMission(board, mission.id, now);
      if (!res) return board;
      const expGain = 60 + mission.difficulty * 30;
      setSquad((prev) => {
        let next = prev.map((m, idx) =>
          idx === 0
            ? { ...m, credits: m.credits + mission.rewards.credits }
            : {
                ...m,
                exp: (m.exp ?? 0) + expGain,
                totalExp: (m.totalExp ?? m.exp ?? 0) + expGain,
              }
        );
        for (const it of mission.rewards.items) {
          next = addItemToMember(next, 'player', it.itemId, it.qty);
        }
        squadRef.current = next;
        return next;
      });

      // --- Tier A: catat riwayat + set flag cerita dari misi ini ---
      if (!completedMissionIdsRef.current.includes(mission.id)) {
        completedMissionIdsRef.current = [...completedMissionIdsRef.current, mission.id];
        setCompletedMissionIds(completedMissionIdsRef.current);
      }
      if (mission.grantsFlags && mission.grantsFlags.length > 0) {
        let flags = questFlagsRef.current;
        for (const f of mission.grantsFlags) {
          flags = setFlag(flags, f, true);
        }
        questFlagsRef.current = flags;
        setQuestFlags(flags);
        questLog(`Misi "${mission.id}" selesai → flag: ${mission.grantsFlags.join(', ')}`);

        // Tier C — kampanye tuntas: tampilkan layar penutup sekali.
        if (flags[FLAGS.campaignCompleted] && !endingShownRef.current) {
          endingShownRef.current = true;
          setEndingOpen(true);
        }
      }

      soundFX.playVictory();
      setToastMsg(
        langRef.current === 'id'
          ? `Misi selesai: ${mission.titleId}! +${mission.rewards.credits} CR.`
          : `Mission complete: ${mission.titleEn}! +${mission.rewards.credits} CR.`
      );
      return res.board;
    },
    []
  );

  const despawnMissionEnemies = useCallback((uids: string[]) => {
    if (uids.length === 0) return;
    battleEnemiesRef.current = battleEnemiesRef.current.map((e) =>
      uids.includes(e.uid) ? { ...e, alive: false } : e
    );
    setBattleEnemies(battleEnemiesRef.current);
  }, []);

  const handleAcceptMission = useCallback(
    (id: string) => {
      const commander = squadRef.current[0];
      const res = acceptMission(missionBoardRef.current, id, missionSolRef.current, commander?.credits ?? 0);
      if (!res.ok) {
        soundFX.playWarning();
        setToastMsg(
          langRef.current === 'id'
            ? res.reason === 'insufficient_credits'
              ? `Asuransi butuh ${res.insurance} CR — kredit kurang! Cari musuh kecil di gurun untuk uang awal.`
              : res.reason === 'squad_full'
              ? 'Maksimal 3 misi aktif bersamaan.'
              : 'Misi tidak tersedia.'
            : res.reason === 'insufficient_credits'
            ? `Insurance needs ${res.insurance} CR — not enough credits! Hunt small dune packs for starter cash.`
            : res.reason === 'squad_full'
            ? 'Max 3 active missions.'
            : 'Mission unavailable.'
        );
        return;
      }

      const mission = res.board.missions.find((m) => m.id === id);
      // Bayar asuransi dari dompet komandan
      const nextSquad = squadRef.current.map((m, idx) =>
        idx === 0 ? { ...m, credits: Math.max(0, m.credits - res.insurance) } : m
      );
      squadRef.current = nextSquad;
      setSquad(nextSquad);

      // Spawn musuh objective defeat di zona misi
      const spawnedUids: string[] = [];
      if (mission) {
        for (const o of mission.objectives) {
          if ((o.kind === 'defeat_boss' || o.kind === 'defeat_pack') && o.zoneCenter && o.targetObjectId) {
            spawnedUids.push(
              ...spawnMissionPack(
                mission.id,
                o.targetObjectId,
                o.targetCount ?? 1,
                o.kind === 'defeat_boss',
                o.zoneCenter,
                o.customNameId || o.customNameEn
                  ? { nameId: o.customNameId ?? o.targetObjectId, nameEn: o.customNameEn ?? o.targetObjectId }
                  : undefined,
                mission.difficulty
              )
            );
          }
        }
      }

      setMissionBoard({
        ...res.board,
        missions: res.board.missions.map((m) => (m.id === id ? { ...m, spawnedEnemyUids: spawnedUids } : m)),
      });
      setMissionModalOpen(false);
      soundFX.playTurnStart(false);
    },
    [spawnMissionPack]
  );

  const handleTurnInMission = useCallback(
    (id: string) => {
      const mission = missionBoardRef.current.missions.find((x) => x.id === id);
      if (!mission || mission.status !== 'active') return;

      // Konsumsi item collect dari tas seluruh regu
      let nextSquad = squadRef.current;
      for (const o of mission.objectives) {
        if (o.kind !== 'collect_item') continue;
        let remaining = o.targetCount ?? 0;
        for (const member of nextSquad) {
          if (remaining <= 0) break;
          const have = member.inventory.find((s) => s.itemId === o.targetObjectId)?.qty ?? 0;
          const take = Math.min(have, remaining);
          if (take > 0) {
            nextSquad = removeItemFromMember(nextSquad, member.id, o.targetObjectId!, take);
            remaining -= take;
          }
        }
      }
      squadRef.current = nextSquad;
      setSquad(nextSquad);

      // Tandai objective collect penuh lalu selesaikan misi
      const progressed: MissionBoardState = {
        ...missionBoardRef.current,
        missions: missionBoardRef.current.missions.map((x) =>
          x.id === id
            ? {
                ...x,
                progress: x.objectives.map((o, i) =>
                  o.kind === 'collect_item' ? o.targetCount ?? 1 : x.progress[i] ?? 0
                ),
              }
            : x
        ),
      };
      const done = completeMissionInternal(progressed, { ...mission, insurancePaid: mission.insurancePaid }, performance.now());
      missionBoardRef.current = done;
      setMissionBoard(done);
    },
    [completeMissionInternal]
  );

  // --- TIER B: terapkan efek dialog (flag, item, misi dari NPC) ---
  const handleDialogueCommit = useCallback(
    (req: EffectRequest) => {
      setActiveDialogueId(null);

      if (req.flags !== questFlagsRef.current) {
        questFlagsRef.current = req.flags;
        setQuestFlags(req.flags);
      }
      for (const log of req.logs) questLog(log);

      // Item: beri ke anggota pertama regu; ambil dari tas regu.
      if (req.giveItems.length > 0 || req.takeItems.length > 0) {
        setSquad((prev) => {
          let next = prev;
          for (const g of req.giveItems) next = addItemToMember(next, 'player', g.itemId, g.qty);
          for (const t of req.takeItems) next = removeItemFromMember(next, 'player', t.itemId, t.qty);
          squadRef.current = next;
          return next;
        });
      }

      // Misi yang diberikan NPC: suntikkan template ke papan bila belum ada.
      if (req.giveMissions.length > 0) {
        const allTemplates = [...CAMPAIGN_MISSIONS, ...FIXED_MISSIONS];
        let board = missionBoardRef.current;
        let addedCount = 0;
        for (const id of req.giveMissions) {
          if (board.missions.some((m) => m.id === id)) continue;
          const tpl = allTemplates.find((t) => t.id === id);
          if (!tpl) {
            questLog(`Template misi "${id}" tidak ditemukan untuk diberikan NPC.`);
            continue;
          }
          const mission = missionFromTemplate(tpl, performance.now(), missionSolRef.current);
          board = { ...board, missions: [...board.missions, mission] };
          addedCount += 1;
          questLog(`NPC memberikan misi "${mission.titleEn}" (${mission.id}).`);
        }
        if (addedCount > 0) {
          missionBoardRef.current = board;
          setMissionBoard(board);
          soundFX.playWarning();
        }
      }

      if (req.giveItems.length > 0) {
        setToastMsg(
          langRef.current === 'id'
            ? 'Item diterima dari percakapan.'
            : 'Items received from the conversation.'
        );
      }
    },
    []
  );

  const handleCancelMission = useCallback(
    (id: string) => {
      const mission = missionBoardRef.current.missions.find((x) => x.id === id);
      if (!mission) return;
      if (mission.uncancellable) {
        soundFX.playWarning();
        setToastMsg(
          langRef.current === 'id'
            ? 'Misi kampanye tidak bisa dibatalkan — rantai cerita harus utuh.'
            : 'Campaign missions cannot be cancelled — the story chain must stay intact.'
        );
        return;
      }
      const res = cancelMission(missionBoardRef.current, id, performance.now());
      if (!res) return;
      despawnMissionEnemies(mission.spawnedEnemyUids);
      missionBoardRef.current = res.board;
      setMissionBoard(res.board);
      soundFX.playWarning();
      setToastMsg(
        langRef.current === 'id'
          ? `Misi dibatalkan: ${mission.titleId}. Asuransi ${mission.insurancePaid} CR hangus.`
          : `Mission cancelled: ${mission.titleEn}. ${mission.insurancePaid} CR insurance forfeited.`
      );
    },
    [despawnMissionEnemies]
  );

  // Hook dipanggil dari battle engine: musuh misi tumbang / regu tumbang
  const handleMissionEnemyDown = useCallback(
    (uids: string[], objectIds: string[]) => {
      let board = missionBoardRef.current;
      for (const m of activeMissions(board)) {
        const next = missionEnemyDown(board, m.id, uids, objectIds);
        if (!next) continue;
        board = next;
        const updated = next.missions.find((x) => x.id === m.id)!;
        if (isMissionComplete(updated)) {
          board = completeMissionInternal(board, updated, performance.now());
        }
      }
      if (board !== missionBoardRef.current) {
        missionBoardRef.current = board;
        setMissionBoard(board);
      }
    },
    [completeMissionInternal]
  );

  const handleBattleDefeatMissions = useCallback(
    (battleUids: string[]) => {
      let board = missionBoardRef.current;
      const failed: Mission[] = [];
      for (const m of activeMissions(board)) {
        if (m.spawnedEnemyUids.some((uid) => battleUids.includes(uid))) {
          const res = failMission(board, m.id, performance.now());
          if (res) {
            board = res.board;
            failed.push(res.mission);
          }
        }
      }
      if (failed.length === 0) return;

      const allUids = failed.flatMap((m) => m.spawnedEnemyUids);

      setSquad((prev) => {
        const penalized = applyMissionDefeatPenalty(prev);
        const lostList = penalized.lostItems
          .map((l) => `${l.itemId} ×${l.qty}`)
          .join(', ');
        missionLog(
          `Kalah di misi: ${failed.map((m) => m.id).join(', ')} — asuransi hangus, hilang: ${lostList || '-'}.`
        );
        squadRef.current = penalized.squad;
        return penalized.squad;
      });
      despawnMissionEnemies(allUids);
      missionBoardRef.current = board;
      setMissionBoard(board);
      soundFX.playDefeat();
      setToastMsg(
        langRef.current === 'id'
          ? `Misi gagal (${failed.length})! Premi asuransi hangus · item habis pakai hilang setengah. Aman: senjata & isi bank.`
          : `Mission(s) failed (${failed.length})! Insurance forfeited · half consumables lost. Safe: weapons & bank.`
      );
    },
    [despawnMissionEnemies]
  );
  missionsHookRef.current = {
    onEnemyDown: handleMissionEnemyDown,
    onDefeat: handleBattleDefeatMissions,
  };

  // =========================================================================
  // AI BOSS MISSION GENERATION (test button — brief + model boss sementara)
  // =========================================================================
  const [aiBossGenerating, setAiBossGenerating] = useState<boolean>(false);

  const handleGenerateAiBossMission = useCallback(() => {
    if (aiBossGenerating) return;
    if (!isAiConfigured()) {
      soundFX.playWarning();
      setToastMsg(
        langRef.current === 'id'
          ? 'AI belum disetel — isi Bridge URL + Model (+ API key) di Menu Sistem › AI Model.'
          : 'AI not configured — set Bridge URL + Model (+ API key) in System Menu › AI Model.'
      );
      return;
    }
    if (availableMissions(missionBoardRef.current).length >= MISSION_BOARD_CAPACITY) {
      soundFX.playWarning();
      setToastMsg(
        langRef.current === 'id'
          ? 'Papan penuh (5/5). Selesaikan atau biarkan misi kedaluwarsa dulu.'
          : 'Board is full (5/5). Resolve missions or let them expire first.'
      );
      return;
    }

    setAiBossGenerating(true);
    const squadPower = computeSquadPower(squadRef.current);
    const difficultyHint = difficultyFromPower(squadPower);
    missionGenLog(`Player power ${squadPower} → difficulty target ${difficultyHint}.`);
    generateAiBossMission({
      sol: missionSolRef.current,
      difficultyHint,
      onStatus: (s) => setToastMsg(s),
    })
      .then((mission) => {
        setMissionBoard((prev) => {
          const next = { ...prev, missions: [...prev.missions, mission] };
          missionBoardRef.current = next;
          return next;
        });
        missionGenLog(
          `Misi boss SIAP di papan: "${mission.titleEn}" (${mission.rewards.credits} CR, boss: ${mission.tempAssetIds[0] ?? 'fallback'}).`
        );
        soundFX.playVictory();
        setToastMsg(
          langRef.current === 'id'
            ? `Misi boss "${mission.titleId}" SIAP — buka Papan Misi untuk menerima!`
            : `Boss mission "${mission.titleEn}" READY — open the Mission Board to accept!`
        );
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        missionGenLog('Generate misi boss GAGAL:', msg);
        soundFX.playWarning();
        setToastMsg(
          langRef.current === 'id'
            ? `Generate misi boss gagal: ${msg}`
            : `Boss mission generation failed: ${msg}`
        );
      })
      .finally(() => setAiBossGenerating(false));
  }, [aiBossGenerating]);

  // --- BANK VAULT ---
  const handleBankDeposit = useCallback((memberId: string, itemId: string) => {
    const member = squadRef.current.find((m) => m.id === memberId);
    const slot = member?.inventory.find((s) => s.itemId === itemId);
    if (!member || !slot || slot.qty <= 0) return;
    if (bankRef.current.vault.length >= BANK_VAULT_CAPACITY) {
      setToastMsg(langRef.current === 'id' ? 'Vault bank penuh!' : 'Bank vault full!');
      soundFX.playWarning();
      return;
    }
    const nextSquad = removeItemFromMember(squadRef.current, memberId, itemId, 1);
    squadRef.current = nextSquad;
    setSquad(nextSquad);
    setBankVault((prev) => {
      const next = { vault: vaultAdd(prev.vault, itemId, 1) };
      bankRef.current = next;
      return next;
    });
  }, []);

  const handleBankWithdraw = useCallback((itemId: string) => {
    if (!bankRef.current.vault.some((s) => s.itemId === itemId)) return;
    const targetId = squadRef.current[0]?.id ?? 'player';
    const nextSquad = addItemToMember(squadRef.current, targetId, itemId, 1);
    squadRef.current = nextSquad;
    setSquad(nextSquad);
    setBankVault((prev) => {
      const next = { vault: vaultRemove(prev.vault, itemId, 1) };
      bankRef.current = next;
      return next;
    });
    soundFX.playCoinPickup();
  }, []);

  const handleSellShopItem = useCallback(
    (memberId: SquadMemberState['id'], itemId: string, sellPrice: number) => {
      const def = BATTLE_ITEMS[itemId];
      if (!def) return;
      setSquad((prev) => {
        const removed = removeItemFromMember(prev, memberId, itemId, 1);
        const next = removed.map((m, idx) =>
          idx === 0 ? { ...m, credits: m.credits + sellPrice } : m
        );
        squadRef.current = next;
        return next;
      });
      callbacksRef.current.onCreditsDelta?.(sellPrice);
      soundFX.playCoinPickup();
      const itemName = langRef.current === 'id' ? def.nameId : def.nameEn;
      setToastMsg(
        langRef.current === 'id'
          ? `Menjual ${itemName} (+${sellPrice} CR)`
          : `Sold ${itemName} (+${sellPrice} CR)`
      );
    },
    []
  );

  const handleClinicHealSquad = useCallback((cost: number) => {
    const credits = squadRef.current[0]?.credits ?? 0;
    if (credits < cost) {
      setToastMsg(
        langRef.current === 'id' ? 'Kredit Mars tidak mencukupi!' : 'Not enough Mars Credits!'
      );
      return;
    }
    setSquad((prev) => {
      const next = prev.map((m, idx) => ({
        ...m,
        credits: idx === 0 ? Math.max(0, m.credits - cost) : m.credits,
        hp: m.maxHp,
        stunnedTurns: 0,
      }));
      squadRef.current = next;
      return next;
    });
    callbacksRef.current.onCreditsDelta?.(-cost);
    soundFX.playHeal();
    setToastMsg(
      langRef.current === 'id'
        ? `Seluruh regu dipulihkan 100% HP di Klinik (-${cost} CR)!`
        : `All squad members restored to 100% HP (-${cost} CR)!`
    );
  }, []);

  const handleTrainStat = useCallback((memberId: SquadMemberState['id'], courseId: string) => {
    const course = TRAINING_COURSES.find((c) => c.id === courseId);
    const result = applyTrainingCourse(squadRef.current, memberId, courseId);
    if (!result || !course) {
      setToastMsg(
        langRef.current === 'id'
          ? 'Syarat EXP atau Kredit Mars belum mencukupi!'
          : 'Insufficient EXP or Mars Credits for this training!'
      );
      return;
    }
    squadRef.current = result.nextSquad;
    setSquad(result.nextSquad);
    callbacksRef.current.onCreditsDelta?.(-result.costCredits);
    soundFX.playRecharge();
    const mName = result.nextSquad.find((m) => m.id === memberId)?.name ?? memberId;
    const cName = langRef.current === 'id' ? course.nameId : course.nameEn;
    setToastMsg(
      langRef.current === 'id'
        ? `${mName} menyelesaikan ${cName} → Lv.${result.newLevel}! (-${result.reqExp} EXP, -${result.costCredits} CR)`
        : `${mName} completed ${cName} → Lv.${result.newLevel}! (-${result.reqExp} EXP, -${result.costCredits} CR)`
    );
  }, []);

  const handleGrantDevExp = useCallback((memberId: SquadMemberState['id'], amount: number) => {
    setSquad((prev) => {
      const next = prev.map((m) =>
        m.id === memberId
          ? { ...m, exp: (m.exp ?? 0) + amount, totalExp: (m.totalExp ?? m.exp ?? 0) + amount }
          : m
      );
      squadRef.current = next;
      return next;
    });
    soundFX.playCraft();
    const mName = squadRef.current.find((m) => m.id === memberId)?.name ?? memberId;
    setToastMsg(
      langRef.current === 'id'
        ? `+${amount} EXP diberikan ke ${mName} (Engine Dev).`
        : `+${amount} EXP granted to ${mName} (Engine Dev).`
    );
  }, []);

  // =========================================================================
  // TURN-BASED 2.5D BATTLE ENGINE (PLAYER + AUTONOMOUS SQUAD AI + ENEMY AI)
  // =========================================================================
  const findWalkableStepToward = (
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    maxSteps: number,
    desiredStopDist: number
  ): { x: number; z: number; stepsMoved: number } => {

    // ESCAPE HATCH: unit bisa tertambat di tile tidak-walkable (kolam/tebing)
    // akibat penempatan battle. Bila tile saat ini tidak walkable, izinkan
    // satu langkah penyelamat ke walkable terdekat di sekitarnya.
    {
      const fx = Math.round(fromX);
      const fz = Math.round(fromZ);
      if (!sampleWorldTile(fx, fz).walkable) {
        for (let r = 1; r <= 3; r++) {
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
              const gx = fx + dx;
              const gz = fz + dz;
              if (sampleWorldTile(gx, gz).walkable) {
                return { x: gx, z: gz, stepsMoved: 1 };
              }
            }
          }
        }
        return { x: fx, z: fz, stepsMoved: 0 };
      }
    }
    const totalDist = Math.hypot(toX - fromX, toZ - fromZ);
    if (totalDist <= desiredStopDist) return { x: fromX, z: fromZ, stepsMoved: 0 };

    const baseBearing = Math.atan2(toX - fromX, toZ - fromZ);
    const budget = Math.min(maxSteps, Math.max(0.5, totalDist - desiredStopDist));

    const attempt = (bearing: number) => {
      const dx = Math.sin(bearing);
      const dz = Math.cos(bearing);
      let bx = fromX;
      let bz = fromZ;
      let moved = 0;
      let blocked = false;
      for (let s = 1; s <= Math.ceil(budget); s++) {
        const stepDist = Math.min(s, budget);
        const nx = Math.round(fromX + dx * stepDist);
        const nz = Math.round(fromZ + dz * stepDist);
        if (sampleWorldTile(nx, nz).walkable) {
          bx = nx;
          bz = nz;
          moved = s;
        } else {
          blocked = true;
          break;
        }
      }
      return { x: bx, z: bz, moved, blocked };
    };

    // Lurus dulu; kalau terhalang batu/mesa, buka sudut ±25°..±86° dan pakai
    // kandidat dengan progres terjauh supaya AI tidak pernah membeku di tempat.
    const straight = attempt(baseBearing);
    if (!straight.blocked && straight.moved > 0) {
      return { x: straight.x, z: straight.z, stepsMoved: straight.moved };
    }
    let best = straight;
    for (const off of [0.45, -0.45, 0.9, -0.9, 1.5, -1.5]) {
      const cand = attempt(baseBearing + off);
      if (!cand.blocked && cand.moved > best.moved) {
        best = cand;
        if (best.moved >= Math.ceil(budget) - 0.01) break;
      }
    }
    return { x: best.x, z: best.z, stepsMoved: best.moved };
  };

  const checkBattleEnd = useCallback(
    (nextSquad: SquadMemberState[], nextEnemies: BattleEnemyState[]): boolean => {
      const anyEnemyAlive = nextEnemies.some((e) => e.alive);
      if (!anyEnemyAlive) {
        clearAiTimer();
        battleOutcomeRef.current = 'victory';
        setBattleOutcome('victory');
        setActiveTurn(null);
        soundFX.playVictory();

        // Award Battle EXP to all surviving squad members for Training Hall progression.
        // Functional update: may run in the same batch as mission-reward setSquad calls,
        // so it must build on `prev` instead of a possibly stale squadRef snapshot.
        const expGain = nextEnemies.length * 35 + 80;
        setSquad((prev) => {
          const rewardedSquad = prev.map((m) =>
            m.hp > 0
              ? {
                  ...m,
                  exp: (m.exp ?? 0) + expGain,
                  totalExp: (m.totalExp ?? m.exp ?? 0) + expGain,
                }
              : m
          );
          squadRef.current = rewardedSquad;
          return rewardedSquad;
        });

        appendBattleLog(
          langRef.current === 'id'
            ? `Semua musuh dilumpuhkan! Menang! (+${expGain} EXP per kru)`
            : `All hostiles neutralized! Victory! (+${expGain} EXP per squad member)`,
          'system'
        );
        return true;
      }
      const anySquadAlive = nextSquad.some((m) => m.hp > 0);
      if (!anySquadAlive) {
        clearAiTimer();
        battleOutcomeRef.current = 'defeat';
        setBattleOutcome('defeat');
        setActiveTurn(null);
        soundFX.playDefeat();
        appendBattleLog(
          langRef.current === 'id'
            ? 'Seluruh anggota regu tumbang.'
            : 'All squad members are down.',
          'enemy'
        );
        // Misi yang sedang ditempuh di battle ini → gagal (asuransi 50%, penalty tas)
        missionsHookRef.current?.onDefeat(nextEnemies.map((e) => e.uid));
        return true;
      }
      return false;
    },
    [appendBattleLog, clearAiTimer]
  );

  const executeWeaponStrike = useCallback(
    (
      attackerSide: 'squad' | 'enemy',
      attackerId: string,
      targetSide: 'squad' | 'enemy',
      targetId: string,
      weaponId: string
    ) => {
      const weapon = getWeaponDef(weaponId);
      const curSquad = squadRef.current;
      const curEnemies = battleEnemiesRef.current;

      let fromX = 0;
      let fromZ = 0;
      let attackerName = '';
      let attackerMight = 10;
      let attackerSkill = 3;

      if (attackerSide === 'squad') {
        const m = curSquad.find((u) => u.id === attackerId);
        if (!m || m.hp <= 0) return;
        const p = squadPosRef.current[m.id];
        fromX = p.x;
        fromZ = p.z;
        attackerName = m.name;
        attackerMight = m.attributes.might;
        attackerSkill = m.skills[weapon.skillReq];
      } else {
        const e = curEnemies.find((u) => u.uid === attackerId);
        if (!e || !e.alive) return;
        fromX = e.x;
        fromZ = e.z;
        attackerName = langRef.current === 'id' ? e.nameId : e.nameEn;
        attackerMight = e.might;
        attackerSkill = e.skillLevel;
      }

      let toX = 0;
      let toZ = 0;
      let targetName = '';
      let targetAgility = 11;

      if (targetSide === 'enemy') {
        const e = curEnemies.find((u) => u.uid === targetId);
        if (!e || !e.alive) return;
        toX = e.x;
        toZ = e.z;
        targetName = langRef.current === 'id' ? e.nameId : e.nameEn;
        targetAgility = e.agility;
      } else {
        const m = curSquad.find((u) => u.id === targetId);
        if (!m || m.hp <= 0) return;
        const p = squadPosRef.current[m.id];
        toX = p.x;
        toZ = p.z;
        targetName = m.name;
        targetAgility = m.attributes.agility;
      }

      // Face attacker toward target
      const yaw = Math.atan2(toX - fromX, toZ - fromZ);
      if (attackerSide === 'squad') {
        squadPosRef.current[attackerId as SquadMemberState['id']].yaw = yaw;
      } else {
        const updatedFacing = curEnemies.map((u) =>
          u.uid === attackerId ? { ...u, facingYaw: yaw } : u
        );
        battleEnemiesRef.current = updatedFacing;
        setBattleEnemies(updatedFacing);
      }

      // Trigger 3D combat recoil / sword slash animation and extract exact weapon muzzle world position
      const muzzle = triggerUnitAttackRef.current?.(attackerSide, attackerId, yaw, weapon.kind) ?? null;
      const fromY = getGroundWorldY(sampleWorldTile(Math.round(fromX), Math.round(fromZ)).height);
      const toY = getGroundWorldY(sampleWorldTile(Math.round(toX), Math.round(toZ)).height);
      const originX = muzzle ? muzzle.x : fromX;
      const originY = muzzle ? muzzle.y : fromY + 0.78;
      const originZ = muzzle ? muzzle.z : fromZ;
      battleVfxRef.current?.spawnAttackVfx(originX, originY, originZ, toX, toY, toZ, weapon);

      const dist = Math.hypot(toX - fromX, toZ - fromZ);
      const roll = rollAttackOutcome(attackerMight, attackerSkill, weapon, dist, targetAgility);
      const wName = langRef.current === 'id' ? weapon.nameId : weapon.nameEn;
      const logTone: BattleLogEntry['tone'] =
        attackerSide === 'enemy' ? 'enemy' : attackerId === 'player' ? 'player' : 'ally';

      // Layered weapon-specific battle sound effects (linked V4 weapon SFX -> projectileStyle -> fallback)
      const linkedWeaponV4 = getAllV4Assets().find(
        (a) =>
          a.category === 'weapon' &&
          a.linkedSfxId &&
          ((weapon.kind === 'melee' && a.weaponCombatSlot === 'melee') ||
            (weapon.projectileStyle && a.projectileStyle === weapon.projectileStyle) ||
            a.id === weapon.objectId),
      );
      const playedLinked = linkedWeaponV4?.linkedSfxId
        ? soundFX.playSfxById(linkedWeaponV4.linkedSfxId)
        : false;

      if (weapon.kind === 'ranged' && weapon.aoeRadius > 0) {
        if (!playedLinked) {
          if (weapon.projectileStyle === 'magic') soundFX.playMagicCast();
          else soundFX.playRocketLaunch();
        }
        window.setTimeout(() => soundFX.playExplosion(true), 250);
      } else if (weapon.kind === 'throw') {
        if (!playedLinked) soundFX.playThrow();
        if (weapon.aoeRadius > 0) {
          window.setTimeout(() => soundFX.playExplosion(false), 330);
        } else {
          window.setTimeout(() => {
            if (roll.hit) soundFX.playHit(roll.crit);
            else soundFX.playMiss();
          }, 310);
        }
      } else if (weapon.kind === 'melee') {
        if (!playedLinked) soundFX.playSlash(weapon.vfxColor === 0x22d3ee);
        window.setTimeout(() => {
          if (roll.hit) soundFX.playHit(roll.crit);
          else soundFX.playMiss();
        }, 90);
      } else {
        if (!playedLinked) {
          if (weapon.projectileStyle === 'arrow') soundFX.playArrowShot();
          else if (weapon.projectileStyle === 'magic') soundFX.playMagicCast();
          else if (weapon.projectileStyle === 'bullet') soundFX.playGunshot(weapon.apCost >= 3 || weapon.id.includes('rifle'));
          else soundFX.playLaser(weapon.apCost >= 3 || weapon.id.includes('rifle'));
        }
        window.setTimeout(() => {
          if (roll.hit) soundFX.playHit(roll.crit);
          else soundFX.playMiss();
        }, 105);
      }

      if (!roll.hit && weapon.aoeRadius === 0) {
        const missVerbId = weapon.kind === 'throw' ? 'melempar ke' : 'menyerang';
        const missVerbEn = weapon.kind === 'throw' ? 'hurled at' : 'attacked';
        appendBattleLog(
          langRef.current === 'id'
            ? `${attackerName} ${missVerbId} ${targetName} (${wName}) — MELESET!`
            : `${attackerName} ${missVerbEn} ${targetName} (${wName}) — MISSED!`,
          logTone
        );
        return;
      }

      const mainDmg = roll.hit ? roll.damage : Math.round(weapon.damageMin * 0.5);

      if (targetSide === 'enemy') {
        let splashHits = 0;
        const newlyDefeated: BattleEnemyState[] = [];
        const nextEnemies = battleEnemiesRef.current.map((e) => {
          if (!e.alive) return e;
          const isPrimary = e.uid === targetId;
          const dSplash = Math.hypot(e.x - toX, e.z - toZ);
          if (!isPrimary && (weapon.aoeRadius <= 0 || dSplash > weapon.aoeRadius)) {
            return e;
          }
          const dmg = isPrimary ? mainDmg : Math.round(mainDmg * 0.72);
          if (!isPrimary) splashHits++;
          const nextHp = Math.max(0, e.hp - dmg);
          if (nextHp <= 0) {
            newlyDefeated.push(e);
          }
          return {
            ...e,
            hp: nextHp,
            alive: nextHp > 0,
            stunnedTurns: roll.stunned ? Math.max(e.stunnedTurns, 1) : e.stunnedTurns,
          };
        });
        battleEnemiesRef.current = nextEnemies;
        setBattleEnemies(nextEnemies);

        // Physically eject weapons & Mars credit coins outward from every defeated enemy!
        if (newlyDefeated.length > 0) {
          window.setTimeout(() => soundFX.playEnemyDown(), 130);
          for (const deadEnemy of newlyDefeated) {
            lootSystemRef.current?.spawnEnemyLoot(deadEnemy.x, deadEnemy.z, deadEnemy);
          }
          missionsHookRef.current?.onEnemyDown(
            newlyDefeated.map((e) => e.uid),
            newlyDefeated.map((e) => e.objectId)
          );
        }

        appendBattleLog(
          langRef.current === 'id'
            ? `${attackerName} (${wName}) → ${targetName}: -${mainDmg} HP${roll.crit ? ' CRIT!' : ''}${
                roll.stunned ? ' [STUN]' : ''
              }${splashHits > 0 ? ` (+${splashHits} kena ledakan AoE)` : ''}${
                newlyDefeated.length > 0 ? ' — Musuh tumbang, loot terlempar!' : ''
              }`
            : `${attackerName} (${wName}) → ${targetName}: -${mainDmg} HP${roll.crit ? ' CRIT!' : ''}${
                roll.stunned ? ' [STUN]' : ''
              }${splashHits > 0 ? ` (+${splashHits} AoE splash)` : ''}${
                newlyDefeated.length > 0 ? ' — Hostile down, loot dropped!' : ''
              }`,
          logTone
        );
        checkBattleEnd(squadRef.current, nextEnemies);
      } else {
        const defender = squadRef.current.find((m) => m.id === targetId);
        const isDefending = Boolean(defender?.defending);

        if (isDefending) {
          // Stamina & Agility training strengthen blocking reduction & side-jump dodge rate!
          const stam = defender?.attributes.stamina ?? 12;
          const agi = defender?.attributes.agility ?? 12;
          const dodgeChance = Math.min(0.75, Math.max(0.35, 0.42 + (agi - 10) * 0.03));
          const reaction: 'block' | 'dodge' = Math.random() < dodgeChance ? 'dodge' : 'block';
          triggerUnitDefenseRef.current?.(targetId, reaction, yaw);

          if (reaction === 'dodge') {
            window.setTimeout(() => soundFX.playDodge(), 75);
            appendBattleLog(
              langRef.current === 'id'
                ? `${targetName} melompat ke samping — HINDAR dari ${attackerName}! (0 DMG)`
                : `${targetName} side-jumped — DODGED ${attackerName}'s attack! (0 DMG)`,
              'heal'
            );
            return;
          }

          window.setTimeout(() => soundFX.playBlock(), 85);
          const blockScale = Math.max(0.22, 0.48 - Math.max(0, stam - 10) * 0.025);
          const blockedDmg = Math.max(1, Math.round(mainDmg * blockScale));
          const nextSquad = squadRef.current.map((m) => {
            if (m.id !== targetId) return m;
            return {
              ...m,
              hp: Math.max(0, m.hp - blockedDmg),
            };
          });
          squadRef.current = nextSquad;
          setSquad(nextSquad);

          appendBattleLog(
            langRef.current === 'id'
              ? `${targetName} MENANGKIS ${attackerName} (${wName}): -${blockedDmg} HP`
              : `${targetName} BLOCKED ${attackerName} (${wName}): -${blockedDmg} HP`,
            'ally'
          );
          checkBattleEnd(nextSquad, battleEnemiesRef.current);
          return;
        }

        const nextSquad = squadRef.current.map((m) => {
          if (m.id !== targetId) return m;
          const nextHp = Math.max(0, m.hp - mainDmg);
          return {
            ...m,
            hp: nextHp,
            stunnedTurns: roll.stunned ? Math.max(m.stunnedTurns, 1) : m.stunnedTurns,
          };
        });
        squadRef.current = nextSquad;
        setSquad(nextSquad);

        appendBattleLog(
          langRef.current === 'id'
            ? `${attackerName} (${wName}) → ${targetName}: -${mainDmg} HP${roll.crit ? ' CRIT!' : ''}${
                roll.stunned ? ' [STUN]' : ''
              }`
            : `${attackerName} (${wName}) → ${targetName}: -${mainDmg} HP${roll.crit ? ' CRIT!' : ''}${
                roll.stunned ? ' [STUN]' : ''
              }`,
          'enemy'
        );
        checkBattleEnd(nextSquad, battleEnemiesRef.current);
      }
    },
    [appendBattleLog, checkBattleEnd]
  );

  const advanceTurnRef = useRef<() => void>(() => {});

  const runSquadAiTurn = useCallback(
    (memberId: string) => {
      if (!battleActiveRef.current || battleOutcomeRef.current !== 'active') return;
      const member = squadRef.current.find((m) => m.id === memberId);
      if (!member || member.hp <= 0) {
        advanceTurnRef.current();
        return;
      }

      if (member.stunnedTurns > 0) {
        const nextSq = squadRef.current.map((m) =>
          m.id === memberId ? { ...m, stunnedTurns: m.stunnedTurns - 1 } : m
        );
        squadRef.current = nextSq;
        setSquad(nextSq);
        appendBattleLog(
          langRef.current === 'id'
            ? `${member.name} (AI) terkena STUN dan melewati giliran.`
            : `${member.name} (AI) is STUNNED and skips turn.`,
          'ally'
        );
        aiTimerRef.current = window.setTimeout(() => advanceTurnRef.current(), 550);
        return;
      }

      // Refresh AI AP
      const freshSquad = squadRef.current.map((m) =>
        m.id === memberId ? { ...m, ap: m.maxAp } : m
      );
      squadRef.current = freshSquad;
      setSquad(freshSquad);

      // 1. Autonomous Medic / Support Logic (uses carried healing consumable on wounded teammates)
      const healItemSlot = member.inventory.find((s) => {
        if (s.qty <= 0) return false;
        const def = BATTLE_ITEMS[s.itemId];
        return def?.category === 'item' && def.healHp > 0;
      });
      const injuredAlly = [...squadRef.current]
        .filter((u) => u.hp > 0 && u.hp / u.maxHp < (member.aiDoctrine === 'support' ? 0.72 : 0.45))
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];

      if (healItemSlot && injuredAlly) {
        handleUseConsumable(memberId, healItemSlot.itemId, injuredAlly.id);
      }

      // 2. Choose Enemy Target & Position according to Equipped Weapon + Doctrine
      const aliveEnemies = battleEnemiesRef.current.filter((e) => e.alive);
      if (aliveEnemies.length === 0) {
        advanceTurnRef.current();
        return;
      }

      const activeMember = squadRef.current.find((m) => m.id === memberId)!;
      const weapon = getWeaponDef(activeMember.equippedWeaponId);
      const myPos = squadPosRef.current[memberId];

      // Pick best target (cluster for rocket, closest for melee, lowest HP/closest for ranged)
      let target = aliveEnemies[0];
      let bestScore = -Infinity;
      for (const e of aliveEnemies) {
        const d = Math.hypot(e.x - myPos.x, e.z - myPos.z);
        let score = -d * 2 + (1 - e.hp / e.maxHp) * 10;
        if (weapon.aoeRadius > 0) {
          const cluster = aliveEnemies.filter(
            (o) => Math.hypot(o.x - e.x, o.z - e.z) <= weapon.aoeRadius
          ).length;
          score += cluster * 15;
        }
        if (score > bestScore) {
          bestScore = score;
          target = e;
        }
      }

      const desiredDist =
        weapon.kind === 'melee'
          ? 1.45
          : member.aiDoctrine === 'aggressive'
          ? Math.max(2.5, weapon.range * 0.55)
          : Math.max(3.5, weapon.range * 0.8);

      const moveBudget = Math.max(0, activeMember.ap - weapon.apCost);
      const distBefore = Math.hypot(target.x - myPos.x, target.z - myPos.z);
      if (distBefore > weapon.range && moveBudget > 0) {
        const step = findWalkableStepToward(
          myPos.x,
          myPos.z,
          target.x,
          target.z,
          moveBudget,
          desiredDist
        );
        if (step.stepsMoved > 0) {
          squadBattleTargetRef.current[memberId] = { x: step.x, z: step.z };
          squadPosRef.current[memberId].x = step.x;
          squadPosRef.current[memberId].z = step.z;
          squadPosRef.current[memberId].yaw = Math.atan2(target.x - step.x, target.z - step.z);
        }
      }

      aiTimerRef.current = window.setTimeout(() => {
        if (!battleActiveRef.current || battleOutcomeRef.current !== 'active') return;
        const posNow = squadPosRef.current[memberId];
        const freshTarget = battleEnemiesRef.current.find((e) => e.uid === target.uid && e.alive);
        if (freshTarget) {
          const distAfter = Math.hypot(freshTarget.x - posNow.x, freshTarget.z - posNow.z);
          const memberNow = squadRef.current.find((m) => m.id === memberId)!;
          if (distAfter <= weapon.range + 0.45 && memberNow.ap >= weapon.apCost) {
            executeWeaponStrike('squad', memberId, 'enemy', freshTarget.uid, weapon.id);
          } else {
            // Masih di luar jangkauan — habiskan sisa AP untuk merapat (jangan buang giliran).
            const leftAp = memberNow.ap;
            if (leftAp > 0) {
              const step2 = findWalkableStepToward(
                posNow.x,
                posNow.z,
                freshTarget.x,
                freshTarget.z,
                leftAp,
                Math.max(1.4, weapon.kind === 'melee' ? 1.4 : 2.0)
              );
              if (step2.stepsMoved > 0) {
                squadBattleTargetRef.current[memberId] = { x: step2.x, z: step2.z };
                squadPosRef.current[memberId].x = step2.x;
                squadPosRef.current[memberId].z = step2.z;
                squadPosRef.current[memberId].yaw = Math.atan2(
                  freshTarget.x - step2.x,
                  freshTarget.z - step2.z
                );
                const spent = squadRef.current.map((m) =>
                  m.id === memberId ? { ...m, ap: Math.max(0, m.ap - step2.stepsMoved) } : m
                );
                squadRef.current = spent;
                setSquad(spent);
              }
            }
            appendBattleLog(
              langRef.current === 'id'
                ? `${activeMember.name} (AI) merapat mendekati ${langRef.current === 'id' ? freshTarget.nameId : freshTarget.nameEn}.`
                : `${activeMember.name} (AI) closes in on ${freshTarget.nameEn}.`,
              'ally'
            );
          }
        }
        aiTimerRef.current = window.setTimeout(() => {
          if (battleOutcomeRef.current === 'active') advanceTurnRef.current();
        }, 560);
      }, 380);
    },
    [appendBattleLog, executeWeaponStrike, handleUseConsumable]
  );

  const runEnemyAiTurn = useCallback(
    (enemyUid: string) => {
      if (!battleActiveRef.current || battleOutcomeRef.current !== 'active') return;
      const enemy = battleEnemiesRef.current.find((e) => e.uid === enemyUid);
      if (!enemy || !enemy.alive) {
        advanceTurnRef.current();
        return;
      }

      if (enemy.stunnedTurns > 0) {
        const nextEn = battleEnemiesRef.current.map((e) =>
          e.uid === enemyUid ? { ...e, stunnedTurns: e.stunnedTurns - 1 } : e
        );
        battleEnemiesRef.current = nextEn;
        setBattleEnemies(nextEn);
        appendBattleLog(
          langRef.current === 'id'
            ? `${enemy.nameId} terkena STUN dan tidak bisa bergerak!`
            : `${enemy.nameEn} is STUNNED and skips turn!`,
          'system'
        );
        aiTimerRef.current = window.setTimeout(() => advanceTurnRef.current(), 520);
        return;
      }

      const livingSquad = squadRef.current.filter((m) => m.hp > 0);
      if (livingSquad.length === 0) {
        advanceTurnRef.current();
        return;
      }

      const weapon = getWeaponDef(enemy.weaponId);
      let target = livingSquad[0];
      let bestDist = Infinity;
      for (const m of livingSquad) {
        const p = squadPosRef.current[m.id];
        const d = Math.hypot(p.x - enemy.x, p.z - enemy.z);
        if (d < bestDist) {
          bestDist = d;
          target = m;
        }
      }

      const tp = squadPosRef.current[target.id];
      const desiredStop = weapon.kind === 'melee' ? 1.45 : Math.max(3.2, weapon.range * 0.72);
      // Musuh juga memakai AP-nya penuh untuk mengejar supaya pack jauh tidak diam di tempat.
      const step = findWalkableStepToward(enemy.x, enemy.z, tp.x, tp.z, Math.max(1, enemy.ap - 1), desiredStop);

      if (step.stepsMoved > 0) {
        const movedEn = battleEnemiesRef.current.map((e) =>
          e.uid === enemyUid
            ? {
                ...e,
                x: step.x,
                z: step.z,
                facingYaw: Math.atan2(tp.x - step.x, tp.z - step.z),
              }
            : e
        );
        battleEnemiesRef.current = movedEn;
        setBattleEnemies(movedEn);
      }

      aiTimerRef.current = window.setTimeout(() => {
        if (!battleActiveRef.current || battleOutcomeRef.current !== 'active') return;
        const freshEnemy = battleEnemiesRef.current.find((e) => e.uid === enemyUid && e.alive);
        if (freshEnemy) {
          const distAfter = Math.hypot(tp.x - freshEnemy.x, tp.z - freshEnemy.z);
          if (distAfter <= weapon.range + 0.5) {
            executeWeaponStrike('enemy', enemyUid, 'squad', target.id, weapon.id);
          } else {
            appendBattleLog(
              langRef.current === 'id'
                ? `${freshEnemy.nameId} bergerak maju mendekati regu.`
                : `${freshEnemy.nameEn} advances toward the squad.`,
              'enemy'
            );
          }
        }
        aiTimerRef.current = window.setTimeout(() => {
          if (battleOutcomeRef.current === 'active') advanceTurnRef.current();
        }, 520);
      }, 360);
    },
    [appendBattleLog, executeWeaponStrike]
  );

  const advanceTurn = useCallback(() => {
    clearAiTimer();
    if (!battleActiveRef.current || battleOutcomeRef.current !== 'active') return;

    const queue = turnQueueRef.current;
    if (queue.length === 0) return;

    let attempts = 0;
    while (attempts <= queue.length + 1) {
      attempts++;
      turnIdxRef.current += 1;
      if (turnIdxRef.current >= queue.length) {
        turnIdxRef.current = 0;
        battleRoundRef.current += 1;
        setBattleRound(battleRoundRef.current);
      }
      const next = queue[turnIdxRef.current];

      if (next.side === 'squad') {
        const m = squadRef.current.find((u) => u.id === next.id);
        if (!m || m.hp <= 0) continue;
        setActiveTurn(next);
        activeTurnRef.current = next;

        if (m.id === 'player') {
          if (m.stunnedTurns > 0) {
            const unstun = squadRef.current.map((u) =>
              u.id === 'player' ? { ...u, stunnedTurns: u.stunnedTurns - 1, ap: 0 } : u
            );
            squadRef.current = unstun;
            setSquad(unstun);
            appendBattleLog(
              langRef.current === 'id'
                ? `${m.name} terkena STUN — giliran terlewat!`
                : `${m.name} is STUNNED — turn skipped!`,
              'system'
            );
            aiTimerRef.current = window.setTimeout(() => advanceTurnRef.current(), 650);
            return;
          }
          const refreshed = squadRef.current.map((u) =>
            u.id === 'player' ? { ...u, ap: u.maxAp, defending: false } : u
          );
          squadRef.current = refreshed;
          setSquad(refreshed);
          soundFX.playTurnStart(false);
          return;
        } else {
          aiTimerRef.current = window.setTimeout(
            () => runSquadAiTurn(m.id),
            580
          );
          return;
        }
      } else {
        const e = battleEnemiesRef.current.find((u) => u.uid === next.id);
        if (!e || !e.alive) continue;
        setActiveTurn(next);
        activeTurnRef.current = next;
        soundFX.playTurnStart(true);
        aiTimerRef.current = window.setTimeout(() => runEnemyAiTurn(e.uid), 540);
        return;
      }
    }
  }, [appendBattleLog, clearAiTimer, runEnemyAiTurn, runSquadAiTurn]);

  advanceTurnRef.current = advanceTurn;

  const handlePlayerDefend = useCallback(() => {
    if (!battleActiveRef.current || battleOutcomeRef.current !== 'active') return;
    if (activeTurnRef.current?.id !== 'player') return;
    const player = squadRef.current[0];
    if (!player || player.ap < 1) {
      setToastMsg(langRef.current === 'id' ? 'AP tidak cukup untuk bertahan!' : 'Not enough AP to defend!');
      return;
    }

    soundFX.playDefend();
    const nextSquad = squadRef.current.map((m) =>
      m.id === 'player' ? { ...m, ap: 0, defending: true } : m
    );
    squadRef.current = nextSquad;
    setSquad(nextSquad);
    appendBattleLog(
      langRef.current === 'id'
        ? `${player.name} bersiap BERTAHAN (siap menangkis / melompat hindar).`
        : `${player.name} takes a DEFENSIVE stance (ready to block or side-dodge).`,
      'ally'
    );
    advanceTurnRef.current();
  }, [appendBattleLog]);

  const handlePlayerAttackEnemy = useCallback(
    (enemyUid: string) => {
      if (!battleActiveRef.current || battleOutcomeRef.current !== 'active') return;
      if (activeTurnRef.current?.id !== 'player') return;

      const player = squadRef.current[0];
      const weapon = getWeaponDef(player.equippedWeaponId);
      if (player.ap < weapon.apCost) {
        setToastMsg(
          langRef.current === 'id'
            ? `AP kurang (butuh ${weapon.apCost} AP)!`
            : `Not enough AP (needs ${weapon.apCost} AP)!`
        );
        return;
      }

      const enemy = battleEnemiesRef.current.find((e) => e.uid === enemyUid && e.alive);
      if (!enemy) return;

      const pPos = squadPosRef.current.player;
      const dist = Math.hypot(enemy.x - pPos.x, enemy.z - pPos.z);
      const preview = computeAttackPreview(
        player.attributes.might,
        player.skills[weapon.skillReq],
        weapon,
        dist,
        enemy.agility
      );

      if (!preview.inRange) {
        setToastMsg(
          langRef.current === 'id'
            ? `Musuh terlalu jauh (${dist.toFixed(1)}t > jangkauan ${weapon.range}t)! Dekati dulu dengan mode Gerak.`
            : `Target out of range (${dist.toFixed(1)}t > ${weapon.range}t)! Move closer first.`
        );
        return;
      }

      const afterAp = squadRef.current.map((m) =>
        m.id === 'player' ? { ...m, ap: Math.max(0, m.ap - weapon.apCost) } : m
      );
      squadRef.current = afterAp;
      setSquad(afterAp);
      if (weapon.energyCost > 0) {
        callbacksRef.current.onEnergyDelta(-weapon.energyCost);
      }

      executeWeaponStrike('squad', 'player', 'enemy', enemyUid, weapon.id);
    },
    [executeWeaponStrike]
  );

  const handlePlayerMoveBattleTile = useCallback(
    (tx: number, tz: number) => {
      if (!battleActiveRef.current || battleOutcomeRef.current !== 'active') return;
      if (activeTurnRef.current?.id !== 'player') return;
      const player = squadRef.current[0];
      if (player.ap <= 0) return;

      const tile = sampleWorldTile(tx, tz);
      if (!tile.walkable) return;

      const pPos = squadPosRef.current.player;
      const dist = Math.hypot(tx - pPos.x, tz - pPos.z);
      if (dist < 0.4) return;
      const apNeeded = Math.max(1, Math.ceil(dist));
      if (apNeeded > player.ap) {
        setToastMsg(
          langRef.current === 'id'
            ? `Jarak terlalu jauh (${apNeeded} AP > sisa ${player.ap} AP).`
            : `Tile too far (${apNeeded} AP > ${player.ap} AP left).`
        );
        return;
      }

      soundFX.playStep();
      squadPosRef.current.player.yaw = Math.atan2(tx - pPos.x, tz - pPos.z);
      squadPosRef.current.player.x = tx;
      squadPosRef.current.player.z = tz;
      squadBattleTargetRef.current.player = { x: tx, z: tz };

      const nextSq = squadRef.current.map((m) =>
        m.id === 'player' ? { ...m, ap: Math.max(0, m.ap - apNeeded) } : m
      );
      squadRef.current = nextSq;
      setSquad(nextSq);
    },
    []
  );

  const startBattleAt = useCallback(
    (anchorX: number, anchorZ: number, respawnPack: boolean) => {
      clearAiTimer();
      setBuildMode(false);
      setSquadModalOpen(false);
      soundFX.playWarning();

      // Ensure squad has at least full AP & revive if starting a fresh dev test battle
      const readySquad = squadRef.current.map((m) => ({
        ...m,
        hp: respawnPack && m.hp <= 0 ? m.maxHp : Math.max(1, m.hp),
        ap: m.maxAp,
        stunnedTurns: 0,
        defending: false,
      }));
      squadRef.current = readySquad;
      setSquad(readySquad);

      const enemies = respawnPack
        ? createTestEnemyPack(anchorX, anchorZ)
        : battleEnemiesRef.current.some((e) => e.alive)
        ? battleEnemiesRef.current
        : createTestEnemyPack(anchorX, anchorZ);

      // Only hostiles near the anchor join this fight; distant roamers & mission
      // targets stay "parked" (still roaming) until the battle ends.
      if (respawnPack) parkedEnemiesRef.current = [];
      const engaged = enemies.filter((e) => e.alive && Math.hypot(e.x - anchorX, e.z - anchorZ) <= 13);
      const parkedOut = enemies.filter((e) => e.alive && Math.hypot(e.x - anchorX, e.z - anchorZ) > 13);
      parkedEnemiesRef.current = [...parkedEnemiesRef.current, ...parkedOut];
      const nextEnemies = [...engaged, ...enemies.filter((e) => !e.alive)];

      battleEnemiesRef.current = nextEnemies;
      setBattleEnemies(nextEnemies);

      // Clean tactical formation facing the enemy pack
      const pX = Math.round(anchorX - 1);
      const pZ = Math.round(anchorZ);
      const mX = Math.round(anchorX - 2);
      const mZ = Math.round(anchorZ - 2);
      const hX = Math.round(anchorX - 2);
      const hZ = Math.round(anchorZ + 2);

      // Formation positions are keyed by each member's real id so any squad
      // composition (after firing/recruiting) gets a battle position.
      const posMap: SquadPosMap = {};
      const tgtMap: SquadTargetMap = {};
      readySquad.forEach((m, idx) => {
        if (idx === 0) {
          posMap[m.id] = { x: pX, z: pZ, yaw: Math.PI * 0.5 };
        } else if (idx === 1) {
          posMap[m.id] = { x: mX, z: mZ, yaw: Math.PI * 0.5 };
        } else {
          posMap[m.id] = { x: hX, z: hZ, yaw: Math.PI * 0.5 };
        }
        tgtMap[m.id] = { x: posMap[m.id].x, z: posMap[m.id].z };
      });
      squadPosRef.current = posMap;
      squadBattleTargetRef.current = tgtMap;
      targetPanOffsetRef.current = { x: 0, z: 0 };
      setIsCameraPanned(false);
      teleportQueueRef.current = { x: pX, z: pZ };

      const squadQueue: BattleUnitTurnRef[] = readySquad.map((m) => ({
        side: 'squad' as const,
        id: m.id,
        label: m.name,
      }));
      const queue: BattleUnitTurnRef[] = [
        ...squadQueue,
        ...enemies
          .filter((e) => e.alive)
          .map((e) => ({
            side: 'enemy' as const,
            id: e.uid,
            label: langRef.current === 'id' ? e.nameId : e.nameEn,
          })),
      ];
      turnQueueRef.current = queue;
      turnIdxRef.current = 0;
      battleRoundRef.current = 1;
      setBattleRound(1);
      setBattleOutcome('active');
      battleOutcomeRef.current = 'active';
      setActiveTurn(queue[0]);
      activeTurnRef.current = queue[0];
      setPlayerBattleMode('attack');
      setBattleActive(true);
      battleActiveRef.current = true;
      setBattleLogs([
        {
          id: `start_${Date.now()}`,
          text:
            langRef.current === 'id'
              ? `Pertempuran Turn-Based dimulai! Kamu mengontrol ${readySquad[0].name}; rekanmu bertempur otomatis.`
              : `Turn-Based Battle started! You control ${readySquad[0].name}; your squadmates fight autonomously.`,
          tone: 'system',
        },
      ]);
    },
    [clearAiTimer]
  );

  const handleLaunchTestBattle = useCallback(() => {
    const cur = lastPlayerPosRef.current;
    // If inside tight Colony Plaza, jump right outside to the open East Frontier Road skirmish zone!
    const inColony = cur.x >= 0 && cur.x <= 21 && cur.z >= 0 && cur.z <= 21;
    const anchorX = inColony ? 24 : Math.round(cur.x);
    const anchorZ = inColony ? 11 : Math.round(cur.z);
    startBattleAt(anchorX, anchorZ, true);
  }, [startBattleAt]);

  const handleExitBattle = useCallback(() => {
    clearAiTimer();
    battleCooldownUntilRef.current = performance.now() + 4500;
    // UNSTICK: battle bisa menempatkan unit di tile tidak-walkable (kolam/
    // tebing). Setelah battle, teleport pemain ke walkable terdekat bila
    // tertambat — supaya tidak terjebak selamanya di air.
    {
      const px = lastPlayerPosRef.current.x;
      const pz = lastPlayerPosRef.current.z;
      if (!sampleWorldTile(Math.round(px), Math.round(pz)).walkable) {
        search: for (let r = 1; r <= 10; r++) {
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
              const gx = Math.round(px) + dx;
              const gz = Math.round(pz) + dz;
              if (sampleWorldTile(gx, gz).walkable) {
                jumpToCoord(gx, gz, currentBiome === 'cave' ? 'dunes' : currentBiome);
                break search;
              }
            }
          }
        }
      }
    }
    setAutoBattle(false);
    autoBattleRef.current = false;
    setBattleActive(false);
    battleActiveRef.current = false;
    setActiveTurn(null);
    activeTurnRef.current = null;
    setBattleOutcome('active');
    battleOutcomeRef.current = 'active';
    // Restore player HP if defeated so dev testing stays seamless
    setSquad((prev) => {
      const next = prev.map((m) => ({
        ...m,
        hp: m.hp <= 0 ? Math.round(m.maxHp * 0.5) : m.hp,
        ap: m.maxAp,
        stunnedTurns: 0,
        defending: false,
      }));
      squadRef.current = next;
      return next;
    });
    // Return parked roamers / mission targets to the live world
    if (parkedEnemiesRef.current.length > 0) {
      battleEnemiesRef.current = [...battleEnemiesRef.current, ...parkedEnemiesRef.current];
      parkedEnemiesRef.current = [];
      setBattleEnemies(battleEnemiesRef.current);
    }
  }, [clearAiTimer]);

  startBattleRef.current = startBattleAt;
  playerAttackRef.current = handlePlayerAttackEnemy;
  playerMoveTileRef.current = handlePlayerMoveBattleTile;
  endPlayerTurnRef.current = advanceTurn;

  // Auto-Battle AI Controller for Protagonist (TOM VANCE) whenever Auto Battle is toggled ON
  const runPlayerAutoTurn = useCallback(() => {
    if (!battleActiveRef.current || battleOutcomeRef.current !== 'active') return;
    if (!autoBattleRef.current || activeTurnRef.current?.id !== 'player') return;

    const player = squadRef.current[0];
    if (!player || player.hp <= 0) {
      advanceTurnRef.current();
      return;
    }

    // 1. Self-heal if HP drops below 45% and carrying a healing item
    if (player.hp / player.maxHp < 0.45) {
      const healSlot = player.inventory.find((s) => {
        if (s.qty <= 0) return false;
        const def = BATTLE_ITEMS[s.itemId];
        return def?.category === 'item' && def.healHp > 0;
      });
      if (healSlot && player.ap >= (BATTLE_ITEMS[healSlot.itemId]?.apCost ?? 2)) {
        handleUseConsumable('player', healSlot.itemId, 'player');
      }
    }

    const aliveEnemies = battleEnemiesRef.current.filter((e) => e.alive);
    if (aliveEnemies.length === 0) {
      advanceTurnRef.current();
      return;
    }

    const activePlayer = squadRef.current[0];
    const weapon = getWeaponDef(activePlayer.equippedWeaponId);
    const myPos = squadPosRef.current.player;

    let target = aliveEnemies[0];
    let bestScore = -Infinity;
    for (const e of aliveEnemies) {
      const d = Math.hypot(e.x - myPos.x, e.z - myPos.z);
      let score = -d * 2 + (1 - e.hp / e.maxHp) * 12;
      if (weapon.aoeRadius > 0) {
        const cluster = aliveEnemies.filter(
          (o) => Math.hypot(o.x - e.x, o.z - e.z) <= weapon.aoeRadius
        ).length;
        score += cluster * 15;
      }
      if (score > bestScore) {
        bestScore = score;
        target = e;
      }
    }

    // 2. Step into weapon range if needed
    const distNow = Math.hypot(target.x - myPos.x, target.z - myPos.z);
    const moveBudget = Math.max(0, activePlayer.ap - weapon.apCost);
    if (distNow > weapon.range && moveBudget > 0) {
      const desiredStop = weapon.kind === 'melee' ? 1.45 : Math.max(3.0, weapon.range * 0.72);
      const step = findWalkableStepToward(
        myPos.x,
        myPos.z,
        target.x,
        target.z,
        moveBudget,
        desiredStop
      );
      if (step.stepsMoved > 0) {
        squadBattleTargetRef.current.player = { x: step.x, z: step.z };
        squadPosRef.current.player.x = step.x;
        squadPosRef.current.player.z = step.z;
        squadPosRef.current.player.yaw = Math.atan2(target.x - step.x, target.z - step.z);
        const spent = squadRef.current.map((m) =>
          m.id === 'player' ? { ...m, ap: Math.max(0, m.ap - step.stepsMoved) } : m
        );
        squadRef.current = spent;
        setSquad(spent);
      }
    }

    aiTimerRef.current = window.setTimeout(() => {
      if (!battleActiveRef.current || battleOutcomeRef.current !== 'active') return;
      if (!autoBattleRef.current || activeTurnRef.current?.id !== 'player') return;
      const pNow = squadRef.current[0];
      const posNow = squadPosRef.current.player;
      const freshTarget = battleEnemiesRef.current.find((e) => e.uid === target.uid && e.alive);
      if (freshTarget) {
        const dAfter = Math.hypot(freshTarget.x - posNow.x, freshTarget.z - posNow.z);
        if (dAfter <= weapon.range + 0.45 && pNow.ap >= weapon.apCost) {
          const afterAp = squadRef.current.map((m) =>
            m.id === 'player' ? { ...m, ap: Math.max(0, m.ap - weapon.apCost) } : m
          );
          squadRef.current = afterAp;
          setSquad(afterAp);
          executeWeaponStrike('squad', 'player', 'enemy', freshTarget.uid, weapon.id);
        } else if (pNow.ap > 0) {
          // Masih jauh — habiskan sisa AP untuk mendekat sebelum akhiri giliran.
          const step2 = findWalkableStepToward(
            posNow.x,
            posNow.z,
            freshTarget.x,
            freshTarget.z,
            pNow.ap,
            Math.max(1.4, weapon.kind === 'melee' ? 1.4 : 2.0)
          );
          if (step2.stepsMoved > 0) {
            squadBattleTargetRef.current.player = { x: step2.x, z: step2.z };
            squadPosRef.current.player.x = step2.x;
            squadPosRef.current.player.z = step2.z;
            squadPosRef.current.player.yaw = Math.atan2(freshTarget.x - step2.x, freshTarget.z - step2.z);
            const spent = squadRef.current.map((m) =>
              m.id === 'player' ? { ...m, ap: Math.max(0, m.ap - step2.stepsMoved) } : m
            );
            squadRef.current = spent;
            setSquad(spent);
          }
        }
      }
      aiTimerRef.current = window.setTimeout(() => {
        if (!battleActiveRef.current || battleOutcomeRef.current !== 'active') return;
        if (!autoBattleRef.current || activeTurnRef.current?.id !== 'player') return;
        const pRem = squadRef.current[0];
        if (pRem.ap >= weapon.apCost && battleEnemiesRef.current.some((e) => e.alive)) {
          runPlayerAutoTurn();
        } else {
          advanceTurnRef.current();
        }
      }, 480);
    }, 360);
  }, [executeWeaponStrike, handleUseConsumable]);

  useEffect(() => {
    if (
      autoBattle &&
      battleActive &&
      battleOutcome === 'active' &&
      activeTurn?.side === 'squad' &&
      activeTurn.id === 'player'
    ) {
      clearAiTimer();
      aiTimerRef.current = window.setTimeout(() => runPlayerAutoTurn(), 340);
    }
  }, [autoBattle, battleActive, battleOutcome, activeTurn, battleRound, clearAiTimer, runPlayerAutoTurn]);

  // Automatic 5-second end-turn countdown whenever Player runs out of AP on their manual turn
  const isPlayerOutOfAp =
    !autoBattle &&
    battleActive &&
    battleOutcome === 'active' &&
    activeTurn?.side === 'squad' &&
    activeTurn.id === 'player' &&
    (squad[0]?.ap ?? 0) <= 0;

  useEffect(() => {
    if (!isPlayerOutOfAp) {
      setAutoEndCountdown(null);
      return;
    }
    const durationMs = 5000;
    const startedAt = performance.now();
    setAutoEndCountdown(5);

    const timer = window.setInterval(() => {
      const remaining = Math.max(0, (durationMs - (performance.now() - startedAt)) / 1000);
      setAutoEndCountdown(remaining);
      if (remaining <= 0) {
        window.clearInterval(timer);
        setAutoEndCountdown(null);
        endPlayerTurnRef.current?.();
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, [isPlayerOutOfAp, battleRound]);

  // -----------------------------------------------------------------------
  // Idle 10 detik di giliran pemain → Auto Battle menyala otomatis.
  // Input apa pun (keyboard/klik) selama battle mengulang timer.
  // -----------------------------------------------------------------------
  const lastBattleInputAtRef = useRef<number>(performance.now());

  useEffect(() => {
    const markInput = () => {
      if (battleActiveRef.current) {
        lastBattleInputAtRef.current = performance.now();
      }
    };
    window.addEventListener('keydown', markInput);
    window.addEventListener('pointerdown', markInput);
    return () => {
      window.removeEventListener('keydown', markInput);
      window.removeEventListener('pointerdown', markInput);
    };
  }, []);

  const isPlayerTurnIdle =
    !autoBattle &&
    battleActive &&
    battleOutcome === 'active' &&
    activeTurn?.side === 'squad' &&
    activeTurn.id === 'player' &&
    (squad[0]?.ap ?? 0) > 0;

  useEffect(() => {
    if (!isPlayerTurnIdle) {
      setBattleIdleCountdown(null);
      return;
    }
    // Giliran pemain baru dimulai — mulai dari 10 detik penuh.
    let deadline = performance.now() + 10000;
    lastBattleInputAtRef.current = performance.now();
    setBattleIdleCountdown(10);

    const timer = window.setInterval(() => {
      // Input apa pun sejak poll terakhir → mundurkan deadline ke 10 detik penuh.
      if (lastBattleInputAtRef.current > deadline - 10000) {
        deadline = performance.now() + 10000;
      }
      const remaining = Math.max(0, (deadline - performance.now()) / 1000);
      setBattleIdleCountdown(remaining);
      if (remaining <= 0) {
        window.clearInterval(timer);
        setBattleIdleCountdown(null);
        setAutoBattle(true);
        setToastMsg(
          langRef.current === 'id'
            ? 'Tidak ada input 10 detik — Auto Battle aktif otomatis!'
            : 'No input for 10s — Auto Battle enabled!'
        );
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, [isPlayerTurnIdle, battleRound]);

  const commitDraftRoad = useCallback(() => {
    const pts = draftPointsRef.current;
    if (pts.length < 2) return;
    const meta = ROAD_TYPE_META[brushType];
    const nextIdx = worldMapRef.current.roads.length + 1;
    const newRoad: RoadPath = {
      id: `road_${Date.now().toString(36)}`,
      name:
        langRef.current === 'id'
          ? `${meta.labelId} #${nextIdx}`
          : `${meta.labelEn} #${nextIdx}`,
      roadType: brushType,
      points: pts.map((p) => ({ x: p.x, z: p.z })),
      ...brushParams,
    };
    setWorldMap((prev) => ({
      ...prev,
      roads: [...prev.roads, newRoad],
    }));
    setDraftPoints([]);
    setSelectedRoadId(newRoad.id);
    setToastMsg(
      langRef.current === 'id'
        ? `Jalan "${newRoad.name}" + utilitas otomatis selesai dibangun!`
        : `Built "${newRoad.name}" with auto-generated utilities!`
    );
  }, [brushType, brushParams]);

  commitDraftRef.current = commitDraftRoad;

  const handleChangeRoadType = (rt: RoadType) => {
    const defaults = ROAD_TYPE_META[rt].defaultParams;
    if (selectedRoadId) {
      setWorldMap((prev) => ({
        ...prev,
        roads: prev.roads.map((r) =>
          r.id === selectedRoadId ? { ...r, roadType: rt, ...defaults } : r
        ),
      }));
    } else {
      setBrushType(rt);
      setBrushParams({ ...defaults });
    }
  };

  const handleChangeRoadParams = (patch: Partial<RoadUtilityParams>) => {
    if (selectedRoadId) {
      setWorldMap((prev) => ({
        ...prev,
        roads: prev.roads.map((r) =>
          r.id === selectedRoadId ? { ...r, ...patch } : r
        ),
      }));
    } else {
      setBrushParams((prev) => ({ ...prev, ...patch }));
    }
  };

  const handleDeleteRoad = (id: string) => {
    setWorldMap((prev) => ({
      ...prev,
      roads: prev.roads.filter((r) => r.id !== id),
    }));
    if (selectedRoadId === id) setSelectedRoadId(null);
    setToastMsg(
      language === 'id' ? 'Jalan dihapus & medan diperbarui.' : 'Road removed & terrain restored.'
    );
  };

  const handleResetWorldMap = () => {
    const fresh = cloneWorldMap(DEFAULT_WORLD_MAP);
    setWorldMap(fresh);
    setSelectedRoadId(null);
    setDraftPoints([]);
    setToastMsg(
      language === 'id'
        ? 'Data peta dikembalikan ke jaringan jalan default.'
        : 'World map restored to default frontier network.'
    );
  };

  const handleConfirmCavePainter = useCallback((draft: CavePainterDraft) => {
    setCavePainterOpen(false);
    if (draft.editingId) {
      setWorldMap((prev) => ({
        ...prev,
        caves: (prev.caves ?? []).map((c) =>
          c.id === draft.editingId
            ? {
                ...c,
                name: draft.name,
                gridSize: draft.gridSize,
                cells: draft.cells,
                portals: draft.portals,
                decorDensity: draft.decorDensity,
              }
            : c
        ),
      }));
      setEditingCave(null);
      setToastMsg(
        langRef.current === 'id'
          ? `Gua "${draft.name}" berhasil diperbarui!`
          : `Updated cave "${draft.name}"!`
      );
    } else {
      setEditingCave(null);
      setPendingCaveDraft(draft);
      setBuildSubTab('CAVE');
      setToastMsg(
        langRef.current === 'id'
          ? `Klik tanah Mars 3D untuk meletakkan gua "${draft.name}".`
          : `Click 3D Mars terrain to place cave "${draft.name}".`
      );
    }
  }, []);

  const handlePlacePendingCave = useCallback((wx: number, wz: number) => {
    const draft = pendingCaveDraftRef.current;
    if (!draft) return;
    const newCave: CustomCavePlacement = {
      id: `cave_custom_${Date.now().toString(36)}`,
      name: draft.name,
      originX: Math.round(wx),
      originZ: Math.round(wz),
      gridSize: draft.gridSize,
      cells: draft.cells,
      portals: draft.portals,
      decorDensity: draft.decorDensity,
    };
    setWorldMap((prev) => ({
      ...prev,
      caves: [...(prev.caves ?? []), newCave],
    }));
    setPendingCaveDraft(null);
    soundFX.playCraft();
    setToastMsg(
      langRef.current === 'id'
        ? `Gua "${newCave.name}" diletakkan di [${newCave.originX}, ${newCave.originZ}]!`
        : `Placed cave "${newCave.name}" at [${newCave.originX}, ${newCave.originZ}]!`
    );
  }, []);

  placePendingCaveRef.current = handlePlacePendingCave;

  const handleDeleteCustomCave = useCallback((id: string) => {
    if (activeCaveIdRef.current === id) {
      setCaveModeBridgeRef.current?.(null);
    }
    setWorldMap((prev) => ({
      ...prev,
      caves: (prev.caves ?? []).filter((c) => c.id !== id),
    }));
    setToastMsg(
      langRef.current === 'id' ? 'Gua kustom dihapus & medan dipulihkan.' : 'Custom cave removed.'
    );
  }, []);

  const handleImportWorldMap = (jsonText: string): boolean => {
    try {
      const parsed = JSON.parse(jsonText) as WorldMapData;
      if (!parsed || !Array.isArray(parsed.roads)) {
        setToastMsg(language === 'id' ? 'Format JSON peta tidak valid.' : 'Invalid map JSON format.');
        return false;
      }
      setWorldMap(parsed);
      setSelectedRoadId(null);
      setDraftPoints([]);
      setToastMsg(
        language === 'id'
          ? `Memuat ${parsed.roads.length} jalan dari JSON peta!`
          : `Loaded ${parsed.roads.length} roads from map JSON!`
      );
      return true;
    } catch {
      setToastMsg(language === 'id' ? 'Gagal membaca JSON peta.' : 'Failed to parse map JSON.');
      return false;
    }
  };

  const openEditor2D = useCallback(() => {
    if (battleActiveRef.current) return;
    editorCenterRef.current = {
      x: lastPlayerPosRef.current.x,
      z: lastPlayerPosRef.current.z,
    };
    setSquadModalOpen(false);
    setBuildMode(false);
    setDevTab('EDITOR_2D');
  }, []);

  openEditor2DRef.current = openEditor2D;

  const returnToWorldFrom2D = useCallback((centerOverride?: { x: number; z: number }) => {
    const rawCenter = centerOverride ?? editorCenterRef.current;
    editorCenterRef.current = { x: rawCenter.x, z: rawCenter.z };

    // Sync active world map data before picking a guaranteed walkable spawn tile
    setActiveWorldMap(worldMapRef.current);
    setActiveMapEdits(worldMapRef.current);
    setActiveCaveId(null);
    activeCaveIdRef.current = null;
    setActiveCaveIdUi(null);

    const cx = Math.round(rawCenter.x);
    const cz = Math.round(rawCenter.z);
    let spawnX = cx;
    let spawnZ = cz;
    let found = false;

    for (let r = 0; r <= 5 && !found; r++) {
      for (let dz = -r; dz <= r && !found; dz++) {
        for (let dx = -r; dx <= r && !found; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const tile = sampleWorldTile(cx + dx, cz + dz);
          if (tile.walkable) {
            spawnX = cx + dx;
            spawnZ = cz + dz;
            found = true;
          }
        }
      }
    }

    lastPlayerPosRef.current = { x: spawnX, z: spawnZ };
    rebuildSquadPositions();
    setCoords({ x: spawnX, z: spawnZ });
    targetPanOffsetRef.current = { x: 0, z: 0 };
    currentPanOffsetRef.current = { x: 0, z: 0 };
    setIsCameraPanned(false);
    setBuildMode(false);
    setDevTab('WORLD');
  }, []);

  useEffect(() => {
    if (devTab !== 'WORLD') return;
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const initGraphics = graphicsRef.current;
    const renderer = new THREE.WebGLRenderer({
      antialias: initGraphics.antialias && !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    // Let us own all touch gestures (pinch zoom / two-finger pan) on the canvas.
    renderer.domElement.style.touchAction = 'none';
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    const computeEffectivePixelRatio = () => {
      const baseDpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      return Math.max(0.4, Math.min(2.0, baseDpr * graphicsRef.current.resolutionScale));
    };
    renderer.setPixelRatio(computeEffectivePixelRatio());
    renderer.shadowMap.enabled = initGraphics.shadowQuality !== 'off';
    renderer.shadowMap.type =
      initGraphics.shadowQuality === 'low' ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, Math.max(1, container.clientHeight));
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const handleContextRestored = () => {
      setWebglLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();

    const aspect = container.clientWidth / Math.max(1, container.clientHeight);
    let frustum = targetZoomRef.current;
    const camera = new THREE.OrthographicCamera(
      (-frustum * aspect) / 2,
      (frustum * aspect) / 2,
      frustum / 2,
      -frustum / 2,
      0.1,
      200
    );

    // Fog of War (Unexplored Dimming Shroud + Guaranteed Local Minimum Brightness Floor)
    const fow = createFogOfWarSystem(lastPlayerPosRef.current.x, lastPlayerPosRef.current.z);
    const fowPatchedMaterials = new Set<THREE.Material>();
    const patchWithFow = (mat: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial) => {
      if (fowPatchedMaterials.has(mat)) return;
      fowPatchedMaterials.add(mat);
      applyFogOfWarShader(mat, fow.uniforms);
    };

    // Single Untextured Gouraud Vertex-Color Material for Low-Poly Triangulated Mars Terrain Chunks
    const terrainVertexMat = createGouraudMaterial({ side: THREE.FrontSide });
    patchWithFow(terrainVertexMat);

    // Untextured Gouraud Emissive Crystal Material (per-vertex cyan-to-ice gradient)
    const crystalPropMat = createGouraudMaterial({
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.48,
      side: THREE.FrontSide,
    });

    const sharedMicroSolidMat = createGouraudMaterial({ side: THREE.FrontSide });
    patchWithFow(sharedMicroSolidMat);

    const sharedMicroEmissiveMat = createGouraudMaterial({
      emissive: 0xffffff,
      emissiveIntensity: 0.38,
      side: THREE.FrontSide,
    });
    const colonyWindowMat = new THREE.MeshLambertMaterial({
      color: 0xfef08a,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.85,
      flatShading: false,
    });

    // Sync active road map, water bodies, ecosystem, heightmaps, props & caves BEFORE chunk generation
    setActiveWorldMap(worldMapRef.current);
    setActiveMapEdits(worldMapRef.current);

    // Animated Gouraud Water Material — SSR dihapus (kualitas refleksinya buruk);
    // air memakai refleksi langit/fresnel saja, jauh lebih bersih & hemat GPU.
    const waterHandle = createGouraudWaterMaterial(getActiveEcosystem(), fow.uniforms);

    // Chunk Streaming Registry
    const worldChunkRoot = new THREE.Group();
    scene.add(worldChunkRoot);
    const loadedChunks = new Map<string, BuiltChunk>();
    // Antrian chunk yang menunggu dibangun (diproses bertahap per frame).
    const chunkQueue: { cx: number; cz: number; key: string; d: number }[] = [];
    let lastChunkX = Number.NaN;
    let lastChunkZ = Number.NaN;

    // Auto-generated 3D Road Infrastructure Root (Power Poles, Sagging Catenary Wires, Pipes, Lamps, Mine Rails)
    const roadInfraRoot = new THREE.Group();
    scene.add(roadInfraRoot);
    let roadInfraHandle: RoadInfrastructureHandle | null = null;

    // Reset cave mode cleanly on viewport mount
    setActiveCaveId(activeCaveIdRef.current);

    const rebuildRoadInfrastructure = (data: WorldMapData) => {
      if (roadInfraHandle) {
        roadInfraRoot.remove(roadInfraHandle.group);
        roadInfraHandle.dispose();
        roadInfraHandle = null;
      }
      // Hide underground interior mine rails when viewing the surface desert hill roof above a closed cave
      const visibleRoads = data.roads.filter((r) => {
        if (r.id === 'road_east_mine_rail' && activeCaveIdRef.current !== 'cave_east') return false;
        if (r.id === 'road_south_mine_rail' && activeCaveIdRef.current !== 'cave_south') return false;
        return true;
      });
      roadInfraHandle = buildRoadInfrastructureGroup(
        { ...data, roads: visibleRoads },
        (wx, wz) => getGroundWorldY(sampleWorldTile(wx, wz).height),
        fow.uniforms
      );
      roadInfraRoot.add(roadInfraHandle.group);
    };

    const syncChunksAround = (wx: number, wz: number) => {
      const pcx = Math.floor(wx / CHUNK_SIZE);
      const pcz = Math.floor(wz / CHUNK_SIZE);
      if (pcx === lastChunkX && pcz === lastChunkZ) return;
      lastChunkX = pcx;
      lastChunkZ = pcz;

      // Simpan DUA ring ekstra di luar area pandang sebagai pre-fetch: chunk yang
      // dibutuhkan sudah terpasang jauh sebelum pemain mencapainya, sehingga
      // tidak pernah ada "lubang" latar langit saat berjalan cepat.
      const keepR = CHUNK_VIEW_RADIUS + 2;
      for (const [key, chunk] of loadedChunks.entries()) {
        if (Math.abs(chunk.cx - pcx) > keepR || Math.abs(chunk.cz - pcz) > keepR) {
          worldChunkRoot.remove(chunk.group);
          chunk.dispose();
          loadedChunks.delete(key);
        }
      }

      // Antrikan chunk kosong, urut dari yang TERDEKAT ke pemain. Chunk dibangun
      // bertahap di tick (budget per frame) — dulu 25 chunk dibangun sinkron dan
      // memblok frame sampai ~700ms (penyebab "nyendat").
      chunkQueue.length = 0;
      for (let dz = -keepR; dz <= keepR; dz++) {
        for (let dx = -keepR; dx <= keepR; dx++) {
          const cx = pcx + dx;
          const cz = pcz + dz;
          const key = `${cx},${cz}`;
          if (!loadedChunks.has(key)) chunkQueue.push({ cx, cz, key, d: dx * dx + dz * dz });
        }
      }
      // Urut terdekat dulu supaya area yang terlihat dipenuhi paling awal.
      chunkQueue.sort((a, b) => a.d - b.d);
    };

    // Skirt darurat: bidang tanah besar mengikuti pemain di bawah terrain. Kalau
    // ada lubang chunk (frame pertama / streaming tertinggal), yang terlihat
    // adalah tanah gelap — bukan latar langit pink.
    const skirtGeo = new THREE.PlaneGeometry(900, 900);
    skirtGeo.rotateX(-Math.PI / 2);
    const skirtMat = new THREE.MeshBasicMaterial({
      color: 0x3a2a20,
      depthWrite: false,
      fog: true,
    });
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.renderOrder = -1;
    skirtMesh.position.y = -0.6;
    scene.add(skirtMesh);

    // Bangun chunk dari antrian: 1 chunk per frame selama frame masih sehat.
    // Karena pre-fetch 2 ring, antrian hampir selalu berisi chunk JAUH (tidak
    // terlihat) sehingga build tidak pernah menyebabkan lubang di area pandang.
    let lastFrameMs = 0;
    // Time-budgeted pump: build until a small per-frame budget is spent (min 1 chunk).
    // Slower PCs build fewer chunks per frame but still make steady progress — the old
    // "1 chunk/frame and skip if frame >24ms" gate could stall loading for a long time.
    const pumpChunkQueue = () => {
      if (chunkQueue.length === 0) return;
      const start = performance.now();
      // Give the first fill a larger budget so the visible area appears fast.
      const budget = loadedChunks.size === 0 ? 120 : lastFrameMs > 24 ? 28 : 10;
      let builtCount = 0;
      while (chunkQueue.length > 0) {
        const next = chunkQueue.shift()!;
        if (loadedChunks.has(next.key)) continue;
        const built = buildVoxelChunk(
          next.cx,
          next.cz,
          terrainVertexMat,
          null,
          sharedMicroSolidMat,
          sharedMicroEmissiveMat,
          waterHandle.material
        );
        loadedChunks.set(next.key, built);
        worldChunkRoot.add(built.group);
        builtCount++;
        if (performance.now() - start >= budget) break;
      }
      // Keep the nearest ring filled even if the budget was exceeded by the first build.
      void builtCount;
    };

    // Build initial macro-scale road infrastructure (power poles, sagging wires, pipes, mine tracks)
    rebuildRoadInfrastructure(worldMapRef.current);

    // High-Density Micro-Voxel Colony Buildings, Placed Structures & Drivable Rovers (Dynamic per-map!)
    const landmarkGroup = new THREE.Group();
    scene.add(landmarkGroup);
    const structureDynamicRoot = new THREE.Group();
    landmarkGroup.add(structureDynamicRoot);
    const landmarkDisposables: { dispose: () => void }[] = [];
    let colonyBuildingRigs: {
      rig: MicroVoxelRig;
      x: number;
      z: number;
      opacity: number;
      occluder: boolean;
      caveId: string | null;
    }[] = [];

    interface DrivableRoverEntity {
      id: string;
      label: string;
      rig: MicroVoxelRig;
      x: number;
      z: number;
      y: number;
      rotY: number;
      speed: number;
      engineSoundCd: number;
      headlight: THREE.SpotLight;
      caveId: string | null;
    }
    let drivableRovers: DrivableRoverEntity[] = [];
    let activeDrivingRover: DrivableRoverEntity | null = null;
    const colonyFloorY = getGroundWorldY(2);

    const patchRigMaterialsWithFow = (rig: MicroVoxelRig) => {
      rig.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (
              (m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshStandardMaterial) &&
              m.emissive.getHex() === 0 &&
              m.depthWrite !== false
            ) {
              patchWithFow(m);
            }
          });
        }
      });
    };

    const registerRoverEntity = (
      id: string,
      rig: MicroVoxelRig,
      x: number,
      z: number,
      y: number,
      rotY: number,
      caveId: string | null
    ) => {
      const headlight = new THREE.SpotLight(0xfff4d6, 0, 18, Math.PI / 4.2, 0.65, 1.3);
      headlight.castShadow = false;
      headlight.position.set(x, y + 0.75, z);
      headlight.target.position.set(x + Math.sin(rotY) * 6, y, z + Math.cos(rotY) * 6);
      structureDynamicRoot.add(headlight);
      structureDynamicRoot.add(headlight.target);
      drivableRovers.push({
        id,
        label: 'Mars Explorer Rover',
        rig,
        x,
        z,
        y,
        rotY,
        speed: 0,
        engineSoundCd: 0,
        headlight,
        caveId,
      });
    };

    const rebuildStructureAndRoverRigs = (mapData: WorldMapData) => {
      // Clear previous structures & rovers cleanly
      colonyBuildingRigs.forEach((b) => {
        structureDynamicRoot.remove(b.rig.group);
        b.rig.dispose();
      });
      drivableRovers.forEach((rv) => {
        structureDynamicRoot.remove(rv.headlight);
        structureDynamicRoot.remove(rv.headlight.target);
      });
      colonyBuildingRigs = [];
      drivableRovers = [];
      activeDrivingRover = null;
      setDrivingRoverUi(null);
      setNearbyRover(null);

      // Project-placed 3D Objects (Buildings, Vehicles, Flora, Rocks)
      (mapData.placedObjects ?? []).forEach((po) => {
        const rig = createMicroVoxelRig(po.objectId);
        const baseY = getGroundWorldY(sampleWorldTile(Math.round(po.x), Math.round(po.z)).height);
        const poScale = po.scale && po.scale > 0 ? po.scale : 1;
        const poYOffset = po.yOffset ?? 0;
        rig.group.position.set(po.x, baseY + poYOffset, po.z);
        rig.group.rotation.y = po.rotY;
        rig.group.scale.setScalar(poScale);
        patchRigMaterialsWithFow(rig);
        structureDynamicRoot.add(rig.group);
        const meta = OBJECT_DATABASE.find((m) => m.id === po.objectId);
        colonyBuildingRigs.push({
          rig,
          x: po.x,
          z: po.z,
          opacity: 1,
          occluder: meta?.occluder ?? false,
          caveId: null,
        });
        if (getV4Asset(po.objectId)?.category === 'vehicle') {
          registerRoverEntity(po.id, rig, po.x, po.z, baseY, po.rotY, null);
        }
      });
    };

    rebuildStructureAndRoverRigs(worldMapRef.current);

    // Dynamic 3D Hillside Cave Entrance Portal Archways (covers ALL built-in + custom painted caves!)
    const cavePortalsRoot = new THREE.Group();
    landmarkGroup.add(cavePortalsRoot);
    const cavePortalGroups = new Map<string, THREE.Group[]>();
    const portalRockMat = createGouraudMaterial({ side: THREE.FrontSide });
    const portalTimberMat = createGouraudMaterial({ side: THREE.FrontSide });
    const portalVoidMat = new THREE.MeshBasicMaterial({ color: 0x05040b });
    const portalLampMat = createGouraudMaterial({
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
    });
    patchWithFow(portalRockMat);
    patchWithFow(portalTimberMat);
    const portalPillarGeo = paintGeometryGouraud(
      new THREE.CylinderGeometry(0.55, 0.78, 1.85, 6),
      0xb84e2c,
      0x8b3319,
      0x4e1b0d
    );
    const portalLintelGeo = paintGeometryGouraud(
      new THREE.BoxGeometry(4.4, 0.92, 2.5, 2, 1, 1),
      0xc45834,
      0x8b3319,
      0x521d0e
    );
    const portalFramePostGeo = paintGeometryGouraud(
      new THREE.CylinderGeometry(0.12, 0.15, 1.55, 6),
      0x7c8ca1,
      0x475569,
      0x273242
    );
    const portalFrameBeamGeo = paintGeometryGouraud(
      new THREE.BoxGeometry(3.2, 0.24, 0.28),
      0x7c8ca1,
      0x475569,
      0x273242
    );
    const portalVoidGeo = new THREE.BoxGeometry(2.75, 1.48, 1.65);
    const portalLampGeo = paintGeometryGouraud(
      new THREE.OctahedronGeometry(0.24, 0),
      0xfffbeb,
      0xfef08a,
      0xf59e0b
    );
    landmarkDisposables.push(
      portalRockMat,
      portalTimberMat,
      portalVoidMat,
      portalLampMat,
      portalPillarGeo,
      portalLintelGeo,
      portalFramePostGeo,
      portalFrameBeamGeo,
      portalVoidGeo,
      portalLampGeo
    );

    const rebuildCavePortalMeshes = () => {
      while (cavePortalsRoot.children.length > 0) {
        cavePortalsRoot.remove(cavePortalsRoot.children[0]);
      }
      cavePortalGroups.clear();

      getAllCaveDescriptors().forEach((cave) => {
        const list: THREE.Group[] = [];
        cave.portals.forEach((wp) => {
          const pg = new THREE.Group();
          pg.position.set(
            wp.wx + wp.dirX * 1.25,
            getGroundWorldY(0),
            wp.wz + wp.dirZ * 1.25
          );
          pg.rotation.y = Math.atan2(wp.dirX, wp.dirZ);

          for (const sx of [-1.75, 1.75]) {
            const pillar = new THREE.Mesh(portalPillarGeo, portalRockMat);
            pillar.position.set(sx, 0.92, 0.2);
            pillar.castShadow = true;
            pillar.receiveShadow = true;
            pg.add(pillar);
          }
          const lintel = new THREE.Mesh(portalLintelGeo, portalRockMat);
          lintel.position.set(0, 1.88, 0.35);
          lintel.castShadow = true;
          lintel.receiveShadow = true;
          pg.add(lintel);

          for (const sx of [-1.35, 1.35]) {
            const post = new THREE.Mesh(portalFramePostGeo, portalTimberMat);
            post.position.set(sx, 0.78, -0.78);
            post.castShadow = true;
            pg.add(post);
          }
          const beam = new THREE.Mesh(portalFrameBeamGeo, portalTimberMat);
          beam.position.set(0, 1.54, -0.78);
          beam.castShadow = true;
          pg.add(beam);

          const darkHole = new THREE.Mesh(portalVoidGeo, portalVoidMat);
          darkHole.position.set(0, 0.74, 0.32);
          pg.add(darkHole);

          const lamp = new THREE.Mesh(portalLampGeo, portalLampMat);
          lamp.position.set(0, 1.56, -0.95);
          pg.add(lamp);

          pg.visible = activeCaveIdRef.current !== cave.id;
          cavePortalsRoot.add(pg);
          list.push(pg);
        });
        cavePortalGroups.set(cave.id, list);
      });
    };

    rebuildCavePortalMeshes();

    const propMeshes = new Map<string, THREE.Object3D>();
    const npcRigs = new Map<string, MicroVoxelRig>();

    // Scenario NPCs (AI-authored) → visible actors in the world from project assets.
    const scNpcs = ACTIVE_SCENARIO?.npcs ?? [];
    const fallbackNpcIds: string[] = [];
    const projectCharIds = getAllV4Assets()
      .filter((a) => a.category === 'character' || a.category === 'creature')
      .map((a) => a.id);
    const makeChatSprite = (): THREE.Sprite => {
      const cvs = document.createElement('canvas');
      cvs.width = 64;
      cvs.height = 64;
      const ctx = cvs.getContext('2d')!;
      ctx.clearRect(0, 0, 64, 64);
      // Speech bubble
      ctx.fillStyle = 'rgba(10, 14, 20, 0.92)';
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.95)';
      ctx.lineWidth = 3;
      const bx = 6, by = 6, bw = 52, bh = 44, rad = 12;
      ctx.beginPath();
      ctx.moveTo(bx + rad, by);
      ctx.lineTo(bx + bw - rad, by);
      ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + rad);
      ctx.lineTo(bx + bw, by + bh - rad);
      ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - rad, by + bh);
      ctx.lineTo(bx + rad, by + bh);
      ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - rad);
      ctx.lineTo(bx, by + rad);
      ctx.quadraticCurveTo(bx, by, bx + rad, by);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Tail
      ctx.beginPath();
      ctx.moveTo(30, 50);
      ctx.lineTo(36, 58);
      ctx.lineTo(42, 50);
      ctx.closePath();
      ctx.fill();
      // Chat lines
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(14, 16, 36, 5);
      ctx.fillRect(14, 26, 28, 5);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(14, 36, 20, 5);
      const tex = new THREE.CanvasTexture(cvs);
      tex.colorSpace = THREE.SRGBColorSpace;
      const spr = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }),
      );
      spr.scale.set(0.62, 0.62, 1);
      return spr;
    };
    for (const n of scNpcs) {
      const modelId = n.objectId || '';
      const modelUsable = Boolean(modelId && hasProjectAsset(modelId));
      const finalModel = modelUsable
        ? modelId
        : projectCharIds[0] ?? '__explorer_proxy';
      const y = getGroundWorldY(sampleWorldTile(Math.round(n.x), Math.round(n.z)).height);
      const rig = createMicroVoxelRig(finalModel);
      rig.group.position.set(n.x, y, n.z);
      rig.group.rotation.y = Math.PI * 0.75;
      patchRigMaterialsWithFow(rig);
      rig.group.name = `scnpc_${n.id}`;
      landmarkGroup.add(rig.group);
      npcRigs.set(`scnpc_${n.id}`, rig);
      if (!modelUsable) fallbackNpcIds.push(`${n.id} (${modelId || 'tanpa model'})`);
      // Always-visible chat bubble above NPCs that have a dialogue (no proximity needed).
      if (n.dialogueId) {
        const spr = makeChatSprite();
        spr.position.set(n.x, y + 1.75, n.z);
        spr.name = `scnpc_chat_${n.id}`;
        landmarkGroup.add(spr);
      }
    }
    if (fallbackNpcIds.length > 0 && !scenarioNpcWarnRef.current) {
      scenarioNpcWarnRef.current = true;
      setToastMsg(
        `⚠️ ${fallbackNpcIds.length} NPC pakai model fallback (aset tema belum tersedia di runtime): ${fallbackNpcIds.join(', ')}`,
      );
    }

    const collectedProps = collectedPropsRef.current;

    const groundPickGeo = new THREE.PlaneGeometry(96, 96);
    groundPickGeo.rotateX(-Math.PI / 2);
    const groundPickMat = new THREE.MeshBasicMaterial({ visible: false });
    const groundPickMesh = new THREE.Mesh(groundPickGeo, groundPickMat);
    groundPickMesh.position.y = colonyFloorY;
    // Isolate pick plane to layer 2 so GTAO depth/normal override passes never occlude against it
    groundPickMesh.layers.set(2);
    scene.add(groundPickMesh);

    const lighting = createMarsLightingRig(scene, isSoftwareGl);
    const weatherSystem = createWeatherSystem(scene, isSoftwareGl);

    const markerGeo = new THREE.RingGeometry(0.28, 0.42, 16);
    markerGeo.rotateX(-Math.PI / 2);
    const markerMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const clickMarker = new THREE.Mesh(markerGeo, markerMat);
    clickMarker.visible = false;
    scene.add(clickMarker);

    // Live 3D Polyline Preview Group for Interactive Build Mode Road Editor
    const draftPreviewGroup = new THREE.Group();
    scene.add(draftPreviewGroup);
    const draftPinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.55, 8);
    const draftPinMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const draftRibbonMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    const draftRubberMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    });
    const draftCursorGeo = new THREE.BoxGeometry(1, 0.08, 1);
    const draftCursorMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.55,
    });
    const draftCursorMesh = new THREE.Mesh(draftCursorGeo, draftCursorMat);
    draftCursorMesh.visible = false;
    scene.add(draftCursorMesh);

    const draftDynamicDisposables: { dispose: () => void }[] = [];
    let hoverGridPoint: RoadPoint | null = null;

    const rebuildDraftPreview = () => {
      while (draftPreviewGroup.children.length > 0) {
        draftPreviewGroup.remove(draftPreviewGroup.children[0]);
      }
      draftDynamicDisposables.forEach((d) => d.dispose());
      draftDynamicDisposables.length = 0;

      if (!buildModeRef.current) {
        draftCursorMesh.visible = false;
        return;
      }

      // Live 3D Footprint & Yellow Portal Pin Preview when placing a painted Custom Cave!
      const pendingCave = pendingCaveDraftRef.current;
      if (buildSubTabRef.current === 'CAVE' && pendingCave) {
        draftCursorMesh.visible = false;
        if (!hoverGridPoint) return;
        const gs = pendingCave.gridSize;
        const half = Math.floor(gs / 2);
        const yPrev = colonyFloorY + 0.16;

        // Outer cave footprint guide box
        const footGeo = new THREE.PlaneGeometry(gs, gs);
        footGeo.rotateX(-Math.PI / 2);
        draftDynamicDisposables.push(footGeo);
        const footMesh = new THREE.Mesh(footGeo, draftRibbonMat);
        footMesh.position.set(hoverGridPoint.x, yPrev, hoverGridPoint.z);
        draftPreviewGroup.add(footMesh);

        // Yellow enter/exit portal preview beacons
        pendingCave.portals.forEach((p) => {
          const pin = new THREE.Mesh(draftPinGeo, draftPinMat);
          pin.position.set(hoverGridPoint!.x + (p.lx - half), yPrev + 0.38, hoverGridPoint!.z + (p.lz - half));
          pin.scale.set(1.8, 1.8, 1.8);
          draftPreviewGroup.add(pin);
        });
        return;
      }

      if (buildSubTabRef.current === 'CAVE') {
        draftCursorMesh.visible = false;
        return;
      }

      const w = brushWidthRef.current;
      const pts = draftPointsRef.current;
      const yPrev = colonyFloorY + 0.12;

      if (hoverGridPoint) {
        const hy = getGroundWorldY(sampleWorldTile(hoverGridPoint.x, hoverGridPoint.z).height);
        draftCursorMesh.position.set(hoverGridPoint.x, hy + 0.08, hoverGridPoint.z);
        draftCursorMesh.scale.set(w, 1, w);
        draftCursorMesh.visible = true;
      } else {
        draftCursorMesh.visible = false;
      }

      const addRibbon = (a: RoadPoint, b: RoadPoint, mat: THREE.Material) => {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.1) return;
        const geo = new THREE.PlaneGeometry(w, len);
        geo.rotateX(-Math.PI / 2);
        draftDynamicDisposables.push(geo);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set((a.x + b.x) * 0.5, yPrev, (a.z + b.z) * 0.5);
        mesh.rotation.y = Math.atan2(dx, dz);
        draftPreviewGroup.add(mesh);
      };

      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const pin = new THREE.Mesh(draftPinGeo, draftPinMat);
        pin.position.set(p.x, yPrev + 0.25, p.z);
        draftPreviewGroup.add(pin);
        if (i < pts.length - 1) {
          addRibbon(pts[i], pts[i + 1], draftRibbonMat);
        }
      }

      if (pts.length >= 1 && hoverGridPoint) {
        addRibbon(pts[pts.length - 1], hoverGridPoint, draftRubberMat);
      }
    };

    refreshDraftPreviewRef.current = rebuildDraftPreview;

    // Spawn High-Density 8-Angle Semi-2D Crew + Colony Worker + Macro-World Mars Wildlife!
    const spawn = lastPlayerPosRef.current;
    syncChunksAround(spawn.x, spawn.z);
    // Eager warm-up: synchronously build the nearest chunks so the player spawns on solid
    // ground instead of watching terrain stream in for several seconds.
    pumpChunkQueue();
    pumpChunkQueue();
    pumpChunkQueue();
    const startY = getGroundWorldY(sampleWorldTile(Math.round(spawn.x), Math.round(spawn.z)).height);

    const playerActor = createBillboardActor('player', playerBootRef.current.objectId, spawn.x, spawn.z, startY, null, renderer);
    // Companion actors are derived from the ACTUAL squad roster (index >= 1). This
    // keeps the displayed 3D model in sync with whichever crew member occupies that
    // slot — after firing/recruiting, the model rebuilds from the current roster.
    const followerActors: (BillboardActor | null)[] = [null];
    const actorById = new Map<string, BillboardActor>();
    const squadActorSet = new Set<BillboardActor>();
    actorById.set(playerActor.id, playerActor);
    squadActorSet.add(playerActor);
    squadRef.current.forEach((m, idx) => {
      if (idx === 0) return;
      const fa = createBillboardActor(
        m.id,
        m.objectId,
        spawn.x - 1,
        spawn.z - (idx === 2 ? 1 : 0),
        startY,
        null,
        renderer
      );
      fa.facingYaw = playerActor.facingYaw;
      followerActors[idx] = fa;
      actorById.set(m.id, fa);
      squadActorSet.add(fa);
    });

    // --- CUTSCENE HOST: kamera sinematik + aktor sementara (data-driven) ---
    const cutsceneActors = new Map<string, BillboardActor>();
    const cutsceneActorMoves = new Map<
      string,
      { fromX: number; fromZ: number; toX: number; toZ: number; t: number; ms: number }
    >();
    let cutsceneCam: { x: number; z: number; zoom: number; t: number; ms: number } | null = null;
    let cutsceneCamOverride: { x: number; z: number; zoom: number } | null = null;

    cutsceneHostRef.current = {
      camera: (x, z, zoom, ms) => {
        cutsceneCam = { x, z, zoom, t: 0, ms: Math.max(1, ms) };
        cutsceneCamOverride = cutsceneCamOverride ?? { x, z, zoom };
        cutsceneCamOverride = { x, z, zoom };
      },
      cameraRelease: () => {
        cutsceneCam = null;
        cutsceneCamOverride = null;
      },
      spawn: (id, objectId, x, z, rotY) => {
        if (cutsceneActors.has(id)) return;
        const y = getGroundWorldY(sampleWorldTile(Math.round(x), Math.round(z)).height);
        const actor = createBillboardActor(`cs_${id}`, objectId, x, z, y, null, renderer);
        actor.facingYaw = rotY;
        scene.add(actor.group);
        cutsceneActors.set(id, actor);
      },
      move: (id, x, z, ms) => {
        const actor = cutsceneActors.get(id);
        if (!actor) return;
        cutsceneActorMoves.set(id, {
          fromX: actor.x,
          fromZ: actor.z,
          toX: x,
          toZ: z,
          t: 0,
          ms: Math.max(120, ms),
        });
      },
      despawn: (id) => {
        const actor = cutsceneActors.get(id);
        if (!actor) return;
        scene.remove(actor.group);
        actor.dispose?.();
        cutsceneActors.delete(id);
        cutsceneActorMoves.delete(id);
      },
    };

    // Hostile Enemy Pack Actors (Real-Time Low-Poly Gouraud Models for Turn-Based Battle!)
    const enemyActorMap = new Map<string, BillboardActor>();
    battleEnemiesRef.current.forEach((e) => {
      const ey = getGroundWorldY(sampleWorldTile(Math.round(e.x), Math.round(e.z)).height);
      const actor = createBillboardActor(e.uid, e.objectId, e.x, e.z, ey, null, renderer);
      actor.facingYaw = e.facingYaw;
      enemyActorMap.set(e.uid, actor);
      scene.add(actor.group);
    });

    // 3D Tactical Battle Rings & Weapon/Heal VFX Controller
    const battleVfx = createBattleVfxController(scene);
    battleVfxRef.current = battleVfx;

    // 3D Physical Enemy Loot Drop System (ejected weapons, Mars credits & field items picked up by walking over)
    const lootSystem = createLootDropSystem(
      scene,
      (wx, wz) => getGroundWorldY(sampleWorldTile(Math.round(wx), Math.round(wz)).height),
      (gx, gz) => sampleWorldTile(gx, gz).walkable
    );
    lootSystemRef.current = lootSystem;

    // Mission zone beacon — tall amber light column so distant objectives are visible in-world
    const missionBeacon = new THREE.Group();
    const beaconColumn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 1.0, 36, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      })
    );
    beaconColumn.position.y = 18;
    const beaconRing = new THREE.Mesh(
      new THREE.RingGeometry(2.4, 3.1, 26),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      })
    );
    beaconRing.rotation.x = -Math.PI / 2;
    beaconRing.position.y = 0.18;
    missionBeacon.add(beaconColumn, beaconRing);
    missionBeacon.visible = false;
    scene.add(missionBeacon);
    let beaconKey: string | null = null;
    const updateMissionBeacon = () => {
      // Selama battle suar disembunyikan (sudah sampai titik zonanya), muncul lagi
      // saat battle usai bila misi masih berjalan.
      if (battleActiveRef.current) {
        missionBeacon.visible = false;
        return;
      }
      const active = activeMissions(missionBoardRef.current);
      const m = active[0];
      const zone = m?.objectives.find((o) => o.zoneCenter)?.zoneCenter ?? null;
      if (!m || !zone) {
        missionBeacon.visible = false;
        beaconKey = null;
        return;
      }
      if (beaconKey !== m.id) {
        const gy = getGroundWorldY(sampleWorldTile(Math.round(zone.x), Math.round(zone.z)).height);
        missionBeacon.position.set(zone.x, gy, zone.z);
        beaconKey = m.id;
      }
      missionBeacon.visible = true;
    };

    // Bridge React battle engine strikes -> 3D actor weapon attack animations & exact barrel muzzle coords
    triggerUnitAttackRef.current = (side, id, yaw, weaponKind) => {
      const actor =
        side === 'squad' ? actorById.get(id) : enemyActorMap.get(id);
      if (!actor) return null;
      actor.facingYaw = yaw;
      actor.triggerAttackAnim(
        weaponKind === 'melee' ? 'slash' : weaponKind === 'throw' ? 'throw' : 'fire'
      );
      actor.group.updateMatrixWorld(true);
      return actor.getWeaponMuzzleWorldPos(_muzzlePos);
    };

    // Bridge React battle defense reactions -> 3D block or side-jump dodge animations
    triggerUnitDefenseRef.current = (id, kind, attackFromYaw) => {
      const actor = actorById.get(id);
      if (!actor) return;
      actor.triggerDefenseAnim(kind, attackFromYaw);
    };

    // Wire instant terrain + road infrastructure rebuild callback for Build Mode & Cave Cutaway transitions
    const forceRebuildWorldChunks = () => {
      for (const [key, chunk] of loadedChunks.entries()) {
        worldChunkRoot.remove(chunk.group);
        chunk.dispose();
        loadedChunks.delete(key);
      }
      lastChunkX = Number.NaN;
      lastChunkZ = Number.NaN;
      syncChunksAround(playerActor.x, playerActor.z);
    };

    const applyCaveMode = (nextCaveId: string | null) => {
      if (activeCaveIdRef.current === nextCaveId) return;
      activeCaveIdRef.current = nextCaveId;
      setActiveCaveId(nextCaveId);
      setActiveCaveIdUi(nextCaveId);

      const cave = nextCaveId
        ? getAllCaveDescriptors().find((c) => c.id === nextCaveId) ?? null
        : null;
      fow.setCaveMode(Boolean(cave), cave?.cx ?? 0, cave?.cz ?? 0, cave?.radius ?? 18);

      // Hide hillside portal arches for the cave we entered; keep all other caves' portals visible on surface
      cavePortalGroups.forEach((list, cid) => {
        list.forEach((pg) => {
          pg.visible = nextCaveId !== cid;
        });
      });
      // Show underground buildings/vehicles only when inside their cave and snap to sunken floor height!
      colonyBuildingRigs.forEach((b) => {
        if (b.caveId) {
          b.rig.group.visible = nextCaveId === b.caveId;
          if (b.rig.group.visible) {
            b.rig.group.position.y = getGroundWorldY(sampleWorldTile(Math.round(b.x), Math.round(b.z)).height);
          }
        }
      });

      rebuildRoadInfrastructure(worldMapRef.current);
      forceRebuildWorldChunks();
    };

    setCaveModeBridgeRef.current = applyCaveMode;

    const livingActorController = createLivingActorWorldController(
      scene,
      container,
      (wx, wz) => getGroundWorldY(sampleWorldTile(Math.round(wx), Math.round(wz)).height),
      (wx, wz) => sampleWorldTile(wx, wz).walkable
    );
    livingControllerRef.current = livingActorController;
    livingActorController.sync(worldMapRef.current.livingActors ?? []);

    const syncColonyPropsVisibilityForMap = (_includeColony: boolean) => {
      // Built-in hardcoded colony props removed; project objects/living actors sync via placedObjects & livingActors.
    };

    rebuildMapWorldRef.current = (nextData: WorldMapData) => {
      setActiveWorldMap(nextData);
      setActiveMapEdits(nextData);
      waterHandle.applyEcosystem(getActiveEcosystem());
      rebuildStructureAndRoverRigs(nextData);
      rebuildCavePortalMeshes();
      rebuildRoadInfrastructure(nextData);
      livingActorController.sync(nextData.livingActors ?? []);
      forceRebuildWorldChunks();
    };

    rendererRef.current = renderer;

    const worldNonEnemyActors: BillboardActor[] = [];

    const syncActorLists = () => {
      worldNonEnemyActors.length = 0;
      worldNonEnemyActors.push(
        playerActor,
        ...followerActors.filter((a): a is BillboardActor => Boolean(a)),
      );
      allActors.length = 0;
      allActors.push(...worldNonEnemyActors, ...Array.from(enemyActorMap.values()));
    };

    // Rebuild the on-foot squad actors (slots 1 & 2, and any further members) from
    // the CURRENT squad roster. Used when recruiting (new member gets its own model
    // / objectId) or dismissing (slot empties out / actor removed).
    const rebuildSquadActors = () => {
      const px = playerActor.x;
      const pz = playerActor.z;
      const baseY = getGroundWorldY(sampleWorldTile(Math.round(px), Math.round(pz)).height);

      for (let i = 1; i < followerActors.length; i++) {
        const old = followerActors[i];
        if (!old) continue;
        scene.remove(old.group);
        old.dispose();
        if (actorById.get(old.id) === old) actorById.delete(old.id);
        squadActorSet.delete(old);
      }
      followerActors.length = 1;

      for (let i = 1; i < squadRef.current.length; i++) {
        const m = squadRef.current[i];
        if (!m) continue;
        const newActor = createBillboardActor(
          m.id,
          m.objectId,
          px - 1,
          pz - (i === 2 ? 1 : 0),
          baseY,
          null,
          renderer
        );
        newActor.facingYaw = playerActor.facingYaw;
        followerActors[i] = newActor;
        actorById.set(m.id, newActor);
        squadActorSet.add(newActor);
        scene.add(newActor.group);
      }
      syncActorLists();
      rebuildSquadPositions();
    };
    rebuildSquadActorsRef.current = rebuildSquadActors;

    let allActors: BillboardActor[] = [];
    syncActorLists();
    worldNonEnemyActors.forEach((a) => scene.add(a.group));

    // Real-Time Screen-Space Ambient Occlusion (GTAO + Poisson Denoise) on GPU
    let composer: EffectComposer | null = null;
    let composerRenderTarget: THREE.WebGLRenderTarget | null = null;
    let gtaoPass: GTAOPass | null = null;
    let outputPass: OutputPass | null = null;

    if (!isSoftwareGl) {
      const initW = Math.max(1, container.clientWidth);
      const initH = Math.max(1, container.clientHeight);
      composerRenderTarget = new THREE.WebGLRenderTarget(initW, initH, {
        type: THREE.HalfFloatType,
        samples: graphicsRef.current.antialias ? 4 : 0,
      });
      composer = new EffectComposer(renderer, composerRenderTarget);
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(initW, initH);

      const renderPass = new RenderPass(scene, camera);
      composer.addPass(renderPass);

      gtaoPass = new GTAOPass(scene, camera, initW, initH);
      gtaoPass.output = GTAOPass.OUTPUT.Default;
      gtaoPass.blendIntensity = 0.85;
      gtaoPass.updateGtaoMaterial({
        radius: 0.68,
        distanceExponent: 1.45,
        thickness: 1.35,
        scale: 1.15,
        samples: 16,
        distanceFallOff: 0.9,
      });
      gtaoPass.updatePdMaterial({
        lumaPhi: 10,
        depthPhi: 2,
        normalPhi: 3,
        radius: 5,
        radiusExponent: 2,
        rings: 2,
        samples: 12,
      });
      composer.addPass(gtaoPass);

      outputPass = new OutputPass();
      composer.addPass(outputPass);
    }

    // Guarantee main viewport & GTAO buffers match full container size + resolution scale
    const syncRendererSize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const asp = w / h;
      camera.left = (-frustum * asp) / 2;
      camera.right = (frustum * asp) / 2;
      camera.top = frustum / 2;
      camera.bottom = -frustum / 2;
      camera.updateProjectionMatrix();
      const effRatio = computeEffectivePixelRatio();
      renderer.setPixelRatio(effRatio);
      renderer.setSize(w, h);
      if (composer) {
        composer.setPixelRatio(effRatio);
        composer.setSize(w, h);
      }
      if (gtaoPass) {
        gtaoPass.setSize(w, h);
      }
    };

    let lastShadowEnabled = renderer.shadowMap.enabled;
    const applyLiveGraphics = () => {
      const g = graphicsRef.current;
      const wantShadow = g.shadowQuality !== 'off';
      renderer.shadowMap.enabled = wantShadow;
      lighting.sunLight.castShadow = wantShadow;

      if (wantShadow) {
        const targetRes = shadowQualityToMapSize(g.shadowQuality);
        const wantType = g.shadowQuality === 'low' ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
        const sizeChanged = lighting.sunLight.shadow.mapSize.width !== targetRes;
        const typeChanged = renderer.shadowMap.type !== wantType;
        if (sizeChanged) {
          lighting.sunLight.shadow.mapSize.set(targetRes, targetRes);
          if (lighting.sunLight.shadow.map) {
            lighting.sunLight.shadow.map.dispose();
            lighting.sunLight.shadow.map = null;
          }
        }
        if (typeChanged) {
          renderer.shadowMap.type = wantType;
        }
        renderer.shadowMap.needsUpdate = true;
      }

      if (lastShadowEnabled !== wantShadow) {
        lastShadowEnabled = wantShadow;
        scene.traverse((obj) => {
          const m = (obj as THREE.Mesh).material;
          if (!m) return;
          if (Array.isArray(m)) {
            m.forEach((mat) => {
              mat.needsUpdate = true;
            });
          } else {
            m.needsUpdate = true;
          }
        });
      }

      syncRendererSize();
    };
    applyLiveGraphicsRef.current = applyLiveGraphics;
    applyLiveGraphics();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const keys: Record<string, boolean> = {};
    let clickMoveTarget: { x: number; z: number } | null = null;
    let keyboardSprinting = false;
    let clickSprinting = false;
    const lastDirTapTime: Record<string, number> = {};
    let lastGroundClickTime = 0;
    let lastGroundClickPt: { x: number; z: number } | null = null;
    const MOVE_KEYS = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
    ]);
    const trailHistory: { x: number; z: number }[] = Array.from({ length: 28 }, () => ({
      x: spawn.x,
      z: spawn.z,
    }));

    const syncCollectedPropsVisibility = () => {
      syncColonyPropsVisibilityForMap(worldMapRef.current.includeDefaultColony !== false);
    };
    syncCollectedPropsVisibilityRef.current = syncCollectedPropsVisibility;
    syncCollectedPropsVisibility();
    const enemyRoamState = new Map<string, { targetX: number; targetZ: number; waitUntil: number }>();
    let lastEnergyTick = 0;
    let prevMissionTOD = 16.6;
    let worldPackNextSpawn = 0;
    let fpsFrames = 0;
    let fpsLastSample = performance.now();
    const fpsHistory: number[] = [];

    const findNearestEnterableBuilding = (px: number, pz: number) => {
      let best: {
        buildingKey: string;
        objectId: string;
        dist: number;
        isBar?: boolean;
        special?: 'mission_board' | 'bank';
      } | null = null;

      for (const po of worldMapRef.current.placedObjects ?? []) {
        const meta = OBJECT_DATABASE.find((o) => o.id === po.objectId);
        if (!meta || meta.category !== 'building' || getV4Asset(po.objectId)?.category === 'vehicle') {
          continue;
        }
        const d = Math.hypot(po.x - px, po.z - pz);
        // Wider footprint for scaled-up buildings so you can still reach the door.
        const enterDist = 3.4 * (po.scale && po.scale > 1 ? po.scale : 1);
        if (d <= enterDist && (!best || d < best.dist)) {
          // Role comes from the actual placed object (never hard-coded ids).
          const role = inferPlacementRole(po.objectId);
          const special =
            role === 'mission_board'
              ? ('mission_board' as const)
              : role === 'bank'
                ? ('bank' as const)
                : undefined;
          const isBar = role === 'tavern' || isBarBuilding(po.objectId);
          best = { buildingKey: po.id, objectId: po.objectId, dist: d, isBar, special };
        }
      }

      if (!best) return null;
      const resolved = resolveBuildingInterior(
        best.buildingKey,
        best.objectId,
        worldMapRef.current.buildingInteriors
      );
      const specialLabel =
        best.special === 'mission_board'
          ? langRef.current === 'id'
            ? 'Papan Misi'
            : 'Mission Board'
          : best.special === 'bank'
          ? langRef.current === 'id'
            ? 'Bank Deposit'
            : 'Deposit Bank'
          : null;
      return {
        buildingKey: best.isBar ? BAR_FACILITY.buildingKey : best.buildingKey,
        objectId: best.objectId,
        label: specialLabel ?? (best.isBar ? BAR_FACILITY.nameId : resolved.name),
        isBar: best.isBar,
        special: best.special,
      };
    };

    const findNearestRover = (px: number, pz: number): DrivableRoverEntity | null => {
      let best: DrivableRoverEntity | null = null;
      let bestDist = 3.1;
      for (const rv of drivableRovers) {
        if (rv.caveId !== activeCaveIdRef.current) continue;
        const d = Math.hypot(rv.x - px, rv.z - pz);
        if (d < bestDist) {
          bestDist = d;
          best = rv;
        }
      }
      return best;
    };

    const dismountActiveRover = () => {
      if (!activeDrivingRover) return;
      const rv = activeDrivingRover;
      rv.speed = 0;
      activeDrivingRover = null;
      soundFX.stopRoverHum();
      roverStickActive.current = false;
      roverStickRef.current = { x: 0, z: 0 };
      setDrivingRoverUi(null);

      // Find nearest walkable dry tile next to rover so player never dismounts inside rock or deep sea
      let exitX = rv.x + Math.cos(rv.rotY) * 1.65;
      let exitZ = rv.z - Math.sin(rv.rotY) * 1.65;
      const offsets = [
        [1.7, 0],
        [-1.7, 0],
        [0, 1.7],
        [0, -1.7],
        [2.2, 1.2],
        [-2.2, -1.2],
      ];
      for (const [ox, oz] of offsets) {
        const cx = rv.x + ox;
        const cz = rv.z + oz;
        const t = sampleWorldTile(Math.round(cx), Math.round(cz));
        if (t.walkable && (!t.waterInfo || t.waterInfo.isShoreBank)) {
          exitX = cx;
          exitZ = cz;
          break;
        }
      }
      playerActor.x = exitX;
      playerActor.z = exitZ;
      for (let i = 1; i < followerActors.length; i++) {
        const fa = followerActors[i];
        if (!fa) continue;
        fa.x = exitX - (i === 1 ? 0.8 : 0);
        fa.z = exitZ - (i === 2 ? 0.8 : 0);
      }
      for (let i = 0; i < trailHistory.length; i++) {
        trailHistory[i] = { x: exitX, z: exitZ };
      }
      soundFX.playRoverBoard(false);
      setToastMsg(
        langRef.current === 'id'
          ? 'Turun dari Rover — eksplorasi jalan kaki.'
          : 'Exited Rover — exploring on foot.'
      );
    };

    const toggleRoverDrive = () => {
      if (battleActiveRef.current || activeBuildingInteriorRef.current) return;
      if (activeDrivingRover) {
        dismountActiveRover();
        return;
      }
      const nearRv = findNearestRover(playerActor.x, playerActor.z);
      if (!nearRv) return;
      activeDrivingRover = nearRv;
      activeDrivingRover.speed = 0;
      clickMoveTarget = null;
      clickMarker.visible = false;
      soundFX.playRoverBoard(true);
      setDrivingRoverUi({ id: nearRv.id, speedKmh: 0, boost: false });
      setNearbyRover(null);
      setToastMsg(
        langRef.current === 'id'
          ? 'Mengemudikan Rover! WASD kemudi, Shift Turbo, F / V turun.'
          : 'Driving Rover! WASD steer, Shift Turbo, F / V dismount.'
      );
    };

    toggleRoverDriveRef.current = toggleRoverDrive;
    exitRoverRef.current = () => {
      if (activeDrivingRover) dismountActiveRover();
    };

    const triggerNearbyInteraction = () => {
      // If currently driving a Rover, pressing [F] cleanly dismounts!
      if (activeDrivingRover) {
        dismountActiveRover();
        return;
      }

      const px = Math.round(playerActor.x);
      const pz = Math.round(playerActor.z);

      const nearRv = findNearestRover(playerActor.x, playerActor.z);
      if (nearRv) {
        toggleRoverDrive();
        return;
      }
      const bldg = findNearestEnterableBuilding(playerActor.x, playerActor.z);
      if (bldg) {
        if (bldg.special === 'mission_board') {
          soundFX.playClick();
          setMissionModalOpen(true);
          return;
        }
        if (bldg.special === 'bank') {
          soundFX.playClick();
          setBankModalOpen(true);
          return;
        }
        soundFX.playStep();
        setActiveBuildingInterior({ buildingKey: bldg.buildingKey, objectId: bldg.objectId });
        return;
      }

      // Scenario NPC talk — only when actually nearby (generous range), so F never
      // hijacks other contextual actions from across the map.
      const scActive = ACTIVE_SCENARIO;
      let scNpc: { id: string; dialogueId?: string; x: number; z: number } | null = null;
      let bestTalkDist = 5.0;
      for (const n of scActive?.npcs ?? []) {
        if (!n.dialogueId) continue;
        const d = Math.hypot(n.x - px, n.z - pz);
        if (d <= bestTalkDist) {
          bestTalkDist = d;
          scNpc = n;
        }
      }
      if (scNpc?.dialogueId) {
        soundFX.playClick();
        setActiveDialogueId(scNpc.dialogueId);
        return;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (activeBuildingInteriorRef.current) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (MOVE_KEYS.has(e.code) && !e.repeat) {
        const now = performance.now();
        if (now - (lastDirTapTime[e.code] ?? 0) <= 320) {
          keyboardSprinting = true;
        }
        lastDirTapTime[e.code] = now;
      }
      keys[e.code] = true;
      if (e.code === 'KeyQ') {
        targetYawRef.current -= Math.PI / 4;
      } else if (e.code === 'KeyE') {
        targetYawRef.current += Math.PI / 4;
      } else if (e.code === 'KeyC') {
        targetPanOffsetRef.current = { x: 0, z: 0 };
        setIsCameraPanned(false);
      } else if (e.code === 'KeyL') {
        handleUpdateGraphics({ ...graphicsRef.current, lampEnabled: !graphicsRef.current.lampEnabled });
      } else if (e.code === 'KeyH' && !battleActiveRef.current) {
        setDockCollapsed((p) => !p);
      } else if (e.code === 'KeyM' && !battleActiveRef.current) {
        setBigMapOpen((p) => !p);
      } else if (e.code === 'KeyJ' && !battleActiveRef.current) {
        setJournalOpen((p) => !p);
      } else if (e.code === 'KeyG') {
        if (battleActiveRef.current) {
          setToastMsg(
            langRef.current === 'id'
              ? 'Jendela Grup hanya bisa dibuka di luar battle.'
              : 'Squad window can only be opened outside battle.'
          );
        } else {
          setSystemMenuOpen(false);
          setSquadModalTab('roster');
          setSquadModalOpen((p) => !p);
        }
      } else if (e.code === 'Space' && battleActiveRef.current) {
        e.preventDefault();
        if (activeTurnRef.current?.id === 'player' && battleOutcomeRef.current === 'active') {
          endPlayerTurnRef.current?.();
        }
      } else if (e.code === 'KeyB' && !battleActiveRef.current) {
        openEditor2DRef.current?.();
      } else if (e.code === 'Enter' && buildModeRef.current) {
        commitDraftRef.current?.();
      } else if (e.code === 'Escape') {
        if (activeDialogueRef.current) {
          setActiveDialogueId(null);
        } else if (journalOpenRef.current) {
          setJournalOpen(false);
        } else if (bigMapOpenRef.current) {
          setBigMapOpen(false);
        } else if (missionModalOpenRef.current) {
          setMissionModalOpen(false);
        } else if (bankModalOpenRef.current) {
          setBankModalOpen(false);
        } else if (activeFacilityRef.current) {
          setActiveFacility(null);
        } else if (systemMenuOpenRef.current) {
          setSystemMenuOpen(false);
        } else if (squadModalOpenRef.current) {
          setSquadModalOpen(false);
        } else if (pendingCaveDraftRef.current) {
          setPendingCaveDraft(null);
        } else if (buildModeRef.current) {
          if (draftPointsRef.current.length > 0) {
            setDraftPoints([]);
          } else {
            setBuildMode(false);
          }
        } else if (!battleActiveRef.current) {
          setSaveSlots(listEngineSaveSlots());
          setSystemMenuOpen(true);
        }
      } else if (
        e.code === 'KeyV' &&
        !battleActiveRef.current &&
        !systemMenuOpenRef.current &&
        !activeFacilityRef.current &&
        !mapManagerOpenRef.current
      ) {
        toggleRoverDrive();
      } else if (
        e.code === 'KeyF' &&
        !battleActiveRef.current &&
        !systemMenuOpenRef.current &&
        !activeFacilityRef.current &&
        !mapManagerOpenRef.current &&
        !activeDialogueRef.current
      ) {
        triggerNearbyInteraction();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
      const anyMoveHeld =
        keys['KeyW'] ||
        keys['KeyA'] ||
        keys['KeyS'] ||
        keys['KeyD'] ||
        keys['ArrowUp'] ||
        keys['ArrowDown'] ||
        keys['ArrowLeft'] ||
        keys['ArrowRight'];
      if (!anyMoveHeld) keyboardSprinting = false;
    };

    const raycastGroundTile = (clientX: number, clientY: number): RoadPoint | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);
      _raycaster.layers.enable(2);
      const hits = _raycaster.intersectObject(groundPickMesh, false);
      if (hits.length === 0) return null;
      return {
        x: Math.round(hits[0].point.x),
        z: Math.round(hits[0].point.z),
      };
    };

    // 2.5D Isometric Camera Panning State (Right-Click Drag or Middle-Click Drag)
    let isPanning = false;
    let panPointerId = -1;
    let panLastX = 0;
    let panLastY = 0;
    let panDraggedDist = 0;
    let panButton = -1;

    const onPointerMove = (e: PointerEvent) => {
      // Drag-to-steer: while driving, dragging away from the press point steers the Rover.
      if (roverDragSteer.current && e.pointerId === roverDragPointerId.current) {
        const dx = e.clientX - roverDragOrigin.current.x;
        const dy = e.clientY - roverDragOrigin.current.y;
        const dist = Math.hypot(dx, dy);
        const dead = 6;
        const maxR = 120;
        if (dist <= dead) {
          roverStickRef.current = { x: 0, z: 0 };
          roverStickActive.current = false;
          stickRunRef.current = false;
        } else {
          const mag = Math.min(1, (dist - dead) / (maxR - dead));
          roverStickRef.current = { x: (dx / dist) * mag, z: (-dy / dist) * mag };
          roverStickActive.current = true;
          roverDragMoved.current = true;
          // Push the stick near its edge to sprint (on-foot only; rover uses Shift for turbo).
          stickRunRef.current = roverDragMode.current === 'foot' && mag > 0.62;
        }
        return;
      }

      if (isPanning && e.pointerId === panPointerId) {
        const dx = e.clientX - panLastX;
        const dy = e.clientY - panLastY;
        panLastX = e.clientX;
        panLastY = e.clientY;
        panDraggedDist += Math.hypot(dx, dy);

        const viewH = Math.max(1, container.clientHeight);
        const worldPerPx = frustum / viewH;
        const rgtX = Math.cos(cameraYaw);
        const rgtZ = -Math.sin(cameraYaw);
        const fwdX = -Math.sin(cameraYaw);
        const fwdZ = -Math.cos(cameraYaw);
        const dragRight = -dx * worldPerPx;
        const dragForward = dy * worldPerPx * 1.68;

        targetPanOffsetRef.current.x = THREE.MathUtils.clamp(
          targetPanOffsetRef.current.x + rgtX * dragRight + fwdX * dragForward,
          -28,
          28
        );
        targetPanOffsetRef.current.z = THREE.MathUtils.clamp(
          targetPanOffsetRef.current.z + rgtZ * dragRight + fwdZ * dragForward,
          -28,
          28
        );

        if (panDraggedDist >= 3) {
          renderer.domElement.style.cursor = 'grabbing';
        }
        return;
      }

      if (!buildModeRef.current) return;
      const pt = raycastGroundTile(e.clientX, e.clientY);
      if (
        pt &&
        (!hoverGridPoint || hoverGridPoint.x !== pt.x || hoverGridPoint.z !== pt.z)
      ) {
        hoverGridPoint = pt;
        rebuildDraftPreview();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (
        squadModalOpenRef.current ||
        systemMenuOpenRef.current ||
        activeFacilityRef.current ||
        activeBuildingInteriorRef.current
      ) {
        return;
      }

      // Right-click or Middle-click drag pans the 2.5D camera in BOTH Exploration & Battle!
      if (e.button === 2 || e.button === 1) {
        if (e.button === 1) e.preventDefault();
        isPanning = true;
        panPointerId = e.pointerId;
        panButton = e.button;
        panLastX = e.clientX;
        panLastY = e.clientY;
        panDraggedDist = 0;
        try {
          renderer.domElement.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture failures on synthetic events
        }
        return;
      }

      // Turn-Based Battle Click Handler (Click enemy to attack, or click terrain in Move mode)
      if (battleActiveRef.current) {
        if (e.button !== 0) return;
        if (activeTurnRef.current?.id !== 'player' || battleOutcomeRef.current !== 'active') return;
        const pt = raycastGroundTile(e.clientX, e.clientY);
        if (!pt) return;

        // Direct click on or near any living enemy triggers weapon attack!
        const clickedEnemy = battleEnemiesRef.current.find(
          (en) => en.alive && Math.hypot(en.x - pt.x, en.z - pt.z) <= 1.45
        );
        if (clickedEnemy) {
          playerAttackRef.current?.(clickedEnemy.uid);
          return;
        }

        if (playerBattleModeRef.current === 'move') {
          playerMoveTileRef.current?.(pt.x, pt.z);
        }
        return;
      }

      if (buildModeRef.current) {
        // Cave Placement Mode: click 3D terrain to stamp the painted Grayscale Cave!
        if (buildSubTabRef.current === 'CAVE') {
          if (e.button === 0 && pendingCaveDraftRef.current) {
            const pt = raycastGroundTile(e.clientX, e.clientY);
            if (pt) {
              placePendingCaveRef.current?.(pt.x, pt.z);
            }
          }
          return;
        }

        if (e.button !== 0) return;
        const pt = raycastGroundTile(e.clientX, e.clientY);
        if (!pt) return;

        // Double-click finishes the current polyline road
        if (e.detail >= 2 && draftPointsRef.current.length >= 2) {
          soundFX.playCraft();
          commitDraftRef.current?.();
          return;
        }

        soundFX.playClick();
        setSelectedRoadId(null);
        setDraftPoints((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.x === pt.x && last.z === pt.z) return prev;
          return [...prev, pt];
        });
        return;
      }

      // DRIVING ROVER or ON-FOOT: left-click / touch starts a drag-to-steer joystick whose
      // center is the press point. Click (no drag) still sets a destination; drag steers directly.
      // Double-tap while on foot = sprint.
      const startStick = activeDrivingRover || !buildModeRef.current;
      if (startStick && e.button === 0) {
        roverDragSteer.current = true;
        roverDragMode.current = activeDrivingRover ? 'rover' : 'foot';
        roverDragPointerId.current = e.pointerId;
        roverDragOrigin.current = { x: e.clientX, y: e.clientY };
        roverDragMoved.current = false;
        roverStickRef.current = { x: 0, z: 0 };
        roverStickActive.current = false;
        if (!activeDrivingRover) {
          // Defer the walk destination to pointerup so a drag becomes joystick steering.
          clickMoveTarget = null;
          clickMarker.visible = false;
        }
        try {
          renderer.domElement.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture failures on synthetic events
        }
        return;
      }

      if (e.button !== 0) return;
      const pt = raycastGroundTile(e.clientX, e.clientY);
      if (pt) {
        const clickedLiving = livingActorController.findNearest(pt.x, pt.z, 1.45);
        if (clickedLiving) {
          soundFX.playClick();
          setToastMsg(`${clickedLiving.placed.name}: "${clickedLiving.bark}"`);
          return;
        }
        const tile = sampleWorldTile(pt.x, pt.z);
        if (tile.walkable) {
          const now = performance.now();
          const isDoubleClick =
            lastGroundClickPt !== null &&
            now - lastGroundClickTime <= 360 &&
            Math.hypot(pt.x - lastGroundClickPt.x, pt.z - lastGroundClickPt.z) <= 2.2;
          lastGroundClickTime = now;
          lastGroundClickPt = { x: pt.x, z: pt.z };
          clickSprinting = isDoubleClick;
          clickMoveTarget = { x: pt.x, z: pt.z };
          clickMarker.position.set(pt.x, getGroundWorldY(tile.height) + 0.04, pt.z);
          clickMarker.visible = true;
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      // End drag-to-steer for the Rover (steering vector resets; speed decays via physics).
      if (roverDragSteer.current && e.pointerId === roverDragPointerId.current) {
        roverDragSteer.current = false;
        roverDragPointerId.current = null;
        roverStickRef.current = { x: 0, z: 0 };
        roverStickActive.current = false;
        renderer.domElement.style.cursor = '';
        try {
          renderer.domElement.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        // A press without meaningful drag = set a travel destination.
        if (!roverDragMoved.current && e.button === 0) {
          const pt = raycastGroundTile(e.clientX, e.clientY);
          if (pt) {
            const tile = sampleWorldTile(pt.x, pt.z);
            if (tile.walkable) {
              if (roverDragMode.current === 'foot') {
                // Double-tap on foot = sprint to the destination.
                const now = performance.now();
                const isDoubleTap =
                  lastGroundClickPt !== null &&
                  now - lastGroundClickTime <= 360 &&
                  Math.hypot(pt.x - lastGroundClickPt.x, pt.z - lastGroundClickPt.z) <= 2.2;
                lastGroundClickTime = now;
                lastGroundClickPt = { x: pt.x, z: pt.z };
                clickSprinting = isDoubleTap;
              } else {
                clickSprinting = false;
              }
              clickMoveTarget = { x: pt.x, z: pt.z };
              clickMarker.position.set(pt.x, getGroundWorldY(tile.height) + 0.04, pt.z);
              clickMarker.visible = true;
            }
          }
        }
        stickRunRef.current = false;
        return;
      }

      if (!isPanning || e.pointerId !== panPointerId) return;
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      renderer.domElement.style.cursor = '';

      // Quick right-click (without dragging) still cancels/undoes inside Build Mode
      if (panButton === 2 && panDraggedDist < 5 && buildModeRef.current) {
        if (buildSubTabRef.current === 'CAVE' && pendingCaveDraftRef.current) {
          setPendingCaveDraft(null);
        } else if (buildSubTabRef.current === 'ROAD') {
          setDraftPoints((prev) => prev.slice(0, -1));
        }
      }

      isPanning = false;
      panPointerId = -1;
      panButton = -1;
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetZoomRef.current = THREE.MathUtils.clamp(
        targetZoomRef.current + e.deltaY * 0.015,
        8,
        34
      );
    };

    // ---- Touch gestures: two-finger pinch = zoom, two-finger drag = pan ----
    // Single-finger taps/drags are left untouched so walk / attack / build taps keep working.
    const touchPointers = new Map<number, { x: number; y: number }>();
    let touchPinchStartDist = 0;
    let touchPinchStartZoom = targetZoomRef.current;
    let touchPanLast = { x: 0, y: 0 };
    let touchGestureActive = false;

    const touchDist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.hypot(a.x - b.x, a.y - b.y);

    const onTouchPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      if (
        squadModalOpenRef.current ||
        systemMenuOpenRef.current ||
        activeFacilityRef.current ||
        activeBuildingInteriorRef.current
      ) {
        return;
      }
      touchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPointers.size === 2) {
        const [a, b] = [...touchPointers.values()];
        touchPinchStartDist = Math.max(1, touchDist(a, b));
        touchPinchStartZoom = targetZoomRef.current;
        touchPanLast = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        touchGestureActive = true;
        // Cancel any single-finger click/walk target once the second finger lands.
        clickMoveTarget = null;
        clickSprinting = false;
        try {
          renderer.domElement.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture failures
        }
      }
    };

    const onTouchPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !touchPointers.has(e.pointerId)) return;
      touchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!touchGestureActive || touchPointers.size < 2) return;

      const [a, b] = [...touchPointers.values()];

      // Pinch -> zoom (spread = zoom in, pinch = zoom out)
      const dist = Math.max(1, touchDist(a, b));
      targetZoomRef.current = THREE.MathUtils.clamp(
        touchPinchStartZoom - (dist - touchPinchStartDist) * 0.035,
        8,
        34
      );

      // Two-finger drag -> pan
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const dx = mid.x - touchPanLast.x;
      const dy = mid.y - touchPanLast.y;
      touchPanLast = mid;

      const viewH = Math.max(1, container.clientHeight);
      const worldPerPx = frustum / viewH;
      const rgtX = Math.cos(cameraYaw);
      const rgtZ = -Math.sin(cameraYaw);
      const fwdX = -Math.sin(cameraYaw);
      const fwdZ = -Math.cos(cameraYaw);
      const dragRight = -dx * worldPerPx;
      const dragForward = dy * worldPerPx * 1.68;
      targetPanOffsetRef.current.x = THREE.MathUtils.clamp(
        targetPanOffsetRef.current.x + rgtX * dragRight + fwdX * dragForward,
        -28,
        28
      );
      targetPanOffsetRef.current.z = THREE.MathUtils.clamp(
        targetPanOffsetRef.current.z + rgtZ * dragRight + fwdZ * dragForward,
        -28,
        28
      );
    };

    const onTouchPointerUp = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      touchPointers.delete(e.pointerId);
      if (touchPointers.size < 2) {
        touchGestureActive = false;
        if (touchPointers.size === 1) {
          // Re-anchor so a lingering finger doesn't jump the camera.
          const [only] = [...touchPointers.values()];
          touchPanLast = { x: only.x, y: only.y };
        }
      }
    };

    const onResize = () => {
      syncRendererSize();
    };

    const resizeObserver = new ResizeObserver(() => {
      syncRendererSize();
    });
    resizeObserver.observe(container);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('pointerdown', onTouchPointerDown);
    renderer.domElement.addEventListener('pointermove', onTouchPointerMove);
    renderer.domElement.addEventListener('pointerup', onTouchPointerUp);
    renderer.domElement.addEventListener('pointercancel', onTouchPointerUp);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', onResize);

    const canStepTo = (nx: number, nz: number, fromX: number, fromZ: number): boolean => {
      const gx = Math.round(nx);
      const gz = Math.round(nz);
      const nextTile = sampleWorldTile(gx, gz);
      if (!nextTile.walkable) return false;
      const curTile = sampleWorldTile(Math.round(fromX), Math.round(fromZ));
      // Toleransi langkah ±64 level (~0.56 m) — setara desain lama 2×0.28 m.
      return Math.abs(nextTile.height - curTile.height) <= 64;
    };

    const drawMinimap = (px: number, pz: number) => {
      const cvs = minimapCanvasRef.current;
      if (!cvs) return;
      const ctx = cvs.getContext('2d');
      if (!ctx) return;

      const size = cvs.width;
      const radiusTiles = 34;
      const step = 2;
      ctx.fillStyle = '#0b0d10';
      ctx.fillRect(0, 0, size, size);

      for (let dz = -radiusTiles; dz < radiusTiles; dz++) {
        for (let dx = -radiusTiles; dx < radiusTiles; dx++) {
          const wx = Math.round(px) + dx;
          const wz = Math.round(pz) + dz;
          const tile = sampleWorldTile(wx, wz);
          const inSight = dx * dx + dz * dz <= 14 * 14;
          const explored = inSight || fow.isExplored(wx, wz);

          if (!explored && !buildModeRef.current) {
            if (tile.material === 'roadConcrete' || tile.material === 'roadMineTrack') {
              ctx.fillStyle = '#262436';
            } else if (tile.material === 'caveStone') {
              ctx.fillStyle = '#181426';
            } else {
              ctx.fillStyle = '#1d1824';
            }
            ctx.fillRect((dx + radiusTiles) * step, (dz + radiusTiles) * step, step, step);
            continue;
          }

          const ecoMinimap = getActiveEcosystem();
          if (tile.waterInfo && !tile.waterInfo.isShoreBank) {
            ctx.fillStyle =
              tile.waterInfo.depthSteps > 1.1
                ? ecoMinimap.water.minimapDeepHex
                : ecoMinimap.water.minimapHex;
          } else if (tile.material === 'colonyFloor') ctx.fillStyle = '#94a3b8';
          else if (tile.material === 'roadConcrete') ctx.fillStyle = '#cbd5e1';
          else if (tile.material === 'roadMineTrack') ctx.fillStyle = '#a855f7';
          else if (tile.material === 'colonyWall') ctx.fillStyle = '#e2e8f0';
          else if (tile.material === 'caveStone') ctx.fillStyle = '#332559';
          else ctx.fillStyle = colorForHeight(ecoMinimap, tile.height);

          if (tile.propId !== 'none') {
            const propMeta = OBJECT_DATABASE.find((o) => o.id === tile.propId);
            if (propMeta?.category === 'flora') ctx.fillStyle = '#48641d';
            else if (propMeta?.category === 'item') ctx.fillStyle = '#38bdf8';
            else ctx.fillStyle = '#a16207';
          }

          ctx.fillRect((dx + radiusTiles) * step, (dz + radiusTiles) * step, step, step);

          // Dim previously explored memory tiles slightly outside live active sight ring
          if (!inSight && !buildModeRef.current) {
            ctx.fillStyle = 'rgba(11, 13, 20, 0.34)';
            ctx.fillRect((dx + radiusTiles) * step, (dz + radiusTiles) * step, step, step);
          }
        }
      }

      const markSpot = (tx: number, tz: number, color: string) => {
        const mx = (tx - px + radiusTiles) * step;
        const mz = (tz - pz + radiusTiles) * step;
        ctx.fillStyle = color;
        ctx.fillRect(THREE.MathUtils.clamp(mx, 4, size - 4) - 2, THREE.MathUtils.clamp(mz, 4, size - 4) - 2, 4, 4);
      };
      const spMinimap = worldMapRef.current.spawnPoint ?? { x: 0, z: 0 };
      markSpot(spMinimap.x, spMinimap.z, '#f8fafc');
      drivableRovers.forEach((rv) => {
        if (rv.caveId === activeCaveIdRef.current) markSpot(rv.x, rv.z, '#22d3ee');
      });
      getAllCaveDescriptors().forEach((c) => {
        markSpot(c.cx, c.cz, fow.isExplored(c.cx, c.cz) ? '#38bdf8' : '#2c4c63');
        if (c.isCustom) {
          c.portals.forEach((wp) => markSpot(wp.wx, wp.wz, '#facc15'));
        }
      });
      battleEnemiesRef.current.forEach((e) => {
        if (e.alive) markSpot(e.x, e.z, '#ef4444');
      });

      const half = size / 2;
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(half - 2.5, half - 2.5, 5, 5);
    };

    let cameraYaw = targetYawRef.current;
    _camTarget.set(playerActor.x, startY, playerActor.z);
    let lastBiomeReported: BiomeId = 'colony';
    let lastUiSync = -1;

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(0.1, clock.getDelta());
      lastFrameMs = dt * 1000;
      const elapsed = clock.elapsedTime;

      // --- CUTSCENE DRIVER: majukan langkah sesuai durasi ---
      const csRt = cutsceneRuntimeRef.current;
      if (csRt && !csRt.finished) {
        const step = csRt.script.steps[csRt.index];
        if (!step) {
          csRt.finished = true;
          cutsceneCommandRef.current({ type: 'done' });
        } else if (step.kind === 'dialogue') {
          // Tunggu pemain menutup dialog, lalu lanjut ke langkah berikutnya.
          if (cutsceneDialogueRef.current === null && !activeDialogueRef.current) {
            csRt.index += 1;
            if (csRt.index >= csRt.script.steps.length) {
              csRt.finished = true;
              cutsceneCommandRef.current({ type: 'done' });
            } else {
              cutsceneAdvanceRef.current();
            }
          }
        } else {
          csRt.elapsed += dt * 1000;
          if (csRt.elapsed >= stepDurationMs(step)) {
            csRt.index += 1;
            if (csRt.index >= csRt.script.steps.length) {
              csRt.finished = true;
              cutsceneCommandRef.current({ type: 'done' });
            } else {
              cutsceneAdvanceRef.current();
            }
          }
        }
      }

      if (teleportQueueRef.current) {
        const tp = teleportQueueRef.current;
        teleportQueueRef.current = null;
        playerActor.x = tp.x;
        playerActor.z = tp.z;
        playerActor.y = sampleSmoothGroundY(tp.x, tp.z);
        if (battleActiveRef.current) {
          squadRef.current.forEach((m, idx) => {
            if (idx === 0) return;
            const fa = followerActors[idx];
            const p = squadPosRef.current[m.id];
            if (fa && p) {
              fa.x = p.x;
              fa.z = p.z;
            }
          });
        } else {
          for (let i = 1; i < followerActors.length; i++) {
            const fa = followerActors[i];
            if (fa) {
              fa.x = tp.x - 1;
              fa.z = tp.z - (i === 2 ? 1 : 0);
            }
          }
        }
        clickMoveTarget = null;
        clickMarker.visible = false;
        targetPanOffsetRef.current.x = 0;
        targetPanOffsetRef.current.z = 0;
        currentPanOffsetRef.current.x = 0;
        currentPanOffsetRef.current.z = 0;
        syncChunksAround(tp.x, tp.z);
        for (let i = 0; i < trailHistory.length; i++) {
          trailHistory[i] = { x: tp.x, z: tp.z };
        }
      }

      if (timeSpeedRef.current > 0) {
        // 1 sol = ±10 menit waktu nyata di kecepatan 1x (24 jam game / 0.04 h-per-detik).
        timeOfDayRef.current = (timeOfDayRef.current + dt * 0.04 * timeSpeedRef.current) % 24;
      }

      cameraYaw = THREE.MathUtils.damp(cameraYaw, targetYawRef.current, 8, dt);
      const nextFrustum = THREE.MathUtils.damp(frustum, targetZoomRef.current, 9, dt);
      if (Math.abs(nextFrustum - frustum) > 0.01) {
        frustum = nextFrustum;
        const asp = container!.clientWidth / Math.max(1, container!.clientHeight);
        camera.left = (-frustum * asp) / 2;
        camera.right = (frustum * asp) / 2;
        camera.top = frustum / 2;
        camera.bottom = -frustum / 2;
        camera.updateProjectionMatrix();
      }

      let isMoving = false;
      let isPlayerRunning = false;
      const inBattle = battleActiveRef.current;

      if (
        !inBattle &&
        !cutsceneActiveRef.current &&
        !squadModalOpenRef.current &&
        !systemMenuOpenRef.current &&
        !activeFacilityRef.current &&
        !activeBuildingInteriorRef.current &&
        !missionModalOpenRef.current &&
        !bankModalOpenRef.current &&
        !bigMapOpenRef.current &&
        !mapManagerOpenRef.current
      ) {
        let inForward = 0;
        let inRight = 0;
        if (keys['KeyW'] || keys['ArrowUp']) inForward += 1;
        if (keys['KeyS'] || keys['ArrowDown']) inForward -= 1;
        if (keys['KeyD'] || keys['ArrowRight']) inRight += 1;
        if (keys['KeyA'] || keys['ArrowLeft']) inRight -= 1;
        // Virtual joystick (touch) overrides keyboard when actively steering.
        if (roverStickActive.current) {
          inForward = roverStickRef.current.z;
          inRight = roverStickRef.current.x;
        }

        if (activeDrivingRover && !buildModeRef.current) {
          // DRIVABLE ROVER PHYSICS: responsive isometric steering + turbo boost + slope tilt + headlights!
          const rv = activeDrivingRover;
          const isBoost = Boolean(keys['ShiftLeft'] || keys['ShiftRight']);
          const fwdX = -Math.sin(cameraYaw);
          const fwdZ = -Math.cos(cameraYaw);
          const rgtX = Math.cos(cameraYaw);
          const rgtZ = -Math.sin(cameraYaw);
          let steerX = fwdX * inForward + rgtX * inRight;
          let steerZ = fwdZ * inForward + rgtZ * inRight;
          const steerLen = Math.hypot(steerX, steerZ);

          const maxSpd = isBoost ? 14.5 : 9.8;
          if (steerLen > 0.05) {
            steerX /= steerLen;
            steerZ /= steerLen;
            targetPanOffsetRef.current.x = 0;
            targetPanOffsetRef.current.z = 0;
            const targetHeading = Math.atan2(steerX, steerZ);
            let angleDiff = targetHeading - rv.rotY;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
            rv.rotY += THREE.MathUtils.clamp(angleDiff, -5.8 * dt, 5.8 * dt);
            rv.speed = THREE.MathUtils.damp(rv.speed, maxSpd, 4.5, dt);
          } else {
            rv.speed = THREE.MathUtils.damp(rv.speed, 0, 5.5, dt);
            if (Math.abs(rv.speed) < 0.08) rv.speed = 0;
          }

          if (rv.speed > 0.08) {
            isMoving = true;
            const vx = Math.sin(rv.rotY) * rv.speed * dt;
            const vz = Math.cos(rv.rotY) * rv.speed * dt;

            const canRoverDriveTo = (tx: number, tz: number) => {
              const curT = sampleWorldTile(Math.round(rv.x), Math.round(rv.z));
              const nxtT = sampleWorldTile(Math.round(tx), Math.round(tz));
              if (nxtT.waterInfo && !nxtT.waterInfo.isShoreBank && nxtT.waterInfo.depthSteps > 0.65) {
                return false;
              }
              if (!nxtT.walkable && (!nxtT.waterInfo || nxtT.waterInfo.depthSteps > 0.65)) {
                // Allow driving through own rover parking tile footprint cleanly
                const distOwn = Math.hypot(tx - rv.x, tz - rv.z);
                if (distOwn > 0.65 && nxtT.material !== 'shore') return false;
              }
              return Math.abs(nxtT.height - curT.height) <= 2.2;
            };

            let movedAny = false;
            if (canRoverDriveTo(rv.x + vx, rv.z)) {
              rv.x += vx;
              movedAny = true;
            }
            if (canRoverDriveTo(rv.x, rv.z + vz)) {
              rv.z += vz;
              movedAny = true;
            }
            if (!movedAny) {
              rv.speed *= 0.25;
            }

            // Continuous EV drive hum — pitch/brightness track speed each frame.
            soundFX.startRoverHum();
            soundFX.updateRoverHum(rv.speed / 10);
          } else {
            // Coasting to a stop — let the hum settle to its idle whine.
            soundFX.updateRoverHum(rv.speed / 10);
          }

          const gTile = sampleWorldTile(Math.round(rv.x), Math.round(rv.z));
          const targetY =
            gTile.waterInfo && !gTile.waterInfo.isShoreBank
              ? Math.max(getGroundWorldY(gTile.height), gTile.waterInfo.surfaceY - 0.12)
              : getGroundWorldY(gTile.height);
          rv.y = THREE.MathUtils.damp(rv.y, targetY, 14, dt);

          // Subtle suspension rumble & forward slope pitch tilt
          const frontY = getGroundWorldY(
            sampleWorldTile(
              Math.round(rv.x + Math.sin(rv.rotY) * 1.1),
              Math.round(rv.z + Math.cos(rv.rotY) * 1.1)
            ).height
          );
          const slopePitch = THREE.MathUtils.clamp((rv.y - frontY) * 0.45, -0.22, 0.22);
          const suspBob = rv.speed > 0.3 ? Math.sin(elapsed * 22) * 0.025 * Math.min(1, rv.speed / 8) : 0;

          rv.rig.group.position.set(rv.x, rv.y + suspBob, rv.z);
          rv.rig.group.rotation.y = rv.rotY;
          rv.rig.group.rotation.x = THREE.MathUtils.damp(rv.rig.group.rotation.x, slopePitch, 9, dt);
          if (rv.speed > 0.2) {
            rv.rig.animate('walk', elapsed * (1 + rv.speed * 0.16));
          }

          // Sync player & squad coordinates to Rover so chunks, Fog-of-War & minimap follow seamlessly
          playerActor.x = rv.x;
          playerActor.z = rv.z;
          playerActor.facingYaw = rv.rotY;
          for (let i = 1; i < followerActors.length; i++) {
            const fa = followerActors[i];
            if (fa) {
              fa.x = rv.x;
              fa.z = rv.z;
            }
          }
          squadPosRef.current.player = { x: rv.x, z: rv.z, yaw: rv.rotY };
          squadBattleTargetRef.current.player = { x: rv.x, z: rv.z };
        } else {
          let moveX = 0;
          let moveZ = 0;

          if (inForward !== 0 || inRight !== 0) {
            clickMoveTarget = null;
            clickSprinting = false;
            clickMarker.visible = false;
            isPlayerRunning = keyboardSprinting || (roverStickActive.current && stickRunRef.current);
            // Smoothly recenter panned camera back onto player when walking with WASD
            targetPanOffsetRef.current.x = 0;
            targetPanOffsetRef.current.z = 0;
            const fwdX = -Math.sin(cameraYaw);
            const fwdZ = -Math.cos(cameraYaw);
            const rgtX = Math.cos(cameraYaw);
            const rgtZ = -Math.sin(cameraYaw);
            moveX = fwdX * inForward + rgtX * inRight;
            moveZ = fwdZ * inForward + rgtZ * inRight;
          } else if (clickMoveTarget) {
            const dx = clickMoveTarget.x - playerActor.x;
            const dz = clickMoveTarget.z - playerActor.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 0.14) {
              clickMoveTarget = null;
              clickSprinting = false;
              clickMarker.visible = false;
            } else {
              isPlayerRunning = clickSprinting;
              moveX = dx / dist;
              moveZ = dz / dist;
            }
          }

          const len = Math.hypot(moveX, moveZ);
          if (len > 0.01) {
            isMoving = true;
            moveX /= len;
            moveZ /= len;
            const speed = (buildModeRef.current ? 15.0 : isPlayerRunning ? 6.2 : 3.8) * dt;
            const candX = playerActor.x + moveX * speed;
            const candZ = playerActor.z + moveZ * speed;

            if (buildModeRef.current || canStepTo(candX, playerActor.z, playerActor.x, playerActor.z)) {
              playerActor.x = candX;
            }
            if (buildModeRef.current || canStepTo(playerActor.x, candZ, playerActor.x, playerActor.z)) {
              playerActor.z = candZ;
            }

            playerActor.facingYaw = Math.atan2(moveX, moveZ);

            const head = trailHistory[0];
            if (Math.hypot(playerActor.x - head.x, playerActor.z - head.z) > 0.25) {
              trailHistory.unshift({ x: playerActor.x, z: playerActor.z });
              trailHistory.pop();
            }
          }
          squadPosRef.current.player = { x: playerActor.x, z: playerActor.z, yaw: playerActor.facingYaw };
          squadBattleTargetRef.current.player = { x: playerActor.x, z: playerActor.z };
        }
      } else if (inBattle) {
        // Smooth tactical step movement during Turn-Based Battle
        clickMoveTarget = null;
        clickMarker.visible = false;
        const pTarget = squadBattleTargetRef.current.player;
        const pdx = pTarget.x - playerActor.x;
        const pdz = pTarget.z - playerActor.z;
        isMoving = Math.hypot(pdx, pdz) > 0.1;
        playerActor.x = THREE.MathUtils.damp(playerActor.x, pTarget.x, 9, dt);
        playerActor.z = THREE.MathUtils.damp(playerActor.z, pTarget.z, 9, dt);
        playerActor.facingYaw = squadPosRef.current.player.yaw;
      }

      lastPlayerPosRef.current = { x: playerActor.x, z: playerActor.z };

      // Seamless Surface <-> Underground Cave Cutaway Transition via ANY Built-In or Custom Yellow Portal!
      if (!inBattle && !buildModeRef.current) {
        const allCaves = getAllCaveDescriptors();
        if (!activeCaveIdRef.current) {
          outerEnter: for (const cave of allCaves) {
            for (const wp of cave.portals) {
              const along = (playerActor.x - wp.wx) * wp.dirX + (playerActor.z - wp.wz) * wp.dirZ;
              const perp = Math.abs((playerActor.x - wp.wx) * -wp.dirZ + (playerActor.z - wp.wz) * wp.dirX);
              if (along >= 0.45 && along <= 3.4 && perp <= 2.1) {
                applyCaveMode(cave.id);
                playerActor.x = wp.wx + wp.dirX * 2.2;
                playerActor.z = wp.wz + wp.dirZ * 2.2;
                clickMoveTarget = null;
                clickMarker.visible = false;
                soundFX.playStep();
                setToastMsg(
                  langRef.current === 'id'
                    ? `Masuk ${cave.labelId} — atap bukit disembunyikan`
                    : `Entered ${cave.labelEn} — roof cutaway active`
                );
                break outerEnter;
              }
            }
          }
        } else {
          const curCave = allCaves.find((c) => c.id === activeCaveIdRef.current);
          if (curCave) {
            const exitedPortal = curCave.portals.some((wp) => {
              const along = (playerActor.x - wp.wx) * wp.dirX + (playerActor.z - wp.wz) * wp.dirZ;
              const perp = Math.abs((playerActor.x - wp.wx) * -wp.dirZ + (playerActor.z - wp.wz) * wp.dirX);
              return along <= -0.9 && along >= -4.5 && perp <= 2.4;
            });
            const distC = Math.hypot(playerActor.x - curCave.cx, playerActor.z - curCave.cz);
            if (exitedPortal || distC > curCave.radius + 4.2) {
              applyCaveMode(null);
              soundFX.playStep();
              setToastMsg(
                langRef.current === 'id'
                  ? 'Keluar ke Permukaan Gurun Mars'
                  : 'Exited to Mars Surface'
              );
            }
          }
        }
      }

      const pGx = Math.round(playerActor.x);
      const pGz = Math.round(playerActor.z);
      const standingTile = sampleWorldTile(pGx, pGz);
      // Permukaan halus (bilinear) — hindari step patah & tenggelam di tepian.
      const pGroundY = sampleSmoothGroundY(playerActor.x, playerActor.z);
      const activeBiome: BiomeId = activeCaveIdRef.current ? 'cave' : standingTile.biome;

      // Proximity auto-encounter when walking into living Hostile Pack outside Build Mode / Interior!
      if (
        !inBattle &&
        !buildModeRef.current &&
        !squadModalOpenRef.current &&
        !systemMenuOpenRef.current &&
        !activeFacilityRef.current &&
        !activeBuildingInteriorRef.current &&
        !missionModalOpenRef.current &&
        !bankModalOpenRef.current &&
        !mapManagerOpenRef.current &&
        performance.now() > battleCooldownUntilRef.current
      ) {
        const nearestHostile = battleEnemiesRef.current.find(
          (e) => e.alive && Math.hypot(e.x - playerActor.x, e.z - playerActor.z) <= 6.8
        );
        if (nearestHostile && activeDrivingRover) {
          // Naik kendaraan = kekebalan deteksi: encounter diabaikan TOTAL sampai
          // pemain keluar manual. Cukup toast pengingat (throttled) agar tidak spam.
          if (performance.now() > roverHintCooldownUntilRef.current) {
            roverHintCooldownUntilRef.current = performance.now() + 5000;
            soundFX.playWarning();
            setToastMsg(
              langRef.current === 'id'
                ? 'Musuh di dekat! Keluar dari Rover dulu untuk bertarung.'
                : 'Hostiles nearby! Exit the Rover first to fight.'
            );
          }
        } else if (nearestHostile) {
          startBattleRef.current?.(playerActor.x, playerActor.z, false);
        }
      }

      // Roaming world-pack director: keep 2 small packs alive in the dunes for the
      // early-money loop; respawn every ~2 min away from the player; prune corpses.
      if (!inBattle && !buildModeRef.current && elapsed > worldPackNextSpawn) {
        worldPackNextSpawn = elapsed + 120;
        const before = battleEnemiesRef.current;
        const pruned = before.filter(
          (e) => e.alive || !(e.uid.startsWith('world_') || e.uid.startsWith('mis_'))
        );
        if (pruned.length !== before.length) {
          battleEnemiesRef.current = pruned;
          setBattleEnemies(pruned);
        }
        const aliveWorld = battleEnemiesRef.current.filter(
          (e) => e.alive && e.uid.startsWith('world_')
        ).length;
        if (aliveWorld < 5) {
          for (let tries = 0; tries < 14; tries++) {
            const ang = Math.random() * Math.PI * 2;
            const dist = 25 + Math.random() * 35;
            const wx = Math.round(playerActor.x + Math.sin(ang) * dist);
            const wz = Math.round(playerActor.z + Math.cos(ang) * dist);
            const t = sampleWorldTile(wx, wz);
            if (t.walkable && t.biome === 'dunes') {
              const pack = createSmallEnemyPack(wx, wz);
              battleEnemiesRef.current = [...battleEnemiesRef.current, ...pack];
              setBattleEnemies(battleEnemiesRef.current);
              missionLog(`Roaming pack spawn di (${wx}, ${wz}) — ${pack.length} musuh kecil.`);
              break;
            }
          }
        }
      }

      if (!inBattle && elapsed - lastEnergyTick > 1.2) {
        lastEnergyTick = elapsed;
        if (activeBiome === 'colony') {
          if (energyRef.current < maxEnergyRef.current) {
            callbacksRef.current.onEnergyDelta(1);
          }
        } else if (isMoving || (activeBiome === 'cave' && lampRef.current)) {
          callbacksRef.current.onEnergyDelta(-1);
        }
      }

      const inRover = activeDrivingRover !== null;
      playerActor.group.visible = !inRover && squadRef.current[0].hp > 0;
      playerActor.setBattleStance(inBattle, squadRef.current[0]?.equippedWeaponId ?? null);
      if (playerActor.group.visible) {
        playerActor.updateVisual(
          dt,
          isMoving,
          cameraYaw,
          pGroundY,
          (stepIdx) => {
            const surface =
              activeBiome === 'colony' ? 'metal' : activeBiome === 'cave' ? 'cave' : 'gravel';
            soundFX.playFootstep(surface, stepIdx);
          },
          isPlayerRunning
        );
      }

      // Followers follow the protagonist's trail in exploration, or their fixed
      // formation positions during battle. Roster-driven: exactly one actor per
      // squad member (index >= 1), each using its own member id + model.
      squadRef.current.forEach((m, idx) => {
        if (idx === 0) return;
        const actor = followerActors[idx];
        if (!actor) return;
        actor.group.visible = !inRover && (inBattle || squadCountRef.current > idx) && m.hp > 0;
        if (!actor.group.visible) return;

        const target = inBattle
          ? (squadBattleTargetRef.current[m.id] ?? { x: playerActor.x, z: playerActor.z })
          : (trailHistory[idx * 5] ?? { x: playerActor.x, z: playerActor.z });
        const dx = target.x - actor.x;
        const dz = target.z - actor.z;
        const move = Math.hypot(dx, dz) > 0.12;
        const followRate = inBattle ? 9 : isPlayerRunning ? 11.5 : 7;
        actor.x = THREE.MathUtils.damp(actor.x, target.x, followRate, dt);
        actor.z = THREE.MathUtils.damp(actor.z, target.z, followRate, dt);
        if (move) actor.facingYaw = Math.atan2(dx, dz);
        else if (inBattle) {
          const p = squadPosRef.current[m.id];
          if (p) actor.facingYaw = p.yaw;
        }
        const gy = getGroundWorldY(sampleWorldTile(Math.round(actor.x), Math.round(actor.z)).height);
        actor.setBattleStance(inBattle, m.equippedWeaponId ?? null);
        actor.updateVisual(dt, move, cameraYaw, gy, undefined, isPlayerRunning);
        if (!inBattle) {
          const p = squadPosRef.current[m.id];
          if (p) squadPosRef.current[m.id] = { x: actor.x, z: actor.z, yaw: actor.facingYaw };
        }
      });

      // Sync Hostile Enemy Pack Actors (Roaming around spawn outside battle, tactical combat inside battle!)
      battleEnemiesRef.current.forEach((en) => {
        let actor = enemyActorMap.get(en.uid);
        // Lazy actor creation for mission spawns & roaming director packs
        if (!actor && en.alive) {
          const ey = getGroundWorldY(sampleWorldTile(Math.round(en.x), Math.round(en.z)).height);
          actor = createBillboardActor(en.uid, en.objectId, en.x, en.z, ey, null, renderer);
          actor.facingYaw = en.facingYaw;
          enemyActorMap.set(en.uid, actor);
          scene.add(actor.group);
          syncActorLists();
        }
        if (!actor) return;
        actor.group.visible = en.alive;
        if (!en.alive) return;

        let eMove = false;
        if (!inBattle) {
          let roam = enemyRoamState.get(en.uid);
          if (!roam) {
            roam = {
              targetX: en.homeX ?? en.x,
              targetZ: en.homeZ ?? en.z,
              waitUntil: elapsed + 1.0 + Math.random() * 2.5,
            };
            enemyRoamState.set(en.uid, roam);
          }

          const rdx = roam.targetX - actor.x;
          const rdz = roam.targetZ - actor.z;
          const rDist = Math.hypot(rdx, rdz);

          if (rDist > 0.16) {
            eMove = true;
            const step = Math.min(rDist, 1.55 * dt);
            const nx = actor.x + (rdx / rDist) * step;
            const nz = actor.z + (rdz / rDist) * step;
            if (sampleWorldTile(Math.round(nx), Math.round(nz)).walkable) {
              actor.x = nx;
              actor.z = nz;
              actor.facingYaw = Math.atan2(rdx, rdz);
              en.x = actor.x;
              en.z = actor.z;
              en.facingYaw = actor.facingYaw;
            } else {
              roam.targetX = actor.x;
              roam.targetZ = actor.z;
              roam.waitUntil = elapsed + 1.2;
            }
          } else if (elapsed >= roam.waitUntil) {
            const homeX = en.homeX ?? en.x;
            const homeZ = en.homeZ ?? en.z;
            const ang = Math.random() * Math.PI * 2;
            const rad = 1.4 + Math.random() * 3.1;
            const candX = Math.round(homeX + Math.cos(ang) * rad);
            const candZ = Math.round(homeZ + Math.sin(ang) * rad);
            if (sampleWorldTile(candX, candZ).walkable) {
              roam.targetX = candX;
              roam.targetZ = candZ;
            }
            roam.waitUntil = elapsed + 2.2 + Math.random() * 3.2;
          }
        } else {
          const edx = en.x - actor.x;
          const edz = en.z - actor.z;
          eMove = Math.hypot(edx, edz) > 0.1;
          actor.x = THREE.MathUtils.damp(actor.x, en.x, 8, dt);
          actor.z = THREE.MathUtils.damp(actor.z, en.z, 8, dt);
          actor.facingYaw = eMove ? Math.atan2(edx, edz) : en.facingYaw;
        }

        const ey = getGroundWorldY(sampleWorldTile(Math.round(actor.x), Math.round(actor.z)).height);
        actor.setBattleStance(inBattle, en.weaponId);
        actor.updateVisual(dt, eMove, cameraYaw, ey);
      });

      // Update 3D Battle Rings & Projectile/Slash/Explosion VFX
      let activeRingPos: { x: number; y: number; z: number } | null = null;
      let activeRingColor = 0xfbbf24;
      if (inBattle && activeTurnRef.current) {
        const turn = activeTurnRef.current;
        if (turn.side === 'squad') {
          const act = actorById.get(turn.id);
          if (act) {
            activeRingPos = { x: act.x, y: act.y, z: act.z };
            activeRingColor = turn.id === 'player' ? 0xfbbf24 : 0x38bdf8;
          }
        } else {
          const act = enemyActorMap.get(turn.id);
          if (act) {
            activeRingPos = { x: act.x, y: act.y, z: act.z };
            activeRingColor = 0xef4444;
          }
        }
      }
      const pWpn = getWeaponDef(squadRef.current[0].equippedWeaponId);
      const isPlayerActiveTurn =
        inBattle && activeTurnRef.current?.id === 'player' && battleOutcomeRef.current === 'active';
      battleVfx.updateIndicators(
        inBattle,
        activeRingPos,
        activeRingColor,
        isPlayerActiveTurn && playerBattleModeRef.current === 'move',
        squadRef.current[0].ap,
        isPlayerActiveTurn && playerBattleModeRef.current === 'attack',
        pWpn.range,
        battleEnemiesRef.current,
        playerActor.x,
        playerActor.z,
        pWpn.range,
        (wx, wz) => getGroundWorldY(sampleWorldTile(Math.round(wx), Math.round(wz)).height),
        elapsed
      );
      battleVfx.tick(dt);
      lootSystem.update(
        dt,
        elapsed,
        playerActor.x,
        playerActor.z,
        !buildModeRef.current && !activeBuildingInteriorRef.current,
        (payload) => handleLootPickupRef.current(payload)
      );

      // Autonomous User-Placed Living Actors (AI-compiled patrol, guard, wander, orbit, work, follow!)
      livingActorController.update(
        dt,
        elapsed,
        cameraYaw,
        playerActor.x,
        playerActor.z,
        activeCaveIdRef.current,
        (wx, wz) => {
          const rawVis = fow.getVisibilityAt(wx, wz, playerActor.x, playerActor.z);
          return buildModeRef.current ? Math.max(0.65, rawVis) : rawVis;
        }
      );

      // Animate placed project objects (subtle idle/pulse when applicable)
      colonyBuildingRigs.forEach((b) => {
        b.rig.animate('pulse', elapsed);
      });

      currentPanOffsetRef.current.x = THREE.MathUtils.damp(
        currentPanOffsetRef.current.x,
        targetPanOffsetRef.current.x,
        12,
        dt
      );
      currentPanOffsetRef.current.z = THREE.MathUtils.damp(
        currentPanOffsetRef.current.z,
        targetPanOffsetRef.current.z,
        12,
        dt
      );

      // --- CUTSCENE: gerakkan aktor sementara + kamera sinematik ---
      if (cutsceneActorMoves.size > 0) {
        for (const [id, mv] of [...cutsceneActorMoves.entries()]) {
          mv.t += dt * 1000;
          const k = Math.min(1, mv.t / mv.ms);
          const ease = k * k * (3 - 2 * k);
          const actor = cutsceneActors.get(id);
          if (!actor) {
            cutsceneActorMoves.delete(id);
            continue;
          }
          actor.x = mv.fromX + (mv.toX - mv.fromX) * ease;
          actor.z = mv.fromZ + (mv.toZ - mv.fromZ) * ease;
          actor.facingYaw = Math.atan2(mv.toX - mv.fromX, mv.toZ - mv.fromZ);
          if (k >= 1) cutsceneActorMoves.delete(id);
        }
      }
      for (const actor of cutsceneActors.values()) {
        const gy = getGroundWorldY(
          sampleWorldTile(Math.round(actor.x), Math.round(actor.z)).height
        );
        actor.group.position.set(actor.x, gy, actor.z);
        actor.updateVisual(dt, true, cameraYaw, gy);
      }
      if (cutsceneCam) {
        cutsceneCam.t += dt * 1000;
        const k = Math.min(1, cutsceneCam.t / cutsceneCam.ms);
        const ease = k * k * (3 - 2 * k);
        cutsceneCamOverride = {
          x: THREE.MathUtils.lerp(cutsceneCamOverride?.x ?? cutsceneCam.x, cutsceneCam.x, ease),
          z: THREE.MathUtils.lerp(cutsceneCamOverride?.z ?? cutsceneCam.z, cutsceneCam.z, ease),
          zoom: THREE.MathUtils.lerp(cutsceneCamOverride?.zoom ?? cutsceneCam.zoom, cutsceneCam.zoom, ease),
        };
        if (k >= 1) cutsceneCam = null;
      }

      const camGoalX = cutsceneCamOverride
        ? cutsceneCamOverride.x
        : playerActor.x + currentPanOffsetRef.current.x;
      const camGoalZ = cutsceneCamOverride
        ? cutsceneCamOverride.z
        : playerActor.z + currentPanOffsetRef.current.z;
      _camTarget.x = THREE.MathUtils.damp(_camTarget.x, camGoalX, cutsceneCamOverride ? 2.4 : 10, dt);
      _camTarget.y = THREE.MathUtils.damp(_camTarget.y, pGroundY + 0.65, 8, dt);
      _camTarget.z = THREE.MathUtils.damp(_camTarget.z, camGoalZ, cutsceneCamOverride ? 2.4 : 10, dt);

      // Stream terrain chunks & keep raycast ground plane centered on camera target when panning!
      syncChunksAround(_camTarget.x, _camTarget.z);
      pumpChunkQueue();
      // Skirt ikut pemain & disembunyikan di dalam gua (lantai gua di bawah 0).
      skirtMesh.position.x = _camTarget.x;
      skirtMesh.position.z = _camTarget.z;
      skirtMesh.visible = activeCaveIdRef.current === null;
      groundPickMesh.position.set(_camTarget.x, pGroundY, _camTarget.z);

      // Zoom sinematik memperkecil jarak kamera (1 = normal, >1 = dekat).
      const camDist = 30 / (cutsceneCamOverride?.zoom ?? 1);
      camera.position.set(
        _camTarget.x + Math.sin(cameraYaw) * camDist,
        _camTarget.y + 22 / (cutsceneCamOverride?.zoom ?? 1),
        _camTarget.z + Math.cos(cameraYaw) * camDist
      );
      camera.lookAt(_camTarget);
      camera.updateMatrixWorld();
      livingActorController.updateOverlays(camera, renderer.domElement);

      // Project live screen positions for every battle unit so the HUD can draw
      // compact overhead nameplates + healthbars right above each head.
      if (battleActiveRef.current) {
        const computeScreen = (wx: number, wz: number) =>
          livingControllerRef.current!.projectToScreen(
            camera,
            renderer.domElement,
            wx,
            getGroundWorldY(sampleWorldTile(Math.round(wx), Math.round(wz)).height),
            wz,
            2.15
          );
        for (const m of squadRef.current) {
          const p = squadPosRef.current[m.id];
          if (!p) continue;
          const s = computeScreen(p.x, p.z);
          m.sx = s.x;
          m.sy = s.y;
          m.svisible = s.visible;
        }
        for (const e of battleEnemiesRef.current) {
          if (!e.alive) {
            e.svisible = false;
            continue;
          }
          const s = computeScreen(e.x, e.z);
          e.sx = s.x;
          e.sy = s.y;
          e.svisible = s.visible;
        }
      }

      _playerVec.set(playerActor.x, playerActor.y, playerActor.z);
      const lampActive = lampRef.current && energyRef.current > 0;
      fow.updateWindow(playerActor.x, playerActor.z, buildModeRef.current);

      // Keep real 3D Gouraud actors naturally lit by the scene lights (no artificial double-tinting),
      // applying only smooth Fog-of-War dimming on distant unexplored NPCs & fauna.
      for (let i = 0; i < allActors.length; i++) {
        const actor = allActors[i];
        if (!actor.group.visible) continue;
        const isSquad = squadActorSet.has(actor);

        if (isSquad) {
          _spriteTint.setRGB(1, 1, 1);
        } else {
          const rawVis = fow.getVisibilityAt(actor.x, actor.z, playerActor.x, playerActor.z);
          const vis = buildModeRef.current ? Math.max(0.65, rawVis) : rawVis;
          _spriteTint.setRGB(vis, vis, vis);
        }
        actor.setEnvironmentTint(_spriteTint);
      }

      // Dynamic 3D Weather System (Rain, Thunderstorm + 3D Lightning Bolts, Dust/Ash Storm, Snowstorm)
      const activeEco = getActiveEcosystem();
      const activeWeather = worldMapRef.current.weather ?? 'clear';
      const weatherFx = weatherSystem.update(
        dt,
        elapsed,
        activeWeather,
        activeEco,
        playerActor.x,
        playerActor.z,
        activeCaveIdRef.current,
        () => soundFX.playThunder()
      );

      // Update Rover Headlights (automatically shine brightly when driving at dusk/night/storm!)
      const isDarkOrStorm =
        timeOfDayRef.current < 6.5 ||
        timeOfDayRef.current > 18.0 ||
        weatherFx.skyDarken > 0.25 ||
        activeCaveIdRef.current !== null;
      for (const rv of drivableRovers) {
        const isActiveRv = activeDrivingRover === rv;
        rv.headlight.position.set(
          rv.x + Math.sin(rv.rotY) * 0.75,
          rv.y + 0.85,
          rv.z + Math.cos(rv.rotY) * 0.75
        );
        rv.headlight.target.position.set(
          rv.x + Math.sin(rv.rotY) * 7.5,
          rv.y - 0.1,
          rv.z + Math.cos(rv.rotY) * 7.5
        );
        rv.headlight.target.updateMatrixWorld();
        rv.headlight.intensity = isActiveRv ? (isDarkOrStorm ? 7.5 : 2.2) : 0;
      }

      lighting.update(
        timeOfDayRef.current,
        _playerVec,
        activeBiome,
        lampActive,
        elapsed,
        scene,
        colonyWindowMat,
        crystalPropMat,
        activeEco,
        weatherFx
      );
      sharedMicroEmissiveMat.emissiveIntensity = 1.05 + Math.sin(elapsed * 2.5) * 0.25;

      // Update Gouraud Water Shader — tanpa SSR (refleksi langit/fresnel saja)
      const hasWater = getActiveWaterIndex().hasAnyWater && activeCaveIdRef.current === null;
      if (hasWater) {
        _sunDirVec.copy(lighting.sunLight.position).sub(lighting.sunLight.target.position).normalize();
        const fogExp = scene.fog instanceof THREE.FogExp2 ? scene.fog : null;
        const drawBufW = renderer.domElement.width;
        const drawBufH = renderer.domElement.height;
        waterHandle.update(
          elapsed,
          _sunDirVec,
          lighting.sunLight.color,
          lighting.hemiLight.color,
          fogExp ? fogExp.color : (scene.background as THREE.Color),
          fogExp ? fogExp.density : activeEco.atmosphere.fogDensity,
          weatherFx.rainIntensity,
          drawBufW,
          drawBufH,
          null
        );
      }

      if (elapsed - lastUiSync > 0.22) {
        lastUiSync = elapsed;

        // --- Mission system tick: sol wrap detection + board expiry/refill + reach zones ---
        const todNow = timeOfDayRef.current;
        if (prevMissionTOD > 20 && todNow < prevMissionTOD - 12) {
          missionSolRef.current += 1;
          missionLog(`Sol baru: ${missionSolRef.current}.`);
        }
        prevMissionTOD = todNow;

        // Konteks quest (Tier A): flag cerita + misi yang sudah selesai + power regu.
        const questCtx: QuestContext = {
          flags: questFlagsRef.current,
          completedMissionIds: completedMissionIdsRef.current,
          squadPower: computeSquadPower(squadRef.current),
        };
        // Suntikkan misi kampanye yang prasyaratnya sudah terbuka.
        const injected = injectCampaignMissions(
          missionBoardRef.current,
          questCtx,
          performance.now(),
          missionSolRef.current
        );
        if (injected.added.length > 0) {
          missionBoardRef.current = injected.board;
          setMissionBoard(injected.board);
          const first = injected.added[0];
          setToastMsg(
            langRef.current === 'id'
              ? `Misi baru di papan: ${first.titleId}`
              : `New mission on the board: ${first.titleEn}`
          );
        }

        const tickRes = tickMissionBoard({
          board: missionBoardRef.current,
          now: performance.now(),
          sol: missionSolRef.current,
          questCtx,
        });
        if (tickRes.expired.length > 0) {
          const uids = tickRes.expired.flatMap((m) => m.spawnedEnemyUids);
          despawnMissionEnemies(uids);
          setToastMsg(
            langRef.current === 'id'
              ? `${tickRes.expired.length} misi di papan kedaluwarsa.`
              : `${tickRes.expired.length} board mission(s) expired.`
          );
        }
        if (tickRes.board !== missionBoardRef.current) {
          missionBoardRef.current = tickRes.board;
          setMissionBoard(tickRes.board);
        }
        updateMissionBeacon();

        for (const m of activeMissions(missionBoardRef.current)) {
          for (let i = 0; i < m.objectives.length; i++) {
            const o = m.objectives[i];
            if (o.kind !== 'reach_zone' || !o.zoneCenter) continue;
            const d = Math.hypot(o.zoneCenter.x - playerActor.x, o.zoneCenter.z - playerActor.z);
            if (d > (o.zoneRadius ?? 6)) continue;
            const zr = missionZoneReached(missionBoardRef.current, m.id, i, performance.now());
            if (!zr) continue;
            missionBoardRef.current = zr;
            setMissionBoard(zr);
            const updated = zr.missions.find((x) => x.id === m.id)!;
            if (isMissionComplete(updated)) {
              const done = completeMissionInternal(zr, updated, performance.now());
              missionBoardRef.current = done;
              setMissionBoard(done);
            } else {
              setToastMsg(
                langRef.current === 'id'
                  ? `Objektif tercapai: ${o.labelId}.`
                  : `Objective reached: ${o.labelEn}.`
              );
            }
          }
        }

        if (activeBiome !== lastBiomeReported) {
          lastBiomeReported = activeBiome;
          setCurrentBiome(activeBiome);
        }
        setCoords({ x: pGx, z: pGz });
        if (timeSpeedRef.current > 0) {
          setTimeOfDay(timeOfDayRef.current);
        }
        setNearbyProp(null);
        const nearBldg =
          !inBattle && !buildModeRef.current && !activeCaveIdRef.current && !activeDrivingRover
            ? findNearestEnterableBuilding(playerActor.x, playerActor.z)
            : null;
        setNearbyBuilding(nearBldg);

        if (activeDrivingRover) {
          setNearbyRover(null);
          setDrivingRoverUi({
            id: activeDrivingRover.id,
            speedKmh: Math.round(activeDrivingRover.speed * 4.5),
            boost: Boolean(keys['ShiftLeft'] || keys['ShiftRight']),
          });
        } else if (!inBattle && !buildModeRef.current) {
          const rv = findNearestRover(playerActor.x, playerActor.z);
          setNearbyRover(rv ? { id: rv.id, label: rv.label } : null);
        } else {
          setNearbyRover(null);
        }

        setIsCameraPanned(
          Math.hypot(targetPanOffsetRef.current.x, targetPanOffsetRef.current.z) > 1.5
        );
        drawMinimap(playerActor.x, playerActor.z);
      }

      // --- FPS meter: rata-rata 500ms + sparkline 60 sampel (render via ref) ---
      fpsFrames += 1;
      const nowFps = performance.now();
      if (nowFps - fpsLastSample >= 500) {
        const fps = Math.round((fpsFrames * 1000) / Math.max(1, nowFps - fpsLastSample));
        fpsFrames = 0;
        fpsLastSample = nowFps;
        fpsHistory.push(fps);
        if (fpsHistory.length > 60) fpsHistory.shift();
        const cnv = fpsCanvasRef.current;
        const txt = fpsTextRef.current;
        if (cnv && txt) {
          const c2 = cnv.getContext('2d');
          if (c2) {
            c2.clearRect(0, 0, 120, 26);
            const barW = 120 / 60;
            for (let i = 0; i < fpsHistory.length; i++) {
              const h = Math.max(1.5, Math.min(26, (fpsHistory[i] / 60) * 26));
              c2.fillStyle =
                fpsHistory[i] >= 50 ? '#34d399' : fpsHistory[i] >= 30 ? '#fbbf24' : '#ef4444';
              c2.fillRect(i * barW, 26 - h, barW - 1, h);
            }
            c2.fillStyle = 'rgba(255,255,255,0.28)';
            c2.fillRect(0, 0, 120, 1); // garis referensi 60 FPS
          }
          txt.textContent = `${fps} FPS`;
          txt.style.color = fps >= 50 ? '#34d399' : fps >= 30 ? '#fbbf24' : '#ef4444';
        }
      }

      if (composer && gtaoPass && aoRef.current) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('pointerdown', onTouchPointerDown);
      renderer.domElement.removeEventListener('pointermove', onTouchPointerMove);
      renderer.domElement.removeEventListener('pointerup', onTouchPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onTouchPointerUp);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      rebuildMapWorldRef.current = null;
      toggleRoverDriveRef.current = null;
      exitRoverRef.current = null;
      refreshDraftPreviewRef.current = null;
      setCaveModeBridgeRef.current = null;
      syncCollectedPropsVisibilityRef.current = null;
      applyLiveGraphicsRef.current = null;
      triggerUnitAttackRef.current = null;
      triggerUnitDefenseRef.current = null;

      allActors.forEach((a) => a.dispose());
      livingActorController.dispose();
      colonyBuildingRigs.forEach((b) => b.rig.dispose());
      loadedChunks.forEach((c) => c.dispose());
      loadedChunks.clear();
      if (roadInfraHandle) {
        roadInfraHandle.dispose();
        roadInfraHandle = null;
      }
      draftDynamicDisposables.forEach((d) => d.dispose());
      draftPinGeo.dispose();
      draftPinMat.dispose();
      draftRibbonMat.dispose();
      draftRubberMat.dispose();
      draftCursorGeo.dispose();
      draftCursorMat.dispose();
      landmarkDisposables.forEach((d) => d.dispose());
      terrainVertexMat.dispose();
      crystalPropMat.dispose();
      sharedMicroSolidMat.dispose();
      sharedMicroEmissiveMat.dispose();
      colonyWindowMat.dispose();
      groundPickGeo.dispose();
      groundPickMat.dispose();
      skirtGeo.dispose();
      skirtMat.dispose();
      waterHandle.dispose();
      weatherSystem.dispose();
      lighting.dispose();
      fow.dispose();
      battleVfx.dispose();
      battleVfxRef.current = null;
      lootSystem.dispose();
      lootSystemRef.current = null;
      markerGeo.dispose();
      markerMat.dispose();
      if (gtaoPass) gtaoPass.dispose();
      if (outputPass) outputPass.dispose();
      if (composerRenderTarget) composerRenderTarget.dispose();
      if (composer) composer.dispose();
      renderer.dispose();
      rendererRef.current = null;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [devTab, graphics.antialias]);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  const jumpToCoord = (x: number, z: number, biome: BiomeId) => {
    soundFX.playStep();
    // Always start in Surface Mode when fast-traveling so you see the hillside & cave mouth first!
    setCaveModeBridgeRef.current?.(null);
    targetPanOffsetRef.current = { x: 0, z: 0 };
    setIsCameraPanned(false);
    teleportQueueRef.current = { x, z };
    setCurrentBiome(biome === 'cave' ? 'dunes' : biome);
  };

  const handlePropAction = () => {
    if (!nearbyProp) return;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
  };

  const isNight = timeOfDay < 6 || timeOfDay >= 18.5;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0B0D10]">
      {/* Top Bar: hidden inside Studio Preview (Studio has its own top bar); clean player bar in Launch Mode */}
      {!studioMode && (
      <header className="absolute top-0 left-0 right-0 z-30 h-14 bg-[#0B0D10]/95 border-b border-[#2D3643] px-4 flex items-center justify-between gap-4">
        <div className={`flex items-center gap-3 min-w-0 ${launchMode ? 'pl-36' : ''}`}>
          <span className="font-display font-bold text-sm md:text-base text-amber-400 whitespace-nowrap truncate">
            {uiTheme.brandTitle || worldMap.name || 'ForgeCraft 3D'}
          </span>
          {!isLaunchedCampaign && (
            <span className="hidden sm:inline text-[10px] font-mono-tabular px-1.5 py-0.5 border border-sky-400/40 bg-sky-500/10 text-sky-300">
              TEST MODE
            </span>
          )}
        </div>

        {/* Center Tabs — hidden in clean Launch Mode (no dev/debug controls!) */}
        {!isLaunchedCampaign ? (
        <nav className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              if (devTab === 'EDITOR_2D') {
                returnToWorldFrom2D();
              } else {
                setDevTab('WORLD');
                setBuildMode(false);
              }
            }}
            className={`px-3 py-1.5 text-xs font-display font-semibold border flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              devTab === 'WORLD' && !buildMode
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-[#14181F] text-slate-300 border-[#2D3643] hover:border-amber-400'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{language === 'id' ? 'Dunia 2.5D' : '2.5D World'}</span>
          </button>

          {!isStudioPreview() && (
          <>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              if (devTab === 'EDITOR_2D') {
                returnToWorldFrom2D();
              } else {
                openEditor2D();
              }
            }}
            className={`px-3 py-1.5 text-xs font-display font-semibold border flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              devTab === 'EDITOR_2D'
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-[#14181F] text-slate-300 border-[#2D3643] hover:border-amber-400'
            }`}
          >
            <Waypoints className="w-3.5 h-3.5" />
            <span>{language === 'id' ? 'Mode Bangun 2D [B]' : '2D Map Editor [B]'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              setDevTab('DATABASE');
            }}
            className={`px-3 py-1.5 text-xs font-display font-semibold border flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              devTab === 'DATABASE'
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-[#14181F] text-slate-300 border-[#2D3643] hover:border-amber-400'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>
              {language === 'id'
                ? `Database Objek (${OBJECT_DATABASE.length})`
                : `Object Database (${OBJECT_DATABASE.length})`}
            </span>
          </button>
          </>
          )}

          {/* Multi-Planet Map Switcher & Generator Trigger */}
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              setMapManagerOpen(true);
            }}
            title={language === 'id' ? 'Ganti Peta / Buat Dunia Baru' : 'Switch Map / New World Generator'}
            className="px-2.5 py-1.5 text-xs font-display font-semibold border bg-emerald-950/50 border-emerald-500/60 hover:bg-emerald-600 hover:text-slate-950 text-emerald-200 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span className="max-w-[125px] truncate">{worldMap.name}</span>
          </button>
        </nav>
        ) : (
          <div className="flex-1" />
        )}

        {/* Right Utilities */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Live Weather Quick Picker (dev/test only) */}
          {devTab === 'WORLD' && !isLaunchedCampaign && (
            <div className="hidden md:flex items-center gap-1 px-2 py-1 bg-[#14181F] border border-sky-500/40 text-xs font-mono-tabular">
              <CloudRain className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <select
                value={worldMap.weather ?? 'clear'}
                onChange={(e) => {
                  const nextW = e.target.value as WeatherType;
                  setWorldMap((prev) => ({ ...prev, weather: nextW }));
                  soundFX.playClick();
                  setToastMsg(
                    language === 'id'
                      ? `Cuaca: ${WEATHER_META[nextW].labelId}`
                      : `Weather: ${WEATHER_META[nextW].labelEn}`
                  );
                }}
                className="bg-transparent text-sky-200 focus:outline-none cursor-pointer"
                title={language === 'id' ? 'Ubah Cuaca Planet' : 'Change Planet Weather'}
              >
                {ALL_WEATHER_TYPES.map((wt) => (
                  <option key={wt} value={wt} className="bg-[#14181F] text-slate-100">
                    {language === 'id' ? WEATHER_META[wt].labelId : WEATHER_META[wt].labelEn}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              const next = !musicEnabled;
              setMusicEnabled(next);
              soundFX.setMusicEnabled(next);
              if (next) soundFX.unlock();
              soundFX.playClick();
            }}
            title={language === 'id' ? 'Musik Latar (BGM)' : 'Background Music'}
            className={`px-2 py-1.5 bg-[#14181F] border text-xs font-mono-tabular flex items-center gap-1 whitespace-nowrap transition-colors ${
              musicEnabled && sfxEnabled
                ? 'border-amber-500/60 text-amber-300 hover:border-amber-400'
                : 'border-[#2D3643] text-slate-500 hover:border-slate-400'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">BGM</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !sfxEnabled;
              setSfxEnabled(next);
              soundFX.setSfxEnabled(next);
              if (next) {
                soundFX.unlock();
                soundFX.playClick();
              }
            }}
            title={language === 'id' ? 'Efek Suara (SFX)' : 'Sound Effects'}
            className={`px-2 py-1.5 bg-[#14181F] border text-xs font-mono-tabular flex items-center gap-1 whitespace-nowrap transition-colors ${
              sfxEnabled
                ? 'border-amber-500/60 text-amber-300 hover:border-amber-400'
                : 'border-[#2D3643] text-slate-500 hover:border-slate-400'
            }`}
          >
            {sfxEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onToggleLanguage();
            }}
            className="px-2.5 py-1.5 bg-[#14181F] border border-[#2D3643] hover:border-amber-400 text-xs font-mono-tabular text-slate-200 whitespace-nowrap"
          >
            {language === 'id' ? 'ID/EN' : 'EN/ID'}
          </button>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              setSaveSlots(listEngineSaveSlots());
              setSquadModalOpen(false);
              setSystemMenuOpen(true);
            }}
            title={language === 'id' ? 'Menu Sistem (Grafis, Save/Load, Restart) [Esc]' : 'System Menu (Graphics, Save/Load, Restart) [Esc]'}
            className="px-2.5 py-1.5 bg-[#14181F] border border-sky-500/60 hover:bg-sky-500 hover:text-slate-950 text-xs font-display font-bold text-sky-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {language === 'id' ? 'Sistem' : 'System'}
            </span>
          </button>
        </div>
      </header>
      )}

      {devTab === 'DATABASE' ? (
        <ObjectDatabaseView language={language} />
      ) : devTab === 'EDITOR_2D' ? (
        <div className={`w-full h-full ${studioMode ? '' : 'pt-14'}`}>
          <WorldMapEditor2D
            language={language}
            worldMap={worldMap}
            initialCenter={editorCenterRef.current}
            playerPos={lastPlayerPosRef.current}
            onChangeWorldMap={setWorldMap}
            onResetMap={handleResetWorldMap}
            onImportMap={handleImportWorldMap}
            onNotify={setToastMsg}
            onCenterChange={(c) => {
              editorCenterRef.current = c;
            }}
            onTestIn3D={(center) => returnToWorldFrom2D(center)}
            onOpenMapManager={() => {
              setMapManagerOpen(true);
            }}
          />
          {toastMsg && (
            <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 bg-[#14181F] border border-amber-400 px-4 py-2 text-xs font-mono-tabular text-amber-300 pointer-events-none">
              {toastMsg}
            </div>
          )}
        </div>
      ) : (
        <>
          <div ref={mountRef} className="absolute inset-0 overflow-hidden cursor-crosshair" />
          {/* Kanvas digambar di bawah top bar; padding-top agar scene tidak tertutup header */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-14 z-20" />

          {webglLost && (
            <div className="absolute inset-0 z-30 bg-[#0B0D10] flex items-center justify-center p-6">
              <div className="p-6 bg-[#14181F] border border-amber-500/50 text-center space-y-2">
                <h2 className="font-display text-lg font-bold text-amber-400">
                  WebGL Context Interrupted
                </h2>
                <p className="text-sm text-slate-300">
                  {language === 'id' ? 'Memulihkan tampilan dunia 3D...' : 'Restoring 3D world engine...'}
                </p>
              </div>
            </div>
          )}

          {/* Build Mode Road Editor Panel OR Top-Left World Telemetry (hidden during Turn-Based Battle) */}
          {!battleActive && (
            <>
              {buildMode ? (
                <RoadBuilderPanel
                  language={language}
                  worldMap={worldMap}
                  buildSubTab={buildSubTab}
                  onChangeBuildSubTab={setBuildSubTab}
                  draftPoints={draftPoints}
                  brushType={brushType}
                  brushParams={brushParams}
                  selectedRoadId={selectedRoadId}
                  pendingCaveDraft={pendingCaveDraft}
                  onSelectRoad={setSelectedRoadId}
                  onChangeRoadType={handleChangeRoadType}
                  onChangeParams={handleChangeRoadParams}
                  onCommitDraft={commitDraftRoad}
                  onUndoDraft={() => setDraftPoints((p) => p.slice(0, -1))}
                  onClearDraft={() => setDraftPoints([])}
                  onDeleteRoad={handleDeleteRoad}
                  onFocusRoad={(road) => {
                    const mid = road.points[Math.floor(road.points.length / 2)] ?? road.points[0];
                    if (mid) jumpToCoord(mid.x, mid.z, 'dunes');
                  }}
                  onOpenNewCavePainter={() => {
                    setEditingCave(null);
                    setCavePainterOpen(true);
                  }}
                  onEditCustomCave={(cave) => {
                    setEditingCave(cave);
                    setCavePainterOpen(true);
                  }}
                  onDeleteCustomCave={handleDeleteCustomCave}
                  onFocusCustomCave={(cave) => {
                    const half = Math.floor(cave.gridSize / 2);
                    const p0 = cave.portals[0];
                    const tx = p0 ? cave.originX + (p0.lx - half) - Math.round(p0.dirX * 4) : cave.originX - 10;
                    const tz = p0 ? cave.originZ + (p0.lz - half) - Math.round(p0.dirZ * 4) : cave.originZ;
                    jumpToCoord(tx, tz, 'dunes');
                  }}
                  onCancelPendingCave={() => setPendingCaveDraft(null)}
                  onResetMap={handleResetWorldMap}
                  onImportMap={handleImportWorldMap}
                  onNotify={setToastMsg}
                  onCloseBuildMode={() => {
                    setPendingCaveDraft(null);
                    setBuildMode(false);
                  }}
                />
              ) : (
                <div className={`absolute ${studioMode ? 'top-3' : 'top-[70px]'} left-4 right-[168px] sm:right-[168px] z-10 pointer-events-auto bg-[#0B0D10]/90 border border-[#2D3643] px-3 py-2 space-y-1 max-w-[calc(100%-2rem)]`}>
                  <div className="flex items-center gap-2.5 text-xs font-mono-tabular">
                    <span className="text-amber-300 font-bold">
                      {activeCaveId
                        ? (getAllCaveDescriptors().find((c) => c.id === activeCaveId)?.[
                            language === 'id' ? 'labelId' : 'labelEn'
                          ] ?? BIOME_LABELS.cave[language])
                        : currentBiome === 'cave'
                        ? BIOME_LABELS.cave[language]
                        : language === 'id'
                        ? uiTheme.locationId
                        : uiTheme.locationEn}
                    </span>
                    {activeCaveId && (
                      <span className="px-1.5 py-0.5 text-[10px] bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 font-bold">
                        {language === 'id' ? 'MODE GUA' : 'CAVE MODE'}
                      </span>
                    )}
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-slate-400">[{coords.x}, {coords.z}]</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-tabular text-slate-300">
                    <span
                      className="flex items-center gap-1"
                      title={language === 'id' ? 'Waktu dunia (siklus siang/malam)' : 'World time (day/night cycle)'}
                    >
                      {isNight ? <Moon className="w-3.5 h-3.5 text-sky-300" /> : <Sun className="w-3.5 h-3.5 text-amber-400" />}
                      {formatMarsClock(timeOfDay)} {language === 'id' ? uiTheme.dayUnitId : uiTheme.dayUnitEn}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span
                      className={`flex items-center gap-1 ${energy <= 20 ? 'text-red-400 font-bold' : 'text-sky-300'}`}
                      title={
                        language === 'id'
                          ? 'Energi Setelan (Wh) — terisi ulang di Relai Daya / Primus; habis = langkah menguras HP'
                          : 'Suit Energy (Wh) — recharges at Power Relays / Primus; at 0, steps drain HP'
                      }
                    >
                      <Zap className="w-3.5 h-3.5 inline mr-0.5" />
                      {energy}/{maxEnergy} {uiTheme.energyUnit}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span
                      className="text-amber-300 flex items-center gap-1"
                      title={
                        language === 'id'
                          ? 'Bahan baku untuk crafting di Meja Rakit'
                          : 'Crafting material used at the Workbench'
                      }
                    >
                      <Hammer className="w-3.5 h-3.5" />
                      {language === 'id' ? uiTheme.scrapId : uiTheme.scrapEn}: {scrapCount}
                    </span>
                  </div>
                </div>
              )}

              {/* Top-Right Live Procedural Minimap */}
              <div className="absolute top-[70px] right-4 z-10 pointer-events-auto bg-[#0B0D10]/90 border border-[#2D3643] p-1.5 space-y-1">
                <canvas
                  ref={minimapCanvasRef}
                  width={136}
                  height={136}
                  className="block w-[136px] h-[136px] border border-[#1E242E]"
                />
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono-tabular text-slate-400 px-0.5">
                  <span>{language === 'id' ? 'Radar' : 'Radar'}</span>
                  <span className="text-sky-300">∞ {uiTheme.planetName}</span>
                </div>
              </div>

              {nearbyProp ? (
                <div className="absolute bottom-36 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
                  <button
                    type="button"
                    onClick={handlePropAction}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs border border-amber-200 whitespace-nowrap"
                  >
                    [F] {language === 'id' ? nearbyProp.labelId : nearbyProp.labelEn}
                  </button>
                </div>
              ) : (
                nearbyBuilding &&
                !activeBuildingInterior && (() => {
                  if (nearbyBuilding.special === 'mission_board') {
                    return (
                      <div className="absolute bottom-36 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
                        <button
                          type="button"
                          onClick={() => {
                            soundFX.playClick();
                            setMissionModalOpen(true);
                          }}
                          className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs border border-amber-200 flex items-center gap-1.5 whitespace-nowrap shadow-lg"
                        >
                          <Crosshair className="w-4 h-4" />
                          <span>
                            [F] {language === 'id' ? 'Buka Papan Misi' : 'Open Mission Board'}
                          </span>
                        </button>
                      </div>
                    );
                  }
                  if (nearbyBuilding.special === 'bank') {
                    return (
                      <div className="absolute bottom-36 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
                        <button
                          type="button"
                          onClick={() => {
                            soundFX.playClick();
                            setBankModalOpen(true);
                          }}
                          className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-xs border border-cyan-200 flex items-center gap-1.5 whitespace-nowrap shadow-lg"
                        >
                          <DoorOpen className="w-4 h-4" />
                          <span>
                            [F] {language === 'id' ? 'Buka Bank Deposit' : 'Open Deposit Bank'}
                          </span>
                        </button>
                      </div>
                    );
                  }
                  const fac =
                    getFacilityForObjectId(nearbyBuilding.objectId) ??
                    getFacilityForBuilding(nearbyBuilding.buildingKey) ??
                    (isBarBuilding(nearbyBuilding.objectId) ? getActiveBarFacility() : null);
                  return (
                    <div className="absolute bottom-36 left-1/2 -translate-x-1/2 z-20 pointer-events-auto flex flex-wrap items-center justify-center gap-2">
                      {fac && (
                        <button
                          type="button"
                          onClick={() => {
                            soundFX.playClick();
                            setActiveFacility(fac);
                          }}
                          className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs border border-amber-200 flex items-center gap-1.5 whitespace-nowrap shadow-lg"
                        >
                          <Store className="w-4 h-4" />
                          <span>
                            {language === 'id'
                              ? `Buka ${fac.shortLabelId}`
                              : `Open ${fac.shortLabelEn}`}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          soundFX.playStep();
                          setActiveBuildingInterior({
                            buildingKey: nearbyBuilding.buildingKey,
                            objectId: nearbyBuilding.objectId,
                          });
                        }}
                        className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-xs border border-emerald-200 flex items-center gap-1.5 whitespace-nowrap shadow-lg"
                      >
                        <DoorOpen className="w-4 h-4" />
                        <span>
                          [F] {language === 'id' ? 'Masuk' : 'Enter'}: {nearbyBuilding.label}
                        </span>
                      </button>
                    </div>
                  );
                })()
              )}

              {/* Nearby Drivable Rover Boarding Prompt */}
              {nearbyRover && !drivingRoverUi && !activeBuildingInterior && !activeFacility && (
                <div className="absolute bottom-36 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
                  <button
                    type="button"
                    onClick={() => toggleRoverDriveRef.current?.()}
                    className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-xs border border-cyan-200 flex items-center gap-2 whitespace-nowrap shadow-lg"
                  >
                    <Car className="w-4 h-4" />
                    <span>
                      [F / V] {language === 'id' ? 'Naik Rover' : 'Drive Rover'}
                    </span>
                  </button>
                </div>
              )}

              {/* Active Driving Rover Dashboard HUD */}
              {drivingRoverUi && !activeBuildingInterior && (
                <div className="absolute bottom-6 left-1/2 -translate-x-1/2 sm:bottom-36 z-20 pointer-events-auto flex items-center gap-3 px-4 py-2 bg-[#0d121a]/95 border border-cyan-400/80 shadow-xl">
                  <Car className="w-4 h-4 text-cyan-400" />
                  <div className="text-xs font-mono-tabular">
                    <span className="font-bold text-cyan-200 mr-2">ROVER</span>
                    <span className="text-amber-300 font-bold">{drivingRoverUi.speedKmh} km/h</span>
                    {drivingRoverUi.boost && (
                      <span className="ml-2 px-1.5 py-0.5 bg-amber-500/25 border border-amber-400 text-[10px] text-amber-200 font-bold">
                        TURBO
                      </span>
                    )}
                    <span className="hidden sm:inline ml-2 text-[10px] text-slate-400">
                      WASD {language === 'id' ? 'Kemudi · Shift Turbo' : 'Steer · Shift Turbo'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleRoverDriveRef.current?.()}
                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold uppercase border border-rose-300/60"
                  >
                    [F] {language === 'id' ? 'Turun' : 'Exit'}
                  </button>
                </div>
              )}
            </>
          )}

          {toastMsg && (
            <div className="absolute top-20 left-1/2 -translate-x-1/2 z-20 bg-[#14181F] border border-amber-400 px-4 py-2 text-xs font-mono-tabular text-amber-300">
              {toastMsg}
            </div>
          )}

          {isCameraPanned && !activeBuildingInterior && !battleActive && (
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                targetPanOffsetRef.current = { x: 0, z: 0 };
                setIsCameraPanned(false);
              }}
              className="fixed right-4 top-[244px] z-20 px-3 py-1.5 bg-[#14181F] border border-amber-400/80 hover:bg-amber-500 hover:text-slate-950 text-amber-300 text-xs font-mono-tabular font-bold flex items-center gap-1.5 transition-colors"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>{language === 'id' ? 'Fokus Karakter [C]' : 'Center Camera [C]'}</span>
            </button>
          )}

          {/* Collapsible Bottom Control Dock (Exploration Mode) OR Turn-Based Battle HUD */}
          {battleActive ? (
            <BattleOverlayHud
              language={language}
              roundNumber={battleRound}
              activeTurn={activeTurn}
              playerMode={playerBattleMode}
              squad={squad}
              enemies={battleEnemies}
              playerPos={{ x: squadPosRef.current.player.x, z: squadPosRef.current.player.z }}
              logs={battleLogs}
              battleOutcome={battleOutcome}
              autoEndCountdown={autoEndCountdown}
              idleAutoBattleCountdown={battleIdleCountdown}
              autoBattle={autoBattle}
              onToggleAutoBattle={() => setAutoBattle((p) => !p)}
              onSetPlayerMode={setPlayerBattleMode}
              onDefendPlayer={handlePlayerDefend}
              onAttackEnemy={handlePlayerAttackEnemy}
              onEquipPlayerWeapon={(weaponId) => handleEquipWeapon('player', weaponId)}
              onUsePlayerItem={(itemId) => handleUseConsumable('player', itemId)}
              onEndPlayerTurn={advanceTurn}
              onRespawnTestBattle={handleLaunchTestBattle}
              onExitBattle={handleExitBattle}
              battleScreenRef={battleScreenRef}
            />
          ) : (
            <div
              className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(1020px,96vw)] transition-transform duration-200 ${
                dockCollapsed ? 'translate-y-[calc(100%-24px)]' : 'translate-y-0'
              }`}
            >
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    setDockCollapsed((p) => !p);
                  }}
                  className="px-4 py-1 bg-[#14181F] border border-b-0 border-[#2D3643] text-[11px] font-mono-tabular text-slate-300 hover:text-amber-400 flex items-center gap-1.5"
                >
                  {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  <span>
                    {dockCollapsed
                      ? language === 'id'
                        ? 'Tampilkan Kontrol [H]'
                        : 'Show Controls [H]'
                      : language === 'id'
                      ? 'Sembunyikan Kontrol [H]'
                      : 'Hide Controls [H]'}
                  </span>
                </button>
              </div>

              <div className="bg-[#0B0D10]/95 border border-[#2D3643] p-3 md:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  {/* FAST TRAVEL — hanya dev/preview; launch campaign tanpa fast travel.
                      Zona diambil dari skenario (label AI), fallback ke lokasi Mars. */}
                  {!isLaunchedCampaign && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Compass className="w-4 h-4 text-amber-400 mr-1 shrink-0" />
                      {scenarioZones.length > 0
                        ? scenarioZones.map((z) => {
                            const dist = Math.round(Math.hypot(coords.x - z.x, coords.z - z.z));
                            const active = dist <= (z.radius ?? 10);
                            return (
                              <button
                                key={z.id}
                                type="button"
                                onClick={() => jumpToCoord(z.x, z.z, 'dunes')}
                                className={`px-2.5 py-1.5 text-xs font-display font-semibold border whitespace-nowrap transition-colors ${
                                  active
                                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                                    : 'bg-[#14181F] text-slate-200 border-[#2D3643] hover:border-amber-400'
                                }`}
                              >
                                {language === 'id' ? z.labelId : z.labelEn} ({dist}m)
                              </button>
                            );
                          })
                        : (
                          <button
                            type="button"
                            onClick={() =>
                              jumpToCoord(
                                worldMap.spawnPoint?.x ?? 0,
                                worldMap.spawnPoint?.z ?? 0,
                                'dunes'
                              )
                            }
                            className="px-2.5 py-1.5 text-xs font-display font-semibold border whitespace-nowrap transition-colors bg-[#14181F] text-slate-200 border-[#2D3643] hover:border-amber-400"
                          >
                            {language === 'id' ? 'Titik Spawn' : 'Spawn Point'}
                          </button>
                        )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setSquadModalTab('craft');
                        setSquadModalOpen(true);
                      }}
                      className="px-3 py-1.5 text-xs font-display font-bold bg-emerald-500/15 border border-emerald-400/70 hover:bg-emerald-500 hover:text-slate-950 text-emerald-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>{language === 'id' ? 'Grup [G]' : 'Squad [G]'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setBigMapOpen(true);
                      }}
                      className="px-3 py-1.5 text-xs font-display font-bold bg-sky-500/15 border border-sky-400/70 hover:bg-sky-500 hover:text-slate-950 text-sky-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <MapIcon className="w-3.5 h-3.5" />
                      <span>{language === 'id' ? 'Peta [M]' : 'Map [M]'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setJournalOpen(true);
                      }}
                      className="px-3 py-1.5 text-xs font-display font-bold bg-amber-500/15 border border-amber-400/70 hover:bg-amber-500 hover:text-slate-950 text-amber-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <BookIcon className="w-3.5 h-3.5" />
                      <span>{language === 'id' ? 'Jurnal [J]' : 'Journal [J]'}</span>
                    </button>

                    {!isLaunchedCampaign && (
                    <button
                      type="button"
                      disabled={aiBossGenerating}
                      onClick={handleGenerateAiBossMission}
                      title={
                        aiBossGenerating
                          ? language === 'id'
                            ? 'Sedang membuat boss (±1 menit)...'
                            : 'Generating boss (~1 min)...'
                          : language === 'id'
                          ? 'Generate misi boss dengan AI (boss sementara + brief)'
                          : 'AI-generate a boss mission (temp boss + brief)'
                      }
                      className="px-3 py-1.5 text-xs font-display font-bold bg-violet-500/20 border border-violet-400/80 hover:bg-violet-500 hover:text-slate-950 text-violet-300 flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-wait"
                    >
                      <Sparkles className={`w-3.5 h-3.5 ${aiBossGenerating ? 'animate-pulse' : ''}`} />
                      <span>
                        {aiBossGenerating
                          ? language === 'id'
                            ? 'Membuat boss…'
                            : 'Generating…'
                          : language === 'id'
                          ? 'Boss AI (test)'
                          : 'AI Boss (test)'}
                      </span>
                    </button>
                    )}

                    {!isLaunchedCampaign && (
                    <button
                      type="button"
                      onClick={handleLaunchTestBattle}
                      className="px-3 py-1.5 text-xs font-display font-bold bg-red-500/20 border border-red-400/80 hover:bg-red-500 hover:text-slate-950 text-red-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Swords className="w-3.5 h-3.5" />
                      <span>{language === 'id' ? 'Uji Battle (4 Musuh)' : 'Test Battle (4 Pack)'}</span>
                    </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        targetYawRef.current -= Math.PI / 4;
                      }}
                      title="Rotate Left (Q)"
                      className="p-1.5 bg-[#14181F] border border-[#2D3643] hover:border-amber-400 text-slate-200"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        targetYawRef.current += Math.PI / 4;
                      }}
                      title="Rotate Right (E)"
                      className="p-1.5 bg-[#14181F] border border-[#2D3643] hover:border-amber-400 text-slate-200"
                    >
                      <RotateCw className="w-4 h-4" />
                    </button>

                    {(() => {
                      const recruitHub = getActiveBarFacility();
                      // Only show the recruit/tavern panel when an actual venue exists in the
                      // world (default colony has a bar; scenario worlds need a venue placement
                      // or an explicit recruitHub.buildingObjectId).
                      const hubBuildingId = getActiveRecruitHub()?.buildingObjectId;
                      const hasVenuePlacement =
                        (ACTIVE_SCENARIO?.placements ?? []).some(
                          (p) => inferPlacementRole(p.objectId) === 'tavern',
                        ) ||
                        (hubBuildingId
                          ? (ACTIVE_SCENARIO?.placements ?? []).some(
                              (p) => p.objectId === hubBuildingId,
                            )
                          : false);
                      const showRecruitVenue = hasVenuePlacement;
                      if (!showRecruitVenue) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            soundFX.playClick();
                            setActiveFacility(recruitHub);
                          }}
                          className="px-3 py-1.5 text-xs font-display font-bold bg-amber-500/20 border border-amber-400/80 hover:bg-amber-500 hover:text-slate-950 text-amber-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                          title={language === 'id' ? recruitHub.nameId : recruitHub.nameEn}
                        >
                          <Store className="w-3.5 h-3.5" />
                          <span>
                            {language === 'id' ? recruitHub.shortLabelId : recruitHub.shortLabelEn} ({squad.length}/3)
                          </span>
                        </button>
                      );
                    })()}
                  </div>
                </div>

                {!isLaunchedCampaign && (
                <div className="pt-2 border-t border-[#1E242E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-1">
                    <span className="text-xs font-mono-tabular text-slate-400 whitespace-nowrap">
                      {language === 'id' ? 'Siklus Siang/Malam' : 'Day/Night Cycle'}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={23.9}
                      step={0.1}
                      value={timeOfDay}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        timeOfDayRef.current = val;
                        setTimeOfDay(val);
                      }}
                      aria-label="World Time of Day"
                      className="flex-1 accent-amber-500 cursor-pointer"
                    />
                    <span className="text-xs font-mono-tabular text-amber-300 w-12 text-right">
                      {formatMarsClock(timeOfDay)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {[0, 1, 5, 15].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          setTimeSpeed(spd);
                        }}
                        className={`px-2.5 py-1 text-xs font-mono-tabular border flex items-center gap-1 ${
                          timeSpeed === spd
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                            : 'bg-[#14181F] text-slate-300 border-[#2D3643] hover:border-amber-400'
                        }`}
                      >
                        {spd === 0 ? <Pause className="w-3 h-3" /> : spd === 1 ? <Play className="w-3 h-3" /> : null}
                        <span>{spd === 0 ? 'Pause' : `${spd}x`}</span>
                      </button>
                    ))}
                    <span className="hidden md:inline text-[11px] font-mono-tabular text-slate-500 ml-2">
                      {language === 'id'
                        ? 'WASD · Klik Kanan Drag: Pan · Q/E · Scroll'
                        : 'WASD · Right-Drag: Pan · Q/E · Scroll'}
                    </span>
                  </div>
                </div>
                )}
              </div>
            </div>
          )}

          {squadModalOpen && !battleActive && (
            <SquadGroupModal
              language={language}
              squad={squad}
              materials={materials}
              unlockedBlueprints={unlockedBlueprints}
              initialTab={squadModalTab}
              onEquipWeapon={handleEquipWeapon}
              onUseConsumable={(mId, itemId) => handleUseConsumable(mId, itemId)}
              onTransferItem={handleTransferItem}
              onRemoveItem={handleRemoveItem}
              onGrantFreeItem={handleGrantFreeItem}
              onScrapItem={handleScrapItem}
              onCraftBlueprint={handleCraftBlueprint}
              onBuyBlueprint={handleBuyBlueprint}
              onUnlockBlueprintDev={handleUnlockBlueprintDev}
              onGrantFreeMaterialsDev={handleGrantFreeMaterialsDev}
              onChangeDoctrine={handleChangeDoctrine}
              onHealAllDev={handleHealAllDev}
              onClose={() => setSquadModalOpen(false)}
            />
          )}

          {systemMenuOpen && (
            <SystemMenuModal
              language={language}
              graphics={graphics}
              aiSettings={aiSettings}
              onUpdateAiSettings={handleUpdateAiSettings}
              saveSlots={saveSlots}
              sfxEnabled={sfxEnabled}
              musicEnabled={musicEnabled}
              onUpdateGraphics={handleUpdateGraphics}
              onSaveSlot={handleSaveEngineSlot}
              onLoadSlot={handleLoadEngineSlot}
              onDeleteSlot={handleDeleteEngineSlot}
              onRestartEngine={handleRestartEngine}
              onToggleSfx={() => {
                const next = !sfxEnabled;
                setSfxEnabled(next);
                soundFX.setSfxEnabled(next);
                if (next) {
                  soundFX.unlock();
                  soundFX.playClick();
                }
              }}
              onToggleMusic={() => {
                const next = !musicEnabled;
                setMusicEnabled(next);
                soundFX.setMusicEnabled(next);
                if (next) soundFX.unlock();
                soundFX.playClick();
              }}
              onClose={() => setSystemMenuOpen(false)}
            />
          )}

          {cavePainterOpen && (
            <CavePainterModal
              language={language}
              initialCave={editingCave}
              defaultName={
                language === 'id'
                  ? `Gua Kustom #${(worldMap.caves?.length ?? 0) + 1}`
                  : `Custom Cave #${(worldMap.caves?.length ?? 0) + 1}`
              }
              onConfirm={handleConfirmCavePainter}
              onClose={() => {
                setCavePainterOpen(false);
                setEditingCave(null);
              }}
            />
          )}

          {activeBuildingInterior && (
            <BuildingInteriorView
              language={language}
              buildingKey={activeBuildingInterior.buildingKey}
              buildingModelId={activeBuildingInterior.objectId}
              playerObjectId={squad[0]?.objectId || playerBootRef.current.objectId}
              initialBlueprint={resolveBuildingInterior(
                activeBuildingInterior.buildingKey,
                activeBuildingInterior.objectId,
                worldMap.buildingInteriors
              )}
              facility={
                getFacilityForBuilding(activeBuildingInterior.buildingKey) ??
                (isBarBuilding(activeBuildingInterior.objectId) ? getActiveBarFacility() : null)
              }
              onOpenFacility={(fac) => setActiveFacility(fac)}
              onSaveInterior={(bKey: string, nextBp: InteriorBlueprint) => {
                setWorldMap((prev) => ({
                  ...prev,
                  buildingInteriors: {
                    ...(prev.buildingInteriors ?? {}),
                    [bKey]: nextBp,
                  },
                }));
              }}
              onExit={() => setActiveBuildingInterior(null)}
            />
          )}

          {activeFacility && !battleActive && (
            <ColonyFacilityModal
              language={language}
              facility={activeFacility}
              allowFacilitySwitch={!activeBuildingInterior}
              squad={squad}
              unlockedBlueprints={unlockedBlueprints}
              onSwitchFacility={(nextFac) => setActiveFacility(nextFac)}
              onBuyItem={handleBuyShopItem}
              onSellItem={handleSellShopItem}
              onClinicHealSquad={handleClinicHealSquad}
              onBuyBlueprint={handleBuyBlueprint}
              onOpenCraftBench={() => {
                setActiveFacility(null);
                setActiveBuildingInterior(null);
                setSquadModalTab('craft');
                setSquadModalOpen(true);
              }}
              onTrainStat={handleTrainStat}
              onGrantDevExp={handleGrantDevExp}
              onRecruit={handleRecruitMember}
              onFire={handleFireMember}
              squadMax={3}
              onClose={() => setActiveFacility(null)}
            />
          )}

          {/* Mission Board + HUD tracker + Bank Deposit */}
          {!battleActive && activeMissions(missionBoard).length > 0 && (
            <div className="fixed left-4 top-[136px] z-10 pointer-events-none space-y-1.5">
              {activeMissions(missionBoard).map((m) => {
                const zoneObj = m.objectives.find((o) => o.zoneCenter);
                const zone = zoneObj?.zoneCenter;
                let gpsDist: number | null = null;
                let gpsDeg = 0;
                if (zone) {
                  const dx = zone.x - lastPlayerPosRef.current.x;
                  const dz = zone.z - lastPlayerPosRef.current.z;
                  gpsDist = Math.round(Math.hypot(dx, dz));
                  const bearing = Math.atan2(dx, dz);
                  gpsDeg = ((Math.PI + targetYawRef.current - bearing) * 180) / Math.PI;
                }
                return (
                  <div
                    key={m.id}
                    className="px-2.5 py-1.5 bg-[#0B0D10]/88 border border-amber-500/50 text-[10px] font-mono-tabular text-slate-200 max-w-[250px] space-y-0.5"
                  >
                    <div className="font-display font-bold text-amber-300 truncate">
                      {language === 'id' ? m.titleId : m.titleEn}
                    </div>
                    {m.objectives.map((o, i) => {
                      const target = o.targetCount ?? 1;
                      const cur =
                        o.kind === 'collect_item'
                          ? Math.min(
                              squad.reduce(
                                (sum, member) =>
                                  sum + (member.inventory.find((s) => s.itemId === o.targetObjectId)?.qty ?? 0),
                                0
                              ),
                              target
                            )
                          : Math.min(m.progress[i] ?? 0, target);
                      return (
                        <div key={o.labelEn} className={cur >= target ? 'text-emerald-300' : 'text-slate-300'}>
                          {language === 'id' ? o.labelId : o.labelEn} {cur}/{target}
                        </div>
                      );
                    })}
                    {zone && gpsDist !== null && (
                      <div className="flex items-center gap-1.5 text-amber-200">
                        <span className="relative inline-flex w-5 h-5 items-center justify-center rounded-full bg-amber-500/20 border border-amber-400/60 shrink-0">
                          <Navigation2
                            className="w-3.5 h-3.5 text-amber-300 drop-shadow"
                            style={{ transform: `rotate(${gpsDeg}deg)` }}
                          />
                        </span>
                        <span>
                          {language === 'id' ? 'Zona misi' : 'Mission zone'} ·{' '}
                          <span className="font-bold text-amber-300">{gpsDist}m</span>
                        </span>
                      </div>
                    )}
                    {m.deadlineSol !== undefined && (
                      <div className="text-slate-500">
                        {language === 'id' ? `Sol batas: ${m.deadlineSol}` : `Due: Sol ${m.deadlineSol}`}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {cutsceneState && (
            <CutsceneOverlay language={language} state={cutsceneState} onSkip={skipCutscene} />
          )}

          {journalOpen && !battleActive && (
            <QuestJournalModal
              language={language}
              board={missionBoard}
              questCtx={{
                flags: questFlags,
                completedMissionIds,
                squadPower: computeSquadPower(squad),
              }}
              completedMissionIds={completedMissionIds}
              onClose={() => setJournalOpen(false)}
            />
          )}

          {endingOpen && !battleActive && (
            <CampaignEndingModal
              language={language}
              completedMissions={completedMissionIds.length}
              credits={squad[0]?.credits ?? 0}
              onClose={() => setEndingOpen(false)}
            />
          )}

          {activeDialogueId &&
            (() => {
              const tree =
                ACTIVE_SCENARIO?.dialogues?.find((d) => d.id === activeDialogueId) ??
                getDialogueTree(activeDialogueId);
              if (!tree) return null;
              const evalCtx: DialogueEvalContext = {
                flags: questFlags,
                completedMissionIds,
                squadPower: computeSquadPower(squad),
              };
              return (
                <DialogueModal
                  language={language}
                  tree={tree}
                  ctx={evalCtx}
                  onCommit={handleDialogueCommit}
                  onClose={() => setActiveDialogueId(null)}
                />
              );
            })()}

          {missionModalOpen && !battleActive && (
            <MissionBoardModal
              language={language}
              board={missionBoard}
              squad={squad}
              squadCredits={squad[0]?.credits ?? 0}
              questCtx={{
                flags: questFlags,
                completedMissionIds,
                squadPower: computeSquadPower(squad),
              }}
              onAccept={handleAcceptMission}
              onTurnIn={handleTurnInMission}
              onCancel={handleCancelMission}
              onClose={() => setMissionModalOpen(false)}
            />
          )}

          {bankModalOpen && !battleActive && (
            <BankVaultModal
              language={language}
              squad={squad}
              bank={bankVault}
              onDeposit={handleBankDeposit}
              onWithdraw={handleBankWithdraw}
              onClose={() => setBankModalOpen(false)}
            />
          )}

          {bigMapOpen && !battleActive && (
            <BigMapOverlay
              language={language}
              ecoId={worldMapRef.current.ecosystem ?? 'mars'}
              getData={() => ({
                player: {
                  x: lastPlayerPosRef.current.x,
                  z: lastPlayerPosRef.current.z,
                  yaw: squadPosRef.current.player?.yaw ?? 0,
                },
                squad: squadRef.current
                  .filter((m) => m.hp > 0)
                  .map((m) => ({
                    name: m.name,
                    x: squadPosRef.current[m.id]?.x ?? lastPlayerPosRef.current.x,
                    z: squadPosRef.current[m.id]?.z ?? lastPlayerPosRef.current.z,
                  })),
                enemies: battleEnemiesRef.current
                  .filter((e) => e.alive)
                  .map((e) => ({ x: e.x, z: e.z, isMission: e.uid.startsWith('mis_') })),
                zones: [
                  ...activeMissions(missionBoardRef.current).map((m) => {
                    const o = m.objectives.find((obj) => obj.zoneCenter);
                    return {
                      title: language === 'id' ? m.titleId : m.titleEn,
                      x: o?.zoneCenter?.x ?? 0,
                      z: o?.zoneCenter?.z ?? 0,
                      radius: o?.zoneRadius ?? 6,
                      active: true,
                    };
                  }),
                  ...availableMissions(missionBoardRef.current).map((m) => {
                    const o = m.objectives.find((obj) => obj.zoneCenter);
                    return {
                      title: language === 'id' ? m.titleId : m.titleEn,
                      x: o?.zoneCenter?.x ?? 0,
                      z: o?.zoneCenter?.z ?? 0,
                      radius: o?.zoneRadius ?? 6,
                      active: false,
                    };
                  }),
                ],
                services: [],
                sol: missionSolRef.current,
              })}
              onClose={() => setBigMapOpen(false)}
            />
          )}
        </>
      )}

          {/* FPS meter + sparkline (pointer-events none, update via ref) */}
          <div className="fixed right-3 bottom-3 z-30 pointer-events-none bg-[#0B0D10]/80 border border-[#2D3643] px-2 py-1 select-none">
            <canvas ref={fpsCanvasRef} width={120} height={26} className="block w-[120px] h-[26px]" />
            <div
              ref={fpsTextRef}
              className="text-[10px] font-mono-tabular font-bold text-emerald-300 text-right leading-none mt-0.5"
            >
              -- FPS
            </div>
          </div>

          {/* Procedural New Map Generator Modal */}
      <NewMapGeneratorModal
        open={mapManagerOpen}
        onClose={() => setMapManagerOpen(false)}
        onSelectMap={handleSelectOrCreateMap}
      />
    </div>
  );
};
