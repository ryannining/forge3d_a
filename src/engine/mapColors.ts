// ============================================================================
// Warna elevasi bersama untuk SEMUA peta 2D (editor, overlay game, minimap).
// Konvensi: makin RENDAH → makin GELAP; makin TINGGI → makin TERANG.
// ============================================================================
import { getPlanetEcosystem } from './planetEcosystems';

export function hexToRgb(hex: string): [number, number, number] {
  const s = hex.trim();
  const m = /^#?([a-f0-9]{6})$/i.exec(s);
  if (m) {
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  // Dukung juga "rgb(r, g, b)" (dihasilkan lerpHex/rampColor).
  const rm = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*[\d.]+)?\s*\)$/i.exec(s);
  if (rm) {
    return [
      Math.min(255, Number(rm[1])),
      Math.min(255, Number(rm[2])),
      Math.min(255, Number(rm[3])),
    ];
  }
  return [120, 120, 120];
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function lerpHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const k = Math.min(1, Math.max(0, t));
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const bl = Math.round(b1 + (b2 - b1) * k);
  return `rgb(${r}, ${g}, ${bl})`;
}

function sortedGroundStops(eco: ReturnType<typeof getPlanetEcosystem>): string[] {
  return [eco.map2d.groundHigh, eco.map2d.groundMid, eco.map2d.groundLow]
    .slice()
    .sort((a, b) => luminance(a) - luminance(b));
}

function rampColor(eco: ReturnType<typeof getPlanetEcosystem>, t: number): string {
  const stops = sortedGroundStops(eco);
  const u = Math.pow(Math.min(1, Math.max(0, t)), 0.7) * (stops.length - 1);
  const i = Math.floor(u);
  const f = u - i;
  return lerpHex(stops[i], stops[Math.min(i + 1, stops.length - 1)], f);
}

/** Warna tanah halus (0..255): gelap = rendah, terang = tinggi. */
export function colorForHeight(eco: ReturnType<typeof getPlanetEcosystem>, height: number): string {
  return rampColor(eco, height / 255);
}

/**
 * Warna tanah dengan PEREGANGAN ADAPTIF: rentang [minH,maxH] di peta (atau
 * area tampak) direntangkan ke 0..255 supaya kontras selalu terlihat walau
 * relief peta datar/kecil.
 */
export function colorForHeightAdaptive(
  eco: ReturnType<typeof getPlanetEcosystem>,
  height: number,
  minH: number,
  maxH: number,
): string {
  const span = Math.max(1, maxH - minH);
  return rampColor(eco, (height - minH) / span);
}

/** Warna batu yang TETAP mengikuti arah elevasi (gelap=rendah → terang=tinggi). */
export function colorForRock(eco: ReturnType<typeof getPlanetEcosystem>, height: number): string {
  // Tekstur batu sangat kecil — warna dominan gradasi elevasi agar peta
  // konsisten dengan legenda (tidak tampak abu-abu/berbeda di ketinggian).
  return lerpHex(colorForHeight(eco, height), eco.map2d.rock, 0.15);
}

export function colorForRockAdaptive(
  eco: ReturnType<typeof getPlanetEcosystem>,
  height: number,
  minH: number,
  maxH: number,
): string {
  return lerpHex(colorForHeightAdaptive(eco, height, minH, maxH), eco.map2d.rock, 0.15);
}

/** Ujung gelap & terang palet tanah (untuk legenda). */
export function terrainGradientEnds(
  eco: ReturnType<typeof getPlanetEcosystem>,
): [string, string] {
  const stops = sortedGroundStops(eco);
  return [stops[0], stops[stops.length - 1]];
}

/** Normalisasi ketinggian ke [0,1]. */
export function heightNorm(height: number): number {
  return Math.min(1, Math.max(0, height / 255));
}

/** Overlay elevasi: alpha gelap (rendah) & terang (tinggi). */
export function elevationOverlayAlphas(height: number): { dark: number; light: number } {
  const n = heightNorm(height);
  return { dark: 0.24 * (1 - n), light: 0.18 * n };
}
