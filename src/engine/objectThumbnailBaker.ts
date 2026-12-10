import * as THREE from 'three';
import { PolyMeshBuilder, createRigGouraudMaterials } from './gouraudPolyEngine';
import { OBJECT_DATABASE, createMicroVoxelRig, hasProjectAsset } from './voxelObjectCatalog';

export type RawMaterialModelId =
  | 'mat_scrap_alloy'
  | 'mat_copper_coil'
  | 'mat_ceramic_plate'
  | 'mat_silica_crystal'
  | 'mat_plasma_core'
  | 'mat_bio_fiber';

const THUMB_SIZE = 192;
const thumbCache = new Map<string, string>();

let sharedRenderer: THREE.WebGLRenderer | null = null;
let sharedScene: THREE.Scene | null = null;
let sharedCamera: THREE.OrthographicCamera | null = null;

function ensureBakeStudio() {
  if (sharedRenderer && sharedScene && sharedCamera) {
    return { renderer: sharedRenderer, scene: sharedScene, camera: sharedCamera };
  }

  const canvas = document.createElement('canvas');
  canvas.width = THUMB_SIZE;
  canvas.height = THUMB_SIZE;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'default',
  });
  renderer.setSize(THUMB_SIZE, THUMB_SIZE, false);
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xf8fafc, 0x5c463a, 1.45);
  const key = new THREE.DirectionalLight(0xfff1dc, 1.75);
  key.position.set(3.2, 5.4, 4.4);
  const rim = new THREE.DirectionalLight(0x7dd3fc, 0.8);
  rim.position.set(-3.8, 2.6, -3.2);
  scene.add(hemi, key, rim);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 30);

  sharedRenderer = renderer;
  sharedScene = scene;
  sharedCamera = camera;
  return { renderer, scene, camera };
}

/**
 * Builds untextured low-poly Gouraud 3D props for the 6 raw crafting materials
 * so every material in Scrap & Craft tabs shares the exact same 3D-baked art style.
 */
function buildRawMaterialMesh(matId: RawMaterialModelId): {
  group: THREE.Group;
  dispose: () => void;
} {
  const b = new PolyMeshBuilder();

  if (matId === 'mat_scrap_alloy') {
    // Layered beveled titanium/steel alloy ingots & bracket plate
    b.addBeveledBox(0, 0.12, 0, 0.72, 0.16, 0.44, 0.03, 0xcbd5e1, 0x94a3b8, 0x475569);
    b.addBeveledBox(-0.12, 0.27, 0.05, 0.44, 0.14, 0.32, 0.03, 0xe2e8f0, 0x94a3b8, 0x64748b, {
      rotY: 0.22,
    });
    b.addBeveledBox(0.2, 0.24, -0.06, 0.22, 0.12, 0.22, 0.02, 0xf59e0b, 0xd97706, 0x78350f, {
      rotY: -0.3,
    });
  } else if (matId === 'mat_copper_coil') {
    // Spool of wound copper wire with central steel shaft
    b.addLathe(
      [
        { y: 0.0, rx: 0.34, rz: 0.34, color: 0x475569 },
        { y: 0.07, rx: 0.34, rz: 0.34, color: 0x64748b },
        { y: 0.08, rx: 0.26, rz: 0.26, color: 0xb45309 },
        { y: 0.22, rx: 0.28, rz: 0.28, color: 0xea580c },
        { y: 0.36, rx: 0.28, rz: 0.28, color: 0xf97316 },
        { y: 0.48, rx: 0.26, rz: 0.26, color: 0xc2410c },
        { y: 0.5, rx: 0.34, rz: 0.34, color: 0x64748b },
        { y: 0.56, rx: 0.34, rz: 0.34, color: 0x94a3b8 },
      ],
      10,
      { capBottom: true, capTop: true, bottomCapColor: 0x334155, topCapColor: 0x94a3b8 }
    );
    b.addLathe(
      [
        { y: 0.56, rx: 0.1, rz: 0.1, color: 0xcbd5e1 },
        { y: 0.68, rx: 0.08, rz: 0.08, color: 0xf1f5f9 },
      ],
      8,
      { capTop: true, topCapColor: 0xf8fafc }
    );
  } else if (matId === 'mat_ceramic_plate') {
    // Angled thermal ceramic armor tile with amber hazard corner strip
    b.addBeveledBox(0, 0.16, 0, 0.72, 0.18, 0.62, 0.04, 0xf1f5f9, 0xcbd5e1, 0x64748b, {
      rotZ: 0.18,
    });
    b.addBeveledBox(0.02, 0.26, 0.02, 0.48, 0.08, 0.38, 0.02, 0xe2e8f0, 0x94a3b8, 0x475569, {
      rotZ: 0.18,
    });
    b.addBeveledBox(-0.22, 0.26, 0.18, 0.16, 0.07, 0.12, 0.01, 0xfbbf24, 0xf59e0b, 0xb45309, {
      rotZ: 0.18,
    });
  } else if (matId === 'mat_silica_crystal') {
    // Cluster of glowing cyan Mars silica crystal spires
    b.addLathe(
      [
        { y: 0.0, rx: 0.18, rz: 0.18, color: 0x0369a1 },
        { y: 0.48, rx: 0.16, rz: 0.16, color: 0x38bdf8 },
        { y: 0.78, rx: 0.01, rz: 0.01, color: 0xe0f2fe },
      ],
      6,
      { capBottom: true, bottomCapColor: 0x0c4a6e, bucket: 'emissive' }
    );
    b.addBeveledBox(-0.2, 0.22, 0.1, 0.18, 0.44, 0.18, 0.03, 0xbae6fd, 0x0ea5e9, 0x0369a1, {
      rotZ: 0.34,
      rotX: 0.18,
      bucket: 'emissive',
    });
    b.addBeveledBox(0.22, 0.18, -0.08, 0.16, 0.36, 0.16, 0.03, 0x7dd3fc, 0x0284c7, 0x0c4a6e, {
      rotZ: -0.38,
      rotX: -0.15,
      bucket: 'emissive',
    });
    b.addLathe(
      [
        { y: -0.06, rx: 0.34, rz: 0.32, color: 0x7c2d12 },
        { y: 0.06, rx: 0.26, rz: 0.24, color: 0x9a3412 },
      ],
      7,
      { capBottom: true, capTop: true, bottomCapColor: 0x451a03, topCapColor: 0x7c2d12 }
    );
  } else if (matId === 'mat_plasma_core') {
    // Cylindrical high-energy plasma canister with glowing cyan core
    b.addLathe(
      [
        { y: 0.0, rx: 0.24, rz: 0.24, color: 0x334155 },
        { y: 0.12, rx: 0.26, rz: 0.26, color: 0x475569 },
      ],
      8,
      { capBottom: true, capTop: true, bottomCapColor: 0x1e293b, topCapColor: 0x64748b }
    );
    b.addLathe(
      [
        { y: 0.12, rx: 0.19, rz: 0.19, color: 0x0ea5e9 },
        { y: 0.36, rx: 0.21, rz: 0.21, color: 0x38bdf8 },
        { y: 0.52, rx: 0.19, rz: 0.19, color: 0x7dd3fc },
      ],
      8,
      { bucket: 'emissive' }
    );
    b.addLathe(
      [
        { y: 0.52, rx: 0.26, rz: 0.26, color: 0x475569 },
        { y: 0.64, rx: 0.22, rz: 0.22, color: 0x94a3b8 },
      ],
      8,
      { capBottom: true, capTop: true, bottomCapColor: 0x334155, topCapColor: 0xcbd5e1 }
    );
  } else {
    // mat_bio_fiber: Emerald bio-med synthesis pouch / herb capsule
    b.addBeveledBox(0, 0.22, 0, 0.54, 0.32, 0.42, 0.06, 0x34d399, 0x10b981, 0x047857);
    b.addBeveledBox(0, 0.38, 0, 0.22, 0.06, 0.08, 0.01, 0xf8fafc, 0xe2e8f0, 0xcbd5e1);
    b.addBeveledBox(0, 0.38, 0, 0.08, 0.06, 0.22, 0.01, 0xf8fafc, 0xe2e8f0, 0xcbd5e1);
  }

  const mats = createRigGouraudMaterials();
  const built = b.buildGroup({ materials: mats, castShadow: false, receiveShadow: false });
  return {
    group: built.group,
    dispose() {
      built.meshes.forEach((m) => m.geometry.dispose());
      mats.solid.dispose();
      mats.emissive.dispose();
      mats.glass.dispose();
    },
  };
}

/**
 * Synchronously bakes a crisp 2D PNG Data URL thumbnail directly from a real 3D low-poly model
 * (characters, weapons, items, props, or raw crafting materials) and caches it permanently.
 */
export function getBakedObjectThumbnail(objectId: string): string | null {
  if (typeof document === 'undefined') return null;
  const cached = thumbCache.get(objectId);
  if (cached) return cached;

  try {
    const isMaterial = objectId.startsWith('mat_');
    if (!isMaterial && !hasProjectAsset(objectId)) return null;
    const { renderer, scene, camera } = ensureBakeStudio();
    const meta = OBJECT_DATABASE.find((m) => m.id === objectId);
    const category = isMaterial ? 'item' : meta?.category ?? 'item';

    let targetGroup: THREE.Group;
    let cleanup: () => void;

    if (isMaterial) {
      const matProp = buildRawMaterialMesh(objectId as RawMaterialModelId);
      targetGroup = matProp.group;
      cleanup = matProp.dispose;
    } else {
      const rig = createMicroVoxelRig(objectId);
      if (rig.voxelCount === 0) {
        rig.dispose();
        return null;
      }
      rig.animate('idle', 0.15);
      targetGroup = rig.group;
      cleanup = () => rig.dispose();
    }

    const holder = new THREE.Group();
    holder.add(targetGroup);

    // Ideal studio presentation angle per object category
    if (category === 'character') {
      targetGroup.rotation.set(0, 0.42, 0);
    } else if (category === 'weapon') {
      targetGroup.rotation.set(0.18, 1.18, -0.14);
    } else if (category === 'fauna') {
      targetGroup.rotation.set(0, 0.65, 0);
    } else {
      targetGroup.rotation.set(0.12, 0.58, 0);
    }

    scene.add(holder);
    holder.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(holder);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.35);
    const pad = category === 'character' ? 0.66 : category === 'weapon' ? 0.68 : 0.72;
    const halfSpan = maxDim * pad;

    camera.left = -halfSpan;
    camera.right = halfSpan;
    camera.top = halfSpan;
    camera.bottom = -halfSpan;
    camera.near = 0.05;
    camera.far = Math.max(45, maxDim * 8 + 12);
    camera.updateProjectionMatrix();

    const camYOffset =
      category === 'character'
        ? maxDim * 0.22
        : category === 'weapon'
        ? maxDim * 0.32
        : category === 'building'
        ? maxDim * 0.72
        : maxDim * 0.55;
    camera.position.set(center.x, center.y + camYOffset, center.z + maxDim * 2.6 + 2.0);
    camera.lookAt(center.x, center.y, center.z);

    renderer.clear(true, true, true);
    renderer.render(scene, camera);

    const dataUrl = renderer.domElement.toDataURL('image/png');
    scene.remove(holder);
    cleanup();

    thumbCache.set(objectId, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}

const imageCache = new Map<string, HTMLImageElement>();

/**
 * Clears cached thumbnails when a custom Studio model is replaced/edited.
 */
export function invalidateBakedThumbnail(objectId?: string): void {
  if (objectId) {
    thumbCache.delete(objectId);
    imageCache.delete(objectId);
  } else {
    thumbCache.clear();
    imageCache.clear();
  }
}

/**
 * Returns a cached HTMLImageElement decoded from the 3D-baked PNG thumbnail
 * for instant rendering on 2D HTML5 Canvas maps (WorldMapEditor2D).
 */
export function getBakedObjectImage(
  objectId: string,
  onReady?: () => void
): HTMLImageElement | null {
  if (typeof window === 'undefined') return null;
  const existing = imageCache.get(objectId);
  if (existing) {
    return existing.complete && existing.naturalWidth > 0 ? existing : null;
  }
  const url = getBakedObjectThumbnail(objectId);
  if (!url) return null;
  const img = new Image();
  imageCache.set(objectId, img);
  img.onload = () => {
    onReady?.();
  };
  img.src = url;
  return img.complete && img.naturalWidth > 0 ? img : null;
}

