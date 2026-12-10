// =========================================================================
// CUTSCENE SYSTEM — mesin cutscene data-driven.
// Script = array langkah (data murni di src/data/cutscenes.ts). Engine ini
// hanya menerjemahkan langkah → perintah untuk viewport, jadi menambah cerita
// tidak perlu menyentuh kode 3D.
// =========================================================================

export interface CutsceneOverlayState {
  /** Kartu bab: judul besar + subjudul + gambar opsional. */
  chapter?: {
    titleId: string;
    titleEn: string;
    subtitleId?: string;
    subtitleEn?: string;
    /** Path gambar opsional (mis. /cutscenes/arrival.jpg). Hilang = latar gradien. */
    image?: string;
  };
  /** Baris dialog/narasi. `speakerId` kosong = narasi. */
  line?: {
    speakerId: string;
    speakerEn: string;
    textId: string;
    textEn: string;
  };
  /** 0 = terang, 1 = hitam penuh. */
  fade: number;
  /** Petunjuk "klik untuk lanjut" / "Esc untuk lewati". */
  hint?: string;
}

export type CutsceneStep =
  | {
      kind: 'chapter';
      titleId: string;
      titleEn: string;
      subtitleId?: string;
      subtitleEn?: string;
      image?: string;
      ms?: number;
    }
  | {
      kind: 'line';
      speakerId?: string;
      speakerEn?: string;
      textId: string;
      textEn: string;
      ms?: number;
    }
  | { kind: 'wait'; ms: number }
  | { kind: 'fade'; to: number; ms?: number }
  | { kind: 'camera'; x: number; z: number; zoom?: number; ms?: number }
  | { kind: 'cameraRelease' }
  | { kind: 'spawn'; id: string; objectId: string; x: number; z: number; rotY?: number }
  | { kind: 'move'; id: string; x: number; z: number; speed?: number }
  | { kind: 'despawn'; id: string }
  /** Buka pohon dialog NPC; cutscene menunggu sampai dialog ditutup. */
  | { kind: 'dialogue'; treeId: string }
  | { kind: 'flag'; flag: string }
  | { kind: 'end' };

export interface CutsceneScript {
  id: string;
  steps: CutsceneStep[];
}

/** Perintah konkret untuk host (viewport). */
export type CutsceneCommand =
  | { type: 'overlay'; state: Partial<CutsceneOverlayState> }
  | { type: 'camera'; x: number; z: number; zoom: number; ms: number }
  | { type: 'cameraRelease' }
  | { type: 'spawn'; id: string; objectId: string; x: number; z: number; rotY: number }
  | { type: 'move'; id: string; x: number; z: number; ms: number }
  | { type: 'despawn'; id: string }
  | { type: 'dialogue'; treeId: string }
  | { type: 'flag'; flag: string }
  | { type: 'done' };

/** Durasi bawaan tiap jenis langkah (ms). */
const DEFAULT_MS: Record<string, number> = {
  chapter: 3200,
  line: 3800,
  fade: 700,
  camera: 1200,
};

export function stepDurationMs(step: CutsceneStep): number {
  if ('ms' in step && typeof step.ms === 'number') return step.ms;
  if (step.kind === 'move') {
    // Kecepatan bawaan 6 tile/detik; durasi mengikuti jarak supaya langkah
    // berjalan terasa natural, bukan teleport.
    const speed = step.speed ?? 6;
    return Math.max(320, 1000);
  }
  return DEFAULT_MS[step.kind] ?? 800;
}

export interface CutsceneRuntime {
  script: CutsceneScript;
  index: number;
  /** ms berjalan pada langkah aktif. */
  elapsed: number;
  /** true = sedang menunggu dialog ditutup. */
  waitingDialogue: boolean;
  finished: boolean;
}

export function createCutsceneRuntime(script: CutsceneScript): CutsceneRuntime {
  return { script, index: 0, elapsed: 0, waitingDialogue: false, finished: false };
}

/** Perintah awal untuk satu langkah (tanpa progres waktu). */
export function enterStep(step: CutsceneStep): CutsceneCommand[] {
  switch (step.kind) {
    case 'chapter':
      return [
        {
          type: 'overlay',
          state: {
            chapter: {
              titleId: step.titleId,
              titleEn: step.titleEn,
              subtitleId: step.subtitleId,
              subtitleEn: step.subtitleEn,
              image: step.image,
            },
            line: undefined,
            hint: undefined,
            // Auto-unfade: script yang fade ke 1 dan lupa fade-out tidak
            // lagi menghasilkan layar hitam berlarutan di step judul/narasi.
            fade: 0,
          },
        },
      ];
    case 'line':
      return [
        {
          type: 'overlay',
          state: {
            chapter: undefined,
            line: {
              speakerId: step.speakerId ?? '',
              speakerEn: step.speakerEn ?? '',
              textId: step.textId,
              textEn: step.textEn,
            },
            fade: 0,
          },
        },
      ];
    case 'wait':
      return [];
    case 'fade':
      return [{ type: 'overlay', state: { fade: step.to, chapter: undefined, line: undefined } }];
    case 'camera':
      return [{ type: 'camera', x: step.x, z: step.z, zoom: step.zoom ?? 1, ms: stepDurationMs(step) }];
    case 'cameraRelease':
      return [{ type: 'cameraRelease' }];
    case 'spawn':
      return [
        { type: 'spawn', id: step.id, objectId: step.objectId, x: step.x, z: step.z, rotY: step.rotY ?? 0 },
      ];
    case 'move':
      return [{ type: 'move', id: step.id, x: step.x, z: step.z, ms: stepDurationMs(step) }];
    case 'despawn':
      return [{ type: 'despawn', id: step.id }];
    case 'dialogue':
      return [{ type: 'dialogue', treeId: step.treeId }];
    case 'flag':
      return [{ type: 'flag', flag: step.flag }];
    case 'end':
      return [{ type: 'done' }];
    default:
      return [];
  }
}

export const cutsceneLog = (...parts: unknown[]) => console.info('[Cutscene]', ...parts);
