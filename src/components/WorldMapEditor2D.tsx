import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Box,
  Check,
  CloudRain,
  Copy,
  Download,
  Droplets,
  Eraser,
  Eye,
  Globe,
  Loader2,
  LocateFixed,
  MousePointer2,
  Mountain,
  Paintbrush,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Waypoints,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CustomCavePlacement, compileCustomCave } from '../engine/caveBlueprint';
import { RIG_KIND_SPECS, inferRigKind } from '../engine/animationEngineV3';
import { subscribeCustomBlueprints } from '../engine/customVoxelRegistry';
import {
  ALL_LIVING_ACTOR_MODES,
  LIVING_MODE_LABELS,
  LivingActorBehaviorPlan,
  LivingActorMode,
  PlacedLivingActor,
  buildDefaultBehaviorPlan,
} from '../engine/livingActorSchema';
import {
  getBakedObjectImage,
  getBakedObjectThumbnail,
  invalidateBakedThumbnail,
} from '../engine/objectThumbnailBaker';
import {
  sampleWorldTile,
  setActiveCaveId,
  setActiveMapEdits,
  setActiveWorldMap,
} from '../engine/openWorld';
import {
  PlacedWorldObject,
  ROAD_TYPE_META,
  RoadPath,
  RoadPoint,
  RoadType,
  RoadUtilityParams,
  WorldMapData,
} from '../engine/roadNetwork';
import {
  ALL_WEATHER_TYPES,
  getPlanetEcosystem,
  WaterBody,
  WaterBodyKind,
  WEATHER_META,
  WeatherType,
} from '../engine/planetEcosystems';
import { subscribeV4Assets } from '../engine/v4AssetStore';
import { OBJECT_DATABASE, getObjectFootprint } from '../engine/voxelObjectCatalog';
import { ACTIVE_SCENARIO } from '../engine/scenarioPack';
import { loadAiSettings } from '../engine/aiSettings';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';
import { CavePainterDraft, CavePainterModal } from './CavePainterModal';

type EditorTool = 'select' | 'height' | 'road' | 'water' | 'cave' | 'object' | 'actor' | 'scatter' | 'spawn';
type HeightBrushMode = 'raise' | 'lower' | 'set' | 'flatten' | 'reset';
type LivingFilter = 'all' | 'character' | 'fauna' | 'custom';

type SelectionState =
  | { kind: 'object'; id: string }
  | { kind: 'actor'; id: string }
  | { kind: 'cave'; id: string }
  | { kind: 'road'; id: string }
  | null;

type DragAction =
  | { kind: 'pan'; startClientX: number; startClientY: number; startCamX: number; startCamZ: number }
  | { kind: 'move_object'; id: string; offsetX: number; offsetZ: number }
  | {
      kind: 'move_actor';
      id: string;
      offsetX: number;
      offsetZ: number;
      origX: number;
      origZ: number;
      origWaypoints: { x: number; z: number }[];
    }
  | { kind: 'move_actor_waypoint'; actorId: string; wpIdx: number }
  | { kind: 'move_cave'; id: string; offsetX: number; offsetZ: number }
  | { kind: 'move_road_vertex'; roadId: string; pointIdx: number }
  | { kind: 'move_river_vertex'; riverId: string; pointIdx: number }
  | { kind: 'paint_height' }
  | { kind: 'paint_scatter' }
  | null;

const BakedObjIcon: React.FC<{
  objectId: string;
  size?: number;
  className?: string;
  catalogVersion?: number;
}> = React.memo(({ objectId, size = 40, className = '', catalogVersion = 0 }) => {
  const src = useMemo(
    () => getBakedObjectThumbnail(objectId),
    // catalogVersion forces refresh when custom Studio objects change
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [objectId, catalogVersion]
  );

  if (!src) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`shrink-0 bg-[#0B0E14] border border-[#242C38] flex items-center justify-center text-[10px] font-mono-tabular text-slate-500 ${className}`}
      >
        3D
      </div>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className={`shrink-0 bg-gradient-to-b from-[#171E29] to-[#0B0E14] border border-[#2A3444] flex items-center justify-center overflow-hidden ${className}`}
    >
      <img
        src={src}
        alt={objectId}
        draggable={false}
        className="w-full h-full object-contain pointer-events-none select-none"
      />
    </div>
  );
});

const ROLE_QUICK_PRESETS: { labelId: string; labelEn: string; promptId: string; promptEn: string }[] = [
  {
    labelId: 'Jaga Area',
    labelEn: 'Guard Area',
    promptId: 'jaga area sekitar titik ini dan patroli keliling perimeter secara siaga',
    promptEn: 'guard the area around this point and patrol the perimeter alertly',
  },
  {
    labelId: 'Patroli Jalan',
    labelEn: 'Road Patrol',
    promptId: 'patroli mondar-mandir sepanjang jalan di sekitar titik ini',
    promptEn: 'patrol back and forth along the road near this position',
  },
  {
    labelId: 'Jelajah Bebas',
    labelEn: 'Free Roam',
    promptId: 'berkeliaran santai di sekitar area penempatan dan mengamati sekitar',
    promptEn: 'wander organically around the spawn area observing surroundings',
  },
  {
    labelId: 'Ikuti Pemain',
    labelEn: 'Follow Player',
    promptId: 'jadi pendamping setia yang selalu mengikuti pemain ke mana saja',
    promptEn: 'act as a loyal companion following the player everywhere',
  },
];

interface WorldMapEditor2DProps {
  language: Language;
  worldMap: WorldMapData;
  initialCenter: { x: number; z: number };
  playerPos: { x: number; z: number };
  onChangeWorldMap: (updater: (prev: WorldMapData) => WorldMapData) => void;
  onResetMap: () => void;
  onImportMap: (jsonText: string) => boolean;
  onNotify: (msg: string) => void;
  onCenterChange: (center: { x: number; z: number }) => void;
  onTestIn3D: (center: { x: number; z: number }) => void;
  onOpenMapManager?: () => void;
  /** Regenerate cepat dari editor 2D (seed/preset/relief). */
  onRegenerateMap?: (opts: { seed: number; preset: string; relief: number }) => void;
}

const PLACEABLE_CATEGORIES: { id: 'building' | 'flora' | 'rock'; labelId: string; labelEn: string }[] = [
  { id: 'building', labelId: 'Bangunan & Kendaraan', labelEn: 'Buildings & Vehicles' },
  { id: 'flora', labelId: 'Vegetasi', labelEn: 'Flora' },
  { id: 'rock', labelId: 'Batu & Properti', labelEn: 'Rocks & Props' },
];

/** Jari-jari hit-test = setengah sisi terbesar footprint asli aset. */
function getObjectFootprintRadius(objectId: string): number {
  const fp = getObjectFootprint(objectId);
  return Math.max(fp.halfW, fp.halfD);
}

function getObjectColor(objectId: string): string {
  const cat = OBJECT_DATABASE.find((o) => o.id === objectId)?.category;
  if (cat === 'building' || objectId.startsWith('bld_')) return '#38bdf8';
  if (cat === 'flora' || objectId.startsWith('flo_')) return '#4ade80';
  if (cat === 'character' || cat === 'fauna') return '#22d3ee';
  return '#f59e0b';
}

import {
  colorForHeightAdaptive,
  colorForRockAdaptive,
  terrainGradientEnds,
} from '../engine/mapColors';

/** Normalisasi rotasi (radian) ke derajat dalam rentang [-180, 180]. */
function radToDeg(r?: number): number {
  const d = Math.round(((r ?? 0) * 180) / Math.PI);
  return ((d + 180) % 360) - 180;
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-5) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
}

/** Resample polyline jadi kurva Catmull-Rom halus (spacing ~1 tile) untuk sungai. */
function catmullRomSample(pts: { x: number; z: number }[], spacing = 1): { x: number; z: number }[] {
  if (pts.length < 3) return pts.map((p) => ({ x: p.x, z: p.z }));
  const out: { x: number; z: number }[] = [];
  const P = [pts[0], ...pts, pts[pts.length - 1]];
  for (let i = 0; i < P.length - 3; i++) {
    const p0 = P[i];
    const p1 = P[i + 1];
    const p2 = P[i + 2];
    const p3 = P[i + 3];
    const segLen = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    const steps = Math.max(2, Math.ceil(segLen / spacing));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const z =
        0.5 *
        (2 * p1.z + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      const last = out[out.length - 1];
      if (last && Math.hypot(x - last.x, z - last.z) < spacing * 0.4) continue;
      out.push({ x, z });
    }
  }
  out.push({ x: pts[pts.length - 1].x, z: pts[pts.length - 1].z });
  return out.slice(0, 600); // batasi density untuk perf rasterizer 3D
}

/** Cari titik snap air terdekat (endpoint sungai / pusat danau-pond / awal draft). */
function findWaterSnapIn(
  x: number,
  z: number,
  bodies: WaterBody[] | undefined,
  draftFirst: { x: number; z: number } | null,
  radius = 2.5
): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestD = radius;
  for (const wb of bodies ?? []) {
    if (wb.kind === 'river' && wb.points && wb.points.length >= 2) {
      for (const end of [wb.points[0], wb.points[wb.points.length - 1]]) {
        const d = Math.hypot(end.x - x, end.z - z);
        if (d < bestD) {
          bestD = d;
          best = { x: end.x, z: end.z };
        }
      }
    } else if ((wb.kind === 'lake' || wb.kind === 'pond') && wb.x !== undefined && wb.z !== undefined) {
      const d = Math.hypot(wb.x - x, wb.z - z);
      if (d < bestD) {
        bestD = d;
        best = { x: wb.x, z: wb.z };
      }
    }
  }
  if (draftFirst) {
    const d = Math.hypot(draftFirst.x - x, draftFirst.z - z);
    if (d < bestD) {
      bestD = d;
      best = { x: draftFirst.x, z: draftFirst.z };
    }
  }
  return best;
}

/** Cari titik snap jalan terdekat (endpoint jalan lain / awal draft). */
function findRoadSnapIn(
  x: number,
  z: number,
  roads: RoadPath[] | undefined,
  draftFirst: { x: number; z: number } | null,
  radius = 2.5
): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestD = radius;
  for (const road of roads ?? []) {
    if (road.points.length < 2) continue;
    for (const end of [road.points[0], road.points[road.points.length - 1]]) {
      const d = Math.hypot(end.x - x, end.z - z);
      if (d < bestD) {
        bestD = d;
        best = { x: end.x, z: end.z };
      }
    }
  }
  if (draftFirst) {
    const d = Math.hypot(draftFirst.x - x, draftFirst.z - z);
    if (d < bestD) {
      bestD = d;
      best = { x: draftFirst.x, z: draftFirst.z };
    }
  }
  return best;
}

export const WorldMapEditor2D: React.FC<WorldMapEditor2DProps> = ({
  language,
  worldMap,
  initialCenter,
  playerPos,
  onChangeWorldMap,
  onResetMap,
  onImportMap,
  onNotify,
  onCenterChange,
  onTestIn3D,
  onOpenMapManager,
  onRegenerateMap,
}) => {
  const isId = language === 'id';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Camera state (world X, world Z, pixels per tile)
  const camRef = useRef<{ x: number; z: number; zoom: number }>({
    x: initialCenter.x,
    z: initialCenter.z,
    zoom: 11,
  });
  const [camHud, setCamHud] = useState<{ x: number; z: number; zoom: number }>({
    x: Math.round(initialCenter.x),
    z: Math.round(initialCenter.z),
    zoom: 11,
  });
  const [hoverTile, setHoverTile] = useState<{
    x: number;
    z: number;
    height: number;
    material: string;
    propId: string;
  } | null>(null);
  const hoverWorldRef = useRef<{ x: number; z: number } | null>(null);

  // Active Tool & Selection
  const [tool, setTool] = useState<EditorTool>('select');
  const [selection, setSelection] = useState<SelectionState>(null);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [peekCaves, setPeekCaves] = useState<boolean>(true);

  // Heightmap Brush State (skala elevasi native 0..255)
  const [heightMode, setHeightMode] = useState<HeightBrushMode>('raise');
  const [heightTarget, setHeightTarget] = useState<number>(128);
  const [heightStep, setHeightStep] = useState<number>(16);
  const [heightRadius, setHeightRadius] = useState<number>(4);
  const [flattenSampleHeight, setFlattenSampleHeight] = useState<number>(64);
  const flattenSampleRef = useRef<number>(64);

  // Quick Regenerate (di editor 2D — bukan di 3D)
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenSeed, setRegenSeed] = useState<number>(() => Math.floor(Math.random() * 99999));
  const [regenPreset, setRegenPreset] = useState<string>('balanced');
  const [regenRelief, setRegenRelief] = useState(1);

  // Road Drawing State
  const [draftPoints, setDraftPoints] = useState<RoadPoint[]>([]);
  const [roadType, setRoadType] = useState<RoadType>('concrete_highway');
  const [roadParams, setRoadParams] = useState<RoadUtilityParams>(() => ({
    ...ROAD_TYPE_META.concrete_highway.defaultParams,
  }));

  // Water Tool State (Rivers, Lakes, Ponds & Global Ocean)
  const [waterKind, setWaterKind] = useState<WaterBodyKind>('river');
  const [waterDraftPoints, setWaterDraftPoints] = useState<{ x: number; z: number }[]>([]);
  const [waterRiverWidth, setWaterRiverWidth] = useState<number>(4);
  const [waterFlowSpeed, setWaterFlowSpeed] = useState<number>(1.5);
  const [waterBasinRadius, setWaterBasinRadius] = useState<number>(8);

  // Cave Stamp & Painter Modal State
  const [cavePainterOpen, setCavePainterOpen] = useState<boolean>(false);
  const [editingCave, setEditingCave] = useState<CustomCavePlacement | null>(null);
  const [pendingCaveDraft, setPendingCaveDraft] = useState<CavePainterDraft | null>(null);

  // Object Stamp State (strictly sourced from project assets)
  const [objCat, setObjCat] = useState<'building' | 'flora' | 'rock'>('building');
  const [stampObjectId, setStampObjectId] = useState<string>('');
  const [stampRotIdx, setStampRotIdx] = useState<number>(0); // 0..3 -> 0, 90, 180, 270 deg
  // Placement tuning: shrink/grow the stamped object and lift/lower it off the ground.
  const [stampScale, setStampScale] = useState<number>(1);
  const [stampYOffset, setStampYOffset] = useState<number>(0);

  // Living Actor + AI Role State
  const [livingFilter, setLivingFilter] = useState<LivingFilter>('all');
  const [stampActorObjectId, setStampActorObjectId] = useState<string>('');
  const [stampActorName, setStampActorName] = useState<string>('');
  const [stampActorRole, setStampActorRole] = useState<string>(
    isId
      ? 'jaga area sekitar titik ini, patroli keliling perimeter'
      : 'guard the area around this point, patrol perimeter'
  );
  const [autoCompileAiRole, setAutoCompileAiRole] = useState<boolean>(true);
  const [aiLoadingActorId, setAiLoadingActorId] = useState<string | null>(null);
  const [aiErrorText, setAiErrorText] = useState<string | null>(null);
  const [catalogVersion, setCatalogVersion] = useState<number>(0);

  // Random Fill / Scatter Brush State (strictly project flora/rock/item assets)
  const [scatterErase, setScatterErase] = useState<boolean>(false);
  const [scatterRadius, setScatterRadius] = useState<number>(6);
  const [scatterDensity, setScatterDensity] = useState<number>(0.24);
  const [scatterPool, setScatterPool] = useState<string[]>([]);

  // JSON Import UI
  const [importOpen, setImportOpen] = useState<boolean>(false);
  const [importText, setImportText] = useState<string>('');
  const [renderTick, setRenderTick] = useState<number>(0);

  // Keep 2D World Builder synced live when project V4 or custom models change!
  useEffect(() => {
    const refresh = () => {
      invalidateBakedThumbnail();
      setCatalogVersion((v) => v + 1);
      setRenderTick((t) => t + 1);
    };
    const unsubCustom = subscribeCustomBlueprints(refresh);
    const unsubV4 = subscribeV4Assets(refresh);
    return () => {
      unsubCustom();
      unsubV4();
    };
  }, []);

  // Live Refs for pointer/keyboard handlers
  const dragRef = useRef<DragAction>(null);
  const spaceHeldRef = useRef<boolean>(false);
  const paintedStrokeSetRef = useRef<Set<string>>(new Set());
  const worldMapRef = useRef(worldMap);
  worldMapRef.current = worldMap;

  const compiledCaves = useMemo(
    () => (worldMap.caves ?? []).map((c) => compileCustomCave(c)),
    [worldMap.caves]
  );

  const placeableObjects = useMemo(() => {
    return OBJECT_DATABASE.filter((o) => o.category === objCat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [objCat, catalogVersion]);

  const livingCatalogObjects = useMemo(() => {
    const allLiving = OBJECT_DATABASE.filter(
      (o) => o.category === 'character' || o.category === 'fauna',
    );
    if (livingFilter === 'all' || livingFilter === 'custom') return allLiving;
    return allLiving.filter((o) => o.category === livingFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [livingFilter, catalogVersion]);

  const scatterOptions = useMemo(() => {
    return OBJECT_DATABASE.filter(
      (o) => o.category === 'flora' || o.category === 'rock' || o.category === 'item',
    ).map((o) => ({
      id: o.id,
      labelId: o.nameId,
      labelEn: o.nameEn,
      color: o.category === 'flora' ? '#4ade80' : o.category === 'rock' ? '#f59e0b' : '#38bdf8',
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogVersion]);

  // Keep active stamp selections synchronized with current project database
  useEffect(() => {
    if (placeableObjects.length === 0) {
      if (stampObjectId !== '') setStampObjectId('');
    } else if (!placeableObjects.some((o) => o.id === stampObjectId)) {
      setStampObjectId(placeableObjects[0].id);
    }
  }, [placeableObjects, stampObjectId]);

  useEffect(() => {
    if (livingCatalogObjects.length === 0) {
      if (stampActorObjectId !== '') setStampActorObjectId('');
    } else if (!livingCatalogObjects.some((o) => o.id === stampActorObjectId)) {
      setStampActorObjectId(livingCatalogObjects[0].id);
    }
  }, [livingCatalogObjects, stampActorObjectId]);

  useEffect(() => {
    const validIds = new Set(scatterOptions.map((o) => o.id));
    setScatterPool((prev) => {
      const filtered = prev.filter((id) => validIds.has(id));
      if (filtered.length > 0) return filtered.length === prev.length ? prev : filtered;
      return scatterOptions.slice(0, 4).map((o) => o.id);
    });
  }, [scatterOptions]);

  const selectedObject = useMemo(
    () =>
      selection?.kind === 'object'
        ? (worldMap.placedObjects ?? []).find((o) => o.id === selection.id) ?? null
        : null,
    [selection, worldMap.placedObjects]
  );

  const selectedActor = useMemo(
    () =>
      selection?.kind === 'actor'
        ? (worldMap.livingActors ?? []).find((a) => a.id === selection.id) ?? null
        : null,
    [selection, worldMap.livingActors]
  );

  const selectedCave = useMemo(
    () =>
      selection?.kind === 'cave'
        ? (worldMap.caves ?? []).find((c) => c.id === selection.id) ?? null
        : null,
    [selection, worldMap.caves]
  );

  const selectedRoad = useMemo(
    () =>
      selection?.kind === 'road'
        ? worldMap.roads.find((r) => r.id === selection.id) ?? null
        : null,
    [selection, worldMap.roads]
  );

  const buildLandmarksPayload = useCallback(() => {
    const sp = worldMapRef.current.spawnPoint ?? { x: 0, z: 0 };
    const list: { name: string; x: number; z: number; radius?: number; kind?: string }[] = [
      {
        name: 'Titik Spawn Awal',
        x: Math.round(sp.x),
        z: Math.round(sp.z),
        radius: 10,
        kind: 'spawn',
      },
    ];
    (worldMapRef.current.caves ?? []).forEach((c) => {
      list.push({
        name: c.name,
        x: c.originX,
        z: c.originZ,
        radius: Math.round(c.gridSize * 0.5),
        kind: 'custom_cave',
      });
    });
    (worldMapRef.current.placedObjects ?? []).slice(0, 20).forEach((po) => {
      const meta = OBJECT_DATABASE.find((m) => m.id === po.objectId);
      list.push({
        name: meta ? meta.nameId : po.objectId,
        x: po.x,
        z: po.z,
        radius: 3,
        kind: 'placed_object',
      });
    });
    return list;
  }, []);

  const compileActorRoleWithAi = useCallback(
    async (actor: PlacedLivingActor, overridePrompt?: string) => {
      const prompt = (overridePrompt ?? actor.rolePrompt).trim();
      if (!prompt) {
        const msg = isId
          ? 'Ketik perintah role terlebih dahulu (contoh: "tugas menjaga koloni A").'
          : 'Enter a role prompt first (e.g. "guard Colony A").';
        setAiErrorText(msg);
        onNotify(msg);
        return;
      }

      const meta = OBJECT_DATABASE.find((m) => m.id === actor.objectId);
      const rigKind = meta?.rigKind ?? inferRigKind(meta?.category ?? 'character', actor.objectId);

      setAiLoadingActorId(actor.id);
      setAiErrorText(null);
      try {
        const resp = await fetch('/api/gemini/generate-actor-role', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: actor.name,
            objectId: actor.objectId,
            objectLabel: meta ? `${meta.nameId} (${meta.nameEn})` : actor.objectId,
            rigKind,
            rolePrompt: prompt,
            anchorX: actor.x,
            anchorZ: actor.z,
            landmarks: buildLandmarksPayload(),
            ai: loadAiSettings(),
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          plan?: LivingActorBehaviorPlan;
          error?: string;
        };
        if (!resp.ok || !data.plan) {
          throw new Error(
            data.error ||
              (isId ? `Gagal menyusun role AI (HTTP ${resp.status}).` : `AI role compile failed (HTTP ${resp.status}).`)
          );
        }

        const compiledPlan = data.plan;
        onChangeWorldMap((prev) => ({
          ...prev,
          livingActors: (prev.livingActors ?? []).map((a) =>
            a.id === actor.id
              ? {
                  ...a,
                  rolePrompt: prompt,
                  plan: compiledPlan,
                  aiGenerated: true,
                }
              : a
          ),
        }));
        soundFX.playCraft();
        onNotify(
          isId
            ? `AI menyusun role "${actor.name}": ${compiledPlan.summaryId}`
            : `AI compiled "${actor.name}": ${compiledPlan.summaryEn}`
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : isId
            ? 'Gagal menghubungi AI Role Compiler.'
            : 'Failed to reach AI Role Compiler.';
        setAiErrorText(msg);
        onNotify(msg);
      } finally {
        setAiLoadingActorId((cur) => (cur === actor.id ? null : cur));
      }
    },
    [buildLandmarksPayload, isId, onChangeWorldMap, onNotify]
  );

  const syncCenterHud = useCallback(() => {
    const cx = Math.round(camRef.current.x);
    const cz = Math.round(camRef.current.z);
    const zm = Math.round(camRef.current.zoom * 10) / 10;
    setCamHud({ x: cx, z: cz, zoom: zm });
    onCenterChange({ x: camRef.current.x, z: camRef.current.z });
  }, [onCenterChange]);

  const jumpCamera = useCallback(
    (x: number, z: number, zoom?: number) => {
      camRef.current.x = x;
      camRef.current.z = z;
      if (zoom !== undefined) camRef.current.zoom = zoom;
      syncCenterHud();
      setRenderTick((t) => t + 1);
    },
    [syncCenterHud]
  );

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const cvs = canvasRef.current;
    if (!cvs) return { x: 0, z: 0 };
    const rect = cvs.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { x: cx, z: cz, zoom } = camRef.current;
    return {
      x: cx + (sx - rect.width * 0.5) / zoom,
      z: cz + (sy - rect.height * 0.5) / zoom,
    };
  }, []);

  // =========================================================================
  // MUTATION ACTIONS (HEIGHTMAP, ROAD, CAVE, OBJECT, SCATTER, DELETE)
  // =========================================================================
  const applyHeightBrushAt = useCallback(
    (wxCenter: number, wzCenter: number) => {
      const r = heightRadius;
      const rSq = r * r;
      const gx0 = Math.round(wxCenter);
      const gz0 = Math.round(wzCenter);
      const updates: { key: string; nextH: number | null }[] = [];

      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const distSq = dx * dx + dz * dz;
          if (distSq > rSq) continue;
          const wx = gx0 + dx;
          const wz = gz0 + dz;
          const key = `${wx},${wz}`;
          if (paintedStrokeSetRef.current.has(key)) continue;
          paintedStrokeSetRef.current.add(key);

          const dist = Math.sqrt(distSq);
          const w = r <= 1 ? 1 : Math.max(0, 1 - Math.pow(dist / (r + 0.5), 2));

          if (heightMode === 'reset') {
            updates.push({ key, nextH: null });
          } else if (heightMode === 'flatten') {
            const target = flattenSampleRef.current;
            const curTile = sampleWorldTile(wx, wz);
            const nextH =
              w >= 0.72 || r <= 1
                ? target
                : Math.round(curTile.height + (target - curTile.height) * w);
            updates.push({ key, nextH: Math.max(0, Math.min(255, nextH)) });
          } else if (heightMode === 'set') {
            const curTile = sampleWorldTile(wx, wz);
            const nextH =
              w >= 0.72 || r <= 1
                ? heightTarget
                : Math.round(curTile.height + (heightTarget - curTile.height) * w);
            updates.push({ key, nextH: Math.max(0, Math.min(255, nextH)) });
          } else {
            const curTile = sampleWorldTile(wx, wz);
            const sign = heightMode === 'raise' ? 1 : -1;
            const delta = Math.max(1, Math.round(heightStep * w)) * sign;
            const nextH = Math.max(0, Math.min(255, Math.round(curTile.height + delta)));
            updates.push({ key, nextH });
          }
        }
      }

      if (updates.length === 0) return;
      onChangeWorldMap((prev) => {
        const nextMap = { ...(prev.heightOverrides ?? {}) };
        for (const u of updates) {
          if (u.nextH === null) {
            delete nextMap[u.key];
          } else {
            nextMap[u.key] = u.nextH;
          }
        }
        return { ...prev, heightOverrides: nextMap };
      });
    },
    [heightMode, heightRadius, heightStep, heightTarget, onChangeWorldMap]
  );

  const applyScatterBrushAt = useCallback(
    (wxCenter: number, wzCenter: number, forceRadius?: number) => {
      const r = forceRadius ?? scatterRadius;
      const rSq = r * r;
      const gx0 = Math.round(wxCenter);
      const gz0 = Math.round(wzCenter);
      if (!scatterErase && scatterPool.length === 0) return;

      const patch: Record<string, string> = {};
      let changed = 0;

      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dz * dz > rSq) continue;
          const wx = gx0 + dx;
          const wz = gz0 + dz;
          const key = `${wx},${wz}`;
          if (!forceRadius && paintedStrokeSetRef.current.has(key)) continue;
          if (!forceRadius) paintedStrokeSetRef.current.add(key);

          if (scatterErase) {
            patch[key] = 'none';
            changed++;
            continue;
          }

          // Skip roads, colony plaza, caves, or non-walkable walls automatically
          const tile = sampleWorldTile(wx, wz);
          if (
            tile.roadInfo ||
            tile.material === 'colonyFloor' ||
            tile.material === 'colonyWall' ||
            tile.material === 'roadConcrete' ||
            tile.material === 'roadMineTrack' ||
            tile.biome === 'cave'
          ) {
            continue;
          }
          if (Math.random() < scatterDensity) {
            const pick = scatterPool[Math.floor(Math.random() * scatterPool.length)];
            patch[key] = pick;
            changed++;
          }
        }
      }

      if (changed === 0) return;
      onChangeWorldMap((prev) => ({
        ...prev,
        scatterProps: { ...(prev.scatterProps ?? {}), ...patch },
      }));
    },
    [scatterDensity, scatterErase, scatterPool, scatterRadius, onChangeWorldMap]
  );

  const handleRandomFillViewport = useCallback(
    (eraseMode: boolean) => {
      const cvs = canvasRef.current;
      if (!cvs) return;
      const rect = cvs.getBoundingClientRect();
      const { x: cx, z: cz, zoom } = camRef.current;
      const halfW = Math.min(48, Math.ceil((rect.width * 0.5) / zoom));
      const halfH = Math.min(36, Math.ceil((rect.height * 0.5) / zoom));
      if (!eraseMode && scatterPool.length === 0) {
        onNotify(isId ? 'Pilih minimal 1 jenis batu/vegetasi dulu.' : 'Select at least 1 prop type.');
        return;
      }

      const patch: Record<string, string> = {};
      let count = 0;
      const minX = Math.floor(cx - halfW);
      const maxX = Math.ceil(cx + halfW);
      const minZ = Math.floor(cz - halfH);
      const maxZ = Math.ceil(cz + halfH);

      for (let wz = minZ; wz <= maxZ; wz++) {
        for (let wx = minX; wx <= maxX; wx++) {
          const key = `${wx},${wz}`;
          if (eraseMode) {
            patch[key] = 'none';
            count++;
            continue;
          }
          const tile = sampleWorldTile(wx, wz);
          if (
            tile.roadInfo ||
            tile.material === 'colonyFloor' ||
            tile.material === 'colonyWall' ||
            tile.material === 'roadConcrete' ||
            tile.material === 'roadMineTrack' ||
            tile.biome === 'cave'
          ) {
            continue;
          }
          if (Math.random() < scatterDensity * 0.55) {
            patch[key] = scatterPool[Math.floor(Math.random() * scatterPool.length)];
            count++;
          }
        }
      }

      onChangeWorldMap((prev) => ({
        ...prev,
        scatterProps: { ...(prev.scatterProps ?? {}), ...patch },
      }));
      soundFX.playCraft();
      onNotify(
        eraseMode
          ? isId
            ? `Membersihkan prop pada area layar.`
            : `Cleared props in visible viewport.`
          : isId
          ? `Random Fill menabur ${count} batu & vegetasi di area layar!`
          : `Randomly scattered ${count} rocks & flora in viewport!`
      );
    },
    [isId, onChangeWorldMap, onNotify, scatterDensity, scatterPool]
  );

  const commitDraftRoad = useCallback(() => {
    if (draftPoints.length < 2) return;
    const meta = ROAD_TYPE_META[roadType];
    const nextIdx = worldMapRef.current.roads.length + 1;
    // Bake spline Catmull-Rom → polyline padat: rasterizer jalan & utilitas
    // (arc-length spacing) mengikuti kurva yang sama dengan preview editor.
    const baked = catmullRomSample(draftPoints, 1.2);
    const finalPoints = baked.length >= 2 ? baked : draftPoints.map((p) => ({ x: p.x, z: p.z }));
    const newRoad: RoadPath = {
      id: `road_${Date.now().toString(36)}`,
      name: isId ? `${meta.labelId} #${nextIdx}` : `${meta.labelEn} #${nextIdx}`,
      roadType,
      points: finalPoints,
      // Titik kontrol asli — inilah yang diedit/drag; points hanya flatten-nya.
      splineControls: draftPoints.map((p) => ({ x: p.x, z: p.z })),
      ...roadParams,
    };
    onChangeWorldMap((prev) => ({ ...prev, roads: [...prev.roads, newRoad] }));
    setDraftPoints([]);
    setSelection({ kind: 'road', id: newRoad.id });
    soundFX.playCraft();
    onNotify(
      isId
        ? `Jalan "${newRoad.name}" + utilitas otomatis dibuat!`
        : `Created road "${newRoad.name}" with utilities!`
    );
  }, [draftPoints, isId, onChangeWorldMap, onNotify, roadParams, roadType]);

  const commitDraftRiver = useCallback(() => {
    if (waterDraftPoints.length < 2) return;
    const count = (worldMapRef.current.waterBodies ?? []).length + 1;
    // Bake spline Catmull-Rom → polyline padat: rasterizer & SDF 3D mengalir
    // mengikuti kurva yang sama dengan preview editor.
    const baked = catmullRomSample(waterDraftPoints, 1);
    const finalPoints = baked.length >= 2 ? baked : waterDraftPoints.map((p) => ({ x: p.x, z: p.z }));
    const newRiver: WaterBody = {
      id: `wb_river_${Date.now().toString(36)}`,
      name: isId ? `Sungai #${count}` : `River #${count}`,
      kind: 'river',
      width: waterRiverWidth,
      flowSpeed: waterFlowSpeed,
      surfaceStep: Math.round(worldMapRef.current.seaLevel ?? 54),
      points: finalPoints,
      // Titik kontrol asli — inilah yang diedit/drag; points hanya flatten-nya.
      splineControls: waterDraftPoints.map((p) => ({ x: p.x, z: p.z })),
    };
    onChangeWorldMap((prev) => ({
      ...prev,
      waterBodies: [...(prev.waterBodies ?? []), newRiver],
    }));
    setWaterDraftPoints([]);
    soundFX.playCraft();
    onNotify(
      isId
        ? `Sungai mengalir "${newRiver.name}" ditambahkan ke peta!`
        : `Flowing river "${newRiver.name}" added to map!`
    );
  }, [isId, onChangeWorldMap, onNotify, waterDraftPoints, waterFlowSpeed, waterRiverWidth]);

  const handleDeleteSelection = useCallback(() => {
    if (!selection) return;
    if (selection.kind === 'object') {
      onChangeWorldMap((prev) => ({
        ...prev,
        placedObjects: (prev.placedObjects ?? []).filter((o) => o.id !== selection.id),
      }));
      onNotify(isId ? 'Objek dihapus dari peta.' : 'Object deleted from map.');
    } else if (selection.kind === 'actor') {
      onChangeWorldMap((prev) => ({
        ...prev,
        livingActors: (prev.livingActors ?? []).filter((a) => a.id !== selection.id),
      }));
      onNotify(isId ? 'Objek hidup dihapus dari peta.' : 'Living actor removed from map.');
    } else if (selection.kind === 'cave') {
      onChangeWorldMap((prev) => ({
        ...prev,
        caves: (prev.caves ?? []).filter((c) => c.id !== selection.id),
      }));
      onNotify(isId ? 'Gua kustom dihapus dari peta.' : 'Custom cave removed.');
    } else if (selection.kind === 'road') {
      onChangeWorldMap((prev) => ({
        ...prev,
        roads: prev.roads.filter((r) => r.id !== selection.id),
      }));
      onNotify(isId ? 'Jalan dihapus dari peta.' : 'Road deleted.');
    }
    setSelection(null);
    soundFX.playClick();
  }, [isId, onChangeWorldMap, onNotify, selection]);

  const handleRotateSelectedOrStamp = useCallback(() => {
    if (tool === 'object') {
      setStampRotIdx((r) => (r + 1) % 4);
      soundFX.playClick();
      return;
    }
    if (selection?.kind === 'object') {
      onChangeWorldMap((prev) => ({
        ...prev,
        placedObjects: (prev.placedObjects ?? []).map((o) =>
          o.id === selection.id ? { ...o, rotY: (o.rotY + Math.PI / 2) % (Math.PI * 2) } : o
        ),
      }));
      soundFX.playClick();
    } else if (selection?.kind === 'actor') {
      onChangeWorldMap((prev) => ({
        ...prev,
        livingActors: (prev.livingActors ?? []).map((a) =>
          a.id === selection.id ? { ...a, rotY: (a.rotY + Math.PI / 2) % (Math.PI * 2) } : a
        ),
      }));
      soundFX.playClick();
    }
  }, [onChangeWorldMap, selection, tool]);

  const handleConfirmCavePainter = useCallback(
    (draft: CavePainterDraft) => {
      setCavePainterOpen(false);
      if (draft.editingId) {
        onChangeWorldMap((prev) => ({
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
        onNotify(isId ? `Gua "${draft.name}" diperbarui!` : `Updated cave "${draft.name}"!`);
      } else {
        setEditingCave(null);
        setPendingCaveDraft(draft);
        setTool('cave');
        onNotify(
          isId
            ? `Klik di peta 2D untuk menempelkan gua "${draft.name}".`
            : `Click on the 2D map to stamp cave "${draft.name}".`
        );
      }
    },
    [isId, onChangeWorldMap, onNotify]
  );

  // =========================================================================
  // KEYBOARD SHORTCUTS (WASD PAN, TOOL HOTKEYS, ROTATE R, DELETE, ENTER, ESC)
  // =========================================================================
  useEffect(() => {
    const keys: Record<string, boolean> = {};
    let rafId = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || cavePainterOpen) return;

      if (e.code === 'Space') {
        spaceHeldRef.current = true;
        e.preventDefault();
        return;
      }

      keys[e.code] = true;

      if (e.code === 'KeyV') setTool('select');
      else if (e.code === 'KeyH') setTool('height');
      else if (e.code === 'KeyL') setTool('road');
      else if (e.code === 'KeyU') setTool('water');
      else if (e.code === 'KeyC') setTool('cave');
      else if (e.code === 'KeyO') setTool('object');
      else if (e.code === 'KeyN') setTool('actor');
      else if (e.code === 'KeyF') setTool('scatter');
      else if (e.code === 'KeyR') handleRotateSelectedOrStamp();
      else if (e.code === 'Delete' || e.code === 'Backspace') handleDeleteSelection();
      else if (e.code === 'Enter' && tool === 'road') commitDraftRoad();
      else if (e.code === 'Enter' && tool === 'water') commitDraftRiver();
      else if (e.code === 'Escape') {
        if (pendingCaveDraft) setPendingCaveDraft(null);
        else if (draftPoints.length > 0) setDraftPoints([]);
        else if (waterDraftPoints.length > 0) setWaterDraftPoints([]);
        else setSelection(null);
      } else if (e.code === 'KeyB') {
        onTestIn3D({ x: camRef.current.x, z: camRef.current.z });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceHeldRef.current = false;
      keys[e.code] = false;
    };

    const panLoop = () => {
      let dx = 0;
      let dz = 0;
      if (keys['KeyW'] || keys['ArrowUp']) dz -= 1;
      if (keys['KeyS'] || keys['ArrowDown']) dz += 1;
      if (keys['KeyA'] || keys['ArrowLeft']) dx -= 1;
      if (keys['KeyD'] || keys['ArrowRight']) dx += 1;
      if (dx !== 0 || dz !== 0) {
        const speed = 10 / Math.max(4, camRef.current.zoom);
        camRef.current.x += dx * speed;
        camRef.current.z += dz * speed;
        syncCenterHud();
        setRenderTick((t) => t + 1);
      }
      rafId = requestAnimationFrame(panLoop);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    rafId = requestAnimationFrame(panLoop);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      cancelAnimationFrame(rafId);
    };
  }, [
    cavePainterOpen,
    commitDraftRiver,
    commitDraftRoad,
    draftPoints.length,
    handleDeleteSelection,
    handleRotateSelectedOrStamp,
    onTestIn3D,
    pendingCaveDraft,
    syncCenterHud,
    tool,
    waterDraftPoints.length,
  ]);

  // =========================================================================
  // 2D CANVAS RENDERER (ADAPTIVE TOPOGRAPHIC RASTER + VECTOR OVERLAYS)
  // =========================================================================
  const drawCanvas = useCallback(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    const w = cvs.width;
    const h = cvs.height;
    if (w < 4 || h < 4) return;

    // Ensure openWorld spatial indices match current WorldMapData live
    setActiveWorldMap(worldMap);
    setActiveMapEdits(worldMap);
    setActiveCaveId(null);

    const { x: cx, z: cz, zoom } = camRef.current;
    const halfW = w * 0.5;
    const halfH = h * 0.5;
    const toScreenX = (wx: number) => halfW + (wx - cx) * zoom;
    const toScreenY = (wz: number) => halfH + (wz - cz) * zoom;

    ctx.fillStyle = '#090b0f';
    ctx.fillRect(0, 0, w, h);

    // 1. Shaded Topographic Terrain Raster
    const stride = zoom < 4.8 ? 2 : 1;
    const minWx = Math.floor(cx - halfW / zoom) - stride;
    const maxWx = Math.ceil(cx + halfW / zoom) + stride;
    const minWz = Math.floor(cz - halfH / zoom) - stride;
    const maxWz = Math.ceil(cz + halfH / zoom) + stride;
    const cellPx = zoom * stride;
    const overrides = worldMap.heightOverrides ?? {};
    const activeEco = getPlanetEcosystem(worldMap.ecosystem);

    // Scan cepat area tampak → rentang elevasi aktual untuk peregangan kontras.
    let visMinH = Infinity;
    let visMaxH = -Infinity;
    for (let sz = minWz; sz <= maxWz; sz += 8) {
      for (let sx = minWx; sx <= maxWx; sx += 8) {
        const sTile = sampleWorldTile(sx, sz);
        if (sTile.waterInfo) continue;
        if (
          sTile.material === 'colonyFloor' ||
          sTile.material === 'colonyWall' ||
          sTile.material === 'roadConcrete' ||
          sTile.material === 'roadMineTrack' ||
          sTile.material === 'caveStone'
        ) {
          continue;
        }
        if (sTile.height < visMinH) visMinH = sTile.height;
        if (sTile.height > visMaxH) visMaxH = sTile.height;
      }
    }
    if (!isFinite(visMinH) || !isFinite(visMaxH)) {
      visMinH = 0;
      visMaxH = 255;
    }

    for (let wz = minWz; wz <= maxWz; wz += stride) {
      const sy = Math.floor(toScreenY(wz - 0.5));
      const sh = Math.ceil(cellPx) + 1;
      for (let wx = minWx; wx <= maxWx; wx += stride) {
        const sx = Math.floor(toScreenX(wx - 0.5));
        const sw = Math.ceil(cellPx) + 1;

        const tile = sampleWorldTile(wx, wz);

        // Distinct planet-aware palette with water & elevation shading
        if (tile.waterInfo && !tile.waterInfo.isShoreBank) {
          ctx.fillStyle =
            tile.waterInfo.depthSteps > 35
              ? activeEco.map2d.waterDeep
              : activeEco.map2d.waterShallow;
        } else if (tile.material === 'colonyFloor') {
          ctx.fillStyle = '#9aa5b6';
        } else if (tile.material === 'colonyWall') {
          ctx.fillStyle = '#dbe4f0';
        } else if (tile.material === 'roadConcrete') {
          ctx.fillStyle = tile.roadInfo?.isEdge ? '#64748b' : '#cbd5e1';
        } else if (tile.material === 'roadMineTrack') {
          ctx.fillStyle = '#7c3aed';
        } else if (tile.material === 'caveStone') {
          ctx.fillStyle = '#312358';
        } else if (tile.material === 'rock') {
          ctx.fillStyle = colorForRockAdaptive(activeEco, tile.height, visMinH, visMaxH);
        } else {
          // SEMUA daratan (sand, sandPath, shore, dst.) mengikuti gradasi elevasi
          // dengan peregangan adaptif — kontras selalu terlihat.
          ctx.fillStyle = colorForHeightAdaptive(activeEco, tile.height, visMinH, visMaxH);
        }

        ctx.fillRect(sx, sy, sw, sh);

        // Subtle cyan tint on user-painted heightmap override tiles when Height tool is active
        if (tool === 'height' && overrides[`${wx},${wz}`] !== undefined) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
          ctx.fillRect(sx, sy, sw, sh);
        }

        // Draw micro-props (project vegetation, rocks, props)
        if (tile.propId !== 'none' && zoom >= 4) {
          const rDot = Math.max(1.5, zoom * 0.24);
          const propMeta = OBJECT_DATABASE.find((o) => o.id === tile.propId);
          if (propMeta?.category === 'flora') {
            ctx.fillStyle = '#4ade80';
          } else if (propMeta?.category === 'item') {
            ctx.fillStyle = '#38bdf8';
          } else {
            ctx.fillStyle = '#f59e0b';
          }
          ctx.beginPath();
          ctx.arc(toScreenX(wx), toScreenY(wz), rDot, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 2. Crisp Coordinate Grid Lines (when zoomed in)
    if (showGrid && zoom >= 8) {
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = minWx; gx <= maxWx; gx++) {
        const sx = Math.round(toScreenX(gx - 0.5)) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
      }
      for (let gz = minWz; gz <= maxWz; gz++) {
        const sy = Math.round(toScreenY(gz - 0.5)) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(w, sy);
      }
      ctx.stroke();
    }

    // Major 16-tile chunk grid lines
    if (showGrid) {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.14)';
      ctx.lineWidth = 1;
      const cMinX = Math.floor(minWx / 16) * 16;
      const cMinZ = Math.floor(minWz / 16) * 16;
      ctx.beginPath();
      for (let gx = cMinX; gx <= maxWx; gx += 16) {
        const sx = Math.round(toScreenX(gx - 0.5)) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
      }
      for (let gz = cMinZ; gz <= maxWz; gz += 16) {
        const sy = Math.round(toScreenY(gz - 0.5)) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(w, sy);
      }
      ctx.stroke();
    }

    // 3. Custom Painted Caves (grayscale blueprint pixels + pillars + yellow portals!)
    compiledCaves.forEach((cc) => {
      const isSel = selection?.kind === 'cave' && selection.id === cc.placement.id;
      const gs = cc.placement.gridSize;
      const half = cc.half;
      const ox = cc.placement.originX;
      const oz = cc.placement.originZ;

      if (peekCaves) {
        for (let lz = 0; lz < gs; lz++) {
          for (let lx = 0; lx < gs; lx++) {
            const idx = lz * gs + lx;
            const kind = cc.cellKind[idx];
            if (kind === 0) continue;
            const wx = ox + (lx - half);
            const wz = oz + (lz - half);
            const sx = toScreenX(wx - 0.5);
            const sy = toScreenY(wz - 0.5);
            if (kind === 2) {
              // Unpainted interior rock pillar ("tiang")
              ctx.fillStyle = '#ea580c';
            } else {
              const g = cc.placement.cells[idx] ?? 80;
              const shade = Math.round(28 + (g / 255) * 65);
              ctx.fillStyle = `rgba(${shade}, ${Math.round(shade * 0.72)}, ${Math.min(255, shade + 75)}, 0.88)`;
            }
            ctx.fillRect(sx, sy, zoom + 0.5, zoom + 0.5);
          }
        }
      }

      // Bounding outline
      const bx = toScreenX(ox - half - 0.5);
      const by = toScreenY(oz - half - 0.5);
      const bSize = gs * zoom;
      ctx.strokeStyle = isSel ? '#fbbf24' : '#a78bfa';
      ctx.lineWidth = isSel ? 2.5 : 1.5;
      ctx.setLineDash(isSel ? [] : [4, 3]);
      ctx.strokeRect(bx, by, bSize, bSize);
      ctx.setLineDash([]);

      // Yellow Enter/Exit Portals
      cc.worldPortals.forEach((wp) => {
        const px = toScreenX(wp.wx);
        const py = toScreenY(wp.wz);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(px, py, Math.max(4.5, zoom * 0.45), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });

      ctx.fillStyle = isSel ? '#fde047' : '#ddd6fe';
      ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(cc.placement.name, toScreenX(ox), by - 5);
    });

    const triggerImageRedraw = () => setRenderTick((t) => t + 1);

    // 5. Road Splines + Editable Vertex Handles
    worldMap.roads.forEach((road) => {
      if (road.points.length < 2) return;
      const isSel = selection?.kind === 'road' && selection.id === road.id;
      ctx.save();
      // Spline dari TITIK KONTROL asli (fallback: points legacy)
      const ctrl = road.splineControls && road.splineControls.length >= 2 ? road.splineControls : road.points;
      const spline = catmullRomSample(ctrl, 1.5);
      // Band lebar jalan sebenarnya (transparan) — footprint jalan di peta
      ctx.strokeStyle = isSel
        ? 'rgba(251, 191, 36, 0.22)'
        : `${ROAD_TYPE_META[road.roadType].minimapColor}2b`;
      ctx.lineWidth = Math.max(3, road.width * zoom * 0.8);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      spline.forEach((pt, idx) => {
        const sx = toScreenX(pt.x);
        const sy = toScreenY(pt.z);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      // Garis tengah
      ctx.strokeStyle = isSel ? '#fbbf24' : ROAD_TYPE_META[road.roadType].minimapColor;
      ctx.lineWidth = isSel ? 2.2 : 1.8;
      ctx.beginPath();
      spline.forEach((pt, idx) => {
        const sx = toScreenX(pt.x);
        const sy = toScreenY(pt.z);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();

      // Vertex handles pada TITIK KONTROL (bukan hasil flatten) — inilah yang
      // diedit; legacy tanpa kontrol: decimate titik dense.
      if (isSel || tool === 'road') {
        const handles = road.splineControls && road.splineControls.length >= 2 ? road.splineControls : road.points;
        const showBadges = tool === 'select' && isSel && !!road.splineControls && road.splineControls.length > 2;
        const handleStep = handles.length > 40 ? Math.ceil(handles.length / 24) : 1;
        handles.forEach((pt, idx) => {
          if (idx % handleStep !== 0 && idx !== handles.length - 1) return;
          const sx = toScreenX(pt.x);
          const sy = toScreenY(pt.z);
          ctx.fillStyle = isSel ? '#fbbf24' : '#e2e8f0';
          ctx.beginPath();
          ctx.arc(sx, sy, isSel ? 5.5 : 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          // Badge ✕ merah kecil — klik untuk hapus titik kontrol
          if (showBadges && road.splineControls) {
            const bx = sx + 11;
            const by = sy - 11;
            ctx.fillStyle = '#ef4444';
            ctx.beginPath();
            ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(bx - 2, by - 2);
            ctx.lineTo(bx + 2, by + 2);
            ctx.moveTo(bx + 2, by - 2);
            ctx.lineTo(bx - 2, by + 2);
            ctx.stroke();
          }
        });
      }
      ctx.restore();
    });

    // 7. Draft Road Spline (when actively drawing in Road tool)
    if (tool === 'road' && draftPoints.length > 0) {
      ctx.save();
      // Ujung rubber-band + SNAP ke endpoint jalan lain / titik awal draft
      const hover = hoverWorldRef.current;
      let endPt: { x: number; z: number } | null = hover ? { x: Math.round(hover.x), z: Math.round(hover.z) } : null;
      let snapPt: { x: number; z: number } | null = null;
      if (hover) {
        snapPt = findRoadSnapIn(hover.x, hover.z, worldMap.roads, draftPoints.length >= 3 ? draftPoints[0] : null);
        if (snapPt) endPt = snapPt;
      }
      // SPLINE preview: kurva final yang persis akan di-commit
      const previewPts = endPt ? [...draftPoints, endPt] : draftPoints;
      const spline = catmullRomSample(previewPts, 1);
      // 1) Band lebar jalan sebenarnya — pratinjau footprint penuh
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.28)';
      ctx.lineWidth = Math.max(4, roadParams.width * zoom * 0.8);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      spline.forEach((pt, idx) => {
        const sx = toScreenX(pt.x);
        const sy = toScreenY(pt.z);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      // 2) Garis tengah putus-putus
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      spline.forEach((pt, idx) => {
        const sx = toScreenX(pt.x);
        const sy = toScreenY(pt.z);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      // 3) Ring highlight target snap
      if (snapPt) {
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(toScreenX(snapPt.x), toScreenY(snapPt.z), 9 + Math.sin(Date.now() * 0.008) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      // 4) Titik kontrol draft
      draftPoints.forEach((pt, idx) => {
        const sx = toScreenX(pt.x);
        const sy = toScreenY(pt.z);
        ctx.fillStyle = idx === 0 ? '#10b981' : '#f59e0b';
        ctx.beginPath();
        ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });
      if (endPt) {
        ctx.fillStyle = snapPt ? '#10b981' : 'rgba(251, 191, 36, 0.7)';
        ctx.beginPath();
        ctx.arc(toScreenX(endPt.x), toScreenY(endPt.z), snapPt ? 5 : 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 7B. Water Bodies Overlay (River flow arrows, labels & draft river preview)
    (worldMap.waterBodies ?? []).forEach((wb) => {
      if (wb.kind === 'river' && wb.points && wb.points.length >= 2) {
        ctx.save();
        // Spline dari TITIK KONTROL asli (fallback: points legacy)
        const ctrl = wb.splineControls && wb.splineControls.length >= 2 ? wb.splineControls : wb.points;
        const spline = catmullRomSample(ctrl, 1.5);
        // Band lebar channel sebenarnya (transparan) — footprint air di peta
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
        ctx.lineWidth = Math.max(2, (wb.width ?? 4) * zoom * 0.8);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        spline.forEach((pt, idx) => {
          const sx = toScreenX(pt.x);
          const sy = toScreenY(pt.z);
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.stroke();
        // Garis tengah putus-putus (di atas titik kontrol)
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctrl.forEach((pt, idx) => {
          const sx = toScreenX(pt.x);
          const sy = toScreenY(pt.z);
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.stroke();
        ctx.setLineDash([]);
        // Downstream flow chevrons along the spline
        const chevStep = Math.max(2, Math.floor(spline.length / Math.max(2, ctrl.length * 2)));
        for (let i = 1; i < spline.length - 1; i += chevStep) {
          const a = spline[i - 1];
          const b = spline[i + 1];
          const mx = toScreenX((a.x + b.x) * 0.5);
          const my = toScreenY((a.z + b.z) * 0.5);
          const ang = Math.atan2(b.z - a.z, b.x - a.x);
          ctx.save();
          ctx.translate(mx, my);
          ctx.rotate(ang);
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(-4, -3.5);
          ctx.lineTo(3, 0);
          ctx.lineTo(-4, 3.5);
          ctx.stroke();
          ctx.restore();
        }
        // Handle titik kontrol + badge ✕ (mode Select — drag/curi titik)
        if (tool === 'select') {
          ctrl.forEach((pt, idx) => {
            const sx = toScreenX(pt.x);
            const sy = toScreenY(pt.z);
            ctx.fillStyle = idx === 0 ? '#22d3ee' : '#38bdf8';
            ctx.beginPath();
            ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 1.2;
            ctx.stroke();
            if (wb.splineControls && wb.splineControls.length > 2) {
              const bx = sx + 11;
              const by = sy - 11;
              ctx.fillStyle = '#ef4444';
              ctx.beginPath();
              ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(bx - 2, by - 2);
              ctx.lineTo(bx + 2, by + 2);
              ctx.moveTo(bx + 2, by - 2);
              ctx.lineTo(bx - 2, by + 2);
              ctx.stroke();
            }
          });
        }
        ctx.restore();
      } else if ((wb.kind === 'lake' || wb.kind === 'pond') && wb.x !== undefined && wb.z !== undefined) {
        ctx.save();
        ctx.fillStyle = '#e0f2fe';
        ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(wb.name, toScreenX(wb.x), toScreenY(wb.z));
        ctx.restore();
      }
    });

    if (tool === 'water' && waterKind === 'river' && waterDraftPoints.length > 0) {
      ctx.save();
      // Titik ujung rubber-band + SNAP ke endpoint sungai/pusat danau terdekat
      const hover = hoverWorldRef.current;
      let endPt: { x: number; z: number } | null = hover ? { x: Math.round(hover.x), z: Math.round(hover.z) } : null;
      let snapPt: { x: number; z: number } | null = null;
      if (hover) {
        snapPt = findWaterSnapIn(hover.x, hover.z, worldMap.waterBodies, waterDraftPoints.length >= 3 ? waterDraftPoints[0] : null);
        if (snapPt) endPt = snapPt;
      }
      // SPLINE preview: kurva final yang persis akan di-commit
      const previewPts = endPt ? [...waterDraftPoints, endPt] : waterDraftPoints;
      const spline = catmullRomSample(previewPts, 1);
      // 1) Band channel lebar sebenarnya — pratinjau footprint air penuh
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.30)';
      ctx.lineWidth = Math.max(4, waterRiverWidth * zoom * 0.8);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      spline.forEach((pt, idx) => {
        const sx = toScreenX(pt.x);
        const sy = toScreenY(pt.z);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      // 2) Garis tengah putus-putus
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      spline.forEach((pt, idx) => {
        const sx = toScreenX(pt.x);
        const sy = toScreenY(pt.z);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      // 3) Chevron arah aliran sepanjang spline
      const chevStep = Math.max(2, Math.floor(spline.length / Math.max(2, waterDraftPoints.length * 2)));
      for (let i = 1; i < spline.length - 1; i += chevStep) {
        const a = spline[i - 1];
        const b = spline[i + 1];
        const mx = toScreenX((a.x + b.x) * 0.5);
        const my = toScreenY((a.z + b.z) * 0.5);
        const ang = Math.atan2(b.z - a.z, b.x - a.x);
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(ang);
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-4, -3.5);
        ctx.lineTo(3, 0);
        ctx.lineTo(-4, 3.5);
        ctx.stroke();
        ctx.restore();
      }
      // 4) Ring highlight target snap
      if (snapPt) {
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(toScreenX(snapPt.x), toScreenY(snapPt.z), 9 + Math.sin(Date.now() * 0.008) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      // 5) Titik kontrol draft
      waterDraftPoints.forEach((pt, idx) => {
        ctx.fillStyle = idx === 0 ? '#22d3ee' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(toScreenX(pt.x), toScreenY(pt.z), 5, 0, Math.PI * 2);
        ctx.fill();
      });
      if (endPt) {
        ctx.fillStyle = snapPt ? '#22d3ee' : 'rgba(56, 189, 248, 0.65)';
        ctx.beginPath();
        ctx.arc(toScreenX(endPt.x), toScreenY(endPt.z), snapPt ? 5 : 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 8. User-Placed 3D World Objects (with crisp 3D-baked 2D icons!)
    (worldMap.placedObjects ?? []).forEach((obj) => {
      const isSel = selection?.kind === 'object' && selection.id === obj.id;
      const fp = getObjectFootprint(obj.objectId);
      const scale = Math.max(0.25, obj.scale ?? 1);
      // Kotak placement mengikuti bounding box asli aset (setengah lebar x
      // setengah kedalaman), diperbesar oleh scale objek.
      const hw = Math.max(4, fp.halfW * scale * zoom);
      const hd = Math.max(4, fp.halfD * scale * zoom);
      const sx = toScreenX(obj.x);
      const sy = toScreenY(obj.z);
      const col = getObjectColor(obj.objectId);

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-obj.rotY);
      ctx.fillStyle = isSel ? 'rgba(251, 191, 36, 0.36)' : `${col}38`;
      ctx.strokeStyle = isSel ? '#fbbf24' : col;
      ctx.lineWidth = isSel ? 2.5 : 1.5;
      ctx.fillRect(-hw, -hd, hw * 2, hd * 2);
      ctx.strokeRect(-hw, -hd, hw * 2, hd * 2);

      // Facing direction arrow (+Z in world = +Y on 2D map)
      ctx.strokeStyle = isSel ? '#fef08a' : '#f8fafc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, hd * 0.45);
      ctx.lineTo(0, hd * 0.96);
      ctx.stroke();
      ctx.restore();

      // Upright 3D-baked thumbnail icon right inside the placed object footprint
      const bakedImg = getBakedObjectImage(obj.objectId, triggerImageRedraw);
      if (bakedImg) {
        const pxRad = Math.max(hw, hd);
        const iconSize = Math.max(18, pxRad * 1.9);
        ctx.drawImage(bakedImg, sx - iconSize * 0.5, sy - iconSize * 0.5, iconSize, iconSize);
      }

      if (zoom >= 7 || isSel) {
        const meta = OBJECT_DATABASE.find((m) => m.id === obj.objectId);
        const label = meta ? (isId ? meta.nameId : meta.nameEn).slice(0, 18) : obj.objectId;
        ctx.fillStyle = isSel ? '#fde047' : '#f1f5f9';
        ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(label, sx, sy - hd - 6);
      }
    });

    // 8A. Scenario NPCs (from ACTIVE_SCENARIO) — violet diamond markers
    const scNpcs = ACTIVE_SCENARIO?.npcs ?? [];
    for (const n of scNpcs) {
      const nx = toScreenX(n.x);
      const ny = toScreenY(n.z);
      const s = Math.max(7, 4 + zoom * 0.6);
      ctx.save();
      ctx.fillStyle = '#c084fc';
      ctx.strokeStyle = '#f0abfc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(nx, ny - s);
      ctx.lineTo(nx + s, ny);
      ctx.lineTo(nx, ny + s);
      ctx.lineTo(nx - s, ny);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (zoom >= 6) {
        ctx.fillStyle = '#e9d5ff';
        ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(n.labelId || n.labelEn || n.id, nx, ny - s - 4);
      }
      ctx.restore();
    }

    // 8A2. Scenario Placements (from ACTIVE_SCENARIO) — amber rings with counts
    const scPlacements = ACTIVE_SCENARIO?.placements ?? [];
    for (const pl of scPlacements) {
      const sx = toScreenX(pl.x);
      const sy = toScreenY(pl.z);
      const radPx = Math.max(10, (pl.radius ?? 6) * zoom * 0.55);
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
      ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(sx, sy, radPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      if (zoom >= 3.5) {
        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${pl.objectId} ×${pl.count ?? 1}`, sx, sy - radPx - 4);
      }
      ctx.restore();
    }

    // 8B. Placed Living Actors (Characters / Robots / Fauna + AI Behavior Routes & Waypoints!)
    (worldMap.livingActors ?? []).forEach((actor) => {
      const isSel = selection?.kind === 'actor' && selection.id === actor.id;
      const modeMeta = LIVING_MODE_LABELS[actor.plan?.mode ?? 'patrol_pingpong'];
      const accent = isSel ? '#fde047' : modeMeta?.color ?? '#38bdf8';
      const ax = toScreenX(actor.x);
      const ay = toScreenY(actor.z);
      const wps = actor.plan?.waypoints ?? [];

      // Draw wander / aerial orbit zone circle
      if (actor.plan?.mode === 'wander_zone' || actor.plan?.mode === 'orbit_sky') {
        const centerWx = actor.plan.mode === 'orbit_sky' ? wps[0]?.x ?? actor.x : actor.x;
        const centerWz = actor.plan.mode === 'orbit_sky' ? wps[0]?.z ?? actor.z : actor.z;
        const radPx = Math.max(14, (actor.plan.wanderRadius || 6) * zoom);
        ctx.save();
        ctx.strokeStyle = isSel ? '#fde047' : `${accent}bb`;
        ctx.fillStyle = isSel ? 'rgba(253, 224, 71, 0.10)' : `${accent}16`;
        ctx.lineWidth = isSel ? 2 : 1.3;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(toScreenX(centerWx), toScreenY(centerWz), radPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Draw AI waypoint route lines
      if (wps.length >= 2) {
        ctx.save();
        ctx.strokeStyle = isSel ? '#fde047' : `${accent}cc`;
        ctx.lineWidth = isSel ? 2.4 : 1.6;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        wps.forEach((wp, idx) => {
          const wxPx = toScreenX(wp.x);
          const wyPx = toScreenY(wp.z);
          if (idx === 0) ctx.moveTo(wxPx, wyPx);
          else ctx.lineTo(wxPx, wyPx);
        });
        if (actor.plan?.mode === 'patrol_loop') {
          ctx.lineTo(toScreenX(wps[0].x), toScreenY(wps[0].z));
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Draw connector from spawn anchor to waypoint 0 if offset
      if (wps.length >= 1 && Math.hypot(wps[0].x - actor.x, wps[0].z - actor.z) > 1.2) {
        ctx.save();
        ctx.strokeStyle = `${accent}88`;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(toScreenX(wps[0].x), toScreenY(wps[0].z));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Draw draggable numbered waypoint nodes (always visible for selected actor, compact dots otherwise)
      if (isSel || tool === 'actor') {
        wps.forEach((wp, idx) => {
          const wxPx = toScreenX(wp.x);
          const wyPx = toScreenY(wp.z);
          const r = isSel ? 7.5 : 4.5;
          ctx.save();
          ctx.fillStyle = isSel ? '#f59e0b' : accent;
          ctx.strokeStyle = '#090B0F';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(wxPx, wyPx, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (isSel) {
            ctx.fillStyle = '#090B0F';
            ctx.font = 'bold 9px ui-monospace, SFMono-Regular, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(idx + 1), wxPx, wyPx + 0.5);
          }
          ctx.restore();
        });
      }

      // Living actor glowing circular badge + 3D-baked thumbnail!
      const badgeRad = Math.max(12, Math.min(24, zoom * 1.15));
      ctx.save();
      ctx.fillStyle = isSel ? 'rgba(251, 191, 36, 0.32)' : 'rgba(13, 18, 28, 0.86)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = isSel ? 3 : 2;
      ctx.beginPath();
      ctx.arc(ax, ay, badgeRad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Facing direction wedge on outer rim
      const dirAngle = -actor.rotY + Math.PI * 0.5;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(
        ax + Math.cos(dirAngle) * (badgeRad + 2),
        ay + Math.sin(dirAngle) * (badgeRad + 2),
        3.2,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();

      const actorImg = getBakedObjectImage(actor.objectId, triggerImageRedraw);
      if (actorImg) {
        const iconSize = badgeRad * 1.95;
        ctx.drawImage(actorImg, ax - iconSize * 0.5, ay - iconSize * 0.55, iconSize, iconSize);
      }

      // Nameplate pill beneath/above badge
      const isCompiling = aiLoadingActorId === actor.id;
      const tag = isCompiling ? `${actor.name} (AI...)` : actor.name;
      ctx.save();
      ctx.font = 'bold 10px ui-monospace, SFMono-Regular, monospace';
      const tw = ctx.measureText(tag).width + 10;
      ctx.fillStyle = 'rgba(9, 11, 15, 0.88)';
      ctx.fillRect(ax - tw * 0.5, ay - badgeRad - 17, tw, 14);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      ctx.strokeRect(ax - tw * 0.5, ay - badgeRad - 17, tw, 14);
      ctx.fillStyle = isSel ? '#fde047' : '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, ax, ay - badgeRad - 10);
      ctx.restore();
    });

    // 9. Hover Tool Ghost Preview (Height Brush, Scatter Brush, Object Stamp, Living Actor Stamp, Cave Stamp)
    if (hoverWorldRef.current) {
      const hx = Math.round(hoverWorldRef.current.x);
      const hz = Math.round(hoverWorldRef.current.z);
      const hsx = toScreenX(hx);
      const hsy = toScreenY(hz);

      if (tool === 'height') {
        ctx.strokeStyle = heightMode === 'reset' ? '#f87171' : '#38bdf8';
        ctx.fillStyle = heightMode === 'reset' ? 'rgba(248,113,113,0.14)' : 'rgba(56,189,248,0.14)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hsx, hsy, heightRadius * zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (heightRadius > 1) {
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(hsx, hsy, Math.max(0.5, heightRadius * 0.52) * zoom, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else if (tool === 'scatter') {
        ctx.strokeStyle = scatterErase ? '#ef4444' : '#4ade80';
        ctx.fillStyle = scatterErase ? 'rgba(239,68,68,0.14)' : 'rgba(74,222,128,0.14)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hsx, hsy, scatterRadius * zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (tool === 'object' && stampObjectId) {
        const rad = getObjectFootprintRadius(stampObjectId);
        const pxRad = Math.max(9, rad * zoom);
        const rotY = stampRotIdx * (Math.PI / 2);
        ctx.save();
        ctx.translate(hsx, hsy);
        ctx.rotate(-rotY);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.fillRect(-pxRad, -pxRad, pxRad * 2, pxRad * 2);
        ctx.strokeRect(-pxRad, -pxRad, pxRad * 2, pxRad * 2);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(0, pxRad * 0.45);
        ctx.lineTo(0, pxRad * 0.96);
        ctx.stroke();
        ctx.restore();

        const ghostImg = getBakedObjectImage(stampObjectId, triggerImageRedraw);
        if (ghostImg) {
          const iconSize = Math.max(20, pxRad * 1.9);
          ctx.save();
          ctx.globalAlpha = 0.78;
          ctx.drawImage(ghostImg, hsx - iconSize * 0.5, hsy - iconSize * 0.5, iconSize, iconSize);
          ctx.restore();
        }
      } else if (tool === 'actor' && stampActorObjectId) {
        const badgeRad = Math.max(13, Math.min(24, zoom * 1.15));
        ctx.save();
        ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(hsx, hsy, badgeRad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        const ghostActorImg = getBakedObjectImage(stampActorObjectId, triggerImageRedraw);
        if (ghostActorImg) {
          const iconSize = badgeRad * 1.95;
          ctx.save();
          ctx.globalAlpha = 0.82;
          ctx.drawImage(
            ghostActorImg,
            hsx - iconSize * 0.5,
            hsy - iconSize * 0.55,
            iconSize,
            iconSize
          );
          ctx.restore();
        }
      } else if (tool === 'cave' && pendingCaveDraft) {
        const gs = pendingCaveDraft.gridSize;
        const half = Math.floor(gs / 2);
        for (let lz = 0; lz < gs; lz++) {
          for (let lx = 0; lx < gs; lx++) {
            const v = pendingCaveDraft.cells[lz * gs + lx] ?? 255;
            if (v >= 255) continue;
            ctx.fillStyle = 'rgba(139, 92, 246, 0.55)';
            ctx.fillRect(toScreenX(hx + (lx - half) - 0.5), toScreenY(hz + (lz - half) - 0.5), zoom + 0.5, zoom + 0.5);
          }
        }
        pendingCaveDraft.portals.forEach((p) => {
          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.arc(toScreenX(hx + (p.lx - half)), toScreenY(hz + (p.lz - half)), Math.max(4, zoom * 0.4), 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.strokeStyle = '#c4b5fd';
        ctx.lineWidth = 2;
        ctx.strokeRect(toScreenX(hx - half - 0.5), toScreenY(hz - half - 0.5), gs * zoom, gs * zoom);
      } else if (tool === 'water' && (waterKind === 'lake' || waterKind === 'pond')) {
        const rx = waterBasinRadius * zoom;
        const rz = Math.max(2, Math.round(waterBasinRadius * 0.8)) * zoom;
        ctx.save();
        ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.ellipse(hsx, hsy, rx, rz, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 10. Current 2.5D Player Position Diamond Marker
    const plX = toScreenX(playerPos.x);
    const plY = toScreenY(playerPos.z);
    ctx.save();
    ctx.translate(plX, plY);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#10b981';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.fillRect(-5, -5, 10, 10);
    ctx.strokeRect(-5, -5, 10, 10);
    ctx.restore();

    // 10A. Spawn Point Marker (dapat diedit dengan tool Spawn)
    const spawnPt = worldMap.spawnPoint ?? { x: 0, z: 0 };
    const spX = toScreenX(spawnPt.x);
    const spY = toScreenY(spawnPt.z);
    const isSpawnTool = tool === 'spawn';
    ctx.save();
    ctx.translate(spX, spY);
    // Ring luar
    ctx.strokeStyle = isSpawnTool ? 'rgba(251, 191, 36, 0.95)' : 'rgba(251, 191, 36, 0.6)';
    ctx.lineWidth = isSpawnTool ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.stroke();
    // Titik pusat
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (zoom >= 6 || isSpawnTool) {
      ctx.fillStyle = isSpawnTool ? '#fde047' : '#fbbf24';
      ctx.font = 'bold 9px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('SPAWN', spX, spY - 14);
    }

    // 11. Center Camera Reticle (Exact 2.5D Sync Spawn Target!)
    ctx.save();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(halfW - 12, halfH);
    ctx.lineTo(halfW - 4, halfH);
    ctx.moveTo(halfW + 4, halfH);
    ctx.lineTo(halfW + 12, halfH);
    ctx.moveTo(halfW, halfH - 12);
    ctx.lineTo(halfW, halfH - 4);
    ctx.moveTo(halfW, halfH + 4);
    ctx.lineTo(halfW, halfH + 12);
    ctx.stroke();
    ctx.restore();
  }, [
    aiLoadingActorId,
    catalogVersion,
    compiledCaves,
    draftPoints,
    heightMode,
    heightRadius,
    isId,
    peekCaves,
    pendingCaveDraft,
    playerPos.x,
    playerPos.z,
    roadParams.width,
    scatterErase,
    scatterRadius,
    selection,
    showGrid,
    stampActorObjectId,
    stampObjectId,
    stampRotIdx,
    tool,
    waterDraftPoints,
    waterKind,
    waterRiverWidth,
    worldMap,
  ]);

  // Resize observer + reactive canvas redraw
  useEffect(() => {
    const container = containerRef.current;
    const cvs = canvasRef.current;
    if (!container || !cvs) return;

    const resize = () => {
      cvs.width = Math.max(1, container.clientWidth);
      cvs.height = Math.max(1, container.clientHeight);
      drawCanvas();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);
    return () => ro.disconnect();
  }, [drawCanvas]);

  useEffect(() => {
    drawCanvas();
  }, [drawCanvas, renderTick]);

  // =========================================================================
  // POINTER INTERACTION (PAN, ZOOM, CLICK-DRAG SELECT, PAINT, STAMP)
  // =========================================================================
  const hitTestAtWorld = (wx: number, wz: number) => {
    const handleTol = Math.max(0.95, 12 / camRef.current.zoom);

    // 0A. Delete badge (✕ merah kecil di samping titik kontrol spline) — klik = hapus.
    // Offset layar (+11,-11)px → dunia: (+11/zoom, -11/zoom), cocok dengan render.
    {
      const iconOff = Math.max(0.5, 11 / camRef.current.zoom);
      const iconR = Math.max(0.35, 6.5 / camRef.current.zoom);
      if (selection?.kind === 'road') {
        for (const road of worldMapRef.current.roads) {
          if (road.id !== selection.id || !road.splineControls || road.splineControls.length <= 2) continue;
          for (let i = 0; i < road.splineControls.length; i++) {
            const pt = road.splineControls[i];
            if (Math.hypot(wx - (pt.x + iconOff), wz - (pt.z - iconOff)) <= iconR) {
              return { kind: 'road_point_delete' as const, roadId: road.id, pointIdx: i };
            }
          }
        }
      }
      for (const wb of worldMapRef.current.waterBodies ?? []) {
        if (wb.kind !== 'river' || !wb.splineControls || wb.splineControls.length <= 2) continue;
        for (let i = 0; i < wb.splineControls.length; i++) {
          const pt = wb.splineControls[i];
          if (Math.hypot(wx - (pt.x + iconOff), wz - (pt.z - iconOff)) <= iconR) {
            return { kind: 'river_point_delete' as const, riverId: wb.id, pointIdx: i };
          }
        }
      }
    }

    // 0. Check Selected Living Actor's Waypoint handles FIRST so waypoints are effortless to drag!
    const actors = worldMapRef.current.livingActors ?? [];
    if (selection?.kind === 'actor') {
      const selAct = actors.find((a) => a.id === selection.id);
      if (selAct?.plan?.waypoints) {
        for (let i = 0; i < selAct.plan.waypoints.length; i++) {
          const wp = selAct.plan.waypoints[i];
          if (Math.hypot(wx - wp.x, wz - wp.z) <= handleTol) {
            return { kind: 'actor_waypoint' as const, actorId: selAct.id, wpIdx: i };
          }
        }
      }
    }

    // 0B. Check Placed Living Actors (top-most reverse order)
    for (let i = actors.length - 1; i >= 0; i--) {
      const a = actors[i];
      const rad = Math.max(1.25, 16 / camRef.current.zoom);
      if (Math.hypot(wx - a.x, wz - a.z) <= rad) {
        return { kind: 'actor' as const, actor: a };
      }
    }

    // 1. Check Road Vertex handles (pada TITIK KONTROL spline)
    for (const road of worldMapRef.current.roads) {
      const ctrl = road.splineControls && road.splineControls.length >= 2 ? road.splineControls : road.points;
      for (let i = 0; i < ctrl.length; i++) {
        const pt = ctrl[i];
        if (Math.hypot(wx - pt.x, wz - pt.z) <= handleTol) {
          return { kind: 'road_vertex' as const, roadId: road.id, pointIdx: i };
        }
      }
    }

    // 1C. Check River Vertex handles (pada TITIK KONTROL spline)
    for (const wb of worldMapRef.current.waterBodies ?? []) {
      if (wb.kind !== 'river' || !wb.points || wb.points.length < 2) continue;
      const ctrl = wb.splineControls && wb.splineControls.length >= 2 ? wb.splineControls : wb.points;
      for (let i = 0; i < ctrl.length; i++) {
        const pt = ctrl[i];
        if (Math.hypot(wx - pt.x, wz - pt.z) <= handleTol) {
          return { kind: 'river_vertex' as const, riverId: wb.id, pointIdx: i };
        }
      }
    }

    // 2. Check User-Placed 3D Objects (top-most reverse order)
    const objs = worldMapRef.current.placedObjects ?? [];
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i];
      const rad = Math.max(getObjectFootprintRadius(o.objectId), handleTol);
      if (Math.abs(wx - o.x) <= rad && Math.abs(wz - o.z) <= rad) {
        return { kind: 'object' as const, obj: o };
      }
    }

    // 3. Check Custom Painted Caves
    const caves = worldMapRef.current.caves ?? [];
    for (let i = caves.length - 1; i >= 0; i--) {
      const c = caves[i];
      const half = Math.floor(c.gridSize / 2);
      if (Math.abs(wx - c.originX) <= half && Math.abs(wz - c.originZ) <= half) {
        return { kind: 'cave' as const, cave: c };
      }
    }

    // 4. Check Road Segments
    for (const road of worldMapRef.current.roads) {
      const tol = Math.max(road.width * 0.55, handleTol);
      for (let i = 0; i < road.points.length - 1; i++) {
        const a = road.points[i];
        const b = road.points[i + 1];
        if (distToSegment(wx, wz, a.x, a.z, b.x, b.z) <= tol) {
          return { kind: 'road' as const, road };
        }
      }
    }

    return null;
  };

  /** Cari segmen kontrol jalan/sungai terdekat dari titik dunia (untuk dbl-click insert). */
  const findSplineSegmentAt = (wx: number, wz: number) => {
    const tolPx = 12 / camRef.current.zoom;
    for (const road of worldMapRef.current.roads) {
      const ctrl = road.splineControls && road.splineControls.length >= 2 ? road.splineControls : road.points;
      const tol = Math.max(road.width * 0.6, tolPx);
      for (let i = 0; i < ctrl.length - 1; i++) {
        if (distToSegment(wx, wz, ctrl[i].x, ctrl[i].z, ctrl[i + 1].x, ctrl[i + 1].z) <= tol) {
          return { kind: 'road' as const, id: road.id, ctrl };
        }
      }
    }
    for (const wb of worldMapRef.current.waterBodies ?? []) {
      if (wb.kind !== 'river' || !wb.points || wb.points.length < 2) continue;
      const ctrl = wb.splineControls && wb.splineControls.length >= 2 ? wb.splineControls : wb.points;
      const tol = Math.max((wb.width ?? 4) * 0.6, tolPx);
      for (let i = 0; i < ctrl.length - 1; i++) {
        if (distToSegment(wx, wz, ctrl[i].x, ctrl[i].z, ctrl[i + 1].x, ctrl[i + 1].z) <= tol) {
          return { kind: 'river' as const, id: wb.id, ctrl };
        }
      }
    }
    return null;
  };

  /** Sisipkan titik kontrol di posisi klik (proyeksi ke segmen kontrol terdekat) + re-bake. */
  const insertSplineControlPoint = (
    seg: { kind: 'road' | 'river'; id: string; ctrl: { x: number; z: number }[] },
    wx: number,
    wz: number
  ) => {
    const ctrl = seg.ctrl;
    let bestIdx = 0;
    let bestD = Infinity;
    let bestPt = { x: wx, z: wz };
    for (let i = 0; i < ctrl.length - 1; i++) {
      const a = ctrl[i];
      const b = ctrl[i + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 1e-5 ? Math.max(0, Math.min(1, ((wx - a.x) * vx + (wz - a.z) * vz) / lenSq)) : 0;
      const px = a.x + vx * t;
      const pz = a.z + vz * t;
      const d = Math.hypot(px - wx, pz - wz);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
        bestPt = { x: px, z: pz };
      }
    }
    const nextCtrl = [...ctrl];
    nextCtrl.splice(bestIdx + 1, 0, bestPt);
    const baked = catmullRomSample(nextCtrl, seg.kind === 'road' ? 1.2 : 1);
    if (seg.kind === 'road') {
      onChangeWorldMap((prev) => ({
        ...prev,
        roads: prev.roads.map((r) =>
          r.id === seg.id ? { ...r, splineControls: nextCtrl, points: baked.length >= 2 ? baked : r.points } : r
        ),
      }));
    } else {
      onChangeWorldMap((prev) => ({
        ...prev,
        waterBodies: (prev.waterBodies ?? []).map((w) =>
          w.id === seg.id && w.points ? { ...w, splineControls: nextCtrl, points: baked.length >= 2 ? baked : w.points } : w
        ),
      }));
    }
    soundFX.playClick();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const wPos = screenToWorld(e.clientX, e.clientY);

    // Tool Spawn: klik untuk memindahkan titik spawn (snap ke tile walkable).
    if (tool === 'spawn' && e.button === 0) {
      const wx = Math.round(wPos.x);
      const wz = Math.round(wPos.z);
      let sx = wx;
      let sz = wz;
      outer: for (let r = 0; r <= 6; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
            const t = sampleWorldTile(wx + dx, wz + dz);
            if (t.walkable && !t.waterInfo) {
              sx = wx + dx;
              sz = wz + dz;
              break outer;
            }
          }
        }
      }
      onChangeWorldMap((prev) => ({ ...prev, spawnPoint: { x: sx, z: sz } }));
      soundFX.playClick();
      onNotify(
        isId
          ? `Spawn dipindahkan ke (${sx}, ${sz}).`
          : `Spawn moved to (${sx}, ${sz}).`,
      );
      return;
    }

    // Middle-click, Space+drag, or Right-click (except Road/Water river undo) -> Pan
    if (e.button === 1 || spaceHeldRef.current || (e.button === 2 && tool !== 'road' && tool !== 'water')) {
      dragRef.current = {
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startCamX: camRef.current.x,
        startCamZ: camRef.current.z,
      };
      return;
    }

    if (e.button === 2 && (tool === 'road' || tool === 'water')) {
      if (tool === 'road' && draftPoints.length > 0) {
        setDraftPoints((prev) => prev.slice(0, -1));
      } else if (tool === 'water' && waterDraftPoints.length > 0) {
        setWaterDraftPoints((prev) => prev.slice(0, -1));
      } else {
        dragRef.current = {
          kind: 'pan',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startCamX: camRef.current.x,
          startCamZ: camRef.current.z,
        };
      }
      return;
    }

    if (e.button !== 0) return;

    if (tool === 'select') {
      // DOBEL KLIK pada garis jalan/sungai → sisipkan titik kontrol di posisi klik.
      if (e.detail >= 2) {
        const seg = findSplineSegmentAt(wPos.x, wPos.z);
        if (seg) {
          insertSplineControlPoint(seg, wPos.x, wPos.z);
          return;
        }
      }
      const hit = hitTestAtWorld(wPos.x, wPos.z);
      if (!hit) {
        setSelection(null);
        // Dragging empty terrain in Select mode pans effortlessly!
        dragRef.current = {
          kind: 'pan',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startCamX: camRef.current.x,
          startCamZ: camRef.current.z,
        };
        return;
      }

      soundFX.playClick();
      if (hit.kind === 'actor_waypoint') {
        setSelection({ kind: 'actor', id: hit.actorId });
        dragRef.current = { kind: 'move_actor_waypoint', actorId: hit.actorId, wpIdx: hit.wpIdx };
      } else if (hit.kind === 'actor') {
        setSelection({ kind: 'actor', id: hit.actor.id });
        setAiErrorText(null);
        dragRef.current = {
          kind: 'move_actor',
          id: hit.actor.id,
          offsetX: hit.actor.x - wPos.x,
          offsetZ: hit.actor.z - wPos.z,
          origX: hit.actor.x,
          origZ: hit.actor.z,
          origWaypoints: (hit.actor.plan?.waypoints ?? []).map((wp) => ({ x: wp.x, z: wp.z })),
        };
      } else if (hit.kind === 'road_point_delete') {
        // Hapus titik kontrol jalan (badge ✕) — minimal sisakan 2 titik.
        onChangeWorldMap((prev) => ({
          ...prev,
          roads: prev.roads.map((r) => {
            if (r.id !== hit.roadId || !r.splineControls || r.splineControls.length <= 2) return r;
            const ctrl = r.splineControls.filter((_, idx) => idx !== hit.pointIdx);
            const baked = catmullRomSample(ctrl, 1.2);
            return { ...r, splineControls: ctrl, points: baked.length >= 2 ? baked : r.points };
          }),
        }));
        soundFX.playWarning();
        return;
      } else if (hit.kind === 'river_point_delete') {
        // Hapus titik kontrol sungai (badge ✕) — minimal sisakan 2 titik.
        onChangeWorldMap((prev) => ({
          ...prev,
          waterBodies: (prev.waterBodies ?? []).map((w) => {
            if (w.id !== hit.riverId || !w.splineControls || w.splineControls.length <= 2 || !w.points) return w;
            const ctrl = w.splineControls.filter((_, idx) => idx !== hit.pointIdx);
            const baked = catmullRomSample(ctrl, 1);
            return { ...w, splineControls: ctrl, points: baked.length >= 2 ? baked : w.points };
          }),
        }));
        soundFX.playWarning();
        return;
      } else if (hit.kind === 'road_vertex') {
        setSelection({ kind: 'road', id: hit.roadId });
        dragRef.current = { kind: 'move_road_vertex', roadId: hit.roadId, pointIdx: hit.pointIdx };
      } else if (hit.kind === 'river_vertex') {
        setSelection(null);
        dragRef.current = { kind: 'move_river_vertex', riverId: hit.riverId, pointIdx: hit.pointIdx };
      } else if (hit.kind === 'object') {
        setSelection({ kind: 'object', id: hit.obj.id });
        dragRef.current = {
          kind: 'move_object',
          id: hit.obj.id,
          offsetX: hit.obj.x - wPos.x,
          offsetZ: hit.obj.z - wPos.z,
        };
      } else if (hit.kind === 'cave') {
        setSelection({ kind: 'cave', id: hit.cave.id });
        dragRef.current = {
          kind: 'move_cave',
          id: hit.cave.id,
          offsetX: hit.cave.originX - wPos.x,
          offsetZ: hit.cave.originZ - wPos.z,
        };
      } else if (hit.kind === 'road') {
        setSelection({ kind: 'road', id: hit.road.id });
      }
      return;
    }

    if (tool === 'height') {
      paintedStrokeSetRef.current.clear();
      const sampled = Math.max(
        0,
        Math.min(255, Math.round(sampleWorldTile(Math.round(wPos.x), Math.round(wPos.z)).height))
      );
      flattenSampleRef.current = sampled;
      setFlattenSampleHeight(sampled);
      dragRef.current = { kind: 'paint_height' };
      applyHeightBrushAt(wPos.x, wPos.z);
      return;
    }

    if (tool === 'scatter') {
      paintedStrokeSetRef.current.clear();
      dragRef.current = { kind: 'paint_scatter' };
      applyScatterBrushAt(wPos.x, wPos.z);
      return;
    }

    if (tool === 'object') {
      if (!stampObjectId || !placeableObjects.some((o) => o.id === stampObjectId)) {
        onNotify(
          isId
            ? 'Belum ada aset objek pada kategori ini. Buat aset baru di Studio 3D V4 atau AI Director!'
            : 'No project object assets in this category yet. Create one in Studio 3D V4 or AI Director!'
        );
        return;
      }
      const gx = Math.round(wPos.x);
      const gz = Math.round(wPos.z);
      const newObj: PlacedWorldObject = {
        id: `obj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        objectId: stampObjectId,
        x: gx,
        z: gz,
        rotY: stampRotIdx * (Math.PI / 2),
        scale: stampScale,
        yOffset: stampYOffset,
      };
      onChangeWorldMap((prev) => ({
        ...prev,
        placedObjects: [...(prev.placedObjects ?? []), newObj],
      }));
      setSelection({ kind: 'object', id: newObj.id });
      soundFX.playCraft();
      return;
    }

    if (tool === 'actor') {
      // Allow dragging existing waypoint handle of selected actor even while in Actor tool!
      const hit = hitTestAtWorld(wPos.x, wPos.z);
      if (hit?.kind === 'actor_waypoint') {
        soundFX.playClick();
        dragRef.current = { kind: 'move_actor_waypoint', actorId: hit.actorId, wpIdx: hit.wpIdx };
        return;
      }

      if (!stampActorObjectId || !livingCatalogObjects.some((o) => o.id === stampActorObjectId)) {
        onNotify(
          isId
            ? 'Belum ada aset karakter/makhluk di proyek ini. Buat aset dulu di Studio 3D V4 atau AI Director!'
            : 'No project character/creature assets yet. Create one in Studio 3D V4 or AI Director!'
        );
        return;
      }

      const gx = Math.round(wPos.x);
      const gz = Math.round(wPos.z);
      const meta = OBJECT_DATABASE.find((m) => m.id === stampActorObjectId);
      const rigKind =
        meta?.rigKind ?? inferRigKind(meta?.category ?? 'character', stampActorObjectId);
      const count = (worldMapRef.current.livingActors ?? []).length + 1;
      const defaultLabel = meta ? (isId ? meta.nameId : meta.nameEn) : stampActorObjectId;
      const actorName = stampActorName.trim() || `${defaultLabel} #${count}`;
      const promptText = stampActorRole.trim();

      const newActor: PlacedLivingActor = {
        id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        objectId: stampActorObjectId,
        name: actorName,
        x: gx,
        z: gz,
        rotY: 0,
        rolePrompt: promptText,
        plan: buildDefaultBehaviorPlan(gx, gz, rigKind, promptText),
        aiGenerated: false,
      };

      onChangeWorldMap((prev) => ({
        ...prev,
        livingActors: [...(prev.livingActors ?? []), newActor],
      }));
      setSelection({ kind: 'actor', id: newActor.id });
      setAiErrorText(null);
      soundFX.playCraft();

      if (autoCompileAiRole && promptText) {
        onNotify(
          isId
            ? `"${actorName}" ditempatkan! AI sedang menyusun role & rute...`
            : `Placed "${actorName}"! AI is compiling behavior & route...`
        );
        void compileActorRoleWithAi(newActor, promptText);
      } else {
        onNotify(
          isId
            ? `"${actorName}" ditempatkan di [${gx}, ${gz}].`
            : `Placed "${actorName}" at [${gx}, ${gz}].`
        );
      }
      return;
    }

    if (tool === 'cave') {
      if (!pendingCaveDraft) {
        setEditingCave(null);
        setCavePainterOpen(true);
        return;
      }
      const newCave: CustomCavePlacement = {
        id: `cave_custom_${Date.now().toString(36)}`,
        name: pendingCaveDraft.name,
        originX: Math.round(wPos.x),
        originZ: Math.round(wPos.z),
        gridSize: pendingCaveDraft.gridSize,
        cells: [...pendingCaveDraft.cells],
        portals: pendingCaveDraft.portals.map((p) => ({ ...p })),
        decorDensity: pendingCaveDraft.decorDensity,
      };
      onChangeWorldMap((prev) => ({
        ...prev,
        caves: [...(prev.caves ?? []), newCave],
      }));
      setSelection({ kind: 'cave', id: newCave.id });
      setPendingCaveDraft(null);
      soundFX.playCraft();
      onNotify(
        isId
          ? `Gua "${newCave.name}" ditempel di [${newCave.originX}, ${newCave.originZ}]!`
          : `Stamped cave "${newCave.name}" at [${newCave.originX}, ${newCave.originZ}]!`
      );
      return;
    }

    if (tool === 'road') {
      const pt0 = { x: Math.round(wPos.x), z: Math.round(wPos.z) };
      if (e.detail >= 2 && draftPoints.length >= 2) {
        commitDraftRoad();
        return;
      }
      soundFX.playClick();
      // Snap ke endpoint jalan lain / titik awal draft → sambungan junction rapi.
      const snapped = findRoadSnapIn(pt0.x, pt0.z, worldMapRef.current.roads, draftPoints.length >= 3 ? draftPoints[0] : null);
      const pt = snapped ?? pt0;
      setDraftPoints((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.x === pt.x && last.z === pt.z) return prev;
        return [...prev, pt];
      });
      return;
    }

    if (tool === 'water') {
      const gx = Math.round(wPos.x);
      const gz = Math.round(wPos.z);
      if (waterKind === 'river') {
        if (e.detail >= 2 && waterDraftPoints.length >= 2) {
          commitDraftRiver();
          return;
        }
        soundFX.playClick();
        // Snap ke endpoint sungai/pusat danau terdekat → auto-connect blob.
        const snapped = findWaterSnapIn(gx, gz, worldMapRef.current.waterBodies, waterDraftPoints.length >= 3 ? waterDraftPoints[0] : null);
        const pt = snapped ?? { x: gx, z: gz };
        setWaterDraftPoints((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.x === pt.x && last.z === pt.z) return prev;
          return [...prev, pt];
        });
      } else {
        const count = (worldMapRef.current.waterBodies ?? []).length + 1;
        const wb: WaterBody = {
          id: `wb_${waterKind}_${Date.now().toString(36)}`,
          name:
            waterKind === 'lake'
              ? isId
                ? `Danau #${count}`
                : `Lake #${count}`
              : isId
              ? `Kolam #${count}`
              : `Pond #${count}`,
          kind: waterKind,
          x: gx,
          z: gz,
          radiusX: waterBasinRadius,
          radiusZ: Math.max(2, Math.round(waterBasinRadius * 0.8)),
          surfaceStep: Math.round(worldMapRef.current.seaLevel ?? 54),
        };
        onChangeWorldMap((prev) => ({
          ...prev,
          waterBodies: [...(prev.waterBodies ?? []), wb],
        }));
        soundFX.playCraft();
        onNotify(
          isId
            ? `${wb.name} ditempatkan di [${gx}, ${gz}]!`
            : `Placed ${wb.name} at [${gx}, ${gz}]!`
        );
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wPos = screenToWorld(e.clientX, e.clientY);
    hoverWorldRef.current = wPos;

    const gx = Math.round(wPos.x);
    const gz = Math.round(wPos.z);
    const tSample = sampleWorldTile(gx, gz);
    setHoverTile({
      x: gx,
      z: gz,
      height: tSample.height,
      material: tSample.material,
      propId: tSample.propId,
    });

    const drag = dragRef.current;
    if (!drag) {
      setRenderTick((t) => t + 1);
      return;
    }

    if (drag.kind === 'pan') {
      const dxPx = e.clientX - drag.startClientX;
      const dyPx = e.clientY - drag.startClientY;
      camRef.current.x = drag.startCamX - dxPx / camRef.current.zoom;
      camRef.current.z = drag.startCamZ - dyPx / camRef.current.zoom;
      syncCenterHud();
      setRenderTick((t) => t + 1);
    } else if (drag.kind === 'move_object') {
      const nx = Math.round(wPos.x + drag.offsetX);
      const nz = Math.round(wPos.z + drag.offsetZ);
      onChangeWorldMap((prev) => ({
        ...prev,
        placedObjects: (prev.placedObjects ?? []).map((o) =>
          o.id === drag.id ? { ...o, x: nx, z: nz } : o
        ),
      }));
    } else if (drag.kind === 'move_actor') {
      const nx = Math.round(wPos.x + drag.offsetX);
      const nz = Math.round(wPos.z + drag.offsetZ);
      const dx = nx - drag.origX;
      const dz = nz - drag.origZ;
      onChangeWorldMap((prev) => ({
        ...prev,
        livingActors: (prev.livingActors ?? []).map((a) =>
          a.id === drag.id
            ? {
                ...a,
                x: nx,
                z: nz,
                plan: {
                  ...a.plan,
                  waypoints: a.plan.waypoints.map((wp, idx) => ({
                    ...wp,
                    x: (drag.origWaypoints[idx]?.x ?? wp.x) + dx,
                    z: (drag.origWaypoints[idx]?.z ?? wp.z) + dz,
                  })),
                },
              }
            : a
        ),
      }));
    } else if (drag.kind === 'move_actor_waypoint') {
      const nx = Math.round(wPos.x);
      const nz = Math.round(wPos.z);
      onChangeWorldMap((prev) => ({
        ...prev,
        livingActors: (prev.livingActors ?? []).map((a) =>
          a.id === drag.actorId
            ? {
                ...a,
                plan: {
                  ...a.plan,
                  waypoints: a.plan.waypoints.map((wp, idx) =>
                    idx === drag.wpIdx ? { ...wp, x: nx, z: nz } : wp
                  ),
                },
              }
            : a
        ),
      }));
    } else if (drag.kind === 'move_cave') {
      const nx = Math.round(wPos.x + drag.offsetX);
      const nz = Math.round(wPos.z + drag.offsetZ);
      onChangeWorldMap((prev) => ({
        ...prev,
        caves: (prev.caves ?? []).map((c) =>
          c.id === drag.id ? { ...c, originX: nx, originZ: nz } : c
        ),
      }));
    } else if (drag.kind === 'move_road_vertex') {
      const nx = Math.round(wPos.x);
      const nz = Math.round(wPos.z);
      onChangeWorldMap((prev) => ({
        ...prev,
        roads: prev.roads.map((r) => {
          if (r.id !== drag.roadId) return r;
          // Edit TITIK KONTROL asli → re-bake flatten-nya live.
          if (r.splineControls && r.splineControls.length >= 2) {
            const ctrl = r.splineControls.map((p, idx) => (idx === drag.pointIdx ? { x: nx, z: nz } : p));
            const baked = catmullRomSample(ctrl, 1.2);
            return { ...r, splineControls: ctrl, points: baked.length >= 2 ? baked : r.points };
          }
          return { ...r, points: r.points.map((p, idx) => (idx === drag.pointIdx ? { x: nx, z: nz } : p)) };
        }),
      }));
    } else if (drag.kind === 'move_river_vertex') {
      const nx = Math.round(wPos.x);
      const nz = Math.round(wPos.z);
      onChangeWorldMap((prev) => ({
        ...prev,
        waterBodies: (prev.waterBodies ?? []).map((w) => {
          if (w.id !== drag.riverId || !w.points) return w;
          // Edit TITIK KONTROL asli → re-bake flatten-nya live.
          if (w.splineControls && w.splineControls.length >= 2) {
            const ctrl = w.splineControls.map((p, idx) => (idx === drag.pointIdx ? { x: nx, z: nz } : p));
            const baked = catmullRomSample(ctrl, 1);
            return { ...w, splineControls: ctrl, points: baked.length >= 2 ? baked : w.points };
          }
          return { ...w, points: w.points.map((p, idx) => (idx === drag.pointIdx ? { x: nx, z: nz } : p)) };
        }),
      }));
    } else if (drag.kind === 'paint_height') {
      applyHeightBrushAt(wPos.x, wPos.z);
    } else if (drag.kind === 'paint_scatter') {
      applyScatterBrushAt(wPos.x, wPos.z);
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    paintedStrokeSetRef.current.clear();
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const rect = cvs.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Cursor-anchored smooth zoom!
    const beforeWx = camRef.current.x + (sx - rect.width * 0.5) / camRef.current.zoom;
    const beforeWz = camRef.current.z + (sy - rect.height * 0.5) / camRef.current.zoom;

    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    const nextZoom = Math.max(3, Math.min(28, camRef.current.zoom * factor));
    camRef.current.zoom = nextZoom;

    camRef.current.x = beforeWx - (sx - rect.width * 0.5) / nextZoom;
    camRef.current.z = beforeWz - (sy - rect.height * 0.5) / nextZoom;
    syncCenterHud();
    setRenderTick((t) => t + 1);
  };

  // Road inspector mutation helpers
  const activeRoadType: RoadType = selectedRoad ? selectedRoad.roadType : roadType;
  const activeRoadParams: RoadUtilityParams = selectedRoad ?? roadParams;

  const updateRoadType = (rt: RoadType) => {
    const defaults = ROAD_TYPE_META[rt].defaultParams;
    if (selectedRoad) {
      onChangeWorldMap((prev) => ({
        ...prev,
        roads: prev.roads.map((r) => (r.id === selectedRoad.id ? { ...r, roadType: rt, ...defaults } : r)),
      }));
    } else {
      setRoadType(rt);
      setRoadParams({ ...defaults });
    }
  };

  const updateRoadParams = (patch: Partial<RoadUtilityParams>) => {
    if (selectedRoad) {
      onChangeWorldMap((prev) => ({
        ...prev,
        roads: prev.roads.map((r) => (r.id === selectedRoad.id ? { ...r, ...patch } : r)),
      }));
    } else {
      setRoadParams((prev) => ({ ...prev, ...patch }));
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(worldMap, null, 2));
      onNotify(isId ? 'JSON peta disalin ke clipboard!' : 'World map JSON copied!');
    } catch {
      onNotify(isId ? 'Gagal menyalin clipboard.' : 'Clipboard copy failed.');
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(worldMap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug =
      (worldMap.name || 'worldmap')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'worldmap';
    a.download = `${slug}-worldmap.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tools: { id: EditorTool; key: string; labelId: string; labelEn: string; icon: React.ReactNode }[] = [
    { id: 'select', key: 'V', labelId: 'Pilih', labelEn: 'Select', icon: <MousePointer2 className="w-4 h-4" /> },
    { id: 'height', key: 'H', labelId: 'Tinggi', labelEn: 'Height', icon: <Mountain className="w-4 h-4" /> },
    { id: 'road', key: 'L', labelId: 'Jalan', labelEn: 'Road', icon: <Waypoints className="w-4 h-4" /> },
    { id: 'water', key: 'U', labelId: 'Air', labelEn: 'Water', icon: <Droplets className="w-4 h-4" /> },
    { id: 'cave', key: 'C', labelId: 'Gua', labelEn: 'Cave', icon: <Paintbrush className="w-4 h-4" /> },
    { id: 'object', key: 'O', labelId: 'Objek', labelEn: 'Object', icon: <Box className="w-4 h-4" /> },
    { id: 'actor', key: 'N', labelId: 'Hidup', labelEn: 'Living', icon: <Bot className="w-4 h-4" /> },
    { id: 'scatter', key: 'F', labelId: 'Fill', labelEn: 'Scatter', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'spawn', key: 'S', labelId: 'Spawn', labelEn: 'Spawn', icon: <LocateFixed className="w-4 h-4" /> },
  ];

  const heightOverrideCount = Object.keys(worldMap.heightOverrides ?? {}).length;
  const placedObjCount = (worldMap.placedObjects ?? []).length;
  const scenarioNpcs = ACTIVE_SCENARIO?.npcs ?? [];
  const livingActorCount = (worldMap.livingActors ?? []).length;
  const customCaveCount = (worldMap.caves ?? []).length;
  const scatterCount = Object.values(worldMap.scatterProps ?? {}).filter((v) => v !== 'none').length;

  const renderSelectedActorInspector = () => {
    if (!selectedActor) return null;
    const isCompiling = aiLoadingActorId === selectedActor.id;
    const modeInfo = LIVING_MODE_LABELS[selectedActor.plan?.mode ?? 'patrol_pingpong'];
    const wps = selectedActor.plan?.waypoints ?? [];

    return (
      <div className="p-2.5 bg-cyan-500/10 border border-cyan-400/60 space-y-2.5">
        <div className="flex items-center gap-2">
          <BakedObjIcon
            objectId={selectedActor.objectId}
            size={44}
            catalogVersion={catalogVersion}
            className="border-cyan-400/70"
          />
          <div className="flex-1 min-w-0 space-y-1">
            <input
              type="text"
              value={selectedActor.name}
              onChange={(e) => {
                const val = e.target.value;
                onChangeWorldMap((prev) => ({
                  ...prev,
                  livingActors: (prev.livingActors ?? []).map((a) =>
                    a.id === selectedActor.id ? { ...a, name: val } : a
                  ),
                }));
              }}
              className="w-full bg-[#0B0E14] border border-[#2D3643] focus:border-cyan-400 px-1.5 py-0.5 text-xs font-display font-bold text-cyan-200 focus:outline-none"
            />
            <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-400">
              <span className="truncate" style={{ color: modeInfo?.color }}>
                {isId ? modeInfo?.id : modeInfo?.en}
              </span>
              <span>
                [{selectedActor.x}, {selectedActor.z}]
              </span>
            </div>
          </div>
        </div>

        {/* Free-text Role Prompt + Gemini AI Compile */}
        <div className="space-y-1.5">
          <label className="text-[10px] font-mono-tabular text-cyan-300 uppercase">
            {isId ? 'Perintah Role / Tugas (Teks Bebas)' : 'Role / Behavior Instruction'}
          </label>
          <textarea
            rows={2}
            value={selectedActor.rolePrompt}
            onChange={(e) => {
              const val = e.target.value;
              onChangeWorldMap((prev) => ({
                ...prev,
                livingActors: (prev.livingActors ?? []).map((a) =>
                  a.id === selectedActor.id ? { ...a, rolePrompt: val } : a
                ),
              }));
            }}
            placeholder={
              isId
                ? 'mis. tugas menjaga koloni A, patroli keliling...'
                : 'e.g. guard Colony A, patrol the perimeter...'
            }
            className="w-full bg-[#090B0F] border border-[#2D3643] focus:border-cyan-400 p-1.5 text-[11px] text-slate-100 focus:outline-none resize-none"
          />
          <button
            type="button"
            disabled={isCompiling}
            onClick={() => void compileActorRoleWithAi(selectedActor)}
            className="w-full py-1.5 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-display font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors"
          >
            {isCompiling ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{isId ? 'AI Menyusun Role & Rute...' : 'AI Compiling Role...'}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {isId ? 'Buat / Perbarui Role dengan AI' : 'Generate / Update Role with AI'}
                </span>
              </>
            )}
          </button>

          {aiErrorText && (
            <div className="p-1.5 bg-red-500/15 border border-red-400/70 text-[10px] text-red-200 leading-snug">
              {aiErrorText}
            </div>
          )}
        </div>

        {/* AI Plan Summary */}
        <div className="p-2 bg-[#0B0E14] border border-[#242C38] space-y-1 text-[10px]">
          <div className="flex items-center justify-between font-mono-tabular">
            <span className="text-slate-400">
              {selectedActor.aiGenerated
                ? isId
                  ? 'Rencana AI Aktif'
                  : 'Active AI Plan'
                : isId
                ? 'Rencana Default'
                : 'Baseline Plan'}
            </span>
            <span className="text-cyan-300">{selectedActor.plan.speed.toFixed(1)} t/s</span>
          </div>
          <p className="text-slate-200 leading-snug">
            {isId ? selectedActor.plan.summaryId : selectedActor.plan.summaryEn}
          </p>
        </div>

        {/* Manual Mode & Speed Fine-Tuning */}
        <div className="grid grid-cols-2 gap-1.5">
          <div>
            <div className="text-[10px] font-mono-tabular text-slate-400 mb-0.5">
              {isId ? 'Mode Gerak' : 'Mode'}
            </div>
            <select
              value={selectedActor.plan.mode}
              onChange={(e) => {
                const nextMode = e.target.value as LivingActorMode;
                onChangeWorldMap((prev) => ({
                  ...prev,
                  livingActors: (prev.livingActors ?? []).map((a) =>
                    a.id === selectedActor.id
                      ? { ...a, plan: { ...a.plan, mode: nextMode } }
                      : a
                  ),
                }));
              }}
              className="w-full bg-[#090B0F] border border-[#2D3643] px-1.5 py-1 text-[10px] text-slate-200 focus:outline-none focus:border-cyan-400"
            >
              {ALL_LIVING_ACTOR_MODES.map((m) => (
                <option key={m} value={m}>
                  {isId ? LIVING_MODE_LABELS[m].id : LIVING_MODE_LABELS[m].en}
                </option>
              ))}
            </select>
          </div>
          <div>
            <div className="flex justify-between text-[10px] font-mono-tabular text-slate-400 mb-0.5">
              <span>{isId ? 'Kecepatan' : 'Speed'}</span>
              <span className="text-cyan-300">{selectedActor.plan.speed.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={0.8}
              max={4.2}
              step={0.1}
              value={selectedActor.plan.speed}
              onChange={(e) => {
                const spd = Number(e.target.value);
                onChangeWorldMap((prev) => ({
                  ...prev,
                  livingActors: (prev.livingActors ?? []).map((a) =>
                    a.id === selectedActor.id
                      ? { ...a, plan: { ...a.plan, speed: spd, isRunning: spd >= 3.0 } }
                      : a
                  ),
                }));
              }}
              className="w-full accent-cyan-400"
            />
          </div>
        </div>

        {/* Waypoints List (also directly draggable on 2D map!) */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono-tabular text-slate-400">
              {isId ? `Titik Rute (${wps.length}) · Drag di Peta` : `Waypoints (${wps.length}) · Drag on Map`}
            </span>
            <button
              type="button"
              onClick={() => {
                const last = wps[wps.length - 1] ?? { x: selectedActor.x, z: selectedActor.z };
                const newWp = {
                  x: Math.round(last.x + 4),
                  z: Math.round(last.z + 2),
                  waitSec: 1.5,
                  anim: selectedActor.plan.idleAnim,
                };
                onChangeWorldMap((prev) => ({
                  ...prev,
                  livingActors: (prev.livingActors ?? []).map((a) =>
                    a.id === selectedActor.id
                      ? { ...a, plan: { ...a.plan, waypoints: [...a.plan.waypoints, newWp] } }
                      : a
                  ),
                }));
              }}
              className="px-1.5 py-0.5 bg-[#14181F] border border-cyan-400/50 hover:border-cyan-300 text-cyan-300 text-[10px] font-mono-tabular flex items-center gap-0.5"
            >
              <Plus className="w-3 h-3" />
              <span>{isId ? 'Titik' : 'Point'}</span>
            </button>
          </div>
          <div className="max-h-24 overflow-y-auto space-y-1 pr-0.5">
            {wps.map((wp, idx) => (
              <div
                key={idx}
                className="px-1.5 py-0.5 bg-[#0B0E14] border border-[#242C38] flex items-center justify-between text-[10px] font-mono-tabular"
              >
                <span className="text-amber-300">
                  #{idx + 1}{' '}
                  <span className="text-slate-300">
                    [{Math.round(wp.x)}, {Math.round(wp.z)}]
                  </span>
                </span>
                <span className="text-slate-500">
                  {wp.waitSec ? `${wp.waitSec.toFixed(1)}s` : '0s'} · {wp.anim ?? 'idle'}
                </span>
                {wps.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangeWorldMap((prev) => ({
                        ...prev,
                        livingActors: (prev.livingActors ?? []).map((a) =>
                          a.id === selectedActor.id
                            ? {
                                ...a,
                                plan: {
                                  ...a.plan,
                                  waypoints: a.plan.waypoints.filter((_, i) => i !== idx),
                                },
                              }
                            : a
                        ),
                      }));
                    }}
                    className="text-slate-500 hover:text-red-400 pl-1"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={handleRotateSelectedOrStamp}
            className="py-1.5 bg-[#14181F] border border-[#2D3643] hover:border-cyan-400 text-slate-200 flex items-center justify-center gap-1 text-[11px]"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>{isId ? 'Putar 90°' : 'Rotate'}</span>
          </button>
          <button
            type="button"
            onClick={handleDeleteSelection}
            className="py-1.5 bg-red-500/15 border border-red-400/70 hover:bg-red-500 hover:text-slate-950 text-red-300 flex items-center justify-center gap-1 text-[11px]"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{isId ? 'Hapus [Del]' : 'Delete [Del]'}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full h-full flex bg-[#090B0F] text-slate-100 select-none overflow-hidden">
      {/* Left Vertical Tool Rail */}
      <aside className="w-[68px] shrink-0 bg-[#0D1016] border-r border-[#242C38] flex flex-col items-center py-2.5 gap-1.5 z-10 overflow-y-auto">
        {tools.map((t) => {
          const active = tool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                soundFX.playClick();
                setTool(t.id);
              }}
              className={`w-[54px] py-2 border flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active
                  ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                  : 'bg-[#14181F] text-slate-300 border-[#262F3D] hover:border-amber-400/70'
              }`}
              title={`${isId ? t.labelId : t.labelEn} [${t.key}]`}
            >
              {t.icon}
              <span className="text-[10px] font-mono-tabular leading-none mt-0.5">
                {isId ? t.labelId : t.labelEn}
              </span>
              <span className={`text-[9px] font-mono-tabular ${active ? 'text-slate-900' : 'text-slate-500'}`}>
                [{t.key}]
              </span>
            </button>
          );
        })}

        <div className="w-9 border-t border-[#242C38] my-1" />

        <button
          type="button"
          onClick={() => setShowGrid((p) => !p)}
          className={`w-[54px] py-1.5 border text-[10px] font-mono-tabular ${
            showGrid
              ? 'bg-sky-500/20 border-sky-400/70 text-sky-300'
              : 'bg-[#14181F] border-[#262F3D] text-slate-400'
          }`}
        >
          Grid
        </button>
        <button
          type="button"
          onClick={() => setPeekCaves((p) => !p)}
          title={isId ? 'Tampilkan X-Ray Isi Gua di Peta 2D' : 'Show Cave Interiors on 2D Map'}
          className={`w-[54px] py-1.5 border text-[10px] font-mono-tabular flex flex-col items-center gap-0.5 ${
            peekCaves
              ? 'bg-indigo-500/20 border-indigo-400/70 text-indigo-300'
              : 'bg-[#14181F] border-[#262F3D] text-slate-400'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{isId ? 'Gua' : 'Caves'}</span>
        </button>
      </aside>

      {/* Center Interactive 2D Map Canvas */}
      <main className="flex-1 min-w-0 relative flex flex-col overflow-hidden">
        {/* Top Quick-Jump + Zoom + Sync to 2.5D Bar (wraps cleanly, never shows a horizontal scrollbar) */}
        <div className="bg-[#0D1016]/95 border-b border-[#242C38] px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {onOpenMapManager && (
              <button
                type="button"
                onClick={() => onOpenMapManager()}
                className="px-2.5 py-1 text-[11px] font-mono-tabular bg-amber-500/15 border border-amber-400/70 hover:bg-amber-500/25 text-amber-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                title={isId ? 'Buat Peta Dunia Prosedural Baru' : 'Generate New World Map'}
              >
                <Globe className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="font-bold max-w-[140px] truncate">{worldMap.name}</span>
                <span className="text-[10px] text-amber-300/80 shrink-0">
                  · {getPlanetEcosystem(worldMap.ecosystem).nameId.split(' ')[0]}
                </span>
              </button>
            )}

            {/* Live Weather Quick Picker */}
            <div className="flex items-center bg-[#14181F] border border-[#2A3342] px-2 py-1 gap-1.5 shrink-0">
              <CloudRain className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <select
                value={worldMap.weather ?? 'clear'}
                onChange={(e) => {
                  const nextW = e.target.value as WeatherType;
                  onChangeWorldMap((prev) => ({ ...prev, weather: nextW }));
                  onNotify(
                    isId
                      ? `Cuaca peta diatur ke ${WEATHER_META[nextW].labelId}`
                      : `Map weather set to ${WEATHER_META[nextW].labelEn}`
                  );
                }}
                className="bg-transparent text-[11px] font-mono-tabular text-slate-200 focus:outline-none cursor-pointer"
              >
                {ALL_WEATHER_TYPES.map((wt) => (
                  <option key={wt} value={wt} className="bg-[#14181F] text-slate-100">
                    {isId ? WEATHER_META[wt].labelId : WEATHER_META[wt].labelEn}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() =>
                jumpCamera(worldMap.spawnPoint?.x ?? 0, worldMap.spawnPoint?.z ?? 0, 12)
              }
              className="px-2 py-1 text-[11px] font-mono-tabular bg-[#14181F] border border-[#2A3342] hover:border-amber-400 text-slate-200 whitespace-nowrap shrink-0"
            >
              Spawn
            </button>
            <button
              type="button"
              onClick={() => jumpCamera(0, 0, 11)}
              className="px-2 py-1 text-[11px] font-mono-tabular bg-[#14181F] border border-[#2A3342] hover:border-amber-400 text-slate-200 whitespace-nowrap shrink-0"
            >
              {isId ? 'Pusat' : 'Origin'}
            </button>

            <button
              type="button"
              onClick={() => jumpCamera(playerPos.x, playerPos.z, 13)}
              className="px-2 py-1 text-[11px] font-mono-tabular bg-emerald-500/15 border border-emerald-400/60 hover:bg-emerald-500/25 text-emerald-300 flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <LocateFixed className="w-3 h-3 shrink-0" />
              <span>Player</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {/* Zoom Controls */}
            <div className="flex items-center bg-[#14181F] border border-[#2A3342] shrink-0">
              <button
                type="button"
                onClick={() => jumpCamera(camRef.current.x, camRef.current.z, Math.max(3, camRef.current.zoom * 0.78))}
                className="p-1.5 hover:text-amber-400 text-slate-300"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-[11px] font-mono-tabular text-slate-300">
                {Math.round(camHud.zoom)}px
              </span>
              <button
                type="button"
                onClick={() => jumpCamera(camRef.current.x, camRef.current.z, Math.min(28, camRef.current.zoom * 1.28))}
                className="p-1.5 hover:text-amber-400 text-slate-300"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Quick Regenerate */}
            {onRegenerateMap && (
              <button
                type="button"
                onClick={() => setRegenOpen((v) => !v)}
                className={`px-2.5 py-1.5 text-[11px] font-mono-tabular border flex items-center gap-1.5 whitespace-nowrap ${
                  regenOpen
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-[#14181F] border-[#2A3342] hover:border-amber-400 text-slate-200'
                }`}
                title={isId ? 'Regenerate peta cepat (seed/preset/relief)' : 'Quick regenerate map (seed/preset/relief)'}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Regenerate</span>
              </button>
            )}

            {/* Primary CTA: Test in 2.5D syncing exact camera position */}
            <button
              type="button"
              onClick={() => {
                soundFX.playStep();
                onTestIn3D({ x: camRef.current.x, z: camRef.current.z });
              }}
              className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-xs border border-emerald-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{isId ? 'Uji di Dunia 2.5D [B]' : 'Test in 2.5D World [B]'}</span>
            </button>
          </div>
        </div>

        {/* Panel Regenerate (flow — memadat di bawah header, bukan mengambang) */}
        {regenOpen && onRegenerateMap && (
          <div className="border-b border-[#242C38] bg-[#0D1016]/95 px-3 py-2.5 flex flex-wrap items-end gap-x-4 gap-y-2 text-[11px] shrink-0">
            <div>
              <div className="flex justify-between text-[10px] font-mono text-slate-400 mb-1">
                <span>Seed</span>
                <span className="text-amber-300">{regenSeed}</span>
              </div>
              <input
                type="range"
                min={0}
                max={99999}
                step={1}
                value={regenSeed}
                onChange={(e) => setRegenSeed(Number(e.target.value))}
                className="w-40 accent-amber-400"
              />
            </div>
            <div>
              <div className="text-[10px] font-mono text-slate-400 mb-1">Preset Terrain</div>
              <select
                value={regenPreset}
                onChange={(e) => setRegenPreset(e.target.value)}
                className="bg-[#0b0e14] border border-[#263145] px-1.5 py-1 text-slate-200 focus:outline-none focus:border-amber-400"
              >
                <option value="balanced">Balanced</option>
                <option value="highlands">Highlands</option>
                <option value="archipelago">Archipelago</option>
                <option value="river_valley">River Valley</option>
                <option value="flat_sandbox">Flat Sandbox</option>
              </select>
            </div>
            <div>
              <div className="flex justify-between text-[10px] font-mono text-slate-400 mb-1">
                <span>Relief</span>
                <span className="text-amber-300">{regenRelief.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={1.8}
                step={0.05}
                value={regenRelief}
                onChange={(e) => setRegenRelief(Number(e.target.value))}
                className="w-36 accent-amber-400"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                soundFX.playCraft();
                onRegenerateMap({ seed: regenSeed, preset: regenPreset, relief: regenRelief });
                setRegenOpen(false);
              }}
              className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-[11px] flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Regenerate Sekarang
            </button>
            <button
              type="button"
              onClick={() => setRegenOpen(false)}
              className="p-1 text-slate-400 hover:text-white"
              title={isId ? 'Tutup' : 'Close'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Full-bleed Interactive 2D Canvas */}
        <div ref={containerRef} className="flex-1 relative overflow-hidden">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            onContextMenu={(e) => e.preventDefault()}
            className={`block w-full h-full ${
              tool === 'select' ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
            }`}
          />

          {/* Pending Cave Stamp Banner */}
          {tool === 'cave' && pendingCaveDraft && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 bg-indigo-950/95 border border-indigo-400 px-3.5 py-2 flex items-center gap-3 text-xs font-mono-tabular">
              <span className="text-indigo-200">
                {isId
                  ? `Klik peta 2D untuk menempel gua "${pendingCaveDraft.name}" (Esc batal)`
                  : `Click 2D map to stamp cave "${pendingCaveDraft.name}" (Esc cancel)`}
              </span>
              <button
                type="button"
                onClick={() => setPendingCaveDraft(null)}
                className="px-2 py-0.5 bg-indigo-500/20 border border-indigo-400 text-indigo-200 hover:bg-indigo-500 hover:text-slate-950"
              >
                {isId ? 'Batal' : 'Cancel'}
              </button>
            </div>
          )}

          {/* Scenario NPC Legend & Info (where the NPCs are + focus to them) */}
          {scenarioNpcs.length > 0 && (
            <div className="absolute left-2 top-2 z-10 min-w-[240px] max-w-[320px] bg-[#0B0D10]/90 border border-violet-800/60 rounded px-3 py-2 space-y-1">
              <div className="text-[10px] font-mono uppercase tracking-wider text-violet-300">
                NPC Skenario ({scenarioNpcs.length})
              </div>
              {scenarioNpcs.map((n) => (
                <div key={n.id} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-200 truncate flex items-center gap-1.5">
                    <span className="w-2 h-2 rotate-45 bg-violet-400 shrink-0" />
                    {n.labelId || n.labelEn || n.id}
                  </span>
                  <span className="font-mono text-slate-500 shrink-0">
                    ({Math.round(n.x)}, {Math.round(n.z)})
                  </span>
                  <button
                    type="button"
                    onClick={() => jumpCamera(n.x, n.z, 8)}
                    className="px-1.5 py-0.5 text-[10px] bg-violet-500/20 border border-violet-500/60 text-violet-200 hover:bg-violet-500 hover:text-slate-950 shrink-0"
                    title="Fokuskan kamera ke NPC ini"
                  >
                    Fokus
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Subtle Bottom-Left Hint */}
          <div className="absolute bottom-2 left-2 pointer-events-none bg-[#0B0D10]/85 border border-[#242C38] px-2.5 py-1 text-[10px] font-mono-tabular text-slate-400">
            {isId
              ? 'Scroll: Zoom · Klik Kanan/Tengah/WASD: Geser Peta · R: Putar · Del: Hapus · Crosshair Kuning = Posisi Kamera 2.5D'
              : 'Scroll: Zoom · Right/Middle/WASD: Pan · R: Rotate · Del: Delete · Amber Crosshair = 2.5D Camera Sync'}
          </div>

          {/* Elevasi Legend (rendah gelap → tinggi terang) */}
          {(() => {
            const legendEco = getPlanetEcosystem(worldMap.ecosystem);
            const [darkEnd, lightEnd] = terrainGradientEnds(legendEco);
            const grad = `linear-gradient(to right, ${darkEnd}, ${lightEnd})`;
            return (
              <div className="absolute bottom-2 right-2 pointer-events-none bg-[#0B0D10]/85 border border-[#242C38] px-2.5 py-1.5 text-[10px] font-mono-tabular text-slate-400">
                <div className="text-[9px] uppercase tracking-wider text-slate-500">
                  {isId ? 'Elevasi' : 'Elevation'}
                </div>
                <div className="flex items-center gap-1.5 mt-1">
                  <span>{isId ? 'Rendah' : 'Low'} 0</span>
                  <div className="w-20 h-2" style={{ background: grad }} />
                  <span>255 {isId ? 'Tinggi' : 'High'}</span>
                </div>
                <div className="text-[9px] text-slate-500 mt-0.5">
                  {isId ? 'Gelap = rendah · Terang = tinggi' : 'Dark = low · Bright = high'}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Bottom Status Telemetry Bar */}
        <div className="h-7 bg-[#0D1016] border-t border-[#242C38] px-3 flex items-center justify-between text-[11px] font-mono-tabular text-slate-400 shrink-0">
          <div className="flex items-center gap-3">
            <span>
              {isId ? 'Kursor' : 'Cursor'}:{' '}
              <strong className="text-amber-300">
                [{hoverTile ? `${hoverTile.x}, ${hoverTile.z}` : '—'}]
              </strong>
            </span>
            {hoverTile && (
              <>
                <span>
                  H=<strong className="text-sky-300">{Math.round(hoverTile.height)}</strong>
                </span>
                <span className="text-slate-300">
                  {hoverTile.material === 'rock' ||
                  hoverTile.material === 'sand' ||
                  hoverTile.material === 'sandPath' ||
                  hoverTile.material === 'shore'
                    ? isId
                      ? 'tanah'
                      : 'land'
                    : hoverTile.material}
                </span>
                {hoverTile.propId !== 'none' && (
                  <span className="text-emerald-300">· {hoverTile.propId}</span>
                )}
              </>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span>
              {isId ? 'Kamera' : 'Center'}:{' '}
              <strong className="text-amber-300">
                [{camHud.x}, {camHud.z}]
              </strong>
            </span>
            <span className="hidden md:inline text-slate-500">
              {worldMap.roads.length} {isId ? 'Jalan' : 'Roads'} · {customCaveCount}{' '}
              {isId ? 'Gua' : 'Caves'} · {placedObjCount} {isId ? 'Objek' : 'Objects'} ·{' '}
              <span className="text-cyan-400">{livingActorCount} {isId ? 'Hidup' : 'Living'}</span> ·{' '}
              {heightOverrideCount}H · {scatterCount}P
            </span>
          </div>
        </div>
      </main>

      {/* Right Contextual Inspector Panel */}
      <aside className="w-[322px] shrink-0 bg-[#0D1016] border-l border-[#242C38] flex flex-col overflow-hidden z-10">
        <div className="px-3.5 py-2.5 border-b border-[#242C38] flex items-center justify-between bg-[#11151D]">
          <div>
            <div className="text-xs font-display font-bold text-amber-400">
              {tool === 'select'
                ? isId
                  ? 'Pilih, Geser & Hapus [V]'
                  : 'Select, Drag & Delete [V]'
                : tool === 'height'
                ? isId
                  ? 'Kuas Heightmap [H]'
                  : 'Heightmap Brush [H]'
                : tool === 'road'
                ? isId
                  ? 'Gambar Jalan & Utilitas [L]'
                  : 'Road & Utility Line [L]'
                : tool === 'water'
                ? isId
                  ? 'Sistem Air (Sungai/Danau/Laut) [U]'
                  : 'Water System (River/Lake/Sea) [U]'
                : tool === 'cave'
                ? isId
                  ? 'Tempel Gua Grayscale [C]'
                  : 'Stamp Painted Cave [C]'
                : tool === 'object'
                ? isId
                  ? 'Tempel Objek 3D [O]'
                  : 'Stamp 3D Object [O]'
                : tool === 'actor'
                ? isId
                  ? 'Objek Hidup & Role AI [N]'
                  : 'Living Actors & AI Role [N]'
                : isId
                ? 'Random Fill Batu & Vegetasi [F]'
                : 'Random Fill Rocks & Flora [F]'}
            </div>
            <div className="text-[10px] font-mono-tabular text-slate-400">
              {isId ? 'Edit langsung pada peta aktif' : 'Direct editing on live world map'}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
          {/* ============ SELECT INSPECTOR ============ */}
          {tool === 'select' && (
            <>
              {!selection && (
                <div className="p-2.5 bg-[#14181F] border border-[#242C38] text-[11px] text-slate-300 leading-relaxed space-y-1">
                  <p>
                    {isId
                      ? '• Klik bangunan, objek hidup, titik rute AI, gua, atau jalan di peta untuk memilih.'
                      : '• Click any building, living actor, AI waypoint, cave, or road on the map to select.'}
                  </p>
                  <p>
                    {isId
                      ? '• Klik & geser (drag) untuk memindahkan posisi atau titik patroli secara langsung.'
                      : '• Click & drag to reposition entities or patrol waypoints immediately.'}
                  </p>
                  <p>
                    {isId
                      ? '• Drag area kosong untuk menggeser (pan) kamera peta.'
                      : '• Drag empty terrain to pan the map.'}
                  </p>
                </div>
              )}

              {selectedActor && renderSelectedActorInspector()}

              {selectedObject && (
                <div className="p-2.5 bg-amber-500/10 border border-amber-400/60 space-y-2">
                  <div className="flex items-center gap-2">
                    <BakedObjIcon
                      objectId={selectedObject.objectId}
                      size={44}
                      catalogVersion={catalogVersion}
                      className="border-amber-400/70"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="font-display font-bold text-amber-300 truncate">
                        {OBJECT_DATABASE.find((m) => m.id === selectedObject.objectId)?.[
                          isId ? 'nameId' : 'nameEn'
                        ] ?? selectedObject.objectId}
                      </div>
                      <div className="font-mono-tabular text-[10px] text-slate-300">
                        [{selectedObject.x}, {selectedObject.z}]
                      </div>
                    </div>
                  </div>

                  {/* Placement tuning: scale + vertical offset */}
                  <div className="space-y-2 pt-1">
                    <div>
                      <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-300">
                        <span>{isId ? 'Skala' : 'Scale'}</span>
                        <span className="text-amber-300">{(selectedObject.scale ?? 1).toFixed(2)}×</span>
                      </div>
                      <input
                        type="range"
                        min={0.25}
                        max={3}
                        step={0.05}
                        value={selectedObject.scale ?? 1}
                        onChange={(e) => {
                          const scale = parseFloat(e.target.value);
                          onChangeWorldMap((prev) => ({
                            ...prev,
                            placedObjects: (prev.placedObjects ?? []).map((o) =>
                              o.id === selectedObject.id ? { ...o, scale } : o
                            ),
                          }));
                        }}
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-300">
                        <span>{isId ? 'Offset Z (tinggi)' : 'Z Offset (height)'}</span>
                        <span className="text-amber-300">{(selectedObject.yOffset ?? 0).toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={-2}
                        max={3}
                        step={0.05}
                        value={selectedObject.yOffset ?? 0}
                        onChange={(e) => {
                          const yOffset = parseFloat(e.target.value);
                          onChangeWorldMap((prev) => ({
                            ...prev,
                            placedObjects: (prev.placedObjects ?? []).map((o) =>
                              o.id === selectedObject.id ? { ...o, yOffset } : o
                            ),
                          }));
                        }}
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-300">
                        <span>{isId ? 'Rotasi (bebas)' : 'Rotation (free)'}</span>
                        <span className="text-amber-300">{radToDeg(selectedObject.rotY)}°</span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={1}
                        value={radToDeg(selectedObject.rotY)}
                        onChange={(e) => {
                          const rotY = (parseFloat(e.target.value) * Math.PI) / 180;
                          onChangeWorldMap((prev) => ({
                            ...prev,
                            placedObjects: (prev.placedObjects ?? []).map((o) =>
                              o.id === selectedObject.id ? { ...o, rotY } : o
                            ),
                          }));
                        }}
                        className="w-full accent-amber-400"
                      />
                      <div className="flex items-center justify-between text-[9px] font-mono-tabular text-slate-500">
                        <span>-180°</span>
                        <span>{isId ? 'tahan Shift untuk presisi? (step 1°)' : 'drag for arbitrary angle (1° steps)'}</span>
                        <span>180°</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onChangeWorldMap((prev) => ({
                            ...prev,
                            placedObjects: (prev.placedObjects ?? []).map((o) =>
                              o.id === selectedObject.id ? { ...o, scale: 1, yOffset: 0 } : o
                            ),
                          }))
                        }
                        className="py-1 bg-[#14181F] border border-[#2D3643] hover:border-slate-400 text-slate-300 text-[10px] font-mono-tabular"
                      >
                        {isId ? 'Reset Penempatan' : 'Reset Placement'}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handleRotateSelectedOrStamp}
                      className="py-1.5 bg-[#14181F] border border-[#2D3643] hover:border-amber-400 text-slate-200 flex items-center justify-center gap-1"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>{isId ? 'Putar 90° [R]' : 'Rotate [R]'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteSelection}
                      className="py-1.5 bg-red-500/15 border border-red-400/70 hover:bg-red-500 hover:text-slate-950 text-red-300 flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isId ? 'Hapus [Del]' : 'Delete [Del]'}</span>
                    </button>
                  </div>
                </div>
              )}

              {selectedCave && (
                <div className="p-2.5 bg-indigo-500/10 border border-indigo-400/60 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-indigo-200">{selectedCave.name}</span>
                    <span className="font-mono-tabular text-[10px] text-slate-300">
                      [{selectedCave.originX}, {selectedCave.originZ}]
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCave(selectedCave);
                        setCavePainterOpen(true);
                      }}
                      className="py-1.5 bg-indigo-500/20 border border-indigo-400 text-indigo-200 hover:bg-indigo-500 hover:text-slate-950 flex items-center justify-center gap-1"
                    >
                      <Paintbrush className="w-3.5 h-3.5" />
                      <span>{isId ? 'Edit Painter' : 'Edit Painter'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteSelection}
                      className="py-1.5 bg-red-500/15 border border-red-400/70 hover:bg-red-500 hover:text-slate-950 text-red-300 flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isId ? 'Hapus [Del]' : 'Delete'}</span>
                    </button>
                  </div>
                </div>
              )}

              {selectedRoad && (
                <div className="p-2.5 bg-amber-500/10 border border-amber-400/60 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-amber-300 truncate">
                      {selectedRoad.name}
                    </span>
                    <span className="font-mono-tabular text-[10px] text-slate-300">
                      {selectedRoad.points.length} pts
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-300">
                    {isId
                      ? 'Drag titik kuning pada garis jalan untuk mengubah belokan secara langsung.'
                      : 'Drag yellow vertex handles on the map to reshape the road live.'}
                  </p>
                  <button
                    type="button"
                    onClick={handleDeleteSelection}
                    className="w-full py-1.5 bg-red-500/15 border border-red-400/70 hover:bg-red-500 hover:text-slate-950 text-red-300 flex items-center justify-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isId ? 'Hapus Jalan [Del]' : 'Delete Road [Del]'}</span>
                  </button>
                </div>
              )}

              {/* Living Actors Outliner */}
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-mono-tabular text-cyan-400 uppercase">
                  {isId ? `Objek Hidup + AI (${livingActorCount})` : `Living Actors (${livingActorCount})`}
                </div>
                {livingActorCount === 0 ? (
                  <div className="text-[11px] text-slate-500 italic">
                    {isId ? 'Belum ada objek hidup. Pilih alat Hidup [N].' : 'No living actors yet. Use Living [N].'}
                  </div>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                    {(worldMap.livingActors ?? []).map((a) => {
                      const isSel = selection?.kind === 'actor' && selection.id === a.id;
                      const mInfo = LIVING_MODE_LABELS[a.plan?.mode ?? 'patrol_pingpong'];
                      return (
                        <div
                          key={a.id}
                          onClick={() => {
                            setSelection({ kind: 'actor', id: a.id });
                            setAiErrorText(null);
                            jumpCamera(a.x, a.z);
                          }}
                          className={`px-2 py-1 border flex items-center gap-2 cursor-pointer ${
                            isSel
                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                              : 'bg-[#14181F] border-[#242C38] hover:border-cyan-400/60 text-slate-300'
                          }`}
                        >
                          <BakedObjIcon objectId={a.objectId} size={28} catalogVersion={catalogVersion} />
                          <div className="flex-1 min-w-0">
                            <div className="truncate font-semibold text-[11px]">{a.name}</div>
                            <div className="text-[9px] font-mono-tabular truncate" style={{ color: mInfo?.color }}>
                              {isId ? mInfo?.id : mInfo?.en} · [{a.x},{a.z}]
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Quick Object / Cave / Road Outliner */}
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-mono-tabular text-slate-400 uppercase">
                  {isId ? `Objek Ditempel (${placedObjCount})` : `Placed Objects (${placedObjCount})`}
                </div>
                {placedObjCount === 0 ? (
                  <div className="text-[11px] text-slate-500 italic">
                    {isId ? 'Belum ada objek kustom. Pilih alat Objek [O].' : 'No custom objects yet.'}
                  </div>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                    {(worldMap.placedObjects ?? []).map((o) => {
                      const meta = OBJECT_DATABASE.find((m) => m.id === o.objectId);
                      const isSel = selection?.kind === 'object' && selection.id === o.id;
                      return (
                        <div
                          key={o.id}
                          onClick={() => {
                            setSelection({ kind: 'object', id: o.id });
                            jumpCamera(o.x, o.z);
                          }}
                          className={`px-2 py-1 border flex items-center gap-2 cursor-pointer ${
                            isSel
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                              : 'bg-[#14181F] border-[#242C38] hover:border-slate-500 text-slate-300'
                          }`}
                        >
                          <BakedObjIcon objectId={o.objectId} size={26} catalogVersion={catalogVersion} />
                          <span className="truncate flex-1">{meta ? (isId ? meta.nameId : meta.nameEn) : o.objectId}</span>
                          <span className="font-mono-tabular text-[10px] text-slate-400">
                            [{o.x},{o.z}]
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {/* ============ HEIGHTMAP BRUSH INSPECTOR ============ */}
          {tool === 'height' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['raise', isId ? `Naik (+${heightStep})` : `Raise (+${heightStep})`],
                    ['lower', isId ? `Turun (-${heightStep})` : `Lower (-${heightStep})`],
                    ['set', isId ? 'Set Tinggi' : 'Set Level'],
                    ['flatten', isId ? 'Ratakan (Sampel)' : 'Flatten (Sample)'],
                    ['reset', isId ? 'Hapus Edit' : 'Reset Brush'],
                  ] as [HeightBrushMode, string][]
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setHeightMode(m)}
                    className={`px-2 py-1.5 text-[11px] font-mono-tabular border ${
                      heightMode === m
                        ? 'bg-sky-500 text-slate-950 border-sky-300 font-bold'
                        : 'bg-[#14181F] text-slate-300 border-[#262F3D] hover:border-sky-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {(heightMode === 'raise' || heightMode === 'lower') && (
                <div className="space-y-1">
                  <div className="flex justify-between font-mono-tabular text-[11px]">
                    <span className="text-slate-400">{isId ? 'Kekuatan Kuas' : 'Brush Strength'}</span>
                    <span className="text-sky-300 font-bold">±{heightStep} / 255</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={48}
                    step={2}
                    value={heightStep}
                    onChange={(e) => setHeightStep(Number(e.target.value))}
                    className="w-full accent-sky-400"
                  />
                </div>
              )}

              {heightMode === 'set' && (
                <div className="space-y-1">
                  <div className="flex justify-between font-mono-tabular text-[11px]">
                    <span className="text-slate-400">{isId ? 'Target Ketinggian' : 'Target Height'}</span>
                    <span className="text-sky-300 font-bold">Level {heightTarget} (0–255)</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={255}
                    step={1}
                    value={heightTarget}
                    onChange={(e) => setHeightTarget(Number(e.target.value))}
                    className="w-full accent-sky-400"
                  />
                </div>
              )}

              {heightMode === 'flatten' && (
                <div className="p-2 bg-[#14181F] border border-sky-500/40 text-[11px] font-mono-tabular text-sky-200">
                  {isId
                    ? `Target sampel terakhir: Level ${flattenSampleHeight} / 255 (klik tile awal untuk menyampel ketinggian baru).`
                    : `Last sampled target: Level ${flattenSampleHeight} / 255 (click starting tile to sample elevation).`}
                </div>
              )}

              <div className="space-y-1">
                <div className="flex justify-between font-mono-tabular text-[11px]">
                  <span className="text-slate-400">{isId ? 'Radius Kuas' : 'Brush Radius'}</span>
                  <span className="text-amber-300 font-bold">{heightRadius} tile</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={12}
                  step={1}
                  value={heightRadius}
                  onChange={(e) => setHeightRadius(Number(e.target.value))}
                  className="w-full accent-amber-400"
                />
              </div>

              <div className="p-2.5 bg-[#14181F] border border-[#242C38] text-[11px] text-slate-400">
                {isId
                  ? 'Kuas memakai falloff halus pada skala elevasi 0–255: 0–32 dataran rendah/pantai, 64 dataran utama, 96–160 perbukitan, 192–255 tebing curam.'
                  : 'Brush applies smooth falloff on the 0–255 scale: 0–32 shore/basin, 64 flat ground, 96–160 hills, 192–255 steep cliffs.'}
              </div>

              {heightOverrideCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeWorldMap((prev) => ({ ...prev, heightOverrides: {} }));
                    onNotify(isId ? 'Semua edit heightmap direset.' : 'Cleared all heightmap overrides.');
                  }}
                  className="w-full py-1.5 bg-red-500/15 border border-red-400/60 hover:bg-red-500 hover:text-slate-950 text-red-300 text-[11px] font-mono-tabular"
                >
                  {isId ? `Reset Semua Heightmap (${heightOverrideCount})` : `Clear All Height Edits (${heightOverrideCount})`}
                </button>
              )}
            </div>
          )}

          {/* ============ ROAD BUILDER INSPECTOR ============ */}
          {/* Tampil saat tool Jalan aktif ATAU saat jalan terpilih (agar properti
              jalan eksisting tetap bisa diedit). */}
          {(tool === 'road' || selection?.kind === 'road') && (
            <div className="space-y-3">
              {/* Draft Controls (hanya saat menggambar baru, bukan edit jalan ada) */}
              {!selectedRoad && (
              <div className="p-2.5 bg-[#14181F] border border-[#2A3342] space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                  <span className="text-slate-300">
                    {isId ? 'Titik Garis Draft:' : 'Draft Vertices:'}
                  </span>
                  <span className="text-amber-300 font-bold">{draftPoints.length}</span>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={draftPoints.length < 2}
                    onClick={commitDraftRoad}
                    className="flex-1 py-1.5 bg-emerald-500 disabled:opacity-40 text-slate-950 font-display font-bold text-[11px] flex items-center justify-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isId ? 'Bangun [Enter]' : 'Build [Enter]'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={draftPoints.length === 0}
                    onClick={() => setDraftPoints((p) => p.slice(0, -1))}
                    className="px-2 py-1.5 bg-[#0D1016] border border-[#2D3643] disabled:opacity-40 text-slate-300"
                    title="Undo"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={draftPoints.length === 0}
                    onClick={() => setDraftPoints([])}
                    className="px-2 py-1.5 bg-[#0D1016] border border-[#2D3643] disabled:opacity-40 text-red-300"
                    title="Clear"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              )}

              {/* Road Types */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono-tabular text-slate-400">
                  {isId ? 'Jenis Jalan' : 'Road Preset'}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(ROAD_TYPE_META) as RoadType[]).map((rt) => (
                    <button
                      key={rt}
                      type="button"
                      onClick={() => updateRoadType(rt)}
                      className={`px-2 py-1.5 text-[11px] text-left border ${
                        activeRoadType === rt
                          ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                          : 'bg-[#14181F] text-slate-300 border-[#262F3D] hover:border-amber-400'
                      }`}
                    >
                      {isId ? ROAD_TYPE_META[rt].labelId : ROAD_TYPE_META[rt].labelEn}
                    </button>
                  ))}
                </div>
              </div>

              {/* Width & Pole Spacing */}
              <div className="space-y-2 bg-[#14181F] border border-[#242C38] p-2.5">
                <div>
                  <div className="flex justify-between text-[11px] font-mono-tabular">
                    <span className="text-slate-400">{isId ? 'Lebar Jalan' : 'Width'}</span>
                    <span className="text-amber-300">{activeRoadParams.width} tile</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={5}
                    step={1}
                    value={activeRoadParams.width}
                    onChange={(e) => updateRoadParams({ width: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </div>

                <label className="flex items-center justify-between text-[11px] cursor-pointer">
                  <span>{isId ? 'Tiang Listrik Otomatis' : 'Auto Power Poles'}</span>
                  <input
                    type="checkbox"
                    checked={activeRoadParams.hasPowerPoles}
                    onChange={(e) => updateRoadParams({ hasPowerPoles: e.target.checked })}
                    className="accent-amber-400"
                  />
                </label>

                {activeRoadParams.hasPowerPoles && (
                  <>
                    <div>
                      <div className="flex justify-between text-[11px] font-mono-tabular">
                        <span className="text-slate-400">{isId ? 'Jarak Tiang' : 'Pole Spacing'}</span>
                        <span className="text-amber-300">{activeRoadParams.poleSpacing}m</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={15}
                        step={1}
                        value={activeRoadParams.poleSpacing}
                        onChange={(e) => updateRoadParams({ poleSpacing: Number(e.target.value) })}
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <label className="flex items-center justify-between text-[11px] cursor-pointer">
                      <span>{isId ? 'Kabel Listrik Gantung' : 'Catenary Cables'}</span>
                      <input
                        type="checkbox"
                        checked={activeRoadParams.hasCatenaryWires}
                        onChange={(e) => updateRoadParams({ hasCatenaryWires: e.target.checked })}
                        className="accent-amber-400"
                      />
                    </label>
                  </>
                )}

                <label className="flex items-center justify-between text-[11px] cursor-pointer">
                  <span>{isId ? 'Pipa Samping Jalan' : 'Side Utility Pipes'}</span>
                  <input
                    type="checkbox"
                    checked={activeRoadParams.hasSidePipes}
                    onChange={(e) => updateRoadParams({ hasSidePipes: e.target.checked })}
                    className="accent-amber-400"
                  />
                </label>

                <label className="flex items-center justify-between text-[11px] cursor-pointer">
                  <span>{isId ? 'Lampu Jalan / Tambang' : 'Street / Mine Lamps'}</span>
                  <input
                    type="checkbox"
                    checked={activeRoadParams.hasStreetLights}
                    onChange={(e) => updateRoadParams({ hasStreetLights: e.target.checked })}
                    className="accent-amber-400"
                  />
                </label>

                <label className="flex items-center justify-between text-[11px] cursor-pointer">
                  <span>{isId ? 'Bollard Pengaman' : 'Safety Bollards'}</span>
                  <input
                    type="checkbox"
                    checked={activeRoadParams.hasGuardRails}
                    onChange={(e) => updateRoadParams({ hasGuardRails: e.target.checked })}
                    className="accent-amber-400"
                  />
                </label>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-slate-400">{isId ? 'Sisi Utilitas' : 'Utility Side'}</span>
                  <div className="flex gap-1">
                    {(['left', 'right', 'both'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        onClick={() => updateRoadParams({ utilitySide: side })}
                        className={`px-2 py-0.5 text-[10px] font-mono-tabular border ${
                          activeRoadParams.utilitySide === side
                            ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                            : 'bg-[#0D1016] text-slate-300 border-[#2D3643]'
                        }`}
                      >
                        {side === 'left'
                          ? isId
                            ? 'Kiri'
                            : 'L'
                          : side === 'right'
                          ? isId
                            ? 'Kanan'
                            : 'R'
                          : isId
                          ? '2 Sisi'
                          : 'Both'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Existing Roads List */}
              <div className="space-y-1">
                <div className="text-[11px] font-mono-tabular text-slate-400">
                  {isId ? `Daftar Jalan (${worldMap.roads.length})` : `Roads (${worldMap.roads.length})`}
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                  {worldMap.roads.map((r) => {
                    const isSel = selection?.kind === 'road' && selection.id === r.id;
                    return (
                      <div
                        key={r.id}
                        className={`px-2 py-1 border flex items-center justify-between gap-1 ${
                          isSel
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-[#14181F] border-[#242C38] text-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelection({ kind: 'road', id: r.id });
                            const mid = r.points[Math.floor(r.points.length / 2)];
                            if (mid) jumpCamera(mid.x, mid.z);
                          }}
                          className="truncate text-left flex-1 text-[11px]"
                        >
                          {r.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onChangeWorldMap((prev) => ({
                              ...prev,
                              roads: prev.roads.filter((item) => item.id !== r.id),
                            }));
                            if (isSel) setSelection(null);
                          }}
                          className="text-slate-400 hover:text-red-400 p-0.5"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ============ CAVE PAINTER & STAMP INSPECTOR ============ */}
          {tool === 'cave' && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  setEditingCave(null);
                  setCavePainterOpen(true);
                }}
                className="w-full py-2.5 bg-indigo-500 hover:bg-indigo-400 text-slate-950 font-display font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Paintbrush className="w-4 h-4" />
                <span>{isId ? '+ Gambar Gua Baru (0–255)' : '+ Paint New Cave (0–255)'}</span>
              </button>

              <div className="p-2.5 bg-[#14181F] border border-[#242C38] text-[11px] text-slate-400 leading-relaxed">
                {isId
                  ? 'Lukis kedalaman grayscale 0–255 (128 = sejajar luar, <128 = turun ke bawah tanah, putih 255 di tengah = tiang batu) + titik kuning Enter/Exit, lalu klik di peta 2D untuk menempelkannya!'
                  : 'Paint 0–255 grayscale depth (128 = surface level, <128 = sunken, enclosed white 255 = stone pillar) + yellow portals, then click the 2D map to stamp!'}
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-mono-tabular text-slate-400">
                  {isId ? `Gua Kustom di Peta (${customCaveCount})` : `Placed Custom Caves (${customCaveCount})`}
                </div>
                {customCaveCount === 0 ? (
                  <div className="text-[11px] text-slate-500 italic">
                    {isId ? 'Belum ada gua kustom ditempel.' : 'No custom caves stamped yet.'}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {(worldMap.caves ?? []).map((cave) => {
                      const isSel = selection?.kind === 'cave' && selection.id === cave.id;
                      return (
                        <div
                          key={cave.id}
                          className={`p-2 border space-y-1.5 ${
                            isSel
                              ? 'bg-indigo-500/20 border-indigo-400'
                              : 'bg-[#14181F] border-[#242C38]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => {
                                setSelection({ kind: 'cave', id: cave.id });
                                jumpCamera(cave.originX, cave.originZ, 10);
                              }}
                              className="font-display font-bold text-indigo-200 hover:underline truncate"
                            >
                              {cave.name}
                            </button>
                            <span className="font-mono-tabular text-[10px] text-slate-400">
                              [{cave.originX},{cave.originZ}]
                            </span>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCave(cave);
                                setCavePainterOpen(true);
                              }}
                              className="flex-1 py-1 bg-[#0D1016] border border-indigo-400/50 hover:border-indigo-300 text-indigo-200 text-[10px] font-mono-tabular"
                            >
                              {isId ? 'Edit Painter' : 'Edit Painter'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onChangeWorldMap((prev) => ({
                                  ...prev,
                                  caves: (prev.caves ?? []).filter((c) => c.id !== cave.id),
                                }));
                                if (isSel) setSelection(null);
                              }}
                              className="px-2 py-1 bg-red-500/15 border border-red-400/50 text-red-300 hover:bg-red-500 hover:text-slate-950"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ============ OBJECT STAMP INSPECTOR ============ */}
          {tool === 'object' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-1">
                {PLACEABLE_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setObjCat(c.id);
                      const first = OBJECT_DATABASE.find((o) => o.category === c.id);
                      setStampObjectId(first ? first.id : '');
                    }}
                    className={`py-1.5 text-[10px] font-mono-tabular border ${
                      objCat === c.id
                        ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                        : 'bg-[#14181F] text-slate-300 border-[#262F3D]'
                    }`}
                  >
                    {isId ? c.labelId : c.labelEn}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between bg-[#14181F] border border-[#242C38] px-2.5 py-1.5">
                <span className="text-[11px] text-slate-400">{isId ? 'Rotasi Tempel:' : 'Stamp Rotation:'}</span>
                <button
                  type="button"
                  onClick={() => setStampRotIdx((r) => (r + 1) % 4)}
                  className="px-2 py-0.5 bg-amber-500/20 border border-amber-400/70 text-amber-300 font-mono-tabular text-[11px] flex items-center gap-1"
                >
                  <RotateCw className="w-3 h-3" />
                  <span>{stampRotIdx * 90}° [R]</span>
                </button>
              </div>

              <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                {placeableObjects.length === 0 ? (
                  <div className="p-2.5 bg-[#14181F] border border-[#242C38] text-[11px] text-slate-400 italic">
                    {isId
                      ? 'Belum ada aset pada kategori ini di proyek. Buat aset dulu di Studio Aset 3D V4 atau lewat AI Director!'
                      : 'No project assets in this category yet. Create one in Studio 3D V4 or via AI Director!'}
                  </div>
                ) : (
                  placeableObjects.map((obj) => {
                    const active = stampObjectId === obj.id;
                    return (
                      <button
                        key={obj.id}
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          setStampObjectId(obj.id);
                        }}
                        className={`w-full p-1.5 text-left border flex items-center gap-2.5 transition-colors ${
                          active
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-[#14181F] border-[#242C38] hover:border-slate-500 text-slate-200'
                        }`}
                      >
                        <BakedObjIcon
                          objectId={obj.id}
                          size={44}
                          catalogVersion={catalogVersion}
                          className={active ? 'border-amber-400/80' : ''}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-display font-semibold text-xs truncate">
                            {isId ? obj.nameId : obj.nameEn}
                          </div>
                          <div className="text-[10px] font-mono-tabular text-slate-400 truncate">
                            V4 · {obj.approxVoxels} poly · {obj.category}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ============ LIVING ACTOR + AI ROLE INSPECTOR ============ */}
          {tool === 'actor' && (
            <div className="space-y-3">
              {/* Filter Tabs */}
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    ['all', isId ? 'Semua' : 'All'],
                    ['character', isId ? 'Karakter' : 'Char'],
                    ['fauna', isId ? 'Fauna' : 'Fauna'],
                    ['custom', isId ? 'Kustom' : 'Custom'],
                  ] as [LivingFilter, string][]
                ).map(([fid, label]) => (
                  <button
                    key={fid}
                    type="button"
                    onClick={() => setLivingFilter(fid)}
                    className={`py-1 text-[10px] font-mono-tabular border ${
                      livingFilter === fid
                        ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-bold'
                        : 'bg-[#14181F] text-slate-300 border-[#262F3D] hover:border-cyan-400/60'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Living Object Picker with 3D-Baked Icons */}
              <div className="space-y-1 max-h-[210px] overflow-y-auto pr-1">
                {livingCatalogObjects.length === 0 ? (
                  <div className="p-2.5 bg-[#14181F] border border-[#242C38] text-[11px] text-slate-400 italic">
                    {isId
                      ? 'Belum ada karakter/makhluk di proyek ini. Buat aset dulu di Studio Aset 3D V4 atau AI Director!'
                      : 'No project character/creature assets yet. Create one in Studio 3D V4 or AI Director!'}
                  </div>
                ) : (
                  livingCatalogObjects.map((obj) => {
                    const active = stampActorObjectId === obj.id;
                    const rk = obj.rigKind ?? inferRigKind(obj.category, obj.id);
                    const rkSpec = RIG_KIND_SPECS[rk];
                    return (
                      <button
                        key={obj.id}
                        type="button"
                        onClick={() => {
                          soundFX.playClick();
                          setStampActorObjectId(obj.id);
                        }}
                        className={`w-full p-1.5 text-left border flex items-center gap-2.5 transition-colors ${
                          active
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                            : 'bg-[#14181F] border-[#242C38] hover:border-cyan-400/60 text-slate-200'
                        }`}
                      >
                        <BakedObjIcon
                          objectId={obj.id}
                          size={44}
                          catalogVersion={catalogVersion}
                          className={active ? 'border-cyan-400' : ''}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-display font-semibold text-xs truncate">
                            {isId ? obj.nameId : obj.nameEn}
                          </div>
                          <div className="text-[10px] font-mono-tabular text-slate-400 truncate">
                            {obj.id.startsWith('custom_') ? '★ Studio · ' : ''}
                            {isId ? rkSpec.labelId : rkSpec.labelEn}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Name & AI Role Prompt before stamping */}
              <div className="p-2.5 bg-[#14181F] border border-cyan-500/40 space-y-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-mono-tabular text-slate-400 uppercase">
                    {isId ? 'Nama Aktor (Opsional)' : 'Actor Name (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={stampActorName}
                    onChange={(e) => setStampActorName(e.target.value)}
                    placeholder={isId ? 'mis. ROBOT 1, Penjaga Gerbang' : 'e.g. ROBOT 1, Gate Guard'}
                    className="w-full bg-[#090B0F] border border-[#2D3643] focus:border-cyan-400 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-mono-tabular text-cyan-300 uppercase">
                    {isId ? 'Role / Tugas (Teks Bebas untuk AI)' : 'AI Role / Behavior Prompt'}
                  </label>
                  <textarea
                    rows={2}
                    value={stampActorRole}
                    onChange={(e) => setStampActorRole(e.target.value)}
                    placeholder={
                      isId
                        ? 'Contoh: tugas menjaga koloni A, mondar-mandir di jalan...'
                        : 'Example: guard Colony A, patrol along the highway...'
                    }
                    className="w-full bg-[#090B0F] border border-[#2D3643] focus:border-cyan-400 p-1.5 text-[11px] text-slate-100 focus:outline-none resize-none"
                  />
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {ROLE_QUICK_PRESETS.map((p, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setStampActorRole(isId ? p.promptId : p.promptEn)}
                        className="px-1.5 py-0.5 bg-[#0D1016] border border-[#2A3444] hover:border-cyan-400 text-[9px] font-mono-tabular text-cyan-200"
                      >
                        {isId ? p.labelId : p.labelEn}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between text-[11px] cursor-pointer pt-0.5">
                  <span className="text-slate-300">
                    {isId ? 'AI susun rute otomatis saat klik peta' : 'Auto-compile AI role on map click'}
                  </span>
                  <input
                    type="checkbox"
                    checked={autoCompileAiRole}
                    onChange={(e) => setAutoCompileAiRole(e.target.checked)}
                    className="accent-cyan-400"
                  />
                </label>

                <div className="text-[10px] text-cyan-200/80 bg-cyan-950/40 border border-cyan-500/30 px-2 py-1 leading-snug">
                  {isId
                    ? 'Klik lokasi di peta 2D untuk menempatkan objek hidup ini. AI otomatis membuatkan rute & gerakan sesuai perintah!'
                    : 'Click anywhere on the 2D map to place this living actor. AI automatically creates its route & motion!'}
                </div>
              </div>

              {/* Active Selected Actor AI Inspector */}
              {selectedActor && renderSelectedActorInspector()}

              {/* Placed Living Actors Quick List */}
              {livingActorCount > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-mono-tabular text-slate-400 uppercase">
                    {isId ? `Aktor Hidup di Peta (${livingActorCount})` : `Placed Living Actors (${livingActorCount})`}
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                    {(worldMap.livingActors ?? []).map((a) => {
                      const isSel = selection?.kind === 'actor' && selection.id === a.id;
                      const mInfo = LIVING_MODE_LABELS[a.plan?.mode ?? 'patrol_pingpong'];
                      return (
                        <div
                          key={a.id}
                          onClick={() => {
                            setSelection({ kind: 'actor', id: a.id });
                            setAiErrorText(null);
                            jumpCamera(a.x, a.z);
                          }}
                          className={`px-2 py-1 border flex items-center gap-2 cursor-pointer ${
                            isSel
                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                              : 'bg-[#14181F] border-[#242C38] hover:border-cyan-400/60 text-slate-300'
                          }`}
                        >
                          <BakedObjIcon objectId={a.objectId} size={28} catalogVersion={catalogVersion} />
                          <div className="flex-1 min-w-0">
                            <div className="truncate font-semibold text-[11px]">{a.name}</div>
                            <div className="text-[9px] font-mono-tabular truncate" style={{ color: mInfo?.color }}>
                              {isId ? mInfo?.id : mInfo?.en} · [{a.x},{a.z}]
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ============ RANDOM FILL / SCATTER INSPECTOR ============ */}
          {tool === 'scatter' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setScatterErase(false)}
                  className={`py-1.5 text-[11px] font-mono-tabular border flex items-center justify-center gap-1 ${
                    !scatterErase
                      ? 'bg-emerald-500 text-slate-950 border-emerald-300 font-bold'
                      : 'bg-[#14181F] text-slate-300 border-[#262F3D]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isId ? 'Kuas Tabur' : 'Scatter Brush'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setScatterErase(true)}
                  className={`py-1.5 text-[11px] font-mono-tabular border flex items-center justify-center gap-1 ${
                    scatterErase
                      ? 'bg-red-500 text-slate-950 border-red-300 font-bold'
                      : 'bg-[#14181F] text-slate-300 border-[#262F3D]'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>{isId ? 'Hapus Prop' : 'Erase Props'}</span>
                </button>
              </div>

              <div className="space-y-2 bg-[#14181F] border border-[#242C38] p-2.5">
                <div>
                  <div className="flex justify-between text-[11px] font-mono-tabular">
                    <span className="text-slate-400">{isId ? 'Radius Kuas' : 'Brush Radius'}</span>
                    <span className="text-emerald-300">{scatterRadius} tile</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={14}
                    step={1}
                    value={scatterRadius}
                    onChange={(e) => setScatterRadius(Number(e.target.value))}
                    className="w-full accent-emerald-400"
                  />
                </div>
                {!scatterErase && (
                  <div>
                    <div className="flex justify-between text-[11px] font-mono-tabular">
                      <span className="text-slate-400">{isId ? 'Kepadatan Acak' : 'Random Density'}</span>
                      <span className="text-amber-300">{Math.round(scatterDensity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.08}
                      max={0.65}
                      step={0.02}
                      value={scatterDensity}
                      onChange={(e) => setScatterDensity(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                  </div>
                )}
              </div>

              {!scatterErase && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-mono-tabular text-slate-400">
                    {isId ? 'Aset Tabur Proyek (Flora/Batu/Prop):' : 'Project Scatter Assets (Flora/Rock/Prop):'}
                  </div>
                  {scatterOptions.length === 0 ? (
                    <div className="p-2.5 bg-[#14181F] border border-[#242C38] text-[11px] text-slate-400 italic">
                      {isId
                        ? 'Belum ada aset flora, batu, atau properti di proyek. Buat dulu di Studio 3D V4 atau AI Director.'
                        : 'No flora, rock, or prop assets in this project yet. Create some in Studio 3D V4 or AI Director.'}
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-64 overflow-y-auto pr-1">
                      {scatterOptions.map((opt) => {
                        const checked = scatterPool.includes(opt.id);
                        return (
                          <label
                            key={opt.id}
                            className="flex items-center justify-between px-2 py-1 bg-[#14181F] border border-[#242C38] hover:border-emerald-400/50 cursor-pointer"
                          >
                            <span className="flex items-center gap-2 text-[11px]">
                              <BakedObjIcon
                                objectId={opt.id}
                                size={30}
                                catalogVersion={catalogVersion}
                              />
                              <span className="truncate">{isId ? opt.labelId : opt.labelEn}</span>
                            </span>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setScatterPool((p) => (p.includes(opt.id) ? p : [...p, opt.id]));
                                } else {
                                  setScatterPool((p) => p.filter((id) => id !== opt.id));
                                }
                              }}
                              className="accent-emerald-400"
                            />
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-1 space-y-1.5">
                <button
                  type="button"
                  onClick={() => handleRandomFillViewport(false)}
                  className="w-full py-2 bg-emerald-500/20 border border-emerald-400 hover:bg-emerald-500 hover:text-slate-950 text-emerald-300 font-display font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isId ? 'Random Fill Area Layar' : 'Random Fill Viewport'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRandomFillViewport(true)}
                  className="w-full py-1.5 bg-[#14181F] border border-[#2D3643] hover:border-red-400 text-slate-300 hover:text-red-300 text-[11px] font-mono-tabular"
                >
                  {isId ? 'Bersihkan Prop di Area Layar' : 'Clear Props in Viewport'}
                </button>
              </div>
            </div>
          )}

          {/* ============ WATER SYSTEM INSPECTOR ============ */}
          {tool === 'water' && (
            <div className="space-y-3">
              <div className="p-2.5 bg-cyan-950/30 border border-cyan-500/40 text-[11px] text-cyan-100 leading-relaxed">
                {waterKind === 'river'
                  ? isId
                    ? 'Klik titik berurutan di peta untuk menggambar sungai mengalir. Klik-ganda / Enter untuk menyelesaikan, klik-kanan untuk undo titik.'
                    : 'Click points sequentially to draw a flowing river. Double-click or press Enter to finish, right-click to undo.'
                  : isId
                  ? 'Klik langsung di peta 2D untuk menempelkan danau atau kolam baru.'
                  : 'Click anywhere on the 2D map to stamp a new lake or pond.'}
              </div>

              <div>
                <div className="text-[11px] font-mono-tabular text-slate-400 mb-1.5">
                  {isId ? 'Jenis Perairan:' : 'Water Body Type:'}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['river', 'lake', 'pond'] as WaterBodyKind[]).map((wk) => (
                    <button
                      key={wk}
                      type="button"
                      onClick={() => {
                        setWaterKind(wk);
                        setWaterDraftPoints([]);
                        if (wk === 'pond') setWaterBasinRadius(5);
                        if (wk === 'lake') setWaterBasinRadius(10);
                      }}
                      className={`py-1.5 text-[11px] font-bold border ${
                        waterKind === wk
                          ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                          : 'bg-[#14181F] text-slate-300 border-[#262F3D] hover:border-cyan-400/70'
                      }`}
                    >
                      {wk === 'river'
                        ? isId
                          ? 'Sungai'
                          : 'River'
                        : wk === 'lake'
                        ? isId
                          ? 'Danau'
                          : 'Lake'
                        : isId
                        ? 'Kolam'
                        : 'Pond'}
                    </button>
                  ))}
                </div>
              </div>

              {waterKind === 'river' ? (
                <div className="space-y-2 p-2.5 bg-[#14181F] border border-[#242C38]">
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] font-mono-tabular">
                      <span className="text-slate-400">{isId ? 'Lebar Sungai' : 'River Width'}</span>
                      <span className="text-cyan-300">{waterRiverWidth} tile</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={10}
                      step={0.5}
                      value={waterRiverWidth}
                      onChange={(e) => setWaterRiverWidth(Number(e.target.value))}
                      className="w-full accent-cyan-400"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] font-mono-tabular">
                      <span className="text-slate-400">{isId ? 'Kecepatan Arus' : 'Flow Speed'}</span>
                      <span className="text-cyan-300">{waterFlowSpeed.toFixed(1)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.8}
                      step={0.1}
                      value={waterFlowSpeed}
                      onChange={(e) => setWaterFlowSpeed(Number(e.target.value))}
                      className="w-full accent-cyan-400"
                    />
                  </label>

                  {waterDraftPoints.length > 0 && (
                    <div className="flex gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled={waterDraftPoints.length < 2}
                        onClick={commitDraftRiver}
                        className="flex-1 py-1.5 bg-cyan-500 disabled:opacity-40 text-slate-950 font-bold text-[11px]"
                      >
                        {isId
                          ? `Selesai (${waterDraftPoints.length} titik)`
                          : `Finish (${waterDraftPoints.length} pts)`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setWaterDraftPoints([])}
                        className="px-2.5 py-1.5 bg-[#1C222D] border border-slate-600 text-slate-300 text-[11px]"
                      >
                        {isId ? 'Batal' : 'Clear'}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2 p-2.5 bg-[#14181F] border border-[#242C38]">
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] font-mono-tabular">
                      <span className="text-slate-400">
                        {isId ? 'Radius Danau/Kolam' : 'Basin Radius'}
                      </span>
                      <span className="text-cyan-300">{waterBasinRadius} tile</span>
                    </div>
                    <input
                      type="range"
                      min={3}
                      max={20}
                      step={1}
                      value={waterBasinRadius}
                      onChange={(e) => setWaterBasinRadius(Number(e.target.value))}
                      className="w-full accent-cyan-400"
                    />
                  </label>
                </div>
              )}

              {/* Global Ocean Sea Level Toggle & Slider */}
              <div className="p-2.5 bg-[#14181F] border border-[#242C38] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-sky-300">
                    {isId ? 'Permukaan Laut Global (Ocean)' : 'Global Ocean Sea Level'}
                  </span>
                  <input
                    type="checkbox"
                    checked={worldMap.seaLevel !== null && worldMap.seaLevel !== undefined}
                    onChange={(e) => {
                      const on = e.target.checked;
                      onChangeWorldMap((prev) => ({
                        ...prev,
                        seaLevel: on ? 54 : null,
                      }));
                    }}
                    className="accent-sky-400"
                  />
                </div>
                {worldMap.seaLevel !== null && worldMap.seaLevel !== undefined && (
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[10px] font-mono-tabular text-slate-400">
                      <span>{isId ? 'Ketinggian Air Laut' : 'Sea Elevation'}</span>
                      <span className="text-sky-300">Level {Math.round(worldMap.seaLevel)} / 255</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={160}
                      step={1}
                      value={Math.round(worldMap.seaLevel)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        onChangeWorldMap((prev) => ({ ...prev, seaLevel: v }));
                      }}
                      className="w-full accent-sky-400"
                    />
                  </label>
                )}
              </div>

              {/* Existing Water Bodies List */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono-tabular text-slate-400">
                  {isId
                    ? `Daftar Sungai & Danau (${(worldMap.waterBodies ?? []).length}):`
                    : `Rivers & Lakes (${(worldMap.waterBodies ?? []).length}):`}
                </div>
                {(worldMap.waterBodies ?? []).length === 0 ? (
                  <div className="p-2 bg-[#14181F] border border-[#242C38] text-[10px] text-slate-500">
                    {isId ? 'Belum ada sungai, danau, atau kolam.' : 'No rivers, lakes, or ponds yet.'}
                  </div>
                ) : (
                  <div className="space-y-1 max-h-48 overflow-y-auto">
                    {(worldMap.waterBodies ?? []).map((wb) => (
                      <div
                        key={wb.id}
                        className="flex items-center justify-between px-2 py-1.5 bg-[#14181F] border border-[#242C38]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const tx = wb.kind === 'river' ? wb.points?.[0]?.x ?? 0 : wb.x ?? 0;
                            const tz = wb.kind === 'river' ? wb.points?.[0]?.z ?? 0 : wb.z ?? 0;
                            jumpCamera(tx, tz, 10);
                          }}
                          className="text-left flex-1 min-w-0"
                        >
                          <div className="text-[11px] font-semibold text-cyan-200 truncate">
                            {wb.name}
                          </div>
                          <div className="text-[9px] font-mono-tabular text-slate-500 uppercase">
                            {wb.kind === 'river'
                              ? `Sungai · ${wb.points?.length ?? 0} titik · W${wb.width ?? 4}`
                              : `${wb.kind} · R${wb.radiusX ?? 6}`}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onChangeWorldMap((prev) => ({
                              ...prev,
                              waterBodies: (prev.waterBodies ?? []).filter((item) => item.id !== wb.id),
                            }));
                            soundFX.playClick();
                          }}
                          className="p-1 text-rose-400 hover:text-rose-200"
                          title={isId ? 'Hapus perairan' : 'Delete water body'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Map Data Persistence Controls */}
        <div className="p-2.5 border-t border-[#242C38] bg-[#11151D] space-y-1.5 shrink-0">
          {importOpen && (
            <div className="space-y-1.5 pb-1.5">
              <textarea
                rows={3}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder='{"version": 4, "roads": [...]}'
                className="w-full bg-[#090B0F] border border-[#2D3643] p-1.5 text-[10px] font-mono-tabular text-slate-200 focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={() => {
                  if (onImportMap(importText)) {
                    setImportOpen(false);
                    setImportText('');
                  }
                }}
                className="w-full py-1 bg-amber-500 text-slate-950 font-bold text-[11px]"
              >
                {isId ? 'Terapkan JSON Peta' : 'Apply Map JSON'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-4 gap-1">
            <button
              type="button"
              onClick={handleCopyJson}
              title={isId ? 'Salin JSON' : 'Copy JSON'}
              className="py-1.5 bg-[#14181F] border border-[#262F3D] hover:border-amber-400 text-slate-300 flex items-center justify-center"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              title={isId ? 'Unduh JSON' : 'Download JSON'}
              className="py-1.5 bg-[#14181F] border border-[#262F3D] hover:border-amber-400 text-slate-300 flex items-center justify-center"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setImportOpen((p) => !p)}
              title={isId ? 'Impor JSON' : 'Import JSON'}
              className="py-1.5 bg-[#14181F] border border-[#262F3D] hover:border-amber-400 text-slate-300 flex items-center justify-center"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onResetMap}
              title={isId ? 'Reset Peta Default' : 'Reset Default Map'}
              className="py-1.5 bg-[#14181F] border border-red-400/40 hover:border-red-400 text-red-300 flex items-center justify-center"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Grayscale 0-255 Cave Painter Modal launched seamlessly from 2D Map Editor */}
      {cavePainterOpen && (
        <CavePainterModal
          language={language}
          initialCave={editingCave}
          defaultName={
            isId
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
    </div>
  );
};
