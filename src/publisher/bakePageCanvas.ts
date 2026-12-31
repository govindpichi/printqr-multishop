import { buildFilterCss, type PageFilterAdjustments } from "./quickPrintRunner";

export async function bakeImageWithFilters(
  src: string,
  adj?: PageFilterAdjustments,
  crop?: { x: number; y: number; scale: number }
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const w = img.naturalWidth || 1;
      const h = img.naturalHeight || 1;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(src);
        return;
      }
      ctx.filter = buildFilterCss(adj);
      const scale = crop?.scale ?? 1;
      const dx = (crop?.x ?? 0) * w;
      const dy = (crop?.y ?? 0) * h;
      ctx.drawImage(img, dx, dy, w * scale, h * scale);
      const out = canvas.toDataURL("image/jpeg", 0.9);
      canvas.width = 0;
      canvas.height = 0;
      resolve(out);
    };
    img.onerror = () => reject(new Error("Failed to bake page image."));
    img.src = src;
  });
}
