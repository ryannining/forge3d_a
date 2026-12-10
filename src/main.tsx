import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { loadActiveScenarioPack } from './scenarios/loader';
import { initCampaignFromUrl } from './engine/campaignBoot';

// Boot berurutan: (1) campaign dari URL — /launch?campaign=<nama> memuat
// skenario + peta + tema dari server; (2) kalau tanpa campaign, paket
// skenario build/draft studio. Semua SEBELUM React mount agar registri
// engine (misi, dialog, cutscene, NPC, zona) sudah terisi.
(async () => {
  const campaign = await initCampaignFromUrl();
  if (!campaign) loadActiveScenarioPack();

  createRoot(document.getElementById('root')!).render(<App />);
})();
