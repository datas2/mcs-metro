# MCS Metro 🚇

Strategic web-based public transit planning and operations simulator built on real **OpenStreetMap** layers (Standard, Tracestrack Topo, OpenTopoMap, and Carto Positron), powered by **React**, **TypeScript**, **Leaflet**, and **Node.js**.

[![Buy me a pizza](https://img.buymeacoffee.com/button-api/?text=Buy%20me%20a%20pizza&emoji=%F0%9F%8D%95&slug=augsmachado&button_colour=FFDD00&font_colour=000000&font_family=Cookie&outline_colour=000000&coffee_colour=ffffff)](https://www.buymeacoffee.com/augsmachado)

---

## ✨ Key Features

### 🚆 9 Transit Modes & 5 Track Elevations
- **Urban & regional modes:** Heavy Metro, Light Rail (VLT), Monorail, Conventional Bus (unidirectional), BRT (dedicated corridor), Trolleybus (electric), Urban Cable Car, Ferry (waterway), and Regional / High-Speed Rail (medium, high, and ultra-high speed).
- **Elevations & rights-of-way:** Underground, Street Level, Elevated, Aerial Cable, and Waterway.
- **Stop types:** Bus Stop, Pier, Standard Station, Regional Station, and Centralizing Hub Terminal (multimodal integration).
- **Configurable fleet:** Adjust vehicles per direction, car/wagon composition (Metro, VLT, Monorail, Regional/HSR), and bus vehicle types (Micro, Conventional, Bi-articulated, BRT).

### 🌍 Cities, Demand Generators & Geospatial Analysis
- **Preset cities & global search:** Play on preset Brazilian cities or search and load any city worldwide via **Nominatim (OpenStreetMap)** and **Overpass API**.
- **Configurable catchment radius:** `100m`, `500m`, `1km`, `2km`, `5km` (urban) and `10km`, `50km`, `100km` (regional/HSR).
- **Pre-build impact preview:** Estimated population, daily ridership, cars removed from streets, time saved, construction CO₂ footprint, environmental payback, and point-of-interest detection (hospitals, schools, markets, malls, parks, ports, and airports).

### 🧭 Map Life & Advanced Line Operations
- **Toggleable map layers:** Demand & generator heatmap, pulsing alerts on critical stations (>85% load), and multimodal transfer flow indicators.
- **Smart operations:** **Express Mode** (choose which stations a line serves), **Auto-Fleet on Peak** (automatically scales fleet up during rush hours and down overnight), and **Smart Corridor Assistant** that suggests high-demand corridors from uncovered hubs.
- **A → B Route Simulator:** Compute travel time, transfers, and highlight the optimal path on the map.

### 💰 Finance Center, Time Engine & Dynamic Challenges
- **Full calendar & time engine:** Simulated date, day of week, clock time, day period, and seasonality, plus per-mode **operating hours and days of the week**.
- **Strategic economy:** Unified or per-mode fares (with base + per-km pricing for Regional/HSR), configurable free transfers, **Public Satisfaction Index (0–100%)**, **Municipal Subsidies**, fleet maintenance/renewal, and **Loans**.
- **Realistic vs. Relaxed Mode:** Dynamic crises and events (heavy rain, track works, local power outage, festival, stadium game, and holiday) with clickable HUD banners to focus the map on the affected area.
- **Save & portability:** Save locally on the server or export/import networks as **JSON** and **GeoJSON**.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `1` | **Create** station/stop tool |
| `2` | **Connect** stations tool |
| `3` | **Edit / Select** tool |
| `Space` | Pause / Resume simulation |
| `H` | Toggle **Photo Mode** |
| `Esc` | Exit **Photo Mode** |
| `Ctrl+Z` / `Cmd+Z` | Undo last segment connection |

---

## 🛠️ Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Leaflet, Lucide Icons
- **Backend:** Node.js, Express 4 (`tsx` in development, `tsc` in production)
- **Geodata:** OpenStreetMap, Nominatim, Overpass API

---

## 🚀 Running Locally

### Prerequisites
- **Node.js** (v18+ recommended)
- **npm**
- *(Optional)* **Make** for `Makefile` shortcuts

### Using `Makefile` (recommended)

```bash
# Install dependencies
make install

# Start frontend (Vite :5173) and backend (Express :3001) in dev mode
make dev

# Start dev mode and open directly in a browser
make chrome
make edge
make browser

# Run TypeScript typecheck and production build
make check

# Build and start the production server (http://localhost:3001)
make prod
```

### Using `npm` directly

```bash
npm install
npm run dev
```

Additional scripts in `package.json`:
- `npm run typecheck` — strict TypeScript check (client and server)
- `npm run build` — production build (`dist/` and `dist-server/`)
- `npm start` — start the production Node.js server

---

## 📁 Project Structure

```text
mcs-metro/
├── shared/          # Shared TypeScript types and mode/elevation specs
├── server/          # Express server (local saves and OSM/Overpass API routes)
├── src/
│   ├── components/  # Leaflet map (MetroMap) and lazy-loaded modals
│   ├── styles/      # Global styles and HUD themes
│   ├── utils/       # Simulation, pathfinder, impact, POIs, time/weather, and route assistant
│   └── App.tsx      # Root state, HUD, and side panels
├── Makefile         # Shortcuts for dev, browsers, typecheck, build, and prod
└── index.html       # HTML entry point
```

---

## 🍕 Support the Project

If you enjoy **MCS Metro**, consider supporting development:

[![Buy me a pizza](https://img.buymeacoffee.com/button-api/?text=Buy%20me%20a%20pizza&emoji=%F0%9F%8D%95&slug=augsmachado&button_colour=FFDD00&font_colour=000000&font_family=Cookie&outline_colour=000000&coffee_colour=ffffff)](https://www.buymeacoffee.com/augsmachado)
