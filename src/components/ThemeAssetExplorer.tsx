import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  FileAudio,
  FileCode2,
  Folder,
  FolderOpen,
  ImagePlus,
  Layers,
  Loader2,
  Map as MapIcon,
  Music,
  Pause,
  Play,
  Plus,
  RotateCw,
  Save,
  Search,
  Sparkles,
  Square,
  Sword,
  Trash2,
  User,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import {
  AssetV4Blueprint,
  CompiledV4Asset,
  V4AssetCategory,
  V4Handedness,
  V4RigKind,
  V4ShadingMode,
  V4SurfaceStyle,
  compileV4Blueprint,
  detectSoftwareWebGL,
  disposeCompiledV4Asset,
  validateV4Blueprint,
} from '../engine/v4MeshEngine';
import {
  ALL_V4_ANIM_STATES,
  V4AnimState,
  createV4AnimRuntime,
  stepV4Animation,
} from '../engine/animationEngineV4';
import {
  MusicContextSlot,
  ProjectAudioBank,
  SfxEventSlot,
  SnesMusicTrack,
  SnesSfxRecipe,
  normalizeSnesSfx,
  normalizeSnesTrack,
  snesAudio,
} from '../engine/snesAudioEngine';
import {
  ThemeApplyScope,
  ThemeAssetPack,
  deleteCustomThemeAssetPack,
  duplicateThemePackAsEditable,
  exportThemePackToJsonFile,
  removeAssetFromThemePack,
  saveThemeAssetPack,
  upsertAssetInThemePack,
  upsertBgmInThemePack,
  upsertSfxInThemePack,
} from '../engine/themeAssetDatabase';
import { getPlanetEcosystem } from '../engine/planetEcosystems';
import {
  buildNeutralPlaceholderBlueprint,
  collectScenarioNeededAssets,
  deriveAssetSpecFromId,
} from '../engine/scenarioAssetSupport';
import type { RecruitCandidate } from '../engine/colonyFacilities';
import type { ScenarioNpc } from '../engine/scenarioPack';
import { loadAiSettings } from '../engine/aiSettings';
import {
  PastedImageAttachment,
  extractImagesFromClipboardEvent,
  extractImagesFromFileList,
} from '../utils/imageClipboard';
import {
  RETRO_MUSIC_SYSTEM_PROMPT,
  RETRO_SFX_SYSTEM_PROMPT,
  V4_MESH_SYSTEM_PROMPT,
  copyTextToClipboard,
} from '../engine/aiSystemPrompts';
import { ExternalAiJsonModal } from './ExternalAiJsonModal';

// ============================================================================
// TYPES & SELECTION MODEL
// ============================================================================

export type ExplorerSelection =
  | { kind: 'asset3d'; assetId: string }
  | { kind: 'map2d' }
  | { kind: 'bgm'; slot: string }
  | { kind: 'sfx'; key: string }
  | { kind: 'scenario_overview' }
  | { kind: 'scenario_zones' }
  | { kind: 'recruit_hub' }
  | { kind: 'recruit_candidate'; candidateId: string }
  | { kind: 'scenario_npc'; npcId: string }
  | { kind: 'create_3d'; defaultCategory: V4AssetCategory; defaultRig: V4RigKind }
  | { kind: 'create_bgm' }
  | { kind: 'create_sfx' };

interface ThemeAssetExplorerProps {
  packs: ThemeAssetPack[];
  activeProjectName: string;
  activeProjectAssetCount: number;
  aiThemeName: string;
  aiThemePrompt: string;
  aiThemeIncludeMap: boolean;
  aiThemeImages?: PastedImageAttachment[];
  aiThemeBusy: boolean;
  saveThemeName: string;
  saveThemeSubtitle: string;
  saveThemeIncludeMap: boolean;
  onChangeAiThemeName: (v: string) => void;
  onChangeAiThemePrompt: (v: string) => void;
  onChangeAiThemeIncludeMap: (v: boolean) => void;
  onChangeAiThemeImages?: (imgs: PastedImageAttachment[]) => void;
  onChangeSaveThemeName: (v: string) => void;
  onChangeSaveThemeSubtitle: (v: string) => void;
  onChangeSaveThemeIncludeMap: (v: boolean) => void;
  onGenerateAiTheme: (e: React.FormEvent) => Promise<string | void> | void;
  onSaveCurrentAsTheme: () => string | void;
  onPacksChanged: (selectPackId?: string) => void;
  onApplyPack: (pack: ThemeAssetPack, scope: ThemeApplyScope) => void;
  onImportSingleAsset3D: (asset: AssetV4Blueprint) => void;
  onImportSingleBgm: (slot: string, track: SnesMusicTrack) => void;
  onImportSingleSfx: (key: string, recipe: SnesSfxRecipe) => void;
  onNotify: (msg: string, tone?: 'info' | 'ok' | 'err') => void;
  /** Switch to the dedicated editor tab (3D V4 / Audio Studio) bound to a theme pack. */
  onRequestEdit?: (target: { packId: string; kind: '3d' | 'audio'; assetId?: string }) => void;
  /** Optional pack to focus when mounted (e.g. after editing it in the editor tab). */
  focusPackId?: string;
  /** The game's single active theme — makes the database land on it and marks it. */
  activePackId?: string;
  /** When set, Database = murni aset game ini; semua perubahan ditulis balik ke proyek. */
  onCommitPack?: (next: ThemeAssetPack) => void;
}

const WEAPON_NAME_HINTS = /sword|blade|rifle|gun|pistol|staff|dagger|katana|bow|axe|spear|carbine|blaster|m16|ak47/i;

function auditCharacterUnarmed(asset: AssetV4Blueprint): { clean: boolean; flaggedParts: string[] } {
  if (asset.category !== 'character' && asset.category !== 'creature') {
    return { clean: true, flaggedParts: [] };
  }
  const flaggedParts = asset.parts
    .filter((p) => WEAPON_NAME_HINTS.test(p.id) || (p.label ? WEAPON_NAME_HINTS.test(p.label) : false))
    .map((p) => p.label || p.id);
  return { clean: flaggedParts.length === 0, flaggedParts };
}

// ============================================================================
// LIVE 3D V4 ASSET PREVIEW VIEWPORT (Isolated WebGL Canvas)
// ============================================================================

interface V4AssetLivePreviewProps {
  asset: AssetV4Blueprint;
  onChangeHandedness?: (hand: V4Handedness) => void;
}

const V4AssetLivePreview: React.FC<V4AssetLivePreviewProps> = ({ asset, onChangeHandedness }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const compiledRef = useRef<CompiledV4Asset | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const [animState, setAnimState] = useState<V4AnimState>('idle');
  const [animPlaying, setAnimPlaying] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [shadingMode, setShadingMode] = useState<V4ShadingMode>(() => asset.shadingMode || 'pbr');
  const [surfaceStyle, setSurfaceStyle] = useState<V4SurfaceStyle>(() => asset.surfaceStyle ?? 'faceted');
  const [meshStats, setMeshStats] = useState({ triangles: 0, height: 0 });

  const animRuntimeRef = useRef(createV4AnimRuntime('idle'));
  const animPlayingRef = useRef(animPlaying);
  const autoRotateRef = useRef(autoRotate);
  const wireframeRef = useRef(wireframe);

  animPlayingRef.current = animPlaying;
  autoRotateRef.current = autoRotate;
  wireframeRef.current = wireframe;
  animRuntimeRef.current.state = animState;

  // Initialize Three.js renderer once
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c111a);
    scene.fog = new THREE.FogExp2(0x0c111a, 0.032);
    sceneRef.current = scene;

    const width = Math.max(280, mount.clientWidth);
    const height = Math.max(240, mount.clientHeight);
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.08, 120);
    camera.position.set(2.3, 1.75, 2.9);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xcbe2ff, 0x1b2434, 0.82);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e4, 1.7);
    keyLight.position.set(4.5, 7.5, 4.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.6);
    rimLight.position.set(-4.5, 4.0, -4.0);
    scene.add(rimLight);

    // Ground turntable + subtle grid
    const grid = new THREE.GridHelper(12, 24, 0x263248, 0x182131);
    grid.position.y = 0.002;
    scene.add(grid);

    const groundGeo = new THREE.CircleGeometry(3.2, 48);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x121927,
      roughness: 0.92,
      metalness: 0.06,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    scene.add(ground);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.9, 0);
    controls.minDistance = 0.7;
    controls.maxDistance = 18;
    controls.update();
    controlsRef.current = controls;

    let frameId = 0;
    let disposed = false;
    let lastTs = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.08, (now - lastTs) / 1000);
      lastTs = now;

      const compiled = compiledRef.current;
      if (compiled) {
        if (animPlayingRef.current) {
          stepV4Animation(compiled, animRuntimeRef.current, dt);
        }
        if (autoRotateRef.current && !isSoftwareGl) {
          compiled.root.rotation.y += dt * 0.45;
        }
      }

      controls.update();
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);

    const ro = new ResizeObserver(() => {
      if (!mount || disposed) return;
      const w = Math.max(240, mount.clientWidth);
      const h = Math.max(200, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(mount);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();
      controls.dispose();
      if (compiledRef.current) {
        scene.remove(compiledRef.current.root);
        disposeCompiledV4Asset(compiledRef.current);
        compiledRef.current = null;
      }
      groundGeo.dispose();
      groundMat.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, []);

  // Recompile V4 blueprint whenever selected asset changes
  useEffect(() => {
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!scene || !camera || !controls) return;

    if (compiledRef.current) {
      scene.remove(compiledRef.current.root);
      disposeCompiledV4Asset(compiledRef.current);
      compiledRef.current = null;
    }

    const compiled = compileV4Blueprint(asset, {
      overrideShading: shadingMode,
      overrideSurfaceStyle: surfaceStyle,
    });
    compiledRef.current = compiled;
    scene.add(compiled.root);

    // Apply wireframe state
    compiled.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if ('wireframe' in m) (m as THREE.MeshStandardMaterial).wireframe = wireframeRef.current;
        });
      }
    });

    // Compute bounding box & auto-frame camera
    const box = new THREE.Box3().setFromObject(compiled.root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.8);
    const dist = Math.max(1.6, maxDim * 2.15);
    controls.target.set(center.x, Math.max(0.35, center.y), center.z);
    camera.position.set(center.x + dist * 0.72, center.y + dist * 0.42, center.z + dist * 0.85);
    controls.update();

    let triangles = 0;
    compiled.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry) {
        const idx = obj.geometry.index;
        const pos = obj.geometry.attributes.position;
        if (idx) triangles += Math.floor(idx.count / 3);
        else if (pos) triangles += Math.floor(pos.count / 3);
      }
    });
    setMeshStats({ triangles, height: Number(size.y.toFixed(2)) });
  }, [asset, shadingMode, surfaceStyle]);

  // Toggle wireframe live
  useEffect(() => {
    const compiled = compiledRef.current;
    if (!compiled) return;
    compiled.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if ('wireframe' in m) (m as THREE.MeshStandardMaterial).wireframe = wireframe;
        });
      }
    });
  }, [wireframe]);

  return (
    <div className="flex flex-col bg-[#0c111a] border border-[#1f2937]">
      <div className="relative h-[300px] xl:h-[340px] w-full overflow-hidden">
        <div ref={mountRef} className="w-full h-full" />
        <div className="absolute top-2.5 left-3 pointer-events-none flex items-center gap-3 text-[11px] font-mono text-slate-400 tabular-nums bg-[#0c111a]/85 px-2.5 py-1 border border-[#222c3e]">
          <span>{meshStats.triangles.toLocaleString()} tris</span>
          <span aria-hidden="true">·</span>
          <span>{asset.parts.length} parts</span>
          <span aria-hidden="true">·</span>
          <span>H {meshStats.height}m</span>
          <span aria-hidden="true">·</span>
          <span>{shadingMode.toUpperCase()}</span>
          {(asset.rigKind === 'biped' || asset.rigKind === 'mech') && (
            <>
              <span aria-hidden="true">·</span>
              <span>{(asset.handedness ?? 'right') === 'left' ? 'Kiri' : 'Kanan'}</span>
            </>
          )}
        </div>
      </div>

      {/* Clean Single-Row Bottom Control Bar (no backdrop-blur over WebGL) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#111622] border-t border-[#1f2937]">
        <div className="flex items-center gap-1 overflow-x-auto">
          {ALL_V4_ANIM_STATES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setAnimState(st)}
              className={`px-2 py-1 text-[11px] font-mono whitespace-nowrap transition-colors ${
                animState === st
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#0b0e14] text-slate-400 hover:text-slate-100 border border-[#243044]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {(asset.rigKind === 'biped' || asset.rigKind === 'mech') && onChangeHandedness && (
            <button
              type="button"
              onClick={() =>
                onChangeHandedness((asset.handedness ?? 'right') === 'right' ? 'left' : 'right')
              }
              className="px-2 py-1 text-[11px] font-mono border border-[#243044] bg-[#0b0e14] text-slate-200 hover:border-blue-400 whitespace-nowrap"
              title="Ubah tangan dominan untuk peletakan senjata 3D dan animasi attack"
            >
              {(asset.handedness ?? 'right') === 'left' ? 'Tangan: Kiri' : 'Tangan: Kanan'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setSurfaceStyle((s) => (s === 'faceted' ? 'smooth' : 'faceted'))}
            className={`px-2 py-1 text-[11px] font-mono border whitespace-nowrap ${
              surfaceStyle === 'faceted'
                ? 'bg-blue-500/15 border-blue-500/60 text-blue-200'
                : 'bg-[#0b0e14] border-[#243044] text-slate-300'
            }`}
            title="Ganti permukaan antara Low-Poly Faceted dan Smooth"
          >
            {surfaceStyle === 'faceted' ? 'Low-Poly' : 'Smooth'}
          </button>
          <button
            type="button"
            onClick={() => setShadingMode((m) => (m === 'pbr' ? 'gouraud' : 'pbr'))}
            className={`px-2 py-1 text-[11px] font-mono border whitespace-nowrap ${
              shadingMode === 'pbr'
                ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-200'
                : 'bg-[#0b0e14] border-[#243044] text-slate-300'
            }`}
            title="Ganti shading antara Low-Poly PBR Matte dan Gouraud Retro"
          >
            {shadingMode === 'pbr' ? 'PBR Matte' : 'Gouraud'}
          </button>
          <button
            type="button"
            onClick={() => setAnimPlaying((v) => !v)}
            className="px-2 py-1 text-[11px] font-mono bg-[#0b0e14] border border-[#243044] text-slate-200 hover:border-blue-400 flex items-center gap-1 whitespace-nowrap"
          >
            {animPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{animPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            className={`px-2 py-1 text-[11px] font-mono border flex items-center gap-1 whitespace-nowrap ${
              autoRotate
                ? 'bg-blue-500/15 border-blue-500/60 text-blue-200'
                : 'bg-[#0b0e14] border-[#243044] text-slate-400'
            }`}
          >
            <RotateCw className="w-3 h-3" />
            <span>Putar</span>
          </button>
          <button
            type="button"
            onClick={() => setWireframe((v) => !v)}
            className={`px-2 py-1 text-[11px] font-mono border whitespace-nowrap ${
              wireframe
                ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                : 'bg-[#0b0e14] border-[#243044] text-slate-400'
            }`}
          >
            Wireframe
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2D MAP TOP-DOWN SCHEMATIC PREVIEW CANVAS
// ============================================================================

const Map2DPreviewCanvas: React.FC<{ pack: ThemeAssetPack }> = ({ pack }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const wm = pack.worldMap;
    if (!wm) return;
    const eco = getPlanetEcosystem(wm.ecosystem || 'earth_temperate');

    // Terrain fill using ecosystem surface tone
    const baseHex = eco.map2d.groundHigh || '#2a3b2e';
    const lowHex = eco.map2d.groundLow || '#1b2820';
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 20, w * 0.5, h * 0.5, w * 0.6);
    grad.addColorStop(0, baseHex);
    grad.addColorStop(1, lowHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Coordinate mapping: world [-55..55] -> canvas [0..w]
    const span = 110;
    const toX = (wx: number) => ((wx + span / 2) / span) * w;
    const toY = (wz: number) => ((wz + span / 2) / span) * h;

    // Grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let g = -50; g <= 50; g += 10) {
      const gx = toX(g);
      const gy = toY(g);
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Water bodies
    const waterColor = eco.map2d.waterShallow || '#1d7ea8';
    for (const wb of wm.waterBodies ?? []) {
      if (wb.kind === 'river' && wb.points && wb.points.length > 1) {
        ctx.strokeStyle = waterColor;
        ctx.lineWidth = Math.max(4, (wb.width ?? 4) * (w / span));
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        wb.points.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
          else ctx.lineTo(toX(pt.x), toY(pt.z));
        });
        ctx.stroke();
      } else if (typeof wb.x === 'number' && typeof wb.z === 'number') {
        ctx.fillStyle = waterColor;
        ctx.beginPath();
        ctx.ellipse(
          toX(wb.x),
          toY(wb.z),
          Math.max(8, (wb.radiusX ?? 8) * (w / span)),
          Math.max(8, (wb.radiusZ ?? 8) * (h / span)),
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }

    // Roads
    ctx.strokeStyle = 'rgba(226, 200, 145, 0.55)';
    ctx.lineWidth = 3;
    for (const road of wm.roads ?? []) {
      if (!road.points || road.points.length < 2) continue;
      ctx.beginPath();
      road.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
        else ctx.lineTo(toX(pt.x), toY(pt.z));
      });
      ctx.stroke();
    }

    // Scenario Zones
    for (const zone of pack.scenario?.zones ?? []) {
      const zx = toX(zone.x);
      const zy = toY(zone.z);
      const zr = Math.max(12, zone.radius * (w / span));
      ctx.strokeStyle = pack.accentHex || '#38bdf8';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(zx, zy, zr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '10px monospace';
      ctx.fillText(zone.labelId || zone.id, zx - 22, zy - zr - 4);
    }

    // Placed Objects
    const assetIdSet = new Set(pack.assetsV4.map((a) => a.id));
    for (const obj of wm.placedObjects ?? []) {
      const ox = toX(obj.x);
      const oy = toY(obj.z);
      const valid = assetIdSet.has(obj.objectId);
      ctx.fillStyle = valid ? '#34d399' : '#f87171';
      ctx.beginPath();
      ctx.arc(ox, oy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '10px monospace';
      ctx.fillText(obj.objectId.replace(/^v4_/, ''), ox + 7, oy + 3);
    }

    // Spawn marker
    if (pack.scenario?.spawn) {
      const sx = toX(pack.scenario.spawn.x);
      const sy = toY(pack.scenario.spawn.z);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('SPAWN', sx + 8, sy + 3);
    }
  }, [pack]);

  return (
    <canvas
      ref={canvasRef}
      width={620}
      height={280}
      className="w-full h-[260px] object-cover border border-[#1f2937] bg-[#0b0e14]"
    />
  );
};

// ============================================================================
// MAIN VISUAL STUDIO–STYLE THEME ASSET EXPLORER
// ============================================================================

let cachedExplorerDraft: {
  loadedPackId: string;
  selection: ExplorerSelection | null;
  ai3dPrompt: string;
  ai3dImages: PastedImageAttachment[];
  ai3dCategory: V4AssetCategory;
  ai3dRig: V4RigKind;
  ai3dShading: V4ShadingMode;
  aiBgmPrompt: string;
  aiBgmSlot: MusicContextSlot;
  aiBgmBpm: number;
  aiSfxPrompt: string;
  aiSfxSlot: SfxEventSlot;
} = {
  loadedPackId: '',
  selection: null,
  ai3dPrompt: '',
  ai3dImages: [],
  ai3dCategory: 'character',
  ai3dRig: 'biped',
  ai3dShading: 'pbr',
  aiBgmPrompt: '',
  aiBgmSlot: 'explore',
  aiBgmBpm: 118,
  aiSfxPrompt: '',
  aiSfxSlot: 'attack_ranged',
};

export const ThemeAssetExplorer: React.FC<ThemeAssetExplorerProps> = ({
  packs,
  activeProjectName,
  activeProjectAssetCount,
  aiThemeName,
  aiThemePrompt,
  aiThemeIncludeMap,
  aiThemeImages = [],
  aiThemeBusy,
  saveThemeName,
  saveThemeSubtitle,
  saveThemeIncludeMap,
  onChangeAiThemeName,
  onChangeAiThemePrompt,
  onChangeAiThemeIncludeMap,
  onChangeAiThemeImages,
  onChangeSaveThemeName,
  onChangeSaveThemeSubtitle,
  onChangeSaveThemeIncludeMap,
  onGenerateAiTheme,
  onSaveCurrentAsTheme,
  onPacksChanged,
  onApplyPack,
  onImportSingleAsset3D,
  onImportSingleBgm,
  onImportSingleSfx,
  onNotify,
  onRequestEdit,
  focusPackId,
  activePackId,
  onCommitPack,
}) => {
  const projectMode = Boolean(onCommitPack);
  const [loadedPackId, setLoadedPackId] = useState<string>(() => {
    if (focusPackId && packs.some((p) => p.id === focusPackId)) return focusPackId;
    if (activePackId && packs.some((p) => p.id === activePackId)) return activePackId;
    const saved = cachedExplorerDraft.loadedPackId;
    if (saved && packs.some((p) => p.id === saved)) return saved;
    return packs[0]?.id ?? '';
  });
  const loadedPack = useMemo(
    () => packs.find((p) => p.id === loadedPackId) ?? packs[0] ?? null,
    [packs, loadedPackId],
  );



  const [selection, setSelection] = useState<ExplorerSelection>(() => {
    if (cachedExplorerDraft.selection) return cachedExplorerDraft.selection;
    return packs[0]?.assetsV4[0]
      ? { kind: 'asset3d', assetId: packs[0].assetsV4[0].id }
      : { kind: 'scenario_overview' };
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [drawerMode, setDrawerMode] = useState<'none' | 'ai' | 'save'>('none');
  const [playingBgmSlot, setPlayingBgmSlot] = useState<string | null>(null);

  // Searchable Theme Dropdown state
  const [themeDropdownOpen, setThemeDropdownOpen] = useState(false);
  const [themeSearchQuery, setThemeSearchQuery] = useState('');
  const themeDropdownRef = useRef<HTMLDivElement | null>(null);

  // Inline AI Asset Creation Form States (preserved across tab switches)
  const [ai3dPrompt, setAi3dPrompt] = useState(() => cachedExplorerDraft.ai3dPrompt);
  const [ai3dImages, setAi3dImages] = useState<PastedImageAttachment[]>(
    () => cachedExplorerDraft.ai3dImages,
  );
  const ai3dFileRef = useRef<HTMLInputElement | null>(null);
  const aiThemeFileRef = useRef<HTMLInputElement | null>(null);
  const [ai3dCategory, setAi3dCategory] = useState<V4AssetCategory>(
    () => cachedExplorerDraft.ai3dCategory,
  );
  const [ai3dRig, setAi3dRig] = useState<V4RigKind>(() => cachedExplorerDraft.ai3dRig);
  const [ai3dShading, setAi3dShading] = useState<V4ShadingMode>(
    () => cachedExplorerDraft.ai3dShading,
  );
  const [ai3dBusy, setAi3dBusy] = useState(false);

  const [aiBgmPrompt, setAiBgmPrompt] = useState(() => cachedExplorerDraft.aiBgmPrompt);
  const [aiBgmSlot, setAiBgmSlot] = useState<MusicContextSlot>(() => cachedExplorerDraft.aiBgmSlot);
  const [aiBgmBpm, setAiBgmBpm] = useState(() => cachedExplorerDraft.aiBgmBpm);
  const [aiBgmBusy, setAiBgmBusy] = useState(false);

  const [aiSfxPrompt, setAiSfxPrompt] = useState(() => cachedExplorerDraft.aiSfxPrompt);
  const [aiSfxSlot, setAiSfxSlot] = useState<SfxEventSlot>(() => cachedExplorerDraft.aiSfxSlot);
  const [aiSfxBusy, setAiSfxBusy] = useState(false);

  useEffect(() => {
    cachedExplorerDraft = {
      loadedPackId,
      selection,
      ai3dPrompt,
      ai3dImages,
      ai3dCategory,
      ai3dRig,
      ai3dShading,
      aiBgmPrompt,
      aiBgmSlot,
      aiBgmBpm,
      aiSfxPrompt,
      aiSfxSlot,
    };
  }, [
    loadedPackId,
    selection,
    ai3dPrompt,
    ai3dImages,
    ai3dCategory,
    ai3dRig,
    ai3dShading,
    aiBgmPrompt,
    aiBgmSlot,
    aiBgmBpm,
    aiSfxPrompt,
    aiSfxSlot,
  ]);

  // Close searchable dropdown on outside click
  useEffect(() => {
    if (!themeDropdownOpen) return;
    const handleClickOutside = (ev: MouseEvent) => {
      if (themeDropdownRef.current && !themeDropdownRef.current.contains(ev.target as Node)) {
        setThemeDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [themeDropdownOpen]);

  // Default: only THIS game's theme appears in the database. "Semua Tema" is opt-in.
  const [browseAllThemes, setBrowseAllThemes] = useState(false);
  const visiblePacks = useMemo(() => {
    if (browseAllThemes) return packs;
    const gameOnly = activePackId ? packs.filter((p) => p.id === activePackId) : [];
    return gameOnly.length > 0 ? gameOnly : packs;
  }, [packs, activePackId, browseAllThemes]);

  const filteredThemePacks = useMemo(() => {
    const tq = themeSearchQuery.trim().toLowerCase();
    if (!tq) return visiblePacks;
    return visiblePacks.filter((p) =>
      `${p.name} ${p.subtitle} ${p.combatThemeId}`.toLowerCase().includes(tq),
    );
  }, [visiblePacks, themeSearchQuery]);

  // Folder expanded state (VS Code style)
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({
    assets3d: true,
    assets3d_chars: true,
    assets3d_weapons: true,
    assets3d_env: true,
    map2d: true,
    audio: true,
    audio_bgm: true,
    audio_sfx: true,
    scenario: true,
    npc: true,
  });

  const toggleFolder = (key: string) =>
    setOpenFolders((prev) => ({ ...prev, [key]: !prev[key] }));

  // External AI Prompt & JSON Editor modal state (3D, BGM, SFX)
  const [themeJsonModal, setThemeJsonModal] = useState<
    | null
    | {
        kind: '3d' | 'bgm' | 'sfx';
        tab: 'json' | 'prompt';
        initialData?: unknown;
        slot?: MusicContextSlot;
        sfxKey?: string;
      }
  >(null);

  const buildThemePromptHint = (kind: '3d' | 'bgm' | 'sfx'): string => {
    const themeDesc = loadedPack ? `${loadedPack.name} — ${loadedPack.subtitle}` : 'Kustom';
    if (kind === '3d') {
      return `KONTEKS TEMA: ${themeDesc}\nKategori: ${ai3dCategory} | Rig: ${ai3dRig} | Shading: ${ai3dShading}\nBalas HANYA dengan 1 objek JSON valid untuk AssetV4Blueprint.`;
    }
    if (kind === 'bgm') {
      return `KONTEKS TEMA: ${themeDesc}\nSlot Musik: ${aiBgmSlot} | Target BPM: ${aiBgmBpm}\nBalas HANYA dengan 1 objek JSON valid untuk SnesMusicTrack.`;
    }
    return `KONTEKS TEMA: ${themeDesc}\nEvent Slot SFX: ${aiSfxSlot}\nBalas HANYA dengan 1 objek JSON valid untuk SnesSfxRecipe.`;
  };

  const handleCopyThemeSystemPrompt = async (kind: '3d' | 'bgm' | 'sfx') => {
    const base =
      kind === '3d'
        ? V4_MESH_SYSTEM_PROMPT
        : kind === 'bgm'
          ? RETRO_MUSIC_SYSTEM_PROMPT
          : RETRO_SFX_SYSTEM_PROMPT;
    const ok = await copyTextToClipboard(`${base}\n\n${buildThemePromptHint(kind)}`);
    onNotify(
      ok
        ? `System Prompt ${kind === '3d' ? 'Aset 3D V4' : kind === 'bgm' ? 'Musik 16-bit' : 'SFX Multi-Wave'} disalin! Paste ke ChatGPT/Claude/Gemini lalu tempel hasilnya di Editor JSON.`
        : 'Gagal menyalin prompt ke clipboard.',
      ok ? 'ok' : 'err',
    );
  };

  // Keep loadedPackId synced when packs change
  useEffect(() => {
    if (packs.length > 0 && !packs.some((p) => p.id === loadedPackId)) {
      setLoadedPackId(packs[0].id);
    }
  }, [packs, loadedPackId]);

  // Stop audio preview on unmount
  useEffect(() => {
    return () => {
      snesAudio.stopTrack();
    };
  }, []);

  const handleSelectThemePack = (pack: ThemeAssetPack) => {
    snesAudio.stopTrack();
    setPlayingBgmSlot(null);
    setLoadedPackId(pack.id);
    if (pack.assetsV4.length > 0) {
      setSelection({ kind: 'asset3d', assetId: pack.assetsV4[0].id });
    } else {
      setSelection({ kind: 'map2d' });
    }
  };

  // Filtered collections for the Explorer Tree
  const q = searchQuery.trim().toLowerCase();
  const treeData = useMemo(() => {
    if (!loadedPack) {
      return {
        chars: [] as AssetV4Blueprint[],
        weapons: [] as AssetV4Blueprint[],
        env: [] as AssetV4Blueprint[],
        bgmEntries: [] as Array<[string, SnesMusicTrack]>,
        sfxEntries: [] as Array<[string, SnesSfxRecipe]>,
        candidates: [] as RecruitCandidate[],
        scenarioNpcs: [] as ScenarioNpc[],
      };
    }
    const matches = (str: string) => !q || str.toLowerCase().includes(q);
    const chars = loadedPack.assetsV4.filter(
      (a) => (a.category === 'character' || a.category === 'creature') && matches(`${a.name} ${a.id} ${a.category}`),
    );
    const weapons = loadedPack.assetsV4.filter(
      (a) => a.category === 'weapon' && matches(`${a.name} ${a.id} weapon`),
    );
    const env = loadedPack.assetsV4.filter(
      (a) =>
        a.category !== 'character' &&
        a.category !== 'creature' &&
        a.category !== 'weapon' &&
        matches(`${a.name} ${a.id} ${a.category}`),
    );
    const bgmEntries = Object.entries(loadedPack.audioBank.tracks ?? {}).filter(
      ([slot, track]) => Boolean(track) && matches(`${slot} ${track?.name ?? ''}`),
    ) as Array<[string, SnesMusicTrack]>;
    const sfxEntries = Object.entries(loadedPack.audioBank.sfx ?? {}).filter(
      ([key, sfx]) => Boolean(sfx) && matches(`${key} ${sfx?.name ?? ''} ${sfx?.eventSlot ?? ''}`),
    ) as Array<[string, SnesSfxRecipe]>;
    const candidates = (loadedPack.recruitHub?.candidates ?? []).filter((c) =>
      matches(`${c.name} ${c.roleId} ${c.roleEn}`),
    );
    const scenarioNpcs = (loadedPack.scenario?.npcs ?? []).filter((n) =>
      matches(`${n.labelId} ${n.labelEn} ${n.id}`),
    );
    return { chars, weapons, env, bgmEntries, sfxEntries, candidates, scenarioNpcs };
  }, [loadedPack, q]);

  // Integrity Audit Summary for the loaded Theme Pack
  const packAudit = useMemo(() => {
    if (!loadedPack) return { issues: [] as string[], totalFiles: 0 };
    const issues: string[] = [];
    const assetIds = new Set(loadedPack.assetsV4.map((a) => a.id));

    if (loadedPack.assetsV4.length < 2) {
      issues.push('Aset 3D sangat sedikit (< 2 model) — pertimbangkan menambah karakter, senjata, atau bangunan.');
    }
    for (const a of loadedPack.assetsV4) {
      const unarmed = auditCharacterUnarmed(a);
      if (!unarmed.clean) {
        issues.push(`Karakter "${a.name}" memiliki part mirip senjata statis (${unarmed.flaggedParts.join(', ')}).`);
      }
    }
    for (const placed of loadedPack.worldMap?.placedObjects ?? []) {
      if (!assetIds.has(placed.objectId)) {
        issues.push(`Objek peta "${placed.objectId}" tidak ditemukan di folder Aset 3D tema ini.`);
      }
    }
    for (const c of loadedPack.recruitHub?.candidates ?? []) {
      if (c.objectId && !assetIds.has(c.objectId)) {
        issues.push(`NPC "${c.name}" mereferensikan model "${c.objectId}" yang tidak ada di tema ini.`);
      }
    }
    const bgmCount = Object.keys(loadedPack.audioBank.tracks ?? {}).length;
    const sfxCount = Object.keys(loadedPack.audioBank.sfx ?? {}).length;
    const totalFiles =
      loadedPack.assetsV4.length +
      (loadedPack.worldMap ? 1 : 0) +
      bgmCount +
      sfxCount +
      2 +
      1 +
      (loadedPack.recruitHub?.candidates?.length ?? 0) +
      (loadedPack.scenario?.npcs?.length ?? 0);

    return { issues, totalFiles };
  }, [loadedPack]);

  // --- Inline AI Creation Handlers (triggered by [+] buttons on Explorer Folders) ---
  const openCreate3D = (cat: V4AssetCategory, rig: V4RigKind) => {
    setAi3dCategory(cat);
    setAi3dRig(rig);
    setAi3dPrompt('');
    setAi3dImages([]);
    setSelection({ kind: 'create_3d', defaultCategory: cat, defaultRig: rig });
  };

  const openCreateBgm = () => {
    setAiBgmPrompt('');
    setSelection({ kind: 'create_bgm' });
  };

  const openCreateSfx = () => {
    setAiSfxPrompt('');
    setSelection({ kind: 'create_sfx' });
  };

  const handleGenerateAi3DIntoPack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loadedPack || (!ai3dPrompt.trim() && ai3dImages.length === 0) || ai3dBusy) return;
    setAi3dBusy(true);
    try {
      const aiPrefs = loadAiSettings();
      const resp = await fetch('/api/assets/generate-v4', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: ai3dPrompt.trim(),
          images: ai3dImages.map(({ mimeType, data }) => ({ mimeType, data })),
          category: ai3dCategory,
          rigKind: ai3dRig,
          shadingMode: ai3dShading,
          genreContext: `${loadedPack.name} — ${loadedPack.subtitle}`,
          model: aiPrefs.model,
          provider: aiPrefs.provider,
          openaiModel: aiPrefs.openaiModel,
          ai: aiPrefs,
        }),
      });
      const data = (await resp.json()) as { blueprint?: AssetV4Blueprint; error?: string };
      if (!resp.ok || !data.blueprint) {
        throw new Error(data.error || 'Gagal membuat model 3D dengan AI.');
      }
      const { pack: updated, forked } = upsertAssetProxy(data.blueprint);
      onPacksChanged(updated.id);
      setLoadedPackId(updated.id);
      setOpenFolders((prev) => ({
        ...prev,
        assets3d: true,
        assets3d_chars: true,
        assets3d_weapons: true,
        assets3d_env: true,
      }));
      setSelection({ kind: 'asset3d', assetId: data.blueprint.id });
      setAi3dPrompt('');
      setAi3dImages([]);
      onNotify(
        forked
          ? `Aset 3D "${data.blueprint.name}" dibuat & disimpan ke salinan kustom "${updated.name}".`
          : `Aset 3D "${data.blueprint.name}" berhasil ditambahkan ke tema "${updated.name}".`,
        'ok',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat aset 3D.', 'err');
    } finally {
      setAi3dBusy(false);
    }
  };

  const handleGenerateAiBgmIntoPack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loadedPack || !aiBgmPrompt.trim() || aiBgmBusy) return;
    setAiBgmBusy(true);
    try {
      const aiPrefs = loadAiSettings();
      const resp = await fetch('/api/audio/generate-music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: aiBgmPrompt.trim(),
          context: aiBgmSlot,
          genre: `${loadedPack.name} (${loadedPack.combatThemeId})`,
          bpmHint: aiBgmBpm,
          model: aiPrefs.model,
          provider: aiPrefs.provider,
          openaiModel: aiPrefs.openaiModel,
          ai: aiPrefs,
        }),
      });
      const data = (await resp.json()) as { track?: SnesMusicTrack; error?: string };
      if (!resp.ok || !data.track) {
        throw new Error(data.error || 'Gagal membuat komposisi musik dengan AI.');
      }
      const { pack: updated, forked } = upsertBgmProxy(aiBgmSlot, data.track);
      onPacksChanged(updated.id);
      setLoadedPackId(updated.id);
      setOpenFolders((prev) => ({ ...prev, audio: true, audio_bgm: true }));
      setSelection({ kind: 'bgm', slot: aiBgmSlot });
      setAiBgmPrompt('');
      onNotify(
        forked
          ? `Musik "${data.track.name}" dibuat & disimpan ke salinan kustom "${updated.name}".`
          : `Musik "${data.track.name}" berhasil ditambahkan ke slot ${aiBgmSlot}.`,
        'ok',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat musik.', 'err');
    } finally {
      setAiBgmBusy(false);
    }
  };

  const handleGenerateAiSfxIntoPack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loadedPack || !aiSfxPrompt.trim() || aiSfxBusy) return;
    setAiSfxBusy(true);
    try {
      const aiPrefs = loadAiSettings();
      const resp = await fetch('/api/audio/generate-sfx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: aiSfxPrompt.trim(),
          eventSlot: aiSfxSlot,
          genre: `${loadedPack.name} (${loadedPack.combatThemeId})`,
          model: aiPrefs.model,
          provider: aiPrefs.provider,
          openaiModel: aiPrefs.openaiModel,
          ai: aiPrefs,
        }),
      });
      const data = (await resp.json()) as { sfx?: SnesSfxRecipe; error?: string };
      if (!resp.ok || !data.sfx) {
        throw new Error(data.error || 'Gagal membuat efek suara (SFX) dengan AI.');
      }
      const sfxKey = data.sfx.id || `sfx_${Date.now().toString(36)}`;
      const { pack: updated, forked } = upsertSfxProxy(sfxKey, data.sfx);
      onPacksChanged(updated.id);
      setLoadedPackId(updated.id);
      setOpenFolders((prev) => ({ ...prev, audio: true, audio_sfx: true }));
      setSelection({ kind: 'sfx', key: sfxKey });
      setAiSfxPrompt('');
      snesAudio.playSfxRecipe(data.sfx, 1.0);
      onNotify(
        forked
          ? `SFX "${data.sfx.name}" dibuat & disimpan ke salinan kustom "${updated.name}".`
          : `SFX "${data.sfx.name}" berhasil ditambahkan ke tema "${updated.name}".`,
        'ok',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat SFX.', 'err');
    } finally {
      setAiSfxBusy(false);
    }
  };

  const handleToggleBgm = (slot: string, track: SnesMusicTrack) => {
    if (playingBgmSlot === slot) {
      snesAudio.stopTrack();
      setPlayingBgmSlot(null);
    } else {
      snesAudio.playTrack(track, false);
      setPlayingBgmSlot(slot);
    }
  };

  const handleTriggerSfx = (recipe: SnesSfxRecipe) => {
    snesAudio.playSfxRecipe(recipe, 1.0);
  };

  const handleDuplicatePack = () => {
    if (!loadedPack) return;
    const copy = duplicateThemePackAsEditable(loadedPack);
    onPacksChanged(copy.id);
    setLoadedPackId(copy.id);
    onNotify(`Tema "${loadedPack.name}" dikloning menjadi "${copy.name}" agar bisa diedit/dibersihkan.`, 'ok');
  };

  const handleDeletePack = () => {
    if (!loadedPack || loadedPack.builtIn) return;
    const deletedName = loadedPack.name;
    deleteCustomThemeAssetPack(loadedPack.id);
    onPacksChanged();
    onNotify(`Tema kustom "${deletedName}" dihapus.`, 'info');
  };

  const handleRemove3DAssetFromPack = (asset: AssetV4Blueprint) => {
    if (!loadedPack) return;
    if (loadedPack.builtIn && !onCommitPack) {
      onNotify('Tema bawaan bersifat read-only. Klik "Kloning Tema" untuk membuat salinan yang bisa diedit.', 'info');
      return;
    }
    const updated = removeAssetProxy(asset.id);
    if (updated) {
      onPacksChanged(updated.id);
      if (updated.assetsV4.length > 0) {
        setSelection({ kind: 'asset3d', assetId: updated.assetsV4[0].id });
      } else {
        setSelection({ kind: 'map2d' });
      }
      onNotify(`Aset "${asset.name}" dihapus dari "${updated.name}".`, 'info');
    }
  };

  // Compute breadcrumb & selected entity
  const selectedAsset3D =
    loadedPack && selection.kind === 'asset3d'
      ? loadedPack.assetsV4.find((a) => a.id === selection.assetId) ?? null
      : null;
  const selectedBgm =
    loadedPack && selection.kind === 'bgm'
      ? loadedPack.audioBank.tracks?.[selection.slot as keyof typeof loadedPack.audioBank.tracks] ?? null
      : null;
  const selectedSfx =
    loadedPack && selection.kind === 'sfx'
      ? loadedPack.audioBank.sfx?.[selection.key] ?? null
      : null;
  const selectedCandidate =
    loadedPack && selection.kind === 'recruit_candidate'
      ? (loadedPack.recruitHub?.candidates ?? []).find((c) => c.id === selection.candidateId) ?? null
      : null;
  const selectedScenarioNpc =
    loadedPack && selection.kind === 'scenario_npc'
      ? (loadedPack.scenario?.npcs ?? []).find((n) => n.id === selection.npcId) ?? null
      : null;

  const breadcrumb = useMemo(() => {
    if (!loadedPack) return ['Database Tema'];
    switch (selection.kind) {
      case 'asset3d':
        return [loadedPack.name, 'Aset 3D', selectedAsset3D?.name ?? selection.assetId];
      case 'map2d':
        return [loadedPack.name, 'Peta 2D & Dunia', 'world_map.map'];
      case 'bgm':
        return [loadedPack.name, 'Audio & Musik', 'Musik (BGM)', `${selection.slot}.bgm`];
      case 'sfx':
        return [loadedPack.name, 'Audio & Musik', 'Efek Suara (SFX)', `${selectedSfx?.name ?? selection.key}.sfx`];
      case 'scenario_overview':
        return [loadedPack.name, 'Skenario & Misi', 'scenario_brief.json'];
      case 'scenario_zones':
        return [loadedPack.name, 'Skenario & Misi', 'zones_&_missions.json'];
      case 'recruit_hub':
        return [loadedPack.name, 'NPC & Rekrutmen', 'recruit_hub.hub'];
      case 'recruit_candidate':
        return [loadedPack.name, 'NPC & Rekrutmen', `${selectedCandidate?.name ?? selection.candidateId}.npc`];
      case 'scenario_npc':
        return [loadedPack.name, 'NPC & Rekrutmen', `${selectedScenarioNpc?.labelId ?? selection.npcId}.actor`];
      case 'create_3d':
        return [loadedPack.name, 'Aset 3D', '+ Buat Aset 3D (AI)'];
      case 'create_bgm':
        return [loadedPack.name, 'Audio & Musik', '+ Buat Musik BGM (AI)'];
      case 'create_sfx':
        return [loadedPack.name, 'Audio & Musik', '+ Buat Efek Suara SFX (AI)'];
    }
  }, [loadedPack, selection, selectedAsset3D, selectedSfx, selectedCandidate, selectedScenarioNpc]);

  // ===========================================================================
  // SUB-VIEW EDITORS BOUND TO THE LOADED THEME PACK (3D V4 + AUDIO STUDIO)
  // ===========================================================================
  const clonePack = (p: ThemeAssetPack): ThemeAssetPack =>
    JSON.parse(JSON.stringify(p)) as ThemeAssetPack;

  // In Database mode (projectMode), all writes commit straight back to the project.
  const finalizePack = (next: ThemeAssetPack): ThemeAssetPack => {
    if (onCommitPack) {
      onCommitPack(next);
      return next;
    }
    return saveThemeAssetPack(next);
  };
  const upsertAssetProxy = (bp: AssetV4Blueprint): { pack: ThemeAssetPack; forked: boolean } => {
    const next = clonePack(loadedPack);
    next.assetsV4 = [bp, ...next.assetsV4.filter((a) => a.id !== bp.id)];
    next.updatedAt = Date.now();
    return { pack: finalizePack(next), forked: false };
  };
  const upsertBgmProxy = (
    slot: MusicContextSlot,
    track: SnesMusicTrack,
  ): { pack: ThemeAssetPack; forked: boolean } => {
    const next = clonePack(loadedPack);
    next.audioBank = { ...next.audioBank, tracks: { ...next.audioBank.tracks, [slot]: track } };
    next.updatedAt = Date.now();
    return { pack: finalizePack(next), forked: false };
  };
  const upsertSfxProxy = (
    key: string,
    recipe: SnesSfxRecipe,
  ): { pack: ThemeAssetPack; forked: boolean } => {
    const next = clonePack(loadedPack);
    next.audioBank = { ...next.audioBank, sfx: { ...next.audioBank.sfx, [key]: recipe } };
    next.updatedAt = Date.now();
    return { pack: finalizePack(next), forked: false };
  };
  const removeAssetProxy = (assetId: string): ThemeAssetPack | null => {
    const next = clonePack(loadedPack);
    next.assetsV4 = next.assetsV4.filter((a) => a.id !== assetId);
    if (next.defaultHeroAssetId === assetId && next.assetsV4.length > 0) {
      const hero =
        next.assetsV4.find((a) => a.category === 'character') ?? next.assetsV4[0];
      next.defaultHeroAssetId = hero.id;
    }
    next.updatedAt = Date.now();
    return finalizePack(next);
  };

  const persistThemePack = (next: ThemeAssetPack, msg: string, tone?: 'info' | 'ok' | 'err') => {
    const saved = finalizePack(next);
    setLoadedPackId(saved.id);
    onPacksChanged(saved.id);
    onNotify(msg, tone ?? 'ok');
  };

  const handleThemeSaveAsset = (bp: AssetV4Blueprint) => {
    if (!loadedPack) return;
    const { pack: next, forked } = upsertAssetProxy(bp);
    persistThemePack(
      next,
      forked
        ? `Aset 3D "${bp.name}" tersimpan di salinan kustom "${next.name}".`
        : `Aset 3D "${bp.name}" tersimpan ke "${next.name}".`,
    );
  };

  const editableCopy = (): ThemeAssetPack =>
    projectMode || !loadedPack.builtIn ? clonePack(loadedPack) : duplicateThemePackAsEditable(loadedPack);

  const handleThemeDeleteAsset = (id: string) => {
    if (!loadedPack) return;
    const next = removeAssetProxy(id);
    if (next) {
      setLoadedPackId(next.id);
      onPacksChanged(next.id);
      onNotify('Aset 3D dihapus dari database.', 'info');
    }
  };

  const handleThemeSetHero = (id: string) => {
    if (!loadedPack) return;
    const asset = loadedPack.assetsV4.find((a) => a.id === id);
    const target = editableCopy();
    target.defaultHeroAssetId = id;
    if (asset) target.defaultHeroName = asset.name;
    target.updatedAt = Date.now();
    persistThemePack(target, `"${asset?.name ?? id}" dipasang sebagai karakter utama.`);
  };

  const handleThemePlaceOnMap = (bp: AssetV4Blueprint) => {
    if (!loadedPack) return;
    if (!loadedPack.worldMap) {
      onNotify('Game ini belum punya Peta 2D — terapkan/muat skenario yang mengandung peta dulu.', 'err');
      return;
    }
    const target = editableCopy();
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
    persistThemePack(target, `"${bp.name}" ditempatkan dekat titik spawn peta.`);
  };

  const handleThemeUpdateAudioBank = (audioBank: ProjectAudioBank) => {
    if (!loadedPack) return;
    const target = editableCopy();
    target.audioBank = audioBank;
    target.updatedAt = Date.now();
    persistThemePack(target, 'Bank audio diperbarui.');
  };

  const themeSfxOptions = useMemo(() => {
    if (!loadedPack) return [];
    return Object.values(loadedPack.audioBank.sfx ?? {}).map((s) => ({
      id: s.id,
      name: s.name,
      eventSlot: s.eventSlot,
    }));
  }, [loadedPack]);

  // Assets the scenario references but the pack doesn't have yet.
  const scenarioNeededAssets = useMemo(
    () => (loadedPack ? collectScenarioNeededAssets(loadedPack.scenario) : []),
    [loadedPack],
  );
  const missingAssets = useMemo(
    () =>
      scenarioNeededAssets.filter((id) => !loadedPack?.assetsV4.some((a) => a.id === id)),
    [scenarioNeededAssets, loadedPack],
  );
  const [genNeededBusy, setGenNeededBusy] = useState(false);

  const handleGenerateNeededAssets = async () => {
    if (!loadedPack || missingAssets.length === 0 || genNeededBusy) return;
    setGenNeededBusy(true);
    const aiPrefs = loadAiSettings();
    let cur = loadedPack;
    let okCount = 0;
    let placeholderCount = 0;
    try {
      for (const id of missingAssets.slice(0, 8)) {
        const spec = deriveAssetSpecFromId(id);
        try {
          const resp = await fetch('/api/assets/generate-v4', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: spec.prompt,
              images: [],
              category: spec.category,
              rigKind: spec.rig,
              shadingMode: 'pbr',
              surfaceStyle: 'faceted',
              genreContext: `${cur.name} — ${cur.subtitle}`,
              model: aiPrefs.model,
              provider: aiPrefs.provider,
              openaiModel: aiPrefs.openaiModel,
              ai: aiPrefs,
            }),
          });
          const data = (await resp.json()) as { blueprint?: AssetV4Blueprint; error?: string };
          if (!resp.ok || !data.blueprint) throw new Error(data.error || 'Generate gagal.');
          const bp: AssetV4Blueprint = { ...data.blueprint, id };
          const { pack: updated } = upsertAssetProxy(bp);
          cur = updated;
          okCount++;
        } catch (err) {
          // Last-resort: neutral simple placeholder so the scenario still has something to render.
          try {
            const { pack: updated } = upsertAssetProxy(buildNeutralPlaceholderBlueprint(id, spec.category));
            cur = updated;
            placeholderCount++;
          } catch {
            onNotify(`Gagal generate & placeholder "${id}": ${err instanceof Error ? err.message : 'error'}`, 'err');
          }
        }
      }
      onPacksChanged(cur.id);
      setLoadedPackId(cur.id);
    } finally {
      setGenNeededBusy(false);
    }
    onNotify(
      okCount + placeholderCount > 0
        ? `${okCount}/${missingAssets.length} digenerate AI; ${placeholderCount} placeholder netral dibuat di "${cur.name}".`
        : 'Tidak ada aset yang berhasil digenerate.',
      okCount > 0 ? 'ok' : placeholderCount > 0 ? 'info' : 'err',
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0b0e14] text-slate-100 overflow-hidden">
      {/* =====================================================================
          TOP ZONE: SEARCHABLE THEME DROPDOWN + PRIMARY ACTIONS
         ===================================================================== */}
      <div className="shrink-0 bg-[#101520] border-b border-[#1f2937] px-4 py-2.5 flex items-center justify-between gap-4">
        {/* Searchable Theme Selector Dropdown */}
        {projectMode && (
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-display font-semibold text-white whitespace-nowrap truncate">
              Database · {loadedPack?.name ?? 'Aset Game Ini'}
            </span>
            {activePackId && loadedPack?.id === activePackId && (
              <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 bg-emerald-500/15 border border-emerald-500/50 text-emerald-300">
                ● Game Ini
              </span>
            )}
          </div>
        )}
        <div className={`flex items-center gap-2.5 min-w-0 ${projectMode ? 'hidden' : ''}`}>
          <span className="text-xs font-display font-semibold text-slate-400 whitespace-nowrap shrink-0">
            Tema Aktif
          </span>
          <button
            type="button"
            onClick={() => setBrowseAllThemes((v) => !v)}
            className={`px-2 py-1 text-[10px] font-mono border whitespace-nowrap transition-colors ${
              browseAllThemes
                ? 'border-amber-500/50 text-amber-300 hover:bg-amber-500/10'
                : 'border-[#263145] text-slate-400 hover:border-blue-400 hover:text-blue-300'
            }`}
            title={browseAllThemes ? 'Perlihatkan semua paket tema di database' : 'Sembunyikan tema lain — hanya aset milik game ini'}
          >
            {browseAllThemes ? 'Semua Tema' : 'Hanya Tema Game Ini'}
          </button>
          <div ref={themeDropdownRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setThemeDropdownOpen((o) => !o);
                setThemeSearchQuery('');
              }}
              className="w-[260px] sm:w-[320px] px-3 py-1.5 bg-[#0b0e14] border border-[#2a364d] hover:border-blue-500 text-xs flex items-center justify-between gap-2 text-left transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 shrink-0"
                  style={{ backgroundColor: loadedPack?.accentHex || '#3b82f6' }}
                />
                <span className="font-display font-semibold text-white truncate">
                  {loadedPack ? loadedPack.name : 'Pilih Paket Tema...'}
                </span>
                {loadedPack && (
                  <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
                    {loadedPack.assetsV4.length} 3D{loadedPack.worldMap ? ' · Peta' : ''}
                  </span>
                )}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            {themeDropdownOpen && (
              <div className="absolute left-0 top-full mt-1 w-[340px] sm:w-[380px] bg-[#101624] border border-[#2d3b54] shadow-2xl z-50 flex flex-col max-h-[380px]">
                <div className="p-2 border-b border-[#1f2937] relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={themeSearchQuery}
                    onChange={(e) => setThemeSearchQuery(e.target.value)}
                    placeholder={`Cari dari ${packs.length} tema...`}
                    className="w-full pl-8 pr-7 py-1.5 bg-[#0a0d14] border border-[#263145] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                  {themeSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setThemeSearchQuery('')}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div className="overflow-y-auto divide-y divide-[#182032] py-1">
                  {filteredThemePacks.length === 0 ? (
                    <div className="px-3 py-4 text-xs text-slate-400 text-center">
                      Tema tidak ditemukan.
                    </div>
                  ) : (
                    filteredThemePacks.map((pack) => {
                      const active = loadedPack?.id === pack.id;
                      const bgmCount = Object.keys(pack.audioBank.tracks ?? {}).length;
                      const sfxCount = Object.keys(pack.audioBank.sfx ?? {}).length;
                      return (
                        <button
                          key={pack.id}
                          type="button"
                          onClick={() => {
                            handleSelectThemePack(pack);
                            setThemeDropdownOpen(false);
                          }}
                          className={`w-full px-3 py-2 text-left flex items-start justify-between gap-2 transition-colors ${
                            active
                              ? 'bg-blue-600/20 text-white'
                              : 'hover:bg-[#172033] text-slate-200'
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 mt-1 shrink-0"
                              style={{ backgroundColor: pack.accentHex }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-display font-semibold truncate">
                                {pack.name}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                {pack.subtitle}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                            <div>{pack.assetsV4.length} 3D · {bgmCount + sfxCount} audio</div>
                            <div className="text-slate-500">
                              {pack.builtIn ? 'Bawaan' : 'Kustom'} · {pack.worldMap ? 'Peta 2D' : 'Tanpa Peta'}
                            </div>
                            {activePackId === pack.id && (
                              <div className="text-emerald-400 text-[9px] uppercase tracking-wider">
                                ● Aktif
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!projectMode && (
            <>
              <button
                type="button"
                onClick={() => setDrawerMode((m) => (m === 'ai' ? 'none' : 'ai'))}
                className={`px-3 py-1.5 text-xs font-display font-medium border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  drawerMode === 'ai'
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-[#131822] border-[#263145] text-slate-200 hover:border-amber-400'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>Buat Tema AI</span>
              </button>
              <button
                type="button"
                onClick={() => setDrawerMode((m) => (m === 'save' ? 'none' : 'save'))}
                className={`px-3 py-1.5 text-xs font-display font-medium border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  drawerMode === 'save'
                    ? 'bg-blue-500/20 border-blue-400 text-blue-200'
                    : 'bg-[#131822] border-[#263145] text-slate-200 hover:border-blue-400'
                }`}
              >
                <Save className="w-3.5 h-3.5 text-blue-400" />
                <span>Simpan Proyek</span>
              </button>
              {loadedPack && (
                <button
                  type="button"
                  onClick={() => onApplyPack(loadedPack, 'all')}
                  className="px-3.5 py-1.5 text-xs font-display font-semibold bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap transition-colors"
                >
                  Terapkan ke Campaign
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Collapsible Inline Drawer: AI Theme Generator or Save Active Project */}
      {drawerMode === 'ai' && (
        <form
          onSubmit={async (e) => {
            const createdId = await onGenerateAiTheme(e);
            if (typeof createdId === 'string' && createdId) {
              setLoadedPackId(createdId);
              setDrawerMode('none');
            }
          }}
          className="shrink-0 bg-[#131926] border-b border-amber-500/30 px-4 py-3 space-y-2"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-display font-semibold text-amber-300 whitespace-nowrap">
              Generator Paket Tema AI:
            </span>
            <input
              type="text"
              value={aiThemeName}
              onChange={(e) => onChangeAiThemeName(e.target.value)}
              placeholder="Nama tema (cth: Vietnam 1968, Samurai Feudal)"
              className="w-56 px-2.5 py-1.5 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-amber-400"
            />
            <input
              type="text"
              value={aiThemePrompt}
              onChange={(e) => onChangeAiThemePrompt(e.target.value)}
              onPaste={async (e) => {
                if (!onChangeAiThemeImages) return;
                const remaining = Math.max(0, 3 - aiThemeImages.length);
                if (remaining === 0) return;
                const pasted = await extractImagesFromClipboardEvent(e, remaining);
                if (pasted.length > 0) {
                  onChangeAiThemeImages([...aiThemeImages, ...pasted].slice(0, 3));
                  onNotify(`${pasted.length} gambar referensi di-paste ke Generator Tema AI.`, 'info');
                }
              }}
              placeholder="Detail aset 3D, era, senjata — atau Ctrl+V gambar referensi..."
              className="flex-1 min-w-[200px] px-2.5 py-1.5 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-amber-400"
            />
            {onChangeAiThemeImages && (
              <>
                <input
                  ref={aiThemeFileRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={async (e) => {
                    const remaining = Math.max(0, 3 - aiThemeImages.length);
                    const added = await extractImagesFromFileList(e.target.files, remaining);
                    e.target.value = '';
                    if (added.length > 0) {
                      onChangeAiThemeImages([...aiThemeImages, ...added].slice(0, 3));
                      onNotify(`${added.length} gambar referensi dilampirkan.`, 'info');
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={aiThemeBusy || aiThemeImages.length >= 3}
                  onClick={() => aiThemeFileRef.current?.click()}
                  className="px-2.5 py-1.5 bg-[#0b0e14] border border-[#263145] hover:border-amber-400 disabled:opacity-40 text-xs text-slate-300 flex items-center gap-1 whitespace-nowrap"
                  title="Lampirkan gambar referensi (atau tekan Ctrl+V)"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span className="font-mono text-[10px]">{aiThemeImages.length}/3</span>
                </button>
              </>
            )}
            <label className="flex items-center gap-1.5 text-xs text-slate-300 whitespace-nowrap cursor-pointer px-1">
              <input
                type="checkbox"
                checked={aiThemeIncludeMap}
                onChange={(e) => onChangeAiThemeIncludeMap(e.target.checked)}
                className="accent-amber-400"
              />
              <span>Sertakan Peta 2D</span>
            </label>
            <button
              type="submit"
              disabled={aiThemeBusy || (!aiThemeName.trim() && !aiThemePrompt.trim() && aiThemeImages.length === 0)}
              className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5 whitespace-nowrap"
            >
              {aiThemeBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{aiThemeBusy ? 'Membuat Paket...' : 'Generate & Muat ke Tree'}</span>
            </button>
          </div>
          {aiThemeImages.length > 0 && onChangeAiThemeImages && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {aiThemeImages.map((img) => (
                <div
                  key={img.id}
                  className="relative h-12 w-12 border border-amber-500/40 bg-[#0b0e14] overflow-hidden"
                >
                  <img src={img.dataUrl} alt={img.name} className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => onChangeAiThemeImages(aiThemeImages.filter((x) => x.id !== img.id))}
                    className="absolute top-0.5 right-0.5 p-0.5 bg-black/80 text-slate-200 hover:text-red-400"
                    title="Hapus gambar"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </form>
      )}

      {drawerMode === 'save' && (
        <div className="shrink-0 bg-[#131926] border-b border-blue-500/30 px-4 py-3 flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-display font-semibold text-blue-300 whitespace-nowrap">
            Simpan Proyek Aktif ({activeProjectAssetCount} aset 3D):
          </span>
          <input
            type="text"
            value={saveThemeName}
            onChange={(e) => onChangeSaveThemeName(e.target.value)}
            placeholder={`Nama tema (default: ${activeProjectName} Theme)`}
            className="w-56 px-2.5 py-1.5 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-blue-400"
          />
          <input
            type="text"
            value={saveThemeSubtitle}
            onChange={(e) => onChangeSaveThemeSubtitle(e.target.value)}
            placeholder="Deskripsi singkat paket tema..."
            className="flex-1 min-w-[180px] px-2.5 py-1.5 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 focus:outline-none focus:border-blue-400"
          />
          <label className="flex items-center gap-1.5 text-xs text-slate-300 whitespace-nowrap cursor-pointer px-1">
            <input
              type="checkbox"
              checked={saveThemeIncludeMap}
              onChange={(e) => onChangeSaveThemeIncludeMap(e.target.checked)}
              className="accent-blue-500"
            />
            <span>Sertakan Peta 2D</span>
          </label>
          <button
            type="button"
            onClick={() => {
              const savedId = onSaveCurrentAsTheme();
              if (typeof savedId === 'string' && savedId) {
                setLoadedPackId(savedId);
                setDrawerMode('none');
              }
            }}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-display font-semibold text-xs whitespace-nowrap"
          >
            Simpan & Muat ke Tree
          </button>
        </div>
      )}

      {/* =====================================================================
          MAIN WORKBENCH: LEFT EXPLORER TREE + RIGHT LIVE PREVIEW & AUDITOR
         ===================================================================== */}
      {!loadedPack ? (
        <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
          Belum ada tema di database. Buat paket tema baru di bar atas.
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* LEFT SIDEBAR: VISUAL STUDIO–STYLE EXPLORER TREE */}
          <aside className="w-[290px] xl:w-[320px] shrink-0 bg-[#0e131d] border-r border-[#1f2937] flex flex-col min-h-0">
            {/* Explorer Pack Header */}
            <div className="p-3 border-b border-[#1d2638] space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 shrink-0"
                      style={{ backgroundColor: loadedPack.accentHex }}
                    />
                    <h2 className="font-display font-bold text-sm text-white truncate">
                      {loadedPack.name}
                    </h2>
                    {activePackId && loadedPack.id === activePackId && (
                      <div className="mt-0.5 inline-flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 bg-emerald-500/15 border border-emerald-500/50 text-emerald-300">
                        ● Tema Aktif Game
                      </div>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 tabular-nums">
                    <span>{loadedPack.builtIn ? 'Bawaan' : 'Kustom'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{loadedPack.combatThemeId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{packAudit.totalFiles} item</span>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!projectMode && (
                    <button
                      type="button"
                      onClick={handleDuplicatePack}
                      title="Kloning tema agar bisa diedit"
                      className="p-1.5 text-slate-400 hover:text-white hover:bg-[#1a2234]"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => exportThemePackToJsonFile(loadedPack)}
                    title="Ekspor data game ini (JSON)"
                    className="p-1.5 text-slate-400 hover:text-white hover:bg-[#1a2234]"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  {!projectMode && !loadedPack.builtIn && (
                    <button
                      type="button"
                      onClick={handleDeletePack}
                      title="Hapus tema kustom"
                      className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-[#1a2234]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Search Filter */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari file aset, audio, NPC..."
                  className="w-full pl-8 pr-2.5 py-1.5 bg-[#0a0d14] border border-[#222c3e] text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Audit Health Strip */}
              <div
                className={`px-2.5 py-1.5 text-[11px] border flex items-center gap-2 ${
                  packAudit.issues.length === 0
                    ? 'bg-emerald-950/30 border-emerald-800/50 text-emerald-300'
                    : 'bg-amber-950/30 border-amber-700/50 text-amber-300'
                }`}
              >
                {packAudit.issues.length === 0 ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Audit Tema Bersih · Semua referensi cocok</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{packAudit.issues.length} catatan audit ditemukan</span>
                  </>
                )}
              </div>
            </div>

            {/* Scrollable Folder Tree */}
            <div className="flex-1 min-h-0 overflow-y-auto py-2 text-xs select-none">
              {/* FOLDER 1: ASET 3D */}
              <div>
                <div className="flex items-center justify-between px-3 py-1.5 hover:bg-[#161e2e] text-slate-200 font-medium group">
                  <button
                    type="button"
                    onClick={() => toggleFolder('assets3d')}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                  >
                    {openFolders.assets3d ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    {openFolders.assets3d ? (
                      <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    )}
                    <span className="truncate">Aset 3D</span>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                      {loadedPack.assetsV4.length}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openCreate3D('character', 'biped');
                      }}
                      title="Buat Aset 3D baru dengan AI"
                      className="w-5 h-5 flex items-center justify-center bg-[#182133] hover:bg-amber-500 hover:text-slate-950 text-amber-300 border border-[#2a3750] transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {openFolders.assets3d && (
                  <div className="pl-3">
                    {/* Subfolder: Karakter & Makhluk */}
                    <div className="flex items-center justify-between px-3 py-1 hover:bg-[#161e2e] text-slate-300">
                      <button
                        type="button"
                        onClick={() => toggleFolder('assets3d_chars')}
                        className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                      >
                        {openFolders.assets3d_chars ? (
                          <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />
                        )}
                        <Folder className="w-3.5 h-3.5 text-cyan-400/80 shrink-0" />
                        <span className="truncate">Karakter & Makhluk</span>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                          {treeData.chars.length}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCreate3D('character', 'biped');
                          }}
                          title="Buat Karakter/Makhluk 3D baru dengan AI"
                          className="w-4 h-4 flex items-center justify-center bg-[#141c2c] hover:bg-cyan-500 hover:text-slate-950 text-cyan-300 border border-[#26324a] transition-colors"
                        >
                          <Plus className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                    {openFolders.assets3d_chars && (
                      <div className="pl-4">
                        {treeData.chars.length === 0 ? (
                          <div className="px-3 py-1 text-[11px] text-slate-500 italic">Kosong</div>
                        ) : (
                          treeData.chars.map((a) => {
                            const selected = selection.kind === 'asset3d' && selection.assetId === a.id;
                            const unarmed = auditCharacterUnarmed(a);
                            return (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => setSelection({ kind: 'asset3d', assetId: a.id })}
                                className={`w-full flex items-center justify-between gap-2 px-3 py-1 text-left transition-colors ${
                                  selected
                                    ? 'bg-blue-600/25 text-white'
                                    : 'text-slate-300 hover:bg-[#161e2e]'
                                }`}
                              >
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <User className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                  <span className="truncate">{a.name}</span>
                                </span>
                                {!unarmed.clean ? (
                                  <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                                ) : (
                                  <span className="text-[10px] font-mono text-slate-500 shrink-0">.v4</span>
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}

                    {/* Subfolder: Senjata */}
                    <div className="flex items-center justify-between px-3 py-1 hover:bg-[#161e2e] text-slate-300">
                      <button
                        type="button"
                        onClick={() => toggleFolder('assets3d_weapons')}
                        className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                      >
                        {openFolders.assets3d_weapons ? (
                          <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />
                        )}
                        <Folder className="w-3.5 h-3.5 text-rose-400/80 shrink-0" />
                        <span className="truncate">Senjata</span>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                          {treeData.weapons.length}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCreate3D('weapon', 'prop_static');
                          }}
                          title="Buat Senjata 3D baru dengan AI"
                          className="w-4 h-4 flex items-center justify-center bg-[#141c2c] hover:bg-rose-500 hover:text-white text-rose-300 border border-[#26324a] transition-colors"
                        >
                          <Plus className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                    {openFolders.assets3d_weapons && (
                      <div className="pl-4">
                        {treeData.weapons.length === 0 ? (
                          <div className="px-3 py-1 text-[11px] text-slate-500 italic">Belum ada senjata 3D</div>
                        ) : (
                          treeData.weapons.map((a) => {
                            const selected = selection.kind === 'asset3d' && selection.assetId === a.id;
                            return (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => setSelection({ kind: 'asset3d', assetId: a.id })}
                                className={`w-full flex items-center justify-between gap-2 px-3 py-1 text-left transition-colors ${
                                  selected
                                    ? 'bg-blue-600/25 text-white'
                                    : 'text-slate-300 hover:bg-[#161e2e]'
                                }`}
                              >
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <Sword className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                  <span className="truncate">{a.name}</span>
                                </span>
                                <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                  {a.linkedSfxId ? 'SFX' : '.wpn'}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}

                    {/* Subfolder: Bangunan, Flora & Properti */}
                    <div className="flex items-center justify-between px-3 py-1 hover:bg-[#161e2e] text-slate-300">
                      <button
                        type="button"
                        onClick={() => toggleFolder('assets3d_env')}
                        className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                      >
                        {openFolders.assets3d_env ? (
                          <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />
                        )}
                        <Folder className="w-3.5 h-3.5 text-emerald-400/80 shrink-0" />
                        <span className="truncate">Bangunan, Flora & Kendaraan</span>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                          {treeData.env.length}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCreate3D('building', 'prop_static');
                          }}
                          title="Buat Bangunan, Flora, Prop, atau Kendaraan 3D baru dengan AI"
                          className="w-4 h-4 flex items-center justify-center bg-[#141c2c] hover:bg-emerald-500 hover:text-slate-950 text-emerald-300 border border-[#26324a] transition-colors"
                        >
                          <Plus className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                    {openFolders.assets3d_env && (
                      <div className="pl-4">
                        {treeData.env.length === 0 ? (
                          <div className="px-3 py-1 text-[11px] text-slate-500 italic">Kosong</div>
                        ) : (
                          treeData.env.map((a) => {
                            const selected = selection.kind === 'asset3d' && selection.assetId === a.id;
                            return (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => setSelection({ kind: 'asset3d', assetId: a.id })}
                                className={`w-full flex items-center justify-between gap-2 px-3 py-1 text-left transition-colors ${
                                  selected
                                    ? 'bg-blue-600/25 text-white'
                                    : 'text-slate-300 hover:bg-[#161e2e]'
                                }`}
                              >
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <Box className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  <span className="truncate">{a.name}</span>
                                </span>
                                <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                  {a.category.slice(0, 4)}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* FOLDER 2: PETA 2D & DUNIA (OPSIONAL) */}
              <div className="mt-0.5">
                <button
                  type="button"
                  onClick={() => toggleFolder('map2d')}
                  className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#161e2e] text-slate-200 font-medium"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {openFolders.map2d ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    {openFolders.map2d ? (
                      <FolderOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <Folder className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                    <span className="truncate">Peta 2D & Dunia</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                    {loadedPack.worldMap ? '1' : 'Opsional'}
                  </span>
                </button>
                {openFolders.map2d && (
                  <div className="pl-5">
                    {loadedPack.worldMap ? (
                      <button
                        type="button"
                        onClick={() => setSelection({ kind: 'map2d' })}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-1 text-left transition-colors ${
                          selection.kind === 'map2d'
                            ? 'bg-blue-600/25 text-white'
                            : 'text-slate-300 hover:bg-[#161e2e]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <MapIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="truncate">{loadedPack.worldMap.name || 'world_map'}.map</span>
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">
                          {(loadedPack.worldMap.placedObjects ?? []).length} obj
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelection({ kind: 'map2d' })}
                        className={`w-full flex items-center gap-1.5 px-3 py-1 text-left text-[11px] italic transition-colors ${
                          selection.kind === 'map2d'
                            ? 'bg-blue-600/25 text-slate-200'
                            : 'text-slate-500 hover:bg-[#161e2e]'
                        }`}
                      >
                        <span>Tanpa peta (khusus Aset 3D & Audio)</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* FOLDER 3: AUDIO & MUSIK */}
              <div className="mt-0.5">
                <button
                  type="button"
                  onClick={() => toggleFolder('audio')}
                  className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#161e2e] text-slate-200 font-medium"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {openFolders.audio ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    {openFolders.audio ? (
                      <FolderOpen className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                    ) : (
                      <Folder className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                    )}
                    <span className="truncate">Audio & Musik</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                    {treeData.bgmEntries.length + treeData.sfxEntries.length}
                  </span>
                </button>

                {openFolders.audio && (
                  <div className="pl-3">
                    {/* Subfolder: Musik (BGM) */}
                    <div className="flex items-center justify-between px-3 py-1 hover:bg-[#161e2e] text-slate-300">
                      <button
                        type="button"
                        onClick={() => toggleFolder('audio_bgm')}
                        className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                      >
                        {openFolders.audio_bgm ? (
                          <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />
                        )}
                        <Folder className="w-3.5 h-3.5 text-violet-400/80 shrink-0" />
                        <span className="truncate">Musik (BGM)</span>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                          {treeData.bgmEntries.length}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCreateBgm();
                          }}
                          title="Buat Musik BGM baru dengan AI"
                          className="w-4 h-4 flex items-center justify-center bg-[#141c2c] hover:bg-violet-500 hover:text-white text-violet-300 border border-[#26324a] transition-colors"
                        >
                          <Plus className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                    {openFolders.audio_bgm && (
                      <div className="pl-4">
                        {treeData.bgmEntries.map(([slot, track]) => {
                          const selected = selection.kind === 'bgm' && selection.slot === slot;
                          return (
                            <button
                              key={slot}
                              type="button"
                              onClick={() => setSelection({ kind: 'bgm', slot })}
                              className={`w-full flex items-center justify-between gap-2 px-3 py-1 text-left transition-colors ${
                                selected
                                  ? 'bg-blue-600/25 text-white'
                                  : 'text-slate-300 hover:bg-[#161e2e]'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <Music className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                                <span className="truncate">{slot}.bgm</span>
                              </span>
                              <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
                                {track.bpm} bpm
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Subfolder: SFX */}
                    <div className="flex items-center justify-between px-3 py-1 hover:bg-[#161e2e] text-slate-300">
                      <button
                        type="button"
                        onClick={() => toggleFolder('audio_sfx')}
                        className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                      >
                        {openFolders.audio_sfx ? (
                          <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />
                        )}
                        <Folder className="w-3.5 h-3.5 text-sky-400/80 shrink-0" />
                        <span className="truncate">Efek Suara (SFX)</span>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                          {treeData.sfxEntries.length}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCreateSfx();
                          }}
                          title="Buat Efek Suara (SFX) baru dengan AI"
                          className="w-4 h-4 flex items-center justify-center bg-[#141c2c] hover:bg-sky-500 hover:text-slate-950 text-sky-300 border border-[#26324a] transition-colors"
                        >
                          <Plus className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                    {openFolders.audio_sfx && (
                      <div className="pl-4">
                        {treeData.sfxEntries.map(([key, sfx]) => {
                          const selected = selection.kind === 'sfx' && selection.key === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setSelection({ kind: 'sfx', key })}
                              className={`w-full flex items-center justify-between gap-2 px-3 py-1 text-left transition-colors ${
                                selected
                                  ? 'bg-blue-600/25 text-white'
                                  : 'text-slate-300 hover:bg-[#161e2e]'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <FileAudio className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                <span className="truncate">{sfx.name || key}</span>
                              </span>
                              <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
                                {sfx.layers.length}w
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* FOLDER 4: SKENARIO & MISI */}
              <div className="mt-0.5">
                <button
                  type="button"
                  onClick={() => toggleFolder('scenario')}
                  className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#161e2e] text-slate-200 font-medium"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {openFolders.scenario ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    {openFolders.scenario ? (
                      <FolderOpen className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    ) : (
                      <Folder className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    )}
                    <span className="truncate">Skenario & Misi</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 tabular-nums">2</span>
                </button>
                {openFolders.scenario && (
                  <div className="pl-5">
                    <button
                      type="button"
                      onClick={() => setSelection({ kind: 'scenario_overview' })}
                      className={`w-full flex items-center gap-1.5 px-3 py-1 text-left transition-colors ${
                        selection.kind === 'scenario_overview'
                          ? 'bg-blue-600/25 text-white'
                          : 'text-slate-300 hover:bg-[#161e2e]'
                      }`}
                    >
                      <FileCode2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                      <span className="truncate">scenario_brief.json</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelection({ kind: 'scenario_zones' })}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-1 text-left transition-colors ${
                        selection.kind === 'scenario_zones'
                          ? 'bg-blue-600/25 text-white'
                          : 'text-slate-300 hover:bg-[#161e2e]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Layers className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        <span className="truncate">zones_&_missions.json</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                        {(loadedPack.scenario?.zones?.length ?? 0) + (loadedPack.scenario?.missions?.length ?? 0)}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* FOLDER 5: NPC & REKRUTMEN */}
              <div className="mt-0.5">
                <button
                  type="button"
                  onClick={() => toggleFolder('npc')}
                  className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#161e2e] text-slate-200 font-medium"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {openFolders.npc ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    {openFolders.npc ? (
                      <FolderOpen className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                    ) : (
                      <Folder className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                    )}
                    <span className="truncate">NPC & Rekrutmen</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                    {1 + treeData.candidates.length + treeData.scenarioNpcs.length}
                  </span>
                </button>
                {openFolders.npc && (
                  <div className="pl-5">
                    <button
                      type="button"
                      onClick={() => setSelection({ kind: 'recruit_hub' })}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-1 text-left transition-colors ${
                        selection.kind === 'recruit_hub'
                          ? 'bg-blue-600/25 text-white'
                          : 'text-slate-300 hover:bg-[#161e2e]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Users className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                        <span className="truncate">{loadedPack.recruitHub?.shortLabelId || 'Recruit Hub'}.hub</span>
                      </span>
                    </button>
                    {treeData.candidates.map((cand) => {
                      const selected = selection.kind === 'recruit_candidate' && selection.candidateId === cand.id;
                      return (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => setSelection({ kind: 'recruit_candidate', candidateId: cand.id })}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-1 text-left transition-colors ${
                            selected
                              ? 'bg-blue-600/25 text-white'
                              : 'text-slate-300 hover:bg-[#161e2e]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <User className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                            <span className="truncate">{cand.name}</span>
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">.npc</span>
                        </button>
                      );
                    })}
                    {treeData.scenarioNpcs.map((npc) => {
                      const selected = selection.kind === 'scenario_npc' && selection.npcId === npc.id;
                      return (
                        <button
                          key={npc.id}
                          type="button"
                          onClick={() => setSelection({ kind: 'scenario_npc', npcId: npc.id })}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-1 text-left transition-colors ${
                            selected
                              ? 'bg-blue-600/25 text-white'
                              : 'text-slate-300 hover:bg-[#161e2e]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <User className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                            <span className="truncate">{npc.labelId || npc.id}</span>
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">.actor</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Quick Scope Import Strip */}
            <div className={`p-2.5 border-t border-[#1d2638] bg-[#0b0f18] space-y-1.5 ${projectMode ? 'hidden' : ''}`}>
              <div className="text-[10px] font-mono text-slate-400">
                Terapkan sebagian folder ke campaign aktif:
              </div>
              <div className="grid grid-cols-4 gap-1">
                <button
                  type="button"
                  onClick={() => onApplyPack(loadedPack, 'assets3d')}
                  className="py-1 text-[10px] font-mono bg-[#121826] border border-[#243044] hover:border-blue-400 text-slate-200"
                >
                  + 3D
                </button>
                <button
                  type="button"
                  disabled={!loadedPack.worldMap}
                  onClick={() => onApplyPack(loadedPack, 'map2d')}
                  title={loadedPack.worldMap ? 'Terapkan peta 2D tema ini' : 'Tema ini tidak menyertakan peta 2D'}
                  className="py-1 text-[10px] font-mono bg-[#121826] border border-[#243044] hover:border-blue-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200"
                >
                  + Peta
                </button>
                <button
                  type="button"
                  onClick={() => onApplyPack(loadedPack, 'audio')}
                  className="py-1 text-[10px] font-mono bg-[#121826] border border-[#243044] hover:border-blue-400 text-slate-200"
                >
                  + Audio
                </button>
                <button
                  type="button"
                  onClick={() => onApplyPack(loadedPack, 'scenario')}
                  className="py-1 text-[10px] font-mono bg-[#121826] border border-[#243044] hover:border-blue-400 text-slate-200"
                >
                  + Cerita
                </button>
              </div>
            </div>
          </aside>

          {/* =================================================================
              RIGHT PANE: LIVE ASSET PREVIEW & AUDIT INSPECTOR
             ================================================================= */}
          <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#0b0e14] overflow-hidden">
            {/* Breadcrumb & Contextual Actions Bar */}
            <div className="shrink-0 h-11 px-4 border-b border-[#1f2937] bg-[#0f141e] flex items-center justify-between gap-4">
              <div className="flex items-center gap-1.5 text-xs font-mono text-slate-400 min-w-0 truncate">
                {breadcrumb.map((seg, i) => (
                  <React.Fragment key={`${seg}-${i}`}>
                    {i > 0 && <span className="text-slate-600">/</span>}
                    <span className={i === breadcrumb.length - 1 ? 'text-slate-100 font-semibold truncate' : 'truncate'}>
                      {seg}
                    </span>
                  </React.Fragment>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                {selectedAsset3D && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleCopyThemeSystemPrompt('3d')}
                      className="px-2.5 py-1.5 text-xs font-mono bg-[#171d2b] border border-[#2a364c] hover:border-amber-400 text-slate-200 flex items-center gap-1 whitespace-nowrap"
                      title="Salin System Prompt Aset 3D V4 untuk chat AI eksternal"
                    >
                      <Copy className="w-3.5 h-3.5 text-amber-400" />
                      <span>Copy Prompt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setThemeJsonModal({
                          kind: '3d',
                          tab: 'json',
                          initialData: selectedAsset3D,
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-mono bg-[#171d2b] border border-amber-500/40 hover:border-amber-400 text-amber-200 flex items-center gap-1 whitespace-nowrap"
                      title="Edit atau paste JSON Aset 3D dari chat AI eksternal"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Editor JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onImportSingleAsset3D(selectedAsset3D)}
                      className="px-3 py-1.5 text-xs font-display font-medium bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Impor ke Proyek</span>
                    </button>
                    {!loadedPack.builtIn && (
                      <button
                        type="button"
                        onClick={() => handleRemove3DAssetFromPack(selectedAsset3D)}
                        className="px-2.5 py-1.5 text-xs font-display font-medium bg-[#171d2b] border border-red-500/40 hover:bg-red-500/20 text-red-300 flex items-center gap-1 whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus dari Tema</span>
                      </button>
                    )}
                  </>
                )}

                {selection.kind === 'map2d' && loadedPack.worldMap && (
                  <button
                    type="button"
                    onClick={() => onApplyPack(loadedPack, 'map2d')}
                    className="px-3 py-1.5 text-xs font-display font-medium bg-blue-600 hover:bg-blue-500 text-white whitespace-nowrap"
                  >
                    Pakai Peta Ini di Proyek
                  </button>
                )}

                {selection.kind === 'bgm' && selectedBgm && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleCopyThemeSystemPrompt('bgm')}
                      className="px-2.5 py-1.5 text-xs font-mono bg-[#171d2b] border border-[#2a364c] hover:border-violet-400 text-slate-200 flex items-center gap-1 whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5 text-violet-400" />
                      <span>Copy Prompt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setThemeJsonModal({
                          kind: 'bgm',
                          tab: 'json',
                          initialData: selectedBgm,
                          slot: selection.slot as MusicContextSlot,
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-mono bg-[#171d2b] border border-violet-500/40 hover:border-violet-400 text-violet-200 flex items-center gap-1 whitespace-nowrap"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Editor JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onImportSingleBgm(selection.slot, selectedBgm)}
                      className="px-3 py-1.5 text-xs font-display font-medium bg-blue-600 hover:bg-blue-500 text-white whitespace-nowrap"
                    >
                      Impor BGM ke Proyek
                    </button>
                  </>
                )}

                {selection.kind === 'sfx' && selectedSfx && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleCopyThemeSystemPrompt('sfx')}
                      className="px-2.5 py-1.5 text-xs font-mono bg-[#171d2b] border border-[#2a364c] hover:border-sky-400 text-slate-200 flex items-center gap-1 whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5 text-sky-400" />
                      <span>Copy Prompt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setThemeJsonModal({
                          kind: 'sfx',
                          tab: 'json',
                          initialData: selectedSfx,
                          sfxKey: selection.key,
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-mono bg-[#171d2b] border border-sky-500/40 hover:border-sky-400 text-sky-200 flex items-center gap-1 whitespace-nowrap"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Editor JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onImportSingleSfx(selection.key, selectedSfx)}
                      className="px-3 py-1.5 text-xs font-display font-medium bg-blue-600 hover:bg-blue-500 text-white whitespace-nowrap"
                    >
                      Impor SFX ke Proyek
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Scrollable Preview Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
              {/* 1. 3D ASSET — PREVIEW SAJA + TOMBOL EDIT */}
              {selection.kind === 'asset3d' && selectedAsset3D && (
                <div className="space-y-4 max-w-4xl">
                  <V4AssetLivePreview asset={selectedAsset3D} />
                  <div className="bg-[#101520] border border-[#1f2937] p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-lg text-white truncate">
                        {selectedAsset3D.name}
                      </h3>
                      <div className="text-xs font-mono text-slate-400 mt-1 flex flex-wrap items-center gap-2 tabular-nums">
                        <span>{selectedAsset3D.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{selectedAsset3D.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>rig: {selectedAsset3D.rigKind}</span>
                      </div>
                    </div>
                    {onRequestEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestEdit({
                            packId: loadedPack.id,
                            kind: '3d',
                            assetId: selectedAsset3D.id,
                          })
                        }
                        className="px-4 py-2 text-xs font-display font-semibold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-2 whitespace-nowrap"
                        title="Buka editor 3D V4 penuh untuk aset ini (tab Editor 3D V4)"
                      >
                        <Box className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* 1B. INLINE AI CREATOR: 3D ASSET PBR/GOURAUD (triggered by folder [+]) */}
              {selection.kind === 'create_3d' && (
                <form
                  onSubmit={handleGenerateAi3DIntoPack}
                  className="max-w-3xl bg-[#101520] border border-[#1f2937] p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1d2638] pb-3">
                    <div>
                      <h3 className="font-display font-bold text-base text-white flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-amber-400" />
                        <span>Buat Aset 3D PBR Baru dengan AI</span>
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Aset akan langsung mengikuti tema <strong className="text-slate-200">{loadedPack.name}</strong> dan disimpan ke folder Aset 3D.
                        {loadedPack.builtIn && ' (Tema bawaan akan otomatis dikloning ke versi kustom.)'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyThemeSystemPrompt('3d')}
                        className="px-2.5 py-1.5 text-[11px] font-mono bg-[#0b0e14] border border-[#263145] hover:border-amber-400 text-slate-200 flex items-center gap-1"
                        title="Salin System Prompt Aset 3D V4 untuk chat AI eksternal"
                      >
                        <Copy className="w-3 h-3 text-amber-400" />
                        <span>Copy System Prompt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setThemeJsonModal({ kind: '3d', tab: 'json' })}
                        className="px-2.5 py-1.5 text-[11px] font-mono bg-amber-500/15 border border-amber-500/40 hover:border-amber-400 text-amber-200 flex items-center gap-1"
                        title="Tempel JSON Aset 3D dari chat AI eksternal"
                      >
                        <Code2 className="w-3 h-3" />
                        <span>Paste / Editor JSON</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400 font-medium">Kategori Aset</span>
                      <select
                        value={ai3dCategory}
                        onChange={(e) => {
                          const cat = e.target.value as V4AssetCategory;
                          setAi3dCategory(cat);
                          if (cat === 'character') setAi3dRig('biped');
                          else if (cat === 'creature') setAi3dRig('quadruped');
                          else if (cat === 'vehicle') setAi3dRig('vehicle_wheeled');
                          else if (cat === 'flora') setAi3dRig('vegetation');
                          else setAi3dRig('prop_static');
                        }}
                        className="w-full px-2.5 py-2 bg-[#0b0e14] border border-[#263145] text-slate-100 text-xs focus:outline-none focus:border-blue-500"
                      >
                        <option value="character">Karakter (Unarmed)</option>
                        <option value="creature">Makhluk / Monster</option>
                        <option value="weapon">Senjata (Standalone)</option>
                        <option value="building">Bangunan / Landmark</option>
                        <option value="prop">Properti / Item</option>
                        <option value="flora">Flora / Pohon</option>
                        <option value="vehicle">Kendaraan</option>
                      </select>
                    </label>

                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400 font-medium">Tipe Rig Animasi</span>
                      <select
                        value={ai3dRig}
                        onChange={(e) => setAi3dRig(e.target.value as V4RigKind)}
                        className="w-full px-2.5 py-2 bg-[#0b0e14] border border-[#263145] text-slate-100 text-xs focus:outline-none focus:border-blue-500"
                      >
                        <option value="biped">Biped (Humanoid 18-Bone)</option>
                        <option value="mech">Mech / Exosuit</option>
                        <option value="quadruped">Quadruped (Berkaki 4)</option>
                        <option value="reptile">Reptil / Kadal</option>
                        <option value="bird_flying">Burung Terbang / Wyvern</option>
                        <option value="bird_ground">Burung Darat</option>
                        <option value="serpent">Ular / Serpent</option>
                        <option value="insect_hexapod">Serangga 6 Kaki</option>
                        <option value="vehicle_wheeled">Kendaraan Roda</option>
                        <option value="vehicle_hover">Kendaraan Hover</option>
                        <option value="vegetation">Vegetasi (Goyang Angin)</option>
                        <option value="floating_orb">Orb / Kristal Melayang</option>
                        <option value="prop_static">Statis / Senjata / Bangunan</option>
                      </select>
                    </label>

                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400 font-medium">Material Shading</span>
                      <select
                        value={ai3dShading}
                        onChange={(e) => setAi3dShading(e.target.value as V4ShadingMode)}
                        className="w-full px-2.5 py-2 bg-[#0b0e14] border border-[#263145] text-slate-100 text-xs focus:outline-none focus:border-blue-500"
                      >
                        <option value="pbr">Full PBR (Roughness/Metalness/IBL)</option>
                        <option value="gouraud">Gouraud Low-Poly Smooth</option>
                      </select>
                    </label>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-300 font-medium">
                        Deskripsi Model 3D (Bisa Ctrl+V Gambar Referensi)
                      </span>
                      <button
                        type="button"
                        disabled={ai3dBusy || ai3dImages.length >= 3}
                        onClick={() => ai3dFileRef.current?.click()}
                        className="px-2 py-1 bg-[#0b0e14] border border-[#263145] hover:border-amber-400 disabled:opacity-40 text-[11px] font-mono text-slate-300 flex items-center gap-1"
                        title="Lampirkan gambar referensi 3D"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>Gambar {ai3dImages.length}/3</span>
                      </button>
                      <input
                        ref={ai3dFileRef}
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={async (e) => {
                          const remaining = Math.max(0, 3 - ai3dImages.length);
                          const added = await extractImagesFromFileList(e.target.files, remaining);
                          e.target.value = '';
                          if (added.length > 0) {
                            setAi3dImages((prev) => [...prev, ...added].slice(0, 3));
                            onNotify(`${added.length} gambar referensi dilampirkan.`, 'info');
                          }
                        }}
                      />
                    </div>
                    {ai3dImages.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 py-1">
                        {ai3dImages.map((img) => (
                          <div
                            key={img.id}
                            className="relative h-14 w-14 border border-amber-500/40 bg-[#0b0e14] overflow-hidden"
                          >
                            <img src={img.dataUrl} alt={img.name} className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={() => setAi3dImages((prev) => prev.filter((x) => x.id !== img.id))}
                              className="absolute top-0.5 right-0.5 p-0.5 bg-black/80 text-slate-200 hover:text-red-400"
                              title="Hapus gambar"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <textarea
                      rows={3}
                      value={ai3dPrompt}
                      onChange={(e) => setAi3dPrompt(e.target.value)}
                      onPaste={async (e) => {
                        const remaining = Math.max(0, 3 - ai3dImages.length);
                        if (remaining === 0) return;
                        const pasted = await extractImagesFromClipboardEvent(e, remaining);
                        if (pasted.length > 0) {
                          setAi3dImages((prev) => [...prev, ...pasted].slice(0, 3));
                          onNotify(`${pasted.length} gambar referensi di-paste ke pembuat aset 3D.`, 'info');
                        }
                      }}
                      placeholder={
                        ai3dCategory === 'weapon'
                          ? `Contoh: Senapan serbu klasik tema ${loadedPack.name} dengan popor kayu — atau Ctrl+V gambar referensi`
                          : ai3dCategory === 'character'
                            ? `Contoh: Prajurit pengintai tema ${loadedPack.name} (tanpa senjata statis) — atau Ctrl+V gambar referensi`
                            : `Contoh: Pos menara kayu & bambu tema ${loadedPack.name} — atau Ctrl+V gambar referensi`
                      }
                      className="w-full px-3 py-2 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={ai3dBusy || (!ai3dPrompt.trim() && ai3dImages.length === 0)}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-display font-bold text-xs flex items-center gap-2"
                    >
                      {ai3dBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>{ai3dBusy ? 'Memahat Model 3D...' : 'Generate Aset 3D & Simpan ke Tema'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* 1C. INLINE AI CREATOR: MUSIK BGM (triggered by Musik [+] button) */}
              {selection.kind === 'create_bgm' && (
                <form
                  onSubmit={handleGenerateAiBgmIntoPack}
                  className="max-w-3xl bg-[#101520] border border-[#1f2937] p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1d2638] pb-3">
                    <div>
                      <h3 className="font-display font-bold text-base text-white flex items-center gap-2">
                        <Music className="w-4 h-4 text-violet-400" />
                        <span>Buat Musik (BGM) Baru dengan AI</span>
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Komposisi 16-bit multi-channel akan dibuat sesuai tema <strong className="text-slate-200">{loadedPack.name}</strong> dan langsung tersimpan ke folder Musik.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyThemeSystemPrompt('bgm')}
                        className="px-2.5 py-1.5 text-[11px] font-mono bg-[#0b0e14] border border-[#263145] hover:border-violet-400 text-slate-200 flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3 text-violet-400" />
                        <span>Copy System Prompt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setThemeJsonModal({ kind: 'bgm', tab: 'json', slot: aiBgmSlot })
                        }
                        className="px-2.5 py-1.5 text-[11px] font-mono bg-violet-500/15 border border-violet-500/40 hover:border-violet-400 text-violet-200 flex items-center gap-1"
                      >
                        <Code2 className="w-3 h-3" />
                        <span>Paste / Editor JSON</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400 font-medium">Slot Adegan Musik</span>
                      <select
                        value={aiBgmSlot}
                        onChange={(e) => setAiBgmSlot(e.target.value as MusicContextSlot)}
                        className="w-full px-2.5 py-2 bg-[#0b0e14] border border-[#263145] text-slate-100 text-xs focus:outline-none focus:border-violet-500"
                      >
                        <option value="title">title (Layar Judul)</option>
                        <option value="explore">explore (Eksplorasi Dunia)</option>
                        <option value="town">town (Markas / Kota / Bar)</option>
                        <option value="dungeon">dungeon (Zona Bahaya / Hutan)</option>
                        <option value="battle">battle (Pertempuran)</option>
                        <option value="boss">boss (Pertempuran Bos)</option>
                        <option value="victory">victory (Kemenangan)</option>
                      </select>
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400 font-medium">Tempo Target (BPM): {aiBgmBpm}</span>
                      <input
                        type="range"
                        min={76}
                        max={168}
                        value={aiBgmBpm}
                        onChange={(e) => setAiBgmBpm(Number(e.target.value))}
                        className="w-full accent-violet-500 mt-2"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1.5 text-xs">
                    <span className="text-slate-300 font-medium">Arahan Suasana & Instrumen Musik</span>
                    <textarea
                      rows={3}
                      value={aiBgmPrompt}
                      onChange={(e) => setAiBgmPrompt(e.target.value)}
                      placeholder={`Contoh: Musik petualangan misterius tema ${loadedPack.name} dengan melodi flute lembut, bass ritmis, dan perkusi tegang`}
                      className="w-full px-3 py-2 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-400"
                    />
                  </label>

                  <div className="flex items-center justify-end">
                    <button
                      type="submit"
                      disabled={aiBgmBusy || !aiBgmPrompt.trim()}
                      className="px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-display font-bold text-xs flex items-center gap-2"
                    >
                      {aiBgmBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>{aiBgmBusy ? 'Menggubah Musik...' : 'Generate Musik & Simpan ke Tema'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* 1D. INLINE AI CREATOR: EFEK SUARA SFX (triggered by SFX [+] button) */}
              {selection.kind === 'create_sfx' && (
                <form
                  onSubmit={handleGenerateAiSfxIntoPack}
                  className="max-w-3xl bg-[#101520] border border-[#1f2937] p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1d2638] pb-3">
                    <div>
                      <h3 className="font-display font-bold text-base text-white flex items-center gap-2">
                        <Volume2 className="w-4 h-4 text-sky-400" />
                        <span>Buat Efek Suara (SFX) Baru dengan AI</span>
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Desain efek suara multi-gelombang baru (tembakan, tebasan pedang, ledakan, langkah kaki, UI) untuk tema <strong className="text-slate-200">{loadedPack.name}</strong>.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyThemeSystemPrompt('sfx')}
                        className="px-2.5 py-1.5 text-[11px] font-mono bg-[#0b0e14] border border-[#263145] hover:border-sky-400 text-slate-200 flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3 text-sky-400" />
                        <span>Copy System Prompt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setThemeJsonModal({ kind: 'sfx', tab: 'json' })}
                        className="px-2.5 py-1.5 text-[11px] font-mono bg-sky-500/15 border border-sky-500/40 hover:border-sky-400 text-sky-200 flex items-center gap-1"
                      >
                        <Code2 className="w-3 h-3" />
                        <span>Paste / Editor JSON</span>
                      </button>
                    </div>
                  </div>

                  <label className="block space-y-1 text-xs max-w-xs">
                    <span className="text-slate-400 font-medium">Event / Slot Efek Suara</span>
                    <select
                      value={aiSfxSlot}
                      onChange={(e) => setAiSfxSlot(e.target.value as SfxEventSlot)}
                      className="w-full px-2.5 py-2 bg-[#0b0e14] border border-[#263145] text-slate-100 text-xs focus:outline-none focus:border-sky-500"
                    >
                      <option value="attack_ranged">attack_ranged (Tembakan / Panah / Lempar)</option>
                      <option value="attack_melee">attack_melee (Tebasan / Pukulan)</option>
                      <option value="magic_cast">magic_cast (Sihir / Energi)</option>
                      <option value="hit_impact">hit_impact (Benturan / Ledakan)</option>
                      <option value="heal">heal (Penyembuhan / Buff)</option>
                      <option value="loot_pickup">loot_pickup (Ambil Item / Koin)</option>
                      <option value="door_open">door_open (Buka Pintu / Gerbang)</option>
                      <option value="footstep_gravel">footstep_gravel (Langkah Tanah)</option>
                      <option value="ui_click">ui_click (Klik Menu)</option>
                      <option value="victory_fanfare">victory_fanfare (Fanfare Menang)</option>
                      <option value="custom">custom (Kustom)</option>
                    </select>
                  </label>

                  <label className="block space-y-1.5 text-xs">
                    <span className="text-slate-300 font-medium">Deskripsi Karakter Suara SFX</span>
                    <textarea
                      rows={3}
                      value={aiSfxPrompt}
                      onChange={(e) => setAiSfxPrompt(e.target.value)}
                      placeholder={`Contoh: Suara tembakan senapan tajam bergema di hutan tema ${loadedPack.name} dengan hentakan bass cepat`}
                      className="w-full px-3 py-2 bg-[#0b0e14] border border-[#263145] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                    />
                  </label>

                  <div className="flex items-center justify-end">
                    <button
                      type="submit"
                      disabled={aiSfxBusy || !aiSfxPrompt.trim()}
                      className="px-4 py-2 bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-display font-bold text-xs flex items-center gap-2"
                    >
                      {aiSfxBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>{aiSfxBusy ? 'Meracik SFX...' : 'Generate SFX & Simpan ke Tema'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* 2. 2D WORLD MAP PREVIEW & INTEGRITY AUDIT (OPTIONAL) */}
              {selection.kind === 'map2d' && (() => {
                if (!loadedPack.worldMap) {
                  return (
                    <div className="max-w-3xl bg-[#101520] border border-[#1f2937] p-6 space-y-2">
                      <h3 className="font-display font-bold text-base text-white">
                        {projectMode ? 'Proyek Ini Belum Punya Peta 2D' : 'Tema Ini Tidak Menyertakan Peta Dunia 2D'}
                      </h3>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {projectMode
                          ? 'Peta 2D adalah bagian dari proyek game ini. Buka tab "Peta 2D" untuk generate atau menggambar peta, lalu kembali ke sini.'
                          : `Peta 2D bersifat opsional di Database Tema. Tema ${loadedPack.name} difokuskan sebagai pustaka Aset 3D dan Audio.`}
                      </p>
                    </div>
                  );
                }
                const wm = loadedPack.worldMap;
                const assetIdSet = new Set(loadedPack.assetsV4.map((a) => a.id));
                const placed = wm.placedObjects ?? [];
                return (
                  <div className="space-y-5 max-w-5xl">
                    <Map2DPreviewCanvas pack={loadedPack} />

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div className="bg-[#101520] border border-[#1f2937] p-3">
                        <div className="text-[11px] text-slate-400">Ekosistem</div>
                        <div className="text-sm font-mono font-semibold text-white mt-0.5">
                          {wm.ecosystem}
                        </div>
                      </div>
                      <div className="bg-[#101520] border border-[#1f2937] p-3">
                        <div className="text-[11px] text-slate-400">Cuaca & Seed</div>
                        <div className="text-sm font-mono font-semibold text-white mt-0.5 tabular-nums">
                          {wm.weather} · #{wm.seed}
                        </div>
                      </div>
                      <div className="bg-[#101520] border border-[#1f2937] p-3">
                        <div className="text-[11px] text-slate-400">Perairan & Jalan</div>
                        <div className="text-sm font-mono font-semibold text-white mt-0.5 tabular-nums">
                          {(wm.waterBodies ?? []).length} air · {(wm.roads ?? []).length} jalan
                        </div>
                      </div>
                      <div className="bg-[#101520] border border-[#1f2937] p-3">
                        <div className="text-[11px] text-slate-400">Objek Terpasang</div>
                        <div className="text-sm font-mono font-semibold text-white mt-0.5 tabular-nums">
                          {placed.length} objek 3D
                        </div>
                      </div>
                    </div>

                    <div className="bg-[#101520] border border-[#1f2937]">
                      <div className="px-3.5 py-2.5 border-b border-[#1f2937] text-xs font-display font-semibold text-white">
                        Audit Kecocokan Objek Peta dengan Folder Aset 3D
                      </div>
                      {placed.length === 0 ? (
                        <div className="p-4 text-xs text-slate-400">
                          Belum ada objek terpasang di template peta 2D ini.
                        </div>
                      ) : (
                        <div className="divide-y divide-[#182030]">
                          {placed.map((p) => {
                            const exists = assetIdSet.has(p.objectId);
                            return (
                              <div
                                key={p.id}
                                className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {exists ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  ) : (
                                    <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                                  )}
                                  <span className="font-mono text-slate-200 truncate">{p.objectId}</span>
                                  <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                                    ({p.x}, {p.z})
                                  </span>
                                </div>
                                {exists ? (
                                  <button
                                    type="button"
                                    onClick={() => setSelection({ kind: 'asset3d', assetId: p.objectId })}
                                    className="text-[11px] text-blue-400 hover:underline whitespace-nowrap"
                                  >
                                    Lihat Model 3D
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-red-400 whitespace-nowrap">
                                    Tidak ada di Aset 3D tema
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* 3. BGM — PREVIEW SAJA + TOMBOL EDIT */}
              {selection.kind === 'bgm' && selectedBgm && (
                <div className="space-y-4 max-w-4xl">
                  <div className="bg-[#101520] border border-[#1f2937] p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="font-display font-bold text-lg text-white">{selectedBgm.name}</h3>
                      <div className="text-xs font-mono text-slate-400 mt-1 flex flex-wrap items-center gap-2 tabular-nums">
                        <span>Slot: {selection.slot}</span>
                        <span aria-hidden="true">·</span>
                        <span>{selectedBgm.bpm} BPM</span>
                        <span aria-hidden="true">·</span>
                        <span>{selectedBgm.channels.length} channel synth</span>
                        <span aria-hidden="true">·</span>
                        <span>{selectedBgm.totalSteps} step</span>
                      </div>
                    </div>
                    {onRequestEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestEdit({ packId: loadedPack.id, kind: 'audio', assetId: selection.slot })
                        }
                        className="px-4 py-2 text-xs font-display font-semibold bg-violet-600 hover:bg-violet-500 text-white flex items-center gap-2 whitespace-nowrap"
                        title="Buka Studio Musik penuh untuk tema ini (tab Studio Musik)"
                      >
                        <Music className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* 4. SFX — PREVIEW SAJA + TOMBOL EDIT */}
              {selection.kind === 'sfx' && selectedSfx && (
                <div className="space-y-4 max-w-4xl">
                  <div className="bg-[#101520] border border-[#1f2937] p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="font-display font-bold text-lg text-white">{selectedSfx.name}</h3>
                      <div className="text-xs font-mono text-slate-400 mt-1 flex flex-wrap items-center gap-2 tabular-nums">
                        <span>ID: {selectedSfx.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>Event: {selectedSfx.eventSlot}</span>
                        <span aria-hidden="true">·</span>
                        <span>{selectedSfx.layers.length} layer gelombang</span>
                      </div>
                    </div>
                    {onRequestEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestEdit({ packId: loadedPack.id, kind: 'audio', assetId: selection.key })
                        }
                        className="px-4 py-2 text-xs font-display font-semibold bg-sky-600 hover:bg-sky-500 text-white flex items-center gap-2 whitespace-nowrap"
                        title="Buka Studio Musik penuh untuk tema ini (tab Studio Musik)"
                      >
                        <Music className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* 5. SCENARIO OVERVIEW */}
              {selection.kind === 'scenario_overview' && (
                <div className="space-y-5 max-w-4xl">
                  <div className="bg-[#101520] border border-[#1f2937] p-5 space-y-2">
                    <h3 className="font-display font-bold text-xl text-white">
                      {loadedPack.scenario?.title?.id || loadedPack.name}
                    </h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {loadedPack.scenario?.tagline?.id || loadedPack.subtitle}
                    </p>
                    <div className="pt-3 grid grid-cols-2 md:grid-cols-4 gap-3 border-t border-[#1d2638] text-xs font-mono">
                      <div>
                        <div className="text-[10px] text-slate-500">Tema Tempur</div>
                        <div className="text-amber-300 font-semibold">{loadedPack.combatThemeId}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Hero Bawaan</div>
                        <div className="text-slate-100">{loadedPack.defaultHeroName}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Model Hero</div>
                        <button
                          type="button"
                          onClick={() => setSelection({ kind: 'asset3d', assetId: loadedPack.defaultHeroAssetId })}
                          className="text-blue-400 hover:underline text-left"
                        >
                          {loadedPack.defaultHeroAssetId}
                        </button>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Titik Spawn</div>
                        <div className="text-slate-100 tabular-nums">
                          ({loadedPack.scenario?.spawn?.x ?? 0}, {loadedPack.scenario?.spawn?.z ?? 0})
                        </div>
                      </div>
                    </div>
                  </div>

                  {packAudit.issues.length > 0 && (
                    <div className="bg-amber-950/25 border border-amber-700/50 p-4 space-y-1.5">
                      <div className="text-xs font-display font-semibold text-amber-300">
                        Catatan Audit Integritas Tema
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-xs text-amber-200/90">
                        {packAudit.issues.map((issue, i) => (
                          <li key={i}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* 6. SCENARIO ZONES & MISSIONS */}
              {selection.kind === 'scenario_zones' && (
                <div className="space-y-5 max-w-4xl">
                  <div className="bg-[#101520] border border-[#1f2937]">
                    <div className="px-4 py-2.5 border-b border-[#1f2937] text-xs font-display font-semibold text-white">
                      Zona Eksplorasi ({loadedPack.scenario?.zones?.length ?? 0})
                    </div>
                    {(loadedPack.scenario?.zones ?? []).length === 0 ? (
                      <div className="p-4 text-xs text-slate-400">Belum ada zona eksplorasi.</div>
                    ) : (
                      <div className="divide-y divide-[#182030]">
                        {(loadedPack.scenario?.zones ?? []).map((z) => (
                          <div key={z.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                            <span className="text-slate-100 font-medium">{z.labelId || z.id}</span>
                            <span className="font-mono text-slate-400 tabular-nums">
                              pos ({z.x}, {z.z}) · radius {z.radius}m
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-[#101520] border border-[#1f2937]">
                    <div className="px-4 py-2.5 border-b border-[#1f2937] text-xs font-display font-semibold text-white">
                      Daftar Misi ({loadedPack.scenario?.missions?.length ?? 0})
                    </div>
                    {(loadedPack.scenario?.missions ?? []).length === 0 ? (
                      <div className="p-4 text-xs text-slate-400">
                        Belum ada misi terstruktur — Anda bisa meminta AI menambahkan misi di tab Asisten Skenario.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#182030]">
                        {(loadedPack.scenario?.missions ?? []).map((m) => (
                          <div key={m.id} className="px-4 py-3 space-y-1">
                            <div className="text-xs font-semibold text-white">{m.titleId || m.id}</div>
                            <div className="text-[11px] text-slate-400">{m.briefId}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 7. RECRUITMENT HUB PREVIEW */}
              {selection.kind === 'recruit_hub' && (
                <div className="space-y-5 max-w-4xl">
                  <div className="bg-[#101520] border border-[#1f2937] p-5 space-y-3">
                    <div>
                      <div className="text-xs font-mono text-teal-400">
                        {loadedPack.recruitHub.shortLabelId}
                      </div>
                      <h3 className="font-display font-bold text-lg text-white mt-0.5">
                        {loadedPack.recruitHub.venueNameId}
                      </h3>
                      <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                        “{loadedPack.recruitHub.greetingId}”
                      </p>
                    </div>
                    <div className="pt-3 border-t border-[#1d2638] grid grid-cols-2 md:grid-cols-3 gap-3 text-xs font-mono">
                      <div>
                        <div className="text-[10px] text-slate-500">Penjaga / Host</div>
                        <div className="text-slate-100">{loadedPack.recruitHub.keeperNameId}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Mata Uang</div>
                        <div className="text-amber-300">{loadedPack.recruitHub.currencyLabel}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Bangunan 3D</div>
                        {loadedPack.recruitHub.buildingObjectId ? (
                          <button
                            type="button"
                            onClick={() =>
                              setSelection({
                                kind: 'asset3d',
                                assetId: loadedPack.recruitHub.buildingObjectId!,
                              })
                            }
                            className="text-blue-400 hover:underline"
                          >
                            {loadedPack.recruitHub.buildingObjectId}
                          </button>
                        ) : (
                          <span className="text-slate-500">Standar</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="bg-[#101520] border border-[#1f2937]">
                    <div className="px-4 py-2.5 border-b border-[#1f2937] text-xs font-display font-semibold text-white">
                      Kandidat Rekrutmen ({(loadedPack.recruitHub.candidates ?? []).length})
                    </div>
                    <div className="divide-y divide-[#182030]">
                      {(loadedPack.recruitHub.candidates ?? []).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelection({ kind: 'recruit_candidate', candidateId: c.id })}
                          className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-[#161e2e] text-xs"
                        >
                          <div>
                            <div className="font-semibold text-white">{c.name}</div>
                            <div className="text-[11px] text-slate-400">{c.roleId}</div>
                          </div>
                          <div className="text-right font-mono text-[11px] tabular-nums">
                            <div className="text-amber-300">
                              {c.hireCost} {loadedPack.recruitHub.currencyLabel}
                            </div>
                            <div className="text-slate-500">
                              HP {c.hp} · AP {c.ap}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 8. INDIVIDUAL RECRUIT CANDIDATE NPC PREVIEW */}
              {selection.kind === 'recruit_candidate' && selectedCandidate && (() => {
                const hasModel = loadedPack.assetsV4.some((a) => a.id === selectedCandidate.objectId);
                return (
                  <div className="space-y-5 max-w-4xl">
                    <div className="bg-[#101520] border border-[#1f2937] p-5 flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <h3 className="font-display font-bold text-xl text-white">
                          {selectedCandidate.name}
                        </h3>
                        <div className="text-xs text-slate-400 mt-1">
                          {selectedCandidate.roleId} · Doktrin AI: {selectedCandidate.aiDoctrine} · Biaya{' '}
                          {selectedCandidate.hireCost} {loadedPack.recruitHub.currencyLabel}
                        </div>
                        <p className="text-xs text-slate-300 mt-2.5 leading-relaxed">
                          {selectedCandidate.blurbId}
                        </p>
                      </div>
                      {hasModel ? (
                        <button
                          type="button"
                          onClick={() =>
                            setSelection({ kind: 'asset3d', assetId: selectedCandidate.objectId })
                          }
                          className="px-3 py-1.5 text-xs font-display font-medium bg-blue-600/20 border border-blue-500/60 hover:bg-blue-600 hover:text-white text-blue-200 whitespace-nowrap"
                        >
                          Preview Model 3D ({selectedCandidate.objectId})
                        </button>
                      ) : (
                        <span className="text-xs text-amber-400 font-mono">
                          Model {selectedCandidate.objectId} tidak ada di Aset 3D
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-[#101520] border border-[#1f2937] p-4 space-y-2">
                        <div className="text-xs font-display font-semibold text-white">
                          Atribut Dasar (HP {selectedCandidate.hp} · AP {selectedCandidate.ap})
                        </div>
                        <div className="space-y-1.5 font-mono text-xs tabular-nums">
                          {Object.entries(selectedCandidate.attributes).map(([k, val]) => (
                            <div key={k} className="flex items-center gap-3">
                              <span className="w-24 text-slate-400 capitalize">{k}</span>
                              <div className="flex-1 h-2 bg-[#1a2234]">
                                <div
                                  className="h-full bg-amber-400"
                                  style={{ width: `${Math.min(100, (val / 20) * 100)}%` }}
                                />
                              </div>
                              <span className="w-7 text-right text-slate-200">{val}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="bg-[#101520] border border-[#1f2937] p-4 space-y-2">
                        <div className="text-xs font-display font-semibold text-white">
                          Keahlian Tempur & Taktis
                        </div>
                        <div className="space-y-1.5 font-mono text-xs tabular-nums">
                          {Object.entries(selectedCandidate.skills).map(([k, val]) => (
                            <div key={k} className="flex items-center gap-3">
                              <span className="w-24 text-slate-400 capitalize">{k}</span>
                              <div className="flex-1 h-2 bg-[#1a2234]">
                                <div
                                  className="h-full bg-cyan-400"
                                  style={{ width: `${Math.min(100, (val / 10) * 100)}%` }}
                                />
                              </div>
                              <span className="w-7 text-right text-slate-200">{val}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* 9. SCENARIO NPC PREVIEW */}
              {selection.kind === 'scenario_npc' && selectedScenarioNpc && (
                <div className="bg-[#101520] border border-[#1f2937] p-5 max-w-3xl space-y-2">
                  <h3 className="font-display font-bold text-lg text-white">
                    {selectedScenarioNpc.labelId || selectedScenarioNpc.id}
                  </h3>
                  <div className="text-xs font-mono text-slate-400">
                    ID: {selectedScenarioNpc.id} · Model: {selectedScenarioNpc.objectId} · Pos (
                    {selectedScenarioNpc.x}, {selectedScenarioNpc.z})
                  </div>
                </div>
              )}
            </div>
          </main>
        </div>
      )}

      {/* External AI System Prompt & JSON Editor Modal for 3D / BGM / SFX */}
      {themeJsonModal && loadedPack && themeJsonModal.kind === '3d' && (
        <ExternalAiJsonModal<AssetV4Blueprint>
          open
          initialTab={themeJsonModal.tab}
          title="Editor JSON & System Prompt — Aset 3D V4"
          subtitle={`Tema: ${loadedPack.name} · Salin System Prompt ke Chat AI lain, lalu paste JSON model 3D di sini.`}
          systemPrompt={V4_MESH_SYSTEM_PROMPT}
          promptContextHint={buildThemePromptHint('3d')}
          initialData={themeJsonModal.initialData}
          validate={(parsed) => {
            const res = validateV4Blueprint(parsed);
            if (!res.ok) {
              return { ok: false, error: res.error };
            }
            const bp = res.blueprint;
            return {
              ok: true,
              value: bp,
              summary: `${bp.name} (${bp.parts.length} part · ${bp.category} · rig ${bp.rigKind})`,
            };
          }}
          applyLabel="Simpan ke Database"
          onApply={(bp) => {
            const { pack: updated, forked } = upsertAssetProxy(bp);
            onPacksChanged(updated.id);
            setLoadedPackId(updated.id);
            setOpenFolders((prev) => ({
              ...prev,
              assets3d: true,
              assets3d_chars: true,
              assets3d_weapons: true,
              assets3d_env: true,
            }));
            setSelection({ kind: 'asset3d', assetId: bp.id });
            onNotify(
              forked
                ? `Aset 3D "${bp.name}" disimpan ke salinan kustom "${updated.name}".`
                : `Aset 3D "${bp.name}" berhasil disimpan ke tema "${updated.name}".`,
              'ok',
            );
          }}
          onClose={() => setThemeJsonModal(null)}
        />
      )}

      {themeJsonModal && loadedPack && themeJsonModal.kind === 'bgm' && (
        <ExternalAiJsonModal<SnesMusicTrack>
          open
          initialTab={themeJsonModal.tab}
          title="Editor JSON & System Prompt — Musik BGM 16-bit"
          subtitle={`Tema: ${loadedPack.name} · Slot: ${themeJsonModal.slot ?? aiBgmSlot}`}
          systemPrompt={RETRO_MUSIC_SYSTEM_PROMPT}
          promptContextHint={buildThemePromptHint('bgm')}
          initialData={themeJsonModal.initialData}
          validate={(parsed) => {
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
              return { ok: false, error: 'JSON harus berupa objek SnesMusicTrack.' };
            }
            const targetSlot = themeJsonModal.slot ?? aiBgmSlot;
            const track = normalizeSnesTrack(parsed as Record<string, unknown>, targetSlot);
            const totalNotes = track.channels.reduce((acc, c) => acc + c.notes.length, 0);
            if (totalNotes === 0) {
              return { ok: false, error: 'Track musik belum memiliki nada di channels[].notes.' };
            }
            return {
              ok: true,
              value: track,
              summary: `${track.name} · ${track.bpm} BPM · ${track.channels.length} ch · ${totalNotes} nada`,
            };
          }}
          applyLabel="Simpan Musik ke Database"
          onApply={(track) => {
            const targetSlot = themeJsonModal.slot ?? aiBgmSlot;
            const { pack: updated, forked } = upsertBgmProxy(targetSlot, track);
            onPacksChanged(updated.id);
            setLoadedPackId(updated.id);
            setOpenFolders((prev) => ({ ...prev, audio: true, audio_bgm: true }));
            setSelection({ kind: 'bgm', slot: targetSlot });
            snesAudio.playTrack(track, false);
            setPlayingBgmSlot(targetSlot);
            onNotify(
              forked
                ? `Musik "${track.name}" disimpan ke salinan kustom "${updated.name}".`
                : `Musik "${track.name}" berhasil disimpan ke slot ${targetSlot}.`,
              'ok',
            );
          }}
          onClose={() => setThemeJsonModal(null)}
        />
      )}

      {themeJsonModal && loadedPack && themeJsonModal.kind === 'sfx' && (
        <ExternalAiJsonModal<SnesSfxRecipe>
          open
          initialTab={themeJsonModal.tab}
          title="Editor JSON & System Prompt — Efek Suara SFX"
          subtitle={`Tema: ${loadedPack.name} · Event: ${aiSfxSlot}`}
          systemPrompt={RETRO_SFX_SYSTEM_PROMPT}
          promptContextHint={buildThemePromptHint('sfx')}
          initialData={themeJsonModal.initialData}
          validate={(parsed) => {
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
              return { ok: false, error: 'JSON harus berupa objek SnesSfxRecipe.' };
            }
            const recipe = normalizeSnesSfx(parsed as Record<string, unknown>, aiSfxSlot);
            if (!recipe.layers || recipe.layers.length === 0) {
              return { ok: false, error: 'Resep SFX harus memiliki minimal 1 layer gelombang.' };
            }
            return {
              ok: true,
              value: recipe,
              summary: `${recipe.name} · ${recipe.eventSlot} · ${recipe.layers.length} layer`,
            };
          }}
          applyLabel="Simpan SFX ke Database"
          onApply={(recipe) => {
            const sfxKey = themeJsonModal.sfxKey || recipe.id || `sfx_${Date.now().toString(36)}`;
            const { pack: updated, forked } = upsertSfxProxy(sfxKey, recipe);
            onPacksChanged(updated.id);
            setLoadedPackId(updated.id);
            setOpenFolders((prev) => ({ ...prev, audio: true, audio_sfx: true }));
            setSelection({ kind: 'sfx', key: sfxKey });
            snesAudio.playSfxRecipe(recipe, 1.0);
            onNotify(
              forked
                ? `SFX "${recipe.name}" disimpan ke salinan kustom "${updated.name}".`
                : `SFX "${recipe.name}" berhasil disimpan ke tema "${updated.name}".`,
              'ok',
            );
          }}
          onClose={() => setThemeJsonModal(null)}
        />
      )}
    </div>
  );
};
