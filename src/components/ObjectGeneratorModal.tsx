import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Check,
  Code2,
  Copy,
  FileJson,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALL_RIG_KINDS,
  ObjectAnimId,
  RIG_KIND_SPECS,
  RigKind,
  inferRigKind,
} from '../engine/animationEngineV3';
import {
  CATEGORY_VOXEL_STANDARDS,
  CustomVoxelBlueprint,
  EXTERNAL_AI_SYSTEM_PROMPT,
  buildCustomMicroVoxelRig,
  registerCustomBlueprint,
  validateAndNormalizeBlueprint,
} from '../engine/customVoxelRegistry';
import { MicroVoxelRig, ObjectCategory } from '../engine/voxelObjectCatalog';
import { Language } from '../types/game';
import { loadAiSettings } from '../engine/aiSettings';
import { soundFX } from '../utils/sound';

interface ObjectGeneratorModalProps {
  language: Language;
  onCreated: (bp: CustomVoxelBlueprint) => void;
  onClose: () => void;
}

const CATEGORIES: { id: ObjectCategory; labelId: string; labelEn: string }[] = [
  { id: 'character', labelId: 'Karakter', labelEn: 'Character' },
  { id: 'weapon', labelId: 'Senjata', labelEn: 'Weapon' },
  { id: 'item', labelId: 'Item', labelEn: 'Item' },
  { id: 'fauna', labelId: 'Fauna', labelEn: 'Fauna' },
  { id: 'building', labelId: 'Bangunan', labelEn: 'Building' },
  { id: 'flora', labelId: 'Flora', labelEn: 'Flora' },
  { id: 'rock', labelId: 'Batu / Bijih', labelEn: 'Rock / Ore' },
];

export const ObjectGeneratorModal: React.FC<ObjectGeneratorModalProps> = ({
  language,
  onCreated,
  onClose,
}) => {
  const [tab, setTab] = useState<'AI_GEMINI' | 'PASTE_JSON' | 'SYSTEM_PROMPT'>('AI_GEMINI');
  const [category, setCategory] = useState<ObjectCategory>('character');
  const [rigKind, setRigKind] = useState<RigKind>('biped');
  const [prompt, setPrompt] = useState('');
  const [refImageDataUrl, setRefImageDataUrl] = useState<string | null>(null);
  const [refImageMime, setRefImageMime] = useState<string>('image/png');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewBp, setPreviewBp] = useState<CustomVoxelBlueprint | null>(null);
  const [liveTrisCount, setLiveTrisCount] = useState<number>(0);
  const [previewAnim, setPreviewAnim] = useState<ObjectAnimId>('idle');
  const [autoSpin, setAutoSpin] = useState<boolean>(true);
  const [jsonText, setJsonText] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [pasteFlash, setPasteFlash] = useState(false);
  const [isDraggingImage, setIsDraggingImage] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewMountRef = useRef<HTMLDivElement | null>(null);
  const previewBpRef = useRef<CustomVoxelBlueprint | null>(null);
  const previewAnimRef = useRef<ObjectAnimId>(previewAnim);
  const autoSpinRef = useRef<boolean>(autoSpin);
  previewBpRef.current = previewBp;
  previewAnimRef.current = previewAnim;
  autoSpinRef.current = autoSpin;

  const std = CATEGORY_VOXEL_STANDARDS[category];
  const activeRigSpec = RIG_KIND_SPECS[rigKind];
  const previewRigKind: RigKind = previewBp
    ? previewBp.rigKind ?? inferRigKind(previewBp.category, `${previewBp.nameId} ${previewBp.nameEn}`)
    : rigKind;
  const previewAnimations = RIG_KIND_SPECS[previewRigKind].animations;

  const handleCategoryChange = (nextCat: ObjectCategory) => {
    setCategory(nextCat);
    if (nextCat === 'character') setRigKind('biped');
    else if (nextCat === 'fauna') setRigKind('quadruped');
    else if (nextCat === 'flora') setRigKind('vegetation');
    else setRigKind('prop_static');
  };

  // Live 3D Low-Poly Gouraud Preview inside the Generator Modal (auto-framed + drag-to-orbit)
  useEffect(() => {
    const container = previewMountRef.current;
    if (!container || !previewBp) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, Math.max(1, container.clientHeight));
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1b2434);

    const rig: MicroVoxelRig = buildCustomMicroVoxelRig(previewBp);
    setLiveTrisCount(rig.voxelCount);
    scene.add(rig.group);

    // Compute exact bounding box so every generated object frames cleanly in the studio viewport
    const bounds = new THREE.Box3().setFromObject(rig.group);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    if (!bounds.isEmpty()) {
      bounds.getSize(size);
      bounds.getCenter(center);
    } else {
      size.set(0.8, 1.3, 0.8);
      center.set(0, 0.65, 0);
    }
    const maxDim = Math.max(0.85, size.x, size.y, size.z);
    const frustum = maxDim * 1.65;
    const aspect = container.clientWidth / Math.max(1, container.clientHeight);

    const camera = new THREE.OrthographicCamera(
      (-frustum * aspect) / 2,
      (frustum * aspect) / 2,
      frustum / 2,
      -frustum / 2,
      0.1,
      50
    );
    camera.position.set(0, center.y + maxDim * 1.15, maxDim * 3.1);
    camera.lookAt(0, center.y, 0);

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x475569, 1.35);
    const key = new THREE.DirectionalLight(0xfff5e4, 1.85);
    key.position.set(4.5, 8.5, 5.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;
    const sd = Math.max(2.5, maxDim * 1.8);
    key.shadow.camera.left = -sd;
    key.shadow.camera.right = sd;
    key.shadow.camera.top = sd;
    key.shadow.camera.bottom = -sd;
    const rim = new THREE.DirectionalLight(0x7dd3fc, 0.65);
    rim.position.set(-5, 4.5, -5);
    scene.add(hemi, key, rim);

    const floorRadius = Math.max(1.8, maxDim * 1.35);
    const floorGeo = new THREE.CircleGeometry(floorRadius, 28);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshLambertMaterial({ color: 0x263348, flatShading: false });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const grid = new THREE.GridHelper(floorRadius * 1.6, 8, 0x64748b, 0x334155);
    grid.position.y = 0.004;
    scene.add(grid);

    let yaw = 0.35;
    let dragging = false;
    let lastX = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      renderer.domElement.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      yaw += dx * 0.012;
    };
    const onPointerUp = () => {
      dragging = false;
    };
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);

    const clock = new THREE.Clock();
    let raf = 0;
    let disposed = false;

    const loop = () => {
      if (disposed) return;
      const dt = Math.min(0.05, clock.getDelta());
      const t = clock.elapsedTime;
      if (!dragging && autoSpinRef.current) {
        yaw += dt * 0.72;
      }
      rig.group.rotation.y = yaw;
      rig.animate(previewAnimRef.current, t);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      rig.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      grid.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [previewBp]);

  const handleFileChange = (file: File | undefined, fromClipboard = false) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg(
        language === 'id'
          ? 'File harus berupa gambar (PNG, JPG, WebP, atau screenshot clipboard).'
          : 'File must be an image (PNG, JPG, WebP, or clipboard screenshot).'
      );
      return;
    }

    const applyImage = (dataUrl: string, mime: string) => {
      setRefImageDataUrl(dataUrl);
      setRefImageMime(mime);
      setErrorMsg(null);
      if (fromClipboard) {
        soundFX.playClick();
        setPasteFlash(true);
        window.setTimeout(() => setPasteFlash(false), 1800);
      }
    };

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      if (/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
        applyImage(result, file.type === 'image/jpg' ? 'image/jpeg' : file.type);
        return;
      }
      // Normalize other clipboard formats (e.g. BMP/GIF) to PNG for Gemini
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          applyImage(canvas.toDataURL('image/png'), 'image/png');
        } else {
          applyImage(result, 'image/png');
        }
      };
      img.onerror = () => applyImage(result, 'image/png');
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const extractImageFile = (dt: DataTransfer | null): File | null => {
    if (!dt) return null;
    if (dt.items) {
      for (let i = 0; i < dt.items.length; i++) {
        const item = dt.items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) return f;
        }
      }
    }
    if (dt.files) {
      for (let i = 0; i < dt.files.length; i++) {
        const f = dt.files[i];
        if (f.type.startsWith('image/')) return f;
      }
    }
    return null;
  };

  const handleImagePaste = (e: React.ClipboardEvent) => {
    const imgFile = extractImageFile(e.clipboardData);
    if (imgFile) {
      e.preventDefault();
      handleFileChange(imgFile, true);
    }
  };

  const handleImageDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingImage(false);
    const imgFile = extractImageFile(e.dataTransfer);
    if (imgFile) {
      handleFileChange(imgFile, true);
    }
  };

  // Allow Ctrl+V / Cmd+V anywhere inside the AI Gemini tab (even if focus isn't inside the textarea)
  useEffect(() => {
    if (tab !== 'AI_GEMINI') return;
    const onWindowPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const imgFile = extractImageFile(e.clipboardData);
      if (imgFile) {
        e.preventDefault();
        handleFileChange(imgFile, true);
      }
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [tab, language]);

  const handleGenerateGemini = async () => {
    setErrorMsg(null);
    if (!prompt.trim() && !refImageDataUrl) {
      setErrorMsg(
        language === 'id'
          ? 'Tulis deskripsi objek atau unggah foto referensi terlebih dahulu.'
          : 'Enter a description or upload a reference photo first.'
      );
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/gemini/generate-poly-object', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          category,
          rigKind,
          referenceImageBase64: refImageDataUrl ?? undefined,
          referenceImageMimeType: refImageMime,
          ai: loadAiSettings(),
        }),
      });
      const data = (await res.json()) as { blueprint?: CustomVoxelBlueprint; error?: string };
      if (!res.ok || !data.blueprint) {
        throw new Error(data.error || `Server error (${res.status})`);
      }
      soundFX.playCraft();
      setPreviewBp(data.blueprint);
      const rk =
        data.blueprint.rigKind ??
        inferRigKind(data.blueprint.category, `${data.blueprint.nameId} ${data.blueprint.nameEn}`);
      setPreviewAnim(RIG_KIND_SPECS[rk].defaultMoveAnim === 'static' ? 'idle' : RIG_KIND_SPECS[rk].defaultMoveAnim);
      setJsonText(JSON.stringify(data.blueprint, null, 2));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat objek dengan Gemini AI.');
    } finally {
      setLoading(false);
    }
  };

  const handleParsePastedJson = () => {
    setErrorMsg(null);
    try {
      const cleaned = jsonText
        .trim()
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned);
      const res = validateAndNormalizeBlueprint(parsed);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      soundFX.playClick();
      setPreviewBp(res.blueprint);
      const rk =
        res.blueprint.rigKind ??
        inferRigKind(res.blueprint.category, `${res.blueprint.nameId} ${res.blueprint.nameEn}`);
      setPreviewAnim(RIG_KIND_SPECS[rk].defaultMoveAnim === 'static' ? 'idle' : RIG_KIND_SPECS[rk].defaultMoveAnim);
      setJsonText(JSON.stringify(res.blueprint, null, 2));
    } catch {
      setErrorMsg(
        language === 'id'
          ? 'JSON tidak valid. Pastikan hasil dari AI mengikuti format mars-poly-v3 / v2.'
          : 'Invalid JSON. Ensure the AI output matches mars-poly-v3 / v2 format.'
      );
    }
  };

  const handleSaveToDatabase = () => {
    if (!previewBp) return;
    const saved = registerCustomBlueprint(previewBp);
    soundFX.playCraft();
    onCreated(saved);
  };

  const handleCopyPrompt = () => {
    navigator.clipboard.writeText(EXTERNAL_AI_SYSTEM_PROMPT);
    soundFX.playClick();
    setCopiedPrompt(true);
    window.setTimeout(() => setCopiedPrompt(false), 1800);
  };

  const handleCopyJson = () => {
    if (!previewBp) return;
    navigator.clipboard.writeText(JSON.stringify(previewBp, null, 2));
    soundFX.playClick();
    setCopiedJson(true);
    window.setTimeout(() => setCopiedJson(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 md:p-6">
      <div className="w-[min(1040px,96vw)] max-h-[90vh] bg-[#10141B] border border-amber-500/70 flex flex-col overflow-hidden text-slate-100">
        {/* Header */}
        <div className="px-4 py-3 bg-[#14181F] border-b border-[#2D3643] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <h2 className="font-display text-sm md:text-base font-bold text-amber-300">
              {language === 'id'
                ? 'Studio Generator Poligon Low-Poly Gouraud (AI Gemini + JSON)'
                : 'Low-Poly Gouraud Polygon Generator Studio (Gemini AI + JSON)'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 bg-[#0B0D10] border border-[#2D3643] hover:border-amber-400 text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-4 py-2 bg-[#0D1117] border-b border-[#2D3643] flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setTab('AI_GEMINI')}
            className={`px-3 py-1.5 text-xs font-mono-tabular border flex items-center gap-1.5 ${
              tab === 'AI_GEMINI'
                ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                : 'bg-[#14181F] text-slate-300 border-[#2D3643] hover:border-amber-400'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{language === 'id' ? '1. Generate AI Gemini (Foto / Teks)' : '1. Gemini AI (Photo / Text)'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('PASTE_JSON')}
            className={`px-3 py-1.5 text-xs font-mono-tabular border flex items-center gap-1.5 ${
              tab === 'PASTE_JSON'
                ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                : 'bg-[#14181F] text-slate-300 border-[#2D3643] hover:border-amber-400'
            }`}
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>{language === 'id' ? '2. Paste JSON AI Eksternal' : '2. Paste External AI JSON'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('SYSTEM_PROMPT')}
            className={`px-3 py-1.5 text-xs font-mono-tabular border flex items-center gap-1.5 ${
              tab === 'SYSTEM_PROMPT'
                ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                : 'bg-[#14181F] text-slate-300 border-[#2D3643] hover:border-amber-400'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{language === 'id' ? '3. System Prompt & Standar Poligon' : '3. System Prompt & Polygon Spec'}</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Column: Controls */}
          <div className="lg:col-span-7 space-y-3">
            {tab === 'AI_GEMINI' && (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-mono-tabular text-slate-300 block">
                    {language === 'id' ? 'Kategori Objek (Standar Skala Otomatis)' : 'Object Category (Auto Scale Standard)'}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {CATEGORIES.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleCategoryChange(c.id)}
                        className={`px-2.5 py-1 text-xs font-mono-tabular border ${
                          category === c.id
                            ? 'bg-sky-500/25 border-sky-400 text-sky-200 font-bold'
                            : 'bg-[#0B0D10] border-[#2D3643] text-slate-300 hover:border-amber-400'
                        }`}
                      >
                        {language === 'id' ? c.labelId : c.labelEn}
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-400 bg-[#0B0D10] border border-[#1E242E] px-2.5 py-1.5">
                    <span className="text-amber-300">{std.gridBounds}</span> · {std.targetSizeMeters}
                    <div className="text-slate-400 mt-0.5">
                      {language === 'id' ? std.notesId : std.notesEn}
                    </div>
                  </div>
                </div>

                {/* V3 Rig / Motion Kind Taxonomy Selector */}
                <div className="space-y-1.5">
                  <label className="text-xs font-mono-tabular text-slate-300 block">
                    {language === 'id'
                      ? 'Jenis Rig & Motion Engine V3 (kind)'
                      : 'V3 Rig & Motion Kind (kind)'}
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {ALL_RIG_KINDS.map((rk) => {
                      const spec = RIG_KIND_SPECS[rk];
                      const active = rigKind === rk;
                      return (
                        <button
                          key={rk}
                          type="button"
                          onClick={() => setRigKind(rk)}
                          className={`text-left px-2 py-1.5 border transition-colors ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                              : 'bg-[#0B0D10] border-[#2D3643] text-slate-300 hover:border-amber-400/60'
                          }`}
                        >
                          <div className="text-[11px] font-mono-tabular font-bold truncate">
                            {language === 'id' ? spec.labelId : spec.labelEn}
                          </div>
                          <div className="text-[9.5px] font-mono-tabular text-slate-400 truncate mt-0.5">
                            {language === 'id' ? spec.examplesId : spec.examplesEn}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-[10.5px] font-mono-tabular text-slate-400 bg-[#0B0D10] border border-[#1E242E] px-2.5 py-1.5 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>
                      kind: <strong className="text-amber-300">{rigKind}</strong>
                    </span>
                    <span>
                      {language === 'id' ? 'Gerakan' : 'Motions'}:{' '}
                      <strong className="text-emerald-300">{activeRigSpec.animations.slice(0, 6).join(', ')}{activeRigSpec.animations.length > 6 ? ` +${activeRigSpec.animations.length - 6}` : ''}</strong>
                    </span>
                    <span>
                      {language === 'id' ? 'Lampu Emissive' : 'Emissive FX'}:{' '}
                      <strong className="text-sky-300">blink / pulse / flicker / strobe / wave</strong>
                    </span>
                  </div>
                </div>

                {/* Reference Photo Dropzone */}
                <div
                  className="space-y-1.5"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingImage(true);
                  }}
                  onDragLeave={() => setIsDraggingImage(false)}
                  onDrop={handleImageDrop}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-mono-tabular text-slate-300 block">
                      {language === 'id'
                        ? 'Foto Referensi (Opsional — Langsung Ctrl+V Paste / Drag / Upload)'
                        : 'Reference Photo (Optional — Direct Ctrl+V Paste / Drag / Upload)'}
                    </label>
                    {pasteFlash && (
                      <span className="text-[11px] font-mono-tabular text-emerald-300 font-bold">
                        {language === 'id' ? '✓ Gambar ditempel!' : '✓ Image pasted!'}
                      </span>
                    )}
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleFileChange(e.target.files?.[0])}
                    className="hidden"
                  />
                  {refImageDataUrl ? (
                    <div
                      className={`flex items-center gap-3 p-2.5 bg-[#0B0D10] border transition-colors ${
                        pasteFlash ? 'border-emerald-400' : 'border-sky-500/50'
                      }`}
                    >
                      <img
                        src={refImageDataUrl}
                        alt="Reference"
                        className="w-20 h-20 object-contain bg-[#14181F] border border-[#2D3643]"
                      />
                      <div className="flex-1 text-xs font-mono-tabular text-slate-300 space-y-1">
                        <div className="text-sky-300 font-bold">
                          {language === 'id' ? 'Foto referensi siap dianalisis Gemini' : 'Reference image ready for Gemini'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {language === 'id'
                            ? 'Tekan Ctrl+V lagi kapan saja untuk mengganti foto.'
                            : 'Press Ctrl+V again anytime to replace the photo.'}
                        </div>
                        <button
                          type="button"
                          onClick={() => setRefImageDataUrl(null)}
                          className="px-2 py-1 text-[11px] bg-red-500/15 border border-red-400/50 text-red-300 flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{language === 'id' ? 'Hapus Foto' : 'Remove Image'}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className={`w-full py-3.5 px-3 bg-[#0B0D10] border border-dashed text-xs font-mono-tabular text-slate-300 flex flex-col items-center gap-1.5 transition-colors ${
                        isDraggingImage
                          ? 'border-amber-400 bg-amber-500/10 text-amber-200'
                          : 'border-[#38465A] hover:border-amber-400'
                      }`}
                    >
                      <ImagePlus className="w-5 h-5 text-amber-400" />
                      <span>
                        {language === 'id'
                          ? 'Paste gambar (Ctrl+V), seret ke sini, atau klik untuk unggah'
                          : 'Paste image (Ctrl+V), drop here, or click to upload'}
                      </span>
                    </button>
                  )}
                </div>

                {/* Text Description (also accepts direct Ctrl+V image paste & drag-drop) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-mono-tabular text-slate-300 block">
                      {language === 'id'
                        ? 'Deskripsi Objek / Catatan Tambahan'
                        : 'Object Description / Extra Notes'}
                    </label>
                    <span className="text-[11px] font-mono-tabular text-amber-400/90">
                      {language === 'id' ? 'Bisa langsung Ctrl+V gambar di sini' : 'Supports direct Ctrl+V image paste'}
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onPaste={handleImagePaste}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingImage(true);
                    }}
                    onDragLeave={() => setIsDraggingImage(false)}
                    onDrop={handleImageDrop}
                    placeholder={
                      language === 'id'
                        ? 'Ketik deskripsi ATAU langsung tekan Ctrl+V untuk tempel screenshot/gambar referensi di kotak ini...'
                        : 'Type description OR press Ctrl+V directly here to paste a reference screenshot/image...'
                    }
                    className={`w-full p-2.5 bg-[#0B0D10] border outline-none text-xs font-mono-tabular text-slate-100 transition-colors ${
                      isDraggingImage
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-[#2D3643] focus:border-amber-400'
                    }`}
                  />
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGenerateGemini}
                  className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-display font-bold text-xs border border-amber-200 flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {language === 'id'
                          ? 'Gemini sedang membentuk poligon low-poly Gouraud 3D...'
                          : 'Gemini is sculpting 3D low-poly Gouraud blueprint...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {language === 'id'
                          ? 'Generate Poligon Low-Poly dengan Gemini AI'
                          : 'Generate Low-Poly Polygon with Gemini AI'}
                      </span>
                    </>
                  )}
                </button>
              </>
            )}

            {tab === 'PASTE_JSON' && (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-300">
                  {language === 'id'
                    ? 'Tempel JSON berformat mars-poly-v3 (mendukung rigKind multi-hewan/vegetasi + emissiveAnim kedip/flicker, atau v2/v1 lama) lalu klik Pratinjau 3D.'
                    : 'Paste mars-poly-v3 JSON (supports multi-kind fauna/tree rigs + animated emissive blink/flicker, or legacy v2/v1) and click Preview 3D.'}
                </p>
                <textarea
                  rows={12}
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  placeholder='{"schemaVersion":"mars-poly-v3","id":"fau_glow_beetle","category":"fauna","rigKind":"insect_hexapod","primitives":[...]}'
                  className="w-full p-2.5 bg-[#0B0D10] border border-[#2D3643] focus:border-amber-400 outline-none text-[11px] font-mono-tabular text-emerald-300"
                />
                <button
                  type="button"
                  onClick={handleParsePastedJson}
                  className="px-4 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs border border-sky-200"
                >
                  {language === 'id' ? 'Validasi & Pratinjau 3D' : 'Validate & Preview 3D'}
                </button>
              </div>
            )}

            {tab === 'SYSTEM_PROMPT' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-slate-300">
                    {language === 'id'
                      ? 'Salin System Prompt standar di bawah ini ke AI mana pun agar hasil JSON-nya langsung kompatibel dengan Database Objek!'
                      : 'Copy this standardized System Prompt to any AI so its JSON output plugs straight into the Object Database!'}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyPrompt}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs border border-amber-200 flex items-center gap-1.5 shrink-0"
                  >
                    {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>
                      {copiedPrompt
                        ? language === 'id'
                          ? 'Tersalin!'
                          : 'Copied!'
                        : language === 'id'
                        ? 'Salin System Prompt'
                        : 'Copy System Prompt'}
                    </span>
                  </button>
                </div>

                {/* Quick Standard Reference Table */}
                <div className="bg-[#0B0D10] border border-[#2D3643] p-2.5 text-[11px] font-mono-tabular space-y-1">
                  <div className="text-amber-300 font-bold mb-1">
                    {language === 'id'
                      ? 'STANDAR SKALA POLIGON 3D (MARS-POLY-V3 · 9 RIG KIND + EMISSIVE FX):'
                      : 'STANDARD 3D POLYGON BOUNDS (MARS-POLY-V3 · 9 RIG KINDS + EMISSIVE FX):'}
                  </div>
                  {Object.values(CATEGORY_VOXEL_STANDARDS).map((s) => (
                    <div key={s.category} className="flex flex-wrap justify-between gap-2 text-slate-300 border-t border-[#1E242E] pt-1">
                      <span className="text-sky-300 uppercase w-20">{s.category}</span>
                      <span className="flex-1">{s.gridBounds}</span>
                      <span className="text-amber-300">{s.targetSizeMeters}</span>
                    </div>
                  ))}
                </div>

                <pre className="p-3 bg-[#0B0D10] border border-[#2D3643] text-[10.5px] font-mono-tabular text-slate-300 whitespace-pre-wrap max-h-[260px] overflow-y-auto select-all">
                  {EXTERNAL_AI_SYSTEM_PROMPT}
                </pre>
              </div>
            )}

            {errorMsg && (
              <div className="p-2.5 bg-red-950/50 border border-red-500/60 text-xs font-mono-tabular text-red-200">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Right Column: Live 3D Voxel Turntable Preview & Save */}
          <div className="lg:col-span-5 flex flex-col bg-[#0B0D10] border border-[#2D3643] overflow-hidden">
            <div className="px-3 py-2 bg-[#14181F] border-b border-[#2D3643] flex items-center justify-between text-xs font-mono-tabular">
              <span className="text-amber-300 font-bold">
                {language === 'id' ? 'Pratinjau 3D Langsung' : 'Live 3D Preview'}
              </span>
              {previewBp && (
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="text-[11px] text-sky-300 hover:text-sky-200 flex items-center gap-1"
                >
                  {copiedJson ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedJson ? 'OK' : 'JSON'}</span>
                </button>
              )}
            </div>

            <div className="relative flex-1 min-h-[260px] flex items-center justify-center">
              {previewBp ? (
                <>
                  <div ref={previewMountRef} className="w-full h-full min-h-[260px]" />
                  <div className="absolute bottom-2 left-2 right-2 flex items-end justify-between gap-1.5 pointer-events-none">
                    <div className="flex flex-wrap items-center gap-1 max-w-[78%] pointer-events-auto">
                      {previewAnimations.map((a) => (
                        <button
                          key={a}
                          type="button"
                          onClick={() => setPreviewAnim(a)}
                          className={`px-1.5 py-0.5 text-[10px] font-mono-tabular border ${
                            previewAnim === a
                              ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                              : 'bg-[#0B0D10]/85 text-slate-300 border-[#2D3643] hover:border-amber-400'
                          }`}
                        >
                          {a}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setAutoSpin((s) => !s)}
                      className={`px-2 py-0.5 text-[10px] font-mono-tabular border pointer-events-auto shrink-0 ${
                        autoSpin
                          ? 'bg-sky-500/25 text-sky-200 border-sky-400'
                          : 'bg-[#0B0D10]/85 text-slate-300 border-[#2D3643]'
                      }`}
                    >
                      {autoSpin ? 'Spin ON' : 'Drag 360°'}
                    </button>
                  </div>
                </>
              ) : (
                <div className="p-6 text-center text-xs font-mono-tabular text-slate-500">
                  {language === 'id'
                    ? 'Hasil generate Gemini AI atau JSON mars-poly-v3 (karakter, hewan 4/6-kaki, burung, ular, pohon, senjata bercahaya) akan tampil langsung beranimasi di sini.'
                    : 'Generated Gemini AI or pasted mars-poly-v3 assets (bipeds, quadrupeds, 6-leg insects, birds, serpents, swaying trees) will animate live here.'}
                </div>
              )}
            </div>

            {previewBp && (
              <div className="p-3 border-t border-[#2D3643] bg-[#14181F] space-y-2">
                <div className="text-xs font-mono-tabular">
                  <div className="text-amber-300 font-bold">
                    {previewBp.id} · {language === 'id' ? previewBp.nameId : previewBp.nameEn}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {previewBp.category.toUpperCase()} · kind:{' '}
                    <span className="text-sky-300">{previewRigKind}</span> · {previewBp.primitives.length} parts ·{' '}
                    {liveTrisCount} tris · {previewBp.schemaVersion}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSaveToDatabase}
                  className="w-full py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-xs border border-emerald-200"
                >
                  {language === 'id'
                    ? 'Simpan ke Database Objek & Peta 2D'
                    : 'Save to Object Database & 2D Map Editor'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
