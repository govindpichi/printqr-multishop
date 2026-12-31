# PrintQR Desktop Spec (Locked)
- UI: Stirling-PDF style, no-nonsense desktop interface, Mac-style icons, real document thumbnails in media bin. Strip clutter/nonsense buttons from Advanced Print.
- Selection: File-manager click, Ctrl/Shift multi-select, and left-mouse drag/marquee selection. ZERO checkboxes.
- Dashboard flow: Select files -> optional Omit / Don't Print toggle -> Advanced Editing opens a scope gate (Selected files | All files | All except omitted).
- Spread editor: Single-page or Two-page auto-displayed preview only (no cover-page flow).
- Drag/move & delete: Dragging a file/page (e.g., 2nd -> 3rd) keeps the source visible/open in the workspace marked non-printing (`includedInPrint: false`). Every page can be deleted.
- Page marks: NO PrintQR logo/watermark. Only a tiny top-center page number.
- Multi-file & print: Multi-file orders must pass through Advanced Print. Export the exact previewed layout to PDF and open our custom desktop dialog calling `printPdfViaDesktop` (no browser/web print dialog).
