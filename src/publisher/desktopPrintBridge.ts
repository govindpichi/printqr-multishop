export interface DesktopPrintJobInput {
  fileCount: number;
  passedAdvancedEdit: boolean;
  printerName?: string;
  copies: number;
  colorMode: 'bw' | 'color';
  duplex: boolean;
  pdfBytesBase64: string;
}

export function validateMultiFilePrintGate(
  input: Pick<DesktopPrintJobInput, 'fileCount' | 'passedAdvancedEdit'>
): { ok: boolean; reason?: string } {
  if (input.fileCount > 1 && !input.passedAdvancedEdit) {
    return {
      ok: false,
      reason: 'Multi-file orders must go through Advanced Editing before printing.',
    };
  }
  return { ok: true };
}

export async function triggerDesktopPdfPrint(
  job: DesktopPrintJobInput
): Promise<{ ok: boolean; error?: string }> {
  const gate = validateMultiFilePrintGate(job);
  if (!gate.ok) return { ok: false, error: gate.reason };

  const api = (window as unknown as {
    pichiqrDesktop?: {
      printCompiledPdf?: (payload: DesktopPrintJobInput) => Promise<{ ok?: boolean; error?: string } | void>;
    };
  }).pichiqrDesktop;

  if (!api?.printCompiledPdf) {
    return { ok: false, error: 'Desktop print bridge unavailable (pichiqrDesktop.printCompiledPdf).' };
  }

  const res = await api.printCompiledPdf(job);
  if (res && typeof res === 'object' && 'ok' in res && res.ok === false) {
    return { ok: false, error: res.error || 'Desktop print failed.' };
  }
  return { ok: true };
}
