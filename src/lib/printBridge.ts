export interface DesktopPrintBridgeResult {
  ok: boolean;
  error?: string;
}

export interface DesktopPrintBridgePayload {
  title?: string;
  pdfBase64?: string;
  copies?: number;
  colorMode?: "color" | "bw";
  duplexMode?: "simplex" | "longEdge" | "shortEdge";
  deviceName?: string;
}

type PichiqrDesktopBridge = {
  pichiqrDesktop?: {
    printCompiledPdf?: (payload: {
      title?: string;
      pdfBase64: string;
      copies?: number;
      color?: boolean;
      duplexMode?: "simplex" | "longEdge" | "shortEdge";
      deviceName?: string;
    }) => Promise<{ ok: boolean; error?: string }>;
  };
};

export function hasDesktopPrintBridge(): boolean {
  if (typeof window === "undefined") return false;
  const bridge = (window as unknown as PichiqrDesktopBridge).pichiqrDesktop;
  return typeof bridge?.printCompiledPdf === "function";
}

export async function printViaDesktopBridge(
  opts: DesktopPrintBridgePayload,
): Promise<DesktopPrintBridgeResult> {
  const bridge = (window as unknown as PichiqrDesktopBridge).pichiqrDesktop;

  if (!bridge?.printCompiledPdf) {
    return { ok: false, error: "Desktop print bridge is not available in this browser." };
  }

  const pdfBase64 = (opts.pdfBase64 || "").trim();
  if (!pdfBase64) {
    return { ok: false, error: "Missing compiled PDF payload for desktop print." };
  }

  try {
    const res = await bridge.printCompiledPdf({
      title: opts.title || "PrintQR Document",
      pdfBase64,
      copies: Math.max(1, Number(opts.copies) || 1),
      color: opts.colorMode !== "bw",
      duplexMode: opts.duplexMode || "simplex",
      deviceName: opts.deviceName,
    });
    return res && typeof res.ok === "boolean"
      ? res
      : { ok: false, error: "Unexpected response from desktop print bridge." };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
