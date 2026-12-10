import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  BookmarkPlus,
  DoorOpen,
  Eraser,
  Hammer,
  LayoutTemplate,
  MousePointer2,
  Paintbrush,
  RotateCw,
  Save,
  ShoppingBag,
  Sofa,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { ColonyFacilityDef } from '../engine/colonyFacilities';
import {
  INTERIOR_FURNITURE_META,
  INTERIOR_LIGHTING_META,
  INTERIOR_TILE_META,
  InteriorBlueprint,
  InteriorFurnitureItem,
  InteriorFurnitureKind,
  InteriorLightingPreset,
  InteriorTileKind,
  autoWrapRoomWalls,
  buildInteriorItemVisual,
  cloneInteriorBlueprint,
  doesInteriorItemBlockWalk,
  getAllInteriorTemplates,
  getInteriorItemDialog,
  getInteriorItemLabel,
  getInteriorItemShortBadge,
  saveCustomInteriorTemplate,
} from '../engine/interiorSystem';
import { createGouraudMaterial, paintGeometryGouraud } from '../engine/gouraudPolyEngine';
import {
  MicroVoxelRig,
  OBJECT_DATABASE,
  ObjectCategory,
  createMicroVoxelRig,
} from '../engine/voxelObjectCatalog';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';

interface BuildingInteriorViewProps {
  language: Language;
  buildingKey: string;
  buildingModelId: string;
  playerObjectId?: string;
  initialBlueprint: InteriorBlueprint;
  facility?: ColonyFacilityDef | null;
  onOpenFacility?: (facility: ColonyFacilityDef) => void;
  onSaveInterior: (buildingKey: string, bp: InteriorBlueprint) => void;
  onExit: () => void;
}

type BuilderTool = 'select' | 'tile' | 'furniture' | 'db_object' | 'erase';
type DbSubCat = 'character' | 'fauna' | 'flora' | 'rock' | 'item';

const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();

const FURNITURE_KEYS = (Object.keys(INTERIOR_FURNITURE_META) as InteriorFurnitureKind[]).filter(
  (k) => k !== 'db_object'
);

const DB_SUBCATS: { id: DbSubCat; labelId: string; labelEn: string }[] = [
  { id: 'character', labelId: 'NPC', labelEn: 'NPCs' },
  { id: 'fauna', labelId: 'Hewan', labelEn: 'Pets' },
  { id: 'flora', labelId: 'Flora', labelEn: 'Flora' },
  { id: 'rock', labelId: 'Batu', labelEn: 'Rocks' },
  { id: 'item', labelId: 'Item/Wpn', labelEn: 'Items' },
];

export const BuildingInteriorView: React.FC<BuildingInteriorViewProps> = ({
  language,
  buildingKey,
  buildingModelId,
  playerObjectId,
  initialBlueprint,
  facility,
  onOpenFacility,
  onSaveInterior,
  onExit,
}) => {
  const [bp, setBp] = useState<InteriorBlueprint>(() => cloneInteriorBlueprint(initialBlueprint));
  const [buildMode, setBuildMode] = useState<boolean>(false);
  const [tool, setTool] = useState<BuilderTool>('select');
  const [selectedTile, setSelectedTile] = useState<InteriorTileKind>('wood_deck');
  const [selectedFurniture, setSelectedFurniture] = useState<InteriorFurnitureKind>('bar_counter');
  const [dbSubCat, setDbSubCat] = useState<DbSubCat>('character');
  const [selectedDbObjectId, setSelectedDbObjectId] = useState<string>('');
  const [furnRotSteps, setFurnRotSteps] = useState<number>(0);
  const [selectedItemUid, setSelectedItemUid] = useState<string | null>(null);
  const [templates, setTemplates] = useState<InteriorBlueprint[]>(() => getAllInteriorTemplates());
  const [dialogMsg, setDialogMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvas2DRef = useRef<HTMLCanvasElement | null>(null);
  const canvas2DWrapRef = useRef<HTMLDivElement | null>(null);

  const bpRef = useRef(bp);
  const buildModeRef = useRef(buildMode);
  const toolRef = useRef(tool);
  const selectedTileRef = useRef(selectedTile);
  const selectedFurnRef = useRef(selectedFurniture);
  const selectedDbObjRef = useRef(selectedDbObjectId);
  const furnRotRef = useRef(furnRotSteps);
  const selectedUidRef = useRef(selectedItemUid);
  const rebuildRoomRef = useRef<(() => void) | null>(null);
  const onExitRef = useRef(onExit);
  const langRef = useRef(language);

  // 2D canvas camera state
  const view2DRef = useRef({ panX: 0, panY: 0, cellPx: 38 });
  const hover2DRef = useRef<{ gx: number; gz: number } | null>(null);
  const dragItemUidRef = useRef<string | null>(null);
  const isPainting2DRef = useRef(false);
  const isPanning2DRef = useRef(false);
  const panStart2DRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const redraw2DRef = useRef<(() => void) | null>(null);

  bpRef.current = bp;
  buildModeRef.current = buildMode;
  toolRef.current = tool;
  selectedTileRef.current = selectedTile;
  selectedFurnRef.current = selectedFurniture;
  selectedDbObjRef.current = selectedDbObjectId;
  furnRotRef.current = furnRotSteps;
  selectedUidRef.current = selectedItemUid;
  onExitRef.current = onExit;
  langRef.current = language;

  const dbAssetsForTab = useMemo(() => {
    const allowedCats: ObjectCategory[] =
      dbSubCat === 'item' ? ['item', 'weapon'] : [dbSubCat];
    return OBJECT_DATABASE.filter((o) => allowedCats.includes(o.category));
  }, [dbSubCat]);

  useEffect(() => {
    if (dbAssetsForTab.length > 0 && !dbAssetsForTab.some((o) => o.id === selectedDbObjectId)) {
      setSelectedDbObjectId(dbAssetsForTab[0].id);
    }
  }, [dbAssetsForTab, selectedDbObjectId]);

  const selectedItem = useMemo(
    () => bp.furniture.find((f) => f.uid === selectedItemUid) ?? null,
    [bp.furniture, selectedItemUid]
  );

  useEffect(() => {
    rebuildRoomRef.current?.();
    redraw2DRef.current?.();
  }, [bp, selectedItemUid]);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 2400);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  // =========================================================================
  // 1. LIVE 3D ISOMETRIC INTERIOR VIEWPORT (Full-Screen Explore & Live Preview in Build Mode)
  // =========================================================================
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight), false);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    let frustum = 13.0;
    let cameraYaw = Math.PI / 4;
    let targetYaw = Math.PI / 4;

    const initAspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
    const camera = new THREE.OrthographicCamera(
      (-frustum * initAspect) / 2,
      (frustum * initAspect) / 2,
      frustum / 2,
      -frustum / 2,
      0.1,
      100
    );

    const hemi = new THREE.HemisphereLight(0xffd2a6, 0x1e2430, 1.05);
    const key = new THREE.DirectionalLight(0xffb46b, 1.45);
    key.position.set(11, 16, 11);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -12;
    key.shadow.camera.right = 12;
    key.shadow.camera.top = 12;
    key.shadow.camera.bottom = -12;
    key.shadow.bias = -0.0005;
    const fill = new THREE.PointLight(0x38bdf8, 0.72, 18);
    fill.position.set(0, 3.6, 0);
    scene.add(hemi, key, fill);

    const roomRoot = new THREE.Group();
    scene.add(roomRoot);
    let roomDisposables: { dispose: () => void }[] = [];
    let animatedItemRigs: { rig: MicroVoxelRig; anim: 'idle' | 'hop' | 'slither' | 'pulse' }[] = [];

    // Glowing amber selection ring in 3D preview when selecting an item in Build Mode
    const selRingGeo = new THREE.RingGeometry(0.42, 0.56, 24);
    selRingGeo.rotateX(-Math.PI / 2);
    const selRingMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const selRing = new THREE.Mesh(selRingGeo, selRingMat);
    selRing.visible = false;
    scene.add(selRing);

    const pickGeo = new THREE.PlaneGeometry(32, 32);
    pickGeo.rotateX(-Math.PI / 2);
    const pickMat = new THREE.MeshBasicMaterial({ visible: false });
    const pickMesh = new THREE.Mesh(pickGeo, pickMat);
    scene.add(pickMesh);

    const rebuildRoom = () => {
      while (roomRoot.children.length > 0) {
        roomRoot.remove(roomRoot.children[0]);
      }
      roomDisposables.forEach((d) => d.dispose());
      roomDisposables = [];
      animatedItemRigs = [];

      const cur = bpRef.current;
      const lightMeta = INTERIOR_LIGHTING_META[cur.lightingPreset] ?? INTERIOR_LIGHTING_META.warm_bar;
      scene.background = new THREE.Color(lightMeta.bgHex);
      hemi.color.setHex(lightMeta.hemiSky);
      key.color.setHex(lightMeta.keyHex);
      key.intensity = lightMeta.keyIntensity;
      fill.color.setHex(lightMeta.fillHex ?? 0x38bdf8);

      const floorGeo = paintGeometryGouraud(
        new THREE.BoxGeometry(0.99, 0.24, 0.99),
        0xffffff,
        0xe5ebf2,
        0x8a95a6
      );
      const wallGeo = paintGeometryGouraud(
        new THREE.BoxGeometry(0.99, 1.85, 0.99),
        0xffffff,
        0xd6dee8,
        0x667385
      );
      const lowWallGeo = paintGeometryGouraud(
        new THREE.BoxGeometry(0.99, 0.42, 0.99),
        0xffffff,
        0xd6dee8,
        0x7a8699
      );
      roomDisposables.push(floorGeo, wallGeo, lowWallGeo);

      const tileMatCache = new Map<InteriorTileKind, THREE.MeshLambertMaterial>();
      (Object.keys(INTERIOR_TILE_META) as InteriorTileKind[]).forEach((k) => {
        const m = createGouraudMaterial({
          transparent: k === 'glass_floor',
          opacity: k === 'glass_floor' ? 0.82 : 1,
          emissive:
            k === 'door_exit'
              ? 0x10b981
              : k === 'glass_floor'
              ? 0x0ea5e9
              : 0x000000,
          emissiveIntensity: k === 'door_exit' ? 0.65 : k === 'glass_floor' ? 0.24 : 0,
        });
        m.color.setHex(
          k === 'wall' && lightMeta.wallHex != null ? lightMeta.wallHex : INTERIOR_TILE_META[k].colorHex,
        );
        tileMatCache.set(k, m);
        roomDisposables.push(m);
      });

      const baseWallFloorKind: InteriorTileKind = lightMeta.baseFloorKind ?? 'metal_floor';
      const halfW = cur.width / 2 - 0.5;
      const halfH = cur.height / 2 - 0.5;
      const tileAt = (gx: number, gz: number): InteriorTileKind => {
        if (gx < 0 || gx >= cur.width || gz < 0 || gz >= cur.height) return 'void';
        return cur.tiles[gz * cur.width + gx] ?? 'void';
      };

      for (let z = 0; z < cur.height; z++) {
        for (let x = 0; x < cur.width; x++) {
          const tk = tileAt(x, z);
          if (tk === 'void') continue; // Non-rectangular cutout space!

          const wx = x - halfW;
          const wz = z - halfH;

          const floor = new THREE.Mesh(
            floorGeo,
            tileMatCache.get(tk === 'wall' ? baseWallFloorKind : tk)!
          );
          floor.position.set(wx, -0.12, wz);
          floor.receiveShadow = true;
          roomRoot.add(floor);

          if (tk === 'wall') {
            // Cut away front-south or right-east perimeter walls (touching void/edge) so L-shapes stay readable!
            const southVoid = tileAt(x, z + 1) === 'void';
            const eastVoid = tileAt(x + 1, z) === 'void';
            const isFrontCutaway = southVoid || eastVoid;
            const wMesh = new THREE.Mesh(
              isFrontCutaway ? lowWallGeo : wallGeo,
              tileMatCache.get('wall')!
            );
            wMesh.position.set(wx, isFrontCutaway ? 0.21 : 0.92, wz);
            wMesh.castShadow = !isFrontCutaway;
            wMesh.receiveShadow = true;
            roomRoot.add(wMesh);
          }
        }
      }

      // Render micro-voxel furniture, NPCs, flora, rocks & small animals
      for (const item of cur.furniture) {
        const fg = buildInteriorItemVisual(item, roomDisposables, animatedItemRigs);
        fg.position.set(item.x - halfW, 0, item.z - halfH);
        fg.rotation.y = item.rotY;
        roomRoot.add(fg);
      }

      // Highlight currently selected item in 3D preview
      const sel = cur.furniture.find((f) => f.uid === selectedUidRef.current);
      if (sel && buildModeRef.current) {
        selRing.position.set(sel.x - halfW, 0.04, sel.z - halfH);
        selRing.visible = true;
      } else {
        selRing.visible = false;
      }
    };

    rebuildRoomRef.current = rebuildRoom;
    rebuildRoom();

    // Find a valid walkable spawn spot just in front of the green exit door
    const findSpawnPos = () => {
      const cur = bpRef.current;
      const halfW = cur.width / 2 - 0.5;
      const halfH = cur.height / 2 - 0.5;
      for (let z = cur.height - 1; z >= 0; z--) {
        for (let x = 0; x < cur.width; x++) {
          if (cur.tiles[z * cur.width + x] === 'door_exit') {
            const sz = Math.max(1, z - 1);
            return { x: x - halfW, z: sz - halfH };
          }
        }
      }
      return { x: 0, z: 0 };
    };

    const playerRig = createMicroVoxelRig(playerObjectId || '__explorer_proxy');
    // Normalize V4 hero height nicely to interior room tile scale
    const heroBox = new THREE.Box3().setFromObject(playerRig.group);
    const heroH = heroBox.max.y - heroBox.min.y;
    if (heroH > 1.45) {
      playerRig.group.scale.setScalar(1.32 / heroH);
    }
    const sp = findSpawnPos();
    let playerX = sp.x;
    let playerZ = sp.z;
    let playerYaw = Math.PI;
    let playerWalkTime = 0;
    let lastInteriorStepIdx = 0;
    const interiorStridePerCycle = 1.15;
    const interiorCycleDuration = (Math.PI * 2) / 8.4;
    let keyboardSprinting = false;
    let clickSprinting = false;
    let smoothedLeanX = 0;
    const lastDirTapTime: Record<string, number> = {};
    let lastClickTime = 0;
    let lastClickCell: { gx: number; gz: number } | null = null;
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
    playerRig.group.position.set(playerX, 0, playerZ);
    scene.add(playerRig.group);

    const keys: Record<string, boolean> = {};
    let clickTarget: { x: number; z: number } | null = null;

    const isTileBlocked = (gx: number, gz: number): boolean => {
      const cur = bpRef.current;
      if (gx < 0 || gx >= cur.width || gz < 0 || gz >= cur.height) return true;
      const tk = cur.tiles[gz * cur.width + gx];
      if (!INTERIOR_TILE_META[tk]?.walkable) return true;
      const furn = cur.furniture.find((f) => f.x === gx && f.z === gz);
      if (furn && doesInteriorItemBlockWalk(furn)) return true;
      return false;
    };

    const raycastCell = (
      clientX: number,
      clientY: number
    ): { gx: number; gz: number; wx: number; wz: number } | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObject(pickMesh, false);
      if (hits.length === 0) return null;
      const cur = bpRef.current;
      const halfW = cur.width / 2 - 0.5;
      const halfH = cur.height / 2 - 0.5;
      const gx = Math.round(hits[0].point.x + halfW);
      const gz = Math.round(hits[0].point.z + halfH);
      if (gx < 0 || gx >= cur.width || gz < 0 || gz >= cur.height) return null;
      return { gx, gz, wx: gx - halfW, wz: gz - halfH };
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const cell = raycastCell(e.clientX, e.clientY);
      if (!cell) return;

      if (buildModeRef.current) {
        // Clicking an object in the 3D preview selects it in the 2D builder too!
        const hitItem = bpRef.current.furniture.find((f) => f.x === cell.gx && f.z === cell.gz);
        if (hitItem) {
          soundFX.playClick();
          setSelectedItemUid(hitItem.uid);
          setTool('select');
        }
        return;
      }

      // Exploration Mode: check if clicking an NPC / interactive pet
      const clickedItem = bpRef.current.furniture.find((f) => f.x === cell.gx && f.z === cell.gz);
      if (clickedItem) {
        const dlg = getInteriorItemDialog(clickedItem, langRef.current);
        if (dlg) {
          soundFX.playClick();
          setDialogMsg(dlg);
          return;
        }
      }

      if (!isTileBlocked(cell.gx, cell.gz)) {
        const now = performance.now();
        const isDoubleClick =
          lastClickCell !== null &&
          now - lastClickTime <= 360 &&
          Math.hypot(cell.gx - lastClickCell.gx, cell.gz - lastClickCell.gz) <= 1.5;
        lastClickTime = now;
        lastClickCell = { gx: cell.gx, gz: cell.gz };
        clickSprinting = isDoubleClick;
        clickTarget = { x: cell.wx, z: cell.wz };
      }
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      frustum = THREE.MathUtils.clamp(frustum + e.deltaY * 0.012, 6.5, 22);
      const asp = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
      camera.left = (-frustum * asp) / 2;
      camera.right = (frustum * asp) / 2;
      camera.top = frustum / 2;
      camera.bottom = -frustum / 2;
      camera.updateProjectionMatrix();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (MOVE_KEYS.has(e.code) && !e.repeat) {
        const now = performance.now();
        if (now - (lastDirTapTime[e.code] ?? 0) <= 320) {
          keyboardSprinting = true;
        }
        lastDirTapTime[e.code] = now;
      }
      keys[e.code] = true;
      if (e.code === 'KeyQ') {
        targetYaw -= Math.PI / 4;
      } else if (e.code === 'KeyE') {
        targetYaw += Math.PI / 4;
      } else if (e.code === 'KeyB') {
        e.preventDefault();
        e.stopPropagation();
        soundFX.playClick();
        setBuildMode((p) => !p);
      } else if (e.code === 'KeyR' && buildModeRef.current) {
        e.preventDefault();
        soundFX.playClick();
        if (selectedUidRef.current) {
          setBp((prev) => ({
            ...prev,
            furniture: prev.furniture.map((f) =>
              f.uid === selectedUidRef.current
                ? { ...f, rotY: (f.rotY + Math.PI / 2) % (Math.PI * 2) }
                : f
            ),
          }));
        } else {
          setFurnRotSteps((r) => (r + 1) % 4);
        }
      } else if ((e.code === 'Delete' || e.code === 'Backspace') && buildModeRef.current && selectedUidRef.current) {
        e.preventDefault();
        soundFX.playClick();
        const delId = selectedUidRef.current;
        setBp((prev) => ({
          ...prev,
          furniture: prev.furniture.filter((f) => f.uid !== delId),
        }));
        setSelectedItemUid(null);
      } else if (e.code === 'Escape') {
        e.preventDefault();
        if (buildModeRef.current) setBuildMode(false);
        else onExitRef.current();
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

    const onResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const asp = w / h;
      camera.left = (-frustum * asp) / 2;
      camera.right = (frustum * asp) / 2;
      camera.top = frustum / 2;
      camera.bottom = -frustum / 2;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    const resizeObserver = new ResizeObserver(() => onResize());
    resizeObserver.observe(container);

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', onResize);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const clock = new THREE.Clock();
    let raf = 0;
    let disposed = false;

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.1, clock.getDelta());
      const elapsed = clock.elapsedTime;
      cameraYaw = THREE.MathUtils.damp(cameraYaw, targetYaw, 8, dt);

      let moving = false;
      if (!buildModeRef.current) {
        let inFwd = 0;
        let inRgt = 0;
        if (keys['KeyW'] || keys['ArrowUp']) inFwd += 1;
        if (keys['KeyS'] || keys['ArrowDown']) inFwd -= 1;
        if (keys['KeyD'] || keys['ArrowRight']) inRgt += 1;
        if (keys['KeyA'] || keys['ArrowLeft']) inRgt -= 1;

        let mx = 0;
        let mz = 0;
        let isRunning = false;
        if (inFwd !== 0 || inRgt !== 0) {
          clickTarget = null;
          clickSprinting = false;
          isRunning = keyboardSprinting;
          mx = -Math.sin(cameraYaw) * inFwd + Math.cos(cameraYaw) * inRgt;
          mz = -Math.cos(cameraYaw) * inFwd - Math.sin(cameraYaw) * inRgt;
        } else if (clickTarget) {
          const dx = clickTarget.x - playerX;
          const dz = clickTarget.z - playerZ;
          const d = Math.hypot(dx, dz);
          if (d < 0.12) {
            clickTarget = null;
            clickSprinting = false;
          } else {
            isRunning = clickSprinting;
            mx = dx / d;
            mz = dz / d;
          }
        }

        const len = Math.hypot(mx, mz);
        if (len > 0.01) {
          mx /= len;
          mz /= len;
          const prevPX = playerX;
          const prevPZ = playerZ;
          const speed = (isRunning ? 4.5 : 2.8) * dt;
          const cur = bpRef.current;
          const halfW = cur.width / 2 - 0.5;
          const halfH = cur.height / 2 - 0.5;
          const candX = playerX + mx * speed;
          const candZ = playerZ + mz * speed;

          if (!isTileBlocked(Math.round(candX + halfW), Math.round(playerZ + halfH))) {
            playerX = candX;
          }
          if (!isTileBlocked(Math.round(playerX + halfW), Math.round(candZ + halfH))) {
            playerZ = candZ;
          }
          const movedDist = Math.hypot(playerX - prevPX, playerZ - prevPZ);
          if (movedDist > 0.0005) {
            moving = true;
            const stride = isRunning ? interiorStridePerCycle * 1.18 : interiorStridePerCycle;
            playerWalkTime += (movedDist / stride) * interiorCycleDuration;
            const stepIdx = Math.floor((playerWalkTime * 8.4) / Math.PI);
            if (stepIdx > lastInteriorStepIdx) {
              lastInteriorStepIdx = stepIdx;
              soundFX.playFootstep('metal', stepIdx);
            }
          }
          playerYaw = Math.atan2(mx, mz);

          const standingGx = Math.round(playerX + halfW);
          const standingGz = Math.round(playerZ + halfH);
          if (cur.tiles[standingGz * cur.width + standingGx] === 'door_exit') {
            soundFX.playStep();
            onExitRef.current();
            return;
          }
        }
        smoothedLeanX = THREE.MathUtils.damp(smoothedLeanX, moving && isRunning ? 0.14 : 0, 12, dt);
      }

      playerRig.group.visible = !buildModeRef.current;
      playerRig.group.position.set(playerX, 0, playerZ);
      playerRig.group.rotation.y = playerYaw;
      playerRig.group.rotation.x = smoothedLeanX;
      playerRig.animate(moving ? 'walk' : 'idle', moving ? playerWalkTime : elapsed);

      // Animate placed NPCs, pets/fauna, glowing flora & crystals inside the room!
      for (const entry of animatedItemRigs) {
        entry.rig.animate(entry.anim, elapsed);
      }

      if (selRing.visible) {
        selRing.scale.setScalar(1 + Math.sin(elapsed * 5.5) * 0.08);
      }

      const camDist = 20;
      camera.position.set(Math.sin(cameraYaw) * camDist, 14.5, Math.cos(cameraYaw) * camDist);
      camera.lookAt(0, 0.35, 0);

      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener('wheel', onWheel);
      roomDisposables.forEach((d) => d.dispose());
      selRingGeo.dispose();
      selRingMat.dispose();
      pickGeo.dispose();
      pickMat.dispose();
      playerRig.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Refresh 3D selection ring whenever buildMode toggles
  useEffect(() => {
    rebuildRoomRef.current?.();
  }, [buildMode]);

  // =========================================================================
  // 2. INTERACTIVE 2D ROOM MAP BUILDER CANVAS (Like WorldMapEditor2D)
  // =========================================================================
  useEffect(() => {
    if (!buildMode) return;
    const canvas = canvas2DRef.current;
    const wrap = canvas2DWrapRef.current;
    if (!canvas || !wrap) return;

    const getOrigin = () => {
      const cur = bpRef.current;
      const { panX, panY, cellPx } = view2DRef.current;
      const cw = canvas.width;
      const ch = canvas.height;
      const ox = (cw - cur.width * cellPx) / 2 + panX;
      const oy = (ch - cur.height * cellPx) / 2 + panY;
      return { ox, oy, cellPx };
    };

    const draw2D = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const cur = bpRef.current;
      const cw = canvas.width;
      const ch = canvas.height;

      ctx.fillStyle = '#090c10';
      ctx.fillRect(0, 0, cw, ch);

      const { ox, oy, cellPx } = getOrigin();

      // Subtle blueprint grid background
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= cur.width; x++) {
        const px = ox + x * cellPx;
        ctx.beginPath();
        ctx.moveTo(px, oy);
        ctx.lineTo(px, oy + cur.height * cellPx);
        ctx.stroke();
      }
      for (let z = 0; z <= cur.height; z++) {
        const py = oy + z * cellPx;
        ctx.beginPath();
        ctx.moveTo(ox, py);
        ctx.lineTo(ox + cur.width * cellPx, py);
        ctx.stroke();
      }

      // Tiles
      for (let z = 0; z < cur.height; z++) {
        for (let x = 0; x < cur.width; x++) {
          const tk = cur.tiles[z * cur.width + x] ?? 'void';
          const px = ox + x * cellPx;
          const py = oy + z * cellPx;
          const meta = INTERIOR_TILE_META[tk];

          if (tk === 'void') {
            ctx.fillStyle = '#0d1118';
            ctx.fillRect(px + 1, py + 1, cellPx - 2, cellPx - 2);
            // Tiny crosshatch dot
            ctx.fillStyle = '#1f2937';
            ctx.fillRect(px + cellPx / 2 - 1, py + cellPx / 2 - 1, 2, 2);
            continue;
          }

          ctx.fillStyle = meta.mapColor;
          ctx.fillRect(px + 1, py + 1, cellPx - 2, cellPx - 2);

          if (tk === 'wall') {
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(px + 2, py + 2, cellPx - 4, cellPx - 4);
            ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
            ctx.fillRect(px + 5, py + 5, cellPx - 10, cellPx - 10);
          } else if (tk === 'door_exit') {
            ctx.strokeStyle = '#6ee7b7';
            ctx.lineWidth = 2;
            ctx.strokeRect(px + 2, py + 2, cellPx - 4, cellPx - 4);
            ctx.fillStyle = '#022c22';
            ctx.font = `bold ${Math.max(9, Math.floor(cellPx * 0.25))}px monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('EXIT', px + cellPx / 2, py + cellPx / 2);
          }
        }
      }

      // Placed Objects (Furniture, NPCs, Flora, Rocks, Small Animals)
      for (const item of cur.furniture) {
        const px = ox + item.x * cellPx;
        const py = oy + item.z * cellPx;
        const cx = px + cellPx / 2;
        const cy = py + cellPx / 2;
        const isSel = item.uid === selectedUidRef.current;
        const badge = getInteriorItemShortBadge(item);

        // Object chip
        const r = cellPx * 0.38;
        ctx.fillStyle = badge.color;
        ctx.beginPath();
        ctx.roundRect(cx - r, cy - r, r * 2, r * 2, 5);
        ctx.fill();

        ctx.strokeStyle = isSel ? '#fef08a' : '#0b0d10';
        ctx.lineWidth = isSel ? 3 : 1.5;
        ctx.stroke();

        // Facing arrow (rotY: 0 -> +Z down, PI/2 -> +X right, PI -> -Z up, 1.5*PI -> -X left)
        const ax = cx + Math.sin(item.rotY) * (r + 3);
        const ay = cy + Math.cos(item.rotY) * (r + 3);
        ctx.fillStyle = isSel ? '#fef08a' : '#f8fafc';
        ctx.beginPath();
        ctx.arc(ax, ay, 3.2, 0, Math.PI * 2);
        ctx.fill();

        // Tag label inside chip
        ctx.fillStyle = '#090c10';
        ctx.font = `bold ${Math.max(8, Math.floor(cellPx * 0.24))}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badge.tag, cx, cy);

        // Custom / object short name under selected item
        if (isSel || cellPx >= 42) {
          const lbl = getInteriorItemLabel(item, langRef.current).slice(0, 14);
          ctx.fillStyle = isSel ? '#fde047' : 'rgba(241, 245, 249, 0.85)';
          ctx.font = `${isSel ? 'bold ' : ''}${Math.max(8, Math.floor(cellPx * 0.21))}px monospace`;
          ctx.fillText(lbl, cx, py + cellPx - 4);
        }
      }

      // Hover cell outline
      const hov = hover2DRef.current;
      if (hov && hov.gx >= 0 && hov.gx < cur.width && hov.gz >= 0 && hov.gz < cur.height) {
        const px = ox + hov.gx * cellPx;
        const py = oy + hov.gz * cellPx;
        ctx.strokeStyle = toolRef.current === 'erase' ? '#ef4444' : '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(px + 1, py + 1, cellPx - 2, cellPx - 2);
      }

      // Axis / Size footer watermark
      ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
      ctx.font = '11px monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        `GRID ${cur.width}×${cur.height} · ${
          langRef.current === 'id'
            ? 'Klik Kiri: Aksi/Geser · Klik Kanan Drag: Pan · Scroll: Zoom · [R] Putar · [Del] Hapus'
            : 'Left-Click: Edit/Drag · Right-Drag: Pan · Wheel: Zoom · [R] Rotate · [Del] Delete'
        }`,
        12,
        10
      );
    };

    redraw2DRef.current = draw2D;

    const sync2DSize = () => {
      canvas.width = Math.max(1, wrap.clientWidth);
      canvas.height = Math.max(1, wrap.clientHeight);
      // Fit cellPx cleanly on first open
      const cur = bpRef.current;
      const fitCell = Math.floor(
        Math.min((canvas.width - 56) / cur.width, (canvas.height - 68) / cur.height)
      );
      view2DRef.current.cellPx = Math.max(24, Math.min(54, fitCell));
      draw2D();
    };

    const ro = new ResizeObserver(() => sync2DSize());
    ro.observe(wrap);
    sync2DSize();

    const screenToCell = (clientX: number, clientY: number): { gx: number; gz: number } | null => {
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const { ox, oy, cellPx } = getOrigin();
      const gx = Math.floor((sx - ox) / cellPx);
      const gz = Math.floor((sy - oy) / cellPx);
      const cur = bpRef.current;
      if (gx < 0 || gx >= cur.width || gz < 0 || gz >= cur.height) return null;
      return { gx, gz };
    };

    const apply2DToolAt = (gx: number, gz: number) => {
      const activeTool = toolRef.current;
      if (activeTool === 'tile') {
        const nextTile = selectedTileRef.current;
        setBp((prev) => {
          const idx = gz * prev.width + gx;
          if (prev.tiles[idx] === nextTile) return prev;
          const nextTiles = [...prev.tiles];
          nextTiles[idx] = nextTile;
          // Remove furniture if painting void or wall on top of it
          const nextFurn =
            nextTile === 'void' || nextTile === 'wall'
              ? prev.furniture.filter((f) => !(f.x === gx && f.z === gz))
              : prev.furniture;
          return { ...prev, tiles: nextTiles, furniture: nextFurn };
        });
      } else if (activeTool === 'erase') {
        setBp((prev) => {
          const hadFurn = prev.furniture.some((f) => f.x === gx && f.z === gz);
          if (hadFurn) {
            return {
              ...prev,
              furniture: prev.furniture.filter((f) => !(f.x === gx && f.z === gz)),
            };
          }
          const idx = gz * prev.width + gx;
          if (prev.tiles[idx] === 'wall') {
            const nextTiles = [...prev.tiles];
            nextTiles[idx] = 'metal_floor';
            return { ...prev, tiles: nextTiles };
          }
          return prev;
        });
      } else if (activeTool === 'furniture' || activeTool === 'db_object') {
        const rotY = (furnRotRef.current % 4) * (Math.PI / 2);
        const uid = `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        const newItem: InteriorFurnitureItem =
          activeTool === 'db_object'
            ? {
                uid,
                kind: 'db_object',
                objectId: selectedDbObjRef.current,
                x: gx,
                z: gz,
                rotY,
                scale: 1,
              }
            : {
                uid,
                kind: selectedFurnRef.current,
                x: gx,
                z: gz,
                rotY,
                scale: 1,
              };

        setBp((prev) => {
          const idx = gz * prev.width + gx;
          const nextTiles = [...prev.tiles];
          // Auto-lay floor if user places an object onto void/wall
          if (nextTiles[idx] === 'void' || nextTiles[idx] === 'wall') {
            nextTiles[idx] = 'metal_floor';
          }
          const filtered = prev.furniture.filter((f) => !(f.x === gx && f.z === gz));
          return { ...prev, tiles: nextTiles, furniture: [...filtered, newItem] };
        });
        setSelectedItemUid(uid);
      }
    };

    const onDown2D = (e: PointerEvent) => {
      if (e.button === 2 || e.button === 1) {
        isPanning2DRef.current = true;
        panStart2DRef.current = {
          x: e.clientX,
          y: e.clientY,
          panX: view2DRef.current.panX,
          panY: view2DRef.current.panY,
        };
        return;
      }
      if (e.button !== 0) return;

      const cell = screenToCell(e.clientX, e.clientY);
      if (!cell) return;

      if (toolRef.current === 'select') {
        const hit = bpRef.current.furniture.find((f) => f.x === cell.gx && f.z === cell.gz);
        if (hit) {
          soundFX.playClick();
          setSelectedItemUid(hit.uid);
          dragItemUidRef.current = hit.uid;
        } else {
          setSelectedItemUid(null);
        }
        draw2D();
        return;
      }

      soundFX.playClick();
      isPainting2DRef.current = true;
      apply2DToolAt(cell.gx, cell.gz);
    };

    const onMove2D = (e: PointerEvent) => {
      if (isPanning2DRef.current) {
        view2DRef.current.panX = panStart2DRef.current.panX + (e.clientX - panStart2DRef.current.x);
        view2DRef.current.panY = panStart2DRef.current.panY + (e.clientY - panStart2DRef.current.y);
        draw2D();
        return;
      }

      const cell = screenToCell(e.clientX, e.clientY);
      hover2DRef.current = cell;

      if (dragItemUidRef.current && cell) {
        const uid = dragItemUidRef.current;
        setBp((prev) => {
          const item = prev.furniture.find((f) => f.uid === uid);
          if (!item || (item.x === cell.gx && item.z === cell.gz)) return prev;
          const tk = prev.tiles[cell.gz * prev.width + cell.gx];
          if (tk === 'void' || tk === 'wall') return prev;
          const occupied = prev.furniture.some(
            (f) => f.uid !== uid && f.x === cell.gx && f.z === cell.gz
          );
          if (occupied) return prev;
          return {
            ...prev,
            furniture: prev.furniture.map((f) =>
              f.uid === uid ? { ...f, x: cell.gx, z: cell.gz } : f
            ),
          };
        });
      } else if (isPainting2DRef.current && cell && (toolRef.current === 'tile' || toolRef.current === 'erase')) {
        apply2DToolAt(cell.gx, cell.gz);
      }

      draw2D();
    };

    const onUp2D = () => {
      isPanning2DRef.current = false;
      isPainting2DRef.current = false;
      dragItemUidRef.current = null;
    };

    const onWheel2D = (e: WheelEvent) => {
      e.preventDefault();
      const nextPx = THREE.MathUtils.clamp(
        view2DRef.current.cellPx + (e.deltaY < 0 ? 4 : -4),
        20,
        74
      );
      view2DRef.current.cellPx = nextPx;
      draw2D();
    };

    const onCtx2D = (e: MouseEvent) => e.preventDefault();

    canvas.addEventListener('pointerdown', onDown2D);
    window.addEventListener('pointermove', onMove2D);
    window.addEventListener('pointerup', onUp2D);
    canvas.addEventListener('wheel', onWheel2D, { passive: false });
    canvas.addEventListener('contextmenu', onCtx2D);

    return () => {
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown2D);
      window.removeEventListener('pointermove', onMove2D);
      window.removeEventListener('pointerup', onUp2D);
      canvas.removeEventListener('wheel', onWheel2D);
      canvas.removeEventListener('contextmenu', onCtx2D);
      redraw2DRef.current = null;
    };
  }, [buildMode]);

  const handleApplyTemplate = (tpl: InteriorBlueprint) => {
    soundFX.playCraft();
    const cloned = cloneInteriorBlueprint(tpl, buildingKey);
    setBp(cloned);
    setSelectedItemUid(null);
    setToastMsg(
      language === 'id'
        ? `Template "${tpl.name}" diterapkan ke bangunan ini!`
        : `Applied template "${tpl.name}" to this building!`
    );
  };

  const handleSaveAsTemplate = () => {
    const nextList = saveCustomInteriorTemplate(bp);
    setTemplates([...getAllInteriorTemplates()]);
    soundFX.playCraft();
    setToastMsg(
      language === 'id'
        ? `Disimpan sebagai template kustom (${nextList.length} template tersimpan)!`
        : `Saved as custom template (${nextList.length} saved)!`
    );
  };

  const handleSaveBuilding = () => {
    onSaveInterior(buildingKey, cloneInteriorBlueprint(bp, buildingKey));
    soundFX.playCraft();
    setToastMsg(
      language === 'id'
        ? `Interior "${bp.name}" disimpan khusus untuk bangunan ini!`
        : `Saved interior "${bp.name}" uniquely for this building!`
    );
  };

  const updateSelectedItem = (patch: Partial<InteriorFurnitureItem>) => {
    if (!selectedItemUid) return;
    setBp((prev) => ({
      ...prev,
      furniture: prev.furniture.map((f) => (f.uid === selectedItemUid ? { ...f, ...patch } : f)),
    }));
  };

  return (
    <div className="absolute inset-0 z-40 bg-[#0B0D10] flex flex-col overflow-hidden text-slate-100">
      {/* Persistent Top Interior Bar */}
      <div className="h-12 shrink-0 px-3 bg-[#10141B] border-b border-[#2D3643] flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-3">
          <div className="min-w-0">
            <div className="text-xs md:text-sm font-display font-bold text-amber-300 truncate">
              {bp.name}
            </div>
            <div className="text-[10px] font-mono-tabular text-slate-400 truncate">
              ID: {buildingKey} ({buildingModelId}) ·{' '}
              {buildMode
                ? language === 'id'
                  ? 'Editor 2D + Pratinjau 3D Langsung'
                  : '2D Blueprint Editor + Live 3D Preview'
                : language === 'id'
                ? 'WASD/Klik Jalan · Klik NPC Bicara · Injak Pintu Hijau utk Keluar'
                : 'WASD/Click Walk · Click NPC Talk · Step on Green Door to Exit'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {facility && onOpenFacility && !buildMode && (
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                onOpenFacility(facility);
              }}
              className="px-3 py-1.5 text-xs font-display font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 border border-amber-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>
                {language === 'id'
                  ? `Buka ${facility.shortLabelId}`
                  : `Open ${facility.shortLabelEn}`}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              setBuildMode((p) => !p);
            }}
            className={`px-3 py-1.5 text-xs font-display font-bold border flex items-center gap-1.5 whitespace-nowrap ${
              buildMode
                ? 'bg-amber-500 text-slate-950 border-amber-200'
                : 'bg-[#14181F] text-amber-300 border-amber-500/60 hover:bg-amber-500 hover:text-slate-950'
            }`}
          >
            <Hammer className="w-3.5 h-3.5" />
            <span>
              {buildMode
                ? language === 'id'
                  ? 'Selesai & Jalan di Ruangan [B]'
                  : 'Done & Explore Room [B]'
                : language === 'id'
                ? 'Mode Bangun Interior 2D [B]'
                : '2D Interior Builder [B]'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleSaveBuilding}
            className="px-3 py-1.5 text-xs font-display font-bold bg-emerald-500/20 border border-emerald-400 text-emerald-200 hover:bg-emerald-500 hover:text-slate-950 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{language === 'id' ? 'Simpan' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSaveInterior(buildingKey, cloneInteriorBlueprint(bp, buildingKey));
              soundFX.playStep();
              onExit();
            }}
            className="px-3 py-1.5 text-xs font-display font-bold bg-[#14181F] border border-[#2D3643] hover:border-red-400 text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
          >
            <DoorOpen className="w-3.5 h-3.5" />
            <span>{language === 'id' ? 'Keluar [Esc]' : 'Exit [Esc]'}</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* LEFT PALETTE SIDEBAR (Visible in 2D Interior Build Mode) */}
        {buildMode && (
          <aside className="w-[276px] shrink-0 h-full bg-[#10141B] border-r border-[#2D3643] flex flex-col overflow-hidden">
            {/* Room Name & Lighting */}
            <div className="p-2.5 bg-[#14181F] border-b border-[#2D3643] space-y-2">
              <input
                type="text"
                value={bp.name}
                onChange={(e) => setBp((p) => ({ ...p, name: e.target.value }))}
                placeholder={language === 'id' ? 'Nama Ruangan (mis. Bar Mars)' : 'Room Name'}
                className="w-full px-2 py-1.5 bg-[#0B0D10] border border-[#2D3643] focus:border-amber-400 outline-none text-xs font-mono-tabular text-slate-100"
              />
              <div className="grid grid-cols-2 gap-1">
                {(Object.keys(INTERIOR_LIGHTING_META) as InteriorLightingPreset[]).map((lp) => (
                  <button
                    key={lp}
                    type="button"
                    onClick={() => setBp((p) => ({ ...p, lightingPreset: lp }))}
                    className={`px-1.5 py-1 text-[10px] font-mono-tabular border truncate ${
                      bp.lightingPreset === lp
                        ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                        : 'bg-[#0B0D10] border-[#2D3643] text-slate-300'
                    }`}
                  >
                    {language === 'id'
                      ? INTERIOR_LIGHTING_META[lp].labelId
                      : INTERIOR_LIGHTING_META[lp].labelEn}
                  </button>
                ))}
              </div>
            </div>

            {/* 5 Tool Buttons */}
            <div className="p-2 border-b border-[#2D3643] grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setTool('select')}
                className={`px-2 py-1.5 text-[11px] font-mono-tabular border flex items-center gap-1.5 ${
                  tool === 'select'
                    ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                    : 'bg-[#0B0D10] border-[#2D3643] text-slate-300 hover:border-amber-400'
                }`}
              >
                <MousePointer2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{language === 'id' ? 'Pilih / Geser' : 'Select/Move'}</span>
              </button>
              <button
                type="button"
                onClick={() => setTool('tile')}
                className={`px-2 py-1.5 text-[11px] font-mono-tabular border flex items-center gap-1.5 ${
                  tool === 'tile'
                    ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                    : 'bg-[#0B0D10] border-[#2D3643] text-slate-300 hover:border-amber-400'
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{language === 'id' ? 'Lantai/Dinding' : 'Floor/Wall'}</span>
              </button>
              <button
                type="button"
                onClick={() => setTool('furniture')}
                className={`px-2 py-1.5 text-[11px] font-mono-tabular border flex items-center gap-1.5 ${
                  tool === 'furniture'
                    ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                    : 'bg-[#0B0D10] border-[#2D3643] text-slate-300 hover:border-amber-400'
                }`}
              >
                <Sofa className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{language === 'id' ? 'Furnitur' : 'Furniture'}</span>
              </button>
              <button
                type="button"
                onClick={() => setTool('db_object')}
                className={`px-2 py-1.5 text-[11px] font-mono-tabular border flex items-center gap-1.5 ${
                  tool === 'db_object'
                    ? 'bg-sky-500 text-slate-950 border-sky-300 font-bold'
                    : 'bg-[#0B0D10] border-[#2D3643] text-sky-300 hover:border-sky-400'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{language === 'id' ? 'NPC/Flora/Hewan' : 'NPC/Flora/Pet'}</span>
              </button>
              <button
                type="button"
                onClick={() => setTool('erase')}
                className={`col-span-2 px-2 py-1 text-[11px] font-mono-tabular border flex items-center justify-center gap-1.5 ${
                  tool === 'erase'
                    ? 'bg-red-500 text-slate-950 border-red-300 font-bold'
                    : 'bg-[#0B0D10] border-[#2D3643] text-slate-300 hover:border-red-400'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>{language === 'id' ? 'Hapus Objek / Dinding' : 'Erase Object / Wall'}</span>
              </button>
            </div>

            {/* Scrollable Tool Context + Templates */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
              {tool === 'select' && (
                <div className="text-[11px] font-mono-tabular text-slate-300 bg-[#0B0D10] border border-[#2D3643] p-2.5 space-y-1">
                  <div className="text-amber-300 font-bold">
                    {language === 'id' ? 'Mode Pilih & Geser' : 'Select & Drag-Move Mode'}
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    {language === 'id'
                      ? 'Klik & seret langsung NPC, hewan, flora, batu, atau furnitur di peta 2D untuk memindahkannya. Tekan [R] untuk putar atau [Del] untuk hapus.'
                      : 'Click and drag any NPC, pet, flora, rock, or furniture directly on the 2D grid to move it. Press [R] to rotate or [Del] to delete.'}
                  </p>
                </div>
              )}

              {tool === 'tile' && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playCraft();
                      setBp((prev) => autoWrapRoomWalls(prev));
                    }}
                    className="w-full py-1.5 px-2 bg-sky-500/20 border border-sky-400/70 hover:bg-sky-500 hover:text-slate-950 text-sky-200 text-[11px] font-mono-tabular font-bold flex items-center justify-center gap-1.5"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>{language === 'id' ? 'Tutup Dinding Otomatis' : 'Auto-Wrap Room Walls'}</span>
                  </button>

                  <div className="grid grid-cols-1 gap-1">
                    {(Object.keys(INTERIOR_TILE_META) as InteriorTileKind[]).map((tk) => (
                      <button
                        key={tk}
                        type="button"
                        onClick={() => setSelectedTile(tk)}
                        className={`px-2 py-1.5 text-left text-[11px] font-mono-tabular border flex items-center gap-2 ${
                          selectedTile === tk
                            ? 'bg-amber-500/25 border-amber-400 text-amber-200 font-bold'
                            : 'bg-[#0B0D10] border-[#2D3643] text-slate-300 hover:border-amber-400'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 border border-white/30 shrink-0"
                          style={{ backgroundColor: INTERIOR_TILE_META[tk].mapColor }}
                        />
                        <span className="truncate">
                          {language === 'id'
                            ? INTERIOR_TILE_META[tk].labelId
                            : INTERIOR_TILE_META[tk].labelEn}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {tool === 'furniture' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-300">
                    <span>{language === 'id' ? 'Arah Hadap:' : 'Facing:'}</span>
                    <button
                      type="button"
                      onClick={() => setFurnRotSteps((r) => (r + 1) % 4)}
                      className="px-2 py-0.5 bg-[#0B0D10] border border-[#2D3643] hover:border-amber-400 text-amber-300 flex items-center gap-1"
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>{furnRotSteps * 90}° [R]</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-1">
                    {FURNITURE_KEYS.map((fk) => (
                      <button
                        key={fk}
                        type="button"
                        onClick={() => setSelectedFurniture(fk)}
                        className={`px-2 py-1.5 text-left text-[11px] font-mono-tabular border flex items-center gap-2 ${
                          selectedFurniture === fk
                            ? 'bg-amber-500/25 border-amber-400 text-amber-200 font-bold'
                            : 'bg-[#0B0D10] border-[#2D3643] text-slate-300 hover:border-amber-400'
                        }`}
                      >
                        <span
                          className="w-3 h-3 shrink-0"
                          style={{ backgroundColor: INTERIOR_FURNITURE_META[fk].mapColor }}
                        />
                        <span className="truncate">
                          {language === 'id'
                            ? INTERIOR_FURNITURE_META[fk].labelId
                            : INTERIOR_FURNITURE_META[fk].labelEn}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {tool === 'db_object' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1">
                    {DB_SUBCATS.map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setDbSubCat(sc.id)}
                        className={`px-2 py-1 text-[10px] font-mono-tabular border ${
                          dbSubCat === sc.id
                            ? 'bg-sky-500 text-slate-950 border-sky-300 font-bold'
                            : 'bg-[#0B0D10] border-[#2D3643] text-slate-300'
                        }`}
                      >
                        {language === 'id' ? sc.labelId : sc.labelEn}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-400">
                    <span>{language === 'id' ? 'Klik peta 2D utk letakkan' : 'Click 2D map to place'}</span>
                    <button
                      type="button"
                      onClick={() => setFurnRotSteps((r) => (r + 1) % 4)}
                      className="px-1.5 py-0.5 bg-[#0B0D10] border border-[#2D3643] text-amber-300 flex items-center gap-1"
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>{furnRotSteps * 90}°</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-1 max-h-[220px] overflow-y-auto pr-0.5">
                    {dbAssetsForTab.map((obj) => (
                      <button
                        key={obj.id}
                        type="button"
                        onClick={() => setSelectedDbObjectId(obj.id)}
                        className={`px-2 py-1.5 text-left text-[11px] font-mono-tabular border truncate ${
                          selectedDbObjectId === obj.id
                            ? 'bg-sky-500/25 border-sky-400 text-sky-200 font-bold'
                            : 'bg-[#0B0D10] border-[#2D3643] text-slate-300 hover:border-amber-400'
                        }`}
                      >
                        {language === 'id' ? obj.nameId : obj.nameEn}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Templates Section */}
              <div className="pt-2 border-t border-[#2D3643] space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono-tabular text-amber-300 font-bold">
                  <span className="flex items-center gap-1">
                    <LayoutTemplate className="w-3.5 h-3.5" />
                    {language === 'id' ? 'Template Ruangan' : 'Templates'}
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveAsTemplate}
                    className="px-1.5 py-0.5 text-[10px] bg-sky-500/20 border border-sky-400/60 text-sky-200 hover:bg-sky-500 hover:text-slate-950 flex items-center gap-1"
                  >
                    <BookmarkPlus className="w-3 h-3" />
                    <span>{language === 'id' ? '+ Template' : '+ Save'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {templates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleApplyTemplate(tpl)}
                      className={`w-full text-left px-2 py-1 text-[11px] font-mono-tabular border truncate ${
                        bp.templateId === tpl.id
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-bold'
                          : 'bg-[#0B0D10] border-[#2D3643] text-slate-300 hover:border-amber-400'
                      }`}
                    >
                      {tpl.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        )}

        {/* CENTER 2D BLUEPRINT CANVAS (Visible in 2D Interior Build Mode) */}
        {buildMode && (
          <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#090C10] overflow-hidden">
            <div ref={canvas2DWrapRef} className="flex-1 min-h-0 relative overflow-hidden">
              <canvas ref={canvas2DRef} className="w-full h-full block cursor-crosshair" />
            </div>

            {/* Selected Object Inspector Bar */}
            {selectedItem && (
              <div className="shrink-0 p-2.5 bg-[#14181F] border-t border-amber-500/50 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-mono-tabular font-bold text-amber-300">
                    {getInteriorItemLabel(selectedItem, language)} ({selectedItem.x}, {selectedItem.z})
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedItem({
                          rotY: (selectedItem.rotY + Math.PI / 2) % (Math.PI * 2),
                        })
                      }
                      className="px-2 py-1 text-[11px] font-mono-tabular bg-[#0B0D10] border border-[#2D3643] hover:border-amber-400 text-amber-300 flex items-center gap-1"
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>{language === 'id' ? 'Putar 90° [R]' : 'Rotate [R]'}</span>
                    </button>
                    <label className="flex items-center gap-1 text-[11px] font-mono-tabular text-slate-300 bg-[#0B0D10] border border-[#2D3643] px-2 py-1">
                      <span>{language === 'id' ? 'Skala' : 'Scale'}</span>
                      <input
                        type="range"
                        min={0.5}
                        max={1.6}
                        step={0.1}
                        value={selectedItem.scale ?? 1}
                        onChange={(e) => updateSelectedItem({ scale: Number(e.target.value) })}
                        className="w-16 accent-amber-400"
                      />
                      <span className="text-amber-300 w-7">{(selectedItem.scale ?? 1).toFixed(1)}x</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        const delId = selectedItem.uid;
                        setBp((prev) => ({
                          ...prev,
                          furniture: prev.furniture.filter((f) => f.uid !== delId),
                        }));
                        setSelectedItemUid(null);
                      }}
                      className="px-2 py-1 text-[11px] font-mono-tabular bg-red-500/20 border border-red-400/70 hover:bg-red-500 hover:text-slate-950 text-red-300 flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{language === 'id' ? 'Hapus' : 'Delete'}</span>
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={selectedItem.customName ?? ''}
                    onChange={(e) => updateSelectedItem({ customName: e.target.value })}
                    placeholder={language === 'id' ? 'Nama Kustom NPC / Objek (opsional)...' : 'Custom Name (optional)...'}
                    className="px-2 py-1 bg-[#0B0D10] border border-[#2D3643] focus:border-amber-400 outline-none text-[11px] font-mono-tabular text-slate-100"
                  />
                  <input
                    type="text"
                    value={selectedItem.customDialog ?? ''}
                    onChange={(e) => updateSelectedItem({ customDialog: e.target.value })}
                    placeholder={language === 'id' ? 'Dialog saat diklik pemain (opsional)...' : 'Click dialogue line (optional)...'}
                    className="px-2 py-1 bg-[#0B0D10] border border-[#2D3643] focus:border-amber-400 outline-none text-[11px] font-mono-tabular text-slate-100"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* LIVE 3D ROOM VIEWPORT (Full-screen in Explore Mode, Side-by-Side Live 3D Preview in Build Mode!) */}
        <div
          className={
            buildMode
              ? 'w-[min(440px,38vw)] shrink-0 h-full min-w-0 min-h-0 relative border-l border-[#2D3643] bg-[#0B0D10] overflow-hidden'
              : 'flex-1 h-full min-w-0 min-h-0 relative bg-[#0B0D10] overflow-hidden'
          }
        >
          <div ref={mountRef} className="w-full h-full cursor-crosshair" />

          {buildMode && (
            <div className="absolute top-2.5 left-2.5 right-2.5 pointer-events-none flex items-center justify-between gap-2">
              <div className="bg-[#0B0D10]/90 border border-amber-500/60 px-2.5 py-1 text-[11px] font-mono-tabular text-amber-300 font-bold">
                {language === 'id'
                  ? 'Pratinjau 3D Langsung · Q/E Putar · Scroll Zoom'
                  : 'Live 3D Preview · Q/E Rotate · Scroll Zoom'}
              </div>
            </div>
          )}

          {dialogMsg && !buildMode && (
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 w-[min(600px,92vw)] bg-[#0F131A]/95 border border-sky-400/70 p-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
              <p className="text-xs font-mono-tabular text-slate-100 leading-relaxed">{dialogMsg}</p>
              <div className="flex items-center gap-1.5 shrink-0">
                {facility && onOpenFacility && (
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setDialogMsg(null);
                      onOpenFacility(facility);
                    }}
                    className="px-3 py-1 text-xs font-display font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 whitespace-nowrap"
                  >
                    {language === 'id'
                      ? `Buka ${facility.shortLabelId}`
                      : `Open ${facility.shortLabelEn}`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDialogMsg(null)}
                  className="px-2.5 py-1 text-xs font-mono-tabular bg-sky-500/20 border border-sky-400 text-sky-200 shrink-0"
                >
                  OK
                </button>
              </div>
            </div>
          )}
        </div>

        {toastMsg && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-[#14181F] border border-amber-400 px-4 py-2 text-xs font-mono-tabular text-amber-300 pointer-events-none">
            {toastMsg}
          </div>
        )}
      </div>
    </div>
  );
};
