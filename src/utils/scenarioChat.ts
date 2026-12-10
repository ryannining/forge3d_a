// =========================================================================
// SCENARIO CHAT HELPERS — pisahkan blok JSON skenario dari balasan AI.
// AI boleh menulis prosa + blok ```json. Client hanya memakai blok json.
// =========================================================================
import { ScenarioPack } from '../engine/scenarioPack';
import { ThemeAssetJob } from '../engine/themePacks';

/** Ambil objek JSON terakhir dari balasan AI (blok ```json atau kurung kurawal). */
export function extractScenarioJson(reply: string): ScenarioPack | null {
  const fences = [...reply.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for (let i = fences.length - 1; i >= 0; i--) {
    const parsed = tryParse(fences[i][1]);
    if (parsed && isScenarioish(parsed)) return parsed as ScenarioPack;
  }
  // Tanpa fence: ambil dari '{' pertama sampai '}' penutup terakhir.
  const first = reply.indexOf('{');
  const last = reply.lastIndexOf('}');
  if (first >= 0 && last > first) {
    const parsed = tryParse(reply.slice(first, last + 1));
    if (parsed && isScenarioish(parsed)) return parsed as ScenarioPack;
  }
  return null;
}

function tryParse(text: string): unknown {
  try {
    return JSON.parse(text.trim());
  } catch {
    return null;
  }
}

function isScenarioish(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === 'string' && !!v.title && typeof v.title === 'object';
}

/** Ambil blok "daftar aset tema" (themeId + assets[]) dari balasan AI. */
export function extractThemeListJson(
  reply: string
): { themeId: string; nameId?: string; nameEn?: string; assets: ThemeAssetJob[] } | null {
  const fences = [...reply.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for (let i = fences.length - 1; i >= 0; i--) {
    const parsed = tryParse(fences[i][1]) as Record<string, unknown> | null;
    if (!parsed || typeof parsed.themeId !== 'string' || !Array.isArray(parsed.assets)) continue;
    const jobs: ThemeAssetJob[] = parsed.assets
      .filter(
        (a): a is ThemeAssetJob =>
          !!a &&
          typeof (a as ThemeAssetJob).id === 'string' &&
          typeof (a as ThemeAssetJob).category === 'string' &&
          typeof (a as ThemeAssetJob).prompt === 'string'
      )
      .map((a) => ({
        id: String(a.id),
        category: a.category,
        rigKind: typeof a.rigKind === 'string' ? a.rigKind : undefined,
        role: a.role === 'hero' || a.role === 'enemy' || a.role === 'npc' ? a.role : undefined,
        prompt: String(a.prompt),
      }));
    if (jobs.length === 0) continue;
    return {
      themeId: parsed.themeId,
      nameId: typeof parsed.nameId === 'string' ? parsed.nameId : undefined,
      nameEn: typeof parsed.nameEn === 'string' ? parsed.nameEn : undefined,
      assets: jobs,
    };
  }
  return null;
}

/** Buang blok JSON dari teks supaya chat tetap enak dibaca. */
export function stripJsonBlocks(reply: string): string {
  const cleaned = reply.replace(/```(?:json)?\s*[\s\S]*?```/gi, '').trim();
  if (cleaned) return cleaned;
  const first = reply.indexOf('{');
  const last = reply.lastIndexOf('}');
  if (first >= 0 && last > first) return reply.slice(0, first).trim() || '';
  return reply;
}

/** Ringkas skenario untuk dikirim balik sebagai konteks ke AI. */
export function summarizeScenario(pack: ScenarioPack | null): string | undefined {
  if (!pack) return undefined;
  return JSON.stringify(pack).slice(0, 6000);
}
