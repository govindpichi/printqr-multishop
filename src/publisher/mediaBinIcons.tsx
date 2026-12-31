import React from "react";

export type MediaKind = "pdf" | "image" | "doc";

export function detectMediaKind(name: string, mime?: string): MediaKind {
  const lower = (name || "").toLowerCase();
  if ((mime && mime.includes("pdf")) || lower.endsWith(".pdf")) return "pdf";
  if ((mime && mime.startsWith("image/")) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(lower)) {
    return "image";
  }
  return "doc";
}

export function MacFileGlyph({ kind, size = 24 }: { kind: MediaKind; size?: number }) {
  const stroke = kind === "pdf" ? "#c2410c" : kind === "image" ? "#0369a1" : "#334155";
  const fill = kind === "pdf" ? "#fff7ed" : kind === "image" ? "#f0f9ff" : "#f8fafc";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0, borderRadius: 6 }}
    >
      <path
        d="M6 3.5h8l4 4V20.5H6z"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M14 3.5v4h4" stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />
      <text
        x="12"
        y="16.5"
        textAnchor="middle"
        fontSize="6"
        fontWeight="700"
        fill={stroke}
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        {kind === "pdf" ? "PDF" : kind === "image" ? "IMG" : "DOC"}
      </text>
    </svg>
  );
}

export function MediaBinPreview({
  name,
  mime,
  previewUrl,
}: {
  name: string;
  mime?: string;
  previewUrl?: string | null;
}) {
  const kind = detectMediaKind(name, mime);
  if (previewUrl) {
    return (
      <img
        src={previewUrl}
        alt={name}
        loading="lazy"
        style={{
          width: 44,
          height: 56,
          objectFit: "cover",
          borderRadius: 6,
          border: "1px solid rgba(15, 23, 42, 0.14)",
          background: "#fff",
          flexShrink: 0,
        }}
      />
    );
  }
  return (
    <div
      style={{
        width: 44,
        height: 56,
        borderRadius: 6,
        border: "1px solid rgba(15, 23, 42, 0.12)",
        background: "#f8fafc",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <MacFileGlyph kind={kind} size={26} />
    </div>
  );
}
