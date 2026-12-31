export type DocKind = "pdf" | "image" | "folder" | "other";

export function detectDocKind(nameOrMime: string): DocKind {
  const s = nameOrMime.toLowerCase();
  if (s.includes("pdf") || s.endsWith(".pdf")) return "pdf";
  if (
    s.startsWith("image/") ||
    /\.(png|jpe?g|webp|gif|bmp|heic)$/i.test(s)
  ) {
    return "image";
  }
  if (s === "folder" || s === "dir") return "folder";
  return "other";
}

export function getThumbnailCacheKey(
  fileId: string,
  revision: string | number = 0,
  maxWidth = 260
): string {
  return `${fileId}:${revision}:w${maxWidth}`;
}

export const MAC_STYLE_ICON_PATHS: Record<DocKind, string> = {
  folder: "M3 6.5A2.5 2.5 0 0 1 5.5 4H10l2 2h6.5A2.5 2.5 0 0 1 21 8.5v9A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5v-11Z",
  pdf: "M6 3h8l4 4v14H6V3Zm8 0v4h4",
  image: "M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13Zm3 11 3.2-3.8 2.3 2.7 1.8-2.2L18 16.5",
  other: "M7 3h7l4 4v14H7V3Z",
};
