# Shutter time tracker

How long has your camera shutter actually been open? This web app adds up the exposure time of every frame you shot.

- **Free:** tap standard shutter speeds (full or 1/3 stops, 1/8000 to 30"), add bulb or custom times, import exiftool XML or XMP sidecars, see the breakdown by speed. The tally is kept in the browser.
- **Pro (paid, Stripe):** scan a whole folder of JPEGs and raws in the browser and build the XML, totals per camera body, month and year, CSV/PDF reports, a share card image, and sync across devices.

Photos are never uploaded: the app reads the first part of each file (where the EXIF data is) in the browser.

## Stack

- Next.js 16 (App Router), React 19, TypeScript
- Supabase for sign-in (email magic link) and the cloud copy of the tally
- Stripe Checkout and the customer portal for the Pro subscription
- Vitest for the parsing logic

## Run it locally

```bash
npm install
cp .env.example .env.local   # fill in the values below
npm run dev
```

Without any Supabase variables the app still runs: everything free works and the Pro sections show as locked.

## Set up Supabase

1. Create a project at supabase.com.
2. Open the SQL editor and run `supabase/migrations/0001_init.sql` (or `supabase db push` with the Supabase CLI).
3. Authentication › URL configuration: set the Site URL to your site, and add `https://YOUR-SITE/auth/callback` (and `http://localhost:3000/auth/callback`) to the redirect URLs.
4. Project settings › API keys: copy the URL, the publishable key and the secret key into `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`. Older projects can use the legacy anon and service_role keys in the same variables.

Row level security: everyone can read their own rows; only Pro accounts can write to the cloud copy (`public.is_pro()`); only the webhook (secret key) can change Pro status.

## Set up Stripe

1. Create a product "Shutter time tracker Pro" with a recurring price. Put the price id in `STRIPE_PRICE_ID`.
2. Put your secret key in `STRIPE_SECRET_KEY`.
3. Add a webhook endpoint `https://YOUR-SITE/api/stripe/webhook` for the events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` and `customer.subscription.deleted`. Put its signing secret in `STRIPE_WEBHOOK_SECRET`.
   Locally: `stripe listen --forward-to localhost:3000/api/stripe/webhook`.
4. Turn on the customer portal (Settings › Billing › Customer portal) so members can cancel or change plans.

## Deploy

Import the repo in Vercel, add the environment variables from `.env.example` (with `NEXT_PUBLIC_SITE_URL` set to the production URL), and deploy.

## Checks

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

`npm test` can also check real raw files: put them in a folder with an `expected.json` such as `{"IMG_4706.CR2": "1/30"}` and run `RAW_DIR=/path/to/folder npm test`.

## Limits worth knowing

- The free/Pro split for folder scanning, breakdowns and reports is enforced in the browser. Cloud sync is enforced in the database. Anyone determined can unlock browser-only features with developer tools; the paid value that is protected server-side is the sync.
- Exposure times are what the camera recorded (the marked speed such as 1/250), not measured mechanical time, and electronic-shutter frames count too.
- Raw formats tested with real files: Canon CR2 (EOS 6D Mark II). Other formats are read through their TIFF/EXIF structure and were tested with generated files only.
