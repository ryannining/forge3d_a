import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { Language } from '../types/game';
import { getPlanetEcosystem, PlanetEcosystemId } from '../engine/planetEcosystems';
import { sampleWorldTile } from '../engine/openWorld';
import { colorForHeightAdaptive, colorForRockAdaptive } from '../engine/mapColors';
import { OBJECT_DATABASE } from '../engine/voxelObjectCatalog';

export interface BigMapSnapshot {
  player: { x: number; z: number; yaw: number };
  squad: { name: string; x: number; z: number }[];
  enemies: { x: number; z: number; isMission: boolean }[];
  zones: { title: string; x: number; z: number; radius: number; active: boolean }[];
  services: { label: string; x: number; z: number; color: string }[];
  sol: number;
}

interface BigMapOverlayProps {
  language: Language;
  /** Ecosystem aktif untuk palet terrain (dari worldMap.ecosystem). */
  ecoId: PlanetEcosystemId;
  getData: () => BigMapSnapshot;
  onClose: () => void;
}

const CANVAS_W = 1000;
const CANVAS_H = 720;
const SCALE = 7; // px per tile
const VIEW_TILES_W = CANVAS_W / SCALE; // ±62 tiles horizontal
const VIEW_TILES_H = CANVAS_H / SCALE; // ±51 tiles vertical

const LANDMARKS: { labelId: string; labelEn: string; x: number; z: number }[] = [];

export const BigMapOverlay: React.FC<BigMapOverlayProps> = ({ language, ecoId, getData, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const terrainRef = useRef<HTMLCanvasElement | null>(null);

  // Terrain raster dibangun SEKALI saat overlay dibuka (pemain tidak bergerak
  // selama papan terbuka) — palet sama dengan Mode Bangun 2D.
  useEffect(() => {
    const data = getData();
    const eco = getPlanetEcosystem(ecoId);
    const px = data.player.x;
    const pz = data.player.z;
    const c = document.createElement('canvas');
    c.width = CANVAS_W;
    c.height = CANVAS_H;
    const tctx = c.getContext('2d');
    if (!tctx) return;
    tctx.fillStyle = '#090b0f';
    tctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const minWx = Math.round(px - VIEW_TILES_W / 2);
    const maxWx = Math.round(px + VIEW_TILES_W / 2);
    const minWz = Math.round(pz - VIEW_TILES_H / 2);
    const maxWz = Math.round(pz + VIEW_TILES_H / 2);

    // Scan cepat area tampak → rentang elevasi untuk kontras adaptif.
    let visMinH = Infinity;
    let visMaxH = -Infinity;
    for (let sz = minWz; sz <= maxWz; sz += 6) {
      for (let sx = minWx; sx <= maxWx; sx += 6) {
        const sTile = sampleWorldTile(sx, sz);
        if (sTile.waterInfo) continue;
        if (
          sTile.material === 'colonyFloor' ||
          sTile.material === 'colonyWall' ||
          sTile.material === 'roadConcrete' ||
          sTile.material === 'roadMineTrack' ||
          sTile.material === 'caveStone'
        ) {
          continue;
        }
        if (sTile.height < visMinH) visMinH = sTile.height;
        if (sTile.height > visMaxH) visMaxH = sTile.height;
      }
    }
    if (!isFinite(visMinH) || !isFinite(visMaxH)) {
      visMinH = 0;
      visMaxH = 255;
    }

    for (let wz = minWz; wz <= maxWz; wz++) {
      const sy = (wz - pz) * SCALE + CANVAS_H / 2;
      for (let wx = minWx; wx <= maxWx; wx++) {
        const sx = (wx - px) * SCALE + CANVAS_W / 2;
        const tile = sampleWorldTile(wx, wz);
        if (tile.waterInfo && !tile.waterInfo.isShoreBank) {
          tctx.fillStyle =
            tile.waterInfo.depthSteps > 35 ? eco.map2d.waterDeep : eco.map2d.waterShallow;
        } else if (tile.material === 'colonyFloor') {
          tctx.fillStyle = '#9aa5b6';
        } else if (tile.material === 'colonyWall') {
          tctx.fillStyle = '#dbe4f0';
        } else if (tile.material === 'roadConcrete') {
          tctx.fillStyle = tile.roadInfo?.isEdge ? '#64748b' : '#cbd5e1';
        } else if (tile.material === 'roadMineTrack') {
          tctx.fillStyle = '#7c3aed';
        } else if (tile.material === 'caveStone') {
          tctx.fillStyle = '#312358';
        } else if (tile.material === 'rock') {
          tctx.fillStyle = colorForRockAdaptive(eco, tile.height, visMinH, visMaxH);
        } else {
          tctx.fillStyle = colorForHeightAdaptive(eco, tile.height, visMinH, visMaxH);
        }
        tctx.fillRect(sx, sy, SCALE, SCALE);
        if (tile.propId !== 'none') {
          const propMeta = OBJECT_DATABASE.find((o) => o.id === tile.propId);
          if (propMeta?.category === 'flora') {
            tctx.fillStyle = '#4d7c0f';
          } else if (propMeta?.category === 'item') {
            tctx.fillStyle = '#38bdf8';
          } else {
            tctx.fillStyle = '#78716c';
          }
          tctx.fillRect(sx + SCALE * 0.3, sy + SCALE * 0.3, SCALE * 0.4, SCALE * 0.4);
        }
      }
    }
    terrainRef.current = c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const data = getData();
      // Helper teks dengan outline gelap agar terbaca di atas terrain apa pun
      const text = (
        t: string,
        x: number,
        y: number,
        color: string,
        font = '10px "IBM Plex Mono", monospace',
        align: CanvasTextAlign = 'center'
      ) => {
        ctx.font = font;
        ctx.textAlign = align;
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(5, 8, 12, 0.82)';
        ctx.strokeText(t, x, y);
        ctx.fillStyle = color;
        ctx.fillText(t, x, y);
      };
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      // Terrain raster (cache) — grid tipis di atasnya
      if (terrainRef.current) {
        ctx.drawImage(terrainRef.current, 0, 0);
      } else {
        ctx.fillStyle = '#0B0D10';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 1;
      const px = data.player.x;
      const pz = data.player.z;
      const sx = (wx: number) => (wx - px) * SCALE + CANVAS_W / 2;
      const sz = (wz: number) => (wz - pz) * SCALE + CANVAS_H / 2;
      const onScreen = (wx: number, wz: number, pad = 30) =>
        wx > px - VIEW_TILES_W / 2 - pad &&
        wx < px + VIEW_TILES_W / 2 + pad &&
        wz > pz - VIEW_TILES_H / 2 - pad &&
        wz < pz + VIEW_TILES_H / 2 + pad;

      // Grid setiap 10 tile
      ctx.strokeStyle = '#161B24';
      ctx.lineWidth = 1;
      const startX = Math.floor((px - VIEW_TILES_W / 2) / 10) * 10;
      const startZ = Math.floor((pz - VIEW_TILES_H / 2) / 10) * 10;
      for (let gx = startX; gx <= px + VIEW_TILES_W / 2 + 10; gx += 10) {
        ctx.beginPath();
        ctx.moveTo(sx(gx), 0);
        ctx.lineTo(sx(gx), CANVAS_H);
        ctx.stroke();
      }
      for (let gz = startZ; gz <= pz + VIEW_TILES_H / 2 + 10; gz += 10) {
        ctx.beginPath();
        ctx.moveTo(0, sz(gz));
        ctx.lineTo(CANVAS_W, sz(gz));
        ctx.stroke();
      }

      // Landmark teks
      for (const lm of LANDMARKS) {
        if (!onScreen(lm.x, lm.z)) continue;
        text(language === 'id' ? lm.labelId : lm.labelEn, sx(lm.x), sz(lm.z) - 10, '#e2e8f0');
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(sx(lm.x) - 3, sz(lm.z) - 3, 6, 6);
      }

      // Layanan (papan misi & bank)
      for (const s of data.services) {
        if (!onScreen(s.x, s.z)) continue;
        ctx.fillStyle = s.color;
        ctx.fillRect(sx(s.x) - 4, sz(s.z) - 4, 8, 8);
        ctx.strokeStyle = '#0B0D10';
        ctx.strokeRect(sx(s.x) - 4, sz(s.z) - 4, 8, 8);
        text(s.label, sx(s.x), sz(s.z) - 10, s.color, 'bold 10px "IBM Plex Mono", monospace');
      }

      // Zona misi (active = solid amber, available = garis tipis)
      for (const z of data.zones) {
        if (!onScreen(z.x, z.z)) continue;
        const zx = sx(z.x);
        const zy = sz(z.z);
        ctx.beginPath();
        ctx.setLineDash(z.active ? [] : [4, 4]);
        ctx.strokeStyle = z.active ? '#f59e0b' : '#6b5518';
        ctx.lineWidth = 2;
        ctx.arc(zx, zy, Math.max(10, (z.radius || 6) * SCALE * 0.5), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        // Diamond marker
        ctx.save();
        ctx.translate(zx, zy);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = z.active ? '#f59e0b' : '#8a6d1f';
        ctx.fillRect(-5, -5, 10, 10);
        ctx.restore();
        const dist = Math.round(Math.hypot(z.x - px, z.z - pz));
        text(
          `${z.title} · ${dist}m`,
          zx,
          zy - Math.max(10, (z.radius || 6) * SCALE * 0.5) - 8,
          z.active ? '#fde68a' : '#e0c068',
          'bold 11px "IBM Plex Mono", monospace'
        );
      }

      // Musuh hidup (merah; musuh misi diberi cincin oranye)
      for (const e of data.enemies) {
        if (!onScreen(e.x, e.z)) continue;
        ctx.beginPath();
        ctx.fillStyle = '#ef4444';
        ctx.arc(sx(e.x), sz(e.z), e.isMission ? 5 : 4, 0, Math.PI * 2);
        ctx.fill();
        if (e.isMission) {
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(sx(e.x), sz(e.z), 8, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Regu (cyan dot + inisial)
      ctx.font = '9px "IBM Plex Mono", monospace';
      for (const m of data.squad) {
        if (!onScreen(m.x, m.z)) continue;
        ctx.beginPath();
        ctx.fillStyle = '#38bdf8';
        ctx.arc(sx(m.x), sz(m.z), 4, 0, Math.PI * 2);
        ctx.fill();
        text(m.name.charAt(0), sx(m.x) + 8, sz(m.z) + 3, '#bae6fd');
      }

      // Pemain (segitiga putih, heading yaw; +z = bawah peta)
      const pxs = sx(data.player.x);
      const pzs = sz(data.player.z);
      ctx.save();
      ctx.translate(pxs, pzs);
      ctx.rotate(Math.PI / 2 - data.player.yaw);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(6, 7);
      ctx.lineTo(-6, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(248,250,252,0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(pxs, pzs, 14, 0, Math.PI * 2);
      ctx.stroke();

      // Legenda (di atas strip gelap supaya selalu terbaca)
      ctx.fillStyle = 'rgba(5, 8, 12, 0.72)';
      ctx.fillRect(0, CANVAS_H - 26, CANVAS_W, 26);
      ctx.textAlign = 'left';
      const legend = [
        { c: '#f8fafc', t: language === 'id' ? 'Kamu' : 'You' },
        { c: '#38bdf8', t: language === 'id' ? 'Regu' : 'Squad' },
        { c: '#ef4444', t: language === 'id' ? 'Musuh' : 'Hostiles' },
        { c: '#f59e0b', t: language === 'id' ? 'Zona misi' : 'Mission zone' },
      ];
      let lx = 14;
      for (const l of legend) {
        ctx.fillStyle = l.c;
        ctx.fillRect(lx, CANVAS_H - 18, 8, 8);
        text(l.t, lx + 12, CANVAS_H - 10, '#e2e8f0', '10px "IBM Plex Mono", monospace', 'left');
        lx += 12 + ctx.measureText(l.t).width + 18;
      }
      // Info sol + koordinat
      text(
        `${language === 'id' ? 'Sol' : 'Sol'} ${data.sol} · [${Math.round(px)}, ${Math.round(pz)}] · ${language === 'id' ? 'Peta [M] tutup' : '[M] close map'}`,
        CANVAS_W - 14,
        CANVAS_H - 10,
        '#cbd5e1',
        '10px "IBM Plex Mono", monospace',
        'right'
      );
    };

    draw();
    const id = window.setInterval(draw, 400);
    return () => window.clearInterval(id);
  }, [getData, language]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="max-w-[94vw] max-h-[86vh] border border-[#2D3643] bg-[#0B0D10]"
        />
        <button
          type="button"
          onClick={onClose}
          className="absolute top-2 right-2 px-2.5 py-1.5 bg-[#14181F]/90 border border-[#2D3643] hover:border-amber-400 text-xs font-mono-tabular text-slate-300 flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" />
          <span>{language === 'id' ? 'Tutup [M]' : 'Close [M]'}</span>
        </button>
      </div>
    </div>
  );
};
