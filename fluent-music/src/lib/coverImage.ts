import { readFileBase64 } from './tauri';

/** A cover ready to be embedded: base64 of a JPEG or PNG */
export interface PickedCover { b64: string; mime: string }

const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

const toB64 = (blob: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });

/**
 * JPEG and PNG are embedded exactly as they are (nothing is re-encoded). Anything else the web view can decode (WebP, ...)
 * is converted here to a high quality JPEG, so there is no need to convert the picture by hand first.
 */
export async function coverFromBlob(blob: Blob): Promise<PickedCover> {
  let out = blob;
  if (blob.type !== 'image/jpeg' && blob.type !== 'image/png') {
    const bmp = await createImageBitmap(blob);
    const cv = document.createElement('canvas');
    cv.width = bmp.width;
    cv.height = bmp.height;
    const g = cv.getContext('2d');
    if (!g) throw new Error('canvas');
    g.fillStyle = '#fff'; // JPEG has no transparency
    g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(bmp, 0, 0);
    bmp.close();
    out = await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.95));
  }
  return { b64: await toB64(out), mime: out.type };
}

export async function coverFromFile(path: string): Promise<PickedCover> {
  const bin = atob(await readFileBase64(path));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return coverFromBlob(new Blob([bytes], { type: MIME[ext] ?? '' }));
}

/** Image from the clipboard through the Clipboard API (the web view may refuse: Ctrl+V in the dialog always works) */
export async function coverFromClipboardApi(): Promise<PickedCover | null> {
  const items = await navigator.clipboard.read();
  for (const it of items) {
    const type = it.types.find((x) => x.startsWith('image/'));
    if (type) return coverFromBlob(await it.getType(type));
  }
  return null;
}

/** The last cover copied inside the app, so it can be pasted into another song even when the system clipboard refuses images */
let copied: PickedCover | null = null;
export const copiedCover = () => copied;

/** Puts a cover on the app's own clipboard and (when the web view allows it) on the system clipboard as a PNG */
export async function copyCoverImage(c: PickedCover): Promise<void> {
  copied = c;
  try {
    const bin = atob(c.b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const bmp = await createImageBitmap(new Blob([bytes], { type: c.mime }));
    const cv = document.createElement('canvas');
    cv.width = bmp.width;
    cv.height = bmp.height;
    cv.getContext('2d')?.drawImage(bmp, 0, 0);
    bmp.close();
    const png = await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
  } catch { /* the app's own clipboard still has it */ }
}
