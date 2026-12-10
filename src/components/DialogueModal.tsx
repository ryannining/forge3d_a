import React, { useEffect, useMemo, useState } from 'react';
import { MessageSquare, ChevronRight, X } from 'lucide-react';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';
import {
  DialogueChoice,
  DialogueEvalContext,
  EffectRequest,
  applyEffects,
  emptyEffectRequest,
  getNode,
  visibleChoices,
} from '../engine/dialogueSystem';
import { DialogueTree } from '../engine/dialogueSystem';

interface DialogueModalProps {
  language: Language;
  tree: DialogueTree;
  ctx: DialogueEvalContext;
  /** Dipanggil setelah pemain memilih; berisi semua efek yang harus diterapkan. */
  onCommit: (req: EffectRequest) => void;
  onClose: () => void;
}

export const DialogueModal: React.FC<DialogueModalProps> = ({
  language,
  tree,
  ctx,
  onCommit,
  onClose,
}) => {
  const [nodeId, setNodeId] = useState<string>(tree.startNode);
  const [lineIdx, setLineIdx] = useState(0);
  const [pending, setPending] = useState<EffectRequest>(() => emptyEffectRequest(ctx.flags));

  const node = getNode(tree, nodeId);
  const lines = useMemo(
    () => (node ? (language === 'id' ? node.linesId : node.linesEn) : []),
    [node, language]
  );
  const atLastLine = lineIdx >= lines.length - 1;
  const choices = useMemo(() => (node ? visibleChoices(node, ctx) : []), [node, ctx]);

  // Efek onEnter diterapkan sekali saat node pertama kali dibuka.
  useEffect(() => {
    if (!node?.onEnter || node.onEnter.length === 0) return;
    setPending((prev) => applyEffects(prev, node.onEnter));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node?.id]);

  useEffect(() => {
    setLineIdx(0);
  }, [nodeId]);

  if (!node) {
    return null;
  }

  const advance = () => {
    if (!atLastLine) {
      soundFX.playClick();
      setLineIdx((i) => i + 1);
    }
  };

  const choose = (choice: DialogueChoice) => {
    soundFX.playClick();
    const nextPending = applyEffects(pending, choice.effects);
    if (choice.next) {
      setPending(nextPending);
      setNodeId(choice.next);
      return;
    }
    onCommit(nextPending);
  };

  const closeWithPending = () => {
    // Efek onEnter tetap diterapkan walau pemain menutup dialog.
    onCommit(pending);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-end md:items-center justify-center p-2.5 md:p-5">
      <div className="w-full max-w-2xl bg-[#0B0D10] border border-[#2D3643] flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#2D3643] bg-[#14181F]">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-display font-bold text-sm text-amber-300 truncate">
              {language === 'id' ? node.speakerId : node.speakerEn}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              closeWithPending();
            }}
            className="p-1 text-slate-400 hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Lines */}
        <div
          className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5 cursor-pointer"
          onClick={advance}
        >
          {lines.slice(0, lineIdx + 1).map((line, i) => (
            <p
              key={i}
              className={`text-sm leading-relaxed ${
                i === lineIdx ? 'text-slate-100' : 'text-slate-400'
              }`}
            >
              {line}
            </p>
          ))}
          {!atLastLine && (
            <div className="text-[10px] font-mono-tabular text-slate-500 animate-pulse">
              {language === 'id' ? '▾ klik untuk lanjut' : '▾ click to continue'}
            </div>
          )}
        </div>

        {/* Choices */}
        {atLastLine && (
          <div className="border-t border-[#2D3643] p-3 space-y-1.5 bg-[#0D1117]">
            {choices.length === 0 ? (
              <button
                type="button"
                onClick={closeWithPending}
                className="w-full px-3 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-display font-bold"
              >
                {language === 'id' ? 'Tutup' : 'Close'}
              </button>
            ) : (
              choices.map(({ choice, index }) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => choose(choice)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-[#14181F] border border-[#2D3643] hover:border-amber-400/70 hover:bg-[#1A2029] text-left text-xs text-slate-200"
                >
                  <span>{language === 'id' ? choice.textId : choice.textEn}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
