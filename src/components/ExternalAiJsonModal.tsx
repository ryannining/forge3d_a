import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  Code2,
  Copy,
  FileText,
  RotateCcw,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { copyTextToClipboard, parsePastedJson } from '../engine/aiSystemPrompts';
import { extractJsonErrorLine, getLineNumberFromCharOffset, locateTopLevelArrayItemRanges } from '../engine/jsonLineLocator';
import { soundFX } from '../utils/sound';

export interface JsonValidationOutcome<T> {
  ok: boolean;
  value?: T;
  summary?: string;
  error?: string;
}

interface ExternalAiJsonModalProps<T> {
  open: boolean;
  title: string;
  subtitle?: string;
  systemPrompt: string;
  /** Optional extra context appended when user clicks "Copy System Prompt" (e.g. active asset IDs, category/rig hints). */
  promptContextHint?: string;
  /** Current active data serialized as initial JSON inside the editor. */
  initialData?: unknown;
  /** Validates parsed JSON and converts/normalizes it into the target type T. */
  validate: (parsed: unknown) => JsonValidationOutcome<T>;
  /** Primary apply callback (updates active item). */
  onApply: (value: T) => void;
  applyLabel?: string;
  /** Optional secondary callback to save pasted JSON as a brand new item instead of overwriting active item. */
  onApplyAsNew?: (value: T) => void;
  applyAsNewLabel?: string;
  onClose: () => void;
  initialTab?: 'json' | 'prompt';
  /** When set (0-based index into the top-level "parts" array), the editor highlights that part's JSON range. */
  highlightItemIndex?: number;
}

export function ExternalAiJsonModal<T>({
  open,
  title,
  subtitle,
  systemPrompt,
  promptContextHint,
  initialData,
  validate,
  onApply,
  applyLabel = 'Terapkan JSON',
  onApplyAsNew,
  applyAsNewLabel = 'Simpan sebagai Baru',
  onClose,
  initialTab = 'json',
  highlightItemIndex,
}: ExternalAiJsonModalProps<T>): React.ReactElement | null {
  const [tab, setTab] = useState<'json' | 'prompt'>(initialTab);
  const [jsonText, setJsonText] = useState('');
  const [copyBadge, setCopyBadge] = useState<string | null>(null);
  const jsonTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const fullSystemPrompt = useMemo(() => {
    if (!promptContextHint?.trim()) return systemPrompt;
    return `${systemPrompt}\n\n---\nKONTEKS PROYEK / TARGET SAAT INI:\n${promptContextHint.trim()}`;
  }, [systemPrompt, promptContextHint]);

  const initialSerialized = useMemo(() => {
    if (initialData === undefined || initialData === null) return '';
    try {
      return JSON.stringify(initialData, null, 2);
    } catch {
      return '';
    }
  }, [initialData]);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setJsonText(initialSerialized);
    setCopyBadge(null);
  }, [open, initialTab, initialSerialized]);

  const validation = useMemo<JsonValidationOutcome<T>>(() => {
    const parsedRes = parsePastedJson(jsonText);
    if (!parsedRes.ok) {
      return { ok: false, error: parsedRes.error };
    }
    try {
      return validate(parsedRes.value);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal memvalidasi struktur JSON.',
      };
    }
  }, [jsonText, validate]);

  // Error line locator: surface the 1-based line number of a parse error in the status strip.
  const errorLine = useMemo<number | null>(() => {
    if (validation.ok || !validation.error) return null;
    return extractJsonErrorLine(jsonText, validation.error);
  }, [validation, jsonText]);

  // When a part is selected in the 3D viewport, highlight its JSON range in the editor.
  useEffect(() => {
    if (!open || tab !== 'json') return;
    if (highlightItemIndex === undefined || highlightItemIndex === null) return;
    const el = jsonTextareaRef.current;
    if (!el) return;
    const ranges = locateTopLevelArrayItemRanges(jsonText, 'parts');
    const target = ranges.find((r) => r.index === highlightItemIndex);
    if (!target) {
      el.setSelectionRange(0, 0);
      return;
    }
    el.focus();
    el.setSelectionRange(target.startChar, target.endChar);
    // Approximate scroll so the highlighted range is roughly centered.
    const lineHeight = 15;
    const lineOfStart = getLineNumberFromCharOffset(jsonText, target.startChar);
    el.scrollTop = Math.max(0, (lineOfStart - 1) * lineHeight - el.clientHeight * 0.5);
  }, [open, tab, jsonText, highlightItemIndex]);

  if (!open) return null;

  const flashBadge = (msg: string) => {
    setCopyBadge(msg);
    window.setTimeout(() => setCopyBadge(null), 2600);
  };

  const handleCopyPrompt = async (includeCurrentJson: boolean) => {
    const payload =
      includeCurrentJson && initialSerialized
        ? `${fullSystemPrompt}\n\n---\nDATA JSON SAAT INI (untuk diedit / disempurnakan, kembalikan JSON lengkap):\n\`\`\`json\n${initialSerialized}\n\`\`\``
        : fullSystemPrompt;
    const ok = await copyTextToClipboard(payload);
    soundFX.playClick();
    flashBadge(
      ok
        ? includeCurrentJson
          ? 'System Prompt + JSON aktif tersalin!'
          : 'System Prompt tersalin! Paste ke ChatGPT / Claude / Gemini.'
        : 'Gagal menyalin otomatis — pilih teks manual di tab System Prompt.',
    );
  };

  const handleCopyJson = async () => {
    const ok = await copyTextToClipboard(jsonText);
    soundFX.playClick();
    flashBadge(ok ? 'JSON tersalin ke clipboard!' : 'Gagal menyalin JSON.');
  };

  const handlePasteClipboard = async () => {
    try {
      if (navigator.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        if (text) {
          setJsonText(text);
          soundFX.playClick();
          flashBadge('JSON di-paste dari clipboard.');
          return;
        }
      }
      flashBadge('Klik di dalam editor lalu tekan Ctrl+V / Cmd+V.');
    } catch {
      flashBadge('Klik di dalam editor lalu tekan Ctrl+V / Cmd+V.');
    }
  };

  const handleFormatJson = () => {
    const parsedRes = parsePastedJson(jsonText);
    if (!parsedRes.ok) {
      flashBadge(parsedRes.error);
      return;
    }
    setJsonText(JSON.stringify(parsedRes.value, null, 2));
    soundFX.playClick();
    flashBadge('JSON dirapikan (formatted).');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden border border-[#2a364d] bg-[#101520] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1f2937] bg-[#131926] px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Code2 className="h-4 w-4 text-amber-400 shrink-0" />
              <h3 className="font-display text-sm font-bold text-white truncate">{title}</h3>
            </div>
            {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleCopyPrompt(false)}
              className="flex items-center gap-1.5 border border-amber-500/50 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 whitespace-nowrap"
              title="Salin System Prompt untuk ditempel ke Chat AI lain (ChatGPT, Claude, Gemini, DeepSeek, dll)"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copy System Prompt</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="border border-[#263145] bg-[#0b0e14] p-1.5 text-slate-400 hover:border-slate-500 hover:text-white"
              title="Tutup"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mode Tabs + Feedback Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1f2937] bg-[#0d121c] px-4 py-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab('json')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === 'json'
                  ? 'bg-blue-600 text-white'
                  : 'border border-[#263145] bg-[#101520] text-slate-400 hover:text-slate-100'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>Editor &amp; Paste JSON</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('prompt')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === 'prompt'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'border border-[#263145] bg-[#101520] text-slate-400 hover:text-slate-100'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Lihat System Prompt</span>
            </button>
          </div>

          {copyBadge && (
            <div className="flex items-center gap-1.5 border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1 text-[11px] font-mono text-emerald-300">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{copyBadge}</span>
            </div>
          )}
        </div>

        {/* Body */}
        {tab === 'json' ? (
          <div className="flex flex-1 min-h-0 flex-col gap-3 p-4">
            {/* Editor Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePasteClipboard}
                  className="flex items-center gap-1.5 border border-[#263145] bg-[#141b29] px-2.5 py-1 text-[11px] font-mono text-slate-200 hover:border-blue-400"
                >
                  <ClipboardPaste className="h-3.5 w-3.5 text-blue-400" />
                  <span>Paste Clipboard</span>
                </button>
                <button
                  type="button"
                  onClick={handleFormatJson}
                  className="flex items-center gap-1.5 border border-[#263145] bg-[#141b29] px-2.5 py-1 text-[11px] font-mono text-slate-200 hover:border-blue-400"
                >
                  <Wand2 className="h-3.5 w-3.5 text-sky-400" />
                  <span>Rapikan JSON</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="flex items-center gap-1.5 border border-[#263145] bg-[#141b29] px-2.5 py-1 text-[11px] font-mono text-slate-200 hover:border-blue-400"
                >
                  <Copy className="h-3.5 w-3.5 text-slate-400" />
                  <span>Copy JSON</span>
                </button>
                {initialSerialized && (
                  <button
                    type="button"
                    onClick={() => {
                      setJsonText(initialSerialized);
                      soundFX.playClick();
                    }}
                    className="flex items-center gap-1.5 border border-[#263145] bg-[#141b29] px-2.5 py-1 text-[11px] font-mono text-slate-300 hover:border-amber-400"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-slate-400" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              {initialSerialized && (
                <button
                  type="button"
                  onClick={() => handleCopyPrompt(true)}
                  className="flex items-center gap-1.5 border border-blue-500/40 bg-blue-600/15 px-2.5 py-1 text-[11px] font-mono text-blue-200 hover:bg-blue-600/25"
                  title="Salin System Prompt sekaligus JSON aktif agar bisa minta AI lain memodifikasi item ini"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Copy Prompt + JSON Aktif</span>
                </button>
              )}
            </div>

            {/* Monospace Editable JSON Textarea */}
            <textarea
              ref={jsonTextareaRef}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              spellCheck={false}
              placeholder='Paste hasil JSON dari Chat AI lain di sini (mendukung format blok ```json ... ``` maupun JSON mentah)...'
              className="studio-scroll min-h-[340px] flex-1 w-full resize-none border border-[#263145] bg-[#080b10] p-3 font-mono text-xs leading-relaxed text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none select-text"
            />

            {/* Validation Status Strip */}
            <div
              className={`flex items-center gap-2 border px-3 py-2 text-xs font-mono ${
                validation.ok
                  ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                  : 'border-red-500/40 bg-red-950/35 text-red-300'
              }`}
            >
              {validation.ok ? (
                <Check className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
              )}
              <span className="truncate">
                {validation.ok
                  ? (validation.summary || 'JSON valid dan siap diterapkan.') +
                    (highlightItemIndex !== undefined && highlightItemIndex !== null
                      ? ' · Bagian terpilih disorot di editor.'
                      : '')
                  : (validation.error || 'Format JSON belum valid.') +
                    (errorLine ? ` · baris ${errorLine}` : '')}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 min-h-0 flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
              <span>
                Salin System Prompt di bawah ini ke <strong>ChatGPT / Claude / Gemini / DeepSeek</strong>, minta buatkan objek/musik/skenario, lalu paste hasil JSON-nya ke tab <strong>Editor &amp; Paste JSON</strong>.
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopyPrompt(false)}
                  className="flex items-center gap-1.5 bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy System Prompt</span>
                </button>
                {initialSerialized && (
                  <button
                    type="button"
                    onClick={() => handleCopyPrompt(true)}
                    className="flex items-center gap-1.5 border border-blue-500/50 bg-blue-600/20 px-3 py-1.5 text-xs font-semibold text-blue-200 hover:bg-blue-600/30"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Copy + JSON Aktif</span>
                  </button>
                )}
              </div>
            </div>

            <textarea
              readOnly
              value={fullSystemPrompt}
              className="studio-scroll min-h-[380px] flex-1 w-full resize-none border border-[#263145] bg-[#080b10] p-3 font-mono text-[11px] leading-relaxed text-slate-200 focus:outline-none select-text"
            />
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1f2937] bg-[#131926] px-4 py-3">
          <span className="text-[11px] font-mono text-slate-500">
            Mendukung paste blok markdown <code className="text-slate-400">```json ... ```</code> langsung dari chat AI.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="border border-[#263145] bg-[#0b0e14] px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-white"
            >
              Batal
            </button>
            {tab === 'json' && onApplyAsNew && (
              <button
                type="button"
                disabled={!validation.ok || validation.value === undefined}
                onClick={() => {
                  if (!validation.ok || validation.value === undefined) return;
                  onApplyAsNew(validation.value);
                  soundFX.playCraft();
                  onClose();
                }}
                className="border border-blue-500/60 bg-blue-600/20 px-3.5 py-2 text-xs font-semibold text-blue-200 hover:bg-blue-600/35 disabled:opacity-40"
              >
                {applyAsNewLabel}
              </button>
            )}
            {tab === 'json' && (
              <button
                type="button"
                disabled={!validation.ok || validation.value === undefined}
                onClick={() => {
                  if (!validation.ok || validation.value === undefined) return;
                  onApply(validation.value);
                  soundFX.playCraft();
                  onClose();
                }}
                className="bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                {applyLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
