# Apartment tracker

Personal triage board for Jakob's Brooklyn apartment search (near 11201, up to $2,500/month). Listings live in Supabase; this app is a static site that reads them and saves decisions.

## Use it

- **Review** is the opening view: one undecided listing at a time, closest to 225 Schermerhorn Street first, with an Up next list on wide screens. Drag or use the arrow keys — right approves, left rejects, up holds, Z undoes. Tabs (or keys 1–4) switch between Overview, Description, Map and All details. **All listings** is the full grid with a map.
- Each listing shows when it was posted: Craigslist's own timestamp, Facebook's "listed … ago" worked out from scrape time, and SpareRoom's "new today" flag. When a site gives no date it says "First seen" instead. **Newest** sorts by this date.
- **Approve** means reach out, **Hold** means come back later, **Reject** sets it aside. Tap the active status again on a grid card to clear it.
- Notes save on their own after a short pause. Decisions write to Supabase immediately (`decided_by` is always `jakob`) and stay after a reload.
- The map sits above the cards (hide it from the header) and is centered on 11201 with a 4-mile radius. Pin color is the status. Dashed pins are ZIP centroids (approximate) and are nudged so they don't stack. Click a pin to open a mini card and jump to the listing. On a laptop the cards run 3 across around 1024px, 4 around 1280px, and 5 from 1536px. Phones stay at one or two.
- Favorite areas (Fort Greene, Downtown Brooklyn, Brooklyn Heights, DUMBO, Carroll Gardens, Williamsburg) and nearby areas (Boerum Hill, Cobble Hill, Clinton Hill, Prospect Heights, Park Slope, Gowanus, Red Hook, Greenpoint, Vinegar Hill, Columbia Waterfront, South Slope, East Williamsburg) are on by default. Filter by SpareRoom, Craigslist, or Facebook. Co-living ads are hidden by default; ones auto-rejected by the scraper show as rejected and can be overridden.
- Filters are kept in the URL and in local storage. The list refreshes when the window regains focus.

## Develop

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173/apartment-tracker/` (the Vite `base` matches the GitHub Pages path).

```bash
npm run build
npm run preview
```

Public Supabase URL and publishable key are in `supabase_frontend.json`. They are meant to ship with the site. Row level security only allows reading listings and writing decisions as Jakob. There is no service-role key in this repo. Do not change the database schema from here.

## GitHub Pages

The workflow `.github/workflows/pages.yml` builds the site and deploys it with `actions/deploy-pages` on every push to `main`.

Expected URL: https://jakobreuter.github.io/apartment-tracker/

If that URL 404s, enable Pages once:

1. Open the repository **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Re-run the **Deploy GitHub Pages** workflow (or push to `main`).

The first successful deploy creates the `github-pages` environment.
