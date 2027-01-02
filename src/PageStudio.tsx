import { useEffect, useRef, useState, type MouseEvent } from 'react';
import * as pdfjs from 'pdfjs-dist';
import { supabase } from './supabase';
import type { StudioSourceFile } from './PrintStudio';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

const W = 1240, H = 1754; // A4 at 150 dpi
type Slot = { id: string; src: string | null; name: string; x: number; y: number; scale: number };
type Box = { x0: number; y0: number; x1: number; y1: number };
const uid = () => crypto.randomUUID();
const blank = (): Slot => ({ id: uid(), src: null, name: '', x: 0, y: 0, scale: 1 });
const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

async function fileToImages(blob: Blob, name: string): Promise<string[]> {
  if (!/\.pdf$/i.test(name) && blob.type !== 'application/pdf') {
    return [await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(blob); })];
  }
  const doc = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
  const out: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: W / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width; canvas.height = viewport.height;
    await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
    out.push(canvas.toDataURL('image/jpeg', 0.92));
  }
  return out;
}

// The same image is used for preview, print and PDF, so they always match.
async function compose(s: Slot, num: number, gray: boolean) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  if (s.src) {
    const img = await load(s.src);
    const k = Math.min((W - 80) / img.width, (H - 140) / img.height) * s.scale;
    g.filter = gray ? 'grayscale(1)' : 'none';
    g.drawImage(img, (W - img.width * k) / 2 + s.x * W, (H - img.height * k) / 2 + s.y * H, img.width * k, img.height * k);
    g.filter = 'none';
    g.fillStyle = '#fff'; g.fillRect(W / 2 - 30, 14, 60, 32);
    g.fillStyle = '#333'; g.font = '22px sans-serif'; g.textAlign = 'center'; g.fillText(String(num), W / 2, 38);
  }
  return c.toDataURL('image/jpeg', 0.9);
}

export default function PageStudio({ files, onClose }: { files: StudioSourceFile[]; onClose: () => void }) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [sel, setSel] = useState<string[]>([]);
  const [two, setTwo] = useState(true);
  const [msg, setMsg] = useState('Loading files…');
  const [box, setBox] = useState<Box | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const [crop, setCrop] = useState<Box | null>(null);
  const [dlg, setDlg] = useState(false);
  const [printers, setPrinters] = useState<{ name: string; displayName: string; isDefault: boolean }[]>([]);
  const [opts, setOpts] = useState({ deviceName: '', copies: 1, color: true, duplexMode: 'simplex' });
  const last = useRef<string | null>(null);
  const cards = useRef(new Map<string, HTMLDivElement>());
  const key = files.map((f) => f.id).join();

  useEffect(() => {
    let off = false;
    (async () => {
      const all: Slot[] = [], failed: string[] = [];
      for (const f of files) {
        try {
          const { data, error } = await supabase.storage.from('print-files').download((f.filePath || '').replace(/^print-files\//, ''));
          if (error || !data) throw error;
          for (const src of await fileToImages(data, f.filePath || f.name)) all.push({ ...blank(), src, name: f.name });
        } catch { failed.push(f.name); }
      }
      if (!off) { setSlots(all); setMsg(failed.length ? `Could not open: ${failed.join(', ')}` : ''); }
    })();
    return () => { off = true; };
  }, [key]);

  useEffect(() => {
    let off = false;
    (async () => {
      const out: Record<string, string> = {};
      let n = 0;
      for (const s of slots) out[s.id] = await compose(s, s.src ? ++n : 0, !opts.color);
      if (!off) setPreviews(out);
    })();
    return () => { off = true; };
  }, [slots, opts.color]);

  const remove = () => { setSlots((a) => a.filter((s) => !sel.includes(s.id))); setSel([]); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Delete' && !dlg && !edit) remove();
      if ((e.ctrlKey || e.metaKey) && e.key === 'a') { e.preventDefault(); setSel(slots.map((s) => s.id)); }
      if (e.key === 'Escape') { setSel([]); setDlg(false); setEdit(null); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });

  const click = (e: MouseEvent, id: string) => {
    if (e.shiftKey && last.current) {
      const ids = slots.map((s) => s.id), [a, b] = [ids.indexOf(last.current), ids.indexOf(id)].sort((p, q) => p - q);
      setSel(ids.slice(a, b + 1));
    } else if (e.ctrlKey || e.metaKey) setSel((v) => v.includes(id) ? v.filter((x) => x !== id) : [...v, id]);
    else setSel([id]);
    last.current = id;
  };

  const marquee = (e: MouseEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.ps-card')) return;
    const x0 = e.clientX, y0 = e.clientY, base = e.ctrlKey ? sel : [];
    const move = (m: globalThis.MouseEvent) => {
      const b = { x0: Math.min(x0, m.clientX), y0: Math.min(y0, m.clientY), x1: Math.max(x0, m.clientX), y1: Math.max(y0, m.clientY) };
      setBox(b);
      const hit = [...cards.current].filter(([, el]) => { const r = el.getBoundingClientRect(); return r.left < b.x1 && r.right > b.x0 && r.top < b.y1 && r.bottom > b.y0; }).map(([id]) => id);
      setSel([...new Set([...base, ...hit])]);
    };
    const up = () => { setBox(null); removeEventListener('mousemove', move); removeEventListener('mouseup', up); };
    setSel(base); addEventListener('mousemove', move); addEventListener('mouseup', up);
  };

  // Drop on an empty page: move there. Drop on a filled page: swap. The old page stays.
  const drop = (from: string, to: string) => setSlots((a) => {
    const i = a.findIndex((s) => s.id === from), j = a.findIndex((s) => s.id === to);
    if (i < 0 || j < 0 || i === j) return a;
    const n = [...a];
    n[j] = { ...a[i], id: a[j].id }; n[i] = { ...a[j], id: a[i].id };
    return n;
  });

  const cur = slots.find((s) => s.id === edit);
  const patch = (p: Partial<Slot>) => setSlots((a) => a.map((s) => s.id === edit ? { ...s, ...p } : s));
  const point = (e: MouseEvent<HTMLImageElement>) => { const r = e.currentTarget.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const applyCrop = async () => {
    if (!cur?.src || !crop) return;
    const img = await load(cur.src);
    const k = Math.min((W - 80) / img.width, (H - 140) / img.height) * cur.scale;
    const left = (W - img.width * k) / 2 + cur.x * W, top = (H - img.height * k) / 2 + cur.y * H;
    const cl = (v: number, max: number) => Math.max(0, Math.min(max, v));
    const ax = cl((Math.min(crop.x0, crop.x1) * W - left) / k, img.width), ay = cl((Math.min(crop.y0, crop.y1) * H - top) / k, img.height);
    const bx = cl((Math.max(crop.x0, crop.x1) * W - left) / k, img.width), by = cl((Math.max(crop.y0, crop.y1) * H - top) / k, img.height);
    if (bx - ax < 10 || by - ay < 10) return;
    const c = document.createElement('canvas'); c.width = bx - ax; c.height = by - ay;
    c.getContext('2d')!.drawImage(img, ax, ay, c.width, c.height, 0, 0, c.width, c.height);
    patch({ src: c.toDataURL('image/png'), x: 0, y: 0, scale: 1 }); setCrop(null);
  };

  const bridge = () => (window as any).pichiqrDesktop;
  const printing = () => slots.filter((s) => s.src);
  const render = async () => { const out: string[] = []; for (const [i, s] of printing().entries()) out.push(await compose(s, i + 1, !opts.color)); return out; };
  const openPrint = async () => { setDlg(true); setPrinters((await bridge()?.listPrinters?.()) ?? []); };
  const doPrint = async () => {
    if (!bridge()?.printImages) return setMsg('Printing works in the desktop app only.');
    setMsg('Printing…');
    const r = await bridge().printImages({ ...opts, images: await render() });
    setMsg(r?.ok ? 'Sent to printer.' : r?.error || 'Print failed.'); if (r?.ok) setDlg(false);
  };
  const savePdf = async () => {
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    for (const url of await render()) doc.addPage([595.28, 841.89]).drawImage(await doc.embedJpg(url), { x: 0, y: 0, width: 595.28, height: 841.89 });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' }));
    a.download = 'PrintQR.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div className="ps">
      <style>{`.ps{position:fixed;inset:0;z-index:100;background:#e9eaee;color:#111;display:flex;flex-direction:column;user-select:none}
.ps-bar{display:flex;gap:8px;align-items:center;padding:10px 14px;background:#fff;border-bottom:1px solid #ddd}
.ps button,.ps select,.ps input{padding:6px 12px;border:1px solid #ccc;border-radius:7px;background:#fff;color:#111}
.ps-board{flex:1;overflow:auto;padding:20px;display:grid;gap:18px;align-content:start;justify-content:center}
.ps-card{border:3px solid transparent;border-radius:6px;background:#fff;box-shadow:0 2px 8px #0002;aspect-ratio:210/297}
.ps-card.on{border-color:#2563eb}.ps-card img{width:100%;height:100%;pointer-events:none}
.ps-over{position:fixed;inset:0;background:#0009;display:flex;align-items:center;justify-content:center;gap:16px;z-index:2}
.ps-panel{background:#fff;padding:16px;border-radius:12px;display:flex;flex-direction:column;gap:10px}`}</style>
      <div className="ps-bar">
        <button onClick={onClose}>Back</button>
        <button onClick={() => setTwo(false)} disabled={!two}>Single page</button>
        <button onClick={() => setTwo(true)} disabled={two}>Two pages</button>
        <button onClick={() => setSlots((a) => [...a, blank()])}>Add page</button>
        <button onClick={remove} disabled={!sel.length}>Delete</button>
        <span style={{ flex: 1 }}>{msg}</span>
        <button onClick={openPrint} disabled={!printing().length}>Print</button>
      </div>
      <div className="ps-board" style={{ gridTemplateColumns: `repeat(${two ? 2 : 1}, min(${two ? 42 : 60}vw, 460px))` }} onMouseDown={marquee}>
        {slots.map((s) => (
          <div key={s.id} className={`ps-card${sel.includes(s.id) ? ' on' : ''}`} draggable title={s.src ? `${s.name} (double-click to edit)` : 'Empty page, will not print'}
            ref={(el) => { if (el) cards.current.set(s.id, el); else cards.current.delete(s.id); }}
            onClick={(e) => click(e, s.id)} onDoubleClick={() => s.src && setEdit(s.id)}
            onDragStart={(e) => e.dataTransfer.setData('text/plain', s.id)} onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => drop(e.dataTransfer.getData('text/plain'), s.id)}>
            {previews[s.id] && <img src={previews[s.id]} alt={s.name} />}
          </div>
        ))}
      </div>
      {box && <div style={{ position: 'fixed', left: box.x0, top: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0, border: '1px solid #2563eb', background: '#2563eb22' }} />}
      {cur && (
        <div className="ps-over">
          <div style={{ position: 'relative', height: '90vh', aspectRatio: '210/297' }}>
            <img src={previews[cur.id]} draggable={false} style={{ width: '100%', height: '100%', cursor: 'crosshair' }} alt=""
              onMouseDown={(e) => { const [x, y] = point(e); setCrop({ x0: x, y0: y, x1: x, y1: y }); }}
              onMouseMove={(e) => { if (e.buttons === 1 && crop) { const [x, y] = point(e); setCrop({ ...crop, x1: x, y1: y }); } }} />
            {crop && <div style={{ position: 'absolute', pointerEvents: 'none', border: '2px dashed #2563eb', left: `${Math.min(crop.x0, crop.x1) * 100}%`, top: `${Math.min(crop.y0, crop.y1) * 100}%`, width: `${Math.abs(crop.x1 - crop.x0) * 100}%`, height: `${Math.abs(crop.y1 - crop.y0) * 100}%` }} />}
          </div>
          <div className="ps-panel">
            <button onClick={applyCrop}>Crop to box</button>
            {([['Bigger', { scale: cur.scale * 1.1 }], ['Smaller', { scale: cur.scale / 1.1 }], ['←', { x: cur.x - 0.02 }], ['→', { x: cur.x + 0.02 }], ['↑', { y: cur.y - 0.02 }], ['↓', { y: cur.y + 0.02 }]] as const).map(([l, p]) => <button key={l} onClick={() => { setCrop(null); patch(p); }}>{l}</button>)}
            <button onClick={() => { setEdit(null); setCrop(null); }}>Done</button>
          </div>
        </div>
      )}
      {dlg && (
        <div className="ps-over">
          <div className="ps-panel">
            <b>Print {printing().length} page(s)</b>
            <select value={opts.deviceName} onChange={(e) => setOpts({ ...opts, deviceName: e.target.value })}>
              <option value="">Default printer</option>
              {printers.map((p) => <option key={p.name} value={p.name}>{p.displayName}</option>)}
            </select>
            <label>Copies <input type="number" min={1} value={opts.copies} onChange={(e) => setOpts({ ...opts, copies: Number(e.target.value) })} /></label>
            <select value={opts.color ? 'c' : 'bw'} onChange={(e) => setOpts({ ...opts, color: e.target.value === 'c' })}><option value="c">Colour</option><option value="bw">Black & white</option></select>
            <select value={opts.duplexMode} onChange={(e) => setOpts({ ...opts, duplexMode: e.target.value })}><option value="simplex">One side</option><option value="longEdge">Both sides</option></select>
            <button onClick={doPrint}>Print</button>
            <button onClick={savePdf}>Save as PDF</button>
            <button onClick={() => setDlg(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
