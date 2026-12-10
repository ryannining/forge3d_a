import * as THREE from 'three';
import { PlacedLivingActor, LIVING_MODE_LABELS } from './livingActorSchema';
import { BillboardActor, createBillboardActor } from './spriteCharacters';
import { OBJECT_DATABASE, ObjectAnimId, hasProjectAsset } from './voxelObjectCatalog';

export interface LivingActorRuntimeController {
  /** Diff and synchronize the live 3D actors against WorldMapData.livingActors */
  sync: (actors: PlacedLivingActor[]) => void;
  /** Advance all autonomous AI behaviors & animations (zero per-frame allocations) */
  update: (
    dt: number,
    elapsed: number,
    cameraYaw: number,
    playerX: number,
    playerZ: number,
    activeCaveId: string | null,
    getVisibility?: (wx: number, wz: number) => number
  ) => void;
  /** Project crisp 2D DOM nameplates after camera.lookAt() (100% immune to GTAOPass artifacts!) */
  updateOverlays: (camera: THREE.Camera, canvasEl: HTMLCanvasElement) => void;
  /** Project a world point (feet position + headHeight) to CSS pixel coordinates on the canvas. */
  projectToScreen: (
    camera: THREE.Camera,
    canvasEl: HTMLCanvasElement,
    wx: number,
    wy: number,
    wz: number,
    headHeight: number
  ) => { x: number; y: number; visible: boolean };
  /** Find nearest living actor to a world coordinate (for click inspect or proximity dialogue) */
  findNearest: (
    wx: number,
    wz: number,
    maxDist: number
  ) => { placed: PlacedLivingActor; x: number; z: number; bark: string } | null;
  dispose: () => void;
}

interface LiveActorState {
  placed: PlacedLivingActor;
  actor: BillboardActor;
  hasModel: boolean;
  headHeight: number;
  labelEl: HTMLDivElement;
  dotEl: HTMLSpanElement;
  textEl: HTMLSpanElement;
  lastVisibility: number;
  /** Current waypoint index */
  wpIdx: number;
  /** Direction for pingpong (+1 or -1) */
  pingDir: 1 | -1;
  /** Seconds remaining to pause at current waypoint */
  waitTimer: number;
  /** Current wander target (for wander_zone / guard micro-step) */
  wanderX: number;
  wanderZ: number;
  /** Orbit angle in radians (for orbit_sky) */
  orbitAngle: number;
  /** Phase offset so multiple actors don't move in robotic unison */
  phase: number;
  /** Current bark cycling index */
  barkIdx: number;
  /** Hash of static properties to detect when label/anchor needs rebuild */
  signature: string;
}

function createNameplateElement(
  name: string,
  modeColor: string
): {
  labelEl: HTMLDivElement;
  dotEl: HTMLSpanElement;
  textEl: HTMLSpanElement;
} {
  const labelEl = document.createElement('div');
  labelEl.style.position = 'absolute';
  labelEl.style.top = '0';
  labelEl.style.left = '0';
  labelEl.style.display = 'none';
  labelEl.style.alignItems = 'center';
  labelEl.style.gap = '6px';
  labelEl.style.padding = '2px 8px 2px 6px';
  labelEl.style.background = 'rgba(10, 14, 22, 0.84)';
  labelEl.style.border = `1px solid ${modeColor}`;
  labelEl.style.boxShadow = '0 2px 8px rgba(0, 0, 0, 0.45)';
  labelEl.style.color = '#f8fafc';
  labelEl.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  labelEl.style.fontSize = '11px';
  labelEl.style.fontWeight = '700';
  labelEl.style.lineHeight = '1.25';
  labelEl.style.whiteSpace = 'nowrap';
  labelEl.style.pointerEvents = 'none';
  labelEl.style.userSelect = 'none';
  labelEl.style.willChange = 'transform, opacity';

  const dotEl = document.createElement('span');
  dotEl.style.width = '6px';
  dotEl.style.height = '6px';
  dotEl.style.borderRadius = '9999px';
  dotEl.style.backgroundColor = modeColor;
  dotEl.style.flexShrink = '0';

  const textEl = document.createElement('span');
  textEl.textContent = name.slice(0, 26);

  labelEl.appendChild(dotEl);
  labelEl.appendChild(textEl);
  return { labelEl, dotEl, textEl };
}

function actorSignature(a: PlacedLivingActor): string {
  return `${a.objectId}|${a.name}|${a.x}|${a.z}|${a.plan?.mode}`;
}

export function createLivingActorWorldController(
  scene: THREE.Scene,
  overlayHost: HTMLElement | null,
  getGroundYAt: (wx: number, wz: number) => number,
  isTileWalkable: (wx: number, wz: number) => boolean
): LivingActorRuntimeController {
  const liveMap = new Map<string, LiveActorState>();
  const tintColor = new THREE.Color(1, 1, 1);
  const projVec = new THREE.Vector3();

  // Dedicated non-WebGL screen-space overlay layer so labels never trigger GTAOPass depth/normal artifacts
  const overlayLayer = document.createElement('div');
  overlayLayer.style.position = 'absolute';
  overlayLayer.style.inset = '0';
  overlayLayer.style.pointerEvents = 'none';
  overlayLayer.style.overflow = 'hidden';
  overlayLayer.style.zIndex = '5';
  if (overlayHost) {
    overlayHost.appendChild(overlayLayer);
  }

  const disposeEntry = (st: LiveActorState) => {
    scene.remove(st.actor.group);
    st.actor.dispose();
    st.labelEl.remove();
  };

  const spawnEntry = (placed: PlacedLivingActor): LiveActorState => {
    const meta = OBJECT_DATABASE.find((m) => m.id === placed.objectId);
    const hasModel = hasProjectAsset(placed.objectId);
    const alt = placed.plan?.altitudeOffset ?? 0;
    const startGround = getGroundYAt(placed.x, placed.z);
    const actor = createBillboardActor(
      `living_${placed.id}`,
      placed.objectId,
      placed.x,
      placed.z,
      startGround + alt
    );
    actor.facingYaw = placed.rotY || 0;
    actor.group.visible = hasModel;

    const modeMeta = LIVING_MODE_LABELS[placed.plan?.mode ?? 'patrol_pingpong'];
    const modeColor = modeMeta?.color ?? '#38bdf8';
    const plate = createNameplateElement(
      placed.name || meta?.nameId || placed.objectId,
      modeColor
    );
    overlayLayer.appendChild(plate.labelEl);

    const headHeight = meta?.category === 'fauna' ? 1.35 : 2.15;
    scene.add(actor.group);

    return {
      placed,
      actor,
      hasModel,
      headHeight,
      labelEl: plate.labelEl,
      dotEl: plate.dotEl,
      textEl: plate.textEl,
      lastVisibility: hasModel ? 1 : 0,
      wpIdx: 0,
      pingDir: 1,
      waitTimer: 0.4 + Math.random() * 0.6,
      wanderX: placed.x,
      wanderZ: placed.z,
      orbitAngle: Math.random() * Math.PI * 2,
      phase: Math.random() * Math.PI * 2,
      barkIdx: 0,
      signature: actorSignature(placed),
    };
  };

  return {
    sync(actors: PlacedLivingActor[]) {
      const incomingIds = new Set<string>();
      for (const placed of actors) {
        incomingIds.add(placed.id);
        const existing = liveMap.get(placed.id);
        const nextSig = actorSignature(placed);

        if (!existing) {
          liveMap.set(placed.id, spawnEntry(placed));
        } else if (
          existing.placed.objectId !== placed.objectId ||
          existing.hasModel !== hasProjectAsset(placed.objectId)
        ) {
          // Model changed or became available/unavailable -> full rebuild at anchor
          disposeEntry(existing);
          liveMap.set(placed.id, spawnEntry(placed));
        } else {
          const anchorMoved =
            Math.abs(existing.placed.x - placed.x) > 0.01 ||
            Math.abs(existing.placed.z - placed.z) > 0.01;
          const labelChanged =
            existing.placed.name !== placed.name ||
            existing.placed.plan?.mode !== placed.plan?.mode;

          existing.placed = placed;
          existing.signature = nextSig;

          if (anchorMoved) {
            existing.actor.x = placed.x;
            existing.actor.z = placed.z;
            existing.wanderX = placed.x;
            existing.wanderZ = placed.z;
            existing.wpIdx = 0;
            existing.pingDir = 1;
            existing.waitTimer = 0.2;
          }

          if (labelChanged) {
            const meta = OBJECT_DATABASE.find((m) => m.id === placed.objectId);
            const modeMeta = LIVING_MODE_LABELS[placed.plan?.mode ?? 'patrol_pingpong'];
            const modeColor = modeMeta?.color ?? '#38bdf8';
            existing.textEl.textContent = (placed.name || meta?.nameId || placed.objectId).slice(0, 26);
            existing.labelEl.style.borderColor = modeColor;
            existing.dotEl.style.backgroundColor = modeColor;
          }

          // Clamp wpIdx safely if waypoints count shrank
          const wpCount = Math.max(1, placed.plan?.waypoints?.length ?? 1);
          if (existing.wpIdx >= wpCount) {
            existing.wpIdx = 0;
          }
        }
      }

      // Dispose removed living actors
      for (const [id, st] of liveMap.entries()) {
        if (!incomingIds.has(id)) {
          disposeEntry(st);
          liveMap.delete(id);
        }
      }
    },

    update(dt, elapsed, cameraYaw, playerX, playerZ, activeCaveId, getVisibility) {
      const showSurfaceActors = activeCaveId === null;

      liveMap.forEach((st) => {
        const shouldShow = showSurfaceActors && st.hasModel;
        st.actor.group.visible = shouldShow;
        if (!shouldShow) {
          st.lastVisibility = 0;
          return;
        }

        const plan = st.placed.plan;
        if (!plan) return;

        const speed = Math.max(0.6, Math.min(4.6, plan.speed || 1.8));
        const waypoints =
          plan.waypoints && plan.waypoints.length > 0
            ? plan.waypoints
            : [{ x: st.placed.x, z: st.placed.z, waitSec: 2, anim: plan.idleAnim }];

        let isMoving = false;
        let isRunning = Boolean(plan.isRunning || speed >= 3.0);
        let overrideIdleAnim: ObjectAnimId | null = plan.idleAnim || 'idle';
        let targetY = getGroundYAt(st.actor.x, st.actor.z) + (plan.altitudeOffset || 0);

        if (plan.mode === 'orbit_sky') {
          const radius = Math.max(2.5, Math.min(20, plan.wanderRadius || 6.5));
          const angVel = speed / Math.max(2.5, radius);
          st.orbitAngle += angVel * dt;
          const cx = waypoints[0]?.x ?? st.placed.x;
          const cz = waypoints[0]?.z ?? st.placed.z;
          const nx = cx + Math.cos(st.orbitAngle) * radius;
          const nz = cz + Math.sin(st.orbitAngle) * (radius * 0.85);
          st.actor.facingYaw = Math.atan2(nx - st.actor.x, nz - st.actor.z);
          st.actor.x = nx;
          st.actor.z = nz;
          isMoving = true;
          isRunning = false;
          const alt = Math.max(2.0, plan.altitudeOffset || 3.4);
          targetY = getGroundYAt(nx, nz) + alt + Math.sin(elapsed * 0.95 + st.phase) * 0.38;
        } else if (plan.mode === 'follow_player') {
          const dx = playerX - st.actor.x;
          const dz = playerZ - st.actor.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 2.65) {
            const followSpeed = dist > 6.5 ? Math.max(speed, 3.4) : speed;
            isRunning = dist > 6.2;
            const step = Math.min(dist - 2.2, followSpeed * dt);
            const nx = st.actor.x + (dx / dist) * step;
            const nz = st.actor.z + (dz / dist) * step;
            st.actor.facingYaw = Math.atan2(dx, dz);
            if (isTileWalkable(Math.round(nx), Math.round(nz)) || dist > 14) {
              st.actor.x = nx;
              st.actor.z = nz;
              isMoving = true;
            }
          } else {
            st.actor.facingYaw = Math.atan2(dx, dz);
            overrideIdleAnim = plan.idleAnim || 'idle_look';
          }
          targetY = getGroundYAt(st.actor.x, st.actor.z) + (plan.altitudeOffset || 0);
        } else if (plan.mode === 'wander_zone') {
          const dx = st.wanderX - st.actor.x;
          const dz = st.wanderZ - st.actor.z;
          const dist = Math.hypot(dx, dz);

          if (st.waitTimer > 0) {
            st.waitTimer -= dt;
            overrideIdleAnim = plan.idleAnim || 'idle';
          } else if (dist > 0.35) {
            const step = Math.min(dist, speed * dt);
            const nx = st.actor.x + (dx / dist) * step;
            const nz = st.actor.z + (dz / dist) * step;
            if (isTileWalkable(Math.round(nx), Math.round(nz))) {
              st.actor.facingYaw = Math.atan2(dx, dz);
              st.actor.x = nx;
              st.actor.z = nz;
              isMoving = true;
            } else {
              st.waitTimer = 0.6;
              st.wanderX = st.actor.x;
              st.wanderZ = st.actor.z;
            }
          } else {
            st.waitTimer = 1.4 + Math.random() * 2.6;
            const rad = Math.max(2, plan.wanderRadius || 6);
            for (let tries = 0; tries < 6; tries++) {
              const ang = Math.random() * Math.PI * 2;
              const r = 1.5 + Math.random() * (rad - 1.2);
              const candX = st.placed.x + Math.cos(ang) * r;
              const candZ = st.placed.z + Math.sin(ang) * r;
              if (isTileWalkable(Math.round(candX), Math.round(candZ))) {
                st.wanderX = candX;
                st.wanderZ = candZ;
                break;
              }
            }
          }
          targetY = getGroundYAt(st.actor.x, st.actor.z) + (plan.altitudeOffset || 0);
        } else if (plan.mode === 'guard_post') {
          const wp = waypoints[st.wpIdx % waypoints.length];
          const dx = wp.x - st.actor.x;
          const dz = wp.z - st.actor.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.35) {
            const step = Math.min(dist, speed * dt);
            st.actor.facingYaw = Math.atan2(dx, dz);
            st.actor.x += (dx / dist) * step;
            st.actor.z += (dz / dist) * step;
            isMoving = true;
          } else {
            overrideIdleAnim = wp.anim || plan.idleAnim || 'idle_look';
            if (waypoints.length > 1) {
              if (st.waitTimer <= 0) {
                st.waitTimer = Math.max(2.2, wp.waitSec ?? 3.5);
              } else {
                st.waitTimer -= dt;
                if (st.waitTimer <= 0) {
                  st.wpIdx = (st.wpIdx + 1) % waypoints.length;
                }
              }
            }
            const baseYaw =
              wp.lookAtDeg !== undefined
                ? (wp.lookAtDeg * Math.PI) / 180
                : st.placed.rotY || 0;
            st.actor.facingYaw = baseYaw + Math.sin(elapsed * 0.65 + st.phase) * 0.72;
          }
          targetY = getGroundYAt(st.actor.x, st.actor.z) + (plan.altitudeOffset || 0);
        } else {
          // patrol_loop, patrol_pingpong, work_station
          const wp = waypoints[st.wpIdx % waypoints.length];
          const dx = wp.x - st.actor.x;
          const dz = wp.z - st.actor.z;
          const dist = Math.hypot(dx, dz);

          if (dist > 0.32) {
            const step = Math.min(dist, speed * dt);
            const nx = st.actor.x + (dx / dist) * step;
            const nz = st.actor.z + (dz / dist) * step;
            st.actor.facingYaw = Math.atan2(dx, dz);
            st.actor.x = nx;
            st.actor.z = nz;
            isMoving = true;
          } else {
            overrideIdleAnim =
              wp.anim || (plan.mode === 'work_station' ? 'work' : plan.idleAnim || 'idle_look');
            if (wp.lookAtDeg !== undefined) {
              st.actor.facingYaw = (wp.lookAtDeg * Math.PI) / 180;
            }
            if (waypoints.length > 1) {
              if (st.waitTimer <= 0) {
                const waitS = wp.waitSec ?? (plan.mode === 'work_station' ? 3.5 : 1.6);
                if (waitS <= 0.05) {
                  if (plan.mode === 'patrol_pingpong') {
                    if (st.wpIdx >= waypoints.length - 1) st.pingDir = -1;
                    else if (st.wpIdx <= 0) st.pingDir = 1;
                    st.wpIdx = Math.max(0, Math.min(waypoints.length - 1, st.wpIdx + st.pingDir));
                  } else {
                    st.wpIdx = (st.wpIdx + 1) % waypoints.length;
                  }
                } else {
                  st.waitTimer = waitS;
                }
              } else {
                st.waitTimer -= dt;
                if (st.waitTimer <= 0) {
                  if (plan.mode === 'patrol_pingpong') {
                    if (st.wpIdx >= waypoints.length - 1) st.pingDir = -1;
                    else if (st.wpIdx <= 0) st.pingDir = 1;
                    st.wpIdx = Math.max(0, Math.min(waypoints.length - 1, st.wpIdx + st.pingDir));
                  } else {
                    st.wpIdx = (st.wpIdx + 1) % waypoints.length;
                  }
                }
              }
            }
          }
          targetY = getGroundYAt(st.actor.x, st.actor.z) + (plan.altitudeOffset || 0);
        }

        st.actor.updateVisual(
          dt,
          isMoving,
          cameraYaw,
          targetY,
          undefined,
          isRunning,
          overrideIdleAnim
        );

        // Fog-of-war / visibility tinting
        if (getVisibility) {
          const vis = getVisibility(st.actor.x, st.actor.z);
          st.lastVisibility = vis;
          tintColor.setRGB(vis, vis, vis);
          st.actor.setEnvironmentTint(tintColor);
        } else {
          st.lastVisibility = 1;
        }
      });
    },

    updateOverlays(camera: THREE.Camera, canvasEl: HTMLCanvasElement) {
      if (liveMap.size === 0) return;
      const cw = canvasEl.clientWidth;
      const ch = canvasEl.clientHeight;
      if (cw <= 1 || ch <= 1) return;

      const offX = canvasEl.offsetLeft;
      const offY = canvasEl.offsetTop;

      liveMap.forEach((st) => {
        if (!st.hasModel || !st.actor.group.visible || st.lastVisibility <= 0.35) {
          if (st.labelEl.style.display !== 'none') {
            st.labelEl.style.display = 'none';
          }
          return;
        }

        projVec.set(st.actor.x, st.actor.y + st.headHeight, st.actor.z);
        projVec.project(camera);

        // Hide when behind camera or outside viewport bounds
        if (
          projVec.z < -1 ||
          projVec.z > 1 ||
          projVec.x < -1.15 ||
          projVec.x > 1.15 ||
          projVec.y < -1.15 ||
          projVec.y > 1.15
        ) {
          if (st.labelEl.style.display !== 'none') {
            st.labelEl.style.display = 'none';
          }
          return;
        }

        const sx = offX + (projVec.x * 0.5 + 0.5) * cw;
        const sy = offY + (-projVec.y * 0.5 + 0.5) * ch;
        const alpha = Math.min(1, Math.max(0, (st.lastVisibility - 0.32) * 1.45));

        if (st.labelEl.style.display !== 'flex') {
          st.labelEl.style.display = 'flex';
        }
        st.labelEl.style.opacity = alpha.toFixed(2);
        st.labelEl.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
      });
    },

    projectToScreen(
      camera: THREE.Camera,
      canvasEl: HTMLCanvasElement,
      wx: number,
      wy: number,
      wz: number,
      headHeight: number
    ) {
      const cw = canvasEl.clientWidth;
      const ch = canvasEl.clientHeight;
      if (cw <= 1 || ch <= 1) return { x: 0, y: 0, visible: false };

      projVec.set(wx, wy + headHeight, wz);
      projVec.project(camera);

      if (
        projVec.z < -1 ||
        projVec.z > 1 ||
        projVec.x < -1.15 ||
        projVec.x > 1.15 ||
        projVec.y < -1.15 ||
        projVec.y > 1.15
      ) {
        return { x: 0, y: 0, visible: false };
      }

      const sx = canvasEl.offsetLeft + (projVec.x * 0.5 + 0.5) * cw;
      const sy = canvasEl.offsetTop + (-projVec.y * 0.5 + 0.5) * ch;
      return { x: sx, y: sy, visible: true };
    },

    findNearest(wx: number, wz: number, maxDist: number) {
      let best: LiveActorState | null = null;
      let bestD = maxDist;
      liveMap.forEach((st) => {
        if (!st.actor.group.visible) return;
        const d = Math.hypot(st.actor.x - wx, st.actor.z - wz);
        if (d <= bestD) {
          bestD = d;
          best = st;
        }
      });
      if (!best) return null;
      const found = best as LiveActorState;
      const barks = found.placed.plan?.barkLines ?? [];
      const bark =
        barks.length > 0
          ? barks[found.barkIdx++ % barks.length]
          : found.placed.plan?.summaryId || found.placed.rolePrompt || 'Aktif menjalankan tugas.';
      return {
        placed: found.placed,
        x: found.actor.x,
        z: found.actor.z,
        bark,
      };
    },

    dispose() {
      liveMap.forEach((st) => disposeEntry(st));
      liveMap.clear();
      overlayLayer.remove();
    },
  };
}
