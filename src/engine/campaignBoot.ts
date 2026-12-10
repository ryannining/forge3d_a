// =========================================================================
// CAMPAIGN BOOT — "Launch Game" dengan parameter campaign:
//   /launch?campaign=<nama>
// Data campaign (skenario + peta hasil editing + tema) dimuat dari SERVER,
// bukan dari draft localStorage. Ini yang membuat build game berlaku sebagai
// "binary": satu build, banyak campaign, dipilih lewat parameter URL.
// =========================================================================
import { applyScenarioPack, ScenarioPack } from './scenarioPack';
import { registerCustomBlueprint } from './customVoxelRegistry';
import { saveThemePack, ThemePack } from './themePacks';
import { normalizeWorldMapData } from './worldMapManager';
import { WorldMapData } from './roadNetwork';

export interface CampaignBundle {
  name: string;
  scenario: ScenarioPack;
  map: WorldMapData | null;
  theme: ThemePack | null;
}

let boot: CampaignBundle | null = null;

export function getCampaignBoot(): CampaignBundle | null {
  return boot;
}

/** Peta hasil editing 2D yang disimpan bersama campaign (bila ada). */
export function getCampaignBootMap(): WorldMapData | null {
  return boot?.map ? normalizeWorldMapData(boot.map) : null;
}

export function getCampaignBootName(): string | null {
  return boot?.name ?? null;
}

export async function initCampaignFromUrl(): Promise<CampaignBundle | null> {
  try {
    const params = new URLSearchParams(window.location.search);
    const name = params.get('campaign');
    if (!name) return null;

    const res = await fetch(`/api/campaign/get?name=${encodeURIComponent(name)}`);
    if (!res.ok) {
      console.warn(`[Campaign] Campaign "${name}" tidak ditemukan di server (${res.status}).`);
      return null;
    }
    const data = (await res.json()) as {
      scenario?: ScenarioPack;
      map?: WorldMapData | null;
      theme?: ThemePack | null;
    };
    if (!data.scenario) {
      console.warn('[Campaign] Data campaign tidak memuat skenario.');
      return null;
    }

    // Tema: simpan ke pack store + daftarkan blueprint ke OBJECT_DATABASE
    // supaya semua id <themeId>_<assetId> valid di dunia.
    if (data.theme && Array.isArray(data.theme.objects)) {
      saveThemePack(data.theme);
      for (const bp of data.theme.objects) {
        try {
          registerCustomBlueprint(bp);
        } catch (err) {
          console.warn('[Campaign] Blueprint gagal didaftarkan:', bp.id, err);
        }
      }
    }

    applyScenarioPack(data.scenario);
    boot = {
      name,
      scenario: data.scenario,
      map: data.map ?? null,
      theme: data.theme ?? null,
    };
    console.info(
      `[Campaign] Launch "${name}" — skenario${data.map ? ' + peta 2D' : ''}${
        data.theme ? ' + tema (' + data.theme.objects.length + ' aset)' : ''
      } dimuat dari server.`
    );
    return boot;
  } catch (err) {
    console.warn('[Campaign] Boot gagal:', err);
    return null;
  }
}
