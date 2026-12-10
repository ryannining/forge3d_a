import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  ImagePlus,
  Loader2,
  MapPin,
  Pause,
  Play,
  RefreshCw,
  RotateCw,
  Sparkles,
  Trash2,
  UserCheck,
  Wand2,
  X,
} from 'lucide-react';
import {
  AssetV4Blueprint,
  CompiledV4Asset,
  DEFAULT_V4_MESH_SETTINGS,
  V4AssetCategory,
  V4Handedness,
  V4MeshPart,
  V4MeshSettings,
  V4RigKind,
  V4ShadingMode,
  V4SurfaceStyle,
  compileV4Blueprint,
  detectSoftwareWebGL,
  disposeCompiledV4Asset,
  validateV4Blueprint,
} from '../engine/v4MeshEngine';
import { V4_RIG_TAXONOMY } from '../engine/v4RigTaxonomy';
import {
  applyGizmoDeltaToV4Part,
  GizmoMode,
  GizmoTransformDelta,
} from '../engine/primitiveTransformPatchV4';
import {
  ALL_V4_ANIM_STATES,
  V4AnimState,
  createV4AnimRuntime,
  stepV4Animation,
} from '../engine/animationEngineV4';
import { loadAiSettings } from '../engine/aiSettings';
import { V4_MESH_SYSTEM_PROMPT, copyTextToClipboard } from '../engine/aiSystemPrompts';
import { ExternalAiJsonModal } from './ExternalAiJsonModal';
import {
  PastedImageAttachment,
  extractImagesFromClipboardEvent,
  extractImagesFromFileList,
} from '../utils/imageClipboard';
import { soundFX } from '../utils/sound';

interface AssetStudioV4Props {
  assets: AssetV4Blueprint[];
  activeHeroId?: string;
  /** Optional asset id to focus on mount (used when opened from the Theme Database). */
  initialAssetId?: string;
  genreContext: string;
  /** Daftar SFX SNES di proyek aktif agar aset 3D senjata bisa di-link langsung ke SFX tertentu. */
  sfxOptions?: Array<{ id: string; name: string; eventSlot: string }>;
  onSaveAsset: (bp: AssetV4Blueprint) => void;
  onDeleteAsset: (id: string) => void;
  onSetHeroAsset: (id: string) => void;
  onPlaceOnMap: (bp: AssetV4Blueprint) => void;
}

const CATEGORIES: { id: V4AssetCategory; label: string }[] = [
  { id: 'character', label: 'Character' },
  { id: 'creature', label: 'Creature' },
  { id: 'vehicle', label: 'Vehicle' },
  { id: 'building', label: 'Building' },
  { id: 'flora', label: 'Flora' },
  { id: 'weapon', label: 'Weapon' },
  { id: 'prop', label: 'Prop' },
];

const RIG_KINDS: { id: V4RigKind; label: string }[] = [
  { id: 'biped', label: 'Biped Humanoid' },
  { id: 'quadruped', label: 'Quadruped Beast' },
  { id: 'bird_flying', label: 'Flying Bird / Dragon' },
  { id: 'reptile', label: 'Reptile / Wyvern' },
  { id: 'serpent', label: 'Serpent' },
  { id: 'insect_hexapod', label: 'Insect / Arachnid' },
  { id: 'mech', label: 'Mech / Golem' },
  { id: 'vehicle_wheeled', label: 'Wheeled Vehicle' },
  { id: 'vehicle_hover', label: 'Hover / Ship' },
  { id: 'floating_orb', label: 'Floating Orb / Drone' },
  { id: 'vegetation', label: 'Wind Vegetation' },
  { id: 'prop_static', label: 'Static Structure / Prop' },
];

interface AssetStudioV4Draft {
  prompt: string;
  category: V4AssetCategory;
  rigKind: V4RigKind;
  shadingMode: V4ShadingMode;
  surfaceStyle: V4SurfaceStyle;
  handedness: V4Handedness;
  weaponLinkedSfxId: string;
  weaponProjectileStyle: NonNullable<AssetV4Blueprint['projectileStyle']>;
  sidebarTab: 'generate' | 'parts' | 'library';
  selectedId: string;
  animState: V4AnimState;
  autoRotate: boolean;
  dockExpanded: boolean;
}

const ASSET_STUDIO_DRAFT_KEY = 'forgecraft3d.asset_studio_v4.draft.v1';

// Module-level session cache so pasted images (base64) & form state survive tab switches without hitting storage quota
let cachedStudioDraft: AssetStudioV4Draft | null = null;
let cachedStudioRefImages: PastedImageAttachment[] = [];

function loadAssetStudioDraft(): AssetStudioV4Draft {
  if (cachedStudioDraft) return cachedStudioDraft;
  const fallback: AssetStudioV4Draft = {
    prompt: '',
    category: 'character',
    rigKind: 'biped',
    shadingMode: 'pbr',
    surfaceStyle: 'faceted',
    handedness: 'right',
    weaponLinkedSfxId: '',
    weaponProjectileStyle: 'bullet',
    sidebarTab: 'generate',
    selectedId: '',
    animState: 'idle',
    autoRotate: true,
    dockExpanded: true,
  };
  try {
    const raw = localStorage.getItem(ASSET_STUDIO_DRAFT_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AssetStudioV4Draft>;
    return {
      ...fallback,
      ...(typeof parsed.prompt === 'string' ? { prompt: parsed.prompt } : {}),
      ...(parsed.category ? { category: parsed.category } : {}),
      ...(parsed.rigKind ? { rigKind: parsed.rigKind } : {}),
      ...(parsed.shadingMode === 'pbr' || parsed.shadingMode === 'gouraud'
        ? { shadingMode: parsed.shadingMode }
        : {}),
      ...(parsed.surfaceStyle === 'faceted' || parsed.surfaceStyle === 'smooth'
        ? { surfaceStyle: parsed.surfaceStyle }
        : {}),
      ...(parsed.handedness === 'left' || parsed.handedness === 'right'
        ? { handedness: parsed.handedness }
        : {}),
      ...(typeof parsed.weaponLinkedSfxId === 'string'
        ? { weaponLinkedSfxId: parsed.weaponLinkedSfxId }
        : {}),
      ...(parsed.weaponProjectileStyle
        ? { weaponProjectileStyle: parsed.weaponProjectileStyle }
        : {}),
      ...(parsed.sidebarTab === 'generate' ||
      parsed.sidebarTab === 'parts' ||
      parsed.sidebarTab === 'library'
        ? { sidebarTab: parsed.sidebarTab }
        : {}),
      ...(typeof parsed.selectedId === 'string' ? { selectedId: parsed.selectedId } : {}),
      ...(parsed.animState ? { animState: parsed.animState } : {}),
      ...(typeof parsed.autoRotate === 'boolean' ? { autoRotate: parsed.autoRotate } : {}),
      ...(typeof parsed.dockExpanded === 'boolean' ? { dockExpanded: parsed.dockExpanded } : {}),
    };
  } catch {
    return fallback;
  }
}

function saveAssetStudioDraft(draft: AssetStudioV4Draft): void {
  cachedStudioDraft = draft;
  try {
    localStorage.setItem(ASSET_STUDIO_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* ignore quota errors */
  }
}

export const AssetStudioV4: React.FC<AssetStudioV4Props> = ({
  assets,
  activeHeroId,
  initialAssetId,
  genreContext,
  sfxOptions = [],
  onSaveAsset,
  onDeleteAsset,
  onSetHeroAsset,
  onPlaceOnMap,
}) => {
  const initialDraft = useMemo(() => loadAssetStudioDraft(), []);

  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialAssetId && assets.some((a) => a.id === initialAssetId)) {
      return initialAssetId;
    }
    if (initialDraft.selectedId && assets.some((a) => a.id === initialDraft.selectedId)) {
      return initialDraft.selectedId;
    }
    return assets[0]?.id ?? '';
  });

  // Focus a specific asset when opened from the Theme Database — only on mount,
  // so later asset prop changes never fight the user's manual selection.
  const initialAssetAppliedRef = useRef(false);
  useEffect(() => {
    if (!initialAssetId || initialAssetAppliedRef.current) return;
    if (assets.some((a) => a.id === initialAssetId)) {
      setSelectedId(initialAssetId);
      initialAssetAppliedRef.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const selectedAsset = useMemo(
    () => assets.find((a) => a.id === selectedId) ?? assets[0] ?? null,
    [assets, selectedId],
  );

  // Sync selection if active project switches
  useEffect(() => {
    if (assets.length > 0 && !assets.some((a) => a.id === selectedId)) {
      setSelectedId(assets[0].id);
    }
  }, [assets, selectedId]);

  // AI Generation form state (restored from draft across tab switches & reloads)
  const [prompt, setPrompt] = useState(initialDraft.prompt);
  const [refImages, setRefImages] = useState<PastedImageAttachment[]>(() => cachedStudioRefImages);
  const refImageInputRef = useRef<HTMLInputElement | null>(null);
  const [category, setCategory] = useState<V4AssetCategory>(initialDraft.category);
  const [rigKind, setRigKind] = useState<V4RigKind>(initialDraft.rigKind);
  const [shadingMode, setShadingMode] = useState<V4ShadingMode>(initialDraft.shadingMode);
  const [surfaceStyle, setSurfaceStyle] = useState<V4SurfaceStyle>(initialDraft.surfaceStyle);
  const [handedness, setHandedness] = useState<V4Handedness>(initialDraft.handedness);
  const [weaponLinkedSfxId, setWeaponLinkedSfxId] = useState<string>(initialDraft.weaponLinkedSfxId);
  const [weaponProjectileStyle, setWeaponProjectileStyle] = useState<
    NonNullable<AssetV4Blueprint['projectileStyle']>
  >(initialDraft.weaponProjectileStyle);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [jsonModalTab, setJsonModalTab] = useState<'json' | 'prompt'>('json');

  // Inspector & Viewport controls
  const [animState, setAnimState] = useState<V4AnimState>(initialDraft.animState);
  const [customClipId, setCustomClipId] = useState<string | null>(null);
  const [animPlaying, setAnimPlaying] = useState(true);
  const [animSpeed, setAnimSpeed] = useState(1.0);
  const [autoRotate, setAutoRotate] = useState(initialDraft.autoRotate);
  const [wireframe, setWireframe] = useState(false);
  const [dockExpanded, setDockExpanded] = useState(initialDraft.dockExpanded);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [sidebarTab, setSidebarTab] = useState<'generate' | 'parts' | 'library'>(
    initialDraft.sidebarTab,
  );
  const [displayMode, setDisplayMode] = useState<'shaded' | 'parts'>('shaded');
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [gizmoEnabled, setGizmoEnabled] = useState(true);
  const [meshStats, setMeshStats] = useState<{ triangles: number; parts: number; height: number }>({
    triangles: 0,
    parts: 0,
    height: 0,
  });

  // Persist draft automatically whenever form fields or selection change
  useEffect(() => {
    saveAssetStudioDraft({
      prompt,
      category,
      rigKind,
      shadingMode,
      surfaceStyle,
      handedness,
      weaponLinkedSfxId,
      weaponProjectileStyle,
      sidebarTab,
      selectedId,
      animState,
      autoRotate,
      dockExpanded,
    });
  }, [
    prompt,
    category,
    rigKind,
    shadingMode,
    surfaceStyle,
    handedness,
    weaponLinkedSfxId,
    weaponProjectileStyle,
    sidebarTab,
    selectedId,
    animState,
    autoRotate,
    dockExpanded,
  ]);

  useEffect(() => {
    cachedStudioRefImages = refImages;
  }, [refImages]);

  // WebGL Refs
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const compiledRef = useRef<CompiledV4Asset | null>(null);
  const animRuntimeRef = useRef(createV4AnimRuntime('idle'));
  const animPlayingRef = useRef(animPlaying);
  const autoRotateRef = useRef(autoRotate);
  const wireframeRef = useRef(wireframe);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const transformControlsRef = useRef<TransformControls | null>(null);
  const gizmoAnchorRef = useRef<THREE.Object3D | null>(null);
  const gizmoDraggingRef = useRef(false);
  const gizmoDragStartRef = useRef<{
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
    scale: THREE.Vector3;
    mode: GizmoMode;
  } | null>(null);
  const selectionOutlineRef = useRef<THREE.LineSegments | null>(null);
  const raycasterRef = useRef(new THREE.Raycaster());
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const skipFramingRef = useRef(false);
  const selectedMeshRef = useRef<THREE.Mesh | null>(null);
  const lastFramedAssetIdRef = useRef<string | null>(null);
  const commitGizmoDragRef = useRef<
    (start: { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3; mode: GizmoMode }, anchor: THREE.Object3D) => void
  >(() => undefined);
  const displayModeRef = useRef(displayMode);
  const gizmoModeRef = useRef(gizmoMode);
  const gizmoEnabledRef = useRef(gizmoEnabled);
  const selectedPartIdRef = useRef(selectedPartId);

  animPlayingRef.current = animPlaying;
  autoRotateRef.current = autoRotate;
  wireframeRef.current = wireframe;
  animRuntimeRef.current.state = animState;
  animRuntimeRef.current.customClipId = customClipId;
  animRuntimeRef.current.speed = animSpeed;
  displayModeRef.current = displayMode;
  gizmoModeRef.current = gizmoMode;
  gizmoEnabledRef.current = gizmoEnabled;
  selectedPartIdRef.current = selectedPartId;

  // Initialize Three.js Studio PBR Viewport once (stable lifecycle!)
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d121c);
    scene.fog = new THREE.FogExp2(0x0d121c, 0.032);
    sceneRef.current = scene;

    const width = Math.max(320, mount.clientWidth);
    const height = Math.max(280, mount.clientHeight);
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.08, 120);
    camera.position.set(2.4, 1.85, 3.1);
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

    // Mandatory studio environment reflection map (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Balanced 3-point lighting rig calibrated for crisp matte low-poly colors
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.78);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5e6, 1.65);
    keyLight.position.set(4.5, 7.5, 5.0);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.65);
    rimLight.position.set(-4.0, 3.8, -4.5);
    scene.add(rimLight);

    // Grounded turntable studio pedestal + subtle grid
    const pedGeo = new THREE.CylinderGeometry(1.75, 1.9, 0.08, 48);
    const pedMat = new THREE.MeshStandardMaterial({
      color: 0x151c29,
      roughness: 0.58,
      metalness: 0.25,
    });
    const pedestal = new THREE.Mesh(pedGeo, pedMat);
    pedestal.position.y = -0.04;
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    const ringGeo = new THREE.RingGeometry(1.72, 1.76, 64);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.4,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.004;
    scene.add(ringMesh);

    const grid = new THREE.GridHelper(16, 16, 0x263245, 0x18202e);
    grid.position.y = -0.08;
    scene.add(grid);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 0.9, 0);
    controls.minDistance = 0.8;
    controls.maxDistance = 18;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();
    controlsRef.current = controls;

    // ---- 3D TransformControls Gizmo (Translate / Rotate / Scale) ----
    const gizmoAnchor = new THREE.Object3D();
    gizmoAnchor.name = 'V4GizmoAnchor';
    scene.add(gizmoAnchor);
    gizmoAnchorRef.current = gizmoAnchor;

    const transformControls = new TransformControls(camera, renderer.domElement);
    const gizmoHelper = transformControls.getHelper();
    scene.add(gizmoHelper);
    transformControls.setMode('translate');
    transformControls.setSize(0.85);
    transformControls.attach(gizmoAnchor);
    gizmoHelper.visible = false;
    transformControlsRef.current = transformControls;

    const _anchorPos = new THREE.Vector3();
    const _anchorQuat = new THREE.Quaternion();
    const _anchorScale = new THREE.Vector3();
    const _parentInv = new THREE.Matrix4();
    const _previewMat = new THREE.Matrix4();

    const handleDraggingChanged = (e: { value: unknown }) => {
      const down = Boolean(e.value);
      gizmoDraggingRef.current = down;
      controls.enabled = !down;
      if (e.value) {
        _anchorPos.copy(gizmoAnchor.position);
        _anchorQuat.copy(gizmoAnchor.quaternion);
        _anchorScale.copy(gizmoAnchor.scale);
        gizmoDragStartRef.current = {
          pos: _anchorPos.clone(),
          quat: _anchorQuat.clone(),
          scale: _anchorScale.clone(),
          mode: gizmoModeRef.current,
        };
      } else {
        const start = gizmoDragStartRef.current;
        gizmoDragStartRef.current = null;
        if (start) {
          commitGizmoDragRef.current(start, gizmoAnchor);
        }
      }
    };
    const handleObjectChange = () => {
      if (!gizmoDraggingRef.current) return;
      const mesh = selectedMeshRef.current;
      if (!mesh || !mesh.parent) return;
      mesh.parent.updateWorldMatrix(true, false);
      _parentInv.copy(mesh.parent.matrixWorld).invert();
      _previewMat.copy(gizmoAnchor.matrix).premultiply(_parentInv);
      _previewMat.decompose(mesh.position, mesh.quaternion, mesh.scale);
    };
    transformControls.addEventListener('dragging-changed', handleDraggingChanged);
    transformControls.addEventListener('objectChange', handleObjectChange);
    transformControls.addEventListener('mouseUp', handleObjectChange);

    // ---- Raycast picking: click a part in the 3D viewport to select it ----
    const pickAt = (e: PointerEvent) => {
      const compiled = compiledRef.current;
      const cam = cameraRef.current;
      if (!compiled || !cam) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycasterRef.current.setFromCamera(ndc, cam);
      const hits = raycasterRef.current.intersectObjects([compiled.root], true);
      const hit = hits.find((h) => (h.object as THREE.Mesh).isMesh && (h.object.userData as Record<string, unknown>).v4PartId);
      if (hit) {
        const partId = (hit.object.userData as Record<string, unknown>).v4PartId as string;
        setSelectedPartId(partId);
        setSidebarTab('parts');
        soundFX.playClick();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      pointerDownRef.current = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      const down = pointerDownRef.current;
      pointerDownRef.current = null;
      if (!down) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      if (transformControls.axis !== null || gizmoDraggingRef.current) return;
      pickAt(e);
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize observer
    const ro = new ResizeObserver(() => {
      if (!mount) return;
      const w = Math.max(240, mount.clientWidth);
      const h = Math.max(220, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(mount);

    let frameId = 0;
    let disposed = false;
    let lastTs = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const compiled = compiledRef.current;
      if (compiled) {
        // Pause idle animation while interacting/spawning a part so the model stays
        // still during gizmo editing (otherwise bones keep moving on their own).
        const editingLocked =
          gizmoDraggingRef.current || Boolean(selectedPartIdRef.current && gizmoEnabledRef.current);
        if (animPlayingRef.current && !editingLocked) {
          stepV4Animation(compiled, animRuntimeRef.current, dt);
        }
        if (autoRotateRef.current && !isSoftwareGl) {
          compiled.root.rotation.y += dt * 0.35;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      transformControls.removeEventListener('dragging-changed', handleDraggingChanged);
      transformControls.removeEventListener('objectChange', handleObjectChange);
      transformControls.removeEventListener('mouseUp', handleObjectChange);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      transformControls.dispose();
      scene.remove(gizmoHelper);
      scene.remove(gizmoAnchor);
      if (transformControlsRef.current === transformControls) transformControlsRef.current = null;
      if (gizmoAnchorRef.current === gizmoAnchor) gizmoAnchorRef.current = null;
      controls.dispose();
      if (compiledRef.current) {
        scene.remove(compiledRef.current.root);
        disposeCompiledV4Asset(compiledRef.current);
        compiledRef.current = null;
      }
      envTex.dispose();
      pedGeo.dispose();
      pedMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
    };
  }, []);

  // Recompile active V4 asset whenever blueprint or shading changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (compiledRef.current) {
      scene.remove(compiledRef.current.root);
      disposeCompiledV4Asset(compiledRef.current);
      compiledRef.current = null;
    }
    if (!selectedAsset) return;

    const compiled = compileV4Blueprint(selectedAsset, {
      overrideShading: selectedAsset.shadingMode,
      overrideSurfaceStyle: selectedAsset.surfaceStyle ?? 'faceted',
    });
    for (const [id, mesh] of compiled.partMeshes.entries()) {
      mesh.userData.v4PartId = id;
      mesh.userData.restLocal = {
        pos: mesh.position.clone(),
        quat: mesh.quaternion.clone(),
        scale: mesh.scale.clone(),
      };
    }
    scene.add(compiled.root);
    compiledRef.current = compiled;
    setMeshStats({
      triangles: compiled.triangleCount,
      parts: selectedAsset.parts.length,
      height: Number(compiled.boundingSize.y.toFixed(2)),
    });

    // Frame the camera only when switching to a different asset (never on slider/part edits).
    const needsFraming =
      lastFramedAssetIdRef.current !== selectedAsset.id && !skipFramingRef.current;
    skipFramingRef.current = false;
    if (needsFraming) {
      const h = Math.max(0.8, compiled.boundingSize.y);
      const maxDim = Math.max(compiled.boundingSize.x, compiled.boundingSize.y, compiled.boundingSize.z, 1.2);
      if (controlsRef.current && cameraRef.current) {
        controlsRef.current.target.set(0, h * 0.48, 0);
        cameraRef.current.position.set(maxDim * 1.35, h * 0.85 + 0.45, maxDim * 1.7);
        controlsRef.current.update();
      }
      lastFramedAssetIdRef.current = selectedAsset.id;
    }
  }, [selectedAsset]);

  // Apply wireframe toggle live without recompiling
  useEffect(() => {
    const compiled = compiledRef.current;
    if (!compiled) return;
    compiled.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
        if (mat && 'wireframe' in mat) {
          mat.wireframe = wireframe;
        }
      }
    });
  }, [wireframe, selectedAsset]);

  // Commit gizmo drag delta back into the blueprint JSON (natural fields first).
  useEffect(() => {
    commitGizmoDragRef.current = (start, anchor) => {
      try {
        if (!selectedAsset) return;
        const partIdx = selectedAsset.parts.findIndex((p) => p.id === selectedPartIdRef.current);
        if (partIdx < 0) return;
        const spec = selectedAsset.parts[partIdx];
        const dp: [number, number, number] = [
          anchor.position.x - start.pos.x,
          anchor.position.y - start.pos.y,
          anchor.position.z - start.pos.z,
        ];
        const dq = anchor.quaternion.clone().multiply(start.quat.clone().invert());
        const dqT: [number, number, number, number] = [dq.x, dq.y, dq.z, dq.w];
        const ds: [number, number, number] = [
          start.scale.x > 1e-6 ? anchor.scale.x / start.scale.x : 1,
          start.scale.y > 1e-6 ? anchor.scale.y / start.scale.y : 1,
          start.scale.z > 1e-6 ? anchor.scale.z / start.scale.z : 1,
        ];
        const delta: GizmoTransformDelta = {
          mode: start.mode,
          deltaPos: dp,
          deltaQuat: dqT,
          deltaScale: ds,
        };
        const nextSpec = applyGizmoDeltaToV4Part(spec, delta);
        if (nextSpec === spec) return; // no actual change — skip pointless save & recompile
        skipFramingRef.current = true;
        onSaveAsset({
          ...selectedAsset,
          parts: selectedAsset.parts.map((p, i) => (i === partIdx ? nextSpec : p)),
        });
      } catch (err) {
        // Never let a gizmo commit crash the app (would hard-reload & reset selection).
        console.error('[AssetStudioV4] gizmo commit failed:', err);
      }
    };
  }, [selectedAsset, onSaveAsset]);

  // Selection styling: outline highlight + gizmo anchor synced to the selected part.
  useEffect(() => {
    const compiled = compiledRef.current;
    if (!compiled) return;

    // Clear any leftover gizmo-transform preview from a previous interaction so the
    // model always returns to its authored rest pose when re-selecting parts.
    if (!gizmoDraggingRef.current) {
      compiled.root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          const m = o as THREE.Mesh;
          const rl = m.userData.restLocal as
            | { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }
            | undefined;
          if (rl) {
            m.position.copy(rl.pos);
            m.quaternion.copy(rl.quat);
            m.scale.copy(rl.scale);
          }
        } else if ((o as THREE.Group).isGroup && (o.userData.restPos as THREE.Vector3 | undefined)) {
          o.position.copy(o.userData.restPos as THREE.Vector3);
          o.quaternion.identity();
        }
      });
    }

    if (selectionOutlineRef.current) {
      const prev = selectionOutlineRef.current;
      if (prev.parent) prev.parent.remove(prev);
      prev.geometry.dispose();
      (prev.material as THREE.Material).dispose();
      selectionOutlineRef.current = null;
    }
    const mesh = selectedPartId ? (compiled.partMeshes.get(selectedPartId) ?? null) : null;
    selectedMeshRef.current = (mesh as THREE.Mesh | null) ?? null;
    const anchor = gizmoAnchorRef.current;
    const tc = transformControlsRef.current;
    if (!mesh || !anchor || !tc) {
      if (tc) tc.getHelper().visible = false;
      return;
    }
    const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, 18);
    const lines = new THREE.LineSegments(
      edgesGeo,
      new THREE.LineBasicMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.9,
        depthTest: false,
      }),
    );
    lines.renderOrder = 10;
    mesh.add(lines);
    selectionOutlineRef.current = lines;

    mesh.updateWorldMatrix(true, false);
    const center = new THREE.Vector3();
    new THREE.Box3().setFromObject(mesh).getCenter(center);
    anchor.position.copy(center);
    anchor.quaternion.identity();
    anchor.scale.setScalar(1);
    tc.attach(anchor);
    tc.setMode(gizmoModeRef.current);
    tc.getHelper().visible = gizmoEnabledRef.current && displayModeRef.current !== 'parts';
  }, [selectedPartId, displayMode, selectedAsset]);

  // Sync gizmo mode/enabled toggle.
  useEffect(() => {
    const tc = transformControlsRef.current;
    if (!tc) return;
    tc.setMode(gizmoModeRef.current);
    tc.getHelper().visible = Boolean(
      selectedPartIdRef.current && gizmoEnabledRef.current && displayModeRef.current !== 'parts',
    );
  }, [gizmoMode, gizmoEnabled, displayMode]);

  // Part Map visualization: tint each mesh by its bone group color.
  useEffect(() => {
    const compiled = compiledRef.current;
    if (!compiled) return;
    const PART_COLORS = [
      0x5b8def, 0xf2a541, 0x59c06c, 0xe05c7a, 0xa678d8,
      0x45c2c9, 0xd9c15a, 0xcf6a4a, 0x7fa86b, 0xb5744f,
      0x6680d8, 0xdfa95f, 0x72b970, 0xd98d5e, 0x9a7fe0,
    ];
    const hash = (s: string) => {
      let h = 0;
      for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
      return h;
    };
    compiled.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        const boneName = m.parent?.name ?? 'root';
        if (displayModeRef.current === 'parts') {
          if (!m.userData.originalMaterial) m.userData.originalMaterial = m.material;
          const idx = hash(boneName) % PART_COLORS.length;
          const next = new THREE.MeshLambertMaterial({
            color: PART_COLORS[idx],
            emissive: 0x000000,
            transparent: false,
            side: THREE.DoubleSide,
          });
          if (m.material !== m.userData.originalMaterial) (m.material as THREE.Material).dispose();
          m.material = next;
        } else if (m.userData.originalMaterial) {
          const old = m.userData.originalMaterial as THREE.Material;
          if (m.material !== old) (m.material as THREE.Material).dispose();
          m.material = old;
          delete m.userData.originalMaterial;
        }
      }
    });
  }, [displayMode, selectedAsset]);

  const handleGenerate = async (refineExisting = false) => {
    if (!prompt.trim() && refImages.length === 0) {
      setErrorMsg('Tuliskan deskripsi atau paste gambar referensi (Ctrl+V) terlebih dahulu.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusNotice(null);
    soundFX.playClick();
    try {
      const aiPrefs = loadAiSettings();
      const resp = await fetch('/api/assets/generate-v4', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          images: refImages.map(({ mimeType, data }) => ({ mimeType, data })),
          category: refineExisting && selectedAsset ? selectedAsset.category : category,
          rigKind: refineExisting && selectedAsset ? selectedAsset.rigKind : rigKind,
          shadingMode: refineExisting && selectedAsset ? selectedAsset.shadingMode : shadingMode,
          surfaceStyle:
            refineExisting && selectedAsset ? selectedAsset.surfaceStyle ?? surfaceStyle : surfaceStyle,
          handedness:
            (refineExisting && selectedAsset
              ? selectedAsset.rigKind === 'biped' || selectedAsset.rigKind === 'mech'
              : rigKind === 'biped' || rigKind === 'mech')
              ? refineExisting && selectedAsset
                ? selectedAsset.handedness ?? 'right'
                : handedness
              : undefined,
          genreContext,
          model: aiPrefs.model,
          provider: aiPrefs.provider,
          openaiModel: aiPrefs.openaiModel,
          ai: aiPrefs,
          existingBlueprint: refineExisting && selectedAsset ? selectedAsset : undefined,
        }),
      });
      const data = (await resp.json()) as { blueprint?: AssetV4Blueprint; error?: string };
      if (!resp.ok || !data.blueprint) {
        throw new Error(data.error || 'Gagal membuat model 3D V4.');
      }
      const effectiveCategory = refineExisting && selectedAsset ? selectedAsset.category : category;
      const nextBp: AssetV4Blueprint = {
        ...data.blueprint,
        id: refineExisting && selectedAsset ? selectedAsset.id : `v4_${Date.now().toString(36)}`,
        genreTag: genreContext,
        linkedSfxId:
          effectiveCategory === 'weapon'
            ? weaponLinkedSfxId || data.blueprint.linkedSfxId || undefined
            : data.blueprint.linkedSfxId,
        projectileStyle:
          effectiveCategory === 'weapon'
            ? weaponProjectileStyle || data.blueprint.projectileStyle
            : data.blueprint.projectileStyle,
        createdAt: Date.now(),
      };
      onSaveAsset(nextBp);
      setSelectedId(nextBp.id);
      setStatusNotice(
        refineExisting
          ? `Model "${nextBp.name}" berhasil diperhalus (${nextBp.parts.length} bagian V4).`
          : `Model baru "${nextBp.name}" selesai dibuat (${nextBp.parts.length} bagian V4).`,
      );
      soundFX.playCraft();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan saat generate model V4.');
      soundFX.playWarning();
    } finally {
      setBusy(false);
    }
  };

  const updateSelectedPart = (partId: string, patch: Partial<V4MeshPart>) => {
    if (!selectedAsset) return;
    const next: AssetV4Blueprint = {
      ...selectedAsset,
      parts: selectedAsset.parts.map((p) => (p.id === partId ? { ...p, ...patch } : p)),
    };
    onSaveAsset(next);
  };

  const updateMeshSettings = (patch: Partial<V4MeshSettings>) => {
    if (!selectedAsset) return;
    const cur = { ...DEFAULT_V4_MESH_SETTINGS, ...(selectedAsset.meshSettings ?? {}) };
    onSaveAsset({ ...selectedAsset, meshSettings: { ...cur, ...patch } });
  };

  const toggleAssetShading = (mode: V4ShadingMode) => {
    if (!selectedAsset) return;
    onSaveAsset({ ...selectedAsset, shadingMode: mode });
    soundFX.playClick();
  };

  const toggleAssetSurfaceStyle = (style: V4SurfaceStyle) => {
    if (!selectedAsset) return;
    onSaveAsset({ ...selectedAsset, surfaceStyle: style });
    soundFX.playClick();
  };

  const toggleAssetHandedness = (hand: V4Handedness) => {
    if (!selectedAsset) return;
    onSaveAsset({ ...selectedAsset, handedness: hand });
    soundFX.playClick();
  };

  const handleExportAssetJson = () => {
    if (!selectedAsset) return;
    const blob = new Blob([JSON.stringify(selectedAsset, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedAsset.id}.v4mesh.json`;
    a.click();
    URL.revokeObjectURL(url);
    soundFX.playClick();
  };

  const v4PromptContextHint = useMemo(() => {
    const lines = [
      `Target Category: ${category}`,
      `Target Rig Kind: ${rigKind}`,
      `Preferred Shading Mode: ${shadingMode}`,
      `Surface Style: ${surfaceStyle} (${surfaceStyle === 'faceted' ? 'crisp low-poly' : 'smooth'})`,
    ];
    if (rigKind === 'biped' || rigKind === 'mech') {
      lines.push(`Dominant Hand: ${handedness}`);
    }
    if (genreContext) lines.push(`Game World Theme Context: ${genreContext}`);
    if (prompt.trim()) lines.push(`User Draft Request: ${prompt.trim()}`);
    return lines.join('\n');
  }, [category, rigKind, shadingMode, surfaceStyle, handedness, genreContext, prompt]);

  const handleQuickCopyV4Prompt = async () => {
    const full = `${V4_MESH_SYSTEM_PROMPT}\n\n---\nKONTEKS TARGET SAAT INI:\n${v4PromptContextHint}`;
    const ok = await copyTextToClipboard(full);
    soundFX.playClick();
    if (ok) {
      setStatusNotice('System Prompt 3D V4 tersalin! Paste ke Chat AI lain lalu tempel JSON hasilnya di Editor JSON.');
    } else {
      setJsonModalTab('prompt');
      setJsonModalOpen(true);
    }
  };

  const validateExternalV4Json = (parsed: unknown) => {
    const res = validateV4Blueprint(parsed);
    if (!res.ok) return { ok: false, error: res.error };
    const bp = res.blueprint;
    return {
      ok: true,
      value: bp,
      summary: `Valid · "${bp.name}" (${bp.parts.length} parts · ${bp.category} · rig ${bp.rigKind})`,
    };
  };

  const activePart = selectedAsset?.parts.find((p) => p.id === selectedPartId) ?? selectedAsset?.parts[0] ?? null;

  const activePartIndex = useMemo(() => {
    if (!selectedAsset || !selectedPartId) return undefined;
    const idx = selectedAsset.parts.findIndex((p) => p.id === selectedPartId);
    return idx >= 0 ? idx : undefined;
  }, [selectedAsset, selectedPartId]);

  const partGroupOptions = useMemo(() => {
    if (!selectedAsset) return [];
    const taxonomy = V4_RIG_TAXONOMY[selectedAsset.rigKind] ?? V4_RIG_TAXONOMY.prop_static;
    const names = new Set<string>();
    for (const s of taxonomy.parts) names.add(s.part);
    for (const p of selectedAsset.parts) {
      if (typeof p.part === 'string' && p.part.trim()) names.add(p.part.trim());
    }
    return Array.from(names);
  }, [selectedAsset]);

  const meshSettings = useMemo<V4MeshSettings>(
    () => ({ ...DEFAULT_V4_MESH_SETTINGS, ...(selectedAsset?.meshSettings ?? {}) }),
    [selectedAsset],
  );

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#0B0E14] text-slate-100">
      {/* Left Workbench Inspector (Outside 3D Canvas — Zero Viewport Occlusion) */}
      <aside className="flex w-[340px] shrink-0 flex-col border-r border-white/10 bg-[#111621]">
        {/* Sub-Navigation Segmented Control */}
        <div className="border-b border-white/10 p-3">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0B0E14] p-1">
            {(
              [
                { id: 'generate', label: 'AI Sculpt' },
                { id: 'parts', label: 'Materials' },
                { id: 'library', label: `Library (${assets.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  setSidebarTab(tab.id);
                  soundFX.playClick();
                }}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  sidebarTab === tab.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Inspector Body */}
        <div className="studio-scroll flex-1 overflow-y-auto p-4 space-y-5">
          {sidebarTab === 'generate' && (
            <>
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  V4 Smooth 3D Mesh Generator
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Buat karakter, monster, kendaraan, bangunan, atau senjata smooth PBR/Gouraud lengkap dengan tulang animasi artikulasi.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-slate-300">
                      Deskripsi Aset 3D (Bisa Ctrl+V Gambar)
                    </label>
                    <button
                      type="button"
                      disabled={busy || refImages.length >= 3}
                      onClick={() => refImageInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded border border-white/15 bg-[#0B0E14] px-2 py-0.5 text-[10px] font-mono text-slate-300 hover:border-blue-500 hover:text-blue-300 disabled:opacity-40"
                      title="Lampirkan gambar konsep/referensi 3D"
                    >
                      <ImagePlus className="h-3 w-3" />
                      <span>Gambar {refImages.length}/3</span>
                    </button>
                    <input
                      ref={refImageInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={async (e) => {
                        const remaining = Math.max(0, 3 - refImages.length);
                        const added = await extractImagesFromFileList(e.target.files, remaining);
                        e.target.value = '';
                        if (added.length > 0) {
                          setRefImages((prev) => [...prev, ...added].slice(0, 3));
                          setStatusNotice(`${added.length} gambar referensi dilampirkan.`);
                        }
                      }}
                    />
                  </div>
                  {refImages.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {refImages.map((img) => (
                        <div
                          key={img.id}
                          className="relative h-14 w-14 overflow-hidden rounded border border-blue-500/40 bg-[#0B0E14]"
                        >
                          <img src={img.dataUrl} alt={img.name} className="h-full w-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setRefImages((prev) => prev.filter((x) => x.id !== img.id))}
                            className="absolute right-0.5 top-0.5 rounded bg-black/80 p-0.5 text-slate-200 hover:text-red-400"
                            title="Hapus gambar referensi"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <textarea
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onPaste={async (e) => {
                      const remaining = Math.max(0, 3 - refImages.length);
                      if (remaining === 0) return;
                      const pasted = await extractImagesFromClipboardEvent(e, remaining);
                      if (pasted.length > 0) {
                        setRefImages((prev) => [...prev, ...pasted].slice(0, 3));
                        setStatusNotice(`${pasted.length} gambar referensi di-paste ke AI Sculpt.`);
                      }
                    }}
                    rows={4}
                    placeholder="Contoh: Ksatria naga lapis baja obsidian emas dengan sayap kristal menyala — atau tekan Ctrl+V untuk paste gambar referensi..."
                    className="w-full resize-none rounded-lg border border-white/10 bg-[#0B0E14] p-3 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">Kategori</label>
                    <select
                      value={category}
                      onChange={(e) => {
                        const c = e.target.value as V4AssetCategory;
                        setCategory(c);
                        if (c === 'character') setRigKind('biped');
                        else if (c === 'vehicle') setRigKind('vehicle_hover');
                        else if (c === 'flora') setRigKind('vegetation');
                        else if (c === 'building' || c === 'prop' || c === 'weapon') setRigKind('prop_static');
                      }}
                      className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">Rig Animasi</label>
                    <select
                      value={rigKind}
                      onChange={(e) => setRigKind(e.target.value as V4RigKind)}
                      className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    >
                      {RIG_KINDS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Pipeline Shading</label>
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#0B0E14] p-1">
                    {(['pbr', 'gouraud'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setShadingMode(m)}
                        className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                          shadingMode === m
                            ? 'bg-[#1D2636] text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {m === 'pbr' ? 'Low-Poly PBR (Matte)' : 'Gouraud Retro'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Gaya Permukaan</label>
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#0B0E14] p-1">
                    {(['faceted', 'smooth'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSurfaceStyle(s)}
                        className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                          surfaceStyle === s
                            ? 'bg-[#1D2636] text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {s === 'faceted' ? 'Low-Poly Faceted' : 'Smooth'}
                      </button>
                    ))}
                  </div>
                </div>

                {(rigKind === 'biped' || rigKind === 'mech') && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">Tangan Dominan (Senjata & Attack)</label>
                    <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#0B0E14] p-1">
                      {(['right', 'left'] as const).map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setHandedness(h)}
                          className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                            handedness === h
                              ? 'bg-[#1D2636] text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {h === 'right' ? 'Tangan Kanan' : 'Tangan Kiri (Kidal)'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {(category === 'character' || category === 'creature') && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200 leading-snug">
                    Karakter digenerate <strong>tanpa senjata statis</strong> (tangan kosong) agar senjata bisa diganti dinamis sesuai skenario.
                  </div>
                )}

                {category === 'weapon' && (
                  <div className="rounded-lg border border-blue-500/30 bg-[#0B0E14] p-2.5 space-y-2">
                    <div className="text-[11px] font-semibold text-blue-300">
                      Link Senjata ke SFX & Proyektil
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-mono text-slate-400">
                        Efek Suara (SFX) saat digunakan
                      </label>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={weaponLinkedSfxId}
                          onChange={(e) => setWeaponLinkedSfxId(e.target.value)}
                          className="flex-1 rounded border border-white/10 bg-[#131822] px-2 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                        >
                          <option value="">Otomatis sesuai tema</option>
                          {sfxOptions.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.eventSlot})
                            </option>
                          ))}
                        </select>
                        {weaponLinkedSfxId && (
                          <button
                            type="button"
                            onClick={() => soundFX.playSfxById(weaponLinkedSfxId)}
                            className="px-2 py-1.5 rounded border border-blue-500/40 bg-blue-500/15 text-[11px] text-blue-200 hover:bg-blue-500/30"
                            title="Tes putar SFX"
                          >
                            Tes
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-mono text-slate-400">
                        Gaya Proyektil / Serangan
                      </label>
                      <select
                        value={weaponProjectileStyle}
                        onChange={(e) =>
                          setWeaponProjectileStyle(
                            e.target.value as NonNullable<AssetV4Blueprint['projectileStyle']>,
                          )
                        }
                        className="w-full rounded border border-white/10 bg-[#131822] px-2 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="bullet">Peluru / Senjata Api (Bullet)</option>
                        <option value="arrow">Anak Panah / Busur (Arrow)</option>
                        <option value="magic">Proyektil Sihir / Mana (Magic)</option>
                        <option value="laser">Laser / Plasma (Sci-Fi)</option>
                        <option value="rocket">Roket / Meriam AoE (Rocket)</option>
                        <option value="grenade">Granat / Botol Api Lempar</option>
                        <option value="rock">Lempar Batu / Proyektil Fisik</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleGenerate(false)}
                    className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {busy ? 'Menyusun Mesh 3D V4...' : 'Generate Aset 3D V4 Baru'}
                  </button>

                  {selectedAsset && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleGenerate(true)}
                      className="flex items-center justify-center gap-2 rounded-lg border border-white/12 bg-[#171E2C] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2738] disabled:opacity-50"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      Sempurnakan Model Aktif dengan Prompt Ini
                    </button>
                  )}

                  {/* External AI Chat Workflow: Copy System Prompt + JSON Editor/Paste */}
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={handleQuickCopyV4Prompt}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/12 px-2.5 py-2 text-[11px] font-semibold text-amber-200 transition-colors hover:bg-amber-500/20 whitespace-nowrap"
                      title="Salin System Prompt 3D V4 untuk dipakai di ChatGPT / Claude / Gemini / DeepSeek"
                    >
                      <Copy className="h-3.5 w-3.5 shrink-0" />
                      <span>Copy Prompt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setJsonModalTab('json');
                        setJsonModalOpen(true);
                        soundFX.playClick();
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-blue-500/45 bg-blue-500/12 px-2.5 py-2 text-[11px] font-semibold text-blue-200 transition-colors hover:bg-blue-500/20 whitespace-nowrap"
                      title="Buka Editor JSON untuk edit manual atau paste hasil JSON dari Chat AI lain"
                    >
                      <Code2 className="h-3.5 w-3.5 shrink-0" />
                      <span>Editor JSON</span>
                    </button>
                  </div>
                </div>

                {errorMsg && (
                  <div className="rounded-lg border border-red-500/30 bg-red-950/40 p-2.5 text-xs text-red-200">
                    {errorMsg}
                  </div>
                )}
                {statusNotice && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 p-2.5 text-xs text-emerald-200">
                    {statusNotice}
                  </div>
                )}
              </div>

              {/* Quick Genre Prompt Ideas */}
              <div className="border-t border-white/10 pt-4">
                <div className="mb-2 text-xs font-medium text-slate-400">Inspirasi Prompt Cepat</div>
                <div className="space-y-1.5">
                  {[
                    {
                      label: 'Naga Biru Bersayap (Low-Poly)',
                      cat: 'creature' as V4AssetCategory,
                      rig: 'bird_flying' as V4RigKind,
                      p: 'Naga fantasi low-poly matte warna biru royal dengan perut putih krem, 4 kaki kokoh berpijak dengan cakar putih, moncong tegas, tanduk kuning emas melengkung, duri punggung emas, dan sayap kelelawar biru dengan tulang sayap kuning emas',
                    },
                    {
                      label: 'Mech Penjaga Berat',
                      cat: 'creature' as V4AssetCategory,
                      rig: 'mech' as V4RigKind,
                      p: 'Robot mech tempur warna putih keramik dan oranye industri, kokpit kaca gelap, bahu meriam kembar dan reaktor inti menyala',
                    },
                    {
                      label: 'Kastil Menara Batu',
                      cat: 'building' as V4AssetCategory,
                      rig: 'prop_static' as V4RigKind,
                      p: 'Menara pengawas abad pertengahan dari batu granit, atap kerucut merah tua, pintu kayu ek dan lentera sihir di puncak',
                    },
                  ].map((ex) => (
                    <button
                      key={ex.label}
                      type="button"
                      onClick={() => {
                        setPrompt(ex.p);
                        setCategory(ex.cat);
                        setRigKind(ex.rig);
                      }}
                      className="w-full rounded-lg border border-white/8 bg-[#0B0E14] px-3 py-2 text-left text-xs text-slate-300 transition-colors hover:border-blue-500/40 hover:text-white"
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {sidebarTab === 'parts' && selectedAsset && (
            <div className="space-y-4">
              {/* Mesh Sculpt Settings (poly count + generic normal blend) — saved in JSON header */}
              <div className="space-y-3 rounded-lg border border-white/10 bg-[#0B0E14] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">Mesh Sculpt</span>
                  <span className="font-mono-tabular text-[10px] text-slate-500">
                    {meshSettings.polyScale.toFixed(2)}× ·{' '}
                    {meshSettings.genericBlendRadius === 0
                      ? 'blend off'
                      : `${(meshSettings.genericBlendRadius * 100).toFixed(1)}cm`}
                    {' '}· joint {meshSettings.jointBlendRadius > 0
                      ? `${(meshSettings.jointBlendRadius * 100).toFixed(0)}cm`
                      : 'auto'}
                  </span>
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs text-slate-400">
                    <span>Poly Count</span>
                    <span className="font-mono-tabular text-slate-200">
                      {meshSettings.polyScale.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={1.5}
                    step={0.05}
                    value={meshSettings.polyScale}
                    onChange={(e) => updateMeshSettings({ polyScale: Number(e.target.value) })}
                    className="w-full accent-blue-500"
                  />
                  <div className="mt-0.5 flex justify-between text-[10px] text-slate-600">
                    <span>Ultra Low</span>
                    <span>Smooth</span>
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs text-slate-400">
                    <span>Generic Normal Blend</span>
                    <span className="font-mono-tabular text-slate-200">
                      {meshSettings.genericBlendRadius === 0
                        ? 'Off'
                        : `${(meshSettings.genericBlendRadius * 100).toFixed(1)}cm`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.35}
                    step={0.005}
                    value={meshSettings.genericBlendRadius}
                    onChange={(e) =>
                      updateMeshSettings({ genericBlendRadius: Number(e.target.value) })
                    }
                    className="w-full accent-blue-500"
                  />
                </div>

                <div className="my-1 border-t border-white/8" />

                <div>
                  <div className="mb-1 flex justify-between text-xs text-slate-400">
                    <span>Joint Blend Radius</span>
                    <span className="font-mono-tabular text-slate-200">
                      {meshSettings.jointBlendRadius > 0
                        ? `${(meshSettings.jointBlendRadius * 100).toFixed(0)}cm`
                        : 'Auto'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.35}
                    step={0.005}
                    value={meshSettings.jointBlendRadius}
                    onChange={(e) =>
                      updateMeshSettings({ jointBlendRadius: Number(e.target.value) })
                    }
                    className="w-full accent-blue-500"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs text-slate-400">
                    <span>Joint Blend Strength</span>
                    <span className="font-mono-tabular text-slate-200">
                      {meshSettings.jointBlendStrength.toFixed(1)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    value={meshSettings.jointBlendStrength}
                    onChange={(e) =>
                      updateMeshSettings({ jointBlendStrength: Number(e.target.value) })
                    }
                    className="w-full accent-blue-500"
                  />
                </div>

                <div className="text-[10px] leading-snug text-slate-500">
                  Blend normal di sendi aktif otomatis (jari-jari & kekuatan bisa disetel di atas).
                  Catatan: blend normal efektif di mode <span className="text-slate-300">Smooth</span>;
                  pada mode Low-Poly/Faceted, shading datar sengaja membuat tepian tajam.
                  Semua setting tersimpan di header JSON aset.
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">{selectedAsset.name}</h3>
                  <p className="text-xs text-slate-400">
                    {selectedAsset.parts.length} bagian · Rig {selectedAsset.rigKind}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportAssetJson}
                  title="Ekspor JSON V4"
                  className="rounded-lg border border-white/10 p-2 text-slate-300 hover:bg-white/5 hover:text-white"
                >
                  <Download className="h-4 w-4" />
                </button>
              </div>

              {/* Part selector list */}
              <div className="max-h-44 space-y-1 overflow-y-auto pr-1 studio-scroll">
                {selectedAsset.parts.map((part) => (
                  <button
                    key={part.id}
                    type="button"
                    onClick={() => setSelectedPartId(part.id)}
                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                      (activePart?.id ?? '') === part.id
                        ? 'bg-blue-600/25 text-white'
                        : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className="h-3 w-3 shrink-0 rounded-sm border border-white/20"
                        style={{ backgroundColor: part.color }}
                      />
                      <span className="truncate">{part.label || part.id}</span>
                    </span>
                    <span className="font-mono-tabular text-[11px] text-slate-500">{part.part}</span>
                  </button>
                ))}
              </div>

              {/* Live PBR Material Sliders for Selected Part */}
              {activePart && (
                <div className="space-y-3 border-t border-white/10 pt-3">
                  <div className="text-xs font-semibold text-slate-200">
                    Material: {activePart.label || activePart.id}
                  </div>

                  {/* Move part to another bone group (Part Map reassignment) */}
                  <div>
                    <label className="mb-1 block text-[10px] font-mono uppercase text-slate-500">
                      Pindah ke Grup (Part Map)
                    </label>
                    <select
                      value={activePart.part}
                      onChange={(e) => updateSelectedPart(activePart.id, { part: e.target.value })}
                      className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    >
                      {partGroupOptions.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">Warna Utama</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={activePart.color}
                        onChange={(e) => updateSelectedPart(activePart.id, { color: e.target.value })}
                        className="h-7 w-10 cursor-pointer rounded border border-white/15 bg-transparent"
                      />
                      <span className="font-mono-tabular text-xs text-slate-300">{activePart.color}</span>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-400">
                      <span>Roughness</span>
                      <span className="font-mono-tabular text-slate-200">
                        {(activePart.roughness ?? 0.55).toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={0.98}
                      step={0.02}
                      value={activePart.roughness ?? 0.55}
                      onChange={(e) =>
                        updateSelectedPart(activePart.id, { roughness: Number(e.target.value) })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-400">
                      <span>Metalness</span>
                      <span className="font-mono-tabular text-slate-200">
                        {(activePart.metalness ?? 0.12).toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.98}
                      step={0.02}
                      value={activePart.metalness ?? 0.12}
                      onChange={(e) =>
                        updateSelectedPart(activePart.id, { metalness: Number(e.target.value) })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>

                  <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/8 bg-[#0B0E14] px-3 py-2 text-xs text-slate-300">
                    <span>Emissive Glow (Menyala)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(activePart.emissive)}
                      onChange={(e) =>
                        updateSelectedPart(activePart.id, {
                          emissive: e.target.checked,
                          emissiveIntensity: e.target.checked ? 1.6 : 0,
                        })
                      }
                      className="accent-blue-500"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/8 bg-[#0B0E14] px-3 py-2 text-xs text-slate-300">
                    <span>Kaca Transparan (Glass)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(activePart.glass)}
                      onChange={(e) =>
                        updateSelectedPart(activePart.id, {
                          glass: e.target.checked,
                          opacity: e.target.checked ? 0.6 : 1,
                        })
                      }
                      className="accent-blue-500"
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-2 rounded-lg border border-white/8 bg-[#0B0E14] p-2.5">
                    <div className="text-[10px] font-mono uppercase text-slate-500">
                      Shading Gradient (Top/Bot)
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-400">Top</span>
                      <input
                        type="color"
                        value={activePart.topColor ?? activePart.color}
                        onChange={(e) =>
                          updateSelectedPart(activePart.id, { topColor: e.target.value })
                        }
                        className="h-6 w-10 cursor-pointer rounded border border-white/15 bg-transparent"
                      />
                      <span className="text-[10px] font-mono text-slate-500">
                        {activePart.topColor ?? 'auto'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-400">Bottom</span>
                      <input
                        type="color"
                        value={activePart.botColor ?? activePart.color}
                        onChange={(e) =>
                          updateSelectedPart(activePart.id, { botColor: e.target.value })
                        }
                        className="h-6 w-10 cursor-pointer rounded border border-white/15 bg-transparent"
                      />
                      <span className="text-[10px] font-mono text-slate-500">
                        {activePart.botColor ?? 'auto'}
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-400">
                      <span>Clearcoat</span>
                      <span className="font-mono-tabular text-slate-200">
                        {(activePart.clearcoat ?? 0).toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={activePart.clearcoat ?? 0}
                      onChange={(e) =>
                        updateSelectedPart(activePart.id, { clearcoat: Number(e.target.value) })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-400">
                      <span>Sheen (Fabric/Velvet)</span>
                      <span className="font-mono-tabular text-slate-200">
                        {(activePart.sheen ?? 0).toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={activePart.sheen ?? 0}
                      onChange={(e) =>
                        updateSelectedPart(activePart.id, { sheen: Number(e.target.value) })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-400">
                      <span>Opacity</span>
                      <span className="font-mono-tabular text-slate-200">
                        {(activePart.opacity ?? 1).toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.02}
                      value={activePart.opacity ?? 1}
                      onChange={(e) =>
                        updateSelectedPart(activePart.id, { opacity: Number(e.target.value) })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>

                  {(selectedAsset.surfaceStyle ?? 'faceted') === 'smooth' && (
                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/8 bg-[#0B0E14] px-3 py-2 text-xs text-slate-300">
                      <span>Flat Shading (crisp facet)</span>
                      <input
                        type="checkbox"
                        checked={Boolean(activePart.flatShading)}
                        onChange={(e) =>
                          updateSelectedPart(activePart.id, {
                            flatShading: e.target.checked,
                          })
                        }
                        className="accent-blue-500"
                      />
                    </label>
                  )}
                </div>
              )}
            </div>
          )}

          {sidebarTab === 'library' && (
            <div className="space-y-2.5">
              {assets.map((asset) => {
                const isSel = selectedAsset?.id === asset.id;
                const isHero = activeHeroId === asset.id;
                return (
                  <div
                    key={asset.id}
                    onClick={() => setSelectedId(asset.id)}
                    className={`cursor-pointer rounded-lg border p-3 transition-colors ${
                      isSel
                        ? 'border-blue-500/70 bg-blue-950/25'
                        : 'border-white/8 bg-[#0B0E14] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-white">{asset.name}</div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {asset.category} · {asset.rigKind} · {asset.shadingMode.toUpperCase()}
                          {isHero ? ' · Hero Aktif' : ''}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          title="Duplikasi"
                          onClick={(e) => {
                            e.stopPropagation();
                            const copy: AssetV4Blueprint = {
                              ...JSON.parse(JSON.stringify(asset)),
                              id: `v4_${Date.now().toString(36)}`,
                              name: `${asset.name} Copy`,
                            };
                            onSaveAsset(copy);
                            setSelectedId(copy.id);
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        {assets.length > 1 && (
                          <button
                            type="button"
                            title="Hapus"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteAsset(asset.id);
                            }}
                            className="rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Action Strip for Selected Asset */}
        {selectedAsset && (
          <div className="border-t border-white/10 p-3 space-y-2">
            {selectedAsset.category === 'weapon' && (
              <div className="rounded-lg border border-blue-500/30 bg-[#0B0E14] p-2 space-y-1.5">
                <div className="text-[10px] font-mono uppercase text-blue-300">
                  Link SFX Senjata Aktif
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    value={selectedAsset.linkedSfxId ?? ''}
                    onChange={(e) => {
                      const nextSfx = e.target.value || undefined;
                      onSaveAsset({ ...selectedAsset, linkedSfxId: nextSfx });
                      setStatusNotice(
                        nextSfx
                          ? `Senjata "${selectedAsset.name}" di-link ke SFX "${nextSfx}".`
                          : `Link SFX kustom dilepas dari "${selectedAsset.name}".`,
                      );
                    }}
                    className="flex-1 rounded border border-white/10 bg-[#131822] px-2 py-1 text-[11px] text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Otomatis sesuai tema</option>
                    {sfxOptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  {selectedAsset.linkedSfxId && (
                    <button
                      type="button"
                      onClick={() => soundFX.playSfxById(selectedAsset.linkedSfxId)}
                      className="px-2 py-1 rounded border border-blue-500/40 bg-blue-500/15 text-[11px] text-blue-200 hover:bg-blue-500/30"
                    >
                      Tes SFX
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              {selectedAsset.category === 'character' && (
                <button
                  type="button"
                  onClick={() => {
                    onSetHeroAsset(selectedAsset.id);
                    setStatusNotice(`"${selectedAsset.name}" ditetapkan sebagai Hero Playtest!`);
                    soundFX.playCraft();
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 px-2.5 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-600/30 whitespace-nowrap"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Jadikan Hero
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onPlaceOnMap(selectedAsset);
                  setStatusNotice(`"${selectedAsset.name}" ditambahkan ke Peta Dunia!`);
                  soundFX.playCraft();
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg bg-blue-600/20 border border-blue-500/40 px-2.5 py-2 text-xs font-medium text-blue-200 hover:bg-blue-600/30 whitespace-nowrap ${
                  selectedAsset.category !== 'character' ? 'col-span-2' : ''
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                Pasang ke Peta
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Right 3D Studio Viewport (100% Unobstructed Center + Collapsible Bottom Dock) */}
      <div className="relative flex-1 overflow-hidden">
        {/* Isolated WebGL Mount Container */}
        <div ref={canvasMountRef} className="h-full w-full" />

        {/* Minimal Top-Left Spec Overlay (Clean Unboxed Text, No Backdrop Blur) */}
        {selectedAsset && (
          <div className="pointer-events-none absolute top-4 left-4 rounded-lg border border-white/10 bg-[#0B0E14]/90 px-3.5 py-2">
            <div className="font-display text-sm font-semibold text-white">{selectedAsset.name}</div>
            <div className="mt-0.5 font-mono-tabular text-[11px] text-slate-400">
              {meshStats.parts} parts · {meshStats.triangles.toLocaleString()} tris · {meshStats.height}m ·{' '}
              {selectedAsset.shadingMode.toUpperCase()}
              {(selectedAsset.rigKind === 'biped' || selectedAsset.rigKind === 'mech') &&
                ` · ${(selectedAsset.handedness ?? 'right') === 'left' ? 'Tangan Kiri' : 'Tangan Kanan'}`}
            </div>
          </div>
        )}

        {/* Top-Right Quick External AI Prompt & JSON Editor Actions */}
        <div className="pointer-events-auto absolute top-4 right-4 z-10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleQuickCopyV4Prompt}
            className="flex items-center gap-1.5 rounded-lg border border-amber-500/45 bg-[#0B0E14]/90 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
            title="Salin System Prompt 3D V4 untuk ditempel ke Chat AI lain"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copy System Prompt</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setJsonModalTab('json');
              setJsonModalOpen(true);
              soundFX.playClick();
            }}
            className="flex items-center gap-1.5 rounded-lg border border-blue-500/50 bg-[#0B0E14]/90 px-3 py-1.5 text-xs font-semibold text-blue-200 hover:bg-blue-500/20"
            title="Edit atau Paste JSON 3D V4 dari Chat AI lain"
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>Editor JSON</span>
          </button>
        </div>

        {/* Collapsible Unified Bottom Control Dock */}
        <div className="pointer-events-auto absolute bottom-4 left-1/2 z-10 flex w-[min(860px,94%)] -translate-x-1/2 flex-col items-center">
          <button
            type="button"
            onClick={() => setDockExpanded((v) => !v)}
            className="mb-1.5 flex items-center gap-1.5 rounded-md border border-white/12 bg-[#131822] px-3 py-1 text-[11px] font-medium text-slate-300 hover:text-white"
          >
            {dockExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            {dockExpanded ? 'Sembunyikan Kontrol' : 'Tampilkan Kontrol Animasi & Render'}
          </button>

          {dockExpanded && (
            <div className="w-full rounded-xl border border-white/12 bg-[#131822]/95 px-4 py-3 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Animation States */}
                <div className="flex flex-wrap items-center gap-1">
                  {ALL_V4_ANIM_STATES.slice(0, 8).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setCustomClipId(null);
                        setAnimState(st);
                        setAnimPlaying(true);
                      }}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                        !customClipId && animState === st
                          ? 'bg-blue-600 text-white'
                          : 'bg-[#0B0E14] text-slate-400 hover:text-white'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                  {selectedAsset?.animations?.map((clip) => (
                    <button
                      key={clip.id}
                      type="button"
                      onClick={() => {
                        setCustomClipId(clip.id);
                        setAnimPlaying(true);
                      }}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        customClipId === clip.id
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#0B0E14] text-amber-300 hover:bg-amber-500/20'
                      }`}
                    >
                      {clip.name}
                    </button>
                  ))}
                </div>

                {/* Playback, Shading & Camera Controls */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAnimPlaying((p) => !p)}
                    className="rounded-md border border-white/10 bg-[#0B0E14] p-1.5 text-slate-200 hover:border-blue-500"
                    title={animPlaying ? 'Pause' : 'Play'}
                  >
                    {animPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  </button>

                  <div className="flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0B0E14] px-2 py-1">
                    <span className="font-mono-tabular text-[11px] text-slate-400">{animSpeed.toFixed(1)}x</span>
                    <input
                      type="range"
                      min={0.2}
                      max={2.2}
                      step={0.1}
                      value={animSpeed}
                      onChange={(e) => setAnimSpeed(Number(e.target.value))}
                      className="w-16 accent-blue-500"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setAutoRotate((r) => !r)}
                    className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                      autoRotate
                        ? 'border-blue-500/60 bg-blue-600/20 text-blue-200'
                        : 'border-white/10 bg-[#0B0E14] text-slate-400'
                    }`}
                    title="Auto Turntable"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                  </button>

                  {selectedAsset && (selectedAsset.rigKind === 'biped' || selectedAsset.rigKind === 'mech') && (
                    <button
                      type="button"
                      onClick={() =>
                        toggleAssetHandedness((selectedAsset.handedness ?? 'right') === 'right' ? 'left' : 'right')
                      }
                      title="Ubah tangan dominan untuk posisi senjata & animasi attack"
                      className="rounded-md border border-white/10 bg-[#0B0E14] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-blue-500 whitespace-nowrap"
                    >
                      {(selectedAsset.handedness ?? 'right') === 'left' ? 'Tangan: Kiri' : 'Tangan: Kanan'}
                    </button>
                  )}

                  {selectedAsset && (
                    <button
                      type="button"
                      onClick={() =>
                        toggleAssetSurfaceStyle(
                          (selectedAsset.surfaceStyle ?? 'faceted') === 'faceted' ? 'smooth' : 'faceted',
                        )
                      }
                      title="Ganti gaya permukaan antara Low-Poly Faceted dan Smooth"
                      className="rounded-md border border-white/10 bg-[#0B0E14] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-blue-500 whitespace-nowrap"
                    >
                      {(selectedAsset.surfaceStyle ?? 'faceted') === 'faceted' ? 'Low-Poly' : 'Smooth'}
                    </button>
                  )}

                  {selectedAsset && (
                    <button
                      type="button"
                      onClick={() =>
                        toggleAssetShading(selectedAsset.shadingMode === 'pbr' ? 'gouraud' : 'pbr')
                      }
                      className="rounded-md border border-white/10 bg-[#0B0E14] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-blue-500 whitespace-nowrap"
                    >
                      {selectedAsset.shadingMode === 'pbr' ? 'PBR Matte' : 'Gouraud'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setWireframe((w) => !w)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      wireframe
                        ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                        : 'border-white/10 bg-[#0B0E14] text-slate-400 hover:text-white'
                    }`}
                  >
                    Wire
                  </button>

                  <div className="flex items-center gap-0.5 rounded-md border border-white/10 bg-[#0B0E14] px-1 py-0.5">
                    {(['translate', 'rotate', 'scale'] as GizmoMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setGizmoMode(mode)}
                        title={`Gizmo ${mode}`}
                        className={`rounded px-2 py-1 text-xs font-medium capitalize transition-colors ${
                          gizmoMode === mode
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {mode === 'translate' ? 'Move' : mode === 'rotate' ? 'Rotate' : 'Scale'}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setGizmoEnabled((v) => !v)}
                      title={gizmoEnabled ? 'Sembunyikan gizmo' : 'Tampilkan gizmo'}
                      className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                        gizmoEnabled
                          ? 'text-blue-200 hover:text-white'
                          : 'text-slate-600 hover:text-slate-300'
                      }`}
                    >
                      Gizmo
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDisplayMode((d) => (d === 'parts' ? 'shaded' : 'parts'))}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      displayMode === 'parts'
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-white/10 bg-[#0B0E14] text-slate-400 hover:text-white'
                    }`}
                    title="Part Map: warnai setiap grup tulang — klik bagian untuk pindah ke grup lain di panel Materials"
                  >
                    Part Map
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (compiledRef.current) compiledRef.current.root.rotation.y = 0;
                    }}
                    title="Reset Rotation"
                    className="rounded-md border border-white/10 bg-[#0B0E14] p-1.5 text-slate-400 hover:text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <ExternalAiJsonModal<AssetV4Blueprint>
        open={jsonModalOpen}
        initialTab={jsonModalTab}
        highlightItemIndex={activePartIndex}
        title="System Prompt & Editor JSON — Aset 3D V4"
        subtitle="Salin System Prompt ke Chat AI lain (ChatGPT, Claude, Gemini, DeepSeek), lalu paste hasil JSON 3D V4 atau edit langsung di sini."
        systemPrompt={V4_MESH_SYSTEM_PROMPT}
        promptContextHint={v4PromptContextHint}
        initialData={selectedAsset}
        validate={validateExternalV4Json}
        applyLabel={selectedAsset ? 'Terapkan ke Model Aktif' : 'Simpan Aset 3D'}
        onApply={(bp) => {
          const nextBp: AssetV4Blueprint = {
            ...bp,
            id: selectedAsset ? selectedAsset.id : bp.id || `v4_${Date.now().toString(36)}`,
            genreTag: genreContext,
            createdAt: Date.now(),
          };
          onSaveAsset(nextBp);
          setSelectedId(nextBp.id);
          setStatusNotice(`Model "${nextBp.name}" diperbarui dari Editor JSON (${nextBp.parts.length} bagian).`);
        }}
        applyAsNewLabel="Simpan sebagai Aset Baru"
        onApplyAsNew={(bp) => {
          const slug = (bp.id || 'v4_import').replace(/[^a-z0-9_]+/gi, '_').toLowerCase();
          const uniqueId = assets.some((a) => a.id === slug)
            ? `${slug}_${Date.now().toString(36).slice(-4)}`
            : slug;
          const nextBp: AssetV4Blueprint = {
            ...bp,
            id: uniqueId,
            genreTag: genreContext,
            createdAt: Date.now(),
          };
          onSaveAsset(nextBp);
          setSelectedId(nextBp.id);
          setStatusNotice(`Aset 3D baru "${nextBp.name}" ditambahkan dari JSON (${nextBp.parts.length} bagian).`);
        }}
        onClose={() => setJsonModalOpen(false)}
      />
    </div>
  );
};
