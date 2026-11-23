# PrintQR upgrade — one-time replacement

## Install the updated project

1. Keep a backup of your current PrintQR project folder.
2. Extract this ZIP.
3. Copy the extracted project contents into your existing project folder and choose **Replace files** when Windows asks.
4. Do not delete or replace your existing `.env` file. It is intentionally not included in this ZIP.
5. Open the project folder in VS Code and run:
   ```bash
   npm run build
   npm run dev
   ```
   No new npm package was added, so you should not need another dependency installation.
6. Test the customer page and admin page locally before deploying.

The existing dependencies are unchanged. The ZIP does not include `node_modules` or your Supabase credentials.

## Included in this upgrade

- Dark mode toggle shared by customer and admin pages; the selected theme is remembered in that browser.
- PWA manifest, app icons, service worker, and install prompt where the browser supports it.
- Offline app-shell fallback. Supabase login, uploads, order submission, and other live backend actions still require an internet connection.
- Improved A4 grid controls for margins and spacing; those settings are used by both the A4 PDF preview and the submitted grid PDF.
- Double-side front/back page preview for the currently selected file. The PDF page selector uses the browser's built-in PDF viewer, so page-fragment support depends on the browser.
- Grayscale preview for B&W selections.
- Uploaded image files selected as B&W are converted to grayscale in the generated print-ready PDF.

## Important B&W PDF limitation

For PDF uploads, this version shows a grayscale preview but preserves the original PDF file when uploading it to Supabase. That preserves text sharpness, vector graphics, and multi-page quality. The shop operator must select **grayscale / black-and-white** in the printer dialog for those PDF items. A true converted grayscale PDF requires rasterizing PDF pages, which can reduce text sharpness and increase file size; this upgrade deliberately avoids silently doing that.

All existing Supabase tables, RPC calls, payment flows, pricing fields, order management, and storage paths are preserved.
