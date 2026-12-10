import React from 'react';
import { SkipForward } from 'lucide-react';
import { Language } from '../types/game';
import { CutsceneOverlayState } from '../engine/cutsceneSystem';

interface CutsceneOverlayProps {
  language: Language;
  state: CutsceneOverlayState;
  onSkip: () => void;
}

export const CutsceneOverlay: React.FC<CutsceneOverlayProps> = ({ language, state, onSkip }) => {
  const fade = state.fade ?? 0;

  return (
    <div className="fixed inset-0 z-[70] pointer-events-none select-none">
      {/* Fade layer */}
      <div
        className="absolute inset-0 bg-black transition-opacity"
        style={{ opacity: fade, transitionDuration: '600ms' }}
      />

      {/* Chapter card */}
      {state.chapter && (
        <div className="absolute inset-0 flex items-center justify-center px-6">
          {state.chapter.image ? (
            <img
              src={state.chapter.image}
              alt=""
              className="absolute inset-0 w-full h-full object-cover opacity-60"
              onError={(e) => {
                // Gambar belum ada → sembunyikan, scrim dunia tetap tampil.
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          ) : (
            // Scrim transparan — dunia tetap terlihat di belakang judul,
            // bukan layar kosong hitam pekat.
            <div className="absolute inset-0 bg-black/45" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/25 to-black/55" />

          <div className="relative text-center space-y-3 max-w-2xl">
            <div className="text-[10px] font-mono-tabular tracking-[0.4em] text-amber-500/80 uppercase">
              Red Shaft
            </div>
            <h1 className="font-display font-bold text-3xl md:text-5xl tracking-wide text-amber-300 drop-shadow-[0_2px_20px_rgba(0,0,0,0.9)]">
              {language === 'id' ? state.chapter.titleId : state.chapter.titleEn}
            </h1>
            {(state.chapter.subtitleId || state.chapter.subtitleEn) && (
              <p className="text-sm md:text-base text-slate-300 tracking-widest uppercase">
                {language === 'id' ? state.chapter.subtitleId : state.chapter.subtitleEn}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Narration line */}
      {state.line && (
        <>
          <div className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black via-black/85 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 pb-14 px-6 md:px-16">
            <div className="max-w-3xl mx-auto space-y-2 animate-[fadeIn_400ms_ease-out]">
              {(state.line.speakerId || state.line.speakerEn) && (
                <div className="text-xs font-display font-bold text-amber-400 tracking-wide">
                  {language === 'id' ? state.line.speakerId : state.line.speakerEn}
                </div>
              )}
              <p className="text-base md:text-lg leading-relaxed text-slate-100 drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
                {language === 'id' ? state.line.textId : state.line.textEn}
              </p>
            </div>
          </div>
        </>
      )}

      {/* Skip */}
      <div className="absolute top-4 right-4 pointer-events-auto">
        <button
          type="button"
          onClick={onSkip}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-black/60 border border-white/20 hover:border-amber-400/70 hover:bg-black/80 text-slate-300 hover:text-amber-300 text-[11px] font-display font-semibold"
        >
          <SkipForward className="w-3.5 h-3.5" />
          {language === 'id' ? 'Lewati' : 'Skip'}
        </button>
      </div>

      {/* Hint */}
      {state.hint && (
        <div className="absolute inset-x-0 bottom-4 text-center text-[10px] font-mono-tabular text-slate-500">
          {state.hint}
        </div>
      )}
    </div>
  );
};
