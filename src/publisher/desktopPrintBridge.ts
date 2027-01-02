export interface DesktopPrintPayload {
  title: string;
  pageCount: number;
  copies: number;
  colorMode: "color" | "bw";
  pdfBase64?: string;
}

export interface DesktopPrintResult {
  ok: boolean;
  requiresReview?: boolean;
  reason?: string;
  error?: string;
}

export function validateMultiFilePrintGate(input: {
  fileCount: number;
  selectedCount: number;
  passedAdvancedEdit?: boolean;
}): DesktopPrintResult {
  return evaluateQuickPrintScope(input);
}
export function evaluateQuickPrintScope(input: {
  fileCount: number;
  selectedCount: number;
  passedAdvancedEdit?: boolean;
}): DesktopPrintResult {
  const { fileCount, selectedCount, passedAdvancedEdit } = input;
  if (fileCount > 1 && !passedAdvancedEdit && selectedCount === 0) {
    return {
      ok: true,
      requiresReview: true,
      reason: "Multiple files detected; confirm scope before Advanced Print.",
    };
  }
  return { ok: true, requiresReview: fileCount > 1 && !passedAdvancedEdit };
}

type DesktopBridgeLike = {
  printCompiledPdf?: (payload: DesktopPrintPayload) => Promise<unknown>;
  saveCompiledPdf?: (payload: DesktopPrintPayload) => Promise<{ ok: boolean; path?: string }>;
};

function hasOkTrue(value: unknown): value is { ok: true; error?: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    (value as { ok?: unknown }).ok === true
  );
}

export async function triggerDesktopPdfPrint(
  payload: DesktopPrintPayload
): Promise<DesktopPrintResult> {
  const pdfBase64 = typeof payload.pdfBase64 === "string" ? payload.pdfBase64.trim() : "";
  if (!pdfBase64) {
    return {
      ok: false,
      error: "Compiled PDF is required before sending a print job.",
    };
  }

  const bridge = (window as unknown as { pichiqrDesktop?: DesktopBridgeLike }).pichiqrDesktop;
  if (!bridge?.printCompiledPdf) {
    return {
      ok: false,
      error: "Desktop PDF print bridge is unavailable; browser print dialog is disabled.",
    };
  }

  try {
    const res = await bridge.printCompiledPdf({ ...payload, pdfBase64 });
    if (!hasOkTrue(res)) {
      const errMsg =
        typeof res === "object" && res !== null && "error" in res
          ? String((res as { error?: unknown }).error || "Desktop print failed.")
          : "Desktop print bridge did not confirm print job.";
      return { ok: false, error: errMsg };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

