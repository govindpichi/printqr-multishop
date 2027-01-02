import {
  resolveScopeIds,
  getPrintablePages,
  type PrintScope,
  type SpreadPageItem,
} from "./spreadLayout";
import {
  validateMultiFilePrintGate,
  triggerDesktopPdfPrint,
  type DesktopPrintPayload,
} from "./desktopPrintBridge";

export interface PageFilterAdjustments {
  brightness: number; // 100 default
  contrast: number;   // 100 default
  saturation: number; // 100 default (0 = B&W)
}

export interface QuickPrintInput {
  title: string;
  allAssetIds: string[];
  selectedAssetIds: string[];
  omittedAssetIds: Set<string>;
  pages: SpreadPageItem[];
  adjustmentsByPageId?: Record<string, PageFilterAdjustments>;
  copies?: number;
  colorMode?: "color" | "bw";
  pdfBase64?: string;
  passedAdvancedEdit?: boolean;
}

function buildFilterCss(adj?: PageFilterAdjustments): string {
  const b = adj?.brightness ?? 100;
  const c = adj?.contrast ?? 100;
  const s = adj?.saturation ?? 100;
  return `brightness(${b}%) contrast(${c}%) saturate(${s}%)`;
}

export function resolveEffectiveScope(
  selectedCount: number,
  omittedCount: number
): PrintScope {
  if (selectedCount > 0) return "selected";
  if (omittedCount > 0) return "all_except_omitted";
  return "all";
}

async function runQuickPrintFullPower(input: QuickPrintInput): Promise<{
  ok: boolean;
  reason?: string;
  effectiveIds: string[];
  printablePageCount: number;
}> {
  const gate = validateMultiFilePrintGate({
    fileCount: input.allAssetIds.length,
    selectedCount: input.selectedAssetIds.length,
    passedAdvancedEdit: Boolean(input.passedAdvancedEdit),
  });
  if (!gate.ok) {
    return {
      ok: false,
      reason: gate.reason ?? "No files to print.",
      effectiveIds: [],
      printablePageCount: 0,
    };
  }

  const scope = resolveEffectiveScope(
    input.selectedAssetIds.length,
    input.omittedAssetIds.size
  );
  const effectiveIds = resolveScopeIds(
    input.allAssetIds,
    input.selectedAssetIds,
    input.omittedAssetIds,
    scope
  );

  const allowedSet = new Set(effectiveIds);
  const printablePages = getPrintablePages(input.pages).filter((p) =>
    p.fileId ? allowedSet.has(p.fileId) : true
  );

  const payload: DesktopPrintPayload = {
    title: input.title || "PrintQR Job",
    pageCount: printablePages.length,
    copies: Math.max(1, input.copies ?? 1),
    colorMode: input.colorMode ?? "color",
    pdfBase64: input.pdfBase64 ?? "",
  };

    if (!payload.pdfBase64 || !payload.pdfBase64.trim()) {
    return {
      ok: false,
      reason: "Missing compiled PDF for Quick Print.",
      effectiveIds,
      printablePageCount: effectiveIds.length,
    };
  }
  const res = await triggerDesktopPdfPrint(payload);
  return {
    ok: res.ok,
    reason: res.error,
    effectiveIds,
    printablePageCount: printablePages.length,
  };
}

