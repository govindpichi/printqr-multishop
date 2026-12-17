

export interface SheetExportInput {
  dataUrl: string;
  width: number;
  height: number;
}

export async function exportSheetsToOrganizedPdf(params: {
  sheets: SheetExportInput[];
  orderNumber: string;
  firstName?: string;
  fileName?: string;
}): Promise<{ ok: boolean; fileName: string; savedToDesktop: boolean }> {
  const safeOrder = String(params.orderNumber || 'PQ-STUDIO').replace(/[^a-zA-Z0-9_-]/g, '');
  const outName = params.fileName || `${safeOrder}_organized.pdf`;

  const { PDFDocument } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();

  for (const sheet of params.sheets) {
    if (!sheet.dataUrl || !sheet.dataUrl.startsWith('data:image/')) continue;
    const isJpeg = sheet.dataUrl.startsWith('data:image/jpeg') || sheet.dataUrl.startsWith('data:image/jpg');
    const base64 = sheet.dataUrl.split(',')[1] || '';
    if (!base64) continue;

    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const embedded = isJpeg ? await pdfDoc.embedJpg(bytes) : await pdfDoc.embedPng(bytes);

    const pageW = Math.max(72, sheet.width || 595);
    const pageH = Math.max(72, sheet.height || 842);
    const page = pdfDoc.addPage([pageW, pageH]);

    const scale = Math.min(pageW / embedded.width, pageH / embedded.height);
    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;
    const drawX = (pageW - drawW) / 2;
    const drawY = (pageH - drawH) / 2;

    page.drawImage(embedded, {
      x: drawX,
      y: drawY,
      width: drawW,
      height: drawH,
    });
  }

  const pdfBytes = await pdfDoc.save();
  let binary = '';
  for (let i = 0; i < pdfBytes.length; i += 1) {
    binary += String.fromCharCode(pdfBytes[i]);
  }
  const pdfBase64 = btoa(binary);

  const desktopApi = (window as any).pichiqrDesktop;
  if (desktopApi?.saveOrganizedFile) {
    await desktopApi.saveOrganizedFile({
      orderNumber: safeOrder,
      firstName: params.firstName || 'Order',
      fileName: outName,
      base64Data: pdfBase64,
    });
    return { ok: true, fileName: outName, savedToDesktop: true };
  }

  const safeBytes = new Uint8Array(pdfBytes);
  const blob = new Blob([safeBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = outName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);

  return { ok: true, fileName: outName, savedToDesktop: false };
}
