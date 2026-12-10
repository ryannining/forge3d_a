import * as THREE from 'three';
import { OBJECT_DATABASE, ObjectAnimId, createMicroVoxelRig } from './voxelObjectCatalog';

export const ATLAS_COLS = 8; // 8 directional angles (0, 45, 90, 135, 180, 225, 270, 315 deg)
export const ATLAS_ROWS = 9; // 0-1: Idle, 2-4: Walk, 5: Battle Aim, 6: Battle Fire, 7: Battle Slash, 8: Battle Throw
export const CELL_SIZE = 128;

export interface BakedCharacterAtlas {
  objectId: string;
  renderTarget: THREE.WebGLRenderTarget;
  texture: THREE.Texture;
  width: number;
  height: number;
  dispose: () => void;
}

const FRAME_POSES: { anim: ObjectAnimId; time: number }[] = [
  { anim: 'idle', time: 0.0 },
  { anim: 'idle', time: 0.65 },
  { anim: 'walk', time: 0.21 }, // stride left
  { anim: 'walk', time: 0.0 },  // passing
  { anim: 'walk', time: 0.63 }, // stride right
  { anim: 'battle_aim', time: 0.0 },   // row 5: combat aiming stance
  { anim: 'battle_fire', time: 0.0 },  // row 6: firing recoil pose
  { anim: 'battle_slash', time: 0.0 }, // row 7: melee electric sword slash lunge
  { anim: 'battle_throw', time: 0.0 }, // row 8: overhand throwing release stance
];

export function bakeVoxelCharacterAtlas(
  renderer: THREE.WebGLRenderer,
  objectId: string
): BakedCharacterAtlas {
  const width = ATLAS_COLS * CELL_SIZE;
  const height = ATLAS_ROWS * CELL_SIZE;

  const rt = new THREE.WebGLRenderTarget(width, height, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
  });
  rt.texture.generateMipmaps = false;
  // WebGLRenderTarget stores linear working-space values directly — do NOT mark as SRGBColorSpace,
  // otherwise Three.js applies a second pow(2.2) gamma decode and crushes character sprites dark!
  rt.texture.colorSpace = THREE.NoColorSpace;
  rt.texture.repeat.set(1 / ATLAS_COLS, 1 / ATLAS_ROWS);

  const bakeScene = new THREE.Scene();
  // Crisp balanced 3D studio rig so every voxel bevel, visor & suit color reads vibrantly from all 8 angles
  const hemi = new THREE.HemisphereLight(0xffffff, 0x6b564e, 1.38);
  const key = new THREE.DirectionalLight(0xfff1dc, 1.55);
  key.position.set(2.8, 5.2, 4.2);
  const rim = new THREE.DirectionalLight(0xbfdfff, 0.55);
  rim.position.set(-3.4, 2.4, -2.6);
  bakeScene.add(hemi, key, rim);

  const meta = OBJECT_DATABASE.find((m) => m.id === objectId);
  const isFauna = meta?.category === 'fauna';
  const moveAnim: ObjectAnimId =
    meta?.animations.includes('hop')
      ? 'hop'
      : meta?.animations.includes('slither')
      ? 'slither'
      : 'walk';

  const rig = createMicroVoxelRig(objectId);
  bakeScene.add(rig.group);

  // Measure actual rig bounding box so feet (min.y) ALWAYS sit cleanly above bottom edge
  rig.animate('idle', 0);
  rig.group.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(rig.group);
  const centerY = (bbox.min.y + bbox.max.y) * 0.5;
  const rigHeight = Math.max(0.5, bbox.max.y - bbox.min.y);
  const rigWidth = Math.max(bbox.max.x - bbox.min.x, bbox.max.z - bbox.min.z, rigHeight);

  const halfSpan = Math.max(rigHeight * 0.64, rigWidth * 0.62);
  const bakeCam = new THREE.OrthographicCamera(
    -halfSpan,
    halfSpan,
    halfSpan * 1.06,
    -halfSpan * 0.94,
    0.1,
    20
  );
  bakeCam.position.set(0, centerY + (isFauna ? 1.85 : 1.75), 3.6);
  bakeCam.lookAt(0, centerY, 0);

  const prevTarget = renderer.getRenderTarget();
  const prevClearColor = new THREE.Color();
  renderer.getClearColor(prevClearColor);
  const prevClearAlpha = renderer.getClearAlpha();
  const prevToneMapping = renderer.toneMapping;
  const prevAutoClear = renderer.autoClear;
  const prevViewport = new THREE.Vector4();
  const prevScissor = new THREE.Vector4();
  const prevScissorTest = renderer.getScissorTest();
  renderer.getViewport(prevViewport);
  renderer.getScissor(prevScissor);

  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  renderer.setRenderTarget(rt);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, width, height);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, true, true);

  renderer.setScissorTest(true);
  for (let row = 0; row < ATLAS_ROWS; row++) {
    const pose = FRAME_POSES[row];
    const activeAnim: ObjectAnimId =
      row >= 5 ? (isFauna ? moveAnim : pose.anim) : row >= 2 ? moveAnim : 'idle';
    rig.animate(activeAnim, pose.time);
    for (let col = 0; col < ATLAS_COLS; col++) {
      rig.group.rotation.y = col * (Math.PI / 4);
      const vx = col * CELL_SIZE;
      const vy = row * CELL_SIZE;
      renderer.setViewport(vx, vy, CELL_SIZE, CELL_SIZE);
      renderer.setScissor(vx, vy, CELL_SIZE, CELL_SIZE);
      renderer.clearDepth();
      renderer.render(bakeScene, bakeCam);
    }
  }

  renderer.setRenderTarget(prevTarget);
  renderer.setViewport(prevViewport);
  renderer.setScissor(prevScissor);
  renderer.setScissorTest(prevScissorTest);
  renderer.setClearColor(prevClearColor, prevClearAlpha);
  renderer.toneMapping = prevToneMapping;
  renderer.autoClear = prevAutoClear;

  rig.dispose();

  return {
    objectId,
    renderTarget: rt,
    texture: rt.texture,
    width,
    height,
    dispose: () => {
      rt.dispose();
    },
  };
}

export function renderAtlasSnapshotToCanvas(
  renderer: THREE.WebGLRenderer,
  atlas: BakedCharacterAtlas,
  targetCanvas: HTMLCanvasElement
) {
  const { width, height, renderTarget } = atlas;
  const pixels = new Uint8Array(width * height * 4);
  renderer.readRenderTargetPixels(renderTarget, 0, 0, width, height, pixels);

  targetCanvas.width = width;
  targetCanvas.height = height;
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const imgData = ctx.createImageData(width, height);
  const toSrgb = (v: number) => Math.min(255, Math.round(Math.pow(v / 255, 1 / 2.2) * 255));

  for (let y = 0; y < height; y++) {
    const srcY = height - 1 - y;
    for (let x = 0; x < width; x++) {
      const srcIdx = (srcY * width + x) * 4;
      const dstIdx = (y * width + x) * 4;
      imgData.data[dstIdx] = toSrgb(pixels[srcIdx]);
      imgData.data[dstIdx + 1] = toSrgb(pixels[srcIdx + 1]);
      imgData.data[dstIdx + 2] = toSrgb(pixels[srcIdx + 2]);
      imgData.data[dstIdx + 3] = pixels[srcIdx + 3];
    }
  }
  ctx.putImageData(imgData, 0, 0);
}
