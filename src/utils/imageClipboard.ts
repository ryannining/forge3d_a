/**
 * Client-side clipboard & file image helper for AI chat/asset prompts.
 * Resizes large screenshots cleanly so multimodal requests stay fast & reliable.
 */

export interface PastedImageAttachment {
  id: string;
  name: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  /** Pure base64 string (without data: prefix) for API payload */
  data: string;
  /** Safe data URL for inline <img> preview */
  dataUrl: string;
}

const MAX_EDGE = 1024;

function normalizeMime(raw: string): PastedImageAttachment['mimeType'] {
  const low = raw.toLowerCase();
  if (low === 'image/png') return 'image/png';
  if (low === 'image/webp') return 'image/webp';
  if (low === 'image/gif') return 'image/gif';
  return 'image/jpeg';
}

export async function fileToImageAttachment(file: File): Promise<PastedImageAttachment | null> {
  if (!file || !file.type.startsWith('image/')) return null;

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca gambar.'));
    reader.readAsDataURL(file);
  });

  // Load into Image element to optionally downscale oversized screenshots
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Format gambar tidak didukung.'));
    el.src = rawDataUrl;
  });

  const w = img.naturalWidth || img.width || 1;
  const h = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  const targetW = Math.max(1, Math.round(w * scale));
  const targetH = Math.max(1, Math.round(h * scale));

  let finalMime = normalizeMime(file.type);
  let finalDataUrl = rawDataUrl;

  // Re-encode through canvas if resized or larger than 900KB
  if (scale < 1 || rawDataUrl.length > 900_000) {
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, targetW, targetH);
      finalMime = file.type === 'image/png' && rawDataUrl.length < 400_000 ? 'image/png' : 'image/jpeg';
      finalDataUrl = canvas.toDataURL(finalMime, 0.84);
    }
  }

  const comma = finalDataUrl.indexOf(',');
  if (comma < 0) return null;
  const base64 = finalDataUrl.slice(comma + 1);

  return {
    id: `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: file.name || 'pasted-image.jpg',
    mimeType: finalMime,
    data: base64,
    dataUrl: finalDataUrl,
  };
}

/** Extract pasted image attachments from a React ClipboardEvent (Ctrl+V). */
export async function extractImagesFromClipboardEvent(
  e: React.ClipboardEvent,
  maxCount = 3,
): Promise<PastedImageAttachment[]> {
  const items = Array.from(e.clipboardData?.items ?? []);
  const imageFiles: File[] = [];
  for (const item of items) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const f = item.getAsFile();
      if (f) imageFiles.push(f);
    }
  }
  if (imageFiles.length === 0) return [];
  e.preventDefault();
  const results: PastedImageAttachment[] = [];
  for (const f of imageFiles.slice(0, maxCount)) {
    try {
      const att = await fileToImageAttachment(f);
      if (att) results.push(att);
    } catch {
      /* ignore unreadable image */
    }
  }
  return results;
}

/** Extract image attachments from an <input type="file"> FileList. */
export async function extractImagesFromFileList(
  files: FileList | null,
  maxCount = 3,
): Promise<PastedImageAttachment[]> {
  if (!files || files.length === 0) return [];
  const results: PastedImageAttachment[] = [];
  for (const f of Array.from(files).slice(0, maxCount)) {
    try {
      const att = await fileToImageAttachment(f);
      if (att) results.push(att);
    } catch {
      /* ignore unreadable image */
    }
  }
  return results;
}
