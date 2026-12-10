import { useState } from 'react';
import { UniversalGameStudio } from './components/UniversalGameStudio';
import { VoxelMarsViewport } from './components/VoxelMarsViewport';
import { Language } from './types/game';

const studioParam = () => {
  try {
    return new URLSearchParams(window.location.search).get('studio');
  } catch {
    return null;
  }
};

export default function App() {
  const [language, setLanguage] = useState<Language>('id');
  const toggleLanguage = () => setLanguage((prev) => (prev === 'id' ? 'en' : 'id'));

  // Standalone iframe preview route (?studio=preview) kept compatible for external embeds
  if (studioParam() === 'preview') {
    return (
      <VoxelMarsViewport
        key="studio-preview"
        language={language}
        onToggleLanguage={toggleLanguage}
        energy={100}
        maxEnergy={120}
        scrapCount={0}
        onEnergyDelta={() => {}}
        onCreditsDelta={() => {}}
        onCollectProp={() => {}}
        onOpenWorkbench={() => {}}
        disablePersistence
      />
    );
  }

  return <UniversalGameStudio />;
}
