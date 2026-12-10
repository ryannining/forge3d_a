import React, { useEffect, useMemo, useState } from 'react';
import {
  Code2,
  Copy,
  Loader2,
  Music,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import {
  ALL_MUSIC_SLOTS,
  ALL_SFX_SLOTS,
  ALL_SNES_INSTRUMENTS,
  MusicContextSlot,
  ProjectAudioBank,
  SfxEventSlot,
  SfxWaveKind,
  SnesInstrumentId,
  SnesMusicTrack,
  SnesSfxLayer,
  SnesSfxRecipe,
  buildDefaultSnesTrack,
  normalizeSnesSfx,
  normalizeSnesTrack,
  snesAudio,
} from '../engine/snesAudioEngine';
import { loadAiSettings } from '../engine/aiSettings';
import {
  RETRO_MUSIC_SYSTEM_PROMPT,
  RETRO_SFX_SYSTEM_PROMPT,
  copyTextToClipboard,
} from '../engine/aiSystemPrompts';
import { ExternalAiJsonModal } from './ExternalAiJsonModal';
import { soundFX } from '../utils/sound';

interface AudioStudioSNESProps {
  audioBank: ProjectAudioBank;
  genreLabel: string;
  onUpdateAudioBank: (next: ProjectAudioBank) => void;
}

const WAVE_OPTIONS: { id: SfxWaveKind; label: string }[] = [
  { id: 'pulse25', label: 'Pulse 25% (Retro)' },
  { id: 'pulse12', label: 'Pulse 12.5%' },
  { id: 'square', label: 'Square' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'sawtooth', label: 'Sawtooth' },
  { id: 'sine', label: 'Sine' },
  { id: 'white_noise', label: 'White Noise' },
  { id: 'pink_noise', label: 'Pink Noise' },
  { id: 'metallic_noise', label: 'Metallic Noise' },
];

let cachedAudioDraft: {
  subMode: 'music' | 'sfx';
  activeSlot: MusicContextSlot;
  musicPrompt: string;
  selectedSfxKey: string;
  sfxPrompt: string;
} = {
  subMode: 'music',
  activeSlot: 'explore',
  musicPrompt: '',
  selectedSfxKey: 'attack_melee',
  sfxPrompt: '',
};

export const AudioStudioSNES: React.FC<AudioStudioSNESProps> = ({
  audioBank,
  genreLabel,
  onUpdateAudioBank,
}) => {
  const [subMode, setSubMode] = useState<'music' | 'sfx'>(() => cachedAudioDraft.subMode);

  // --- Music Sequencer State ---
  const [activeSlot, setActiveSlot] = useState<MusicContextSlot>(() => cachedAudioDraft.activeSlot);
  const [musicPrompt, setMusicPrompt] = useState(() => cachedAudioDraft.musicPrompt);
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [musicNotice, setMusicNotice] = useState<string | null>(null);
  const [isPlayingTrack, setIsPlayingTrack] = useState(false);
  const [playheadStep, setPlayheadStep] = useState(-1);
  const [soloChannelId, setSoloChannelId] = useState<string | null>(null);

  // --- SFX Lab State ---
  const [selectedSfxKey, setSelectedSfxKey] = useState<string>(
    () => cachedAudioDraft.selectedSfxKey,
  );
  const [sfxPrompt, setSfxPrompt] = useState(() => cachedAudioDraft.sfxPrompt);
  const [sfxBusy, setSfxBusy] = useState(false);
  const [sfxError, setSfxError] = useState<string | null>(null);
  const [sfxNotice, setSfxNotice] = useState<string | null>(null);
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [jsonModalTab, setJsonModalTab] = useState<'json' | 'prompt'>('json');

  useEffect(() => {
    cachedAudioDraft = {
      subMode,
      activeSlot,
      musicPrompt,
      selectedSfxKey,
      sfxPrompt,
    };
  }, [subMode, activeSlot, musicPrompt, selectedSfxKey, sfxPrompt]);

  const activeTrack: SnesMusicTrack = useMemo(
    () => audioBank.tracks[activeSlot] ?? buildDefaultSnesTrack(activeSlot, 'fantasy'),
    [audioBank.tracks, activeSlot],
  );

  const sfxEntries = useMemo(() => Object.entries(audioBank.sfx), [audioBank.sfx]);
  const activeSfx: SnesSfxRecipe | null = useMemo(
    () => audioBank.sfx[selectedSfxKey] ?? sfxEntries[0]?.[1] ?? null,
    [audioBank.sfx, selectedSfxKey, sfxEntries],
  );

  useEffect(() => {
    const unsub = snesAudio.onStep((step) => setPlayheadStep(step));
    return () => {
      unsub();
      snesAudio.stopTrack();
      snesAudio.setSoloChannel(null);
    };
  }, []);

  useEffect(() => {
    if (isPlayingTrack) {
      snesAudio.updateTrackLive(activeTrack);
    }
  }, [activeTrack, isPlayingTrack]);

  const updateActiveTrack = (updater: (t: SnesMusicTrack) => SnesMusicTrack) => {
    const nextTrack = updater(activeTrack);
    const nextBank: ProjectAudioBank = {
      ...audioBank,
      tracks: { ...audioBank.tracks, [activeSlot]: nextTrack },
    };
    onUpdateAudioBank(nextBank);
    soundFX.setActiveAudioBank(nextBank);
  };

  const togglePlayTrack = () => {
    if (isPlayingTrack) {
      snesAudio.stopTrack();
      setIsPlayingTrack(false);
    } else {
      snesAudio.setVolumes(0.68, 0.85, false);
      snesAudio.playTrack(activeTrack, true);
      setIsPlayingTrack(true);
    }
  };

  const handleComposeMusicAI = async () => {
    if (!musicPrompt.trim()) {
      setMusicError('Masukkan suasana atau gaya musik MIDI 16-bit yang ingin dibuat.');
      return;
    }
    setMusicBusy(true);
    setMusicError(null);
    setMusicNotice(null);
    try {
      const aiPrefs = loadAiSettings();
      const resp = await fetch('/api/audio/generate-music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: musicPrompt.trim(),
          context: activeSlot,
          genre: genreLabel,
          model: aiPrefs.model,
          provider: aiPrefs.provider,
          openaiModel: aiPrefs.openaiModel,
          ai: aiPrefs,
        }),
      });
      const data = (await resp.json()) as { track?: SnesMusicTrack; error?: string };
      if (!resp.ok || !data.track) {
        throw new Error(data.error || 'Gagal menggubah musik.');
      }
      const nextBank: ProjectAudioBank = {
        ...audioBank,
        tracks: { ...audioBank.tracks, [activeSlot]: data.track },
      };
      onUpdateAudioBank(nextBank);
      soundFX.setActiveAudioBank(nextBank);
      snesAudio.setVolumes(0.68, 0.85, false);
      snesAudio.playTrack(data.track, true);
      setIsPlayingTrack(true);
      setMusicNotice(`Komposisi "${data.track.name}" (${data.track.bpm} BPM) selesai & terpasang di slot ${activeSlot}.`);
    } catch (err) {
      setMusicError(err instanceof Error ? err.message : 'Gagal menghubungi AI Composer.');
    } finally {
      setMusicBusy(false);
    }
  };

  const toggleStepNote = (channelId: string, step: number) => {
    updateActiveTrack((track) => ({
      ...track,
      channels: track.channels.map((ch) => {
        if (ch.id !== channelId) return ch;
        const exists = ch.notes.some((n) => n.step === step);
        if (exists) {
          return { ...ch, notes: ch.notes.filter((n) => n.step !== step) };
        }
        const defaultMidi =
          ch.instrument === 'snes_drums'
            ? step % 4 === 0
              ? 36
              : step % 4 === 2
                ? 38
                : 42
            : ch.instrument.includes('bass')
              ? 43
              : 67;
        return {
          ...ch,
          notes: [...ch.notes, { step, midi: defaultMidi, dur: 2, vel: 0.78 }].sort((a, b) => a.step - b.step),
        };
      }),
    }));
  };

  // --- SFX Helpers ---
  const updateActiveSfx = (updater: (r: SnesSfxRecipe) => SnesSfxRecipe) => {
    if (!activeSfx) return;
    const key = selectedSfxKey in audioBank.sfx ? selectedSfxKey : sfxEntries[0]?.[0];
    if (!key) return;
    const nextRecipe = updater(activeSfx);
    const nextBank: ProjectAudioBank = {
      ...audioBank,
      sfx: { ...audioBank.sfx, [key]: nextRecipe },
    };
    onUpdateAudioBank(nextBank);
    soundFX.setActiveAudioBank(nextBank);
  };

  const handleGenerateSfxAI = async () => {
    if (!sfxPrompt.trim()) {
      setSfxError('Tuliskan karakter efek suara yang ingin dirancang.');
      return;
    }
    setSfxBusy(true);
    setSfxError(null);
    setSfxNotice(null);
    try {
      const aiPrefs = loadAiSettings();
      const targetSlot: SfxEventSlot = activeSfx?.eventSlot ?? 'custom';
      const resp = await fetch('/api/audio/generate-sfx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: sfxPrompt.trim(),
          eventSlot: targetSlot,
          genre: genreLabel,
          model: aiPrefs.model,
          provider: aiPrefs.provider,
          openaiModel: aiPrefs.openaiModel,
          ai: aiPrefs,
        }),
      });
      const data = (await resp.json()) as { sfx?: SnesSfxRecipe; error?: string };
      if (!resp.ok || !data.sfx) {
        throw new Error(data.error || 'Gagal membuat efek suara SFX.');
      }
      const key = selectedSfxKey in audioBank.sfx ? selectedSfxKey : data.sfx.id;
      const nextBank: ProjectAudioBank = {
        ...audioBank,
        sfx: { ...audioBank.sfx, [key]: { ...data.sfx, eventSlot: targetSlot } },
      };
      onUpdateAudioBank(nextBank);
      soundFX.setActiveAudioBank(nextBank);
      snesAudio.playSfxRecipe(data.sfx);
      setSfxNotice(`SFX "${data.sfx.name}" (${data.sfx.layers.length} layer wave) selesai & terpasang!`);
    } catch (err) {
      setSfxError(err instanceof Error ? err.message : 'Gagal menghubungi AI Sound Designer.');
    } finally {
      setSfxBusy(false);
    }
  };

  const handleAddCustomSfx = () => {
    const id = `custom_${Date.now().toString(36)}`;
    const fresh: SnesSfxRecipe = {
      id,
      name: 'New Wave SFX',
      eventSlot: 'custom',
      gain: 0.8,
      echoMix: 0.15,
      echoDelayMs: 100,
      bitcrush: 0.1,
      layers: [
        {
          wave: 'pulse25',
          delayMs: 0,
          durationMs: 200,
          freqStart: 740,
          freqEnd: 260,
          freqCurve: 'exp',
          attackMs: 4,
          decayMs: 70,
          sustainLevel: 0.3,
          releaseMs: 90,
          volume: 0.7,
          filterType: 'lowpass',
          filterFreqStart: 3800,
          filterFreqEnd: 900,
          filterQ: 1.5,
        },
      ],
    };
    const nextBank: ProjectAudioBank = {
      ...audioBank,
      sfx: { ...audioBank.sfx, [id]: fresh },
    };
    onUpdateAudioBank(nextBank);
    setSelectedSfxKey(id);
    snesAudio.playSfxRecipe(fresh);
  };

  const musicPromptHint = useMemo(
    () =>
      [
        `Scene Context Slot: ${activeSlot}`,
        `Game Genre: ${genreLabel}`,
        musicPrompt.trim() ? `User Draft Request: ${musicPrompt.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    [activeSlot, genreLabel, musicPrompt],
  );

  const sfxPromptHint = useMemo(
    () =>
      [
        `Event Slot: ${activeSfx?.eventSlot ?? 'custom'}`,
        `Game Genre: ${genreLabel}`,
        sfxPrompt.trim() ? `User Draft Request: ${sfxPrompt.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    [activeSfx?.eventSlot, genreLabel, sfxPrompt],
  );

  const handleQuickCopyAudioPrompt = async () => {
    const isMusic = subMode === 'music';
    const basePrompt = isMusic ? RETRO_MUSIC_SYSTEM_PROMPT : RETRO_SFX_SYSTEM_PROMPT;
    const hint = isMusic ? musicPromptHint : sfxPromptHint;
    const ok = await copyTextToClipboard(`${basePrompt}\n\n---\nKONTEKS TARGET SAAT INI:\n${hint}`);
    soundFX.playClick();
    if (ok) {
      if (isMusic) {
        setMusicNotice('System Prompt Musik 16-bit tersalin! Paste ke Chat AI lain lalu tempel JSON hasilnya di Editor JSON.');
      } else {
        setSfxNotice('System Prompt Multi-Wave SFX tersalin! Paste ke Chat AI lain lalu tempel JSON hasilnya di Editor JSON.');
      }
    } else {
      setJsonModalTab('prompt');
      setJsonModalOpen(true);
    }
  };

  const validateExternalMusicJson = (parsed: unknown) => {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'JSON musik harus berupa objek { ... } dengan array "channels".' };
    }
    const obj = parsed as Record<string, unknown>;
    if (!Array.isArray(obj.channels) || obj.channels.length === 0) {
      return { ok: false, error: 'Objek musik wajib memiliki array "channels" berisi minimal 1 channel.' };
    }
    const track = normalizeSnesTrack(parsed, activeSlot);
    const totalNotes = track.channels.reduce((sum, ch) => sum + ch.notes.length, 0);
    return {
      ok: true,
      value: track,
      summary: `Valid · "${track.name}" (${track.bpm} BPM · ${track.channels.length} channels · ${totalNotes} nada)`,
    };
  };

  const validateExternalSfxJson = (parsed: unknown) => {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'JSON SFX harus berupa objek { ... } dengan array "layers".' };
    }
    const obj = parsed as Record<string, unknown>;
    if (!Array.isArray(obj.layers) || obj.layers.length === 0) {
      return { ok: false, error: 'Objek SFX wajib memiliki array "layers" berisi minimal 1 layer gelombang.' };
    }
    const sfx = normalizeSnesSfx(parsed, activeSfx?.eventSlot ?? 'custom');
    return {
      ok: true,
      value: sfx,
      summary: `Valid · "${sfx.name}" (${sfx.layers.length} layers · slot ${sfx.eventSlot})`,
    };
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#0B0E14] text-slate-100">
      {/* Studio Audio Mode Header */}
      <div className="flex items-center justify-between border-b border-white/10 bg-[#111621] px-5 py-3">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Audio Studio — 16-Bit MIDI Composer & Multi-Wave SFX Lab
          </h2>
          <p className="text-xs text-slate-400">
            100% Web Audio 16-Bit Retro Synth · Komposisi AI JSON instan & langsung terhubung ke gameplay
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleQuickCopyAudioPrompt}
            className="flex items-center gap-1.5 rounded-md border border-amber-500/45 bg-amber-500/12 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 whitespace-nowrap"
            title="Salin System Prompt Audio untuk dipakai di Chat AI lain"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copy System Prompt</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setJsonModalTab('json');
              setJsonModalOpen(true);
              soundFX.playClick();
            }}
            className="flex items-center gap-1.5 rounded-md border border-blue-500/45 bg-blue-500/12 px-2.5 py-1.5 text-xs font-semibold text-blue-200 hover:bg-blue-500/20 whitespace-nowrap"
            title="Buka Editor JSON untuk edit manual atau paste dari Chat AI lain"
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>Editor JSON</span>
          </button>

          <div className="flex items-center gap-1 rounded-lg bg-[#0B0E14] p-1">
            <button
              type="button"
              onClick={() => setSubMode('music')}
              className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                subMode === 'music' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Music className="h-3.5 w-3.5" />
              MIDI Music Sequencer
            </button>
            <button
              type="button"
              onClick={() => {
                setSubMode('sfx');
                if (isPlayingTrack) {
                  snesAudio.stopTrack();
                  setIsPlayingTrack(false);
                }
              }}
              className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                subMode === 'sfx' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Waves className="h-3.5 w-3.5" />
              Multi-Wave SFX Lab
            </button>
          </div>
        </div>
      </div>

      {subMode === 'music' ? (
        <div className="flex flex-1 overflow-hidden">
          {/* Left Column: Context Slots + AI Music Prompt */}
          <aside className="studio-scroll flex w-[320px] shrink-0 flex-col gap-5 overflow-y-auto border-r border-white/10 bg-[#111621] p-4">
            {/* Slot Selector */}
            <div>
              <div className="mb-2 text-xs font-semibold text-slate-300">Slot Musik Game</div>
              <div className="space-y-1">
                {ALL_MUSIC_SLOTS.map((slot) => {
                  const tr = audioBank.tracks[slot.id];
                  const isActive = activeSlot === slot.id;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => {
                        setActiveSlot(slot.id);
                        if (isPlayingTrack && tr) {
                          snesAudio.playTrack(tr, true);
                        }
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                        isActive
                          ? 'bg-blue-600/20 text-white border border-blue-500/50'
                          : 'bg-[#0B0E14] text-slate-300 border border-transparent hover:border-white/10'
                      }`}
                    >
                      <span className="font-medium">{slot.label}</span>
                      <span className="font-mono-tabular text-[11px] text-slate-400">
                        {tr ? `${tr.bpm} BPM` : 'Default'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* AI Composer Prompt */}
            <div className="space-y-3 border-t border-white/10 pt-4">
              <div className="text-xs font-semibold text-white">AI 16-Bit MIDI Composer</div>
              <textarea
                value={musicPrompt}
                onChange={(e) => setMusicPrompt(e.target.value)}
                rows={3}
                placeholder="Contoh: Musik overworld petualangan heroik dengan flute, harpa celtic, dan string hangat..."
                className="w-full resize-none rounded-lg border border-white/10 bg-[#0B0E14] p-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={musicBusy}
                onClick={handleComposeMusicAI}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                {musicBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {musicBusy ? 'Menggubah Musik...' : `Generate Musik (${activeSlot})`}
              </button>

              {musicError && (
                <div className="rounded-lg border border-red-500/30 bg-red-950/40 p-2.5 text-xs text-red-200">
                  {musicError}
                </div>
              )}
              {musicNotice && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 p-2.5 text-xs text-emerald-200">
                  {musicNotice}
                </div>
              )}

              <div className="space-y-1 pt-1">
                <div className="text-[11px] text-slate-500">Prompt cepat:</div>
                {[
                  'Heroic RPG overworld theme with flute lead, celtic harp arpeggio and warm strings',
                  'Intense 16-bit boss fight with brass stabs, slap bass and driving snare drums',
                  'Mysterious dark crystal cavern with choir pad, cathedral organ and deep echo',
                  'Neon cyberpunk night market with funky slap bass, electric piano and pulse synth',
                ].map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => setMusicPrompt(idea)}
                    className="block w-full truncate rounded border border-white/8 bg-[#0B0E14] px-2.5 py-1.5 text-left text-[11px] text-slate-400 hover:border-blue-500/40 hover:text-slate-200"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Right Main Area: Transport + SPC700 DSP + 6-Channel Interactive Tracker */}
          <main className="studio-scroll flex-1 overflow-y-auto p-5 space-y-5">
            {/* Transport & Echo DSP Strip */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#131822] p-4">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={togglePlayTrack}
                  className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors ${
                    isPlayingTrack
                      ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      : 'bg-blue-600 text-white hover:bg-blue-500'
                  }`}
                >
                  {isPlayingTrack ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {isPlayingTrack ? 'Stop' : 'Play Track'}
                </button>
                <div>
                  <div className="font-display text-sm font-semibold text-white">{activeTrack.name}</div>
                  <div className="text-xs text-slate-400">
                    {activeTrack.mood} · {activeTrack.channels.length} channels · {activeTrack.totalSteps} steps
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="flex flex-col text-[11px] text-slate-400">
                  <span className="mb-1 flex justify-between gap-2">
                    <span>BPM</span>
                    <span className="font-mono-tabular text-slate-200">{activeTrack.bpm}</span>
                  </span>
                  <input
                    type="range"
                    min={60}
                    max={190}
                    value={activeTrack.bpm}
                    onChange={(e) =>
                      updateActiveTrack((t) => ({ ...t, bpm: Number(e.target.value) }))
                    }
                    className="w-24 accent-blue-500"
                  />
                </label>

                <label className="flex flex-col text-[11px] text-slate-400">
                  <span className="mb-1 flex justify-between gap-2">
                    <span>Studio Echo</span>
                    <span className="font-mono-tabular text-slate-200">
                      {Math.round(activeTrack.echoMix * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={0.5}
                    step={0.02}
                    value={activeTrack.echoMix}
                    onChange={(e) =>
                      updateActiveTrack((t) => ({ ...t, echoMix: Number(e.target.value) }))
                    }
                    className="w-24 accent-blue-500"
                  />
                </label>

                <label className="flex flex-col text-[11px] text-slate-400">
                  <span className="mb-1 flex justify-between gap-2">
                    <span>Delay</span>
                    <span className="font-mono-tabular text-slate-200">{activeTrack.echoDelayMs}ms</span>
                  </span>
                  <input
                    type="range"
                    min={90}
                    max={350}
                    step={10}
                    value={activeTrack.echoDelayMs}
                    onChange={(e) =>
                      updateActiveTrack((t) => ({ ...t, echoDelayMs: Number(e.target.value) }))
                    }
                    className="w-24 accent-blue-500"
                  />
                </label>
              </div>
            </div>

            {/* Interactive Multi-Channel Tracker */}
            <div className="space-y-3">
              {activeTrack.channels.map((ch) => {
                const isSolo = soloChannelId === ch.id;
                const stepMap = new Map<number, number>();
                ch.notes.forEach((n) => stepMap.set(n.step, n.midi));
                const displaySteps = Math.min(64, activeTrack.totalSteps);

                return (
                  <div
                    key={ch.id}
                    className="rounded-xl border border-white/10 bg-[#131822] p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-semibold text-white w-28 truncate">{ch.name}</span>
                        <select
                          value={ch.instrument}
                          onChange={(e) => {
                            const inst = e.target.value as SnesInstrumentId;
                            updateActiveTrack((t) => ({
                              ...t,
                              channels: t.channels.map((c) =>
                                c.id === ch.id ? { ...c, instrument: inst } : c,
                              ),
                            }));
                          }}
                          className="rounded-md border border-white/10 bg-[#0B0E14] px-2.5 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                        >
                          {ALL_SNES_INSTRUMENTS.map((inst) => (
                            <option key={inst.id} value={inst.id}>
                              {inst.label} ({inst.role})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.05}
                          value={ch.volume}
                          onChange={(e) => {
                            const vol = Number(e.target.value);
                            updateActiveTrack((t) => ({
                              ...t,
                              channels: t.channels.map((c) =>
                                c.id === ch.id ? { ...c, volume: vol } : c,
                              ),
                            }));
                          }}
                          className="w-20 accent-blue-500"
                          title="Channel Volume"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveTrack((t) => ({
                              ...t,
                              channels: t.channels.map((c) =>
                                c.id === ch.id ? { ...c, muted: !c.muted } : c,
                              ),
                            }))
                          }
                          className={`rounded px-2 py-1 text-[11px] font-semibold ${
                            ch.muted
                              ? 'bg-red-500/25 text-red-200'
                              : 'bg-[#0B0E14] text-slate-400 hover:text-white'
                          }`}
                        >
                          {ch.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const nextSolo = isSolo ? null : ch.id;
                            setSoloChannelId(nextSolo);
                            snesAudio.setSoloChannel(nextSolo);
                          }}
                          className={`rounded px-2 py-1 font-mono-tabular text-[11px] font-semibold ${
                            isSolo
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-[#0B0E14] text-slate-400 hover:text-white'
                          }`}
                        >
                          S
                        </button>
                      </div>
                    </div>

                    {/* 64-Step Clickable Tracker Row */}
                    <div className="grid grid-cols-32 gap-[2px] sm:grid-cols-64">
                      {Array.from({ length: displaySteps }).map((_, stepIdx) => {
                        const midi = stepMap.get(stepIdx);
                        const hasNote = midi !== undefined;
                        const isBeat = stepIdx % 4 === 0;
                        const isPlayhead = playheadStep === stepIdx;
                        const heightPct = hasNote
                          ? Math.max(28, Math.min(100, ((midi - 30) / 56) * 100))
                          : 0;

                        return (
                          <button
                            key={stepIdx}
                            type="button"
                            onClick={() => toggleStepNote(ch.id, stepIdx)}
                            title={`Step ${stepIdx + 1}${hasNote ? ` · MIDI ${midi}` : ' (klik untuk tambah nada)'}`}
                            className={`relative h-8 rounded-[2px] transition-colors ${
                              isPlayhead
                                ? 'bg-amber-400/35 ring-1 ring-amber-400'
                                : isBeat
                                  ? 'bg-[#1C2434]'
                                  : 'bg-[#0D1119]'
                            }`}
                          >
                            {hasNote && (
                              <span
                                className={`absolute bottom-0 left-0 right-0 rounded-[2px] ${
                                  ch.muted ? 'bg-slate-600' : 'bg-blue-500'
                                }`}
                                style={{ height: `${heightPct}%` }}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </main>
        </div>
      ) : (
        /* ================= MULTI-WAVE SFX LAB ================= */
        <div className="flex flex-1 overflow-hidden">
          {/* Left SFX Bank List */}
          <aside className="studio-scroll flex w-[300px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-white/10 bg-[#111621] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">Bank SFX Proyek</span>
              <button
                type="button"
                onClick={handleAddCustomSfx}
                className="flex items-center gap-1 rounded-md bg-blue-600/20 px-2 py-1 text-xs font-medium text-blue-200 hover:bg-blue-600/30"
              >
                <Plus className="h-3.5 w-3.5" />
                Baru
              </button>
            </div>

            <div className="space-y-1">
              {sfxEntries.map(([key, recipe]) => {
                const isSel = key === selectedSfxKey;
                const slotLabel =
                  ALL_SFX_SLOTS.find((s) => s.id === recipe.eventSlot)?.label || recipe.eventSlot;
                return (
                  <div
                    key={key}
                    onClick={() => setSelectedSfxKey(key)}
                    className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 transition-colors ${
                      isSel
                        ? 'border-blue-500/60 bg-blue-600/15 text-white'
                        : 'border-transparent bg-[#0B0E14] text-slate-300 hover:border-white/10'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium">{recipe.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {slotLabel} · {recipe.layers.length} waves
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        snesAudio.playSfxRecipe(recipe);
                      }}
                      title="Tes Suara"
                      className="rounded-md bg-white/5 p-1.5 text-slate-300 hover:bg-blue-600 hover:text-white"
                    >
                      <Play className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Right SFX AI Prompt + Multi-Layer Mixer */}
          <main className="studio-scroll flex-1 overflow-y-auto p-5 space-y-5">
            {/* AI SFX Designer Bar */}
            <div className="rounded-xl border border-white/10 bg-[#131822] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    AI Multi-Wave SFX Designer
                  </h3>
                  <p className="text-xs text-slate-400">
                    AI meracik campuran beberapa gelombang (pulse, saw, triangle, noise, sweep, echo) retro 16-bit.
                  </p>
                </div>
                {activeSfx && (
                  <button
                    type="button"
                    onClick={() => snesAudio.playSfxRecipe(activeSfx)}
                    className="flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Tes Suara ({activeSfx.name})
                  </button>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={sfxPrompt}
                  onChange={(e) => setSfxPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleGenerateSfxAI();
                  }}
                  placeholder="Contoh: Tebasan pedang kristal berat dengan dentingan magis, atau ledakan plasma retro 16-bit..."
                  className="flex-1 rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={sfxBusy}
                  onClick={handleGenerateSfxAI}
                  className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
                >
                  {sfxBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  Generate SFX
                </button>
              </div>

              {sfxError && (
                <div className="rounded-lg border border-red-500/30 bg-red-950/40 p-2 text-xs text-red-200">
                  {sfxError}
                </div>
              )}
              {sfxNotice && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 p-2 text-xs text-emerald-200">
                  {sfxNotice}
                </div>
              )}
            </div>

            {/* Active SFX Master & Layer Editor */}
            {activeSfx && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 rounded-xl border border-white/10 bg-[#131822] p-4 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">Nama SFX</label>
                    <input
                      type="text"
                      value={activeSfx.name}
                      onChange={(e) => updateActiveSfx((r) => ({ ...r, name: e.target.value }))}
                      className="w-full rounded-md border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                      <span>Master Gain</span>
                      <span className="font-mono-tabular text-slate-200">{activeSfx.gain.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.2}
                      step={0.05}
                      value={activeSfx.gain}
                      onChange={(e) => updateActiveSfx((r) => ({ ...r, gain: Number(e.target.value) }))}
                      className="w-full accent-blue-500"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                      <span>Retro Grit (Bitcrush)</span>
                      <span className="font-mono-tabular text-slate-200">
                        {Math.round((activeSfx.bitcrush ?? 0) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.85}
                      step={0.05}
                      value={activeSfx.bitcrush ?? 0}
                      onChange={(e) => updateActiveSfx((r) => ({ ...r, bitcrush: Number(e.target.value) }))}
                      className="w-full accent-blue-500"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                      <span>Echo Mix</span>
                      <span className="font-mono-tabular text-slate-200">
                        {Math.round(activeSfx.echoMix * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.6}
                      step={0.04}
                      value={activeSfx.echoMix}
                      onChange={(e) => updateActiveSfx((r) => ({ ...r, echoMix: Number(e.target.value) }))}
                      className="w-full accent-blue-500"
                    />
                  </div>
                </div>

                {/* Wave Layers */}
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-300">
                    Layer Gelombang Campuran ({activeSfx.layers.length}/5)
                  </h4>
                  {activeSfx.layers.length < 5 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveSfx((r) => ({
                          ...r,
                          layers: [
                            ...r.layers,
                            {
                              wave: 'triangle',
                              delayMs: 20,
                              durationMs: 180,
                              freqStart: 520,
                              freqEnd: 220,
                              freqCurve: 'exp',
                              attackMs: 5,
                              decayMs: 70,
                              sustainLevel: 0.25,
                              releaseMs: 80,
                              volume: 0.5,
                              filterType: 'lowpass',
                              filterFreqStart: 3200,
                              filterFreqEnd: 900,
                              filterQ: 1.4,
                            },
                          ],
                        }))
                      }
                      className="flex items-center gap-1 rounded-md border border-white/10 bg-[#131822] px-2.5 py-1 text-xs text-slate-200 hover:border-blue-500"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah Layer Wave
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  {activeSfx.layers.map((layer, idx) => {
                    const patchLayer = (patch: Partial<SnesSfxLayer>) =>
                      updateActiveSfx((r) => ({
                        ...r,
                        layers: r.layers.map((l, i) => (i === idx ? { ...l, ...patch } : l)),
                      }));

                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-white/10 bg-[#131822] p-3.5 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular text-xs font-semibold text-blue-300">
                            Layer {idx + 1}
                          </span>
                          <select
                            value={layer.wave}
                            onChange={(e) => patchLayer({ wave: e.target.value as SfxWaveKind })}
                            className="rounded-md border border-white/10 bg-[#0B0E14] px-2 py-1 text-xs text-slate-100"
                          >
                            {WAVE_OPTIONS.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.label}
                              </option>
                            ))}
                          </select>
                          {activeSfx.layers.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateActiveSfx((r) => ({
                                  ...r,
                                  layers: r.layers.filter((_, i) => i !== idx),
                                }))
                              }
                              className="rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-[11px] text-slate-400">
                          <label>
                            <div className="mb-0.5 flex justify-between">
                              <span>Freq Start</span>
                              <span className="font-mono-tabular text-slate-200">{layer.freqStart}Hz</span>
                            </div>
                            <input
                              type="range"
                              min={40}
                              max={4200}
                              step={10}
                              value={layer.freqStart}
                              onChange={(e) => patchLayer({ freqStart: Number(e.target.value) })}
                              className="w-full accent-blue-500"
                            />
                          </label>
                          <label>
                            <div className="mb-0.5 flex justify-between">
                              <span>Freq End</span>
                              <span className="font-mono-tabular text-slate-200">{layer.freqEnd}Hz</span>
                            </div>
                            <input
                              type="range"
                              min={35}
                              max={4200}
                              step={10}
                              value={layer.freqEnd}
                              onChange={(e) => patchLayer({ freqEnd: Number(e.target.value) })}
                              className="w-full accent-blue-500"
                            />
                          </label>
                          <label>
                            <div className="mb-0.5 flex justify-between">
                              <span>Duration</span>
                              <span className="font-mono-tabular text-slate-200">{layer.durationMs}ms</span>
                            </div>
                            <input
                              type="range"
                              min={25}
                              max={1200}
                              step={15}
                              value={layer.durationMs}
                              onChange={(e) => patchLayer({ durationMs: Number(e.target.value) })}
                              className="w-full accent-blue-500"
                            />
                          </label>
                          <label>
                            <div className="mb-0.5 flex justify-between">
                              <span>Volume</span>
                              <span className="font-mono-tabular text-slate-200">
                                {Math.round(layer.volume * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.05}
                              max={1}
                              step={0.05}
                              value={layer.volume}
                              onChange={(e) => patchLayer({ volume: Number(e.target.value) })}
                              className="w-full accent-blue-500"
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </main>
        </div>
      )}

      {subMode === 'music' ? (
        <ExternalAiJsonModal<SnesMusicTrack>
          open={jsonModalOpen}
          initialTab={jsonModalTab}
          title={`System Prompt & Editor JSON — Musik 16-Bit (${activeSlot})`}
          subtitle="Salin System Prompt ke Chat AI lain, minta buatkan musik 64-step JSON, lalu paste hasilnya atau edit manual di sini."
          systemPrompt={RETRO_MUSIC_SYSTEM_PROMPT}
          promptContextHint={musicPromptHint}
          initialData={activeTrack}
          validate={validateExternalMusicJson}
          applyLabel={`Terapkan ke Slot "${activeSlot}" & Putar`}
          onApply={(track) => {
            const nextBank: ProjectAudioBank = {
              ...audioBank,
              tracks: { ...audioBank.tracks, [activeSlot]: track },
            };
            onUpdateAudioBank(nextBank);
            soundFX.setActiveAudioBank(nextBank);
            snesAudio.setVolumes(0.68, 0.85, false);
            snesAudio.playTrack(track, true);
            setIsPlayingTrack(true);
            setMusicNotice(`Musik "${track.name}" (${track.bpm} BPM) diterapkan dari Editor JSON ke slot ${activeSlot}!`);
          }}
          onClose={() => setJsonModalOpen(false)}
        />
      ) : (
        <ExternalAiJsonModal<SnesSfxRecipe>
          open={jsonModalOpen}
          initialTab={jsonModalTab}
          title="System Prompt & Editor JSON — Multi-Wave SFX"
          subtitle="Salin System Prompt ke Chat AI lain, minta buatkan resep SFX multi-layer JSON, lalu paste hasilnya atau edit manual di sini."
          systemPrompt={RETRO_SFX_SYSTEM_PROMPT}
          promptContextHint={sfxPromptHint}
          initialData={activeSfx}
          validate={validateExternalSfxJson}
          applyLabel="Terapkan ke SFX Aktif & Tes"
          onApply={(sfx) => {
            const key = selectedSfxKey in audioBank.sfx ? selectedSfxKey : sfx.id;
            const nextBank: ProjectAudioBank = {
              ...audioBank,
              sfx: { ...audioBank.sfx, [key]: sfx },
            };
            onUpdateAudioBank(nextBank);
            soundFX.setActiveAudioBank(nextBank);
            setSelectedSfxKey(key);
            snesAudio.playSfxRecipe(sfx);
            setSfxNotice(`SFX "${sfx.name}" (${sfx.layers.length} layer) diterapkan dari Editor JSON!`);
          }}
          applyAsNewLabel="Simpan sebagai SFX Baru"
          onApplyAsNew={(sfx) => {
            const baseKey = (sfx.id || 'sfx_import').replace(/[^a-z0-9_]+/gi, '_').toLowerCase();
            const uniqueKey = baseKey in audioBank.sfx
              ? `${baseKey}_${Date.now().toString(36).slice(-4)}`
              : baseKey;
            const fresh: SnesSfxRecipe = { ...sfx, id: uniqueKey };
            const nextBank: ProjectAudioBank = {
              ...audioBank,
              sfx: { ...audioBank.sfx, [uniqueKey]: fresh },
            };
            onUpdateAudioBank(nextBank);
            soundFX.setActiveAudioBank(nextBank);
            setSelectedSfxKey(uniqueKey);
            snesAudio.playSfxRecipe(fresh);
            setSfxNotice(`SFX baru "${fresh.name}" ditambahkan dari Editor JSON!`);
          }}
          onClose={() => setJsonModalOpen(false)}
        />
      )}
    </div>
  );
};
