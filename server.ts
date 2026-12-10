import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  ALL_RIG_KINDS,
  RIG_KIND_SPECS,
  RigKind,
  inferRigKind,
} from './src/engine/animationEngineV3';
import {
  CATEGORY_VOXEL_STANDARDS,
  CustomVoxelBlueprint,
  EXTERNAL_AI_SYSTEM_PROMPT,
  evaluateBlueprintQuality,
  validateAndNormalizeBlueprint,
} from './src/engine/customVoxelRegistry';
import type { ObjectCategory } from './src/engine/voxelObjectCatalog';
import {
  ALL_LIVING_ACTOR_MODES,
  normalizeBehaviorPlan,
} from './src/engine/livingActorSchema';
import { normalizeMusicTheme, type MapMusicTheme } from './src/utils/sound';
import type { PlanetEcosystemId } from './src/engine/planetEcosystems';
import { validateV4Blueprint, type AssetV4Blueprint } from './src/engine/v4MeshEngine';
import {
  normalizeSnesSfx,
  normalizeSnesTrack,
  type MusicContextSlot,
  type SfxEventSlot,
} from './src/engine/snesAudioEngine';
import {
  RETRO_MUSIC_SYSTEM_PROMPT,
  RETRO_SFX_SYSTEM_PROMPT,
  buildScenarioDirectorPrompt,
  V4_MESH_SYSTEM_PROMPT,
} from './src/engine/aiSystemPrompts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Panduan agen engine adalah sumber kebenaran AI Director (docs/AI_AGENT_GUIDE.md).
const AGENT_GUIDE_PATH = path.resolve(__dirname, 'docs/AI_AGENT_GUIDE.md');
const AGENT_GUIDE_TEXT = fs.existsSync(AGENT_GUIDE_PATH)
  ? fs.readFileSync(AGENT_GUIDE_PATH, 'utf8')
  : '';

const DEFAULT_ARP_PATTERN = [0, -1, 2, -1, 3, -1, 1, 2, -1, 3, -1, 2, 0, -1, 1, -1];

// ============================================================================
// FALLBACK PROCEDURAL MUSIC THEME (deterministic per map name + ecosystem)
// Used when no AI provider is configured so every map still gets unique music.
// ============================================================================
const ECOSYSTEM_MUSIC: Record<
  PlanetEcosystemId,
  { keyRoot: number; scale: number[]; chords: number[][]; bassRoots: number[]; mood: string }
> = {
  mars: {
    keyRoot: 38, scale: [0, 2, 3, 5, 7, 9, 10],
    chords: [[50, 57, 62, 65], [46, 53, 58, 62], [48, 55, 60, 64], [45, 52, 57, 60]],
    bassRoots: [38, 34, 36, 33], mood: 'Atmospheric Mars sci-fi exploration',
  },
  earth_temperate: {
    keyRoot: 36, scale: [0, 2, 4, 5, 7, 9, 11],
    chords: [[48, 55, 60, 64], [53, 60, 64, 67], [45, 52, 57, 60], [43, 50, 55, 59]],
    bassRoots: [36, 41, 33, 31], mood: 'Warm pastoral frontier',
  },
  earth_archipelago: {
    keyRoot: 40, scale: [0, 2, 4, 7, 9],
    chords: [[52, 59, 64, 68], [48, 55, 60, 64], [57, 64, 69, 72], [50, 57, 62, 66]],
    bassRoots: [40, 36, 45, 38], mood: 'Sunlit island adventure',
  },
  ice_europa: {
    keyRoot: 34, scale: [0, 2, 3, 5, 7, 8, 10],
    chords: [[46, 53, 58, 62], [44, 51, 56, 60], [49, 56, 61, 65], [42, 49, 54, 58]],
    bassRoots: [34, 32, 37, 30], mood: 'Cold crystalline isolation',
  },
  alien_biolum: {
    keyRoot: 39, scale: [0, 1, 4, 6, 8],
    chords: [[51, 58, 63, 67], [49, 56, 61, 65], [54, 61, 66, 70], [47, 54, 59, 63]],
    bassRoots: [39, 37, 42, 35], mood: 'Mysterious bioluminescent alien world',
  },
  volcanic_io: {
    keyRoot: 33, scale: [0, 1, 5, 6, 10],
    chords: [[45, 52, 57, 61], [44, 51, 56, 59], [46, 53, 58, 62], [41, 48, 53, 57]],
    bassRoots: [33, 32, 34, 29], mood: 'Tense volcanic fury',
  },
};

function hashStringToSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic procedural theme derived from the map name + ecosystem (no AI needed). */
function buildFallbackMusicTheme(
  mapName: string,
  ecosystem: PlanetEcosystemId | undefined
): MapMusicTheme {
  const base = ECOSYSTEM_MUSIC[ecosystem ?? 'mars'] ?? ECOSYSTEM_MUSIC.mars;
  const seed = hashStringToSeed(mapName || 'primus');
  const rnd = (n: number) => ((seed >>> (n * 3)) % 1000) / 1000;

  // Rotate the chord progression by a name-derived amount so each map differs.
  const rot = seed % base.chords.length;
  const chords = base.chords.map((_, i) => base.chords[(i + rot) % base.chords.length]);
  const bassRoots = base.bassRoots.map((_, i) => base.bassRoots[(i + rot) % base.bassRoots.length]);

  // Scale each chord by +/- 1 semitone using the seed for extra variation.
  const jittered = chords.map((ch, i) =>
    ch.map((n) => n + (i % 2 === 0 ? (rnd(i) > 0.5 ? 1 : 0) : -(rnd(i + 4) > 0.5 ? 1 : 0)))
  );

  const bpm = 74 + Math.floor(rnd(2) * 40); // 74..113
  return normalizeMusicTheme({
    bpm,
    keyRoot: base.keyRoot,
    scale: base.scale,
    chords: jittered,
    bassRoots,
    arpPattern: DEFAULT_ARP_PATTERN,
    mood: `${base.mood} — "${mapName}"`,
  });
}

const PORT = Number(process.env.PORT || 4000);
const isProduction = process.env.NODE_ENV === 'production';

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseJsonFromGemini(rawText: string): unknown {
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const cleaned = trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    return JSON.parse(cleaned);
  }
}

// ---- Server-Managed AI Provider Routing (Gemini + OpenAI-Compatible Secrets) ----

interface ReferenceImageInput {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  data: string;
}

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

function sanitizeReferenceImages(raw: unknown): ReferenceImageInput[] {
  if (!Array.isArray(raw)) return [];
  const out: ReferenceImageInput[] = [];
  for (const item of raw.slice(0, 3)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { mimeType?: unknown; data?: unknown };
    let mime = typeof rec.mimeType === 'string' ? rec.mimeType.trim().toLowerCase() : '';
    let data = typeof rec.data === 'string' ? rec.data.trim() : '';
    if (data.startsWith('data:')) {
      const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(data);
      if (m) {
        mime = m[1].toLowerCase();
        data = m[2];
      }
    }
    if (mime === 'image/jpg') mime = 'image/jpeg';
    if (!ALLOWED_IMAGE_MIMES.has(mime)) continue;
    if (!data || data.length > 3_500_000 || !/^[A-Za-z0-9+/=\r\n]+$/.test(data)) continue;
    out.push({
      mimeType: mime as ReferenceImageInput['mimeType'],
      data: data.replace(/\s+/g, ''),
    });
  }
  return out;
}

function isBlockedPrivateHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h === '::' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.startsWith('fc') ||
    h.startsWith('fd') ||
    h.startsWith('fe80') ||
    h.startsWith('::ffff:')
  ) {
    return true;
  }
  // Block single-integer / hex / octal IP bypasses (e.g. 2130706433, 0x7f000001)
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(h)) return true;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function getValidatedOpenAiCompatConfig(override?: {
  baseUrl?: string;
  apiKey?: string;
  openaiModel?: string;
}):
  | { configured: true; baseUrl: string; apiKey: string; host: string; defaultModel: string; source: 'user' | 'server' }
  | { configured: false; reason: string; host: string; defaultModel: string } {
  const userUrl = (override?.baseUrl || '').trim();
  const userKey = (override?.apiKey || '').trim();
  const envUrl = (process.env.OPENAI_COMPAT_BASE_URL || '').trim();
  const envKey = (process.env.OPENAI_COMPAT_API_KEY || '').trim();

  const useUser = Boolean(userUrl || userKey);
  const rawUrl = userUrl || envUrl;
  const apiKey = userKey || envKey;
  const defaultModel =
    (override?.openaiModel || '').trim() ||
    (process.env.OPENAI_COMPAT_MODEL || 'gpt-4o-mini').trim() ||
    'gpt-4o-mini';

  if (!rawUrl || !apiKey) {
    return {
      configured: false,
      reason: 'Base URL dan API Key OpenAI-compatible belum diisi. Masukkan keduanya di tab Pengaturan AI.',
      host: '',
      defaultModel,
    };
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        configured: false,
        reason: 'Base URL OpenAI-compatible harus menggunakan protokol https:// atau http://.',
        host: '',
        defaultModel,
      };
    }
    if (parsed.username || parsed.password) {
      return {
        configured: false,
        reason: 'Base URL tidak boleh mengandung username/password di dalam URL.',
        host: '',
        defaultModel,
      };
    }
    if (isBlockedPrivateHost(parsed.hostname)) {
      return {
        configured: false,
        reason: 'Base URL tidak mengizinkan alamat lokal/privat demi keamanan server.',
        host: '',
        defaultModel,
      };
    }
    const cleanBase = parsed.toString().replace(/\/+$/, '');
    return {
      configured: true,
      baseUrl: cleanBase,
      apiKey,
      host: parsed.host,
      defaultModel,
      source: useUser ? 'user' : 'server',
    };
  } catch {
    return {
      configured: false,
      reason: 'Format Base URL OpenAI-compatible tidak valid (contoh: https://api.openai.com/v1).',
      host: '',
      defaultModel,
    };
  }
}

interface UnifiedAiTurn {
  role: 'user' | 'assistant';
  text: string;
  images?: ReferenceImageInput[];
}

async function generateAiText(opts: {
  provider?: string;
  geminiModel?: string;
  openaiModel?: string;
  openaiBaseUrl?: string;
  openaiApiKey?: string;
  systemInstruction: string;
  turns: UnifiedAiTurn[];
  jsonMode?: boolean;
  thinkingLevel?: ThinkingLevel;
}): Promise<string> {
  const useOpenAi = opts.provider === 'openai_compat' || opts.provider === 'openai';

  if (useOpenAi) {
    const cfg = getValidatedOpenAiCompatConfig({
      baseUrl: opts.openaiBaseUrl,
      apiKey: opts.openaiApiKey,
      openaiModel: opts.openaiModel,
    });
    if (!cfg.configured) {
      throw new Error(cfg.reason);
    }
    const modelName = (opts.openaiModel || '').trim() || cfg.defaultModel;
    const openAiMessages: Array<{
      role: 'system' | 'user' | 'assistant';
      content:
        | string
        | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
    }> = [{ role: 'system', content: opts.systemInstruction }];

    for (const turn of opts.turns) {
      if (turn.role === 'user' && turn.images && turn.images.length > 0) {
        const parts: Array<
          { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
        > = [];
        for (const img of turn.images) {
          parts.push({
            type: 'image_url',
            image_url: { url: `data:${img.mimeType};base64,${img.data}` },
          });
        }
        parts.push({ type: 'text', text: turn.text || 'Analisis gambar referensi ini.' });
        openAiMessages.push({ role: 'user', content: parts });
      } else {
        openAiMessages.push({ role: turn.role, content: turn.text });
      }
    }

    const endpoint = cfg.baseUrl.endsWith('/chat/completions')
      ? cfg.baseUrl
      : `${cfg.baseUrl}/chat/completions`;
    const payload: Record<string, unknown> = {
      model: modelName,
      messages: openAiMessages,
    };
    if (opts.jsonMode) {
      payload.response_format = { type: 'json_object' };
    }

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(90_000),
    });

    const rawBody = await resp.text().catch(() => '');
    if (!resp.ok) {
      throw new Error(`OpenAI-compatible API (${resp.status}): ${rawBody.slice(0, 260)}`);
    }
    const parsed = JSON.parse(rawBody) as {
      choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
      error?: { message?: string };
    };
    if (parsed.error?.message) {
      throw new Error(parsed.error.message);
    }
    const msgContent = parsed.choices?.[0]?.message?.content;
    const text = Array.isArray(msgContent)
      ? msgContent.map((c) => c.text ?? '').join('')
      : typeof msgContent === 'string'
        ? msgContent
        : '';
    if (!text.trim()) {
      throw new Error('OpenAI-compatible AI mengembalikan respons kosong.');
    }
    return text.trim();
  }

  // Default: Server-side Gemini (@google/genai)
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY belum tersedia di server (Settings > Secrets).');
  }
  const modelId =
    opts.geminiModel === 'gemini-3.1-flash-lite' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';

  const contents = opts.turns.map((turn) => {
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (turn.role === 'user' && turn.images && turn.images.length > 0) {
      for (const img of turn.images) {
        parts.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.data,
          },
        });
      }
    }
    parts.push({ text: turn.text || 'Analisis gambar referensi ini.' });
    return {
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts,
    };
  });

  const response = await ai.models.generateContent({
    model: modelId,
    contents,
    config: {
      systemInstruction: opts.systemInstruction,
      ...(opts.jsonMode ? { responseMimeType: 'application/json' } : {}),
      ...(opts.thinkingLevel ? { thinkingConfig: { thinkingLevel: opts.thinkingLevel } } : {}),
    },
  });
  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Gemini mengembalikan respons kosong. Coba lagi.');
  }
  return text;
}

// ---- Legacy AI bridge relay types (kept for compatibility with older endpoints) ----

interface RelayAiSettings {
  bridgeUrl?: string;
  provider?: 'openai' | 'openai_compat' | 'gemini';
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  openaiModel?: string;
  thinking?: string;
}

const GEMINI_DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';

function normalizeBridgeUrl(url: string): string {
  return (url || '').trim().replace(/\/+$/, '');
}

function relayBase(settings: RelayAiSettings): string {
  if (settings.provider === 'gemini') {
    return (settings.baseUrl || '').trim() || GEMINI_DEFAULT_BASE;
  }
  return (settings.baseUrl || '').trim();
}

interface BridgeChatMessage {
  role: 'system' | 'user' | 'assistant';
  content:
    | string
    | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
}

/**
 * Call the AI bridge's /api/chat SSE endpoint and return the aggregated reply text.
 */
async function callBridgeChat(ai: RelayAiSettings, messages: BridgeChatMessage[]): Promise<string> {
  const bridge = normalizeBridgeUrl(ai.bridgeUrl || '');
  if (!bridge) throw new Error('AI bridge URL belum diatur.');
  if (!ai.model || !ai.model.trim()) throw new Error('Model AI belum dipilih.');
  const body = {
    messages,
    settings: {
      baseUrl: relayBase(ai),
      apiKey: (ai.apiKey || '').trim(),
      model: (ai.model || '').trim(),
      thinking: ai.thinking || 'low',
    },
  };

  const resp = await fetch(`${bridge}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body),
  });

  if (!resp.ok && resp.status !== 200) {
    const text = await resp.text().catch(() => '');
    throw new Error(`AI bridge ${resp.status}: ${text.slice(0, 300)}`);
  }

  const raw = await resp.text();
  const content: string[] = [];
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const evt = JSON.parse(payload) as {
        delta?: { content?: string };
        error?: string;
        reply?: string;
        done?: boolean;
      };
      if (evt.error) throw new Error(evt.error);
      if (evt.delta?.content) content.push(evt.delta.content);
      if (evt.done && evt.reply && content.length === 0) content.push(evt.reply);
    } catch (err) {
      if (err instanceof Error && err.message && !err.message.startsWith('Unexpected')) throw err;
    }
  }

  const reply = content.join('');
  if (!reply.trim()) throw new Error('AI bridge mengembalikan respons kosong.');
  return reply;
}

/** Fetch the upstream model list through the bridge's /api/models endpoint. */
async function callBridgeModels(ai: RelayAiSettings): Promise<string[]> {
  const bridge = normalizeBridgeUrl(ai.bridgeUrl || '');
  if (!bridge) throw new Error('AI bridge URL belum diatur.');
  const resp = await fetch(`${bridge}/api/models`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings: { baseUrl: relayBase(ai), apiKey: (ai.apiKey || '').trim() } }),
  });
  const data = (await resp.json().catch(() => ({}))) as { models?: string[]; error?: string };
  if (!resp.ok || data.error) throw new Error(data.error || `Bridge ${resp.status}`);
  return data.models ?? [];
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '32mb' }));

  // Non-sensitive AI provider status (never returns API keys)
  app.get('/api/ai/provider-status', (_req, res) => {
    const geminiConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());
    const openAiCfg = getValidatedOpenAiCompatConfig();
    res.json({
      geminiConfigured,
      openaiCompatConfigured: openAiCfg.configured,
      openaiCompatHost: openAiCfg.host,
      openaiCompatDefaultModel: openAiCfg.defaultModel,
    });
  });

  // Test connection & fetch model list from user-supplied OpenAI-compatible endpoint
  app.post('/api/ai/openai-models', async (req, res) => {
    try {
      const body = req.body as { baseUrl?: string; apiKey?: string };
      const cfg = getValidatedOpenAiCompatConfig({
        baseUrl: body.baseUrl,
        apiKey: body.apiKey,
      });
      if (!cfg.configured) {
        res.status(400).json({ error: cfg.reason });
        return;
      }
      const modelsUrl = cfg.baseUrl.endsWith('/chat/completions')
        ? cfg.baseUrl.replace(/\/chat\/completions$/, '/models')
        : `${cfg.baseUrl}/models`;
      const resp = await fetch(modelsUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(20_000),
      });
      const rawText = await resp.text().catch(() => '');
      if (!resp.ok) {
        res.status(502).json({
          error: `Endpoint merespons ${resp.status}: ${rawText.slice(0, 200)}`,
        });
        return;
      }
      let models: string[] = [];
      try {
        const parsed = JSON.parse(rawText) as {
          data?: Array<{ id?: string }>;
          models?: Array<{ id?: string } | string>;
        };
        if (Array.isArray(parsed.data)) {
          models = parsed.data
            .map((m) => (typeof m?.id === 'string' ? m.id.trim() : ''))
            .filter(Boolean);
        } else if (Array.isArray(parsed.models)) {
          models = parsed.models
            .map((m) => (typeof m === 'string' ? m.trim() : typeof m?.id === 'string' ? m.id.trim() : ''))
            .filter(Boolean);
        }
      } catch {
        /* ignore non-standard model list body */
      }
      models = Array.from(new Set(models)).sort((a, b) => a.localeCompare(b));
      res.json({ ok: true, host: cfg.host, models });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal menghubungi endpoint OpenAI-compatible.',
      });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(createGeminiClient()) });
  });

  const handleGeneratePolyObject: express.RequestHandler = async (req, res) => {
    try {
      const body = req.body as {
        prompt?: string;
        category?: ObjectCategory;
        rigKind?: RigKind;
        referenceImageBase64?: string;
        referenceImageMimeType?: string;
        ai?: RelayAiSettings;
      };

      const promptText = String(body.prompt || '').trim();
      const validCategories: ObjectCategory[] = [
        'character',
        'weapon',
        'item',
        'fauna',
        'building',
        'flora',
        'rock',
      ];
      const category: ObjectCategory = validCategories.includes(body.category as ObjectCategory)
        ? (body.category as ObjectCategory)
        : 'character';

      if (!promptText && !body.referenceImageBase64) {
        res.status(400).json({
          error: 'Masukkan deskripsi objek atau unggah gambar referensi terlebih dahulu.',
        });
        return;
      }

      const rigKind: RigKind =
        typeof body.rigKind === 'string' && ALL_RIG_KINDS.includes(body.rigKind as RigKind)
          ? (body.rigKind as RigKind)
          : inferRigKind(category, promptText);
      const rigSpec = RIG_KIND_SPECS[rigKind];
      const std = CATEGORY_VOXEL_STANDARDS[category];

      const rigChecklist =
        rigKind === 'biped'
          ? 'MANDATORY V3 BIPED 15-BONE CHECKLIST: Assign EVERY primitive to our articulated 15-bone skeleton — pelvis, torso, backpack, head, leftUpperArm, leftForearm, leftHand, rightUpperArm, rightForearm, rightHand, leftThigh, leftShin, leftFoot, rightThigh, rightShin, rightFoot (plus optional tail for apes/monkeys)! Build 28 to 52 sculpted primitives grounded at Y=0.0.'
          : rigKind === 'prop_static'
          ? 'MANDATORY DETAIL CHECKLIST: Build 16 to 34 sculpted connected primitives resting cleanly at Y=0.0. Optionally tag rotating dishes/fans as part:"rotor" or "turret".'
          : `MANDATORY V3 "${rigKind}" RIG CHECKLIST: Assign "part" on EVERY primitive using these exact bone names so V3 skeletal animation works cleanly — REQUIRED: [${rigSpec.requiredParts.join(', ')}]${rigSpec.optionalParts.length ? `, OPTIONAL: [${rigSpec.optionalParts.join(', ')}]` : ''}. Build 18 to 38 richly sculpted connected primitives facing +Z and resting at Y=0.0!`;

      const baseUserPrompt = [
        `Target Category: "${category}", Target Rig Kind: "${rigKind}" (${rigSpec.labelEn} — ${rigSpec.examplesEn}).`,
        `Schema: "mars-poly-v4", world meters, bounds: ${std.gridBounds}. Per-primitive "shading": "smooth" (bodies/limbs/heads/tubes/lathe) atau "flat" (boxes/planks/roofs/crates/crystals). Selalu overlap sendi 0.01-0.03m (upperArm<->forearm, thigh<->shin) — engine auto-blends normals lintas sendi smooth. Setiap primitif WAJIB color + topColor + botColor. 20..42 primitif per karakter.`,
        'STYLE: Clean Blender-grade untextured medium-low-poly Gouraud-shaded 3D mesh (ZERO textures, ZERO voxel cubes!).',
        'Use the full sculptor toolkit: "tube", "extrude", "beveledBox", "lathe", "ellipsoid", "cylinder", "taperedBox", "cone", "box", "frond". Provide 3-point Gouraud gradients (topColor, color, botColor) on EVERY primitive.',
        category === 'character' || category === 'fauna'
          ? 'STRICT UNARMED CHARACTER RULE: NEVER bake or attach static weapons (swords, rifles, guns, pistols, staffs, spears, bows, daggers, shields) onto character/creature hands or bodies! Sculpt the character completely unarmed/bare-handed because weapons are dynamically equipped by the combat system.'
          : '',
        rigChecklist,
        'ANIMATED LIGHTS TIP: Whenever the model has glowing eyes, bioluminescent insect back pods, neon signs, beacons, crystals, or plasma cores, set "emissive": true AND add "emissiveAnim" ({ "mode": "blink"|"pulse"|"flicker"|"strobe"|"wave", "freq": 1.2..5.0, "phase": 0..6.28, "min": 0.05, "max": 1.9 })!',
        body.referenceImageBase64
          ? 'MULTI-ANGLE REFERENCE IMAGE RULE (CRITICAL): Study the attached reference image closely and match its exact colors & silhouette! If the image shows multiple turnaround views side-by-side, fuse them into ONE centered 3D object facing +Z (NEVER duplicate multiple figures side-by-side!).'
          : '',
        promptText
          ? `User Design Brief: ${promptText}`
          : 'Recreate the attached reference image faithfully as a complete sculpted untextured low-poly Gouraud 3D asset.',
        'Return ONLY the single valid JSON object matching the mars-poly-v4 format from the system instructions.',
      ]
        .filter(Boolean)
        .join('\n');

      // Server-side managed Gemini API (process.env.GEMINI_API_KEY)
      const ai = createGeminiClient();
      if (!ai) {
        res.status(500).json({
          error:
            'Belum ada penyedia AI. Isi Provider + API Key + Model di Menu Sistem › AI Model, atau set GEMINI_API_KEY di server.',
        });
        return;
      }

      const imagePart: { inlineData: { mimeType: string; data: string } } | null =
        body.referenceImageBase64 && typeof body.referenceImageBase64 === 'string'
          ? {
              inlineData: {
                mimeType:
                  typeof body.referenceImageMimeType === 'string' &&
                  /^image\/(png|jpeg|jpg|webp)$/i.test(body.referenceImageMimeType)
                    ? body.referenceImageMimeType
                    : 'image/png',
                data: body.referenceImageBase64.replace(/^data:[^;]+;base64,/, ''),
              },
            }
          : null;

      const runAttempt = async (extraFeedback?: string): Promise<CustomVoxelBlueprint | null> => {
        const parts: Array<
          { inlineData: { mimeType: string; data: string } } | { text: string }
        > = [];
        if (imagePart) parts.push(imagePart);
        parts.push({
          text: extraFeedback
            ? `${baseUserPrompt}\n\nCORRECTION REQUIRED FROM PREVIOUS ATTEMPT: ${extraFeedback}\nYou MUST output a complete, richly detailed mars-poly-v4 JSON model with rigKind "${rigKind}" and proper bone parts now.`
            : baseUserPrompt,
        });

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: { parts },
          config: {
            systemInstruction: EXTERNAL_AI_SYSTEM_PROMPT,
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          },
        });

        const rawText = (response.text ?? '').trim();
        if (!rawText) return null;

        const parsed = parseJsonFromGemini(rawText);
        const validated = validateAndNormalizeBlueprint({
          ...(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}),
          schemaVersion: 'mars-poly-v3',
          category,
          rigKind,
          voxelScale: 1.0,
        });
        return validated.ok ? validated.blueprint : null;
      };

      let bestBp: CustomVoxelBlueprint | null = null;
      let bestTris = -1;
      let lastReason = 'Model yang dihasilkan terlalu sederhana.';

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const bp = await runAttempt(attempt === 0 ? undefined : lastReason);
          if (!bp) {
            lastReason = 'Output JSON kosong atau tidak memiliki array primitives yang valid.';
            continue;
          }
          const quality = evaluateBlueprintQuality(bp);
          if (quality.triangleCount > bestTris) {
            bestBp = bp;
            bestTris = quality.triangleCount;
          }
          if (quality.ok) {
            res.json({ blueprint: bp });
            return;
          }
          lastReason = quality.reason || lastReason;
        } catch (attemptErr) {
          lastReason = attemptErr instanceof Error ? attemptErr.message : 'Gagal parse JSON.';
          if (attempt === 1 && !bestBp) throw attemptErr;
        }
      }

      if (bestBp && bestBp.primitives.length >= 4) {
        res.json({ blueprint: bestBp });
        return;
      }

      res.status(422).json({
        error: `Gemini menghasilkan model kurang lengkap (${lastReason}). Coba klik Generate sekali lagi atau perjelas deskripsi.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi Gemini API.';
      console.error('[Gemini Low-Poly Generator Error]', err);
      res.status(500).json({ error: msg });
    }
  };

  app.post('/api/gemini/generate-poly-object', handleGeneratePolyObject);
  app.post('/api/gemini/generate-voxel-object', handleGeneratePolyObject);

  // Relay an upstream model-list / connection test through the AI bridge.
  app.post('/api/ai/models', async (req, res) => {
    try {
      const { ai } = req.body as { ai?: RelayAiSettings };
      if (!ai) {
        res.status(400).json({ error: 'Setelan AI tidak terkirim.' });
        return;
      }
      const models = await callBridgeModels(ai);
      res.json({ models });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Gagal mengambil daftar model.' });
    }
  });

  // =========================================================================
  // AI LIVING ACTOR ROLE COMPILER (Free-text role -> Autonomous Waypoints & Plan)
  // =========================================================================
  app.post('/api/gemini/generate-actor-role', async (req, res) => {
    try {
      const body = req.body as {
        name?: string;
        objectId?: string;
        objectLabel?: string;
        rigKind?: RigKind;
        rolePrompt?: string;
        anchorX?: number;
        anchorZ?: number;
        landmarks?: { name: string; x: number; z: number; radius?: number; kind?: string }[];
        ai?: RelayAiSettings;
      };

      const rolePrompt = String(body.rolePrompt || '').trim();
      if (!rolePrompt) {
        res.status(400).json({
          error: 'Masukkan deskripsi role/tugas terlebih dahulu (contoh: "tugas menjaga koloni A").',
        });
        return;
      }

      const anchorX = Number.isFinite(Number(body.anchorX)) ? Number(body.anchorX) : 10;
      const anchorZ = Number.isFinite(Number(body.anchorZ)) ? Number(body.anchorZ) : 10;
      const rigKind: RigKind =
        typeof body.rigKind === 'string' && ALL_RIG_KINDS.includes(body.rigKind as RigKind)
          ? (body.rigKind as RigKind)
          : 'biped';
      const actorName = String(body.name || body.objectLabel || body.objectId || 'Actor').trim();
      const rigSpec = RIG_KIND_SPECS[rigKind];

      const landmarksList = Array.isArray(body.landmarks)
        ? body.landmarks
            .slice(0, 32)
            .map(
              (l) =>
                `- ${String(l.name)} at (${Math.round(Number(l.x) || 0)}, ${Math.round(
                  Number(l.z) || 0
                )})${l.radius ? ` radius~${Math.round(Number(l.radius))}` : ''}${
                  l.kind ? ` [${l.kind}]` : ''
                }`
            )
            .join('\n')
        : '- Koloni Primus / Koloni A at (10, 10) radius~14 [colony]';

      const systemInstruction = `You are the Autonomous NPC & Creature Behavior Director for "Red Shaft: Primus", a 2.5D Mars Frontier RPG engine.
Your job is to translate a user's natural-language role description (in Indonesian or English) for a placed living entity (robot, colonist, guard, animal, bird, insect) into a concrete, executable JSON behavior plan in world tile coordinates (X, Z).

AVAILABLE MODES (choose the single best fit):
- "patrol_loop": walks a closed loop around a perimeter (ideal for "menjaga koloni A", "patroli keliling bangunan", "mengelilingi kafe"). Give 4 to 8 well-spaced perimeter waypoints!
- "patrol_pingpong": walks back and forth between 2 to 5 points (ideal for "mondar-mandir di jalan", "jaga gerbang kiri-kanan", "bolak-balik antara kafe dan hanggar").
- "guard_post": stands guard at a post, periodically scanning left/right and doing short perimeter checks (ideal for "berdiri jaga pintu", "penjaga pos"). Give 1 to 3 tight nearby points.
- "wander_zone": organically roams around a zone radius (ideal for "berkeliaran", "mencari makan", "santai di sekitar koloni", wildlife).
- "orbit_sky": flies smoothly in the air around a center or waypoints (ideal for flying birds, drones, hovering bots — set altitudeOffset 2.6..5.2).
- "work_station": works at 1 to 4 stations with "work" / "crouch" animations (ideal for "memperbaiki generator", "menambang", "teknisi").
- "follow_player": follows the player around the world (ideal for "ikuti pemain", "teman perjalanan", "bodyguard player").

COORDINATE & NAVIGATION RULES:
1. If the user mentions a landmark (e.g., "koloni A", "koloni", "kafe", "hanggar", "rumah kaca", "pos relay", "gua timur", or a custom placed building), match it to the closest landmark from WORLD LANDMARKS and build waypoints cleanly AROUND its perimeter (avoid putting waypoints directly inside a solid building center — stay 3 to 9 tiles outside building centers or along clear walkways!).
2. Note: "Koloni A" or "Koloni" refers to Koloni Primus centered around (10, 10) with buildings spanning roughly X: 2..20, Z: 2..18. A great colony perimeter guard patrol circles roughly X: 1..22, Z: 1..20 or patrols the main road/plaza around (10, 11).
3. If the user does NOT name a specific far landmark (e.g., "mondar-mandir di sini", "jaga sekitar sini"), build all waypoints relative to the actor's placed anchor (${anchorX}, ${anchorZ}) within 3 to 12 tiles!
4. Keep every waypoint within ±75 tiles of (${anchorX}, ${anchorZ}).
5. Pick animations suited to rigKind "${rigKind}":
   - biped moveAnim: "walk" or "run"; idleAnim/waypoint anim: "idle", "idle_look", "idle_stretch", "work", "crouch", "battle_aim", "jump"
   - quadruped/reptile moveAnim: "walk"; idleAnim: "idle"
   - serpent moveAnim: "slither"; idleAnim: "idle"
   - insect_hexapod moveAnim: "skitter"; idleAnim: "idle"
   - bird_ground moveAnim: "hop"; idleAnim: "peck" or "idle"
   - bird_flying moveAnim: "fly"; idleAnim: "fly"
6. Speed in tiles/sec: calm walk 1.4..2.0, brisk patrol 2.1..2.6, sprint/urgent 3.0..3.8, flying 2.4..3.6.
7. Output STRICT JSON ONLY matching this exact schema:
{
  "mode": "${ALL_LIVING_ACTOR_MODES.join(' | ')}",
  "summaryId": "Ringkasan perilaku AI dalam Bahasa Indonesia (maks 120 karakter)",
  "summaryEn": "Short English summary of the AI behavior (max 120 chars)",
  "speed": 1.9,
  "isRunning": false,
  "wanderRadius": 7,
  "altitudeOffset": 0,
  "idleAnim": "idle_look",
  "moveAnim": "walk",
  "faction": "friendly | neutral | wildlife",
  "waypoints": [
    { "x": 10, "z": 10, "waitSec": 2.0, "anim": "idle_look", "lookAtDeg": 90 }
  ],
  "barkLines": ["Kalimat singkat karakter sesuai tugasnya (Bahasa Indonesia)", "Kalimat kedua"]
}`;

      const userPrompt = [
        `ACTOR NAME: "${actorName}"`,
        `MODEL ID: "${body.objectId || 'unknown'}" (${body.objectLabel || actorName})`,
        `RIG KIND: "${rigKind}" (${rigSpec.labelEn})`,
        `PLACED ANCHOR POSITION: (${anchorX}, ${anchorZ})`,
        `WORLD LANDMARKS:\n${landmarksList}`,
        `USER ROLE INSTRUCTION: "${rolePrompt}"`,
        `Compile the autonomous behavior plan JSON now.`,
      ].join('\n\n');

      // Server-side managed Gemini API
      const ai = createGeminiClient();
      if (!ai) {
        res.status(500).json({
          error:
            'Belum ada penyedia AI. Isi Provider + API Key + Model di Menu Sistem › AI Model, atau set GEMINI_API_KEY di server.',
        });
        return;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userPrompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini mengembalikan respons kosong. Coba lagi.' });
        return;
      }

      const parsed = parseJsonFromGemini(rawText);
      const plan = normalizeBehaviorPlan(parsed, anchorX, anchorZ, rigKind, rolePrompt);
      res.json({ plan });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi Gemini AI Role Compiler.';
      console.error('[Gemini Actor Role Error]', err);
      res.status(500).json({ error: msg });
    }
  });

  // =========================================================================
  // AI MISSION BRIEF GENERATOR (boss-hunt brief, strict JSON, clamped server-side)
  // =========================================================================
  const MISSION_ITEM_WHITELIST = [
    'wpn_laser_pistol',
    'wpn_plasma_rifle',
    'wpn_electric_sword',
    'wpn_thrown_rock',
    'wpn_frag_grenade',
    'wpn_rocket_launcher',
    'itm_mars_bread',
    'itm_medicine',
    'itm_stim_pack',
    'itm_power_cell',
  ];

  const clampMissionBrief = (raw: unknown, hint: number) => {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const str = (v: unknown, fb: string, max = 140) =>
      typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fb;
    const num = (v: unknown, lo: number, hi: number, fb: number) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fb;
    };
    const rig =
      typeof r.bossRigKind === 'string' && ALL_RIG_KINDS.includes(r.bossRigKind as RigKind)
        ? (r.bossRigKind as RigKind)
        : 'quadruped';
    const items = Array.isArray(r.itemIds)
      ? r.itemIds
          .filter((i): i is string => typeof i === 'string' && MISSION_ITEM_WHITELIST.includes(i))
          .slice(0, 2)
      : [];
    const diff = num(r.difficulty, 1, 5, 3);
    return {
      titleId: str(r.titleId, 'Buruan Boss Mars'),
      titleEn: str(r.titleEn, 'Mars Boss Hunt'),
      briefId: str(r.briefId, 'Jejak makhluk raksasa terdeteksi di luar koloni. Basmi sebelum korban berjatuhan.', 260),
      briefEn: str(r.briefEn, 'A massive creature signature was detected outside the colony. Put it down before the body count rises.', 260),
      bossNameId: str(r.bossNameId, 'Boss Mars'),
      bossNameEn: str(r.bossNameEn, 'Mars Boss'),
      bossPromptId: str(r.bossPromptId, 'makhluk boss buas mars', 200),
      bossPromptEn: str(r.bossPromptEn, 'vicious alien boss creature', 200),
      bossRigKind: rig,
      difficulty: num(diff, Math.max(1, hint - 1), Math.min(5, hint + 1), hint),
      credits: num(r.credits, 120, 900, Math.max(150, hint * 130)),
      itemIds: items,
    };
  };

  const missionBriefSystemInstruction = `You are the Mission Designer for "Red Shaft: Primus", a Mars frontier turn-based RPG.
Design ONE boss-hunt mission brief for the mission board. Respond ONLY with a single JSON object matching this schema:

{
  "titleId": "Judul misi menarik dalam Bahasa Indonesia (max 60 karakter)",
  "titleEn": "Catchy English mission title (max 60 chars)",
  "briefId": "Ringkasan singkat Bahasa Indonesia, 1-2 kalimat (max 200 karakter)",
  "briefEn": "Short English summary, 1-2 sentences (max 200 chars)",
  "bossNameId": "Nama sang boss dalam Bahasa Indonesia",
  "bossNameEn": "English boss name",
  "bossPromptId": "Deskripsi visual boss untuk generator model 3D, Bahasa Indonesia",
  "bossPromptEn": "Vivid one-sentence VISUAL description of the boss for a low-poly 3D generator: species/body shape, armor/plating, glowing accents, silhouette. No story text.",
  "bossRigKind": "biped | quadruped | insect_hexapod | reptile | serpent",
  "difficulty": 1,
  "credits": 300,
  "itemIds": ["wpn_plasma_rifle"]
}

RULES:
- difficulty 1..5 (boss HP scales with it client-side).
- credits 150..600 (the player pays insurance = 50 + 5% of credits, so rewards must feel worth it).
- itemIds: ONLY from this whitelist, 1 to 2 entries: wpn_laser_pistol, wpn_plasma_rifle, wpn_electric_sword, wpn_thrown_rock, wpn_frag_grenade, wpn_rocket_launcher, itm_mars_bread, itm_medicine, itm_stim_pack, itm_power_cell.
- bossRigKind must fit the creature (insect/beetle -> insect_hexapod, wolf/lizard beast -> quadruped, snake -> serpent, humanoid raider -> biped, croc -> reptile).
- No markdown, no commentary — JSON only.`;

  const missionBriefUserPrompt = `Generate the boss-hunt mission brief JSON now. Make the boss feel menacing and distinctly Martian. Vary the species (do not always pick the same rig kind).`;

  const handleGenerateMissionBrief: express.RequestHandler = async (req, res) => {
    try {
      const body = req.body as { ai?: RelayAiSettings; difficultyHint?: number };
      const hint = Math.min(5, Math.max(1, Math.round(Number(body.difficultyHint) || 3)));
      const briefUserPrompt = `${missionBriefUserPrompt}
TARGET DIFFICULTY: ${hint} (hard band ${Math.max(1, hint - 1)}..${Math.min(5, hint + 1)}).
Scale credits roughly 110-150 x difficulty (diff ${hint} -> ~${hint * 130} CR) and make the boss's visual menace match that tier.`;
      // Server-side managed Gemini API
      const ai = createGeminiClient();
      if (!ai) {
        res.status(500).json({
          error:
            'Belum ada penyedia AI. Isi Provider + API Key + Model di Menu Sistem › AI Model, atau set GEMINI_API_KEY di server.',
        });
        return;
      }
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: briefUserPrompt,
        config: {
          systemInstruction: missionBriefSystemInstruction,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini mengembalikan respons kosong. Coba lagi.' });
        return;
      }
      const parsed = parseJsonFromGemini(rawText);
      res.json({ brief: clampMissionBrief(parsed, hint) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi AI Mission Designer.';
      console.error('[Gemini Mission Brief Error]', err);
      res.status(500).json({ error: msg });
    }
  };

  app.post('/api/mission/generate-brief', handleGenerateMissionBrief);

  // ==========================================================================
  // SCENARIO STUDIO — chat AI yang mengubah scenario.json.
  // AI hanya menulis DATA (JSON), tidak pernah kode. Client memvalidasi hasilnya;
  // kalau tidak valid, AI diminta memperbaiki.
  // ==========================================================================
  const studioSystemPrompt = buildScenarioDirectorPrompt(AGENT_GUIDE_TEXT);

  const handleStudioChat: express.RequestHandler = async (req, res) => {
    try {
      const body = req.body as {
        ai?: RelayAiSettings;
        messages?: { role: 'user' | 'assistant'; content: string; images?: unknown }[];
        images?: unknown;
        scenarioHint?: string;
        inventory?: string;
      };
      const messages = Array.isArray(body.messages) ? body.messages.slice(-24) : [];
      if (messages.length === 0) {
        res.status(400).json({ error: 'Belum ada pesan.' });
        return;
      }

      const systemParts = [studioSystemPrompt];
      if (body.inventory) {
        systemParts.push(
          `INVENTARIS PROYEK (dari engine, real-time — SATU-SATUNYA katalog aset yang boleh dipakai):\n${body.inventory.slice(0, 12000)}`,
        );
      }
      if (body.scenarioHint) {
        systemParts.push(`SKENARIO SAAT INI (rujukan, jangan diulang ke pemain):\n${body.scenarioHint.slice(0, 9000)}`);
      }

      const topLevelImages = sanitizeReferenceImages(body.images);
      const turns: UnifiedAiTurn[] = messages.map((m, idx) => {
        const msgImages = sanitizeReferenceImages(m.images);
        const attached =
          idx === messages.length - 1 && m.role === 'user' && topLevelImages.length > 0
            ? [...msgImages, ...topLevelImages].slice(0, 3)
            : msgImages;
        return {
          role: m.role === 'assistant' ? 'assistant' : 'user',
          text: typeof m.content === 'string' ? m.content : '',
          images: attached.length > 0 ? attached : undefined,
        };
      });

      const rawText = await generateAiText({
        provider: body.ai?.provider,
        geminiModel: body.ai?.model,
        openaiModel: body.ai?.openaiModel,
        openaiBaseUrl: body.ai?.baseUrl,
        openaiApiKey: body.ai?.apiKey,
        systemInstruction: systemParts.join('\n\n'),
        turns,
        thinkingLevel: ThinkingLevel.LOW,
      });

      res.json({ reply: rawText });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi AI Studio.';
      console.error('[Studio Chat Error]', err);
      res.status(500).json({ error: msg });
    }
  };

  app.post('/api/studio/chat', handleStudioChat);

  // -------------------------------------------------------------------------
  // STUDIO THEME LIST — endpoint kecil SATU tugas: hasilkan daftar aset tema.
  // Prompt chat utama terlalu besar sehingga model kadang menolak / menawarkan
  // "recast" model Mars. Di sini promptnya pendek sehingga respons deterministik.
  // -------------------------------------------------------------------------
  const themeListSystemPrompt = `Kamu generator daftar aset 3D untuk engine game low-poly.
TUGAS SATU-SATUNYA: keluarkan SATU blok json berisi daftar aset tema. TANPA teks lain, TANPA penjelasan.

Engine punya GENERATOR 3D: setiap aset di daftar akan dibuat sebagai model low-poly BARU
dari prompt-nya. Generator bisa membuat APA PUN: heli, jeep, pohon, desa, tentara, naga.
DILARANG menolak. DILARANG menawarkan model bawaan atau "recast". Langsung keluarkan json.

Format persis:
\`\`\`json
{
  "themeId": "vietnam_1968",
  "nameId": "Vietnam 1968",
  "nameEn": "Vietnam 1968",
  "assets": [
    { "id": "vc_soldier", "category": "character", "rigKind": "biped", "role": "enemy",
      "prompt": "Prajurit Viet Cong berseragam jas hujan zaitun, topi menjing, membawa senapan karbin, postur berjaga" }
  ]
}
\`\`\`

ATURAN:
- 12..24 aset. id kebab-case tanpa spasi (huruf kecil, angka, underscore).
- WAJIB mencakup: protagonis/hero, musuh biasa, musuh boss/perwira, NPC/penduduk (2-3),
  flora khas (2-3), bangunan (2-3: rumah, markas, jembatan), kendaraan (1-2), senjata khas era (2-3), item khas (1-2).
- category: character | fauna | building | flora | rock | weapon | item
- rigKind: biped | quadruped | reptile | serpent | bird_flying | bird_ground | insect_hexapod | vegetation | prop_static
- prompt = deskripsi visual 1-2 kalimat SPESIFIK (warna, bentuk, material, era) dalam Bahasa Indonesia
  untuk generator model low-poly. Hindari kata abstrak; sebut bentuk konkret.`;

  /** Parse & validasi balasan AI jadi daftar aset tema (fallback themeId bila perlu). */
  function parseThemeListReply(
    reply: string,
    fallbackThemeId: string
  ): { themeId: string; nameId?: string; nameEn?: string; assets: { id: string; category: string; rigKind?: string; prompt: string }[] } | null {
    const fences = [...reply.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
    let parsed: Record<string, unknown> | null = null;
    for (let i = fences.length - 1; i >= 0; i--) {
      try {
        const v = JSON.parse(fences[i][1].trim()) as Record<string, unknown>;
        if (v && Array.isArray(v.assets)) { parsed = v; break; }
      } catch { /* coba fence berikutnya */ }
    }
    if (!parsed) {
      const first = reply.indexOf('{');
      const last = reply.lastIndexOf('}');
      if (first >= 0 && last > first) {
        try {
          const v = JSON.parse(reply.slice(first, last + 1)) as Record<string, unknown>;
          if (v && Array.isArray(v.assets)) parsed = v;
        } catch { /* tetap null */ }
      }
    }
    if (!parsed) return null;
    const assets = (parsed.assets as unknown[])
      .filter(
        (a): a is Record<string, unknown> =>
          !!a && typeof (a as Record<string, unknown>).id === 'string' &&
          typeof (a as Record<string, unknown>).prompt === 'string'
      )
      .map((a) => ({
        id: String(a.id).trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_'),
        category: typeof a.category === 'string' ? a.category : 'prop_static',
        rigKind: typeof a.rigKind === 'string' ? a.rigKind : undefined,
        role: a.role === 'hero' || a.role === 'enemy' || a.role === 'npc' ? (a.role as 'hero' | 'enemy' | 'npc') : undefined,
        prompt: String(a.prompt),
      }))
      .filter((a) => a.id.length > 0 && a.prompt.length > 3);
    if (assets.length < 8) return null;
    const themeId =
      typeof parsed.themeId === 'string' && parsed.themeId.trim().length > 0
        ? parsed.themeId.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_')
        : fallbackThemeId;
    return {
      themeId,
      nameId: typeof parsed.nameId === 'string' ? parsed.nameId : undefined,
      nameEn: typeof parsed.nameEn === 'string' ? parsed.nameEn : undefined,
      assets,
    };
  }

  const handleStudioThemeList: express.RequestHandler = async (req, res) => {
    try {
      const body = req.body as {
        ai?: RelayAiSettings;
        themeId?: string;
        themeName?: string;
        description?: string;
        count?: number;
      };
      const description = (body.description ?? '').trim();
      if (description.length < 3) {
        res.status(400).json({ error: 'Deskripsi tema terlalu pendek.' });
        return;
      }
      const count = Math.max(12, Math.min(24, body.count ?? 16));
      const themeId = (body.themeId ?? '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'theme_custom';
      const userMsg = [
        `Tema: ${body.themeName?.trim() || themeId}`,
        `Setting/deskripsi: ${description.slice(0, 1500)}`,
        `Jumlah aset: ${count}`,
        `Keluarkan blok json daftar aset sekarang.`,
      ].join('\n');

      // Dua percobaan: percobaan ke-2 menyertakan koreksi eksplisit (model
      // kadang membuka dengan kalimat pembuka sebelum blok json).
      let parsed: ReturnType<typeof parseThemeListReply> = null;
      let lastReply = '';
      for (let attempt = 1; attempt <= 2 && !parsed; attempt++) {
        let reply = '';
        const userContent =
          attempt === 1
            ? userMsg
            : `${userMsg}\n\nPENTING: balasan sebelumnya TIDAK VALID. Keluarkan HANYA satu blok \`\`\`json\nberisi themeId, nameId, nameEn, dan 12-24 objek di array "assets" — tanpa kalimat pembuka/penutup.`;
        const ai = createGeminiClient();
        if (!ai) {
          res.status(500).json({
            error: 'GEMINI_API_KEY belum dikonfigurasi di server.',
          });
          return;
        }
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [{ role: 'user', parts: [{ text: userContent }] }],
          config: { systemInstruction: themeListSystemPrompt, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
        });
        reply = (response.text ?? '').trim();
        lastReply = reply;
        parsed = parseThemeListReply(reply, themeId);
      }

      if (!parsed) {
        console.error('[Studio Theme List] Balasan tidak valid:', lastReply.slice(0, 300));
        res.status(502).json({
          error:
            'AI tidak mengembalikan daftar aset yang valid (2 percobaan). Coba lagi, atau pakai tema yang sudah ada di database.',
        });
        return;
      }
      res.json({ themeList: parsed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi AI.';
      console.error('[Studio Theme List Error]', err);
      res.status(500).json({ error: msg });
    }
  };

  app.post('/api/studio/theme-list', handleStudioThemeList);

  // =========================================================================
  // V4 STYLIZED LOW-POLY 3D MESH (3d_gen_v4 ARTICULATED SCULPTOR + MATTE PBR)
  // =========================================================================
  // V4_MESH_SYSTEM_PROMPT imported from ./src/engine/aiSystemPrompts.ts

  app.post('/api/assets/generate-v4', async (req, res) => {
    try {
      const body = req.body as {
        prompt?: string;
        category?: string;
        rigKind?: string;
        shadingMode?: 'pbr' | 'gouraud';
        surfaceStyle?: 'faceted' | 'smooth';
        handedness?: 'right' | 'left';
        genreContext?: string;
        model?: string;
        provider?: string;
        openaiModel?: string;
        ai?: RelayAiSettings;
        images?: unknown;
        existingBlueprint?: unknown;
      };
      const images = sanitizeReferenceImages(body.images);
      const promptText = (body.prompt ?? '').trim();
      if (!promptText && images.length === 0) {
        res.status(400).json({ error: 'Prompt deskripsi atau gambar referensi aset 3D wajib diisi.' });
        return;
      }
      const provider = body.provider ?? body.ai?.provider;
      const geminiModel = body.model ?? body.ai?.model;
      const openaiModel = body.openaiModel ?? body.ai?.openaiModel;
      const targetRig = body.rigKind || (body.category === 'character' ? 'biped' : '');
      const isBipedRig = targetRig === 'biped' || targetRig === 'mech' || (body.category === 'character' && !targetRig);

      let rigAnatomyRule = '';
      if (isBipedRig) {
        rigAnatomyRule =
          'MANDATORY BIPED RIG: Sculpt this character STRICTLY UNARMED (bare hands, NO static sword, gun, rifle, staff, or shield!) facing +Z with anatomical RIGHT at -X and anatomical LEFT at +X, using full multi-segment articulated bone names (pelvis, spine, torso, neck, head, leftUpperArm, leftForearm, leftHand, rightUpperArm, rightForearm, rightHand, leftThigh, leftShin, leftFoot, rightThigh, rightShin, rightFoot), boots/feet grounded at Y=0, and 0.02m overlapping joints.';
      } else if (body.category === 'creature' || targetRig === 'bird_flying' || targetRig === 'quadruped' || targetRig === 'reptile') {
        rigAnatomyRule =
          `MANDATORY CREATURE ANATOMY (${targetRig || 'creature'}): Sculpt a natural UNARMED creature facing +Z (anatomical RIGHT at -X, LEFT at +X) with crisp stylized low-poly proportions (NO shiny round bowling-ball spheres, NO flat plank wings!). Build a connected horizontal multi-segment torso/chest/pelvis with contrasting belly, tapered arched neck, sculpted snout + jaw + horns, grounded legs & paws sitting cleanly at Y=0, tapering segmented tail, and if winged: angled wing arm + radiating golden/bone wing-finger struts + sharp scalloped extruded bat-wing membranes. Use ONLY the exact bone names for "${targetRig || 'quadruped'}" (NEVER humanoid arms!).`;
      }

      const userBrief = [
        `Design Request: ${promptText || 'Reconstruct the exact 3D subject shown in the attached reference image(s) with faithful low-poly silhouette, proportions, and matte colors.'}`,
        images.length > 0
          ? 'REFERENCE IMAGES ATTACHED: Study the silhouette, colors, outfit/materials, and proportions from the attached reference image(s) carefully and translate them into crisp stylized low-poly V4 geometry.'
          : '',
        body.category ? `Target Category: ${body.category}` : '',
        targetRig ? `Target Rig Kind: ${targetRig}` : '',
        body.shadingMode ? `Preferred Shading Mode: ${body.shadingMode}` : 'Preferred Shading Mode: pbr',
        body.surfaceStyle ? `Surface Style: ${body.surfaceStyle}` : 'Surface Style: faceted (crisp low-poly)',
        body.handedness && isBipedRig ? `Preferred Dominant Hand: ${body.handedness}` : '',
        body.genreContext ? `Game World Theme Context: ${body.genreContext}` : '',
        rigAnatomyRule,
        body.existingBlueprint
          ? `REFINE / UPGRADE THIS EXISTING BLUEPRINT (preserve good structure, improve low-poly silhouette & matte PBR materials per request):\n${JSON.stringify(body.existingBlueprint).slice(0, 7500)}`
          : '',
        'Produce 16-26 crisp stylized low-poly sculpted 3D parts (6-10 radial segments, matte organic roughness 0.75-0.90, metalness 0.0-0.06 except bare gold/steel trim, 3-point color gradients, accurate bone names). Return ONLY JSON.',
      ]
        .filter(Boolean)
        .join('\n');

      let lastErr = 'Output JSON tidak valid.';
      for (let attempt = 0; attempt < 2; attempt++) {
        const rawText = await generateAiText({
          provider,
          geminiModel,
          openaiModel,
          openaiBaseUrl: body.ai?.baseUrl,
          openaiApiKey: body.ai?.apiKey,
          systemInstruction: V4_MESH_SYSTEM_PROMPT,
          turns: [
            {
              role: 'user',
              text:
                attempt === 0
                  ? userBrief
                  : `${userBrief}\n\nPREVIOUS ATTEMPT FAILED (${lastErr}). Output a complete valid forge-mesh-v4 JSON with at least 12 articulated low-poly parts now.`,
              images: images.length > 0 ? images : undefined,
            },
          ],
          jsonMode: true,
          thinkingLevel: ThinkingLevel.LOW,
        });
        if (!rawText) continue;
        try {
          const parsed = parseJsonFromGemini(rawText);
          const validated = validateV4Blueprint(parsed);
          if (validated.ok) {
            if (body.shadingMode) validated.blueprint.shadingMode = body.shadingMode;
            validated.blueprint.surfaceStyle = body.surfaceStyle ?? validated.blueprint.surfaceStyle ?? 'faceted';
            if (body.handedness) validated.blueprint.handedness = body.handedness;
            res.json({ blueprint: validated.blueprint });
            return;
          }
          lastErr = validated.error;
        } catch (parseErr) {
          lastErr = parseErr instanceof Error ? parseErr.message : 'JSON parse error';
        }
      }
      res.status(422).json({ error: `Gagal menyusun model 3D V4 (${lastErr}). Coba perjelas prompt.` });
    } catch (err) {
      console.error('[V4 Asset Generator Error]', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menghubungi penyedia AI.' });
    }
  });

  // =========================================================================
  // 16-BIT RETRO AI MIDI MUSIC COMPOSER (Standard Gemini JSON → Web Audio)
  // =========================================================================
  // RETRO_MUSIC_SYSTEM_PROMPT imported from ./src/engine/aiSystemPrompts.ts

  app.post('/api/audio/generate-music', async (req, res) => {
    try {
      const body = req.body as {
        prompt?: string;
        context?: MusicContextSlot;
        genre?: string;
        bpmHint?: number;
        model?: string;
        provider?: string;
        openaiModel?: string;
        ai?: RelayAiSettings;
      };
      const promptText = (body.prompt ?? '').trim();
      if (!promptText) {
        res.status(400).json({ error: 'Prompt musik wajib diisi.' });
        return;
      }
      const slot: MusicContextSlot = body.context || 'explore';
      const rawText = await generateAiText({
        provider: body.provider ?? body.ai?.provider,
        geminiModel: body.model ?? body.ai?.model,
        openaiModel: body.openaiModel ?? body.ai?.openaiModel,
        openaiBaseUrl: body.ai?.baseUrl,
        openaiApiKey: body.ai?.apiKey,
        systemInstruction: RETRO_MUSIC_SYSTEM_PROMPT,
        turns: [
          {
            role: 'user',
            text: [
              `Compose a 64-step 5-channel original 16-bit MIDI track for this game scene:`,
              `Prompt: ${promptText}`,
              `Scene Context Slot: ${slot}`,
              body.genre ? `Game Genre: ${body.genre}` : '',
              body.bpmHint ? `Suggested BPM: ${body.bpmHint}` : '',
              `Ensure rich harmonic chords, catchy melody across all 4 bars (steps 0..63), rhythmic bassline, and crisp percussion.`,
            ]
              .filter(Boolean)
              .join('\n'),
          },
        ],
        jsonMode: true,
        thinkingLevel: ThinkingLevel.LOW,
      });
      const parsed = parseJsonFromGemini(rawText);
      const track = normalizeSnesTrack(parsed, slot);
      res.json({ track });
    } catch (err) {
      console.error('[Music Generator Error]', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat musik.' });
    }
  });

  // =========================================================================
  // MULTI-WAVE AI SFX DESIGNER (Standard Gemini JSON → Web Audio)
  // =========================================================================
  // RETRO_SFX_SYSTEM_PROMPT imported from ./src/engine/aiSystemPrompts.ts

  app.post('/api/audio/generate-sfx', async (req, res) => {
    try {
      const body = req.body as {
        prompt?: string;
        eventSlot?: SfxEventSlot;
        genre?: string;
        model?: string;
        provider?: string;
        openaiModel?: string;
        ai?: RelayAiSettings;
      };
      const promptText = (body.prompt ?? '').trim();
      if (!promptText) {
        res.status(400).json({ error: 'Prompt deskripsi SFX wajib diisi.' });
        return;
      }
      const slot: SfxEventSlot = body.eventSlot || 'custom';
      const rawText = await generateAiText({
        provider: body.provider ?? body.ai?.provider,
        geminiModel: body.model ?? body.ai?.model,
        openaiModel: body.openaiModel ?? body.ai?.openaiModel,
        openaiBaseUrl: body.ai?.baseUrl,
        openaiApiKey: body.ai?.apiKey,
        systemInstruction: RETRO_SFX_SYSTEM_PROMPT,
        turns: [
          {
            role: 'user',
            text: [
              `Design a punchy multi-wave layered SFX recipe for:`,
              `Prompt: ${promptText}`,
              `Event Slot: ${slot}`,
              body.genre ? `Game Genre: ${body.genre}` : '',
              `Use 2 to 4 thoughtfully mixed waveform/noise layers.`,
            ]
              .filter(Boolean)
              .join('\n'),
          },
        ],
        jsonMode: true,
        thinkingLevel: ThinkingLevel.LOW,
      });
      const parsed = parseJsonFromGemini(rawText);
      const sfx = normalizeSnesSfx(parsed, slot);
      res.json({ sfx });
    } catch (err) {
      console.error('[SFX Generator Error]', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat efek suara (SFX).' });
    }
  });

  // =========================================================================
  // AI THEME ASSET PACK GENERATOR (Optional 2D Map + Unarmed 3D PBR Assets + Audio)
  // =========================================================================
  app.post('/api/themes/generate', async (req, res) => {
    try {
      const body = req.body as {
        themeName?: string;
        prompt?: string;
        includeMap?: boolean;
        model?: string;
        provider?: string;
        openaiModel?: string;
        ai?: RelayAiSettings;
        images?: unknown;
      };
      const themeName = (body.themeName ?? '').trim();
      const promptText = (body.prompt ?? '').trim();
      const refImages = sanitizeReferenceImages(body.images);
      const includeMap = body.includeMap !== false;
      if (!themeName && !promptText && refImages.length === 0) {
        res.status(400).json({ error: 'Nama tema, deskripsi tema, atau gambar referensi wajib diisi.' });
        return;
      }

      const themeSystemPrompt = `You are a Principal 3D Game Art Director & Audio Designer for ForgeCraft 3D.
Create ONE complete, self-contained Theme Asset Pack JSON (e.g., "Vietnam 1968", "Feudal Japan", "Medieval Fantasy", "Cyberpunk Neo-Tokyo").
Every asset MUST strictly match the requested theme (ZERO Mars/astronaut leakage unless sci-fi Mars is requested).
If reference image(s) are attached, extract the visual style, color palette, silhouette, outfits, architecture, and weapons directly from the reference image(s).

CRITICAL RULES:
1. ALL "character" and "creature" 3D V4 blueprints MUST BE STRICTLY UNARMED (bare or gloved hands — NEVER sculpt static guns, swords, knives, staffs, or shields onto character arms/hands!).
   NEVER build 1-piece stick arms or 1-piece legs! Every biped character MUST use FULL multi-segment articulated bone names:
   "pelvis" (hips+belt+buckle), "torso" (sculpted lathe chest + chest gear), "neck", "head" (helmet/hood/face + eyes/visor), "backpack" or "cape",
   "leftUpperArm" (+X anatomical left: shoulder cap + upper arm cylinder), "leftForearm" (elbow cap + forearm cylinder + wrist cuff), "leftHand" (sculpted hand/glove),
   "rightUpperArm" (-X anatomical right), "rightForearm", "rightHand",
   "leftThigh" (+X), "leftShin" (knee pad + shin cylinder), "leftFoot" (boot upper + dark sole flush at y=0),
   "rightThigh" (-X), "rightShin", "rightFoot" — with 0.02–0.04m overlapping joints, varied PBR roughness/metalness, and "handedness": "right" (or "left")!
2. Include 4 V4 3D assets in "assetsV4":
   - 1 unarmed Hero character (category: "character", rigKind: "biped", 18-26 articulated PBR parts with full 3-segment arms & 3-segment legs)
   - 1 unarmed Enemy or Creature (category: "character" or "creature", 16-24 articulated PBR parts with full segmented limbs)
   - 1 themed Landmark/Building (category: "building", rigKind: "prop_static", 8-14 PBR parts)
   - 1 themed Standalone Weapon (category: "weapon", rigKind: "prop_static", 6-10 PBR parts) with "linkedSfxId" matching the generated weapon SFX id, "weaponCombatSlot", and "projectileStyle" ("arrow"|"magic"|"bullet"|"laser"|"rocket"|"grenade"|"rock").
3. Use valid V4 primitive kinds: "cylinder", "cone", "lathe", "tube", "capsule", "ellipsoid", "beveledBox", "box", "taperedBox", "torus", "blade", "ribbon", "frond".
4. Include "bgmExplore" (1 loopable 64-step MIDI BGM track) AND "weaponSfx" (1 multi-wave weapon SFX recipe).
5. ${includeMap ? 'Include "mapConfig" (ecosystem: "earth_temperate"|"earth_archipelago"|"volcanic_io"|"ice_europa"|"alien_biolum"|"mars", weather, seed).' : 'Set "mapConfig": null because this theme pack focuses strictly on 3D PBR assets and audio without a bundled world map.'}
6. Include "recruitHub" (themed recruitment bar/base camp/tavern with 2 recruits).

Return ONLY ONE valid JSON object with shape:
{
  "name": "Theme Name",
  "subtitle": "Short theme summary",
  "accentHex": "#22c55e",
  "combatThemeId": "fantasy|historical|pirate|crypt|cyberpunk|scifi",
  "defaultHeroName": "Hero Name",
  "mapConfig": ${includeMap ? '{ "ecosystem": "earth_temperate", "weather": "rain", "seed": 1968 }' : 'null'},
  "recruitHub": {
    "shortLabelId": "Pos Komando",
    "shortLabelEn": "Base Camp",
    "venueNameId": "Pos Komando & Rekrutmen",
    "venueNameEn": "Forward Base Camp",
    "keeperNameId": "Sersan Komandan",
    "keeperNameEn": "Camp Sergeant",
    "greetingId": "Pilih prajurit cadangan untuk bergabung ke regumu.",
    "greetingEn": "Select reserve soldiers to reinforce your squad.",
    "currencyLabel": "Supplies",
    "candidates": [
      { "id": "rec_1", "name": "Name 1", "roleId": "Medis", "roleEn": "Medic", "cost": 220, "blurbId": "Ahli medis lapangan.", "blurbEn": "Field medic specialist." },
      { "id": "rec_2", "name": "Name 2", "roleId": "Pengintai", "roleEn": "Scout", "cost": 260, "blurbId": "Ahli pengintaian.", "blurbEn": "Recon specialist." }
    ]
  },
  "assetsV4": [ ...4 forge-mesh-v4 PBR blueprints... ],
  "bgmExplore": { ...64-step 16-bit MIDI music JSON... },
  "weaponSfx": { ...multi-wave SFX JSON... }
}`;

      const rawText = await generateAiText({
        provider: body.provider ?? body.ai?.provider,
        geminiModel: body.model ?? body.ai?.model,
        openaiModel: body.openaiModel ?? body.ai?.openaiModel,
        openaiBaseUrl: body.ai?.baseUrl,
        openaiApiKey: body.ai?.apiKey,
        systemInstruction: themeSystemPrompt,
        turns: [
          {
            role: 'user',
            text: [
              `Theme Name: ${themeName || 'Custom Theme'}`,
              promptText ? `Theme Brief: ${promptText}` : '',
              refImages.length > 0
                ? 'Reference image(s) attached: match the palette, attire, architecture, and mood shown in the image(s).'
                : '',
              includeMap
                ? 'Generate a cohesive, authentic Theme Asset Pack with unarmed articulated 3D PBR characters, 1 themed building, 1 themed standalone weapon linked to its custom SFX, explore BGM, map config, and recruitment hub. Return ONLY JSON.'
                : 'Generate a cohesive, authentic Theme Asset Pack focusing on unarmed articulated 3D PBR characters, 1 themed building, 1 themed standalone weapon linked to its custom SFX, explore BGM, and recruitment hub (NO world map needed: mapConfig = null). Return ONLY JSON.',
            ]
              .filter(Boolean)
              .join('\n'),
            images: refImages,
          },
        ],
        jsonMode: true,
        thinkingLevel: ThinkingLevel.LOW,
      });

      if (!rawText) {
        res.status(502).json({ error: 'AI mengembalikan paket tema kosong.' });
        return;
      }
      const parsed = parseJsonFromGemini(rawText) as Record<string, unknown>;
      const rawAssets = Array.isArray(parsed.assetsV4) ? parsed.assetsV4 : [];
      const validatedAssets: AssetV4Blueprint[] = [];
      for (const item of rawAssets) {
        const v = validateV4Blueprint(item);
        if (v.ok) validatedAssets.push(v.blueprint);
      }
      const exploreTrack = parsed.bgmExplore
        ? normalizeSnesTrack(parsed.bgmExplore, 'explore')
        : null;
      const weaponSfx = parsed.weaponSfx
        ? normalizeSnesSfx(parsed.weaponSfx, 'attack_ranged')
        : null;

      // Ensure weapon asset links directly to the generated weaponSfx id
      if (weaponSfx) {
        const wpnAsset = validatedAssets.find((a) => a.category === 'weapon');
        if (wpnAsset && !wpnAsset.linkedSfxId) {
          wpnAsset.linkedSfxId = weaponSfx.id;
        }
      }

      res.json({
        theme: {
          name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : themeName || 'Custom Theme',
          subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle.trim() : promptText.slice(0, 90),
          accentHex: typeof parsed.accentHex === 'string' ? parsed.accentHex : '#f59e0b',
          combatThemeId: typeof parsed.combatThemeId === 'string' ? parsed.combatThemeId : 'fantasy',
          defaultHeroName: typeof parsed.defaultHeroName === 'string' ? parsed.defaultHeroName : 'Protagonist',
          includeMap,
          mapConfig: includeMap ? (parsed.mapConfig ?? {}) : null,
          recruitHub: parsed.recruitHub ?? null,
          assetsV4: validatedAssets,
          bgmExplore: exploreTrack,
          weaponSfx,
        },
      });
    } catch (err) {
      console.error('[AI Theme Pack Generator Error]', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat Theme Asset Pack.' });
    }
  });

  // -------------------------------------------------------------------------
  // CAMPAIGN STORAGE — 1 campaign = 1 folder/file JSON di server berisi semua
  // data game (skenario, peta hasil editing 2D, tema + aset). "Launch Game"
  // menyimpan ini lalu membuka /launch?campaign=<nama>.
  // -------------------------------------------------------------------------
  const CAMPAIGN_DIR = path.resolve(__dirname, 'campaigns');
  const campaignSlug = (raw: string): string =>
    (raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 48) || 'campaign';

  app.get('/api/campaign/list', (_req, res) => {
    try {
      if (!fs.existsSync(CAMPAIGN_DIR)) {
        res.json({ campaigns: [] });
        return;
      }
      const campaigns = fs
        .readdirSync(CAMPAIGN_DIR)
        .filter((f) => f.endsWith('.json'))
        .map((f) => {
          try {
            const data = JSON.parse(fs.readFileSync(path.join(CAMPAIGN_DIR, f), 'utf-8')) as {
              name?: string;
              updatedAt?: number;
              scenario?: { title?: { en?: string; id?: string } };
            };
            return {
              name: data.name ?? f.replace(/\.json$/, ''),
              title: data.scenario?.title?.en ?? data.scenario?.title?.id ?? data.name ?? f,
              updatedAt: data.updatedAt ?? 0,
            };
          } catch {
            return null;
          }
        })
        .filter(Boolean);
      res.json({ campaigns });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membaca campaign.' });
    }
  });

  app.post('/api/campaign/save', (req, res) => {
    try {
      const body = req.body as { name?: string; scenario?: unknown; map?: unknown; theme?: unknown };
      const name = campaignSlug(body.name ?? '');
      if (!body.scenario) {
        res.status(400).json({ error: 'Skenario wajib ada untuk menyimpan campaign.' });
        return;
      }
      fs.mkdirSync(CAMPAIGN_DIR, { recursive: true });
      const payload = {
        version: 1,
        name,
        updatedAt: Date.now(),
        scenario: body.scenario,
        map: body.map ?? null,
        theme: body.theme ?? null,
      };
      const file = path.join(CAMPAIGN_DIR, `${name}.json`);
      fs.writeFileSync(file, JSON.stringify(payload, null, 2));
      res.json({ ok: true, name, file: `campaigns/${name}.json` });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan campaign.' });
    }
  });

  // Static: aset campaign (gambar judul, dll) → /campaigns/<name>/title.png
  app.use('/campaigns', express.static(CAMPAIGN_DIR));

  // Generate gambar layar judul via Gemini (butuh GEMINI_API_KEY di server).
  app.post('/api/campaign/title-image', async (req, res) => {
    try {
      const body = req.body as { name?: string; prompt?: string };
      const name = campaignSlug(body.name ?? '');
      const prompt = (body.prompt ?? '').trim();
      if (!name || !prompt) {
        res.status(400).json({ error: 'name & prompt wajib.' });
        return;
      }
      const ai = createGeminiClient();
      if (!ai) {
        res.status(501).json({
          error:
            'Generate gambar membutuhkan GEMINI_API_KEY di server (Men Sistem › AI Model tanpa bridge). Seni prosedural tetap dipakai otomatis.',
        });
        return;
      }
      const models = ['gemini-3.1-flash-lite-image'];
      let b64: string | null = null;
      let lastErr = '';
      for (const model of models) {
        try {
          const response = await ai.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `${prompt}. Gaya: ilustrasi game 3D sinematik lebar, dramatis, tanpa teks.`,
                  },
                ],
              },
            ],
          });
          const parts = (response.candidates?.[0]?.content?.parts ?? []) as { inlineData?: { data?: string; mimeType?: string } }[];
          for (const part of parts) {
            if (part.inlineData?.data) {
              b64 = part.inlineData.data;
              break;
            }
          }
          if (b64) break;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err);
        }
      }
      if (!b64) {
        res.status(502).json({ error: `Model gambar gagal: ${lastErr || 'tidak ada output gambar'}` });
        return;
      }
      fs.mkdirSync(path.join(CAMPAIGN_DIR, name), { recursive: true });
      fs.writeFileSync(path.join(CAMPAIGN_DIR, name, 'title.png'), Buffer.from(b64, 'base64'));
      res.json({ ok: true, url: `/campaigns/${name}/title.png` });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal generate gambar.' });
    }
  });

  app.get('/api/campaign/get', (req, res) => {
    const name = campaignSlug(String(req.query.name ?? ''));
    const file = path.join(CAMPAIGN_DIR, `${name}.json`);
    if (!fs.existsSync(file)) {
      res.status(404).json({ error: `Campaign "${name}" tidak ditemukan.` });
      return;
    }
    try {
      res.json(JSON.parse(fs.readFileSync(file, 'utf-8')));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membaca campaign.' });
    }
  });

  // =========================================================================
  // PENYIMPANAN PROYEK GAME DI SERVER (lintas-PC)
  // Simpan/muat paket proyek penuh (aset 3D, audio, skenario, peta) di server,
  // sehingga bisa lanjut di PC lain. Data per-{ id }.
  //
  // PENTING: direktori data di luar folder repo (default ~/.forgecraft/projects)
  // agar watcher dev (tsx --watch / nodemon / vite) TIDAK me-restart server
  // setiap proyek disimpan — yang menyebabkan reload halaman berulang.
  // Bisa dioverride via env FORGECRAFT_PROJECTS_DIR.
  // =========================================================================
  const DEFAULT_PROJECTS_DIR = path.join(os.homedir(), '.forgecraft', 'projects');
  const PROJECTS_DIR = process.env.FORGECRAFT_PROJECTS_DIR || DEFAULT_PROJECTS_DIR;
  const projectSlug = (raw: string): string =>
    (raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 64) || 'project';

  // Migrasi sekali: salin proyek dari direktori lama (repo/projects) ke lokasi baru.
  try {
    const legacyDir = path.resolve(__dirname, 'projects');
    if (legacyDir !== PROJECTS_DIR && fs.existsSync(legacyDir)) {
      fs.mkdirSync(PROJECTS_DIR, { recursive: true });
      for (const f of fs.readdirSync(legacyDir)) {
        if (!f.endsWith('.json')) continue;
        const dst = path.join(PROJECTS_DIR, f);
        if (!fs.existsSync(dst)) fs.copyFileSync(path.join(legacyDir, f), dst);
      }
      console.info(`[Projects] Migrasi ${fs.readdirSync(legacyDir).filter((x) => x.endsWith('.json')).length} file dari projects/ lama ke ${PROJECTS_DIR}`);
    }
  } catch {
    /* abaikan */
  }

  app.get('/api/projects', (_req, res) => {
    try {
      if (!fs.existsSync(PROJECTS_DIR)) {
        res.json({ projects: [] });
        return;
      }
      const projects = fs
        .readdirSync(PROJECTS_DIR)
        .filter((f) => f.endsWith('.json'))
        .map((f) => {
          try {
            const data = JSON.parse(fs.readFileSync(path.join(PROJECTS_DIR, f), 'utf-8')) as {
              id?: string;
              name?: string;
              genreId?: string;
              themeProfile?: { genreId?: string; genreLabel?: string };
              updatedAt?: number;
              assetsV4?: unknown[];
              audioBank?: { tracks?: Record<string, unknown> };
            };
            return {
              id: data.id ?? f.replace(/\.json$/, ''),
              name: data.name ?? f.replace(/\.json$/, ''),
              genreId: data.genreId ?? data.themeProfile?.genreId ?? 'custom',
              genreLabel: data.themeProfile?.genreLabel ?? data.genreId ?? 'Custom',
              updatedAt: data.updatedAt ?? 0,
              assetCount: Array.isArray(data.assetsV4) ? data.assetsV4.length : 0,
              trackCount: data.audioBank?.tracks ? Object.keys(data.audioBank.tracks).length : 0,
            };
          } catch {
            return null;
          }
        })
        .filter(Boolean)
        .sort((a, b) => (b?.updatedAt ?? 0) - (a?.updatedAt ?? 0));
      res.json({ projects });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membaca proyek server.' });
    }
  });

  app.get('/api/projects/:id', (req, res) => {
    const id = projectSlug(req.params.id);
    const file = path.join(PROJECTS_DIR, `${id}.json`);
    if (!fs.existsSync(file)) {
      res.status(404).json({ error: `Proyek "${id}" tidak ditemukan di server.` });
      return;
    }
    try {
      res.json(JSON.parse(fs.readFileSync(file, 'utf-8')));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membaca proyek.' });
    }
  });

  app.put('/api/projects/:id', (req, res) => {
    try {
      const id = projectSlug(req.params.id);
      const pkg = req.body as Record<string, unknown>;
      if (!pkg || typeof pkg !== 'object') {
        res.status(400).json({ error: 'Payload proyek wajib berupa objek JSON.' });
        return;
      }
      fs.mkdirSync(PROJECTS_DIR, { recursive: true });
      const payload = {
        ...pkg,
        id,
        updatedAt: Date.now(),
      };
      const file = path.join(PROJECTS_DIR, `${id}.json`);
      const next = JSON.stringify(payload, null, 2);
      // Hindari tulis ulang jika konten sama (mengurangi trigger watcher/restart).
      let changed = true;
      try {
        changed = fs.readFileSync(file, 'utf-8') !== next;
      } catch {
        /* file belum ada → tulis */
      }
      if (changed) fs.writeFileSync(file, next);
      res.json({ ok: true, id, file: `projects/${id}.json` });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan proyek.' });
    }
  });

  app.delete('/api/projects/:id', (req, res) => {
    try {
      const id = projectSlug(req.params.id);
      const file = path.join(PROJECTS_DIR, `${id}.json`);
      if (fs.existsSync(file)) fs.unlinkSync(file);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menghapus proyek.' });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[ForgeCraft 3D] Server ready on http://0.0.0.0:${PORT}`);
  });
}

startServer();
