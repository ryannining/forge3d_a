/**
 * ForgeCraft 3D — SNES-Style AI MIDI Music & Multi-Wave SFX Audio Engine
 *
 * 100% procedural Web Audio API engine inspired by the Super Nintendo SPC700:
 * - 6-channel MIDI/tracker music sequencer with authentic warm 16-bit instrument
 *   patches (flute, brass, strings, harp, piano, lead synth, choir, organ, bass,
 *   slap bass, drums), global stereo SNES echo/reverb DSP, swing, channel mute/solo,
 *   and live step playhead telemetry for the Audio Studio.
 * - Multi-wave layered SFX synthesizer combining 1–5 oscillators/noise layers
 *   (sine, square, sawtooth, triangle, pulse25, pulse12, white/pink/metallic noise)
 *   with pitch sweeps, filter sweeps, ADSR envelopes, LFO vibrato, chip arpeggios,
 *   optional 12-bit/8-bit grit, and stereo echo.
 */

export type SnesInstrumentId =
  | 'snes_flute'
  | 'snes_brass'
  | 'snes_strings'
  | 'snes_harp'
  | 'snes_piano'
  | 'snes_lead_synth'
  | 'snes_choir'
  | 'snes_organ'
  | 'snes_bass'
  | 'snes_slap_bass'
  | 'snes_drums';

export const ALL_SNES_INSTRUMENTS: { id: SnesInstrumentId; label: string; role: string }[] = [
  { id: 'snes_flute', label: '16-Bit Flute', role: 'Lead' },
  { id: 'snes_brass', label: 'Hero Brass', role: 'Lead' },
  { id: 'snes_lead_synth', label: '16-Bit Pulse Lead', role: 'Lead' },
  { id: 'snes_strings', label: 'Warm Strings', role: 'Harmony' },
  { id: 'snes_choir', label: 'Ethereal Choir', role: 'Pad' },
  { id: 'snes_organ', label: 'Cathedral Organ', role: 'Pad' },
  { id: 'snes_harp', label: 'Celtic Harp', role: 'Arp' },
  { id: 'snes_piano', label: 'Electric Piano', role: 'Chord' },
  { id: 'snes_bass', label: 'Deep Synth Bass', role: 'Bass' },
  { id: 'snes_slap_bass', label: 'Funk Slap Bass', role: 'Bass' },
  { id: 'snes_drums', label: '16-Bit Drum Kit', role: 'Perc' },
];

export type MusicContextSlot =
  | 'title'
  | 'explore'
  | 'town'
  | 'dungeon'
  | 'battle'
  | 'boss'
  | 'victory';

export const ALL_MUSIC_SLOTS: { id: MusicContextSlot; label: string }[] = [
  { id: 'title', label: 'Title Screen' },
  { id: 'explore', label: 'Overworld Explore' },
  { id: 'town', label: 'Town / Hub' },
  { id: 'dungeon', label: 'Dungeon / Cave' },
  { id: 'battle', label: 'Battle Theme' },
  { id: 'boss', label: 'Boss Fight' },
  { id: 'victory', label: 'Victory Fanfare' },
];

export interface SnesNoteEvent {
  /** 0-indexed step in the loop (0 .. totalSteps - 1) */
  step: number;
  /** MIDI note number (24..96; for drums: 36=kick, 38=snare, 42=hihat, 46=openhat, 45=lowtom, 48=hitom, 49=crash) */
  midi: number;
  /** Note length in steps (1..16) */
  dur: number;
  /** Velocity 0.1..1.0 */
  vel?: number;
}

export interface SnesChannel {
  id: string;
  name: string;
  instrument: SnesInstrumentId;
  volume: number; // 0..1
  pan?: number; // -1..1
  muted?: boolean;
  notes: SnesNoteEvent[];
}

export interface SnesMusicTrack {
  id: string;
  name: string;
  context: MusicContextSlot;
  mood: string;
  bpm: number;
  stepsPerBeat: number; // usually 4 (16th notes)
  totalSteps: number; // 32 or 64
  swing?: number; // 0..0.25
  echoDelayMs: number; // 100..360
  echoFeedback: number; // 0.1..0.55
  echoMix: number; // 0..0.5
  channels: SnesChannel[];
}

export type SfxWaveKind =
  | 'sine'
  | 'square'
  | 'sawtooth'
  | 'triangle'
  | 'pulse25'
  | 'pulse12'
  | 'white_noise'
  | 'pink_noise'
  | 'metallic_noise';

export type SfxEventSlot =
  | 'footstep_gravel'
  | 'footstep_metal'
  | 'footstep_cave'
  | 'attack_melee'
  | 'attack_ranged'
  | 'magic_cast'
  | 'hit_impact'
  | 'heal'
  | 'loot_pickup'
  | 'door_open'
  | 'ui_click'
  | 'ui_confirm'
  | 'ui_cancel'
  | 'victory_fanfare'
  | 'custom';

export const ALL_SFX_SLOTS: { id: SfxEventSlot; label: string }[] = [
  { id: 'attack_melee', label: 'Melee Slash' },
  { id: 'attack_ranged', label: 'Ranged Shot' },
  { id: 'magic_cast', label: 'Magic / Skill Cast' },
  { id: 'hit_impact', label: 'Hit / Damage' },
  { id: 'heal', label: 'Heal / Potion' },
  { id: 'loot_pickup', label: 'Loot / Coin Pickup' },
  { id: 'door_open', label: 'Door / Portal' },
  { id: 'footstep_gravel', label: 'Footstep (Ground)' },
  { id: 'footstep_metal', label: 'Footstep (Stone/Metal)' },
  { id: 'footstep_cave', label: 'Footstep (Dungeon)' },
  { id: 'ui_click', label: 'UI Hover / Tick' },
  { id: 'ui_confirm', label: 'UI Confirm' },
  { id: 'ui_cancel', label: 'UI Cancel' },
  { id: 'victory_fanfare', label: 'Victory Chime' },
  { id: 'custom', label: 'Custom SFX' },
];

export interface SnesSfxLayer {
  wave: SfxWaveKind;
  delayMs: number;
  durationMs: number;
  freqStart: number;
  freqEnd: number;
  freqCurve?: 'exp' | 'lin' | 'step';
  attackMs: number;
  decayMs: number;
  sustainLevel: number; // 0..1
  releaseMs: number;
  volume: number; // 0..1
  filterType?: 'none' | 'lowpass' | 'highpass' | 'bandpass';
  filterFreqStart?: number;
  filterFreqEnd?: number;
  filterQ?: number;
  vibratoHz?: number;
  vibratoDepth?: number;
  arpeggioSemitones?: number[];
}

export interface SnesSfxRecipe {
  id: string;
  name: string;
  eventSlot: SfxEventSlot;
  description?: string;
  gain: number; // 0.1..1.2
  echoMix: number; // 0..0.6
  echoDelayMs: number; // 40..240
  bitcrush?: number; // 0..1
  layers: SnesSfxLayer[];
}

export interface ProjectAudioBank {
  tracks: Partial<Record<MusicContextSlot, SnesMusicTrack>>;
  sfx: Record<string, SnesSfxRecipe>;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function clamp(v: unknown, min: number, max: number, fb: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fb;
  return Math.max(min, Math.min(max, n));
}

/** Validate & normalize an AI-generated SNES MIDI track. */
export function normalizeSnesTrack(raw: unknown, fallbackSlot: MusicContextSlot = 'explore'): SnesMusicTrack {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const validInstruments = new Set<SnesInstrumentId>(ALL_SNES_INSTRUMENTS.map((i) => i.id));
  const validSlots = new Set<MusicContextSlot>(ALL_MUSIC_SLOTS.map((s) => s.id));
  const totalSteps = clamp(r.totalSteps, 16, 128, 64);
  const roundedSteps = totalSteps >= 48 ? 64 : 32;

  const rawChannels = Array.isArray(r.channels) ? r.channels : [];
  const channels: SnesChannel[] = rawChannels.slice(0, 8).map((ch, idx) => {
    const c = (ch && typeof ch === 'object' ? ch : {}) as Record<string, unknown>;
    const inst = validInstruments.has(c.instrument as SnesInstrumentId)
      ? (c.instrument as SnesInstrumentId)
      : idx === 0
        ? 'snes_flute'
        : idx === 1
          ? 'snes_strings'
          : idx === 2
            ? 'snes_harp'
            : idx === 3
              ? 'snes_bass'
              : 'snes_drums';
    const rawNotes = Array.isArray(c.notes) ? c.notes : [];
    const notes: SnesNoteEvent[] = rawNotes
      .slice(0, 160)
      .map((n) => {
        const no = (n && typeof n === 'object' ? n : {}) as Record<string, unknown>;
        return {
          step: Math.floor(clamp(no.step, 0, roundedSteps - 1, 0)),
          midi: Math.round(clamp(no.midi, 24, 96, 60)),
          dur: Math.max(1, Math.round(clamp(no.dur, 1, 16, 2))),
          vel: clamp(no.vel, 0.15, 1.0, 0.78),
        };
      })
      .sort((a, b) => a.step - b.step);

    return {
      id: typeof c.id === 'string' && c.id.trim() ? c.id.trim() : `ch_${idx + 1}`,
      name: typeof c.name === 'string' && c.name.trim() ? c.name.trim() : `Channel ${idx + 1}`,
      instrument: inst,
      volume: clamp(c.volume, 0.05, 1.0, inst === 'snes_drums' ? 0.55 : 0.68),
      pan: clamp(c.pan, -0.8, 0.8, idx % 2 === 0 ? -0.15 : 0.15),
      muted: Boolean(c.muted),
      notes,
    };
  });

  if (channels.length === 0) {
    return buildDefaultSnesTrack(fallbackSlot, 'fantasy');
  }

  return {
    id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `track_${Date.now().toString(36)}`,
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : '16-Bit Composition',
    context: validSlots.has(r.context as MusicContextSlot) ? (r.context as MusicContextSlot) : fallbackSlot,
    mood: typeof r.mood === 'string' && r.mood.trim() ? r.mood.trim() : '16-bit Adventure',
    bpm: Math.round(clamp(r.bpm, 60, 195, 112)),
    stepsPerBeat: 4,
    totalSteps: roundedSteps,
    swing: clamp(r.swing, 0, 0.25, 0),
    echoDelayMs: Math.round(clamp(r.echoDelayMs, 80, 360, 210)),
    echoFeedback: clamp(r.echoFeedback, 0.05, 0.55, 0.3),
    echoMix: clamp(r.echoMix, 0, 0.5, 0.24),
    channels,
  };
}

/** Validate & normalize an AI-generated multi-wave SFX recipe. */
export function normalizeSnesSfx(raw: unknown, fallbackSlot: SfxEventSlot = 'custom'): SnesSfxRecipe {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const validWaves = new Set<SfxWaveKind>([
    'sine', 'square', 'sawtooth', 'triangle', 'pulse25', 'pulse12',
    'white_noise', 'pink_noise', 'metallic_noise',
  ]);
  const validSlots = new Set<SfxEventSlot>(ALL_SFX_SLOTS.map((s) => s.id));
  const rawLayers = Array.isArray(r.layers) ? r.layers : [];
  const layers: SnesSfxLayer[] = rawLayers.slice(0, 5).map((l) => {
    const lo = (l && typeof l === 'object' ? l : {}) as Record<string, unknown>;
    const wave = validWaves.has(lo.wave as SfxWaveKind) ? (lo.wave as SfxWaveKind) : 'square';
    return {
      wave,
      delayMs: Math.round(clamp(lo.delayMs, 0, 600, 0)),
      durationMs: Math.round(clamp(lo.durationMs, 20, 1800, 220)),
      freqStart: Math.round(clamp(lo.freqStart, 35, 9000, 440)),
      freqEnd: Math.round(clamp(lo.freqEnd, 30, 9000, 220)),
      freqCurve: lo.freqCurve === 'lin' || lo.freqCurve === 'step' ? lo.freqCurve : 'exp',
      attackMs: Math.round(clamp(lo.attackMs, 1, 300, 8)),
      decayMs: Math.round(clamp(lo.decayMs, 10, 800, 90)),
      sustainLevel: clamp(lo.sustainLevel, 0, 1, 0.35),
      releaseMs: Math.round(clamp(lo.releaseMs, 10, 900, 110)),
      volume: clamp(lo.volume, 0.05, 1.0, 0.6),
      filterType:
        lo.filterType === 'lowpass' || lo.filterType === 'highpass' || lo.filterType === 'bandpass'
          ? lo.filterType
          : 'lowpass',
      filterFreqStart: Math.round(clamp(lo.filterFreqStart, 80, 12000, 3200)),
      filterFreqEnd: Math.round(clamp(lo.filterFreqEnd, 80, 12000, 900)),
      filterQ: clamp(lo.filterQ, 0.5, 16, 1.4),
      vibratoHz: clamp(lo.vibratoHz, 0, 45, 0),
      vibratoDepth: clamp(lo.vibratoDepth, 0, 400, 0),
      arpeggioSemitones: Array.isArray(lo.arpeggioSemitones)
        ? lo.arpeggioSemitones.slice(0, 8).map((v) => Math.round(clamp(v, -24, 24, 0)))
        : undefined,
    };
  });

  if (layers.length === 0) {
    layers.push({
      wave: 'pulse25',
      delayMs: 0,
      durationMs: 180,
      freqStart: 620,
      freqEnd: 240,
      freqCurve: 'exp',
      attackMs: 4,
      decayMs: 70,
      sustainLevel: 0.25,
      releaseMs: 80,
      volume: 0.6,
      filterType: 'lowpass',
      filterFreqStart: 3800,
      filterFreqEnd: 1100,
      filterQ: 1.5,
    });
  }

  return {
    id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `sfx_${Date.now().toString(36)}`,
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : 'Custom Synth SFX',
    eventSlot: validSlots.has(r.eventSlot as SfxEventSlot) ? (r.eventSlot as SfxEventSlot) : fallbackSlot,
    description: typeof r.description === 'string' ? r.description.trim() : undefined,
    gain: clamp(r.gain, 0.1, 1.2, 0.8),
    echoMix: clamp(r.echoMix, 0, 0.6, 0.14),
    echoDelayMs: Math.round(clamp(r.echoDelayMs, 35, 260, 110)),
    bitcrush: clamp(r.bitcrush, 0, 1, 0.15),
    layers,
  };
}

/** Build rich default multi-channel SNES MIDI tracks per genre & game context. */
export function buildDefaultSnesTrack(
  slot: MusicContextSlot,
  style: 'fantasy' | 'cyberpunk' | 'tropical' | 'dungeon' | 'scifi' = 'fantasy',
): SnesMusicTrack {
  const isBattle = slot === 'battle' || slot === 'boss';
  const isDungeon = slot === 'dungeon';
  const isVictory = slot === 'victory';

  const bpm =
    isVictory ? 132 :
    slot === 'boss' ? 148 :
    slot === 'battle' ? 136 :
    isDungeon ? 84 :
    style === 'cyberpunk' ? 118 :
    style === 'tropical' ? 112 : 102;

  const leadInst: SnesInstrumentId =
    style === 'cyberpunk' ? 'snes_lead_synth' :
    style === 'scifi' ? 'snes_brass' :
    isDungeon ? 'snes_choir' :
    isBattle ? 'snes_brass' : 'snes_flute';

  const padInst: SnesInstrumentId =
    style === 'cyberpunk' ? 'snes_piano' :
    isDungeon ? 'snes_organ' : 'snes_strings';

  const arpInst: SnesInstrumentId =
    style === 'cyberpunk' ? 'snes_lead_synth' : 'snes_harp';

  const bassInst: SnesInstrumentId =
    style === 'cyberpunk' || isBattle ? 'snes_slap_bass' : 'snes_bass';

  // Root progressions per style (MIDI)
  const prog: number[] =
    isVictory ? [60, 65, 67, 72] :
    isDungeon ? [45, 44, 41, 40] :
    isBattle ? [50, 48, 46, 45] :
    style === 'cyberpunk' ? [48, 44, 46, 43] :
    style === 'tropical' ? [52, 57, 50, 55] :
    style === 'scifi' ? [50, 46, 48, 45] :
    [55, 52, 48, 50]; // G - Em - C - D heroic fantasy

  const scaleIntervals =
    isDungeon ? [0, 1, 3, 5, 7, 8, 10] :
    isBattle || style === 'cyberpunk' || style === 'scifi' ? [0, 2, 3, 5, 7, 8, 10] :
    [0, 2, 4, 7, 9, 12]; // bright pentatonic/major

  const leadNotes: SnesNoteEvent[] = [];
  const padNotes: SnesNoteEvent[] = [];
  const arpNotes: SnesNoteEvent[] = [];
  const bassNotes: SnesNoteEvent[] = [];
  const drumNotes: SnesNoteEvent[] = [];

  for (let bar = 0; bar < 4; bar++) {
    const base = bar * 16;
    const root = prog[bar % prog.length];

    // Warm chord pad (triad on beat 1)
    padNotes.push({ step: base, midi: root + 12, dur: 14, vel: 0.52 });
    padNotes.push({ step: base, midi: root + 12 + (isDungeon || isBattle || style === 'cyberpunk' ? 3 : 4), dur: 14, vel: 0.45 });
    padNotes.push({ step: base, midi: root + 19, dur: 14, vel: 0.48 });

    // Expressive SNES melody line
    const melodySteps = isBattle
      ? [0, 2, 4, 6, 8, 10, 12, 14]
      : [0, 4, 6, 8, 12, 14];
    melodySteps.forEach((off, idx) => {
      const deg = scaleIntervals[(bar * 2 + idx + (idx % 2 === 0 ? 2 : 0)) % scaleIntervals.length];
      leadNotes.push({
        step: base + off,
        midi: root + 24 + deg,
        dur: isBattle ? 2 : idx % 2 === 0 ? 4 : 2,
        vel: idx === 0 ? 0.88 : 0.74,
      });
    });

    // Shimmering harp / synth arpeggio
    const arpOffsets = [0, 7, 12, 16, 12, 7, 12, 19];
    for (let s = 0; s < 16; s += 2) {
      const interval = arpOffsets[(s / 2) % arpOffsets.length];
      const minorAdjust = (isDungeon || isBattle || style === 'cyberpunk') && interval === 16 ? 15 : interval;
      arpNotes.push({
        step: base + s,
        midi: root + 12 + minorAdjust,
        dur: 2,
        vel: 0.48,
      });
    }

    // Bass groove
    if (isBattle || style === 'cyberpunk') {
      for (let s = 0; s < 16; s += 2) {
        bassNotes.push({
          step: base + s,
          midi: root - 12 + (s % 4 === 2 ? 12 : 0),
          dur: 2,
          vel: s % 4 === 0 ? 0.86 : 0.65,
        });
      }
    } else {
      [0, 6, 8, 14].forEach((off) => {
        bassNotes.push({ step: base + off, midi: root - 12, dur: off === 0 ? 4 : 2, vel: 0.82 });
      });
    }

    // Percussion pattern
    if (!isDungeon) {
      for (let s = 0; s < 16; s++) {
        if (s === 0 || s === 8 || (isBattle && s === 10)) {
          drumNotes.push({ step: base + s, midi: 36, dur: 1, vel: 0.85 }); // Kick
        }
        if (s === 4 || s === 12) {
          drumNotes.push({ step: base + s, midi: 38, dur: 1, vel: 0.72 }); // Snare
        }
        if (s % 2 === 0) {
          drumNotes.push({ step: base + s, midi: 42, dur: 1, vel: s % 4 === 0 ? 0.45 : 0.3 }); // Hi-hat
        }
      }
    } else {
      drumNotes.push({ step: base, midi: 45, dur: 2, vel: 0.55 });
      drumNotes.push({ step: base + 10, midi: 45, dur: 2, vel: 0.42 });
    }
  }

  return {
    id: `snes_${style}_${slot}`,
    name: `${style.charAt(0).toUpperCase() + style.slice(1)} — ${slot.toUpperCase()}`,
    context: slot,
    mood: `${style} 16-bit ${slot}`,
    bpm,
    stepsPerBeat: 4,
    totalSteps: 64,
    swing: style === 'tropical' ? 0.08 : 0,
    echoDelayMs: isDungeon ? 290 : isBattle ? 160 : 220,
    echoFeedback: isDungeon ? 0.44 : 0.28,
    echoMix: isDungeon ? 0.34 : 0.22,
    channels: [
      { id: 'ch_lead', name: 'Melody Lead', instrument: leadInst, volume: 0.72, pan: -0.1, notes: leadNotes },
      { id: 'ch_pad', name: 'Harmony Pad', instrument: padInst, volume: 0.52, pan: 0.18, notes: padNotes },
      { id: 'ch_arp', name: 'Arpeggio', instrument: arpInst, volume: 0.44, pan: -0.25, notes: arpNotes },
      { id: 'ch_bass', name: 'Bassline', instrument: bassInst, volume: 0.76, pan: 0, notes: bassNotes },
      { id: 'ch_drums', name: 'Percussion', instrument: 'snes_drums', volume: 0.58, pan: 0.08, notes: drumNotes },
    ],
  };
}

/** Build a complete SNES-style multi-wave SFX starter bank. */
export function buildDefaultSfxBank(): Record<string, SnesSfxRecipe> {
  return {
    attack_melee: {
      id: 'sfx_attack_melee',
      name: 'Steel Slash',
      eventSlot: 'attack_melee',
      gain: 0.82,
      echoMix: 0.15,
      echoDelayMs: 95,
      bitcrush: 0.12,
      layers: [
        {
          wave: 'white_noise',
          delayMs: 0,
          durationMs: 145,
          freqStart: 2800,
          freqEnd: 520,
          freqCurve: 'exp',
          attackMs: 3,
          decayMs: 65,
          sustainLevel: 0.2,
          releaseMs: 70,
          volume: 0.65,
          filterType: 'bandpass',
          filterFreqStart: 3600,
          filterFreqEnd: 780,
          filterQ: 2.4,
        },
        {
          wave: 'sawtooth',
          delayMs: 12,
          durationMs: 115,
          freqStart: 620,
          freqEnd: 170,
          freqCurve: 'exp',
          attackMs: 2,
          decayMs: 45,
          sustainLevel: 0.15,
          releaseMs: 60,
          volume: 0.45,
          filterType: 'lowpass',
          filterFreqStart: 2600,
          filterFreqEnd: 550,
          filterQ: 1.5,
        },
      ],
    },
    attack_ranged: {
      id: 'sfx_attack_ranged',
      name: 'Energy / Bow Shot',
      eventSlot: 'attack_ranged',
      gain: 0.8,
      echoMix: 0.18,
      echoDelayMs: 105,
      bitcrush: 0.18,
      layers: [
        {
          wave: 'pulse25',
          delayMs: 0,
          durationMs: 165,
          freqStart: 1380,
          freqEnd: 240,
          freqCurve: 'exp',
          attackMs: 2,
          decayMs: 85,
          sustainLevel: 0.15,
          releaseMs: 70,
          volume: 0.68,
          filterType: 'lowpass',
          filterFreqStart: 4800,
          filterFreqEnd: 900,
          filterQ: 2.2,
        },
        {
          wave: 'white_noise',
          delayMs: 0,
          durationMs: 55,
          freqStart: 2200,
          freqEnd: 800,
          freqCurve: 'lin',
          attackMs: 1,
          decayMs: 30,
          sustainLevel: 0.1,
          releaseMs: 24,
          volume: 0.36,
          filterType: 'highpass',
          filterFreqStart: 1800,
          filterFreqEnd: 1200,
          filterQ: 1.0,
        },
      ],
    },
    magic_cast: {
      id: 'sfx_magic_cast',
      name: 'Arcane Shimmer',
      eventSlot: 'magic_cast',
      gain: 0.85,
      echoMix: 0.36,
      echoDelayMs: 140,
      bitcrush: 0.08,
      layers: [
        {
          wave: 'triangle',
          delayMs: 0,
          durationMs: 380,
          freqStart: 523,
          freqEnd: 1046,
          freqCurve: 'exp',
          attackMs: 14,
          decayMs: 140,
          sustainLevel: 0.45,
          releaseMs: 190,
          volume: 0.65,
          filterType: 'lowpass',
          filterFreqStart: 4400,
          filterFreqEnd: 1900,
          filterQ: 2.0,
          vibratoHz: 14,
          vibratoDepth: 42,
          arpeggioSemitones: [0, 4, 7, 12, 16],
        },
        {
          wave: 'sine',
          delayMs: 45,
          durationMs: 360,
          freqStart: 784,
          freqEnd: 1568,
          freqCurve: 'exp',
          attackMs: 20,
          decayMs: 140,
          sustainLevel: 0.35,
          releaseMs: 180,
          volume: 0.48,
          filterType: 'none',
        },
      ],
    },
    hit_impact: {
      id: 'sfx_hit_impact',
      name: 'Heavy Crunch Hit',
      eventSlot: 'hit_impact',
      gain: 0.9,
      echoMix: 0.12,
      echoDelayMs: 85,
      bitcrush: 0.3,
      layers: [
        {
          wave: 'triangle',
          delayMs: 0,
          durationMs: 135,
          freqStart: 195,
          freqEnd: 46,
          freqCurve: 'exp',
          attackMs: 1,
          decayMs: 75,
          sustainLevel: 0.1,
          releaseMs: 55,
          volume: 0.88,
          filterType: 'lowpass',
          filterFreqStart: 900,
          filterFreqEnd: 180,
          filterQ: 1.2,
        },
        {
          wave: 'white_noise',
          delayMs: 0,
          durationMs: 110,
          freqStart: 1400,
          freqEnd: 260,
          freqCurve: 'exp',
          attackMs: 1,
          decayMs: 55,
          sustainLevel: 0.12,
          releaseMs: 50,
          volume: 0.58,
          filterType: 'bandpass',
          filterFreqStart: 1400,
          filterFreqEnd: 350,
          filterQ: 1.4,
        },
      ],
    },
    heal: {
      id: 'sfx_heal',
      name: 'Restorative Chime',
      eventSlot: 'heal',
      gain: 0.78,
      echoMix: 0.34,
      echoDelayMs: 155,
      bitcrush: 0,
      layers: [
        {
          wave: 'sine',
          delayMs: 0,
          durationMs: 420,
          freqStart: 523,
          freqEnd: 1046,
          freqCurve: 'step',
          attackMs: 8,
          decayMs: 150,
          sustainLevel: 0.42,
          releaseMs: 220,
          volume: 0.65,
          filterType: 'none',
          arpeggioSemitones: [0, 4, 7, 11, 12],
        },
        {
          wave: 'triangle',
          delayMs: 35,
          durationMs: 380,
          freqStart: 1046,
          freqEnd: 1568,
          freqCurve: 'exp',
          attackMs: 12,
          decayMs: 140,
          sustainLevel: 0.3,
          releaseMs: 200,
          volume: 0.4,
          filterType: 'lowpass',
          filterFreqStart: 5200,
          filterFreqEnd: 2200,
          filterQ: 1.0,
        },
      ],
    },
    loot_pickup: {
      id: 'sfx_loot_pickup',
      name: 'Treasure Sparkle',
      eventSlot: 'loot_pickup',
      gain: 0.76,
      echoMix: 0.25,
      echoDelayMs: 120,
      bitcrush: 0.06,
      layers: [
        {
          wave: 'pulse25',
          delayMs: 0,
          durationMs: 220,
          freqStart: 784,
          freqEnd: 1568,
          freqCurve: 'step',
          attackMs: 2,
          decayMs: 85,
          sustainLevel: 0.35,
          releaseMs: 110,
          volume: 0.56,
          filterType: 'lowpass',
          filterFreqStart: 4800,
          filterFreqEnd: 2600,
          filterQ: 1.1,
          arpeggioSemitones: [0, 5, 12],
        },
      ],
    },
    door_open: {
      id: 'sfx_door_open',
      name: 'Portal / Gate Latch',
      eventSlot: 'door_open',
      gain: 0.72,
      echoMix: 0.24,
      echoDelayMs: 140,
      bitcrush: 0.1,
      layers: [
        {
          wave: 'pink_noise',
          delayMs: 0,
          durationMs: 240,
          freqStart: 480,
          freqEnd: 190,
          freqCurve: 'lin',
          attackMs: 18,
          decayMs: 110,
          sustainLevel: 0.3,
          releaseMs: 100,
          volume: 0.55,
          filterType: 'bandpass',
          filterFreqStart: 620,
          filterFreqEnd: 260,
          filterQ: 2.2,
        },
        {
          wave: 'triangle',
          delayMs: 40,
          durationMs: 180,
          freqStart: 220,
          freqEnd: 330,
          freqCurve: 'exp',
          attackMs: 10,
          decayMs: 70,
          sustainLevel: 0.25,
          releaseMs: 90,
          volume: 0.45,
          filterType: 'lowpass',
          filterFreqStart: 1600,
          filterFreqEnd: 800,
          filterQ: 1.0,
        },
      ],
    },
    footstep_gravel: {
      id: 'sfx_footstep_gravel',
      name: 'Ground Step',
      eventSlot: 'footstep_gravel',
      gain: 0.42,
      echoMix: 0.04,
      echoDelayMs: 65,
      bitcrush: 0.1,
      layers: [
        {
          wave: 'pink_noise',
          delayMs: 0,
          durationMs: 55,
          freqStart: 950,
          freqEnd: 280,
          freqCurve: 'exp',
          attackMs: 2,
          decayMs: 26,
          sustainLevel: 0.1,
          releaseMs: 24,
          volume: 0.62,
          filterType: 'bandpass',
          filterFreqStart: 980,
          filterFreqEnd: 340,
          filterQ: 1.5,
        },
      ],
    },
    footstep_metal: {
      id: 'sfx_footstep_metal',
      name: 'Stone / Deck Step',
      eventSlot: 'footstep_metal',
      gain: 0.42,
      echoMix: 0.1,
      echoDelayMs: 75,
      bitcrush: 0.1,
      layers: [
        {
          wave: 'metallic_noise',
          delayMs: 0,
          durationMs: 58,
          freqStart: 1600,
          freqEnd: 540,
          freqCurve: 'exp',
          attackMs: 1,
          decayMs: 28,
          sustainLevel: 0.1,
          releaseMs: 25,
          volume: 0.55,
          filterType: 'bandpass',
          filterFreqStart: 1800,
          filterFreqEnd: 720,
          filterQ: 3.2,
        },
      ],
    },
    footstep_cave: {
      id: 'sfx_footstep_cave',
      name: 'Dungeon Echo Step',
      eventSlot: 'footstep_cave',
      gain: 0.46,
      echoMix: 0.32,
      echoDelayMs: 145,
      bitcrush: 0.08,
      layers: [
        {
          wave: 'triangle',
          delayMs: 0,
          durationMs: 68,
          freqStart: 160,
          freqEnd: 72,
          freqCurve: 'exp',
          attackMs: 2,
          decayMs: 32,
          sustainLevel: 0.1,
          releaseMs: 30,
          volume: 0.65,
          filterType: 'lowpass',
          filterFreqStart: 700,
          filterFreqEnd: 220,
          filterQ: 1.2,
        },
      ],
    },
    ui_click: {
      id: 'sfx_ui_click',
      name: 'Retro Cursor Tick',
      eventSlot: 'ui_click',
      gain: 0.45,
      echoMix: 0.05,
      echoDelayMs: 60,
      bitcrush: 0,
      layers: [
        {
          wave: 'triangle',
          delayMs: 0,
          durationMs: 42,
          freqStart: 880,
          freqEnd: 1180,
          freqCurve: 'exp',
          attackMs: 1,
          decayMs: 18,
          sustainLevel: 0.1,
          releaseMs: 20,
          volume: 0.55,
          filterType: 'lowpass',
          filterFreqStart: 3600,
          filterFreqEnd: 2400,
          filterQ: 1.0,
        },
      ],
    },
    ui_confirm: {
      id: 'sfx_ui_confirm',
      name: 'Retro Menu Confirm',
      eventSlot: 'ui_confirm',
      gain: 0.58,
      echoMix: 0.18,
      echoDelayMs: 100,
      bitcrush: 0,
      layers: [
        {
          wave: 'pulse25',
          delayMs: 0,
          durationMs: 150,
          freqStart: 660,
          freqEnd: 990,
          freqCurve: 'step',
          attackMs: 2,
          decayMs: 60,
          sustainLevel: 0.3,
          releaseMs: 75,
          volume: 0.52,
          filterType: 'lowpass',
          filterFreqStart: 3800,
          filterFreqEnd: 2000,
          filterQ: 1.0,
          arpeggioSemitones: [0, 7],
        },
      ],
    },
    ui_cancel: {
      id: 'sfx_ui_cancel',
      name: 'Retro Menu Cancel',
      eventSlot: 'ui_cancel',
      gain: 0.52,
      echoMix: 0.12,
      echoDelayMs: 90,
      bitcrush: 0,
      layers: [
        {
          wave: 'triangle',
          delayMs: 0,
          durationMs: 120,
          freqStart: 440,
          freqEnd: 260,
          freqCurve: 'exp',
          attackMs: 2,
          decayMs: 50,
          sustainLevel: 0.2,
          releaseMs: 55,
          volume: 0.6,
          filterType: 'lowpass',
          filterFreqStart: 2400,
          filterFreqEnd: 900,
          filterQ: 1.0,
        },
      ],
    },
    victory_fanfare: {
      id: 'sfx_victory_fanfare',
      name: '16-Bit Victory Fanfare',
      eventSlot: 'victory_fanfare',
      gain: 0.82,
      echoMix: 0.32,
      echoDelayMs: 165,
      bitcrush: 0,
      layers: [
        {
          wave: 'pulse25',
          delayMs: 0,
          durationMs: 620,
          freqStart: 523,
          freqEnd: 1046,
          freqCurve: 'step',
          attackMs: 6,
          decayMs: 180,
          sustainLevel: 0.55,
          releaseMs: 260,
          volume: 0.6,
          filterType: 'lowpass',
          filterFreqStart: 4600,
          filterFreqEnd: 2400,
          filterQ: 1.2,
          arpeggioSemitones: [0, 4, 7, 12, 16, 12],
        },
        {
          wave: 'sawtooth',
          delayMs: 90,
          durationMs: 540,
          freqStart: 261,
          freqEnd: 523,
          freqCurve: 'step',
          attackMs: 10,
          decayMs: 160,
          sustainLevel: 0.45,
          releaseMs: 240,
          volume: 0.4,
          filterType: 'lowpass',
          filterFreqStart: 2400,
          filterFreqEnd: 1400,
          filterQ: 1.0,
          arpeggioSemitones: [0, 7, 12],
        },
      ],
    },
  };
}

/** Build a complete default audio bank for a genre style. */
export function buildDefaultAudioBank(
  style: 'fantasy' | 'cyberpunk' | 'tropical' | 'dungeon' | 'scifi' = 'fantasy',
): ProjectAudioBank {
  return {
    tracks: {
      title: buildDefaultSnesTrack('title', style),
      explore: buildDefaultSnesTrack('explore', style),
      town: buildDefaultSnesTrack('town', style),
      dungeon: buildDefaultSnesTrack('dungeon', style),
      battle: buildDefaultSnesTrack('battle', style),
      boss: buildDefaultSnesTrack('boss', style),
      victory: buildDefaultSnesTrack('victory', style),
    },
    sfx: buildDefaultSfxBank(),
  };
}

// ============================================================================
// SNES Web Audio Runtime Synthesizer
// ============================================================================

export class SnesAudioRuntime {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private echoDelay: DelayNode | null = null;
  private echoFeedback: GainNode | null = null;
  private echoWet: GainNode | null = null;

  private pulse25Wave: PeriodicWave | null = null;
  private pulse12Wave: PeriodicWave | null = null;
  private organWave: PeriodicWave | null = null;
  private whiteNoiseBuf: AudioBuffer | null = null;
  private pinkNoiseBuf: AudioBuffer | null = null;
  private metallicNoiseBuf: AudioBuffer | null = null;

  private musicVolume = 0.62;
  private sfxVolume = 0.85;
  private muted = false;

  private currentTrack: SnesMusicTrack | null = null;
  private soloChannelId: string | null = null;
  private isPlaying = false;
  private currentStep = 0;
  private nextStepTime = 0;
  private schedulerTimer: number | null = null;
  private stepListeners = new Set<(step: number) => void>();

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();

      // Master bus + gentle SNES warm lowpass
      const warmFilter = this.ctx.createBiquadFilter();
      warmFilter.type = 'lowpass';
      warmFilter.frequency.value = 11500;
      warmFilter.Q.value = 0.7;

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 5;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.9;

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicVolume;

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxVolume;

      // Global SNES SPC700-style feedback echo
      this.echoDelay = this.ctx.createDelay(0.6);
      this.echoDelay.delayTime.value = 0.21;
      const echoLp = this.ctx.createBiquadFilter();
      echoLp.type = 'lowpass';
      echoLp.frequency.value = 2600;
      this.echoFeedback = this.ctx.createGain();
      this.echoFeedback.gain.value = 0.28;
      this.echoWet = this.ctx.createGain();
      this.echoWet.gain.value = 0.24;

      this.echoDelay.connect(echoLp);
      echoLp.connect(this.echoFeedback);
      this.echoFeedback.connect(this.echoDelay);
      echoLp.connect(this.echoWet);
      this.echoWet.connect(warmFilter);

      this.musicBus.connect(warmFilter);
      this.musicBus.connect(this.echoDelay);
      this.sfxBus.connect(warmFilter);

      warmFilter.connect(comp);
      comp.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.initWaveTables(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private initWaveTables(ctx: AudioContext): void {
    // 25% duty pulse wave
    const makePulse = (duty: number) => {
      const n = 24;
      const real = new Float32Array(n);
      const imag = new Float32Array(n);
      for (let k = 1; k < n; k++) {
        imag[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
      }
      return ctx.createPeriodicWave(real, imag);
    };
    this.pulse25Wave = makePulse(0.25);
    this.pulse12Wave = makePulse(0.125);

    // Organ additive drawbar wave
    const oReal = new Float32Array(10);
    const oImag = new Float32Array([0, 1.0, 0.65, 0.55, 0.38, 0.12, 0.22, 0.08, 0.14, 0.05]);
    this.organWave = ctx.createPeriodicWave(oReal, oImag);

    // Pre-bake 1.5s noise buffers
    const len = Math.floor(ctx.sampleRate * 1.5);
    this.whiteNoiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const wd = this.whiteNoiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1;

    this.pinkNoiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const pd = this.pinkNoiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }

    // Metallic FM-ish noise for cymbals/swords/stone clicks
    this.metallicNoiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const md = this.metallicNoiseBuf.getChannelData(0);
    const freqs = [296, 419, 543, 681, 839, 1021];
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      let acc = 0;
      for (let f = 0; f < freqs.length; f++) {
        acc += Math.sign(Math.sin(2 * Math.PI * freqs[f] * t));
      }
      md[i] = (acc / freqs.length) * 0.7 + (Math.random() * 2 - 1) * 0.3;
    }
  }

  public onStep(cb: (step: number) => void): () => void {
    this.stepListeners.add(cb);
    return () => this.stepListeners.delete(cb);
  }

  public setVolumes(musicVol: number, sfxVol: number, muted: boolean): void {
    this.musicVolume = clamp(musicVol, 0, 1, 0.62);
    this.sfxVolume = clamp(sfxVol, 0, 1, 0.85);
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.03);
    }
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.03);
    }
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.03);
    }
  }

  public setSoloChannel(channelId: string | null): void {
    this.soloChannelId = channelId;
  }

  public updateTrackLive(track: SnesMusicTrack): void {
    this.currentTrack = track;
    if (this.ctx && this.echoDelay && this.echoFeedback && this.echoWet) {
      const now = this.ctx.currentTime;
      this.echoDelay.delayTime.setTargetAtTime(track.echoDelayMs / 1000, now, 0.05);
      this.echoFeedback.gain.setTargetAtTime(track.echoFeedback, now, 0.05);
      this.echoWet.gain.setTargetAtTime(track.echoMix, now, 0.05);
    }
  }

  public playTrack(track: SnesMusicTrack, restart = true): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const sameTrack = this.currentTrack?.id === track.id && this.isPlaying;
    this.updateTrackLive(track);
    if (sameTrack && !restart) return;

    this.stopTrack();
    this.isPlaying = true;
    this.currentStep = 0;
    this.nextStepTime = ctx.currentTime + 0.05;
    this.schedulerTimer = window.setInterval(() => this.schedulerTick(), 25);
  }

  public stopTrack(): void {
    this.isPlaying = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.stepListeners.forEach((cb) => cb(-1));
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  private schedulerTick(): void {
    const ctx = this.ctx;
    const track = this.currentTrack;
    if (!ctx || !track || !this.isPlaying) return;

    const lookahead = 0.12;
    const baseStepDur = 60 / Math.max(40, track.bpm) / Math.max(1, track.stepsPerBeat || 4);

    while (this.nextStepTime < ctx.currentTime + lookahead) {
      const step = this.currentStep % Math.max(16, track.totalSteps);
      const swingOffset = step % 2 === 1 ? baseStepDur * (track.swing ?? 0) : 0;
      const playAt = this.nextStepTime + swingOffset;

      for (const ch of track.channels) {
        if (ch.muted) continue;
        if (this.soloChannelId && this.soloChannelId !== ch.id) continue;
        for (const ev of ch.notes) {
          if (ev.step === step) {
            this.triggerInstrumentNote(
              ctx,
              ch.instrument,
              ev.midi,
              playAt,
              Math.max(0.04, ev.dur * baseStepDur * 0.94),
              (ev.vel ?? 0.75) * ch.volume,
              ch.pan ?? 0,
            );
          }
        }
      }

      const notifiedStep = step;
      const delayUi = Math.max(0, (playAt - ctx.currentTime) * 1000);
      window.setTimeout(() => {
        if (this.isPlaying) {
          this.stepListeners.forEach((cb) => cb(notifiedStep));
        }
      }, delayUi);

      this.currentStep = (step + 1) % Math.max(16, track.totalSteps);
      this.nextStepTime += baseStepDur;
    }
  }

  /** Synthesize a single SNES instrument note with authentic SPC700 warmth. */
  private triggerInstrumentNote(
    ctx: AudioContext,
    inst: SnesInstrumentId,
    midi: number,
    time: number,
    dur: number,
    gainLevel: number,
    pan: number,
  ): void {
    if (!this.musicBus || gainLevel <= 0.005) return;
    if (inst === 'snes_drums') {
      this.triggerDrumHit(ctx, midi, time, gainLevel);
      return;
    }

    const freq = midiToFreq(midi);
    const outGain = ctx.createGain();
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      outGain.connect(panner);
      panner.connect(this.musicBus);
    } else {
      outGain.connect(this.musicBus);
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.connect(outGain);

    const osc1 = ctx.createOscillator();
    let osc2: OscillatorNode | null = null;
    const peak = Math.min(0.42, gainLevel * 0.32);

    // Patch definitions
    switch (inst) {
      case 'snes_flute': {
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, time);
        osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(freq * 2, time);
        const g2 = ctx.createGain();
        g2.gain.value = 0.16;
        osc2.connect(g2);
        g2.connect(filter);
        // Gentle flute vibrato
        const lfo = ctx.createOscillator();
        const lfoG = ctx.createGain();
        lfo.frequency.value = 5.4;
        lfoG.gain.value = freq * 0.011;
        lfo.connect(lfoG);
        lfoG.connect(osc1.frequency);
        lfo.start(time);
        lfo.stop(time + dur + 0.18);

        filter.frequency.setValueAtTime(2400, time);
        outGain.gain.setValueAtTime(0.0001, time);
        outGain.gain.linearRampToValueAtTime(peak, time + 0.045);
        outGain.gain.setValueAtTime(peak * 0.85, time + dur);
        outGain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.14);
        break;
      }
      case 'snes_brass': {
        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(freq, time);
        osc2 = ctx.createOscillator();
        osc2.type = 'square';
        osc2.frequency.setValueAtTime(freq * 1.004, time);
        const g2 = ctx.createGain();
        g2.gain.value = 0.35;
        osc2.connect(g2);
        g2.connect(filter);
        filter.frequency.setValueAtTime(650, time);
        filter.frequency.exponentialRampToValueAtTime(2900, time + 0.07);
        filter.frequency.exponentialRampToValueAtTime(1600, time + dur);
        filter.Q.value = 1.6;
        outGain.gain.setValueAtTime(0.0001, time);
        outGain.gain.linearRampToValueAtTime(peak * 0.9, time + 0.035);
        outGain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.12);
        break;
      }
      case 'snes_strings': {
        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(freq * 0.996, time);
        osc2 = ctx.createOscillator();
        osc2.type = 'sawtooth';
        osc2.frequency.setValueAtTime(freq * 1.005, time);
        osc2.connect(filter);
        filter.frequency.setValueAtTime(1550, time);
        outGain.gain.setValueAtTime(0.0001, time);
        outGain.gain.linearRampToValueAtTime(peak * 0.65, time + Math.min(0.18, dur * 0.35));
        outGain.gain.setValueAtTime(peak * 0.6, time + dur);
        outGain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.26);
        break;
      }
      case 'snes_harp': {
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, time);
        osc2 = ctx.createOscillator();
        if (this.pulse25Wave) osc2.setPeriodicWave(this.pulse25Wave);
        else osc2.type = 'square';
        osc2.frequency.setValueAtTime(freq * 2, time);
        const g2 = ctx.createGain();
        g2.gain.value = 0.14;
        osc2.connect(g2);
        g2.connect(filter);
        filter.frequency.setValueAtTime(4200, time);
        filter.frequency.exponentialRampToValueAtTime(950, time + dur + 0.25);
        outGain.gain.setValueAtTime(0.0001, time);
        outGain.gain.linearRampToValueAtTime(peak * 0.95, time + 0.008);
        outGain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.34);
        break;
      }
      case 'snes_piano': {
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, time);
        osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(freq * 3, time);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.28, time);
        g2.gain.exponentialRampToValueAtTime(0.01, time + 0.12);
        osc2.connect(g2);
        g2.connect(filter);
        filter.frequency.setValueAtTime(3200, time);
        filter.frequency.exponentialRampToValueAtTime(1100, time + dur + 0.2);
        outGain.gain.setValueAtTime(0.0001, time);
        outGain.gain.linearRampToValueAtTime(peak * 0.95, time + 0.01);
        outGain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.25);
        break;
      }
      case 'snes_choir': {
        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(freq, time);
        osc2 = ctx.createOscillator();
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(freq * 1.003, time);
        osc2.connect(filter);
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(920, time);
        filter.Q.value = 2.6;
        outGain.gain.setValueAtTime(0.0001, time);
        outGain.gain.linearRampToValueAtTime(peak * 0.9, time + 0.16);
        outGain.gain.setValueAtTime(peak * 0.8, time + dur);
        outGain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.32);
        break;
      }
      case 'snes_organ': {
        if (this.organWave) osc1.setPeriodicWave(this.organWave);
        else osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(freq, time);
        filter.frequency.setValueAtTime(2200, time);
        outGain.gain.setValueAtTime(0.0001, time);
        outGain.gain.linearRampToValueAtTime(peak * 0.72, time + 0.02);
        outGain.gain.setValueAtTime(peak * 0.7, time + dur);
        outGain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.16);
        break;
      }
      case 'snes_bass':
      case 'snes_slap_bass': {
        const slap = inst === 'snes_slap_bass';
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, time);
        osc2 = ctx.createOscillator();
        osc2.type = 'sawtooth';
        osc2.frequency.setValueAtTime(freq, time);
        const g2 = ctx.createGain();
        g2.gain.value = slap ? 0.55 : 0.32;
        osc2.connect(g2);
        g2.connect(filter);
        filter.frequency.setValueAtTime(slap ? 2400 : 750, time);
        filter.frequency.exponentialRampToValueAtTime(slap ? 420 : 240, time + Math.min(0.18, dur));
        filter.Q.value = slap ? 3.2 : 1.4;
        outGain.gain.setValueAtTime(0.0001, time);
        outGain.gain.linearRampToValueAtTime(peak * 1.15, time + 0.008);
        outGain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.08);
        break;
      }
      case 'snes_lead_synth':
      default: {
        if (this.pulse25Wave) osc1.setPeriodicWave(this.pulse25Wave);
        else osc1.type = 'square';
        osc1.frequency.setValueAtTime(freq, time);
        filter.frequency.setValueAtTime(2800, time);
        outGain.gain.setValueAtTime(0.0001, time);
        outGain.gain.linearRampToValueAtTime(peak * 0.8, time + 0.014);
        outGain.gain.setValueAtTime(peak * 0.65, time + dur);
        outGain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.12);
        break;
      }
    }

    osc1.connect(filter);
    osc1.start(time);
    osc1.stop(time + dur + 0.38);
    if (osc2) {
      osc2.start(time);
      osc2.stop(time + dur + 0.38);
    }
  }

  private triggerDrumHit(ctx: AudioContext, midi: number, time: number, gainLevel: number): void {
    if (!this.musicBus) return;
    const g = ctx.createGain();
    g.connect(this.musicBus);
    const amp = Math.min(0.5, gainLevel * 0.45);

    if (midi <= 36) {
      // Kick
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);
      g.gain.setValueAtTime(amp, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
      osc.connect(g);
      osc.start(time);
      osc.stop(time + 0.17);
    } else if (midi <= 40) {
      // Snare
      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1850;
      bp.Q.value = 0.9;
      g.gain.setValueAtTime(amp * 0.8, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);
      src.connect(bp);
      bp.connect(g);
      src.start(time);
      src.stop(time + 0.14);

      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(210, time);
      body.frequency.exponentialRampToValueAtTime(115, time + 0.06);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(amp * 0.45, time);
      bg.gain.exponentialRampToValueAtTime(0.0001, time + 0.08);
      body.connect(bg);
      bg.connect(this.musicBus);
      body.start(time);
      body.stop(time + 0.09);
    } else if (midi === 42 || midi === 46 || midi === 49 || midi >= 51) {
      // Hi-hat / Crash
      const open = midi === 46 || midi === 49;
      const dur = midi === 49 ? 0.45 : open ? 0.18 : 0.055;
      const src = ctx.createBufferSource();
      src.buffer = this.metallicNoiseBuf || this.whiteNoiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 5800;
      g.gain.setValueAtTime(amp * 0.48, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      src.connect(hp);
      hp.connect(g);
      src.start(time);
      src.stop(time + dur + 0.02);
    } else {
      // Tom
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const baseF = midi >= 48 ? 220 : 140;
      osc.frequency.setValueAtTime(baseF, time);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.52, time + 0.15);
      g.gain.setValueAtTime(amp * 0.72, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
      osc.connect(g);
      osc.start(time);
      osc.stop(time + 0.19);
    }
  }

  /** Play any multi-wave SNES SFX recipe immediately! */
  public playSfxRecipe(recipe: SnesSfxRecipe, pitchJitter = 1): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || this.muted) return;

    const now = ctx.currentTime + 0.005;
    const sfxMaster = ctx.createGain();
    sfxMaster.gain.value = clamp(recipe.gain, 0.05, 1.3, 0.8) * 0.65;

    let finalDest: AudioNode = this.sfxBus;
    if (recipe.bitcrush && recipe.bitcrush > 0.05) {
      const shaper = ctx.createWaveShaper();
      const steps = Math.max(4, Math.round(32 - recipe.bitcrush * 24));
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) {
        const x = (i / 1023) * 2 - 1;
        curve[i] = Math.round(x * steps) / steps;
      }
      shaper.curve = curve;
      shaper.connect(this.sfxBus);
      finalDest = shaper;
    }

    sfxMaster.connect(finalDest);

    if (recipe.echoMix > 0.02) {
      const d = ctx.createDelay(0.4);
      d.delayTime.value = clamp(recipe.echoDelayMs, 35, 280, 110) / 1000;
      const fb = ctx.createGain();
      fb.gain.value = 0.28;
      const wet = ctx.createGain();
      wet.gain.value = clamp(recipe.echoMix, 0, 0.65, 0.18);
      sfxMaster.connect(d);
      d.connect(fb);
      fb.connect(d);
      d.connect(wet);
      wet.connect(this.sfxBus);
    }

    for (const layer of recipe.layers) {
      const start = now + Math.max(0, layer.delayMs) / 1000;
      const dur = Math.max(0.02, layer.durationMs / 1000);
      const atk = Math.min(dur * 0.4, Math.max(0.002, layer.attackMs / 1000));
      const dec = Math.min(dur * 0.5, Math.max(0.008, layer.decayMs / 1000));
      const rel = Math.max(0.012, layer.releaseMs / 1000);
      const peak = clamp(layer.volume, 0.02, 1.0, 0.6);
      const sus = peak * clamp(layer.sustainLevel, 0.01, 1.0, 0.3);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(peak, start + atk);
      env.gain.linearRampToValueAtTime(Math.max(0.0005, sus), start + atk + dec);
      env.gain.setValueAtTime(Math.max(0.0005, sus), start + dur);
      env.gain.exponentialRampToValueAtTime(0.0001, start + dur + rel);

      let targetNode: AudioNode = env;
      if (layer.filterType && layer.filterType !== 'none') {
        const flt = ctx.createBiquadFilter();
        flt.type = layer.filterType;
        flt.Q.value = clamp(layer.filterQ, 0.5, 16, 1.4);
        const fStart = clamp(layer.filterFreqStart, 60, 14000, 3000);
        const fEnd = clamp(layer.filterFreqEnd, 60, 14000, 800);
        flt.frequency.setValueAtTime(fStart, start);
        flt.frequency.exponentialRampToValueAtTime(Math.max(50, fEnd), start + dur);
        flt.connect(env);
        targetNode = flt;
      }
      env.connect(sfxMaster);

      const isNoise =
        layer.wave === 'white_noise' ||
        layer.wave === 'pink_noise' ||
        layer.wave === 'metallic_noise';

      if (isNoise) {
        const src = ctx.createBufferSource();
        src.buffer =
          layer.wave === 'pink_noise'
            ? this.pinkNoiseBuf
            : layer.wave === 'metallic_noise'
              ? this.metallicNoiseBuf
              : this.whiteNoiseBuf;
        src.loop = true;
        src.connect(targetNode);
        src.start(start);
        src.stop(start + dur + rel + 0.02);
      } else {
        const osc = ctx.createOscillator();
        if (layer.wave === 'pulse25' && this.pulse25Wave) {
          osc.setPeriodicWave(this.pulse25Wave);
        } else if (layer.wave === 'pulse12' && this.pulse12Wave) {
          osc.setPeriodicWave(this.pulse12Wave);
        } else {
          osc.type =
            layer.wave === 'pulse25' || layer.wave === 'pulse12'
              ? 'square'
              : (layer.wave as OscillatorType);
        }

        const f0 = Math.max(25, layer.freqStart * pitchJitter);
        const f1 = Math.max(25, layer.freqEnd * pitchJitter);

        if (layer.arpeggioSemitones && layer.arpeggioSemitones.length > 1) {
          const stepDur = dur / layer.arpeggioSemitones.length;
          layer.arpeggioSemitones.forEach((semi, idx) => {
            const noteF = f0 * Math.pow(2, semi / 12);
            osc.frequency.setValueAtTime(noteF, start + idx * stepDur);
          });
        } else {
          osc.frequency.setValueAtTime(f0, start);
          if (layer.freqCurve === 'lin') {
            osc.frequency.linearRampToValueAtTime(f1, start + dur);
          } else if (layer.freqCurve === 'step') {
            osc.frequency.setValueAtTime(f1, start + dur * 0.5);
          } else {
            osc.frequency.exponentialRampToValueAtTime(f1, start + dur);
          }
        }

        if (layer.vibratoHz && layer.vibratoHz > 0 && layer.vibratoDepth && layer.vibratoDepth > 0) {
          const lfo = ctx.createOscillator();
          const lfoG = ctx.createGain();
          lfo.frequency.value = layer.vibratoHz;
          lfoG.gain.value = layer.vibratoDepth;
          lfo.connect(lfoG);
          lfoG.connect(osc.frequency);
          lfo.start(start);
          lfo.stop(start + dur + rel + 0.02);
        }

        osc.connect(targetNode);
        osc.start(start);
        osc.stop(start + dur + rel + 0.02);
      }
    }
  }
}

export const snesAudio = new SnesAudioRuntime();
