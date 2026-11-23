# PrintQR — multi-shop QR printing MVP

A React + Vite + Supabase starter for independent Xerox shops. Customers open `/s/<shop-slug>`, upload PDF/JPG/PNG files, select B&W or colour, choose copies, and submit. Owners sign in at `/admin`, create a shop, download its QR code, and manage orders.

## Important MVP limitations
- The current customer price is an **estimate**, assuming one page per uploaded file. Reliable PDF page counting, page ranges, mixed B&W/colour per file, and final price confirmation are not implemented yet. Do not use the estimate as a final invoice.
- Browser printing opens a signed document URL in a new tab. The shop owner must use the browser/OS print dialog and select their printer. A normal website cannot silently send jobs to a local printer.
- Customer upload policies permit unauthenticated uploads into active shop folders. Customers cannot read/list files. Add abuse prevention, CAPTCHA/rate limits, retention cleanup and stricter order/file authorization before public production use.
- Admin users must be created in Supabase Authentication. Disable public sign-up in production and invite/create owner accounts deliberately.

## Run locally
1. Install Node.js 20+.
2. `npm install`
3. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. In Supabase SQL Editor, run `supabase.sql`.
5. In Supabase Authentication, create an owner user with email/password.
6. `npm run dev` and open the local URL.
7. Sign in at `/admin`, create a shop, then download its QR SVG. The QR points to `/s/<slug>` on the deployed website.

## Deploy
Build with `npm run build`; deploy the `dist` directory to a static host that supports Vite SPAs and configure fallback rewrites to `/index.html`. Set the two Vite environment variables in the host. Use a commercial-use-eligible hosting plan for a business deployment.

## Security notes
- Never put a Supabase `service_role` key in the browser.
- Keep the Storage bucket private.
- Review RLS policies and add server-side validation/Edge Functions before accepting real customer documents. In particular, page counts and totals should be calculated/validated on a trusted server, not accepted from the browser.
