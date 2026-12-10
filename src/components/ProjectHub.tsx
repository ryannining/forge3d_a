import React, { useRef, useState } from 'react';
import {
  Box,
  Clock,
  Copy,
  FolderOpen,
  Layers,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ProjectSummary } from '../engine/projectStorage';
import { GENRE_PRESETS } from '../engine/genrePresets';

interface ProjectHubProps {
  projects: ProjectSummary[];
  loading: boolean;
  onCreateBlank: (name: string) => void;
  onCreatePreset: (presetId: string, name: string) => void;
  onOpenProject: (id: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onImportFile: (file: File) => void;
}

function relativeTime(ts: number): string {
  if (!ts) return '—';
  const diff = Date.now() - ts;
  const minute = 60_000;
  if (diff < minute) return 'baru saja';
  if (diff < 60 * minute) return `${Math.round(diff / minute)} menit lalu`;
  if (diff < 24 * 60 * minute) return `${Math.round(diff / (60 * minute))} jam lalu`;
  return new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Halaman awal studio: buat proyek baru atau buka proyek yang tersimpan di server.
 * Satu proyek = satu game = satu paket data terpadu.
 */
export const ProjectHub: React.FC<ProjectHubProps> = ({
  projects,
  loading,
  onCreateBlank,
  onCreatePreset,
  onOpenProject,
  onDuplicateProject,
  onDeleteProject,
  onImportFile,
}) => {
  const [newName, setNewName] = useState('');
  const [templateId, setTemplateId] = useState<'blank' | string>('blank');
  const importRef = useRef<HTMLInputElement | null>(null);

  const handleCreate = () => {
    const name = newName.trim() || 'Game Baru';
    if (templateId === 'blank') {
      onCreateBlank(name);
    } else {
      onCreatePreset(templateId, name);
    }
  };

  return (
    <div className="h-screen w-screen overflow-y-auto bg-[#0b0e14] text-[#e2e8f0] select-none">
      <header className="border-b border-[#1f2937] bg-[#101520] px-5 md:px-8 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 bg-blue-600/20 border border-blue-500/40 flex items-center justify-center shrink-0">
            <Box className="w-5 h-5 text-blue-400" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-base tracking-tight text-white">
              ForgeCraft 3D Studio
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              AI Game Director · satu proyek, satu penyimpanan server terpadu
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) onImportFile(file);
            }}
          />
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="px-3 py-2 text-xs font-display font-medium bg-[#161c29] border border-[#263145] hover:border-blue-400 text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Proyek JSON</span>
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-5 md:px-8 py-8 grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6">
        {/* Buat proyek baru */}
        <section className="bg-[#111723] border border-[#243044] p-5 h-fit lg:sticky lg:top-6">
          <div className="flex items-center gap-2 text-amber-400">
            <Plus className="w-4 h-4" />
            <h2 className="font-display font-bold text-sm uppercase tracking-wider">Proyek Baru</h2>
          </div>
          <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
            Mulai kosong lalu AI Director menyiapkan model 3D, musik, SFX, peta, dan skenario.
            Atau pakai template yang sudah membawa aset.
          </p>

          <label className="block mt-4 text-[11px] font-mono uppercase text-slate-400">Nama Game</label>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate();
            }}
            placeholder="Mis. Kerajaan Aurelia"
            className="mt-1.5 w-full px-3 py-2 bg-[#0b0e14] border border-[#263145] text-sm text-slate-100 focus:outline-none focus:border-amber-400"
          />

          <label className="block mt-4 text-[11px] font-mono uppercase text-slate-400">Titik Awal</label>
          <select
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            className="mt-1.5 w-full px-3 py-2 bg-[#0b0e14] border border-[#263145] text-sm text-slate-100 focus:outline-none focus:border-amber-400"
          >
            <option value="blank">Kosong — AI Director siapkan semua aset</option>
            {GENRE_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                Template: {preset.name} ({preset.assetsV4.length} aset bawaan)
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCreate}
            disabled={loading}
            className="mt-4 w-full py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-display font-bold text-xs flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>Buat & Buka Studio</span>
          </button>

          <div className="mt-4 pt-3 border-t border-[#1f2937] text-[10px] font-mono text-slate-500 leading-relaxed">
            Proyek baru tanpa aset bawaan. Minta AI Director misalnya:
            <span className="block mt-1 text-slate-400">
              "Buat game petualangan bajak laut, 1 kapal, 3 pulau, 4 misi."
            </span>
          </div>
        </section>

        {/* Daftar proyek */}
        <section className="min-w-0">
          <div className="flex items-end justify-between gap-3 border-b border-[#1f2937] pb-3">
            <div>
              <h1 className="font-display font-bold text-xl text-white flex items-center gap-2">
                <FolderOpen className="w-5 h-5 text-blue-400" />
                Proyek Kamu
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                Satu proyek = satu paket data (aset, musik, peta, skenario) tersimpan di server.
              </p>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
              {projects.length} proyek
            </span>
          </div>

          {loading && (
            <div className="mt-6 flex items-center gap-2 text-xs font-mono text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
              Memuat proyek dari server...
            </div>
          )}

          {!loading && projects.length === 0 && (
            <div className="mt-6 border border-dashed border-[#2a3852] p-8 text-center text-xs text-slate-400">
              Belum ada proyek di server. Buat proyek pertamamu di panel kiri.
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {projects.map((p) => (
              <div
                key={p.id}
                className="group bg-[#131822] border border-[#222c3e] hover:border-blue-500/70 transition-colors p-4 flex flex-col gap-3"
              >
                <button
                  type="button"
                  onClick={() => onOpenProject(p.id)}
                  className="text-left min-w-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-blue-400 truncate">
                      {p.genreLabel}
                    </span>
                    <span className="w-2.5 h-2.5 shrink-0" style={{ backgroundColor: '#3b82f6' }} />
                  </div>
                  <h2 className="font-display font-bold text-sm text-slate-100 mt-1 truncate">{p.name}</h2>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono tabular-nums text-slate-500">
                    <span className="flex items-center gap-1">
                      <Layers className="w-3 h-3" />
                      {p.assetCount} aset 3D
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {relativeTime(p.updatedAt)}
                    </span>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 pt-2 border-t border-[#1f2937]">
                  <button
                    type="button"
                    onClick={() => onOpenProject(p.id)}
                    className="flex-1 py-1.5 text-[11px] font-display font-semibold bg-blue-600/15 border border-blue-500/40 hover:bg-blue-600/25 text-blue-200 whitespace-nowrap"
                  >
                    Buka
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateProject(p.id)}
                    className="p-1.5 border border-[#263145] hover:border-amber-400 text-slate-400 hover:text-amber-300 shrink-0"
                    title="Duplikat proyek"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`Hapus proyek "${p.name}"? Tindakan ini tidak bisa dibatalkan.`)) {
                        onDeleteProject(p.id);
                      }
                    }}
                    className="p-1.5 border border-[#263145] hover:border-red-500/70 text-slate-400 hover:text-red-400 shrink-0"
                    title="Hapus proyek"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
};
