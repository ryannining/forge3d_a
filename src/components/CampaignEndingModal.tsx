import React, { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';

interface CampaignEndingModalProps {
  language: Language;
  completedMissions: number;
  credits: number;
  onClose: () => void;
}

const LINES_ID = [
  'Penjaga Kubah Obsidian tumbang. Debu silika perlahan mengendap di lantai yang sudah tujuh ratus meter di bawah gurun.',
  'Log bor itu benar. Proscenium tidak hilang karena gempa — mereka menemukan sesuatu, dan perusahaan memilih menutup mulut para penemu.',
  'Kau menyerahkan salinan terakhir ke Pengawas. Untuk pertama kalinya, pria itu tidak punya jawaban.',
  'Primus belum aman. Tapi kini setidaknya ada satu orang di koloni ini yang tahu apa yang sebenarnya terjadi.',
];

const LINES_EN = [
  'The Obsidian Vault warden is down. Silica dust settles slowly on a floor seven hundred meters beneath the wastes.',
  'The bore log was right. Proscenium did not vanish in a cave-in — they found something, and the company chose to silence the finders.',
  'You handed the last copy to the Supervisor. For the first time, the man had no answer.',
  'Primus is not safe yet. But at least one person in this colony now knows what really happened.',
];

export const CampaignEndingModal: React.FC<CampaignEndingModalProps> = ({
  language,
  completedMissions,
  credits,
  onClose,
}) => {
  const lines = language === 'id' ? LINES_ID : LINES_EN;
  const [visible, setVisible] = useState(1);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (visible >= lines.length) {
      const t = window.setTimeout(() => setReady(true), 500);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => setVisible((v) => v + 1), 1700);
    return () => window.clearTimeout(t);
  }, [visible, lines.length]);

  return (
    <div className="fixed inset-0 z-[60] bg-[#05070A] flex flex-col items-center justify-center px-6 animate-[fadeIn_600ms_ease-out]">
      {/* Letterbox bars */}
      <div className="pointer-events-none absolute top-0 left-0 right-0 h-[8vh] bg-black" />
      <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[8vh] bg-black" />

      <div className="max-w-xl w-full space-y-5">
        <div className="text-center space-y-1">
          <div className="text-[10px] font-mono-tabular tracking-[0.3em] text-amber-500/70 uppercase">
            {language === 'id' ? 'Jejak Proscenium' : 'The Proscenium Trail'}
          </div>
          <h1 className="font-display font-bold text-2xl md:text-3xl text-amber-300">
            {language === 'id' ? 'Kubah Terbuka' : 'The Vault Stands Open'}
          </h1>
        </div>

        <div className="space-y-3 min-h-[9rem]">
          {lines.slice(0, visible).map((line, i) => (
            <p
              key={i}
              className={`text-sm leading-relaxed transition-opacity duration-500 ${
                i === visible - 1 ? 'text-slate-100' : 'text-slate-500'
              }`}
            >
              {line}
            </p>
          ))}
        </div>

        <div className={`transition-opacity duration-700 ${ready ? 'opacity-100' : 'opacity-0'}`}>
          <div className="flex items-center justify-center gap-6 py-3 border-y border-[#1E2530] mb-4">
            <div className="text-center">
              <div className="text-lg font-display font-bold text-emerald-400">
                {completedMissions}
              </div>
              <div className="text-[9px] font-mono-tabular uppercase tracking-wider text-slate-500">
                {language === 'id' ? 'Misi Selesai' : 'Missions Done'}
              </div>
            </div>
            <div className="w-px h-8 bg-[#1E2530]" />
            <div className="text-center">
              <div className="text-lg font-display font-bold text-amber-300">{credits}</div>
              <div className="text-[9px] font-mono-tabular uppercase tracking-wider text-slate-500">
                {language === 'id' ? 'Kredit' : 'Credits'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundFX.playVictory();
              onClose();
            }}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm"
          >
            {language === 'id' ? 'Lanjutkan Bermain' : 'Continue Playing'}
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
