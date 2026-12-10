import * as THREE from 'three';
import { BattleEnemyState, WeaponDef } from './battleSystem';

interface TransientEffect {
  mesh: THREE.Object3D;
  age: number;
  duration: number;
  kind: 'beam' | 'muzzle' | 'rocket' | 'thrown_rock' | 'thrown_grenade' | 'rock_debris' | 'explosion' | 'slash' | 'heal';
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  maxScale: number;
  arcHeight?: number;
  velocity?: THREE.Vector3;
  materials: THREE.MeshBasicMaterial[];
}

export interface BattleVfxController {
  updateIndicators: (
    battleActive: boolean,
    activePos: { x: number; y: number; z: number } | null,
    activeColor: number,
    showMoveRing: boolean,
    moveRadius: number,
    showAttackRing: boolean,
    attackRadius: number,
    enemies: BattleEnemyState[],
    playerX: number,
    playerZ: number,
    playerWeaponRange: number,
    getSurfaceY: (wx: number, wz: number) => number,
    elapsed: number
  ) => void;
  spawnAttackVfx: (
    muzzleX: number,
    muzzleY: number,
    muzzleZ: number,
    toX: number,
    toY: number,
    toZ: number,
    weapon: WeaponDef
  ) => void;
  spawnHealVfx: (x: number, y: number, z: number) => void;
  tick: (dt: number) => void;
  dispose: () => void;
}

export function createBattleVfxController(scene: THREE.Scene): BattleVfxController {
  const root = new THREE.Group();
  scene.add(root);

  const ringGeo = new THREE.RingGeometry(0.42, 0.56, 24);
  ringGeo.rotateX(-Math.PI / 2);

  const rangeRingGeo = new THREE.RingGeometry(0.95, 1.0, 48);
  rangeRingGeo.rotateX(-Math.PI / 2);

  const activeUnitMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const activeUnitRing = new THREE.Mesh(ringGeo, activeUnitMat);
  activeUnitRing.visible = false;
  root.add(activeUnitRing);

  const moveRangeMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const moveRangeRing = new THREE.Mesh(rangeRingGeo, moveRangeMat);
  moveRangeRing.visible = false;
  root.add(moveRangeRing);

  const attackRangeMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const attackRangeRing = new THREE.Mesh(rangeRingGeo, attackRangeMat);
  attackRangeRing.visible = false;
  root.add(attackRangeRing);

  // Reusable enemy target highlight rings (up to 6 enemies)
  const enemyRings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    root.add(mesh);
    enemyRings.push({ mesh, mat });
  }

  // Shared VFX geometries (laser core + glow sheath, muzzle flash burst, rocket, blast, electric slash arcs)
  const beamOuterGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 6);
  beamOuterGeo.rotateX(Math.PI / 2);
  const beamCoreGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 6);
  beamCoreGeo.rotateX(Math.PI / 2);
  const muzzleFlashGeo = new THREE.OctahedronGeometry(0.18, 0);
  const rocketGeo = new THREE.SphereGeometry(0.14, 8, 8);
  const blastRingGeo = new THREE.RingGeometry(0.35, 1.0, 28);
  blastRingGeo.rotateX(-Math.PI / 2);
  const slashOuterGeo = new THREE.RingGeometry(0.55, 1.05, 22, 1, -Math.PI * 0.65, Math.PI * 1.3);
  slashOuterGeo.rotateX(-Math.PI / 2);
  const slashInnerGeo = new THREE.RingGeometry(0.72, 0.92, 22, 1, -Math.PI * 0.55, Math.PI * 1.1);
  slashInnerGeo.rotateX(-Math.PI / 2);
  const rockGeo = new THREE.DodecahedronGeometry(0.21, 0);
  const debrisGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  const grenadeBodyGeo = new THREE.CylinderGeometry(0.1, 0.11, 0.24, 7);
  const grenadeCapGeo = new THREE.BoxGeometry(0.12, 0.08, 0.12);

  const effects: TransientEffect[] = [];

  const spawnRockDebrisBurst = (x: number, y: number, z: number, color: number) => {
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
      const spd = 1.4 + Math.random() * 1.8;
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? color : 0x7c341d,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(debrisGeo, mat);
      mesh.position.set(x, y + 0.18, z);
      root.add(mesh);
      effects.push({
        mesh,
        age: 0,
        duration: 0.42 + Math.random() * 0.14,
        kind: 'rock_debris',
        startPos: new THREE.Vector3(x, y + 0.18, z),
        endPos: new THREE.Vector3(x, y, z),
        maxScale: 0.9 + Math.random() * 0.5,
        velocity: new THREE.Vector3(Math.cos(ang) * spd, 2.4 + Math.random() * 1.5, Math.sin(ang) * spd),
        materials: [mat],
      });
    }
  };

  const spawnMuzzleFlash = (x: number, y: number, z: number, color: number) => {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);

    const outerMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      depthWrite: false,
    });

    const outer = new THREE.Mesh(muzzleFlashGeo, outerMat);
    outer.scale.set(1.25, 0.9, 1.55);
    const core = new THREE.Mesh(muzzleFlashGeo, coreMat);
    core.scale.setScalar(0.65);
    grp.add(outer, core);
    root.add(grp);

    effects.push({
      mesh: grp,
      age: 0,
      duration: 0.16,
      kind: 'muzzle',
      startPos: new THREE.Vector3(x, y, z),
      endPos: new THREE.Vector3(x, y, z),
      maxScale: 1.5,
      materials: [outerMat, coreMat],
    });
  };

  const spawnExplosion = (x: number, y: number, z: number, radius: number, color: number) => {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(blastRingGeo, mat);
    mesh.position.set(x, y + 0.16, z);
    mesh.scale.setScalar(0.25);
    root.add(mesh);
    effects.push({
      mesh,
      age: 0,
      duration: 0.45,
      kind: 'explosion',
      startPos: new THREE.Vector3(x, y + 0.16, z),
      endPos: new THREE.Vector3(x, y + 0.16, z),
      maxScale: Math.max(1.2, radius),
      materials: [mat],
    });
  };

  return {
    updateIndicators(
      battleActive,
      activePos,
      activeColor,
      showMoveRing,
      moveRadius,
      showAttackRing,
      attackRadius,
      enemies,
      playerX,
      playerZ,
      playerWeaponRange,
      getSurfaceY,
      elapsed
    ) {
      if (!battleActive) {
        activeUnitRing.visible = false;
        moveRangeRing.visible = false;
        attackRangeRing.visible = false;
        enemyRings.forEach((r) => {
          r.mesh.visible = false;
        });
        return;
      }

      const pulse = 1 + Math.sin(elapsed * 5.2) * 0.08;

      if (activePos) {
        activeUnitRing.visible = true;
        activeUnitRing.position.set(activePos.x, activePos.y + 0.06, activePos.z);
        activeUnitRing.scale.setScalar(pulse);
        activeUnitMat.color.setHex(activeColor);
      } else {
        activeUnitRing.visible = false;
      }

      if (showMoveRing && activePos && moveRadius > 0.4) {
        moveRangeRing.visible = true;
        moveRangeRing.position.set(activePos.x, activePos.y + 0.05, activePos.z);
        moveRangeRing.scale.setScalar(moveRadius);
      } else {
        moveRangeRing.visible = false;
      }

      if (showAttackRing && activePos && attackRadius > 0.4) {
        attackRangeRing.visible = true;
        attackRangeRing.position.set(activePos.x, activePos.y + 0.055, activePos.z);
        attackRangeRing.scale.setScalar(attackRadius);
      } else {
        attackRangeRing.visible = false;
      }

      for (let i = 0; i < enemyRings.length; i++) {
        const ring = enemyRings[i];
        const enemy = enemies[i];
        if (!enemy || !enemy.alive) {
          ring.mesh.visible = false;
          continue;
        }
        const ey = getSurfaceY(enemy.x, enemy.z);
        const dist = Math.hypot(enemy.x - playerX, enemy.z - playerZ);
        const inRange = dist <= playerWeaponRange + 0.35;
        ring.mesh.visible = true;
        ring.mesh.position.set(enemy.x, ey + 0.055, enemy.z);
        ring.mesh.scale.setScalar(inRange ? 1.05 * pulse : 0.9);
        ring.mat.color.setHex(inRange ? 0xf97316 : 0xef4444);
        ring.mat.opacity = inRange ? 0.92 : 0.45;
      }
    },

    spawnAttackVfx(muzzleX, muzzleY, muzzleZ, toX, toY, toZ, weapon) {
      const start = new THREE.Vector3(muzzleX, muzzleY, muzzleZ);
      const end = new THREE.Vector3(toX, toY + 0.72, toZ);

      if (weapon.kind === 'melee') {
        // Dramatic dual-layer glowing electric sword slash arc sweeping across the target!
        const grp = new THREE.Group();
        const midX = (muzzleX + toX) * 0.5;
        const midZ = (muzzleZ + toZ) * 0.5;
        grp.position.set(midX, Math.max(muzzleY, toY + 0.62), midZ);
        grp.rotation.y = Math.atan2(toX - muzzleX, toZ - muzzleZ) - 0.6;
        grp.rotation.z = 0.22;

        const outerMat = new THREE.MeshBasicMaterial({
          color: weapon.vfxColor,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const innerMat = new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.98,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        grp.add(new THREE.Mesh(slashOuterGeo, outerMat), new THREE.Mesh(slashInnerGeo, innerMat));
        root.add(grp);
        effects.push({
          mesh: grp,
          age: 0,
          duration: 0.34,
          kind: 'slash',
          startPos: start,
          endPos: end,
          maxScale: 1.55,
          materials: [outerMat, innerMat],
        });
        spawnExplosion(toX, toY + 0.35, toZ, 0.85, weapon.vfxColor);
        return;
      }

      if (weapon.kind === 'throw') {
        // High-arc parabolic thrown rock or grenade — NO gun muzzle flash or laser beam!
        const dist = Math.max(0.5, start.distanceTo(end));
        const arcHeight = Math.min(2.75, 1.15 + dist * 0.24);
        const flightDuration = Math.min(0.62, Math.max(0.36, 0.26 + dist * 0.042));
        const isGrenade = weapon.projectileStyle === 'grenade' || weapon.aoeRadius > 0;

        if (isGrenade) {
          const grp = new THREE.Group();
          const bodyMat = new THREE.MeshBasicMaterial({ color: 0x475569, transparent: true, opacity: 1 });
          const capMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 1 });
          const body = new THREE.Mesh(grenadeBodyGeo, bodyMat);
          const cap = new THREE.Mesh(grenadeCapGeo, capMat);
          cap.position.y = 0.14;
          grp.add(body, cap);
          grp.position.copy(start);
          root.add(grp);
          effects.push({
            mesh: grp,
            age: 0,
            duration: flightDuration,
            kind: 'thrown_grenade',
            startPos: start,
            endPos: end,
            maxScale: Math.max(1.8, weapon.aoeRadius),
            arcHeight,
            materials: [bodyMat, capMat],
          });
        } else {
          // Chunky Mars boulder tumbling through the air!
          const grp = new THREE.Group();
          const outerMat = new THREE.MeshBasicMaterial({ color: weapon.vfxColor || 0xb4532a, transparent: true, opacity: 1 });
          const accentMat = new THREE.MeshBasicMaterial({ color: 0x78350f, transparent: true, opacity: 1 });
          const rock = new THREE.Mesh(rockGeo, outerMat);
          rock.scale.set(1.15, 0.88, 1.0);
          const chip = new THREE.Mesh(debrisGeo, accentMat);
          chip.position.set(0.12, 0.08, 0.06);
          grp.add(rock, chip);
          grp.position.copy(start);
          root.add(grp);
          effects.push({
            mesh: grp,
            age: 0,
            duration: flightDuration,
            kind: 'thrown_rock',
            startPos: start,
            endPos: end,
            maxScale: 1.25,
            arcHeight,
            materials: [outerMat, accentMat],
          });
        }
        return;
      }

      const style = weapon.projectileStyle ?? 'laser';

      // Arrow / Crossbow Bolt — slim flying shaft, NO laser beam or gun muzzle flash!
      if (style === 'arrow') {
        const dist = Math.max(0.4, start.distanceTo(end));
        const grp = new THREE.Group();
        const shaftMat = new THREE.MeshBasicMaterial({ color: 0x92400e, transparent: true, opacity: 1 });
        const tipMat = new THREE.MeshBasicMaterial({ color: weapon.vfxColor || 0xfde68a, transparent: true, opacity: 1 });
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.65, 6), shaftMat);
        shaft.rotation.x = Math.PI * 0.5;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 6), tipMat);
        tip.rotation.x = Math.PI * 0.5;
        tip.position.z = 0.36;
        grp.add(shaft, tip);
        grp.position.copy(start);
        grp.lookAt(end);
        root.add(grp);
        effects.push({
          mesh: grp,
          age: 0,
          duration: Math.min(0.42, Math.max(0.18, 0.12 + dist * 0.028)),
          kind: 'rocket',
          startPos: start,
          endPos: end,
          maxScale: 0.45,
          materials: [shaftMat, tipMat],
        });
        return;
      }

      // Arcane Magic Bolt / Fireball — glowing orb flying to target
      if (style === 'magic') {
        const dist = Math.max(0.4, start.distanceTo(end));
        const grp = new THREE.Group();
        const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96 });
        const auraMat = new THREE.MeshBasicMaterial({
          color: weapon.vfxColor || 0xa855f7,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        });
        grp.add(
          new THREE.Mesh(new THREE.SphereGeometry(weapon.aoeRadius > 0 ? 0.18 : 0.11, 10, 10), coreMat),
          new THREE.Mesh(new THREE.SphereGeometry(weapon.aoeRadius > 0 ? 0.32 : 0.2, 10, 10), auraMat),
        );
        grp.position.copy(start);
        root.add(grp);
        effects.push({
          mesh: grp,
          age: 0,
          duration: Math.min(0.46, Math.max(0.22, 0.14 + dist * 0.03)),
          kind: 'rocket',
          startPos: start,
          endPos: end,
          maxScale: Math.max(0.95, weapon.aoeRadius || 0.95),
          materials: [coreMat, auraMat],
        });
        return;
      }

      // Bright weapon barrel muzzle flash right at the gun tip!
      spawnMuzzleFlash(muzzleX, muzzleY, muzzleZ, weapon.aoeRadius > 0 ? 0xfbbf24 : weapon.vfxColor);

      if (weapon.aoeRadius > 0) {
        // Rocket / mortar / hand-cannon projectile -> triggers AoE explosion
        const mat = new THREE.MeshBasicMaterial({
          color: weapon.vfxColor,
          transparent: true,
          opacity: 1,
        });
        const mesh = new THREE.Mesh(rocketGeo, mat);
        mesh.position.copy(start);
        root.add(mesh);
        effects.push({
          mesh,
          age: 0,
          duration: 0.34,
          kind: 'rocket',
          startPos: start,
          endPos: end,
          maxScale: weapon.aoeRadius,
          materials: [mat],
        });
        return;
      }

      // Ballistic Bullet Tracer (thinner, rapid warm-amber tracer) vs Sci-Fi Laser/Plasma Beam
      const isBullet = style === 'bullet';
      const dist = Math.max(0.2, start.distanceTo(end));
      const grp = new THREE.Group();
      const outerMat = new THREE.MeshBasicMaterial({
        color: weapon.vfxColor,
        transparent: true,
        opacity: isBullet ? 0.55 : 0.9,
        depthWrite: false,
      });
      const coreMat = new THREE.MeshBasicMaterial({
        color: isBullet ? 0xfef08a : 0xffffff,
        transparent: true,
        opacity: isBullet ? 0.88 : 0.98,
        depthWrite: false,
      });
      grp.add(new THREE.Mesh(beamOuterGeo, outerMat), new THREE.Mesh(beamCoreGeo, coreMat));
      grp.position.copy(start).lerp(end, 0.5);
      grp.scale.set(1, 1, dist);
      grp.lookAt(end);
      root.add(grp);

      effects.push({
        mesh: grp,
        age: 0,
        duration: 0.26,
        kind: 'beam',
        startPos: start,
        endPos: end,
        maxScale: 1,
        materials: [outerMat, coreMat],
      });
      spawnExplosion(toX, toY + 0.4, toZ, 0.85, weapon.vfxColor);
    },

    spawnHealVfx(x, y, z) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(blastRingGeo, mat);
      mesh.position.set(x, y + 0.12, z);
      mesh.scale.setScalar(0.5);
      root.add(mesh);
      effects.push({
        mesh,
        age: 0,
        duration: 0.55,
        kind: 'heal',
        startPos: new THREE.Vector3(x, y + 0.12, z),
        endPos: new THREE.Vector3(x, y + 1.15, z),
        maxScale: 1.2,
        materials: [mat],
      });
    },

    tick(dt) {
      for (let i = effects.length - 1; i >= 0; i--) {
        const fx = effects[i];
        fx.age += dt;
        const t = Math.min(1, fx.age / fx.duration);

        if (fx.kind === 'beam') {
          fx.materials[0].opacity = (1 - t) * 0.88;
          if (fx.materials[1]) fx.materials[1].opacity = (1 - t) * 0.98;
          fx.mesh.scale.x = 1 + t * 0.7;
          fx.mesh.scale.y = 1 + t * 0.7;
        } else if (fx.kind === 'muzzle') {
          const s = 0.65 + Math.sin(t * Math.PI) * fx.maxScale;
          fx.mesh.scale.setScalar(s);
          fx.mesh.rotation.z += dt * 18;
          fx.materials.forEach((m) => {
            m.opacity = 1 - t;
          });
        } else if (fx.kind === 'rocket') {
          fx.mesh.position.lerpVectors(fx.startPos, fx.endPos, t);
          fx.mesh.position.y += Math.sin(t * Math.PI) * 1.15;
          if (t >= 1) {
            spawnExplosion(fx.endPos.x, fx.endPos.y - 0.5, fx.endPos.z, fx.maxScale, 0xf97316);
          }
        } else if (fx.kind === 'thrown_rock') {
          fx.mesh.position.lerpVectors(fx.startPos, fx.endPos, t);
          fx.mesh.position.y += Math.sin(t * Math.PI) * (fx.arcHeight ?? 1.65);
          fx.mesh.rotation.x += dt * 11.5;
          fx.mesh.rotation.z += dt * 7.8;
          if (t >= 1) {
            spawnExplosion(fx.endPos.x, fx.endPos.y - 0.55, fx.endPos.z, fx.maxScale, 0xc26938);
            spawnRockDebrisBurst(fx.endPos.x, fx.endPos.y - 0.55, fx.endPos.z, 0xb4532a);
          }
        } else if (fx.kind === 'thrown_grenade') {
          fx.mesh.position.lerpVectors(fx.startPos, fx.endPos, t);
          fx.mesh.position.y += Math.sin(t * Math.PI) * (fx.arcHeight ?? 1.85);
          fx.mesh.rotation.x += dt * 14;
          fx.mesh.rotation.y += dt * 9;
          if (t >= 1) {
            spawnExplosion(fx.endPos.x, fx.endPos.y - 0.55, fx.endPos.z, fx.maxScale, 0xf97316);
            spawnRockDebrisBurst(fx.endPos.x, fx.endPos.y - 0.55, fx.endPos.z, 0xfbbf24);
          }
        } else if (fx.kind === 'rock_debris') {
          if (fx.velocity) {
            fx.mesh.position.x += fx.velocity.x * dt;
            fx.mesh.position.y += fx.velocity.y * dt;
            fx.mesh.position.z += fx.velocity.z * dt;
            fx.velocity.y -= 9.5 * dt;
          }
          fx.mesh.rotation.x += dt * 10;
          fx.mesh.rotation.y += dt * 8;
          fx.mesh.scale.setScalar(Math.max(0.1, fx.maxScale * (1 - t * 0.7)));
          fx.materials[0].opacity = 1 - t;
        } else if (fx.kind === 'explosion') {
          const s = 0.25 + t * fx.maxScale;
          fx.mesh.scale.setScalar(s);
          fx.materials[0].opacity = (1 - t) * 0.9;
        } else if (fx.kind === 'slash') {
          fx.mesh.rotation.y += dt * 11.5;
          fx.mesh.scale.setScalar(0.8 + t * 0.75);
          fx.materials.forEach((m) => {
            m.opacity = (1 - t) * 0.95;
          });
        } else if (fx.kind === 'heal') {
          fx.mesh.position.lerpVectors(fx.startPos, fx.endPos, t);
          fx.mesh.scale.setScalar(0.55 + t * 0.65);
          fx.materials[0].opacity = (1 - t) * 0.9;
        }

        if (fx.age >= fx.duration) {
          root.remove(fx.mesh);
          fx.materials.forEach((m) => m.dispose());
          effects.splice(i, 1);
        }
      }
    },

    dispose() {
      effects.forEach((fx) => {
        root.remove(fx.mesh);
        fx.materials.forEach((m) => m.dispose());
      });
      effects.length = 0;
      scene.remove(root);
      ringGeo.dispose();
      rangeRingGeo.dispose();
      activeUnitMat.dispose();
      moveRangeMat.dispose();
      attackRangeMat.dispose();
      enemyRings.forEach((r) => r.mat.dispose());
      beamOuterGeo.dispose();
      beamCoreGeo.dispose();
      muzzleFlashGeo.dispose();
      rocketGeo.dispose();
      blastRingGeo.dispose();
      slashOuterGeo.dispose();
      slashInnerGeo.dispose();
      rockGeo.dispose();
      debrisGeo.dispose();
      grenadeBodyGeo.dispose();
      grenadeCapGeo.dispose();
    },
  };
}
