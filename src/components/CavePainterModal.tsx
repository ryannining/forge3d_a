import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Eraser,
  Layers,
  MapPin,
  Mountain,
  Paintbrush,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  CAVE_GRID_SIZE,
  CavePortalLocal,
  CustomCavePlacement,
  compileCustomCave,
  computePortalInwardDir,
  createBlankCaveCells,
  createSamplePillarCavePreset,
  createSteppedTunnelPreset,
  getCaveRimHeight,
  grayToFloorOffset,
  WORLD_SURFACE_BASE_H,
} from '../engine/caveBlueprint';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';

export interface CavePainterDraft {
  editingId: string | null; // null = new cave awaiting 3D world placement
  name: string;
  gridSize: number;
  cells: number[];
  portals: CavePortalLocal[];
  decorDensity: number;
}

interface CavePainterModalProps {
  language: Language;
  initialCave?: CustomCavePlacement | null;
  defaultName: string;
  onConfirm: (draft: CavePainterDraft) => void;
  onClose: () => void;
}

type PainterTool = 'dig' | 'pillar' | 'portal';

const CANVAS_PX = 384;

const DEPTH_PRESETS = [
  { gray: 0, labelId: '0 (-6)', labelEn: '0 (-6)', descId: 'Sangat Dalam', descEn: 'Abyssal' },
  { gray: 48, labelId: '48 (-4)', labelEn: '48 (-4)', descId: 'Dalam', descEn: 'Deep' },
  { gray: 85, labelId: '85 (-2)', labelEn: '85 (-2)', descId: 'Sedang', descEn: 'Mid' },
  { gray: 128, labelId: '128 (0)', labelEn: '128 (0)', descId: 'Sejajar Luar', descEn: 'Ground Level' },
  { gray: 176, labelId: '176 (+1)', labelEn: '176 (+1)', descId: 'Undakan Naik', descEn: 'Raised Shelf' },
];

export const CavePainterModal: React.FC<CavePainterModalProps> = ({
  language,
  initialCave,
  defaultName,
  onConfirm,
  onClose,
}) => {
  const gridSize = initialCave?.gridSize ?? CAVE_GRID_SIZE;
  const [name, setName] = useState<string>(initialCave?.name ?? defaultName);
  const [cells, setCells] = useState<number[]>(() => {
    if (initialCave) return [...initialCave.cells];
    return createSamplePillarCavePreset(gridSize).cells;
  });
  const [portals, setPortals] = useState<CavePortalLocal[]>(() => {
    if (initialCave) return initialCave.portals.map((p) => ({ ...p }));
    return createSamplePillarCavePreset(gridSize).portals;
  });
  const [decorDensity, setDecorDensity] = useState<number>(initialCave?.decorDensity ?? 0.6);

  const [tool, setTool] = useState<PainterTool>('dig');
  const [brushGray, setBrushGray] = useState<number>(56); // Default sunken underground (-3/-4 steps)
  const [brushRadius, setBrushRadius] = useState<number>(2.5);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [hoverCell, setHoverCell] = useState<{ lx: number; lz: number } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef<boolean>(false);
  const lastCellRef = useRef<{ lx: number; lz: number } | null>(null);

  // Live compile preview to detect interior pillars ("tiang"), depth & rim rise
  const compiled = useMemo(() => {
    const temp: CustomCavePlacement = {
      id: initialCave?.id ?? 'preview',
      name,
      originX: 0,
      originZ: 0,
      gridSize,
      cells,
      portals,
      decorDensity,
    };
    return compileCustomCave(temp);
  }, [initialCave?.id, name, gridSize, cells, portals, decorDensity]);

  const paintBrushAt = useCallback(
    (lx: number, lz: number, value: number, rad: number) => {
      setCells((prev) => {
        const next = [...prev];
        const rCeil = Math.ceil(rad);
        const rSq = rad * rad;
        let changed = false;
        for (let dz = -rCeil; dz <= rCeil; dz++) {
          for (let dx = -rCeil; dx <= rCeil; dx++) {
            if (dx * dx + dz * dz > rSq) continue;
            const nx = lx + dx;
            const nz = lz + dz;
            // Leave 1-tile outer margin white (255) so cave walls close cleanly around exterior
            if (nx < 1 || nz < 1 || nx >= gridSize - 1 || nz >= gridSize - 1) continue;
            const idx = nz * gridSize + nx;
            if (next[idx] !== value) {
              next[idx] = value;
              changed = true;
            }
          }
        }
        return changed ? next : prev;
      });
    },
    [gridSize]
  );

  const paintLineBetween = useCallback(
    (a: { lx: number; lz: number }, b: { lx: number; lz: number }, value: number, rad: number) => {
      const steps = Math.max(1, Math.ceil(Math.hypot(b.lx - a.lx, b.lz - a.lz) * 2));
      setCells((prev) => {
        const next = [...prev];
        const rCeil = Math.ceil(rad);
        const rSq = rad * rad;
        let changed = false;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const cx = Math.round(a.lx + (b.lx - a.lx) * t);
          const cz = Math.round(a.lz + (b.lz - a.lz) * t);
          for (let dz = -rCeil; dz <= rCeil; dz++) {
            for (let dx = -rCeil; dx <= rCeil; dx++) {
              if (dx * dx + dz * dz > rSq) continue;
              const nx = cx + dx;
              const nz = cz + dz;
              if (nx < 1 || nz < 1 || nx >= gridSize - 1 || nz >= gridSize - 1) continue;
              const idx = nz * gridSize + nx;
              if (next[idx] !== value) {
                next[idx] = value;
                changed = true;
              }
            }
          }
        }
        return changed ? next : prev;
      });
    },
    [gridSize]
  );

  const getCellFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cvs = canvasRef.current;
    if (!cvs) return null;
    const rect = cvs.getBoundingClientRect();
    const lx = Math.floor(((e.clientX - rect.left) / rect.width) * gridSize);
    const lz = Math.floor(((e.clientY - rect.top) / rect.height) * gridSize);
    if (lx < 0 || lz < 0 || lx >= gridSize || lz >= gridSize) return null;
    return { lx, lz };
  };

  const handleTogglePortalAt = (lx: number, lz: number, forceRemove = false) => {
    const existingIdx = portals.findIndex((p) => Math.hypot(p.lx - lx, p.lz - lz) <= 1.8);
    if (existingIdx >= 0) {
      soundFX.playClick();
      setPortals((prev) => prev.filter((_, i) => i !== existingIdx));
      return;
    }
    if (forceRemove) return;
    soundFX.playCraft();
    const dir = computePortalInwardDir(cells, gridSize, lx, lz);
    setPortals((prev) => [
      ...prev,
      {
        id: `portal_${Date.now().toString(36)}_${prev.length + 1}`,
        lx,
        lz,
        dirX: dir.dirX,
        dirZ: dir.dirZ,
      },
    ]);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cell = getCellFromPointer(e);
    if (!cell) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (tool === 'portal') {
      handleTogglePortalAt(cell.lx, cell.lz, e.button === 2);
      return;
    }

    isDrawingRef.current = true;
    lastCellRef.current = cell;
    const val = e.button === 2 || tool === 'pillar' ? 255 : brushGray;
    paintBrushAt(cell.lx, cell.lz, val, brushRadius);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cell = getCellFromPointer(e);
    setHoverCell(cell);
    if (!isDrawingRef.current || !cell || tool === 'portal') return;
    const val = (e.buttons & 2) !== 0 || tool === 'pillar' ? 255 : brushGray;
    if (lastCellRef.current) {
      paintLineBetween(lastCellRef.current, cell, val, brushRadius);
    } else {
      paintBrushAt(cell.lx, cell.lz, val, brushRadius);
    }
    lastCellRef.current = cell;
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastCellRef.current = null;
  };

  // Draw crisp 0..255 Grayscale Heightmap + Pillar Highlight + Yellow Enter/Exit Portals
  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    const cellPx = CANVAS_PX / gridSize;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CANVAS_PX, CANVAS_PX);

    for (let z = 0; z < gridSize; z++) {
      for (let x = 0; x < gridSize; x++) {
        const idx = z * gridSize + x;
        const v = cells[idx] ?? 255;
        const kind = compiled.cellKind[idx];

        if (kind === 2) {
          // Detected interior white pillar ("Tiang") — crisp pure white with subtle cyan architectural frame
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x * cellPx, z * cellPx, cellPx, cellPx);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x * cellPx + 0.5, z * cellPx + 0.5, cellPx - 1, cellPx - 1);
        } else {
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x * cellPx, z * cellPx, cellPx + 0.4, cellPx + 0.4);
        }
      }
    }

    // Optional subtle grid overlay
    if (showGrid) {
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.18)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= gridSize; i++) {
        const pos = Math.round(i * cellPx) + 0.5;
        ctx.beginPath();
        ctx.moveTo(pos, 0);
        ctx.lineTo(pos, CANVAS_PX);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, pos);
        ctx.lineTo(CANVAS_PX, pos);
        ctx.stroke();
      }
    }

    // Yellow Enter/Exit Portal Dots + Inward Direction Arrows
    portals.forEach((p, idx) => {
      const dir = computePortalInwardDir(cells, gridSize, p.lx, p.lz);
      const px = (p.lx + 0.5) * cellPx;
      const py = (p.lz + 0.5) * cellPx;

      // Inward arrow line
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + dir.dirX * cellPx * 1.9, py + dir.dirZ * cellPx * 1.9);
      ctx.stroke();

      // Bright yellow portal circle (matching sketch!)
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(7, cellPx * 0.72), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), px, py + 0.5);
    });

    // Live Brush Ring Cursor
    if (hoverCell) {
      const hx = (hoverCell.lx + 0.5) * cellPx;
      const hy = (hoverCell.lz + 0.5) * cellPx;
      ctx.strokeStyle =
        tool === 'portal' ? '#facc15' : tool === 'pillar' ? '#38bdf8' : '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(
        hx,
        hy,
        tool === 'portal' ? cellPx * 0.85 : Math.max(cellPx * 0.6, brushRadius * cellPx),
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }
  }, [cells, compiled, portals, showGrid, hoverCell, tool, brushRadius, gridSize]);

  const handleConfirm = () => {
    if (compiled.paintedCount < 4) return;
    // Recompute fresh inward directions for all portals against final painted shape
    let finalPortals = portals.map((p) => {
      const dir = computePortalInwardDir(cells, gridSize, p.lx, p.lz);
      return { ...p, dirX: dir.dirX, dirZ: dir.dirZ };
    });

    // If user didn't place any yellow portal, auto-pick a clean edge tile on the left side
    if (finalPortals.length === 0) {
      let bestX = 4;
      let bestZ = Math.floor(gridSize / 2);
      let found = false;
      for (let x = 1; x < gridSize - 1 && !found; x++) {
        for (let z = 1; z < gridSize - 1 && !found; z++) {
          if (cells[z * gridSize + x] < 255) {
            bestX = x;
            bestZ = z;
            found = true;
          }
        }
      }
      const dir = computePortalInwardDir(cells, gridSize, bestX, bestZ);
      finalPortals = [{ id: 'portal_auto_1', lx: bestX, lz: bestZ, dirX: dir.dirX, dirZ: dir.dirZ }];
    }

    soundFX.playCraft();
    onConfirm({
      editingId: initialCave?.id ?? null,
      name: name.trim() || defaultName,
      gridSize,
      cells,
      portals: finalPortals,
      decorDensity,
    });
  };

  const brushOffset = grayToFloorOffset(brushGray);
  const deepestOffset = grayToFloorOffset(compiled.minGray);
  const rimH = getCaveRimHeight(compiled.minGray);
  const hoverGray = hoverCell ? cells[hoverCell.lz * gridSize + hoverCell.lx] : null;

  return (
    <div className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-3 md:p-6 pointer-events-auto">
      <div className="w-full max-w-[940px] max-h-[94vh] bg-[#0B0D10] border border-amber-500/60 flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="px-4 py-3 bg-[#14181F] border-b border-[#2D3643] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Mountain className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h2 className="font-display font-bold text-sm md:text-base text-amber-300 leading-tight">
                {language === 'id'
                  ? 'Painter Gua Grayscale (0–255)'
                  : 'Grayscale Cave Painter (0–255)'}
              </h2>
              <p className="text-[11px] font-mono-tabular text-slate-400">
                {language === 'id'
                  ? 'Putih 255 = Dinding / Tiang · 128 = Sejajar Luar · <128 = Turun Lebih Dalam · Kuning = Enter/Exit'
                  : 'White 255 = Solid Wall / Pillar · 128 = Ground Level · <128 = Deeper Underground · Yellow = Enter/Exit'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onClose();
            }}
            className="p-1.5 text-slate-400 hover:text-white border border-[#2D3643] hover:border-amber-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Content Grid */}
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-[410px_1fr] gap-5">
          {/* Left: Grayscale Painting Canvas */}
          <div className="flex flex-col items-center gap-2.5">
            <div className="relative border-2 border-[#334155] bg-white p-1">
              <canvas
                ref={canvasRef}
                width={CANVAS_PX}
                height={CANVAS_PX}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={() => {
                  handlePointerUp();
                  setHoverCell(null);
                }}
                onContextMenu={(e) => e.preventDefault()}
                className="block w-[min(384px,82vw)] h-[min(384px,82vw)] cursor-crosshair touch-none"
              />
            </div>

            {/* Canvas Legend & Hover Telemetry */}
            <div className="w-full max-w-[396px] flex items-center justify-between text-[11px] font-mono-tabular text-slate-300 bg-[#14181F] border border-[#2D3643] px-3 py-1.5">
              <span>
                {hoverCell
                  ? `[${hoverCell.lx}, ${hoverCell.lz}] · Gray: ${hoverGray} (${
                      hoverGray === 255
                        ? language === 'id'
                          ? 'Dinding/Tiang'
                          : 'Wall/Pillar'
                        : `${grayToFloorOffset(hoverGray ?? 128) >= 0 ? '+' : ''}${grayToFloorOffset(
                            hoverGray ?? 128
                          )} step`
                    })`
                  : language === 'id'
                  ? 'Drag kiri = Paint · Klik kanan = Putih (255)'
                  : 'Left-drag = Paint · Right-click = White (255)'}
              </span>
              <label className="flex items-center gap-1.5 cursor-pointer text-slate-400">
                <input
                  type="checkbox"
                  checked={showGrid}
                  onChange={(e) => setShowGrid(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>Grid</span>
              </label>
            </div>

            {/* Quick Presets */}
            <div className="w-full max-w-[396px] grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  const p = createSamplePillarCavePreset(gridSize);
                  setCells(p.cells);
                  setPortals(p.portals);
                }}
                className="px-2 py-1.5 text-[11px] font-mono-tabular bg-[#14181F] border border-[#2D3643] hover:border-amber-400 text-slate-200"
              >
                {language === 'id' ? 'Gua + Tiang' : 'Pillar Cavern'}
              </button>
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  const p = createSteppedTunnelPreset(gridSize);
                  setCells(p.cells);
                  setPortals(p.portals);
                }}
                className="px-2 py-1.5 text-[11px] font-mono-tabular bg-[#14181F] border border-[#2D3643] hover:border-amber-400 text-slate-200"
              >
                {language === 'id' ? 'Terowongan' : 'Stepped Shaft'}
              </button>
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  setCells(createBlankCaveCells(gridSize));
                  setPortals([]);
                }}
                className="px-2 py-1.5 text-[11px] font-mono-tabular bg-red-950/30 border border-red-500/40 hover:border-red-400 text-red-300 flex items-center justify-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>{language === 'id' ? 'Bersihkan' : 'Clear'}</span>
              </button>
            </div>
          </div>

          {/* Right: Brush Parameters, Grayscale 0-255 Depth Control & Live Stats */}
          <div className="space-y-4 text-xs">
            {/* Cave Name */}
            <div className="space-y-1">
              <label className="block font-mono-tabular text-[11px] text-slate-400 uppercase">
                {language === 'id' ? 'Nama Gua' : 'Cave Name'}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 bg-[#14181F] border border-[#2D3643] focus:border-amber-400 focus:outline-none text-slate-100 font-display font-semibold"
              />
            </div>

            {/* Active Tool Selector */}
            <div className="space-y-1.5">
              <div className="font-mono-tabular text-[11px] text-slate-400 uppercase">
                {language === 'id' ? 'Alat Painter' : 'Painter Tool'}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    setTool('dig');
                  }}
                  className={`p-2.5 border text-left transition-colors ${
                    tool === 'dig'
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-[#14181F] border-[#2D3643] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Paintbrush className="w-4 h-4 mb-1" />
                  <div className="font-display font-bold text-[11px]">
                    {language === 'id' ? 'Gali Gua' : 'Dig Cave'}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono-tabular">0–254 Gray</div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    setTool('pillar');
                  }}
                  className={`p-2.5 border text-left transition-colors ${
                    tool === 'pillar'
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-[#14181F] border-[#2D3643] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Eraser className="w-4 h-4 mb-1" />
                  <div className="font-display font-bold text-[11px]">
                    {language === 'id' ? 'Tiang / Hapus' : 'Pillar / Erase'}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono-tabular">255 Putih</div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    setTool('portal');
                  }}
                  className={`p-2.5 border text-left transition-colors ${
                    tool === 'portal'
                      ? 'bg-yellow-500/20 border-yellow-400 text-yellow-200'
                      : 'bg-[#14181F] border-[#2D3643] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <MapPin className="w-4 h-4 mb-1 text-yellow-300" />
                  <div className="font-display font-bold text-[11px]">
                    {language === 'id' ? 'Enter / Exit' : 'Enter / Exit'}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono-tabular">
                    {portals.length} {language === 'id' ? 'titik' : 'pts'}
                  </div>
                </button>
              </div>
            </div>

            {/* Grayscale Depth Slider (0-254) */}
            <div className="p-3 bg-[#14181F] border border-[#2D3643] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono-tabular text-[11px] text-amber-300 font-bold flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  {language === 'id' ? 'Kedalaman Grayscale (0–254)' : 'Grayscale Depth (0–254)'}
                </span>
                <div className="flex items-center gap-2 font-mono-tabular text-xs">
                  <span
                    className="inline-block w-4 h-4 border border-slate-500"
                    style={{ backgroundColor: `rgb(${brushGray},${brushGray},${brushGray})` }}
                  />
                  <span className="text-white font-bold">{brushGray}</span>
                  <span className={brushOffset < 0 ? 'text-sky-300' : 'text-amber-300'}>
                    ({brushOffset >= 0 ? `+${brushOffset}` : brushOffset} step)
                  </span>
                </div>
              </div>

              <input
                type="range"
                min={0}
                max={240}
                step={4}
                value={brushGray}
                onChange={(e) => {
                  setTool('dig');
                  setBrushGray(parseInt(e.target.value, 10));
                }}
                className="w-full accent-amber-400 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono-tabular text-slate-400">
                <span>0 (Turun -6)</span>
                <span className="text-amber-300 font-bold">128 (Sejajar Luar)</span>
                <span>240 (+3)</span>
              </div>

              <div className="grid grid-cols-5 gap-1 pt-1">
                {DEPTH_PRESETS.map((dp) => (
                  <button
                    key={dp.gray}
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setTool('dig');
                      setBrushGray(dp.gray);
                    }}
                    className={`px-1.5 py-1.5 border text-center transition-colors ${
                      tool === 'dig' && Math.abs(brushGray - dp.gray) <= 6
                        ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                        : 'bg-[#0B0D10] text-slate-300 border-[#2D3643] hover:border-amber-400'
                    }`}
                  >
                    <div className="font-mono-tabular text-[10px] leading-tight">{dp.gray}</div>
                    <div className="text-[9px] opacity-80 truncate">
                      {language === 'id' ? dp.descId : dp.descEn}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Brush Size & Cave Decor Density */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-2.5 bg-[#14181F] border border-[#2D3643] space-y-1.5">
                <div className="flex justify-between text-[11px] font-mono-tabular">
                  <span className="text-slate-400">
                    {language === 'id' ? 'Ukuran Kuas' : 'Brush Radius'}
                  </span>
                  <span className="text-amber-300">{brushRadius.toFixed(1)}t</span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={5.5}
                  step={0.5}
                  value={brushRadius}
                  onChange={(e) => setBrushRadius(parseFloat(e.target.value))}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div className="p-2.5 bg-[#14181F] border border-[#2D3643] space-y-1.5">
                <div className="flex justify-between text-[11px] font-mono-tabular">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-sky-400" />
                    {language === 'id' ? 'Kristal/Jamur' : 'Crystal Decor'}
                  </span>
                  <span className="text-sky-300">{Math.round(decorDensity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={decorDensity}
                  onChange={(e) => setDecorDensity(parseFloat(e.target.value))}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </div>
            </div>

            {/* Live Terrain Elevation Summary */}
            <div className="p-3 bg-[#0F131A] border border-sky-500/30 grid grid-cols-2 gap-2.5 font-mono-tabular text-[11px]">
              <div>
                <div className="text-slate-400 text-[10px]">
                  {language === 'id' ? 'Luas Lantai Gua' : 'Carved Floor'}
                </div>
                <div className="text-slate-100 font-bold">{compiled.paintedCount} tiles</div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px]">
                  {language === 'id' ? 'Tiang Terdeteksi (255)' : 'Interior Pillars'}
                </div>
                <div className="text-sky-300 font-bold">{compiled.pillarCount} tiles</div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px]">
                  {language === 'id' ? 'Lantai Terdalam vs Luar' : 'Deepest vs Outside'}
                </div>
                <div className="text-amber-300 font-bold">
                  {WORLD_SURFACE_BASE_H + deepestOffset} vs {rimH} (
                  {WORLD_SURFACE_BASE_H + deepestOffset - rimH} step)
                </div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px]">
                  {language === 'id' ? 'Pintu Enter / Exit' : 'Enter / Exit Portals'}
                </div>
                <div className="text-yellow-300 font-bold">
                  {portals.length}{' '}
                  {portals.length === 0
                    ? language === 'id'
                      ? '(auto 1)'
                      : '(auto 1)'
                    : language === 'id'
                    ? 'aktif'
                    : 'active'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 bg-[#14181F] border-t border-[#2D3643] flex items-center justify-between gap-3">
          <div className="text-[11px] font-mono-tabular text-slate-400">
            {initialCave
              ? language === 'id'
                ? 'Perubahan akan langsung diterapkan pada gua ini di dunia 3D.'
                : 'Changes will immediately update this cave in the 3D world.'
              : language === 'id'
              ? 'Setelah klik tombol, arahkan & klik tanah Mars di layar 3D untuk meletakkan gua.'
              : 'After confirming, click any Mars terrain tile in 3D to place this cave.'}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-mono-tabular bg-[#0B0D10] border border-[#2D3643] text-slate-300 hover:border-slate-400"
            >
              {language === 'id' ? 'Batal' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={compiled.paintedCount < 4}
              onClick={handleConfirm}
              className="px-4 py-2 text-xs font-display font-bold bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 border border-amber-300 flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>
                {initialCave
                  ? language === 'id'
                    ? 'Simpan Perubahan Gua'
                    : 'Save Cave Changes'
                  : language === 'id'
                  ? 'Letakkan di Dunia 3D'
                  : 'Place in 3D World'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
