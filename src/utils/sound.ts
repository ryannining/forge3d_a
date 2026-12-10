// Universal SNES-style MIDI & Multi-Wave SFX Audio Engine adapter for ForgeCraft 3D.
// Bridges all existing gameplay audio hooks directly to the project's live SnesAudioRuntime bank.

import type { MapMusicTheme } from '../engine/roadNetwork';
import {
  MusicContextSlot,
  ProjectAudioBank,
  SfxEventSlot,
  SnesMusicTrack,
  SnesSfxRecipe,
  buildDefaultAudioBank,
  buildDefaultSnesTrack,
  snesAudio,
} from '../engine/snesAudioEngine';

export type { MapMusicTheme };
export type FootstepSurface = 'gravel' | 'metal' | 'cave';
export type MusicMode = 'none' | 'explore' | 'cave' | 'battle' | 'town' | 'boss' | 'title' | 'victory';

const DEFAULT_MUSIC_THEME: MapMusicTheme = {
  bpm: 102,
  keyRoot: 43,
  scale: [0, 2, 4, 7, 9, 12],
  chords: [
    [55, 59, 62, 67],
    [52, 55, 59, 64],
    [48, 52, 55, 60],
    [50, 54, 57, 62],
  ],
  bassRoots: [43, 40, 36, 38],
  arpPattern: [0, -1, 2, -1, 3, -1, 1, 2, -1, 3, -1, 2, 0, -1, 1, -1],
  mood: 'Universal 16-bit Adventure',
};

const clampInt = (v: unknown, min: number, max: number, dflt: number): number => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return dflt;
  return Math.max(min, Math.min(max, n));
};

export function normalizeMusicTheme(raw: unknown): MapMusicTheme {
  const r = (raw ?? {}) as Partial<MapMusicTheme>;
  const scale =
    Array.isArray(r.scale) && r.scale.length >= 5
      ? r.scale.slice(0, 8).map((n) => clampInt(n, 0, 16, 0))
      : DEFAULT_MUSIC_THEME.scale;
  const chords =
    Array.isArray(r.chords) && r.chords.length >= 2
      ? r.chords
          .slice(0, 6)
          .map((ch) =>
            Array.isArray(ch) && ch.length >= 3
              ? ch.slice(0, 4).map((n) => clampInt(n, 30, 84, 50))
              : DEFAULT_MUSIC_THEME.chords[0],
          )
      : DEFAULT_MUSIC_THEME.chords;
  const bassRoots =
    Array.isArray(r.bassRoots) && r.bassRoots.length >= 2
      ? r.bassRoots.slice(0, 6).map((n) => clampInt(n, 24, 50, 36))
      : DEFAULT_MUSIC_THEME.bassRoots;
  const arpPattern =
    Array.isArray(r.arpPattern) && r.arpPattern.length >= 8
      ? r.arpPattern.slice(0, 16).map((n) => clampInt(n, -1, 7, -1))
      : DEFAULT_MUSIC_THEME.arpPattern;

  return {
    bpm: clampInt(r.bpm, 64, 160, DEFAULT_MUSIC_THEME.bpm),
    keyRoot: clampInt(r.keyRoot, 28, 52, DEFAULT_MUSIC_THEME.keyRoot),
    scale,
    chords,
    bassRoots,
    arpPattern,
    mood: typeof r.mood === 'string' && r.mood.trim() ? r.mood.trim() : DEFAULT_MUSIC_THEME.mood,
  };
}

class UniversalSnesAudioBridge {
  private bank: ProjectAudioBank = buildDefaultAudioBank('fantasy');
  private _sfxEnabled = true;
  private _musicEnabled = true;
  private currentMode: MusicMode = 'none';
  private vehicleCtx: AudioContext | null = null;
  private vehicleOsc: OscillatorNode | null = null;
  private vehicleGain: GainNode | null = null;
  private vehicleFilter: BiquadFilterNode | null = null;

  public get enabled(): boolean {
    return this._sfxEnabled;
  }

  public get musicEnabled(): boolean {
    return this._musicEnabled;
  }

  public unlock() {
    snesAudio.setVolumes(this._musicEnabled ? 0.58 : 0, this._sfxEnabled ? 0.85 : 0, false);
  }

  public setActiveAudioBank(bank: ProjectAudioBank | null | undefined) {
    if (!bank) return;
    this.bank = bank;
    if (this.currentMode !== 'none' && this._musicEnabled) {
      this.setMusicMode(this.currentMode);
    }
  }

  public getActiveAudioBank(): ProjectAudioBank {
    return this.bank;
  }

  public setEnabled(on: boolean) {
    this.setSfxEnabled(on);
  }

  public setSfxEnabled(on: boolean) {
    this._sfxEnabled = on;
    snesAudio.setVolumes(this._musicEnabled ? 0.58 : 0, this._sfxEnabled ? 0.85 : 0, false);
  }

  public setMusicEnabled(on: boolean) {
    this._musicEnabled = on;
    snesAudio.setVolumes(this._musicEnabled ? 0.58 : 0, this._sfxEnabled ? 0.85 : 0, false);
    if (!on) {
      snesAudio.stopTrack();
    } else if (this.currentMode !== 'none') {
      this.setMusicMode(this.currentMode);
    }
  }

  public stopMusic() {
    this.currentMode = 'none';
    snesAudio.stopTrack();
  }

  public setActiveMusicTheme(_theme: MapMusicTheme | null | undefined) {
    // Legacy hook preserved; active SNES tracks come from ProjectAudioBank.
  }

  private resolveTrackForMode(mode: MusicMode): SnesMusicTrack | null {
    if (mode === 'none') return null;
    const slot: MusicContextSlot =
      mode === 'cave' ? 'dungeon' :
      mode === 'explore' ? 'explore' :
      mode === 'battle' ? 'battle' :
      mode === 'boss' ? 'boss' :
      mode === 'town' ? 'town' :
      mode === 'victory' ? 'victory' : 'title';
    return this.bank.tracks[slot] ?? this.bank.tracks.explore ?? buildDefaultSnesTrack(slot, 'fantasy');
  }

  public setMusicMode(mode: MusicMode) {
    this.currentMode = mode;
    if (mode === 'none' || !this.musicEnabled) {
      snesAudio.stopTrack();
      return;
    }
    const track = this.resolveTrackForMode(mode);
    if (track) {
      snesAudio.playTrack(track, false);
    }
  }

  public getMusicMode(): MusicMode {
    return this.currentMode;
  }

  private playSlot(slot: SfxEventSlot, pitchJitter = 1) {
    if (!this._sfxEnabled) return;
    const recipe: SnesSfxRecipe | undefined =
      this.bank.sfx[slot] ?? Object.values(this.bank.sfx).find((r) => r.eventSlot === slot);
    if (recipe) {
      snesAudio.playSfxRecipe(recipe, pitchJitter);
    }
  }

  public playFootstep(surface: FootstepSurface = 'gravel', stepIdx = 0) {
    const jitter = stepIdx % 2 === 0 ? 0.96 : 1.05;
    if (surface === 'metal') this.playSlot('footstep_metal', jitter);
    else if (surface === 'cave') this.playSlot('footstep_cave', jitter);
    else this.playSlot('footstep_gravel', jitter);
  }

  public playClick() {
    this.playSlot('ui_click');
  }

  public playStep() {
    this.playSlot('ui_click', 0.9);
  }

  public playScan() {
    this.playSlot('magic_cast', 1.15);
  }

  public playCraft() {
    this.playSlot('ui_confirm', 1.08);
  }

  public playRecharge() {
    this.playSlot('heal', 1.05);
  }

  public playWarning() {
    this.playSlot('ui_cancel', 0.88);
  }

  public playSfxById(sfxId?: string | null, pitchScale = 1): boolean {
    if (!this._sfxEnabled || !sfxId) return false;
    const recipe =
      this.bank.sfx?.[sfxId] ??
      Object.values(this.bank.sfx ?? {}).find((r) => r.id === sfxId);
    if (!recipe) return false;
    this.unlock();
    snesAudio.playSfxRecipe(recipe, pitchScale);
    return true;
  }

  public playLaser(heavy = false) {
    this.playSlot('attack_ranged', heavy ? 0.78 : 1.0);
  }

  public playArrowShot() {
    this.playSlot('attack_melee', 1.38);
  }

  public playMagicCast() {
    this.playSlot('magic_cast', 1.0);
  }

  public playGunshot(heavy = false) {
    this.playSlot('hit_impact', heavy ? 0.85 : 1.32);
  }

  public playRocketLaunch() {
    this.playSlot('attack_ranged', 0.65);
  }

  public playExplosion(large = true) {
    this.playSlot('hit_impact', large ? 0.72 : 0.95);
  }

  public playSlash(electric = true) {
    this.playSlot('attack_melee', electric ? 1.08 : 0.94);
  }

  public playThrow() {
    this.playSlot('attack_ranged', 1.25);
  }

  public playHit(crit = false) {
    this.playSlot('hit_impact', crit ? 1.22 : 1.0);
  }

  public playMiss() {
    this.playSlot('ui_cancel', 1.2);
  }

  public playDefend() {
    this.playSlot('door_open', 1.15);
  }

  public playBlock() {
    this.playSlot('footstep_metal', 0.85);
  }

  public playDodge() {
    this.playSlot('ui_click', 1.3);
  }

  public playEnemyDown() {
    this.playSlot('hit_impact', 0.68);
  }

  public playHeal() {
    this.playSlot('heal');
  }

  public playTurnStart(isEnemy = false) {
    this.playSlot(isEnemy ? 'ui_cancel' : 'ui_confirm', isEnemy ? 0.92 : 1.05);
  }

  public playLootDrop(isWeapon = false) {
    this.playSlot('loot_pickup', isWeapon ? 1.12 : 1.0);
  }

  public playCoinPickup() {
    this.playSlot('loot_pickup', 1.05);
  }

  public playWeaponPickup() {
    this.playSlot('ui_confirm', 1.18);
  }

  public playVictory() {
    this.playSlot('victory_fanfare');
  }

  public playDefeat() {
    this.playSlot('ui_cancel', 0.65);
  }

  public playThunder() {
    this.playSlot('hit_impact', 0.52);
  }

  public playRoverBoard(entering: boolean) {
    this.playSlot(entering ? 'door_open' : 'ui_cancel', entering ? 1.0 : 0.95);
  }

  public playRoverEnginePulse(speedRatio: number) {
    this.updateRoverHum(speedRatio);
  }

  public startRoverHum() {
    if (!this._sfxEnabled || typeof window === 'undefined') return;
    try {
      if (!this.vehicleCtx) {
        const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.vehicleCtx = new Ctor();
      }
      if (this.vehicleOsc) return;
      const ctx = this.vehicleCtx;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 68;
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = 420;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.035, ctx.currentTime + 0.2);
      osc.connect(flt);
      flt.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      this.vehicleOsc = osc;
      this.vehicleFilter = flt;
      this.vehicleGain = gain;
    } catch {
      /* ignore */
    }
  }

  public updateRoverHum(speedRatio: number) {
    if (!this.vehicleCtx || !this.vehicleOsc || !this.vehicleFilter || !this.vehicleGain) return;
    const s = Math.max(0, Math.min(1.4, speedRatio));
    const now = this.vehicleCtx.currentTime;
    this.vehicleOsc.frequency.setTargetAtTime(68 + s * 110, now, 0.08);
    this.vehicleFilter.frequency.setTargetAtTime(380 + s * 750, now, 0.08);
    this.vehicleGain.gain.setTargetAtTime(0.025 + s * 0.028, now, 0.08);
  }

  public stopRoverHum() {
    if (!this.vehicleCtx || !this.vehicleOsc || !this.vehicleGain) return;
    try {
      const now = this.vehicleCtx.currentTime;
      this.vehicleGain.gain.setTargetAtTime(0.0001, now, 0.06);
      const osc = this.vehicleOsc;
      this.vehicleOsc = null;
      this.vehicleFilter = null;
      this.vehicleGain = null;
      osc.stop(now + 0.2);
    } catch {
      /* ignore */
    }
  }
}

export const soundFX = new UniversalSnesAudioBridge();
