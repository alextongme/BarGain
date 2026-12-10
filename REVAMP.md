# BarGain Revamp — Architecture & Design Decisions

## Overview

BarGain was rebuilt from a 2016 Express/EJS/MongoDB app into a modern single-page application while preserving the original concept: a geolocation-based buy/sell marketplace.

## Architecture

### Before
- Express 4 + EJS server-side templates
- MongoDB 2.x (native driver) with per-request connections
- Google Maps API (hardcoded key) + server-side Google Geolocation API
- Node 6.6.0, deployed on Heroku

### After
- **Frontend**: Vanilla HTML/CSS/JS SPA with hash-based routing, served as static files by Express
- **Backend**: Express 4 JSON REST API (`/api/*` endpoints)
- **Database**: MongoDB 6.x via MongoDB Atlas (free tier), connection pooling
- **Maps**: Leaflet + OpenStreetMap tiles, muted to grey in CSS (no API key needed)
- **Geolocation**: Browser-native `navigator.geolocation` (replaced server-side Google API)
- **Deployment**: Render Web Service (auto-deploy on push to master)

## Design System

### Direction: warm, quiet marketplace
Sand background, charcoal text, one coral accent. The photos and the prices carry the colour; everything else stays calm. The live tokens are in `:root` at the top of `public/css/styles.css`.

### Typography
- **Display**: Sora (600–800) for headings, card titles and prices. Large headings run tight: `letter-spacing: -0.04em` to `-0.045em`.
- **Body**: Outfit (300–700) for text, labels and controls.

### Colour tokens
| Token | Value | Usage |
|---|---|---|
| `--sand` | `#FAF8F5` | Page background |
| `--sand-dark` | `#F0EDE8` | Image wells, skeletons, nav hover |
| `--white` | `#FFFFFF` | Cards, inputs, the buy box |
| `--coral` | `#E8613C` | Primary button, prices, active states |
| `--coral-hover` | `#D4522F` | Primary button hover, link hover |
| `--charcoal` | `#2D2A26` | Text, focus ring, outline-button hover |
| `--charcoal-light` | `#4A4641` | Secondary text, nav links |
| `--slate` | `#7A756E` | Labels, categories, hints |
| `--border` | `#E5E0DA` | 1px borders |
| `--border-light` | `#EFECE8` | Dividers |

### The four rules
1. **Coral is rationed.** Only on the primary button, prices, active states (selected chip, active price pill, selected thumbnail) and small marks such as the step icons. No coral background washes anywhere.
2. **One shadow, for things that float.** `--shadow-float: 0 10px 30px rgba(45,42,38,0.08), 0 1px 3px rgba(45,42,38,0.05)` on the toast, map popups, the sticky buy box, the open mobile menu and the corner links. Everything else is flat with a 1px border. Nothing lifts on hover.
3. **Hover only where there is a mouse, and always mirrored on focus.** Every hover effect sits in one `@media (hover: hover) and (pointer: fine)` block, and each has the same look on `:focus-visible`. Touch screens never get a stuck hover.
4. **One focus ring.** `:focus-visible { outline: 2px solid var(--charcoal); outline-offset: 2px; }`, charcoal so it shows on coral buttons and on the grey map. Form fields draw their own: coral border plus `0 0 0 3px rgba(232,97,60,0.22)`.

### Key patterns
- **Split map (browse and search).** At 1024px and wider the results sit in a list column with a sticky map on the right (40%); below that the map stacks above the list. A count heading and category chips sit over the grid.
- **Price pills.** Map markers are `L.divIcon`s with a 0×0 icon and a pill centred on the point by CSS. Hovering or focusing a card lights its pill coral; clicking a pill marks and scrolls to its card. Pills that would overlap merge into one ("$85 +3", the lowest price and how many more), worked out again on every zoom; clicking a merged pill zooms in until its pills come apart, without letting any leave the map. Below zoom 16 only; Enter and Space press a pill, since Leaflet 1.9's own Enter handling never reaches the click.
- **Muted map tiles.** OpenStreetMap tiles with `filter: grayscale(1) contrast(0.68) brightness(1.14)` (`.map-tiles`), so the pills carry the colour. CARTO's Positron tiles were the plan, but CARTO now returns "API key required" tiles without a key.
- **Listing page.** Large 4:3 gallery with thumbnails, beside a buy box that sticks only when the window is at least 800px tall (a sticky box taller than the window would hide its own bottom).
- **Skeletons, not spinners,** on browse, search, the listing page and the profile, with `aria-busy` and hidden "Loading…" text.
- **Photo dropzone** on the sell form: the real file input stays focusable; its label is the drop target.
- **Landing hero.** Two columns at 1024px and wider: the pitch on the left, a CSS-only map fragment with real demo listings floating over it on the right, sized in container query units so it scales down to phones.

### Motion
Short entrance fades only. Under `prefers-reduced-motion: reduce`, animations and transitions drop to ~0, smooth scrolling turns off, skeletons stop pulsing, and Leaflet's zoom, fade and marker animations are switched off.

## Technical Tradeoffs

### Vanilla JS vs Framework
Chose vanilla JS over React/Vue because:
- No build step needed — deploy as-is
- ~20KB total JS vs 40-100KB+ for a framework
- The app has ~10 pages with simple interactions — a framework adds complexity without proportional benefit
- Better portfolio signal: shows you can build without framework scaffolding

### Leaflet vs Google Maps
Switched from Google Maps to Leaflet + OpenStreetMap because:
- No API key required (the old Google key was hardcoded in source)
- Free with no usage limits
- OSM tiles greyed in CSS keep the map quiet so the price pills stand out
- Shows breadth of mapping library experience (Google Maps on other projects)

### Hash Routing vs History API
Chose hash routing (`#/path`) because:
- Works with static file serving — no server-side catch-all needed
- No 404 issues on page refresh
- Simpler implementation, no build tools required

### MongoDB Atlas vs Render Postgres
Kept MongoDB (via Atlas free tier) instead of switching to Render Postgres because:
- Portfolio diversity: shows both MongoDB and Postgres experience (Noteworthy uses Postgres)
- Zero data migration needed — same schema, same queries
- Atlas free tier is genuinely free with 512MB storage

### Session Auth vs JWT
Kept session-based auth instead of switching to JWT because:
- Simpler implementation for a server-rendered-adjacent app
- No token refresh logic needed
- Express-session handles expiry and invalidation natively

## Security Improvements

| Issue                       | Before                        | After                           |
|-----------------------------|-------------------------------|---------------------------------|
| Session secret              | Hardcoded `'alextong'`        | `process.env.SESSION_SECRET`    |
| Google API key              | Hardcoded in EJS templates    | Eliminated (using Leaflet)      |
| Search injection            | Raw `new RegExp(userInput)`   | Escaped special chars           |
| Password in responses       | Included in user objects      | Stripped via destructuring      |
| DB connections               | New connection per request    | Connection pool (singleton)     |
| Listing ownership           | No server-side check          | `sellerId` verified on edit/delete |

## API Endpoints

| Method   | Path                    | Auth | Description              |
|----------|-------------------------|------|--------------------------|
| `GET`    | `/api/me`               | Yes  | Current user             |
| `POST`   | `/api/auth/login`       | No   | Log in                   |
| `POST`   | `/api/auth/signup`      | No   | Create account           |
| `POST`   | `/api/auth/logout`      | No   | Log out                  |
| `GET`    | `/api/listings`         | No   | All listings             |
| `GET`    | `/api/listings/search`  | No   | Search by title          |
| `GET`    | `/api/listings/:id`     | No   | Single listing           |
| `POST`   | `/api/listings`         | Yes  | Create listing           |
| `PUT`    | `/api/listings/:id`     | Yes  | Update own listing       |
| `DELETE` | `/api/listings/:id`     | Yes  | Delete own listing       |
| `GET`    | `/api/profile`          | Yes  | User profile + data      |
| `POST`   | `/api/favorites/:id`    | Yes  | Add favorite             |
| `DELETE` | `/api/favorites/:id`    | Yes  | Remove favorite          |

## Deployment

- **Provider**: Render (Web Service, free tier)
- **Config**: `render.yaml` blueprint
- **Auto-deploy**: On push to `master` branch
- **Database**: MongoDB Atlas (free M0 cluster)
- **Environment Variables**: `MONGODB_URI`, `SESSION_SECRET`, `DB_NAME`
