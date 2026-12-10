import * as THREE from 'three';
import { BATTLE_ITEMS, BattleEnemyState, CONSUMABLE_LIST } from './battleSystem';
import { PolyMeshBuilder, createRigGouraudMaterials } from './gouraudPolyEngine';
import { MicroVoxelRig, createMicroVoxelRig } from './voxelObjectCatalog';
import { soundFX } from '../utils/sound';

export type LootDropPayload =
  | { kind: 'credits'; amount: number }
  | { kind: 'weapon'; weaponId: string; nameId: string; nameEn: string }
  | { kind: 'item'; itemId: string; nameId: string; nameEn: string };

interface ActiveLootDrop {
  id: string;
  payload: LootDropPayload;
  group: THREE.Group;
  visualGroup: THREE.Group;
  ringMesh: THREE.Mesh;
  rig?: MicroVoxelRig;
  extraDisposables: Array<{ dispose: () => void }>;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinY: number;
  spinTilt: number;
  age: number;
  bounces: number;
  settled: boolean;
  groundY: number;
  phase: number;
}

export interface LootDropController {
  spawnEnemyLoot: (enemyX: number, enemyZ: number, enemy: BattleEnemyState) => void;
  update: (
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    canPickup: boolean,
    onPickup: (payload: LootDropPayload) => void
  ) => void;
  getCount: () => number;
  clear: () => void;
  dispose: () => void;
}

/**
 * Builds an untextured low-poly Gouraud golden Mars Credit Coin / Chip.
 */
function buildMarsCreditCoinMesh(mats: {
  solid: THREE.MeshLambertMaterial;
  emissive: THREE.MeshLambertMaterial;
  glass: THREE.MeshLambertMaterial;
}): {
  group: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
} {
  const b = new PolyMeshBuilder();

  // Octagonal beveled gold credit disc
  b.addLathe(
    [
      { y: -0.055, rx: 0.19, rz: 0.19, color: 0xb45309 },
      { y: -0.028, rx: 0.23, rz: 0.23, color: 0xf59e0b },
      { y: 0.028, rx: 0.23, rz: 0.23, color: 0xfbbf24 },
      { y: 0.055, rx: 0.19, rz: 0.19, color: 0xd97706 },
    ],
    8,
    { capBottom: true, capTop: true, bottomCapColor: 0xb45309, topCapColor: 0xfde047 }
  );
  // Inner stamped hex ridge
  b.addLathe(
    [
      { y: -0.066, rx: 0.125, rz: 0.125, color: 0x92400e },
      { y: 0.066, rx: 0.135, rz: 0.135, color: 0xd97706 },
    ],
    6,
    { capBottom: true, capTop: true, bottomCapColor: 0x92400e, topCapColor: 0xf59e0b }
  );
  // Bright amber credit core emblem
  b.addBeveledBox(
    0,
    0,
    0,
    0.11,
    0.145,
    0.11,
    0.02,
    0xfef08a,
    0xfde047,
    0xf59e0b,
    { bucket: 'emissive' }
  );

  const built = b.buildGroup({ materials: mats, castShadow: true, receiveShadow: true });
  built.group.rotation.x = Math.PI * 0.42;

  return {
    group: built.group,
    disposables: built.meshes.map((m) => m.geometry),
  };
}

function buildFallbackLootMesh(
  mats: {
    solid: THREE.MeshLambertMaterial;
    emissive: THREE.MeshLambertMaterial;
    glass: THREE.MeshLambertMaterial;
  },
  accentHex: number,
): {
  group: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
} {
  const b = new PolyMeshBuilder();
  b.addBeveledBox(0, 0, 0, 0.34, 0.24, 0.28, 0.03, accentHex, accentHex, 0x334155);
  b.addBeveledBox(0, 0.04, 0, 0.14, 0.12, 0.14, 0.02, 0xfef08a, accentHex, accentHex, {
    bucket: 'emissive',
  });
  const built = b.buildGroup({ materials: mats, castShadow: true, receiveShadow: true });
  return {
    group: built.group,
    disposables: built.meshes.map((m) => m.geometry),
  };
}

/**
 * Physical 3D Loot Drop System:
 * - Launches defeated enemies' weapons, Mars credit coins, and field items outward in parabolic arcs.
 * - Items bounce onto terrain with metallic sound feedback, spin & glow with a subtle ground ring.
 * - Walking over ("tinggal diinjak untuk ambil") magnetically pulls & collects the loot into the player's inventory/wallet!
 */
export function createLootDropSystem(
  scene: THREE.Scene,
  getGroundY: (x: number, z: number) => number,
  isWalkable: (gx: number, gz: number) => boolean
): LootDropController {
  const root = new THREE.Group();
  scene.add(root);

  const ringGeo = new THREE.RingGeometry(0.22, 0.34, 16);
  ringGeo.rotateX(-Math.PI / 2);

  const creditRingMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const weaponRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const itemRingMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.68,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const coinMats = createRigGouraudMaterials();

  const activeDrops: ActiveLootDrop[] = [];
  let seq = 0;

  const disposeDrop = (drop: ActiveLootDrop) => {
    root.remove(drop.group);
    if (drop.rig) drop.rig.dispose();
    for (let i = 0; i < drop.extraDisposables.length; i++) {
      drop.extraDisposables[i].dispose();
    }
  };

  const spawnSingleDrop = (
    originX: number,
    originZ: number,
    angle: number,
    speed: number,
    upVel: number,
    payload: LootDropPayload
  ) => {
    // Cap total world drops so scene memory stays tidy even after dozens of battles
    if (activeDrops.length >= 42) {
      const oldest = activeDrops.shift();
      if (oldest) disposeDrop(oldest);
    }

    const group = new THREE.Group();
    const visualGroup = new THREE.Group();
    group.add(visualGroup);

    const ringMat =
      payload.kind === 'credits'
        ? creditRingMat
        : payload.kind === 'weapon'
        ? weaponRingMat
        : itemRingMat;
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.04;
    ringMesh.visible = false;
    group.add(ringMesh);

    let rig: MicroVoxelRig | undefined;
    const extraDisposables: Array<{ dispose: () => void }> = [];

    if (payload.kind === 'credits') {
      const coin = buildMarsCreditCoinMesh(coinMats);
      const coinScale = payload.amount >= 30 ? 1.15 : 0.96;
      coin.group.scale.setScalar(coinScale);
      visualGroup.add(coin.group);
      extraDisposables.push(...coin.disposables);
    } else if (payload.kind === 'weapon') {
      rig = createMicroVoxelRig(payload.weaponId);
      if (rig.voxelCount > 0) {
        rig.group.scale.setScalar(0.88);
        rig.group.rotation.z = 0.28;
        visualGroup.add(rig.group);
      } else {
        rig.dispose();
        rig = undefined;
        const crate = buildFallbackLootMesh(coinMats, 0x38bdf8);
        visualGroup.add(crate.group);
        extraDisposables.push(...crate.disposables);
      }
    } else {
      rig = createMicroVoxelRig(payload.itemId);
      if (rig.voxelCount > 0) {
        rig.group.scale.setScalar(0.76);
        visualGroup.add(rig.group);
      } else {
        rig.dispose();
        rig = undefined;
        const pouch = buildFallbackLootMesh(coinMats, 0x34d399);
        visualGroup.add(pouch.group);
        extraDisposables.push(...pouch.disposables);
      }
    }

    const startGroundY = getGroundY(originX, originZ);
    const startY = startGroundY + 0.68;
    group.position.set(originX, startY, originZ);
    root.add(group);

    activeDrops.push({
      id: `loot_${++seq}`,
      payload,
      group,
      visualGroup,
      ringMesh,
      rig,
      extraDisposables,
      x: originX,
      y: startY,
      z: originZ,
      vx: Math.cos(angle) * speed,
      vy: upVel,
      vz: Math.sin(angle) * speed,
      spinY: (Math.random() > 0.5 ? 1 : -1) * (4.2 + Math.random() * 3.4),
      spinTilt: (Math.random() - 0.5) * 4.5,
      age: 0,
      bounces: 0,
      settled: false,
      groundY: startGroundY,
      phase: Math.random() * Math.PI * 2,
    });
  };

  const spawnEnemyLoot = (enemyX: number, enemyZ: number, enemy: BattleEnemyState) => {
    const payloads: LootDropPayload[] = [];

    // 1. Enemy's equipped weapon (always ejects real carried weapons!)
    const weaponDef = BATTLE_ITEMS[enemy.weaponId];
    if (
      weaponDef &&
      weaponDef.category === 'weapon' &&
      weaponDef.id !== 'wpn_fists' &&
      weaponDef.id !== 'wpn_thrown_rock'
    ) {
      payloads.push({
        kind: 'weapon',
        weaponId: weaponDef.id,
        nameId: weaponDef.nameId,
        nameEn: weaponDef.nameEn,
      });
    } else if (CONSUMABLE_LIST.length > 0) {
      // Fauna / unarmed enemies drop a useful field consumable from the active project
      const bonusPool = CONSUMABLE_LIST;
      const picked = bonusPool[Math.floor(Math.random() * bonusPool.length)];
      if (picked) {
        payloads.push({
          kind: 'item',
          itemId: picked.id,
          nameId: picked.nameId,
          nameEn: picked.nameEn,
        });
      }
    }

    // 2. Mars Credit Coins (split total bounty into 2-4 scattered coins that fly outward!)
    const totalCredits = Math.max(25, Math.round(30 + enemy.maxHp * 0.85));
    const coinCount = enemy.maxHp >= 75 ? 4 : enemy.maxHp >= 50 ? 3 : 2;
    let remaining = totalCredits;
    for (let i = 0; i < coinCount; i++) {
      const share =
        i === coinCount - 1
          ? remaining
          : Math.max(8, Math.round((remaining / (coinCount - i)) * (0.8 + Math.random() * 0.4)));
      remaining = Math.max(0, remaining - share);
      if (share > 0) {
        payloads.push({ kind: 'credits', amount: share });
      }
    }

    // Launch all drops outward in a clean radial burst
    const baseAngle = Math.random() * Math.PI * 2;
    const count = payloads.length;
    for (let i = 0; i < count; i++) {
      const p = payloads[i];
      const angle = baseAngle + (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const horizSpeed = p.kind === 'weapon' ? 2.15 + Math.random() * 0.8 : 2.35 + Math.random() * 1.25;
      const upVel = p.kind === 'weapon' ? 4.4 + Math.random() * 0.7 : 3.9 + Math.random() * 1.1;
      spawnSingleDrop(enemyX, enemyZ, angle, horizSpeed, upVel, p);
    }
  };

  const update = (
    dt: number,
    elapsed: number,
    playerX: number,
    playerZ: number,
    canPickup: boolean,
    onPickup: (payload: LootDropPayload) => void
  ) => {
    const gravity = -15.5;

    for (let i = activeDrops.length - 1; i >= 0; i--) {
      const drop = activeDrops[i];
      drop.age += dt;

      if (!drop.settled) {
        drop.vy += gravity * dt;
        const candX = drop.x + drop.vx * dt;
        const candZ = drop.z + drop.vz * dt;

        // Bounce horizontally off impassable walls/cliffs so loot never lands out of reach
        if (isWalkable(Math.round(candX), Math.round(drop.z))) {
          drop.x = candX;
        } else {
          drop.vx *= -0.45;
        }
        if (isWalkable(Math.round(drop.x), Math.round(candZ))) {
          drop.z = candZ;
        } else {
          drop.vz *= -0.45;
        }

        drop.groundY = getGroundY(drop.x, drop.z);
        const restOffset = drop.payload.kind === 'credits' ? 0.22 : 0.28;
        drop.y += drop.vy * dt;

        if (drop.y <= drop.groundY + restOffset) {
          drop.y = drop.groundY + restOffset;
          if (drop.bounces === 0) {
            soundFX.playLootDrop(drop.payload.kind !== 'credits');
          }
          drop.bounces++;

          if (Math.abs(drop.vy) > 1.35 && drop.bounces < 3) {
            drop.vy = -drop.vy * 0.42;
            drop.vx *= 0.56;
            drop.vz *= 0.56;
            drop.spinY *= 0.65;
          } else {
            drop.vy = 0;
            drop.vx = 0;
            drop.vz = 0;
            drop.settled = true;
            drop.ringMesh.visible = true;
            drop.visualGroup.rotation.x = 0;
          }
        } else {
          drop.visualGroup.rotation.y += drop.spinY * dt;
          drop.visualGroup.rotation.x += drop.spinTilt * dt;
        }

        drop.group.position.set(drop.x, drop.groundY, drop.z);
        drop.visualGroup.position.set(0, Math.max(0.18, drop.y - drop.groundY), 0);
      } else {
        // Gentle floating hover & spin + subtle pulsing beacon ring on ground
        const hover = 0.24 + Math.sin(elapsed * 3.4 + drop.phase) * 0.08;
        drop.visualGroup.position.set(0, hover, 0);
        drop.visualGroup.rotation.y += (drop.payload.kind === 'credits' ? 2.4 : 1.55) * dt;

        const pulse = 0.92 + Math.sin(elapsed * 4.5 + drop.phase) * 0.14;
        drop.ringMesh.scale.setScalar(pulse);
        drop.group.position.set(drop.x, drop.groundY, drop.z);
      }

      // Walk-over pickup ("tinggal diinjak untuk ambil") — activates right after initial toss!
      if (canPickup && drop.age > 0.42) {
        const dx = playerX - drop.x;
        const dz = playerZ - drop.z;
        const dist = Math.hypot(dx, dz);

        if (dist <= 1.75) {
          // Smooth magnetic pull into the player's boots/pack when stepping close
          const pull = Math.min(1, dt * (dist < 1.0 ? 15 : 8.5));
          drop.x += dx * pull;
          drop.z += dz * pull;
          drop.groundY = getGroundY(drop.x, drop.z);
          drop.group.position.set(drop.x, drop.groundY, drop.z);
          drop.visualGroup.position.y = THREE.MathUtils.lerp(drop.visualGroup.position.y, 0.55, pull);
        }

        if (dist <= 0.88) {
          const collected = drop.payload;
          disposeDrop(drop);
          activeDrops.splice(i, 1);
          onPickup(collected);
        }
      }
    }
  };

  return {
    spawnEnemyLoot,
    update,
    getCount: () => activeDrops.length,
    clear() {
      while (activeDrops.length > 0) {
        const drop = activeDrops.pop();
        if (drop) disposeDrop(drop);
      }
    },
    dispose() {
      while (activeDrops.length > 0) {
        const drop = activeDrops.pop();
        if (drop) disposeDrop(drop);
      }
      ringGeo.dispose();
      creditRingMat.dispose();
      weaponRingMat.dispose();
      itemRingMat.dispose();
      coinMats.solid.dispose();
      coinMats.emissive.dispose();
      coinMats.glass.dispose();
      scene.remove(root);
    },
  };
}
