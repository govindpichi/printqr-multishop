export interface DesktopPrintPayload {
  title: string;
  pageCount: number;
  copies: number;
  colorMode: "color" | "bw";
  pdfBase64?: string;
}

export interface DesktopPrintResult {
  ok: boolean;
  error?: string;
}

export interface MultiFileGateResult {
  ok: boolean;
  requiresReview: boolean;
  reason?: string;
}

export interface MultiFileGateInput {
  fileCount: number;
  selectedCount?: number;
  passedAdvancedEdit?: boolean;
}

export function validateMultiFilePrintGate(
  input: number | MultiFileGateInput,
  selectedCount = 0
): MultiFileGateResult {
  const fileCount = typeof input === "number" ? input : input.fileCount;
  const selected = typeof input === "number" ? selectedCount : (input.selectedCount ?? 0);
  const passedAdvancedEdit = typeof input === "number" ? false : Boolean(input.passedAdvancedEdit);

  if (fileCount <= 0) {
    return { ok: false, requiresReview: false, reason: "No files available to print." };
  }
  if (fileCount > 1 && !passedAdvancedEdit && selected === 0) {
    return {
      ok: true,
      requiresReview: true,
      reason: "Multiple files detected; confirm scope before Advanced Print.",
    };
  }
  return { ok: true, requiresReview: fileCount > 1 && !passedAdvancedEdit };
}

type DesktopBridgeLike = {
  printCompiledPdf?: (payload: DesktopPrintPayload) => Promise<DesktopPrintResult | boolean>;
  saveCompiledPdf?: (payload: DesktopPrintPayload) => Promise<{ ok: boolean; path?: string }>;
};

export async function triggerDesktopPdfPrint(
  payload: DesktopPrintPayload
): Promise<DesktopPrintResult> {
  const bridge = (window as unknown as { pichiqrDesktop?: DesktopBridgeLike }).pichiqrDesktop;
  if (!bridge?.printCompiledPdf) {
    return {
      ok: false,
      error: "Desktop PDF print bridge is unavailable; browser print dialog is disabled.",
    };
  }
  const res = await bridge.printCompiledPdf(payload);
  if (typeof res === "boolean") {
    return { ok: res, error: res ? undefined : "Desktop print failed." };
  }
  return { ok: Boolean(res?.ok), error: res?.error };
}
