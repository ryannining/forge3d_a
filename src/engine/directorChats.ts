/**
 * ForgeCraft 3D — Sesi chat AI Director per proyek.
 *
 * Setiap proyek punya banyak sesi ("New Chat" tanpa keluar proyek).
 * Disimpan di localStorage per ID proyek; gambar referensi tidak disimpan
 * (hanya nama) agar kuota penyimpanan tidak habis.
 */

export interface DirectorChatImage {
  id: string;
  mimeType: string;
  name: string;
  /** Kosong untuk pesan lama yang dimuat dari penyimpanan. */
  dataUrl: string;
}

export interface DirectorChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  images?: DirectorChatImage[];
  appliedScenario?: boolean;
  /** Catatan progres eksekusi aksi engine (bukan percakapan). */
  kind?: 'progress' | 'system' | 'tool';
}

export interface DirectorChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: DirectorChatMessage[];
}

const KEY_PREFIX = 'forgecraft3d.director_chats_v1';
const MAX_SESSIONS = 12;
const MAX_MESSAGES = 120;

export const DIRECTOR_WELCOME: DirectorChatMessage = {
  id: 'welcome',
  role: 'assistant',
  text:
    'AI Game Director siap. Ceritakan game yang ingin kamu buat — genre, dunia, tokoh, musuh, dan suasana.\n\n' +
    'Aku akan memeriksa aset proyek ini dulu, lalu menyiapkan model 3D, musik, SFX, dan skenario JSON, ' +
    'kemudian memintamu menguji Preview. Setelah itu tinggal bilang apa yang mau diubah.\n\n' +
    'Contoh: "Buat RPG fantasi dari 1 ksatria, rekrut di Tavern, 3 misi dan 1 bos menara."',
};

export function createDirectorSession(title = 'Chat Baru'): DirectorChatSession {
  const now = Date.now();
  return {
    id: `sesi_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title,
    createdAt: now,
    updatedAt: now,
    messages: [DIRECTOR_WELCOME],
  };
}

function storageKey(projectId: string): string {
  return `${KEY_PREFIX}.${projectId}`;
}

function stripForStorage(message: DirectorChatMessage): DirectorChatMessage {
  if (!message.images?.length) return message;
  return {
    ...message,
    images: message.images.map((img) => ({ ...img, dataUrl: '' })),
  };
}

export function loadDirectorSessions(projectId: string): DirectorChatSession[] {
  try {
    const raw = localStorage.getItem(storageKey(projectId));
    if (!raw) return [createDirectorSession()];
    const parsed = JSON.parse(raw) as DirectorChatSession[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [createDirectorSession()];
    return parsed
      .filter((s): s is DirectorChatSession => Boolean(s && typeof s.id === 'string' && Array.isArray(s.messages)))
      .map((s) => ({
        ...s,
        messages: s.messages.length > 0 ? s.messages : [DIRECTOR_WELCOME],
      }))
      .slice(0, MAX_SESSIONS);
  } catch {
    return [createDirectorSession()];
  }
}

export function saveDirectorSessions(projectId: string, sessions: DirectorChatSession[]): void {
  try {
    const slim = sessions.slice(0, MAX_SESSIONS).map((s) => ({
      ...s,
      messages: s.messages.slice(-MAX_MESSAGES).map(stripForStorage),
    }));
    localStorage.setItem(storageKey(projectId), JSON.stringify(slim));
  } catch {
    /* kuota penuh / mode privat: riwayat tetap jalan di memori */
  }
}

export function sessionTitleFrom(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return 'Chat Baru';
  return clean.length > 48 ? `${clean.slice(0, 48)}…` : clean;
}
