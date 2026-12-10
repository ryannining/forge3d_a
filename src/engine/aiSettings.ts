// Client AI provider & model preferences persisted in the user's browser localStorage.
// When using OpenAI-compatible mode, the user can supply their own Base URL, API Key,
// and Model in Settings (saved only in their browser's localStorage and proxied via /api/*).

export type AiProviderKind = 'gemini' | 'openai_compat';
export type AiThinkingLevel = 'off' | 'low' | 'normal';

export interface AiSettings {
  /** Kept only for backward compatibility with legacy callers; unused on server. */
  bridgeUrl: string;
  /** Active AI provider routed on the server: Gemini (default) or OpenAI-compatible. */
  provider: AiProviderKind;
  /** User-supplied OpenAI-compatible Base URL (e.g. https://api.openai.com/v1). */
  baseUrl: string;
  /** User-supplied OpenAI-compatible API Key (saved only in user's browser localStorage). */
  apiKey: string;
  /** Active Gemini model alias on server (default: gemini-4-hydrogen). */
  model: string;
  /** OpenAI-compatible model name (e.g. gpt-4o-mini, deepseek-chat, claude-3-5-sonnet). */
  openaiModel?: string;
  thinking: AiThinkingLevel;
}

export interface AiProviderStatus {
  geminiConfigured: boolean;
  openaiCompatConfigured: boolean;
  openaiCompatHost: string;
  openaiCompatDefaultModel: string;
}

const STORAGE_KEY = 'forgecraft3d.ai.settings.v2';

export const ALLOWED_GEMINI_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Flash (Fast · Default)' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini Flash Lite (Ultra Fast)' },
] as const;

export const DEFAULT_AI_SETTINGS: AiSettings = {
  bridgeUrl: '',
  provider: 'gemini',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gemini-4-hydrogen',
  openaiModel: 'gpt-4o-mini',
  thinking: 'low',
};

export function defaultBridgeUrl(): string {
  return '';
}

export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    const validProvider: AiProviderKind =
      parsed.provider === 'openai_compat' ? 'openai_compat' : 'gemini';
    const validModel =
      parsed.model === 'gemini-4-hydrogen' || parsed.model === 'gemini-3.1-flash-lite'
        ? parsed.model
        : DEFAULT_AI_SETTINGS.model;
    const validThinking: AiThinkingLevel =
      parsed.thinking === 'off' || parsed.thinking === 'low' || parsed.thinking === 'normal'
        ? parsed.thinking
        : 'low';
    const baseUrl =
      typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
        ? parsed.baseUrl.trim().slice(0, 300)
        : DEFAULT_AI_SETTINGS.baseUrl;
    const apiKey =
      typeof parsed.apiKey === 'string' ? parsed.apiKey.trim().slice(0, 400) : '';
    const openaiModel =
      typeof parsed.openaiModel === 'string' ? parsed.openaiModel.trim().slice(0, 120) : '';
    return {
      ...DEFAULT_AI_SETTINGS,
      provider: validProvider,
      baseUrl,
      apiKey,
      model: validModel,
      openaiModel,
      thinking: validThinking,
    };
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

export function saveAiSettings(settings: Partial<AiSettings>): void {
  try {
    const current = loadAiSettings();
    const nextProvider: AiProviderKind =
      settings.provider === 'openai_compat'
        ? 'openai_compat'
        : settings.provider === 'gemini'
          ? 'gemini'
          : current.provider;
    const nextBaseUrl =
      typeof settings.baseUrl === 'string'
        ? settings.baseUrl.trim().slice(0, 300)
        : current.baseUrl;
    const nextApiKey =
      typeof settings.apiKey === 'string'
        ? settings.apiKey.trim().slice(0, 400)
        : current.apiKey;
    const next: AiSettings = {
      ...current,
      provider: nextProvider,
      baseUrl: nextBaseUrl,
      apiKey: nextApiKey,
      model:
        settings.model === 'gemini-4-hydrogen' || settings.model === 'gemini-3.1-flash-lite'
          ? settings.model
          : current.model,
      openaiModel:
        typeof settings.openaiModel === 'string'
          ? settings.openaiModel.trim().slice(0, 120)
          : current.openaiModel ?? '',
      thinking:
        settings.thinking === 'off' || settings.thinking === 'low' || settings.thinking === 'normal'
          ? settings.thinking
          : current.thinking,
      bridgeUrl: '',
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

export function isOpenAiUserConfigured(s: AiSettings): boolean {
  return Boolean((s.baseUrl || '').trim() && (s.apiKey || '').trim());
}

export function effectiveBaseUrl(s: AiSettings): string {
  return (s.baseUrl || '').trim();
}

export function isAiConfigured(_s: AiSettings): boolean {
  return true;
}
