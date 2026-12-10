import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Copy, Moon, Pause, Play, RotateCw, Search, Sparkles, Sun, Trash2, Zap } from 'lucide-react';
import { RIG_KIND_SPECS, inferRigKind } from '../engine/animationEngineV3';
import { getBattleItemDef } from '../engine/battleSystem';
import {
  getCustomBlueprint,
  registerCustomBlueprint,
  removeCustomBlueprint,
  subscribeCustomBlueprints,
} from '../engine/customVoxelRegistry';
import {
  GameObjectMeta,
  MicroVoxelRig,
  OBJECT_DATABASE,
  ObjectAnimId,
  ObjectCategory,
  createMicroVoxelRig,
} from '../engine/voxelObjectCatalog';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';
import { ObjectGeneratorModal } from './ObjectGeneratorModal';
import { getThemePack, listThemePacks, moveObjectBetweenPacks } from '../engine/themePacks';

interface ObjectDatabaseViewProps {
  language: Language;
  /** Bila di-set (dari Scenario Studio), database difilter ke isi theme pack ini. */
  packFilter?: string;
}

const CATEGORY_TABS: { id: 'all' | ObjectCategory; labelId: string; labelEn: string }[] = [
  { id: 'all', labelId: 'Semua', labelEn: 'All' },
  { id: 'character', labelId: 'Karakter', labelEn: 'Characters' },
  { id: 'weapon', labelId: 'Senjata', labelEn: 'Weapons' },
  { id: 'item', labelId: 'Item', labelEn: 'Items' },
  { id: 'fauna', labelId: 'Fauna', labelEn: 'Fauna' },
  { id: 'building', labelId: 'Bangunan', labelEn: 'Buildings' },
  { id: 'flora', labelId: 'Flora', labelEn: 'Flora' },
  { id: 'rock', labelId: 'Batu & Bijih', labelEn: 'Rocks & Ore' },
];

const ANIM_LABELS: Record<ObjectAnimId, { id: string; en: string }> = {
  idle: { id: 'Diam (Idle)', en: 'Idle' },
  idle_look: { id: 'Idle Mengamati', en: 'Idle Look' },
  idle_stretch: { id: 'Idle Regang', en: 'Idle Stretch' },
  walk: { id: 'Jalan (Walk)', en: 'Walk' },
  run: { id: 'Lari (Run)', en: 'Sprint' },
  crouch: { id: 'Jongkok (Crouch)', en: 'Crouch' },
  jump: { id: 'Lompat (Jump)', en: 'Jump' },
  work: { id: 'Aksi / Kerja', en: 'Action / Work' },
  hop: { id: 'Lompat Kecil (Hop)', en: 'Hop' },
  peck: { id: 'Matuk (Peck)', en: 'Peck' },
  fly: { id: 'Terbang (Fly)', en: 'Fly' },
  dive: { id: 'Menukik (Dive)', en: 'Dive' },
  slither: { id: 'Melata (Slither)', en: 'Slither' },
  skitter: { id: 'Merayap 6-Kaki', en: 'Hex Skitter' },
  attack: { id: 'Serang (Attack)', en: 'Attack' },
  sway_wind: { id: 'Goyang Angin', en: 'Wind Sway' },
  pulse: { id: 'Pendar (Pulse)', en: 'Glow Pulse' },
  static: { id: 'Statis', en: 'Static' },
  battle_aim: { id: 'Siaga (Aim)', en: 'Battle Aim' },
  battle_fire: { id: 'Tembak (Fire)', en: 'Battle Fire' },
  battle_slash: { id: 'Tebas (Slash)', en: 'Melee Slash' },
  battle_throw: { id: 'Lempar (Throw)', en: 'Throw' },
  battle_block: { id: 'Tangkis (Block)', en: 'Block Guard' },
  battle_dodge: { id: 'Elak (Dodge)', en: 'Side Dodge' },
};

const EIGHT_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

export const ObjectDatabaseView: React.FC<ObjectDatabaseViewProps> = ({ language, packFilter }) => {
  const [category, setCategory] = useState<'all' | ObjectCategory>('all');
  const [query, setQuery] = useState('');
  const packObjects = packFilter ? getThemePack(packFilter)?.objects.map((o) => o.id) ?? [] : null;
  const packName = packFilter ? getThemePack(packFilter)?.nameEn : undefined;
  const otherPacks = packFilter ? listThemePacks().filter((p) => p.id !== packFilter) : [];
  const [moveTarget, setMoveTarget] = useState('');
  const [selectedId, setSelectedId] = useState<string>(OBJECT_DATABASE[0]?.id ?? '');
  const [activeAnim, setActiveAnim] = useState<ObjectAnimId>('walk');
  const [angleDeg, setAngleDeg] = useState<number>(45);
  const [autoSpin, setAutoSpin] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [animSpeed, setAnimSpeed] = useState<number>(1);
  const [studioLight, setStudioLight] = useState<boolean>(true);
  const [liveVoxelCount, setLiveVoxelCount] = useState<number>(OBJECT_DATABASE[0]?.approxVoxels ?? 0);
  const [generatorOpen, setGeneratorOpen] = useState<boolean>(false);
  const [, setRegistryTick] = useState<number>(0);

  useEffect(() => {
    return subscribeCustomBlueprints(() => setRegistryTick((t) => t + 1));
  }, []);

  // Pack filter: pastikan seleksi selalu ada di dalam theme pack.
  useEffect(() => {
    if (packObjects && packObjects.length > 0 && !packObjects.includes(selectedId)) {
      setSelectedId(packObjects[0]);
    }
  }, [packFilter]);

  // Pastikan objek pack terdaftar di registry/OBJECT_DATABASE (bila registry
  // localStorage kehilangan entri karena kuota, pack tetap sumber kebenaran).
  useEffect(() => {
    if (!packFilter || !packObjects || packObjects.length === 0) return;
    const pack = getThemePack(packFilter);
    if (!pack) return;
    for (const bp of pack.objects) {
      if (!getCustomBlueprint(bp.id)) {
        try {
          registerCustomBlueprint(bp);
        } catch {
          /* ignore */
        }
      }
    }
  }, [packFilter]);

  const stageRef = useRef<HTMLDivElement | null>(null);

  // Mutable refs for WebGL preview loop
  const selectedIdRef = useRef(selectedId);
  const animRef = useRef(activeAnim);
  const angleRef = useRef(angleDeg);
  const autoSpinRef = useRef(autoSpin);
  const playingRef = useRef(isPlaying);
  const speedRef = useRef(animSpeed);
  const studioLightRef = useRef(studioLight);

  selectedIdRef.current = selectedId;
  animRef.current = activeAnim;
  angleRef.current = angleDeg;
  autoSpinRef.current = autoSpin;
  playingRef.current = isPlaying;
  speedRef.current = animSpeed;
  studioLightRef.current = studioLight;

  const selectedMeta: GameObjectMeta | undefined =
    OBJECT_DATABASE.find((o) => o.id === selectedId) ?? OBJECT_DATABASE[0];

  const filteredList = OBJECT_DATABASE.filter((obj) => {
    if (packObjects && !packObjects.includes(obj.id)) return false;
    if (category !== 'all' && obj.category !== category) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return (
        obj.id.toLowerCase().includes(q) ||
        obj.nameId.toLowerCase().includes(q) ||
        obj.nameEn.toLowerCase().includes(q) ||
        obj.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleSelectObject = (obj: GameObjectMeta) => {
    soundFX.playClick();
    setSelectedId(obj.id);
    if (!obj.animations.includes(activeAnim)) {
      setActiveAnim(obj.animations[0]);
    }
  };

  useEffect(() => {
    const container = stageRef.current;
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

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, Math.max(1, container.clientHeight));
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdbe2ea);

    const aspect = container.clientWidth / Math.max(1, container.clientHeight);
    let frustum = 2.4;
    const camera = new THREE.OrthographicCamera(
      (-frustum * aspect) / 2,
      (frustum * aspect) / 2,
      frustum / 2,
      -frustum / 2,
      0.1,
      60
    );

    const hemi = new THREE.HemisphereLight(0xffffff, 0x7c8aa0, 1.15);
    const key = new THREE.DirectionalLight(0xfff9f0, 1.45);
    key.position.set(6, 11, 8);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 30;
    const sd = 4.5;
    key.shadow.camera.left = -sd;
    key.shadow.camera.right = sd;
    key.shadow.camera.top = sd;
    key.shadow.camera.bottom = -sd;
    key.shadow.bias = -0.0005;

    const rim = new THREE.DirectionalLight(0xbae6fd, 0.45);
    rim.position.set(-7, 5, -6);
    scene.add(hemi, key, rim);

    // Subtle shadow catcher turntable floor
    const floorGeo = new THREE.CircleGeometry(3.8, 32);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshLambertMaterial({
      color: 0xcbd5e1,
      flatShading: false,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const gridHelper = new THREE.GridHelper(6, 12, 0x94a3b8, 0xb8c4d4);
    gridHelper.position.y = 0.005;
    scene.add(gridHelper);

    let currentRig: MicroVoxelRig | null = null;
    let loadedObjectId = '';

    const loadRig = (id: string) => {
      if (currentRig) {
        scene.remove(currentRig.group);
        currentRig.dispose();
        currentRig = null;
      }
      const meta = OBJECT_DATABASE.find((m) => m.id === id) ?? OBJECT_DATABASE[0];
      if (!meta) return;
      const rig = createMicroVoxelRig(id);
      scene.add(rig.group);
      currentRig = rig;
      loadedObjectId = id;
      setLiveVoxelCount(rig.voxelCount);

      // Tailor camera framing cleanly per category & live bounding box (handles tall trees & wide wings!)
      rig.animate('idle', 0);
      rig.group.updateMatrixWorld(true);
      const bBox = new THREE.Box3().setFromObject(rig.group);
      const bSize = new THREE.Vector3();
      const bCenter = new THREE.Vector3();
      if (!bBox.isEmpty()) {
        bBox.getSize(bSize);
        bBox.getCenter(bCenter);
      }
      const maxDim = Math.max(bSize.x, bSize.y, bSize.z, 0.8);

      if (meta.category === 'building') {
        frustum = Math.max(4.6, maxDim * 1.45);
        camera.position.set(0, 6.2, 8.8);
        camera.lookAt(0, Math.max(1.0, bCenter.y), 0);
      } else if (meta.category === 'weapon' || meta.category === 'item') {
        frustum = 1.65;
        camera.position.set(0, 2.7, 4.4);
        camera.lookAt(0, 0.45, 0);
      } else if (meta.category === 'fauna') {
        frustum = Math.max(1.45, maxDim * 1.55);
        camera.position.set(0, 3.0 + maxDim * 0.4, 4.6 + maxDim * 0.6);
        camera.lookAt(0, Math.max(0.28, bCenter.y), 0);
      } else if (meta.category === 'flora' || meta.category === 'rock') {
        frustum = Math.max(1.75, maxDim * 1.45);
        camera.position.set(0, 3.2 + maxDim * 0.75, 4.8 + maxDim * 1.15);
        camera.lookAt(0, Math.max(0.38, bCenter.y), 0);
      } else {
        // Character
        frustum = 2.15;
        camera.position.set(0, 3.2, 5.2);
        camera.lookAt(0, 0.72, 0);
      }

      const asp = container.clientWidth / Math.max(1, container.clientHeight);
      camera.left = (-frustum * asp) / 2;
      camera.right = (frustum * asp) / 2;
      camera.top = frustum / 2;
      camera.bottom = -frustum / 2;
      camera.updateProjectionMatrix();
    };

    loadRig(selectedIdRef.current);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      const asp = w / h;
      camera.left = (-frustum * asp) / 2;
      camera.right = (frustum * asp) / 2;
      camera.top = frustum / 2;
      camera.bottom = -frustum / 2;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let animTime = 0;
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
          frameId = window.setTimeout(cb, 70);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(0.1, clock.getDelta());

      if (selectedIdRef.current !== loadedObjectId) {
        loadRig(selectedIdRef.current);
      }

      // Studio Light vs Dark Mars Backdrop
      const bgHex = studioLightRef.current ? 0xdbe2ea : 0x10141c;
      const floorHex = studioLightRef.current ? 0xcbd5e1 : 0x1a212e;
      (scene.background as THREE.Color).setHex(bgHex);
      floorMat.color.setHex(floorHex);

      if (playingRef.current) {
        animTime += dt * speedRef.current;
        if (autoSpinRef.current) {
          angleRef.current = (angleRef.current + dt * 48) % 360;
        }
      }

      if (currentRig) {
        currentRig.group.rotation.y = THREE.MathUtils.degToRad(angleRef.current);
        currentRig.animate(animRef.current, animTime);
      }

      renderer.render(scene, camera);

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
      window.removeEventListener('resize', onResize);
      if (currentRig) currentRig.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      gridHelper.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const displayedAngle = Math.round(angleDeg) % 360;

  return (
    <div className="w-full h-full pt-14 bg-[#0B0D10] text-slate-100 flex flex-col lg:flex-row overflow-hidden">
      {/* Left Panel: Searchable Asset Database Table */}
      <aside className="w-full lg:w-[400px] xl:w-[430px] border-b lg:border-b-0 lg:border-r border-[#2D3643] bg-[#10141B] flex flex-col max-h-[38vh] lg:max-h-none shrink-0">
        <div className="p-3 border-b border-[#2D3643] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-amber-400">
              {language === 'id'
                ? `Database Objek (${filteredList.length}/${OBJECT_DATABASE.length})`
                : `Object Database (${filteredList.length}/${OBJECT_DATABASE.length})`}
            </h2>
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setGeneratorOpen(true);
              }}
              className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-[11px] border border-amber-200 flex items-center gap-1 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{language === 'id' ? '+ Generator AI / Prompt' : '+ AI Generator / Prompt'}</span>
            </button>
          </div>

          {/* Search input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                language === 'id'
                  ? 'Cari ID atau nama objek (mis. chr_, fau_, bld_)...'
                  : 'Search object ID or name (e.g. chr_, fau_, bld_)...'
              }
              className="w-full pl-8 pr-3 py-1.5 bg-[#0B0D10] border border-[#2D3643] focus:border-amber-400 outline-none text-xs font-mono-tabular text-slate-200 placeholder:text-slate-500"
            />
          </div>

          {/* Category Filter Bar */}
          <div className="flex flex-wrap gap-1">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  setCategory(tab.id);
                }}
                className={`px-2 py-1 text-[11px] font-mono-tabular border transition-colors ${
                  category === tab.id
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                    : 'bg-[#0B0D10] text-slate-300 border-[#2D3643] hover:border-amber-400'
                }`}
              >
                {language === 'id' ? tab.labelId : tab.labelEn}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Object Registry List */}
        <div className="flex-1 overflow-y-auto crt-scroll divide-y divide-[#1E242E]">
          {filteredList.map((obj) => {
            const isSelected = obj.id === selectedMeta?.id;
            return (
              <button
                key={obj.id}
                type="button"
                onClick={() => handleSelectObject(obj)}
                className={`w-full text-left px-3 py-2.5 transition-colors flex items-start justify-between gap-2 ${
                  isSelected
                    ? 'bg-amber-500/15 border-l-2 border-l-amber-400'
                    : 'hover:bg-[#171C26]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-mono-tabular font-bold text-amber-300 truncate">
                      {obj.id}
                    </span>
                    <span className="text-[10px] font-mono-tabular uppercase text-sky-300 border border-sky-400/30 bg-sky-500/10 px-1.5 py-0.2">
                      {obj.rigKind ?? obj.category}
                    </span>
                    {obj.hasAnimatedLights && (
                      <span
                        title={language === 'id' ? 'Lampu Emissive Beranimasi' : 'Animated Emissive Lights'}
                        className="inline-flex items-center shrink-0"
                      >
                        <Zap className="w-3 h-3 text-amber-400" />
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-200 font-medium truncate mt-0.5">
                    {language === 'id' ? obj.nameId : obj.nameEn}
                  </div>
                  <div className="text-[10px] font-mono-tabular text-slate-400 mt-0.5 truncate">
                    V4 · {obj.animations.slice(0, 5).join(', ')}
                    {obj.animations.length > 5 ? ` +${obj.animations.length - 5}` : ''}
                  </div>
                </div>
                <span className="text-[10px] font-mono-tabular text-slate-500 shrink-0 mt-0.5">
                  {obj.category}
                </span>
              </button>
            );
          })}
          {filteredList.length === 0 && (
            <div className="p-4 text-xs text-slate-400 italic">
              {language === 'id'
                ? 'Belum ada aset di database proyek.'
                : 'No assets in project database yet.'}
            </div>
          )}
        </div>
      </aside>

      {/* Right Panel: Live Micro-Voxel Preview + Angle/Animation Controls + Spec Card */}
      <section className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Inspector Bar */}
        <div className="px-4 py-2.5 border-b border-[#2D3643] bg-[#14181F] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              {packName && (
                <span className="px-1.5 py-0.5 text-[10px] bg-violet-500/15 border border-violet-400/50 text-violet-300 font-mono-tabular">
                  {packName}
                </span>
              )}
              <span className="font-mono-tabular text-xs font-bold text-amber-400">
                {selectedMeta?.id ?? '—'}
              </span>
              <span className="text-slate-600">·</span>
              <span className="font-display text-sm font-bold text-slate-100">
                {selectedMeta ? (language === 'id' ? selectedMeta.nameId : selectedMeta.nameEn) : (language === 'id' ? 'Database Kosong' : 'Empty Database')}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {selectedMeta
                ? (language === 'id' ? selectedMeta.descriptionId : selectedMeta.descriptionEn)
                : (language === 'id' ? 'Buat aset 3D V4 di Studio Aset atau lewat AI Director.' : 'Create V4 3D assets in Asset Studio or via AI Director.')}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {selectedMeta && getCustomBlueprint(selectedMeta.id) && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const bp = getCustomBlueprint(selectedMeta.id);
                    if (bp) {
                      navigator.clipboard.writeText(JSON.stringify(bp, null, 2));
                      soundFX.playClick();
                    }
                  }}
                  title={language === 'id' ? 'Salin JSON Blueprint' : 'Copy JSON Blueprint'}
                  className="px-2 py-1.5 text-xs font-mono-tabular bg-[#0B0D10] border border-sky-400/50 text-sky-300 hover:border-sky-300 flex items-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    removeCustomBlueprint(selectedMeta.id);
                    setSelectedId(OBJECT_DATABASE[0]?.id ?? '');
                  }}
                  title={language === 'id' ? 'Hapus Objek Kustom' : 'Delete Custom Object'}
                  className="p-1.5 bg-[#0B0D10] border border-red-500/50 text-red-300 hover:bg-red-500/20"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            {selectedMeta && packFilter && otherPacks.length > 0 && (
              <>
                <select
                  value={moveTarget}
                  onChange={(e) => setMoveTarget(e.target.value)}
                  title={language === 'id' ? 'Pindahkan objek ke theme pack lain' : 'Move object to another theme pack'}
                  className="px-1.5 py-1.5 text-xs font-mono-tabular bg-[#0B0D10] border border-[#2D3643] text-slate-300"
                >
                  <option value="">⇄ {language === 'id' ? 'Pindah ke theme…' : 'Move to theme…'}</option>
                  {otherPacks.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nameEn}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!moveTarget}
                  onClick={() => {
                    if (!packFilter || !moveTarget || !selectedMeta) return;
                    moveObjectBetweenPacks(packFilter, moveTarget, selectedMeta.id);
                    setMoveTarget('');
                    const remaining = getThemePack(packFilter)?.objects.map((o) => o.id) ?? [];
                    if (!remaining.includes(selectedMeta.id)) setSelectedId(remaining[0] ?? OBJECT_DATABASE[0]?.id ?? '');
                    soundFX.playClick();
                  }}
                  className="px-2 py-1.5 text-xs font-mono-tabular bg-[#0B0D10] border border-emerald-400/50 text-emerald-300 hover:border-emerald-300 disabled:opacity-35"
                >
                  ⇄
                </button>
              </>
            )}
            <span className="px-2.5 py-1.5 text-xs font-mono-tabular border bg-emerald-500/15 border-emerald-400/50 text-emerald-300">
              V4 · {selectedMeta ? (selectedMeta.rigKind ?? inferRigKind(selectedMeta.category, selectedMeta.nameEn)) : '—'}
            </span>
            <button
              type="button"
              onClick={() => setStudioLight((p) => !p)}
              className="p-1.5 bg-[#0B0D10] border border-[#2D3643] hover:border-amber-400 text-slate-200"
              title="Toggle Studio Light / Dark Backdrop"
            >
              {studioLight ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-sky-300" />}
            </button>
          </div>
        </div>

        {/* Live WebGL Studio Turntable */}
        <div className="relative flex-1 min-h-[240px]">
          <div ref={stageRef} className="w-full h-full" />
          <div className="absolute top-3 left-3 bg-[#0B0D10]/85 border border-[#2D3643] px-3 py-1.5 text-[11px] font-mono-tabular text-slate-200 space-y-0.5">
            <div>
              ID: <span className="text-amber-300">{selectedMeta?.id ?? '—'}</span> · Tris:{' '}
              <span className="text-sky-300">{liveVoxelCount}</span>
            </div>
            <div>
              Anim: <span className="text-emerald-300">{activeAnim}</span> · Angle:{' '}
              <span className="text-amber-300">
                {autoSpin ? 'Auto 360°' : `${displayedAngle}°`}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Interactive Rig Controls (Angle, Animation, Database Metadata) */}
        <div className="border-t border-[#2D3643] bg-[#14181F] p-3.5 md:p-4 space-y-3">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Rotation Angle Controls */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-mono-tabular">
                <span className="text-slate-300">
                  {language === 'id'
                    ? 'Rotasi Turntable 3D (360°)'
                    : '3D Turntable Rotation (360°)'}
                </span>
                <button
                  type="button"
                  onClick={() => setAutoSpin((s) => !s)}
                  className={`px-2 py-0.5 border flex items-center gap-1 text-[11px] ${
                    autoSpin
                      ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                      : 'bg-[#0B0D10] border-[#2D3643] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <RotateCw className="w-3 h-3" />
                  <span>{language === 'id' ? 'Putar 360°' : 'Auto Spin'}</span>
                </button>
              </div>

              <div className="grid grid-cols-8 gap-1">
                {EIGHT_ANGLES.map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => {
                      setAutoSpin(false);
                      setAngleDeg(deg);
                    }}
                    className={`py-1 text-[11px] font-mono-tabular border ${
                      !autoSpin && Math.abs(displayedAngle - deg) < 5
                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                        : 'bg-[#0B0D10] border-[#2D3643] text-slate-300 hover:border-amber-400'
                    }`}
                  >
                    {deg}°
                  </button>
                ))}
              </div>

              <input
                type="range"
                min={0}
                max={359}
                value={displayedAngle}
                onChange={(e) => {
                  setAutoSpin(false);
                  setAngleDeg(Number(e.target.value));
                }}
                aria-label="Object Rotation Angle"
                className="w-full accent-amber-500 cursor-pointer"
              />
            </div>

            {/* Animation State & Playback Controls */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-mono-tabular">
                <span className="text-slate-300">
                  {language === 'id' ? 'State Animasi Objek' : 'Object Animation State'}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    className="px-2 py-0.5 bg-[#0B0D10] border border-[#2D3643] hover:border-amber-400 text-slate-200 flex items-center gap-1 text-[11px]"
                  >
                    {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    <span>{isPlaying ? 'Play' : 'Pause'}</span>
                  </button>
                  {[0.5, 1, 2].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setAnimSpeed(spd)}
                      className={`px-1.5 py-0.5 text-[11px] border ${
                        animSpeed === spd
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                          : 'bg-[#0B0D10] border-[#2D3643] text-slate-400'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(selectedMeta?.animations ?? []).map((anim) => (
                  <button
                    key={anim}
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setActiveAnim(anim);
                      setIsPlaying(true);
                    }}
                    className={`px-3 py-1.5 text-xs font-mono-tabular border ${
                      activeAnim === anim
                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                        : 'bg-[#0B0D10] text-slate-300 border-[#2D3643] hover:border-amber-400'
                    }`}
                  >
                    {ANIM_LABELS[anim][language]}
                  </button>
                ))}
              </div>

              {/* Compact Engine Metadata Row */}
              {selectedMeta && (
                <div className="pt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono-tabular text-slate-400 border-t border-[#1E242E]">
                  <span>
                    Rig Kind:{' '}
                    <strong className="text-amber-300">
                      {selectedMeta.rigKind ?? inferRigKind(selectedMeta.category, selectedMeta.nameEn)}
                    </strong>
                  </span>
                  <span>
                    Biome: <strong className="text-slate-200 uppercase">{selectedMeta.biome}</strong>
                  </span>
                  <span>
                    Emissive FX:{' '}
                    <strong className={selectedMeta.hasAnimatedLights ? 'text-sky-300' : 'text-slate-400'}>
                      {selectedMeta.hasAnimatedLights ? 'ANIMATED' : 'STANDARD'}
                    </strong>
                  </span>
                  <span>
                    Occluder:{' '}
                    <strong className="text-slate-200">{selectedMeta.occluder ? 'YES (Fade)' : 'NO'}</strong>
                  </span>
                </div>
              )}

              {/* Combat / Consumable Parameter Breakdown for Weapons & Items */}
              {selectedMeta && (() => {
                const battleSpec = getBattleItemDef(selectedMeta.id);
                if (!battleSpec) return null;
                if (battleSpec.category === 'weapon') {
                  return (
                    <div className="pt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono-tabular text-amber-300 border-t border-[#1E242E]">
                      <span>
                        Class: <strong className="uppercase">{battleSpec.kind}</strong> ({battleSpec.skillReq.toUpperCase()})
                      </span>
                      <span>
                        DMG: <strong>{battleSpec.damageMin}-{battleSpec.damageMax}</strong>
                      </span>
                      <span>
                        RNG: <strong>{battleSpec.range}t</strong>
                      </span>
                      <span>
                        AP: <strong>{battleSpec.apCost}</strong>
                      </span>
                      <span>
                        ACC: <strong>{battleSpec.accuracy}%</strong>
                      </span>
                      {battleSpec.aoeRadius > 0 && (
                        <span className="text-orange-400">
                          AoE: <strong>{battleSpec.aoeRadius}t</strong>
                        </span>
                      )}
                      {battleSpec.stunChance > 0 && (
                        <span className="text-sky-300">
                          Stun: <strong>{battleSpec.stunChance}%</strong>
                        </span>
                      )}
                    </div>
                  );
                }
                return (
                  <div className="pt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono-tabular text-emerald-300 border-t border-[#1E242E]">
                    <span>
                      AP: <strong>{battleSpec.apCost}</strong>
                    </span>
                    {battleSpec.healHp > 0 && (
                      <span>
                        Heal: <strong>+{battleSpec.healHp} HP</strong>
                        {battleSpec.scalesWithMedical ? ' (+Medical)' : ''}
                      </span>
                    )}
                    {battleSpec.bonusAp > 0 && (
                      <span>
                        Bonus AP: <strong>+{battleSpec.bonusAp}</strong>
                      </span>
                    )}
                    {battleSpec.restoreEnergy > 0 && (
                      <span>
                        Energy: <strong>+{battleSpec.restoreEnergy} Wh</strong>
                      </span>
                    )}
                    {battleSpec.curesStun && <span>Cures Stun</span>}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </section>

      {generatorOpen && (
        <ObjectGeneratorModal
          language={language}
          onCreated={(bp) => {
            setGeneratorOpen(false);
            setCategory('all');
            setQuery('');
            setSelectedId(bp.id);
            const rk = bp.rigKind ?? inferRigKind(bp.category, `${bp.nameId} ${bp.nameEn}`);
            const defAnim = RIG_KIND_SPECS[rk].defaultMoveAnim;
            setActiveAnim(defAnim === 'static' ? 'idle' : defAnim);
          }}
          onClose={() => setGeneratorOpen(false)}
        />
      )}
    </div>
  );
};
